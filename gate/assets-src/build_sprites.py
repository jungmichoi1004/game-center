"""녹색 배경 동작 영상 → 배경 제거 스프라이트 아틀라스 + 메타(JSON).
두 동작(걷기/합장)의 캐릭터 키를 같게 맞추고, 발 위치를 프레임 아래에 정렬한다."""
from PIL import Image
import numpy as np, subprocess, os, json, glob, shutil
RAW = os.environ.get('GATE_RAW', '/home/user/gate-src/raw')
OUT = '/home/user/gate-src'
CHAR_H = 440          # 아틀라스 안 캐릭터 키(px)
PAD = 10
CLIPS = {
  # name: (video, first frame, last frame, step, cols, fps)
  'walk':    ('walk_back.mp4', 85, 119, 2, 6, 24/2),
  'hapjang': ('hapjang_back.mp4', 8, 120, 4, 7, 24/4),
  'sit':     ('sit_back.mp4', 44, 120, 3, 7, 24/3),
  # 도인(문지기): 정면, 지팡이를 팔에 걸고 합장 → 허리 굽혀 인사 → 일어나 합장 유지 (v7)
  'keeper_bow': ('keeper_bow.mp4', 0, 120, 3, 7, 24/3),
}
def key(rgb):
    a = rgb.astype(np.float32); r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = g - np.maximum(r, b)
    al = np.clip(1 - (d - 22) / (60 - 22), 0, 1)
    mx = np.maximum(r, b); g2 = np.where(g > mx, mx + (g - mx) * 0.12, g)
    return np.dstack([r, g2, b, al * 255]).astype('uint8')
meta = {}
for name, (vid, f0, f1, step, cols, fps) in CLIPS.items():
    tmp = f'/tmp/frames_{name}'; shutil.rmtree(tmp, True); os.makedirs(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{RAW}/{vid}', '-vf',
                    f"select='between(n\\,{f0}\\,{f1})',setpts=N/TB", '-vsync', '0', f'{tmp}/%03d.png'], check=True)
    fs = sorted(glob.glob(f'{tmp}/*.png'))[::step]
    imgs = [key(np.array(Image.open(f).convert('RGB'))) for f in fs]
    tops, feet, cx = [], [], []
    for a in imgs:
        m = a[..., 3] > 128
        ys, xs = np.nonzero(m); feet.append(ys.max())
        band = m[:, 380:700]; rows = np.nonzero(band.sum(1) >= 20)[0]; tops.append(rows.min())
        hr = m[rows.min():rows.min() + 60, 380:700]; cx.append(380 + np.nonzero(hr)[1].mean())
    h_med = float(np.median(np.array(feet) - np.array(tops)))
    if name in ('hapjang', 'sit', 'keeper_bow'): h_med = float(np.median((np.array(feet) - np.array(tops))[:6]))  # 숙이기 전 선 자세 기준
    s = CHAR_H / h_med
    allm = np.zeros(imgs[0].shape[:2], bool)
    for a in imgs: allm |= a[..., 3] > 16
    ys, xs = np.nonzero(allm)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), max(feet)
    FW = int(np.ceil(((x1 - x0) * s + 2 * PAD) / 4) * 4); FH = int(np.ceil(((y1 - y0) * s + 2 * PAD) / 4) * 4)
    rows_n = int(np.ceil(len(imgs) / cols))
    atlas = Image.new('RGBA', (FW * cols, FH * rows_n), (0, 0, 0, 0))
    for i, a in enumerate(imgs):
        im = Image.fromarray(a, 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
        im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        fr = Image.new('RGBA', (FW, FH), (0, 0, 0, 0)); fr.paste(im, (PAD, FH - PAD - im.height))
        atlas.paste(fr, ((i % cols) * FW, (i // cols) * FH))
    atlas.save(f'{OUT}/{name}_atlas.png')
    ax = (float(np.median(cx)) - x0) * s + PAD
    meta[name] = dict(fw=FW, fh=FH, cols=cols, rows=rows_n, frames=len(imgs), fps=round(fps, 3),
                      anchorX=round(ax / FW, 4), feetY=round(PAD / FH, 4), charH=round(CHAR_H / FH, 4),
                      atlasW=FW * cols, atlasH=FH * rows_n)
    prev = Image.new('RGBA', atlas.size, (60, 90, 70, 255)); prev.alpha_composite(atlas)
    prev.convert('RGB').resize((atlas.width // 3, atlas.height // 3)).save(f'/tmp/{name}_prev.jpg')
    print(name, meta[name])
json.dump(meta, open(os.path.join(os.path.dirname(__file__), '..', 'client', 'sprites.json'), 'w'), indent=1)
