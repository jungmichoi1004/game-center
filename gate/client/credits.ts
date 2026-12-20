// v29 크레딧 쓰기·지혜의 등불(원본 지시서 §37)
//   직접 풀기 무료 · 1단계 힌트 5 · 2단계 힌트 10 · 친구에게 묻기 무료 · 문제 바꾸기 15 · 오답은 크레딧 대신 시간
//   v33 아바타 기념사진: 첫 장 무료, 그다음부터 한 장에 50 (v37: 100 → 50)
//   지혜의 등불이 있으면 힌트 하나를 크레딧 없이 본다. 처음에 2개, 여정을 마칠 때마다 1개(최대 5개).
//   크레딧이 없어도 친구에게 묻거나, 앉아 숨 고른 뒤 보충 학습으로 새 물음을 받아 계속 갈 수 있다.
// 쓴 기록은 기기에 먼저 담고(net.ts 가 서버로 보냄), 서버는 남은 크레딧을 다시 확인해 장부에 적는다.
import { getMe, pendingCredit, sendSpend, pendingSpend } from './net'
import { ITEM_INFO } from './items'

export const COST = { hint1: 5, hint2: 10, swap: 15, selfie: 50 } as const
export type SpendKind = keyof typeof COST
const CKEY = 'gow.credits', SPENT = 'gow.spent', LAMPS = 'gow.lamps'
const MAX_LAMPS = 5, START_LAMPS = 2

const localCredit = () => +(localStorage.getItem(CKEY) || 0)
const localSpent = () => +(localStorage.getItem(SPENT) || 0)
export function addCredit(n: number) { if (n > 0) localStorage.setItem(CKEY, String(localCredit() + n)) }
/** 서버에 기록이 있으면 서버 합계 + 아직 못 보낸 여정 − 아직 못 보낸 쓰기, 없으면 이 기기 합계 − 이 기기에서 쓴 것 */
export function totalCredit() {
  const m = getMe()
  if (!m) return Math.max(0, localCredit() - localSpent())
  return Math.max(0, m.credits + pendingCredit(j => j.lotus + (j.items.golden ?? 0) * ITEM_INFO.golden.credit + (j.items.gem ?? 0) * ITEM_INFO.gem.credit) - pendingSpend())
}
/** 크레딧 쓰기. 모자라면 false(아무것도 바뀌지 않음) */
export function spend(kind: SpendKind, qid: string): boolean {
  const cost = COST[kind]
  if (totalCredit() < cost) return false
  localStorage.setItem(SPENT, String(localSpent() + cost))
  sendSpend({ kind, cost, qid })
  return true
}

export function lamps(): number {
  const v = localStorage.getItem(LAMPS)
  return v === null ? START_LAMPS : Math.max(0, +v || 0)
}
export function useLamp(): boolean {
  const n = lamps(); if (n <= 0) return false
  localStorage.setItem(LAMPS, String(n - 1)); return true
}
/** 여정을 마치면 등불 하나(최대 5) */
export function giftLamp() { localStorage.setItem(LAMPS, String(Math.min(MAX_LAMPS, lamps() + 1))) }
