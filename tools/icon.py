"""アプリのアイコンを描く(128×128のドット絵)。使い方: python3 tools/icon.py
陸地の形は tools/icon-land.txt(作り直すときは node tools/icon-land.cjs > tools/icon-land.txt)。"""
import math, os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
N = 128
C = dict(bg='#faf5e9', ink='#2b2657', white='#ffffff', pink='#ff3d8b', pinkL='#ff9cc4', pinkD='#d1206b',
         cyan='#35c3f3', cyanL='#a8ecff', cyanD='#1690c8', yel='#ffce3a', yelL='#fff0a0', yelD='#e08e1b',
         pur='#8b5cf0', purL='#c3a8ff', purD='#5d34b8', grn='#4fd070', grnL='#a6f0b0', grnD='#259a4c',
         sea='#2fb4ea', seaL='#6fd8fb', seaD='#1c86c9', seaDD='#1a66a8', ice='#f2fbff', shadow='#c9c6dd')
C = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for k, v in C.items()}
img = Image.new('RGB', (N, N), C['bg'])
px = img.load()


def dot(x, y, c):
    if 0 <= x < N and 0 <= y < N:
        px[int(x), int(y)] = C[c]


def rect(x, y, w, h, c):
    for j in range(h):
        for i in range(w):
            dot(x + i, y + j, c)


def art(x, y, rows, key):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in key:
                dot(x + i, y + j, key[ch])


def ball(cx, cy, r, c):
    for y in range(int(cy - r - 1), int(cy + r + 2)):
        for x in range(int(cx - r - 1), int(cx + r + 2)):
            d = math.hypot(x + .5 - cx, y + .5 - cy)
            if d <= r:
                l = math.hypot(x + .5 - (cx - r * .3), y + .5 - (cy - r * .3))
                dot(x, y, c + 'D' if l > r * .92 else c)
    k = max(1, round(r * .3))
    rect(int(cx - r * .5), int(cy - r * .55), k, k, c + 'L')


def trace(points, c):
    """折れ線の回路と、先の四角"""
    for (a, b), (d, e) in zip(points, points[1:]):
        n = max(abs(d - a), abs(e - b))
        for i in range(n + 1):
            x, y = round(a + (d - a) * i / n), round(b + (e - b) * i / n)
            dot(x, y, c)
            if a != d and b != e:
                dot(x + 1, y, c)
    x, y = points[-1]
    rect(x - 1, y, 4, 4, c)
    rect(x, y + 1, 2, 2, 'white')


GX, GY, GR = 64, 57, 36
RY, RA, RB, TILT = 63, 59, 17, math.radians(-17)


def ring(front):
    """地球をまわる輪。奥の半分は地球より先に、手前の半分はあとに描く"""
    for y in range(N):
        for x in range(N):
            dx, dy = x + .5 - GX, y + .5 - RY
            u = dx * math.cos(TILT) + dy * math.sin(TILT)
            v = -dx * math.sin(TILT) + dy * math.cos(TILT)
            if (v > 0) != front:
                continue
            r = math.hypot(u / RA, v / RB)
            i = math.hypot(u / (RA - 9), v / (RB - 5.5))
            if r <= 1 and i >= 1:
                edge = math.hypot(u / (RA - 1.6), v / (RB - 1.4)) > 1
                mid = abs(math.hypot(u / (RA - 4.6), v / (RB - 3)) - 1) < .035
                dot(x, y, 'yelD' if edge else 'yelL' if mid else 'yel')


# ---- 下の回路と、歩く足
trace([(41, 86), (41, 99), (33, 107), (33, 111)], 'pink')
trace([(33, 84), (33, 93), (22, 104)], 'grn')
trace([(87, 86), (87, 99), (95, 107), (95, 111)], 'cyan')
trace([(95, 84), (95, 93), (106, 104)], 'pur')

BOOT = ['..kkkkkkk....', '..kpPPPPk....', '..kpPPPPk....', '..kwwwwwk....', '..kPPPPPkkk..', '..kpPPPPPPPkk', '..kPPPPPPPPPk',
        '..kDDDDDDDDDk', '..kwwwwwwwwwk', '..kkkkkkkkkkk']
key = dict(k='ink', P='pink', p='pinkL', D='pinkD', w='white')
for lx, ly in ((51, 93), (68, 93)):
    rect(lx, 88, 5, ly + 10 - 88, 'ink')
    rect(lx + 1, 88, 3, ly + 10 - 88, 'seaD')
