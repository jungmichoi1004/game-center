// 실제 월드 그림(monk_m2, nope_zz)으로 얼굴 자르기 확인 — 샌드박스 서버 + 로컬 입장권
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3000'
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const t = (c) => sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:real-' + c + Date.now()).digest('hex').slice(0, 32), nick: '단호', role: 'member', aud: 'training', exp: Date.now() + 600000, char_id: c })
const b = await chromium.launch()
const errs = []
for (const c of ['monk_m2', 'nope_zz']) {
  const ctx = await b.newContext({ ...devices['iPhone 13'] })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  const img = []
  p.on('response', (r) => { if (r.url().includes('/static/metaverse/')) img.push(r.status() + ' ' + r.url().split('/').pop()) })
  await p.goto(BASE + '/#t=' + t(c), { waitUntil: 'networkidle' }); await p.waitForTimeout(2000)
  const face = await p.locator('#btn-me .cf-wrap img').count()
  console.log(c, 'image:', img.join(','), '| face shown:', face === 1, '| initial:', (await p.textContent('#me-initial')).trim())
  if (c === 'monk_m2') {
    await p.screenshot({ path: '/tmp/real-top.png', clip: { x: 0, y: 0, width: 390, height: 100 } })
    await p.evaluate(() => window.__portal.showTab('me')); await p.waitForTimeout(1500)
    await p.screenshot({ path: '/tmp/real-me.png', clip: { x: 0, y: 0, width: 390, height: 300 } })
    await p.evaluate(() => window.__portal.showTab('ranking')); await p.waitForTimeout(1500)
  }
  await ctx.close()
}
await b.close()
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none')
