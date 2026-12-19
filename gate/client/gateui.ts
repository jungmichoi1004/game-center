// 일주문 관문: 도착 → 합장 → 문지기 인사 → 물음 → (정답) 문이 열림 / (오답) 잠시 앉아 숨 고르기 → 다시
// 꾸짖지 않는다. 기다리기를 강요하지 않는다(앉아 있는 동안에도 바로 다시 답할 수 있음).
import { linkedTitle, TEACHINGS } from './learnlog'
import type { World } from './world'
import type { Sound } from './audio'
import { speechText, type Voice } from './voice'
import { ICON } from './icons'
import { pickQuestion, present, markSeen, record, report, WORLD1, isRight, answerText, isDraft, type Shown } from './quiz'
import { josa } from './worlds'
import { COST, spend, lamps, useLamp, totalCredit } from './credits'
import { createAskFriend } from './askfriend'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
/** v29 난이도 다섯 단계(§31): 입문·초급·중급·고급·심화 */
const LEVEL = ['', '입문', '초급', '중급', '고급', '심화']
const DOTS = (n: number) => '●'.repeat(n) + '○'.repeat(Math.max(0, 5 - n))
/** v29 오답 뒤 숨 고르기(§36): 첫 오답 15초, 두 번째 20초. 자유 여행에서는 기다리지 않고 바로 다시 답할 수 있다 */
const SIT_SEC = [15, 20]
const CIRCLED = ['①', '②', '③', '④', '⑤']
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export type Phase = 'idle' | 'intro' | 'asking' | 'sitting' | 'opening' | 'done'

export interface GateDeps {
  world: () => World | null
  /** v29 지금 세계 번호(친구에게 묻기 카드) */
  worldN?: () => number
  sound: () => Sound | null
  /** v12 도인 목소리 */
  voice: () => Voice | null
  /** v43 지금 말하는 사람(1 관문 문지기 · 2 천왕문 큰스님)의 남녀 */
  who?: (mode: 1 | 2) => 'm' | 'f' | 'n'
  toast: (t: string, ms?: number) => void
  onPhase: (p: Phase) => void
  /** 문이 열린 뒤 「문 안으로 들어가기」 */
  onEnter: () => void
  /** v14 석탑의 물음(제2관문)을 푼 뒤 「여정 마치기」 */
  onFinish: () => void
  /** v30 지혜 경주 중인가(오답 명상을 건너뛸 수 없음, 친구에게 묻기 60초) */
  race?: () => boolean
  /** v30 제1관문 정답(경주 도착) · 오답 · 힌트 · 친구에게 묻기 */
  onCorrect?: (sh: Shown, pick: number[]) => void
  onMiss?: () => void
  onHint?: () => void
  onAsk?: () => void
}

