// v29 4단계 시험 — 전문 문제 은행(유형 4가지·검수 전 표시) · 힌트/문제 바꾸기 크레딧 · 숨 고르기 시간 · 보충 학습 · 친구에게 묻기(미리보기 가상 친구 + 친구 페이지)
//   ROOT=/tmp/e2e-dist PORT=3101 node scripts/serve.mjs &  BASE=http://localhost:3101/ CHROME=... node tests/bank-ask.mjs
// 서버가 없는 미리보기라 친구 답은 가상 친구 + 같은 브라우저의 친구 페이지로만 확인한다. 실제 카카오톡·다른 휴대폰은 따로 확인해야 한다.
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = '/home/user/gate-src/shots-bank'; fs.mkdirSync(OUT, { recursive: true })
const BANK = JSON.parse(fs.readFileSync(new URL('../content/bank.json', import.meta.url))).questions
const Q = id => BANK.find(q => q.id === id)
const TOTAL = BANK.length + fs.readdirSync(new URL('../content/', import.meta.url)).filter(f => /^w\d+\.json$/.test(f)).reduce((n, f) => n + JSON.parse(fs.readFileSync(new URL('../content/' + f, import.meta.url))).questions.length, 0)
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const shownTexts = page => page.evaluate(() => [...document.querySelectorAll('.qchoice span')].map(e => e.textContent))

async function toGate(page, force, pre = {}) {
  await page.goto(BASE + '?learn=0&drafts=1', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
  await page.evaluate(p => { for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v) }, pre)
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
  await page.waitForTimeout(1500)
  await page.evaluate(id => { window.__quiz.forceNext(id); const w = window.__gow.world; w.d = 105; w.x = w.targetX = 0; w.walking = true }, force)
  await page.waitForTimeout(1500)
  await page.evaluate(() => { window.__gow.world.d = 113.97 })
  await page.waitForFunction(() => window.__gow.world.arrived, null, { timeout: 15000 })
  await page.tap('#btn-skip').catch(() => {})
  await page.waitForSelector('#gate-quiz.show', { timeout: 20000 })
  await page.waitForTimeout(500)
}

