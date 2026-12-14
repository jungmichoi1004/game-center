/**
 * 함께하는 사람 표시 (§5).
 *  - 새로 들어온 사람은 바로 그리지 않고 「다음 들이쉬기 시작 순간」에 천천히 나타난다 → 같은 숨에 합류한 느낌.
 *  - 나간 사람은 알림 없이 3초에 걸쳐 흐려져 사라진다.
 *  - 한 화면 최대 12명(나 포함). 넘으면 「외 n명」.
 *  - 보이는 것은 대화명·캐릭터 얼굴·상태뿐.
 */
import { avatarHtml } from '../avatar'
import { MAX_FACES } from '../../src/meditation/rules'
import { esc } from './state'

export interface Person {
  uid: string
  nick: string
  charId: string | null
  avatar: number
  state: 'preparing' | 'breathing' | 'resting' | string
  since: number
  me: boolean
}

const STATE_KO: Record<string, string> = { preparing: '준비 중', breathing: '숨쉬는 중', resting: '쉬는 중' }
const LEAVE_MS = 3000

export class Room {
  private shown = new Map<string, Person>()
  private pending = new Map<string, Person>()
  private leaving = new Map<string, number>()
  private els = new Map<string, HTMLElement>()
  private extra = 0
  private me: Person
  /** 알림을 띄울 때 (이름 목록) */
  onJoin?: (names: string[]) => void

  constructor(private host: HTMLElement, me: { nick: string; charId?: string | null; avatar: number }) {
    this.me = { uid: 'me', nick: me.nick, charId: me.charId ?? null, avatar: me.avatar, state: 'preparing', since: Date.now(), me: true }
    this.render()
  }

  setMyState(state: string) {
    this.me.state = state
    this.render()
  }

  /** 서버가 준 목록 (나 포함) */
  update(people: Person[]) {
    const mine = people.find((p) => p.me)
    if (mine) this.me = { ...this.me, ...mine, uid: 'me' }
    const others = people.filter((p) => !p.me)
    const ids = new Set(others.map((p) => p.uid))
    for (const p of others) {
      if (this.leaving.has(p.uid)) {
        clearTimeout(this.leaving.get(p.uid))
        this.leaving.delete(p.uid)
        this.els.get(p.uid)?.classList.remove('leaving')
      }
      if (this.shown.has(p.uid)) this.shown.set(p.uid, p)
      else this.pending.set(p.uid, p)
    }
    for (const uid of [...this.pending.keys()]) if (!ids.has(uid)) this.pending.delete(uid)
    for (const uid of [...this.shown.keys()]) {
      if (!ids.has(uid) && !this.leaving.has(uid)) {
        this.els.get(uid)?.classList.add('leaving')
        this.leaving.set(uid, window.setTimeout(() => {
          this.leaving.delete(uid)
          this.shown.delete(uid)
          this.render()
        }, LEAVE_MS))
      }
    }
    this.render()
  }

  /** 들이쉬기가 시작되는 순간에 부른다 — 기다리던 사람들이 이때 나타난다 */
  onInhale() {
    if (!this.pending.size) return
    const names: string[] = []
    for (const [uid, p] of this.pending) {
      this.shown.set(uid, p)
      names.push(p.nick)
    }
    const fresh = new Set(this.pending.keys())
    this.pending.clear()
    this.render(fresh)
    this.onJoin?.(names)
  }

  get count() {
    return this.shown.size + 1
  }

  private order(): Person[] {
    const others = [...this.shown.values()].sort((a, b) => a.since - b.since)
    const room = MAX_FACES - 1
    this.extra = Math.max(0, others.length - room)
    const list = others.slice(0, room)
    list.splice(Math.floor(list.length / 2), 0, this.me) // 나는 가운데
    return list
  }

  private render(fresh: Set<string> = new Set()) {
    const list = this.order()
    const compact = list.length > 6
    this.host.classList.toggle('compact', compact)
    this.host.classList.toggle('alone', list.length === 1)
    const keep = new Set<string>()
    let prev: Element | null = null
    for (const p of list) {
      keep.add(p.uid)
      let el = this.els.get(p.uid)
      if (!el) {
        el = document.createElement('div')
        el.className = 'pm-person' + (fresh.has(p.uid) ? ' enter' : '') + (p.me ? ' me' : '')
        el.dataset.uid = p.uid
        el.innerHTML = `${avatarHtml(p.avatar, 'pm-av', p.charId)}<span class="pm-nm"></span><span class="pm-st"></span>`
        this.els.set(p.uid, el)
      }
      el.querySelector('.pm-nm')!.textContent = p.me ? '나' : p.nick
      const st = el.querySelector<HTMLElement>('.pm-st')!
      const label = STATE_KO[p.state] || ''
      st.textContent = p.state === 'breathing' ? '' : label
      el.classList.toggle('rest', p.state === 'resting')
      el.classList.toggle('prep', p.state === 'preparing')
      el.title = `${p.me ? '나' : p.nick} · ${label}`
      // DOM 순서 맞추기
      const want: Element | null = prev ? prev.nextElementSibling : this.host.querySelector('.pm-people')?.firstElementChild ?? null
      const box = this.host.querySelector('.pm-people')!
      if (el.parentElement !== box || want !== el) box.insertBefore(el, want)
      prev = el
    }
    for (const [uid, el] of this.els) {
      if (!keep.has(uid)) {
        el.remove()
        this.els.delete(uid)
      }
    }
    const more = this.host.querySelector<HTMLElement>('.pm-more')!
    more.hidden = this.extra <= 0
    more.textContent = this.extra > 0 ? `외 ${this.extra}명` : ''
    const alone = this.host.querySelector<HTMLElement>('.pm-alone-note')!
    alone.hidden = list.length > 1
  }

  /** 처음 한 번: 뼈대 */
  static shell(): string {
    return `<div class="pm-people" id="pm-people"></div>
      <div class="pm-seats" aria-hidden="true"><i></i><i></i><i></i></div>
      <p class="pm-more" hidden></p>
      <p class="pm-alone-note">지금은 혼자 숨쉬고 있어요<br><span class="pm-n2">누군가 들어오면 여기 함께 보여요</span></p>`
  }
}

export const joinText = (names: string[]) => (names.length <= 1 ? `${esc(names[0] || '')}님이 함께해요` : `${esc(names[0])}님 외 ${names.length - 1}명이 함께해요`)
