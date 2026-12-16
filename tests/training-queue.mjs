import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const base = process.env.BASE || 'http://localhost:3000'
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname))
const storage = await build({entryPoints:['client/storage.ts'],bundle:true,format:'iife',globalName:'Q',write:false})
const browser = await chromium.launch()
try {
  for (const name of ['memory','stroop','bubble','hidden','block-flow']) {
    const p = await browser.newPage()
    const key = name==='block-flow' ? 'submitQueue' : name+'Queue'
    await p.goto(base+'/games/'+name+'?e2e=1',{waitUntil:'networkidle'})
    await p.addScriptTag({content:storage.outputFiles[0].text})
    const calls = []
    let release
    const gate = new Promise(resolve=>release=resolve)
    await p.route('**/sessions/*/submit',async route=>{
      calls.push(route.request().url().split('/').at(-2))
      await gate
      await route.fulfill({json:{status:'verified'}})
    })
    const sending = p.waitForRequest('**/sessions/A/submit',{timeout:7000})
    await p.evaluate(async k=>{
      await Q.kvSet(k,[{sessionId:'other',owner:-1},{sessionId:'A',tries:0}])
      window.dispatchEvent(new Event('online'))
    },key)
    await sending
    await p.evaluate(k=>Q.changeList(k,rows=>[...rows,{sessionId:'B',tries:0}]),key)
    release()
    await p.waitForFunction(async k=>(await Q.kvGet(k)).length===2,key,{timeout:5000})
    assert.deepEqual(calls,['A'])
    assert.deepEqual(await p.evaluate(async k=>(await Q.kvGet(k)).map(x=>x.sessionId),key),['other','B'])
    if (name==='block-flow') {
      assert(await p.evaluate(()=>{
        Q.lsSet('profileCache',{id:21})
        Q.lsSet('localBest',{flow:500})
        return !Q.lsGet(Q.personalKey('localBest',22),{}).flow &&
          Q.lsGet(Q.personalKey('localBest',21),{}).flow===500 &&
          !Q.lsGet(Q.personalKey('localBest',22),{}).flow
      }))
    }
    console.log('PASS',name,'in-flight insertion and account isolation')
    await p.close()
  }
} finally {await browser.close()}
