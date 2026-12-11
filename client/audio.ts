/**
 * Audio engine (Web Audio API).
 *
 * All sounds are synthesized procedurally in code — no external sound files,
 * hence no licensing issues and no download cost. Short SFX are pre-rendered
 * once into AudioBuffers ("pre-loaded & decoded") right after the first user
 * gesture, so triggering them is a single AudioBufferSourceNode start → minimal
 * latency. The ambient background music is generated in real time by a
 * look-ahead scheduler.
 *
 * Musical system: everything lives in D major pentatonic (D E F# A B), so any
 * combination of SFX + BGM is consonant. Combo level walks up the scale →
 * "rising musical" feedback. Small, *musical* variations (scale-degree choice,
 * ±few cents detune, velocity) avoid robotic repetition without sounding random.
 *
 * Mix: sfxBus + musicBus → DynamicsCompressor (limiter) → master → destination.
 * A voice cap prevents pile-ups from distorting the output.
 */
import type { Instrument } from './theme'

export interface AudioSettings {
  muted: boolean
  music: boolean
  sfx: boolean
  musicVolume: number // 0..1
  sfxVolume: number // 0..1
}

const SR_TARGET = 44100
const MAX_VOICES = 22
// D major pentatonic, semitone offsets from D
const PENTA = [0, 2, 4, 7, 9]
const D4 = 293.66

function noteFreq(degree: number, octave = 0): number {
  const oct = Math.floor(degree / 5)
  const st = PENTA[((degree % 5) + 5) % 5] + 12 * (oct + octave)
  return D4 * Math.pow(2, st / 12)
}

type Partial = [ratio: number, amp: number, decay: number]
const INSTRUMENTS: Record<Instrument, { partials: Partial[]; attack: number; noise: number; len: number }> = {
  // glass / crystal: slightly inharmonic, bright, long ring
  glass: { partials: [[1, 1, 1.25], [2.0, 0.42, 0.75], [3.01, 0.22, 0.45], [4.17, 0.12, 0.3], [5.43, 0.06, 0.2]], attack: 0.002, noise: 0.05, len: 1.6 },
  // celesta / bell
  bell: { partials: [[1, 1, 1.4], [2.76, 0.4, 0.6], [5.4, 0.18, 0.35], [8.93, 0.08, 0.18]], attack: 0.001, noise: 0.03, len: 1.8 },
  // marimba: woody, short
  marimba: { partials: [[1, 1, 0.55], [3.93, 0.32, 0.12], [9.2, 0.08, 0.05]], attack: 0.001, noise: 0.08, len: 0.9 },
  // soft: rounded electric-piano-like
  soft: { partials: [[1, 1, 1.0], [2, 0.3, 0.5], [3, 0.1, 0.3]], attack: 0.006, noise: 0.015, len: 1.4 },
}

/** Deterministic tiny PRNG for noise generation (keeps renders identical). */
function noiseGen(seed = 1) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1
  }
}

export class AudioEngine {
  ctx: AudioContext | null = null
  private master!: GainNode
  private sfxBus!: GainNode
  private musicBus!: GainNode
  private limiter!: DynamicsCompressorNode
  private buffers = new Map<string, AudioBuffer>()
  private voices: { src: AudioBufferSourceNode; t: number }[] = []
  private instrument: Instrument = 'glass'
  private settings: AudioSettings
  private unlocked = false
  private music: AmbientMusic | null = null
  private lastPlay = new Map<string, number>()
  private hidden = false

  constructor(settings: AudioSettings) {
    this.settings = { ...settings }
  }

