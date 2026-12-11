// Captures a mid-drag frame (ghost preview + completing-line highlight) and a line-clear frame.
import { chromium, devices } from 'playwright'
const b = await chromium.launch()
const ctx = await b.newContext(devices['iPhone 13'])
const p = await ctx.newPage()
await p.goto('http://localhost:3000/games/block-flow', { waitUntil: 'networkidle' })
await p.evaluate(() => indexedDB.deleteDatabase('brain-touch-block-flow'))
await p.reload({ waitUntil: 'networkidle' })
await p.tap('#btn-start'); await p.waitForTimeout(600)
// build a near-complete row 7 with a controlled tray (client-side only, for the visual check)
await p.evaluate(() => {
  const g = window.__bt.game
  for (let c = 0; c < 6; c++) g.cells[56 + c] = 1 + (c % 7)
  for (let r = 0; r < 6; r++) g.cells[r * 8 + 7] = 3
  g.tray = [{ shape: 1, color: 4 }, { shape: 9, color: 0 }, { shape: 14, color: 5 }] // I2h, O2, L3b
  window.__bt.view.setState(g)
})
await p.waitForTimeout(300)
const geo = await p.evaluate(() => { const v = window.__bt.view; const r = document.getElementById('game-canvas').getBoundingClientRect(); return { l: r.left, t: r.top, bx: v.bx, by: v.by, cell: v.cell, lift: v.liftFor('touch', 0), s0: v.trayPiecePos(0) } })
const cdp = await ctx.newCDPSession(p)
const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
const sx = geo.l + geo.s0.x + 4, sy = geo.t + geo.s0.y + 4
// I2h target row 7, col 6 → completes row 7 (and col 7 when col6..7)
const tx = geo.l + geo.bx + 6 * geo.cell + geo.cell, ty = geo.t + geo.by + 7 * geo.cell + geo.cell + geo.lift
await T('touchStart', sx, sy)
for (let i = 1; i <= 14; i++) { await T('touchMove', sx + (tx - sx) * i / 14, sy + (ty - sy) * i / 14); await p.waitForTimeout(16) }
await p.waitForTimeout(250)
await p.screenshot({ path: 'screenshots/drag_preview.png' })
await T('touchEnd', tx, ty)
await p.waitForTimeout(170)
await p.screenshot({ path: 'screenshots/line_clear.png' })
console.log(await p.evaluate(() => ({ score: window.__bt.game.score, combo: window.__bt.game.combo, lines: window.__bt.game.stats.linesCleared })))
await b.close()
