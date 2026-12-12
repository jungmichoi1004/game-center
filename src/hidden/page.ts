/** BRAIN TOUCH : 숨은그림 — HTML shell. UI is rendered by /static/hidden.js (client/hidden/). */
import { INAPP_SCRIPT } from '../inapp'
declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

const TAB_ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  records: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  ranking: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
}
const tab = (id: keyof typeof TAB_ICONS, label: string, on = false) =>
  `<button type="button" data-tab="${id}" class="${on ? 'on' : ''}"><svg class="ico" viewBox="0 0 24 24">${TAB_ICONS[id]}</svg>${label}</button>`

export function renderHiddenPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#FFF4E0">
<meta name="color-scheme" content="light">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="숨은그림">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="BRAIN TOUCH : 숨은그림 — 우리 집부터 국내 여행까지, 정겨운 그림 50장면에서 틀린 곳과 숨은 물건을 찾는 관찰력 게임. 100단계, 까꿍이 찾기">
<title>BRAIN TOUCH : 숨은그림</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/hidden.css?v=${BUILD_ID}">
</head>
<body>
<div id="hp-app" class="hp-app">
  <section id="scr-home" class="scr tabbed" aria-label="홈"></section>
  <section id="scr-map" class="scr tabbed" aria-label="그림 지도"></section>
  <section id="scr-records" class="scr tabbed" aria-label="내 기록"></section>
  <section id="scr-ranking" class="scr tabbed" aria-label="랭킹"></section>
  <section id="scr-play" class="scr play" aria-label="플레이"></section>
  <section id="scr-result" class="scr" aria-label="결과"></section>
  <nav id="tabbar" class="tabbar" aria-label="메뉴">
    ${tab('home', '홈', true)}${tab('map', '그림 지도')}${tab('records', '내 기록')}${tab('ranking', '랭킹')}
  </nav>
  <div id="overlay"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <label id="haptic-label" class="haptic-hack" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>
</div>
<noscript>이 게임을 플레이하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/hidden.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
