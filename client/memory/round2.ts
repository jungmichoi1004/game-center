/**
 * 기억의 마을 2차 — 장보기 목록 / 얼굴과 이름 / 약속 기억 / 무엇이 바뀌었나.
 * Same contract as round.ts: every tap goes through MemRun.input, the server replays it.
 */
import { DAYS, GOODS, LIVING_ITEMS, NAMES, PLACES, TIMES, CHANGE_BLANK_MS, type Round } from '../../src/memory/engine'
import { $, ico, item, sleep } from './state'
import { bad, cellEl, fit, gainFx, good, josa, roundDone, setPhase, startAnswer, timerBar, waitP, type Ctx } from './round'

type R<K extends Round['kind']> = Extract<Round, { kind: K }>
const secs = (ms: number) => (ms / 1000).toFixed(ms % 1000 ? 1 : 0)

/* ================================================================ faces (모임) */
// [female, hair colour, skin, glasses, shirt, extra: 0 none · 1 perm · 2 moustache · 3 bald top]
const FACES: [number, string, string, number, string, number][] = [
  [1, '#3B2A20', '#F6D3B3', 0, '#FF8A6B', 1],
  [0, '#2B2B2B', '#EBC19C', 1, '#4A92F0', 0],
  [1, '#9A9A9A', '#F2C9A5', 1, '#9C8BFF', 1],
  [0, '#C9C9C9', '#F6D3B3', 0, '#2BCB98', 3],
  [1, '#6B4A35', '#EBC19C', 0, '#FFC14A', 0],
  [0, '#3B2A20', '#D9A77F', 0, '#E5591F', 2],
  [1, '#2B2B2B', '#F6D3B3', 1, '#5FD6B0', 0],
  [0, '#9A9A9A', '#F2C9A5', 1, '#7E8BFF', 2],
  [1, '#C9C9C9', '#EBC19C', 0, '#FF7A9A', 1],
  [0, '#6B4A35', '#F6D3B3', 0, '#8D5A3A', 0],
  [1, '#3B2A20', '#D9A77F', 1, '#6FB8FF', 0],
  [0, '#2B2B2B', '#F2C9A5', 0, '#45DD8C', 3],
]
export function faceSvg(i: number, cls = 'face'): string {
  const [fem, hair, skin, glasses, shirt, extra] = FACES[((i % FACES.length) + FACES.length) % FACES.length]
  const hairBack = fem && extra !== 1 ? `<path d="M27 52 Q24 17 50 17 Q76 17 73 52 L75 72 Q66 64 68 48 L32 48 Q34 64 25 72z" fill="${hair}"/>` : ''
  const hairTop = fem
    ? extra === 1
      ? `<g fill="${hair}">${[[32, 34], [38, 24], [50, 20], [62, 24], [68, 34], [30, 46], [70, 46]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9"/>`).join('')}</g>`
      : `<path d="M29 46 Q30 22 50 22 Q70 22 71 46 Q62 32 46 34 Q36 36 29 46z" fill="${hair}"/>`
    : extra === 3
      ? `<path d="M28 48 Q27 38 31 34 L33 46z M72 48 Q73 38 69 34 L67 46z" fill="${hair}"/>`
      : `<path d="M29 45 Q28 20 50 19 Q72 20 71 45 Q67 31 50 31 Q33 31 29 45z" fill="${hair}"/>`
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true">
    ${hairBack}
    <path d="M16 100 Q19 75 50 73 Q81 75 84 100z" fill="${shirt}"/><path d="M42 66h16v10q-8 5-16 0z" fill="${skin}"/>
    <ellipse cx="50" cy="47" rx="21" ry="24" fill="${skin}"/>
    <ellipse cx="29" cy="49" rx="3.5" ry="5" fill="${skin}"/><ellipse cx="71" cy="49" rx="3.5" ry="5" fill="${skin}"/>
    ${hairTop}
    <circle cx="42" cy="49" r="2.6" fill="#2B2B2B"/><circle cx="58" cy="49" r="2.6" fill="#2B2B2B"/>
    <path d="M38 43q4-2 8 0M54 43q4-2 8 0" stroke="#5A4030" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <ellipse cx="37" cy="57" rx="4" ry="2.4" fill="#FF9A8A" opacity=".45"/><ellipse cx="63" cy="57" rx="4" ry="2.4" fill="#FF9A8A" opacity=".45"/>
    ${extra === 2 ? '<path d="M42 59q8-4 16 0q-8 2-16 0z" fill="#5A4030"/>' : ''}
    <path d="M44 61q6 5 12 0" stroke="#B5523A" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${glasses ? '<g fill="none" stroke="#3B3B5A" stroke-width="2"><circle cx="42" cy="49" r="6.5"/><circle cx="58" cy="49" r="6.5"/><path d="M48.5 49h3"/></g>' : ''}
  </svg>`
}

