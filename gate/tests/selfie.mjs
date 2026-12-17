// v33 아바타 기념사진 점검(에뮬레이터): 5단계 화면, 앨범 사진 오리기·얼굴 점·보정, 첫 장 무료·100 크레딧, 카메라(가짜 장치), 도구 없이도 동작
// 쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... MP_DIR=/tmp/mp PHOTO=/tmp/person.jpg VIDEO=/tmp/person.y4m node tests/selfie.mjs
//   MP_DIR: @mediapipe/tasks-vision@0.10.14 패키지(package/) + models/(selfie_segmenter.tflite, face_landmarker.task). 없으면 CDN 을 그대로 쓴다.
import fs from 'node:fs'
import path from 'node:path'
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const CHROME = process.env.CHROME, MP = process.env.MP_DIR, PHOTO = process.env.PHOTO, VIDEO = process.env.VIDEO
const SHOTS = process.env.SHOTS || '/tmp/selfie-shots'
fs.mkdirSync(SHOTS, { recursive: true })
let pass = 0, fail = 0
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'ok  ' : 'FAIL', m) }
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(VIDEO ? [`--use-file-for-fake-video-capture=${VIDEO}`] : [])]
const browser = await chromium.launch({ executablePath: CHROME, args })

async function route(ctx, noMp = false) {
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision/, r => {
    if (noMp) return r.abort()
    if (!MP) return r.continue()
    const f = path.join(MP, 'package', new URL(r.request().url()).pathname.replace(/^.*tasks-vision@[^/]+\//, ''))
    return r.fulfill({ path: f, contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } })
  })
  await ctx.route(/storage\.googleapis\.com\/mediapipe-models/, r => {
    if (noMp) return r.abort()
    if (!MP) return r.continue()
    return r.fulfill({ path: path.join(MP, 'models', path.basename(new URL(r.request().url()).pathname)), headers: { 'access-control-allow-origin': '*' } })
  })
}
async function open(q = 'selfie=1', seed = {}, opt = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['camera'], ...opt })
  await route(ctx, !!opt.noMp)
  await ctx.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); window.__noAutoFp = true
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v)
  }, seed)
  const page = await ctx.newPage(); const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  await page.goto(BASE + '?learn=0&' + q, { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  return { ctx, page, errs }
}
const st = page => page.evaluate(() => window.__selfie)
const click = (page, sel) => page.evaluate(s => document.querySelector(s).click(), sel)
const canvasSum = page => page.evaluate(() => { const c = document.getElementById('sf-cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 97) s += d[i]; return s })
async function album(page) {
  await page.setInputFiles('#sf-file', PHOTO)
  await page.waitForFunction(() => window.__selfie?.step === 3, null, { timeout: 120000 })
  await page.waitForTimeout(400)
}

// 1) 처음 「여행 시작」 → 기념사진 권하기 → 5단계
{
  const { ctx, page, errs } = await open()
  await click(page, '#btn-start')
  await page.waitForFunction(() => !document.getElementById('selfie').classList.contains('hide'), null, { timeout: 10000 })
  ok(true, '처음 「여행 시작」을 누르면 기념사진 화면이 열림')
  ok((await page.textContent('#sf-title')).includes('배경 고르기'), '① 배경 고르기')
  ok(await page.locator('#sf-bgs button').count() === 1 && await page.locator('#sf-bgs .sf-soon').count() === 1, '배경은 천불암 1개 + 「곧 열려요」 자리')
  await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/1-배경.png` })
  await click(page, '#sf-bg-ok')
  ok((await page.textContent('#sf-title')).includes('친구'), '② 친구 고르기')
  ok(await page.locator('#sf-friends button').count() === 13, '친구 13명(아이 12 + 단호스님)')
  ok(JSON.stringify((await st(page)).picked) === '["monk","danho"]', '처음엔 고른 아이 + 단호스님')
  await click(page, '#sf-friends button[data-id="tiger"]')
  ok(JSON.stringify((await st(page)).picked) === '["danho","tiger"]', '세 번째를 고르면 가장 먼저 고른 친구가 빠짐(최대 2명)')
  await click(page, '#sf-friends button[data-id="tiger"]'); await click(page, '#sf-friends button[data-id="monk"]')
  await page.waitForTimeout(800); await page.screenshot({ path: `${SHOTS}/2-친구.png` })
  await click(page, '#sf-fr-ok')
  ok((await page.textContent('#sf-title')).includes('찍기'), '③ 찍기')
  if (PHOTO) {
    await album(page)
    const s = await st(page)
    ok(s.mask, '앨범 사진: 내 모습 오리기(가림막) 됨')
    ok(s.face, '앨범 사진: 얼굴 점 찾음')
    ok(s.items.some(i => i.kind === 'me') && s.items.filter(i => i.kind === 'friend').length === 2, '그림 속에 나 + 친구 2명')
    await page.screenshot({ path: `${SHOTS}/4-맞추기.png` })
    const a = await canvasSum(page)
    for (const id of ['#sf-b-smooth', '#sf-b-white', '#sf-b-slim', '#sf-b-eye']) await page.evaluate(i => { const e = document.querySelector(i); e.value = '100'; e.dispatchEvent(new Event('input')) }, id)
    await page.waitForTimeout(300)
    const b = await canvasSum(page)
    ok(a !== b, `얼굴 보정 슬라이더가 사진을 바꿈 (${a} → ${b})`)
    await page.screenshot({ path: `${SHOTS}/4b-보정최대.png` })
    for (const id of ['#sf-b-smooth', '#sf-b-white', '#sf-b-slim', '#sf-b-eye']) await page.evaluate(i => { const e = document.querySelector(i); e.value = i.includes('smooth') ? '50' : i.includes('white') ? '30' : '25'; e.dispatchEvent(new Event('input')) }, id)
    // 끌어 옮기기
    const box = await page.locator('#sf-cv').boundingBox()
    const me0 = (await st(page)).items.find(i => i.kind === 'me')
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.62, { steps: 4 }); await page.mouse.up()
    const me1 = (await st(page)).items.find(i => i.kind === 'me')
    ok(me1.x > me0.x + 30, `끌어서 옮기기 (x ${Math.round(me0.x)} → ${Math.round(me1.x)})`)
    ok((await page.textContent('#sf-make')).includes('무료'), '완성 버튼: 첫 장 무료 표시')
    await click(page, '#sf-make')
    await page.waitForFunction(() => window.__selfie.step === 4, null, { timeout: 10000 })
    ok(!!(await page.evaluate(() => localStorage.getItem('gow.selfie.free'))) && !(await page.evaluate(() => localStorage.getItem('gow.spent'))), '첫 장은 크레딧을 쓰지 않음')
    ok((await page.getAttribute('#sf-done', 'src')).startsWith('blob:'), '⑤ 완성 사진(길게 눌러 저장할 수 있는 그림)')
    await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/5-완성.png` })
    // 두 번째: 크레딧 0 → 막힘
    await click(page, '#sf-again'); await page.waitForFunction(() => window.__selfie.step === 2)
    await album(page)
    ok((await page.textContent('#sf-make')).includes('100 크레딧'), '두 번째부터 「100 크레딧」 표시')
    await click(page, '#sf-make'); await page.waitForTimeout(400)
    ok((await st(page)).step === 3 && (await page.textContent('#sf-msg')).includes('모자라'), '크레딧이 모자라면 완성되지 않고 안내')
    await page.evaluate(() => localStorage.setItem('gow.credits', '150'))
    await click(page, '#sf-make'); await page.waitForFunction(() => window.__selfie.step === 4, null, { timeout: 10000 })
    ok(await page.evaluate(() => localStorage.getItem('gow.spent')) === '100', '크레딧 150 → 100 쓰고 완성')
    await click(page, '#sf-enter')
    await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
    ok(true, '「불사의 문 들어가기」 → 여행 시작')
  }
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 2) 두 번째 「여행 시작」은 바로 출발 · 타이틀 「기념사진」 버튼
{
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' })
  ok(await page.isVisible('#btn-selfie'), '타이틀에 「기념사진」 버튼')
  await click(page, '#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  ok(await page.evaluate(() => document.getElementById('selfie').classList.contains('hide')), '한 번 권한 뒤에는 바로 출발')
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 3) 카메라(가짜 장치)
if (VIDEO) {
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' })
  await click(page, '#btn-selfie'); await click(page, '#sf-bg-ok'); await click(page, '#sf-fr-ok')
  await page.waitForFunction(() => window.__selfie.items.some(i => i.kind === 'me'), null, { timeout: 120000 })
  await page.waitForTimeout(1500)
  ok(true, '카메라 화면에 내 모습이 실시간으로 들어감')
  await page.screenshot({ path: `${SHOTS}/3-찍기.png` })
  await click(page, '#sf-shot')
  await page.waitForFunction(() => window.__selfie.step === 3, null, { timeout: 60000 })
  ok((await st(page)).mask, '찍은 사진 오리기 됨')
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 4) 도구(MediaPipe)를 못 받아도 사진 액자로 계속
if (PHOTO) {
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' }, { noMp: true, permissions: [] })
  await click(page, '#btn-selfie'); await click(page, '#sf-bg-ok'); await click(page, '#sf-fr-ok')
  await album(page)
  const s = await st(page)
  ok(!s.mask && s.items.some(i => i.kind === 'me'), '오리기 도구 없이도 사진 액자로 넣어짐')
  await page.screenshot({ path: `${SHOTS}/6-도구없음.png` })
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 5) 테스트 브라우저(?selfie 없음)에서는 권하지 않음 → 기존 점검이 그대로 돈다
{
  const { ctx, page } = await open('x=1')
  await click(page, '#btn-start')
  await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  ok(true, '자동 점검 브라우저에서는 바로 출발(기존 e2e 영향 없음)')
  await ctx.close()
}
await browser.close()
console.log(`\n${pass} ok, ${fail} fail`)
process.exit(fail ? 1 : 0)
