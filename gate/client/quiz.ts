// 관문 물음: 문제 고르기(같은 문제 반복 피하기·쉬운 문제 우선) + 보기 섞기 + 신고 저장.
// 문제 파일은 content/w*.json — 정답은 파일 안에서 항상 0번이므로 반드시 섞어서 보여준다.
import w1 from '../content/w1.json'
import w2 from '../content/w2.json'
import w3 from '../content/w3.json'
import w4 from '../content/w4.json'
import w5 from '../content/w5.json'
import w6 from '../content/w6.json'
import w7 from '../content/w7.json'
import w8 from '../content/w8.json'
import w9 from '../content/w9.json'
import w10 from '../content/w10.json'
import bankFile from '../content/bank.json'
import { learnedConcepts, learnLog } from './learnlog'

export interface Ref { t: string; check?: boolean }
/** v29 문제 유형(원본 지시서 §31): 4·5지선다 / 참·거짓 / 복수 정답 / 순서 배열 */
export type QType = 'choice' | 'ox' | 'multi' | 'order'
export interface Question {
  id: string; concept: string; field: string; level: number; q: string
  choices: string[]; answer: number | number[] | null; hints: string[]; explain: string; refs: Ref[]
  status: string; version: number
  type?: QType; topic?: string
  /** v31 가르침 물음을 은행에 옮긴 것이면 원래 가르침 id */
  teaching?: string
  /** 보기마다 「왜 아닌가」(정답 자리는 빈 글) */
  why?: string[]
}
/** 화면에 보이는 꼴. choice·ox: answer = 보이는 정답 자리. multi: answers = 보이는 정답 자리들. order: answers = 바른 차례의 보이는 자리 */
export interface Shown { q: Question; choices: string[]; answer: number; answers: number[]; order: number[]; type: QType }

const SEEN = 'gow.seen', REPORTS = 'gow.reports', STATS = 'gow.qstats'
const LIVE = new Set(['ai_verified', 'expert_reviewed'])
const qs = new URLSearchParams(location.search)
/** v29 검수 전(ai_draft) 문제를 낼까: 미리보기 주소(claude)나 ?drafts=1 에서만. 운영에서는 관리자가 승인한 것만 나온다(§33) */
export const DRAFTS = qs.get('drafts') === '1' || (qs.get('drafts') !== '0' && /claudeusercontent|claude\.ai|claude\.site/.test(location.hostname))
/** 관리자 페이지에서 바꾼 검수 상태(서버가 있을 때 받아 옴) — 파일의 status 보다 앞선다 */
let review: Record<string, string> = {}
const statusOf = (q: Question) => review[q.id] ?? q.status
const isLive = (q: Question) => LIVE.has(statusOf(q)) || (DRAFTS && statusOf(q) === 'ai_draft')
export const isDraft = (q: Question) => !LIVE.has(statusOf(q))
// v26 세계마다 문제 파일 하나(content/w1~w10.json). 지금 걷는 세계의 문제에서 고른다
const FILES = [w1, w2, w3, w4, w5, w6, w7, w8, w9, w10]
/** v29 전문 문제 은행(content/bank.json): 세계가 깊어질수록 높은 난이도가 섞인다 */
export const BANK_ALL = bankFile.questions as unknown as Question[]
export const ALL_QUESTIONS: Question[] = [...FILES.flatMap(f => f.questions as Question[]), ...BANK_ALL]
/** 세계별로 낼 난이도(1 입문 · 2 초급 · 3 중급 · 4 고급 · 5 심화) */
export const LEVELS: number[][] = [[1, 2, 3], [1, 2, 3], [2, 3], [2, 3, 4], [2, 3, 4], [3, 4], [3, 4, 5], [3, 4, 5], [3, 4, 5], [4, 5]]
/** 세계별로 은행 문제가 나올 비율(나머지는 그 세계 문제) */
export const BANK_SHARE = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65]
let banks: Question[][] = [], bankPool: Question[][] = []
function rebuild() {
  banks = FILES.map(f => (f.questions as Question[]).filter(isLive))
  bankPool = LEVELS.map(lv => BANK_ALL.filter(q => isLive(q) && lv.includes(q.level)))
}
rebuild()
export let BANK: Question[] = banks[0]
let worldN = 1
/** 지금 세계의 이름·제1관문 이름(gateui 가 읽는다) */
export const WORLD1 = { name: w1.name, gate: w1.gate, keeper: '도인' }
export function useWorldBank(n: number) {
  const f = FILES[n - 1] ?? w1
  worldN = FILES[n - 1] ? n : 1
  BANK = banks[worldN - 1]; WORLD1.name = f.name; WORLD1.gate = f.gate
}
/** v29 서버의 검수 상태 반영(관리자가 승인·뺀 문제) */
export function applyReview(map: Record<string, string>) { review = { ...map }; rebuild(); BANK = banks[worldN - 1] }

