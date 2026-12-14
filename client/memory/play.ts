/**
 * 기억의 마을 — stage flow: goal modal → (new-game intro + practice) → rounds → result.
 * The server re-scores the same taps on submit and decides whether the next
 * stage unlocks; the client only shows what the shared engine computed.
 */
import { Rng } from '../../src/engine/rng'
import { showRewards } from '../rewards'
import {
  CHAPTERS,
  DAILY,
  KIND_INFO,
  MEMORY_ENGINE_VERSION,
  MemRun,
  STAGE_COUNT,
  chapterOf,
  generateRounds,
  makeRound,
  metricsOf,
  nextAvailable,
  perfectTaps,
  prevAvailable,
  stageDef,
  starsFor,
  usesHearts,
  type Kind,
  type MemMetrics,
  type RoundSpec,
} from '../../src/memory/engine'
import { memTargets } from '../../src/memory/targets'
import { api, ApiError } from '../net'
import { kvGet, kvSet } from '../storage'
import { Abort, playRound, renderShell, updateHud, waitP, type Ctx, type Mode } from './round'
import { exitRow, openExitDialog, closeExitDialog, exitOpen } from '../shell'
import { $, S, closeOverlay, fmt, haptics, ico, item, openOverlay, pct, saveSettings, sfx, show, stageOf, starsHtml, toast } from './state'

let ctx: Ctx | null = null

