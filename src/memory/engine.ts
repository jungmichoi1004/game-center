/**
 * BRAIN TOUCH : 기억의 마을 (MEMORY VILLAGE) — shared deterministic engine.
 *
 * Runs identically in the browser (gameplay) and on the Worker (server
 * re-scoring). Every stage is a list of rounds; each round is one of five
 * memory games. Rounds are generated from a server-issued seed, the player's
 * taps are replayed through `MemRun`, and the server recomputes the score —
 * the client score is never trusted.
 */
import { Rng, seedToState } from '../engine/rng'

export const MEMORY_ENGINE_VERSION = 'm1.1.0'
export const START_HEARTS = 3
export const HEART_BONUS = 150
export const DEAD_PENALTY = 50
export const MAX_COMBO_STEPS = 10
/** fastest plausible human tap (ms) — used by the server speed check */
export const MIN_TAP_MS = 120

export type Kind = 'where' | 'seq' | 'digits' | 'pairs' | 'path' | 'shop' | 'names' | 'appt' | 'change'
export const KINDS: Kind[] = ['where', 'seq', 'digits', 'pairs', 'path', 'shop', 'names', 'appt', 'change']

/* ------------------------------------------------------------------ content */
export const HOME_ITEMS = [
  { id: 'key', ko: '열쇠' },
  { id: 'glasses', ko: '안경' },
  { id: 'wallet', ko: '지갑' },
  { id: 'remote', ko: '리모컨' },
  { id: 'pill', ko: '약통' },
  { id: 'watch', ko: '손목시계' },
  { id: 'umbrella', ko: '우산' },
]
export const CARD_FACES = ['coffee', 'cake', 'croissant', 'teapot', 'donut', 'icecream', 'bread', 'cheese', 'apple', 'banana']
/** 마트 진열대 상품 */
export const GOODS = [
  { id: 'apple', ko: '사과' },
  { id: 'milk', ko: '우유' },
  { id: 'bread', ko: '식빵' },
  { id: 'egg', ko: '달걀' },
  { id: 'fish', ko: '생선' },
  { id: 'carrot', ko: '당근' },
  { id: 'banana', ko: '바나나' },
  { id: 'cheese', ko: '치즈' },
  { id: 'coffee', ko: '커피' },
  { id: 'cake', ko: '케이크' },
  { id: 'croissant', ko: '크루아상' },
  { id: 'donut', ko: '도넛' },
  { id: 'icecream', ko: '아이스크림' },
  { id: 'teapot', ko: '녹차' },
]
/** 모임 — face variants are drawn by the client from the index; names are shared with the server */
export const FACE_COUNT = 12
export const NAMES = ['김영희', '박철수', '이순자', '최민호', '정경자', '강정훈', '윤미숙', '장상철', '임옥순', '한동수', '오춘자', '서재석', '신명숙', '권태호', '황금순', '조성민']
/** 달력 */
export const DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']
export const TIMES = ['오전 9시', '오전 10시', '오전 11시', '오후 1시', '오후 2시', '오후 3시', '오후 4시', '오후 5시']
export const PLACES = [
  { id: 'hospital', ko: '병원' },
  { id: 'bank', ko: '은행' },
  { id: 'salon', ko: '미용실' },
  { id: 'pharmacy', ko: '약국' },
  { id: 'friends', ko: '친구 모임' },
  { id: 'market', ko: '시장' },
  { id: 'class', ko: '노래 교실' },
  { id: 'birthday', ko: '손주 생일' },
]
/** 거실 물건 (HOME_ITEMS + 탁자 위 물건) */
export const LIVING_ITEMS = ['key', 'glasses', 'wallet', 'remote', 'pill', 'watch', 'umbrella', 'teapot', 'coffee', 'apple', 'milk', 'cake']

export interface ChapterDef {
  n: number
  key: string
  place: string
  game: string
  kind: Kind | 'boss' | 'soon'
  available: boolean
  icon: string
  skill: string
}

