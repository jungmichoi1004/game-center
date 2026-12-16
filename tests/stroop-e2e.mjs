// BRAIN TOUCH : STROOP E2E (mobile emulation, real browser play).
//   node tests/stroop-e2e.mjs   (server must be running on BASE, default http://localhost:3000)
// Plays stage 1 badly (must stay locked), then perfectly (must unlock stage 2),
// checks the locked sheet, tutorial, pause, records, ranking and portal entry.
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** answer every trial: mode 'good' = correct, 'bad' = wrong (or press on no-go) */
async function playThrough(page, mode, tag, shotAt = -1) {
  for (let guard = 0; guard < 400; guard++) {
    const st = await page.evaluate(() => window.__stroop.debugState())
    if (!st) return
    if (!st.accepting) { await sleep(60); continue }
    const t = st.trial
    if (st.i === shotAt) await page.screenshot({ path: `screenshots/stroop_${tag}_play.png` })
    let target = null
    if (mode === 'good') target = t.answer // -1 → wait
    else target = t.answer === -1 ? t.buttons[0] : t.buttons.find((b) => b !== t.answer)
    if (target === -1 || target === null) {
      await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
      continue
    }
    await sleep(mode === 'good' ? 280 : 200)
    await page.locator(`#p-grid [data-c="${target}"]`).dispatchEvent('pointerdown')
    await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
  }
}

