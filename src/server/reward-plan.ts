import {rewardDay,rewardStart,SPORT_CAP} from './credits'
import type {ServerSettings} from './config'
import {missionsForDate} from '../engine/progression'
import type {AuthUser} from './auth'
import {worldSubOf} from './world'

export const thresholds = [ [5,10],[10,20],[20,30] ] as const
export const variety = {needed:3, amount:60}
export const goal = 300
// The activity query and the portal share this registry. Only scored, verified sessions qualify.
export const sports = ['memory','hidden','bubble','stroop','blockflow'] as const
export type Sport = typeof sports[number]
const source = sports.map(name=>{
  const table = name==='blockflow'?'sessions':name+'_sessions'
  return `SELECT '${name}' sport,submitted_at t FROM ${table} s
    WHERE s.user_id=? AND s.submitted_at>=? AND s.submitted_at<? AND s.status='verified' AND s.score>0
    AND NOT EXISTS(SELECT 1 FROM training_link_backup b WHERE b.world_id=s.user_id AND b.kind='${table}'
      AND json_extract(b.snapshot,'$.id')=s.id)`
}).join(' UNION ALL ')

export async function rewardState(db:D1Database,u:AuthUser,settings:ServerSettings,now:number) {
  const day=rewardDay(now), start=rewardStart(day), args=[u.id,start,start+86400000]
  const sub=worldSubOf(u)
  const [counts,ledger,receipts]=await db.batch<any>([
    db.prepare(`WITH played AS (${source}), paid AS (SELECT DISTINCT created_at FROM credit_ledger
      WHERE user_id=? AND created_at>=? AND created_at<? AND amount>0 AND reason!='steady')
      SELECT sport,COUNT(*) n,SUM(created_at IS NULL) dry FROM played LEFT JOIN paid ON t=created_at GROUP BY sport`)
      .bind(...sports.flatMap(()=>args),...args),
    db.prepare(`SELECT l.training,l.reason,l.ref,l.amount,w.status FROM credit_ledger l
      LEFT JOIN world_grants w ON w.local_ref=l.ref AND w.user_id=l.user_id AND w.sub=?
      WHERE l.user_id=? AND l.created_at>=? AND l.created_at<? AND l.reason!='admin'`).bind(sub,...args),
    db.prepare(`SELECT l.training,COALESCE(l.reason,w.reason) reason,SUM(w.granted) paid
      FROM world_grants w LEFT JOIN credit_ledger l ON w.local_ref=l.ref AND w.user_id=l.user_id
      WHERE w.sub=? AND w.user_id=? AND w.updated_at>=? AND w.updated_at<? AND w.status='done' AND w.granted>0
      GROUP BY l.training,COALESCE(l.reason,w.reason)`).bind(sub,...args)
  ])
  const items=sports.map(id=>({id,count:Number(counts.results.find(r=>r.sport===id)?.n||0),used:0,paid:0}))
  const refs=new Set<string>()
  let used=0, paid=0, shared=0, pending=0, pendingAmount=0, checks=0, steady=0
  for(const row of ledger.results){
    refs.add(row.ref)
    const amount=sub ? 0 : row.amount
    if(sub && row.amount && row.status==='pending'){pending++;pendingAmount+=row.amount}
    else if(sub && row.amount && row.status!=='done') checks++
    const sport=items.find(s=>s.id===(row.training||(['best_record','mission','weekly_rank'].includes(row.reason)?'blockflow':null)))
    if(sport){sport.used+=row.amount;sport.paid+=amount}
    else shared+=amount
    paid+=amount
    used+=row.amount
    if(row.reason==='steady' && row.amount>0) steady++
  }
  // Wallet confirmations may arrive after the 06:00 reset. They change receipts, never today's reserved budget.
  for(const row of receipts.results){
    const sport=items.find(s=>s.id===(row.training||(['best_record','mission','weekly_rank'].includes(row.reason)?'blockflow':null)))
    if(sport)sport.paid+=row.paid
    else shared+=row.paid
    paid+=row.paid
  }
  const count=items.reduce((n,s)=>n+s.count,0), kinds=items.filter(s=>s.count).length
  const dry=counts.results.reduce((n,s)=>n+Number(s.dry),0)
  return {refs,day,cap:settings.dailyCreditCap,sportCap:SPORT_CAP,goal,used,paid,shared,pending,pendingAmount,checks,steady,items,count,kinds,dry,
    variety,thresholds,world:!!sub,reset:start+86400000}
}
export type RewardState=Awaited<ReturnType<typeof rewardState>>

export async function blockStats(db:D1Database,userId:number,day:string){
  const start=rewardStart(day)
  return (await db.prepare(`SELECT COUNT(*) games,IFNULL(MAX(score),0) bestScoreInGame,IFNULL(MAX(max_combo),0) maxCombo,
    IFNULL(SUM(blocks_cleared),0) blocksCleared,IFNULL(SUM(lines_cleared),0) linesCleared,IFNULL(SUM(is_best),0) newBest
    FROM sessions WHERE user_id=? AND status='verified' AND score>0 AND submitted_at>=? AND submitted_at<?`)
    .bind(userId,start,start+86400000).first<Record<string,number>>())!
}
export function blockMissions(day:string,settings:ServerSettings,stats:Record<string,number>){
  return missionsForDate(day).map(m=>({...m,reward:settings.missionRewards[m.id]??m.reward,
    value:Math.min(stats[m.metric],m.target),done:stats[m.metric]>=m.target}))
}
