/**
 * 기억의 마을 — one round of play for each of the five memory games.
 * Every tap goes through the shared engine (MemRun.input); the server later
 * replays the same taps, so what the player sees here is exactly what counts.
 */
import { CARD_FACES, HOME_ITEMS, KIND_INFO, chapterOf, stageDef, usesHearts, type MemRun, type Round } from '../../src/memory/engine'
import { $, fmt, haptics, ico, item, sfx, sleep } from './state'
import { appt, change, names, shop } from './round2'

export type Mode = 'ranked' | 'practice' | 'offline'
export interface Ctx {
  n: number
  mode: Mode
  rounds: Round[]
  run: MemRun
  sessionId: string | null
  ended: boolean
  paused: boolean
  accepting: boolean
  t0: number
  phase: 'intro' | 'show' | 'answer' | 'feedback'
  results: ('ok' | 'no')[]
  roundOk: boolean
  resolve: (() => void) | null
  dbuf: number[]
  refit: (() => void) | null
  onPause: () => void
}
export class Abort extends Error {}

/** waits `ms` of *unpaused* time; throws Abort when the game was quit */
export async function waitP(c: Ctx, ms: number) {
  let left = ms
  let last = performance.now()
  while (left > 0) {
    await sleep(Math.min(40, left))
    if (c.ended) throw new Abort()
    const now = performance.now()
    if (!c.paused) left -= now - last
    last = now
  }
}

export const josa = (w: string, a: string, b: string) => {
  const code = w.charCodeAt(w.length - 1) - 0xac00
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? a : b
}

/* ================================================================ shell */
export function renderShell(c: Ctx) {
  const def = stageDef(c.n)
  const ch = c.n === 0 ? null : chapterOf(c.n)
  $('scr-play').innerHTML = `
    <div class="ph">
      <button class="rb" type="button" id="btn-pause" aria-label="일시정지">${ico('i-pause')}</button>
      <div class="seg"><small><span id="p-round"></span><span class="hearts" id="p-hearts"></span></small><div class="segs" id="p-segs"></div></div>
      <div class="score"><small>점수</small><b id="p-score">0</b></div>
    </div>
    <div class="place" id="p-place"><span class="pi">${ico(ch ? ch.icon : 'i-target')}</span><span class="pt">${
      c.mode === 'practice' ? '연습 1판' : c.n === 0 ? '오늘의 기억' : `${ch!.n}장 ${ch!.place}`
    } · <span id="p-game"></span></span><span class="lvl">${c.mode === 'practice' ? '기록 안 됨' : c.n === 0 ? '모두 같은 문제' : def.boss ? `${def.idx}단계 보스` : `${def.idx}단계`}</span></div>
    <div class="phase" id="p-phase"></div>
    <div class="qcard glass" id="p-card"></div>
    <div class="board-wrap" id="p-wrap"><div id="p-board"></div></div>
    <div class="p-foot" id="p-foot"></div>
    <div id="p-pop" class="pop"></div>`
  $('btn-pause').addEventListener('click', () => c.onPause())
  const ro = new ResizeObserver(() => c.refit?.())
  ro.observe($('p-wrap'))
  updateHud(c)
}

export function updateHud(c: Ctx, heartLost = false) {
  const run = c.run
  $('p-round').innerHTML = `라운드 <b>${Math.min(run.ri + 1, c.rounds.length)}</b>/${c.rounds.length}`
  $('p-segs').innerHTML = c.rounds.map((_, i) => `<i class="${c.results[i] || (i === run.ri ? 'now' : '')}"></i>`).join('')
  $('p-score').textContent = fmt(run.score)
  const def = stageDef(c.n)
  const hearts = c.mode === 'practice' ? false : usesHearts(def)
  $('p-hearts').innerHTML = hearts
    ? [0, 1, 2].map((i) => `<svg class="${heartLost && i === run.hearts ? 'lost' : ''}"><use href="#${i < run.hearts ? 'i-heart' : 'i-heart0'}"/></svg>`).join('')
    : ''
}

export function pop(text: string, bad = false) {
  const p = $('p-pop')
  p.className = 'pop' + (bad ? ' bad' : '')
  p.innerHTML = `<b>${text}</b>`
  void p.offsetWidth
  p.classList.add('go')
}

export function setPhase(kind: 'show' | 'answer' | 'ok' | 'no', text: string) {
  $('p-phase').className = 'phase ' + kind
  $('p-phase').innerHTML = `<span class="dot"></span>${text}`
}

