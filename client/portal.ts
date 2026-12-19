// 입장권이 주소에서 지워지기 전에 최초 진입 경로를 확인한다.
if (window.top === window && location.hostname === 'training.ilovebrain.kr' && !location.hash &&
    location.pathname === '/' && !location.search) {
  const entryScript = document.createElement('script')
  entryScript.async = true
  entryScript.src = '/static/obw-entry.js?v=1'
  document.head.appendChild(entryScript)
}

import { bindLink,linkHtml,type LinkState } from './identity'
import { boardHtml, leaders, historyPanel, savedRivals } from './ranking'
import { portalRewards } from './reward-panel'
import { mountPayouts } from './payouts'
import { renderReport } from './report'
import type { TrainingReport } from '../src/server/report'
import { personalKey, readSave } from './storage'
/**
 * 트레이닝센터 메인 (앱스토어형 시안 A) — client behaviour.
 * Shares the guest account and saved game with BLOCK FLOW (same origin,
 * same IndexedDB store), so "continue" and rankings work across pages.
 */
import { api } from './net'
import { trainingSession, hostKind, notifyApp, worldLogin } from './member'
import { avatarHtml, esc, faceHtml } from './avatar'
import { levelFromXp, tierFor } from '../src/engine/progression'
import { gameArt } from '../src/portal/art'
import { type GameInfo } from '../src/portal/games'
import { shotUrl, type StoreInfo } from '../src/portal/store'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const fmt = (n: number) => (n || 0).toLocaleString('ko-KR')
const GAMES: GameInfo[] = JSON.parse($('games-data').textContent || '[]')
const STORE: Record<string, StoreInfo> = JSON.parse($('store-data')?.textContent || '{}')
const nameOf = (id: string) => STORE[id]?.name || GAMES.find((g) => g.id === id)?.ko || id
const iconHtml = (g: GameInfo, uid: string) => `<span class="appicon" style="background:linear-gradient(145deg,${g.bg[0]},${g.bg[1]})">${gameArt(g.id, uid)}</span>`

type Tab = 'home' | 'games' | 'ranking' | 'me'
let token: string | null = null
let profile: any = null
let currentTab: Tab = 'home'

/* ------------------------------------------------------------------ toast */
let toastTimer = 0
window.addEventListener('training-link-notice',event=>{
  if((event as CustomEvent).detail==='merged')toast('이전 훈련 기록을 통합했어요','내 기록에서 확인해 주세요.','ok')
  else toast('이전 기록을 확인하지 못했어요. 월드에서 다시 입장해 주세요.')
})
function toast(msg: string, sub = '', kind: '' | 'ok' = '') {
  const t = $('toast')
  t.className = 'toast' + (kind ? ' ' + kind : '')
  t.innerHTML = kind
    ? `<span class="tt-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg></span><span class="tt-tx"><b>${esc(msg)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="tt-ok">확인</span>`
    : esc(msg)
  requestAnimationFrame(() => t.classList.add('show'))
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => t.classList.remove('show'), kind ? 3500 : 2200)
}
/** 알림 확인 카드는 누르면 바로 닫힘 */
document.addEventListener('click', (e) => {
  const t = $('toast')
  if (t?.classList.contains('ok') && t.classList.contains('show') && (e.target as HTMLElement).closest('#toast')) {
    clearTimeout(toastTimer)
    t.classList.remove('show')
  }
})

/* ------------------------------------------------------------------- auth */
async function ensureAuth() {
  const session=await trainingSession()
  if(!session)return
  token=session.token
  profile=session.user
}

/* ------------------------------------------------------------------- tabs */
function refreshRewards(){
  if(!profile)return
  portalRewards($('cr-home'),GAMES,nameOf,(id,uid)=>iconHtml(GAMES.find(g=>g.id===id)!,uid))
}
function showTab(tab: Tab, push = true, detail = false) {
  if(tab==='home')refreshRewards()
  currentTab = tab
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => p.classList.toggle('is-active', p.id === 'tab-' + tab))
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab))
  window.scrollTo({ top: 0 })
  if (push) history.replaceState(history.state, '', tab === 'home' ? location.pathname : '#' + tab)
  if (tab === 'ranking') loadRanking()
  if (tab === 'me') void loadMe(detail)
  if (tab === 'home') (window as any).__bannerJump?.()
}

