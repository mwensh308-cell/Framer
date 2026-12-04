"""Shared helpers for the ./3d Blender scripts (Blender 4.0, EEVEE, 1080x1920 @ 30 fps).

Run any script as:  blender -b -P 3d/<script>.py -- [args]
"""
import argparse
import os
import shutil
import subprocess
import sys
import time
import unicodedata

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
# arabic_reshaper + python-bidi live in ./3d/pylib (see README) so nothing is installed globally
sys.path.insert(0, os.path.join(HERE, 'pylib'))

W, H, FPS = 1080, 1920, 30
NAVY = '#0B1630'
ACCENT = '#FFD60A'
RED = '#E5372A'


def args(add):
    """Parse the arguments that come after '--' on the blender command line."""
    p = argparse.ArgumentParser()
    add(p)
    p.add_argument('--format', choices=['mp4', 'png'], default='mp4', help='mp4 (H.264) or PNG sequence')
    p.add_argument('--samples', type=int, default=None, help='EEVEE render samples')
    p.add_argument('--scale', type=int, default=100, help='resolution percent, e.g. 50 for a quick preview')
    p.add_argument('--frames', type=str, default=None, help='only render a range, e.g. 1-10 (testing)')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return p.parse_args(argv)


def hex_rgba(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


def new_scene(seconds, samples, scale, transparent=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE'
    s.render.resolution_x, s.render.resolution_y = W, H
    s.render.resolution_percentage = scale
    s.render.fps = FPS
    s.frame_start, s.frame_end = 1, int(round(seconds * FPS))
    s.render.film_transparent = transparent
    s.eevee.taa_render_samples = samples
    s.eevee.use_gtao = True
    s.eevee.use_soft_shadows = True
    s.eevee.shadow_cube_size = '1024'
    s.eevee.shadow_cascade_size = '2048'
    s.view_settings.view_transform = 'AgX'
    try:
        s.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError:
        pass
    w = bpy.data.worlds.new('World')
    w.use_nodes = True
    s.world = w
    return s


def world_color(s, hexcol, strength=1.0):
    bg = s.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = hex_rgba(hexcol)
    bg.inputs[1].default_value = strength


def material(name, color, metallic=0.0, rough=0.5, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hex_rgba(color) if isinstance(color, str) else color
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if emission:
        b.inputs['Emission Color'].default_value = hex_rgba(emission)
        b.inputs['Emission Strength'].default_value = strength
    return m


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def area_light(name, loc, rot, size, energy, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA')
    d.size, d.energy, d.color = size, energy, color
    o = link(bpy.data.objects.new(name, d))
    o.location, o.rotation_euler = loc, rot
    return o


def camera(lens=50):
    c = bpy.data.cameras.new('Cam')
    c.lens = lens
    c.sensor_fit = 'VERTICAL'
    c.sensor_height = 36
    o = link(bpy.data.objects.new('Cam', c))
    bpy.context.scene.camera = o
    return o


def track_to(obj, target):
    t = obj.constraints.new('TRACK_TO')
    t.target, t.track_axis, t.up_axis = target, 'TRACK_NEGATIVE_Z', 'UP_Y'


def empty(name, loc=(0, 0, 0)):
    o = link(bpy.data.objects.new(name, None))
    o.location = loc
    return o


def key(obj, path, frames_values, interp='BEZIER'):
    """Keyframe obj.<path> at {frame: value}; values may be tuples for vectors."""
    for f, v in frames_values.items():
        setattr(obj, path, v)
        obj.keyframe_insert(path, frame=f)
    ad = obj.animation_data
    if ad and ad.action:
        for fc in ad.action.fcurves:
            if fc.data_path == path:
                for k in fc.keyframe_points:
                    k.interpolation = interp


# ---------------------------------------------------------------- Arabic
def _base_if_isolated(c):
    # Many Arabic fonts (Cairo included) leave out the *isolated* presentation forms (U+FE8D etc.).
    # The base letter maps to the same isolated glyph in every Arabic font, so use it instead.
    d = unicodedata.decomposition(c)
    if d.startswith('<isolated>'):
        parts = d.split()[1:]
        if len(parts) == 1:
            return chr(int(parts[0], 16))
    return c


def shape_ar(text):
    """Blender lays glyphs out left-to-right with no shaping. Turn logical Arabic into contextual
    presentation forms (connected letters) and reorder each line into visual LTR order."""
    import arabic_reshaper
    from bidi.algorithm import get_display
    lines = text.replace('\\n', '\n').replace('|', '\n').split('\n')
    out = []
    for ln in lines:
        v = get_display(arabic_reshaper.reshape(ln.strip()))
        out.append(''.join(_base_if_isolated(c) for c in v))
    return '\n'.join(out)


# ---------------------------------------------------------------- render
def render(s, name, fmt, frames=None):
    """Render to PNG frames, then (mp4) encode with ffmpeg as H.264 yuv420p. Prints wall time."""
    if frames:
        a, b = (int(x) for x in frames.split('-'))
        s.frame_start, s.frame_end = a, b
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA' if s.render.film_transparent else 'RGB'
    s.render.image_settings.compression = 15
    if fmt == 'png':
        fdir = os.path.join(ROOT, 'output', name)
    else:
        fdir = os.path.join(ROOT, 'work', '3d', name + '_frames')
    shutil.rmtree(fdir, ignore_errors=True)
    os.makedirs(fdir, exist_ok=True)
    s.render.filepath = os.path.join(fdir, '')
    n = s.frame_end - s.frame_start + 1
    t0 = time.time()
    bpy.ops.render.render(animation=True)
    tr = time.time() - t0
    out = fdir
    if fmt == 'mp4':
        out = os.path.join(ROOT, 'output', name + '.mp4')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', str(FPS),
                        '-start_number', str(s.frame_start), '-i', os.path.join(fdir, '%04d.png'),
                        '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                        '-movflags', '+faststart', out], check=True)
    print(f'[3d] {name}: {n} frames in {tr:.1f}s ({tr / n:.2f}s/frame) -> {out}', flush=True)
    return out
