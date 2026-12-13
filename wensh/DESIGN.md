# wensh: design system

Direction: **clean streetwear storefront**, modelled on the layout of
atypicalstudios.co (a Shopify fashion store) as the user asked. It follows that
store's layout and feel (centred wordmark, light grey page, Inter for interface,
Playfair Display for product names, square size boxes, black buttons, hairline
rules). It does not copy its logo, name, text or photos: everything on the page
is wensh's own product, photos and copy.

English, left to right. One product, one page.

## Color (CSS variables in `styles.css`)

| Token | Value | Role | Contrast |
|---|---|---|---|
| `--bg` | `#F8F8F8` | Page background, header | |
| `--surface` | `#FFFFFF` | Drawers, inputs, size boxes, contact cards | |
| `--tile` | `#EEEEEE` | Image placeholders and icon tiles | |
| `--ink` | `#0B090A` | Text, solid buttons, selected size | 18.7:1 on bg |
| `--ink-2` | `#4A4848` | Body copy in accordions, table labels | 8.6:1 on bg |
| `--muted` | `#6B6A6A` | Sub-labels, nav links, footer | 5.1:1 on bg, 4.65:1 on tile |
| `--line` | `#D5D4D4` | Hairlines, outline buttons, input borders | |
| `--hot` | `#C8102E` | "New" in the nav, errors | 5.5:1 on bg |
| `--ok` / `--warn` | `#1F6B3A` / `#8A4B00` | Checkout status messages | 6.1 / 6.4:1 |

The reference uses a lighter nav grey (about `#959494`, 2.8:1). It is darkened
here to `--muted` so the links pass WCAG AA.

## Typography

Self-hosted in `fonts/` (SIL Open Font License).

| Use | Font | Size / weight | Tracking |
|---|---|---|---|
| Wordmark | Inter | 26px / 700 (24px on phones) | -0.045em, lowercase |
| Body | Inter | 14px / 400, line-height 1.6 | 0.02em |
| Small text, nav, labels | Inter | 12–13px | 0.02em |
| Buttons, accordion titles | Inter | 12–13px / 600, uppercase | 0.1–0.12em |
| Section titles | Inter | 28px / 700 (24px on phones), centred | -0.01em |
| Vendor line | Playfair Display | 12px, uppercase | 0.2em |
| Product title | Playfair Display | 24–30px / 400 | 0 |
| Price, feature captions, hero title | Playfair Display | 16–48px / 400 | 0 |
| Form inputs | Inter | 16px (stops iOS zooming) | 0 |

## Layout and spacing

- Gutter: `clamp(16px, 3vw, 40px)`. Content max width 1280px (product) and 1400px (sections).
- Header 60px (56px on phones), sticky, centred wordmark, menu left, icons right.
  A second 44px row holds the section links; "New" is red and bold.
- Hero: full-width looping modelling video (muted, no sound track), caption and
  "Shop now" bottom left, a pause/play button bottom right, a round chevron
  button on the bottom edge. Phones get a centre-cropped 3:4 version. The video
  pauses off screen, in a hidden tab and under reduced motion (the poster frame
  shows instead).
- Product: gallery 1.3fr, details 1fr, details column sticky on desktop. One
  column on phones.
- Sections: 64px vertical padding (48px on phones), hairline between them.
- Breakpoints: 1023px (tablet) and 720px (phone).

## Shape and depth

Square corners everywhere except round gallery arrows, the hero chevron and the
bag count badge. No shadows except the hero photo and the hero chevron.

## Components

- **Buttons**: 44px tall. Outline (`--line` border, turns ink on hover) for
  "Add to bag"; solid ink for "Buy it now", "Checkout" and "Place order".
- **Size boxes**: 48 × 44px, white, `--line` border; selected gets a 2px ink border.
  Red border on all boxes when the shopper skips the size.
- **Quantity box**: 44px buttons either side of the number; 34px inside the bag.
- **Accordion**: `<details>` with an uppercase title and a plus that turns into a cross.
- **Facts table**: icon, label left, value right, hairline under each row.
- **Cards**: 3:4 image tile, bold 13px name and muted 13px line, centred.
- **Feature row**: four cells split by hairlines, 30px line icon, Playfair caption.
- **Drawers**: menu from the left (360px), bag from the right (420px), dark scrim,
  page behind is inert, Escape closes and focus returns to the button that opened it.
- **Phone buy bar**: fixed solid "Add to bag" button. Hidden over the hero, over
  the product's own buttons and over the footer.

## Motion

Hero video loop, drawers 0.35s, hover states 0.2s, card image zoom 3% over
0.8s. All of it drops to zero under `prefers-reduced-motion`, and the hero video
stays paused on its first frame.
