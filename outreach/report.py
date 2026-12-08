#!/usr/bin/env python3
"""Print what a run did: sent, skipped and failed, each with its reason.

  python3 report.py              the latest run
  python3 report.py --run ID     a specific run (ids are in state/log.jsonl)
  python3 report.py --list       list runs
  python3 report.py --stops      show state/stops.jsonl
"""
from __future__ import annotations

import argparse
import sys

from outreach import State, read_jsonl


def runs(home=None) -> list:
    seen = []
    for e in read_jsonl(State(home).log_path):
        if e.get("run") and e["run"] not in seen:
            seen.append(e["run"])
    return seen


def print_run(run_id=None, home=None, out=sys.stdout) -> None:
    st = State(home)
    events = read_jsonl(st.log_path)
    if run_id is None:
        ids = runs(home)
        if not ids:
            print("No runs logged yet.", file=out)
            return
        run_id = ids[-1]
    ev = [e for e in events if e.get("run") == run_id]
    mode = ev[0]["mode"] if ev else "?"
    groups = {"sent": [], "drafted": [], "skipped": [], "failed": []}
    for e in ev:
        if e["status"] in groups:
            groups[e["status"]].append(e)
    p = lambda s="": print(s, file=out)
    p()
    p(f"=== Report for {run_id} ({'DRY RUN: nothing sent' if mode == 'dry' else 'LIVE'}) ===")
    for e in ev:
        if e["status"] in ("run_start", "run_end", "stop"):
            p(f"{e['status']:>9}: {e['reason']}")
    if mode == "dry":
        p(f"\nDRAFTED to outbox (not sent): {len(groups['drafted'])}")
        for e in groups["drafted"]:
            extra = f"  [{e['reason']}]" if e.get("reason") else ""
            p(f"  - {e['email']} -> {e.get('file', '')}{extra}")
    p(f"\nSENT: {len(groups['sent'])}")
    for e in groups["sent"]:
        p(f"  - {e['email']}" + (f"  ({e['reason']})" if e.get("reason") else ""))
    p(f"\nSKIPPED: {len(groups['skipped'])}")
    for e in groups["skipped"]:
        where = f"line {e['row']}: " if e.get("row") else ""
        p(f"  - {where}{e['email'] or '(no email)'}: {e['reason']}")
    p(f"\nFAILED: {len(groups['failed'])}")
    for e in groups["failed"]:
        where = f"line {e['row']}: " if e.get("row") else ""
        p(f"  - {where}{e['email']}: {e['reason']}")
    remaining = st.ledger.remaining_today()
    p(f"\nSends left in the rolling 24 h window: {remaining} of 50")
    stop = st.active_stop()
    if stop:
        p(f"ACTIVE STOP ({stop['ts']}): {stop['reason']}  count={stop.get('count')}")
    p()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Report on outreach runs")
    ap.add_argument("--run")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--stops", action="store_true")
    args = ap.parse_args(argv)
    if args.list:
        for r in runs():
            print(r)
    elif args.stops:
        for s in read_jsonl(State().stops_path):
            print(s)
    else:
        print_run(args.run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
