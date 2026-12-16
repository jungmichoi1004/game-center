const BOT = `(() => { const bt = window.__bt; let n = 0
  const find = () => { const g = bt.game; for (let s = 0; s < 3; s++) { if (!g.tray[s]) continue; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (bt.canPlace(s, r, c)) return [s, r, c] } return null }
  while (!bt.game.over && n < 3000) { const m = find(); if (!m) break; bt.place(m[0], m[1], m[2]); n++ }
  return bt.game.score })()`
import {api,env,login} from './identity-fixture.mjs'
const session=await login('w'+'a'.repeat(32),'훈련확인')
import {chromium} from 'playwright'
import {build} from 'esbuild'
import {readFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const base=process.env.BASE||'http://localhost:3000'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
const b=await chromium.launch(process.env.CHROME?{channel:'chrome'}:{})
const dir='screenshots/results'
mkdirSync(dir,{recursive:true})
const user={id:1,nickname:'테스트',xp:1200,credits:276,provider:'world',level:7,bestScore:9024}
const rewards=[['레벨 21 달성',20],['미션 · 오늘 첫 훈련 완료',10],['미션 · COMBO 5 달성',25]].map(([reason,amount])=>({reason,amount,world:{state:'done',granted:amount}}))
const result={status:'verified',xp:239,user,rewards,score:6402,stars:3,passed:true,cleared:true,metrics:{kinds:{where:{correct:3,units:3}},accuracy:95,maxCombo:5,sec:30,longest:6,heartsLeft:2,wrong:0,hints:0},next:{unlocked:true}}
const errors=[]
async function test(mode){
 const block=['daily','flow','practice','portal'].includes(mode)
 const game=block?'block-flow':mode
 const p=await b.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true,serviceWorkers:'block'})
 try {
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>errors.push([mode,e.message]))
 let release
 const gate=new Promise(r=>release=r)
 const big=['flow','practice'].includes(mode)
 // Expose the unmodified result renderer only in the four fixture bundles.
 if(!block){
  const out=await build({entryPoints:['client/'+game+'/main.ts'],bundle:true,format:'esm',write:false,plugins:[{name:'fixture',setup(build){
   build.onLoad({filter:/\/play\.ts$/},args=>({loader:'ts',contents:readFileSync(args.path,'utf8')+'\nwindow.renderFixture=renderResult;'}))
  }}]})
  await p.route('**/static/'+game+'.js*',r=>r.fulfill({contentType:'text/javascript',body:out.outputFiles[0].text}))
 }
 await p.route('**/api/**',async r=>{
  const a=new URL(r.request().url()).pathname
  if(!block && !a.endsWith('reward-plan')){
    if(a==='/api/auth/guest')return r.fulfill({json:session})
    const url=new URL(r.request().url())
    const res=await api.request(a.slice(4)+url.search,{headers:{authorization:'Bearer '+session.token}},env)
    return r.fulfill({status:res.status,json:await res.json()})
  }
  if(a.endsWith('submit'))await gate
  const json=a.endsWith('/sessions')?{sessionId:'local1',seed:333,challengeDate:'2026-12-16',engineVersion:'1.0.0'}:a.endsWith('submit')?result:a.endsWith('reward-plan')?{options:[],items:[{id:'blockflow',used:55}],used:276,paid:276,goal:300,sportCap:150,cap:1500,variety:{needed:3},kinds:3,thresholds:[],steady:1,dry:2}:{user,token:'test',missions:[]}
  await r.fulfill({json})
 })
 await p.goto(base+'/games/'+game,{waitUntil:'domcontentloaded',timeout:12000})
 await p.waitForTimeout(750)
 const controls=block?'#result-retry,#result-home,#btn-portal-res,#result-undo':'#scr-result .res-foot button,#btn-portal-res,#scr-result .bt-exitrow button'
 async function visible(label){
   const bad=await p.evaluate(sel=>{
    const buttons=[...document.querySelectorAll(sel)]
    return buttons.length<3?['missing']:buttons.filter(el=>{
     const r=el.getBoundingClientRect()
     return r.top<0||r.bottom>innerHeight+1||r.left<0||r.right>innerWidth+1||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).map(el=>el.id)
   },controls)
   assert.deepEqual(bad,[],mode+' '+label+' '+bad)
 }
 if(block){
   if(big){await p.tap('[data-sheet=settings]');await p.tap('[data-set=bigText]');await p.tap('#sheet-close');await p.waitForTimeout(350)}
   await p.tap('[data-mode='+(mode==='portal'?'flow':mode)+']');await p.tap('#btn-start');await p.waitForTimeout(600)
   await p.evaluate(BOT);await p.waitForSelector('#result.show');await p.waitForTimeout(500)
   await visible('before verification')
   release()
 }else{
   await p.evaluate(({game,result})=>window.renderFixture(game==='hidden'?{n:1,scene:{title:'저녁 준비'},mode:'diff'}:1,result,result,'',false,'ranked'),{game,result})
 }
 const scroller=block?'.result-body':'#scr-result .scroll'
 if(mode!=='practice'){
   await p.waitForSelector('.cr-result summary')
   await p.waitForTimeout(1250)
   await visible('collapsed')
   await p.screenshot({path:dir+'/'+mode+'.png'})
   await p.tap('.cr-result summary')
   await p.waitForSelector('.cr-result details[open]')
 }
 const c=await p.context().newCDPSession(p)
 async function swipe(){
   const r=await p.locator(scroller).boundingBox()
   const t=(type,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:100,y,id:1}]:[]})
   const start=r.y+r.height-24
   await t('touchStart',start)
   for(let k=1;k<=12;k++){await t('touchMove',start-(r.height-48)*k/12);await p.waitForTimeout(16)}
   await t('touchEnd');await p.waitForTimeout(350)
 }
 for(const [width,height] of [[320,568],[360,640],[375,812],[390,844],[640,320]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(150)
   if(!block)await c.send('Page.setFontSizes',{fontSizes:{standard:20,minimum:18}})
   await visible(width)
   const info=await p.locator(scroller).evaluate(el=>{el.scrollTop=0;return [el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth]})
   assert(info[1]<=1,mode+' overflow '+width+' '+info)
   if(width===320&&info[0]>1){
     await swipe()
     assert(await p.locator(scroller).evaluate(el=>el.scrollTop>0),mode+' touch scroll')
     await visible('after swipe')
   }
 }
 if(!block)await c.send('Page.setFontSizes',{fontSizes:{standard:16,minimum:0}})
 await p.setViewportSize({width:360,height:640});await p.waitForTimeout(200)
 await swipe();await visible('end')
 await p.screenshot({path:dir+'/'+mode+'-expanded.png'})
 const target=mode==='portal'?'#btn-portal-res':mode==='daily'?'#result-home':mode==='practice'?'#result-undo':block?'#result-retry':'#btn-res-map'
 const rect=await p.locator(target).boundingBox()
 assert(rect,mode+' '+target)
 await p.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2)
 if(mode==='portal')await p.waitForURL(base+'/')
 else if(mode==='daily')await p.waitForSelector('#btn-start')
 else if(block)await p.waitForFunction(()=>!window.__bt.game.over&&!document.querySelector('#result.show'))
 else await p.waitForSelector('#scr-result',{state:'hidden'})
 console.log('PASS',mode,target)
 }finally{await p.close()}
}
try{
 const outcomes=await Promise.allSettled(['daily','flow','practice','portal','memory','bubble','hidden','stroop'].map(test))
 for(const x of outcomes)if(x.status==='rejected')console.log(x.reason.stack.slice(0,420))
 console.log('page errors',errors.slice(0,6))
 assert(!errors.length&&outcomes.every(x=>x.status==='fulfilled'))
}finally{await b.close()}
