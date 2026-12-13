"""불사의 문 — 이미지 자원 가공 스크립트 (v2: 코스형 숲).
원본(AI 생성 PNG)은 /home/user/gate-src/raw, 결과 webp/json 은 gate/public/assets, gate/client 로 출력.
원본 다운로드 주소는 assets-src/SOURCES.md 참고."""
from PIL import Image, ImageFilter
import numpy as np, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get('GATE_RAW', '/home/user/gate-src/raw')
OUT = os.path.join(HERE, '..', 'public', 'assets')
CLIENT = os.path.join(HERE, '..', 'client')
os.makedirs(OUT, exist_ok=True)

def bleed(im, keep=0.02):
    """투명 픽셀의 RGB 를 주변 색으로 채워 밉맵 시 테두리 번짐(halo)을 막는다.
    keep: 이 알파 이상인 픽셀만 원래 색 유지(테두리가 하얗게 뜬 그림은 0.85 처럼 높여 흰 테두리를 지운다)."""
    a = np.array(im.convert('RGBA')).astype(np.float32)
    al = a[..., 3:4] / 255.0
    pre = a[..., :3] * al
    acc = np.zeros_like(pre); wacc = np.zeros_like(al)
    for r in (2, 6, 16, 40):
        p = np.array(Image.fromarray(np.clip(pre, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)
        w = np.array(Image.fromarray((al[..., 0] * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)[..., None] / 255.0
        m = (wacc < 1e-3) & (w > 1e-3)
        acc = np.where(m, p / np.maximum(w, 1e-3), acc); wacc = np.where(m, 1.0, wacc)
    rgb = np.where(al > keep, a[..., :3], acc)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype('uint8'), 'RGBA')

def tighten(im, lo, hi):
    """반투명 번짐 제거: 알파 lo 이하 → 0, hi 이상 → 255"""
    a = np.array(im.convert('RGBA')).astype(np.float32)
    a[..., 3] = np.clip((a[..., 3] - lo) / (hi - lo), 0, 1) * 255
    return Image.fromarray(a.astype('uint8'), 'RGBA')

def cut(im, thr=12, pad=2):
    bb = im.getchannel('A').point(lambda v: 255 if v > thr else 0).getbbox()
    bb = (max(0, bb[0]-pad), max(0, bb[1]-pad), min(im.width, bb[2]+pad), min(im.height, bb[3]+pad))
    return im.crop(bb)

def save(im, name, q=82, maxh=None, maxw=None):
    if maxh and im.height > maxh: im = im.resize((round(im.width*maxh/im.height), maxh), Image.LANCZOS)
    if maxw and im.width > maxw: im = im.resize((maxw, round(im.height*maxw/im.width)), Image.LANCZOS)
    p = os.path.join(OUT, name)
    if im.mode == 'RGBA': im.save(p, 'WEBP', quality=q, method=6, exact=False)
    else: im.convert('RGB').save(p, 'WEBP', quality=q, method=6)
    print(f'{name:22s} {im.size}  {os.path.getsize(p)//1024} KB')
    return im

def uv(box, W, H):
    x0, y0, x1, y1 = box
    return [round(x0/W, 5), round(1-y1/H, 5), round(x1/W, 5), round(1-y0/H, 5), round((x1-x0)/(y1-y0), 4)]

meta = {}

# 1) 하늘/원경, 타이틀
save(Image.open(f'{RAW}/sky.png').convert('RGB'), 'sky.webp', q=80, maxh=1920)
save(Image.open(f'{RAW}/title.png').convert('RGB'), 'title.webp', q=80, maxh=1920)

# 2) 땅: 가운데 흙길 + 양옆 풀밭 띠
g = Image.open(f'{RAW}/ground.png').convert('RGB')
def vseam(im, k=128):
    a = np.array(im).astype(np.float32); H = a.shape[0]
    out = a[:H - k].copy(); t = np.linspace(0, 1, k)[:, None, None]
    out[:k] = a[:k] * t + a[H - k:] * (1 - t)
    return Image.fromarray(out.clip(0, 255).astype('uint8'))
g = vseam(g)
save(g, 'path.webp', q=80, maxw=1024)
save(g.crop((0, 0, 500, g.height)), 'grass_l.webp', q=78, maxh=1024)
save(g.crop((g.width - 500, 0, g.width, g.height)), 'grass_r.webp', q=78, maxh=1024)
save(Image.open(f'{RAW}/water.png').convert('RGB'), 'water.webp', q=78, maxw=768)

# 3) 나무 아틀라스(가로로 이어 붙임, 높이 1024)
TH = 1000; pieces = []
for n in ('tree_pine', 'tree_cherry', 'tree_zelkova'):
    t = cut(Image.open(f'{RAW}/{n}.png').convert('RGBA'))
    t = t.resize((round(t.width * TH / t.height), TH), Image.LANCZOS)
    pieces.append((n, t))
W = sum(p.width for _, p in pieces) + 12 * (len(pieces) + 1); H = 1024
atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0)); x = 12; trees = {}
for n, p in pieces:
    atlas.paste(p, (x, H - 12 - p.height)); trees[n] = uv((x, H - 12 - p.height, x + p.width, H - 12), W, H); x += p.width + 12
save(bleed(atlas), 'trees.webp', q=80)
meta['trees'] = trees

# 4) 작은 식물 아틀라스(4x3 칸): 풀·꽃 8종 + 덤불·고사리·바위
plants = Image.open(f'{RAW}/plants.png').convert('RGBA')
cw0, ch0 = plants.width // 4, plants.height // 2
items = []
names8 = ['grass', 'whiteflower', 'violet', 'azalea', 'fern2', 'pebbles', 'dandelion', 'clover']
for i, n in enumerate(names8):
    items.append((n, cut(plants.crop(((i % 4) * cw0, (i // 4) * ch0, (i % 4 + 1) * cw0, (i // 4 + 1) * ch0)))))
props = Image.open(f'{RAW}/props.png').convert('RGBA'); pw, ph = props.width // 3, props.height // 2
for n, idx in (('bush', 4), ('fern', 5), ('rock', 3)):
    items.append((n, cut(props.crop(((idx % 3) * pw, (idx // 3) * ph, (idx % 3 + 1) * pw, (idx // 3 + 1) * ph)))))
C = 384; cols, rows = 4, 3
atlas = Image.new('RGBA', (C * cols, C * rows), (0, 0, 0, 0)); smalls = {}
for i, (n, im) in enumerate(items):
    s = min((C - 12) / im.width, (C - 12) / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    cx, cy = (i % cols) * C, (i // cols) * C
    x0 = cx + (C - im.width) // 2; y0 = cy + C - 6 - im.height
    atlas.paste(im, (x0, y0)); smalls[n] = uv((x0, y0, x0 + im.width, y0 + im.height), atlas.width, atlas.height)
save(bleed(atlas), 'smalls.webp', q=80)
meta['smalls'] = smalls

# 5) 띠 그림: 대나무 벽(번짐 제거), 먼 숲(안쪽 가장자리 투명하게)
b = cut(tighten(Image.open(f'{RAW}/bamboo_band.png'), 90, 230))
# 대나무 그림은 줄기 사이에 '역광 안개'가 뿌옇게 칠해져 있어 게임 안에서 하얗게 뜬다.
# 밝고(>150) 채도가 낮은(<70) 픽셀은 배경 안개로 보고 투명하게, 나머지도 살짝 어둡고 진하게.
ba = np.array(b).astype(np.float32); rgb = ba[..., :3]
lum = rgb.mean(-1); sat = rgb.max(-1) - rgb.min(-1)
haze = np.clip((lum - 150) / 50, 0, 1) * np.clip((70 - sat) / 40, 0, 1)
ba[..., 3] *= (1 - haze)
g = rgb.mean(-1, keepdims=True); rgb = g + (rgb - g) * 1.12        # 채도 +12%
ba[..., :3] = np.clip(rgb * 0.9, 0, 255)                            # 밝기 -10%
b = Image.fromarray(ba.astype('uint8'), 'RGBA')
save(bleed(b, keep=0.88), 'bamboo.webp', q=80, maxw=1600)
# 대나무 띠를 줄기 사이 빈틈(알파가 가장 작은 열)에서 5조각으로 잘라 개별 덤불처럼 쓴다
colA = np.array(b.getchannel('A')).astype(np.float32).sum(0)
cuts = [0]
for i in range(1, 5):
    c = int(b.width * i / 5); lo, hi = c - 60, c + 60
    cuts.append(lo + int(np.argmin(colA[lo:hi])))
cuts.append(b.width)
meta['bamboo'] = [uv((cuts[i], 0, cuts[i + 1], b.height), b.width, b.height) for i in range(5)]
f = cut(tighten(Image.open(f'{RAW}/forest_band.png'), 40, 220))
a = np.array(f).astype(np.float32); fw = a.shape[1]; k = int(fw * 0.22)
a[:, :k, 3] *= np.linspace(0, 1, k)[None, :] ** 1.5           # 왼쪽 가장자리 서서히 투명
f = Image.fromarray(a.astype('uint8'), 'RGBA')
save(bleed(f), 'forest_far.webp', q=80, maxw=1600)
meta['bands'] = {'bamboo': round(b.width / b.height, 4), 'forest_far': round(f.width / f.height, 4)}

# 6) 개별 소품/건물
single = {'lantern': ('props', 0, 512), 'deer': ('props', 1, 512), 'lotus': ('props', 2, 400)}
for n, (src, idx, mh) in single.items():
    c = cut(props.crop(((idx % 3) * pw, (idx // 3) * ph, (idx % 3 + 1) * pw, (idx // 3 + 1) * ph)))
    im = save(bleed(c), f'{n}.webp', q=84, maxh=mh); meta.setdefault('single', {})[n] = round(im.width / im.height, 4)
for n, mw, mh in (('pavilion', 1200, None), ('pagoda', None, 900), ('gate', 1280, None), ('gate_open', 1280, None), ('keeper', None, 900), ('stream_rocks', 900, None)):
    im = save(bleed(cut(Image.open(f'{RAW}/{n}.png').convert('RGBA'))), f'{n}.webp', q=84, maxw=mw, maxh=mh)
    meta['single'][n] = round(im.width / im.height, 4)

# 6-2) 나무 다리(v7): 바닥 널판(반복 무늬), 난간(녹색 배경 제거 → 기둥 가운데에서 잘라 끊김 없이 반복)
deck = Image.open(f'{RAW}/bridge_deck.png').convert('RGB')
save(deck, 'bridge_deck.webp', q=80, maxw=768)
def chroma(im):
    a = np.array(im.convert('RGB')).astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = g - np.maximum(r, b); al = np.clip(1 - (d - 22) / (60 - 22), 0, 1)
    mx = np.maximum(r, b); g2 = np.where(g > mx, mx + (g - mx) * 0.12, g)
    return Image.fromarray(np.dstack([r, g2, b, al * 255]).astype('uint8'), 'RGBA')
rail = cut(chroma(Image.open(f'{RAW}/bridge_rail.png')), thr=60)
ra = np.array(rail)[..., 3].astype(np.float32) / 255
mid = ra[int(rail.height * 0.42):int(rail.height * 0.52)].mean(0)        # 난간대 사이 = 기둥만 불투명
cols = np.nonzero(mid > 0.6)[0]
runs = np.split(cols, np.nonzero(np.diff(cols) > 3)[0] + 1)
c0 = int(runs[0].mean()); c1 = int(runs[-1].mean())
rail = rail.crop((c0, 0, c1, rail.height))
im = save(bleed(rail), 'bridge_rail.webp', q=84, maxw=1200)
meta.setdefault('single', {})['bridge_rail'] = round(im.width / im.height, 4)
print('rail posts', len(runs), 'crop', c0, c1)

# 7) 동작 스프라이트(build_sprites.py 결과)
for n in ('walk', 'hapjang', 'sit', 'keeper_bow'):
    save(bleed(Image.open(f'/home/user/gate-src/{n}_atlas.png')), f'{n}.webp', q=86)

json.dump(meta, open(os.path.join(CLIENT, 'atlas.json'), 'w'), indent=1)
print('atlas.json written')
