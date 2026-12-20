"""v27.1 절벽 오르기 동작: ai-art/{src}_climb.webp(뒤에서 본 오르기 8장 4x2, 초록 배경) → climb{_id}.webp + 설정.
팔을 머리 위로 뻗은 자세라 몸 전체 높이가 서 있을 때보다 크다 → 화면 키를 1.18배로(charH 를 나눔).
쓰는 법: GATE_AI=/mnt/project-files/gate-v8/ai-art python3 assets-src/build_climb.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_child import atlas, RAW, CLIENT
from build_chars import CHARS, SRC

if __name__ == '__main__':
    cp = os.path.join(CLIENT, 'chars.json'); chars = json.load(open(cp))
    sp = os.path.join(CLIENT, 'sprites.json'); sprites = json.load(open(sp))
    done = []
    for cid, _, _ in CHARS:
        src = f'{RAW}/{SRC[cid]}_climb.webp'
        if not os.path.exists(src): continue
        suf = '' if cid == 'monk' else f'_{cid}'
        m = atlas('climb', src, fps=4.0, out=f'climb{suf}.webp')
        m['charH'] = round(m['charH'] / 1.18, 4)
        if cid == 'monk': sprites['climb'] = m
        elif cid in chars['clips']: chars['clips'][cid]['climb'] = m
        done.append(cid)
    json.dump(sprites, open(sp, 'w'), indent=1)
    json.dump(chars, open(cp, 'w'), indent=1, ensure_ascii=False)
    print('climb', done)
