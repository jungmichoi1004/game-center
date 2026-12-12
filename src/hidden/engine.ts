/**
 * BRAIN TOUCH : 숨은그림 — shared rules (browser gameplay + server re-scoring).
 *
 * 장면 50개 → 100단계. 단계 2n−1 = 틀린그림(두 그림에서 다른 곳 5개),
 * 단계 2n = 숨은그림(한 그림에서 물건 8개). 모든 판에 까꿍이 1마리(보너스).
 * The game is a pure function of (scene data, mode, events), so the server
 * replays the tap list and computes the score itself.
 *   event = [t, type, x, y]   t: ms since start (pauses excluded)
 *                              type: 0 tap · 1 hint   x,y: 0..1 on the picture
 */
export const HIDDEN_ENGINE_VERSION = 'h1.0.0'
export const SCENE_COUNT = 50
export const STAGE_COUNT = SCENE_COUNT * 2
export const HEARTS = 5
export const HINTS = 3
export const PTS = { hit: 100, kk: 150, wrong: -20, hint: -50 }
/** 별 3개 기준 시간 (초) */
export const PAR_SEC = { diff: 90, find: 120 } as const
export const IMG_W = 1168
export const IMG_H = 880
/** 누름 여유: 상자보다 이만큼(그림 px) 넓게 맞음으로 인정 · 아주 작은 곳은 최소 반지름 */
export const HIT_PAD = 30
export const HIT_MIN_R = 44
export const KK_R = 34
export const MAX_EVENTS = 400
export const MIN_HIT_GAP_MS = 200

export type Mode = 'diff' | 'find'
export interface Target { id: string; name: string; cx: number; cy: number; rx: number; ry: number; thumb?: string; kind?: string }
export interface SceneData {
  id: string
  no: number
  chapter: number
  chapterName: string
  title: string
  rev: number
  a: string
  b: string
  thumb?: string
  diffs: Target[]
  items: Target[]
  kk: { x: number; y: number }
  brand?: boolean
}
export interface ScenesFile { version: number; imageW: number; imageH: number; base: string; scenes: SceneData[] }

export const CHAPTERS = [
  { n: 1, name: '우리 집', color: '#FF8A65' },
  { n: 2, name: '우리 동네', color: '#4DB6AC' },
  { n: 3, name: '장보기와 외식', color: '#FFB74D' },
  { n: 4, name: '계절과 명절', color: '#E57373' },
  { n: 5, name: '나들이와 건강', color: '#81C784' },
  { n: 6, name: '국내 여행', color: '#64B5F6' },
]

export const sceneNoOf = (stage: number) => Math.ceil(stage / 2)
export const modeOf = (stage: number): Mode => (stage % 2 === 1 ? 'diff' : 'find')
export const MODE_KO: Record<Mode, string> = { diff: '틀린그림', find: '숨은그림' }
export const targetsOf = (s: SceneData, mode: Mode): Target[] => (mode === 'diff' ? s.diffs : s.items)
export const needOf = (mode: Mode) => (mode === 'diff' ? 5 : 8)

/** distance factor (<= 1 means inside) of a tap from a target, in picture pixels */
export function hitFactor(t: Target, x: number, y: number): number {
  const rx = Math.max(t.rx * IMG_W, HIT_MIN_R) + HIT_PAD
  const ry = Math.max(t.ry * IMG_H, HIT_MIN_R) + HIT_PAD
  const dx = (x - t.cx) * IMG_W
  const dy = (y - t.cy) * IMG_H
  return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
}
export function kkHit(s: SceneData, x: number, y: number): boolean {
  const dx = (x - s.kk.x) * IMG_W
  const dy = (y - s.kk.y) * IMG_H
  const r = KK_R + 22
  return dx * dx + dy * dy <= r * r
}

export type StepResult =
  | { kind: 'hit'; idx: number }
  | { kind: 'dup'; idx: number }
  | { kind: 'kk' }
  | { kind: 'miss' }
  | { kind: 'hint'; idx: number }

export interface HiddenMetrics { found: number; need: number; kk: boolean; wrong: number; hints: number; sec: number; cleared: boolean; timeBonus: number }

export class HiddenRun {
  readonly targets: Target[]
  readonly need: number
  found: boolean[]
  foundCount = 0
  kk = false
  hearts = HEARTS
  hintsLeft = HINTS
  wrong = 0
  hints = 0
  finished = false
  cleared = false
  lastT = 0
  endT = 0
  events: number[][] = []
  private lastHitT = -1e9
  quickHits = 0

