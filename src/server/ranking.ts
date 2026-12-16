import { NOT_HIDDEN_S } from './world'

type StageTable = 'memory_sessions' | 'bubble_sessions' | 'stroop_sessions' | 'hidden_sessions'

/** Keep the best score's first timestamp. Lower-scoring retries never move a tie. */
export function bestStages(table: StageTable, where: string) {
  return `SELECT user_id,stage,score AS best,st,submitted_at AS at FROM (
    SELECT s.user_id,s.stage,s.score,s.submitted_at,
      MAX(s.stars) OVER (PARTITION BY s.user_id,s.stage) AS st,
      ROW_NUMBER() OVER (PARTITION BY s.user_id,s.stage ORDER BY s.score DESC,s.submitted_at,s.id) AS pos
    FROM ${table} s WHERE ${where}
  ) WHERE pos=1`
}

export function dailyRanking(table: 'memory_sessions' | 'bubble_sessions') {
  return `WITH b AS (${bestStages(table, "s.status='verified' AND s.stage=0 AND s.challenge_date=? AND "+NOT_HIDDEN_S)}),
    r AS (SELECT user_id,best AS total,ROW_NUMBER() OVER (ORDER BY best DESC,at,user_id) AS rank,
      COUNT(*) OVER () AS participants FROM b)
    SELECT r.*, u.nickname,u.avatar,u.char_id,u.xp FROM r JOIN users u ON u.id=r.user_id`
}

export function overallSql(period: string, key: string, paged=false, before='') {
  const col = period === 'day' ? 's.day=?' : period === 'week' ? 's.week=?' : period === 'month' ? 's.month=?' : ''
  const where = `s.status='verified' AND ${NOT_HIDDEN_S}${col ? ' AND ' + col : ''}${before ? ' AND s.day<?' : ''}`
  const stages = (['stroop','memory','bubble','hidden'] as const).map(game =>
    `SELECT user_id,SUM(best) AS score,MAX(at) AS at,'${game}' AS game FROM (
      ${bestStages(`${game}_sessions`,where+' AND s.stage>0')}
    ) WHERE best>0 GROUP BY user_id`)
  const sources = [`SELECT user_id,score,submitted_at AS at,'blockflow' AS game FROM (
    SELECT s.user_id,s.score,s.submitted_at,ROW_NUMBER() OVER (
      PARTITION BY s.user_id ORDER BY s.score DESC,s.submitted_at,s.id) AS pos
    FROM sessions s WHERE ${where} AND s.mode='flow') WHERE pos=1`, ...stages]
  const sql = `WITH g AS (${sources.join(' UNION ALL ')}),
    totals AS (SELECT user_id,SUM(score) AS total,COUNT(*) AS games,MAX(at) AS at,
      json_group_object(game,score) AS breakdown FROM g WHERE score>0 GROUP BY user_id),
    ranked AS (SELECT t.*,COUNT(*) OVER () AS participants,
      ROW_NUMBER() OVER (ORDER BY total DESC,at,user_id) AS rank FROM totals t)
    SELECT r.*,u.nickname,u.avatar,u.char_id,u.xp FROM ranked r JOIN users u ON u.id=r.user_id
    ${paged?'':'WHERE r.rank<=50 OR r.user_id=? ORDER BY r.rank'}`
  return {sql, binds: sources.flatMap(()=>[...(col?[key]:[]),...(before?[before]:[])])}
}

/** A single leaderboard snapshot for the requested page, neighbours and saved rivals. */
export async function rankPage(db:D1Database, sql:string, binds:unknown[], userId:number,
  query:Record<string,string>, map:(row:any)=>any) {
  const offset = Math.max(0,Math.min(1e8,Math.floor(Number(query.offset)||0)))
  const rivals = (query.rivals||'').split(',').slice(0,5).map(Number)
    .filter(n=>Number.isSafeInteger(n)&&n>0&&n!==userId)
  const {results} = await db.prepare(`WITH board AS (${sql}),
    mine AS (SELECT rank FROM board WHERE user_id=?)
    SELECT b.*, (SELECT MAX(rank) FROM board) AS population FROM board b
    WHERE rank=1 OR rank BETWEEN ? AND ? OR ABS(rank-(SELECT rank FROM mine))<=2
      OR user_id IN (SELECT value FROM json_each(?)) ORDER BY rank`)
    .bind(...binds,userId,offset+1,offset+50,JSON.stringify(rivals)).all<any>()
  const me=results.find(r=>r.user_id===userId)
  return {
    participants:results[0]?.population??0,
    top:results.filter(r=>r.rank>offset&&r.rank<=offset+50).map(map),
    nearby:me?results.filter(r=>Math.abs(r.rank-me.rank)<=2).map(map):[],
    rivals:results.filter(r=>rivals.includes(r.user_id)).map(map),
    me:me?{...map(me),...(me.breakdown?{breakdown:JSON.parse(me.breakdown)}:{})}:null,
  }
}

/** Rebuild buckets from verified records. No scheduled writes, even at KST rollover. */
export function historySql(unit:'day'|'week',keys:string[],id:number){
  const games=['blockflow','memory','hidden','bubble','stroop']
  const sources=games.map(game=>{
    const flow=game==='blockflow'
    return `SELECT s.${unit} AS bucket,s.user_id,'${game}' AS training,${flow?'0':'s.stage'} AS stage,
      s.score,s.submitted_at AS at FROM ${flow?'sessions':game+'_sessions'} s
      WHERE s.status='verified' AND s.score>0 AND ${flow?"s.mode='flow'":"s.stage>0"} AND ${NOT_HIDDEN_S}
        AND s.${unit} IN (SELECT value FROM json_each((SELECT keys FROM requested)))`
  })
  const sql=`WITH requested AS (SELECT ? AS keys), source AS (${sources.join(' UNION ALL ')}),
    best AS (SELECT *,ROW_NUMBER() OVER (PARTITION BY bucket,user_id,training,stage ORDER BY score DESC,at) AS pos FROM source),
    totals AS (SELECT bucket,user_id,SUM(score) total,MAX(at) reached FROM best WHERE pos=1 GROUP BY bucket,user_id),
    ranks AS (SELECT *,ROW_NUMBER() OVER (PARTITION BY bucket ORDER BY total DESC,reached,user_id) AS rank FROM totals)
    ${unit==='week'?`, growth AS (
      SELECT a.user_id,a.bucket, ROUND(100.0*(a.total-b.total)/b.total,2) AS gain,
        ROW_NUMBER() OVER (ORDER BY 1.0*a.total/b.total DESC,a.total DESC,a.user_id) AS place
      FROM totals a JOIN totals b ON a.user_id=b.user_id
      WHERE a.bucket=json_extract((SELECT keys FROM requested),'$[0]')
        AND b.bucket=json_extract((SELECT keys FROM requested),'$[1]') AND a.total>b.total
    )`:''}
    SELECT r.bucket,r.rank,r.total,r.user_id,u.nickname,0 AS growth FROM ranks r JOIN users u ON r.user_id=u.id
      WHERE r.user_id=? ${unit==='week'?`OR r.rank=1
      UNION ALL SELECT g.bucket,g.place,g.gain,g.user_id,u.nickname,1 FROM growth g JOIN users u ON u.id=g.user_id
      WHERE g.place<=10 OR g.user_id=?`:''} ORDER BY bucket DESC,rank ASC`
  return {sql,binds:[JSON.stringify(keys),id,...(unit==='week'?[id]:[])]}
}
