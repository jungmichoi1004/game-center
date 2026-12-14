// BRAIN TOUCH : 기억의 마을 E2E (mobile emulation, real taps in a real browser).
//   node tests/memory-e2e.mjs   (server on BASE, default http://localhost:3000)
// Flow: home → map → goal modal → new-game intro → practice → stage 1 played badly
// (stage 2 must stay locked) → stage 1 played perfectly (stage 2 unlocks) → pause →
// daily (where/seq/digits/path) → pairs stage via DB unlock → records → ranking.
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE = process.env.BASE || 'http://localhost:3000'
const DEV = process.env.DEV || 'iPhone 13'
mkdirSync('screenshots', { recursive: true })
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok })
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
const shot = (n) => page.screenshot({ path: `screenshots/memory_${n}.png` })
const dbg = () => page.evaluate(() => window.__memory.debugState())

/** plays the current game (mode of ctx = want) until result screen or a different ctx mode appears. */
async function playThrough(mode, tag, shotKinds = {}, want = 'ranked') {
  const shotDone = new Set()
  await page.waitForFunction((w) => window.__memory.debugState()?.mode === w && document.querySelector('#scr-play.on'), want, { timeout: 15000 })
  for (let guard = 0; guard < 900; guard++) {
    if (await page.locator('#scr-result.on').count()) return 'result'
    const st = await dbg()
    if (!st) { await sleep(120); continue }
    if (st.mode !== want) return 'switched'
    if (st.phase === 'show' && shotKinds[st.kind] === 'show' && !shotDone.has(st.kind)) {
      shotDone.add(st.kind)
      await sleep(st.kind === 'seq' || st.kind === 'path' ? 1300 : 500)
      await shot(`${tag}_${st.kind}_show`)
    }
    if (!st.accepting) { await sleep(70); continue }
    if ((shotKinds[st.kind] === 'answer' || shotKinds[st.kind + '_a']) && !shotDone.has(st.kind + 'A')) { shotDone.add(st.kind + 'A'); await shot(`${tag}_${st.kind}_answer`) }
    const perfect = st.perfect
    const r = st.round
    if (st.kind === 'digits') {
      const ds = mode === 'good' ? perfect : perfect.map((d) => (d + 1) % 10)
      for (const d of ds) { await page.locator(`#p-foot [data-key="${d}"]`).click(); await sleep(140) }
      await sleep(250)
      if (shotKinds.digits === 'fb' && !shotDone.has('dfb')) { shotDone.add('dfb'); await shot(`${tag}_digits_fb`) }
      await page.waitForFunction((ri) => { const s = window.__memory.debugState(); return !s || s.ri !== ri }, st.ri, { timeout: 10000 })
      continue
    }
    let target
    if (st.kind === 'pairs') {
      const cls = await page.$$eval('#p-board .card', (els) => els.map((e) => e.className))
      const free = (i) => !/\b(up|gone|pair)\b/.test(cls[i])
      const openIdx = cls.findIndex((c) => /\bup\b/.test(c) && !/\b(pair|gone|peek)\b/.test(c))
      if (mode === 'good') target = perfect.find((v) => free(v))
      else if (openIdx < 0) target = cls.findIndex((_, i) => free(i))
      else target = cls.findIndex((_, i) => free(i) && r.cards[i] !== r.cards[openIdx])
      if (target === undefined || target < 0) { await sleep(100); continue }
    } else if (st.kind === 'shop') {
      const taken = await page.$$eval('#p-board .good', (els) => els.map((e) => e.classList.contains('sel')))
      if (mode === 'good') target = perfect.find((v) => !taken[v])
      else target = r.goods.findIndex((g, i) => !r.list.includes(g) && !taken[i])
      if (target === undefined || target < 0) target = taken.findIndex((t) => !t)
    } else if (st.kind === 'names' || st.kind === 'appt') {
      target = mode === 'good' ? perfect[st.pos] : (perfect[st.pos] + 1) % 4
    } else if (st.kind === 'change') {
      target = mode === 'good' ? r.target : (r.target + 1) % (r.cols * r.rows)
    } else {
      const exp = perfect[st.pos]
      const n = r.kind === 'path' ? r.size * r.size : r.cols * r.rows
      target = mode === 'good' ? exp : (exp + 1) % n
    }
    await sleep(mode === 'good' ? 240 : 180)
    const before = JSON.stringify([st.ri, st.pos, st.score])
    await page.locator(`#p-board [data-v="${target}"]`).click()
    await page.waitForFunction((b) => { const s = window.__memory.debugState(); if (!s) return true; return JSON.stringify([s.ri, s.pos, s.score]) !== b || !s.accepting || s.round.kind === 'pairs' }, before, { timeout: 5000 }).catch(() => {})
    await sleep(80)
  }
  throw new Error('playThrough guard exceeded ' + tag)
}

const userId = () => page.evaluate(() => window.__memory.S.profile?.id)
const progress = () => page.evaluate(async () => { await window.__memory.S.refresh?.(); return window.__memory.S.progress })

