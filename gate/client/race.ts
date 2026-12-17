// v30 5단계 다자간 지혜 경주(원본 지시서 §6 지혜 경주, §41, §60, §35 경주 화면, §36 경주 중 명상, §40 친구 응답 대기)
//  · 2~8명이 같은 세계의 같은 길에서 서버 시각으로 동시에 출발 → 장애물·아이템 → 관문 물음(모두 같은 난이도·같은 차례) → 정답이면 도착
//  · 경기 시간은 서버 시각. 오답 명상·친구 답 기다리기·카카오톡으로 넘어가 있는 동안에도 계속 흐른다
//  · 순위는 서버가 정답과 빠르기를 확인해 정한다. 먼저 도착하면 관전하며 응원할 수 있다
//  · 끊기면 기기에 경기방을 기억해 두었다가 다시 이어 달린다(새로고침해도)
//  · 미리보기 주소(서버 없음)에서는 가상 참가자 3명과 달린다(화면에 「미리보기」라고 밝힌다)
//  · 순위를 수행 수준이나 깨달음의 정도로 표시하지 않는다(§41)
import type { World } from './world'
import type { Together } from './together'
import type { Sound } from './audio'
import { serverOn, raceCall, getMe, api, type RaceView, type Other } from './net'
import { DemoRace, SoloRace, ranked, mmss, timeKo, lane, seededOrder, tourAt, STOP } from './racecore'
import { racePool, type Question, type Shown } from './quiz'
import { WORLDS, currentWorld } from './worlds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const SKEY = 'gow.race', NKEY = 'gow.racename', HKEY = 'gow.races'
const TICK_MS = 1500
type St = 'off' | 'lobby' | 'count' | 'run' | 'spect' | 'result'
const ERR: Record<string, string> = {
  not_found: '그런 경기방이 없거나 시간이 지나 닫혔습니다', started: '이미 출발한 경기방입니다', full: '경기방이 가득 찼습니다(8명)', need_two: '두 명 이상 모여야 출발할 수 있어요',
  not_host: '방을 만든 사람이 출발을 누릅니다', too_many: '오늘은 경기방을 너무 많이 만들었습니다', not_member: '이 경기방의 참가자가 아닙니다', not_done: '경기가 아직 끝나지 않았습니다',
  tour_closed: '지금은 공동 경주대회 시간이 아닙니다', tour_again: '대회는 「다음 조로」를 눌러 주세요',
}

export interface RaceDeps {
  world: () => World | null
  together: () => Together | null
  sound: () => Sound | null
  toast: (t: string, ms?: number) => void
  bubble: (t: string, ms?: number) => void
  char: () => string
  /** 그림·소리를 다 받았는가 */
  ready: () => boolean
  /** 터치 안에서 소리를 깨운다(아이폰) */
  unlock: () => void
  /** 세계 n 으로 여행 화면을 연다(타이틀에서). 이미 열려 있으면 처음 자리로 */
  begin: (world: number) => Promise<void>
  /** 다시 달리기: 관문·길을 처음으로 */
  restart: () => void
  /** 경주를 마치고 첫 화면으로 */
  exit: () => void
  /** v32 오늘의 수행 기록 */
  did?: (k: string) => void
}

