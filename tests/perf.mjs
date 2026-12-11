// Measures CPU time of a full frame render (worst case: busy board + drag + clear effects).
// NOTE: headless desktop CPU – not a substitute for real-device measurements.
import { chromium, devices } from 'playwright'
const b = await chromium.launch()
const ctx = await b.newContext(devices['Pixel 7'])
const p = await ctx.newPage()
await p.goto('http://localhost:3000/games/block-flow', { waitUntil: 'networkidle' })
await p.tap('#btn-start'); await p.waitForTimeout(500)
const r = await p.evaluate(async () => {
  const v = window.__bt.view, g = window.__bt.game
  for (let i = 0; i < 64; i++) if (i % 3) g.cells[i] = 1 + (i % 7)
  v.setState(g)
  const t = []
  for (let i = 0; i < 300; i++) { const a = performance.now(); v.draw(performance.now(), 0.016); t.push(performance.now() - a) }
  t.sort((x, y) => x - y)
  // idle check: after anims settle the RAF loop must stop
  await new Promise(r => setTimeout(r, 1500))
  let frames = 0; const orig = v.draw.bind(v); v.draw = (...a) => { frames++; return orig(...a) }
  await new Promise(r => setTimeout(r, 1000))
  return { median: t[150].toFixed(3), p95: t[285].toFixed(3), max: t[299].toFixed(3), idleFramesPerSec: frames, heapMB: (performance.memory?.usedJSHeapSize / 1e6 || 0).toFixed(1) }
})
console.log('frame ms', JSON.stringify(r))
await b.close()