  /** Call from a user gesture (pointerdown / click). Safe to call repeatedly. */
  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) this.ctx.resume().catch(() => {})
      return
    }
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!AC) return
    try {
      // respect the iPhone silent switch & mix with other apps' audio
      const nav = navigator as any
      if (nav.audioSession) nav.audioSession.type = 'ambient'
    } catch { /* not supported */ }
    let ctx: AudioContext
    try {
      ctx = new AC({ latencyHint: 'interactive', sampleRate: SR_TARGET } as any)
    } catch {
      ctx = new AC()
    }
    this.ctx = ctx
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.threshold.value = -12
    this.limiter.knee.value = 8
    this.limiter.ratio.value = 8
    this.limiter.attack.value = 0.003
    this.limiter.release.value = 0.18
    this.master = ctx.createGain()
    this.sfxBus = ctx.createGain()
    this.musicBus = ctx.createGain()
    this.sfxBus.connect(this.limiter)
    this.musicBus.connect(this.limiter)
    this.limiter.connect(this.master)
    this.master.connect(ctx.destination)
    this.applySettings()
    // iOS needs a sound started inside the gesture to fully unlock
    const b = ctx.createBuffer(1, 1, ctx.sampleRate)
    const s = ctx.createBufferSource()
    s.buffer = b
    s.connect(ctx.destination)
    s.start(0)
    ctx.resume().catch(() => {})
    this.unlocked = true
    this.renderAll()
    this.music = new AmbientMusic(ctx, this.musicBus, (deg, oct, vel, when) => this.musicNote(deg, oct, vel, when))
    if (this.settings.music && !this.settings.muted) this.music.start()
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running'
  }

  setSettings(s: AudioSettings) {
    this.settings = { ...s }
    this.applySettings()
    if (this.music) {
      if (s.music && !s.muted) this.music.start()
      else this.music.stop()
    }
  }

  setInstrument(i: Instrument) {
    if (i === this.instrument) return
    this.instrument = i
    if (this.ctx) this.renderInstrument(i)
  }

  /** Called on page visibility change. Suspends the context while hidden. */
  setHidden(hidden: boolean) {
    this.hidden = hidden
    if (!this.ctx) return
    if (hidden) {
      this.music?.pause()
      this.ctx.suspend().catch(() => {})
    } else {
      this.ctx.resume().then(() => {
        if (this.settings.music && !this.settings.muted) this.music?.resume()
      }).catch(() => {})
    }
  }

  /** Musical intensity hint for the dynamic music system (0..1). */
  setIntensity(v: number) {
    this.music?.setIntensity(v)
  }

  private applySettings() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const s = this.settings
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, t, 0.03)
    this.sfxBus.gain.setTargetAtTime(s.sfx ? s.sfxVolume : 0, t, 0.03)
    this.musicBus.gain.setTargetAtTime(s.music ? s.musicVolume * 0.55 : 0, t, 0.25)
  }

  /* --------------------------------------------------------- rendering */
  private makeBuffer(seconds: number, fill: (data: Float32Array, sr: number) => void): AudioBuffer {
    const ctx = this.ctx!
    const len = Math.ceil(seconds * ctx.sampleRate)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    fill(buf.getChannelData(0), ctx.sampleRate)
    return buf
  }

  private renderTone(freq: number, inst: Instrument, seed: number): AudioBuffer {
    const def = INSTRUMENTS[inst]
    return this.makeBuffer(def.len, (d, sr) => {
      const rnd = noiseGen(seed)
      const twoPi = Math.PI * 2
      for (const [ratio, amp, decay] of def.partials) {
        const f = freq * ratio
        if (f > sr / 2.2) continue
        const w = (twoPi * f) / sr
        const k = Math.exp(-1 / (decay * sr))
        let env = amp
        for (let i = 0; i < d.length; i++) {
          d[i] += Math.sin(w * i) * env
          env *= k
          if (env < 1e-5) break
        }
      }
      // short filtered noise "strike" transient
      const nLen = Math.floor(sr * 0.012)
      let lp = 0
      for (let i = 0; i < nLen; i++) {
        lp += (rnd() - lp) * 0.5
        d[i] += lp * def.noise * (1 - i / nLen) * 3
      }
      // attack ramp + normalize
      const aLen = Math.max(1, Math.floor(def.attack * sr))
      let peak = 0
      for (let i = 0; i < d.length; i++) {
        if (i < aLen) d[i] *= i / aLen
        peak = Math.max(peak, Math.abs(d[i]))
      }
      const g = peak > 0 ? 0.8 / peak : 1
      // gentle fade-out tail
      const fLen = Math.floor(sr * 0.08)
      for (let i = 0; i < d.length; i++) {
        d[i] *= g
        if (i > d.length - fLen) d[i] *= (d.length - i) / fLen
      }
    })
  }

  private renderInstrument(inst: Instrument) {
    // two and a half octaves of pentatonic notes (degrees -5..14)
    for (let deg = -5; deg <= 14; deg++) {
      const key = `n:${inst}:${deg}`
      if (!this.buffers.has(key)) this.buffers.set(key, this.renderTone(noteFreq(deg, 1), inst, deg + 50))
    }
  }

  private renderAll() {
    const t0 = performance.now()
    this.renderInstrument(this.instrument)
    if (this.instrument !== 'soft') this.renderInstrument('soft') // used by music
    // placement "click": woody body thump + tight click transient
    this.buffers.set('place', this.makeBuffer(0.16, (d, sr) => {
      const rnd = noiseGen(7)
      let ph = 0
      let lp = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const f = 210 * Math.exp(-t * 28) + 95
        ph += (2 * Math.PI * f) / sr
        const body = Math.sin(ph) * Math.exp(-t * 38) * 0.9
        lp += (rnd() - lp) * 0.35
        const click = lp * Math.exp(-t * 900) * 1.4
        const tick = Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-t * 120) * 0.18
        d[i] = body + click + tick
      }
    }))
    // pick-up tick: small bright glassy tick
    this.buffers.set('pick', this.makeBuffer(0.12, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        d[i] = (Math.sin(2 * Math.PI * 1760 * t) * 0.5 + Math.sin(2 * Math.PI * 2640 * t) * 0.18) * Math.exp(-t * 55) * Math.min(1, i / 40)
      }
    }))
    // UI tap: soft round click
    this.buffers.set('tap', this.makeBuffer(0.07, (d, sr) => {
      let ph = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        ph += (2 * Math.PI * (900 - t * 4000)) / sr
        d[i] = Math.sin(ph) * Math.exp(-t * 70) * 0.55 * Math.min(1, i / 30)
      }
    }))
    // deny / return: soft descending "boop" (no harsh buzzer)
    this.buffers.set('deny', this.makeBuffer(0.22, (d, sr) => {
      let ph = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const f = 330 - 90 * Math.min(1, t / 0.12)
        ph += (2 * Math.PI * f) / sr
        d[i] = (Math.sin(ph) + 0.25 * Math.sin(ph * 2)) * Math.exp(-t * 16) * 0.5 * Math.min(1, i / 120)
      }
    }))
    // shimmer: airy filtered noise swell used under big clears
    this.buffers.set('shimmer', this.makeBuffer(1.2, (d, sr) => {
      const rnd = noiseGen(99)
      let hp = 0, prev = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const n = rnd()
        hp = 0.92 * (hp + n - prev)
        prev = n
        const env = Math.min(1, t / 0.05) * Math.exp(-t * 3.2)
        d[i] = hp * env * 0.22
      }
    }))
    console.debug('[audio] rendered buffers in', Math.round(performance.now() - t0), 'ms')
  }

  /* ----------------------------------------------------------- playback */
  private play(key: string, opts: { when?: number; rate?: number; gain?: number; detune?: number; pan?: number; bus?: GainNode } = {}) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const buf = this.buffers.get(key)
    if (!buf) return
    const now = ctx.currentTime
    // voice cap: stop the oldest voice
    this.voices = this.voices.filter((v) => v.t > now)
    if (this.voices.length >= MAX_VOICES) {
      const old = this.voices.shift()
      try { old?.src.stop() } catch { /* already stopped */ }
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    if (opts.rate) src.playbackRate.value = opts.rate
    if (opts.detune) src.detune.value = opts.detune
    const g = ctx.createGain()
    g.gain.value = opts.gain ?? 1
    let node: AudioNode = g
    src.connect(g)
    if (opts.pan && (ctx as any).createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, opts.pan))
      g.connect(p)
      node = p
    }
    node.connect(opts.bus || this.sfxBus)
    const when = Math.max(now, opts.when ?? now)
    src.start(when)
    this.voices.push({ src, t: when + buf.duration / (opts.rate || 1) })
  }

  private note(deg: number, opts: { when?: number; gain?: number; inst?: Instrument; pan?: number; bus?: GainNode } = {}) {
    const inst = opts.inst || this.instrument
    const d = Math.max(-5, Math.min(14, deg))
    this.play(`n:${inst}:${d}`, { when: opts.when, gain: opts.gain, detune: (Math.random() - 0.5) * 6, pan: opts.pan, bus: opts.bus })
  }

  private musicNote(deg: number, oct: number, vel: number, when: number) {
    const d = Math.max(-5, Math.min(14, deg + oct * 5))
    this.play(`n:soft:${d}`, { when, gain: vel, bus: this.musicBus, detune: (Math.random() - 0.5) * 4 })
  }

  /** Rate-limit identical sounds fired within `ms` (e.g. rapid UI taps). */
  private throttle(key: string, ms: number): boolean {
    const t = performance.now()
    const last = this.lastPlay.get(key) || 0
    if (t - last < ms) return false
    this.lastPlay.set(key, t)
    return true
  }

  /* --------------------------------------------------------- game events */
  tap() {
    if (this.throttle('tap', 40)) this.play('tap', { gain: 0.5 })
  }

  pick() {
    if (this.throttle('pick', 30)) this.play('pick', { gain: 0.32, rate: 0.98 + Math.random() * 0.04 })
  }

  /** size: cells in the piece; x: -1..1 horizontal position for subtle panning */
  place(size: number, x = 0) {
    const rate = 1.08 - Math.min(size, 9) * 0.025 + (Math.random() - 0.5) * 0.03
    this.play('place', { gain: 0.75, rate, pan: x * 0.25 })
    // tiny tonal accent on a chord tone keeps placements musical
    const chordTones = [0, 2, 3]
    this.note(5 + chordTones[Math.floor(Math.random() * 3)], { gain: 0.07, pan: x * 0.25 })
  }

  deny() {
    if (this.throttle('deny', 120)) this.play('deny', { gain: 0.42 })
  }

  /**
   * Line clear: chord voicing grows with the number of lines; the root walks
   * up the pentatonic scale with the combo count.
   */
  clear(lines: number, combo: number, x = 0) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.005
    const root = Math.min(Math.max(combo - 1, 0), 7) // 0..7 scale steps
    // degrees relative to root (pentatonic): 0 root, 2 third-ish, 3 fifth, 5 octave, 7 tenth
    const voicing = lines <= 1 ? [0, 5] : lines === 2 ? [0, 3, 5] : lines === 3 ? [0, 2, 3, 5] : [0, 2, 3, 5, 7, 8]
    const strum = lines >= 3 ? 0.035 : 0.025
    voicing.forEach((v, i) => {
      this.note(root + v, { when: t + i * strum, gain: (i === 0 ? 0.55 : 0.4) * (lines >= 3 ? 0.9 : 1), pan: x * 0.3 + (i - voicing.length / 2) * 0.08 })
    })
    if (lines >= 2 || combo >= 3) this.play('shimmer', { when: t, gain: Math.min(0.25 + lines * 0.1 + combo * 0.03, 0.6) })
    // high combo: bright sparkle run on top
    if (combo >= 4) {
      for (let i = 0; i < Math.min(combo - 2, 5); i++) this.note(root + 8 + i, { when: t + 0.12 + i * 0.045, gain: 0.16 })
    }
  }

  perfect() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.25
    ;[0, 2, 3, 5, 7, 8, 10, 13].forEach((d, i) => this.note(d, { when: t + i * 0.06, gain: 0.35 }))
    ;[5, 8, 10].forEach((d) => this.note(d, { when: t + 0.6, gain: 0.3 }))
    this.play('shimmer', { when: t, gain: 0.55 })
  }

  bestRecord() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    ;[[3, 0], [5, 0.12], [7, 0.24], [10, 0.4]].forEach(([d, dt]) => this.note(d, { when: t + dt, gain: 0.38 }))
    ;[5, 8].forEach((d) => this.note(d, { when: t + 0.4, gain: 0.28 }))
  }

  levelUp() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    ;[0, 3, 5, 8].forEach((d, i) => this.note(d, { when: t + i * 0.08, gain: 0.34, inst: 'bell' in INSTRUMENTS ? this.instrument : 'glass' }))
  }

  gameOver() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    ;[5, 3, 1, 0].forEach((d, i) => this.note(d - 5, { when: t + i * 0.22, gain: 0.3, inst: 'soft' }))
    this.music?.setIntensity(0)
  }
}

