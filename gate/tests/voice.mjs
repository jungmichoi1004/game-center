// v40 목소리로 이야기하기(화면): 인연 창 「🎙 목소리로 말 걸기」 → 길벗 좋아요 → 대화창이 한 줄로 접힘(마이크·인사말·목소리 그만)
//  → 목소리 그만(인사말로 이어짐) → 이야기 중 「🎙 목소리로」 → 받는 쪽 카드(목소리 요청·처음부터 목소리) → 어린이 안전이면 목소리 없음 → 멀어지면 마이크까지 꺼짐
//   BASE 미리보기 주소(기본 http://localhost:3101/), CHROME 크롬 경로. 미리보기 길벗(서버 없음)이라 상대 목소리는 없고 내 마이크(가짜 장치)만 켠다.
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const SHOT = process.env.SHOT || '/tmp/gate-voice'; mkdirSync(SHOT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['microphone'] }); const page = await ctx.newPage(); const errs = []
page.on('pageerror', e => errs.push(String(e)))
await page.goto(BASE + '?learn=0&together=demo')
await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 90000 })
await page.tap('#btn-start'); await page.waitForTimeout(3000)
await page.evaluate(() => { window.__noAutoFp = true; const w = window.__gow.world; w.view = 'third'; w.fp = 0 })
await page.waitForFunction(() => window.__gow.together.count >= 2, null, { timeout: 20000 })
const T = () => page.evaluate(() => document.getElementById('toast').textContent)
const st = () => page.evaluate(() => { const t = document.getElementById('talk'), v = document.getElementById('talk-voice'), tk = window.__v32.talk
  return { open: !t.classList.contains('hide'), voice: t.classList.contains('voice'), row: !v.classList.contains('hide'), state: document.getElementById('tv-state').textContent,
    muted: v.classList.contains('muted'), mic: document.getElementById('btn-tv-mic').textContent, on: tk.voiceOn, live: tk.demoVoice?.stream?.getAudioTracks()[0]?.readyState ?? null,
    chips: getComputedStyle(document.getElementById('talk-chips')).display, form: getComputedStyle(document.getElementById('talk-form')).display,
    vbtn: !document.getElementById('btn-talk-voice').classList.contains('hide') && getComputedStyle(document.getElementById('btn-talk-voice')).display !== 'none', h: Math.round(t.getBoundingClientRect().height) } })
