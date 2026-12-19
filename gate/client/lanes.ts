// v38 길 나누기 · 인연 따라 입장 · 도반 모으기 (대표님 2026-12-18: 「사람은 많이 보이면 좋아요. 인연 맺은 분들은 같은 방으로」)
//  ① 세계마다 길(방)이 여러 개: 연꽃길·솔바람길… 한 길에 40명(+인연·도반 자리 10). 덜 찬 길 중 가장 북적이는 길부터 채운다(서버)
//  ② 들어갈 때 도반 → 인연이 있는 길로 먼저. 다른 길에 인연이 있으면 「○○님이 솔바람길에 계세요 · 함께 걷기」
//  ③ 도반 모으기: 2~6명 모임, 코드(5자)·링크(?doban=코드)를 카톡·문자로 보낸다. 모임은 늘 같은 길로
//  ④ 꽉 찬 길에도 인연·도반은 들어갈 수 있다(남겨 둔 10자리)
//  ⑤ 아래 「연꽃길 · 28명」을 누르면 길 고르기: 인연의 등불이 켜진 길이 보이고 「이 길로」로 옮긴다
//  · 미리보기 주소(서버 없음)는 길 네 개·길벗들을 흉내 낸다
import type { Together } from './together'
import { serverOn, api } from './net'
import { laneName, LANE_CAP, LANE_KEEP, DOBAN_MAX } from '../server/lanes'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export interface LaneInfo { n: number; name: string; count: number; bonds: number; bondNames: string[]; doban: string[]; open: boolean }
export interface DobanMember { me: boolean; leader: boolean; name: string; char: string; world: number | null; lane: number | null; laneName: string | null }
export interface DobanView { code: string | null; max: number; members: DobanMember[] }

export interface LaneDeps {
  together: () => Together | null
  worldN: () => number
  toast: (t: string, ms?: number) => void
  onBusy: (b: boolean) => void
}
const DEMO_KEY = 'gow.doban.demo'
const PENDING_KEY = 'gow.doban.join'
/** 코드 글자(헷갈리는 0·O·1·I·L 뺌) */
export const codeOk = (s: string) => /^[A-HJKMNP-Z2-9]{5}$/.test(s)

export class Lanes {
  private asked = new Set<string>()
  /** 이 세계에 들어와 길을 처음 받았나(세계가 바뀌면 다시) */
  private entered = 0
  /** v44 도반 찾기로 옮길 때는 「○○길로 옮겼어요」 대신 「○○님 곁으로 왔어요」만 보인다 */
  quietUntil = 0
  doban: DobanView = { code: null, max: DOBAN_MAX, members: [] }
  /** 시험용: 마지막으로 그린 길 목록 */
  last: LaneInfo[] = []
  constructor(private o: LaneDeps) {
    $('together-chip').addEventListener('click', () => void this.open())
    $('btn-ln-close').addEventListener('click', () => this.close())
    $('lanes').addEventListener('click', e => { if (e.target === $('lanes')) this.close() })
    $('btn-db-make').addEventListener('click', () => void this.make())
    $('btn-db-join').addEventListener('click', () => void this.join(($('db-code') as HTMLInputElement).value))
    $('db-code').addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') void this.join(($('db-code') as HTMLInputElement).value) })
    $('btn-db-share').addEventListener('click', () => void this.share())
    $('btn-db-leave').addEventListener('click', () => void this.leave())
    $('btn-la-go').addEventListener('click', () => { const n = +($('lane-ask').dataset.lane ?? 0); this.hideAsk(); if (n) this.go(n) })
    $('btn-la-stay').addEventListener('click', () => this.hideAsk())
    // 링크로 받은 도반 코드(?doban=ABCDE): 처음 열 때 모임에 들어간다
    const q = new URLSearchParams(location.search).get('doban')?.toUpperCase()
    if (q && codeOk(q)) localStorage.setItem(PENDING_KEY, q)
    // 주소에서 지운다: 모임에서 나간 뒤 다시 열거나 홈 화면 바로가기로 열어도 저절로 다시 들어가지 않게
    if (q) { try { const u = new URL(location.href); u.searchParams.delete('doban'); history.replaceState(history.state, '', u.pathname + u.search + u.hash) } catch { /* 무시 */ } }
  }