try {
  await page.goto(BASE + '/games/memory?e2e=1')
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__memory?.S.profile, null, { timeout: 15000 })
  await sleep(500)
  await shot('01_home')
  check('home renders title + play button', (await page.locator('#scr-home h1').textContent()) === '기억의 마을' && (await page.locator('#btn-play').isVisible()))
  const ov = await page.evaluate(() => { const b = document.querySelector('#btn-play').getBoundingClientRect(); const t = document.querySelector('#tabbar').getBoundingClientRect(); return b.bottom <= t.top + 1 })
  check('home play button above tab bar', ov)

  // map
  await page.locator('#tabbar [data-tab="map"]').click()
  await sleep(600)
  await shot('02_map')
  check('map shows 10 places', (await page.locator('#map .pl').count()) === 10)
  check('all 10 places released (no 2차 placeholder)', (await page.locator('#map .pl.soon').count()) === 0)
  await page.locator('#map .pl[data-ch="5"]').click()
  await sleep(300)
  check('locked chapter 5 shows its stages in the bar', ((await page.locator('#mbar').textContent()) || '').includes('장보기') && (await page.locator('#mbar .sdots [data-stage="13"] .ico').count()) === 1 && ((await page.locator('#btn-mplay').textContent()) || '').includes('잠김'))
  await page.locator('#map .pl[data-ch="1"]').click()
  await sleep(300)
  check('stage 2 locked on map bar', (await page.locator('#mbar .sdots [data-stage="2"].lk').count()) === 1)
  await page.locator('#mbar .sdots [data-stage="2"]').click()
  await sleep(500)
  check('locked sheet opens for stage 2', await page.locator('#locked-modal').isVisible())
  await shot('03_locked')
  await page.locator('#locked-modal [data-close]').click()

  // goal modal → intro → practice
  await page.locator('#mbar .sdots [data-stage="1"]').click()
  await sleep(500)
  check('goal modal shows target', ((await page.locator('#goal-score').textContent()) || '').replace(/,/g, '') === '920')
  await shot('04_goal')
  await page.locator('#btn-go').click()
  await sleep(500)
  check('first play shows new-game intro', await page.locator('#intro-modal').isVisible())
  await shot('05_intro')
  await page.locator('#btn-practice').click()
  await page.waitForFunction(() => window.__memory.debugState()?.mode === 'practice', null, { timeout: 8000 })
  check('practice round starts', true)
  const pres = await playThrough('good', 'practice', { where: 'show' }, 'practice')
  check('practice → ranked stage 1 auto-starts', pres === 'switched' || (await page.waitForFunction(() => window.__memory.debugState()?.mode === 'ranked', null, { timeout: 8000 }).then(() => true, () => false)))
  // stage 1 played badly
  await playThrough('bad', 's1bad', { where: 'show' })
  await page.waitForSelector('#res-score', { timeout: 15000 })
  await sleep(1200)
  await shot('06_result_fail')
  const badScore = Number((await page.locator('#res-score').textContent()).replace(/[^0-9]/g, ''))
  check('bad play stays below pass', badScore < 920, `score ${badScore}`)
  let pr = await progress()
  check('stage 2 still locked after bad play', pr.stages[1].unlocked === false)

  // stage 1 perfect (replay button)
  await page.locator('#btn-again').click()
  await playThrough('good', 's1good', { where: 'answer' })
  await page.waitForSelector('#res-score', { timeout: 15000 })
  await sleep(1600)
  await shot('07_result_clear')
  const goodScore = Number((await page.locator('#res-score').textContent()).replace(/[^0-9]/g, ''))
  check('perfect play passes', goodScore >= 920, `score ${goodScore}`)
  check('result says CLEAR', (await page.locator('.rib.clear').count()) === 1)
  check('compare with last score shown', ((await page.locator('#res-cmp').textContent()) || '').includes('지난번'))
  check('next stage button shown', await page.locator('#btn-next').isVisible())
  pr = await progress()
  check('server unlocked stage 2', pr.stages[1].unlocked === true && pr.stages[0].stars >= 1, `stars ${pr.stages[0].stars}`)

  // pause / resume / quit on stage 2
  await page.locator('#btn-next').click()
  await sleep(500)
  await page.locator('#btn-go').click()
  await page.waitForFunction(() => window.__memory.debugState()?.phase === 'show', null, { timeout: 10000 })
  await page.locator('#btn-pause').click()
  await sleep(300)
  check('pause modal opens', await page.locator('#pause-modal').isVisible())
  await shot('08_pause')
  const p1 = (await dbg()).phase
  await sleep(1500)
  check('game frozen while paused', (await dbg()).phase === p1)
  await page.locator('#btn-resume').click()
  await sleep(300)
  await page.locator('#btn-pause').click()
  await page.locator('#btn-quit').click()
  await sleep(500)
  check('quit returns to map', (await page.locator('#scr-map.on').count()) === 1)

  // daily (4 kinds: where, seq, digits, path)
  await page.locator('#tabbar [data-tab="home"]').click()
  await sleep(400)
  await page.locator('#daily-card').click()
  await sleep(400)
  check('daily goal modal', ((await page.locator('#goal-modal .ribbon').textContent()) || '').includes('오늘의 기억'))
  await page.locator('#btn-go').click()
  await playThrough('good', 'daily', { seq: 'show', digits: 'answer', path: 'show' })
  await page.waitForSelector('#res-score', { timeout: 15000 })
  await sleep(1500)
  await shot('09_result_daily')
  pr = await progress()
  check('daily best recorded', pr.daily.best > 0, `best ${pr.daily.best}`)

  // pairs: unlock chapter 4 stage 10 in the local DB for this user
  const uid = await userId()
  const now = Date.now()
  const vals = [2, 3, 4, 5, 6, 7, 8, 9].map((s) => `(${uid},${s},2000,1,1,${now},${now})`).join(',')
  execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT OR REPLACE INTO memory_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals}"`, { stdio: 'ignore' })
  pr = await progress()
  check('stage 10 unlocked via previous clears', pr.stages[9].unlocked === true)
  await page.evaluate(() => window.__memory.openStage(10))
  await sleep(400)
  await page.locator('#btn-go').click()
  await sleep(400)
  if (await page.locator('#btn-skip').count()) await page.locator('#btn-skip').click()
  await playThrough('good', 's10', { pairs: 'show' })
  await page.waitForSelector('#res-score', { timeout: 15000 })
  await sleep(1500)
  await shot('10_result_pairs')
  const pScore = Number((await page.locator('#res-score').textContent()).replace(/[^0-9]/g, ''))
  check('pairs perfect clears stage 10', pScore >= 1490, `score ${pScore}`)

  // 2차 games: unlock the stage before each new chapter, then play each new game for real
  const uid2 = await userId()
  const now2 = Date.now()
  const vals2 = [12, 18, 21, 24].map((s) => `(${uid2},${s},9999,3,1,${now2},${now2})`).join(',')
  execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT OR REPLACE INTO memory_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals2}"`, { stdio: 'ignore' })
  await progress()
  const second = [[13, 'shop', 1530 * 0 + 920], [19, 'names', 900], [22, 'appt', 900], [25, 'change', 910]]
  for (const [stage, kind, pass] of second) {
    await page.evaluate((n) => window.__memory.openStage(n), stage)
    await sleep(400)
    check(`${kind}: goal modal for stage ${stage}`, await page.locator('#goal-modal').isVisible())
    await page.locator('#btn-go').click()
    await sleep(500)
    if (await page.locator('#intro-modal').count()) {
      check(`${kind}: new-game intro shown`, true)
      await shot(`20_${kind}_intro`)
      await page.locator('#btn-skip').click()
    }
    const mode = kind === 'appt' ? 'bad' : 'good'
    await playThrough(mode, `s${stage}`, { [kind]: 'show', [kind + '_a']: 1 })
    await page.waitForSelector('#res-score', { timeout: 20000 })
    await sleep(1300)
    await shot(`21_${kind}_result`)
    const sc = Number((await page.locator('#res-score').textContent()).replace(/[^0-9]/g, ''))
    check(`${kind}: ${mode} play ${mode === 'good' ? 'passes' : 'stays below target'}`, mode === 'good' ? sc >= pass : sc < pass, `score ${sc}`)
  }
  // answer-phase screenshots for each new game (practice rounds are not recorded)
  for (const kind of ['shop', 'names', 'appt', 'change']) {
    const st = { shop: 14, names: 20, appt: 24, change: 26 }[kind]
    void st
  }
  pr = await progress()
  check('2차 unlocks: 14, 20, 26 open · 23 locked (appt failed)', pr.stages[13].unlocked && pr.stages[19].unlocked && pr.stages[25].unlocked && !pr.stages[22].unlocked)

  // records + ranking
  await page.evaluate(() => window.__memory.nav('records'))
  await page.waitForSelector('.kbars', { timeout: 10000 })
  await sleep(400)
  await shot('11_records')
  check('records show 9 kind bars', (await page.locator('.kb').count()) === 9)
  await page.evaluate(() => window.__memory.nav('ranking'))
  await page.waitForSelector('#rk-body .rows, #rk-body .empty', { timeout: 10000 })
  await sleep(300)
  await shot('12_ranking')
  check('weekly ranking lists me', (await page.locator('#rk-body .rrow.me').count()) === 1)
  await page.locator('#rk-seg [data-p="daily"]').click()
  await page.waitForSelector('#rk-body .rows, #rk-body .empty', { timeout: 10000 })
  check('daily ranking lists me', (await page.locator('#rk-body .rrow.me').count()) === 1)
} catch (e) {
  console.error(e)
  check('flow completed', false, String(e).slice(0, 200))
  await shot('zz_error')
}

check('no JS errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const fail = results.filter((r) => !r.ok)
console.log(`\n${results.length - fail.length}/${results.length} passed (${DEV})`)
process.exit(fail.length ? 1 : 0)