for (const [name, dev] of [['iphone13', devices['iPhone 13']], ['small360', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } }]].filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n))) {
  // ══ ① 순서 배열 + 힌트 크레딧 + 친구에게 묻기 ══
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await toGate(page, 'B-BUD-002', { 'gow.lamps': '0', 'gow.credits': '40' })
  const o = Q('B-BUD-002')
  const v1 = await page.evaluate(() => ({ q: document.getElementById('q-text').textContent, draft: !document.getElementById('q-draft').classList.contains('hide'), how: document.getElementById('q-how').textContent,
    sub: !document.getElementById('q-submit').classList.contains('hide'), dis: document.getElementById('btn-submit').disabled, meta: document.getElementById('q-meta').textContent, cr: document.getElementById('q-credit').textContent }))
  ok(v1.q === o.q && v1.draft && /차례/.test(v1.how) && v1.sub && v1.dis, `${name}: 순서 배열 문제 + 「검수 전 시험 문제」 표시 + 정답 제출(처음엔 못 누름)`)
  ok(/불교 · 사성제 · 초급/.test(v1.meta) && v1.cr === '크레딧 40', `${name}: 분야·세부 주제·난이도 「${v1.meta}」 · ${v1.cr}`)
  await page.screenshot({ path: `${OUT}/${name}_1_order.png` })
  // 힌트: 등불이 없으니 크레딧 5 → 10
  await page.tap('#btn-lamp'); await page.waitForTimeout(300)
  const h1 = await page.evaluate(() => ({ n: document.querySelectorAll('#q-hint p').length, cr: document.getElementById('q-credit').textContent, cost: document.getElementById('hint-cost').textContent }))
  ok(h1.n === 1 && h1.cr === '크레딧 35' && h1.cost === '10 크레딧', `${name}: 1단계 힌트 −5 크레딧 (${h1.cr}, 다음 ${h1.cost})`)
  await page.tap('#btn-lamp'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.querySelectorAll('#q-hint p').length === 2 && document.getElementById('q-credit').textContent === '크레딧 25' && document.getElementById('btn-lamp').disabled), `${name}: 2단계 힌트 −10 크레딧 (25)`)

  // 친구에게 묻기
  await page.tap('#btn-friend')
  await page.waitForFunction(() => document.getElementById('ask-sheet').dataset.state === 'ready', null, { timeout: 8000 })
  await page.waitForTimeout(800)
  const a1 = await page.evaluate(() => ({ demo: !document.getElementById('ask-demo').classList.contains('hide'), link: document.getElementById('ask-link').textContent, share: [...document.querySelectorAll('.askshare button')].filter(b => !b.classList.contains('hide')).map(b => b.id),
    card: document.getElementById('ask-card').src.length, time: document.getElementById('ask-time').textContent }))
  ok(a1.demo && /ask\.html\?k=demo/.test(a1.link) && a1.share.includes('ask-copy') && a1.share.includes('ask-sms') && a1.share.includes('ask-img'), `${name}: 친구에게 묻기 → 공유 링크 + 문자·링크 복사·문제 그림 (${a1.share.join(',')})`)
  ok(a1.card > 5000 && /경과 시간 00:0\d/.test(a1.time), `${name}: 문제 그림 카드 만들어짐 + 경과 시간 ${a1.time}`)
  await page.screenshot({ path: `${OUT}/${name}_2_ask.png` })
  // 가상 친구 답이 모인다
  await page.waitForFunction(() => /참여 인원 [3-9]명/.test(document.getElementById('ask-n').textContent), null, { timeout: 25000 })
  const a2 = await page.evaluate(() => ({ n: document.getElementById('ask-n').textContent, rows: document.querySelectorAll('#ask-bars li.seq').length, t: document.getElementById('ask-time').textContent, maj: document.getElementById('ask-major').disabled }))
  ok(a2.rows >= 1 && !a2.maj, `${name}: 친구 답 모임 「${a2.n}」, 많이 고른 차례 ${a2.rows}개, ${a2.t}`)
  await page.screenshot({ path: `${OUT}/${name}_3_tally.png` })
  // 친구 페이지(같은 브라우저 새 탭): 문제를 보고 답을 보낸다
  const href = await page.evaluate(() => window.__askUrl())
  const fp = await ctx.newPage()
  await fp.goto(href, { waitUntil: 'load' }); await fp.waitForTimeout(600)
  const f1 = await fp.evaluate(() => ({ q: document.getElementById('qt').textContent, n: document.querySelectorAll('#cs .c').length, lead: document.getElementById('lead').textContent, dis: document.getElementById('send').disabled }))
  ok(f1.q === o.q && f1.n === 4 && /기다리고 있습니다/.test(f1.lead) && f1.dis, `${name}: 친구 페이지 — 로그인 없이 문제·보기 4개 「${f1.lead}」`)
  for (let i = 0; i < 4; i++) await fp.tap(`#cs .c[data-i="${i}"]`)
  await fp.tap('#send'); await fp.waitForTimeout(400)
  ok(await fp.evaluate(() => !document.getElementById('sent').classList.contains('hide') && document.getElementById('res').classList.contains('hide')), `${name}: 친구가 답 보냄 → 정답은 아직 안 보임`)
  await fp.screenshot({ path: `${OUT}/${name}_4_friend.png` })
  const before = +(a2.n.match(/\d+/)[0])
  await page.waitForFunction(b => +(document.getElementById('ask-n').textContent.match(/\d+/)[0]) >= b + 1, before, { timeout: 8000 }).catch(() => {})
  ok(await page.evaluate(b => +(document.getElementById('ask-n').textContent.match(/\d+/)[0]) >= b + 1, before), `${name}: 친구 페이지 답이 게임 화면에 들어옴`)
  // 다수 의견으로 도전 → 표시만(제출 안 함)
  await page.tap('#ask-major'); await page.waitForTimeout(400)
  const mj = await page.evaluate(() => ({ sheet: document.getElementById('ask-sheet').classList.contains('hide'), on: document.querySelectorAll('.qchoice.on').length, phase: document.body.dataset.gate, chip: !document.getElementById('ask-chip').classList.contains('hide') }))
  ok(mj.sheet && mj.on === 4 && mj.phase === 'asking' && mj.chip, `${name}: 「다수 의견으로 도전」 → 그 차례만 표시, 자동 제출 안 함 + 위에 친구 칩`)
  // 틀린 차례로 제출 → 숨 고르기 15초 · 다른 물음 15 크레딧
  const shown = await shownTexts(page)
  const right = o.choices.map(c => shown.indexOf(c))
  await page.tap('#btn-order-reset')
  const wrongSeq = [right[1], right[0], right[2], right[3]]
  for (const i of wrongSeq) await page.tap(`.qchoice[data-i="${i}"]`)
  await page.tap('#btn-submit')
  await page.waitForSelector('#sit-panel:not(.hide)', { timeout: 6000 })
  const s1 = await page.evaluate(() => ({ sec: document.getElementById('breath-sec').textContent, nw: document.getElementById('btn-sit-new').textContent }))
  ok(/^1[45]초$/.test(s1.sec) && /다른 물음.*15/.test(s1.nw), `${name}: 첫 오답 → 숨 고르기 ${s1.sec} · 「${s1.nw}」`)
  await page.tap('#btn-sit-again'); await page.waitForSelector('#gate-quiz.show', { timeout: 25000 }); await page.waitForTimeout(300)
  for (const i of right) await page.tap(`.qchoice[data-i="${i}"]`)
  ok(await page.evaluate(() => [...document.querySelectorAll('.qchoice.on i')].map(e => e.textContent).sort().join('') === '①②③④'), `${name}: 누른 차례대로 ①②③④`)
  await page.tap('#btn-submit')
  await page.waitForFunction(() => window.__gow.world.gateOpened, null, { timeout: 8000 })
  await page.waitForSelector('#gate-quiz.show #q-result:not(.hide)', { timeout: 10000 })
  const r1 = await page.evaluate(() => ({ a: document.getElementById('q-answer').textContent, chip: document.getElementById('ask-chip').classList.contains('hide') }))
  ok(/고.*→.*집.*→.*멸.*→.*도/.test(r1.a) && r1.chip, `${name}: 바른 차례 → 문이 열림, 정답 「${r1.a.slice(0, 20)}…」, 친구 묻기 닫힘`)
  await page.screenshot({ path: `${OUT}/${name}_5_open.png` })
  // 친구 페이지: 이제 정답·풀이가 열린다
  await fp.reload({ waitUntil: 'load' }); await fp.waitForTimeout(700)
  const f2 = await fp.evaluate(() => ({ res: !document.getElementById('res').classList.contains('hide'), t: document.getElementById('res-t').textContent, x: document.getElementById('res-x').textContent.length }))
  ok(f2.res && /문을 열고/.test(f2.t) && f2.x > 30, `${name}: 문제가 풀리면 친구 페이지에 정답·풀이 「${f2.t.slice(0, 18)}…」`)
  await fp.screenshot({ path: `${OUT}/${name}_6_friend_done.png` })
  ok(errors.length === 0, `${name}: 오류 없음 ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()

  // ══ ② 복수 정답 · 보충 학습 · 문제 바꾸기 · 참·거짓 ══
  const ctx2 = await browser.newContext({ ...dev })
  const p2 = await ctx2.newPage()
  const err2 = []
  p2.on('pageerror', e => err2.push(String(e)))
  await toGate(p2, 'B-INT-006', { 'gow.lamps': '1', 'gow.credits': '0' })
  const m = Q('B-INT-006')
  const sh = await shownTexts(p2)
  ok(sh.length === 4 && /모두 고른/.test(await p2.textContent('#q-how')), `${name}: 복수 정답 문제`)
  // 크레딧 0: 문제 바꾸기 안 됨, 등불 1개로 힌트는 됨
  await p2.tap('#btn-swap'); await p2.waitForTimeout(300)
  ok(await p2.evaluate(q => document.getElementById('q-text').textContent === q && /15 크레딧/.test(document.getElementById('toast').textContent), m.q), `${name}: 크레딧이 없으면 문제 바꾸기 안 됨(안내)`)
  await p2.tap('#btn-lamp'); await p2.waitForTimeout(300)
  ok(await p2.evaluate(() => document.querySelectorAll('#q-hint p').length === 1 && document.getElementById('lamp-n').textContent === '0' && document.getElementById('q-credit').textContent === '크레딧 0'), `${name}: 지혜의 등불로 힌트(크레딧 안 씀)`)
  const rightSet = m.answer.map(i => sh.indexOf(m.choices[i]))
  const wrongOne = [0, 1, 2, 3].find(i => !rightSet.includes(i))
  for (let k = 0; k < 2; k++) {
    await p2.tap(`.qchoice[data-i="${wrongOne}"]`); await p2.tap('#btn-submit')
    await p2.waitForSelector('#sit-panel:not(.hide)', { timeout: 20000 })
    if (k === 0) { const bs = await p2.textContent('#breath-sec'); ok(/^1[0-5]초$/.test(bs), `${name}: 첫 오답 15초 숨 고르기(지금 ${bs})`); await p2.waitForTimeout(800); await p2.tap('#btn-sit-again'); await p2.waitForTimeout(500); await p2.waitForSelector('#gate-quiz.show', { timeout: 25000 }); await p2.waitForTimeout(300) }
  }
  const s2 = await p2.evaluate(() => ({ sec: document.getElementById('breath-sec').textContent, nw: document.getElementById('btn-sit-new').textContent }))
  ok(/^(1[5-9]|20)초$/.test(s2.sec) && s2.nw === '보충 학습 후 새 물음', `${name}: 두 번째 오답 ${s2.sec} → 「${s2.nw}」(무료)`)
  await p2.tap('#btn-sit-new'); await p2.waitForSelector('#study:not(.hide)', { timeout: 4000 })
  ok(await p2.evaluate(() => document.querySelectorAll('#study-list li').length >= 2), `${name}: 보충 학습 — 관련 개념·살펴볼 점`)
  await p2.screenshot({ path: `${OUT}/${name}_7_study.png` })
  await p2.evaluate(() => window.__quiz.forceNext('B-NEU-009'))
  await p2.tap('#btn-study-go')
  await p2.waitForSelector('#gate-quiz.show', { timeout: 25000 }); await p2.waitForTimeout(400)
  const ox = await p2.evaluate(() => ({ q: document.getElementById('q-text').textContent, cls: document.getElementById('q-choices').className, t: [...document.querySelectorAll('.qchoice span')].map(e => e.textContent) }))
  ok(ox.q === Q('B-NEU-009').q && ox.cls === 'ox' && ox.t.join() === '맞습니다,아닙니다', `${name}: 보충 학습 뒤 새 물음 — 참·거짓 O/X`)
  await p2.screenshot({ path: `${OUT}/${name}_8_ox.png` })
  // 크레딧이 생기면 문제 바꾸기(−15)
  await p2.evaluate(() => { localStorage.setItem('gow.credits', '20'); window.__quiz.forceNext('B-MED-001') })
  await p2.tap('#btn-swap'); await p2.waitForTimeout(400)
  const sw = await p2.evaluate(() => ({ q: document.getElementById('q-text').textContent, cr: document.getElementById('q-credit').textContent, n: document.querySelectorAll('.qchoice').length }))
  ok(sw.q === Q('B-MED-001').q && sw.cr === '크레딧 5' && sw.n === 4, `${name}: 문제 바꾸기 −15 크레딧 (${sw.cr})`)
  const sh3 = await shownTexts(p2)
  await p2.tap(`.qchoice[data-i="${sh3.indexOf(Q('B-MED-001').choices[0])}"]`)
  await p2.waitForSelector('#gate-quiz.show #q-result:not(.hide)', { timeout: 10000 })
  const why = await p2.evaluate(() => ({ box: !document.getElementById('q-why-box').classList.contains('hide'), n: document.querySelectorAll('#q-why li').length }))
  ok(why.box && why.n === 3, `${name}: 풀이에 「다른 보기는 왜 아닐까요」 오답 설명 ${why.n}개`)
  await p2.evaluate(() => { document.getElementById('q-why-box').open = true })
  await p2.screenshot({ path: `${OUT}/${name}_9_why.png` })
  ok(err2.length === 0, `${name}: 오류 없음 ${err2.slice(0, 3).join(' | ')}`)
  await ctx2.close()
}

// ══ ③ 관리자 페이지(서버 없음 → 이 브라우저에 저장) ══
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + 'admin.html', { waitUntil: 'load' }); await page.waitForTimeout(600)
  const ad = await page.evaluate(() => ({ banner: document.getElementById('banner').textContent, rows: document.querySelectorAll('tr.row').length, sum: document.getElementById('sum').textContent }))
  ok(/미리보기/.test(ad.banner) && ad.rows === TOTAL, `관리자: 문제 ${ad.rows}개 목록 · 서버 없으면 미리보기 안내`)
  await page.selectOption('#f-src', 'bank'); await page.selectOption('#f-level', '5')
  const n5 = await page.evaluate(() => document.querySelectorAll('tr.row').length)
  ok(n5 === BANK.filter(q => q.level === 5).length, `관리자: 필터(문제 은행·심화) ${n5}개`)
  await page.click('tr.row'); await page.waitForTimeout(200)
  await page.click('button[data-s="expert_reviewed"]').catch(() => {})
  page.once('dialog', d => d.accept())
  await page.fill('#r-by', '시험 검수자'); await page.fill('#r-note', '시험')
  await page.click('button[data-s="expert_reviewed"]'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.querySelector('tr.row.sel .st').textContent === '전문가 승인' && /출제 중/.test(document.querySelector('tr.row.sel').textContent)), `관리자: 검수자 이름을 적어야 승인 → 「전문가 승인 · 출제 중」`)
  await page.screenshot({ path: `${OUT}/admin.png`, fullPage: false })
  ok(errs.length === 0, `관리자: 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}
console.log(`\n${pass} PASS / ${fail} FAIL`)
await browser.close()
process.exit(fail ? 1 : 0)
