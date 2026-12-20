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

  constructor(private raw: Partial<Record<SoundName, ArrayBuffer>>, private late?: Promise<Partial<Record<SoundName, ArrayBuffer>>>) {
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
      this.bufs[n] = await ctx.decodeAudioData(this.raw[n]!.slice(0))
    }))
    // v48.1 배경 음악·숲 소리는 나중에 도착하면 그때 풀어서 이어 튼다
    void this.late?.then(r => Promise.all((Object.keys(r) as SoundName[]).map(async n => {
      try { this.bufs[n] = await ctx.decodeAudioData(r[n]!.slice(0)) } catch { return }
      if (this.looping) this.startLoop(n)
    })))
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) this.ctx.suspend().catch(() => {})
      else this.ctx.resume().catch(() => {})
    })
    // v47.18 혜화 님 「배경음악이 대부분 안 나오고, 화면이 꺼졌다 켜지면 나온다」: 아이폰은 화면 유지용 영상이 재생을 시작하거나
    //  다시 틀릴 때 소리판(AudioContext)을 멈춤(suspended·interrupted)으로 돌려놓는다. 화면이 다시 켜질 때만 깨웠으므로
    //  → 멈춘 걸 보면 바로, 터치할 때마다, 2초마다 다시 깨운다
    ctx.addEventListener('statechange', () => { if (ctx.state !== 'running' && !document.hidden) setTimeout(() => this.wake(), 300) })
    for (const ev of ['touchend', 'pointerdown', 'click'] as const) addEventListener(ev, () => this.wake(), { passive: true, capture: true })
    setInterval(() => this.wake(), 2000)
  }
  /** v47.18 멈춰 있으면 다시 틀기(화면이 보이는 동안만) */
  wake() {
    const ctx = this.ctx
    if (!ctx || document.hidden || this.held || ctx.state === 'running') return
    void ctx.resume().catch(() => {})
  }
  /** 목소리 대화 등 일부러 멈춘 동안은 깨우지 않는다 */
  held = false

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

  private looping = false
  private loopOn = new Set<SoundName>()
  private static readonly AMB_OF: Partial<Record<SoundName, Amb>> = { amb_forest: 'forest', amb_stream: 'stream', amb_bamboo: 'bamboo' }
  startLoops() {
    const ctx = this.ctx; if (!ctx || this.looping) return
    this.looping = true
    for (const [k] of [['forest'], ['stream'], ['bamboo']] as [Amb][]) {
      const g = ctx.createGain(); g.gain.value = k === 'forest' ? 1 : 0; g.connect(this.gains.nature); this.amb[k] = g
    }
    for (const n of ['bgm_forest', 'amb_forest', 'amb_stream', 'amb_bamboo'] as SoundName[]) this.startLoop(n)
  }
  /** 받아 둔 반복 소리 하나를 튼다(아직 안 왔으면 도착할 때 다시 불림) */
  private startLoop(name: SoundName) {
    const buf = this.bufs[name]; if (!buf || this.loopOn.has(name)) return
    if (name === 'bgm_forest') { if (this.play(name, this.gains.music, { loop: true, fadeIn: 4 })) this.loopOn.add(name); return }
    const k = Sound.AMB_OF[name]; if (!k || !this.amb[k]) return
    if (this.play(name, this.amb[k], { loop: true, fadeIn: 2, offset: Math.random() * buf.duration * 0.8 })) this.loopOn.add(name)
  }
  /** v34 세계마다 다른 주변 소리(amb_w{n}.mp3, 그 세계에 들어갈 때 받아서 숲 소리 위에 겹침) */
  private worldN = 1
  private worldSrc: AudioBufferSourceNode | null = null
  private worldGain: GainNode | null = null
  private worldBufs = new Map<number, Promise<AudioBuffer | null>>()
  /** 세계마다 숲 소리를 얼마나 남길지(동굴·사막·하늘은 숲새 소리가 어울리지 않음) · 세계 소리 크기 */
  static readonly WORLD_MIX: Record<number, { forest: number; world: number }> = {
    1: { forest: 1, world: 0 }, 2: { forest: 0.6, world: 0.55 }, 3: { forest: 0.6, world: 0.6 }, 4: { forest: 0.08, world: 0.5 },
    5: { forest: 0, world: 0.8 }, 6: { forest: 0.45, world: 0.45 }, 7: { forest: 0.12, world: 0.45 }, 8: { forest: 0.9, world: 0.7 },
    9: { forest: 0.5, world: 0.75 }, 10: { forest: 0.05, world: 0.7 },
  }
  setWorld(n: number, url: (f: string) => string) {
    this.worldN = n
    const ctx = this.ctx; if (!ctx || !this.gains.nature || !this.looping) return
    const old = this.worldSrc, oldG = this.worldGain; this.worldSrc = null; this.worldGain = null
    if (old && oldG) { oldG.gain.setTargetAtTime(0, ctx.currentTime, 0.5); setTimeout(() => { try { old.stop() } catch { /* */ } }, 2500) }
    const mix = Sound.WORLD_MIX[n] ?? Sound.WORLD_MIX[1]
    if (!mix.world) return
    let p = this.worldBufs.get(n)
    if (!p) { p = fetch(url(`amb_w${n}.mp3`)).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ctx.decodeAudioData(b)).catch(() => null); this.worldBufs.set(n, p) }
    void p.then(buf => {
      if (!buf || this.worldN !== n || !this.ctx) return
      const g = ctx.createGain(); g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(mix.world, ctx.currentTime + 3); g.connect(this.gains.nature)
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(g); src.start(0, Math.random() * buf.duration * 0.8)
      this.worldSrc = src; this.worldGain = g
    })
  }
  /** 장소에 따른 주변 소리 섞기(0~1) */
  setAmbience(forest: number, stream: number, bamboo: number) {
    const ctx = this.ctx; if (!ctx || !this.amb.forest) return
    const t = ctx.currentTime, wm = Sound.WORLD_MIX[this.worldN] ?? Sound.WORLD_MIX[1]
    forest *= wm.forest; bamboo *= Math.min(1, wm.forest + 0.2)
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
