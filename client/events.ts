/**
 * Small event log for bug reports: why a game ended, errors on the phone, re-entry screens.
 * Sent with plain fetch (not api()) so a failed log never counts as a session problem.
 */
import { currentToken } from './net'

type Game = 'blockflow' | 'stroop' | 'memory' | 'bubble' | 'hidden' | 'portal' | 'meditation'
const trail: string[] = []
const t0 = Date.now()
let sent = 0
let errors = 0

/** recent page life events (app switch, network), newest last, with seconds since page start */
export function mark(what: string) {
  trail.push(Math.round((Date.now() - t0) / 1000) + 's ' + what)
  if (trail.length > 12) trail.shift()
}

export function gameFromPath(): Game {
  const p = location.pathname
  return p.includes('block-flow') ? 'blockflow' : p.includes('stroop') ? 'stroop' : p.includes('memory') ? 'memory'
    : p.includes('bubble') ? 'bubble' : p.includes('hidden') ? 'hidden' : p.includes('meditation') ? 'meditation' : 'portal'
}

export function logEvent(game: Game, kind: 'gameover' | 'error' | 'gate' | 'exit' | 'stuck', detail: Record<string, unknown> = {}) {
  const token = currentToken()
  if (!token || sent >= 30) return
  sent++
  const body = JSON.stringify({ game, kind, detail: { ...detail, trail: trail.slice(), ua: navigator.userAgent.slice(0, 160), w: innerWidth, h: innerHeight, v: document.visibilityState } })
  try {
    void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body }).catch(() => {})
  } catch { /* logging must never break the game */ }
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => mark(document.hidden ? 'hidden' : 'visible'))
  window.addEventListener('online', () => mark('online'))
  window.addEventListener('offline', () => mark('offline'))
  window.addEventListener('pagehide', () => mark('pagehide'))
  window.addEventListener('pageshow', (e) => mark(e.persisted ? 'pageshow(bfcache)' : 'pageshow'))
  window.addEventListener('error', (e) => {
    if (errors++ >= 5) return
    logEvent(gameFromPath(), 'error', { msg: String(e.message).slice(0, 300), at: (e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno, stack: String((e.error as Error)?.stack || '').slice(0, 600) })
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (errors++ >= 5) return
    const r = e.reason as Error
    logEvent(gameFromPath(), 'error', { msg: 'unhandled: ' + String(r?.message ?? r).slice(0, 300), stack: String(r?.stack || '').slice(0, 600) })
  })
}
