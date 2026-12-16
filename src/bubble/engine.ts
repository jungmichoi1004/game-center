/**
 * BRAIN TOUCH : 버블바다 (BUBBLE SEA) — shared deterministic engine.
 *
 * Runs identically in the browser (gameplay) and on the Worker (server
 * re-scoring). The board is a hex ("벌집") grid; the player drags through
 * 3+ adjacent bubbles of the same colour to pop them. New bubbles appear in
 * place from a seeded RNG, so the whole game is a pure function of
 * (seed, stage, boosters, moves) and the server recomputes the score.
 */
import { Rng, seedToState } from '../engine/rng'

export const LEGACY_BUBBLE_VERSION = 'b1.0.0'
export const BUBBLE_ENGINE_VERSION = 'b1.1.0'
export const RAINBOW = 9
export const FEVER_NEED = 25
export const FEVER_MOVES = 3
export const MISSION_BONUS = 500
export const BOSS_BONUS = 500
export const TIME_GRACE_MS = 400
export const PLUS_TIME_MS = 15000
export const PLUS_MOVES = 3

/** palette: index → id / name. Each colour also has a white symbol (colour-blind helper). */
export const COLORS = [
  { id: 'r', ko: '빨강', sym: '하트' },
  { id: 'b', ko: '파랑', sym: '물고기' },
  { id: 'y', ko: '노랑', sym: '별' },
  { id: 'g', ko: '초록', sym: '나뭇잎' },
  { id: 'p', ko: '보라', sym: '다이아' },
  { id: 's', ko: '하늘', sym: '물방울' },
]

export type BoosterId = 'rainbow' | 'shuffle' | 'plus'
export const BOOSTERS: { id: BoosterId; ko: string; price: number; desc: string }[] = [
  { id: 'rainbow', ko: '무지개 버블', price: 40, desc: '어떤 색과도 이어지는 버블 1개로 시작해요' },
  { id: 'shuffle', ko: '섞기', price: 30, desc: '훈련 중 한 번, 버블 색을 새로 섞어요' },
  { id: 'plus', ko: '+3번', price: 50, desc: '횟수 3번 더 (시간 단계는 15초 더)' },
]
export interface Boosters { rainbow?: boolean; shuffle?: boolean; plus?: boolean }
export function normBoosters(b: any): Required<Boosters> {
  return { rainbow: !!b?.rainbow, shuffle: !!b?.shuffle, plus: !!b?.plus }
}

/* ------------------------------------------------------------------ stages */
export interface BSpec {
  cols: number
  rows: number
  colors: number[]
  moves?: number
  timeSec?: number
  bombs?: boolean
  ice?: number
  iceRate?: number
  mission?: { color: number; count: number }
  /** 물고기 깃발: only this colour scores; changes every N moves */
  target?: number
  clams?: number
  clamRate?: number
  boss?: { hp: number; inkEvery: number; ink: number }
  rainbow?: number
}

export interface ChapterDef {
  n: number
  name: string
  rule: string
  skill: string
  icon: string
}
export const CHAPTERS: ChapterDef[] = [
  { n: 1, name: '얕은 바다', rule: '같은 색 3개 이상 이어 터뜨리기', skill: '기본 익히기', icon: 'shell' },
  { n: 2, name: '산호초', rule: '색이 4가지로 늘어나요', skill: '빠른 판단', icon: 'coral' },
  { n: 3, name: '해초숲', rule: '5개 이상 이으면 성게 폭탄', skill: '계획', icon: 'urchin' },
  { n: 4, name: '난파선', rule: '얼음 버블은 두 번 터뜨려요', skill: '집중', icon: 'ice' },
  { n: 5, name: '보물섬', rule: '정해진 색을 모아요', skill: '목표 유지', icon: 'chest' },
  { n: 6, name: '해파리 동굴', rule: '비슷한 색이 섞여요', skill: '주의력', icon: 'jelly' },
  { n: 7, name: '물고기 학교', rule: '깃발 색만 점수가 나요', skill: '규칙 전환', icon: 'fish' },
  { n: 8, name: '깊은 바다', rule: '산소가 줄어요 · 시간 안에 많이', skill: '처리 속도', icon: 'tank' },
  { n: 9, name: '진주 조개밭', rule: '조개 속 색을 기억해요', skill: '기억력', icon: 'clam' },
  { n: 10, name: '문어 왕', rule: '먹물을 피해 보스를 물리쳐요', skill: '종합', icon: 'octo' },
]

