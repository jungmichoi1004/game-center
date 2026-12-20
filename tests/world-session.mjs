// Integration with the adjacent World repository. In-memory databases only.
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {makeDB,addMember} from '../../onebraincenter/pay-worker/test/d1shim.js'
import {memberApi} from '../../onebraincenter/mail-worker/src/member.js'
import {checkTrainingSession} from '../../onebraincenter/mail-worker/src/training-ticket.js'
import {env,api,query,request,login,bundle} from './identity-fixture.mjs'

const clock=Date.now
let elapsed=0
Date.now=()=>clock()+elapsed
const DB=makeDB(), originalFetch=globalThis.fetch
const worldEnv={DB,PROXY_KEY:'fixture',OTP_SECRET:'fixture',TRAINING_TOKEN_SECRET_WORLD:env.TRAINING_TOKEN_SECRET_WORLD,TRAINING_PAIR_SECRET:randomBytes(32).toString('hex')}
const world='https://world.ilovebrain.kr',center='https://training.ilovebrain.kr'
const ids=[addMember(DB,1),addMember(DB,2)]
function device(member=0){
 const token=randomBytes(32).toString('base64url')
 const t=Math.floor(Date.now()/1000)
 DB.raw.prepare('INSERT INTO member_sessions (member_id,token_hash,remember,temp,created_at,expires_at,last_seen_at) VALUES (?,?,0,0,?,?,?)')
   .run(ids[member],createHash('sha256').update(token).digest('base64url'),t,t+3600,t)
 return token
}
async function worldCall(token,path='training-ticket'){
 const url=new URL('/api/member/'+path,world)
 const req=new Request(url,{method:path==='training-ticket'?'GET':'POST',headers:{
  'x-proxy-key':'fixture','content-type':'application/json',origin:world,cookie:'mv_sess='+token}})
 return memberApi(req,worldEnv,url)
}
async function ticket(token){
 const reply=await worldCall(token)
 assert.equal(reply.status,302)
 const t=reply.headers.get('location').split('#t=')[1]
 assert(t)
 return t
}
let unavailable=false,neuroDown=false
globalThis.fetch=async(url,opts)=>{
 if(url==='https://neuro.ilovebrain.kr/api/training-lookup')return Response.json({sub:null},{status:neuroDown?503:200})
 assert.equal(url,'https://haa-mail.danhobeats.workers.dev/internal/training/session')
 if(unavailable)return new Response(null,{status:503})
 return checkTrainingSession(new Request(url,opts),worldEnv)
}
const entry=(ticket,status=200,extra={})=>request('/auth/member','',{ticket,discovery:1,...extra},status)
try{
 const legacy=await login('w'+'3'.repeat(32),'이전로그인')
 env.MEMBERS_ONLY='1'
 await request('/me',legacy.token,null,403)
 await login('n'+'1'.repeat(32),'회원',null,403)
 const d1=device(),d2=device(),d3=device(1)
 const a=await entry(await ticket(d1)),b=await entry(await ticket(d2)),other=await entry(await ticket(d3))
 assert.equal(a.user.id,b.user.id)
 assert.notEqual(a.user.id,other.user.id)
 assert(!('session_tag' in a.user))
 const me=token=>request('/me',token)
 for(let i=0;i<100;i++){
   elapsed+=25000 // simulate normal spacing within the issuer rate limits
   const s=await entry(await ticket(d1))
   assert.equal((await me(s.token)).user.id,a.user.id)
   await request('/auth/logout',s.token,{})
   await request('/me',s.token,null,401)
 }
 // Refresh both device tokens after exercising the per-account cap.
 const first=await entry(await ticket(d1)),second=await entry(await ticket(d2))
 unavailable=true
 await request('/me',first.token,null,503)
 await entry(await ticket(d1),503)
 unavailable=false
 assert.equal((await me(first.token)).user.id,a.user.id)
 neuroDown=true
 assert.equal((await entry(await ticket(d1),200,{decision:'later'})).user.id,a.user.id)
 neuroDown=false
 const unused=await ticket(d1)
 assert.equal((await worldCall(d1,'logout')).status,200)
 await entry(unused,403)
 await request('/me',first.token,null,403)
 assert.equal((await me(second.token)).user.id,a.user.id)
 assert.equal((await worldCall(d2,'logout-all')).status,200)
 await request('/auth/session',second.token,null,403)
 assert.equal((await me(other.token)).user.id,other.user.id)
 const old=await ticket(d3)
 DB.raw.exec('UPDATE member_sessions SET expires_at=1')
 await entry(old,403)
 await request('/me',other.token,null,403)
 assert.equal(query("SELECT count(*) n FROM users WHERE provider='world'").n,3)
 console.log('PASS 100 login/logout cycles, two devices, session expiry, old tokens, outage, defer, all-device logout, isolation')
 if(process.env.SESSION_BROWSER){
   elapsed+=601000
   const {checkFrames}=await import('./world-session-browser.mjs')
   await checkFrames({api,env,bundle,device,ticket,worldCall,world,center,setWorldDown:v=>{unavailable=v}})
 }
}finally{globalThis.fetch=originalFetch;Date.now=clock}

