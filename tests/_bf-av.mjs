import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = 'http://localhost:3000'
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(readFileSync('.dev.vars', 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const tk = sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:av' + Math.random()).digest('hex').slice(0, 32), nick: '단호', role: 'member', aud: 'training', exp: Date.now() + 600000, char_id: 'monk_m2' })
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone 13'] })
await ctx.route('https://world.ilovebrain.kr/static/metaverse/**', (r) => r.fulfill({ status: 200, contentType: 'image/webp', body: readFileSync('/tmp/char_monk_m2.webp') }))
const p = await ctx.newPage()
await p.goto(BASE + '/#t=' + tk, { waitUntil: 'networkidle' }); await p.waitForTimeout(1000)
const m = (sel) => p.evaluate((sel) => { const a = document.querySelector(sel); const w = a.querySelector('.cf-wrap'); const i = w.querySelector('img'); const R = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(1)) }; const cs = getComputedStyle(i); return { av: R(a), wrap: R(w), img: R(i), imgCss: { pos: cs.position, w: cs.width, maxW: cs.maxWidth, h: cs.height, display: cs.display, left: cs.left, top: cs.top, transform: cs.transform } } }, sel)
console.log('portal', JSON.stringify(await m('#btn-me')))
await p.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
console.log('bf', JSON.stringify(await m('#profile-avatar')))
await b.close()
