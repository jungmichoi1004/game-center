/**
 * 원브레인월드 연동 (2026-12-13 확정 지시문).
 *
 *  - 입장권: sub = "w"+32자 → users.external_id = 'world:<sub>', provider = 'world' (member-link.ts)
 *  - 손님 입장 금지: env.MEMBERS_ONLY = '1' 일 때 손님 토큰·손님 생성 → 403 members_only
 *  - 크레딧 지급: env.WORLD_API_ON = '1' 일 때만 월드 서버(haa-pay)로 서버끼리 호출 (x-service-key)
 *      POST /internal/training/grant   { sub, amount, reason, ref }
 *      POST /internal/training/status  { subs: [...] }  (최대 100)
 *      GET  /internal/training/balance?sub=
 *    같은 ref 는 월드에서 한 번만 반영. 결과를 모르면(네트워크 오류·busy·429) 같은 ref 로 다시 보냄.
 *  - 탈퇴: 하루 한 번 상태 확인 → withdrawn 이면 바로 숨김(hidden_at), purge_after 지나면 기록 삭제
 *  - Pages 에는 정기 실행이 없어서, 요청이 올 때 마지막 실행 시각을 보고 뒤에서(waitUntil) 돌린다.
 * 키 값은 코드·로그에 남기지 않는다.
 */
import type { Context } from 'hono'
import type { AuthUser, Env } from './auth'
import { MAX_REWARD_PER_GRANT } from './config'
import { flushPlays } from './world-plays'

export const WORLD_PAY_DEFAULT = 'https://haa-pay.danhobeats.workers.dev'
const CALL_TIMEOUT_MS = 4000
const STATUS_EVERY_MS = 24 * 3600 * 1000
const FLUSH_EVERY_MS = 60 * 1000
const PURGE_EVERY_MS = 6 * 3600 * 1000
/** 게임 한 판 기록을 월드로 보내는 간격 (월드앱통계 3단계) */
const PLAYS_EVERY_MS = 5 * 60 * 1000
/** 전송 실패는 이 기간 동안 같은 ref 로 계속 다시 보낸다 (월드가 스위치를 닫거나 키를 바꾸는 동안 보상이 사라지지 않게) */
const RETRY_FOR_MS = 7 * 24 * 3600 * 1000
/**
 * 다시 보내는 오류 (2026-12-13 월드 회신):
 *  - 전송 실패: network · timeout · 5xx · busy · rate_limited · grant_off
 *  - 월드 TRAINING_API 스위치 닫힘: 404 not_found (unknown_sub 와 이름으로 구분) · 경로 404(JSON 아님)
 *  - 서비스 키 틀림: 401 unauthorized
 * 거절(다시 보내지 않음): unknown_sub · member_inactive · bad_input · ref_conflict 그리고 그 밖의 처음 보는 오류
 */
const RETRYABLE = new Set(['invalid_grant','http_429','network', 'timeout', 'busy', 'rate_limited', 'grant_off', 'http_5xx', 'not_found', 'not_found_path', 'unauthorized', 'http_401'])

type Bindings = Env['Bindings']
export const worldApiOn = (env: Bindings) => env.WORLD_API_ON === '1' && !!env.TRAINING_CREDIT_KEY && env.TRAINING_CREDIT_KEY.length >= 16
export const membersOnly = (env: Bindings) => env.MEMBERS_ONLY === '1'
export const worldSubOf = (u: Pick<AuthUser, 'provider' | 'external_id'>) =>
  u.provider === 'world' && typeof u.external_id === 'string' && u.external_id.startsWith('world:') ? u.external_id.slice(6) : null

/** local credit_ledger ref → 월드 ref (회원 번호 대신 sub, 월드 표의 접두어) */
export function worldRef(localRef: string, sub: string): string | null {
  const p = localRef.split(':')
  if (p.length < 3) return null
  const [kind, , ...rest] = p
  const head = kind === 'levelup' ? 'level' : kind
  if (!['mission', 'level', 'best', 'weekly', 'stage', 'star', 'miles', 'daily', 'dchal'].includes(head)) return null
  const ref = [head, sub, ...rest].join(':')
  return /^[A-Za-z0-9_.:-]{8,100}$/.test(ref) ? ref : null
}

