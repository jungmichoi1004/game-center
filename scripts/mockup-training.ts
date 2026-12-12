/**
 * 트레이닝센터 메인 시안 2종 (실버 이용자용) → public/mockups/training-a.html, training-b.html
 *   npx esbuild scripts/mockup-training.ts --bundle --platform=node --outfile=/tmp/mk.cjs && node /tmp/mk.cjs
 * 게임 목록·썸네일은 실제 레지스트리(src/portal/games.ts, art.ts)를 그대로 씀.
 */
import { writeFileSync } from 'node:fs'
import { GAMES } from '../src/portal/games'
import { gameArt, logoArt } from '../src/portal/art'

const live = GAMES.filter((g) => g.status === 'live')
/** 실버용 쉬운 이름 · 한 줄 설명 · 훈련 능력 */
const INFO: Record<string, { name: string; line: string; good: string; color: string; soft: string; how: string }> = {
  memory: { name: '기억의 마을', line: '잠깐 본 물건·번호·길을 기억해요', good: '기억력', color: '#2F7BE5', soft: '#E6F0FF', how: '보고 → 기억하고 → 눌러요' },
  hidden: { name: '숨은그림', line: '두 그림에서 다른 곳, 숨은 물건을 찾아요', good: '관찰력', color: '#E8742B', soft: '#FFF0E3', how: '그림을 보고 → 다른 곳을 눌러요' },
  bubble: { name: '버블바다', line: '같은 색 방울을 손가락으로 이어요', good: '순발력', color: '#1597C9', soft: '#E2F6FD', how: '같은 색을 → 이어서 그어요' },
  stroop: { name: '색깔 맞히기', line: '글자에 속지 말고 색깔을 골라요', good: '집중력', color: '#7650D8', soft: '#F0EAFF', how: '글자 색을 보고 → 같은 색을 눌러요' },
  blockflow: { name: '블록 맞추기', line: '블록을 놓아 한 줄을 채워요', good: '사고력', color: '#3B63C9', soft: '#E7EDFB', how: '블록을 끌어서 → 판에 놓아요' },
}
const ORDER = ['memory', 'hidden', 'bubble', 'stroop', 'blockflow']
const games = ORDER.map((id) => ({ g: live.find((x) => x.id === id)!, i: INFO[id] })).filter((x) => x.g)
const thumb = (id: string, uid: string) =>
  id === 'hidden' ? `<img src="/static/hidden/s01/t.r1.webp" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : gameArt(id, uid)

const ICON = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.2v.3"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  hand: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1V4a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7l-2.4-3.8a1.6 1.6 0 0 1 2.6-1.8L9 15"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
}
const ic = (k: keyof typeof ICON, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`
const head = (title: string, css: string, theme: string) => `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${theme}">
<title>${title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>${css}</style></head><body>`
const steps = (cls: string) => `
  <ol class="${cls}">
    <li><b>1</b><span><strong>게임을 고르세요</strong>아래 큰 카드를 한 번 누르면 시작해요</span></li>
    <li><b>2</b><span><strong>손가락으로 톡톡</strong>시간 제한 없는 게임이 많아요. 천천히 하셔도 돼요</span></li>
    <li><b>3</b><span><strong>기록이 남아요</strong>별과 점수로 매일 조금씩 나아지는 걸 볼 수 있어요</span></li>
  </ol>`
const NOTE = '트레이닝센터 게임은 생활 속 두뇌 운동을 위한 콘텐츠이며, 의학적 진단이나 치료를 대신하지 않습니다.'

