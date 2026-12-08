# Explainer video pipeline

Turns `content.json` into a two-minute 16:9 video: narration, on-screen text, captions and a slow zoom.
It needs Python 3 and ffmpeg (with ffprobe). Run every command inside this `explainer/` folder.

## 1. Install (once)

```bash
pip install -r requirements.txt
```

This installs edge-tts, the default voice. You also need ffmpeg: `brew install ffmpeg` (macOS), `sudo apt install ffmpeg` (Ubuntu) or `winget install Gyan.FFmpeg` (Windows).

## 2. Edit the content

Edit `content.json`. No other file needs editing.
Put your email in `"email"`. It is shown small under your name in the corner.
Each scene needs an `id`, an `onscreen` line of 8 words or fewer, and the `narration`.
Add `"seconds": 10` to a scene to fix its length (it must be longer than its narration).

## 3. Check

```bash
python make_video.py --check
```

Every line should say PASS. Each FAIL line is followed by its fix. Nothing is rendered.

## 4. Build the video

```bash
python make_video.py
```

This writes `out/master-1080p.mp4`, `out/email-720p.mp4` and `out/captions.srt`.
It checks both files with ffprobe and prints DONE, or what failed and the command that fixes it.

## 5. Use your own voice (optional)

Record one file per scene, named after its id: `audio/scene-01.mp3`, `audio/scene-02.mp3`, and so on.
Run `python make_video.py` again. Scenes with a file use it, and the rest keep the default voice.
`.m4a` and `.wav` files work too. The script only reads `audio/`; it never changes or deletes anything there.

## 6. Background music (optional)

Put a track at `audio/music.mp3` and rebuild. It is looped and mixed well under the voice.

## When something is off

- **A word is mispronounced:** add it to `"pronounce"`, e.g. `{"Paymob": "Pay mob"}`. The captions keep the real spelling.
- **The voice is too fast or slow:** change `"rate"`. It is set to `"-10%"`; `"+0%"` is the voice's normal speed.
- **Odd results after an edit:** `python make_video.py --clean` rebuilds from scratch. `audio/` is not touched.
- **Preview despite a length FAIL:** `python make_video.py --force` renders anyway and still says it failed.

## Recording and delivery notes

- The script is written short on purpose. Read it slowly, one sentence at a time, and pause at the full stops.
- If you record your own voice, use a quiet room with the phone or laptop mic about 20 cm away. Record one take per scene, with no music.
- If you use the TTS voice, listen to the whole video once before exporting. Fix any mispronounced word by spelling it phonetically under `"pronounce"` in `content.json`.

## content.json reference

| Field | Meaning |
|---|---|
| `title` | Stored as the video's title metadata. |
| `name`, `email` | The name card in the top-left corner. |
| `resolution`, `fps` | `[1920, 1080]` and `30`. The email copy is always 720p. |
| `voice`, `rate` | edge-tts voice (`en-US-AndrewNeural`) and speed (`"-10%"`). |
| `pronounce` | How the voice should say a word. This affects the voice only, not the captions. |
| `scenes[].id` | Letters, digits, `-` or `_`. Also names your own recording in `audio/`. |
| `scenes[].onscreen` | The large text on the card. 8 words or fewer. |
| `scenes[].narration` | What is said. Captions are made from this text, one cue per sentence. |
| `scenes[].seconds` | Optional fixed length. Otherwise the length is the narration plus 0.6 s. |

## What it does

- **Voice:** each scene's narration is voiced with edge-tts, or taken from `audio/<id>.mp3`.
- **Audio:** each scene is normalised to -16 LUFS at 48 kHz, its silent ends are trimmed, and the scenes are laid on one frame-exact track.
- **Cards:** each scene gets one card (solid background, left-aligned Inter Bold, your name and email). It slowly zooms from 1.00 to 1.05, with a 0.3 s crossfade to the next scene.
- **Captions:** cues are timed from the voice's word timings, or from the pauses in your own recording. They are burned in on a semi-transparent band and also saved as `out/captions.srt`.
- **Exports:** H.264 at CRF 20 (master) and CRF 26 at 720p (email, kept under 18 MB), both with faststart. Audio and video end together.

`build/` is a cache and `out/` holds the results. Neither is committed to git.
