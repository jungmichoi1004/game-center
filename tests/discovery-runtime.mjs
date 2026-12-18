// 로컬 workerd에서 실제 discover 호출. 모든 외부 요청은 모의 응답으로 처리한다.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'))
const result = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { checkWorldSession } from './src/server/world-session.ts'
    import { discover } from './src/server/discovery.ts'
    export default {
      async fetch(request) {
        if(new URL(request.url).pathname==='/session'){
          const state=await checkWorldSession({TRAINING_TOKEN_SECRET_WORLD:'x'.repeat(36)},'w'+'a'.repeat(32),'f'.repeat(64))
          return Response.json({state})
        }
        const existing = new URL(request.url).pathname === '/existing'
        const db = { prepare(){return {bind(){return {first:async()=>existing?{id:1}:null}}}} }
        const ticket = {sub:'fixture',pair:'fixture',lookup:'fixture',exp:Date.now()+60000}
        return Response.json(await discover(db,ticket,'x'.repeat(36),'fixture',{}))
      }
    }
  ` },
  bundle:true, format:'esm', platform:'neutral', write:false
})
let status, calls, active, failOnce=false
const runtime = new Miniflare(convertV4MiniflareOptions({
  compatibilityDate:config.compatibility_date, compatibilityFlags:config.compatibility_flags,
  modules:true, script:result.outputFiles[0].text,
  outboundService: async request => {
    calls.push([request.method,request.url])
    if (status===302) return Response.redirect('https://redirect.invalid/',302)
    if(request.url.endsWith('/internal/training/session')){
      const {signature,sub,session,time}=await request.json()
      const {createHmac}=await import('node:crypto')
      const expected=createHmac('sha256','x'.repeat(36)).update('training-check:v1:'+sub+':'+session+':'+time).digest('hex')
      if(expected!==signature)return Response.json({ok:false},{status:403})
      if(failOnce){failOnce=false;return new Response(null,{status:503})}
      return Response.json({active},{status})
    }
    return Response.json({sub:null},{status})
  }
}))
try {
  for (const [path,code,expected] of [
    ['first',200,'continue'], ['first',302,'unavailable'], ['first',503,'unavailable'],
    ['existing',503,'retry'], ['first',200,'continue']
  ]) {
    status=code
    calls=[]
    const response=await runtime.dispatchFetch('http://localhost/'+path)
    const data=await response.json()
    assert.deepEqual(calls,[['POST','https://neuro.ilovebrain.kr/api/training-lookup']])
    assert.equal(data.kind,expected)
    console.log('PASS',path,code,expected)
  }
  for(const [code,flag,expected] of [[200,true,'active'],[200,false,'ended'],[503,true,'unavailable'],[302,true,'unavailable'],[200,null,'unavailable']]){
    calls=[];status=code;active=flag
    const response=await runtime.dispatchFetch('http://localhost/session')
    assert.equal((await response.json()).state,expected)
    // "could not check" is asked once more before giving up; clear answers are not repeated
    const call=['POST','https://haa-mail.danhobeats.workers.dev/internal/training/session']
    assert.deepEqual(calls,expected==='unavailable'?[call,call]:[call])
    console.log('PASS session',code,expected)
  }
  // one failed World call followed by a good one still counts as signed in
  calls=[];status=200;active=true;failOnce=true
  assert.equal((await (await runtime.dispatchFetch('http://localhost/session')).json()).state,'active')
  assert.equal(calls.length,2)
  console.log('PASS session retry after one failure')
} finally { await runtime.dispose() }
