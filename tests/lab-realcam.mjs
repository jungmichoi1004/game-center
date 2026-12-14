// 진짜 카메라 경로 시험 (가짜 카메라 영상 = 얼굴 없는 시험 화면). 도구 받기·카메라 열기·「얼굴 없음」 처리까지만 확인한다.
import { chromium, devices } from 'playwright'
const BASE = process.env.BASE || 'http://localhost:3000'
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['camera'] })
const page = await ctx.newPage()
const errs = [], reqs = []
page.on('pageerror', (e) => errs.push(e.message))
page.on('console', (m) => { if (m.type() === 'error' && !/^INFO:/.test(m.text())) errs.push('console: ' + m.text()) })
page.on('request', (r) => reqs.push({ m: r.method(), u: r.url() }))
await page.goto(`${BASE}/games/meditation/lab?design=mirror`, { waitUntil: 'load' })
await page.click('#lb-go')
const t0 = Date.now()
let status = ''
for (let i = 0; i < 90; i++) {
  await page.waitForTimeout(1000)
  status = await page.textContent('#lb-status')
  const m = await page.evaluate(() => window.__lab.metrics)
  if (!status && m.fps > 0) break
}
await page.waitForTimeout(6000)
const info = await page.evaluate(() => ({ on: window.__lab.on, m: window.__lab.metrics, ph: document.getElementById('lb-phtxt').textContent, soft: document.getElementById('lb-soft').textContent }))
console.log('걸린 시간(초)', ((Date.now() - t0) / 1000).toFixed(1))
console.log('켜짐', info.on, '| 상태줄:', JSON.stringify(status), '| fps', info.m.fps.toFixed(1), '| 품질', info.m.quality)
console.log('안내문:', info.ph, '/', info.soft)
console.log('error:', await page.textContent('#lb-status'))
const ext = [...new Set(reqs.filter((r) => !r.u.startsWith(BASE) && !r.u.startsWith('data:') && !r.u.startsWith('blob:')).map((r) => r.m + ' ' + new URL(r.u).host))]
console.log('바깥 요청 대상:', ext.join(' | '))
console.log('POST 등 보냄:', reqs.filter((r) => r.m !== 'GET').length)
console.log('JS 오류:', errs.length ? errs.join(' | ').slice(0, 300) : '없음')
await page.screenshot({ path: 'tests/screenshots/lab/realcam-fake.png' })
await page.click('#lb-go'); await page.waitForTimeout(500)
console.log('끈 뒤 켜짐 여부:', await page.evaluate(() => window.__lab.on))
await browser.close()
