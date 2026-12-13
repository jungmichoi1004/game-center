// 1인칭 시점 구역별 촬영 + 화면 밝기(하얗게 뜨는지) 측정. 사용: node tests/_fpshots.mjs <태그> [tier]
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const tag = process.argv[2] || 'now', tier = process.argv[3] || 'mid'
const OUT = '/home/user/gate-src/fp'; fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 375, height: 627 } })
const p = await ctx.newPage()
await p.addInitScript(t => { localStorage.setItem('gow.quality', t); localStorage.setItem('gow.view', 'first') }, tier)
await p.goto('http://localhost:3100/'); await p.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 40000 })
await p.tap('#btn-start'); await p.waitForTimeout(1500)
await p.evaluate(() => { const w = window.__gow.world; w.view = 'first'; w.fp = 1 })
const res = []
for (const [d, n] of [[30, 'a_entry'], [100, 'b_cherry'], [170, 'c_stream'], [232, 'd_bamboo'], [258, 'e_bamboo2'], [320, 'f_gate']]) {
  await p.evaluate(d => { const w = window.__gow.world; w.d = d; w.x = w.targetX = 0 }, d)
  await p.waitForTimeout(1800)
  const f = `${OUT}/${tag}_${n}.png`; await p.screenshot({ path: f }); res.push(f)
}
await b.close()
console.log(res.join('\n'))
