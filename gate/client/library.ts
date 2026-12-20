// v31 개발 6단계: 지혜의 도서관 · 오답 복습 · 수행일지 분야별 현황(원본 지시서 §14 지혜의 도서관, §21 혼자서도 같은 학습, §28 두루마리,
// §45 수행일지·틀렸던 문제·정답과 해설·참고문헌, §26 오답 개념 복습)
// · 도서관: 모든 가르침을 분야별 서가에서 고르고 읽기·듣기·물음 풀기(보상 없음). 길에서 배운 가르침은 「두루마리」 표시
// · 오답 복습: 틀렸던 물음의 정답·풀이·참고문헌을 보고, 같은 개념의 새 물음으로 다시 풀기(같은 문제를 되풀이하지 않음)
// · 학습 기록은 인지기능·수행 수준·정신건강 평가로 보이지 않게 「기록」으로만 보여 준다(§45 마지막 줄)
import { TEACHINGS, teacherDef, teacherFor, learnedIds, type Teaching } from './learnlog'
import { wrongList, markReviewed, sameConcept, present, isRight, answerText, typeOf, stats, ALL_QUESTIONS, isDraft, type Question, type Shown } from './quiz'
import type { Voice } from './voice'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
export const FIELDS = ['불교', '명상', '뇌과학', '융합'] as const
const LEVEL = ['', '짧은 가르침', '일반 가르침', '깊은 가르침']
const KIND_NAME: Record<string, string> = { 일반: '일반', 장소: '장소', 계절: '계절', 뇌과학: '뇌과학', 경전: '경전', 명상: '명상 실천', 융합: '융합', 특별: '특별 초청' }

/** 분야별 현황: 배운 가르침 수 / 전체, 푼 물음·맞힌 물음 */
export function fieldStats() {
  const done = new Set(learnedIds()), st = stats()
  return FIELDS.map(f => {
    const ts = TEACHINGS.filter(t => fieldOf(t.field) === f)
    let n = 0, ok = 0
    for (const [id, r] of Object.entries(st)) { const q = ALL_QUESTIONS.find(x => x.id === id); if (q && fieldOf(q.field) === f) { n += r.n; ok += r.ok } }
    return { f, learned: ts.filter(t => done.has(t.id)).length, total: ts.length, n, ok }
  })
}
/** 「불교·명상」 같은 이름은 앞의 큰 분야로 묶는다 */
function fieldOf(f: string) { for (const k of FIELDS) if (f.startsWith(k)) return k; return /뇌|신경/.test(f) ? '뇌과학' : '융합' }

