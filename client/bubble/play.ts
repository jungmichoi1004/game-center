import { startActivity, setPlaying, activeMs } from '../activity'
import { resend, sendTraining } from '../net'
/**
 * 버블바다 — stage flow: start popup (goal + help items) → countdown → play → result.
 * Every drag is applied through the shared engine; the server replays the same
 * moves on submit and decides stars / unlocks / pearls.
 */
import { preview, resultPanel } from '../reward-panel'
import {
  BOOSTERS,
  BUBBLE_ENGINE_VERSION,
  BubbleRun,
  CHAPTERS,
  FEVER_NEED,
  RAINBOW,
  STAGE_COUNT,
  chapterOf,
  findChain,
  stageDef,
  starsFor,
  type BoosterId,
  type Boosters,
  type BubbleMetrics,
  type Cell,
  type MoveEvent,
} from '../../src/bubble/engine'
import { bubbleTargets } from '../../src/bubble/targets'
import { api, ApiError } from '../net'
import { COLOR_KO, boosterIcon, chest, fishFlag, octopus, pearlIcon, puffer, starIcon, starsRow, swatch, tank, type Mood } from './art'
import { Board } from './board'
import { exitButton, exitRow, openExitDialog, closeExitDialog, exitOpen } from '../shell'
import { $, LOCK_ICON, PLAY_ICON, REPLAY_ICON, S, X_ICON, closeOverlay, esc, fmt, haptics, openOverlay, saveSettings, sfx, show, sleep, stageOf, toast, type Wallet } from './state'

type Mode = 'ranked' | 'offline'
interface Ctx {
  n: number
  mode: Mode
  run: BubbleRun
  sessionId: string | null
  board: Board | null
  ended: boolean
  paused: boolean
  started: boolean
  busy: boolean
  t0: number
  pausedMs: number
  pauseAt: number
  timer: number
  lowWarned: boolean
  shellStreak: number
  speechT: number
}
let ctx: Ctx | null = null

/* ================================================================ texts */
const RULE_TIP: Record<number, string> = {
  1: '같은 색 버블을 손가락으로 3개 이상 이어 보세요. 옆이나 대각선으로 이어도 돼요.',
  2: '초록 버블(나뭇잎)이 새로 나와요. 길게 이을수록 점수가 훨씬 커져요.',
  3: '5개 이상 이으면 성게 폭탄이 생겨요. 성게를 누르면 주변이 함께 터져요!',
  4: '얼음 버블은 한 번 이으면 얼음만 깨지고, 한 번 더 이어야 터져요.',
  5: '정해진 색을 목표만큼 모으면 보너스 500점! 위쪽 미션 칸을 보세요.',
  6: '하늘색 버블(물방울)이 파랑과 비슷해요. 모양 표시를 보고 구분하세요.',
  7: '물고기 깃발 색만 점수가 나요. 깃발은 몇 번마다 바뀌어요. 지금부터 시간 제한!',
  8: '산소통이 줄어들기 전에 많이 터뜨리세요. 망설이지 말고 이어 보세요.',
  9: '조개 색은 처음 1.5초 동안 보여요. 기억해 두세요! 맞는 색 줄에 넣으면 +40점, 틀리면 그 수는 0점이에요.',
  10: '터뜨린 점수만큼 문어 왕 체력이 깎여요. 먹물은 옆 버블을 터뜨려서 지우세요!',
}
const DAILY_TIP = '오늘은 모두 같은 바다예요. 도움 아이템 없이 최고 점수에 도전하세요!'
const PRAISE = ['좋아요!', '멋져요!', '훌륭해요!', '대단해요!', '최고예요!']

/* ================================================================ goal modal */
const pickable = (n: number) => n > 0
function walletOf(): Wallet {
  return S.progress?.wallet || { pearls: 0, rainbow: 0, shuffle: 0, plus: 0 }
}

