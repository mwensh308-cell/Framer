# hekayat_vox

Arabic script + scene images + narration → dark, VOX-style documentary video
(16:9 and 9:16) with properly shaped Arabic captions. Everything runs locally with
Python and ffmpeg, so there are no paid services.

## Run

```bash
pip install -r requirements.txt     # plus ffmpeg 5+ on PATH
python build.py                     # inputs in the current folder
python build.py --project sample    # bundled 3-scene test
```

Project folder layout: `script.txt` (one scene per paragraph, blank line between),
`images/scene_01.jpg …`, `voice.mp3`, optional `music.mp3`, `sfx/whoosh.wav`, `logo.png`.
Settings are in `config.yaml`. A project can have its own `config.yaml` with only the keys it changes.

Outputs go in `output/`: `hekayat_16x9.mp4`, `hekayat_9x16.mp4`, `hekayat_captions.srt`
and `qa/*_contact_sheet.jpg` (one frame per caption, for checking the captions by eye).

## Pipeline
1. faster-whisper (`medium`, `ar`) gives word timestamps. The script words are aligned to them,
   and each scene cut is placed in the pause between paragraphs.
2. Ken Burns per scene (zoom in / zoom out / pan left / pan right), dark grade, grain, vignette.
3. Captions are typeset with Pillow+raqm (or uharfbuzz) as PNG overlays, one sentence at a time,
   with `.` `:` `!!` removed and `?` `,` turned into `؟` `،`.
4. Torn-paper wipe or crossfade transitions (0.4s) with an optional whoosh.
5. The music sits at -22 dB, ducks under the voice and fades in/out. The mix is loudness-normalised.
6. Logo top right, and a 2s closing card: «الحلقة كاملة على القناة».

## Status (work in progress)
- Sample builds end to end. Shaping is verified on QA frames, and scene cuts land in the narration pauses.
- TODO: thin seams at letter joins in the large closing-card text, file size
  (grain makes ~19 Mb/s at crf 18), render speed, full README.

`tools/make_sample.py` regenerates `sample/` (it needs espeak-ng for the robotic test voice).