export const CHAPTERS: ChapterDef[] = [
  { n: 1, key: 'house', place: '집', game: '물건 둔 곳', kind: 'where', available: true, icon: 'p-house', skill: '공간 기억' },
  { n: 2, key: 'door', place: '아파트 현관', game: '불빛 순서', kind: 'seq', available: true, icon: 'p-door', skill: '순서 기억' },
  { n: 3, key: 'phone', place: '휴대폰', game: '번호 기억', kind: 'digits', available: true, icon: 'p-phone', skill: '숫자 기억' },
  { n: 4, key: 'cafe', place: '카페', game: '카드 짝 맞추기', kind: 'pairs', available: true, icon: 'p-cup', skill: '시각 기억' },
  { n: 5, key: 'mart', place: '마트', game: '장보기 목록', kind: 'shop', available: true, icon: 'p-cart', skill: '목록 기억' },
  { n: 6, key: 'park', place: '공원', game: '길 기억', kind: 'path', available: true, icon: 'p-tree', skill: '길 기억' },
  { n: 7, key: 'people', place: '모임', game: '얼굴과 이름', kind: 'names', available: true, icon: 'p-people', skill: '이름 기억' },
  { n: 8, key: 'cal', place: '달력', game: '약속 기억', kind: 'appt', available: true, icon: 'p-cal', skill: '약속 기억' },
  { n: 9, key: 'living', place: '거실', game: '무엇이 바뀌었나', kind: 'change', available: true, icon: 'p-sofa', skill: '변화 감지' },
  { n: 10, key: 'fest', place: '마을 축제', game: '종합 보스', kind: 'boss', available: true, icon: 'p-flag', skill: '종합' },
]

export const KIND_INFO: Record<Kind, { game: string; skill: string; chapter: number }> = {
  where: { game: '물건 둔 곳', skill: '공간 기억', chapter: 1 },
  seq: { game: '불빛 순서', skill: '순서 기억', chapter: 2 },
  digits: { game: '번호 기억', skill: '숫자 기억', chapter: 3 },
  pairs: { game: '카드 짝 맞추기', skill: '시각 기억', chapter: 4 },
  path: { game: '길 기억', skill: '길 기억', chapter: 6 },
  shop: { game: '장보기 목록', skill: '목록 기억', chapter: 5 },
  names: { game: '얼굴과 이름', skill: '이름 기억', chapter: 7 },
  appt: { game: '약속 기억', skill: '약속 기억', chapter: 8 },
  change: { game: '무엇이 바뀌었나', skill: '변화 감지', chapter: 9 },
}

/* ---------------------------------------------------------------- round specs */
export type RoundSpec =
  | { kind: 'where'; cols: number; rows: number; items: number; showMs: number }
  | { kind: 'seq'; cols: number; rows: number; len: number; intervalMs: number }
  | { kind: 'digits'; len: number; showMs: number }
  | { kind: 'pairs'; cols: number; rows: number; pairs: number; previewMs: number; tries: number }
  | { kind: 'path'; size: number; len: number; stepMs: number }
  | { kind: 'shop'; items: number; goods: number; cols: number; showMs: number }
  | { kind: 'names'; people: number; showMs: number }
  | { kind: 'appt'; items: number; time: boolean; showMs: number }
  | { kind: 'change'; cols: number; rows: number; objects: number; showMs: number }

const W = (cols: number, rows: number, items: number, showMs: number): RoundSpec => ({ kind: 'where', cols, rows, items, showMs })
const Q = (len: number, intervalMs: number, cols = 3, rows = 3): RoundSpec => ({ kind: 'seq', cols, rows, len, intervalMs })
const D = (len: number, showMs = 1000 + 500 * len): RoundSpec => ({ kind: 'digits', len, showMs })
const P = (pairs: number, previewMs: number, factor: number): RoundSpec => {
  const cols = pairs === 3 ? 3 : 4
  return { kind: 'pairs', cols, rows: (pairs * 2) / cols, pairs, previewMs, tries: Math.ceil(pairs * factor) }
}
const T = (size: number, len: number, stepMs: number): RoundSpec => ({ kind: 'path', size, len, stepMs })
const S = (items: number, goods: number, showMs: number): RoundSpec => ({ kind: 'shop', items, goods, cols: goods <= 9 ? 3 : 4, showMs })
const N = (people: number, showMs: number): RoundSpec => ({ kind: 'names', people, showMs })
const A = (items: number, time: boolean, showMs: number): RoundSpec => ({ kind: 'appt', items, time, showMs })
const C = (cols: number, rows: number, objects: number, showMs: number): RoundSpec => ({ kind: 'change', cols, rows, objects, showMs })
/** pause between the two pictures of 무엇이 바뀌었나 (counted in the server's time check) */
export const CHANGE_BLANK_MS = 800

export interface StageDef {
  n: number
  chapter: number
  idx: number // 1..3 inside the chapter
  boss: boolean
  available: boolean
  title: string
  rounds: RoundSpec[]
}