/* ================================================================ 장보기 목록 */
export async function shop(c: Ctx, r: R<'shop'>) {
  const L = r.list.length
  $('p-card').innerHTML = `<div class="qi">${item('list')}</div><div><h3>장보기 목록 <em>${L}가지</em>를<br>기억하세요</h3><p>목록이 사라지면 진열대에서 골라요</p></div>`
  $('p-board').innerHTML = `<div class="memo"><b class="memo-h">${ico('p-cart')}장보기 목록</b><ul>${r.list
    .map((g) => `<li>${item(GOODS[g].id)}<span>${GOODS[g].ko}</span></li>`)
    .join('')}</ul></div>`
  c.refit = null
  setPhase('show', '기억하기 — 살 물건을 외우세요')
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  const rows = Math.ceil(r.goods.length / r.cols)
  $('p-board').innerHTML = `<div class="rack"><div class="goods" style="grid-template-columns:repeat(${r.cols},var(--cell))">${r.goods
    .map((g, i) => `<button type="button" class="good" data-v="${i}" aria-label="${GOODS[g].ko}">${item(GOODS[g].id)}<span>${GOODS[g].ko}</span></button>`)
    .join('')}</div></div>`
  c.refit = () => fit(r.cols, rows, { padX: 24, padY: 24, gap: 8, max: 104, ratio: 1 })
  c.refit()
  const info = () =>
    ($('p-foot').innerHTML = `<div class="flips"><span class="fl">${ico('p-cart')}담은 물건 <b>${c.run.pos}</b>/${L}</span><span class="pr">맞힌 물건 <b>${((c as any)._sok as number) || 0}</b></span></div>`)
  ;(c as any)._sok = 0
  setPhase('answer', `고르기 — 목록에 있던 물건 ${L}개`)
  $('p-card').innerHTML = `<div class="qi">${item('list')}</div><div><h3>목록에 있던 물건을<br><em>${L}개</em> 골라 담으세요</h3><p>순서는 상관없어요 · 한 번 담으면 취소 안 돼요</p></div>`
  info()
  startAnswer(c)
  $('p-board').onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused || b.classList.contains('sel')) return
    const ev = c.run.input(Number(b.dataset.v))
    if (!ev) return
    if (ev.type === 'ok') {
      b.classList.add('sel', 'ok')
      b.insertAdjacentHTML('beforeend', `<span class="ck">${ico('i-check')}</span>`)
      ;(c as any)._sok++
      good(c)
    } else {
      c.roundOk = false
      b.classList.add('sel', 'no')
      b.insertAdjacentHTML('beforeend', `<span class="ck no">${ico('i-x')}</span>`)
      bad()
    }
    gainFx(c, ev.points, ev.heartLost)
    info()
    if (ev.done) {
      // show the list items the player missed
      r.goods.forEach((g, i) => { if (r.list.includes(g) && !cellEl(i).classList.contains('ok')) cellEl(i).classList.add('reveal') })
      const ok = (c as any)._sok as number
      return roundDone(c, c.roundOk, c.roundOk ? '장보기 목록을 모두 기억했어요!' : `${ok}/${L}개 맞혔어요 · 진한 테두리가 빠진 물건이에요`)
    }
  }
}

