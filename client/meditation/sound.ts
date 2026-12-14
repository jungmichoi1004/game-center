/**
 * 포켓명상 소리: 종소리 4종 (Web Audio). 소리를 꺼도 글과 동그라미만으로 따라 할 수 있다.
 *  들이쉬기 시작 = 맑은 작은 종 / 내쉬기·허밍 시작 = 낮은 종 / 누군가 들어옴 = 아주 작은 풍경 / 마침 = 목탁
 * 다른 사람의 소리는 절대 들리지 않는다 (마이크 사용 없음).
 */
export type SoundName = 'in' | 'out' | 'join' | 'done'
const FILES: Record<SoundName, string> = { in: 'bell_in', out: 'bell_out', join: 'join', done: 'done' }
const KEY = 'pm:sound'

class MedSound {
  private ctx: AudioContext | null = null
  private bufs = new Map<SoundName, AudioBuffer>()
  private loading = false
  enabled = (() => {
    try { return localStorage.getItem(KEY) !== '0' } catch { return true }
  })()

  /** 소리가 막혀 있는지 (iOS 는 화면을 한 번 만져야 켜짐) */
  get locked() { return !this.ctx || this.ctx.state !== 'running' }

  setEnabled(v: boolean) {
    this.enabled = v
    try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* ignore */ }
  }

  /** 사용자가 누른 순간에 부른다 (iOS 오디오 잠금 해제) */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as any).webkitAudioContext
        if (!AC) return
        this.ctx = new AC()
      }
      if (this.ctx.state !== 'running') void this.ctx.resume()
      void this.load()
    } catch { /* 소리 없이도 동작 */ }
  }

  private async load() {
    if (this.loading || !this.ctx) return
    this.loading = true
    const ctx = this.ctx
    await Promise.all(
      (Object.keys(FILES) as SoundName[]).map(async (n) => {
        try {
          const res = await fetch(`/static/meditation/${FILES[n]}.mp3`)
          const buf = await ctx.decodeAudioData(await res.arrayBuffer())
          this.bufs.set(n, buf)
        } catch { /* 한 개 실패해도 나머지는 재생 */ }
      })
    )
  }

  play(n: SoundName, vol = 1) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return
    const b = this.bufs.get(n)
    if (!b) return
    try {
      const src = this.ctx.createBufferSource()
      const g = this.ctx.createGain()
      g.gain.value = vol
      src.buffer = b
      src.connect(g).connect(this.ctx.destination)
      src.start()
    } catch { /* ignore */ }
  }

  /* 나가기 창·공통 셸이 쓰는 인터페이스 — 포켓명상은 버튼 누름 소리를 내지 않는다 (조용한 화면) */
  tap() {}
  start() {}
  back() {}
}
export const msound = new MedSound()
