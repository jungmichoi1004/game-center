/**
 * 뉴로메트릭 멤버십 앱 → 트레이닝센터 회원 연결.
 *
 * The app's server signs a short-lived ticket and opens
 *   https://training.ilovebrain.kr/#t=<ticket>&app=1
 * ticket = base64url(JSON payload) + "." + base64url(HMAC-SHA256(TRAINING_TOKEN_SECRET, <first part>))
 * payload = { sub, nick, role: "member", aud: "training", exp: <ms>, iat?: <ms> }
 *   sub  : app-side HMAC of the member id ("n" + hex) — stable per member, never the raw id
 *   nick : the member's 대화명 (nickname) — used as-is for rankings
 * The browser posts the ticket to POST /api/auth/neuro and receives this site's own
 * device token; the ticket itself is only needed once.
 */
import type { Context } from 'hono'
import type { Env, AuthUser } from './auth'
import { randomToken, sha256Hex } from './util'

export const TICKET_AUD = 'training'
export const CHAR_ID_RE = /^[a-z0-9_]{1,24}$/
const MAX_TICKET_LEN = 2048
const MAX_FUTURE_MS = 24 * 3600 * 1000
const MAX_TOKENS_PER_MEMBER = 10

export interface TicketPayload {
  sub: string
  nick: string
  role?: string
  aud: string
  exp: number
  /** 원브레인월드 캐릭터 종류 (없거나 형식이 다르면 null) */
  charId?: string | null
  pair?: string
  session?: string
  lookup?: string
  worldOnly?: boolean
}

const enc = new TextEncoder()
function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  try {
    const bin = atob(b)
    const out = new Uint8Array(new ArrayBuffer(bin.length))
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

/** Verifies signature + claims. Returns the payload or an error code. */
export async function verifyTicket(ticket: unknown, secret: string, now = Date.now()): Promise<{ ok: true; payload: TicketPayload } | { ok: false; error: string }> {
  if (typeof ticket !== 'string' || !ticket || ticket.length > MAX_TICKET_LEN) return { ok: false, error: 'invalid_ticket' }
  const parts = ticket.split('.')
  if (parts.length !== 2) return { ok: false, error: 'invalid_ticket' }
  const [p, s] = parts
  const sig = b64urlToBytes(s)
  const body = b64urlToBytes(p)
  if (!sig || !body || sig.length !== 32) return { ok: false, error: 'invalid_ticket' }
  const json = new TextDecoder().decode(body)
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  // primary: HMAC over the base64url payload string (same as the app's hitel/touch tickets);
  // also accepted: HMAC over the raw JSON text (both need the shared secret)
  const valid = (await crypto.subtle.verify('HMAC', key, sig, enc.encode(p))) || (await crypto.subtle.verify('HMAC', key, sig, enc.encode(json)))
  if (!valid) return { ok: false, error: 'invalid_ticket' }
  let pl: any
  try {
    pl = JSON.parse(json)
  } catch {
    return { ok: false, error: 'invalid_ticket' }
  }
  if (!pl || typeof pl !== 'object') return { ok: false, error: 'invalid_ticket' }
  if (pl.aud !== TICKET_AUD) return { ok: false, error: 'wrong_audience' }
  if (typeof pl.sub !== 'string' || !/^[a-z][0-9a-f]{16,64}$/.test(pl.sub)) return { ok: false, error: 'invalid_ticket' }
  if (typeof pl.exp !== 'number' || !Number.isFinite(pl.exp)) return { ok: false, error: 'invalid_ticket' }
  if (pl.exp <= now) return { ok: false, error: 'ticket_expired' }
  if (pl.exp - now > MAX_FUTURE_MS) return { ok: false, error: 'invalid_ticket' }
  if (pl.role !== undefined && pl.role !== 'member') return { ok: false, error: 'invalid_ticket' }
  // 모르는 항목은 무시한다. char_id 는 형식이 맞을 때만 쓴다.
  const charId = typeof pl.char_id === 'string' && CHAR_ID_RE.test(pl.char_id) ? pl.char_id : null
  if (pl.pair !== undefined && (typeof pl.pair !== 'string' || !/^[a-f0-9]{64}$/.test(pl.pair))) return {ok:false,error:'invalid_ticket'}
  if (pl.session !== undefined && (!/^w[a-f0-9]{32}$/.test(pl.sub) || typeof pl.session!=='string' || !/^[a-f0-9]{64}$/.test(pl.session))) return {ok:false,error:'invalid_ticket'}
  if (pl.lookup !== undefined && (!pl.pair || pl.sub[0]!=='w' || typeof pl.lookup!=='string' || !/^(?:[a-f0-9]{2}){29,256}$/.test(pl.lookup))) return {ok:false,error:'invalid_ticket'}
  return { ok: true, payload: { ...(pl.session ? {session:pl.session} : {}), ...(pl.lookup ? {lookup:pl.lookup} : {}), ...(pl.world_only===true ? {worldOnly:true} : {}), ...(pl.pair ? {pair:pl.pair} : {}), sub: pl.sub, nick: typeof pl.nick === 'string' ? pl.nick : '', role: pl.role, aud: pl.aud, exp: pl.exp, charId } }
}

/** Reads the (unverified) sub prefix to pick the right secret: 'w' = 원브레인월드, anything else = 뉴로메트릭. */
export function ticketKind(ticket: unknown): 'world' | 'neuro' {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LEN) return 'neuro'
  const body = b64urlToBytes(ticket.split('.')[0] || '')
  if (!body) return 'neuro'
  try {
    const pl = JSON.parse(new TextDecoder().decode(body))
    return typeof pl?.sub === 'string' && pl.sub[0] === 'w' ? 'world' : 'neuro'
  } catch {
    return 'neuro'
  }
}

