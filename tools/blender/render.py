import bpy, math, sys, os
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
blend, out = args[0], args[1]
views = [float(a) for a in (args[2].split(',') if len(args) > 2 else ['0', '35', '90', '180'])]
bpy.ops.wm.open_mainfile(filepath=blend)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 48
s.cycles.use_denoising = True
s.render.resolution_x = 420
s.render.resolution_y = 560
s.render.film_transparent = False
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.93, 0.86, 0.78, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
def light(name, kind, loc, energy, color, size=1):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color
    if kind == 'AREA': l.size = size
    o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = loc
    d = Vector((0, 0, 0.5)) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
light('key', 'AREA', (-1.5, -2.5, 2.5), 180, (1, 0.95, 0.88), 2)
light('fill', 'AREA', (2.2, -1.5, 1.2), 60, (0.9, 0.92, 1), 2)
light('rim', 'AREA', (0.5, 2.5, 2.0), 90, (1, 0.9, 0.95), 1.5)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
cam.data.lens = 85
root = bpy.data.objects['root']
s.view_settings.view_transform = 'Standard'
# ---- 미리보기용 얼굴: 게임이 그리는 것과 같은 모양 (GLB에는 들어가지 않는다) ----
import math
head = bpy.data.objects['head']
R = 0.3; A, B, C = R * 1.06, R * 0.96, R
def G(x, y, z): return Vector((x, -z, y))
def on_face(u, v, lift):
    z = C * math.sqrt(max(0, 1 - (u / A) ** 2 - (v / B) ** 2))
    n = Vector((u / A ** 2, v / B ** 2, z / C ** 2)).normalized()
    p = Vector((u, v, z)) + n * lift
    return G(*p), G(*n)
def pmat(name, hexc, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c = [int(hexc[i:i+2], 16) / 255 for i in (1, 3, 5)]
    c = [((v + 0.055) / 1.055) ** 2.4 for v in c]
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 0.3
    b.inputs['Alpha'].default_value = alpha
    return m
INKM = pmat('ink', '#2b1f24'); WHT = pmat('white', '#ffffff'); BL = pmat('blush', '#ff9fb0', 0.55)
def blob(name, u, v, lift, r, m):
    p, n = on_face(u, v, lift)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1)
    o = bpy.context.active_object; o.name = name
    o.scale = (r[0], r[2], r[1])
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    o.location = p; o.parent = head; o.data.materials.append(m)
    for f in o.data.polygons: f.use_smooth = True
def line(name, pts, r, m):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 3; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for bp, (u, v) in zip(sp.bezier_points, pts):
        bp.co = on_face(u, v, 0.006)[0]; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    o = bpy.data.objects.new(name, cu); s.collection.objects.link(o); o.parent = head; o.data.materials.append(m)
for side in (-1, 1):
    blob(f'eye{side}', side * 0.105, -0.01, 0.004, (0.041, 0.0575, 0.0225), INKM)
    blob(f'glint{side}', side * 0.105 + 0.014, 0.012, 0.024, (0.016, 0.016, 0.016), WHT)
    blob(f'glint2{side}', side * 0.105 - 0.012, -0.035, 0.02, (0.008, 0.008, 0.008), WHT)
    blob(f'blush{side}', side * 0.17, -0.085, 0.004, (0.05, 0.03, 0.006), BL)
    line(f'brow{side}', [(side * 0.08, 0.085), (side * 0.11, 0.094), (side * 0.14, 0.088)], 0.009, INKM)
line('mouth', [(-0.03, -0.092), (0, -0.112), (0.03, -0.092)], 0.008, INKM)

os.makedirs(out, exist_ok=True)
for v in views:
    a = math.radians(v)
    # 캐릭터를 돌리는 대신 카메라를 돈다. 앞은 -y
    d = 4.6
    cam.location = (d * math.sin(a), -d * math.cos(a), 0.75)
    tgt = Vector((0, 0, 0.52))
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    s.render.filepath = os.path.join(out, f'v{int(v):03d}.png')
    bpy.ops.render.render(write_still=True)
print('rendered')