const SPECS: Record<number, [string, RoundSpec[]]> = {
  1: ['세 가지 물건', [W(3, 3, 3, 4000), W(3, 3, 3, 4000), W(3, 3, 3, 4000)]],
  2: ['네 가지 물건', [W(4, 3, 3, 4000), W(4, 3, 4, 4000), W(4, 3, 4, 4000)]],
  3: ['넓어진 선반', [W(4, 3, 4, 4000), W(4, 4, 5, 4500), W(4, 4, 5, 4500)]],
  4: ['불빛 따라가기', [Q(3, 900), Q(3, 900), Q(4, 900), Q(4, 900), Q(5, 900)]],
  5: ['길어지는 순서', [Q(4, 850), Q(4, 850), Q(5, 850), Q(5, 850), Q(6, 850)]],
  6: ['12개의 창문', [Q(5, 800, 4, 3), Q(5, 800, 4, 3), Q(6, 800, 4, 3), Q(6, 800, 4, 3), Q(7, 800, 4, 3)]],
  7: ['비밀번호 4자리', [D(4), D(4), D(5), D(5), D(6)]],
  8: ['전화번호 외우기', [D(5), D(6), D(6), D(7), D(7)]],
  9: ['긴 번호', [D(6), D(7), D(7), D(8), D(8)]],
  10: ['카페 메뉴', [P(4, 4000, 3), P(6, 4000, 3)]],
  11: ['더 많은 메뉴', [P(6, 3500, 2.5), P(6, 3500, 2.5)]],
  12: ['16장의 카드', [P(6, 3000, 2.2), P(8, 3500, 2.2)]],
  13: ['오늘의 장보기', [S(3, 9, 5000), S(3, 9, 5000), S(3, 9, 5000)]],
  14: ['조금 긴 목록', [S(4, 9, 5500), S(4, 12, 5500), S(5, 12, 6000)]],
  15: ['큰 장보기', [S(5, 12, 6000), S(6, 12, 6500), S(6, 12, 6500)]],
  16: ['산책길', [T(4, 4, 700), T(4, 5, 700), T(4, 5, 700), T(4, 6, 700)]],
  17: ['넓은 공원', [T(5, 5, 650), T(5, 6, 650), T(5, 6, 650), T(5, 7, 650)]],
  18: ['구불구불한 길', [T(5, 6, 600), T(5, 7, 600), T(5, 7, 600), T(5, 8, 600)]],
  19: ['새 이웃', [N(2, 6000), N(2, 6000), N(3, 7500)]],
  20: ['모임 친구들', [N(3, 7500), N(3, 7500), N(4, 9000)]],
  21: ['동창회', [N(4, 9000), N(4, 9000), N(5, 10500)]],
  22: ['이번 주 약속', [A(2, false, 6000), A(2, false, 6000), A(3, false, 7000)]],
  23: ['바쁜 한 주', [A(3, false, 7000), A(3, false, 7000), A(4, false, 8000)]],
  24: ['약속 시간까지', [A(2, true, 7000), A(3, true, 8500), A(3, true, 8500)]],
  25: ['거실 둘러보기', [C(3, 3, 4, 4000), C(3, 3, 4, 4000), C(3, 3, 5, 4000), C(3, 3, 5, 4000), C(3, 3, 5, 4000)]],
  26: ['물건이 많은 거실', [C(4, 3, 6, 4500), C(4, 3, 6, 4500), C(4, 3, 7, 4500), C(4, 3, 7, 4500), C(4, 3, 7, 4500)]],
  27: ['큰 거실', [C(4, 4, 8, 5000), C(4, 4, 8, 5000), C(4, 4, 9, 5000), C(4, 4, 9, 5000), C(4, 4, 10, 5000)]],
  28: ['축제 준비', [W(4, 3, 4, 4000), S(4, 9, 5500), D(6), Q(5, 800), N(3, 7500), P(6, 3500, 2.5)]],
  29: ['축제 한마당', [T(5, 6, 650), A(3, false, 7000), D(7), C(4, 3, 6, 4500), Q(6, 800, 4, 3), W(4, 4, 5, 4500)]],
  30: ['마을 축제', [W(4, 4, 5, 4500), S(5, 12, 6000), Q(6, 750, 4, 3), N(4, 9000), D(7), A(3, true, 8500), P(8, 3500, 2.2), C(4, 4, 8, 5000), T(5, 7, 600)]],
}

