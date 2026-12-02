"""Arabic text -> transparent PNG, with real shaping (connected letters, RTL, ligatures).

ffmpeg's drawtext does not shape Arabic, so every caption is typeset here and overlaid as
an image. Two engines:
  raqm      Pillow's built-in complex layout (libraqm + FriBiDi + HarfBuzz)
  harfbuzz  uharfbuzz + freetype-py (pure pip wheels, used when Pillow lacks raqm, e.g. Windows)
"""
from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

REFERENCE = "أبجد هوز حطي كلمن لإلا ئؤ ظغض"   # tall + deep letters, used for line metrics


def raqm_available():
    try:
        return bool(features.check("raqm")) and bool(features.check("fribidi"))
    except Exception:
        return False


class _RaqmEngine:
    name = "raqm"

    def __init__(self, path, size):
        self.font = ImageFont.truetype(str(path), size, layout_engine=ImageFont.Layout.RAQM)

    def width(self, text):
        return self.font.getlength(text, direction="rtl", language="ar")

    def mask(self, text, ascent, height, pad):
        w = int(self.width(text)) + 2 * pad
        im = Image.new("L", (w, height + 2 * pad), 0)
        ImageDraw.Draw(im).text((pad, pad + ascent), text, fill=255, font=self.font, anchor="ls",
                                direction="rtl", language="ar")
        return im

    def ink_box(self, text):
        return self.font.getbbox(text, anchor="ls", direction="rtl", language="ar")


class _HarfBuzzEngine:
    name = "harfbuzz"

    def __init__(self, path, size):
        import freetype
        import uharfbuzz as hb

        self.hb = hb
        self.freetype = freetype
        blob = hb.Blob.from_file_path(str(path))
        face = hb.Face(blob)
        self.font = hb.Font(face)
        self.scale = size / face.upem
        self.ft = freetype.Face(str(path))
        self.ft.set_char_size(int(size * 64))

    def _shape(self, text):
        buf = self.hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        self.hb.shape(self.font, buf, {"kern": True, "liga": True})
        # glyphs come back in visual (left-to-right) order
        return list(zip(buf.glyph_infos, buf.glyph_positions))

    def _layout(self, text):
        """Words are shaped one by one and placed right-to-left (handles embedded numbers)."""
        words = text.split(" ")
        space = sum(p.x_advance for _, p in self._shape(" ")) * self.scale
        shaped = [self._shape(w) for w in words]
        widths = [sum(p.x_advance for _, p in g) * self.scale for g in shaped]
        total = sum(widths) + space * (len(words) - 1)
        placed, x = [], total
        for g, wd in zip(shaped, widths):
            x -= wd
            placed.append((x, g))
            x -= space
        return total, placed

    def width(self, text):
        return self._layout(text)[0]

    def _draw(self, text, ascent, height, pad):
        import numpy as np

        total, placed = self._layout(text)
        w = int(total) + 2 * pad
        canvas = np.zeros((height + 2 * pad, w), dtype=np.uint8)
        ft = self.ft
        top, bottom = 10**9, -10**9
        for x0, glyphs in placed:
            pen = x0
            for info, pos in glyphs:
                ft.load_glyph(info.codepoint, self.freetype.FT_LOAD_DEFAULT)
                ft.glyph.render(self.freetype.FT_RENDER_MODE_NORMAL)
                bm = ft.glyph.bitmap
                if bm.width and bm.rows:
                    arr = np.array(bm.buffer, dtype=np.uint8).reshape(bm.rows, bm.pitch)[:, : bm.width]
                    gx = int(round(pad + pen + pos.x_offset * self.scale)) + ft.glyph.bitmap_left
                    gy = int(round(pad + ascent - pos.y_offset * self.scale)) - ft.glyph.bitmap_top
                    top, bottom = min(top, gy - pad - ascent), max(bottom, gy + bm.rows - pad - ascent)
                    y0, x0c = max(gy, 0), max(gx, 0)
                    y1, x1 = min(gy + bm.rows, canvas.shape[0]), min(gx + bm.width, canvas.shape[1])
                    if y1 > y0 and x1 > x0c:
                        sub = arr[y0 - gy: y1 - gy, x0c - gx: x1 - gx]
                        np.maximum(canvas[y0:y1, x0c:x1], sub, out=canvas[y0:y1, x0c:x1])
                pen += pos.x_advance * self.scale
        return Image.fromarray(canvas, "L"), (top, bottom)

    def mask(self, text, ascent, height, pad):
        return self._draw(text, ascent, height, pad)[0]

    def ink_box(self, text):
        _, (top, bottom) = self._draw(text, 400, 800, 0)
        return (0, top, int(self.width(text)), bottom)


