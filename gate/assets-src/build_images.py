"""불사의 문 0단계 — 이미지 자원 가공 스크립트.
원본(AI 생성 PNG)은 /home/user/gate-src/raw 에 있고, 결과 webp 는 gate/public/assets 로 출력한다.
원본 다운로드 주소는 assets-src/SOURCES.md 참고."""
from PIL import Image, ImageFilter
import numpy as np, os, sys
RAW = os.environ.get('GATE_RAW', '/home/user/gate-src/raw')
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
os.makedirs(OUT, exist_ok=True)

def bleed(im: Image.Image) -> Image.Image:
    """투명 픽셀의 RGB를 주변 색으로 채워 밉맵/필터링 시 검은 테두리(halo)를 막는다."""
    a = np.array(im.convert('RGBA')).astype(np.float32)
    al = a[..., 3:4] / 255.0
    pre = a[..., :3] * al
    acc = np.zeros_like(pre); wacc = np.zeros_like(al)
    for r in (2, 6, 16, 40):
        p = Image.fromarray(np.clip(pre, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))
        w = Image.fromarray((al[..., 0] * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))
        p = np.array(p).astype(np.float32); w = np.array(w).astype(np.float32)[..., None] / 255.0
        m = (wacc < 1e-3) & (w > 1e-3)
        acc = np.where(m, p / np.maximum(w, 1e-3), acc); wacc = np.where(m, 1.0, wacc)
    rgb = np.where(al > 0.02, a[..., :3], acc)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype('uint8'), 'RGBA')

def cut(im, thr=12, pad=4):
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

# 1) 하늘/원경 — 그대로(세로 1920 이하)
save(Image.open(f'{RAW}/sky.png').convert('RGB'), 'sky.webp', q=80, maxh=1920)

# 2) 길 텍스처(가운데 흙길) + 양옆 풀밭 텍스처
g = Image.open(f'{RAW}/ground.png').convert('RGB')
def vseam(im, k=128):
    # 위/아래 이음매 제거: 아래 k줄을 위쪽 k줄에 교차 혼합(높이는 k만큼 줄어듦)
    a = np.array(im).astype(np.float32); H = a.shape[0]
    out = a[:H - k].copy(); t = np.linspace(0, 1, k)[:, None, None]
    out[:k] = a[:k] * t + a[H - k:] * (1 - t)
    return Image.fromarray(out.clip(0, 255).astype('uint8'))
g = vseam(g)
save(g, 'path.webp', q=80, maxw=1024)
# 길 양옆 풀밭: 왼쪽/오른쪽 가장자리 띠(가운데 길과 맞닿는 열이 이어지도록 MirroredRepeat 로 사용)
save(g.crop((0, 0, 500, g.height)), 'grass_l.webp', q=78, maxh=1024)
save(g.crop((g.width - 500, 0, g.width, g.height)), 'grass_r.webp', q=78, maxh=1024)

# 3) 나무 컷아웃
for n in ('tree_pine', 'tree_cherry'):
    t = cut(bleed(Image.open(f'{RAW}/{n}.png')))
    save(t, f'{n}.webp', q=84, maxh=1024)

# 4) 소품 시트 3x2 분할
names = ['lantern', 'deer', 'lotus', 'rock', 'bush', 'fern']
p = bleed(Image.open(f'{RAW}/props.png'))
cw, ch = p.width // 3, p.height // 2
for i, n in enumerate(names):
    c = p.crop(((i % 3) * cw, (i // 3) * ch, (i % 3 + 1) * cw, (i // 3 + 1) * ch))
    save(cut(c), f'{n}.webp', q=84, maxh=512)

# 5) 동작 스프라이트 아틀라스(build_sprites.py 결과)
for n in ('walk', 'hapjang'):
    save(bleed(Image.open(f'/home/user/gate-src/{n}_atlas.png')), f'{n}.webp', q=86)

# 6) 타이틀 그림
save(Image.open(f'{RAW}/title.png').convert('RGB'), 'title.webp', q=80, maxh=1920)
