/**
 * BRAIN TOUCH : 숨은그림 — play screen.
 *  틀린그림: 두 그림(위·아래 또는 왼쪽·오른쪽)에서 다른 곳 5곳 찾기
 *  숨은그림: 한 그림에서 아래 목록의 물건 8개 찾기
 *  두 손가락 / + − 버튼으로 크게 보기, 끌어서 옮기기. 틀린 곳을 누르면 하트 1개.
 */
import { api, ApiError } from '../net'
import { showRewards } from '../rewards'
import { kvGet, kvSet } from '../storage'
import { exitButton, exitRow, openExitDialog, closeExitDialog, exitOpen } from '../shell'
import {
  HEARTS,
  HIDDEN_ENGINE_VERSION,
  HINTS,
  HIT_MIN_R,
  IMG_H,
  IMG_W,
  KK_R,
  MODE_KO,
  PAR_SEC,
  STAGE_COUNT,
  HiddenRun,
  modeOf,
  needOf,
  sceneNoOf,
  type HiddenMetrics,
  type Mode,
  type SceneData,
  type Target,
} from '../../src/hidden/engine'
import { I, XMARK, heart, magnifier, puffer, star, stars } from './art'
import { $, S, closeOverlay, esc, fmt, haptics, img, isOpen, openOverlay, sceneOf, sfx, show, sleep, stageOf, toast } from './state'

const AR = IMG_W / IMG_H
const ZMAX = 3

interface Ctx {
  n: number
  mode: Mode
  scene: SceneData
  run: HiddenRun
  sessionId: string | null
  ranked: boolean
  started: boolean
  ended: boolean
  paused: boolean
  t0: number
  pausedMs: number
  pauseAt: number
  timer: number
  pw: number
  ph: number
  z: number
  ox: number
  oy: number
  msgT: number
}
let ctx: Ctx | null = null

const elapsed = (c: Ctx) => (c.paused ? c.pauseAt : performance.now()) - c.t0 - c.pausedMs
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
export const stageLabel = (n: number) => `${sceneNoOf(n)}-${n % 2 === 1 ? 1 : 2}`

/* ================================================================ stage intro */
export function openStage(n: number) {
  const scene = sceneOf(sceneNoOf(n))
  if (!scene) return toast('그림을 불러오는 중이에요. 잠시 후 다시 눌러 주세요.')
  if (!isOpen(n)) {
    toast(n % 2 === 0 ? '먼저 같은 그림의 틀린그림을 끝내 주세요' : '앞 단계를 먼저 끝내 주세요')
    return
  }
  const mode = modeOf(n)
  const st = stageOf(n)
  const rules =
    mode === 'diff'
      ? `<div class="rule"><span class="ri">${I.diff}</span><span>위아래 두 그림에서 <b>다른 곳 5곳</b>을 찾아 누르세요. 어느 그림을 눌러도 돼요.</span></div>`
      : `<div class="rule"><span class="ri" style="background:var(--sky)">${I.find}</span><span>아래 목록의 <b>물건 8개</b>를 그림에서 찾아 누르세요.</span></div>`
  openOverlay(`<div class="card modal" id="stage-modal">
      <button class="x" type="button" data-close aria-label="닫기">${I.x}</button>
      <p class="m-sub">${scene.chapter}장 ${esc(scene.chapterName)} · ${stageLabel(n)} 단계</p>
      <h2 class="m-title">${esc(scene.title)}</h2>
      <div class="m-pic"><img src="${img(scene.thumb || scene.a)}" alt=""></div>
      ${rules}
      <div class="rule"><span class="ri" style="background:#FFD84D;padding:2px">${puffer(36, 'wink')}</span><span>그림 속에 <b>까꿍이</b>도 숨어 있어요. 찾으면 보너스 150점!</span></div>
      <div class="rule"><span class="ri" style="background:var(--red)">${I.heart}</span><span>엉뚱한 곳을 누르면 하트가 줄어요 (${HEARTS}개). 시간 제한은 없어요.</span></div>
      ${st?.plays ? `<p class="note">최고 ${fmt(st.best)}점 · ${stars(st.stars, 16)}</p>` : ''}
      <div class="btns sticky"><button class="fb grn big" type="button" id="btn-start" data-snd="start">${I.play}찾기 시작</button></div>
    </div>`)
  $('btn-start').addEventListener('click', () => begin(n))
}

