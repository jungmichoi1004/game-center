import { chromium, devices } from 'playwright'
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const ctx = await b.newContext(devices['iPhone 13'])
const p = await ctx.newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto('http://localhost:3000/games/block-flow', { waitUntil: 'networkidle' })
await p.tap('#btn-start'); await p.waitForTimeout(500)
const r = await p.evaluate(async () => {
  const a = window.__bt.audio
  a.unlock(); await new Promise(r => setTimeout(r, 400))
  const ctx = a.ctx
  // tap the master output with an analyser to measure peak while stress-firing sounds
  const an = ctx.createAnalyser(); an.fftSize = 2048
  a['limiter'].connect(an)
  const buf = new Float32Array(an.fftSize); let peak = 0
  const t0 = performance.now()
  const timer = setInterval(() => { an.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)) }, 10)
  for (let i = 0; i < 40; i++) { a.place(4, 0); a.clear(4, 8); a.perfect(); await new Promise(r => setTimeout(r, 15)) }
  await new Promise(r => setTimeout(r, 1500))
  clearInterval(timer)
  return { state: ctx.state, sampleRate: ctx.sampleRate, buffers: a['buffers'].size, voices: a['voices'].length, peak, baseLatency: ctx.baseLatency, ms: performance.now() - t0 }
})
console.log(JSON.stringify(r), 'errors:', errs)
await b.close()
