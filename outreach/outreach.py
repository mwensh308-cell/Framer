#!/usr/bin/env python3
"""Personalised plain-text outreach, sent from your own Gmail through a
Google Apps Script web app. Python 3.8+, standard library only.

  python3 outreach.py                 dry run (default): writes outbox/<run>/*.txt, sends nothing
  python3 outreach.py --live          real send: needs qa.py + check_assets to pass and you typing SEND
  python3 outreach.py --scan          pull opt-outs and bounces from Gmail into suppression.csv, send nothing
  python3 outreach.py --clear-stop "why it is safe to continue"
  python3 outreach.py --release someone@example.com   (only for a send whose outcome is unknown)

Safety rules live in this file as constants and are enforced in code:
  * at most 50 sends in any rolling 24 hours, counted in state/sends.jsonl
  * a random 120-300 s gap between sends, measured from the last send even across restarts
  * one first email per address, ever
  * suppression.csv honoured; opt-out replies and hard bounces are added to it automatically
  * the run stops on any Gmail warning / rate-limit / quota message, on more than 3 hard
    bounces in one run, or on the same error twice; the reason goes to state/stops.jsonl
    and nothing sends again until you run --clear-stop yourself
"""
from __future__ import annotations

import argparse
import contextlib
import csv
import email.utils
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime

# --------------------------------------------------------------------------- limits

MAX_PER_DAY = 50
DAY_SECONDS = 24 * 60 * 60
MIN_GAP = 120
MAX_GAP = 300
MAX_HARD_BOUNCES_PER_RUN = 3

# --------------------------------------------------------------------------- the copy

SUBJECT = "The tool your team keeps postponing"
REPLACED_SENTENCE = "Two minutes, no deck."
REST_OF_FIRST_PARAGRAPH = (
    "The video attached is three things I built and tested: an Arabic checkout page that "
    "takes Paymob and InstaPay, a form that turns a request into a PDF sent from your own "
    "Gmail and blocks duplicates, and a weekly video pipeline that runs from script to upload."
)
FIXED_PARAGRAPHS = (
    "Most teams have one of those sitting in a backlog. Too small to hire for, too useful to "
    "keep postponing. That is the work I do: take one system from \"we should build this\" to "
    "running, then hand over the code and how to run it.",
    "CV attached.",
    "If something on your plate fits that shape, reply with one line about it and I will send "
    "a one-page plan: scope, what I would test, what it costs. No call needed.",
)
# Last line of every email, after the signature.
OPT_OUT_LINE = "Reply \"stop\" and I won't email again."

EXPECTED_HEADER = ["name", "company", "role", "email", "personal_line"]
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$")

PLACEHOLDERS = {"", "-", "--", "n/a", "na", "none", "null", "nil", "tbd", "todo", "x", "?",
                "...", "personal line", "personal_line", "unknown", "same", "generic"}
COMPLIMENT_WORDS = [
    "love", "loved", "loving", "amazing", "awesome", "impressive", "impressed", "great",
    "fantastic", "brilliant", "incredible", "inspiring", "inspired", "admire", "admired",
    "big fan", "huge fan", "kudos", "stellar", "outstanding", "wonderful", "excellent",
    "rockstar", "genius", "congrats", "congratulations", "beautiful", "stunning", "remarkable",
]
COMPLIMENT_RE = re.compile(r"\b(" + "|".join(re.escape(w) for w in COMPLIMENT_WORDS) + r")\b", re.I)

# Opt-out words. English as whole words; Arabic as substrings after alef normalisation
# (so both إلغاء and الغاء match).
OPT_OUT_EN_RE = re.compile(r"\b(unsubscribe|stop|remove)\b", re.I)
OPT_OUT_AR = ["الغاء", "توقف"]

# Anything that looks like Gmail pushing back. Seen in an error or a Google/mailer-daemon
# message, it stops the run.
WARNING_RE = re.compile(
    r"quota|rate.?limit|too many|limit exceeded|limit reached|limit for sending|daily limit|"
    r"invoked too many times|try again later|suspicious|unusual activity|suspended|"
    r"account (has been )?disabled|temporarily (blocked|locked)|warning|server gap rule",
    re.I,
)
HARD_BOUNCE_RE = re.compile(
    r"address not found|does ?n[o']?t exist|no such user|user unknown|unknown user|"
    r"\b5\.1\.1\b|\b5\.1\.10\b|recipient address rejected|mailbox (is )?unavailable|"
    r"invalid recipient|recipient not found|domain .{0,40}(not found|couldn't be found)|"
    r"dns error|account .{0,30}disabled",
    re.I,
)
DAEMON_RE = re.compile(r"mailer-daemon|postmaster", re.I)
GOOGLE_NOTICE_RE = re.compile(r"no-reply@accounts\.google\.com|gmail-noreply@google\.com", re.I)


