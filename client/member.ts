/**
 * 뉴로메트릭 멤버십 앱 → 트레이닝센터 회원 입장.
 * The app opens this site with  #t=<ticket>  (optionally &app=1). We exchange the ticket once
 * for this site's own device token (POST /api/auth/neuro), keep the guest records by upgrading
 * the current guest account, and remove the ticket from the address bar right away.
 */
import { api, setToken } from './net'
import { kvGet, kvSet } from './storage'

const TICKET_RE = /(?:^|[#&])t=([A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)/

export const isFramed = (() => {
  try { return window.self !== window.top } catch { return true }
})()
/** 뉴로메트릭 app origins allowed to host the training center (production + Pages preview) */
const APP_ORIGIN_RE = /^https:\/\/((www\.)?ilovebrain\.kr|neuro\.ilovebrain\.kr|([a-z0-9-]+\.)?neurometric-member\.pages\.dev)$/
/** 원브레인월드 허브 (허브 안 iframe 으로 열 때) */
export const WORLD_ORIGIN = 'https://world.ilovebrain.kr'
function parentOrigin(): string | null {
  try {
    const ao = (location as any).ancestorOrigins as DOMStringList | undefined
    const o = ao && ao.length ? ao[0] : document.referrer ? new URL(document.referrer).origin : ''
    return APP_ORIGIN_RE.test(o) || o === WORLD_ORIGIN ? o : null
  } catch {
    return null
  }
}

/** Reads and strips the ticket from the hash. Returns the ticket or null. */
function takeTicket(): string | null {
  const h = location.hash
  const m = TICKET_RE.exec(h)
  if (!m) return null
  // keep any other hash part (e.g. #ranking) but drop t= / app=
  const rest = h.replace(/^#/, '').split('&').filter((kv) => !/^(t|app)=/.test(kv)).join('&')
  history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : ''))
  return m[1]
}

let pending: Promise<any | null> | null = null
/**
 * Call before the page's own auth. If a ticket is in the address, signs in as the member
 * and returns the member profile; otherwise returns null (the page continues as before).
 */
export function consumeMemberTicket(): Promise<any | null> {
  if (pending) return pending
  pending = (async () => {
    const ticket = takeTicket()
    if (!ticket) return null
    const prev = await kvGet<string>('token')
    if (prev) setToken(prev)
    try {
      const r = await api<{ token: string; user: any }>('/auth/neuro', { body: { ticket }, timeout: 12000 })
      await kvSet('token', r.token)
      setToken(r.token)
      return r.user
    } catch {
      // invalid / expired ticket → keep using the existing (guest) account
      if (prev) setToken(prev)
      return null
    } finally {
      notifyApp('training-ready')
    }
  })()
  return pending
}

/** Which known host shows us in an iframe: 뉴로메트릭 app, 원브레인월드 hub, or none. */
export function hostKind(): 'neuro' | 'world' | null {
  if (!isFramed) return null
  const o = parentOrigin()
  return o === WORLD_ORIGIN ? 'world' : o ? 'neuro' : null
}

/**
 * Tells the host (when it shows us in an iframe) about the page.
 *  - 뉴로메트릭 app: training-ready / training-close
 *  - 원브레인월드 hub: training-close → { type: 'obw:home' } (허브 홈으로), others are not sent
 */
export function notifyApp(type: string) {
  if (!isFramed) return
  const o = parentOrigin()
  if (!o) return // never post to an unknown parent ('*' is not used)
  if (o === WORLD_ORIGIN) {
    if (type !== 'training-close') return
    try { window.parent.postMessage({ type: 'obw:home' }, o) } catch { /* ignore */ }
    return
  }
  try { window.parent.postMessage({ type }, o) } catch { /* ignore */ }
}
