// 포켓명상 E2E (모의 기기, 실제 브라우저 2개로 서로 다른 회원). 샌드박스 에뮬레이터 결과이며 실기기 확인이 아니다.
//   node tests/meditation-e2e.mjs      (BASE 기본 http://localhost:3000, DEV="iPhone SE" 등)
// 순서: ① 고르기·인원 ② 두 사람 함께(합류는 들이쉬기 순간, 같은 단계·0.2초 이내) ③ 혼자 안내 ④ 4-7-8 세트·쉼(?speed)
//       ⑤ 레이아웃(가로 넘침·글자 18px·버튼 56px) ⑥ 움직임 줄이기 ⑦ JS 오류 0
import { chromium, devices } from 'playwright'
import { mkdirSync } from 'node:fs'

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
const errors = []
async function newUser(opts = {}) {
  const ctx = await browser.newContext({ ...devices[DEV], ...opts })
  await ctx.addInitScript(() => { try { localStorage.setItem('pm:seenSafety', '1'); localStorage.setItem('pm:seenWake', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|404|Failed to load resource/.test(m.text())) errors.push(m.text()) })
  return { ctx, page }
}
const open = async (page, q = '') => {
  await page.goto(`${BASE}/games/meditation?e2e=1${q}`, { waitUntil: 'load' })
  await page.waitForSelector('html[data-ready="1"]', { timeout: 15000 })
  await page.waitForSelector('#pm-cards .pm-card')
}
const snap = (page) => page.evaluate(() => window.__pm.snapshot())
const faces = (page) => page.evaluate(() => [...document.querySelectorAll('#pm-people .pm-person:not(.me)')].filter((e) => !e.classList.contains('leaving')).map((e) => e.querySelector('.pm-nm').textContent))

/* ---------------------------------------------------------------- ① 고르기 */
const A = await newUser()
const B = await newUser()
await open(A.page)
check('고르기: 카드 4장 (박스→한숨→벌→4-7-8 순서)', JSON.stringify(await A.page.$$eval('.pm-card', (c) => c.map((x) => x.dataset.p))) === JSON.stringify(['box', 'sigh', 'bhramari', 'breathing_478']))
check('고르기: 4-7-8 카드에 「7분 42초」', (await A.page.textContent('#card-breathing_478')).includes('7분 42초'))
check('고르기: 박스 카드에 「5분」과 인원 문구', /5분/.test(await A.page.textContent('#card-box')) && /먼저 시작해 보세요|함께 숨쉬고/.test(await A.page.textContent('#card-box')))
check('고르기: 논문 근거 버튼', (await A.page.textContent('.pm-ev')).includes('Balban'))
await A.page.screenshot({ path: `screenshots/meditation_${TAG}_01_pick.png` })

/* ---------------------------------------------------------------- ② 두 사람 */
// 개발 미리보기 빠른 시계(8배): 박스 한 숨 16초 → 2초. 합류·동기 로직은 같고 시험이 빨라진다.
const SP = 8
await open(A.page, `&speed=${SP}&program=box`)
await A.page.click('#btn-ready-go')
await sleep(1500)
check('시작: 숨쉬기 화면, 혼자일 때 「지금은 혼자」 안내와 빈 방석', (await A.page.isVisible('.pm-alone-note')) && (await A.page.isVisible('.pm-seats')) && (await A.page.textContent('#pm-together')).includes('혼자'))
await A.page.screenshot({ path: `screenshots/meditation_${TAG}_02_alone.png` })
const tB0 = Date.now()
await open(B.page, `&speed=${SP}&program=box`)
await B.page.click('#btn-ready-go')
const nickB = await B.page.evaluate(() => window.__pm.S.profile.nickname)
const nickA = await A.page.evaluate(() => window.__pm.S.profile.nickname)
// A 화면에 B 얼굴이 나타나는 순간 감시: 나타난 시점의 방 숨 단계가 「들이쉬기 시작」이어야 한다
await A.page.evaluate(() => {
  window.__appear = null
  const host = document.getElementById('pm-people')
  const mo = new MutationObserver(() => {
    if (window.__appear) return
    if (host.querySelector('.pm-person:not(.me)')) {
      const r = window.__pm.run
      const ph = window.__pm.phaseAt(r.p, window.__pm.serverNow())
      window.__appear = { index: ph.index, into: ph.into, ms: ph.phase.ms, real: Date.now() }
    }
  })
  mo.observe(host, { childList: true, subtree: true })
})
let seenA = null, seenB = null
for (let i = 0; i < 160 && !(seenA && seenB); i++) {
  if (!seenA && (await faces(A.page)).includes(nickB)) seenA = Date.now() - tB0
  if (!seenB && (await faces(B.page)).includes(nickA)) seenB = Date.now() - tB0
  await sleep(100)
}
check('두 사람: A 화면에 B 얼굴(대화명)이 6초 안에 나타남', !!seenA && seenA <= 6000, seenA ? `B 시작 후 ${(seenA / 1000).toFixed(1)}초` : '')
check('두 사람: B 화면에 A 얼굴이 6초 안에 나타남', !!seenB && seenB <= 6000, seenB ? `B 시작 후 ${(seenB / 1000).toFixed(1)}초` : '')
const ap = await A.page.evaluate(() => window.__appear)
// 한 숨(2초 가상 16초) 안에서 들이쉬기 시작 직후에 나타나야 함 (가상 시간 기준 0.6초 이내)
check('합류 연출: B 얼굴은 「들이쉬기 시작 순간」에 나타남', ap && ap.index === 0 && ap.into < 700, ap ? `단계 ${ap.index}, 들이쉬기 ${Math.round(ap.into)}ms 지점(가상)` : '')
check('인원 표시: 「함께 2명」', (await A.page.textContent('#pm-together')).includes('함께 2명'))
await A.page.screenshot({ path: `screenshots/meditation_${TAG}_03_together_A.png` })
await B.page.screenshot({ path: `screenshots/meditation_${TAG}_03_together_B.png` })
// 같은 순간에 두 화면의 단계·시간 비교
let maxDiff = 0, sameStage = 0, N = 40
for (let i = 0; i < N; i++) {
  const [a, b] = await Promise.all([
    A.page.evaluate(() => { const r = window.__pm.run; const t = window.__pm.serverNow(); return { t, k: window.__pm.phaseAt(r.p, t).index, s: window.__pm.snapshot() } }),
    B.page.evaluate(() => { const r = window.__pm.run; const t = window.__pm.serverNow(); return { t, k: window.__pm.phaseAt(r.p, t).index, s: window.__pm.snapshot() } }),
  ])
  maxDiff = Math.max(maxDiff, Math.abs(a.t - b.t) / SP) // 빠른 시계 → 실제 ms 로 환산
  if (a.s && b.s && a.s.label === b.s.label) sameStage++
  await sleep(97)
}
check('같은 순간 두 화면의 단계 글이 같음', sameStage >= N - 3, `${sameStage}/${N} (경계 순간 오차 허용 3)`)
check('두 기기 서버 시계 차이 0.2초 이내', maxDiff <= 200, `최대 ${maxDiff.toFixed(0)}ms (실제 시간 환산)`)
// 방 인원 카드: 고르기에서 「지금 n명」
const C = await newUser()
await open(C.page)
await C.page.waitForFunction(() => /지금 2명이 함께/.test(document.querySelector('#card-box .pm-room').textContent), null, { timeout: 8000 }).catch(() => {})
const roomTxt = await C.page.textContent('#card-box .pm-room')
check('고르기 인원: 박스 방 2명', /지금 2명이 함께 숨쉬고 있어요/.test(roomTxt), roomTxt)
check('고르기 인원: 다른 방은 「먼저 시작해 보세요」', /먼저 시작해 보세요/.test(await C.page.textContent('#card-sigh .pm-room')))
await C.ctx.close()

// B 가 나가면 A 에서 사라짐
await B.page.click('#pm-quit')
await B.page.click('#btn-stop')
await B.page.waitForSelector('#scr-end.on')
check('그만하기: 「잘하셨어요」가 아닌 짧은 시간 표시 (실패 표현 없음)', !/실패|못했/.test(await B.page.textContent('#scr-end')) && /함께했어요/.test(await B.page.textContent('#scr-end')), (await B.page.textContent('.pm-end1')).trim())
await B.page.screenshot({ path: `screenshots/meditation_${TAG}_04_end.png` })
let gone = false
for (let i = 0; i < 120 && !gone; i++) { gone = !(await faces(A.page)).includes(nickB); await sleep(100) }
check('나가면 A 화면에서 B 얼굴이 사라짐', gone)

/* ---------------------------------------------------------------- ⑤ 레이아웃 */
async function layout(page, label) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const over = document.documentElement.scrollWidth > vw + 1
    const small = []
    const walker = document.querySelectorAll('.scr.on *, #overlay *')
    for (const el of walker) {
      if (!el.childNodes.length) continue
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (!hasText) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      if (parseFloat(cs.fontSize) < 17.99) small.push(el.className + ':' + parseFloat(cs.fontSize))
    }
    const btns = [...document.querySelectorAll('.scr.on button, #overlay button')].filter((b) => b.getBoundingClientRect().width).map((b) => ({ id: b.id || b.className, h: Math.round(b.getBoundingClientRect().height) })).filter((b) => b.h < 55)
    return { over, small, btns }
  })
  check(`${label}: 가로 넘침 없음`, !r.over)
  check(`${label}: 글자 18px 이상`, r.small.length === 0, r.small.slice(0, 4).join(', '))
  check(`${label}: 버튼 높이 56px 이상`, r.btns.length === 0, JSON.stringify(r.btns.slice(0, 4)))
}
await layout(A.page, '숨쉬기 화면')
const labSize = await A.page.$eval('#pm-label', (e) => parseFloat(getComputedStyle(e).fontSize))
check('단계 글 40px 이상', labSize >= 40, labSize + 'px')
await A.page.click('#pm-quit')
check('그만하기 확인 창 「지금 그만할까요?」', /지금 그만할까요/.test(await A.page.textContent('#overlay')))
await layout(A.page, '그만하기 창')
await A.page.click('#btn-keep')
await A.page.click('#pm-quit'); await A.page.click('#btn-stop')
await A.page.waitForSelector('#scr-end.on')
await layout(A.page, '마침 화면')
await A.page.click('#btn-end')
await A.page.waitForSelector('#scr-pick.on')
await layout(A.page, '고르기 화면')
await A.page.click('.pm-ev')
check('근거 창: 논문 표기와 안내 문구', /Cell Reports Medicine/.test(await A.page.textContent('#overlay')) && /의학적 진단·치료를 대신하지 않습니다/.test(await A.page.textContent('#overlay')))
await A.page.screenshot({ path: `screenshots/meditation_${TAG}_05_evidence.png` })
await A.page.click('#overlay [data-close]')

