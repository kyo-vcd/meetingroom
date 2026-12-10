"""
수아 2D 그림(정면 차렷)을 게임용 조각으로 자른다.
  python3 tools/sprites/cut_sua.py docs/review/sua-2d.png packages/tea-meeting/src/assets/characters/sua2d
- 흰 배경을 가장자리부터 채워 지운다 (외곽선 안쪽의 흰 옷은 남는다)
- 머리(포니테일 포함), 몸통, 팔 둘, 다리 둘로 자르고 관절 위치(px)를 parts.json에 적는다
- 눈 감은 모양과 입 다문 모양을 덧그림으로 만든다
"""
import json, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
a = np.array(im).astype(int)
H, W, _ = a.shape

# ---------- 배경 지우기 ----------
white = (a.min(axis=2) > 232) & ((a.max(axis=2) - a.min(axis=2)) < 18)
bg = np.zeros((H, W), bool)
q = deque()
for x in range(W):
    for y in (0, H - 1):
        if white[y, x]:
            bg[y, x] = True; q.append((y, x))
for y in range(H):
    for x in (0, W - 1):
        if white[y, x] and not bg[y, x]:
            bg[y, x] = True; q.append((y, x))
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < H and 0 <= nx < W and white[ny, nx] and not bg[ny, nx]:
            bg[ny, nx] = True; q.append((ny, nx))
alpha = np.where(bg, 0, 255).astype(np.uint8)
# 가장자리 한 겹은 반투명으로 (계단 줄이기)
edge = np.zeros_like(bg)
edge[1:-1, 1:-1] = (~bg[1:-1, 1:-1]) & (bg[:-2, 1:-1] | bg[2:, 1:-1] | bg[1:-1, :-2] | bg[1:-1, 2:])
alpha[edge] = 150
rgba = np.dstack([a.astype(np.uint8), alpha])


def poly_mask(pts):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return np.array(m) > 0


yy, xx = np.mgrid[0:H, 0:W]
solid = alpha > 0

# ---------- 조각 나누기 ----------
ARM0 = [(482, 650), (440, 655), (400, 700), (378, 780), (365, 850), (338, 895), (336, 985), (432, 985), (452, 905), (458, 840), (462, 780), (472, 700)]
ARM1 = [(722, 650), (765, 660), (800, 710), (825, 790), (840, 860), (864, 900), (864, 985), (768, 985), (752, 905), (745, 840), (740, 780), (732, 700)]
arm0 = poly_mask(ARM0) & solid
arm1 = poly_mask(ARM1) & solid
pony = (xx < 445) & (yy < 735) & ~arm0
head = solid & ((yy < 614) | pony) & ~arm0 & ~arm1
legs = solid & (yy >= 925) & ~arm0 & ~arm1
torso = solid & (yy >= 600) & (yy <= 970) & ~head & ~arm0 & ~arm1
# 어깨 부분은 몸통에도 남겨 팔을 돌려도 빈틈이 안 보이게
torso |= solid & (arm0 | arm1) & (yy < 735)
leg0 = legs & (xx < 600)
leg1 = legs & (xx >= 600)
# 다리 윗부분은 몸통에 가려지니 위로 조금 늘려 둔다 (다리를 움직여도 틈이 안 보이게)