export function openStage(n: number) {
  closeOverlay()
  const def = stageDef(n)
  const st = stageOf(n)
  if (n > 0 && st && !st.unlocked) return openLocked(n)
  const t = bubbleTargets(n)
  const best = n === 0 ? S.progress?.daily.best || 0 : st?.best || 0
  const ch = n ? chapterOf(n) : null
  const spec = def.spec
  const w = walletOf()
  const pick = S.settings.pick
  for (const b of BOOSTERS) if ((w[b.id] || 0) <= 0) pick[b.id] = false
  const limit = spec.timeSec
    ? `<b>산소 ${spec.timeSec}초</b><span>시간 안에 많이 터뜨리세요</span>`
    : `<b>남은 횟수 ${spec.moves}번</b><span>시간 제한 없어요. 천천히 이어 주세요.</span>`
  const goal = def.boss
    ? `<div class="goalrow"><div class="pass"><small>통과</small><b>문어 왕 물리치기</b></div><div><small>★★</small><b>${fmt(t.s2)}</b></div><div><small>★★★</small><b>${fmt(t.s3)}</b></div></div>`
    : `<div class="goalrow"><div class="pass"><small>통과</small><b>${fmt(t.pass)}</b></div><div><small>★★</small><b>${fmt(t.s2)}</b></div><div><small>★★★</small><b>${fmt(t.s3)}</b></div></div>`
  const mission = spec.mission ? `<div class="rule"><span class="ri">${swatch(spec.mission.color, 40)}</span><div><b>미션: ${COLOR_KO[spec.mission.color]} ${spec.mission.count}개 터뜨리기</b><span>성공하면 보너스 +500점</span></div></div>` : ''
  const back = openOverlay(`<div class="panel modal" id="goal-modal">
    <button class="x" type="button" data-close aria-label="닫기">${X_ICON}</button>
    <div class="sea-ballad">
      <div class="sea-chapter"><b>버블바다</b><span>${n ? `${ch!.n}-${def.idx} 단계${def.boss?' · 보스':''}` : '오늘의 바다'}</span></div>
      <div class="sea-portrait">${def.boss?octopus(220,115,'angry'):puffer(92,'wink')}</div>
      <h2>${esc(def.title)}</h2>
    </div>
    <div class="sea-compare"><div>목표 점수<b>${fmt(t.pass)}점</b></div><div>나의 최고<b>${best?fmt(best)+'점':'첫 도전'}</b></div></div>
    <div class="sea-tip">${best && t.pass>best?fmt(t.pass-best)+'점 더 올리면 통과예요!':spec.timeSec?'제한 시간 '+spec.timeSec+'초':'총 '+spec.moves+'회 · 시간 제한 없음'}</div>
    <div id="cr-preview"></div>
    <details class="sea-help" ${n===1?'open':''}><summary>별 기준과 훈련 방법</summary>
    ${goal}
    <div class="rule"><span class="ri">${spec.timeSec ? tank(1, spec.timeSec + '초') : '<b class="hand">✋</b>'}</span><div>${limit}</div></div>
    ${mission}
    <div class="rule tipr"><span class="ri">${puffer(44, 'happy')}</span><div><span>${n === 0 ? DAILY_TIP : RULE_TIP[ch!.n]}</span></div></div>
    </details>
    <details class="sea-help" ${Object.values(pick).some(Boolean)&&pickable(n)?'open':''}><summary>도움 아이템 · 진주 ${fmt(w.pearls)}개</summary>
    ${pickable(n) ? `<p class="bh">도움 아이템 고르기 <small>(진주 ${fmt(w.pearls)}개)</small></p>
    <div class="boost" id="boost">${BOOSTERS.map((b) => `<button type="button" class="bst ${pick[b.id] ? 'on' : ''} ${(w[b.id] || 0) <= 0 ? 'zero' : ''}" data-b="${b.id}" aria-pressed="${pick[b.id] ? 'true' : 'false'}" aria-label="${b.ko} ${w[b.id] || 0}개">${boosterIcon(b.id, 46)}<em>${w[b.id] || 0}</em><span>${b.ko}</span></button>`).join('')}</div>
    <button class="link" type="button" id="btn-shop">진주로 아이템 사기</button>` : '<p class="bh small">오늘의 바다는 도움 아이템 없이 겨뤄요</p>'}
    </details>
    <button class="cb green go" type="button" id="btn-go">▶　훈련 시작하기</button>
  </div>`)
  back.querySelectorAll<HTMLElement>('[data-b]').forEach((el) =>
    el.addEventListener('click', () => {
      const id = el.dataset.b as BoosterId
      if ((walletOf()[id] || 0) <= 0) return toast(`${BOOSTERS.find((b) => b.id === id)!.ko}이(가) 없어요 · 진주로 살 수 있어요`)
      sfx.unlock()
      sfx.tap()
      pick[id] = !pick[id]
      saveSettings()
      el.classList.toggle('on', pick[id])
      el.setAttribute('aria-pressed', pick[id] ? 'true' : 'false')
    })
  )
  back.querySelector('#btn-shop')?.addEventListener('click', () => openShop(() => openStage(n)))
  preview($('cr-preview'),'bubble',n)
  back.querySelector('#btn-go')!.addEventListener('click', () => {
    sfx.unlock()
    sfx.tap()
    begin(n)
  })
}

export function openLocked(n: number) {
  const prev = n - 1
  const pst = stageOf(prev)
  const need = bubbleTargets(prev).pass
  const best = pst?.best || 0
  const back = openOverlay(`<div class="panel modal sheet" id="locked-modal">
    <button class="x" type="button" data-close aria-label="닫기">${X_ICON}</button>
    <p class="m-sub left">${chapterOf(n).n}장 ${chapterOf(n).name}</p>
    <h2 class="m-title left">${chapterOf(n).n}-${stageDef(n).idx} 단계 <span class="t2">${esc(stageDef(n).title)}</span></h2>
    <div class="lockcard">
      <div class="h"><span class="lk">${LOCK_ICON}</span>${chapterOf(prev).n}-${stageDef(prev).idx} 단계에서 ${stageDef(prev).boss ? '문어 왕을 물리치면' : `${fmt(need)}점 이상이면`} 열려요</div>
      <div class="mini-track"><i style="width:${Math.min(100, (best / need) * 100).toFixed(1)}%"></i></div>
      <div class="mini-lb"><span>내 최고 <b>${fmt(best)}</b></span><span>목표 <b>${fmt(need)}</b></span></div>
    </div>
    <button class="cb green go" type="button" id="btn-prev" ${pst?.unlocked === false ? 'disabled' : ''}><span class="ol thin">${chapterOf(prev).n}-${stageDef(prev).idx} 단계 도전</span></button>
  </div>`, { bottom: true })
  back.querySelector('#btn-prev')!.addEventListener('click', () => openStage(prev))
}

