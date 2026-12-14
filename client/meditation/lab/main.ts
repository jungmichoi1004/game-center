/**
 * 포켓명상 카메라 실험 화면 (직원용 실험 · 점수/보상/저장/전송 없음)
 * 주소: /games/meditation/lab   (?design=mirror|gauge|calm  ?program=box|bhramari|breathing_478  ?mock=1[&auto=1])
 */
import { PROGRAM_ORDER, PROGRAMS, programById, type Program } from '../../../src/meditation/programs'
import { QUALITY_TEXT, detrend } from '../../../src/meditation/signals'
import { Lab, startCamera, startMock, type Frame, type Metrics, type Source } from './engine'

type Design = 'mirror' | 'gauge' | 'calm'
const DESIGNS: { id: Design; name: string; sub: string }[] = [
  { id: 'mirror', name: '거울', sub: '얼굴 위에 동그라미' },
  { id: 'gauge', name: '계기판', sub: '그래프로 자세히' },
  { id: 'calm', name: '고요', sub: '숨만 크게' },
]
const q = new URLSearchParams(location.search)
let design: Design = (['mirror', 'gauge', 'calm'] as const).find((d) => d === q.get('design')) ?? 'mirror'
let prog: Program = programById(q.get('program')) ?? PROGRAMS[0]
const MOCK = q.get('mock') === '1'
let lab = new Lab(prog)
let src: Source | null = null
let busy = false
let status = ''
let error = ''

const root = document.getElementById('lab')!
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

function shell() {
  root.innerHTML = `
  <header class="lb-top"><a class="lb-back" href="/games/meditation">‹ 포켓명상</a><b class="lb-ttl">카메라 실험</b><span class="lb-flag">직원용</span></header>
  <nav class="lb-tabs" id="lb-tabs" aria-label="화면 모양">${DESIGNS.map((d) => `<button type="button" class="lb-tab" data-d="${d.id}"><b>${d.name}</b><i>${d.sub}</i></button>`).join('')}</nav>
  <main id="lb-main" class="lb-main">
    <section class="lb-stage" id="lb-stage" aria-label="숨 안내">
      <div class="lb-cam" id="lb-cam"><video id="lb-video" playsinline muted autoplay></video>
        <div class="lb-ph" id="lb-ph"><svg viewBox="0 0 120 150" aria-hidden="true"><ellipse cx="60" cy="72" rx="38" ry="48"/><path d="M14 150c4-30 24-40 46-40s42 10 46 40"/></svg><p id="lb-phtxt">카메라를 켜면<br>여기에 보여요</p></div>
        <div class="lb-ring" id="lb-ring"></div>
      </div>
      <div class="lb-orbwrap"><div class="lb-orb" id="lb-orb"></div></div>
      <div class="lb-phase" id="lb-phase">준비</div>
      <div class="lb-sub" id="lb-sub">${prog.name}</div>
    </section>
    <section class="lb-soft" id="lb-soft" role="status" aria-live="polite">카메라를 켜면 시작해요</section>
    <section class="lb-gauge" id="lb-gauge" aria-label="신호 자세히">
      <canvas id="lb-graph" width="640" height="220"></canvas>
      <p class="lb-legend"><span class="c0">숨 안내</span><span class="c1">끄덕임</span><span class="c2">위아래</span><span class="c3">얼굴 크기</span></p>
      <div class="lb-cards" id="lb-cards"></div>
      <p class="lb-note">숫자는 실험용이에요. 실제 게임에서는 숫자·점수 없이 부드러운 한 줄 말만 보여요. 「+」는 들이쉴 때 값이 커지는 쪽, 「−」는 반대예요.</p>
    </section>
  </main>
  <footer class="lb-foot">
    <div class="lb-progs" id="lb-progs" role="group" aria-label="호흡 고르기">${PROGRAM_ORDER.map((id) => programById(id)!).map((p) => `<button type="button" class="lb-prog" data-p="${p.id}">${p.name}</button>`).join('')}</div>
    <div class="lb-btns"><button type="button" class="lb-go" id="lb-go">카메라 켜기</button>${MOCK ? '<button type="button" class="lb-mock" id="lb-mock">모의 신호</button>' : ''}</div>
    <p class="lb-status" id="lb-status" role="status" aria-live="polite"></p>
    <p class="lb-priv">카메라 영상은 이 폰 안에서만 쓰고, 저장하지 않고, 어디로도 보내지 않아요. 끄면 바로 꺼져요. 얼굴 읽는 도구(약 4MB)는 처음 켤 때 한 번 받아요.</p>
    <p class="lb-priv">의학적 진단·치료를 대신하지 않습니다.</p>
  </footer>`
  $('lb-tabs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-d]')
    if (b) setDesign(b.dataset.d as Design)
  })
  $('lb-progs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]')
    if (b) setProgram(b.dataset.p!)
  })
  $('lb-go').addEventListener('click', () => (src ? stop() : start(false)))
  document.getElementById('lb-mock')?.addEventListener('click', () => (src ? stop() : start(true)))
  setDesign(design)
  setProgram(prog.id)
}

