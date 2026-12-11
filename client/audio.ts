/**
 * Audio engine (Web Audio API).
 *
 * - All sounds are synthesized in code (no audio files → no licensing risk,
 *   no download). Tones are rendered into AudioBuffers once (lazily + idle
 *   pre-render after the first gesture) so triggering is a single buffer
 *   source start → minimal latency.
 * - Music is handled by `AdaptiveMusic` (client/music.ts): an almost inaudible
 *   bed + gameplay-driven layers (combo) + per-stage key/tempo changes.
 * - SFX are harmony-aware: placement / clear sounds use the chord the music is
 *   currently on, so the game "plays" the music. Combo walks up the chord.
 * - Mix: sfxBus + musicBus → DynamicsCompressor (limiter) → master. Voice cap
 *   prevents pile-ups from distorting the output.
 */
import type { Instrument } from './theme'
import { AdaptiveMusic, mtof, stageDef, type MusicStyle } from './music'

export interface AudioSettings {
  muted: boolean
  music: boolean
  musicStyle: 'subtle' | 'groove'
  sfx: boolean
  musicVolume: number // 0..1
  sfxVolume: number // 0..1
}

const MAX_VOICES = 32

type Partial = [ratio: number, amp: number, decay: number]
type ToneKind = Instrument | 'pluck' | 'mbell' | 'keys'
const TONES: Record<ToneKind, { partials: Partial[]; attack: number; noise: number; len: number }> = {
  // SFX instruments (theme dependent)
  glass: { partials: [[1, 1, 1.1], [2.0, 0.38, 0.65], [3.01, 0.18, 0.4], [4.17, 0.08, 0.25]], attack: 0.002, noise: 0.04, len: 1.4 },
  bell: { partials: [[1, 1, 1.2], [2.76, 0.32, 0.5], [5.4, 0.12, 0.3]], attack: 0.001, noise: 0.03, len: 1.5 },
  marimba: { partials: [[1, 1, 0.5], [3.93, 0.28, 0.1], [9.2, 0.06, 0.04]], attack: 0.001, noise: 0.07, len: 0.8 },
  soft: { partials: [[1, 1, 0.9], [2, 0.28, 0.45], [3, 0.08, 0.25]], attack: 0.006, noise: 0.012, len: 1.2 },
  // music instruments
  pluck: { partials: [[1, 1, 0.38], [2, 0.36, 0.18], [3, 0.12, 0.1], [4, 0.05, 0.07]], attack: 0.004, noise: 0.02, len: 0.8 },
  // soft felt-piano-like keys: slow attack, no click transient, mellow partials
  keys: { partials: [[1, 1, 1.1], [2, 0.18, 0.5], [3, 0.05, 0.3]], attack: 0.018, noise: 0, len: 1.6 },
  mbell: { partials: [[1, 1, 0.9], [2, 0.22, 0.45], [3, 0.08, 0.28], [4.2, 0.04, 0.18]], attack: 0.002, noise: 0.01, len: 1.3 },
}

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
  music: AdaptiveMusic | null = null
  private scheduler = 0
  private lastPlay = new Map<string, number>()
  private hidden = false
  private game = { active: false, stage: 1, combo: 0 }

  constructor(settings: AudioSettings) {
    this.settings = { ...settings }
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state !== 'running' && !this.hidden) this.ctx.resume().catch(() => {})
      return
    }
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!AC) return
    try {
      const nav = navigator as any
      if (nav.audioSession) nav.audioSession.type = 'ambient' // respect iOS silent switch
    } catch { /* not supported */ }
    let ctx: AudioContext
    try {
      ctx = new AC({ latencyHint: 'interactive' })
    } catch {
      ctx = new AC()
    }
    this.initGraph(ctx)
    // iOS: start a sound inside the gesture to fully unlock
    const b = ctx.createBuffer(1, 1, ctx.sampleRate)
    const s = ctx.createBufferSource()
    s.buffer = b
    s.connect(ctx.destination)
    s.start(0)
    ctx.resume().catch(() => {})
    this.unlocked = true
    this.scheduler = window.setInterval(() => {
      if (this.ctx && this.ctx.state === 'running') this.music?.tick(this.ctx.currentTime)
    }, 50)
    this.prerenderIdle()
    if (this.game.active) this.syncMusic()
  }

  private offline = false

  /** Builds the node graph on any (real or offline) context. */
  private initGraph(ctx: BaseAudioContext) {
    this.ctx = ctx as AudioContext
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
    this.renderFixed()
    this.music = new AdaptiveMusic(
      {
        ctx,
        note: (kind, midi, when, gain, pan, dest) => this.playTone(kind as ToneKind, midi, { when, gain, pan, dest }),
        hit: (key, when, gain, pan, dest) => this.play(key, { when, gain, pan, dest }),
        onStageStart: (stage, when) => this.stageChime(stage, when),
      },
      this.musicBus
    )
    this.music.setStyle(this.settings.musicStyle, ctx.currentTime)
    this.applySettings()
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running'
  }

  private musicWanted() {
    return this.settings.music && !this.settings.muted && this.game.active
  }

  private syncMusic() {
    const m = this.music
    if (!m || !this.ctx) return
    const now = this.ctx.currentTime
    if (this.musicWanted()) {
      if (!m.isRunning) {
        m.start(now, this.game.stage)
        m.setCombo(this.game.combo, now)
      }
    } else if (m.isRunning) m.stop(now, 1.2)
  }

  setSettings(s: AudioSettings) {
    this.settings = { ...s }
    this.applySettings()
    if (this.music && this.ctx) this.music.setStyle(s.musicStyle as MusicStyle, this.ctx.currentTime)
    this.syncMusic()
  }

  setInstrument(i: Instrument) {
    this.instrument = i
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    if (!this.ctx) return
    if (hidden) this.ctx.suspend().catch(() => {})
    else this.ctx.resume().catch(() => {})
  }

  private applySettings() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const s = this.settings
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, t, 0.03)
    this.sfxBus.gain.setTargetAtTime(s.sfx ? s.sfxVolume : 0, t, 0.03)
    this.musicBus.gain.setTargetAtTime(s.music ? s.musicVolume : 0, t, 0.25)
  }

  /* ------------------------------------------------------ game music API */
  gameStart(stage: number, combo: number) {
    this.game = { active: true, stage, combo }
    if (this.music && this.ctx && this.music.isRunning) this.music.stop(this.ctx.currentTime, 0.4)
    this.syncMusic()
    if (this.music && !this.music.isRunning) this.music.setStage(stage)
  }

  gameStop() {
    this.game.active = false
    if (this.music && this.ctx) this.music.stop(this.ctx.currentTime, 1.5)
  }

  gameCombo(c: number) {
    this.game.combo = c
    if (this.music && this.ctx) this.music.setCombo(c, this.ctx.currentTime)
  }

  /** Stage up: music changes key on the next beat (or chime immediately if music is off). */
  gameStage(stage: number) {
    this.game.stage = stage
    if (!this.music || !this.ctx) return
    if (this.music.isRunning) this.music.setStage(stage)
    else {
      this.music.setStage(stage)
      this.stageChime(stage, this.ctx.currentTime + 0.05)
    }
  }

  /* --------------------------------------------------------- rendering */
  private makeBuffer(seconds: number, fill: (data: Float32Array, sr: number) => void): AudioBuffer {
    const ctx = this.ctx!
    const len = Math.ceil(seconds * ctx.sampleRate)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    fill(buf.getChannelData(0), ctx.sampleRate)
    return buf
  }

  private renderTone(freq: number, kind: ToneKind, seed: number): AudioBuffer {
    const def = TONES[kind]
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
      const nLen = Math.floor(sr * 0.01)
      let lp = 0
      for (let i = 0; i < nLen; i++) {
        lp += (rnd() - lp) * 0.45
        d[i] += lp * def.noise * (1 - i / nLen) * 3
      }
      const aLen = Math.max(1, Math.floor(def.attack * sr))
      let peak = 0
      for (let i = 0; i < d.length; i++) {
        if (i < aLen) d[i] *= i / aLen
        peak = Math.max(peak, Math.abs(d[i]))
      }
      const g = peak > 0 ? 0.8 / peak : 1
      const fLen = Math.floor(sr * 0.08)
      for (let i = 0; i < d.length; i++) {
        d[i] *= g
        if (i > d.length - fLen) d[i] *= (d.length - i) / fLen
      }
    })
  }

  private tone(kind: ToneKind, midi: number): AudioBuffer {
    const m = Math.round(midi)
    const key = `t:${kind}:${m}`
    let b = this.buffers.get(key)
    if (!b) {
      b = this.renderTone(mtof(m), kind, m * 7 + kind.length)
      this.buffers.set(key, b)
    }
    return b
  }

  /** Pre-render the commonly used tone ranges in small idle chunks (no jank). */
  private prerenderIdle() {
    const jobs: [ToneKind, number][] = []
    for (let m = 55; m <= 80; m++) jobs.push(['keys', m])
    for (let m = 60; m <= 100; m++) jobs.push([this.instrument, m])
    for (let m = 74; m <= 100; m++) jobs.push(['mbell', m])
    const run = () => {
      for (let i = 0; i < 6 && jobs.length; i++) {
        const [k, m] = jobs.shift()!
        this.tone(k, m)
      }
      if (jobs.length) setTimeout(run, 16)
    }
    setTimeout(run, 30)
  }

  private renderFixed() {
    // placement: soft woody thump + tight click
    this.buffers.set('place', this.makeBuffer(0.16, (d, sr) => {
      const rnd = noiseGen(7)
      let ph = 0
      let lp = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const f = 200 * Math.exp(-t * 28) + 92
        ph += (2 * Math.PI * f) / sr
        lp += (rnd() - lp) * 0.35
        d[i] = Math.sin(ph) * Math.exp(-t * 38) * 0.9 + lp * Math.exp(-t * 900) * 1.3 + Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-t * 120) * 0.14
      }
    }))
    this.buffers.set('pick', this.makeBuffer(0.1, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        d[i] = (Math.sin(2 * Math.PI * 1760 * t) * 0.5 + Math.sin(2 * Math.PI * 2640 * t) * 0.15) * Math.exp(-t * 60) * Math.min(1, i / 40)
      }
    }))
    this.buffers.set('tap', this.makeBuffer(0.07, (d, sr) => {
      let ph = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        ph += (2 * Math.PI * (900 - t * 4000)) / sr
        d[i] = Math.sin(ph) * Math.exp(-t * 70) * 0.55 * Math.min(1, i / 30)
      }
    }))
    this.buffers.set('deny', this.makeBuffer(0.22, (d, sr) => {
      let ph = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        ph += (2 * Math.PI * (330 - 90 * Math.min(1, t / 0.12))) / sr
        d[i] = (Math.sin(ph) + 0.25 * Math.sin(ph * 2)) * Math.exp(-t * 16) * 0.5 * Math.min(1, i / 120)
      }
    }))
    this.buffers.set('shimmer', this.makeBuffer(1.1, (d, sr) => {
      const rnd = noiseGen(99)
      let hp = 0, prev = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const n = rnd()
        hp = 0.93 * (hp + n - prev)
        prev = n
        d[i] = hp * Math.min(1, t / 0.05) * Math.exp(-t * 3.5) * 0.18
      }
    }))
    // music percussion: soft, round, never harsh
    this.buffers.set('kick', this.makeBuffer(0.32, (d, sr) => {
      let ph = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        ph += (2 * Math.PI * (46 + 64 * Math.exp(-t * 32))) / sr
        d[i] = Math.sin(ph) * Math.exp(-t * 10) * Math.min(1, i / 60) * 0.85
      }
    }))
    this.buffers.set('shaker', this.makeBuffer(0.09, (d, sr) => {
      const rnd = noiseGen(31)
      let a = 0, b = 0, pa = 0, pb = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        const n = rnd()
        a = 0.8 * (a + n - pa); pa = n
        b = 0.8 * (b + a - pb); pb = a
        d[i] = b * Math.min(1, t / 0.004) * Math.exp(-t * 55) * 0.45
      }
    }))
    this.buffers.set('tick', this.makeBuffer(0.05, (d, sr) => {
      const rnd = noiseGen(5)
      for (let i = 0; i < d.length; i++) {
        const t = i / sr
        d[i] = Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t * 95) * 0.35 + rnd() * Math.exp(-t * 260) * 0.12
      }
    }))
  }

  /* ----------------------------------------------------------- playback */
  private play(key: string | AudioBuffer, opts: { when?: number; rate?: number; gain?: number; detune?: number; pan?: number; dest?: AudioNode } = {}) {
    const ctx = this.ctx
    if (!ctx || (ctx.state !== 'running' && !this.offline)) return
    const buf = typeof key === 'string' ? this.buffers.get(key) : key
    if (!buf) return
    const now = ctx.currentTime
    this.voices = this.voices.filter((v) => v.t > now)
    if (!this.offline && this.voices.length >= MAX_VOICES) {
      const old = this.voices.shift()
      try { old?.src.stop() } catch { /* already stopped */ }
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    if (opts.rate) src.playbackRate.value = opts.rate
    if (opts.detune) src.detune.value = opts.detune
    const g = ctx.createGain()
    g.gain.value = opts.gain ?? 1
    src.connect(g)
    let node: AudioNode = g
    if (opts.pan && (ctx as any).createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, opts.pan))
      g.connect(p)
      node = p
    }
    node.connect(opts.dest || this.sfxBus)
    const when = Math.max(now, opts.when ?? now)
    src.start(when)
    this.voices.push({ src, t: when + buf.duration / (opts.rate || 1) })
  }

  private playTone(kind: ToneKind, midi: number, opts: { when?: number; gain?: number; pan?: number; dest?: AudioNode } = {}) {
    if (!this.ctx) return
    this.play(this.tone(kind, midi), { ...opts, detune: (Math.random() - 0.5) * 5 })
  }

  private throttle(key: string, ms: number): boolean {
    const t = performance.now()
    if (t - (this.lastPlay.get(key) || 0) < ms) return false
    this.lastPlay.set(key, t)
    return true
  }

  /** Chord tones of the current harmony in [lo, hi). */
  private chord(lo: number, hi: number): number[] {
    return this.music ? this.music.chordTones(lo, hi) : [60, 64, 67, 71].filter((m) => m >= lo && m < hi)
  }

  /** Ascending ladder of chord tones over several octaves (for combo climbing). */
  private ladder(lo: number, hi: number): number[] {
    const base = this.chord(lo, lo + 12)
    const out: number[] = []
    for (let o = 0; o < 4; o++) for (const m of base) if (m + 12 * o < hi) out.push(m + 12 * o)
    return out.sort((a, b) => a - b)
  }

  /* --------------------------------------------------------- game events */
  tap() {
    if (this.throttle('tap', 40)) this.play('tap', { gain: 0.5 })
  }

  pick() {
    if (this.throttle('pick', 30)) this.play('pick', { gain: 0.3, rate: 0.98 + Math.random() * 0.04 })
  }

  place(size: number, x = 0) {
    const rate = 1.08 - Math.min(size, 9) * 0.025 + (Math.random() - 0.5) * 0.03
    this.play('place', { gain: 0.72, rate, pan: x * 0.25 })
    // quiet chord-tone accent → placements blend with the music
    const tones = this.chord(72, 84)
    if (tones.length) this.playTone(this.instrument, tones[Math.floor(Math.random() * tones.length)], { gain: 0.06, pan: x * 0.25 })
  }

  deny() {
    if (this.throttle('deny', 120)) this.play('deny', { gain: 0.4 })
  }

  /** Line clear: chord voicing grows with lines, start note climbs with combo. */
  clear(lines: number, combo: number, x = 0) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.005
    this.music?.duck(t)
    const lad = this.ladder(64, 100)
    const count = lines <= 1 ? 2 : lines === 2 ? 3 : lines === 3 ? 4 : 6
    const start = Math.min(Math.max(combo - 1, 0), Math.max(0, lad.length - count))
    const strum = lines >= 3 ? 0.04 : 0.03
    for (let i = 0; i < count; i++) {
      const m = lad[start + i]
      if (m === undefined) break
      this.playTone(this.instrument, m, { when: t + i * strum, gain: i === 0 ? 0.5 : 0.36, pan: x * 0.3 + (i - count / 2) * 0.07 })
    }
    if (lines >= 2 || combo >= 3) this.play('shimmer', { when: t, gain: Math.min(0.2 + lines * 0.08 + combo * 0.02, 0.5) })
  }

  perfect() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.25
    this.ladder(64, 100).slice(0, 9).forEach((m, i) => this.playTone(this.instrument, m, { when: t + i * 0.06, gain: 0.32 }))
    this.play('shimmer', { when: t, gain: 0.5 })
  }

  private majorArp(stage: number, lo: number): number[] {
    const r = stageDef(stage).root
    let base = r
    while (base < lo) base += 12
    return [base, base + 4, base + 7, base + 12, base + 16]
  }

  /** New stage: bright rising bell figure in the NEW key, exactly on the beat. */
  stageChime(stage: number, when: number) {
    const notes = this.majorArp(stage, 72)
    notes.slice(0, 4).forEach((m, i) => this.playTone('mbell', m, { when: when + i * 0.14, gain: 0.18, pan: (i - 2) * 0.1 }))
  }

  bestRecord() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    const n = this.majorArp(this.game.stage, 67)
    ;[[n[1], 0], [n[2], 0.12], [n[3], 0.24], [n[4], 0.4]].forEach(([m, dt]) => this.playTone(this.instrument, m, { when: t + dt, gain: 0.34 }))
    this.playTone(this.instrument, n[3] + 7, { when: t + 0.4, gain: 0.24 })
  }

  levelUp() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    this.majorArp(this.game.stage, 72).slice(0, 4).forEach((m, i) => this.playTone('mbell', m, { when: t + i * 0.08, gain: 0.32 }))
  }

  gameOver() {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + 0.05
    this.chord(60, 76).reverse().forEach((m, i) => this.playTone('soft', m, { when: t + i * 0.22, gain: 0.28 }))
    this.gameStop()
  }

  /* ---------------------------------------------------- test / diagnostics */
  /**
   * Renders a scripted gameplay soundtrack offline (for previews / QA).
   * events: [time, action, value] with action 'combo' | 'clear' | 'stage' | 'place'
   */
  static async renderPreview(settings: AudioSettings, seconds: number, events: [number, string, number][], seed = 1, sampleRate = 44100) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate)
    const eng = new AudioEngine({ ...settings, muted: false })
    eng.offline = true
    eng.initGraph(ctx)
    const m = eng.music!
    m.start(0, 1, seed)
    eng.game = { active: true, stage: 1, combo: 0 }
    const evs = [...events].sort((a, b) => a[0] - b[0])
    let k = 0
    // a tiny shim so SFX schedule at the event time instead of ctx.currentTime (=0 offline)
    const at = (t: number, fn: () => void) => {
      Object.defineProperty(ctx, 'currentTime', { value: t, configurable: true })
      fn()
    }
    for (let t = 0; t < seconds; t += 0.05) {
      while (k < evs.length && evs[k][0] <= t) {
        const [et, a, v] = evs[k++]
        at(et, () => {
          if (a === 'combo') m.setCombo(v, et)
          else if (a === 'stage') { eng.game.stage = v; m.setStage(v) }
          else if (a === 'clear') { eng.clear(v, eng.game.combo); }
          else if (a === 'place') eng.place(3, 0)
          if (a === 'combo') eng.game.combo = v
        })
      }
      at(t, () => m.tick(t))
    }
    delete (ctx as any).currentTime
    return ctx.startRendering()
  }


  diagnostics() {
    return {
      state: this.ctx?.state,
      sampleRate: this.ctx?.sampleRate,
      buffers: this.buffers.size,
      voices: this.voices.length,
      musicRunning: !!this.music?.isRunning,
      stage: this.music?.currentStage,
    }
  }
}