export function timerBar(ms: number, label = '기억하는 시간') {
  $('p-foot').innerHTML = `<div class="tbar"><div class="t"><i style="animation-duration:${ms}ms"></i></div><span>${label} ${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)}초</span></div>`
}

/** sizes the board's cells to the free space (called on render + resize) */
export function fit(cols: number, rows: number, o: { gap?: number; max?: number; ratio?: number; padX?: number; padY?: number } = {}) {
  const wrap = $('p-wrap')
  const gap = o.gap ?? 8
  const ratio = o.ratio ?? 1
  const W = wrap.clientWidth - (o.padX ?? 0)
  const H = wrap.clientHeight - (o.padY ?? 0)
  const cw = Math.floor(Math.min((W - gap * (cols - 1)) / cols, (H - gap * (rows - 1)) / rows / ratio, o.max ?? 104))
  const b = $('p-board')
  b.style.setProperty('--cell', Math.max(30, cw) + 'px')
  b.style.setProperty('--gap', gap + 'px')
}

export const cellsHtml = (n: number, cls: string, label: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => `<button type="button" class="${cls}" data-v="${i}" aria-label="${label(i)}"></button>`).join('')
export const cellEl = (v: number) => $('p-board').querySelector<HTMLElement>(`[data-v="${v}"]`)!

export function gainFx(c: Ctx, points: number, heartLost?: boolean) {
  if (points > 0) pop('+' + fmt(points))
  else if (points < 0) pop(fmt(points), true)
  updateHud(c, !!heartLost)
}
export function good(c: Ctx) {
  sfx.correct(c.run.combo)
  haptics.fire('place')
}
export function bad() {
  sfx.wrong()
  haptics.fire('deny')
}

/** closes the round: measures answer time, shows feedback, advances the engine */
export async function roundDone(c: Ctx, ok: boolean, msg?: string) {
  c.accepting = false
  c.phase = 'feedback'
  const ms = performance.now() - c.t0
  c.results[c.run.ri] = ok ? 'ok' : 'no'
  setPhase(ok ? 'ok' : 'no', msg || (ok ? '잘 기억했어요!' : '아쉬워요, 다음 라운드에서 다시!'))
  updateHud(c)
  await sleep(ok ? 1000 : 1500)
  if (c.ended) return
  c.run.endRound(ms)
  c.resolve?.()
}

export function startAnswer(c: Ctx) {
  c.phase = 'answer'
  c.t0 = performance.now()
  c.accepting = true
}

/* ================================================================ play one round */
export async function playRound(c: Ctx) {
  const r = c.run.round
  c.roundOk = true
  c.dbuf = []
  $('p-game').textContent = KIND_INFO[r.kind].game
  $('p-board').innerHTML = ''
  $('p-board').className = 'board k-' + r.kind
  $('p-wrap').className = 'board-wrap w-' + r.kind
  $('p-card').hidden = false
  updateHud(c)
  c.phase = 'show'
  const done = new Promise<void>((res) => (c.resolve = res))
  $('p-board').onclick = null
  $('p-foot').onclick = null
  $('p-board').style.removeProperty('--fs')
  if (r.kind === 'where') await where(c, r)
  else if (r.kind === 'seq') await seq(c, r)
  else if (r.kind === 'digits') await digits(c, r)
  else if (r.kind === 'pairs') await pairs(c, r)
  else if (r.kind === 'path') await path(c, r)
  else if (r.kind === 'shop') await shop(c, r)
  else if (r.kind === 'names') await names(c, r)
  else if (r.kind === 'appt') await appt(c, r)
  else await change(c, r)
  await done
}

