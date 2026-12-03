# Shorts toolkit (1080x1920, 30 fps, H.264 yuv420p + AAC 48 kHz)

All scripts refuse to overwrite their input. Shared encode settings are in `_lib.sh`.
Fonts for subtitles come from `./fonts` (Cairo, Noto Kufi Arabic).

```bash
tools/vertical.sh input/clip.mp4 work/clip_v.mp4 blur          # blurred fill background
tools/vertical.sh input/clip.mp4 work/clip_v.mp4 pan 300       # center crop, ease 300 px right (-300 = left)
tools/cut.sh work/clip_v.mp4 00:00:12.40 00:00:31.00 work/part1.mp4
tools/loudnorm.sh work/part1.mp4 work/part1_ln.mp4             # two-pass, -14 LUFS / -1.5 dBTP
tools/join.sh work/list.txt work/joined.mp4                    # list.txt: one clip path per line
tools/burn_subs.sh work/joined.mp4 input/subs.ass output/short.mp4
tools/music_duck.sh input/voice.wav input/music.mp3 work/mix.m4a   # optional 4th arg: base music dB (default -16)
tools/cover.sh output/short.mp4 output/short_cover.jpg
tools/make_samples.sh                                          # regenerate test media in work/samples
tools/tighten.sh input/raw_voice.mp4                           # remove dead air -> output/raw_voice_tight.mp4 + cut lists
tools/tighten.sh input/raw.mp4 --keep-pauses-before-punch "0:41.2,1:05"   # keep 0.8 s pause before each punch
tools/apply_cuts.sh input/broll.mp4 output/raw_voice_cuts.json work/broll_tight.mp4   # same cuts on b-roll
```

tighten.sh (auto-editor in `tools/.venv-ae`): cuts silences > 0.35 s, keeps 0.08 s margins, threshold =
noise floor + 6 dB (noise floor = 10th percentile of per-frame peak level; volumedetect printed for reference).
Writes `<name>_cuts.json` (keep ranges in seconds, used by apply_cuts.sh), `<name>_cuts.v3` (auto-editor
timeline) and `<name>_cuts.xml` (Premiere/Resolve). Prints before/after durations and an A/V sync check
(exit code 2 on mismatch). Never writes over the input. Setup once:
`python3 -m venv tools/.venv-ae && tools/.venv-ae/bin/pip install auto-editor`

Notes
- `burn_subs.sh` works on a temp copy of the .ass: it sets each style's `Encoding` to -1 and adds an
  RLM mark to Arabic lines so libass lays them out right-to-left (otherwise `! ؟ . « »` land on the wrong side).
  Keep text inside the safe zone: MarginL/MarginR >= 90, top MarginV >= 250, bottom MarginV >= 380.
- `music_duck.sh` measured 14.5 dB of reduction under a -20 dBFS voice (threshold -40 dBFS, ratio 4).
- `join.sh` normalizes every clip to 1080x1920/30 fps first; clips without audio get silence.
