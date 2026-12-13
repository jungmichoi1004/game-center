// 문제 콘텐츠 자동 점검: 형식·중복·길이·정답·상태. 실패하면 exit 1 (빌드 전에 실행)
import fs from 'node:fs'
import path from 'node:path'
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'content')
let fail = 0, n = 0
const bad = (id, m) => { fail++; console.log('FAIL', id, m) }
const FIELDS = ['불교', '명상', '뇌과학', '융합'], STATUS = ['ai_draft', 'ai_verified', 'expert_reviewed', 'retired']
const ids = new Set()
for (const f of fs.readdirSync(dir).filter(f => /^w\d+\.json$/.test(f))) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
  const qs = new Set()
  for (const q of d.questions) {
    n++
    if (!/^W\d+-\d{3}$/.test(q.id)) bad(q.id, 'id 형식')
    if (ids.has(q.id)) bad(q.id, 'id 중복'); ids.add(q.id)
    if (!q.concept || !/^[A-Z]+-[A-Z0-9-]+$/.test(q.concept)) bad(q.id, 'concept 형식')
    if (!FIELDS.includes(q.field)) bad(q.id, 'field')
    if (![1, 2, 3].includes(q.level)) bad(q.id, 'level')
    if (!STATUS.includes(q.status)) bad(q.id, 'status')
    if (!Number.isInteger(q.version) || q.version < 1) bad(q.id, 'version')
    if (!Array.isArray(q.review) || !q.review.length) bad(q.id, 'review 기록 없음')
    if (!Array.isArray(q.choices) || q.choices.length !== 4) bad(q.id, '보기 4개 아님')
    else {
      if (new Set(q.choices.map(c => c.replace(/\s/g, ''))).size !== 4) bad(q.id, '보기 중복')
      for (const c of q.choices) { if (c.length > 40) bad(q.id, `보기 너무 김(${c.length}): ${c}`); if (/모두|정답 없음|위의/.test(c)) bad(q.id, `'모두/없음' 류 보기 금지: ${c}`) }
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) bad(q.id, 'answer 범위')
    if (q.q.length > 80) bad(q.id, `문제 너무 김(${q.q.length})`)
    if (qs.has(q.q)) bad(q.id, '같은 문제 문장'); qs.add(q.q)
    if (!Array.isArray(q.hints) || q.hints.length !== 2 || q.hints.some(h => !h || h.length > 60)) bad(q.id, '힌트 2개(60자 이하) 필요')
    if (!q.explain || q.explain.length < 30 || q.explain.length > 180) bad(q.id, `해설 길이 ${q.explain?.length}`)
    if (!Array.isArray(q.refs) || !q.refs.length) bad(q.id, '참고자료 없음')
    // 힌트·문제에 정답 문구가 그대로 들어가면 안 됨
    const ans = q.choices[q.answer].replace(/[()"'·\s]/g, '').slice(0, 6)
    if (ans.length >= 3 && q.hints.some(h => h.replace(/[()"'·\s]/g, '').includes(ans))) bad(q.id, `힌트에 정답 노출: ${ans}`)
    // 단정 표현 경고(오답 보기 외의 곳)
    if (/반드시|100%|완전히 증명/.test(q.explain)) bad(q.id, '해설에 단정 표현')
  }
  const check = d.questions.filter(q => q.refs.some(r => r.check)).map(q => q.id)
  console.log(`${f}: ${d.questions.length}문제, 서지 추가확인 필요 ${check.length}개 (${check.join(', ')})`)
  const byF = {}; for (const q of d.questions) byF[q.field] = (byF[q.field] || 0) + 1
  const byL = {}; for (const q of d.questions) byL[q.level] = (byL[q.level] || 0) + 1
  console.log('  분야', JSON.stringify(byF), ' 난이도', JSON.stringify(byL))
}
console.log(fail ? `\n${fail} FAIL / ${n}문제` : `\nPASS ${n}문제 모두 형식 점검 통과`)
process.exit(fail ? 1 : 0)