art(47, 102, BOOT, key)
art(64, 99, BOOT, key)  # 右足は一歩前なので少し高い

ring(False)

# ---- 地球
land = open(os.path.join(ROOT, 'tools', 'icon-land.txt')).read().split('\n')
at = lambda x, y: land[y][x] if 0 <= y < len(land) and 0 <= x < len(land[y]) else ' '
for y in range(-3, 76):
    for x in range(-3, 76):
        d = math.hypot(x + .5 - 36, y + .5 - 36)
        if d > GR + 2.2:
            continue
        X, Y = GX - 36 + x, GY - 36 + y
        if d > GR:
            dot(X, Y, 'ink')
            continue
        lit = math.hypot(x - 24, y - 22)
        t = at(x, y)
        if t in '#j':
            c = 'grnD' if lit > 40 else 'grn'
            if t == '#' and at(x, y - 1) == '.' and lit < 40:
                c = 'grnL'
            if t == 'j':
                c = 'yelL'
        elif t == 'i':
            c = 'ice'
        else:
            c = 'seaD' if lit > 40 else 'seaL' if 17 < d < 34 and lit < 13 else 'sea'
            if at(x, y - 1) in '#j' and lit <= 40:
                c = 'seaD'
        dot(X, Y, c)

# ---- 顔(太平洋の上)
for ex in (69, 85):
    art(ex, 47, ['.kkk.', 'kkkkk', 'kwwkk', 'kwwkk', 'kkkkk', 'kkkkk', '.kkk.'], dict(k='ink', w='white'))
art(76, 54, ['k.....k', 'kk...kk', '.kkkkk.', '..kkk..'], dict(k='ink'))
rect(64, 55, 4, 2, 'pinkL')
rect(91, 55, 4, 2, 'pinkL')

ring(True)

# ---- 日本に立つ地図のピン
PIN = ['....kkkkkk....', '..kkPPPPPPkk..', '.kPpppPPPPPPk.', '.kPppPwwPPPPk.', 'kPppPwwwwPPPDk', 'kPPPwwwwwwPPDk', 'kPPPwwwwwwPPDk',
       'kPPPPwwwwPPPDk', '.kPPPPwwPPPDk.', '.kPPPPPPPPDDk.', '..kPPPPPPDDk..', '...kPPPPDDk...', '....kPPDDk....', '.....kPDk.....', '.....kPDk.....', '......kk......']
JX, JY = 54, 43
art(JX - 7, JY - 15, PIN, key)

# ---- まわりの小物
ball(16, 30, 9, 'pink')
ball(29, 13, 4.5, 'cyan')
ball(107, 22, 7, 'yel')
ball(119, 38, 4, 'pur')
ball(14, 97, 6.5, 'cyan')
ball(113, 88, 8, 'grn')
ball(8, 48, 3, 'yel')
ball(92, 9, 3, 'grn')
HEART = ['.PP.PP.', 'PpPPPPP', 'PPPPPPP', '.PPPPP.', '..PPP..', '...P...']
art(5, 59, HEART, key)
art(111, 71, HEART, key)
STAR = ['...y...', '...y...', '..yYy..', 'yyYYYyy', '..yYy..', '...y...', '...y...']
art(60, 4, STAR, dict(y='yel', Y='yelL'))
art(115, 113, STAR, dict(y='yel', Y='yelL'))
art(8, 114, ['.c.', 'ccc', '.c.'], dict(c='cyan'))

# ---- 書き出し
big = img.resize((1024, 1024), Image.NEAREST)
os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
save = lambda im, n: im.save(os.path.join(ROOT, 'icons', n), optimize=True)
save(img.resize((512, 512), Image.NEAREST), 'icon-512.png')
save(big.resize((192, 192), Image.BOX), 'icon-192.png')
save(big.resize((180, 180), Image.BOX), 'icon-180.png')
# 丸く切り抜かれても欠けないように、まわりに余白をとった版
m = Image.new('RGB', (512, 512), C['bg'])
m.paste(img.resize((384, 384), Image.NEAREST), (64, 64))
save(m, 'icon-maskable-512.png')
# ブラウザのタブ用は、地球と輪だけに寄せる
save(img.crop((12, 14, 116, 118)).resize((832, 832), Image.NEAREST).resize((64, 64), Image.BOX), 'favicon-64.png')
