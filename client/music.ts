/**
 * Adaptive game music.
 *
 * Design goals (from player feedback):
 *  - the background bed must be barely noticeable (pure sine chords, low-passed,
 *    no detuned/beating oscillators, no random melody) — or switched off
 *  - "uplifting" energy comes from GAMEPLAY: clearing lines and building combos
 *    fades in a pluck arpeggio → soft percussion → bell motif, quantized to
 *    the beat; breaking the combo fades them out again
 *  - every in-game STAGE (by lines cleared) changes key (always upward),
 *    chord progression, tempo and groove → the sound evolves with your level
 *  - every game picks its own progression / arpeggio / motif → never the same
 *  - all SFX ask `chordTones()` for the current harmony, so placement and clear
 *    sounds always fit the music
 *
 * Purely cosmetic: never affects scoring or block generation.
 */

export type MusicStyle = 'off' | 'subtle' | 'groove'

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

export function fold(m: number, lo: number, hi: number): number {
  while (m < lo) m += 12
  while (m >= hi) m -= 12
  return m
}

/* ------------------------------------------------------------- harmony */
// chords as semitone offsets from the key root (major key, 7th/6th colours)
const CH = {
  I: [0, 4, 7, 11],
  ii: [2, 5, 9, 12],
  iii: [4, 7, 11, 14],
  IV: [5, 9, 12, 16],
  V: [7, 11, 14, 16],
  vi: [9, 12, 16, 19],
}
const P = {
  pop: [CH.I, CH.vi, CH.IV, CH.V],
  royal: [CH.IV, CH.V, CH.iii, CH.vi], // bright "rising" progression
  climb: [CH.I, CH.iii, CH.IV, CH.V],
  sad2happy: [CH.vi, CH.IV, CH.I, CH.V],
  axis: [CH.I, CH.V, CH.vi, CH.IV],
  jazz: [CH.ii, CH.V, CH.I, CH.vi],
}

export interface StageDef {
  name: string
  root: number // MIDI note of key root
  bpm: number
  progs: number[][][]
}

/** Stage palettes: key rises every stage, tempo gently increases. */
export const STAGES: StageDef[] = [
  { name: 'Dawn', root: 48, bpm: 88, progs: [P.pop, P.climb, P.axis] }, // C
  { name: 'Breeze', root: 50, bpm: 91, progs: [P.axis, P.sad2happy, P.pop] }, // D
  { name: 'Ripple', root: 52, bpm: 94, progs: [P.royal, P.climb, P.jazz] }, // E
  { name: 'Glow', root: 53, bpm: 97, progs: [P.climb, P.jazz, P.royal] }, // F
  { name: 'Rise', root: 55, bpm: 100, progs: [P.royal, P.axis, P.pop] }, // G
  { name: 'Shine', root: 57, bpm: 103, progs: [P.sad2happy, P.royal, P.climb] }, // A
  { name: 'Aurora', root: 58, bpm: 106, progs: [P.axis, P.jazz, P.royal] }, // Bb
]

export function stageDef(stage: number): StageDef {
  return STAGES[(Math.max(1, stage) - 1) % STAGES.length]
}

/** Lines needed for each stage: 6, 14, 24, 36, 50, 66, 84 … */
export function stageForLines(lines: number): number {
  let stage = 1
  let need = 6
  let step = 8
  while (lines >= need) {
    stage++
    need += step
    step += 2
  }
  return stage
}
export function linesForStage(stage: number): number {
  let need = 0
  let step = 6
  for (let s = 1; s < stage; s++) {
    need += step
    step += 2
  }
  return need
}

const ARP_PATTERNS = [
  [0, 1, 2, 3, 2, 1, 0, 1],
  [0, 2, 1, 3, 0, 2, 1, 3],
  [0, 1, 2, 4, 3, 2, 1, 2],
  [0, 2, 4, 2, 1, 3, 5, 3],
  [2, 1, 0, 1, 3, 2, 1, 2],
]
const BELL_RHYTHMS = [
  [0, 3, 6],
  [0, 2, 5],
  [0, 3, 4, 6],
  [1, 4, 6],
]
const PENTA = [0, 2, 4, 7, 9]