export function createRace(dp: RaceDeps) {
  let st: St = 'off'
  let demo: DemoRace | SoloRace | null = null
  /** v32 기록 경주: 서버 기록 번호 · 이번 주 순위 · 대회 순위 */
  let soloBoard: any = null
  let tourBoard: any = null
  const solo = () => demo instanceof SoloRace
  let code = ''
  let view: RaceView | null = null
  let offset = 0
  let timer = 0, clock = 0, fails = 0, busy = false
  let cheerSeen = 0
  let finishPending: Record<string, unknown> | null = null
  let deck: Question[] = [], deckI = 0
  const stats = { misses: 0, hints: 0, asks: 0 }
  let countSaid = -1
  /** 관문 풀이를 다 보고 「경주 기록 보기」를 눌렀는가(그 전에는 결과 창으로 풀이를 가리지 않는다) */
  let passed = false

  const serverNow = () => Date.now() + offset
  const elapsed = () => view?.room.startAt ? serverNow() - view.room.startAt : 0
  const myName = () => getMe()?.member ? getMe()!.nickname ?? '' : (localStorage.getItem(NKEY) || '')
  const remember = () => { if (solo()) return; try { localStorage.setItem(SKEY, JSON.stringify({ code, demo: !!demo, at: Date.now() })) } catch { /* */ } }
  const forget = () => { localStorage.removeItem(SKEY) }

  // ── 서버 / 미리보기 ──
  async function call(path: string, body: Record<string, unknown> = {}): Promise<RaceView | { ok: false; error: string } | null> {
    if (demo) {
      if (path.endsWith('/tick')) return demo.tick(body as any)
      if (path.endsWith('/start')) return demo.start()
      if (path.endsWith('/finish')) return demo.finish(body.at as number, stats)
      if (path.endsWith('/start') && demo instanceof SoloRace) return demo.start()
      if (path.endsWith('/cheer')) return null
      return demo.view()
    }
    const r = await raceCall(path, body)
    if (r?.ok) { const rtt = (r as RaceView & { rtt?: number }).rtt ?? 0; offset = r.now + rtt / 2 - Date.now() }
    return r
  }
  function take(v: RaceView) {
    const prev = view
    view = v; code = v.room.code
    // 출발 신호가 새로 정해졌으면: 물음 차례를 씨앗으로 만든다(모두 같다)
    if (v.room.startAt && (!prev || prev.room.startAt !== v.room.startAt)) buildDeck(v.room.world, v.room.seed)
    for (const c of v.cheers) if (c.id > cheerSeen) {
      cheerSeen = c.id
      if (c.from !== v.you && c.ago < 15000 && st !== 'result') { dp.sound()?.chime(); dp.toast(`${c.name} 님이 응원합니다 · 끝까지 힘내세요`, 2600) }
    }
    paint()
  }

  function buildDeck(world: number, seed: number) {
    deck = seededOrder(racePool(world), seed); deckI = 0
  }

  // ── 경기 흐름 ──
  async function enter(kind: 'make' | 'join' | 'resume' | 'solo' | 'tour', joinCode = '') {
    if (!dp.ready()) { $('race-entry-msg').textContent = '숲길을 준비하고 있습니다 · 잠시 뒤 다시 눌러 주세요'; return }
    dp.unlock()
    const name = ($<HTMLInputElement>('race-name').value || '').trim().slice(0, 8)
    if (name && !getMe()?.member) localStorage.setItem(NKEY, name)
    const world = currentWorld()
    setEntryBusy(true)
    let v: RaceView | { ok: false; error: string } | null = null
    soloBoard = null; tourBoard = null
    if (kind === 'solo') {
      // v32 기록 경주: 서버가 출발 시각을 정한다(없으면 이 기기 시각, 순위 없음)
      const r = serverOn ? await api('POST', '/record/start', { world, name }) : null
      offset = 0
      const off = r?.ok ? r.now - Date.now() : 0
      demo = r?.ok ? new SoloRace(world, name || myName() || '나', dp.char(), r.startAt - off, r.id) : new SoloRace(world, name || myName() || '나', dp.char())
      if (serverOn && !r?.ok) dp.toast(r?.error === 'too_many' ? '오늘은 기록 경주를 많이 달렸습니다 · 이번 기록은 순위에 들지 않습니다' : '서버에 닿지 않아 이번 기록은 이 기기에만 남습니다', 3200)
      v = demo.view()
    } else if (kind === 'tour') {
      const tr = tourAt()
      if (serverOn) { demo = null; const r = await api('POST', '/tour/join', { name, char: dp.char() }); v = r ? (r.ok ? r as RaceView : { ok: false, error: r.error ?? 'error' }) : null; if (v?.ok) offset = v.now - Date.now() }
      else { demo = DemoRace.tour(tr.cur?.world ?? tr.next.world, name || '나', dp.char(), tr.cur?.id ?? tr.next.id); v = demo.view() }
    } else if (!serverOn) {
      const saved = kind === 'resume' ? DemoRace.saved() : null
      demo = saved ?? DemoRace.create(world, name || '나', dp.char(), kind === 'join' ? joinCode : undefined)
      v = demo.view()
    } else {
      demo = null
      if (kind === 'make') v = await raceCall('', { world, name, char: dp.char() })
      else v = await raceCall(`/${joinCode}/join`, { name, char: dp.char() })
      if (v?.ok) offset = v.now - Date.now()
    }
    setEntryBusy(false)
    if (!v) { $('race-entry-msg').textContent = '연결되지 않습니다. 잠시 뒤 다시 해 주세요'; return }
    if (!v.ok) { $('race-entry-msg').textContent = ERR[v.error] ?? '들어가지 못했습니다'; if (kind === 'resume') forget(); return }
    code = v.room.code; remember()
    $('race-entry').classList.add('hide')
    if (kind === 'solo') dp.did?.('record')
    view = v
    if (v.room.startAt) buildDeck(v.room.world, v.room.seed)
    passed = v.me?.finishMs != null
    st = v.room.state === 'lobby' ? 'lobby' : v.room.state === 'done' ? 'result' : v.me?.finishMs != null ? 'spect' : (serverNow() < (v.room.startAt ?? 0) ? 'count' : 'run')
    document.body.classList.add('racing')
    await dp.begin(v.room.world)
    place(v)
    loops()
    take(v)
    if (st === 'result') showResult(); else if (st === 'spect') afterGate()
    if (st === 'run' && kind === 'resume') dp.toast('경기로 돌아왔습니다 · 멈췄던 자리에서 이어 달립니다', 3200)
  }
  /** 내 자리: 출발 줄 또는 끊기기 전 자리 */
  function place(v: RaceView) {
    const w = dp.world(); if (!w || !v.me) return
    const x = lane(v.me.slot)
    w.x = w.targetX = x; w.yaw = 0
    if (v.me.finishMs != null) { w.d = STOP - 0.4 }
    else if (v.room.state === 'run' && v.me.d > 1) w.d = Math.min(STOP - 1.6, v.me.d)   // 관문 바로 앞이면 몇 걸음 걸어 다시 도착
    w.walking = false
  }
  function loops() {
    clearInterval(timer); clearInterval(clock)
    timer = window.setInterval(() => void tick(), TICK_MS)
    clock = window.setInterval(paintClock, 250)
  }
  function phaseOf(): string {
    const w = dp.world()
    if (st === 'lobby' || st === 'count') return st === 'lobby' ? 'lobby' : 'run'
    if (view?.me?.finishMs != null || st === 'spect' || st === 'result') return 'done'
    const g = document.body.dataset.gate
    if (g === 'sitting') return 'sit'
    if (!$('ask-sheet').classList.contains('hide') || !$('ask-chip').classList.contains('hide')) return 'ask'
    if (w?.arrived || (g && g !== 'idle')) return 'quiz'
    return 'run'
  }
  async function tick() {
    if (busy || st === 'off') return
    const w = dp.world(); if (!w) return
    busy = true
    try {
      if (finishPending) { await sendFinish(); return }
      const sentD = +w.d.toFixed(2)
      const r = await call(`/${code}/tick`, { d: sentD, x: +w.x.toFixed(2), clip: w.player.clip, phase: phaseOf(), since: cheerSeen })
      if (!r) { fails++; if (fails >= 2) $('race-net').classList.remove('hide'); return }
      if (fails >= 2) dp.toast('다시 연결되었습니다', 1800)
      fails = 0; $('race-net').classList.add('hide')
      if (!r.ok) { if (r.error === 'not_found' || r.error === 'not_member') { dp.toast(ERR[r.error], 3200); stop(); forget() } return }
      // 내 자리가 서버에서 잘렸으면(너무 빠른 이동) 그 자리로
      // (보낸 값보다 서버 값이 작을 때만. 그사이 정직하게 걸은 만큼은 그대로 둔다)
      if (r.me && st === 'run' && r.me.finishMs == null && sentD - r.me.d > 1) w.d = Math.max(0, w.d - (sentD - r.me.d))
      take(r)
      step()
    } finally { busy = false }
  }
  /** 상태 넘기기 */
  function step() {
    if (!view) return
    const room = view.room
    if (st === 'lobby' && room.state !== 'lobby') { st = 'count'; dp.restart(); place(view) }
    if (st === 'count' && room.startAt && serverNow() >= room.startAt) go()
    if ((st === 'spect' && passed || st === 'run') && room.state === 'done') { if (st === 'run') dp.toast('경기 시간이 끝났습니다', 3000); showResult() }
    paint()
  }
  function go() {
    st = 'run'
    $('race-count').classList.add('hide')
    dp.sound()?.bell(); dp.bubble('출발! 관문까지 함께 달립니다', 2400)
  }
  function paintClock() {
    if (!view) return
    const room = view.room
    if (st === 'lobby' && room.tour) paintLobby()
    if (st === 'count' && room.startAt) {
      const left = room.startAt - serverNow()
      if (left <= 0) { go(); return }
      const n = Math.ceil(left / 1000)
      $('race-count').classList.remove('hide')
      $('race-count-n').textContent = n > 3 ? '준비' : String(n)
      if (n !== countSaid && n <= 3) { countSaid = n; dp.sound()?.moktak() }
      return
    }
    if (st === 'run' || st === 'spect') {
      const e = view.me?.finishMs ?? elapsed()
      $('race-time').textContent = mmss(e)
      $('q-race').textContent = `경기 시간 ${mmss(elapsed())} · 지금 ${myRank()}위 / ${active().length}명 · 명상·친구를 기다리는 동안에도 시간은 흐릅니다`
    }
  }
  const active = () => (view?.players ?? []).filter(p => !p.left)
  function myRank() { const r = ranked(active()); return Math.max(1, r.findIndex(p => p.id === view?.you) + 1) }

  // ── 그리기 ──
  function paint() {
    if (!view) return
    $('race-hud').classList.toggle('hide', !(st === 'run' || st === 'spect' || st === 'count'))
    $('race-lobby').classList.toggle('hide', st !== 'lobby')
    $('q-race').classList.toggle('hide', st !== 'run')
    if (st === 'lobby') paintLobby()
    // 순위 칸 + 작은 길(점마다 참가자)
    const rk = ranked(active())
    $('race-rank').textContent = `${myRank()}위 / ${active().length}명`
    const bar = $('race-dots'); bar.innerHTML = ''
    for (const p of rk) {
      const i = document.createElement('i')
      i.className = (p.id === view.you ? 'me' : '') + (p.finishMs != null ? ' done' : '') + (p.gone ? ' gone' : '')
      i.style.left = `${Math.max(0, Math.min(100, (p.finishMs != null ? 1 : p.d / STOP) * 100)).toFixed(1)}%`
      i.title = p.name
      bar.appendChild(i)
    }
    const top = $('race-top'); top.innerHTML = ''
    rk.slice(0, 4).forEach((p, k) => {
      const li = document.createElement('li'); if (p.id === view!.you) li.className = 'me'
      li.innerHTML = '<b></b><span></span><em></em>'
      li.querySelector('b')!.textContent = String(k + 1)
      li.querySelector('span')!.textContent = p.id === view!.you ? `${p.name}(나)` : p.name
      li.querySelector('em')!.textContent = p.finishMs != null ? timeKo(p.finishMs) : p.gone ? '연결 끊김' : p.phase === 'sit' ? '명상 중' : p.phase === 'ask' ? '친구에게 묻는 중' : p.phase === 'quiz' ? '관문 물음' : `${Math.max(0, Math.round(STOP - p.d))}m`
      top.appendChild(li)
    })
    if (st === 'spect') {
      const left = active().filter(p => p.finishMs == null && !p.gone).length
      $('race-spect-text').textContent = left ? `아직 ${left}명이 달리고 있습니다 · 응원을 보내 보세요` : '모두 도착했습니다'
    }
    $('race-demo').classList.toggle('hide', !demo)
    $('race-demo').textContent = solo() ? (view.players.length > 1 ? '기록 경주 · 지난 나와 함께' : '기록 경주 · 첫 기록') : view.room.tour ? '미리보기 대회 · 가상 참가자' : '미리보기 · 가상 참가자'
  }
  function paintLobby() {
    if (!view) return
    const room = view.room
    $('race-code').textContent = room.code
    $('race-lobby-world').textContent = `제${room.world}세계 · ${WORLDS[room.world - 1]?.name ?? ''}`
    const ul = $('race-players'); ul.innerHTML = ''
    for (const p of view.players) {
      const li = document.createElement('li'); if (p.id === view.you) li.className = 'me'
      li.innerHTML = '<span></span><em></em>'
      li.querySelector('span')!.textContent = p.name + (p.id === view.you ? ' (나)' : '')
      li.querySelector('em')!.textContent = p.host ? '방장' : p.gone ? '연결 끊김' : ''
      ul.appendChild(li)
    }
    const n = view.players.filter(p => !p.gone).length
    $('race-lobby-n').textContent = `${view.players.length} / 8명`
    const b = $<HTMLButtonElement>('btn-race-go')
    b.classList.toggle('hide', !room.host || !!room.tour)
    b.disabled = n < 2
    if (room.tour) {
      const left = Math.max(0, Math.ceil(((room.planAt ?? 0) - serverNow()) / 1000))
      $('race-code').textContent = '대회 조'
      $('race-lobby-n').textContent = `${view.players.length} / 8명`
      $('race-lobby-msg').textContent = `공동 경주대회 · ${left}초 뒤 이 조가 함께 출발합니다 · 방장 없이 정해진 시각에 출발합니다`
      $('btn-race-share').classList.add('hide')
      return
    }
    $('btn-race-share').classList.remove('hide')
    $('race-lobby-msg').textContent = room.host ? (n < 2 ? '함께 달릴 사람을 기다립니다 · 경기방 번호나 링크를 보내 주세요' : `${n}명이 모였습니다 · 출발을 누르면 5초 뒤 함께 출발합니다`) : '방장이 출발을 누르면 함께 출발합니다'
  }

  // ── 도착 ──
  async function finish(sh: Shown, pick: number[]) {
    if (st !== 'run' || !view) return
    const w = dp.world()
    finishPending = { qid: sh.q.id, order: sh.order, pick: sh.type === 'choice' || sh.type === 'ox' ? pick[0] : pick, at: serverNow(), d: w ? +w.d.toFixed(2) : STOP, ...stats }
    st = 'spect'
    // 서버가 받기 전에도 내 화면의 시간은 멈춘다(서버가 같은 값을 확인)
    if (view.me) view.me.finishMs = (finishPending.at as number) - (view.room.startAt ?? 0)
    paint()
    await sendFinish()
  }
  async function sendFinish() {
    if (!finishPending) return
    if (demo instanceof SoloRace) {
      // v32 기록 경주: 서버가 정답과 시각을 확인(기록 번호가 있을 때)
      const fp = finishPending, sr = demo
      let ms: number | undefined
      if (sr.s.rec && serverOn) {
        const r = await api('POST', '/record/finish', { id: sr.s.rec, qid: fp.qid, order: fp.order, pick: fp.pick })
        if (!r) { $('race-net').classList.remove('hide'); return }
        if (r.ok) { ms = r.ms; soloBoard = { ...r.board, flagged: r.flagged } } else dp.toast('기록을 서버가 받지 못했습니다(' + r.error + ')', 3000)
      }
      finishPending = null
      take(sr.finish(fp.at as number, stats, ms !== undefined ? ms : undefined)); saveHistory(); return
    }
    const r = await call(`/${code}/finish`, finishPending)
    if (!r) { $('race-net').classList.remove('hide'); return }   // 끊김 → 다음 tick 에 다시
    finishPending = null
    if (!r.ok) { dp.toast('도착 기록을 서버가 받지 못했습니다(' + r.error + ')', 3200); return }
    take(r); saveHistory()
  }
  /** 관문을 통과한 뒤(「경주 기록 보기」) */
  function afterGate() {
    passed = true
    document.body.classList.add('race-after')
    st = st === 'result' ? st : 'spect'
    $('race-spect').classList.remove('hide')
    paint()
    if (view?.room.state === 'done') showResult()
  }
  function saveHistory() {
    if (!view?.me?.finishMs) return
    try {
      const key = solo() ? 'gow.records' : HKEY
      const l = JSON.parse(localStorage.getItem(key) || '[]') as unknown[]
      l.push({ at: new Date().toISOString(), w: view.room.world, ms: view.me.finishMs, n: active().length, rank: myRank() })
      localStorage.setItem(key, JSON.stringify(l.slice(-30)))
    } catch { /* */ }
  }

  function showResult() {
    if (!view) return
    st = 'result'
    $('race-spect').classList.add('hide'); $('race-hud').classList.add('hide')
    const ol = $('race-result-list'); ol.innerHTML = ''
    ranked(view.players).forEach((p, k) => {
      const li = document.createElement('li'); if (p.id === view!.you) li.className = 'me'
      li.innerHTML = '<b></b><div><span></span><small></small></div><em></em>'
      const ok = p.finishMs != null && p.checked
      li.querySelector('b')!.textContent = ok ? String(k + 1) : '·'
      li.querySelector('span')!.textContent = p.name + (p.id === view!.you ? ' (나)' : '')
      li.querySelector('small')!.textContent = `오답 명상 ${p.misses} · 힌트 ${p.hints} · 친구에게 묻기 ${p.asks}`
      li.querySelector('em')!.textContent = ok ? timeKo(p.finishMs!) : p.finishMs != null ? '기록 확인 중' : p.left ? '나감' : '완주 못함'
      ol.appendChild(li)
    })
    $('race-result-world').textContent = `제${view.room.world}세계 · ${WORLDS[view.room.world - 1]?.name ?? ''} · 관문까지`
    paintExtra()
    $('btn-race-again').textContent = solo() ? '다시 달리기 · 기록 경주' : view.room.tour ? '다음 조로 달리기' : view.room.next && !view.room.host ? '다시 달리기 · 새 경기방 들어가기' : '다시 달리기'
    $('race-result-title').textContent = solo() ? '기록 경주를 마쳤습니다' : view.room.tour ? '공동 경주대회 · 한 조를 마쳤습니다' : '지혜 경주를 마쳤습니다'
    $('race-result').classList.remove('hide')
    forget()
  }

  async function enterAgain(kind: 'solo' | 'tour') {
    if (kind === 'tour' && serverOn && !tourAt().cur) { dp.toast(ERR.tour_closed, 3000); leave(); return }
    await enter(kind)
  }
  /** 대회 시간표 */
  function paintTour() {
    const tr = tourAt(), w = (n: number) => `제${n}세계 ${WORLDS[n - 1]?.name ?? ''}`
    const hm = (t: number) => { const d = new Date(t + 9 * 3600e3); return `${d.getUTCHours()}시${d.getUTCMinutes() ? ` ${d.getUTCMinutes()}분` : ''}` }
    const today = (t: number) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10) === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
    $('race-tour-info').textContent = tr.cur ? `지금 열려 있습니다 · ${w(tr.cur.world)} · ${hm(tr.cur.closeAt)}까지 3분마다 한 조(8명)씩 함께 출발`
      : `다음 대회 ${today(tr.next.openAt) ? '오늘' : '내일'} ${hm(tr.next.openAt)} · ${w(tr.next.world)} · 30분 동안 3분마다 출발` + (serverOn ? '' : ' · 미리보기에서는 지금 바로 가상 참가자와 달려 볼 수 있어요')
    $<HTMLButtonElement>('btn-race-tour').disabled = serverOn && !tr.cur
  }
  /** 결과 창 아래: 기록 경주(지난 최고·이번 주 순위) · 대회(전체 순위) */
  function paintExtra() {
    const el = $('race-result-extra'); el.innerHTML = ''
    if (!view) return
    if (demo instanceof SoloRace) {
      const k = demo.keepBest(), ms = view.me?.finishMs ?? 0
      const p = document.createElement('p'); p.className = 'rbest'
      p.textContent = k.best ? (k.prev === null ? `첫 기록 ${timeKo(ms)} · 다음부터 「지난 나」가 함께 달립니다` : `새 최고 기록! ${timeKo(ms)} (지난 최고 ${timeKo(k.prev)})`) : `이번 기록 ${timeKo(ms)} · 나의 최고 ${timeKo(k.prev ?? ms)}`
      el.appendChild(p)
      if (soloBoard) {
        const h = document.createElement('h3'); h.className = 'jh'; h.textContent = `이번 주 기록 순위 · 제${soloBoard.world}세계`; el.appendChild(h)
        const ol = document.createElement('ol'); ol.className = 'rboard'
        for (const r of soloBoard.top as { name: string; ms: number; me: boolean }[]) { const li = document.createElement('li'); if (r.me) li.className = 'me'; li.innerHTML = '<span></span><em></em>'; li.querySelector('span')!.textContent = r.name + (r.me ? ' (나)' : ''); li.querySelector('em')!.textContent = timeKo(r.ms); ol.appendChild(li) }
        el.appendChild(ol)
        const n = document.createElement('p'); n.className = 'rnote'
        n.textContent = soloBoard.flagged ? '너무 빠른 기록이라 순위에는 넣지 않았습니다(서버 확인)' : soloBoard.rank ? `이번 주 나의 자리 ${soloBoard.rank}위 · 출발·도착 시각과 정답은 서버가 확인했습니다` : ''
        el.appendChild(n)
      } else if (!serverOn) { const n = document.createElement('p'); n.className = 'rnote'; n.textContent = '미리보기 주소: 기록은 이 기기에만 남습니다. 배포 뒤에는 이번 주 순위가 함께 보입니다.'; el.appendChild(n) }
      return
    }
    if (view.room.tour) {
      const id = view.room.tour
      const show = (list: { rank: number; name: string; ms: number; me: boolean }[], n: number) => {
        el.innerHTML = ''
        const h = document.createElement('h3'); h.className = 'jh'; h.textContent = `대회 전체 순위 · ${n}명 참가`; el.appendChild(h)
        const ol = document.createElement('ol'); ol.className = 'rboard'
        for (const r of list.slice(0, 10)) { const li = document.createElement('li'); if (r.me) li.className = 'me'; li.innerHTML = '<span></span><em></em>'; li.querySelector('span')!.textContent = `${r.rank}. ${r.name}${r.me ? ' (나)' : ''}`; li.querySelector('em')!.textContent = timeKo(r.ms); ol.appendChild(li) }
        el.appendChild(ol)
      }
      if (!serverOn) {
        // 미리보기: 이 조의 기록 + 다른 조의 가상 기록
        const mine = ranked(view.players).filter(p => p.finishMs != null).map(p => ({ name: p.name, ms: p.finishMs!, me: p.id === view!.you }))
        const others = ['솔바람', '맑은샘', '산들', '여울', '달빛'].map((name, i) => ({ name, ms: 70000 + i * 9000 + (id.length * 977) % 5000, me: false }))
        const all = [...mine, ...others].sort((a, b) => a.ms - b.ms).map((r, i) => ({ ...r, rank: i + 1 }))
        show(all, all.length); return
      }
      void api('GET', `/tour/board?id=${encodeURIComponent(id)}`).then(r => { if (r?.ok) { tourBoard = r; show(r.list, r.n) } })
    }
  }
  async function again() {
    if (!view) return
    if (solo() || view.room.tour) {
      // v32 기록 경주는 새 출발, 대회는 다음 조
      const kind = solo() ? 'solo' : 'tour'
      $('race-result').classList.add('hide')
      Object.assign(stats, { misses: 0, hints: 0, asks: 0 }); finishPending = null; passed = false; document.body.classList.remove('race-after'); countSaid = -1; cheerSeen = 0
      stop(); document.body.classList.add('racing'); dp.restart()
      view = null
      const w0 = dp.world()
      await enterAgain(kind)
      if (!view && w0) { dp.exit() }
      return
    }
    $<HTMLButtonElement>('btn-race-again').disabled = true
    let v: RaceView | { ok: false; error: string } | null
    if (demo instanceof DemoRace) { const d = demo.again(); demo = d; v = d.view() }
    else v = await raceCall(`/${code}/again`, {})
    $<HTMLButtonElement>('btn-race-again').disabled = false
    if (!v) { dp.toast('연결되지 않습니다. 잠시 뒤 다시 해 주세요'); return }
    if (!v.ok) { dp.toast(ERR[v.error] ?? '새 경기방을 열지 못했습니다'); return }
    $('race-result').classList.add('hide')
    Object.assign(stats, { misses: 0, hints: 0, asks: 0 }); finishPending = null; passed = false; document.body.classList.remove('race-after'); countSaid = -1; cheerSeen = 0
    view = v; code = v.room.code; remember()
    st = 'lobby'; dp.restart(); place(v); take(v)
  }
  function stop() { clearInterval(timer); clearInterval(clock); st = 'off'; document.body.classList.remove('racing') }
  async function leave() {
    if (demo) demo.leave(); else if (code) void raceCall(`/${code}/leave`, {})
    forget(); stop(); dp.exit()
  }

  // ── 첫 화면 경기방 고르기 ──
  function setEntryBusy(b: boolean) { for (const id of ['btn-race-make', 'btn-race-join', 'btn-race-resume']) $<HTMLButtonElement>(id).disabled = b }
  function openEntry(prefill = '') {
    $('race-entry-msg').textContent = ''
    paintTour()
    const me = getMe()
    $('race-name-row').classList.toggle('hide', !!me?.member)
    $<HTMLInputElement>('race-name').value = localStorage.getItem(NKEY) || ''
    if (prefill) $<HTMLInputElement>('race-join-code').value = prefill
    const saved = resumable()
    $('btn-race-resume').classList.toggle('hide', !saved)
    $('race-entry-demo').classList.toggle('hide', serverOn)
    $('race-entry').classList.remove('hide')
  }
  function resumable(): { code: string; demo: boolean } | null {
    try { const s = JSON.parse(localStorage.getItem(SKEY) || 'null'); if (s && Date.now() - s.at < 20 * 60e3 && !!s.demo === !serverOn) return s } catch { /* */ }
    return null
  }
  $('btn-race-make').addEventListener('click', () => void enter('make'))
  $('btn-race-solo').addEventListener('click', () => void enter('solo'))
  $('btn-race-tour').addEventListener('click', () => {
    const tr = tourAt()
    if (serverOn && !tr.cur) { $('race-entry-msg').textContent = ERR.tour_closed; return }
    void enter('tour')
  })
  $('btn-race-join').addEventListener('click', () => {
    const c = $<HTMLInputElement>('race-join-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!/^[A-HJKMNP-Z2-9]{5}$/.test(c)) { $('race-entry-msg').textContent = '경기방 번호 다섯 글자를 넣어 주세요'; return }
    void enter('join', c)
  })
  $('btn-race-resume').addEventListener('click', () => { const s = resumable(); if (s) void enter('resume', s.code) })
  $('btn-race-entry-close').addEventListener('click', () => $('race-entry').classList.add('hide'))
  $('btn-race-go').addEventListener('click', async () => {
    const r = await call(`/${code}/start`)
    if (!r) { dp.toast('연결되지 않습니다'); return }
    if (!r.ok) { dp.toast(ERR[r.error] ?? '출발하지 못했습니다'); return }
    take(r); step()
  })
  $('btn-race-share').addEventListener('click', async () => {
    const url = new URL(`?race=${code}`, location.href).href
    const text = `불사의 문 · 지혜 경주에 함께해요. 경기방 번호 ${code}`
    try { if (navigator.share) { await navigator.share({ title: '지혜 경주', text, url }); return } } catch { return }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); dp.toast('링크를 복사했습니다 · 카카오톡에 붙여 넣어 보내세요') } catch { dp.toast(`경기방 번호: ${code}`) }
  })
  $('btn-race-lobby-leave').addEventListener('click', () => void leave())
  $('btn-race-cheer').addEventListener('click', async () => {
    dp.sound()?.chime(); void dp.world()?.hapjang()
    if (!demo && code) { const r = await raceCall(`/${code}/cheer`, {}); if (r && !r.ok && r.error === 'slow_down') { dp.toast('응원은 조금 뒤 다시 보낼 수 있어요', 1800); return } }
    dp.toast('달리는 수행자들에게 응원을 보냈습니다', 2000)
  })
  $('btn-race-result').addEventListener('click', showResult)
  // v32 지혜 경주 창의 「다른 길」 펼치기
  void tourBoard
  $('btn-race-again').addEventListener('click', () => void again())
  $('btn-race-exit').addEventListener('click', () => void leave())

  return {
    get on() { return st !== 'off' },
    get state() { return st },
    /** 걷지 못하는 때: 출발 전, 도착 뒤 */
    get locked() { return st === 'lobby' || st === 'count' || st === 'spect' || st === 'result' },
    openEntry, resumable,
    /** 관문 물음: 씨앗으로 섞은 같은 차례(모두 같은 난이도·유형) */
    nextQuestion(): Question | null { if (!deck.length) return null; const q = deck[deckI % deck.length]; deckI++; return q },
    finish, afterGate,
    countMiss() { stats.misses++ }, countHint() { stats.hints++ }, countAsk() { stats.asks++ },
    /** 함께 걷기 화면에 그릴 다른 참가자 */
    others(): Other[] {
      if (!view) return []
      return active().filter(p => p.id !== view!.you && !p.gone).map(p => ({ id: 'r' + p.id, d: p.d, x: p.x, stage: 1, clip: p.clip === 'sit' ? 'sit' : 'walk', moving: p.phase === 'run' && st !== 'lobby' && st !== 'count', char: p.char, name: p.name, bowAgo: null, age: 0 }))
    },
    /** 시험용 */
    get view() { return view }, elapsed, deckIds: () => deck.map(q => q.id), get demo() { return demo }, tick: () => tick(),
  }
}
export type Race = ReturnType<typeof createRace>
