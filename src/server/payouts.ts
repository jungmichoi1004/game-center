import { rewardDay as kstDate } from './credits'

export const periods = ['today','week','month','all'] as const
export type Period = typeof periods[number]
export type Receipt = {
  day: string
  training: string | null
  reason: string
  stage: number | null
  paid: number
  state: 'paid' | 'partial' | 'limited' | 'pending' | 'check'
}

const names = ['memory','hidden','bubble','stroop','blockflow']
// Legacy first-of-day and level rewards share the submission timestamp.
// Never guess if multiple trainings finished at the same millisecond.
const matches = names.map(n => `SELECT '${n}' AS source WHERE EXISTS (
  SELECT 1 FROM ${n==='blockflow'?'sessions':n+'_sessions'} s
  WHERE s.user_id=w.user_id AND s.status='verified' AND s.submitted_at=l.created_at)`).join(' UNION ALL ')
const origin = `CASE
  WHEN l.training IS NOT NULL THEN l.training
  WHEN l.reason IN ('stage_clear','star_up','milestone','daily_challenge') THEN CASE
    ${names.map(n=>`WHEN l.ref GLOB '*:' || CAST(w.user_id AS INTEGER) || ':${n}:*' THEN '${n}'`).join(' ')} END
  WHEN l.reason='best_record' THEN 'blockflow'
  WHEN l.reason IN ('daily_first','level_up') THEN
    (SELECT MIN(source) FROM (${matches}) HAVING COUNT(*)=1) END`

// updated_at is the local confirmation time, including a later retry. No wallet calls or writes.
const base = `WITH receipts AS (
  SELECT w.rowid AS seq, w.amount AS requested, w.local_ref AS localRef, COALESCE(l.reason,w.reason) AS reason,
    ${origin} AS training,
    CASE WHEN w.status='done' THEN w.updated_at ELSE w.created_at END AS at,
    CASE WHEN w.status='done' AND w.granted>0 THEN w.granted ELSE 0 END AS paid,
    CASE WHEN w.status='pending' THEN 'pending'
      WHEN w.status!='done' OR w.granted IS NULL OR w.granted<0 THEN 'check'
      WHEN w.granted=0 THEN CASE WHEN w.limited=1 THEN 'limited' ELSE 'check' END
      WHEN w.granted<w.amount THEN 'partial' ELSE 'paid' END AS state
  FROM world_grants w LEFT JOIN credit_ledger l ON l.ref=w.local_ref AND l.user_id=w.user_id
  WHERE w.user_id=? AND w.sub=?
)`
type Entry = Omit<Receipt,'day'|'stage'> & {at:number;seq:number;localRef:string}
function receipt(row: Entry): Receipt {
  const {training,reason,state,paid,at,localRef} = row
  const n = Number(localRef.split(':')[3])
  const stage = ['stage_clear','star_up','milestone'].includes(reason) && Number.isInteger(n) && n>0 ? n : null
  return {training,reason,stage,state,paid,day:kstDate(at)}
}

export async function payouts(db:D1Database,id:number,sub:string,period:Period,cursor:string,now=Date.now()) {
  const today = kstDate(now)
  const week = kstDate(now - (new Date(today).getUTCDay()+6)%7 * 86400000)
  const start = {today,week,month:today.slice(0,8)+'01',all:''}[period]
  const midnight = (day:string) => day ? Date.parse(day+'T06:00:00+09:00') : 0
  const [at,seq] = cursor ? cursor.split('.').map(Number) : [Number.MAX_SAFE_INTEGER,0]
  const query = (sql:string,...args:number[])=>db.prepare(base+' '+sql).bind(id,sub,...args)
  const size = 20
  const list = query(`SELECT * FROM receipts WHERE at>=? AND (at,seq)<(?,?)
    ORDER BY at DESC,seq DESC LIMIT ?`,midnight(start),at,seq,size+1)
  const [page,stats,first,distribution] = await db.batch<Entry & {count:number;total:number;pending:number;pendingAmount:number;checks:number;limits:number;entries:number}>(
    cursor ? [list] : [list,
      query(`SELECT COUNT(*) entries, COALESCE(SUM(paid),0) total, COUNT(*) FILTER(WHERE paid>0) count,
        COUNT(*) FILTER(WHERE state='pending') pending, COALESCE(SUM(requested) FILTER(WHERE state='pending'),0) pendingAmount, COUNT(*) FILTER(WHERE state='check') checks,
        COUNT(*) FILTER(WHERE state IN ('limited','partial')) limits FROM receipts WHERE at>=?`,midnight(start)),
      query('SELECT * FROM receipts WHERE paid>0 ORDER BY at,seq LIMIT 1'),
      query(`SELECT training, MIN(at) at, SUM(paid) paid FROM receipts WHERE at>=? AND paid>0
        GROUP BY training, CAST((at+10800000)/86400000 AS INTEGER)`,midnight(week < today.slice(0,8)+'01' ? week : today.slice(0,8)+'01'))
    ])
  const rows=page.results.slice(0,size)
  const last=rows[rows.length-1]
  return {
    period,start,today,week,
    summary:stats?.results[0],
    first:first?.results[0] ? receipt(first.results[0]) : null,
    distribution:distribution?.results.map(({training,paid,at})=>({training,paid,day:kstDate(at)})),
    items:rows.map(receipt),
    next:page.results.length>size ? last.at+'.'+last.seq : null
  }
}
