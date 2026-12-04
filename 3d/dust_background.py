"""Dark moody background: floating dust (depth-of-field bokeh), a soft light beam and a slowly
breathing vignette. Seamless 10 s loop (frame 301 == frame 1), no text. 1080x1920 @ 30 fps.

blender -b -P 3d/dust_background.py --
blender -b -P 3d/dust_background.py -- --count 800 --seed 7 --tint "#FFE2B0"
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import _common as c  # noqa: E402


def add(p):
    p.add_argument('--count', type=int, default=220, help='number of dust motes')
    p.add_argument('--seed', type=int, default=3)
    p.add_argument('--tint', default='#FFE6B8', help='dust color')
    p.add_argument('--seconds', type=float, default=10.0)
    p.add_argument('--name', default='dust_background')


a = c.args(add)
s = c.new_scene(a.seconds, a.samples or 8, a.scale)
s.eevee.use_bloom = True
s.eevee.bloom_threshold, s.eevee.bloom_intensity, s.eevee.bloom_radius = 0.8, 0.04, 6.0
s.eevee.bokeh_max_size = 60
c.world_color(s, '#020308')
LOOP = s.frame_end            # frames in one loop; motion uses t = (frame-1)/LOOP so frame LOOP+1 == frame 1


def nodes(tree, kind, loc=None, **props):
    n = tree.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    if loc:
        n.location = loc
    return n


def loop_key(sock_or_obj, path, a_val, b_val):
    """a -> b -> a across the loop with flat ends, so the cycle is seamless."""
    for f, v in ((1, a_val), (LOOP // 2 + 1, b_val), (LOOP + 1, a_val)):
        setattr(sock_or_obj, path, v)
        sock_or_obj.keyframe_insert(path, frame=f)


# --- camera ------------------------------------------------------------------
cam = c.camera(lens=35)
cam.location, cam.rotation_euler = (0, 0, 0), (math.radians(90), 0, 0)
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = 2.2
cam.data.dof.aperture_fstop = 1.4

# --- backdrop: deep navy with a lighter heart, upper-left -------------------
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 26, 0), rotation=(math.radians(90), 0, 0))
bd = bpy.context.object
bd.scale = (22, 34, 1)
m = bpy.data.materials.new('Backdrop')
m.use_nodes = True
t = m.node_tree
t.nodes.remove(t.nodes['Principled BSDF'])
tc = nodes(t, 'ShaderNodeTexCoord')
mp = nodes(t, 'ShaderNodeMapping')
mp.inputs['Location'].default_value = (-0.38, -0.65, 0)      # glow centre a bit above and left of middle
mp.inputs['Scale'].default_value = (1.7, 1.1, 1)
gr = nodes(t, 'ShaderNodeTexGradient', gradient_type='SPHERICAL')
ramp = nodes(t, 'ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = c.hex_rgba('#03050B')
ramp.color_ramp.elements[1].color = c.hex_rgba('#1B2747')
ramp.color_ramp.elements[1].position = 0.85
em = nodes(t, 'ShaderNodeEmission')
em.inputs['Strength'].default_value = 2.2
out = t.nodes['Material Output']
t.links.new(tc.outputs['UV'], mp.inputs['Vector'])
t.links.new(mp.outputs['Vector'], gr.inputs['Vector'])
t.links.new(gr.outputs['Fac'], ramp.inputs['Fac'])
t.links.new(ramp.outputs['Color'], em.inputs['Color'])
t.links.new(em.outputs[0], out.inputs['Surface'])
bd.data.materials.append(m)

# --- light beam: a soft diagonal shaft (alpha-blended emissive card) --------
bpy.ops.mesh.primitive_plane_add(size=1, location=(-1.2, 12, 3.5), rotation=(math.radians(90), math.radians(-28), 0))
beam = bpy.context.object
beam.scale = (3.2, 30, 1)
m = bpy.data.materials.new('Beam')
m.use_nodes = True
m.blend_method = 'BLEND'
m.shadow_method = 'NONE'
t = m.node_tree
t.nodes.remove(t.nodes['Principled BSDF'])
tc = nodes(t, 'ShaderNodeTexCoord')
sep = nodes(t, 'ShaderNodeSeparateXYZ')
u2 = nodes(t, 'ShaderNodeMath', operation='MULTIPLY_ADD')    # 2u - 1
u2.inputs[1].default_value, u2.inputs[2].default_value = 2.0, -1.0
ab = nodes(t, 'ShaderNodeMath', operation='ABSOLUTE')
inv = nodes(t, 'ShaderNodeMath', operation='SUBTRACT')
inv.inputs[0].default_value = 1.0
pw = nodes(t, 'ShaderNodeMath', operation='POWER')
pw.inputs[1].default_value = 2.5
vf = nodes(t, 'ShaderNodeMath', operation='MULTIPLY')        # fade along the length (v)
mx = nodes(t, 'ShaderNodeMath', operation='MULTIPLY')        # overall beam strength (animated)
mx.inputs[1].default_value = 0.09
bem = nodes(t, 'ShaderNodeEmission')
bem.inputs['Color'].default_value = c.hex_rgba('#C9D6FF')
bem.inputs['Strength'].default_value = 2.2
tr = nodes(t, 'ShaderNodeBsdfTransparent')
mix = nodes(t, 'ShaderNodeMixShader')
add_ = nodes(t, 'ShaderNodeAddShader')
L = t.links.new
L(tc.outputs['UV'], sep.inputs[0])
L(sep.outputs['X'], u2.inputs[0]); L(u2.outputs[0], ab.inputs[0]); L(ab.outputs[0], inv.inputs[1])
L(inv.outputs[0], pw.inputs[0]); L(pw.outputs[0], vf.inputs[0]); L(sep.outputs['Y'], vf.inputs[1])
L(vf.outputs[0], mx.inputs[0])
L(mx.outputs[0], bem.inputs['Strength'])
L(tr.outputs[0], add_.inputs[0]); L(bem.outputs[0], add_.inputs[1])
L(add_.outputs[0], t.nodes['Material Output'].inputs['Surface'])
beam.data.materials.append(m)
loop_key(mx.inputs[1], 'default_value', 0.14, 0.26)

# --- dust: points in the camera frustum, animated by geometry nodes ---------
rnd = random.Random(a.seed)
verts = []
for _ in range(a.count):
    y = 1.2 + (rnd.random() ** 0.8) * 13.0                    # depth in front of camera
    verts.append(((rnd.random() * 2 - 1) * (0.32 * y + 0.4), y, (rnd.random() * 2 - 1) * (0.55 * y + 0.4)))
me = bpy.data.meshes.new('DustPts')
me.from_pydata(verts, [], [])
dust = c.link(bpy.data.objects.new('Dust', me))

dm = bpy.data.materials.new('Dust')
dm.use_nodes = True
t = dm.node_tree
t.nodes.remove(t.nodes['Principled BSDF'])
at = nodes(t, 'ShaderNodeAttribute', attribute_type='INSTANCER', attribute_name='glow')
dem = nodes(t, 'ShaderNodeEmission')
dem.inputs['Color'].default_value = c.hex_rgba(a.tint)
t.links.new(at.outputs['Fac'], dem.inputs['Strength'])
t.links.new(dem.outputs[0], t.nodes['Material Output'].inputs['Surface'])

g = bpy.data.node_groups.new('DustMotion', 'GeometryNodeTree')
g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
gi = nodes(g, 'NodeGroupInput')
go = nodes(g, 'NodeGroupOutput')
st = nodes(g, 'GeometryNodeInputSceneTime')
tt = nodes(g, 'ShaderNodeMath', operation='MULTIPLY_ADD')    # t = (frame-1)/LOOP  -> 0..1 per loop
tt.inputs[1].default_value, tt.inputs[2].default_value = 1.0 / LOOP, -1.0 / LOOP
g.links.new(st.outputs['Frame'], tt.inputs[0])


def rand(lo, hi, seed):
    r = nodes(g, 'FunctionNodeRandomValue', data_type='FLOAT')
    r.inputs[2].default_value, r.inputs[3].default_value = lo, hi      # float Min / Max
    r.inputs['Seed'].default_value = seed
    return r.outputs[1]


def osc(amp_lo, amp_hi, seed, cycles=1):
    """amp * sin(2*pi*(cycles*t + phase)): returns to its start value every loop."""
    ph = rand(0, 1, seed)
    m1 = nodes(g, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    m1.inputs[1].default_value = float(cycles)
    g.links.new(tt.outputs[0], m1.inputs[0]); g.links.new(ph, m1.inputs[2])
    m2 = nodes(g, 'ShaderNodeMath', operation='MULTIPLY')
    m2.inputs[1].default_value = 2 * math.pi
    g.links.new(m1.outputs[0], m2.inputs[0])
    sn = nodes(g, 'ShaderNodeMath', operation='SINE')
    g.links.new(m2.outputs[0], sn.inputs[0])
    m3 = nodes(g, 'ShaderNodeMath', operation='MULTIPLY')
    g.links.new(sn.outputs[0], m3.inputs[0]); g.links.new(rand(amp_lo, amp_hi, seed + 100), m3.inputs[1])
    return m3.outputs[0]


cx = nodes(g, 'ShaderNodeCombineXYZ')
g.links.new(osc(0.15, 0.45, 1), cx.inputs['X'])
g.links.new(osc(0.10, 0.35, 2), cx.inputs['Y'])
g.links.new(osc(0.25, 0.70, 3), cx.inputs['Z'])                  # floats more up/down than sideways
sp = nodes(g, 'GeometryNodeSetPosition')
g.links.new(gi.outputs[0], sp.inputs['Geometry'])
g.links.new(cx.outputs[0], sp.inputs['Offset'])

# brightness: base random level x slow twinkle (2 cycles per loop, still seamless)
tw = osc(0.35, 0.6, 4, cycles=2)
tw1 = nodes(g, 'ShaderNodeMath', operation='ADD')
tw1.inputs[1].default_value = 1.0
g.links.new(tw, tw1.inputs[0])
gl = nodes(g, 'ShaderNodeMath', operation='MULTIPLY')
g.links.new(tw1.outputs[0], gl.inputs[0]); g.links.new(rand(0.25, 2.2, 5), gl.inputs[1])
sa = nodes(g, 'GeometryNodeStoreNamedAttribute', data_type='FLOAT', domain='POINT')
sa.inputs['Name'].default_value = 'glow'
g.links.new(sp.outputs[0], sa.inputs['Geometry'])
g.links.new(gl.outputs[0], sa.inputs['Value'])

ico = nodes(g, 'GeometryNodeMeshIcoSphere')
ico.inputs['Radius'].default_value = 1.0
ico.inputs['Subdivisions'].default_value = 2
sm = nodes(g, 'GeometryNodeSetMaterial')
sm.inputs['Material'].default_value = dm
g.links.new(ico.outputs['Mesh'], sm.inputs['Geometry'])
ip = nodes(g, 'GeometryNodeInstanceOnPoints')
g.links.new(sa.outputs[0], ip.inputs['Points'])
g.links.new(sm.outputs[0], ip.inputs['Instance'])
size = rand(0.008, 0.03, 6)
g.links.new(size, ip.inputs['Scale'])
g.links.new(ip.outputs[0], go.inputs[0])
mod = dust.modifiers.new('DustMotion', 'NODES')
mod.node_group = g

# --- compositor: breathing vignette -----------------------------------------
s.use_nodes = True
ct = s.node_tree
for n in list(ct.nodes):
    if n.bl_idname not in ('CompositorNodeRLayers', 'CompositorNodeComposite'):
        ct.nodes.remove(n)
rl, comp = ct.nodes['Render Layers'], ct.nodes['Composite']
el = nodes(ct, 'CompositorNodeEllipseMask', x=0.5, y=0.52)
bl = nodes(ct, 'CompositorNodeBlur', filter_type='FAST_GAUSS', use_relative=True, factor_x=35, factor_y=35)
mr = nodes(ct, 'CompositorNodeMapRange', use_clamp=True)
mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 0.12, 1.0
mul = nodes(ct, 'CompositorNodeMixRGB', blend_type='MULTIPLY')
ct.links.new(el.outputs['Mask'], bl.inputs['Image'])
ct.links.new(bl.outputs['Image'], mr.inputs['Value'])
ct.links.new(rl.outputs['Image'], mul.inputs[1])
ct.links.new(mr.outputs['Value'], mul.inputs[2])
ct.links.new(mul.outputs['Image'], comp.inputs['Image'])
loop_key(el, 'width', 0.78, 0.62)
loop_key(el, 'height', 0.62, 0.50)

s.frame_end = LOOP
c.render(s, a.name, a.format, a.frames)
