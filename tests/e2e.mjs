// E2E smoke test with mobile emulation (Playwright, headless Chromium).
//   node tests/e2e.mjs            (server must be running on BASE, default http://localhost:3000)
// Produces screenshots in ./screenshots and exits non-zero on failure.
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
import { build } from 'esbuild'
const engine = await build({entryPoints:['src/engine/game.ts'],bundle:true,platform:'node',format:'esm',write:false})
const {applyMove} = await import('data:text/javascript;base64,'+Buffer.from(engine.outputFiles[0].contents).toString('base64'))

const ORIGIN = process.env.BASE || 'http://localhost:3000'
const BASE = ORIGIN + '/games/block-flow'
mkdirSync('screenshots', { recursive: true })
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok, info })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`)
}

const browser = await chromium.launch()
const errors = []

async function run(deviceName, viewport) {
  const ctx = await browser.newContext({ ...devices[deviceName], ...(viewport ? { viewport } : {}) })
  const page = await ctx.newPage()
  // 크레딧 보상 알림창(큰 보상)은 확인을 눌러야 닫힘 → 실제 사용자처럼 뜨면 확인을 누른다
  await page.addLocatorHandler(page.locator('#rwp-ok'), async (l) => { await l.click() })
  page.on('pageerror', (e) => errors.push(`${deviceName}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${deviceName} console: ${m.text()}`) })
  const tag = deviceName.replace(/\W+/g, '_') + (viewport ? `_${viewport.width}x${viewport.height}` : '')
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `screenshots/${tag}_home.png` })
  const noScrollHome = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)
  check(`[${tag}] home has no scroll`, noScrollHome)
  const profileOk = await page.evaluate(() => !!window.__bt && document.getElementById('profile-name').textContent.length > 0)
  check(`[${tag}] guest profile loaded`, profileOk, await page.textContent('#profile-name'))

  await page.tap('#btn-start')
  await page.waitForTimeout(700)
  const state0 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__bt.game)))
  check(`[${tag}] game started with 3 pieces on empty board`, state0.tray.filter(Boolean).length === 3 && state0.cells.every((c) => c === 0))

  // compute geometry: board = square region; use the view's internals via canvas size
  const geo = await page.evaluate(() => {
    const v = window.__bt.view
    const r = document.getElementById('game-canvas').getBoundingClientRect()
    return { left: r.left, top: r.top, bx: v.bx, by: v.by, cell: v.cell, trayX: v.trayX, slotW: v.slotW, trayY: v.trayY, trayH: v.trayH, trayCell: v.trayCell }
  })
  const fits = await page.evaluate(() => {
    const vh = document.getElementById('screen-game').getBoundingClientRect()
    return vh.bottom <= window.innerHeight + 1 && document.documentElement.scrollHeight <= window.innerHeight + 1
  })
  check(`[${tag}] board + tray fit without scroll`, fits, `cell=${geo.cell}px`)
  check(`[${tag}] board cell large enough (>=34px)`, geo.cell >= 34, `${geo.cell}px`)

  // drag slot 0 piece onto board at target (r,c) using touch-like pointer events
  async function dragPiece(slot, r, c) {
    const start = await page.evaluate((s) => {
      const v = window.__bt.view
      const pos = v.trayPiecePos(s)
      return { x: pos.x + 4, y: pos.y + 4 }
    }, slot)
    const sx = geo.left + start.x
    const sy = geo.top + start.y
    // The piece is rendered with its top-left at (finger.x - w/2, finger.y - lift - h).
    const dims = await page.evaluate(() => ({ lift: window.__bt.view.liftFor('touch', 0) }))
    const w = (await page.evaluate((s) => window.__bt.shapeOf(s), slot))
    const targetX = geo.left + geo.bx + c * geo.cell + (w.w * geo.cell) / 2
    const targetY = geo.top + geo.by + r * geo.cell + w.h * geo.cell + dims.lift
    const cdp = await ctx.newCDPSession(page)
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
    await touch('touchStart', sx, sy)
    const steps = 12
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', sx + ((targetX - sx) * i) / steps, sy + ((targetY - sy) * i) / steps)
      await page.waitForTimeout(16)
    }
    await page.waitForTimeout(140)
    await touch('touchEnd', targetX, targetY)
    await page.waitForTimeout(250)
  }

  // place first piece at top-left (remember its cells: 8 shapes have an empty top-left cell)
  const firstCells = await page.evaluate(() => window.__bt.cellsOf(0))
  await dragPiece(0, 0, 0)
  const state1 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__bt.game)))
  check(`[${tag}] touch drag places piece on board`, state1.moves === 1 && state1.cells.some((v) => v > 0), `moves=${state1.moves} score=${state1.score}`)
  check(`[${tag}] placed at drop location (piece cells at 0,0)`, firstCells.every(([r, c]) => state1.cells[r * 8 + c] > 0), JSON.stringify(firstCells))

  // drop outside board (above the board, in the HUD area) → piece returns, no move
  async function dropOutside(endX, endY) {
    const cdp = await ctx.newCDPSession(page)
    const p0 = await page.evaluate(() => { const v = window.__bt.view; const s = window.__bt.game.tray.findIndex(Boolean); const p = v.trayPiecePos(s); return { x: p.x + 4, y: p.y + 4 } })
    const sx = geo.left + p0.x, sy = geo.top + p0.y
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy, id: 2 }] })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + ((endX - sx) * i) / 8, y: sy + ((endY - sy) * i) / 8, id: 2 }] })
      await page.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(350)
  }
  await dropOutside(geo.left + 20, geo.top + 4)
  const state2 = await page.evaluate(() => window.__bt.game.moves)
  check(`[${tag}] drop outside board returns piece (no move)`, state2 === 1, `moves=${state2}`)
  // drop onto an occupied cell (top-left piece) → returns, no move
  await dropOutside(geo.left + geo.bx + geo.cell * 0.5, geo.top + geo.by + geo.cell * 1.0 + (await page.evaluate(() => window.__bt.view.liftFor('touch', 0))))
  const state3 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__bt.game)))
  // The first shape can leave (0,0) empty. Snap assistance may select any nearby legal
  // placement, including a line clear. Compare the entire state to all legal results.
  const slot = state1.tray.findIndex(Boolean)
  const expected = JSON.stringify(state3)
  let overlapOk = expected === JSON.stringify(state1)
  for (let i = 0; !overlapOk && i < 64; i++) {
    const attempt = structuredClone(state1)
    overlapOk = applyMove(attempt,[slot,i>>3,i%8]).ok && JSON.stringify(attempt) === expected
  }
  check(`[${tag}] no overlapping placement on occupied cell`, overlapOk, `moves=${state3.moves}`)

  // place a couple more pieces via engine-validated drags at first legal spot
  for (let k = 0; k < 2; k++) {
    const mv = await page.evaluate(() => window.__bt.findMove())
    if (!mv) break
    await dragPiece(mv[0], mv[1], mv[2])
  }
  await page.waitForTimeout(400)
  await page.screenshot({ path: `screenshots/${tag}_game.png` })
  const before = await page.evaluate(() => JSON.stringify({ c: window.__bt.game.cells, t: window.__bt.game.tray, s: window.__bt.game.score }))

  // reload → continue should restore identical state
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const contVisible = await page.isVisible('#btn-continue')
  check(`[${tag}] continue button after reload`, contVisible)
  if (contVisible) {
    await page.tap('#btn-continue')
    await page.waitForTimeout(400)
    const after = await page.evaluate(() => JSON.stringify({ c: window.__bt.game.cells, t: window.__bt.game.tray, s: window.__bt.game.score }))
    check(`[${tag}] auto-save restores identical state`, before === after)
  }

  // play to game over quickly with engine moves (direct calls through the view hook path)
  const over = await page.evaluate(async () => {
    let n = 0
    while (!window.__bt.game.over && n < 3000) {
      const mv = window.__bt.findMove()
      if (!mv) break
      window.__bt.place(mv[0], mv[1], mv[2])
      n++
    }
    return { over: window.__bt.game.over, score: window.__bt.game.score, n }
  })
  check(`[${tag}] game reaches game over only when no piece fits`, over.over && (await page.evaluate(() => window.__bt.noneFits())), `score=${over.score}`)
  await page.waitForSelector('#result.show', { timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `screenshots/${tag}_result.png` })
  const serverTxt = await page.textContent('#result-server')
  check(`[${tag}] result screen shows server verification`, /검증 완료|too_fast/.test(serverTxt || ''), (serverTxt || '').trim().slice(0, 60))

  // sheets
  await page.tap('#result-home')
  await page.waitForTimeout(400)
  for (const s of ['ranking', 'missions', 'records', 'rewards', 'settings']) {
    await page.tap(`[data-sheet="${s}"]`)
    await page.waitForTimeout(900)
    const txt = await page.textContent('#sheet-body')
    check(`[${tag}] sheet ${s} renders`, !!txt && !/연결할 수 없습니다/.test(txt))
    if (!viewport) await page.screenshot({ path: `screenshots/${tag}_sheet_${s}.png` })
    await page.tap('#sheet-close')
    await page.waitForTimeout(350)
  }
  await ctx.close()
}

// test helpers are injected via addInitScript to avoid shipping them in the bundle
const helper = `
  window.addEventListener('load', () => {
    const wait = setInterval(() => {
      if (!window.__bt) return
      clearInterval(wait)
      const bt = window.__bt
      bt.findMove = () => {
        const g = bt.game; if (!g) return null
        for (let s = 0; s < 3; s++) { if (!g.tray[s]) continue
          for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (bt.canPlace(s, r, c)) return [s, r, c] }
        return null
      }
      bt.noneFits = () => bt.findMove() === null
    }, 20)
  })`

const origNewContext = browser.newContext.bind(browser)
browser.newContext = async (o) => { const c = await origNewContext(o); await c.addInitScript(helper); return c }

// relax server anti-speed check for scripted play is NOT done here: the bot plays instantly,
// so the server may legitimately reject with too_fast → treated as "verification ran".
await run('iPhone 13')
await run('iPhone SE', { width: 320, height: 568 })
await run('Pixel 7')

console.log('\nJS errors:', errors.length ? errors : 'none')
check('no uncaught JS errors', errors.length === 0)
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
