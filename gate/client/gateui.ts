// 일주문 관문: 도착 → 합장 → 문지기 인사 → 물음 → (정답) 문이 열림 / (오답) 잠시 앉아 숨 고르기 → 다시
// 꾸짖지 않는다. 기다리기를 강요하지 않는다(앉아 있는 동안에도 바로 다시 답할 수 있음).
import { linkedTitle } from './learnlog'
import type { World } from './world'
import type { Sound } from './audio'
import { speechText, type Voice } from './voice'
import { ICON } from './icons'
import { pickQuestion, present, markSeen, record, report, WORLD1, type Shown } from './quiz'
import { josa } from './worlds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const LEVEL = ['', '●○○', '●●○', '●●●']
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export type Phase = 'idle' | 'intro' | 'asking' | 'sitting' | 'opening' | 'done'

export interface GateDeps {
  world: () => World | null
  sound: () => Sound | null
  /** v12 도인 목소리 */
  voice: () => Voice | null
  toast: (t: string, ms?: number) => void
  onPhase: (p: Phase) => void
  /** 문이 열린 뒤 「문 안으로 들어가기」 */
  onEnter: () => void
  /** v14 석탑의 물음(제2관문)을 푼 뒤 「여정 마치기」 */
  onFinish: () => void
}

export function createGateUi(deps: GateDeps) {
  let phase: Phase = 'idle'
  let shown: Shown | null = null
  let lastId: string | undefined
  let hintsUsed = 0, tries = 0
  let wrong = new Set<number>()
  let introToken = 0
  /** 1 = 일주문 도인의 물음, 2 = 석탑의 물음(v14) */
  let mode: 1 | 2 = 1
  function setMode(m: 1 | 2) {
    mode = m
    $('q-kicker').textContent = m === 1 ? `제1관문 · ${WORLD1.gate}` : '제2관문 · 천왕문의 물음'
    $('btn-again').textContent = m === 1 ? '문 안으로 들어가기' : '여정 마치기'
  }
  let sayTimer = 0

  const setPhase = (p: Phase) => { phase = p; document.body.dataset.gate = p; deps.onPhase(p) }

  /** 말풍선 + 목소리. voiced=false 는 해설(“도인을 만났습니다” 같은 글)이라 글로만 보인다.
   *  v22: 읽기가 끝나고(그리고 최소 ms 가 지나고) 풀리는 Promise → 다음 말이 앞 말을 끊지 않는다 */
  function say(text: string, ms = 0, voiced = true): Promise<void> {
    const el = $('keeper-say')
    $('keeper-say-text').textContent = text
    const spoken = voiced ? deps.voice()?.say(text) ?? Promise.resolve() : Promise.resolve()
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
    const q = shown.q
    const lt = linkedTitle(q.concept)
    $('q-meta').textContent = `${q.field} · ${LEVEL[q.level] ?? ''}${lt ? ` · 길에서 배운 「${lt}」${josa(lt, "와", "과")} 이어진 물음` : ''}`
    $('q-text').textContent = q.q
    const list = $('q-choices'); list.innerHTML = ''
    shown.choices.forEach((c, i) => {
      const li = document.createElement('li')
      const b = document.createElement('button')
      b.className = 'qchoice'; b.dataset.i = String(i)
      b.innerHTML = `<i>${i + 1}</i><span></span>`
      b.querySelector('span')!.textContent = c
      if (wrong.has(i)) { b.classList.add('tried'); b.disabled = true; b.setAttribute('aria-label', `${c} (앞에서 고른 답)`) }
      b.addEventListener('click', () => choose(i))
      li.appendChild(b); list.appendChild(li)
    })
    renderHints()
    $('q-result').classList.add('hide'); $('q-after').classList.add('hide')
    $('q-foot').classList.remove('hide'); $('q-choices').classList.remove('hide')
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
    const left = shown.q.hints.length - hintsUsed
    $('lamp-n').textContent = String(left)
    $<HTMLButtonElement>('btn-lamp').disabled = left <= 0
  }

  /** 지금 창에 보이는 것(물음 또는 풀이)을 도인 목소리로 */
  function speakNow(force = false) {
    if (!shown) return
    const v = deps.voice(); if (!v) return
    if (phase === 'done') {
      // 풀이에 정답 말이 이미 들어 있으면 「답은 …」을 붙이지 않는다(같은 말 두 번 읽기 방지)
      const ans = shown.q.choices[shown.q.answer], ex = shown.q.explain
      const has = speechText(ex).replace(/[\s,]/g, '').includes(speechText(ans).replace(/[\s,]/g, ''))
      v.say(has ? ex : `답은, ${ans}. ${ex}`, force)
    }
    else v.say(shown.q.q, force)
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
    shown = present(q); hintsUsed = 0; tries = 0; wrong = new Set()
    render()
  }

  // ── 고르기 ──
  async function choose(i: number) {
    if (phase !== 'asking' || !shown || wrong.has(i)) return
    deps.sound()?.moktak(); deps.voice()?.stop()
    tries++
    const btn = $('q-choices').querySelector<HTMLButtonElement>(`button[data-i="${i}"]`)
    $('q-choices').querySelectorAll('button').forEach(b => (b as HTMLButtonElement).disabled = true)
    btn?.classList.add('picked')
    await sleep(520)
    if (i === shown.answer) correct(btn)
    else miss(i, btn)
  }

  async function correct(btn: HTMLButtonElement | null) {
    if (!shown) return
    btn?.classList.add('right')
    record(shown.q.id, true, tries, hintsUsed); markSeen(shown.q.id)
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
    $('q-answer').textContent = shown.q.choices[shown.q.answer]
    $('q-explain').textContent = shown.q.explain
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
    wrong.add(i)
    record(shown.q.id, false, tries, hintsUsed)
    await sleep(600)
    closeSheet()
    setPhase('sitting')
    deps.world()?.sit()
    say('서두르지 않아도 됩니다. 잠시 앉아 숨을 세 번 바라보세요.', 4200)
    const left = shown.q.hints.length - hintsUsed
    $<HTMLButtonElement>('btn-sit-lamp').disabled = left <= 0
    $('sit-panel').classList.remove('hide')
    const ring = $('breath'); ring.classList.remove('run'); void ring.offsetWidth; ring.classList.add('run')
  }

  async function backFromSit(withHint: boolean, fresh: boolean) {
    if (phase !== 'sitting') return
    $('sit-panel').classList.add('hide'); hideSay()
    if (fresh) newQuestion()
    else if (withHint && shown && hintsUsed < shown.q.hints.length) hintsUsed++
    await deps.world()?.stand()
    render()
    setPhase('asking')
    hideSay(); openSheet(); speakNow()
  }

  // ── 버튼 ──
  $('btn-lamp').addEventListener('click', () => {
    if (!shown || phase !== 'asking' || hintsUsed >= shown.q.hints.length) return
    hintsUsed++; deps.sound()?.chime(); renderHints()
    $('q-hint').lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
  $('btn-friend').addEventListener('click', () => deps.toast('친구에게 묻기는 원브레인월드 로그인과 함께 열립니다', 2800))
  $('btn-sit-again').addEventListener('click', () => backFromSit(false, false))
  $('btn-sit-lamp').addEventListener('click', () => backFromSit(true, false))
  $('btn-sit-new').addEventListener('click', () => backFromSit(false, true))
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
    if (phase === 'asking' && !$('gate-quiz').classList.contains('hide') && /^[1-4]$/.test(e.key)) choose(+e.key - 1)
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
      shown = null; setMode(1); setPhase('idle')
    },
  }
}
