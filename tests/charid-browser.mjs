// 원브레인월드 char_id 얼굴 표시 (샌드박스) — 월드 그림은 가짜 그림(160x224)으로 대신한다
//   node tests/charid-browser.mjs   (BASE 기본 http://localhost:3000)
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3000'
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(vars)[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const sub = (k) => 'w' + createHmac('sha256', W).update('training-sub:cid-' + k + Date.now()).digest('hex').slice(0, 32)
const ticket = (k, extra) => sign({ sub: sub(k), nick: '얼굴' + k, role: 'member', aud: 'training', exp: Date.now() + 600000, ...extra })
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const post = async (t) => { const r = await fetch(BASE + '/api/auth/member', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: t }) }); return [r.status, await r.json()] }

// 1) API: 모르는 항목 무시 · 형식 검사
let [s, d] = await post(ticket('a', { char_id: 'girl_02', unknown_field: { x: 1 }, color: '#fff' }))
check('입장권에 char_id + 모르는 항목 → 오류 없이 입장', s === 200, String(s))
check('charId 저장 (girl_02)', d.user?.charId === 'girl_02', d.user?.charId)
;[s, d] = await post(ticket('b', { char_id: 'Bad-ID!' }))
check('형식이 틀린 char_id → 입장은 되고 charId 없음', s === 200 && d.user?.charId === null, `${s} ${d.user?.charId}`)
;[s, d] = await post(ticket('c', {}))
check('char_id 없음 → charId 없음 (기본 표시)', s === 200 && d.user?.charId === null, `${s} ${d.user?.charId}`)
;[s, d] = await post(ticket('d', { char_id: 'x'.repeat(25) }))
check('25자 char_id → 쓰지 않음', s === 200 && d.user?.charId === null)

// 2) 화면: 얼굴 덮개 + 404 이면 기본 표시로
const b = await chromium.launch({executablePath:process.env.CHROME_PATH})
const fixture = await b.newPage()
const image = Buffer.from(await fixture.evaluate(()=>{
  const canvas=document.createElement('canvas')
  canvas.width=160
  canvas.height=224
  canvas.getContext('2d').fillRect(7,2,29,29)
  return canvas.toDataURL('image/webp').split(',')[1]
}),'base64')
await fixture.close()
const errors = []
async function open(charId, imgOk) {
  const ctx = await b.newContext({ ...devices['iPhone 13'] })
  await ctx.route('https://world.ilovebrain.kr/static/metaverse/**', (r) =>
    imgOk ? r.fulfill({ status: 200, contentType: 'image/webp', body: image }) : r.fulfill({ status: 404, body: 'nf' }))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  const t = ticket('p' + Math.random().toString(36).slice(2, 6), charId ? { char_id: charId } : {})
  await p.goto(BASE + '/#t=' + t, { waitUntil: 'networkidle' })
  await p.waitForTimeout(1500)
  return { ctx, p }
}
let { ctx, p } = await open('girl_02', true)
const top = await p.evaluate(() => { const w = document.querySelector('#btn-me .cf-wrap'); const i = w?.querySelector('img'); if (!w || !i) return null; const cs = getComputedStyle(w); return { ok: i.complete && i.naturalWidth === 160, bg: cs.backgroundImage.includes('char_girl_02'), size: cs.backgroundSize, pos: cs.backgroundPosition, clip: cs.overflow === 'hidden' && cs.borderRadius === '50%' } })
check('상단 내 기록 버튼에 얼굴 (배경 그림, 동그랗게 잘림)', !!top?.ok && top.bg && top.clip, JSON.stringify(top))
check('얼굴 확대 비율 (그림 폭 = 원 지름 × 160/29, 위치 (7,2))', top && top.size.startsWith('551.72%') && top.pos === '5.344% 1.026%', top && `${top.size} / ${top.pos}`)
await p.evaluate(() => window.__portal.showTab('me')); await p.waitForTimeout(1500)
check('내 기록 큰 동그라미에 얼굴', await p.locator('#me-body .me-ring .avatar .cf-wrap img').count() === 1)
await p.screenshot({ path: '/tmp/charid-me.png', clip: { x: 0, y: 0, width: 390, height: 330 } })
await p.evaluate(() => window.__portal.showTab('home')); await p.waitForTimeout(300)
await p.screenshot({ path: '/tmp/charid-top.png', clip: { x: 0, y: 0, width: 390, height: 110 } })
await ctx.close()
;({ ctx, p } = await open('ghost_99', false))
await p.waitForTimeout(800)
check('그림 404 → 덮개 지움, 기본 표시(첫 글자) 유지', (await p.locator('#btn-me .cf-wrap').count()) === 0 && ((await p.textContent('#me-initial')) || '').trim() === '얼', await p.textContent('#me-initial'))
await ctx.close()
;({ ctx, p } = await open(null, true))
check('char_id 없는 회원 → 덮개 없음', (await p.locator('#btn-me .cf-wrap').count()) === 0)
await ctx.close()
await b.close()
check('JS 오류 없음', errors.length === 0, errors.join(' | '))
console.log(`\n${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
