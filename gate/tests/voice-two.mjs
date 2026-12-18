// v40 진짜 소리 시험: 휴대폰 2대(가짜 마이크) → 목소리로 말 걸기 → 좋아요 → 서로 소리 패킷이 오가는지 · 마이크 끄면 조용 · 목소리 그만이 상대에게도
//   로컬 wrangler(:3200, SFU_API=werift SFU :3299) 필요. CHROME=<크롬> node tests/voice-two.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const BASE = 'http://127.0.0.1:3200/?api=1&learn=0'
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const open = async (d) => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], permissions: ['microphone'] }); const p = await ctx.newPage()
  p.on('pageerror', e => console.log('pageerror', String(e)))
  await p.goto(BASE); await p.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 120000 })
  await p.tap('#btn-start'); await p.waitForTimeout(2500)
  await p.evaluate(d => { window.__noAutoFp = true; const w = window.__gow.world; w.d = d; w.x = w.targetX = 0; w.speed = 0; w.paused = true }, d)
  return p
}
const A = await open(20), B = await open(22)
await A.waitForFunction(() => window.__gow.together.nearby(30).length > 0, null, { timeout: 60000 })
await B.waitForFunction(() => window.__gow.together.nearby(30).length > 0, null, { timeout: 60000 })
const idB = await A.evaluate(() => window.__gow.together.nearby(30)[0].id)
ok(await A.evaluate(() => window.__v32.talk.voiceOk), 'A: 서버 음성 켜짐(voiceOk)')
const msg = await A.evaluate(id => window.__v32.talk.ask(id, true), idB)
ok(/목소리로 말을 걸었어요/.test(msg), 'A 목소리로 말 걸기: ' + msg)
await B.waitForFunction(() => !document.getElementById('social-ask').classList.contains('hide'), null, { timeout: 30000 })
ok(/목소리로/.test(await B.evaluate(() => document.getElementById('sa-text').textContent)), 'B 카드: 목소리로 이야기하고 싶어해요')
await B.evaluate(() => document.getElementById('btn-sa-yes').click())
await A.waitForFunction(() => window.__v32.talk.voice?.peers.size > 0, null, { timeout: 60000 }).then(() => ok(true, 'A 가 B 목소리를 받음(트랙 연결)'), () => ok(false, 'A 가 B 목소리를 받음'))
await B.waitForFunction(() => window.__v32.talk.voice?.peers.size > 0, null, { timeout: 60000 }).then(() => ok(true, 'B 가 A 목소리를 받음(트랙 연결)'), () => ok(false, 'B 가 A 목소리를 받음'))
await A.waitForTimeout(4000)
const rx = p => p.evaluate(async () => { const v = window.__v32.talk.voice; const st = await v.rx?.getStats(); let pk = 0, lvl = 0; st?.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio') { pk += r.packetsReceived; lvl = Math.max(lvl, r.audioLevel ?? 0) } }); return { pk, lvl, state: v.state, tx: v.tx?.connectionState, rxs: v.rx?.connectionState, text: document.getElementById('tv-state').textContent } })
const ra = await rx(A), rb = await rx(B)
ok(ra.pk > 50, `A 가 받은 소리 패킷 ${ra.pk}개 (소리 크기 ${ra.lvl.toFixed(3)}) · 송신 ${ra.tx} 수신 ${ra.rxs} · 「${ra.text}」`)
ok(rb.pk > 50, `B 가 받은 소리 패킷 ${rb.pk}개 (소리 크기 ${rb.lvl.toFixed(3)}) · 「${rb.text}」`)
await A.screenshot({ path: (process.env.SHOT || '/tmp/gate-voice') + '/5_real_A.png' })
// 마이크 끄면 상대 소리 크기가 0 에 가까워짐
await A.evaluate(() => document.getElementById('btn-tv-mic').click()); await A.waitForTimeout(3000)
const rb2 = await rx(B)
ok(rb2.lvl < 0.01, `A 마이크 끄면 B 가 듣는 소리 크기 ${rb2.lvl.toFixed(4)}`)
// 목소리 그만
await B.evaluate(() => document.getElementById('btn-tv-off').click())
await A.waitForFunction(() => !window.__v32.talk.voiceOn, null, { timeout: 30000 }).then(() => ok(true, 'B 목소리 그만 → A 도 목소리 꺼짐'), () => ok(false, 'B 목소리 그만 → A 도 목소리 꺼짐'))
const sfu = await (await fetch('http://127.0.0.1:3299/_stats')).json()
console.log('SFU forwarded packets', sfu.forwarded)
console.log(`\n${pass} PASS / ${fail} FAIL`); await browser.close(); process.exit(fail ? 1 : 0)
