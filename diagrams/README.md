# diagrams — explainer animations (Motion Canvas)

Motion Canvas 3.17 (TypeScript) scenes for 9:16 Shorts: 1080x1920, 30 fps, transparent by default so they
can be laid over footage. The scenes read their content from `data/*.json`, so you only change the data.

## Setup (once)

```bash
cd diagrams && npm install
```

Rendering uses the Chromium that is already on this machine (Playwright). Nothing is installed globally.

## Render

```bash
npm run render -- timeline            # or: chain | relations | all
npm run render -- chain --bg navy     # solid dark navy background instead of transparent
npm run render -- all --no-webm       # PNG frames only
```

| Output | What it is |
|---|---|
| `output/<scene>-transparent/000000.png …` | RGBA PNG sequence (alpha) |
| `output/<scene>-transparent.webm` | VP9 + alpha (`yuva420p`), ready to overlay |
| `output/<scene>-navy/…` and `output/<scene>-navy.mp4` | navy background, H.264 yuv420p |

## Overlay on footage (ffmpeg)

Force the libvpx decoder for the WebM. Without it, ffmpeg drops the alpha channel.

```bash
ffmpeg -i input/clip.mp4 -c:v libvpx-vp9 -i diagrams/output/chain-transparent.webm \
  -filter_complex "[0][1]overlay=format=auto:enable='between(t,3,11)',format=yuv420p" \
  -c:v libx264 -crf 18 -c:a copy output/clip_with_chain.mp4
```

To start the diagram at second 3 of the clip, add `-itsoffset 3` before `-c:v libvpx-vp9 -i …`.

## Data files

The text is Egyptian Arabic. Put guillemets «…» around a phrase and the wrapper keeps the phrase on one line.

- **`data/timeline.json`** contains `title` and `events: [{year, label}]`, with up to 6 events. `year` can be any
  short text, such as `"1972"` or `"الحلقة 7"`. Labels wrap automatically. Keep each label to about 2 short lines,
  or the render prints `timeline: labels too long to fit`.
- **`data/chain.json`** contains `title` and `steps: ["…", …]`, with 3 to 5 steps. The last box turns red.
- **`data/relations.json`** contains:
  - `title`
  - `people: [{id, name, initial}]`, with 2 to 5 people
  - `links: [{from, to, label, kind}]`, where `kind` is one of:
    - `friend`: white line
    - `enemy`: yellow line
    - `partner`: dashed line

Any field can be left empty. An empty `"title": ""` hides the title.

## Style

All style values live in `src/theme.ts`:

- colors: navy `#0B1630`, yellow accent `#FFD60A`, red `#E5372A`
- line width: 14, with rounded caps
- minimum text size: 64 px
- font: Cairo, loaded from `public/fonts/`
- the safe zone

The safe zone is 90 px from the left and right edges, 250 px from the top and 380 px from the bottom. Every scene
lays out inside it. The render check scans the last frame and reports any pixels that fall outside.

## Arabic / RTL notes

- Motion Canvas places RTL text wrongly when a `Txt` has a `width` or `textWrap`. The scenes avoid both and wrap
  text with `wrapPx()` in `src/scenes/common.tsx`, which measures the real glyph widths.
- Each line goes through `ar()`, which brackets it with RLM. This puts punctuation and «» on the correct side.

## Live editor

`npm start` opens the Vite URL. Add `?bg=navy` to preview the navy variant. Editing a JSON file hot-reloads the scene.

## Files

- `src/scenes/{timeline,chain,relations}.tsx`: the three scenes
- `src/scenes/common.tsx`: title, background and RTL helpers
- `src/{timeline,chain,relations}.ts`: one Motion Canvas project per scene
- `src/render.ts` + `render.html` + `scripts/render.mjs`: the headless renderer (Vite + Playwright)
