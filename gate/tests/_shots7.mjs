// v31 장면 사진(눈으로 확인용): 세계·시간·계절·이동 장면
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/s6'
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const shots = JSON.parse(process.env.SHOTS || '[]')
for (const s of shots) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, s.w)
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&' + (s.q || ''), { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 60000 })
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  await page.waitForTimeout(1500)
  await page.evaluate(d => { const w = window.__gow.world; w.d = d.d; w.x = w.targetX = d.x || 0; w.yaw = d.yaw || 0; if (d.d > 133) { w.stage = 2 } }, s)
  if (s.walk) await page.evaluate(() => { window.__gow.world.walking = true })
  await page.waitForTimeout(s.wait || 2500)
  await page.evaluate(() => { document.getElementById('hint').classList.remove('show'); document.querySelectorAll('.toast,#toast').forEach(e => e.classList.remove('show')) })
  await page.screenshot({ path: `${OUT}/${s.name}.png` })
  const info = await page.evaluate(() => ({ d: +window.__gow.world.d.toFixed(2), y: +window.__gow.world.player.group.position.y.toFixed(2), clip: window.__gow.world.player.clip, ride: window.__gow.world.rides.riding }))
  console.log(s.name, JSON.stringify(info), errs.join(' | '))
  await ctx.close()
}
await browser.close()