/* ================================================================ begin */
export async function begin(n: number) {
  closeOverlay()
  const scene = sceneOf(sceneNoOf(n))!
  const mode = modeOf(n)
  let sessionId: string | null = null
  let ranked = false
  if (S.token && navigator.onLine) {
    try {
      const r = await api<{ sessionId: string }>('/hidden/sessions', { body: { stage: n } })
      sessionId = r.sessionId
      ranked = true
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        toast('앞 단계를 먼저 끝내 주세요')
        return
      }
    }
  }
  const c: Ctx = {
    n, mode, scene, run: new HiddenRun(scene, mode), sessionId, ranked,
    started: false, ended: false, paused: false, t0: 0, pausedMs: 0, pauseAt: 0, timer: 0,
    pw: 0, ph: 0, z: 1, ox: 0, oy: 0, msgT: 0,
  }
  if (ctx) stopGame(ctx)
  ctx = c
  renderPlay(c)
  show('play')
  layout(c)
  // 그림을 다 받은 뒤 시간 시작
  try {
    await Promise.all([...$('scr-play').querySelectorAll<HTMLImageElement>('.pic-in img')].map((im) => (im.complete ? Promise.resolve() : im.decode().catch(() => {}))))
  } catch { /* ignore */ }
  if (ctx !== c || c.ended) return
  layout(c)
  c.started = true
  c.t0 = performance.now()
  c.timer = window.setInterval(() => tick(c), 500)
  if (exitOpen()) {
    c.paused = true
    c.pauseAt = performance.now()
  }
  say(c, mode === 'diff' ? '다른 곳 5곳을 찾아보세요!' : '물건 8개를 찾아보세요!')
}

/* ================================================================ render */
function picHtml(c: Ctx, which: 'a' | 'b') {
  const s = c.scene
  const kw = ((KK_R * 2.2) / IMG_W) * 100
  const kh = ((KK_R * 2.2) / IMG_H) * 100
  const tag = c.mode === 'diff' ? `<span class="tag">${which === 'a' ? '처음 그림' : '바뀐 그림'}</span>` : ''
  return `<div class="pic" data-pic="${which}">${tag}<div class="pic-in">
      <img src="${img(which === 'a' ? s.a : s.b)}" alt="${which === 'a' ? esc(s.title) : ''}" draggable="false">
      <span class="kkz" style="left:${s.kk.x * 100}%;top:${s.kk.y * 100}%;width:${kw}%;height:${kh}%">${puffer(68, 'happy')}</span>
    </div></div>`
}
function renderPlay(c: Ctx) {
  const need = c.run.need
  const bottom =
    c.mode === 'diff'
      ? `<div class="prog" id="p-prog">${Array.from({ length: need }, () => '<span class="dot"></span>').join('')}<span class="cnt" id="p-cnt">0/${need}</span></div>`
      : `<div class="prog"><span class="cnt" id="p-cnt">0/${need}</span></div>`
  $('scr-play').innerHTML = `
    <div class="ptop">
      ${exitButton('btn-pause')}
      <div class="plabel"><b><span class="md ${c.mode}">${MODE_KO[c.mode]}</span>${stageLabel(c.n)} · <span id="p-score">0</span>점</b><small>${esc(c.scene.title)}</small></div>
      <div class="hearts" id="p-hearts" aria-label="하트"></div>
      <span class="ptime" id="p-time">0:00</span>
    </div>
    <div id="p-area"><div class="pics ${c.mode === 'diff' ? '' : 'col'}" id="p-pics">${picHtml(c, 'a')}${c.mode === 'diff' ? picHtml(c, 'b') : ''}</div></div>
    <div class="pbot">
      <div class="ptools">
        <button class="fb yel" type="button" id="btn-hint" aria-label="힌트">${I.bulb}힌트 <span class="n" id="p-hints">${HINTS}</span></button>
        <button class="fb" type="button" id="btn-zin" aria-label="크게 보기">${I.zin}</button>
        <button class="fb" type="button" id="btn-zout" aria-label="작게 보기">${I.zout}</button>
        ${bottom}
      </div>
      ${c.mode === 'find' ? `<div class="items" id="p-items">${c.run.targets.slice(0, need).map((t, i) => `<div class="it" data-i="${i}"><img src="${img(t.thumb || '')}" alt=""><span>${esc(t.name)}</span></div>`).join('')}</div>` : ''}
    </div>`
  $('btn-pause').addEventListener('click', () => pause())
  $('btn-hint').addEventListener('click', () => hint(c))
  $('btn-zin').addEventListener('click', () => zoomBy(c, 1.5))
  $('btn-zout').addEventListener('click', () => zoomBy(c, 1 / 1.5))
  $('scr-play').querySelectorAll<HTMLElement>('.pic').forEach((el) => bindPic(c, el))
  updateHud(c)
}

