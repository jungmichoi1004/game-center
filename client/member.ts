/**
 * 뉴로메트릭 멤버십 앱 → 트레이닝센터 회원 입장.
 * The app opens this site with  #t=<ticket>  (optionally &app=1). We exchange the ticket once
 * for this site's own device token (POST /api/auth/neuro), keep the guest records by upgrading
 * the current guest account, and remove the ticket from the address bar right away.
 */
import { askToMerge, type Preview } from './discovery'
import { api, ApiError, linkOwner, setToken, setMembersOnlyHandler, setSessionTroubleHandler } from './net'
import { kvGet, kvSet, kvDel } from './storage'
import { logEvent, gameFromPath, mark } from './events'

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

// Member credentials belong to this tab. Only guest saves use persistent storage.
const tabKey='bt:member-session'
let activeToken:string|null=null
let stopped=false
let paused=false
let checking:Promise<void>|null=null
let initialized:Promise<{user:any;token:string}|null>|null=null
function tabToken(){
  try{return sessionStorage.getItem(tabKey)}catch{return null}
}
function storeTab(value:string){
  try{sessionStorage.setItem(tabKey,value)}catch{ /* current page can still use its in-memory session */ }
}
function stopMember(){
  stopped=true
  activeToken=null
  setToken(null)
  storeTab('ended')
  showMembersGate(true)
}

/*
 * World sign-in check.
 * A clear "no" from the server (401/403) ends the member page at once.
 * "Could not check" is NOT a sign-out:
 *  - no answer at all (phone network not ready yet, e.g. right after coming back from
 *    KakaoTalk or another app, or a request frozen while the app was in the background):
 *    keep playing and keep checking; this alone never shows the re-entry screen.
 *  - the server answered but could not reach World (503): check again, and show the
 *    re-entry screen only after 5 of these in a row (~40s+).
 * Nothing is counted while the page is hidden or paused; coming back starts a fresh check.
 * The page is covered while hidden so the last member's screen is not shown before the
 * check; if the check cannot get an answer the cover is lifted and checking continues.
 */
let failures=0
let netTries=0
let checkingAway=false
let retryTimer=0
const SERVER_RETRY=[3000,6000,12000,20000] // 5th World failure in a row shows the screen
const NET_RETRY=[2000,4000,8000,15000,30000]
const away=()=>document.hidden||paused
function uncover(){
  if(!away() && !gateShown)document.documentElement.style.visibility=''
}
function schedule(ms:number){
  clearTimeout(retryTimer)
  retryTimer=window.setTimeout(()=>{if(!away())void validateResume()},ms)
}
function sessionTrouble(kind:'server'|'network'='server'){
  if(!activeToken||stopped||gateShown)return
  if(away())return // the visibility / resume handlers check again on return
  uncover()
  if(kind==='network'){
    schedule(NET_RETRY[Math.min(netTries++,NET_RETRY.length-1)])
    return
  }
  failures++
  if(failures>SERVER_RETRY.length){showMembersGate(true,'world_session_unavailable');return}
  schedule(SERVER_RETRY[failures-1])
}

async function validateResume():Promise<void>{
  if(!activeToken||stopped||gateShown)return
  // a check that began in the background may have been frozen: run a fresh one after it
  if(checking)return checkingAway&&!away()?checking.then(():Promise<void>=>validateResume()):checking
  const owner=activeToken
  const startedAway=away()
  checkingAway=startedAway
  checking=(async()=>{
    try{
      await api('/auth/session',{timeout:9000})
      if(owner!==activeToken)return
      failures=0
      netTries=0
      clearTimeout(retryTimer)
      uncover()
    }catch(e){
      if(owner===activeToken && !gateShown){
        if(e instanceof ApiError && (e.status===401||e.status===403))stopMember()
        // a 503 world_session_unavailable was already counted by the net.ts handler
        else if(e instanceof ApiError && (e.code==='world_session_unavailable'||e.code==='session_changed')){/* counted */}
        // started or ended in the background: the request may have been frozen; check again on return
        else if(startedAway||away()){/* visibility / resume handler checks again */}
        else sessionTrouble(e instanceof ApiError && e.status>0?'server':'network')
      }
    }finally{checking=null}
  })()
  return checking
}

