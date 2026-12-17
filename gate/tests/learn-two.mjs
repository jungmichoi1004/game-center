// v28 두 사람이 서버(로컬 wrangler pages dev, ?api=1)를 거쳐 같은 가르침을 함께 듣는지 — 브라우저 두 개로 확인.
//   wrangler d1 migrations apply gate-of-wisdom-db --local && wrangler pages dev dist --local --port 3200
//   API=http://127.0.0.1:3200/ CHROME=... node tests/learn-two.mjs
// 진짜 휴대폰 두 대에서의 확인을 대신하지 않는다(같은 컴퓨터, 흉내 낸 화면).
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const API = process.env.API || 'http://127.0.0.1:3200/'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const open = async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }), p = await ctx.newPage()
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)))
  await p.goto(API + '?api=1', { waitUntil: 'load' })
  await p.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
  await p.tap('#btn-start')
  await p.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 60000 })
  await p.evaluate(() => { const w = window.__gow.world; w.d = 22; w.x = w.targetX = 0; window.__learn.auto = false })
  return p
}
const A = await open(), B = await open()
await Promise.all([A, B].map(p => p.waitForFunction(() => window.__gow.together.count >= 1, null, { timeout: 30000 })))
await Promise.all([A, B].map(p => p.waitForFunction(() => window.__gow.together.names().every(n => n.d > 20), null, { timeout: 60000 })))
ok(true, '두 사람이 서로 보임(곁에)')
await A.evaluate(() => window.__gow.together.bow()); await B.evaluate(() => window.__gow.together.bow())
await Promise.all([A, B].map(p => p.waitForSelector('#learn-invite:not(.hide)', { timeout: 30000 })))
const [ta, tb] = await Promise.all([A, B].map(p => p.evaluate(() => window.__learn.t.id)))
ok(ta === tb, `서로 합장 → 두 사람에게 같은 가르침 ${ta} / ${tb}`)
for (const p of [A, B]) { await p.tap('#btn-learn-yes'); await p.waitForTimeout(300) }
ok(await B.evaluate(() => /길벗 1명/.test(document.getElementById('lt-with').textContent)), 'B: 함께 듣는 길벗 1명')
for (const p of [A, B]) for (let i = 0; i < 5; i++) { await p.tap('#btn-ls-next'); await p.waitForTimeout(150) }
await Promise.all([A, B].map(p => p.waitForSelector('#learn-q:not(.hide)', { timeout: 5000 })))
await A.tap('.lqchoice[data-k="0"]'); await A.tap('#btn-lq-check')
await B.waitForFunction(() => document.querySelectorAll('.lqchoice .faces img').length === 1, null, { timeout: 12000 }).catch(() => {})
const fb = await B.evaluate(() => ({ n: document.querySelectorAll('.lqchoice .faces img').length, st: document.getElementById('lq-status').textContent }))
ok(fb.n === 1, `B 화면에 A가 고른 답의 얼굴 (${fb.st})`)
// A 가 그만 나가도 B 는 계속
await A.tap('#btn-lq-done'); await A.tap('#btn-ld-walk')
await B.waitForTimeout(800)
ok(await B.evaluate(() => window.__learn.state === 'question'), '한 사람이 마치고 일어나도 다른 사람은 그대로 배움')
await B.screenshot({ path: '/home/user/gate-src/shots-learn/two_B_question.png' })
ok(A.errors.length + B.errors.length === 0, `콘솔 오류 없음 ${[...A.errors, ...B.errors].slice(0, 2).join(' | ')}`)
await browser.close()
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
