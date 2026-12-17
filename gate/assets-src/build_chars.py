"""v17 주인공 고르기 — 아이 캐릭터마다 걷기/합장/앉기 아틀라스 + 고르기 화면 얼굴 그림.
원본(녹색 배경, /home/user/gate-src/ai, 사본은 프로젝트 파일 gate-v8/ai-art):
  {id}.webp       앞·뒤 캐릭터 시트(왼쪽 = 앞모습)
  {id}_walk.webp  뒤에서 본 걷기 8장(4x2)
  {id}_hap.webp   합장 인사 8장(4x2)
  {id}_sit.webp   앉아 명상 8장(4x2)
동자승(monk)은 원래 이름(walk.webp, sprites.json)을 그대로 쓰고, 나머지는 walk_{id}.webp + chars.json.
쓰는 법: python3 assets-src/build_chars.py"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_child import key, atlas, cut, RAW, OUT, CLIENT

# id, 이름, 키(m) — 모두 꼬마들. 호랑이 모자 꼬마는 다섯 살이라 조금 더 작다.
CHARS = [
    ('monk', '동자승', 1.32),
    ('tiger', '호랑이 꼬마', 1.16),
    ('hiker', '우비 소녀', 1.30),
    ('scholar', '꼬마 선비', 1.30),
    ('island', '섬 소녀', 1.32),
    ('hanbok', '한복 소녀', 1.30),
    ('traveler', '꼬마 나그네', 1.30),
    ('runner', '달리기 소녀', 1.32),
    ('nun', '꼬마 비구니', 1.28),
    ('wood', '나무꾼 소년', 1.32),
    ('kite', '연 소년', 1.30),
    ('bigmonk', '큰스님', 1.95),
]
SRC = {'monk': 'monk', 'tiger': 'tigergirl', 'hiker': 'hikergirl', 'scholar': 'scholar', 'island': 'islandgirl',
       'hanbok': 'girl', 'traveler': 'boy', 'runner': 'runner', 'nun': 'nun', 'wood': 'woodboy', 'kite': 'kiteboy', 'bigmonk': 'bigmonk'}
# 얼굴 그림: 키에서 머리가 차지하는 몫(어른은 작다)
FACE = {'bigmonk': 0.17}


def face(cid):
    """앞모습(시트 왼쪽 절반)에서 머리 부분만 정사각형으로 잘라 160px 얼굴 그림을 만든다."""
    k = key(f'{RAW}/{SRC[cid]}.webp'); W, H = k.size
    front = cut(k.crop((0, 0, W // 2, H)))
    m = np.asarray(front)[..., 3] > 128
    # 연(kite)처럼 몸과 떨어진 물건은 빼고, 가장 큰 덩어리(몸)만 본다
    from scipy import ndimage
    lab, n = ndimage.label(ndimage.binary_opening(m, iterations=7))
    if n > 1:
        big = 1 + int(np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))))
        m = m & ndimage.binary_dilation(lab == big, iterations=9)
    ys, xs = np.nonzero(m)
    top = ys.min(); h = ys.max() - top
    side = int(h * FACE.get(cid, 0.30))       # 아이 키의 약 1/4 이 머리 → 조금 넉넉하게
    row = m[top:top + side]
    cx = int(np.nonzero(row)[1].mean())
    box = (cx - side // 2, max(0, top - side // 12), cx + side // 2, max(0, top - side // 12) + side)
    im = front.crop(box).resize((160, 160), Image.LANCZOS)
    im.save(os.path.join(OUT, f'face_{cid}.webp'), 'WEBP', quality=86, method=6)
    print('face', cid, os.path.getsize(os.path.join(OUT, f'face_{cid}.webp')) // 1024, 'KB')


def build(cid):
    suf = '' if cid == 'monk' else f'_{cid}'
    src = SRC[cid]
    return dict(
        walk=atlas('walk', f'{RAW}/{src}_walk.webp', fps=round(8 / 1.5, 3), extra=dict(steps=[0, 4], air=2), out=f'walk{suf}.webp'),
        hapjang=atlas('hapjang', f'{RAW}/{src}_hap.webp', fps=2.6, ref_n=1, out=f'hapjang{suf}.webp'),
        sit=atlas('sit', f'{RAW}/{src}_sit.webp', fps=3.2, ref_n=1, extra=dict(hold=2), out=f'sit{suf}.webp'),
    )


if __name__ == '__main__':
    only = sys.argv[1:]
    path = os.path.join(CLIENT, 'chars.json')
    data = json.load(open(path)) if os.path.exists(path) else {'list': [], 'clips': {}}
    have = []
    for cid, name, h in CHARS:
        if only and cid not in only:
            if cid in data['clips'] or cid == 'monk': have.append((cid, name, h))
            continue
        if not all(os.path.exists(f'{RAW}/{SRC[cid]}{s}.webp') for s in ('', '_walk', '_hap', '_sit')):
            print('건너뜀(그림 없음):', cid); continue
        face(cid)
        clips = build(cid)
        if cid == 'monk':
            sp = os.path.join(CLIENT, 'sprites.json'); s = json.load(open(sp)); s.update(clips)
            json.dump(s, open(sp, 'w'), indent=1)
        else:
            data['clips'][cid] = clips
        have.append((cid, name, h))
    data['list'] = [dict(id=c, name=n, h=h) for c, n, h in have]
    json.dump(data, open(path, 'w'), indent=1, ensure_ascii=False)
    print('chars.json', [c for c, _, _ in have])