async function run(deviceName) {
  const tag = deviceName.replace(/\W+/g, '_')
  const ctx = await browser.newContext({ ...devices[deviceName] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`) })

  await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__stroop?.S.progress)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `screenshots/stroop_${tag}_home.png` })
  check(`[${tag}] home renders logo + play button`, (await page.locator('.logo .lt').count()) === 6 && (await page.textContent('#btn-play')).includes('1단계'))
  check(`[${tag}] no horizontal scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  const btnBox = await page.locator('#btn-play').boundingBox()
  const barBox = await page.locator('#tabbar').boundingBox()
  check(`[${tag}] play button above tab bar`, btnBox.y + btnBox.height <= barBox.y + 1)

  // world: stage 2 locked → locked sheet
  await page.tap('#tabbar [data-tab="world"]')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `screenshots/stroop_${tag}_world.png` })
  check(`[${tag}] world shows 3 stage nodes`, (await page.locator('#world [data-stage]').count()) === 3)
  check(`[${tag}] stage 2 node locked`, await page.locator('#world [data-stage="2"]').evaluate((e) => e.classList.contains('lock')))
  await page.tap('#world [data-stage="2"]')
  await page.waitForSelector('#locked-modal')
  const lockTxt = await page.textContent('#locked-modal')
  check(`[${tag}] locked sheet shows required score`, /1단계에서 [\d,]+점 이상이면 열려요/.test(lockTxt))
  await page.screenshot({ path: `screenshots/stroop_${tag}_locked.png` })
  await page.tap('#locked-modal [data-close]')

  // stage 1 goal modal → tutorial → practice (skip) → play badly
  await page.tap('#world [data-stage="1"]')
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] goal modal shows target score`, /\d/.test(await page.textContent('#goal-score')))
  await page.screenshot({ path: `screenshots/stroop_${tag}_goal.png` })
  await page.tap('#btn-go')
  await page.waitForSelector('#tutorial-modal')
  check(`[${tag}] first play shows rule tutorial`, true)
  await page.screenshot({ path: `screenshots/stroop_${tag}_tutorial.png` })
  await page.tap('#btn-practice')
  await page.waitForFunction(() => window.__stroop.debugState()?.mode === 'practice')
  check(`[${tag}] practice mode starts (3 trials)`, (await page.locator('#p-segs i').count()) === 3)
  await playThrough(page, 'good', tag + '_prac')
  await page.waitForFunction(() => window.__stroop.debugState()?.mode === 'ranked', null, { timeout: 15000 })
  check(`[${tag}] practice flows into ranked play`, true)

  // pause & resume
  await page.waitForFunction(() => window.__stroop.debugState()?.accepting, null, { timeout: 8000 })
  await page.tap('#p-pause')
  await page.waitForSelector('#pause-modal')
  check(`[${tag}] pause modal opens`, true)
  await page.tap('#btn-resume')
  await page.waitForTimeout(200)

  await playThrough(page, 'bad', tag + '_bad', 4)
  await page.waitForSelector('#scr-result.on .rib', { timeout: 20000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `screenshots/stroop_${tag}_fail.png` })
  const failTxt = await page.textContent('#scr-result')
  check(`[${tag}] low score → "목표까지 조금 더" result`, failTxt.includes('목표까지 조금 더'))
  check(`[${tag}] fail result says stage 2 still locked`, failTxt.includes('2단계는 아직 잠겨 있어요'))
  const p1 = await page.evaluate(() => window.__stroop.S.progress)
  check(`[${tag}] server keeps stage 2 locked after fail`, p1.stages[1].unlocked === false)

  // retry → perfect play
  await page.tap('#btn-again')
  await page.waitForFunction(() => window.__stroop.debugState()?.mode === 'ranked', null, { timeout: 10000 })
  await playThrough(page, 'good', tag + '_good', 6)
  await page.waitForSelector('#scr-result.on .rib.clear', { timeout: 20000 })
  await page.waitForTimeout(1400)
  await page.screenshot({ path: `screenshots/stroop_${tag}_clear.png` })
  const clearTxt = await page.textContent('#scr-result')
  check(`[${tag}] perfect play → STAGE CLEAR`, clearTxt.includes('STAGE CLEAR'))
  check(`[${tag}] clear shows "2단계 열림"`, clearTxt.includes('2단계 열림'))
  check(`[${tag}] 3 stars earned`, (await page.locator('#res-stars use[href="#star"]').count()) === 3)
  check(`[${tag}] focus index shown`, (await page.locator('#res-focus').count()) === 1)
  await page.waitForFunction(() => window.__stroop.S.progress?.stages[1].unlocked === true, null, { timeout: 8000 })
  check(`[${tag}] server unlocked stage 2`, true)
  check(`[${tag}] "2단계로" button available`, (await page.locator('#btn-next').count()) === 1)

  // 크레딧 보상 알림창: 큰 보상은 확인을 눌러야 닫힘
  await page.waitForSelector('#rwp-ok', { timeout: 5000 })
  const rwTxt = await page.textContent('.rwp-card')
  check(`[${tag}] 크레딧 알림창: 첫 클리어 (하루 첫 훈련은 앞선 실패 판에서 이미 지급)`, rwTxt.includes('1단계 첫 클리어') && !rwTxt.includes('오늘의 첫 훈련'), rwTxt.replace(/\s+/g, ' ').slice(0, 120))
  await page.tap('#rwp-ok')
  await page.waitForSelector('.rwp-wrap', { state: 'detached', timeout: 3000 })
  check(`[${tag}] 확인을 누르면 알림창 닫힘`, true)

  // next stage goal modal opens (no tutorial for same chapter)
  await page.tap('#btn-next')
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] stage 2 goal modal`, (await page.textContent('#goal-modal')).includes('2단계'))
  await page.tap('#goal-modal [data-close]')

  // records + ranking
  await page.evaluate(() => window.__stroop.nav('records'))
  await page.waitForSelector('#rec-body .chart', { timeout: 8000 })
  await page.screenshot({ path: `screenshots/stroop_${tag}_records.png` })
  check(`[${tag}] records show recent plays`, (await page.locator('#rec-body .rrow').count()) >= 2)
  await page.tap('#tabbar [data-tab="ranking"]')
  await page.waitForSelector('#rk-body .myrank', { timeout: 8000 })
  await page.screenshot({ path: `screenshots/stroop_${tag}_ranking.png` })
  check(`[${tag}] ranking shows my rank`, (await page.textContent('#rk-body .myrank')).includes('위'))

  // home recommends stage 2 now
  await page.tap('#tabbar [data-tab="home"]')
  await page.waitForTimeout(300)
  check(`[${tag}] home now recommends stage 2`, (await page.textContent('#btn-play')).includes('2단계'))

  // portal lists STROOP and opens it
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__portal)
  await page.tap('#all-games .tile[data-game="stroop"]')
  await page.waitForSelector('#game-sheet:not([hidden])')
  check(`[${tag}] portal sheet links to /games/stroop`, (await page.locator('#sheet-body a[href="/games/stroop"]').count()) === 1)
  await ctx.close()
}

for (const d of ['iPhone SE', 'Pixel 7']) await run(d)
await browser.close()
check('no JS errors', errors.length === 0, errors.slice(0, 5).join(' | '))
const fail = results.filter((r) => !r.ok).length
console.log(`\n${results.length - fail}/${results.length} passed`)
process.exit(fail ? 1 : 0)
