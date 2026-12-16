import { startActivity, setPlaying, activeMs } from './activity'
import { logEvent } from './events'
/**
 * App controller: screens, game flow, auto-save, server sync, sheets.
 */
import { ENGINE_VERSION, applyMove, canPlacePiece, cloneState, newGame, pieceFits, type GameState, type Move, type MoveResult } from '../src/engine/game'
import { SHAPES } from '../src/engine/shapes'
import { SCORE_RULES, comboMultiplierLabel } from '../src/engine/scoring'
import { levelFromXp, tierFor, kstDate, dailySeed } from '../src/engine/progression'
import { AudioEngine, type AudioSettings } from './audio'
import { Haptics } from './haptics'
import { personalKey, readSave, saveKey, kvDel, kvSet, lsGet, lsSet } from './storage'
import { api, ApiError, flushQueue, queueSubmit, sendTraining, type PendingSubmit } from './net'
import { trainingSession } from './member'
import { GameView, type FxLevel, type Quality } from './view'
import { THEMES, themeById } from './theme'
import { AVATAR_COLORS, avatarHtml, esc } from './avatar'
import { stageDef, stageForLines, linesForStage } from './music'
import { preview, resultPanel } from './reward-panel'
import { closeExitDialog, exitOpen, exitRow, installShell, openExitDialog } from './shell'

/* ------------------------------------------------------------------ types */
type Mode = 'flow' | 'daily' | 'practice'
interface SaveData {
  activeMs?: number
  v: 1
  engineVersion: string
  mode: Mode
  state: GameState
  moves: Move[]
  sessionId: string | null
  challengeDate: string | null
  startedAt: number
  savedAt: number
}
interface Settings extends AudioSettings {
  v?: number
  vibration: boolean
  tapAssist: boolean
  bigText: boolean
  fx: FxLevel
  quality: Quality
  theme: string
}
interface Profile {
  id: number
  /** 원브레인월드 캐릭터 종류 (얼굴 표시용) */
  charId?: string | null
  nickname: string
  provider?: string
  avatar: number
  xp: number
  level: number
  levelXp: number
  levelNeed: number
  tier: string
  bestScore: number
  credits: number
}

const DEFAULT_SETTINGS: Settings = {
  muted: false, music: true, musicStyle: 'subtle', sfx: true, musicVolume: 0.45, sfxVolume: 0.85, v: 2,
  vibration: true, tapAssist: false, bigText: false, fx: 'high', quality: 'auto', theme: 'crystal',
}
const MODE_DESC: Record<Mode, string> = {
  flow: '시간제한 없는 기본 모드 · 랭킹 기록',
  daily: '오늘 모두에게 같은 블록이 주어집니다',
  practice: '쉬운 블록 위주 · 기록되지 않음',
}

/* ------------------------------------------------------------------ state */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const settings: Settings = lsGet('settings', DEFAULT_SETTINGS)
// v2: calmer music defaults – lower volumes saved by earlier versions
if ((settings.v || 1) < 2) {
  settings.musicVolume = Math.min(settings.musicVolume, 0.45)
  settings.musicStyle = 'subtle'
  settings.v = 2
  lsSet('settings', settings)
}
const audio = new AudioEngine(settings)
const haptics = new Haptics()
haptics.enabled = settings.vibration

let token: string | null = null
let profile: Profile | null = null
let localBest: Record<string, number> = {flow:0,daily:0,practice:0}
let selectedMode: Mode = (lsGet<any>('ui', { mode: 'flow' }).mode as Mode) || 'flow'
let save: SaveData | null = null
let game: GameState | null = null
let moves: Move[] = []
let sessionId: string | null = null
let challengeDate: string | null = null
let startedAt = 0
let currentMode: Mode = 'flow'
let bestAtStart = 0
let bestCelebrated = false
let saveTimer = 0
let online = navigator.onLine
let currentStage = 1

const view = new GameView($<HTMLCanvasElement>('game-canvas'), $('stage'), themeById(settings.theme), {
  place: (slot, r, c) => doMove(slot, r, c),
  onPick: (slot) => {
    audio.pick()
    void slot
  },
  onDeny: () => {
    audio.deny()
    haptics.fire('deny')
  },
  onFirstGesture: () => audio.unlock(),
})
view.fx = settings.fx
view.tapAssist = settings.tapAssist
view.setQuality(settings.quality)
audio.setInstrument(themeById(settings.theme).instrument)

/* --------------------------------------------------------------- helpers */
const fmt = (n: number) => (n || 0).toLocaleString('ko-KR')

let toastTimer = 0
function toast(msg: string, ms = 2200) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms)
}
function hideToast() {
  clearTimeout(toastTimer)
  $('toast').classList.remove('show')
}
let tutorialActive = false // first-game finger demo running

/* practice-mode undo: one step back, once per game */
let undoSnap: { state: GameState; movesLen: number; bestCelebrated: boolean } | null = null
let undoUsed = false
/** set when a practice game just ended – lets the result screen undo the last move */
let undoFromResult: { prevLast: number; score: number } | null = null
const UNDO_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-3"/></svg>'

function renderUndo() {
  const b = document.getElementById('btn-undo') as HTMLButtonElement | null
  if (!b) return
  const practice = currentMode === 'practice'
  document.getElementById('app')!.classList.toggle('practice', practice)
  b.hidden = !practice
  const can = practice && !!game && !game.over && !!undoSnap && !undoUsed
  b.disabled = !can
  b.classList.toggle('used', undoUsed)
  b.setAttribute('aria-label', undoUsed ? '되돌리기 (이번 훈련에서 사용함)' : '마지막 블록 되돌리기 (1회)')
  $('undo-count').textContent = undoUsed ? '0' : '1'
}

function undoLast(fromResult = false) {
  if (currentMode !== 'practice' || !undoSnap || undoUsed) return false
  game = undoSnap.state
  moves.length = undoSnap.movesLen
  bestCelebrated = undoSnap.bestCelebrated
  undoSnap = null
  undoUsed = true
  if (fromResult) {
    const u = undoFromResult
    if (u) {
      // the ended game was already counted – take it back out of the local stats
      const local = lsGet(personalKey('localStats',profile?.id), { games: 0, total: 0, maxCombo: 0, blocks: 0, perfects: 0 })
      local.games = Math.max(0, local.games - 1)
      local.total = Math.max(0, local.total - u.score)
      lsSet(personalKey('localStats',profile?.id), local)
      lastScores.practice = u.prevLast
      lsSet(personalKey('lastScores',profile?.id), lastScores)
    }
    undoFromResult = null
    showScreen('game')
  }
  view.setInputEnabled(true)
  view.setState(game)
  currentStage = stageForLines(game.stats.linesCleared)
  updateHud(false)
  if (fromResult) audio.gameStart(currentStage, game.combo)
  audio.tap()
  persistNow()
  renderUndo()
  toast('마지막 블록을 되돌렸습니다', 1400)
  return true
}

/* last score per mode (for “지난번보다 +N점” on the result card); -1 = no previous game */
let lastScores: Record<Mode, number> = {flow:-1,daily:-1,practice:-1}

function confirmModal(text: string, okLabel = '확인'): Promise<boolean> {
  return new Promise((resolve) => {
    const m = $('modal')
    $('modal-text').textContent = text
    $('modal-ok').textContent = okLabel
    m.hidden = false
    requestAnimationFrame(() => m.classList.add('show'))
    const done = (v: boolean) => {
      m.classList.remove('show')
      setTimeout(() => (m.hidden = true), 180)
      $('modal-ok').onclick = null
      $('modal-cancel').onclick = null
      audio.tap()
      resolve(v)
    }
    $('modal-ok').onclick = () => done(true)
    $('modal-cancel').onclick = () => done(false)
  })
}