/* ================================================================ 얼굴과 이름 */
export async function names(c: Ctx, r: R<'names'>) {
  const n = r.people.length
  $('p-card').innerHTML = `<div class="qi sky">${ico('p-people')}</div><div><h3>새로 만난 <em>${n}명</em>의<br>얼굴과 이름을 기억하세요</h3><p>얼굴의 특징(안경·머리 모양)과 이름을 묶어 보세요</p></div>`
  $('p-board').innerHTML = `<div class="people n${n}">${r.people
    .map((p) => `<div class="person">${faceSvg(p.face)}<b>${NAMES[p.name]}</b></div>`)
    .join('')}</div>`
  c.refit = null
  setPhase('show', '기억하기 — 얼굴과 이름')
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  setPhase('answer', '맞히기 — 이 분의 이름은?')
  const ask = () => {
    const q = c.run.pos
    const p = r.people[r.order[q]]
    $('p-card').innerHTML = `<div class="qi sky">${ico('p-people')}</div><div><h3>이 분의 <em>이름</em>은<br>무엇이었나요?</h3><p>${q + 1}번째 · 모두 ${n}명</p></div>`
    $('p-board').innerHTML = `<div class="ask">${faceSvg(p.face, 'face big')}<div class="opts">${r.options[q]
      .map((nm, i) => `<button type="button" class="opt" data-v="${i}">${NAMES[nm]}</button>`)
      .join('')}</div></div>`
    $('p-foot').innerHTML = `<div class="seq">${r.order.map((_, k) => `<i class="${k < q ? 'ok' : k === q ? 'on' : ''}"></i>`).join('')}</div>`
  }
  await multiChoice(c, r.order.length, ask, (q) => `정답은 ${NAMES[r.people[r.order[q]].name]}`, (ok) => (ok ? `${n}명 모두 기억했어요!` : '이름은 얼굴 특징과 함께 다시 외워 보세요'))
}

/* ================================================================ 약속 기억 */
const apptText = (code: number, time: boolean) => `${DAYS[Math.floor(code / 8)]}${time ? ' ' + TIMES[code % 8] : ''}`
export async function appt(c: Ctx, r: R<'appt'>) {
  const n = r.items.length
  $('p-card').innerHTML = `<div class="qi mint">${ico('p-cal')}</div><div><h3>이번 주 약속 <em>${n}개</em>를<br>기억하세요</h3><p>${r.time ? '요일과 시간을 함께 외우세요' : '어디에 무슨 요일에 가는지 외우세요'}</p></div>`
  const sorted = r.items.slice().sort((a, b) => a.day - b.day)
  $('p-board').innerHTML = `<div class="cal"><b class="cal-h">${ico('p-cal')}이번 주 약속</b>${sorted
    .map((it) => `<div class="ev"><span class="evi">${ico('pl-' + PLACES[it.place].id)}</span><span class="evp">${PLACES[it.place].ko}</span><span class="evd">${DAYS[it.day]}${r.time ? `<small>${TIMES[it.time]}</small>` : ''}</span></div>`)
    .join('')}</div>`
  c.refit = null
  setPhase('show', '기억하기 — 약속 장소와 요일')
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  setPhase('answer', '맞히기 — 약속은 언제였나요?')
  const ask = () => {
    const q = c.run.pos
    const it = r.items[r.order[q]]
    const pl = PLACES[it.place].ko
    $('p-card').innerHTML = `<div class="qi mint">${ico('pl-' + PLACES[it.place].id)}</div><div><h3><em>${pl}</em> 약속은<br>언제였나요?</h3><p>${q + 1}번째 · 모두 ${n}개</p></div>`
    $('p-board').innerHTML = `<div class="ask"><div class="evbig">${ico('pl-' + PLACES[it.place].id)}<b>${pl}</b></div><div class="opts ${r.time ? 'wide' : ''}">${r.options[q]
      .map((code, i) => `<button type="button" class="opt" data-v="${i}">${apptText(code, r.time)}</button>`)
      .join('')}</div></div>`
    $('p-foot').innerHTML = `<div class="seq">${r.order.map((_, k) => `<i class="${k < q ? 'ok' : k === q ? 'on' : ''}"></i>`).join('')}</div>`
  }
  await multiChoice(c, r.order.length, ask, (q) => {
    const it = r.items[r.order[q]]
    return `${PLACES[it.place].ko}${josa(PLACES[it.place].ko, '은', '는')} ${DAYS[it.day]}${r.time ? ' ' + TIMES[it.time] : ''}`
  }, (ok) => (ok ? '약속을 모두 기억했어요!' : '약속은 장소와 요일을 한 문장으로 외우면 쉬워요'))
}

