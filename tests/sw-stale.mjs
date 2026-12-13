// 서비스워커가 옛 CSS 를 내주는지 재현/검증
//   node tests/sw-stale.mjs [BASE]   (https 필요 — 운영 주소로)
// 1) 첫 방문 → SW 설치  2) SW 캐시의 '/static/portal.css'(주소만 키)를 옛 디자인 CSS 처럼 바꿔 놓음
// 3) 다시 열기 → 새 화면이 올바른 CSS 로 그려지는지(앱 아이콘 64px, 가로 줄 배치)
import { chromium, devices } from 'playwright'
const BASE = process.argv[2] || 'https://brain-touch-games.pages.dev'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
await p.goto(BASE + '/', { waitUntil: 'networkidle' })
await p.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.ready, null, { timeout: 15000 })
await p.evaluate(() => navigator.serviceWorker.ready)
await p.reload({ waitUntil: 'networkidle' })
const names = await p.evaluate(() => caches.keys())
console.log('SW caches:', names.join(','), 'controlled:', await p.evaluate(() => !!navigator.serviceWorker.controller))
// 옛 디자인 CSS 흉내: .tile 을 세로 카드로 (실제 옛 portal.css 의 .tile 규칙)
await p.evaluate(async (names) => {
  for (const n of names) {
    const c = await caches.open(n)
    for (const k of await c.keys()) if (new URL(k.url).pathname === '/static/portal.css') await c.delete(k)
    await c.put('/static/portal.css', new Response('.tile{display:flex;flex-direction:column;border-radius:22px;background:#18223e;padding:12px}', { headers: { 'content-type': 'text/css' } }))
  }
}, names)
// 새 배포를 흉내: HTML 의 ?v= 를 처음 보는 값으로 바꿔서 요청
await p.route(BASE + '/', async (r) => {
  const res = await r.fetch()
  const html = (await res.text()).replace(/portal\.css\?v=[^"]+/, 'portal.css?v=fresh' + Date.now())
  await r.fulfill({ response: res, body: html })
})
await p.reload({ waitUntil: 'networkidle' })
await p.waitForTimeout(800)
const w = await p.evaluate(() => document.querySelector('#all-games .appicon')?.getBoundingClientRect().width)
const dir = await p.evaluate(() => getComputedStyle(document.querySelector('#all-games .row-store')).flexDirection)
const ok = w > 40 && w < 80 && dir === 'row'
console.log(`${ok ? 'PASS' : 'FAIL'}  새 HTML 이 옛 CSS 없이 올바르게 그려짐 — app icon width ${Math.round(w)}px, row ${dir}`)
await p.screenshot({ path: '/tmp/sw-stale.png' })
await b.close()
process.exit(ok ? 0 : 1)
