import type { AuthUser } from './auth'
import { randomToken } from './util'

const ttl = 600_000
const goodWorld = "w.provider='world' AND w.hidden_at IS NULL AND (w.world_status IS NULL OR w.world_status='active')"
const sessions = ['sessions','memory_sessions','stroop_sessions','bubble_sessions','hidden_sessions']
const progress = ['memory_progress','stroop_progress','bubble_progress','hidden_progress']

// The user never supplies a subject, pair or database id. Each side must have
// recently exchanged a signed ticket, and confirm separately.
function fresh(u:AuthUser, now:number) {
  return u.training_pair && u.proof_at && now < u.proof_at + ttl
}

export async function linkState(db:D1Database,u:AuthUser,now:number) {
  if (u.former_id) return {action:'linked'}
  if (!fresh(u,now)) return null
  if (u.provider==='neuro') {
    const offered=await db.prepare('SELECT 1 FROM training_offers WHERE neuro_id=? AND pair=? AND expires_at>?')
      .bind(u.id,u.training_pair,now).first()
    return {action:offered?'cancel':'offer'}
  }
  if (u.provider!=='world') return null

  const row=await db.prepare(`SELECT n.nickname,n.xp,o.nonce FROM training_offers o
    JOIN users n ON n.id=o.neuro_id JOIN users w ON w.id=?
    WHERE o.pair=? AND o.expires_at>? AND n.hidden_at IS NULL AND n.provider='neuro' AND ${goodWorld}`)
    .bind(u.id,u.training_pair,now).first<{nickname:string;xp:number;nonce:string}>()
  return row?{action:'confirm',...row}:null
}

export async function changeLink(db:D1Database,u:AuthUser,action:string,nonce:unknown,now:number) {
  if(!u.training_pair||!fresh(u,now))return false
  if(u.provider==='neuro' && action==='cancel'){
    await db.prepare('DELETE FROM training_offers WHERE neuro_id=? AND pair=?').bind(u.id,u.training_pair).run()
    return true
  }
  if(u.provider==='neuro' && action==='offer'){
    const result=await db.batch([
      db.prepare('DELETE FROM training_offers WHERE expires_at<=?').bind(now),
      db.prepare(`INSERT INTO training_offers(neuro_id,pair,expires_at,nonce)
        SELECT id,?,?,? FROM users WHERE id=? AND provider='neuro' AND hidden_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM training_links WHERE pair=?)
        AND EXISTS(SELECT 1 FROM user_tokens WHERE user_id=? AND training_pair=? AND created_at=?)
        ON CONFLICT(neuro_id) DO UPDATE SET pair=excluded.pair,expires_at=excluded.expires_at,nonce=excluded.nonce`)
        .bind(u.training_pair,now+ttl,randomToken(16),u.id,u.training_pair,u.id,u.training_pair,u.proof_at)
    ])
    return result[1].meta.changes===1
  }
  if(u.provider!=='world'||action!=='confirm'||typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce))return false
  const offer=await db.prepare('SELECT neuro_id FROM training_offers WHERE nonce=? AND pair=? AND expires_at>?')
    .bind(nonce,u.training_pair,now).first<{neuro_id:number}>()
  if(!offer)return false
  const from=offer.neuro_id,to=u.id
  return mergeRecords(db,from,to,u.training_pair,now,nonce)
}

type WorldEntry = {
  neuroExt:string; worldExt:string; nickname:string; charId:string|null
  ticketHash:string; expires:number; create:boolean; expectedXp:number; expectedNickname:string; targetXp:number
}

