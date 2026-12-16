import assert from 'node:assert/strict'
import {DB,db,login,bundle,query,request} from './identity-fixture.mjs'
const {awardForSubmission,rewardPreview}=await bundle('src/server/rewards.ts')
const {creditWrite,rewardDay}=await bundle('src/server/credits.ts')
const {user,token}=await login('w'+'c'.repeat(32),'보상테스트')
const u=query('SELECT * FROM users WHERE id=?',user.id)
const settings={dailyCreditCap:1500,levelUpReward:20,bestRecordReward:10,missionRewards:{}}
let now=Date.parse('2026-12-16T08:00:00+09:00')
const clock=Date.now
Date.now=()=>now
const id=u.id
let seq=0
async function play(game,stage=1,stars=1,best=false){
  const table=game+'_sessions', sid=String(++seq)
  now+=60000
  db.prepare(`INSERT INTO ${table} (id,user_id,stage,seed,engine_version,status,started_at) VALUES(?,?,?,1,'test','open',?)`).run(sid,id,stage,now-40000)
  const s={game,stage,score:4500,stars,best,daily:false,passed:true,now,xpGain:1}
  const submit=()=>awardForSubmission({env:{DB}},settings,u,s,sid,[
    DB.prepare(`UPDATE ${table} SET status='verified',score=4500,submitted_at=?,day=? WHERE id=?`).bind(now,rewardDay(now),sid),
    DB.prepare('UPDATE users SET xp=xp+1 WHERE id=?').bind(id)])
  const r=await submit()
  assert.equal(await submit(),null)
  u.xp++
  return r.rewards.map(x=>x.kind)
}
assert.equal(rewardDay(Date.parse('2026-12-16T05:59:59+09:00')),'2026-12-15')
assert.equal(rewardDay(Date.parse('2026-12-16T06:00:00+09:00')),'2026-12-16')
assert.equal((await request('/training/reward-plan?game=bubble&stage=30',token)).sportCap,150)
await request('/training/reward-plan?game=other',token,null,400)
assert.deepEqual(await play('memory'),['stage_clear','daily_first'])
assert.deepEqual(await play('memory'),[])
assert.deepEqual(await play('memory'),[])
assert.deepEqual(await play('memory'),['steady'])
assert.deepEqual(await play('stroop'),['stage_clear','practice_count'])
db.prepare('INSERT INTO bubble_progress(user_id,stage,best_score,plays,stars,updated_at) VALUES(?,30,3850,1,0,?)').run(id,now)
const prev=await rewardPreview(DB,u,settings,'bubble',30)
assert.equal(prev.total,12+50+8+10+60)
assert.deepEqual(await play('bubble',30,3,true),['stage_clear','milestone','star_up','star_up','best_record','balanced'])
assert.deepEqual(await play('bubble',30,3,true),[])
assert.equal((await rewardPreview(DB,u,settings,'bubble',30)).total,0)
for(let i=1;i<=24;i++)await play('bubble',i,3,true)
const plan=await rewardPreview(DB,u,settings,'bubble',30)
assert.equal(plan.items.find(x=>x.id==='bubble').used,150)
assert.equal(plan.shared,0) // wallet disconnected
assert.equal(plan.paid,0)
assert.equal(query("SELECT count(*) n FROM credit_ledger WHERE reason='balanced'").n,1)
assert.equal(query("SELECT count(*) n FROM credit_ledger WHERE reason='best_record'").n,1)
assert.equal((await rewardPreview(DB,u,settings,'bubble',30)).total,0)
assert.equal((await rewardPreview(DB,u,settings,'memory',3)).total>0,true)
assert.equal((await rewardPreview(DB,u,settings,'bubble',30)).kinds,3)
assert.equal((await creditWrite(DB,{...settings,dailyCreditCap:plan.used+2},id,{training:'memory',reason:'practice_count',ref:'limited',amount:10},now).first()).amount,2)
const ref='stage:'+id+':bubble:30'
db.prepare(`INSERT INTO world_grants(ref,local_ref,user_id,sub,amount,reason,status,granted,limited,created_at,updated_at)
 VALUES(?,?,?,?,12,'mission','done',7,1,?,?)`).run('late',ref,id,u.external_id.slice(6),now,now+86400000)
assert.equal((await rewardPreview(DB,u,settings)).paid,0)
now+=86400000
const next=await rewardPreview(DB,u,settings)
assert.equal(next.paid,7)
assert.equal(next.items.find(x=>x.id==='bubble').paid,7)
assert.equal(next.used,0)
assert.deepEqual(await play('bubble',30,3,true),['best_record','daily_first'])
console.log('PASS wallet isolation, duplicate replay, day reset, 3-sport reward, record, repetition, milestone, caps')

// Thirty minutes at two minutes per first clear, two stars, no level change.
const member=await login('w'+'d'.repeat(32),'시뮬레이션')
const sim=query('SELECT * FROM users WHERE id=?',member.user.id)
const start=now
for(let stage=1;stage<=5;stage++)for(const game of ['memory','bubble','stroop']){
  const table=game+'_sessions', sid='sim'+ ++seq
  db.prepare(`INSERT INTO ${table}(id,user_id,stage,seed,engine_version,status,started_at) VALUES(?,?,?,1,'test','open',?)`).run(sid,sim.id,stage,now)
  now+=120000
  await awardForSubmission({env:{DB}},settings,sim,{game,stage,score:4500,stars:2,daily:false,passed:true,now,xpGain:1},sid,[
    DB.prepare(`UPDATE ${table} SET status='verified',score=4500,submitted_at=?,day=? WHERE id=?`).bind(now,rewardDay(now),sid),
    DB.prepare('UPDATE users SET xp=xp+1 WHERE id=?').bind(sim.id)])
  sim.xp++
}
const summary=await rewardPreview(DB,sim,settings)
assert.equal(now-start,1800000)
assert.equal(summary.count,15)
assert.equal(summary.used,285)
console.log('PASS delayed partial receipt, 30-minute scenario',summary.used)
Date.now=clock
