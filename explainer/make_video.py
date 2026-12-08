#!/usr/bin/env python3
"""
make_video.py - turn content.json into a narrated 16:9 explainer video.

  python make_video.py            check everything, then render out/
  python make_video.py --check    run every check and print PASS/FAIL; render nothing
  python make_video.py --force    render even if a length limit fails (preview only)
  python make_video.py --clean    delete build/ first (audio/ is never touched)

Needs Python 3.8+, ffmpeg and ffprobe on PATH, and `pip install edge-tts`
for the default voice (not needed for scenes you record yourself).
"""
from __future__ import annotations

import argparse
import array
import asyncio
import hashlib
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import time
import wave
from pathlib import Path

# --------------------------------------------------------------------------
# Folders
# --------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent
CONTENT_FILE = ROOT / "content.json"
FONTS_DIR = ROOT / "assets" / "fonts"
NAME_CARD_ASSET = ROOT / "assets" / "name-card.png"
USER_AUDIO = ROOT / "audio"          # read only: never written or deleted
MUSIC_FILE = USER_AUDIO / "music.mp3"
BUILD = ROOT / "build"
OUT = ROOT / "out"
MASTER = OUT / "master-1080p.mp4"
EMAIL = OUT / "email-720p.mp4"
SRT = OUT / "captions.srt"

# --------------------------------------------------------------------------
# Rules from the brief
# --------------------------------------------------------------------------
MAX_TOTAL_S = 130.0
MAX_SCENE_S = 12.0
MAX_ONSCREEN_WORDS = 8
MAX_CAPTION_CHARS = 42
MAX_CAPTION_LINES = 2
AV_TOLERANCE_S = 0.3
PAD_S = 0.6                 # scene = narration + 0.6 s
XFADE_S = 0.3               # crossfade between scenes
ZOOM_END = 1.05             # zoom 1.00 -> 1.05 across each scene
WPM = 145
TARGET_LUFS = -16.0
TRUE_PEAK = -1.5
LRA = 11
MUSIC_LUFS = -30.0          # music bed sits ~14 LU under the voice
SAMPLE_RATE = 48000
EMAIL_HEIGHT = 720
EMAIL_MAX_BYTES = 18_000_000
DEFAULT_VOICE = "en-US-AndrewNeural"
DEFAULT_RATE = "+0%"
USER_AUDIO_EXTS = (".mp3", ".m4a", ".wav")

# --------------------------------------------------------------------------
# Look (sizes are pixels at 1080p and scale with the height)
# --------------------------------------------------------------------------
BG_COLOR = "0x101214"
TEXT_COLOR = "0xF2F2EE"
MUTED_COLOR = "0x8E939B"
FONT_BOLD = FONTS_DIR / "Inter-Bold.otf"
FONT_SEMIBOLD = FONTS_DIR / "Inter-SemiBold.otf"
FONT_REGULAR = FONTS_DIR / "Inter-Regular.otf"
CAPTION_FONT = "Inter SemiBold"
MARGIN_X = 160
TITLE_SIZE = 120
TITLE_MIN_SIZE = 60
TITLE_LINE_GAP = -6
TITLE_CENTER_Y = 0.43       # fraction of the height
NAME_SIZE = 34
EMAIL_SIZE = 28
NAME_TOP = 76
CAPTION_SIZE = 48           # em size in px (the brief's minimum for the big text is 60)
CAPTION_BOTTOM = 64
CAPTION_PAD = 24
CAPTION_BAND_ALPHA = 0x59   # ASS alpha: 00 opaque .. FF clear (0x59 = 65% opaque)
SUPERSAMPLE = 4             # cards are drawn 4x large so the zoom is smooth

# Bump one of these to force that part to be rebuilt.
TTS_CACHE, AUDIO_CACHE, VIDEO_CACHE = "2", "2", "3"
WORD_RE = re.compile(r"[0-9A-Za-zÀ-ɏ]+(?:['’][0-9A-Za-zÀ-ɏ]+)*")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
PLACEHOLDER_RE = re.compile(r"\{\{.*?\}\}")
RATE_RE = re.compile(r"^[+-]\d{1,3}%$")
TOP_KEYS = {"title", "name", "email", "resolution", "fps", "voice", "rate", "pronounce", "scenes"}
SCENE_KEYS = {"id", "onscreen", "narration", "seconds"}

FFMPEG_INSTALL = ("Install ffmpeg (ffprobe comes with it), then rerun.\n"
                  "       macOS: brew install ffmpeg   Ubuntu/Debian: sudo apt install ffmpeg   "
                  "Windows: winget install Gyan.FFmpeg")


class BuildError(Exception):
    """A problem that stops the build. `fix` says what to do about it."""

    def __init__(self, message: str, fix: str | None = None):
        super().__init__(message)
        self.fix = fix


class Check:
    def __init__(self, name, ok, detail="", fix="", limit=False):
        self.name, self.ok, self.detail, self.fix = name, ok, detail, fix
        self.limit = limit  # True: a length limit that --force may override


def log(msg=""):
    print(msg, flush=True)


def rel(p) -> str:
    """Path relative to this folder. ffmpeg runs here, so filter graphs never see spaces or colons."""
    return Path(os.path.relpath(p, ROOT)).as_posix()


