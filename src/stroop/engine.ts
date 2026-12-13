/**
 * BRAIN TOUCH : STROOP — shared deterministic engine.
 *
 * Used by the browser (live play) AND the Worker (score verification), so the
 * server can regenerate every trial from the session seed and re-score the
 * submitted responses bit-for-bit. Never put DOM / Date / Math.random here.
 */
import { Rng, seedToState } from '../engine/rng'
import { TARGETS } from './targets'

export const STROOP_ENGINE_VERSION = 's1.0.0'

/* ------------------------------------------------------------------ colors */
export interface ColorDef {
  id: string
  ko: string
  /** ink colour used for the word on the dark card */
  ink: string
  /** 3D button gradient top / bottom / depth */
  c: string
  c2: string
  cd: string
  shape: 'circle' | 'square' | 'tri' | 'dia' | 'star' | 'plus'
}

export const COLORS: ColorDef[] = [
  { id: 'red', ko: '빨강', ink: '#FF5468', c: '#FF7482', c2: '#F04356', cd: '#C42B3C', shape: 'circle' },
  { id: 'blue', ko: '파랑', ink: '#4D94FF', c: '#64A8FF', c2: '#3A7FF0', cd: '#2459C9', shape: 'square' },
  { id: 'yellow', ko: '노랑', ink: '#FFCB3D', c: '#FFD452', c2: '#F2AE10', cd: '#C98A00', shape: 'tri' },
  { id: 'green', ko: '초록', ink: '#34D884', c: '#4BE596', c2: '#1FBF62', cd: '#14954F', shape: 'dia' },
  { id: 'purple', ko: '보라', ink: '#B07CFF', c: '#BB8EFF', c2: '#9258F0', cd: '#6D3BCB', shape: 'star' },
  { id: 'orange', ko: '주황', ink: '#FF9248', c: '#FFA066', c2: '#F57A2E', cd: '#C95A14', shape: 'plus' },
]

/* ------------------------------------------------------------------ stages */
export type RuleKind = 'basic' | 'trap' | 'switch' | 'nogo' | 'memory'

export interface ChapterDef {
  n: number
  name: string
  sub: string
  rule: RuleKind
  color: [string, string]
}

export const CHAPTERS: ChapterDef[] = [
  { n: 1, name: '기초', sub: '글자 색 고르기', rule: 'basic', color: ['#4BE596', '#16A35A'] },
  { n: 2, name: '6가지 색', sub: '색이 늘고 버튼이 섞여요', rule: 'trap', color: ['#5AA2FF', '#2A63D6'] },
  { n: 3, name: '뒤집기', sub: '색 ↔ 뜻 규칙 바꾸기', rule: 'switch', color: ['#FF6B7A', '#D93348'] },
  { n: 4, name: '참기', sub: '멈춤 카드는 누르지 않기', rule: 'nogo', color: ['#B98BFF', '#7A45E0'] },
  { n: 5, name: '기억', sub: '방금 본 색 기억하기', rule: 'memory', color: ['#FFA066', '#E2641C'] },
]

export interface StageDef {
  n: number
  chapter: number
  boss: boolean
  title: string
  /** number of colours in play (4 or 6) */
  colors: 4 | 6
  trials: number
  /** response window for a normal card (ms) */
  limitMs: number
  /** probability that word and ink agree */
  congruent: number
  /** (사용 안 함, 2026-12-13) 버튼 이름을 다른 색 글씨로 쓰던 함정 — 어르신이 정답을 오류로 보는 문제로 모든 단계에서 끔 */
  trap: boolean
  /** button positions reshuffled every card */
  shuffle: boolean
  /** probability the rule flips (color ↔ meaning) on a card; 0 = always colour */
  switchP: number
  /** probability of a STOP card (must not press) */
  nogoP: number
  /** probability of a "what was the previous ink?" question */
  memoryP: number
}

const S = (n: number, chapter: number, boss: boolean, title: string, o: Partial<StageDef>): StageDef => ({
  n, chapter, boss, title,
  colors: 6, trials: 20, limitMs: 3200, congruent: 0.2, trap: false, shuffle: false, switchP: 0, nogoP: 0, memoryP: 0,
  ...o,
})