// 길벗을 바로 곁에
await page.evaluate(() => { const w = window.__gow.world; w.d = 20; w.x = w.targetX = 0; w.yaw = 0; const tg = window.__gow.together; tg.bots.forEach((b, i) => { b.d = 20 + (i ? 16 : 2.2); b.x = i ? -1 : 0.9; b.v = 0; b.wait = 1e6 }); tg.applyBots() })
await page.waitForTimeout(1500)
// ① 인연 창 「🎙 목소리로 말 걸기」
const p1 = await page.evaluate(() => { window.__v32.social.open('demo1'); const b = document.getElementById('btn-p-voice'); return { shown: !b.classList.contains('hide'), dis: b.disabled, text: b.textContent } })
ok(p1.shown && !p1.dis, `인연 창에 「${p1.text}」 단추(가까이 있으면 눌림)`)
await page.screenshot({ path: SHOT + '/1_person_voice.png' })
const far = await page.evaluate(() => { window.__v32.social.open('demo2'); return document.getElementById('btn-p-voice').disabled })
ok(far, '멀리 있는 길벗에게는 목소리로 말 걸기 안 됨')
await page.evaluate(() => { window.__v32.social.open('demo1'); document.getElementById('btn-p-voice').click() })
await page.waitForFunction(() => document.getElementById('talk').classList.contains('voice'), null, { timeout: 20000 })
await page.waitForFunction(() => window.__v32.talk.demoVoice?.stream, null, { timeout: 10000 })
await page.waitForTimeout(500)
let s = await st()
ok(s.open && s.voice && s.row, '길벗이 「좋아요」 → 목소리 대화 시작(대화창이 목소리 줄로)')
ok(s.live === 'live', '내 마이크가 켜짐')
ok(s.chips === 'none' && s.form === 'none', `목소리 중에는 글·인사말 칸이 접혀 화면을 덜 가림(높이 ${s.h}px)`)
ok(/목소리로 이야기 중/.test(s.state), `상태 「${s.state}」`)
await page.screenshot({ path: SHOT + '/2_voice_on.png' })
// ② 마이크 끄기/켜기
await page.evaluate(() => document.getElementById('btn-tv-mic').click())
s = await st()
ok(s.muted && /꺼짐/.test(s.mic) && await page.evaluate(() => !window.__v32.talk.demoVoice.stream.getAudioTracks()[0].enabled), '마이크 끄기 → 🔇 마이크 꺼짐(소리 안 보냄)')
await page.evaluate(() => document.getElementById('btn-tv-mic').click())
s = await st(); ok(!s.muted && /켜짐/.test(s.mic), '다시 켜기')
// ③ 목소리 중 인사말 펼치기
await page.evaluate(() => document.getElementById('btn-tv-text').click())
s = await st(); ok(s.chips === 'flex', '「💬 인사말」을 누르면 인사말만 잠깐 펼쳐짐')
await page.evaluate(() => document.getElementById('btn-tv-text').click())
// ④ 목소리 그만 → 이야기는 인사말로 이어짐
await page.evaluate(() => document.getElementById('btn-tv-off').click())
s = await st()
ok(s.open && !s.voice && !s.row && !s.on, '「목소리 그만」 → 목소리만 끝, 이야기는 계속')
ok(await page.evaluate(() => true) && s.vbtn, '대화창에 「🎙 목소리로」 단추가 다시 보임')
await page.screenshot({ path: SHOT + '/3_voice_off.png' })
// ⑤ 이야기 중 「🎙 목소리로」 → 길벗이 받아 줌
await page.evaluate(() => document.getElementById('btn-talk-voice').click())
await page.waitForFunction(() => window.__v32.talk.voiceOn && document.getElementById('talk').classList.contains('voice'), null, { timeout: 10000 })
ok(true, '이야기 중 「🎙 목소리로」 → 목소리 다시 열림')
await page.evaluate(() => document.getElementById('btn-tv-off').click())
// ⑥ 받는 쪽: 이야기 중에 길벗이 「목소리로」 청함 → 카드
await page.evaluate(() => window.__v32.social.inbox([{ id: Date.now(), from: 'demo1', name: '길벗', kind: 'voice_req', v: null, ago: 0 }]))
await page.waitForFunction(() => !document.getElementById('social-ask').classList.contains('hide'), null, { timeout: 10000 })
const c1 = await page.evaluate(() => ({ t: document.getElementById('sa-text').textContent, sub: document.getElementById('sa-sub').textContent, yes: document.getElementById('btn-sa-yes').textContent }))
ok(/목소리로 이야기하고 싶어해요/.test(c1.t) && /녹음하지 않아요/.test(c1.sub) && c1.yes === '좋아요', `받는 카드 「${c1.t}」 · ${c1.sub}`)
await page.screenshot({ path: SHOT + '/4_voice_ask.png' })
await page.evaluate(() => document.getElementById('btn-sa-yes').click())
await page.waitForFunction(() => window.__v32.talk.voiceOn, null, { timeout: 10000 })
ok(true, '「좋아요」 → 목소리 열림')
// ⑦ 대화 그만 → 마이크까지 꺼짐
await page.evaluate(() => document.getElementById('btn-talk-end').click())
s = await st()
ok(!s.open && !s.on, '대화 그만 → 목소리도 끝, 마이크 꺼짐')
// ⑧ 처음부터 목소리로 청하는 카드
await page.waitForTimeout(800)
await page.evaluate(() => window.__v32.social.inbox([{ id: Date.now(), from: 'demo1', name: '길벗', kind: 'talk_req', v: 'voice', ago: 0 }]))
await page.waitForFunction(() => !document.getElementById('social-ask').classList.contains('hide'), null, { timeout: 10000 })
ok(/목소리로 이야기하고 싶어해요/.test(await page.evaluate(() => document.getElementById('sa-text').textContent)), '처음부터 목소리로 말 걸기를 받으면 같은 카드')
await page.evaluate(() => document.getElementById('btn-sa-yes').click())
await page.waitForFunction(() => window.__v32.talk.voiceOn && !document.getElementById('talk').classList.contains('hide'), null, { timeout: 10000 })
ok(true, '「좋아요」 → 이야기와 목소리가 함께 열림')
// ⑨ 멀어지면 끝(마이크까지)
await page.evaluate(() => { const tg = window.__gow.together; tg.bots[0].d = 20 + 30; tg.applyBots() })
await page.waitForFunction(() => document.getElementById('talk').classList.contains('hide'), null, { timeout: 30000 })
s = await st()
ok(!s.on && s.live === null, '멀어지면 이야기·목소리가 저절로 끝나고 마이크가 꺼짐')
await page.evaluate(() => { const tg = window.__gow.together; tg.bots[0].d = 22.2; tg.applyBots() })
await page.waitForTimeout(1500)
// ⑩ 어린이 안전(인사말만 쓰기): 목소리 단추가 없고, 목소리 요청은 묻지 않고 「다음에」
await page.evaluate(() => { const k = document.getElementById('opt-kidtalk'); k.checked = true; k.dispatchEvent(new Event('change')) })
const kid = await page.evaluate(() => { window.__v32.social.open('demo1'); return document.getElementById('btn-p-voice').classList.contains('hide') })
ok(kid, '「인사말만 쓰기」를 켜면 목소리로 말 걸기 단추가 사라짐')
await page.evaluate(() => { window.__v32.social.close(); document.getElementById('btn-p-talk') })
await page.evaluate(() => window.__v32.social.inbox([{ id: Date.now(), from: 'demo1', name: '길벗', kind: 'voice_req', v: null, ago: 0 }]))
await page.waitForTimeout(800)
ok(await page.evaluate(() => document.getElementById('social-ask').classList.contains('hide')), '어린이 안전이면 목소리 요청 카드가 뜨지 않음')
await page.evaluate(() => { const k = document.getElementById('opt-kidtalk'); k.checked = false; k.dispatchEvent(new Event('change')) })
ok(!errs.length, '페이지 오류 없음 ' + errs.slice(0, 2).join(' | '))
console.log(`\n${pass} PASS / ${fail} FAIL`)
await browser.close(); process.exit(fail ? 1 : 0)
