// 옛 서비스워커(v14: 주소만 같은 옛 CSS 를 내줌)가 깔린 휴대폰이 새 배포를 열 때 복구되는지
//   node tests/sw-upgrade.mjs [BASE] [OLD_SW_FILE]
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
const BASE = process.argv[2] || 'https://brain-touch-games.pages.dev'
const OLD = readFileSync(process.argv[3] || '/tmp/sw-v14.js', 'utf8')
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
const p = await ctx.newPage()
// 1) 옛 sw.js 를 설치시킨다
await ctx.route(BASE + '/sw.js', (r) => r.fulfill({ contentType: 'application/javascript', headers: { 'cache-control': 'no-cache' }, body: OLD }))
await p.goto(BASE + '/', { waitUntil: 'networkidle' })
await p.evaluate(() => navigator.serviceWorker.ready)
await p.reload({ waitUntil: 'networkidle' })
await p.waitForTimeout(1500)
console.log('old SW caches:', (await p.evaluate(() => caches.keys())).join(','))
// 2) 옛 캐시에 옛 디자인 CSS 를 주소만 키로 넣어 둠 (실제 휴대폰 상태 흉내)
await p.evaluate(async () => {
  for (const n of await caches.keys()) {
    const c = await caches.open(n)
    for (const k of await c.keys()) if (new URL(k.url).pathname === '/static/portal.css') await c.delete(k)
    await c.put('/static/portal.css', new Response('.tile{display:flex;flex-direction:column;border-radius:22px;background:#18223e;padding:12px}', { headers: { 'content-type': 'text/css' } }))
  }
})
// 3) 이제 실제 새 sw.js 를 내주고, HTML 은 처음 보는 ?v= 로 (새 배포)
await ctx.unroute(BASE + '/sw.js')
await p.route(BASE + '/', async (r) => {
  const res = await r.fetch()
  await r.fulfill({ response: res, body: (await res.text()).replace(/portal\.css\?v=[^"]+/, 'portal.css?v=up' + Date.now()) })
})
// 옛 SW 를 감지하면 페이지가 스스로 한 번 새로고침함 → 그 사이 reload 가 끊겨도 정상
await p.reload({ waitUntil: 'networkidle' }).catch((e) => console.log('  (자동 새로고침으로 끊김 — 정상)', String(e).split('\n')[0].slice(0, 60)))
await p.waitForTimeout(7000)
await p.waitForLoadState('networkidle').catch(() => {})
await p.waitForSelector('#all-games .appicon', { timeout: 15000 })
const w = await p.evaluate(() => document.querySelector('#all-games .appicon')?.getBoundingClientRect().width)
const dir = await p.evaluate(() => getComputedStyle(document.querySelector('#all-games .row-store')).flexDirection)
const caches2 = await p.evaluate(() => caches.keys())
const ok = w > 40 && w < 80 && dir === 'row'
console.log(`${ok ? 'PASS' : 'FAIL'}  옛 SW → 새 화면 정상 — icon ${Math.round(w)}px, ${dir}, caches now: ${caches2.join(',') || '(none)'}`)
await p.screenshot({ path: '/tmp/sw-upgrade.png' })
await b.close()
process.exit(ok ? 0 : 1)
