"""v33 아바타 기념사진: 아이·단호스님의 정면 전신 그림(초록 배경, 왼쪽 절반 = 정면) → public/assets/pose_{id}.webp
쓰는 법: GATE_AI=/mnt/project-files/gate-v8/ai-art python3 assets-src/build_selfie.py"""
import os, sys
import numpy as np
from scipy import ndimage
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_child import key, cut, save, RAW

# 게임 아이 id → 원본 그림(정면 + 뒷모습이 나란히 있는 그림은 왼쪽 절반만)
SRC = {'monk': 'monk.webp', 'tiger': 'tigergirl.webp', 'hiker': 'hikergirl.webp', 'scholar': 'scholar.webp',
       'island': 'islandgirl.webp', 'hanbok': 'girl.webp', 'traveler': 'boy.webp', 'runner': 'runner.webp',
       'nun': 'nun.webp', 'wood': 'woodboy.webp', 'kite': 'kiteboy.webp', 'bigmonk': 'bigmonk.webp',
       'danho': 'keepers/keeper_danho.webp'}
FULL = {'danho'}   # 한 사람만 그린 그림

def main():
    for k, f in SRC.items():
        im = key(f'{RAW}/{f}')
        if k not in FULL: im = im.crop((0, 0, im.width // 2, im.height))
        a = np.asarray(im)[..., 3] > 128
        lab, n = ndimage.label(a)
        if n > 1:   # 가장 큰 덩어리(사람) + 그 둘레만 남긴다(옆 그림 조각 제거)
            keep = ndimage.binary_dilation(lab == (np.argmax(ndimage.sum(a, lab, range(1, n + 1))) + 1), iterations=6)
            arr = np.asarray(im).copy(); arr[..., 3] = (arr[..., 3] * keep).astype('uint8'); im = Image.fromarray(arr, 'RGBA')
        save(cut(im), f'pose_{k}.webp', 720)

if __name__ == '__main__': main()

# 천불암 기념사진 배경(세로 900x1600): 노을 하늘 + 먼 연꽃 호수 산 + 천왕문(현판 「천불암」) + 이끼 돌바닥
def background():
    from PIL import ImageDraw, ImageFont
    W, H = 900, 1600
    c = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(c)
    for y in range(H):
        t = y / H; d.line([(0, y), (W, y)], fill=(int(250 - 40 * t), int(200 - 30 * t), int(150 - 20 * t), 255))
    def fit_h(im, h): return im.resize((int(im.width * h / im.height), h), Image.LANCZOS)
    bg = cut(key(f'{RAW}/world3/bg_far.webp')); bg = fit_h(bg, 1000); c.alpha_composite(bg, ((W - bg.width) // 2 - 100, 330))
    fl = Image.open(f'{RAW}/terrain/moss_stone.webp').convert('RGBA').resize((W, 520)); c.alpha_composite(fl, (0, H - 520))
    gate = cut(key(f'{RAW}/cheonwang.webp')); gate = fit_h(gate, 800); gd = ImageDraw.Draw(gate); gw, gh = gate.size
    px0, py0, px1, py1 = int(gw * 0.36), int(gh * 0.355), int(gw * 0.64), int(gh * 0.425)
    gd.rectangle([px0, py0, px1, py1], fill=(40, 28, 20), outline=(200, 150, 60), width=5)
    f = ImageFont.truetype(os.environ.get('GATE_FONT', '/tmp/NanumMyeongjo-ExtraBold.ttf'), int((py1 - py0) * 0.62))   # 나눔명조(OFL): raw.githubusercontent.com/google/fonts/main/ofl/nanummyeongjo/NanumMyeongjo-ExtraBold.ttf
    tw = gd.textlength('천불암', font=f); gd.text(((px0 + px1 - tw) / 2, py0 + (py1 - py0) * 0.14), '천불암', font=f, fill=(240, 200, 110))
    c.alpha_composite(gate, ((W - gw) // 2, 375))
    c.convert('RGB').save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'selfie_bg.webp'), 'WEBP', quality=82, method=6)
    print('selfie_bg.webp', os.path.getsize(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'selfie_bg.webp')) // 1024, 'KB')

if __name__ == '__main__': background()
