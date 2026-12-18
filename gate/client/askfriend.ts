// v29 친구에게 묻기 — 지혜를 구합니다(원본 지시서 §38~40, §52)
//  · 공유(v37): 이미지로 공유(문제 그림에 QR·주소·불사의 문 소개) / 링크로 공유(친구는 따로 열리는 답 페이지 /q/<key>) / 답 페이지 보기 / 문자 / 링크 복사 / 카카오톡(키가 있을 때)
//  · 친구는 링크를 열어 로그인 없이 답을 보낸다(ask.html). 답은 서버를 거쳐 이 화면에 2초마다 모인다
//  · 경과 시간은 서버 시각으로 잰다 → 카카오톡으로 넘어가 있어도 시간은 계속 흐른다
//  · 친구 답을 자동으로 제출하지 않는다. 「다수 의견으로 도전」도 그 보기를 표시만 하고, 고르는 것은 수행자다
//  · 서버가 없는 미리보기에서는 가상의 친구 몇 명이 답한다(화면에 「미리보기」라고 밝힌다)
import { serverOn, askCreate, askTally, askClose, getMe } from './net'
import { type Shown } from './quiz'
import { assetUrl } from './assets'
import { WORLDS } from './worlds'
import { drawShareCard } from './sharecard'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const CIRCLED = ['①', '②', '③', '④', '⑤']
const POLL_MS = 2000

interface Cur {
  key: string; url: string; qid: string; demo: boolean
  createdAt: number; offset: number; deadline: number
  counts: number[]; seqs: { seq: number[]; n: number }[]; n: number; state: 'open' | 'closed'; ended: boolean
}
export interface AskDeps {
  shown: () => Shown | null
  toast: (t: string, ms?: number) => void
  world: () => number
  suggest: (pick: number[]) => void
  hint: () => void
  /** v30 지혜 경주 중이면 친구 답 받는 시간이 짧다(운영 설정, 처음 60초) */
  race?: () => boolean
}

function loadScript(src: string) {
  return new Promise<void>((res, rej) => { const s = document.createElement('script'); s.src = src; s.crossOrigin = 'anonymous'; s.onload = () => res(); s.onerror = () => rej(new Error('load')); document.head.appendChild(s) })
}
const KAKAO_SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js'
let kakaoReady: Promise<any> | null = null
function kakao(): Promise<any> | null {
  if (!__KAKAO_KEY__) return null
  kakaoReady ??= loadScript(KAKAO_SDK).then(() => { const K = (window as any).Kakao; if (!K.isInitialized()) K.init(__KAKAO_KEY__); return K }).catch(() => { kakaoReady = null; return null })
  return kakaoReady
}

