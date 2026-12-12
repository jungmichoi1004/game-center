/**
 * STROOP — stage flow: goal modal → (tutorial + practice) → countdown → play → result.
 * Scoring always goes through the shared engine (StroopRun); the server
 * re-scores the same responses on submit and decides whether the next stage
 * unlocks.
 */
import {
  COLORS,
  FEVER_COMBO,
  STAGE_COUNT,
  STROOP_ENGINE_VERSION,
  StroopRun,
  chapterOf,
  generateTrials,
  isRuleIntro,
  metricsOf,
  stageDef,
  starsFor,
  targetsFor,
  type RunMetrics,
  type StageDef,
  type Trial,
  type TrialEvent,
} from '../../src/stroop/engine'
import { api, ApiError } from '../net'
import { kvGet, kvSet } from '../storage'
import { exitButton, exitRow, openExitDialog, closeExitDialog, exitOpen } from '../shell'
import { $, S, closeOverlay, color, colorStyle, fmt, haptics, ico, openOverlay, pct, saveSettings, sec, sfx, show, stageOf, starsHtml, toast } from './state'

/* ================================================================ helpers */
function ruleTip(d: StageDef): string {
  const tips: string[] = []
  if (d.memoryP) tips.push('<b>"방금 전 색은?"</b>이 나오면 바로 앞 글자의 색을 고르세요.')
  else if (d.nogoP) tips.push('빨간 <b>멈춤</b> 카드는 누르지 말고 기다리세요.')
  else if (d.switchP) tips.push('위쪽 띠가 <b>색</b>이면 글자 색, <b>뜻</b>이면 글자 내용을 고르세요.')
  else if (d.trap) tips.push('버튼 글자의 색은 함정! <b>버튼에 쓰인 이름</b>을 보고 누르세요.')
  else tips.push('글자 내용 말고 <b>글자의 색</b>을 고르세요.')
  // extra sentences are hidden on short screens (CSS .tx) so the start button never covers the key rule
  if (d.shuffle) tips.push('<span class="tx">버튼 위치가 매번 바뀌어요.</span>')
  tips.push('<span class="tx">빠르게 · 연속으로 맞힐수록 점수가 커져요.</span>')
  return tips.join(' ')
}

const star1 = '<svg><use href="#star"/></svg>'

/* ================================================================ goal modal */
export function openStage(n: number) {
  const st = stageOf(n)
  if (st && !st.unlocked) return openLocked(n)
  const d = stageDef(n)
  const ch = chapterOf(n)
  const t = targetsFor(n)
  const best = st?.best || 0
  const row = (label: string, v: number) => `<div class="li ${best >= v ? 'got' : ''}"><i>${star1}</i>${label}<b>${fmt(v)}점</b></div>`
  const back = openOverlay(`<div class="modal has-ribbon" id="goal-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <div class="ribbon">목표 점수</div>
    <p class="m-sub">${ch.n}장 ${ch.name} · ${n}단계${d.boss ? ' · 보스' : ''}</p>
    <h2 class="m-title">${d.title}</h2>
    <div class="big-goal" id="goal-score">${fmt(t.pass)}</div>
    <p class="lead">${n < STAGE_COUNT ? `이 점수를 넘어야 <b>${n + 1}단계</b>가 열려요` : '마지막 단계예요 · 별 3개에 도전하세요'}</p>
    <div class="specs"><span>${ico('i-clock')}<b>${(d.limitMs / 1000).toFixed(1)}초</b></span><span>${ico('i-list')}<b>${d.trials}</b>문제</span><span>${ico('i-palette')}<b>${d.colors}</b>색</span></div>
    <div class="box glass"><h4>별 기준 ${st?.stars ? `<span style="float:right">${starsHtml(st.stars, 18)}</span>` : ''}</h4>
      ${row('★ 통과', t.pass)}${row('★★ 우수', t.s2)}${row('★★★ 완벽', t.s3)}
    </div>
    <div class="tip">${ico('i-bolt')}<span>${ruleTip(d)}</span></div>
    <button class="b3 play" type="button" id="btn-go">${ico('i-play')}도전 시작</button>
    <button class="link" type="button" id="btn-rules">규칙 보기</button>
    <p class="lead" style="font-size:14px">${best ? `내 최고 기록 <b>${fmt(best)}점</b>` : '첫 도전이에요'} · 하트 3개를 다 써도 끝까지 풀어요</p>
  </div>`)
  back.querySelector('#btn-go')!.addEventListener('click', () => {
    sfx.unlock()
    sfx.tap()
    const intro = isRuleIntro(n) && !S.settings.seenRules.includes(d.chapter)
    if (intro) showTutorial(n, true)
    else begin(n)
  })
  back.querySelector('#btn-rules')!.addEventListener('click', () => showTutorial(n, false))
}

