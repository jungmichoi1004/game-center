/**
 * OneBrain Center portal (main page) — client behaviour.
 * Shares the guest account and saved game with BLOCK FLOW (same origin,
 * same IndexedDB store), so "continue" and rankings work across pages.
 */
import { kvGet, kvSet, kvDel } from './storage'
import { api, ApiError, setToken } from './net'
import { consumeMemberTicket, isFramed, notifyApp } from './member'
import { avatarHtml, esc } from './avatar'
import { levelFromXp, tierFor } from '../src/engine/progression'
import { gameArt } from '../src/portal/art'
import { abilityLabel, type GameInfo } from '../src/portal/games'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const fmt = (n: number) => (n || 0).toLocaleString('ko-KR')
const GAMES: GameInfo[] = JSON.parse($('games-data').textContent || '[]')

type Tab = 'home' | 'games' | 'ranking' | 'me'
let token: string | null = null
let profile: any = null
let currentTab: Tab = 'home'

/* ------------------------------------------------------------------ toast */
let toastTimer = 0
function toast(msg: string) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2200)
}

/* ------------------------------------------------------------------- auth */
async function ensureAuth(): Promise<void> {
  const member = await consumeMemberTicket()
  if (member) profile = member
  token = await kvGet<string>('token')
  if (token) setToken(token)
  if (!navigator.onLine) return
  try {
    if (!token) {
      const r = await api<{ token: string; user: any }>('/auth/guest', { body: {} })
      token = r.token
      setToken(token)
      await kvSet('token', token)
      profile = r.user
    } else {
      profile = (await api<{ user: any }>('/me')).user
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await kvDel('token')
      token = null
      setToken(null)
      return ensureAuth()
    }
  }
}

/* ------------------------------------------------------------------- tabs */
function showTab(tab: Tab, push = true) {
  currentTab = tab
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) => p.classList.toggle('is-active', p.id === 'tab-' + tab))
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab))
  window.scrollTo({ top: 0 })
  if (push) history.replaceState(null, '', tab === 'home' ? location.pathname : '#' + tab)
  if (tab === 'ranking') loadRanking()
  if (tab === 'me') loadMe()
}