/* ================================================================ shop */
export function openShop(after?: () => void) {
  const w = walletOf()
  const back = openOverlay(`<div class="panel modal" id="shop-modal">
    <div class="ribbon"><span class="ol thin">보물 상점</span></div>
    <button class="x" type="button" data-close aria-label="닫기">${X_ICON}</button>
    <p class="m-sub">진주는 훈련하면 모여요 · 크레딧과는 관계없어요</p>
    <div class="pearlbig">${pearlIcon(34)}<b id="shop-pearls">${fmt(w.pearls)}</b></div>
    <div class="shop">${BOOSTERS.map((b) => `<div class="shopi"><span class="si">${boosterIcon(b.id, 48)}</span><div class="st"><b>${b.ko}</b><small class="own">보유 <span data-own="${b.id}">${w[b.id] || 0}</span>개</small><span>${b.desc}</span></div>
      <button class="cb buy" type="button" data-buy="${b.id}" ${w.pearls < b.price ? 'disabled' : ''}>${pearlIcon(18)}${b.price}</button></div>`).join('')}</div>
    <button class="cb blue go" type="button" data-close><span class="ol thin">닫기</span></button>
  </div>`, { onClose: after })
  back.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (!S.token || !navigator.onLine) return toast('인터넷에 연결되면 살 수 있어요')
      btn.disabled = true
      try {
        const r = await api<{ wallet: Wallet }>('/bubble/shop', { body: { item: btn.dataset.buy } })
        if (S.progress) S.progress.wallet = r.wallet
        sfx.unlock()
        sfx.goal()
        toast(`${BOOSTERS.find((b) => b.id === btn.dataset.buy)!.ko} 1개를 샀어요`)
        $('shop-pearls').textContent = fmt(r.wallet.pearls)
        back.querySelectorAll<HTMLElement>('[data-own]').forEach((e) => (e.textContent = String(r.wallet[e.dataset.own as BoosterId] || 0)))
        back.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => (b.disabled = r.wallet.pearls < BOOSTERS.find((x) => x.id === b.dataset.buy)!.price))
      } catch (e) {
        if (e instanceof ApiError && e.code === 'not_enough_pearls') toast('진주가 모자라요')
        else toast('지금은 살 수 없어요. 잠시 후 다시 해 주세요')
        btn.disabled = false
      }
    })
  )
}

/* ================================================================ begin */
let beginning = false
export async function begin(n: number) {
  if (beginning) return
  beginning = true
  let c: Ctx
  try {
    closeOverlay()
    let mode: Mode = 'offline'
    let seed = (Math.random() * 2 ** 32) >>> 0
    let sessionId: string | null = null
    let boosters: Boosters = {}
    const want = n > 0 ? { ...S.settings.pick } : {}
    if (S.token && navigator.onLine) {
      try {
        const r = await api<{ sessionId: string; seed: number; engineVersion: string; boosters: Boosters; wallet?: Wallet }>('/bubble/sessions', { body: { stage: n, boosters: want, engineVersion: BUBBLE_ENGINE_VERSION }, timeout: 8000 })
        if (r.engineVersion === BUBBLE_ENGINE_VERSION) {
          mode = 'ranked'
          seed = r.seed
          sessionId = r.sessionId
          boosters = r.boosters
          if (r.wallet && S.progress) S.progress.wallet = r.wallet
        }
      } catch (e) {
        if (e instanceof ApiError && e.code === 'stage_locked') {
          await S.refresh()
          return openLocked(n)
        }
        if (e instanceof ApiError && e.code === 'not_enough_items') {
          if (S.progress && e.data?.wallet) S.progress.wallet = e.data.wallet
          return toast('도움 아이템이 모자라요. 다시 골라 주세요')
        }
        if (e instanceof ApiError && e.status === 429) return toast('잠시 후 다시 시도해 주세요')
      }
    }
    if (mode === 'offline') toast('인터넷 연결이 없어 이번 판은 기록되지 않아요', 2800)
    c = { n, mode, run: new BubbleRun(n, seed, boosters), sessionId, board: null, ended: false, paused: false, started: false, busy: false, t0: 0, pausedMs: 0, pauseAt: 0, timer: 0, lowWarned: false, shellStreak: 0, speechT: 0 }
    ctx = c
  } finally {
    beginning = false
  }
  await runGame(c!)
}

/* ================================================================ play screen */
function hudLeft(c: Ctx): string {
  if (c.run.timed) {
    const left = Math.max(0, c.run.limitMs - elapsed(c))
    const s = Math.ceil(left / 1000)
    return `<small>산소</small>${tank(left / c.run.limitMs, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)}`
  }
  return `<small>남은 횟수</small><b>${c.run.movesLeft}</b>`
}