function showScreen(id: 'home' | 'game') {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('is-active', s.id === 'screen-' + id)
  document.getElementById('app')!.classList.toggle('in-game', id === 'game')
  view.setHidden(id !== 'game')
}

/* ------------------------------------------------------------- settings */
function persistSettings() {
  lsSet('settings', settings)
  audio.setSettings(settings)
  haptics.enabled = settings.vibration
  view.fx = settings.fx
  view.tapAssist = settings.tapAssist
  document.documentElement.classList.toggle('big-text', !!settings.bigText)
  view.textScale = settings.bigText ? 1.15 : 1
  view.invalidate()
  document.documentElement.classList.toggle('reduced-fx', settings.fx === 'off')
  $('btn-sound').classList.toggle('muted', settings.muted)
}

/* ---------------------------------------------------------------- auth */
async function ensureAuth() {
  const session=await trainingSession()
  if(!session)return
  token=session.token
  setProfile(session.user)
}

function setProfile(p: Profile | null) {
  if (!p) return
  if (p.id !== profile?.id) {
    localBest = lsGet(personalKey('localBest',p.id), {flow:0, daily:0, practice:0})
    lastScores = lsGet(personalKey('lastScores',p.id), {flow:-1, daily:-1, practice:-1})
  }
  profile = p
  lsSet('profileCache', {id:p.id})
  renderProfile()
}

function renderProfile() {
  const p = profile
  const lvl = p ? p.level : 1
  $('profile-name').textContent = p?.nickname || '게스트'
  $('profile-level').textContent = 'Lv.' + lvl
  $('profile-tier').textContent = p?.tier || tierFor(lvl)
  $('profile-xp').style.width = p ? Math.round((p.levelXp / p.levelNeed) * 100) + '%' : '0%'
  $('profile-avatar').outerHTML = avatarHtml(p?.avatar ?? 0, 'avatar" id="profile-avatar', p?.charId)
  $('credit-value').textContent = fmt(p?.credits ?? 0)
  renderHomeBest()
}

function bestFor(mode: Mode): number {
  const server = mode === 'flow' ? profile?.bestScore || 0 : 0
  return Math.max(server, localBest[mode] || 0)
}

function renderHomeBest() {
  const b = bestFor(selectedMode)
  $('home-best').innerHTML = b > 0 ? `최고 기록 <b>${fmt(b)}</b>` : '&nbsp;'
}

/* ----------------------------------------------------------- home / mode */
function renderMode() {
  for (const t of document.querySelectorAll<HTMLElement>('.mode-tab')) t.classList.toggle('is-active', t.dataset.mode === selectedMode)
  $('mode-desc').textContent = MODE_DESC[selectedMode]
  renderHomeBest()
  const offer=document.createElement('div')
  $('cr-block').replaceChildren(offer)
  if(selectedMode!=='practice' && profile) preview(offer,'blockflow',0,true)
  renderContinue()
}

function renderContinue() {
  const has = !!save && !save.state.over
  const sameMode = has && save!.mode === selectedMode
  $('continue-group').hidden = !sameMode
  $('start-group').hidden = sameMode
  if (sameMode) {
    $('continue-info').textContent = `${fmt(save!.state.score)}점`
  }
}

/* ------------------------------------------------------------ game flow */
let starting = false
async function startNewGame(mode: Mode, skipConfirm = false) {
  if (starting) return // double tap → one game / one server session
  starting = true
  const btns = [$('btn-start'), $('btn-new')]
  try {
    await startNewGameInner(mode, () => btns.forEach((b) => b.setAttribute('aria-busy', 'true')), skipConfirm)
  } finally {
    starting = false
    btns.forEach((b) => b.removeAttribute('aria-busy'))
  }
}

async function startNewGameInner(mode: Mode, busy: () => void, skipConfirm = false) {
  audio.unlock()
  if (save && !save.state.over && !skipConfirm) {
    const label = save.mode === 'flow' ? 'FLOW' : save.mode === 'daily' ? '데일리 챌린지' : '연습'
    const ok = await confirmModal(`진행 중인 ${label} 훈련(${fmt(save.state.score)}점)이 사라집니다.\n새 훈련을 시작할까요?`, '새 훈련')
    if (!ok) return
  }
  currentMode = mode
  sessionId = null
  challengeDate = null
  let seed = (Math.random() * 2 ** 32) >>> 0
  if (mode === 'daily') {
    challengeDate = kstDate(Date.now())
    seed = dailySeed(challengeDate)
  }
  if (mode !== 'practice' && token && online) {
    busy()
    try {
      const r = await api<{ sessionId: string; seed: number; challengeDate: string | null; engineVersion: string }>('/sessions', { body: { mode }, timeout: 8000 })
      if (r.engineVersion === ENGINE_VERSION) {
        sessionId = r.sessionId
        seed = r.seed
        challengeDate = r.challengeDate
      }
    } catch {
      /* offline – play unranked */
    }
  }
  if (mode !== 'practice' && !sessionId) toast('오프라인 상태입니다. 이번 훈련은 랭킹에 기록되지 않습니다.', 2800)
  game = newGame(seed, mode)
  moves = []
  startedAt = Date.now()
  bestAtStart = bestFor(mode)
  bestCelebrated = false
  undoSnap = null
  undoUsed = false
  undoFromResult = null
  startActivity()
  enterGame(true)
  persistNow()
  if (!lsGet('tutorial', { done: false }).done) {
    // finger demo loops until the first block is placed (done flag is set only then)
    tutorialActive = true
    if (!view.startDemo(450)) {
      tutorialActive = false
      toast('블록을 끌어서 보드에 놓아 보세요', 3200)
    }
  } else if (mode === 'practice' && !lsGet('undoHint', { done: false }).done) {
    lsSet('undoHint', { done: true })
    setTimeout(() => toast('연습 모드에서는 ↶ 버튼으로 마지막 블록을 한 번 되돌릴 수 있어요', 3400), 600)
  }
}

function continueGame() {
  if (!save) return
  audio.unlock()
  currentMode = save.mode
  game = save.state
  moves = save.moves
  sessionId = save.sessionId
  challengeDate = save.challengeDate
  startedAt = save.startedAt
  bestAtStart = bestFor(currentMode)
  bestCelebrated = game.score > bestAtStart && bestAtStart > 0
  undoSnap = null
  undoUsed = false
  undoFromResult = null
  startActivity(save.activeMs)
  enterGame(false)
}

function enterGame(fresh: boolean) {
  showScreen('game')
  view.setInputEnabled(true)
  view.setState(game!, fresh)
  currentStage = stageForLines(game!.stats.linesCleared)
  updateHud(false)
  renderUndo()
  audio.gameStart(currentStage, game!.combo)
}

