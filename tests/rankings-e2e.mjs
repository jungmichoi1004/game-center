import {chromium} from 'playwright'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const res=await build({entryPoints:['src/portal/page.ts'],bundle:true,platform:'node',format:'esm',write:false})
const {renderPortal}=await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].contents).toString('base64'))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const user={id:8,nickname:'단호',avatar:4,level:7,xp:1234}
const people=Array.from({length:58},(_,i)=>({rank:i+1,userId:i+1,nickname:['하늘','봄빛','루나','은하','해솔','소담','지우','단호','별이'][i]||'훈련참여자'+i,avatar:i,score:[18450,16920,15780,14100,13200,13050,12800,12480][i]||12480-i*50}))
const history={previous:11,days:Array.from({length:30},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),rank:i%5===0?null:37-i})),weeks:[{rank:5,week:'2026-W50',range:'12/07 – 12/13',winner:{nickname:'하늘',score:18450}}],growth:[{rank:1,nickname:'단호',mine:true,gain:35}]}
mkdirSync('screenshots',{recursive:true})
try{
for(const width of [320,360,390,412]){
 const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(4000)
 await page.route('**/*',r=>{
   const url=new URL(r.request().url()),p=url.pathname,json=json=>r.fulfill({json})
   if(p==='/')return r.fulfill({contentType:'text/html',body:renderPortal()})
   if(/^\/static\/portal\.(js|css)$/.test(p))return r.fulfill({path:'public'+p})
   if(p==='/api/auth/guest'||p==='/api/me')return json({user,token:'local'})
   if(p==='/api/rankings/history')return json(history)
   if(p.endsWith('/rankings')||p==='/api/rankings/overall'){
     const offset=Number(url.searchParams.get('offset')),period=url.searchParams.get('period')
     if(period==='day')return json({period,me:null,participants:0,top:[]})
     return json({period,key:'2026-W51',participants:58,top:people.slice(offset,offset+50),nearby:people.slice(5,10),me:{...people[7],breakdown:{blockflow:3250,memory:3250,bubble:2400,hidden:1850,stroop:1730}}})
   }
   return r.fulfill({status:404,json:{}})
 })
 await page.goto('https://local.test/#ranking')
 await page.waitForSelector('[data-trend]')
 assert.match(await page.innerText('#rank-body'),/321점/)
 assert.match(await page.innerText('#rank-body'),/3,571점/)
 assert.equal(await page.getAttribute('.league-goal a','href'),'/games/block-flow')
 const overflow=await page.evaluate(()=>[...document.querySelectorAll('#rank-body *')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2&&!x.matches('.pd-name,.rk-name')).map(x=>x.outerHTML.slice(0,100)))
 assert.deepEqual(overflow,[])
 if(width===390){
   await page.screenshot({path:'screenshots/ranking-A.png',animations:'disabled'})
   await page.screenshot({path:'screenshots/ranking-A-full.png',fullPage:true,animations:'disabled',style:'#tabbar{position:absolute;top:auto;bottom:0}body{position:relative}'})
 }
 await page.click('[data-star="7"]')
 await page.click('[data-view="라이벌"]')
 assert.equal(await page.locator('.rank-row').count(),1)
 await page.click('[data-view="전체 순위"]')
 await page.click('[data-offset="50"]')
 await page.waitForSelector('[data-offset="0"]')
 assert.equal(await page.locator('.rank-row').count(),8)
 await page.click('[data-days="30"]')
 assert.equal(await page.locator('[data-trend] circle').count(),24)
 await page.click('[data-period=day]')
 await page.waitForSelector('[href="#games"]')
 await page.click('[data-period=week]')
 for(const name of ['memory','bubble','hidden','blockflow','stroop']){
   await page.click('[data-rank-game='+name+']')
   await page.waitForSelector('.league-goal')
   assert.ok((await page.getAttribute('.league-goal a','href')).endsWith(name==='blockflow'?'block-flow':name))
 }
 assert.deepEqual(errors,[])
 console.log('PASS mobile ranking',width)
 await page.close()
}
} finally {await browser.close()}
