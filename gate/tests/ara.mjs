// v49 아라연잎찐빵 함안본점 시험: 세계마다 큰길에서 먼 곳에 있나 · 이정표에 없나 · 들어서면 찾음(크레딧) · 소향이 묻고 · 고르면 건네받기. 사진
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const OUT = process.env.OUT || '/tmp/ara', WS = (process.env.W || '1').split(',').map(Number)
const fs = await import('fs'); fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = 0, fail = 0; const check = (c, m) => { if (c) ok++; else { fail++; console.log('FAIL', m) } }
for (const W of WS) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(w => { localStorage.setItem('gow.open', '10'); localStorage.setItem('gow.world', String(w)); window.__noAutoFp = true }, W)
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 300)))
  await page.goto(BASE + '?learn=0&crowd=0&together=0', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  await page.tap('#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  await page.waitForTimeout(1500)
  const info = await page.evaluate(() => {
    const w = window.__gow.world, A = w.land.ara
    if (!A) return null
    const sg = (w.signs?.list ?? []).flatMap(s => (s.arms ?? []).map(a => a.name ?? a.to ?? ''))
    const road = Math.abs(window.__gow.locate(A.X, A.Z).x)
    return { X: A.X, Z: A.Z, road, hidden: w.land.paths.filter(p => p.hidden).length, signHit: sg.some(n => String(n).includes('찐빵')), found: w.ara.found, staff: w.ara.staff.length }
  })
  console.log(`W${W}`, JSON.stringify(info))
  check(!!info, `W${W} has shop`); if (!info) { await ctx.close(); continue }
  check(info.hidden === 1, `W${W} one hidden trail`); check(!info.signHit, `W${W} not on signposts`); check(!info.found, `W${W} not found at start`)
  // 멀리서(약 70m) 김 기둥
  await page.evaluate(() => { const w = window.__gow.world, A = w.land.ara, X = A.X - A.ux * 70, Z = A.Z - A.uz * 70; w.placeAt(X, Z, Math.atan2(A.X - X, -(A.Z - Z))) })
  await page.waitForTimeout(2500); await page.screenshot({ path: `${OUT}/w${W}_1_far.png` })
  // 마당 들머리에서 가게를 바라보며
  await page.evaluate(() => { const w = window.__gow.world, A = w.land.ara, X = A.X - A.ux * 19, Z = A.Z - A.uz * 19; w.placeAt(X, Z, Math.atan2(A.X - X, -(A.Z - Z))) })
  await page.waitForTimeout(4000)
  const t1 = await page.evaluate(() => document.getElementById('toast').textContent)
  check(/찾았어요/.test(t1), `W${W} found toast: ${t1}`)
  await page.screenshot({ path: `${OUT}/w${W}_2_yard.png` })
  await page.evaluate(() => { const w = window.__gow.world, A = w.land.ara, X = A.X - A.ux * 8, Z = A.Z - A.uz * 8; w.placeAt(X, Z, Math.atan2(A.X - X, -(A.Z - Z))) })
  await page.waitForFunction(() => !document.getElementById('ara-ask').classList.contains('hide'), null, { timeout: 200000 }).catch(() => {})   // 머리 없는 시험 브라우저는 실제보다 10배쯤 느리다
  const asked = await page.evaluate(() => !document.getElementById('ara-ask').classList.contains('hide'))
  check(asked, `W${W} asked`)
  await page.screenshot({ path: `${OUT}/w${W}_3_ask.png` })
  if (asked && !process.env.SKIPEAT) {
    await page.tap('#ara-ask button[data-f="bun"]')
    await page.waitForTimeout(3000); await page.screenshot({ path: `${OUT}/w${W}_4_make.png` })
    await page.waitForFunction(() => /냠냠/.test(document.getElementById('toast').textContent), null, { timeout: 240000 }).catch(() => {})
    const t2 = await page.evaluate(() => document.getElementById('toast').textContent)
    check(/냠냠/.test(t2), `W${W} got bun: ${t2}`)
    await page.screenshot({ path: `${OUT}/w${W}_5_eat.png` })
  }
  check(!errs.length, `W${W} errors ${errs.join(' | ')}`)
  await ctx.close()
}
console.log(`ok ${ok} fail ${fail}`)
await browser.close()
