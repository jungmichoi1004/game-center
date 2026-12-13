// STROOP full review: unlock all 15 stages via API, then play the rule-intro and boss
// stages in a real mobile browser (special cards: trap / switch / no-go / memory).
//   node tests/stroop-full.mjs   (server must be running on BASE)
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'
import { build } from 'esbuild'

const BASE = process.env.BASE || 'http://localhost:3000'
mkdirSync('screenshots', { recursive: true })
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

// ---------------------------------------------------------------- API unlock
const token = (await call('/auth/guest', {})).data.token
const UNLOCK_TO = Number(process.env.UNLOCK_TO || 14)
for (let n = 1; n <= UNLOCK_TO; n++) {
  const s = await call('/stroop/sessions', { stage: n }, token)
  if (s.status !== 200) { check(`api unlock stage ${n}`, false, JSON.stringify(s.data)); break }
  const ts = E.generateTrials(s.data.seed, n)
  const run = new E.StroopRun(n, ts)
  ts.forEach((t) => run.apply(t.answer, t.nogo ? t.limitMs : 230))
  const rtSum = run.responses.reduce((a, r) => a + r[1], 0)
  await sleep(rtSum * 0.92)
  const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { responses: run.responses, score: run.score, engineVersion: E.STROOP_ENGINE_VERSION }, token)
  if (!(r.status === 200 && r.data.passed)) { check(`api unlock stage ${n}`, false, JSON.stringify(r.data).slice(0, 200)); break }
}
const prog = (await call('/stroop/progress', undefined, token)).data
check(`api: stages 1..${UNLOCK_TO + 1} unlocked`, prog.stages.slice(0, UNLOCK_TO + 1).every((s) => s.unlocked))

// ---------------------------------------------------------------- browser
const browser = await chromium.launch()
const errors = []
const ctx = await browser.newContext({ ...devices['iPhone SE'] })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
await page.waitForFunction(() => document.documentElement.dataset.ready === '1')
await page.evaluate((tk) => new Promise((res) => {
  const r = indexedDB.open('brain-touch-block-flow', 1)
  r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(tk, 'token'); tx.oncomplete = () => res() }
}), token)
await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__stroop?.S.progress?.stages[1]?.unlocked)
check('browser sees unlocked stages', true)

