// v41 큰 건물 안 들어가기 시험: 문 앞 3m 에서 걸어 들어가 안을 찍고, 돌아서 나온다. 사용: W=1 B=대웅전 node tests/_room.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/room'
const W = +(process.env.W || 1), BN = process.env.B || '대웅전', BI = +(process.env.BI || 0)
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, W)
const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 400)))
await page.goto(BASE + '?learn=0&crowd=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
await page.waitForTimeout(1500)
const fs = await import('fs'); fs.mkdirSync(OUT, { recursive: true })
const shot = async n => { await page.evaluate(() => document.querySelectorAll('#hint,.toast,#toast').forEach(e => e.classList.remove('show'))); await page.screenshot({ path: `${OUT}/${n}.png` }); console.log(n, JSON.stringify(await page.evaluate(() => { const w = window.__gow.world; return { room: w.room?.b.name ?? null, d: +w.d.toFixed(1), x: +w.x.toFixed(1) } })), errs.join(' | ')) }
const name = await page.evaluate(({ BN, BI }) => {
  const w = window.__gow.world, bs = w.land.blds.filter(b => b.enter && (b.name === BN || BN === '*')), b = bs[BI]
  const c = Math.cos(b.rot), s = Math.sin(b.rot), lz = b.dp / 2 + 1.0
  const X = b.X - lz * s, Z = b.Z + lz * c
  const l = window.__gow.locate(X, Z)
  w.d = l.d; w.x = w.targetX = l.x
  const H = b.rot; w.yaw = H - window.__gow.frame(l.d).th; w.camH = H
  return b.name + ' ' + b.kind + ' ' + b.w + 'x' + b.dp
}, { BN, BI })
console.log('bld', name)
await page.waitForTimeout(1500); await shot('0_front')
await page.evaluate(() => { window.__gow.world.walking = true })
await page.waitForFunction(() => !!window.__gow.world.room, null, { timeout: 40000 }).catch(() => {})
await page.waitForTimeout(400)
await page.evaluate(() => { window.__gow.world.walking = false })
await page.waitForTimeout(1200); await shot('1_inside')
await page.evaluate(() => { const w = window.__gow.world; w.yaw += Math.PI / 2 })
await page.waitForTimeout(1600); await shot('2_side')
await page.evaluate(() => { const w = window.__gow.world, r = w.room; w.yaw += Math.PI / 2; if (r) { const b = r.b, c = Math.cos(b.rot), s = Math.sin(b.rot), lz = r.D / 2 - 0.7; w.roomX = b.X - lz * s; w.roomZ = b.Z + lz * c } w.walking = true })
await page.waitForFunction(() => !window.__gow.world.room, null, { timeout: 40000 }).catch(() => {})
await page.evaluate(() => { window.__gow.world.walking = false })
await page.waitForTimeout(1500); await shot('3_out')
await browser.close()
