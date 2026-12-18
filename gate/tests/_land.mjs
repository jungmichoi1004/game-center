// v41 넓은 땅 사진: 곳(POI)마다 앞 25m 에서 그쪽을 바라보고 찍는다. 사용: W=1 N=6 node tests/_land.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/land'
const W = +(process.env.W || 1), N = +(process.env.N || 6)
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, W)
const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e.stack||e).slice(0,600)))
await page.goto(BASE + '?learn=0&crowd=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
await page.waitForTimeout(1500)
const info = await page.evaluate(() => { const L = window.__gow.world.land; return { pois: L.pois.map(p => [p.kind, p.name, Math.round(p.X), Math.round(p.Z)]), paths: L.paths.length, blds: L.blds.length } })
console.log(JSON.stringify(info))
const shots = JSON.parse(process.env.SHOTS || 'null') ?? info.pois.slice(0, N).map((p, i) => ({ i }))
for (const s of shots) {
  await page.evaluate(s => {
    const w = window.__gow.world, L = w.land, p = L.pois[s.i]
    const ang = s.ang ?? (Math.atan2(p.X - L.x0 - L.size / 2, p.Z - L.z0 - L.size / 2) + Math.PI)
    const back = s.back ?? (p.r + 14)
    const X = p.X - Math.sin(ang) * back, Z = p.Z - Math.cos(ang) * back
    const l = window.__gow.locate(X, Z)
    w.d = l.d; w.x = w.targetX = l.x
    const th = window.__gow.frame(l.d).th, H = Math.atan2(p.X - X, -(p.Z - Z))
    w.yaw = H - th; w.camH = H; w.walking = false
  }, s)
  await page.waitForTimeout(2600)
  await page.evaluate(() => { document.getElementById('hint')?.classList.remove('show'); document.querySelectorAll('.toast,#toast').forEach(e => e.classList.remove('show')) })
  const name = `w${W}_poi${s.i}`
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log(name, info.pois[s.i]?.join(' '), errs.join(' | '))
}
await browser.close()
