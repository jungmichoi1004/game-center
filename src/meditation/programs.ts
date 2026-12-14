/**
 * 포켓명상(함께 숨쉬기) — 호흡 프로그램 정의 (클라이언트·서버 공용, DOM 없음).
 *
 * ⚠ 【논문】 값(초·횟수·세트·총 시간·코/입)은 대표님 허락 없이 바꾸지 않는다.
 *   바꾸면 tests/meditation.test.ts 「논문 값 불변 시험」이 실패한다.
 *   【구현값】 표시가 있는 것만 논문에 초가 없어 개발에서 정한 값이다.
 */
export type PhaseKind = 'in' | 'in2' | 'hold' | 'out' | 'hum' | 'hold2' | 'rest'
export interface Phase { kind: PhaseKind; ms: number; label: string; sub: string }
export type ProgramId = 'box' | 'breathing_478' | 'bhramari' | 'sigh'
export interface Program {
  id: ProgramId
  name: string
  short: string
  cycle: Phase[] // 한 숨
  cyclesPerSet: number // 세트 안 숨 수 (0 = 세트 없음, 총 시간으로 끝)
  sets: number
  restBetweenSetsMs: number // 세트 사이 평소 호흡
  totalMs: number // 한 판 길이 (서버 완료 판정 기준)
  prep?: { label: string; sub: string } // 시작 전 준비 동작
  source: string // 논문 표기 (화면 「근거 보기」)
}

export const PROGRAMS: Program[] = [
  {
    id: 'box',
    name: '박스 호흡',
    short: '4초씩 네모 모양으로',
    cycle: [
      { kind: 'in', ms: 4000, label: '들이쉬기', sub: '코로 천천히' },
      { kind: 'hold', ms: 4000, label: '멈추기', sub: '그대로 잠깐' },
      { kind: 'out', ms: 4000, label: '내쉬기', sub: '코로 천천히' },
      { kind: 'hold2', ms: 4000, label: '멈추기', sub: '숨을 비운 채 잠깐' },
    ],
    cyclesPerSet: 0,
    sets: 1,
    restBetweenSetsMs: 0,
    totalMs: 5 * 60_000,
    source: 'Balban 외, Cell Reports Medicine, 2023',
  },
  {
    id: 'breathing_478',
    name: '4-7-8 호흡',
    short: '4초 들이쉬고 7초 멈추고 8초 내쉬기',
    cycle: [
      { kind: 'in', ms: 4000, label: '들이쉬기', sub: '입 다물고 코로 조용히' },
      { kind: 'hold', ms: 7000, label: '멈추기', sub: '그대로 7초' },
      { kind: 'out', ms: 8000, label: '내쉬기', sub: '입으로 「후~」 길게' },
    ],
    cyclesPerSet: 6,
    sets: 3,
    restBetweenSetsMs: 60_000,
    totalMs: 19_000 * 18 + 60_000 * 2, // 462,000
    prep: { label: '먼저 내쉬기', sub: '입으로 「후~」 끝까지 내쉬세요' },
    source: 'Vierra 외, Physiological Reports, 2022',
  },
  {
    id: 'bhramari',
    name: '벌 호흡',
    short: '1분에 6번, 「흠~」 허밍',
    cycle: [
      { kind: 'in', ms: 4000, label: '들이쉬기', sub: '양쪽 코로' },
      { kind: 'hum', ms: 6000, label: '흠~', sub: '입 다물고 벌 소리 내며 내쉬기' }, // 4:6 나누기 = 구현값
    ],
    cyclesPerSet: 0,
    sets: 1,
    restBetweenSetsMs: 0,
    totalMs: 5 * 60_000,
    source: 'Nivethitha 외, International Journal of Yoga, 2017',
  },
  {
    id: 'sigh',
    name: '한숨 호흡',
    short: '두 번 들이쉬고 길게 내쉬기',
    cycle: [
      { kind: 'in', ms: 2000, label: '들이쉬기', sub: '코로' }, // 구현값
      { kind: 'in2', ms: 1000, label: '한 번 더', sub: '코로 짧게 끝까지' }, // 구현값
      { kind: 'out', ms: 6000, label: '길게 내쉬기', sub: '입으로 천천히 끝까지' }, // 구현값
    ],
    cyclesPerSet: 0,
    sets: 1,
    restBetweenSetsMs: 0,
    totalMs: 5 * 60_000,
    source: 'Balban 외, Cell Reports Medicine, 2023',
  },
]

/** 고르기 화면 순서: 박스 → 한숨 → 벌 → 4-7-8 (처음 하는 분은 박스부터) */
export const PROGRAM_ORDER: ProgramId[] = ['box', 'sigh', 'bhramari', 'breathing_478']
export const programById = (id: unknown): Program | undefined => PROGRAMS.find((p) => p.id === id)
export const cycleMs = (p: Program) => p.cycle.reduce((a, x) => a + x.ms, 0)

/** 모든 기기가 같이 쓰는 기준 시각 — 2026-12-15 00:00 KST (고정, 바꾸지 말 것) */
export const EPOCH = Date.UTC(2026, 11, 14, 15, 0, 0)

export interface PhasePos {
  index: number
  phase: Phase
  /** 이 단계에 들어온 지 (ms) */
  into: number
  /** 이 단계가 끝나기까지 (ms) */
  left: number
  /** 이 숨이 시작된 서버 시각 */
  cycleStart: number
}