/* ---------------------------------------------------------------- 물건 둔 곳 */
async function where(c: Ctx, r: Extract<Round, { kind: 'where' }>) {
  const names = r.items.map((x) => HOME_ITEMS[x.item].ko)
  $('p-card').innerHTML = `<div class="qi">${ico('i-eye')}</div><div><h3>물건 <em>${r.items.length}개</em>의 자리를<br>기억하세요</h3><p>${names.join(' · ')}</p></div>`
  $('p-board').innerHTML = `<div class="shelf"><div class="cells" style="grid-template-columns:repeat(${r.cols},var(--cell))">${cellsHtml(r.cols * r.rows, 'cell', (i) => `${i + 1}번 칸`)}</div></div>`
  c.refit = () => fit(r.cols, r.rows, { padX: 26, padY: 26, gap: 9, max: 96 })
  c.refit()
  setPhase('show', '기억하기 — 물건 자리를 외우세요')
  for (const x of r.items) cellEl(x.cell).innerHTML = item(HOME_ITEMS[x.item].id)
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  $('p-board').querySelectorAll('.cell').forEach((e) => (e.innerHTML = ''))
  const ask = () => {
    const allDone = c.run.pos >= r.items.length
    if (allDone) {
      const ok = ((c as any)._wres as boolean[]).filter(Boolean).length
      $('p-card').innerHTML = `<div class="qi">${ico('i-check')}</div><div><h3>물건 <em>${ok}/${r.items.length}개</em>를<br>찾았어요</h3><p>${ok === r.items.length ? '모두 정확해요!' : '틀린 물건은 진한 테두리 칸에 있었어요'}</p></div>`
    } else {
      const it = HOME_ITEMS[r.items[r.order[c.run.pos]].item]
      $('p-card').innerHTML = `<div class="qi">${item(it.id)}</div><div><h3><em>${it.ko}</em>${josa(it.ko, '은', '는')} 어디에<br>두었나요?</h3><p>${c.run.pos + 1}번째 물건 · 모두 ${r.items.length}개</p></div>`
    }
    $('p-foot').innerHTML = `<div class="found-row">${r.order
      .map((idx, k) => {
        const id = HOME_ITEMS[r.items[idx].item].id
        if (k < c.run.pos) return `<span class="${(c as any)._wres?.[k] ? 'ok' : 'no'}">${item(id)}</span>`
        if (k === c.run.pos) return '<span class="q">?</span>'
        return '<span class="later"></span>'
      })
      .join('')}</div>`
  }
  ;(c as any)._wres = [] as boolean[]
  setPhase('answer', '찾기 — 기억나는 칸을 누르세요')
  ask()
  startAnswer(c)
  const board = $('p-board')
  board.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused) return
    const v = Number(b.dataset.v)
    const idx = r.order[c.run.pos]
    const itId = HOME_ITEMS[r.items[idx].item].id
    const ev = c.run.input(v)
    if (!ev) return
    const exp = ev.expect!
    ;(c as any)._wres.push(ev.type === 'ok')
    if (ev.type === 'ok') {
      cellEl(v).className = 'cell hit'
      cellEl(v).innerHTML = item(itId) + `<span class="ok">${ico('i-check')}</span>`
      good(c)
    } else {
      c.roundOk = false
      cellEl(v).className = 'cell miss'
      cellEl(v).innerHTML = `<span class="no">${ico('i-x')}</span>`
      cellEl(exp).className = 'cell reveal'
      cellEl(exp).innerHTML = item(itId)
      bad()
    }
    gainFx(c, ev.points, ev.heartLost)
    if (ev.done) {
      ask()
      return roundDone(c, c.roundOk, c.roundOk ? '모든 물건을 찾았어요!' : '틀린 물건은 진한 테두리 칸에 있었어요')
    }
    c.accepting = false
    await sleep(ev.type === 'ok' ? 650 : 1300)
    if (c.ended) return
    board.querySelectorAll<HTMLElement>('.cell.hit,.cell.reveal').forEach((e) => {
      e.className = 'cell found'
      e.querySelector('.ok')?.remove()
    })
    board.querySelectorAll<HTMLElement>('.cell.miss').forEach((e) => ((e.className = 'cell'), (e.innerHTML = '')))
    ask()
    c.accepting = true
  }
}