export const STAGE_COUNT = 30
export const STAGES: StageDef[] = Array.from({ length: STAGE_COUNT }, (_, i) => {
  const n = i + 1
  const chapter = Math.ceil(n / 3)
  const idx = n - (chapter - 1) * 3
  const spec = SPECS[n]
  return { n, chapter, idx, boss: idx === 3, available: !!spec && CHAPTERS[chapter - 1].available, title: spec?.[0] ?? '준비 중', rounds: spec?.[1] ?? [] }
})
/** 오늘의 기억 — daily mixed challenge (stage 0, same seed for everyone each KST day) */
export const DAILY: StageDef = { n: 0, chapter: 0, idx: 0, boss: false, available: true, title: '오늘의 기억', rounds: [W(4, 3, 4, 4000), Q(5, 850), D(6), T(5, 6, 650)] }

export const AVAILABLE_STAGES = STAGES.filter((s) => s.available).map((s) => s.n)
export function stageDef(n: number): StageDef {
  return n === 0 ? DAILY : STAGES[n - 1]
}
export function chapterOf(n: number): ChapterDef {
  return CHAPTERS[Math.max(1, Math.ceil(n / 3)) - 1]
}
export function prevAvailable(n: number): number | null {
  for (let k = n - 1; k >= 1; k--) if (STAGES[k - 1].available) return k
  return null
}
export function nextAvailable(n: number): number | null {
  for (let k = n + 1; k <= STAGE_COUNT; k++) if (STAGES[k - 1].available) return k
  return null
}
/** kinds that cost hearts on a mistake (pairs uses a try limit instead) */
export function usesHearts(def: StageDef): boolean {
  return def.rounds.some((r) => r.kind !== 'pairs')
}

/**
 * Stage n is playable when it exists in this release and either
 *  - it is the first playable stage, or
 *  - the player has played it before (never re-lock after a content update), or
 *  - the previous *playable* stage was cleared (first clear recorded, or best ≥ its pass target).
 */
export interface ProgressLike {
  best_score: number
  cleared_at: number | null
}
export function isStageUnlocked(map: Map<number, ProgressLike>, n: number, passOf: (n: number) => number): boolean {
  const def = STAGES[n - 1]
  if (!def || !def.available) return false
  const prev = prevAvailable(n)
  if (prev === null) return true
  if (map.has(n)) return true
  const p = map.get(prev)
  return !!p && (!!p.cleared_at || p.best_score >= passOf(prev))
}

/* --------------------------------------------------------------- generation */
export type Round =
  | { kind: 'where'; cols: number; rows: number; showMs: number; items: { item: number; cell: number }[]; order: number[] }
  | { kind: 'seq'; cols: number; rows: number; intervalMs: number; seq: number[] }
  | { kind: 'digits'; showMs: number; digits: number[] }
  | { kind: 'pairs'; cols: number; rows: number; previewMs: number; tries: number; cards: number[] }
  | { kind: 'path'; size: number; stepMs: number; path: number[] }
  | { kind: 'shop'; cols: number; showMs: number; list: number[]; goods: number[] }
  | { kind: 'names'; showMs: number; people: { face: number; name: number }[]; order: number[]; options: number[][] }
  | { kind: 'appt'; showMs: number; time: boolean; items: { place: number; day: number; time: number }[]; order: number[]; options: number[][] }
  | { kind: 'change'; cols: number; rows: number; showMs: number; before: number[]; after: number[]; target: number; ctype: 'new' | 'gone' | 'swap' }

/** 약속 option code: day*8 + time (time ignored in day-only rounds) */
export const apptCode = (day: number, time: number) => day * 8 + time
/** index of the correct option for question q of a names / appt round */
export function answerOf(r: Round, q: number): number {
  if (r.kind === 'names') return r.options[q].indexOf(r.people[r.order[q]].name)
  if (r.kind === 'appt') {
    const it = r.items[r.order[q]]
    return r.options[q].indexOf(r.time ? apptCode(it.day, it.time) : apptCode(it.day, 0))
  }
  return -1
}

function shuffle<T>(rng: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function pickDistinct(rng: Rng, n: number, k: number): number[] {
  return shuffle(rng, Array.from({ length: n }, (_, i) => i)).slice(0, k)
}

function walk(rng: Rng, size: number, len: number): number[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const path = [rng.int(size * size)]
    const seen = new Set(path)
    while (path.length <= len) {
      const cur = path[path.length - 1]
      const r = Math.floor(cur / size), c = cur % size
      const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < size && x >= 0 && x < size).map(([y, x]) => y * size + x).filter((k) => !seen.has(k))
      if (!nb.length) break
      const nx = nb[rng.int(nb.length)]
      path.push(nx)
      seen.add(nx)
    }
    if (path.length === len + 1) return path
  }
  // fallback (never expected): snake row by row
  return Array.from({ length: len + 1 }, (_, i) => i)
}

