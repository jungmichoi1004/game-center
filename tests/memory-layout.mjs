// 기억의 마을 layout check on 5 phone sizes (real browser, real taps).
//   node tests/memory-layout.mjs
// For every size: home / map / goal modal fit, and while answering each game kind the
// board, its foot (keypad / dots) and the header must all be inside the screen without overlap.
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE = process.env.BASE || 'http://localhost:3000'
mkdirSync('screenshots', { recursive: true })
const SIZES = [
  ['320x568', { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['iPhone_SE', devices['iPhone SE']],
  ['iPhone_13', devices['iPhone 13']],
  ['Pixel_7', devices['Pixel 7']],
  ['Galaxy_S9+', devices['Galaxy S9+']],
]
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch()
const errors = []

/** geometry of the play screen: everything inside the viewport, board not under the foot */
const geo = (page) => page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right } }
  const board = document.querySelector('#p-board > *')
  const bb = board ? board.getBoundingClientRect() : null
  return { vw: innerWidth, vh: innerHeight, card: r('#p-card'), foot: r('#p-foot'), board: bb && { t: bb.top, b: bb.bottom, l: bb.left, r: bb.right }, hscroll: document.documentElement.scrollWidth > innerWidth + 1 }
})

async function playAndMeasure(page, tag, seen) {
  for (let g = 0; g < 900; g++) {
    if (await page.locator('#scr-result.on').count()) return
    const st = await page.evaluate(() => window.__memory.debugState())
    if (st && st.phase === 'show' && ['shop', 'names', 'appt', 'change'].includes(st.kind) && !seen.has(st.kind + '_show')) {
      seen.add(st.kind + '_show')
      await sleep(450)
      const m = await geo(page)
      const inside = m.board && m.board.t >= m.card.b - 1 && m.board.b <= m.foot.t + 1 && m.board.l >= -1 && m.board.r <= m.vw + 1
      check(`[${tag}] ${st.kind} (memorise): content fits`, inside && !m.hscroll, JSON.stringify({ card: Math.round(m.card.b), board: m.board && [Math.round(m.board.t), Math.round(m.board.b), Math.round(m.board.l), Math.round(m.board.r)], foot: Math.round(m.foot.t) }))
      await page.screenshot({ path: `screenshots/memlay_${tag}_${st.kind}_show.png` })
    }
    if (!st || !st.accepting) { await sleep(70); continue }
    if (!seen.has(st.kind)) {
      seen.add(st.kind)
      const m = await geo(page)
      const inside = m.board && m.board.t >= m.card.b - 1 && m.board.b <= m.foot.t + 1 && m.board.l >= -1 && m.board.r <= m.vw + 1 && m.foot.b <= m.vh + 1
      check(`[${tag}] ${st.kind}: board + controls fit`, inside && !m.hscroll, JSON.stringify({ card: Math.round(m.card.b), board: m.board && [Math.round(m.board.t), Math.round(m.board.b), Math.round(m.board.l), Math.round(m.board.r)], foot: [Math.round(m.foot.t), Math.round(m.foot.b)], vh: m.vh }))
      // minimum touch size for 40–60대 users
      const minCell = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#p-board [data-v], #p-foot [data-key]')].map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))))
      check(`[${tag}] ${st.kind}: touch targets ≥ 44px`, minCell >= 44, `${Math.round(minCell)}px`)
      await page.screenshot({ path: `screenshots/memlay_${tag}_${st.kind}.png` })
    }
    const p = st.perfect
    if (st.kind === 'digits') {
      for (const d of p) await page.locator(`#p-foot [data-key="${d}"]`).click()
      await page.waitForFunction((ri) => { const s = window.__memory.debugState(); return !s || s.ri !== ri }, st.ri, { timeout: 10000 })
      continue
    }
    let t
    if (st.kind === 'shop') {
      const taken = await page.$$eval('#p-board .good', (els) => els.map((e) => e.classList.contains('sel')))
      t = p.find((v) => !taken[v])
      if (t === undefined) { await sleep(100); continue }
    } else if (st.kind === 'names' || st.kind === 'appt') t = p[st.pos]
    else if (st.kind === 'change') t = st.round.target
    else if (st.kind === 'pairs') {
      const cls = await page.$$eval('#p-board .card', (els) => els.map((e) => e.className))
      t = p.find((v) => !/\b(up|gone|pair)\b/.test(cls[v]))
      if (t === undefined) { await sleep(100); continue }
    } else if (!['shop', 'names', 'appt', 'change'].includes(st.kind)) t = p[st.pos]
    const before = JSON.stringify([st.ri, st.pos, st.score])
    await sleep(200)
    await page.locator(`#p-board [data-v="${t}"]`).click()
    await page.waitForFunction((b) => { const s = window.__memory.debugState(); return !s || JSON.stringify([s.ri, s.pos, s.score]) !== b || !s.accepting || s.round.kind === 'pairs' }, before, { timeout: 5000 }).catch(() => {})
  }
}