/* ================================================================ texts */
const HOW: Record<Kind, { title: string; steps: [string, string, string][]; pic: string[] }> = {
  where: {
    title: '물건이 놓인 <em>자리</em>를<br>기억하세요',
    steps: [
      ['물건이 잠깐 놓여요', '선반 칸에 놓인 물건 자리를 외우세요', 'eye'],
      ['물건이 사라져요', '"안경은 어디에?" 처럼 하나씩 물어봐요', 'q'],
      ['기억나는 칸을 누르기', '맞히면 점수 · 틀리면 하트가 줄어요', 'tap'],
    ],
    pic: ['key', 'glasses'],
  },
  seq: {
    title: '불이 켜진 <em>순서</em>대로<br>누르세요',
    steps: [
      ['창문에 차례로 불이 켜져요', '켜지는 순서를 잘 보세요', 'eye'],
      ['같은 순서로 누르기', '처음 켜진 창문부터 차례로', 'tap'],
      ['라운드마다 길어져요', '한 번 틀리면 그 라운드는 끝나요', 'up'],
    ],
    pic: [],
  },
  digits: {
    title: '번호를 보고<br><em>그대로</em> 입력하세요',
    steps: [
      ['번호가 잠깐 보여요', '전화번호처럼 끊어서 보여 드려요', 'eye'],
      ['숫자판으로 입력', '잘못 누르면 지우기 버튼', 'tap'],
      ['다 누르면 바로 채점', '맞힌 자리만큼 부분 점수가 있어요', 'up'],
    ],
    pic: [],
  },
  pairs: {
    title: '같은 그림 <em>두 장</em>을<br>찾아 뒤집으세요',
    steps: [
      ['처음에 모두 보여 드려요', '몇 초 동안 카드 자리를 기억하세요', 'eye'],
      ['두 장씩 뒤집어 짝 찾기', '같은 그림이면 사라져요', 'tap'],
      ['정해진 횟수 안에 다 찾기', '횟수가 남을수록 점수가 높아요', 'up'],
    ],
    pic: ['coffee', 'cake'],
  },
  shop: {
    title: '장보기 <em>목록</em>을 외우고<br>진열대에서 고르세요',
    steps: [
      ['장보기 목록이 잠깐 보여요', '살 물건 이름과 그림을 외우세요', 'eye'],
      ['진열대에서 골라 담기', '목록에 있던 물건만 골라요 · 순서는 상관없어요', 'tap'],
      ['단계마다 목록이 길어져요', '틀리게 담으면 하트가 줄어요', 'up'],
    ],
    pic: ['milk', 'apple'],
  },
  names: {
    title: '새로 만난 분의<br><em>얼굴과 이름</em>을 기억하세요',
    steps: [
      ['얼굴과 이름이 함께 보여요', '안경·머리 모양 같은 특징을 이름과 묶어요', 'eye'],
      ['얼굴만 다시 나와요', '"이 분의 이름은?" 하고 물어봐요', 'q'],
      ['보기 4개 중에서 고르기', '맞히면 점수 · 틀리면 하트가 줄어요', 'tap'],
    ],
    pic: [],
  },
  appt: {
    title: '이번 주 <em>약속</em>을<br>기억하세요',
    steps: [
      ['달력에 약속이 보여요', '어디에 무슨 요일에 가는지 외우세요', 'eye'],
      ['장소만 다시 나와요', '"병원 약속은 언제였나요?" 하고 물어봐요', 'q'],
      ['보기 4개 중에서 고르기', '마지막 단계는 시간까지 맞혀요', 'tap'],
    ],
    pic: [],
  },
  change: {
    title: '거실에서<br><em>무엇이 바뀌었나</em> 찾으세요',
    steps: [
      ['거실 물건을 잘 봐 두세요', '어떤 물건이 어디에 있는지 기억해요', 'eye'],
      ['잠깐 커튼이 쳐졌다 열려요', '그사이 한 곳이 바뀌어요', 'q'],
      ['바뀐 자리를 누르기', '새로 생기거나, 없어지거나, 다른 물건이 됐어요', 'tap'],
    ],
    pic: ['remote', 'teapot'],
  },
  path: {
    title: '사람이 걸어간 <em>길</em>을<br>따라가세요',
    steps: [
      ['공원에서 길을 걸어가요', '출발점부터 한 칸씩 이동해요', 'eye'],
      ['같은 길을 한 칸씩 누르기', '출발점 다음 칸부터 차례로', 'tap'],
      ['라운드마다 길어져요', '한 번 틀리면 그 라운드는 끝나요', 'up'],
    ],
    pic: [],
  },
}
const PRACTICE: Record<Kind, RoundSpec> = {
  where: { kind: 'where', cols: 3, rows: 3, items: 2, showMs: 4000 },
  seq: { kind: 'seq', cols: 3, rows: 3, len: 3, intervalMs: 950 },
  digits: { kind: 'digits', len: 3, showMs: 2500 },
  pairs: { kind: 'pairs', cols: 3, rows: 2, pairs: 3, previewMs: 4000, tries: 9 },
  path: { kind: 'path', size: 4, len: 3, stepMs: 750 },
  shop: { kind: 'shop', items: 2, goods: 6, cols: 3, showMs: 5000 },
  names: { kind: 'names', people: 2, showMs: 6000 },
  appt: { kind: 'appt', items: 2, time: false, showMs: 6000 },
  change: { kind: 'change', cols: 3, rows: 2, objects: 3, showMs: 4000 },
}
const kindsOf = (n: number): Kind[] => [...new Set(stageDef(n).rounds.map((r) => r.kind))]
const stepIco = (k: string) => (k === 'eye' ? ico('i-eye') : k === 'q' ? '<b>?</b>' : k === 'tap' ? ico('i-target') : ico('i-bolt'))

function tipFor(n: number): string {
  const ks = kindsOf(n)
  if (n === 0 || ks.length > 1) return '여러 가지 게임이 섞여 나와요. 라운드마다 위쪽 안내를 먼저 읽어 보세요.'
  const k = ks[0]
  if (k === 'where') return '물건마다 <b>"왼쪽 위", "가운데"</b>처럼 자리를 말로 붙여 외우면 쉬워요.'
  if (k === 'seq') return '불이 켜질 때 <b>손가락으로 따라 가리키면</b> 순서가 잘 기억돼요.'
  if (k === 'digits') return '번호를 <b>2~3개씩 끊어서</b> 소리 내듯 외워 보세요.'
  if (k === 'pairs') return '미리보기 때 <b>같은 줄에 있는 그림끼리</b> 묶어서 외워 보세요.'
  if (k === 'shop') return '물건으로 <b>요리를 떠올려</b> 보세요. (우유+달걀+식빵 → 아침 식사)'
  if (k === 'names') return '이름 첫 글자와 <b>얼굴 특징</b>을 묶어 보세요. (\"안경 쓴 김영희\")'
  if (k === 'appt') return '<b>\"월요일엔 병원\"</b>처럼 한 문장으로 소리 내듯 외워 보세요.'
  if (k === 'change') return '<b>빈자리</b>와 <b>모서리 물건</b>을 먼저 봐 두면 바뀐 곳이 잘 보여요.'
  return '길이 꺾이는 곳을 <b>"위로, 오른쪽"</b>처럼 방향으로 외우면 쉬워요.'
}

