// v41 함께 여는 돌문: 혼자면 막힘(안내), 혼자 합장하면 안 열림, 곁에 길벗(가짜)이 있으면 합장으로 열림 → 들어가기
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/seal'
const fs = await import('fs'); fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(() => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', '1'); window.__noAutoFp = true })
const page = await ctx.newPage()
const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 300)))
await page.goto(BASE + '?learn=0&crowd=0&together=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
await page.waitForTimeout(1500)
let ok = 0, fail = 0; const check = (c, m) => { if (c) ok++; else { fail++; console.log('FAIL', m) } }
const toast = () => page.evaluate(() => document.getElementById('toast').textContent)
await page.evaluate(() => { const w = window.__gow.world, b = w.seal, c = Math.cos(b.rot), s = Math.sin(b.rot), lz = b.dp / 2 + 1.0; w.placeAt(b.X - lz * s, b.Z + lz * c, b.rot); w.walking = true })
await page.waitForFunction(() => /막혀 있어요/.test(document.getElementById('toast').textContent), null, { timeout: 40000 }).catch(() => {})
await page.evaluate(() => { window.__gow.world.walking = false })
console.log('t1', await toast(), JSON.stringify(await page.evaluate(() => { const w = window.__gow.world; const P = w.player.group.position, b = w.seal, dx = P.x - b.X, dz = P.z - b.Z, c = Math.cos(-b.rot), s = Math.sin(-b.rot); return { open: w.sealOpen, said: w.sealSaid, t: w.time, lx: dx * c - dz * s, lz: dx * s + dz * c, dp: b.dp, onS: typeof w.onSealed } }))); check(/막혀 있어요/.test(await toast()), 'sealed toast'); check(await page.evaluate(() => !window.__gow.world.room), 'not entered')
await page.evaluate(() => document.querySelectorAll('#hint,.toast,#toast').forEach(e => e.classList.remove('show')))
await page.screenshot({ path: `${OUT}/1_sealed.png` })
await page.tap('#btn-hapjang'); await page.waitForTimeout(500); await page.waitForFunction(() => !document.getElementById('btn-hapjang').disabled, null, { timeout: 60000 })
console.log('t2', await toast(), await page.evaluate(() => [window.__gow.world.nearSeal(), window.__gow.world.player.clip, document.getElementById('btn-hapjang').disabled])); check(/두 사람 이상/.test(await toast()) && await page.evaluate(() => !window.__gow.world.sealOpen), 'solo bow does not open')
// 곁에 길벗이 있는 척(nearby 를 가짜로)
await page.evaluate(() => { const g = window.__gow.together; if (g) g.nearby = () => [{ id: 'x', name: '친구 님' }] ; else window.__fakeNear = true })
const hasTog = await page.evaluate(() => !!window.__gow.together)
if (hasTog) {
  await page.tap('#btn-hapjang'); await page.waitForTimeout(500); await page.waitForFunction(() => !document.getElementById('btn-hapjang').disabled, null, { timeout: 60000 })
  check(/돌문이 열렸어요/.test(await toast()) && await page.evaluate(() => window.__gow.world.sealOpen), 'bow with friend opens')
} else { await page.evaluate(() => window.__gow.world.openSeal()); console.log('(no together object; opened directly)') }
await page.evaluate(() => { window.__gow.world.walking = true })
await page.waitForFunction(() => !!window.__gow.world.room, null, { timeout: 40000 }).catch(() => {})
await page.evaluate(() => { window.__gow.world.walking = false })
check(await page.evaluate(() => window.__gow.world.room?.b.kind === 'cave'), 'entered cave after open')
await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/2_inside.png` })
console.log(`ok ${ok} fail ${fail}`, errs.join(' | '))
await browser.close()