function doMove(slot: number, r: number, c: number): MoveResult | null {
  if (!game || game.over) return null
  const piece = game.tray[slot]
  const snap = currentMode === 'practice' && !undoUsed ? { state: cloneState(game), movesLen: moves.length, bestCelebrated } : null
  const res = applyMove(game, [slot, r, c])
  if (!res.ok) return res
  moves.push([slot, r, c])
  if (snap) undoSnap = snap
  if (tutorialActive) {
    tutorialActive = false
    view.stopDemo()
    lsSet('tutorial', { done: true })
    setTimeout(() => toast('잘하셨어요! 가로나 세로 한 줄을 채우면 사라집니다', 2600), 350)
  }
  const sh = piece ? SHAPES[piece.shape] : SHAPES[0]
  const x = ((c + sh.w / 2) / 8) * 2 - 1
  audio.place(sh.size, x)
  haptics.fire('place')
  const lines = res.lines.rows.length + res.lines.cols.length
  if (lines) {
    audio.clear(lines, res.combo, x)
    haptics.fire(res.combo >= 2 || lines >= 2 ? 'combo' : 'clear', res.combo)
    audio.gameCombo(res.combo)
    const st = stageForLines(game.stats.linesCleared)
    if (st > currentStage) {
      currentStage = st
      audio.gameStage(st)
      setTimeout(() => view.banner(`STAGE ${st}`, stageDef(st).name.toUpperCase(), st % 5 === 0), res.combo >= 2 || lines >= 2 ? 1150 : 650)
    }
  } else if (res.comboBroken) {
    audio.gameCombo(0)
  }
  if (res.perfect) audio.perfect()
  if (!bestCelebrated && bestAtStart > 0 && game.score > bestAtStart) {
    bestCelebrated = true
    setTimeout(() => {
      audio.bestRecord()
      haptics.fire('best')
      view.banner('NEW BEST', '최고 기록 갱신', true)
    }, lines ? 900 : 150)
  }
  updateHud(true, res)
  schedulePersist()
  renderUndo()
  if (res.gameOver) onGameOver()
  else if (game.tray.some(Boolean) && !game.tray.some((p, i) => p && pieceFits(game!, i))) {
    // should never happen: no piece fits but the engine did not end the game
    logEvent('blockflow', 'stuck', { mode: currentMode, score: game.score, moves: moves.length, tray: game.tray.map((p) => p?.shape ?? null) })
  }
  else if (!lsGet('nofitHint', { done: false }).done && game.tray.some((p, i) => p && !pieceFits(game!, i))) {
    lsSet('nofitHint', { done: true })
    setTimeout(() => toast('흐린 블록은 지금 놓을 자리가 없어요. 줄을 지워 공간을 만드세요', 3400), lines ? 900 : 300)
  }
  return res
}

let shownScore = 0
let scoreRaf = 0
function updateHud(animate: boolean, res?: MoveResult) {
  if (!game) return
  const target = game.score
  const modeName = currentMode === 'flow' ? 'FLOW' : currentMode === 'daily' ? 'DAILY' : '연습'
  $('hud-mode').textContent = `${modeName} · STAGE ${currentStage}`
  const nextNeed = linesForStage(currentStage + 1), curNeed = linesForStage(currentStage)
  $('hud-mode').style.setProperty('--stage-p', String(Math.min(1, (game.stats.linesCleared - curNeed) / (nextNeed - curNeed))))
  const best = Math.max(bestAtStart, target)
  $('hud-best').textContent = fmt(best)
  cancelAnimationFrame(scoreRaf)
  if (!animate) {
    shownScore = target
    $('hud-score').textContent = fmt(target)
  } else {
    const from = shownScore
    const t0 = performance.now()
    const dur = Math.min(600, 200 + (target - from) * 0.4)
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur)
      shownScore = Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3)))
      $('hud-score').textContent = fmt(shownScore)
      if (k < 1) scoreRaf = requestAnimationFrame(step)
    }
    step()
    if (res && res.points.clear) {
      const el = $('hud-score')
      el.classList.remove('bump')
      void el.offsetWidth
      el.classList.add('bump')
    }
  }
  const combo = $('hud-combo')
  const active = game.combo >= 2
  combo.classList.toggle('show', active)
  if (active) {
    $('hud-combo-n').textContent = `COMBO ${game.combo}`
    combo.title = comboMultiplierLabel(game.combo + 1)
    const left = SCORE_RULES.comboWindow - game.sinceClear
    combo.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('on', i < left))
    combo.classList.toggle('hot', game.combo >= 4)
  }
}

/* ------------------------------------------------------------- persistence */
function buildSave(): SaveData | null {
  if (!game) return null
  return {
    v: 1,
    engineVersion: ENGINE_VERSION,
    mode: currentMode,
    state: game,
    moves,
    sessionId,
    challengeDate,
    startedAt,
    activeMs: activeMs(),
    savedAt: Date.now(),
  }
}

function schedulePersist() {
  clearTimeout(saveTimer)
  // save right after the move settles (state is already final – animations are cosmetic)
  saveTimer = window.setTimeout(persistNow, 60)
}

function persistNow() {
  clearTimeout(saveTimer)
  const s = buildSave()
  if (!s) return
  save = JSON.parse(JSON.stringify(s))
  if (s.state.over) kvDel(saveKey(profile?.id))
  else kvSet(saveKey(profile?.id), save)
}

async function loadSave() {
  const s = await readSave<SaveData>(profile?.id)
  if (s && s.v === 1 && s.engineVersion === ENGINE_VERSION && s.state && !s.state.over) {
    // a daily save from a previous KST day can't be ranked anymore
    if (s.mode === 'daily' && s.challengeDate && s.challengeDate !== kstDate(Date.now())) s.sessionId = null
    save = s
  } else {
    save = null
    if (s) kvDel(saveKey(profile?.id))
  }
}

/* --------------------------------------------------------------- game over */
async function onGameOver() {
  setPlaying(false)
  if (!game) return
  view.setInputEnabled(false)
  audio.gameStop()
  persistNow()
  save = null
  const final = JSON.parse(JSON.stringify(game)) as GameState
  const mode = currentMode
  logEvent('blockflow', 'gameover', {
    mode, score: final.score, moves: moves.length, ranked: !!sessionId,
    tray: final.tray.map((p) => p?.shape ?? null),
    anyFits: final.tray.some((p, i) => !!p && pieceFits(final, i)),
    empty: final.cells.filter((v) => v === 0).length,
    playedMs: Date.now() - startedAt,
  })
  const prevBest = bestAtStart
  const isBest = final.score > prevBest
  localBest[mode] = Math.max(localBest[mode] || 0, final.score)
  lsSet(personalKey('localBest',profile?.id), localBest)
  const prevLast = lastScores[mode] ?? -1
  lastScores[mode] = final.score
  lsSet(personalKey('lastScores',profile?.id), lastScores)
  undoFromResult = mode === 'practice' && undoSnap && !undoUsed ? { prevLast, score: final.score } : null
  const local = lsGet(personalKey('localStats',profile?.id), { games: 0, total: 0, maxCombo: 0, blocks: 0, perfects: 0 })
  local.games++
  local.total += final.score
  local.maxCombo = Math.max(local.maxCombo, final.stats.maxCombo)
  local.blocks += final.stats.blocksCleared
  local.perfects += final.stats.perfectClears
  lsSet(personalKey('localStats',profile?.id), local)

  const sid = sessionId
  let fallback: (PendingSubmit & {owner?:number}) | undefined
  if (sid) {
    const pending = {activeMs: activeMs(), owner: profile?.id, sessionId: sid, moves: moves.slice(),
      score: final.score, engineVersion: ENGINE_VERSION, tries: 0, queuedAt: Date.now()}
    try { await queueSubmit(pending) }
    catch { fallback = pending }
  }
  // say why the game ended before the result card covers the board
  view.banner('놓을 곳이 없어요', '남은 블록이 들어갈 자리가 없어요')
  setTimeout(() => {
    audio.gameOver()
    showResult(final, mode, isBest && prevBest > 0, !!sid, prevLast, prevBest)
    if (sid && fallback && fallback.owner === profile?.id) {
      sendTraining('blockflow',fallback).then(data=>onSubmitResult(sid,data)).catch(()=>{
        if (sid === resultSession) $('result-server').textContent = '기록을 저장하지 못했어요. 인터넷 연결과 기기 저장 공간을 확인해 주세요.'
      })
    } else if (sid) flushQueue(onSubmitResult, profile?.id)
  }, 2000)
}

