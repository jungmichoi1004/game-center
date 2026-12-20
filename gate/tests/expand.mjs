// v31 6단계 세계·학습 확장 점검(에뮬레이터): 콘텐츠 수, 시간·계절 하늘, 뗏목·학·등불, 숨은 암자, 도서관·오답 복습
// 쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... node tests/expand.mjs
import fs from 'node:fs'
import path from 'node:path'
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const CHROME = process.env.CHROME
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..')
let pass = 0, fail = 0
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'ok  ' : 'FAIL', m) }

// 1) 콘텐츠 수
const T = JSON.parse(fs.readFileSync(path.join(root, 'content/teachings.json'), 'utf8')).teachings
const B = JSON.parse(fs.readFileSync(path.join(root, 'content/bank.json'), 'utf8')).questions
const W = fs.readdirSync(path.join(root, 'content')).filter(f => /^w\d+\.json$/.test(f)).reduce((n, f) => n + JSON.parse(fs.readFileSync(path.join(root, 'content', f), 'utf8')).questions.length, 0)
ok(T.length >= 100, `가르침 ${T.length}개 (100개 이상)`)
ok(B.length + W >= 500, `문제 은행 ${B.length} + 세계 문제 ${W} = ${B.length + W} (500개 이상)`)
ok(T.some(t => t.special && t.season === 'winter') && T.some(t => t.tod === 'night'), '계절·시간대 특별 가르침 있음')

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function open(world, q, seed = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(([w, s]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1')
    localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v))
  }, [world, seed])
  const page = await ctx.newPage(); const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&' + q, { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  return { ctx, page, errs }
}
async function start(page) {
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  await page.waitForTimeout(1200)
}

// 2) v34 밤 화면 없음: 밤을 골라도(옛 설정·주소) 늘 밝은 낮 · 겨울 하늘 겹
{
  const { ctx, page, errs } = await open(1, 'tod=night&season=winter')
  const cls = await page.evaluate(() => document.getElementById('sky-fx').className)
  ok(/sky-day/.test(cls) && !/sky-night/.test(cls) && /sea-winter/.test(cls), `밤 없이 낮·겨울 하늘 겹(${cls})`)
  ok(/낮/.test(await page.textContent('#title-world')) && /겨울/.test(await page.textContent('#title-world')), '첫 화면에 시간·계절 표시(낮)')
  ok(await page.evaluate(() => !document.querySelector('#pick-tod button[data-v="night"]')), '설정에 「밤」 없음')
  await start(page)
  await page.waitForTimeout(1500)
  ok(await page.evaluate(() => !window.__gow.world.rides.lamp.visible), '낮이라 등불을 들지 않는다')
  ok(!errs.length, '오류 없음 ' + errs.join(' | ')); await ctx.close()
}
// 3) 3세계 뗏목
{
  const { ctx, page, errs } = await open(3, 'tod=day')
  await start(page)
  const d0 = await page.evaluate(() => { const w = window.__gow.world; for (let d = 0; d < 130; d += 0.5) { w.d = d; w.update?.(0.016, 0) ; if (w.rides.riding === 'raft') return d } return -1 })
  ok(d0 > 0, `3세계 호수에서 뗏목에 탄다 (d=${d0})`)
  ok(!errs.length, '오류 없음 ' + errs.join(' | ')); await ctx.close()
}
// 4) 10세계 학
{
  const { ctx, page, errs } = await open(10, 'tod=day')
  await start(page)
  const d0 = await page.evaluate(() => { const w = window.__gow.world; for (let d = 0; d < 130; d += 0.5) { w.d = d; w.update?.(0.016, 0); if (w.rides.riding === 'crane') return d } return -1 })
  ok(d0 > 0, `10세계 하늘에서 학을 탄다 (d=${d0})`)
  ok(!errs.length, '오류 없음 ' + errs.join(' | ')); await ctx.close()
}
// 5) 1세계 숨은 암자 찾기
{
  const { ctx, page, errs } = await open(1, 'tod=day')
  await start(page)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 75; w.yaw = Math.PI / 2 })
  let found = false
  for (let i = 0; i < 20 && !found; i++) {
    await page.evaluate(() => { const w = window.__gow.world; w.d = 75; w.x = w.targetX = 9; w.yaw = Math.PI / 2 })
    await page.waitForTimeout(500)
    found = await page.evaluate(() => window.__gow.world.places.foundNow)
    if (!found) await page.evaluate(() => { const w = window.__gow.world; w.yaw = -w.yaw })
  }
  ok(found, '1세계 솔바람 암자를 찾는다')
  await page.waitForTimeout(500)
  ok(!(await page.evaluate(() => document.getElementById('find').classList.contains('hide'))), '찾음 카드가 뜬다')
  ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('gow.places') || '{}')[1]?.hermit), '찾은 곳이 저장된다')
  ok(!errs.length, '오류 없음 ' + errs.join(' | ')); await ctx.close()
}
// 6) 도서관·오답 복습
{
  const seed = { 'gow.qstats': { 'B-NEU-001': { n: 1, ok: 0, tries: 3, hints: 1 }, 'W1-001': { n: 1, ok: 1, tries: 1, hints: 0 } },
    'gow.learn.log': [{ t: 'T01', at: new Date().toISOString(), w: 1, place: '쉼터', with: 0, ok: true, rewarded: true, credit: 1 }] }
  const { ctx, page, errs } = await open(1, 'tod=day', seed)
  await page.tap('#btn-library'); await page.waitForTimeout(300)
  const n = await page.$$eval('#lib-list button', b => b.length)
  ok(n >= 100, `도서관에 가르침 ${n}개`)
  await page.tap('#lib-list button'); await page.waitForTimeout(300)
  ok(await page.isVisible('#book'), '가르침 책이 열린다')
  await page.tap('#btn-close-book'); await page.tap('#btn-close-lib')
  await page.tap('#btn-journal'); await page.waitForTimeout(300)
  ok((await page.textContent('#j-wrong')).includes('1'), '수행일지에 틀린 문제 1개 표시')
  await page.tap('#btn-j-review'); await page.waitForTimeout(300)
  ok(await page.$$eval('#rv-list details', d => d.length) === 1, '오답 복습 목록 1개')
  ok(!errs.length, '오류 없음 ' + errs.join(' | ')); await ctx.close()
}
await browser.close()
console.log(fail ? `\n${fail} FAIL / ${pass + fail}` : `\nPASS ${pass}/${pass}`)
process.exit(fail ? 1 : 0)
