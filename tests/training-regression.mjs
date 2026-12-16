// Node 22.13+ · no network and no live credentials.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
async function bundle(entry) {
  const r = await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false})
  return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'))
}
const { grantCredits } = await bundle('src/server/credits.ts')
const db = new DatabaseSync(':memory:')
db.exec('CREATE TABLE credit_ledger(user_id,amount,reason,ref UNIQUE,day,is_test,created_at,training)')
db.exec(readFileSync('migrations/0011_training_commit.sql','utf8'))
const adapter = {prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)})})}
const give = (amount,ref,reason='mission')=>grantCredits(adapter,{dailyCreditCap:150},1,amount,reason,ref,10000)
await give(140,'a')
assert.equal((await give(12,'stage','stage_clear')).granted,0)
await Promise.all([give(10,'b'),give(10,'c')])
assert.equal(db.prepare('SELECT SUM(amount) n FROM credit_ledger').get().n,150)
assert.equal(db.prepare("SELECT COUNT(*) n FROM credit_ledger WHERE ref='stage'").get().n,0)
assert.equal((await give(25,'w','weekly_rank')).granted,0)
assert.equal((await give(25,'w','weekly_rank')).duplicate,false)
console.log('PASS daily cap, stage deferral, weekly cap and duplicate grant')
const {bestStages,dailyRanking,overallSql} = await bundle('src/server/ranking.ts')
db.exec("CREATE TABLE users(id,hidden_at,nickname,avatar,char_id,xp);INSERT INTO users(id) VALUES(1),(2)")
for (const t of ['sessions','bubble_sessions','stroop_sessions','memory_sessions','hidden_sessions']) {
  db.exec(`CREATE TABLE ${t}(id INTEGER PRIMARY KEY,user_id,score,stage,stars,submitted_at,mode,status,challenge_date,day);
    INSERT INTO ${t}(user_id,score,stage,stars,submitted_at,mode,status) VALUES
    (1,100,1,3,10,'flow','verified'),(2,100,1,3,20,'flow','verified'),(1,30,1,1,30,'flow','verified')`)
  if(t==='sessions') continue
  const rows=db.prepare(bestStages(t,'s.stage=1')+' ORDER BY at').all()
  assert.deepEqual(rows.map(r=>r.user_id),[1,2])
  if(['memory_sessions','bubble_sessions'].includes(t)){
    db.exec(`INSERT INTO ${t}(user_id,score,stage,submitted_at,status,challenge_date) VALUES
      (1,30,0,10,'verified','today'),(2,100,0,20,'verified','today'),(1,100,0,30,'verified','today')`)
    assert.equal(db.prepare(dailyRanking(t)+' WHERE r.user_id=?').get('today',2).rank,1)
  }
}
const totals=db.prepare(overallSql('all','').sql).all(2)
assert.deepEqual(totals.map(x=>[x.user_id,x.total,x.participants]),[[1,500,2],[2,500,2]])
console.log('PASS 4 stage rankings, 2 daily ties and combined rankings')
const {reportQueries} = await bundle('src/server/report.ts')
const local = {prepare: sql => ({bind:(...args)=>db.prepare(sql).all(...args)})}
for (const t of ['sessions','bubble_sessions','stroop_sessions','memory_sessions','hidden_sessions']) {
  db.exec(`ALTER TABLE ${t} ADD COLUMN active_ms INTEGER;
    UPDATE ${t} SET day='2026-11-30', active_ms=100 WHERE stage=1;
    INSERT INTO ${t}(user_id,score,day,status) VALUES
    (1,100,'2026-11-29','verified'),(1,200,'2026-11-27','verified'),
    (1,700,'2026-12-01','rejected'),(2,800,'2026-12-01','verified')`)
}
const report = date=>reportQueries(local,1,Date.parse(date+'T00:01:00+09:00'))
const dec = report('2026-12-01')
assert.deepEqual(dec.period,{today:'2026-12-01',week:'2026-11-30',month:'2026-12-01',recent:'2026-11-25'})
assert.equal(dec.statements[1][0].streak,2)
assert.equal(dec.statements[0].length,15)
assert.equal(dec.statements[0].reduce((n,d)=>n+d.ms,0),1000)
assert.equal(dec.statements[0].reduce((n,d)=>n+d.measured,0),10)
assert.equal(report('2026-12-02').statements[1][0].streak,0)
assert.equal(report('2026-11-30').statements[1][0].streak,2)
console.log('PASS KST, week/month boundary, active time, legacy history, streak gap and isolation')
const {roundRect} = await bundle('client/theme.ts')
const radii = []
const context = {beginPath(){},moveTo(){},closePath(){},arcTo(...args){radii.push(args.at(-1))}}
for (const size of [-0.1912154,0,1,12]) roundRect(context,0,0,size,size,3)
assert.deepEqual(radii,[0.5,0.5,0.5,0.5,3,3,3,3])
console.log('PASS shrinking block final frames')
const {runInNewContext} = await import('node:vm')
const compiled = await build({entryPoints:['client/activity.ts'],bundle:true,format:'iife',globalName:'activity',write:false})
let t = 30
let visibility
const document = {hidden:false,addEventListener(_,fn){visibility=fn}}
const clock = runInNewContext(compiled.outputFiles[0].text+';activity',{document,performance:{now:()=>t}})
clock.startActivity(100)
t += 200
document.hidden=true
visibility()
t += 9000
clock.setPlaying(false)
document.hidden=false
visibility()
t += 3000
clock.setPlaying(true)
t += 400
assert.equal(clock.activeMs(),700)
clock.startActivity()
assert.equal(clock.activeMs(),0)
console.log('PASS restored active time, background, exit dialog and reset')
db.exec(`UPDATE bubble_sessions SET submitted_at=555 WHERE user_id=1 AND day='2026-11-30' AND score=100;
  INSERT INTO credit_ledger(user_id,ref,day,amount,reason,training,created_at) VALUES
  (1,'stage:1:bubble:1','2026-11-30',5,'stage_clear',NULL,100),
  (1,'star:1:stroop:1:2','2026-11-30',5,'star_up',NULL,100),
  (1,'miles:1:hidden:10','2026-11-30',10,'milestone',NULL,100),
  (1,'daily:1:x','2026-11-30',10,'daily_first',NULL,555),
  (1,'levelup:1:2','2026-11-30',20,'level_up',NULL,30),
  (1,'weekly:1:x','2026-11-30',30,'weekly_rank',NULL,555),
  (1,'best:1:x','2026-11-30',20,'best_record',NULL,100),
  (1,'daily:1:y','2026-11-30',10,'daily_first','memory',555),
  (2,'stage:2:bubble:1','2026-11-30',5,'stage_clear',NULL,555)`)