function renderShell(c: Ctx) {
  const def = c.run.def
  const ch = c.n ? chapterOf(c.n) : null
  const t = bubbleTargets(c.n)
  const spec = c.run.spec
  const top = Math.max(t.s3 * 1.04, 1)
  const mk = (v: number, on: boolean) => `<span class="pst" style="left:${Math.min(97, (v / top) * 100).toFixed(1)}%">${starIcon(on, 26)}</span>`
  let extra = ''
  if (spec.boss) extra = `<div class="boss" id="p-boss"><div class="octo-wrap" id="p-octo">${octopus(300, 132)}</div><div class="boss-info"><div class="hp"><b class="ol thin">체력</b><div class="track"><i id="p-hp" style="width:100%"></i></div><b class="ol thin" id="p-hpn">100%</b></div><div id="p-ink" role="status"></div></div></div>`
  else if (spec.target !== undefined) extra = `<div class="flag" id="p-flag"></div>`
  else if (spec.mission) extra = `<div class="mission" id="p-mission"></div>`
  $('scr-play').innerHTML = `
    <div class="hud">
      ${exitButton('btn-pause')}
      <div class="scorebox ${def.boss ? 'boss' : ''}"><small>${c.n === 0 ? '오늘의 바다' : `${ch!.n}-${def.idx} 단계${def.boss ? ' · 보스' : ''}`}</small><b id="p-score">0</b></div>
      <div class="moves" id="p-left">${hudLeft(c)}</div>
    </div>
    <div class="goalbar"><div class="track"><i id="p-bar" style="width:0"></i>${def.boss ? '' : mk(t.pass, false)}${mk(t.s2, false)}${mk(t.s3, false)}</div></div>
    ${extra}
    <div class="stage" id="p-stage"><canvas id="p-canvas" aria-label="버블 판"></canvas><div class="praise ol gold" id="p-praise"></div></div>
    <div class="pfoot">
      <div class="fever"><b class="ol thin">버블 피버</b><div class="track"><i id="p-fever" style="width:0"></i></div></div>
      <div class="mrow">
        <div class="masc" id="p-masc">${puffer(64, 'happy')}</div>
        <div class="speech" id="p-speech" hidden></div>
        ${c.run.boosters.shuffle ? `<button class="bst sm" type="button" id="btn-shuffle" aria-label="섞기 사용">${boosterIcon('shuffle', 34)}<span>섞기</span></button>` : ''}
      </div>
    </div>`
  $('btn-pause').addEventListener('click', () => pause())
  $('btn-shuffle')?.addEventListener('click', () => doMove([-1]))
  c.board = new Board($('p-canvas') as HTMLCanvasElement, c.run, {
    canInput: () => !!ctx && ctx === c && c.started && !c.paused && !c.ended && !c.busy,
    onMove: (cells) => doMove(cells),
    onShort: (len, kind) => {
      if (kind === 'ink') say('먹물은 옆 버블을 터뜨려서 지워요!', 'wow')
      else if (len > 0) {
        sfx.timeout()
        say('같은 색을 3개 이상 이어야 터져요', 'happy')
      }
    },
    onStep: (len) => {
      if (len === 1) $('p-praise').classList.remove('show')
      sfx.note(Math.min(15, len + 2))
      if (len >= 2) haptics.fire('place')
    },
  })
  updateHud(c)
}

function elapsed(c: Ctx): number {
  if (!c.started) return 0
  const now = c.paused ? c.pauseAt : performance.now()
  return Math.max(0, Math.round(now - c.t0 - c.pausedMs))
}

function updateHud(c: Ctx) {
  const run = c.run
  $('p-score').textContent = fmt(run.score)
  $('p-left').innerHTML = hudLeft(c)
  $('p-left').classList.toggle('warn', run.timed ? run.limitMs - elapsed(c) < 15000 : run.movesLeft <= 3)
  const t = bubbleTargets(c.n)
  const top = Math.max(t.s3 * 1.04, 1)
  $('p-bar').style.width = Math.min(100, (run.score / top) * 100).toFixed(1) + '%'
  const marks = $('scr-play').querySelectorAll<HTMLElement>('.goalbar .pst')
  const vals = run.def.boss ? [t.s2, t.s3] : [t.pass, t.s2, t.s3]
  marks.forEach((m, k) => {
    const on = run.score >= vals[k]
    if (m.dataset.on !== String(on)) {
      m.dataset.on = String(on)
      m.innerHTML = starIcon(on, 26)
      if (on) m.classList.add('pop')
    }
  })
  $('p-fever').style.width = run.feverLeft > 0 ? '100%' : Math.min(100, (run.fever / FEVER_NEED) * 100).toFixed(0) + '%'
  $('p-fever').parentElement!.classList.toggle('on', run.feverLeft > 0)
  if (c.board) c.board.fever = run.feverLeft > 0
  const spec = run.spec
  if (spec.boss) {
    const f = run.bossHpLeft / spec.boss.hp
    $('p-hp').style.width = (f * 100).toFixed(1) + '%'
    $('p-hpn').textContent = Math.ceil(f * 100) + '%'
    const mood = run.bossWin ? 'beaten' : f > .75 ? 'smug' : f > .5 ? 'surprised' : f > .25 ? 'angry' : 'worried'
    if ($('p-boss').dataset.mood !== mood) {
      $('p-boss').dataset.mood = mood
      $('p-octo').innerHTML = octopus(300,132,mood)
    }
    const left = spec.boss.inkEvery - run.movesUsed % spec.boss.inkEvery
    const attack = !run.finished && left < run.movesLeft
    $('p-ink').textContent = attack ? `먹물 공격까지 ${left}회` : run.bossWin ? '문어 왕 격파!' : run.finished ? '도전 완료' : '마지막 기회!'
    $('p-ink').classList.toggle('urgent', attack && left === 1)
  } else if (spec.target !== undefined) {
    const tg = run.target!
    const nx = run.nextTarget!
    $('p-flag').innerHTML = `${fishFlag(tg, 66, 46)}<div class="ft"><b>지금은 <span class="c${tg}">${COLOR_KO[tg]}</span>만 점수!</b><small>${run.targetIn}번 뒤에 깃발이 바뀌어요</small></div><div class="nx"><small>다음</small>${swatch(nx, 28)}</div>`
    if (c.board) c.board.dimOthers = tg
  } else if (spec.mission) {
    const m = spec.mission
    const got = Math.min(m.count, run.missionGot)
    $('p-mission').innerHTML = `${swatch(m.color, 40)}<div class="ft"><b>${run.missionDone ? '미션 성공! +500점' : `${COLOR_KO[m.color]} ${m.count}개 터뜨리기`}</b><div class="mt"><i style="width:${((got / m.count) * 100).toFixed(0)}%"></i></div></div><b class="mc">${got}/${m.count}</b>`
    $('p-mission').classList.toggle('done', run.missionDone)
  }
}