/**
 * Generative ambient music: a slow I–vi–IV–V style progression in D major
 * (Dmaj9 → Bm9 → Gmaj9 → Asus) with a warm detuned pad, a soft sub-bass and
 * sparse pentatonic "piano" figures. Intensity (combo) increases note density
 * — this is the hook for a fuller dynamic-music system later.
 */
class AmbientMusic {
  private timer: number | null = null
  private nextBarTime = 0
  private bar = 0
  private running = false
  private intensity = 0
  private padNodes: { osc: OscillatorNode[]; gain: GainNode }[] = []
  private filter: BiquadFilterNode
  private readonly barLen = 60 / 66 * 4 // seconds per bar at 66 BPM
  private rng = noiseGen(2024)

  // chords as semitone offsets from D3, and their pentatonic "melody" degrees
  private chords = [
    { pad: [0, 7, 14, 16], bass: 0, mel: [0, 2, 3, 4, 5, 7] }, // Dmaj9
    { pad: [-3, 4, 10, 14], bass: -3, mel: [4, 5, 7, 9, 2, 0] }, // Bm9 (B D F# A C#)
    { pad: [-7, 4, 9, 11], bass: -7, mel: [3, 4, 5, 7, 8, 1] }, // Gmaj9
    { pad: [-5, 2, 7, 12], bass: -5, mel: [3, 5, 6, 8, 1, 2] }, // Asus
  ]

