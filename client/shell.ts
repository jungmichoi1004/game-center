/**
 * BRAIN TOUCH 공통 셸 — 모든 게임이 같은 방식으로 쓰는 부품
 *  ① 글자가 있는 「나가기」 버튼 (플레이 화면 왼쪽 위, 같은 자리 · 같은 모양)
 *  ② 큰 글씨 나가기 창: 계속하기 / 처음부터 다시 / 지도로 / 원브레인센터 메인으로
 *  ③ 결과 화면 아래 나가기 줄
 *  ④ 휴대폰 「뒤로 가기」 처리 (바로 튕겨 나가지 않고 ②를 띄움)
 *  ⑤ 모든 버튼 누름 소리 (화면 전체에서 자동)
 */

export interface SoundLike {
  unlock(): void
  tap(): void
  start?(): void
  back?(): void
}

const EXIT_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/></svg>'
const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/></svg>'
const REDO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>'
const MAP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>'
const HOME_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/></svg>'
const BRAIN_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5.5a2.5 2.5 0 0 0-3-1z"/><path d="M15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/></svg>'

const CSS = `
.bt-exit{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:var(--btx-w,58px);height:var(--btx-h,52px);
  border-radius:16px;flex:none;padding:0;cursor:pointer;font:800 13px/1 system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;letter-spacing:-.02em;
  color:var(--btx-fg,#fff);background:var(--btx-bg,rgba(0,0,0,.32));border:var(--btx-bd,1px solid rgba(255,255,255,.28));box-shadow:var(--btx-sh,none);-webkit-tap-highlight-color:transparent}
.bt-exit svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.bt-exit:active{transform:translateY(1px);filter:brightness(.92)}
.bt-layer{position:fixed;inset:0;z-index:2147483000;background:rgba(6,14,32,.62);display:flex;align-items:center;justify-content:center;
  padding:calc(env(safe-area-inset-top,0px) + 16px) 16px calc(env(safe-area-inset-bottom,0px) + 16px);animation:btfade .16s ease-out}
.bt-dlg{width:100%;max-width:400px;max-height:100%;overflow:auto;background:#fff;color:#1B2547;border-radius:26px;padding:22px 18px 18px;text-align:center;
  box-shadow:0 18px 50px rgba(0,0,0,.35);font-family:system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;animation:btpop .2s ease-out}
.bt-dlg h2{margin:0;font-size:25px;font-weight:900;letter-spacing:-.03em}
.bt-dlg .bt-info{margin:8px 0 0;font-size:16.5px;font-weight:700;color:#4A5578;line-height:1.45}
.bt-dlg .bt-note{margin:6px 0 0;font-size:14.5px;color:#6A7596;line-height:1.4}
.bt-dlg .bt-warn{margin:12px 0 0;padding:10px 12px;border-radius:14px;background:#FFF4D6;color:#7A4B00;font-size:15px;font-weight:800;line-height:1.4}
.bt-dlg .bt-btns{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.bt-b{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:58px;border-radius:18px;border:0;cursor:pointer;text-decoration:none;
  font:800 19px/1.2 inherit;font-family:inherit;letter-spacing:-.02em;color:#1B2547;background:#EEF2F9;box-shadow:inset 0 -3px 0 rgba(27,37,71,.10);-webkit-tap-highlight-color:transparent}
.bt-b svg{width:24px;height:24px;flex:none;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}
.bt-b.main{min-height:66px;font-size:22px;color:#fff;background:#1FAE5B;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)}
.bt-b.portal{background:#fff;border:2px solid #CBD4E8}
.bt-b:active{transform:translateY(1px);filter:brightness(.95)}
.bt-exitrow{display:grid;grid-template-columns:1fr 1fr;gap:10px;flex:none;margin-top:10px}
.bt-exitrow.one{grid-template-columns:1fr}
.bt-exitrow .bt-r{display:flex;align-items:center;justify-content:center;gap:7px;min-height:48px;border-radius:15px;cursor:pointer;text-decoration:none;
  font:800 16px/1.15 system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;letter-spacing:-.02em;
  color:var(--btr-fg,#fff);background:var(--btr-bg,rgba(255,255,255,.14));border:var(--btr-bd,1px solid rgba(255,255,255,.3));-webkit-tap-highlight-color:transparent}
.bt-exitrow .bt-r svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}
@keyframes btfade{from{opacity:0}to{opacity:1}}
@keyframes btpop{from{transform:scale(.94);opacity:.4}to{transform:none;opacity:1}}
@media (max-width:360px){.bt-dlg{padding:18px 14px 14px}.bt-dlg h2{font-size:23px}.bt-b{min-height:54px;font-size:18px}.bt-b.main{min-height:60px;font-size:20px}}
@media (max-height:620px){.bt-dlg .bt-btns{gap:8px;margin-top:12px}.bt-b{min-height:50px}.bt-b.main{min-height:56px}}
`