for (const [tag, dev] of SIZES) {
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  await page.addLocatorHandler(page.locator('#rwp-ok'), async l => { await l.click() })
  page.on('pageerror', (e) => errors.push(`${tag}: ${e}`))
  try {
    await page.goto(BASE + '/games/memory?e2e=1')
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__memory?.S.profile, null, { timeout: 15000 })
    await sleep(500)
    await page.screenshot({ path: `screenshots/memlay_${tag}_home.png` })
    const h = await page.evaluate(() => {
      const b = document.querySelector('#btn-play').getBoundingClientRect(), t = document.querySelector('#tabbar').getBoundingClientRect()
      return { ok: b.bottom <= t.top + 1 && b.height >= 60, hs: document.documentElement.scrollWidth > innerWidth + 1 }
    })
    check(`[${tag}] home: play button above tab bar`, h.ok && !h.hs)
    await page.locator('#tabbar [data-tab="map"]').click()
    await sleep(700)
    await page.screenshot({ path: `screenshots/memlay_${tag}_map.png` })
    const mp = await page.evaluate(() => {
      const m = document.querySelector('#mbar').getBoundingClientRect(), t = document.querySelector('#tabbar').getBoundingClientRect()
      const now = document.querySelector('#map .pl.now').getBoundingClientRect()
      const labs = [...document.querySelectorAll('#map .lab')].map((e) => e.getBoundingClientRect())
      const clipped = labs.filter((b) => b.left < -1 || b.right > innerWidth + 1).length
      return { ok: m.bottom <= t.top + 1, nowVisible: now.top > 60 && now.bottom < m.top, clipped }
    })
    check(`[${tag}] map: bottom bar above tabs, current place visible, labels not clipped`, mp.ok && mp.nowVisible && mp.clipped === 0, JSON.stringify(mp))
    await page.evaluate(() => window.__memory.openStage(1))
    await sleep(500)
    await page.screenshot({ path: `screenshots/memlay_${tag}_goal.png` })
    const gm = await page.evaluate(() => { const b = document.querySelector('#btn-go').getBoundingClientRect(); return b.bottom <= innerHeight && b.top >= 0 })
    check(`[${tag}] goal modal: start button visible without scrolling`, gm)
    await page.evaluate(() => { document.getElementById('overlay').innerHTML = '' })
    // daily: where + seq + digits + path
    const seen = new Set()
    await page.evaluate(() => { window.__memory.begin(0) })
    await page.waitForFunction(() => window.__memory.debugState()?.mode === 'ranked' && document.querySelector('#scr-play.on'), null, { timeout: 15000 })
    await playAndMeasure(page, tag, seen)
    await page.waitForSelector('#res-score', { timeout: 15000 })
    await sleep(1400)
    await page.screenshot({ path: `screenshots/memlay_${tag}_result.png` })
    const rf = await page.evaluate(() => { const f = document.querySelector('.res-foot').getBoundingClientRect(); return f.bottom <= innerHeight + 1 })
    check(`[${tag}] result: buttons on screen`, rf)
    // pairs: largest board (stage 12 = 4×4) → unlock by previous clears in the local DB
    const uid = await page.evaluate(() => window.__memory.S.profile.id)
    const now = Date.now()
    const vals = Array.from({ length: 29 }, (_, i) => `(${uid},${i + 1},9999,3,1,${now},${now})`).join(',')
    execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT OR REPLACE INTO memory_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals}"`, { stdio: 'ignore' })
    await page.evaluate(() => window.__memory.S.refresh())
    await page.evaluate(() => { window.__memory.begin(12) })
    await page.waitForFunction(() => window.__memory.debugState()?.mode === 'ranked' && document.querySelector('#scr-play.on'), null, { timeout: 15000 })
    await playAndMeasure(page, tag, seen)
    await page.waitForSelector('#res-score', { timeout: 20000 })
    // seq 4×3 (stage 6) + path 5×5 are covered by daily/boss variants; also check the biggest seq board
    for (const n of [15, 21, 24, 27]) {
      await page.evaluate((k) => { window.__memory.begin(k) }, n)
      await page.waitForFunction(() => window.__memory.debugState()?.mode === 'ranked' && document.querySelector('#scr-play.on'), null, { timeout: 15000 })
      await playAndMeasure(page, tag, seen)
      await page.waitForSelector('#res-score', { timeout: 30000 })
    }
    seen.delete('seq')
    await page.evaluate(() => { window.__memory.begin(6) })
    await page.waitForFunction(() => window.__memory.debugState()?.mode === 'ranked' && document.querySelector('#scr-play.on'), null, { timeout: 15000 })
    await playAndMeasure(page, tag + '_4x3', seen)
    await page.waitForSelector('#res-score', { timeout: 20000 })
  } catch (e) {
    check(`[${tag}] flow`, false, String(e).slice(0, 200))
    await page.screenshot({ path: `screenshots/memlay_${tag}_error.png` })
  }
  await ctx.close()
}
check('no JS errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const fail = results.filter((r) => !r.ok)
console.log(`\n${results.length - fail.length}/${results.length} passed`)
process.exit(fail.length ? 1 : 0)
