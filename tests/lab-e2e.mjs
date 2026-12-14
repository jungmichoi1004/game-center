// 카메라 실험 화면 시험 (모의 신호). node tests/lab-e2e.mjs
import { chromium, devices } from 'playwright'
const BASE = process.env.BASE || 'http://localhost:3000'
const DEV = process.env.DEV || 'iPhone 13'
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const browser = await chromium.launch()
const ctx = await browser.newContext({ ...devices[DEV] })
const page = await ctx.newPage()
const errs = [], reqs = []
page.on('pageerror', (e) => errs.push(e.message))
page.on('request', (r) => reqs.push({ m: r.method(), u: r.url() }))
const resp = await page.goto(`${BASE}/games/meditation/lab?mock=1`, { waitUntil: 'load' })
check('페이지 열림 200', resp.status() === 200)
check('이 페이지에서만 카메라 허용 헤더', /camera=\(self\)/.test(resp.headers()['permissions-policy'] || ''))
const other = await page.request.get(`${BASE}/games/meditation`)
check('다른 화면은 카메라 막힘', /camera=\(\)/.test(other.headers()['permissions-policy'] || ''))
check('처음엔 카메라 꺼짐', await page.evaluate(() => !window.__lab.on))
// 탭 3개 + 호흡 3개
check('디자인 탭 3개', (await page.$$('.lb-tab')).length === 3)
check('호흡 버튼 3개 (한숨 없음)', JSON.stringify(await page.$$eval('.lb-prog', (b) => b.map((x) => x.dataset.p))) === JSON.stringify(['box', 'bhramari', 'breathing_478']))
// 켜기
await page.click('#lb-mock')
await page.waitForTimeout(1500)
check('모의 켜짐', await page.evaluate(() => window.__lab.on))
// 15초 모은 뒤: 숨과 머리 움직임이 같이 간다고 읽혀야 함
await page.waitForTimeout(15000)
const m = await page.evaluate(() => window.__lab.metrics)
check('측정 상태 ok', m.quality === 'ok', m.quality)
check('끄덕임·위아래 상관 |r|>0.8', Math.abs(m.rPitch) > 0.8 && Math.abs(m.rY) > 0.8, `pitch ${m.rPitch.toFixed(2)} y ${m.rY.toFixed(2)}`)
check('얼굴 크기 상관 |r|>0.8', Math.abs(m.rSize) > 0.8, m.rSize.toFixed(2))
check('한 줄 말에 숫자·점수 없음', !/\d|점수|등급|순위/.test(m.line), m.line)
// 디자인 전환
for (const d of ['gauge', 'calm', 'mirror']) {
  await page.click(`.lb-tab[data-d="${d}"]`)
  await page.waitForTimeout(400)
  check(`디자인 ${d} 전환`, await page.evaluate((x) => window.__lab.design() === x, d))
}
// 호흡 바꾸면 껐다 다시 켬 + 4-7-8 에서 입 기대
await page.click('.lb-prog[data-p="breathing_478"]')
await page.waitForTimeout(800)
check('호흡 바꿔도 이어서 켜짐', await page.evaluate(() => window.__lab.on))
// 글자 크기 18px 이상 / 버튼 56px 이상
const small = await page.evaluate(() => {
  const out = []
  document.querySelectorAll('#lab *').forEach((el) => {
    if (!el.childNodes.length) return
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!hasText) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return
    if (parseFloat(cs.fontSize) < 17.9) out.push(el.className + ':' + cs.fontSize)
  })
  return out
})
check('모든 글자 18px 이상', small.length === 0, small.join(',').slice(0, 120))
const smallBtn = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 55.5).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().height)))
check('모든 버튼 높이 56px 이상', smallBtn.length === 0, smallBtn.join(','))
// 개인정보: 저장·전송 없음
const posts = reqs.filter((r) => r.m !== 'GET')
check('보낸 POST/PUT 요청 0개', posts.length === 0, posts.map((r) => r.m + ' ' + r.u).join(' | '))
const api = reqs.filter((r) => /\/api\//.test(r.u))
check('/api 호출 0개', api.length === 0, api.map((r) => r.u).join(' | '))
const ext = reqs.filter((r) => !r.u.startsWith(BASE) && !r.u.startsWith('data:') && !r.u.startsWith('blob:'))
check('바깥 주소 요청 0개 (모의 신호에서는 도구 안 받음)', ext.length === 0, ext.map((r) => r.u).join(' | ').slice(0, 160))
const ls = await page.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)))
check('localStorage/sessionStorage 에 아무것도 안 씀', ls.length === 0, ls.join(','))
// 끄기
await page.click('#lb-mock')
await page.waitForTimeout(500)
check('끄면 꺼짐', await page.evaluate(() => !window.__lab.on))
check('JS 오류 없음', errs.length === 0, errs.join(' | ').slice(0, 160))
await browser.close()
console.log(`${DEV}: ${pass}/${pass + fail} 통과`)
process.exit(fail ? 1 : 0)
