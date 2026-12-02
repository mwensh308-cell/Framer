# Wensh Dashboard

A dark, neon "decision pipeline" control-room visualisation. Plain HTML, CSS and vanilla JS: no build step, no dependencies, no network requests.

## Open it

Double-click `index.html` (or drag it into any modern browser: Chrome, Edge, Safari, Firefox).

## Controls

| Button | Key | Action |
| --- | --- | --- |
| Pause / Play | `Space` | Freeze or resume the simulation |
| Next | `→` or `N` | Jump to the next case |
| Speed | `S` | Cycle 1× → 2× → 0.5× |
| EN \| ع | `L` | Switch labels between English and Arabic (remembered) |

## Edit the cases

Open `script.js`. The top of the file holds everything you would want to change:

- `CASES`: the 12 cases (title, one-line detail, route `draft` / `book` / `quarantine`, glow colour), in English and Arabic.
- `NODE_TEXT`: node titles and sub-labels.
- `UI_TEXT`: every other interface string.
- `CONFIG`: seconds per case, which case goes to review (`reviewEvery: 6`), confidence ranges, latency, cost, counter start and per-case increment, pulse count and timing.

## How it behaves

- 12 cases loop, about 3 s each. Each case fades in its own glow colour.
- Light pulses travel Input → Classifier → branch → Human gate → Output, lighting each node as they pass.
- Confidence is random between 0.80 and 0.99 (PASS); the gate passes those through automatically.
- Every 6th case drops to about 0.71, shows a red FAIL · REVIEW tag, and is held at the Human gate before being released to Output.
- The total counter ticks up smoothly through each case.