export function openLocked(n: number) {
  const prev = stageOf(n - 1)
  const need = targetsFor(n - 1).pass
  const best = prev?.best || 0
  const d = stageDef(n)
  const back = openOverlay(`<div class="modal sheet" id="locked-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <p class="m-sub" style="text-align:left;color:var(--t3)">${chapterOf(n).n}장 ${chapterOf(n).name}</p>
    <h2 class="m-title" style="text-align:left">${n}단계 <span style="font-size:15px;font-weight:700;color:var(--t2)">${d.title}</span></h2>
    <div class="lockcard">
      <div class="h"><span class="lk">${ico('i-lock')}</span>${n - 1}단계에서 ${fmt(need)}점 이상이면 열려요</div>
      <div class="mini-track"><i style="width:${Math.min(100, (best / need) * 100).toFixed(1)}%"></i></div>
      <div class="mini-lb"><span>내 최고 <b>${fmt(best)}</b></span><span>목표 <b>${fmt(need)}</b></span></div>
    </div>
    <button class="b3 play" type="button" id="btn-prev" ${prev?.unlocked === false ? 'disabled' : ''}>${ico('i-play')}${n - 1}단계 도전</button>
  </div>`, { bottom: true })
  back.querySelector('#btn-prev')!.addEventListener('click', () => {
    closeOverlay()
    openStage(n - 1)
  })
}

/* ================================================================ tutorial */
function exRow(sig: string, mini: string, ans: string) {
  return `<div class="ex">${sig}${mini}<span class="ar">→</span>${ans}</div>`
}
const sigC = '<div class="sig c"><small>기준</small>색</div>'
const sigM = '<div class="sig m"><small>기준</small>뜻</div>'
const word = (w: number, ink: number) => `<div class="mini" style="color:${COLORS[ink].ink}">${COLORS[w].ko}</div>`
const btn = (c: number) => `<div class="mt" style="--c:${COLORS[c].c};--cd:${COLORS[c].cd}">${COLORS[c].ko}</div>`

function tutorialHtml(n: number): { title: string; lead: string; body: string; ribbon: string } {
  const rule = chapterOf(n).rule
  switch (rule) {
    case 'trap':
      return {
        ribbon: 'NEW RULE',
        title: '버튼 글자의 <em>색은 함정</em>이에요',
        lead: '6가지 색으로 늘어나고, 버튼 이름이 다른 색으로 쓰여 있어요. <b>버튼에 쓰인 이름</b>을 보고 누르세요.',
        body: exRow(sigC, word(3, 0), `<div class="mt neutral" style="color:${COLORS[1].ink}">빨강</div>`) + '<p class="lead" style="font-size:13.5px">글자 색이 빨강 → 파란 글씨로 쓰인 <b>"빨강" 버튼</b>을 눌러요</p>',
      }
    case 'switch':
      return {
        ribbon: 'NEW RULE',
        title: '위쪽 표시를 보고<br><em>고르는 기준</em>을 바꾸세요',
        lead: '문제마다 기준이 바뀔 수 있어요.',
        body: exRow(sigC, word(0, 3), btn(3)) + exRow(sigM, word(0, 3), btn(0)),
      }
    case 'nogo':
      return {
        ribbon: 'NEW RULE',
        title: '<em>멈춤</em> 카드는 누르지 마세요',
        lead: '카드가 빨간 테두리와 <b>멈춤</b> 표시로 나오면 아무것도 누르지 말고 기다리세요. 기다리면 정답!',
        body: exRow('<div class="sig s"><small>카드</small>멈춤</div>', word(1, 2), '<div class="mt none">누르지 않기</div>'),
      }
    case 'memory':
      return {
        ribbon: 'NEW RULE',
        title: '<em>방금 전 색</em>을 기억하세요',
        lead: '가끔 <b>"방금 전 색은?"</b> 질문이 나와요. 바로 앞 카드의 <b>글자 색</b>을 고르세요.',
        body: exRow('<div class="sig c"><small>앞 카드</small>색</div>', word(1, 3), '<div class="mt neutral">기억!</div>') + exRow('<div class="sig q"><small>질문</small>?</div>', '<div class="mini" style="font-size:18px;color:#E9E3FF">방금 전 색은?</div>', btn(3)),
      }
    default:
      return {
        ribbon: '게임 방법',
        title: '글자 말고 <em>색</em>을 고르세요',
        lead: '가운데 글자의 <b>색깔</b>과 같은 버튼을 누르세요. 빠르고 정확할수록 점수가 커져요.',
        body: exRow(sigC, word(0, 1), btn(1)) + exRow(sigC, word(3, 2), btn(2)),
      }
  }
}