function setDesign(d: Design) {
  design = d
  $('lb-main').className = 'lb-main d-' + d
  document.body.dataset.design = d
  document.querySelectorAll<HTMLElement>('.lb-tab').forEach((t) => t.classList.toggle('on', t.dataset.d === d))
  const url = new URL(location.href); url.searchParams.set('design', d); history.replaceState(null, '', url)
}
function setProgram(id: string) {
  prog = programById(id) ?? prog
  const keep = !!src
  const wasMock = src?.label === '모의 신호'
  if (keep) stop()
  lab = new Lab(prog)
  document.querySelectorAll<HTMLElement>('.lb-prog').forEach((b) => b.classList.toggle('on', b.dataset.p === prog.id))
  $('lb-sub').textContent = prog.name
  const url = new URL(location.href); url.searchParams.set('program', prog.id); history.replaceState(null, '', url)
  if (keep) start(wasMock)
}

function onFrame(f: Frame) { lab.push(f) }

async function start(mock: boolean) {
  if (busy || src) return
  busy = true; error = ''
  $('lb-go').setAttribute('disabled', '')
  try {
    lab = new Lab(prog)
    const video = $<HTMLVideoElement>('lb-video')
    src = mock ? startMock(lab, onFrame) : await startCamera(video, lab, onFrame, (s) => { status = s; paint() })
    document.body.classList.add('cam-on')
    document.body.classList.toggle('is-mock', mock)
    $('lb-phtxt').innerHTML = mock ? '모의 신호예요<br>(실제 얼굴 아님)' : '얼굴을 찾고 있어요'
  } catch (e) {
    const name = (e as Error)?.name
    error = name === 'NotAllowedError' ? '카메라 사용을 허락해 주셔야 해요. 주소창 옆 설정에서 카메라를 「허용」으로 바꿔 주세요'
      : name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요'
      : (e as Error)?.message || '카메라를 켜지 못했어요'
    src = null
  } finally {
    busy = false; status = ''
    $('lb-go').removeAttribute('disabled')
    paint()
  }
}
function stop() {
  try { src?.stop() } catch { /* ignore */ }
  src = null
  document.body.classList.remove('cam-on', 'is-mock')
  status = ''
  paint()
}

/* ------------------------------------------------------------------ 그리기 */
function paint() {
  $('lb-go').textContent = src ? '카메라 끄기' : '카메라 켜기'
  $('lb-go').classList.toggle('off', !!src)
  const m = document.getElementById('lb-mock'); if (m) m.textContent = src ? '끄기' : '모의 신호'
  $('lb-status').textContent = error || status
  $('lb-status').classList.toggle('err', !!error)
}

const last: Record<string, string> = {}
function setTxt(id: string, v: string) { if (last[id] !== v) { last[id] = v; $(id).textContent = v } }

function frame() {
  requestAnimationFrame(frame)
  const now = Date.now()
  const { g, ph } = lab.guideAt(now)
  const sc = 0.55 + 0.45 * g
  root.style.setProperty('--breath', g.toFixed(3))
  root.style.setProperty('--scale', sc.toFixed(3))
  setTxt('lb-phase', ph.phase.label)
  const left = Math.ceil(ph.left / 1000)
  setTxt('lb-sub', `${prog.name} · ${ph.phase.sub} · ${left}`)
}

