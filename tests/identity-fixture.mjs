// Node 22.13+ · no network and no live credentials.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
async function bundle(entry) {
  const r = await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false})
  return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'))
}
import {readdirSync} from 'node:fs'
import {createHmac,randomUUID} from 'node:crypto'
const db=new DatabaseSync(':memory:')
db.exec('PRAGMA foreign_keys=ON')
for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()) db.exec(readFileSync('migrations/'+file,'utf8'))
const prepare=(sql,args=[])=>{
 const stmt=db.prepare(sql)
 const params=sql.includes('?1')?[Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]))]:args
 return {bind:(...values)=>prepare(sql,values),first:async()=>stmt.get(...params),all:async()=>({results:stmt.all(...params)}),
  run:async()=>({meta:stmt.run(...params)}),execute:()=>{
    const results=stmt.all(...params)
    return {results,meta:{changes:db.prepare('SELECT changes() n').get().n}}
  }}
}
const DB={prepare,batch:async statements=>{
 db.exec('BEGIN')
 try{const result=statements.map(s=>s.execute());db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}
}}
const env={DB,TRAINING_TOKEN_SECRET:randomUUID(),TRAINING_TOKEN_SECRET_WORLD:randomUUID()}
const {api}=await bundle('src/server/api.ts')
const query=(s,...args)=>db.prepare(s).get(...args)
async function request(path,token,body,status=200){
 const res=await api.request(path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined},env)
 const text=await res.text()
 assert.equal(res.status,status,path+' '+(res.status===200?'unexpected success':text.slice(0,80)))
 return JSON.parse(text)
}
const pair='1'.repeat(64)
async function login(sub,nick,tag=pair,status=200){
 const key=sub[0]==='w'?env.TRAINING_TOKEN_SECRET_WORLD:env.TRAINING_TOKEN_SECRET
 const data=Buffer.from(JSON.stringify({sub,nick,aud:'training',role:'member',exp:Date.now()+600000,salt:randomUUID(),...(tag?{pair:tag}:{})})).toString('base64url')
 const ticket=data+'.'+createHmac('sha256',key).update(data).digest('base64url')
 return request('/auth/member','',{ticket},status)
}
export {db,DB,api,env,query,request,login,bundle,pair}
