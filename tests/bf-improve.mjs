// BLOCK FLOW improvements: finger demo, no-fit marking, big text, practice undo, result comparison.
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
mkdirSync('screenshots', { recursive: true })
const BASE = (process.env.BASE || 'http://localhost:3000') + '/games/block-flow'
const b = await chromium.launch()
const errors = []
let pass = 0, total = 0
const check = (ok, name, info = '') => { total++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`) }
const BOT = `(() => { const bt = window.__bt; let n = 0
  const find = () => { const g = bt.game; for (let s = 0; s < 3; s++) { if (!g.tray[s]) continue; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (bt.canPlace(s, r, c)) return [s, r, c] } return null }
  while (!bt.game.over && n < 3000) { const m = find(); if (!m) break; bt.place(m[0], m[1], m[2]); n++ }
  return bt.game.score })()`

async function newPage(vp, dev = 'iPhone SE') {
  const ctx = await b.newContext({ ...devices[dev], ...(vp ? { viewport: vp } : {}) })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push('console: ' + m.text()) })
  await p.goto(BASE, { waitUntil: 'networkidle' })
  await p.evaluate(() => localStorage.clear())
  await p.goto(BASE, { waitUntil: 'networkidle' })
  await p.waitForTimeout(300)
  return { ctx, p }
}
async function startPractice(p) {
  await p.tap('.mode-tab[data-mode="practice"]')
  if (await p.isVisible('#btn-new')) { await p.tap('#btn-new'); await p.waitForTimeout(250); if (await p.isVisible('#modal-ok')) await p.tap('#modal-ok') }
  else await p.tap('#btn-start')
  await p.waitForTimeout(600)
}
async function realDrag(p, ctx, slot) {
  const cdp = await ctx.newCDPSession(p)
  const g = await p.evaluate((slot) => { const v = window.__bt.view, r = document.getElementById('game-canvas').getBoundingClientRect(), pp = v.trayPiecePos(slot), sh = window.__bt.shapeOf(slot)
    // find a free target
    let t = null; for (let rr = 0; rr < 8 && !t; rr++) for (let cc = 0; cc < 8 && !t; cc++) if (window.__bt.canPlace(slot, rr, cc)) t = [rr, cc]
    return { left: r.left, top: r.top, bx: v.bx, by: v.by, cell: v.cell, px: pp.x, py: pp.y, sh, lift: v.liftFor('touch', 0), t } }, slot)
  const cells = await p.evaluate((s) => window.__bt.cellsOf(s), slot)
  const [r0, c0] = cells[0]
  const sx = g.left + g.px + c0 * 4 + 6, sy = g.top + g.py + r0 * 4 + 6
  const tx = g.left + g.bx + (g.t[1] + g.sh.w / 2) * g.cell, ty = g.top + g.by + (g.t[0] + g.sh.h) * g.cell + g.lift
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  await touch('touchStart', sx, sy)
  for (let i = 1; i <= 12; i++) { await touch('touchMove', sx + ((tx - sx) * i) / 12, sy + ((ty - sy) * i) / 12); await p.waitForTimeout(16) }
  await p.waitForTimeout(80); await touch('touchEnd', tx, ty); await p.waitForTimeout(350)
}

/* ---------- ① finger demo ---------- */
{
  const { ctx, p } = await newPage({ width: 320, height: 568 })
  await p.tap('#btn-start'); await p.waitForTimeout(1500)
  check(await p.evaluate(() => window.__bt.demo), '① first game: finger demo running')
  await p.screenshot({ path: 'screenshots/bf_demo_320.png' })
  await p.waitForTimeout(800); await p.screenshot({ path: 'screenshots/bf_demo_320_b.png' })
  check(!(await p.evaluate(() => JSON.parse(localStorage.getItem('bt:tutorial') || '{}').done)), '① tutorial not marked done before first block')
  await realDrag(p, ctx, 0)
  check(await p.evaluate(() => window.__bt.game.moves) === 1, '① first block placed by real touch drag during demo')
  check(!(await p.evaluate(() => window.__bt.demo)), '① demo stops after first block')
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('bt:tutorial') || '{}').done === true), '① tutorial marked done')
  await p.waitForTimeout(500)
  check(/잘하셨어요/.test(await p.textContent('#toast')), '① praise + line rule hint shown')
  // second game: no demo
  await p.tap('#btn-home'); await p.waitForSelector('#btn-quit'); await p.tap('#btn-quit'); await p.waitForTimeout(300)
  await p.tap('#btn-new'); await p.waitForTimeout(250); if (await p.isVisible('#modal-ok')) await p.tap('#modal-ok')
  await p.waitForTimeout(900)
  check(!(await p.evaluate(() => window.__bt.demo)), '① second game: no demo')
  // replay tutorial from settings
  await p.tap('#btn-home'); await p.waitForSelector('#btn-quit'); await p.tap('#btn-quit'); await p.waitForTimeout(300)
  await p.tap('[data-sheet="settings"]'); await p.waitForTimeout(400)
  await p.tap('#tutorial-reset'); await p.waitForTimeout(200)
  await p.tap('#sheet-close'); await p.waitForTimeout(400)
  await p.tap('#btn-continue').catch(() => {}); await p.waitForTimeout(300)
  await p.tap('#btn-home'); await p.waitForSelector('#btn-quit'); await p.tap('#btn-quit'); await p.waitForTimeout(300)
  await p.tap('#btn-new'); await p.waitForTimeout(250); if (await p.isVisible('#modal-ok')) await p.tap('#modal-ok')
  await p.waitForTimeout(900)
  check(await p.evaluate(() => window.__bt.demo), '① "플레이 방법 다시 보기" brings the demo back')
  await ctx.close()
}

/* ---------- ② no-fit marking + ④ undo ---------- */
{
  const { ctx, p } = await newPage({ width: 320, height: 568 })
  await p.evaluate(() => localStorage.setItem('bt:tutorial', '{"done":true}'))
  await startPractice(p)
  check(await p.isVisible('#btn-undo'), '④ practice: undo button visible')
  check(await p.evaluate(() => document.getElementById('btn-undo').disabled), '④ undo disabled before any move')
  // craft: two singles + one 3x3; board full except isolated holes ((r+c)%4==0)
  const setup = await p.evaluate(() => {
    const bt = window.__bt
    let one = -1, big = -1
    for (let i = 0; i < bt.shapeCount; i++) { const n = bt.shapeSize(i); if (n === 1 && one < 0) one = i; if (n === 9 && big < 0) big = i }
    const g = bt.game
    g.tray = [{ shape: one, color: 0 }, { shape: one, color: 1 }, { shape: big, color: 2 }]
    g.cells = g.cells.map((_, i) => ((i >> 3) + (i & 7)) % 4 === 0 ? 0 : 1 + (i % 6))
    bt.view.setState(g)
    return { one, big, fits: [bt.fits(0), bt.fits(1), bt.fits(2)] }
  })
  check(setup.one >= 0 && setup.big >= 0 && setup.fits.join() === 'true,true,false', '② crafted board: 3×3 block has no place', JSON.stringify(setup))
  const before = await p.evaluate(() => JSON.stringify(window.__bt.game.cells))
  await p.evaluate(() => window.__bt.place(0, 0, 0))
  await p.waitForTimeout(500)
  await p.screenshot({ path: 'screenshots/bf_nofit_320.png' })
  check(/흐린 블록/.test(await p.textContent('#toast')), '② one-time hint explains the dimmed block')
  // the dimmed block is verified visually in screenshots/bf_nofit_320.png (canvas drawing)
  check(!(await p.evaluate(() => document.getElementById('btn-undo').disabled)), '④ undo enabled after a move')
  await p.tap('#btn-undo'); await p.waitForTimeout(300)
  const after = await p.evaluate(() => JSON.stringify(window.__bt.game.cells))
  check(after === before, '④ undo restores the board exactly')
  check(await p.evaluate(() => window.__bt.game.moves) === 0, '④ undo restores move count')
  check(await p.evaluate(() => document.getElementById('btn-undo').disabled && window.__bt.undo.used), '④ only once per game (button disabled, used)')
  await p.evaluate(() => window.__bt.place(0, 0, 0)); await p.waitForTimeout(200)
  check(await p.evaluate(() => document.getElementById('btn-undo').disabled), '④ still disabled after the next move')
  // HUD layout with undo at 320 (combo forced visible to test the worst case)
  const hud = await p.evaluate(() => { const cb = document.getElementById('hud-combo'); cb.classList.add('show'); document.getElementById('hud-combo-n').textContent = 'COMBO 12'
    const rs = [...document.querySelectorAll('#hud > *')].filter((e) => !e.hidden && getComputedStyle(e).display !== 'none').map((e) => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, l: r.left, r: r.right, t: r.top, b: r.bottom } })
    // the HUD has two rows: items overlap only if their boxes meet on both axes
    let overlap = false; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].l < rs[j].r - 1 && rs[j].l < rs[i].r - 1 && rs[i].t < rs[j].b - 1 && rs[j].t < rs[i].b - 1) overlap = true
    return { overlap, maxR: Math.max(...rs.map((x) => x.r)), w: document.getElementById('hud').getBoundingClientRect().right } })
  check(!hud.overlap && hud.maxR <= hud.w + 1, '④ 320px: HUD items do not overlap with undo button', JSON.stringify(hud))
  // ranked modes have no undo
  await p.tap('#btn-home'); await p.waitForSelector('#btn-quit'); await p.tap('#btn-quit'); await p.waitForTimeout(300)
  await p.tap('.mode-tab[data-mode="flow"]'); await p.tap('#btn-start'); await p.waitForTimeout(800)
  check(!(await p.isVisible('#btn-undo')), '④ FLOW (ranked) mode: no undo button')
  await ctx.close()
}

/* ---------- ⑤ compare + ④ undo from result ---------- */
{
  const { ctx, p } = await newPage(null, 'Pixel 7')
  await p.evaluate(() => localStorage.setItem('bt:tutorial', '{"done":true}'))
  await startPractice(p)
  const s1 = await p.evaluate(BOT)
  await p.waitForSelector('#result.show', { timeout: 5000 }); await p.waitForTimeout(900)
  check(/첫 기록/.test(await p.textContent('#result')), '⑤ first game: "첫 기록입니다"', `score=${s1}`)
  check(await p.isVisible('#result-undo'), '④ practice game over: "마지막 블록 되돌리기" on result')
  await p.screenshot({ path: 'screenshots/bf_result_first.png' })
  const m1 = await p.evaluate(() => window.__bt.game.moves)
  await p.tap('#result-undo'); await p.waitForTimeout(600)
  check(!(await p.evaluate(() => window.__bt.game.over)) && (await p.evaluate(() => window.__bt.game.moves)) === m1 - 1, '④ undo from result resumes the game one move back')
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('bt:localStats:' + JSON.parse(localStorage.getItem('bt:profileCache')).id)).games) === 0, '④ undone game removed from local stats')
  const s1b = await p.evaluate(BOT)
  await p.waitForSelector('#result.show', { timeout: 5000 }); await p.waitForTimeout(900)
  check(/첫 기록/.test(await p.textContent('#result')) && !(await p.isVisible('#result-undo')), '⑤ still "첫 기록" after undo; no 2nd undo offered', `score=${s1b}`)
  await p.tap('#result-retry'); await p.waitForTimeout(700)
  const s2 = await p.evaluate(BOT)
  await p.waitForSelector('#result.show', { timeout: 5000 }); await p.waitForTimeout(900)
  const txt = await p.textContent('#result')
  const d = s2 - s1b
  const ok = d > 0 ? txt.includes(`+${d.toLocaleString('ko-KR')}점`) : d < 0 ? txt.includes(`${(-d).toLocaleString('ko-KR')}점`) && txt.includes('낮아요') : txt.includes('같은 점수')
  check(ok, '⑤ second game shows difference vs last game', `last=${s1b} now=${s2}`)
  if (s2 < Math.max(s1, s1b)) check(txt.includes('최고 기록까지'), '⑤ shows points left to best')
  await p.screenshot({ path: 'screenshots/bf_result_compare.png' })
  await ctx.close()
}

/* ---------- ③ big text ---------- */
for (const vp of [{ width: 320, height: 568 }, null]) {
  const tag = vp ? '320' : 'SE375'
  const { ctx, p } = await newPage(vp)
  await p.tap('[data-sheet="settings"]'); await p.waitForTimeout(400)
  const fs0 = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.set-row')).fontSize))
  await p.locator('[data-set="bigText"]').evaluate((el) => el.click()); await p.waitForTimeout(300)
  const fs1 = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.set-row')).fontSize))
  check(await p.evaluate(() => document.documentElement.classList.contains('big-text')) && fs1 > fs0, `③ [${tag}] 큰 글씨 on: settings text ${fs0}→${fs1}px`)
  await p.screenshot({ path: `screenshots/bf_bigtext_settings_${tag}.png` })
  await p.tap('#sheet-close'); await p.waitForTimeout(400)
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400)
  check(await p.evaluate(() => document.documentElement.classList.contains('big-text')), `③ [${tag}] setting persists after reload`)
  const H = await p.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
    const out = [...document.querySelectorAll('#screen-home button, #screen-home a')].filter(vis).filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.left < -1 }).map((e) => e.id || e.textContent.trim().slice(0, 8))
    const navClip = [...document.querySelectorAll('#home-nav button span')].some((s) => s.scrollWidth > s.parentElement.clientWidth + 1)
    return { out, navClip, scroll: document.documentElement.scrollHeight > innerHeight + 1, nav: parseFloat(getComputedStyle(document.querySelector('#home-nav button')).fontSize) }
  })
  check(H.out.length === 0 && !H.navClip && !H.scroll, `③ [${tag}] big text home: nothing off-screen/clipped, no scroll`, JSON.stringify(H))
  await p.screenshot({ path: `screenshots/bf_bigtext_home_${tag}.png` })
  await ctx.close()
}

check(errors.length === 0, 'no JS errors', errors.slice(0, 3).join(' | '))
console.log(`\n${pass}/${total} passed`)
await b.close()
process.exit(pass === total ? 0 : 1)
