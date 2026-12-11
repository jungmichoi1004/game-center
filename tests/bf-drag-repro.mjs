// Repeats the "drag first piece to cell 0,0" scenario to reproduce the intermittent E2E failure.
import { chromium, devices } from 'playwright'
const BASE = (process.env.BASE || 'http://localhost:3000') + '/games/block-flow'
const N = Number(process.env.N || 25)
const b = await chromium.launch()
const errors = []
let fails = 0
for (const dev of ['Pixel 7', 'iPhone SE']) {
  const ctx = await b.newContext({ ...devices[dev] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${dev}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${dev} console: ${m.text()}`) })
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const cdp = await ctx.newCDPSession(page)
  for (let k = 0; k < N; k++) {
    // fresh practice game each time (no server)
    await page.evaluate(() => { localStorage.clear() })
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.waitForTimeout(150 + (k % 5) * 120) // vary timing (intro animations)
    if (await page.isVisible('#btn-new')) await page.tap('#btn-new').catch(() => {})
    if (await page.isVisible('#modal-ok')) await page.tap('#modal-ok').catch(() => {})
    if (await page.isVisible('#btn-start')) await page.tap('#btn-start')
    await page.waitForTimeout(80 + (k % 4) * 150)
    const g = await page.evaluate(() => {
      const v = window.__bt.view, r = document.getElementById('game-canvas').getBoundingClientRect()
      const p = v.trayPiecePos(0), sh = window.__bt.shapeOf(0)
      return { left: r.left, top: r.top, bx: v.bx, by: v.by, cell: v.cell, px: p.x, py: p.y, sh, lift: v.liftFor('touch', 0), moves: window.__bt.game.moves, anims: v.anims?.length ?? -1 }
    })
    const cells0 = await page.evaluate(() => window.__bt.cellsOf(0))
    const sx = g.left + g.px + 4, sy = g.top + g.py + 4
    const tx = g.left + g.bx + (g.sh.w * g.cell) / 2, ty = g.top + g.by + g.sh.h * g.cell + g.lift
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
    await touch('touchStart', sx, sy)
    for (let i = 1; i <= 12; i++) { await touch('touchMove', sx + ((tx - sx) * i) / 12, sy + ((ty - sy) * i) / 12); await page.waitForTimeout(16) }
    await page.waitForTimeout(140)
    const mid = await page.evaluate(() => { const d = window.__bt.view.drag; return d ? { slot: d.slot, target: d.target, over: d.overBoard, type: d.type, px: d.px, py: d.py } : null })
    await touch('touchEnd', tx, ty)
    await page.waitForTimeout(250)
    const st = await page.evaluate((cells) => ({ moves: window.__bt.game.moves, ok: cells.every(([r, c]) => window.__bt.game.cells[r * 8 + c] > 0) }), cells0)
    if (!(st.moves === 1 && st.ok)) {
      fails++
      console.log('FAIL', dev, k, JSON.stringify({ g, start: [sx, sy], mid, st }))
    }
  }
  await ctx.close()
}
await b.close()
console.log(`fails ${fails}/${N * 2}`, errors.length ? 'ERRORS: ' + errors.slice(0, 5).join(' | ') : 'no JS errors')
