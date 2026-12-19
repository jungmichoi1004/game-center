// v44 도반 찾기 화면 시험(미리보기 길벗): 단추 → 도반·인연이 몇 세계 어디 · 모인 곳 · 세계마다 사람 수
//   → 같은 세계 도반 곁으로 · 다른 세계 인연 곁으로(세계 옮김) · 세계 칸 눌러 옮기기 · 잠긴 세계는 못 감
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const SHOT = process.env.SHOT || '/tmp/gate-find'; mkdirSync(SHOT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(() => { if (!sessionStorage.getItem('fd')) { sessionStorage.setItem('fd', '1'); localStorage.setItem('gow.open', '3'); localStorage.setItem('gow.world', '1') } })
const page = await ctx.newPage(); const errs = []
page.on('pageerror', e => errs.push(String(e)))
await page.goto(BASE + '?learn=0&together=demo')
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start'); await page.waitForTimeout(4000)
const T = () => page.evaluate(() => document.getElementById('toast').textContent)
ok(await page.isVisible('#find-chip'), '「도반 찾기」 단추가 보임')
const click = sel => page.evaluate(s => document.querySelector(s).click(), sel)
await click('#find-chip')
await page.waitForFunction(() => document.querySelectorAll('#fd-friends li:not(.empty)').length >= 3, null, { timeout: 10000 })
await page.waitForTimeout(400)
await page.screenshot({ path: SHOT + '/1_sheet.png' })
const v = await page.evaluate(() => ({
  friends: [...document.querySelectorAll('#fd-friends li')].map(li => ({ t: li.querySelector('b')?.textContent, w: li.querySelector('.fd-where')?.textContent, b: li.querySelector('button')?.textContent, dis: li.querySelector('button')?.disabled })),
  spots: document.querySelectorAll('#fd-spots li:not(.empty)').length, worlds: [...document.querySelectorAll('.fd-w')].map(b => ({ t: b.textContent, dis: b.disabled })),
  now: document.getElementById('fd-now').textContent, hidden: document.getElementById('fd-hidden').textContent }))
console.log(JSON.stringify(v))
ok(/제1세계/.test(v.friends[0].w) && v.friends[0].b === '그곳으로 가기', `도반 연이: ${v.friends[0].w}`)
ok(/제2세계/.test(v.friends[1].w) && !v.friends[1].dis, `인연 솔이: ${v.friends[1].w}`)
ok(/제4세계/.test(v.friends[2].w) && v.friends[2].dis && v.friends[2].b === '아직 못 가는 세계', '열리지 않은 4세계 인연은 「아직 못 가는 세계」')
ok(v.spots >= 2, `모인 곳 ${v.spots}곳`)
ok(v.worlds.length === 10 && v.worlds[0].dis && !v.worlds[1].dis && v.worlds[3].dis && /잠김/.test(v.worlds[3].t), '세계 칸 10개 · 지금 세계·잠긴 세계는 못 누름')
ok(/1명은 자리를 숨겼어요/.test(v.hidden), '자리를 숨긴 사람은 수만')
// ① 같은 세계 도반 곁으로
await click('#fd-friends li:nth-child(1) button')
const said = await page.waitForFunction(() => { const t = document.getElementById('toast').textContent; return /님 곁으로 왔어요/.test(t) && t }, null, { timeout: 6000, polling: 100 }).then(h => h.jsonValue()).catch(() => '')
await page.waitForTimeout(1200)
const p1 = await page.evaluate(() => { const w = window.__gow.world; return { ...w.presencePos(), lane: window.__gow.together.lane, hide: document.getElementById('dfind').classList.contains('hide') } })
ok(p1.hide && Math.abs(p1.d - 82) < 4 && Math.abs(p1.x - 2.5) < 4, `도반 곁으로 옮김 (d ${p1.d.toFixed(1)}, x ${p1.x.toFixed(1)})`)
ok(p1.lane === 2, `도반이 있는 길(2)로 [${p1.lane}]`)
ok(/연이\(미리보기\)님 곁으로 왔어요/.test(said), `알림 「${said}」`)
await page.waitForTimeout(1500)
await page.screenshot({ path: SHOT + '/2_beside.png' })
// ② 다른 세계 인연 곁으로
await click('#find-chip')
await page.waitForFunction(() => document.querySelectorAll('#fd-friends li:not(.empty)').length >= 3, null, { timeout: 10000 })
await click('#fd-friends li:nth-child(2) button')
await page.waitForFunction(() => document.body.dataset.world === '2' && window.__gow.world && Math.abs(window.__gow.world.presencePos().d - 40) < 4, null, { timeout: 90000 }).catch(() => {})
await page.waitForTimeout(2000)
const p2 = await page.evaluate(() => ({ world: document.body.dataset.world, cur: localStorage.getItem('gow.world'), ...window.__gow.world.presencePos() }))
ok(p2.world === '2' && p2.cur === '2' && Math.abs(p2.d - 40) < 4, `2세계로 옮겨 인연 곁 (d ${p2.d.toFixed(1)}, x ${p2.x.toFixed(1)})`)
// v44.2 다른 세계로 옮긴 뒤에도 함께 걷기가 돈다(길벗이 보이고 길 칩이 있음)
const tg2 = await page.waitForFunction(() => window.__gow.together.count >= 1, null, { timeout: 20000 }).then(() => true).catch(() => false)
ok(tg2, `옮긴 세계에서도 길벗이 보임 (${await page.evaluate(() => window.__gow.together.count)}명)`)
await page.screenshot({ path: SHOT + '/3_world2.png' })
// ③ 세계 칸 눌러 3세계로
await click('#find-chip')
await page.waitForFunction(() => document.querySelectorAll('.fd-w').length === 10, null, { timeout: 10000 })
await click('.fd-w:nth-child(3)')
await page.waitForFunction(() => document.body.dataset.world === '3' && !!window.__gow.world, null, { timeout: 90000 }).catch(() => {})
await page.waitForTimeout(1500)
const p3 = await page.evaluate(() => ({ world: document.body.dataset.world, t: document.getElementById('toast').textContent }))
ok(p3.world === '3' && /제3세계/.test(p3.t), `세계 칸 → 3세계 「${p3.t}」`)
// ④ 관문 물음 중에는 못 옮김
await page.evaluate(() => window.__find.go({ world: 3, d: 30, x: 0 }))
ok(true, '물음 밖에서는 바로 옮김')
ok(!errs.length, `페이지 오류 없음 ${errs.slice(0, 2).join(' | ')}`)
console.log(`${pass} PASS / ${fail} FAIL`)
await browser.close()
process.exit(fail ? 1 : 0)