/** Mixer levels (absolute linear gain of each layer at level 1). */
const MIX = {
  bed: 0.075, // deliberately very quiet
  arp: 0.34,
  perc: 0.3,
  bell: 0.18,
}

export interface MusicHost {
  ctx: BaseAudioContext
  /** play a pitched sample: kind = 'pluck' | 'bell' | … */
  note(kind: string, midi: number, when: number, gain: number, pan: number, dest: AudioNode): void
  /** play an unpitched buffer ('kick', 'shaker', 'tick') */
  hit(key: string, when: number, gain: number, pan: number, dest: AudioNode): void
  /** called exactly at the beat where a new stage's key starts */
  onStageStart(stage: number, when: number): void
}

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Voice {
  osc: OscillatorNode
  gain: GainNode
}

export class AdaptiveMusic {
  style: MusicStyle = 'subtle'
  readonly output: GainNode
  private duckNode: GainNode
  private bedGain: GainNode
  private bedFilter: BiquadFilterNode
  private arpGain: GainNode
  private percGain: GainNode
  private bellGain: GainNode
  private wave: PeriodicWave

  private running = false
  private stage = 1
  private pendingStage = 0
  private combo = 0
  private nextTime = 0
  private step = 0
  private chordIdx = -1
  private prog: number[][] = P.pop
  private arp: number[] = ARP_PATTERNS[0]
  private bellRhythm: number[] = BELL_RHYTHMS[0]
  private motif: number[] = [0, 2, 3, 1]
  private motifPos = 0
  private rnd = rng(1)
  private voices: Voice[] = []
  private target = { bed: 0, arp: 0, perc: 0, bell: 0 }
  private activeUntil = { arp: 0, perc: 0, bell: 0 }

