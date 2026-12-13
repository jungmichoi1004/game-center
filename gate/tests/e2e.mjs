// 불사의 문 0단계 — 모바일 에뮬레이터 검증(샌드박스 headless Chromium, 소프트웨어 GPU).
// 실기기 fps 와 다르다. 화면 구성·흐름·오류만 확인한다.
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3100/'
const OUT = '/home/user/gate-src/shots'
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
for (const [name, dev] of [['iphone13', devices['iPhone 13']], ['galaxyS9', devices['Galaxy S9+']], ['small360', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } }]]) {
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const t0 = Date.now()
  await page.goto(BASE, { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 30000 })
  const loadMs = Date.now() - t0
  ok(true, `${name}: 자원 로딩 완료 ${loadMs}ms (로컬)`)
  await page.screenshot({ path: `${OUT}/${name}_1_title.png` })
  const startBtn = await page.locator('#btn-start').boundingBox()
  ok(startBtn.height >= 56, `${name}: 시작 버튼 높이 ${Math.round(startBtn.height)}px ≥ 56`)
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
  await page.waitForTimeout(3500)
  const st = await page.evaluate(() => ({ dist: window.__gow.world.distance, walking: window.__gow.world.walking, clip: window.__gow.world.player.clip, frame: window.__gow.world.player.frame, stats: window.__gow.world.stats(), audio: document.querySelector('#hud') && 1 }))
  ok(st.walking && st.dist > 1, `${name}: 자동 걷기 중 (이동 ${st.dist.toFixed(1)}m)`)
  ok(st.stats.calls > 5 && st.stats.calls < 80, `${name}: draw call ${st.stats.calls} (<80)`)
  await page.screenshot({ path: `${OUT}/${name}_2_walk.png` })
  // 합장
  await page.tap('#btn-hapjang')
  await page.waitForTimeout(1200)
  const h = await page.evaluate(() => ({ clip: window.__gow.world.player.clip, speed: window.__gow.world.speed }))
  ok(h.clip === 'hapjang', `${name}: 합장 동작 재생 (clip=${h.clip}, speed=${h.speed.toFixed(2)})`)
  await page.screenshot({ path: `${OUT}/${name}_3_hapjang.png` })
  await page.waitForFunction(() => window.__gow.world.player.clip === 'walk', null, { timeout: 15000 })
  ok(true, `${name}: 합장 끝나고 다시 걷기`)
  // 좌우 이동
  await page.tap('#btn-right'); await page.waitForTimeout(700)
  const x = await page.evaluate(() => window.__gow.world.x)
  ok(x > 0.8, `${name}: 오른쪽 이동 x=${x.toFixed(2)}`)
  // 멈추기
  await page.tap('#btn-walk'); await page.waitForTimeout(1500)
  const s2 = await page.evaluate(() => window.__gow.world.speed)
  ok(s2 < 0.05, `${name}: 멈추기 speed=${s2.toFixed(3)}`)
  // 연꽃 줍기(연꽃 위치로 강제 이동시켜 판정만 확인)
  await page.evaluate(() => { const w = window.__gow.world; w.walking = true; w.targetX = 0 })
  const got = await page.evaluate(async () => {
    const w = window.__gow.world; const l = w['lotus']
    w.targetX = l.position.x; w.x = l.position.x; w.z = l.position.z + 0.3
    await new Promise(r => setTimeout(r, 400)); return w.lotusCount
  })
  ok(got >= 1, `${name}: 연꽃 줍기 lotusCount=${got}`)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/${name}_4_lotus.png` })
  // 설정 시트
  await page.tap('#btn-settings'); await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${name}_5_settings.png` })
  await page.tap('#quality button[data-q="low"]'); await page.waitForTimeout(300)
  const low = await page.evaluate(() => window.__gow.world.tier)
  ok(low === 'low', `${name}: 화질 낮음 전환 tier=${low}`)
  await page.tap('#btn-close-settings')
  // 버튼이 화면 안 & 겹치지 않음
  const boxes = await page.evaluate(() => ['btn-left', 'btn-walk', 'btn-hapjang', 'btn-right', 'btn-settings', 'lotus-chip', 'world-name'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { id, l: r.left, r: r.right, t: r.top, b: r.bottom } }))
  const vw = page.viewportSize().width
  ok(boxes.every(b => b.l >= 0 && b.r <= vw + 0.5), `${name}: 모든 버튼 화면 안 (폭 ${vw})`)
  const ctrl = boxes.slice(0, 4); let overlap = false
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (ctrl[i].l < ctrl[j].r && ctrl[j].l < ctrl[i].r && ctrl[i].t < ctrl[j].b && ctrl[j].t < ctrl[i].b) overlap = true
  ok(!overlap, `${name}: 하단 버튼 겹침 없음`)
  ok(ctrl.every(b => b.b - b.t >= 56), `${name}: 하단 버튼 높이 ≥ 56px`)
  ok(errors.length === 0, `${name}: 콘솔 오류 없음 ${errors.length ? JSON.stringify(errors.slice(0, 3)) : ''}`)
  await ctx.close()
}
await browser.close()
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
