/**
 * 포켓명상 카메라 실험 — 신호 계산 (순수 함수, DOM·카메라 없음, 시험 가능)
 *
 * ⚠ 이 모듈의 기준값(문턱값)은 「임시」다. 실제 사람 영상으로 실험해서 정한다.
 *   점수·순위·보상에 쓰지 않는다. 서버로 보내지 않는다. 완료 판정에 쓰지 않는다.
 */
import type { PhaseKind, ProgramId } from './programs'

/* ------------------------------------------------------------ 머리 방향 */
export interface HeadPose { pitch: number; yaw: number; roll: number; tz: number }

/** MediaPipe facialTransformationMatrix (4x4, 열 우선 16개) → 각도(도)와 거리(tz). */
export function headPoseFromMatrix(m: ArrayLike<number>): HeadPose | null {
  if (!m || m.length < 16) return null
  const r = (i: number, j: number) => m[j * 4 + i] // i 행, j 열
  const rad = 180 / Math.PI
  const sy = Math.max(-1, Math.min(1, -r(2, 0)))
  return {
    pitch: Math.atan2(r(2, 1), r(2, 2)) * rad,
    yaw: Math.asin(sy) * rad,
    roll: Math.atan2(r(1, 0), r(0, 0)) * rad,
    tz: m[14],
  }
}

/* ------------------------------------------------------------ 눈 깜빡임 */
export class BlinkDetector {
  private closed = false
  private lastAt = -1e9
  readonly times: number[] = []
  constructor(private readonly closeAt = 0.5, private readonly openAt = 0.3, private readonly minGapMs = 150) {}
  /** 두 눈 감김 값(0~1)의 평균을 넣는다. 새 깜빡임이 끝나는 순간 true. */
  push(t: number, blink: number): boolean {
    if (!this.closed && blink >= this.closeAt) {
      this.closed = true
      return false
    }
    if (this.closed && blink <= this.openAt) {
      this.closed = false
      if (t - this.lastAt >= this.minGapMs) {
        this.lastAt = t
        this.times.push(t)
        return true
      }
    }
    return false
  }
  /** 최근 windowMs 동안 횟수를 분당으로 환산 */
  perMinute(now: number, windowMs = 60_000): number {
    while (this.times.length && now - this.times[0] > 60_000 * 5) this.times.shift()
    const n = this.times.filter((x) => now - x <= windowMs).length
    return (n * 60_000) / windowMs
  }
}

/* ------------------------------------------------------------ 입 모양 */
export type MouthShape = 'open' | 'pursed' | 'closed'
export interface MouthIn { jawOpen: number; mouthPucker: number; mouthFunnel?: number }

export function mouthShape(b: MouthIn): MouthShape {
  if (b.jawOpen >= 0.25) return 'open'
  if (b.mouthPucker >= 0.4 || (b.mouthFunnel ?? 0) >= 0.4) return 'pursed'
  return 'closed'
}

/** 이 단계에서 기대하는 입 모양. 'any' 는 따지지 않는다. */
export function expectedMouth(id: ProgramId, kind: PhaseKind): 'open' | 'closed' | 'any' {
  if (id === 'breathing_478') {
    if (kind === 'out') return 'open' // 「후~」 (오므려도 괜찮게 matchMouth 에서 처리)
    if (kind === 'in' || kind === 'hold') return 'closed'
  }
  if (id === 'bhramari') return 'closed' // 들이쉬기·허밍 모두 입을 다문다
  return 'any' // 박스: 가능하면 코, 입도 허용
}
export function matchMouth(exp: 'open' | 'closed' | 'any', got: MouthShape): boolean {
  if (exp === 'any') return true
  if (exp === 'closed') return got === 'closed'
  return got === 'open' || got === 'pursed' // 「후~」 는 열거나 오므리거나
}

/* ------------------------------------------------------------ 통계 */
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
export function stdev(a: number[]): number {
  if (a.length < 2) return 0
  const m = mean(a)
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)))
}

/** 느린 흐름(이동평균)을 빼서 숨 정도의 움직임만 남긴다. win = 샘플 수 */
export function detrend(a: number[], win: number): number[] {
  const out: number[] = new Array(a.length)
  let sum = 0
  const q: number[] = []
  for (let i = 0; i < a.length; i++) {
    q.push(a[i]); sum += a[i]
    if (q.length > win) sum -= q.shift()!
    out[i] = a[i] - sum / q.length
  }
  return out
}

