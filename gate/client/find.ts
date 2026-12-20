// v44 도반 찾기 (혜화 님 2026-12-19 「도반찾기 버튼으로 사람들이 모이는 장소 세계로 이동」 · 「각 도반이 어디 세계에 있는지 보고 이동」)
//  ① 내 도반·인연이 지금 몇 세계 어느 길 어디쯤 있는지 → 「그곳으로 가기」: 그 세계·그 길로 옮겨 곁에 선다
//  ② 사람들이 모인 곳(이름 없이 수만) → 「가 보기」
//  ③ 세계마다 지금 걷는 사람 수 → 열린 세계는 눌러서 옮긴다
//  · 아직 열리지 않은 세계로는 갈 수 없다(앞 세계를 마쳐야 열림)
//  · 미리보기 주소(서버 없음)는 미리보기 길벗으로 흉내 낸다
import { serverOn, api } from './net'
import { laneName } from '../server/lanes'
import { STOP_D, GATE_D } from './course'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export interface FindFriend { kind: 'doban' | 'bond'; name: string; char: string; world: number; lane: number | null; laneName: string | null; d: number; x: number; stage: 1 | 2; inr: string | null }
export interface FindSpot { world: number; lane: number | null; laneName: string | null; d: number; x: number; n: number }
export interface FindView { worlds: { w: number; n: number }[]; friends: FindFriend[]; hidden: number; spots: FindSpot[]; share: boolean }
export interface GoTarget { world: number; d?: number; x?: number; stage?: 1 | 2; inr?: string | null; lane?: number | null; name?: string }

export interface FindDeps {
  worldN: () => number
  openCount: () => number
  worldName: (n: number) => string
  /** 지금 내 자리(같은 세계 곁에 있는지 보려고) */
  me: () => { d: number; x: number; lane: number | null; stage?: number } | null
  placeName: (d: number, x: number) => string | null
  go: (t: GoTarget) => void
  /** v45 같은 세계면 길 위 화살표로 찾아가기 */
  guide: (t: GoTarget) => void
  openLanes: () => void
  onBusy: (b: boolean) => void
}

/** 길 위치로 대강 어디쯤인지 */
export function roughWhere(d: number, stage = 1) {
  if (stage === 2 || d > GATE_D + 1) return '문 안 경내'
  if (d > STOP_D - 18) return '천왕문 앞'
  if (d < 25) return '들머리'
  return '숲길'
}

export class Find {
  last: FindView | null = null
  constructor(private o: FindDeps) {
    $('find-chip').addEventListener('click', () => void this.open())
    $('btn-fd-close').addEventListener('click', () => this.close())
    $('dfind').addEventListener('click', e => { if (e.target === $('dfind')) this.close() })
    $('btn-fd-doban').addEventListener('click', () => { this.close(); this.o.openLanes() })
  }
  get isOpen() { return !$('dfind').classList.contains('hide') }
  close() { $('dfind').classList.add('hide'); this.o.onBusy(false) }

  async open() {
    this.o.onBusy(true)
    $('dfind').classList.remove('hide')
    $('fd-msg').textContent = ''
    $('fd-friends').innerHTML = '<li class="empty">도반을 찾는 중…</li>'
    $('fd-spots').innerHTML = ''; $('fd-worlds').innerHTML = ''
    const v = await this.fetch()
    if (!this.isOpen) return
    if (!v) { $('fd-friends').innerHTML = '<li class="empty">소식을 받지 못했어요. 잠시 뒤 다시 열어 주세요</li>'; return }
    this.last = v
    this.draw(v)
    // v46.2 열어 둔 동안 4초마다 새로 받는다(방금 들어온 도반도 곧 보이게)
    clearInterval(this.poll)
    this.poll = window.setInterval(async () => {
      if (!this.isOpen) { clearInterval(this.poll); return }
      const n = await this.fetch(); if (n && this.isOpen) { this.last = n; this.draw(n) }
    }, 4000)
  }
  private poll = 0

