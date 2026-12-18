"""v27.1 세계별 문지기: ai-art/keepers/keeper_{id}_bow.webp(정면, 서 있다 → 합장 → 허리 굽혀 답례 → 일어남, 8장 4x2, 초록 배경)
→ public/assets/kbow_{id}.webp + client/keepers.json(그림 설정).
쓰는 법: GATE_AI=/mnt/project-files/gate-v8/ai-art python3 assets-src/build_keepers.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_child import atlas, RAW, CLIENT

IDS = ['oldmonk', 'wanderer', 'nun', 'beggar', 'lantern', 'woodcutter', 'seonmonk', 'danho', 'bosal', 'gangbaek', 'seonsa']
if __name__ == '__main__':
    out = {}
    for k in IDS:
        src = f'{RAW}/keepers/keeper_{k}_bow.webp'
        if not os.path.exists(src): continue
        out[k] = atlas(f'kbow_{k}', src, fps=2.4, ref_n=1)
    json.dump(out, open(os.path.join(CLIENT, 'keepers.json'), 'w'), indent=1)
    print('keepers', list(out))