/* ================================================================ goal modal */
export function openStage(n: number) {
  closeOverlay()
  const def = stageDef(n)
  if (n > 0 && !def.available) return toast(`${chapterOf(n).place}은 다음 업데이트에 열려요`)
  const st = stageOf(n)
  if (n > 0 && st && !st.unlocked) return openLocked(n)
  const t = memTargets(n)
  const best = n === 0 ? S.progress?.daily.best || 0 : st?.best || 0
  const ch = n ? chapterOf(n) : null
  const next = n ? nextAvailable(n) : null
  const games = [...new Set(def.rounds.map((r) => KIND_INFO[r.kind].game))]
  const row = (label: string, v: number) => `<div class="li ${best >= v ? 'got' : ''}"><i><svg><use href="#star"/></svg></i>${label}<b>${fmt(v)}점</b></div>`
  const back = openOverlay(`<div class="modal has-ribbon" id="goal-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <div class="ribbon">${n === 0 ? '오늘의 기억' : '목표 점수'}</div>
    <p class="m-sub">${n === 0 ? `${S.progress?.daily.date || ''} · 모두 같은 문제` : `${ch!.n}장 ${ch!.place} · ${def.idx}단계${def.boss ? ' · 보스' : ''}`}</p>
    <h2 class="m-title">${def.title}</h2>
    <div class="big-goal" id="goal-score">${fmt(t.pass)}</div>
    <p class="lead">${n === 0 ? '하루 몇 번이든 도전할 수 있어요 · 최고 점수로 순위가 정해져요' : next ? `이 점수를 넘어야 <b>다음 단계</b>가 열려요` : '마지막 단계예요 · 별 3개에 도전하세요'}</p>
    <div class="specs"><span>${ico('i-grid')}<b>${def.rounds.length}</b>라운드</span><span>${ico('i-target')}${games.length > 1 ? `<b>${games.length}</b>가지 게임` : games[0]}</span><span>${ico('i-clock')}시간 제한 없음</span></div>
    <div class="box glass"><h4>별 기준 ${st?.stars ? `<span class="fr">${starsHtml(st.stars, 18)}</span>` : ''}</h4>${row('★ 통과', t.pass)}${row('★★ 우수', t.s2)}${row('★★★ 완벽', t.s3)}</div>
    <div class="tip">${ico('i-bolt')}<span>${tipFor(n)}</span></div>
    <button class="b3 play" type="button" id="btn-go">${ico('i-play')}도전 시작</button>
    ${kindsOf(n).length === 1 ? '<button class="link" type="button" id="btn-how">게임 설명 보기</button>' : ''}
    <p class="lead small">${best ? `내 최고 기록 <b>${fmt(best)}점</b>` : '첫 도전이에요'}${usesHearts(def) ? ' · 하트 3개를 다 써도 끝까지 풀어요' : ''}</p>
  </div>`)
  back.querySelector('#btn-go')!.addEventListener('click', () => {
    sfx.unlock()
    sfx.tap()
    const unseen = n > 0 ? kindsOf(n).find((k) => !S.settings.seenIntro.includes(k)) : undefined
    if (unseen && kindsOf(n).length === 1) showIntro(n, unseen, true)
    else begin(n)
  })
  back.querySelector('#btn-how')?.addEventListener('click', () => showIntro(n, kindsOf(n)[0], false))
}

