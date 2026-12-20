// 도인 목소리용 글 다듬기 점검: 괄호 속 한자·영어를 빼서 같은 말이 두 번 읽히지 않는지
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..')
const r = await build({ entryPoints: [path.join(root, 'client/voice.ts')], bundle: true, format: 'esm', platform: 'neutral', write: false })
const { speechText, speechChunks } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'))
let fail = 0, n = 0
const bad = m => { fail++; console.log('FAIL', m) }
const eq = (a, b) => { n++; if (a !== b) bad(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`) }
eq(speechText('고(苦)와 멸(滅)'), '고와 멸')
eq(speechText('사띠(sati)는'), '사띠는')
eq(speechText('몸(身)·느낌(受)·마음(心)·법(法)'), '몸, 느낌, 마음, 법')
eq(speechText('뽑힌 사람만 본 것(선택 편향)'), '뽑힌 사람만 본 것(선택 편향)')
eq(speechChunks('하나입니다. 둘, 셋입니다.').length, 2)
eq(speechChunks('가'.repeat(30) + ', ' + '나'.repeat(30) + '.').length, 2)
eq(speechText("『대념처경』에서 '마음챙김'"), '대념처경에서 마음챙김')
for (const f of fs.readdirSync(path.join(root, 'content')).filter(f => /^w\d+\.json$/.test(f))) {
  for (const q of JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8')).questions) {
    for (const t of [q.q, q.explain, ...q.choices]) {
      n++
      const s = speechText(t)
      if (/[\u4e00-\u9fff]/.test(s)) bad(`${q.id} 한자가 남음: ${s}`)
      if (/\([^가-힣)]*\)/.test(s)) bad(`${q.id} 한글 없는 괄호가 남음: ${s}`)
      const ch = speechChunks(s)
      if (ch.join(' ').replace(/\s+/g, '') !== s.replace(/\s+/g, '')) bad(`${q.id} 나눠 읽기에서 글이 빠짐: ${s}`)
      for (const c of ch) if (c.length > 70) bad(`${q.id} 조각이 너무 김(${c.length}): ${c}`)
      const w = s.split(/[\s,.]+/).filter(Boolean)
      for (let i = 1; i < w.length; i++) if (w[i] === w[i - 1] && w[i].length > 1) bad(`${q.id} 같은 말 연달아: ${w[i]} — ${s}`)
    }
  }
}
console.log(`${n - fail} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