/* -------------------------------------------------------------- carousel */
/** 상단 배너: 처음 순서는 서버 HTML 직후 인라인 스크립트가 섞고,
 *  앱이 열려 있는 동안에도 몇 초마다 무작위 배너로 넘어간다 (2026-12-14 대표님 요청).
 *  손가락으로 만지는 중·상세 창이 열린 동안·다른 탭/화면에 있을 때는 멈춘다. */
const AUTO_MS = 5000
const HOLD_MS = 9000
function initCarousel() {
  const car = $('carousel')
  const dots = [...document.querySelectorAll<HTMLButtonElement>('[data-dot]')]
  const slides = [...car.querySelectorAll<HTMLElement>('.slide')]
  if (!slides.length) return
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  let cur = 0
  let holdUntil = 0
  let raf = 0
  const leftOf = (i: number) => slides[i].offsetLeft - (car.clientWidth - slides[i].offsetWidth) / 2
  const go = (i: number, smooth = true) => car.scrollTo({ left: leftOf(i), behavior: smooth && !reduce ? 'smooth' : 'auto' })
  const pickRandom = () => {
    if (slides.length < 2) return 0
    let n = cur
    while (n === cur) n = Math.floor(Math.random() * slides.length)
    return n
  }
  car.addEventListener('scroll', () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      const mid = car.scrollLeft + car.clientWidth / 2
      let best = 0
      let bestD = Infinity
      slides.forEach((s, i) => {
        const d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - mid)
        if (d < bestD) { bestD = d; best = i }
      })
      cur = best
      dots.forEach((d, i) => d.classList.toggle('on', i === best))
    })
  }, { passive: true })
  // 사람이 만지면 잠시 멈춤
  const hold = () => { holdUntil = Date.now() + HOLD_MS }
  ;['pointerdown', 'touchstart', 'wheel', 'focusin'].forEach((ev) => car.addEventListener(ev, hold, { passive: true }))
  dots.forEach((d, i) => d.addEventListener('click', () => { hold(); go(i) }))
  // 넘어갈 배너 그림을 미리 받아 두기 (가로로 숨은 그림은 lazy 라 늦게 뜸)
  const warm = () => car.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((m) => (m.loading = 'eager'))
  'requestIdleCallback' in window ? (window as any).requestIdleCallback(warm, { timeout: 2500 }) : setTimeout(warm, 1500)
  const paused = () =>
    document.hidden || currentTab !== 'home' || !$('game-sheet').hidden || Date.now() < holdUntil ||
    car.getBoundingClientRect().bottom < 80 // 배너가 화면 위로 지나가 안 보일 때
  setInterval(() => { if (!paused()) go(pickRandom()) }, AUTO_MS)
  // 앱으로 돌아오거나 투데이 탭으로 돌아오면 바로 다른 배너로
  const jump = () => { if (!document.hidden) { go(pickRandom(), false); hold(); holdUntil = Date.now() + 2500 } }
  document.addEventListener('visibilitychange', jump)
  window.addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted) jump() })
  ;(window as any).__bannerJump = jump
}

/* ------------------------------------------------------- filter & search */
let filterAbility = 'all'
function applyFilter() {
  const q = ($('game-search') as HTMLInputElement).value.trim().toLowerCase()
  let shown = 0
  document.querySelectorAll<HTMLElement>('#game-list .row').forEach((r) => {
    const okA = filterAbility === 'all' || (r.dataset.ab || '').split(' ').includes(filterAbility)
    const okQ = !q || (r.dataset.search || '').includes(q)
    r.hidden = !(okA && okQ)
    if (!r.hidden) shown++
  })
  $('game-empty').hidden = shown > 0
  document.querySelectorAll<HTMLElement>('[data-filter]').forEach((c) => c.classList.toggle('on', c.dataset.filter === filterAbility))
}

function filterBy(ability: string) {
  filterAbility = ability
  ;($('game-search') as HTMLInputElement).value = ''
  showTab('games')
  applyFilter()
}

