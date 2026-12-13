/**
 * BRAIN TOUCH : 숨은그림 — app shell: auth, home, picture map, records, ranking, settings.
 * Shares the guest / 뉴로메트릭 member account (token in IndexedDB) with the other games.
 */
import { api, ApiError, setToken } from '../net'
import { consumeMemberTicket } from '../member'
import { kvDel, kvGet, kvSet } from '../storage'
import { AVATAR_COLORS, faceHtml } from '../avatar'
import { installShell } from '../shell'
import { CHAPTERS, MODE_KO, STAGE_COUNT, modeOf, sceneNoOf, type ScenesFile } from '../../src/hidden/engine'
import { I, magnifier, puffer, star, stars } from './art'
import { begin, debugState, flushHiddenQueue, handleBack, openStage, stageLabel } from './play'
import { $, S, closeOverlay, esc, fmt, img, isOpen, openOverlay, saveSettings, sceneOf, sfx, show, stageOf, toast, type Progress, type Tab } from './state'

let tab: Tab = 'home'
const avColor = (i: number) => AVATAR_COLORS[((i % 12) + 12) % 12]

/* ================================================================ data */
async function loadScenes() {
  try {
    const r = await fetch('/static/hidden/scenes.json', { cache: 'no-cache' })
    S.scenes = (await r.json()) as ScenesFile
    await kvSet('hiddenScenes', S.scenes)
  } catch {
    S.scenes = (await kvGet<ScenesFile>('hiddenScenes')) || null
  }
}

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
    S.progress = (await kvGet<Progress>('hiddenProgress')) || null
    return
  }
  try {
    S.progress = await api<Progress>('/hidden/progress')
    await kvSet('hiddenProgress', S.progress)
  } catch {
    S.progress = (await kvGet<Progress>('hiddenProgress')) || null
  }
}

S.refresh = async () => {
  await flushHiddenQueue()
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
  const sm = S.progress?.summary
  return `<span class="chip" aria-label="모은 별">${star(true, 22)}<b>${sm?.stars || 0}</b></span>`
}

/* ================================================================ home */
function renderHome() {
  const sm = S.progress?.summary
  const rec = sm?.recommended || 1
  const st = stageOf(rec)
  const scene = sceneOf(sceneNoOf(rec))
  const p = S.profile
  $('scr-home').innerHTML = `
    <div class="topbar">
      <a class="icb" href="/" aria-label="트레이닝센터 메인으로">${I.back}</a>
      <div class="who"><span class="av" style="--av:${avColor(p?.avatar ?? 0)}">${esc((p?.nickname || '나').charAt(0))}${faceHtml(p?.charId)}</span><span class="nm">${p ? esc(p.nickname) : '게스트'}<small>Lv.${p?.level ?? 1}</small></span></div>
      ${chips()}
    </div>
    <div class="scroll home-scroll">
      <div class="logo"><p class="series">BRAIN TOUCH</p><h1>숨은<span>그림</span></h1><p class="sub">틀린 곳 찾고, 숨은 물건 찾는 관찰 놀이</p></div>
      <div class="hero">
        <div class="frame">${scene ? `<img src="${img(scene.thumb || scene.a)}" alt="${esc(scene.title)}">` : ''}</div>
        <span class="glass">${magnifier(96)}</span>
        <span class="kkp">${puffer(70, 'wink')}</span>
      </div>
      <button class="card cont" type="button" id="cont-card">
        <span class="no">${stageLabel(rec)}</span>
        <span class="tx"><span class="tag">${!st?.plays ? (rec === 1 ? '처음 시작' : '다음 도전') : st.cleared ? '별 3개 도전' : '이어서 하기'}</span>
          <b>${scene ? esc(scene.title) : '첫 번째 그림'}</b><small>${MODE_KO[modeOf(rec)]} · ${scene ? `${scene.chapter}장 ${esc(scene.chapterName)}` : ''}</small></span>
      </button>
      <p class="note">${sm ? `${fmt(sm.cleared)}/${STAGE_COUNT}단계 완료 · 까꿍이 ${sm.kk}번 찾음` : '50장의 그림 · 100단계'}</p>
    </div>
    <div class="home-foot">
      <button class="fb grn big" type="button" id="btn-play" data-snd="start">${I.play}${st?.plays ? '이어서 찾기' : '찾기 시작'}</button>
      <div class="two">
        <button class="fb sky" type="button" id="btn-map">그림 지도</button>
        <button class="fb" type="button" id="btn-rank">랭킹</button>
        <button class="icb" type="button" id="btn-settings" aria-label="설정">${I.gear}</button>
      </div>
    </div>`
  const go = () => { sfx.unlock(); openStage(rec) }
  $('btn-play').addEventListener('click', go)
  $('cont-card').addEventListener('click', go)
  $('btn-map').addEventListener('click', () => nav('map'))
  $('btn-rank').addEventListener('click', () => nav('ranking'))
  $('btn-settings').addEventListener('click', openSettings)
}

