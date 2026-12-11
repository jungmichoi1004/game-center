// Renders scripted gameplay soundtracks offline (OfflineAudioContext) → WAV + level analysis.
//   node tests/music-render.mjs   (server must be running)
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
mkdirSync('screenshots/audio', { recursive: true })

// scenario: 0–10 s calm play (no clears) · 10–30 s clears building combo 1→7
// · stage 2 at 20 s · 30 s combo breaks · 30–40 s calm again
const events = []
for (let t = 1; t < 40; t += 1.6) events.push([t, 'place', 0])
let combo = 0
for (let t = 10; t <= 30; t += 2.8) { combo++; events.push([t, 'combo', combo], [t, 'clear', combo >= 4 ? 2 : 1]) }
events.push([20.2, 'stage', 2], [31, 'combo', 0])

const b = await chromium.launch()
const p = await b.newPage()
await p.goto('http://localhost:3000/games/block-flow', { waitUntil: 'networkidle' })
await p.waitForFunction(() => !!window.__bt)

async function render(name, seed, style, evs = events, secs = 40) {
  const r = await p.evaluate(async ({ seed, style, evs, secs }) => {
    const AE = window.__bt.audio.constructor
    const s = { muted: false, music: true, musicStyle: style, sfx: true, musicVolume: 0.45, sfxVolume: 0.85 }
    const buf = await AE.renderPreview(s, secs, evs, seed)
    const L = buf.getChannelData(0), R = buf.getChannelData(1), sr = buf.sampleRate
    const rmsDb = (a, b) => { let s = 0; for (let i = a * sr; i < b * sr; i++) s += (L[i | 0] ** 2 + R[i | 0] ** 2) / 2; return (10 * Math.log10(s / ((b - a) * sr) + 1e-12)).toFixed(1) }
    let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
    // 16-bit WAV
    const n = L.length, out = new DataView(new ArrayBuffer(44 + n * 4))
    const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)))
    w(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true)
    out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * 4, true)
    for (let i = 0; i < n; i++) { out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true) }
    let bin = ''; const u = new Uint8Array(out.buffer); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000))
    // fingerprint of first 8 s of music to compare games
    let fp = 0; for (let i = 0; i < 8 * sr; i += 997) fp = (fp * 31 + Math.round(L[i] * 1e4)) | 0
    return { wav: btoa(bin), peak: peak.toFixed(3), calm: rmsDb(2, 9), building: rmsDb(14, 19), stage2Combo: rmsDb(24, 30), afterBreak: rmsDb(35, 40), fp }
  }, { seed, style, evs, secs })
  writeFileSync(`screenshots/audio/${name}.wav`, Buffer.from(r.wav, 'base64'))
  delete r.wav
  console.log(name.padEnd(22), JSON.stringify(r))
  return r
}

// bed-only (no events) to measure the background level on its own
const bed = await render('bed_only_subtle', 11, 'subtle', [], 20)
const musicOnly = events.filter((e) => e[1] === 'combo' || e[1] === 'stage')
await render('music_only_subtle', 101, 'subtle', musicOnly)
const a = await render('game_A_subtle', 101, 'subtle')
const c = await render('game_B_subtle', 202, 'subtle')
await render('game_A_groove', 101, 'groove')
console.log('\ngames differ (A vs B fingerprint):', a.fp !== c.fp)
await b.close()