  constructor(readonly scene: SceneData, readonly mode: Mode) {
    this.targets = targetsOf(scene, mode)
    this.need = Math.min(needOf(mode), this.targets.length)
    this.found = this.targets.map(() => false)
  }

  /** next target a hint points at (first one not found yet) */
  hintTarget(): number {
    return this.found.findIndex((f) => !f)
  }

  /** apply one event; null = invalid (replay rejected) */
  apply(ev: unknown): StepResult | null {
    if (this.finished || !Array.isArray(ev) || ev.length < 2) return null
    const [t, type] = ev as number[]
    if (!Number.isFinite(t) || t < this.lastT || t > 3 * 3600_000 || !Number.isInteger(type)) return null
    let r: StepResult
    if (type === 1) {
      if (this.hintsLeft <= 0) return null
      const idx = this.hintTarget()
      if (idx < 0) return null
      this.hintsLeft--
      this.hints++
      r = { kind: 'hint', idx }
    } else if (type === 0) {
      const x = (ev as number[])[2]
      const y = (ev as number[])[3]
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null
      let best = -1
      let bestF = 1
      for (let i = 0; i < this.targets.length; i++) {
        const f = hitFactor(this.targets[i], x, y)
        if (f <= 1 && (best < 0 || (!this.found[i] && this.found[best]) || (this.found[i] === this.found[best] && f < bestF))) {
          best = i
          bestF = f
        }
      }
      if (best >= 0 && !this.found[best]) {
        this.found[best] = true
        this.foundCount++
        if (t - this.lastHitT < MIN_HIT_GAP_MS) this.quickHits++
        this.lastHitT = t
        r = { kind: 'hit', idx: best }
      } else if (!this.kk && kkHit(this.scene, x, y)) {
        this.kk = true
        r = { kind: 'kk' }
      } else if (best >= 0) {
        r = { kind: 'dup', idx: best }
      } else if (this.kk && kkHit(this.scene, x, y)) {
        r = { kind: 'dup', idx: -1 }
      } else {
        this.wrong++
        this.hearts--
        r = { kind: 'miss' }
      }
    } else return null
    this.lastT = t
    this.events.push((ev as number[]).slice(0, type === 0 ? 4 : 2).map((v, i) => (i < 2 ? Math.round(v) : Math.round(v * 10000) / 10000)))
    if (this.foundCount >= this.need) {
      this.finished = true
      this.cleared = true
      this.endT = t
    } else if (this.hearts <= 0) {
      this.finished = true
      this.endT = t
    }
    return r
  }

  get sec(): number {
    return Math.round((this.finished ? this.endT : this.lastT) / 1000)
  }
  get timeBonus(): number {
    if (!this.cleared) return 0
    return Math.max(0, Math.round((2 * PAR_SEC[this.mode] - this.endT / 1000) * 2))
  }
  get score(): number {
    const s = this.foundCount * PTS.hit + (this.kk ? PTS.kk : 0) + this.wrong * PTS.wrong + this.hints * PTS.hint + this.timeBonus
    return Math.max(0, s)
  }
  get stars(): number {
    if (!this.cleared) return 0
    if (this.hints === 0 && this.wrong <= 1 && this.endT / 1000 <= PAR_SEC[this.mode]) return 3
    if (this.hints <= 1 && this.wrong <= 3) return 2
    return 1
  }
  metrics(): HiddenMetrics {
    return { found: this.foundCount, need: this.need, kk: this.kk, wrong: this.wrong, hints: this.hints, sec: this.sec, cleared: this.cleared, timeBonus: this.timeBonus }
  }
}

export function replayHidden(scene: SceneData, mode: Mode, events: unknown): { valid: boolean; error?: string; run?: HiddenRun } {
  if (!Array.isArray(events) || events.length === 0) return { valid: false, error: 'no_events' }
  if (events.length > MAX_EVENTS) return { valid: false, error: 'too_many_events' }
  const run = new HiddenRun(scene, mode)
  for (const ev of events) if (!run.apply(ev)) return { valid: false, error: 'invalid_event' }
  if (!run.finished) return { valid: false, error: 'not_finished' }
  return { valid: true, run }
}

export interface ProgressLike { cleared_at: number | null }
export function isStageUnlocked(map: Map<number, ProgressLike>, n: number): boolean {
  if (n < 1 || n > STAGE_COUNT) return false
  if (n === 1 || map.has(n)) return true
  return !!map.get(n - 1)?.cleared_at
}

export function xpForHidden(score: number, stars: number, firstClear: boolean): number {
  return Math.round(score / 100) + stars * 5 + (firstClear ? 20 : 0)
}