function updateHud(c: Ctx) {
  const r = c.run
  $('p-hearts').innerHTML = Array.from({ length: HEARTS }, (_, i) => heart(i < r.hearts, 22)).join('')
  $('p-cnt').textContent = `${r.foundCount}/${r.need}`
  $('p-score').textContent = fmt(r.score - r.timeBonus)
  $('p-hints').textContent = String(r.hintsLeft)
  ;($('btn-hint') as HTMLButtonElement).disabled = r.hintsLeft <= 0 || r.finished
  $('scr-play').querySelectorAll<HTMLElement>('#p-prog .dot').forEach((d, i) => d.classList.toggle('on', i < r.foundCount))
}
function tick(c: Ctx) {
  if (c.ended || c.paused || !c.started) return
  const t = $('p-time')
  if (t) t.textContent = mmss(elapsed(c))
}
function say(c: Ctx, msg: string, ms = 1800) {
  const area = $('p-area')
  if (!area) return
  area.querySelector('.pmsg')?.remove()
  area.insertAdjacentHTML('beforeend', `<div class="pmsg">${msg}</div>`)
  clearTimeout(c.msgT)
  c.msgT = window.setTimeout(() => area.querySelector('.pmsg')?.remove(), ms)
}

/* ================================================================ layout + zoom */
function layout(c: Ctx) {
  const area = $('p-area')
  if (!area) return
  const W = area.clientWidth
  const H = area.clientHeight
  const gap = 8
  let w: number
  let col = true
  if (c.mode === 'diff') {
    const wCol = Math.min(W, ((H - gap) / 2) * AR)
    const wRow = Math.min((W - gap) / 2, H * AR)
    col = wCol >= wRow
    w = col ? wCol : wRow
  } else w = Math.min(W, H * AR)
  w = Math.max(80, Math.floor(w))
  const h = Math.floor(w / AR)
  $('p-pics').classList.toggle('col', col)
  $('scr-play').querySelectorAll<HTMLElement>('.pic').forEach((p) => {
    p.style.width = w + 'px'
    p.style.height = h + 'px'
  })
  if (c.pw && c.pw !== w) {
    const k = w / c.pw
    c.ox *= k
    c.oy *= k
  }
  c.pw = w
  c.ph = h
  applyZoom(c)
}
function clampPan(c: Ctx) {
  c.ox = Math.min(0, Math.max(c.pw - c.pw * c.z, c.ox))
  c.oy = Math.min(0, Math.max(c.ph - c.ph * c.z, c.oy))
}
function applyZoom(c: Ctx) {
  clampPan(c)
  $('scr-play').querySelectorAll<HTMLElement>('.pic-in').forEach((p) => (p.style.transform = `translate(${c.ox}px,${c.oy}px) scale(${c.z})`))
  const zi = $('btn-zin') as HTMLButtonElement | null
  const zo = $('btn-zout') as HTMLButtonElement | null
  if (zi) zi.disabled = c.z >= ZMAX - 0.01
  if (zo) zo.disabled = c.z <= 1.01
}
/** zoom keeping picture point under (px,py) fixed; default = centre of the picture */
function zoomAt(c: Ctx, z: number, px = c.pw / 2, py = c.ph / 2) {
  const nz = Math.min(ZMAX, Math.max(1, z))
  const ix = (px - c.ox) / c.z
  const iy = (py - c.oy) / c.z
  c.z = nz
  c.ox = px - ix * nz
  c.oy = py - iy * nz
  applyZoom(c)
}
const zoomBy = (c: Ctx, k: number) => zoomAt(c, c.z * k)

