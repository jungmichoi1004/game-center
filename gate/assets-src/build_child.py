"""v16 아이 캐릭터·다람쥐·천왕문 — ChatGPT 그림(녹색 배경) → 게임 자원.
원본은 /home/user/gate-src/ai (저장소 밖, 프로젝트 파일 gate-v8/ai-art 에 사본).
  {char}_walk.webp  뒤에서 본 걷기 8장(4x2 격자)
  {char}_hap.webp   뒤에서 본 합장 인사 8장(4x2)
  {char}_sit.webp   뒤에서 본 앉아 명상 8장(4x2)
  squirrel.webp     다람쥐(왼쪽 앉음, 오른쪽 달림)
  cheonwang.webp / cheonwang_open.webp  천왕문 닫힘/열림(같은 구도)
쓰는 법: GATE_CHAR=monk python3 assets-src/build_child.py"""
from PIL import Image
import numpy as np, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.environ.get('GATE_AI', '/home/user/gate-src/ai')
CHAR = os.environ.get('GATE_CHAR', 'monk')
OUT = os.path.join(HERE, '..', 'public', 'assets')
CLIENT = os.path.join(HERE, '..', 'client')
CHAR_H, PAD = 440, 10

def key(path):
    """녹색 배경 지우기 + 가장자리 녹색 번짐 제거"""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = np.maximum(r, b); d = g - mx
    al = np.clip(1 - (d - 22) / (60 - 22), 0, 1)
    g2 = np.where(g > mx, mx + (g - mx) * 0.12, g)
    return Image.fromarray(np.dstack([r, g2, b, al * 255]).clip(0, 255).astype('uint8'), 'RGBA')