function say(text: string, mood: Mood = 'happy', ms = 2600) {
  const c = ctx
  if (!c) return
  const sp = $('p-speech')
  if (!sp) return
  sp.textContent = text
  sp.hidden = false
  sp.classList.remove('in')
  void sp.offsetWidth
  sp.classList.add('in')
  $('p-masc').innerHTML = puffer(64, mood)
  clearTimeout(c.speechT)
  c.speechT = window.setTimeout(() => {
    sp.hidden = true
    if (ctx === c && $('p-masc')) $('p-masc').innerHTML = puffer(64, !c.run.timed && c.run.movesLeft <= 3 ? 'wow' : 'happy')
  }, ms)
}
function praise(text: string) {
  const el = $('p-praise')
  if (!el) return
  el.textContent = text
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
}

async function runGame(c: Ctx) {
  show('play')
  renderShell(c)
  await c.board!.whenReady()
  const first = c.n === 1 && !S.settings.seenDemo
  if (first) {
    c.board!.startDemo(findChain(c.run, { maxLen: 4 }))
    say('같은 색 버블을 손가락으로 이어 보세요!', 'happy', 60000)
  } else {
    await countdown(c)
    if (c.ended) return
    if (c.n === 0) say('오늘의 바다! 최고 점수에 도전해요', 'happy')
    else if (stageDef(c.n).idx === 1) say(RULE_TIP[chapterOf(c.n).n], 'happy', 4200)
    else if (c.run.def.boss) say('문어 왕이 나타났어요! 힘을 모아 물리쳐요', 'wow', 3200)
  }
  c.board!.revealShells(c.run.cells.map((_,i)=>i))
  c.board!.idle()
  c.started = true
  startActivity()
  c.t0 = performance.now()
  c.timer = window.setInterval(() => tick(c), 250)
}

async function untilResumed(c: Ctx) {
  while (c.paused && !c.ended) await sleep(120)
}
async function countdown(c: Ctx) {
  for (const k of ['3', '2', '1']) {
    await untilResumed(c)
    if (c.ended) return
    $('scr-play').insertAdjacentHTML('beforeend', `<div class="cd" id="cd"><span class="ol">${k}</span></div>`)
    sfx.count(Number(k))
    await sleep(600)
    $('cd')?.remove()
  }
  await untilResumed(c)
}

function tick(c: Ctx) {
  if (c.ended || c.paused || ctx !== c) return
  if (!c.run.timed) return
  const left = c.run.limitMs - elapsed(c)
  $('p-left').innerHTML = hudLeft(c)
  $('p-left').classList.toggle('warn', left < 15000)
  if (left < 15000 && !c.lowWarned) {
    c.lowWarned = true
    say('산소가 얼마 안 남았어요! 서둘러요', 'wow')
    sfx.timeout()
  }
  if (left <= 0 && !c.busy) {
    c.board?.cancel()
    c.run.timeUp()
    void endGame(c, '산소가 다 됐어요!')
  }
}

