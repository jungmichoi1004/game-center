/**
 * API client + offline submission queue.
 * Finished ranked games are queued (IndexedDB) and submitted when online.
 * The server's session state machine makes re-submission idempotent, so the
 * queue can safely retry without double rewards.
 */
import { kvGet, kvSet } from './storage'

export interface PendingSubmit {
  sessionId: string
  moves: [number, number, number][]
  score: number
  engineVersion: string
  tries: number
  queuedAt: number
}

let token: string | null = null
/** called when the server answers 403 members_only (원브레인월드 회원만 이용) */
let onMembersOnly: (() => void) | null = null
export function setMembersOnlyHandler(fn: () => void) {
  onMembersOnly = fn
}

export function setToken(t: string | null) {
  token = t
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: any) {
    super(code)
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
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
    if (res.status === 403 && data?.error === 'members_only') onMembersOnly?.()
    if (!res.ok) throw new ApiError(res.status, data?.error || 'http_' + res.status, data)
    return data as T
  } finally {
    clearTimeout(to)
  }
}

const QUEUE_KEY = 'submitQueue'

export async function queueSubmit(p: PendingSubmit) {
  const q = (await kvGet<PendingSubmit[]>(QUEUE_KEY)) || []
  if (!q.some((x) => x.sessionId === p.sessionId)) q.push(p)
  await kvSet(QUEUE_KEY, q)
}

let flushing = false
/** Tries to submit all queued games. Returns results of successful submits. */
export async function flushQueue(onResult?: (sessionId: string, data: any) => void): Promise<void> {
  if (flushing || !token || !navigator.onLine) return
  flushing = true
  try {
    const q = (await kvGet<PendingSubmit[]>(QUEUE_KEY)) || []
    const keep: PendingSubmit[] = []
    for (const p of q) {
      try {
        const data = await api(`/sessions/${p.sessionId}/submit`, {
          body: { moves: p.moves, score: p.score, engineVersion: p.engineVersion },
          timeout: 15000,
        })
        onResult?.(p.sessionId, data)
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
          // permanent failure (rejected / not found) – drop it
          onResult?.(p.sessionId, { status: 'rejected', error: e.code, reason: e.data?.reason })
          continue
        }
        p.tries++
        if (p.tries < 50) keep.push(p)
      }
    }
    await kvSet(QUEUE_KEY, keep)
  } finally {
    flushing = false
  }
}