def cells(path, cols, rows):
    k = key(path); W, H = k.size; out = []
    for rr in range(rows):
        for c in range(cols):
            cell = k.crop((c * W // cols, rr * H // rows, (c + 1) * W // cols, (rr + 1) * H // rows))
            m = np.asarray(cell)[..., 3] > 128
            ys, xs = np.nonzero(m)
            # v17: 몸만 따로(연처럼 실로 이어진 소품은 가는 실을 끊고 가장 큰 덩어리 = 몸) → 키·머리 위치는 몸 기준
            from scipy import ndimage
            lab, n = ndimage.label(ndimage.binary_opening(m, iterations=7))
            body = lab == (np.argmax(ndimage.sum(m, lab, range(1, n + 1))) + 1) if n > 1 else m
            bys = np.nonzero(body)[0]
            top = bys.min(); hx = np.nonzero(body[top:top + 50])[1].mean()   # 머리 가운데로 좌우를 맞춘다
            out.append(dict(im=cell, top=top, ftop=ys.min(), feet=ys.max(), hx=hx, x0=xs.min(), x1=xs.max()))
    return out

def atlas(name, src, cols=4, rows=2, fps=8.0, ref_n=None, extra=None, out=None):
    cs = cells(src, cols, rows)
    ref = cs[:ref_n] if ref_n else cs
    s = CHAR_H / float(np.median([c['feet'] - c['top'] for c in ref]))
    L = max(c['hx'] - c['x0'] for c in cs); R = max(c['x1'] - c['hx'] for c in cs); U = max(c['feet'] - c['ftop'] for c in cs)
    FW = int(np.ceil(((L + R) * s + 2 * PAD) / 4) * 4); FH = int(np.ceil((U * s + 2 * PAD) / 4) * 4)
    rows_n = int(np.ceil(len(cs) / cols))
    at = Image.new('RGBA', (FW * cols, FH * rows_n), (0, 0, 0, 0))
    for i, c in enumerate(cs):
        im = c['im'].resize((round(c['im'].width * s), round(c['im'].height * s)), Image.LANCZOS)
        fr = Image.new('RGBA', (FW, FH), (0, 0, 0, 0))
        ox = round(PAD + L * s - c['hx'] * s); oy = round(FH - PAD - c['feet'] * s)
        fr.alpha_composite(im, (max(ox, 0), max(oy, 0)), (max(-ox, 0), max(-oy, 0)))
        at.paste(fr, ((i % cols) * FW, (i // cols) * FH))
    at.save(os.path.join(OUT, out or f'{name}.webp'), 'WEBP', quality=86, method=6, exact=False)
    m = dict(fw=FW, fh=FH, cols=cols, rows=rows_n, frames=len(cs), fps=fps, anchorX=round((PAD + L * s) / FW, 4),
             feetY=round(PAD / FH, 4), charH=round(CHAR_H / FH, 4), atlasW=FW * cols, atlasH=FH * rows_n)
    if extra: m.update(extra)
    print(name, m); return m

def cut(im, thr=12, pad=4):
    bb = im.getchannel('A').point(lambda v: 255 if v > thr else 0).getbbox()
    return im.crop((max(0, bb[0] - pad), max(0, bb[1] - pad), min(im.width, bb[2] + pad), min(im.height, bb[3] + pad)))

def save(im, name, maxh):
    if im.height > maxh: im = im.resize((round(im.width * maxh / im.height), maxh), Image.LANCZOS)
    im.save(os.path.join(OUT, name), 'WEBP', quality=84, method=6, exact=False)
    print(name, im.size, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB'); return im

def main():
    sp_path = os.path.join(CLIENT, 'sprites.json')
    sprites = json.load(open(sp_path))
    # 걷기 8장: 1·5번째가 발 닿는 장면. 12장 원본(18프레임/1.5초)과 같은 보폭이 되게 초당 5.33장.
    sprites['walk'] = atlas('walk', f'{RAW}/{CHAR}_walk.webp', fps=round(8 / 1.5, 3), extra=dict(steps=[0, 4], air=2))
    sprites['hapjang'] = atlas('hapjang', f'{RAW}/{CHAR}_hap.webp', fps=2.6, ref_n=1)
    sprites['sit'] = atlas('sit', f'{RAW}/{CHAR}_sit.webp', fps=3.2, ref_n=1, extra=dict(hold=2))
    # v17 천왕문 큰스님: 정면 합장 답례 8장(4x2) → bigmonk_bow
    if os.path.exists(f'{RAW}/bigmonk_bow.webp'):
        sprites['bigmonk_bow'] = atlas('bigmonk_bow', f'{RAW}/bigmonk_bow.webp', fps=2.4, ref_n=1)
    json.dump(sprites, open(sp_path, 'w'), indent=1)

    meta_path = os.path.join(CLIENT, 'atlas.json')
    meta = json.load(open(meta_path))
    # 다람쥐: 왼쪽 반 = 앉음, 오른쪽 반 = 달림 → 두 칸 가로 아틀라스(칸 크기 같게)
    k = key(f'{RAW}/squirrel.webp'); W, H = k.size
    a, b = cut(k.crop((0, 0, int(W * 0.36), H))), cut(k.crop((int(W * 0.36), 0, W, H)))
    ch = max(a.height, b.height); cw = max(a.width, b.width)
    sq = Image.new('RGBA', (cw * 2, ch), (0, 0, 0, 0))
    sq.alpha_composite(a, ((cw - a.width) // 2, ch - a.height)); sq.alpha_composite(b, (cw + (cw - b.width) // 2, ch - b.height))
    sq = save(sq, 'squirrel.webp', 360)
    meta['single']['squirrel'] = round(sq.width / 2 / sq.height, 4)
    # v17 산토끼 · v19 꿩·너구리: 왼쪽 앉음(섬) · 오른쪽 뜀 → 다람쥐와 같은 두 칸 아틀라스
    from scipy import ndimage
    for nm in ('hare', 'pheasant', 'raccoon'):
        if not os.path.exists(f'{RAW}/{nm}.webp'):
            continue
        hk = np.asarray(key(f'{RAW}/{nm}.webp')); m = hk[..., 3] > 24
        lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))
        sz = ndimage.sum(m, lab, range(1, n + 1)); big = sorted(np.argsort(sz)[::-1][:2] + 1, key=lambda i: np.nonzero(lab == i)[1].mean())
        parts = []
        for i in big:
            b = hk.copy(); b[..., 3] = np.where(lab == i, hk[..., 3], 0); parts.append(cut(Image.fromarray(b, 'RGBA')))
        a, b = parts; ch = max(a.height, b.height); cw = max(a.width, b.width)
        hs = Image.new('RGBA', (cw * 2, ch), (0, 0, 0, 0))
        hs.alpha_composite(a, ((cw - a.width) // 2, ch - a.height)); hs.alpha_composite(b, (cw + (cw - b.width) // 2, ch - b.height))
        hs = save(hs, f'{nm}.webp', 360)
        meta['single'][nm] = round(hs.width / 2 / hs.height, 4)
    # v19 장애물 그림: 위 왼쪽 통나무 · 위 오른쪽 바위 · 아래 큰 쓰러진 나무
    if os.path.exists(f'{RAW}/obstacles.webp'):
        ok_ = key(f'{RAW}/obstacles.webp'); W, H = ok_.size
        a = np.asarray(ok_); m = a[..., 3] > 24
        rows = np.nonzero(m.any(1))[0]
        # 위·아래 줄을 가르는 빈 줄 찾기
        empty = [y for y in range(int(H * 0.2), int(H * 0.6)) if not m[y].any()]
        ysplit = empty[len(empty) // 2] if empty else int(H * 0.4)
        top = m[:ysplit]; cols_ = np.nonzero(top.any(0))[0]
        gaps = [x for x in range(cols_.min(), cols_.max()) if not top[:, x].any()]
        xsplit = gaps[len(gaps) // 2] if gaps else W // 2
        log = cut(ok_.crop((0, 0, xsplit, ysplit))); rock = cut(ok_.crop((xsplit, 0, W, ysplit))); tree = cut(ok_.crop((0, ysplit, W, H)))
        # 통나무는 길을 가로지르게 길게: 양 끝은 두고 가운데 껍질을 좌우 뒤집어 가며 이어 붙인다
        lw, lh = log.size; e = int(lw * 0.22); mid = log.crop((e, 0, lw - e, lh)); mw = mid.width
        reps = 5; long_ = Image.new('RGBA', (e * 2 + mw * reps, lh), (0, 0, 0, 0))
        long_.alpha_composite(log.crop((0, 0, e, lh)), (0, 0))
        for i in range(reps):
            long_.alpha_composite(mid if i % 2 == 0 else mid.transpose(Image.FLIP_LEFT_RIGHT), (e + i * mw, 0))
        long_.alpha_composite(log.crop((lw - e, 0, lw, lh)), (e + reps * mw, 0))
        for nm, im, mh in (('ob_log', long_, 200), ('ob_rock', rock, 300), ('ob_tree', tree, 480)):
            sv = save(im, f'{nm}.webp', mh)
            meta['single'][nm] = round(sv.width / sv.height, 4)
    # 천왕문: 닫힘/열림 같은 틀로 잘라 겹쳐도 어긋나지 않게
    c0, c1 = key(f'{RAW}/cheonwang.webp'), key(f'{RAW}/cheonwang_open.webp')
    bb0 = c0.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox(); bb1 = c1.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox()
    bb = (min(bb0[0], bb1[0]) - 4, min(bb0[1], bb1[1]) - 4, max(bb0[2], bb1[2]) + 4, max(bb0[3], bb1[3]) + 4)
    g0 = save(c0.crop(bb), 'cheonwang.webp', 1000); save(c1.crop(bb), 'cheonwang_open.webp', 1000)
    meta['single']['cheonwang'] = round(g0.width / g0.height, 4)
    json.dump(meta, open(meta_path, 'w'), indent=1)

    # ── v16 나무·바위 종류 늘리기: props2.webp(한 장) + atlas.json props2 ──
    def split_cols(im, n):
        """서로 떨어진 덩어리(연결 요소) 중 큰 것 n개를 왼쪽부터. 가지가 겹쳐 세로 빈틈이 없어도 나뉜다.
        각 덩어리는 자기 모양(마스크)만 남겨 옆 나무 가지가 섞이지 않게 한다."""
        from scipy import ndimage
        a = np.asarray(im)
        m = a[..., 3] > 24
        lab, k = ndimage.label(ndimage.binary_dilation(m, iterations=3))
        sizes = ndimage.sum(m, lab, range(1, k + 1))
        big = sorted(np.argsort(sizes)[::-1][:n] + 1, key=lambda i: np.nonzero(lab == i)[1].mean())
        out = []
        for i in big:
            b = a.copy(); b[..., 3] = np.where(lab == i, a[..., 3], 0)
            out.append(cut(Image.fromarray(b, 'RGBA')))
        return out

    def grid_items(im, cols, rows):
        W, H = im.size
        return [split_cols(im.crop((c * W // cols, r * H // rows, (c + 1) * W // cols, (r + 1) * H // rows)), 1)[0] for r in range(rows) for c in range(cols)]

    names_a = ['pine2', 'maple', 'birch', 'oak']; names_b = ['apricot', 'ginkgo', 'pine3', 'fir']
    names_p = ['boulder', 'rocks3', 'slab', 'stump', 'cairn', 'rockazalea']
    items = list(zip(names_a, split_cols(key(f'{RAW}/trees_a.webp'), 4))) + list(zip(names_b, split_cols(key(f'{RAW}/trees_b.webp'), 4)))
    items = [(n, im.resize((round(im.width * 560 / im.height), 560), Image.LANCZOS)) for n, im in items]
    items += [(n, im.resize((round(im.width * 250 / im.height), 250), Image.LANCZOS)) for n, im in zip(names_p, grid_items(key(f'{RAW}/props.webp'), 3, 2))]
    # v17 숲 바닥 소품 8종(진달래·고사리·들국화·버섯·석등·이끼 통나무·나리·열매 덤불)
    names_f = ['f_azalea', 'f_fern', 'f_aster', 'f_mushroom', 'f_lantern', 'f_log', 'f_lily', 'f_berry']
    if os.path.exists(f'{RAW}/floor.webp'):
        items += [(n, im.resize((round(im.width * 230 / im.height), 230), Image.LANCZOS)) for n, im in zip(names_f, grid_items(key(f'{RAW}/floor.webp'), 4, 2))]
    AW, G = 2048, 6
    x = y = rowh = 0; pos = []
    for n, im in items:
        if x + im.width > AW: x = 0; y += rowh + G; rowh = 0
        pos.append((n, im, x, y)); x += im.width + G; rowh = max(rowh, im.height)
    AH = y + rowh
    sheet = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
    for n, im, px, py in pos: sheet.alpha_composite(im, (px, py))
    sheet.save(os.path.join(OUT, 'props2.webp'), 'WEBP', quality=84, method=6, exact=False)
    print('props2.webp', sheet.size, os.path.getsize(os.path.join(OUT, 'props2.webp')) // 1024, 'KB')
    meta = json.load(open(meta_path))
    meta['props2'] = {n: [round(px / AW, 5), round(1 - (py + im.height) / AH, 5), round((px + im.width) / AW, 5), round(1 - py / AH, 5), round(im.width / im.height, 4)] for n, im, px, py in pos}
    json.dump(meta, open(meta_path, 'w'), indent=1)


if __name__ == '__main__':
    main()