def run(cmd, what=None):
    p = subprocess.run([str(c) for c in cmd], cwd=ROOT, capture_output=True,
                       text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        tail = "\n".join((p.stderr or "").strip().splitlines()[-12:])
        raise BuildError(f"{what or 'ffmpeg'} failed.\n  command: {' '.join(map(str, cmd))}\n{tail}",
                         "Read the error above. Then: python make_video.py --clean")
    return p


def sha(*parts) -> str:
    h = hashlib.sha256()
    for part in parts:
        h.update(part if isinstance(part, bytes) else str(part).encode("utf-8"))
        h.update(b"\0")
    return h.hexdigest()[:16]


def file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()[:16]


def fmt_s(t):
    return f"{t:.1f} s"


def mmss(t):
    t = int(round(t))
    return f"{t // 60}:{t % 60:02d}"


# --------------------------------------------------------------------------
# Tools
# --------------------------------------------------------------------------
def check_tools():
    for tool in ("ffmpeg", "ffprobe"):
        if shutil.which(tool) is None:
            raise BuildError(f"{tool} was not found on your PATH.", FFMPEG_INSTALL)
    filters = run(["ffmpeg", "-hide_banner", "-filters"], "ffmpeg -filters").stdout
    have = set(re.findall(r"^\s*[TSC.]{3}\s+(\S+)\s", filters, re.M))
    need = ["zoompan", "xfade", "subtitles", "drawtext", "loudnorm", "bbox", "overlay", "amix"]
    missing = [f for f in need if f not in have]
    encoders = run(["ffmpeg", "-hide_banner", "-encoders"], "ffmpeg -encoders").stdout
    have_enc = set(re.findall(r"^\s*[VAS][A-Z.]{5}\s+(\S+)", encoders, re.M))
    missing += [e for e in ("libx264", "aac") if e not in have_enc]
    if missing:
        raise BuildError(
            "Your ffmpeg build lacks: " + ", ".join(missing) + " (drawtext needs libfreetype, subtitles needs libass).",
            "Install a full ffmpeg build.\n       macOS: brew install ffmpeg-full   Ubuntu/Debian: sudo apt install ffmpeg   "
            "Windows: winget install Gyan.FFmpeg")
    for font in (FONT_BOLD, FONT_SEMIBOLD, FONT_REGULAR):
        if not font.is_file():
            raise BuildError(f"Font missing: {rel(font)}",
                             "Restore it from the repository: git checkout -- assets/fonts\n"
                             "       (or download Inter from https://rsms.me/inter/ into assets/fonts/)")


# --------------------------------------------------------------------------
# content.json
# --------------------------------------------------------------------------
def load_content():
    if not CONTENT_FILE.is_file():
        raise BuildError("content.json was not found next to make_video.py.",
                         "Restore it: git checkout -- content.json")
    try:
        data = json.loads(CONTENT_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise BuildError(f"content.json is not valid JSON: {e.msg} (line {e.lineno}, column {e.colno}).",
                         "Fix that line (usually a missing comma or quote), then: python make_video.py --check")
    errors, warnings = [], []
    if not isinstance(data, dict):
        raise BuildError("content.json must be one JSON object { ... }.", "Restore it: git checkout -- content.json")
    for k in data:
        if k not in TOP_KEYS:
            warnings.append(f'unknown top-level key "{k}" is ignored')
    if not isinstance(data.get("name"), str) or not data["name"].strip():
        errors.append('"name" must be your name (it goes on the name card)')
    if not isinstance(data.get("email", ""), str):
        errors.append('"email" must be text')
    res = data.get("resolution", [1920, 1080])
    if (not isinstance(res, list) or len(res) != 2 or not all(isinstance(v, int) and v > 0 for v in res)
            or res[0] % 2 or res[1] % 2 or res[0] * 9 != res[1] * 16 or res[1] < 360):
        errors.append('"resolution" must be a 16:9 pair of even numbers, e.g. [1920, 1080]')
    fps = data.get("fps", 30)
    if not isinstance(fps, int) or isinstance(fps, bool) or not 12 <= fps <= 60 or SAMPLE_RATE % fps:
        errors.append('"fps" must be a whole number that divides 48000, e.g. 24, 25 or 30')
    if not isinstance(data.get("voice", DEFAULT_VOICE), str):
        errors.append('"voice" must be an edge-tts voice name, e.g. "en-US-AndrewNeural"')
    if not RATE_RE.match(str(data.get("rate", DEFAULT_RATE))):
        errors.append('"rate" must look like "+0%", "-10%" or "+5%"')
    pron = data.get("pronounce", {})
    if not isinstance(pron, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in pron.items()):
        errors.append('"pronounce" must map words to how the voice should say them, e.g. {"Paymob": "Pay mob"}')
    scenes = data.get("scenes")
    if not isinstance(scenes, list) or not scenes:
        errors.append('"scenes" must be a list with at least one scene')
        scenes = []
    seen = set()
    for i, sc in enumerate(scenes, 1):
        if not isinstance(sc, dict):
            errors.append(f"scene #{i} must be an object {{...}}")
            continue
        sid = sc.get("id")
        if not isinstance(sid, str) or not ID_RE.match(sid):
            errors.append(f'scene #{i}: "id" must be letters, digits, "-" or "_" (e.g. "scene-0{i}")')
            continue
        if sid in seen:
            errors.append(f'scene #{i}: id "{sid}" is used twice')
        seen.add(sid)
        for k in sc:
            if k not in SCENE_KEYS:
                warnings.append(f'{sid}: unknown key "{k}" is ignored')
        for k in ("onscreen", "narration"):
            if not isinstance(sc.get(k, ""), str):
                errors.append(f'{sid}: "{k}" must be text')
        if "seconds" in sc and (isinstance(sc["seconds"], bool) or not isinstance(sc["seconds"], (int, float))
                                or sc["seconds"] <= 0):
            errors.append(f'{sid}: "seconds" must be a positive number (or remove it)')
    if errors:
        raise BuildError("content.json has problems:\n  - " + "\n  - ".join(errors),
                         "Edit content.json, then: python make_video.py --check")
    data.setdefault("email", "")
    data.setdefault("resolution", [1920, 1080])
    data.setdefault("fps", 30)
    data.setdefault("voice", DEFAULT_VOICE)
    data.setdefault("rate", DEFAULT_RATE)
    data.setdefault("pronounce", {})
    for sc in scenes:
        sc["onscreen"] = sc.get("onscreen", "").strip()
        sc["narration"] = " ".join(sc.get("narration", "").split())
    return data, warnings


def find_placeholders(node, path="content.json"):
    found = []
    if isinstance(node, dict):
        for k, v in node.items():
            found += find_placeholders(v, f"{path}.{k}" if path != "content.json" else k)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            label = node[i].get("id") if isinstance(node[i], dict) and node[i].get("id") else f"{path}[{i}]"
            found += find_placeholders(v, label)
    elif isinstance(node, str):
        for m in PLACEHOLDER_RE.findall(node):
            found.append(f"{path}: {m}")
        if node.strip() in ("...", "…"):
            found.append(f'{path}: "{node.strip()}"')
    return found


# --------------------------------------------------------------------------
# Voice (edge-tts) and pronunciation
# --------------------------------------------------------------------------
def user_audio_for(sid):
    for ext in USER_AUDIO_EXTS:
        p = USER_AUDIO / f"{sid}{ext}"
        if p.is_file():
            return p
    return None


def apply_pronounce(text, pronounce):
    """Return (text the voice reads, groups). Each group is (written words, spoken words)."""
    words = [(m.start(), m.end(), m.group()) for m in WORD_RE.finditer(text)]
    keys = sorted(((k, WORD_RE.findall(k)) for k in pronounce if WORD_RE.findall(k)), key=lambda kv: -len(kv[1]))
    out, groups, pos, i = [], [], 0, 0
    while i < len(words):
        hit = None
        for k, kw in keys:
            if [w[2] for w in words[i:i + len(kw)]] == kw:
                hit = (k, len(kw))
                break
        if hit:
            k, n = hit
            out += [text[pos:words[i][0]], pronounce[k]]
            pos = words[i + n - 1][1]
            groups.append((n, len(WORD_RE.findall(pronounce[k]))))
            i += n
        else:
            groups.append((1, 1))
            i += 1
    out.append(text[pos:])
    return "".join(out), groups


def map_word_times(groups, events):
    """Spoken-word timings -> written-word timings, or None if they do not line up."""
    if not events or sum(g[1] for g in groups) != len(events):
        return None
    res, j = [], 0
    for n_written, n_spoken in groups:
        if n_spoken == 0:
            t = res[-1][1] if res else 0.0
            res += [(t, t)] * n_written
            continue
        s, e = events[j][0], events[j + n_spoken - 1][1]
        j += n_spoken
        step = (e - s) / n_written
        res += [(s + k * step, s + (k + 1) * step) for k in range(n_written)]
    return res


def trust_env_ca(edge_tts_module):
    """Behind a proxy that re-signs TLS, SSL_CERT_FILE names the CA bundle. Make edge-tts use it too."""
    ca = os.environ.get("SSL_CERT_FILE")
    if not ca or not os.path.isfile(ca):
        return
    import ssl
    ctx = ssl.create_default_context(cafile=ca)
    for name in ("communicate", "network", "voices"):
        mod = sys.modules.get(f"{edge_tts_module.__name__}.{name}")
        if mod is not None and hasattr(mod, "SSL_CTX"):
            mod.SSL_CTX = ctx


def synthesize(sid, text, voice, rate, out_mp3: Path):
    try:
        import edge_tts
    except ImportError:
        raise BuildError(f"{sid} needs the default voice, but edge-tts is not installed.",
                         f"pip install edge-tts   (or record audio/{sid}.mp3)")
    trust_env_ca(edge_tts)

    async def go():
        try:
            com = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
        except TypeError:  # edge-tts < 7 sends word boundaries by default
            com = edge_tts.Communicate(text, voice, rate=rate)
        audio, events = bytearray(), []
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                audio.extend(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                s = chunk["offset"] / 1e7
                events.append([round(s, 4), round(s + chunk["duration"] / 1e7, 4)])
        return bytes(audio), events

    last = None
    for attempt in range(3):
        try:
            audio, events = asyncio.run(go())
            if len(audio) < 1000:
                raise RuntimeError("edge-tts returned no audio")
            tmp = out_mp3.with_suffix(".part")
            tmp.write_bytes(audio)
            os.replace(tmp, out_mp3)
            return events
        except Exception as e:  # network trouble, bad voice name, ...
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise BuildError(f"edge-tts could not make the voice for {sid}: {type(last).__name__}: {last}",
                     f'Check your internet connection and the "voice" name, then rerun; or record audio/{sid}.mp3')


def ensure_tts(scene, content):
    sid = scene["id"]
    spoken, groups = apply_pronounce(scene["narration"], content["pronounce"])
    key = sha(TTS_CACHE, content["voice"], content["rate"], spoken)
    d = BUILD / "audio"
    d.mkdir(parents=True, exist_ok=True)
    mp3, meta_p = d / f"{sid}.mp3", d / f"{sid}.json"
    if mp3.is_file() and meta_p.is_file():
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        if meta.get("key") == key and mp3.stat().st_size > 1000:
            return mp3, meta, groups
    log(f"  {sid}: generating voice ({content['voice']}, rate {content['rate']})")
    events = synthesize(sid, spoken, content["voice"], content["rate"], mp3)
    meta = {"key": key, "voice": content["voice"], "rate": content["rate"], "spoken": spoken, "events": events}
    meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    return mp3, meta, groups


# --------------------------------------------------------------------------
# Audio: loudness, trimming, pauses
# --------------------------------------------------------------------------
def loudnorm_measure(path: Path, pre=""):
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", rel(path), "-vn", "-af",
             f"{pre}loudnorm=I={TARGET_LUFS}:TP={TRUE_PEAK}:LRA={LRA}:print_format=json", "-f", "null", "-"],
            f"loudness measurement of {rel(path)}")
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p.stderr, re.S)
    if not m:
        raise BuildError(f"Could not measure loudness of {rel(path)}.", "Check that the file plays, then rerun.")
    j = json.loads(m.group())
    return {k: float(v) for k, v in j.items() if k != "normalization_type"}


