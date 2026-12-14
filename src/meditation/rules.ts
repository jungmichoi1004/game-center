/** 포켓명상 — 서버가 쓰는 순수 규칙 (시험하기 쉽게 따로 둠). */
import type { Program } from './programs'

/** 출석이 이 시간 안에 없으면 방에서 나간 것으로 본다 */
export const PRESENCE_TTL_MS = 15_000
/** 5초마다 「나 여기 있어요」 */
export const BEAT_MS = 5_000
/** 한 화면 최대 인원 */
export const MAX_FACES = 12

/**
 * 완료 판정 (서버): 함께한 시간이 한 판 길이의 95% − 5초 이상이고,
 * 출석 횟수가 (함께한 초 / 5) 의 60% 이상일 때.
 */
export function isCompleted(p: Program, sec: number, beats: number): boolean {
  if (sec * 1000 < p.totalMs * 0.95 - 5000) return false
  return beats >= (sec / 5) * 0.6
}

/** 실제로 함께한 초 = min(지금, 마지막 출석+5초) − 시작 (음수면 0) */
export function togetherSec(startedAt: number, lastBeat: number, now: number): number {
  return Math.max(0, Math.floor((Math.min(now, lastBeat + 5000) - startedAt) / 1000))
}

const DAY = 86400000
const dayNum = (d: string) => Date.parse(d + 'T00:00:00Z') / DAY

/**
 * 연속 일수: 완료한 판이 있는 KST 날짜가 오늘(또는 어제)부터 끊김 없이 이어진 수.
 * days 는 'YYYY-MM-DD' (중복 가능).
 */
export function streakFromDays(days: string[], today: string): number {
  const set = new Set(days.map(dayNum))
  let cur = dayNum(today)
  if (!set.has(cur)) cur -= 1 // 오늘 아직 안 했어도 어제까지 이어졌으면 유지
  let n = 0
  while (set.has(cur)) {
    n++
    cur -= 1
  }
  return n
}
