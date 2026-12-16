// Run only against an isolated local D1 and test secrets.
import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {createHmac,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
const base=process.env.BASE||'http://127.0.0.1:3000'
assert.equal(new URL(base).hostname,'127.0.0.1')
const vars=readFileSync('.dev.vars','utf8')
const N=/^TRAINING_TOKEN_SECRET=(\S+)/m.exec(vars)[1]
const W=/^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(vars)[1]
const pair=randomBytes(32).toString('hex')
const sub={world:'w'+randomBytes(16).toString('hex'),neuro:'n'+randomBytes(16).toString('hex')}
const ticket=(kind,nick,proof=pair)=>{
 const p=Buffer.from(JSON.stringify({nick,sub:sub[kind],aud:'training',role:'member',pair:proof,exp:Date.now()+600000})).toString('base64url')
 return p+'.'+createHmac('sha256',kind==='neuro'?N:W).update(p).digest('base64url')
}
const storage=await build({entryPoints:['client/storage.ts'],bundle:true,format:'iife',globalName:'Store',write:false})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const errors=[]
async function enter(kind,nick,width=390){
 const p=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
 p.setDefaultTimeout(7000)
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(base+'/#t='+ticket(kind,nick))
 await p.waitForFunction(()=>window.__portal?.profile)
 await p.click('[data-tab="me"]')
 await p.click('.me-card summary')
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 return p
}
try{
 const n=await enter('neuro','이전이름',320)
 const id=await n.evaluate(()=>window.__portal.profile.id)
 await n.click('.profile-link button')
 await n.getByText('통합 요청 취소').waitFor()
 const w=await enter('world','새이름')
 const target=await w.evaluate(()=>window.__portal.profile.id)
 assert.notEqual(id,target)
 assert((await w.innerText('.profile-link')).includes('이전이름'))
 assert(await w.isDisabled('.profile-link button'))
 await w.addScriptTag({content:storage.outputFiles[0].text})
 await w.evaluate(old=>Store.kvSet('save:'+old,{v:1,marker:'source'}),id)
 await w.check('.profile-link input')
 const reply=w.waitForResponse(r=>r.url().endsWith('/api/training/link'))
 await w.click('.profile-link button')
 const response=await reply
 assert.equal(response.status(),200,await response.text())
 await w.getByText('뉴로메트릭 훈련 기록 통합 완료').waitFor()
 assert.equal(await w.evaluate(async to=>(await Store.kvGet('save:'+to))?.marker,target),'source')
 const again=await enter('neuro','이전이름',360)
 assert.deepEqual(await again.evaluate(()=>[window.__portal.profile.id,window.__portal.profile.nickname]),[target,'새이름'])
 await again.goto(base+'/?new=1#t='+ticket('neuro','다른연결','0'.repeat(64)))
 await again.waitForSelector('#members-gate')
 assert.deepEqual(errors,[])
 console.log('PASS mobile Neuro consent, World confirmation, owner migration, re-entry, stale link blocked')
} finally {await browser.close()}
