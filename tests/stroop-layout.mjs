// STROOP layout check on several phone sizes with REAL taps (page.tap fails if a button is off-screen).
// Unlocks up to stage 15 via the API, then plays the most crowded screen (6 colours, boss, trap
// buttons) and checks every element fits, nothing overlaps the card/buttons, and toasts stay clear.
//   node tests/stroop-layout.mjs   (server must be running on BASE)
import { chromium, devices } from 'playwright'
import { build } from 'esbuild'

const BASE = process.env.BASE || 'http://localhost:3000'
await build({ entryPoints: ['src/stroop/engine.ts'], bundle: true, format: 'esm', platform: 'node', outfile: '/tmp/stroop-engine.mjs', logLevel: 'error' })
const E = await import('/tmp/stroop-engine.mjs?' + Date.now())
const results = []
const check = (name, ok, info = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function call(path, body, token) {
  const res = await fetch(BASE + '/api' + path, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json().catch(() => ({})) }
}

// one account, stages 1..14 cleared → 15 unlocked (run submissions in parallel per stage order)
const token = (await call('/auth/guest', {})).data.token
for (let n = 1; n <= 14; n++) {
  const s = await call('/stroop/sessions', { stage: n }, token)
  const ts = E.generateTrials(s.data.seed, n)
  const run = new E.StroopRun(n, ts)
  ts.forEach((t) => run.apply(t.answer, t.nogo ? t.limitMs : 230))
  await sleep(run.responses.reduce((a, r) => a + r[1], 0) * 0.92)
  const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { responses: run.responses, score: run.score, engineVersion: E.STROOP_ENGINE_VERSION }, token)
  if (!r.data.passed) throw new Error('unlock failed at ' + n + ' ' + JSON.stringify(r.data))
}

