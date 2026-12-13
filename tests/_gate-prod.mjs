// 운영 손님 안내 화면 확인 (MEMBERS_ONLY 켜짐일 때) — 새 브라우저(손님)로 열어 화면 문구만 본다. 계정 생성 없음.
import { chromium, devices } from 'playwright'
const P = process.env.BASE || 'https://brain-touch-games.pages.dev'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const pg = await ctx.newPage()
const calls = []
pg.on('response', (r) => { if (r.url().includes('/api/')) calls.push(r.status() + ' ' + new URL(r.url()).pathname) })
await pg.goto(P + '/', { waitUntil: 'networkidle' })
await pg.waitForTimeout(3000)
const txt = (await pg.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 400)
console.log('api:', calls.join(', '))
console.log('text:', txt)
await pg.screenshot({ path: '/tmp/gate-prod.png' })
await b.close()
