/**
 * 포켓명상(함께 숨쉬기) — 화면 3개: ① 고르기 ② 함께 숨쉬기 ③ 마침.
 * 트레이닝센터 회원 계정(게스트·뉴로메트릭·원브레인월드)을 다른 게임과 같이 쓴다.
 */
import { api, ApiError, setToken } from '../net'
import { consumeMemberTicket } from '../member'
import { kvDel, kvGet, kvSet } from '../storage'
import { avatarHtml } from '../avatar'
import { installShell } from '../shell'
import { showRewards } from '../rewards'
import { PROGRAMS, PROGRAM_ORDER, durationLabel, fmtMs, nextCycleStart, programById, type Program, type ProgramId } from '../../src/meditation/programs'
import { BEAT_MS } from '../../src/meditation/rules'
import { Breather, type MyKind } from './breath'
import { enableSpeed, getSpeed, isDevHost, observe, serverNow, syncClock } from './clock'
import { DISCLAIMER, EVIDENCE, HOW, SAFETY } from './copy'
import { Room, type Person } from './room'
import { msound } from './sound'
import { $, S, closeOverlay, esc, ls, openOverlay, show, toast } from './state'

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

/* ================================================================ 고르기 */
let roomTimer = 0
let rooms: Record<string, number> = {}
let myStats: { todayMin: number; streak: number; total: number } | null = null

const roomText = (n: number) => (n > 0 ? `지금 ${n}명이 함께 숨쉬고 있어요` : '먼저 시작해 보세요')

function renderPick() {
  const anon = ls.get('anon') === '1'
  const stats = myStats && (myStats.todayMin > 0 || myStats.streak > 0) ? `<p class="pm-stats" id="pm-stats">오늘 ${myStats.todayMin}분${myStats.streak > 0 ? ` · 연속 ${myStats.streak}일` : ''}</p>` : '<p class="pm-stats" id="pm-stats" hidden></p>'
  $('scr-pick').innerHTML = `
    <header class="pm-head">
      <a class="pm-back" href="/" id="btn-portal" aria-label="트레이닝센터로 돌아가기">‹ 트레이닝센터</a>
    </header>
    <div class="pm-title"><h1>포켓명상</h1><p>함께 숨쉬기</p></div>
    ${stats}
    <ul class="pm-cards" id="pm-cards">
      ${PROGRAM_ORDER.map((id) => {
        const p = programById(id)!
        return `<li class="pm-cardwrap">
          <button type="button" class="pm-card" data-p="${p.id}" id="card-${p.id}">
            <span class="pm-card-t">${esc(p.name)}</span>
            <span class="pm-card-s">${esc(p.short)}</span>
            <span class="pm-card-m"><b>${durationLabel(p)}</b><i class="pm-room" data-room="${p.id}">${roomText(rooms[p.id] || 0)}</i></span>
          </button>
          <button type="button" class="pm-ev" data-ev="${p.id}">근거: ${esc(EVIDENCE[p.id].short)}</button>
        </li>`
      }).join('')}
    </ul>
    <div class="pm-opts">
      <label class="pm-sw"><input type="checkbox" id="opt-anon" ${anon ? 'checked' : ''}><span>이름 없이 함께하기</span></label>
      <label class="pm-sw"><input type="checkbox" id="opt-sound" ${msound.enabled ? 'checked' : ''}><span>소리 켜기</span></label>
    </div>
    <p class="pm-safe">${esc(SAFETY)}<br>${esc(DISCLAIMER)}</p>`
  document.querySelectorAll<HTMLElement>('.pm-card').forEach((b) => b.addEventListener('click', () => begin(b.dataset.p as ProgramId)))
  document.querySelectorAll<HTMLElement>('.pm-ev').forEach((b) => b.addEventListener('click', () => openEvidence(b.dataset.ev as ProgramId)))
  $<HTMLInputElement>('opt-anon').addEventListener('change', (e) => ls.set('anon', (e.target as HTMLInputElement).checked ? '1' : '0'))
  $<HTMLInputElement>('opt-sound').addEventListener('change', (e) => {
    msound.setEnabled((e.target as HTMLInputElement).checked)
    if (msound.enabled) { msound.unlock(); setTimeout(() => msound.play('in'), 150) }
  })
}

