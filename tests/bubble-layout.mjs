// 버블바다 layout check on 5 screen sizes (mobile emulation).
//   node tests/bubble-layout.mjs   (server on BASE)
// For each device: home, map, goal modal (start button reachable), play screens of
// stage 1 / 5장 mission / 7장 flag / 10장 boss (board + HUD + footer inside the screen,
// bubbles ≥ 34px, no overlap of board with HUD/footer), result buttons visible.
import { chromium, devices } from 'playwright'
import { execSync } from 'node:child_process'
const BASE = process.env.BASE || 'http://localhost:3000'
const DEVS = [
  ['iPhone SE 320', { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone SE'].userAgent }],
  ['iPhone SE', devices['iPhone SE']],
  ['iPhone 13', devices['iPhone 13']],
  ['Pixel 7', devices['Pixel 7']],
  ['Galaxy S9+', devices['Galaxy S9+']],
]
const results = []
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`) }
const browser = await chromium.launch()
const sql = (q) => execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "${q}"`, { stdio: 'ignore' })
for (const [name, dev] of DEVS) {
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const tag = name.replace(/\s+/g, '').toLowerCase()
  await page.goto(BASE + '/games/bubble?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__bubble.S.progress)
  const vp = page.viewportSize()
  const box = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, h: r.height, w: r.width } }, sel)
  const inside = (r) => r && r.t >= -1 && r.b <= vp.height + 1 && r.l >= -1 && r.r <= vp.width + 1
  const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  await page.waitForTimeout(300)
  check(`${name}: home buttons + tab bar inside, no h-scroll`, inside(await box('#btn-play')) && inside(await box('#daily-card')) && inside(await box('#tabbar')) && (await noH()))
  const play = await box('#btn-play'), tb = await box('#tabbar')
  check(`${name}: home start button above tab bar`, play.b <= tb.t + 1)
  await page.screenshot({ path: `screenshots/bubble_layout_${tag}_home.png` })
  await page.locator('#tabbar [data-tab="map"]').click()
  await page.waitForTimeout(400)
  check(`${name}: map no h-scroll, current node visible`, (await noH()) && inside(await box('#map .node.now')))
  // unlock everything for this guest
  const uid = await page.evaluate(() => window.__bubble.S.profile.id)
  const now = Date.now()
  const vals = []
  for (let s = 1; s <= 29; s++) vals.push(`(${uid},${s},${await page.evaluate((x) => window.__bubble.bubbleTargets(x).pass, s)},1,1,${now},${now})`)
  sql(`INSERT OR REPLACE INTO bubble_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals.join(',')}`)
  await page.evaluate(() => window.__bubble.S.refresh())
  for (const n of [1, 13, 19, 28]) {
    await page.evaluate((x) => window.__bubble.openStage(x), n)
    await page.waitForSelector('#goal-modal')
    await page.waitForTimeout(250)
    // the start button must be reachable (sticky inside the scrolling modal)
    const go = await box('#btn-go')
    check(`${name}: stage ${n} goal modal start button on screen`, inside(go))
    if (n === 28) await page.screenshot({ path: `screenshots/bubble_layout_${tag}_goal.png` })
    await page.locator('#btn-go').click()
    await page.waitForFunction((x) => { const s = window.__bubble.debugState(); return s && s.stage === x && s.started }, n, { timeout: 15000 })
    await page.waitForTimeout(500)
    const st = await page.evaluate(() => window.__bubble.debugState())
    const hud = await box('#scr-play .hud'), foot = await box('#scr-play .pfoot'), cv = await box('#p-canvas')
    const extra = await box('#p-flag') || await box('#p-mission') || await box('#p-boss')
    const r = st.cell * 0.45
    const ys = st.centers.map((c) => c[1]), xs = st.centers.map((c) => c[0])
    const top = Math.min(...ys) - r, bot = Math.max(...ys) + r, left = Math.min(...xs) - r, right = Math.max(...xs) + r
    check(`${name}: stage ${n} HUD/footer inside`, inside(hud) && inside(foot) && inside(cv))
    check(`${name}: stage ${n} bubbles inside screen, ≥ 34px`, top >= 0 && bot <= vp.height && left >= 0 && right <= vp.width && st.cell * 0.9 >= 34, `bubble ${(st.cell * 0.9).toFixed(0)}px`)
    check(`${name}: stage ${n} board does not overlap HUD/info/footer`, top >= (extra ? extra.b : hud.b) - 2 && bot <= foot.t + 2)
    await page.screenshot({ path: `screenshots/bubble_layout_${tag}_s${n}.png` })
    await page.locator('#btn-pause').click()
    await page.waitForSelector('#pause-modal')
    check(`${name}: stage ${n} pause buttons on screen`, inside(await box('#btn-resume')) && inside(await box('#btn-quit')))
    await page.locator('#btn-quit').click()
    await page.waitForTimeout(250)
  }
  check(`${name}: no JS errors`, errors.length === 0, errors.join(' | '))
  await ctx.close()
}
await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} passed`)
process.exit(ok === results.length ? 0 : 1)
