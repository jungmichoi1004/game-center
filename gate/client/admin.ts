// v29 관리자 페이지(원본 지시서 §54 문제 관리 · §33 검수): 문제를 살피고 승인·보류·빼기, 통계·신고 보기, 친구에게 묻기 시간 바꾸기
// 서버가 없으면(미리보기) 검수 기록을 이 브라우저에만 저장해 흐름을 볼 수 있게 한다.
// 문제 글 자체를 고치는 것은 content/*.json 에서(버전 +1) — 여기서는 상태·검수자·메모를 남긴다.
import w1 from '../content/w1.json'
import w2 from '../content/w2.json'
import w3 from '../content/w3.json'
import w4 from '../content/w4.json'
import w5 from '../content/w5.json'
import w6 from '../content/w6.json'
import w7 from '../content/w7.json'
import w8 from '../content/w8.json'
import w9 from '../content/w9.json'
import w10 from '../content/w10.json'
import bank from '../content/bank.json'
import teach from '../content/teachings.json'

interface Q { id: string; concept: string; field: string; level: number; q: string; choices: string[]; answer: number | number[] | null; type?: string; topic?: string
  hints: string[]; explain: string; why?: string[]; refs: { t: string; check?: boolean }[]; status: string; version: number; review?: { by: string; date: string; note: string }[] }
interface Rv { qid: string; status: string; version?: number; reviewer?: string | null; note?: string | null; at: number }
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const WORLD = [w1, w2, w3, w4, w5, w6, w7, w8, w9, w10]
const ALL: (Q & { src: string })[] = [
  ...WORLD.flatMap((f, i) => (f.questions as Q[]).map(q => ({ ...q, src: `w${i + 1}` }))),
  ...(bank.questions as unknown as Q[]).map(q => ({ ...q, src: 'bank' })),
]
const LEVEL = ['', '입문', '초급', '중급', '고급', '심화']
const TYPE: Record<string, string> = { choice: '객관식', ox: '참·거짓', multi: '복수 정답', order: '순서 배열' }
const STATUS: Record<string, string> = { ai_draft: 'AI 초안', ai_verified: 'AI 자체검토', needs_fix: '고칠 것', expert_reviewed: '전문가 승인', retired: '뺌' }
const LIVE = new Set(['ai_verified', 'expert_reviewed'])
const LOCAL = 'gow.admin.local'

let key = sessionStorage.getItem('gow.admin') || ''
let server = false
let review: Record<string, Rv> = {}
let stats: Record<string, { n: number; ok: number; ms: number | null }> = {}
let reports: Record<string, number> = {}
let sel: string | null = null

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json', 'x-admin-key': key }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  return { status: r.status, j }
}
const statusOf = (q: Q) => review[q.id]?.status ?? q.status

async function load() {
  let msg = ''
  try {
    const { status, j } = await api('GET', '/admin/overview')
    if (status === 200 && j?.ok) {
      server = true
      review = {}; for (const r of j.review) review[r.qid] = r
      stats = {}; for (const s of j.stats) stats[s.qid] = { n: s.n, ok: s.ok ?? 0, ms: s.ms }
      reports = {}; for (const r of j.reports) reports[r.qid] = r.n
      $<HTMLInputElement>('s-free').value = String(j.settings.ask_free_sec); $<HTMLInputElement>('s-race').value = String(j.settings.ask_race_sec)
    } else if (status === 401) msg = '관리자 키가 맞지 않습니다.'
    else if (status === 503 && j?.error === 'admin_off') msg = '서버에 관리자 키(ADMIN_KEY)가 아직 없습니다. 운영 전에 설정해야 합니다.'
    else throw new Error('no server')
  } catch { server = false }
  if (!server) {
    try { review = JSON.parse(localStorage.getItem(LOCAL) || '{}') } catch { review = {} }
    msg ||= '미리보기: 서버가 없어 검수 기록을 이 브라우저에만 저장합니다. 운영에서는 서버(DB)에 저장되고 게임 출제에 바로 반영됩니다.'
  }
  $('banner').textContent = msg; $('banner').classList.toggle('hide', !msg)
  draw()
}