function showTutorial(n: number, thenPlay: boolean) {
  const t = tutorialHtml(n)
  const back = openOverlay(`<div class="modal has-ribbon" id="tutorial-modal">
    <button class="x" type="button" data-close aria-label="닫기">${ico('i-x')}</button>
    <div class="ribbon">${t.ribbon}</div>
    <h2 class="m-title">${t.title}</h2>
    <p class="lead">${t.lead}</p>
    ${t.body}
    <button class="b3 play" type="button" id="btn-practice" style="font-size:21px">연습 3문제 해보기</button>
    <button class="link" type="button" id="btn-skip">${thenPlay ? '건너뛰고 바로 시작' : '닫기'}</button>
  </div>`)
  const seen = () => {
    const ch = stageDef(n).chapter
    if (!S.settings.seenRules.includes(ch)) S.settings.seenRules.push(ch)
    saveSettings()
  }
  back.querySelector('#btn-practice')!.addEventListener('click', () => {
    seen()
    sfx.unlock()
    closeOverlay()
    startPractice(n)
  })
  back.querySelector('#btn-skip')!.addEventListener('click', () => {
    seen()
    closeOverlay()
    if (thenPlay) begin(n)
  })
}

/** three consecutive trials that include the chapter's special card type */
function practiceTrials(n: number): Trial[] {
  const rule = chapterOf(n).rule
  for (let k = 0; k < 80; k++) {
    const all = generateTrials((Math.random() * 2 ** 32) >>> 0, n)
    for (let i = 0; i + 3 <= all.length; i++) {
      const w = all.slice(i, i + 3)
      const ok =
        rule === 'switch' ? w.some((x) => x.rule === 'meaning') && w[0].kind === 'stroop' :
        rule === 'nogo' ? w.some((x) => x.nogo) && !w[0].nogo :
        rule === 'memory' ? w.findIndex((x) => x.kind === 'memory') >= 1 :
        w.every((x) => x.kind === 'stroop' && !x.nogo)
      if (ok) return w.map((x) => ({ ...x, limitMs: Math.round(x.limitMs * 1.6) }))
    }
  }
  return generateTrials(1, n).slice(0, 3)
}

/* ================================================================ play */
type Mode = 'ranked' | 'offline' | 'practice'

interface Ctx {
  n: number
  d: StageDef
  mode: Mode
  sessionId: string | null
  run: StroopRun
  accepting: boolean
  paused: boolean
  t0: number
  timers: number[]
  passedShown: boolean
  ended: boolean
}
let ctx: Ctx | null = null

const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(fn, ms)
  ctx?.timers.push(id)
  return id
}
function clearTimers() {
  if (!ctx) return
  ctx.timers.forEach((t) => clearTimeout(t))
  ctx.timers = []
}

let beginning = false
async function begin(n: number) {
  if (beginning) return // double tap → one session
  beginning = true
  try {
    await beginInner(n)
  } finally {
    beginning = false
  }
}

async function beginInner(n: number) {
  closeOverlay()
  const st = stageOf(n)
  if (st && !st.unlocked) return openLocked(n)
  let sessionId: string | null = null
  let seed = (Math.random() * 2 ** 32) >>> 0
  let mode: Mode = 'offline'
  if (S.token && navigator.onLine) {
    try {
      const r = await api<{ sessionId: string; seed: number }>('/stroop/sessions', { body: { stage: n } })
      sessionId = r.sessionId
      seed = r.seed
      mode = 'ranked'
    } catch (e) {
      if (e instanceof ApiError && e.code === 'stage_locked') {
        await S.refresh()
        return openLocked(n)
      }
      if (e instanceof ApiError && e.status === 429) return toast('잠시 후 다시 시도해 주세요')
    }
  }
  if (mode === 'offline') {
    if (n > 1 && !st) return toast('인터넷에 연결되면 플레이할 수 있어요')
    toast('오프라인 연습으로 진행해요 · 기록은 저장되지 않아요')
  }
  startRun(n, generateTrials(seed, n), mode, sessionId)
}

function startPractice(n: number) {
  startRun(n, practiceTrials(n), 'practice', null)
}

function startRun(n: number, trials: Trial[], mode: Mode, sessionId: string | null) {
  const d = stageDef(n)
  clearTimers()
  ctx = { n, d, mode, sessionId, run: new StroopRun(n, trials), accepting: false, paused: false, t0: 0, timers: [], passedShown: false, ended: false }
  renderPlay()
  show('play')
  countdown(mode === 'practice' ? 1 : 3, present)
}

