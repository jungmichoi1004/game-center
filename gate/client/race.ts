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
import { serverOn, raceCall, getMe, type RaceView, type Other } from './net'
import { DemoRace, ranked, mmss, timeKo, lane, seededOrder, STOP } from './racecore'
import { racePool, type Question, type Shown } from './quiz'
import { WORLDS, currentWorld } from './worlds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const SKEY = 'gow.race', NKEY = 'gow.racename', HKEY = 'gow.races'
const TICK_MS = 1500
type St = 'off' | 'lobby' | 'count' | 'run' | 'spect' | 'result'
const ERR: Record<string, string> = {
  not_found: '그런 경기방이 없거나 시간이 지나 닫혔습니다', started: '이미 출발한 경기방입니다', full: '경기방이 가득 찼습니다(8명)', need_two: '두 명 이상 모여야 출발할 수 있어요',
  not_host: '방을 만든 사람이 출발을 누릅니다', too_many: '오늘은 경기방을 너무 많이 만들었습니다', not_member: '이 경기방의 참가자가 아닙니다', not_done: '경기가 아직 끝나지 않았습니다',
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
}

export function createRace(dp: RaceDeps) {
  let st: St = 'off'
  let demo: DemoRace | null = null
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
  const remember = () => { try { localStorage.setItem(SKEY, JSON.stringify({ code, demo: !!demo, at: Date.now() })) } catch { /* */ } }
  const forget = () => { localStorage.removeItem(SKEY) }

  // ── 서버 / 미리보기 ──
  async function call(path: string, body: Record<string, unknown> = {}): Promise<RaceView | { ok: false; error: string } | null> {
    if (demo) {
      if (path.endsWith('/tick')) return demo.tick(body as any)
      if (path.endsWith('/start')) return demo.start()
      if (path.endsWith('/finish')) return demo.finish(body.at as number, stats)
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
  async function enter(kind: 'make' | 'join' | 'resume', joinCode = '') {
    if (!dp.ready()) { $('race-entry-msg').textContent = '숲길을 준비하고 있습니다 · 잠시 뒤 다시 눌러 주세요'; return }
    dp.unlock()
    const name = ($<HTMLInputElement>('race-name').value || '').trim().slice(0, 8)
    if (name && !getMe()?.member) localStorage.setItem(NKEY, name)
    const world = currentWorld()
    setEntryBusy(true)
    let v: RaceView | { ok: false; error: string } | null = null
    if (!serverOn) {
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
    b.classList.toggle('hide', !room.host)
    b.disabled = n < 2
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
      const l = JSON.parse(localStorage.getItem(HKEY) || '[]') as unknown[]
      l.push({ at: new Date().toISOString(), w: view.room.world, ms: view.me.finishMs, n: active().length, rank: myRank() })
      localStorage.setItem(HKEY, JSON.stringify(l.slice(-30)))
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
    $('btn-race-again').textContent = view.room.next && !view.room.host ? '다시 달리기 · 새 경기방 들어가기' : '다시 달리기'
    $('race-result').classList.remove('hide')
    forget()
  }

  async function again() {
    if (!view) return
    $<HTMLButtonElement>('btn-race-again').disabled = true
    let v: RaceView | { ok: false; error: string } | null
    if (demo) { demo = demo.again(); v = demo.view() }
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