def read_wav(path: Path):
    with wave.open(str(path), "rb") as w:
        if w.getsampwidth() != 2 or w.getnchannels() != 1:
            raise BuildError(f"Unexpected WAV format in {rel(path)}.", "python make_video.py --clean")
        data = w.readframes(w.getnframes())
        sr = w.getframerate()
    a = array.array("h")
    a.frombytes(data)
    if sys.byteorder == "big":
        a.byteswap()
    return a, sr


def write_wav(path: Path, samples, sr=SAMPLE_RATE):
    a = array.array("h", samples)
    if sys.byteorder == "big":
        a.byteswap()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(a.tobytes())


def window_db(samples, sr, win_s=0.01):
    win = max(1, int(sr * win_s))
    out = []
    for i in range(0, len(samples) - win + 1, win):
        seg = samples[i:i + win]
        ms = sum(x * x for x in seg) / win
        out.append(10 * math.log10(ms / (32768.0 ** 2)) if ms > 0 else -120.0)
    return out


def speech_map(samples, sr):
    """Find where speech starts and ends, and the pauses inside it (all in seconds)."""
    dbs = window_db(samples, sr)
    if not dbs:
        return None
    srt = sorted(dbs)
    noise = srt[int(0.10 * (len(srt) - 1))]
    loud = srt[int(0.90 * (len(srt) - 1))]
    thr = min(-25.0, max(noise + 10.0, loud - 35.0))
    speech = [d > thr for d in dbs]
    if not any(speech) or loud < -45:
        return None
    first = speech.index(True)
    last = len(speech) - 1 - speech[::-1].index(True)
    pauses, run_start = [], None
    for i in range(first, last + 1):
        if not speech[i] and run_start is None:
            run_start = i
        elif speech[i] and run_start is not None:
            if i - run_start >= 15:  # 150 ms or longer
                pauses.append((run_start * 0.01, i * 0.01))
            run_start = None
    return {"first": first * 0.01, "last": (last + 1) * 0.01, "pauses": pauses, "loud_db": loud}


def prepare_audio(scene, content):
    """Make build/norm/<id>.wav: mono 48 kHz, -16 LUFS, leading/trailing silence trimmed."""
    sid = scene["id"]
    user = user_audio_for(sid)
    if user is not None:
        src, source, events, groups = user, "file", None, None
    else:
        src, tmeta, groups = ensure_tts(scene, content)
        source, events = "tts", tmeta["events"]
    d = BUILD / "norm"
    d.mkdir(parents=True, exist_ok=True)
    wav, meta_p = d / f"{sid}.wav", d / f"{sid}.json"
    key = sha(AUDIO_CACHE, file_hash(src), TARGET_LUFS, TRUE_PEAK, LRA, SAMPLE_RATE)
    meta = None
    if wav.is_file() and meta_p.is_file():
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        if meta.get("key") != key:
            meta = None
    if meta is None:
        pre = "aformat=channel_layouts=mono,"
        m = loudnorm_measure(src, pre)
        if m["input_i"] < -55:
            return {"source": source, "src": rel(src), "error": f"{rel(src)} is silent"}
        full = d / f"{sid}.full.wav"
        af = (f"{pre}loudnorm=I={TARGET_LUFS}:TP={TRUE_PEAK}:LRA={LRA}:measured_I={m['input_i']}:"
              f"measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
              f"offset={m['target_offset']}:linear=true,aresample={SAMPLE_RATE}")
        run(["ffmpeg", "-hide_banner", "-y", "-i", rel(src), "-vn", "-af", af, "-ac", "1", "-c:a", "pcm_s16le",
             "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", rel(full)],
            f"normalising {sid}")
        samples, sr = read_wav(full)
        sm = speech_map(samples, sr)
        if sm is None:
            return {"source": source, "src": rel(src), "error": f"{rel(src)} is silent"}
        start = max(0.0, sm["first"] - 0.12)
        end = min(len(samples) / sr, sm["last"] + 0.20)
        a, b = int(start * sr), int(end * sr)
        write_wav(wav, samples[a:b], sr)
        full.unlink()
        meta = {"key": key, "trim_start": a / sr, "samples": b - a, "dur": (b - a) / sr,
                "pauses": [(round(p0 - a / sr, 3), round(p1 - a / sr, 3)) for p0, p1 in sm["pauses"]],
                "lufs_in": m["input_i"]}
        meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    out = dict(meta, source=source, src=rel(src), wav=wav)
    words = map_word_times(groups, events) if events else None
    if words:
        t0, dur = meta["trim_start"], meta["dur"]
        words = [(min(max(s - t0, 0.0), dur), min(max(e - t0, 0.0), dur)) for s, e in words]
    out["words"] = words
    return out