export function makeRound(rng: Rng, s: RoundSpec): Round {
  switch (s.kind) {
    case 'where': {
      const items = pickDistinct(rng, HOME_ITEMS.length, s.items)
      const cells = pickDistinct(rng, s.cols * s.rows, s.items)
      return { kind: 'where', cols: s.cols, rows: s.rows, showMs: s.showMs, items: items.map((item, i) => ({ item, cell: cells[i] })), order: shuffle(rng, items.map((_, i) => i)) }
    }
    case 'seq': {
      const n = s.cols * s.rows
      const seq: number[] = []
      for (let i = 0; i < s.len; i++) {
        let v = rng.int(n)
        if (i > 0 && v === seq[i - 1]) v = (v + 1 + rng.int(n - 1)) % n
        seq.push(v)
      }
      return { kind: 'seq', cols: s.cols, rows: s.rows, intervalMs: s.intervalMs, seq }
    }
    case 'digits': {
      const digits: number[] = []
      for (let i = 0; i < s.len; i++) {
        let v = rng.int(10)
        // avoid three equal digits in a row (too easy) — deterministic re-roll
        if (i >= 2 && v === digits[i - 1] && v === digits[i - 2]) v = (v + 1 + rng.int(9)) % 10
        digits.push(v)
      }
      return { kind: 'digits', showMs: s.showMs, digits }
    }
    case 'pairs': {
      const faces = pickDistinct(rng, CARD_FACES.length, s.pairs)
      return { kind: 'pairs', cols: s.cols, rows: s.rows, previewMs: s.previewMs, tries: s.tries, cards: shuffle(rng, [...faces, ...faces]) }
    }
    case 'path':
      return { kind: 'path', size: s.size, stepMs: s.stepMs, path: walk(rng, s.size, s.len) }
    case 'shop': {
      const pick = pickDistinct(rng, GOODS.length, s.goods)
      return { kind: 'shop', cols: s.cols, showMs: s.showMs, list: pick.slice(0, s.items), goods: shuffle(rng, pick.slice()) }
    }
    case 'names': {
      const faces = pickDistinct(rng, FACE_COUNT, s.people)
      const names = pickDistinct(rng, NAMES.length, NAMES.length)
      const people = faces.map((face, i) => ({ face, name: names[i] }))
      const order = shuffle(rng, people.map((_, i) => i))
      const options = order.map((pi) => {
        const right = people[pi].name
        const others = shuffle(rng, people.filter((_, k) => k !== pi).map((p) => p.name))
        const pool = names.slice(s.people) // names nobody in this round has
        const opts = [right, ...others.slice(0, 2)]
        let k = rng.int(pool.length)
        while (opts.length < 4) {
          const v = pool[k % pool.length]
          if (!opts.includes(v)) opts.push(v)
          k++
        }
        return shuffle(rng, opts)
      })
      return { kind: 'names', showMs: s.showMs, people, order, options }
    }
    case 'appt': {
      const places = pickDistinct(rng, PLACES.length, s.items)
      const days = pickDistinct(rng, DAYS.length, s.items)
      const items = places.map((place, i) => ({ place, day: days[i], time: rng.int(TIMES.length) }))
      const order = shuffle(rng, items.map((_, i) => i))
      const options = order.map((ii) => {
        const it = items[ii]
        const right = s.time ? apptCode(it.day, it.time) : apptCode(it.day, 0)
        const opts = [right]
        const add = (v: number) => { if (!opts.includes(v) && opts.length < 4) opts.push(v) }
        // the other appointments' answers are the most tempting mistakes
        for (const o of shuffle(rng, items.filter((_, k) => k !== ii))) add(s.time ? apptCode(o.day, o.time) : apptCode(o.day, 0))
        if (s.time) {
          add(apptCode(it.day, (it.time + 1 + rng.int(TIMES.length - 1)) % TIMES.length))
          add(apptCode((it.day + 1 + rng.int(6)) % 7, it.time))
        }
        let guard = 0
        while (opts.length < 4 && guard++ < 100) add(s.time ? apptCode(rng.int(7), rng.int(TIMES.length)) : apptCode(rng.int(7), 0))
        return shuffle(rng, opts.slice(0, 4))
      })
      return { kind: 'appt', showMs: s.showMs, time: s.time, items, order, options }
    }
    case 'change': {
      const n = s.cols * s.rows
      const cells = pickDistinct(rng, n, s.objects)
      const objs = pickDistinct(rng, LIVING_ITEMS.length, Math.min(LIVING_ITEMS.length, s.objects + 1))
      const before = Array.from({ length: n }, () => -1)
      cells.forEach((cell, i) => (before[cell] = objs[i]))
      const after = before.slice()
      const types: ('new' | 'gone' | 'swap')[] = s.objects < n ? ['new', 'gone', 'swap'] : ['gone', 'swap']
      const ctype = types[rng.int(types.length)]
      const spare = objs[s.objects] // an object that is not in the room
      let target: number
      if (ctype === 'new') {
        const empty = before.map((v, i) => (v < 0 ? i : -1)).filter((i) => i >= 0)
        target = empty[rng.int(empty.length)]
        after[target] = spare
      } else {
        target = cells[rng.int(cells.length)]
        after[target] = ctype === 'gone' ? -1 : spare
      }
      return { kind: 'change', cols: s.cols, rows: s.rows, showMs: s.showMs, before, after, target, ctype }
    }
  }
}

