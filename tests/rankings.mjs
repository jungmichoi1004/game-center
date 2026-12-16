// Node 22.13+ · no network and no live credentials.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
async function bundle(entry) {
  const r = await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false})
  return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'))
}
const db=new DatabaseSync(':memory:')
const {rankPage,overallSql,historySql}=await bundle('src/server/ranking.ts')
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,nickname,avatar,char_id,xp,hidden_at)')
for(const name of ['sessions','memory_sessions','bubble_sessions','hidden_sessions','stroop_sessions']){
 db.exec(`CREATE TABLE ${name}(id INTEGER PRIMARY KEY,user_id,score,stage,mode,status,day,week,month,submitted_at,stars)`)
}
for(let i=1;i<=80;i++){
 db.prepare('INSERT INTO users VALUES(?,?,0,NULL,0,?)').run(i,'user'+i,i===1?1:null)
 db.prepare("INSERT INTO sessions VALUES(NULL,?,?,0,'flow','verified','2026-12-14','2026-W51','2026-12',?,0)").run(i,100-i,i)
}
db.exec(`INSERT INTO memory_sessions VALUES(NULL,65,3,1,NULL,'verified','2026-12-15','2026-W51','2026-12',100,1),
(NULL,65,1,1,NULL,'verified','2026-12-15','2026-W51','2026-12',110,1),
(NULL,65,200,0,NULL,'verified','2026-12-15','2026-W51','2026-12',110,1),
(NULL,65,300,2,NULL,'rejected','2026-12-15','2026-W51','2026-12',111,1)`)
const adapter={prepare:sql=>({bind:(...args)=>({all:async()=>({results:db.prepare(sql).all(...args)})})})}
const q=overallSql('week','2026-W51',true)
const page=await rankPage(adapter,q.sql,q.binds,65,{rivals:'2,1,79',offset:'50'},r=>r)
assert.equal(page.participants,79)
assert.equal(page.top.length,29)
assert.deepEqual(page.nearby.map(r=>r.rank),[60,61,62,63,64])
assert.deepEqual(page.rivals.map(r=>r.user_id),[2,79])
assert.equal(page.me.total,38)
const prior=overallSql('week','2026-W51',true,'2026-12-15')
assert.equal(db.prepare(prior.sql+' WHERE r.user_id=?').get(...prior.binds,65).rank,64)
for(const [unit,keys,want] of [['week',['2026-W51'],[1,62]],['day',['2026-12-14','2026-12-15'],[1,64]]]){
 const q=historySql(unit,keys,65)
 assert.deepEqual(db.prepare(q.sql).all(...q.binds).map(r=>r.rank),want)
}
console.log('PASS rankings: tie, neighbours beyond 50, paging, rivals, privacy, daily and weekly history')
const {target}=await bundle('client/ranking.ts')
assert.equal(target({rank:8,score:12480},[{rank:7,score:12800}]),321)
assert.equal(target({rank:8,score:12800},[{rank:7,score:12800}]),1)
assert.equal(target({rank:1,score:12800},[]),null)
console.log('PASS pursuit: exact gap, tied scores, leader')
const {chart,movement}=await bundle('client/ranking.ts')
assert.equal(movement(8,11),'어제보다 ▲ 3위')
assert.equal(movement(8,null),'이전 순위 없음')
const days=[1,null,3,4].map((rank,i)=>({date:'2026-12-1'+i,rank}))
assert.equal(chart(days).split('<line ').length-1,1)
assert.ok(!chart(days.map(d=>({...d,rank:2}))).includes('NaN'))
console.log('PASS history: no invented points, equal ranks, missing previous')
db.exec("INSERT INTO sessions VALUES(NULL,65,19,0,'flow','verified','2026-12-07','2026-W50','2026-12',1,0)")
const weeks=historySql('week',['2026-W51','2026-W50'],65)
assert.deepEqual(db.prepare(weeks.sql).all(...weeks.binds).filter(x=>x.growth).map(r=>[r.user_id,r.total]),[[65,100]])
console.log('PASS comparable completed weeks, growth rate')

import {readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const live=new DatabaseSync(':memory:')
for(const f of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()) live.exec(readFileSync('migrations/'+f,'utf8'))
const token='a'.repeat(64)
live.prepare("INSERT INTO users(token_hash,nickname,created_at,last_seen) VALUES(?,'단호',1,1)").run(createHash('sha256').update(token).digest('hex'))
const {api}=await bundle('src/server/api.ts')
const DB={prepare:sql=>({bind:(...args)=>{
 const stmt=live.prepare(sql),values=sql.includes('?1')?[Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]))]:args
 return {all:async()=>({results:stmt.all(...values)}),first:async()=>stmt.get(...values)}
}}),batch:async statements=>Promise.all(statements.map(q=>q.all()))}
const {kstDate,kstWeek,kstMonth}=await bundle('src/engine/progression.ts')
const now=Date.now()
for(const game of ['','memory','hidden','stroop','bubble']){
 const table=game?game+'_sessions':'sessions'
 live.prepare(`INSERT INTO ${table}(id,user_id,${game?'stage':'mode'},${game==='hidden'?'scene,scene_rev':'seed'},engine_version,started_at,submitted_at,status,score,day,week,month)
 VALUES('a',1,?,${game==='hidden'?"'s01',1":'1'},'a',1,2,'verified',100,?,?,?)`).run(game?1:'flow',kstDate(now),kstWeek(now),kstMonth(now))
}
for(const path of ['/rankings','/rankings/overall','/memory/rankings','/hidden/rankings','/stroop/rankings','/bubble/rankings','/rankings/history']){
 for(const period of ['day','week','month','all']){
  const r=await api.request(path+'?period='+period,{headers:{Authorization:'Bearer '+token}},{DB})
  assert.equal(r.status,200,path)
  const data=await r.json()
  if(path.endsWith('history')){assert.equal(data.days.at(-1).rank,1);assert.equal(data.weeks.length,4)}
  else {assert.equal(data.me.score,path.endsWith('overall')?500:100);assert.equal(data.nearby[0].rank,1)}
 }
}
console.log('PASS 28 Hono ranking requests against migrated SQLite')
