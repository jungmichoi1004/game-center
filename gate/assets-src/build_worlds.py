# v26 세계별 그림 묶음 만들기: ChatGPT 로 그린 세계별 낱개 그림(ai-art/worldN/cut)을 세계마다 한 장(wartN.webp)으로 모으고,
# 먼 배경(bg_far)은 wfarN.webp 로 줄여 저장한다. uv 는 client/worldart.json (atlas.json 과 같은 방식: [u0, v0, u1, v1, 가로/세로]).
# 사용: python3 assets-src/build_worlds.py [원본 폴더(기본 /mnt/project-files/gate-v8/ai-art)]
import json, os, sys
from PIL import Image, ImageFilter
SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/gate-v8/ai-art'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, CLIENT = os.path.join(ROOT, 'public', 'assets'), os.path.join(ROOT, 'client')
# 종류별 최대 높이(px): 화면에서 크게 보이는 나무는 크게, 작은 풀은 작게
CAT = {'tree': ('tree_', 400), 'treeb': ('treeb_', 400), 'big': ('big_', 240), 'small': ('small_', 150), 'plant': ('plant_', 150), 'fac': ('fac_', 260)}
AW = 2048

def bleed(im):
    # 투명한 가장자리에 색을 번지게 해서(밉맵·필터링 때 검은/초록 테두리 방지)
    a = im.getchannel('A')
    rgb = im.convert('RGB')
    for _ in range(4):
        rgb = Image.composite(rgb, rgb.filter(ImageFilter.MaxFilter(5)), a.point(lambda v: 255 if v > 8 else 0))
        a = a.filter(ImageFilter.MaxFilter(5))
    out = rgb.convert('RGBA'); out.putalpha(im.getchannel('A')); return out

meta = {}
for n in range(1, 11):
    d = os.path.join(SRC, f'world{n}', 'cut')
    if not os.path.isdir(d): continue
    items = []
    for cat, (pre, mh) in CAT.items():
        for f in sorted(os.listdir(d), key=lambda s: (len(s), s)):
            if not (f.startswith(pre) and f.endswith('.webp')): continue
            im = Image.open(os.path.join(d, f)).convert('RGBA')
            bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
            if not bb: continue
            im = im.crop(bb)
            s = min(1, mh / im.height); im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
            items.append((cat, f, im))
    if not items: continue
    # 선반 쌓기(키 큰 것부터). 휴대폰 텍스처 한도를 지키려고 2048x2048 을 넘으면 모두 조금씩 줄여 다시 쌓는다
    items.sort(key=lambda t: -t[2].height)
    k = 1.0
    while True:
        x = y = 4; sh = 0; pos = []
        for cat, f, im0 in items:
            im = im0 if k == 1.0 else im0.resize((max(1, round(im0.width * k)), max(1, round(im0.height * k))), Image.LANCZOS)
            if x + im.width + 4 > AW: x = 4; y += sh + 6; sh = 0
            pos.append((cat, f, im, x, y)); x += im.width + 6; sh = max(sh, im.height)
        if y + sh + 4 <= 2048: break
        k *= 0.92
    AH = 1
    while AH < y + sh + 4: AH *= 2
    sheet = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
    for cat, f, im, px, py in pos: sheet.paste(im, (px, py))
    sheet = bleed(sheet)
    sheet.save(os.path.join(OUT, f'wart{n}.webp'), 'WEBP', quality=82, method=6)
    m = {'tree': [], 'big': [], 'small': [], 'fac': []}
    for cat, f, im, px, py in sorted(pos, key=lambda t: t[1]):
        uv = [round(px / AW, 5), round(1 - (py + im.height) / AH, 5), round((px + im.width) / AW, 5), round(1 - py / AH, 5), round(im.width / im.height, 4)]
        m['small' if cat == 'plant' else 'tree' if cat == 'treeb' else cat].append(uv)
    far = os.path.join(d, 'bg_far.webp')
    if os.path.exists(far):
        b = Image.open(far).convert('RGBA'); b = b.resize((1024, round(1024 * b.height / b.width)), Image.LANCZOS)
        bleed(b).save(os.path.join(OUT, f'wfar{n}.webp'), 'WEBP', quality=80, method=6)
        m['far'] = round(b.width / b.height, 4)
    meta[str(n)] = m
    print(f'world{n}: {len(items)} 그림 → wart{n}.webp {AW}x{AH} {os.path.getsize(os.path.join(OUT, f"wart{n}.webp")) // 1024}KB', {k: len(v) for k, v in m.items() if isinstance(v, list)})
json.dump(meta, open(os.path.join(CLIENT, 'worldart.json'), 'w'), indent=0)