let resultSession: string | null = null
function compareHtml(score: number, prevLast: number, prevBest: number, isBest: boolean): string {
  let main: string
  if (prevLast < 0) main = '<p class="result-compare">첫 기록입니다. 다음 판에 도전해 보세요!</p>'
  else {
    const d = score - prevLast
    main = d > 0 ? `<p class="result-compare up">지난번보다 <b>+${fmt(d)}점</b> ▲</p>`
      : d < 0 ? `<p class="result-compare down">지난번보다 <b>${fmt(-d)}점</b> 낮아요</p>`
      : '<p class="result-compare">지난번과 같은 점수예요</p>'
  }
  const gap = prevBest - score
  const sub = !isBest && prevBest > 0 && gap > 0 ? `<p class="result-compare-sub">최고 기록까지 <b>${fmt(gap)}점</b> 남았어요</p>` : ''
  return main + sub
}

function showResult(st: GameState, mode: Mode, isBest: boolean, ranked: boolean, prevLast = -1, prevBest = 0) {
  resultSession = sessionId
  tutorialActive = false
  view.stopDemo()
  hideToast()
  const el = $('result')
  const modeLabel = mode === 'flow' ? 'FLOW' : mode === 'daily' ? `DAILY · ${challengeDate}` : 'PRACTICE'
  el.innerHTML = `
    <div class="result-card">
      <div class="result-body" role="region" aria-label="점수와 보상" tabindex="0">
        <p class="result-mode">${esc(modeLabel)}</p>
        ${isBest ? '<p class="result-best-badge">NEW BEST</p>' : ''}
        <p class="result-label">점수</p>
        <p class="result-score" id="result-score">0</p>
        <p class="result-sub">최고 기록 ${fmt(Math.max(bestFor(mode), st.score))} · STAGE ${stageForLines(st.stats.linesCleared)} 도달</p>
        ${compareHtml(st.score, prevLast, prevBest, isBest)}
        <dl class="result-stats">
          <div><dt>제거한 줄</dt><dd>${fmt(st.stats.linesCleared)}</dd></div>
          <div><dt>최대 콤보</dt><dd>${st.stats.maxCombo}</dd></div>
          <div><dt>배치 블록</dt><dd>${fmt(st.moves)}</dd></div>
          <div><dt>퍼펙트</dt><dd>${st.stats.perfectClears}</dd></div>
        </dl>
        <div class="result-server" id="result-server">${
          mode === 'practice' ? '<span class="muted">연습 모드는 기록되지 않습니다</span>'
          : ranked ? '<span class="spinner"></span> 서버에서 기록 검증 중…'
          : '<span class="muted">오프라인 훈련 · 랭킹 미반영</span>'
        }</div>
      </div>
      <div class="result-actions">
        ${undoFromResult ? `<button class="btn-secondary undo-result" id="result-undo" type="button">${UNDO_ICON}<span>마지막 블록 되돌리기 (1회)</span></button>` : ''}
        <button class="btn-primary" id="result-retry" type="button">다시 하기</button>
        <button class="btn-secondary" id="result-home" type="button">훈련 처음 화면</button>
      </div>
      ${exitRow([])}
    </div>`
  el.hidden = false
  requestAnimationFrame(() => el.classList.add('show'))
  if (isBest) setTimeout(() => { audio.bestRecord(); haptics.fire('best') }, 500)
  // count-up
  const t0 = performance.now()
  const sc = $('result-score')
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 900)
    sc.textContent = fmt(Math.round(st.score * (1 - Math.pow(1 - k, 3))))
    if (k < 1) requestAnimationFrame(step)
  }
  step()
  $('result-retry').onclick = () => { audio.tap(); hideResult(); startNewGame(mode) }
  $('result-home').onclick = () => { audio.tap(); hideResult(); goHome() }
  const ub = document.getElementById('result-undo')
  if (ub) ub.onclick = () => { if (undoFromResult) { hideResult(); undoLast(true) } }
}

function hideResult() {
  const el = $('result')
  el.classList.remove('show')
  setTimeout(() => (el.hidden = true), 220)
}

function onSubmitResult(sid: string, data: any) {
  if (data?.user && data.user.id !== profile?.id) return
  if (data?.user) setProfile(data.user)
  if (sid !== resultSession) {
    if (data?.status === 'verified' && !data.duplicate) toast('이전 훈련 기록이 서버에 반영되었습니다')
    return
  }
  const box = document.getElementById('result-server')
  if (!box) return
  if (data?.status === 'verified') {
    const parts = [`<span class="ok">✓ 기록 검증 완료</span>`]
    if (data.xp) parts.push(`<span class="xp">+${data.xp} XP</span>`)
    box.innerHTML = parts.join('')
    box.nextElementSibling?.classList.contains('cr-result') && box.nextElementSibling.remove()
    resultPanel(box,data,'blockflow')
    if (data.rewards?.length && data.levelAfter===data.levelBefore) audio.levelUp()
    if (data.levelAfter > data.levelBefore) {
      setTimeout(() => {
        audio.levelUp()
        toast(`레벨 업! Lv.${data.levelAfter} ${tierFor(data.levelAfter)}`, 2600)
      }, 700)
    }
    refreshMissionDot()
  } else {
    box.innerHTML = `<span class="warn">기록 검증 실패 (${esc(data?.reason || data?.error || 'unknown')}) · 랭킹 미반영</span>`
  }
}

/** 플레이 중 「나가기」 → 큰 글씨 나가기 창 (훈련은 자동 저장되어 있음) */
function openGameExit() {
  if (!game || exitOpen()) return
  view.setInputEnabled(false)
  if (game && !game.over) persistNow()
  const label = currentMode === 'flow' ? 'FLOW' : currentMode === 'daily' ? '데일리 챌린지' : '연습'
  setPlaying(false)
  openExitDialog({
    info: `${label} · ${fmt(game.score)}점`,
    note: game.over ? undefined : '지금까지 놓은 블록은 저장돼요. 나중에 「이어서 하기」로 계속할 수 있어요.',
    onResume: () => { setPlaying(true); view.setInputEnabled(true) },
    restart: { run: () => { view.setInputEnabled(true); startNewGame(currentMode, true) } },
    map: { label: 'BLOCK FLOW 처음 화면', icon: 'home', run: () => { view.setInputEnabled(true); goHome() } },
    beforePortal: () => { if (game && !game.over) persistNow() },
  })
}

/** 휴대폰 뒤로 가기 (true = 처리함) */
function handleBack(): boolean {
  if (!$('modal').hidden) {
    $('modal-cancel').click()
    return true
  }
  if (sheetOpen) {
    closeSheet()
    return true
  }
  if (!$('result').hidden) {
    hideResult()
    goHome()
    return true
  }
  if (document.getElementById('app')!.classList.contains('in-game')) {
    openGameExit()
    return true
  }
  return false
}

