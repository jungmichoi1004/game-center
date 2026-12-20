"""v34 길벗끼리 마주 보고 합장: 아이 12명의 앞모습 합장 8장(4x2) → public/assets/hapf_{id}.webp + client/front.json
원본: /mnt/project-files/gate-v8/ai-art/front/{id}_hapf.webp (각 아이의 원래 ChatGPT 대화에서 이어 그림, 녹색 배경)
쓰는 법: python3 assets-src/build_front.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_child import atlas, CLIENT
SRC = os.environ.get('GATE_FRONT', '/mnt/project-files/gate-v8/ai-art/front')
IDS = ['monk', 'tiger', 'hiker', 'scholar', 'island', 'hanbok', 'traveler', 'runner', 'nun', 'wood', 'kite', 'bigmonk']
path = os.path.join(CLIENT, 'front.json')
data = json.load(open(path)) if os.path.exists(path) else {}
for cid in IDS:
    f = f'{SRC}/{cid}_hapf.webp'
    if not os.path.exists(f): continue
    data[cid] = atlas('hapf', f, fps=2.6, ref_n=1, out=f'hapf_{cid}.webp')
    print(cid, data[cid]['fw'], data[cid]['fh'])
json.dump(data, open(path, 'w'), indent=1)
