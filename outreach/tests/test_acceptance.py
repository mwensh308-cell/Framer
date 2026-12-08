"""Acceptance tests. Standard library only, no network:

  python3 -m unittest discover -s tests -v
"""
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)

import check_assets  # noqa: E402
import outreach as o  # noqa: E402

HEADER = "name,company,role,email,personal_line\n"
ROWS = [
    "Sara Adel,Nile Pay,Head of Product,sara@nilepay.example,Nile Pay launched InstaPay checkout for merchants in October.",
    "Omar Hany,Delta Foods,COO,omar@deltafoods.example,Delta Foods opened its third Alexandria branch this year.",
    "Lina Fahmy,Cairo Clinics,CTO,lina@cairoclinics.example,Your team posted a backend engineer role last week.",
]
NO_LINE = "Karim Said,Blank Co,CEO,karim@blank.example,"


def no_network(*a, **k):
    raise AssertionError("network was used")


class Base(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp()
        with open(os.path.join(self.home, ".env"), "w") as f:
            f.write("SENDER_NAME=Mostafa Nasser\nSENDER_EMAIL=me@example.com\n")
        self.cfg = o.load_env(os.path.join(self.home, ".env"))
        self._urlopen = urllib.request.urlopen
        urllib.request.urlopen = no_network

    def tearDown(self):
        urllib.request.urlopen = self._urlopen
        shutil.rmtree(self.home)

    def write_csv(self, lines):
        p = os.path.join(self.home, "outreach.csv")
        with open(p, "w", encoding="utf-8") as f:
            f.write(HEADER + "\n".join(lines) + "\n")
        return p


class DryRun(Base):
    def test_three_rows_write_three_files_and_send_nothing(self):
        st = o.State(self.home)
        run_id = o.run_dry(st, self.write_csv(ROWS), self.cfg)
        files = sorted(os.listdir(os.path.join(st.outbox, run_id)))
        self.assertEqual(len(files), 3)
        self.assertEqual(o.read_jsonl(st.ledger.path), [])  # no send attempt recorded
        with open(os.path.join(st.outbox, run_id, files[0]), encoding="utf-8") as fh:
            text = fh.read()
        self.assertIn("Subject: The tool your team keeps postponing", text)
        self.assertIn("Hi Sara,\n\nNile Pay launched InstaPay checkout for merchants in October. The video attached", text)
        self.assertNotIn("Two minutes, no deck.", text)
        self.assertTrue(text.rstrip().endswith("Mostafa Nasser\n\n" + o.OPT_OUT_LINE))
        self.assertNotIn("<", text.split("\n\n", 1)[1])

    def test_row_without_personal_line_is_skipped_with_reason_in_log(self):
        st = o.State(self.home)
        run_id = o.run_dry(st, self.write_csv(ROWS + [NO_LINE]), self.cfg)
        self.assertEqual(len(os.listdir(os.path.join(st.outbox, run_id))), 3)
        skipped = [e for e in o.read_jsonl(st.log_path) if e["status"] == "skipped"]
        self.assertEqual(len(skipped), 1)
        self.assertEqual(skipped[0]["email"], "karim@blank.example")
        self.assertIn("no personal_line", skipped[0]["reason"])
        buf = io.StringIO()
        from report import print_run
        print_run(run_id, home=self.home, out=buf)
        self.assertIn("SKIPPED: 1", buf.getvalue())
        self.assertIn("karim@blank.example: no personal_line", buf.getvalue())

    def test_compliment_is_skipped(self):
        st = o.State(self.home)
        o.run_dry(st, self.write_csv(["A B,C,D,a@b.example,I love what your team is building at C."]), self.cfg)
        skipped = [e for e in o.read_jsonl(st.log_path) if e["status"] == "skipped"]
        self.assertIn("compliment", skipped[0]["reason"])


class Counter(Base):
    def test_51st_send_is_refused_even_after_restart(self):
        clock = [1_800_000_000.0]
        st = o.State(self.home, clock=lambda: clock[0])
        for i in range(50):
            st.ledger.finish(st.ledger.reserve(f"p{i}@example.com"), "sent")
            clock[0] += 121
        restarted = o.State(self.home, clock=lambda: clock[0])
        with self.assertRaises(o.Refused) as cm:
            restarted.ledger.reserve("p50@example.com")
        self.assertEqual(cm.exception.rule, "cap")
        self.assertIn("#51 refused", str(cm.exception))
        # attempts recorded: exactly 50
        self.assertEqual(sum(1 for r in o.read_jsonl(st.ledger.path) if r["type"] == "attempt"), 50)


class FakeClient:
    """Stands in for the Apps Script web app."""

    def __init__(self, fail_with=None, bounces=0):
        self.sent, self.fail_with, self.bounces, self.calls = [], fail_with, bounces, 0

    def call(self, action, **kw):
        if action == "ping":
            return {"ok": True, "account": "me@example.com", "remainingQuota": 100}
        if action == "scan":
            msgs = []
            for i, addr in enumerate(self.sent[: self.bounces]):
                msgs.append({"id": f"b{i}", "from": "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
                             "date": 4_000_000_000, "subject": "Delivery Status Notification (Failure)",
                             "failed": addr, "body": "Address not found. 550 5.1.1 The email account does not exist."})
            msgs.append({"id": "r1", "from": "Sara <sara@nilepay.example>", "date": 4_000_000_000,
                         "subject": "Re: The tool your team keeps postponing", "body": "إلغاء من فضلك"})
            return {"ok": True, "now": 4_000_000_000, "messages": msgs}
        if action == "send":
            self.calls += 1
            if self.fail_with:
                raise o.RemoteError(self.fail_with, False)
            self.sent.append(kw["to"])
            return {"ok": True, "sent": True, "messageId": f"m{len(self.sent)}", "remainingQuota": 90}
        raise AssertionError(action)


class Live(Base):
    def run_live(self, client, rows):
        clock = [1_800_000_000.0]
        st = o.State(self.home, clock=lambda: clock[0])

        def sleep(s):
            clock[0] += s

        with redirect_stdout(io.StringIO()):
            o.run_live(st, self.write_csv(rows), self.cfg, client=client, confirm=lambda: "SEND",
                       sleep=sleep, assets_check=lambda: [], qa_check=lambda: (True, []))
        return st

    def test_live_sends_with_gaps_and_records_followups(self):
        client = FakeClient()
        st = self.run_live(client, ROWS)
        self.assertEqual(len(client.sent), 3)
        ts = [r["ts"] for r in o.read_jsonl(st.ledger.path) if r["type"] == "attempt"]
        self.assertTrue(all(b - a >= o.MIN_GAP for a, b in zip(ts, ts[1:])))
        # Sara replied with an Arabic opt-out during the run: suppressed, follow-up cancelled
        self.assertIn("sara@nilepay.example", st.suppression.load())
        f = o.read_json(st.followups_path, {})
        self.assertEqual(f["sara@nilepay.example"]["status"], "cancelled")
        self.assertEqual(f["omar@deltafoods.example"]["status"], "pending")

    def test_typing_anything_but_SEND_sends_nothing(self):
        client = FakeClient()
        st = o.State(self.home)
        with redirect_stdout(io.StringIO()):
            o.run_live(st, self.write_csv(ROWS), self.cfg, client=client, confirm=lambda: "send",
                       assets_check=lambda: [], qa_check=lambda: (True, []))
        self.assertEqual(client.calls, 0)

    def test_same_error_twice_stops_and_never_resumes(self):
        client = FakeClient(fail_with="Exception: something odd 123")
        st = self.run_live(client, ROWS)
        self.assertEqual(client.calls, 2)
        stop = st.active_stop()
        self.assertIn("same error twice", stop["reason"])
        self.assertEqual(stop["count"]["sent_this_run"], 0)
        with self.assertRaises(SystemExit):
            self.run_live(FakeClient(), ROWS)

    def test_quota_message_stops_immediately(self):
        client = FakeClient(fail_with="Service invoked too many times for one day: email.")
        st = self.run_live(client, ROWS)
        self.assertEqual(client.calls, 1)
        self.assertIn("rate-limit or quota", st.active_stop()["reason"])

    def test_more_than_three_hard_bounces_stop_the_run(self):
        rows = [f"P{i} Q,Co,Role,p{i}@co{i}.example,Co {i} moved its office to Giza in March." for i in range(8)]
        client = FakeClient(bounces=8)
        st = self.run_live(client, rows)
        self.assertLess(len(client.sent), 8)
        self.assertIn("hard bounces", st.active_stop()["reason"])
        self.assertTrue(all(a in st.suppression.load() for a in client.sent[:4]))


class Assets(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.dir)

    def test_real_files_pass_and_bad_files_fail_with_reasons(self):
        video = os.path.join(self.dir, "v.mp4")
        pdf = os.path.join(self.dir, "cv.pdf")
        if shutil.which("ffmpeg"):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=10",
                            "-pix_fmt", "yuv420p", video], check=True)
        else:
            self.skipTest("ffmpeg not installed to make a sample video")
        write_pdf(pdf)
        with redirect_stdout(io.StringIO()):
            self.assertEqual(check_assets.check_local(video, pdf), [])
        fake = os.path.join(self.dir, "fake.mp4")
        with open(fake, "wb") as f:
            f.write(b"this is not a video" * 10)
        problems = check_assets.check_local(fake, os.path.join(self.dir, "missing.pdf"))
        self.assertTrue(any("not a valid MP4" in p or "not an MP4" in p for p in problems), problems)
        self.assertTrue(any("does not exist" in p for p in problems), problems)
        big = os.path.join(self.dir, "big.mp4")
        with open(big, "wb") as f:
            f.write(struct.pack(">I4s", 11 * 1024 * 1024, b"ftyp") + b"\0" * (11 * 1024 * 1024 - 8))
        self.assertTrue(any("under 10 MB" in p for p in check_assets.check_local(big, pdf)))


def write_pdf(path):
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>"]
    out = b"%PDF-1.4\n"
    offsets = []
    for i, ob in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + ob + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 4\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % x for x in offsets)
    out += b"trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % xref
    with open(path, "wb") as f:
        f.write(out)


if __name__ == "__main__":
    unittest.main()
