// v30 지혜 경주 실제 서버 시험: 브라우저 둘(A 방장, B 번호로 들어옴)이 로컬 wrangler 서버로 함께 달린다
//   wrangler pages dev(:3200, migrations 0001~0005) 를 켠 뒤: BASE='http://127.0.0.1:3200/?api=1&learn=0' CHROME=... node tests/race-live.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:3200/?api=1&learn=0'
const OUT = '/home/user/gate-src/shots-race'; fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const ALL = [...Array.from({ length: 10 }, (_, i) => JSON.parse(fs.readFileSync(new URL(`../content/w${i + 1}.json`, import.meta.url))).questions).flat(), ...JSON.parse(fs.readFileSync(new URL('../content/bank.json', import.meta.url))).questions]
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const errors = []
async function player(name) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }), page = await ctx.newPage()
  page.on('pageerror', e => errors.push(name + ': ' + e))
  await page.goto(BASE, { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 60000 })
  await page.tap('#btn-race'); await page.fill('#race-name', name)
  return page
}
const A = await player('가람'), B = await player('나래')
await A.tap('#btn-race-make')
await A.waitForFunction(() => window.__race?.state === 'lobby' && window.__gow?.world, null, { timeout: 120000 })
const code = await A.evaluate(() => document.getElementById('race-code').textContent)
await B.fill('#race-join-code', code.toLowerCase()); await B.tap('#btn-race-join')
await B.waitForFunction(() => window.__race?.state === 'lobby' && window.__gow?.world, null, { timeout: 120000 })
await A.waitForFunction(() => document.querySelectorAll('#race-players li').length === 2, null, { timeout: 10000 })
ok(true, `A 가 만든 경기방 ${code} 에 B 가 번호(소문자로 넣어도)로 들어옴 → 2명`)
ok(await B.evaluate(() => document.getElementById('btn-race-go').classList.contains('hide')), 'B 화면에는 출발 버튼이 없음(방장만)')
await A.tap('#btn-race-go')
await Promise.all([A, B].map(p => p.waitForFunction(() => window.__race.state === 'run', null, { timeout: 15000 })))
const [sa, sb] = await Promise.all([A, B].map(p => p.evaluate(() => window.__race.view.room.startAt)))
ok(sa === sb, '두 기기가 같은 서버 출발 시각')
const [da, db] = await Promise.all([A, B].map(p => p.evaluate(() => window.__race.deckIds().slice(0, 3).join(','))))
ok(da === db, `두 기기의 물음 차례가 같음 (${da})`)
await A.waitForTimeout(3500)
ok(await A.evaluate(() => window.__gow.together.names().some(n => n.name === '나래 님')), 'A 화면에 B(「나래 님」)가 보임')
// A 는 관문까지 정직하게(서버 빠르기 확인을 넘지 않게) 5m 씩
for (let d = 5; d <= 105; d += 5) { await A.evaluate(x => { window.__gow.world.d = x }, d); await A.waitForTimeout(1100) }
await A.evaluate(() => { const w = window.__gow.world; w.walking = true })
await A.waitForTimeout(1500)
await A.evaluate(() => { window.__gow.world.d = 113.97 })
await A.waitForFunction(() => window.__gow.world.arrived, null, { timeout: 15000 })
await A.tap('#btn-skip').catch(() => {})
await A.waitForSelector('#gate-quiz.show', { timeout: 20000 }); await A.waitForTimeout(400)
const qid = (await A.evaluate(() => window.__race.deckIds()[0])), q = ALL.find(x => x.id === qid)
const ri = await A.evaluate(t => [...document.querySelectorAll('.qchoice span')].findIndex(e => e.textContent === t), q.choices[q.answer])
await A.tap(`.qchoice[data-i="${ri}"]`)
await A.waitForFunction(() => window.__race.view.players.some(p => p.id === window.__race.view.you && p.finishMs > 0), null, { timeout: 15000 })
const fa = await A.evaluate(() => window.__race.view.players.find(p => p.id === window.__race.view.you))
ok(fa.finishMs > 25000 && fa.checked, `A 도착 — 서버 기록 ${Math.round(fa.finishMs / 1000)}초(서버가 정답 확인)`)
await B.waitForTimeout(2000)
const bv = await B.evaluate(() => ({ top: document.getElementById('race-top').textContent, rank: document.getElementById('race-rank').textContent }))
ok(/가람/.test(bv.top) && /2위 \/ 2명/.test(bv.rank), `B 화면: A 도착이 보이고 나는 「${bv.rank}」`)
await A.waitForFunction(() => document.body.dataset.gate === 'done', null, { timeout: 15000 }); await A.tap('#btn-again')
await A.tap('#btn-race-cheer')
await B.waitForFunction(() => /가람 님이 응원합니다/.test(document.getElementById('toast').textContent), null, { timeout: 8000 }).then(() => ok(true, 'B 가 A 의 응원을 받음'), () => ok(false, 'B 가 A 의 응원을 받음'))
await B.screenshot({ path: `${OUT}/live_B_cheer.png` })
// B 나가기 → 경기 끝 → A 결과
await B.evaluate(() => fetch('/api/race/' + window.__race.view.room.code + '/leave', { method: 'POST', headers: { authorization: 'Bearer ' + localStorage.getItem('gow.token'), 'content-type': 'application/json' }, body: '{}' }))
await A.waitForFunction(() => !document.getElementById('race-result').classList.contains('hide'), null, { timeout: 15000 })
const res = await A.evaluate(() => [...document.querySelectorAll('#race-result-list li')].map(li => li.textContent))
ok(res.length === 2 && /가람/.test(res[0]) && /나감/.test(res[1]), `A 결과: ${res.map(r => r.replace(/\s+/g, ' ').slice(0, 40)).join(' / ')}`)
await A.screenshot({ path: `${OUT}/live_A_result.png` })
ok(errors.length === 0, '화면 오류 없음 ' + errors.slice(0, 2).join(' | '))
await browser.close()
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
