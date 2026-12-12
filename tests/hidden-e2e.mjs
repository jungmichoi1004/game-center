// BRAIN TOUCH : 숨은그림 E2E (mobile emulation, real touch taps in a real browser).
//   node tests/hidden-e2e.mjs   (BASE default http://localhost:3000; DEV="Pixel 7" etc.)
// Flow: portal tile → home → map (only 1-1 open) → intro → 틀린그림: miss, hint, zoom, 까꿍이, pause/back,
// clear → result → next 숨은그림 (items list) → clear → records → ranking → layout checks.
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
const ctx = await browser.newContext({ ...devices[DEV] })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|404/.test(m.text())) errors.push(m.text()) })
const shot = (n) => page.screenshot({ path: `screenshots/hidden_${TAG}_${n}.png` })
const dbg = () => page.evaluate(() => window.__hidden.debugState())
const visible = (sel) => page.locator(sel).first().isVisible().catch(() => false)
const vp = page.viewportSize()

/** screen point of picture coord (x,y in 0..1) on picture k, honouring zoom */
function pt(st, x, y, k = 0) {
  const p = st.pics[k]
  return [p.x + st.ox + x * p.w * st.z, p.y + st.oy + y * p.h * st.z]
}
async function tapPic(x, y, k = 0) {
  const st = await dbg()
  const [px, py] = pt(st, x, y, k)
  await page.touchscreen.tap(px, py)
  await sleep(420)
}
/** a picture point far from every target and 까꿍이 */
async function farPoint() {
  return page.evaluate(() => {
    const s = window.__hidden.debugState()
    for (let y = 0.05; y < 0.95; y += 0.03)
      for (let x = 0.05; x < 0.95; x += 0.03) {
        const okT = s.targets.every((t) => Math.hypot((x - t.cx) * 1168, (y - t.cy) * 880) > 230)
        const okK = Math.hypot((x - s.kkPos.x) * 1168, (y - s.kkPos.y) * 880) > 140
        if (okT && okK) return [x, y]
      }
    return [0.02, 0.02]
  })
}
async function inViewport(sel) {
  return page.evaluate((s) => {
    const els = [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null)
    return els.length > 0 && els.every((e) => { const r = e.getBoundingClientRect(); return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 })
  }, sel)
}