  /** 받은 링크의 모임에 들어가기(서버 준비 뒤 한 번) */
  async joinPending() {
    const q = localStorage.getItem(PENDING_KEY); if (!q) return
    localStorage.removeItem(PENDING_KEY)
    const r = await this.joinRaw(q)
    if (r === 'ok') this.o.toast(`도반 모임(${q})에 들어왔어요 · 함께 같은 길을 걸어요 🤝`, 3600)
    else this.o.toast(r === 'full' ? '그 도반 모임은 벌써 6명이에요' : '도반 모임을 찾지 못했어요. 코드를 다시 확인해 주세요', 3400)
  }

  /** 길이 정해지거나 바뀌었을 때(together.onLane) */
  onLane(l: { lane: number; name: string; why: string | null; full: string | null }) {
    const tg = this.o.together()
    if (!l.lane) { this.syncChip(); return }   // 숨은 세계·경주: 길 나누기 없음
    const first = this.entered !== this.o.worldN()
    if (l.full) { this.o.toast(`${l.full}이 꽉 찼어요 · ${l.name}에 그대로 있어요`, 3200); return }
    if (l.why === 'wish') { if (performance.now() > this.quietUntil) this.o.toast(`${l.name}로 옮겼어요`, 2400) }
    else if (l.why === 'doban') this.o.toast(`도반과 같은 ${l.name}로 들어왔어요 🤝`, 3200)
    else if (l.why === 'bond') this.o.toast(`인연이 걷고 있는 ${l.name}로 들어왔어요 🏮`, 3200)
    else if (first && tg && !tg.demo) this.o.toast(`${l.name}로 들어왔어요`, 2400)
    this.syncChip()
    if (first) { this.entered = this.o.worldN(); setTimeout(() => void this.lookForFriends(), 2500) }
  }
  /** 다른 길에 인연·도반이 있으면 「○○님이 솔바람길에 계세요 · 함께 걷기」 */
  async lookForFriends() {
    const tg = this.o.together(); if (!tg) return
    const list = await this.fetchLanes(); if (!list) return
    const here = list.find(l => l.n === tg.lane)
    if (here && (here.doban.length || here.bonds)) return   // 이미 함께 있음
    const best = list.filter(l => l.n !== tg.lane && l.open && (l.doban.length || l.bondNames.length || l.bonds)).sort((a, b) => b.doban.length - a.doban.length || b.bonds - a.bonds)[0]
    if (!best) return
    const key = `${this.o.worldN()}:${best.n}`; if (this.asked.has(key)) return
    this.asked.add(key)
    const who = best.doban[0] ? `도반 ${best.doban[0]}님` : best.bondNames[0] ? `${best.bondNames[0]}님` : `인연 ${best.bonds}명`
    const more = (best.doban.length + Math.max(best.bonds, best.bondNames.length)) - 1
    $('la-text').textContent = `${who}${more > 0 ? ` 외 ${more}명` : ''}이 ${best.name}에 계세요`
    $('la-sub').textContent = `지금 ${best.name}에 ${best.count}명이 걷고 있어요. 함께 걸을까요?`
    $('lane-ask').dataset.lane = String(best.n)
    $('lane-ask').classList.remove('hide')
    clearTimeout(this.askT); this.askT = window.setTimeout(() => this.hideAsk(), 20000)
  }
  private askT = 0
  private hideAsk() { $('lane-ask').classList.add('hide'); clearTimeout(this.askT) }

  /** 아래 알림 칩: 「연꽃길 · 함께 28명」(좁은 화면에서도 한 줄) */
  syncChip() {
    const tg = this.o.together(), c = $('together-chip')
    if (!tg || !tg.lane) { c.classList.add('hide'); return }
    c.textContent = tg.online > 1 ? `${tg.laneName} · 함께 ${tg.online}명` : `${tg.laneName} · 다른 길 보기`
    c.classList.remove('hide')
  }

  go(n: number) { this.o.together()?.switchLane(n) }

