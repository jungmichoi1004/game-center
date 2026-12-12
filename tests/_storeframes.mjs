import { chromium, devices } from 'playwright'
const base = process.argv[2] || 'http://localhost:3000'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
for (const n of ['store-a', 'store-b']) {
  await p.goto(`${base}/mockups/${n}`, { waitUntil: 'networkidle' })
  const H = await p.evaluate(() => document.body.scrollHeight)
  for (let y = 0; y < H; y += 400) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(100) }
  const secs = await p.$$eval('section,.sec', a => a.map(s => s.getBoundingClientRect().top + scrollY))
  const vh = 664, stops = [0]
  for (const t of secs) if (t - 70 > stops[stops.length - 1] + vh * 0.8) stops.push(Math.min(t - 70, H - vh))
  if (stops[stops.length - 1] < H - vh - 50) stops.push(H - vh)
  let i = 0
  for (const y of stops) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(350); await p.screenshot({ path: `/tmp/${n}-f${i++}.png` }) }
  console.log(n, 'frames', i)
}
await b.close()
