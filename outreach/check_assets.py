#!/usr/bin/env python3
"""Verify the two attachments before anything is sent.

  python3 check_assets.py                      check the Drive files (VIDEO_FILE_ID, CV_FILE_ID) through the web app
  python3 check_assets.py --local video.mp4 cv.pdf   check local copies instead

Checks: both files exist; the video is a real MP4 (ftyp/moov/mdat box structure that adds
up to the file size, a video track, a duration) under 10 MB; the PDF has a valid header,
%%EOF, a startxref that points at an xref, and at least one page.
Exit 0 when both pass, 1 with each reason named when anything fails.
"""
from __future__ import annotations

import argparse
import base64
import os
import re
import struct
import sys
import zlib

MAX_VIDEO_BYTES = 10 * 1024 * 1024  # strictly under 10 MB
MAX_READ = 4 * 1024 * 1024


class LocalSource:
    def __init__(self, path: str):
        self.label = path
        self.path = path
        self.name = os.path.basename(path)
        self.mime = {".mp4": "video/mp4", ".m4v": "video/mp4", ".pdf": "application/pdf"}.get(
            os.path.splitext(path)[1].lower(), "unknown")
        self.size = os.path.getsize(path)

    def read(self, offset: int, length: int) -> bytes:
        with open(self.path, "rb") as f:
            f.seek(offset)
            return f.read(length)


class DriveSource:
    def __init__(self, client, which: str):
        self.client, self.which = client, which
        info = client.call("asset_info", which=which)
        self.name, self.size, self.mime = info["name"], int(info["size"]), info["mimeType"]
        self.label = f"Drive {which.upper()}_FILE_ID ({self.name})"

    def read(self, offset: int, length: int) -> bytes:
        out = b""
        while length > 0 and offset < self.size:
            n = min(length, MAX_READ)
            chunk = base64.b64decode(self.client.call("asset_read", which=self.which, offset=offset, length=n)["data"])
            if not chunk:
                break
            out += chunk
            offset += len(chunk)
            length -= len(chunk)
        return out


# ---------------------------------------------------------------------------- video

def check_video(src) -> list:
    p = []
    if src.size == 0:
        return [f"{src.label}: video is empty"]
    if src.size >= MAX_VIDEO_BYTES:
        p.append(f"{src.label}: video is {src.size:,} bytes; it must be under 10 MB ({MAX_VIDEO_BYTES:,} bytes)")
    if not src.mime.startswith("video/"):
        p.append(f"{src.label}: type is {src.mime}, not a video")

    boxes, off = [], 0
    while off < src.size and len(boxes) < 1000:
        hdr = src.read(off, 16)
        if len(hdr) < 8:
            p.append(f"{src.label}: truncated box header at byte {off}")
            break
        size, kind = struct.unpack(">I4s", hdr[:8])
        if size == 1:
            if len(hdr) < 16:
                p.append(f"{src.label}: truncated 64-bit box at byte {off}")
                break
            size = struct.unpack(">Q", hdr[8:16])[0]
        elif size == 0:
            size = src.size - off
        if not re.fullmatch(rb"[A-Za-z0-9 \xa9]{4}", kind) or size < 8 or off + size > src.size:
            p.append(f"{src.label}: not a valid MP4 (bad box {kind!r} of {size} bytes at byte {off})")
            break
        boxes.append((kind.decode("latin-1"), off, size))
        off += size
    kinds = [b[0] for b in boxes]
    if not kinds or kinds[0] != "ftyp":
        p.append(f"{src.label}: not an MP4 (no 'ftyp' box at the start)")
        return p
    if "moov" not in kinds:
        p.append(f"{src.label}: MP4 has no 'moov' box (unfinished or corrupt recording)")
    if "mdat" not in kinds:
        p.append(f"{src.label}: MP4 has no 'mdat' box (no media data)")
    if p:
        return p

    _, moov_off, moov_size = boxes[kinds.index("moov")]
    if moov_size > 2 * MAX_READ:
        return p + [f"{src.label}: 'moov' box is {moov_size:,} bytes, too large to inspect"]
    moov = src.read(moov_off, moov_size)
    handlers = [moov[i + 12:i + 16] for i in (m.start() for m in re.finditer(b"hdlr", moov))]
    if b"vide" not in handlers:
        p.append(f"{src.label}: MP4 has no video track")
    i = moov.find(b"mvhd")
    duration = 0.0
    if i >= 0:
        version = moov[i + 4]
        if version == 1:
            timescale, dur = struct.unpack(">IQ", moov[i + 24:i + 36])
        else:
            timescale, dur = struct.unpack(">II", moov[i + 16:i + 24])
        duration = dur / timescale if timescale else 0.0
    if duration <= 0:
        p.append(f"{src.label}: MP4 has no duration")
    if not p:
        print(f"  ok  video  {src.label}: {src.size / 1048576:.2f} MB, {duration:.1f} s, boxes {' '.join(kinds)}")
    return p