export function generateRounds(seed: number, stage: number): Round[] {
  const def = stageDef(stage)
  const rng = new Rng(seedToState((seed ^ Math.imul(stage + 1, 0x9e3779b1)) >>> 0))
  return def.rounds.map((s) => makeRound(rng, s))
}

/** how long the game itself shows things (memorise phases) — lower bound for a real play */
export function displayMs(rounds: Round[]): number {
  let t = 0
  for (const r of rounds) {
    if (r.kind === 'where') t += r.showMs
    else if (r.kind === 'seq') t += r.seq.length * r.intervalMs
    else if (r.kind === 'digits') t += r.showMs
    else if (r.kind === 'pairs') t += r.previewMs
    else if (r.kind === 'path') t += r.path.length * r.stepMs
    else if (r.kind === 'change') t += r.showMs + CHANGE_BLANK_MS
    else t += r.showMs
  }
  return t
}

/* ------------------------------------------------------------------- run */
export type EventType = 'ok' | 'bad' | 'step' | 'flip' | 'match' | 'miss' | 'roundOk' | 'roundFail'
export interface InputEvent {
  type: EventType
  points: number
  done: boolean
  heartLost?: boolean
  /** where: the cell that was correct; seq/path: expected cell; digits: per-position correctness */
  expect?: number
  marks?: boolean[]
  pair?: [number, number]
  bonus?: number
}

export interface KindStat {
  units: number
  correct: number
}
export interface MemMetrics {
  accuracy: number
  units: number
  correct: number
  memIndex: number
  kinds: Partial<Record<Kind, KindStat>>
  spanSeq: number
  spanDigits: number
  spanPath: number
  pairsTries: number
  pairsMatched: number
  maxCombo: number
  heartsLeft: number
  heartBonus: number
}

export class MemRun {
  score = 0
  hearts = START_HEARTS
  combo = 0
  maxCombo = 0
  ri = 0
  finished = false
  heartBonus = 0
  responses: [number[], number][] = []
  kinds: Partial<Record<Kind, KindStat>> = {}
  spanSeq = 0
  spanDigits = 0
  spanPath = 0
  pairsTries = 0
  pairsMatched = 0
  // per-round state
  pos = 0
  taps: number[] = []
  roundDone = false
  buf: number[] = []
  open = -1
  matched = new Set<number>()
  triesUsed = 0
  picked = new Set<number>()

  constructor(public stage: number, public rounds: Round[]) {}

  get round(): Round {
    return this.rounds[this.ri]
  }
  private mult() {
    return 1 + Math.min(this.combo, MAX_COMBO_STEPS) * 0.05
  }
  private stat(k: Kind, ok: boolean) {
    const s = (this.kinds[k] ||= { units: 0, correct: 0 })
    s.units++
    if (ok) s.correct++
  }
  private gain(base: number): number {
    const p = Math.round(base * this.mult())
    this.combo++
    this.maxCombo = Math.max(this.maxCombo, this.combo)
    this.score += p
    return p
  }
  private miss(partial = 0): { points: number; heartLost: boolean } {
    this.combo = 0
    this.score += partial
    let heartLost = false
    if (this.hearts > 0) {
      this.hearts--
      heartLost = true
    } else {
      this.score = Math.max(0, this.score - DEAD_PENALTY)
      return { points: partial - DEAD_PENALTY, heartLost }
    }
    return { points: partial, heartLost }
  }