/* ---------------------------------------------------------------- 불빛 순서 */
async function seq(c: Ctx, r: Extract<Round, { kind: 'seq' }>) {
  $('p-card').innerHTML = `<div class="qi sky">${ico('p-door')}</div><div><h3>불이 켜지는 <em>순서</em>를<br>잘 보세요</h3><p>창문 ${r.seq.length}개가 차례로 켜져요</p></div>`
  $('p-board').innerHTML = `<div class="bld"><div class="sign">기억 아파트 101동</div><div class="wins" style="grid-template-columns:repeat(${r.cols},var(--cell))">${cellsHtml(r.cols * r.rows, 'win', (i) => `${i + 1}번 창문`)}</div></div>`
  c.refit = () => fit(r.cols, r.rows, { padX: 40, padY: 66, gap: 12, max: 92 })
  c.refit()
  const dots = () =>
    ($('p-foot').innerHTML = `<div class="seq">${r.seq.map((_, i) => `<i class="${i < c.run.pos ? 'ok' : i === c.run.pos && c.phase === 'answer' ? 'on' : ''}"></i>`).join('')}</div><p class="span">이번 순서 <b>${r.seq.length}칸</b></p>`)
  setPhase('show', '잘 보세요 — 불이 켜지는 순서')
  dots()
  await waitP(c, 500)
  for (const v of r.seq) {
    const w = cellEl(v)
    w.classList.add('lit')
    sfx.note(v)
    await waitP(c, r.intervalMs * 0.62)
    w.classList.remove('lit')
    await waitP(c, r.intervalMs * 0.38)
  }
  setPhase('answer', '따라 누르기 — 켜진 순서대로')
  $('p-card').innerHTML = `<div class="qi sky">${ico('p-door')}</div><div><h3>켜진 순서대로<br>창문을 누르세요</h3><p>한 번 틀리면 이 라운드는 끝나요</p></div>`
  startAnswer(c)
  dots()
  $('p-board').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused) return
    const v = Number(b.dataset.v)
    const ev = c.run.input(v)
    if (!ev) return
    if (ev.type === 'step' || ev.type === 'roundOk') {
      const w = cellEl(v)
      w.classList.remove('tap')
      void w.offsetWidth
      w.classList.add('tap')
      w.innerHTML = `<b>${ev.type === 'roundOk' ? r.seq.length : c.run.pos}</b>`
      sfx.note(v)
      if (ev.type === 'roundOk') {
        $('p-board').querySelector('.bld')!.classList.add('done')
        good(c)
        gainFx(c, ev.points)
        dots()
        return roundDone(c, true, `${r.seq.length}칸 순서를 모두 맞혔어요!`)
      }
      dots()
      return
    }
    // roundFail
    cellEl(v).classList.add('miss')
    cellEl(ev.expect!).classList.add('lit')
    bad()
    gainFx(c, ev.points, ev.heartLost)
    roundDone(c, false, '진하게 켜진 창문이 정답이었어요')
  }
}

/* ---------------------------------------------------------------- 번호 기억 */
function groups(n: number): number[] {
  return n <= 4 ? [n] : n === 5 ? [3, 2] : n === 6 ? [3, 3] : n === 7 ? [3, 4] : [4, n - 4]
}
function digitBoxes(len: number, fill: (i: number) => string, cls: (i: number) => string) {
  let i = 0
  return groups(len)
    .map((g) => `<span class="dg">${Array.from({ length: g }, () => { const k = i++; return `<i class="${cls(k)}">${fill(k)}</i>` }).join('')}</span>`)
    .join('<span class="dash">-</span>')
}
async function digits(c: Ctx, r: Extract<Round, { kind: 'digits' }>) {
  const L = r.digits.length
  $('p-card').innerHTML = `<div class="qi mint">${ico('p-phone')}</div><div><h3>번호 <em>${L}자리</em>를<br>외우세요</h3><p>2~3개씩 끊어서 외우면 쉬워요</p></div>`
  $('p-board').innerHTML = `<div class="dshow">${digitBoxes(L, (i) => String(r.digits[i]), () => 'on')}</div>`
  c.refit = () => {
    const wrap = $('p-wrap')
    const w = Math.floor(Math.min((wrap.clientWidth - 24 - (groups(L).length - 1) * 22) / L - 6, 56))
    $('p-board').style.setProperty('--dw', Math.max(26, w) + 'px')
  }
  c.refit()
  setPhase('show', '기억하기 — 번호를 외우세요')
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  setPhase('answer', '입력하기 — 숫자판으로 누르세요')
  $('p-card').innerHTML = `<div class="qi mint">${ico('p-phone')}</div><div><h3>방금 본 번호를<br>입력하세요</h3><p>잘못 누르면 <b>지우기</b> · 다 누르면 바로 채점</p></div>`
  const slots = (marks?: boolean[]) =>
    ($('p-board').innerHTML = `<div class="dshow ans">${digitBoxes(L, (i) => (c.dbuf[i] === undefined ? '' : String(c.dbuf[i])), (i) =>
      marks ? (marks[i] ? 'ok' : 'no') : i === c.dbuf.length ? 'cur' : c.dbuf[i] === undefined ? '' : 'on'
    )}</div>${marks && marks.some((m) => !m) ? `<p class="answer">정답 <b>${digitBoxes(L, (i) => String(r.digits[i]), () => 'sm').replace(/<\/?i[^>]*>/g, '').replace(/<span class="dash">-<\/span>/g, ' ')}</b></p>` : ''}`)
  slots()
  $('p-foot').innerHTML = `<div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9]
    .map((d) => `<button type="button" class="key" data-key="${d}">${d}</button>`)
    .join('')}<button type="button" class="key fn" data-key="del" aria-label="지우기">${ico('i-del')}<small>지우기</small></button><button type="button" class="key" data-key="0">0</button><button type="button" class="key fn" data-key="clr">처음부터</button></div>`
  startAnswer(c)
  $('p-foot').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')
    if (!b || !c.accepting || c.paused) return
    const k = b.dataset.key!
    sfx.tap()
    if (k === 'del') c.dbuf.pop()
    else if (k === 'clr') c.dbuf = []
    else if (c.dbuf.length < L) c.dbuf.push(Number(k))
    if (c.dbuf.length < L) return slots()
    c.accepting = false
    let ev = null
    for (const d of c.dbuf) ev = c.run.input(d)
    if (!ev) return
    slots(ev.marks)
    if (ev.type === 'roundOk') {
      good(c)
      gainFx(c, ev.points)
      return roundDone(c, true, '번호를 정확히 기억했어요!')
    }
    bad()
    gainFx(c, ev.points, ev.heartLost)
    roundDone(c, false, `${ev.marks!.filter(Boolean).length}/${L}자리 맞혔어요`)
  }
}

