// 1인칭 걸음 흔들림 검사: 카메라 높이 곡선이 부드러운지(꺾임 없음), 시선 각도가 끄덕이지 않는지, 발 닿는 순간 가장 낮은지
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage()
await p.addInitScript(() => localStorage.setItem('gow.view', 'first'))
await p.goto('http://localhost:3100/'); await p.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
await p.tap('#btn-start'); await p.waitForTimeout(1200)
const r = await p.evaluate(() => {
  const w = window.__gow.world; w.view = 'first'; w.fp = 1; w.walking = true; w.speed = 1
  const ys = [], pitch = [], ph = []
  // 게임 루프와 별개로 고정 간격(1/60초)으로 직접 진행시켜 곡선을 얻는다
  for (let i = 0; i < 180; i++) {
    w.update(1 / 60)
    const c = w.camera; ys.push(c.position.y)
    const dir = new c.position.constructor(); c.getWorldDirection(dir); pitch.push(Math.asin(dir.y) * 180 / Math.PI)
    ph.push(w.player.phase)
  }
  return { ys, pitch, ph }
})
await b.close()
const { ys, pitch, ph } = r
const amp = (Math.max(...ys) - Math.min(...ys)) * 100
// 2차 차분(가속도)의 최대값: 꺾임(abs(sin))이 있으면 크게 튄다
const acc = ys.slice(2).map((y, i) => Math.abs(y - 2 * ys[i + 1] + ys[i]) * 3600)
const accMax = Math.max(...acc), accMed = acc.slice().sort((a, b) => a - b)[acc.length >> 1]
const pr = Math.max(...pitch) - Math.min(...pitch)
// 발 닿는 순간(phase 4/18, 13/18) 근처에서 높이가 최저인지
const lows = []; for (let i = 1; i < ys.length - 1; i++) if (ys[i] < ys[i - 1] && ys[i] <= ys[i + 1]) lows.push(+(ph[i] * 18).toFixed(1))
console.log(`흔들림 폭 ${amp.toFixed(1)}cm, 가속도 최대/중앙 ${accMax.toFixed(2)}/${accMed.toFixed(2)} m/s², 시선 각도 변화 ${pr.toFixed(2)}°, 최저점 프레임 ${lows.join(',')}`)
const ok = amp < 4 && accMax < 3 * Math.max(accMed, 0.05) + 0.5 && pr < 0.3
console.log(ok ? 'PASS 부드러운 흔들림' : 'FAIL'); process.exit(ok ? 0 : 1)
