/** 포켓명상(함께 숨쉬기) — HTML shell. 화면은 /static/meditation.js (client/meditation/) 가 그린다. */
import { INAPP_SCRIPT } from '../inapp'
declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

export function renderMeditationPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0B1A2E">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="포켓명상">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="포켓명상 — 함께 숨쉬기. 화면 가운데 동그라미를 보며 숨을 따라 하면, 같은 시간에 들어온 사람들이 같은 숨으로 함께 쉬어요.">
<title>포켓명상 · 함께 숨쉬기</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/meditation.css?v=${BUILD_ID}">
</head>
<body>
<div id="pm-app" class="pm-app">
  <section id="scr-pick" class="scr on" aria-label="호흡 고르기"></section>
  <section id="scr-breath" class="scr" aria-label="함께 숨쉬기"></section>
  <section id="scr-end" class="scr" aria-label="마침"></section>
  <div id="overlay"></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
</div>
<noscript>포켓명상을 이용하려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/meditation.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