  constructor(private host: MusicHost, dest: AudioNode) {
    const ctx = host.ctx
    this.output = ctx.createGain()
    this.duckNode = ctx.createGain()
    this.bedGain = ctx.createGain()
    this.bedFilter = ctx.createBiquadFilter()
    this.bedFilter.type = 'lowpass'
    this.bedFilter.frequency.value = 900
    this.bedFilter.Q.value = 0.3
    this.arpGain = ctx.createGain()
    this.percGain = ctx.createGain()
    this.bellGain = ctx.createGain()
    for (const g of [this.bedGain, this.arpGain, this.percGain, this.bellGain]) g.gain.value = 0
    this.bedFilter.connect(this.bedGain)
    this.bedGain.connect(this.duckNode)
    this.arpGain.connect(this.duckNode)
    this.percGain.connect(this.duckNode)
    this.bellGain.connect(this.duckNode)
    this.duckNode.connect(this.output)
    this.output.connect(dest)
    // warm sine: fundamental + faint 2nd/3rd harmonic (no detune → no beating)
    this.wave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0.12, 0.04]))
  }

  get isRunning() {
    return this.running
  }
  get currentStage() {
    return this.stage
  }

  /** Current harmony folded into [lo, hi), sorted. Works even when stopped. */
  chordTones(lo: number, hi: number): number[] {
    const def = stageDef(this.stage)
    const ch = this.prog[Math.max(0, this.chordIdx) % this.prog.length]
    const out = [...new Set(ch.map((o) => fold(def.root + o, lo, hi)))]
    return out.sort((a, b) => a - b)
  }

  rootNote(lo: number, hi: number): number {
    const def = stageDef(this.stage)
    const ch = this.prog[Math.max(0, this.chordIdx) % this.prog.length]
    return fold(def.root + ch[0], lo, hi)
  }

  start(now: number, stage: number, seed = (Math.random() * 2 ** 32) >>> 0) {
    this.stopVoices(now, 0.2)
    this.rnd = rng(seed)
    this.stage = Math.max(1, stage)
    this.pendingStage = 0
    this.combo = 0
    this.pickVariation()
    this.step = 0
    this.chordIdx = -1
    this.nextTime = now + 0.12
    this.running = true
    this.duckNode.gain.cancelScheduledValues(now)
    this.duckNode.gain.setValueAtTime(1, now)
  }

  stop(now: number, fade = 1.6) {
    if (!this.running) return
    this.running = false
    for (const g of [this.bedGain, this.arpGain, this.percGain, this.bellGain]) {
      g.gain.cancelScheduledValues(now)
      g.gain.setTargetAtTime(0, now, fade / 4)
    }
    this.stopVoices(now, fade / 3)
  }

  setStyle(s: MusicStyle, now: number) {
    this.style = s
    if (this.running) this.applyLevels(now, 0.3)
  }

  setCombo(c: number, now: number) {
    const rising = c > this.combo
    this.combo = c
    // rising energy reacts within ~a beat; falling energy fades over ~2 s
    if (this.running) this.applyLevels(now, rising ? 0.12 : 0.9)
  }

  /** Request a stage change; the key switches on the next beat. */
  setStage(stage: number) {
    if (stage === this.stage && !this.pendingStage) return
    if (!this.running) {
      this.stage = stage
      this.pickVariation()
      this.chordIdx = 0
      return
    }
    this.pendingStage = stage
  }

  /** Sidechain-style dip so clear sounds stay crisp. */
  duck(when: number) {
    const g = this.duckNode.gain
    g.cancelScheduledValues(when)
    g.setTargetAtTime(0.42, when, 0.02)
    g.setTargetAtTime(1, when + 0.18, 0.35)
  }

  /** Schedule everything up to now + lookahead. Call ~every 50–100 ms. */
  tick(now: number) {
    if (!this.running) return
    if (this.nextTime < now - 0.3) this.nextTime = now + 0.05 // recovered from a stall
    const horizon = now + 0.2
    while (this.nextTime < horizon) {
      this.scheduleStep(this.nextTime)
      this.nextTime += this.stepDur()
      this.step++
    }
  }

  /* ------------------------------------------------------------ internals */
  private stepDur() {
    return 60 / stageDef(this.stage).bpm / 2 // eighth notes
  }

  private pickVariation() {
    const def = stageDef(this.stage)
    const r = this.rnd
    this.prog = def.progs[Math.floor(r() * def.progs.length)]
    this.arp = ARP_PATTERNS[Math.floor(r() * ARP_PATTERNS.length)]
    this.bellRhythm = BELL_RHYTHMS[Math.floor(r() * BELL_RHYTHMS.length)]
    // short singable motif: stepwise pentatonic movement
    const m: number[] = []
    let d = Math.floor(r() * 3)
    for (let i = 0; i < 6; i++) {
      m.push(d)
      d = Math.max(0, Math.min(7, d + (r() < 0.5 ? -1 : 1) * (r() < 0.75 ? 1 : 2)))
    }
    this.motif = m
    this.motifPos = 0
  }

  private levels() {
    if (this.style === 'off') return { bed: 0, arp: 0, perc: 0, bell: 0 }
    const c = this.combo
    const s = this.stage
    const groove = this.style === 'groove'
    return {
      bed: 1,
      arp: c >= 1 ? Math.min(1, 0.6 + 0.12 * (c - 1)) : groove ? 0.45 : 0,
      perc: c >= 3 ? Math.min(1, 0.65 + 0.1 * (c - 3)) : groove && s >= 2 ? 0.5 : 0,
      bell: c >= 5 ? Math.min(1, 0.65 + 0.1 * (c - 5)) : groove && s >= 4 ? 0.4 : 0,
    }
  }

  private applyLevels(t: number, tc: number) {
    const lv = this.levels()
    this.target = lv
    const set = (g: GainNode, v: number, k: number) => {
      g.gain.cancelScheduledValues(t)
      g.gain.setTargetAtTime(v * k, t, tc)
    }
    set(this.bedGain, lv.bed, MIX.bed)
    set(this.arpGain, lv.arp, MIX.arp)
    set(this.percGain, lv.perc, MIX.perc)
    set(this.bellGain, lv.bell, MIX.bell)
    // keep scheduling notes for a while after a layer is turned off (fade tail)
    const tail = t + tc * 5
    if (lv.arp > 0) this.activeUntil.arp = Infinity
    else if (this.activeUntil.arp === Infinity) this.activeUntil.arp = tail
    if (lv.perc > 0) this.activeUntil.perc = Infinity
    else if (this.activeUntil.perc === Infinity) this.activeUntil.perc = tail
    if (lv.bell > 0) this.activeUntil.bell = Infinity
    else if (this.activeUntil.bell === Infinity) this.activeUntil.bell = tail
  }

  private stopVoices(t: number, tc: number) {
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(t)
      v.gain.gain.setTargetAtTime(0, t, tc)
      try {
        v.osc.stop(t + tc * 8)
      } catch {
        /* already stopped */
      }
    }
    this.voices = []
  }

  private startChord(t: number, dur: number) {
    // release previous chord smoothly (overlaps the new one → legato)
    this.stopVoices(t, 0.5)
    if (this.style === 'off') return
    const ctx = this.host.ctx
    const def = stageDef(this.stage)
    const ch = this.prog[this.chordIdx]
    const tones = [...new Set(ch.map((o) => fold(def.root + o, 52, 66)))].sort((a, b) => a - b)
    const mk = (midi: number, peak: number, attack: number, sine = false) => {
      const osc = ctx.createOscillator()
      if (sine) osc.type = 'sine'
      else osc.setPeriodicWave(this.wave)
      osc.frequency.value = mtof(midi)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(peak, t + attack)
      // slow breathing swell inside the chord – movement without rhythm
      g.gain.linearRampToValueAtTime(peak * 0.7, t + dur * 0.85)
      osc.connect(g)
      g.connect(this.bedFilter)
      osc.start(t)
      osc.stop(t + dur + 6)
      this.voices.push({ osc, gain: g })
    }
    for (const m of tones) mk(m, 0.22 / tones.length + 0.03, 1.4)
    mk(fold(def.root + ch[0], 36, 48), 0.32, 0.5, true) // soft sub bass
  }

  private scheduleStep(t: number) {
    if (this.pendingStage && this.step % 2 === 0) {
      // switch key on a beat: restart the bar in the new stage
      this.stage = this.pendingStage
      this.pendingStage = 0
      this.pickVariation()
      this.step = 0
      this.chordIdx = -1
      this.host.onStageStart(this.stage, t)
    }
    const s8 = this.step % 8
    const s16 = this.step % 16
    if (s16 === 0) {
      this.chordIdx = (this.chordIdx + 1) % this.prog.length
      if (this.chordIdx === 0 && this.step > 0 && this.rnd() < 0.5) {
        // small variation every cycle so long stages don't loop identically
        this.arp = ARP_PATTERNS[Math.floor(this.rnd() * ARP_PATTERNS.length)]
      }
      this.startChord(t, this.stepDur() * 16)
    }
    if (s8 === 0) this.applyLevels(t, this.combo > 0 ? 0.12 : 0.9)
    if (this.style === 'off') return
    const h = this.host
    const r = this.rnd

    // pluck arpeggio
    if (t < this.activeUntil.arp) {
      const tones = this.chordTones(57, 69)
      const ext = [...tones, ...tones.map((n) => n + 12)]
      const n = ext[this.arp[s8] % ext.length]
      const vel = s8 === 0 ? 1 : s8 % 2 === 0 ? 0.8 : 0.62
      h.note('pluck', n, t, vel * (0.94 + r() * 0.12), s8 % 2 ? 0.18 : -0.18, this.arpGain)
    }
    // soft percussion
    if (t < this.activeUntil.perc) {
      if (s8 === 0 || s8 === 4) h.hit('kick', t, 0.9, 0, this.percGain)
      if (this.combo >= 6 && s8 === 7) h.hit('kick', t, 0.5, 0, this.percGain)
      h.hit('shaker', t, (s8 % 2 ? 0.55 : 0.3) * (0.9 + r() * 0.2), 0.25, this.percGain)
      if ((this.stage >= 3 || this.combo >= 4) && (s8 === 2 || s8 === 6)) h.hit('tick', t, 0.5, -0.2, this.percGain)
    }
    // bell motif
    if (t < this.activeUntil.bell && this.bellRhythm.includes(s8)) {
      const def = stageDef(this.stage)
      const deg = this.motif[this.motifPos % this.motif.length]
      this.motifPos++
      const off = PENTA[deg % 5] + 12 * Math.floor(deg / 5)
      h.note('mbell', fold(def.root + off, 76, 88) + (deg >= 5 ? 12 : 0), t, 0.75, 0.1, this.bellGain)
    }
  }
}