const C3 = [0, 1, 2]
const C4 = [0, 1, 2, 3]
const C5 = [0, 1, 2, 3, 4]
const SIM4 = [0, 1, 5, 2]
const SIM5 = [0, 1, 5, 2, 3]
const SPECS: Record<number, [string, BSpec]> = {
  1: ['첫 버블', { cols: 6, rows: 7, colors: C3, moves: 15 }],
  2: ['반짝 물결', { cols: 6, rows: 7, colors: C3, moves: 15 }],
  3: ['모래 언덕', { cols: 6, rows: 7, colors: C3, moves: 16 }],
  4: ['산호 마을', { cols: 6, rows: 7, colors: C4, moves: 18 }],
  5: ['네 가지 색', { cols: 7, rows: 8, colors: C4, moves: 18 }],
  6: ['산호 숲길', { cols: 7, rows: 8, colors: C4, moves: 20 }],
  7: ['첫 성게', { cols: 7, rows: 8, colors: C4, moves: 18, bombs: true }],
  8: ['성게 길', { cols: 7, rows: 8, colors: C4, moves: 18, bombs: true }],
  9: ['다섯 가지 색', { cols: 7, rows: 8, colors: C5, moves: 20, bombs: true }],
  10: ['얼음 조각', { cols: 7, rows: 8, colors: C4, moves: 18, bombs: true, ice: 8, iceRate: 0.04 }],
  11: ['얼어붙은 갑판', { cols: 7, rows: 8, colors: C4, moves: 20, bombs: true, ice: 12, iceRate: 0.05 }],
  12: ['얼음 창고', { cols: 7, rows: 8, colors: C5, moves: 22, bombs: true, ice: 14, iceRate: 0.06 }],
  13: ['빨간 하트 모으기', { cols: 7, rows: 8, colors: C4, moves: 18, bombs: true, mission: { color: 0, count: 18 } }],
  14: ['파란 물고기 모으기', { cols: 7, rows: 8, colors: C4, moves: 20, bombs: true, ice: 6, iceRate: 0.03, mission: { color: 1, count: 22 } }],
  15: ['노란 별 모으기', { cols: 7, rows: 8, colors: C5, moves: 22, bombs: true, mission: { color: 2, count: 22 } }],
  16: ['닮은 색', { cols: 7, rows: 8, colors: SIM4, moves: 18, bombs: true }],
  17: ['해파리 불빛', { cols: 7, rows: 8, colors: SIM5, moves: 20, bombs: true }],
  18: ['반짝 동굴', { cols: 7, rows: 8, colors: SIM5, moves: 22, bombs: true, ice: 8, iceRate: 0.04 }],
  19: ['물고기 깃발', { cols: 7, rows: 8, colors: C4, timeSec: 90, bombs: true, target: 4 }],
  20: ['바뀌는 깃발', { cols: 7, rows: 8, colors: C4, timeSec: 90, bombs: true, target: 3 }],
  21: ['얼음 깃발', { cols: 7, rows: 8, colors: C4, timeSec: 90, bombs: true, target: 3, ice: 8, iceRate: 0.04 }],
  22: ['깊은 물속', { cols: 7, rows: 8, colors: C4, timeSec: 75, bombs: true, ice: 6, iceRate: 0.03 }],
  23: ['어두운 바다', { cols: 7, rows: 8, colors: C5, timeSec: 75, bombs: true, ice: 6, iceRate: 0.04 }],
  24: ['심해 탐험', { cols: 7, rows: 8, colors: SIM5, timeSec: 75, bombs: true, ice: 10, iceRate: 0.05 }],
  25: ['조개 까꿍', { cols: 7, rows: 8, colors: C4, timeSec: 90, bombs: true, clams: 6, clamRate: 0.06 }],
  26: ['진주 찾기', { cols: 7, rows: 8, colors: C5, timeSec: 90, bombs: true, clams: 8, clamRate: 0.07 }],
  27: ['조개 왕국', { cols: 7, rows: 8, colors: C5, timeSec: 90, bombs: true, clams: 10, clamRate: 0.07, ice: 6, iceRate: 0.03 }],
  28: ['먹물 공격', { cols: 7, rows: 8, colors: C4, moves: 20, bombs: true, rainbow: 1, boss: { hp: 2600, inkEvery: 3, ink: 2 } }],
  29: ['문어 왕의 성', { cols: 7, rows: 8, colors: C4, moves: 22, bombs: true, ice: 6, iceRate: 0.03, clams: 4, clamRate: 0.04, boss: { hp: 3400, inkEvery: 3, ink: 2 } }],
  30: ['문어 왕 결전', { cols: 7, rows: 8, colors: C5, moves: 24, bombs: true, ice: 6, iceRate: 0.03, clams: 4, clamRate: 0.04, rainbow: 1, boss: { hp: 4200, inkEvery: 3, ink: 3 } }],
}

