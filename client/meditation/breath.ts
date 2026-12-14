/**
 * 숨쉬기 화면의 rAF 루프 (§6-3).
 *  - 방의 숨은 phaseAt(서버 시각) 하나로 정해진다 → 같은 방 사람은 같은 순간에 들이쉬고 내쉰다.
 *  - 내 한 판은 buildTimeline/stateAt 으로 센다 (4-7-8 의 세트·쉼은 각자).
 *  - 컨테이너의 CSS 변수 --breath(0~1) 하나만 매 프레임 바꾸고, 글자는 바뀔 때만 고친다 (성능).
 */
import { buildTimeline, fmtClock, fmtMs, phaseAt, scaleOf, stateAt, SCALE_MIN, type Program, type Timeline } from '../../src/meditation/programs'
import { serverNow } from './clock'
import { msound } from './sound'

export type MyKind = 'before' | 'breath' | 'rest' | 'rejoin' | 'done'
export interface BreathHooks {
  /** 방의 새 숨이 시작되는 순간 (나와 상관없이) — 기다리던 사람이 나타난다 */
  onInhale(): void
  /** 내 상태가 바뀔 때 (출석에 실어 보냄) */
  onState(kind: MyKind): void
  /** 한 판이 끝났을 때 */
  onDone(): void
  /** 단계가 바뀔 때 (진동용) */
  onPhase?(kind: string): void
}

export class Breather {
  readonly tl: Timeline
  private raf = 0
  private running = false
  private lastKind: MyKind | '' = ''
  private lastCycle = -1
  private lastPhaseKey = ''
  private cache: Record<string, string> = {}
  private el: Record<'orb' | 'label' | 'sub' | 'count' | 'meta' | 'bar' | 'remain' | 'wrap', HTMLElement>

  constructor(private root: HTMLElement, private p: Program, readonly startAt: number, private hooks: BreathHooks) {
    this.tl = buildTimeline(p, startAt)
    const q = (id: string) => root.querySelector<HTMLElement>('#' + id)!
    this.el = { orb: q('pm-orb'), label: q('pm-label'), sub: q('pm-sub'), count: q('pm-count'), meta: q('pm-meta'), bar: q('pm-bar'), remain: q('pm-remain'), wrap: q('pm-orbwrap') }
  }

  start() {
    if (this.running) return
    this.running = true
    this.lastCycle = -1
    const loop = () => {
      if (!this.running) return
      this.frame()
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  /** 글자는 바뀐 것만 고친다 */
  private set(k: 'label' | 'sub' | 'count' | 'meta' | 'remain', v: string) {
    if (this.cache[k] === v) return
    this.cache[k] = v
    this.el[k].textContent = v
  }

  /** 테스트·디버그용 현재 화면 값 */
  snapshot() {
    return { label: this.cache.label, sub: this.cache.sub, count: this.cache.count, meta: this.cache.meta, kind: this.lastKind, scale: Number(this.el.orb.dataset.s || 0) }
  }

  private frame() {
    const now = serverNow()
    const p = this.p
    const room = phaseAt(p, now) // 방의 숨 (모두 같음)
    const roomS = scaleOf(p, room.phase.kind, room.into / room.phase.ms)
    this.root.style.setProperty('--breath', String(Math.max(0, Math.min(1, (roomS - SCALE_MIN) / (1 - SCALE_MIN))).toFixed(3)))

    // 새 숨 시작 감지 → 사람 나타남
    const cycleNo = Math.floor((room.cycleStart - this.startAt) / 1) // 숨 시작 시각으로 구분
    if (room.index === 0 && cycleNo !== this.lastCycle) {
      if (this.lastCycle !== -1) this.hooks.onInhale()
      this.lastCycle = cycleNo
    }

    const st = stateAt(p, this.tl, this.startAt, now)
    if (st.kind !== this.lastKind) {
      this.lastKind = st.kind
      this.hooks.onState(st.kind)
      this.cache = {}
      this.root.dataset.my = st.kind
    }
    if (st.kind === 'done') {
      this.stop()
      this.hooks.onDone()
      return
    }

    let s = SCALE_MIN
    const total = this.tl.endAt - this.startAt
    if (st.kind === 'before') {
      this.set('label', p.prep ? p.prep.label : '편하게 앉아요')
      this.set('sub', p.prep ? p.prep.sub : '어깨 힘을 빼고 숨을 편하게')
      this.set('count', String(Math.ceil(st.startIn / 1000)))
      this.set('meta', `${Math.ceil(st.startIn / 1000)}초 뒤 함께 시작해요`)
      this.set('remain', '')
      this.el.bar.style.setProperty('--p', '0')
      // 숨을 시작하기 직전 부드럽게 준비 (들이쉬기 시작과 같은 곡선으로 이어지도록 방의 숨을 따라감)
      s = st.startIn < 1500 ? roomS : SCALE_MIN
    } else if (st.kind === 'breath') {
      const ph = st.pos.phase
      s = roomS
      const into = st.pos.into
      this.set('label', ph.label)
      this.set('sub', ph.sub)
      this.set('count', String(Math.min(Math.floor(into / 1000) + 1, Math.round(ph.ms / 1000))))
      this.set('meta', p.cyclesPerSet ? `${st.set}세트 · ${st.cycleNo}번째 숨` : '')
      this.set('remain', `${fmtMs(st.remainMs)} 남음`)
      this.el.bar.style.setProperty('--p', String(Math.min(1, (now - this.startAt) / total).toFixed(4)))
      const key = `${st.pos.cycleStart}:${st.pos.index}`
      if (key !== this.lastPhaseKey) {
        this.lastPhaseKey = key
        const k = ph.kind
        if (k === 'in') msound.play('in')
        else if (k === 'out' || k === 'hum') msound.play('out')
        this.hooks.onPhase?.(k)
        this.el.wrap.classList.toggle('hum', k === 'hum')
      }
    } else if (st.kind === 'rest') {
      this.set('label', '평소처럼')
      this.set('sub', '편하게 숨쉬며 쉬세요')
      this.set('count', fmtClock(st.restLeft))
      this.set('meta', `${st.set}세트 끝 · 쉬는 중`)
      this.set('remain', `${fmtMs(st.remainMs)} 남음`)
      this.el.bar.style.setProperty('--p', String(Math.min(1, (now - this.startAt) / total).toFixed(4)))
      this.el.wrap.classList.remove('hum')
    } else if (st.kind === 'rejoin') {
      this.set('label', '다시 준비')
      this.set('sub', '곧 함께 숨쉬어요')
      this.set('count', String(Math.ceil(st.waitMs / 1000)))
      this.set('meta', `${st.set + 1}세트 · ${Math.ceil(st.waitMs / 1000)}초 뒤 시작`)
      this.set('remain', `${fmtMs(st.remainMs)} 남음`)
      s = st.waitMs < 1500 ? roomS : SCALE_MIN
    }
    this.el.orb.style.transform = `scale(${s.toFixed(4)})`
    this.el.orb.dataset.s = s.toFixed(3)
  }
}
