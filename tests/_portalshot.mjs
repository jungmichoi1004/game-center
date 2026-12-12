import { chromium, devices } from 'playwright'
const base = process.argv[2] || 'http://localhost:3000'
const b = await chromium.launch()
const errs = []
for (const [dev, vp, tag] of [['iPhone 13', null, 'i13'], ['iPhone SE', { width: 320, height: 568 }, 'se']]) {
  const ctx = await b.newContext({ ...devices[dev], ...(vp ? { viewport: vp } : {}) })
  const p = await ctx.newPage()
  p.on('pageerror', e => errs.push(e.message))
  await p.goto(base + '/', { waitUntil: 'networkidle' })
  const H = await p.evaluate(() => document.body.scrollHeight)
  for (let y = 0; y < H; y += 400) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(80) }
  const vh = vp ? vp.height : 664
  const stops = [0, 700, 1500, 2600, H - vh]
  let i = 0
  for (const y of stops) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(300); await p.screenshot({ path: `/tmp/pt-${tag}-${i++}.png` }) }
  if (tag === 'i13') {
    for (const t of ['games', 'me', 'ranking']) { await p.tap(`[data-tab="${t}"]`); await p.waitForTimeout(1500); await p.screenshot({ path: `/tmp/pt-${tag}-${i++}.png` }) }
    await p.tap('[data-tab="home"]'); await p.waitForTimeout(300)
    await p.tap('#all-games .tile[data-game="hidden"] .t-body'); await p.waitForTimeout(600); await p.screenshot({ path: `/tmp/pt-${tag}-${i++}.png` })
  }
  const ow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  console.log(tag, 'frames', i, 'hOverflow', ow)
  await ctx.close()
}
console.log('errors', errs)
await b.close()