class Refused(Exception):
    """A safety rule refused the action. .rule names which one."""

    def __init__(self, rule: str, message: str):
        super().__init__(message)
        self.rule = rule


class RemoteError(Exception):
    """The Apps Script call failed. .sent is True, False or 'unknown'."""

    def __init__(self, message: str, sent="unknown"):
        super().__init__(message)
        self.sent = sent


# --------------------------------------------------------------------------- helpers

def now_iso(ts=None) -> str:
    return datetime.fromtimestamp(time.time() if ts is None else ts).strftime("%Y-%m-%d %H:%M:%S")


def default_home() -> str:
    return os.path.abspath(os.environ.get("OUTREACH_HOME") or os.path.dirname(os.path.abspath(__file__)))


def append_jsonl(path: str, record: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
        f.flush()
        os.fsync(f.fileno())


def read_jsonl(path: str) -> list:
    if not os.path.exists(path):
        return []
    out = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                out.append(json.loads(line))
    return out


def write_json(path: str, data) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def read_json(path: str, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_env(path: str) -> dict:
    vals = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip().strip('"').strip("'")
    for k in ("APPS_SCRIPT_URL", "SHARED_SECRET", "SENDER_NAME", "SENDER_EMAIL"):
        vals.setdefault(k, os.environ.get(k, ""))
    return vals


def normalise_arabic(text: str) -> str:
    return re.sub("[إأآ]", "ا", text)


# --------------------------------------------------------------------------- personalisation

def personal_line_problem(line) -> str | None:
    """Why this personal_line cannot be used, or None if it can."""
    raw = (line or "").strip()
    if raw.lower().strip(".!? ") in PLACEHOLDERS:
        return "no personal_line (empty or placeholder); never sent generic"
    if re.fullmatch(r"[\W_]+", raw):
        return "personal_line has no words"
    if "\n" in raw or "\r" in raw:
        return "personal_line spans several lines; it must be one sentence"
    if "{" in raw or "}" in raw:
        return "personal_line contains a template placeholder"
    if re.search(r"<\s*/?\s*[a-zA-Z][^>]*>", raw):
        return "personal_line contains HTML"
    if len(raw.split()) < 4:
        return "personal_line too short to be a real fact (fewer than 4 words)"
    if len(raw) > 300:
        return "personal_line longer than 300 characters"
    m = COMPLIMENT_RE.search(raw)
    if m:
        return f"personal_line reads as a compliment, not a fact (\"{m.group(0)}\")"
    if re.search(r"[.!?؟]\s+\S", raw.rstrip(".!?؟ ")):
        return "personal_line has more than one sentence; it replaces only the first sentence"
    return None


def normalise_line(line: str) -> str:
    line = re.sub(r"\s+", " ", line.strip())
    if line[-1] not in ".!?؟":
        line += "."
    return line[0].upper() + line[1:]


def render(row: dict, sender_name: str):
    """(subject, body). Only the greeting and the first sentence change per row."""
    first = row["name"].strip().split()[0]
    paragraphs = [
        f"Hi {first},",
        f"{normalise_line(row['personal_line'])} {REST_OF_FIRST_PARAGRAPH}",
        *FIXED_PARAGRAPHS,
        sender_name.strip(),
        OPT_OUT_LINE,
    ]
    return SUBJECT, "\n\n".join(paragraphs) + "\n"


# --------------------------------------------------------------------------- CSV

def read_rows(csv_path: str) -> list:
    """[(line_number, row_dict)]. Raises ValueError for a bad file."""
    if not os.path.exists(csv_path):
        raise ValueError(f"{csv_path} not found")
    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if header is None:
            raise ValueError(f"{csv_path} is empty; it needs the header {','.join(EXPECTED_HEADER)}")
        header = [h.strip().lower() for h in header]
        if header != EXPECTED_HEADER:
            raise ValueError(f"{csv_path} header is {','.join(header)}; expected {','.join(EXPECTED_HEADER)}")
        rows = []
        for vals in reader:
            line_no = reader.line_num
            if not any(v.strip() for v in vals):
                continue
            if len(vals) != len(EXPECTED_HEADER):
                rows.append((line_no, {"email": vals[3].strip() if len(vals) > 3 else "",
                                       "name": vals[0].strip() if vals else "",
                                       "_error": f"expected {len(EXPECTED_HEADER)} columns, got {len(vals)}"}))
                continue
            rows.append((line_no, {k: v.strip() for k, v in zip(EXPECTED_HEADER, vals)}))
        return rows


# --------------------------------------------------------------------------- persisted state

class Ledger:
    """state/sends.jsonl: every live send attempt and its result. Append-only.

    An attempt is written BEFORE the request goes out, so a crash mid-send still counts
    toward the daily cap and still blocks a second email to that address.
    """

    def __init__(self, path: str, clock=time.time):
        self.path = path
        self.clock = clock

    def _scan(self):
        attempts, released = {}, {}
        for r in read_jsonl(self.path):
            t = r.get("type")
            if t == "attempt":
                attempts[r["id"]] = {"email": r["email"], "ts": r["ts"], "status": "in_flight", "done": r["ts"]}
            elif t == "result" and r.get("id") in attempts:
                attempts[r["id"]]["status"] = r["status"]
                attempts[r["id"]]["done"] = r["ts"]
            elif t == "release":
                released[r["email"]] = r["ts"]
        return attempts, released

    def counted(self, now=None) -> list:
        now = self.clock() if now is None else now
        attempts, _ = self._scan()
        return [a for a in attempts.values() if a["status"] != "not_sent" and now - a["ts"] < DAY_SECONDS]

    def remaining_today(self, now=None) -> int:
        return max(0, MAX_PER_DAY - len(self.counted(now)))

    def next_slot(self, now=None):
        c = self.counted(now)
        return min(a["ts"] for a in c) + DAY_SECONDS if len(c) >= MAX_PER_DAY else None

    def last_activity(self):
        attempts, _ = self._scan()
        return max((max(a["ts"], a["done"]) for a in attempts.values()), default=None)

    def contacted(self, email_addr: str) -> bool:
        email_addr = email_addr.lower()
        attempts, released = self._scan()
        for a in attempts.values():
            if a["email"] != email_addr or a["status"] == "not_sent":
                continue
            if a["status"] in ("unknown", "in_flight") and released.get(email_addr, -1) > a["ts"]:
                continue
            return True
        return False

    def contacted_set(self) -> set:
        attempts, _ = self._scan()
        return {a["email"] for a in attempts.values() if a["status"] != "not_sent"}

    def status_of(self, email_addr: str):
        attempts, _ = self._scan()
        mine = [a for a in attempts.values() if a["email"] == email_addr.lower()]
        return mine[-1]["status"] if mine else None

    def reserve(self, email_addr: str) -> str:
        """Record an attempt, or raise Refused. This is the only way to start a send."""
        now = self.clock()
        email_addr = email_addr.lower()
        counted = self.counted(now)
        if len(counted) >= MAX_PER_DAY:
            slot = min(a["ts"] for a in counted) + DAY_SECONDS
            raise Refused("cap", f"daily cap reached: {MAX_PER_DAY} sends in the last 24 hours "
                                 f"(state/sends.jsonl); send #{MAX_PER_DAY + 1} refused; next slot after {now_iso(slot)}")
        last = self.last_activity()
        if last is not None:
            if now - last < MIN_GAP:
                raise Refused("gap", f"last send activity was {int(now - last)} s ago; minimum gap is {MIN_GAP} s")
            if time.strftime("%Y%m%d%H%M", time.localtime(last)) == time.strftime("%Y%m%d%H%M", time.localtime(now)):
                raise Refused("gap", "two sends in the same minute are not allowed")
        if self.contacted(email_addr):
            raise Refused("dedupe", f"{email_addr} was already emailed (one first email per address, ever)")
        attempt_id = uuid.uuid4().hex
        append_jsonl(self.path, {"type": "attempt", "id": attempt_id, "email": email_addr, "ts": now})
        return attempt_id

    def finish(self, attempt_id: str, status: str, **extra) -> None:
        assert status in ("sent", "not_sent", "unknown")
        append_jsonl(self.path, {"type": "result", "id": attempt_id, "status": status, "ts": self.clock(), **extra})

    def release(self, email_addr: str) -> None:
        append_jsonl(self.path, {"type": "release", "email": email_addr.lower(), "ts": self.clock()})


class Suppression:
    """suppression.csv: email,reason,added_at. Anyone listed is never emailed."""

    def __init__(self, path: str):
        self.path = path

    def load(self) -> dict:
        out = {}
        if os.path.exists(self.path):
            with open(self.path, newline="", encoding="utf-8-sig") as f:
                for row in csv.DictReader(f):
                    e = (row.get("email") or "").strip().lower()
                    if e:
                        out[e] = (row.get("reason") or "listed").strip()
        return out

    def add(self, email_addr: str, reason: str) -> bool:
        email_addr = email_addr.strip().lower()
        if email_addr in self.load():
            return False
        new = not os.path.exists(self.path) or os.path.getsize(self.path) == 0
        with open(self.path, "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if new:
                w.writerow(["email", "reason", "added_at"])
            w.writerow([email_addr, reason, now_iso()])
        return True


class State:
    def __init__(self, home: str | None = None, clock=time.time):
        self.home = home or default_home()
        self.clock = clock
        sd = os.path.join(self.home, "state")
        self.state_dir = sd
        self.ledger = Ledger(os.path.join(sd, "sends.jsonl"), clock)
        self.suppression = Suppression(os.path.join(self.home, "suppression.csv"))
        self.followups_path = os.path.join(sd, "followups.json")
        self.stops_path = os.path.join(sd, "stops.jsonl")
        self.log_path = os.path.join(sd, "log.jsonl")
        self.scan_path = os.path.join(sd, "scan.json")
        self.outbox = os.path.join(self.home, "outbox")
        self.env_path = os.path.join(self.home, ".env")
        self.csv_path = os.path.join(self.home, "outreach.csv")

    # follow-ups are tracked only; this tool never sends one
    def followup(self, email_addr: str, status: str, reason: str = "") -> None:
        data = read_json(self.followups_path, {})
        email_addr = email_addr.lower()
        cur = data.get(email_addr)
        if status != "pending" and cur is None:
            return  # never emailed by this tool: nothing to cancel
        if cur and cur.get("status") == "cancelled" and status == "replied":
            return  # an opt-out stays an opt-out
        data[email_addr] = {"status": status, "reason": reason, "updated": now_iso()}
        write_json(self.followups_path, data)

    def active_stop(self):
        last_stop = None
        for r in read_jsonl(self.stops_path):
            if r.get("type") == "stop":
                last_stop = r
            elif r.get("type") == "clear":
                last_stop = None
        return last_stop

    def write_stop(self, run_id: str, reason: str, counts: dict, detail: str = "") -> dict:
        rec = {"type": "stop", "ts": now_iso(), "run": run_id, "reason": reason, "count": counts, "detail": detail}
        append_jsonl(self.stops_path, rec)
        return rec

    def log(self, run_id: str, mode: str, status: str, email_addr: str = "", reason: str = "", **extra) -> None:
        append_jsonl(self.log_path, {"run": run_id, "mode": mode, "ts": now_iso(), "status": status,
                                     "email": email_addr, "reason": reason, **extra})


@contextlib.contextmanager
def run_lock(state: State):
    os.makedirs(state.state_dir, exist_ok=True)
    f = open(os.path.join(state.state_dir, "run.lock"), "a+")
    try:
        try:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except ImportError:
            import msvcrt
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        f.close()
        sys.exit("Another outreach.py run is active. Only one run at a time.")
    try:
        yield
    finally:
        f.close()


# --------------------------------------------------------------------------- eligibility

def evaluate(rows: list, state: State, sender_name: str):
    """Split rows into eligible [(line, row, subject, body)] and skipped [(line, row, reason)]."""
    eligible, skipped, seen = [], [], set()
    suppressed = state.suppression.load()
    for line_no, row in rows:
        addr = (row.get("email") or "").strip().lower()
        reason = None
        if row.get("_error"):
            reason = row["_error"]
        elif not EMAIL_RE.match(addr):
            reason = f"invalid email address \"{addr}\""
        elif addr in seen:
            reason = "duplicate of an earlier row in the CSV"
        elif addr in suppressed:
            reason = f"in suppression.csv ({suppressed[addr]})"
        elif state.ledger.contacted(addr):
            reason = "already emailed before (one first email per address, ever)"
        elif not row.get("name", "").strip():
            reason = "no name"
        else:
            reason = personal_line_problem(row.get("personal_line"))
        if EMAIL_RE.match(addr):
            seen.add(addr)
        if reason:
            skipped.append((line_no, row, reason))
        else:
            subject, body = render(row, sender_name)
            eligible.append((line_no, row, subject, body))
    return eligible, skipped


# --------------------------------------------------------------------------- Apps Script client

class AppsScript:
    def __init__(self, url: str, secret: str, timeout: int = 120):
        self.url, self.secret, self.timeout = url, secret, timeout

    def call(self, action: str, **payload) -> dict:
        data = json.dumps({"secret": self.secret, "action": action, **payload}).encode("utf-8")
        req = urllib.request.Request(self.url, data=data, method="POST",
                                     headers={"Content-Type": "text/plain;charset=utf-8"})
        maybe_sent = "unknown" if action == "send" else False
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:300]
            raise RemoteError(f"HTTP {e.code} from Apps Script: {body}", maybe_sent)
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            raise RemoteError(f"network error talking to Apps Script: {e}", maybe_sent)
        try:
            out = json.loads(raw)
        except ValueError:
            # A Google sign-in or error page instead of JSON: wrong URL or deployment access.
            snippet = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw))[:200]
            raise RemoteError(f"Apps Script did not return JSON (check the /exec URL and that access is 'Anyone'): {snippet}", maybe_sent)
        if not out.get("ok"):
            raise RemoteError(str(out.get("error") or "unknown Apps Script error"), out.get("sent", maybe_sent))
        return out