export function openLocked(n: number) {
  const prev = prevAvailable(n)!
  const pst = stageOf(prev)
  const need = memTargets(prev).pass
  const best = pst?.best || 0
  const back = openOverlay(`<div class="modal sheet" id="locked-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <p class="m-sub left">${chapterOf(n).n}장 ${chapterOf(n).place}</p>
    <h2 class="m-title left">${stageDef(n).idx}단계 <span class="t2">${stageDef(n).title}</span></h2>
    <div class="lockcard">
      <div class="h"><span class="lk">${ico('i-lock')}</span>${chapterOf(prev).place} ${stageDef(prev).idx}단계에서 ${fmt(need)}점 이상이면 열려요</div>
      <div class="mini-track"><i style="width:${Math.min(100, (best / need) * 100).toFixed(1)}%"></i></div>
      <div class="mini-lb"><span>내 최고 <b>${fmt(best)}</b></span><span>목표 <b>${fmt(need)}</b></span></div>
    </div>
    <button class="b3 play" type="button" id="btn-prev" ${pst?.unlocked === false ? 'disabled' : ''}>${ico('i-play')}${chapterOf(prev).place} ${stageDef(prev).idx}단계 도전</button>
  </div>`, { bottom: true })
  back.querySelector('#btn-prev')!.addEventListener('click', () => openStage(prev))
}

/* ================================================================ intro (new game) */
function showIntro(n: number, kind: Kind, thenPlay: boolean) {
  if (!S.settings.seenIntro.includes(kind)) {
    S.settings.seenIntro.push(kind)
    saveSettings()
  }
  const h = HOW[kind]
  const ch = CHAPTERS[KIND_INFO[kind].chapter - 1]
  const back = openOverlay(`<div class="modal has-ribbon intro" id="intro-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <div class="ribbon">${ico(ch.icon)}새 게임</div>
    <h2 class="m-title">${h.title}</h2>
    <p class="lead">${ch.n}장 ${ch.place} · ${KIND_INFO[kind].game}</p>
    <div class="how">${h.steps
      .map(([b, s, k], i) => `<div><span class="n">${i + 1}</span><span class="pic">${i === 0 && h.pic.length ? h.pic.map((p) => item(p)).join('') : stepIco(k)}</span><span><b>${b}</b><small>${s}</small></span></div>`)
      .join('')}</div>
    <button class="b3 play mint" type="button" id="btn-practice">${ico('i-play')}연습 1판 해 보기</button>
    <button class="link" type="button" id="btn-skip">${thenPlay ? '설명 건너뛰고 바로 시작' : '닫기'}</button>
  </div>`)
  back.querySelector('#btn-practice')!.addEventListener('click', () => {
    sfx.unlock()
    closeOverlay()
    practice(n, kind)
  })
  back.querySelector('#btn-skip')!.addEventListener('click', () => {
    closeOverlay()
    if (thenPlay) begin(n)
  })
}

/* ================================================================ run */
function newCtx(n: number, mode: Mode, rounds: ReturnType<typeof generateRounds>, sessionId: string | null): Ctx {
  return {
    n, mode, rounds, run: new MemRun(n, rounds), sessionId,
    ended: false, paused: false, accepting: false, t0: 0, phase: 'intro', results: [], roundOk: true,
    resolve: null, dbuf: [], refit: null, onPause: () => pause(),
  }
}

async function practice(n: number, kind: Kind) {
  const rounds = [makeRound(new Rng((Date.now() >>> 0) ^ 0x5eed), PRACTICE[kind])]
  ctx = newCtx(n, 'practice', rounds, null)
  await runGame(ctx)
}

let beginning = false
export async function begin(n: number) {
  if (beginning) return
  beginning = true
  try {
    closeOverlay()
    let mode: Mode = 'offline'
    let seed = (Math.random() * 2 ** 32) >>> 0
    let sessionId: string | null = null
    if (S.token && navigator.onLine) {
      try {
        const r = await api<{ sessionId: string; seed: number; engineVersion: string }>('/memory/sessions', { body: { stage: n }, timeout: 8000 })
        if (r.engineVersion === MEMORY_ENGINE_VERSION) {
          mode = 'ranked'
          seed = r.seed
          sessionId = r.sessionId
        }
      } catch (e) {
        if (e instanceof ApiError && e.code === 'stage_locked') {
          await S.refresh()
          return openLocked(n)
        }
        if (e instanceof ApiError && e.status === 429) return toast('잠시 후 다시 시도해 주세요')
      }
    }
    if (mode === 'offline') toast('인터넷 연결이 없어 이번 판은 기록되지 않아요', 2800)
    ctx = newCtx(n, mode, generateRounds(seed, n), sessionId)
  } finally {
    beginning = false
  }
  await runGame(ctx!)
}

