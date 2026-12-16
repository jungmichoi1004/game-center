// Two isolated ledgers. Every network response is local, including the rate limit.
import assert from 'node:assert/strict'
import {env,query,login,bundle,request} from './identity-fixture.mjs'
const {commitGrants,rewardDay,rewardStart}=await bundle('src/server/credits.ts')
const {flushGrants}=await bundle('src/server/world.ts')
const sub='w'+'d'.repeat(32)
const {user,token}=await login(sub,'지급검증')
const u=query('SELECT * FROM users WHERE id=?',user.id)
Object.assign(env,{WORLD_API_ON:'1',TRAINING_CREDIT_KEY:crypto.randomUUID(),WORLD_PAY_BASE:'https://test.invalid'})
const day=rewardDay(Date.now())
const paid=new Map()
let calls=0,signal,release,mode='burst'
const total=()=>[...paid.values()].reduce((s,n)=>s+n,0)
globalThis.fetch=async(url,opts)=>{
  assert.equal(new URL(url).origin,'https://test.invalid')
  if(opts.method==='GET')return Response.json({ok:true,balance:5000,day_used:total(),day_left:1500-total(),resets_at:rewardStart(day)/1000+86400})
  const {ref,amount}=JSON.parse(opts.body)
  const fail=()=>Response.json({error:'busy'},{status:503})
  if(++calls===6)return Response.json({error:'rate_limited',retry_after:1},{status:429})
  if(mode==='hold'){
    mode='normal'
    return new Promise(resolve=>{release=()=>resolve(fail());signal()})
  }
  if(!paid.has(ref))paid.set(ref,amount)
  if(mode==='missing')return Response.json({ok:true})
  if(mode==='invalid')return Response.json({ok:true,granted:amount+1,limited:false})
  return Response.json({ok:true,granted:paid.get(ref),limited:false})
}
const send=(...amounts)=>commitGrants(env,{dailyCreditCap:1500},u,Date.now(),[],amounts.map((amount,i)=>({
  amount,reason:'mission',training:'memory',ref:['mission',u.id,day,mode,i].join(':')
})))
const batch=await send(12,50,3,5,10,60)
assert(batch.every(g=>g.world.state==='done'))
assert.equal(calls,7)
assert.equal(total(),140)
const wait=new Promise(resolve=>signal=resolve)
mode='hold'
const first=send(5)
await wait
await flushGrants(env)
release()
assert.equal((await first)[0].world.state,'done')
assert.equal(total(),145)
for(const bad of ['missing','invalid']){
  mode=bad
  assert.equal((await send(2))[0].world.state,'pending')
  assert.equal((await request('/training/payouts?period=today',token)).summary.pendingAmount,2)
  mode='normal'
  await flushGrants(env)
}
assert.equal(total(),149)
assert.equal((await request('/world/balance',token)).reconciliation,'matched')
assert.equal((await request('/training/payouts?period=today',token)).summary.total,149)
console.log('PASS throttling, delayed error, invalid confirmation, payment retries and daily reconciliation')