let watching=false
function watchSession(){
  if(watching)return
  watching=true
  window.setInterval(()=>{if(!document.hidden&&!paused)void validateResume()},30000)
}
function cover(){
  if(activeToken&&!gateShown)document.documentElement.style.visibility='hidden'
}
// Coming back: check again, but never leave a blank screen for long while the phone's
// network is still slow. After 3s without an answer the game is shown and checking goes on;
// a clear 401/403 still ends it the moment it arrives.
let coverTimer=0
function returned(){
  netTries=0
  clearTimeout(coverTimer)
  coverTimer=window.setTimeout(uncover,3000)
  void validateResume()
}
if(typeof window!=='undefined'){
  window.addEventListener('message',async e=>{
    if(e.origin!==WORLD_ORIGIN || e.source!==window.parent || !isFramed)return
    const msg=e.data
    if(msg?.type==='obw:pause'){paused=true;mark('world-pause');cover();return}
    if(msg?.type==='obw:resume'){paused=false;mark('world-resume');returned();return}
    if(msg?.type!=='obw:logout'||typeof msg.requestId!=='string')return
    const token=activeToken||tabToken()
    stopMember()
    let ok=true
    if(token && token!=='ended'){
      try{
        const res=await fetch('/api/auth/logout',{method:'POST',headers:{authorization:'Bearer '+token},keepalive:true})
        ok=res.ok
      }catch{ok=false}
    }
    window.parent.postMessage({type:'obw:logout-result',requestId:msg.requestId,ok},WORLD_ORIGIN)
  })
  window.addEventListener('pagehide',cover)
  window.addEventListener('pageshow',e=>{if(e.persisted)returned()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cover();else returned()})
  // Losing the network for a moment must not stop a game: check again once it is back.
  window.addEventListener('online',()=>void validateResume())
}

// One shared initialization for the portal and all five training pages.
export function trainingSession(){
  if(stopped)return Promise.resolve(null)
  return initialized??=startSession()
}
async function startSession():Promise<{user:any;token:string}|null>{
  const entry=await consumeMemberTicket()
  if(stopped||entry===false)return null
  if(entry && activeToken)return {user:entry,token:activeToken}
  const saved=tabToken()
  if(saved==='ended'){showMembersGate(true);return null}
  let token=saved||await kvGet<string>('token')
  if(stopped)return null
  // Opening a game page re-checks the member. A phone that is briefly offline or one slow
  // World answer must not show the re-entry screen at once: wait and try a few times first.
  if(!navigator.onLine && saved)await waitOnline(8000)
  if(stopped)return null
  if(!navigator.onLine){
    if(saved)showMembersGate(true,'world_session_unavailable')
    initialized=null
    return null
  }
  if(token){
    setToken(token)
    try{
      const {user}=saved?await meWithRetry():await api<{user:any}>('/me')
      if(stopped)return null
      if(user.provider==='world'||user.provider==='neuro'){
        activeToken=token
        if(paused||document.hidden)cover()
        watchSession()
      }
      return {user,token}
    }catch(e){
      if(stopped)return null
      setToken(null)
      if(saved){
        if(e instanceof ApiError && [401,403].includes(e.status))stopMember()
        else showMembersGate(true,'world_session_unavailable')
        return null
      }
      if(!(e instanceof ApiError)||e.status!==401){initialized=null;return null}
      await kvDel('token')
    }
  }
  if(stopped)return null
  try{
    const guest=await api<{token:string;user:any}>('/auth/guest',{body:{}})
    if(stopped)return null
    setToken(guest.token)
    await kvSet('token',guest.token)
    return guest
  }catch{initialized=null;return null}
}


function waitOnline(ms:number){
  return new Promise<void>(done=>{
    const t=window.setTimeout(finish,ms)
    function finish(){clearTimeout(t);window.removeEventListener('online',finish);done()}
    window.addEventListener('online',finish)
  })
}
/** /me for a member page: a clear 401/403 ends at once, "could not check" is tried again. */
async function meWithRetry(){
  // ~30s in all: a phone coming back from another app can take a while to get its network back
  const waits=[1000,2000,4000,8000,15000]
  for(let i=0;;i++){
    try{return await api<{user:any}>('/me',{timeout:9000})}
    catch(e){
      const clear=e instanceof ApiError && (e.status===401||e.status===403)
      if(clear||stopped||i>=waits.length)throw e
      await new Promise(r=>setTimeout(r,waits[i]))
      if(!navigator.onLine)await waitOnline(8000)
    }
  }
}

let pending: Promise<any | null> | null = null
/**
 * Call before the page's own auth. If a ticket is in the address, signs in as the member
 * and returns the member profile; returns null without a ticket or false to stop on a failed exchange.
 */