# --------------------------------------------------------------------------- inbox scan

def strip_quoted(text: str) -> str:
    keep = []
    for line in (text or "").splitlines():
        s = line.strip()
        if s.startswith(">"):
            break
        if re.match(r"^(On .+wrote:|-{2,}\s*Original Message|From:\s.+@)", s, re.I):
            break
        if re.search(r"كتب.{0,3}:?$", s) and "@" in s:
            break
        keep.append(line)
    return "\n".join(keep)


def is_opt_out(subject: str, body: str) -> str | None:
    # Our own opt-out line can come back quoted without ">"; it is not an opt-out.
    body = (body or "").replace(OPT_OUT_LINE, " ")
    text = (re.sub(r"^\s*(re|aw|fwd?)\s*:\s*", "", subject or "", flags=re.I) + "\n" + strip_quoted(body))
    m = OPT_OUT_EN_RE.search(text)
    if m:
        return m.group(0).lower()
    norm = normalise_arabic(text)
    for w in OPT_OUT_AR:
        if w in norm:
            return w
    return None


def process_scan(messages: list, state: State, run_start: float | None, seen: set) -> dict:
    """Apply a scan's messages: opt-outs and hard bounces to suppression, follow-ups cancelled.
    Returns what a running send loop needs to decide whether to stop."""
    contacted = state.ledger.contacted_set()
    out = {"opt_outs": [], "hard_bounces": [], "soft_bounces": [], "warnings": [], "replies": [],
           "hard_bounces_this_run": 0}
    for m in messages:
        mid = m.get("id")
        if mid in seen:
            continue
        seen.add(mid)
        sender = email.utils.parseaddr(m.get("from", ""))[1].lower()
        subject, body = m.get("subject", ""), m.get("body", "")
        if GOOGLE_NOTICE_RE.search(sender) or DAEMON_RE.search(sender):
            if WARNING_RE.search(subject) or WARNING_RE.search(body[:2000]):
                if GOOGLE_NOTICE_RE.search(sender) or re.search(r"limit for sending|rate limit|quota|too many", body, re.I):
                    out["warnings"].append(f"Gmail message from {sender}: {subject}")
                    continue
        if GOOGLE_NOTICE_RE.search(sender):
            continue
        if DAEMON_RE.search(sender):
            failed = [a.strip().lower() for a in (m.get("failed") or "").split(",") if a.strip()]
            if not failed:
                failed = [a.lower() for a in re.findall(r"[\w.%+'-]+@[\w-]+(?:\.[\w-]+)+", body) if a.lower() in contacted]
            failed = sorted(set(a for a in failed if a in contacted))
            if not failed:
                continue
            hard = bool(HARD_BOUNCE_RE.search(body) or HARD_BOUNCE_RE.search(subject))
            for addr in failed:
                if hard:
                    state.suppression.add(addr, "hard bounce")
                    state.followup(addr, "cancelled", "hard bounce")
                    out["hard_bounces"].append(addr)
                    if run_start is not None and (m.get("date") or 0) >= run_start:
                        out["hard_bounces_this_run"] += 1
                else:
                    out["soft_bounces"].append(addr)
            continue
        if sender in contacted:
            word = is_opt_out(subject, body)
            if word:
                state.suppression.add(sender, f"opt-out reply (\"{word}\")")
                state.followup(sender, "cancelled", f"opt-out (\"{word}\")")
                out["opt_outs"].append(sender)
            else:
                state.followup(sender, "replied", "replied")
                out["replies"].append(sender)
    return out


