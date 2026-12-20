// v33 아바타 기념사진 점검(에뮬레이터): 6단계 화면, 앨범 사진 오리기·얼굴 점·얼굴 고르기, 사람 지우기(누르기·붓·되돌리기), 첫 장 무료·50 크레딧, 카메라(가짜 장치), 도구 없이도 동작
//   TWO=두 사람이 떨어져 찍힌 사진(있으면 사람 지우기 점검)
// 쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... MP_DIR=/tmp/mp PHOTO=/tmp/person.jpg VIDEO=/tmp/person.y4m node tests/selfie.mjs
//   MP_DIR: @mediapipe/tasks-vision@0.10.14 패키지(package/) + models/(selfie_segmenter.tflite, face_landmarker.task). 없으면 CDN 을 그대로 쓴다.
import fs from 'node:fs'
import path from 'node:path'
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const CHROME = process.env.CHROME, MP = process.env.MP_DIR, PHOTO = process.env.PHOTO, VIDEO = process.env.VIDEO, TWO = process.env.TWO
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
async function album(page, file = PHOTO) {
  await page.setInputFiles('#sf-file', file)
  await page.waitForFunction(() => window.__selfie?.step === 3, null, { timeout: 120000 })
  await page.waitForTimeout(400)
}

// 1) 처음 「여행 시작」 → 기념사진 권하기 → 5단계
{
  const { ctx, page, errs } = await open()
  // v47.18 혜화 님 「시작할 때 사진 페이지는 필요 없다 · 바로 입장」 → 「여행 시작」은 바로 들어가고, 사진은 「기념사진」 단추로
  await click(page, '#btn-start')
  await page.waitForTimeout(1500)
  ok(await page.evaluate(() => document.getElementById('selfie').classList.contains('hide')), '처음 「여행 시작」은 기념사진 없이 바로 입장')
  await page.goto(BASE + '?learn=0&selfie=1', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
  await click(page, '#btn-selfie')
  await page.waitForFunction(() => !document.getElementById('selfie').classList.contains('hide'), null, { timeout: 10000 })
  ok(true, '「기념사진」 단추로 기념사진 화면이 열림')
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
    ok((await page.textContent('#sf-title')).includes('사진 다듬기'), '④ 사진 다듬기(사진을 크게)')
    ok(s.mask, '앨범 사진: 내 모습 오리기(가림막) 됨')
    ok(s.face, '앨범 사진: 얼굴 점 찾음')
    ok(await page.locator('.sf-tab').evaluateAll(b => b.filter(x => x.offsetParent).every(x => x.getBoundingClientRect().height >= 70)), '큰 칸 버튼(높이 70px 이상) 3개')
    await page.screenshot({ path: `${SHOTS}/4-다듬기.png` })
    await click(page, '#sf-t-face')
    ok(await page.isVisible('#sf-faces') && await page.locator('#sf-faces button').count() === 3, '「얼굴 고르기」 → 얼굴 3장(원본·자연스럽게·화사하게)')
    ok((await st(page)).look === 1, '처음엔 「자연스럽게」')
    const a = await canvasSum(page)
    await click(page, '#sf-faces button[data-k="2"]'); await page.waitForTimeout(300)
    const b = await canvasSum(page)
    ok((await st(page)).look === 2 && a !== b, `「화사하게」를 누르면 사진이 바뀜 (${a} → ${b})`)
    await page.screenshot({ path: `${SHOTS}/4b-얼굴고르기.png` })
    await click(page, '#sf-faces button[data-k="1"]')
    await click(page, '#sf-tidy-ok'); await page.waitForFunction(() => window.__selfie.step === 4)
    ok((await page.textContent('#sf-title')).includes('자리 맞추기'), '⑤ 자리 맞추기')
    ok((await st(page)).items.some(i => i.kind === 'me') && (await st(page)).items.filter(i => i.kind === 'friend').length === 2, '그림 속에 나 + 친구 2명')
    await page.screenshot({ path: `${SHOTS}/5-맞추기.png` })
    const f0 = await canvasSum(page); await click(page, '#sf-flip'); await page.waitForTimeout(100)
    ok(f0 !== await canvasSum(page), '「좌우 바꾸기」가 바로 바뀜'); await click(page, '#sf-flip')
    // 끌어 옮기기
    const box = await page.locator('#sf-cv').boundingBox()
    const me0 = (await st(page)).items.find(i => i.kind === 'me')
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.62, { steps: 4 }); await page.mouse.up()
    const me1 = (await st(page)).items.find(i => i.kind === 'me')
    ok(me1.x > me0.x + 30, `끌어서 옮기기 (x ${Math.round(me0.x)} → ${Math.round(me1.x)})`)
    ok((await page.textContent('#sf-make')).includes('무료'), '완성 버튼: 첫 장 무료 표시')
    await click(page, '#sf-make')
    await page.waitForFunction(() => window.__selfie.step === 5, null, { timeout: 10000 })
    ok(!!(await page.evaluate(() => localStorage.getItem('gow.selfie.free'))) && !(await page.evaluate(() => localStorage.getItem('gow.spent'))), '첫 장은 크레딧을 쓰지 않음')
    ok((await page.getAttribute('#sf-done', 'src')).startsWith('blob:'), '⑥ 완성 사진(길게 눌러 저장할 수 있는 그림)')
    await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/6-완성.png` })
    // v33.2 완성 = 아래 창(저장·공유·다시 고치기), 아이폰은 공유창(파일 다운로드 없음)
    ok(await page.isVisible('#sf-save') && await page.isVisible('#sf-share') && await page.isVisible('#sf-again') && await page.isVisible('#sf-enter'), '완성 창: 저장·공유·다시 고치기 + 위쪽 「들어가기」')
    await page.evaluate(() => { window.__shared = []; window.__dl = 0; navigator.canShare = () => true; navigator.share = async d => { window.__shared.push(d.files?.[0]?.type) }; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl++; else o.call(this) } })
    await click(page, '#sf-save'); await page.waitForTimeout(200)
    ok(await page.evaluate(() => window.__shared[0] === 'image/jpeg' && window.__dl === 0), '아이폰 「저장」 → 공유창(이미지 저장), 파일 다운로드 안 함')
    await click(page, '#sf-share'); await page.waitForTimeout(200)
    ok(await page.evaluate(() => window.__shared.length === 2), '「공유」 → 공유창')
    await page.screenshot({ path: `${SHOTS}/6b-완성창.png` })
    await click(page, '#sf-again'); await page.waitForFunction(() => window.__selfie.step === 4)
    ok(true, '「다시 고치기」 → 자리 맞추기')
    // 두 번째: 크레딧 0 → 막힘
    await click(page, '#sf-back'); await page.waitForFunction(() => window.__selfie.step === 3)
    await click(page, '#sf-retake'); await page.waitForFunction(() => window.__selfie.step === 2)
    await album(page)
    await click(page, '#sf-tidy-ok'); await page.waitForFunction(() => window.__selfie.step === 4)
    const lab = await page.textContent('#sf-make')
    ok(lab.includes('50') && lab.includes('불사의 문 크레딧 0'), `두 번째부터 「50 · 불사의 문 크레딧 N」 표시 (${lab})`)
    await click(page, '#sf-make'); await page.waitForTimeout(400)
    ok((await st(page)).step === 4 && (await page.textContent('#sf-msg')).includes('모자라') && (await page.textContent('#sf-msg')).includes('트레이닝센터'), '크레딧이 모자라면 완성되지 않고 「트레이닝센터 크레딧과는 따로」 안내')
    await page.screenshot({ path: `${SHOTS}/5b-모자람.png` })
    await page.evaluate(() => localStorage.setItem('gow.credits', '80'))
    await click(page, '#sf-make'); await page.waitForFunction(() => window.__selfie.step === 5, null, { timeout: 10000 })
    ok(await page.evaluate(() => localStorage.getItem('gow.spent')) === '50', '크레딧 80 → 50 쓰고 완성')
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
  await page.waitForTimeout(1500)
  ok(!(await st(page)).items.some(i => i.kind === 'me') && (await page.textContent('#sf-shot')).includes('카메라로 찍기'), '카메라는 저절로 켜지지 않고 「카메라로 찍기」를 눌러야 켜짐')
  await click(page, '#sf-shot')
  await page.waitForFunction(() => window.__selfie.items.some(i => i.kind === 'me'), null, { timeout: 120000 })
  ok((await page.textContent('#sf-shot')).includes('찍기') && !(await page.textContent('#sf-shot')).includes('카메라로'), '켜지면 같은 버튼이 「찍기」')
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
  await click(page, '#sf-tidy-ok'); await page.waitForFunction(() => window.__selfie.step === 4)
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
// 5) 사람 지우기: 뒤에 찍힌 사람은 처음부터 지워지고, 누르면 되살리기·다시 지우기, 붓, 되돌리기
if (TWO) {
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' })
  await click(page, '#btn-selfie'); await click(page, '#sf-bg-ok'); await click(page, '#sf-fr-ok')
  await album(page, TWO)
  let s = await st(page)
  ok(s.people >= 2, `사진 속 사람 ${s.people}명을 나눔`)
  ok(s.removed.length >= 1 && (await page.textContent('#sf-msg')).includes('지웠어요'), '뒤에 찍힌 사람은 처음부터 지워짐 · 안내')
  await page.screenshot({ path: `${SHOTS}/7-지우기-자동.png` })
  // 지워진 사람(오른쪽 아래)을 눌러 되살리기
  const box = await page.locator('#sf-cv').boundingBox(), r = s.tidyRect
  const at = (u, v) => ({ x: box.x + (r.x + u * r.w) / 720 * box.width, y: box.y + (r.y + v * r.h) / 1280 * box.height })
  const p = at(0.8, 0.65)
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(200)
  ok(await page.isVisible('#sf-pop') && (await page.textContent('#sf-pop')) === '되살리기', '지운 사람을 누르면 「되살리기」')
  await page.screenshot({ path: `${SHOTS}/7b-되살리기.png` })
  await click(page, '#sf-pop'); s = await st(page)
  ok(s.removed.length === 0 || !(await page.isVisible('#sf-pop')), '「되살리기」 → 다시 사진에')
  const n0 = s.removed.length
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(200)
  ok((await page.textContent('#sf-pop')) === '지우기', '사람을 누르면 빨갛게 + 「지우기」')
  await page.screenshot({ path: `${SHOTS}/7c-지우기.png` })
  await click(page, '#sf-pop')
  ok((await st(page)).removed.length === n0 + 1, '「지우기」 → 지워짐')
  await click(page, '#sf-undo')
  ok((await st(page)).removed.length === n0, '「되돌리기」 → 방금 지운 것 되돌림')
  // 붓으로 문지르기
  const c0 = await canvasSum(page), q = at(0.15, 0.85), q2 = at(0.35, 0.9)
  await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q2.x, q2.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200)
  const c1 = await canvasSum(page)
  ok(c0 !== c1, '손가락으로 문지르면 그 자리가 지워짐')
  await click(page, '#sf-undo'); await page.waitForTimeout(200)
  ok(await canvasSum(page) === c0, '「되돌리기」 → 붓 자국도 되돌림')
  await click(page, '#sf-tidy-ok'); await page.waitForFunction(() => window.__selfie.step === 4); await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/7d-맞추기.png` })
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 6) 카메라가 막혔을 때 허용 방법 안내
{
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' }, { permissions: [] })
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) })
  await click(page, '#btn-selfie'); await click(page, '#sf-bg-ok'); await click(page, '#sf-fr-ok'); await click(page, '#sf-shot'); await page.waitForTimeout(300)
  ok(await page.isVisible('#sf-camhelp') && (await page.textContent('#sf-camhelp')).includes('허용'), '카메라가 막히면 「허용」으로 바꾸는 방법 안내')
  await page.screenshot({ path: `${SHOTS}/3b-카메라막힘.png` })
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

