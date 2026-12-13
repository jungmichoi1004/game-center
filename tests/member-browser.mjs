// 앱이 보낸 입장권으로 트레이닝센터를 열었을 때(새 창 / 앱 안 iframe) 브라우저 동작 확인
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3000'
const SECRET = /TRAINING_TOKEN_SECRET=(\S+)/.exec(readFileSync('.dev.vars', 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const ticket = (nick) => { const p = b64u(JSON.stringify({ sub: 'n' + createHmac('sha256', SECRET).update('training-sub:' + Math.random()).digest('hex').slice(0, 32), nick, role: 'member', aud: 'training', exp: Date.now() + 600000 })); return p + '.' + b64u(createHmac('sha256', SECRET).update(p).digest()) }
const results = []
const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  — ' + info : ''}`) }
const b = await chromium.launch()
const errors = []
// 1) direct open with ticket (portal)
let ctx = await b.newContext({ ...devices['iPhone 13'] })
let p = await ctx.newPage()
p.on('pageerror', (e) => errors.push(String(e)))
await p.goto(BASE + '/#t=' + ticket('김영희'))
await p.waitForFunction(() => window.__portal?.profile?.provider === 'neuro', null, { timeout: 15000 }).catch(() => {})
check('portal: signed in as member with app nickname', (await p.evaluate(() => window.__portal?.profile?.nickname)) === '김영희')
check('portal: ticket removed from the address bar', !(await p.evaluate(() => location.href)).includes('t='), await p.evaluate(() => location.href))
await p.evaluate(() => window.__portal.showTab('me'))
await p.waitForSelector('.me-name', { timeout: 10000 })
check('내 정보 shows the nickname + member note', (await p.textContent('.me-name')) === '김영희' && (await p.textContent('#me-body')).includes('뉴로메트릭 회원으로 연결'))
check('앱으로 button hidden outside the app', await p.locator('#btn-app-close').isHidden())
// same browser → games keep the member account
await p.goto(BASE + '/games/memory?e2e=1')
await p.waitForFunction(() => window.__memory?.S.profile, null, { timeout: 15000 })
check('기억의 마을 uses the same member account', (await p.evaluate(() => window.__memory.S.profile.nickname)) === '김영희')
await p.goto(BASE + '/games/block-flow#settings')
await p.waitForTimeout(1500)
const nickInput = p.locator('#nick-input')
check('BLOCK FLOW settings: nickname locked to the app 대화명', (await nickInput.count()) === 1 && (await nickInput.isDisabled()), String(await nickInput.count()))
await ctx.close()
// 2) inside the 뉴로메트릭 app (iframe from another origin) — app page served from a local stub
ctx = await b.newContext({ ...devices['iPhone 13'], userAgent: devices['iPhone 13'].userAgent + ' KAKAOTALK 10.8.5' })
p = await ctx.newPage()
p.on('pageerror', (e) => errors.push(String(e)))
const t2 = ticket('박철수')
// serve the training center under its real https address, proxied to the local server
await p.route('https://training.ilovebrain.kr/**', async (r) => {
  const u = new URL(r.request().url())
  const res = await r.fetch({ url: BASE + u.pathname + u.search })
  await r.fulfill({ response: res })
})
await p.route('https://neuro.ilovebrain.kr/app-stub', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><iframe id="f" style="width:100vw;height:100vh;border:0" src="https://training.ilovebrain.kr/#t=${t2}&app=1"></iframe><script>window.msgs=[];addEventListener('message',e=>msgs.push({o:e.origin,t:e.data&&e.data.type}))</script></body>` }))
await p.goto('https://neuro.ilovebrain.kr/app-stub')
const fr = () => p.frames().find((f) => f.url().startsWith('https://training.ilovebrain.kr'))
await p.waitForTimeout(3500)
const f = fr()
check('iframe: page loads inside the app', !!f)
if (f) {
  check('iframe: member nickname', (await f.evaluate(() => window.__portal?.profile?.nickname)) === '박철수')
  check('iframe: KakaoTalk escape NOT triggered inside the app', (await f.locator('#inapp-bar').count()) === 0)
  check('iframe: 앱으로 button visible', await f.locator('#btn-app-close').isVisible())
  await f.locator('#btn-app-close').click()
  await p.waitForTimeout(300)
  const msgs = await p.evaluate(() => window.msgs)
  check('iframe → app messages: training-ready + training-close (to the app origin only)', msgs.some((m) => m.t === 'training-ready') && msgs.some((m) => m.t === 'training-close'), JSON.stringify(msgs))
}
await ctx.close()
// 3) inside the 원브레인월드 hub (world.ilovebrain.kr iframe)
ctx = await b.newContext({ ...devices['iPhone 13'] })
p = await ctx.newPage()
p.on('pageerror', (e) => errors.push(String(e)))
await p.route('https://training.ilovebrain.kr/**', async (r) => {
  const u = new URL(r.request().url())
  const res = await r.fetch({ url: BASE + u.pathname + u.search })
  await r.fulfill({ response: res })
})
await p.route('https://world.ilovebrain.kr/hub-stub', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><iframe id="f" style="width:100vw;height:100vh;border:0" src="https://training.ilovebrain.kr/"></iframe><script>window.msgs=[];addEventListener('message',e=>msgs.push({o:e.origin,t:e.data&&e.data.type}))</script></body>` }))
await p.goto('https://world.ilovebrain.kr/hub-stub')
await p.waitForTimeout(3500)
const wf = p.frames().find((x) => x.url().startsWith('https://training.ilovebrain.kr'))
check('hub iframe: page loads inside the 원브레인월드 hub', !!wf)
if (wf) {
  const csp = (await (await ctx.request.get(BASE + '/')).headers())['content-security-policy'] || ''
  check('CSP frame-ancestors includes https://world.ilovebrain.kr (기존 주소 유지)', csp.includes('https://world.ilovebrain.kr') && csp.includes('https://neuro.ilovebrain.kr') && csp.includes("'self'"), csp)
  check('hub iframe: 허브로 button visible', (await wf.locator('#btn-app-close').isVisible()) && (await wf.textContent('#btn-app-close')) === '허브로')
  await wf.locator('#btn-app-close').click()
  await p.waitForTimeout(300)
  const msgs = await p.evaluate(() => window.msgs)
  check('hub iframe → obw:home sent to world.ilovebrain.kr only', msgs.some((m) => m.t === 'obw:home') && !msgs.some((m) => m.t === 'training-close'), JSON.stringify(msgs))
  // 손님일 때 「원브레인월드 로그인」 → 새 창 없이 obw:login (월드가 로그인 뒤 이 앱으로 돌려보냄)
  await wf.evaluate(() => window.__portal.showTab('me'))
  await wf.waitForSelector('#btn-world-login', { timeout: 10000 }).catch(() => {})
  const pagesBefore = ctx.pages().length
  await wf.locator('#btn-world-login').click()
  await p.waitForTimeout(400)
  const msgs2 = await p.evaluate(() => window.msgs)
  check('hub iframe 손님 로그인 버튼 → obw:login, 새 창 없음, 주소 그대로', msgs2.some((m) => m.t === 'obw:login') && ctx.pages().length === pagesBefore && p.url() === 'https://world.ilovebrain.kr/hub-stub', JSON.stringify(msgs2))
}
await ctx.close()
check('no JS errors', errors.length === 0, errors.slice(0, 2).join(' | '))
await b.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
