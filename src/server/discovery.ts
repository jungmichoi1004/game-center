import { checkWorldSession } from './world-session'
import { mergeRecords } from './identity'
import { nickFromApp, type TicketPayload } from './member-link'
import { randomToken, sha256Hex } from './util'

const enc=new TextEncoder()
async function lookupNeuro(p:TicketPayload,secret:string) {
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const mac=await crypto.subtle.sign('HMAC',key,enc.encode('training-discovery:v1:'+p.pair+':'+p.lookup))
  const signature=Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')
  const response=await fetch('https://neuro.ilovebrain.kr/api/training-lookup',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(4500),
    headers:{'content-type':'application/json'},
    body:JSON.stringify({pair:p.pair,lookup:p.lookup,signature})
  })
  if(response.status===409)throw new Error('neuro_confirmation_required')
  if(!response.ok) throw new Error('lookup_unavailable')
  const {sub}=await response.json<{sub:unknown}>()
  if(sub===null)return null
  if(typeof sub!=='string'||!/^n[0-9a-f]{32}$/.test(sub))throw new Error('invalid_lookup')
  return 'neuro:'+sub
}

type Decision={decision?:unknown;challenge?:unknown;consent?:unknown}
type Result={kind:'confirmation'|'retry'|'continue'|'merged'|'stale'|'unavailable'} |
  {kind:'preview';preview:{previous:string;xp:number;current:string;currentXp:number;existing:boolean;challenge:string}}

// A preview grants no token. Resolve the current SSO mapping again on confirmation.
// Neither account identifier comes from the decision body.
export async function discover(db:D1Database,p:TicketPayload,secret:string|undefined,ticketHash:string,choice:Decision,worldSecret?:string):Promise<Result>{
  if(!p.lookup||!p.pair||!secret||secret.length<32)return {kind:'unavailable'}
  const worldExt='world:'+p.sub
  const target=await db.prepare(`SELECT u.id,u.nickname,u.xp,u.hidden_at,u.world_status,l.former_id
    FROM users u LEFT JOIN training_links l ON l.world_id=u.id WHERE u.external_id=?`)
    .bind(worldExt).first<{id:number;nickname:string;xp:number;hidden_at:number|null;world_status:string|null;former_id:number|null}>()
  if(target?.former_id || target?.hidden_at!=null || (target?.world_status && target.world_status!=='active'))
    return {kind:choice.decision?'stale':'continue'}
  // Deferring cannot create or merge a profile. A verified World login suffices.
  if(choice.decision==='later' && target && p.session)return {kind:'continue'}
  // An outage should not lock an existing World member out of their own records.
  let neuroExt:string|null
  try {neuroExt=await lookupNeuro(p,secret)}
  catch(e){
    if(target&&!choice.decision)return {kind:'retry'}
    if(e instanceof Error && e.message==='neuro_confirmation_required')return {kind:'confirmation'}
    return {kind:'unavailable'}
  }
  if(p.exp<=Date.now())return {kind:'stale'}
  const source=neuroExt && await db.prepare(`SELECT id,nickname,xp FROM users
    WHERE external_id=? AND provider='neuro' AND hidden_at IS NULL`)
    .bind(neuroExt).first<{id:number;nickname:string;xp:number}>()
  if(!source||!neuroExt)return {kind:choice.decision?'stale':'continue'}
  const current=p.nick.trim() ? nickFromApp(p.nick,p.sub) : target?.nickname ?? nickFromApp('',p.sub)
  const challenge=await sha256Hex(JSON.stringify([ticketHash,source.id,source.nickname,source.xp,target?.id,target?.xp,current]))
  if(!choice.decision)return {kind:'preview',preview:{previous:source.nickname,xp:source.xp,current,currentXp:target?.xp??0,existing:!!target,challenge}}
  if(choice.challenge!==challenge)return {kind:'stale'}
  if(choice.decision==='later'&&target)return {kind:'continue'}
  if(choice.decision!=='merge'||choice.consent!==true)return {kind:'stale'}
  // Recheck after the remote lookup before committing an irreversible transfer.
  if(p.session && await checkWorldSession({DB:db,TRAINING_TOKEN_SECRET_WORLD:worldSecret},p.sub,p.session)!=='active')return {kind:'stale'}
  const to=target?.id ?? (await db.prepare("SELECT seq+1 AS id FROM sqlite_sequence WHERE name='users'").first<{id:number}>())?.id
  if(!to)return {kind:'unavailable'}
  await mergeRecords(db,source.id,to,p.pair,Date.now(),randomToken(16),{
    neuroExt,worldExt,nickname:current,charId:p.charId??null,ticketHash,expires:p.exp,
    create:!target,expectedXp:source.xp,expectedNickname:source.nickname,targetXp:target?.xp??0
  })
  return {kind:'merged'}
}
