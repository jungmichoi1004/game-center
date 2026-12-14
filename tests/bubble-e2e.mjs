// BRAIN TOUCH : 버블바다 E2E (mobile emulation, real touch drags in a real browser).
//   node tests/bubble-e2e.mjs   (server on BASE, default http://localhost:3000; DEV="Pixel 7" etc.)
// Flow: portal tile → home → map (only 1-1 open) → goal modal → first-game finger demo →
// stage 1 played badly (2 stays locked) → played well (2 unlocks) → pause/resume →
// DB-unlock: 3장 bomb + shuffle item · 7장 fish flag · 9장 clams · 10장 octopus boss →
// shop → records → ranking.
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE = process.env.BASE || 'http://localhost:3000'
const DEV = process.env.DEV || 'iPhone 13'
const TAG = DEV.replace(/\s+/g, '').toLowerCase()
mkdirSync('screenshots', { recursive: true })
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await chromium.launch()
const ctx = await browser.newContext({ ...devices[DEV] })
const page = await ctx.newPage()
// 크레딧 보상 알림창(큰 보상)은 확인을 눌러야 닫힘 → 실제 사용자처럼 뜨면 확인을 누른다
let rewardConfirms = 0
await page.addLocatorHandler(page.locator('#rwp-ok'), async (l) => { rewardConfirms++; await l.click() })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|404/.test(m.text())) errors.push(m.text()) })
const shot = (n) => page.screenshot({ path: `screenshots/bubble_${TAG}_${n}.png` })
const dbg = () => page.evaluate(() => window.__bubble.debugState())
const cdp = await ctx.newCDPSession(page)
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
const vp = page.viewportSize()

