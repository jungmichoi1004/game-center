# v31 문제 은행 DSL → content/bank.json (기존 4단계 46문제는 그대로 두고 뒤에 붙임)
import json, sys, glob, os, re
ROOT = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(ROOT, 'content/bank.json')
d = json.load(open(P))
keep = [q for q in d['questions'] if not q.get('_v31')]
keep = [q for q in keep if q['review'][0]['note'].startswith('4단계')]
REFS = {}
for l in open(os.path.join(HERE, 'refs.txt')):
    if '=' in l: k, v = l.strip().split('=', 1); REFS[k] = v
FIELD = {'B': ('불교', 'BUD'), 'M': ('명상', 'MED'), 'N': ('뇌과학', 'NEU'), 'I': ('융합', 'INT')}
FIELD2 = {'불교': 'BUD', '명상': 'MED', '뇌과학': 'NEU', '융합': 'INT'}
num = {}
for q in keep:
    p = q['id'][2:5]; num[p] = max(num.get(p, 0), int(q['id'][-3:]))
def nid(p):
    num[p] = num.get(p, 0) + 1; return f'B-{p}-{num[p]:03d}'
REV = [{'by': 'claude(작성·체크리스트 자체검토)', 'date': '2026-12-17', 'note': '6단계(v31) 문제 은행 확장 초안. 전문가 검수 전 — 운영 출제 안 됨'}]
def refs(keys):
    out = []
    for k in keys.split(','):
        for t in REFS[k.strip()].split(' ;; '): out.append({'t': t})
    return out
def base(concept, field, topic, level, typ, q, choices, answer, why, explain, hints, rf):
    return {'id': nid(FIELD2[field]), 'concept': concept, 'field': field, 'topic': topic, 'level': level, 'type': typ,
            'q': q, 'choices': choices, 'answer': answer, 'why': why, 'explain': explain, 'hints': hints,
            'refs': rf, 'status': 'ai_draft', 'version': 1, 'review': REV}
out = []
for f in sorted(glob.glob(os.path.join(HERE, 'bank_*.txt'))):
    for ln, l in enumerate(open(f), 1):
        l = l.strip()
        if not l or l.startswith('#'): continue
        c = l.split('|')
        assert len(c) == 14, (f, ln, len(c), l[:40])
        concept, fc, topic, level, q, right, w1, w2, w3, h1, explain, rk, oxt, oxf = c
        field = FIELD[fc][0]; level = int(level); rf = refs(rk)
        ws = [w.split('~') for w in (w1, w2, w3)]
        assert all(len(w) == 2 for w in ws), (f, ln)
        h2 = f'「{topic}」에서 배운 핵심을 떠올려 보세요.'
        norm = lambda x: re.sub(r'[()"\'·\s]', '', x)
        if norm(right)[:6] and norm(right)[:6] in norm(h2) or norm(right)[:6] in norm(h1): h2 = '보기마다 왜 아닌지 하나씩 따져 보세요.'
        assert norm(right)[:6] not in norm(h1), (f, ln, 'hint1 exposes answer')
        out.append(base(concept, field, topic, level + 1 if level < 5 else 5, 'choice', q, [right] + [w[0] for w in ws], 0, [''] + [w[1] for w in ws], explain, [h1, h2], rf))
        out.append(base(concept, field, topic, max(1, level - 1) if level > 1 else 1, 'ox', oxt, ['맞습니다', '아닙니다'], 0,
                        ['', '이 문장은 바른 설명입니다. 해설을 살펴보세요.'], explain, [f'{topic}에 관한 문장입니다.', '해설에 나온 핵심어를 떠올려 보세요.'], rf))
        fs, fw = oxf.split('~')
        out.append(base(concept, field, topic, level, 'ox', fs, ['맞습니다', '아닙니다'], 1, [fw, ''], explain,
                        [f'{topic}에 관한 문장입니다.', '어느 낱말이 틀렸는지 찾아보세요.'], rf))
# 가르침 문제(T12~)를 같은 개념 문제로 은행에 함께 넣음
T = json.load(open(os.path.join(ROOT, 'content/teachings.json')))
TN = T['teachers']
for t in T['teachings']:
    if int(t['id'][1:]) <= 11: continue
    qq = t['question']; ch = qq['choices']; field = t['field']
    if any(x['q'] == qq['q'] for x in keep + out): continue
    name = TN[t['teacher']]['name']
    h1 = f'{name}의 가르침 「{t["title"]}」{"을" if (ord(t["title"][-1])-0xAC00)%28 else "를"} 떠올려 보세요.'
    if len(h1) > 60: h1 = f'「{t["title"]}」 가르침을 떠올려 보세요.'
    nm = lambda x: re.sub(r'[()"\'·\s]', '', x)
    if nm(ch[0])[:6] in nm(h1): h1 = f'{name}이 길에서 들려준 이야기를 떠올려 보세요.'
    h2 = '가르침의 마지막 정리 말에 답이 있습니다.'
    ex = qq['explain']
    if len(ex) < 30: ex = ex + ' ' + t['summary']
    ex = ex[:220]
    why = [''] + [f'「{t["title"]}」 가르침의 뜻과 맞지 않습니다.' for _ in ch[1:]]
    item = base(t['concepts'][0], field, t['title'].split(' — ')[0][:20], min(5, t['level'] + 1), 'choice', qq['q'], ch, 0, why, ex, [h1, h2], [{'t': r} for r in t['refs']])
    item['teaching'] = t['id']
    out.append(item)
d['questions'] = keep + out
d['note'] = d['note'].split(' v31')[0] + f' v31 6단계: 문제 은행 {len(d["questions"])}개(가르침 문제 {sum(1 for q in out if q.get("teaching"))}개 포함, teaching 필드는 원래 가르침 id). 모두 ai_draft.'
open(P, 'w').write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')
print('bank', len(d['questions']), 'new', len(out))
