// v28 인연의 가르침(3단계) 시험 — 미리보기 길벗(?together=demo)과 함께 배우기 · 보상 중복 방지 · 다시 보기 · 혼자 배우기 · 관문 응용 문제.
//   ROOT=/tmp/e2e-dist PORT=3101 node scripts/serve.mjs &  BASE=http://localhost:3101/ CHROME=... node tests/learn.mjs
// 실제 두 기기의 서버 동기화는 여기서 확인하지 못한다(서버가 꺼진 미리보기). 진짜 휴대폰 두 대로 따로 확인해야 한다.
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = '/home/user/gate-src/shots-learn'; fs.mkdirSync(OUT, { recursive: true })
const TEACH = JSON.parse(fs.readFileSync(new URL('../content/teachings.json', import.meta.url))).teachings
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const vis = (page, id) => page.evaluate(i => !document.getElementById(i).classList.contains('hide'), id)

async function skipLines(page) {
  for (let i = 0; i < 6; i++) {
    if (!(await vis(page, 'learn-sub'))) break
    // 에뮬레이터가 느려 보이는 사이에 자막이 저절로 넘어가면 탭이 30초 기다리므로, 보일 때만 바로 누른다
    await page.evaluate(() => { if (!document.getElementById('learn-sub').classList.contains('hide')) document.getElementById('btn-ls-next').click() }); await page.waitForTimeout(250)
  }
  await page.waitForSelector('#learn-q:not(.hide)', { timeout: 5000 })
}
async function answerRight(page, tid) {
  const right = TEACH.find(t => t.id === tid).question.choices[0]
  const k = await page.evaluate(r => [...document.querySelectorAll('.lqchoice .t')].findIndex(e => e.textContent === r), right)
  await page.tap(`.lqchoice[data-k="${k}"]`)
  await page.tap('#btn-lq-check'); await page.waitForTimeout(300)
}