function bindPic(c: Ctx, el: HTMLElement) {
  const pts = new Map<number, { x: number; y: number }>()
  let start: { x: number; y: number; ox: number; oy: number; moved: boolean } | null = null
  let pinch: { d: number; z: number; mx: number; my: number } | null = null
  const pos = (e: PointerEvent) => {
    const r = el.getBoundingClientRect()
    return { x: e.clientX - r.left - el.clientLeft, y: e.clientY - r.top - el.clientTop }
  }
  const two = () => {
    const [a, b] = [...pts.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
  }
  el.addEventListener('pointerdown', (e) => {
    if (!c.started || c.ended || c.paused) return
    try { el.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    const p = pos(e)
    pts.set(e.pointerId, p)
    if (pts.size === 1) start = { ...p, ox: c.ox, oy: c.oy, moved: false }
    else if (pts.size === 2) {
      const t = two()
      pinch = { d: t.d, z: c.z, mx: t.mx, my: t.my }
      if (start) start.moved = true
    }
  })
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return
    pts.set(e.pointerId, pos(e))
    if (pinch && pts.size >= 2) {
      const t = two()
      zoomAt(c, (pinch.z * t.d) / pinch.d, t.mx, t.my)
      return
    }
    if (!start) return
    const p = pos(e)
    const dx = p.x - start.x
    const dy = p.y - start.y
    if (!start.moved && Math.hypot(dx, dy) > 12) start.moved = true
    if (start.moved && c.z > 1) {
      c.ox = start.ox + dx
      c.oy = start.oy + dy
      applyZoom(c)
    }
  })
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return
    const p = pos(e)
    pts.delete(e.pointerId)
    if (pts.size === 0) {
      if (start && !start.moved && !pinch && e.type === 'pointerup') tap(c, el, p.x, p.y)
      start = null
      pinch = null
    } else if (pts.size === 1) {
      const [q] = [...pts.values()]
      pinch = null
      start = { ...q, ox: c.ox, oy: c.oy, moved: true }
    }
  }
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('wheel', (e) => {
    if (!c.started || c.ended || c.paused) return
    e.preventDefault()
    const p = { x: e.offsetX, y: e.offsetY }
    zoomAt(c, c.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), p.x, p.y)
  }, { passive: false })
}

