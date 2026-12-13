/**
 * 뉴로메트릭 멤버십 앱 → 트레이닝센터 회원 입장.
 * The app opens this site with  #t=<ticket>  (optionally &app=1). We exchange the ticket once
 * for this site's own device token (POST /api/auth/neuro), keep the guest records by upgrading
 * the current guest account, and remove the ticket from the address bar right away.
 */
import { api, setToken, setMembersOnlyHandler } from './net'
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
      // 뉴로메트릭(sub "n…")·원브레인월드(sub "w…") 입장권 모두 같은 주소 — 서버가 sub 로 키를 고름
      const r = await api<{ token: string; user: any }>('/auth/member', { body: { ticket }, timeout: 12000 })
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
 *  - 원브레인월드 hub: training-close → { type: 'obw:home' } (허브 홈으로)
 *                      training-login → { type: 'obw:login' } (월드 로그인 화면 → 로그인 뒤 이 앱으로 돌아옴), others are not sent
 */
export function notifyApp(type: string) {
  if (!isFramed) return
  const o = parentOrigin()
  if (!o) return // never post to an unknown parent ('*' is not used)
  if (o === WORLD_ORIGIN) {
    const t = type === 'training-close' ? 'obw:home' : type === 'training-login' ? 'obw:login' : ''
    if (!t) return
    try { window.parent.postMessage({ type: t }, o) } catch { /* ignore */ }
    return
  }
  try { window.parent.postMessage({ type }, o) } catch { /* ignore */ }
}

/* ---------------------------------------------------------------- 회원만 이용 안내 */
export const WORLD_LOGIN_URL = 'https://world.ilovebrain.kr/hub'
let gateShown = false
/**
 * 원브레인월드 회원만 이용할 수 있을 때(서버 MEMBERS_ONLY) 게임 대신 보여 주는 안내 화면.
 * 손님 기록은 지우지 않는다(토큰도 그대로 둠).
 */
export function showMembersGate() {
  if (gateShown || typeof document === 'undefined') return
  gateShown = true
  const inWorld = hostKind() === 'world'
  const el = document.createElement('div')
  el.id = 'members-gate'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-labelledby', 'mg-title')
  el.innerHTML = `
    <style>
      #members-gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;
        background:radial-gradient(120% 60% at 50% -10%,#1F3A78 0%,#0F1D40 45%,#0B1530 100%),#0B1530;color:#F2F5FB;
        font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;word-break:keep-all;text-align:center}
      #members-gate .mg-box{width:100%;max-width:420px}
      #members-gate .mg-ic{width:84px;height:84px;margin:0 auto 18px;border-radius:24px;display:grid;place-items:center;background:rgba(255,214,107,.16);border:1.5px solid rgba(255,214,107,.4)}
      #members-gate .mg-ic svg{width:44px;height:44px;fill:none;stroke:#FFD66B;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      #members-gate h1{font-size:26px;font-weight:900;line-height:1.35;letter-spacing:-.03em}
      #members-gate p{font-size:18px;line-height:1.6;color:#C3CFE6;margin-top:12px}
      #members-gate a,#members-gate button{display:flex;align-items:center;justify-content:center;width:100%;min-height:62px;margin-top:26px;border:0;border-radius:20px;
        background:#FFD66B;color:#1A1300;font:inherit;font-size:21px;font-weight:900;text-decoration:none;cursor:pointer}
      #members-gate small{display:block;margin-top:16px;font-size:15px;color:#8FA2C8;line-height:1.55}
    </style>
    <div class="mg-box">
      <div class="mg-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><path d="M12 14.5v2.5"/></svg></div>
      <h1 id="mg-title">트레이닝센터는<br>원브레인월드 회원만<br>이용할 수 있어요</h1>
      <p>원브레인월드에 로그인한 뒤<br>허브에서 「트레이닝센터」를 눌러 주세요.</p>
      ${inWorld ? '<button type="button" id="mg-go">원브레인월드 로그인</button>' : `<a id="mg-go" href="${WORLD_LOGIN_URL}" target="_top" rel="noopener">원브레인월드에서 로그인</a>`}
      <small>회원이 되시면 게임 기록과 순위가 저장되고<br>크레딧도 받을 수 있어요.</small>
    </div>`
  document.body.appendChild(el)
  document.documentElement.style.overflow = 'hidden'
  // 허브 안: 새 창을 열지 않고 월드에 로그인을 부탁 → 월드가 로그인 뒤 이 앱으로 돌려보냄 (월드 지시 2026-12-13)
  if (inWorld) el.querySelector('#mg-go')!.addEventListener('click', () => notifyApp('training-login'))
  ;(el.querySelector('#mg-go') as HTMLElement).focus({ preventScroll: true })
}
setMembersOnlyHandler(showMembersGate)

/** 회원 종류 이름 (화면 문구용) */
export const memberLabel = (provider?: string) => (provider === 'world' ? '원브레인월드' : provider === 'neuro' ? '뉴로메트릭' : '')

/** 손님용 「원브레인월드 로그인」 버튼 동작: 허브 안이면 obw:login, 아니면 월드 허브로 이동 */
export function worldLogin() {
  if (hostKind() === 'world') notifyApp('training-login')
  else window.top!.location.href = WORLD_LOGIN_URL
}
