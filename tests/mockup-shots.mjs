// Captures clean full-length mockup images (tab bar pinned to page bottom for the capture only).
import { chromium, devices } from 'playwright'
const b = await chromium.launch()
const ctx = await b.newContext(devices['iPhone 13'])
const p = await ctx.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
for (const k of ['a', 'b', 'c']) {
  await p.goto('http://localhost:3000/mockups/' + k, { waitUntil: 'networkidle' })
  await p.waitForTimeout(300)
  await p.screenshot({ path: `screenshots/mock_${k}_top.png` })
  await p.addStyleTag({ content: 'body{position:relative}.tabbar{position:absolute!important}.mock-badge{display:none}' })
  await p.screenshot({ path: `screenshots/mock_${k}_full.png`, fullPage: true })
}
console.log('errors', errs)
await b.close()