const load = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') as T } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 저장 공간 부족 등 무시 */ } }

/** 안 본 문제 중에서, 처음 몇 번은 쉬운 문제(1단계)가 더 자주 나오게 고른다 */
/** v28 길에서 배운 개념의 응용 문제를 섞는 비율(원본 지시서 §26 예: 일반 60 · 배운 개념 25 · 오답 복습 15).
 *  방금(한 시간 안) 배운 가르침이 있고 아직 그 개념 문제를 안 만났으면 꼭 한 번 낸다 */
export const LINK_RATE = 0.25
const LINKED = 'gow.learn.linked'
/** 시험용: 다음 물음을 이 문제로(window.__quiz.forceNext) */
let forced: string | null = null
export function forceNext(id: string | null) { forced = id }
/** v30 지혜 경주: 모두에게 같은 차례로 내는 물음(경주 중에는 개인 학습 기록을 섞지 않는다 §26) */
let raceNext: (() => Question | null) | null = null
export function setRaceDeck(f: (() => Question | null) | null) { raceNext = f }
/** v30 경주 물음 묶음: 그 세계의 가장 쉬운 난이도 하나(모자라면 다음 난이도까지), 풀이 시간이 비슷한 4지선다·참거짓만 */
export function racePool(world: number): Question[] {
  const n = Math.max(1, Math.min(FILES.length, world)), lv = LEVELS[n - 1]
  const all = [...banks[n - 1], ...BANK_ALL.filter(isLive)].filter(q => typeOf(q) === 'choice' || typeOf(q) === 'ox')
  for (let k = 1; k <= lv.length; k++) {
    const pool = all.filter(q => lv.slice(0, k).includes(q.level))
    if (pool.length >= 6 || k === lv.length) return pool.length ? pool.sort((a, b) => a.id < b.id ? -1 : 1) : all.sort((a, b) => a.id < b.id ? -1 : 1)
  }
  return all
}
/** v32 공동 지혜의 문: 한 분야(불교·명상·뇌과학)의 4지선다·참거짓, 그 세계 난이도까지 */
export function coopPool(field: string, world: number): Question[] {
  const lv = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, world - 1))]
  const all = ALL_QUESTIONS.filter(q => isLive(q) && q.field === field && (typeOf(q) === 'choice' || typeOf(q) === 'ox'))
  const fit = all.filter(q => q.level <= lv[lv.length - 1])
  return (fit.length >= 3 ? fit : all).sort((a, b) => a.id < b.id ? -1 : 1)
}
/** v31 오답 복습(원본 지시서 §26 「과거 오답 개념 복습 문제 15%」, §45 「틀렸던 문제 다시 공부」) */
export const REVIEW_RATE = 0.15
const REVIEWED = 'gow.reviewed'
type Stat = { n: number; ok: number; tries: number; hints: number }
/** 한 번이라도 틀린 적 있는 물음(아직 복습으로 풀어 내지 않은 것), 최근 것 먼저 */
export function wrongList(): Question[] {
  const st = load<Record<string, Stat>>(STATS, {}), done = load<Record<string, string>>(REVIEWED, {})
  const ids = Object.keys(st).filter(id => (st[id].tries > st[id].n || st[id].ok < st[id].n) && !done[id])
  return ids.reverse().map(id => ALL_QUESTIONS.find(q => q.id === id)).filter((q): q is Question => !!q)
}
/** 복습으로 같은 개념의 새 물음을 맞히면 그 오답은 「복습 마침」 */
export function markReviewed(id: string) { const d = load<Record<string, string>>(REVIEWED, {}); d[id] = new Date().toISOString(); save(REVIEWED, d) }
export const reviewedCount = () => Object.keys(load<Record<string, string>>(REVIEWED, {})).length
/** 같은 개념의 다른 물음(안 본 것 먼저) — 없으면 같은 분야의 다른 물음 */
export function sameConcept(q: Question, rnd = Math.random): Question | null {
  const seen = load<string[]>(SEEN, [])
  const live = ALL_QUESTIONS.filter(x => isLive(x) && x.id !== q.id)
  const pools = [live.filter(x => x.concept === q.concept && !seen.includes(x.id)), live.filter(x => x.concept === q.concept),
    live.filter(x => x.field === q.field && x.topic && x.topic === q.topic), live.filter(x => x.field === q.field && !seen.includes(x.id))]
  for (const p of pools) if (p.length) return p[Math.floor(rnd() * p.length)]
  return null
}
/** 문제별 기록 읽기(수행일지 정답률·분야별 현황) */
export const stats = () => load<Record<string, Stat>>(STATS, {})
export function pickQuestion(exclude?: string, rnd = Math.random): Question {
  if (forced) { const f = ALL_QUESTIONS.find(q => q.id === forced); forced = null; if (f) return f }
  if (raceNext) { const q = raceNext(); if (q) return q }
  let seen = load<string[]>(SEEN, [])
  // v31 지난 오답 개념의 새 물음(15%): 같은 문제는 다시 내지 않고 같은 개념의 다른 문제를 낸다
  const linked = learnedConcepts()
  const last = learnLog().slice(-1)[0], lastAt = last ? Date.parse(last.at) : 0
  const fresh = linked.size > 0 && Date.now() - lastAt < 3600e3 && load<number>(LINKED, 0) < lastAt
  // 이미 들은 가르침의 물음을 은행에서 그대로 다시 내지 않음(가르침 중에 풀었음)
  const heard = new Set(learnLog().map(e => e.t))
  if (!fresh && rnd() < REVIEW_RATE) {
    const wc = new Set(wrongList().map(q => q.concept)), wid = new Set(wrongList().map(q => q.id))
    const pool = [...BANK, ...bankPool[worldN - 1]].filter(q => wc.has(q.concept) && !wid.has(q.id) && !seen.includes(q.id) && q.id !== exclude)
    if (pool.length) return pool[Math.floor(rnd() * pool.length)]
  }
  if (linked.size) {
    if (fresh || rnd() < LINK_RATE) {
      // 지금 세계 문제 → 다른 세계 문제 순으로, 배운 개념과 같은 개념의 안 본 문제
      const fit = (q: Question) => linked.has(q.concept) && !seen.includes(q.id) && q.id !== exclude && !(q.teaching && heard.has(q.teaching))
      // v32 6단계 가르침(T12~)의 개념은 문제 은행에만 있는 것이 많아 은행까지 찾는다
      const here = BANK.filter(fit), all = [...banks.flat(), ...BANK_ALL.filter(isLive)].filter(fit)
      const pool = here.length ? here : all
      if (pool.length) { if (fresh) save(LINKED, Date.now()); return pool[Math.floor(rnd() * pool.length)] }
    }
  }
  // v29 전문 문제 은행: 세계마다 정한 비율로, 그 세계 난이도에 맞는 안 본 문제
  const extra = bankPool[worldN - 1].filter(q => !seen.includes(q.id) && q.id !== exclude)
  if (extra.length && rnd() < BANK_SHARE[worldN - 1]) return extra[Math.floor(rnd() * extra.length)]
  let pool = BANK.filter(q => !seen.includes(q.id) && q.id !== exclude)
  if (!pool.length) { seen = exclude ? [exclude] : []; save(SEEN, seen); pool = BANK.filter(q => q.id !== exclude) }
  const early = seen.length < 4
  const weight = (q: Question) => early ? [0, 4, 1.5, 0.4][q.level] ?? 1 : [0, 2, 2, 1.2][q.level] ?? 1
  const total = pool.reduce((s, q) => s + weight(q), 0)
  let r = rnd() * total
  for (const q of pool) { r -= weight(q); if (r <= 0) return q }
  return pool[pool.length - 1]
}
export function markSeen(id: string) {
  const seen = load<string[]>(SEEN, [])
  if (!seen.includes(id)) { seen.push(id); save(SEEN, seen) }
}