function renderPlay() {
  const c = ctx!
  const t = targetsFor(c.n)
  const max = Math.round(t.s3 * 1.12)
  const mk = (v: number, label: string, cls: string) => `<span class="mk ${cls}" style="left:${((v / max) * 100).toFixed(1)}%">${label}</span>`
  const prac = c.mode === 'practice'
  $('scr-play').innerHTML = `
    <div class="ph">
      ${exitButton('p-pause')}
      <div class="seg"><small><span>${prac ? '연습' : `STAGE ${c.n}`}</span><b id="p-count">1 / ${c.run.trials.length}</b></small><div class="segs" id="p-segs">${'<i></i>'.repeat(c.run.trials.length)}</div></div>
      <div class="hearts" id="p-hearts" aria-label="하트">${prac ? '' : '<svg><use href="#heart"/></svg>'.repeat(3)}</div>
    </div>
    ${prac ? `<div class="goalbar glass"><div class="t"><span class="prac">연습 문제 · 점수에 들어가지 않아요</span><b></b></div></div>` : `
    <div class="goalbar glass"><div class="t"><span>SCORE</span><b id="p-score">0</b></div>
      <div class="gtrack" id="p-track"><div class="f" id="p-fill"></div>${mk(t.pass, fmt(t.pass), 'pass')}${mk(t.s2, '★★', '')}${mk(t.s3, '★★★', 'last')}</div></div>
    <div class="combo"><span class="flame off" id="p-flame">${ico('i-flame')}<span id="p-combo">0 콤보</span></span><div class="meter"><i id="p-meter"></i></div><span class="mult" id="p-mult">×1.0</span></div>`}
    <div class="stage" id="p-stage">
      <div class="stage-in"><div class="rbar" id="p-rule"></div><div class="word" id="p-word"></div><div class="tmr"><div class="t"><i id="p-time"></i></div><span id="p-sec"></span></div></div>
    </div>
    <div class="grid ${c.d.colors === 4 ? 'c4' : ''} locked" id="p-grid"></div>`
  $('p-pause').addEventListener('click', pause)
  $('p-grid').addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')
    if (!b || !ctx?.accepting) return
    e.preventDefault()
    answer(Number(b.dataset.c), b)
  })
}

function countdown(from: number, done: () => void) {
  const el = document.createElement('div')
  el.className = 'cd'
  el.id = 'countdown'
  $('st-app').appendChild(el)
  let k = from
  const tick = () => {
    if (!ctx || ctx.ended) return el.remove()
    if (k === 0) {
      el.remove()
      return done()
    }
    el.innerHTML = `<span>${k}</span>`
    sfx.count(k)
    k--
    later(tick, 750)
  }
  tick()
}

function ruleBar(t: Trial, d: StageDef): string {
  if (t.kind === 'memory') return `방금 전 <span class="k q">색</span>은?`
  if (t.nogo) return `<span class="k s">멈춤</span> 누르지 마세요`
  const k = t.rule === 'meaning' ? '<span class="k m">뜻</span>' : '<span class="k c">색</span>'
  return d.switchP || t.rule === 'meaning' ? `글자 ${k} 을 고르세요` : `글자 ${k} 을 고르세요`
}

function present() {
  const c = ctx
  if (!c || c.paused || c.ended) return
  const t = c.run.current
  if (!t) return finish()
  const i = c.run.i
  $('p-count').textContent = `${i + 1} / ${c.run.trials.length}`
  const segs = $('p-segs').children
  for (let k = 0; k < segs.length; k++) segs[k].classList.toggle('now', k === i)
  const rule = $('p-rule')
  rule.innerHTML = ruleBar(t, c.d)
  rule.classList.remove('flip')
  if (t.switched) void rule.offsetWidth, rule.classList.add('flip')
  const stage = $('p-stage')
  stage.classList.toggle('nogo', t.nogo)
  const w = $('p-word')
  w.className = 'word'
  if (t.kind === 'memory') {
    w.classList.add('q')
    w.innerHTML = `<span><b>?</b>바로 앞 글자의 색</span>`
    w.style.color = ''
  } else {
    w.textContent = COLORS[t.word].ko
    w.style.color = COLORS[t.ink].ink
  }
  void w.offsetWidth
  w.classList.add('in')
  // buttons
  const trap = !!t.btnInk
  $('p-grid').innerHTML = t.buttons
    .map((ci, k) => {
      const col = color(ci)
      if (trap) return `<button type="button" class="b3 tile trap" data-c="${ci}" style="color:${COLORS[t.btnInk![k]].ink}">${col.ko}</button>`
      return `<button type="button" class="b3 tile" data-c="${ci}" style="${colorStyle(col)}"><span class="sh"><svg><use href="#sh-${col.shape}"/></svg></span>${col.ko}</button>`
    })
    .join('')
  $('p-grid').classList.remove('locked')
  // timer
  const bar = $('p-time')
  bar.classList.remove('low')
  bar.style.transition = 'none'
  bar.style.transform = 'scaleX(1)'
  requestAnimationFrame(() => {
    if (!ctx || ctx !== c || c.paused) return
    c.t0 = performance.now()
    c.accepting = true
    bar.style.transition = `transform ${t.limitMs}ms linear`
    bar.style.transform = 'scaleX(0)'
    const secEl = $('p-sec')
    const upd = () => {
      if (!c.accepting) return
      const left = Math.max(0, t.limitMs - (performance.now() - c.t0))
      secEl.textContent = (left / 1000).toFixed(1) + '초'
      if (left < t.limitMs * 0.3) bar.classList.add('low')
      later(upd, 100)
    }
    upd()
    later(() => answer(-1, null), t.limitMs)
  })
}

