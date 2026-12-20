// v37 문제 공유 시험 — 이미지 카드(QR·주소·홍보) · 따로 열리는 답 페이지 /q/<key>(미리보기 글에 문제) · 답 페이지 홍보 칸
//   로컬 wrangler(DEVELOP §7-1)에서: BASE='http://127.0.0.1:3200/' CHROME=... node tests/share-page.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:3200/'
const OUT = process.env.OUT || '/tmp/shots-share'; fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
await page.goto(BASE + '?api=1&learn=0', { waitUntil: 'load' })
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 60000 })
await page.tap('#btn-start')
await page.waitForFunction(() => document.getElementById('title').classList.contains('hide'), null, { timeout: 20000 })
await page.waitForTimeout(1500)
await page.evaluate(() => { const w = window.__gow.world; w.d = 105; w.x = w.targetX = 0; w.walking = true })
await page.waitForTimeout(1500)
await page.evaluate(() => { window.__gow.world.d = 113.97 })
await page.waitForFunction(() => window.__gow.world.arrived, null, { timeout: 20000 })
await page.tap('#btn-skip').catch(() => {})
await page.waitForSelector('#gate-quiz.show', { timeout: 30000 })
await page.waitForTimeout(600)
await page.evaluate(() => document.getElementById('btn-friend').click())
await page.waitForFunction(() => document.getElementById('ask-sheet').dataset.state === 'ready', null, { timeout: 20000 })
await page.waitForFunction(() => document.getElementById('ask-card').src.startsWith('data:'), null, { timeout: 20000 })
const s = await page.evaluate(() => ({ url: window.__askUrl(), btns: [...document.querySelectorAll('.askshare button:not(.hide)')].map(b => b.id), w: document.getElementById('ask-card').naturalWidth, h: document.getElementById('ask-card').naturalHeight }))
ok(/\/q\/[A-Za-z0-9_-]{32}$/.test(s.url), `공유 주소가 따로 열리는 답 페이지 /q/… (${s.url})`)
ok(s.btns[0] === 'ask-img' && s.btns.includes('ask-open') && s.btns.includes('ask-copy'), `버튼: 이미지로 공유가 맨 앞 (${s.btns.join(',')})`)
ok(s.w === 720 && s.h > 900, `문제 그림 720×${s.h}`)
await page.screenshot({ path: `${OUT}/1_sheet.png` })
fs.writeFileSync(`${OUT}/2_card.jpg`, Buffer.from((await page.evaluate(() => document.getElementById('ask-card').src)).split(',')[1], 'base64'))
// 이미지로 공유 → 공유창에 그림 + 링크
const shared = await page.evaluate(async () => { const got = []; navigator.canShare = () => true; navigator.share = async d => { got.push({ type: d.files?.[0]?.type, name: d.files?.[0]?.name, text: d.text }) }; document.getElementById('ask-img').click(); await new Promise(r => setTimeout(r, 1500)); return got })
ok(shared[0]?.type === 'image/jpeg' && shared[0].text.includes(s.url) && /불사의 문/.test(shared[0].text), `이미지로 공유: 그림(jpeg) + 불사의 문 안내 + 링크`)
// 답 페이지 보기 → 새 창
const [pop] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(() => document.getElementById('ask-open').click())])
await pop.waitForLoadState('load')
ok(pop.url() === s.url, '「답 페이지 보기」가 새 창으로 답 페이지를 연다')
await pop.close()

// 친구 쪽: 다른 기기(새 브라우저 맥락)에서 링크를 연다
const fctx = await browser.newContext({ ...devices['Galaxy S9+'] })
const f = await fctx.newPage()
f.on('pageerror', e => errors.push('friend: ' + e))
const html = await (await fetch(s.url)).text()
ok(/og:description" content="「천불암」 앞의 물음: /.test(html) && /<base href="\/">/.test(html), '링크 미리보기 글(og)에 문 이름과 문제가 들어간다')
await f.goto(s.url, { waitUntil: 'load' })
await f.waitForFunction(() => document.querySelectorAll('#cs .c').length > 0, null, { timeout: 15000 })
const fv = await f.evaluate(() => ({ q: document.getElementById('qt').textContent, img: document.querySelector('.promo img').naturalWidth, play: document.getElementById('play').href, hero: document.querySelector('.hero img').naturalWidth }))
ok(fv.q.length > 5 && fv.img > 0 && fv.hero > 0, `답 페이지가 /q/ 아래에서도 문제·그림을 보인다 (${fv.q.slice(0, 20)}…)`)
ok(new URL(fv.play).pathname === '/' , `「나도 불사의 문 걸어 보기」 → 게임 첫 화면 (${fv.play})`)
await f.screenshot({ path: `${OUT}/3_friend_top.png` })
await f.tap('#cs .c >> nth=0'); await f.tap('#send')
await f.waitForFunction(() => !document.getElementById('sent').classList.contains('hide'), null, { timeout: 10000 })
ok(/걸어 보세요/.test(await f.textContent('#sent')), '답을 보낸 뒤 「기다리는 동안 불사의 문을 걸어 보세요」')
await f.evaluate(() => document.getElementById('promo').scrollIntoView())
await f.screenshot({ path: `${OUT}/4_friend_promo.png` })
const passed = await f.evaluate(async () => { const got = []; navigator.share = async d => { got.push(d.url) }; document.getElementById('pass').click(); await new Promise(r => setTimeout(r, 300)); return got })
ok(passed[0] === s.url, '친구도 「다른 친구에게도 묻기」로 같은 링크를 넘길 수 있다')
// 게임 쪽에 친구 답이 모인다
await page.waitForFunction(() => /친구 1명/.test(document.getElementById('ask-chip-n').textContent) || /1명/.test(document.getElementById('ask-n').textContent), null, { timeout: 15000 }).then(() => ok(true, '게임 화면에 친구 답 1명이 모인다'), () => ok(false, '게임 화면에 친구 답 1명이 모인다'))
// 예전 링크(ask.html?k=)도 그대로 열린다
const key = s.url.split('/q/')[1]
await f.goto(new URL(`ask.html?k=${key}`, BASE).href, { waitUntil: 'load' })
await f.waitForFunction(() => document.querySelectorAll('#cs .c').length > 0, null, { timeout: 15000 }).then(() => ok(true, '예전 ask.html?k= 링크도 열린다'), () => ok(false, '예전 ask.html?k= 링크도 열린다'))
ok(!errors.length, `페이지 오류 없음 ${errors.join(' | ')}`)
await browser.close()
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
