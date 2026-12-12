import { INAPP_SCRIPT } from '../inapp'
/** BRAIN TOUCH : STROOP — HTML shell. All UI is rendered by /static/stroop.js (client/stroop/). */
declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

/** Shared SVG sprite (icons, stars, hearts, colour-button shapes). */
export const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs>
    <linearGradient id="gStar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1A8"/><stop offset=".5" stop-color="#FFD15C"/><stop offset="1" stop-color="#F59E0B"/></linearGradient>
    <linearGradient id="gArc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3EE58A"/><stop offset="1" stop-color="#9FF7FF"/></linearGradient>
  </defs>
  <symbol id="star" viewBox="0 0 24 24"><path d="M12 2.2l2.95 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.2l-5.95 3.2 1.2-6.6-4.9-4.6 6.7-.9z" fill="url(#gStar)" stroke="#B86E00" stroke-width="1.1" stroke-linejoin="round"/></symbol>
  <symbol id="star0" viewBox="0 0 24 24"><path d="M12 2.2l2.95 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.2l-5.95 3.2 1.2-6.6-4.9-4.6 6.7-.9z" fill="rgba(0,0,0,.35)" stroke="rgba(255,255,255,.25)" stroke-width="1.1" stroke-linejoin="round"/></symbol>
  <symbol id="heart" viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.5 4.5 7 4.5c2 0 3.3 1 5 3 1.7-2 3-3 5-3 3.5 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="#FF5A6E" stroke="#B3253A" stroke-width="1.3"/><path d="M7.3 7.2c-1.3.2-2.3 1.4-2 2.8" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.6" stroke-linecap="round"/></symbol>
  <symbol id="heart0" viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.5 4.5 7 4.5c2 0 3.3 1 5 3 1.7-2 3-3 5-3 3.5 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="rgba(0,0,0,.35)" stroke="rgba(255,255,255,.25)" stroke-width="1.3"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M14.5 5.5 8 12l6.5 6.5"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>
  <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></symbol>
  <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8a1 1 0 0 0 0-1.8L9.6 4.3C8.9 3.9 8 4.4 8 5.2z" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-replay" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/></symbol>
  <symbol id="i-flame" viewBox="0 0 24 24"><path d="M12 2c1 3.5 5 5.5 5 11a5 5 0 0 1-10 0c0-2.4 1.2-3.8 2.4-5 .2 1.6.9 2.6 1.8 3C11 8 11.5 5 12 2z" fill="#FFE36B" stroke="none"/><path d="M12 12.5c.6 1.6 2.2 2.4 2.2 4.4a2.2 2.2 0 0 1-4.4 0c0-1.3.7-2 1.3-2.6.1.7.4 1 .9 1.1-.2-1.1-.1-2 0-2.9z" fill="#fff" stroke="none"/></symbol>
  <symbol id="i-bolt" viewBox="0 0 24 24"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-home" viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/></symbol>
  <symbol id="i-map" viewBox="0 0 24 24"><path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4zM9 4v13M15 6.5v13"/></symbol>
  <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/></symbol>
  <symbol id="i-trophy" viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 13v4M8.5 20h7M10 17h4v3h-4z"/></symbol>
  <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></symbol>
  <symbol id="i-crown" viewBox="0 0 34 26"><path d="M3 8l7 6 7-11 7 11 7-6-3 16H6z" fill="currentColor" stroke="rgba(0,0,0,.25)" stroke-width="1.2" stroke-linejoin="round"/></symbol>
  <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></symbol>
  <symbol id="i-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></symbol>
  <symbol id="i-palette" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.6-1.2-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7.5" r="1.1" fill="currentColor"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></symbol>
  <symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4z"/></symbol>
  <symbol id="i-sound" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7"/></symbol>
  <symbol id="i-hand" viewBox="0 0 24 24"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-2.4 0-4-1.2-5.3-3.3L4 14.6a1.5 1.5 0 0 1 2.5-1.6L8 15"/></symbol>
  <symbol id="sh-circle" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="#fff"/></symbol>
  <symbol id="sh-square" viewBox="0 0 20 20"><rect x="3.5" y="3.5" width="13" height="13" rx="2" fill="#fff"/></symbol>
  <symbol id="sh-tri" viewBox="0 0 20 20"><path d="M10 3l7.5 13h-15z" fill="#fff"/></symbol>
  <symbol id="sh-dia" viewBox="0 0 20 20"><path d="M10 2l7.5 8-7.5 8-7.5-8z" fill="#fff"/></symbol>
  <symbol id="sh-star" viewBox="0 0 20 20"><path d="M10 2l2.4 5 5.4.6-4 3.8 1.1 5.4L10 14.2l-4.9 2.6 1.1-5.4-4-3.8 5.4-.6z" fill="#fff"/></symbol>
  <symbol id="sh-plus" viewBox="0 0 20 20"><path d="M7.5 3h5v4.5H17v5h-4.5V17h-5v-4.5H3v-5h4.5z" fill="#fff"/></symbol>
</svg>`

export function renderStroopPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#24175E">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="STROOP">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="BRAIN TOUCH : STROOP — 색과 글자의 대결. 15단계 두뇌 집중 게임">
<title>BRAIN TOUCH : STROOP</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/stroop.css?v=${BUILD_ID}">
</head>
<body>
${SPRITE}
<div id="st-app" class="st-app">
  <section id="scr-home" class="scr tabbed" aria-label="홈"></section>
  <section id="scr-world" class="scr tabbed" aria-label="월드"></section>
  <section id="scr-records" class="scr tabbed" aria-label="내 기록"></section>
  <section id="scr-ranking" class="scr tabbed" aria-label="랭킹"></section>
  <section id="scr-play" class="scr" aria-label="플레이"></section>
  <section id="scr-result" class="scr res" aria-label="결과"></section>
  <nav id="tabbar" class="tabbar glass" aria-label="메뉴">
    <button type="button" data-tab="home" class="on"><svg class="ico"><use href="#i-home"/></svg>홈</button>
    <button type="button" data-tab="world"><svg class="ico"><use href="#i-map"/></svg>월드</button>
    <button type="button" data-tab="records"><svg class="ico"><use href="#i-chart"/></svg>내 기록</button>
    <button type="button" data-tab="ranking"><svg class="ico"><use href="#i-trophy"/></svg>랭킹</button>
  </nav>
  <div id="overlay"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <label id="haptic-label" class="haptic-hack" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>
</div>
<noscript>이 게임을 플레이하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/stroop.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
