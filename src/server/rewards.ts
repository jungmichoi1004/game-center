/**
 * 훈련별 크레딧 보상 규칙 (지금 방식 그대로: 서버가 기록을 검증한 뒤 바로 지급).
 *
 *  - 모든 지급은 고유 ref 로 기록 → 같은 보상은 두 번 나가지 않는다 (재전송·재시도 안전)
 *  - 하루 한도(credits.ts CAPPED_REASONS)·1회 150 상한은 그대로 적용
 *  - 한도 때문에 못 받은 단계 보상은 ref 를 남기지 않으므로, 다음 날 다시 도전하면 받을 수 있다
 *
 * 보상 금액을 올리기 전에는 월드에 먼저 알린다 (config.ts 참고).
 */
import type { AuthUser, Env } from './auth'
import type { ServerSettings } from './config'
import { creditBalance, worldNote, commitGrants, type Grant } from './credits'
import { grantBoth, rewardDay, SPORT_CAP } from './credits'
import { levelFromXp } from '../engine/progression'

export type RewardGame = 'stroop' | 'memory' | 'bubble' | 'hidden'
export type RewardKind = 'balanced' | 'practice_count' | 'steady' | 'mission' | 'stage_clear' | 'star_up' | 'milestone' | 'level_up' | 'daily_first' | 'daily_challenge' | 'best_record'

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

export const DAILY_FIRST_REWARD = 20
export const DAILY_CHALLENGE_REWARD = 10

export const GAME_LABEL: Record<RewardGame, string> = { stroop: '색깔 맞히기', memory: '기억의 마을', bubble: '버블바다', hidden: '숨은그림' }

type Ctx = { env: any }

async function pay(c: Ctx, settings: ServerSettings, u: AuthUser, out: RewardItem[], kind: RewardKind, reason: string, amount: number, ledgerReason: string, ref: string, now: number) {
  if (amount <= 0) return
  const g = await grantBoth(c, settings, u, amount, ledgerReason, ref, now)
  if (g.granted > 0) out.push({ kind, reason, amount: g.granted, world: worldNote(g.world) })
}

/** 하루 첫 훈련 (아무 훈련이든 검증된 기록이 제출되면 하루 한 번) */
export async function awardDailyFirst(c: Ctx, settings: ServerSettings, u: AuthUser, now: number): Promise<RewardItem | null> {
  const out: RewardItem[] = []
  await pay(c, settings, u, out, 'daily_first', '오늘의 첫 훈련', DAILY_FIRST_REWARD, 'daily_first', `daily:${u.id}:${rewardDay(now)}`, now)
  return out[0] || null
}

export interface SubmitInfo {
  activeMs?: number
  game: RewardGame | 'blockflow'
  best?: boolean
  score: number
  block?: { maxCombo:number; blocksCleared:number; linesCleared:number; isBest:boolean }
  stage: number
  /** 오늘의 도전 (memory/bubble stage 0) */
  daily: boolean
  passed: boolean
  stars: number
  xpGain: number
  now: number
}


import {rewardState,thresholds,variety,blockStats,blockMissions,type RewardState,type Sport} from './reward-plan'
type Award = Grant & {kind:RewardKind;label:string}
async function plan(db:D1Database,u:AuthUser,settings:ServerSettings,s:SubmitInfo,state:RewardState,preview=false){
  const {game,stage}=s, {day,refs}=state
  const sport=state.items.find(x=>x.id===game)!
  const list:Award[]=[]
  function add(kind:RewardKind,label:string,amount:number,ref:string){
    if(amount>0&&!refs.has(ref)) list.push({kind,label,amount,ref,reason:kind,training:kind==='balanced'?undefined:game})
  }
  if(game!=='blockflow' && s.passed){
    if(s.daily) add('daily_challenge',GAME_LABEL[game]+' 오늘의 도전',DAILY_CHALLENGE_REWARD,`dchal:${u.id}:${game}:${day}`)
    else if(stage>0){
      const suffix=`${u.id}:${game}:${stage}`
      const existing=await db.prepare('SELECT ref FROM credit_ledger WHERE user_id=? AND ref IN (?,?,?,?)')
        .bind(u.id,'stage:'+suffix,'miles:'+suffix,'star:'+suffix+':2','star:'+suffix+':3').all<{ref:string}>()
      for(const r of existing.results)refs.add(r.ref)
      add('stage_clear','첫 통과',stageClearReward(game,stage),'stage:'+suffix)
      add('milestone','단계 돌파 기념',milestoneReward(game,stage),'miles:'+suffix)
      for(let n=2;n<=Math.min(3,s.stars);n++)add('star_up','별 '+n+'개 달성',starReward(game,n),'star:'+suffix+':'+n)
    }
  }
  if(s.best && (game!=='blockflow'||u.best_score>0))
    add('best_record','개인 최고 기록 갱신',settings.bestRecordReward,game==='blockflow'?`best:${u.id}:${day}`:`best:${u.id}:${game}:${day}`)
  for(let lv=levelFromXp(u.xp).level+1;lv<=levelFromXp(u.xp+s.xpGain).level;lv++)
    add('level_up','레벨 '+lv+' 달성',settings.levelUpReward,`levelup:${u.id}:${lv}`)
  if(s.score>0){
    add('daily_first','오늘의 첫 훈련',DAILY_FIRST_REWARD,`daily:${u.id}:${day}`)
    if(game==='blockflow'){
      const stats=await blockStats(db,u.id,day)
      stats.games++
      if(s.block){
        stats.bestScoreInGame=Math.max(stats.bestScoreInGame,s.score)
        stats.maxCombo=Math.max(stats.maxCombo,s.block.maxCombo)
        stats.blocksCleared+=s.block.blocksCleared
        stats.linesCleared+=s.block.linesCleared
        stats.newBest+=Number(s.block.isBest)
      }
      for(const m of blockMissions(day,settings,stats))
        if(m.done || (preview && m.metric!=='games'))
          add('mission','미션 · '+m.title,m.reward,`mission:${u.id}:${day}:${m.id}`)
    }
    for(const [n,amount] of thresholds) if(state.count+1===n)
      add('practice_count',`오늘 ${n}회 완료`,amount,`mission:${u.id}:${day}:count${n}`)
    if(!sport.count && state.kinds===variety.needed-1)
      add('balanced','서로 다른 3종 완료',variety.amount,`mission:${u.id}:${day}:mix`)
    if(!list.length && state.dry%3===2 && state.steady<10)
      add('steady','꾸준한 훈련 3회',10,`mission:${u.id}:${day}:steady${Math.floor(state.dry/3)}`)
  }
  return list
}

