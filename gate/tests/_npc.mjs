// v41 마을 사람 시험: 사람 목록, 부탁 듣기 → 물건 찾기(건물 안이면 들어가서) → 가져다드리기 → 크레딧. 사진: 사람 앞
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/npc', W = +(process.env.W || 1)
const fs = await import('fs'); fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, W)
const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 300)))
await page.addInitScript(() => { window.__toasts = []; addEventListener('DOMContentLoaded', () => { const t = document.getElementById('toast'); if (t) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => window.__toasts.push(n.textContent)))).observe(t, { childList: true, characterData: true, subtree: true }) }) })
await page.goto(BASE + '?learn=0&crowd=0&together=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
await page.waitForTimeout(1500)
let ok = 0, fail = 0; const check = (c, m) => { if (c) ok++; else { fail++; console.log('FAIL', m) } }
const list = await page.evaluate(() => window.__gow.world.npcs.list.map(p => [p.who.name, p.poi, p.ask, p.state, p.item?.where ?? '', !!p.item?.room, !!p.guest]))
console.log(JSON.stringify(list))
check(list.length >= 5, 'at least 5 people'); check(list.filter(p => p[2] !== null).length >= 2, 'at least 2 requests')
const credit0 = await page.evaluate(() => +(localStorage.getItem('gow.credits') || localStorage.getItem('gow.credit') || 0))
const i = list.findIndex(p => p[2] !== null)
// 사람 앞 3m 에서 사진, 그다음 바로 옆으로
const face = (i, back) => page.evaluate(({ i, back }) => {
  const w = window.__gow.world, p = w.npcs.list[i]
  const inB = (X, Z, pad) => w.land.blds.some(b => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = X - b.X, dz = Z - b.Z, lx = dx * c + dz * s, lz = -dx * s + dz * c; return Math.abs(lx) < b.w / 2 + pad && Math.abs(lz) < b.dp / 2 + pad })
  let a = 0.4
  for (let k = 0; k < 16; k++) { const t = 0.4 + k * 0.39; if (!inB(p.X - Math.sin(t) * back, p.Z + Math.cos(t) * back, 1) && !inB(p.X - Math.sin(t) * (back + 5.6), p.Z + Math.cos(t) * (back + 5.6), 1)) { a = t; break } }
  const X = p.X - Math.sin(a) * back, Z = p.Z + Math.cos(a) * back; w.placeAt(X, Z, Math.atan2(p.X - X, -(p.Z - Z))) }, { i, back })
await face(i, 4); await page.waitForTimeout(2500)
await page.evaluate(() => document.querySelectorAll('#hint').forEach(e => e.classList.remove('show')))
await page.screenshot({ path: `${OUT}/1_npc.png` })
await face(i, 2.2); await page.waitForTimeout(1500)
const t1 = await page.evaluate(() => (window.__toasts || []).join(' | ') + ' | ' + document.getElementById('toast').textContent)
console.log('ask:', t1)
check(/찾아 (주겠니|줄래)/.test(t1), 'request heard'); check(await page.evaluate(i => window.__gow.world.npcs.list[i].state === 1, i), 'state 1')
await page.tap('#map-chip'); await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/2_map.png` }); await page.tap('#lm-close')
// 물건 자리로
await page.evaluate(i => { const w = window.__gow.world, it = w.npcs.list[i].item; if (it.room) { w.enterRoom(it.room); w.roomX = it.X + 1.5; w.roomZ = it.Z } else w.placeAt(it.X + 2.5, it.Z, -Math.PI / 2) }, i)
await page.waitForTimeout(2000); await page.screenshot({ path: `${OUT}/3_item.png` })
await page.evaluate(i => { const w = window.__gow.world, it = w.npcs.list[i].item; if (it.room) { w.roomX = it.X; w.roomZ = it.Z } else w.placeAt(it.X, it.Z, 0) }, i)
await page.waitForTimeout(1500)
const t2 = await page.evaluate(() => document.getElementById('toast').textContent)
console.log('found:', t2); check(/가져다드려요/.test(t2), 'item found')
await page.evaluate(() => { const w = window.__gow.world; if (w.room) w.leaveRoom() })
await face(i, 1.5); await page.waitForTimeout(1500)
const t3 = await page.evaluate(() => document.getElementById('toast').textContent)
console.log('reward:', t3); check(/고마워/.test(t3), 'thanks + credit')
console.log(`ok ${ok} fail ${fail}`, errs.join(' | '))
await browser.close()