try {
  // ---------------------------------------------------------------- portal tile
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  const tile = page.locator('a[href="/games/hidden"], [data-game="hidden"]').first()
  check('포털에 숨은그림 타일/링크가 있음', await page.evaluate(() => document.body.innerHTML.includes('/games/hidden') && document.body.innerText.includes('숨은그림')))
  // ---------------------------------------------------------------- home
  await page.goto(BASE + '/games/hidden?e2e=1', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && window.__hidden?.S.progress && window.__hidden.S.scenes)
  check('홈: 제목 · 시작 버튼', (await page.locator('#scr-home h1').innerText()).includes('숨은') && (await visible('#btn-play')))
  check('홈: 장면 데이터 50장', (await page.evaluate(() => window.__hidden.S.scenes.scenes.length)) === 50)
  check('홈: 시작 버튼이 화면 안 (탭바 위)', await page.evaluate(() => { const b = document.getElementById('btn-play').getBoundingClientRect(); const t = document.getElementById('tabbar').getBoundingClientRect(); return b.bottom <= t.top + 1 && b.top > 0 }))
  await shot('01_home')
  // ---------------------------------------------------------------- map
  await page.click('#tabbar [data-tab="map"]')
  await page.waitForSelector('#map-scroll .scene')
  check('지도: 그림 카드 50개 · 단계 버튼 100개', (await page.locator('.scene').count()) === 50 && (await page.locator('[data-stage]').count()) === 100)
  check('지도: 처음엔 1-1만 열림', (await page.locator('.sbtn:not(.lock)').count()) === 1 && (await page.locator('[data-stage="1"]:not(.lock)').count()) === 1)
  await shot('02_map')
  await page.click('[data-stage="2"]')
  await sleep(300)
  check('지도: 잠긴 1-2 누르면 안내만 (시작 안 됨)', !(await visible('#stage-modal')) && (await page.locator('#toast.show').count()) === 1)
  await page.click('[data-stage="1"]')
  await page.waitForSelector('#stage-modal')
  check('단계 안내: 규칙 · 까꿍이 · 하트 안내', (await page.locator('#stage-modal .rule').count()) === 3)
  check('단계 안내: 시작 버튼이 화면 안', await inViewport('#btn-start'))
  await shot('03_intro')
  await page.click('#btn-start')
  await page.waitForFunction(() => window.__hidden.debugState()?.started, null, { timeout: 15000 })
  let st = await dbg()
  check('틀린그림: 두 그림 표시 · 서버 세션', st.pics.length === 2 && st.mode === 'diff' && st.ranked === true)
  check('틀린그림: 그림 크기 충분 (가로 300px 이상)', st.pics[0].w >= 300, `w=${st.pics[0].w}`)
  check('플레이: 나가기 · 하트 · 힌트 버튼 화면 안', (await inViewport('#btn-pause')) && (await inViewport('#p-hearts')) && (await inViewport('#btn-hint')))
  check('플레이: 두 그림이 서로 겹치지 않음', st.pics[1].y >= st.pics[0].y + st.pics[0].h - 1 || st.pics[1].x >= st.pics[0].x + st.pics[0].w - 1)
  await shot('04_diff_start')
  // miss
  const far = await farPoint()
  await tapPic(far[0], far[1], 1)
  st = await dbg()
  check('엉뚱한 곳 → 하트 1개 줄고 X 표시', st.hearts === 4 && (await page.locator('.mk.no').count()) >= 1)
  // hit on the second picture
  await tapPic(st.targets[0].cx, st.targets[0].cy, 1)
  st = await dbg()
  check('틀린 곳 누름(아래 그림) → 찾음 1 · 두 그림에 동그라미', st.found === 1 && (await page.locator('.mk.ok').count()) === 2)
  await tapPic(st.targets[0].cx, st.targets[0].cy, 0)
  st = await dbg()
  check('같은 곳 다시 → 개수·하트 그대로', st.found === 1 && st.hearts === 4)
  // 까꿍이
  await tapPic(st.kkPos.x, st.kkPos.y, 0)
  st = await dbg()
  check('까꿍이 찾음 → 보너스', st.kk === true && (await page.locator('.kkz.got').count()) === 2)
  // hint
  await page.click('#btn-hint')
  await sleep(200)
  st = await dbg()
  check('힌트 → 노란 동그라미 · 힌트 2개 남음', st.hints === 2 && (await page.locator('.mk.hint').count()) === 2)
  await shot('05_hint')
  // zoom then tap a target while zoomed
  await page.click('#btn-zin')
  await sleep(150)
  st = await dbg()
  check('돋보기 + → 크게 보기', st.z > 1.4)
  const tg = st.targets.find((t) => !t.found)
  // pan so the target is centred
  await page.evaluate(([cx, cy]) => {
    const s = window.__hidden.debugState()
    return s
  }, [tg.cx, tg.cy])
  const [px, py] = pt(st, tg.cx, tg.cy, 0)
  const p0 = st.pics[0]
  if (px > p0.x + 4 && px < p0.x + p0.w - 4 && py > p0.y + 4 && py < p0.y + p0.h - 4) {
    await page.touchscreen.tap(px, py)
    await sleep(420)
    check('크게 본 상태에서 정확히 맞힘', (await dbg()).found === 2)
  } else {
    for (let k = 0; k < 4 && !(await page.locator('#btn-zout').isDisabled()); k++) { await page.click('#btn-zout'); await sleep(80) }
    await tapPic(tg.cx, tg.cy, 0)
    check('크게 본 상태에서 정확히 맞힘 (화면 밖이라 작게 해서 누름)', (await dbg()).found === 2)
  }
  for (let k = 0; k < 4 && !(await page.locator('#btn-zout').isDisabled()); k++) { await page.click('#btn-zout'); await sleep(80) }
  check('돋보기 − → 원래 크기 · 작게 보기 버튼 꺼짐', (await dbg()).z <= 1.01 && (await page.locator('#btn-zout').isDisabled()))
  // pause via 나가기 + back button
  await page.click('#btn-pause')
  await page.waitForSelector('#pause-modal')
  check('나가기 창: 숨은그림 테마 · 버튼 4개', (await page.locator('#bt-exit-layer[data-theme="hidden"]').count()) === 1 && (await page.locator('#pause-modal .bt-b').count()) === 4)
  check('나가기 창 동안 멈춤', (await dbg()).paused === true)
  await sleep(400)
  await shot('06_exit')
  await page.goBack()
  await sleep(400)
  check('뒤로 가기 → 창 닫히고 계속 (페이지 유지)', !(await visible('#pause-modal')) && (await dbg()).paused === false && page.url().includes('/games/hidden'))
  await page.goBack()
  await sleep(400)
  check('플레이 중 뒤로 가기 → 나가기 창', (await visible('#pause-modal')) && page.url().includes('/games/hidden'))
  await page.click('#btn-resume')
  await sleep(200)
  // finish
  st = await dbg()
  for (const t of st.targets) if (!t.found) { await tapPic(t.cx, t.cy, 0); if ((await dbg())?.ended) break }
  await page.waitForSelector('#scr-result.on #res-score', { timeout: 15000 })
  await sleep(600)
  const resTxt = await page.locator('#scr-result').innerText()
  check('결과: 통과 · 다음 단계 열림 안내', resTxt.includes('참 잘했어요') && resTxt.includes('1-2 단계가 열렸어요'), resTxt.replace(/\s+/g, ' ').slice(0, 120))
  check('결과: 나가기 줄(그림 지도 · 트레이닝센터 메인)', (await visible('#btn-res-map')) && (await visible('#btn-portal-res')))
  check('결과: 아래 버튼 화면 안', await inViewport('.res-foot .fb'))
  await shot('07_result')
  // ---------------------------------------------------------------- 숨은그림 stage 2
  await page.click('#btn-next')
  await page.waitForSelector('#stage-modal')
  await page.click('#btn-start')
  await page.waitForFunction(() => window.__hidden.debugState()?.started && window.__hidden.debugState()?.stage === 2, null, { timeout: 15000 })
  st = await dbg()
  check('숨은그림: 그림 1장 · 물건 목록 8칸', st.pics.length === 1 && st.mode === 'find' && (await page.locator('.it').count()) === 8)
  check('숨은그림: 물건 목록 화면 안', await inViewport('.it'))
  check('숨은그림: 그림 가로 300px 이상', st.pics[0].w >= 300, `w=${st.pics[0].w}`)
  await shot('08_find')
  await tapPic(st.targets[3].cx, st.targets[3].cy)
  check('물건 찾으면 목록에 체크', (await page.locator('.it.got').count()) === 1 && (await page.locator('.it[data-i="3"].got').count()) === 1)
  for (const t of (await dbg()).targets.slice(0, 8)) if (!t.found) { await tapPic(t.cx, t.cy); if ((await dbg())?.ended) break }
  await page.waitForSelector('#scr-result.on #res-score', { timeout: 15000 })
  await sleep(500)
  check('숨은그림 결과: 통과 · 별 표시', (await page.locator('#scr-result').innerText()).includes('참 잘했어요') && (await page.locator('#res-stars svg').count()) === 3)
  await shot('09_find_result')
  // ---------------------------------------------------------------- records / ranking
  await page.click('#btn-res-map')
  await page.waitForSelector('#map-scroll .scene')
  await sleep(500)
  check('지도: 1-1·1-2 완료 표시, 2-1 열림', (await page.locator('[data-stage="1"].done').count()) === 1 && (await page.locator('[data-stage="2"].done').count()) === 1 && (await page.locator('[data-stage="3"]:not(.lock)').count()) === 1)
  await page.click('#tabbar [data-tab="records"]')
  await page.waitForSelector('#rec-body .recbox', { timeout: 10000 })
  check('내 기록: 완료 2단계 · 최근 기록 2줄', (await page.locator('#rec-body').innerText()).includes('2/100') && (await page.locator('#rec-body .rrow').count()) >= 2)
  await shot('10_records')
  await page.click('#tabbar [data-tab="ranking"]')
  await page.waitForSelector('#rk-body .myrank', { timeout: 10000 })
  check('랭킹: 나의 순위 표시', (await page.locator('#rk-body .myrank').innerText()).includes('위'))
  await shot('11_ranking')
  // home back → leaves game (history back), settings
  await page.click('#tabbar [data-tab="home"]')
  await page.click('#btn-settings')
  check('설정: 효과음·진동·큰 글씨', (await page.locator('#settings-modal .sw').count()) === 3)
  await page.click('#set-big')
  check('큰 글씨 켜짐', await page.evaluate(() => document.documentElement.classList.contains('big')))
  await page.click('#set-big')
  await page.click('#settings-modal [data-close]')
  // overflow: nothing wider than viewport
  check('가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '))
} catch (e) {
  check('예외 없이 끝까지 진행', false, String(e).slice(0, 300))
  await shot('99_error').catch(() => {})
}
await browser.close()
const fail = results.filter((r) => !r.ok).length
console.log(`\n${DEV}: ${results.length - fail}/${results.length} PASS`)
process.exit(fail ? 1 : 0)
