// Web Audio 기반 소리. 아이폰은 첫 터치 안에서 AudioContext 를 만들어야 소리가 나므로
// 「여행 시작」 버튼에서 unlock() 을 부른다.
import type { SoundName } from './assets'
import meta from './audio.json'

export type Channel = 'music' | 'nature' | 'sfx'
type Amb = 'forest' | 'stream' | 'bamboo'
const DEFAULT_VOL: Record<Channel, number> = { music: 0.55, nature: 0.8, sfx: 0.85 }
const KEY = 'gow.vol'

export class Sound {
  ctx: AudioContext | null = null
  private bufs = {} as Record<SoundName, AudioBuffer>
  private gains = {} as Record<Channel, GainNode>
  private amb = {} as Record<Amb, GainNode>
  private master: GainNode | null = null
  vol: Record<Channel, number>
  muted = false
  private stepIdx = 0
  private woodIdx = 0

  constructor(private raw: Record<SoundName, ArrayBuffer>) {
    let saved: Partial<Record<Channel, number>> = {}
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') } catch { /* 무시 */ }
    this.vol = { ...DEFAULT_VOL, ...saved }
    this.muted = localStorage.getItem('gow.muted') === '1'
  }

  /** 반드시 사용자 터치 이벤트 안에서 호출 */
  async unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {}); return }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    this.ctx = ctx
    const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0)
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(ctx.destination)
    for (const c of ['music', 'nature', 'sfx'] as Channel[]) {
      const g = ctx.createGain(); g.gain.value = this.vol[c]; g.connect(this.master); this.gains[c] = g
    }
    await Promise.all((Object.keys(this.raw) as SoundName[]).map(async n => {
      this.bufs[n] = await ctx.decodeAudioData(this.raw[n].slice(0))
    }))
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) this.ctx.suspend().catch(() => {})
      else this.ctx.resume().catch(() => {})
    })
  }

  private play(name: SoundName, dest: AudioNode | null, opts: { loop?: boolean; offset?: number; dur?: number; rate?: number; gain?: number; fadeIn?: number } = {}) {
    const ctx = this.ctx; const buf = this.bufs[name]
    if (!ctx || !buf || !dest) return null
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!opts.loop
    if (opts.rate) src.playbackRate.value = opts.rate
    const g = ctx.createGain(); const target = opts.gain ?? 1
    if (opts.fadeIn) { g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(target, ctx.currentTime + opts.fadeIn) }
    else g.gain.value = target
    src.connect(g); g.connect(dest)
    if (opts.dur != null) src.start(0, opts.offset ?? 0, opts.dur); else src.start(0, opts.offset ?? 0)
    return src
  }

  startLoops() {
    const ctx = this.ctx; if (!ctx) return
    this.play('bgm_forest', this.gains.music, { loop: true, fadeIn: 4 })
    for (const [k, name] of [['forest', 'amb_forest'], ['stream', 'amb_stream'], ['bamboo', 'amb_bamboo']] as [Amb, SoundName][]) {
      const g = ctx.createGain(); g.gain.value = k === 'forest' ? 1 : 0; g.connect(this.gains.nature); this.amb[k] = g
      const buf = this.bufs[name]
      this.play(name, g, { loop: true, fadeIn: 2, offset: buf ? Math.random() * buf.duration * 0.8 : 0 })
    }
  }
  /** 장소에 따른 주변 소리 섞기(0~1) */
  setAmbience(forest: number, stream: number, bamboo: number) {
    const ctx = this.ctx; if (!ctx || !this.amb.forest) return
    const t = ctx.currentTime
    this.amb.forest.gain.setTargetAtTime(forest, t, 0.6)
    this.amb.stream.gain.setTargetAtTime(stream * 0.9, t, 0.6)
    this.amb.bamboo.gain.setTargetAtTime(bamboo * 0.85, t, 0.6)
  }
  /** v11 새 지저귐(소리 파일 없이 합성): 짧게 올라갔다 내려오는 휘파람 몇 번 */
  chirp(n = 3) {
    const ctx = this.ctx, dest = this.gains.nature; if (!ctx || !dest) return
    let t = ctx.currentTime + 0.05
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'
      const f = 2600 + Math.random() * 1400
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.06); o.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.12)
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.13)
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.15); t += 0.13 + Math.random() * 0.14
    }
  }
  /** 학 울음(낮고 긴 「꾸루룩」 두 번) */
  crane() {
    const ctx = this.ctx, dest = this.gains.nature; if (!ctx || !dest) return
    for (const t0 of [0.1, 0.75]) {
      const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter()
      o.type = 'sawtooth'; o.frequency.setValueAtTime(620, t); o.frequency.linearRampToValueAtTime(760, t + 0.12); o.frequency.linearRampToValueAtTime(560, t + 0.45)
      lp.type = 'lowpass'; lp.frequency.value = 1500
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
      o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.55)
    }
  }
  chime() { this.play('sfx_chime', this.gains.sfx, { gain: 0.8 }) }
  bell() { this.play('sfx_bell', this.gains.sfx, { gain: 0.9 }) }
  lotus() { this.play('sfx_lotus', this.gains.sfx, { gain: 0.8 }) }
  /** 보기를 고를 때 목탁 한 번 */
  moktak() { this.play('sfx_moktak', this.gains.sfx, { gain: 0.75, rate: 0.97 + Math.random() * 0.06 }) }
  /** 문이 열릴 때: 음악을 잠시 낮추고 문 소리 */
  gateOpen() {
    this.play('sfx_gate_open', this.gains.sfx, { gain: 0.95 })
    const ctx = this.ctx, g = this.gains.music
    if (!ctx || !g) return
    const t = ctx.currentTime
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t)
    g.gain.linearRampToValueAtTime(this.vol.music * 0.35, t + 0.4)
    g.gain.linearRampToValueAtTime(this.vol.music, t + 5.5)
  }
  /** 나무 다리 위 발소리 */
  stepWood() {
    const m = meta.steps_wood
    this.woodIdx = (this.woodIdx + 1 + Math.floor(Math.random() * (m.count - 1))) % m.count
    this.play('sfx_steps_wood', this.gains.sfx, { offset: this.woodIdx * m.slot, dur: m.len, rate: 0.95 + Math.random() * 0.1, gain: 0.6 })
  }
  step() {
    const m = meta.steps
    this.stepIdx = (this.stepIdx + 1 + Math.floor(Math.random() * (m.count - 1))) % m.count
    this.play('sfx_steps', this.gains.sfx, { offset: this.stepIdx * m.slot, dur: m.len, rate: 0.94 + Math.random() * 0.12, gain: 0.5 })
  }

  /** v12 도인이 말하는 동안 배경음악을 줄인다 */
  duck(on: boolean) {
    const g = this.gains.music; if (!g || !this.ctx) return
    g.gain.setTargetAtTime(this.vol.music * (on ? 0.3 : 1), this.ctx.currentTime, 0.25)
  }
  setVol(c: Channel, v: number) {
    this.vol[c] = v
    if (this.gains[c] && this.ctx) this.gains[c].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05)
    localStorage.setItem(KEY, JSON.stringify(this.vol))
  }
  setMuted(m: boolean) {
    this.muted = m
    localStorage.setItem('gow.muted', m ? '1' : '0')
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.08)
  }
}
