import {chromium,webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
export async function checkFrames({api,env,bundle,device,ticket,worldCall,world,center,setWorldDown}){
const {renderPortal}=await bundle('src/portal/page.ts')
const engine=process.env.WEBKIT?webkit:chromium
const browser=await engine.launch({executablePath:process.env.WEBKIT?undefined:process.env.CHROME_PATH})
try{
 for(const test of ['logout','reset','closed','switch','storage','expired','resume','logoutAll','offline','reconnect','reloadBlip','appSwitch','appSwitchSlow']){
 const devices={'1':device(),'2':device(1)}
 const errors=[]
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}})
 page.on('pageerror',e=>errors.push(e.message))
 const trace=[]
 let netDown=false,netSlow=false
 if(test==='storage')await page.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined});Storage.prototype.setItem=()=>{throw Error('unavailable')}})
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin===world&&url.pathname==='/api/member/training-ticket'){
    const location=center+'/#t='+await ticket(devices[await page.evaluate(()=>window.who)])
    // WebKit's request interception cannot fulfill a 302. The issuer response
    // itself is asserted in ticket() before navigating the mock frame.
    if(process.env.WEBKIT)return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(location)+')</script>'})
    return route.fulfill({status:302,headers:{location}})
  }
  if(url.origin===world)return route.fulfill({contentType:'text/html',body:'<body><script>window.acked=false;addEventListener("message",e=>{if(e.data.type==="obw:logout-result")window.acked=true})</script></body>'})
  if(url.origin===center){
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:renderPortal()})
   if(url.pathname.startsWith('/static/portal.'))return route.fulfill({body:readFileSync((process.env.SESSION_BROWSER)+url.pathname),contentType:url.pathname.endsWith('js')?'application/javascript':'text/css'})
   if(url.pathname.startsWith('/api/')){
     if(netDown){trace.push(url.pathname+' net');return route.abort('internetdisconnected')}
     if(netSlow&&url.pathname==='/api/auth/session'){trace.push(url.pathname+' slow');await new Promise(r=>setTimeout(r,12000))}
     const r=await api.request(url.pathname.slice(4)+url.search,{method:req.method(),body:req.postData()??undefined,headers:req.headers()},env)
     trace.push(url.pathname+' '+r.status)
     return route.fulfill({status:r.status,contentType:'application/json',body:await r.text()})
   }
  }
  return route.fulfill({status:404})
 })
 await page.goto(world+'/hub')

 await page.addScriptTag({path:'../onebraincenter/deploy-proxy/dist/static/metaverse/mv-hub-frame.js'})
 async function open(id){
   await page.evaluate(id=>{
     window.who=id
     const app={id:'train',nm:'트레이닝센터',ticket:'training',url:'https://training.ilovebrain.kr/'}
     window.HUBF.open(app,{all:[app],me:()=>window.who?{login_id:window.who}:null,icon:()=>'<div class="hf-ic"></div>'})
   },id)
   const f=await (await page.waitForSelector('iframe',{state:'attached',timeout:2500})).contentFrame()
   await f.waitForURL(u=>u.origin===center,{timeout:5000})
   await f.waitForFunction(()=>window.__portal,undefined,{timeout:5000})
   return f.evaluate(()=>({id:window.__portal.profile?.id,gate:!!document.querySelector('#members-gate')}))
 }
 const before=await open('1')

 assert(before.id&&!before.gate,test+' initial login '+trace.join(','))
 if(test==='offline'||test==='reconnect'||test==='reloadBlip'){
   const f=page.frames().find(x=>x.url().startsWith(center))
   if(test==='offline'){
     // A short network loss or one failed World check must not stop the game.
     await f.evaluate(()=>window.dispatchEvent(new Event('offline')))
     await page.waitForTimeout(1500)
     assert.equal(await f.locator('#members-gate').count(),0,'offline blip shows gate')
     setWorldDown(true)
     await f.evaluate(()=>window.dispatchEvent(new Event('online')))
     await page.waitForTimeout(1500)
     assert.equal(await f.locator('#members-gate').count(),0,'one failed check shows gate')
     setWorldDown(false)
     await page.waitForTimeout(4000) // retry after 3s succeeds
     assert.equal(await f.locator('#members-gate').count(),0,'recovered check shows gate')
     assert(trace.filter(t=>t==='/api/auth/session 200').length>=1,trace.join(','))
     // World stays unreachable: after several failed checks the re-entry screen appears.
     setWorldDown(true)
     await f.evaluate(()=>window.dispatchEvent(new Event('online')))
     await f.locator('#members-gate').waitFor({timeout:60000})
     assert.match(await f.innerText('#members-gate'),/인터넷/)
     setWorldDown(false)
   }else if(test==='reloadBlip'){
     // Opening the next page while World cannot be reached for a moment must not show the gate.
     setWorldDown(true)
     setTimeout(()=>setWorldDown(false),1500)
     await f.goto(center+'/?reload')
     await f.waitForFunction(()=>window.__portal?.profile?.id,null,{timeout:15000})
     assert.equal(await f.locator('#members-gate').count(),0,'reload blip shows gate')
     assert(trace.some(t=>t==='/api/me 503'),trace.join(','))
   }else{
     await f.goto(center+'/?reload')
     await f.waitForFunction(()=>window.__portal?.profile?.id,null,{timeout:4000})
     assert.equal(await f.evaluate(()=>window.__portal.profile.id),before.id)
   }
 }else if(test==='appSwitch'){
   // Leave for another app (e.g. KakaoTalk) and come back while the phone network is not ready yet.
   await page.evaluate(()=>HUBF.close())
   const f=page.frames().find(x=>x.url().startsWith(center))
   await f.waitForFunction(()=>document.documentElement.style.visibility==='hidden',null,{timeout:3000})
   netDown=true
   await page.evaluate(()=>HUBF.open({id:'train',nm:'트레이닝센터',ticket:'training',url:'https://training.ilovebrain.kr/'}))
   await f.waitForFunction(()=>document.documentElement.style.visibility!=='hidden',null,{timeout:5000})
   await page.waitForTimeout(9000) // several failed tries with no network
   assert.equal(await f.locator('#members-gate').count(),0,'no network after app switch shows gate '+trace.join(','))
   assert(trace.filter(t=>t==='/api/auth/session net').length>=2,trace.join(','))
   netDown=false
   const n=trace.length
   for(let i=0;i<40&&!trace.slice(n).includes('/api/auth/session 200');i++)await page.waitForTimeout(500)
   assert(trace.slice(n).includes('/api/auth/session 200'),'recheck after network back '+trace.slice(n).join(','))
   assert.equal(await f.locator('#members-gate').count(),0)
 }else if(test==='appSwitchSlow'){
   // Come back while the network is up but very slow: no long blank screen, no re-entry screen.
   await page.evaluate(()=>HUBF.close())
   const f=page.frames().find(x=>x.url().startsWith(center))
   await f.waitForFunction(()=>document.documentElement.style.visibility==='hidden',null,{timeout:3000})
   netSlow=true
   const t0=Date.now()
   await page.evaluate(()=>HUBF.open({id:'train',nm:'트레이닝센터',ticket:'training',url:'https://training.ilovebrain.kr/'}))
   await f.waitForFunction(()=>document.documentElement.style.visibility!=='hidden',null,{timeout:5000})
   assert(Date.now()-t0<4500,'blank for '+(Date.now()-t0)+'ms')
   netSlow=false
   await page.waitForTimeout(14000)
   assert.equal(await f.locator('#members-gate').count(),0,'slow network shows gate '+trace.join(','))
 }else if(test==='resume'||test==='logoutAll'){
   await page.evaluate(()=>HUBF.close())
   const f=page.frames().find(x=>x.url().startsWith(center))
   await f.waitForFunction(()=>document.documentElement.style.visibility==='hidden',null,{timeout:3000})
   if(test==='logoutAll')await worldCall(devices['1'],'logout-all')
   await page.evaluate(()=>HUBF.open({id:'train',nm:'트레이닝센터',ticket:'training',url:'https://training.ilovebrain.kr/'}))
   await f.waitForFunction(()=>document.documentElement.style.visibility!=='hidden',null,{timeout:3000})
   assert.equal(await f.locator('#members-gate').count(),test==='logoutAll'?1:0)
 }else {
   if(test==='expired'){
     const f=page.frames().find(x=>x.url().startsWith(center))
     const old=await ticket(devices['1'])
     await worldCall(devices['1'],'logout')
     await f.goto(center+'/?again#t='+old)
     await f.locator('#members-gate').waitFor({timeout:5000})
   }
   if(test==='closed')await page.evaluate(()=>HUBF.reset())
   if(['logout','closed'].includes(test)){
     await worldCall(devices['1'],'logout')
     assert.deepEqual(await page.evaluate(()=>HUBF.endSession()),[])
   }else await page.evaluate(()=>HUBF.reset())
   const after=await open(test==='switch'?'2':null)
   if(test==='switch')assert(after.id&&after.id!==before.id&&!after.gate)
   else assert(!after.id&&after.gate,test)
   if(test==='storage')assert(!trace.some(t=>t.includes('auth/guest')))
 }
 assert.deepEqual(errors,[])
 console.log('PASS hub',test)
 await page.close()
 }
}finally{await browser.close()}
}