/* ================================================================ tap / hint */
function markOk(c: Ctx, t: Target | null, cls = 'ok') {
  const s = c.scene
  const cx = t ? t.cx : s.kk.x
  const cy = t ? t.cy : s.kk.y
  const rx = t ? Math.max(t.rx * IMG_W, HIT_MIN_R * 0.7) + 10 : KK_R + 10
  const ry = t ? Math.max(t.ry * IMG_H, HIT_MIN_R * 0.7) + 10 : KK_R + 10
  const style = `left:${cx * 100}%;top:${cy * 100}%;width:${((rx * 2) / IMG_W) * 100}%;height:${((ry * 2) / IMG_H) * 100}%`
  const nodes: HTMLElement[] = []
  $('scr-play').querySelectorAll<HTMLElement>('.pic-in').forEach((p) => {
    p.insertAdjacentHTML('beforeend', `<span class="mk ${cls}" style="${style}"></span>`)
    nodes.push(p.lastElementChild as HTMLElement)
  })
  return nodes
}
function tap(c: Ctx, el: HTMLElement, px: number, py: number) {
  if (!c.started || c.ended || c.paused) return
  const x = (px - c.ox) / (c.z * c.pw)
  const y = (py - c.oy) / (c.z * c.ph)
  if (x < 0 || x > 1 || y < 0 || y > 1) return
  const t = Math.max(c.run.lastT, Math.round(elapsed(c)))
  const r = c.run.apply([t, 0, Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000])
  if (!r) return
  if (r.kind === 'hit') {
    const tg = c.run.targets[r.idx]
    markOk(c, tg)
    sfx.correct(c.run.foundCount)
    haptics.fire('clear')
    $('scr-play').querySelectorAll('.mk.hint').forEach((m) => m.remove())
    if (c.mode === 'find') {
      const it = $('scr-play').querySelector<HTMLElement>(`.it[data-i="${r.idx}"]`)
      it?.classList.remove('flash')
      it?.classList.add('got')
    }
    say(c, `${esc(tg.name)} 찾았어요! ${c.run.foundCount}/${c.run.need}`, 1400)
  } else if (r.kind === 'kk') {
    markOk(c, null, 'ok kk')
    $('scr-play').querySelectorAll('.kkz').forEach((k) => k.classList.add('got'))
    sfx.fever()
    haptics.fire('combo')
    say(c, '까꿍! 까꿍이를 찾았어요 +150점', 2000)
  } else if (r.kind === 'dup') {
    say(c, '이미 찾은 곳이에요', 1000)
    sfx.tap()
  } else if (r.kind === 'miss') {
    el.insertAdjacentHTML('beforeend', `<span class="mk no" style="left:${px}px;top:${py}px">${XMARK}</span>`)
    const m = el.lastElementChild as HTMLElement
    setTimeout(() => m.remove(), 950)
    sfx.wrong()
    haptics.fire('deny')
    say(c, c.run.hearts > 0 ? `여기는 아니에요 · 하트 ${c.run.hearts}개 남음` : '하트를 모두 썼어요', 1400)
  }
  updateHud(c)
  if (c.run.finished) endGame(c)
}
function hint(c: Ctx) {
  if (!c.started || c.ended || c.paused || c.run.hintsLeft <= 0) return
  const t = Math.max(c.run.lastT, Math.round(elapsed(c)))
  const r = c.run.apply([t, 1])
  if (!r || r.kind !== 'hint') return
  c.z = 1
  c.ox = 0
  c.oy = 0
  applyZoom(c)
  $('scr-play').querySelectorAll('.mk.hint').forEach((m) => m.remove())
  const nodes = markOk(c, c.run.targets[r.idx], 'hint')
  setTimeout(() => nodes.forEach((n) => n.remove()), 3200)
  if (c.mode === 'find') $('scr-play').querySelector<HTMLElement>(`.it[data-i="${r.idx}"]`)?.classList.add('flash')
  say(c, c.mode === 'diff' ? '노란 동그라미 안을 잘 보세요' : `${esc(c.run.targets[r.idx].name)}은(는) 노란 동그라미 안에 있어요`, 2400)
  sfx.goal()
  updateHud(c)
}