async function dragCells(centers, cells) {
  const pts = cells.map((i) => centers[i])
  await touch('touchStart', pts[0][0], pts[0][1])
  await sleep(30)
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]
    const [bx, by] = pts[k]
    for (let s = 1; s <= 3; s++) {
      await touch('touchMove', ax + ((bx - ax) * s) / 3, ay + ((by - ay) * s) / 3)
      await sleep(16)
    }
  }
  await sleep(40)
  await touch('touchEnd', pts[pts.length - 1][0], pts[pts.length - 1][1])
}
async function tapCell(centers, i) {
  const [x, y] = centers[i]
  await touch('touchStart', x, y)
  await sleep(60)
  await touch('touchEnd', x, y)
}
async function waitIdle() {
  await page.waitForFunction(() => { const s = window.__bubble.debugState(); return !s || s.ended || (s.started && !s.busy) }, null, { timeout: 15000 })
}
/** one move: good = bomb if any else longest chain, bad = a 3-chain */
async function oneMove(mode) {
  await waitIdle()
  const st = await dbg()
  if (!st || st.ended || st.finished) return false
  const before = st.moves
  if (mode === 'good' && st.bomb >= 0) await tapCell(st.centers, st.bomb)
  else await dragCells(st.centers, mode === 'good' ? st.best : st.anyChain)
  await page.waitForFunction((b) => { const s = window.__bubble.debugState(); return !s || s.ended || s.moves > b }, before, { timeout: 8000 })
  return true
}
async function playToEnd(mode) {
  for (let k = 0; k < 80; k++) if (!(await oneMove(mode))) break
  await page.waitForSelector('#scr-result.on #res-score', { timeout: 30000 })
  await sleep(500)
}
async function startStage(n, setup) {
  await page.evaluate((x) => window.__bubble.openStage(x), n)
  await page.waitForSelector('#goal-modal')
  if (setup) await setup()
  await page.locator('#btn-go').click()
  await page.waitForFunction((x) => { const s = window.__bubble.debugState(); return s && s.stage === x && s.started }, n, { timeout: 15000 })
}
async function quitGame() {
  await page.locator('#btn-pause').click()
  await page.waitForSelector('#pause-modal')
  await page.locator('#btn-quit').click()
  await sleep(300)
}
const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const inView = (sel) => page.evaluate((s) => {
  const e = document.querySelector(s)
  if (!e) return false
  const r = e.getBoundingClientRect()
  return r.width > 0 && r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1
}, sel)
const sql = (q) => execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "${q}"`, { stdio: 'ignore' })

// ---------------------------------------------------------------- portal
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
const tile = page.locator('.tile[data-game="bubble"]').first()
check('portal: 버블바다 tile is live', (await tile.count()) > 0 && /live/.test((await tile.getAttribute('class')) || ''))
await tile.click()
await sleep(500)
const playLink = page.locator('a[href="/games/bubble"]').first()
check('portal: detail sheet links to /games/bubble', (await playLink.count()) > 0)

// ---------------------------------------------------------------- home
await page.goto(BASE + '/games/bubble?e2e=1', { waitUntil: 'networkidle' })
await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__bubble.S.progress)
await sleep(400)
await shot('01_home')
check('home: title + 까꿍이 + start button', (await page.locator('.logo h1').innerText()).includes('버블') && (await page.locator('.hero .puffer').count()) > 0 && (await inView('#btn-play')))
check('home: no horizontal scroll', await noHScroll())
check('home: tab bar visible', await inView('#tabbar'))
const uid = await page.evaluate(() => window.__bubble.S.profile.id)
check('home: signed in (guest)', Number.isInteger(uid))

// ---------------------------------------------------------------- map
await page.locator('#tabbar [data-tab="map"]').click()
await sleep(600)
await shot('02_map')
const nodes = await page.$$eval('#map .node', (els) => els.map((e) => e.className))
check('map: 30 stage shells', nodes.length === 30)
check('map: only 1-1 open for a new player', /now|open/.test(nodes[0]) && nodes.slice(1).every((c) => /lock/.test(c)))
check('map: 10 chapter banners', (await page.locator('#map .chlab').count()) === 10)
await page.locator('#map .node.lock').nth(0).click()
await page.waitForSelector('#locked-modal')
check('map: locked stage shows unlock requirement', (await page.locator('#locked-modal .lockcard').innerText()).includes('열려요'))
await page.locator('#locked-modal [data-close]').click()

// ---------------------------------------------------------------- goal modal + first-game demo
await page.locator('#map .node.now').click()
await page.waitForSelector('#goal-modal')
await shot('03_goal')
const goalTxt = await page.locator('#goal-modal').innerText()
check('goal modal: pass/★★/★★★ targets + 15 moves + help items', /통과/.test(goalTxt) && /남은 횟수 15번/.test(goalTxt) && (await page.locator('#goal-modal .bst').count()) === 3)
check('goal modal: 출발 button reachable', await page.locator('#btn-go').isVisible())
await page.locator('#btn-go').click()
await page.waitForFunction(() => { const s = window.__bubble.debugState(); return s && s.started })
await sleep(700)
await shot('04_demo')
let st = await dbg()
check('play: ranked session, 6×7 board on stage 1', st.mode === 'ranked' && st.centers.length === 42)
check('play: bubble size ≥ 34px', st.cell * 0.9 >= 34, `cell ${st.cell.toFixed(1)}px`)
check('play: first-game demo + 까꿍이 speech', (await page.locator('#p-speech').innerText()).includes('이어 보세요'))
const boardBox = await page.locator('#p-canvas').boundingBox()
check('play: board inside the screen', boardBox.y >= 0 && boardBox.y + boardBox.height <= vp.height + 1 && boardBox.x >= -1 && boardBox.x + boardBox.width <= vp.width + 1)
check('play: all bubbles inside the viewport', st.centers.every(([x, y]) => x > 0 && x < vp.width && y > 0 && y < vp.height))
const painted = await page.evaluate(() => {
  const s = window.__bubble.debugState()
  const cv = document.getElementById('p-canvas')
  const r = cv.getBoundingClientRect()
  const g = cv.getContext('2d')
  const dpr = cv.width / r.width
  try {
    return s.centers.slice(0, 10).every(([x, y]) => g.getImageData(Math.round((x - r.left) * dpr), Math.round((y - r.top) * dpr), 1, 1).data[3] > 200)
  } catch { return 'tainted' }
})
check('play: bubbles are painted on the canvas', painted === true, String(painted))

// short drag (2 bubbles) does nothing
st = await dbg()
const two = st.anyChain.slice(0, 2)
await dragCells(st.centers, two)
await sleep(400)
check('play: 2-bubble drag is not a move', (await dbg()).moves === 0 && (await page.locator('#p-speech').innerText()).includes('3개 이상'))

// ---------------------------------------------------------------- stage 1 bad → stays locked
// (this first game also turns the demo off after the first real move)
await oneMove('bad')
check('play: demo ends after the first real move', (await page.evaluate(() => JSON.parse(localStorage.getItem('bt:bubbleSettings')).seenDemo)) === true)
st = await dbg()
check('play: score + moves left update', st.score > 0 && st.movesLeft === 14 && (await page.locator('#p-left b').innerText()) === '14')
await playToEnd('bad')
await shot('05_result_fail')
let resTxt = await page.locator('#scr-result').innerText()
check('bad game: result says not passed', /조금만 더/.test(resTxt) && /목표까지/.test(resTxt))
let prog = await page.evaluate(() => window.__bubble.S.progress)
check('bad game: stage 2 still locked (server)', prog.stages[1].unlocked === false && prog.stages[0].plays === 1)
check('result: buttons visible', (await inView('#btn-again')) && (await inView('#btn-map')))

// ---------------------------------------------------------------- stage 1 good → unlocks 2
await page.locator('#btn-again').click()
await page.waitForSelector('#goal-modal')
await page.locator('#btn-go').click()
await page.waitForFunction(() => { const s = window.__bubble.debugState(); return s && s.started }, null, { timeout: 15000 })
// pause / resume
await oneMove('good')
await page.locator('#btn-pause').click()
await page.waitForSelector('#pause-modal')
check('pause: modal with resume/quit', (await page.locator('#btn-resume').isVisible()) && (await page.locator('#btn-quit').isVisible()))
await page.locator('#btn-resume').click()
await sleep(300)
check('pause: resumes', (await dbg()).paused === false)
await shot('06_chain')
await playToEnd('good')
await sleep(1200)
await shot('07_result_pass')
resTxt = await page.locator('#scr-result').innerText()
const serverStars = await page.locator('#res-stars svg').count()
check('good game: 단계 통과 + pearls + unlock message', /단계 통과/.test(resTxt) && /얻은 진주/.test(resTxt) && /1-2 단계가 열렸어요/.test(resTxt), resTxt.replace(/\s+/g, ' ').slice(0, 120))
check('good game: today ranking shows nickname', /위/.test(await page.locator('.rankrow').innerText()))
check('good game: next-stage button', await inView('#btn-next'))
prog = await page.evaluate(() => window.__bubble.S.progress)
check('good game: stage 2 open, pearls credited (server)', prog.stages[1].unlocked === true && prog.wallet.pearls > 5)

// ---------------------------------------------------------------- 3장: bomb + shuffle help item
const passOf = (n) => page.evaluate((x) => window.__bubble.bubbleTargets(x).pass, n)
async function unlockTo(n) {
  const now = Date.now()
  const vals = []
  for (let s = 1; s < n; s++) vals.push(`(${uid},${s},${await passOf(s)},1,1,${now},${now})`)
  sql(`INSERT OR REPLACE INTO bubble_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals.join(',')}`)
  await page.evaluate(() => window.__bubble.S.refresh())
}
await unlockTo(7)
await startStage(7, async () => {
  await page.locator('#goal-modal .bst[data-b="shuffle"]').click()
  check('help item: shuffle can be picked', /on/.test((await page.locator('#goal-modal .bst[data-b="shuffle"]').getAttribute('class')) || ''))
})
st = await dbg()
check('3장: 7×8 board, shuffle button in play', st.centers.length === 56 && st.hasShuffle)
const before = (await dbg()).cells.join('')
await page.locator('#btn-shuffle').click()
await page.waitForFunction(() => !window.__bubble.debugState().hasShuffle, null, { timeout: 5000 })
st = await dbg()
check('help item: shuffle used once (button gone), board recoloured, no move spent', st.moves === 0 && st.movesLeft === 18 && st.cells.join('') !== before, `moves ${st.moves} left ${st.movesLeft} changed ${st.cells.join('') !== before}`)
// make a 5+ chain → urchin bomb, then tap it
let made = false
for (let k = 0; k < 10 && !made; k++) {
  await waitIdle()
  st = await dbg()
  if (st.best.length >= 5) {
    await dragCells(st.centers, st.best)
    await page.waitForFunction(() => { const s = window.__bubble.debugState(); return s.bomb >= 0 || s.ended }, null, { timeout: 5000 }).catch(() => {})
    made = (await dbg()).bomb >= 0
  } else await oneMove('bad')
}
check('3장: 5+ chain creates an urchin bomb', made)
await shot('08_bomb')
if (made) {
  await waitIdle()
  st = await dbg()
  const sc0 = st.score
  await tapCell(st.centers, st.bomb)
  await page.waitForFunction((s0) => window.__bubble.debugState().score > s0, sc0, { timeout: 5000 })
  check('3장: tapping the bomb pops its neighbours', (await dbg()).bomb === -1 || (await dbg()).score > sc0)
}
await quitGame()
check('pause → quit returns to the map', await page.locator('#scr-map.on').isVisible())

// ---------------------------------------------------------------- 7장: fish flag (timed)
await unlockTo(19)
await startStage(19)
st = await dbg()
await sleep(400)
await shot('09_flag')
const flagTxt = await page.locator('#p-flag').innerText()
check('7장: fish flag shows the scoring colour', /만 점수/.test(flagTxt) && st.target !== null)
check('7장: oxygen timer (timed stage)', st.timed && (await page.locator('#p-left').innerText()).includes('산소'))
const s0 = st.score
await oneMove('good') // best chain uses the target colour
check('7장: target-colour chain scores', (await dbg()).score > s0)
await quitGame()

// ---------------------------------------------------------------- 9장: clams
await unlockTo(25)
await startStage(25)
st = await dbg()
await sleep(300)
await shot('10_clam')
check('9장: clams on the board', st.clams.length === 6)
await quitGame()

// ---------------------------------------------------------------- 10장: octopus boss
await unlockTo(28)
await startStage(28)
await sleep(400)
await shot('11_boss')
st = await dbg()
check('10장: octopus king + HP bar', (await page.locator('#p-octo svg').count()) > 0 && (await page.locator('#p-hpn').innerText()) === '100%')
const hp0 = st.bossLeft
await oneMove('good')
await sleep(300)
check('10장: popping damages the boss', (await dbg()).bossLeft < hp0 && (await page.locator('#p-hpn').innerText()) !== '100%')
for (let k = 0; k < 3; k++) await oneMove('good')
await sleep(500)
check('10장: octopus sprays ink every 3 moves', (await dbg()).cells.some((c) => c === 'K'))
await shot('12_boss_ink')
check('10장: board still inside the screen', (await dbg()).centers.every(([x, y]) => x > 0 && x < vp.width && y > 0 && y < vp.height))
await quitGame()

// ---------------------------------------------------------------- shop
await page.locator('#tabbar [data-tab="home"]').click()
await sleep(300)
const p0 = await page.evaluate(() => window.__bubble.S.progress.wallet)
await page.locator('#scr-home [data-shop]').click()
await page.waitForSelector('#shop-modal')
await shot('13_shop')
const canBuy = p0.pearls >= 30
if (canBuy) {
  await page.locator('#shop-modal [data-buy="shuffle"]').click()
  await page.waitForFunction((n) => window.__bubble.S.progress.wallet.shuffle === n, p0.shuffle + 1, { timeout: 5000 })
}
check('shop: buys an item with pearls', canBuy && (await page.evaluate(() => window.__bubble.S.progress.wallet.pearls)) === p0.pearls - 30, `pearls ${p0.pearls}`)
await page.locator('#shop-modal .cb.go').click()

// ---------------------------------------------------------------- records / ranking
await page.locator('#tabbar [data-tab="records"]').click()
await page.waitForSelector('#rec-body .recbox', { timeout: 10000 })
await shot('14_records')
check('records: stats + recent plays', (await page.locator('#rec-body .rrow').count()) >= 2)
await page.locator('#tabbar [data-tab="ranking"]').click()
await page.waitForSelector('#rk-body .myrank', { timeout: 10000 })
await shot('15_ranking')
check('ranking: my rank shown', /위/.test(await page.locator('#rk-body .myrank').innerText()))
check('ranking/records: no horizontal scroll', await noHScroll())

console.log('JS errors:', errors.length ? errors.join(' | ') : 'none')
check('no uncaught JS errors', errors.length === 0)
const pass = results.filter((r) => r.ok).length
console.log(`\n${pass}/${results.length} checks passed (${DEV})`)
await browser.close()
process.exit(pass === results.length ? 0 : 1)
