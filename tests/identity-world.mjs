// Run from the center with the two issuer repositories checked out alongside it.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {db,DB,api,env,query,request,login,bundle} from './identity-fixture.mjs'
const {trainingTicket}=await bundle('../onebraincenter/mail-worker/src/training-ticket.js')
const {trainingSub,trainingPair,mintTrainingToken}=await bundle('../neurometric-member/functions/_training.js')
const {onRequestPost}=await bundle('../neurometric-member/functions/api/training-lookup.js')
const shared=randomUUID(),secret=env.TRAINING_TOKEN_SECRET
const remote={DB,TRAINING_TOKEN_SECRET:secret,TRAINING_PAIR_SECRET:shared}
db.exec(`CREATE TABLE haa_links(neuro_user_id TEXT UNIQUE,haa_member_id TEXT UNIQUE,nickname TEXT,first_linked_at INTEGER);
CREATE TABLE haa_sync_state(k TEXT,v TEXT);
CREATE TABLE app_users(id TEXT PRIMARY KEY,role TEXT,status TEXT,deleted INTEGER,must_change_password INTEGER);`)
// Separate the provider's user table from the training center's user table.
remote.DB={prepare:sql=>DB.prepare(sql.replace('FROM users ','FROM app_users '))}
let offline=false
globalThis.fetch=async(url,opts)=>{
  assert.equal(url,'https://neuro.ilovebrain.kr/api/training-lookup')
  assert(!opts.body.includes('world-test-'))
  if(offline)throw Error('offline')
  return onRequestPost({request:new Request(url,opts),env:remote})
}
const ticket=async (id,nick='이상학')=>(await trainingTicket(env.TRAINING_TOKEN_SECRET_WORLD,'world-test-'+id,nick,Date.now(),'woman',shared)).ticket
const enter=(ticket,extra={},status)=>request('/auth/member','',{ticket,discovery:1,...extra},status)
const agree=preview=>({decision:'merge',challenge:preview.challenge,consent:true})
const prior=async id=>{
 db.prepare("INSERT INTO app_users VALUES(?,'member','approved',0,0)").run('app-'+id)
 db.prepare('INSERT INTO haa_links VALUES(?,?,NULL,0)').run('app-'+id,'world-test-'+id)
 const sub=await trainingSub('app-'+id,secret)
 const old=await login(sub,'상학',null)
 db.prepare('UPDATE users SET xp=125 WHERE id=?').run(old.user.id)
 return old
}
const count=()=>query('SELECT count(*) n FROM users').n
const old=await prior(1),t=await ticket(1)
assert(!Buffer.from(t.split('.')[0],'base64url').toString().includes('world-test-'))
const raw=JSON.parse(Buffer.from(t.split('.')[0],'base64url'))
const forged=new Request('https://test.invalid/',{method:'POST',body:JSON.stringify({...raw,signature:'0'.repeat(64)})})
assert.equal((await onRequestPost({request:forged,env:remote})).status,403)
await enter(t,{discovery:0},409)
const {preview}=await enter(t)
assert.deepEqual([preview.previous,preview.current,preview.xp,preview.existing],['상학','이상학',125,false])
assert.equal(count(),1)
await enter(t,{...agree(preview),consent:false},409)
await enter(t,{...agree(preview),decision:'later'},409)
await enter(t,{...agree(preview),challenge:'other'},409)
await enter(await ticket(2),agree(preview),409)
db.exec('UPDATE users SET xp=126')
await enter(t,agree(preview),409)
db.exec("UPDATE users SET xp=125; UPDATE haa_links SET haa_member_id='changed'")
await enter(t,agree(preview),409)
db.exec("UPDATE haa_links SET haa_member_id='world-test-1'; UPDATE app_users SET must_change_password=1")
assert.equal((await enter(t,{},409)).error,'neuro_confirmation_required')
db.exec('UPDATE app_users SET must_change_password=0')
offline=true
await enter(t,{},503)
offline=false
remote.TRAINING_PAIR_SECRET=randomUUID()
await enter(t,{},503)
remote.TRAINING_PAIR_SECRET=shared
db.exec("CREATE TRIGGER fail_merge BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT,'test'); END;")
await enter(t,agree(preview),409)
assert.equal(count(),1)
assert.equal(query('SELECT count(*) n FROM training_links').n,0)
db.exec('DROP TRIGGER fail_merge')
const merged=await enter(t,agree(preview))
assert.equal(count(),1)
assert.equal(merged.merged,true)
assert.deepEqual([merged.user.nickname,merged.user.xp,merged.user.formerId],['이상학',125,old.user.id])
await enter(t,agree(preview),401)
await request('/me',old.token,null,403)
const renamed=await enter(await ticket(1,'변경완료'))
assert.equal(renamed.user.id,merged.user.id)
assert.equal(renamed.user.nickname,'변경완료')
const nEntry=async (id,status)=>enter(await mintTrainingToken({secret},{sub:await trainingSub('app-'+id,secret),nick:'상학',pair:await trainingPair('world-test-'+id,shared)}),{},status)
assert.equal((await nEntry(1)).user.id,merged.user.id)
const world=await enter(await ticket(2,'상학'))
offline=true
assert.equal((await enter(await ticket(2))).retryLookup,true)
offline=false
await nEntry(2,403)
assert.equal(count(),2)
await prior(2)
db.exec("INSERT INTO haa_sync_state VALUES('fail_since','1')")
assert.equal((await enter(await ticket(2))).retryLookup,true)
db.exec('DELETE FROM haa_sync_state')
const second=await ticket(2),secondPreview=(await enter(second)).preview
assert(secondPreview.existing)
assert.equal((await enter(second,{decision:'later',challenge:secondPreview.challenge})).user.id,world.user.id)
assert.equal(count(),3)
const next=await ticket(2),confirm=agree((await enter(next)).preview)
const results=await Promise.all([0,1].map(()=>api.request('/auth/member',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket:next,...confirm})},env)))
assert.equal(results.filter(r=>r.status===200).length,1)
assert.equal(count(),2)
assert.equal(query('SELECT xp FROM users WHERE id=?',world.user.id).xp,125)
assert.equal(query('SELECT count(*) n FROM training_link_backup WHERE kind=\'users\'').n,4)
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0)
console.log('PASS World discovery, consent, unlinked names, changed link, outage, rollback, first entry, defer, repeat, concurrent confirmation')