/* ================================================================ pause / exit */
function pause() {
  const c = ctx
  if (!c || c.ended || c.paused || exitOpen()) return
  c.paused = true
  c.pauseAt = performance.now()
  const resume = () => {
    if (c.ended || !c.paused) return
    if (c.started) c.pausedMs += performance.now() - c.pauseAt
    c.paused = false
  }
  openExitDialog({
    info: `${stageLabel(c.n)} 단계 ${MODE_KO[c.mode]} · ${c.run.foundCount}/${c.run.need} 찾음`,
    note: '시간이 멈춰 있어요. 천천히 고르세요.',
    warn: c.ranked && c.run.events.length ? '지금 나가면 이번 판은 기록되지 않아요' : undefined,
    onResume: resume,
    restart: { run: () => { stopGame(c); openStage(c.n) } },
    map: { label: '그림 지도로', icon: 'map', run: () => { stopGame(c); S.nav('map') } },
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
window.addEventListener('resize', () => {
  if (ctx && !ctx.ended && $('scr-play').classList.contains('on')) layout(ctx)
})
function stopGame(c: Ctx) {
  closeExitDialog()
  c.ended = true
  clearInterval(c.timer)
  clearTimeout(c.msgT)
  if (ctx === c) ctx = null
}

/* ================================================================ finish */
interface QueueItem { sessionId: string; events: number[][]; score: number; engineVersion: string; tries: number }
const QKEY = 'hiddenQueue'
export async function flushHiddenQueue() {
  if (!S.token || !navigator.onLine) return
  const q = (await kvGet<QueueItem[]>(QKEY)) || []
  if (!q.length) return
  const keep: QueueItem[] = []
  for (const it of q) {
    try {
      await api(`/hidden/sessions/${it.sessionId}/submit`, { body: { events: it.events, score: it.score, engineVersion: it.engineVersion }, timeout: 15000 })
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) continue
      if (++it.tries < 30) keep.push(it)
    }
  }
  await kvSet(QKEY, keep)
}

async function endGame(c: Ctx) {
  if (c.ended) return
  c.ended = true
  clearInterval(c.timer)
  const won = c.run.cleared
  if (won) sfx.clear()
  else {
    sfx.fail()
    c.z = 1
    c.ox = 0
    c.oy = 0
    applyZoom(c)
    c.run.targets.forEach((t, i) => { if (!c.run.found[i]) markOk(c, t, 'rev') })
  }
  $('p-area').insertAdjacentHTML('beforeend', `<div class="endban"><span>${won ? '모두 찾았어요!' : '아쉬워요!'}</span></div>`)
  await sleep(won ? 1400 : 2200)
  stopGame(c)
  const local = { score: c.run.score, stars: c.run.stars, cleared: won, metrics: c.run.metrics() }
  let server: any = null
  let note = ''
  if (c.ranked && c.sessionId) {
    $('scr-result').innerHTML = '<div class="loading"><span class="spinner"></span></div>'
    show('result')
    const body = { events: c.run.events, score: c.run.score, engineVersion: HIDDEN_ENGINE_VERSION }
    try {
      server = await api(`/hidden/sessions/${c.sessionId}/submit`, { body, timeout: 12000 })
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) note = '기록 검증에 실패해 저장되지 않았어요.'
      else if (e instanceof ApiError && e.status < 500 && e.status !== 429) note = '기록을 저장하지 못했어요.'
      else {
        note = '인터넷 연결이 불안정해요 · 연결되면 기록이 자동 저장돼요.'
        const q = (await kvGet<QueueItem[]>(QKEY)) || []
        q.push({ sessionId: c.sessionId, ...body, tries: 0 })
        await kvSet(QKEY, q)
      }
    }
  } else note = '인터넷 연결이 없어 이번 판은 기록되지 않았어요.'
  renderResult(c, local, server, note)
  S.refresh().catch(() => {})
}

/* ================================================================ result */
function renderResult(c: Ctx, local: { score: number; stars: number; cleared: boolean; metrics: HiddenMetrics }, server: any, note: string) {
  const ok = !!server && server.status === 'verified' && !server.duplicate
  const score = ok ? server.score : local.score
  const st = ok ? server.stars : local.stars
  const cleared = ok ? server.cleared : local.cleared
  const m: HiddenMetrics = ok ? server.metrics : local.metrics
  const n = c.n
  const next = n < STAGE_COUNT ? n + 1 : null
  const nextOpen = ok ? !!server.next?.unlocked : !!(next && cleared)
  const nextScene = next ? sceneOf(sceneNoOf(next)) : null
  const tips: string[] = []
  if (cleared && st < 3) {
    if (m.hints > 0) tips.push('힌트 없이')
    if (m.wrong > 1) tips.push('틀린 터치 1번 이하로')
    if (m.sec > PAR_SEC[c.mode]) tips.push(`${Math.floor(PAR_SEC[c.mode] / 60)}분 ${PAR_SEC[c.mode] % 60 ? (PAR_SEC[c.mode] % 60) + '초 ' : ''}안에`)
  }
  const unlock =
    ok && server.firstClear && next && nextScene
      ? `<div class="unlock"><span style="font-size:26px">🔓</span><div><b>${stageLabel(next)} 단계가 열렸어요</b><small>${MODE_KO[modeOf(next)]} · ${esc(nextScene.title)}</small></div></div>`
      : ''
  $('scr-result').innerHTML = `
    <div class="scroll res-scroll">
      <div class="rtitle ${cleared ? 'win' : ''}">${cleared ? '참 잘했어요!' : '조금만 더!'}</div>
      <p class="m-sub">${esc(c.scene.title)} · ${stageLabel(n)} 단계 ${MODE_KO[c.mode]}</p>
      <div class="bigstars" id="res-stars">${[0, 1, 2].map((i) => `<span style="animation-delay:${0.15 + i * 0.2}s">${star(i < st, i === 1 ? 76 : 62)}</span>`).join('')}</div>
      <div class="rscore" id="res-score">${fmt(score)}<small>점</small></div>
      ${ok && server.isBest && server.prevBest > 0 ? `<p class="rnote">최고 기록! 지난 최고 ${fmt(server.prevBest)}점</p>` : ''}
      <div class="rgrid">
        <div><small>찾은 곳</small><b>${m.found}<span>/${m.need}</span></b></div>
        <div><small>걸린 시간</small><b>${mmss(m.sec * 1000)}</b></div>
        <div><small>틀린 터치</small><b>${m.wrong}<span>번</span></b></div>
        <div><small>힌트</small><b>${m.hints}<span>번</span></b></div>
        <div><small>까꿍이</small><b>${m.kk ? '찾음' : '-'}</b></div>
        <div><small>경험치</small><b>${ok ? '+' + server.xp : '-'}</b></div>
      </div>
      ${tips.length ? `<p class="rnote">별 3개 조건: ${tips.join(', ')} 찾기</p>` : ''}
      ${!cleared ? `<p class="rnote">파란 점선이 못 찾은 곳이었어요. 다시 해 보세요!</p>` : ''}
      ${unlock}
      ${note ? `<p class="rnote">${note}</p>` : ''}
    </div>
    <div class="res-foot">
      ${cleared && next && nextOpen ? `<button class="fb grn big" type="button" id="btn-next" data-snd="start">${I.play}다음: ${MODE_KO[modeOf(next)]} ${stageLabel(next)}</button>` : `<button class="fb org big" type="button" id="btn-retry" data-snd="start">${I.redo}다시 하기</button>`}
      ${cleared && next && nextOpen ? `<button class="fb" type="button" id="btn-retry">${I.redo}이 단계 다시 하기</button>` : ''}
      ${exitRow([{ id: 'btn-res-map', label: '그림 지도' }])}
    </div>`
  $('btn-retry')?.addEventListener('click', () => openStage(n))
  $('btn-next')?.addEventListener('click', () => openStage(next!))
  $('btn-res-map').addEventListener('click', () => S.nav('map'))
  show('result')
  if (server && server.status === 'verified' && !server.duplicate && server.rewards?.length) setTimeout(() => void showRewards(server.rewards), 1000)
  for (let i = 0; i < st; i++) setTimeout(() => sfx.star(i), 250 + i * 200)
}

/* ================================================================ test hooks */
export function debugState() {
  const c = ctx
  if (!c) return null
  const pics = [...$('scr-play').querySelectorAll<HTMLElement>('.pic')].map((p) => {
    const r = p.getBoundingClientRect()
    return { x: r.left + p.clientLeft, y: r.top + p.clientTop, w: c.pw, h: c.ph }
  })
  return {
    stage: c.n, mode: c.mode, started: c.started, ended: c.ended, paused: c.paused, ranked: c.ranked,
    found: c.run.foundCount, need: c.run.need, hearts: c.run.hearts, hints: c.run.hintsLeft, kk: c.run.kk, score: c.run.score,
    z: c.z, ox: c.ox, oy: c.oy, pics,
    targets: c.run.targets.map((t, i) => ({ cx: t.cx, cy: t.cy, found: c.run.found[i] })),
    kkPos: c.scene.kk, needOf: needOf(c.mode),
  }
}
export { magnifier }