async function doMove(cells: number[]) {
  const c = ctx
  if (!c || c.ended || c.paused || !c.started || c.busy) return
  const t = elapsed(c)
  if (c.run.timed && t > c.run.limitMs) return
  const before: Cell[] = c.run.cells.map((x) => ({ ...x }))
  const tgtBefore = c.run.target
  const e = c.run.apply([t, ...cells])
  if (!e) {
    // engine refused (e.g. stale drag) — nothing was recorded
    c.board!.cancel()
    return
  }
  if (c.n === 1 && !S.settings.seenDemo) {
    S.settings.seenDemo = true
    saveSettings()
    c.board!.stopDemo()
    say('잘했어요! 이렇게 이어서 터뜨려요', 'wink')
  }
  c.busy = true
  c.board!.play(e, before, cells)
  feedback(c, e, cells, tgtBefore, before)
  updateHud(c)
  if (e.autoShuffle) {
    say('길이 막혀서 무료로 섞었어요!', 'wink')
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('p-masc').animate([{transform:'scale(1)'},{transform:'scale(1.2) rotate(-12deg)'},{transform:'scale(1)'}],500)
  }
  await sleep(e.autoShuffle || e.kind === 'shuffle' ? 800 : e.kind === 'bomb' ? 360 : 280)
  c.busy = false
  if (c.run.finished && !c.ended) {
    await sleep(500)
    await endGame(c, c.run.bossWin ? '문어 왕을 물리쳤어요!' : '횟수를 다 썼어요!')
  }
}

function feedback(c: Ctx, e: MoveEvent, cells: number[], tgtBefore: number | null, before: Cell[]) {
  const n = cells.length
  if (e.kind === 'shuffle') {
    $('btn-shuffle')?.remove()
    sfx.goal()
    say('버블을 새로 섞었어요!', 'wink')
    return
  }
  if (e.kind === 'fail') {
    c.shellStreak = 0
    sfx.wrong()
    haptics.fire('deny')
    say(`조개 속은 다른 색이었어요. 잘 기억해 두세요!`, 'sad')
    return
  }
  if (e.offTarget) {
    sfx.timeout()
    say(`지금은 ${COLOR_KO[tgtBefore ?? 0]}만 점수예요!`, 'wow')
  } else if (e.kind === 'bomb') {
    sfx.fever()
    haptics.fire('combo', 4)
    praise('펑!')
  } else {
    sfx.correct(n)
    haptics.fire(n >= 6 ? 'combo' : 'clear', n)
    if (n >= 4) praise(`${n >= 10 ? '전설의 연결!' : n >= 7 ? '바다의 달인!' : PRAISE[n-4]} ×${n}`)
  }
  if (e.kind === 'chain' && !e.offTarget) {
    if (n >= 6) say('긴 연결 성공! 정말 멋져요!', 'wink', 1800)
    if (cells.some(i => before[i].clam)) {
      c.shellStreak++
      say(c.shellStreak > 1 ? `조개 기억 ${c.shellStreak}연속 성공!` : '조개 색을 기억했네요!', 'wink')
    }
  }
  if (e.bombAt >= 0) say('성게 폭탄이 생겼어요! 눌러서 터뜨려 보세요', 'wow')
  if (e.feverStart) {
    sfx.fever()
    praise('버블 피버!')
    say('피버! 3번 동안 점수 2배예요', 'wink', 3000)
  }
  if (e.missionDone) {
    sfx.clear()
    praise('미션 성공!')
  }
  if (e.inkAdded.length) {
    say('문어 왕이 먹물을 뿌렸어요!', 'wow', 2000)
    const o = $('p-octo')
    if (o) {
      o.classList.remove('spit')
      void o.offsetWidth
      o.classList.add('spit')
    }
  }
  if (c.run.spec.boss && e.points > 0 && !e.bossWin) {
    const o = $('p-octo')
    if (o) {
      o.classList.remove('hit')
      void o.offsetWidth
      o.classList.add('hit')
    }
  }
  if (e.bossWin) {
    say('문어 왕을 물리쳤어요!', 'wink')
    praise('승리!')
  }

  if (e.targetChanged && c.run.target !== null && !c.run.finished) {
    sfx.goal()
    say(`깃발이 바뀌었어요! 이제 ${COLOR_KO[c.run.target]}`, 'wow')
  }
  if (!c.run.timed && c.run.movesLeft === 3 && !c.run.finished) say('3번 남았어요! 길게 이어 보세요', 'wow')
}

/* ================================================================ pause / exit */
function pause() {
  const c = ctx
  if (!c || c.ended || c.paused || exitOpen()) return
  c.paused = true
  setPlaying(false)
  c.pauseAt = performance.now()
  c.board?.cancel()
  const resume = () => {
    if (c.ended || !c.paused) return
    c.pausedMs += performance.now() - c.pauseAt
    c.paused = false
    if (!c.ended) setPlaying(true)
    c.board?.idle()
  }
  openExitDialog({
    info: `${c.n === 0 ? '오늘의 바다' : `${chapterOf(c.n).n}-${c.run.def.idx} 단계`} · ${fmt(c.run.score)}점 · ${c.run.timed ? `산소 ${Math.ceil(Math.max(0, c.run.limitMs - elapsed(c)) / 1000)}초` : `남은 횟수 ${c.run.movesLeft}번`}`,
    note: '시간이 멈춰 있어요. 천천히 고르세요.',
    warn: c.mode === 'ranked' && c.run.responses.length ? '지금 나가면 이번 판은 기록되지 않아요' : undefined,
    onResume: resume,
    restart: { run: () => { stopGame(c); openStage(c.n) } },
    map: { label: c.n === 0 ? '버블바다 처음 화면' : '바다 지도로', icon: c.n === 0 ? 'home' : 'map', run: () => { stopGame(c); S.nav(c.n === 0 ? 'home' : 'map') } },
    beforePortal: () => stopGame(c),
  })
}
/** 휴대폰 뒤로 가기 (true = 처리함) */
export function handleBack(): boolean {
  if ($('overlay').innerHTML.trim()) {
    closeOverlay()
    return true
  }
  if ($('scr-play').classList.contains('on') && ctx && !ctx.ended) {
    pause()
    return true
  }
  if ($('scr-result').classList.contains('on')) {
    S.nav('map')
    return true
  }
  return false
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ctx && ctx.started && !ctx.ended && !ctx.paused && $('scr-play').classList.contains('on')) pause()
})
function stopGame(c: Ctx) {
  closeExitDialog()
  c.ended = true
  setPlaying(false)
  clearInterval(c.timer)
  clearTimeout(c.speechT)
  c.board?.destroy()
  if (ctx === c) ctx = null
}