export interface StageDef {
  n: number
  chapter: number
  idx: number
  boss: boolean
  title: string
  spec: BSpec
}
export const STAGE_COUNT = 30
export const STAGES: StageDef[] = Array.from({ length: STAGE_COUNT }, (_, i) => {
  const n = i + 1
  const chapter = Math.ceil(n / 3)
  const [title, spec] = SPECS[n]
  return { n, chapter, idx: n - (chapter - 1) * 3, boss: !!spec.boss, title, spec }
})
/** 오늘의 바다 — daily challenge (stage 0, same seed for everyone each KST day, no boosters) */
export const DAILY: StageDef = { n: 0, chapter: 0, idx: 0, boss: false, title: '오늘의 바다', spec: { cols: 7, rows: 8, colors: C4, moves: 20, bombs: true, ice: 6, iceRate: 0.03 } }

export function stageDef(n: number): StageDef {
  return n === 0 ? DAILY : STAGES[n - 1]
}
export function chapterOf(n: number): ChapterDef {
  return CHAPTERS[Math.max(1, Math.ceil(n / 3)) - 1]
}
export const isTimed = (s: BSpec) => !!s.timeSec

export interface ProgressLike {
  best_score: number
  cleared_at: number | null
}
/** stage n opens when n = 1, when it was played before, or when stage n-1 reached its pass target */
export function isStageUnlocked(map: Map<number, ProgressLike>, n: number, passOf: (n: number) => number): boolean {
  if (n < 1 || n > STAGE_COUNT) return false
  if (n === 1 || map.has(n)) return true
  const p = map.get(n - 1)
  return !!p && (!!p.cleared_at || p.best_score >= passOf(n - 1))
}

/* ------------------------------------------------------------------ board */
/** t: 0 bubble · 1 urchin bomb · 2 ink.  c: colour index or RAINBOW. */
export interface Cell {
  t: 0 | 1 | 2
  c: number
  ice: 0 | 1
  clam: 0 | 1
}
const NB_CACHE = new Map<string, number[][]>()
/** "odd-r" offset hex grid: odd rows are shifted right by half a cell */
export function neighborTable(cols: number, rows: number): number[][] {
  const key = cols + 'x' + rows
  const hit = NB_CACHE.get(key)
  if (hit) return hit
  const out: number[][] = []
  for (let i = 0; i < cols * rows; i++) {
    const r = Math.floor(i / cols), c = i % cols
    const d = r & 1 ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]] : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]]
    const l: number[] = []
    for (const [dr, dc] of d) {
      const rr = r + dr, cc = c + dc
      if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) l.push(rr * cols + cc)
    }
    out.push(l)
  }
  NB_CACHE.set(key, out)
  return out
}

const tri = (n: number) => (n * (n + 1)) / 2
export const chainPoints = (n: number) => tri(n) * 10

export interface MoveEvent {
  kind: 'chain' | 'bomb' | 'fail' | 'shuffle'
  popped: number[]
  cracked: number[]
  inkCleared: number[]
  inkAdded: number[]
  clamOpened: number[]
  refilled: number[]
  bombAt: number
  points: number
  color: number
  feverStart: boolean
  feverUsed: boolean
  missionDone: boolean
  bossWin: boolean
  autoShuffle: boolean
  targetChanged: boolean
  offTarget: boolean
}

export interface BubbleMetrics {
  chains: number
  longest: number
  pops: number
  moves: number
  avgMs: number
  clamOk: number
  clamMiss: number
  bombs: number
  inkCleared: number
  fevers: number
  missionDone: boolean
  bossWin: boolean
  bossDmg: number
  shuffles: number
}

