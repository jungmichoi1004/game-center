// 블록 맞추기 미션·보상 창 문구와 실제 한도 비교 (샌드박스, 월드 회원)
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = 'http://localhost:3000'
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(readFileSync('.dev.vars', 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const tk = sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:cap' + Math.random()).digest('hex').slice(0, 32), nick: '한도확인', role: 'member', aud: 'training', exp: Date.now() + 600000 })
const a = await (await fetch(BASE + '/api/auth/member', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: tk }) })).json()
const h = { authorization: 'Bearer ' + a.token }
const m = await (await fetch(BASE + '/api/missions', { headers: h })).json()
const r = await (await fetch(BASE + '/api/rewards', { headers: h })).json()
console.log('API dailyCap (missions / rewards):', m.dailyCap, '/', r.policy?.dailyCap, '| provider', a.user.provider)
const b = await chromium.launch()
const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(BASE + '/#t=' + sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:cap2' + Math.random()).digest('hex').slice(0, 32), nick: '한도확인', role: 'member', aud: 'training', exp: Date.now() + 600000 }), { waitUntil: 'networkidle' })
await p.waitForTimeout(800)
await p.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500)
for (const id of ['missions', 'rewards']) {
  await p.locator(`[data-sheet="${id}"]`).click({ timeout: 5000 }).catch((e) => console.log('click fail', id, e.message.slice(0, 80)))
  await p.waitForTimeout(2000)
  const txt = ((await p.locator('#sheet').innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ')
  console.log(id, '→', (txt.match(/[^.·]*(1,500|한도|오늘 획득)[^.·]*/g) || []).map((x) => x.trim()).join(' | ').slice(0, 300), '| TEST:', /TEST/.test(txt))
  await p.keyboard.press('Escape'); await p.waitForTimeout(600)
}
console.log('JS errors:', errs.length ? errs.join(' | ') : 'none')
await b.close()