function answer(a: number, el: HTMLElement | null) {
  const c = ctx
  if (!c || !c.accepting) return
  c.accepting = false
  clearTimers()
  const t = c.run.current!
  const rt = a === -1 ? t.limitMs : performance.now() - c.t0
  const scoreBefore = c.run.score
  const ev = c.run.apply(a, rt)
  $('p-grid').classList.add('locked')
  const bar = $('p-time')
  bar.style.transition = 'none'
  bar.style.transform = `scaleX(${Math.max(0, 1 - rt / t.limitMs)})`
  feedback(t, ev, el, scoreBefore)
  later(() => (c.run.finished ? finish() : present()), ev.correct ? 430 : 1000)
}

function pop(html: string, bad = false) {
  const st = $('p-stage')
  st.querySelector('.pop')?.remove()
  const p = document.createElement('div')
  p.className = 'pop' + (bad ? ' bad' : '')
  p.innerHTML = html
  st.appendChild(p)
}

function feedback(t: Trial, ev: TrialEvent, el: HTMLElement | null, scoreBefore: number) {
  const c = ctx!
  const prac = c.mode === 'practice'
  const seg = $('p-segs').children[ev.index]
  seg.classList.remove('now')
  seg.classList.add(ev.correct ? 'ok' : 'no')
  const stage = $('p-stage')
  stage.classList.remove('flash-ok', 'flash-no')
  void stage.offsetWidth
  stage.classList.add(ev.correct ? 'flash-ok' : 'flash-no')
  if (el) {
    el.classList.add(ev.correct ? 'hit' : 'miss')
    el.insertAdjacentHTML('beforeend', `<span class="ok">${ico(ev.correct ? 'i-check' : 'i-x')}</span>`)
  }
  if (!ev.correct && t.answer >= 0) $('p-grid').querySelector(`[data-c="${t.answer}"]`)?.classList.add('ans')

  if (ev.correct) {
    t.nogo ? sfx.held() : sfx.correct(ev.combo)
    haptics.fire('place')
  } else {
    ev.outcome === 'timeout' ? sfx.timeout() : sfx.wrong()
    haptics.fire('deny')
  }

  if (prac) {
    pop(ev.correct ? `<b>정답!</b><small>${t.nogo ? '잘 참았어요' : 'GOOD'}</small>` : `<b>${ev.outcome === 'timeout' ? '시간 초과' : '앗!'}</b><small>${t.answer >= 0 ? `정답: ${COLORS[t.answer].ko}` : '누르지 않기'}</small>`, !ev.correct)
    return
  }
  // score + goal
  const tg = targetsFor(c.n)
  $('p-score').textContent = fmt(c.run.score)
  const max = tg.s3 * 1.12
  $('p-fill').style.width = Math.min(100, (c.run.score / max) * 100).toFixed(1) + '%'
  if (ev.correct) {
    const label = t.nogo ? 'HOLD' : ev.fever ? 'FEVER ×2' : ev.speedBonus >= 100 ? 'FAST' : ev.combo >= 5 ? `COMBO ${ev.combo}` : 'GOOD'
    pop(`<b>+${ev.points}</b><small>${label}</small>`)
  } else if (ev.penalty) pop(`<b>−${ev.penalty}</b><small>MISS</small>`, true)
  else pop(`<b>${ev.outcome === 'timeout' ? '시간 초과' : ev.outcome === 'pressed' ? '멈춤!' : 'MISS'}</b><small>콤보 끊김</small>`, true)
  if (!c.passedShown && scoreBefore < tg.pass && c.run.score >= tg.pass) {
    c.passedShown = true
    $('p-track').classList.add('passed')
    sfx.goal()
    toast(`목표 ${fmt(tg.pass)}점 달성! 다음 단계가 열려요`)
  }
  // hearts
  const hs = $('p-hearts').children
  for (let k = 0; k < hs.length; k++) {
    const use = hs[k].querySelector('use')!
    use.setAttribute('href', k < c.run.hearts ? '#heart' : '#heart0')
  }
  if (ev.heartLost) {
    hs[c.run.hearts]?.classList.add('lost')
    if (c.run.hearts === 0) toast('하트를 모두 썼어요 · 끝까지 풀 수 있지만 실수하면 −100점')
  }
  // combo
  const fever = c.run.combo >= FEVER_COMBO
  $('p-combo').textContent = `${c.run.combo} 콤보`
  $('p-flame').classList.toggle('off', c.run.combo < 2)
  $('p-meter').style.width = Math.min(100, (c.run.combo / FEVER_COMBO) * 100) + '%'
  $('p-mult').textContent = fever ? '피버 ×2' : c.run.combo >= FEVER_COMBO - 3 ? `피버까지 ${FEVER_COMBO - c.run.combo}` : `×${(1 + 0.05 * Math.max(0, c.run.combo - 1)).toFixed(2).replace(/0$/, '')}`
  stage.classList.toggle('fever', fever)
  if (ev.correct && ev.combo === FEVER_COMBO) {
    sfx.fever()
    haptics.fire('combo', 6)
    const b = document.createElement('div')
    b.className = 'feverbanner'
    b.textContent = 'FEVER!'
    $('st-app').appendChild(b)
    setTimeout(() => b.remove(), 1200)
  }
}