export class BubbleRun {
  readonly def: StageDef
  readonly spec: BSpec
  readonly cols: number
  readonly rows: number
  readonly nb: number[][]
  readonly boosters: Required<Boosters>
  readonly movesMax: number
  readonly limitMs: number
  cells: Cell[] = []
  score = 0
  movesUsed = 0
  finished = false
  fever = 0
  feverLeft = 0
  missionGot = 0
  bossDmg = 0
  shuffleUsed = false
  targets: number[] = []
  responses: number[][] = []
  lastT = 0
  // metrics
  chains = 0
  longest = 0
  pops = 0
  clamOk = 0
  clamMiss = 0
  bombs = 0
  inkCleared = 0
  fevers = 0
  missionDone = false
  bossWin = false
  autoShuffles = 0
  private sumDt = 0
  private nDt = 0
  private rng: Rng

  constructor(public readonly stage: number, public readonly seed: number, boosters: Boosters = {}, private readonly version = BUBBLE_ENGINE_VERSION) {
    this.def = stageDef(stage)
    this.spec = this.def.spec
    this.cols = this.spec.cols
    this.rows = this.spec.rows
    this.nb = neighborTable(this.cols, this.rows)
    this.boosters = stage === 0 ? normBoosters({}) : normBoosters(boosters)
    this.movesMax = (this.spec.moves || 0) + (this.boosters.plus && this.spec.moves ? PLUS_MOVES : 0)
    this.limitMs = this.spec.timeSec ? this.spec.timeSec * 1000 + (this.boosters.plus ? PLUS_TIME_MS : 0) : 0
    this.rng = new Rng(seedToState(seed ^ 0x0b0bb1e5))
    const trng = new Rng(seedToState(seed ^ 0x7a26e7))
    if (this.spec.target) {
      let prev = -1
      for (let k = 0; k < 80; k++) {
        let c = this.spec.colors[trng.int(this.spec.colors.length)]
        if (c === prev) c = this.spec.colors[(this.spec.colors.indexOf(c) + 1 + trng.int(this.spec.colors.length - 1)) % this.spec.colors.length]
        this.targets.push(c)
        prev = c
      }
    }
    this.initBoard()
  }

  get size() {
    return this.cols * this.rows
  }
  get timed() {
    return !!this.spec.timeSec
  }
  get movesLeft() {
    return this.timed ? 0 : Math.max(0, this.movesMax - this.movesUsed)
  }
  /** colour that scores right now (물고기 깃발), or null */
  get target(): number | null {
    return this.spec.target ? this.targets[Math.floor(this.movesUsed / this.spec.target) % this.targets.length] : null
  }
  get nextTarget(): number | null {
    return this.spec.target ? this.targets[(Math.floor(this.movesUsed / this.spec.target) + 1) % this.targets.length] : null
  }
  /** moves until the flag changes */
  get targetIn(): number {
    return this.spec.target ? this.spec.target - (this.movesUsed % this.spec.target) : 0
  }
  get bossHpLeft(): number {
    return this.spec.boss ? Math.max(0, this.spec.boss.hp - this.bossDmg) : 0
  }

  private bubble(special: boolean): Cell {
    const s = this.spec
    const c = s.colors[this.rng.int(s.colors.length)]
    let ice: 0 | 1 = 0
    let clam: 0 | 1 = 0
    if (special) {
      if (s.iceRate && this.rng.next() < s.iceRate) ice = 1
      else if (s.clamRate && this.rng.next() < s.clamRate) clam = 1
    }
    return { t: 0, c, ice, clam }
  }
  private pickCells(k: number, ok: (c: Cell, i: number) => boolean): number[] {
    const pool: number[] = []
    for (let i = 0; i < this.size; i++) if (ok(this.cells[i], i)) pool.push(i)
    const out: number[] = []
    while (out.length < k && pool.length) out.push(pool.splice(this.rng.int(pool.length), 1)[0])
    return out
  }
  private initBoard() {
    for (let i = 0; i < this.size; i++) this.cells.push(this.bubble(false))
    const s = this.spec
    const plain = (c: Cell) => c.t === 0 && !c.ice && !c.clam && c.c !== RAINBOW
    for (const i of this.pickCells(s.ice || 0, plain)) this.cells[i].ice = 1
    for (const i of this.pickCells(s.clams || 0, plain)) this.cells[i].clam = 1
    const rb = (s.rainbow || 0) + (this.boosters.rainbow ? 1 : 0)
    for (const i of this.pickCells(rb, plain)) this.cells[i] = { t: 0, c: RAINBOW, ice: 0, clam: 0 }
    this.ensureMove()
  }

