"""アプリのアイコンを描く(128×128のドット絵、サイバーパンク調)。使い方: python3 tools/icon.py
陸地の形は tools/icon-land.txt(作り直すときは node tools/icon-land.cjs > tools/icon-land.txt)。"""
import math, os, random
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
N = 128
hx = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], float)
CYAN, CYANL, CYAND = hx('19e3ff'), hx('c8fbff'), hx('0b6fa8')
MAG, MAGL, MAGD = hx('ff2bd6'), hx('ffd0f6'), hx('8a1391')
YEL, PUR, INK = hx('ffe94a'), hx('7a3cff'), hx('070414')
random.seed(7)
solid = np.zeros((N, N, 3))
light = np.zeros((N, N, 3))  # 光る部分だけの層。ぼかして重ねると、にじみになる


def dot(x, y, c, glow=0.0):
    x, y = int(x), int(y)
    if 0 <= x < N and 0 <= y < N:
        solid[y, x] = c
        light[y, x] = c * glow


def rect(x, y, w, h, c, glow=0.0):
    for j in range(h):
        for i in range(w):
            dot(x + i, y + j, c, glow)


def trace(p, c):
    for (a, b), (d, e) in zip(p, p[1:]):
        n = max(abs(d - a), abs(e - b))
        for i in range(n + 1):
            x, y = round(a + (d - a) * i / n), round(b + (e - b) * i / n)
            dot(x, y, c, .8)
            if a != d and b != e:
                dot(x + 1, y, c, .8)
    x, y = p[-1]
    rect(x - 1, y - 1, 4, 4, c, .9)
    rect(x, y, 2, 2, INK)


# ---- 背景: 夜空と、奥へ続く光る格子の床
HZ = 92
for y in range(N):
    for x in range(N):
        k = round(y / HZ * 7) / 7 if y < HZ else 1
        solid[y, x] = hx('0a0620') * (1 - k) + hx('2c0c4f') * k if y < HZ else hx('0d0524')
for i in range(8):
    y = HZ + round((i / 7) ** 1.9 * 33)
    rect(0, y, N, 1, hx('8a1f9e') if i else MAG, .28 if i else .7)
for i in range(-14, 15):
    for y in range(HZ + 1, N):
        dot(64 + i * (5 + (y - HZ) * .62), y, hx('6a1a86'), .15)
# 遠くのビル
x = 0
while x < N:
    w, h = random.choice((5, 6, 7, 9)), random.randint(7, 25) if x < 26 or x > 94 else random.randint(4, 10)
    rect(x, HZ - h, w, h, hx('120930'))
    rect(x, HZ - h, w, 1, hx('43208a'))
    for wy in range(HZ - h + 3, HZ - 1, 3):
        for wx in range(x + 1, x + w - 1, 2):
            if random.random() < .42:
                dot(wx, wy, random.choice((CYAN, MAG, YEL)) * .85, .35)
    x += w + random.choice((0, 0, 1))
for _ in range(26):
    dot(random.randrange(N), random.randrange(58), random.choice((CYANL, MAGL, hx('9a86ff'))) * .7)

GX, GY, GR = 64, 58, 40
RA, RB, TILT = 61, 16, math.radians(-19)


def ring(front):
    for y in range(N):
        for x in range(N):
            dx, dy = x + .5 - GX, y + .5 - GY - 3
            u, v = dx * math.cos(TILT) + dy * math.sin(TILT), -dx * math.sin(TILT) + dy * math.cos(TILT)
            if (v > 0) != front:
                continue
            r = math.hypot(u / RA, v / RB)
            if r <= 1 and math.hypot(u / (RA - 7), v / (RB - 4.6)) >= 1:
                a = math.degrees(math.atan2(v / RB, u / RA)) % 360
                core = abs(math.hypot(u / (RA - 3.4), v / (RB - 2.3)) - 1) < .04
                gap = int(a / 6) % 10 == 0
                dot(x, y, MAGD if gap else MAGL if core else MAG, .15 if gap else .75)


# ---- 下へ伸びる回路
trace([(40, 90), (40, 100), (31, 109), (31, 117)], CYAN)
trace([(52, 94), (52, 111)], MAG)
trace([(64, 96), (64, 118)], YEL)
trace([(76, 94), (76, 111)], MAG)
trace([(88, 90), (88, 100), (97, 109), (97, 117)], CYAN)
ring(False)

# ---- ホログラムの地球
land = open(os.path.join(ROOT, 'tools', 'icon-land.txt')).read().split('\n')
at = lambda x, y: land[y][x] if 0 <= y < len(land) and 0 <= x < len(land[y]) else ' '
isl = lambda x, y: at(x, y) in '#ji'
la0, lo0 = math.radians(16), 122


