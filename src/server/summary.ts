import { stageClearReward } from './rewards'
import { reportQueries } from './report'
import { MEMORY_TARGETS } from '../memory/targets'
import { BUBBLE_TARGETS } from '../bubble/targets'
import { TARGETS } from '../stroop/targets'
import { STAGE_COUNT } from '../hidden/engine'

const targets = {
  stroop: TARGETS.map(t=>t.pass),
  hidden: Array<number>(STAGE_COUNT).fill(Infinity),
  memory: Object.values(MEMORY_TARGETS).slice(1).map(t=>t.pass),
  bubble: Object.values(BUBBLE_TARGETS).slice(1).map(t=>t.pass),
}
type Training = keyof typeof targets
export async function summary(db:D1Database,id:number) {
  const names = Object.keys(targets) as Training[]
  const query = names.map(name=>`SELECT '${name}' AS training,stage,stars,cleared_at,best_score
    FROM ${name}_progress WHERE user_id=? AND stage>0`).join(' UNION ALL ')
  const {period, statements} = reportQueries(db,id,Date.now())
  const [progress,flow,balance,days,streak,earnings] = await db.batch<Record<string, number | string>>([
    db.prepare(query).bind(...names.map(()=>id)),
    db.prepare("SELECT COUNT(*) AS plays,COALESCE(MAX(score),0) AS best FROM sessions WHERE status='verified' AND user_id=?").bind(id),
    db.prepare('SELECT COALESCE(SUM(amount),0) AS credits FROM credit_ledger WHERE user_id=?').bind(id),
    ...statements
  ])
  const stages = Object.fromEntries(names.map(name=>[name,{total:targets[name].length,cleared:0,stars:0}]))
  const completed = new Set<string>()
  for (const r of progress.results) {
    const name = r.training as Training
    if (r.cleared_at || Number(r.best_score)>=targets[name][Number(r.stage)-1]) {
      stages[name].cleared++
      completed.add(name + ':' + r.stage)
    }
    stages[name].stars += Number(r.stars)
  }
  const goals = names.flatMap(training => {
    const stage = targets[training].findIndex((_,i)=>!completed.has(training+':'+(i+1)))+1
    return stage ? [{training,stage,amount:stageClearReward(training,stage)}] : []
  })
  const report = {goals,...period, days:days.results, streak:streak.results[0].streak, earnings:earnings.results}
  return {report,stages,flow:flow.results[0],credits:Number(balance.results[0].credits)}
}