let cssDone = false
function ensureCss() {
  if (cssDone) return
  cssDone = true
  const st = document.createElement('style')
  st.id = 'bt-shell-css'
  st.textContent = CSS
  document.head.appendChild(st)
}

/* ------------------------------------------------------------ ① 나가기 버튼 */
export function exitButton(id = 'btn-pause'): string {
  ensureCss()
  return `<button class="bt-exit" type="button" id="${id}" aria-label="나가기 · 잠시 멈춤" data-snd="back">${EXIT_SVG}<span>나가기</span></button>`
}

/* ------------------------------------------------------------ ② 나가기 창 */
export interface ExitOpts {
  title?: string
  /** 점수 · 진행 상황 한 줄 (html) */
  info?: string
  /** 작은 안내 (html) */
  note?: string
  /** 노란 경고 (예: 지금 나가면 기록되지 않아요) */
  warn?: string
  onResume: () => void
  restart?: { label?: string; run: () => void }
  /** 단계 지도 / 게임 처음 화면 — id="btn-quit" */
  map?: { label: string; run: () => void; icon?: 'map' | 'home' }
  /** 원브레인센터 메인으로 나가기 직전에 할 일 (저장 등) */
  beforePortal?: () => void
}

let dlg: { opts: ExitOpts; el: HTMLElement } | null = null
export const exitOpen = () => !!dlg

export function openExitDialog(o: ExitOpts) {
  ensureCss()
  closeExitDialog()
  const el = document.createElement('div')
  el.className = 'bt-layer'
  el.id = 'bt-exit-layer'
  el.innerHTML = `<div class="bt-dlg" id="pause-modal" role="dialog" aria-modal="true" aria-labelledby="bt-dlg-t">
    <h2 id="bt-dlg-t">${o.title || '그만하고 나갈까요?'}</h2>
    ${o.info ? `<p class="bt-info">${o.info}</p>` : ''}
    ${o.note ? `<p class="bt-note">${o.note}</p>` : ''}
    ${o.warn ? `<p class="bt-warn">${o.warn}</p>` : ''}
    <div class="bt-btns">
      <button class="bt-b main" type="button" id="btn-resume" data-snd="start">${PLAY_SVG}계속하기</button>
      ${o.restart ? `<button class="bt-b" type="button" id="btn-restart">${REDO_SVG}${o.restart.label || '처음부터 다시'}</button>` : ''}
      ${o.map ? `<button class="bt-b" type="button" id="btn-quit" data-snd="back">${o.map.icon === 'home' ? HOME_SVG : MAP_SVG}${o.map.label}</button>` : ''}
      <a class="bt-b portal" href="/" id="btn-portal-exit" data-snd="back">${BRAIN_SVG}원브레인센터 메인으로</a>
    </div>
  </div>`
  document.body.appendChild(el)
  dlg = { opts: o, el }
  const q = (s: string) => el.querySelector<HTMLElement>(s)
  q('#btn-resume')!.addEventListener('click', () => resumeExit())
  q('#btn-restart')?.addEventListener('click', () => {
    closeExitDialog()
    o.restart!.run()
  })
  q('#btn-quit')?.addEventListener('click', () => {
    closeExitDialog()
    o.map!.run()
  })
  q('#btn-portal-exit')!.addEventListener('click', () => {
    try { o.beforePortal?.() } catch { /* still leave */ }
  })
  el.addEventListener('click', (e) => { if (e.target === el) resumeExit() })
  requestAnimationFrame(() => q('#btn-resume')?.focus({ preventScroll: true }))
}
export function closeExitDialog() {
  dlg?.el.remove()
  dlg = null
}
export function resumeExit() {
  const d = dlg
  closeExitDialog()
  d?.opts.onResume()
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dlg) resumeExit() })

