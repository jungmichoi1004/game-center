/**
 * BRAIN TOUCH : 버블바다 — app shell: auth, title, sea map, records, ranking, settings.
 * Shares the guest / 뉴로메트릭 member account (token in IndexedDB) with the other games.
 */
import { api, ApiError, setToken } from '../net'
import { consumeMemberTicket } from '../member'
import { kvDel, kvGet, kvSet } from '../storage'
import { AVATAR_COLORS, AVATAR_GLYPHS, faceHtml } from '../avatar'
import { CHAPTERS, STAGES, chapterOf, stageDef } from '../../src/bubble/engine'
import { bubbleTargets } from '../../src/bubble/targets'
import { INK, bubbleSvg, pearlIcon, puffer, seaFloor, starIcon, starsRow } from './art'
import { begin, debugState, flushBubbleQueue, handleBack, openShop, openStage } from './play'
import { installShell } from '../shell'
import { $, BACK_ICON, GEAR_ICON, S, X_ICON, closeOverlay, esc, fmt, openOverlay, saveSettings, sfx, show, stageOf, toast, type Progress, type Tab } from './state'

let tab: Tab = 'home'
const avColor = (i: number) => AVATAR_COLORS[((i % 12) + 12) % 12]

/* ================================================================ auth */
async function ensureAuth() {
  const member = await consumeMemberTicket()
  if (member) S.profile = member
  S.token = await kvGet<string>('token')
  if (S.token) setToken(S.token)
  if (!navigator.onLine) return
  try {
    if (!S.token) {
      const r = await api<{ token: string; user: any }>('/auth/guest', { body: {} })
      S.token = r.token
      setToken(S.token)
      await kvSet('token', S.token)
      S.profile = r.user
    } else S.profile = (await api<{ user: any }>('/me')).user
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      await kvDel('token')
      S.token = null
      setToken(null)
      return ensureAuth()
    }
  }
}

async function loadProgress() {
  if (!S.token || !navigator.onLine) {
    S.progress = (await kvGet<Progress>('bubbleProgress')) || null
    return
  }
  try {
    S.progress = await api<Progress>('/bubble/progress')
    await kvSet('bubbleProgress', S.progress)
  } catch {
    S.progress = (await kvGet<Progress>('bubbleProgress')) || null
  }
}

S.refresh = async () => {
  await flushBubbleQueue()
  try {
    if (S.token && navigator.onLine) S.profile = (await api<{ user: any }>('/me')).user
  } catch { /* offline */ }
  await loadProgress()
  if (tab === 'home' && $('scr-home').classList.contains('on')) renderHome()
  if (tab === 'map' && $('scr-map').classList.contains('on')) renderMap()
}

/* ================================================================ nav */
function nav(t: Tab) {
  tab = t
  closeOverlay()
  show(t)
  history.replaceState(null, '', t === 'home' ? location.pathname + location.search : '#' + t)
  if (t === 'home') renderHome()
  if (t === 'map') renderMap()
  if (t === 'records') renderRecords()
  if (t === 'ranking') renderRanking()
}
S.nav = nav

const chips = () => {
  const w = S.progress?.wallet
  const sm = S.progress?.summary
  return `<button class="chip pearl-chip" type="button" data-shop aria-label="진주 ${w?.pearls || 0}개 · 보물 상점">${pearlIcon(26)}<b>${fmt(w?.pearls || 0)}</b></button>
    <span class="chip">${starIcon(true, 24)}<b>${sm?.stars || 0}</b></span>`
}
function bindChips(root: HTMLElement) {
  root.querySelector<HTMLElement>('[data-shop]')?.addEventListener('click', () => { sfx.unlock(); openShop() })
}