  private async fetch(): Promise<FindView | null> {
    if (!serverOn) return this.demo()
    const r = await api('GET', '/find')
    if (!r?.ok) return null
    return { worlds: r.worlds ?? [], friends: r.friends ?? [], hidden: r.hidden ?? 0, spots: r.spots ?? [], share: !!r.share }
  }
  private demo(): FindView {
    const w = this.o.worldN(), open = this.o.openCount()
    const w2 = open >= 2 ? (w === 1 ? 2 : 1) : w
    const worlds = Array.from({ length: 10 }, (_, i) => ({ w: i + 1, n: [34, 21, 9, 6, 3, 2, 0, 1, 0, 0][i] + (i + 1 === w ? 1 : 0) }))
    return { worlds, hidden: 1, share: true,
      friends: [
        { kind: 'doban', name: '연이(미리보기)', char: 'hanbok', world: w, lane: 2, laneName: laneName(2), d: 82, x: 2.5, stage: 1, inr: null },
        { kind: 'bond', name: '솔이(미리보기)', char: 'scholar', world: w2, lane: 1, laneName: laneName(1), d: 40, x: -3, stage: 1, inr: null },
        { kind: 'bond', name: '하늘(미리보기)', char: 'kite', world: Math.min(10, open + 1), lane: 1, laneName: laneName(1), d: 80, x: 1, stage: 1, inr: null },
      ],
      spots: [
        { world: 1, lane: 1, laneName: laneName(1), d: 70, x: -60, n: 12 },
        { world: w2, lane: 1, laneName: laneName(1), d: 30, x: 2, n: 7 },
        { world: 3, lane: 1, laneName: laneName(1), d: STOP_D - 6, x: 0, n: 4 },
      ] }
  }

  private where(world: number, d: number, x: number, stage = 1) {
    const here = world === this.o.worldN() && stage === 1 ? this.o.placeName(d, x) : null
    return here ?? roughWhere(d, stage)
  }