function paintRooms() {
  document.querySelectorAll<HTMLElement>('[data-room]').forEach((el) => {
    el.textContent = roomText(rooms[el.dataset.room!] || 0)
    el.classList.toggle('on', (rooms[el.dataset.room!] || 0) > 0)
  })
}
async function loadRooms() {
  try {
    const r = await api<{ rooms: Record<string, number> }>('/meditation/rooms', { timeout: 6000 })
    rooms = r.rooms
    paintRooms()
  } catch { /* 다음에 다시 */ }
}
async function loadMe() {
  try { myStats = await api('/meditation/me', { timeout: 6000 }) } catch { /* 기록은 없어도 됨 */ }
}
function startRoomPolling() {
  stopRoomPolling()
  void loadRooms()
  roomTimer = window.setInterval(() => { if (!document.hidden) void loadRooms() }, 10_000)
}
function stopRoomPolling() { clearInterval(roomTimer) }

function openEvidence(id: ProgramId) {
  const e = EVIDENCE[id]
  const p = programById(id)!
  openOverlay(`<div class="sheet">
    <h2>${esc(p.name)}</h2>
    <ul class="pm-how">${HOW[id].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <h3>근거 논문</h3>
    <ul class="pm-how">${e.lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="pm-cite">${esc(e.cite)}</p>
    <p class="pm-cite"><a href="${e.url}" target="_blank" rel="noopener noreferrer">논문 원문 보기</a></p>
    <p class="pm-safe">${esc(DISCLAIMER)}</p>
    <button type="button" class="pm-btn" data-close>닫기</button>
  </div>`)
}

/** 딥링크(?program=)로 왔을 때: 고르기 없이 준비 화면(설명 + 시작) */
function openReady(id: ProgramId) {
  const p = programById(id)!
  const back = openOverlay(`<div class="sheet">
    <h2>${esc(p.name)}</h2>
    <p class="pm-sheet-s">${esc(p.short)} · ${durationLabel(p)}</p>
    <ul class="pm-how">${HOW[id].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <button type="button" class="pm-btn main" id="btn-ready-go">시작하기</button>
    <button type="button" class="pm-btn" data-close>다른 호흡 고르기</button>
  </div>`)
  back.querySelector('#btn-ready-go')!.addEventListener('click', () => { closeOverlay(); begin(id) })
}

/* ================================================================ 함께 숨쉬기 */
interface Run {
  p: Program
  sessionId: string
  startAt: number
  br: Breather
  room: Room
  beatT: number
  myState: 'preparing' | 'breathing' | 'resting'
  finished: boolean
  hiddenAt: number
  vibrate: boolean
}
let run: Run | null = null
let wake: any = null

async function lockScreen() {
  try {
    if ('wakeLock' in navigator) {
      wake = await (navigator as any).wakeLock.request('screen')
      wake.addEventListener?.('release', () => { wake = null })
    }
  } catch { /* 안 되는 기기는 그대로 */ }
}
function unlockScreen() {
  try { wake?.release() } catch { /* ignore */ }
  wake = null
}

