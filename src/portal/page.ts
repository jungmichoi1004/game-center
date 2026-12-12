/**
 * OneBrain Center mobile main page (design C · Game Gallery).
 * Server-rendered from the game registry so new games appear automatically;
 * /static/portal.js adds tabs, filtering, detail sheets, rankings and profile.
 */
import { INAPP_SCRIPT } from '../inapp'
import { ABILITIES, GAMES, abilityLabel, searchText, type GameInfo } from './games'
import { gameArt, logoArt } from './art'

declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

const ICON = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>',
  brain: '<path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-1.5 5.3A3 3 0 0 0 7 17.5a2.5 2.5 0 0 0 5 .5V6a1.5 1.5 0 0 0-3-1.5zM15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 1.5 5.3 3 3 0 0 1-2.5 4.7 2.5 2.5 0 0 1-5 .5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
}
const ic = (k: keyof typeof ICON, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`

function slide(g: GameInfo): string {
  const live = g.status === 'live'
  return `<article class="slide ${g.status}" data-game="${g.id}" style="--s1:${g.bg[0]};--s2:${g.bg[1]}" tabindex="0" role="button" aria-label="${g.name} 자세히 보기">
    <span class="s-tag">${live ? 'NOW PLAYING' : 'COMING SOON'}</span>
    <div class="s-art">${gameArt(g.id, 'sl')}</div>
    <h3>${g.name}</h3>
    <p>${g.tagline} · ${abilityLabel(g.abilities)}</p>
    ${live
      ? `<a class="s-btn" href="${g.path}" aria-label="${g.name} 플레이" data-play="${g.id}">${ic('play')}</a>`
      : `<span class="s-btn" aria-hidden="true">${ic('bell')}</span>`}
  </article>`
}

function tile(g: GameInfo, uid: string): string {
  return `<article class="tile ${g.status}" data-game="${g.id}" data-ab="${g.abilities.join(' ')}" data-search="${searchText(g)}" tabindex="0" role="button" aria-label="${g.name} 자세히 보기">
    <div class="t-art">${gameArt(g.id, uid)}</div>
    <h3>${g.name}</h3>
    <p>${g.ko} · ${g.time}</p>
    <span class="t-badge">${g.status === 'live' ? '플레이 가능' : '준비 중'}</span>
    <span class="t-resume" data-resume="${g.id}" hidden></span>
  </article>`
}

function row(g: GameInfo): string {
  const live = g.status === 'live'
  return `<article class="row ${g.status}" data-game="${g.id}" data-ab="${g.abilities.join(' ')}" data-search="${searchText(g)}" tabindex="0" role="button">
    <div class="r-art">${gameArt(g.id, 'rw')}</div>
    <div class="r-body">
      <h3>${g.name}<small>${g.ko}</small></h3>
      <p>${g.desc}</p>
      <span class="r-meta">${abilityLabel(g.abilities)} · ${g.time}</span>
    </div>
    ${live ? `<a class="r-btn live" href="${g.path}" data-play="${g.id}">플레이</a>` : '<span class="r-btn">준비 중</span>'}
  </article>`
}

export function renderPortal(): string {
  const live = GAMES.filter((g) => g.status === 'live').length
  const featured = GAMES.filter((g) => g.featured)
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#101830">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="원브레인센터">
<meta name="description" content="원브레인센터 브레인터치 게임 — 터치 한 번으로 시작하는 두뇌 게임 시리즈">
<title>원브레인센터 · BRAIN TOUCH</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="stylesheet" href="/static/portal.css?v=${BUILD_ID}">
</head>
<body>
<div id="portal" class="portal">

  <header id="portal-top" class="top">
    <a class="brand" href="/" aria-label="원브레인센터 홈"><span class="brand-mark">${logoArt('top')}</span><span class="brand-name">원브레인센터</span></a>
    <span class="top-r"><button id="btn-app-close" class="app-close" type="button" hidden aria-label="뉴로메트릭 앱으로 돌아가기">앱으로</button><button id="btn-search" class="icon-btn" type="button" aria-label="게임 검색">${ic('search')}</button></span>
  </header>

  <!-- ================= HOME ================= -->
  <main id="tab-home" class="tab-panel is-active" aria-label="홈">
    <section id="intro" class="intro">
      <p class="kicker">BRAIN TOUCH SERIES</p>
      <h1>터치 한 번으로<br>시작하는 두뇌 게임</h1>
      <p>원브레인센터가 만든 브레인터치 게임 시리즈.<br>짧고 쉽게, 매일 즐겨 보세요.</p>
    </section>

    <section id="continue-card" class="continue" hidden aria-label="이어서 하기"></section>

    <section id="featured" aria-label="추천 게임">
      <div id="carousel" class="carousel">${featured.map(slide).join('')}</div>
      <div id="carousel-dots" class="dots">${featured.map((_, i) => `<button type="button" aria-label="${i + 1}번째 게임" class="${i === 0 ? 'on' : ''}" data-dot="${i}"></button>`).join('')}</div>
    </section>

    <section id="abilities" class="sec">
      <div class="sec-head"><h2>능력별로 찾기</h2><span>게임 분류</span></div>
      <div class="abilities">${ABILITIES.map((a) => `<button class="ab" type="button" data-ability="${a.id}"><i style="background:${a.color}">${ic('grid').replace(ICON.grid, a.icon)}</i>${a.label}</button>`).join('')}</div>
    </section>

    <section id="all-games" class="sec">
      <div class="sec-head"><h2>전체 게임</h2><span>${GAMES.length}개 · ${live}개 플레이 가능</span></div>
      <div class="grid">${GAMES.map((g) => tile(g, 'hm')).join('')}</div>
    </section>

    <section id="center-banner" class="banner">
      <div class="b-ic">${ic('brain')}</div>
      <div>
        <h3>원브레인센터와 함께하는 두뇌 관리</h3>
        <p>원브레인센터는 생활 속 두뇌 관리를 돕는 곳입니다. 센터 프로그램과 일상 속 게임을 연결해 꾸준한 두뇌 습관을 만듭니다.</p>
      </div>
    </section>
    <p class="note">브레인터치 게임은 오락·생활 습관을 위한 콘텐츠이며, 의학적 진단이나 치료를 대신하지 않습니다.</p>
  </main>

  <!-- ================= GAMES ================= -->
  <main id="tab-games" class="tab-panel" aria-label="게임">
    <section class="sec first">
      <h2 class="page-title">게임</h2>
      <label class="search-box">${ic('search')}<input id="game-search" type="search" placeholder="게임 이름, 능력으로 검색" autocomplete="off" enterkeyhint="search"></label>
      <div id="ability-filter" class="chips" role="tablist">
        <button class="chip on" type="button" data-filter="all">전체</button>
        ${ABILITIES.map((a) => `<button class="chip" type="button" data-filter="${a.id}">${a.label}</button>`).join('')}
      </div>
      <div id="game-list" class="rows">${GAMES.map(row).join('')}</div>
      <p id="game-empty" class="empty" hidden>찾는 게임이 없습니다.</p>
    </section>
  </main>

  <!-- ================= RANKING ================= -->
  <main id="tab-ranking" class="tab-panel" aria-label="랭킹">
    <section class="sec first">
      <h2 class="page-title">랭킹</h2>
      <div class="game-pick">${GAMES.filter((g) => g.status === 'live').map((g, i) => `<button class="pick ${i === 0 ? 'on' : ''}" type="button" data-rank-game="${g.id}"><span class="pick-art">${gameArt(g.id, 'rk')}</span>${g.name}</button>`).join('')}</div>
      <div class="seg" id="rank-period">
        <button class="on" type="button" data-period="day">일간</button><button type="button" data-period="week">주간</button><button type="button" data-period="month">월간</button><button type="button" data-period="all">전체</button><button type="button" data-period="challenge">챌린지</button>
      </div>
      <div id="rank-body" class="rank-body"><div class="loading"><span class="spinner"></span></div></div>
    </section>
  </main>

  <!-- ================= ME ================= -->
  <main id="tab-me" class="tab-panel" aria-label="내 정보">
    <section class="sec first">
      <h2 class="page-title">내 정보</h2>
      <div id="me-body"><div class="loading"><span class="spinner"></span></div></div>
    </section>
  </main>

  <!-- ================= DETAIL SHEET ================= -->
  <div id="sheet-backdrop" class="backdrop" hidden></div>
  <section id="game-sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" hidden>
    <button id="sheet-close" class="sheet-close" type="button" aria-label="닫기">${ic('close')}</button>
    <div id="sheet-body" class="sheet-body"></div>
  </section>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>

  <nav id="tabbar" class="tabbar" aria-label="메뉴">
    <button class="tab on" type="button" data-tab="home">${ic('home')}홈</button>
    <button class="tab" type="button" data-tab="games">${ic('grid')}게임</button>
    <button class="tab" type="button" data-tab="ranking">${ic('trophy')}랭킹</button>
    <button class="tab" type="button" data-tab="me">${ic('user')}내 정보</button>
  </nav>
</div>
<script id="games-data" type="application/json">${JSON.stringify(GAMES).replace(/</g, '\\u003c')}</script>
<script type="module" src="/static/portal.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