const GCOL = ['#EAF4F8', '#6CD3F0', '#FFD66B', '#8CE8A8']
function drawGraph() {
  const cv = document.getElementById('lb-graph') as HTMLCanvasElement | null
  if (!cv || design !== 'gauge') return
  const cx = cv.getContext('2d')!
  const W = cv.width, H = cv.height
  cx.clearRect(0, 0, W, H)
  cx.fillStyle = 'rgba(255,255,255,.04)'; cx.fillRect(0, 0, W, H)
  const S = lab.S, n = S.t.length
  if (n < 5) return
  const now = Date.now(), span = 30_000
  const ts = S.t.v
  const dt = (ts[n - 1] - ts[0]) / (n - 1) || 66
  const win = Math.round((prog.cycle.reduce((a, x) => a + x.ms, 0) * 1.5) / dt)
  const series: [number[], number][] = [[S.guide.v, 0], [detrend(S.pitch.v, win), 1], [detrend(S.ny.v, win), 2], [detrend(S.size.v, win), 3]]
  series.forEach(([arr, ci]) => {
    let lo = Infinity, hi = -Infinity
    const vis: number[] = []
    for (let i = 0; i < n; i++) if (now - ts[i] <= span) { vis.push(i); lo = Math.min(lo, arr[i]); hi = Math.max(hi, arr[i]) }
    if (vis.length < 2) return
    const mid = (hi + lo) / 2, half = Math.max((hi - lo) / 2, ci === 0 ? 0.5 : 1e-6)
    cx.beginPath()
    vis.forEach((i, k) => {
      const x = W - ((now - ts[i]) / span) * W
      const y = H / 2 - ((arr[i] - mid) / half) * (H / 2 - 12)
      k ? cx.lineTo(x, y) : cx.moveTo(x, y)
    })
    cx.strokeStyle = GCOL[ci]; cx.lineWidth = ci === 0 ? 3 : 2; cx.globalAlpha = ci === 0 ? 1 : 0.9; cx.stroke(); cx.globalAlpha = 1
  })
}

const SH = { open: '열림 「아~」', pursed: '오므림 「후~」', closed: '닫힘' } as const
const ST = { still: '아주 고요', small: '조금 움직임', moving: '많이 움직임' } as const
const sgn = (r: number) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2)
const lag = (ms: number) => (Math.abs(ms) < 100 ? '바로' : ms > 0 ? `${(ms / 1000).toFixed(1)}초 늦게` : `${(-ms / 1000).toFixed(1)}초 빨리`)

function updateMetrics() {
  const m: Metrics = lab.compute(Date.now())
  const on = !!src
  const soft = !on ? (error ? '' : '카메라를 켜면 시작해요') : m.line
  setTxt('lb-soft', soft)
  document.body.dataset.quality = on ? m.quality : 'off'
  if (!on) { const c = document.getElementById('lb-cards'); if (c) c.innerHTML = ''; delete last.cards; return }
  if (m.quality === 'ok' || m.quality === 'moving') $('lb-phtxt').innerHTML = '&nbsp;'
  else if (!document.body.classList.contains('is-mock')) $('lb-phtxt').innerHTML = QUALITY_TEXT[m.quality]
  if (design !== 'gauge') return
  const card = (t: string, v: string, s: string, cls = '') => `<div class="lb-card ${cls}"><i>${t}</i><b>${v}</b><span>${s}</span></div>`
  const warm = m.secs < 12 || m.quality === 'noface'
  const html = [
    card('측정 상태', QUALITY_TEXT[m.quality].replace(/\. .*/, ''), `밝기 ${Math.round(m.luma)} · 초당 ${m.fps.toFixed(0)}번 · ${Math.round(m.secs)}초째`, m.quality === 'ok' ? 'good' : m.quality === 'starting' ? '' : 'warn'),
    card('숨 ↔ 끄덕임', warm ? '모으는 중' : sgn(m.rPitch), warm ? '12초 모이면 보여요' : lag(m.lagPitch)),
    card('숨 ↔ 얼굴 위아래', warm ? '모으는 중' : sgn(m.rY), warm ? '12초 모이면 보여요' : lag(m.lagY)),
    card('숨 ↔ 얼굴 크기', warm ? '모으는 중' : sgn(m.rSize), warm ? '12초 모이면 보여요' : lag(m.lagSize)),
    card('입 모양', SH[m.mouth], m.mouthMatch < 0 ? '이 호흡은 입을 따지지 않아요' : `안내와 맞음 ${Math.round(m.mouthMatch * 100)}% (20초)`),
    card('눈 깜빡임', `분당 ${m.blinkPerMin.toFixed(0)}번`, `지금까지 ${m.blinkTotal}번`),
    card('고요함', ST[m.stillness], `움직임 ${m.motion.toFixed(2)}/초`),
  ].join('')
  if (last.cards !== html) { last.cards = html; $('lb-cards').innerHTML = html }
}

shell()
requestAnimationFrame(frame)
setInterval(updateMetrics, 500)
setInterval(drawGraph, 100)
document.addEventListener('visibilitychange', () => { if (document.hidden && src) stop() })
addEventListener('pagehide', () => { if (src) stop() })
if (MOCK && q.get('auto') === '1') start(true)
// 시험용: 화면 값 읽기
;(window as any).__lab = { get metrics() { return lab.metrics }, get on() { return !!src }, design: () => design }
