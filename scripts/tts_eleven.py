#!/usr/bin/env python3
"""ElevenLabs text-to-speech with word timings, for the Remotion captions.

    python3 scripts/tts_eleven.py <script.txt> <out_dir> [--voice ID] [--model eleven_multilingual_v2]

Writes <out_dir>/voice.mp3, <out_dir>/voice.wav (48 kHz) and <out_dir>/captions.json
([{"text", "start", "end"}] in seconds, built from the character alignment ElevenLabs returns).
The API key is added by the environment's proxy, so the header below holds a dummy value.
"""
import argparse
import base64
import json
import re
import subprocess
import urllib.request
from pathlib import Path

VOICE = 'fCbDHJoEtU6DEDqiP41q'      # the channel's narrator voice


def words_from_alignment(al):
    chars, st, en = al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']
    out, cur, s0, e0 = [], '', None, None
    for c, s, e in zip(chars, st, en):
        if c.isspace():
            if cur.strip():
                out.append((cur, s0, e0))
            cur, s0 = '', None
            continue
        if s0 is None:
            s0 = s
        cur += c
        e0 = e
    if cur.strip():
        out.append((cur, s0, e0))
    # punctuation-only tokens (…) join the previous word
    res = []
    for t, s, e in out:
        if res and not re.search(r'[\w؀-ۿ]', t):
            res[-1]['text'] += t
            res[-1]['end'] = round(e, 3)
        else:
            res.append({'text': t, 'start': round(s, 3), 'end': round(e, 3)})
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('script')
    ap.add_argument('out_dir')
    ap.add_argument('--voice', default=VOICE)
    ap.add_argument('--model', default='eleven_multilingual_v2')
    ap.add_argument('--stability', type=float, default=0.45)
    ap.add_argument('--style', type=float, default=0.25)
    ap.add_argument('--speed', type=float, default=1.0, help='0.7..1.2')
    a = ap.parse_args()
    text = ' '.join(Path(a.script).read_text(encoding='utf-8').split())
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    body = json.dumps({'text': text, 'model_id': a.model,
                       'voice_settings': {'stability': a.stability, 'similarity_boost': 0.8, 'style': a.style,
                                          'use_speaker_boost': True, 'speed': a.speed}}).encode()
    req = urllib.request.Request(
        f'https://api.elevenlabs.io/v1/text-to-speech/{a.voice}/with-timestamps?output_format=mp3_44100_128',
        data=body, headers={'Content-Type': 'application/json', 'xi-api-key': 'dummy'})
    with urllib.request.urlopen(req, timeout=180) as r:
        d = json.load(r)
    (out / 'voice.mp3').write_bytes(base64.b64decode(d['audio_base64']))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'voice.mp3'), '-ar', '48000', '-ac', '1',
                    str(out / 'voice.wav')], check=True)
    words = words_from_alignment(d.get('alignment') or d['normalized_alignment'])   # original text keeps «» and spelling
    (out / 'captions.json').write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'{len(words)} words, {words[-1]["end"]:.2f}s -> {out}')


if __name__ == '__main__':
    main()
