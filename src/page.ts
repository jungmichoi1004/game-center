import { INAPP_SCRIPT } from './inapp'
/** Single-page HTML shell. All UI logic lives in /static/game.js (client/). */
const I = {
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z"/>',
  gear: '<path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2"/>',
  chart: '<path d="M4 20h16M7 16v-4M11.5 16V8M16 16v-6.5"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18v-2.5H3zM12 6.5V20M12 6.5C10 3 7 3.5 7.5 5.5c.3 1 2 1 4.5 1zM12 6.5c2-3.5 5-3 4.5-1-.3 1-2 1-4.5 1z"/>',
  soundOn: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  soundOff: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  crown: '<path d="M4 17.5 3 8l5 4 4-6 4 6 5-4-1 9.5z"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-3"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.05-4.95M19 4.5V8h-3.5"/>',
}
const svg = (k: keyof typeof I, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`

export const LOGO_SVG = `<svg class="logo-mark" viewBox="0 0 120 120" aria-hidden="true">
  <defs>
    <linearGradient id="lg-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6EA8FF"/><stop offset="1" stop-color="#3566D6"/></linearGradient>
    <linearGradient id="lg-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6FE3F0"/><stop offset="1" stop-color="#1A9BB3"/></linearGradient>
    <linearGradient id="lg-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B49BFF"/><stop offset="1" stop-color="#6D45D9"/></linearGradient>
    <linearGradient id="lg-d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset="1" stop-color="#D9A21E"/></linearGradient>
  </defs>
  <path d="M33 37 L60 60 L87 37 M33 83 L60 60 L87 83" stroke="#A8B5C8" stroke-opacity=".35" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <rect x="14" y="18" width="38" height="38" rx="10" fill="url(#lg-a)"/>
  <rect x="14" y="64" width="38" height="38" rx="10" fill="url(#lg-c)"/>
  <rect x="68" y="64" width="38" height="38" rx="10" fill="url(#lg-b)"/>
  <circle cx="87" cy="37" r="15" fill="url(#lg-d)"/>
  <circle cx="87" cy="37" r="22" fill="none" stroke="#E9B949" stroke-opacity=".45" stroke-width="2.4"/>
  <path d="M19 24h20" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>
  <path d="M19 70h20M73 70h20" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>
  <circle cx="60" cy="60" r="4.2" fill="#F1F5F9"/>
</svg>`

declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

export function renderPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0D1528">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="BLOCK FLOW">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="BRAIN TOUCH : BLOCK FLOW — Touch. Match. Flow. 누구나 바로 즐기는 8×8 블록 퍼즐">
<title>BRAIN TOUCH : BLOCK FLOW</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/app.css?v=${BUILD_ID}">
</head>
<body>
<div id="app" class="booting">

  <!-- ============ HOME ============ -->
  <section id="screen-home" class="screen is-active" aria-label="메인 화면">
    <header id="home-top" class="home-top">
      <a id="btn-portal" class="portal-back" href="/" aria-label="원브레인센터 메인으로">${svg('back')}</a>
      <button id="btn-profile" class="profile-chip" type="button" aria-label="프로필">
        <span id="profile-avatar" class="avatar"></span>
        <span class="profile-meta">
          <span id="profile-name" class="profile-name">플레이어</span>
          <span class="profile-level"><b id="profile-level">Lv.1</b> <span id="profile-tier">BEGINNER</span></span>
          <span class="xp-bar" aria-hidden="true"><i id="profile-xp"></i></span>
        </span>
      </button>
      <button id="btn-credits" class="credit-chip" type="button" aria-label="보유 크레딧">
        <span class="coin" aria-hidden="true"></span><b id="credit-value">0</b>
        <small class="test-badge">TEST</small>
      </button>
    </header>

    <main id="home-center" class="home-center">
      <div class="brand">
        ${LOGO_SVG}
        <p class="brand-series">BRAIN TOUCH</p>
        <h1 class="brand-title">BLOCK FLOW</h1>
        <p class="brand-slogan">Touch. Match. Flow.</p>
      </div>

      <div id="mode-tabs" class="mode-tabs" role="tablist" aria-label="게임 모드">
        <button class="mode-tab is-active" data-mode="flow" role="tab">FLOW</button>
        <button class="mode-tab" data-mode="daily" role="tab">데일리 챌린지</button>
        <button class="mode-tab" data-mode="practice" role="tab">연습</button>
      </div>
      <p id="mode-desc" class="mode-desc"></p>

      <div id="start-group" class="start-group">
        <button id="btn-start" class="btn-primary" type="button">${svg('play')}<span>게임 시작</span></button>
      </div>
      <div id="continue-group" class="start-group" hidden>
        <button id="btn-continue" class="btn-primary" type="button">${svg('play')}<span>이어서 하기</span><small id="continue-info"></small></button>
        <button id="btn-new" class="btn-secondary" type="button">새 게임 시작</button>
      </div>
      <p id="home-best" class="home-best"></p>
    </main>

    <nav id="home-nav" class="home-nav" aria-label="메뉴">
      <button data-sheet="ranking" type="button">${svg('trophy')}<span>랭킹</span></button>
      <button data-sheet="missions" type="button">${svg('target')}<span>데일리 미션</span><i class="dot" id="mission-dot" hidden></i></button>
      <button data-sheet="records" type="button">${svg('chart')}<span>내 기록</span></button>
      <button data-sheet="rewards" type="button">${svg('gift')}<span>보상</span></button>
      <button data-sheet="settings" type="button">${svg('gear')}<span>설정</span></button>
    </nav>
  </section>

  <!-- ============ GAME ============ -->
  <section id="screen-game" class="screen" aria-label="게임 화면">
    <header id="hud" class="hud">
      <button id="btn-home" class="bt-exit" type="button" aria-label="나가기 · 잠시 멈춤" data-snd="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/></svg><span>나가기</span></button>
      <div class="hud-best" aria-label="최고 점수">${svg('crown', 'crown')}<span id="hud-best">0</span></div>
      <button id="btn-undo" class="hud-btn hud-undo" type="button" aria-label="마지막 블록 되돌리기 (1회)" hidden disabled>${svg('undo')}<i id="undo-count" class="undo-count">1</i></button>
      <div class="hud-score"><span id="hud-mode" class="hud-mode">FLOW</span><b id="hud-score">0</b></div>
      <div id="hud-combo" class="hud-combo" aria-live="polite"><b id="hud-combo-n">x2</b><span class="combo-pips"><i></i><i></i><i></i></span></div>
      <button id="btn-sound" class="hud-btn" type="button" aria-label="소리">${svg('soundOn', 'on')}${svg('soundOff', 'off')}</button>
    </header>
    <div id="stage" class="stage"><canvas id="game-canvas" aria-label="블록 게임판"></canvas></div>
  </section>

  <!-- ============ OVERLAYS ============ -->
  <div id="sheet-backdrop" class="backdrop" hidden></div>
  <section id="sheet" class="sheet" aria-modal="true" role="dialog" hidden>
    <header class="sheet-head">
      <h2 id="sheet-title"></h2>
      <button id="sheet-close" class="hud-btn" type="button" aria-label="닫기">${svg('close')}</button>
    </header>
    <div id="sheet-body" class="sheet-body"></div>
  </section>

  <section id="result" class="result" aria-modal="true" role="dialog" hidden></section>
  <section id="modal" class="modal" role="alertdialog" hidden>
    <div class="modal-card">
      <p id="modal-text"></p>
      <div class="modal-actions">
        <button id="modal-cancel" class="btn-secondary" type="button">취소</button>
        <button id="modal-ok" class="btn-primary small" type="button">확인</button>
      </div>
    </div>
  </section>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <label id="haptic-label" class="haptic-hack" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>
</div>
<noscript>이 게임을 플레이하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/game.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
