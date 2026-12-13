/**
 * BRAIN TOUCH : STROOP — app shell: auth, home, world map, records, ranking, settings.
 * Shares the guest account (token in IndexedDB) with the portal and BLOCK FLOW.
 */
import { api, ApiError, setToken } from '../net'
import { consumeMemberTicket } from '../member'
import { kvDel, kvGet, kvSet } from '../storage'
import { AVATAR_COLORS, AVATAR_GLYPHS, faceHtml } from '../avatar'
import { CHAPTERS, STAGES, STAGE_COUNT, chapterOf, stageDef, targetsFor } from '../../src/stroop/engine'
import { $, S, esc, fmt, ico, initial, openOverlay, pct, saveSettings, sec, sfx, show, stageOf, starsHtml, toast, type Progress } from './state'
import { debugState, flushStroopQueue, openStage, handleBack } from './play'
import { installShell } from '../shell'

type Tab = 'home' | 'world' | 'records' | 'ranking'
let tab: Tab = 'home'
let worldChapter = 0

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
    S.progress = (await kvGet<Progress>('stroopProgress')) || null
    return
  }
  try {
    S.progress = await api<Progress>('/stroop/progress')
    await kvSet('stroopProgress', S.progress)
  } catch {
    S.progress = (await kvGet<Progress>('stroopProgress')) || null
  }
}

S.refresh = async () => {
  await flushStroopQueue()
  try {
    if (S.token && navigator.onLine) S.profile = (await api<{ user: any }>('/me')).user
  } catch { /* offline */ }
  await loadProgress()
  if (tab === 'home') renderHome()
  if (tab === 'world') renderWorld()
}

/* ================================================================ nav */
function nav(t: Tab) {
  tab = t
  show(t)
  history.replaceState(null, '', t === 'home' ? location.pathname + location.search : '#' + t)
  if (t === 'home') renderHome()
  if (t === 'world') renderWorld()
  if (t === 'records') renderRecords()
  if (t === 'ranking') renderRanking()
}
S.nav = nav
S.openStage = openStage

const avColor = (i: number) => AVATAR_COLORS[((i % 12) + 12) % 12]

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
function renderHome() {
  const pr = S.progress
  const sm = pr?.summary
  const rec = sm?.recommended || 1
  const st = stageOf(rec)
  const d = stageDef(rec)
  const ch = chapterOf(rec)
  const t = targetsFor(rec)
  const letters: [string, string, string][] = [['S', '#FF6B7A', '#D93348'], ['T', '#5AA2FF', '#2A63D6'], ['R', '#FFD452', '#E39A00'], ['O', '#4BE596', '#16A35A'], ['O', '#B98BFF', '#7A45E0'], ['P', '#FFA066', '#E2641C']]
  $('scr-home').innerHTML = `
    ${hudHtml()}
    <div class="scroll">
      <div class="logo" aria-label="STROOP">${letters.map(([l, c, cd], i) => `<span class="lt" style="--c:${c};--cd:${cd};rotate:${[-6, 3, -2, 4, -4, 5][i]}deg">${l}</span>`).join('')}</div>
      <p class="series">BRAIN TOUCH</p>
      <p class="kname">색과 글자의 대결</p>
      <button class="today glass" type="button" id="today-card">
        <span class="tag">${st?.cleared ? '별 3개 도전' : '오늘의 도전'}</span>
        <div class="row"><div class="hex">${rec}</div>
          <div style="flex:1;min-width:0"><h3>${d.title}</h3><p>${ch.n}장 ${ch.name} · ${ch.sub}</p><div class="stars">${starsHtml(st?.stars || 0)}</div></div></div>
        <div class="goalline">${st?.cleared ? '★★★ 목표' : '목표 점수'}<b>${fmt(st?.cleared ? t.s3 : t.pass)}점</b></div>
      </button>
      <div class="qs">
        <div class="glass"><small>최고 점수</small><b>${fmt(sm?.bestScore)}</b></div>
        <div class="glass"><small>연속 출석</small><b>${sm?.streak || 0}<span>일</span></b></div>
        <div class="glass"><small>클리어</small><b>${sm?.cleared || 0}<span>/${STAGE_COUNT}</span></b></div>
      </div>
    </div>
    <div class="home-foot"><button class="b3 play" type="button" id="btn-play">${ico('i-play')}${rec}단계 ${st?.plays ? '도전' : '플레이'}</button></div>`
  $('btn-play').addEventListener('click', () => { sfx.unlock(); openStage(rec) })
  $('today-card').addEventListener('click', () => { sfx.unlock(); openStage(rec) })
  $('btn-settings').addEventListener('click', openSettings)
}

