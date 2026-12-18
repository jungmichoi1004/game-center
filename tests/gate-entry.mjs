// 불사의 문 입장권 (/api/gate/ticket) — 네트워크·실제 키 없이 확인
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {env,request,login} from './identity-fixture.mjs'
const SECRET='test-secret-only-for-local-0123456789abcdef'
await request('/gate/ticket','',{},401)
const ws='w'+'d'.repeat(32)
const w=await login(ws,'혜화')
assert.equal((await request('/gate/ticket',w.token,{},503)).error,'gate_off')
env.GATE_TICKET_SECRET='short'
await request('/gate/ticket',w.token,{},503)
env.GATE_TICKET_SECRET=SECRET
const {url}=await request('/gate/ticket',w.token,{})
assert(url.startsWith('https://gate-of-wisdom.pages.dev/#t='),url)
const t=url.split('#t=')[1],[p,s]=t.split('.')
assert.equal(createHmac('sha256',SECRET).update(p).digest('base64url'),s)
const pl=JSON.parse(Buffer.from(p,'base64url'))
assert.equal(pl.aud,'gate');assert.equal(pl.sub,ws);assert.equal(pl.nick,'혜화')
assert(pl.exp>Date.now()&&pl.exp<=Date.now()+5*60*1000)
env.GATE_URL='https://gate.example/'
assert((await request('/gate/ticket',w.token,{})).url.startsWith('https://gate.example/#t='))
// 원브레인월드가 아닌 회원(뉴로 등)은 들어갈 수 없음
const n=await login('n'+'e'.repeat(32),'뉴로')
assert.equal((await request('/gate/ticket',n.token,{},403)).error,'world_member_only')
console.log('gate-entry: ok')