function goHome() {
  if (game && !game.over && $('screen-game').classList.contains('is-active')) logEvent('blockflow', 'exit', { mode: currentMode, score: game.score, moves: moves.length })
  setPlaying(false)
  closeExitDialog()
  view.stopDemo()
  tutorialActive = false
  audio.gameStop()
  if (game && !game.over) persistNow()
  showScreen('home')
  renderMode()
  renderProfile()
}

/* ------------------------------------------------------------------ sheets */
type SheetId = 'ranking' | 'missions' | 'records' | 'rewards' | 'settings'
const SHEET_TITLES: Record<SheetId, string> = { ranking: '랭킹', missions: '데일리 미션', records: '내 기록', rewards: '보상', settings: '설정' }
let sheetOpen: SheetId | null = null

function openSheet(id: SheetId) {
  audio.unlock()
  audio.tap()
  sheetOpen = id
  $('sheet-title').textContent = SHEET_TITLES[id]
  const body = $('sheet-body')
  body.innerHTML = '<div class="sheet-loading"><span class="spinner"></span></div>'
  $('sheet-backdrop').hidden = false
  $('sheet').hidden = false
  requestAnimationFrame(() => {
    $('sheet').classList.add('show')
    $('sheet-backdrop').classList.add('show')
  })
  const renderers: Record<SheetId, (b: HTMLElement) => void | Promise<void>> = {
    ranking: renderRanking, missions: renderMissions, records: renderRecords, rewards: renderRewards, settings: renderSettings,
  }
  Promise.resolve(renderers[id](body)).catch(() => {
    body.innerHTML = '<p class="empty">서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.</p>'
  })
}

function closeSheet() {
  sheetOpen = null
  $('sheet').classList.remove('show')
  $('sheet-backdrop').classList.remove('show')
  setTimeout(() => {
    if (!sheetOpen) {
      $('sheet').hidden = true
      $('sheet-backdrop').hidden = true
    }
  }, 240)
}

function needOnline(body: HTMLElement): boolean {
  if (!online || !token) {
    body.innerHTML = '<p class="empty">온라인 상태에서 이용할 수 있습니다.</p>'
    return false
  }
  return true
}

/* -------- ranking */
let rankRequest = 0
let rankTab = 'day'
async function renderRanking(body: HTMLElement) {
  if (!needOnline(body)) return
  const tabs = [['day', '일간'], ['week', '주간'], ['month', '월간'], ['all', '전체'], ['challenge', '챌린지']]
  const q = rankTab === 'challenge' ? '?mode=daily' : `?period=${rankTab}`
  const request = ++rankRequest
  const d = await api<any>('/rankings' + q).catch(() => null)
  if (sheetOpen !== 'ranking' || request !== rankRequest) return
  if (!d) {
    body.innerHTML = '<p class="empty">순위를 불러오지 못했어요. 다시 열어 주세요.</p>'
    return
  }
  const top3 = d.top.slice(0, 3)
  const rest = d.top.slice(3)
  const podiumOrder = [top3[1], top3[0], top3[2]]
  const row = (r: any) => `
    <li class="rank-row ${profile && r.userId === profile.id ? 'is-me' : ''}">
      <span class="rank-no">${r.rank}</span>${avatarHtml(r.avatar, 'avatar sm', r.charId)}
      <span class="rank-name">${esc(r.nickname)}<small>Lv.${r.level}</small></span>
      <b class="rank-score">${fmt(r.score)}</b>
    </li>`
  body.innerHTML = `
    <div class="seg" role="tablist">${tabs.map(([k, l]) => `<button class="seg-btn ${k === rankTab ? 'is-active' : ''}" data-rank="${k}">${l}</button>`).join('')}</div>
    <p class="sheet-note">${rankTab === 'challenge' ? `${esc(d.key)} 데일리 챌린지 · ` : ''}${fmt(d.participants)}명 참여 · 한 번의 훈련 최고 점수 기준 · KST</p>
    ${d.top.length === 0 ? '<p class="empty">아직 기록이 없습니다. 첫 번째 주인공이 되어 보세요!</p>' : `
    <div class="podium">${podiumOrder.map((r: any, i: number) => r ? `
      <div class="podium-col p${[2, 1, 3][i]}">
        ${avatarHtml(r.avatar, 'avatar lg', r.charId)}
        <span class="podium-name">${esc(r.nickname)}</span>
        <b>${fmt(r.score)}</b>
        <div class="podium-base">${[2, 1, 3][i]}</div>
      </div>` : '<div class="podium-col empty-col"></div>').join('')}</div>
    <ol class="rank-list">${rest.map(row).join('')}</ol>`}
    <div class="my-rank">${d.me ? `<span>나의 순위</span><b>${d.me.rank}위</b><span>${fmt(d.me.score)}점</span>` : '<span>이 기간에 기록이 없습니다</span>'}</div>
    <p class="sheet-foot">동점일 경우 먼저 달성한 기록이 높은 순위입니다.</p>`
  body.querySelectorAll<HTMLElement>('[data-rank]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.tap()
      rankTab = b.dataset.rank!
      renderRanking(body)
    })
  )
}

/* -------- missions */
async function renderMissions(body: HTMLElement) {
  if (!needOnline(body)) return
  const d = await api<any>('/missions')
  if (sheetOpen !== 'missions') return
  body.innerHTML = `
    <p class="sheet-note">${esc(d.day)} · 오전 6시 갱신 · 미션 자동 지급 · 한도 사용 ${fmt(d.earnedToday)}/${fmt(d.dailyCap)} 크레딧</p>
    <ul class="mission-list">${d.missions.map((m: any) => `
      <li class="mission ${m.done ? 'done' : ''}">
        <div class="mission-main">
          <p class="mission-title">${esc(m.title)}</p>
          <div class="progress"><i style="width:${Math.round((m.value / m.target) * 100)}%"></i></div>
          <p class="mission-val">${fmt(m.value)} / ${fmt(m.target)}</p>
        </div>
        <button class="mission-btn" data-claim="${esc(m.id)}" ${m.done && !m.claimed ? '' : 'disabled'}>
          ${m.claimed ? '완료' : `<span class="coin sm"></span>${m.reward}`}
        </button>
      </li>`).join('')}</ul>
    <p class="sheet-foot">${profile?.provider === 'world' ? '받은 크레딧은 원브레인월드 지갑에 들어가요(하루 최대 1,500).' : '크레딧은 테스트용이며 실제 원브레인월드 자산과 구분됩니다.'} 블록 맞추기에서 하루 150 C까지 적립돼요. 점수가 있는 검증된 훈련만 미션에 반영됩니다.</p>`
  body.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true
      try {
        const r = await api<any>(`/missions/${b.dataset.claim}/claim`, { body: {} })
        if (!r.granted) return toast('오늘 적립 한도에 도달했어요.')
        if (r.world && r.world.state !== 'done') return toast('월드 지급 상태는 내 기록에서 확인해 주세요.')
        audio.levelUp()
        toast(r.world?.limited ? (r.world.granted ? `+${r.world.granted} 크레딧 · 오늘은 여기까지 받았어요` : '오늘은 여기까지 받았어요') : r.capped ? `+${r.granted} 크레딧 (일일 한도 적용)` : `+${r.granted} 크레딧 획득!`)
        if (profile) setProfile({ ...profile, credits: r.credits })
      } catch (e) {
        toast(e instanceof ApiError && e.code === 'already_claimed' ? '이미 받은 보상입니다' : '보상 수령에 실패했습니다')
      }
      renderMissions(body)
      refreshMissionDot()
    })
  )
}

