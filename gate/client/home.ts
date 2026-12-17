// v15 첫 화면(원본 지시서 §48): 여행 시작(가장 큰 버튼) · 지혜 경주 · 수행일지, 아래 메뉴(세계지도·인연·보관함·설정)
// 세계지도는 SVG 로 직접 그린다(v26: 10세계, 앞 세계를 마치면 다음 세계가 열림). 수행일지·보관함은 이 기기에 저장된 기록을 보여 준다.
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

import { WORLDS, openCount, currentWorld, setWorld } from './worlds'
import { HIDDEN, foundAt, foundCount, metMonks } from './places'
import { fieldStats } from './library'
import { wrongList } from './quiz'
import { learnedIds } from './learnlog'
export { WORLDS }

function mapSvg() {
  const W = 360, H = 700, open = openCount(), cur = currentWorld()
  // 아래(제1세계)에서 위(제7세계)로 굽이치는 길
  const pts = WORLDS.map((_, i) => ({ x: W / 2 + Math.sin(i * 1.25 + 0.4) * 105, y: H - 58 - i * 66 }))
  let path = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; path += ` C ${a.x} ${a.y - 40}, ${b.x} ${b.y + 40}, ${b.x} ${b.y}` }
  // 먹선 산 능선(배경)
  const ridge = (y: number, amp: number, seed: number, op: number) => {
    let d = `M 0 ${y}`
    for (let x = 0; x <= W; x += 20) d += ` L ${x} ${y - Math.abs(Math.sin(x * 0.021 + seed)) * amp - Math.abs(Math.sin(x * 0.057 + seed * 2)) * amp * 0.4}`
    return `<path d="${d} L ${W} ${H} L 0 ${H} Z" fill="rgba(90,70,50,${op})"/>`
  }
  const nodes = pts.map((p, i) => {
    const w = WORLDS[i], isOpen = i < open, here = i + 1 === cur
    const label = `<text x="${p.x + (p.x > W / 2 ? -34 : 34)}" y="${p.y + 5}" text-anchor="${p.x > W / 2 ? 'end' : 'start'}" font-size="16" font-weight="700" fill="${isOpen ? '#3b2410' : '#7d6a55'}">제${i + 1}세계 ${w.name}</text>`
    const ring = here ? `<circle cx="${p.x}" cy="${p.y}" r="30" fill="none" stroke="#e7b84f" stroke-width="3" opacity=".8"><animate attributeName="r" values="24;32;24" dur="2.6s" repeatCount="indefinite"/></circle>` : ''
    const lock = isOpen ? `<text x="${p.x}" y="${p.y + 6}" text-anchor="middle" font-size="17" font-weight="800" fill="#fff">${i + 1}</text>`
      : `<rect x="${p.x - 6}" y="${p.y - 1}" width="12" height="9" rx="2" fill="#f3ead6"/><path d="M ${p.x - 3.6} ${p.y - 1} v -3 a 3.6 3.6 0 0 1 7.2 0 v 3" stroke="#f3ead6" stroke-width="2" fill="none"/>`
    // v31 숨겨진 암자를 찾은 세계는 작은 별 표시
    const star = foundAt(i + 1) ? `<text x="${p.x + 17}" y="${p.y - 12}" font-size="15" text-anchor="middle" fill="#e7b84f" stroke="#7a5320" stroke-width=".6">★</text>` : ''
    return `<g class="node" data-i="${i}" role="button" aria-label="제${i + 1}세계 ${w.name}${isOpen ? '' : ' (잠김)'}">${ring}<circle cx="${p.x}" cy="${p.y}" r="21" fill="${isOpen ? w.col : '#b3a48c'}" stroke="#fff8e8" stroke-width="3"/>${lock}${star}${label}</g>`
  }).join('')
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="none"/>
    ${ridge(170, 60, 1, 0.08)}${ridge(330, 50, 3, 0.07)}${ridge(470, 40, 5, 0.06)}
    <path d="${path}" fill="none" stroke="#a88a5c" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 12" opacity=".7"/>
    ${nodes}
    <text x="${pts[cur - 1].x}" y="${pts[cur - 1].y + 44}" text-anchor="middle" font-size="13" fill="#7a5320">지금 여기</text>
  </svg>`
}

const JKEY = 'gow.journal'
export interface JournalEntry { at: string; sec: number; lotus: number; credit: number; /** v26 세계 번호(없으면 1) */ w?: number }
export function addJournal(e: JournalEntry) {
  try { const l = JSON.parse(localStorage.getItem(JKEY) || '[]') as JournalEntry[]; l.push(e); localStorage.setItem(JKEY, JSON.stringify(l.slice(-50))) } catch { /* 무시 */ }
}
function journal(): JournalEntry[] { try { return JSON.parse(localStorage.getItem(JKEY) || '[]') } catch { return [] } }
const fmtSec = (s: number) => s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`