function draw() {
  // 요약
  const by = (f: (q: Q) => string) => { const m: Record<string, number> = {}; for (const q of ALL) { const k = f(q); m[k] = (m[k] ?? 0) + 1 } return m }
  const st = by(statusOf), live = ALL.filter(q => LIVE.has(statusOf(q))).length
  $('sum').innerHTML = [`<div><b>${ALL.length}</b>전체 문제</div>`, `<div><b>${live}</b>운영 출제 중</div>`,
    ...Object.entries(STATUS).map(([k, n]) => `<div><b>${st[k] ?? 0}</b>${n}</div>`),
    `<div><b>${(bank.questions as unknown[]).length}</b>전문 문제 은행</div>`].join('')
  // 목록
  const f = { field: $<HTMLSelectElement>('f-field').value, level: $<HTMLSelectElement>('f-level').value, type: $<HTMLSelectElement>('f-type').value,
    status: $<HTMLSelectElement>('f-status').value, src: $<HTMLSelectElement>('f-src').value, rep: $<HTMLInputElement>('f-rep').checked, q: $<HTMLInputElement>('f-q').value.trim() }
  const rows = ALL.filter(q => (!f.field || q.field === f.field) && (!f.level || q.level === +f.level) && (!f.type || (q.type ?? 'choice') === f.type)
    && (!f.status || statusOf(q) === f.status) && (!f.src || (f.src === 'bank' ? q.src === 'bank' : q.src !== 'bank')) && (!f.rep || reports[q.id])
    && (!f.q || (q.id + q.q + q.concept).toLowerCase().includes(f.q.toLowerCase())))
  $('count').textContent = `${rows.length}문제`
  $('list').innerHTML = rows.map(q => {
    const s = stats[q.id], stt = statusOf(q)
    const pr = s ? `${s.n}번 · ${Math.round(s.ok / s.n * 100)}%${s.ms ? ` · ${Math.round(s.ms / 1000)}초` : ''}` : '-'
    return `<tr class="row${q.id === sel ? ' sel' : ''}" data-id="${q.id}"><td>${q.id}<br><span class="muted">${q.field} · ${LEVEL[q.level]} · ${TYPE[q.type ?? 'choice']}</span></td>
      <td>${esc(q.q.slice(0, 60))}${q.q.length > 60 ? '…' : ''}${reports[q.id] ? ` <span class="chk">신고 ${reports[q.id]}</span>` : ''}</td>
      <td><span class="st ${stt}">${STATUS[stt] ?? stt}</span>${LIVE.has(stt) ? '<br><span class="live">출제 중</span>' : ''}</td><td class="muted">${pr}</td></tr>`
  }).join('')
  if (sel) detail(sel)
}