const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }
const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function createAskFriend(d: AskDeps) {
  let cur: Cur | null = null
  let pollT = 0, tickT = 0, busy = false
  let demoT: number[] = []
  let card: HTMLCanvasElement | null = null

  const nick = () => getMe()?.nickname || '한 수행자'
  const gateName = () => (WORLDS[d.world() - 1] ?? WORLDS[0]).gate
  const shareText = () => `[불사의 문] 당신의 지혜가 필요합니다.\n${nick()}님이 「${gateName()}」 앞에서 기다리고 있습니다.\n링크를 열어 답을 보내 주세요. 앱 설치·가입 없이 바로 답할 수 있어요.`
  // v37 운영: 짧은 공유 페이지 주소 /q/<key> (서버가 문제 내용을 미리보기 글에 넣어 준다) · 미리보기: ask.html 에 문제를 담아서
  const pageUrl = (k: string, extra = '') => new URL(extra ? `ask.html?k=${encodeURIComponent(k)}${extra}` : `q/${encodeURIComponent(k)}`, location.href).href

  // ── 만들기 ──
  async function create(sh: Shown): Promise<Cur | null> {
    const base = { qid: sh.q.id, counts: sh.choices.map(() => 0), seqs: [], n: 0, state: 'open' as const, ended: false }
    if (serverOn) {
      const r = await askCreate({ qid: sh.q.id, version: sh.q.version, order: sh.order, world: d.world(), mode: d.race?.() ? 'race' : 'free' })
      if (!r) return null
      return { ...base, key: r.key, url: pageUrl(r.key), demo: false, createdAt: r.createdAt, offset: r.now - Date.now(), deadline: r.deadline }
    }
    // 미리보기: 문제를 링크에 담아 친구 페이지가 그대로 보여 줄 수 있게(답은 이 기기의 가상 친구가 보냄)
    const key = 'demo' + Math.random().toString(36).slice(2, 12)
    const q = sh.q, ans = sh.type === 'multi' || sh.type === 'order' ? sh.answers : [sh.answer]
    const payload = { text: q.q, type: sh.type, field: q.field, level: q.level, choices: sh.choices, nick: nick(), gate: gateName(), worldName: (WORLDS[d.world() - 1] ?? WORLDS[0]).name,
      answer: ans, explain: q.explain, why: q.why ? sh.order.map(i => q.why![i] ?? '') : null, refs: q.refs.map(r => r.t) }
    const t = Date.now()
    try { localStorage.setItem('gow.demoask.' + key, JSON.stringify({ payload, answers: {} })) } catch { /* */ }
    return { ...base, key, url: pageUrl(key, '&d=' + b64url(JSON.stringify(payload))), demo: true, createdAt: t, offset: 0, deadline: t + (d.race?.() ? 60e3 : 1800e3) }
  }
  /** 미리보기 가상 친구: 4~18초 사이에 3~5명이 답한다(대체로 맞게, 가끔 틀리게) */
  function demoFriends(c: Cur, sh: Shown) {
    const n = 3 + Math.floor(Math.random() * 3)
    for (let k = 0; k < n; k++) demoT.push(window.setTimeout(() => {
      if (cur !== c || c.ended) return
      const right = Math.random() < 0.65, m = sh.choices.length
      let pick: number[]
      if (sh.type === 'order') pick = right ? sh.answers.slice() : sh.answers.slice().sort(() => Math.random() - 0.5)
      else if (sh.type === 'multi') pick = right ? sh.answers.slice() : sh.choices.map((_, i) => i).filter(() => Math.random() < 0.5).slice(0, m - 1)
      else pick = [right ? sh.answer : (sh.answer + 1 + Math.floor(Math.random() * (m - 1))) % m]
      if (!pick.length) pick = [0]
      addVote(c, 'bot' + k, pick)
    }, 4000 + Math.random() * 14000))
  }
  function addVote(c: Cur, voter: string, pick: number[]) {
    const store = (() => { try { return JSON.parse(localStorage.getItem('gow.demoask.' + c.key) || 'null') } catch { return null } })() ?? { answers: {} }
    store.answers[voter] = pick
    try { localStorage.setItem('gow.demoask.' + c.key, JSON.stringify(store)) } catch { /* */ }
    void poll()
  }
  function demoTally(c: Cur) {
    let store: { answers: Record<string, number[]> } | null = null
    try { store = JSON.parse(localStorage.getItem('gow.demoask.' + c.key) || 'null') } catch { /* */ }
    const counts = c.counts.map(() => 0), seqm = new Map<string, number>()
    const all = Object.values(store?.answers ?? {})
    for (const p of all) { if (d.shown()?.type === 'order') seqm.set(p.join(','), (seqm.get(p.join(',')) ?? 0) + 1); else for (const i of p) counts[i] = (counts[i] ?? 0) + 1 }
    c.counts = counts; c.n = all.length
    c.seqs = [...seqm].map(([s, n]) => ({ seq: s.split(',').map(Number), n })).sort((a, b) => b.n - a.n).slice(0, 3)
  }

  // ── 받기 ──
  async function poll() {
    const c = cur; if (!c || c.ended || busy) return
    if (c.demo) { demoTally(c); paint(); return }
    busy = true
    try {
      const r = await askTally(c.key)
      if (!r || cur !== c || c.ended) return          // 그새 다른 물음으로 바뀌었으면 버린다
      c.counts = r.counts; c.seqs = (r as any).seqs ?? []; c.n = r.n; c.state = r.state; c.offset = r.now - Date.now(); c.deadline = r.deadline
    } finally { busy = false }
    paint()
  }
  function startLoops() {
    clearInterval(pollT); clearInterval(tickT)
    pollT = window.setInterval(() => void poll(), POLL_MS)
    tickT = window.setInterval(tick, 1000)
    tick()
  }
  function tick() {
    if (!cur) return
    const el = mmss(Date.now() + cur.offset - cur.createdAt)
    $('ask-time').textContent = `경과 시간 ${el}`
    $('ask-chip-time').textContent = el
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cur && !cur.ended) { tick(); void poll() } })
  window.addEventListener('storage', e => { if (cur?.demo && e.key === 'gow.demoask.' + cur.key) void poll() })

  // ── 그리기 ──
  /** 다수 의견: choice·ox → 가장 많은 보기 하나, multi → 절반 넘게 고른 보기들, order → 가장 많은 차례 */
  function majority(): number[] | null {
    const sh = d.shown(); if (!cur || !sh || !cur.n) return null
    if (sh.type === 'order') return cur.seqs[0]?.seq ?? null
    if (sh.type === 'multi') { const m = cur.counts.map((v, i) => [v, i]).filter(([v]) => v / cur!.n >= 0.5).map(([, i]) => i); return m.length ? m : null }
    let best = -1, bi = -1
    cur.counts.forEach((v, i) => { if (v > best) { best = v; bi = i } })
    return best > 0 ? [bi] : null
  }
  function paint() {
    const sh = d.shown()
    const live = !!cur && !!sh && cur.qid === sh.q.id && !cur.ended
    $('ask-chip').classList.toggle('hide', !live)
    document.querySelectorAll<HTMLElement>('#q-choices .fr').forEach(e => e.classList.add('hide'))
    if (!live || !cur || !sh) return
    $('ask-chip-n').textContent = `친구 ${cur.n}명`
    $('ask-n').textContent = `참여 인원 ${cur.n}명`
    const bars = $('ask-bars'); bars.innerHTML = ''
    if (sh.type === 'order') {
      if (!cur.seqs.length) bars.innerHTML = '<li class="empty">아직 답이 없습니다</li>'
      for (const s of cur.seqs) {
        const li = document.createElement('li'); li.className = 'seq'
        li.innerHTML = '<span></span><b></b>'
        li.querySelector('span')!.textContent = s.seq.map(i => CIRCLED[i] ?? i + 1).join(' → ')
        li.querySelector('b')!.textContent = `${Math.round(s.n / cur.n * 100)}% · ${s.n}명`
        li.addEventListener('click', () => { closeSheet(); d.suggest(s.seq) })
        bars.appendChild(li)
      }
    } else sh.choices.forEach((c, i) => {
      const v = cur!.counts[i] ?? 0, pct = cur!.n ? Math.round(v / cur!.n * 100) : 0
      const li = document.createElement('li')
      li.innerHTML = `<i>${sh.type === 'ox' ? (i ? 'X' : 'O') : CIRCLED[i]}</i><span class="t"></span><span class="bar"><s style="width:${pct}%"></s></span><b>${pct}%</b>`
      li.querySelector('.t')!.textContent = c
      li.title = `${v}명`
      li.addEventListener('click', () => { closeSheet(); d.suggest([i]) })
      bars.appendChild(li)
      const fr = document.querySelector<HTMLElement>(`#q-choices button[data-i="${i}"] .fr`)
      if (fr && v) { fr.textContent = `친구 ${v}`; fr.classList.remove('hide') }
    })
    $<HTMLButtonElement>('ask-major').disabled = !majority()
    $('ask-wait-title').textContent = cur.n ? '친구들이 지혜를 보태고 있습니다' : '친구들의 지혜를 기다리고 있습니다'
  }

  // ── 문제 그림(v37: 불사의 문 홍보지 겸 문제 카드 — QR·주소·게임 소개가 함께 들어간다) ──
  function drawCard(sh: Shown) {
    const w = WORLDS[d.world() - 1] ?? WORLDS[0]
    return drawShareCard({ nick: nick(), gate: w.gate, worldName: w.name, field: sh.q.field, q: sh.q.q, type: sh.type, choices: sh.choices, url: cur?.url ?? location.href })
  }

  // ── 열기·닫기 ──
  function openSheet() { $('ask-sheet').classList.remove('hide') }
  function closeSheet() { $('ask-sheet').classList.add('hide') }
  async function open() {
    const sh = d.shown(); if (!sh) return
    openSheet()
    $('ask-kakao').classList.toggle('hide', !__KAKAO_KEY__)
    $('ask-share').classList.toggle('hide', !navigator.share)
    if (!cur || cur.qid !== sh.q.id || cur.ended) {
      $('ask-sheet').dataset.state = 'making'
      const c = await create(sh)
      if (d.shown() !== sh) return
      if (!c) { $('ask-sheet').dataset.state = 'error'; return }
      cur = c; card = null
      if (c.demo) demoFriends(c, sh)
      startLoops()
    }
    $('ask-sheet').dataset.state = 'ready'
    $('ask-demo').classList.toggle('hide', !cur.demo)
    $('ask-link').textContent = cur.url.replace(/&d=.*$/, '&d=…')
    void kakao()
    paint(); tick()
    if (!card) void drawCard(sh).then(cv => { card = cv; $<HTMLImageElement>('ask-card').src = cv.toDataURL('image/jpeg', 0.88) })
  }
  /** 문제를 풀었거나(solved) 다른 물음으로 넘어가면 닫는다 → 친구 페이지에 정답·해설이 열린다 */
  function end(solved: boolean) {
    for (const t of demoT) clearTimeout(t); demoT = []
    clearInterval(pollT); clearInterval(tickT)
    if (cur && !cur.ended) {
      cur.ended = true
      if (!cur.demo) void askClose(cur.key, solved)
      else try { const s = JSON.parse(localStorage.getItem('gow.demoask.' + cur.key) || 'null'); if (s) { s.closed = { solved, at: Date.now() }; localStorage.setItem('gow.demoask.' + cur.key, JSON.stringify(s)) } } catch { /* */ }
    }
    closeSheet(); paint()
  }

  // ── 버튼 ──
  const copy = async (t: string) => {
    try { await navigator.clipboard.writeText(t); return true } catch {
      const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select()
      const ok = document.execCommand('copy'); ta.remove(); return ok
    }
  }
  $('ask-kakao').addEventListener('click', async () => {
    const sh = d.shown(); if (!cur || !sh) return
    const K = await kakao()
    if (!K) { d.toast('카카오톡 공유를 불러오지 못했습니다. 「링크 복사」로 보내 주세요', 3200); return }
    const imageUrl = new URL(assetUrl('share_card.jpg'), location.href).href
    K.Share.sendDefault({
      objectType: 'feed',
      content: { title: '당신의 지혜가 필요합니다', description: `${nick()}님이 ${gateName()} 앞에서 기다리고 있습니다. 「${sh.q.q.slice(0, 40)}${sh.q.q.length > 40 ? '…' : ''}」`, imageUrl, imageWidth: 800, imageHeight: 420,
        link: { mobileWebUrl: cur.url, webUrl: cur.url } },
      buttons: [{ title: '지혜 보태기', link: { mobileWebUrl: cur.url, webUrl: cur.url } }],
    })
  })
  $('ask-share').addEventListener('click', async () => {
    if (!cur) return
    try { await navigator.share({ title: '불사의 문 · 지혜를 구합니다', text: shareText(), url: cur.url }) } catch { /* 닫음 */ }
  })
  $('ask-sms').addEventListener('click', () => { if (cur) location.href = `sms:?&body=${encodeURIComponent(shareText() + '\n' + cur.url)}` })
  $('ask-copy').addEventListener('click', async () => { if (cur && await copy(cur.url)) d.toast('링크를 복사했습니다. 카카오톡 단체방이나 문자에 붙여 넣어 주세요', 3000) })
  /** 이미지로 공유: 문제 그림(QR·주소 포함) + 안내 글 + 답 페이지 링크를 한 번에. 공유창이 없으면 그림 저장 + 링크 복사 */
  async function shareImage() {
    const sh = d.shown(); if (!sh || !cur) return
    card ??= await drawCard(sh)
    const blob = await new Promise<Blob | null>(r => card!.toBlob(r, 'image/jpeg', 0.9))
    if (!blob) return
    const file = new File([blob], '불사의문-지혜를-구합니다.jpg', { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: '불사의 문 · 지혜를 구합니다', text: shareText() + '\n' + cur.url }); return } catch { return } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    const copied = await copy(cur.url)
    d.toast(copied ? '문제 그림을 저장하고 링크를 복사했습니다. 그림과 링크를 함께 보내 주세요' : '문제 그림을 저장했습니다. 그림 속 QR로도 답할 수 있어요', 3200)
  }
  $('ask-img').addEventListener('click', () => void shareImage())
  $('ask-card').addEventListener('click', () => void shareImage())
  $('ask-open').addEventListener('click', () => { if (cur) window.open(cur.url, '_blank', 'noopener') })
  $('ask-major').addEventListener('click', () => { const m = majority(); if (!m) return; closeSheet(); d.suggest(m); d.toast('다수 의견을 표시했습니다. 고르는 것은 수행자님의 몫입니다', 2800) })
  $('ask-more').addEventListener('click', () => { void poll(); d.toast('조금 더 기다립니다', 1400) })
  $('ask-self').addEventListener('click', closeSheet)
  $('ask-hint').addEventListener('click', () => { closeSheet(); d.hint() })
  $('ask-close').addEventListener('click', closeSheet)
  $('ask-retry').addEventListener('click', () => { cur = null; void open() })
  $('ask-sheet').addEventListener('click', e => { if (e.target === $('ask-sheet')) closeSheet() })
  $('ask-chip').addEventListener('click', () => void open())

  ;(window as unknown as { __askUrl: () => string | null }).__askUrl = () => cur?.url ?? null   // 시험용
  return { open, end, paint, get cur() { return cur }, majority }
}
