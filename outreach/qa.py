#!/usr/bin/env python3
"""Pre-flight checks. outreach.py --live refuses to send unless every check here passes.

  python3 qa.py            check .env, the CSV, every rendered email, stops, and the safety logic
  python3 qa.py --csv other.csv

Rows that will be skipped (no real personal_line, suppressed, already emailed) are listed
but do not fail QA: skipping them is the designed behaviour. QA fails on anything that would
make a send wrong: bad config, a malformed CSV, an edited email copy, a rendered email that
isn't the approved copy, an uncleared stop, or safety logic that doesn't hold.
"""
from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import tempfile

import outreach as o

# sha256 of the approved copy. If you change the copy in outreach.py on purpose, update this.
COPY_SHA256 = "573b60c848a737197a6668c16d66b44423d39397f3c84a749623dcf9c00e6724"


def copy_hash() -> str:
    parts = [o.SUBJECT, o.REPLACED_SENTENCE, o.REST_OF_FIRST_PARAGRAPH, *o.FIXED_PARAGRAPHS, o.OPT_OUT_LINE]
    return hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()


def selftest() -> list:
    """Exercise the safety rules against a throwaway state directory. Returns failures."""
    fails = []
    with tempfile.TemporaryDirectory() as tmp:
        clock = [1_800_000_000.0]
        st = o.State(tmp, clock=lambda: clock[0])
        for i in range(o.MAX_PER_DAY):
            try:
                st.ledger.finish(st.ledger.reserve(f"p{i}@example.com"), "sent")
            except o.Refused as e:
                fails.append(f"send {i + 1} wrongly refused: {e}")
                break
            clock[0] += o.MIN_GAP + 1
        try:
            st.ledger.reserve("p51@example.com")
            fails.append(f"send #{o.MAX_PER_DAY + 1} within 24 h was NOT refused")
        except o.Refused as e:
            if e.rule != "cap":
                fails.append(f"send #{o.MAX_PER_DAY + 1} refused for the wrong reason: {e}")
        # a fresh State on the same files (a restart) still sees the cap
        if o.State(tmp, clock=lambda: clock[0]).ledger.remaining_today() != 0:
            fails.append("restart reset the daily counter")
        clock[0] += o.DAY_SECONDS
        try:
            st.ledger.reserve("p0@example.com")
            fails.append("second email to the same address was NOT refused")
        except o.Refused as e:
            if e.rule != "dedupe":
                fails.append(f"duplicate refused for the wrong reason: {e}")
        a = st.ledger.reserve("new@example.com")
        st.ledger.finish(a, "sent")
        clock[0] += 30
        try:
            st.ledger.reserve("new2@example.com")
            fails.append("send 30 s after the last one was NOT refused")
        except o.Refused as e:
            if e.rule != "gap":
                fails.append(f"too-soon send refused for the wrong reason: {e}")

    for subject, body in [("", "Please unsubscribe me"), ("Re: x", "STOP"), ("", "remove me please"),
                          ("", "برجاء إلغاء الاشتراك"), ("", "الغاء"), ("", "توقف عن الإرسال")]:
        if not o.is_opt_out(subject, body):
            fails.append(f"opt-out not detected in {body!r}")
    for body in ["Sounds interesting, tell me more.",
                 "Interested.\n\nMostafa Nasser\n\n" + o.OPT_OUT_LINE,
                 "Thanks!\n\nOn Mon, Dec 8, 2026 at 10:00 Mostafa wrote:\n> reply to stop"]:
        if o.is_opt_out("Re: The tool your team keeps postponing", body):
            fails.append(f"false opt-out in {body!r}")
    if not o.personal_line_problem("I love what you're building"):
        fails.append("compliment personal_line was not rejected")
    if not o.personal_line_problem(""):
        fails.append("empty personal_line was not rejected")
    g = o.Guard()
    if g.on_error("boom 1") or not g.on_error("boom 2"):
        fails.append("same error twice did not stop")
    if not o.Guard().on_error("Service invoked too many times for one day: email"):
        fails.append("Gmail rate-limit message did not stop")
    if not o.Guard().on_scan({"warnings": [], "hard_bounces_this_run": o.MAX_HARD_BOUNCES_PER_RUN + 1}):
        fails.append(f"{o.MAX_HARD_BOUNCES_PER_RUN + 1} hard bounces did not stop")
    return fails


