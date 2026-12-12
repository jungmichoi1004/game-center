/**
 * 트레이닝센터 메인 시안 — 게임 앱스토어형 2종 (실버 이용자용)
 *   A: 다크 네이비 "게임 스토어" (기존 포털 분위기를 다듬은 버전) → public/mockups/store-a.html
 *   B: 밝은 "투데이" 스토어형 (앱스토어 투데이 + 게임 상세)      → public/mockups/store-b.html
 *   npx esbuild scripts/mockup-store.ts --bundle --platform=node --outfile=/tmp/ms.cjs && node /tmp/ms.cjs
 * 아이콘은 실제 레지스트리(src/portal/games.ts, art.ts), 미리보기는 실제 게임 화면 캡처(public/mockups/store/*.webp).
 */
import { writeFileSync } from 'node:fs'
import { GAMES } from '../src/portal/games'
import { gameArt, logoArt } from '../src/portal/art'

type Info = { name: string; sub: string; line: string; good: string; color: string; stage: string; how: string[]; shots: string[]; badge?: string }
const INFO: Record<string, Info> = {
  memory: {
    name: '기억의 마을', sub: '일상 기억 훈련', line: '잠깐 본 물건·번호·길을 기억해서 눌러요', good: '기억력', color: '#3A7BEA', stage: '30단계',
    how: ['잠깐 보여 주는 물건과 길을 봐요', '사라지면 기억나는 대로 눌러요', '시간 제한이 없어요'],
    shots: ['물건 위치 기억', '같은 그림 짝 찾기', '마을 지도 30단계', '점수와 별 확인'], badge: '인기',
  },
  hidden: {
    name: '숨은그림', sub: '틀린그림 · 숨은그림 찾기', line: '정겨운 그림 속 다른 곳과 숨은 물건을 찾아요', good: '관찰력', color: '#E8742B', stage: '100단계',
    how: ['위아래 그림에서 다른 곳을 눌러요', '돋보기로 크게 볼 수 있어요', '막히면 힌트를 써요'],
    shots: ['틀린 곳 5곳 찾기', '숨은 물건 8개 찾기', '그림 50장 지도', '별 3개 도전'], badge: 'NEW',
  },
  bubble: {
    name: '버블바다', sub: '이어서 터뜨리는 퍼즐', line: '같은 색 방울을 손가락으로 쭉 이어요', good: '순발력', color: '#1597C9', stage: '30단계',
    how: ['같은 색 방울 3개 이상을 이어요', '길게 이을수록 점수가 커져요', '목표 점수를 넘으면 통과'],
    shots: ['길게 이어 터뜨리기', '문어 왕 보스', '바다 지도 30단계', '단계 통과 보상'],
  },
  stroop: {
    name: '색깔 맞히기', sub: '스트룹 · 집중 훈련', line: '글자에 속지 말고 글자 색깔을 골라요', good: '집중력', color: '#7650D8', stage: '15단계',
    how: ['가운데 글자의 색깔을 봐요', '같은 색 버튼을 눌러요', '빠르고 정확할수록 높은 점수'],
    shots: ['글자 색 고르기', '월드 지도', '스테이지 클리어', '오늘의 도전'],
  },
  blockflow: {
    name: '블록 맞추기', sub: 'BLOCK FLOW 퍼즐', line: '블록을 판에 놓아 한 줄을 채워요', good: '사고력', color: '#3B63C9', stage: '무한 모드',
    how: ['아래 블록을 끌어서 판에 놓아요', '한 줄을 채우면 사라져요', '시간 제한이 없어요'],
    shots: ['블록 놓기', '처음 화면', '내 점수 기록', '데일리 미션'],
  },
}
const ORDER = ['memory', 'hidden', 'bubble', 'stroop', 'blockflow']
const live = GAMES.filter((g) => g.status === 'live')
const games = ORDER.map((id) => ({ id, g: live.find((x) => x.id === id)!, i: INFO[id] })).filter((x) => x.g)
type G = (typeof games)[number]
const shot = (id: string, n: number) => `/mockups/store/${id}${n}.webp`
const icon = (x: G, uid: string, cls = 'appicon') =>
  `<span class="${cls}" style="background:linear-gradient(145deg,${x.g.bg[0]},${x.g.bg[1]})">${gameArt(x.id, uid)}</span>`