/* ================================================================ map */
function stageBtn(n: number, rec: number) {
  const st = stageOf(n)
  const open = isOpen(n)
  const cls = !open ? 'lock' : st?.cleared ? 'done' : n === rec ? 'rec' : ''
  return `<button class="sbtn ${cls}" type="button" data-stage="${n}" aria-label="${stageLabel(n)} ${MODE_KO[modeOf(n)]}${open ? '' : ' (잠김)'}">
    ${open ? '' : I.lock.replace('class="ico"', 'class="ico" style="width:16px;height:16px"')}${MODE_KO[modeOf(n)]}<span class="stars">${stars(st?.stars || 0, 13)}</span></button>`
}
function renderMap() {
  const sm = S.progress?.summary
  const rec = sm?.recommended || 1
  const scenes = S.scenes?.scenes || []
  let html = ''
  for (const ch of CHAPTERS) {
    const list = scenes.filter((s) => s.chapter === ch.n)
    if (!list.length) continue
    const done = list.reduce((a, s) => a + (stageOf(s.no * 2 - 1)?.cleared ? 1 : 0) + (stageOf(s.no * 2)?.cleared ? 1 : 0), 0)
    html += `<div class="chap" id="chap-${ch.n}"><span class="cn" style="--cc:${ch.color}">${ch.n}</span><h3>${esc(ch.name)}</h3><small>${done}/${list.length * 2}</small></div><div class="scenes">`
    for (const s of list) {
      const open = isOpen(s.no * 2 - 1)
      html += `<div class="card scene ${open ? '' : 'locked'}" id="sc-${s.no}">
        <div class="th"><img loading="lazy" src="${img(s.thumb || s.a)}" alt="">${open ? '' : `<span class="lk">${I.lock}</span>`}</div>
        <span class="sn"><em>${s.no}.</em> ${esc(s.title)}</span>
        <div class="st2">${stageBtn(s.no * 2 - 1, rec)}${stageBtn(s.no * 2, rec)}</div></div>`
    }
    html += '</div>'
  }
  $('scr-map').innerHTML = `
    <div class="topbar">
      <a class="icb" href="/" aria-label="트레이닝센터 메인으로">${I.back}</a>
      <div class="ttl">그림 지도<small>6장 · 그림 ${scenes.length}장 · ${scenes.length * 2}단계</small></div>
      ${chips()}
    </div>
    <div class="scroll" id="map-scroll">${html || '<p class="empty">그림을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>'}</div>`
  $('map-scroll').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-stage]')
    if (b) { sfx.unlock(); openStage(Number(b.dataset.stage)) }
  })
  const target = document.getElementById('sc-' + sceneNoOf(rec))
  if (target && rec > 2) $('map-scroll').scrollTop = target.offsetTop - 70
}

/* ================================================================ records */
async function renderRecords() {
  $('scr-records').innerHTML = `<div class="topbar"><a class="icb" href="/" aria-label="트레이닝센터 메인으로">${I.back}</a><div class="ttl">내 기록</div></div><div class="scroll" id="rec-body"><div class="loading"><span class="spinner"></span></div></div>`
  const body = $('rec-body')
  if (!S.token || !navigator.onLine) {
    body.innerHTML = '<p class="empty">인터넷에 연결되면 기록을 볼 수 있어요.</p>'
    return
  }
  let s: any
  try {
    s = await api('/hidden/stats')
  } catch {
    body.innerHTML = '<p class="empty">기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'
    return
  }
  if (tab !== 'records') return
  if (!s.all.games) {
    body.innerHTML = `<div class="emptybox">${puffer(90, 'happy')}<p>아직 기록이 없어요.<br>첫 번째 그림부터 시작해 보세요!</p></div>`
    return
  }
  const a = s.all
  const sm = S.progress?.summary
  const recent = s.recent
    .map((r: any) => {
      const sc = sceneOf(sceneNoOf(r.stage))
      return `<div class="rrow"><span class="rk">${stageLabel(r.stage)}</span><span class="nm2">${esc(sc?.title || '')}<small>${MODE_KO[modeOf(r.stage)]} · ${r.found}곳 · 틀림 ${r.wrong} · ${Math.floor(r.sec / 60)}분 ${r.sec % 60}초${r.kk ? ' · 까꿍이' : ''}</small></span><span>${stars(r.stars, 14)}</span><b>${fmt(r.score)}</b></div>`
    })
    .join('')
  body.innerHTML = `
    <div class="card recbox">
      <div class="rgrid">
        <div><small>완료 단계</small><b>${sm?.cleared || 0}<span>/${STAGE_COUNT}</span></b></div>
        <div><small>모은 별</small><b>${sm?.stars || 0}<span>/${STAGE_COUNT * 3}</span></b></div>
        <div><small>까꿍이</small><b>${sm?.kk || 0}<span>번</span></b></div>
        <div><small>정확도</small><b>${a.accuracy === null ? '-' : a.accuracy}<span>${a.accuracy === null ? '' : '%'}</span></b></div>
        <div><small>평균 시간</small><b>${a.avgSec ? `${Math.floor(a.avgSec / 60)}:${String(a.avgSec % 60).padStart(2, '0')}` : '-'}</b></div>
        <div><small>참여한 날</small><b>${a.days}<span>일</span></b></div>
      </div>
    </div>
    <p class="note">정확도 = 맞게 누른 횟수 ÷ 전체 누른 횟수. 천천히 살펴보고 누를수록 올라가요.</p>
    <h3 class="sec-t">최근 기록</h3>${recent}`
}