/* ---------------------------------------------------------------- 카드 짝 맞추기 */
async function pairs(c: Ctx, r: Extract<Round, { kind: 'pairs' }>) {
  const total = r.cards.length / 2
  $('p-card').innerHTML = `<div class="qi">${item('coffee')}</div><div><h3>같은 그림 <em>두 장</em>을<br>찾아 뒤집으세요</h3><p>처음 ${(r.previewMs / 1000).toFixed(r.previewMs % 1000 ? 1 : 0)}초 동안 모두 보여 드려요</p></div>`
  $('p-board').innerHTML = `<div class="cards" style="grid-template-columns:repeat(${r.cols},var(--cell))">${r.cards
    .map((f, i) => `<button type="button" class="card up" data-v="${i}" aria-label="${i + 1}번 카드"><span class="back">${ico('i-brain', 'lg ico')}</span><span class="face">${item(CARD_FACES[f])}</span></button>`)
    .join('')}</div>`
  c.refit = () => fit(r.cols, r.rows, { gap: 10, ratio: 1.25, max: 92 })
  c.refit()
  setPhase('show', '미리보기 — 자리를 기억하세요')
  timerBar(r.previewMs, '미리보기')
  await waitP(c, r.previewMs)
  $('p-board').querySelectorAll('.card').forEach((e) => e.classList.remove('up'))
  const info = () =>
    ($('p-foot').innerHTML = `<div class="flips"><span class="fl">${ico('i-flip')}남은 뒤집기 <b>${r.tries - c.run.triesUsed}</b>번</span><span class="pr">찾은 짝 <b>${c.run.matched.size / 2}</b>/${total}</span></div>`)
  setPhase('answer', '찾기 — 두 장씩 뒤집어 보세요')
  $('p-card').innerHTML = `<div class="qi">${item('coffee')}</div><div><h3>같은 그림 두 장을<br>찾아 뒤집으세요</h3><p>뒤집기 ${r.tries}번 안에 ${total}쌍 모두 찾기</p></div>`
  info()
  startAnswer(c)
  const revealRest = () => $('p-board').querySelectorAll<HTMLElement>('.card:not(.gone)').forEach((e) => e.classList.add('up', 'peek'))
  $('p-board').onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused || b.classList.contains('up') || b.classList.contains('gone')) return
    const v = Number(b.dataset.v)
    const ev = c.run.input(v)
    if (!ev) return
    b.classList.add('up')
    sfx.tap()
    if (ev.type === 'flip') return
    const [a1, a2] = ev.pair!
    if (ev.type === 'match') {
      cellEl(a1).classList.add('pair')
      cellEl(a2).classList.add('pair')
      good(c)
      gainFx(c, ev.points)
      info()
      if (ev.done) {
        const all = c.run.matched.size === r.cards.length
        if (!all) revealRest()
        return roundDone(c, all, all ? (ev.bonus ? `모두 찾았어요! 남은 뒤집기 보너스 +${ev.bonus}` : '모두 찾았어요!') : '뒤집기를 다 썼어요')
      }
      setTimeout(() => [a1, a2].forEach((k) => cellEl(k).classList.add('gone')), 500)
      return
    }
    // miss
    c.accepting = false
    sfx.timeout()
    info()
    await sleep(850)
    if (c.ended) return
    cellEl(a1).classList.remove('up')
    cellEl(a2).classList.remove('up')
    if (ev.done) {
      c.roundOk = false
      revealRest()
      return roundDone(c, false, '뒤집기를 다 썼어요 · 남은 카드를 보여 드려요')
    }
    c.accepting = true
  }
}