  private async fetchLanes(): Promise<LaneInfo[] | null> {
    const tg = this.o.together(); if (!tg) return null
    if (!serverOn) {
      // 미리보기: 길 넷(연꽃길 북적·인연 2명 / 솔바람길 / 대숲길 꽉 참 / 이슬길 한산)
      const doban = this.demoDoban()
      return [1, 2, 3, 4].map(n => {
        const count = tg.lane === n ? tg.online : tg.demoLaneN(n)
        const bonds = n === 1 ? 2 : 0, dob = n === 2 && doban.code ? ['연이(미리보기)'] : []
        return { n, name: laneName(n), count, bonds, bondNames: n === 1 ? ['솔이(미리보기)', '하늘(미리보기)'] : [], doban: dob, open: count < LANE_CAP || (count < LANE_CAP + LANE_KEEP && (bonds > 0 || dob.length > 0)) }
      })
    }
    const r = await api('GET', `/lanes?world=${this.o.worldN()}`)
    if (!r?.ok || !Array.isArray(r.lanes)) return null
    const list = r.lanes as LaneInfo[]
    if (r.next && !list.some(l => l.n === r.next.n)) list.push({ n: r.next.n, name: r.next.name, count: 0, bonds: 0, bondNames: [], doban: [], open: true })
    return list
  }

  async open() {
    const tg = this.o.together(); if (!tg) return
    this.o.onBusy(true)
    $('lanes').classList.remove('hide')
    $('ln-msg').textContent = ''
    $('ln-now').textContent = tg.lane ? `지금 ${tg.laneName}을 걷고 있어요 · 이 세계 전체 ${Math.max(tg.all, tg.online)}명` : ''
    $('ln-list').innerHTML = '<li class="empty">길을 살펴보는 중…</li>'
    const [list] = await Promise.all([this.fetchLanes(), this.loadDoban()])
    this.drawLanes(list ?? [])
    this.drawDoban()
  }
  close() { $('lanes').classList.add('hide'); this.o.onBusy(false) }
  get isOpen() { return !$('lanes').classList.contains('hide') }

  private drawLanes(list: LaneInfo[]) {
    const tg = this.o.together(), ul = $('ln-list')
    this.last = list
    ul.innerHTML = ''
    if (!list.length) { ul.innerHTML = '<li class="empty">길 소식을 받지 못했어요. 잠시 뒤 다시 열어 주세요</li>'; return }
    for (const l of list) {
      const li = document.createElement('li'); li.dataset.lane = String(l.n)
      const mine = tg?.lane === l.n
      if (mine) li.classList.add('mine')
      if (l.bonds || l.doban.length) li.classList.add('lit')
      const top = document.createElement('div'); top.className = 'ln-top'
      const nm = document.createElement('b'); nm.textContent = l.name; top.appendChild(nm)
      const cnt = document.createElement('span'); cnt.className = 'ln-cnt'; cnt.textContent = l.count ? `${l.count}명` : '아무도 없어요'; top.appendChild(cnt)
      li.appendChild(top)
      const bar = document.createElement('i'); bar.className = 'ln-bar'
      const fill = document.createElement('i'); fill.style.width = `${Math.min(100, l.count / LANE_CAP * 100).toFixed(0)}%`; bar.appendChild(fill); li.appendChild(bar)
      const tags: string[] = []
      if (l.doban.length) tags.push(`🤝 도반 ${l.doban.join(', ')}`)
      if (l.bondNames.length) tags.push(`🏮 인연 ${l.bondNames.join(', ')}${l.bonds > l.bondNames.length ? ` 외 ${l.bonds - l.bondNames.length}명` : ''}`)
      else if (l.bonds) tags.push(`🏮 인연 ${l.bonds}명`)
      if (tags.length) { const t = document.createElement('small'); t.className = 'ln-tags'; t.textContent = tags.join(' · '); li.appendChild(t) }
      const b = document.createElement('button')
      if (mine) { b.className = 'ghost'; b.disabled = true; b.textContent = '지금 이 길' }
      else if (!l.open) { b.className = 'ghost'; b.disabled = true; b.textContent = '꽉 찼어요' }
      else { b.className = l.bonds || l.doban.length ? 'gold' : 'ghost'; b.textContent = l.bonds || l.doban.length ? '함께 걷기' : l.count ? '이 길로' : '새 길 열기'; b.addEventListener('click', () => { this.close(); this.go(l.n) }) }
      li.appendChild(b)
      ul.appendChild(li)
    }
  }