def make_engine(path, size, prefer="auto"):
    if prefer in ("auto", "raqm") and raqm_available():
        return _RaqmEngine(path, size)
    if prefer == "raqm":
        raise RuntimeError("Pillow on this machine has no raqm/FriBiDi support (captions.engine: raqm)")
    try:
        return _HarfBuzzEngine(path, size)
    except ImportError as e:
        raise RuntimeError(
            "Arabic shaping needs either Pillow with raqm (Linux/macOS: install libraqm / fribidi) "
            "or: pip install uharfbuzz freetype-py") from e


def shaping_self_test(engine):
    """Shaped Arabic is narrower than isolated letters side by side. If not, letters are broken."""
    joined = engine.width("بببببب")
    isolated = engine.width("ب ب ب ب ب ب") - 5 * engine.width(" ")
    return joined < isolated * 0.85


def _hex(c, alpha=255):
    c = c.lstrip("#")
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), alpha)


class Typesetter:
    """Wraps lines, shrinks long text, and draws the caption / card graphics."""

    def __init__(self, font_path, size, engine="auto"):
        self.path, self.base_size, self.pref = font_path, size, engine
        self._cache = {}
        self.engine = self._engine(size)

    def _engine(self, size):
        if size not in self._cache:
            self._cache[size] = make_engine(self.path, size, self.pref)
        return self._cache[size]

    def metrics(self, eng):
        x0, top, x1, bottom = eng.ink_box(REFERENCE)
        return -top, bottom            # ascent above baseline, descent below

    # ---------------------------------------------------------- wrapping
    @staticmethod
    def _best_split(words, n_lines, width_fn):
        """Choose line breaks that minimise the widest line (balanced lines)."""
        if n_lines == 1 or len(words) == 1:
            return [" ".join(words)]
        best, best_w = None, None
        for i in range(1, len(words)):
            head = " ".join(words[:i])
            rest = Typesetter._best_split(words[i:], n_lines - 1, width_fn)
            w = max([width_fn(head)] + [width_fn(r) for r in rest])
            if best_w is None or w < best_w:
                best, best_w = [head] + rest, w
        return best

    def wrap(self, text, max_width, max_lines):
        """Returns (engine, lines). Shrinks the font down to 72% if needed."""
        words = text.split(" ")
        size = self.base_size
        while True:
            eng = self._engine(size)
            for n in range(1, max_lines + 1):
                if n > len(words):
                    break
                lines = self._best_split(words, n, eng.width) if len(words) <= 18 else self._greedy(words, eng.width, max_width)
                if max(eng.width(l) for l in lines) <= max_width and len(lines) <= max_lines:
                    return eng, lines
            if size <= int(self.base_size * 0.72):
                return eng, self._greedy(words, eng.width, max_width)
            size -= 2

    @staticmethod
    def _greedy(words, width_fn, max_width):
        lines, cur = [], []
        for w in words:
            if cur and width_fn(" ".join(cur + [w])) > max_width:
                lines.append(" ".join(cur))
                cur = [w]
            else:
                cur.append(w)
        if cur:
            lines.append(" ".join(cur))
        return lines

    # ---------------------------------------------------------- caption
    def caption(self, text, c, max_width):
        """Render one caption. c = cfg.captions. Returns an RGBA image."""
        eng, lines = self.wrap(text, max_width, c.max_lines)
        size = next(s for s, e in self._cache.items() if e is eng)
        asc, desc = self.metrics(eng)
        line_h = int((asc + desc) * c.line_spacing)
        pad = int(size * 0.25)
        masks = [eng.mask(l, asc, asc + desc, pad) for l in lines]
        pad_x, pad_y = int(size * 0.55), int(size * 0.22)
        accent = int(size * 0.10) if c.accent_color else 0
        gap = int(size * 0.16)   # between per-line boxes
        text_w = [int(eng.width(l)) for l in lines]
        shadow_m = int(size * 0.35)

        if c.style == "lines":
            box_h = asc + desc + 2 * pad_y
            W = max(text_w) + 2 * pad_x + accent + 2 * shadow_m
            H = len(lines) * box_h + (len(lines) - 1) * gap + 2 * shadow_m
        else:
            W = max(text_w) + 2 * pad_x + accent + 2 * shadow_m
            H = line_h * (len(lines) - 1) + asc + desc + 2 * pad_y + 2 * shadow_m
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        box_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        bd = ImageDraw.Draw(box_layer)
        fill = _hex(c.box_color, int(255 * c.box_opacity))
        acc = _hex(c.accent_color) if c.accent_color else None
        radius = int(size * 0.14)
        cx = W // 2
        baselines = []
        if c.style == "lines":
            for i, tw in enumerate(text_w):
                y0 = shadow_m + i * (box_h + gap)
                x0, x1 = cx - tw // 2 - pad_x, cx + tw // 2 + pad_x
                bd.rounded_rectangle((x0, y0, x1, y0 + box_h), radius=radius, fill=fill,
                                     corners=(True, not acc, not acc, True))
                if acc:
                    bd.rectangle((x1, y0, x1 + accent, y0 + box_h), fill=acc)
                baselines.append(y0 + pad_y + asc)
        elif c.style == "box":
            tw = max(text_w)
            x0, x1 = cx - tw // 2 - pad_x, cx + tw // 2 + pad_x
            y0, y1 = shadow_m, H - shadow_m
            bd.rounded_rectangle((x0, y0, x1, y1), radius=radius, fill=fill,
                                 corners=(True, not acc, not acc, True))
            if acc:
                bd.rectangle((x1, y0, x1 + accent, y1), fill=acc)
            for i in range(len(lines)):
                baselines.append(y0 + pad_y + asc + i * line_h)
        else:  # shadow only
            for i in range(len(lines)):
                baselines.append(shadow_m + pad_y + asc + i * line_h)
        img.alpha_composite(box_layer)

        # text (with a soft drop shadow)
        text_mask = Image.new("L", (W, H), 0)
        for m, tw, base in zip(masks, text_w, baselines):
            text_mask.paste(m, (cx - tw // 2 - pad, base - asc - pad), m)
        sh_alpha = c.shadow_opacity if c.style != "shadow" else max(0.85, c.shadow_opacity)
        blur = max(2, size // 14) if c.style != "shadow" else max(3, size // 9)
        shadow = text_mask.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: int(v * sh_alpha))
        off = max(1, size // 28)
        sh_img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sh_img.putalpha(shadow)
        img.alpha_composite(sh_img, (0, off))
        col = Image.new("RGBA", (W, H), _hex(c.text_color))
        col.putalpha(text_mask)
        img.alpha_composite(col)
        return img, lines

    # ---------------------------------------------------------- free text (closing card)
    def draw_centered(self, canvas, text, center_y, color, max_width, max_lines=2):
        eng, lines = self.wrap(text, max_width, max_lines)
        asc, desc = self.metrics(eng)
        size = next(s for s, e in self._cache.items() if e is eng)
        pad = int(size * 0.25)
        line_h = int((asc + desc) * 1.12)
        total_h = line_h * (len(lines) - 1) + asc + desc
        y = int(center_y - total_h / 2)
        W = canvas.size[0]
        for l in lines:
            m = eng.mask(l, asc, asc + desc, pad)
            tw = int(eng.width(l))
            col = Image.new("RGBA", m.size, _hex(color))
            col.putalpha(m)
            canvas.alpha_composite(col, (W // 2 - tw // 2 - pad, y - pad))
            y += line_h
        return y - line_h + asc + desc