def run_qa(csv_path: str | None = None, home: str | None = None):
    """(ok, lines)."""
    st = o.State(home)
    csv_path = csv_path or st.csv_path
    cfg = o.load_env(st.env_path)
    lines, ok = [], True

    def fail(msg):
        nonlocal ok
        ok = False
        lines.append(f"FAIL  {msg}")

    def good(msg):
        lines.append(f"ok    {msg}")

    # config
    if not os.path.exists(st.env_path):
        fail(".env not found (copy .env.example to .env and fill it in)")
    url = cfg.get("APPS_SCRIPT_URL", "")
    if re.fullmatch(r"https://script\.google\.com/macros/s/[\w-]+/exec", url) and "REPLACE" not in url:
        good("APPS_SCRIPT_URL is a web app /exec URL")
    else:
        fail("APPS_SCRIPT_URL must look like https://script.google.com/macros/s/<id>/exec")
    secret = cfg.get("SHARED_SECRET", "")
    if len(secret) >= 32 and "change" not in secret.lower() and "your" not in secret.lower():
        good("SHARED_SECRET is set (32+ characters)")
    else:
        fail("SHARED_SECRET must be 32+ random characters, the same as SECRET in Script properties")
    if cfg.get("SENDER_NAME", "").strip():
        good(f"SENDER_NAME: {cfg['SENDER_NAME'].strip()}")
    else:
        fail("SENDER_NAME is empty (it signs every email)")
    if o.EMAIL_RE.match(cfg.get("SENDER_EMAIL", "").strip()):
        good(f"SENDER_EMAIL: {cfg['SENDER_EMAIL'].strip()}")
    else:
        fail("SENDER_EMAIL must be the Gmail address the web app runs as")

    # copy
    if copy_hash() == COPY_SHA256:
        good("email copy matches the approved text")
    else:
        fail("email copy in outreach.py differs from the approved text (COPY_SHA256 in qa.py)")

    # stops
    stop = st.active_stop()
    if stop:
        fail(f"uncleared stop from {stop['ts']}: {stop['reason']} (run outreach.py --clear-stop \"...\")")
    else:
        good("no uncleared stop in state/stops.jsonl")

    # CSV and rendered emails
    try:
        rows = o.read_rows(csv_path)
    except ValueError as e:
        fail(str(e))
        rows = []
    if os.path.exists(csv_path) and not rows:
        fail(f"{os.path.basename(csv_path)} has no data rows")
    emails = [r.get("email", "").strip().lower() for _, r in rows]
    bad = [(n, r.get("email", "")) for n, r in rows if not o.EMAIL_RE.match(r.get("email", "").strip())]
    for n, e in bad:
        fail(f"line {n}: invalid email address \"{e}\"")
    dups = sorted({e for e in emails if e and emails.count(e) > 1})
    for e in dups:
        fail(f"{e} appears more than once in the CSV")
    for n, r in rows:
        if r.get("_error"):
            fail(f"line {n}: {r['_error']}")

    eligible, skipped = o.evaluate(rows, st, cfg.get("SENDER_NAME", "") or "X")
    for n, row, subject, body in eligible:
        problems = []
        if subject != o.SUBJECT:
            problems.append("subject differs")
        if o.REPLACED_SENTENCE in body:
            problems.append("generic first sentence was not replaced")
        if any(part not in body for part in (o.REST_OF_FIRST_PARAGRAPH, *o.FIXED_PARAGRAPHS)):
            problems.append("approved copy altered")
        if not body.rstrip().endswith(o.OPT_OUT_LINE):
            problems.append("opt-out line missing at the end")
        if re.search(r"[{}]|<\s*/?\s*[a-zA-Z][^>]*>", body):
            problems.append("placeholder or HTML in body")
        if not body.startswith(f"Hi {row['name'].split()[0]},\n\n"):
            problems.append("greeting wrong")
        if problems:
            fail(f"line {n} ({row['email']}): " + "; ".join(problems))
    good(f"{len(eligible)} row(s) will be sent; {len(skipped)} will be skipped")
    for n, row, reason in skipped:
        lines.append(f"skip  line {n} ({row.get('email', '')}): {reason}")
    if rows and not eligible:
        fail("no row is eligible to send")

    # safety logic
    st_fails = selftest()
    for f in st_fails:
        fail(f"safety self-test: {f}")
    if not st_fails:
        good(f"safety self-test: cap refuses send #{o.MAX_PER_DAY + 1}, survives restart; dedupe; "
             f"{o.MIN_GAP} s gap; EN/AR opt-outs; stop rules")
    lines.append("QA PASSED" if ok else "QA FAILED")
    return ok, lines


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Pre-flight checks for outreach.py --live")
    ap.add_argument("--csv", default=None)
    args = ap.parse_args(argv)
    ok, lines = run_qa(os.path.abspath(args.csv) if args.csv else None)
    print("\n".join(lines))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
