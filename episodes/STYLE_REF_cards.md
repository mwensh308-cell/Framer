# Reference style: "clean cards + collection counter"

Source: `work/ref_frames/` (9 frames from the user, vertical 9:16, ~27 s).
Use this as the default look for NEW episodes, unless the user says otherwise.

## What the reference does

| Part | What it looks like | Timing |
|---|---|---|
| Cover / hook (0.0 s) | Dark blurred background, one orange app-style icon with a number badge (30), a grey pill label, then a 2-line bold title: white line + orange line. | 1 frame, also the thumbnail |
| Background | Plain white (#FFFFFF), no photos behind the text. Lots of empty space. | whole video |
| Header | Top title in 2 colours: black words + one key phrase in blue (#1A6BE0 approx). Changes per section ("البحث والفهم", "التصميم والواجهات"). | each section |
| Hero card | Small white rounded card with soft shadow, centred: round avatar / logo, name in a pill with thin border, one metric under it (★ 309.8K) in blue. | one card every ~2–3 s |
| Transitions | Card fades + blurs out while the next fades + sharpens in (no whoosh, no shake). | ~0.4 s |
| Caption | One short line under the card, word-by-word: spoken words black/blue, upcoming words light grey. | follows the voice |
| Progress grid | Bottom: "N / 30 collected" and a 10×3 grid of circles. Not-yet items are grey and faded; each item turns full colour when its card appears. The count goes up. | whole video |
| Lesson card | Text only: header + one blue phrase ("لا تركّبها كلها" / "اختار صف واحد"). | near the end |
| CTA | "… كل يوم" header, blue button "تابعني" that flips to grey "متابَع ✓". | last 2 s |

Main idea: a **visible collection that fills up**. The viewer watches the grid go from 0 to 30 and stays to finish it.

## How it maps to our storytelling channel

- **Grid = the story's pieces.** Examples: "12 شخصية في حكاية ميكافيلي", "7 أسباب سقوط ...", "10 محطات". Each circle is a licensed Commons portrait/photo, grey until mentioned.
- **Hero card = one person / place / event**: Commons photo in the circle, name in the pill, one number under it (a year, an age, a count) instead of GitHub stars.
- **Header = chapter name** with one blue key word.
- **Caption** stays word-by-word like now, but dark grey → black/blue on white instead of white on dark.
- **Cover** = dark blurred frame + big 2-colour title + a number badge. It doubles as the thumbnail (our `Thumb` composition).
- **CTA** = "تابعني" button flipping to "متابَع ✓".

## Rules we keep

- Arabic RTL shaped correctly; check 3+ frames after every render.
- Safe zone for Shorts: 90 px left/right, 250 px top, 380 px bottom. So the header sits at y ≥ 250 and the progress grid sits above y = 1540.
- Only licensed images (Commons / archive.org / our own). No Claude / GitHub logos or other brands copied from the reference. The orange "asterisk" is their brand: we use our own accent (channel red) for the cover badge only.
- Calm motion: blur-fades, a slow scale 1.00→1.03 on the card. Drop the whoosh / shake / flash used in the CTRL Z style.

## Build notes (for when we build it)

- New Remotion composition `Cards` (1080×1920) next to `Story` and `Wide`, same props idea: `items[]` {from, to, image, name, metric, header}, `total`, captions, voice.
- Font: Cairo 700/900 (already loaded). Colours: bg #FFFFFF, text #111, key #1A6BE0, grey #C9CDD3, shadow rgba(0,0,0,.08).
- Grid: 10 columns, 64 px circles, 14 px gap; grayscale(1) opacity .35 → full colour with a 0.3 s pop.
