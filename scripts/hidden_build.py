#!/usr/bin/env python3
"""숨은그림/틀린그림 장면 빌드 (장면별 설정 파일 방식).

구조 — 그림 교체가 쉽도록 장면마다 따로 관리
  assets-src/hidden/scenes/sNN.json   장면 설정 (차이·숨은 물건·까꿍이·간판 글자·rev)
  assets-src/hidden/src/sNN_a.png     원본 그림        (없으면 sNN_a.master.webp 사용)
  assets-src/hidden/src/sNN_raw.png   AI가 고친 그림   (raws 목록으로 여러 장 가능)
  public/static/hidden/sNN/a.rN.webp  게임용 위 그림 (간판 글자 합성됨)
  public/static/hidden/sNN/b.rN.webp  게임용 아래 그림 (고른 차이만 붙임)
  public/static/hidden/sNN/i-<id>.rN.webp  숨은 물건 미리보기 (160px)
  public/static/hidden/scenes.json    전체 목록 (게임이 읽음)

그림을 바꿀 때: src/ 의 PNG 교체 → 설정의 상자 좌표 수정 → rev 1 올림 → 이 스크립트 실행.
장면을 잠시 빼려면 설정의 enabled 를 false 로.

사용법: python3 scripts/hidden_build.py [s11 s12 ...]   (인자 없으면 전체)
점검에 실패하면 종료 코드 1.
"""
import json, os, sys, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

W, H = 1168, 880
ROOT = 'assets-src/hidden'
SRC = f'{ROOT}/src'
CFG = f'{ROOT}/scenes'
OUT = 'public/static/hidden'
REVIEW = '/tmp/hidden_review'
FONT_DIR = '/usr/share/fonts/truetype/nanum'
CHAPTERS = {1: '우리 집', 2: '우리 동네', 3: '장보기와 외식', 4: '계절과 명절', 5: '나들이와 건강', 6: '국내 여행'}


def font(name, size):
    return ImageFont.truetype(f'{FONT_DIR}/{name}.ttf', size)


def load(name):
    p = f'{SRC}/{name}.png'
    if not os.path.exists(p):
        p = f'{SRC}/{name}.master.webp'
    return Image.open(p).convert('RGB')


def norm(b):
    x0, y0, x1, y1 = b
    return dict(box=[int(v) for v in b], cx=round((x0 + x1) / 2 / W, 4), cy=round((y0 + y1) / 2 / H, 4),
                rx=round((x1 - x0) / 2 / W, 4), ry=round((y1 - y0) / 2 / H, 4))


def diff_mask(d, box):
    x0, y0, x1, y1 = box
    sub = np.zeros(d.shape, bool)
    sub[y0:y1, x0:x1] = d[y0:y1, x0:x1] > 40
    sub = ndimage.binary_closing(sub, iterations=4)
    sub = ndimage.binary_fill_holes(sub)
    sub = ndimage.binary_dilation(sub, iterations=5)
    lim = np.zeros(d.shape, bool)
    lim[max(0, y0 - 6):y1 + 6, max(0, x0 - 6):x1 + 6] = True
    return sub & lim


def inter(a, b):
    w = min(a[2], b[2]) - max(a[0], b[0]); h = min(a[3], b[3]) - max(a[1], b[1])
    return max(0, w) * max(0, h)


def area(b):
    return (b[2] - b[0]) * (b[3] - b[1])


# ------------------------------------------------------------------ 간판·광고 글자 합성
def fit(draw, text, fname, maxw, maxh, start):
    s = start
    while s > 8:
        f = font(fname, s)
        l, t, r, b = draw.textbbox((0, 0), text, font=f)
        if r - l <= maxw and b - t <= maxh:
            return f, (r - l, b - t, l, t)
        s -= 1
    f = font(fname, 8)
    l, t, r, b = draw.textbbox((0, 0), text, font=f)
    return f, (r - l, b - t, l, t)