async function refreshMissionDot() {
  if (!online || !token) return
  try {
    const d = await api<any>('/missions')
    $('mission-dot').hidden = !d.missions.some((m: any) => m.done && !m.claimed)
  } catch { /* ignore */ }
}

/* -------- records */
async function renderRecords(body: HTMLElement) {
  const local = lsGet(personalKey('localStats',profile?.id), { games: 0, total: 0, maxCombo: 0, blocks: 0, perfects: 0 })
  let d: any = null
  if (online && token) {
    try { d = await api<any>('/stats') } catch { /* offline fallback */ }
  }
  if (sheetOpen !== 'records') return
  const lv = profile ? levelFromXp(profile.xp) : { level: 1, into: 0, need: 100 }
  const card = (label: string, v: string) => `<div class="stat"><dt>${label}</dt><dd>${v}</dd></div>`
  body.innerHTML = `
    <div class="level-card">
      ${avatarHtml(profile?.avatar ?? 0, 'avatar lg', profile?.charId)}
      <div>
        <p class="level-name">${esc(profile?.nickname || '게스트')}</p>
        <p class="level-tier"><b>Lv.${lv.level}</b> ${tierFor(lv.level)}</p>
        <div class="progress"><i style="width:${Math.round((lv.into / lv.need) * 100)}%"></i></div>
        <p class="level-xp">${fmt(lv.into)} / ${fmt(lv.need)} XP · 누적 ${fmt(profile?.xp || 0)} XP</p>
      </div>
    </div>
    ${d ? `
    <h3 class="sheet-h">서버 검증 기록</h3>
    <dl class="stat-grid">
      ${card('전체 최고', fmt(d.best))}${card('오늘 최고', fmt(d.todayBest))}
      ${card('이번 주 최고', fmt(d.weekBest))}${card('이번 달 최고', fmt(d.monthBest))}
      ${card('훈련 횟수', fmt(d.games))}${card('평균 점수', fmt(d.average))}
      ${card('최대 콤보', fmt(d.maxCombo))}${card('제거 블록', fmt(d.blocksCleared))}
      ${card('퍼펙트 클리어', fmt(d.perfectClears))}${card('제거한 줄', fmt(d.linesCleared))}
    </dl>
    <h3 class="sheet-h">최근 점수 추이</h3>
    ${d.recent.length >= 2 ? '<canvas id="records-chart" class="chart"></canvas>' : '<p class="empty small">훈련을 2회 이상 완료하면 그래프가 표시됩니다.</p>'}
    ` : '<p class="empty small">서버 기록은 온라인에서 확인할 수 있습니다.</p>'}
    <h3 class="sheet-h">이 기기 기록 (오프라인·연습 포함)</h3>
    <dl class="stat-grid">
      ${card('FLOW 최고', fmt(localBest.flow || 0))}${card('챌린지 최고', fmt(localBest.daily || 0))}
      ${card('연습 최고', fmt(localBest.practice || 0))}${card('훈련 횟수', fmt(local.games))}
    </dl>
    <p class="sheet-foot">훈련 기록은 참고용 플레이 통계이며 인지기능 평가나 의학적 지표가 아닙니다.</p>`
  if (d && d.recent.length >= 2) drawChart(document.getElementById('records-chart') as HTMLCanvasElement, d.recent.map((r: any) => r.score))
}

function drawChart(cv: HTMLCanvasElement, values: number[]) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = cv.clientWidth || 300
  const h = 140
  cv.width = w * dpr
  cv.height = h * dpr
  cv.style.height = h + 'px'
  const g = cv.getContext('2d')!
  g.scale(dpr, dpr)
  const max = Math.max(...values, 1)
  const px = (i: number) => 14 + (i / (values.length - 1)) * (w - 28)
  const py = (v: number) => h - 18 - (v / max) * (h - 36)
  g.strokeStyle = 'rgba(168,181,200,0.12)'
  g.lineWidth = 1
  for (let k = 0; k <= 3; k++) {
    const y = 18 + (k * (h - 36)) / 3
    g.beginPath(); g.moveTo(14, y); g.lineTo(w - 14, y); g.stroke()
  }
  const grad = g.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, 'rgba(76,141,255,0.35)')
  grad.addColorStop(1, 'rgba(76,141,255,0)')
  g.beginPath()
  values.forEach((v, i) => (i ? g.lineTo(px(i), py(v)) : g.moveTo(px(i), py(v))))
  g.lineTo(px(values.length - 1), h - 18)
  g.lineTo(px(0), h - 18)
  g.closePath()
  g.fillStyle = grad
  g.fill()
  g.beginPath()
  values.forEach((v, i) => (i ? g.lineTo(px(i), py(v)) : g.moveTo(px(i), py(v))))
  g.strokeStyle = '#4C8DFF'
  g.lineWidth = 2
  g.lineJoin = 'round'
  g.stroke()
  const bi = values.indexOf(max)
  g.fillStyle = '#F0BE4A'
  g.beginPath(); g.arc(px(bi), py(max), 4, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#A8B5C8'
  g.font = '11px sans-serif'
  g.textAlign = bi > values.length / 2 ? 'right' : 'left'
  g.fillText(fmt(max), px(bi) + (bi > values.length / 2 ? -8 : 8), py(max) + 4)
}

/* -------- rewards */
async function renderRewards(body: HTMLElement) {
  if (!needOnline(body)) return
  const d = await api<any>('/rewards')
  if (sheetOpen !== 'rewards') return
  if (profile) setProfile({ ...profile, credits: d.credits })
  const lvl = profile?.level ?? 1
  const reasonLabel: Record<string, string> = { mission: '데일리 미션', level_up: '레벨 상승', best_record: '최고 기록', weekly_rank: '주간 랭킹', admin: '관리자', stage_clear: '단계 첫 클리어', star_up: '별 승급', milestone: '돌파 기념', balanced:'골고루 훈련하기', steady:'꾸준한 훈련', practice_count:'누적 훈련', daily_first: '오늘의 첫 훈련', daily_challenge: '오늘의 도전' }
  const w = d.weekly
  body.innerHTML = `
    <div class="credit-hero"><span class="coin lg"></span><b>${fmt(d.credits)}</b>${profile?.provider === 'world' ? '' : '<small class="test-badge">TEST 크레딧</small>'}</div>
    <p class="sheet-note">훈련별 하루 최대 150 C · 오전 6시 초기화<br>3종 완료 시 하루 한 번 +60 C · 첫 훈련 +20 C<br>5회 +10 C · 10회 +20 C · 20회 +30 C</p>
    <a class="sheet-note" href="/#me">내 기록에서 지급 내역 보기 →</a>
    <h3 class="sheet-h">지난주 랭킹 보상 <small>${esc(w.week)}</small></h3>
    <div class="weekly-box">
      ${w.rank ? `<p>지난주 순위 <b>${w.rank}위</b></p>` : '<p>지난주 FLOW 랭킹 기록이 없습니다</p>'}
      <button class="btn-primary small" id="weekly-claim" ${w.amount > 0 && !w.claimed ? '' : 'disabled'}>
        ${w.claimed ? '수령 완료' : w.amount > 0 ? `${w.amount} 크레딧 받기` : '보상 없음'}
      </button>
    </div>
    <p class="sheet-note">상위 ${w.rewardTable.length}위까지 보상 · 1위 ${w.rewardTable[0]} 크레딧 · 레벨 상승 ${d.policy.levelUpReward} · 최고 기록 갱신 ${d.policy.bestRecordReward} (하루 1회) · 일일 한도 ${fmt(d.policy.dailyCap)}</p>
    <h3 class="sheet-h">테마 <small>레벨에 따라 해제 · 점수와 무관</small></h3>
    <div class="theme-grid">${THEMES.map((t) => `
      <button class="theme-card ${t.id === settings.theme ? 'is-active' : ''}" data-theme="${t.id}" ${lvl >= t.unlockLevel ? '' : 'disabled'}>
        <span class="theme-swatch">${t.colors.slice(0, 4).map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        <span>${t.name}</span>
        <small>${lvl >= t.unlockLevel ? (t.id === settings.theme ? '사용 중' : '사용 가능') : `Lv.${t.unlockLevel} 해제`}</small>
      </button>`).join('')}</div>
    <h3 class="sheet-h">센터 적립 내역</h3>
    ${d.ledger.length ? `<ul class="ledger">${d.ledger.map((l: any) => `
      <li><span>${reasonLabel[l.reason] || esc(l.reason)}</span><small>${new Date(l.created_at).toLocaleDateString('ko-KR')}</small><b>+${l.amount}</b></li>`).join('')}</ul>`
      : '<p class="empty small">아직 내역이 없습니다.</p>'}
    <p class="sheet-foot">${profile?.provider === 'world' ? '센터 적립액과 실제 월드 지급액은 다를 수 있어요. 내 기록에서 월드 지급액을 확인하세요.' : '실제 원브레인월드 크레딧 API 연동 전까지 모든 크레딧은 테스트용입니다.'}</p>`
  $('weekly-claim')?.addEventListener('click', async () => {
    try {
      const r = await api<any>('/rewards/weekly/claim', { body: {} })
      if (!r.granted) return toast('남은 한도가 부족해요. 오전 6시 이후 다시 받아 주세요.')
      if (r.world && r.world.state !== 'done') return toast('월드 지급 상태는 내 기록에서 확인해 주세요.')
      audio.levelUp()
      toast(r.world?.limited ? (r.world.granted ? `+${r.world.granted} 크레딧 · 오늘은 여기까지 받았어요` : '오늘은 여기까지 받았어요') : `+${r.granted} 크레딧 획득!`)
    } catch {
      toast('보상을 받을 수 없습니다')
    }
    renderRewards(body)
  })
  body.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) =>
    b.addEventListener('click', () => {
      applyTheme(b.dataset.theme!)
      renderRewards(body)
    })
  )
}