/* =========================================================== 시안 A — 밝은 카드형 */
const cssA = `
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
body{background:#F6F1E9;color:#1F2633;font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;font-size:19px;line-height:1.5;word-break:keep-all}
.wrap{max-width:520px;margin:0 auto;padding:0 18px calc(env(safe-area-inset-bottom) + 120px)}
.ic{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;flex:none}
header{display:flex;align-items:center;gap:12px;padding:calc(env(safe-area-inset-top) + 16px) 0 10px}
.mark{width:48px;height:48px;border-radius:14px;background:#fff;display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.08)}
.mark svg{width:36px;height:36px}
.brand b{display:block;font-size:26px;font-weight:800;letter-spacing:-.03em}
.brand small{display:block;font-size:15px;color:#6B6458;font-weight:600}
.helpbtn{margin-left:auto;display:flex;align-items:center;gap:6px;height:48px;padding:0 14px;border-radius:24px;background:#fff;border:2px solid #E3D9C9;font-size:17px;font-weight:700;color:#1F2633}
.hello{margin-top:8px;padding:20px;border-radius:24px;background:#fff;box-shadow:0 2px 10px rgba(80,60,30,.06)}
.hello p{font-size:18px;color:#6B6458;font-weight:600}
.hello h1{font-size:29px;line-height:1.3;font-weight:800;letter-spacing:-.03em;margin-top:2px}
.hello h1 em{font-style:normal;color:#E8742B}
.today{display:flex;align-items:center;gap:14px;margin-top:16px;padding:14px;border-radius:20px;background:#FFF0E3;border:2px solid #F6C9A3;text-decoration:none;color:inherit}
.today .th{width:92px;height:70px;border-radius:14px;overflow:hidden;flex:none;background:#fff;display:grid;place-items:center}
.today .th svg{width:62px;height:62px}
.today .tx{flex:1;min-width:0}
.today .tag{display:inline-block;font-size:15px;font-weight:800;color:#fff;background:#E8742B;border-radius:8px;padding:1px 9px}
.today b{display:block;font-size:22px;margin-top:3px}
.today small{display:block;font-size:16px;color:#6B6458;font-weight:600}
.go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:66px;margin-top:14px;border-radius:20px;background:#E8742B;color:#fff;font-size:23px;font-weight:800;text-decoration:none;box-shadow:0 4px 0 #B85A1E}
.go .ic{width:28px;height:28px}
h2{display:flex;align-items:baseline;gap:8px;font-size:24px;font-weight:800;margin:30px 2px 12px;letter-spacing:-.02em}
h2 small{font-size:16px;color:#6B6458;font-weight:600}
.game{display:flex;align-items:center;gap:14px;padding:14px;margin-bottom:14px;border-radius:24px;background:#fff;border:2px solid transparent;box-shadow:0 2px 10px rgba(80,60,30,.06);text-decoration:none;color:inherit}
.game:active{border-color:var(--c)}
.game .th{width:96px;height:96px;border-radius:20px;background:var(--soft);display:grid;place-items:center;flex:none;overflow:hidden}
.game .th svg{width:74px;height:74px}
.game .tx{flex:1;min-width:0}
.game .chip{display:inline-block;font-size:15px;font-weight:800;color:var(--c);background:var(--soft);border-radius:8px;padding:1px 9px}
.game b{display:block;font-size:23px;font-weight:800;letter-spacing:-.02em;margin-top:2px}
.game p{font-size:17px;color:#555;line-height:1.4}
.game .btn{flex:none;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:var(--c);color:#fff}
.game .btn .ic{width:28px;height:28px}
.guide{margin-top:30px;padding:20px;border-radius:24px;background:#fff;box-shadow:0 2px 10px rgba(80,60,30,.06)}
.guide h3{display:flex;align-items:center;gap:8px;font-size:23px;font-weight:800}
.guide h3 .ic{color:#E8742B}
.guide > p{font-size:18px;color:#444;margin-top:8px;line-height:1.55}
.steps{list-style:none;margin-top:14px;display:flex;flex-direction:column;gap:12px}
.steps li{display:flex;gap:12px;align-items:flex-start}
.steps li > b{flex:none;width:40px;height:40px;border-radius:50%;background:#FFF0E3;color:#E8742B;display:grid;place-items:center;font-size:20px;font-weight:800}
.steps strong{display:block;font-size:19px}
.steps span{font-size:17px;color:#555}
.center{margin-top:16px;padding:16px 18px;border-radius:20px;background:#EFE7DA;font-size:16.5px;color:#4E473C;line-height:1.55}
.center b{font-size:18px;color:#1F2633}
.note{font-size:14.5px;color:#8A8274;margin:16px 4px 0;line-height:1.5}
nav{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:center;background:#fff;border-top:1px solid #E7DECF;padding:8px 10px calc(env(safe-area-inset-bottom) + 8px)}
nav .in{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;width:100%;max-width:520px}
nav a{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 0;border-radius:16px;font-size:16px;font-weight:700;color:#7C7468;text-decoration:none}
nav a.on{background:#FFF0E3;color:#E8742B}
`
function pageA() {
  const [first] = games
  return head('트레이닝센터 · 시안 A', cssA, '#F6F1E9') + `
<div class="wrap">
  <header>
    <span class="mark">${logoArt('a')}</span>
    <span class="brand"><b>트레이닝센터</b><small>하루 10분 두뇌 운동</small></span>
    <a class="helpbtn" href="#guide">${ic('help')}도움말</a>
  </header>

  <section class="hello" aria-label="오늘의 운동">
    <p>안녕하세요, 김영희 님</p>
    <h1>오늘도 <em>두뇌 운동</em><br>함께 해요</h1>
    <a class="today" href="${first.g.path}">
      <span class="th" style="background:${first.i.soft}">${thumb(first.g.id, 'a-today')}</span>
      <span class="tx"><span class="tag">오늘의 추천</span><b>${first.i.name}</b><small>3단계 이어서 하기 · 약 3분</small></span>
    </a>
    <a class="go" href="${first.g.path}">${ic('play')}바로 시작하기</a>
  </section>

  <h2>게임 고르기 <small>${games.length}가지</small></h2>
  ${games
    .map(({ g, i }) => `<a class="game" href="${g.path}" style="--c:${i.color};--soft:${i.soft}">
      <span class="th">${thumb(g.id, 'a' + g.id)}</span>
      <span class="tx"><span class="chip">${i.good}</span><b>${i.name}</b><p>${i.line}</p></span>
      <span class="btn" aria-hidden="true">${ic('play')}</span>
    </a>`)
    .join('')}

  <section class="guide" id="guide">
    <h3>${ic('help')}트레이닝센터는 어떤 앱인가요?</h3>
    <p>손가락으로 톡톡 누르기만 하면 되는 <b>두뇌 운동 게임 모음</b>이에요. 기억력·집중력·관찰력을 골고루 쓰도록 만들었어요. 하루 한두 판, 10분이면 충분해요.</p>
    ${steps('steps')}
    <div class="center"><b>원브레인센터가 만들었어요</b><br>센터 프로그램과 함께 쓰면 더 좋아요. 궁금한 점은 센터 선생님께 물어보세요.</div>
  </section>
  <p class="note">${NOTE}</p>
</div>
<nav><div class="in">
  <a class="on" href="#">${ic('home')}홈</a><a href="#">${ic('grid')}전체 게임</a><a href="#">${ic('chart')}내 기록</a><a href="#">${ic('trophy')}순위</a>
</div></nav>
</body></html>`
}

