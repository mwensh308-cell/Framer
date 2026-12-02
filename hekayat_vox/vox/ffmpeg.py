"""Thin ffmpeg / ffprobe helpers with readable errors."""
import json
import shutil
import subprocess

from . import log


class FFmpegError(RuntimeError):
    pass


def run(args, desc="ffmpeg"):
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error"] + [str(a) for a in args]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        tail = "\n".join(p.stderr.strip().splitlines()[-25:])
        raise FFmpegError(f"{desc} failed (exit {p.returncode})\n--- ffmpeg said ---\n{tail}\n"
                          f"--- command ---\n{' '.join(cmd)}")
    return p


def probe(path):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        raise FFmpegError(f"ffprobe could not read {path}: {p.stderr.strip()}")
    return json.loads(p.stdout)


def duration(path):
    return float(probe(path)["format"]["duration"])


def preflight():
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            raise FFmpegError(f"'{tool}' was not found on PATH. Install ffmpeg (see README) and try again.")
    ver = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout.splitlines()[0]
    filters = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
    encoders = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
    need = ["zoompan", "xfade", "sidechaincompress", "noise", "vignette", "amix", "loudnorm", "adelay"]
    missing = [f for f in need if f" {f} " not in filters]
    if " libx264 " not in encoders:
        missing.append("libx264 encoder")
    if missing:
        raise FFmpegError(f"your ffmpeg is missing: {', '.join(missing)}. Use a full build (ffmpeg 5 or newer).")
    log.ok(ver)