export function setupHome(opts: { start: () => void; settings: () => void; credits: () => number; pick: (n: number) => void; onJournal?: () => void; race?: () => void }) {
  const note = $('title-note'), base = note.textContent
  let noteT = 0
  const say = (t: string) => { note.textContent = t; clearTimeout(noteT); noteT = window.setTimeout(() => { note.textContent = base }, 3200) }

  // 세계지도
  const info = (i: number) => {
    const w = WORLDS[i]
    if (i >= openCount()) { $('map-info').textContent = `제${i + 1}세계 ${w.name} · 문지기: ${w.keeper} · 앞 세계의 문을 지나면 열립니다`; return }
    // v31 세계지도 기록(§45): 통과한 관문·숨겨진 곳·만난 스님
    const passed = journal().filter(e => (e.w ?? 1) === i + 1).length
    const hid = foundAt(i + 1) ? `숨겨진 곳 ★ ${HIDDEN[i].name}` : '숨겨진 곳 ? (아직 못 찾음)'
    const monks = metMonks(i + 1)
    $('map-info').textContent = `제${i + 1}세계 ${w.name} · ${w.sub} · 문지기: ${w.keeper} · 통과한 관문 ${passed}번 · ${hid}${monks.length ? ` · 만난 분: ${monks.join(', ')}` : ''} · 누르면 이 세계로 떠납니다`
  }
  const drawMap = () => { $('map-svg').innerHTML = mapSvg(); info(currentWorld() - 1) }
  drawMap()
  $('map-svg').addEventListener('click', e => {
    const g = (e.target as Element).closest('.node') as SVGGElement | null; if (!g) return
    const i = +(g.dataset.i ?? 0); info(i)
    if (i < openCount()) {
      setWorld(i + 1); opts.pick(i + 1); drawMap(); info(i)
      if (!$<HTMLButtonElement>('btn-start').disabled) setTimeout(() => { $('worldmap').classList.add('hide'); opts.start() }, 450)
    }
  })
  $('m-map').addEventListener('click', () => { drawMap(); $('worldmap').classList.remove('hide') })
  $('btn-close-map').addEventListener('click', () => $('worldmap').classList.add('hide'))

  // 수행일지
  const openJournal = () => {
    const l = journal()
    let qn = 0, qok = 0
    try { for (const r of Object.values(JSON.parse(localStorage.getItem('gow.qstats') || '{}')) as { n: number; ok: number }[]) { qn += r.n; qok += r.ok } } catch { /* 무시 */ }
    $('journal-sum').innerHTML = `<li><b>${l.length}</b><span>마친 여정</span></li><li><b>${qok}</b><span>풀어 낸 물음</span></li><li><b>${opts.credits()}</b><span>모은 크레딧</span></li>`
      + `<li><b>${learnedIds().length}</b><span>지혜의 두루마리</span></li><li><b>${qn ? Math.round(qok / qn * 100) + '%' : '-'}</b><span>물음 정답률</span></li><li><b>${foundCount()}</b><span>찾은 숨은 곳</span></li>`
    // v31 분야별 기록 · 틀렸던 물음
    $('j-fields').innerHTML = fieldStats().map(f => `<li><b>${f.f}</b><div class="bar"><i style="width:${f.total ? Math.round(f.learned / f.total * 100) : 0}%"></i></div><small>가르침 ${f.learned}/${f.total} · 물음 ${f.ok}/${f.n} 맞힘</small></li>`).join('')
    const wn = wrongList().length; $('j-wrong').textContent = wn ? `${wn}` : ''
    const best = l.filter(e => e.sec > 0).reduce((a, e) => Math.min(a, e.sec), Infinity)
    $('j-places').textContent = Number.isFinite(best) ? `가장 빠른 여정 ${fmtSec(best)}` : ''
    const ol = $('journal-list'); ol.innerHTML = ''
    for (const e of l.slice().reverse().slice(0, 12)) {
      const li = document.createElement('li'); const d = new Date(e.at)
      li.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 · ${WORLDS[(e.w ?? 1) - 1]?.name ?? WORLDS[0].name} · ${fmtSec(e.sec)} · 연꽃 ${e.lotus} · 크레딧 +${e.credit}`
      ol.appendChild(li)
    }
    opts.onJournal?.()
    $('journal').classList.remove('hide')
  }
  $('btn-journal').addEventListener('click', openJournal)
  $('btn-close-journal').addEventListener('click', () => $('journal').classList.add('hide'))
  // 보관함 = 지금은 수행일지의 크레딧과 같은 기록(아이템 보관은 서버가 생기면)
  $('m-box').addEventListener('click', openJournal)
  // v30 지혜 경주(5단계)
  $('btn-race').addEventListener('click', () => opts.race ? opts.race() : say('지혜 경주는 다음 단계에 열립니다'))
  $('m-friends').addEventListener('click', () => say('인연은 원브레인월드 로그인과 함께 열립니다'))
  $('m-settings').addEventListener('click', opts.settings)
  return openJournal
}
