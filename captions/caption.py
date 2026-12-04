#!/usr/bin/env python3
"""Egyptian-Arabic captions pipeline.

  transcribe <input> [--out DIR] [--model medium] [--beam 5]
      ffmpeg -> 16 kHz mono wav -> faster-whisper (ar, word timestamps, VAD, glossary as initial_prompt)
      writes words.json, transcript.txt, captions.ass, captions.srt (+ words_orig.json, audio.wav, meta.json)
  apply_edits [--out DIR]
      realigns your corrected transcript.txt to the original word timings (difflib), then rewrites
      words.json and captions.ass. Line breaks you make in transcript.txt become caption breaks.
  ass [--out DIR]
      rebuild captions.ass + captions.srt from words.json only.
"""
import argparse, difflib, json, os, re, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
STYLE = dict(font="Cairo", size=78, outline=6, margin_v=420, margin_lr=90)
MIN_W, MAX_W, MAX_CHARS, PAUSE = 3, 5, 34, 0.35
PUNCT_END = re.compile(r'[.!?؟،,…:؛»"]$')

# ---------------------------------------------------------------- text helpers
AR_DIAC = re.compile(r'[ؐ-ًؚ-ٰٟـ]')
def norm(w: str) -> str:
    w = AR_DIAC.sub('', w)
    w = re.sub(r'[«»"“”…،,.؟?!:؛\-—()\[\]]', '', w)
    for a, b in (('أ','ا'),('إ','ا'),('آ','ا'),('ٱ','ا'),('ى','ي'),('ة','ه'),('ؤ','و'),('ئ','ي')):
        w = w.replace(a, b)
    w = w.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789'))
    return w.lower()

