// v29 서버가 읽는 문제 원문(친구에게 묻기 페이지·관리자 검수용). 게임과 같은 content/*.json 을 빌드 때 함께 묶는다.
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
import bank from '../content/bank.json'

export interface SQ {
  id: string; field: string; level: number; q: string; choices: string[]; answer: number | number[] | null
  type?: 'choice' | 'ox' | 'multi' | 'order'; explain: string; why?: string[]; refs: { t: string }[]; status: string; version: number; topic?: string; concept: string
}
export const WORLD_FILES = [w1, w2, w3, w4, w5, w6, w7, w8, w9, w10] as { name: string; gate: string; questions: SQ[] }[]
export const QUESTIONS = new Map<string, SQ>()
for (const f of WORLD_FILES) for (const q of f.questions) QUESTIONS.set(q.id, q)
for (const q of (bank as unknown as { questions: SQ[] }).questions) QUESTIONS.set(q.id, q)
export const typeOf = (q: SQ) => q.type ?? 'choice'
/** 정답(보이는 차례 기준). choice·ox → [자리], multi → 자리들(오름차순), order → 바른 차례의 자리들 */
export function shownAnswer(q: SQ, ord: number[]): number[] {
  const t = typeOf(q)
  if (t === 'multi') return (q.answer as number[]).map(i => ord.indexOf(i)).sort((a, b) => a - b)
  if (t === 'order') return q.choices.map((_, k) => ord.indexOf(k))
  return [ord.indexOf(q.answer as number)]
}
