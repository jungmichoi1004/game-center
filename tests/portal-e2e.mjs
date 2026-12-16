// OneBrain Center portal E2E (mobile emulation).
//   node tests/portal-e2e.mjs   (server must be running on BASE, default http://localhost:3000)
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE || 'http://localhost:3000'
mkdirSync('screenshots', { recursive: true })
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`)
}
const browser = await chromium.launch()
const errors = []

async function run(deviceName, viewport) {
  const tag = deviceName.replace(/\W+/g, '_') + (viewport ? `_${viewport.width}x${viewport.height}` : '')
  const ctx = await browser.newContext({ ...devices[deviceName], ...(viewport ? { viewport } : {}) })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`) })

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.locator('#tab-home h1').waitFor()
  await page.waitForTimeout(400)
  await page.screenshot({ path: `screenshots/portal_${tag}_home.png` })
  check(`[${tag}] portal renders title`, (await page.textContent('#tab-home h1')).includes('두뇌 훈련') && (await page.textContent('.brand-name b')) === '트레이닝센터')
  const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  check(`[${tag}] no horizontal page scroll`, noHScroll)
  const tiles = await page.locator('#all-games .tile').count()
  check(`[${tag}] all games listed from registry`, tiles === 8, `${tiles} tiles`)
  const gradientsOk = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('linearGradient')].map((g) => g.id)
    return ids.length > 0 && new Set(ids).size === ids.length
  })
  check(`[${tag}] SVG gradient ids unique`, gradientsOk)

  // tab bar must not cover content: last element reachable above the bar
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(200)
  const notCovered = await page.evaluate(() => {
    const note = document.querySelector('#tab-home .note').getBoundingClientRect()
    const bar = document.getElementById('tabbar').getBoundingClientRect()
    return note.bottom <= bar.top + 1
  })
  check(`[${tag}] last content above tab bar`, notCovered)
  await page.evaluate(() => window.scrollTo(0, 0))

  // detail sheet (live game)
  await page.tap('#all-games .tile[data-game="blockflow"]')
  await page.waitForTimeout(400)
  const sheetOpen = await page.isVisible('#game-sheet.show')
  const sheetTxt = await page.textContent('#sheet-body')
  check(`[${tag}] detail sheet opens with how-to`, sheetOpen && sheetTxt.includes('하는 방법'))
  await page.screenshot({ path: `screenshots/portal_${tag}_sheet.png` })
  await page.tap('#sheet-close')
  await page.waitForTimeout(350)
  check(`[${tag}] detail sheet closes`, !(await page.isVisible('#game-sheet')))

  // detail sheet (coming soon) + notify
  await page.tap('#all-games .tile[data-game="merge"]')
  await page.waitForTimeout(400)
  const soonTxt = await page.textContent('#sheet-body')
  check(`[${tag}] coming-soon sheet has no play link`, soonTxt.includes('준비 중') && (await page.locator('#sheet-body a.btn-primary').count()) === 0)
  await page.tap('#notify-btn')
  await page.waitForTimeout(200)
  check(`[${tag}] notify saves interest`, await page.evaluate(() => JSON.parse(localStorage.getItem('bt:notify') || '[]').includes('merge')))
  await page.tap('#sheet-backdrop', { position: { x: 20, y: 20 } })
  await page.waitForTimeout(350)

  // ability shortcut → games tab filtered
  await page.tap('[data-ability="memory"]')
  await page.waitForTimeout(300)
  const visibleRows = await page.locator('#game-list .row:visible').count()
  const gamesActive = await page.isVisible('#tab-games')
  check(`[${tag}] ability shortcut filters games tab`, gamesActive && visibleRows === 3, `${visibleRows} rows`)
  await page.tap('[data-filter="all"]')
  await page.fill('#game-search', '블록')
  await page.waitForTimeout(150)
  const searchRows = await page.locator('#game-list .row:visible').count()
  check(`[${tag}] search finds BLOCK FLOW`, searchRows === 1)
  await page.fill('#game-search', 'zzzz')
  await page.waitForTimeout(150)
  check(`[${tag}] search empty state`, await page.isVisible('#game-empty'))
  await page.fill('#game-search', '')
  await page.screenshot({ path: `screenshots/portal_${tag}_games.png` })

  // ranking + me tabs (live API)
  await page.tap('[data-tab="ranking"]')
  await page.waitForTimeout(1200)
  const rk = await page.textContent('#rank-body')
  check(`[${tag}] ranking tab loads`, /참여|기록이 없습니다/.test(rk), rk.trim().slice(0, 40))
  await page.screenshot({ path: `screenshots/portal_${tag}_ranking.png` })
  await page.tap('[data-tab="me"]')
  await page.waitForTimeout(1200)
  const me = await page.textContent('#me-body')
  check(`[${tag}] me tab shows level`, /Lv\.\d/.test(me))
  await page.screenshot({ path: `screenshots/portal_${tag}_me.png` })

  // shared account between portal and game (same guest token)
  const portalUser = await page.evaluate(() => window.__portal.profile?.id)
  await page.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const gameUser = await page.evaluate(() => JSON.parse(localStorage.getItem('bt:profileCache') || 'null')?.id)
  check(`[${tag}] portal and game share the guest account`, !!portalUser && portalUser === gameUser, `${portalUser} / ${gameUser}`)
  check(`[${tag}] game has back link to portal`, (await page.getAttribute('#btn-portal', 'href')) === '/')

  // start a game, place one block via engine helper, go back → continue card
  await page.tap('#btn-start')
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const bt = window.__bt
    for (let s = 0; s < 3; s++) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (bt.canPlace(s, r, c)) { bt.place(s, r, c); return }
  })
  await page.waitForTimeout(300)
  const score = await page.evaluate(() => window.__bt.game.score)
  await page.tap('#btn-home')
  await page.waitForSelector('#btn-quit')
  await page.tap('#btn-quit')
  await page.waitForTimeout(300)
  await page.tap('#btn-portal')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
  const cont = await page.isVisible('#continue-card')
  check(`[${tag}] portal shows continue card for saved game`, cont && (await page.textContent('#continue-card')).includes(score.toLocaleString('ko-KR')))
  await page.screenshot({ path: `screenshots/portal_${tag}_continue.png` })

  // continue link resumes the exact game
  await page.tap('#continue-card a')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
  const resumed = await page.evaluate(() => document.getElementById('screen-game').classList.contains('is-active') && window.__bt.game?.score)
  check(`[${tag}] ?resume=1 opens the saved game directly`, resumed === score, `score ${resumed}`)

  // deep link to a game sheet
  await page.goto(BASE + '/games/block-flow#missions', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  check(`[${tag}] #missions deep link opens missions sheet`, (await page.textContent('#sheet-title')) === '데일리 미션' && (await page.isVisible('#sheet')))

  // hash tabs on portal
  await page.goto(BASE + '/#ranking', { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  check(`[${tag}] /#ranking opens ranking tab`, await page.isVisible('#tab-ranking'))
  await ctx.close()
}

await run('iPhone 13')
await run('iPhone SE', { width: 320, height: 568 })
await run('Pixel 7')

console.log('\nJS errors:', errors.length ? errors : 'none')
check('no uncaught JS errors', errors.length === 0)
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
