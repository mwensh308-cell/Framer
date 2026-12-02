"""Small, readable progress logging (works on Windows consoles too)."""
import sys
import time

for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

_T0 = time.time()
_COLOR = sys.stdout.isatty()


def _c(code, text):
    return f"\033[{code}m{text}\033[0m" if _COLOR else text


def _clock():
    s = int(time.time() - _T0)
    return f"{s // 60:02d}:{s % 60:02d}"


def banner(text):
    print(_c("1;35", f"\n=== {text} ==="), flush=True)


def step(i, n, title):
    print(_c("1;36", f"\n[{i}/{n}] {title}") + _c("2", f"   (t+{_clock()})"), flush=True)


def info(msg):
    print(f"    {msg}", flush=True)


def ok(msg):
    print(_c("32", f"    ✓ {msg}"), flush=True)


def warn(msg):
    print(_c("33", f"    ! {msg}"), flush=True)


def fail(msg):
    print(_c("1;31", f"\n✗ {msg}"), file=sys.stderr, flush=True)


def elapsed():
    return _clock()