async function begin(id: ProgramId) {
  const p = programById(id)
  if (!p || run) return
  msound.unlock() // 사용자가 누른 순간 (iOS 오디오 잠금 해제)
  if (!ls.get('seenSafety')) {
    const back = openOverlay(`<div class="sheet">
      <h2>시작하기 전에</h2>
      <p class="pm-big">멈추기가 불편하면 숨을 참지 말고 편하게 쉬세요.<br>어지러우면 바로 멈추세요.</p>
      <button type="button" class="pm-btn main" id="btn-safe-ok">확인했어요</button>
    </div>`, { closable: false })
    back.querySelector('#btn-safe-ok')!.addEventListener('click', () => { ls.set('seenSafety', '1'); closeOverlay(); void begin(id) })
    return
  }
  const first = !ls.get('seenWake')
  stopRoomPolling()
  $('scr-breath').innerHTML = breathHtml(p)
  show('breath')
  $('pm-label').textContent = '연결하는 중'
  $('pm-sub').textContent = '잠시만 기다려 주세요'
  await syncClock()
  let startAt = 0
  let sessionId = ''
  try {
    const r = await api<{ sessionId: string; startAt: number }>('/meditation/start', { body: { program: p.id, anon: ls.get('anon') === '1' }, timeout: 8000 })
    sessionId = r.sessionId
    startAt = r.startAt
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 403)) toast('연결이 잘 안 돼요. 잠시 후 다시 해 보세요', 3500)
    show('pick')
    startRoomPolling()
    return
  }
  // 개발 미리보기 전용 빠른 시계: 서버가 준 시작 시각 대신 빠른 시계 기준으로 다시 계산
  if (getSpeed() > 1) startAt = nextCycleStart(p, serverNow(), 3000)
  ls.set('seenWake', '1')
  if (first && !('wakeLock' in navigator && /Android|iP(hone|ad)/i.test(navigator.userAgent) === false)) toast('화면이 꺼지지 않게 해 주세요', 3500)
  void lockScreen()

  const me = S.profile
  const room = new Room($('pm-room'), { nick: me?.nickname || '나', charId: me?.charId, avatar: me?.avatar ?? 0 })
  room.onJoin = (names) => {
    toast(names.length === 1 ? `${names[0]}님이 함께해요` : `${names[0]}님 외 ${names.length - 1}명이 함께해요`, 3000)
    msound.play('join', 0.8)
    paintTogether()
  }
  const br = new Breather($('scr-breath'), p, startAt, {
    onInhale: () => { room.onInhale(); paintTogether() },
    onState: (k: MyKind) => {
      const st = k === 'breath' ? 'breathing' : k === 'rest' ? 'resting' : 'preparing'
      if (run) run.myState = st
      room.setMyState(st)
      if (k === 'breath') $('scr-breath').classList.add('going')
    },
    onDone: () => void finishRun(false),
    onPhase: () => { if (run?.vibrate) { try { navigator.vibrate?.(30) } catch { /* ignore */ } } },
  })
  run = { p, sessionId, startAt, br, room, beatT: 0, myState: 'preparing', finished: false, hiddenAt: 0, vibrate: ls.get('vib') === '1' }
  $('pm-snd').addEventListener('click', toggleSound)
  $('pm-vib')?.addEventListener('click', toggleVib)
  $('pm-quit').addEventListener('click', askQuit)
  paintSoundBtn()
  paintTogether()
  br.start()
  void beat()
}

function paintTogether() {
  if (!run) return
  const n = run.room.count
  $('pm-together').textContent = n > 1 ? `함께 ${n}명` : '혼자'
}
function paintSoundBtn() {
  const b = $('pm-snd')
  b.textContent = msound.enabled ? '소리 켜짐' : '소리 꺼짐'
  b.setAttribute('aria-pressed', String(msound.enabled))
  const v = document.getElementById('pm-vib')
  if (v && run) { v.textContent = run.vibrate ? '진동 켜짐' : '진동 꺼짐'; v.setAttribute('aria-pressed', String(run.vibrate)) }
}
function toggleSound() {
  msound.setEnabled(!msound.enabled)
  if (msound.enabled) msound.unlock()
  paintSoundBtn()
}
function toggleVib() {
  if (!run) return
  run.vibrate = !run.vibrate
  ls.set('vib', run.vibrate ? '1' : '0')
  if (run.vibrate) try { navigator.vibrate?.(30) } catch { /* ignore */ }
  paintSoundBtn()
}

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
function breathHtml(p: Program): string {
  return `<div class="pm-top">
      <button type="button" class="pm-quit" id="pm-quit" aria-label="그만하기">‹ 그만하기</button>
      <b class="pm-prog">${esc(p.name)}</b>
      <span class="pm-together" id="pm-together" aria-live="polite">혼자</span>
    </div>
    <div class="pm-stage">
      <div class="pm-orbwrap" id="pm-orbwrap">
        <i class="pm-ripple"></i><i class="pm-ripple r2"></i><i class="pm-ripple r3"></i>
        <div class="pm-orb" id="pm-orb"></div>
        <div class="pm-count" id="pm-count" aria-hidden="true"></div>
      </div>
      <h2 class="pm-label" id="pm-label" aria-live="polite"></h2>
      <p class="pm-sub" id="pm-sub"></p>
      <p class="pm-meta" id="pm-meta"></p>
    </div>
    <div class="pm-roomwrap" id="pm-room">${Room.shell()}</div>
    <div class="pm-foot">
      <div class="pm-bar" id="pm-bar"><i></i></div>
      <p class="pm-remain" id="pm-remain"></p>
      <div class="pm-footbtns"><button type="button" class="pm-mini" id="pm-snd"></button>${canVibrate ? '<button type="button" class="pm-mini" id="pm-vib"></button>' : ''}</div>
      <p class="pm-safe">${esc(SAFETY)} ${esc(DISCLAIMER)}</p>
    </div>`
}