/** shared 4-choice question loop for 얼굴과 이름 / 약속 */
async function multiChoice(c: Ctx, total: number, ask: () => void, answerText: (q: number) => string, endMsg: (ok: boolean) => string) {
  ask()
  startAnswer(c)
  $('p-board').onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused) return
    const q = c.run.pos
    const ev = c.run.input(Number(b.dataset.v))
    if (!ev) return
    c.accepting = false
    if (ev.type === 'ok') {
      b.classList.add('ok')
      b.insertAdjacentHTML('beforeend', `<span class="ck">${ico('i-check')}</span>`)
      good(c)
    } else {
      c.roundOk = false
      b.classList.add('no')
      $('p-board').querySelector<HTMLElement>(`[data-v="${ev.expect}"]`)?.classList.add('ans')
      setPhase('no', answerText(q))
      bad()
    }
    gainFx(c, ev.points, ev.heartLost)
    if (ev.done) {
      await sleep(ev.type === 'ok' ? 500 : 1100)
      if (c.ended) return
      return roundDone(c, c.roundOk, endMsg(c.roundOk))
    }
    await sleep(ev.type === 'ok' ? 650 : 1500)
    if (c.ended) return
    setPhase('answer', '맞히기 — 다음 문제')
    ask()
    c.accepting = true
  }
  void total
}

/* ================================================================ 무엇이 바뀌었나 */
const roomHtml = (r: R<'change'>, cells: number[]) =>
  `<div class="room"><div class="lgrid" style="grid-template-columns:repeat(${r.cols},var(--cell))">${cells
    .map((o, i) => `<button type="button" class="lc" data-v="${i}" aria-label="${i + 1}번 자리">${o >= 0 ? item(LIVING_ITEMS[o]) : ''}</button>`)
    .join('')}</div></div>`
export async function change(c: Ctx, r: R<'change'>) {
  const objects = r.before.filter((x) => x >= 0).length
  $('p-card').innerHTML = `<div class="qi">${ico('p-sofa')}</div><div><h3>거실의 물건 <em>${objects}개</em>를<br>잘 봐 두세요</h3><p>잠시 뒤 <b>한 곳</b>이 바뀌어요</p></div>`
  $('p-board').innerHTML = roomHtml(r, r.before)
  c.refit = () => fit(r.cols, r.rows, { padX: 26, padY: 26, gap: 8, max: 96 })
  c.refit()
  setPhase('show', '기억하기 — 물건과 자리')
  timerBar(r.showMs)
  await waitP(c, r.showMs)
  $('p-board').querySelector('.room')!.classList.add('curtain')
  $('p-foot').innerHTML = `<p class="span">커튼을 걷는 중…</p>`
  await waitP(c, CHANGE_BLANK_MS)
  $('p-board').innerHTML = roomHtml(r, r.after)
  c.refit()
  setPhase('answer', '찾기 — 바뀐 자리를 누르세요')
  $('p-card').innerHTML = `<div class="qi">${ico('p-sofa')}</div><div><h3>무엇이 <em>바뀌었나요</em>?</h3><p>새로 생기거나, 없어지거나, 다른 물건으로 바뀐 <b>한 자리</b>를 누르세요</p></div>`
  $('p-foot').innerHTML = `<p class="span">바뀐 곳은 <b>1곳</b></p>`
  startAnswer(c)
  $('p-board').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]')
    if (!b || !c.accepting || c.paused) return
    const ev = c.run.input(Number(b.dataset.v))
    if (!ev) return
    const t = cellEl(r.target)
    const was = r.before[r.target] >= 0 ? `<span class="was">${item(LIVING_ITEMS[r.before[r.target]])}</span>` : ''
    const what = r.ctype === 'new' ? '새로 생긴 물건' : r.ctype === 'gone' ? '없어진 물건' : '다른 물건으로 바뀐 자리'
    if (ev.type === 'roundOk') {
      t.classList.add('hit')
      t.insertAdjacentHTML('beforeend', was)
      good(c)
      gainFx(c, ev.points)
      return roundDone(c, true, `정답! ${what}이에요`)
    }
    b.classList.add('miss')
    t.classList.add('reveal')
    t.insertAdjacentHTML('beforeend', was)
    bad()
    gainFx(c, ev.points, ev.heartLost)
    roundDone(c, false, `진한 테두리 자리가 ${what}이에요`)
  }
  void secs
}