  /** Every playable chain contains a centre and two neighbours. Never peek inside shells. */
  visibleMove(): number[] {
    const bomb = this.cells.findIndex(c => c.t === 1)
    const target = this.target
    for (const col of target === null ? this.spec.colors : [target, ...this.spec.colors]) {
      if (target !== null && col !== target && bomb >= 0) return [bomb]
      for (let i = 0; i < this.size; i++) {
        if (this.cells[i].clam || !this.joins(i, col)) continue
        let first = -1
        for (const j of this.nb[i]) {
          if (this.cells[j].clam || !this.joins(j, col)) continue
          if (first >= 0) return [first, i, j]
          first = j
        }
      }
    }
    return bomb < 0 ? [] : [bomb]
  }

  hasMove(): boolean {
    if (this.version !== LEGACY_BUBBLE_VERSION) return this.visibleMove().length > 0
    // Preserve RNG consumption for sessions opened before visible-only shuffling.
    if (this.cells.some((c) => c.t === 1)) return true
    for (const col of this.spec.colors) {
      const seen = new Uint8Array(this.size)
      for (let i = 0; i < this.size; i++) {
        if (seen[i] || !this.joins(i, col)) continue
        let n = 0
        const st = [i]
        seen[i] = 1
        while (st.length) {
          const x = st.pop()!
          n++
          if (n >= 3) return true
          for (const y of this.nb[x]) if (!seen[y] && this.joins(y, col)) (seen[y] = 1), st.push(y)
        }
      }
    }
    return false
  }
  private joins(i: number, col: number) {
    const c = this.cells[i]
    return c.t === 0 && (c.c === col || c.c === RAINBOW)
  }
  private recolor() {
    for (const c of this.cells) if (c.t === 0 && c.c !== RAINBOW && (!c.clam || this.version === LEGACY_BUBBLE_VERSION)) c.c = this.spec.colors[this.rng.int(this.spec.colors.length)]
  }
  /** returns true when an automatic shuffle happened */
  private ensureMove(): boolean {
    if (this.hasMove()) return false
    for (let k = 0; k < 30 && !this.hasMove(); k++) this.recolor()
    if (!this.hasMove() && this.version !== LEGACY_BUBBLE_VERSION) {
      // Prefer an intact path, then uncover only the minimum number of hidden cells.
      const cost = (i: number) => this.cells[i].t === 2 ? 4 : this.cells[i].clam
      let path: number[] = [], best = Infinity
      for (let i = 0; i < this.size; i++) {
        const [a,b] = [...this.nb[i]].sort((x,y) => cost(x)-cost(y))
        const weight = cost(i) + cost(a) + cost(b)
        if (weight < best) { best = weight; path = [a,i,b] }
      }
      for (const i of path) {
        const cell = this.cells[i]
        if (cell.t === 0 && cell.c === RAINBOW) continue
        this.cells[i] = { t: 0, c: this.spec.colors[0], ice: cell.ice, clam: 0 }
      }
    }
    if (!this.hasMove()) {
      // practically unreachable: force three neighbours to one colour
      const a = this.cells.findIndex((c) => c.t === 0)
      const col = this.spec.colors[0]
      const grp = [a, ...this.nb[a].filter((j) => this.cells[j].t === 0).slice(0, 2)]
      for (const j of grp) this.cells[j] = { t: 0, c: col, ice: 0, clam: 0 }
    }
    this.autoShuffles++
    return true
  }

  /** UI helper: may cell `j` extend the chain? (clams accept any colour while drawing) */
  canExtend(chain: number[], j: number): boolean {
    if (j < 0 || j >= this.size || chain.includes(j)) return false
    const cj = this.cells[j]
    if (cj.t !== 0) return false
    if (chain.length && !this.nb[chain[chain.length - 1]].includes(j)) return false
    if (cj.clam || cj.c === RAINBOW) return true
    const base = this.visibleColor(chain)
    return base === null || base === cj.c
  }
  /** colour of the chain as the player can see it (ignores clams and rainbows) */
  visibleColor(chain: number[]): number | null {
    for (const i of chain) {
      const c = this.cells[i]
      if (!c.clam && c.c !== RAINBOW) return c.c
    }
    return null
  }

