"""Whisper transcription (local, free) and alignment of the script words to the narration."""
import difflib
import hashlib
import json
import re
from pathlib import Path

from . import log

# ------------------------------------------------------------------ normalise
_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")
_NON_WORD = re.compile(r"[^\w]", re.UNICODE)
_MAP = str.maketrans({
    "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ئ": "ي", "ؤ": "و", "ة": "ه",
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
})


def norm(word: str) -> str:
    w = _DIACRITICS.sub("", word).translate(_MAP)
    w = _NON_WORD.sub("", w).replace("_", "")
    return w.lower()


# ------------------------------------------------------------------ whisper
def load_audio_16k(path: Path):
    """Decode any audio with ffmpeg to 16 kHz mono float32 (what whisper expects)."""
    import subprocess

    import numpy as np

    p = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1",
                        "-ar", "16000", "-"], capture_output=True)
    if p.returncode != 0:
        raise RuntimeError(f"could not decode {path}: {p.stderr.decode(errors='replace')[-400:]}")
    return np.frombuffer(p.stdout, dtype=np.float32).copy()


def _file_key(path: Path, model: str, language: str) -> str:
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return f"{h.hexdigest()}:{model}:{language}"


def _faster_whisper(voice, model, language, device, prompt, duration):
    from faster_whisper import WhisperModel

    if device == "auto":
        try:
            import ctranslate2
            device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
        except Exception:
            device = "cpu"
    compute = "float16" if device == "cuda" else "int8"
    log.info(f"loading faster-whisper '{model}' on {device} ({compute}) - first run downloads the model")
    m = WhisperModel(model, device=device, compute_type=compute)
    segments, _ = m.transcribe(load_audio_16k(voice), language=language, word_timestamps=True, beam_size=5,
                               initial_prompt=prompt or None, condition_on_previous_text=False)
    words, last_pct = [], -1
    for seg in segments:
        for w in seg.words or []:
            words.append({"w": w.word.strip(), "start": float(w.start), "end": float(w.end)})
        pct = int(min(100, 100 * seg.end / max(duration, 0.01)))
        if pct >= last_pct + 10 or pct == 100:
            log.info(f"transcribing... {pct:3d}%   {seg.text.strip()[:60]}")
            last_pct = pct
    return words


def _openai_whisper(voice, model, language, device, prompt, duration):
    import whisper

    dev = None if device == "auto" else device
    log.info(f"loading openai-whisper '{model}' - first run downloads the model")
    m = whisper.load_model(model, device=dev)
    r = m.transcribe(load_audio_16k(voice), language=language, word_timestamps=True, initial_prompt=prompt or None,
                     fp16=(m.device.type == "cuda"), verbose=False)
    words = []
    for seg in r["segments"]:
        for w in seg.get("words", []):
            words.append({"w": w["word"].strip(), "start": float(w["start"]), "end": float(w["end"])})
    return words


def transcribe(cfg, voice: Path, script_text: str, duration: float, work: Path, force=False):
    """Returns a list of {w, start, end} or None when engine=proportional / unavailable."""
    tc = cfg.transcription
    engine = tc.engine
    if engine == "proportional":
        log.info("transcription disabled (engine: proportional) - timing from text length")
        return None
    cache = work / "transcript.json"
    key = _file_key(voice, tc.model, tc.language)
    if cache.exists() and not force:
        data = json.loads(cache.read_text(encoding="utf-8"))
        if data.get("key") == key:
            log.ok(f"using cached transcript ({len(data['words'])} words) - delete {cache.name} or use --retranscribe to redo")
            return data["words"]

    prompt = script_text[:220] if tc.prompt_with_script else None
    order = {"auto": ["faster-whisper", "whisper"], "faster-whisper": ["faster-whisper"], "whisper": ["whisper"]}[engine]
    words, errors = None, []
    for eng in order:
        fn = _faster_whisper if eng == "faster-whisper" else _openai_whisper
        try:
            words = fn(voice, tc.model, tc.language, tc.device, prompt, duration)
            break
        except ImportError as e:
            errors.append(f"{eng}: not installed ({e})")
    if words is None:
        log.warn("no whisper engine available -> " + "; ".join(errors))
        log.warn("falling back to proportional timing (pip install faster-whisper for real sync)")
        return None
    cache.write_text(json.dumps({"key": key, "words": words}, ensure_ascii=False, indent=1), encoding="utf-8")
    log.ok(f"transcribed {len(words)} words")
    return words


# ------------------------------------------------------------------ alignment
def _spread(n_items, weights, t0, t1):
    """Split [t0, t1] among items proportionally to weights -> list of (start, end)."""
    total = sum(weights) or 1
    out, t = [], t0
    for w in weights:
        d = (t1 - t0) * w / total
        out.append((t, t + d))
        t += d
    return out


def align(script_words: list[str], whisper_words, duration: float):
    """Give every script word a (start, end) time in the narration.

    Exact matches (after Arabic normalisation) become anchors; words between anchors are
    spread over the matching transcript span by their length. Returns (times, match_ratio).
    """
    S = [norm(w) for w in script_words]
    weights = [max(1, len(s)) for s in S]
    if not whisper_words:
        # proportional: leave a little air at the ends
        return _spread(len(S), weights, 0.25, max(0.5, duration - 0.35)), 0.0

    T = [norm(w["w"]) for w in whisper_words]
    times = [None] * len(S)
    sm = difflib.SequenceMatcher(None, S, T, autojunk=False)
    matched = 0
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                ww = whisper_words[j1 + k]
                times[i1 + k] = (ww["start"], ww["end"])
            matched += i2 - i1
        elif tag == "replace":
            t0, t1 = whisper_words[j1]["start"], whisper_words[j2 - 1]["end"]
            if i2 - i1 == j2 - j1:            # same count: pair them one to one
                for k in range(i2 - i1):
                    ww = whisper_words[j1 + k]
                    times[i1 + k] = (ww["start"], ww["end"])
            else:
                for k, se in enumerate(_spread(i2 - i1, weights[i1:i2], t0, t1)):
                    times[i1 + k] = se
    # 'delete' gaps (script words whisper did not hear): squeeze between neighbours
    i = 0
    while i < len(S):
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < len(S) and times[j] is None:
            j += 1
        t0 = times[i - 1][1] if i > 0 else 0.0
        t1 = times[j][0] if j < len(S) else max(t0, duration - 0.2)
        if t1 < t0:
            t1 = t0
        for k, se in enumerate(_spread(j - i, weights[i:j], t0, t1)):
            times[i + k] = se
        i = j
    # enforce monotonic order
    last = 0.0
    for k, (a, b) in enumerate(times):
        a = max(a, last)
        b = max(b, a)
        times[k] = (a, b)
        last = a
    return times, matched / max(1, len(S))