// Both entry paths use the same atomic backup, transfer and retirement.
export async function mergeRecords(db:D1Database,from:number,to:number,pair:string,now:number,nonce:string,entry?:WorldEntry) {
  // The guard, snapshot, transfer, token revocation and source retirement commit together.
  const batch:D1PreparedStatement[]=[]
  const add=(sql:string,...args:unknown[])=>batch.push(db.prepare(sql).bind(...args))
  if(entry){
    add('INSERT INTO used_tickets(hash,exp) VALUES(?,?)',entry.ticketHash,entry.expires)
    if(entry.create){
      // The unique primary key and sequence guard reject concurrent registrations.
      add(`INSERT INTO training_commit_guard(ok) SELECT ? > (SELECT seq FROM sqlite_sequence WHERE name='users')`,to)
      add(`INSERT INTO users(id,token_hash,external_id,provider,nickname,avatar,char_id,created_at,last_seen)
        VALUES(?,?,?,'world',?,?,?,?,?)`,to,'member-'+randomToken(16),entry.worldExt,entry.nickname,Math.floor(Math.random()*12),entry.charId,now,now)
    }
    add(`INSERT INTO training_commit_guard(ok) SELECT EXISTS(
      SELECT 1 FROM users n JOIN users w ON w.id=? WHERE n.id=? AND n.external_id=? AND n.xp=?
      AND n.nickname=? AND w.xp=? AND w.external_id=? AND ?>? AND NOT EXISTS(SELECT 1 FROM training_offers WHERE neuro_id=n.id AND pair<>? AND expires_at>?))`,
      to,from,entry.neuroExt,entry.expectedXp,entry.expectedNickname,entry.targetXp,entry.worldExt,entry.expires,now,pair,now)
    // This offer exists only inside this transaction. Source deletion cascades it.
    add('DELETE FROM training_offers WHERE expires_at<=? OR neuro_id=?',now,from)
    add('INSERT INTO training_offers(neuro_id,pair,expires_at,nonce) VALUES(?,?,?,?)',from,pair,entry.expires,nonce)
  }
  add(`INSERT INTO training_commit_guard(ok) SELECT EXISTS(
    SELECT 1 FROM training_offers o JOIN users n ON n.id=o.neuro_id JOIN users w ON w.id=?
    WHERE o.neuro_id=? AND o.nonce=? AND o.pair=? AND o.expires_at>? AND ${goodWorld}
      AND n.provider='neuro' AND n.hidden_at IS NULL AND n.external_id LIKE 'neuro:%'
      AND NOT EXISTS(SELECT 1 FROM world_grants WHERE user_id=n.id)
      AND NOT EXISTS(SELECT 1 FROM credit_ledger WHERE user_id=n.id AND is_test<>1)
      AND NOT EXISTS(SELECT 1 FROM training_links WHERE world_id=w.id OR pair=o.pair))`,
    to,from,nonce,pair,now)
  add('INSERT INTO training_links(neuro_ext,former_id,world_id,pair,merged_at) SELECT external_id,id,?,?,? FROM users WHERE id=?',to,pair,now,from)

  function backup(table:string,columns:string, both=false) {
    const fields=columns.split(' ').map(c=>`'${c}',${c}`).join(',')
    const owner=table==='users'?'id':'user_id'
    add(`INSERT INTO training_link_backup(world_id,source_id,kind,snapshot)
      SELECT ?,${owner},?,json_object(${fields}) FROM ${table} WHERE ${owner} IN (?,?)`,to,table,from,both?to:from)
  }
  backup('users','nickname avatar char_id xp best_score provider created_at last_seen',true)
  for(const table of sessions){
    backup(table,'id')
    add(`UPDATE ${table} SET user_id=? WHERE user_id=?`,to,from)
  }
  for(const table of progress){
    const hidden=table==='hidden_progress'
    const columns='stage best_score stars plays cleared_at updated_at'+(hidden?' kk best_sec':'')
    backup(table,columns,true)
    const fields=columns.replaceAll(' ',',')
    add(`INSERT INTO ${table}(user_id,${fields}) SELECT ?,${fields} FROM ${table} WHERE user_id=?
      ON CONFLICT(user_id,stage) DO UPDATE SET best_score=MAX(best_score,excluded.best_score),
      stars=MAX(stars,excluded.stars),plays=plays+excluded.plays,updated_at=MAX(updated_at,excluded.updated_at),
      cleared_at=COALESCE(MIN(cleared_at,excluded.cleared_at),cleared_at,excluded.cleared_at)
      ${hidden?',kk=MAX(kk,excluded.kk),best_sec=COALESCE(MIN(best_sec,excluded.best_sec),best_sec,excluded.best_sec)':''}`,to,from)
    add(`DELETE FROM ${table} WHERE user_id=?`,from)
  }
  backup('bubble_wallet','pearls rainbow shuffle plus updated_at',true)
  add(`INSERT INTO bubble_wallet(user_id,pearls,rainbow,shuffle,plus,updated_at)
    SELECT ?,pearls,rainbow,shuffle,plus,updated_at FROM bubble_wallet WHERE user_id=?
    ON CONFLICT(user_id) DO UPDATE SET pearls=pearls+excluded.pearls,
      rainbow=MAX(rainbow,excluded.rainbow,rainbow+excluded.rainbow-2),
      shuffle=MAX(shuffle,excluded.shuffle,shuffle+excluded.shuffle-1),
      plus=MAX(plus,excluded.plus,plus+excluded.plus-1),updated_at=MAX(updated_at,excluded.updated_at)`,to,from)
  add('DELETE FROM bubble_wallet WHERE user_id=?',from)
  // Test credits are archived, never deposited. Reserve already claimed refs
  // without changing any paid amount, daily budget or wallet outbox.
  backup('credit_ledger','id amount reason ref day is_test created_at training')
  add(`INSERT INTO credit_ledger(user_id,amount,reason,ref,day,is_test,created_at,training)
    SELECT ?,0,reason,substr(ref,1,instr(ref,':')) || CAST(? AS INTEGER) || substr(ref,instr(ref,':')+1+length(CAST(user_id AS TEXT))),
      day,1,created_at,training FROM credit_ledger WHERE user_id=? AND amount>0
      AND substr(ref,1+instr(ref,':'),length(CAST(user_id AS TEXT))+1)=user_id||':'
      AND substr(ref,1,instr(ref,':')-1) IN ('mission','weekly','daily','stage','miles','star','levelup','best','dchal')
    ON CONFLICT(ref) DO NOTHING`,to,to,from)
  add('DELETE FROM credit_ledger WHERE user_id=?',from)
  add(`UPDATE users SET xp=xp+(SELECT xp FROM users WHERE id=?),
    best_score=MAX(best_score,(SELECT best_score FROM users WHERE id=?)) WHERE id=?`,from,from,to)
  add(`INSERT INTO training_reentry(token_hash,world_id)
    SELECT token_hash,? FROM user_tokens WHERE user_id=?
    UNION SELECT token_hash,? FROM users WHERE id=? AND length(token_hash)=64`,to,from,to,from)
  // Never retire a source if its rollback snapshots or aggregate XP are incomplete.
  add(`INSERT INTO training_commit_guard(ok) SELECT COUNT(*)=2 AND
    SUM(json_extract(snapshot,'$.xp'))=(SELECT xp FROM users WHERE id=?)
    FROM training_link_backup WHERE world_id=? AND kind='users'`,to,to)
  add('DELETE FROM user_tokens WHERE user_id=?',from)
  add('DELETE FROM users WHERE id=? AND provider=\'neuro\'',from)
  batch.push(db.prepare('DELETE FROM training_commit_guard'))
  await db.batch(batch)
  return true
}