/* ---------------------------------------------------------- 출석 (5초마다) */
async function beat() {
  const r = run
  if (!r || r.finished) return
  clearTimeout(r.beatT)
  try {
    const t0 = Date.now()
    const d = await api<{ now: number; count: number; people: Person[] }>('/meditation/beat', { body: { sessionId: r.sessionId, state: r.myState }, timeout: 6000 })
    const t1 = Date.now()
    if (run !== r || r.finished) return
    observe(d.now, t0, t1)
    r.room.update(d.people)
    paintTogether()
  } catch (e) {
    if (run === r && e instanceof ApiError && (e.status === 409 || e.status === 404)) return void lost()
    // 잠깐 끊긴 네트워크는 무시하고 다음 출석 때 다시
  }
  if (run === r && !r.finished) r.beatT = window.setTimeout(beat, BEAT_MS)
}

/** 다른 기기에서 열었거나 오래 떠나 있어서 방에서 빠진 경우 */
function lost() {
  const r = run
  if (!r) return
  r.finished = true
  r.br.stop()
  clearTimeout(r.beatT)
  unlockScreen()
  const p = r.p
  run = null
  openOverlay(`<div class="sheet">
    <h2>잠시 자리를 비우셨네요</h2>
    <p class="pm-big">다시 함께 숨쉴까요?</p>
    <button type="button" class="pm-btn main" id="btn-rejoin">다시 함께하기</button>
    <button type="button" class="pm-btn" id="btn-rejoin-no">그만할게요</button>
  </div>`, { closable: false })
  $('btn-rejoin').addEventListener('click', () => { closeOverlay(); void sendFinish(r.sessionId).finally(() => begin(p.id)) })
  $('btn-rejoin-no').addEventListener('click', () => { closeOverlay(); void sendFinish(r.sessionId); goPick() })
}

function sendFinish(sessionId: string, early = true) {
  return api<any>('/meditation/finish', { body: { sessionId, stoppedEarly: early }, timeout: 8000 }).catch(() => null)
}

function askQuit() {
  const r = run
  if (!r) return
  const back = openOverlay(`<div class="sheet">
    <h2>지금 그만할까요?</h2>
    <p class="pm-big">함께한 만큼만 기록돼요</p>
    <button type="button" class="pm-btn main" id="btn-keep">계속 함께하기</button>
    <button type="button" class="pm-btn" id="btn-stop">그만하기</button>
  </div>`)
  back.querySelector('#btn-keep')!.addEventListener('click', closeOverlay)
  back.querySelector('#btn-stop')!.addEventListener('click', () => { closeOverlay(); void finishRun(true) })
}

async function finishRun(early: boolean) {
  const r = run
  if (!r || r.finished) return
  r.finished = true
  r.br.stop()
  clearTimeout(r.beatT)
  unlockScreen()
  run = null
  if (!early) msound.play('done')
  const res = await sendFinish(r.sessionId, early)
  renderEnd(r.p, res, early)
}