export function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length)
  if (n < 3) return 0
  const ma = mean(a.slice(0, n)), mb = mean(b.slice(0, n))
  let sab = 0, saa = 0, sbb = 0
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb
    sab += x * y; saa += x * x; sbb += y * y
  }
  const d = Math.sqrt(saa * sbb)
  return d < 1e-12 ? 0 : sab / d
}

export interface LagResult { r: number; lagMs: number }
/**
 * 안내(guide)와 신호(sig)가 얼마나 같이 움직이는지. 신호가 안내보다 lag 만큼 늦을 수 있어 ±maxLag 를 찾아본다.
 * lagMs > 0 : 신호가 안내보다 늦음(사람이 따라가는 보통의 경우). r 은 -1~1.
 * 샘플 간격 dtMs 는 일정하다고 본다.
 */
export function bestLagCorrelation(guide: number[], sig: number[], dtMs: number, maxLagMs = 2000): LagResult {
  const n = Math.min(guide.length, sig.length)
  const maxK = Math.floor(maxLagMs / dtMs)
  let best: LagResult = { r: 0, lagMs: 0 }
  let bestAbs = -1
  for (let k = -maxK; k <= maxK; k++) {
    // sig[i + k] 와 guide[i] 를 비교
    const gs = k >= 0 ? guide.slice(0, n - k) : guide.slice(-k, n)
    const ss = k >= 0 ? sig.slice(k, n) : sig.slice(0, n + k)
    if (gs.length < 10) continue
    const r = pearson(gs, ss)
    if (Math.abs(r) > bestAbs) { bestAbs = Math.abs(r); best = { r, lagMs: k * dtMs } }
  }
  return best
}

/* ------------------------------------------------------------ 움직임·품질 */
/**
 * 머리 위치 (x, y: 얼굴 너비 단위) 목록 → 초당 움직임 양.
 * 숨에 따른 느린 움직임도 포함한 「전체」 움직임이다.
 */
export function motionPerSec(xs: number[], ys: number[], dtMs: number): number {
  const n = Math.min(xs.length, ys.length)
  if (n < 2) return 0
  let sum = 0
  for (let i = 1; i < n; i++) sum += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
  return (sum / ((n - 1) * dtMs)) * 1000
}

export type Quality = 'ok' | 'noface' | 'dark' | 'far' | 'moving' | 'starting'
export interface QualityIn { samples: number; faceRatio: number; luma: number; faceWidth: number; motion: number }
/** 측정이 어려운 이유 (어려우면 「점수가 낮음」이 아니라 「측정이 어려워요」로 보여 준다) */
export function qualityOf(q: QualityIn): Quality {
  if (q.samples < 15) return 'starting'
  if (q.luma < 45) return 'dark'
  if (q.faceRatio < 0.6) return 'noface'
  if (q.faceWidth < 0.16) return 'far'
  if (q.motion > 0.5) return 'moving'
  return 'ok'
}
export const QUALITY_TEXT: Record<Quality, string> = {
  starting: '살펴보고 있어요',
  ok: '얼굴이 잘 보여요',
  noface: '얼굴이 보이지 않아요. 화면 가운데로 와 주세요',
  dark: '조금 어두워요. 밝은 곳에서 해 보세요',
  far: '조금 멀어요. 폰을 가까이 두세요',
  moving: '많이 움직여서 보기 어려워요',
}

/** 임시 기준: 초당 움직임(얼굴 너비 단위) → 고요함 말 */
export type Stillness = 'still' | 'small' | 'moving'
export function stillnessOf(motion: number): Stillness {
  if (motion < 0.06) return 'still'
  if (motion < 0.2) return 'small'
  return 'moving'
}

/** 부드러운 한 줄 (숫자·점수 없이). 측정이 어려우면 그 이유만 말한다. */
export function softLine(quality: Quality, stillness: Stillness, headR: number): string {
  if (quality !== 'ok') return QUALITY_TEXT[quality]
  if (stillness === 'moving') return '몸을 편하게 두고, 숨에만 마음을 두어요'
  if (headR >= 0.5) return '숨과 함께 몸이 천천히 오르내리고 있어요'
  if (stillness === 'still') return '아주 고요하게 앉아 계세요'
  return '편안하게 이어가고 있어요'
}

/* ------------------------------------------------------------ 간단한 표본 창 */
export class Series {
  readonly v: number[] = []
  constructor(readonly max: number) {}
  push(x: number) { this.v.push(x); if (this.v.length > this.max) this.v.shift() }
  last(n: number) { return this.v.slice(-n) }
  get length() { return this.v.length }
}