  draw(v: FindView) {
    const cur = this.o.worldN(), open = this.o.openCount(), me = this.o.me()
    const total = v.worlds.reduce((a, r) => a + r.n, 0)
    $('fd-now').textContent = `지금 열 개의 세계에 ${Math.max(total, 1)}명이 걷고 있어요 · 나는 제${cur}세계`
    // ① 도반·인연
    const ul = $('fd-friends'); ul.innerHTML = ''
    if (!v.friends.length) {
      const li = document.createElement('li'); li.className = 'empty'
      li.textContent = '지금 걷고 있는 도반·인연이 없어요. 아래 「도반 모으기」로 친구를 불러 보세요'
      ul.appendChild(li)
    }
    for (const f of v.friends) {
      const li = document.createElement('li')
      li.classList.add('lit')
      const top = document.createElement('div'); top.className = 'ln-top'
      const nm = document.createElement('b'); nm.textContent = `${f.kind === 'doban' ? '🤝' : '🏮'} ${f.name}`; top.appendChild(nm)
      const tag = document.createElement('span'); tag.className = 'ln-cnt'; tag.textContent = f.kind === 'doban' ? '도반' : '인연'; top.appendChild(tag)
      li.appendChild(top)
      const sm = document.createElement('small'); sm.className = 'fd-where'
      sm.textContent = `제${f.world}세계 ${this.o.worldName(f.world)} · ${f.laneName ?? ''} · ${this.where(f.world, f.d, f.x, f.stage)}${f.inr ? ' 건물 안' : ''}`
      li.appendChild(sm)
      const b = document.createElement('button')
      const near = !!me && f.world === cur && (f.lane == null || f.lane === me.lane) && Math.hypot(f.d - me.d, f.x - me.x) < 12
      if (near) { b.className = 'ghost'; b.disabled = true; b.textContent = '바로 곁에 있어요' }
      else if (f.world > open) { b.className = 'ghost'; b.disabled = true; b.textContent = '아직 못 가는 세계' }
      else if (f.world === cur && f.stage === 1 && (me?.stage ?? 1) === 1) {
        // v45 같은 세계 바깥 땅이면: 길 위 화살표로 찾아가기(걸어서 만나기) · 바로 옮기기
        const t: GoTarget = { world: f.world, d: f.d, x: f.x, stage: f.stage, inr: f.inr, lane: f.lane, name: f.name }
        b.className = 'gold'; b.textContent = '🧭 화살표 따라 걸어가기'; b.addEventListener('click', () => { this.close(); this.o.guide(t) })
        const b2 = document.createElement('button'); b2.className = 'ghost'; b2.textContent = '바로 옮기기'
        b2.addEventListener('click', () => { this.close(); this.o.go(t) })
        const row = document.createElement('div'); row.className = 'fd-btns'; row.append(b, b2); li.appendChild(row)
        ul.appendChild(li)
        continue
      }
      else { b.className = 'gold'; b.textContent = '그곳으로 가기'; b.addEventListener('click', () => { this.close(); this.o.go({ world: f.world, d: f.d, x: f.x, stage: f.stage, inr: f.inr, lane: f.lane, name: f.name }) }) }
      li.appendChild(b)
      ul.appendChild(li)
    }
    $('fd-hidden').textContent = v.hidden ? `도반·인연 ${v.hidden}명은 자리를 숨겼어요 (서로 설정에서 「길 위에 있음 보이기」를 켜면 보여요)` : !v.share ? '내 설정에서 「길 위에 있음 보이기」를 켜면 인연의 자리도 보여요' : ''
    // ② 사람들이 모인 곳
    const sp = $('fd-spots'); sp.innerHTML = ''
    if (!v.spots.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = '아직 여럿이 모인 곳이 없어요'; sp.appendChild(li) }
    for (const s of v.spots) {
      const li = document.createElement('li')
      const top = document.createElement('div'); top.className = 'ln-top'
      const nm = document.createElement('b'); nm.textContent = `제${s.world}세계 · ${this.where(s.world, s.d, s.x)}`; top.appendChild(nm)
      const cnt = document.createElement('span'); cnt.className = 'ln-cnt'; cnt.textContent = `${s.n}명`; top.appendChild(cnt)
      li.appendChild(top)
      const sm = document.createElement('small'); sm.className = 'fd-where'; sm.textContent = `${this.o.worldName(s.world)}${s.laneName ? ` · ${s.laneName}` : ''}`; li.appendChild(sm)
      const b = document.createElement('button')
      if (s.world > open) { b.className = 'ghost'; b.disabled = true; b.textContent = '아직 못 가는 세계' }
      else { b.className = 'ghost'; b.textContent = '가 보기'; b.addEventListener('click', () => { this.close(); this.o.go({ world: s.world, d: s.d, x: s.x, stage: 1, lane: s.lane, name: undefined }) }) }
      li.appendChild(b)
      sp.appendChild(li)
    }
    // ③ 세계마다 사람 수
    const wd = $('fd-worlds'); wd.innerHTML = ''
    for (const r of v.worlds) {
      const b = document.createElement('button'); b.className = 'fd-w'
      if (r.w === cur) b.classList.add('mine')
      const locked = r.w > open
      if (locked) b.classList.add('locked')
      b.innerHTML = `<b>${r.w}</b><small></small>`
      ;(b.querySelector('small') as HTMLElement).textContent = locked ? '잠김' : `${r.n}명`
      b.setAttribute('aria-label', `제${r.w}세계 ${this.o.worldName(r.w)} ${locked ? '아직 열리지 않음' : `${r.n}명`}`)
      b.disabled = locked || r.w === cur
      b.addEventListener('click', () => { this.close(); this.o.go({ world: r.w }) })
      wd.appendChild(b)
    }
  }
}