for (const [name, dev] of [['iphone13', devices['iPhone 13']], ['small360', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } }]].filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n))) {
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(BASE + '?together=demo&drafts=1', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
  // 빈 수행일지: 배운 가르침 없음 안내
  await page.tap('#btn-journal'); await page.waitForTimeout(300)
  ok(await page.evaluate(n => document.querySelector('#learn-list li.empty') !== null && document.getElementById('learn-count').textContent === `0 / ${n}`, TEACH.length), `${name}: 수행일지 「배운 가르침 0 / ${TEACH.length}」`)
  await page.tap('#btn-close-journal')
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
  await page.waitForTimeout(2600)
  ok(await page.evaluate(() => window.__gow.together.count === 2), `${name}: 미리보기 길벗 둘이 함께 걷는다`)

  // ── ① 만남 → 스님 등장 → 초대 ──
  await page.evaluate(() => { const w = window.__gow.world; w.d = 22; w.x = w.targetX = 0 })
  await page.waitForTimeout(300)
  await page.evaluate(() => window.__learn.meet('demo1', 'greet'))
  await page.waitForSelector('#learn-invite:not(.hide)', { timeout: 6000 })
  await page.waitForTimeout(1500)
  const inv = await page.evaluate(() => ({ text: document.getElementById('li-text').textContent, role: document.getElementById('li-role').textContent, t: window.__learn.t?.id, k: !!window.__learn.keeper, kd: window.__learn.kd - window.__gow.world.d, said: window.__voice.last, face: getComputedStyle(document.getElementById('li-face')).backgroundImage }))
  ok(/두 분|두 사람|둘이|인연/.test(inv.text) && inv.role.length > 2 && inv.k && inv.kd > 4 && inv.kd < 8, `${name}: 만나면 스님이 길 앞에 나타나 초대 「${inv.role}: ${inv.text.slice(0, 22)}…」`)
  ok(inv.said === inv.text, `${name}: 초대 말을 목소리로 읽음`)
  ok(/kbow_|keeper_bow|sage\d+\.webp/.test(inv.face), `${name}: 초대 카드에 스님 얼굴`)
  await page.screenshot({ path: `${OUT}/${name}_1_invite.png` })
  // 초대 중에도 걸을 수 있다(거절은 걸어가거나 「다음에」)
  ok(await page.evaluate(() => !window.__learn.busy), `${name}: 초대만으로는 걷기를 막지 않음`)
  const tid = inv.t

  // ── ② 함께 앉아 음성+자막 ──
  await page.evaluate(() => { window.__learn.auto = false })   // 화면 찍기가 느려 저절로 넘어가지 않게(저절로 넘어가기는 따로 확인)
  await page.tap('#btn-learn-yes'); await page.waitForTimeout(2200)
  // v32.3 수행자가 먼저 스님을 마주 보고 합장 → 스님 답례 → 그 자리에 앉음(에뮬레이터는 느려 넉넉히 기다림)
  await page.waitForFunction(() => window.__gow.world.player.clip === 'sit', null, { timeout: 60000 })
  const ls = await page.evaluate(() => {
    const w = window.__gow.world, tg = window.__gow.together
    return { clip: w.player.clip, body: document.body.dataset.learn, top: document.getElementById('lt-title').textContent, n: document.getElementById('lt-n').textContent, sub: document.getElementById('ls-text').textContent,
      ctrl: getComputedStyle(document.getElementById('controls')).display, bots: tg.names().map(n => n.clip), with: document.getElementById('lt-with').textContent, kd: window.__learn.kd - w.d, learn: tg.learn }
  })
  ok(ls.clip === 'sit' && ls.body === 'on', `${name}: 함께 배우기 → 그 자리에 앉음`)
  ok(ls.bots.filter(c => c === 'sit').length === 2, `${name}: 길벗들도 곁에 와서 앉음 (${ls.bots.join(',')})`)
  ok(ls.kd > 2.5 && ls.kd < 4, `${name}: 스님이 앞(${ls.kd.toFixed(1)}m)에 서서 가르침`)
  ok(/가르침 · /.test(ls.top) && ls.n === '1 / 5' && ls.sub.length > 10 && /길벗 \d명/.test(ls.with), `${name}: 제목·1/5·자막·함께 듣는 길벗 (${ls.top}, ${ls.with})`)
  ok(ls.ctrl === 'none', `${name}: 배우는 동안 걷기·합장 버튼 숨김`)
  ok(ls.learn === `${tid}:l1`, `${name}: 내 배움 상태를 함께 걷기로 알림 (${ls.learn})`)
  await page.screenshot({ path: `${OUT}/${name}_2_lesson.png` })
  // 걸으려 해도 움직이지 않음
  const d0 = await page.evaluate(() => window.__gow.world.d)
  const vp = page.viewportSize()
  await page.mouse.move(vp.width / 2, vp.height * 0.45); await page.mouse.down(); await page.mouse.move(vp.width / 2, vp.height * 0.45 - 120, { steps: 4 }); await page.waitForTimeout(700); await page.mouse.up()
  ok(Math.abs((await page.evaluate(() => window.__gow.world.d)) - d0) < 0.05, `${name}: 배우는 중에는 걷지 않음`)
  // 다시 듣기 · 자막 크게
  await page.tap('#btn-ls-big'); await page.waitForTimeout(200)
  ok(await page.evaluate(() => document.body.classList.contains('learn-big') && parseFloat(getComputedStyle(document.getElementById('ls-text')).fontSize) >= 21), `${name}: 자막 크게`)
  await page.tap('#btn-ls-big')
  await page.tap('#btn-ls-again'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.getElementById('lt-n').textContent === '1 / 5' && window.__voice.last === document.getElementById('ls-text').textContent), `${name}: 다시 듣기(같은 마디를 다시 읽음)`)
  await page.tap('#btn-ls-next'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.getElementById('lt-n').textContent === '2 / 5' && document.querySelectorAll('#lt-dots i.on').length === 2), `${name}: 다음 마디 2 / 5`)
  await page.screenshot({ path: `${OUT}/${name}_3_line2.png` })
  await page.evaluate(() => { window.__learn.auto = true })
  await page.tap('#btn-ls-next')
  await page.waitForFunction(() => document.getElementById('lt-n').textContent === '4 / 5', null, { timeout: 15000 }).catch(() => {})
  ok(await page.evaluate(() => document.getElementById('lt-n').textContent === '4 / 5'), `${name}: 한 마디를 다 읽으면 저절로 다음 마디`)
  await page.evaluate(() => { window.__learn.auto = false })

  // ── ③ 함께 푸는 물음: 길벗이 고른 답이 보이고, 둘 다 맞히면 보상 더 ──
  await skipLines(page)
  await page.waitForTimeout(5600)
  const qf = await page.evaluate(() => ({ n: document.querySelectorAll('.lqchoice').length, faces: document.querySelectorAll('.lqchoice .faces img').length, st: document.getElementById('lq-status').textContent, kick: document.getElementById('lq-kicker').textContent }))
  ok(qf.n === 4 && qf.kick === '함께 푸는 물음', `${name}: 함께 푸는 물음 · 보기 4개`)
  ok(qf.faces >= 1 && /길벗 \d명이 답을 골랐어요/.test(qf.st), `${name}: 길벗이 고른 답에 얼굴 표시 (${qf.faces}명) 「${qf.st}」`)
  await page.screenshot({ path: `${OUT}/${name}_4_question.png` })
  const cr0 = await page.evaluate(() => +(localStorage.getItem('gow.credits') || 0))
  await answerRight(page, tid)
  const res = await page.evaluate(() => ({ st: document.getElementById('lq-status').textContent, ex: document.getElementById('lq-explain').textContent, right: document.querySelectorAll('.lqchoice.right').length }))
  ok(res.right === 1 && /^맞았습니다/.test(res.ex), `${name}: 답 확인 → 풀이`)
  ok(/같은 답|함께 맞혔어요/.test(res.st), `${name}: 길벗과 비교 「${res.st}」`)
  await page.screenshot({ path: `${OUT}/${name}_5_answer.png` })
  // ── ④ 마침: 작은 보상 · 수행일지 ──
  await page.tap('#btn-lq-done'); await page.waitForTimeout(500)
  const dn = await page.evaluate(() => ({ title: document.getElementById('ld-title').textContent, chips: [...document.querySelectorAll('#ld-chips li')].map(l => l.textContent), note: document.getElementById('ld-note').textContent, log: document.getElementById('ld-log').textContent,
    credits: +(localStorage.getItem('gow.credits') || 0), learned: JSON.parse(localStorage.getItem('gow.learn.log') || '[]'), refs: document.querySelectorAll('#ld-refs li').length }))
  ok(dn.chips.some(c => /두루마리/.test(c)) && dn.chips.some(c => /크레딧 \+[12]/.test(c)) && dn.credits - cr0 >= 1 && dn.credits - cr0 <= 2, `${name}: 마침 보상 ${dn.chips.join(' · ')} (크레딧 ${cr0}→${dn.credits})`)
  ok(dn.learned.length === 1 && dn.learned[0].t === tid && dn.learned[0].with >= 1 && /수행일지에 적었어요/.test(dn.log) && /길벗 \d명과 함께/.test(dn.log), `${name}: 수행일지에 기록 「${dn.log.slice(10, 50)}…」`)
  ok(dn.refs >= 1, `${name}: 관련 참고자료 ${dn.refs}개`)
  await page.screenshot({ path: `${OUT}/${name}_6_done.png` })
  await page.tap('#btn-ld-walk')
  await page.waitForFunction(() => window.__gow.world.player.clip !== 'sit' && window.__gow.together.names().every(n => n.clip !== 'sit'), null, { timeout: 30000 }).catch(() => {})
  const after = await page.evaluate(() => ({ st: window.__learn.state, body: document.body.dataset.learn ?? null, ctrl: getComputedStyle(document.getElementById('controls')).display, clip: window.__gow.world.player.clip, bots: window.__gow.together.names().map(n => n.clip) }))
  ok(after.st === 'idle' && after.body === null && after.ctrl !== 'none' && after.clip !== 'sit', `${name}: 계속 걷기 → 일어나 다시 걸을 수 있음 (${after.clip})`)
  ok(after.bots.every(c => c !== 'sit'), `${name}: 길벗들도 일어남`)

  // ── ⑤ 같은 가르침을 같은 날 또 → 배움은 기록, 보상은 없음 ──
  await page.evaluate(t => { const l = window.__learn; l.quietUntil = 0; l.declined.clear(); l.offer(window.__teach(t), 'pair') }, tid)
  await page.waitForSelector('#learn-invite:not(.hide)', { timeout: 6000 })
  await page.tap('#btn-learn-yes'); await page.waitForTimeout(400)
  await skipLines(page); await answerRight(page, tid); await page.tap('#btn-lq-done'); await page.waitForTimeout(400)
  const dn2 = await page.evaluate(() => ({ chips: document.querySelectorAll('#ld-chips li').length, note: document.getElementById('ld-note').textContent, credits: +(localStorage.getItem('gow.credits') || 0), n: JSON.parse(localStorage.getItem('gow.learn.log')).length }))
  ok(dn2.chips === 0 && /이미 받았어요/.test(dn2.note) && dn2.credits === dn.credits && dn2.n === 2, `${name}: 같은 가르침 두 번째 → 보상 없음 「${dn2.note}」`)
  // ── ⑥ 수행일지에서 다시 보기(보상 없음) ──
  await page.tap('#btn-ld-journal'); await page.waitForTimeout(800)
  const jl = await page.evaluate(() => ({ open: !document.getElementById('journal').classList.contains('hide'), n: document.querySelectorAll('#learn-list li:not(.empty)').length, txt: document.querySelector('#learn-list li')?.textContent ?? '', cnt: document.getElementById('learn-count').textContent }))
  ok(jl.open && jl.n === 1 && jl.cnt === `1 / ${TEACH.length}`, `${name}: 수행일지 「배운 가르침 ${jl.cnt}」 ${jl.txt.slice(0, 30)}…`)
  await page.screenshot({ path: `${OUT}/${name}_7_journal.png` })
  await page.tap('#learn-list li button'); await page.waitForTimeout(500)
  ok(await page.evaluate(() => document.body.dataset.learn === 'replay' && !document.getElementById('learn-sub').classList.contains('hide') && document.getElementById('journal').classList.contains('hide')), `${name}: 다시 보기 → 자막·목소리로 다시 듣기`)
  await page.screenshot({ path: `${OUT}/${name}_8_replay.png` })
  await skipLines(page); await answerRight(page, tid); await page.tap('#btn-lq-done'); await page.waitForTimeout(400)
  const rp = await page.evaluate(() => ({ chips: document.querySelectorAll('#ld-chips li').length, note: document.getElementById('ld-note').textContent, n: JSON.parse(localStorage.getItem('gow.learn.log')).length }))
  ok(rp.chips === 0 && /다시 보기에는 보상이 없어요/.test(rp.note) && rp.n === 2, `${name}: 다시 보기는 보상·기록 없음`)
  await page.tap('#btn-ld-walk'); await page.waitForTimeout(300)

  // ── ⑦ 관문: 방금 배운 개념의 다른(응용) 문제가 나온다 ──
  await page.evaluate(() => { window.__learn.quietUntil = 1e15; const w = window.__gow.world; w.d = 105; w.x = w.targetX = 0; w.walking = true })
  await page.waitForTimeout(1500)
  await page.evaluate(() => { window.__gow.world.d = 113.5 })
  await page.waitForSelector('#gate-quiz.show', { timeout: 25000 })
  const gq = await page.evaluate(() => ({ meta: document.getElementById('q-meta').textContent, text: document.getElementById('q-text').textContent }))
  const tq = TEACH.find(t => t.id === tid)
  ok(new RegExp(`「${tq.title}」[와과] 이어진 물음`).test(gq.meta) && gq.text !== tq.question.q, `${name}: 관문에 배운 개념의 응용 문제 「${gq.meta}」 ${gq.text.slice(0, 20)}…`)
  await page.screenshot({ path: `${OUT}/${name}_9_gate.png` })
  ok(errors.length === 0, `${name}: 콘솔 오류 없음 ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()

  // ── ⑧ 혼자 걷기: 쉼터에서 스님이 권한다 ──
  const c2 = await browser.newContext({ ...dev }), p2 = await c2.newPage()
  const err2 = []; p2.on('pageerror', e => err2.push(String(e)))
  await p2.goto(BASE + '?together=0', { waitUntil: 'load' })
  await p2.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
  await p2.tap('#btn-start')
  await p2.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
  await p2.waitForTimeout(1500)
  await p2.evaluate(() => { const w = window.__gow.world; w.d = 88.4; w.x = w.targetX = 0 })
  await p2.waitForSelector('#learn-invite:not(.hide)', { timeout: 8000 })
  const so = await p2.evaluate(() => ({ text: document.getElementById('li-text').textContent, kind: window.__learn.kind }))
  ok(so.kind === 'solo' && /혼자|홀로|길손|길벗님|수행자여/.test(so.text), `${name}: 혼자 걸으면 쉼터에서 스님이 권함 「${so.text.slice(0, 24)}…」`)
  await p2.screenshot({ path: `${OUT}/${name}_10_solo.png` })
  await p2.tap('#btn-learn-yes'); await p2.waitForTimeout(400)
  ok(await p2.evaluate(() => document.getElementById('lt-with').textContent === '혼자 듣는 중'), `${name}: 혼자 듣기`)
  await skipLines(p2)
  ok(await p2.evaluate(() => document.getElementById('lq-kicker').textContent === '생각해 보는 물음' && document.querySelectorAll('.lqchoice .faces img').length === 0), `${name}: 혼자일 때 물음(길벗 얼굴 없음)`)
  const st = await p2.evaluate(() => window.__learn.t.id)
  await answerRight(p2, st); await p2.tap('#btn-lq-done'); await p2.waitForTimeout(300)
  ok(await p2.evaluate(() => [...document.querySelectorAll('#ld-chips li')].some(l => l.textContent === '크레딧 +1')), `${name}: 혼자 배워도 작은 보상(크레딧 +1)`)
  await p2.tap('#btn-ld-walk'); await p2.waitForTimeout(400)
  // 「다음에 배우기」: 불이익 없이 스님이 사라진다
  await p2.evaluate(() => { const l = window.__learn; l.quietUntil = 0; l.offer(window.__teach('T10'), 'solo') })
  await p2.waitForSelector('#learn-invite:not(.hide)', { timeout: 6000 })
  await p2.tap('#btn-learn-no'); await p2.waitForTimeout(2500)
  ok(await p2.evaluate(() => window.__learn.state === 'idle' && !window.__learn.keeper && document.getElementById('learn-invite').classList.contains('hide')), `${name}: 다음에 배우기 → 스님이 합장하고 사라짐`)
  ok(err2.length === 0, `${name}: (혼자) 콘솔 오류 없음 ${err2.slice(0, 2).join(' | ')}`)
  await c2.close()
}
await browser.close()
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