PIVOT = {
    'head': (605, 612),
    'torso': (600, 940),
    'arm0': (466, 682),
    'arm1': (737, 682),
    'leg0': (548, 935),
    'leg1': (652, 935),
}
parts = {}
for name, m in (('leg0', leg0), ('leg1', leg1), ('torso', torso), ('arm0', arm0), ('arm1', arm1), ('head', head)):
    ys, xs = np.where(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    part = rgba.copy()
    part[..., 3] = np.where(m, rgba[..., 3], 0)
    Image.fromarray(part[y0:y1, x0:x1], 'RGBA').save(f'{out}/{name}.webp', quality=92, method=6)
    parts[name] = {'x': int(x0), 'y': int(y0), 'w': int(x1 - x0), 'h': int(y1 - y0), 'pivot': PIVOT[name]}

# ---------- 덧그림: 눈 감음, 입 다묾 ----------
SKIN = (255, 228, 208, 255)
INK = (60, 28, 22, 255)


def overlay(name, box, draw):
    x0, y0, x1, y1 = box
    img = Image.new('RGBA', (x1 - x0, y1 - y0), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    draw(d, x1 - x0, y1 - y0)
    img.save(f'{out}/{name}.webp', quality=92, method=6)
    parts[name] = {'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0}


def closed_eye(flip):
    def f(d, w, h):
        d.ellipse((4, 6, w - 4, h - 2), fill=SKIN)
        # 아래로 볼록한 감은 눈 + 바깥 끝 속눈썹
        d.arc((14, h * 0.18, w - 14, h * 0.78), 20, 160, fill=INK, width=9)
        ex = 14 if flip else w - 14
        sx = -1 if flip else 1
        d.line((ex - sx * 4, h * 0.5, ex + sx * 12, h * 0.38), fill=INK, width=7)
    return f


overlay('blink0', (430, 390, 572, 516), closed_eye(True))
overlay('blink1', (650, 398, 798, 516), closed_eye(False))


def mouth_closed(d, w, h):
    d.ellipse((2, 2, w - 2, h - 2), fill=SKIN)
    d.arc((w * 0.28, h * 0.05, w * 0.72, h * 0.55), 25, 155, fill=INK, width=6)


def mouth_sad(d, w, h):
    d.ellipse((2, 2, w - 2, h - 2), fill=SKIN)
    d.arc((w * 0.32, h * 0.38, w * 0.68, h * 0.85), 205, 335, fill=INK, width=6)


def mouth_o(d, w, h):
    d.ellipse((2, 2, w - 2, h - 2), fill=SKIN)
    d.ellipse((w * 0.4, h * 0.22, w * 0.6, h * 0.62), fill=(150, 50, 60, 255), outline=INK, width=4)


overlay('mouthClosed', (560, 508, 656, 588), mouth_closed)
overlay('mouthSad', (560, 508, 656, 588), mouth_sad)
overlay('mouthO', (560, 508, 656, 588), mouth_o)

ys, xs = np.where(solid)
meta = {'width': W, 'height': H, 'feet': int(ys.max()), 'top': int(ys.min()), 'parts': parts}
json.dump(meta, open(f'{out}/parts.json', 'w'), indent=1)
print(json.dumps({k: (v['w'], v['h']) for k, v in parts.items()}))

# ---------- 게임에서 쓰는 TS 데이터 ----------
key = out.rstrip('/').split('/')[-1]
lines = [
    '/* tools/sprites/cut_sua.py 가 만든 파일. 손으로 고치지 않는다 */',
    "import type { SpriteSheet } from '../sprite2d';",
    '',
    'export const SHEET: SpriteSheet = {',
    f"\twidth: {W},",
    f"\theight: {H},",
    f"\tfeet: {meta['feet']},",
    f"\ttop: {meta['top']},",
    '\tparts: {',
]
for n, p in parts.items():
    pv = f", pivot: [{p['pivot'][0]}, {p['pivot'][1]}]" if 'pivot' in p else ''
    lines.append(f"\t\t{n}: {{ url: new URL('../../assets/characters/{key}/{n}.webp', import.meta.url).href, x: {p['x']}, y: {p['y']}, w: {p['w']}, h: {p['h']}{pv} }},")
lines += ['\t},', '};', '']
import os
ts_dir = os.path.join(os.path.dirname(__file__), '../../packages/tea-meeting/src/scene/sprites')
os.makedirs(ts_dir, exist_ok=True)
open(os.path.join(ts_dir, f'{key}.ts'), 'w').write('\n'.join(lines))