const browser = await chromium.launch()
const errors = []
const sizes = [
  ['iPhone SE', null],
  ['iPhone SE', { width: 320, height: 568 }], // 1st-gen SE / small Android
  ['iPhone 13', null],
  ['Pixel 7', null],
  ['Galaxy S9+', null],
]
for (const [dev, vp] of sizes) {
  const tag = dev.replace(/\W+/g, '_') + (vp ? `_${vp.width}x${vp.height}` : '')
  const ctx = await browser.newContext({ ...devices[dev], ...(vp ? { viewport: vp } : {}) })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`))
  await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
  await page.evaluate((tk) => new Promise((res) => {
    const r = indexedDB.open('brain-touch-block-flow', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(tk, 'token'); tx.oncomplete = () => res() }
  }), token)
  await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__stroop?.S.progress?.stages[14]?.unlocked)
  const vh = page.viewportSize().height

  // home + world fit
  const homeOk = await page.evaluate(() => { const b = document.getElementById('btn-play').getBoundingClientRect(); const t = document.getElementById('tabbar').getBoundingClientRect(); return b.bottom <= t.top + 1 && b.top > 0 })
  check(`[${tag}] home: play button visible above tab bar`, homeOk)

  // stage 15 goal modal fits + tap start (real tap)
  await page.evaluate(() => window.__stroop.openStage(15))
  await page.waitForSelector('#goal-modal')
  const goalFits = await page.evaluate(() => { const b = document.getElementById('btn-go').getBoundingClientRect(); return b.bottom <= innerHeight })
  check(`[${tag}] goal modal: start button visible without scrolling`, goalFits)
  await page.locator('#btn-go').scrollIntoViewIfNeeded()
  await page.tap('#btn-go')
  if (await page.locator('#tutorial-modal').count()) await page.tap('#btn-skip')
  await page.waitForFunction(() => window.__stroop.debugState()?.mode === 'ranked', null, { timeout: 10000 })

  let checkedLayout = false
  let tapsOk = 0
  let tapsFail = 0
  for (let guard = 0; guard < 5000; guard++) {
    const st = await page.evaluate(() => window.__stroop.debugState())
    if (!st) break
    if (!st.accepting) { await sleep(40); continue }
    if (!checkedLayout) {
      checkedLayout = true
      await page.screenshot({ path: `screenshots/stroop_layout_${tag}.png` })
      const L = await page.evaluate(() => {
        const r = (id) => document.getElementById(id).getBoundingClientRect()
        const g = r('p-grid'), card = r('p-stage'), word = r('p-word'), hud = document.querySelector('#scr-play .ph').getBoundingClientRect()
        const tiles = [...document.querySelectorAll('#p-grid [data-c]')].map((e) => e.getBoundingClientRect())
        const fs = parseFloat(getComputedStyle(document.getElementById('p-word')).fontSize)
        return { gBottom: g.bottom, cardTop: card.top, cardBottom: card.bottom, gTop: g.top, hudTop: hud.top, tileH: Math.min(...tiles.map((t) => t.height)), tileW: Math.min(...tiles.map((t) => t.width)), wordH: word.height, fs, n: tiles.length }
      })
      check(`[${tag}] all ${L.n} colour buttons inside screen`, L.gBottom <= vh + 0.5, `grid bottom ${Math.round(L.gBottom)} / ${vh}`)
      check(`[${tag}] card does not overlap buttons`, L.cardBottom <= L.gTop + 0.5)
      check(`[${tag}] buttons big enough for seniors (≥52px tall)`, L.tileH >= 52, `${Math.round(L.tileH)}×${Math.round(L.tileW)}px`)
      check(`[${tag}] word large (≥48px)`, L.fs >= 48, `${Math.round(L.fs)}px`)
    }
    const t = st.trial
    // deliberately miss the first 4 to trigger "hearts used up" toast and check it does not cover the card/buttons
    const wrong = st.i < 4
    let target = wrong ? (t.answer === -1 ? t.buttons[0] : t.buttons.find((b) => b !== t.answer)) : t.answer
    if (target === -1) {
      await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
      continue
    }
    await sleep(220)
    try {
      await page.tap(`#p-grid [data-c="${target}"]`, { timeout: 1500 })
      tapsOk++
    } catch {
      tapsFail++
      await page.locator(`#p-grid [data-c="${target}"]`).dispatchEvent('pointerdown')
    }
    if (st.i === 3) {
      await page.waitForTimeout(150)
      const T = await page.evaluate(() => {
        const t = document.getElementById('toast')
        if (!t.classList.contains('show')) return null
        const a = t.getBoundingClientRect(), w = document.getElementById('p-word').getBoundingClientRect(), g = document.getElementById('p-grid').getBoundingClientRect()
        const ov = (x, y) => !(x.right <= y.left || x.left >= y.right || x.bottom <= y.top || x.top >= y.bottom)
        return { overWord: ov(a, w), overGrid: ov(a, g), text: t.textContent }
      })
      await page.screenshot({ path: `screenshots/stroop_layout_${tag}_toast.png` })
      check(`[${tag}] heart toast shown`, !!T, T?.text || '')
      if (T) check(`[${tag}] toast does not cover word or buttons`, !T.overWord && !T.overGrid)
    }
    await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
  }
  check(`[${tag}] every answer tapped with a real touch`, tapsFail === 0 && tapsOk > 10, `${tapsOk} ok / ${tapsFail} off-screen`)
  await page.waitForSelector('#scr-result.on .rib', { timeout: 20000 })
  await page.waitForTimeout(500)
  const resOk = await page.evaluate(() => { const f = document.querySelector('#scr-result .res-foot').getBoundingClientRect(); return f.bottom <= innerHeight + 0.5 })
  check(`[${tag}] result buttons visible`, resOk)
  await page.screenshot({ path: `screenshots/stroop_layout_${tag}_result.png` })
  // world after result shows chapter 5 (stage just played)
  await page.evaluate(() => window.__stroop.nav('world'))
  await page.waitForTimeout(200)
  check(`[${tag}] world opens on chapter just played (5장)`, (await page.locator('#w-chips button.on b').textContent()) === '5')
  await ctx.close()
}
await browser.close()
check('no JS errors', errors.length === 0, errors.slice(0, 3).join(' | '))
const fail = results.filter((r) => !r.ok).length
console.log(`\n${results.length - fail}/${results.length} passed`)
process.exit(fail ? 1 : 0)