function applyTheme(id: string) {
  settings.theme = id
  const t = themeById(id)
  view.setTheme(t)
  audio.setInstrument(t.instrument)
  persistSettings()
  audio.tap()
}

/* -------- settings */
function renderSettings(body: HTMLElement) {
  const sw = (key: keyof Settings, label: string, sub = '') => `
    <label class="set-row"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span>
      <input type="checkbox" class="toggle" data-set="${key}" ${settings[key] ? 'checked' : ''}></label>`
  const slider = (key: 'musicVolume' | 'sfxVolume', label: string) => `
    <label class="set-row"><span>${label}</span>
      <input type="range" min="0" max="100" step="5" data-range="${key}" value="${Math.round(settings[key] * 100)}"></label>`
  const seg = (key: 'fx' | 'quality' | 'musicStyle', label: string, opts: [string, string][]) => `
    <div class="set-row col"><span>${label}</span>
      <div class="seg">${opts.map(([v, l]) => `<button class="seg-btn ${settings[key] === v ? 'is-active' : ''}" data-seg="${key}" data-val="${v}">${l}</button>`).join('')}</div></div>`
  body.innerHTML = `
    <h3 class="sheet-h">사운드</h3>
    ${sw('muted', '전체 음소거')}
    ${sw('music', '배경음악', '아주 작은 바탕음만 조용히 깔립니다. 스테이지가 오르면 화음만 부드럽게 바뀝니다.')}
    ${slider('musicVolume', '배경음악 음량')}
    ${sw('sfx', '효과음')}
    ${slider('sfxVolume', '효과음 음량')}
    <h3 class="sheet-h">조작 · 진동</h3>
    ${sw('vibration', '진동', haptics.supported ? '' : '이 기기/브라우저는 진동을 지원하지 않습니다')}
    ${sw('tapAssist', '터치 보조 모드', '블록을 탭해 선택 → 보드을 탭해 위치 확인 → 한 번 더 탭해 배치')}
    <h3 class="sheet-h">보기</h3>
    ${sw('bigText', '큰 글씨', '메뉴·결과·설정 화면의 글자를 크게 보여 줍니다')}
    <div class="set-row"><span>플레이 방법 다시 보기<small>다음 훈련에서 손가락 안내가 다시 나옵니다</small></span>
      <button class="btn-secondary small" id="tutorial-reset" type="button">다시 보기</button></div>
    <h3 class="sheet-h">그래픽</h3>
    ${seg('fx', '애니메이션 효과', [['high', '기본'], ['low', '줄임'], ['off', '최소']])}
    ${seg('quality', '그래픽 품질', [['auto', '자동'], ['high', '고품질'], ['saver', '절전']])}
    <h3 class="sheet-h">프로필</h3>
    <div class="set-row col">
      <span>닉네임</span>
      ${profile?.provider === 'world'
        ? `<div class="nick-row"><input id="nick-input" value="${esc(profile.nickname)}" disabled><button class="btn-secondary small" id="nick-save" disabled>월드 닉네임</button></div><p class="set-hint">원브레인월드 닉네임을 사용해요. 바꾸려면 원브레인월드 &gt; 내 정보에서 바꿔 주세요.</p>`
        : profile?.provider === 'neuro'
        ? `<div class="nick-row"><input id="nick-input" value="${esc(profile.nickname)}" disabled><button class="btn-secondary small" id="nick-save" disabled>앱 대화명</button></div><p class="set-hint">뉴로메트릭 앱의 대화명을 사용해요. 바꾸려면 앱 &gt; 마이페이지에서 바꿔 주세요.</p>`
        : `<div class="nick-row"><input id="nick-input" maxlength="12" value="${esc(profile?.nickname || '')}" placeholder="2~12자"><button class="btn-secondary small" id="nick-save">저장</button></div>`}
    </div>
    <div class="set-row col"><span>아바타</span>
      <div class="avatar-grid">${AVATAR_COLORS.map((_, i) => `<button class="avatar-pick ${profile?.avatar === i ? 'is-active' : ''}" data-avatar="${i}">${avatarHtml(i, 'avatar sm')}</button>`).join('')}</div>
    </div>
    <h3 class="sheet-h">정보</h3>
    <div class="about">
      <p>BRAIN TOUCH : BLOCK FLOW · 엔진 v${ENGINE_VERSION}</p>
      <p>모든 효과음과 배경음악은 Web Audio API로 실시간 합성한 자체 제작 사운드입니다.</p>
      <p>회원: ${profile ? (profile.provider === 'world' ? `원브레인월드 회원 #${profile.id}` : profile.provider === 'neuro' ? `뉴로메트릭 회원 #${profile.id}` : `게스트 #${profile.id}`) : '오프라인'} · 크레딧: ${profile?.provider === 'world' ? '원브레인월드 지갑 연결' : '테스트용'}</p>
    </div>`
  body.querySelectorAll<HTMLInputElement>('[data-set]').forEach((el) =>
    el.addEventListener('change', () => {
      ;(settings as any)[el.dataset.set!] = el.checked
      persistSettings()
      audio.tap()
      if (el.dataset.set === 'vibration' && el.checked) haptics.fire('clear')
      if (el.dataset.set === 'tapAssist') view.setState(game || newGame(1))
      if (el.dataset.set === 'bigText') toast(settings.bigText ? '큰 글씨를 켰습니다' : '큰 글씨를 껐습니다', 1200)
    })
  )
  body.querySelectorAll<HTMLInputElement>('[data-range]').forEach((el) => {
    el.addEventListener('input', () => {
      ;(settings as any)[el.dataset.range!] = Number(el.value) / 100
      persistSettings()
    })
    el.addEventListener('change', () => {
      if (el.dataset.range === 'sfxVolume') audio.clear(1, 1)
    })
  })
  body.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.seg as 'fx' | 'quality' | 'musicStyle'
      ;(settings as any)[k] = b.dataset.val
      if (k === 'quality') view.setQuality(settings.quality)
      persistSettings()
      audio.tap()
      renderSettings(body)
    })
  )
  $('tutorial-reset').addEventListener('click', () => {
    audio.tap()
    lsSet('tutorial', { done: false })
    lsSet('nofitHint', { done: false })
    lsSet('undoHint', { done: false })
    toast('다음 훈련에서 플레이 방법을 다시 보여 드릴게요', 2200)
  })
  $('nick-save').addEventListener('click', async () => {
    const v = ($('nick-input') as HTMLInputElement).value
    try {
      const r = await api<any>('/me', { method: 'PATCH', body: { nickname: v } })
      setProfile(r.user)
      toast('닉네임이 변경되었습니다')
    } catch (e) {
      toast(e instanceof ApiError && e.code === 'nickname_managed' ? (profile?.provider === 'world' ? '닉네임은 원브레인월드 닉네임을 사용해요' : '닉네임은 뉴로메트릭 앱의 대화명을 사용해요') : e instanceof ApiError && e.code === 'invalid_nickname' ? '닉네임은 2~12자의 한글/영문/숫자로 입력해 주세요' : '온라인에서 변경할 수 있습니다')
    }
  })
  body.querySelectorAll<HTMLButtonElement>('[data-avatar]').forEach((b) =>
    b.addEventListener('click', async () => {
      try {
        const r = await api<any>('/me', { method: 'PATCH', body: { avatar: Number(b.dataset.avatar) } })
        setProfile(r.user)
        audio.tap()
        renderSettings(body)
      } catch {
        toast('온라인에서 변경할 수 있습니다')
      }
    })
  )
}

/* ------------------------------------------------------------------ wiring */
function bindUi() {
  document.querySelectorAll<HTMLElement>('.mode-tab').forEach((t) =>
    t.addEventListener('click', () => {
      audio.unlock()
      audio.tap()
      selectedMode = t.dataset.mode as Mode
      lsSet('ui', { mode: selectedMode })
      renderMode()
    })
  )
  $('btn-start').addEventListener('click', () => { audio.tap(); startNewGame(selectedMode) })
  $('btn-continue').addEventListener('click', () => { audio.tap(); continueGame() })
  $('btn-new').addEventListener('click', () => { audio.tap(); startNewGame(selectedMode) })
  $('btn-home').addEventListener('click', () => { audio.unlock(); openGameExit() })
  $('btn-undo').addEventListener('click', () => { audio.unlock(); undoLast(false) })
  $('btn-sound').addEventListener('click', () => {
    audio.unlock()
    settings.muted = !settings.muted
    persistSettings()
    audio.tap()
    toast(settings.muted ? '소리 꺼짐' : '소리 켜짐', 1000)
  })
  document.querySelectorAll<HTMLElement>('[data-sheet]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.sheet as SheetId)))
  $('btn-profile').addEventListener('click', () => openSheet('records'))
  $('btn-credits').addEventListener('click', () => openSheet('rewards'))
  $('sheet-close').addEventListener('click', () => { audio.tap(); closeSheet() })
  $('sheet-backdrop').addEventListener('click', closeSheet)

  // first gesture anywhere unlocks audio
  const unlock = () => audio.unlock()
  window.addEventListener('pointerdown', unlock, { capture: true })
  window.addEventListener('keydown', unlock, { capture: true })

  // block pinch-zoom / double-tap zoom / pull-to-refresh within the app
  document.addEventListener('gesturestart', (e) => e.preventDefault())
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false })
  document.addEventListener('touchmove', (e) => {
    const t = e.target as HTMLElement
    if (!t.closest('.sheet-body, .result-body') || (e as TouchEvent).touches.length > 1) e.preventDefault()
  }, { passive: false })

  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden'
    if (hidden) persistNow()
    audio.setHidden(hidden)
    view.setHidden(hidden || !$('screen-game').classList.contains('is-active'))
    if (!hidden) flushQueue(onSubmitResult, profile?.id)
  })
  window.addEventListener('pagehide', () => persistNow())
  window.addEventListener('online', () => { online = true; ensureAuth().then(() => flushQueue(onSubmitResult, profile?.id)) })
  window.addEventListener('offline', () => { online = false })

  // viewport height fix for mobile browser bars
  const setVh = () => document.documentElement.style.setProperty('--vh', (window.visualViewport?.height || window.innerHeight) * 0.01 + 'px')
  setVh()
  window.visualViewport?.addEventListener('resize', setVh)
  window.addEventListener('resize', setVh)
}

/** Links from the OneBrain Center main page: ?resume=1 and #ranking|missions|records|rewards|settings */
function handleDeepLink() {
  const url = new URL(location.href)
  const resume = url.searchParams.get('resume') === '1'
  const sheet = url.hash.slice(1) as SheetId
  if (resume || sheet) history.replaceState(null, '', url.pathname)
  if (resume && save && !save.state.over) {
    selectedMode = save.mode
    renderMode()
    continueGame()
    return
  }
  if (sheet && sheet in SHEET_TITLES) openSheet(sheet)
}

async function boot() {
  installShell({ sfx: { unlock: () => audio.unlock(), tap: () => audio.tap() }, onBack: handleBack, theme: 'bf' })
  bindUi()
  persistSettings()
  if (profile?.id) {
    personalKey('localStats',profile.id)
    await readSave<SaveData>(profile.id)
  }
  await ensureAuth()
  await loadSave()
  renderMode()
  document.getElementById('app')!.classList.remove('booting')
  renderProfile()
  flushQueue(onSubmitResult, profile?.id)
  refreshMissionDot()
  handleDeepLink()
  window.addEventListener('hashchange', () => handleDeepLink())
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }
  // expose a tiny debug/testing surface (no secrets)
  ;(window as any).__bt = {
    get game() { return game },
    get save() { return save },
    view,
    audio,
    get stage() { return currentStage },
    get demo() { return view.demoActive },
    get undo() { return { snap: !!undoSnap, used: undoUsed, fromResult: !!undoFromResult } },
    undoLast: () => undoLast(false),
    fits: (s: number) => !!game && !!game.tray[s] && pieceFits(game, s),
    shapeCount: SHAPES.length,
    shapeSize: (i: number) => SHAPES[i]?.cells.length ?? 0,
    canPlace: (s: number, r: number, c: number) => !!game && canPlacePiece(game, s, r, c),
    cellsOf: (s: number) => {
      const p = game?.tray[s]
      return p ? SHAPES[p.shape].cells : null
    },
    shapeOf: (s: number) => {
      const p = game?.tray[s]
      return p ? { w: SHAPES[p.shape].w, h: SHAPES[p.shape].h } : null
    },
    place: (s: number, r: number, c: number) => {
      const res = doMove(s, r, c)
      view.invalidate()
      return !!res?.ok
    },
  }
}

boot()