/* ================================================================ world */
function currentChapter(): number {
  const rec = S.progress?.summary.recommended || 1
  return stageDef(rec).chapter
}

function renderWorld() {
  if (S.lastStage) {
    worldChapter = stageDef(S.lastStage).chapter
    S.lastStage = 0
  }
  if (!worldChapter) worldChapter = currentChapter()
  const pr = S.progress
  const sm = pr?.summary
  const ch = CHAPTERS[worldChapter - 1]
  const stages = STAGES.filter((s) => s.chapter === worldChapter)
  const chipState = (n: number) => {
    const ss = STAGES.filter((s) => s.chapter === n).map((s) => stageOf(s.n))
    return ss.every((x) => x?.cleared) ? 'done' : ''
  }
  $('scr-world').innerHTML = `
    <div class="hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a><div class="ttl">월드</div>
      <div class="cur"><span class="ic"><svg><use href="#star"/></svg></span>${sm?.stars || 0}<span style="color:var(--t3);font-size:13px">/${sm?.maxStars || 45}</span></div></div>
    <div class="chips" id="w-chips">${CHAPTERS.map((c) => `<button type="button" data-ch="${c.n}" class="${c.n === worldChapter ? 'on' : chipState(c.n)}" style="--cc1:${c.color[0]};--cc2:${c.color[1]}"><b>${c.n}</b>${c.name}</button>`).join('')}</div>
    <div class="scroll" id="world-scroll"><div class="world" id="world"></div>
      <p class="note">${ch.n}장 ${ch.name} · ${ch.sub}<br>목표 점수를 넘어야 다음 단계가 열려요 · 클리어한 단계는 언제든 다시 도전할 수 있어요</p></div>`
  $('w-chips').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ch]')
    if (!b) return
    worldChapter = Number(b.dataset.ch)
    renderWorld()
  })
  // map: 3 stages climbing upward, bottom → top, alternating sides
  const scrollEl = $('world-scroll')
  const W = Math.min(scrollEl.clientWidth, 484)
  // fit the 3-stage map into the visible area (small phones) — note sits below and scrolls
  const H = Math.round(Math.min(520, Math.max(330, scrollEl.clientHeight - 24)))
  const xs = [W * 0.3, W * 0.72, W * 0.36]
  const ys = [H - 126, H * 0.5, H * 0.18 + 22]
  const pts = stages.map((s, i) => ({ s, x: xs[i], y: ys[i] }))
  const startP: [number, number] = [W * 0.5, H + 20]
  const endP: [number, number] = [W * 0.8, -20]
  const all: [number, number][] = [startP, ...pts.map((p) => [p.x, p.y] as [number, number]), endP]
  const cr = (p: [number, number][]) => {
    let d = `M${p[0][0]} ${p[0][1]}`
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2
      d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6}, ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6}, ${p2[0]} ${p2[1]}`
    }
    return d
  }
  const doneIdx = pts.reduce((a, p, i) => (stageOf(p.s.n)?.cleared ? i + 1 : a), 0)
  const rec = sm?.recommended || 1
  let html = `<svg class="path" viewBox="0 0 ${W} ${H}"><path d="${cr(all)}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="30" stroke-linecap="round" transform="translate(0,6)"/>
    <path d="${cr(all)}" fill="none" stroke="#3B2F7E" stroke-width="30" stroke-linecap="round"/>
    ${doneIdx ? `<path d="${cr(all.slice(0, doneIdx + 2))}" fill="none" stroke="#FFD15C" stroke-width="7" stroke-dasharray="2 13" stroke-linecap="round"/>` : ''}</svg>`
  html += `<div class="ban" style="top:${H - 40}px;background:linear-gradient(180deg,${ch.color[0]},${ch.color[1]})">${ch.n}장 ${ch.name} <small>${ch.sub}</small></div>`
  for (const p of pts) {
    const info = stageOf(p.s.n)
    const unlocked = info ? info.unlocked : p.s.n === 1
    const isNow = p.s.n === rec && unlocked
    let cls = 'nd'
    let style = `left:${p.x}px;top:${p.y}px;`
    if (!unlocked) cls += ' lock'
    else if (isNow) cls += ' now'
    else style += `--c:${ch.color[0]};--cd:${ch.color[1]};`
    if (p.s.boss) cls += ' boss'
    let inner = unlocked ? String(p.s.n) : `<svg class="ico" style="width:24px;height:24px"><use href="#i-lock"/></svg>`
    if (p.s.boss) inner += `<svg class="crown"><use href="#i-crown"/></svg>`
    if (info?.stars) inner += `<span class="ns">${starsHtml(info.stars, 17)}</span>`
    else inner += `<span class="bl">${unlocked ? `목표 ${fmt(targetsFor(p.s.n).pass)}` : `${p.s.n}단계`}</span>`
    if (isNow) inner += `<span class="pin ${p.x < W / 2 ? 'r' : 'l'}" style="--av:${avColor(S.profile?.avatar ?? 0)}">${initial(S.profile?.nickname)}${faceHtml(S.profile?.charId)}</span>`
    html += `<button type="button" class="${cls}" style="${style}" data-stage="${p.s.n}" aria-label="${p.s.n}단계${unlocked ? '' : ' 잠김'}">${inner}</button>`
  }
  const w = $('world')
  w.style.height = H + 'px'
  w.innerHTML = html
  w.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-stage]')
    if (!b) return
    sfx.unlock()
    sfx.tap()
    openStage(Number(b.dataset.stage))
  })
}

/* ================================================================ records */
async function renderRecords() {
  const el = $('scr-records')
  el.innerHTML = `<div class="hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a><div class="ttl">내 기록</div></div><div class="scroll" id="rec-body"><div class="loading"><span class="spinner"></span></div></div>`
  const body = $('rec-body')
  if (!S.token || !navigator.onLine) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 기록을 볼 수 있어요.</p>'
    return
  }
  let s: any
  try {
    s = await api('/stroop/stats')
  } catch {
    body.innerHTML = '<p class="empty">기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'
    return
  }
  if (tab !== 'records') return
  if (!s.games) {
    body.innerHTML = '<p class="empty">아직 기록이 없어요.<br>1단계부터 도전해 보세요!</p>'
    return
  }
  const recent = (s.recent as any[]).slice().reverse()
  const pts = recent.map((r) => r.focus ?? 0)
  const W = 320, H = 90
  const xy = pts.map((v, i) => [pts.length === 1 ? W / 2 : 12 + (i * (W - 24)) / (pts.length - 1), H - 10 - (v / 100) * (H - 22)])
  const chart = `<svg viewBox="0 0 ${W} ${H}"><line x1="0" y1="${H - 10}" x2="${W}" y2="${H - 10}" stroke="rgba(255,255,255,.12)"/>
    ${xy.length > 1 ? `<polyline points="${xy.map((p) => p.join(',')).join(' ')}" fill="none" stroke="url(#gArc)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    ${xy.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${i === xy.length - 1 ? 6 : 4}" fill="${i === xy.length - 1 ? '#FFD15C' : '#fff'}"/>`).join('')}</svg>`
  const kv = (l: string, v: string, e: string) => `<div class="glass"><small>${l}</small><b>${v}</b><em>${e}</em></div>`
  body.innerHTML = `
    <h3 class="sec-h">집중 유지 지수 · 최근 ${pts.length}회</h3>
    <div class="chart glass">${chart}</div>
    <h3 class="sec-h">나의 두뇌 지표 (전체 평균)</h3>
    <div class="kv">
      ${kv('정확도', pct(s.accuracy), '맞힌 문제 비율')}
      ${kv('평균 반응', sec(s.avgRt), '정답을 누른 평균 시간')}
      ${kv('간섭 차이', s.interferenceMs === null ? '-' : sec(s.interferenceMs), '다른 색 − 같은 색 반응시간 (작을수록 좋음)')}
      ${kv('전환 지연', s.switchCostMs === null ? '-' : sec(s.switchCostMs), '규칙이 바뀐 직후 늦어진 시간')}
      ${kv('참기 성공', s.nogoErrorRate === null ? '-' : pct(1 - s.nogoErrorRate), '멈춤 카드에서 참은 비율')}
      ${kv('기억 정답', s.memoryAccuracy === null ? '-' : pct(s.memoryAccuracy), '"방금 전 색" 정답률')}
    </div>
    <h3 class="sec-h">최근 플레이 · 총 ${fmt(s.games)}판</h3>
    <div class="rows">${(s.recent as any[]).slice(0, 10).map((r) => `<div class="rrow glass"><span class="no ${r.passed ? 'p' : ''}">${r.stage}</span>
      <div class="mid"><b>${fmt(r.score)}점 ${r.passed ? '' : '<small style="color:#FFB27A">· 목표 미달</small>'}</b><small>정확도 ${pct(r.accuracy)} · 평균 ${sec(r.avgRt)} · ${new Date(r.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })}</small></div>
      <div class="sc">${starsHtml(r.stars, 15)}</div></div>`).join('')}</div>
    <p class="note">게임 기록은 두뇌 습관을 돕기 위한 참고 지표이며, 의학적 진단을 대신하지 않습니다.<br>뉴로메트릭 회원 연동은 준비 중입니다.</p>`
}

