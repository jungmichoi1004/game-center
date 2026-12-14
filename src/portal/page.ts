/**
 * 트레이닝센터 메인 (앱스토어형 · 시안 A — 다크 네이비, 실버 이용자용 큰 글씨).
 * 게임 목록은 레지스트리(games.ts) + 보여 주는 글(store.ts)에서 서버 렌더링하므로 새 게임이 자동으로 나타남.
 * /static/portal.js 가 탭, 필터, 상세 시트, 순위, 내 기록을 붙임.
 */
import { INAPP_SCRIPT } from '../inapp'
import { GAMES, searchText, type GameInfo } from './games'
import { gameArt, logoArt } from './art'
import { STORE, STORE_ORDER, shotUrl } from './store'

declare const __BUILD_ID__: string
const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'

/** 메인 화면의 능력 분류 (게임마다 대표 능력 1개 + 레지스트리 능력) */
export const PORTAL_FILTERS = [
  { id: 'memory', label: '기억력' },
  { id: 'observe', label: '관찰력' },
  { id: 'focus', label: '집중력' },
  { id: 'speed', label: '순발력' },
  { id: 'think', label: '사고력' },
] as const
const goodKey = (good: string) => PORTAL_FILTERS.find((f) => f.label === good)?.id || ''
const abKeys = (g: GameInfo) => [...new Set([...g.abilities, goodKey(STORE[g.id]?.good || '')].filter(Boolean))].join(' ')