/* ---------------------------------------------------------------- ④ 4-7-8 세트·쉼 */
await open(A.page, '&speed=20')
await A.page.click('#card-breathing_478')
const kinds = []
const sets = new Set()
let sawPrep = false, sawRestText = false
const t0 = Date.now()
while (Date.now() - t0 < 60000) {
  const s = await snap(A.page).catch(() => null)
  if (s) {
    if (!kinds.length || kinds[kinds.length - 1] !== s.kind) kinds.push(s.kind)
    if (s.meta) sets.add(s.meta.split(' · ')[0])
    if (s.kind === 'before' && /후~/.test(s.sub || '')) sawPrep = true
    if (s.kind === 'rest' && /쉬는 중/.test(s.meta || '')) sawRestText = true
  }
  if (await A.page.isVisible('#scr-end.on').catch(() => false)) break
  await sleep(60)
}
console.log('  4-7-8 흐름:', kinds.join(' → '))
check('4-7-8: 시작 전 「입으로 후~ 끝까지 내쉬세요」 준비 동작', sawPrep)
check('4-7-8: 숨 → 쉼 → 다시 준비 → 숨 → 쉼 → 다시 준비 → 숨 (3세트)', kinds.join(',') === ['before', 'breath', 'rest', 'rejoin', 'breath', 'rest', 'rejoin', 'breath'].join(','), kinds.join('>'))
check('4-7-8: 「1세트·2세트·3세트」만 표시 (4세트 없음)', ['1세트', '2세트', '3세트'].every((x) => sets.has(x)) && ![...sets].some((x) => /^[4-9]세트/.test(x)), [...sets].join(','))
check('4-7-8: 쉬는 중 문구', sawRestText)
await A.page.waitForSelector('#scr-end.on', { timeout: 20000 }).then(() => check('4-7-8: 끝나면 마침 화면', true)).catch(() => check('4-7-8: 끝나면 마침 화면', false))
await A.page.screenshot({ path: `screenshots/meditation_${TAG}_06_end478.png` })

/* ---------------------------------------------------------------- ⑥ 움직임 줄이기 */
const R = await newUser({ reducedMotion: 'reduce' })
await open(R.page, '&speed=4&program=bhramari')
await R.page.click('#btn-ready-go')
await sleep(3500)
const rip = await R.page.evaluate(() => [...document.querySelectorAll('.pm-ripple')].map((e) => getComputedStyle(e).display + '/' + getComputedStyle(e).animationName))
check('움직임 줄이기: 물결 원이 없음', rip.every((x) => x.startsWith('none')), rip.join(','))
check('움직임 줄이기: 동그라미 크기 변화는 그대로', (await snap(R.page)).scale > 0)
await R.ctx.close()

check('JS 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const bad = results.filter((r) => !r.ok)
console.log(`\n${DEV}: ${results.length - bad.length}/${results.length} 통과`)
process.exit(bad.length ? 1 : 0)
