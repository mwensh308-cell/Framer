# Wensh Dashboard v2

Neon "decision pipeline" control room. Plain HTML, CSS and vanilla JS: no build step, no dependencies, no network requests. Open `index.html` by double-clicking it.

## What's new in v2

- **Real light:** pulses, sparks, embers and floating dust are drawn on a canvas with additive blending between two SVG layers. Pulse tails stretch with speed and sink into a node while it works.
- **Visible decisions:** the classifier's three probability bars compete, then the winner locks in. Confidence is shown on an arc gauge with a needle and a 0.80 threshold mark.
- **Mechanical odometer:** the total counter's digit reels roll like a real counter. Sparklines show latency and decisions per case.
- **Review drama:** on every 6th case the Human gate turns red, a scan beam sweeps it, embers rise, the system chip switches to "review required" and the title glitches. Then the case is approved and sent on in red.
- **Polish:** a boot sequence on load, a decoding title effect, chamfered nodes with icons, status LEDs and progress bars, a clickable case timeline, and background parallax.
- Still included: Arabic/English toggle (mirrored layout), pause, next, previous, speed, `prefers-reduced-motion` support.

## Controls

| Control | Key | Action |
| --- | --- | --- |
| Pause / Play | `Space` | Freeze or resume everything |
| Next | `→` / `N` | Next case |
| — | `←` / `P` | Previous case |
| Speed | `S` | 1× → 2× → 0.5× |
| EN \| ع | `L` | English / Arabic (remembered) |
| Timeline | click | Jump to any case |

## Editing

Everything editable is at the top of `script.js`:

- `CASES`: title, detail (EN/AR), source chip, route (`draft` / `book` / `quarantine`), colour
- `NODE_TEXT`, `UI_TEXT`: labels in both languages
- `CONFIG`: timing, review frequency, confidence ranges, latency, cost, counter start, model name