export async function rewardPreview(db:D1Database,u:AuthUser,settings:ServerSettings,game?:Sport,stage=0){
  const now=Date.now()
  const {refs,...state}=await rewardState(db,u,settings,now)
  const options:{label:string;amount:number;kind:string}[]=[]
  let total=0
  if(game){
    const daily=stage===0 && game!=='blockflow'
    const best=game==='blockflow'?u.best_score:daily?
      (await db.prepare(`SELECT MAX(score) b FROM ${game}_sessions WHERE user_id=? AND status='verified' AND stage=0 AND challenge_date=?`)
        .bind(u.id,new Date(now+32400000).toISOString().slice(0,10)).first<{b:number}>())?.b:
      (await db.prepare(`SELECT best_score b FROM ${game}_progress WHERE user_id=? AND stage=?`).bind(u.id,stage).first<{b:number}>())?.b
    const list=await plan(db,u,settings,{game,stage,now,score:1,xpGain:0,stars:3,daily,passed:true,best:!!best},{refs,...state},true)
    let left=Math.max(0,SPORT_CAP-state.items.find(r=>r.id===game)!.used)
    for(const {label,amount,kind} of list){
      const value=Math.min(state.cap-state.used-total,kind==='balanced'?amount:left,amount)
      if(value<=0 || (['stage_clear','star_up','milestone'].includes(kind)&&value<amount))continue
      if(kind!=='balanced')left-=value
      options.push({label,amount:value,kind})
      total+=value
    }
  }
  return {...state,options,total}
}

/** Keep the verified score, progress and grants in the same guarded transaction. */
export async function awardForSubmission(c: {env: Env['Bindings']}, settings: ServerSettings, u: AuthUser,
  s: SubmitInfo, id: string, writes: D1PreparedStatement[]) {
  const db = c.env.DB
  const {game,now} = s
  const state=await rewardState(db,u,settings,now)
  const grants=await plan(db,u,settings,s,state)
  const table = game==='blockflow' ? 'sessions' : game+'_sessions'
  if (typeof s.activeMs === 'number' && Number.isSafeInteger(s.activeMs) && s.activeMs >= 0) {
    writes.push(db.prepare(`UPDATE ${table} SET active_ms=MIN(?,MAX(0,submitted_at-started_at))
      WHERE id=? AND user_id=?`).bind(s.activeMs,id,u.id))
  }
  writes.unshift(db.prepare(`INSERT INTO training_commit_guard(ok) SELECT EXISTS(
    SELECT 1 FROM ${table} s JOIN users u ON s.user_id=u.id
    WHERE s.id=? AND s.status='open' AND u.id=? AND u.xp=? AND u.hidden_at IS NULL)`).bind(id,u.id,u.xp))
  writes.push(db.prepare('DELETE FROM training_commit_guard'))
  let results
  try {
    results=await commitGrants(c.env,settings,u,now,writes,grants,c)
  } catch(e) {
    if (!String(e).includes('fresh_training_snapshot')) throw e
    const row = await db.prepare(`SELECT status FROM ${table} WHERE id=? AND user_id=?`).bind(id,u.id).first<{status:string}>()
    if(row?.status==='verified') return null
    throw e
  }
  const rewards:RewardItem[]=[]
  results.forEach((r,i)=>{
    if(r.granted) rewards.push({kind:grants[i].kind, reason:grants[i].label,amount:r.granted,world:worldNote(r.world)})
  })
  return {rewards,credits:await creditBalance(db,u.id)}
}
