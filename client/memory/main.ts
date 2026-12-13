/**
 * BRAIN TOUCH : 기억의 마을 — app shell: auth, home, village map, records, ranking, settings.
 * Shares the guest account (token in IndexedDB) with the portal, BLOCK FLOW and STROOP.
 */
import { api, ApiError, setToken } from '../net'
import { consumeMemberTicket } from '../member'
import { kvDel, kvGet, kvSet } from '../storage'
import { AVATAR_COLORS, AVATAR_GLYPHS, faceHtml } from '../avatar'
import { CHAPTERS, KIND_INFO, STAGES, chapterOf, stageDef, type Kind } from '../../src/memory/engine'
import { memTargets } from '../../src/memory/targets'
import { $, S, closeOverlay, esc, fmt, ico, initial, openOverlay, pct, saveSettings, sfx, show, stageOf, starsHtml, toast, type Progress, type Tab } from './state'
import { begin, debugState, flushMemoryQueue, openStage, handleBack } from './play'
import { installShell } from '../shell'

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
    S.progress = (await kvGet<Progress>('memoryProgress')) || null
    return
  }
  try {
    S.progress = await api<Progress>('/memory/progress')
    await kvSet('memoryProgress', S.progress)
  } catch {
    S.progress = (await kvGet<Progress>('memoryProgress')) || null
  }
}