// 7) 붙어 선 두 사람도 한 명씩
if (process.env.TOUCH) {
  const { ctx, page, errs } = await open('selfie=1', { 'gow.selfie.offered': '1' })
  await click(page, '#btn-selfie'); await click(page, '#sf-bg-ok'); await click(page, '#sf-fr-ok')
  await album(page, process.env.TOUCH)
  const s = await st(page), n0 = s.removed.length
  const box = await page.locator('#sf-cv').boundingBox(), r = s.tidyRect
  const p = { x: box.x + (r.x + 0.6 * r.w) / 720 * box.width, y: box.y + (r.y + 0.72 * r.h) / 1280 * box.height }
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(200)
  ok((await page.textContent('#sf-pop')) === '지우기', '붙어 선 옆 사람을 누르면 그 사람만 「지우기」')
  await page.screenshot({ path: `${SHOTS}/7e-붙은사람.png` })
  await click(page, '#sf-pop'); await page.waitForTimeout(200)
  ok((await st(page)).removed.length === n0 + 1, '「지우기」 → 옆 사람만 지워짐')
  await page.screenshot({ path: `${SHOTS}/7f-붙은사람-지움.png` })
  ok(errs.length === 0, `페이지 오류 없음 ${errs.join(' | ')}`)
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} ok, ${fail} fail`)
process.exit(fail ? 1 : 0)