  private ev(kind: MoveEvent['kind']): MoveEvent {
    return { kind, popped: [], cracked: [], inkCleared: [], inkAdded: [], clamOpened: [], refilled: [], bombAt: -1, points: 0, color: -1, feverStart: false, feverUsed: false, missionDone: false, bossWin: false, autoShuffle: false, targetChanged: false, offTarget: false }
  }
  private timeOk(t: number): boolean {
    if (!Number.isInteger(t) || t < this.lastT || t < 0 || t > 3600000) return false
    if (this.timed && t > this.limitMs + TIME_GRACE_MS) return false
    return true
  }
  private track(t: number) {
    if (this.responses.length) {
      this.sumDt += t - this.lastT
      this.nDt++
    }
    this.lastT = t
  }

  /**
   * Applies one move: [t, ...cells]. A single cell that is a bomb = bomb tap; [t, -1] = shuffle booster.
   * Returns null when the move is not legal (the replay is then rejected).
   */
  apply(move: number[]): MoveEvent | null {
    if (this.finished || !Array.isArray(move) || move.length < 2 || move.length > this.size + 1) return null
    if (!move.every((v) => Number.isInteger(v))) return null
    const t = move[0]
    if (!this.timeOk(t)) return null
    const cells = move.slice(1)
    if (cells.length === 1 && cells[0] === -1) return this.applyShuffle(move, t)
    if (cells.length === 1) return this.cells[cells[0]]?.t === 1 ? this.applyBomb(move, t, cells[0]) : null
    return this.applyChain(move, t, cells)
  }

  private applyShuffle(move: number[], t: number): MoveEvent | null {
    if (!this.boosters.shuffle || this.shuffleUsed) return null
    this.shuffleUsed = true
    this.track(t)
    this.responses.push(move)
    this.recolor()
    this.ensureMove()
    return this.ev('shuffle')
  }

  private applyChain(move: number[], t: number, chain: number[]): MoveEvent | null {
    if (chain.length < 3) return null
    const seen = new Set<number>()
    for (let k = 0; k < chain.length; k++) {
      const i = chain[k]
      if (i < 0 || i >= this.size || seen.has(i) || this.cells[i].t !== 0) return null
      if (k && !this.nb[chain[k - 1]].includes(i)) return null
      seen.add(i)
    }
    let base = this.visibleColor(chain)
    if (base === null) {
      const firstClam = chain.find((i) => this.cells[i].clam)
      base = firstClam === undefined ? RAINBOW : this.cells[firstClam].c
    }
    for (const i of chain) {
      const c = this.cells[i]
      if (!c.clam && c.c !== RAINBOW && c.c !== base) return null
    }
    const bad = chain.filter((i) => this.cells[i].clam && this.cells[i].c !== base && this.cells[i].c !== RAINBOW)
    this.track(t)
    this.responses.push(move)
    const target = this.target
    if (bad.length) {
      const e = this.ev('fail')
      for (const i of bad) this.cells[i].clam = 0
      e.clamOpened = bad
      e.color = base
      this.clamMiss += bad.length
      this.afterMove(e, target)
      return e
    }
    const e = this.ev('chain')
    e.color = base
    const n = chain.length
    let pts = chainPoints(n)
    const popped: number[] = []
    for (const i of chain) {
      const c = this.cells[i]
      if (c.clam) (this.clamOk++, (pts += 40))
      if (c.ice) {
        c.ice = 0
        e.cracked.push(i)
        pts += 20
      } else popped.push(i)
    }
    if (target !== null && base !== target && base !== RAINBOW) {
      pts = 0
      e.offTarget = true
    }
    if (this.spec.bombs && n >= 5) {
      for (let k = chain.length - 1; k >= 0; k--) if (popped.includes(chain[k])) { e.bombAt = chain[k]; break }
    }
    this.chains++
    this.longest = Math.max(this.longest, n)
    if (this.feverLeft === 0 && !e.offTarget) {
      this.fever += n
      if (this.fever >= FEVER_NEED) e.feverStart = true
    }
    this.resolvePops(e, popped, pts)
    this.afterMove(e, target)
    return e
  }

