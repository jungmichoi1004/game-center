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
// ── v29 전문 문제 은행(content/bank.json): 유형 4가지 · 난이도 1~5 · 보기마다 「왜 아닌가」 ──
{
  const d = JSON.parse(fs.readFileSync(path.join(dir, 'bank.json'), 'utf8'))
  const TYPES = ['choice', 'ox', 'multi', 'order'], qs = new Set()
  for (const q of d.questions) {
    n++
    const t = q.type
    if (!/^B-[A-Z]{3}-\d{3}$/.test(q.id)) bad(q.id, 'id 형식(B-XXX-000)')
    if (ids.has(q.id)) bad(q.id, 'id 중복'); ids.add(q.id)
    if (!q.concept || !/^[A-Z]+-[A-Z0-9-]+$/.test(q.concept)) bad(q.id, 'concept 형식')
    if (!FIELDS.includes(q.field)) bad(q.id, 'field')
    if (![1, 2, 3, 4, 5].includes(q.level)) bad(q.id, 'level 1~5')
    if (!TYPES.includes(t)) bad(q.id, 'type')
    if (!q.topic) bad(q.id, 'topic(세부 주제) 없음')
    if (!STATUS.includes(q.status)) bad(q.id, 'status')
    if (!Number.isInteger(q.version) || q.version < 1) bad(q.id, 'version')
    if (!Array.isArray(q.review) || !q.review.length) bad(q.id, 'review 기록 없음')
    const m = q.choices?.length
    if (t === 'ox') { if (m !== 2 || q.choices[0] !== '맞습니다' || q.choices[1] !== '아닙니다') bad(q.id, "ox 보기는 ['맞습니다','아닙니다']"); if (![0, 1].includes(q.answer)) bad(q.id, 'ox answer 0/1') }
    else if (m < 4 || m > 5) bad(q.id, '보기 4~5개')
    if (t === 'choice' && q.answer !== 0) bad(q.id, 'choice answer 는 0(보여 줄 때 섞음)')
    if (t === 'multi' && (!Array.isArray(q.answer) || q.answer.length < 2 || q.answer.length >= m || q.answer.some(i => !Number.isInteger(i) || i < 0 || i >= m))) bad(q.id, 'multi answer = 정답 자리 2개 이상, 보기 수보다 적게')
    if (t === 'order' && q.answer !== null) bad(q.id, 'order answer 는 null(보기를 바른 차례로 적음)')
    if (new Set(q.choices.map(c => c.replace(/\s/g, ''))).size !== m) bad(q.id, '보기 중복')
    for (const c of q.choices) { if (c.length > 48) bad(q.id, `보기 너무 김(${c.length}): ${c}`); if (/모두 맞|정답 없음|위의/.test(c)) bad(q.id, `'모두/없음' 류 보기 금지: ${c}`) }
    if (q.q.length > 90) bad(q.id, `문제 너무 김(${q.q.length})`)
    if (qs.has(q.q)) bad(q.id, '같은 문제 문장'); qs.add(q.q)
    if (!Array.isArray(q.hints) || q.hints.length !== 2 || q.hints.some(h => !h || h.length > 60)) bad(q.id, '힌트 2개(60자 이하) 필요')
    if (!q.explain || q.explain.length < 30 || q.explain.length > 220) bad(q.id, `해설 길이 ${q.explain?.length}`)
    if (!Array.isArray(q.refs) || !q.refs.length) bad(q.id, '참고자료 없음')
    // 오답 설명: choice·ox 는 정답 자리 빈 글, 나머지 자리는 설명. multi 는 정답이 아닌 자리에 설명
    if (t !== 'order') {
      if (!Array.isArray(q.why) || q.why.length !== m) bad(q.id, 'why 는 보기 수만큼')
      else q.why.forEach((w, i) => { const right = t === 'multi' ? q.answer.includes(i) : i === q.answer; if (right && w) bad(q.id, `정답 자리 why 는 빈 글(${i})`); if (!right && (!w || w.length < 8)) bad(q.id, `오답 ${i} 설명 없음`) })
    }
    if (q.choices.length && t === 'choice') { const ans = q.choices[0].replace(/[()"'·\s]/g, '').slice(0, 6); if (ans.length >= 3 && q.hints.some(h => h.replace(/[()"'·\s]/g, '').includes(ans))) bad(q.id, `힌트에 정답 노출: ${ans}`) }
    if (/100%|완전히 증명/.test(q.explain)) bad(q.id, '해설에 단정 표현')
  }
  const byF = {}, byL = {}, byT = {}, byS = {}
  for (const q of d.questions) { byF[q.field] = (byF[q.field] || 0) + 1; byL[q.level] = (byL[q.level] || 0) + 1; byT[q.type] = (byT[q.type] || 0) + 1; byS[q.status] = (byS[q.status] || 0) + 1 }
  console.log(`bank.json: ${d.questions.length}문제`); console.log('  분야', JSON.stringify(byF), ' 난이도', JSON.stringify(byL), ' 유형', JSON.stringify(byT), ' 상태', JSON.stringify(byS))
}
console.log(fail ? `\n${fail} FAIL / ${n}문제` : `\nPASS ${n}문제 모두 형식 점검 통과`)
process.exit(fail ? 1 : 0)
