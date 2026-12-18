// v32.3 합장 순서: 수행자가 먼저 상대를 마주 보고 합장 → 스님 답례 · 바로 옆 길벗과는 둘 다 멈춰 서서 마주 합장
//   BASE 미리보기 주소(기본 http://localhost:3101/), CHROME 크롬 경로
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function open(q) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }); const page = await ctx.newPage(); const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&' + q)
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  await page.tap('#btn-start'); await page.waitForTimeout(3000)
  await page.evaluate(() => { window.__noAutoFp = true; const w = window.__gow.world; w.view = 'third'; w.fp = 0 })
  return { ctx, page, errs }
}
// ① 문지기(도인) 앞: 내가 먼저 돌아서서 합장 → 그다음 답례
{
  const { ctx, page, errs } = await open('together=0')
  await page.evaluate(() => { const w = window.__gow.world; w.d = 106; w.x = w.targetX = -1.2; w.yaw = -0.6 })
  await page.waitForTimeout(800)
  await page.evaluate(() => document.getElementById('btn-hapjang').click())
  // (에뮬레이터는 초당 2~4장이라 실제보다 몇 배 느리다)
  await page.waitForFunction(() => window.__gow.world.player.clip === 'hapjang', null, { timeout: 30000 })
  const s1 = await page.evaluate(() => ({ k: window.__gow.world.keeper.greeted, y: window.__gow.world.yaw }))
  ok(!s1.k, '수행자가 먼저 합장을 시작(도인은 아직 그대로)')
  ok(s1.y > 0, `합장 전에 도인 쪽(오른쪽 앞)으로 돌아섬 (yaw -0.60 → ${s1.y.toFixed(2)})`)
  await page.waitForFunction(() => window.__gow.world.keeper.greeted, null, { timeout: 40000 })
  ok(await page.evaluate(() => window.__gow.world.player.clip === 'hapjang'), '그다음 도인이 답례(수행자가 합장하는 동안)')
  await page.screenshot({ path: '/tmp/gate-guide/3_bow_keeper.png' })
  ok(!errs.length, '오류 없음 ' + errs.join('|'))
  await ctx.close()
}
// ② 바로 옆 길벗: 내가 합장하면 길벗도 멈춰 서서 마주 합장 / 길벗이 나에게 합장하면 나도 멈춰 서서 답례
{
  const { ctx, page, errs } = await open('together=demo')
  await page.waitForFunction(() => window.__gow.together.count >= 2, null, { timeout: 20000 })
  await page.evaluate(() => { const w = window.__gow.world; w.d = 20; w.x = w.targetX = 0; w.yaw = 0; const tg = window.__gow.together; tg.bots.forEach((b, i) => { b.d = 20 + (i ? 9 : 1.6); b.x = i ? 0 : 1.2; b.v = 0 }); tg.applyBots() })
  await page.waitForTimeout(3500)
  await page.evaluate(() => document.getElementById('btn-hapjang').click())
  await page.waitForTimeout(300)
  const b1 = await page.evaluate(() => ({ t: document.getElementById('bubble').textContent, wait: window.__gow.together.bots.map(b => b.wait || 0) }))
  ok(/마주 보고 합장/.test(b1.t) && b1.wait[0] > 3 && !(b1.wait[1] > 0), `바로 옆 길벗과 마주 보고 합장 「${b1.t}」 · 옆 길벗만 걸음 멈춤`)
  const before = await page.evaluate(() => window.__gow.together.bots[0].d)
  await page.waitForFunction(() => [...document.querySelectorAll('.walker-name')].length && window.__gow.together.bots[0].bowAt > 0, null, { timeout: 15000 })
  await page.waitForTimeout(1500)
  const after = await page.evaluate(() => window.__gow.together.bots[0].d)
  ok(Math.abs(after - before) < 0.05, `길벗이 걸음을 멈추고 답례 합장 (움직임 ${(after - before).toFixed(2)}m)`)
  await page.screenshot({ path: '/tmp/gate-guide/4_bow_pair.png' })
  // 길벗이 먼저 나에게 합장 → 나도 돌아서서 합장
  await page.waitForTimeout(7000)
  await page.evaluate(() => { const w = window.__gow.world; w.yaw = -0.5; const tg = window.__gow.together; const b = tg.bots[0]; b.d = w.d + 1.2; b.x = 1.4; b.wait = 5; b.bowAt = Date.now(); tg.applyBots() })
  await page.waitForFunction(() => window.__gow.world.player.clip === 'hapjang', null, { timeout: 20000 })
  const me = await page.evaluate(() => ({ t: document.getElementById('bubble').textContent, y: window.__gow.world.yaw }))
  ok(/합장/.test(me.t) && me.y > -0.3, `길벗이 먼저 합장하면 나도 돌아서서 답례 「${me.t}」 (yaw ${me.y.toFixed(2)})`)
  ok(!errs.length, '오류 없음 ' + errs.join('|'))
  await ctx.close()
}
console.log(`\n${pass} PASS / ${fail} FAIL`)
await browser.close()
process.exit(fail ? 1 : 0)
