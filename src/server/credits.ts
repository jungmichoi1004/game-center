/**
 * 크레딧 지급 공통 모듈 (모든 게임이 같이 씀).
 *  - credit_ledger.ref 는 UNIQUE → 같은 ref 로는 두 번 지급되지 않는다 (멱등)
 *  - 하루 한도(dailyCreditCap)는 CAPPED_REASONS 에만 적용. 주간 순위 보상은 한도 밖.
 *  - grantBoth = 로컬 지급 + (월드 회원이고 스위치가 켜져 있으면) 월드 지갑 지급
 */
import type { AuthUser } from './auth'
import type { ServerSettings } from './config'
import { sendWorldGrant, worldSubOf, type WorldGrantOutcome } from './world'
import { kstDate } from '../engine/progression'

/** 하루 한도에 들어가는 사유 */
export const CAPPED_REASONS = ['mission', 'level_up', 'best_record', 'stage_clear', 'star_up', 'milestone', 'daily_first', 'daily_challenge'] as const
/** 월드가 알고 있는 사유 (docs/world-training-ready.md). 새 사유는 월드에 알리기 전까지 'mission' 으로 보낸다. */
const RETRY_LATER = new Set(['stage_clear', 'star_up', 'milestone'])
const WORLD_REASONS = new Set(['mission', 'level_up', 'best_record', 'weekly_rank'])
const CAPPED_SQL = CAPPED_REASONS.map((r) => `'${r}'`).join(',')

export async function creditBalance(db: D1Database, userId: number): Promise<number> {
  const r = await db.prepare('SELECT COALESCE(SUM(amount),0) AS b FROM credit_ledger WHERE user_id = ?').bind(userId).first<{ b: number }>()
  return r?.b ?? 0
}

export async function earnedToday(db: D1Database, userId: number, day: string): Promise<number> {
  const r = await db
    .prepare(`SELECT COALESCE(SUM(amount),0) AS e FROM credit_ledger WHERE user_id = ? AND day = ? AND reason IN (${CAPPED_SQL})`)
    .bind(userId, day)
    .first<{ e: number }>()
  return r?.e ?? 0
}

/**
 * Idempotent credit grant. `ref` is unique, so repeated calls never pay twice.
 * Capped reasons are trimmed to the remaining daily allowance.
 * Returns the amount actually granted (0 if already granted / capped).
 */
export async function grantCredits(
  db: D1Database,
  settings: ServerSettings,
  userId: number,
  amount: number,
  reason: string,
  ref: string,
  now: number
): Promise<{ granted: number; duplicate: boolean }> {
  const day = kstDate(now)
  let amt = Math.max(0, Math.floor(amount))
  if ((CAPPED_REASONS as readonly string[]).includes(reason)) {
    const left = Math.max(0, settings.dailyCreditCap - (await earnedToday(db, userId, day)))
    // 단계 보상은 한도가 모자라면 일부만 주지 않고 통째로 넘긴다 (ref 를 남기지 않아 다음 날 온전히 받음)
    if (RETRY_LATER.has(reason) && left < amt) return { granted: 0, duplicate: false }
    amt = Math.min(amt, left)
  }
  const r = await db
    .prepare('INSERT OR IGNORE INTO credit_ledger (user_id, amount, reason, ref, day, is_test, created_at) VALUES (?,?,?,?,?,1,?)')
    .bind(userId, amt, reason, ref, day, now)
    .run()
  const inserted = (r.meta?.changes ?? 0) > 0
  return { granted: inserted ? amt : 0, duplicate: !inserted }
}

/** 로컬 지급 뒤 월드 회원이면 월드 지갑에도 보낸다 (스위치 켜졌을 때만). */
export async function grantBoth(
  c: { env: any },
  settings: ServerSettings,
  u: AuthUser,
  amount: number,
  reason: string,
  ref: string,
  now: number
): Promise<{ granted: number; duplicate: boolean; world: WorldGrantOutcome | null }> {
  const g = await grantCredits(c.env.DB, settings, u.id, amount, reason, ref, now)
  if (!g.granted || !worldSubOf(u)) return { ...g, world: null }
  return { ...g, world: await sendWorldGrant(c.env, u, g.granted, WORLD_REASONS.has(reason) ? reason : 'mission', ref) }
}

export const worldNote = (w: WorldGrantOutcome | null) => (w ? { state: w.state, granted: w.granted, limited: w.limited } : null)
