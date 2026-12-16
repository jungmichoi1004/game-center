/**
 * 크레딧 지급 공통 모듈 (모든 훈련이 같이 씀).
 *  - credit_ledger.ref 는 UNIQUE → 같은 ref 로는 두 번 지급되지 않는다 (멱등)
 *  - 하루 한도(dailyCreditCap)는 CAPPED_REASONS 에만 적용. 주간 순위도 포함. 월드와 같은 오전 6시 기준.
 *  - grantBoth = 로컬 지급 + (월드 회원이고 스위치가 켜져 있으면) 월드 지갑 지급
 */
import type { AuthUser, Env } from './auth'
import type { ServerSettings } from './config'
import { retryBatch, sendWorldGrant, worldSubOf, worldApiOn, worldRef, type WorldGrantOutcome } from './world'
import { kstDate } from '../engine/progression'

/** 하루 한도에 들어가는 사유 */
export const SPORT_CAP = 150
export const rewardDay = (now:number) => kstDate(now - 6*3600000)
export const rewardStart = (day:string) => Date.parse(day+'T06:00:00+09:00')
export const CAPPED_REASONS = ['weekly_rank','balanced','practice_count','steady','mission', 'level_up', 'best_record', 'stage_clear', 'star_up', 'milestone', 'daily_first', 'daily_challenge'] as const
/** 월드가 알고 있는 사유 (docs/world-training-ready.md). 새 사유는 월드에 알리기 전까지 'mission' 으로 보낸다. */
const RETRY_LATER = new Set(['stage_clear', 'star_up', 'milestone', 'weekly_rank'])
const WORLD_REASONS = new Set(['mission', 'level_up', 'best_record', 'weekly_rank'])
const CAPPED_SQL = CAPPED_REASONS.map((r) => `'${r}'`).join(',')

export async function creditBalance(db: D1Database, userId: number): Promise<number> {
  const r = await db.prepare('SELECT COALESCE(SUM(amount),0) AS b FROM credit_ledger WHERE user_id = ?').bind(userId).first<{ b: number }>()
  return r?.b ?? 0
}

export async function earnedToday(db: D1Database, userId: number, day: string): Promise<number> {
  const r = await db
    .prepare(`SELECT COALESCE(SUM(amount),0) AS e FROM credit_ledger WHERE user_id = ? AND created_at >= ? AND created_at < ? AND reason IN (${CAPPED_SQL})`)
    .bind(userId, rewardStart(day), rewardStart(day)+86400000)
    .first<{ e: number }>()
  return r?.e ?? 0
}


export interface Grant { training?: string; amount: number; reason: string; ref: string }

/** Read the remaining budget inside the write, including earlier statements in the same batch. */
export function creditWrite(db: D1Database, settings: ServerSettings, userId: number, g: Grant, now: number) {
  const day = rewardDay(now)
  const start = rewardStart(day)
  const amount = Math.min(150, Math.max(0, Math.floor(g.amount)))
  const sport = g.training ?? (['mission','weekly_rank'].includes(g.reason) ? 'blockflow' : null)
  const cap = Math.min(1500, Math.max(0,Math.floor(settings.dailyCreditCap)))
  // The variety bonus belongs to the centre. All other awards consume the originating sport's budget.
  return db.prepare(`INSERT INTO credit_ledger (user_id, amount, reason, ref, day, is_test, created_at, training)
    SELECT ?, MIN(?,remaining), ?, ?, ?, 1, ?, ? FROM (
      SELECT MAX(0,MIN(?-COALESCE(SUM(amount),0),
        ?-COALESCE(SUM(CASE WHEN COALESCE(training,CASE WHEN reason IN ('mission','weekly_rank','best_record') THEN 'blockflow' END)=? THEN amount ELSE 0 END),0))) remaining
      FROM credit_ledger WHERE user_id=? AND created_at>=? AND created_at<? AND reason IN (${CAPPED_SQL})
    ) WHERE remaining >= ? ON CONFLICT(ref) DO NOTHING RETURNING amount`)
    .bind(userId,amount,g.reason,g.ref,day,now,sport,cap,SPORT_CAP,sport,userId,start,start+86400000,RETRY_LATER.has(g.reason) ? amount : 1)
}

export async function grantCredits(db: D1Database, settings: ServerSettings, userId: number, amount: number, reason: string, ref: string, now: number) {
  const row = await creditWrite(db, settings, userId, {amount,reason,ref},now).first<{amount:number}>()
  return {granted: row?.amount ?? 0, duplicate: !row && !!(await db.prepare('SELECT 1 FROM credit_ledger WHERE ref=?').bind(ref).first())}
}

/** Persist the wallet outbox with local credits. Network delivery starts only after commit. */
export async function commitGrants(env: Env['Bindings'], settings: ServerSettings, u: AuthUser, now: number,
  writes: D1PreparedStatement[], grants: Grant[], context?: {env:Env['Bindings']; executionCtx?: Pick<ExecutionContext,'waitUntil'>}) {
  const db = env.DB
  const sub = worldSubOf(u)
  const start = writes.length
  const mapped = grants.map(g => WORLD_REASONS.has(g.reason) ? g.reason : 'mission')
  for (const g of grants) writes.push(creditWrite(db,settings,u.id,g,now))
  if (sub && worldApiOn(env)) grants.forEach((g,i) => {
    const ref = worldRef(g.ref,sub)
    if (!ref) return
    writes.push(db.prepare(`INSERT OR IGNORE INTO world_grants
      (ref, local_ref, user_id, sub, amount, reason, status, attempts, created_at, updated_at)
      SELECT ?,ref,user_id,?,amount,?,'pending',0,?,? FROM credit_ledger
      WHERE ref=? AND user_id=? AND created_at=? AND amount BETWEEN 1 AND 150`)
      .bind(ref,sub,mapped[i],now,now,g.ref,u.id,now))
  })
  const rows = await db.batch<{amount:number}>(writes)
  const results = []
  const pending:string[]=[]
  const deadline=Date.now()+3500
  for (const [i,g] of grants.entries()) {
    const row = rows[start+i].results[0]
    const granted = row?.amount ?? 0
    let world: WorldGrantOutcome|null = null
    if (sub && granted) {
      const ref=worldRef(g.ref,sub)
      world = worldApiOn(env) && (Date.now()>=deadline || pending.length>0)
        ? {state:'pending',granted:null,limited:false}
        : await sendWorldGrant(env,u,granted,mapped[i],g.ref,deadline)
      if (world.state==='pending' && ref) pending.push(ref)
    }
    results.push({granted,duplicate: !row,world})
  }
  if(pending.length && context) {
    try { context.executionCtx?.waitUntil(retryBatch(env,pending).catch(()=>console.warn('[world] retry deferred'))) }
    catch { /* The durable outbox covers local contexts without waitUntil. */ }
  }
  return results
}

export async function grantBoth(c: {env: Env['Bindings']}, settings: ServerSettings, u: AuthUser, amount: number,
  reason: string, ref: string, now: number) {
  const [result] = await commitGrants(c.env,settings,u,now,[],[{amount,reason,ref}],c)
  // A skipped INSERT may also mean there is no budget left.
  if (!result.granted) result.duplicate = !!(await c.env.DB.prepare('SELECT 1 FROM credit_ledger WHERE ref=?').bind(ref).first())
  return result
}

export const worldNote = (w: WorldGrantOutcome | null) => (w ? { state: w.state, granted: w.granted, limited: w.limited } : null)