S.refresh = async () => {
  await flushMemoryQueue()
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

function hudHtml() {
  const p = S.profile
  const pctXp = p ? Math.round((p.levelXp / p.levelNeed) * 100) : 0
  return `<div class="hud">
    <a class="rb glass" href="/" aria-label="트레이닝센터 메인으로" id="btn-portal">${ico('i-back')}</a>
    <div class="ava" style="--av:${avColor(p?.avatar ?? 0)}">${initial(p?.nickname)}${faceHtml(p?.charId)}<span class="lv">Lv.${p?.level ?? 1}</span></div>
    <div class="xp"><small>${p ? `${esc(p.nickname)} · 다음 레벨까지 ${fmt(p.levelNeed - p.levelXp)} XP` : '게스트'}</small><div class="bar"><i style="width:${pctXp}%"></i></div></div>
    <button class="cur" type="button" id="btn-settings" aria-label="설정">${ico('i-gear')}</button>
  </div>`
}

/* ================================================================ home */
const VILLAGE_SVG = `<svg viewBox="0 0 390 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <circle cx="330" cy="34" r="34" fill="#FFE9A0" opacity=".45"/><circle cx="330" cy="34" r="20" fill="#FFD25C"/>
  <g fill="#fff" opacity=".95"><ellipse cx="70" cy="34" rx="30" ry="11"/><ellipse cx="92" cy="27" rx="20" ry="12"/><ellipse cx="220" cy="22" rx="24" ry="9"/><ellipse cx="238" cy="17" rx="15" ry="9"/></g>
  <path d="M0 104 Q 80 66 170 94 T 390 86 V150 H0z" fill="#8ED07A"/><path d="M0 126 Q 120 98 230 120 T 390 114 V150 H0z" fill="#6FBF5E"/>
  <path d="M150 150 Q 196 134 170 120" stroke="#F3E2B6" stroke-width="12" fill="none" stroke-linecap="round"/>
  <rect x="40" y="90" width="54" height="36" fill="#FFF4E0"/><polygon points="34,92 67,66 100,92" fill="#FF8A6B"/><rect x="50" y="100" width="14" height="13" rx="2" fill="url(#gWin)"/><rect x="72" y="108" width="13" height="18" rx="2" fill="#6A3F25"/>
  <use href="#d-tree" x="94" y="92" width="26" height="32"/>
  <rect x="120" y="74" width="62" height="46" fill="#FFE7C2"/><polygon points="112,77 151,46 190,77" fill="#5FD6B0"/><rect x="129" y="86" width="14" height="13" rx="2" fill="url(#gWin)"/><rect x="159" y="86" width="14" height="13" rx="2" fill="#9CC8F0"/><rect x="144" y="102" width="14" height="18" rx="2" fill="#6A3F25"/>
  <rect x="206" y="86" width="58" height="38" fill="#FFF0D6"/><rect x="202" y="80" width="66" height="10" rx="3" fill="#FFC56B"/><path d="M206 90h58" stroke="#C9861E" stroke-width="2" stroke-dasharray="7 7"/><rect x="213" y="97" width="44" height="15" rx="3" fill="url(#gWin)"/>
  <rect x="282" y="74" width="50" height="46" fill="#E8F0FF"/><polygon points="276,77 307,50 338,77" fill="#9C8BFF"/><rect x="290" y="84" width="12" height="11" rx="2" fill="url(#gWin)"/><rect x="312" y="84" width="12" height="11" rx="2" fill="url(#gWin)"/><rect x="290" y="101" width="12" height="11" rx="2" fill="#9CC8F0"/><rect x="312" y="101" width="12" height="11" rx="2" fill="url(#gWin)"/>
  <use href="#d-tree" x="262" y="94" width="24" height="30"/>
  <rect x="346" y="98" width="40" height="28" fill="#FFF4E0"/><polygon points="341,100 366,82 391,100" fill="#FF8A6B"/><rect x="354" y="106" width="10" height="10" rx="2" fill="url(#gWin)"/>
  <use href="#d-lamp" x="188" y="92" width="20" height="30"/>
</svg>`

function renderHome() {
  const pr = S.progress
  const sm = pr?.summary
  const rec = sm?.recommended || 1
  const st = stageOf(rec)
  const ch = chapterOf(rec)
  const def = stageDef(rec)
  const daily = pr?.daily
  const tag = !st?.plays ? (rec === 1 ? '처음 시작' : '다음 도전') : st.cleared ? '별 3개 도전' : '이어서 하기'
  $('scr-home').innerHTML = `
    ${hudHtml()}
    <div class="scroll home-scroll">
      <div class="vill">${VILLAGE_SVG}</div>
      <div class="title"><p class="series">BRAIN TOUCH</p><h1>기억의 마을</h1><p class="en">MEMORY VILLAGE</p></div>
      <button class="cont glass" type="button" id="cont-card">
        <span class="tag">${tag}</span>
        <span class="badge">${ico(ch.icon)}</span>
        <span class="tx"><b>${ch.n}장 · ${ch.place}</b><small>${ch.game} · ${def.idx}단계${def.boss ? ' 보스' : ''}</small><span class="st">${starsHtml(st?.stars || 0, 19)}</span></span>
      </button>
      <button class="daily glass" type="button" id="daily-card">
        <span class="mi"><span>${ico('i-grid')}</span><span>${ico('p-door')}</span><span>${ico('p-phone')}</span></span>
        <span class="tx"><b>오늘의 기억</b><small>${daily?.best ? `오늘 최고 ${fmt(daily.best)}점` : '매일 4가지 · 모두 같은 문제'}</small></span>
        <span class="go">도전 ›</span>
      </button>
      <div class="qs">
        <div class="glass"><small>기억 폭</small><b>${sm?.span || 0}<span>칸</span></b></div>
        <div class="glass"><small>기억 지수</small><b class="g">${sm?.memIndex ?? '-'}</b></div>
        <div class="glass"><small>클리어</small><b>${sm?.cleared || 0}<span>/${sm?.playable || 30}</span></b></div>
      </div>
    </div>
    <div class="home-foot"><button class="b3 play" type="button" id="btn-play">${ico('i-play')}${st?.plays ? '이어서 플레이' : `${ch.place} ${def.idx}단계 시작`}</button></div>`
  const go = () => { sfx.unlock(); openStage(rec) }
  $('btn-play').addEventListener('click', go)
  $('cont-card').addEventListener('click', go)
  $('daily-card').addEventListener('click', () => { sfx.unlock(); openStage(0) })
  $('btn-settings').addEventListener('click', openSettings)
}

/* ================================================================ village map */
function renderMap() {
  const pr = S.progress
  const sm = pr?.summary
  const rec = sm?.recommended || 1
  const recCh = stageDef(rec).chapter
  $('scr-map').innerHTML = `
    <div class="hud map-hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a>
      <div class="ttl"><b>기억의 마을</b><small>10장 · 30단계</small></div>
      <div class="cur"><span class="ic"><svg><use href="#star"/></svg></span>${sm?.stars || 0}<span class="t3">/${sm?.maxStars || 54}</span></div></div>
    <div class="scroll map-scroll" id="map-scroll"><div class="map" id="map"></div></div>
    <div class="mbar glass" id="mbar"></div>`
  const scrollEl = $('map-scroll')
  const W = Math.min(scrollEl.clientWidth, 484)
  const STEP = 96
  const top = 70
  const H = top + STEP * 9 + 120
  const xL = W * 0.36, xR = W * 0.62
  const pts = CHAPTERS.map((c, i) => ({ c, x: i === 9 ? W * 0.5 : i % 2 === 0 ? xL : xR, y: H - 80 - i * STEP }))
  let d = `M${pts[0].x} ${pts[0].y + 60} L${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    d += ` C${a.x} ${a.y - STEP * 0.5} ${b.x} ${b.y + STEP * 0.5} ${b.x} ${b.y}`
  }
  const chDone = (n: number) => STAGES.filter((s) => s.chapter === n && s.available).every((s) => stageOf(s.n)?.cleared)
  const chStars = (n: number) => STAGES.filter((s) => s.chapter === n).reduce((a, s) => a + (stageOf(s.n)?.stars || 0), 0)
  const chOpen = (n: number) => STAGES.filter((s) => s.chapter === n).some((s) => stageOf(s.n)?.unlocked)
  let doneUpTo = 0
  for (let i = 0; i < pts.length; i++) if (chDone(i + 1) && CHAPTERS[i].available) doneUpTo = i + 1
  let doneD = ''
  if (doneUpTo) {
    const last = Math.min(doneUpTo, pts.length - 1)
    doneD = `M${pts[0].x} ${pts[0].y + 60} L${pts[0].x} ${pts[0].y}`
    for (let i = 1; i <= last; i++) {
      const a = pts[i - 1], b = pts[i]
      doneD += ` C${a.x} ${a.y - STEP * 0.5} ${b.x} ${b.y + STEP * 0.5} ${b.x} ${b.y}`
    }
  }
  const deco = [
    [W * 0.08, H - 150, 't'], [W * 0.86, H - 230, 'h'], [W * 0.1, H - 380, 'h'], [W * 0.88, H - 470, 't'],
    [W * 0.06, H - 600, 't'], [W * 0.86, H - 700, 'h'], [W * 0.12, H - 820, 'l'], [W * 0.84, H - 900, 't'],
  ] as [number, number, string][]
  let html = `<svg class="road" viewBox="0 0 ${W} ${H}" style="height:${H}px">
    <g fill="#A9DB8A">${[0.15, 0.45, 0.75].map((k, i) => `<ellipse cx="${i % 2 ? W * 0.85 : W * 0.15}" cy="${H * k}" rx="${W * 0.24}" ry="34"/>`).join('')}</g>
    ${deco.map(([x, y, k]) => `<use href="#${k === 't' ? 'd-tree' : k === 'h' ? 'd-hut' : 'd-lamp'}" x="${x - 16}" y="${y}" width="${k === 'h' ? 40 : 28}" height="${k === 'h' ? 36 : 38}"/>`).join('')}
    <path d="${d}" fill="none" stroke="#D9C48F" stroke-width="30" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="#F6E7BF" stroke-width="20" stroke-linecap="round"/>
    ${doneD ? `<path d="${doneD}" fill="none" stroke="#7FD9B0" stroke-width="20" stroke-linecap="round"/>` : ''}
    <path d="${d}" fill="none" stroke="rgba(160,120,40,.35)" stroke-width="2" stroke-dasharray="6 9"/></svg>`
  for (const p of pts) {
    const c = p.c
    const open = c.available && chOpen(c.n)
    const done = c.available && chDone(c.n)
    const now = c.n === recCh
    let cls = 'pl'
    if (!c.available) cls += ' soon'
    else if (now) cls += ' now'
    else if (done) cls += ' done'
    else if (!open) cls += ' lock'
    else cls += ' open'
    if (c.kind === 'boss') cls += ' boss'
    const right = p.x < W / 2
    const sub = !c.available ? '<small><span class="soonb">2차 업데이트</span></small>' : `<small>${starsHtml(Math.min(3, Math.round(chStars(c.n) / 3)), 14)} ${chStars(c.n)}/9</small>`
    html += `<button type="button" class="${cls}" data-ch="${c.n}" style="left:${p.x}px;top:${p.y}px" aria-label="${c.n}장 ${c.place}${c.available ? '' : ' 준비 중'}">
        ${c.kind === 'boss' ? `<svg class="cr"><use href="#i-crown"/></svg>` : ''}${ico(c.icon)}<span class="no">${c.n}</span>
        ${now ? `<span class="pin ${right ? 'l' : 'r'}" style="--av:${avColor(S.profile?.avatar ?? 0)}">${initial(S.profile?.nickname)}${faceHtml(S.profile?.charId)}</span>` : ''}</button>
      <div class="lab ${right ? '' : 'r'} ${c.available ? '' : 'lk'}" style="${right ? `left:${p.x + 44}px` : `right:${W - p.x + 44}px`};top:${p.y}px"><b>${c.place}</b><small>${c.game}</small>${sub}</div>`
  }
  const m = $('map')
  m.style.height = H + 'px'
  m.innerHTML = html
  m.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ch]')
    if (!b) return
    sfx.unlock()
    sfx.tap()
    const n = Number(b.dataset.ch)
    const c = CHAPTERS[n - 1]
    if (!c.available) return toast(`${c.n}장 ${c.place} · ${c.game} — 2차 업데이트에서 열려요`)
    selectChapter(n)
  })
  selectChapter(recCh)
  // scroll so the current place is visible above the bottom bar
  const cur = pts[recCh - 1]
  requestAnimationFrame(() => {
    // centre the current place in the band between the top bar and the bottom stage bar
    const box = scrollEl.getBoundingClientRect()
    const top = $('scr-map').querySelector('.map-hud')!.getBoundingClientRect().bottom - box.top
    const bottom = $('mbar').getBoundingClientRect().top - box.top
    scrollEl.scrollTop = Math.max(0, cur.y - (top + (bottom - top) * 0.55))
  })
}

let selCh = 1
function selectChapter(n: number) {
  selCh = n
  const c = CHAPTERS[n - 1]
  const stages = STAGES.filter((s) => s.chapter === n)
  const rec = S.progress?.summary.recommended || 1
  const pick = stages.find((s) => s.n === rec) || stages.find((s) => stageOf(s.n)?.unlocked && !stageOf(s.n)?.cleared) || [...stages].reverse().find((s) => stageOf(s.n)?.unlocked) || stages[0]
  const st = stageOf(pick.n)
  $('mbar').innerHTML = `
    <div class="tx"><small>${c.n}장 ${c.place}</small><b>${c.game}</b>
      <div class="sdots">${stages.map((s) => {
        const i = stageOf(s.n)
        const cl = s.n === pick.n ? 'on' : i?.cleared ? 'ok' : !i?.unlocked ? 'lk' : ''
        return `<button type="button" class="${cl}" data-stage="${s.n}" aria-label="${s.idx}단계">${i?.unlocked ? s.idx : ico('i-lock')}${i?.stars ? `<em>${'★'.repeat(i.stars)}</em>` : ''}</button>`
      }).join('')}</div></div>
    <button class="b3 play" type="button" id="btn-mplay" data-stage="${pick.n}">${st?.unlocked ? ico('i-play') + '플레이' : ico('i-lock') + '잠김'}</button>`
  $('mbar').querySelectorAll<HTMLElement>('[data-stage]').forEach((b) =>
    b.addEventListener('click', () => {
      sfx.unlock()
      openStage(Number(b.dataset.stage))
    })
  )
  document.querySelectorAll<HTMLElement>('#map .pl').forEach((e) => e.classList.toggle('sel', Number(e.dataset.ch) === n))
}

/* ================================================================ records (기억력 리포트) */
const KIND_ICON: Record<Kind, string> = { where: 'p-house', seq: 'p-door', digits: 'p-phone', pairs: 'p-cup', shop: 'p-cart', path: 'p-tree', names: 'p-people', appt: 'p-cal', change: 'p-sofa' }
async function renderRecords() {
  const el = $('scr-records')
  el.innerHTML = `<div class="hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a><div class="ttl"><b>기억력 리포트</b></div></div><div class="scroll" id="rec-body"><div class="loading"><span class="spinner"></span></div></div>`
  const body = $('rec-body')
  if (!S.token || !navigator.onLine) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 기록을 볼 수 있어요.</p>'
    return
  }
  let s: any
  try {
    s = await api('/memory/stats')
  } catch {
    body.innerHTML = '<p class="empty">기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'
    return
  }
  if (tab !== 'records') return
  if (!s.all.games) {
    body.innerHTML = '<p class="empty">아직 기록이 없어요.<br>1장 집부터 시작해 보세요!</p>'
    return
  }
  const idx = s.all.memIndex ?? 0
  const delta = s.memIndex4wAgo === null ? null : idx - s.memIndex4wAgo
  const C = 2 * Math.PI * 40
  const kinds = (Object.keys(KIND_INFO) as Kind[]).sort((a, b) => KIND_INFO[a].chapter - KIND_INFO[b].chapter).map((k) => ({ k, v: s.all.kinds[k] as number | null }))
  const played = kinds.filter((x) => x.v !== null)
  const weakest = played.length >= 2 ? played.reduce((a, b) => ((b.v as number) < (a.v as number) ? b : a)) : null
  body.innerHTML = `
    <div class="idx glass">
      <div class="ring"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="40" fill="none" stroke="rgba(29,39,72,.1)" stroke-width="10"/><circle cx="48" cy="48" r="40" fill="none" stroke="url(#gStar)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${((idx / 100) * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 48 48)"/></svg><b>${idx}</b></div>
      <div><h4>기억 지수 ${idx}</h4><p>${delta === null ? '모든 판의 정답 비율이에요' : `4주 전보다 <span class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta} ${delta >= 0 ? '▲' : '▼'}</span>`}<br>총 ${fmt(s.all.games)}판 · ${s.all.days}일 플레이</p></div>
    </div>
    <h3 class="sec-h">기억 종류별 정답률</h3>
    <div class="kbars glass">${kinds
      .map(({ k, v }) => `<div class="kb"><span class="ki">${ico(KIND_ICON[k])}</span><span class="kl">${KIND_INFO[k].skill}<small>${KIND_INFO[k].game}</small></span><span class="kt"><i style="width:${v ?? 0}%"></i></span><b>${v === null ? '-' : v + '%'}</b></div>`)
      .join('')}</div>
    <div class="qs">
      <div class="glass"><small>불빛 순서</small><b>${s.all.span.seq || '-'}<span>${s.all.span.seq ? '칸' : ''}</span></b></div>
      <div class="glass"><small>번호</small><b>${s.all.span.digits || '-'}<span>${s.all.span.digits ? '자리' : ''}</span></b></div>
      <div class="glass"><small>길</small><b>${s.all.span.path || '-'}<span>${s.all.span.path ? '칸' : ''}</span></b></div>
    </div>
    ${weakest ? `<div class="tip glass2"><span class="ti">${ico(KIND_ICON[weakest.k])}</span><p><b>${KIND_INFO[weakest.k].skill}이(가) 가장 낮아요.</b> ${CHAPTERS[KIND_INFO[weakest.k].chapter - 1].n}장 ${CHAPTERS[KIND_INFO[weakest.k].chapter - 1].place} 단계를 하루 한 번 다시 해 보세요.</p></div>` : ''}
    <h3 class="sec-h">최근 플레이</h3>
    <div class="rows">${(s.recent as any[]).slice(0, 10).map((r) => `<div class="rrow glass"><span class="no ${r.passed ? 'p' : ''}">${r.stage === 0 ? '오늘' : r.stage}</span>
      <div class="mid"><b>${fmt(r.score)}점 ${r.passed || r.stage === 0 ? '' : '<small class="warn">· 목표 미달</small>'}</b><small>${r.stage === 0 ? '오늘의 기억' : `${chapterOf(r.stage).place} ${stageDef(r.stage).idx}단계`} · 정확도 ${pct(r.accuracy)} · ${new Date(r.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })}</small></div>
      <div class="sc">${starsHtml(r.stars, 15)}</div></div>`).join('')}</div>
    <p class="note">게임 기록은 기억 습관을 돕기 위한 참고 지표이며, 의학적 진단을 대신하지 않습니다.<br>뉴로메트릭 회원 연동은 준비 중입니다.</p>`
}

