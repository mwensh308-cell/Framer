# Wensh Dashboard v2.1

Neon "decision pipeline" control room. Plain HTML, CSS and vanilla JS: no build step, no dependencies, no network requests. Open `index.html` by double-clicking it.

## What's new in v2

- **Real light:** pulses, sparks, embers and floating dust are drawn on a canvas with additive blending between two SVG layers. Pulse tails stretch with speed and sink into a node while it works.
- **Visible decisions:** the classifier's three probability bars compete, then the winner locks in. Confidence is shown on an arc gauge with a needle and a 0.80 threshold mark.
- **Mechanical odometer:** the total counter's digit reels roll like a real counter. Sparklines show latency and decisions per case.
- **Review drama:** on every 6th case the Human gate turns red, a scan beam sweeps it, embers rise, the system chip switches to "review required" and the title glitches. Then the case is approved and sent on in red.
- **Polish:** a boot sequence on load, a decoding title effect, chamfered nodes with icons, status LEDs and progress bars, a clickable case timeline, and background parallax.
- Still included: Arabic/English toggle (mirrored layout), pause, next, previous, speed, `prefers-reduced-motion` support.

## What's new in v2.1

- **Confidence drives everything:** below 0.75 the tag is FAIL · REVIEW and the case is rerouted through the Human gate. The old tag is cleared at the start of each case, and nothing shows until the classifier has finished scoring.
- **Graph is the hero:** it is drawn at the panel's real pixel size, fills its panel, and keeps node titles at 11px or larger (phones get a centred, icon-free layout).
- **10 nodes:** Policy check, CRM lookup and Notify were added. Every case has its own `path`, and each connector shows a short label as the pulse passes.
- **Stronger neon:** big canvas bloom behind active nodes, longer fading pulse trails, scanlines with a slow scan band, and a short flicker when a node activates.
- **Live stats:** latency 180 to 320 ms, cost per case varying around $0.42 (with a running average), the total ramping up from 0 on load, and a sparkline of the last 12 confidences with the 0.75 line.
- **Layout:** two columns from 1000px wide (graph left, stats and log right, max 1100px, one screen tall on laptops). On phones the graph sits under the case card with sticky controls. Instagram link to @systemtmam in the header.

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

- `CASES`: title, detail (EN/AR), source chip, colour, and `path` (the nodes the case travels through; connectors are created automatically)
- `EDGE_LABELS`: the short label on each connector
- `NODE_TEXT`, `UI_TEXT`: labels in both languages
- `CONFIG`: timing, pass threshold (0.75), review frequency, confidence ranges, latency range, cost, counter start, model name