def draw_lines(d, box, lines, pad=6, gap=4):
    """lines: [(text, font, size, color)] 위→아래, 상자 안 가운데 정렬"""
    x0, y0, x1, y1 = box
    iw = x1 - x0 - pad * 2; ih = y1 - y0 - pad * 2
    rendered = []
    for (txt, fname, size, col) in lines:
        f, (tw, th, ox, oy) = fit(d, txt, fname, iw, ih, size)
        rendered.append((txt, f, tw, th, ox, oy, col))
    total = sum(r[3] for r in rendered) + gap * (len(rendered) - 1)
    y = y0 + pad + (ih - total) / 2
    for (txt, f, tw, th, ox, oy, col) in rendered:
        d.text((x0 + pad + (iw - tw) / 2 - ox, y - oy), txt, font=f, fill=col)
        y += th + gap


def sign_onebrain_board(im, s):
    """가로 간판: 원브레인센터 (+작은 부제)"""
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = s['box']
    fg = tuple(s.get('fg', (255, 255, 255)))
    h = y1 - y0
    main, (tw, th, ox, oy) = fit(d, '원브레인센터', 'NanumSquareRoundEB', (x1 - x0) * 0.62, h * 0.62, int(h * 0.7))
    sub = s.get('sub')
    # 왼쪽 작은 뇌 무늬 동그라미
    r = int(h * 0.28); cx = x0 + int(h * 0.55); cy = (y0 + y1) // 2
    total = r * 2 + 12 + tw
    if sub:
        sf, (sw, sh, sox, soy) = fit(d, sub, 'NanumSquareRoundB', (x1 - x0) * 0.3, h * 0.36, int(h * 0.34))
        total += 18 + sw
    sx = x0 + ((x1 - x0) - total) / 2
    cx = int(sx + r)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=fg, width=max(2, r // 5))
    d.line((cx, cy - r + 3, cx, cy + r - 3), fill=fg, width=max(2, r // 6))
    d.arc((cx - r // 2 - 2, cy - r // 2, cx + 2, cy + r // 2), 90, 270, fill=fg, width=max(2, r // 7))
    d.arc((cx - 2, cy - r // 2, cx + r // 2 + 2, cy + r // 2), 270, 90, fill=fg, width=max(2, r // 7))
    tx = sx + r * 2 + 12
    d.text((tx - ox, cy - th / 2 - oy), '원브레인센터', font=main, fill=fg)
    if sub:
        lx = tx + tw + 9
        d.line((lx, cy - h * 0.22, lx, cy + h * 0.22), fill=fg, width=2)
        d.text((lx + 9 - sox, cy - sh / 2 - soy), sub, font=sf, fill=fg)


def sign_onebrain_poster(im, s):
    """세로 광고판: 원브레인센터 두뇌 건강·명상"""
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = s['box']; p = s.get('inset', 6)
    bx = (x0 + p, y0 + p, x1 - p, y1 - p)
    d.rectangle(bx, fill=(228, 244, 240))
    w = bx[2] - bx[0]; h = bx[3] - bx[1]
    # 위쪽 그림: 명상하는 사람 (머리 + 앉은 몸)
    cx = (bx[0] + bx[2]) // 2; top = bx[1] + int(h * 0.08)
    hr = int(w * 0.11)
    d.ellipse((cx - int(w * 0.3), top, cx + int(w * 0.3), top + int(w * 0.6)), fill=(196, 230, 222))
    d.ellipse((cx - hr, top + int(w * 0.1), cx + hr, top + int(w * 0.1) + hr * 2), fill=(51, 126, 139))
    by = top + int(w * 0.1) + hr * 2 + 3
    d.polygon([(cx, by), (cx - int(w * 0.24), by + int(w * 0.3)), (cx + int(w * 0.24), by + int(w * 0.3))], fill=(51, 126, 139))
    d.rounded_rectangle((cx - int(w * 0.3), by + int(w * 0.24), cx + int(w * 0.3), by + int(w * 0.34)), radius=4, fill=(51, 126, 139))
    ty = by + int(w * 0.42)
    draw_lines(d, (bx[0], ty, bx[2], bx[3] - int(h * 0.04)),
               [('원브레인', 'NanumSquareRoundEB', 30, (34, 98, 110)), ('센터', 'NanumSquareRoundEB', 30, (34, 98, 110)),
                ('두뇌 건강 · 명상', 'NanumSquareRoundB', 14, (70, 80, 90))], pad=4, gap=5)


def sign_youtube_poster(im, s):
    """세로 광고판: 최정미의 뇌과학 유튜브 채널"""
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = s['box']; p = s.get('inset', 6)
    bx = (x0 + p, y0 + p, x1 - p, y1 - p)
    d.rectangle(bx, fill=(255, 250, 240))
    w = bx[2] - bx[0]; h = bx[3] - bx[1]
    cx = (bx[0] + bx[2]) // 2; top = bx[1] + int(h * 0.09)
    bw = int(w * 0.62); bh = int(bw * 0.7)
    d.rounded_rectangle((cx - bw // 2, top, cx + bw // 2, top + bh), radius=bh // 4, fill=(230, 50, 45))
    tr = bh // 4
    d.polygon([(cx - tr + 3, top + bh // 2 - tr), (cx - tr + 3, top + bh // 2 + tr), (cx + tr + 3, top + bh // 2)], fill=(255, 255, 255))
    ty = top + bh + int(h * 0.06)
    draw_lines(d, (bx[0], ty, bx[2], bx[3] - int(h * 0.2)),
               [('최정미의', 'NanumSquareRoundEB', 26, (40, 40, 48)), ('뇌과학', 'NanumSquareRoundEB', 30, (40, 40, 48)),
                ('유튜브 채널', 'NanumSquareRoundB', 14, (90, 90, 96))], pad=3, gap=6)
    # 아래 '구독' 단추
    sb = (cx - int(w * 0.32), bx[3] - int(h * 0.15), cx + int(w * 0.32), bx[3] - int(h * 0.05))
    d.rounded_rectangle(sb, radius=(sb[3] - sb[1]) // 2, fill=(230, 50, 45))
    draw_lines(d, sb, [('구독하기', 'NanumSquareRoundB', 14, (255, 255, 255))], pad=2)


def sign_text(im, s):
    """일반 글자 간판: lines 그대로"""
    d = ImageDraw.Draw(im)
    if s.get('bg'):
        d.rectangle(s['box'], fill=tuple(s['bg']))
    draw_lines(d, s['box'], [(t, s.get('font', 'NanumSquareRoundEB'), s.get('size', 40), tuple(s.get('fg', (255, 255, 255))))
                             for t in s['lines']], pad=s.get('pad', 6))


def sign_youtube_tv(im, s):
    """벽 TV 화면: 최정미의 뇌과학 유튜브 영상"""
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = s['box']; p = s.get('inset', 3)
    bx = (x0 + p, y0 + p, x1 - p, y1 - p)
    w = bx[2] - bx[0]; h = bx[3] - bx[1]
    d.rectangle(bx, fill=(250, 250, 252))
    # 왼쪽: 영상 썸네일 (진한 청록 바탕 + 뇌 그림 + 재생 단추)
    tw = int(w * 0.46); th = int(h * 0.78); tx = bx[0] + int(w * 0.04); ty = bx[1] + (h - th) // 2
    d.rounded_rectangle((tx, ty, tx + tw, ty + th), radius=6, fill=(38, 92, 112))
    cx = tx + tw // 2; cy = ty + th // 2; r = int(min(tw, th) * 0.3)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(255, 214, 120), width=3)
    d.line((cx, cy - r + 4, cx, cy + r - 4), fill=(255, 214, 120), width=3)
    d.arc((cx - r // 2 - 3, cy - r // 2, cx + 3, cy + r // 2), 90, 270, fill=(255, 214, 120), width=3)
    d.arc((cx - 3, cy - r // 2, cx + r // 2 + 3, cy + r // 2), 270, 90, fill=(255, 214, 120), width=3)
    pb = int(r * 0.9); px_ = tx + tw - pb - 6; py_ = ty + th - int(pb * 0.75) - 6
    d.rounded_rectangle((px_, py_, px_ + pb, py_ + int(pb * 0.7)), radius=5, fill=(230, 50, 45))
    tr = int(pb * 0.2); mx = px_ + pb // 2; my = py_ + int(pb * 0.35)
    d.polygon([(mx - tr + 2, my - tr), (mx - tr + 2, my + tr), (mx + tr + 2, my)], fill='white')
    # 오른쪽: 채널 이름
    rx0 = tx + tw + int(w * 0.04)
    draw_lines(d, (rx0, bx[1] + int(h * 0.08), bx[2] - int(w * 0.03), bx[3] - int(h * 0.3)),
               [('최정미의', 'NanumSquareRoundEB', 30, (40, 40, 48)), ('뇌과학', 'NanumSquareRoundEB', 34, (40, 40, 48))], pad=2, gap=6)
    sb = (rx0 + 4, bx[3] - int(h * 0.26), bx[2] - int(w * 0.05), bx[3] - int(h * 0.1))
    d.rounded_rectangle(sb, radius=(sb[3] - sb[1]) // 2, fill=(230, 50, 45))
    draw_lines(d, sb, [('유튜브 구독', 'NanumSquareRoundB', 16, (255, 255, 255))], pad=2)


SIGNS = dict(onebrain_board=sign_onebrain_board, onebrain_poster=sign_onebrain_poster,
             youtube_poster=sign_youtube_poster, youtube_tv=sign_youtube_tv, text=sign_text)


def apply_signs(im, signs):
    im = im.copy()
    for s in signs:
        SIGNS[s['type']](im, s)
    return im


# ------------------------------------------------------------------ 빌드 + 점검
def build_scene(cfg):
    sid = cfg['id']; rev = cfg.get('rev', 1)
    errs, warns = [], []
    A0 = load(f'{sid}_a')
    if A0.size != (W, H):
        errs.append(f'원본 크기 {A0.size} ≠ {W}x{H}')
        return None, errs, warns
    raws = []
    for k, rn in enumerate(cfg.get('raws', [f'{sid}_raw'])):
        R = load(rn)
        sh = cfg.get('shifts', [cfg.get('shift', [0, 0])] * 9)[k]
        Rn = np.asarray(R)
        if sh != [0, 0]:
            Rn = np.roll(Rn, (sh[1], sh[0]), axis=(0, 1))
        raws.append(Rn.astype(int))
    An0 = np.asarray(A0).astype(int)
    A = apply_signs(A0, cfg.get('signs', []))
    An = np.asarray(A).astype(int)
    Bn = An.copy().astype(float)
    diffs = []
    for df in cfg['diffs']:
        R = raws[df.get('raw', 0)]
        d = np.abs(An0 - R).sum(2)
        box = df['box']
        m = diff_mask(d, box)
        ys, xs = np.where(m)
        if len(xs) < 200:
            errs.append(f"차이 '{df['name']}' 변화 거의 없음 ({len(xs)}px)")
            tb = box
        else:
            tb = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        mk = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.5))).astype(float)[..., None] / 255
        Bn = Bn * (1 - mk) + R * mk
        diffs.append(dict(id=df['id'], name=df['name'], kind=df['kind'], **norm(tb)))
    Bn = np.clip(Bn.round(), 0, 255).astype(int)
    B = Image.fromarray(Bn.astype('uint8'))

    # ① 고른 차이 영역 밖 변화 = 0px
    changed = np.abs(An - Bn).sum(2) > 24
    allowed = np.zeros(changed.shape, bool)
    for df in diffs:
        x0, y0, x1, y1 = df['box']; allowed[max(0, y0 - 10):y1 + 10, max(0, x0 - 10):x1 + 10] = True
    stray = int((changed & ~allowed).sum())
    if stray:
        errs.append(f'영역 밖 변화 {stray}px')
    # ② 차이가 눈에 보이는지
    for df in diffs:
        x0, y0, x1, y1 = df['box']
        df['px'] = int((np.abs(An - Bn).sum(2)[y0:y1, x0:x1] > 60).sum())
        if df['px'] < 600:
            warns.append(f"차이 '{df['name']}' 작음 ({df['px']}px)")
        if min(x1 - x0, y1 - y0) < 28:
            warns.append(f"차이 '{df['name']}' 한 변이 {min(x1 - x0, y1 - y0)}px (게임에서 누름 범위 넓힘)")
    if len(diffs) < 5:
        errs.append(f'차이 {len(diffs)}곳 (5곳 필요)')
    # ③ 차이끼리 겹침
    for i in range(len(diffs)):
        for j in range(i + 1, len(diffs)):
            a, b = diffs[i]['box'], diffs[j]['box']
            if inter(a, b) > 0.2 * min(area(a), area(b)):
                warns.append(f"차이 겹침: {diffs[i]['name']} / {diffs[j]['name']}")
    # ④ 숨은 물건
    items = cfg['items']
    if len(items) < 8:
        errs.append(f'숨은 물건 {len(items)}개 (8개 필요)')
    for it in items:
        x0, y0, x1, y1 = it['box']
        if x0 < 0 or y0 < 0 or x1 > W or y1 > H or x1 <= x0 or y1 <= y0:
            errs.append(f"물건 '{it['name']}' 상자 오류 {it['box']}")
        elif min(x1 - x0, y1 - y0) < 22:
            warns.append(f"물건 '{it['name']}' 작음 {x1 - x0}x{y1 - y0}")
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            a, b = items[i]['box'], items[j]['box']
            if inter(a, b) > 0.3 * min(area(a), area(b)):
                warns.append(f"물건 겹침: {items[i]['name']} / {items[j]['name']}")
    # ⑤ 까꿍이 자리: 화면 안, 차이·물건·간판과 안 겹침 (반지름 34px)
    kx, ky = cfg['kk']; kr = 34
    kb = (kx - kr, ky - kr, kx + kr, ky + kr)
    if not (kr <= kx <= W - kr and kr <= ky <= H - kr):
        errs.append(f'까꿍이 화면 밖 {cfg["kk"]}')
    for df in diffs:
        if inter(kb, df['box']):
            errs.append(f"까꿍이가 차이 '{df['name']}'와 겹침")
    for it in items:
        if inter(kb, it['box']):
            errs.append(f"까꿍이가 물건 '{it['name']}'와 겹침")
    # ⑥ 간판이 차이와 겹치면 안 됨
    for s in cfg.get('signs', []):
        for df in diffs:
            if inter(s['box'], df['box']):
                errs.append(f"간판과 차이 '{df['name']}' 겹침")
        if inter(kb, s['box']):
            errs.append('까꿍이가 간판과 겹침')

    # 저장
    od = f'{OUT}/{sid}'
    os.makedirs(od, exist_ok=True)
    for f in glob.glob(f'{od}/*.webp'):
        os.remove(f)
    A.save(f'{od}/a.r{rev}.webp', quality=84, method=6)
    B.save(f'{od}/b.r{rev}.webp', quality=84, method=6)
    # 지도 화면용 작은 그림 (360x270)
    T = A.copy(); T.thumbnail((360, 270)); T.save(f'{od}/t.r{rev}.webp', quality=76, method=6)
    for nm in ('a', 'b'):
        kb_ = os.path.getsize(f'{od}/{nm}.r{rev}.webp') // 1024
        if not 40 <= kb_ <= 200:
            warns.append(f'{nm} 파일 크기 {kb_}KB')
    item_out = []
    for it in items:
        x0, y0, x1, y1 = it['box']; p = 8
        c = A.crop((max(0, x0 - p), max(0, y0 - p), min(W, x1 + p), min(H, y1 + p)))
        c.thumbnail((150, 150))
        t = Image.new('RGB', (160, 160), (255, 255, 255)); t.paste(c, ((160 - c.width) // 2, (160 - c.height) // 2))
        t.save(f"{od}/i-{it['id']}.r{rev}.webp", quality=82)
        item_out.append(dict(id=it['id'], name=it['name'], thumb=f"{sid}/i-{it['id']}.r{rev}.webp", **norm(it['box'])))
    # 원본 보관용 master (PNG가 있을 때만 새로 씀)
    for nm in [f'{sid}_a'] + cfg.get('raws', [f'{sid}_raw']):
        if os.path.exists(f'{SRC}/{nm}.png'):
            Image.open(f'{SRC}/{nm}.png').convert('RGB').save(f'{SRC}/{nm}.master.webp', quality=96, method=6)

    scene = dict(id=sid, no=cfg['no'], chapter=cfg['chapter'], chapterName=CHAPTERS.get(cfg['chapter'], ''), title=cfg['title'],
                 rev=rev, a=f'{sid}/a.r{rev}.webp', b=f'{sid}/b.r{rev}.webp', thumb=f'{sid}/t.r{rev}.webp', diffs=diffs,
                 spareDiffs=[dict(id=s_['id'], name=s_['name'], kind=s_['kind'], **norm(s_['box'])) for s_ in cfg.get('spare', [])],
                 items=item_out, kk=dict(x=round(kx / W, 4), y=round(ky / H, 4)),
                 brand=bool(cfg.get('signs')))
    review(cfg, A, B, diffs, items, scene)
    return scene, errs, warns


def review(cfg, A, B, diffs, items, scene):
    os.makedirs(REVIEW, exist_ok=True)
    f = font('NanumSquareRoundB', 18)
    a = A.copy(); b = B.copy(); da = ImageDraw.Draw(a); db = ImageDraw.Draw(b)
    for k, it in enumerate(items):
        da.rectangle(it['box'], outline=(0, 120, 255), width=3)
        da.rectangle((it['box'][0], it['box'][1] - 22, it['box'][0] + 14 + 13 * len(it['name']), it['box'][1]), fill=(0, 120, 255))
        da.text((it['box'][0] + 4, it['box'][1] - 21), it['name'], font=f, fill='white')
    for k, df in enumerate(diffs):
        x0, y0, x1, y1 = df['box']
        db.ellipse((x0 - 8, y0 - 8, x1 + 8, y1 + 8), outline=(255, 30, 30), width=4)
        db.text((x0, max(0, y0 - 26)), f"{k + 1}.{df['name']}", font=f, fill=(255, 30, 30), stroke_width=3, stroke_fill='white')
    kx, ky = cfg['kk']
    for im in (a, b):
        d = ImageDraw.Draw(im)
        d.ellipse((kx - 34, ky - 34, kx + 34, ky + 34), outline=(255, 160, 0), width=4)
        d.text((kx - 22, ky - 10), '까꿍', font=f, fill=(255, 140, 0))
    sheet = Image.new('RGB', (W * 2 + 30, H + 60), (235, 238, 244))
    sheet.paste(a, (10, 50)); sheet.paste(b, (W + 20, 50))
    ImageDraw.Draw(sheet).text((12, 12), f"{cfg['id']} {cfg['title']}  — 왼쪽: 숨은 물건(파랑)·까꿍이(주황) / 오른쪽: 틀린 곳(빨강)",
                               font=font('NanumSquareRoundB', 26), fill=(30, 30, 40))
    sheet.save(f"{REVIEW}/{cfg['id']}.jpg", quality=80)


def main():
    want = set(sys.argv[1:])
    cfgs = [json.load(open(p)) for p in sorted(glob.glob(f'{CFG}/s*.json'))]
    built = {}
    man_path = f'{OUT}/scenes.json'
    if os.path.exists(man_path):
        for s in json.load(open(man_path)).get('scenes', []):
            built[s['id']] = s
    fail = False
    for cfg in cfgs:
        if want and cfg['id'] not in want:
            continue
        if not cfg.get('enabled', True):
            built.pop(cfg['id'], None)
            print(f"{cfg['id']} 꺼짐 (enabled=false)")
            continue
        scene, errs, warns = build_scene(cfg)
        status = 'OK ' if not errs else 'ERR'
        if errs:
            fail = True
        if scene:
            built[cfg['id']] = scene
        mn = min((d['px'] for d in scene['diffs']), default=0) if scene else 0
        print(f"{status} {cfg['id']} {cfg['title']}: 차이 {len(cfg['diffs'])}곳, 물건 {len(cfg['items'])}개, 최소 변화 {mn}px")
        for e in errs:
            print('   ✗', e)
        for w in warns:
            print('   △', w)
    enabled = {c['id'] for c in cfgs if c.get('enabled', True)}
    scenes = sorted([s for k, s in built.items() if k in enabled], key=lambda s: s['no'])
    json.dump(dict(version=2, imageW=W, imageH=H, base='/static/hidden/', scenes=scenes),
              open(man_path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'scenes.json: {len(scenes)}장면')
    sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
