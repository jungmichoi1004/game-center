# v29 친구에게 묻기 공유 그림(카카오톡·링크 미리보기용 800x420 JPG): 먼 숲 + 일주문 + 노스님 합장
from PIL import Image, ImageDraw, ImageFilter
import os
A = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
W, H = 800, 420
bg = Image.new('RGB', (W, H))
d = ImageDraw.Draw(bg)
for y in range(H):  # 새벽 하늘
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(250 - 60 * t), int(236 - 40 * t), int(210 - 30 * t)))
far = Image.open(os.path.join(A, 'forest_far.webp')).convert('RGBA')
far = far.resize((W, int(far.height * W / far.width)))
bg.paste(far, (0, H - far.height + 40), far)
bg = bg.filter(ImageFilter.GaussianBlur(1.2)).convert('RGBA')
gate = Image.open(os.path.join(A, 'gate.webp')).convert('RGBA')
gh = 360; gate = gate.resize((int(gate.width * gh / gate.height), gh), Image.LANCZOS)
bg.alpha_composite(gate, ((W - gate.width) // 2 - 70, H - gh - 6))
k = Image.open(os.path.join(A, 'kbow_oldmonk.webp')).convert('RGBA')
fw, fh = k.width // 4, k.height // 2
mk = k.crop((fw * 3, 0, fw * 4, fh))
mh = 300; mk = mk.resize((int(mk.width * mh / mk.height), mh), Image.LANCZOS)
bg.alpha_composite(mk, (W - mk.width - 70, H - mh + 12))
bg.convert('RGB').save(os.path.join(A, 'share_card.jpg'), quality=86)
print('share_card.jpg', bg.size)