def geo(x, y):
    a, b = (x + .5 - 40) / 40, -(y + .5 - 40) / 40
    c = math.sqrt(max(0, 1 - a * a - b * b))
    la = math.asin(max(-1, min(1, b * math.cos(la0) + c * math.sin(la0))))
    return math.degrees(la), lo0 + math.degrees(math.atan2(a, c * math.cos(la0) - b * math.sin(la0)))


for y in range(-3, 84):
    # ところどころ横にずれた、映像の乱れ
    sh = {17: 4, 18: 4, 19: 4, 47: -5, 48: -5, 61: 3, 62: 3}.get(y, 0)
    for x in range(-3, 84):
        d = math.hypot(x + .5 - 40, y + .5 - 40)
        X, Y = GX - 40 + x + sh, GY - 40 + y
        if d > 42.2:
            continue
        side = (x - 40) / 40
        if d > 39.6:
            c = CYAN * (1 - max(0, side)) + MAG * max(0, side) if side > -.1 else CYAN
            dot(X, Y, c, .8)
            continue
        la, lo = geo(x, y)
        lb, _ = geo(x, y + 1)
        _, lr = geo(x + 1, y)
        grid = math.floor(la / 20) != math.floor(lb / 20) or math.floor(lo / 20) != math.floor(lr / 20)
        t = at(x, y)
        if t in '#ji' and t != ' ':
            edge = not all(isl(x + i, y + j) or at(x + i, y + j) == ' ' for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if t == 'j':
                c, gl = MAG, 1.0
            elif edge:
                c, gl = CYANL if x < 44 else CYAN, .5
            else:
                c, gl = (hx('12a3d6') if y % 2 else hx('0c7fb8')), .12
                if random.random() < .075:
                    c, gl = YEL, .8
            dot(X, Y, c, gl)
        else:
            dot(X, Y, hx('17508c') if grid else hx('081a40') if d < 33 else hx('0a1230'), .1 if grid else 0)
ring(True)

# ---- 日本から立ちのぼる光の柱と、照準
jp = [(i, j) for j, r in enumerate(land) for i, ch in enumerate(r) if ch == 'j']
jx, jy = GX - 40 + round(sum(p[0] for p in jp) / len(jp)), GY - 40 + round(sum(p[1] for p in jp) / len(jp))
for y in range(6, jy - 1):
    dot(jx, y, MAGL, 1)
    if y > 13:
        dot(jx + 1, y, MAG, .8)
rect(jx - 2, 5, 6, 2, MAG, 1)
rect(jx - 1, 3, 4, 6, MAG, 1)
rect(jx, 4, 2, 4, MAGL, 1)
for sx in (-1, 1):
    for sy in (-1, 1):
        for i in range(4):
            dot(jx + sx * 8, jy + sy * (8 - i), YEL, .7)
            dot(jx + sx * (8 - i), jy + sy * 8, YEL, .7)
# ---- 四隅のかぎ括弧
for sx, ex in ((6, 1), (121, -1)):
    for i in range(11):
        dot(sx + ex * i, 6, CYAN, .5)
        dot(sx, 6 + i, CYAN, .5)

# ---- にじみを重ねて仕上げる(段階を粗くしてドット絵らしさを残す)
blur = lambda r: np.asarray(Image.fromarray(np.clip(light, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float)
glow = np.round((blur(1.3) * .55 + blur(5) * .75) / 12) * 12
img = Image.fromarray(np.clip(solid + glow * (1 - solid / 255 * .75), 0, 255).astype('uint8'))

# ---- 書き出し
big = img.resize((1024, 1024), Image.NEAREST)
os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
save = lambda im, n: im.save(os.path.join(ROOT, 'icons', n), optimize=True)
save(img.resize((512, 512), Image.NEAREST), 'icon-512.png')
save(big.resize((192, 192), Image.BOX), 'icon-192.png')
save(big.resize((180, 180), Image.BOX), 'icon-180.png')
# 丸く切り抜かれても欠けないように、少し縮めて、端の色を外へ延ばした版
a = np.asarray(img)
wide = np.pad(a, ((14, 14), (14, 14), (0, 0)), mode='edge')
save(Image.fromarray(wide).resize((512, 512), Image.LANCZOS), 'icon-maskable-512.png')
# ブラウザのタブ用は、地球に寄せる
save(img.crop((10, 4, 118, 112)).resize((64, 64), Image.LANCZOS), 'favicon-64.png')
