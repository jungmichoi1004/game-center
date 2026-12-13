// 메인 상단 확인: 일반 브라우저 / 월드 허브 iframe — 상단 오른쪽 버튼 목록 + 캡처
import { chromium, devices } from 'playwright'
const BASE = process.env.BASE || 'http://localhost:3000'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
await p.goto(BASE + '/', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500)
const vis = async (f) => f.evaluate(() => [...document.querySelectorAll('#portal-top button')].filter((x) => x.offsetParent).map((x) => x.id))
console.log('browser top buttons:', JSON.stringify(await vis(p)))
await p.screenshot({ path: '/tmp/topbar.png', clip: { x: 0, y: 0, width: 390, height: 260 } })
await b.close()
