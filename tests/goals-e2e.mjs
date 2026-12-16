import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const base=process.env.BASE || 'http://localhost:3000'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
const b=await chromium.launch()
try {
  const page=await b.newPage({viewport:{width:375,height:812}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/#me',{waitUntil:'domcontentloaded'})
  await page.waitForSelector('.recommend a')
  assert.equal(await page.locator('.recommend a').getAttribute('href'),'/games/memory#stage-1')
  assert.equal(await page.locator('#pay-panel').count(),0)
  for (const g of ['memory','bubble','hidden','stroop']){
    await page.goto(base+'/games/'+g+'#stage-1',{waitUntil:'domcontentloaded'})
    await page.waitForSelector(g==='hidden'?'#stage-modal':'#goal-modal',{timeout:8000})
    assert.equal(new URL(page.url()).hash,'')
    console.log('PASS',g,'stage shortcut')
  }
  assert.deepEqual(errors,[])
}finally{await b.close()}
