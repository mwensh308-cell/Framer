# DENVER: design system

Source: **DENVER Brand Website Kit v1.0** (`brand_guide.md`, `website_handoff.md`,
`denver_tokens.css`). Direction: an earthy, utilitarian streetwear store. Dark
header, sand page, big black-italic headlines, small tonal logos.

English, left to right. One product, one page.

## Logo

- **Wordmark**: outlined Inter Display Black Italic "DENVER", inlined in
  `index.html` as `<symbol id="logo-word">` (viewBox `78 14 1444 260`) and drawn in
  `currentColor`. Used in the header (sand on black), the menu drawer and the
  full-width footer.
- **D monogram**: `<symbol id="logo-d">`, olive, above the About text. Also the
  favicon (sand D on a black square).
- Original files are in `brand/`. No ® on the site: the kit says to leave it out
  until the mark is registered.

## Color (CSS variables in `styles.css`)

| Token | Value | Role | Contrast |
|---|---|---|---|
| `--black` | `#171717` | Washed Black: header, embroidery section, solid buttons, text | 14.1:1 with sand |
| `--olive` | `#62664B` | Announcement bar, vendor line, D mark, thread dot | 4.7:1 on sand |
| `--sand` | `#E9E4D9` | Page background (`--bg`), text on black | |
| `--stone` | `#B3A68F` | Labels on black (eyebrow, spec terms) | 7.5:1 on black |
| `--concrete` | `#777777` | Kit colour; not used for text (4.0:1 on black) | |
| `--surface` | `#F4F1EA` | Drawers, inputs, size boxes, contact cards | |
| `--tile` | `#DCD6C9` | Image placeholders and icon tiles | |
| `--ink-2` | `#3E3D3A` | Body copy in accordions, table labels | 8.6:1 on sand |
| `--muted` | `#5E5D59` | Sub-labels, footer | 5.2:1 on sand, 4.6:1 on tile |
| `--line` | `#CBC3B3` | Hairlines, outline buttons, input borders | |
| `--hot` | `#B3261E` | Errors | 5.2:1 on sand |
| `--ok` / `--warn` | `#3F5A2A` / `#7A4A00` | Checkout status messages | |

## Typography

Self-hosted in `fonts/` (SIL Open Font License).

| Use | Font | Size / weight | Tracking |
|---|---|---|---|
| Display (`.display`): hero, product title, section titles | Inter Black Italic | 900, uppercase, line-height .92 | -0.045em |
| Hero title | Inter Black Italic | `clamp(44px, 6.4vw, 96px)` | -0.045em |
| Product title | Inter Black Italic | `clamp(38px, 4vw, 56px)` | -0.045em |
| Body | Inter | 14px / 400, line-height 1.6 | 0.02em |
| Nav, eyebrows, labels | Inter | 11–13px / 600, uppercase | 0.1–0.2em |
| Buttons | Inter | 12–13px / 600, uppercase | 0.1–0.12em |
| Form inputs | Inter | 16px (stops iOS zooming) | 0 |

## Layout and spacing

- Gutter: `clamp(16px, 3vw, 40px)`. Content max width 1280px.
- Olive announcement bar, then a 60px black header (56px on phones): nav links
  left on desktop (menu button on smaller screens), wordmark centred, icons right.
- Hero: from 721px up, a split. The headline sits on the sand page on the left
  (5fr) and a looping lookbook video fills the right (7fr; 1fr / 1fr below
  1024px). Desktop plays `media/hero.mp4`, two 3:5 panels side by side whose
  shots change 2s apart; tablets and phones play `media/hero-mobile.mp4`, one
  panel. On phones the video is full bleed with a dark bottom gradient and sand
  text. The poster photo shows until the video plays, then the video fades in.
- Product: on desktop the gallery is a 2-column grid of 3:5 photos and the
  details column is sticky. On smaller screens it is a swipe gallery with arrows,
  a counter and 6 thumbnails.
- Embroidery section: black, photo left and a spec list right (one column below
  1024px).
- Details: three 3:2 cards (woven label, D tab, hang tag).
- Breakpoints: 1024px (desktop grid), 1023px (tablet), 720px (phone).

## Shape and depth

Square corners everywhere except round gallery arrows, the hero pause button,
the thread dot and the bag count badge. No shadows (the thread dot has a thin sand ring).

## Components

- **Buttons**: 44px tall. Outline (`--line` border, turns ink on hover) for
  "Add to bag"; solid black for "Buy it now", "Checkout", "Place order" and the
  hero link (sand on phones).
- **Size boxes**: 48 × 44px, `--surface`, `--line` border; selected gets a 2px ink
  border. Red border on all boxes when the shopper skips the size.
- **Payment cards** (checkout): full-width square cards, `--surface` with a
  `--line` border, line icon left, bold name and muted 12px line, round radio dot
  right. The picked card gets the same 2px ink border as a size box. The card
  (Visa or Mastercard) option opens three short steps only. InstaPay and
  wallet cards open a panel with the address or number in a sand box, a solid
  black "Copy" button (turns `--ok` green with "Copied") and three short steps.
  A method left empty in `config.js` is hidden, and the payment copy across the
  page lists only the methods that are on.
- **Accordion**: `<details>` with an uppercase title and a plus that turns into a cross.
- **Facts table / spec list**: label left, value right, hairline under each row.
- **Cards**: image tile, bold 13px name and muted 13px line, centred.
- **Feature row**: four cells split by hairlines, line icon, uppercase caption.
- **Drawers**: menu from the left, bag from the right, dark scrim, page behind
  is inert, Escape closes and focus returns to the button that opened it.
- **Phone buy bar**: fixed solid "Add to bag" button. Hidden over the hero, over
  the product's own buttons and over the footer.

## Motion

- Hero video: built from the product photos with slow zooms and pans and 0.7–0.9s
  crossfades, in a seamless loop (12s desktop, 14s phones). It pauses off
  screen and in a hidden tab, has a round pause/play button, and is not loaded
  at all under `prefers-reduced-motion`. In that case the poster photo stays.
- Drawers 0.35s, hover states 0.2s, card image zoom 3% over 0.8s. All of it
  drops to zero under `prefers-reduced-motion`.