if(process.env.BASE){
 const base=process.env.BASE
 assert.equal(new URL(base).hostname,'127.0.0.1')
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
 try{
   await prior(3)
   for(const width of [320,390,430]){
     const page=await browser.newPage({viewport:{width,height:720},isMobile:true,hasTouch:true,serviceWorkers:'block'})
     page.setDefaultTimeout(6000)
     const errors=[]
     page.on('pageerror',e=>errors.push(e.message))
     await page.route('**/api/**',async route=>{
       const req=route.request(),url=new URL(req.url())
       const response=await api.request(url.pathname.slice(4)+url.search,{method:req.method(),headers:req.headers(),body:req.postData()??undefined},env)
       await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
     })
     await page.route('https://world.ilovebrain.kr/**',r=>r.fulfill({body:'hub'}))
     await page.goto(base+'/#t='+await ticket(width===430?4:3))
     const modal=page.locator('#training-merge')
     await modal.waitFor()
     assert(!page.url().includes('#t='))
     assert(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth))
     assert.match(await modal.innerText(),/상학/)
     assert(await modal.locator('.primary').isDisabled())
     if(width===320){
       await modal.getByText(/나중에 하기/).click()
       await page.waitForURL('https://world.ilovebrain.kr/hub')
       assert.equal(count(),3)
     }else {
       await modal.locator('input').check()
       assert(await modal.locator('.primary').isEnabled())
       if(width===390){
         await modal.locator('.primary').click()
         await page.waitForFunction(()=>window.__portal?.profile?.formerId)
         assert.equal(await page.evaluate(()=>window.__portal.profile.xp),125)
         assert.match(await page.innerText('#toast'),/통합했어요/)
         assert.equal(count(),3)
         await enter(await ticket(4))
         await prior(4)
       }else{
         await modal.getByText('나중에 하기',{exact:true}).click()
         await page.waitForFunction(()=>window.__portal?.profile)
         assert.equal(count(),5)
       }
     }
     assert.deepEqual(errors,[])
     await page.close()
   }
   console.log('PASS 320/390/430px first entry, consent, defer, return to World, existing profile')
 } finally {await browser.close()}
}
