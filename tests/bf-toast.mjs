// Tutorial toast: shown on first game, hidden after first placement, never on result screen.
import { chromium, devices } from 'playwright'
const BASE = (process.env.BASE || 'http://localhost:3000') + '/games/block-flow'
const b = await chromium.launch()
const ctx = await b.newContext({ ...devices['iPhone SE'] })
const page = await ctx.newPage()
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
let pass = 0, total = 0
const check = (ok, name) => { total++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`) }
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.clear()); await page.goto(BASE, { waitUntil: 'networkidle' })
await page.tap('#btn-start'); await page.waitForTimeout(900)
const shown = await page.evaluate(() => document.getElementById('toast').classList.contains('show') && document.getElementById('toast').textContent)
check(!!shown && shown.includes('끌어서'), 'tutorial toast shown on first game')
const cdp = await ctx.newCDPSession(page)
const g = await page.evaluate(() => { const v = window.__bt.view, r = document.getElementById('game-canvas').getBoundingClientRect(), p = v.trayPiecePos(0), sh = window.__bt.shapeOf(0); return { left: r.left, top: r.top, bx: v.bx, by: v.by, cell: v.cell, px: p.x, py: p.y, sh, lift: v.liftFor('touch', 0) } })
const sx = g.left + g.px + 4, sy = g.top + g.py + 4, tx = g.left + g.bx + (g.sh.w * g.cell) / 2, ty = g.top + g.by + g.sh.h * g.cell + g.lift
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
await touch('touchStart', sx, sy); for (let i = 1; i <= 12; i++) { await touch('touchMove', sx + ((tx - sx) * i) / 12, sy + ((ty - sy) * i) / 12); await page.waitForTimeout(16) }
await touch('touchEnd', tx, ty); await page.waitForTimeout(400)
const moves = await page.evaluate(() => window.__bt.game.moves)
check(moves === 1, 'first block placed')
check(!(await page.evaluate(() => document.getElementById('toast').classList.contains('show'))), 'tutorial toast hidden right after first placement')
// second game: no tutorial
await page.goto(BASE, { waitUntil: 'networkidle' })
if (await page.isVisible('#btn-new')) { await page.tap('#btn-new'); if (await page.isVisible('#modal-ok')) await page.tap('#modal-ok') } else await page.tap('#btn-start')
await page.waitForTimeout(1000)
check(!(await page.evaluate(() => document.getElementById('toast').textContent.includes('끌어서') && document.getElementById('toast').classList.contains('show'))), 'tutorial not repeated on 2nd game')
check(errors.length === 0, 'no JS errors ' + errors.join('|'))
console.log(`\n${pass}/${total} passed`); await b.close(); process.exit(pass === total ? 0 : 1)
