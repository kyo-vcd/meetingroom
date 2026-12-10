"""
최수아 (궁합다방) — Blender 스크립트로 만드는 치비 캐릭터.
좌표는 게임(three.js) 기준으로 적는다: x 오른쪽, y 위, z 앞(캐릭터가 보는 쪽).
관절 구조와 치수는 packages/tea-meeting/src/scene/chibi.ts 와 같다.
  root → body → pelvis(y 0.22) → head(+0.54), arm0/arm1(±0.18, 0.24)
  body → leg0/leg1(±0.075, 0.22)
얼굴(눈, 눈썹, 입, 볼터치)은 게임이 그린다. 머리는 반지름 0.3, 비율 (1.06, 0.96, 1)의 타원체.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/sua'
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def V(x, y, z):
    """게임 좌표 → Blender 좌표 (Blender는 z가 위, -y가 앞)"""
    return Vector((x, -z, y))


# ---------- 재질 ----------
MATS = {}


def mat(name, color, rough=0.6, sheen=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c = tuple(int(color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    # sRGB → linear
    lin = tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Roughness'].default_value = rough
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    m.diffuse_color = (*lin, 1)
    MATS[name] = m
    return m


SKIN = mat('skin', '#ffe2d0', 0.55)
HAIR = mat('hair', '#7b4a33', 0.45)
CARD = mat('cardigan', '#f6b3c6', 0.9, sheen=0.6)
CARD_RIM = mat('cardigan_rib', '#ee9ab4', 0.9, sheen=0.4)
SHIRT = mat('shirt', '#fbf6f4', 0.7)
PANTS = mat('pants', '#f3ecf1', 0.7)
SHOE = mat('shoe', '#fbfbfb', 0.5)
SOLE = mat('sole', '#ead9e0', 0.6)
PINK = mat('ribbon', '#ff8db0', 0.5)
LANYARD = mat('lanyard', '#c6a6dc', 0.6)
BADGE = mat('badge', '#ffffff', 0.4)
CROSS = mat('badge_mark', '#ff5f86', 0.5)
BUTTON = mat('button', '#fff4f7', 0.3)


# ---------- 노드(관절) ----------
def empty(name, parent=None, pos=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    col.objects.link(e)
    e.parent = parent
    e.location = V(*pos)
    return e


def link(obj, parent, pos=(0, 0, 0)):
    col.objects.link(obj)
    obj.parent = parent
    obj.location = V(*pos)
    return obj


def smooth(obj, level=2):
    for p in obj.data.polygons:
        p.use_smooth = True
    if level:
        m = obj.modifiers.new('sub', 'SUBSURF')
        m.levels = level
        m.render_levels = level
    return obj


def lathe(name, parent, pos, rings, material, seg=20, cap_top=True, cap_bottom=True, level=1, keep=None):
    """
    rings: (y, rx, rz, dz) 위에서 아래로. 단면은 타원, dz는 앞뒤로 민 정도.
    keep(x, y, z) -> bool: False면 그 면을 지운다 (트임 등).
    """
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    loops = []
    for (y, rx, rz, dz) in rings:
        loop = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            x = rx * math.sin(a)
            z = rz * math.cos(a) + dz
            loop.append(bm.verts.new(V(x, y, z)))
        loops.append(loop)
    for k in range(len(loops) - 1):
        for i in range(seg):
            a, b = loops[k][i], loops[k][(i + 1) % seg]
            c, d = loops[k + 1][(i + 1) % seg], loops[k + 1][i]
            bm.faces.new((a, b, c, d))
    if cap_top:
        y, rx, rz, dz = rings[0]
        t = bm.verts.new(V(0, y + 0.004, dz))
        for i in range(seg):
            bm.faces.new((loops[0][(i + 1) % seg], loops[0][i], t))
    if cap_bottom:
        y, rx, rz, dz = rings[-1]
        t = bm.verts.new(V(0, y - 0.004, dz))
        for i in range(seg):
            bm.faces.new((loops[-1][i], loops[-1][(i + 1) % seg], t))
    if keep:
        dead = []
        for f in bm.faces:
            c = f.calc_center_median()
            if not keep(c.x, c.z, -c.y):
                dead.append(f)
        bmesh.ops.delete(bm, geom=dead, context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    link(o, parent, pos)
    return smooth(o, level)


def ball(name, parent, pos, r, material, seg=24, level=1, keep=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * r[0], v.co.y * r[2], v.co.z * r[1]))
    if keep:
        dead = [f for f in bm.faces if not keep(*(lambda c: (c.x, c.z, -c.y))(f.calc_center_median()))]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    link(o, parent, pos)
    return smooth(o, level)


def strand(name, parent, pts, radii, material, res=8, bevel_res=3, flat=1.0, center=(0, 0, 0)):
    """
    굵기가 점마다 다른 곡선 다발 (머리카락 뭉치, 끈, 리본 꼬리).
    flat < 1이면 center에서 바깥쪽 방향으로 납작하게 눌러 머리에 붙은 띠처럼 만든다.
    """
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = res
    cu.bevel_depth = 1.0
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, p, r in zip(sp.bezier_points, pts, radii):
        bp.co = V(*p)
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
        bp.radius = r
    o = bpy.data.objects.new(name + '_c', cu)
    col.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    if flat != 1.0:
        from mathutils.geometry import interpolate_bezier
        bps = o.evaluated_get(dg).data.splines[0].bezier_points
        line = []
        for a, b in zip(bps[:-1], bps[1:]):
            line += list(interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, 24))
        c0 = V(*center)
        for v in me.vertices:
            c = min(line, key=lambda q: (q - v.co).length_squared)
            n = (c - c0).normalized()
            off = v.co - c
            on = n * off.dot(n)
            v.co = c + on * flat + (off - on)
    bpy.data.objects.remove(o)
    mo = bpy.data.objects.new(name, me)
    mo.data.materials.append(material)
    link(mo, parent)
    for p in mo.data.polygons:
        p.use_smooth = True
    return mo


# ---------- 머리 타원체 위의 점 ----------
R = 0.3
RX, RY, RZ = R * 1.06, R * 0.96, R * 1.0


def ell(az, el, lift=0.0):
    """az: 0이 정면(+z), +면 오른쪽(+x). el: 0이 적도, +가 위. 표면에서 lift만큼 띄운 점"""
    p = Vector((RX * math.cos(el) * math.sin(az), RY * math.sin(el), RZ * math.cos(el) * math.cos(az)))
    n = Vector((p.x / RX ** 2, p.y / RY ** 2, p.z / RZ ** 2)).normalized()
    q = p + n * lift
    return (q.x, q.y, q.z)


# ---------- 뼈대 ----------
root = empty('root')
body = empty('body', root)
pelvis = empty('pelvis', body, (0, 0.22, 0))
head = empty('head', pelvis, (0, 0.54, 0))
arms = [empty(f'arm{i}', pelvis, (sx * 0.18, 0.24, 0)) for i, sx in enumerate((-1, 1))]
legs = [empty(f'leg{i}', body, (sx * 0.075, 0.22, 0)) for i, sx in enumerate((-1, 1))]
hand = empty('hand', arms[1], (0, -0.19, 0))

# ---------- 몸통 ----------
# 흰 속옷(셔츠)과 바지 윗부분
lathe('shirt', pelvis, (0, 0, 0), [
    (0.41, 0.055, 0.05, 0.0),
    (0.385, 0.11, 0.095, 0.0),
    (0.33, 0.16, 0.125, 0.0),
    (0.24, 0.165, 0.13, 0.005),
    (0.14, 0.162, 0.13, 0.01),
    (0.07, 0.158, 0.125, 0.008),
], SHIRT, cap_bottom=False)
lathe('hips', pelvis, (0, 0, 0), [
    (0.08, 0.155, 0.122, 0.006),
    (0.02, 0.16, 0.122, 0.0),
    (-0.04, 0.15, 0.115, 0.0),
    (-0.09, 0.09, 0.08, 0.0),
], PANTS, cap_top=False)


# 가디건: 앞이 트이고 아래로 살짝 퍼진다
def cardigan_keep(x, y, z):
    if z <= 0:
        return True
    w = 0.028 + 0.075 * max(0.0, (y - 0.02)) / 0.36
    return abs(x) > w


card = lathe('cardigan', pelvis, (0, 0, 0), [
    (0.405, 0.085, 0.075, -0.01),
    (0.38, 0.135, 0.11, 0.0),
    (0.33, 0.178, 0.142, 0.0),
    (0.24, 0.18, 0.146, 0.006),
    (0.14, 0.178, 0.146, 0.012),
    (0.05, 0.185, 0.15, 0.012),
    (-0.02, 0.196, 0.158, 0.01),
], CARD, seg=32, cap_top=False, cap_bottom=False, level=0, keep=cardigan_keep)
sol = card.modifiers.new('thick', 'SOLIDIFY')
sol.thickness = 0.018
sol.offset = 1
sol.use_rim = True
sol.material_offset_rim = 1
card.data.materials.append(CARD_RIM)
smooth(card, 1)

# 단추와 주머니
for y in (0.24, 0.16, 0.08):
    w = 0.028 + 0.075 * max(0.0, (y - 0.02)) / 0.36
    ball(f'button{y}', pelvis, (-(w + 0.022), y, 0.15 + (0.01 if y < 0.1 else 0)), (0.012, 0.012, 0.006), BUTTON, 12, 0)
for sx in (-1, 1):
    pk = lathe(f'pocket{sx}', pelvis, (sx * 0.115, 0.045, 0.158), [
        (0.04, 0.045, 0.006, 0),
        (0.0, 0.05, 0.008, 0),
        (-0.035, 0.045, 0.006, 0),
    ], CARD_RIM, seg=16, level=1)
    pk.rotation_euler = (0, 0, -sx * 0.55)

# 목걸이 끈과 사원증
for sx in (-1, 1):
    strand(f'lanyard{sx}', pelvis, [(sx * 0.07, 0.4, -0.01), (sx * 0.075, 0.34, 0.1), (sx * 0.03, 0.25, 0.14), (0, 0.215, 0.145)],
           [0.006, 0.006, 0.006, 0.006], LANYARD, bevel_res=2)
badge = lathe('badge', pelvis, (0, 0.165, 0.145), [
    (0.05, 0.034, 0.006, 0),
    (0.0, 0.038, 0.007, 0),
    (-0.05, 0.034, 0.006, 0),
], BADGE, seg=16, level=1)
ball('badge_clip', pelvis, (0, 0.215, 0.147), (0.012, 0.008, 0.006), LANYARD, 10, 0)
for (w, h) in ((0.026, 0.008), (0.008, 0.026)):
    ball(f'badge_mark{w}', pelvis, (0, 0.175, 0.153), (w, h, 0.003), CROSS, 8, 0)
ball('badge_line', pelvis, (0, 0.135, 0.153), (0.022, 0.004, 0.002), CROSS, 8, 0)

# ---------- 팔 ----------
for i, sx in enumerate((-1, 1)):
    a = arms[i]
    lathe(f'sleeve{i}', a, (0, 0, 0), [
        (0.045, 0.05, 0.05, 0),
        (0.0, 0.062, 0.06, 0),
        (-0.08, 0.066, 0.064, 0.003),
        (-0.135, 0.07, 0.068, 0.004),
        (-0.15, 0.064, 0.062, 0.004),
    ], CARD, seg=20)
    lathe(f'cuff{i}', a, (0, 0, 0), [
        (-0.135, 0.06, 0.058, 0.004),
        (-0.15, 0.064, 0.062, 0.004),
        (-0.168, 0.058, 0.056, 0.004),
    ], CARD_RIM, seg=20, level=1)
    ball(f'hand{i}', a, (0, -0.19, 0.004), (0.046, 0.054, 0.042), SKIN, 20, 1)
    ball(f'thumb{i}', a, (-sx * 0.028, -0.18, 0.026), (0.018, 0.024, 0.018), SKIN, 12, 1)

# ---------- 다리 ----------
for i, sx in enumerate((-1, 1)):
    l = legs[i]
    lathe(f'pantleg{i}', l, (0, 0, 0), [
        (0.03, 0.07, 0.07, 0),
        (-0.06, 0.068, 0.066, 0),
        (-0.13, 0.064, 0.062, 0.004),
        (-0.16, 0.066, 0.064, 0.006),
    ], PANTS, seg=20)
    # 운동화: 둥근 몸통, 밑창, 끈
    lathe(f'shoe{i}', l, (0, -0.19, 0.022), [
        (0.035, 0.035, 0.05, -0.01),
        (0.02, 0.058, 0.082, 0.0),
        (-0.01, 0.066, 0.096, 0.006),
        (-0.03, 0.066, 0.098, 0.008),
    ], SHOE, seg=24)
    lathe(f'sole{i}', l, (0, -0.19, 0.022), [
        (-0.028, 0.069, 0.101, 0.008),
        (-0.042, 0.07, 0.102, 0.008),
        (-0.05, 0.064, 0.096, 0.008),
    ], SOLE, seg=24, level=1)
    for k in range(3):
        ball(f'lace{i}{k}', l, (0, -0.19 + 0.028 - k * 0.006, 0.022 + 0.045 + k * 0.016), (0.026, 0.005, 0.007), SOLE, 8, 0)

# ---------- 머리 ----------
ball('skull', head, (0, 0, 0), (RX, RY, RZ), SKIN, 40, 1)
for sx in (-1, 1):
    ball(f'ear{sx}', head, (sx * RX * 0.98, -0.03, -0.01), (0.028, 0.048, 0.036), SKIN, 14, 1)


# ---------- 머리카락 ----------
def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def hairline(az):
    """머리 껍질의 아래 끝 (고도). 이마는 높게, 귀 위를 지나 뒤통수는 목덜미까지"""
    a = abs(az)
    front = 0.74                    # 이마 (앞머리 뭉치가 덮는다)
    temple = 0.2                    # 관자놀이 (옆머리가 덮는다)
    ear = 0.06                      # 귀 바로 위
    nape = -0.95
    if a < 0.95:
        return front
    if a < 1.3:
        return front + (temple - front) * smoothstep(0.95, 1.3, a)
    if a < 1.85:
        return temple + (ear - temple) * smoothstep(1.3, 1.6, a)
    return ear + (nape - ear) * smoothstep(1.8, 2.3, a)


def hair_lift(az, el):
    """두피에서 뜬 정도: 정수리와 옆이 볼록하게"""
    a = abs(az)
    base = 0.016
    crown = 0.024 * smoothstep(0.2, 1.1, el)
    side = 0.016 * smoothstep(0.9, 1.6, a) * (1 - smoothstep(1.1, 1.5, el))
    back = 0.012 * smoothstep(1.8, 2.8, a)
    return base + crown + side + back


def hair_shell():
    me = bpy.data.meshes.new('hair_shell')
    bm = bmesh.new()
    cols, rows = 72, 22
    grid = []
    for i in range(cols):
        az = -math.pi + 2 * math.pi * i / cols
        e0 = hairline(az)
        ring = []
        for j in range(rows):
            t = j / (rows - 1)
            el = e0 + (1.52 - e0) * (1 - (1 - t) ** 1.6)
            # 끝단은 살짝 안으로 말아 두께감을 준다
            lift = hair_lift(az, el) - (0.01 if j == 0 else 0.0)
            ring.append(bm.verts.new(V(*ell(az, el, lift))))
        grid.append(ring)
    top = bm.verts.new(V(*ell(0, math.pi / 2, hair_lift(0, 1.57))))
    for i in range(cols):
        a, b = grid[i], grid[(i + 1) % cols]
        for j in range(rows - 1):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        bm.faces.new((a[-1], b[-1], top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('hair_shell', me)
    o.data.materials.append(HAIR)
    link(o, head)
    sol = o.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness = 0.014
    sol.offset = -1
    return smooth(o, 1)


hair_shell()

HF = 0.38  # 머리카락 뭉치 납작함 (머리 쪽으로)


def lock(name, path, radii, flat=HF, parent=None, res=10):
    """path: (az, el, lift) 목록. 머리 표면을 따라가는 굵은 머리 뭉치"""
    pts = [ell(az, el, lift) for (az, el, lift) in path]
    return strand(name, parent or head, pts, radii, HAIR, res=res, flat=flat)


# 앞머리: 가르마(왼쪽 위)에서 굵은 뭉치 다섯이 이마를 비스듬히 덮는다. 끝은 눈썹 높이
BANGS = [
    # 가운데 큰 뭉치: 두 눈 사이까지 내려온다 (눈썹은 비켜 간다)
    ([(-0.22, 1.28, 0.03), (-0.12, 1.0, 0.046), (0.0, 0.68, 0.04), (0.05, 0.42, 0.024), (0.06, 0.27, 0.008)], [0.05, 0.075, 0.07, 0.045, 0.0]),
    # 오른쪽으로 쓸어 넘긴 뭉치: 눈썹 위에서 끝난다
    ([(-0.08, 1.32, 0.03), (0.22, 1.05, 0.046), (0.4, 0.8, 0.04), (0.52, 0.6, 0.024), (0.58, 0.5, 0.008)], [0.05, 0.072, 0.065, 0.04, 0.0]),
    ([(0.06, 1.32, 0.03), (0.5, 1.08, 0.046), (0.76, 0.82, 0.038), (0.9, 0.6, 0.022), (0.95, 0.46, 0.008)], [0.05, 0.07, 0.06, 0.036, 0.0]),
    # 가르마 왼쪽: 짧게, 이마가 조금 보이게
    ([(-0.36, 1.26, 0.03), (-0.48, 1.0, 0.044), (-0.52, 0.78, 0.036), (-0.48, 0.6, 0.02), (-0.42, 0.53, 0.008)], [0.045, 0.065, 0.058, 0.034, 0.0]),
    ([(-0.5, 1.2, 0.03), (-0.72, 0.96, 0.042), (-0.86, 0.7, 0.034), (-0.9, 0.5, 0.018), (-0.86, 0.4, 0.008)], [0.045, 0.062, 0.052, 0.03, 0.0]),
]
for k, (path, radii) in enumerate(BANGS):
    lock(f'bang{k}', path, radii)

# 옆머리: 귀 앞으로 가늘고 길게 내려와 턱선에서 안쪽으로 살짝 말린다
for sx in (-1, 1):
    lock(f'side{sx}a', [(sx * 1.05, 0.9, 0.028), (sx * 1.2, 0.45, 0.034), (sx * 1.26, 0.0, 0.03), (sx * 1.2, -0.38, 0.024), (sx * 1.02, -0.66, 0.012)],
         [0.04, 0.05, 0.045, 0.03, 0.0])
    lock(f'side{sx}b', [(sx * 1.25, 0.8, 0.028), (sx * 1.38, 0.35, 0.034), (sx * 1.42, -0.05, 0.03), (sx * 1.36, -0.36, 0.02)],
         [0.035, 0.045, 0.035, 0.0])

# 정수리에서 포니테일 뿌리로 모이는 결 (껍질 위에 살짝)
PONY_ROOT = (0.12, 0.2, -0.24)
for k, az in enumerate((-2.2, -1.3, 1.5, 2.3, 2.9)):
    path = [ell(az * 0.5, 1.3, 0.03), ell(az, 0.8, 0.036), (PONY_ROOT[0] * 0.85, PONY_ROOT[1] - 0.01, PONY_ROOT[2] + 0.02)]
    strand(f'crown{k}', head, path, [0.03, 0.045, 0.03], HAIR, flat=0.5)
for k in range(5):
    az = math.pi * (0.68 + 0.16 * k)
    path = [ell(az, -0.45, 0.028), ell(az + (math.pi - az) * 0.3, -0.05, 0.036), (PONY_ROOT[0] * 0.85, PONY_ROOT[1] - 0.04, PONY_ROOT[2] + 0.02)]
    strand(f'nape{k}', head, path, [0.035, 0.05, 0.03], HAIR, flat=0.5)

# 포니테일: 오른쪽 뒤 높이 묶어 어깨 아래까지 풍성하게 물결친다
pony = empty('pony', head, PONY_ROOT)
PONY = [
    # (옆으로 벌어짐, 앞뒤, 물결 크기, 굵기 배율, 길이 배율)
    (0.0, 0.0, 0.03, 1.0, 1.0),
    (0.045, 0.035, 0.035, 0.85, 0.94),
    (-0.045, 0.02, -0.03, 0.85, 0.97),
    (0.02, -0.045, 0.025, 0.8, 1.06),
    (0.07, -0.005, -0.03, 0.7, 0.86),
    (-0.03, -0.06, 0.035, 0.72, 1.0),
    (0.03, 0.06, -0.02, 0.65, 0.9),
]
for k, (dx, dz, sway, r, ln) in enumerate(PONY):
    # 묶은 곳에서 뒤로 솟았다가 등 뒤로 떨어지며 끝이 바깥으로 살짝 말린다
    pts = [(dx * 0.2, 0.0, dz * 0.2),
           (0.03 + dx * 0.5, 0.03, -0.1 + dz * 0.6),
           (0.07 + dx + sway, -0.1 * ln, -0.17 + dz),
           (0.08 + dx - sway, -0.27 * ln, -0.16 + dz),
           (0.09 + dx + sway, -0.44 * ln, -0.12 + dz),
           (0.13 + dx, -0.58 * ln, -0.08 + dz),
           (0.18 + dx, -0.62 * ln, -0.05 + dz)]
    strand(f'pony{k}', pony, pts, [0.045 * r, 0.075 * r, 0.085 * r, 0.08 * r, 0.065 * r, 0.035 * r, 0.0], HAIR, res=12,
           flat=0.6, center=(0.0, -0.3, 0.1))
ball('pony_tie', pony, (0.0, 0.0, 0.0), (0.055, 0.05, 0.05), PINK, 16, 1)

# 리본: 포니테일 뿌리 위에 크게, 꼬리는 포니테일을 따라 길게
bow = empty('bow', pony, (-0.01, 0.065, 0.02))
bow.scale = (0.85, 0.85, 0.85)
bow.rotation_euler = (math.radians(-25), 0, math.radians(-15))
for sx in (-1, 1):
    pts = [(0, 0, 0), (sx * 0.07, 0.085, 0.0), (sx * 0.17, 0.08, 0.0), (sx * 0.17, -0.025, 0.0), (sx * 0.055, -0.018, 0)]
    strand(f'bow_loop{sx}', bow, pts, [0.028, 0.045, 0.05, 0.045, 0.028], PINK, res=12, flat=0.55, center=(0, 0, 0.3))
    pts = [(0, -0.01, 0.0), (sx * 0.05 + 0.04, -0.11, -0.03), (sx * 0.06 + 0.07, -0.22, -0.04)]
    strand(f'bow_tail{sx}', bow, pts, [0.026, 0.024, 0.016], PINK, flat=0.55, center=(0, 0, 0.3))
ball('bow_knot', bow, (0, 0, 0), (0.042, 0.038, 0.034), PINK, 16, 1)

# ---------- 저장 ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'sua.blend'))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'sua.glb'),
    export_format='GLB',
    export_apply=True,
    export_yup=True,
    export_extras=True,
)
print('exported', os.path.join(OUT, 'sua.glb'))
