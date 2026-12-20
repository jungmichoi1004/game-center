// v32 공동 지혜의 문(원본 지시서 §42): 세 수행자가 모이면 스님이 나타나 한 사람에게 하나씩 불교·명상·뇌과학 물음을 낸다.
//  모두 풀면 특별한 문이 열리고, 숨은 세계(연화장)를 함께 걷는다.
//  · 같은 세 사람이면 모두의 기기가 같은 씨앗(임시 번호 셋을 정렬해 만든 값)으로 같은 분야 나눔·같은 물음을 고른다
//  · 서로의 상태(함께함·푸는 중·풀었음·다음에)는 함께 걷기 소식(presence coop)으로 나눈다
//  · 참가자가 모자라거나 한 사람이 「다음에」를 누르면 조용히 닫힌다. 기본 여행을 막지 않는다
//  · 정답은 서버가 다시 확인하고, 셋 다 풀었을 때 하루 한 번 크레딧 3
import type { World } from './world'
import type { Together } from './together'
import type { Sound } from './audio'
import { coopPool, present, isRight, type Shown } from './quiz'
import { serverOn, api } from './net'
import { bondEvent } from './bonds'
import { dayKey } from './learnlog'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const FIELDS = ['불교', '명상', '뇌과학'] as const
const GATHER_M = 10, GATHER_S = 8, WAIT_S = 30, RETRY_S = 8
const qs = new URLSearchParams(location.search)
const FORCE = qs.get('coop') === '1'

export interface CoopDeps {
  world: () => World | null
  together: () => Together | null
  sound: () => Sound | null
  toast: (t: string, ms?: number) => void
  bubble: (t: string, ms?: number) => void
  addCredit: (n: number) => void
  worldN: () => number
  /** 다른 일 중인가(가르침·관문·경주·앉기) */
  blocked: () => boolean
  onBusy: (b: boolean) => void
  /** 숨은 세계로 */
  enterHidden: (seed: string) => void
}
type St = 'idle' | 'invite' | 'wait' | 'quiz' | 'sit' | 'solved' | 'open'
interface Seat { id: string; name: string; field: string; me: boolean }

function hash8(s: string) { let h = 2166136261 >>> 0; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 } return h.toString(16).padStart(8, '0') }
function rng(seed: number) { let a = seed >>> 0 || 1; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 } }

export class Coop {
  st: St = 'idle'
  private gatherT = 0
  private offered = false
  private seats: Seat[] = []
  private seed = ''
  private waitT = 0
  private sh: Shown | null = null
  private tries = 0
  private sitT = 0
  private pick = -1
  private demoTimers: number[] = []
  private credited = false

  constructor(private o: CoopDeps) {
    $('btn-coop-yes').addEventListener('click', () => this.accept())
    $('btn-coop-no').addEventListener('click', () => this.close('decline'))
    $('btn-coop-check').addEventListener('click', () => void this.check())
    $('btn-coop-go').addEventListener('click', () => { const s = this.seed; this.close('go'); this.o.enterHidden(s) })
    $('btn-coop-stay').addEventListener('click', () => this.close('stay'))
    $('btn-coop-leave').addEventListener('click', () => this.close('decline'))
  }
  get busy() { return this.st === 'wait' || this.st === 'quiz' || this.st === 'sit' || this.st === 'solved' || this.st === 'open' }
  /** 새 여정마다 한 번 */
  newJourney() { this.offered = false; this.gatherT = 0 }
  private tg() { return this.o.together() }
  private set(v: 'i' | 'q' | 'ok' | 'd' | null) { const tg = this.tg(); if (tg) tg.coop = v && this.seed ? `C${this.seed}:${v}` : null }

  update(dt: number) {
    const tg = this.tg(), w = this.o.world()
    if (!tg || !w) return
    if (this.st === 'idle') {
      if (this.offered || this.o.blocked() || w.d < 30 || w.arrived) { this.gatherT = 0; return }
      const near = tg.nearby(GATHER_M).filter(x => !x.learn)
      this.gatherT = near.length >= 2 ? this.gatherT + dt : 0
      if (this.gatherT >= (FORCE ? 2 : GATHER_S)) this.invite(near.slice(0, 2))
      return
    }
    if (this.st === 'wait' || this.st === 'quiz' || this.st === 'sit' || this.st === 'solved') {
      this.paintSeats()
      const others = this.seats.filter(s => !s.me).map(s => tg.who(s.id))
      if (others.some(x => !x) || others.some(x => this.stateOf(x!.coop) === 'd')) { this.o.toast('함께하던 수행자가 자리를 떠났습니다 · 공동 지혜의 문은 다음에 열어요', 3000); this.close('lost'); return }
      if (this.st === 'wait') {
        this.waitT += dt
        if (others.every(x => ['i', 'q', 'ok'].includes(this.stateOf(x!.coop)))) this.startQuiz()
        else if (this.waitT > WAIT_S) { this.o.toast('세 사람이 다 모이지 못했습니다 · 다음 기회에 함께 열어요', 3000); this.close('lost') }
      }
      if (this.st === 'sit') { this.sitT -= dt; $('coop-msg').textContent = `숨을 한 번 고르세요 · ${Math.ceil(this.sitT)}초 뒤 같은 분야의 새 물음`; if (this.sitT <= 0) this.nextQuestion() }
      if (this.st === 'solved' && others.every(x => this.stateOf(x!.coop) === 'ok')) void this.opened()
    }
  }
  private stateOf(v: string | null | undefined) { const m = v && /^C([0-9a-f]{8}):(i|q|ok|d)$/.exec(v); return m && m[1] === this.seed ? m[2] : '' }