function detail(id: string) {
  const q = ALL.find(x => x.id === id); if (!q) return
  sel = id
  const t = q.type ?? 'choice', ans = new Set(t === 'multi' ? q.answer as number[] : t === 'order' ? [] : [q.answer as number])
  const rv = review[id], stt = statusOf(q)
  const linked = (teach.teachings as { id: string; title: string; concepts: string[] }[]).filter(x => x.concepts.includes(q.concept)).map(x => `${x.id} ${x.title}`)
  $('det').innerHTML = `
    <div class="muted">${q.id} · v${q.version} · ${q.src === 'bank' ? '전문 문제 은행' : `제${q.src.slice(1)}세계`} · ${q.field}${q.topic ? ` · ${esc(q.topic)}` : ''} · ${LEVEL[q.level]} · ${TYPE[t]}</div>
    <h2>${esc(q.q)}</h2>
    <ol>${q.choices.map((c, i) => `<li class="${ans.has(i) ? 'a' : ''}">${esc(c)}${ans.has(i) ? ' ✓' : ''}${q.why?.[i] ? `<span class="why">${esc(q.why[i])}</span>` : ''}</li>`).join('')}</ol>
    ${t === 'order' ? '<p class="muted">순서 배열: 위 차례가 정답(게임에서는 섞어서 보임)</p>' : ''}
    <dl><dt>해설</dt><dd>${esc(q.explain)}</dd><dt>힌트 1</dt><dd>${esc(q.hints[0])}</dd><dt>힌트 2</dt><dd>${esc(q.hints[1])}</dd>
      <dt>개념</dt><dd>${q.concept}${linked.length ? ` · 가르침 ${linked.map(esc).join(', ')}` : ''}</dd>
      <dt>참고문헌</dt><dd>${q.refs.map(r => `${esc(r.t)}${r.check ? ' <span class="chk">(서지 확인 필요)</span>' : ''}`).join('<br>')}</dd>
      <dt>파일 기록</dt><dd class="muted">${(q.review ?? []).map(r => `${esc(r.date)} ${esc(r.by)}: ${esc(r.note)}`).join('<br>')}</dd>
      <dt>지금 상태</dt><dd><span class="st ${stt}">${STATUS[stt] ?? stt}</span>${rv ? ` <span class="muted">${new Date(rv.at).toLocaleString('ko-KR')} · ${esc(rv.reviewer ?? '')} ${rv.note ? '· ' + esc(rv.note) : ''}</span>` : ''}</dd></dl>
    <label>검수자 이름 <input id="r-by" value="${esc(rv?.reviewer ?? localStorage.getItem('gow.admin.by') ?? '')}" placeholder="승인할 때 꼭 적기"></label>
    <textarea id="r-note" placeholder="메모(고칠 점·근거)">${esc(rv?.note ?? '')}</textarea>
    <div class="acts">
      <button class="p" data-s="expert_reviewed">전문가 승인(출제)</button><button data-s="needs_fix">고칠 것</button>
      <button data-s="ai_draft">초안으로 되돌리기</button><button data-s="retired">빼기(출제 안 함)</button>
    </div>
    <div id="r-rep" class="muted" style="margin-top:10px"></div>`
  document.querySelectorAll('tr.row').forEach(r => r.classList.toggle('sel', (r as HTMLElement).dataset.id === id))
  $('det').querySelectorAll<HTMLButtonElement>('.acts button').forEach(b => b.addEventListener('click', () => void setStatus(q, b.dataset.s!)))
  if (server && reports[id]) void api('GET', `/admin/reports?qid=${encodeURIComponent(id)}`).then(({ j }) => {
    if (j?.ok) $('r-rep').innerHTML = '신고: ' + j.list.map((r: any) => `${new Date(r.at).toLocaleDateString('ko-KR')} ${esc(r.reason)} (v${r.version ?? '?'})`).join(' · ')
  })
}

async function setStatus(q: Q, status: string) {
  const reviewer = $<HTMLInputElement>('r-by').value.trim(), note = $<HTMLTextAreaElement>('r-note').value.trim()
  if (status === 'expert_reviewed' && !reviewer) { alert('승인하려면 검수자 이름을 적어 주세요'); return }
  if (reviewer) localStorage.setItem('gow.admin.by', reviewer)
  const rv: Rv = { qid: q.id, status, version: q.version, reviewer, note, at: Date.now() }
  if (server) {
    const { j } = await api('POST', '/admin/review', { qid: q.id, status, reviewer, note })
    if (!j?.ok) { alert('저장하지 못했습니다: ' + (j?.error ?? '연결')); return }
  }
  review[q.id] = rv
  if (!server) localStorage.setItem(LOCAL, JSON.stringify(review))
  draw()
}

for (const id of ['f-field', 'f-level', 'f-type', 'f-status', 'f-src', 'f-rep']) $(id).addEventListener('change', draw)
$('f-q').addEventListener('input', draw)
$('list').addEventListener('click', e => { const tr = (e.target as HTMLElement).closest<HTMLElement>('tr.row'); if (tr) detail(tr.dataset.id!) })
$('btn-login').addEventListener('click', () => { key = $<HTMLInputElement>('key').value.trim(); sessionStorage.setItem('gow.admin', key); void load() })
$('btn-settings').addEventListener('click', async () => {
  if (!server) { alert('서버가 있을 때 저장됩니다'); return }
  const { j } = await api('POST', '/admin/settings', { ask_free_sec: +$<HTMLInputElement>('s-free').value, ask_race_sec: +$<HTMLInputElement>('s-race').value })
  alert(j?.ok ? '저장했습니다' : '저장하지 못했습니다')
})
// 검수 결과를 파일로: content/*.json 의 status·review 에 옮겨 적을 때 쓴다
$('btn-export').addEventListener('click', () => {
  const out = Object.values(review).sort((a, b) => a.qid.localeCompare(b.qid))
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }))
  a.download = `gate-review-${new Date().toISOString().slice(0, 10)}.json`; a.click()
})
$<HTMLInputElement>('key').value = key
void load()