export const STAGES: StageDef[] = [
  S(1, 1, false, '글자 색 고르기', { colors: 4, limitMs: 3500, congruent: 0.5 }),
  S(2, 1, false, '색이 더 자주 달라요', { colors: 4, limitMs: 3200, congruent: 0.3 }),
  S(3, 1, true, '기초 보스', { colors: 4, limitMs: 3000, congruent: 0.15, trials: 24 }),
  S(4, 2, false, '6가지 색', { limitMs: 3600, congruent: 0.25 }),
  S(5, 2, false, '버튼이 섞여요', { limitMs: 3400, congruent: 0.2, shuffle: true }),
  S(6, 2, true, '6색 보스', { limitMs: 3200, congruent: 0.1, shuffle: true, trials: 24 }),
  S(7, 3, false, '색 ↔ 뜻 바꾸기', { limitMs: 3600, switchP: 0.3 }),
  S(8, 3, false, '바꾸기 + 버튼 섞기', { limitMs: 3400, switchP: 0.4, shuffle: true }),
  S(9, 3, true, '뒤집기 보스', { limitMs: 3400, switchP: 0.45, shuffle: true, trials: 24 }),
  S(10, 4, false, '멈춤 카드', { limitMs: 3200, nogoP: 0.2, shuffle: true }),
  S(11, 4, false, '멈춤 + 바꾸기', { limitMs: 3400, nogoP: 0.2, switchP: 0.35, shuffle: true }),
  S(12, 4, true, '참기 보스', { limitMs: 3400, nogoP: 0.22, switchP: 0.4, shuffle: true, trials: 24 }),
  S(13, 5, false, '방금 본 색 기억', { limitMs: 3400, memoryP: 0.18, shuffle: true }),
  S(14, 5, false, '기억 + 바꾸기 + 멈춤', { limitMs: 3400, memoryP: 0.16, switchP: 0.35, nogoP: 0.15, shuffle: true }),
  S(15, 5, true, '최종 보스', { limitMs: 3400, memoryP: 0.16, switchP: 0.4, nogoP: 0.15, shuffle: true, trials: 24 }),
]

export const STAGE_COUNT = STAGES.length
export const NOGO_WINDOW_MS = 1600
export const MEMORY_EXTRA_MS = 1000
export const HEARTS = 3
export const HEART_BONUS = 200
export const OVER_PENALTY = 100
export const FEVER_COMBO = 10
/** responses faster than this are anticipations, not reactions */
export const MIN_HUMAN_RT = 180

export function stageDef(n: number): StageDef {
  return STAGES[Math.min(Math.max(1, n | 0), STAGE_COUNT) - 1]
}

export function chapterOf(n: number): ChapterDef {
  return CHAPTERS[stageDef(n).chapter - 1]
}

/** the stage that introduces a chapter's rule (shows the NEW RULE tutorial) */
export function isRuleIntro(n: number): boolean {
  return n === 1 || stageDef(n).chapter !== stageDef(n - 1).chapter
}

export interface Targets {
  pass: number
  s2: number
  s3: number
}

export function targetsFor(n: number): Targets {
  return TARGETS[stageDef(n).n - 1]
}

export function starsFor(n: number, score: number): 0 | 1 | 2 | 3 {
  const t = targetsFor(n)
  return score >= t.s3 ? 3 : score >= t.s2 ? 2 : score >= t.pass ? 1 : 0
}

/* ------------------------------------------------------------------ trials */
export type Rule = 'color' | 'meaning' | 'memory'

export interface Trial {
  kind: 'stroop' | 'memory'
  /** colour index of the written word (stroop only, -1 for memory) */
  word: number
  /** colour index of the ink (stroop only, -1 for memory) */
  ink: number
  rule: Rule
  nogo: boolean
  /** colour indices in button order */
  buttons: number[]
  /** ink used to write each button's label (trap stages), else null */
  btnInk: number[] | null
  /** correct colour index, -1 = do not press */
  answer: number
  limitMs: number
  /** rule changed compared with the previous stroop card */
  switched: boolean
}

