// 불사의 문 v2 — 모바일 에뮬레이터 검증(샌드박스 headless Chromium, 소프트웨어 GPU).
// 실기기 fps 와 다르다. 화면 구성·흐름·오류·속도 일치(계산)만 확인한다.
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BANK = JSON.parse(fs.readFileSync(new URL('../content/w1.json', import.meta.url))).questions
const BASE = process.env.BASE || 'http://localhost:3100/'
const OUT = process.env.OUT || '/home/user/gate-src/shots2'; fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const answerPos = []
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
for (const [name, dev] of [['iphone13', devices['iPhone 13']], ['galaxyS9', devices['Galaxy S9+']], ['small360', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 640 } }]].filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n))) {
  const ctx = await browser.newContext({ ...dev })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'learn=0', { waitUntil: 'load' })   // v28 가르침이 끼어들지 않게(가르침은 tests/learn.mjs)
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
  // ── v15 첫 화면 메뉴: 세계지도(v26 10세계, 제1세계만 열림) · 수행일지 ──
  await page.tap('#m-map'); await page.waitForTimeout(400)
  const mp = await page.evaluate(() => ({ open: !document.getElementById('worldmap').classList.contains('hide'), n: document.querySelectorAll('#map-svg .node').length, info: document.getElementById('map-info').textContent }))
  ok(mp.open && mp.n === 10 && /알아차림의 숲/.test(mp.info), `${name}: 세계지도 10세계 (${mp.info.slice(0, 18)}…)`)
  await page.screenshot({ path: `${OUT}/${name}_0b_map.png` })
  await page.tap('#btn-close-map'); await page.waitForTimeout(200)
  await page.tap('#btn-journal'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.querySelectorAll('#journal-sum li').length >= 3), `${name}: 수행일지 열기`)
  await page.tap('#btn-close-journal'); await page.waitForTimeout(200)
  // ── v17 아이 고르기: 마지막 아이를 고르면 그 아이 그림을 따로 받아 그 아이로 출발 ──
  const picks = await page.evaluate(() => [...document.querySelectorAll('#char-pick .char')].map(b => b.dataset.id))
  ok(picks.length >= 1 && picks[0] === 'monk', `${name}: 아이 고르기 ${picks.length}명 (${picks.join(',')})`)
  const pick = picks[picks.length - 1]
  await page.tap(`#char-pick .char[data-id="${pick}"]`); await page.waitForTimeout(300)
  ok(await page.evaluate(id => document.querySelector(`#char-pick .char[data-id="${id}"]`).classList.contains('on') && localStorage.getItem('gow.char') === id, pick), `${name}: '${pick}' 고름 표시 + 기억`)
  await page.screenshot({ path: `${OUT}/${name}_0c_pick.png` })
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 15000 })
  await page.waitForTimeout(2500)
  const s0 = await page.evaluate(() => { const w = window.__gow.world; return { d: w.d, view: w.view, walking: w.walking, hint: document.getElementById('hint').classList.contains('show') } })
  ok(s0.d < 0.1 && !s0.walking && s0.view === 'third' && s0.hint, `${name}: 뒷모습으로 서서 출발 + 손가락 조작 안내 (d=${s0.d.toFixed(2)}m)`)
  await page.screenshot({ path: `${OUT}/${name}_1_start3rd.png` })
  // ── v42 왼쪽 아래 조이스틱: 기울이면 걷기, 끝까지 밀면 달리기, 옆으로 기울이면 돌며 걷기, 아래로 당기면 제자리 돌기, 떼면 멈춤 ──
  const vp = page.viewportSize()
  const sc = await page.evaluate(() => { const b = document.getElementById('stick').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })
  ok(sc.x < vp.width * 0.35 && sc.y > vp.height * 0.7, `${name}: 조이스틱이 왼쪽 아래에 늘 보임 (${sc.x.toFixed(0)},${sc.y.toFixed(0)})`)
  const W = () => page.evaluate(() => { const w = window.__gow.world; return { t: w.time, walking: w.walking, running: w.running, yaw: w.yaw, d: w.d, speed: w.speed, stick: document.getElementById('stick').classList.contains('show') } })
  const simWait = async s => { const t0 = (await W()).t; await page.waitForFunction(([t0, s]) => window.__gow.world.time > t0 + s, [t0, s], { timeout: 30000 }) }
  await page.mouse.move(sc.x, sc.y); await page.mouse.down()
  await page.mouse.move(sc.x, sc.y - 25, { steps: 3 }); await simWait(0.5)
  const c1 = await W()
  ok(c1.walking && !c1.running && c1.d > 0.05 && c1.stick, `${name}: 조금 기울이면 걷기 (d=${c1.d.toFixed(2)})`)
  await page.mouse.move(sc.x, sc.y - 60, { steps: 3 }); await simWait(0.8)
  const c2 = await W()
  ok(c2.running && c2.speed > 1.5, `${name}: 끝까지 밀면 달리기 (속도 ${c2.speed.toFixed(2)}배)`)
  await page.screenshot({ path: `${OUT}/${name}_1b_run.png` })
  await page.mouse.move(sc.x + 30, sc.y - 30, { steps: 3 }); const c3a = await W(); await simWait(0.6); const c3 = await W()
  const rate = (c3.yaw - c3a.yaw) / (c3.t - c3a.t)
  ok(c3.walking && rate > 0.2 && rate < 1.2, `${name}: 대각선이면 돌며 걷기 (${(rate * 57).toFixed(0)}°/초)`)
  const cba = await W(); await page.mouse.move(sc.x + 2, sc.y + 40, { steps: 3 }); await simWait(1.4); const cb = await W()
  // v46 아래로 당기면 빠르게 뒤로 돌아선 뒤 그쪽으로 걷는다
  ok(cb.walking && Math.abs(cb.yaw - cba.yaw) > 2.0, `${name}: 아래로 당기면 뒤로 돌아서서 걷기 (${((cb.yaw - cba.yaw) * 57).toFixed(0)}°)`)
  await page.mouse.up()
  await page.waitForFunction(() => window.__gow.world.speed < 0.2, null, { timeout: 20000 }).catch(() => {})
  const c4 = await W()
  ok(!c4.walking && c4.speed < 0.2 && !c4.stick, `${name}: 손을 떼면 멈춤`)
  // v25: 곧게 밀며 엄지가 조금 옆으로 휘어도 몸이 돌지 않고 길 따라 곧게
  await page.evaluate(() => { const w = window.__gow.world; w.yaw = 0; w.x = w.targetX = 0 })
  await page.mouse.move(sc.x, sc.y); await page.mouse.down()
  await page.mouse.move(sc.x - 4, sc.y - 30, { steps: 4 }); await page.mouse.move(sc.x - 6, sc.y - 35, { steps: 2 }); await simWait(1)
  const cs = await W(); const csx = await page.evaluate(() => window.__gow.world.x)
  await page.mouse.up(); await page.waitForTimeout(300)
  ok(Math.abs(cs.yaw) < 0.03 && Math.abs(csx) < 0.2, `${name}: 엄지가 조금 휘어도 곧게 걷기 (${(cs.yaw * 180 / Math.PI).toFixed(1)}°, 옆 ${csx.toFixed(2)}m)`)
  // 오른쪽 화면을 끌면 몸만 돌고(걷지 않음) 조이스틱은 그대로
  await page.waitForFunction(() => window.__gow.world.speed < 0.1, null, { timeout: 20000 }).catch(() => {})
  await page.evaluate(() => { window.__gow.world.yaw = 0 })
  const cxR = Math.round(vp.width * 0.7), cyTop = Math.round(vp.height * 0.3)
  await page.mouse.move(cxR, cyTop); await page.mouse.down()
  await page.mouse.move(cxR + 90, cyTop - 80, { steps: 6 }); await page.waitForTimeout(400)
  const ct = await W()
  await page.mouse.up()
  ok(!ct.walking && !ct.stick && ct.yaw < -0.4, `${name}: 오른쪽을 끌면 사진처럼 왼쪽이 보이게 몸만 돎 (걷지 않음)`)
  await page.evaluate(() => { window.__gow.world.yaw = 0 })
  // 뒤돌아 걷기: 한 바퀴 반 돌려 뒤를 보고 걸으면 왔던 길로 돌아간다
  const back0 = await page.evaluate(() => { const w = window.__gow.world; w.d = 20; w.x = w.targetX = 0; w.yaw = Math.PI; w.walking = true; return w.d })
  await page.waitForFunction(() => window.__gow.world.d < 19.4, null, { timeout: 20000 }).catch(() => {})
  const back1 = await page.evaluate(() => { const w = window.__gow.world; w.walking = false; return { d: w.d, x: w.x } })
  ok(back1.d < back0 - 0.3, `${name}: 뒤돌아 걸으면 왔던 길로 (${back0}→${back1.d.toFixed(2)}m)`)
  await page.screenshot({ path: `${OUT}/${name}_1c_back.png` })
  // 길 밖으로는 못 나감(다리 위는 난간 안쪽)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 53; w.x = w.targetX = 0; w.yaw = Math.PI / 2; w.walking = true })
  await page.waitForFunction(() => window.__gow.world.x > 1.2, null, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const lim = await page.evaluate(() => { const w = window.__gow.world; w.walking = false; const x = w.x; w.yaw = 0; w.d = 5; w.x = w.targetX = 0; return x })
  ok(lim > 1.1 && lim <= 1.3, `${name}: 다리 위에서 옆으로 걸어도 난간 안쪽에서 멈춤 (x=${lim.toFixed(2)}m)`)
  // ── v10 장애물·점프 ──
  // 톡 치면 점프(제자리)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 8; w.x = w.targetX = 0; w.yaw = 0; w.walking = false; w.speed = 0 })
  await page.waitForTimeout(300)
  await page.tap('#btn-jump')
  const jumped = await page.waitForFunction(() => window.__gow.world.jumpY > 0.2, null, { timeout: 6000 }).then(() => true).catch(() => false)
  ok(jumped, `${name}: 점프 단추를 누르면 점프`)
  await page.waitForFunction(() => !window.__gow.world.airborne, null, { timeout: 8000 }).catch(() => {})
  // v42.1 톡 눌러서 걸어가기: 앞쪽 땅을 톡 → 그쪽으로 저절로 걸어간다
  await page.evaluate(() => { const w = window.__gow.world; w.d = 8; w.x = w.targetX = 0; w.yaw = 0; w.walking = false; w.speed = 0 })
  await page.waitForTimeout(600)
  const tp0 = await page.evaluate(() => window.__gow.world.d), pp0 = await page.evaluate(() => window.__gow.world.pos())
  await page.tap('#scene', { position: { x: Math.round(vp.width * 0.62), y: Math.round(vp.height * 0.5) } })
  await page.waitForTimeout(150)
  const tg = await page.evaluate(() => !!window.__gow.world.goal)
  { const t0 = await page.evaluate(() => window.__gow.world.time); await page.waitForFunction(t0 => window.__gow.world.time > t0 + 2.5 || !window.__gow.world.goal, t0, { timeout: 30000 }).catch(() => {}) }
  const tp1 = await page.evaluate(() => { const w = window.__gow.world; const p = w.pos(); const r = { d: w.d, running0: w.running, X: p.X, Z: p.Z }; w.goal = null; w.walking = false; w.running = false; return r })
  { const mv = Math.hypot(tp1.X - pp0.X, tp1.Z - pp0.Z); ok(tg && mv > 1.2, `${name}: 땅을 톡 누르면 그쪽으로 걸어감 (${mv.toFixed(1)}m)`) }
  // v43.1 두 번 톡 = 달려가기
  await page.evaluate(() => { const w = window.__gow.world; w.d = 8; w.x = w.targetX = 0; w.yaw = 0; w.walking = false; w.speed = 0 })
  await page.waitForTimeout(800)
  const pos = { x: Math.round(vp.width * 0.55), y: Math.round(vp.height * 0.45) }
  await page.evaluate(({ x, y }) => {   // 실제 휴대폰처럼 빠르게 두 번(테스트 브라우저는 page.tap 한 번이 몇 초 걸린다)
    const el = document.getElementById('scene'), o = { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', bubbles: true, isPrimary: true }
    for (let i = 0; i < 2; i++) { el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)) }
  }, pos)
  { const t0 = await page.evaluate(() => window.__gow.world.time); await page.waitForFunction(t0 => window.__gow.world.time > t0 + 0.6, t0, { timeout: 30000 }).catch(() => {}) }
  const dt2 = await page.evaluate(() => { const w = window.__gow.world; return { goal: !!w.goal, run: !!w.goal?.run, running: w.running } })
  await page.evaluate(() => { const w = window.__gow.world; w.goal = null; w.walking = false; w.running = false })
  ok(dt2.run && dt2.running, `${name}: 두 번 톡 누르면 달려감 ${JSON.stringify(dt2)}`)
  ok(!tp1.running0, `${name}: 한 번 톡은 걷기만`)
  // 바윗돌: 걸어가면 앞에서 멈춤
  await page.evaluate(() => { const w = window.__gow.world; w.d = 19.6; w.x = w.targetX = 0.6; w.yaw = 0; w.walking = true })
  await page.waitForFunction(() => window.__gow.world.d > 20.3, null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const rb = await page.evaluate(() => window.__gow.world.d)
  ok(rb > 20.2 && rb < 20.4, `${name}: 바윗돌 앞에서 멈춤 (d=${rb.toFixed(2)}, 바위 21m)`)
  await page.screenshot({ path: `${OUT}/${name}_1d_rock.png` })
  // 바윗돌 앞에서 톡 → 폴짝 넘어감
  await page.evaluate(() => { window.__gow.world.walking = false; window.__gow.world.jump() })
  await page.waitForFunction(() => !window.__gow.world.airborne && window.__gow.world.jumpY === 0, null, { timeout: 10000 }).catch(() => {})
  const ra = await page.evaluate(() => window.__gow.world.d)
  ok(ra > 21.6, `${name}: 바윗돌 앞에서 톡 → 뛰어넘음 (d=${ra.toFixed(2)})`)
  // 물웅덩이: 그냥 지나가면 느려짐
  await page.evaluate(() => { const w = window.__gow.world; w.d = 34.4; w.x = w.targetX = 0; w.yaw = 0; w.walking = true })
  const wet = await page.waitForFunction(() => window.__gow.world['inPuddle'] != null, null, { timeout: 10000 }).then(() => true).catch(() => false)
  ok(wet, `${name}: 물웅덩이를 그냥 지나가면 발이 젖고 걸음이 느려짐`)
  // 큰 쓰러진 나무: 넘을 수 없음 → 합장하면 길이 열림
  await page.evaluate(() => { const w = window.__gow.world; w.d = 80; w.x = w.targetX = 0; w.yaw = 0; w.walking = true })
  await page.waitForFunction(() => window.__gow.world.d > 81, null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const tb = await page.evaluate(() => { const w = window.__gow.world; w.jump(); return w.d })
  await page.waitForFunction(() => !window.__gow.world.airborne, null, { timeout: 8000 }).catch(() => {})
  const tb2 = await page.evaluate(() => window.__gow.world.d)
  ok(tb > 80.9 && tb < 81.2 && tb2 < 81.2, `${name}: 큰 쓰러진 나무는 뛰어도 못 넘음 (d=${tb2.toFixed(2)})`)
  await page.screenshot({ path: `${OUT}/${name}_1e_bigtree.png` })
  await page.evaluate(() => { window.__gow.world.walking = false })
  await page.tap('#btn-hapjang')
  const opened = await page.waitForFunction(() => window.__gow.world.obstacles.some(o => o.kind === 'bigtree' && o.open), null, { timeout: 25000 }).then(() => true).catch(() => false)
  ok(opened, `${name}: 큰 나무 앞에서 합장 → 나무가 비켜나 길이 열림`)
  await page.waitForFunction(() => window.__gow.world.player.clip === 'walk', null, { timeout: 15000 }).catch(() => {})
  await page.evaluate(() => { window.__gow.world.walking = true })
  const passTree = await page.waitForFunction(() => window.__gow.world.d > 83, null, { timeout: 15000 }).then(() => true).catch(() => false)
  ok(passTree, `${name}: 길이 열린 뒤 지나감`)
  await page.screenshot({ path: `${OUT}/${name}_1f_treeopen.png` })
  // ── v13 아이템: 마음의 방패를 주우면 통나무를 저절로 넘음 / 보석 줍기 → 크레딧 / 수행 주머니 ──
  await page.evaluate(() => { const w = window.__gow.world; w.d = 60.6; w.x = w.targetX = 0.8; w.yaw = 0; w.walking = true })
  const gotShield = await page.waitForFunction(() => window.__gow.world.items.got.shield >= 1, null, { timeout: 20000 }).then(() => true).catch(() => false)
  const passLog = await page.waitForFunction(() => window.__gow.world.d > 65.6, null, { timeout: 40000 }).then(() => true).catch(() => false)
  const sh = await page.evaluate(() => { const w = window.__gow.world; w.walking = false; return { left: w.shields, d: w.d } })
  ok(gotShield && passLog && sh.left === 0, `${name}: 마음의 방패 → 통나무를 저절로 넘음 (d=${sh.d.toFixed(2)})`)
  const cr0 = await page.evaluate(() => +(localStorage.getItem('gow.credits') || 0))
  await page.evaluate(() => { const w = window.__gow.world; w.d = 33.1; w.x = w.targetX = 1.9 })
  const gem = await page.waitForFunction(() => window.__gow.world.items.got.gem >= 1, null, { timeout: 10000 }).then(() => true).catch(() => false)
  const cr1 = await page.evaluate(() => +(localStorage.getItem('gow.credits') || 0))
  ok(gem && cr1 === cr0 + 2, `${name}: 청정의 보석 → 크레딧 +2 (${cr0}→${cr1})`)
  await page.tap('#lotus-chip'); await page.waitForTimeout(400)
  const bag = await page.evaluate(() => ({ open: !document.getElementById('bag').classList.contains('hide'), n: document.querySelectorAll('#bag-list li').length, have: document.querySelectorAll('#bag-list li:not(.none)').length }))
  ok(bag.open && bag.n === 6 && bag.have >= 2, `${name}: 수행 주머니 (${bag.have}/${bag.n}칸)`)
  await page.screenshot({ path: `${OUT}/${name}_1g_bag.png` })
  await page.tap('#btn-close-bag'); await page.waitForTimeout(200)
  await page.evaluate(() => { const w = window.__gow.world; w.walking = false; w.yaw = 0; w.x = w.targetX = 0 })
  await page.evaluate(() => { const w = window.__gow.world; w.d = 1; w.walking = true })
  // 걸음-화면 속도 일치: 영상 1주기(1.5초)에 정확히 보폭 1.5m 이동하는지(계산)
  // 걸음-화면 일치: 걷기 영상이 1주기(18프레임, 두 걸음) 돌 때 화면이 몇 m 움직이는지 잰다(기준 1.5m).
  // 에뮬레이터는 fps 가 낮아 시계 시간과 게임 시간이 다르므로, 영상 프레임 기준으로 측정한다.
  const sync = await page.evaluate(() => new Promise(res => {
    const w = window.__gow.world, F = 18; let prev = w.player.t, frames = 0; const d0 = w.d
    const tick = () => {
      const t = w.player.t; frames += ((t - prev) % F + F) % F; prev = t
      if (frames >= F * 2) res({ perCycle: (w.d - d0) / (frames / F), cycles: frames / F }); else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
  ok(Math.abs(sync.perCycle - 1.5) < 0.12, `${name}: 걸음 1주기당 화면 이동 ${sync.perCycle.toFixed(2)}m (기준 1.5m = 두 걸음, 이전 버전은 2.85m)`)
  // v21: 뒷모습이 기본(자동 1인칭 전환 없음) → 시점 버튼으로 1인칭
  ok(await page.evaluate(() => window.__gow.world.view === 'third' && window.__gow.world.player.group.visible), `${name}: 기본은 캐릭터가 보이는 뒷모습`)
  await page.tap('#btn-view')
  await page.waitForFunction(() => window.__gow.world.fp > 0.99, null, { timeout: 12000 })
  const fpS = await page.evaluate(() => ({ vis: window.__gow.world.player.group.visible, view: window.__gow.world.view }))
  ok(fpS.view === 'first' && !fpS.vis, `${name}: 시점 버튼 → 1인칭, 수행자 숨김`)
  await page.screenshot({ path: `${OUT}/${name}_2_first.png` })
  // 구역별 장면: 벚꽃길·계곡·대나무·쉼터·일주문 앞으로 순간이동해 촬영
  for (const [d, tag, x] of [[28, '3_cherry', 0], [53, '4_stream', -1.2], [76, '5_bamboo', 0], [93, '6_rest', 0]]) {
    await page.evaluate(([d, x]) => { const w = window.__gow.world; w.d = d; w.x = x; w.targetX = x }, [d, x])
    await page.waitForTimeout(1600)
    await page.screenshot({ path: `${OUT}/${name}_${tag}.png` })
  }
  const zone = await page.evaluate(() => document.getElementById('place').textContent)
  // ── v11 살아 있는 숲: 나비·새 떼·학 ──
  const life = await page.evaluate(async () => {
    const w = window.__gow.world; w.d = 22; w.x = w.targetX = 0; w.life.birds = []; w.life.nextFlock = 0   // 앞 시험에서 날던 새 떼가 1마리라도 남아 있으면 새 떼가 안 나오므로 비우고 시작
    await new Promise(r => setTimeout(r, 1500)); const a = w.life.counts
    w.d = 44; await new Promise(r => setTimeout(r, 1200)); const b = w.life.counts
    return { flies: a.flies, birds: a.birds, crane: b.crane, sway: window.__gow.world.time > 0 }
  })
  ok(life.flies >= 3 && life.birds >= 3, `${name}: 벚꽃길에 나비 ${life.flies}마리, 새 떼 ${life.birds}마리`)
  ok(life.crane, `${name}: 계곡에 다가가면 학이 날아감`)
  const raysOp = await page.evaluate(() => +getComputedStyle(document.getElementById('rays')).opacity)
  ok(raysOp >= 0, `${name}: 햇살 겹 (투명도 ${raysOp.toFixed(2)})`)
  ok(zone === '고요한 쉼터', `${name}: 구역 이름 표시 (${zone})`)
  // 강 건너기: 다리 위에서는 널판 높이로 올라서고(가운데가 솟은 무지개 다리) 다리 구간 판정이 켜짐
  const br = await page.evaluate(async () => {
    const w = window.__gow.world
    w.d = 40; await new Promise(r => setTimeout(r, 400)); const y0 = w.player.group.position.y, on0 = w.onBridge
    w.d = 53.5; await new Promise(r => setTimeout(r, 400)); const y1 = w.player.group.position.y, on1 = w.onBridge
    return { on0, on1, rise: y1 - y0 }
  })
  ok(!br.on0 && br.on1 && br.rise > 0.2, `${name}: 강 위 나무다리 건너기 (다리 위 판정 ${br.on1}, 솟음 ${br.rise.toFixed(2)}m)`)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 93 })
  await page.waitForTimeout(400)
  // 합장: 1인칭이면 잠시 뒷모습으로 빠져서 동작 보여주기
  await page.tap('#btn-hapjang')
  await page.waitForFunction(() => window.__gow.world.player.clip === 'hapjang', null, { timeout: 8000 })
  const h = await page.evaluate(() => ({ fp: window.__gow.world.fp, vis: window.__gow.world.player.group.visible }))
  ok(h.fp < 0.3 && h.vis, `${name}: 합장 → 먼저 뒷모습으로 물러난 뒤 동작 시작 (fp=${h.fp.toFixed(2)})`)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/${name}_7_hapjang.png` })
  await page.waitForFunction(() => window.__gow.world.player.clip === 'walk', null, { timeout: 15000 })
  // 시점 버튼
  await page.tap('#btn-view'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => window.__gow.world.view === 'third'), `${name}: 시점 버튼 → 뒷모습`)
  // 연꽃 줍기
  const got = await page.evaluate(async () => {
    const w = window.__gow.world; const l = w['lotus'].find(l => l.state === 0 && l.d > w.d + 2)
    w.x = w.targetX = l.x; w.d = l.d - 0.3
    await new Promise(r => setTimeout(r, 500)); return w.lotusCount
  })
  ok(got >= 1, `${name}: 연꽃 줍기 (${got})`)
  // 일주문 도착
  await page.evaluate(() => { const w = window.__gow.world; w.d = 105; w.x = w.targetX = 0; w.walking = true })
  await page.waitForTimeout(2600)
  await page.screenshot({ path: `${OUT}/${name}_8_gate.png` })
  await page.evaluate(() => { window.__gow.world.d = 113.5 })
  await page.waitForFunction(() => window.__gow.world.arrived, null, { timeout: 8000 })
  // ── 제1관문: 도착 → 합장(뒷모습) → 문지기 물음 ──
  await page.waitForFunction(() => window.__gow.world.player.clip === 'hapjang', null, { timeout: 20000 })
  // v32.3 수행자가 먼저 합장 → 잠시 뒤 도인 답례(에뮬레이터는 느려서 넉넉히 기다림)
  await page.waitForFunction(() => window.__gow.world.keeper.greeted, null, { timeout: 30000 })
  ok(true, `${name}: 도착하면 수행자 합장 → 도인 합장 답례`)
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${name}_9_keeper.png` })
  await page.waitForSelector('#gate-quiz.show', { timeout: 15000 })
  ok(await page.evaluate(() => window.__gow.world.keeper.greeted && !window.__gow.world.keeper.bowing), `${name}: 서로 인사가 끝난 뒤 물음 시작`)
  await page.waitForTimeout(600)
  const q = await page.evaluate(() => ({ text: document.getElementById('q-text').textContent, n: document.querySelectorAll('.qchoice').length, body: document.body.dataset.gate,
    ctrl: getComputedStyle(document.getElementById('controls')).display }))
  ok(q.text.length > 10 && q.n === 4, `${name}: 문지기 물음 + 보기 4개 「${q.text.slice(0, 24)}…」`)
  ok(q.ctrl === 'none', `${name}: 물음 중에는 걷기 버튼 숨김`)
  ok(await page.evaluate((t) => window.__voice.last === t, q.text), `${name}: 도인 목소리로 물음 읽기`)
  await page.screenshot({ path: `${OUT}/${name}_10_quiz.png` })
  // 정답 위치 찾기(테스트 전용: 화면 문구로 원문과 대조)
  const qq = BANK.find(x => x.q === q.text)
  const shownChoices = await page.evaluate(() => [...document.querySelectorAll('.qchoice span')].map(e => e.textContent))
  const idx = qq ? shownChoices.indexOf(qq.choices[qq.answer]) : -1
  answerPos.push(idx)
  ok(typeof idx === 'number' && idx >= 0 && idx < 4, `${name}: 정답 위치 ${idx}`)
  // 등불(힌트) 1개
  await page.tap('#btn-lamp'); await page.waitForTimeout(400)
  ok(await page.evaluate(() => document.querySelectorAll('#q-hint p').length === 1 && document.getElementById('lamp-n').textContent === '1'), `${name}: 지혜의 등불 → 힌트 1개, 남은 등불 1`)
  // 오답 → 앉아서 숨 고르기
  const wrongI = (idx + 1) % 4
  await page.tap(`.qchoice[data-i="${wrongI}"]`)
  await page.waitForFunction(() => window.__gow.world.player.clip === 'sit', null, { timeout: 6000 })
  await page.waitForSelector('#sit-panel:not(.hide)', { timeout: 4000 })
  ok(true, `${name}: 오답 → 꾸짖지 않고 앉아 숨 고르기(sit) + 바로 다시 답하기 가능`)
  await page.waitForTimeout(2600)
  await page.screenshot({ path: `${OUT}/${name}_11_sit.png` })
  await page.tap('#btn-sit-lamp')
  await page.waitForSelector('#gate-quiz.show', { timeout: 8000 })
  await page.waitForTimeout(500)
  const re = await page.evaluate((w) => ({ hints: document.querySelectorAll('#q-hint p').length, tried: document.querySelector(`.qchoice[data-i="${w}"]`).disabled, clip: window.__gow.world.player.clip }), wrongI)
  ok(re.hints === 2 && re.tried && re.clip === 'walk', `${name}: 일어나서 같은 물음 다시(힌트 ${re.hints}개, 고른 오답은 흐리게)`)
  // 신고
  await page.tap('#btn-report'); await page.waitForTimeout(200)
  await page.tap('#report-sheet button[data-reason="unclear"]'); await page.waitForTimeout(200)
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('gow.reports') || '[]').length >= 1), `${name}: 「이 문제가 이상해요」 저장`)
  // 정답 → 문이 열림
  await page.tap(`.qchoice[data-i="${idx}"]`)
  await page.waitForFunction(() => window.__gow.world.gateOpened, null, { timeout: 6000 })
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${OUT}/${name}_12_open.png` })
  await page.waitForSelector('#gate-quiz.show #q-result:not(.hide)', { timeout: 8000 })
  await page.waitForTimeout(500)
  ok(await page.evaluate(() => document.getElementById('q-explain').textContent.length > 20), `${name}: 정답 → 문이 열리고 풀이 표시`)
  ok(await page.evaluate(() => { const l = window.__voice.last, ex = document.getElementById('q-explain').textContent; return l.startsWith('답은') || l === ex }), `${name}: 풀이도 도인 목소리로 읽기`)
  await page.screenshot({ path: `${OUT}/${name}_13_explain.png` })
  // ── v8: 문 안으로 → 일주문 통과 → 전나무 숲길 → 연못 돌길 → 돌계단 → 석탑 마당 ──
  await page.tap('#btn-again'); await page.waitForTimeout(600)
  ok(await page.evaluate(() => { const w = window.__gow.world; return w.stage === 2 && !w.arrived && w.autoTo > w.d && document.body.dataset.gate === 'idle' && (w.keeper.greeted || w['replies'].length > 0) }),
    `${name}: 문 안으로 들어가기 → 도인 배웅 합장 + 경내로 걷기 시작`)
  // v32.3 배웅 합장(수행자 먼저 → 도인)이 끝날 때까지
  await page.waitForFunction(() => { const w = window.__gow.world; return w.player.clip !== 'hapjang' && !w.bowPending && !w['faceT'] && !w['replies'].length }, null, { timeout: 60000 })
  // v41 문 빛은 문을 지나는 짧은 동안만 옅게(혜화 님): 문 앞뒤를 지나가며 가장 밝을 때를 잰다
  let pass1 = { p: 0, css: 0 }
  for (let d = 129; d <= 140; d += 0.5) {
    await page.evaluate(d => { const w = window.__gow.world; w.view = 'first'; w.fp = 1; w.x = w.targetX = 0; w.d = d }, d)
    await page.waitForTimeout(120)
    const q = await page.evaluate(() => ({ p: window.__gow.world.passage, css: +document.getElementById('passage').style.opacity }))
    if (q.p > pass1.p) pass1 = q
  }
  ok(pass1.p <= 0.56, `${name}: 일주문을 지날 때 하얀 빛이 화면을 덮지 않음 (${pass1.p.toFixed(2)})`)
  await page.screenshot({ path: `${OUT}/${name}_14_pass.png` })
  await page.evaluate(() => { window.__gow.world.d = 139 })
  await page.waitForTimeout(1800)
  const pass2 = await page.evaluate(() => { const w = window.__gow.world; return { p: w.passage, gate: w['gateParts'].some(o => o.visible), place: document.getElementById('place').textContent } })
  ok(pass2.p < 0.05 && !pass2.gate && pass2.place === '전나무 숲길', `${name}: 문을 지나면 빛이 걷히고 경내(${pass2.place}, 빛 ${pass2.p.toFixed(2)}, 문 ${pass2.gate})`)
  await page.screenshot({ path: `${OUT}/${name}_15_pine.png` })
  // v32.2·v32.3 단호스님(문 안 15m) 앞을 지나며 마주 합장
  await page.evaluate(() => { window.__gow.world.d = 146 })
  await page.waitForTimeout(800)
  await page.evaluate(() => { window.__gow.world.d = 154 })
  await page.waitForTimeout(1600)
  // v32.2·v32.3 제1세계: 전나무 숲길의 단호스님과 마주 합장(수행자 먼저)하는 동안 기다림
  await page.waitForFunction(() => { const w = window.__gow.world; return !w.guide || (w.guide.greeted && w.player.clip !== 'hapjang' && !w.bowPending && !w['faceT'] && w['turnBack'] === null) }, null, { timeout: 60000 })
  ok(await page.evaluate(() => document.getElementById('place').textContent === '연못가'), `${name}: 연못 가운데 돌길`)
  await page.screenshot({ path: `${OUT}/${name}_16_pond.png` })
  const climb = await page.evaluate(async () => {
    const w = window.__gow.world; w.d = 168; await new Promise(r => setTimeout(r, 300)); const y0 = w.player.group.position.y
    w.d = 186; await new Promise(r => setTimeout(r, 300)); return w.player.group.position.y - y0
  })
  ok(climb > 1.8, `${name}: 돌계단을 오름 (${climb.toFixed(2)}m)`)
  await page.screenshot({ path: `${OUT}/${name}_17_plaza.png` })
  await page.evaluate(() => { const w = window.__gow.world; w.d = 191.4; w.walking = true })
  await page.waitForFunction(() => window.__gow.world.arrived && window.__gow.world.stage === 2, null, { timeout: 8000 })
  await page.waitForFunction(() => window.__gow.world.player.clip === 'hapjang', null, { timeout: 30000 })
  ok(true, `${name}: 석탑 마당 도착 → 천왕문 앞 합장`)
  // v14 제2관문: 석탑에 새겨진 물음 → 정답 → 「여정 마치기」 → 마침 카드
  await page.waitForSelector('#gate-quiz.show', { timeout: 25000 })
  await page.waitForTimeout(500)
  const q2 = await page.evaluate(() => ({ text: document.getElementById('q-text').textContent, kicker: document.getElementById('q-kicker').textContent, choices: [...document.querySelectorAll('.qchoice span')].map(e => e.textContent) }))
  ok(/제2관문/.test(q2.kicker) && q2.text !== q.text && q2.choices.length === 4, `${name}: 천왕문의 물음(제2관문) 「${q2.text.slice(0, 20)}…」`)
  const qq2 = BANK.find(x => x.q === q2.text)
  const idx2 = qq2 ? q2.choices.indexOf(qq2.choices[qq2.answer]) : 0
  await page.tap(`.qchoice[data-i="${idx2}"]`)
  await page.waitForSelector('#gate-quiz.show #q-result:not(.hide)', { timeout: 15000 })
  ok(await page.evaluate(() => document.getElementById('btn-again').textContent === '여정 마치기'), `${name}: 천왕문의 물음 풀이 → 「여정 마치기」`)
  ok(await page.evaluate(() => window.__gow.world.gate2Opened), `${name}: 천왕문이 열림(v16)`)
  ok(await page.evaluate(() => { const b = window.__gow.world.bigmonk; return b.greeted && b.group.visible }), `${name}: 천왕문 큰스님이 서서 답례함(v17)`)
  await page.screenshot({ path: `${OUT}/${name}_17b_gate2.png` })
  await page.tap('#btn-again')
  await page.waitForSelector('#finish:not(.hide)', { timeout: 15000 })
  const fin = await page.evaluate(() => ({ lotus: document.getElementById('finish-lotus').textContent, time: document.getElementById('finish-time').textContent, ctrl: getComputedStyle(document.getElementById('controls')).display }))
  ok(/\/ 10송이/.test(fin.lotus) && fin.time.length > 1 && fin.ctrl === 'none', `${name}: 여정 마침 카드 (연꽃 ${fin.lotus}, ${fin.time})`)
  await page.screenshot({ path: `${OUT}/${name}_18_finish.png` })
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('gow.journal') || '[]').length >= 1), `${name}: 수행일지에 여정 기록`)
  await page.tap('#btn-finish-stay'); await page.waitForTimeout(300)
  ok(await page.evaluate(() => document.getElementById('finish').classList.contains('hide') && !document.getElementById('btn-journey').classList.contains('hide')), `${name}: 머물기 → 카드 닫고 「여정 마침」 버튼`)
  await page.tap('#btn-journey'); await page.waitForTimeout(300)
  // v26 첫 여정을 마치면 제2세계가 열리고 「다음 세계로」 버튼이 보인다
  const nx = await page.evaluate(() => ({ btn: !document.getElementById('btn-finish-next').classList.contains('hide'), next: document.getElementById('finish-next').textContent, open: localStorage.getItem('gow.open') }))
  ok(nx.btn && /감정의 계곡/.test(nx.next) && nx.open === '2', `${name}: 제2세계 열림 「${nx.next}」`)
  await page.tap('#btn-finish-again'); await page.waitForTimeout(600)
  ok(await page.evaluate(() => { const w = window.__gow.world; return w.d < 2 && w.stage === 1 && !w.arrived && !w.gateOpened && w['gateParts'].every(o => o.visible) && document.body.dataset.gate === 'idle' && document.getElementById('finish').classList.contains('hide') }),
    `${name}: 처음부터 다시 → 숲길 입구, 문 닫힘`)
  // v26 다음 세계로: 색·구역 이름·문제 파일이 제2세계로 바뀐다
  await page.evaluate(() => { document.getElementById('btn-finish-next').click() })
  // v27 세계마다 길이 달라 장면을 새로 만든다(징검다리 세계)
  await page.waitForFunction(() => window.__gow?.world?.pathN === 2, null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(900)
  const w2 = await page.evaluate(() => ({ f: document.getElementById('scene').style.filter, z: document.getElementById('zone-name').textContent, w: document.body.dataset.world, cur: localStorage.getItem('gow.world'), d: window.__gow.world.d, p: window.__gow.world.pathN }))
  ok(w2.w === '2' && w2.cur === '2' && /hue-rotate/.test(w2.f) && w2.z === '물안개 들머리' && w2.d < 2 && w2.p === 2, `${name}: 다음 세계로 → 제2세계 감정의 계곡 (${w2.z}, 새 길 ${w2.p})`)
  // v27 제2세계: 징검돌 위에서는 옆으로 좁게, 발이 돌 위(물 위)에 있다
  const stn = await page.evaluate(() => { const w = window.__gow.world; w.d = 53; w.x = w.targetX = 1.5; w.walking = false; for (let i = 0; i < 90; i++) w.update(0.016); return { x: w.x, y: w.player.group.position.y } })
  ok(Math.abs(stn.x) < 0.7, `${name}: 징검돌 위 옆 거리 제한 (x ${stn.x.toFixed(2)})`)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 0; w.x = w.targetX = 0 })
  // 설정: fps 표시
  await page.tap('#btn-settings'); await page.waitForTimeout(2600)
  await page.waitForFunction(() => /fps/.test(document.getElementById('perf-now').textContent), null, { timeout: 8000 }).catch(() => {})
  const perf = await page.evaluate(() => document.getElementById('perf-now').textContent)
  ok(/fps/.test(perf), `${name}: 설정 창에 fps 표시 「${perf}」`)
  await page.screenshot({ path: `${OUT}/${name}_10_settings.png` })
  await page.tap('#quality button[data-q="low"]'); await page.waitForTimeout(200)
  ok(await page.evaluate(() => window.__gow.world.tier === 'low'), `${name}: 화질 낮음 전환`)
  await page.tap('#btn-close-settings')
  const st = await page.evaluate(() => window.__gow.world.stats())
  ok(st.calls < 72, `${name}: draw call ${st.calls} (<72)`)   // v47.5 건물 장식·소품·동굴 바위 묶음이 더해짐(묶음마다 1~2)
  const boxes = await page.evaluate(() => ['btn-view', 'btn-hapjang', 'btn-settings', 'lotus-chip', 'where'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { id, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height } }))
  const vw = page.viewportSize().width, vh = page.viewportSize().height
  ok(boxes.every(b => b.l >= -0.5 && b.r <= vw + 0.5 && b.b <= vh + 0.5), `${name}: 모든 버튼 화면 안 (${vw}×${vh})`)
  let ov = []
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) ov.push(a.id + '/' + b.id) }
  ok(ov.length === 0, `${name}: 버튼 겹침 없음 ${ov.join(',')}`)
  ok(boxes.filter(b => b.id.startsWith('btn')).every(b => Math.min(b.w, b.h) >= 44), `${name}: 버튼 최소 44px`)
  ok(errors.length === 0, `${name}: 콘솔 오류 없음 ${errors.length ? JSON.stringify(errors.slice(0, 3)) : ''}`)
  await ctx.close()
}
await browser.close()
console.log('정답 위치(섞기 확인):', answerPos.join(','))
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
