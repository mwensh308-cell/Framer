# 3d — Blender cinematic assets for 9:16 Shorts

These scripts run headless in Blender 4.0 with EEVEE and output 1080x1920 at 30 fps. Results go to `./output/`.

| Script | Asset | Length |
|---|---|---|
| `title_3d.py` | Extruded 3D Arabic title, slow camera dolly, soft studio lights | 4 s |
| `dust_background.py` | Dark backdrop with floating dust (bokeh), a light beam and a breathing vignette. No text. | 10 s, seamless loop |
| `map_flyover.py` | Your map image as a stylized plane. The camera flies from a wide shot to a close-up of a dropped pin. | 5 s |

Run from the project root:

```bash
blender -b -P 3d/title_3d.py -- "حكاية لأتين"
blender -b -P 3d/title_3d.py -- "الحلقة 30|ناصر يسلّم نفسه" --alpha --format png
blender -b -P 3d/dust_background.py --
blender -b -P 3d/map_flyover.py -- input/map.png --pin 0.62 0.40
```

Everything after `--` belongs to the script. Every script accepts these options:
- `--format mp4|png`:
  - `mp4` (default) gives H.264 yuv420p at `output/<name>.mp4`.
  - `png` gives a frame sequence at `output/<name>/0001.png …`.
- `--samples N`: EEVEE samples. Default 8. Time grows linearly with N, and 8 looks the same as 32 here.
- `--scale 50`: render at half resolution for a quick preview.
- `--frames 60-60`: render one frame or a range, for testing.
- `--name X`: the output name.

Script-specific options:
- **`title_3d.py`**:
  - `--alpha` makes the background transparent. Use it with `--format png` to get RGBA frames to overlay.
  - `--font path.ttf` picks another font.
  - `--color "#FFD60A"` sets the text color.
  - `--seconds 4` sets the length.
  - `|` in the title starts a new line.
- **`dust_background.py`**: `--count 450`, `--seed 3`, `--tint "#FFE6B8"`.
- **`map_flyover.py`**:
  - `--pin U V` sets the pin position as fractions of the image: U from the left edge, V from the top.
  - `--raw` keeps the image's own colors instead of the navy tint.
  - `--pin-color "#E5372A"` sets the pin color.

## Arabic in Blender (how it is fixed)

Blender's text object does no Arabic shaping or bidi. Out of the box, letters come out isolated and in reversed
order. `title_3d.py` fixes this in four steps, through `shape_ar()` in `_common.py`:

1. **`arabic_reshaper`** converts each letter to its contextual presentation form, so the letters connect.
2. **`python-bidi`** reorders each line into visual left-to-right order. Numbers like `30` stay left-to-right, and
   punctuation lands on the correct side.
3. Isolated forms, such as a standalone ا, become the base letter again. Cairo has no isolated presentation
   glyphs, but its base letters draw the same isolated shape.
4. The shaper removes diacritics (tashkeel, such as shadda), because Blender would place them as separate glyphs.

The fonts need one more fix. Cairo and Noto Kufi build glyphs from overlapping contours, and Blender fills them
even-odd, so you get holes or dark wedges where letters join. `fonts/*-merged.ttf` are copies with the overlaps
removed. To prepare another font:

```bash
python3 -m pip install --target work/3d/ftlib fonttools skia-pathops
python3 3d/merge_font.py 3d/fonts/MyFont.ttf          # writes 3d/fonts/MyFont-merged.ttf
```

The title also uses letter spacing 0.96, so connected glyphs overlap slightly and hide the bevel seam at each join.

### Installing arabic_reshaper + python-bidi for Blender

**This machine (Ubuntu's Blender 4.0.2)** has no bundled Python. Blender uses the system `python3.12`. The two
packages sit in `3d/pylib`, and `_common.py` adds that folder to `sys.path`, so nothing is installed globally:

```bash
python3.12 -m pip install --target 3d/pylib arabic-reshaper python-bidi
```

Use `python3.12`, not `python3`. python-bidi contains a compiled module, and on this machine `python3` is 3.13.

**An official blender.org build** ships its own Python. Install into that Python, or into `3d/pylib` with the
same Python version:

```bash
# find Blender's python:  blender -b --python-expr "import sys; print(sys.executable)"
/path/to/blender-4.x/4.x/python/bin/python3.11 -m ensurepip
/path/to/blender-4.x/4.x/python/bin/python3.11 -m pip install --target 3d/pylib arabic-reshaper python-bidi
```

## Notes

- There is no GPU here. Blender falls back to surfaceless EGL with software OpenGL, so the `EGL Error` lines in
  the log are harmless.
- The safe zone is 90 px left/right, 250 px top and 380 px bottom. The title is scaled to at most 70% of the frame
  width and centered on the safe zone. On the map, the pin ends in the middle of the frame.
- The dust loop is seamless because the motion, the twinkle, the vignette and the beam are all periodic over the
  10 s. Frame 301 would equal frame 1. Loop it in an editor or with ffmpeg:
  `ffmpeg -stream_loop 3 -i output/dust_background.mp4 -c copy output/dust_40s.mp4`
- `merge_font.py` needs fontTools and skia-pathops, which are installed in `work/3d/ftlib` and are not part of the repo.