  constructor(private ctx: AudioContext, private out: GainNode, private noteFn: (deg: number, oct: number, vel: number, when: number) => void) {
    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 1100
    this.filter.Q.value = 0.4
    this.filter.connect(out)
  }

  setIntensity(v: number) {
    this.intensity = Math.max(0, Math.min(1, v))
    const t = this.ctx.currentTime
    this.filter.frequency.setTargetAtTime(1100 + this.intensity * 1400, t, 1.5)
  }

  start() {
    if (this.running) return
    this.running = true
    this.nextBarTime = this.ctx.currentTime + 0.3
    this.tick()
    this.timer = window.setInterval(() => this.tick(), 250)
  }

  stop() {
    this.running = false
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    const t = this.ctx.currentTime
    for (const p of this.padNodes) {
      p.gain.gain.cancelScheduledValues(t)
      p.gain.gain.setTargetAtTime(0, t, 0.4)
      p.osc.forEach((o) => { try { o.stop(t + 2) } catch { /* noop */ } })
    }
    this.padNodes = []
  }

  pause() {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  resume() {
    if (!this.running) return this.start()
    if (this.timer !== null) return
    this.nextBarTime = Math.max(this.nextBarTime, this.ctx.currentTime + 0.2)
    this.timer = window.setInterval(() => this.tick(), 250)
  }

  private tick() {
    const ahead = this.ctx.currentTime + 1.2
    while (this.running && this.nextBarTime < ahead) {
      this.scheduleBar(this.nextBarTime)
      this.nextBarTime += this.barLen * 2 // each chord lasts 2 bars
      this.bar++
    }
    // drop finished pad nodes
    this.padNodes = this.padNodes.slice(-3)
  }

  private scheduleBar(t: number) {
    const ch = this.chords[this.bar % this.chords.length]
    const dur = this.barLen * 2
    const D3 = 146.83
    // pad: 4 voices, 2 detuned oscillators each
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.085, t + 1.8)
    gain.gain.setValueAtTime(0.085, t + dur - 0.2)
    gain.gain.linearRampToValueAtTime(0, t + dur + 1.8)
    gain.connect(this.filter)
    const oscs: OscillatorNode[] = []
    for (const st of ch.pad) {
      for (const det of [-6, 6]) {
        const o = this.ctx.createOscillator()
        o.type = 'triangle'
        o.frequency.value = D3 * Math.pow(2, st / 12)
        o.detune.value = det
        o.connect(gain)
        o.start(t)
        o.stop(t + dur + 2)
        oscs.push(o)
      }
    }
    // sub bass
    const b = this.ctx.createOscillator()
    const bg = this.ctx.createGain()
    b.type = 'sine'
    b.frequency.value = (D3 / 2) * Math.pow(2, ch.bass / 12)
    bg.gain.setValueAtTime(0, t)
    bg.gain.linearRampToValueAtTime(0.12, t + 0.6)
    bg.gain.setTargetAtTime(0.0, t + dur - 0.6, 0.6)
    b.connect(bg)
    bg.connect(this.out)
    b.start(t)
    b.stop(t + dur + 2)
    oscs.push(b)
    this.padNodes.push({ osc: oscs, gain })

    // sparse melodic figures on 8th-note grid
    const step = this.barLen / 8
    const density = 0.16 + this.intensity * 0.3
    let last = -1
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0
      if (this.rng() * 0.5 + 0.5 < 1 - (strong ? density * 1.6 : density)) continue
      let idx = Math.floor((this.rng() * 0.5 + 0.5) * ch.mel.length)
      if (idx === last) idx = (idx + 1) % ch.mel.length
      last = idx
      const vel = (strong ? 0.42 : 0.28) * (0.85 + (this.rng() * 0.5 + 0.5) * 0.3)
      this.noteFn(ch.mel[idx], 0, vel, t + i * step + (this.rng() * 0.012))
    }
  }
}