/* ================================================================ finish */
export async function flushBubbleQueue() {
  if (S.token) await resend('bubble', S.profile?.id)
}

async function endGame(c: Ctx, banner: string) {
  if (c.ended) return
  c.ended = true
  setPlaying(false)
  clearInterval(c.timer)
  c.board?.cancel()
  $('scr-play').insertAdjacentHTML('beforeend', `<div class="endban"><span class="ol">${banner}</span></div>`)
  sfx.goal()
  await sleep(1300)
  stopGame(c)
  const t = bubbleTargets(c.n)
  const m = c.run.metrics()
  const local = { score: c.run.score, stars: starsFor(c.run.score, t), passed: c.run.score >= t.pass, metrics: m }
  let server: any = null
  let note = ''
  if (c.mode === 'ranked' && c.sessionId) {
    $('scr-result').innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    show('result')
    const body = { moves: c.run.responses, score: c.run.score, engineVersion: BUBBLE_ENGINE_VERSION }
    try {
      server = await sendTraining('bubble', {activeMs: activeMs(), sessionId: c.sessionId, owner: S.profile?.id, ...body})
      if (server?.wallet && S.progress) S.progress.wallet = server.wallet
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) note = '기록 검증에 실패해 저장되지 않았어요.'
      else if (e instanceof ApiError && e.status < 500 && e.status !== 429) note = '기록을 저장하지 못했어요.'
      else {
        note = '인터넷 연결이 불안정해요 · 연결되면 기록이 자동 저장돼요.'

      }
    }
  } else note = '인터넷 연결이 없어 이번 판은 기록되지 않았어요.'
  renderResult(c.n, local, server, note)
  S.refresh().catch(() => {})
}

