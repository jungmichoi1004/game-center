// 디자인 확인 (샌드박스): 블록 맞추기 상단 프로필 한 줄·TEST 없음·얼굴 잘림 / 메인 목록 칩 한 줄 — 실제 월드 그림 monk_m2
import { chromium, devices } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const BASE = process.env.BASE || 'http://localhost:3000'
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const tk = (nick) => sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:dz' + Math.random()).digest('hex').slice(0, 32), nick, role: 'member', aud: 'training', exp: Date.now() + 600000, char_id: 'monk_m2' })
const img = readFileSync('/tmp/char_monk_m2.webp')
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : ''}`) }
const b = await chromium.launch()
const errs = []
for (const w of [320, 360, 375, 390, 414]) {
  for (const nick of ['단호', '가나다라마바사아자차']) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: w, height: 800 } })
    await ctx.route('https://world.ilovebrain.kr/static/metaverse/**', (r) => r.fulfill({ status: 200, contentType: 'image/webp', body: img }))
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errs.push(e.message))
    await p.goto(BASE + '/#t=' + tk(nick), { waitUntil: 'networkidle' }); await p.waitForTimeout(900)
    if (nick === '단호') {
      const rows = await p.evaluate(() => [...document.querySelectorAll('#all-games .row-store')].map((r) => { const m = r.querySelector('.t-meta'); const cs = [...m.children].map((c) => c.getBoundingClientRect()); return { n: r.querySelector('.t-body b').childNodes[0].textContent.trim(), oneLine: new Set(cs.map((c) => Math.round(c.top))).size === 1, fits: m.scrollWidth <= m.clientWidth + 1 } }))
      check(`${w}px 메인 목록: 칩 한 줄·안 잘림`, rows.every((r) => r.oneLine && r.fits), rows.filter((r) => !r.oneLine || !r.fits))
      if (w === 390 || w === 320) { await p.locator('#all-games').scrollIntoViewIfNeeded(); await p.locator('#all-games').screenshot({ path: `/tmp/list-${w}.png` }) }
    }
    await p.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
    const top = await p.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect()
      const name = r('#profile-name'), lvl = r('.home-top .profile-level'), av = r('#profile-avatar'), chip = r('#btn-profile'), cr = r('#btn-credits'), hd = r('#home-top')
      const wrap = document.querySelector('#profile-avatar .cf-wrap')
      return { test: !!document.querySelector('#home-top .test-badge'), lvlOneLine: lvl.height < 26, lvlLeft: Math.abs(lvl.left - name.left) < 2, chipH: Math.round(chip.height), face: !!wrap && getComputedStyle(wrap).backgroundImage.includes('char_monk_m2'), faceClip: !!wrap && getComputedStyle(wrap).overflow === 'hidden', fitRow: cr.right <= hd.right + 1 && chip.right <= cr.left }
    })
    check(`${w}px 「${nick.slice(0, 4)}」 블록 맞추기 상단: TEST 없음·레벨 한 줄 왼쪽 정렬·얼굴·한 줄 배치`, !top.test && top.lvlOneLine && top.lvlLeft && top.face && top.faceClip && top.fitRow && top.chipH <= 60, top)
    if (nick === '단호' && (w === 390 || w === 320)) await p.screenshot({ path: `/tmp/bf-top-${w}.png`, clip: { x: 0, y: 0, width: w, height: 90 } })
    await ctx.close()
  }
}
// 404 그림 → 기본 표시
{
  const ctx = await b.newContext({ ...devices['iPhone 13'] })
  await ctx.route('https://world.ilovebrain.kr/static/metaverse/**', (r) => r.fulfill({ status: 404, body: 'nf' }))
  const p = await ctx.newPage()
  await p.goto(BASE + '/#t=' + tk('단호'), { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
  check('그림 404 → 덮개 지움 (메인)', (await p.locator('#btn-me .cf-wrap').count()) === 0)
  await p.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200)
  check('그림 404 → 덮개 지움 (블록 맞추기)', (await p.locator('#profile-avatar .cf-wrap').count()) === 0)
  await ctx.close()
}
await b.close()
check('JS 오류 없음', errs.length === 0, errs.join(' | '))
console.log(`\n${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
