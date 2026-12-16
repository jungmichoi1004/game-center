import assert from 'node:assert/strict'
import {db,DB,query,request,login,bundle,pair} from './identity-fixture.mjs'
const sub='n'+'a'.repeat(32),ws='w'+'b'.repeat(32)
const n=await login(sub,'이전이름'), w=await login(ws,'새이름'),other=await login('w'+'c'.repeat(32),'이전이름','2'.repeat(64))
const a=n.user.id,b=w.user.id
const link=(u,action,nonce,status)=>request('/training/link',u.token,{action,nonce},status)
const state=async u=>(await request('/training/summary',u.token)).link
assert.equal((await login(sub,'')).user.nickname,'이전이름')
await login(sub,'위조','wrong',401)
await link(w,'offer',null,409)
await link(n,'offer')
assert.equal(await state(other),null)
const stale=(await state(w)).nonce
await link(other,'confirm',stale,409)
await link(n,'cancel')
await link(n,'offer')
const late=(await state(w)).nonce
db.exec('UPDATE training_offers SET expires_at=0')
await link(w,'confirm',late,409)
await link(w,'confirm',stale,409)
await link(n,'offer')
await login(sub,'이전이름',null)
assert.equal(await state(w),null)
await link(n,'offer',null,409)
const again=await login(sub,'이전이름')
await link(again,'offer')
const nonce=(await state(w)).nonce
db.exec(`UPDATE users SET xp=100,best_score=50 WHERE id=${a};
UPDATE users SET xp=120,best_score=45 WHERE id=${b};
INSERT INTO sessions(id,user_id,mode,seed,engine_version,status,started_at,submitted_at,score,day)
VALUES ('x',${a},'flow',1,'t','verified',1,2,50,'2026-12-15'),('y',${b},'flow',1,'t','verified',1,2,45,'2026-12-15');
INSERT INTO bubble_wallet VALUES(${a},10,2,2,1,1),(${b},20,2,1,1,2);
INSERT INTO credit_ledger(user_id,amount,reason,ref,day,created_at)
VALUES (${a},5,'stage_clear','stage:${a}:memory:1','2026-12-15',100),(${b},10,'daily_first','daily:${b}:2026-12-15','2026-12-15',101);
INSERT INTO world_grants(ref,local_ref,user_id,sub,amount,reason,status,granted,created_at,updated_at)
VALUES('paid','daily:${b}:2026-12-15',${b},'${ws}',10,'mission','done',10,101,102);`)
for(const name of ['memory','hidden','bubble','stroop']){
 db.exec(`INSERT INTO ${name}_progress(user_id,stage,best_score,stars,plays,cleared_at,updated_at)
 VALUES(${a},1,125,2,1,2,3),(${b},1,100,3,2,4,5)`)
}
for(const table of ['hidden','stroop','bubble']){
 const fields=table==='hidden'?'scene,scene_rev':'seed'
 const value=table==='hidden'?"'s01',1":'1'
 db.exec(`INSERT INTO ${table}_sessions(id,user_id,stage,${fields},engine_version,status,started_at,submitted_at,score,stars,day)
 VALUES('past',${a},1,${value},'t','verified',1,2,125,2,'2026-12-15'),
 ('today',${b},1,${value},'t','verified',1,2,100,3,'2026-12-15')`)
}
db.exec(`UPDATE hidden_progress SET kk=1,best_sec=5 WHERE user_id=${a};
INSERT INTO memory_sessions(id,user_id,stage,seed,engine_version,status,started_at,submitted_at,score,stars,day)
VALUES('old',${a},1,1,'t','verified',1,2,125,2,'2026-12-15'),('new',${b},1,1,'t','verified',1,2,100,3,'2026-12-15');
CREATE TRIGGER simulate_failure BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT,'failure'); END;`)
await link(w,'confirm',nonce,503)
assert.equal(query('SELECT count(*) n FROM training_links').n,0)
assert.equal(query("SELECT user_id FROM sessions WHERE id='x'").user_id,a)
assert.equal(query('SELECT xp FROM users WHERE id=?',b).xp,120)
db.exec('DROP TRIGGER simulate_failure')
await link(w,'confirm',nonce)
await link(w,'confirm',nonce,409)
await request('/me',n.token,null,403)
assert.equal(query('SELECT count(*) n FROM users WHERE id=?',a).n,0)
assert.equal(query('SELECT count(*) n FROM training_link_backup').n>10,true)
for(const name of ['memory','hidden','bubble','stroop']){
 const row=query('SELECT * FROM '+name+'_progress WHERE user_id=?',b)
 assert.deepEqual([row.stars,row.best_score,row.plays,row.cleared_at],[3,125,3,2])
}
assert.equal(query('SELECT best_sec FROM hidden_progress').best_sec,5)
assert.equal(query('SELECT pearls FROM bubble_wallet').pearls,30)
assert.equal(query('SELECT rainbow FROM bubble_wallet').rainbow,2)
const merged=await request('/rankings/overall?period=all',w.token)
assert.equal(merged.participants,1)
assert.equal(merged.me.score,550)
for(const path of ['/rankings','/hidden/rankings','/memory/rankings','/bubble/rankings','/stroop/rankings']){
 const board=await request(path+'?period=all',w.token)
 assert.equal(board.participants,1)
 assert.equal(board.me.score,path==='/rankings'?50:125)
}
assert.equal((await state(w)).action,'linked')
assert.equal((await request('/training/summary',w.token)).flow.plays,2)
const user=(await request('/me',w.token)).user
assert.deepEqual([user.nickname,user.xp,user.credits,user.bestScore],['새이름',220,10,50])
assert.equal(query('SELECT SUM(granted) paid FROM world_grants').paid,10)
const {grantCredits}=await bundle('src/server/credits.ts')
const result=await grantCredits(DB,{dailyCreditCap:1500},b,5,'stage_clear','stage:'+b+':memory:1',Date.now())
assert.equal(result.duplicate,true)
const bridge=await login(sub,'이전이름')
assert.deepEqual([bridge.user.id,bridge.user.nickname],[b,'새이름'])
assert.equal((await login(ws,'변경한이름')).user.id,b)
assert.equal((await login(sub,'별명')).user.nickname,'변경한이름')
db.exec("UPDATE user_tokens SET training_until=1 WHERE training_until IS NOT NULL")
await request('/me',bridge.token,null,403)
await login(sub,'낯선이름','3'.repeat(64),403)
await login(sub,'별명',null,403)
assert.equal(query('SELECT COUNT(*) n FROM training_links').n,1)
assert.equal((await request('/me',w.token)).user.formerId,a)
db.exec('UPDATE users SET hidden_at=100 WHERE id='+b)
await login(sub,'탈퇴',pair,403)
const {purgeDue}=await bundle('src/server/world.ts')
db.exec('UPDATE users SET purge_after=200 WHERE id='+b)
assert.equal(await purgeDue(DB),1)
for(const t of ['training_links','training_link_backup','training_offers','training_reentry']){
 assert.equal(query('SELECT COUNT(*) n FROM '+t).n,0,t)
}
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0)
console.log('PASS pairing, cancellation, mismatches, rollback, sessions, progress, XP, wallet, deduplication, re-entry, withdrawal')