/* ================================================================ home (title) */
function heroSvg() {
  let s = ''
  const bs: [number, number, number, number][] = [[70, 70, 34, 0], [170, 44, 42, 1], [268, 78, 32, 2], [116, 142, 28, 3], [224, 150, 30, 4]]
  for (const [x, y, r, k] of bs) s += bubbleSvg(k, x, y, r)
  return `<svg class="hero-b" viewBox="0 0 340 190" aria-hidden="true">${s}</svg>`
}
function renderHome() {
  const pr = S.progress
  const sm = pr?.summary
  const rec = sm?.recommended || 1
  const st = stageOf(rec)
  const ch = chapterOf(rec)
  const def = stageDef(rec)
  const daily = pr?.daily
  const p = S.profile
  $('scr-home').innerHTML = `
    <div class="bg-floor">${seaFloor()}</div>
    <div class="topbar">
      <a class="icb" href="/" aria-label="트레이닝센터 메인으로">${BACK_ICON}</a>
      <div class="who"><span class="av" style="--av:${avColor(p?.avatar ?? 0)}">${esc((p?.nickname || '나').charAt(0))}${faceHtml(p?.charId)}</span><span class="nm">${p ? esc(p.nickname) : '게스트'}<small>Lv.${p?.level ?? 1}</small></span></div>
      <div class="chips">${chips()}</div>
    </div>
    <div class="scroll home-scroll">
      <div class="logo"><p class="ol gold series">BRAIN TOUCH</p><h1 class="ol">버블<span>바다</span></h1><p class="sub">이어서 터뜨리는 바닷속 두뇌 퍼즐</p></div>
      <div class="hero">${heroSvg()}<div class="hero-p">${puffer(110, 'happy')}</div><div class="speech hero-s">${!st?.plays && rec === 1 ? '안녕하세요! 저는 까꿍이예요' : `${ch.n}장 ${ch.name}에서 기다릴게요!`}</div></div>
      <button class="cont panel" type="button" id="cont-card">
        <span class="tag">${!st?.plays ? (rec === 1 ? '처음 시작' : '다음 도전') : st.cleared ? '별 3개 도전' : '이어서 하기'}</span>
        <span class="no">${ch.n}-${def.idx}</span>
        <span class="tx"><b>${ch.n}장 ${ch.name}</b><small>${esc(def.title)} · ${ch.rule}</small><span class="st">${starsRow(st?.stars || 0, 18)}</span></span>
      </button>
    </div>
    <div class="home-foot">
      <button class="cb green play" type="button" id="btn-play"><span class="ol thin">${st?.plays ? '모험 계속' : '모험 시작'}</span></button>
      <div class="two">
        <button class="cb blue" type="button" id="daily-card"><span class="ol thin">오늘의 바다</span><small>${daily?.best ? `최고 ${fmt(daily.best)}` : '매일 같은 문제'}</small></button>
        <button class="cb" type="button" id="btn-rank">랭킹</button>
        <button class="icb gear" type="button" id="btn-settings" aria-label="설정">${GEAR_ICON}</button>
      </div>
    </div>`
  const go = () => { sfx.unlock(); openStage(rec) }
  $('btn-play').addEventListener('click', go)
  $('cont-card').addEventListener('click', go)
  $('daily-card').addEventListener('click', () => { sfx.unlock(); openStage(0) })
  $('btn-rank').addEventListener('click', () => nav('ranking'))
  $('btn-settings').addEventListener('click', openSettings)
  bindChips($('scr-home'))
}

