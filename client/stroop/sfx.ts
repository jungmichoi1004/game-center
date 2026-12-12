/**
 * STROOP sound effects — tiny Web Audio synth (no audio files).
 * Soft, short tones suitable for 40–60대 players; no background music.
 */
type Wave = OscillatorType

export class Sfx {
  enabled = true
  private ctx: AudioContext | null = null
  private out: GainNode | null = null

  /** must be called from a user gesture (iOS) */
  unlock() {
    try {
      if (!this.ctx) {
        const AC: typeof AudioContext | undefined = (window as any).AudioContext || (window as any).webkitAudioContext
        if (!AC) return
        this.ctx = new AC()
        const comp = this.ctx.createDynamicsCompressor()
        comp.threshold.value = -14
        comp.ratio.value = 4
        this.out = this.ctx.createGain()
        this.out.gain.value = 0.55
        this.out.connect(comp).connect(this.ctx.destination)
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume()
    } catch {
      /* audio unavailable */
    }
  }

  private tone(freq: number, dur: number, o: { type?: Wave; vol?: number; when?: number; slide?: number } = {}) {
    if (!this.enabled || !this.ctx || !this.out) return
    const t = this.ctx.currentTime + (o.when || 0)
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = o.type || 'sine'
    osc.frequency.setValueAtTime(freq, t)
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + o.slide), t + dur)
    const v = o.vol ?? 0.22
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g).connect(this.out)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  private lastTap = 0
  /** true when another button sound just played (global click sound + a handler's own tap → one sound) */
  private recent() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - this.lastTap < 70) return true
    this.lastTap = now
    return false
  }
  /** 일반 버튼: 짧은 '톡' */
  tap() {
    if (this.recent()) return
    this.tone(880, 0.06, { type: 'triangle', vol: 0.12 })
  }
  /** 시작 · 출발 버튼: 밝은 '띠링' */
  start() {
    if (this.recent()) return
    this.tone(784, 0.09, { type: 'triangle', vol: 0.15 })
    this.tone(1175, 0.16, { type: 'sine', vol: 0.13, when: 0.07 })
  }
  /** 닫기 · 나가기 버튼: 낮은 '톡' */
  back() {
    if (this.recent()) return
    this.tone(523, 0.08, { type: 'triangle', vol: 0.12, slide: -80 })
  }
  correct(combo: number) {
    const f = 660 * Math.pow(2, Math.min(combo, 12) / 24)
    this.tone(f, 0.1, { type: 'triangle', vol: 0.2 })
    this.tone(f * 1.5, 0.14, { type: 'sine', vol: 0.14, when: 0.06 })
  }
  held() {
    this.tone(523, 0.12, { type: 'sine', vol: 0.16 })
    this.tone(784, 0.16, { type: 'sine', vol: 0.12, when: 0.08 })
  }
  wrong() {
    this.tone(196, 0.22, { type: 'square', vol: 0.07, slide: -60 })
    this.tone(147, 0.26, { type: 'sine', vol: 0.16, when: 0.02 })
  }
  timeout() {
    this.tone(330, 0.24, { type: 'sine', vol: 0.15, slide: -140 })
  }
  count(n: number) {
    this.tone(n === 0 ? 988 : 587, n === 0 ? 0.22 : 0.12, { type: 'triangle', vol: 0.2 })
  }
  fever() {
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', vol: 0.16, when: i * 0.06 }))
  }
  goal() {
    this.tone(784, 0.12, { type: 'triangle', vol: 0.16 })
    this.tone(1175, 0.2, { type: 'triangle', vol: 0.16, when: 0.09 })
  }
  clear() {
    ;[523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.18, when: i * 0.1 }))
    this.tone(1319, 0.5, { type: 'sine', vol: 0.14, when: 0.42 })
  }
  star(i: number) {
    this.tone(1047 * Math.pow(2, (i * 4) / 12), 0.2, { type: 'sine', vol: 0.18 })
    this.tone(2093 * Math.pow(2, (i * 4) / 12), 0.12, { type: 'sine', vol: 0.06, when: 0.03 })
  }
  /** soft pentatonic note — 기억의 마을 window lights / path steps */
  note(i: number) {
    const scale = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186]
    this.tone(scale[((i % scale.length) + scale.length) % scale.length], 0.3, { type: 'sine', vol: 0.16 })
  }
  fail() {
    ;[440, 392, 330].forEach((f, i) => this.tone(f, 0.24, { type: 'sine', vol: 0.14, when: i * 0.16 }))
  }
}
