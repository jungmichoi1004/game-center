// v36 혜화 님 「10세계까지 연결되어야 하는 것 아니야?」: 세계마다 처음부터 석탑 마당까지 손으로 걸어 보며 막히는 곳이 없는지.
//   엄지로 계속 걷기(뛰기) · 막히면 톡(점프) · 큰 쓰러진 나무 앞에서는 합장 · 첫 관문은 물음을 푼 것으로 치고 문 안으로.
//   쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... [W=1,2,...] node tests/walk-all.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const WS = (process.env.W || '1,2,3,4,5,6,7,8,9,10').split(',').map(Number)
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++ }
for (const n of WS) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 195, height: 422 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(n => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(n)) } window.__noAutoFp = true }, n)
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&voice=0&together=0', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  await page.evaluate(() => document.getElementById('btn-start').click())   // 작은 화면이라 누르기 대신
  await page.waitForFunction(n => window.__gow?.world?.pathN === n && document.getElementById('title').classList.contains('hide'), n, { timeout: 60000 })
  await page.waitForTimeout(2000)
  let last = -1, same = 0, jumps = 0, trees = 0, stuck = null, done = false, gate1 = false, t0 = Date.now()
  for (let i = 0; i < 900 && !done; i++) {
    const r = await page.evaluate(() => {
      const w = window.__gow.world; w.walking = true; w.running = true
      for (let k = 0; k < 30; k++) w.update(0.05)
      return { d: +w.d.toFixed(2), x: +w.x.toFixed(2), yaw: +w.yaw.toFixed(2), st: w.stage, arr: w.arrived, clip: w.player.clip, ride: w.rides?.riding ?? null, tree: !!w.nearTree(), stop: w.stopD }
    })
    if (r.arr && r.st === 1) {
      gate1 = true
      await page.evaluate(() => { const w = window.__gow.world; w.openGate(); w.enterGate(); document.getElementById('gate-quiz')?.classList.remove('show') })
      last = -1; same = 0; continue
    }
    if (r.arr && r.st === 2) { done = true; console.log(`  제${n}세계 석탑 마당 도착 d ${r.d} (${Math.round((Date.now() - t0) / 1000)}초, 점프 ${jumps}, 나무 ${trees})`); break }
    const moving = Math.abs(r.d - last) > 0.02
    same = moving || r.clip !== 'walk' || r.ride ? 0 : same + 1
    last = r.d
    if (r.tree && same >= 2) { trees++; await page.evaluate(() => { const w = window.__gow.world; w.openTree() }); same = 0; continue }
    if (same === 2 || same === 6) { jumps++; await page.evaluate(() => window.__gow.world.jump()) }
    // 옆으로 밀려 있으면 길 가운데로(사람이 엄지로 방향을 맞추는 것처럼)
    if (same === 4) await page.evaluate(() => { const w = window.__gow.world; w.yaw = 0 })
    if (same > 10) { stuck = r; break }
    if (i % 25 === 0) console.log(`  제${n}세계`, JSON.stringify(r))
  }
  ok(gate1, `제${n}세계 첫 관문까지 걸어 닿음`)
  ok(done, `제${n}세계 문 안을 걸어 석탑 마당까지 ${stuck ? '— 막힘 ' + JSON.stringify(stuck) : ''}`)
  ok(!errs.length, `제${n}세계 오류 없음 ${errs.slice(0, 2).join(' | ')}`)
  await ctx.close()
}
console.log(`\n${fail ? '실패 ' + fail : '모두 통과'}`)
await browser.close(); process.exit(fail ? 1 : 0)