# ---------------------------------------------------------------------------- PDF

def count_pages(data: bytes) -> int:
    page_re = re.compile(rb"/Type\s*/Page(?![a-zA-Z])")
    n = len(page_re.findall(data))
    if n:
        return n
    # pages can live inside compressed object streams
    for m in re.finditer(rb"stream\r?\n", data):
        end = data.find(b"endstream", m.end())
        if end < 0:
            continue
        try:
            n += len(page_re.findall(zlib.decompress(data[m.end():end])))
        except zlib.error:
            try:
                n += len(page_re.findall(zlib.decompressobj().decompress(data[m.end():end])))
            except zlib.error:
                pass
    return n


def check_pdf(src) -> list:
    p = []
    if src.size == 0:
        return [f"{src.label}: PDF is empty"]
    if src.mime != "application/pdf":
        p.append(f"{src.label}: type is {src.mime}, not application/pdf")
    if src.size > 15 * 1024 * 1024:
        return p + [f"{src.label}: PDF is {src.size:,} bytes; keep the CV small (under 15 MB)"]
    data = src.read(0, src.size)
    m = re.match(rb"%PDF-(\d\.\d)", data[:1024].lstrip(b"\x00\xef\xbb\xbf"))
    if not m:
        return p + [f"{src.label}: does not start with a %PDF header; not a PDF"]
    tail = data[-2048:]
    if b"%%EOF" not in tail:
        p.append(f"{src.label}: no %%EOF marker at the end (truncated download?)")
    xrefs = re.findall(rb"startxref\s+(\d+)", tail)
    if not xrefs:
        p.append(f"{src.label}: no startxref; a PDF reader cannot locate its objects")
    else:
        off = int(xrefs[-1])
        target = data[off:off + 40] if off < len(data) else b""
        if not (target.startswith(b"xref") or re.match(rb"\s*\d+\s+\d+\s+obj", target)):
            p.append(f"{src.label}: startxref points to byte {off}, which is not a cross-reference table")
    if b"/Encrypt" in data:
        p.append(f"{src.label}: PDF is encrypted; a recipient may be asked for a password")
    pages = count_pages(data)
    if pages == 0:
        p.append(f"{src.label}: no pages found")
    if not p:
        print(f"  ok  cv     {src.label}: PDF {m.group(1).decode()}, {pages} page(s), {src.size / 1024:.0f} KB")
    return p


# ---------------------------------------------------------------------------- entry points

def check_drive(client) -> list:
    problems = []
    for which, fn in (("video", check_video), ("cv", check_pdf)):
        try:
            src = DriveSource(client, which)
        except Exception as e:  # RemoteError: missing id, no access, file trashed
            problems.append(f"{which.upper()}_FILE_ID: {e}")
            continue
        try:
            problems += fn(src)
        except Exception as e:
            problems.append(f"{src.label}: could not be read: {e}")
    return problems


def check_local(video_path: str, pdf_path: str) -> list:
    problems = []
    for path, fn in ((video_path, check_video), (pdf_path, check_pdf)):
        if not os.path.isfile(path):
            problems.append(f"{path}: file does not exist")
            continue
        problems += fn(LocalSource(path))
    return problems


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--local", nargs=2, metavar=("VIDEO", "PDF"), help="check local files instead of the Drive files")
    args = ap.parse_args(argv)
    if args.local:
        problems = check_local(*args.local)
    else:
        from outreach import AppsScript, State, load_env
        cfg = load_env(State().env_path)
        if not cfg["APPS_SCRIPT_URL"] or not cfg["SHARED_SECRET"]:
            print("FAIL: APPS_SCRIPT_URL and SHARED_SECRET must be set in .env (or use --local VIDEO PDF)")
            return 1
        problems = check_drive(AppsScript(cfg["APPS_SCRIPT_URL"], cfg["SHARED_SECRET"]))
    if problems:
        for x in problems:
            print(f"FAIL  {x}")
        return 1
    print("PASS: both attachments verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