/* ------------------------------------------------------------ ③ 결과 화면 나가기 줄 */
export interface RowItem { id: string; label: string; icon?: 'map' | 'home' }
/** 결과 화면 맨 아래: [지도 / 게임 처음 화면] [원브레인센터 메인] */
export function exitRow(items: RowItem[] = []): string {
  ensureCss()
  const btns = items.map((it) => `<button class="bt-r" type="button" id="${it.id}" data-snd="back">${it.icon === 'home' ? HOME_SVG : MAP_SVG}${it.label}</button>`)
  btns.push(`<a class="bt-r" href="/" id="btn-portal-res" data-snd="back">${BRAIN_SVG}원브레인센터 메인</a>`)
  return `<div class="bt-exitrow ${btns.length === 1 ? 'one' : ''}" id="bt-exitrow">${btns.join('')}</div>`
}

/* ------------------------------------------------------------ ④ 휴대폰 뒤로 가기 */
let onBack: (() => boolean) | null = null
let guarded = false
let lastUrl = location.href
let leaving = false
const origReplace = history.replaceState.bind(history)
history.replaceState = function (data: any, unused: string, url?: string | URL | null) {
  origReplace(data, unused, url)
  lastUrl = location.href
}
function arm() {
  if (guarded || !onBack) return
  try {
    history.pushState({ btGuard: 1 }, '', lastUrl)
    guarded = true
  } catch { /* history unavailable */ }
}
window.addEventListener('pagehide', () => (leaving = true))
window.addEventListener('popstate', () => {
  if (!guarded) return
  guarded = false
  if (dlg) {
    resumeExit()
    arm()
    return
  }
  if (onBack && onBack()) {
    arm()
    return
  }
  // 게임 처음 화면에서 뒤로 → 원래 오던 곳(원브레인센터 메인 / 앱)으로 한 번에 나감
  if (!leaving) history.back()
})

/* ------------------------------------------------------------ ⑤ 버튼 소리 */
const CLICKABLE = 'button, a[href], [role="button"], label.sw, [data-tab], [data-stage], [data-shop]'
const START_SEL = '[data-snd="start"], #btn-go, #btn-play, #btn-start, #btn-continue, #btn-next, #btn-mplay, .play'
const BACK_SEL = '[data-snd="back"], [data-close], .x'

export interface ShellOpts {
  sfx: SoundLike
  /** 자기 소리가 따로 있는 게임판 요소 (예: '#p-grid *') */
  exclude?: string
  /** 뒤로 가기: true = 게임 안에서 처리함, false = 게임 밖으로 나감 */
  onBack: () => boolean
}

let lastSnd = 0
export function installShell(o: ShellOpts) {
  ensureCss()
  onBack = o.onBack
  const sound = (el: Element) => {
    const now = performance.now()
    if (now - lastSnd < 70) return
    lastSnd = now
    if (el.matches(START_SEL) && o.sfx.start) o.sfx.start()
    else if (el.matches(BACK_SEL) && o.sfx.back) o.sfx.back()
    else o.sfx.tap()
  }
  document.addEventListener(
    'click',
    (e) => {
      try { o.sfx.unlock() } catch { /* ignore */ }
      arm() // 사용자가 처음 누른 뒤에 뒤로 가기 보호 시작 (브라우저 정책)
      const t = e.target as Element | null
      if (!t || !(t instanceof Element)) return
      const el = t.closest(CLICKABLE)
      if (!el || (el as HTMLButtonElement).disabled || el.closest('[data-nosnd]')) return
      if (o.exclude && el.matches(o.exclude)) return
      if (el.matches('input')) return
      try { sound(el) } catch { /* audio unavailable */ }
    },
    true
  )
}

/** 테스트용 */
export const shellDebug = () => ({ guarded, exitOpen: !!dlg })