export function consumeMemberTicket(): Promise<any | null> {
  if (pending) return pending
  pending = (async () => {
    if(location.hash==='#world-logged-out'){
      stopMember()
      return false
    }
    const hadTicket=/(?:^|[#&])t=/.test(location.hash)
    const ticket = takeTicket()
    if (!ticket){
      if(hadTicket){stopMember();return false}
      return null
    }
    storeTab('ended')
    setToken(null)
    const prev=await kvGet<string>('token')
    if(stopped)return false
    if(prev)setToken(prev)
    try {
      // 뉴로메트릭(sub "n…")·원브레인월드(sub "w…") 입장권 모두 같은 주소 — 서버가 sub 로 키를 고름
      type Login={ token:string;user:any;merged?:boolean;retryLookup?:boolean }
      const first=await api<Login|{preview:Preview}>('/auth/member',{body:{ticket,discovery:1},timeout:12000})
      let r:Login
      if('preview' in first){
        setToken(null)
        const decision=await askToMerge(first.preview)
        if(stopped)return false
        if(decision==='later'&&!first.preview.existing){
          if(hostKind()==='world')notifyApp('training-close')
          else window.location.replace(WORLD_LOGIN_URL)
          showMembersGate(true)
          return false
        }
        r=await api<Login>('/auth/member',{body:{ticket,decision,challenge:first.preview.challenge,consent:decision==='merge'},timeout:12000})
      }else r=first
      if(!r.token || !r.user)throw new Error('invalid_login')
      if(stopped)return false
      storeTab(r.token)
      activeToken=r.token
      setToken(r.token)
      await linkOwner(r.user)
      if(stopped)return false
      if(paused||document.hidden)cover()
      watchSession()
      if(r.merged || r.retryLookup)window.dispatchEvent(new CustomEvent('training-link-notice',{detail:r.merged?'merged':'retry'}))
      return r.user
    } catch(e) {
      setToken(null)
      showMembersGate(true,e instanceof ApiError ? e.code : 'world_session_unavailable')
      return false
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
 * 원브레인월드 회원만 이용할 수 있을 때(서버 MEMBERS_ONLY) 훈련 대신 보여 주는 안내 화면.
 * 손님 기록은 지우지 않는다(토큰도 그대로 둠).
 */
export function showMembersGate(reenter=false,reason='') {
  if (gateShown || typeof document === 'undefined') return
  gateShown = true
  logEvent(gameFromPath(), 'gate', { reenter, reason, failures, netTries })
  document.documentElement.style.visibility=''
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close())
  for(const child of document.body.children)if(child instanceof HTMLElement)child.inert=true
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
      <small>회원이 되시면 훈련 기록과 순위가 저장되고<br>크레딧도 받을 수 있어요.</small>
    </div>`
  if(reenter){
    el.querySelector('h1')!.textContent='회원 연결을 다시 확인해 주세요'
    el.querySelector('p')!.textContent='원브레인월드에서 트레이닝센터를 다시 열어 주세요. 문제가 계속되면 뉴로메트릭과 월드의 계정 연결을 확인해 주세요.'
    const notices:Record<string,string>={
      world_session_unavailable:'월드 로그인 상태를 확인하지 못했어요. 인터넷 연결을 확인한 뒤 월드에서 다시 입장해 주세요.',
      lookup_unavailable:'이전 훈련 기록을 확인하지 못했어요. 잠시 뒤 월드에서 다시 입장해 주세요.',
      neuro_confirmation_required:'뉴로메트릭에서 비밀번호 변경이나 추가 인증이 필요한지 확인한 뒤 월드에서 다시 입장해 주세요.',
      ticket_expired:'입장 시간이 지났어요. 원브레인월드에서 다시 입장해 주세요.',
      ticket_used:'이미 사용한 입장권이에요. 원브레인월드에서 다시 입장해 주세요.',
      rate_limited:'입장 요청이 많아요. 잠시 뒤 월드에서 다시 입장해 주세요.'
    }
    if(notices[reason])el.querySelector('p')!.textContent=notices[reason]
    el.querySelector('small')!.remove()
  }
  document.body.appendChild(el)
  document.documentElement.style.overflow = 'hidden'
  // 허브 안: 새 창을 열지 않고 월드에 로그인을 부탁 → 월드가 로그인 뒤 이 앱으로 돌려보냄 (월드 지시 2026-12-13)
  if (inWorld) el.querySelector('#mg-go')!.addEventListener('click', () => notifyApp('training-login'))
  ;(el.querySelector('#mg-go') as HTMLElement).focus({ preventScroll: true })
}
setMembersOnlyHandler(showMembersGate)
setSessionTroubleHandler(sessionTrouble)

/** 회원 종류 이름 (화면 문구용) */
export const memberLabel = (provider?: string) => (provider === 'world' ? '원브레인월드' : provider === 'neuro' ? '뉴로메트릭' : '')

/** 손님용 「원브레인월드 로그인」 버튼 동작: 허브 안이면 obw:login, 아니면 월드 허브로 이동 */
export function worldLogin() {
  if (hostKind() === 'world') notifyApp('training-login')
  else window.top!.location.href = WORLD_LOGIN_URL
}
