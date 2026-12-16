import type { Env } from './auth'

const enc = new TextEncoder()
export type SessionStatus = 'active' | 'ended' | 'unavailable'

// World owns expiry, logout (one or all devices), and member status.
// Never reuse a cached positive result across requests.
export async function checkWorldSession(env:Env['Bindings'],sub:string,session:string):Promise<SessionStatus>{
  // One quick retry: a single slow or failed call to World must not end a game in progress.
  // Only a clear answer from World (active true/false) is used; nothing is cached.
  const first=await askWorld(env,sub,session,3000)
  return first==='unavailable'?askWorld(env,sub,session,2500):first
}

async function askWorld(env:Env['Bindings'],sub:string,session:string,ms:number):Promise<SessionStatus>{
  const secret=env.TRAINING_TOKEN_SECRET_WORLD
  if(!secret || secret.length<32)return 'unavailable'
  try{
    const time=Date.now()
    const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
    const mac=await crypto.subtle.sign('HMAC',key,enc.encode('training-check:v1:'+sub+':'+session+':'+time))
    const signature=Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')
    const response=await fetch('https://haa-mail.danhobeats.workers.dev/internal/training/session',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(ms),
      headers:{'content-type':'application/json'},body:JSON.stringify({sub,session,time,signature})
    })
    if(response.status!==200)return 'unavailable'
    const data=await response.json<{active?:boolean}>()
    return data.active===true?'active':data.active===false?'ended':'unavailable'
  }catch{return 'unavailable'}
}