/** The app's 대화명 → a nickname this site can show (2–12 chars, letters/digits/space _ . -). */
export function nickFromApp(nick: string, sub: string): string {
  let s = (nick || '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim()
  s = [...s].slice(0, 12).join('').trim()
  return s.length >= 2 ? s : '회원' + sub.slice(-4).toUpperCase()
}

/**
 * Signs the member in. Finds the member by external id, otherwise turns the current
 * guest (bearer) account into the member account so existing records are kept,
 * otherwise creates a new account. The nickname always follows the app.
 */
export async function linkMember(
  c: Context<Env>,
  current: AuthUser | null,
  p: TicketPayload,
  kind: 'neuro' | 'world' = 'neuro'
): Promise<{ token: string; userId: number; created: boolean; upgraded: boolean } | { error: string }> {
  const db = c.env.DB
  const ext = kind + ':' + p.sub
  const nick = nickFromApp(p.nick, p.sub)
  const now = Date.now()
  let created = false
  let upgraded = false
  // Access through Neuro after a confirmed transfer requires a new signed SSO match.
  // Keep the World nickname, character and wallet owner unchanged.
  if (kind === 'neuro') {
    const link = await db.prepare(`SELECT l.world_id,l.pair,u.hidden_at,u.world_status
      FROM training_links l JOIN users u ON u.id=l.world_id WHERE l.neuro_ext=?`)
      .bind(ext).first<{world_id:number;pair:string;hidden_at:number|null;world_status:string|null}>()
    if (link) {
      if (!p.pair || p.pair!==link.pair || link.hidden_at!==null ||
          (link.world_status && link.world_status!=='active')) {
        await db.prepare('UPDATE user_tokens SET training_until=0 WHERE user_id=? AND training_until IS NOT NULL').bind(link.world_id).run()
        return {error:'training_relink_required'}
      }
      return issueSession(db,link.world_id,now,false,false,null,Math.min(p.exp,now+600000))
    }
  }
  let user = await db.prepare('SELECT id, hidden_at FROM users WHERE external_id = ?').bind(ext).first<{ id: number; hidden_at: number | null }>()
  // 탈퇴 확인된 회원 (30일 뒤 삭제 대기) — 다시 들어올 수 없음
  if (kind==='neuro' && !user && p.worldOnly) return {error:'training_relink_required'}
  if (user?.hidden_at) return { error: 'member_inactive' }
  if (user) {
    // A temporary nickname lookup failure should not overwrite an existing name.
    await db.prepare('UPDATE users SET nickname = COALESCE(?,nickname), last_seen = ? WHERE id = ?').bind(p.nick.trim()?nick:null,now,user.id).run()
    if(kind==='neuro'){
      await db.batch([
        db.prepare('DELETE FROM training_offers WHERE neuro_id=? AND pair IS NOT ?').bind(user.id,p.pair??null),
        db.prepare('UPDATE user_tokens SET training_pair=NULL WHERE user_id=? AND training_pair IS NOT ?').bind(user.id,p.pair??null)
      ])
    }
    if (kind === 'world') await db.prepare('UPDATE users SET char_id = ? WHERE id = ?').bind(p.charId ?? null, user.id).run()
  } else if (kind === 'neuro' && current && current.provider === 'guest') {
    // 뉴로메트릭: 그 기기의 손님 기록을 회원 계정으로 옮김 (기존 동작 유지)
    // 원브레인월드: 손님 기록은 옮기지 않음 (2026-12-13 결정 — 기존 손님 기록은 그대로 둠)
    const r = await db
      .prepare("UPDATE users SET external_id = ?, provider = 'neuro', nickname = ?, last_seen = ? WHERE id = ? AND external_id IS NULL")
      .bind(ext, nick, now, current.id)
      .run()
    if ((r.meta?.changes ?? 0) > 0) {
      user = { id: current.id, hidden_at: null }
      upgraded = true
    }
  }
  if (!user) {
    const r = await db
      .prepare('INSERT INTO users (token_hash, external_id, provider, nickname, avatar, char_id, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
      .bind('member-' + randomToken(16), ext, kind, nick, Math.floor(Math.random() * 12), kind === 'world' ? (p.charId ?? null) : null, now, now)
      .first<{ id: number }>()
    user = { id: r!.id, hidden_at: null }
    created = true
  }
  return issueSession(db,user.id,now,created,upgraded,p.lookup || p.worldOnly ? null : p.pair??null,null,p.session??null)
}

async function issueSession(db:D1Database,id:number,now:number,created:boolean,upgraded:boolean,pair:string|null,until:number|null,session:string|null=null) {
  const token = randomToken()
  await db.prepare('INSERT INTO user_tokens (token_hash,user_id,created_at,training_pair,training_until,world_session) VALUES (?,?,?,?,?,?)').bind(await sha256Hex(token),id,now,pair,until,session).run()
  // keep only the newest device tokens per member
  await db
    .prepare('DELETE FROM user_tokens WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM user_tokens WHERE user_id = ? ORDER BY created_at DESC,rowid DESC LIMIT ?)')
    .bind(id,id,MAX_TOKENS_PER_MEMBER)
    .run()
  return { token, userId:id, created, upgraded }
}