/* ================================================================ ranking */
let rankPeriod = 'week'
async function renderRanking() {
  $('scr-ranking').innerHTML = `<div class="topbar"><a class="icb" href="/" aria-label="트레이닝센터 메인으로">${I.back}</a><div class="ttl">랭킹</div></div>
    <div class="seg" id="rk-seg">${[['day', '오늘'], ['week', '주간'], ['month', '월간'], ['all', '전체']].map(([k, l]) => `<button type="button" data-p="${k}" class="${k === rankPeriod ? 'on' : ''}">${l}</button>`).join('')}</div>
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
    const d = await api<any>('/hidden/rankings?period=' + rankPeriod)
    if (tab !== 'ranking') return
    const row = (r: any) => `<div class="rrow ${S.profile && r.userId === S.profile.id ? 'me' : ''}"><span class="rk">${r.rank}</span><span class="av" style="--av:${avColor(r.avatar)};width:36px;height:36px;font-size:15px">${esc(String(r.nickname).charAt(0))}${faceHtml(r.charId)}</span><span class="nm2">${esc(r.nickname)}<small>Lv.${r.level} · 별 ${r.stars}</small></span><b>${fmt(r.score)}</b></div>`
    body.innerHTML = `<p class="note" style="margin:0 0 4px">${fmt(d.participants)}명 참여 · 단계별 최고 점수의 합 · KST</p>
      ${d.top.length ? d.top.map(row).join('') : `<div class="emptybox">${puffer(80, 'wink')}<p>아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!</p></div>`}
      <div class="card myrank">${d.me ? `<span>나의 순위</span><b>${d.me.rank}위</b><span>${fmt(d.me.score)}점</span>` : '<span>이 기간 기록이 없어요</span>'}</div>`
  } catch {
    body.innerHTML = '<p class="empty">랭킹을 불러오지 못했어요.</p>'
  }
}

/* ================================================================ settings */
function openSettings() {
  const back = openOverlay(`<div class="card modal sheet" id="settings-modal">
    <button class="x" type="button" data-close aria-label="닫기">${I.x}</button>
    <h2 class="m-title left">설정</h2>
    <label class="sw">효과음<input type="checkbox" id="set-sound" ${S.settings.sound ? 'checked' : ''}></label>
    <label class="sw">진동<input type="checkbox" id="set-haptic" ${S.settings.haptic ? 'checked' : ''}></label>
    <label class="sw">큰 글씨<input type="checkbox" id="set-big" ${S.settings.big ? 'checked' : ''}></label>
    <p class="note">그림은 두 손가락으로 벌리거나 돋보기 버튼으로 크게 볼 수 있어요.<br>${S.profile?.provider === 'world' ? '닉네임은 원브레인월드 닉네임으로 표시돼요.' : S.profile?.provider === 'neuro' ? '닉네임은 뉴로메트릭 앱의 대화명으로 표시돼요.' : '닉네임 · 아바타는 트레이닝센터 메인 &gt; 내 정보에서 바꿀 수 있어요.'}</p>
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
}

/* ================================================================ boot */
async function boot() {
  installShell({
    sfx,
    theme: 'hidden',
    exclude: '.pic, .pic *',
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
  S.progress = (await kvGet<Progress>('hiddenProgress')) || null
  await loadScenes()
  const h = location.hash.slice(1)
  const start: Tab = (['map', 'records', 'ranking'].includes(h) ? h : 'home') as Tab
  nav(start)
  await ensureAuth()
  await S.refresh()
  if (start === 'records' || start === 'ranking') nav(start)
  window.addEventListener('online', () => S.refresh())
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (new URLSearchParams(location.search).has('e2e')) (window as any).__hidden = { S, debugState, openStage, begin, nav, toast }
  document.documentElement.dataset.ready = '1'
}
boot()
