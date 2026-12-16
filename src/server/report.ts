import { kstDate } from '../engine/progression'

const names = ['blockflow', 'memory', 'hidden', 'bubble', 'stroop']
export interface ActivityDay {
  training: string
  day: string
  plays: number
  ms: number
  measured: number
  best: number
}
export interface TrainingReport {
  goals?: {training:string;stage:number;amount:number}[]
  today: string
  week: string
  month: string
  recent: string
  streak: number
  days: ActivityDay[]
  earnings: {training: string | null; day: string; amount: number}[]
}

export function reportQueries(db: D1Database, id: number, now: number) {
  const today = kstDate(now)
  const shift = (days: number) => kstDate(now - days * 86400000)
  const week = shift((new Date(today).getUTCDay() + 6) % 7)
  const month = today.slice(0, 8) + '01'
  const recent = shift(6)
  const from = recent < month ? recent : month
  const sources = names.map(name => (name === 'blockflow' ? 'sessions' : name + '_sessions') +
    " WHERE user_id=? AND status='verified'")
  const days = sources.map((source, i) => `SELECT '${names[i]}' AS training, day,
    COUNT(*) AS plays, COALESCE(SUM(active_ms),0) AS ms, COUNT(active_ms) AS measured,
    MAX(score) AS best FROM ${source} AND day BETWEEN ? AND ? GROUP BY day`).join(' UNION ALL ')
  const dates = sources.map(source => `SELECT DISTINCT day FROM ${source} AND day<=?`).join(' UNION ')
  // Yesterday's streak stays active until the end of today in Korea.
  const streak = `WITH dates AS (${dates}), numbered AS (
    SELECT day, ROW_NUMBER() OVER (ORDER BY day DESC) - 1 AS n, MAX(day) OVER () AS last FROM dates
  ) SELECT COUNT(*) AS streak FROM numbered WHERE last>=? AND julianday(last)-julianday(day)=n`
  // Older stage awards encode their origin in ref. For shared awards, only
  // attribute a match if one training ended at the exact same millisecond.
  const submitted = sources.map((source,i) => `SELECT submitted_at, '${names[i]}' AS training
    FROM ${source} AND day BETWEEN ? AND ?`).join(' UNION ALL ')
  const byRef = names.map(name => `WHEN ref GLOB '*:' || user_id || ':${name}:*' THEN '${name}'`).join(' ')
  const earnings = `WITH submitted AS (${submitted}),
    origins AS (SELECT submitted_at, MIN(training) AS source FROM submitted
      GROUP BY submitted_at HAVING COUNT(DISTINCT training)=1),
    awards AS (SELECT CASE
      WHEN training IS NOT NULL THEN training
      WHEN reason IN ('stage_clear','star_up','milestone','daily_challenge') THEN CASE ${byRef} END
      WHEN reason='best_record' THEN 'blockflow'
      WHEN reason IN ('daily_first','level_up') THEN source
    END AS origin, day, amount
    FROM credit_ledger LEFT JOIN origins ON submitted_at=created_at
    WHERE user_id=? AND amount>0 AND day BETWEEN ? AND ?)
    SELECT origin AS training, day, SUM(amount) AS amount FROM awards GROUP BY origin, day`
  return {
    period: {today, week, month, recent},
    statements: [
      db.prepare(days).bind(...names.flatMap(() => [id, from, today])),
      db.prepare(streak).bind(...names.flatMap(() => [id, today]), shift(1)),
      db.prepare(earnings).bind(...names.flatMap(() => [id, from, today]), id, from, today)
    ]
  }
}