export interface WorldResult {
  ok: boolean
  status: number
  error?: string
  data?: any
}

async function callWorld(env: Bindings, method: 'GET' | 'POST', path: string, body?: unknown): Promise<WorldResult> {
  const base = (env.WORLD_PAY_BASE || WORLD_PAY_DEFAULT).replace(/\/+$/, '')
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS)
  try {
    const res = await fetch(base + path, {
      method,
      headers: { 'x-service-key': env.TRAINING_CREDIT_KEY || '', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
    const data: any = await res.json().catch(() => null)
    if (res.ok && data?.ok === true) return { ok: true, status: res.status, data }
    const error = res.status === 429 ? 'rate_limited' : res.ok && !data?.error ? 'invalid_grant' : typeof data?.error === 'string' ? data.error : res.status >= 500 ? 'http_5xx' : res.status === 404 ? 'not_found_path' : 'http_' + res.status
    return { ok: false, status: res.status, error, data }
  } catch (e: any) {
    return { ok: false, status: 0, error: e?.name === 'AbortError' ? 'timeout' : 'network' }
  } finally {
    clearTimeout(t)
  }
}

export interface WorldGrantOutcome {
  /** 월드에 실제로 들어간 양 (모르면 null) */
  granted: number | null
  limited: boolean
  /** done | pending(나중에 다시 보냄) | failed(보내지 않음) | off */
  state: 'done' | 'pending' | 'failed' | 'off'
}

/**
 * 로컬 지급이 기록된 뒤 부른다. 월드 회원 + 스위치 켜짐일 때만 월드로 보낸다.
 * 보관함(world_grants)에 먼저 적고 보내므로, 실패해도 같은 ref 로 다시 보낼 수 있다.
 */
export async function sendWorldGrant(env: Bindings, user: AuthUser, amount: number, reason: string, localRef: string, deadline = Date.now()+3000): Promise<WorldGrantOutcome> {
  const sub = worldSubOf(user)
  if (!sub || amount <= 0 || !worldApiOn(env)) return { granted: null, limited: false, state: 'off' }
  const ref = worldRef(localRef, sub)
  if (!ref) return { granted: null, limited: false, state: 'failed' }
  const now = Date.now()
  // 한 번에 150 을 넘는 금액은 월드로 보내지 않는다 (설정 검사로 막지만, 혹시 들어와도 여기서 한 번 더 막음)
  if (!Number.isInteger(amount) || amount > MAX_REWARD_PER_GRANT) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO world_grants (ref, local_ref, user_id, sub, amount, reason, status, attempts, last_error, created_at, updated_at) VALUES (?,?,?,?,?,?,'failed',0,'over_cap',?,?)`
    )
      .bind(ref, localRef, user.id, sub, amount, reason, now, now)
      .run()
    console.warn('[world] grant blocked ' + JSON.stringify({ ref: ref.split(':')[0] + ':…', amount, max: MAX_REWARD_PER_GRANT }))
    return { granted: null, limited: false, state: 'failed' }
  }
  await env.DB.prepare(
    `INSERT OR IGNORE INTO world_grants (ref, local_ref, user_id, sub, amount, reason, status, attempts, created_at, updated_at) VALUES (?,?,?,?,?,?,'pending',0,?,?)`
  )
    .bind(ref, localRef, user.id, sub, amount, reason, now, now)
    .run()
  return deliver(env, ref, deadline)
}

/** 보관함의 한 건을 월드로 보낸다 (같은 ref → 월드가 한 번만 반영). */
async function deliver(env: Bindings, ref: string, deadline = 0): Promise<WorldGrantOutcome> {
  const row = await env.DB.prepare('SELECT * FROM world_grants WHERE ref = ?').bind(ref).first<any>()
  if (!row) return { granted: null, limited: false, state: 'failed' }
  if (row.status === 'done') return { granted: row.granted, limited: !!row.limited, state: 'done' }
  if (row.status === 'failed') return { granted: null, limited: false, state: 'failed' }
  const post = () => callWorld(env, 'POST', '/internal/training/grant', { sub: row.sub, amount: row.amount, reason: row.reason, ref: row.ref })
  let r = await post()
  let attempts = 1
  if (r.error === 'rate_limited') {
    const delay = Math.max(1, Number(r.data?.retry_after) || 2) * 1000 + 100
    if (delay <= 2200 && Date.now()+delay <= deadline) {
      await new Promise(resolve => setTimeout(resolve,delay))
      const current = await readOutcome(env,ref)
      if (current.state !== 'pending') return current
      r = await post()
      attempts++
    }
  }
  const now = Date.now()
  if (r.ok) {
    const {granted,limited} = r.data
    if (!Number.isSafeInteger(granted) || granted < 0 || granted > row.amount || limited !== (granted < row.amount)) {
      r = {ok:false,status:r.status,error:'invalid_grant'}
    }
  }
  if (r.ok) {
    const granted = r.data.granted
    // A duplicate acknowledgement must not move yesterday's payment into today.
    const update = await env.DB.prepare("UPDATE world_grants SET status='done', granted=?, limited=?, attempts=attempts+?, last_error=NULL, updated_at=? WHERE ref=? AND status!='done'")
      .bind(granted, r.data.limited ? 1 : 0, attempts, now, ref).run()
    if (!update.meta.changes) return readOutcome(env,ref)
    // 운영 확인용 한 줄 (sub·키·잔액은 남기지 않음): 같은 ref 재전송이면 duplicate:true
    console.log('[world] grant ' + JSON.stringify({ ref: ref.split(':')[0] + ':…:' + ref.split(':').slice(2).join(':'), attempt: row.attempts + attempts, duplicate: !!r.data.duplicate, granted, limited: !!r.data.limited, day_used: r.data.day_used, day_left: r.data.day_left }))
    return { granted, limited: !!r.data.limited, state: 'done' }
  }
  const retry = RETRYABLE.has(r.error || '') && now - row.created_at < RETRY_FOR_MS
  // unknown_sub / member_inactive / bad_input / ref_conflict → 다시 보내지 않음
  // limited:true(granted < amount, 0 포함)는 위 r.ok 쪽에서 done 으로 끝남 — 부족분을 새 ref 로 보내지 않는다
  if (!retry) console.warn('[world] grant stopped ' + JSON.stringify({ ref: ref.split(':')[0] + ':…', error: r.error, http: r.status, attempt: row.attempts + attempts }))
  const update = await env.DB.prepare("UPDATE world_grants SET status=?, attempts=attempts+?, last_error=?, updated_at=? WHERE ref=? AND status='pending' AND attempts=?")
    .bind(retry ? 'pending' : 'failed', attempts, String(r.error || 'error').slice(0, 40), now, ref, row.attempts)
    .run()
  if (!update.meta.changes) return readOutcome(env,ref)
  if (r.error === 'member_inactive') await env.DB.prepare("UPDATE users SET world_status='suspended' WHERE id=? AND world_status IS NOT 'withdrawn'").bind(row.user_id).run()
  return { granted: null, limited: false, state: retry ? 'pending' : 'failed' }
}

async function readOutcome(env: Bindings, ref: string): Promise<WorldGrantOutcome> {
  const row = await env.DB.prepare('SELECT status,granted,limited FROM world_grants WHERE ref=?').bind(ref)
    .first<{status:'done'|'pending'|'failed';granted:number|null;limited:number}>()
  return {state:row?.status ?? 'failed',granted:row?.granted ?? null,limited:!!row?.limited}
}

// Only retry this submission's outstanding references, with a bounded background lifetime.
export async function retryBatch(env: Bindings, refs:string[]) {
  const end=Date.now()+22000
  for (const ref of refs) {
    if (Date.now()+6200>end) break
    await new Promise(resolve=>setTimeout(resolve,2100))
    await deliver(env,ref)
  }
}

/** 월드 지갑 잔액 (화면 표시용). 꺼져 있거나 월드 회원이 아니면 null. */
export async function worldBalance(env: Bindings, user: AuthUser): Promise<{ balance: number; dayUsed: number; dayLeft: number; resetsAt: number } | { error: string } | null> {
  const sub = worldSubOf(user)
  if (!sub || !worldApiOn(env)) return null
  const r = await callWorld(env, 'GET', '/internal/training/balance?sub=' + encodeURIComponent(sub))
  if (!r.ok) return { error: r.error || 'error' }
  const {balance,day_used:dayUsed,day_left:dayLeft,resets_at:resetsAt} = r.data
  if (![balance,dayUsed,dayLeft,resetsAt].every(Number.isSafeInteger) || dayUsed<0 || dayLeft<0)
    return {error:'bad_response'}
  return {balance,dayUsed,dayLeft,resetsAt}
}

/* ------------------------------------------------------------------ jobs */
async function due(db: D1Database, name: string, every: number, now: number): Promise<boolean> {
  // claim the slot atomically so concurrent requests don't run the same job
  const r = await db
    .prepare('INSERT INTO world_jobs (name, last_run) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET last_run = excluded.last_run WHERE world_jobs.last_run <= ?')
    .bind(name, now, now - every)
    .run()
  return (r.meta?.changes ?? 0) > 0
}

export const parseTime = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v
  if (typeof v === 'string' && v) {
    const t = Date.parse(v.includes('T') || v.includes('Z') ? v : v.replace(' ', 'T') + 'Z')
    return Number.isFinite(t) ? t : null
  }
  return null
}

/** 저장된 월드 회원의 상태를 물어본다 (100개씩). withdrawn → 숨김 + purge_after 저장. */
export async function checkStatuses(env: Bindings, now = Date.now()): Promise<{ checked: number; withdrawn: number; suspended: number; unknown: number; error?: string }> {
  const out = { checked: 0, withdrawn: 0, suspended: 0, unknown: 0 } as { checked: number; withdrawn: number; suspended: number; unknown: number; error?: string }
  if (!worldApiOn(env)) return { ...out, error: 'off' }
  const rows = await env.DB.prepare("SELECT id, external_id FROM users WHERE provider='world' AND external_id LIKE 'world:%' AND purge_after IS NULL ORDER BY COALESCE(status_checked_at,0) ASC LIMIT 1000").all<{ id: number; external_id: string }>()
  const list = (rows.results || []).map((r) => ({ id: r.id, sub: r.external_id.slice(6) }))
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100)
    const r = await callWorld(env, 'POST', '/internal/training/status', { subs: chunk.map((x) => x.sub) })
    // 운영 확인용 한 줄 (sub 는 남기지 않음): 응답 모양 — 항목 이름·상태·시각 형식
    console.log('[world] status ' + JSON.stringify({ http: r.status, ok: r.ok, error: r.error ?? null, topKeys: r.data ? Object.keys(r.data) : [], items: Array.isArray(r.data?.items) ? r.data.items.map((it: any) => ({ keys: Object.keys(it || {}), status: it?.status, subMatch: chunk.some((x) => x.sub === it?.sub), withdrawn_at: it?.withdrawn_at ?? null, purge_after: it?.purge_after ?? null })) : null }))
    if (!r.ok || !Array.isArray(r.data.items)) return { ...out, error: r.error || 'bad_response' }
    const stmts: D1PreparedStatement[] = []
    for (const it of r.data.items) {
      const u = chunk.find((x) => x.sub === it?.sub)
      if (!u) continue
      out.checked++
      const st = ['active', 'suspended', 'withdrawn', 'unknown'].includes(it.status) ? it.status : 'unknown'
      if (st === 'withdrawn') {
        out.withdrawn++
        const wAt = parseTime(it.withdrawn_at) ?? now
        const purge = parseTime(it.purge_after) ?? wAt + 30 * 86400000
        stmts.push(env.DB.prepare("UPDATE users SET world_status='withdrawn', hidden_at=COALESCE(hidden_at, ?), purge_after=?, status_checked_at=? WHERE id=?").bind(now, purge, now, u.id))
        stmts.push(env.DB.prepare('DELETE FROM user_tokens WHERE user_id=?').bind(u.id))
      } else {
        if (st === 'suspended') out.suspended++
        if (st === 'unknown') {
          out.unknown++
          console.warn('[world] status unknown for a stored world member (user id ' + u.id + ')')
        }
        stmts.push(env.DB.prepare('UPDATE users SET world_status=?, status_checked_at=? WHERE id=?').bind(st, now, u.id))
      }
    }
    if (stmts.length) await env.DB.batch(stmts)
  }
  return out
}

/** purge_after 가 지난 회원의 기록·크레딧 기록을 지운다. */
export async function purgeDue(db: D1Database, now = Date.now()): Promise<number> {
  const rows = await db.prepare('SELECT id FROM users WHERE purge_after IS NOT NULL AND purge_after <= ? LIMIT 50').bind(now).all<{ id: number }>()
  const ids = (rows.results || []).map((r) => r.id)
  for (const id of ids) {
    const tables = ['sessions', 'credit_ledger', 'stroop_sessions', 'stroop_progress', 'memory_sessions', 'memory_progress', 'bubble_sessions', 'bubble_progress', 'bubble_wallet', 'hidden_sessions', 'hidden_progress', 'user_tokens', 'world_grants']
    await db.batch([
      ...tables.map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(id)),
      db.prepare('DELETE FROM rate_limits WHERE key = ?').bind('u:' + id),
      db.prepare('DELETE FROM users WHERE id = ?').bind(id),
    ])
  }
  return ids.length
}

/** 보내지 못한 지급을 다시 보낸다 (같은 ref). */
export async function flushGrants(env: Bindings, limit = 20): Promise<number> {
  if (!worldApiOn(env)) return 0
  const rows = await env.DB.prepare("SELECT ref FROM world_grants WHERE status='pending' ORDER BY updated_at ASC LIMIT ?").bind(limit).all<{ ref: string }>()
  let n = 0
  for (const r of rows.results || []) {
    const o = await deliver(env, r.ref)
    if (o.state === 'done') n++
  }
  return n
}

/** 월드 회원이 끝낸 게임 판을 월드로 보낸다 (월드앱통계). 실패하면 다음 실행 때 같은 판부터 다시. */
export async function sendPlays(env: Bindings, now = Date.now()) {
  if (!worldApiOn(env)) return { sent: 0, error: 'off' }
  const r = await flushPlays(env.DB, (body) => callWorld(env, 'POST', '/internal/training/plays', body), now)
  if (r.sent || r.error) console.log('[world] plays ' + JSON.stringify(r))
  return r
}

/** 요청마다 불러도 되는 가벼운 확인: 때가 된 작업만 뒤에서 돌린다. */
export async function runDueJobs(env: Bindings, now = Date.now()): Promise<void> {
  // 스위치가 꺼져 있으면 아무것도 하지 않음 (D1 쓰기도 없음). 꺼진 동안의 정리는 /api/admin/world/run 으로.
  if (!worldApiOn(env)) return
  try {
    if (await due(env.DB, 'purge', PURGE_EVERY_MS, now)) await purgeDue(env.DB, now)
    if (await due(env.DB, 'flush', FLUSH_EVERY_MS, now)) await flushGrants(env)
    if (await due(env.DB, 'plays', PLAYS_EVERY_MS, now)) await sendPlays(env, now)
    if (await due(env.DB, 'status', STATUS_EVERY_MS, now)) {
      const r = await checkStatuses(env, now)
      // 실패하면 다음 요청에서 다시 시도하도록 시각을 되돌린다
      if (r.error) await env.DB.prepare('UPDATE world_jobs SET last_run = ? WHERE name = ?').bind(now - STATUS_EVERY_MS + FLUSH_EVERY_MS, 'status').run()
    }
  } catch (e) {
    console.warn('[world] job error', (e as Error)?.message)
  }
}

/** Hono helper: run the jobs after the response without delaying it. */
export function scheduleJobs(c: Context<Env>) {
  const p = runDueJobs(c.env)
  try {
    c.executionCtx.waitUntil(p)
  } catch {
    /* no execution context (tests) — the promise still runs */
  }
}

/** 순위에서 숨긴(탈퇴 확인) 회원 제외 조건 — sessions 별칭 s 기준 */
export const NOT_HIDDEN_S = 's.user_id NOT IN (SELECT id FROM users WHERE hidden_at IS NOT NULL)'
export const NOT_HIDDEN = 'user_id NOT IN (SELECT id FROM users WHERE hidden_at IS NOT NULL)'
