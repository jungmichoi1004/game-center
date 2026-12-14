/**
 * 게임별 크레딧 보상 규칙 (지금 방식 그대로: 서버가 기록을 검증한 뒤 바로 지급).
 *
 *  - 모든 지급은 고유 ref 로 기록 → 같은 보상은 두 번 나가지 않는다 (재전송·재시도 안전)
 *  - 하루 한도(credits.ts CAPPED_REASONS)·1회 150 상한은 그대로 적용
 *  - 한도 때문에 못 받은 단계 보상은 ref 를 남기지 않으므로, 다음 날 다시 도전하면 받을 수 있다
 *
 * 보상 금액을 올리기 전에는 월드에 먼저 알린다 (config.ts 참고).
 */
import type { AuthUser } from './auth'
import type { ServerSettings } from './config'
import { creditBalance, grantBoth, worldNote } from './credits'
import { kstDate, levelFromXp } from '../engine/progression'

export type RewardGame = 'stroop' | 'memory' | 'bubble' | 'hidden'
export type RewardKind = 'stage_clear' | 'star_up' | 'milestone' | 'level_up' | 'daily_first' | 'daily_challenge' | 'best_record'

export interface RewardItem {
  kind: RewardKind
  /** 화면에 보여줄 말 (예: "3단계 첫 클리어") */
  reason: string
  amount: number
  world: ReturnType<typeof worldNote>
}

/** 단계 첫 클리어 */
export function stageClearReward(game: RewardGame, stage: number): number {
  switch (game) {
    case 'stroop':
      return stage <= 5 ? 10 : stage <= 10 ? 16 : 24
    case 'memory':
    case 'bubble':
      return stage <= 10 ? 5 : stage <= 20 ? 8 : 12
    case 'hidden':
      return stage <= 50 ? 3 : 4
  }
}

/** 별 승급 (n = 2 또는 3). 별 1개는 클리어 보상에 들어 있음. */
export function starReward(game: RewardGame, n: number): number {
  const t: Record<RewardGame, [number, number]> = { stroop: [5, 12], memory: [3, 5], bubble: [3, 5], hidden: [0, 2] }
  return n === 2 ? t[game][0] : n === 3 ? t[game][1] : 0
}

/** 마일스톤 단계 (처음 클리어했을 때 한 번) */
export function milestoneReward(game: RewardGame, stage: number): number {
  if (game === 'stroop') return ({ 5: 20, 10: 30, 15: 50 } as Record<number, number>)[stage] ?? 0
  if (game === 'memory' || game === 'bubble') return ({ 10: 20, 20: 30, 30: 50 } as Record<number, number>)[stage] ?? 0
  return stage > 0 && stage % 10 === 0 ? 10 : 0
}

export const DAILY_FIRST_REWARD = 10
export const DAILY_CHALLENGE_REWARD = 8

export const GAME_LABEL: Record<RewardGame, string> = { stroop: '색깔 맞히기', memory: '기억의 마을', bubble: '버블바다', hidden: '숨은그림' }

type Ctx = { env: any }

async function pay(c: Ctx, settings: ServerSettings, u: AuthUser, out: RewardItem[], kind: RewardKind, reason: string, amount: number, ledgerReason: string, ref: string, now: number) {
  if (amount <= 0) return
  const g = await grantBoth(c, settings, u, amount, ledgerReason, ref, now)
  if (g.granted > 0) out.push({ kind, reason, amount: g.granted, world: worldNote(g.world) })
}

/** 하루 첫 훈련 (아무 게임이든 검증된 기록이 제출되면 하루 한 번) */
export async function awardDailyFirst(c: Ctx, settings: ServerSettings, u: AuthUser, now: number): Promise<RewardItem | null> {
  const out: RewardItem[] = []
  await pay(c, settings, u, out, 'daily_first', '오늘의 첫 훈련', DAILY_FIRST_REWARD, 'daily_first', `daily:${u.id}:${kstDate(now)}`, now)
  return out[0] || null
}

/** 레벨 올림 (모든 게임 공통, ref 는 블록 맞추기와 같아서 두 번 받지 않음) */
export async function awardLevelUps(c: Ctx, settings: ServerSettings, u: AuthUser, xpGain: number, now: number): Promise<RewardItem[]> {
  const out: RewardItem[] = []
  const lvB = levelFromXp(u.xp).level
  const lvA = levelFromXp(u.xp + xpGain).level
  for (let lv = lvB + 1; lv <= lvA; lv++) await pay(c, settings, u, out, 'level_up', `레벨 ${lv} 달성`, settings.levelUpReward, 'level_up', `levelup:${u.id}:${lv}`, now)
  return out
}

export interface SubmitInfo {
  game: RewardGame
  stage: number
  /** 오늘의 도전 (memory/bubble stage 0) */
  daily: boolean
  passed: boolean
  stars: number
  xpGain: number
  now: number
}

/** 4개 게임 공통: 제출이 검증된 뒤 부른다. 받은 보상 목록과 새 잔액을 돌려준다. */
export async function awardForSubmission(c: Ctx, settings: ServerSettings, u: AuthUser, s: SubmitInfo): Promise<{ rewards: RewardItem[]; credits: number }> {
  const out: RewardItem[] = []
  const { game, stage, now } = s
  const day = kstDate(now)
  const who = GAME_LABEL[game]
  if (s.daily) {
    if (s.passed) await pay(c, settings, u, out, 'daily_challenge', `${who} 오늘의 도전`, DAILY_CHALLENGE_REWARD, 'daily_challenge', `dchal:${u.id}:${game}:${day}`, now)
  } else if (s.passed && stage > 0) {
    await pay(c, settings, u, out, 'stage_clear', `${stage}단계 첫 클리어`, stageClearReward(game, stage), 'stage_clear', `stage:${u.id}:${game}:${stage}`, now)
    for (let n = 2; n <= Math.min(3, s.stars); n++) await pay(c, settings, u, out, 'star_up', `${stage}단계 별 ${n}개`, starReward(game, n), 'star_up', `star:${u.id}:${game}:${stage}:${n}`, now)
    await pay(c, settings, u, out, 'milestone', `${stage}단계 돌파 기념`, milestoneReward(game, stage), 'milestone', `miles:${u.id}:${game}:${stage}`, now)
  }
  out.push(...(await awardLevelUps(c, settings, u, s.xpGain, now)))
  const d = await awardDailyFirst(c, settings, u, now)
  if (d) out.push(d)
  return { rewards: out, credits: await creditBalance(c.env.DB, u.id) }
}
