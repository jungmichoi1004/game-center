"""v27 세계별 땅·바위 무늬: ai-art/terrain/*.webp(1024, 이음매 없는 반복 무늬) → public/assets/t_*.webp (512)
징검돌(stepping_stone_cut)은 투명한 모서리를 돌 색으로 채워 원기둥 윗면·옆면에 쓴다."""
import os, sys
from PIL import Image
SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/gate-v8/ai-art/terrain'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
for n in ['cliff_rock', 'cave_rock', 'sand', 'snow', 'moss_stone', 'cloud_floor']:
    im = Image.open(os.path.join(SRC, n + '.webp')).convert('RGB').resize((512, 512), Image.LANCZOS)
    im.save(os.path.join(OUT, f't_{n}.webp'), quality=80, method=6)
st = Image.open(os.path.join(SRC, 'stepping_stone_cut.webp')).convert('RGBA')
bb = st.getbbox(); st = st.crop(bb).resize((256, 256), Image.LANCZOS)
bg = Image.new('RGBA', st.size, (128, 122, 112, 255)); bg.alpha_composite(st)
bg.convert('RGB').save(os.path.join(OUT, 't_stone.webp'), quality=82, method=6)
print('ok')