  private applyBomb(move: number[], t: number, at: number): MoveEvent {
    this.track(t)
    this.responses.push(move)
    const target = this.target
    const e = this.ev('bomb')
    const area = new Set<number>()
    const queue = [at]
    const blown = new Set<number>([at])
    while (queue.length) {
      const b = queue.shift()!
      area.add(b)
      for (const j of this.nb[b]) {
        area.add(j)
        if (this.cells[j].t === 1 && !blown.has(j)) (blown.add(j), queue.push(j))
      }
    }
    let pts = 50 * blown.size
    const popped: number[] = []
    for (const j of area) {
      const c = this.cells[j]
      if (c.t === 1) popped.push(j)
      else if (c.t === 2) continue // ink handled by resolvePops (adjacent)
      else if (c.ice) (c.ice = 0, e.cracked.push(j), (pts += 20))
      else (popped.push(j), (pts += 30))
    }
    // ink inside the blast is cleared too
    for (const j of area) if (this.cells[j].t === 2) e.inkCleared.push(j)
    this.bombs += blown.size
    this.resolvePops(e, popped, pts)
    this.afterMove(e, target)
    return e
  }

  /** Score if all shells match. Hidden colours must never leak into the preview. */
  previewChain(chain: number[]) {
    const base = this.visibleColor(chain)
    let pts = chainPoints(chain.length)
    const popped = chain.filter(i => !this.cells[i].ice)
    pts += (chain.length - popped.length) * 20 + chain.filter(i => this.cells[i].clam).length * 40
    if (this.target !== null && base !== null && base !== this.target) pts = 0
    const total = this.popValue(popped,pts,[]).pts
    return total + (this.spec.boss && total >= this.bossHpLeft ? BOSS_BONUS + Math.max(0,this.movesLeft-1)*100 : 0)
  }

  private popValue(popped: number[], pts: number, cleared: number[]) {
    const ink = new Set(cleared)
    for (const i of popped) for (const j of this.nb[i]) if (this.cells[j].t === 2) ink.add(j)
    pts += 20 * ink.size
    const m = this.spec.mission
    const gained = m && !this.missionDone ? popped.filter(i => this.cells[i].t === 0 && this.cells[i].c === m.color).length : 0
    const completed = !!m && !this.missionDone && this.missionGot + gained >= m.count
    if (completed) pts += MISSION_BONUS
    const fever = this.feverLeft > 0 && pts > 0
    return { pts: fever ? 2 * pts : pts, ink, gained, completed, fever }
  }

  private resolvePops(e: MoveEvent, popped: number[], base: number) {
    const { pts, ink, gained, completed, fever } = this.popValue(popped, base, e.inkCleared)
    e.inkCleared = [...ink]
    this.inkCleared += ink.size
    this.missionGot += gained
    if (completed) this.missionDone = e.missionDone = true
    e.feverUsed = fever
    e.popped = popped
    this.pops += popped.filter((i) => this.cells[i].t === 0).length
    for (const i of [...popped, ...e.inkCleared]) {
      if (i === e.bombAt) this.cells[i] = { t: 1, c: 0, ice: 0, clam: 0 }
      else this.cells[i] = this.bubble(true)
      e.refilled.push(i)
    }
    e.points = pts
    this.score += pts
    if (this.spec.boss) {
      this.bossDmg += pts
      if (this.bossDmg >= this.spec.boss.hp) e.bossWin = true
    }
  }

  private afterMove(e: MoveEvent, targetBefore: number | null) {
    if (e.feverUsed) this.feverLeft--
    if (e.feverStart) {
      this.fever = 0
      this.feverLeft = FEVER_MOVES
      this.fevers++
    }
    this.movesUsed++
    if (e.bossWin && !this.bossWin) {
      this.bossWin = true
      const bonus = BOSS_BONUS + this.movesLeft * 100
      this.score += bonus
      e.points += bonus
      this.finished = true
    }
    const boss = this.spec.boss
    if (boss && !this.finished && this.movesUsed % boss.inkEvery === 0) {
      e.inkAdded = this.pickCells(boss.ink, (c) => c.t === 0 && c.c !== RAINBOW && !c.ice)
      for (const i of e.inkAdded) this.cells[i] = { t: 2, c: 0, ice: 0, clam: 0 }
    }
    if (!this.timed && this.movesUsed >= this.movesMax) this.finished = true
    if (!this.finished) e.autoShuffle = this.ensureMove()
    e.targetChanged = this.target !== targetBefore
  }

