// v41 보물 시험: 보물 목록, 바깥 상자 1m 앞에서 사진 → 다가가 열기, 건물 안 지도 조각 열기. 사용: W=1 node tests/_treasure.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/tr'
const W = +(process.env.W || 1)
const fs = await import('fs'); fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, W)
const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 400)))
await page.goto(BASE + '?learn=0&crowd=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
await page.waitForTimeout(1500)
const list = await page.evaluate(() => window.__gow.world.treasures.list.map(t => [t.id, t.kind, t.where, Math.round(t.X), Math.round(t.Z), t.room ? t.room.name : '']))
const by = {}; for (const t of list) by[t[1]] = (by[t[1]] || 0) + 1
console.log('treasures', list.length, JSON.stringify(by))
let ok = 0, fail = 0
const check = (c, m) => { if (c) ok++; else { fail++; console.log('FAIL', m) } }
check(list.length >= 25, 'at least 25 treasures')
check(by.map === 3 && by.gold === 1 && by.big === 3, 'map 3, gold 1, big 3')
// 1) 바깥 작은 상자 앞 3m 에서 바라보기
const place = async (id, back) => page.evaluate(({ id, back }) => {
  const w = window.__gow.world, t = w.treasures.list.find(t => t.id === id)
  const a = 0.7, X = t.X - Math.sin(a) * back, Z = t.Z + Math.cos(a) * back
  const l = window.__gow.locate(X, Z); w.d = l.d; w.x = w.targetX = l.x
  const H = Math.atan2(t.X - X, -(t.Z - Z)); w.yaw = H - window.__gow.frame(l.d).th; w.camH = H; w.walking = false
}, { id, back })
const small = list.find(t => t[1] === 'small')[0], big = list.find(t => t[1] === 'big')[0]
await place(small, 3.2); await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/1_small.png` })
await place(big, 3.4); await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/2_big.png` })
// 2) 다가가 열기(1m 안으로 옮김)
await place(small, 0.6); await page.waitForTimeout(1500)
const c1 = await page.evaluate(() => ({ n: window.__gow.world.treasures.count, chip: document.getElementById('tr-n').textContent, toast: document.getElementById('toast').textContent }))
console.log('after small', JSON.stringify(c1))
check(c1.n === 1 && /찾았어요/.test(c1.toast), 'small chest found + toast')
// 3) 건물 안 지도 조각: 그 건물로 들어가 조각 앞에 선다
const mapT = list.find(t => t[1] === 'map')
await page.evaluate(id => {
  const w = window.__gow.world, t = w.treasures.list.find(t => t.id === id)
  w.enterRoom(t.room)
  const b = t.room, c = Math.cos(b.rot), s = Math.sin(b.rot)
  // 조각 앞 2.6m(방 안쪽 → 문 쪽) 에서 조각을 바라본다
  w.roomX = t.X - 2.6 * s * -1 * -1 + 0; w.roomZ = t.Z
  const lz = 2.6; w.roomX = t.X - lz * s; w.roomZ = t.Z + lz * c
}, mapT[0])
await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/3_map_room.png` })
await page.evaluate(id => { const w = window.__gow.world, t = w.treasures.list.find(t => t.id === id); w.roomX = t.X; w.roomZ = t.Z }, mapT[0])
await page.waitForTimeout(1500)
const c2 = await page.evaluate(() => ({ n: window.__gow.world.treasures.count, maps: window.__gow.world.treasures.maps, toast: document.getElementById('toast').textContent }))
console.log('after map', JSON.stringify(c2))
check(c2.maps === 1 && /지도 조각 1\/3/.test(c2.toast), 'map piece found')
// 4) 남은 지도 조각 2장 → 황금 상자 나타남
await page.evaluate(() => { const w = window.__gow.world; for (const t of w.treasures.list.filter(t => t.kind === 'map' && !t.found)) { w.enterRoom(t.room); w.roomX = t.X; w.roomZ = t.Z; w.treasures.update(0.016, 0, new (w.player.group.position.constructor)(t.X, t.y, t.Z), t.room) } w.leaveRoom() })
await page.waitForTimeout(800)
const c3 = await page.evaluate(() => ({ maps: window.__gow.world.treasures.maps, gold: window.__gow.world.treasures.goldOpen, toast: document.getElementById('toast').textContent }))
console.log('after 3 maps', JSON.stringify(c3))
check(c3.gold && c3.maps === 3, 'gold appears after 3 maps')
await place('gold', 3.6); await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/4_gold.png` })
// 5) 다시 열어도 찾은 것은 남는다
await page.reload(); await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start'); await page.waitForTimeout(2500)
const c4 = await page.evaluate(() => window.__gow.world.treasures.count)
check(c4 === 4, `found kept after reload (${c4})`)
console.log(`ok ${ok} fail ${fail}`, errs.join(' | '))
await browser.close()