def run_scan(client: AppsScript, state: State, run_start: float | None = None) -> dict:
    meta = read_json(state.scan_path, {"last": None, "seen": []})
    if not state.ledger.contacted_set():
        return {"opt_outs": [], "hard_bounces": [], "soft_bounces": [], "warnings": [], "replies": [],
                "hard_bounces_this_run": 0}
    attempts_first = min(a["ts"] for a in state.ledger._scan()[0].values())
    since = int((meta["last"] or attempts_first) - 3600)
    res = client.call("scan", since=since)
    seen = set(meta.get("seen", []))
    out = process_scan(res.get("messages", []), state, run_start, seen)
    write_json(state.scan_path, {"last": res.get("now", int(time.time())), "seen": list(seen)[-5000:]})
    return out


# --------------------------------------------------------------------------- stop rules

class Guard:
    """Decides when a live run must stop. Never resumes on its own."""

    def __init__(self):
        self.errors = {}
        self.hard_bounces = 0

    def on_error(self, message: str) -> str | None:
        if WARNING_RE.search(message):
            return f"Gmail warning, rate-limit or quota message: {message}"
        key = re.sub(r"\d+", "#", message.lower())[:200]
        self.errors[key] = self.errors.get(key, 0) + 1
        if self.errors[key] >= 2:
            return f"same error twice: {message}"
        return None

    def on_scan(self, scan: dict) -> str | None:
        if scan["warnings"]:
            return "Gmail warning in inbox: " + "; ".join(scan["warnings"])
        self.hard_bounces += scan["hard_bounces_this_run"]
        if self.hard_bounces > MAX_HARD_BOUNCES_PER_RUN:
            return f"more than {MAX_HARD_BOUNCES_PER_RUN} hard bounces in one run ({self.hard_bounces})"
        return None


