import { chromium, devices } from 'playwright'
const b = await chromium.launch(); const errs=[]
const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage()
p.on('pageerror', e => errs.push(e.message))
for (const k of ['a','b','c']) {
  await p.goto(`http://localhost:3000/mockups/main/${k}.html`, { waitUntil: 'networkidle' })
  await p.waitForTimeout(500); await p.screenshot({ path: `/tmp/mm-${k}-0.png` })
  await p.evaluate(()=>scrollTo(0,640)); await p.waitForTimeout(400); await p.screenshot({ path: `/tmp/mm-${k}-1.png` })
  const ow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); console.log(k,'overflow',ow)
}
console.log('errors',errs); await b.close()
