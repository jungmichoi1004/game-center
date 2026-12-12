import { chromium, devices } from 'playwright'
const base = process.argv[2] || 'http://localhost:3000'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(e.message))
for (const n of ['store-a', 'store-b']) {
  await p.goto(`${base}/mockups/${n}`, { waitUntil: 'networkidle' })
  for (let y=0;y<9000;y+=500){ await p.evaluate(v=>scrollTo(0,v),y); await p.waitForTimeout(120) }
  await p.evaluate(()=>scrollTo(0,0)); await p.waitForTimeout(800)
  await p.screenshot({ path: `/tmp/${n}-full.png`, fullPage: true })
  await p.screenshot({ path: `/tmp/${n}-top.png` })
  const imgs = await p.$$eval('img', a => a.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src))
  const ow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  console.log(n, 'brokenImgs', imgs.length, 'hOverflow', ow, 'height', await p.evaluate(() => document.body.scrollHeight))
}
console.log('errors', errs)
await b.close()