async function runGame(c: Ctx) {
  show('play')
  renderShell(c)
  try {
    await countdown(c)
    while (!c.run.finished) await playRound(c)
  } catch (e) {
    if (e instanceof Abort) return
    throw e
  }
  if (!c.ended) await finish(c)
}

async function countdown(c: Ctx) {
  for (const k of ['3', '2', '1']) {
    $('scr-play').insertAdjacentHTML('beforeend', `<div class="cd" id="cd"><span>${k}</span></div>`)
    sfx.count(Number(k))
    await waitP(c, 650)
    $('cd')?.remove()
  }
}

function pause() {
  const c = ctx
  if (!c || c.ended || c.paused || exitOpen()) return
  c.paused = true
  $('mv-app').classList.add('paused')
  const quit = () => {
    c.ended = true
    c.paused = false
    $('mv-app').classList.remove('paused')
    if (ctx === c) ctx = null
  }
  openExitDialog({
    info: c.mode === 'practice' ? '연습 중이에요' : `${c.n === 0 ? '오늘의 기억' : `${chapterOf(c.n).place} ${stageDef(c.n).idx}단계`} · 라운드 ${c.run.ri + 1}/${c.rounds.length} · ${fmt(c.run.score)}점`,
    note: '시간이 멈춰 있어요. 천천히 고르세요.',
    warn: c.mode === 'ranked' ? '지금 나가면 이번 판은 기록되지 않아요' : undefined,
    onResume: () => {
      if (c.ended) return
      c.paused = false
      $('mv-app').classList.remove('paused')
    },
    restart: c.mode === 'practice' ? undefined : { run: () => { quit(); begin(c.n) } },
    map: { label: c.n === 0 ? '기억의 마을 처음 화면' : '마을 지도로', icon: c.n === 0 ? 'home' : 'map', run: () => { quit(); S.nav(c.n === 0 ? 'home' : 'map') } },
    beforePortal: quit,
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
  if (document.hidden && ctx && !ctx.ended && !ctx.paused && $('scr-play').classList.contains('on')) pause()
})

/* ================================================================ finish */
interface QueueItem {
  sessionId: string
  responses: [number[], number][]
  score: number
  engineVersion: string
  tries: number
}
const QKEY = 'memoryQueue'
export async function flushMemoryQueue() {
  if (!S.token || !navigator.onLine) return
  const q = (await kvGet<QueueItem[]>(QKEY)) || []
  if (!q.length) return
  const keep: QueueItem[] = []
  for (const it of q) {
    try {
      await api(`/memory/sessions/${it.sessionId}/submit`, { body: { responses: it.responses, score: it.score, engineVersion: it.engineVersion }, timeout: 15000 })
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) continue
      if (++it.tries < 30) keep.push(it)
    }
  }
  await kvSet(QKEY, keep)
}