const seen = { trap: 0, meaning: 0, nogo: 0, memory: 0, flip: 0 }
async function play(n, mode, shots) {
  await page.evaluate((k) => window.__stroop.openStage(k), n)
  await page.waitForSelector('#goal-modal')
  await page.tap('#btn-go')
  // rule intro → tutorial (screenshot, then skip to real play)
  try {
    await page.waitForSelector('#tutorial-modal', { timeout: 800 })
    await page.waitForTimeout(250)
    await page.screenshot({ path: `screenshots/stroop_full_tut_${n}.png` })
    const fits = await page.evaluate(() => { const m = document.getElementById('tutorial-modal').getBoundingClientRect(); return m.top >= 0 && m.bottom <= innerHeight + 1 })
    check(`stage ${n}: tutorial fits screen`, fits)
    await page.tap('#btn-skip')
  } catch { /* no tutorial */ }
  await page.waitForFunction(() => window.__stroop.debugState()?.mode === 'ranked', null, { timeout: 10000 })
  const shot = new Set()
  for (let guard = 0; guard < 400; guard++) {
    const st = await page.evaluate(() => window.__stroop.debugState())
    if (!st) break
    if (!st.accepting) { await sleep(50); continue }
    const t = st.trial
    if (t.btnInk) seen.trap++
    if (t.rule === 'meaning') seen.meaning++
    if (t.nogo) seen.nogo++
    if (t.kind === 'memory') seen.memory++
    const key = t.kind === 'memory' ? 'memory' : t.nogo ? 'nogo' : t.rule === 'meaning' ? 'meaning' : t.btnInk ? 'trap' : 'basic'
    if (shots && !shot.has(key)) {
      shot.add(key)
      await page.screenshot({ path: `screenshots/stroop_full_${n}_${key}.png` })
      // rule bar must name the right rule
      const bar = await page.textContent('#p-rule')
      const want = key === 'memory' ? '방금 전' : key === 'nogo' ? '멈춤' : t.rule === 'meaning' ? '뜻' : '색'
      check(`stage ${n} ${key}: rule bar says "${want}"`, bar.includes(want), bar)
      if (key !== 'memory') {
        const word = await page.textContent('#p-word')
        check(`stage ${n} ${key}: word shown = ${E.COLORS[t.word].ko}`, word.trim() === E.COLORS[t.word].ko)
      }
      const labels = await page.$$eval('#p-grid [data-c]', (els) => els.map((e) => [Number(e.dataset.c), e.textContent.trim()]))
      check(`stage ${n} ${key}: ${labels.length} buttons labelled correctly`, labels.length === t.buttons.length && labels.every(([c, l], k) => c === t.buttons[k] && l === E.COLORS[c].ko))
      const inGrid = await page.evaluate(() => { const g = document.getElementById('p-grid').getBoundingClientRect(); return g.bottom <= innerHeight + 1 })
      check(`stage ${n} ${key}: buttons fully on screen`, inGrid)
    }
    let target = t.answer
    if (mode === 'mixed' && st.i % 4 === 3) target = t.answer === -1 ? t.buttons[0] : t.buttons.find((b) => b !== t.answer)
    if (target === -1) {
      await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
      continue
    }
    await sleep(260)
    await page.locator(`#p-grid [data-c="${target}"]`).dispatchEvent('pointerdown')
    await page.waitForFunction((i) => { const s = window.__stroop.debugState(); return !s || s.i !== i }, st.i, { timeout: 8000 })
  }
  await page.waitForSelector('#scr-result.on .rib', { timeout: 20000 })
  await page.waitForTimeout(900)
  const txt = await page.textContent('#scr-result')
  return txt
}

for (const n of [4, 6, 7, 9, 10, 12, 13, 15]) {
  const txt = await play(n, n === 15 ? 'mixed' : 'good', true)
  if (n === 15) {
    await page.screenshot({ path: `screenshots/stroop_full_result_15.png` })
    check(`stage 15 mixed play: result rendered`, txt.includes('15단계'))
    check(`stage 15: special metrics box (전환/멈춤/기억)`, txt.includes('이번 단계 특별 지표'))
    check(`stage 15: final stage has no "16단계"`, !txt.includes('16단계'))
  } else {
    check(`stage ${n}: perfect play clears`, txt.includes('STAGE CLEAR'), txt.slice(0, 60))
    if (n === 7 || n === 10 || n === 13) await page.screenshot({ path: `screenshots/stroop_full_result_${n}.png` })
  }
}
check('no trap buttons (2026-12-13: 함정 버튼 없앰)', seen.trap === 0, String(seen.trap))
check('meaning-rule cards appeared', seen.meaning > 0, String(seen.meaning))
check('no-go cards appeared', seen.nogo > 0, String(seen.nogo))
check('memory questions appeared', seen.memory > 0, String(seen.memory))

const p2 = (await call('/stroop/progress', undefined, token)).data
check('server: stage 15 played and recorded', p2.stages[14].plays >= 1)
const stats = (await call('/stroop/stats', undefined, token)).data
check('server stats: switch cost / no-go / memory measured', stats.switchCostMs !== null && stats.nogoErrorRate !== null && stats.memoryAccuracy !== null, JSON.stringify({ sw: stats.switchCostMs, ng: stats.nogoErrorRate, mem: stats.memoryAccuracy }))

await browser.close()
check('no JS errors', errors.length === 0, errors.slice(0, 5).join(' | '))
const fail = results.filter((r) => !r.ok).length
console.log(`\n${results.length - fail}/${results.length} passed`)
process.exit(fail ? 1 : 0)
