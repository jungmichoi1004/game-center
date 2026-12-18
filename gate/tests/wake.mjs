// v36 걷는 동안 휴대폰 화면이 꺼지지 않게(Wake Lock, 안 되면 소리 없는 작은 영상) — 혜화 님 「화면이 어두워지면서 꺼진다」
//   쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... node tests/wake.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m) }
for (const mode of ['lock', 'video']) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  await ctx.addInitScript(mode => {
    window.__wl = []
    if (mode === 'lock') {
      const s = () => { const o = { released: false, release: async () => { o.released = true }, addEventListener() {} }; window.__wl.push(o); return o }
      Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => s() }, configurable: true })
    } else Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true })
  }, mode)
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&voice=0', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  ok(await page.evaluate(() => window.__wl.length === 0 && !document.querySelector('video')), `${mode}: 첫 화면에서는 아직 켜 두지 않음`)
  await page.tap('#btn-start'); await page.waitForTimeout(3000)
  if (mode === 'lock') {
    ok(await page.evaluate(() => window.__wl.length === 1), '여행을 시작하면 화면 켜 두기(Wake Lock) 요청')
    // 다른 앱 다녀옴: 휴대폰이 잠금을 풀었다가 다시 보이면 다시 요청
    await page.evaluate(() => { window.__wl[0].released = true; Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
    await page.waitForTimeout(500)
    ok(await page.evaluate(() => window.__wl.length === 2), '다시 보이면 다시 요청')
  } else {
    const v = await page.evaluate(() => { const v = document.querySelector('video'); return v ? { src: v.src, muted: v.muted, loop: v.loop, inline: v.hasAttribute('playsinline') } : null })
    ok(!!v && /keepawake\.mp4/.test(v.src) && v.muted && v.loop && v.inline, `Wake Lock 이 없으면 소리 없는 작은 영상 반복 ${JSON.stringify(v)}`)
  }
  ok(!errs.length, `${mode}: 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}
console.log(`\n${pass} PASS / ${fail} FAIL`)
await browser.close(); process.exit(fail ? 1 : 0)
