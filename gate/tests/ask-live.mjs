// v29 친구에게 묻기 — 로컬 서버(wrangler pages dev, ?api=1)로 게임 ↔ 친구 페이지(다른 브라우저 세션) 실제 주고받기
//   BASE='http://127.0.0.1:3200/' CHROME=... node tests/ask-live.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://127.0.0.1:3200/'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] }), page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e)))
await page.goto(BASE + '?api=1&learn=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
await page.tap('#btn-start'); await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
await page.waitForTimeout(1500)
await page.evaluate(() => { window.__quiz.forceNext('W1-001'); const w = window.__gow.world; w.d = 105; w.x = w.targetX = 0; w.walking = true })
await page.waitForTimeout(1500); await page.evaluate(() => { window.__gow.world.d = 113.97 })
await page.waitForFunction(() => window.__gow.world.arrived, null, { timeout: 15000 })
await page.tap('#btn-skip').catch(() => {})
await page.waitForSelector('#gate-quiz.show', { timeout: 20000 }); await page.waitForTimeout(400)
await page.tap('#btn-friend')
await page.waitForFunction(() => document.getElementById('ask-sheet').dataset.state === 'ready', null, { timeout: 10000 })
const url = await page.evaluate(() => window.__askUrl())
ok(/ask\.html\?k=[A-Za-z0-9_-]{32}$/.test(url) && await page.evaluate(() => document.getElementById('ask-demo').classList.contains('hide')), `서버가 만든 공유 링크(32자 열쇠, 미리보기 표시 없음)`)
// 친구 둘: 각각 다른 브라우저 세션(쿠키·저장소 따로)
const answers = []
for (const k of [0, 1]) {
  const fc = await browser.newContext({ ...devices['Galaxy S9+'] }), fp = await fc.newPage()
  await fp.goto(url, { waitUntil: 'load' }); await fp.waitForSelector('#cs .c', { timeout: 8000 })
  const shownQ = await page.evaluate(() => [...document.querySelectorAll('.qchoice span')].map(e => e.textContent))
  const fq = await fp.evaluate(() => [...document.querySelectorAll('#cs .c span')].map(e => e.textContent))
  if (k === 0) ok(JSON.stringify(shownQ) === JSON.stringify(fq), '친구 페이지 보기 차례 = 게임 화면 보기 차례')
  await fp.tap(`#cs .c[data-i="${k}"]`); await fp.tap('#send'); await fp.waitForTimeout(500)
  answers.push(fp)
}
await page.waitForFunction(() => /참여 인원 2명/.test(document.getElementById('ask-n').textContent), null, { timeout: 8000 }).catch(() => {})
const t = await page.evaluate(() => ({ n: document.getElementById('ask-n').textContent, bars: [...document.querySelectorAll('#ask-bars b')].map(e => e.textContent), time: document.getElementById('ask-time').textContent }))
ok(t.n === '참여 인원 2명' && t.bars[0] === '50%' && t.bars[1] === '50%', `실시간 응답: ${t.n}, 비율 ${t.bars.join('/')} · ${t.time}`)
// 화면을 떠났다 돌아와도 서버 시각으로 흐른다
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
// 정답 → 친구 페이지가 닫히고 풀이가 열린다
await page.tap('#ask-self')
const right = await page.evaluate(() => [...document.querySelectorAll('.qchoice span')].map(e => e.textContent).indexOf('판단하지 않고 부드럽게 주의를 호흡으로 되돌린다'))
await page.tap(`.qchoice[data-i="${right}"]`)
await page.waitForFunction(() => window.__gow.world.gateOpened, null, { timeout: 8000 })
await page.waitForTimeout(800)
await answers[0].reload({ waitUntil: 'load' }); await answers[0].waitForTimeout(800)
const done = await answers[0].evaluate(() => ({ res: !document.getElementById('res').classList.contains('hide'), t: document.getElementById('res-t').textContent, right: document.querySelectorAll('#cs .c.right').length }))
ok(done.res && /문을 열고/.test(done.t) && done.right === 1, `풀리면 친구 페이지에 정답·풀이 · 친구 답 채점(${done.right})`)
// 닫힌 물음에 답 보내기 → 거절
const late = await answers[1].evaluate(async u => { const k = new URL(u).searchParams.get('k'); const r = await fetch(`/api/ask/${k}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voter: 'ab'.repeat(16), pick: 1 }) }); return r.status }, url)
ok(late === 409, '닫힌 물음에 늦게 온 답 → 거절(409)')
ok(errs.length === 0, '오류 없음 ' + errs.join(' | '))
console.log(`\n${pass} PASS / ${fail} FAIL`)
await browser.close(); process.exit(fail ? 1 : 0)