/* ================================================================ 마침 */
function renderEnd(p: Program, res: any, early: boolean) {
  const sec = res?.sec ?? 0
  const done = !!res?.completed
  const faces: any[] = res?.togetherFaces || []
  const today = res?.today
  const lines: string[] = []
  if (done) lines.push(`${esc(p.name)} ${durationLabel(p)}${res.together > 0 ? ` · 함께한 분 ${res.together}명` : ''}`)
  else lines.push(sec >= 10 ? `${fmtMs(sec * 1000)} 함께했어요` : '잠깐 함께했어요')
  if (today && (today.min > 0 || res.streak > 0)) lines.push(`오늘 ${today.min}분${res.streak > 0 ? ` · 연속 ${res.streak}일` : ''}`)
  $('scr-end').innerHTML = `
    <div class="pm-endbox">
      <div class="pm-endorb" aria-hidden="true"></div>
      <h1>${done ? '잘하셨어요' : '수고하셨어요'}</h1>
      ${lines.map((l, i) => `<p class="${i === 0 ? 'pm-end1' : 'pm-end2'}">${l}</p>`).join('')}
      ${faces.length ? `<div class="pm-endfaces">${faces.map((f) => `<span class="pm-endface">${avatarHtml(f.avatar, 'pm-av', f.charId)}<i>${esc(f.nick)}</i></span>`).join('')}</div><p class="pm-end2">함께해 주셔서 고마워요</p>` : ''}
    </div>
    <div class="pm-endbtns">
      <button type="button" class="pm-btn main" id="btn-again">한 번 더</button>
      <button type="button" class="pm-btn" id="btn-end">끝내기</button>
    </div>
    <p class="pm-safe">${esc(DISCLAIMER)}</p>`
  show('end')
  $('btn-again').addEventListener('click', () => void begin(p.id))
  $('btn-end').addEventListener('click', goPick)
  void showRewards(res?.rewards)
  void early
}

async function goPick() {
  closeOverlay()
  show('pick')
  await loadMe()
  renderPick()
  startRoomPolling()
}

/* ================================================================ 앱 전환·종료 */
document.addEventListener('visibilitychange', () => {
  const r = run
  if (!r) return
  if (document.hidden) {
    r.hiddenAt = Date.now()
  } else {
    const away = r.hiddenAt ? Date.now() - r.hiddenAt : 0
    r.hiddenAt = 0
    void lockScreen()
    // 30초 이내면 그대로 이어짐 (숨은 서버 시계로 계속 돌았으므로 바로 맞음). 넘으면 「다시 함께하기」
    if (away > 30_000) lost()
    else void beat()
  }
})
window.addEventListener('pagehide', (e) => {
  const r = run
  if (!r || (e as PageTransitionEvent).persisted) return
  try { navigator.sendBeacon('/api/meditation/leave', new Blob([JSON.stringify({ sessionId: r.sessionId })], { type: 'text/plain' })) } catch { /* ignore */ }
})

/* ================================================================ boot */
async function boot() {
  installShell({
    sfx: msound,
    theme: 'meditation',
    onBack: () => {
      if ($('scr-breath').classList.contains('on') && run) {
        askQuit()
        return true
      }
      if ($('scr-end').classList.contains('on')) {
        void goPick()
        return true
      }
      return false
    },
  })
  const q = new URLSearchParams(location.search)
  const sp = Number(q.get('speed'))
  if (sp > 1) enableSpeed(sp)
  show('pick')
  renderPick()
  await ensureAuth()
  await Promise.all([loadMe(), loadRooms()])
  renderPick()
  startRoomPolling()
  const want = q.get('program')
  if (want && programById(want)) openReady(want as ProgramId)
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {})
  if (q.has('e2e')) (window as any).__pm = { S, get run() { return run }, begin, serverNow, PROGRAMS, snapshot: () => run?.br.snapshot(), isDevHost }
  document.documentElement.dataset.ready = '1'
}
boot()