  private invite(near: { id: string; name: string }[]) {
    const tg = this.tg()!
    this.offered = true
    const myId = tg.myTag ?? 'me'
    const ids = [myId, ...near.map(n => n.id)].sort()
    this.seed = hash8(ids.join('|') + ':' + dayKey())
    this.seats = ids.map((id, i) => ({ id, field: FIELDS[i], me: id === myId, name: id === myId ? '나' : near.find(n => n.id === id)?.name ?? '길벗' }))
    this.st = 'invite'
    this.o.sound()?.bell()
    $('coop-kicker').textContent = '공동 지혜의 문'
    $('coop-title').textContent = '세 수행자가 한자리에 모였습니다'
    $('coop-text').textContent = '스님이 합장하며 말합니다. 「세 분이 함께 오셨군요. 한 분은 불교, 한 분은 명상, 한 분은 뇌과학의 물음을 풀어 보시지요. 모두 풀면 숨은 세계로 가는 문이 열립니다.」'
    this.paintSeats()
    $('coop-invite-btns').classList.remove('hide'); $('coop-q').classList.add('hide'); $('coop-open-btns').classList.add('hide')
    $('btn-coop-leave').classList.add('hide')
    $('coop').classList.remove('hide')
    this.o.toast('세 수행자가 모이자 은은한 범종 소리와 함께 스님이 나타났습니다', 3200)
  }
  private accept() {
    this.st = 'wait'; this.waitT = 0
    this.set('i'); this.o.onBusy(true)
    const w = this.o.world(); if (w) { w.walking = false; w.running = false }
    $('coop-invite-btns').classList.add('hide'); $('btn-coop-leave').classList.remove('hide')
    $('coop-msg').textContent = '다른 두 수행자의 대답을 기다립니다'
    const tg = this.tg()
    // 미리보기 길벗: 곧 함께하고, 저마다 물음을 푼다
    if (tg?.demo) {
      tg.botsNear(w?.d ?? 0)
      this.seats.filter(s => !s.me).forEach((s, i) => {
        this.demoTimers.push(window.setTimeout(() => this.tg()?.botCoop(s.id, `C${this.seed}:i`), 1200 + i * 700))
        this.demoTimers.push(window.setTimeout(() => this.tg()?.botCoop(s.id, `C${this.seed}:q`), 3500 + i * 500))
        this.demoTimers.push(window.setTimeout(() => this.tg()?.botCoop(s.id, `C${this.seed}:ok`), (FORCE ? 6000 : 9000) + i * 3500))
      })
    }
  }
  private startQuiz() { this.st = 'quiz'; this.tries = 0; this.nextQuestion() }
  private nextQuestion() {
    const mine = this.seats.find(s => s.me)!
    const pool = coopPool(mine.field, this.o.worldN())
    if (!pool.length) { this.solved(); return }
    const r = rng(parseInt(this.seed, 16) + this.tries * 7919)
    const q = pool[Math.floor(r() * pool.length)]
    this.sh = present(q, r); this.pick = -1
    this.st = 'quiz'; this.set('q')
    $('coop-q').classList.remove('hide')
    $('coop-field').textContent = `나의 물음 · ${mine.field}`
    $('coop-qtext').textContent = q.q
    const ol = $('coop-choices'); ol.innerHTML = ''
    this.sh.choices.forEach((c, i) => {
      const li = document.createElement('li'); li.textContent = c; li.tabIndex = 0; li.setAttribute('role', 'button')
      li.addEventListener('click', () => { if (this.st !== 'quiz') return; this.pick = i; ol.querySelectorAll('li').forEach((x, k) => x.classList.toggle('on', k === i)); $<HTMLButtonElement>('btn-coop-check').disabled = false })
      ol.appendChild(li)
    })
    $<HTMLButtonElement>('btn-coop-check').disabled = true
    $('btn-coop-check').classList.remove('hide')
    $('coop-msg').textContent = '세 사람이 저마다의 물음을 풉니다 · 서두르지 않아도 됩니다'
  }
  private async check() {
    if (!this.sh || this.pick < 0 || this.st !== 'quiz') return
    const ok = isRight(this.sh, this.pick)
    const lis = $('coop-choices').querySelectorAll('li')
    lis[this.pick].classList.add(ok ? 'right' : 'wrong')
    if (!ok) {
      this.tries++; this.st = 'sit'; this.sitT = RETRY_S
      $('btn-coop-check').classList.add('hide')
      this.o.sound()?.moktak()
      return
    }
    lis[this.sh.answer]?.classList.add('right')
    $('btn-coop-check').classList.add('hide')
    this.o.sound()?.chime()
    // 서버가 정답을 다시 확인(크레딧은 셋 다 열었을 때 opened 에서)
    this.solved()
  }
  private solved() {
    this.st = 'solved'; this.set('ok')
    $('coop-msg').textContent = '내 물음을 풀었습니다 · 다른 수행자를 기다립니다'
  }
  private async opened() {
    if (this.st !== 'solved') return
    this.st = 'open'
    const tg = this.tg()
    this.o.sound()?.bell(); this.o.sound()?.chime()
    const g = $('glow-burst'); g.classList.remove('show'); void g.offsetWidth; g.classList.add('show')
    $('coop-title').textContent = '공동 지혜의 문이 열렸습니다'
    $('coop-text').textContent = '세 사람의 지혜가 모여 금빛 문이 천천히 열립니다. 문 너머로 연꽃 향기 가득한 숨은 세계가 보입니다.'
    $('coop-q').classList.add('hide'); $('btn-coop-leave').classList.add('hide')
    $('coop-open-btns').classList.remove('hide')
    // 크레딧(하루 한 번 3) · 인연이면 「서로 도움」
    let credit = 0
    if (serverOn && this.sh && !this.credited) {
      const r = await api('POST', '/coop', { id: 'c' + this.seed + (tg?.myTag ?? '') + Date.now().toString(36), seed: this.seed, qid: this.sh.q.id, order: this.sh.order, pick: this.sh.answer, mates: 2, all: true })
      credit = r?.credit ?? 0
    } else if (!this.credited) {
      const k = 'gow.coop.day'
      if (localStorage.getItem(k) !== dayKey()) { localStorage.setItem(k, dayKey()); credit = 3; this.o.addCredit(3) }
    }
    this.credited = true
    $('coop-msg').textContent = credit ? `함께 연 문 · 크레딧 +${credit}(하루 한 번)` : '함께 연 문 · 오늘의 크레딧은 이미 받았습니다'
    for (const s of this.seats) if (!s.me) bondEvent(s.id, 'help')
    try { const n = +(localStorage.getItem('gow.coop.n') || 0) + 1; localStorage.setItem('gow.coop.n', String(n)) } catch { /* */ }
  }
  close(why: 'decline' | 'go' | 'stay' | 'lost') {
    for (const t of this.demoTimers) clearTimeout(t)
    this.demoTimers = []
    const was = this.st
    if (why === 'decline' && was !== 'idle') this.set('d')
    setTimeout(() => this.set(null), why === 'decline' ? 4000 : 0)
    this.st = 'idle'; this.credited = false
    $('coop').classList.add('hide')
    if (was !== 'invite' && was !== 'idle') this.o.onBusy(false)
    if (why === 'stay') this.o.toast('문은 마음에 남겨 두고 길을 이어 갑니다', 2400)
  }
  private paintSeats() {
    const ul = $('coop-seats'); ul.innerHTML = ''
    const tg = this.tg()
    const word: Record<string, string> = { i: '함께함', q: '푸는 중', ok: '풀었음 ✓', d: '다음에', '': '대답 기다림' }
    for (const s of this.seats) {
      const st = s.me ? (this.st === 'invite' ? '' : this.st === 'solved' || this.st === 'open' ? 'ok' : this.st === 'wait' ? 'i' : 'q') : this.stateOf(tg?.who(s.id)?.coop)
      const li = document.createElement('li'); li.className = st === 'ok' ? 'ok' : ''
      li.innerHTML = '<b></b><span></span><em></em>'
      li.querySelector('b')!.textContent = s.field
      li.querySelector('span')!.textContent = s.me ? '나' : s.name
      li.querySelector('em')!.textContent = word[st] ?? ''
      ul.appendChild(li)
    }
  }
  /** 시험용 */
  get seatList() { return this.seats }
  get shown() { return this.sh }
}