/* ---------------------------------------------------------------- pause / exit */
function pause() {
  const c = ctx
  if (!c || c.paused || c.ended || exitOpen()) return
  c.paused = true
  c.accepting = false
  clearTimers()
  document.getElementById('countdown')?.remove()
  const quit = () => {
    c.ended = true
    clearTimers()
    if (ctx === c) ctx = null
  }
  openExitDialog({
    info: c.mode === 'practice' ? '연습 중이에요' : `${c.n}단계 · ${c.run.i} / ${c.run.trials.length}문제 · ${fmt(c.run.score)}점`,
    note: '계속하면 지금 문제를 처음부터 다시 보여 드려요.',
    warn: c.mode === 'ranked' && c.run.i > 0 ? '지금 나가면 이번 판은 기록되지 않아요' : undefined,
    onResume: () => {
      if (c.ended) return
      c.paused = false
      countdown(1, () => (c.run.finished ? finish() : present()))
    },
    restart: { run: () => { quit(); if (c.mode === 'practice') startPractice(c.n); else begin(c.n) } },
    map: { label: '단계 지도로', run: () => { quit(); S.nav('world') } },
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
    S.nav('world')
    return true
  }
  return false
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && ctx && !ctx.ended && !ctx.paused && document.getElementById('scr-play')?.classList.contains('on')) pause()
})

/* ---------------------------------------------------------------- finish */
interface QueueItem {
  sessionId: string
  stage: number
  responses: [number, number][]
  score: number
  engineVersion: string
  tries: number
}
const QKEY = 'stroopQueue'

export async function flushStroopQueue() {
  if (!S.token || !navigator.onLine) return
  const q = (await kvGet<QueueItem[]>(QKEY)) || []
  if (!q.length) return
  const keep: QueueItem[] = []
  for (const it of q) {
    try {
      await api(`/stroop/sessions/${it.sessionId}/submit`, { body: { responses: it.responses, score: it.score, engineVersion: it.engineVersion }, timeout: 15000 })
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) continue
      if (++it.tries < 30) keep.push(it)
    }
  }
  await kvSet(QKEY, keep)
}

async function finish() {
  const c = ctx
  if (!c || c.ended) return
  c.ended = true
  clearTimers()
  if (c.mode === 'practice') {
    toast('연습 끝! 이제 본 게임이에요')
    ctx = null
    return later2(() => begin(c.n), 900)
  }
  const m = metricsOf(c.run)
  const local = { score: c.run.score, stars: starsFor(c.n, c.run.score), passed: c.run.score >= targetsFor(c.n).pass, metrics: m }
  let server: any = null
  let note = ''
  if (c.mode === 'ranked' && c.sessionId) {
    $('scr-result').innerHTML = '<div class="loading" style="margin:auto"><span class="spinner"></span></div>'
    show('result')
    const body = { responses: c.run.responses, score: c.run.score, engineVersion: STROOP_ENGINE_VERSION }
    try {
      server = await api(`/stroop/sessions/${c.sessionId}/submit`, { body, timeout: 12000 })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) note = '기록 검증에 실패해 저장되지 않았어요.'
      else if (e instanceof ApiError && e.status < 500 && e.status !== 429) note = '기록을 저장하지 못했어요.'
      else {
        note = '인터넷 연결이 불안정해요 · 연결되면 기록이 자동 저장돼요.'
        const q = (await kvGet<QueueItem[]>(QKEY)) || []
        q.push({ sessionId: c.sessionId, stage: c.n, responses: c.run.responses, score: c.run.score, engineVersion: STROOP_ENGINE_VERSION, tries: 0 })
        await kvSet(QKEY, q)
      }
    }
  } else note = '오프라인 연습이라 기록은 저장되지 않아요.'
  S.lastStage = c.n
  const prevInfo = stageOf(c.n)
  renderResult(c.n, local, server, note, prevInfo?.cleared || false, c.mode)
  ctx = null
  S.refresh().catch(() => {})
}
const later2 = (fn: () => void, ms: number) => window.setTimeout(fn, ms)

/* ---------------------------------------------------------------- result */
function gauge(v: number) {
  const f = Math.min(1, Math.max(0, v / 100))
  const a = Math.PI - f * Math.PI
  const x = (48 + 39 * Math.cos(a)).toFixed(1)
  const y = (52 - 39 * Math.sin(a)).toFixed(1)
  return `<svg viewBox="0 0 96 58"><path d="M9 52a39 39 0 0 1 78 0" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="10" stroke-linecap="round"/>${f > 0.01 ? `<path d="M9 52A39 39 0 0 1 ${x} ${y}" fill="none" stroke="url(#gArc)" stroke-width="10" stroke-linecap="round"/>` : ''}<text x="48" y="52" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">${Math.round(v)}</text></svg>`
}

