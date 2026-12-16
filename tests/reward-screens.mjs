// Local screens rendered from the built client, real Hono routes and an in-memory test wallet.
import {chromium} from 'playwright'
import {db,env,login,api,query,bundle} from './identity-fixture.mjs'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const base=process.env.BASE||'http://127.0.0.1:8793'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
const sub='w'+'b'.repeat(32)
const session=await login(sub,'단호')
const id=session.user.id
const now=Date.now()
const {rewardDay}=await bundle('src/server/credits.ts')
const day=rewardDay(now)
db.prepare('UPDATE users SET xp=1410 WHERE id=?').run(id)
for(let n=1;n<=30;n++) db.prepare('INSERT INTO bubble_progress(user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES(?,?,?,?,1,?,?)').run(id,n,n===30?3850:6600,n===30?0:3,n===30?null:now,now)
db.prepare("INSERT INTO bubble_sessions(id,user_id,stage,seed,engine_version,status,started_at,submitted_at,score,day) VALUES('old',?,30,1,'test','verified',?,?,3850,?)").run(id,now-86500000,now-86400000,rewardDay(now-86400000))
function fund(sport,reason,ref,amount,t){
 db.prepare('INSERT INTO credit_ledger(user_id,amount,reason,ref,day,is_test,created_at,training) VALUES(?,?,?,?,?,1,?,?)').run(id,amount,reason,ref,day,t,sport)
 db.prepare("INSERT INTO world_grants(ref,local_ref,user_id,sub,amount,reason,status,granted,limited,created_at,updated_at) VALUES(?,?,?,?,?,?,'done',?,0,?,?)").run('test'+ref,ref,id,sub,amount,reason,amount,t,t)
}
for(let n=1;n<=8;n++){
 const t=now-(9-n)*60000
 if(n<=4)db.prepare("INSERT INTO memory_sessions(id,user_id,stage,seed,engine_version,status,started_at,submitted_at,score,day,active_ms) VALUES(?,?,?,1,'test','verified',?,?,2100,?,35000)").run('m'+n,id,n,t-35000,t,day)
 else db.prepare("INSERT INTO hidden_sessions(id,user_id,stage,scene,scene_rev,engine_version,status,started_at,submitted_at,score,day,active_ms) VALUES(?,?,?,'s01',1,'test','verified',?,?,2400,?,45000)").run('h'+n,id,n,t-45000,t,day)
}
fund('memory','daily_first',`daily:${id}:${day}`,20,now-480000)
fund('memory','milestone','miles:'+id+':memory:30',50,now-420000)
fund('memory','level_up','levelup:'+id+':6',20,now-360000)
fund('hidden','practice_count',`mission:${id}:${day}:count5`,10,now-240000)
fund('hidden','level_up','levelup:'+id+':7',20,now-180000)
fund('hidden','best_record',`best:${id}:hidden:${day}`,10,now-120000)
fund('hidden','milestone','miles:'+id+':hidden:20',10,now-60000)
Object.assign(env,{WORLD_API_ON:'1',TRAINING_CREDIT_KEY:'test'.repeat(8),WORLD_PAY_BASE:'https://wallet.invalid'})
globalThis.fetch=async(url,opt)=>{
 assert(String(url).startsWith('https://wallet.invalid/'))
 const body=JSON.parse(opt.body||'{}')
 return Response.json({ok:true,granted:body.amount,limited:false,balance:131630,day_left:1350,items:[]})
}
const {BubbleRun,findChain}=await bundle('src/bubble/engine.ts')
let seed=0,paths=[]
for(;seed<1000;seed++){
 const r=new BubbleRun(30,seed)
 paths=[]
 while(!r.finished){
  const bomb=r.cells.findIndex(c=>c.t===1)
  const path=bomb>=0?[bomb]:findChain(r,{maxLen:8,clams:true})
  paths.push(path)
  if(!r.apply([paths.length*950,...path]))throw Error('bad path')
 }
 if(r.bossWin && r.score>=5380)break
}
assert(seed<1000)
const browser=await chromium.launch(process.env.CHROME?{channel:'chrome'}:{})
const dir='screenshots/reward-balance'
mkdirSync(dir,{recursive:true})
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,serviceWorkers:'block'})
 page.setDefaultTimeout(7500)
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url())
  if(url.origin!==base)return r.abort()
  if(!url.pathname.startsWith('/api/'))return r.continue()
  if(url.pathname==='/api/auth/guest')return r.fulfill({json:session})
  const response=await api.request(url.pathname.slice(4)+url.search,{method:req.method(),headers:{authorization:'Bearer '+session.token,'content-type':'application/json'},body:req.postData()||undefined},env)
  const data=await response.json()
  if(url.pathname==='/api/bubble/sessions' && data.sessionId){
   db.prepare('UPDATE bubble_sessions SET seed=? WHERE id=?').run(seed,data.sessionId)
   data.seed=seed
  }
  if(response.status>=400)console.log('API',url.pathname,response.status,data.error)
  await r.fulfill({status:response.status,json:data})
 })
 const wait=ms=>page.waitForTimeout(ms)
 const shot=async(name,sel)=>{
  await wait(460)
  console.log('capture',name)
  await (sel?page.locator(sel):page).screenshot({path:dir+'/'+name+'.png',animations:'disabled'})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1))
 }
 const open=async(g,n)=>{
  await page.goto(base+'/games/'+g+'?e2e=1#stage-'+n,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(g=>window['__'+g]?.S.progress,g)
  await page.evaluate(([g,n])=>{if(!document.getElementById('cr-preview'))window['__'+g].openStage(n)},[g,n])
  await page.waitForSelector('#cr-preview .cr-box')
 }
 await page.goto(base+'/')
 await page.waitForSelector('#cr-home .cr-go')
 await shot('01-today')
 await open('bubble',30)
 await shot('02-bubble')
 const completeBubble=async()=>{
 await page.locator('#btn-go').click()
 await page.waitForFunction(()=>window.__bubble.debugState()?.started)
 for(const path of paths){
   await page.waitForFunction(()=>!window.__bubble.debugState().busy)
   const state=await page.evaluate(()=>window.__bubble.debugState())
   const pts=path.map(i=>state.centers[i])
   await page.mouse.move(...pts[0])
   await page.mouse.down()
   for(const pt of pts.slice(1))await page.mouse.move(...pt,{steps:3})
   await page.mouse.up()
   await page.waitForFunction(n=>window.__bubble.debugState()?.moves>n,state.moves)
 }
 await page.waitForSelector('#scr-result .cr-follow .cr-track')
 await wait(1400)
 }
 await completeBubble()
 await shot('03-result')
 await page.locator('.cr-result summary').click()
 await page.setViewportSize({width:390,height:1200})
 await shot('03-details','.cr-result')
 await page.setViewportSize({width:390,height:844})
 console.log(await page.locator('.cr-result').innerText())
 await page.goto(base+'/#me')
 await page.waitForSelector('#cr-detail .cr-list')
 await page.waitForSelector('#pay-total strong')
 await shot('04-records')
 await page.setViewportSize({width:390,height:1270})
 await page.locator('#cr-detail').evaluate(e=>e.scrollIntoView({block:'center'}))
 await shot('05-details','#cr-detail')
 await page.setViewportSize({width:390,height:844})
 for(const name of ['memory','hidden','stroop']){
  await open(name,1)
  await shot('start-'+name)
 }
 await page.goto(base+'/games/block-flow')
 await page.waitForSelector('#cr-block summary')
 await shot('start-block')
 await page.locator('#cr-block summary').click()
 await shot('start-block-open')
 await page.locator('[data-mode=practice]').click()
 assert.equal(await page.locator('#cr-block summary').count(),0)
 const rest=150-query("SELECT sum(amount) n FROM credit_ledger WHERE training='bubble'").n
 if(rest)fund('bubble','stage_clear','stage:'+id+':bubble:2',rest,Date.now())
 await open('bubble',30)
 await shot('06-limit')
 await completeBubble()
 assert.match(await page.locator('.cr-result').innerText(),/150 \/ 150 C/)
 await shot('07-limit-result')
 await open('bubble',30)
 for(const width of [320,360,412]){
  await page.setViewportSize({width,height:700})
  await wait(250)
  assert(await page.evaluate(()=>['#goal-modal','.cr-box','#btn-go'].every(k=>{const b=document.querySelector(k).getBoundingClientRect();return b.left>=0 && b.right<=innerWidth+1})))
 }
 await page.goto(base+'/')
 await page.locator('#cr-home [data-tab=me]').click()
 await page.waitForSelector('#cr-detail .cr-list')
 await page.waitForFunction(()=>document.querySelector('#cr-detail').getBoundingClientRect().top<130)
 assert.deepEqual(errors,[])
 console.log('PASS local reward screens')
}finally{await browser.close()}