  /** Feeds one tap of the current round. Returns null for an impossible input (replay → invalid). */
  input(v: number): InputEvent | null {
    if (this.finished || this.roundDone || !Number.isInteger(v)) return null
    const r = this.round
    switch (r.kind) {
      case 'where': {
        if (v < 0 || v >= r.cols * r.rows) return null
        const expect = r.items[r.order[this.pos]].cell
        this.taps.push(v)
        this.pos++
        const done = (this.roundDone = this.pos >= r.items.length)
        if (v === expect) {
          this.stat('where', true)
          return { type: 'ok', points: this.gain(100), done, expect }
        }
        this.stat('where', false)
        const m = this.miss()
        return { type: 'bad', points: m.points, done, heartLost: m.heartLost, expect }
      }
      case 'seq':
      case 'path': {
        const max = r.kind === 'seq' ? r.cols * r.rows : r.size * r.size
        if (v < 0 || v >= max) return null
        const target = r.kind === 'seq' ? r.seq : r.path.slice(1)
        const expect = target[this.pos]
        this.taps.push(v)
        if (v === expect) {
          this.pos++
          if (this.pos < target.length) return { type: 'step', points: 0, done: false, expect }
          this.roundDone = true
          this.stat(r.kind, true)
          const L = target.length
          if (r.kind === 'seq') this.spanSeq = Math.max(this.spanSeq, L)
          else this.spanPath = Math.max(this.spanPath, L)
          return { type: 'roundOk', points: this.gain((r.kind === 'seq' ? 40 : 35) * L), done: true, expect }
        }
        this.roundDone = true
        this.stat(r.kind, false)
        const m = this.miss(10 * this.pos)
        return { type: 'roundFail', points: m.points, done: true, heartLost: m.heartLost, expect }
      }
      case 'digits': {
        if (v < 0 || v > 9) return null
        this.taps.push(v)
        this.buf.push(v)
        if (this.buf.length < r.digits.length) return { type: 'step', points: 0, done: false }
        this.roundDone = true
        const marks = r.digits.map((d, i) => d === this.buf[i])
        const c = marks.filter(Boolean).length
        if (c === r.digits.length) {
          this.stat('digits', true)
          this.spanDigits = Math.max(this.spanDigits, c)
          return { type: 'roundOk', points: this.gain(30 * c), done: true, marks }
        }
        this.stat('digits', false)
        const m = this.miss(10 * c)
        return { type: 'roundFail', points: m.points, done: true, heartLost: m.heartLost, marks }
      }
      case 'shop': {
        // tap goods (index into r.goods) in any order; as many picks as items on the list
        if (v < 0 || v >= r.goods.length || this.picked.has(v)) return null
        this.picked.add(v)
        this.taps.push(v)
        this.pos++
        const done = (this.roundDone = this.pos >= r.list.length)
        if (r.list.includes(r.goods[v])) {
          this.stat('shop', true)
          return { type: 'ok', points: this.gain(100), done }
        }
        this.stat('shop', false)
        const m = this.miss()
        return { type: 'bad', points: m.points, done, heartLost: m.heartLost }
      }
      case 'names':
      case 'appt': {
        // one multiple-choice answer (option index 0..3) per question
        if (v < 0 || v >= r.options[this.pos].length) return null
        const expect = answerOf(r, this.pos)
        this.taps.push(v)
        this.pos++
        const done = (this.roundDone = this.pos >= r.order.length)
        if (v === expect) {
          this.stat(r.kind, true)
          return { type: 'ok', points: this.gain(100), done, expect }
        }
        this.stat(r.kind, false)
        const m = this.miss()
        return { type: 'bad', points: m.points, done, heartLost: m.heartLost, expect }
      }
      case 'change': {
        if (v < 0 || v >= r.cols * r.rows) return null
        this.taps.push(v)
        this.roundDone = true
        if (v === r.target) {
          this.stat('change', true)
          return { type: 'roundOk', points: this.gain(150), done: true, expect: r.target }
        }
        this.stat('change', false)
        const m = this.miss()
        return { type: 'roundFail', points: m.points, done: true, heartLost: m.heartLost, expect: r.target }
      }
      case 'pairs': {
        if (v < 0 || v >= r.cards.length || this.matched.has(v) || v === this.open) return null
        this.taps.push(v)
        if (this.open < 0) {
          this.open = v
          return { type: 'flip', points: 0, done: false }
        }
        const a = this.open
        this.open = -1
        this.triesUsed++
        this.pairsTries++
        const ok = r.cards[a] === r.cards[v]
        this.stat('pairs', ok)
        if (ok) {
          this.matched.add(a)
          this.matched.add(v)
          this.pairsMatched++
          let points = this.gain(100)
          const all = this.matched.size === r.cards.length
          let bonus = 0
          if (all) {
            bonus = (r.tries - this.triesUsed) * 20
            this.score += bonus
            points += bonus
          }
          const done = (this.roundDone = all || this.triesUsed >= r.tries)
          return { type: 'match', points, done, pair: [a, v], bonus }
        }
        this.combo = 0
        const done = (this.roundDone = this.triesUsed >= r.tries)
        return { type: 'miss', points: 0, done, pair: [a, v] }
      }
    }
  }