# --------------------------------------------------------------------------
# Captions
# --------------------------------------------------------------------------
def split_sentences(text):
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def display_tokens(sentence):
    """Whitespace tokens; a token with no letters or digits rides along with its neighbour."""
    toks = []
    for t in sentence.split():
        if not WORD_RE.search(t) and toks:
            toks[-1] += " " + t
        elif toks and not WORD_RE.search(toks[-1]):
            toks[-1] += " " + t
        else:
            toks.append(t)
    return toks


def wrap_two(tokens):
    text = " ".join(tokens)
    if len(text) <= MAX_CAPTION_CHARS:
        return [text]
    best = None
    for k in range(1, len(tokens)):
        a, b = " ".join(tokens[:k]), " ".join(tokens[k:])
        if len(a) <= MAX_CAPTION_CHARS and len(b) <= MAX_CAPTION_CHARS:
            score = (max(len(a), len(b)), 0 if tokens[k - 1][-1] in ",;:" else 1)
            if best is None or score < best[0]:
                best = (score, [a, b])
    return best[1] if best else None


def chunk_sentence(tokens):
    """Fewest cues that each fit two lines of 42 characters; prefer breaks after commas."""
    n = len(tokens)
    INF = float("inf")
    best = [(INF, -1)] * (n + 1)
    best[0] = (0.0, -1)
    for i in range(1, n + 1):
        for j in range(i - 1, -1, -1):
            seg = tokens[j:i]
            if len(" ".join(seg)) > MAX_CAPTION_CHARS * MAX_CAPTION_LINES + 1:
                break
            if best[j][0] == INF or wrap_two(seg) is None:
                continue
            soft = 0 if (i == n or tokens[i - 1][-1] in ",;:") else 8
            short = max(0, 24 - len(" ".join(seg))) * 0.3
            cost = best[j][0] + 100 + soft + short
            if cost < best[i][0]:
                best[i] = (cost, j)
    if best[n][0] == INF:  # a single word longer than a caption line
        return [[t] for t in tokens]
    chunks, i = [], n
    while i > 0:
        j = best[i][1]
        chunks.append(tokens[j:i])
        i = j
    return chunks[::-1]


def scene_cues(narration, audio, slot_end):
    """Cues in scene-local seconds: list of (start, end, lines). Nothing runs past slot_end."""
    chunks = []  # (lines, first_word_index, last_word_index)
    wi = 0
    for sentence in split_sentences(narration):
        for chunk in chunk_sentence(display_tokens(sentence)):
            n = sum(len(WORD_RE.findall(t)) for t in chunk)
            lines = wrap_two(chunk) or [" ".join(chunk)]
            chunks.append((lines, wi, wi + max(n, 1) - 1))
            wi += n
    dur = audio["dur"]
    words = audio.get("words")
    if words and len(words) == wi:
        spans = [(words[a][0], words[b][1]) for _, a, b in chunks]
    else:
        spans = estimate_spans([sum(len(x) for x in c[0]) for c in chunks], dur, audio.get("pauses", []))
    cues = []
    for k, ((lines, _, _), (s, e)) in enumerate(zip(chunks, spans)):
        nxt = spans[k + 1][0] if k + 1 < len(spans) else None
        limit = nxt if nxt is not None else min(dur + 0.25, slot_end)
        end = e + 0.3
        if nxt is not None and nxt - e <= 0.6:
            end = nxt
        end = min(max(end, s + 1.0), limit)
        cues.append((max(0.0, s), max(end, s + 0.2), lines))
    return cues


def estimate_spans(weights, dur, pauses):
    """No word timings (your own recording): split by text length, then snap to the nearest pause."""
    total = float(sum(weights)) or 1.0
    avg = dur / max(1, len(weights))
    starts, ends, used, cum = [0.0], [], set(), 0.0
    for w in weights[:-1]:
        cum += w
        b = dur * cum / total
        cand = [(abs((p0 + p1) / 2 - b), idx) for idx, (p0, p1) in enumerate(pauses)
                if idx not in used and p0 > starts[-1] + 0.3]
        cand.sort()
        if cand and cand[0][0] <= max(0.8, 0.3 * avg):
            idx = cand[0][1]
            used.add(idx)
            ends.append(pauses[idx][0])
            starts.append(pauses[idx][1])
        else:
            ends.append(b)
            starts.append(b)
    ends.append(dur)
    return list(zip(starts, ends))