/* -------------------------------------------------------------- carousel */
function initCarousel() {
  const car = $('carousel')
  const dots = [...document.querySelectorAll<HTMLButtonElement>('[data-dot]')]
  const slides = [...car.querySelectorAll<HTMLElement>('.slide')]
  let raf = 0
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
      dots.forEach((d, i) => d.classList.toggle('on', i === best))
    })
  }, { passive: true })
  dots.forEach((d, i) =>
    d.addEventListener('click', () => car.scrollTo({ left: slides[i].offsetLeft - (car.clientWidth - slides[i].offsetWidth) / 2, behavior: 'smooth' }))
  )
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
  const best = id === 'blockflow' ? Math.max(profile?.bestScore || 0, localBest()) : 0
  $('sheet-body').innerHTML = `
    <div class="d-hero" style="--s1:${g.bg[0]};--s2:${g.bg[1]}">
      <div class="d-art">${gameArt(g.id, 'dt')}</div>
    </div>
    <p class="d-series">BRAIN TOUCH</p>
    <h2 id="sheet-title" class="d-title">${esc(g.name)} <small>${esc(g.ko)}</small></h2>
    <div class="d-chips"><span>${esc(g.tagline)}</span><span>${esc(abilityLabel(g.abilities))}</span><span>${esc(g.time)}</span></div>
    <p class="d-desc">${esc(g.desc)}</p>
    ${g.howTo.length ? `<h3 class="d-h">플레이 방법</h3><ol class="d-steps">${g.howTo.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
    ${g.features.length ? `<h3 class="d-h">주요 기능</h3><ul class="d-feats">${g.features.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${best > 0 ? `<p class="d-best">내 최고 기록 <b>${fmt(best)}</b></p>` : ''}
    <div class="d-actions">
      ${live
        ? `${hasSave(id) ? `<a class="btn-primary" href="${g.path}?resume=1">이어서 하기</a><a class="btn-secondary" href="${g.path}">게임 홈으로</a>` : `<a class="btn-primary" href="${g.path}">게임 시작</a>`}`
        : `<button class="btn-secondary" type="button" id="notify-btn">출시되면 알려 주세요</button><p class="d-soon">준비 중인 게임입니다.</p>`}
    </div>`
  $('notify-btn')?.addEventListener('click', () => {
    const list = new Set<string>(JSON.parse(localStorage.getItem('bt:notify') || '[]'))
    list.add(id)
    localStorage.setItem('bt:notify', JSON.stringify([...list]))
    toast('관심 게임으로 저장했어요. 출시되면 메인에서 알려 드릴게요.')
  })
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

/* --------------------------------------------------- continue (saved game) */
let save: any = null
function hasSave(id: string) {
  return id === 'blockflow' && !!save && !save.state?.over
}
function localBest(): number {
  try {
    const b = JSON.parse(localStorage.getItem('bt:localBest') || '{}')
    return Math.max(0, ...Object.values(b).map(Number))
  } catch {
    return 0
  }
}

async function renderContinue() {
  save = await kvGet<any>('save')
  const card = $('continue-card')
  if (!save || save.state?.over) {
    card.hidden = true
    document.querySelectorAll<HTMLElement>('[data-resume]').forEach((e) => (e.hidden = true))
    return
  }
  const mode = save.mode === 'daily' ? '데일리 챌린지' : save.mode === 'practice' ? '연습' : 'FLOW'
  card.innerHTML = `
    <a class="continue-link" href="/games/block-flow?resume=1">
      <span class="c-art">${gameArt('blockflow', 'ct')}</span>
      <span class="c-body"><small>이어서 하기</small><b>BLOCK FLOW · ${mode}</b><span>${fmt(save.state.score)}점에서 계속</span></span>
      <span class="c-go"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg></span>
    </a>`
  card.hidden = false
  document.querySelectorAll<HTMLElement>('[data-resume="blockflow"]').forEach((e) => {
    e.textContent = '이어하기'
    e.hidden = false
  })
}

/* ---------------------------------------------------------------- ranking */
let rankPeriod = 'day'
let rankGame = 'blockflow'
async function loadRanking() {
  const body = $('rank-body')
  if (!token) {
    body.innerHTML = '<p class="empty">온라인 상태에서 랭킹을 볼 수 있습니다.</p>'
    return
  }
  body.innerHTML = '<div class="loading"><span class="spinner"></span></div>'
  try {
    const stroop = rankGame === 'stroop'
    const memory = rankGame === 'memory'
    const bubble = rankGame === 'bubble'
    const hidden = rankGame === 'hidden'
    const daily = memory || bubble
    if ((stroop || hidden) && rankPeriod === 'challenge') rankPeriod = 'week'
    document.querySelectorAll<HTMLElement>('[data-period]').forEach((x) => {
      x.classList.toggle('on', x.dataset.period === rankPeriod)
      x.hidden = (stroop || hidden) && x.dataset.period === 'challenge'
      if (x.dataset.period === 'challenge') x.textContent = memory ? '오늘의 기억' : bubble ? '오늘의 바다' : '챌린지'
    })
    const q = daily ? `?period=${rankPeriod === 'challenge' ? 'daily' : rankPeriod}` : rankPeriod === 'challenge' ? '?mode=daily' : `?period=${rankPeriod}`
    const d = await api<any>((stroop ? '/stroop/rankings' : hidden ? '/hidden/rankings' : memory ? '/memory/rankings' : bubble ? '/bubble/rankings' : '/rankings') + q)
    if (currentTab !== 'ranking') return
    const top3 = d.top.slice(0, 3)
    const order = [top3[1], top3[0], top3[2]]
    const row = (r: any) => `<li class="rank-row ${profile && r.userId === profile.id ? 'me' : ''}"><span class="rk-no">${r.rank}</span>${avatarHtml(r.avatar, 'avatar sm')}<span class="rk-name">${esc(r.nickname)}<small>Lv.${r.level}</small></span><b>${fmt(r.score)}</b></li>`
    body.innerHTML = `
      <p class="rank-note">${rankPeriod === 'challenge' ? `${esc(d.key)} ${memory ? '오늘의 기억' : bubble ? '오늘의 바다' : '데일리 챌린지'} · ` : ''}${fmt(d.participants)}명 참여 · ${(stroop || daily || hidden) && rankPeriod !== 'challenge' ? '단계별 최고 점수의 합' : '한 게임 최고 점수'} · KST</p>
      ${d.top.length === 0 ? '<p class="empty">아직 기록이 없습니다. 첫 기록의 주인공이 되어 보세요!</p>' : `
      <div class="podium">${order.map((r: any, i: number) => r ? `<div class="pd p${[2, 1, 3][i]}">${avatarHtml(r.avatar, 'avatar lg')}<span class="pd-name">${esc(r.nickname)}</span><b>${fmt(r.score)}</b><div class="pd-base">${[2, 1, 3][i]}</div></div>` : '<div class="pd"></div>').join('')}</div>
      <ol class="rank-list">${d.top.slice(3).map(row).join('')}</ol>`}
      <div class="my-rank">${d.me ? `<span>나의 순위</span><b>${d.me.rank}위</b><span>${fmt(d.me.score)}점</span>` : `<span>이 기간 내 기록이 없습니다</span><a href="${stroop ? '/games/stroop' : hidden ? '/games/hidden' : memory ? '/games/memory' : bubble ? '/games/bubble' : '/games/block-flow'}">플레이하기</a>`}</div>`
  } catch {
    body.innerHTML = '<p class="empty">랭킹을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>'
  }
}

/* --------------------------------------------------------------------- me */
async function loadMe() {
  const body = $('me-body')
  let stats: any = null
  if (token) {
    try {
      profile = (await api<any>('/me')).user
      stats = await api<any>('/stats')
    } catch { /* offline */ }
  }
  if (currentTab !== 'me') return
  if (!profile) {
    body.innerHTML = '<p class="empty">온라인 상태에서 내 정보를 볼 수 있습니다.</p>'
    return
  }
  const lv = levelFromXp(profile.xp)
  const card = (l: string, v: string) => `<div class="stat"><dt>${l}</dt><dd>${v}</dd></div>`
  body.innerHTML = `
    <div class="me-card">
      ${avatarHtml(profile.avatar, 'avatar xl')}
      <div class="me-info">
        <p class="me-name">${esc(profile.nickname)}</p>
        <p class="me-tier"><b>Lv.${lv.level}</b> ${tierFor(lv.level)}</p>
        <div class="bar"><i style="width:${Math.round((lv.into / lv.need) * 100)}%"></i></div>
        <p class="me-xp">${fmt(lv.into)} / ${fmt(lv.need)} XP</p>
      </div>
    </div>
    <div class="credit-row"><span class="coin"></span><b>${fmt(profile.credits)}</b><small>TEST 크레딧</small><a href="/games/block-flow#rewards">보상 보기</a></div>
    <h3 class="sub-h">BLOCK FLOW 기록</h3>
    ${stats ? `<dl class="stats">
      ${card('최고 점수', fmt(stats.best))}${card('오늘 최고', fmt(stats.todayBest))}
      ${card('게임 횟수', fmt(stats.games))}${card('평균 점수', fmt(stats.average))}
      ${card('최대 콤보', fmt(stats.maxCombo))}${card('제거한 줄', fmt(stats.linesCleared))}
    </dl>` : '<p class="empty small">기록을 불러오지 못했습니다.</p>'}
    <div class="me-links">
      <a href="/games/block-flow#missions">데일리 미션<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
      <a href="/games/block-flow#records">상세 기록 · 그래프<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
      <a href="/games/block-flow#settings">${profile.provider === 'neuro' ? '아바타 · 소리 설정' : '닉네임 · 아바타 · 소리 설정'}<svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg></a>
    </div>
    <p class="note">${profile.provider === 'neuro' ? '뉴로메트릭 회원으로 연결되어 있어요. 닉네임은 뉴로메트릭 앱의 대화명으로 표시됩니다.' : '현재 게스트 계정입니다 (이 기기에만 저장). 뉴로메트릭 앱 &gt; 더보기 &gt; 트레이닝센터로 들어오면 회원 닉네임으로 랭킹에 참여해요.'}<br>게임 기록은 오락 목적의 통계이며 의학적 지표가 아닙니다.</p>`
}

/* ----------------------------------------------------------------- wiring */
function bind() {
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab as Tab)))
  document.querySelectorAll<HTMLElement>('[data-ability]').forEach((b) => b.addEventListener('click', () => filterBy(b.dataset.ability!)))
  document.querySelectorAll<HTMLElement>('[data-filter]').forEach((b) => b.addEventListener('click', () => { filterAbility = b.dataset.filter!; applyFilter() }))
  $('game-search').addEventListener('input', applyFilter)
  $('btn-search').addEventListener('click', () => {
    showTab('games')
    setTimeout(() => $('game-search').focus(), 50)
  })
  // open detail sheet from slides / tiles / rows (but let play links navigate)
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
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
  if (isFramed) {
    const b = $('btn-app-close')
    b.hidden = false
    b.addEventListener('click', () => notifyApp('training-close'))
  }
  initCarousel()
  const hash = location.hash.slice(1) as Tab
  if (['games', 'ranking', 'me'].includes(hash)) showTab(hash, false)
  await renderContinue()
  await ensureAuth()
  if (currentTab === 'ranking') loadRanking()
  if (currentTab === 'me') loadMe()
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  ;(window as any).__portal = { openSheet, showTab, get profile() { return profile } }
}

boot()
