// All API responses are fixtures, including on a deployed public page.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const base=process.env.BASE || 'http://localhost:3000'
const browser=await chromium.launch()
mkdirSync('screenshots',{recursive:true})
const user={id:1,nickname:'단호',level:7,xp:1330,provider:'world',avatar:3,credits:99999}
const training=['memory','hidden','bubble','stroop','blockflow']
const today='2026-12-20',week='2026-12-14',month='2026-12-01'
const days=training.map((name,i)=>({training:name,day:'2026-12-'+(16+i),plays:[3,2,3,3,1][i],
  best:1500+i*100,measured:[3,2,3,3,1][i],ms:[9,6,8,7,5][i]*60000}))
const report={days,today,week,month,recent:week,streak:5,earnings:[{day:today,training:'memory',amount:99999}],goals:[{training:'memory',stage:5,amount:5}]}
const stages=Object.fromEntries(training.slice(0,4).map((n,i)=>[n,{total:[30,100,30,15][i],cleared:[4,9,7,3][i],stars:8}]))
const distribution=training.slice(0,4).map((name,i)=>({training:name,day:today,paid:[20,10,25,30][i]}))
const first={training:'memory',reason:'daily_first',state:'paid',day:'2026-11-26',paid:10}
const entries=[['stroop',10,3],['bubble',5,7],['memory',10,0],['stroop',10,2],['hidden',10,0],['memory',10,0],['bubble',10,0],['stroop',10,0],['bubble',5,6],['bubble',5,5]]
  .map(([training,paid,stage],i)=>({training,paid,stage,state:'paid',day:i<3?today:'2026-12-17',reason:stage?'stage_clear':'daily_first'}))
const special=['partial','pending','limited','check'].map((state,i)=>({...first,state,paid:i?0:3,day:today}))
try{
 for(const width of [320,360,376,390,412]){
  const p=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  p.setDefaultTimeout(10000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  let fail=true
  await p.route('**/api/**',async r=>{
    const u=new URL(r.request().url()),send=json=>r.fulfill({json})
    if(u.pathname==='/api/auth/guest')return send({user,token:'mock'})
    if(u.pathname==='/api/me')return send({user})
    if(u.pathname==='/api/training/summary')return send({user,stages,report,flow:{plays:5,best:3210}})
    if(u.pathname==='/api/world/balance')return send({on:true,balance:131630,dayLeft:1500,reconciliation:'mismatch'})
    if(u.pathname!=='/api/training/payouts')return r.fulfill({status:404,json:{}})
    const period=u.searchParams.get('period')
    if(period==='month' && fail){fail=false;return r.fulfill({status:503,json:{}})}
    if(period==='today')await p.waitForTimeout(350)
    const items=period==='all'?[...entries,first]:period==='today'?special:entries
    const summary={entries:items.length,total:items.reduce((n,i)=>n+i.paid,0),count:items.filter(i=>i.paid).length,
      pendingAmount:period==='today'?60:0,pending:period==='today'?1:0,limits:period==='today'?2:0,checks:period==='today'?1:0}
    return send({period,summary,start:{today,month,week,all:''}[period],today,week,items,first,distribution,next:null})
  })
  await p.goto(base+'/#me',{waitUntil:'domcontentloaded'})
  const total=p.locator('#pay-total strong'),choose=key=>p.locator('[data-span='+key+']').click()
  await total.waitFor()
  assert.equal(await total.innerText(),'+85 C')
  assert.match(await p.locator('.first-pay').innerText(),/2026.11.26/)
  assert.equal(await p.locator('#wallet').innerText(),'131,630 C')
  assert.equal(await p.locator('.habit-week .done').count(),5)
  assert.equal(await p.locator('.recommend a').getAttribute('href'),'/games/memory#stage-5')
  assert.equal(await p.locator('.habit-item.earned,.habit-item .earned').count(),4)
  assert(!/99,999|적립 없음|undefined/.test(await p.locator('#me-body').innerText()))
  assert.deepEqual(await p.locator('#tab-me .page-title').allTextContents(),['내 기록'])
  assert.equal(await p.locator('#tab-me .me-name').count(),1)
  assert(await p.evaluate(()=>{
    const boxes=['.me-card','#me-body h2.page-title','#pay-panel','#training-report'].map(s=>document.querySelector(s).getBoundingClientRect())
    return boxes.every((box,i)=>box.width>0 && (!i || boxes[i-1].bottom<=box.top))
  }))
  const toggle=p.locator('.me-card summary')
  assert.match(await toggle.innerText(),/내 프로필/)
  assert.equal(await p.locator('.me-extra').isVisible(),false)
  assert.ok((await toggle.boundingBox()).height<=90)
  await toggle.click()
  assert.match(await p.locator('.me-extra').innerText(),/61 XP/)
  assert.equal(await p.locator('.me-extra a').getAttribute('href'),'/games/block-flow#settings')
  await toggle.press('Enter')
  assert.equal(await p.locator('.me-extra').isVisible(),false)
  await p.waitForTimeout(260)
  await p.screenshot({path:'screenshots/credits-'+width+'.png'})
  await p.screenshot({fullPage:true,style:'.tabbar {position:absolute!important;bottom:0}',path:'screenshots/records-'+width+'.png'})
  await p.click('.pay-more')
  assert.equal(await p.locator('.receipt').count(),10)
  await choose('today')
  await choose('all')
  await p.waitForTimeout(460)
  assert.equal(await total.innerText(),'+95 C')
  await choose('month')
  await p.click('.pay-retry')
  assert.equal(await total.innerText(),'+85 C')
  await choose('today')
  assert.equal(await total.innerText(),'+3 C')
  await p.click('.pay-more')
  assert.match(await p.locator('#pay-total').innerText(),/지급 확인 중 1건 · 60 C/)
  assert.match(await p.locator('#pay-compare').innerText(),/차이가 있어요/)
  for(const msg of ['일부 지급','한도 도달','지급 확인 중','지급 확인 필요'])assert((await p.locator('.receipts').innerText()).includes(msg))
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(errors,[])
  console.log('PASS',width,'first, totals, balance, next stage, race, retry, partial, pending, failure and cap')
  await p.close()
 }
}finally{await browser.close()}
