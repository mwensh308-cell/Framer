"""Stylized map fly-over: a flat map plane from any image, camera flies from a wide shot to a
close-up of a dropped pin with a pulse ring. 5 s @ 30 fps, 1080x1920.

blender -b -P 3d/map_flyover.py -- input/map.png --pin 0.62 0.40
blender -b -P 3d/map_flyover.py -- input/map.jpg --pin 0.3 0.7 --raw        # keep the image's own colours

--pin U V: pin position as fractions of the image, U from the LEFT edge, V from the TOP edge.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import _common as c  # noqa: E402


def add(p):
    p.add_argument('image', help='map image (png/jpg)')
    p.add_argument('--pin', type=float, nargs=2, default=(0.5, 0.5), metavar=('U', 'V'))
    p.add_argument('--raw', action='store_true', help='no navy tint, use the image colours as-is')
    p.add_argument('--pin-color', default=c.RED)
    p.add_argument('--seconds', type=float, default=5.0)
    p.add_argument('--name', default='map_flyover')


a = c.args(add)
s = c.new_scene(a.seconds, a.samples or 8, a.scale)
s.eevee.use_bloom = True
s.eevee.bloom_intensity = 0.04
c.world_color(s, '#060A16', 1.0)
N = s.frame_end

# --- map plane ---------------------------------------------------------------
img = bpy.data.images.load(os.path.abspath(a.image))
iw, ih = img.size
LONG = 10.0
PW, PH = LONG * iw / max(iw, ih), LONG * ih / max(iw, ih)
bpy.ops.mesh.primitive_plane_add(size=1)
plane = bpy.context.object
plane.scale = (PW, PH, 1)

m = bpy.data.materials.new('Map')
m.use_nodes = True
t = m.node_tree
bsdf = t.nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.85
tex = t.nodes.new('ShaderNodeTexImage')
tex.image = img
tex.interpolation = 'Cubic'
L = t.links.new
col = tex.outputs['Color']
if not a.raw:
    # stylize: luminance -> navy/steel ramp, keep a little of the original hue
    bw = t.nodes.new('ShaderNodeRGBToBW')
    ramp = t.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = c.hex_rgba('#0A1330')
    ramp.color_ramp.elements[1].color = c.hex_rgba('#8FA3D6')
    mixh = t.nodes.new('ShaderNodeMix')
    mixh.data_type = 'RGBA'
    mixh.blend_type = 'COLOR'
    mixh.inputs['Factor'].default_value = 0.35
    L(col, bw.inputs['Color']); L(bw.outputs[0], ramp.inputs['Fac'])
    L(ramp.outputs['Color'], mixh.inputs['A']); L(col, mixh.inputs['B'])
    col = mixh.outputs['Result']
# fade the map into the dark world near its edges (no hard border)
tc = t.nodes.new('ShaderNodeTexCoord')
sep = t.nodes.new('ShaderNodeSeparateXYZ')
L(tc.outputs['UV'], sep.inputs[0])


def m_op(op, x, y=None, v=None):
    n = t.nodes.new('ShaderNodeMath')
    n.operation = op
    for i, src in enumerate((x, y)):
        if src is None:
            continue
        if isinstance(src, (int, float)):
            n.inputs[i].default_value = src
        else:
            L(src, n.inputs[i])
    return n.outputs[0]


edge = m_op('MINIMUM', m_op('MINIMUM', sep.outputs['X'], m_op('SUBTRACT', 1.0, sep.outputs['X'])),
            m_op('MINIMUM', sep.outputs['Y'], m_op('SUBTRACT', 1.0, sep.outputs['Y'])))
fade = t.nodes.new('ShaderNodeMapRange')
fade.inputs['From Max'].default_value = 0.08
L(edge, fade.inputs['Value'])
mixe = t.nodes.new('ShaderNodeMix')
mixe.data_type = 'RGBA'
mixe.inputs['A'].default_value = c.hex_rgba('#060A16')
L(fade.outputs[0], mixe.inputs['Factor']); L(col, mixe.inputs['B'])
L(mixe.outputs['Result'], bsdf.inputs['Base Color'])
plane.data.materials.append(m)

# --- pin -------------------------------------------------------------------------
px, py = (a.pin[0] - 0.5) * PW, (0.5 - a.pin[1]) * PH
PIN_H = 0.42
pin = c.empty('Pin', (px, py, 0))
red = c.material('PinRed', a.pin_color, rough=0.3, emission=a.pin_color, strength=0.6)
white = c.material('PinWhite', '#FFFFFF', rough=0.4)
bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=PIN_H * 0.30, depth=PIN_H * 0.62,
                                location=(0, 0, PIN_H * 0.31), rotation=(math.pi, 0, 0))
cone = bpy.context.object
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=PIN_H * 0.30, location=(0, 0, PIN_H * 0.66))
head = bpy.context.object
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=PIN_H * 0.12,
                                     location=(0, -PIN_H * 0.22, PIN_H * 0.70))
dot = bpy.context.object
for o, mat in ((cone, red), (head, red), (dot, white)):
    o.data.materials.append(mat)
    for poly in o.data.polygons:
        poly.use_smooth = True
    o.parent = pin
# pulse ring on the map under the pin
bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.035, location=(px, py, 0.01))
ring = bpy.context.object
for poly in ring.data.polygons:
    poly.use_smooth = True
rm = c.material('Ring', c.ACCENT, emission=c.ACCENT, strength=2.0)
rm.blend_method = 'BLEND'
rm.shadow_method = 'NONE'
ring.data.materials.append(rm)
alpha = rm.node_tree.nodes['Principled BSDF'].inputs['Alpha']

# timing (frames): fly 1..f_close, pin drops f_drop..f_land, ring pulses twice after landing
f_close = int(N * 0.80)
f_drop, f_land = int(N * 0.62), int(N * 0.62) + 10
c.key(pin, 'scale', {1: (0, 0, 0), f_drop - 1: (0, 0, 0), f_drop: (1, 1, 1)}, 'CONSTANT')
c.key(pin, 'location', {f_drop: (px, py, 2.2), f_land: (px, py, 0)})
for fc in pin.animation_data.action.fcurves:
    if fc.data_path == 'location':
        for k in fc.keyframe_points:
            k.interpolation, k.easing = 'BOUNCE', 'EASE_OUT'
ring.scale = (0, 0, 0)
ring.keyframe_insert('scale', frame=1)
ring.keyframe_insert('scale', frame=f_land - 1)     # hidden until the pin lands
for start in (f_land, f_land + 20):
    if start + 18 > N + 10:
        break
    ring.scale = (0.12, 0.12, 0.12); ring.keyframe_insert('scale', frame=start)
    ring.scale = (0.75, 0.75, 0.75); ring.keyframe_insert('scale', frame=start + 18)
    alpha.default_value = 1.0; alpha.keyframe_insert('default_value', frame=start)
    alpha.default_value = 0.0; alpha.keyframe_insert('default_value', frame=start + 18)
alpha.default_value = 0.0
alpha.keyframe_insert('default_value', frame=1)
alpha.keyframe_insert('default_value', frame=f_land - 1)

# --- light -----------------------------------------------------------------------
sun = bpy.data.lights.new('Sun', 'SUN')
sun.energy, sun.angle = 3.2, math.radians(8)
so = c.link(bpy.data.objects.new('Sun', sun))
so.rotation_euler = (math.radians(38), math.radians(-18), math.radians(30))

# --- camera: wide (whole map) -> close-up on the pin --------------------------
cam = c.camera(lens=35)
fov_h = 36 / 35                                       # visible height / distance (vertical sensor fit)
fov_w = fov_h * c.W / c.H
z_wide = max(PW / fov_w, PH / fov_h) * 1.02           # whole map in frame
aim = c.empty('Aim', (0, 0, 0))
c.track_to(cam, aim)
cam.data.dof.use_dof = True
cam.data.dof.focus_object = pin
cam.data.dof.aperture_fstop = 2.0
c.key(cam, 'location', {1: (0, -z_wide * 0.55, z_wide * 0.80), f_close: (px - 0.3, py - 2.3, 1.45),
                        N: (px - 0.15, py - 2.05, 1.25)})
# aim a bit above the pin base so the pin sits in the upper-middle of the safe zone at the end
c.key(aim, 'location', {1: (0, 0, 0), f_close: (px, py, 0.32), N: (px, py, 0.30)})

c.render(s, a.name, a.format, a.frames)
