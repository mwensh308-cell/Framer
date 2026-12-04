"""Make a Blender-safe copy of a TTF: union overlapping contours inside each glyph.

Blender fills text outlines even-odd, so fonts whose glyphs are built from overlapping contours
(Cairo, Noto Kufi) show holes/dark wedges where letters connect. This writes <name>-merged.ttf.

python3 3d/merge_font.py 3d/fonts/MyFont.ttf      (needs: pip install --target work/3d/ftlib fonttools skia-pathops)
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'work', '3d', 'ftlib'))
from fontTools.ttLib import TTFont  # noqa: E402
from fontTools.ttLib.removeOverlaps import removeOverlaps  # noqa: E402

for src in sys.argv[1:]:
    f = TTFont(src)
    removeOverlaps(f)
    dst = os.path.splitext(src)[0] + '-merged.ttf'
    f.save(dst)
    print('wrote', dst)