async function finish(c: Ctx) {
  c.ended = true
  ctx = null
  if (c.mode === 'practice') {
    toast('연습 끝! 이제 본 게임이에요')
    setTimeout(() => begin(c.n), 900)
    return
  }
  const m = metricsOf(c.run)
  const t = memTargets(c.n)
  const local = { score: c.run.score, stars: starsFor(c.run.score, t), passed: c.run.score >= t.pass, metrics: m }
  let server: any = null
  let note = ''
  if (c.mode === 'ranked' && c.sessionId) {
    $('scr-result').innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    show('result')
    const body = { responses: c.run.responses, score: c.run.score, engineVersion: MEMORY_ENGINE_VERSION }
    try {
      server = await api(`/memory/sessions/${c.sessionId}/submit`, { body, timeout: 12000 })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) note = '기록 검증에 실패해 저장되지 않았어요.'
      else if (e instanceof ApiError && e.status < 500 && e.status !== 429) note = '기록을 저장하지 못했어요.'
      else {
        note = '인터넷 연결이 불안정해요 · 연결되면 기록이 자동 저장돼요.'
        const q = (await kvGet<QueueItem[]>(QKEY)) || []
        q.push({ sessionId: c.sessionId, responses: c.run.responses, score: c.run.score, engineVersion: MEMORY_ENGINE_VERSION, tries: 0 })
        await kvSet(QKEY, q)
      }
    }
  } else note = '인터넷 연결이 없어 이번 판은 기록되지 않았어요.'
  S.lastStage = c.n
  renderResult(c.n, local, server, note)
  S.refresh().catch(() => {})
}

/* ================================================================ result */
function memo(m: MemMetrics): string {
  const parts: string[] = []
  if (m.spanSeq) parts.push(`불빛 순서 <b>${m.spanSeq}칸</b>`)
  if (m.spanDigits) parts.push(`번호 <b>${m.spanDigits}자리</b>`)
  if (m.spanPath) parts.push(`길 <b>${m.spanPath}칸</b>`)
  if (m.pairsTries) parts.push(`짝 맞히기 <b>${m.pairsMatched}/${m.pairsTries}번</b> 성공`)
  const w = m.kinds.where
  if (w) parts.push(`물건 자리 <b>${w.correct}/${w.units}개</b>`)
  const lab: [keyof typeof m.kinds, string, string][] = [['shop', '장보기', '개'], ['names', '이름', '명'], ['appt', '약속', '개'], ['change', '바뀐 곳', '번']]
  for (const [k, l, u] of lab) { const x = m.kinds[k]; if (x) parts.push(`${l} <b>${x.correct}/${x.units}${u}</b>`) }
  return parts.length ? parts.join(' · ') : '이번 판 기록이 없어요'
}