/* ================================================================ sea map */
const CH_COLORS = ['#57E08E', '#FF9EB5', '#2DCF73', '#C8A27A', '#FFC93C', '#B784FF', '#FF8F3C', '#3F7FD9', '#F59AB6', '#B66CFF']
function renderMap() {
  const sm = S.progress?.summary
  const rec = sm?.recommended || 1
  $('scr-map').innerHTML = `
    <div class="topbar map-top">
      <a class="icb" href="/" aria-label="트레이닝센터 메인으로">${BACK_ICON}</a>
      <div class="ttl ol thin">바다 지도<small>10장 · 30단계</small></div>
      <div class="chips">${chips()}</div>
    </div>
    <div class="scroll map-scroll" id="map-scroll"><div class="map" id="map"></div></div>`
  bindChips($('scr-map'))
  const sc = $('map-scroll')
  const W = Math.min(sc.clientWidth, 484)
  const STEP = 88
  const BANNER = 84
  const top = 24
  // stage 1 at the top (shallow sea) → stage 30 at the bottom (deep sea, octopus king)
  const xs = [0.3, 0.7, 0.5]
  const yOf = (i: number) => top + BANNER * (Math.floor(i / 3) + 1) + i * STEP + 30
  const pts = STAGES.map((s, i) => ({ s, x: W * xs[i % 3], y: yOf(i) }))
  const H = yOf(29) + 140
  let d = `M${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    const my = (a.y + b.y) / 2
    d += ` C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`
  }
  let html = `<svg class="road" viewBox="0 0 ${W} ${H}" style="height:${H}px" aria-hidden="true">
    <defs><linearGradient id="seaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3FD8F2"/><stop offset=".35" stop-color="#0E8CC8"/><stop offset=".75" stop-color="#08457F"/><stop offset="1" stop-color="#05254A"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#seaG)"/>`
  for (let k = 0; k < 40; k++) {
    const x = (((k * 97) % 100) / 100) * W
    const y = (k * 211) % H
    const r = 3 + (k % 4) * 2
    html += `<circle cx="${x.toFixed(0)}" cy="${y}" r="${r}" fill="rgba(255,255,255,.15)" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>`
  }
  html += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="30" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#FFE9B8" stroke-width="22" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#E7C27C" stroke-width="4" stroke-dasharray="4 14" stroke-linecap="round"/></svg>`
  for (let c = 0; c < 10; c++) {
    const ch = CHAPTERS[c]
    const yb = yOf(c * 3) - BANNER + 2
    const stars = STAGES.filter((s) => s.chapter === c + 1).reduce((a, s) => a + (stageOf(s.n)?.stars || 0), 0)
    html += `<div class="chlab" style="top:${yb}px"><b style="--cc:${CH_COLORS[c]}">${ch.n}장</b><span>${ch.name}${ch.n === 10 ? ' 보스' : ''}</span><em>★${stars}/9</em><small>${ch.rule}</small></div>`
  }
  for (const p of pts) {
    const s = p.s
    const info = stageOf(s.n)
    const open = !!info?.unlocked
    const now = s.n === rec
    const cls = `node ${now ? 'now' : info?.cleared ? 'done' : open ? 'open' : 'lock'} ${s.boss ? 'boss' : ''}`
    html += `<button type="button" class="${cls}" data-stage="${s.n}" style="left:${p.x}px;top:${p.y}px" aria-label="${chapterOf(s.n).n}-${s.idx} 단계${open ? '' : ' 잠김'}">
      <span class="sh">${open ? `${chapterOf(s.n).n}-${s.idx}` : '🔒'}</span>
      ${open && !now ? `<span class="ns">${starsRow(info?.stars || 0, 13)}</span>` : ''}
      ${now ? `<span class="pin">${puffer(56, 'happy')}</span>` : ''}</button>`
  }
  const m = $('map')
  m.style.height = H + 'px'
  m.innerHTML = html
  m.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-stage]')
    if (!b) return
    sfx.unlock()
    sfx.tap()
    openStage(Number(b.dataset.stage))
  })
  const cur = pts[rec - 1]
  requestAnimationFrame(() => {
    sc.scrollTop = Math.max(0, cur.y - sc.clientHeight * 0.45)
  })
}