/* ---------------------------------------------------------- detail sheet */
function openSheet(id: string) {
  const g = GAMES.find((x) => x.id === id)
  if (!g) return
  const live = g.status === 'live'
  const st = STORE[id]
  const best = id === 'blockflow' ? Math.max(profile?.bestScore || 0, localBest()) : 0
  const play = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/></svg>'
  $('sheet-body').innerHTML = `
    <div class="d-hd">${iconHtml(g, 'dt')}<div><h2 id="sheet-title" class="d-title">${esc(nameOf(id))}</h2><p class="d-sub">${esc(st?.sub || g.tagline)}</p></div></div>
    <div class="c-stat"><div><small>훈련</small><b>${esc(st?.good || '-')}</b></div><div><small>한 판</small><b>${esc(g.time)}</b></div><div><small>단계</small><b>${esc(st?.stage || '-')}</b></div></div>
    ${st?.shots.length ? `<div class="strip">${st.shots.map((t, n) => `<figure class="pv"><div class="im"><img src="${shotUrl(id, n + 1)}" alt="${esc(t)}" loading="lazy"></div><figcaption>${esc(t)}</figcaption></figure>`).join('')}</div>` : ''}
    <p class="d-desc">${esc(g.desc)}</p>
    ${g.howTo.length ? `<h3 class="d-h">하는 방법</h3><ol class="how">${g.howTo.map((s, n) => `<li><i>${n + 1}</i>${esc(s)}</li>`).join('')}</ol>` : ''}
    ${g.features.length ? `<h3 class="d-h">이런 게 있어요</h3><ul class="d-feats">${g.features.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${best > 0 ? `<p class="d-best">내 최고 기록 <b>${fmt(best)}</b></p>` : ''}
    <div class="d-actions">
      ${id === 'gate' && live
        ? `<button class="btn-primary" type="button" id="gate-go">${play}여행 떠나기</button><p class="d-soon" id="gate-note">원브레인월드 회원으로 들어가요. 새 창 없이 바로 이동해요.</p>`
        : live
        ? `${hasSave(id) ? `<a class="btn-primary" href="${g.path}?resume=1">${play}이어서 하기</a><a class="btn-secondary" href="${g.path}">훈련 처음 화면으로</a>` : `<a class="btn-primary" href="${g.path}">${play}훈련 시작</a>`}`
        : `<button class="btn-secondary" type="button" id="notify-btn">나오면 알려 주세요</button><p class="d-soon">준비 중인 훈련이에요.</p>`}
    </div>`
  $('notify-btn')?.addEventListener('click', () => saveNotify(id))
  $('gate-go')?.addEventListener('click', () => void goGate())
  if (notifyList().has(id) && $('notify-btn')) $('notify-btn').textContent = '알림 신청됨 · 나오면 알려 드려요'
  $('sheet-backdrop').hidden = false
  $('game-sheet').hidden = false
  requestAnimationFrame(() => {
    $('sheet-backdrop').classList.add('show')
    $('game-sheet').classList.add('show')
  })
  $('sheet-close').focus({ preventScroll: true })
}

function closeSheet() {
  $('sheet-backdrop').classList.remove('show')
  $('game-sheet').classList.remove('show')
  setTimeout(() => {
    $('sheet-backdrop').hidden = true
    $('game-sheet').hidden = true
  }, 240)
}

/** 준비 중 훈련 「나오면 알려 주세요」 */
/** 받침 있으면 a(이), 없으면 b(가) */
const josa = (w: string, a: string, b: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00
  return c >= 0 && c <= 11171 && c % 28 ? a : b
}
function notifyList(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem('bt:notify') || '[]')
    if (Array.isArray(ids)) return new Set(ids.filter(id => typeof id === 'string'))
  } catch { /* A preference must never block sign-in. */ }
  return new Set()
}
function saveNotify(id: string) {
  const list = notifyList()
  const already = list.has(id)
  list.add(id)
  try {
    localStorage.setItem('bt:notify', JSON.stringify([...list]))
  } catch {
    toast('저장할 수 없어요', '브라우저의 저장 공간을 확인해 주세요')
    return
  }
  markNotified()
  toast(already ? '이미 알림을 신청했어요' : '알림 신청 완료', `${nameOf(id)}${josa(nameOf(id), '이', '가')} 나오면 바로 알려 드릴게요`, 'ok')
}
/** 알림 신청한 훈련의 버튼을 「신청됨」으로 */
function markNotified() {
  const list = notifyList()
  document.querySelectorAll<HTMLElement>('[data-notify]').forEach((b) => {
    if (!list.has(b.dataset.notify!) || b.classList.contains('done')) return
    b.classList.add('done')
    b.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>신청됨'
  })
}

/* --------------------------------------------------- continue (saved game) */
let save: any = null
function hasSave(id: string) {
  return id === 'blockflow' && !!save && !save.state?.over
}
function localBest(): number {
  try {
    const b = JSON.parse(localStorage.getItem('bt:' + personalKey('localBest',profile?.id)) || '{}')
    return Math.max(0, ...Object.values(b).map(Number))
  } catch {
    return 0
  }
}

async function renderContinue() {
  save = await readSave<any>(profile?.id)
  const card = $('continue-card')
  if (!save || save.state?.over) {
    card.hidden = true
    document.querySelectorAll<HTMLElement>('[data-resume]').forEach((e) => (e.hidden = true))
    return
  }
  const mode = save.mode === 'daily' ? '데일리 챌린지' : save.mode === 'practice' ? '연습' : 'FLOW'
  const bf = GAMES.find((g) => g.id === 'blockflow')!
  card.innerHTML = `
    <div class="sh"><div><h2>이어서 하기</h2><p>하던 훈련을 이어서 해요</p></div></div>
    <a class="cont continue-link" href="/games/block-flow?resume=1">
      ${iconHtml(bf, 'ct')}
      <span class="cont-t"><small>${mode}</small><b>${esc(nameOf('blockflow'))}</b><span>${fmt(save.state.score)}점에서 계속</span></span>
      <span class="get">계속</span>
    </a>`
  card.hidden = false
  document.querySelectorAll<HTMLElement>('[data-resume="blockflow"]').forEach((e) => {
    e.textContent = '하던 중'
    e.hidden = false
  })
}

/* ---------------------------------------------------------------- ranking */
let rankPeriod = 'week'
let rankGame = document.querySelector<HTMLElement>('[data-rank-game].on')?.dataset.rankGame || 'overall'
let rankRequest = 0
async function loadRanking() {
  const request = ++rankRequest
  const body = $('rank-body')
  if (!token) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 순위를 볼 수 있어요.</p>'
    return
  }
  body.innerHTML = '<div class="loading"><span class="spinner"></span></div>'
  try {
    const stroop = rankGame === 'stroop'
    const memory = rankGame === 'memory'
    const bubble = rankGame === 'bubble'
    const hidden = rankGame === 'hidden'
    const overall = rankGame === 'overall'
    const daily = memory || bubble
    if ((stroop || hidden || overall) && rankPeriod === 'challenge') rankPeriod = 'week'
    document.querySelectorAll<HTMLElement>('[data-period]').forEach((x) => {
      x.classList.toggle('on', x.dataset.period === rankPeriod)
      x.hidden = (stroop || hidden || overall) && x.dataset.period === 'challenge'
      if (x.dataset.period === 'challenge') x.textContent = memory ? '오늘의 기억' : bubble ? '오늘의 바다' : '챌린지'
    })
    const q = daily ? `?period=${rankPeriod === 'challenge' ? 'daily' : rankPeriod}` : rankPeriod === 'challenge' ? '?mode=daily' : `?period=${rankPeriod}`
    const url = (overall ? '/rankings/overall' : stroop ? '/stroop/rankings' : hidden ? '/hidden/rankings' : memory ? '/memory/rankings' : bubble ? '/bubble/rankings' : '/rankings') + q
    const d = await api<any>(url + "&rivals=" + savedRivals(profile?.id).join(","))
    if (currentTab !== 'ranking' || request !== rankRequest) return
    const note = overall ? '전체 훈련 점수의 합' : rankPeriod === 'challenge' ?
      esc(d.key) + ' · ' + (memory ? '오늘의 기억' : bubble ? '오늘의 바다' : '데일리 챌린지') :
      stroop || daily || hidden ? '단계별 최고 점수의 합' : '한 번의 훈련 최고 점수'
    body.innerHTML = boardHtml(d,rankGame,note,nameOf) +
      (overall && d.me?.breakdown ? breakdownHtml(d.me.breakdown) : '') + creditInfoHtml(rankGame)
    leaders(body,d,url,profile?.id)
    if(overall) void historyPanel(body,d)
  } catch {
    if (request !== rankRequest) return
    body.innerHTML = '<p class="empty">순위를 불러오지 못했어요. 잠시 후 다시 해 주세요.</p>'
  }
}


/** 종합 순위: 내 점수가 훈련별로 얼마씩 합쳐졌는지 */
function breakdownHtml(bd: Record<string, number>): string {
  const ids = ['memory', 'hidden', 'bubble', 'stroop', 'blockflow']
  return `<div class="rk-break"><h4>내 점수 구성</h4>${ids.map((id) => `<div class="${bd[id] ? '' : 'zero'}"><span>${esc(nameOf(id))}</span><b>${bd[id] ? fmt(bd[id]) : '-'}</b></div>`).join('')}</div>`
}

/** 훈련별 크레딧을 받을 수 있는 경우 (서버 규칙: src/server/config.ts · src/engine/progression.ts) */
const CREDIT_INFO: Record<string, { title: string; items: string[] }> = {
  overall: {
    title: '크레딧은 이렇게 받아요',
    items: [
      '종합 순위는 훈련별 점수를 더한 순위예요. 종합 순위 자체로는 크레딧을 주지 않아요.',
      '레벨이 오르면 크레딧을 받아요. 단계가 있는 훈련에서는 첫 통과와 별 획득 보상도 받을 수 있어요.',
      '하루 첫 훈련을 끝내면 20 크레딧을 더 받아요.',
      '종목별 최대 150 C · 3종 완료 시 공통 +60 C · 전체 최대 1,500 C · 매일 오전 6시 초기화',
    ],
  },
  blockflow: {
    title: '블록 맞추기 · 크레딧 받는 경우',
    items: [
      '레벨이 오를 때마다 20 크레딧',
      '개인 최고 점수를 새로 넘으면 10 크레딧 (하루 한 번)',
      '오늘의 미션 달성 시 미션마다 10~25 크레딧 자동 지급',
      '지난주 한 판 최고 점수 순위 1~10위: 1위 100 · 2위 70 · 3위 50 · 4~5위 30 · 6~10위 20 크레딧 (이번 주에 「받기」)',
      '하루 첫 훈련을 끝내면 20 크레딧 (어느 훈련이든 하루 한 번)',
    ],
  },
  stroop: {
    title: '색깔 맞히기 · 크레딧 받는 경우',
    items: [
      '단계를 처음 깰 때: 1~5단계 10 · 6~10단계 16 · 11~15단계 24 크레딧',
      '별 2개를 처음 따면 +5, 별 3개를 처음 따면 +12 크레딧 (단계마다 한 번씩)',
      '5·10·15단계를 처음 깨면 돌파 기념 20 · 30 · 50 크레딧',
      '레벨이 오를 때마다 20 크레딧 · 하루 첫 훈련 20 크레딧',
      '이미 깬 단계를 다시 해도 같은 보상은 두 번 주지 않아요.',
    ],
  },
  memory: {
    title: '기억의 마을 · 크레딧 받는 경우',
    items: [
      '단계를 처음 깰 때: 1~10단계 5 · 11~20단계 8 · 21~30단계 12 크레딧',
      '별 2개를 처음 따면 +3, 별 3개를 처음 따면 +5 크레딧 (단계마다 한 번씩)',
      '10·20·30단계를 처음 깨면 돌파 기념 20 · 30 · 50 크레딧',
      '「오늘의 기억」을 통과하면 하루 한 번 10 크레딧',
      '레벨이 오를 때마다 20 크레딧 · 하루 첫 훈련 20 크레딧',
    ],
  },
  bubble: {
    title: '버블바다 · 크레딧 받는 경우',
    items: [
      '단계를 처음 깰 때: 1~10단계 5 · 11~20단계 8 · 21~30단계 12 크레딧',
      '별 2개를 처음 따면 +3, 별 3개를 처음 따면 +5 크레딧 (단계마다 한 번씩)',
      '10·20·30단계를 처음 깨면 돌파 기념 20 · 30 · 50 크레딧',
      '「오늘의 바다」를 통과하면 하루 한 번 10 크레딧',
      '레벨이 오를 때마다 20 크레딧 · 하루 첫 훈련 20 크레딧 (훈련 속 진주는 크레딧이 아니에요)',
    ],
  },
  hidden: {
    title: '숨은그림 · 크레딧 받는 경우',
    items: [
      '단계를 처음 깰 때: 1~50단계 3 · 51~100단계 4 크레딧',
      '별 3개를 처음 따면 +2 크레딧 (단계마다 한 번)',
      '10단계마다(10·20·30…) 처음 깨면 돌파 기념 10 크레딧',
      '레벨이 오를 때마다 20 크레딧 · 하루 첫 훈련 20 크레딧',
    ],
  },
}
function creditInfoHtml(game: string): string {
  const c = CREDIT_INFO[game]
  if (!c) return ''
  return `<section class="credit-info"><h4><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h4a1.7 1.7 0 0 1 0 3.5h-3a1.7 1.7 0 0 0 0 3.5h4.2"/></svg>${esc(c.title)}</h4><ul>${c.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`
}

/* --------------------------------------------------------------------- me */
let meRequest = 0
async function loadMe(detail=false) {
  const body = $('me-body')
  const request = ++meRequest
  const sums: Record<string, {line:string;pct:number}> = {}
  if (!token) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 내 기록을 볼 수 있어요.</p>'
    return
  }
  let link:LinkState|undefined
  let report: TrainingReport
  try {
    const data = await api<{link?:LinkState;report:TrainingReport; user:any; stages:Record<string,{cleared:number;total:number;stars:number}>; flow:{plays:number;best:number}}>('/training/summary')
    if (request !== meRequest || currentTab !== 'me') return
    link=data.link
    profile = data.user
    for (const [id,s] of Object.entries(data.stages)) {
      sums[id] = {line:`${fmt(s.cleared)} / ${fmt(s.total)}단계 · 별 ${fmt(s.stars)}개`,pct:Math.round(100*s.cleared/s.total)}
    }
    sums.blockflow = {line:`최고 ${fmt(data.flow.best)}점 · ${fmt(data.flow.plays)}회`,pct:0}
    report = data.report
  } catch {
    if (request === meRequest) {
      body.innerHTML = '<p class="empty">기록을 불러오지 못했어요.</p><button class="btn-secondary" id="retry-report">다시 시도</button>'
      $('retry-report').onclick = () => void loadMe()
    }
    return
  }
  if (request !== meRequest || currentTab !== 'me') return
  setInitial()
  const lv = levelFromXp(profile.xp)
  const order = ['memory', 'hidden', 'bubble', 'stroop', 'blockflow']
  const games = order.map((id) => GAMES.find((g) => g.id === id && g.status === 'live')).filter(Boolean) as GameInfo[]
  const world = profile.provider === 'world'
  const account = world ? '원브레인월드' : profile.provider === 'neuro' ? '뉴로메트릭' : ''
  const maxLevel = lv.level >= 999
  const progress = maxLevel ? 100 : Math.min(99, Math.round(lv.into / lv.need * 100))
  body.innerHTML = `
    <details class="me-card">
      <summary>
        <span class="me-ring" style="--progress:${progress}%" aria-hidden="true">${avatarHtml(profile.avatar, 'avatar lg', profile.charId)}</span>
        <span class="me-info">
          <span class="me-identity"><b class="me-name">${esc(profile.nickname)}</b><b class="me-level">Lv.${lv.level}</b></span>
          <span class="me-status">${account ? '✓ ' + account + ' 연결' : '손님 · 이 기기에 저장'}</span>
          <span class="sr-only">${maxLevel ? '최고 레벨' : '경험치 ' + progress + '%'}</span>
        </span>
        <span class="me-toggle">내 프로필<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span>
      </summary>
      <div class="me-extra">
        <div class="me-xp"><b>${tierFor(lv.level)}</b><span>${maxLevel ? '최고 레벨' : fmt(lv.into) + ' / ' + fmt(lv.need) + ' XP'}</span></div>
        <div class="bar"><i style="width:${progress}%"></i></div>
        ${maxLevel ? '' : `<p>다음 레벨까지 <b>${fmt(lv.need - lv.into)} XP</b></p>`}
        <p class="member-row">${account ? account + ' 계정으로 로그인하면 다른 기기에서도 기록이 이어져요.' : '손님 계정의 기록은 이 기기에만 저장돼요.'}</p>
      <a href="/games/block-flow#settings">${profile.provider === 'neuro' || profile.provider === 'world' ? '프로필 그림 · 소리 설정' : '닉네임 · 프로필 그림 · 소리 설정'}<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
        ${linkHtml(link)}
      </div>
    </details>
    ${profile.provider === 'guest' ? '<button class="btn-primary" type="button" id="btn-world-login" style="width:100%;margin-top:10px">원브레인월드 로그인</button>' : ''}
    <h2 class="page-title">내 기록</h2>
    ${world ? '<section id="pay-panel" aria-label="월드 크레딧"></section>' :
      `<div class="credit-row"><span class="coin"></span><b>${fmt(profile.credits)}</b><small>시험용 크레딧</small><a href="/games/block-flow#rewards">보상 보기</a></div>`}
    <section id="cr-detail" aria-label="보상 미션과 훈련별 적립"></section>
    <section id="training-report"></section>
    <div class="me-links">
      <a href="/games/block-flow#rewards">크레딧 받는 방법<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
      <a href="/games/block-flow#missions">데일리 미션<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
    </div>
    <p class="note">${profile.provider === 'world' ? '닉네임은 원브레인월드 닉네임으로 표시돼요.' : profile.provider === 'neuro' ? '닉네임은 뉴로메트릭 앱의 대화명으로 표시돼요.' : '원브레인월드 허브에서 트레이닝센터로 들어오면 회원 닉네임으로 순위에 참여해요.'}<br>${profile.provider === 'world' ? '월드에서 지급이 확인된 크레딧만 표시해요.' : '크레딧은 아직 시험용이에요.'} 훈련 기록은 생활 속 두뇌 운동 기록이며 의학적 지표가 아니에요.</p>`
  bindMeButtons()
  bindLink(body,link,loadMe)
  const icon = (id:string,uid:string) => {
    const game = games.find(g=>g.id===id)
    return game ? iconHtml(game,uid) : ''
  }
  const update = renderReport($('training-report'),report,games,nameOf,id=>STORE[id]?.good || '',world,icon,sums)
  const detailRoot=$('cr-detail')
  const refreshDetail=()=>portalRewards(detailRoot,GAMES,nameOf,icon,true)
  if (world) mountPayouts($('pay-panel'), nameOf, icon, update, refreshDetail)
  await refreshDetail()
  if(detail && request===meRequest && currentTab==='me') $('cr-detail').scrollIntoView({block:'start'})
}