/* ================================================================ ranking */
let rankPeriod = 'week'
async function renderRanking() {
  const el = $('scr-ranking')
  el.innerHTML = `<div class="hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a><div class="ttl"><b>랭킹</b></div></div>
    <div class="segc" id="rk-seg">${[['daily', '오늘의 기억'], ['week', '주간'], ['month', '월간'], ['all', '전체']].map(([k, l]) => `<button type="button" data-p="${k}" class="${k === rankPeriod ? 'on' : ''}">${l}</button>`).join('')}</div>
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
    const d = await api<any>(`/memory/rankings?period=${rankPeriod}`)
    if (tab !== 'ranking') return
    const daily = rankPeriod === 'daily'
    const row = (r: any) => `<div class="rrow glass ${S.profile && r.userId === S.profile.id ? 'me' : ''}"><span class="no">${r.rank}</span>
      <span class="av" style="--av:${avColor(r.avatar)}">${AVATAR_GLYPHS[((r.avatar % 12) + 12) % 12]}${faceHtml(r.charId)}</span>
      <div class="mid"><b>${esc(r.nickname)}</b><small>Lv.${r.level}${daily ? '' : r.topStage ? ` · 최고 ${chapterOf(r.topStage).place}` : ''}</small></div>
      <div class="sc">${fmt(r.score)}${daily ? '' : `<small>★ ${r.stars}</small>`}</div></div>`
    body.innerHTML = `<p class="note top">${fmt(d.participants)}명 참여 · ${daily ? `${esc(d.key)} 오늘의 기억 최고 점수` : '단계별 최고 점수의 합'} · KST</p>
      ${d.top.length ? `<div class="rows">${d.top.map(row).join('')}</div>` : '<p class="empty">아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!</p>'}
      <div class="myrank glass">${d.me ? `<span>나의 순위</span><b>${d.me.rank}위</b><span>${fmt(d.me.score)}점</span>` : '<span>이 기간 기록이 없어요</span>'}</div>`
  } catch {
    body.innerHTML = '<p class="empty">랭킹을 불러오지 못했어요.</p>'
  }
}

/* ================================================================ settings */
function openSettings() {
  const back = openOverlay(`<div class="modal sheet" id="settings-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <h2 class="m-title left">설정</h2>
    <label class="sw">효과음<input type="checkbox" id="set-sound" ${S.settings.sound ? 'checked' : ''}></label>
    <label class="sw">진동<input type="checkbox" id="set-haptic" ${S.settings.haptic ? 'checked' : ''}></label>
    <button class="sw" type="button" id="set-intro">게임 설명 다시 보기 <span class="t3">초기화</span></button>
    <p class="note">${S.profile?.provider === 'world' ? '닉네임은 원브레인월드 닉네임으로 표시돼요.' : S.profile?.provider === 'neuro' ? '닉네임은 뉴로메트릭 앱의 대화명으로 표시돼요.' : '닉네임 · 아바타는 트레이닝센터 메인 &gt; 내 정보에서 바꿀 수 있어요.'}</p>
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
  back.querySelector('#set-intro')!.addEventListener('click', () => {
    S.settings.seenIntro = []
    saveSettings()
    toast('다음 도전부터 게임 설명을 다시 보여 드려요')
  })
}

/* ================================================================ boot */
async function boot() {
  installShell({
    sfx,
    theme: 'memory',
    exclude: '#p-board *',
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
  S.progress = (await kvGet<Progress>('memoryProgress')) || null
  const h = location.hash.slice(1)
  const start: Tab = (['map', 'records', 'ranking'].includes(h) ? h : 'home') as Tab
  nav(start)
  await ensureAuth()
  await S.refresh()
  if (start === 'records' || start === 'ranking') nav(start)
  window.addEventListener('online', () => S.refresh())
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (new URLSearchParams(location.search).has('e2e')) (window as any).__memory = { S, debugState, openStage, begin, nav, memTargets, selectChapter: (n: number) => selectChapter(n), get selCh() { return selCh } }
  document.documentElement.dataset.ready = '1'
}
boot()
