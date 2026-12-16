// 나가기 · 뒤로 가기 · 버튼 소리 — 4개 훈련 공통 검사 (샌드박스 모의 기기)
import { chromium, devices } from 'playwright'
const BASE = process.env.BASE || 'http://localhost:3000'
const DEV = process.env.DEV || 'iPhone 13'
let pass = 0, fail = 0
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const b = await chromium.launch()
const ctx = await b.newContext({ ...devices[DEV] })
// 소리 측정: Web Audio 발음 횟수를 셈
await ctx.addInitScript(() => {
  window.__snd = 0
  const P = (window.AudioContext || window.webkitAudioContext)?.prototype
  if (P) {
    const o = P.createOscillator, s = P.createBufferSource
    P.createOscillator = function () { window.__snd++; return o.apply(this, arguments) }
    P.createBufferSource = function () { window.__snd++; return s.apply(this, arguments) }
  }
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
const snd = () => page.evaluate(() => window.__snd)
const visible = (s) => page.locator(s).first().isVisible().catch(() => false)
const inView = (s) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1 }, s)
async function dialogOk(tag) {
  await page.waitForSelector('#pause-modal', { timeout: 5000 })
  const txt = await page.textContent('#pause-modal')
  check(`[${tag}] 나가기 창: 계속하기 / 지도·처음 화면 / 트레이닝센터 메인`, (await visible('#btn-resume')) && (await visible('#btn-quit')) && (await visible('#btn-portal-exit')) && txt.includes('트레이닝센터 메인으로'))
  check(`[${tag}] 나가기 창 버튼이 화면 안에 다 보임`, (await inView('#btn-resume')) && (await inView('#btn-quit')) && (await inView('#btn-portal-exit')))
  check(`[${tag}] 트레이닝센터 메인 링크 = /`, (await page.getAttribute('#btn-portal-exit', 'href')) === '/')
}
async function exitBtnOk(tag, sel) {
  await sleep(700)
  await page.waitForFunction((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= -1 && r.left >= -1 && (e.textContent || '').includes('나가기') }, sel, { timeout: 6000 }).catch(() => {})
  const t = (await page.textContent(sel)) || ''
  const rr = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return 'none'; const r = e.getBoundingClientRect(); return `${r.left.toFixed(0)},${r.top.toFixed(0)},${r.width.toFixed(0)}x${r.height.toFixed(0)} vw=${innerWidth} vh=${innerHeight}` }, sel)
  check(`[${tag}] 플레이 화면 왼쪽 위 「나가기」 글자 버튼`, t.includes('나가기') && (await inView(sel)), `text="${t.trim()}" ${rr}`)
  const r = await page.locator(sel).boundingBox()
  check(`[${tag}] 나가기 버튼 크기 ≥ 44px`, r && r.width >= 44 && r.height >= 44, r ? `${r.width.toFixed(0)}×${r.height.toFixed(0)}` : '')
}

