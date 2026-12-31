"""アプリのアイコンを描く(128×128のドット絵、サイバーパンク調)。使い方: python3 tools/icon.py
陸地の形は tools/icon-land.txt(作り直すときは node tools/icon-land.cjs 直径 > tools/icon-land.txt)。
図案は3つ: A=光の航路(直径92)、B=夜の街からのぼる地球(直径116、採用)、C=照準の画面(直径84)。"""
import math, os, random
import numpy as np
from PIL import Image, ImageFilter
N = 128
hx = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], float)
CYAN, CYANL, MAG, MAGL, YEL, YELL = map(hx, ('19e3ff', 'c8fbff', 'ff2bd6', 'ffd0f6', 'ffe94a', 'fffbd0'))


def make(kind, land):
    random.seed(7)
    solid, light = np.zeros((N, N, 3)), np.zeros((N, N, 3))

    def dot(x, y, c, glow=0.0):
        x, y = int(x), int(y)
        if 0 <= x < N and 0 <= y < N:
            solid[y, x], light[y, x] = c, c * glow

    def rect(x, y, w, h, c, glow=0.0):
        for j in range(h):
            for i in range(w):
                dot(x + i, y + j, c, glow)

    def tower(x, w, h, base, win=.42):
        rect(x, base - h, w, h, hx('0e0628'))
        rect(x, base - h, w, 1, hx('5a2bb0'), .2)
        rect(x, base - h, 1, h, hx('2c1466'))
        for wy in range(base - h + 3, base - 1, 3):
            for wx in range(x + 2, x + w - 1, 2):
                if random.random() < win:
                    dot(wx, wy, random.choice((CYAN, MAG, YEL)) * .9, .4)

    D = len(land[len(land) // 2])
    GR = D / 2
    GX, GY, HZ = {'A': (64, 62, 100), 'B': (64, 74, 104), 'C': (64, 64, 128)}[kind]
    for y in range(N):
        k = round(min(1, y / HZ) * 8) / 8
        solid[y] = hx('090520') * (1 - k) + hx('34105c' if kind != 'C' else '1b0a3c') * k
    for _ in range(34):
        dot(random.randrange(N), random.randrange(70), random.choice((CYANL, MAGL, hx('9a86ff'))) * .75)
    if kind == 'A':
        rect(0, HZ, N, N - HZ, hx('0d0524'))
        for i in range(-14, 15):
            for y in range(HZ, N):
                dot(64 + i * (6 + (y - HZ) * .7), y, hx('6a1a86'), .15)
        for i in range(7):
            rect(0, HZ + round((i / 6) ** 1.9 * 25), N, 1, hx('8a1f9e') if i else MAG, .28 if i else .7)
        x = 0
        while x < N:
            w = random.choice((6, 7, 9))
            tower(x, w, random.randint(9, 30) if x < 22 or x > 98 else 5, HZ)
            x += w

    at = lambda x, y: land[y][x] if 0 <= y < len(land) and 0 <= x < len(land[y]) else ' '
    la0, lo0 = math.radians(16), 122
    ox, oy = GX - GR, GY - GR

    def geo(x, y):
        a, b = (x + .5 - GR) / GR, -(y + .5 - GR) / GR
        c = math.sqrt(max(0, 1 - a * a - b * b))
        la = math.asin(max(-1, min(1, b * math.cos(la0) + c * math.sin(la0))))
        return math.degrees(la), lo0 + math.degrees(math.atan2(a, c * math.cos(la0) - b * math.sin(la0)))

    def scr(la, lo):
        la, d = math.radians(la), math.radians(lo - lo0)
        return (GX + GR * math.cos(la) * math.sin(d), GY - GR * (math.cos(la0) * math.sin(la) - math.sin(la0) * math.cos(la) * math.cos(d)))

    slip = {int(D * f) + i: s for f, s, n in ((.2, 4, 3), (.6, -5, 2), (.78, 4, 2)) for i in range(n)}
    for y in range(-3, D + 4):
        sh = slip.get(y, 0)
        for x in range(-3, D + 4):
            d = math.hypot(x + .5 - GR, y + .5 - GR)
            X, Y = ox + x + sh, oy + y
            if d > GR + 2.2:
                continue
            side = max(0, min(1, (x - GR) / GR * .6 + (y - GR) / GR * .5 + .35))
            if d > GR - .4:
                dot(X, Y, CYAN * (1 - side) + MAG * side, .9)
                continue
            la, lo = geo(x, y)
            grid = math.floor(la / 20) != math.floor(geo(x, y + 1)[0] / 20) or math.floor(lo / 20) != math.floor(geo(x + 1, y)[1] / 20)
            t = at(x, y)
            if t in '#ji':
                edge = any(at(x + i, y + j) == '.' for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                tint = lambda a, b: hx(a) * (1 - side) + hx(b) * side
                if t == 'j':
                    c, g = MAG if kind != 'A' else YEL, 1
                elif edge:
                    c, g = tint('b8f8ff', 'ff8af0'), .5
                else:
                    c, g = tint('12a3d6', 'a336d8') if y % 2 else tint('0c7fb8', '7a24ad'), .12
                    if random.random() < .075:
                        c, g = YEL, .8
                dot(X, Y, c, g)
            else:
                dot(X, Y, hx('17508c') if grid else hx('081a40') if d < GR * .82 else hx('0c1238'), .1 if grid else 0)

    jx, jy = scr(36.5, 138.5)
    if kind == 'A':
        def arc(p, q, lift, c, cl):
            mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            dx, dy = q[0] - p[0], q[1] - p[1]
            L = math.hypot(dx, dy)
            cx, cy = mx + dy / L * lift, my - dx / L * lift
            n = 160
            for i in range(n + 1):
                t = i / n
                x = (1 - t) ** 2 * p[0] + 2 * t * (1 - t) * cx + t * t * q[0]
                y = (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * cy + t * t * q[1]
                dot(x, y, cl if t > .72 else c, 1)
                dot(x, y + 1, c * .8, .7)
            rect(q[0] - 1, q[1] - 1, 4, 4, c, 1)
            rect(q[0], q[1], 2, 2, cl, 1)
        J = (jx, jy)
        arc(J, scr(28.6, 77.2), -26, MAG, MAGL)
        arc(J, scr(1.3, 103.8), -13, CYAN, CYANL)
        arc(J, scr(-33.8, 151.2), 17, MAG, MAGL)
        arc(J, (121, 22), 16, YEL, YELL)
        arc(J, (6, 24), -30, YEL, YELL)
        rect(jx - 3, jy - 1, 7, 3, YEL, 1); rect(jx - 1, jy - 3, 3, 7, YEL, 1); rect(jx - 1, jy - 1, 3, 3, YELL, 1)
    if kind == 'B':
        # 日本は細いので、ひとまわり太らせて白い芯を入れる
        J = [(i, j) for j, r in enumerate(land) for i, ch in enumerate(r) if ch == 'j']
        for i, j in J:
            for p, q in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if at(i + p, j + q) == '.':
                    dot(ox + i + p, oy + j + q, MAG, 1)
        for i, j in J:
            dot(ox + i, oy + j, MAGL, 1)
        # 地球の下のほうを、夕日のような横じまで切る
        for i, y in enumerate(range(76, 112, 6)):
            for yy in range(y, y + 1 + i // 2):
                for x in range(N):
                    if light[yy, x].sum() or math.hypot(x + .5 - GX, yy + .5 - GY) < GR + 2:
                        solid[yy, x], light[yy, x] = hx('2a0d50'), 0
        back = [(0, 9, 34), (9, 7, 22), (16, 9, 42), (25, 8, 27), (33, 8, 16), (41, 7, 24), (48, 9, 13), (57, 8, 20), (65, 9, 11), (74, 7, 23), (81, 9, 17), (90, 8, 30), (98, 9, 45), (107, 8, 25), (115, 13, 37)]
        for x, w, h in back:
            tower(x, w, h, 128, .5)
        for x, top in ((20, 86), (102, 83)):
            for y in range(top - 9, top):
                dot(x, y, hx('7a3cff'))
            rect(x - 1, top - 10, 3, 2, MAG, 1)
        rect(18, 98, 5, 13, MAG, .8); rect(19, 99, 3, 11, hx('4a0a55'))
        for y in (100, 103, 106):
            rect(19, y, 3, 2, MAGL, .7)
        rect(100, 97, 5, 15, CYAN, .8); rect(101, 98, 3, 13, hx('06354a'))
        for y in (100, 104, 108):
            rect(101, y, 3, 2, CYANL, .7)
    if kind == 'C':
        for y in range(N):
            for x in range(N):
                r, a = math.hypot(x + .5 - 64, y + .5 - 64), math.degrees(math.atan2(y + .5 - 64, x + .5 - 64)) % 360
                if 48 <= r < 51 and (20 < a < 100 or 140 < a < 215 or 255 < a < 340):
                    dot(x, y, MAG, .8)
                elif 54 <= r < 57 and a % 6 < 3:
                    dot(x, y, CYAN * .75, .3)
                elif 53 <= r < 60 and min(a % 90, 90 - a % 90) < 2:
                    dot(x, y, YEL, .9)
        for i in range(-60, 61):
            if abs(i) > 13:
                if abs(jx + i - 64) < 41: dot(jx + i, jy, YEL * .9, .5)
                if abs(jy + i - 64) < 41: dot(jx, jy + i, YEL * .9, .5)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for i in range(6):
                    for w in (0, 1):
                        dot(jx + sx * (12 - w), jy + sy * (12 - i), YELL, 1)
                        dot(jx + sx * (12 - i), jy + sy * (12 - w), YELL, 1)
    blur = lambda r: np.asarray(Image.fromarray(np.clip(light, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float)
    glow = np.round((blur(1.3) * .55 + blur(5) * .75) / 12) * 12
    return Image.fromarray(np.clip(solid + glow * (1 - solid / 255 * .75), 0, 255).astype('uint8'))


if __name__ == '__main__':
    ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    img = make('B', open(os.path.join(ROOT, 'tools', 'icon-land.txt')).read().split('\n'))
    big = img.resize((1024, 1024), Image.NEAREST)
    os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
    save = lambda im, n: im.save(os.path.join(ROOT, 'icons', n), optimize=True)
    save(img.resize((512, 512), Image.NEAREST), 'icon-512.png')
    save(big.resize((192, 192), Image.BOX), 'icon-192.png')
    save(big.resize((180, 180), Image.BOX), 'icon-180.png')
    save(img.resize((512, 512), Image.NEAREST), 'icon-maskable-512.png')  # 端まで絵があるので、丸く切り抜かれてもそのまま使える
    save(img.crop((4, 8, 124, 128)).resize((64, 64), Image.LANCZOS), 'favicon-64.png')
