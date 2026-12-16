/**
 * API client + offline submission queue.
 * Finished ranked games are queued (IndexedDB) and submitted when online.
 * The server's session state machine makes re-submission idempotent, so the
 * queue can safely retry without double rewards.
 */
import { changeList, kvGet, moveLinkedSave } from './storage'

export interface PendingSubmit {
  activeMs?: number
  sessionId: string
  moves: [number, number, number][]
  score: number
  engineVersion: string
  tries: number
  queuedAt: number
}

let token: string | null = null
let linkedOwner: {id:number;formerId:number}|null=null
/** called when the server answers 403 members_only (원브레인월드 회원만 이용) */
let onMembersOnly: ((reenter?:boolean,reason?:string) => void) | null = null
export function setMembersOnlyHandler(fn: (reenter?:boolean,reason?:string) => void) {
  onMembersOnly = fn
}
/** called when the server could not reach World for a moment (503 world_session_unavailable).
 *  This is not a sign-out: the member module re-checks a few times before it stops the page. */
let onSessionTrouble: (() => void) | null = null
export function setSessionTroubleHandler(fn: () => void) {
  onSessionTrouble = fn
}

/** current auth token (for small side requests that must not affect the session checks) */
let lastKnown: string | null = null
export const currentToken = () => token ?? lastKnown

export function setToken(t: string | null) {
  if (t) lastKnown = t
  if (token !== t) linkedOwner=null
  token = t
}

export async function linkOwner(user:{id:number;formerId?:number}){
  if(!user.formerId)return
  linkedOwner={id:user.id,formerId:user.formerId}
  await moveLinkedSave(user.formerId,user.id).catch(()=>{})
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: any) {
    super(code)
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
  const currentToken=token
  const ctrl = new AbortController()
  const to = setTimeout(() => ctrl.abort(), opts.timeout ?? 10000)
  try {
    const res = await fetch('/api' + path, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: 'Bearer ' + token } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    })
    const data: any = await res.json().catch(() => ({}))
    if(currentToken!==token)throw new ApiError(0,'session_changed',{})
    if(res.status===503 && data?.error==='world_session_unavailable')onSessionTrouble?.()
    if (res.status === 403 && data?.error === 'members_only') onMembersOnly?.()
    if (res.status === 403 && data?.error === 'training_relink_required') onMembersOnly?.(true)
    if (!res.ok) throw new ApiError(res.status, data?.error || 'http_' + res.status, data)
    if ((path==='/me'||path==='/training/summary') && currentToken && currentToken===token && data.user?.formerId) {
      await linkOwner(data.user)
    }
    return data as T
  } finally {
    clearTimeout(to)
  }
}

type Training = 'blockflow' | 'memory' | 'stroop' | 'bubble' | 'hidden'
type Submission = { activeMs?: number; sessionId: string; owner?: number; score: number; engineVersion: string; moves?: number[][]; events?: number[][]; responses?: unknown }
const queueKey = (game: Training) => game === 'blockflow' ? 'submitQueue' : game + 'Queue'
const active = new Set<string>()
const keyOf = (game: Training, p: Submission) => game + ':' + p.sessionId

export function remember(game: Training, p: Submission) {
  return changeList<Submission>(queueKey(game), rows => rows.some(x => x.sessionId === p.sessionId) ? rows : [...rows, p])
}

async function transmit(game: Training, p: Submission) {
  const { sessionId, activeMs, score, engineVersion, responses, events, moves } = p
  const key = keyOf(game, p)
  active.add(key)
  try {
    const result = await api<any>((game === 'blockflow' ? '' : '/' + game) + '/sessions/' + sessionId + '/submit', {
      body: { activeMs, score, engineVersion, responses, events, moves }, timeout: 15000,
    })
    if (result.status !== 'verified') throw new Error('unconfirmed submission')
    await discard(game, p)
    return result
  } catch (e) {
    // Auth failures can be temporary, especially when switching accounts on a shared device.
    if (e instanceof ApiError && [400, 409, 422].includes(e.status)) await discard(game, p)
    throw e
  } finally { active.delete(key) }
}
function discard(game: Training, p: Submission) {
  return changeList<Submission>(queueKey(game), rows => rows.filter(x => x.sessionId !== p.sessionId))
}

export async function sendTraining(game: Training, p: Submission) {
  await remember(game, p).catch(() => {}) // still attempt the server if storage is unavailable
  return transmit(game, p)
}

type Listener = (sessionId: string, data: any) => void
export async function resend(game: Training, owner?: number, onResult?: Listener) {
  if (!token || !navigator.onLine) return
  const identity = token
  const rows = await kvGet<Submission[]>(queueKey(game))
  if (!Array.isArray(rows)) return
  for (const p of rows) {
    if (identity !== token || !navigator.onLine) break
    const linked=linkedOwner && linkedOwner.id===owner && linkedOwner.formerId===p.owner
    if ((p.owner != null && p.owner !== owner && !linked) || active.has(keyOf(game,p))) continue
    try {
      const data = await transmit(game,p)
      onResult?.(p.sessionId,data)
    } catch (e) {
      if (e instanceof ApiError && [400,409,422].includes(e.status))
        onResult?.(p.sessionId,{ status:'rejected', error:e.code, reason:e.data?.reason })
      else if (!(e instanceof ApiError && [403,404].includes(e.status))) break
    }
  }
}
export const queueSubmit = (p: PendingSubmit & {owner?: number}) => remember('blockflow',p)
export const flushQueue = (onResult?: Listener, owner?: number) => resend('blockflow',owner,onResult)