export function createGateUi(deps: GateDeps) {
  let phase: Phase = 'idle'
  let shown: Shown | null = null
  let lastId: string | undefined
  let hintsUsed = 0, tries = 0, misses = 0
  let wrong = new Set<number>()
  /** v29 복수 정답: 고른 자리들 / 순서 배열: 고른 차례 */
  let picks: number[] = []
  let shownAt = 0
  let sitTimer = 0
  let introToken = 0
  /** 1 = 일주문 도인의 물음, 2 = 석탑의 물음(v14) */
  let mode: 1 | 2 = 1
  function setMode(m: 1 | 2) {
    mode = m
    $('q-kicker').textContent = m === 1 ? `제1관문 · ${WORLD1.gate}` : '제2관문 · 천왕문의 물음'
    $('btn-again').textContent = m === 1 ? (racing() ? '경주 기록 보기' : '문 안으로 들어가기') : '여정 마치기'
  }
  let sayTimer = 0
  const worldNo = () => deps.worldN?.() ?? 1
  const racing = () => !!deps.race?.()
  /** v30 경주: 오답 명상이 끝나기 전에는 다시 답할 수 없다(경기 시간은 계속 흐름 §36) */
  let sitLeft = 0
  let lastPick: number[] = []
  let askedThis = false

  const V = () => { const v = deps.voice(); if (v && deps.who) v.who = deps.who(mode); return v }
  const setPhase = (p: Phase) => { phase = p; document.body.dataset.gate = p; deps.onPhase(p) }

  /** 말풍선 + 목소리. voiced=false 는 해설(“도인을 만났습니다” 같은 글)이라 글로만 보인다.
   *  v22: 읽기가 끝나고(그리고 최소 ms 가 지나고) 풀리는 Promise → 다음 말이 앞 말을 끊지 않는다 */
  function say(text: string, ms = 0, voiced = true): Promise<void> {
    const el = $('keeper-say')
    $('keeper-say-text').textContent = text
    const spoken = voiced ? V()?.say(text) ?? Promise.resolve() : Promise.resolve()
    el.classList.remove('hide'); void el.offsetWidth; el.classList.add('show')
    clearTimeout(sayTimer)
    const min = sleep(ms)
    const all = Promise.all([spoken, min]).then(() => {})
    if (ms) void all.then(() => { if ($('keeper-say-text').textContent === text) hideSay() })
    return all
  }
  function hideSay() { const el = $('keeper-say'); el.classList.remove('show'); clearTimeout(sayTimer); sayTimer = window.setTimeout(() => el.classList.add('hide'), 300) }

  // ── 문제 그리기 ──
  function render() {
    if (!shown) return
    const q = shown.q, ty = shown.type
    const lt = linkedTitle(q.concept)
    $('q-meta').textContent = `${q.field}${q.topic ? ` · ${q.topic}` : ''} · ${LEVEL[q.level] ?? ''} ${DOTS(q.level)}${lt ? ` · 길에서 배운 「${lt}」${josa(lt, "와", "과")} 이어진 물음` : ''}`
    $('q-draft').classList.toggle('hide', !isDraft(q))
    $('q-credit').textContent = `크레딧 ${totalCredit()}`
    $('q-text').textContent = q.q
    $('q-how').textContent = ty === 'multi' ? '맞는 것을 모두 고른 뒤 「정답 제출」' : ty === 'order' ? '차례대로 눌러 번호를 매긴 뒤 「정답 제출」' : ty === 'ox' ? '맞으면 「맞습니다」, 틀리면 「아닙니다」' : ''
    $('q-how').classList.toggle('hide', !$('q-how').textContent)
    const list = $('q-choices'); list.innerHTML = ''
    list.className = ty === 'ox' ? 'ox' : ''
    shown.choices.forEach((c, i) => {
      const li = document.createElement('li')
      const b = document.createElement('button')
      b.className = 'qchoice' + (ty === 'multi' || ty === 'order' ? ' sel' : ''); b.dataset.i = String(i)
      b.innerHTML = `<i>${ty === 'ox' ? (i === 0 ? 'O' : 'X') : i + 1}</i><span></span><em class="fr hide"></em>`
      b.querySelector('span')!.textContent = c
      if (wrong.has(i)) { b.classList.add('tried'); b.disabled = true; b.setAttribute('aria-label', `${c} (앞에서 고른 답)`) }
      b.addEventListener('click', () => choose(i))
      li.appendChild(b); list.appendChild(li)
    })
    $('q-submit').classList.toggle('hide', ty !== 'multi' && ty !== 'order')
    syncPicks()
    renderHints()
    ask.paint()
    $('q-result').classList.add('hide'); $('q-after').classList.add('hide')
    $('q-foot').classList.remove('hide'); $('q-choices').classList.remove('hide')
  }
  /** 복수 정답·순서 배열에서 고른 것 표시 */
  function syncPicks() {
    if (!shown) return
    const ty = shown.type
    $('q-choices').querySelectorAll<HTMLButtonElement>('button.qchoice').forEach(b => {
      const i = +b.dataset.i!, k = picks.indexOf(i)
      b.classList.toggle('on', k >= 0)
      b.setAttribute('aria-pressed', String(k >= 0))
      if (ty === 'order') b.querySelector('i')!.textContent = k >= 0 ? CIRCLED[k] ?? String(k + 1) : '·'
    })
    const need = ty === 'order' ? shown.choices.length : 1
    $<HTMLButtonElement>('btn-submit').disabled = picks.length < need
    $('btn-order-reset').classList.toggle('hide', ty !== 'order' || !picks.length)
  }
  function renderHints() {
    if (!shown) return
    const box = $('q-hint')
    box.innerHTML = ''
    for (let i = 0; i < hintsUsed; i++) {
      const p = document.createElement('p'); p.innerHTML = `${ICON.lamp}<span></span>`
      p.querySelector('span')!.textContent = shown.q.hints[i]; box.appendChild(p)
    }
    box.classList.toggle('hide', hintsUsed === 0)
    const left = shown.q.hints.length - hintsUsed, l = lamps()
    $('lamp-n').textContent = String(l)
    // 등불이 있으면 등불로, 없으면 크레딧(1단계 5 · 2단계 10)
    $('hint-cost').textContent = left <= 0 ? '힌트를 다 봤어요' : l > 0 ? '등불 1개' : `${hintsUsed === 0 ? COST.hint1 : COST.hint2} 크레딧`
    $<HTMLButtonElement>('btn-lamp').disabled = left <= 0
    $('btn-swap').querySelector('em')!.textContent = String(COST.swap)
  }
  /** 다음 힌트 하나 열기(등불 → 크레딧). 크레딧이 모자라면 false */
  function takeHint(): boolean {
    if (!shown || hintsUsed >= shown.q.hints.length) return false
    if (!useLamp() && !spend(hintsUsed === 0 ? 'hint1' : 'hint2', shown.q.id)) {
      deps.toast('크레딧이 모자랍니다. 친구에게 묻거나, 앉아 숨을 고른 뒤 보충 학습으로 계속 갈 수 있어요', 3600)
      return false
    }
    hintsUsed++
    deps.onHint?.()
    $('q-credit').textContent = `크레딧 ${totalCredit()}`
    return true
  }

  /** 지금 창에 보이는 것(물음 또는 풀이)을 도인 목소리로 */
  function speakNow(force = false) {
    if (!shown) return
    const v = V(); if (!v) return
    if (phase === 'done') {
      // 풀이에 정답 말이 이미 들어 있으면 「답은 …」을 붙이지 않는다(같은 말 두 번 읽기 방지)
      const ans = answerText(shown.q), ex = shown.q.explain
      const has = speechText(ex).replace(/[\s,]/g, '').includes(speechText(ans).replace(/[\s,]/g, ''))
      v.say(has ? ex : `답은, ${ans}. ${ex}`, force)
    }
    else v.say(shown.type === 'ox' ? `참일까요, 거짓일까요. ${shown.q.q}` : shown.q.q, force)
  }
  $('btn-listen').addEventListener('click', () => speakNow(true))

  function openSheet() {
    $('gate-quiz').classList.remove('hide')
    requestAnimationFrame(() => $('gate-quiz').classList.add('show'))
  }
  function closeSheet() { $('gate-quiz').classList.remove('show'); $('gate-quiz').classList.add('hide') }

  function newQuestion() {
    const q = pickQuestion(lastId)
    lastId = q.id
    ask.end(false)   // 앞 물음을 친구에게 물었으면 닫는다(그 답이 새 물음으로 넘어오지 않게)
    askedThis = false
    shown = present(q); hintsUsed = 0; tries = 0; misses = 0; wrong = new Set(); picks = []; shownAt = performance.now()
    render()
  }

  // ── 고르기 ──
  async function choose(i: number) {
    if (phase !== 'asking' || !shown || wrong.has(i)) return
    // v29 복수 정답·순서 배열: 누르면 고르기/빼기, 「정답 제출」로 답한다
    if (shown.type === 'multi' || shown.type === 'order') {
      const k = picks.indexOf(i)
      if (k >= 0) picks = shown.type === 'order' ? picks.slice(0, k) : picks.filter(v => v !== i)
      else picks.push(i)
      deps.sound()?.moktak(); syncPicks(); return
    }
    deps.sound()?.moktak(); V()?.stop()
    tries++
    const btn = $('q-choices').querySelector<HTMLButtonElement>(`button[data-i="${i}"]`)
    $('q-choices').querySelectorAll('button').forEach(b => (b as HTMLButtonElement).disabled = true)
    btn?.classList.add('picked')
    lastPick = [i]
    await sleep(520)
    if (isRight(shown, i)) correct(btn)
    else miss(i, btn)
  }
  async function submit() {
    if (phase !== 'asking' || !shown || (shown.type !== 'multi' && shown.type !== 'order')) return
    deps.sound()?.moktak(); V()?.stop()
    tries++
    $('q-choices').querySelectorAll('button').forEach(b => (b as HTMLButtonElement).disabled = true)
    $<HTMLButtonElement>('btn-submit').disabled = true
    lastPick = picks.slice()
    await sleep(420)
    if (isRight(shown, picks)) correct(null)
    else { picks = []; miss(-1, null) }
  }

  async function correct(btn: HTMLButtonElement | null) {
    if (!shown) return
    btn?.classList.add('right')
    if (!btn) $('q-choices').querySelectorAll('button.on').forEach(b => b.classList.add('right'))
    record(shown.q.id, true, tries, hintsUsed, performance.now() - shownAt); markSeen(shown.q.id)
    ask.end(true)
    if (mode === 1) deps.onCorrect?.(shown, lastPick)
    setPhase('opening')
    await sleep(700)
    closeSheet()
    let said: Promise<void>
    if (mode === 1) {
      said = say('그렇습니다. 문이 열립니다.', 2600)
      deps.world()?.openGate(); deps.sound()?.gateOpen()
    } else {
      said = say('그렇습니다. 천왕문이 열립니다.', 2600)
      deps.world()?.openGate2(); deps.sound()?.gateOpen()
    }
    $('glow-burst').classList.remove('show'); void $('glow-burst').offsetWidth; $('glow-burst').classList.add('show')
    await said; await sleep(250)
    // 풀이 보여주기
    $('q-res-title').textContent = mode === 1 ? '문이 열렸습니다' : '천왕문이 열렸습니다'
    $('q-res-title').className = 'qres-title ok'
    $('q-answer').textContent = answerText(shown.q)
    $('q-explain').textContent = shown.q.explain
    // v29 다른 보기는 왜 아닌가(§33 오답별 설명)
    const why = $('q-why'); why.innerHTML = ''
    const ws = shown.q.why ?? []
    shown.order.forEach(oi => { const w = ws[oi]; if (!w) return; const li = document.createElement('li'); li.innerHTML = '<b></b><span></span>'; li.querySelector('b')!.textContent = shown!.q.choices[oi]; li.querySelector('span')!.textContent = w; why.appendChild(li) })
    $('q-why-box').classList.toggle('hide', !why.children.length)
    const refs = $('q-refs'); refs.innerHTML = ''
    for (const r of shown.q.refs) { const li = document.createElement('li'); li.textContent = r.t; refs.appendChild(li) }
    $('q-choices').classList.add('hide'); $('q-hint').classList.add('hide'); $('q-foot').classList.add('hide')
    $('q-result').classList.remove('hide'); $('q-after').classList.remove('hide')
    $('q-text').classList.add('small')
    setPhase('done')
    openSheet()
    speakNow()
  }

  async function miss(i: number, btn: HTMLButtonElement | null) {
    if (!shown) return
    btn?.classList.add('soft-wrong')
    if (i >= 0) wrong.add(i)
    misses++
    deps.onMiss?.()
    record(shown.q.id, false, tries, hintsUsed)
    await sleep(600)
    closeSheet()
    setPhase('sitting')
    deps.world()?.sit()
    say('서두르지 않아도 됩니다. 잠시 앉아 숨을 세 번 바라보세요.', 4200)
    const left = shown.q.hints.length - hintsUsed
    $<HTMLButtonElement>('btn-sit-lamp').disabled = left <= 0
    // 두 번 넘게 틀리면 보충 학습 후 새 물음(무료), 그 전에는 문제 바꾸기(15 크레딧)
    const study = misses >= 2
    $('btn-sit-new').innerHTML = study ? '보충 학습 후 새 물음' : `다른 물음 <em>${COST.swap}</em>`
    $('btn-sit-new').classList.toggle('gold', study); $('btn-sit-new').classList.toggle('ghost', !study)
    $('sit-panel').classList.remove('hide')
    const ring = $('breath'); ring.classList.remove('run'); void ring.offsetWidth; ring.classList.add('run')
    // 숨 고르기 시간(첫 오답 15초 · 두 번째 20초). 자유 여행이라 기다리지 않고 바로 답해도 된다
    let sec = SIT_SEC[Math.min(misses, SIT_SEC.length) - 1] ?? SIT_SEC[SIT_SEC.length - 1]
    clearInterval(sitTimer)
    $('breath-sec').textContent = `${sec}초`
    // v30 경주: 숨 고르기가 끝날 때까지 다시 답하기·힌트·다른 물음 버튼을 잠근다(경기 시간은 계속 흐른다)
    const lock = (on: boolean) => { for (const id of ['btn-sit-again', 'btn-sit-lamp', 'btn-sit-new']) $<HTMLButtonElement>(id).toggleAttribute('data-wait', on); $('sit-race').classList.toggle('hide', !on) }
    sitLeft = racing() ? sec : 0
    lock(sitLeft > 0)
    sitTimer = window.setInterval(() => { sec--; sitLeft = Math.max(0, sitLeft - 1); if (!sitLeft) lock(false); $('breath-sec').textContent = sec > 0 ? `${sec}초` : ''; if (sec <= 0 || phase !== 'sitting') { clearInterval(sitTimer); lock(false); sitLeft = 0 } }, 1000)
  }
  /** v29 보충 학습(§36 반복 오답): 이 물음의 개념 힌트와 이어진 가르침 요약을 보여 준 뒤 새 물음 */
  function openStudy() {
    if (!shown) return
    const q = shown.q, t = TEACHINGS.find(x => x.concepts.includes(q.concept))
    $('study-kicker').textContent = `${q.field}${q.topic ? ` · ${q.topic}` : ''}`
    const ul = $('study-list'); ul.innerHTML = ''
    const add = (b: string, txt: string) => { const li = document.createElement('li'); li.innerHTML = '<b></b><p></p>'; li.querySelector('b')!.textContent = b; li.querySelector('p')!.textContent = txt; ul.appendChild(li) }
    add('관련 개념', q.hints[0]); add('살펴볼 점', q.hints[1])
    if (t) add(`가르침 「${t.title}」`, t.summary)
    $('study').classList.remove('hide')
    V()?.say([q.hints[0], q.hints[1], t?.summary].filter(Boolean).join(' '))
  }

  async function backFromSit(withHint: boolean, fresh: boolean) {
    if (phase !== 'sitting') return
    if (sitLeft > 0) { deps.toast(`경주 중에는 숨 고르기를 마친 뒤 다시 답합니다 · ${sitLeft}초`, 1800); return }
    if (withHint && shown && hintsUsed < shown.q.hints.length && !takeHint()) return
    $('sit-panel').classList.add('hide'); hideSay(); clearInterval(sitTimer)
    if (fresh) newQuestion()
    await deps.world()?.stand()
    render()
    setPhase('asking')
    hideSay(); openSheet(); speakNow()
  }

  // ── 버튼 ──
  function hintNow() {
    if (!shown || phase !== 'asking' || hintsUsed >= shown.q.hints.length) return
    if (!takeHint()) return
    deps.sound()?.chime(); renderHints()
    $('q-hint').lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  $('btn-lamp').addEventListener('click', hintNow)
  $('btn-submit').addEventListener('click', () => void submit())
  $('btn-order-reset').addEventListener('click', () => { picks = []; syncPicks() })
  // v29 친구에게 묻기(§38~40): 공유 → 친구 답이 보기 옆에 「친구 n」으로 쌓인다. 답은 늘 내가 직접 고른다
  const ask = createAskFriend({
    shown: () => shown, toast: deps.toast, world: () => worldNo(), race: racing,
    // 「다수 의견으로 도전」: 그 보기를 표시만 하고 제출은 하지 않는다
    suggest: (pick) => { if (!shown) return; if (shown.type === 'multi' || shown.type === 'order') { picks = pick.filter(i => !wrong.has(i)); syncPicks() } else { const b = $('q-choices').querySelector(`button[data-i="${pick[0]}"]`); b?.classList.add('fr-top'); b?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } },
    hint: () => hintNow(),
  })
  $('btn-friend').addEventListener('click', () => { if (shown && phase === 'asking') { if (!askedThis) { askedThis = true; deps.onAsk?.() } ask.open() } })
  // v29 문제 바꾸기(15 크레딧)
  $('btn-swap').addEventListener('click', () => {
    if (!shown || phase !== 'asking') return
    if (!spend('swap', shown.q.id)) { deps.toast(`문제를 바꾸려면 ${COST.swap} 크레딧이 필요합니다. 친구에게 묻기는 무료예요`, 3200); return }
    deps.sound()?.chime(); newQuestion(); speakNow(true)
  })
  $('btn-sit-again').addEventListener('click', () => backFromSit(false, false))
  $('btn-sit-lamp').addEventListener('click', () => backFromSit(true, false))
  $('btn-sit-new').addEventListener('click', () => {
    if (phase !== 'sitting' || !shown) return
    if (sitLeft > 0) { deps.toast(`숨 고르기를 마친 뒤 고를 수 있어요 · ${sitLeft}초`, 1800); return }
    if (misses >= 2) { openStudy(); return }
    if (!spend('swap', shown.q.id)) { deps.toast(`다른 물음은 ${COST.swap} 크레딧이에요. 한 번 더 틀리면 보충 학습 후 새 물음을 무료로 받습니다`, 3600); return }
    void backFromSit(false, true)
  })
  $('btn-study-go').addEventListener('click', () => { $('study').classList.add('hide'); V()?.stop(); void backFromSit(false, true) })
  $('btn-q-close').addEventListener('click', () => {
    // 물음 창을 잠시 내려 문과 문지기를 본다(하단 버튼으로 다시 열 수 있음)
    closeSheet(); deps.onPhase(phase)
  })
  $('btn-stay').addEventListener('click', () => { closeSheet(); deps.onPhase(phase) })
  $('btn-again').addEventListener('click', () => { closeSheet(); if (mode === 1) deps.onEnter(); else { setPhase('idle'); deps.onFinish() } })

  // 신고
  $('btn-report').addEventListener('click', () => { if (shown) $('report-sheet').classList.remove('hide') })
  $('report-sheet').addEventListener('click', e => {
    const t = e.target as HTMLElement
    if (t === $('report-sheet') || t.closest('#btn-report-cancel')) { $('report-sheet').classList.add('hide'); return }
    const b = t.closest<HTMLButtonElement>('button[data-reason]')
    if (b && shown) { report(shown, b.dataset.reason!); $('report-sheet').classList.add('hide'); deps.toast('알려 주셔서 고맙습니다. 살펴보고 고치겠습니다', 2800) }
  })
  window.addEventListener('keydown', e => {
    if (phase === 'asking' && !$('gate-quiz').classList.contains('hide') && /^[1-5]$/.test(e.key) && shown && +e.key <= shown.choices.length) choose(+e.key - 1)
  })

  $('btn-skip').addEventListener('click', () => { introToken++; finishIntro() })
  function finishIntro() {
    $('btn-skip').classList.add('hide')
    if (phase !== 'intro') return
    setPhase('asking')
    // 말풍선을 먼저 읽게 한 뒤 물음 창을 올린다(작은 화면에서 말풍선과 창이 겹치지 않게)
    const tok = introToken
    void say(mode === 1 ? `${WORLD1.gate}을 지나려면 마음의 물음 하나에 답해 주십시오.` : '천왕문의 물음에 답하면 첫 여정이 마무리됩니다.', 1600)
      .then(() => sleep(250))
      .then(() => { if (tok !== introToken || phase !== 'asking') return; hideSay(); openSheet(); speakNow() })
  }

  return {
    get phase() { return phase },
    get mode() { return mode },
    /** v14 석탑 마당에 닿아 합장한 뒤: 석탑에 새겨진 두 번째 물음 */
    async arrive2() {
      const tok = ++introToken
      setMode(2)
      newQuestion(); $('q-text').classList.remove('small')
      setPhase('intro')
      $('btn-skip').classList.remove('hide')
      // v17 천왕문 큰스님: 아이의 합장에 답례(이미 끝났으면 바로)한 뒤 한마디
      const w = deps.world()
      if (w) await w.bigmonk.done()
      if (tok !== introToken) return
      await say('허허, 여기까지 잘 왔구나.', 1800); if (tok !== introToken) return
      await sleep(250); if (tok !== introToken) return
      await say('큰스님이 천왕문 기둥의 글귀를 가리킵니다. 가만히 읽어 봅니다.', 2600, false); if (tok !== introToken) return
      finishIntro()
    },
    /** 일주문 앞에 멈춘 순간 */
    async arrive() {
      const tok = ++introToken
      setMode(1)
      newQuestion(); $('q-text').classList.remove('small')
      setPhase('intro')
      $('btn-skip').classList.remove('hide')
      await sleep(900); if (tok !== introToken) return
      const w = deps.world()
      // 도인과 마주 서서 서로 합장(수행자 합장 + 도인 답례)
      void say(`${WORLD1.keeper}${josa(WORLD1.keeper, '를', '을')} 만났습니다. 두 손 모아 예를 올립니다.`, 2600, false)
      if (w) {
        const both = w.greet()
        await sleep(2800); if (tok !== introToken) return
        await say('먼 길 오셨습니다.', 1800); if (tok !== introToken) return
        await both
      }
      if (tok !== introToken) return
      await sleep(400); if (tok !== introToken) return
      finishIntro()
    },
    /** 하단 버튼에서 물음 창 다시 열기 */
    reopen() {
      if (phase === 'asking' || phase === 'done') openSheet()
      else if (phase === 'sitting') void backFromSit(false, false)
    },
    get sheetOpen() { return !$('gate-quiz').classList.contains('hide') },
    reset() {
      introToken++; closeSheet(); hideSay()
      $('sit-panel').classList.add('hide'); $('btn-skip').classList.add('hide'); $('report-sheet').classList.add('hide')
      ask.end(false); $('study').classList.add('hide'); clearInterval(sitTimer); sitLeft = 0
      shown = null; setMode(1); setPhase('idle')
    },
  }
}
