// Web Audio 기반 소리. 아이폰은 첫 터치 안에서 AudioContext 를 만들어야 소리가 나므로
// 「여행 시작」 버튼에서 unlock() 을 부른다.
import type { SoundName } from './assets'
import meta from './audio.json'

export type Channel = 'music' | 'nature' | 'sfx'
const DEFAULT_VOL: Record<Channel, number> = { music: 0.55, nature: 0.8, sfx: 0.85 }
const KEY = 'gow.vol'

export class Sound {
  ctx: AudioContext | null = null
  private bufs = {} as Record<SoundName, AudioBuffer>
  private gains = {} as Record<Channel, GainNode>
  private master: GainNode | null = null
  vol: Record<Channel, number>
  muted = false
  private stepIdx = 0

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
    // 무음 1샘플 재생(iOS 잠금 해제)
    const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0)
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(ctx.destination)
    for (const c of ['music', 'nature', 'sfx'] as Channel[]) {
      const g = ctx.createGain(); g.gain.value = this.vol[c]; g.connect(this.master); this.gains[c] = g
    }
    await Promise.all((Object.keys(this.raw) as SoundName[]).map(async n => {
      // decodeAudioData 는 버퍼를 소모하므로 복사본을 넘긴다
      this.bufs[n] = await ctx.decodeAudioData(this.raw[n].slice(0))
    }))
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) this.ctx.suspend().catch(() => {})
      else this.ctx.resume().catch(() => {})
    })
  }

  private play(name: SoundName, ch: Channel, opts: { loop?: boolean; offset?: number; dur?: number; rate?: number; gain?: number; fadeIn?: number } = {}) {
    const ctx = this.ctx; const buf = this.bufs[name]
    if (!ctx || !buf) return null
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!opts.loop
    if (opts.rate) src.playbackRate.value = opts.rate
    const g = ctx.createGain(); const target = opts.gain ?? 1
    if (opts.fadeIn) { g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(target, ctx.currentTime + opts.fadeIn) }
    else g.gain.value = target
    src.connect(g); g.connect(this.gains[ch])
    if (opts.dur != null) src.start(0, opts.offset ?? 0, opts.dur); else src.start(0, opts.offset ?? 0)
    return src
  }

  startLoops() {
    this.play('bgm_forest', 'music', { loop: true, fadeIn: 4 })
    this.play('amb_forest', 'nature', { loop: true, fadeIn: 2 })
  }
  chime() { this.play('sfx_chime', 'sfx', { gain: 0.9 }) }
  lotus() { this.play('sfx_lotus', 'sfx', { gain: 0.8 }) }
  step() {
    const m = meta.steps
    this.stepIdx = (this.stepIdx + 1 + Math.floor(Math.random() * (m.count - 1))) % m.count
    this.play('sfx_steps', 'sfx', { offset: this.stepIdx * m.slot, dur: m.len, rate: 0.94 + Math.random() * 0.12, gain: 0.55 })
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