function bindMeButtons() {
  $('btn-world-login')?.addEventListener('click', worldLogin)
}

function setInitial() {
  const n = (profile?.nickname || '').trim()
  if (n) $('me-initial').textContent = [...n][0]
  const btn = $('btn-me')
  btn.querySelector('.cf-wrap')?.remove()
  btn.insertAdjacentHTML('beforeend', faceHtml(profile?.charId))
}

/* ----------------------------------------------------------------- wiring */
function bind() {
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab as Tab)))
  document.querySelectorAll<HTMLElement>('[data-ability]').forEach((b) => b.addEventListener('click', () => filterBy(b.dataset.ability!)))
  document.querySelectorAll<HTMLElement>('[data-filter]').forEach((b) => b.addEventListener('click', () => { filterAbility = b.dataset.filter!; applyFilter() }))
  $('game-search').addEventListener('input', applyFilter)
  $('btn-me').addEventListener('click', () => showTab('me'))
  // open detail sheet from slides / tiles / rows (but let play links navigate)
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const nb = t.closest<HTMLElement>('[data-notify]')
    if (nb) { saveNotify(nb.dataset.notify!); return }
    const gp = t.closest<HTMLElement>('[data-play="gate"]')
    if (gp) { e.preventDefault(); openSheet('gate'); return }
    if (t.closest('[data-play]') || t.closest('a')) return
    const card = t.closest<HTMLElement>('[data-game]')
    if (card) openSheet(card.dataset.game!)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet()
    const card = (e.target as HTMLElement).closest?.('[data-game]') as HTMLElement | null
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      openSheet(card.dataset.game!)
    }
  })
  $('sheet-close').addEventListener('click', closeSheet)
  $('sheet-backdrop').addEventListener('click', closeSheet)
  $('rank-body').addEventListener('click',e=>{
    if((e.target as HTMLElement).closest('a[href="#games"]')){e.preventDefault();showTab('games')}
  })
  document.querySelectorAll<HTMLElement>('[data-period]').forEach((b) =>
    b.addEventListener('click', () => {
      rankPeriod = b.dataset.period!
      document.querySelectorAll<HTMLElement>('[data-period]').forEach((x) => x.classList.toggle('on', x === b))
      loadRanking()
    })
  )
  document.querySelectorAll<HTMLElement>('[data-rank-game]').forEach((b) =>
    b.addEventListener('click', () => {
      rankGame = b.dataset.rankGame!
      document.querySelectorAll<HTMLElement>('[data-rank-game]').forEach((x) => x.classList.toggle('on', x === b))
      loadRanking()
    })
  )
  window.addEventListener('pageshow', () => renderContinue()) // back-forward cache returns
}