function renderResult(n: number, local: { score: number; stars: number; passed: boolean; metrics: MemMetrics }, server: any, note: string) {
  const ok = !!server && server.status === 'verified' && !server.duplicate
  const score = ok ? server.score : local.score
  const stars = ok ? server.stars : local.stars
  const passed = ok ? server.passed : local.passed
  const m: MemMetrics = ok ? server.metrics : local.metrics
  const t = memTargets(n)
  const daily = n === 0
  const next = daily ? null : nextAvailable(n)
  const nextOpen = ok ? !!server.next?.unlocked : !!(next && stageOf(next)?.unlocked)
  const last = ok ? server.lastScore : null
  const cmp = last === null || last === undefined ? (ok ? '첫 기록이에요!' : '') : score > last ? `지난번보다 <b>+${fmt(score - last)}점</b> ▲` : score < last ? `지난번보다 ${fmt(last - score)}점 낮아요` : '지난번과 같은 점수예요'
  const gap = stars < 3 ? (passed ? `별 ${stars + 1}개까지 <b>${fmt((stars === 1 ? t.s2 : t.s3) - score)}점</b>` : `목표까지 <b>${fmt(t.pass - score)}점</b>`) : '별 3개 완벽!'
  const unlockMsg = !daily && passed && next ? (ok && server.firstClear ? ` · 다음 장소 <b>${stageDef(next).chapter !== stageDef(n).chapter ? chapterOf(next).place : `${stageDef(next).idx}단계`}</b>가 열렸어요` : '') : ''
  const ribbon = daily ? `<div class="rib day">오늘의 기억</div>` : passed ? '<div class="rib clear">CLEAR!</div>' : '<div class="rib fail">목표까지 조금 더!</div>'
  const hearts = usesHearts(stageDef(n))
  $('scr-result').innerHTML = `
    ${passed ? '<div class="rays"></div>' : ''}
    <div class="scroll">
      ${ribbon}
      <p class="m-sub">${daily ? '모두 같은 문제 · 오늘의 순위에 반영' : `${chapterOf(n).n}장 ${chapterOf(n).place} · ${stageDef(n).idx}단계`}</p>
      <div class="bigstars" id="res-stars">${[0, 1, 2].map((i) => `<svg style="animation-delay:${0.25 + i * 0.28}s"><use href="#${i < stars ? 'star' : 'star0'}"/></svg>`).join('')}</div>
      <div class="rs"><div class="n" id="res-score">${fmt(score)}<span>점</span></div>
        ${ok && server.isBest && server.prevBest > 0 ? '<span class="badge">NEW BEST</span>' : ''}
        ${cmp ? `<div class="cmp ${last !== null && last !== undefined && score < last ? 'down' : ''}" id="res-cmp">${cmp}</div>` : ''}
        <div class="gap">${gap}${unlockMsg}</div></div>
      <div class="stat glass"><div>정확도<b>${pct(m.accuracy)}</b></div><div>최대 연속<b>${m.maxCombo}</b></div><div>${hearts ? '남은 하트' : '획득 XP'}<b>${hearts ? m.heartsLeft + '개' : ok ? '+' + server.xp : '-'}</b></div></div>
      <div class="mem glass"><div class="mi">${ico('i-brain')}</div><div class="tx"><h4>오늘의 기억 메모</h4><p>${memo(m)}</p></div></div>
      ${!passed && !daily ? `<div class="tip">${ico('i-bolt')}<span>${tipFor(n)}</span></div>` : ''}
      ${!daily && !passed && next ? `<div class="lockcard ${nextOpen ? 'open' : ''}"><div class="h"><span class="lk">${ico(nextOpen ? 'i-check' : 'i-lock')}</span>${nextOpen ? '다음 단계는 이미 열려 있어요' : '다음 단계는 아직 잠겨 있어요'}</div></div>` : ''}
      ${m.heartBonus ? `<p class="note">남은 하트 ${m.heartsLeft}개 보너스 +${m.heartBonus}점 포함</p>` : ''}
      ${ok && server.xp ? `<p class="note">+${server.xp} XP 획득${server.levelAfter > server.levelBefore ? ` · 레벨 업! Lv.${server.levelAfter}` : ''}</p>` : ''}
      ${note ? `<p class="offline">${note}</p>` : ''}
    </div>
    <div class="res-foot"><button class="b3 rb sky" type="button" id="btn-again" aria-label="다시 하기">${ico('i-replay')}</button>
      ${passed && next && nextOpen ? `<button class="b3 play mint" type="button" id="btn-next">다음 단계 ${ico('i-play')}</button>` : `<button class="b3 play ${passed ? 'mint' : ''}" type="button" id="btn-map">${daily ? '홈으로' : '마을 지도'}</button>`}</div>
    ${exitRow(daily ? [] : passed && next && nextOpen ? [{ id: 'btn-res-map', label: '마을 지도' }] : [{ id: 'btn-res-home', label: '처음 화면', icon: 'home' }])}`
  closeExitDialog()
  show('result')
  if (server && server.status === 'verified' && !server.duplicate && server.rewards?.length) setTimeout(() => void showRewards(server.rewards), 1000)
  if (passed) {
    sfx.clear()
    haptics.fire('best')
    for (let i = 0; i < stars; i++) setTimeout(() => sfx.star(i), 300 + i * 280)
  } else sfx.fail()
  $('btn-again').addEventListener('click', () => begin(n))
  $('btn-next')?.addEventListener('click', () => openStage(next!))
  $('btn-map')?.addEventListener('click', () => S.nav(daily ? 'home' : 'map'))
  $('btn-res-map')?.addEventListener('click', () => S.nav('map'))
  $('btn-res-home')?.addEventListener('click', () => S.nav('home'))
}

/* ================================================================ test hooks (?e2e=1) */
export function debugState() {
  const c = ctx
  if (!c) return null
  const r = c.run.round
  return { stage: c.n, mode: c.mode, ri: c.run.ri, rounds: c.rounds.length, phase: c.phase, accepting: c.accepting, kind: r?.kind, perfect: r ? perfectTaps(r) : [], score: c.run.score, pos: c.run.pos, round: r }
}
export { DAILY, STAGE_COUNT }
