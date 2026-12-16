/**
 * Personal level / XP rules and daily mission catalogue. Shared by client
 * (display) and server (authoritative awarding). Never affects game scoring
 * or block generation.
 */
export interface GameSummary {
  score: number
  cellsPlaced: number
  linesCleared: number
  blocksCleared: number
  maxCombo: number
  perfectClears: number
  isBest: boolean
}

export function xpForGame(g: GameSummary): number {
  const xp =
    10 + // game completion
    Math.floor(g.cellsPlaced / 4) +
    g.linesCleared * 3 +
    Math.max(0, g.maxCombo - 1) * 5 +
    g.perfectClears * 25 +
    (g.isBest ? 30 : 0)
  return Math.min(xp, 600)
}

/** XP needed to go from level L to L+1. */
export function xpToNext(level: number): number {
  return 100 + (level - 1) * 40 + Math.floor(Math.pow(level - 1, 1.6) * 6)
}

export function levelFromXp(totalXp: number): { level: number; into: number; need: number } {
  let level = 1
  let rest = totalXp
  while (rest >= xpToNext(level) && level < 999) {
    rest -= xpToNext(level)
    level++
  }
  return { level, into: rest, need: xpToNext(level) }
}

export function tierFor(level: number): string {
  if (level <= 5) return 'BEGINNER'
  if (level <= 10) return 'STARTER'
  if (level <= 20) return 'PLAYER'
  if (level <= 30) return 'ADVANCED'
  if (level <= 50) return 'EXPERT'
  return 'MASTER'
}

export interface MissionDef {
  id: string
  title: string
  target: number
  reward: number // test credits
  metric: 'games' | 'bestScoreInGame' | 'maxCombo' | 'blocksCleared' | 'newBest' | 'linesCleared'
}

/** Pool of daily missions; three are chosen per day deterministically by date. */
export const MISSION_POOL: MissionDef[] = [
  { id: 'first_game', title: '오늘 첫 훈련 완료', target: 1, reward: 10, metric: 'games' },
  { id: 'score_1000', title: '한 번의 훈련에서 1,000점 달성', target: 1000, reward: 15, metric: 'bestScoreInGame' },
  { id: 'score_3000', title: '한 번의 훈련에서 3,000점 달성', target: 3000, reward: 25, metric: 'bestScoreInGame' },
  { id: 'combo_3', title: 'COMBO 3 달성', target: 3, reward: 15, metric: 'maxCombo' },
  { id: 'combo_5', title: 'COMBO 5 달성', target: 5, reward: 25, metric: 'maxCombo' },
  { id: 'blocks_100', title: '블록 100개 제거', target: 100, reward: 15, metric: 'blocksCleared' },
  { id: 'lines_20', title: '줄 20개 제거', target: 20, reward: 15, metric: 'linesCleared' },
  { id: 'games_3', title: '훈련 3회 완료', target: 3, reward: 15, metric: 'games' },
  { id: 'new_best', title: '개인 최고 기록 갱신', target: 1, reward: 20, metric: 'newBest' },
]

/** KST date string YYYY-MM-DD for a timestamp (ms). */
export function kstDate(ts: number): string {
  return new Date(ts + 9 * 3600 * 1000).toISOString().slice(0, 10)
}

/** ISO-week key in KST, e.g. 2026-W50 (week starts Monday 00:00 KST). */
export function kstWeek(ts: number): string {
  const d = new Date(ts + 9 * 3600 * 1000)
  const day = (d.getUTCDay() + 6) % 7
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3))
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
  const week = 1 + Math.floor((thursday.getTime() - yearStart.getTime()) / (7 * 86400000))
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function kstMonth(ts: number): string {
  return kstDate(ts).slice(0, 7)
}

function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function missionsForDate(date: string): MissionDef[] {
  // always include "first game", then two others picked by date hash
  const others = MISSION_POOL.filter((m) => m.id !== 'first_game')
  let h = hashStr(date)
  const a = others[h % others.length]
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0
  let b = others[h % others.length]
  if (b.id === a.id || b.metric === a.metric) b = others[(others.indexOf(a) + 3) % others.length]
  return [MISSION_POOL[0], a, b]
}

/** Seed for the shared daily challenge – same for every player on a KST date. */
export function dailySeed(date: string): number {
  return hashStr('brain-touch-daily:' + date)
}

export const LEVEL_UP_REWARD = 20
export const NEW_BEST_REWARD = 10