function shuffled(rng: Rng, a: number[]): number[] {
  const r = a.slice()
  for (let i = r.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

/** random permutation with no fixed point relative to `base` */
function derange(rng: Rng, base: number[]): number[] {
  for (let tries = 0; tries < 50; tries++) {
    const p = shuffled(rng, base)
    if (p.every((v, i) => v !== base[i])) return p
  }
  return base.map((_, i) => base[(i + 1) % base.length]) // rotation fallback
}

/** 예전 함정 단계 (카드 순서를 바꾸지 않으려고 난수 소비만 유지) */
const TRAP_RNG_STAGES = new Set([4, 5, 6, 9, 12, 15])

export function generateTrials(seed: number, stage: number): Trial[] {
  const d = stageDef(stage)
  const rng = new Rng(seedToState((seed ^ Math.imul(d.n, 0x9e3779b1)) >>> 0))
  const palette = Array.from({ length: d.colors }, (_, i) => i)
  const out: Trial[] = []
  let rule: 'color' | 'meaning' = 'color'
  let prevStroop: Trial | null = null
  for (let i = 0; i < d.trials; i++) {
    const prev = out[i - 1] || null
    const buttons = d.shuffle ? shuffled(rng, palette) : palette.slice()
    // 함정 버튼은 2026-12-13 모든 단계에서 끔 → btnInk 는 항상 null.
    // 예전에 함정 단계였던 곳은 같은 카드가 나오도록 난수를 그대로 한 번 소비한다 (진행 중 세션·기록 검증이 그대로 맞음)
    if (TRAP_RNG_STAGES.has(d.n)) derange(rng, buttons)
    const btnInk: number[] | null = d.trap ? derange(rng, buttons) : null
    // memory question about the previous card's ink
    if (d.memoryP > 0 && prev && prev.kind === 'stroop' && !prev.nogo && i >= 2 && rng.next() < d.memoryP) {
      out.push({ kind: 'memory', word: -1, ink: -1, rule: 'memory', nogo: false, buttons, btnInk, answer: prev.ink, limitMs: d.limitMs + MEMORY_EXTRA_MS, switched: false })
      continue
    }
    let switched = false
    if (d.switchP > 0 && prevStroop && rng.next() < d.switchP) {
      rule = rule === 'color' ? 'meaning' : 'color'
      switched = true
    }
    const nogo = d.nogoP > 0 && i >= 2 && !!prev && !prev.nogo && rng.next() < d.nogoP
    let word = 0
    let ink = 0
    for (let tries = 0; tries < 12; tries++) {
      word = rng.int(d.colors)
      ink = rng.next() < d.congruent ? word : (word + 1 + rng.int(d.colors - 1)) % d.colors
      const rep = prevStroop && (prevStroop.word === word || prevStroop.ink === ink)
      if (!rep) break
    }
    const t: Trial = {
      kind: 'stroop', word, ink, rule, nogo, buttons, btnInk,
      answer: nogo ? -1 : rule === 'color' ? ink : word,
      limitMs: nogo ? Math.min(NOGO_WINDOW_MS, d.limitMs) : d.limitMs,
      switched,
    }
    out.push(t)
    prevStroop = t
  }
  return out
}

/* ------------------------------------------------------------------ scoring */
export type Response = [answer: number, rtMs: number]

export interface TrialEvent {
  index: number
  correct: boolean
  /** 'ok' | 'held' (nogo withheld) | 'wrong' | 'timeout' | 'pressed' (nogo pressed) */
  outcome: 'ok' | 'held' | 'wrong' | 'timeout' | 'pressed'
  points: number
  speedBonus: number
  combo: number
  fever: boolean
  heartLost: boolean
  penalty: number
  rt: number
}

/**
 * Incremental scorer. The client feeds responses one by one for live display;
 * the server feeds the whole submitted list. Both get identical numbers.
 */
export class StroopRun {
  i = 0
  score = 0
  combo = 0
  maxCombo = 0
  hearts = HEARTS
  events: TrialEvent[] = []
  responses: Response[] = []
  finished = false
  heartBonus = 0

  constructor(public stage: number, public trials: Trial[]) {}

  get current(): Trial | null {
    return this.trials[this.i] || null
  }

  /** normalize a raw response into the canonical stored form */
  static normalize(t: Trial, answer: number, rt: number): Response {
    const a = Number.isInteger(answer) && answer >= -1 && answer < COLORS.length ? answer : -1
    const lim = t.limitMs
    let r = Math.round(Number.isFinite(rt) ? rt : lim)
    if (a === -1) r = lim
    r = Math.min(Math.max(0, r), lim)
    return [a, r]
  }

  apply(answer: number, rt: number): TrialEvent {
    const t = this.current
    if (!t || this.finished) throw new Error('run finished')
    const [a, r] = StroopRun.normalize(t, answer, rt)
    this.responses.push([a, r])
    const correct = t.answer === -1 ? a === -1 : a === t.answer
    let outcome: TrialEvent['outcome']
    let points = 0
    let speedBonus = 0
    let heartLost = false
    let penalty = 0
    if (correct) {
      outcome = t.nogo ? 'held' : 'ok'
      this.combo++
      this.maxCombo = Math.max(this.maxCombo, this.combo)
      speedBonus = t.nogo ? 0 : Math.floor((150 * (t.limitMs - r)) / t.limitMs)
      const base = 100 + speedBonus
      const mult = this.combo >= FEVER_COMBO ? 200 : 100 + 5 * (this.combo - 1)
      points = Math.floor((base * mult) / 100)
      this.score += points
    } else {
      outcome = t.nogo ? 'pressed' : a === -1 ? 'timeout' : 'wrong'
      this.combo = 0
      if (this.hearts > 0) {
        this.hearts--
        heartLost = true
      } else {
        penalty = Math.min(OVER_PENALTY, this.score)
        this.score -= penalty
      }
    }
    const ev: TrialEvent = { index: this.i, correct, outcome, points, speedBonus, combo: this.combo, fever: correct && this.combo >= FEVER_COMBO, heartLost, penalty, rt: r }
    this.events.push(ev)
    this.i++
    if (this.i >= this.trials.length) {
      this.finished = true
      this.heartBonus = this.hearts * HEART_BONUS
      this.score += this.heartBonus
    }
    return ev
  }
}

export interface RunMetrics {
  correct: number
  trials: number
  accuracy: number
  avgRt: number | null
  wrong: number
  timeouts: number
  maxCombo: number
  heartsLeft: number
  heartBonus: number
  congruentRt: number | null
  incongruentRt: number | null
  interferenceMs: number | null
  switchCostMs: number | null
  nogoTotal: number
  nogoPressed: number
  memoryTotal: number
  memoryCorrect: number
  focus: number
  fast: number
}

const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null)

export function metricsOf(run: StroopRun): RunMetrics {
  const T = run.trials
  const E = run.events
  const rtOk: number[] = []
  const cong: number[] = []
  const inc: number[] = []
  const sw: number[] = []
  const rep: number[] = []
  let wrong = 0, timeouts = 0, nogoTotal = 0, nogoPressed = 0, memT = 0, memC = 0, fast = 0
  E.forEach((e, k) => {
    const t = T[k]
    if (e.outcome === 'wrong') wrong++
    if (e.outcome === 'timeout') timeouts++
    if (t.nogo) {
      nogoTotal++
      if (e.outcome === 'pressed') nogoPressed++
    }
    if (t.kind === 'memory') {
      memT++
      if (e.correct) memC++
    }
    if (e.correct && !t.nogo) {
      rtOk.push(e.rt)
      if (e.rt < t.limitMs * 0.4) fast++
    }
    if (e.correct && t.kind === 'stroop' && !t.nogo) {
      ;(t.word === t.ink ? cong : inc).push(e.rt)
      if (T.some((x) => x.switched)) (t.switched ? sw : rep).push(e.rt)
    }
  })
  const correct = E.filter((e) => e.correct).length
  const accuracy = E.length ? correct / E.length : 0
  const cRt = mean(cong)
  const iRt = mean(inc)
  const interference = cRt !== null && iRt !== null && cong.length >= 2 && inc.length >= 2 ? iRt - cRt : null
  const swC = mean(sw)
  const repC = mean(rep)
  const focus = Math.round(Math.min(100, Math.max(0, accuracy * 100 - (interference !== null ? Math.max(0, interference) / 15 : 5))))
  return {
    correct,
    trials: E.length,
    accuracy,
    avgRt: mean(rtOk),
    wrong,
    timeouts,
    maxCombo: run.maxCombo,
    heartsLeft: run.hearts,
    heartBonus: run.heartBonus,
    congruentRt: cRt,
    incongruentRt: iRt,
    interferenceMs: interference,
    switchCostMs: swC !== null && repC !== null && sw.length >= 2 && rep.length >= 2 ? swC - repC : null,
    nogoTotal,
    nogoPressed,
    memoryTotal: memT,
    memoryCorrect: memC,
    focus,
    fast,
  }
}

export interface ReplayResult {
  valid: boolean
  error?: string
  run?: StroopRun
  metrics?: RunMetrics
}

/** Server-side verification: regenerate trials from the seed and re-score. */
export function replayRun(seed: number, stage: number, responses: unknown): ReplayResult {
  const trials = generateTrials(seed, stage)
  if (!Array.isArray(responses) || responses.length !== trials.length) return { valid: false, error: 'bad_length' }
  const run = new StroopRun(stage, trials)
  for (let k = 0; k < trials.length; k++) {
    const r = responses[k]
    if (!Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || typeof r[1] !== 'number' || !Number.isFinite(r[1])) return { valid: false, error: 'bad_response' }
    if (r[0] < -1 || r[0] >= stageDef(stage).colors) return { valid: false, error: 'bad_answer' }
    if (r[1] < 0 || r[1] > trials[k].limitMs + 50) return { valid: false, error: 'bad_rt' }
    run.apply(r[0], r[1])
  }
  return { valid: true, run, metrics: metricsOf(run) }
}

export function xpForStroop(score: number, stars: number, firstClear: boolean): number {
  return Math.min(300, 10 + Math.floor(score / 100) + stars * 10 + (firstClear ? 30 : 0))
}
