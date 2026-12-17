# v31 가르침 DSL → content/teachings.json (기존 T01~T11 은 그대로 두고 뒤에 붙임)
import json, sys, glob, re, os
ROOT = sys.argv[1]
P = os.path.join(ROOT, 'content/teachings.json')
d = json.load(open(P))
keep = [t for t in d['teachings'] if int(t['id'][1:]) <= 11]
def josa(w, a, b):
    c = w[-1]
    if '가' <= c <= '힣': return b if (ord(c) - 0xAC00) % 28 else a
    return a
out = []
for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__), 'teach_*.txt'))):
    for blk in open(f).read().strip().split('\n\n'):
        L = [l.strip() for l in blk.strip().split('\n') if l.strip() and not l.startswith('#')]
        if not L: continue
        h = [x.strip() for x in L[0][1:].split('|')]
        tid, title, teacher, field, worlds, concepts, kind, level = h[:8]
        season = h[8] if len(h) > 8 and h[8] else None
        tod = h[9] if len(h) > 9 and h[9] else None
        t = {'id': tid, 'title': title, 'teacher': teacher, 'field': field,
             'worlds': [int(x) for x in worlds.split(',')], 'concepts': [c.strip() for c in concepts.split(',')],
             'kind': kind, 'level': int(level)}
        if season: t['season'] = season
        if tod: t['tod'] = tod
        t['invite'] = f"길에서 이렇게 만난 것도 인연이오. 잠시 함께 앉아 「{title}」{josa(title, '를', '을')} 배워 보겠소?"
        t['solo'] = f"홀로 걷는 수행자여, 잠시 쉬며 「{title}」{josa(title, '를', '을')} 함께 생각해 보겠소?"
        lines = []
        for l in L[1:]:
            if l.startswith('special:'): t['special'] = l[8:].strip()
            elif l.startswith('- '): lines.append(l[2:].strip())
            elif l.startswith('= '): t['summary'] = l[2:].strip()
            elif l.startswith('& '): t['refs'] = [r.strip() for r in l[2:].split(';;')]
            elif l.startswith('? '):
                q = [x.strip() for x in l[2:].split('|')]
                t['question'] = {'q': q[0], 'choices': q[1:5], 'answer': 0, 'explain': q[5]}
            else: raise SystemExit(f'모르는 줄 {tid}: {l}')
        t['lines'] = lines
        t['status'] = 'ai_draft'
        assert len(lines) >= 4, tid
        for k in ('summary', 'refs', 'question'): assert k in t, (tid, k)
        out.append(t)
ids = [t['id'] for t in keep + out]
assert len(ids) == len(set(ids)), 'id 중복'
d['teachings'] = keep + out
d['teachers'].update({
  'danho': {'name': '단호스님', 'role': '늘 웃는 선 수행자 단호스님', 'h': 1.7},
  'beggar': {'name': '걸인 노인', 'role': '길 위에서 사는 걸인 노인', 'h': 1.68},
})
d['note'] = d['note'].split(' v31')[0] + f" v31 6단계: 가르침 {len(d['teachings'])}개(T12~ 는 kind·level·season·tod·special 이 붙은 초안). 모두 ai_draft — 운영 전 전문가 검수 필요."
open(P, 'w').write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')
print('teachings', len(d['teachings']))
