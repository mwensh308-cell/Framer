# wensh: design system

Direction: **quiet-luxury editorial**. A fashion-magazine page, not a marketplace.
Warm paper background, near-black ink, the product's own heather grey, and one
oxblood accent taken from the rug in the product photos. Big photography, square
edges, hairline rules, a lot of space. Arabic first (RTL); Latin only for the
wordmark, the product name and big numerals.

> Not based on reference sites: UXKIN needs a paid plan, so the colors below were
> sampled from the product photos (fleece #9e9f9f to #b1afb0, rug burgundy #4c1e1b,
> concrete #948e89).

## Color (CSS variables in `styles.css`)

| Token | Value | Role |
|---|---|---|
| `--paper` | `#F5F2ED` | Page background |
| `--paper-2` | `#ECE7E0` | Alternate section background, image placeholders |
| `--ink` | `#151413` | Text, primary buttons, dark section background |
| `--ink-2` | `#55514C` | Secondary text (7.1:1 on paper) |
| `--ink-3` | `#65605A` | Captions, meta (5.6:1 on paper, 5.1:1 on paper-2) |
| `--line` | `#D8D2C9` | Hairline borders and rules |
| `--heather` | `#B1AFB0` | Product color swatch, decorative only |
| `--oxblood` | `#6B231F` | Single accent: price, numbers, focus ring, button hover (10:1 on paper) |
| `--on-ink` | `#F5F2ED` | Text on ink |
| `--success` | `#2F6B3F` | Form success |
| `--error` | `#A12A22` | Form errors |

Primary action = ink. No gradients, no glass, no shadows.

## Typography

- **IBM Plex Sans Arabic** 300 / 400 / 500 / 600: all Arabic text, UI, body.
- **Instrument Serif** 400 + italic: wordmark `wensh`, English product name, big numerals (690).

| Token | Size / line height | Use |
|---|---|---|
| `--fs-display` | clamp(56px, 11vw, 168px) / 0.9 | Latin editorial statement |
| `--fs-h1` | clamp(34px, 4.4vw, 56px) / 1.1 | Product title |
| `--fs-h2` | clamp(28px, 3.2vw, 40px) / 1.2 | Section titles |
| `--fs-h3` | 20px / 1.4 | Sub-heads |
| `--fs-body` | 17px / 1.8 | Body (Arabic needs the extra leading) |
| `--fs-small` | 14px / 1.6 | Captions, meta |
| `--fs-eyebrow` | 12px / 1.4, tracking .18em (Latin only) | Section labels |

Body lines max 62ch.

## Spacing

4-based: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128 (`--s-1` to `--s-10`).
Sections: 96px desktop, 64px mobile. Content width 1240px, gutter 24px (16px mobile).

## Shape and depth

- Radius 0 everywhere: images, buttons, size chips, inputs, panels. `999px` only for the color swatch.
- No shadows. Depth comes from hairlines (`1px var(--line)`) and from section color changes.

## Components

- **Button primary**: ink bg, paper text, 56px tall, 0 radius. Hover: oxblood bg. Focus: 2px oxblood outline, 3px offset. Disabled: 40% opacity.
- **Button secondary**: transparent, 1px ink border. Hover: ink bg, paper text.
- **Quiet link**: ink text, 1px underline offset 6px; hover oxblood.
- **Size chip**: 52px tall square-cornered box, 1px line border; selected = ink fill; focus ring as above.
- **Inputs**: 52px, bottom border only (1px ink-3), label above; focus = 2px oxblood bottom border; error text in `--error`.
- **Header**: wordmark start, anchors, order button end; hairline on scroll.
- **Mobile buy bar**: fixed bottom, price + order button, appears after the hero CTA scrolls away.
- **Footer**: ink background, wordmark, contact links.

## Imagery and icons

- Only the seller's own product photos, full-bleed or in tall 3:4 frames, object-fit cover, never rounded, never filtered.
- Icons: one hand-drawn inline SVG set, 1.5px stroke, 20px, `currentColor`. No emoji.