const SV: Record<string, string> = {
  today: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4"/>',
  game: '<path d="M6.5 8h11a4 4 0 0 1 3.9 4.8l-1 4.6a2.3 2.3 0 0 1-4 1L14.6 16H9.4l-1.8 2.4a2.3 2.3 0 0 1-4-1l-1-4.6A4 4 0 0 1 6.5 8z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="16" cy="11.5" r=".6" fill="currentColor"/><circle cx="17.5" cy="13.5" r=".6" fill="currentColor"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.2v.3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  layers: '<path d="M12 3 21 8l-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
  hand: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1V4a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7l-2.4-3.8a1.6 1.6 0 0 1 2.6-1.8L9 15"/>',
  free: '<path d="M20 12v8H4v-8M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
  text: '<path d="M4 7V5h16v2M9 19h6M12 5v14"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
}
const ic = (k: string, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${SV[k]}</svg>`
const head = (title: string, css: string, theme: string) => `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${theme}">
<title>${title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>${css}</style></head><body>`
const NOTE = '트레이닝센터의 게임은 생활 속 두뇌 운동을 위한 콘텐츠이며, 의학적 진단이나 치료를 대신하지 않습니다.'
/* 캐러셀 점 표시 (스크롤 위치 → 활성 점) */
const JS = `<script>
document.querySelectorAll('[data-car]').forEach(function(car){
  var dots=document.querySelectorAll('[data-dots="'+car.dataset.car+'"] i');
  car.addEventListener('scroll',function(){
    var w=car.firstElementChild.getBoundingClientRect().width+14;
    var k=Math.round(car.scrollLeft/w);
    dots.forEach(function(d,j){d.classList.toggle('on',j===k)});
  },{passive:true});
});
document.querySelectorAll('.seg button,.chips button').forEach(function(b){
  b.addEventListener('click',function(){b.parentNode.querySelectorAll('button').forEach(function(x){x.classList.remove('on')});b.classList.add('on')});
});
</script>`

/* =====================================================================
 * 시안 A — 다크 네이비 게임 스토어 (처음 포털 분위기 + 완성도)
 * ===================================================================== */
const cssA = `
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{background:#0B1530}
body{background:radial-gradient(120% 60% at 50% -10%,#1F3A78 0%,#0F1D40 45%,#0B1530 100%) no-repeat,#0B1530;color:#F2F5FB;font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;font-size:18px;line-height:1.5;word-break:keep-all;min-height:100vh}
.wrap{max-width:520px;margin:0 auto;padding-bottom:calc(env(safe-area-inset-bottom) + 112px)}
.ic{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round;flex:none}
.pad{padding:0 18px}
/* 상단 */
.top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:11px;padding:calc(env(safe-area-inset-top) + 12px) 18px 12px;background:rgba(11,21,48,.86);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.06)}
.mark{width:44px;height:44px;border-radius:13px;background:linear-gradient(145deg,#1C2E5C,#121F42);border:1px solid rgba(255,255,255,.12);display:grid;place-items:center}
.mark svg{width:34px;height:34px}
.brand b{display:block;font-size:24px;font-weight:800;letter-spacing:-.03em;line-height:1.15}
.brand small{display:block;font-size:14px;color:#9FB0D0;font-weight:600}
.top .r{margin-left:auto;display:flex;gap:8px}
.round{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);color:#fff}
.me{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,#FFD66B,#F2A93B);color:#2A1C00;font-weight:900;font-size:18px}
/* 세그먼트 */
.seg{display:flex;gap:8px;padding:14px 18px 4px;overflow-x:auto;scrollbar-width:none}
.seg::-webkit-scrollbar{display:none}
.seg button{flex:none;height:46px;padding:0 20px;border-radius:23px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#C9D4EA;font:inherit;font-size:17px;font-weight:700}
.seg button.on{background:#FFD66B;border-color:#FFD66B;color:#1A1300}
/* 히어로 캐러셀 */
.car{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:14px 18px 6px;scrollbar-width:none}
.car::-webkit-scrollbar{display:none}
.hero{position:relative;flex:0 0 calc(100% - 8px);scroll-snap-align:center;height:410px;border-radius:28px;overflow:hidden;color:#fff;text-decoration:none;box-shadow:0 18px 40px -16px rgba(0,0,0,.6)}
.hero .bg{position:absolute;inset:0}
.hero .phone{position:absolute;right:-14px;top:30px;width:178px;height:356px;border-radius:30px;overflow:hidden;border:5px solid rgba(255,255,255,.92);box-shadow:0 20px 40px -10px rgba(0,0,0,.55);transform:rotate(6deg)}
.hero .phone img{width:100%;height:100%;object-fit:cover;object-position:top}
.hero .shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.42) 0%,rgba(0,0,0,.12) 55%,transparent 70%),linear-gradient(0deg,rgba(0,0,0,.55) 0%,transparent 45%)}
.hero .tx{position:absolute;left:22px;top:22px;right:150px}
.hero .kick{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:15px;background:rgba(255,255,255,.2);backdrop-filter:blur(6px);font-size:15px;font-weight:800;letter-spacing:.02em}
.hero h2{font-size:34px;line-height:1.18;font-weight:900;letter-spacing:-.04em;margin-top:12px;text-shadow:0 2px 10px rgba(0,0,0,.25)}
.hero p{font-size:18px;font-weight:600;margin-top:8px;opacity:.95;line-height:1.45}
.hero .foot{position:absolute;left:16px;right:16px;bottom:16px;display:flex;align-items:center;gap:12px;padding:12px;border-radius:22px;background:rgba(10,18,40,.55);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.14)}
.hero .foot .appicon{width:56px;height:56px;border-radius:15px}
.hero .foot b{display:block;font-size:20px;line-height:1.2}
.hero .foot small{display:block;font-size:15px;color:#D4DCEE;font-weight:600}
.dots{display:flex;justify-content:center;gap:7px;padding:8px 0 2px}
.dots i{width:8px;height:8px;border-radius:4px;background:rgba(255,255,255,.25);transition:.2s}
.dots i.on{width:24px;background:#FFD66B}
.appicon{display:grid;place-items:center;flex:none;width:74px;height:74px;border-radius:20px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18),0 6px 14px -6px rgba(0,0,0,.5)}
.appicon svg{width:80%;height:80%}
.get{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:86px;height:48px;padding:0 18px;border-radius:24px;background:#FFD66B;color:#1A1300;font-size:19px;font-weight:900;text-decoration:none;border:0}
.get .ic{width:18px;height:18px}
.get.ghost{background:rgba(255,255,255,.12);color:#FFE7A3}
/* 섹션 */
.sec{margin-top:30px}
.sh{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;padding:0 18px;margin-bottom:12px}
.sh h3{font-size:25px;font-weight:900;letter-spacing:-.03em;line-height:1.2}
.sh p{font-size:16px;color:#9FB0D0;font-weight:600;margin-top:2px}
.sh a{flex:none;font-size:17px;font-weight:800;color:#FFD66B;text-decoration:none;display:flex;align-items:center}
.sh a .ic{width:18px;height:18px}
/* 이어하기 */
.cont{margin:0 18px;display:flex;align-items:center;gap:14px;padding:16px;border-radius:24px;background:linear-gradient(135deg,rgba(255,214,107,.16),rgba(255,214,107,.04));border:1.5px solid rgba(255,214,107,.35)}
.cont .appicon{width:64px;height:64px;border-radius:17px}
.cont .t{flex:1;min-width:0}
.cont small{font-size:15px;color:#FFD66B;font-weight:800}
.cont b{display:block;font-size:20px;line-height:1.25}
.cont .bar{height:8px;border-radius:4px;background:rgba(255,255,255,.12);margin-top:8px;overflow:hidden}
.cont .bar i{display:block;height:100%;width:40%;border-radius:4px;background:#FFD66B}
.cont .pct{font-size:14px;color:#C9D4EA;font-weight:600;margin-top:4px}
/* 순위 리스트 (스토어 차트형) */
.list{margin:0 18px;border-radius:26px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);padding:4px 14px}
.row{display:flex;align-items:center;gap:13px;padding:14px 0;border-bottom:1px solid rgba(255,255,255,.07)}
.row:last-child{border-bottom:0}
.row .n{width:22px;font-size:20px;font-weight:900;color:#7F92B8;text-align:center;flex:none}
.row .t{flex:1;min-width:0}
.row b{display:flex;align-items:center;gap:6px;font-size:21px;line-height:1.25;letter-spacing:-.02em;white-space:nowrap}
.row .bd{font-size:12px;font-weight:900;padding:2px 7px;border-radius:7px;background:#FF5A5F;color:#fff;letter-spacing:.02em}
.row .bd.pop{background:#3A7BEA}
.row .l{display:block;font-size:16px;color:#B8C5DE;font-weight:600;margin-top:1px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.row .appicon{width:64px;height:64px;border-radius:17px}
.row .get{min-width:76px;padding:0 14px}
.row .meta{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px;border-radius:9px;font-size:14px;font-weight:800;background:rgba(255,255,255,.08);color:#DDE5F5}
.chip .ic{width:15px;height:15px}
/* 미리보기 스트립 */
.strip{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:0 18px 4px;scrollbar-width:none}
.strip::-webkit-scrollbar{display:none}
.pv{flex:none;scroll-snap-align:start;width:150px}
.pv .im{width:150px;height:290px;border-radius:22px;overflow:hidden;border:1px solid rgba(255,255,255,.14);background:#0E1A38;box-shadow:0 10px 22px -12px rgba(0,0,0,.7)}
.pv img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.pv span{display:block;font-size:16px;font-weight:700;color:#DDE5F5;margin-top:8px;text-align:center}
/* 게임 상세 카드 (앱 페이지형) */
.card{margin:0 18px 18px;border-radius:28px;overflow:hidden;background:#13224A;border:1px solid rgba(255,255,255,.08)}
.card .hd{display:flex;align-items:center;gap:14px;padding:18px}
.card .hd .t{flex:1;min-width:0}
.card .hd b{display:block;font-size:24px;font-weight:900;letter-spacing:-.03em;line-height:1.2}
.card .hd small{display:block;font-size:16px;color:#AFC0DE;font-weight:600}
.card .stat{display:grid;grid-template-columns:repeat(3,1fr);margin:0 18px;padding:12px 0;border-top:1px solid rgba(255,255,255,.08);border-bottom:1px solid rgba(255,255,255,.08)}
.card .stat div{text-align:center;border-right:1px solid rgba(255,255,255,.08)}
.card .stat div:last-child{border-right:0}
.card .stat small{display:block;font-size:13px;color:#8FA2C8;font-weight:700}
.card .stat b{display:block;font-size:19px;font-weight:900;margin-top:2px}
.card .strip{padding:16px 18px 4px}
.card .pv,.card .pv .im{width:132px}
.card .pv .im{height:256px;border-radius:20px}
.card .desc{padding:12px 18px 20px;font-size:18px;color:#DCE4F4;line-height:1.6}
.card .how{display:grid;gap:8px;margin-top:12px}
.card .how div{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700;color:#F2F5FB}
.card .how i{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:15px;font-weight:900;color:#1A1300;background:#FFD66B}
/* 능력별 */
.abil{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:0 18px}
.ab{display:flex;align-items:center;gap:12px;padding:16px;border-radius:22px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);text-decoration:none;color:inherit}
.ab .appicon{width:52px;height:52px;border-radius:14px}
.ab b{display:block;font-size:20px;font-weight:900}
.ab small{display:block;font-size:15px;color:#AFC0DE;font-weight:600}
/* 앱 소개 */
.about{margin:0 18px;padding:22px 20px;border-radius:28px;background:linear-gradient(160deg,#1B3270,#13224A);border:1px solid rgba(255,255,255,.1)}
.about h3{font-size:24px;font-weight:900;letter-spacing:-.03em}
.about>p{font-size:18px;color:#D3DDF0;margin-top:8px;line-height:1.6}
.feat{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}
.feat div{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:18px;background:rgba(255,255,255,.07)}
.feat .ic{width:28px;height:28px;color:#FFD66B}
.feat b{font-size:18px;font-weight:900}
.feat small{font-size:15px;color:#B8C5DE;font-weight:600;line-height:1.4}
.steps{list-style:none;display:grid;gap:10px;margin-top:16px}
.steps li{display:flex;gap:12px;align-items:flex-start;padding:14px;border-radius:18px;background:rgba(0,0,0,.18)}
.steps li>b{flex:none;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:#FFD66B;color:#1A1300;font-size:18px;font-weight:900}
.steps strong{display:block;font-size:19px}
.steps span{font-size:16px;color:#C3CFE6;font-weight:600}
.call{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:16px;min-height:62px;border-radius:20px;background:#FFD66B;color:#1A1300;font-size:21px;font-weight:900;text-decoration:none}
.note{margin:22px 22px 0;font-size:14px;color:#7F92B8;line-height:1.6;text-align:center}
/* 탭바 */
.tabs{position:fixed;left:0;right:0;bottom:0;z-index:30;display:flex;justify-content:center;padding:8px 10px calc(env(safe-area-inset-bottom) + 8px);background:rgba(9,17,40,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid rgba(255,255,255,.08)}
.tabs nav{display:flex;width:100%;max-width:520px}
.tabs a{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 0;color:#8395BA;text-decoration:none;font-size:15px;font-weight:800}
.tabs a .ic{width:28px;height:28px}
.tabs a.on{color:#FFD66B}
`
function pageA(): string {
  const hero = games.map((x, k) => `
    <a class="hero" href="${x.g.path}" style="--c:${x.i.color}">
      <span class="bg" style="background:linear-gradient(150deg,${x.g.bg[0]} 0%,${x.g.bg[1]} 100%)"></span>
      <span class="phone"><img src="${shot(x.id, 1)}" alt="${x.i.name} 게임 화면" loading="${k ? 'lazy' : 'eager'}"></span>
      <span class="shade"></span>
      <span class="tx">
        <span class="kick">${k === 0 ? '오늘의 게임' : k === 1 ? '새로 나왔어요' : '추천 게임'}</span>
        <h2>${x.i.name}</h2>
        <p>${x.i.line}</p>
      </span>
      <span class="foot">${icon(x, 'h' + k)}<span style="flex:1;min-width:0"><b>${x.i.name}</b><small>${x.i.good} · ${x.g.time} · ${x.i.stage}</small></span><span class="get">${ic('play')}시작</span></span>
    </a>`).join('')
  const rows = games.map((x, k) => `
      <div class="row">
        <span class="n">${k + 1}</span>
        ${icon(x, 'r' + k)}
        <span class="t">
          <b>${x.i.name}${x.i.badge ? `<span class="bd${x.i.badge === '인기' ? ' pop' : ''}">${x.i.badge}</span>` : ''}</b>
          <span class="l">${x.i.line}</span>
          <span class="meta"><span class="chip">${x.i.good}</span><span class="chip">${ic('clock')}${x.g.time}</span></span>
        </span>
        <a class="get" href="${x.g.path}">시작</a>
      </div>`).join('')
  const detail = (x: G, k: number) => `
    <article class="card">
      <div class="hd">${icon(x, 'd' + k)}<span class="t"><b>${x.i.name}</b><small>${x.i.sub}</small></span><a class="get" href="${x.g.path}">${ic('play')}시작</a></div>
      <div class="stat"><div><small>훈련</small><b>${x.i.good}</b></div><div><small>한 판</small><b>${x.g.time}</b></div><div><small>단계</small><b>${x.i.stage}</b></div></div>
      <div class="strip">${x.i.shots.map((s, n) => `<figure class="pv"><div class="im"><img src="${shot(x.id, n + 1)}" alt="${s}" loading="lazy"></div><span>${s}</span></figure>`).join('')}</div>
      <div class="desc">${x.i.line}.<div class="how">${x.i.how.map((h, n) => `<div><i>${n + 1}</i>${h}</div>`).join('')}</div></div>
    </article>`
  const abil = games.map((x, k) => `<a class="ab" href="${x.g.path}">${icon(x, 'a' + k)}<span><b>${x.i.good}</b><small>${x.i.name}</small></span></a>`).join('')
  return head('트레이닝센터 — 시안 A (게임 스토어 · 다크)', cssA, '#0B1530') + `
<div class="wrap">
  <header class="top">
    <span class="mark">${logoArt('a')}</span>
    <span class="brand"><b>트레이닝센터</b><small>매일 10분 두뇌 운동</small></span>
    <span class="r"><span class="round" aria-label="도움말">${ic('help')}</span><span class="me" aria-label="내 정보">김</span></span>
  </header>
  <div class="seg" role="tablist"><button class="on">추천</button><button>기억력</button><button>관찰력</button><button>집중력</button><button>순발력</button><button>사고력</button></div>

  <section aria-label="오늘의 게임">
    <div class="car" data-car="hero">${hero}</div>
    <div class="dots" data-dots="hero">${games.map((_, k) => `<i${k ? '' : ' class="on"'}></i>`).join('')}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>이어서 하기</h3><p>어제 하던 게임이에요</p></div></div>
    <div class="cont">${icon(games[0], 'c')}<span class="t"><small>3장 · 카페</small><b>기억의 마을 12단계</b><span class="bar"><i></i></span><span class="pct">30단계 중 12단계 · 별 28개</span></span><a class="get" href="/games/memory">${ic('play')}계속</a></div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>인기 게임 순위</h3><p>이번 주 많이 한 게임</p></div><a href="#">전체 ${ic('chev')}</a></div>
    <div class="list">${rows}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>새 게임 · 숨은그림</h3><p>정겨운 그림 50장, 100단계</p></div></div>
    <div class="strip">${INFO.hidden.shots.map((s, n) => `<figure class="pv"><div class="im"><img src="${shot('hidden', n + 1)}" alt="${s}" loading="lazy"></div><span>${s}</span></figure>`).join('')}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>게임 자세히 보기</h3><p>화면을 미리 보고 골라 보세요</p></div></div>
    ${games.map(detail).join('')}
  </section>

  <section class="sec">
    <div class="sh"><div><h3>키우고 싶은 능력으로</h3><p>능력별로 골라 보세요</p></div></div>
    <div class="abil">${abil}</div>
  </section>

  <section class="sec">
    <div class="about">
      <h3>트레이닝센터는 어떤 앱인가요?</h3>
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
      <a class="call" href="/games/memory">${ic('play')}오늘의 게임 시작하기</a>
    </div>
    <p class="note">${NOTE}</p>
  </section>
</div>
<div class="tabs"><nav>
  <a class="on" href="#">${ic('today')}투데이</a><a href="#">${ic('game')}게임</a><a href="#">${ic('chart')}내 기록</a><a href="#">${ic('trophy')}순위</a>
</nav></div>` + JS + '</body></html>'
}

/* =====================================================================
 * 시안 B — 밝은 "투데이" 스토어형
 * ===================================================================== */
const cssB = `
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html{background:#F2F3F7}
body{background:#F2F3F7;color:#16181D;font-family:'Pretendard',-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;font-size:18px;line-height:1.5;word-break:keep-all}
.wrap{max-width:520px;margin:0 auto;padding-bottom:calc(env(safe-area-inset-bottom) + 112px)}
.ic{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round;flex:none}
.top{display:flex;align-items:flex-end;gap:12px;padding:calc(env(safe-area-inset-top) + 18px) 20px 6px}
.top .d{font-size:16px;font-weight:800;color:#7A808C;letter-spacing:.01em}
.top h1{font-size:36px;font-weight:900;letter-spacing:-.045em;line-height:1.1;display:flex;align-items:center;gap:10px}
.top h1 .mark{width:42px;height:42px;border-radius:12px;background:#fff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(20,30,60,.1)}
.top h1 .mark svg{width:32px;height:32px}
.me{margin-left:auto;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,#4F8DF7,#2B5FD9);color:#fff;font-weight:900;font-size:19px;box-shadow:0 4px 10px -4px rgba(43,95,217,.6)}
.hello{margin:4px 20px 0;font-size:18px;color:#4A505C;font-weight:600}
.hello b{color:#16181D}
/* 투데이 큰 카드 */
.story{position:relative;display:block;margin:18px 20px 0;height:470px;border-radius:30px;overflow:hidden;color:#fff;text-decoration:none;box-shadow:0 22px 40px -22px rgba(20,30,60,.55)}
.story .bg{position:absolute;inset:0}
.story .ph{position:absolute;left:50%;top:150px;width:190px;height:380px;margin-left:-95px;border-radius:32px;overflow:hidden;border:6px solid #fff;box-shadow:0 24px 50px -12px rgba(0,0,0,.45)}
.story .ph2{left:auto;right:-36px;margin:0;top:175px;width:150px;height:300px;transform:rotate(8deg);opacity:.95}
.story .ph3{left:-36px;margin:0;top:175px;width:150px;height:300px;transform:rotate(-8deg);opacity:.95}
.story .ph img{width:100%;height:100%;object-fit:cover;object-position:top}
.story .tx{position:absolute;left:22px;right:22px;top:22px}
.story .k{font-size:16px;font-weight:800;opacity:.9;letter-spacing:.02em}
.story h2{font-size:32px;line-height:1.2;font-weight:900;letter-spacing:-.04em;margin-top:4px;text-shadow:0 2px 12px rgba(0,0,0,.18)}
.story .ft{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:12px;padding:16px 18px;background:rgba(255,255,255,.92);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#16181D}
.story .ft .appicon{width:58px;height:58px;border-radius:15px}
.story .ft b{display:block;font-size:20px;line-height:1.2}
.story .ft small{display:block;font-size:15px;color:#6A707C;font-weight:600}
.appicon{display:grid;place-items:center;flex:none;width:76px;height:76px;border-radius:21px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(0,0,0,.06),0 6px 14px -8px rgba(20,30,60,.5)}
.appicon svg{width:80%;height:80%}
.get{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:88px;height:48px;padding:0 18px;border-radius:24px;background:#EAF1FF;color:#1F5AD8;font-size:19px;font-weight:900;text-decoration:none}
.get.solid{background:#1F5AD8;color:#fff}
.get .ic{width:18px;height:18px}
/* 섹션 */
.sec{margin-top:34px}
.sh{display:flex;align-items:flex-end;justify-content:space-between;padding:0 20px 12px;border-top:1px solid #DFE2EA;padding-top:18px;margin:0 0 2px}
.sh h3{font-size:25px;font-weight:900;letter-spacing:-.035em;line-height:1.2}
.sh p{font-size:16px;color:#7A808C;font-weight:600;margin-top:2px}
.sh a{flex:none;font-size:17px;font-weight:800;color:#1F5AD8;text-decoration:none}
/* 칩 */
.chips{display:flex;gap:8px;overflow-x:auto;padding:0 20px 14px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chips button{flex:none;height:46px;padding:0 18px;border-radius:23px;border:1.5px solid #DADDE6;background:#fff;font:inherit;font-size:17px;font-weight:800;color:#3A404C}
.chips button.on{background:#16181D;border-color:#16181D;color:#fff}
/* 게임 리스트 (가로 페이징 3줄 묶음 대신 세로 큰 행) */
.list{margin:0 20px;border-radius:26px;background:#fff;padding:2px 16px;box-shadow:0 2px 12px rgba(20,30,60,.05)}
.row{display:flex;align-items:center;gap:14px;padding:15px 0;border-bottom:1px solid #EEF0F4}
.row:last-child{border-bottom:0}
.row .t{flex:1;min-width:0}
.row b{display:flex;align-items:center;gap:6px;font-size:21px;letter-spacing:-.02em;line-height:1.25}
.row .bd{font-size:12px;font-weight:900;padding:2px 7px;border-radius:7px;background:#FF6B2C;color:#fff}
.row .bd.pop{background:#1F5AD8}
.row .l{display:block;font-size:16px;color:#5E6470;font-weight:600;line-height:1.4;margin-top:1px}
.row .m{display:block;font-size:14px;color:#8A909C;font-weight:700;margin-top:4px}
.row .appicon{width:64px;height:64px;border-radius:17px}
.row .get{min-width:76px;padding:0 14px}
.row b{white-space:nowrap}
/* 미니 투데이 카드 (가로) */
.car{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 20px 8px;scrollbar-width:none}
.car::-webkit-scrollbar{display:none}
.mini{flex:0 0 82%;scroll-snap-align:center;border-radius:26px;overflow:hidden;background:#fff;text-decoration:none;color:inherit;box-shadow:0 10px 24px -16px rgba(20,30,60,.5)}
.mini .im{position:relative;height:200px;overflow:hidden}
.mini .im img{position:absolute;left:50%;top:22px;width:150px;margin-left:-75px;border-radius:20px;border:4px solid #fff;box-shadow:0 14px 30px -10px rgba(0,0,0,.4)}
.mini .im .lab{position:absolute;left:16px;top:14px;font-size:15px;font-weight:900;color:#fff;background:rgba(0,0,0,.22);padding:3px 10px;border-radius:9px}
.mini .bt{display:flex;align-items:center;gap:12px;padding:14px 16px}
.mini .bt .appicon{width:52px;height:52px;border-radius:14px}
.mini .bt b{display:block;font-size:19px;line-height:1.2}
.mini .bt small{display:block;font-size:15px;color:#6A707C;font-weight:600}
.dots{display:flex;justify-content:center;gap:7px;padding:6px 0 0}
.dots i{width:8px;height:8px;border-radius:4px;background:#CDD2DC;transition:.2s}
.dots i.on{width:24px;background:#1F5AD8}
/* 상세 (앱 페이지 미리보기) */
.app{margin:0 20px;border-radius:30px;background:#fff;overflow:hidden;box-shadow:0 2px 14px rgba(20,30,60,.06)}
.app .hd{display:flex;gap:16px;padding:20px}
.app .hd .appicon{width:96px;height:96px;border-radius:26px}
.app .hd .t{flex:1;min-width:0;display:flex;flex-direction:column}
.app .hd b{font-size:26px;font-weight:900;letter-spacing:-.035em;line-height:1.15}
.app .hd small{font-size:16px;color:#6A707C;font-weight:600}
.app .hd .get{margin-top:auto;align-self:flex-start}
.app .info{display:flex;overflow-x:auto;scrollbar-width:none;border-top:1px solid #EEF0F4;border-bottom:1px solid #EEF0F4;margin:0 20px}
.app .info div{flex:1 0 25%;text-align:center;padding:12px 4px;border-right:1px solid #EEF0F4}
.app .info div:last-child{border-right:0}
.app .info small{display:block;font-size:13px;font-weight:800;color:#8A909C}
.app .info b{display:block;font-size:20px;font-weight:900;margin:2px 0 0}
.app .info span{display:block;font-size:13px;color:#8A909C;font-weight:600}
.app .shots{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:18px 20px 6px;scrollbar-width:none}
.app .shots::-webkit-scrollbar{display:none}
.app .shots figure{flex:none;scroll-snap-align:start;width:150px}
.app .shots img{display:block;width:150px;height:290px;object-fit:cover;object-position:top;border-radius:22px;border:1px solid #E3E6ED}
.app .shots figcaption{font-size:15px;font-weight:700;color:#4A505C;text-align:center;margin-top:7px}
.app .ds{padding:12px 20px 22px}
.app .ds p{font-size:18px;color:#2C313B;line-height:1.65}
.app .ds h4{font-size:19px;font-weight:900;margin:16px 0 8px}
.app .ds ol{list-style:none;display:grid;gap:8px}
.app .ds li{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700;padding:12px 14px;border-radius:16px;background:#F4F6FA}
.app .ds li i{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:15px;font-weight:900;color:#fff;background:#1F5AD8}
/* 능력 타일 */
.abil{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;padding:0 20px}
.ab{position:relative;height:118px;border-radius:24px;padding:16px;color:#fff;text-decoration:none;overflow:hidden}
.ab b{font-size:22px;font-weight:900;display:block}
.ab small{font-size:15px;font-weight:700;opacity:.92}
.ab svg{position:absolute;right:-12px;bottom:-14px;width:84px;height:84px;opacity:.95}
/* 소개 */
.about{margin:0 20px;padding:24px 20px;border-radius:30px;background:#fff;box-shadow:0 2px 14px rgba(20,30,60,.06)}
.about .lg{display:flex;align-items:center;gap:14px}
.about .lg .mk{width:68px;height:68px;border-radius:20px;background:linear-gradient(145deg,#1C2E5C,#0F1D40);display:grid;place-items:center}
.about .lg .mk svg{width:52px;height:52px}
.about .lg b{display:block;font-size:24px;font-weight:900;letter-spacing:-.03em}
.about .lg small{display:block;font-size:16px;color:#6A707C;font-weight:600}
.about>p{font-size:18px;color:#2C313B;line-height:1.65;margin-top:14px}
.feat{display:grid;gap:2px;margin-top:14px;border-radius:20px;overflow:hidden}
.feat div{display:flex;align-items:center;gap:14px;padding:14px 16px;background:#F4F6FA}
.feat .ic{width:30px;height:30px;color:#1F5AD8}
.feat b{display:block;font-size:18px;font-weight:900}
.feat small{display:block;font-size:15px;color:#5E6470;font-weight:600}
.steps{list-style:none;display:flex;gap:10px;margin-top:16px}
.steps li{flex:1;text-align:center;padding:14px 8px;border-radius:18px;background:#EAF1FF}
.steps li>b{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;margin:0 auto 6px;background:#1F5AD8;color:#fff;font-size:17px;font-weight:900}
.steps strong{display:block;font-size:17px;line-height:1.3}
.steps span{display:block;font-size:14px;color:#4A505C;font-weight:600;margin-top:2px}
.call{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:16px;min-height:62px;border-radius:20px;background:#1F5AD8;color:#fff;font-size:21px;font-weight:900;text-decoration:none;box-shadow:0 8px 18px -8px rgba(31,90,216,.7)}
.note{margin:20px 24px 0;font-size:14px;color:#8A909C;line-height:1.6;text-align:center}
/* 탭바 */
.tabs{position:fixed;left:0;right:0;bottom:0;z-index:30;display:flex;justify-content:center;padding:8px 10px calc(env(safe-area-inset-bottom) + 8px);background:rgba(250,250,252,.94);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-top:1px solid #E1E4EB}
.tabs nav{display:flex;width:100%;max-width:520px}
.tabs a{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 0;color:#8A909C;text-decoration:none;font-size:15px;font-weight:800}
.tabs a .ic{width:28px;height:28px}
.tabs a.on{color:#1F5AD8}
`
function pageB(): string {
  const today = new Date('2026-12-12T09:00:00+09:00')
  const dstr = `${today.getMonth() + 1}월 ${today.getDate()}일 ${'일월화수목금토'[today.getDay()]}요일`
  const h = games.find((x) => x.id === 'hidden')!
  const rows = games.map((x, k) => `
      <div class="row">${icon(x, 'r' + k)}
        <span class="t"><b>${x.i.name}${x.i.badge ? `<span class="bd${x.i.badge === '인기' ? ' pop' : ''}">${x.i.badge}</span>` : ''}</b>
        <span class="l">${x.i.line}</span><span class="m">${x.i.good} · ${x.g.time} · ${x.i.stage}</span></span>
        <a class="get" href="${x.g.path}">시작</a>
      </div>`).join('')
  const minis = games.filter((x) => x.id !== 'hidden').map((x, k) => `
      <a class="mini" href="${x.g.path}">
        <div class="im" style="background:linear-gradient(150deg,${x.g.bg[0]},${x.g.bg[1]})"><span class="lab">${x.i.good} 훈련</span><img src="${shot(x.id, 1)}" alt="${x.i.name} 화면" loading="lazy"></div>
        <div class="bt">${icon(x, 'm' + k)}<span style="flex:1;min-width:0"><b>${x.i.name}</b><small>${x.i.sub}</small></span><span class="get">시작</span></div>
      </a>`).join('')
  const m = games.find((x) => x.id === 'memory')!
  const abilBg: Record<string, string> = { memory: '#3A7BEA,#2453B8', hidden: '#FF9A4D,#D9661E', bubble: '#22B3E0,#0B6FA8', stroop: '#8B66EA,#5B3BC4' }
  const abil = games.filter((x) => abilBg[x.id]).map((x, k) => `<a class="ab" href="${x.g.path}" style="background:linear-gradient(145deg,${abilBg[x.id]})"><b>${x.i.good}</b><small>${x.i.name}</small>${gameArt(x.id, 'ab' + k)}</a>`).join('')
  return head('트레이닝센터 — 시안 B (투데이 스토어 · 밝은)', cssB, '#F2F3F7') + `
<div class="wrap">
  <header class="top">
    <div><div class="d">${dstr}</div><h1><span class="mark">${logoArt('b')}</span>트레이닝센터</h1></div>
    <span class="me" aria-label="내 정보">김</span>
  </header>
  <p class="hello"><b>김영희 님</b>, 오늘도 두뇌 운동 10분 해 볼까요?</p>

  <a class="story" href="${h.g.path}">
    <span class="bg" style="background:linear-gradient(160deg,#FFB271 0%,#F07F35 55%,#C35A1C 100%)"></span>
    <span class="ph ph3"><img src="${shot('hidden', 3)}" alt=""></span>
    <span class="ph ph2"><img src="${shot('hidden', 2)}" alt=""></span>
    <span class="ph"><img src="${shot('hidden', 1)}" alt="숨은그림 게임 화면"></span>
    <span class="tx"><span class="k">오늘의 게임 · 새로 나왔어요</span><h2>그림 속 다른 곳,<br>몇 곳이나 찾을까요?</h2></span>
    <span class="ft">${icon(h, 'st')}<span style="flex:1;min-width:0"><b>숨은그림</b><small>관찰력 · ${h.g.time} · 100단계</small></span><span class="get solid">${ic('play')}시작</span></span>
  </a>

  <section class="sec">
    <div class="sh"><div><h3>모든 게임</h3><p>누르면 바로 시작해요 · 모두 무료</p></div></div>
    <div class="chips"><button class="on">전체</button><button>기억력</button><button>관찰력</button><button>집중력</button><button>순발력</button><button>사고력</button></div>
    <div class="list">${rows}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>이런 게임은 어떠세요?</h3><p>옆으로 넘겨 보세요</p></div></div>
    <div class="car" data-car="mini">${minis}</div>
    <div class="dots" data-dots="mini">${games.filter((x) => x.id !== 'hidden').map((_, k) => `<i${k ? '' : ' class="on"'}></i>`).join('')}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>이번 주 인기 게임</h3><p>게임 화면을 미리 볼 수 있어요</p></div></div>
    <article class="app">
      <div class="hd">${icon(m, 'ap', 'appicon')}<span class="t"><b>${m.i.name}</b><small>${m.i.sub}</small><a class="get solid" href="${m.g.path}">${ic('play')}시작하기</a></span></div>
      <div class="info">
        <div><small>훈련</small><b>${m.i.good}</b><span>보고 기억하기</span></div>
        <div><small>한 판</small><b>${m.g.time}</b><span>천천히 가능</span></div>
        <div><small>단계</small><b>30</b><span>10장 마을</span></div>
        <div><small>가격</small><b>무료</b><span>설치 없음</span></div>
      </div>
      <div class="shots">${m.i.shots.map((s, n) => `<figure><img src="${shot('memory', n + 1)}" alt="${s}" loading="lazy"><figcaption>${s}</figcaption></figure>`).join('')}</div>
      <div class="ds">
        <p>집, 카페, 마트, 공원… 마을 곳곳을 돌며 <b>일상 속 기억</b>을 연습해요. 잠깐 보여 준 물건과 길을 기억했다가 눌러서 답하면 돼요.</p>
        <h4>이렇게 해요</h4>
        <ol>${m.i.how.map((t, n) => `<li><i>${n + 1}</i>${t}</li>`).join('')}</ol>
      </div>
    </article>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>능력별로 고르기</h3><p>키우고 싶은 능력을 눌러 보세요</p></div></div>
    <div class="abil">${abil}</div>
  </section>

  <section class="sec">
    <div class="sh"><div><h3>앱 소개</h3></div></div>
    <div class="about">
      <div class="lg"><span class="mk">${logoArt('b2')}</span><span><b>트레이닝센터</b><small>두뇌 게임 모음 · 5가지 게임</small></span></div>
      <p>트레이닝센터는 <b>기억력·관찰력·집중력·순발력·사고력</b>을 게임으로 즐겁게 연습하는 곳이에요. 앱을 설치하지 않아도 되고, 누르기만 하면 바로 시작해요.</p>
      <div class="feat">
        <div>${ic('free')}<span><b>무료 · 설치 없음</b><small>휴대폰에서 바로 열려요</small></span></div>
        <div>${ic('text')}<span><b>큰 글씨 · 큰 버튼</b><small>눈이 편하고 누르기 쉬워요</small></span></div>
        <div>${ic('clock')}<span><b>내 속도대로</b><small>시간 제한 없는 게임이 많아요</small></span></div>
        <div>${ic('chart')}<span><b>매일 기록</b><small>별과 점수로 변화를 확인해요</small></span></div>
      </div>
      <ol class="steps">
        <li><b>1</b><strong>고르기</strong><span>게임을 눌러요</span></li>
        <li><b>2</b><strong>톡톡</strong><span>설명대로 눌러요</span></li>
        <li><b>3</b><strong>별 모으기</strong><span>다음 단계가 열려요</span></li>
      </ol>
      <a class="call" href="${h.g.path}">${ic('play')}오늘의 게임 시작하기</a>
    </div>
    <p class="note">${NOTE}</p>
  </section>
</div>
<div class="tabs"><nav>
  <a class="on" href="#">${ic('today')}투데이</a><a href="#">${ic('game')}게임</a><a href="#">${ic('chart')}내 기록</a><a href="#">${ic('trophy')}순위</a>
</nav></div>` + JS + '</body></html>'
}

writeFileSync('public/mockups/store-a.html', pageA())
writeFileSync('public/mockups/store-b.html', pageB())
console.log('ok store-a/b')