/* ============================================================ 버블바다 */
{
  const tag = '버블바다'
  await page.goto(BASE + '/games/bubble?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__bubble?.S.progress)
  await page.evaluate(() => { window.__bubble.S.settings.seenDemo = true })
  await sleep(300)
  // 버튼 소리 (처음 화면)
  for (const [sel, name] of [['#btn-settings', '설정'], ['#btn-rank', '랭킹']]) {
    const s0 = await snd()
    await page.locator(sel).click()
    await sleep(250)
    check(`[${tag}] 처음 화면 「${name}」 버튼 소리`, (await snd()) > s0)
    await page.keyboard.press('Escape').catch(() => {})
    await page.evaluate(() => { document.getElementById('overlay').innerHTML = ''; window.__bubble.nav('home') })
    await sleep(200)
  }
  let s0 = await snd()
  await page.locator('#btn-play').click()
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] 「모험 시작」 버튼 소리`, (await snd()) > s0)
  s0 = await snd()
  await page.locator('#goal-modal [data-close]').click()
  await sleep(200)
  check(`[${tag}] 안내 창 닫기(X) 소리`, (await snd()) > s0)
  await page.locator('#btn-play').click()
  await page.waitForSelector('#goal-modal')
  await page.locator('#btn-go').click()
  // 카운트다운 중 나가기 → 멈춤
  await page.waitForSelector('#scr-play.on #btn-pause')
  await sleep(250)
  await exitBtnOk(tag, '#btn-pause')
  await page.locator('#btn-pause').click()
  await dialogOk(tag)
  await sleep(2400)
  check(`[${tag}] 카운트다운 중 나가기 창 → 훈련이 시작되지 않고 멈춰 있음`, (await page.evaluate(() => window.__bubble.debugState()?.started)) === false)
  await page.locator('#btn-resume').click()
  await page.waitForFunction(() => window.__bubble.debugState()?.started, null, { timeout: 8000 })
  check(`[${tag}] 계속하기 → 훈련 시작`, true)
  // 휴대폰 뒤로 가기
  await page.goBack()
  await sleep(400)
  check(`[${tag}] 뒤로 가기 → 튕기지 않고 나가기 창`, (await visible('#pause-modal')) && page.url().includes('/games/bubble'))
  check(`[${tag}] 나가기 창이 떠 있는 동안 멈춤`, (await page.evaluate(() => window.__bubble.debugState()?.paused)) === true)
  await page.goBack()
  await sleep(400)
  check(`[${tag}] 한 번 더 뒤로 가기 → 창 닫히고 계속`, !(await visible('#pause-modal')) && (await page.evaluate(() => window.__bubble.debugState()?.paused)) === false && page.url().includes('/games/bubble'))
  // 처음부터 다시
  await page.locator('#btn-pause').click()
  await page.locator('#btn-restart').click()
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] 처음부터 다시 → 시작 안내 창`, true)
  await page.locator('#btn-go').click()
  await page.waitForFunction(() => window.__bubble.debugState()?.started, null, { timeout: 8000 })
  await page.locator('#btn-pause').click()
  await page.locator('#btn-quit').click()
  await sleep(400)
  check(`[${tag}] 지도로 → 바다 지도`, (await page.locator('#scr-map.on').count()) === 1)
}

