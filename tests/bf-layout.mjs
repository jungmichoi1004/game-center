// BLOCK FLOW layout / readability probe across phone sizes.
import { chromium, devices } from 'playwright'
const BASE = (process.env.BASE || 'http://localhost:3000') + '/games/block-flow'
const results = []
const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  — ' + info : ''}`) }
const b = await chromium.launch()
const errors = []
for (const [dev, vp] of [['iPhone SE', { width: 320, height: 568 }], ['iPhone SE', null], ['iPhone 13', null], ['Pixel 7', null], ['Galaxy S9+', null]]) {
  const tag = dev.replace(/\W+/g, '_') + (vp ? `_${vp.width}x${vp.height}` : '')
  const ctx = await b.newContext({ ...devices[dev], ...(vp ? { viewport: vp } : {}) })
  const p = await ctx.newPage()
  await p.addLocatorHandler(p.locator('#rwp-ok'), async l => { await l.click() })
  p.on('pageerror', (e) => errors.push(tag + ': ' + e.message))
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(500)
  // home: smallest text size, everything visible
  const H = await p.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
    const texts = [...document.querySelectorAll('#screen-home *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
    const small = texts.map((e) => ({ t: e.textContent.trim().slice(0, 18), fs: parseFloat(getComputedStyle(e).fontSize) })).filter((x) => x.fs < (x.t === 'TEST' ? 12 : 13))
    const nav = [...document.querySelectorAll('#home-nav button')].map((e) => e.getBoundingClientRect())
    const out = [...document.querySelectorAll('#screen-home button, #screen-home a')].filter(vis).some((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 })
    return { small, navMinH: Math.min(...nav.map((r) => r.height)), out }
  })
  check(`[${tag}] home: nothing off-screen`, !H.out)
  check(`[${tag}] home: menu buttons ≥44px`, H.navMinH >= 44, `${Math.round(H.navMinH)}px`)
  check(`[${tag}] home: no text < 13px`, H.small.length === 0, JSON.stringify(H.small.slice(0, 4)))
  await p.tap('#btn-start'); await p.waitForTimeout(600)
  await p.screenshot({ path: `screenshots/bf_layout_${tag}_game.png` })
  const G = await p.evaluate(() => {
    const v = window.__bt.view
    const hud = [...document.querySelectorAll('#hud *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().width > 0)
    const small = hud.map((e) => ({ t: e.textContent.trim().slice(0, 12), fs: parseFloat(getComputedStyle(e).fontSize) })).filter((x) => x.fs < 12)
    const btns = [...document.querySelectorAll('#hud button')].filter((e) => !e.hidden && getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect())
    const cv = document.getElementById('game-canvas').getBoundingClientRect()
    return { cell: v.cell, trayCell: v.trayCell ?? null, trayBottom: cv.top + v.trayY + v.trayH, vh: innerHeight, small, btnMin: Math.min(...btns.map((r) => Math.min(r.width, r.height))), scroll: document.documentElement.scrollHeight > innerHeight + 1 }
  })
  check(`[${tag}] game: no page scroll`, !G.scroll)
  check(`[${tag}] game: board cell ≥34px`, G.cell >= 34, `${G.cell}px`)
  check(`[${tag}] game: tray fully on screen`, G.trayBottom <= G.vh + 1, `${Math.round(G.trayBottom)}/${G.vh}`)
  check(`[${tag}] game: HUD buttons ≥40px`, G.btnMin >= 40, `${Math.round(G.btnMin)}px`)
  check(`[${tag}] game: HUD text ≥12px`, G.small.length === 0, JSON.stringify(G.small))
  // game over → result card fits
  await p.evaluate(() => { let n = 0; while (!window.__bt.game.over && n++ < 3000) { let done = false; for (let s = 0; s < 3 && !done; s++) for (let r = 0; r < 8 && !done; r++) for (let c = 0; c < 8 && !done; c++) if (window.__bt.canPlace(s, r, c)) { window.__bt.place(s, r, c); done = true } if (!done) break } })
  await p.waitForSelector('#result.show', { timeout: 6000 }).catch(() => {})
  await p.waitForTimeout(1200)
  await p.screenshot({ path: `screenshots/bf_layout_${tag}_result.png` })
  const R = await p.evaluate(() => { const a = document.getElementById('result-home')?.getBoundingClientRect(); return a ? a.bottom <= innerHeight + 1 : false })
  check(`[${tag}] result: buttons visible`, R)
  // sheets: each sheet fits & scrolls
  await p.tap('#result-home'); await p.waitForTimeout(400)
  for (const sh of ['ranking', 'missions', 'records', 'rewards', 'settings']) {
    await p.tap(`#home-nav [data-sheet="${sh}"]`); await p.waitForTimeout(450)
    const S = await p.evaluate(() => { const s = document.getElementById('sheet').getBoundingClientRect(), x = document.getElementById('sheet-close').getBoundingClientRect(); return { top: s.top >= 0, close: x.top >= 0 && x.bottom <= innerHeight } })
    check(`[${tag}] sheet ${sh}: close button visible`, S.top && S.close)
    if (sh === 'settings') await p.screenshot({ path: `screenshots/bf_layout_${tag}_settings.png` })
    await p.tap('#sheet-close'); await p.waitForTimeout(300)
  }
  await ctx.close()
}
await b.close()
check('no JS errors', errors.length === 0, errors.slice(0, 3).join(' | '))
const f = results.filter((x) => !x).length
console.log(`\n${results.length - f}/${results.length} passed`)