const awards = report('2026-12-01').statements[2]
assert.deepEqual(Object.fromEntries(awards.map(a=>[a.training,a.amount])),
  {bubble:15,stroop:5,hidden:10,blockflow:20,memory:10,null:50})
assert.equal(awards.reduce((n,a)=>n+a.amount,0),110)
console.log('PASS legacy credits, ambiguous matches, unchanged total and account isolation')
const {payouts} = await bundle('src/server/payouts.ts')
db.exec('CREATE TABLE world_grants(user_id,sub,local_ref UNIQUE,reason,status,amount,granted,limited,created_at,updated_at)')
const ts = Date.parse('2026-12-01T06:01:00+09:00')
const pay = (ref,status,granted,offset=0,id=1,sub='test-sub',limit=0) =>
  db.prepare("INSERT INTO world_grants VALUES (?,?,?,'mission',?,10,?,?,?,?)")
    .run(id,sub,ref,status,granted,limit,ts+offset-100000,ts+offset)
pay('daily:1:x','done',10)
pay('stage:1:bubble:1','done',3,0,1,'test-sub',1)
pay('weekly:1:x','pending',null)
pay('other','failed',null)
pay('missing','done',null)
pay('zero','done',0,0,1,'test-sub',1)
pay('wrongAccount','done',10,0,2)
pay('wrongWallet','done',10,0,1,'other-sub')
pay('older','done',10,-86400000)
const walletDB={...local,batch:async q=>q.map(results=>({results}))}
const history=(period,cursor='')=>payouts(walletDB,1,'test-sub',period,cursor,ts+5000)
const week=await history('week')
assert.deepEqual({...week.summary},{entries:7,total:23,count:3,pending:1,pendingAmount:10,checks:2,limits:2})
assert.equal(week.first.day,'2026-11-30')
assert.equal(week.distribution.find(x=>x.training==='bubble').paid,13)
assert.equal(week.items.find(x=>x.state==='partial').stage,1)
assert.equal((await history('today')).summary.total,13)
assert.equal((await history('month')).summary.total,13)
assert(!JSON.stringify(week).includes('test-sub'))
for(let i=0;i<41;i++)pay('bulk'+i,'done',1)
const all=await history('all')
const page2=await history('all',all.next)
const page3=await history('all',page2.next)
assert.equal(all.items.length+page2.items.length+page3.items.length,48)
assert.equal(page3.next,null)
assert.equal(all.summary.total,64)
console.log('PASS confirmed receipts, first payout, partial and failed transfers, KST, wallet isolation and tied pagination')
