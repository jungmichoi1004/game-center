import { chromium, devices } from 'playwright'
const base = process.argv[2] || 'http://localhost:3000'
const b = await chromium.launch()
for (const [dev, vp, tag] of [['iPhone 13', null, 'i13'], ['iPhone SE', { width: 320, height: 568 }, 'se']]) {
  const ctx = await b.newContext({ ...devices[dev], ...(vp ? { viewport: vp } : {}) })
  const p = await ctx.newPage()
  await p.goto(base + '/', { waitUntil: 'networkidle' })
  await p.evaluate(() => document.getElementById('all-games').scrollIntoView())
  await p.evaluate(() => scrollBy(0, -70))
  await p.waitForTimeout(400)
  await p.screenshot({ path: `/tmp/list-${tag}.png` })
  const desc = await p.locator('#all-games .t-line').count()
  const ow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  console.log(tag, 'desc', desc, 'hOverflow', ow)
  await ctx.close()
}
await b.close()
