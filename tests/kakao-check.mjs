import { chromium, devices } from 'playwright'
const KAKAO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5'
const b = await chromium.launch()
const out = []
const LINE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/14.0.0'
const AKAKAO = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.8.5'
for (const [label, ua] of [['kakao-ios', KAKAO], ['kakao-android', AKAKAO], ['line', LINE], ['normal', devices['iPhone 13'].userAgent]]) {
  const ctx = await b.newContext({ ...devices['iPhone 13'], userAgent: ua })
  const p = await ctx.newPage()
  const schemes = []
  p.on('request', (r) => { if (!r.url().startsWith('http')) schemes.push(r.url()) })
  // record attempted navigations to non-http schemes
  await p.addInitScript(() => { window.__tried = []; window.__inappNav = (u) => window.__tried.push(u) })
  for (const path of ['/', '/games/memory']) {
    await p.goto('http://localhost:3000' + path, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch((e) => out.push(label + path + ' goto ' + String(e).slice(0, 80)))
    await p.waitForTimeout(2200)
    const bar = await p.locator('#inapp-bar').count()
    const btn = bar ? await p.locator('#inapp-bar button').first().textContent() : ''
    const tried = await p.evaluate(() => window.__tried)
    out.push(`${label} ${path}: banner=${bar} ${btn} tried=${JSON.stringify(tried)}`)
    if (label === 'kakao-ios' && path === '/') await p.screenshot({ path: '/tmp/kakao_banner.png' })
  }
  await ctx.close()
}
console.log(out.join('\n'))
await b.close()