function failTip(m: RunMetrics): string {
  if (m.nogoPressed >= 2) return '멈춤 카드에서 손을 멈추세요. <b>기다리기만 해도 정답</b>이에요.'
  if (m.memoryTotal && m.memoryCorrect < m.memoryTotal) return '카드가 나올 때마다 <b>글자 색을 마음속으로 말해</b> 두면 기억 문제가 쉬워져요.'
  if (m.timeouts >= 3 && m.timeouts >= m.wrong) return '시간이 부족했어요. 망설이지 말고 <b>조금 더 빠르게</b> 눌러 보세요.'
  if (m.wrong >= 2) return `실수하면 콤보가 끊겨요. <b>콤보 ${FEVER_COMBO}개</b>를 이으면 피버 모드로 점수가 2배!`
  return '빠르게 누를수록 <b>속도 보너스</b>가 커져요. 정확하게, 조금만 더 빠르게!'
}

function renderResult(n: number, local: { score: number; stars: number; passed: boolean; metrics: RunMetrics }, server: any, note: string, wasCleared: boolean, mode: Mode) {
  const ok = !!server && server.status === 'verified' && !server.duplicate
  const score = ok ? server.score : local.score
  const stars = ok ? server.stars : local.stars
  const passed = ok ? server.passed : local.passed
  const m: RunMetrics = ok ? server.metrics : local.metrics
  const t = targetsFor(n)
  const next = n < STAGE_COUNT ? n + 1 : null
  const nextOpen = ok ? !!server.next?.unlocked : !!(next && stageOf(next)?.unlocked)
  const practice = mode !== 'ranked'
  const ribbon = practice ? `<div class="rib prac">연습 결과</div>` : passed ? `<div class="rib clear">STAGE CLEAR</div>` : `<div class="rib fail">목표까지 조금 더!</div>`
  const inter = m.interferenceMs
  const maxRt = Math.max(m.congruentRt || 0, m.incongruentRt || 0, 1)
  const prev = ok ? server.prev : null
  const delta = prev && typeof prev.focus === 'number' ? m.focus - prev.focus : null
  const special: string[] = []
  if (m.switchCostMs !== null) special.push(`<div class="li"><i>⇄</i>규칙이 바뀐 직후 지연<b>${m.switchCostMs > 0 ? '+' : ''}${sec(m.switchCostMs)}</b></div>`)
  if (m.nogoTotal) special.push(`<div class="li"><i>✋</i>멈춤 카드 참기<b>${m.nogoTotal - m.nogoPressed} / ${m.nogoTotal}</b></div>`)
  if (m.memoryTotal) special.push(`<div class="li"><i>?</i>기억 문제<b>${m.memoryCorrect} / ${m.memoryTotal}</b></div>`)

  const top = passed && !practice
    ? `<div class="bigstars" id="res-stars">${[0, 1, 2].map((i) => `<svg style="animation-delay:${0.25 + i * 0.28}s"><use href="#${i < stars ? 'star' : 'star0'}"/></svg>`).join('')}</div>
       <div class="rs"><div class="n" id="res-score">${fmt(score)}<span>점</span></div>${ok && server.isBest && server.prevBest > 0 ? '<span class="badge">NEW BEST</span>' : ''}</div>
       ${ok ? `<div class="rew"><span><span class="ic" style="background:linear-gradient(180deg,#9FF7FF,#3EC9F0);color:#063A47">${ico('i-bolt', '')}</span>+${server.xp} XP</span>
         ${next ? `<span><span class="ic" style="background:linear-gradient(180deg,#FFE48A,#FFB52E);color:#4A2C00">${ico('i-lock', 'ico')}</span>${server.firstClear ? `${next}단계 열림!` : `${next}단계 열려 있음`}</span>` : '<span>🏆 최종 단계 클리어</span>'}</div>` : ''}`
    : `<div class="rs" style="margin-top:22px"><div class="n" id="res-score">${fmt(score)}<span>점</span></div>
         ${practice ? '' : `<p>목표 ${fmt(t.pass)}점까지 <b>${fmt(t.pass - score)}점</b></p>`}</div>
       ${practice ? '' : `<div class="goalbar glass" style="margin-top:14px"><div class="gtrack" style="margin-top:20px"><div class="f" style="width:${Math.min(100, (score / (t.s3 * 1.12)) * 100).toFixed(1)}%;background:linear-gradient(90deg,#8A55EE,#C49BFF);box-shadow:0 0 12px rgba(166,107,255,.6)"></div>
         <span class="mk pass" style="left:${((t.pass / (t.s3 * 1.12)) * 100).toFixed(1)}%">${fmt(t.pass)}</span><span class="mk" style="left:${((t.s2 / (t.s3 * 1.12)) * 100).toFixed(1)}%">★★</span><span class="mk last" style="left:${((t.s3 / (t.s3 * 1.12)) * 100).toFixed(1)}%">★★★</span></div></div>`}`

  const failBox = !passed && !practice
    ? `<div class="box glass"><h4>어디서 점수를 놓쳤을까요?</h4>
        <div class="li"><i style="background:rgba(255,77,94,.18);color:#FF8F9A">✕</i>실수 (콤보 끊김)<b>${m.wrong + m.nogoPressed}번</b></div>
        <div class="li"><i style="background:rgba(255,138,61,.18);color:#FFB27A">⏱</i>시간 초과<b>${m.timeouts}번</b></div>
        <div class="li"><i style="background:rgba(62,201,240,.16);color:#7FE6FF">⚡</i>평균 반응<b>${sec(m.avgRt)}</b></div>
      </div>
      <div class="tip">${ico('i-flame')}<span>${failTip(m)}</span></div>
      ${next ? (nextOpen || wasCleared ? `<div class="lockcard" style="border-style:solid;border-color:rgba(62,229,138,.4)"><div class="h"><span class="lk" style="background:linear-gradient(180deg,#6FF59E,#22C565);box-shadow:0 3px 0 #138A45;color:#fff">${ico('i-check')}</span>${next}단계는 이미 열려 있어요</div></div>`
        : `<div class="lockcard"><div class="h"><span class="lk">${ico('i-lock')}</span>${next}단계는 아직 잠겨 있어요</div></div>`) : ''}`
    : ''

  const focusBox = `<div class="fi glass" id="res-focus">
      <div class="g">${gauge(m.focus)}<small>집중 유지 지수</small></div>
      <div style="flex:1;min-width:0"><h4>${inter === null ? '집중 유지 지수' : inter <= 150 ? '색에 잘 흔들리지 않았어요' : inter <= 350 ? '색에 조금 흔들렸어요' : '색에 많이 흔들렸어요'}</h4>
        ${inter === null ? '<div class="cb">같은 색 · 다른 색 문제가 적어 반응 차이는 측정하지 않았어요</div>' : `
        <div class="cb"><span>같은 색</span><i style="width:${Math.round(((m.congruentRt || 0) / maxRt) * 76)}px;background:#3EE58A"></i><b>${sec(m.congruentRt)}</b></div>
        <div class="cb"><span>다른 색</span><i style="width:${Math.round(((m.incongruentRt || 0) / maxRt) * 76)}px;background:#FFC22E"></i><b>${sec(m.incongruentRt)}</b></div>`}
        ${delta !== null ? `<div class="up ${delta < 0 ? 'down' : ''}">${delta >= 0 ? '▲' : '▼'} 지난번보다 집중 지수 ${delta >= 0 ? '+' : ''}${delta}</div>` : ''}
      </div></div>`

  const foot = passed && !practice
    ? `<div class="res-foot one"><button class="b3 rb violet" type="button" id="btn-again" aria-label="다시 하기">${ico('i-replay')}</button>
        ${next && nextOpen ? `<button class="b3 play" type="button" id="btn-next">${next}단계로 ${ico('i-play')}</button>` : `<button class="b3 play" type="button" id="btn-world">월드로</button>`}</div>`
    : `<div class="res-foot"><button class="ghost" type="button" id="btn-world">단계 지도</button><button class="b3 play violet" type="button" id="btn-again">${ico('i-replay')}재도전</button></div>`

  closeExitDialog()
  $('scr-result').innerHTML = `
    ${passed && !practice ? '<div class="rays"></div>' : ''}
    <div class="scroll">
      ${ribbon}
      <p class="m-sub" style="margin-top:12px;color:var(--t2)">${chapterOf(n).n}장 ${chapterOf(n).name} · ${n}단계</p>
      ${top}
      <div class="stat3 glass"><div>정확도<b>${pct(m.accuracy)}</b></div><div>평균 반응<b>${sec(m.avgRt)}</b></div><div>최대 콤보<b>${m.maxCombo}</b></div></div>
      ${failBox}
      ${focusBox}
      ${special.length ? `<div class="box glass"><h4>이번 단계 특별 지표</h4>${special.join('')}</div>` : ''}
      ${m.heartBonus ? `<p class="note" style="margin-top:10px">남은 하트 ${m.heartsLeft}개 보너스 +${m.heartBonus}점 포함</p>` : ''}
      ${note ? `<p class="offline">${note}</p>` : ''}
    </div>
    ${foot}
    ${exitRow(passed && !practice ? [{ id: 'btn-res-map', label: '단계 지도' }] : [{ id: 'btn-res-home', label: '처음 화면', icon: 'home' }])}`
  show('result')
  if (passed && !practice) {
    sfx.clear()
    haptics.fire('best')
    for (let i = 0; i < stars; i++) setTimeout(() => sfx.star(i), 300 + i * 280)
  } else if (!practice) sfx.fail()
  $('btn-again')?.addEventListener('click', () => begin(n))
  $('btn-next')?.addEventListener('click', () => openStage(n + 1))
  $('btn-world')?.addEventListener('click', () => S.nav('world'))
  $('btn-res-map')?.addEventListener('click', () => S.nav('world'))
  $('btn-res-home')?.addEventListener('click', () => S.nav('home'))
}

/** test hook (only with ?e2e=1) */
export function debugState() {
  return ctx ? { stage: ctx.n, i: ctx.run.i, accepting: ctx.accepting, trial: ctx.run.current, score: ctx.run.score, mode: ctx.mode } : null
}
