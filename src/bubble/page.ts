/** BRAIN TOUCH : 버블바다 — HTML shell. UI is rendered by /static/bubble.js (client/bubble/). */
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

export function renderBubblePage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0E8CC8">
<meta name="color-scheme" content="light">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="버블바다">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="BRAIN TOUCH : 버블바다 — 같은 색 버블을 손가락으로 이어 터뜨리는 바닷속 두뇌 퍼즐. 10장 30단계, 마스코트 까꿍이와 문어 왕 보스">
<title>BRAIN TOUCH : 버블바다</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/bubble.css?v=${BUILD_ID}-bubble11">
</head>
<body>
<div id="bs-app" class="bs-app">
  <section id="scr-home" class="scr tabbed" aria-label="홈"></section>
  <section id="scr-map" class="scr tabbed nopad" aria-label="바다 지도"></section>
  <section id="scr-records" class="scr tabbed" aria-label="내 기록"></section>
  <section id="scr-ranking" class="scr tabbed" aria-label="랭킹"></section>
  <section id="scr-play" class="scr" aria-label="플레이"></section>
  <section id="scr-result" class="scr res" aria-label="결과"></section>
  <nav id="tabbar" class="tabbar" aria-label="메뉴">
    ${tab('home', '홈', true)}${tab('map', '바다 지도')}${tab('records', '내 기록')}${tab('ranking', '랭킹')}
  </nav>
  <div id="overlay"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <label id="haptic-label" class="haptic-hack" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>
</div>
<noscript>훈련을 시작하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/bubble.js?v=${BUILD_ID}-bubble11"></script>
</body>
</html>`
}