async function boot() {
  bind()
  // 원브레인월드 허브 안에서는 허브 자체의 돌아가기 버튼과 겹쳐서 「허브로」를 두지 않는다 (2026-12-13 요청).
  // 뉴로메트릭 앱 안에서만 「앱으로」 버튼을 보인다.
  if (hostKind() === 'neuro') {
    const b = $('btn-app-close')
    b.hidden = false
    b.addEventListener('click', () => notifyApp('training-close'))
  }
  initCarousel()
  markNotified()
  const hash = location.hash.slice(1) as Tab
  if (['games', 'ranking', 'me'].includes(hash)) showTab(hash, false)
  await ensureAuth()
  refreshRewards()
  $('cr-home').addEventListener('click',e=>{
    const tab=(e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab
    if(tab==='me'||tab==='games')showTab(tab,true,tab==='me')
  })
  window.addEventListener('pageshow',e=>{if(e.persisted)refreshRewards()})
  await renderContinue()
  setInitial()
  if (currentTab === 'ranking') loadRanking()
  if (currentTab === 'me') loadMe()
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  ;(window as any).__portal = { openSheet, showTab, get profile() { return profile } }
}

boot()

// 한 앱 안에서 화면을 몇 번 전환해도 뒤로가기용 기록은 한 칸만 둔다.
function installWorldBack(hasLayer: () => boolean, back: () => void) {
  let armed = Boolean(history.state?.obwLayer)
  let clearing = false
  const sync = () => {
    if (clearing) return
    if (hasLayer()) {
      if (!armed) {
        history.pushState({ obwLayer: true }, '')
        armed = true
      }
    } else if (armed) {
      armed = false
      if (history.state?.obwLayer) {
        clearing = true
        history.back()
      }
    }
  }
  window.addEventListener('popstate', () => {
    if (clearing) clearing = false
    else if (armed) { armed = false; back() }
    setTimeout(sync, 0)
  })
  new MutationObserver(sync).observe(document.body, {
    attributes: true, attributeFilter: ['class', 'hidden', 'open'], childList: true, subtree: true
  })
  sync()
}

if (hostKind() === 'world') {
  const sheetOpen = () => !!$('game-sheet')?.classList.contains('show')
  const home = () => {
    if (sheetOpen()) closeSheet()
    showTab('home')
  }
  installWorldBack(() => currentTab !== 'home' || sheetOpen(), () => sheetOpen() ? closeSheet() : home())
  window.addEventListener('message', e => {
    if (e.source !== parent || e.origin !== 'https://world.ilovebrain.kr' || e.data?.type !== 'obw:app-home') return
    // 받았다고 먼저 알린다. 허브는 이 답이 없으면(불사의 문처럼 다른 주소로 넘어간 경우) 새 입장권으로 트레이닝센터 홈을 다시 연다.
    window.parent.postMessage({ type: 'obw:app-home-ack' }, 'https://world.ilovebrain.kr')
    home()
  })
}

/** 불사의 문: 이 서버가 서명한 짧은 입장권을 받아 불사의 문으로 이동 (원브레인월드 회원만) */
async function goGate() {
  const btn = document.getElementById('gate-go') as HTMLButtonElement | null
  const note = document.getElementById('gate-note')
  if (btn) btn.disabled = true
  try {
    const r = await api<{ url: string }>('/gate/ticket', { method: 'POST', timeout: 8000 })
    if (r?.url && /^https:\/\//.test(r.url)) { location.href = r.url; return }
    throw new Error('no_url')
  } catch (e: any) {
    const code = e?.code || e?.message || ''
    if (note) note.textContent = code === 'world_member_only' ? '원브레인월드 회원으로 들어오면 함께 걸을 수 있어요.' : code === 'gate_off' ? '불사의 문이 곧 열려요. 조금만 기다려 주세요.' : '연결이 잠시 어려워요. 잠시 뒤 다시 눌러 주세요.'
    if (btn) btn.disabled = false
  }
}

