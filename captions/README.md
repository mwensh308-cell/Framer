# captions — Egyptian Arabic voiceover → word timings, transcript, karaoke ASS

Model: faster-whisper **medium**, int8 on CPU (this machine has no GPU; large-v3 on 4 CPU cores would be
several times slower than real time). Language `ar`, word timestamps, VAD, `glossary.txt` as initial_prompt.

```bash
./setup.sh                                            # once: local venv in .venv
./transcribe.sh ../input/voice.mp4                    # -> out/voice/{words.json, transcript.txt, captions.ass, captions.srt}
#    edit out/voice/transcript.txt (fix words; one caption line per line — your line breaks are kept)
./apply_edits.sh out/voice                            # realign edits to the original timings, rebuild json + ass
../tools/burn_subs.sh video.mp4 out/voice/captions.ass ../output/final.mp4
```
Options: `./transcribe.sh in.mp4 out/dir --beam 1` (2x faster, slightly less accurate), `--model small`.

Files per run (out/<name>/): `words.json` ([{text,start,end}] s), `transcript.txt`, `captions.ass`, `captions.srt` (plain SRT for Resolve/Premiere),
plus `words_orig.json` (untouched ASR timings used by apply_edits), `audio.wav` (16 kHz mono), `meta.json` (RTF).

captions.ass: 1080x1920, Cairo Bold 78, white + 6 px black outline, MarginV 420, alignment 2, RTL
(Encoding -1 + RLM). Lines of 3–5 words; a line never crosses a pause > 0.35 s or sentence punctuation.
The active word turns yellow via `\k` karaoke (and back to white when it ends).
Change the look in `STYLE` / `MIN_W, MAX_W, MAX_CHARS, PAUSE` at the top of `caption.py`.

glossary.txt: one term per line (names, places, slang). Keep it short; a very long prompt can cause repeats.
