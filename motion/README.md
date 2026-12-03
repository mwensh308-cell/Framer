# motion — Remotion (TypeScript) for Arabic 9:16 Shorts

1080x1920, 30 fps, H.264 yuv420p (bt709) + AAC. Font: Cairo (public/fonts), loaded with `@remotion/fonts`.
Every text container renders through `<Rtl>` (`dir="rtl" lang="ar"`).

```bash
npm install                                       # once
npm run demo-media                                # regenerate placeholder media in public/demo
npm run render -- --props=./props/ep.json         # -> output/ep.mp4
npm run studio                                    # live preview in the browser
```

## Props (props/ep.json)
Paths are relative to `public/` (or full https URLs). Overlay `from`/`to` are frames (30 = 1 s).
```json
{
  "bgVideo": "demo/bg.mp4", "voiceover": "demo/voice.wav", "captions": "demo/captions.json",
  "music": "optional.mp3", "musicVolume": 0.12, "showSafeZone": false,
  "overlays": [
    {"type": "hook", "from": 0, "to": 75, "props": {"text": "…", "highlightWords": ["…"]}},
    {"type": "lowerThird", "from": 120, "props": {"title": "الوراق", "subtitle": "1978", "holdSec": 3}},
    {"type": "counter", "from": 300, "to": 400, "props": {"from": 1972, "to": 2016, "separator": false, "label": "…"}},
    {"type": "endCard", "props": {"text": "اشترك عشان تلحق الحلقة الجاية"}}
  ]
}
```
- Captions JSON: `[{"text": "كلمة", "start": 0.35, "end": 0.70}, …]` in seconds.
- Video length = voiceover (or last caption) + 3 s for the end card, capped at 59.5 s.
- `endCard` without `from` = last 3 seconds. `lowerThird` slides out after `holdSec`.
- `"showSafeZone": true` draws the 90/250/380 px safe zone to check layouts.

## Restyle everything in `src/theme.ts`
- **Colors:** `theme.colors` — `highlight` (current caption word, counter), `accent` (lower-third bar,
  subscribe button), `text`, `outline`, `panel`.
- **Font:** put the .ttf files in `public/fonts`, then set `theme.font.family` and `theme.font.files`
  (one entry per weight). Example for Tajawal: `family: 'Tajawal'`, files `fonts/Tajawal-Bold.ttf` (700) and
  `fonts/Tajawal-Black.ttf` (900).
- **Caption style:** `theme.captions` — `fontSize`/`minFontSize`, `weight`, `outlinePx`, `minWords`/`maxWords`
  (3–5), `maxChars` (keeps it to 2 lines), `breakOnGapSec`, `bottomOffset`.
- **Hook:** `theme.hook` — size, word stagger, background push-in scale.
- **Safe zone:** `theme.safe` (left/right 90, top 250, bottom 380).

## Notes
- `remotion.config.ts` uses the local Chrome headless shell when Remotion cannot download its own
  (override with `REMOTION_BROWSER=/path/to/chrome-headless-shell`).
