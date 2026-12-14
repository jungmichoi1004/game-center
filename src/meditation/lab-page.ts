/** 포켓명상 카메라 실험 — HTML shell. 화면은 /static/meditation-lab.js (client/meditation/lab/) 가 그린다. */
import { INAPP_SCRIPT } from '../inapp'
declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

export function renderMeditationLabPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0B1A2E">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex">
<title>포켓명상 카메라 실험</title>
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="stylesheet" href="/static/meditation-lab.css?v=${BUILD_ID}">
</head>
<body>
<div id="lab" class="lab"></div>
<noscript>카메라 실험을 보려면 JavaScript를 켜 주세요.</noscript>
<script type="module" src="/static/meditation-lab.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