  /** Closes the current round (after it is done) with the measured input time. */
  endRound(ms: number): boolean {
    if (this.finished || !this.roundDone) return false
    this.responses.push([this.taps, Math.max(0, Math.round(ms))])
    this.ri++
    this.pos = 0
    this.taps = []
    this.roundDone = false
    this.buf = []
    this.open = -1
    this.matched = new Set()
    this.triesUsed = 0
    this.picked = new Set()
    if (this.ri >= this.rounds.length) {
      this.finished = true
      this.heartBonus = this.hearts * HEART_BONUS
      this.score += this.heartBonus
    }
    return true
  }
}

export function metricsOf(run: MemRun): MemMetrics {
  let units = 0, correct = 0
  for (const k of KINDS) {
    const s = run.kinds[k]
    if (s) (units += s.units), (correct += s.correct)
  }
  const accuracy = units ? correct / units : 0
  return {
    accuracy,
    units,
    correct,
    memIndex: Math.round(accuracy * 100),
    kinds: run.kinds,
    spanSeq: run.spanSeq,
    spanDigits: run.spanDigits,
    spanPath: run.spanPath,
    pairsTries: run.pairsTries,
    pairsMatched: run.pairsMatched,
    maxCombo: run.maxCombo,
    heartsLeft: run.hearts,
    heartBonus: run.heartBonus,
  }
}

export interface ReplayResult {
  valid: boolean
  error?: string
  run?: MemRun
  metrics?: MemMetrics
}

/** Server-side re-scoring: regenerate rounds from the seed and replay every tap. */
export function replayMemory(seed: number, stage: number, responses: unknown): ReplayResult {
  const def = stageDef(stage)
  if (!def || (stage !== 0 && !def.available)) return { valid: false, error: 'invalid_stage' }
  const rounds = generateRounds(seed, stage)
  if (!Array.isArray(responses) || responses.length !== rounds.length) return { valid: false, error: 'bad_length' }
  const run = new MemRun(stage, rounds)
  for (const resp of responses) {
    if (!Array.isArray(resp) || resp.length !== 2) return { valid: false, error: 'bad_shape' }
    const [taps, ms] = resp
    if (!Array.isArray(taps) || taps.length > 80 || !Number.isInteger(ms) || ms < 0 || ms > 600000) return { valid: false, error: 'bad_shape' }
    for (const v of taps) {
      if (run.roundDone) return { valid: false, error: 'extra_taps' }
      if (!run.input(v as number)) return { valid: false, error: 'invalid_input' }
    }
    if (!run.endRound(ms)) return { valid: false, error: 'round_incomplete' }
  }
  if (!run.finished) return { valid: false, error: 'not_finished' }
  return { valid: true, run, metrics: metricsOf(run) }
}

/** perfect play for a set of rounds (used by tests, calibration and the max-score display) */
export function perfectTaps(r: Round): number[] {
  if (r.kind === 'where') return r.order.map((i) => r.items[i].cell)
  if (r.kind === 'seq') return r.seq.slice()
  if (r.kind === 'path') return r.path.slice(1)
  if (r.kind === 'digits') return r.digits.slice()
  if (r.kind === 'shop') return r.list.map((g) => r.goods.indexOf(g))
  if (r.kind === 'names' || r.kind === 'appt') return r.order.map((_, q) => answerOf(r, q))
  if (r.kind === 'change') return [r.target]
  const taps: number[] = []
  const used = new Set<number>()
  for (let i = 0; i < r.cards.length; i++) {
    if (used.has(i)) continue
    const j = r.cards.findIndex((f, k) => k !== i && f === r.cards[i] && !used.has(k))
    used.add(i), used.add(j)
    taps.push(i, j)
  }
  return taps
}

export function starsFor(score: number, t: { pass: number; s2: number; s3: number }): number {
  return score >= t.s3 ? 3 : score >= t.s2 ? 2 : score >= t.pass ? 1 : 0
}
export function xpForMemory(score: number, stars: number, firstClear: boolean): number {
  return Math.round(score / 100) + stars * 5 + (firstClear ? 20 : 0)
}