/* ---------------------------------------------------------------- 길 기억 */
async function path(c: Ctx, r: Extract<Round, { kind: 'path' }>) {
  const n = r.size * r.size
  const steps = r.path.length - 1
  $('p-card').innerHTML = `<div class="qi mint">${ico('p-tree')}</div><div><h3>산책한 <em>길</em>을<br>잘 보세요</h3><p>출발점에서 ${steps}칸을 걸어가요</p></div>`
  $('p-board').innerHTML = `<div class="park"><div class="pgrid" style="grid-template-columns:repeat(${r.size},var(--cell))">${cellsHtml(n, 'pc', (i) => `${i + 1}번 칸`)}</div></div>`
  c.refit = () => (innerHeight < 700 ? fit(r.size, r.size, { padX: 12, padY: 20, gap: 4, max: 84 }) : fit(r.size, r.size, { padX: 20, padY: 20, gap: 6, max: 84 }))
  c.refit()
  const walkerAt = (v: number) => {
    $('p-board').querySelector('.walker')?.remove()
    cellEl(v).insertAdjacentHTML('beforeend', `<svg class="walker"><use href="#i-walker"/></svg>`)
  }
  const start = cellEl(r.path[0])
  start.classList.add('start')
  start.innerHTML = '<span class="flag">출발</span>'
  setPhase('show', '잘 보세요 — 걸어간 길')
  $('p-foot').innerHTML = `<div class="seq">${Array.from({ length: steps }, () => '<i></i>').join('')}</div>`
  walkerAt(r.path[0])
  await waitP(c, 600)
  for (let i = 1; i < r.path.length; i++) {
    const cell = cellEl(r.path[i])
    cell.classList.add('trail')
    cell.insertAdjacentHTML('afterbegin', `<b class="no">${i}</b>`)
    walkerAt(r.path[i])
    sfx.note(i)
    $('p-foot').querySelectorAll('.seq i')[i - 1]?.classList.add('ok')
    await waitP(c, r.stepMs)
  }
  await waitP(c, 500)
  for (let i = 1; i < r.path.length; i++) {
    const cell = cellEl(r.path[i])
    cell.classList.remove('trail')
    cell.querySelector('.no')?.remove()
  }
  walkerAt(r.path[0])
  const dots = () => ($('p-foot').innerHTML = `<div class="seq">${Array.from({ length: steps }, (_, i) => `<i class="${i < c.run.pos ? 'ok' : i === c.run.pos ? 'on' : ''}"></i>`).join('')}</div><p class="span">출발점에서 <b>${steps}칸</b></p>`)
  setPhase('answer', '따라가기 — 출발점부터 한 칸씩')
  $('p-card').innerHTML = `<div class="qi mint">${ico('p-tree')}</div><div><h3>걸어간 길을<br>한 칸씩 누르세요</h3><p>사람이 서 있는 칸 다음부터 시작해요</p></div>`
  dots()
  startAnswer(c)
  $('p-board').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused) return
    const v = Number(b.dataset.v)
    const ev = c.run.input(v)
    if (!ev) return
    if (ev.type === 'step' || ev.type === 'roundOk') {
      const cell = cellEl(v)
      cell.classList.add('trail')
      cell.insertAdjacentHTML('afterbegin', `<b class="no">${ev.type === 'roundOk' ? steps : c.run.pos}</b>`)
      walkerAt(v)
      sfx.note(c.run.pos)
      dots()
      if (ev.type === 'roundOk') {
        $('p-board').querySelector('.park')!.classList.add('done')
        good(c)
        gainFx(c, ev.points)
        return roundDone(c, true, '길을 끝까지 기억했어요!')
      }
      return
    }
    cellEl(v).classList.add('miss')
    cellEl(ev.expect!).classList.add('reveal')
    bad()
    gainFx(c, ev.points, ev.heartLost)
    roundDone(c, false, '진한 테두리 칸이 다음 길이었어요')
  }
}