/* ================================================================ ranking */
let rankPeriod = 'week'
async function renderRanking() {
  const el = $('scr-ranking')
  el.innerHTML = `<div class="hud"><a class="rb glass" href="/" aria-label="트레이닝센터 메인으로">${ico('i-back')}</a><div class="ttl">랭킹</div></div>
    <div class="segc" id="rk-seg">${[['day', '일간'], ['week', '주간'], ['month', '월간'], ['all', '전체']].map(([k, l]) => `<button type="button" data-p="${k}" class="${k === rankPeriod ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="scroll" id="rk-body" style="margin-top:12px"><div class="loading"><span class="spinner"></span></div></div>`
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
    const d = await api<any>(`/stroop/rankings?period=${rankPeriod}`)
    if (tab !== 'ranking') return
    const row = (r: any) => `<div class="rrow glass ${S.profile && r.userId === S.profile.id ? 'me' : ''}"><span class="no">${r.rank}</span>
      <span class="av" style="--av:${avColor(r.avatar)}">${AVATAR_GLYPHS[((r.avatar % 12) + 12) % 12]}${faceHtml(r.charId)}</span>
      <div class="mid"><b>${esc(r.nickname)}</b><small>Lv.${r.level} · 최고 ${r.topStage}단계</small></div>
      <div class="sc">${fmt(r.score)}<small>★ ${r.stars}</small></div></div>`
    body.innerHTML = `<p class="note" style="margin:0 0 10px">${fmt(d.participants)}명 참여 · 단계별 최고 점수의 합 · KST</p>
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
    <h2 class="m-title" style="text-align:left">설정</h2>
    <label class="sw">효과음<input type="checkbox" id="set-sound" ${S.settings.sound ? 'checked' : ''}></label>
    <label class="sw">진동<input type="checkbox" id="set-haptic" ${S.settings.haptic ? 'checked' : ''}></label>
    <button class="sw" type="button" id="set-rules" style="width:100%">규칙 안내 다시 보기 <span style="color:var(--t3);font-size:14px">초기화</span></button>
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
  back.querySelector('#set-rules')!.addEventListener('click', () => {
    S.settings.seenRules = []
    saveSettings()
    toast('다음 도전부터 규칙 안내를 다시 보여드려요')
  })
}

/* ================================================================ boot */
async function boot() {
  installShell({
    sfx,
    theme: 'stroop',
    exclude: '#p-grid *',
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
  S.progress = (await kvGet<Progress>('stroopProgress')) || null
  const h = location.hash.slice(1)
  const start: Tab = (['world', 'records', 'ranking'].includes(h) ? h : 'home') as Tab
  nav(start)
  await ensureAuth()
  await S.refresh()
  if (start === 'records' || start === 'ranking') nav(start)
  window.addEventListener('online', () => S.refresh())
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (new URLSearchParams(location.search).has('e2e')) (window as any).__stroop = { S, debugState, openStage, nav }
  document.documentElement.dataset.ready = '1'
}
boot()