# --------------------------------------------------------------------------- runs

def safe_name(addr: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", addr)[:80]


def run_dry(state: State, csv_path: str, cfg: dict, limit: int | None = None) -> str:
    run_id = "dry-" + datetime.now().strftime("%Y%m%d-%H%M%S")
    sender = cfg.get("SENDER_NAME", "").strip()
    if not sender:
        sys.exit("SENDER_NAME is not set in .env (it signs every email). Copy .env.example to .env first.")
    rows = read_rows(csv_path)
    eligible, skipped = evaluate(rows, state, sender)
    state.log(run_id, "dry", "run_start", reason=f"{len(rows)} rows from {csv_path}")
    for line_no, row, reason in skipped:
        state.log(run_id, "dry", "skipped", row.get("email", ""), reason, row=line_no, name=row.get("name", ""))
    if limit is not None:
        for line_no, row, _, _ in eligible[limit:]:
            state.log(run_id, "dry", "skipped", row["email"], f"beyond --limit {limit}", row=line_no)
        eligible = eligible[:limit]
    out_dir = os.path.join(state.outbox, run_id)
    os.makedirs(out_dir, exist_ok=True)
    allowance = state.ledger.remaining_today()
    for i, (line_no, row, subject, body) in enumerate(eligible, 1):
        path = os.path.join(out_dir, f"{i:03d}_{safe_name(row['email'])}.txt")
        with open(path, "w", encoding="utf-8") as f:
            f.write(f"To: {row['name']} <{row['email'].lower()}>\nSubject: {subject}\n"
                    f"Attachments: video (Drive VIDEO_FILE_ID), CV (Drive CV_FILE_ID)\n\n{body}")
        note = "" if i <= allowance else f"would exceed today's cap ({allowance} sends left in the last 24 h)"
        state.log(run_id, "dry", "drafted", row["email"].lower(), note, row=line_no, file=os.path.relpath(path, state.home))
    state.log(run_id, "dry", "run_end", reason=f"{len(eligible)} written to {os.path.relpath(out_dir, state.home)}; nothing sent")
    return run_id


def wait_for_gap(state: State, client, guard: Guard, run_start: float, sleep=time.sleep):
    """Random 120-300 s gap since the last send activity (survives restarts). Scans the
    inbox once while waiting. Returns a stop reason or None."""
    last = state.ledger.last_activity()
    if last is None:
        return None
    gap = random.uniform(MIN_GAP, MAX_GAP)
    wait = last + gap - state.clock()
    if wait > 0:
        print(f"  waiting {int(wait)} s (random gap {int(gap)} s, rule {MIN_GAP}-{MAX_GAP} s)...", flush=True)
    t0 = state.clock()
    try:
        scan = run_scan(client, state, run_start)
        reason = guard.on_scan(scan)
        for a in scan["opt_outs"]:
            print(f"  opt-out received: {a} added to suppression.csv")
        for a in scan["hard_bounces"]:
            print(f"  hard bounce: {a} added to suppression.csv")
        if reason:
            return reason
    except RemoteError as e:
        reason = guard.on_error(f"scan failed: {e}")
        if reason:
            return reason
    remaining = wait - (state.clock() - t0)
    if remaining > 0:
        sleep(remaining)
    # belt and braces: never under MIN_GAP, whatever the clock did
    while state.clock() - (state.ledger.last_activity() or 0) < MIN_GAP:
        sleep(1)
    return None


def run_live(state: State, csv_path: str, cfg: dict, limit: int | None = None,
             client=None, confirm=None, sleep=time.sleep, assets_check=None, qa_check=None) -> str:
    run_id = "live-" + datetime.now().strftime("%Y%m%d-%H%M%S")
    if confirm is None and not sys.stdin.isatty():
        sys.exit("--live needs you to type SEND at a terminal; stdin is not a terminal. Nothing sent.")
    stop = state.active_stop()
    if stop:
        sys.exit(f"Refusing to send: an earlier run stopped on {stop['ts']}: {stop['reason']}\n"
                 f"Investigate, then run:  python3 outreach.py --clear-stop \"what you checked\"")

    # 1. qa.py must pass
    if qa_check is None:
        import qa
        qa_check = lambda: qa.run_qa(csv_path=csv_path, home=state.home)
    ok, lines = qa_check()
    print("\n".join(lines))
    if not ok:
        sys.exit("qa.py failed; nothing sent.")

    client = client or AppsScript(cfg["APPS_SCRIPT_URL"], cfg["SHARED_SECRET"])

    # 2. the web app is reachable, authenticated, and runs as the expected Gmail account
    try:
        info = client.call("ping")
    except RemoteError as e:
        sys.exit(f"Apps Script ping failed: {e}\nNothing sent.")
    account = (info.get("account") or "").lower()
    expected = cfg.get("SENDER_EMAIL", "").strip().lower()
    if expected and account != expected:
        sys.exit(f"The web app runs as {account or 'an unknown account'}, but SENDER_EMAIL is {expected}. Nothing sent.")
    if (info.get("remainingQuota") or 0) < 1:
        state.write_stop(run_id, "Gmail quota: remaining daily quota is 0", {"sent_this_run": 0})
        sys.exit("Gmail reports no remaining daily quota. Stop written to state/stops.jsonl.")

    # 3. attachments are what they claim to be
    if assets_check is None:
        import check_assets
        assets_check = lambda: check_assets.check_drive(client)
    problems = assets_check()
    if problems:
        sys.exit("check_assets failed, nothing sent:\n  - " + "\n  - ".join(problems))

    run_start = state.clock()
    guard = Guard()

    # 4. pull opt-outs and bounces before deciding who to email
    try:
        scan = run_scan(client, state, None)
        reason = guard.on_scan(scan)
        if reason:
            state.write_stop(run_id, reason, {"sent_this_run": 0, "sent_last_24h": len(state.ledger.counted())})
            sys.exit(f"STOPPED before sending: {reason}")
    except RemoteError as e:
        sys.exit(f"Inbox scan failed: {e}\nNothing sent.")

    rows = read_rows(csv_path)
    eligible, skipped = evaluate(rows, state, cfg["SENDER_NAME"])
    state.log(run_id, "live", "run_start", reason=f"{len(rows)} rows from {csv_path}; account {account}")
    for line_no, row, reason in skipped:
        state.log(run_id, "live", "skipped", row.get("email", ""), reason, row=line_no, name=row.get("name", ""))
    if limit is not None:
        for line_no, row, _, _ in eligible[limit:]:
            state.log(run_id, "live", "skipped", row["email"].lower(), f"beyond --limit {limit}", row=line_no)
        eligible = eligible[:limit]
    allowance = state.ledger.remaining_today()
    for line_no, row, _, _ in eligible[allowance:]:
        state.log(run_id, "live", "skipped", row["email"].lower(),
                  f"daily cap: only {allowance} of {MAX_PER_DAY} sends left in the last 24 h", row=line_no)
    queue = eligible[:allowance]
    if not queue:
        state.log(run_id, "live", "run_end", reason="nothing to send")
        return run_id

    # 5. you type SEND
    print(f"\nAbout to send {len(queue)} email(s) from {account} "
          f"({len(skipped)} skipped, {MAX_PER_DAY - allowance} already sent in the last 24 h).")
    print(f"Gaps of {MIN_GAP}-{MAX_GAP} s between sends: this takes up to {len(queue) * MAX_GAP // 60} minutes.")
    if confirm is None:
        if not sys.stdin.isatty():
            sys.exit("--live needs you to type SEND at a terminal; stdin is not a terminal. Nothing sent.")
        confirm = lambda: input("Type SEND to send, anything else to cancel: ").strip()
    if confirm() != "SEND":
        state.log(run_id, "live", "run_end", reason="cancelled at the SEND prompt")
        print("Cancelled. Nothing sent.")
        return run_id

    sent_this_run = 0
    stop_reason = None
    try:
        for idx, (line_no, row, subject, body) in enumerate(queue):
            addr = row["email"].lower()
            stop_reason = wait_for_gap(state, client, guard, run_start, sleep)
            if stop_reason:
                break
            if addr in state.suppression.load():
                state.log(run_id, "live", "skipped", addr, "added to suppression.csv during this run", row=line_no)
                continue
            try:
                attempt = state.ledger.reserve(addr)
            except Refused as e:
                state.log(run_id, "live", "skipped", addr, str(e), row=line_no)
                if e.rule == "cap":
                    for ln, r, _, _ in queue[idx + 1:]:
                        state.log(run_id, "live", "skipped", r["email"].lower(), str(e), row=ln)
                    break
                continue
            print(f"  sending {idx + 1}/{len(queue)} to {addr} ...", flush=True)
            try:
                res = client.call("send", to=addr, subject=subject, body=body, name=cfg["SENDER_NAME"])
            except RemoteError as e:
                status = "not_sent" if e.sent is False else ("sent" if e.sent is True else "unknown")
                state.ledger.finish(attempt, status, error=str(e))
                if status == "sent":
                    sent_this_run += 1
                    state.followup(addr, "pending", "first email sent")
                    state.log(run_id, "live", "sent", addr, f"sent, but Apps Script reported: {e}", row=line_no)
                else:
                    why = str(e) if status == "not_sent" else (
                        f"{e} -- outcome unknown: check Gmail Sent; this address stays blocked until you "
                        f"run --release {addr}")
                    state.log(run_id, "live", "failed", addr, why, row=line_no)
                stop_reason = guard.on_error(str(e))
                if stop_reason:
                    break
                continue
            state.ledger.finish(attempt, "sent", message_id=res.get("messageId"), thread_id=res.get("threadId"))
            state.followup(addr, "pending", "first email sent")
            sent_this_run += 1
            state.log(run_id, "live", "sent", addr, "", row=line_no, message_id=res.get("messageId"))
            print(f"  sent to {addr}")
            if res.get("remainingQuota") is not None and res["remainingQuota"] < 1 and idx + 1 < len(queue):
                stop_reason = "Gmail quota: remaining daily quota is 0"
                break
    except KeyboardInterrupt:
        stop_reason = None
        state.log(run_id, "live", "run_end", reason="interrupted with Ctrl-C")
        print("\nInterrupted.")
        _log_unsent(state, run_id, queue, "not attempted: run interrupted")
        return run_id

    if stop_reason:
        rec = state.write_stop(run_id, stop_reason, {
            "sent_this_run": sent_this_run,
            "sent_last_24h": len(state.ledger.counted()),
            "hard_bounces_this_run": guard.hard_bounces,
        })
        state.log(run_id, "live", "stop", reason=stop_reason)
        _log_unsent(state, run_id, queue, f"not attempted: run stopped ({stop_reason})")
        print(f"\nSTOPPED: {stop_reason}\nWritten to state/stops.jsonl at {rec['ts']}. "
              f"No further sends until you run --clear-stop.")
    state.log(run_id, "live", "run_end", reason=f"{sent_this_run} sent")
    return run_id


def _log_unsent(state: State, run_id: str, queue: list, reason: str) -> None:
    done = {e.get("email") for e in read_jsonl(state.log_path) if e.get("run") == run_id and e.get("email")}
    for line_no, row, _, _ in queue:
        if row["email"].lower() not in done:
            state.log(run_id, "live", "skipped", row["email"].lower(), reason, row=line_no)


# --------------------------------------------------------------------------- CLI

def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Personalised plain-text outreach from your own Gmail. Dry run by default.")
    p.add_argument("--live", action="store_true", help="really send (qa.py and check_assets must pass, then you type SEND)")
    p.add_argument("--csv", default=None, help="CSV file (default: outreach.csv next to this script)")
    p.add_argument("--limit", type=int, default=None, help="handle at most N eligible rows")
    p.add_argument("--scan", action="store_true", help="only pull opt-outs and bounces from Gmail")
    p.add_argument("--clear-stop", metavar="NOTE", help="clear the active stop after you have investigated it")
    p.add_argument("--release", metavar="EMAIL", help="unblock an address whose send outcome was unknown (after checking Gmail Sent)")
    args = p.parse_args(argv)

    state = State()
    cfg = load_env(state.env_path)
    csv_path = os.path.abspath(args.csv) if args.csv else state.csv_path

    if args.clear_stop is not None:
        stop = state.active_stop()
        if not stop:
            print("No active stop.")
            return 0
        if len(args.clear_stop.strip()) < 5:
            sys.exit("Say what you checked, e.g. --clear-stop \"bounces were a typo'd domain, rows fixed\"")
        append_jsonl(state.stops_path, {"type": "clear", "ts": now_iso(), "note": args.clear_stop.strip(), "cleared": stop["reason"]})
        print(f"Cleared stop from {stop['ts']}: {stop['reason']}")
        return 0

    if args.release:
        addr = args.release.strip().lower()
        status = state.ledger.status_of(addr)
        if status not in ("unknown", "in_flight"):
            sys.exit(f"{addr}: last send status is {status!r}; only an unknown outcome can be released.")
        state.ledger.release(addr)
        print(f"{addr} released; it can be emailed again on a later run.")
        return 0

    from report import print_run

    with run_lock(state):
        if args.scan:
            client = AppsScript(cfg["APPS_SCRIPT_URL"], cfg["SHARED_SECRET"])
            res = run_scan(client, state, None)
            print(f"opt-outs: {len(res['opt_outs'])}  hard bounces: {len(res['hard_bounces'])}  "
                  f"soft bounces: {len(res['soft_bounces'])}  replies: {len(res['replies'])}")
            for w in res["warnings"]:
                print(f"WARNING: {w}")
            if res["warnings"]:
                state.write_stop("scan", "Gmail warning in inbox: " + "; ".join(res["warnings"]), {"sent_this_run": 0})
            return 0
        try:
            if args.live:
                run_id = run_live(state, csv_path, cfg, args.limit)
            else:
                run_id = run_dry(state, csv_path, cfg, args.limit)
        except ValueError as e:
            sys.exit(str(e))
        print_run(run_id, home=state.home)
    return 0


if __name__ == "__main__":
    sys.exit(main())
