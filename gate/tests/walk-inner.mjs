// v36 혜화 님 「1단계 여정을 마치면 이어지지 않는다」: 문 안(경내)을 손으로 계속 걸어서 석탑 마당까지 막힘 없이 가는지.
//   예전엔 단호스님 인사 자리 바로 앞(d 144)에 통나무가 있고, 인사 때 돌린 몸이 걷는 동안 길 쪽으로 돌아오지 않아 막혔다.
//   쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... node tests/walk-inner.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] }); await ctx.addInitScript(() => { window.__noAutoFp = true })
const page = await ctx.newPage(); page.on('pageerror', e => console.log('E', String(e)))
await page.goto(BASE + '?learn=0&voice=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start'); await page.waitForTimeout(4000)
await page.evaluate(() => { const w = window.__gow.world; w.openGate(); w.enterGate(); w.autoTo = -1; w.d = 138; w.x = w.targetX = 0; w.yaw = 0 })
let last = -1, same = 0, jumps = 0, greeted = false, maxYaw = 0, stuck = false, arrived = false
for (let i = 0; i < 200; i++) {
  const r = await page.evaluate(() => { const w = window.__gow.world; w.walking = true; w.running = true; for (let k = 0; k < 10; k++) w.update(0.05)
    return { d: +w.d.toFixed(2), x: +w.x.toFixed(2), yaw: +w.yaw.toFixed(2), sp: +w.speed.toFixed(2), clip: w.player.clip, faceT: w.faceT, tb: w.turnBack, bp: !!w.bowPending, rep: w.replies.length, g: w.guide ? { d: w.guide.d ?? w.guide.group?.position?.z, greeted: w.guide.greeted } : null, minD: w.minD, arr: w.arrived } })
  if (Math.abs(r.d - last) < 0.02 && r.clip === 'walk') same++; else same = 0
  last = r.d
  if (same === 3) { console.log('blocked → jump', r.d); await page.evaluate(() => window.__gow.world.jump()); jumps++ }
  if (same > 12) { console.log('STUCK', JSON.stringify(r)); stuck = true; break }
  if (r.g?.greeted) { greeted = true; if (r.clip === 'walk' && !r.faceT && r.d > 147) maxYaw = Math.max(maxYaw, Math.abs(r.yaw)) }
  if (i % 5 === 0 || r.arr) console.log(i, JSON.stringify(r))
  if (r.arr) { arrived = true; break }
}
let fail = 0; const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fail++ }
ok(greeted, '단호스님과 마주 합장')
ok(jumps <= 1, `경내 통나무는 한 번 뛰어넘으면 됨 (${jumps})`)
ok(maxYaw < 0.3, `인사 뒤 걷는 동안 몸이 길 방향으로 돌아옴 (|yaw| 최대 ${maxYaw.toFixed(2)})`)
ok(!stuck && arrived, '손으로 계속 걸어 석탑 마당에 닿음')
await browser.close(); process.exit(fail ? 1 : 0)
