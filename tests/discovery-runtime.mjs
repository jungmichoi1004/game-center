// 로컬 workerd에서 실제 discover 호출. 모든 외부 요청은 모의 응답으로 처리한다.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'))
const result = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { discover } from './src/server/discovery.ts'
    export default {
      async fetch(request) {
        const existing = new URL(request.url).pathname === '/existing'
        const db = { prepare(){return {bind(){return {first:async()=>existing?{id:1}:null}}}} }
        const ticket = {sub:'fixture',pair:'fixture',lookup:'fixture',exp:Date.now()+60000}
        return Response.json(await discover(db,ticket,'x'.repeat(36),'fixture',{}))
      }
    }
  ` },
  bundle:true, format:'esm', platform:'neutral', write:false
})
let status, calls
const runtime = new Miniflare(convertV4MiniflareOptions({
  compatibilityDate:config.compatibility_date, compatibilityFlags:config.compatibility_flags,
  modules:true, script:result.outputFiles[0].text,
  outboundService: async request => {
    calls.push([request.method,request.url])
    if (status===302) return Response.redirect('https://redirect.invalid/',302)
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
} finally { await runtime.dispose() }