/* =========================================================== 시안 B — 큰 타일형 (남색 브랜드) */
const cssB = `
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
body{background:#12203D;color:#fff;font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;font-size:19px;line-height:1.5;word-break:keep-all}
.wrap{max-width:520px;margin:0 auto;padding:0 16px calc(env(safe-area-inset-bottom) + 124px)}
.ic{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round;flex:none}
header{display:flex;align-items:center;gap:12px;padding:calc(env(safe-area-inset-top) + 16px) 2px 6px}
.mark{width:46px;height:46px;flex:none}
.mark svg{width:46px;height:46px}
.brand b{display:block;font-size:27px;font-weight:800;letter-spacing:-.03em}
.brand small{display:block;font-size:15px;color:#A9BADB;font-weight:600}
.me{margin-left:auto;width:52px;height:52px;border-radius:50%;background:#2A3C63;display:grid;place-items:center;color:#fff;border:2px solid #3E5385}
.intro{margin-top:12px;padding:20px 20px 18px;border-radius:26px;background:linear-gradient(160deg,#2C5BD6,#1D3A8A);position:relative;overflow:hidden}
.intro:after{content:'';position:absolute;right:-30px;top:-30px;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.08)}
.intro h1{font-size:28px;line-height:1.3;font-weight:800;letter-spacing:-.03em}
.intro p{font-size:18px;color:#DCE6FF;margin-top:8px;line-height:1.5}
.intro .chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.intro .chips span{display:flex;align-items:center;gap:6px;font-size:16px;font-weight:700;background:rgba(255,255,255,.14);border-radius:12px;padding:6px 11px}
.intro .chips .ic{width:20px;height:20px}
.cont{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 12px 12px 16px;border-radius:22px;background:#FFD66B;color:#1B2547;text-decoration:none}
.cont .tx{flex:1}
.cont small{display:block;font-size:15.5px;font-weight:700;color:#6B4E00}
.cont b{display:block;font-size:21px;font-weight:800}
.cont .btn{display:flex;align-items:center;gap:6px;height:58px;padding:0 18px;border-radius:18px;background:#1B2547;color:#FFD66B;font-size:19px;font-weight:800}
h2{font-size:24px;font-weight:800;margin:28px 4px 12px;letter-spacing:-.02em}
h2 small{display:block;font-size:16px;color:#A9BADB;font-weight:600;margin-top:2px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tile{display:flex;flex-direction:column;border-radius:24px;background:#fff;color:#1B2547;text-decoration:none;overflow:hidden;min-height:250px}
.tile.wide{grid-column:span 2;flex-direction:row;min-height:0}
.tile .art{height:118px;display:grid;place-items:center;background:var(--soft)}
.tile .art svg{width:92px;height:92px}
.tile.wide .art{width:44%;height:auto;min-height:150px}
.tile .tx{padding:12px 14px 14px;display:flex;flex-direction:column;flex:1}
.tile .chip{align-self:flex-start;font-size:15px;font-weight:800;color:#fff;background:var(--c);border-radius:8px;padding:1px 9px}
.tile b{font-size:22px;font-weight:800;letter-spacing:-.02em;margin-top:5px;line-height:1.25}
.tile p{font-size:16px;color:#4A5578;line-height:1.4;margin-top:3px;flex:1}
.tile .start{display:flex;align-items:center;justify-content:center;gap:6px;min-height:52px;margin-top:10px;border-radius:16px;background:var(--c);color:#fff;font-size:19px;font-weight:800}
.tile .start .ic{width:22px;height:22px}
.guide{margin-top:28px;padding:20px;border-radius:24px;background:#1B2C50;border:1px solid #2E4374}
.guide h3{font-size:23px;font-weight:800}
.guide > p{font-size:18px;color:#CFD9EE;margin-top:8px;line-height:1.55}
.steps{list-style:none;margin-top:14px;display:flex;flex-direction:column;gap:10px}
.steps li{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:18px;background:#22355F}
.steps li > b{flex:none;width:40px;height:40px;border-radius:12px;background:#FFD66B;color:#1B2547;display:grid;place-items:center;font-size:20px;font-weight:800}
.steps strong{display:block;font-size:19px}
.steps span{font-size:16.5px;color:#C2CEE6}
.big-help{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:60px;margin-top:14px;border-radius:18px;background:transparent;border:2px solid #4B63A0;color:#fff;font-size:19px;font-weight:700;text-decoration:none}
.note{font-size:14.5px;color:#8C9BBB;margin:16px 4px 0;line-height:1.5}
nav{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:center;background:#0C1730;border-top:1px solid #24365E;padding:8px 10px calc(env(safe-area-inset-bottom) + 8px)}
nav .in{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;width:100%;max-width:520px}
nav a{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 0;border-radius:16px;font-size:16px;font-weight:700;color:#93A4C8;text-decoration:none}
nav a.on{background:#24365E;color:#FFD66B}
`
function pageB() {
  const [first, ...rest] = games
  return head('트레이닝센터 · 시안 B', cssB, '#12203D') + `
<div class="wrap">
  <header>
    <span class="mark">${logoArt('b')}</span>
    <span class="brand"><b>트레이닝센터</b><small>원브레인센터 두뇌 운동 앱</small></span>
    <a class="me" href="#" aria-label="내 정보">${ic('user')}</a>
  </header>

  <section class="intro" aria-label="앱 소개">
    <h1>손가락으로 톡톡,<br>매일 10분 두뇌 운동</h1>
    <p>쉬운 게임 ${games.length}가지로 기억력·집중력·관찰력을 골고루 써요. 글씨가 크고, 시간에 쫓기지 않아요.</p>
    <div class="chips"><span>${ic('clock')}한 판 2~4분</span><span>${ic('hand')}누르기만 하면 돼요</span><span>${ic('star')}별로 기록</span></div>
  </section>

  <a class="cont" href="${first.g.path}">
    <span class="tx"><small>어제 하던 게임</small><b>${first.i.name} 3단계</b></span>
    <span class="btn">${ic('play')}이어 하기</span>
  </a>

  <h2>오늘 할 게임을 골라 보세요<small>카드를 누르면 바로 시작해요</small></h2>
  <div class="tiles">
    <a class="tile wide" href="${first.g.path}" style="--c:${first.i.color};--soft:${first.i.soft}">
      <span class="art">${thumb(first.g.id, 'bw')}</span>
      <span class="tx"><span class="chip">${first.i.good}</span><b>${first.i.name}</b><p>${first.i.line}</p><span class="start">${ic('play')}시작</span></span>
    </a>
    ${rest
      .map(({ g, i }) => `<a class="tile" href="${g.path}" style="--c:${i.color};--soft:${i.soft}">
      <span class="art">${thumb(g.id, 'b' + g.id)}</span>
      <span class="tx"><span class="chip">${i.good}</span><b>${i.name}</b><p>${i.line}</p><span class="start">${ic('play')}시작</span></span>
    </a>`)
      .join('')}
  </div>

  <section class="guide" id="guide">
    <h3>처음 오셨나요? 이렇게 쓰세요</h3>
    <p>트레이닝센터는 원브레인센터가 만든 <b>두뇌 운동 게임 앱</b>이에요. 따로 설치하거나 가입할 필요 없이 바로 시작할 수 있어요.</p>
    ${steps('steps')}
    <a class="big-help" href="#">${ic('help')}게임 방법 자세히 보기</a>
  </section>
  <p class="note">${NOTE}</p>
</div>
<nav><div class="in">
  <a class="on" href="#">${ic('home')}홈</a><a href="#">${ic('grid')}전체 게임</a><a href="#">${ic('chart')}내 기록</a><a href="#">${ic('trophy')}순위</a>
</div></nav>
</body></html>`
}

writeFileSync('public/mockups/training-a.html', pageA())
writeFileSync('public/mockups/training-b.html', pageB())
console.log('ok', games.map((x) => x.i.name).join(', '))
