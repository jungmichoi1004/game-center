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
import { learnedConcepts, learnLog } from './learnlog'

export interface Ref { t: string; check?: boolean }
export interface Question {
  id: string; concept: string; field: string; level: number; q: string
  choices: string[]; answer: number; hints: string[]; explain: string; refs: Ref[]
  status: string; version: number
}
export interface Shown { q: Question; choices: string[]; answer: number; order: number[] }

const SEEN = 'gow.seen', REPORTS = 'gow.reports', STATS = 'gow.qstats'
const LIVE = new Set(['ai_verified', 'expert_reviewed'])
// v26 세계마다 문제 파일 하나(content/w1~w10.json). 지금 걷는 세계의 문제에서 고른다
const FILES = [w1, w2, w3, w4, w5, w6, w7, w8, w9, w10]
const banks = FILES.map(f => (f.questions as Question[]).filter(q => LIVE.has(q.status)))
export let BANK: Question[] = banks[0]
/** 지금 세계의 이름·제1관문 이름(gateui 가 읽는다) */
export const WORLD1 = { name: w1.name, gate: w1.gate, keeper: '도인' }
export function useWorldBank(n: number) {
  const f = FILES[n - 1] ?? w1
  BANK = banks[n - 1] ?? banks[0]; WORLD1.name = f.name; WORLD1.gate = f.gate
}

const load = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') as T } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 저장 공간 부족 등 무시 */ } }

/** 안 본 문제 중에서, 처음 몇 번은 쉬운 문제(1단계)가 더 자주 나오게 고른다 */
/** v28 길에서 배운 개념의 응용 문제를 섞는 비율(원본 지시서 §26 예: 일반 60 · 배운 개념 25 · 오답 복습 15).
 *  방금(한 시간 안) 배운 가르침이 있고 아직 그 개념 문제를 안 만났으면 꼭 한 번 낸다 */
export const LINK_RATE = 0.25
const LINKED = 'gow.learn.linked'
export function pickQuestion(exclude?: string, rnd = Math.random): Question {
  let seen = load<string[]>(SEEN, [])
  const linked = learnedConcepts()
  if (linked.size) {
    const last = learnLog().slice(-1)[0], lastAt = last ? Date.parse(last.at) : 0
    const fresh = Date.now() - lastAt < 3600e3 && load<number>(LINKED, 0) < lastAt
    if (fresh || rnd() < LINK_RATE) {
      // 지금 세계 문제 → 다른 세계 문제 순으로, 배운 개념과 같은 개념의 안 본 문제
      const fit = (q: Question) => linked.has(q.concept) && !seen.includes(q.id) && q.id !== exclude
      const here = BANK.filter(fit), all = banks.flat().filter(fit)
      const pool = here.length ? here : all
      if (pool.length) { if (fresh) save(LINKED, Date.now()); return pool[Math.floor(rnd() * pool.length)] }
    }
  }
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
export function present(q: Question, rnd = Math.random): Shown {
  const order = q.choices.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  return { q, order, choices: order.map(i => q.choices[i]), answer: order.indexOf(q.answer) }
}

/** 문제별 기록(정답률 살피기용, 지금은 이 기기에만 저장) */
/** v20 이번 여정에서 푼 문제(여정 마칠 때 서버로 함께 보냄) */
export const journeyQuiz: { id: string; ok: boolean; tries: number; hints: number }[] = []
export function record(id: string, correct: boolean, tries: number, hints: number) {
  journeyQuiz.push({ id, ok: correct, tries, hints })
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