def srt_time(t):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def ass_time(t):
    cs = int(round(t * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def write_captions(plan, W, H):
    k = H / 1080
    fs = round(CAPTION_SIZE * 1.21 * k)   # ASS size = line pitch = ascender + descender (1.21 em for Inter)
    pad = round(CAPTION_PAD * k)
    slack = round(0.21 * CAPTION_SIZE * k)  # space between line top and the tallest letters
    bottom = H - round(CAPTION_BOTTOM * k)
    srt, ass = [], []
    n = 0
    for sc in plan["scenes"]:
        for s, e, lines in sc["cues"]:
            n += 1
            gs, ge = sc["narr_start"] + s, sc["narr_start"] + e
            srt.append(f"{n}\n{srt_time(gs)} --> {srt_time(ge)}\n" + "\n".join(lines) + "\n")
            band_h = len(lines) * fs + 2 * pad - slack
            top = bottom - band_h
            safe = [ln.replace("\\", "/").replace("{", "(").replace("}", ")") for ln in lines]
            ass.append(f"Dialogue: 0,{ass_time(gs)},{ass_time(ge)},Band,,0,0,0,,"
                       f"{{\\an7\\pos(0,{top})\\p1}}m 0 0 l {W} 0 l {W} {band_h} l 0 {band_h}{{\\p0}}")
            ass.append(f"Dialogue: 1,{ass_time(gs)},{ass_time(ge)},Cap,,0,0,0,,"
                       f"{{\\an2\\pos({W // 2},{bottom - pad})}}" + "\\N".join(safe))
    OUT.mkdir(parents=True, exist_ok=True)
    SRT.write_text("\n".join(srt), encoding="utf-8")
    header = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {W}\nPlayResY: {H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\nYCbCr Matrix: TV.709\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Cap,{CAPTION_FONT},{fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,0,0,0,1\n"
        f"Style: Band,{CAPTION_FONT},{fs},&H{CAPTION_BAND_ALPHA:02X}000000,&H{CAPTION_BAND_ALPHA:02X}000000,"
        "&HFF000000,&HFF000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    ass_path = BUILD / "captions.ass"
    ass_path.write_text(header + "\n".join(ass) + "\n", encoding="utf-8")
    return ass_path, n


# --------------------------------------------------------------------------
# Plan: frame-exact timing for every scene
# --------------------------------------------------------------------------
def make_plan(content, audios):
    fps = content["fps"]
    X = round(XFADE_S * fps)
    spf = SAMPLE_RATE // fps
    scenes, start, problems = [], 0, []
    n = len(content["scenes"])
    for i, (sc, au) in enumerate(zip(content["scenes"], audios)):
        need = au["dur"] + PAD_S
        if "seconds" in sc:
            frames = int(round(sc["seconds"] * fps))
            if frames / fps + 1e-6 < need:
                problems.append(f'{sc["id"]}: "seconds" is {sc["seconds"]} but its narration needs '
                                f"{need:.2f} s ({au['dur']:.2f} s + {PAD_S} s)")
                frames = math.ceil(need * fps - 1e-6)
        else:
            frames = math.ceil(need * fps - 1e-6)
        scenes.append({"id": sc["id"], "frames": frames, "start_frame": start,
                       "narr_start": (start + X) / fps, "audio": au,
                       "cues": scene_cues(sc["narration"], au, (frames - 2 * X) / fps)})
        start += frames - (X if i < n - 1 else 0)
    total_frames = start
    return {"fps": fps, "X": X, "spf": spf, "scenes": scenes, "total_frames": total_frames,
            "video_s": total_frames / fps, "audio_s": total_frames * spf / SAMPLE_RATE, "problems": problems}


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------
def run_checks(content):
    W, H = content["resolution"]
    scenes = content["scenes"]
    checks = []
    empty = [f'{s["id"]}: {k} is empty' for s in scenes for k in ("narration", "onscreen") if not s[k]]
    checks.append(Check("Every scene has narration and onscreen text", not empty,
                        "; ".join(empty) or f"{len(scenes)} scenes",
                        "Fill in the empty text for " + ", ".join(sorted({e.split(':')[0] for e in empty}))
                        + " in content.json, then: python make_video.py --check"))
    long_on = [(s["id"], len(s["onscreen"].split())) for s in scenes if len(s["onscreen"].split()) > MAX_ONSCREEN_WORDS]
    most = max(scenes, key=lambda s: len(s["onscreen"].split()))
    checks.append(Check(f"No onscreen line longer than {MAX_ONSCREEN_WORDS} words", not long_on,
                        ", ".join(f"{i}: {n} words" for i, n in long_on)
                        or f'longest: {len(most["onscreen"].split())} words ({most["id"]})',
                        "Shorten onscreen for " + ", ".join(i for i, _ in long_on)
                        + " in content.json, then: python make_video.py --check"))
    ph = find_placeholders(content)
    checks.append(Check("No {{...}} placeholder left anywhere", not ph, "; ".join(ph) or "none found",
                        "Replace " + "; ".join(ph) + " in content.json, then: python make_video.py --check"))

    # Audio for every scene (TTS is generated here if needed)
    audios, missing, fixes = [], [], []
    for sc in scenes:
        if not sc["narration"]:
            audios.append(None)
            missing.append(f'{sc["id"]}: no narration')
            fixes.append(f'Add narration for {sc["id"]} in content.json')
            continue
        try:
            au = prepare_audio(sc, content)
        except BuildError as e:
            user = user_audio_for(sc["id"])
            if user is not None:
                au = {"error": f"{rel(user)} could not be read",
                      "fix": f"Check that {rel(user)} plays (or export it again as mp3), or delete it to use the voice"}
            else:
                au = {"error": str(e).splitlines()[0], "fix": e.fix}
        audios.append(au)
        if au.get("error"):
            missing.append(f'{sc["id"]}: {au["error"]}')
            fixes.append(au.get("fix") or f"Record {au['src']} again (it is silent), or delete it to use the voice")
    n_tts = sum(1 for a in audios if a and not a.get("error") and a["source"] == "tts")
    n_file = sum(1 for a in audios if a and not a.get("error") and a["source"] == "file")
    fix_audio = "; ".join(dict.fromkeys(fixes)) + ". Then: python make_video.py --check"
    checks.append(Check("Every scene has an audio source (TTS or audio/ file), none silent", not missing,
                        "; ".join(missing) or f"{n_tts} TTS, {n_file} from audio/", fix_audio))

    plan = None
    if all(a and not a.get("error") for a in audios):
        plan = make_plan(content, audios)
        lens = [(s["id"], s["frames"] / plan["fps"]) for s in plan["scenes"]]
        over = [(i, t) for i, t in lens if t > MAX_SCENE_S + 1e-9]
        checks.append(Check(f"Total duration at most {MAX_TOTAL_S:.0f} s", plan["video_s"] <= MAX_TOTAL_S,
                            f'{fmt_s(plan["video_s"])} ({mmss(plan["video_s"])})',
                            'Shorten the narration (or speed the voice up with "rate", e.g. "+5%"), then: '
                            "python make_video.py --check", limit=True))
        longest = max(lens, key=lambda x: x[1])
        checks.append(Check(f"No single scene longer than {MAX_SCENE_S:.0f} s", not over,
                            ", ".join(f"{i} {t:.1f} s" for i, t in over) or f"longest: {longest[0]} {longest[1]:.1f} s",
                            "Split " + ", ".join(i for i, _ in over) + " into two scenes each (or shorten the "
                            "narration) in content.json, then: python make_video.py --check", limit=True))
        diff = abs(plan["video_s"] - plan["audio_s"])
        fits = not plan["problems"]
        checks.append(Check(f"Audio and video within {AV_TOLERANCE_S} s; every narration fits its scene",
                            diff < AV_TOLERANCE_S and fits,
                            "; ".join(plan["problems"]) or f'video {plan["video_s"]:.2f} s, audio {plan["audio_s"]:.2f} s',
                            'Raise or remove "seconds" for the scenes named above, then: python make_video.py --check'))
        lines = [(s["id"], ln) for s in plan["scenes"] for c in s["cues"] for ln in c[2]]
        bad = [(i, ln) for i, ln in lines if len(ln) > MAX_CAPTION_CHARS]
        lmax = max((len(ln) for _, ln in lines), default=0)
        checks.append(Check(f"No caption line longer than {MAX_CAPTION_CHARS} characters", not bad,
                            "; ".join(f"{i}: {ln!r}" for i, ln in bad) or f"longest line: {lmax} characters",
                            "A single word is longer than a caption line; break it up in content.json"))
    else:
        for name in (f"Total duration at most {MAX_TOTAL_S:.0f} s", f"No single scene longer than {MAX_SCENE_S:.0f} s",
                     f"Audio and video within {AV_TOLERANCE_S} s; every narration fits its scene",
                     f"No caption line longer than {MAX_CAPTION_CHARS} characters"):
            checks.append(Check(name, False, "cannot measure until every scene has audio",
                                "Fix the audio line above first"))
    return checks, plan, audios


def print_report(content, checks, plan, audios):
    scenes = content["scenes"]
    log("")
    log(f"{'SCENE':<10} {'VOICE':<6} {'WORDS':>5} {'AUDIO':>7} {'SCENE':>7} {'CUES':>4}  ONSCREEN")
    for i, sc in enumerate(scenes):
        au = audios[i] if audios else None
        words = len(WORD_RE.findall(sc["narration"]))
        if plan:
            ps = plan["scenes"][i]
            log(f"{sc['id']:<10} {au['source']:<6} {words:>5} {au['dur']:>6.2f}s "
                f"{ps['frames'] / plan['fps']:>6.2f}s {len(ps['cues']):>4}  {sc['onscreen']}")
        else:
            src = au["source"] if au and not au.get("error") else "-"
            dur = f"{au['dur']:>6.2f}s" if au and not au.get("error") else "      -"
            log(f"{sc['id']:<10} {src:<6} {words:>5} {dur} {'-':>7} {'-':>4}  {sc['onscreen']}")
    log("")
    width = max(len(c.name) for c in checks) + 2
    log(f"{'CHECK':<{width}}{'RESULT':<8}DETAIL")
    for c in checks:
        log(f"{c.name:<{width}}{'PASS' if c.ok else 'FAIL':<8}{c.detail}")
    total_words = sum(len(WORD_RE.findall(s["narration"])) for s in scenes)
    est = total_words / WPM * 60
    log("")
    log(f"Total words: {total_words}.  Estimated speaking time at {WPM} words per minute: "
        f"{mmss(est)} ({est:.0f} s).")
    if plan:
        spoken = sum(s["audio"]["dur"] for s in plan["scenes"])
        split = sum(1 for sc in scenes for sen in split_sentences(sc["narration"])
                    if len(chunk_sentence(display_tokens(sen))) > 1)
        log(f"Narration as recorded/voiced: {mmss(spoken)} ({spoken:.1f} s); "
            f"video with padding and crossfades: {mmss(plan['video_s'])} ({plan['video_s']:.1f} s).")
        if split:
            log(f"Note: {split} sentence(s) are longer than two 42-character lines, so each is shown as "
                f"two or more cues in a row.")
    failed = [c for c in checks if not c.ok]
    if failed:
        log("")
        for c in failed:
            log(f"FAIL: {c.name}\n  fix: {c.fix}")


# --------------------------------------------------------------------------
# Visuals
# --------------------------------------------------------------------------
def est_width(text, size):
    w = 0.0
    for ch in text:
        if ch == " ":
            w += 0.26
        elif ch in ",.;:'’!|":
            w += 0.30
        elif ch in "ilIjtf()[]1":
            w += 0.38
        elif ch in "mwMW":
            w += 0.92
        elif ch.isupper() or ch.isdigit():
            w += 0.72
        else:
            w += 0.60
    return w * size


WEAK_LINE_ENDS = {"a", "an", "the", "of", "to", "in", "on", "at", "by", "for", "with", "from", "el", "al", "my"}


def wrap_title(text, size, max_w):
    """Fewest lines that fit; among those, break after commas, keep short words with the next
    word ("El Alameya"), then balance the line widths."""
    words = text.split()
    for n_lines in range(1, min(4, len(words)) + 1):
        best = None
        for cuts in _cut_points(len(words), n_lines):
            lines = [" ".join(words[a:b]) for a, b in zip((0,) + cuts, cuts + (len(words),))]
            widest = max(est_width(ln, size) for ln in lines)
            if widest > max_w:
                continue
            penalty = 0.0
            for c in cuts:
                end = words[c - 1]
                if end[-1] in ",;:\u2014\u2013":
                    continue
                penalty += 2.0 * size if end.lower() in WEAK_LINE_ENDS else 1.6 * size
            score = widest + penalty
            if best is None or score < best[0]:
                best = (score, lines)
        if best:
            return best[1]
    return None


def _cut_points(n, parts):
    if parts == 1:
        yield ()
        return
    for first in range(1, n - parts + 2):
        for rest in _cut_points(n - first, parts - 1):
            yield (first,) + tuple(first + r for r in rest)


def text_bbox(png: Path):
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", rel(png), "-vf", "bbox=min_val=100", "-f", "null", "-"],
            "measuring card text")
    m = re.findall(r"x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)", p.stderr)
    if not m:
        return None
    return tuple(int(v) for v in m[-1])


def render_card(scene, W, H):
    """Draw the onscreen text, left aligned, SUPERSAMPLE times larger than the video."""
    S, k = SUPERSAMPLE, H / 1080
    margin = round(MARGIN_X * k)
    max_w = W - 2 * margin
    cy = round(TITLE_CENTER_Y * H)
    d = BUILD / "cards"
    d.mkdir(parents=True, exist_ok=True)
    txt, png = d / f"{scene['id']}.txt", d / f"{scene['id']}.png"
    size = TITLE_SIZE * k
    while True:
        if size < TITLE_MIN_SIZE * k - 1e-6:
            raise BuildError(f'{scene["id"]}: onscreen text "{scene["onscreen"]}" does not fit at '
                             f"{TITLE_MIN_SIZE} px.", f"Shorten onscreen for {scene['id']} in content.json")
        lines = wrap_title(scene["onscreen"], size, max_w)
        if lines is None:
            size *= 0.92
            continue
        fs = round(size)
        txt.write_text("\n".join(lines), encoding="utf-8")
        y_off = 0
        for _ in range(3):
            vf = (f"drawtext=fontfile={rel(FONT_BOLD)}:textfile={rel(txt)}:expansion=none:"
                  f"fontsize={fs * S}:fontcolor={TEXT_COLOR}:line_spacing={round(TITLE_LINE_GAP * k * S)}:"
                  f"x={margin * S}:y={cy * S}-text_h/2+{y_off}")
            run(["ffmpeg", "-hide_banner", "-y", "-f", "lavfi", "-i", f"color=c={BG_COLOR}:s={W * S}x{H * S}:d=1",
                 "-vf", vf, "-frames:v", "1", "-pix_fmt", "rgb24", rel(png)], f"drawing card {scene['id']}")
            box = text_bbox(png)
            if box is None:
                raise BuildError(f"{scene['id']}: the card came out blank.", "python make_video.py --clean")
            x1, x2, y1, y2 = box
            centre = (y1 + y2) / 2
            if abs(centre - cy * S) <= S:
                break
            y_off += round(cy * S - centre)
        if x2 <= (W - margin) * S and y1 >= 0.12 * H * S and y2 <= 0.74 * H * S:
            return png, ((x1 + 0.0) / S, (y1 + y2) / 2 / S), fs
        size *= 0.92


def render_name_card(content, W, H):
    k = H / 1080
    name_fs, email_fs = round(NAME_SIZE * k), round(EMAIL_SIZE * k)
    cw, ch = W // 2, round((NAME_SIZE * 1.5 + EMAIL_SIZE * 1.5) * k)
    d = BUILD / "cards"
    d.mkdir(parents=True, exist_ok=True)
    (d / "name.txt").write_text(content["name"].strip(), encoding="utf-8")
    (d / "email.txt").write_text(content["email"].strip(), encoding="utf-8")
    vf = f"drawtext=fontfile={rel(FONT_SEMIBOLD)}:textfile={rel(d / 'name.txt')}:expansion=none:" \
         f"fontsize={name_fs}:fontcolor={TEXT_COLOR}:x=0:y=0"
    if content["email"].strip():
        vf += f",drawtext=fontfile={rel(FONT_REGULAR)}:textfile={rel(d / 'email.txt')}:expansion=none:" \
              f"fontsize={email_fs}:fontcolor={MUTED_COLOR}:x=0:y={round(name_fs * 1.45)}"
    png = BUILD / "name-card.png"
    run(["ffmpeg", "-hide_banner", "-y", "-f", "lavfi", "-i", f"color=c=black@0.0:s={cw}x{ch}:d=1,format=rgba",
         "-vf", vf, "-frames:v", "1", "-pix_fmt", "rgba", rel(png)], "drawing the name card")
    if not NAME_CARD_ASSET.is_file() or NAME_CARD_ASSET.read_bytes() != png.read_bytes():
        shutil.copyfile(png, NAME_CARD_ASSET)
    return png


def render_clip(scene_id, card, anchor, frames, fps, W, H):
    """Slow zoom 1.00 -> 1.05 on the card, pinned at the text's left edge."""
    d = BUILD / "clips"
    d.mkdir(parents=True, exist_ok=True)
    out = d / f"{scene_id}.mkv"
    key_p = d / f"{scene_id}.key"
    key = sha(VIDEO_CACHE, file_hash(card), frames, fps, W, H, ZOOM_END, anchor)
    if out.is_file() and key_p.is_file() and key_p.read_text() == key:
        return out
    S = SUPERSAMPLE
    ax, ay = anchor[0] * S, anchor[1] * S
    z = f"1+{ZOOM_END - 1:.4f}*on/{max(frames - 1, 1)}"
    # Convert the still once (planar YUV is ~4x faster through zoompan than packed RGB).
    vf = (f"scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,"
          f"zoompan=z='{z}':x='{ax:.2f}-{ax:.2f}/zoom':y='{ay:.2f}-{ay:.2f}/zoom':d={frames}:s={W}x{H}:fps={fps}")
    run(["ffmpeg", "-hide_banner", "-y", "-i", rel(card), "-vf", vf, "-frames:v", str(frames),
         "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
         rel(out)], f"rendering {scene_id}")
    key_p.write_text(key)
    return out


# --------------------------------------------------------------------------
# Audio track
# --------------------------------------------------------------------------
def build_audio_track(plan):
    total = plan["total_frames"] * plan["spf"]
    track = array.array("h", bytes(2 * total))
    for sc in plan["scenes"]:
        samples, sr = read_wav(sc["audio"]["wav"])
        if sr != SAMPLE_RATE:
            raise BuildError(f"Unexpected sample rate in {rel(sc['audio']['wav'])}.", "python make_video.py --clean")
        at = (sc["start_frame"] + plan["X"]) * plan["spf"]
        track[at:at + len(samples)] = samples
    narration = BUILD / "narration.wav"
    write_wav(narration, track)
    src = narration
    if MUSIC_FILE.is_file():
        log("  mixing audio/music.mp3 under the narration")
        mm = loudnorm_measure(MUSIC_FILE, "aformat=channel_layouts=mono,")
        gain = MUSIC_LUFS - mm["input_i"]
        T = plan["audio_s"]
        mix = BUILD / "mix.wav"
        fc = (f"[1:a]aformat=channel_layouts=mono,aresample={SAMPLE_RATE},volume={gain:.2f}dB,"
              f"atrim=0:{T:.4f},afade=t=in:d=1,afade=t=out:st={max(0.0, T - 2):.3f}:d=2[m];"
              f"[0:a][m]amix=inputs=2:duration=first:normalize=0")
        run(["ffmpeg", "-hide_banner", "-y", "-i", rel(narration), "-stream_loop", "-1", "-i", rel(MUSIC_FILE),
             "-filter_complex", fc, "-ac", "1", "-c:a", "pcm_s16le", "-map_metadata", "-1",
             "-fflags", "+bitexact", "-flags:a", "+bitexact", rel(mix)], "mixing music")
        src = mix
    m = loudnorm_measure(src)
    gain = TARGET_LUFS - m["input_i"]
    gain = min(gain, -1.0 - m["input_tp"])  # never push peaks over -1 dBTP
    final = BUILD / "audio-final.wav"
    run(["ffmpeg", "-hide_banner", "-y", "-i", rel(src), "-af", f"volume={gain:.2f}dB", "-c:a", "pcm_s16le",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", rel(final)], "final audio gain")
    return final


# --------------------------------------------------------------------------
# Render
# --------------------------------------------------------------------------
def render(content, plan):
    W, H = content["resolution"]
    fps = plan["fps"]
    n = len(plan["scenes"])
    log("\nRendering")
    log("  name card")
    name_card = render_name_card(content, W, H)
    clips = []
    for i, (sc, ps) in enumerate(zip(content["scenes"], plan["scenes"]), 1):
        card, anchor, fs = render_card(sc, W, H)
        log(f"  {sc['id']} ({i}/{n}): {ps['frames']} frames, text {fs} px")
        clips.append(render_clip(sc["id"], card, anchor, ps["frames"], fps, W, H))
    log("  audio track")
    audio = build_audio_track(plan)
    ass, n_cues = write_captions(plan, W, H)
    log(f"  captions: {n_cues} cues -> {rel(SRT)}")

    k = H / 1080
    margin, name_top = round(MARGIN_X * k), round(NAME_TOP * k)
    ew = round(EMAIL_HEIGHT * W / H / 2) * 2
    parts = [f"[{i}:v]settb=1/{fps},setpts=N[c{i}]" for i in range(n)]
    last = "c0"
    for i in range(1, n):
        off = plan["scenes"][i]["start_frame"] / fps
        parts.append(f"[{last}][c{i}]xfade=transition=fade:duration={plan['X'] / fps:.4f}:offset={off:.4f}[x{i}]")
        last = f"x{i}"
    parts.append(f"[{last}][{n}:v]overlay=x={margin}:y={name_top}:format=yuv420[named]")
    parts.append(f"[named]subtitles=filename={rel(ass)}:fontsdir={rel(FONTS_DIR)},format=yuv420p,split=2[vm][ve0]")
    parts.append(f"[ve0]scale={ew}:{EMAIL_HEIGHT}:flags=lanczos[ve]")
    total = plan["video_s"]
    tags = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
    common = ["-r", str(fps), "-pix_fmt", "yuv420p", "-profile:v", "high", *tags, "-c:a", "aac", "-ac", "2",
              "-ar", str(SAMPLE_RATE), "-t", f"{total:.4f}", "-movflags", "+faststart",
              "-metadata", f"title={content.get('title', '')}"]
    OUT.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-hide_banner", "-y"]
    for c in clips:
        cmd += ["-i", rel(c)]
    cmd += ["-i", rel(name_card), "-i", rel(audio), "-filter_complex", ";".join(parts),
            "-map", "[vm]", "-map", f"{n + 1}:a", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            "-b:a", "192k", *common, rel(MASTER),
            "-map", "[ve]", "-map", f"{n + 1}:a", "-c:v", "libx264", "-preset", "slow", "-crf", "26",
            "-b:a", "96k", *common, rel(EMAIL)]
    log(f"  encoding {rel(MASTER)} and {rel(EMAIL)} ({mmss(total)}) ...")
    t0 = time.time()
    run(cmd, "final encode")
    log(f"  encoded in {time.time() - t0:.0f} s")
    if EMAIL.stat().st_size >= EMAIL_MAX_BYTES:
        shrink_email(total, ew, fps, tags)


def shrink_email(total, ew, fps, tags):
    """CRF 26 came out too big: two-pass re-encode at a bitrate that lands at ~94% of the limit."""
    kbps = max(150, int((EMAIL_MAX_BYTES * 0.94 * 8 / total - 96_000) / 1000))
    log(f"  {rel(EMAIL)} is {EMAIL.stat().st_size / 1e6:.1f} MB; re-encoding at {kbps} kb/s "
        f"to get under {EMAIL_MAX_BYTES / 1e6:g} MB")
    passlog = rel(BUILD / "email-pass")
    base = ["ffmpeg", "-hide_banner", "-y", "-i", rel(MASTER), "-vf", f"scale={ew}:{EMAIL_HEIGHT}:flags=lanczos",
            "-c:v", "libx264", "-preset", "slow", "-b:v", f"{kbps}k", "-pix_fmt", "yuv420p", *tags,
            "-passlogfile", passlog]
    run(base + ["-pass", "1", "-an", "-f", "null", "-"], "email pass 1")
    run(base + ["-pass", "2", "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-movflags", "+faststart", rel(EMAIL)],
        "email pass 2")


# --------------------------------------------------------------------------
# Verify the files that were written
# --------------------------------------------------------------------------
def moov_before_mdat(path: Path):
    with open(path, "rb") as f:
        while True:
            hdr = f.read(8)
            if len(hdr) < 8:
                return False
            size, kind = struct.unpack(">I4s", hdr)
            if kind == b"moov":
                return True
            if kind == b"mdat":
                return False
            if size == 1:
                size = struct.unpack(">Q", f.read(8))[0] - 8
            elif size == 0:
                return False
            f.seek(size - 8, 1)


def verify(content, plan):
    W, H = content["resolution"]
    ew = round(EMAIL_HEIGHT * W / H / 2) * 2
    rows = []
    fix = "python make_video.py --clean"
    for path, (w, h) in ((MASTER, (W, H)), (EMAIL, (ew, EMAIL_HEIGHT))):
        name = rel(path)
        if not path.is_file():
            rows.append(Check(f"{name} exists", False, "missing", fix))
            continue
        j = json.loads(run(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", rel(path)],
                           f"ffprobe {name}").stdout)
        v = next((s for s in j["streams"] if s["codec_type"] == "video"), None)
        a = next((s for s in j["streams"] if s["codec_type"] == "audio"), None)
        dur = float(j["format"].get("duration", 0))
        rows.append(Check(f"{name}: duration", abs(dur - plan["video_s"]) <= 0.15 and dur <= MAX_TOTAL_S + 0.5,
                          f"{dur:.2f} s ({mmss(dur)}), planned {plan['video_s']:.2f} s", fix))
        res = f"{v['width']}x{v['height']}" if v else "no video stream"
        rows.append(Check(f"{name}: resolution", bool(v) and (v["width"], v["height"]) == (w, h),
                          f"{res} {v['codec_name'] if v else ''} {v.get('pix_fmt', '') if v else ''}".strip(), fix))
        rows.append(Check(f"{name}: audio stream", bool(a),
                          f"{a['codec_name']} {a['sample_rate']} Hz {a['channels']} ch" if a else "none", fix))
        if v and a:
            vd, ad = float(v.get("duration", dur)), float(a.get("duration", dur))
            rows.append(Check(f"{name}: audio and video end together", abs(vd - ad) < AV_TOLERANCE_S,
                              f"video {vd:.2f} s, audio {ad:.2f} s, difference {abs(vd - ad):.2f} s", fix))
        rows.append(Check(f"{name}: faststart", moov_before_mdat(path), "moov before mdat", fix))
    if EMAIL.is_file():
        size = EMAIL.stat().st_size
        rows.append(Check(f"{rel(EMAIL)}: under {EMAIL_MAX_BYTES / 1e6:g} MB", size < EMAIL_MAX_BYTES,
                          f"{size / 1e6:.1f} MB",
                          "The video is too long for this size. Shorten the narration in content.json, then: "
                          "python make_video.py"))
    if MASTER.is_file():
        m = loudnorm_measure(MASTER)
        rows.append(Check(f"{rel(MASTER)}: loudness {TARGET_LUFS:.0f} LUFS", abs(m["input_i"] - TARGET_LUFS) <= 1.0,
                          f"{m['input_i']:.1f} LUFS, true peak {m['input_tp']:.1f} dBTP", fix))
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", rel(MASTER), "-map", "0:a", "-ac", "1", "-ar", "8000",
                              "-f", "s16le", "-"], cwd=ROOT, capture_output=True).stdout
        pcm = array.array("h")
        pcm.frombytes(raw[: len(raw) // 2 * 2])
        if sys.byteorder == "big":
            pcm.byteswap()
        quiet = []
        for sc in plan["scenes"]:
            a0 = int(sc["narr_start"] * 8000)
            a1 = int((sc["narr_start"] + sc["audio"]["dur"]) * 8000)
            seg = pcm[a0:a1]
            ms = sum(x * x for x in seg) / max(1, len(seg))
            db = 10 * math.log10(ms / 32768.0 ** 2) if ms > 0 else -120.0
            if db < -40:
                quiet.append(f"{sc['id']} ({db:.0f} dBFS)")
        rows.append(Check(f"{rel(MASTER)}: every scene has sound", not quiet,
                          ", ".join(quiet) or f"{len(plan['scenes'])} scenes", fix))
    return rows


def print_rows(title, rows):
    log("")
    width = max(len(r.name) for r in rows) + 2
    log(f"{title:<{width}}{'RESULT':<8}DETAIL")
    for r in rows:
        log(f"{r.name:<{width}}{'PASS' if r.ok else 'FAIL':<8}{r.detail}")


# --------------------------------------------------------------------------
def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    ap = argparse.ArgumentParser(description="Build the explainer video from content.json.")
    ap.add_argument("--check", action="store_true", help="run the checks and print PASS/FAIL; render nothing")
    ap.add_argument("--force", action="store_true", help="render even if a length limit fails (preview)")
    ap.add_argument("--clean", action="store_true", help="delete build/ first (audio/ is never touched)")
    ap.add_argument("--content", metavar="FILE", help="read another content file instead of content.json")
    args = ap.parse_args()
    if args.content:
        global CONTENT_FILE
        CONTENT_FILE = Path(args.content).resolve()
    try:
        if args.clean and BUILD.exists():
            shutil.rmtree(BUILD)
        BUILD.mkdir(exist_ok=True)
        check_tools()
        content, warnings = load_content()
        ids = {sc["id"] for sc in content["scenes"]} | {"music"}
        if USER_AUDIO.is_dir():
            for f in sorted(USER_AUDIO.iterdir()):
                if f.suffix.lower() in USER_AUDIO_EXTS and f.stem not in ids:
                    warnings.append(f"{rel(f)} matches no scene id, so it is not used")
        for w in warnings:
            log(f"warning: {w}")
        log(f"Checking {len(content['scenes'])} scenes from {CONTENT_FILE.name}")
        checks, plan, audios = run_checks(content)
        print_report(content, checks, plan, audios)
        if args.check:
            log("\nCHECK: " + ("all PASS" if all(c.ok for c in checks) else "FAIL (see above)"))
            return 0 if all(c.ok for c in checks) else 1
        hard = [c for c in checks if not c.ok and not c.limit]
        soft = [c for c in checks if not c.ok and c.limit]
        if hard:
            log("\nNot rendering: fix the FAIL lines above first.")
            return 1
        if soft and not args.force:
            log("\nNot rendering: a length limit fails. Fix content.json, or render a preview anyway with:\n"
                "  python make_video.py --force")
            return 1
        if soft:
            log("\nWARNING: rendering a PREVIEW that breaks a length limit (--force).")
        render(content, plan)
        rows = verify(content, plan)
        print_rows("OUTPUT CHECK", rows)
        bad = [r for r in rows if not r.ok]
        if bad:
            log("")
            for r in bad:
                log(f"FAIL: {r.name}: {r.detail}\n  fix: {r.fix}")
            log("\nNOT DONE: the files above did not pass.")
            return 1
        if soft:
            log(f"\nRendered and verified, but this is a PREVIEW: {', '.join(c.name for c in soft)} still FAIL.")
            return 1
        log(f"\nDONE. {rel(MASTER)}, {rel(EMAIL)} and {rel(SRT)} are ready and verified.")
        return 0
    except BuildError as e:
        log(f"\nERROR: {e}")
        if e.fix:
            log(f"FIX:   {e.fix}")
        return 2
    except KeyboardInterrupt:
        log("\nStopped.")
        return 130


if __name__ == "__main__":
    sys.exit(main())