/* ================================================================ records */
async function renderRecords() {
  const el = $('scr-records')
  el.innerHTML = `<div class="topbar"><a class="icb" href="/" aria-label="트레이닝센터 메인으로">${BACK_ICON}</a><div class="ttl ol thin">내 기록</div></div><div class="scroll" id="rec-body"><div class="loading"><span class="spinner"></span></div></div>`
  const body = $('rec-body')
  if (!S.token || !navigator.onLine) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 기록을 볼 수 있어요.</p>'
    return
  }
  let s: any
  try {
    s = await api('/bubble/stats')
  } catch {
    body.innerHTML = '<p class="empty">기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'
    return
  }
  if (tab !== 'records') return
  if (!s.all.games) {
    body.innerHTML = `<div class="emptybox">${puffer(90, 'happy')}<p>아직 기록이 없어요.<br>1장 얕은 바다부터 시작해 보세요!</p></div>`
    return
  }
  const a = s.all
  const delta = s.avgMs4wAgo && a.avgMs ? s.avgMs4wAgo - a.avgMs : null
  const sm = S.progress?.summary
  body.innerHTML = `
    <div class="panel recbox">
      <div class="rgrid">
        <div><small>클리어</small><b>${sm?.cleared || 0}<span>/30</span></b></div>
        <div><small>모은 별</small><b>${sm?.stars || 0}<span>/90</span></b></div>
        <div><small>최장 연결</small><b>${a.longest}<span>개</span></b></div>
        <div><small>판단 속도</small><b>${a.avgMs ? (a.avgMs / 1000).toFixed(1) : '-'}<span>${a.avgMs ? '초' : ''}</span></b></div>
        <div><small>조개 기억</small><b>${a.clamRate === null ? '-' : a.clamRate}<span>${a.clamRate === null ? '' : '%'}</span></b></div>
        <div><small>문어 왕 격파</small><b>${a.bossWins}<span>번</span></b></div>
      </div>
      <p class="rnote">${delta === null ? `총 ${fmt(a.games)}판 · ${a.days}일 플레이 · 터뜨린 버블 ${fmt(a.pops)}개` : `판단 속도가 4주 전보다 <b class="${delta >= 0 ? 'up' : 'down'}">${Math.abs(delta / 1000).toFixed(1)}초 ${delta >= 0 ? '빨라졌어요 ▲' : '느려졌어요 ▼'}</b><br>총 ${fmt(a.games)}판 · ${a.days}일 플레이`}</p>
    </div>
    <h3 class="sec-h ol thin">최근 플레이</h3>
    <div class="rows">${(s.recent as any[]).slice(0, 12).map((r) => `<div class="rrow panel"><span class="no ${r.passed ? 'p' : ''}">${r.stage === 0 ? '오늘' : `${chapterOf(r.stage).n}-${stageDef(r.stage).idx}`}</span>
      <div class="mid"><b>${fmt(r.score)}점 ${r.passed || r.stage === 0 ? '' : '<small class="warn">· 목표 미달</small>'}</b><small>${r.stage === 0 ? '오늘의 바다' : chapterOf(r.stage).name} · 최장 ${r.longest}개${r.boosters.length ? ' · 아이템 사용' : ''} · ${new Date(r.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })}</small></div>
      <div class="sc">${starsRow(r.stars, 15)}</div></div>`).join('')}</div>
    <p class="note light">게임 기록은 두뇌 습관을 돕기 위한 참고 지표이며, 의학적 진단을 대신하지 않습니다.</p>`
}

/* ================================================================ ranking */
let rankPeriod = 'week'
async function renderRanking() {
  const el = $('scr-ranking')
  el.innerHTML = `<div class="topbar"><a class="icb" href="/" aria-label="트레이닝센터 메인으로">${BACK_ICON}</a><div class="ttl ol thin">랭킹</div></div>
    <div class="segc" id="rk-seg">${[['daily', '오늘의 바다'], ['week', '주간'], ['month', '월간'], ['all', '전체']].map(([k, l]) => `<button type="button" data-p="${k}" class="${k === rankPeriod ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="scroll" id="rk-body"><div class="loading"><span class="spinner"></span></div></div>`
  $('rk-seg').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')
    if (!b) return
    rankPeriod = b.dataset.p!
    renderRanking()
  })
  const body = $('rk-body')
  if (!S.token || !navigator.onLine) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 랭킹을 볼 수 있어요.</p>'
    return
  }
  try {
    const d = await api<any>(`/bubble/rankings?period=${rankPeriod}`)
    if (tab !== 'ranking') return
    const daily = rankPeriod === 'daily'
    const row = (r: any) => `<div class="rrow panel ${S.profile && r.userId === S.profile.id ? 'me' : ''}"><span class="no ${r.rank <= 3 ? 'top' : ''}">${r.rank}</span>
      <span class="av" style="--av:${avColor(r.avatar)}">${AVATAR_GLYPHS[((r.avatar % 12) + 12) % 12]}${faceHtml(r.charId)}</span>
      <div class="mid"><b>${esc(r.nickname)}</b><small>Lv.${r.level}${daily ? '' : r.topStage ? ` · 최고 ${chapterOf(r.topStage).n}-${stageDef(r.topStage).idx}` : ''}</small></div>
      <div class="sc">${fmt(r.score)}${daily ? '' : `<small>★ ${r.stars}</small>`}</div></div>`
    body.innerHTML = `<p class="note light top">${fmt(d.participants)}명 참여 · ${daily ? `${esc(d.key)} 오늘의 바다 최고 점수` : '단계별 최고 점수의 합'} · KST</p>
      ${d.top.length ? `<div class="rows">${d.top.map(row).join('')}</div>` : `<div class="emptybox">${puffer(80, 'wink')}<p>아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!</p></div>`}
      <div class="myrank panel">${d.me ? `<span>나의 순위</span><b>${d.me.rank}위</b><span>${fmt(d.me.score)}점</span>` : '<span>이 기간 기록이 없어요</span>'}</div>`
  } catch {
    body.innerHTML = '<p class="empty">랭킹을 불러오지 못했어요.</p>'
  }
}