def group_lines(words, hard_breaks=frozenset()):
    """3..5 words per line. Phrases end at a pause > PAUSE s, at sentence punctuation, or at a
    user line break (index in hard_breaks = word that starts a new line). A line never spans a
    phrase boundary; long phrases are split into balanced chunks so no word is left alone."""
    phrases, cur = [], []
    for i, w in enumerate(words):
        if cur and (i in hard_breaks or w['start'] - words[i-1]['end'] > PAUSE):
            phrases.append(cur); cur = []
        cur.append(i)
        if PUNCT_END.search(w['text']) and len(cur) >= MIN_W:
            phrases.append(cur); cur = []
    if cur: phrases.append(cur)
    chars = lambda ix: sum(len(words[j]['text']) + 1 for j in ix)
    lines = []
    for p in phrases:
        k = -(-len(p) // MAX_W)
        while k < len(p):
            size = -(-len(p) // k)
            if all(chars(p[i:i+size]) <= MAX_CHARS for i in range(0, len(p), size)): break
            k += 1
        size = -(-len(p) // k)
        lines += [p[i:i+size] for i in range(0, len(p), size)]
    return lines

# ---------------------------------------------------------------- ASS
def ts(t):
    t = max(0, t); cs = int(round(t * 100)); h, cs = divmod(cs, 360000); m, cs = divmod(cs, 6000); s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def write_ass(words, lines, path):
    s = STYLE
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,{s['font']},{s['size']},&H0000D7FF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,{s['outline']},0,2,{s['margin_lr']},{s['margin_lr']},{s['margin_v']},-1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    # Karaoke: SecondaryColour (white) before a word, PrimaryColour (yellow) from its start (\k),
    # then a \t at the word's end turns it back to white -> only the active word is yellow.
    # Each word re-sets \1c to yellow first, because override tags carry over to the following words.
    # Encoding -1 + a leading RLM make libass lay the line out right-to-left.
    ev = []
    for li, ix in enumerate(lines):
        st = words[ix[0]]['start']
        nxt = words[lines[li+1][0]]['start'] if li + 1 < len(lines) else words[ix[-1]]['end'] + 0.5
        en = min(nxt, words[ix[-1]]['end'] + 0.5)
        parts, cursor = [], st
        for j in ix:
            w = words[j]
            lead = int(round((w['start'] - cursor) * 100))      # silence before this word
            dur = max(1, int(round((w['end'] - w['start']) * 100)))
            off_ms = int(round((w['end'] - st) * 1000))
            tag = (f"{{\\k{lead}}}" if lead > 0 else "") + f"{{\\1c&H00D7FF&\\k{dur}\\t({off_ms},{off_ms+1},\\1c&HFFFFFF&)}}"
            parts.append(tag + w['text'])
            cursor = w['end']
        ev.append(f"Dialogue: 0,{ts(st)},{ts(en)},Caption,,0,0,0,,‏" + " ".join(parts))
    Path(path).write_text(head + "\n".join(ev) + "\n", encoding="utf-8")

def write_srt(words, lines, path):
    # Plain SRT (no styling) for NLEs such as DaVinci Resolve; same line breaks and timings as the .ass.
    def t(x):
        ms = int(round(max(0, x) * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s_, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s_:02d},{ms:03d}"
    out = []
    for li, ix in enumerate(lines):
        st = words[ix[0]]['start']
        nxt = words[lines[li+1][0]]['start'] if li + 1 < len(lines) else words[ix[-1]]['end'] + 0.5
        en = min(nxt, words[ix[-1]]['end'] + 0.5)
        out.append(f"{li+1}\n{t(st)} --> {t(en)}\n\u200f" + " ".join(words[j]['text'] for j in ix) + "\n")
    Path(path).write_text("\n".join(out), encoding="utf-8")

def save_all(out, words, lines):
    (out / 'words.json').write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
    write_ass(words, lines, out / 'captions.ass')
    write_srt(words, lines, out / 'captions.srt')

def print_numbered(out):
    print("\n--- transcript.txt (edit this file, keep one caption line per line) ---")
    for n, line in enumerate((out / 'transcript.txt').read_text(encoding='utf-8').splitlines(), 1):
        print(f"{n:3d}  {line}")

# ---------------------------------------------------------------- commands
def glossary_prompt():
    g = HERE / 'glossary.txt'
    if not g.exists(): return None
    terms = [l.strip() for l in g.read_text(encoding='utf-8').splitlines() if l.strip() and not l.lstrip().startswith('#')]
    return ("مصطلحات: " + "، ".join(terms) + ".") if terms else None

def cmd_transcribe(a):
    src = Path(a.input).resolve()
    if not src.exists(): sys.exit(f"not found: {src}")
    out = Path(a.out or HERE / 'out' / src.stem).resolve(); out.mkdir(parents=True, exist_ok=True)
    wav = out / 'audio.wav'
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(src), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(wav)], check=True)
    dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(wav)]))
    from faster_whisper import WhisperModel
    t0 = time.time()
    model = WhisperModel(a.model, device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)
    load = time.time() - t0
    prompt = glossary_prompt()
    t1 = time.time()
    import numpy as np, wave as _w
    with _w.open(str(wav)) as wf: pcm = np.frombuffer(wf.readframes(wf.getnframes()), np.int16).astype(np.float32) / 32768.0
    segs, info = model.transcribe(pcm, language='ar', word_timestamps=True, vad_filter=True,
                                  beam_size=a.beam, initial_prompt=prompt, condition_on_previous_text=False)
    words = []
    for s in segs:
        for w in s.words or []:
            t = w.word.strip()
            if t: words.append({'text': t, 'start': round(w.start, 3), 'end': round(w.end, 3)})
    took = time.time() - t1
    if not words: sys.exit("no speech found")
    lines = group_lines(words)
    (out / 'words_orig.json').write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
    (out / 'transcript.txt').write_text("\n".join(" ".join(words[j]['text'] for j in ix) for ix in lines) + "\n", encoding='utf-8')
    save_all(out, words, lines)
    meta = dict(source=str(src), model=a.model, beam=a.beam, audio_sec=round(dur, 2), load_sec=round(load, 1),
                transcribe_sec=round(took, 1), rtf=round(took / dur, 2), initial_prompt=prompt)
    (out / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    print_numbered(out)
    print(f"\n{len(words)} words, {len(lines)} lines | model {a.model}, audio {dur:.1f}s, transcribe {took:.1f}s, RTF {took/dur:.2f} (load {load:.1f}s)")
    print(f"outputs: {out}/words.json  transcript.txt  captions.ass")
    print(f"next: edit {out}/transcript.txt, then run: captions/apply_edits.sh {out}")

def realign(orig, new_tokens):
    """Map edited tokens onto original word timings. Equal runs keep their timings; replaced runs
    spread the original span over the new words by character length; pure insertions borrow the
    gap between neighbours; deletions drop words."""
    A = [norm(w['text']) for w in orig]; B = [norm(t) for t in new_tokens]
    sm = difflib.SequenceMatcher(None, A, B, autojunk=False)
    out = [None] * len(new_tokens)
    for op, a1, a2, b1, b2 in sm.get_opcodes():
        if op == 'equal':
            for k in range(b2 - b1): out[b1+k] = (orig[a1+k]['start'], orig[a1+k]['end'])
        elif op == 'replace':
            s, e = orig[a1]['start'], orig[a2-1]['end']
            L = [max(1, len(new_tokens[j])) for j in range(b1, b2)]; tot = sum(L); c = s
            for j, l in zip(range(b1, b2), L):
                d = (e - s) * l / tot; out[j] = (c, c + d); c += d
        elif op == 'insert':
            s = orig[a1-1]['end'] if a1 > 0 else (orig[0]['start'] if orig else 0)
            e = orig[a1]['start'] if a1 < len(orig) else s + 0.3 * (b2 - b1)
            if e - s < 0.08 * (b2 - b1):  # no room: borrow a little from the previous word
                s = max(0, e - 0.25 * (b2 - b1))
            step = (e - s) / (b2 - b1)
            for k, j in enumerate(range(b1, b2)): out[j] = (s + k*step, s + (k+1)*step)
    words = [{'text': t, 'start': round(a, 3), 'end': round(b, 3)} for t, (a, b) in zip(new_tokens, out)]
    for i in range(1, len(words)):  # keep monotonic, no overlaps
        words[i]['start'] = max(words[i]['start'], words[i-1]['end'] - 0.001)
        words[i]['end'] = max(words[i]['end'], words[i]['start'] + 0.05)
    return words, sm.ratio()

def cmd_apply(a):
    out = Path(a.out).resolve()
    orig = json.loads((out / 'words_orig.json').read_text(encoding='utf-8'))
    text_lines = [l.split() for l in (out / 'transcript.txt').read_text(encoding='utf-8').splitlines() if l.strip()]
    tokens = [t for l in text_lines for t in l]
    starts, n = set(), 0
    for l in text_lines: starts.add(n); n += len(l)
    words, ratio = realign(orig, tokens)
    lines = group_lines(words, hard_breaks=frozenset(starts) - {0})
    save_all(out, words, lines)
    print_numbered(out)
    print(f"\nrealigned {len(tokens)} words to {len(orig)} original timings (match {ratio:.0%}); {len(lines)} caption lines")
    print(f"updated: {out}/words.json  captions.ass")

def cmd_ass(a):
    out = Path(a.out).resolve()
    words = json.loads((out / 'words.json').read_text(encoding='utf-8'))
    save_all(out, words, group_lines(words)); print(out / 'captions.ass')

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest='cmd', required=True)
    t = sp.add_parser('transcribe'); t.add_argument('input'); t.add_argument('--out'); t.add_argument('--model', default='medium'); t.add_argument('--beam', type=int, default=5)
    e = sp.add_parser('apply_edits'); e.add_argument('out')
    s = sp.add_parser('ass'); s.add_argument('out')
    a = p.parse_args()
    {'transcribe': cmd_transcribe, 'apply_edits': cmd_apply, 'ass': cmd_ass}[a.cmd](a)