/** 보기 순서 섞기(Fisher–Yates). 정답 위치가 늘 같은 자리에 오지 않게 한다. */
export const typeOf = (q: Question): QType => q.type ?? 'choice'
export function present(q: Question, rnd = Math.random): Shown {
  const type = typeOf(q)
  const order = q.choices.map((_, i) => i)
  // 참·거짓은 「맞습니다 / 아닙니다」 자리를 그대로 둔다
  if (type !== 'ox') for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  const choices = order.map(i => q.choices[i])
  if (type === 'multi') { const a = (q.answer as number[]).map(i => order.indexOf(i)).sort((x, y) => x - y); return { q, order, choices, answer: a[0], answers: a, type } }
  if (type === 'order') { const a = q.choices.map((_, k) => order.indexOf(k)); return { q, order, choices, answer: a[0], answers: a, type } }
  const answer = order.indexOf(q.answer as number)
  return { q, order, choices, answer, answers: [answer], type }
}
/** 고른 답이 맞는가. choice·ox: 보이는 자리 하나, multi: 고른 자리들(순서 상관없음), order: 고른 차례 */
export function isRight(sh: Shown, pick: number | number[]): boolean {
  if (sh.type === 'multi') { const p = [...(pick as number[])].sort((x, y) => x - y); return p.length === sh.answers.length && p.every((v, i) => v === sh.answers[i]) }
  if (sh.type === 'order') { const p = pick as number[]; return p.length === sh.answers.length && p.every((v, i) => v === sh.answers[i]) }
  return pick === sh.answer
}
/** 원문 기준 정답 글(풀이 화면용) */
export function answerText(q: Question): string {
  const t = typeOf(q)
  if (t === 'multi') return (q.answer as number[]).map(i => q.choices[i]).join(' · ')
  if (t === 'order') return q.choices.join(' → ')
  return q.choices[q.answer as number]
}

/** 문제별 기록(정답률 살피기용, 지금은 이 기기에만 저장) */
/** v20 이번 여정에서 푼 문제(여정 마칠 때 서버로 함께 보냄) */
export const journeyQuiz: { id: string; ok: boolean; tries: number; hints: number; ms?: number }[] = []
export function record(id: string, correct: boolean, tries: number, hints: number, ms?: number) {
  journeyQuiz.push({ id, ok: correct, tries, hints, ...(ms ? { ms: Math.min(ms, 600000) } : {}) })
  const s = load<Record<string, { n: number; ok: number; tries: number; hints: number }>>(STATS, {})
  const r = s[id] ?? { n: 0, ok: 0, tries: 0, hints: 0 }
  r.n++; if (correct) r.ok++; r.tries += tries; r.hints += hints
  s[id] = r; save(STATS, s)
}

/** 「이 문제가 이상해요」 — 서버가 생기면 그대로 올려 보낼 수 있게 이 기기에 모아 둔다 */
export function report(sh: Shown, reason: string) {
  const list = load<unknown[]>(REPORTS, [])
  list.push({ id: sh.q.id, version: sh.q.version, reason, order: sh.order, at: new Date().toISOString() })
  save(REPORTS, list.slice(-100))
}
