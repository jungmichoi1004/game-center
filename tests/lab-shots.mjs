// 카메라 실험 화면 3가지 디자인 캡처 (모의 신호). node tests/lab-shots.mjs
import { chromium, devices } from 'playwright'
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = 'tests/screenshots/lab'
const browser = await chromium.launch()
const errs = []
for (const dev of ['iPhone 13', 'iPhone SE', 'Pixel 7']) {
  for (const d of ['mirror', 'gauge', 'calm']) {
    const ctx = await browser.newContext({ ...devices[dev] })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errs.push(`${dev}/${d}: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error') errs.push(`${dev}/${d} console: ${m.text()}`) })
    await page.goto(`${BASE}/games/meditation/lab?design=${d}&program=box&mock=1&auto=1`, { waitUntil: 'load' })
    await page.waitForTimeout(d === 'gauge' ? 16000 : 4000)
    await page.screenshot({ path: `${OUT}/${d}-${dev.replace(' ', '')}.png`, fullPage: d === 'gauge' })
    await ctx.close()
  }
}
await browser.close()
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'JS errors: none')