const ICON = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.2v.3"/>',
  today: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4"/>',
  game: '<path d="M6.5 8h11a4 4 0 0 1 3.9 4.8l-1 4.6a2.3 2.3 0 0 1-4 1L14.6 16H9.4l-1.8 2.4a2.3 2.3 0 0 1-4-1l-1-4.6A4 4 0 0 1 6.5 8z"/><path d="M8 11v3M6.5 12.5h3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  free: '<path d="M20 12v8H4v-8M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
  text: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
}
const ic = (k: keyof typeof ICON, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`

const live = GAMES.filter((g) => g.status === 'live')
const ordered = [...STORE_ORDER.map((id) => live.find((g) => g.id === id)).filter(Boolean), ...live.filter((g) => !STORE_ORDER.includes(g.id))] as GameInfo[]
const soon = GAMES.filter((g) => g.status !== 'live')
const S = (g: GameInfo) => STORE[g.id] || { name: g.ko, sub: g.tagline, line: g.tagline, good: '', stage: '', how: [], shots: [] }

const appIcon = (g: GameInfo, uid: string, cls = 'appicon') =>
  `<span class="${cls}" style="background:linear-gradient(145deg,${g.bg[0]},${g.bg[1]})">${gameArt(g.id, uid)}</span>`

function hero(g: GameInfo, k: number): string {
  const s = S(g)
  const isLive = g.status === 'live'
  const kick = !isLive ? '곧 만나요 · 준비 중' : s.badge === 'NEW' ? '새로 나왔어요' : '추천 게임'
  const media = s.art
    ? `<img class="h-art" src="${s.art}" alt="" loading="lazy" width="720" height="800">`
    : s.shots.length ? `<span class="phone"><img src="${shotUrl(g.id, 1)}" alt="" loading="lazy" width="330" height="660"></span>` : ''
  const action = isLive
    ? `<a class="get" href="${g.path}" data-play="${g.id}" aria-label="${s.name} 시작">${ic('play')}시작</a>`
    : `<button class="get soon-get" type="button" data-notify="${g.id}" aria-label="${s.name} 나오면 알림 받기">${ic('bell')}알림</button>`
  return `<article class="slide hero ${s.art ? 'has-art' : ''} ${g.status}" data-game="${g.id}" style="--s1:${g.bg[0]};--s2:${g.bg[1]}" tabindex="0" role="button" aria-label="${s.name} 자세히 보기">
    ${media}
    <span class="shade"></span>
    <span class="h-tx"><span class="kick">${kick}</span><h3>${s.name}</h3><p${g.id === 'meditation' ? ' id="pm-banner-line" data-pm-line="함께 숨쉬는 명상 방"' : ''}>${g.id === 'meditation' ? '함께 숨쉬는 명상 방' : s.line}</p></span>
    <span class="h-foot">${appIcon(g, 'h' + k)}<span class="h-meta"><b>${s.name}</b><small>${s.good} · ${g.time} · ${s.stage}</small></span>${action}</span>
  </article>`
}

/** 상단 배너에 올릴 게임: 출시 게임 + 배너 그림이 있는 준비 중 게임(불사의 문) */
const banner = [...ordered, ...soon.filter((g) => S(g).art)]

/** 배너 순서를 그리기 전에 섞는 아주 작은 인라인 스크립트 (첫 화면부터 무작위, 깜빡임 없음) */
const SHUFFLE_SCRIPT = `<script>(function(){var c=document.getElementById('carousel');if(!c)return;var a=[].slice.call(c.children);for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}a.forEach(function(e,i){c.appendChild(e);var m=e.querySelector('img');if(m&&i===0){m.loading='eager';m.setAttribute('fetchpriority','high')}})})()</script>`

/** 홈 '모든 게임' 줄 (+ 준비 중 게임) */
function tile(g: GameInfo, k: number): string {
  const s = S(g)
  const isLive = g.status === 'live'
  return `<article class="tile row-store ${g.status}" data-game="${g.id}" data-ab="${abKeys(g)}" tabindex="0" role="button" aria-label="${s.name} 자세히 보기">
    ${appIcon(g, 'hm' + k)}
    <span class="t-body">
      <b>${s.name}${s.badge ? `<span class="badge">${s.badge}</span>` : ''}${isLive ? '' : '<span class="badge soon">준비 중</span>'}</b>
      <span class="t-meta">${s.good ? `<span class="chip-s">${s.good}</span>` : ''}<span class="chip-s">${ic('clock')}${g.time}</span></span>
    </span>
    <span class="t-resume" data-resume="${g.id}" hidden></span>
    ${isLive ? `<a class="get" href="${g.path}" data-play="${g.id}" aria-label="${s.name} 시작">시작</a>` : `<span class="get ghost" aria-hidden="true">${ic('bell')}</span>`}
  </article>`
}

/** 게임 탭 줄 */
function row(g: GameInfo): string {
  const s = S(g)
  const isLive = g.status === 'live'
  return `<article class="row ${g.status}" data-game="${g.id}" data-ab="${abKeys(g)}" data-search="${`${searchText(g)} ${s.name} ${s.good} ${s.sub}`.toLowerCase()}" tabindex="0" role="button">
    ${appIcon(g, 'rw')}
    <div class="r-body">
      <h3>${s.name}${s.badge ? `<span class="badge">${s.badge}</span>` : ''}</h3>
      <p>${s.line}</p>
      <span class="r-meta">${s.good ? s.good + ' · ' : ''}${g.time}${s.stage && isLive ? ' · ' + s.stage : ''}</span>
    </div>
    ${isLive ? `<a class="get" href="${g.path}" data-play="${g.id}">시작</a>` : '<span class="get ghost">준비 중</span>'}
  </article>`
}

function detailCard(g: GameInfo, k: number): string {
  const s = S(g)
  return `<article class="card" data-game="${g.id}" aria-label="${s.name} 소개">
    <div class="c-hd">${appIcon(g, 'd' + k)}<span class="c-t"><b>${s.name}</b><small>${s.sub}</small></span><a class="get" href="${g.path}" data-play="${g.id}" aria-label="${s.name} 시작">${ic('play')}시작</a></div>
    <div class="c-stat"><div><small>훈련</small><b>${s.good}</b></div><div><small>한 판</small><b>${g.time}</b></div><div><small>단계</small><b>${s.stage}</b></div></div>
    <div class="strip">${s.shots.map((t, n) => `<figure class="pv"><div class="im"><img src="${shotUrl(g.id, n + 1)}" alt="${s.name} — ${t}" loading="lazy" width="330" height="660"></div><figcaption>${t}</figcaption></figure>`).join('')}</div>
    <div class="c-desc"><p>${s.line}.</p><ol class="how">${s.how.map((h, n) => `<li><i>${n + 1}</i>${h}</li>`).join('')}</ol></div>
  </article>`
}

export function renderPortal(): string {
  const hiddenGame = live.find((g) => g.id === 'hidden')
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
${INAPP_SCRIPT}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B1530">
<meta name="color-scheme" content="dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="트레이닝센터">
<meta name="description" content="트레이닝센터 — 기억력·관찰력·집중력을 재미있게 연습하는 두뇌 게임 모음. 설치 없이 바로 시작해요.">
<title>트레이닝센터 · 두뇌 게임</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/svg+xml" href="/static/icons/logo.svg">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="/static/portal.css?v=${BUILD_ID}">
</head>
<body>
<div id="portal" class="portal">

  <header id="portal-top" class="top">
    <a class="brand" href="/" aria-label="트레이닝센터 홈"><span class="brand-mark">${logoArt('top')}</span><span class="brand-name"><b>트레이닝센터</b><small>매일 10분 두뇌 운동</small></span></a>
    <span class="top-r">
      <button id="btn-app-close" class="app-close" type="button" hidden aria-label="뉴로메트릭 앱으로 돌아가기">앱으로</button>
      <button id="btn-me" class="me-btn" type="button" aria-label="내 기록"><span id="me-initial">${ic('user')}</span></button>
    </span>
  </header>

  <!-- ================= 투데이 ================= -->
  <main id="tab-home" class="tab-panel is-active" aria-label="투데이">
    <h1 class="sr-only">트레이닝센터 — 터치 한 번으로 시작하는 두뇌 게임</h1>
    <nav id="abilities" class="seg-chips" aria-label="능력별로 찾기">
      <button class="chip on" type="button" aria-current="true">추천</button>
      ${PORTAL_FILTERS.map((f) => `<button class="chip" type="button" data-ability="${f.id}">${f.label}</button>`).join('')}
    </nav>

    <section id="featured" aria-label="추천 게임">
      <div id="carousel" class="carousel">${banner.map(hero).join('')}</div>
      ${SHUFFLE_SCRIPT}
      <div id="carousel-dots" class="dots">${banner.map((_, i) => `<button type="button" aria-label="${i + 1}번째 게임" class="${i === 0 ? 'on' : ''}" data-dot="${i}"></button>`).join('')}</div>
    </section>

    <section id="continue-card" class="sec continue" hidden aria-label="이어서 하기"></section>

    <section id="all-games" class="sec">
      <div class="sh"><div><h2>모든 게임</h2><p>‘시작’을 누르면 바로 시작해요 · 모두 무료</p></div></div>
      <div class="list">${[...ordered, ...soon].map(tile).join('')}</div>
    </section>

    ${hiddenGame ? `<section id="new-game" class="sec">
      <div class="sh"><div><h2>새 게임 · 숨은그림</h2><p>정겨운 그림 50장, 100단계</p></div><a class="more" href="${hiddenGame.path}">시작 ${ic('chev')}</a></div>
      <div class="strip">${STORE.hidden.shots.map((t, n) => `<figure class="pv"><div class="im"><img src="${shotUrl('hidden', n + 1)}" alt="숨은그림 — ${t}" loading="lazy" width="330" height="660"></div><figcaption>${t}</figcaption></figure>`).join('')}</div>
    </section>` : ''}

    <section id="game-details" class="sec">
      <div class="sh"><div><h2>게임 자세히 보기</h2><p>화면을 미리 보고 골라 보세요</p></div></div>
      ${ordered.filter((g) => S(g).shots.length).map(detailCard).join('')}
    </section>

    <section id="ability-grid" class="sec">
      <div class="sh"><div><h2>키우고 싶은 능력으로</h2><p>능력을 누르면 맞는 게임을 보여 드려요</p></div></div>
      <div class="abil">${PORTAL_FILTERS.map((f, k) => {
        const g = ordered.find((x) => goodKey(S(x).good) === f.id) || ordered[0]
        return `<button class="ab" type="button" data-ability="${f.id}">${appIcon(g, 'ab' + k)}<span><b>${f.label}</b><small>${S(g).name}</small></span></button>`
      }).join('')}</div>
    </section>

    <section id="about" class="sec">
      <div class="about">
        <h2>트레이닝센터는 어떤 앱인가요?</h2>
        <p>기억력·관찰력·집중력을 재미있게 연습하는 <b>두뇌 게임 모음</b>이에요. 설치 없이 누르기만 하면 바로 시작하고, 하루 10분이면 충분해요.</p>
        <div class="feat">
          <div>${ic('free')}<b>무료로 바로</b><small>설치·결제 없이 눌러서 시작</small></div>
          <div>${ic('text')}<b>큰 글씨</b><small>보기 쉬운 글씨와 큰 버튼</small></div>
          <div>${ic('clock')}<b>천천히</b><small>시간 제한 없는 게임이 많아요</small></div>
          <div>${ic('chart')}<b>기록 확인</b><small>별과 점수로 나아지는 걸 봐요</small></div>
        </div>
        <ol class="steps">
          <li><b>1</b><span><strong>게임 고르기</strong>마음에 드는 게임의 ‘시작’을 눌러요</span></li>
          <li><b>2</b><span><strong>설명 보고 톡톡</strong>처음엔 쉬운 연습부터 알려 드려요</span></li>
          <li><b>3</b><span><strong>별 모으기</strong>단계를 깨면 다음 단계가 열려요</span></li>
        </ol>
        <a class="call" href="${ordered[0]?.path || '/'}" data-play="${ordered[0]?.id || ''}">${ic('play')}오늘의 게임 시작하기</a>
      </div>
      <p class="note">트레이닝센터의 게임은 생활 속 두뇌 운동을 위한 콘텐츠이며, 의학적 진단이나 치료를 대신하지 않습니다.</p>
    </section>
  </main>

  <!-- ================= 게임 ================= -->
  <main id="tab-games" class="tab-panel" aria-label="게임">
    <section class="sec first">
      <h2 class="page-title">게임</h2>
      <label class="search-box">${ic('search')}<input id="game-search" type="search" placeholder="게임 이름이나 능력으로 찾기" autocomplete="off" enterkeyhint="search" aria-label="게임 찾기"></label>
      <div id="ability-filter" class="chips" role="tablist">
        <button class="chip on" type="button" data-filter="all">전체</button>
        ${PORTAL_FILTERS.map((f) => `<button class="chip" type="button" data-filter="${f.id}">${f.label}</button>`).join('')}
      </div>
      <div id="game-list" class="rows">${[...ordered, ...soon].map(row).join('')}</div>
      <p id="game-empty" class="empty" hidden>찾는 게임이 없어요.</p>
    </section>
  </main>

  <!-- ================= 순위 ================= -->
  <main id="tab-ranking" class="tab-panel" aria-label="순위">
    <section class="sec first">
      <h2 class="page-title">순위</h2>
      <div class="game-pick"><button class="pick on" type="button" data-rank-game="overall"><span class="pick-art overall-art">${ic('trophy')}</span>종합</button>${ordered.filter((g) => g.id !== 'meditation').map((g) => `<button class="pick" type="button" data-rank-game="${g.id}">${appIcon(g, 'rk', 'pick-art')}${S(g).name}</button>`).join('')}</div>
      <div class="seg" id="rank-period">
        <button class="on" type="button" data-period="day">오늘</button><button type="button" data-period="week">이번 주</button><button type="button" data-period="month">이번 달</button><button type="button" data-period="all">전체</button><button type="button" data-period="challenge">챌린지</button>
      </div>
      <div id="rank-body" class="rank-body"><div class="loading"><span class="spinner"></span></div></div>
    </section>
  </main>

  <!-- ================= 내 기록 ================= -->
  <main id="tab-me" class="tab-panel" aria-label="내 기록">
    <section class="sec first">
      <h2 class="page-title">내 기록</h2>
      <div id="me-body"><div class="loading"><span class="spinner"></span></div></div>
    </section>
  </main>

  <!-- ================= 상세 시트 ================= -->
  <div id="sheet-backdrop" class="backdrop" hidden></div>
  <section id="game-sheet" class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" hidden>
    <button id="sheet-close" class="sheet-close" type="button" aria-label="닫기">${ic('close')}</button>
    <div id="sheet-body" class="sheet-body"></div>
  </section>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>

  <nav id="tabbar" class="tabbar" aria-label="메뉴">
    <button class="tab on" type="button" data-tab="home">${ic('today')}투데이</button>
    <button class="tab" type="button" data-tab="games">${ic('game')}게임</button>
    <button class="tab" type="button" data-tab="me">${ic('chart')}내 기록</button>
    <button class="tab" type="button" data-tab="ranking">${ic('trophy')}순위</button>
  </nav>
</div>
<script id="games-data" type="application/json">${JSON.stringify(GAMES).replace(/</g, '\\u003c')}</script>
<script id="store-data" type="application/json">${JSON.stringify(STORE).replace(/</g, '\\u003c')}</script>
<script type="module" src="/static/portal.js?v=${BUILD_ID}"></script>
</body>
</html>`
}
