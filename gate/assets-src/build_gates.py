"""v34 세계마다 다른 첫 관문(일주문) 그림.
원본: /mnt/project-files/gate-v8/ai-art/gates/g{n}c.webp(닫힘) · g{n}o.webp(열림) — ChatGPT, 초록 배경(#00B140)
결과: public/assets/wgate{n}.webp · wgate{n}_open.webp + client/gateart.json(현판 자리·폭)
쓰는 법: python3 assets-src/build_gates.py   (numpy, scipy, Pillow)"""
import json, os, sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
SRC = os.environ.get('GATE_SRC', '/mnt/project-files/gate-v8/ai-art/gates')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/assets')
# 세계마다 문 폭(m). 바위·성벽이 함께 그려진 그림은 넓게(문짝 크기가 비슷해지게)
WIDTH = {5: 11.5, 9: 10.4, 3: 9.2}

def key(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    d = g - np.maximum(r, b)
    a = np.clip(1 - (d - 25) / 50, 0, 1)
    g2 = np.where(d > 12, np.minimum(g, np.maximum(r, b) + 12), g)
    o = Image.fromarray(np.dstack([r, g2, b, a * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
    al = o.getchannel('A').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    o.putalpha(Image.fromarray(np.minimum(np.asarray(al), np.asarray(o.getchannel('A')))))
    return o

def plaque(o):
    im = np.asarray(o).astype(float); H, W = im.shape[:2]
    rgb = im[..., :3]; a = im[..., 3]; v = rgb.max(-1)
    gray = rgb.mean(-1); sd = np.sqrt(np.maximum(nd.uniform_filter(gray ** 2, 9) - nd.uniform_filter(gray, 9) ** 2, 0))
    m = (a > 200) & (v > 25) & (v < 135) & (rgb[..., 0] >= rgb[..., 2]) & (sd < 14)
    reg = np.zeros_like(m); reg[int(.08 * H):int(.55 * H), int(.25 * W):int(.75 * W)] = True
    m = nd.binary_opening(m & reg, iterations=2)
    lab, _ = nd.label(m); best = None
    for i, (ys, xs) in enumerate(nd.find_objects(lab), 1):
        h, w = ys.stop - ys.start, xs.stop - xs.start
        area = int((lab[ys, xs] == i).sum())
        if w < .12 * W or h < .03 * H or w / h < 1.6 or area / (w * h) < .6 or abs((xs.start + xs.stop) / 2 / W - .5) > .08: continue
        if not best or area > best[0]: best = (area, [xs.start / W, xs.stop / W, ys.start / H, ys.stop / H])
    if not best: return None
    x0, x1, y0, y1 = best[1]; ix, iy = (x1 - x0) * .06, (y1 - y0) * .12   # 테두리 안쪽에 글씨
    return [round(x0 + ix, 4), round(x1 - ix, 4), round(y0 + iy, 4), round(y1 - iy, 4)]

cfg_path = os.path.join(ROOT, 'client/gateart.json')
cfg = json.load(open(cfg_path)) if os.path.exists(cfg_path) else {}
for n in range(2, 11):
    c, o = f'{SRC}/g{n}c.webp', f'{SRC}/g{n}o.webp'
    if not (os.path.exists(c) and os.path.exists(o)): continue
    kc, ko = key(c), key(o)
    bb = kc.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    bo = ko.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    box = (min(bb[0], bo[0]), min(bb[1], bo[1]), max(bb[2], bo[2]), max(bb[3], bo[3]))   # 열림·닫힘을 같은 틀로 잘라 겹치게
    kc, ko = kc.crop(box), ko.crop(box)
    s = 1280 / kc.width
    kc = kc.resize((1280, round(kc.height * s)), Image.LANCZOS); ko = ko.resize((1280, round(ko.height * s)), Image.LANCZOS)
    pc, po = plaque(kc), plaque(ko)
    if not pc: print('현판을 찾지 못함', n); continue
    kc.save(f'{OUT}/wgate{n}.webp', quality=86, method=6); ko.save(f'{OUT}/wgate{n}_open.webp', quality=86, method=6)
    cfg[str(n)] = {'plaque': pc, 'plaqueOpen': po or pc, 'w': WIDTH.get(n, 9.6)}
    print(n, kc.size, pc, po)
# 문 안 경내: 천왕문(닫힘·열림) + 석탑 — 원본 cheon/c{n}c.webp · c{n}o.webp · c{n}p.webp
def bbox(o): return o.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
for n in range(2, 11):
    c, o, pg = f'{SRC}/cheon/c{n}c.webp', f'{SRC}/cheon/c{n}o.webp', f'{SRC}/cheon/c{n}p.webp'
    if str(n) not in cfg or not (os.path.exists(c) and os.path.exists(o)): continue
    kc, ko = key(c), key(o)
    a, b = bbox(kc), bbox(ko)
    box = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
    kc, ko = kc.crop(box), ko.crop(box)
    s = 1100 / kc.width
    kc.resize((1100, round(kc.height * s)), Image.LANCZOS).save(f'{OUT}/wcheon{n}.webp', quality=84, method=6)
    ko.resize((1100, round(ko.height * s)), Image.LANCZOS).save(f'{OUT}/wcheon{n}_open.webp', quality=84, method=6)
    inner = {'w2': 8.6}
    if os.path.exists(pg):
        kp = key(pg); kp = kp.crop(bbox(kp)); s = 900 / kp.height
        kp.resize((round(kp.width * s), 900), Image.LANCZOS).save(f'{OUT}/wpagoda{n}.webp', quality=84, method=6)
        inner['pagoda'] = True
    cfg[str(n)]['inner'] = inner
    print('inner', n, inner)
json.dump(cfg, open(cfg_path, 'w'), ensure_ascii=False, indent=1)
