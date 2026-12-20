/**
 * BRAIN TOUCH 공통 셸 — 모든 훈련이 같은 방식으로 쓰는 부품
 *  ① 글자가 있는 「나가기」 버튼 (플레이 화면 왼쪽 위, 같은 자리 · 같은 모양)
 *  ② 큰 글씨 나가기 창: 계속하기 / 처음부터 다시 / 지도로 / 트레이닝센터 메인으로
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
const PAUSE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>'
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
.bt-b.bt-main{min-height:66px;font-size:22px;color:#fff;background:#1FAE5B;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)}
.bt-b.bt-portal{background:#fff;border:2px solid #CBD4E8}
.bt-b:active{transform:translateY(1px);filter:brightness(.95)}
.bt-exitrow{display:grid;grid-template-columns:1fr 1fr;gap:10px;flex:none;margin-top:10px}
.bt-exitrow.one{grid-template-columns:1fr}
.bt-exitrow .bt-r{display:flex;align-items:center;justify-content:center;gap:7px;min-height:48px;border-radius:15px;cursor:pointer;text-decoration:none;
  font:800 16px/1.15 system-ui,-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;letter-spacing:-.02em;
  color:var(--btr-fg,#fff);background:var(--btr-bg,rgba(255,255,255,.14));border:var(--btr-bd,1px solid rgba(255,255,255,.3));-webkit-tap-highlight-color:transparent}
.bt-exitrow .bt-r svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}
.bt-ribbon{display:none}
/* ── 버블바다: 만화 바다 패널 (굵은 남색 테두리 + 하늘색 판 + 광택 버튼) */
.bt-layer[data-theme=bubble]{background:rgba(2,15,34,.6)}
[data-theme=bubble] .bt-dlg{font-family:inherit;color:#0B2E4F;border-radius:26px;border:4px solid #0B2E4F;background:linear-gradient(180deg,#E9FBFF 0%,#C6F0FF 100%);
  box-shadow:0 6px 0 #0B2E4F,inset 0 0 0 4px rgba(255,255,255,.7);padding:20px 16px 20px;animation:btpopB .28s ease both}
[data-theme=bubble] .bt-dlg h2{font-size:26px}
[data-theme=bubble] .bt-info{color:#1C4E78;font-weight:900}
[data-theme=bubble] .bt-note{color:#1C4E78;font-weight:700}
[data-theme=bubble] .bt-warn{border:3px solid #0B2E4F;background:#FFF8DC;color:#0B2E4F}
[data-theme=bubble] .bt-btns{gap:12px}
[data-theme=bubble] .bt-b{position:relative;border-radius:22px;border:3px solid #0B2E4F;font-weight:900;color:#0B2E4F;
  --c1:#9FE6FF;--c2:#3FB4F2;--cs:#1677B8;background:linear-gradient(180deg,var(--c1) 0 48%,var(--c2) 52%);box-shadow:inset 0 -6px 0 var(--cs),0 5px 0 #0B2E4F}
[data-theme=bubble] .bt-b:before{content:'';position:absolute;left:10px;top:6px;width:26%;height:8px;border-radius:9px;background:rgba(255,255,255,.75);pointer-events:none}
[data-theme=bubble] .bt-b:active{transform:translateY(4px);box-shadow:inset 0 -4px 0 var(--cs),0 1px 0 #0B2E4F;filter:none}
[data-theme=bubble] .bt-b.bt-main{--c1:#8BF5A0;--c2:#2FD37A;--cs:#139A55;color:#0B2E4F;font-size:23px}
[data-theme=bubble] .bt-b.bt-sub{--c1:#FFE27A;--c2:#FFB71E;--cs:#C77700}
[data-theme=bubble] .bt-b.bt-portal{--c1:#fff;--c2:#E6F4FB;--cs:#B7D9EA}
[data-theme=bubble] .bt-b svg{stroke-width:2.8}
@keyframes btpopB{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.05)}100%{transform:scale(1);opacity:1}}
/* ── STROOP: 보라 밤하늘 카드 + 금색 리본 + 입체 버튼 */
.bt-layer[data-theme=stroop]{background:rgba(8,5,26,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
[data-theme=stroop] .bt-dlg{position:relative;font-family:inherit;color:#fff;border-radius:32px;padding:68px 20px 22px;background:linear-gradient(180deg,#3A2890,#21175A);
  border:1px solid rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 24px 60px rgba(0,0,0,.55);animation:btpopS .3s cubic-bezier(.2,1.4,.4,1) both;overflow:visible}
[data-theme=stroop] .bt-ribbon,[data-theme=memory] .bt-ribbon{display:flex;align-items:center;gap:6px;position:absolute;top:14px;left:50%;transform:translateX(-50%);height:40px;padding:0 24px;
  font-size:18px;font-weight:900;color:#4A2C00;text-shadow:0 1px 0 rgba(255,255,255,.5);white-space:nowrap;background:linear-gradient(180deg,#FFE48A,#FFB52E);border-radius:10px;box-shadow:inset 0 2px 0 rgba(255,255,255,.6),0 5px 0 #B37A00}
.bt-ribbon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round}
[data-theme=stroop] .bt-dlg h2{font-size:26px}
[data-theme=stroop] .bt-info{color:#fff}
[data-theme=stroop] .bt-note{color:#D4CEF0}
[data-theme=stroop] .bt-warn{background:rgba(255,209,92,.16);color:#FFD15C;border:1px solid rgba(255,209,92,.4)}
[data-theme=stroop] .bt-btns{gap:13px;margin-top:18px}
[data-theme=stroop] .bt-b,[data-theme=memory] .bt-b{position:relative;border-radius:20px;font-weight:900;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.2);background:linear-gradient(180deg,var(--c),var(--c2));
  box-shadow:inset 0 2px 0 rgba(255,255,255,.55),inset 0 -4px 0 rgba(0,0,0,.14),0 5px 0 var(--cd),0 12px 20px rgba(0,0,0,.3)}
[data-theme=stroop] .bt-b:before,[data-theme=memory] .bt-b:before{content:'';position:absolute;left:8%;right:8%;top:5px;height:38%;border-radius:999px;background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,255,255,0));pointer-events:none}
[data-theme=stroop] .bt-b:active,[data-theme=memory] .bt-b:active{transform:translateY(4px);box-shadow:inset 0 2px 0 rgba(255,255,255,.55),inset 0 -4px 0 rgba(0,0,0,.14),0 1px 0 var(--cd);filter:none}
[data-theme=stroop] .bt-b{--c:#C49BFF;--c2:#8A55EE;--cd:#5A2DB0}
[data-theme=stroop] .bt-b.bt-main{--c:#3EE58A;--c2:#1FBF62;--cd:#14954F}
[data-theme=stroop] .bt-b.bt-portal{--c:rgba(255,255,255,.16);--c2:rgba(255,255,255,.08);--cd:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.3)}
@keyframes btpopS{from{transform:scale(.88);opacity:0}}
/* ── 기억의 마을: 낮 하늘 흰 카드 + 금색 리본 + 민트·주황·하늘 버튼 */
.bt-layer[data-theme=memory]{background:rgba(40,80,130,.38);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
[data-theme=memory] .bt-dlg{position:relative;font-family:inherit;color:#1D2748;border-radius:32px;padding:68px 20px 22px;background:#fff;box-shadow:0 24px 60px rgba(30,60,110,.35);
  animation:btpopS .25s cubic-bezier(.2,1.4,.4,1) both;overflow:visible}
[data-theme=memory] .bt-ribbon{box-shadow:inset 0 2px 0 rgba(255,255,255,.6),0 4px 0 #B37A00}
[data-theme=memory] .bt-dlg h2{font-size:25px}
[data-theme=memory] .bt-info{color:#D86A00}
[data-theme=memory] .bt-note{color:#46557E}
[data-theme=memory] .bt-warn{background:#FFF1E0;color:#B24A12;border:1.5px solid #FFC58F}
[data-theme=memory] .bt-btns{gap:13px;margin-top:18px}
[data-theme=memory] .bt-b{--c:#FFD27F;--c2:#FFAF3C;--cd:#B9730C;color:#4A2C00;text-shadow:0 1px 0 rgba(255,255,255,.45);box-shadow:inset 0 2px 0 rgba(255,255,255,.6),inset 0 -4px 0 rgba(0,0,0,.1),0 5px 0 var(--cd),0 10px 18px rgba(40,90,140,.2)}
[data-theme=memory] .bt-b.bt-main{--c:#6FF2C8;--c2:#2BCB98;--cd:#12865F;color:#053B2A;text-shadow:0 1px 0 rgba(255,255,255,.4)}
[data-theme=memory] .bt-b.bt-map{--c:#8DC8FF;--c2:#4A92F0;--cd:#2558B5;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.2)}
[data-theme=memory] .bt-b.bt-portal{--c:#F6F9FD;--c2:#E6EEF8;--cd:#B9C8DE;color:#1D2748;text-shadow:none}
/* ── BLOCK FLOW: 짙은 남색 유리판 + 파란 기본 버튼 (훈련 안 확인창과 같은 결) */
.bt-layer[data-theme=bf]{background:rgba(5,9,19,.66)}
[data-theme=bf] .bt-dlg{font-family:inherit;color:#f1f5f9;border-radius:22px;background:#1a2741;border:1px solid rgba(168,181,200,.16);box-shadow:0 20px 50px rgba(0,0,0,.5)}
[data-theme=bf] .bt-dlg h2{font-weight:800;letter-spacing:-.01em}
[data-theme=bf] .bt-info{color:#a8b5c8}
[data-theme=bf] .bt-note{color:#74839a}
[data-theme=bf] .bt-warn{background:rgba(240,190,74,.12);color:#f0be4a;border:1px solid rgba(240,190,74,.3)}
[data-theme=bf] .bt-b{border-radius:16px;font-weight:700;color:#f1f5f9;background:rgba(37,54,85,.8);border:1px solid rgba(168,181,200,.12);box-shadow:none}
[data-theme=bf] .bt-b.bt-main{border-radius:20px;border:0;font-weight:800;color:#fff;background:linear-gradient(180deg,#5b9bff 0%,#3a74e6 100%);
  box-shadow:0 10px 26px rgba(58,116,230,.35),inset 0 1px 0 rgba(255,255,255,.25),inset 0 -3px 0 rgba(0,0,0,.15)}
[data-theme=bf] .bt-b.bt-portal{background:transparent;border:1px solid rgba(168,181,200,.3);color:#a8b5c8}
[data-theme=bf] .bt-b:active{transform:scale(.97);filter:brightness(.95)}
/* ── 숨은그림: 크림색 그림책 종이 + 갈색 선 + 납작한 단색 버튼 */
.bt-layer[data-theme=hidden]{background:rgba(60,40,25,.5)}
[data-theme=hidden] .bt-dlg{position:relative;font-family:inherit;color:#4A3426;border-radius:26px;border:3px solid #4A3426;background:#FFFDF6;padding:64px 18px 20px;
  box-shadow:0 6px 0 #4A3426;overflow:visible;animation:btpop .22s ease both}
[data-theme=hidden] .bt-ribbon{display:flex;align-items:center;gap:6px;position:absolute;top:14px;left:50%;transform:translateX(-50%);height:38px;padding:0 20px;white-space:nowrap;
  font-size:17px;font-weight:900;color:#fff;background:#FF8A3D;border:2.5px solid #4A3426;border-radius:12px;box-shadow:0 3px 0 #4A3426}
[data-theme=hidden] .bt-dlg h2{font-size:25px}
[data-theme=hidden] .bt-info{color:#D8661E;font-weight:900}
[data-theme=hidden] .bt-note{color:#7A5B45;font-weight:700}
[data-theme=hidden] .bt-warn{background:#FFF1C9;color:#4A3426;border:2px dashed #E0A93A}
[data-theme=hidden] .bt-btns{gap:12px}
[data-theme=hidden] .bt-b{border-radius:18px;border:2.5px solid #4A3426;background:#FFF4E0;color:#4A3426;font-weight:900;box-shadow:0 4px 0 #4A3426}
[data-theme=hidden] .bt-b:active{transform:translateY(3px);box-shadow:0 1px 0 #4A3426;filter:none}
[data-theme=hidden] .bt-b.bt-main{background:#4FB866;color:#fff}
[data-theme=hidden] .bt-b.bt-sub{background:#FFC53D}
[data-theme=hidden] .bt-b.bt-map{background:#5DB7E6;color:#fff}
[data-theme=hidden] .bt-b.bt-portal{background:#FFFDF6}
@keyframes btfade{from{opacity:0}to{opacity:1}}
@keyframes btpop{from{transform:scale(.94);opacity:.4}to{transform:none;opacity:1}}
@media (max-width:360px){.bt-dlg{padding:18px 14px 14px}.bt-dlg h2{font-size:23px}.bt-b{min-height:54px;font-size:18px}.bt-b.bt-main{min-height:60px;font-size:20px}}
@media (max-height:620px){.bt-dlg .bt-btns{gap:8px;margin-top:12px}.bt-b{min-height:50px}.bt-b.bt-main{min-height:56px}}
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
  /** 단계 지도 / 훈련 처음 화면 — id="btn-quit" */
  map?: { label: string; run: () => void; icon?: 'map' | 'home' }
  /** 트레이닝센터 메인으로 나가기 직전에 할 일 (저장 등) */
  beforePortal?: () => void
}

let theme = ''
let dlg: { opts: ExitOpts; el: HTMLElement } | null = null
export const exitOpen = () => !!dlg

export function openExitDialog(o: ExitOpts) {
  ensureCss()
  closeExitDialog()
  const el = document.createElement('div')
  el.className = 'bt-layer'
  el.id = 'bt-exit-layer'
  if (theme) el.dataset.theme = theme
  el.innerHTML = `<div class="bt-dlg" id="pause-modal" role="dialog" aria-modal="true" aria-labelledby="bt-dlg-t">
    <div class="bt-ribbon" aria-hidden="true">${PAUSE_SVG}잠깐 멈춤</div>
    <h2 id="bt-dlg-t">${o.title || '그만하고 나갈까요?'}</h2>
    ${o.info ? `<p class="bt-info">${o.info}</p>` : ''}
    ${o.note ? `<p class="bt-note">${o.note}</p>` : ''}
    ${o.warn ? `<p class="bt-warn">${o.warn}</p>` : ''}
    <div class="bt-btns">
      <button class="bt-b bt-main" type="button" id="btn-resume" data-snd="start">${PLAY_SVG}계속하기</button>
      ${o.restart ? `<button class="bt-b bt-sub" type="button" id="btn-restart">${REDO_SVG}${o.restart.label || '처음부터 다시'}</button>` : ''}
      ${o.map ? `<button class="bt-b bt-map" type="button" id="btn-quit" data-snd="back">${o.map.icon === 'home' ? HOME_SVG : MAP_SVG}${o.map.label}</button>` : ''}
      <a class="bt-b bt-portal" href="/" id="btn-portal-exit" data-snd="back">${BRAIN_SVG}트레이닝센터 메인으로</a>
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
/** 결과 화면 맨 아래: [지도 / 훈련 처음 화면] [트레이닝센터 메인] */
export function exitRow(items: RowItem[] = []): string {
  ensureCss()
  const btns = items.map((it) => `<button class="bt-r" type="button" id="${it.id}" data-snd="back">${it.icon === 'home' ? HOME_SVG : MAP_SVG}${it.label}</button>`)
  btns.push(`<a class="bt-r" href="/" id="btn-portal-res" data-snd="back">${BRAIN_SVG}트레이닝센터 메인</a>`)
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
  // 훈련 처음 화면에서 뒤로 → 원래 오던 곳(트레이닝센터 메인 / 앱)으로 한 번에 나감
  if (!leaving) history.back()
})

/* ------------------------------------------------------------ ⑤ 버튼 소리 */
const CLICKABLE = 'button, a[href], [role="button"], label.sw, [data-tab], [data-stage], [data-shop]'
const START_SEL = '[data-snd="start"], #btn-go, #btn-play, #btn-start, #btn-continue, #btn-next, #btn-mplay, .play'
const BACK_SEL = '[data-snd="back"], [data-close], .x'

export interface ShellOpts {
  sfx: SoundLike
  /** 자기 소리가 따로 있는 보드 요소 (예: '#p-grid *') */
  exclude?: string
  /** 뒤로 가기: true = 훈련 안에서 처리함, false = 훈련 밖으로 나감 */
  onBack: () => boolean
  /** 훈련별 디자인: 'bubble' | 'stroop' | 'memory' | 'bf' | 'hidden' — 나가기 창을 훈련 화풍에 맞춤 */
  theme?: string
}

let lastSnd = 0
export function installShell(o: ShellOpts) {
  ensureCss()
  theme = o.theme || ''
  onBack = o.onBack
  window.addEventListener('message', e => {
    if (window === parent || e.source !== parent || e.origin !== 'https://world.ilovebrain.kr' || e.data?.type !== 'obw:app-home') return
    // 받았다고 바로 알린다(종료 확인 창을 띄우는 동안 허브가 다시 열지 않도록).
    window.parent.postMessage({ type: 'obw:app-home-ack' }, 'https://world.ilovebrain.kr')
    // 이미 열린 훈련 종료 창과 저장 처리를 유지한다.
    confirmWorldHome(() => {
      if (!dlg && onBack) onBack()
      try { dlg?.opts.beforePortal?.() } catch { /* still leave */ }
      window.parent.postMessage({ type: 'obw:training-portal' }, 'https://world.ilovebrain.kr')
    })
  })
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

function confirmWorldHome(leave: () => void) {
  if (document.getElementById('obw-exit')) return
  const d = document.createElement('dialog')
  d.id = 'obw-exit'
  d.style.cssText = 'border:0;border-radius:20px;padding:24px;color:#102645;background:white'
  d.innerHTML = '<form method="dialog"><p>훈련을 종료하고 홈으로 갈까요?</p><button>취소</button> <button value="leave">홈으로</button></form>'
  d.querySelectorAll('button').forEach(b => { b.style.cssText = 'padding:14px;font:inherit' })
  d.onclose = () => { d.remove(); if (d.returnValue === 'leave') leave() }
  document.body.appendChild(d)
  d.showModal()
}
