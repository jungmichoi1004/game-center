// v29 친구 답 페이지(ask.html): 로그인 없이 문제를 보고 답을 보낸다(원본 지시서 §39)
//  · 열려 있는 동안에는 정답을 보여 주지 않는다. 수행자가 문제를 풀거나 시간이 지나면 정답·풀이가 열리고, 그때부터는 혼자 풀어 보는 학습 문제가 된다
//  · 친구 기기에는 임시 번호(gow.voter)만 둔다 — 같은 친구가 다시 보내면 답을 바꾼 것으로 센다
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const CIRCLED = ['①', '②', '③', '④', '⑤']
const LEVEL = ['', '입문', '초급', '중급', '고급', '심화']
const qs = new URLSearchParams(location.search)
// v37 운영 공유 주소는 /q/<key>, 미리보기·예전 링크는 ask.html?k=<key>
const key = qs.get('k') || decodeURIComponent(location.pathname.match(/\/q\/([^/?#]+)/)?.[1] ?? '')
const VKEY = 'gow.voter'
const voter = (() => { let v = localStorage.getItem(VKEY); if (!v || !/^[a-f0-9]{32}$/.test(v)) { v = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(VKEY, v) } return v })()

interface View {
  state: 'open' | 'closed'; nick: string | null; gate: string; worldName: string; createdAt: number; now: number; mine: string | null
  q: { text: string; type: 'choice' | 'ox' | 'multi' | 'order'; field: string; level: number; choices: string[] }
  solved?: boolean; answer?: number[]; explain?: string; why?: string[] | null; refs?: string[]
}
let v: View | null = null, offset = 0, picks: number[] = [], sentOnce = false, checked = false

const demo = key.startsWith('demo')
function fromB64(s: string) { return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))) }
/** 미리보기 링크: 문제가 주소에 담겨 있다. 같은 브라우저라면 게임 화면과 답을 주고받는다 */
function demoView(): View | null {
  let p: any = null
  try { p = JSON.parse(localStorage.getItem('gow.demoask.' + key) || 'null')?.payload ?? null } catch { /* */ }
  if (!p && qs.get('d')) try { p = JSON.parse(fromB64(qs.get('d')!)) } catch { /* */ }
  if (!p) return null
  let st: any = null; try { st = JSON.parse(localStorage.getItem('gow.demoask.' + key) || 'null') } catch { /* */ }
  const closed = !!st?.closed
  const mine = st?.answers?.[voter]
  return { state: closed ? 'closed' : 'open', nick: p.nick, gate: p.gate, worldName: p.worldName, createdAt: Date.now(), now: Date.now(), mine: mine ? mine.join(',') : null,
    q: { text: p.text, type: p.type, field: p.field, level: p.level, choices: p.choices },
    ...(closed ? { solved: !!st.closed.solved, answer: p.answer, explain: p.explain, why: p.why, refs: p.refs } : {}) }
}
async function load(): Promise<View | null> {
  if (demo) return demoView()
  try {
    const r = await fetch(`/api/ask/${encodeURIComponent(key)}?v=${voter}`, { headers: { accept: 'application/json' } })
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.ok) return null
    return j as View
  } catch { return null }
}
async function send(): Promise<boolean> {
  const pick = v!.q.type === 'choice' || v!.q.type === 'ox' ? picks[0] : picks
  if (demo) {
    try { const s = JSON.parse(localStorage.getItem('gow.demoask.' + key) || 'null') ?? { answers: {} }; s.answers[voter] = picks.slice(); localStorage.setItem('gow.demoask.' + key, JSON.stringify(s)); return true } catch { return false }
  }
  try {
    const r = await fetch(`/api/ask/${encodeURIComponent(key)}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voter, pick }) })
    const j = await r.json().catch(() => null)
    if (r.status === 409) { await refresh(); return false }
    return !!j?.ok
  } catch { return false }
}

function render() {
  if (!v) return
  const t = v.q.type
  $('lead').textContent = `${v.nick || '한 수행자'}님이 ${v.gate} 앞에서 기다리고 있습니다.`
  $('where').textContent = v.worldName
  $('qm').textContent = `${v.q.field} · ${LEVEL[v.q.level] ?? ''}`
  $('qt').textContent = v.q.text
  $('how').textContent = t === 'multi' ? '맞는 것을 모두 고르세요' : t === 'order' ? '차례대로 눌러 번호를 매기세요' : t === 'ox' ? '맞으면 O, 틀리면 X' : ''
  $('how').classList.toggle('hide', !$('how').textContent)
  const ol = $('cs'); ol.innerHTML = ''; ol.className = t === 'ox' ? 'ox' : ''
  v.q.choices.forEach((c, i) => {
    const li = document.createElement('li'), b = document.createElement('button')
    b.className = 'c'; b.dataset.i = String(i)
    b.innerHTML = `<i></i><span></span>`; b.querySelector('span')!.textContent = c
    b.addEventListener('click', () => tap(i))
    li.appendChild(b); ol.appendChild(li)
  })
  sync()
  const closed = v.state === 'closed'
  if (closed) {
    $('res').classList.remove('hide')
    $('res-t').textContent = v.solved ? '수행자가 문을 열고 다음 길로 나아갔습니다. 고맙습니다.' : '이 물음은 끝났습니다. 이제 함께 배우는 문제로 풀어 볼 수 있어요.'
    const a = v.answer ?? []
    $('res-a').textContent = t === 'order' ? a.map(i => v!.q.choices[i]).join(' → ') : a.map(i => `${t === 'ox' ? (i ? 'X' : 'O') : CIRCLED[i]} ${v!.q.choices[i]}`).join(' · ')
    $('res-x').textContent = v.explain ?? ''
    const w = $('res-w'); w.innerHTML = ''
    ;(v.why ?? []).forEach((x, i) => { if (!x) return; const li = document.createElement('li'); li.textContent = `${t === 'ox' ? (i ? 'X' : 'O') : CIRCLED[i]} ${x}`; w.appendChild(li) })
    const r = $('res-r'); r.innerHTML = ''
    for (const x of v.refs ?? []) { const li = document.createElement('li'); li.textContent = x; r.appendChild(li) }
    $('send').textContent = '내 답 맞춰 보기'
    $('sent').classList.add('hide')
    // 열려 있을 때 보낸 답이 있으면 그 답으로 바로 맞춰 본다
    if (v.mine && !picks.length) { picks = v.mine.split(',').map(Number); check() }
  } else {
    $('res').classList.add('hide')
    $('send').textContent = sentOnce || v.mine ? '답 바꿔 보내기' : '답변 보내기'
    if (v.mine && !picks.length) { picks = v.mine.split(',').map(Number); sync() }
    if (v.mine) showSent()
  }
}
function tap(i: number) {
  if (!v || checked) return
  const t = v.q.type, k = picks.indexOf(i)
  if (t === 'choice' || t === 'ox') picks = [i]
  else if (k >= 0) picks = t === 'order' ? picks.slice(0, k) : picks.filter(x => x !== i)
  else picks.push(i)
  sync()
}
function sync() {
  if (!v) return
  const t = v.q.type
  document.querySelectorAll<HTMLButtonElement>('#cs .c').forEach(b => {
    const i = +b.dataset.i!, k = picks.indexOf(i)
    b.classList.toggle('on', k >= 0)
    b.querySelector('i')!.textContent = t === 'ox' ? (i ? 'X' : 'O') : t === 'order' ? (k >= 0 ? CIRCLED[k] : '·') : String(i + 1)
  })
  const need = t === 'order' ? v.q.choices.length : 1
  $<HTMLButtonElement>('send').disabled = picks.length < need || checked
}
function check() {
  if (!v?.answer) return
  checked = true
  const t = v.q.type, a = v.answer
  const p = t === 'multi' ? [...picks].sort((x, y) => x - y) : picks
  const ok = p.length === a.length && p.every((x, i) => x === a[i])
  document.querySelectorAll<HTMLButtonElement>('#cs .c').forEach(b => {
    const i = +b.dataset.i!
    // 순서 배열: 바른 차례 번호를 보여 주고, 내 차례와 같은 자리만 초록
    if (t === 'order') { b.querySelector('i')!.textContent = CIRCLED[a.indexOf(i)]; b.classList.add(picks.indexOf(i) === a.indexOf(i) ? 'right' : 'no'); return }
    if (a.includes(i)) b.classList.add('right'); else if (picks.includes(i)) b.classList.add('no')
  })
  $('sent').classList.remove('hide')
  $('sent').textContent = ok ? '맞았습니다. 아래 풀이도 함께 읽어 보세요.' : '이번에는 달랐어요. 아래 풀이를 읽어 보세요.'
  $<HTMLButtonElement>('send').disabled = true
}
function showSent() {
  $('sent').classList.remove('hide')
  $('sent').textContent = '지혜를 보냈습니다. 수행자가 답을 고르면 정답과 풀이가 이 페이지에 열립니다. 답은 언제든 바꿔 보낼 수 있어요. 기다리는 동안 아래에서 불사의 문을 걸어 보세요.'
}
$('send').addEventListener('click', async () => {
  if (!v || !picks.length) return
  if (v.state === 'closed') { check(); return }
  $<HTMLButtonElement>('send').disabled = true
  const ok = await send()
  $<HTMLButtonElement>('send').disabled = false
  if (ok) { sentOnce = true; v.mine = picks.join(','); $('send').textContent = '답 바꿔 보내기'; showSent() }
  else if (v.state === 'open') { $('sent').classList.remove('hide'); $('sent').textContent = '보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
})
async function refresh() {
  const nv = await load()
  if (!nv) { if (!v) { $('qbox').classList.add('hide'); $('err').classList.remove('hide'); $('err').textContent = '이 링크를 찾을 수 없습니다. 링크가 잘렸거나 오래된 물음일 수 있어요.' } return }
  const changed = !v || v.state !== nv.state
  v = nv; offset = nv.now - Date.now()
  if (changed) render()
}
setInterval(() => { if (!v) return; const s = Math.max(0, Math.floor((Date.now() + offset - v.createdAt) / 1000)); $('time').textContent = v.state === 'open' && !demo ? `기다린 시간 ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : '' }, 1000)
setInterval(() => { if (v?.state === 'open') void refresh() }, 5000)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refresh() })
if (!key || !/^[A-Za-z0-9_-]{8,40}$/.test(key)) { $('qbox').classList.add('hide'); $('err').classList.remove('hide'); $('err').textContent = '링크가 올바르지 않습니다.' }
else void refresh()

// v37 홍보: 이 페이지를 받은 친구가 다른 친구에게도 넘길 수 있게(문제가 퍼질수록 불사의 문도 알려진다)
$('pass').addEventListener('click', async () => {
  const url = location.href
  const text = `[불사의 문] 친구가 문 앞에서 지혜를 구하고 있어요.\n함께 답해 주세요. 앱 설치·가입 없이 바로 답할 수 있어요.`
  try { if (navigator.share) { await navigator.share({ title: '불사의 문 · 지혜를 구합니다', text, url }); return } } catch { return }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); $('pass').textContent = '링크를 복사했어요. 붙여 넣어 보내 주세요' } catch { $('pass').textContent = url }
})