  /** time-limited stages end when the clock runs out (called by the client; implied on replay) */
  timeUp() {
    if (this.timed) this.finished = true
  }

  metrics(): BubbleMetrics {
    return {
      chains: this.chains,
      longest: this.longest,
      pops: this.pops,
      moves: this.movesUsed,
      avgMs: this.nDt ? Math.round(this.sumDt / this.nDt) : 0,
      clamOk: this.clamOk,
      clamMiss: this.clamMiss,
      bombs: this.bombs,
      inkCleared: this.inkCleared,
      fevers: this.fevers,
      missionDone: this.missionDone,
      bossWin: this.bossWin,
      bossDmg: this.bossDmg,
      shuffles: this.shuffleUsed ? 1 : 0,
    }
  }
}

/* ------------------------------------------------------------------ replay */
export interface ReplayResult {
  valid: boolean
  error?: string
  run?: BubbleRun
}
export function replayBubble(seed: number, stage: number, boosters: Boosters, moves: unknown, version = BUBBLE_ENGINE_VERSION): ReplayResult {
  if (!Array.isArray(moves) || moves.length > 600) return { valid: false, error: 'bad_moves' }
  const run = new BubbleRun(stage, seed, boosters, version)
  for (const m of moves) {
    if (!Array.isArray(m)) return { valid: false, error: 'bad_move' }
    if (!run.apply(m as number[])) return { valid: false, error: 'illegal_move' }
  }
  run.timeUp()
  if (!run.finished) return { valid: false, error: 'unfinished' }
  return { valid: true, run }
}

/* ------------------------------------------------------------- path search */
/**
 * Longest same-colour path search (bounded DFS) — hints in the client, bots in
 * calibration and tests. `clams`: include clams by their true colour.
 */
export function findChain(run: BubbleRun, opt: { maxLen?: number; budget?: number; clams?: boolean; color?: number | null; start?: number } = {}): number[] {
  const maxLen = opt.maxLen ?? 12
  let budget = opt.budget ?? 30000
  let best: number[] = []
  const cells = run.cells
  const okCell = (i: number, col: number) => {
    const c = cells[i]
    if (c.t !== 0) return false
    if (c.clam && !opt.clams) return false
    return c.c === col || c.c === RAINBOW
  }
  const path: number[] = []
  const inPath = new Uint8Array(run.size)
  const dfs = (col: number) => {
    if (budget-- <= 0) return
    if (path.length > best.length) best = path.slice()
    if (path.length >= maxLen) return
    const last = path[path.length - 1]
    for (const j of run.nb[last]) {
      if (inPath[j] || !okCell(j, col)) continue
      path.push(j)
      inPath[j] = 1
      dfs(col)
      inPath[j] = 0
      path.pop()
      if (best.length >= maxLen || budget <= 0) return
    }
  }
  const starts = opt.start !== undefined ? [opt.start] : Array.from({ length: run.size }, (_, i) => i)
  for (const s of starts) {
    const c = cells[s]
    if (c.t !== 0 || c.c === RAINBOW || (c.clam && !opt.clams)) continue
    if (opt.color !== undefined && opt.color !== null && c.c !== opt.color) continue
    path.length = 0
    path.push(s)
    inPath[s] = 1
    dfs(c.c)
    inPath[s] = 0
    if (best.length >= maxLen || budget <= 0) break
  }
  return best.length >= 3 ? best : []
}

export function starsFor(score: number, t: { pass: number; s2: number; s3: number }): number {
  return score >= t.s3 ? 3 : score >= t.s2 ? 2 : score >= t.pass ? 1 : 0
}
export function xpForBubble(score: number, stars: number, firstClear: boolean): number {
  return Math.round(score / 100) + stars * 5 + (firstClear ? 20 : 0)
}
export function pearlsFor(passed: boolean, stars: number, firstClear: boolean): number {
  return (passed ? 10 + stars * 10 : 5) + (firstClear ? 20 : 0)
}