export function setupLibrary(voice: Voice, did: (k: string) => void = () => {}) {
  let tab: string = '전체'
  let cur: Teaching | null = null
  const close = (id: string) => { voice.stop(); $(id).classList.add('hide') }

  // ── 도서관 ──
  function drawShelf() {
    const done = new Set(learnedIds())
    $('lib-count').textContent = `두루마리 ${done.size} / 가르침 ${TEACHINGS.length}`
    $('lib-tabs').innerHTML = ['전체', ...FIELDS].map(f => `<button data-f="${f}" class="${f === tab ? 'on' : ''}">${f}</button>`).join('')
    const list = TEACHINGS.filter(t => tab === '전체' || fieldOf(t.field) === tab)
    $('lib-list').innerHTML = list.map(t => `<li><button data-t="${t.id}" class="${done.has(t.id) ? 'got' : ''}">
      <b>${done.has(t.id) ? '📜 ' : ''}${esc(t.title)}</b><span>${esc(teacherDef(teacherFor(t, t.worlds[0] ?? 1)).name)} · ${esc(t.field)} · ${LEVEL[t.level ?? 1]}${t.kind ? ` · ${KIND_NAME[t.kind] ?? t.kind}` : ''}</span></button></li>`).join('')
  }
  $('lib-tabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; tab = b.dataset.f!; drawShelf() })
  $('lib-list').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.t) openBook(b.dataset.t) })
  function openBook(id: string) {
    const t = TEACHINGS.find(x => x.id === id); if (!t) return
    cur = t; did('library')
    const done = learnedIds().includes(t.id)
    $('book-kicker').textContent = `${t.field} · ${LEVEL[t.level ?? 1]}${done ? ' · 길에서 배운 두루마리' : ' · 아직 길에서 만나지 못함'}`
    $('book-title').textContent = t.title
    $('book-who').textContent = `${teacherDef(teacherFor(t, t.worlds[0] ?? 1)).role}의 가르침`
    $('book-lines').innerHTML = t.lines.map(l => `<p>${esc(l)}</p>`).join('')
    $('book-sum').textContent = t.summary
    $('book-refs').innerHTML = t.refs.map(r => `<li>${esc(r)}</li>`).join('')
    const rel = ALL_QUESTIONS.filter(q => t.concepts.includes(q.concept)).length
    $('book-rel').textContent = rel ? `이 가르침과 이어진 물음 ${rel}개 · 관문에서 응용 문제로 만날 수 있어요` : ''
    $('book-q').classList.add('hide'); $('book-note').textContent = done ? '' : '도서관에서는 언제든 읽을 수 있어요. 보상은 길에서 스님께 배울 때 받습니다.'
    $('book').classList.remove('hide')
  }
  $('btn-book-listen').addEventListener('click', async () => {
    if (!cur) return
    const t = cur; voice.stop()
    for (const l of t.lines) { if (cur !== t || $('book').classList.contains('hide')) break; await voice.say(l, true, teacherDef(teacherFor(t, t.worlds[0] ?? 1)).g) }
  })
  $('btn-book-quiz').addEventListener('click', () => {
    if (!cur) return
    const q = cur.question, order = q.choices.map((_, i) => i).sort(() => Math.random() - 0.5)
    $('book-q').classList.remove('hide')
    $('book-qtext').textContent = q.q
    $('book-qexp').textContent = ''; $('book-qchoices').classList.remove('done')
    $('book-qchoices').innerHTML = order.map(i => `<li><button data-i="${i}">${esc(q.choices[i])}</button></li>`).join('')
    $('book-q').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
  $('book-qchoices').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b || !cur || $('book-qchoices').classList.contains('done')) return
    const right = +b.dataset.i! === cur.question.answer
    $('book-qchoices').classList.add('done')
    $('book-qchoices').querySelectorAll('button').forEach(x => x.classList.toggle('right', +x.dataset.i! === cur!.question.answer))
    if (!right) b.classList.add('wrong')
    $('book-qexp').textContent = (right ? '맞았습니다. ' : '다시 생각해 봅시다. ') + cur.question.explain
  })
  $('btn-book-share').addEventListener('click', async () => {
    if (!cur) return
    const text = `불사의 문 · 지혜의 도서관\n「${cur.title}」\n${cur.summary}`
    const url = location.origin + location.pathname
    try { if (navigator.share) { await navigator.share({ title: `불사의 문 · ${cur.title}`, text, url }); return } } catch { return }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); $('book-note').textContent = '가르침을 복사했어요. 친구에게 붙여 넣어 보내세요.' } catch { $('book-note').textContent = text }
  })
  $('btn-close-book').addEventListener('click', () => { $('book-qchoices').classList.remove('done'); close('book') })
  $('btn-close-lib').addEventListener('click', () => close('library'))
  const openLibrary = () => { drawShelf(); $('library').classList.remove('hide') }

  // ── 오답 복습 ──
  let rq: Question | null = null, sh: Shown | null = null, from: Question | null = null, picks: number[] = []
  function drawReview() {
    const l = wrongList()
    $('rv-count').textContent = l.length ? `다시 볼 물음 ${l.length}개` : ''
    $('rv-quiz').classList.add('hide')
    $('rv-list').innerHTML = l.length ? l.slice(0, 40).map(q => `<li><details><summary><b>${esc(q.q)}</b><span>${esc(q.field)}${q.topic ? ' · ' + esc(q.topic) : ''}${isDraft(q) ? ' · 검수 전' : ''}</span></summary>
      <p class="ans">정답 · ${esc(answerText(q))}</p><p>${esc(q.explain)}</p>${q.why?.some(Boolean) ? `<ul class="why">${q.choices.map((c, i) => q.why![i] ? `<li><i>${esc(c)}</i> — ${esc(q.why![i])}</li>` : '').join('')}</ul>` : ''}
      ${q.refs.length ? `<ul class="refs">${q.refs.map(r => `<li>${esc(r.t)}</li>`).join('')}</ul>` : ''}
      <button class="gold" data-q="${q.id}">같은 개념 새 물음 풀기</button></details></li>`).join('')
      : '<li class="empty">틀렸던 물음이 없어요. 관문에서 틀린 물음은 여기에 모여, 같은 개념의 새 물음으로 다시 공부할 수 있어요.</li>'
  }
  $('rv-list').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button[data-q]') as HTMLElement | null; if (!b) return
    from = ALL_QUESTIONS.find(q => q.id === b.dataset.q) ?? null; if (!from) return
    rq = sameConcept(from); if (!rq) { b.textContent = '같은 개념의 새 물음이 아직 없어요'; return }
    sh = present(rq); picks = []
    $('rv-qtext').textContent = rq.q
    $('rv-qtype').textContent = typeOf(rq) === 'multi' ? '맞는 것을 모두 고르세요' : typeOf(rq) === 'order' ? '차례대로 누르세요' : ''
    $('rv-qchoices').innerHTML = sh.choices.map((c, i) => `<li><button data-i="${i}">${esc(c)}</button></li>`).join('')
    $('rv-qchoices').classList.remove('done')
    $('rv-qexp').textContent = ''; $('btn-rv-check').classList.toggle('hide', !(typeOf(rq) === 'multi' || typeOf(rq) === 'order'))
    $('rv-quiz').classList.remove('hide'); $('rv-quiz').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
  function judge() {
    if (!sh || !rq || !from) return
    const ok = isRight(sh, typeOf(rq) === 'multi' || typeOf(rq) === 'order' ? picks : picks[0])
    $('rv-qchoices').classList.add('done')
    $('rv-qchoices').querySelectorAll('button').forEach(x => { const i = +x.dataset.i!; x.classList.toggle('right', sh!.answers.includes(i) && typeOf(rq!) !== 'order') })
    $('rv-qexp').textContent = (ok ? '맞았습니다! 이 개념은 복습을 마쳤어요. ' : `정답은 「${answerText(rq)}」. `) + rq.explain
    if (ok) { markReviewed(from.id); did('review') }
  }
  $('rv-qchoices').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b || !rq || $('rv-qchoices').classList.contains('done')) return
    const i = +b.dataset.i!
    if (typeOf(rq) === 'multi') { picks = picks.includes(i) ? picks.filter(x => x !== i) : [...picks, i]; b.classList.toggle('on') }
    else if (typeOf(rq) === 'order') { if (!picks.includes(i)) { picks.push(i); b.classList.add('on'); b.dataset.n = String(picks.length) } }
    else { picks = [i]; if (!isRight(sh!, i)) b.classList.add('wrong'); judge() }
  })
  $('btn-rv-check').addEventListener('click', judge)
  $('btn-rv-next').addEventListener('click', drawReview)
  $('btn-close-review').addEventListener('click', () => close('review'))
  const openReview = () => { drawReview(); $('review').classList.remove('hide') }
  return { openLibrary, openReview }
}
