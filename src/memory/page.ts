/** BRAIN TOUCH : 기억의 마을 — HTML shell. UI is rendered by /static/memory.js (client/memory/). */
import { INAPP_SCRIPT } from '../inapp'
import { MEMORY_SPRITE } from './sprite'
declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

export function renderMemoryPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#7CC8FF">
<meta name="color-scheme" content="light">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="기억의 마을">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="BRAIN TOUCH : 기억의 마을 — 집, 현관, 휴대폰, 카페, 공원… 일상 속 기억을 훈련하는 10장 30단계 기억력 게임">
<title>BRAIN TOUCH : 기억의 마을</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/memory.css?v=${BUILD_ID}">
</head>
<body>
${MEMORY_SPRITE}
<div id="mv-app" class="mv-app">
  <section id="scr-home" class="scr tabbed" aria-label="홈"></section>
  <section id="scr-map" class="scr tabbed" aria-label="마을 지도"></section>
  <section id="scr-records" class="scr tabbed" aria-label="내 기록"></section>
  <section id="scr-ranking" class="scr tabbed" aria-label="랭킹"></section>
  <section id="scr-play" class="scr" aria-label="플레이"></section>
  <section id="scr-result" class="scr res" aria-label="결과"></section>
  <nav id="tabbar" class="tabbar glass" aria-label="메뉴">
    <button type="button" data-tab="home" class="on"><svg class="ico"><use href="#i-home"/></svg>홈</button>
    <button type="button" data-tab="map"><svg class="ico"><use href="#i-map"/></svg>마을 지도</button>
    <button type="button" data-tab="records"><svg class="ico"><use href="#i-chart"/></svg>내 기록</button>
    <button type="button" data-tab="ranking"><svg class="ico"><use href="#i-trophy"/></svg>랭킹</button>
  </nav>
  <div id="overlay"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <label id="haptic-label" class="haptic-hack" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label>
</div>
<noscript>이 게임을 플레이하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/memory.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