/* ================================================================ settings */
function openSettings() {
  const back = openOverlay(`<div class="panel modal sheet" id="settings-modal">
    <button class="x" type="button" data-close aria-label="닫기">${X_ICON}</button>
    <h2 class="m-title left">설정</h2>
    <label class="sw">효과음<input type="checkbox" id="set-sound" ${S.settings.sound ? 'checked' : ''}></label>
    <label class="sw">진동<input type="checkbox" id="set-haptic" ${S.settings.haptic ? 'checked' : ''}></label>
    <label class="sw">큰 글씨<input type="checkbox" id="set-big" ${S.settings.big ? 'checked' : ''}></label>
    <button class="sw" type="button" id="set-demo">손가락 시연 다시 보기 <span class="t3">1-1 단계에서</span></button>
    <p class="note">${S.profile?.provider === 'world' ? '닉네임은 원브레인월드 닉네임으로 표시돼요.' : S.profile?.provider === 'neuro' ? '닉네임은 뉴로메트릭 앱의 대화명으로 표시돼요.' : '닉네임 · 아바타는 트레이닝센터 메인 &gt; 내 정보에서 바꿀 수 있어요.'}<br>진주는 게임 안 보상이에요. 크레딧과는 관계없어요.</p>
  </div>`, { bottom: true })
  back.querySelector<HTMLInputElement>('#set-sound')!.addEventListener('change', (e) => {
    S.settings.sound = (e.target as HTMLInputElement).checked
    saveSettings()
    if (S.settings.sound) { sfx.unlock(); sfx.tap() }
  })
  back.querySelector<HTMLInputElement>('#set-haptic')!.addEventListener('change', (e) => {
    S.settings.haptic = (e.target as HTMLInputElement).checked
    saveSettings()
  })
  back.querySelector<HTMLInputElement>('#set-big')!.addEventListener('change', (e) => {
    S.settings.big = (e.target as HTMLInputElement).checked
    saveSettings()
  })
  back.querySelector('#set-demo')!.addEventListener('click', () => {
    S.settings.seenDemo = false
    saveSettings()
    toast('1-1 단계에서 손가락 시연을 다시 보여 드려요')
  })
}

/* ================================================================ boot */
async function boot() {
  installShell({
    sfx,
    theme: 'bubble',
    onBack: () => {
      if (handleBack()) return true
      if (tab !== 'home') {
        nav('home')
        return true
      }
      return false
    },
  })
  document.querySelectorAll<HTMLElement>('#tabbar [data-tab]').forEach((b) => b.addEventListener('click', () => { sfx.unlock(); nav(b.dataset.tab as Tab) }))
  S.progress = (await kvGet<Progress>('bubbleProgress')) || null
  const h = location.hash.slice(1)
  const start: Tab = (['map', 'records', 'ranking'].includes(h) ? h : 'home') as Tab
  nav(start)
  await ensureAuth()
  await S.refresh()
  if (start === 'records' || start === 'ranking') nav(start)
  window.addEventListener('online', () => S.refresh())
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (new URLSearchParams(location.search).has('e2e')) (window as any).__bubble = { S, debugState, openStage, begin, nav, bubbleTargets }
  document.documentElement.dataset.ready = '1'
}
boot()