/* ================================================================ result */
function renderResult(n: number, local: { score: number; stars: number; passed: boolean; metrics: BubbleMetrics }, server: any, note: string) {
  const ok = !!server && server.status === 'verified' && !server.duplicate
  const score = ok ? server.score : local.score
  const stars = ok ? server.stars : local.stars
  const passed = ok ? server.passed : local.passed
  const m: BubbleMetrics = ok ? server.metrics : local.metrics
  const t = bubbleTargets(n)
  const daily = n === 0
  const def = stageDef(n)
  const next = !daily && n < STAGE_COUNT ? n + 1 : null
  const nextOpen = ok ? !!server.next?.unlocked : !!(next && stageOf(next)?.unlocked)
  const last = ok ? server.lastScore : null
  const cmp = last === null || last === undefined ? (ok ? '첫 기록이에요!' : '') : score > last ? `지난번보다 <b>+${fmt(score - last)}점</b> ▲` : score < last ? `지난번보다 ${fmt(last - score)}점 낮아요` : '지난번과 같은 점수예요'
  const gap = stars < 3 ? (passed ? `별 ${stars + 1}개까지 <b>${fmt((stars === 1 ? t.s2 : t.s3) - score)}점</b>` : def.boss ? `문어 왕 체력이 <b>${fmt(t.pass - score)}</b> 남았어요` : `목표까지 <b>${fmt(t.pass - score)}점</b>`) : '별 3개 완벽!'
  const title = daily ? '오늘의 바다' : passed ? (def.boss ? '문어 왕 격파!' : '단계 통과!') : '조금만 더!'
  const unlockMsg = ok && server.firstClear && next ? `<div class="unlock"><span>🔓</span><div><b>${chapterOf(next).n}-${stageDef(next).idx} 단계가 열렸어요</b><small>${stageDef(next).chapter !== def.chapter ? `새 바다: ${chapterOf(next).name}` : esc(stageDef(next).title)}</small></div></div>` : ''
  const pearls = ok ? server.pearls : null
  const rank = ok && server.todayRank ? `<div class="rankrow"><span class="av">${esc((S.profile?.nickname || '나').charAt(0))}</span><div><b>${esc(S.profile?.nickname || '나')}</b><small>오늘 ${daily ? '오늘의 바다' : `${chapterOf(n).n}-${def.idx} 단계`} 랭킹 · ${server.todayRank.of}명</small></div><em>${server.todayRank.rank}위</em></div>` : ''
  $('scr-result').innerHTML = `
    <div class="scroll res-scroll">
      <div class="rtitle ol ${passed || daily ? 'gold' : ''}">${title}</div>
      <p class="m-sub light">${daily ? '모두 같은 문제 · 오늘의 순위에 반영' : `${chapterOf(n).n}장 ${chapterOf(n).name} · ${chapterOf(n).n}-${def.idx} 단계`}</p>
      <div class="bigstars" id="res-stars">${[0, 1, 2].map((i) => `<span style="animation-delay:${0.2 + i * 0.25}s">${starIcon(i < stars, i === 1 ? 84 : 68)}</span>`).join('')}</div>
      <div class="chest-wrap">${chest(300, 150, passed || daily ? pearls ?? 0 : null)}</div>
      <div class="panel rpanel">
        <div class="rscore"><small>점수</small><b id="res-score">${fmt(score)}</b></div>
        ${ok && server.isBest && server.prevBest > 0 ? '<span class="newbest">NEW BEST</span>' : ''}
        ${cmp ? `<p class="cmp" id="res-cmp">${cmp}</p>` : ''}
        <p class="gap">${gap}</p>
        <div class="stats3"><div><small>최장 연결</small><b>${m.longest}개</b></div><div><small>판단 속도</small><b>${m.avgMs ? (m.avgMs / 1000).toFixed(1) + '초' : '-'}</b></div><div><small>얻은 진주</small><b>${pearls !== null && pearls !== undefined ? '+' + pearls : '-'}</b></div></div>
        ${m.clamOk + m.clamMiss ? `<p class="mini">조개 기억 ${m.clamOk}/${m.clamOk + m.clamMiss}개 성공 · 정확도 ${Math.round(100*m.clamOk/(m.clamOk+m.clamMiss))}%</p>` : ''}
        ${unlockMsg}${rank}
      </div>
      ${!passed && !daily ? `<div class="tipbox">${puffer(48, 'happy')}<span>${RULE_TIP[chapterOf(n).n]}</span></div>` : ''}
      ${ok && server.xp ? `<p class="note light">+${server.xp} XP${server.levelAfter > server.levelBefore ? ` · 레벨 업! Lv.${server.levelAfter}` : ''}</p>` : ''}
      ${note ? `<p class="offline">${note}</p>` : ''}
    </div>
    <div class="res-foot">
      <button class="cb blue" type="button" id="btn-again">${REPLAY_ICON}<span class="ol thin">다시 하기</span></button>
      ${passed && next && nextOpen ? `<button class="cb green" type="button" id="btn-next"><span class="ol thin">다음 단계</span>${PLAY_ICON}</button>` : `<button class="cb ${passed ? 'green' : ''}" type="button" id="btn-map"><span class="${passed ? 'ol thin' : ''}">${daily ? '홈으로' : '바다 지도'}</span></button>`}
    </div>
    ${exitRow(daily ? [] : passed && next && nextOpen ? [{ id: 'btn-res-map', label: '바다 지도' }] : [{ id: 'btn-res-home', label: '처음 화면', icon: 'home' }])}`
  show('result')
  resultPanel($('res-score')?.parentElement!,server,'bubble')
  if (passed || daily) {
    sfx.clear()
    haptics.fire('best')
    for (let i = 0; i < stars; i++) setTimeout(() => sfx.star(i), 300 + i * 260)
  } else sfx.fail()
  $('btn-again').addEventListener('click', () => openStage(n))
  $('btn-next')?.addEventListener('click', () => openStage(next!))
  $('btn-map')?.addEventListener('click', () => S.nav(daily ? 'home' : 'map'))
  $('btn-res-map')?.addEventListener('click', () => S.nav('map'))
  $('btn-res-home')?.addEventListener('click', () => S.nav('home'))
}

/* ================================================================ test hooks (?e2e=1) */
export function debugState() {
  const c = ctx
  if (!c) return null
  const b = c.board
  const run = c.run
  const box = b?.canvas.getBoundingClientRect()
  return {
    stage: c.n,
    mode: c.mode,
    started: c.started,
    busy: c.busy,
    paused: c.paused,
    ended: c.ended,
    score: run.score,
    moves: run.movesUsed,
    movesLeft: run.movesLeft,
    timed: run.timed,
    finished: run.finished,
    target: run.target,
    bomb: run.cells.findIndex((x) => x.t === 1),
    rainbow: run.cells.findIndex((x) => x.c === RAINBOW && x.t === 0),
    clams: run.cells.map((x, i) => (x.clam ? i : -1)).filter((i) => i >= 0),
    best: findChain(run, { maxLen: 8, budget: 6000, clams: true, color: run.target }),
    anyChain: findChain(run, { maxLen: 3, budget: 6000, clams: true }),
    fever: run.feverLeft,
    centers: b ? Array.from({ length: run.size }, (_, i) => { const [x, y] = b.center(i); return [Math.round(box!.left + x), Math.round(box!.top + y)] }) : [],
    cell: b ? b.S : 0,
    cells: run.cells.map((x) => (x.t === 1 ? 'U' : x.t === 2 ? 'K' : x.c === RAINBOW ? '*' : String(x.c)) + (x.ice ? 'i' : '') + (x.clam ? 'c' : '')),
    hasShuffle: !!document.getElementById('btn-shuffle'),
    bossLeft: run.bossHpLeft,
  }
}
export { CHAPTERS }