  // ── 도반 모임 ──
  private demoDoban(): DobanView {
    try { const v = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); if (v && typeof v.code === 'string') return v } catch { /* 없음 */ }
    return { code: null, max: DOBAN_MAX, members: [] }
  }
  private setDemo(v: DobanView) { if (v.code) localStorage.setItem(DEMO_KEY, JSON.stringify(v)); else localStorage.removeItem(DEMO_KEY); this.doban = v }
  async loadDoban() {
    if (!serverOn) { this.doban = this.demoDoban(); return }
    const r = await api('GET', '/doban'); if (r?.ok) this.doban = { code: r.code ?? null, max: r.max ?? DOBAN_MAX, members: r.members ?? [] }
  }
  private demoMembers(code: string): DobanView {
    return { code, max: DOBAN_MAX, members: [
      { me: true, leader: true, name: '나', char: 'monk', world: this.o.worldN(), lane: this.o.together()?.lane ?? 1, laneName: this.o.together()?.laneName ?? laneName(1) },
      { me: false, leader: false, name: '연이(미리보기)', char: 'hanbok', world: this.o.worldN(), lane: 2, laneName: laneName(2) }] }
  }
  async make() {
    if (!serverOn) { const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += abc[Math.floor(Math.random() * abc.length)]; this.setDemo(this.demoMembers(c)) }
    else { const r = await api('POST', '/doban'); if (!r?.ok) { $('ln-msg').textContent = '모임을 만들지 못했어요. 잠시 뒤 다시 해 주세요'; return } this.doban = { code: r.code, max: r.max, members: r.members } }
    this.drawDoban()
    $('ln-msg').textContent = `도반 모임을 만들었어요 · 코드 ${this.doban.code} 를 친구에게 보내세요`
  }
  private async joinRaw(code: string): Promise<'ok' | 'bad' | 'none' | 'full' | 'fail'> {
    code = code.trim().toUpperCase()
    if (!codeOk(code)) return 'bad'
    if (!serverOn) { this.setDemo(this.demoMembers(code)); return 'ok' }
    const r = await api('POST', '/doban/join', { code })
    if (r?.ok) { this.doban = { code: r.code, max: r.max, members: r.members }; return 'ok' }
    return r?.error === 'full' ? 'full' : r?.error === 'no_doban' ? 'none' : r?.error === 'bad_code' ? 'bad' : 'fail'
  }
  async join(code: string) {
    const r = await this.joinRaw(code)
    $('ln-msg').textContent = r === 'ok' ? '도반 모임에 들어왔어요 · 다음에 들어올 때부터 같은 길로 함께 가요' : r === 'bad' ? '코드는 영문·숫자 5자예요' : r === 'none' ? '그런 코드의 모임이 없어요' : r === 'full' ? `그 모임은 벌써 ${DOBAN_MAX}명이에요` : '지금은 들어가지 못했어요. 잠시 뒤 다시 해 주세요'
    if (r === 'ok') { this.drawDoban(); const l = await this.fetchLanes(); if (l) this.drawLanes(l) }
  }
  async leave() {
    if (!serverOn) this.setDemo({ code: null, max: DOBAN_MAX, members: [] })
    else { const r = await api('POST', '/doban/leave'); if (r?.ok) this.doban = { code: null, max: DOBAN_MAX, members: [] } }
    this.drawDoban(); $('ln-msg').textContent = '도반 모임에서 나왔어요'
  }
  shareUrl() { return `${location.origin}/?doban=${this.doban.code}` }
  async share() {
    if (!this.doban.code) return
    const text = `불사의 문에서 같은 길을 함께 걸어요 🙏 도반 코드: ${this.doban.code}`, url = this.shareUrl()
    if (navigator.share) { try { await navigator.share({ title: '불사의 문 · 도반 모임', text, url }); return } catch { return } }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); $('ln-msg').textContent = '초대 글을 복사했어요 · 카톡이나 문자에 붙여 넣으세요' } catch { $('ln-msg').textContent = `코드 ${this.doban.code} 를 친구에게 알려 주세요` }
  }
  drawDoban() {
    const v = this.doban, has = !!v.code
    $('db-none').classList.toggle('hide', has)
    $('db-has').classList.toggle('hide', !has)
    if (!has) return
    $('db-codev').textContent = v.code!
    const ul = $('db-members'); ul.innerHTML = ''
    for (const m of v.members) {
      const li = document.createElement('li')
      const b = document.createElement('b'); b.textContent = m.me ? '나' : m.name; li.appendChild(b)
      const s = document.createElement('span')
      s.textContent = m.world ? `${m.world}세계 · ${m.laneName ?? ''}` : '지금은 쉬는 중'
      li.appendChild(s); ul.appendChild(li)
    }
    $('db-count').textContent = `${v.members.length} / ${v.max}명`
  }
}