/* ============================================================ STROOP */
{
  const tag = 'STROOP'
  await page.goto(BASE + '/games/stroop?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__stroop?.S.progress)
  await sleep(300)
  let s0 = await snd()
  await page.locator('#btn-play').click()
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] 처음 화면 시작 버튼 소리`, (await snd()) > s0)
  await page.locator('#btn-go').click()
  await page.waitForSelector('#tutorial-modal')
  await page.locator('#btn-skip').click()
  await page.waitForSelector('#scr-play.on #p-pause', { timeout: 10000 })
  await exitBtnOk(tag, '#p-pause')
  await page.waitForFunction(() => window.__stroop.debugState()?.accepting, null, { timeout: 10000 })
  await page.goBack()
  await sleep(400)
  check(`[${tag}] 뒤로 가기 → 나가기 창`, (await visible('#pause-modal')) && page.url().includes('/games/stroop'))
  await dialogOk(tag)
  await page.locator('#btn-resume').click()
  await page.waitForFunction(() => window.__stroop.debugState()?.accepting, null, { timeout: 8000 })
  check(`[${tag}] 계속하기 → 문제 다시 받음`, true)
  await page.locator('#p-pause').click()
  await page.locator('#btn-quit').click()
  await sleep(400)
  check(`[${tag}] 단계 지도로 → 월드 지도`, (await page.locator('#scr-world.on').count()) === 1)
}

/* ============================================================ 기억의 마을 */
{
  const tag = '기억의 마을'
  await page.goto(BASE + '/games/memory?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__memory?.S.progress)
  await sleep(300)
  let s0 = await snd()
  await page.locator('#btn-play').click()
  await page.waitForSelector('#goal-modal')
  check(`[${tag}] 처음 화면 시작 버튼 소리`, (await snd()) > s0)
  await page.locator('#btn-go').click()
  const skip = page.locator('#btn-skip')
  if (await skip.isVisible().catch(() => false)) await skip.click()
  await page.waitForSelector('#scr-play.on #btn-pause', { timeout: 10000 })
  await exitBtnOk(tag, '#btn-pause')
  await page.locator('#btn-pause').click()
  await dialogOk(tag)
  check(`[${tag}] 기록 안 됨 경고`, (await page.textContent('#pause-modal')).includes('기록되지 않아요'))
  await page.locator('#btn-resume').click()
  await sleep(300)
  await page.goBack()
  await sleep(400)
  check(`[${tag}] 뒤로 가기 → 나가기 창`, (await visible('#pause-modal')) && page.url().includes('/games/memory'))
  await page.locator('#btn-quit').click()
  await sleep(400)
  check(`[${tag}] 마을 지도로`, (await page.locator('#scr-map.on').count()) === 1)
}

/* ============================================================ BLOCK FLOW */
{
  const tag = 'BLOCK FLOW'
  await page.goto(BASE + '/games/block-flow', { waitUntil: 'networkidle' })
  await sleep(600)
  await page.evaluate(() => localStorage.setItem('bt:tutorial', JSON.stringify({ done: true })))
  await page.tap('.mode-tab[data-mode="practice"]')
  await page.tap('#btn-start')
  await sleep(700)
  await exitBtnOk(tag, '#btn-home')
  await page.evaluate(() => { const bt = window.__bt; for (let s = 0; s < 3; s++) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (bt.canPlace(s, r, c)) { bt.place(s, r, c); return } })
  await sleep(200)
  const score = await page.evaluate(() => window.__bt.game.score)
  await page.tap('#btn-home')
  await dialogOk(tag)
  check(`[${tag}] 저장 안내 문구`, (await page.textContent('#pause-modal')).includes('저장'))
  await page.tap('#btn-resume')
  await sleep(200)
  check(`[${tag}] 계속하기 → 같은 훈련`, (await page.evaluate(() => window.__bt.game.score)) === score && (await page.locator('#app.in-game').count()) === 1)
  await page.goBack()
  await sleep(400)
  check(`[${tag}] 뒤로 가기 → 나가기 창`, (await visible('#pause-modal')) && page.url().includes('/games/block-flow'))
  await page.tap('#btn-quit')
  await sleep(400)
  check(`[${tag}] 훈련 처음 화면 + 이어서 하기`, (await visible('#btn-continue')))
  // 결과 화면 나가기 줄
  await page.tap('#btn-continue')
  await sleep(400)
  await page.evaluate(() => { let n = 0; while (!window.__bt.game.over && n++ < 3000) { let done = false; for (let s = 0; s < 3 && !done; s++) for (let r = 0; r < 8 && !done; r++) for (let c = 0; c < 8 && !done; c++) if (window.__bt.canPlace(s, r, c)) { window.__bt.place(s, r, c); done = true } if (!done) break } })
  await page.waitForSelector('#result.show', { timeout: 8000 }).catch(() => {})
  await sleep(900)
  check(`[${tag}] 결과 화면: 트레이닝센터 메인 버튼`, (await visible('#btn-portal-res')) && (await page.getAttribute('#btn-portal-res', 'href')) === '/')
  // 메인으로 실제 이동
  await Promise.all([page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 10000 }).catch(() => {}), page.tap('#btn-portal-res')])
  await page.waitForLoadState('networkidle')
  check(`[${tag}] 트레이닝센터 메인으로 이동`, new URL(page.url()).pathname === '/')
}

/* ============================================================ 결과 화면 나가기 줄 (버블바다 1단계 끝까지) */
{
  const tag = '버블바다 결과'
  await page.goto(BASE + '/games/bubble?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__bubble?.S.progress)
  await page.evaluate(() => window.__bubble.openStage(1))
  await page.waitForSelector('#goal-modal')
  await page.locator('#btn-go').click()
  await page.waitForFunction(() => window.__bubble.debugState()?.started, null, { timeout: 15000 })
  // 남은 횟수를 0으로 → 결과 화면
  await page.evaluate(() => { const d = window.__bubble.debugState(); return d })
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(() => !!document.querySelector('#scr-result.on'))
    if (done) break
    const st = await page.evaluate(() => { const d = window.__bubble.debugState(); return d && { best: d.best, centers: d.centers, ended: d.ended } })
    if (!st || !st.best || st.ended) { await sleep(400); continue }
    const pts = st.best.map((k) => st.centers[k])
    await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down()
    for (const p of pts.slice(1)) { await page.mouse.move(p[0], p[1], { steps: 4 }); await sleep(30) }
    await page.mouse.up()
    await sleep(700)
  }
  await page.waitForSelector('#scr-result.on #bt-exitrow', { timeout: 20000 }).catch(() => {})
  check(`[${tag}] 결과 화면 아래 나가기 줄 (지도/처음 화면 + 트레이닝센터 메인)`, (await visible('#bt-exitrow')) && (await visible('#btn-portal-res')))
  check(`[${tag}] 나가기 줄이 화면 안에 보임`, await inView('#bt-exitrow'))
  await page.screenshot({ path: 'screenshots/exit_bubble_result.png' })
}

check('JS 오류 없음', errors.length === 0, errors.join(' | '))
console.log(`\n${pass}/${pass + fail} passed (${DEV})`)
await b.close()
process.exit(fail ? 1 : 0)