/** 지금 방의 숨이 어느 단계인지 — 모든 기기가 같은 공식 */
export function phaseAt(p: Program, serverNow: number): PhasePos {
  const c = cycleMs(p)
  const t = (((serverNow - EPOCH) % c) + c) % c
  let acc = 0
  for (let i = 0; i < p.cycle.length; i++) {
    const ph = p.cycle[i]
    if (t < acc + ph.ms) return { index: i, phase: ph, into: t - acc, left: acc + ph.ms - t, cycleStart: serverNow - t }
    acc += ph.ms
  }
  // 도달 불가 (t < c)
  const last = p.cycle.length - 1
  return { index: last, phase: p.cycle[last], into: p.cycle[last].ms, left: 0, cycleStart: serverNow - t }
}

/** 지금부터 minLeadMs 이상 남은 가장 가까운 「들이쉬기 시작」 시각 (준비가 너무 짧지 않게) */
export function nextCycleStart(p: Program, now: number, minLeadMs = 3000): number {
  const c = cycleMs(p)
  const t = (((now - EPOCH) % c) + c) % c
  let start = now - t + (t === 0 ? 0 : c) // now 이상의 첫 숨 시작
  while (start - now < minLeadMs) start += c
  return start
}

/* ------------------------------------------------------------------ 내 한 판 */
export interface Segment {
  kind: 'breath' | 'rest' | 'rejoin'
  start: number
  end: number
  /** 1부터 */
  set: number
}
export interface Timeline { segments: Segment[]; endAt: number }

/**
 * 내가 startAt(숨 처음)에 들어왔을 때의 한 판 일정.
 * 세트가 없는 프로그램은 startAt ~ startAt+totalMs 한 덩어리.
 * 4-7-8: 숨 6번 → 1분 쉬기 → (다음 숨 처음까지 「다시 준비」) → … ×3세트.
 *   숨 수(6×3)와 쉼(1분×2)은 그대로이고, 쉼 뒤 방의 숨에 다시 맞추느라 최대 한 숨(19초)씩 길어진다.
 */
export function buildTimeline(p: Program, startAt: number): Timeline {
  const c = cycleMs(p)
  const segs: Segment[] = []
  if (!p.cyclesPerSet) {
    segs.push({ kind: 'breath', start: startAt, end: startAt + p.totalMs, set: 1 })
    return { segments: segs, endAt: startAt + p.totalMs }
  }
  let t = startAt
  for (let s = 1; s <= p.sets; s++) {
    const be = t + p.cyclesPerSet * c
    segs.push({ kind: 'breath', start: t, end: be, set: s })
    t = be
    if (s < p.sets) {
      segs.push({ kind: 'rest', start: t, end: t + p.restBetweenSetsMs, set: s })
      t += p.restBetweenSetsMs
      const next = nextCycleStart(p, t, 0)
      if (next > t) segs.push({ kind: 'rejoin', start: t, end: next, set: s + 1 })
      t = next
    }
  }
  return { segments: segs, endAt: t }
}

export type MyState =
  | { kind: 'before'; startIn: number }
  | { kind: 'breath'; set: number; sets: number; cycleNo: number; cyclesInSet: number; remainMs: number; pos: PhasePos }
  | { kind: 'rest'; set: number; sets: number; restLeft: number; remainMs: number }
  | { kind: 'rejoin'; set: number; sets: number; waitMs: number; remainMs: number }
  | { kind: 'done' }

export function stateAt(p: Program, tl: Timeline, startAt: number, now: number): MyState {
  if (now < startAt) return { kind: 'before', startIn: startAt - now }
  if (now >= tl.endAt) return { kind: 'done' }
  const c = cycleMs(p)
  const remainMs = tl.endAt - now
  for (const sg of tl.segments) {
    if (now >= sg.start && now < sg.end) {
      if (sg.kind === 'breath') {
        const cycleNo = Math.floor((now - sg.start) / c) + 1
        return { kind: 'breath', set: sg.set, sets: p.sets, cycleNo, cyclesInSet: p.cyclesPerSet || Math.ceil(p.totalMs / c), remainMs, pos: phaseAt(p, now) }
      }
      if (sg.kind === 'rest') return { kind: 'rest', set: sg.set, sets: p.sets, restLeft: sg.end - now, remainMs }
      return { kind: 'rejoin', set: sg.set, sets: p.sets, waitMs: sg.end - now, remainMs }
    }
  }
  return { kind: 'done' }
}

/* ---------------------------------------------------------------- 동그라미 크기 */
export const SCALE_MIN = 0.55
export const SCALE_MAX = 1.0
export const SCALE_SIGH_FIRST = 0.85
const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)))

/** 한 단계 안에서의 동그라미 크기 (0.55~1.0). 들이쉬면 커지고, 멈추면 그대로, 내쉬면 작아진다. */
export function scaleOf(p: Program, kind: PhaseKind, frac: number): number {
  const twoStep = p.cycle.some((x) => x.kind === 'in2')
  switch (kind) {
    case 'in':
      return SCALE_MIN + ((twoStep ? SCALE_SIGH_FIRST : SCALE_MAX) - SCALE_MIN) * ease(frac)
    case 'in2':
      return SCALE_SIGH_FIRST + (SCALE_MAX - SCALE_SIGH_FIRST) * ease(frac)
    case 'hold':
      return SCALE_MAX
    case 'out':
    case 'hum':
      return SCALE_MAX + (SCALE_MIN - SCALE_MAX) * ease(frac)
    case 'hold2':
    case 'rest':
    default:
      return SCALE_MIN
  }
}

export const fmtMs = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return m ? `${m}분 ${s % 60 ? (s % 60) + '초' : ''}`.trim() : `${s}초`
}
export const fmtClock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
/** 고르기 카드에 쓰는 「5분」 / 「7분 42초」 */
export const durationLabel = (p: Program): string => fmtMs(p.totalMs)
