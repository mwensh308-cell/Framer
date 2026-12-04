"""3D extruded Arabic title, slow camera dolly, soft studio lights. 4 s @ 30 fps, 1080x1920.

blender -b -P 3d/title_3d.py -- "حكاية لأتين"
blender -b -P 3d/title_3d.py -- "سطر أول|سطر تاني" --alpha --format png
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import _common as c  # noqa: E402


def add(p):
    p.add_argument('text', help='Arabic title; use | for a line break')
    p.add_argument('--font', default=os.path.join(c.HERE, 'fonts', 'Cairo-Black-merged.ttf'))
    p.add_argument('--color', default=c.ACCENT, help='text color (hex)')
    p.add_argument('--alpha', action='store_true', help='transparent background (use with --format png)')
    p.add_argument('--seconds', type=float, default=4.0)
    p.add_argument('--name', default='title_3d', help='output name in ./output')


a = c.args(add)
s = c.new_scene(a.seconds, a.samples or 8, a.scale, transparent=a.alpha)
s.eevee.use_bloom = True
s.eevee.bloom_intensity = 0.02
c.world_color(s, '#05070D', 1.0)

# --- text ---------------------------------------------------------------
cu = bpy.data.curves.new('Title', 'FONT')
cu.body = c.shape_ar(a.text)
cu.font = bpy.data.fonts.load(os.path.abspath(a.font))
cu.align_x, cu.align_y = 'CENTER', 'CENTER'
cu.space_line = 1.05
cu.space_character = 0.96          # joined letters overlap a hair, hiding the bevel seam at each join
cu.space_word = 1.8
cu.extrude = 0.11
cu.bevel_depth = 0.018
cu.bevel_resolution = 4
cu.resolution_u = 24
txt = c.link(bpy.data.objects.new('Title', cu))
txt.rotation_euler = (math.radians(90), 0, 0)          # stand up, facing the camera (-Y)
txt.data.materials.append(c.material('TitleMat', a.color, metallic=0.55, rough=0.28))
bpy.context.view_layer.update()

# Fit inside the safe zone: 900 px wide (90 px margins) and 1290 px tall (250 top / 380 bottom).
# At the closest camera position the visible frame is VIS_W units wide; text gets <= 80 % of it.
VIS_W = 6.0
VIS_H = VIS_W * c.H / c.W
w, h = txt.dimensions.x, txt.dimensions.y
k = min(0.70 * VIS_W / w, 0.55 * VIS_H / h)
txt.scale = (k, k, k)
# safe-zone centre is (250+1540)/2 = 895 px, i.e. 65 px above frame centre: aim the camera below the text
aim_z = -(c.H / 2 - 895) / c.H * VIS_H

# --- studio: backdrop + three soft area lights ---------------------------
if not a.alpha:
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 4.0, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(c.material('Backdrop', '#141C33', rough=0.9))
c.area_light('Key', (-4.5, -6, 4.5), (math.radians(55), 0, math.radians(-35)), 10, 1700)
c.area_light('Fill', (5, -5, 0.5), (math.radians(85), 0, math.radians(45)), 6, 450, (0.75, 0.85, 1.0))
c.area_light('Rim', (0, 1.6, 5.5), (math.radians(-25), 0, 0), 2, 700, (1.0, 0.85, 0.6))
# soft glow on the backdrop behind the title
c.area_light('Glow', (0, 0.8, 0), (math.radians(90), 0, 0), 3, 250, (0.55, 0.65, 1.0))

# --- camera: slow dolly in with a gentle arc ----------------------------
cam = c.camera(lens=50)
d_end = (VIS_W * c.H / c.W) / 2 / math.tan(math.atan(18 / 50))   # distance where the frame is VIS_W wide
target = c.empty('Aim', (0, 0, aim_z))
c.track_to(cam, target)
cam.data.dof.use_dof = True
cam.data.dof.focus_object = txt
cam.data.dof.aperture_fstop = 4.0
n = s.frame_end
c.key(cam, 'location', {1: (-1.6, -d_end * 1.30, aim_z + 1.1), n: (0.35, -d_end, aim_z + 0.15)})
for fc in cam.animation_data.action.fcurves:              # ease-out only: starts moving, settles slowly
    kp = fc.keyframe_points
    kp[0].handle_right_type = kp[1].handle_left_type = 'FREE'
    kp[0].handle_right = (n * 0.25, kp[0].co[1] + (kp[1].co[1] - kp[0].co[1]) * 0.45)
    kp[1].handle_left = (n * 0.6, kp[1].co[1])

c.render(s, a.name, a.format, a.frames)
