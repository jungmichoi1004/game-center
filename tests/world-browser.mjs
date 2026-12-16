// 원브레인월드 회원 화면 확인 (2026-12-13)
//   node tests/world-browser.mjs          — 월드 입장권으로 열기 · 허브 iframe · 내 기록 지갑 표시
//   GATE=1 node tests/world-browser.mjs   — 서버 MEMBERS_ONLY=1 일 때 손님 안내 화면 (훈련 열지 않음)
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3000'
const vars = readFileSync('.dev.vars', 'utf8')
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(vars)[1]
const N = /^TRAINING_TOKEN_SECRET=(\S+)/m.exec(vars)[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (pl, sec) => { const p = b64u(JSON.stringify(pl)); return p + '.' + b64u(createHmac('sha256', sec).update(p).digest()) }
const wSub = (no) => 'w' + createHmac('sha256', W).update('training-sub:' + no).digest('hex').slice(0, 32)
const wTicket = (no, nick) => sign({ sub: wSub(no), nick, role: 'member', aud: 'training', exp: Date.now() + 600000 }, W)
const nTicket = (nick) => sign({ sub: 'n' + createHmac('sha256', N).update('x' + Math.random()).digest('hex').slice(0, 32), nick, role: 'member', aud: 'training', exp: Date.now() + 600000 }, N)
const results = []
const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  — ' + info : ''}`) }
const b = await chromium.launch({executablePath:process.env.CHROME_PATH})
const errors = []
const proxy = async (p) => p.route('https://training.ilovebrain.kr/**', async (r) => { const u = new URL(r.request().url()); await r.fulfill({ response: await r.fetch({ url: BASE + u.pathname + u.search }) }) })

if (!process.env.GATE) {
  // 1) 월드 입장권으로 직접 열기
  const no = 'b-' + Math.random().toString(36).slice(2, 8)
  await fetch((process.env.WORLD_MOCK || 'http://127.0.0.1:8899')+'/__ctl', { method: 'POST', body: JSON.stringify({ register: [wSub(no)] }) }).catch(() => {})
  let ctx = await b.newContext({ ...devices['iPhone 13'] })
  let p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(BASE + '/#t=' + wTicket(no, '이월드'))
  await p.waitForFunction(() => window.__portal?.profile?.provider === 'world', null, { timeout: 15000 }).catch(() => {})
  check('월드 입장권 → 원브레인월드 회원 · 월드 닉네임', (await p.evaluate(() => window.__portal?.profile?.nickname)) === '이월드')
  check('주소창에서 입장권 지움', !(await p.evaluate(() => location.href)).includes('t='))
  check('손님 안내 화면 없음 (회원)', (await p.locator('#members-gate').count()) === 0)
  await p.evaluate(() => window.__portal.showTab('me'))
  await p.waitForSelector('.me-name', { timeout: 10000 })
  await p.waitForTimeout(800)
  const me = await p.textContent('#me-body')
  check('내 기록: 원브레인월드 회원 표시', me.includes('원브레인월드 연결'))
  check('내 기록: 원브레인월드 크레딧 · 남은 한도 (가짜 월드 서버)', me.includes('월드 지갑 잔액') && me.includes('잔여 한도') && me.includes('1,000 C') && me.includes('지급 완료 내역 없음'), me.replace(/\s+/g, ' ').slice(0, 160))
  await p.screenshot({ path: '/tmp/world-me.png' })
  await p.goto(BASE + '/games/block-flow#settings')
  await p.waitForTimeout(1500)
  check('BLOCK FLOW 설정: 닉네임 잠김 (월드 닉네임)', (await p.locator('#nick-input').isDisabled()) && (await p.textContent('#sheet')).includes('원브레인월드 닉네임'))
  await ctx.close()

  // 2) 원브레인월드 허브 iframe 안에서 입장권으로 열기
  ctx = await b.newContext({ ...devices['iPhone 13'] })
  p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await proxy(p)
  const t = wTicket('h-' + Math.random().toString(36).slice(2, 8), '허브회원')
  await p.route('https://world.ilovebrain.kr/hub-stub', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><iframe style="width:100vw;height:100vh;border:0" src="https://training.ilovebrain.kr/#t=${t}"></iframe><script>window.msgs=[];addEventListener('message',e=>msgs.push({o:e.origin,t:e.data&&e.data.type}))</script></body>` }))
  await p.goto('https://world.ilovebrain.kr/hub-stub')
  await p.waitForTimeout(3500)
  const f = p.frames().find((x) => x.url().startsWith('https://training.ilovebrain.kr'))
  check('허브 iframe: 월드 회원 닉네임', (await f?.evaluate(() => window.__portal?.profile?.nickname)) === '허브회원')
  check('허브 iframe: 「허브로」 버튼 없음', (await f?.locator('#btn-app-close').isHidden()) === true)
  await ctx.close()
} else {
  // 3) MEMBERS_ONLY=1: 입장권 없이 → 안내 화면, 훈련 열지 않음 · 손님 기록 지우지 않음
  let ctx = await b.newContext({ ...devices['iPhone 13'] })
  let p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(BASE + '/')
  await p.waitForSelector('#members-gate', { timeout: 10000 }).catch(() => {})
  check('입장권 없이 메인 → 회원 안내 화면', await p.isVisible('#members-gate'))
  check('안내 문구 · 로그인 버튼 → world.ilovebrain.kr/hub', (await p.textContent('#members-gate')).includes('원브레인월드 회원만') && (await p.getAttribute('#mg-go', 'href')) === 'https://world.ilovebrain.kr/hub')
  check('안내 버튼 크게 (높이 ≥ 56px)', (await p.locator('#mg-go').boundingBox()).height >= 56)
  await p.screenshot({ path: '/tmp/world-gate.png' })
  for (const g of ['/games/memory', '/games/hidden', '/games/bubble', '/games/stroop', '/games/block-flow']) {
    await p.goto(BASE + g)
    await p.waitForSelector('#members-gate', { timeout: 10000 }).catch(() => {})
    check(`${g} → 회원 안내 화면`, await p.isVisible('#members-gate'))
  }
  const guestCreate = await p.evaluate(async () => (await fetch('/api/auth/guest', { method: 'POST', body: '{}' })).status)
  check('손님 계정 만들기 막힘 (403)', guestCreate === 403)
  await ctx.close()
  // Legacy tickets without a World session require re-entry. Bound tickets are tested in world-session.mjs.
  ctx = await b.newContext({ ...devices['iPhone 13'] })
  p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(BASE + '/#t=' + wTicket('g-' + Math.random().toString(36).slice(2, 8), '회원입장'))
  await p.waitForSelector('#members-gate',{timeout:5000})
  check('세션 연결 전 월드 입장권 → 월드 재입장 안내',!(await p.evaluate(()=>window.__portal?.profile)))
  await ctx.close()
  // 회원 전용 센터는 월드에서 입장한다.
  ctx = await b.newContext({ ...devices['iPhone 13'] })
  p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await proxy(p)
  const nt = nTicket('뉴로회원')
  await p.route('https://neuro.ilovebrain.kr/app-stub', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><iframe style="width:100vw;height:100vh;border:0" src="https://training.ilovebrain.kr/#t=${nt}&app=1"></iframe></body>` }))
  await p.goto('https://neuro.ilovebrain.kr/app-stub')
  await p.waitForTimeout(3500)
  const f = p.frames().find((x) => x.url().startsWith('https://training.ilovebrain.kr'))
  check('뉴로메트릭 단독 입장권 → 월드 재입장 안내',!!f && await f.isVisible('#members-gate') && !(await f.evaluate(()=>window.__portal?.profile)))
  await ctx.close()
}
check('no JS errors', errors.length === 0, errors.slice(0, 2).join(' | '))
await b.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
