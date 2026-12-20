// v32 인연 맺기 · 함께 걷기(동행) · 정형 말 · 함께 명상 · 선물 · 차단 (원본 지시서 §15~18, §57 — 2단계에서 빠졌던 것 보충)
//  · 다른 수행자의 이름표(또는 아래 「인연」 버튼)를 누르면 인연 창: 합장 인사 · 인연 맺기 · 함께 걷기 · 함께 앉기 · 꽃 선물 · 말 건네기 · 차단
//  · 인연·동행은 상대가 받아들여야 맺어진다(거절해도 알림만, 같은 사람에게는 잠시 다시 묻지 않음)
//  · 동행 중에는 빠르기가 자연스럽게 맞춰진다(앞서면 조금 천천히, 뒤처지면 조금 빨리). 언제든 「동행 그만」
//  · 서로 합장하면 같은 사람과 하루 한 번 크레딧 1(하루 5번까지, 서버가 확인)
//  · 미리보기 주소(서버 없음)의 길벗은 「미리보기 길벗」으로 밝히고, 이 기기에만 기록한다
import type { World } from './world'
import type { Together } from './together'
import { PHRASES, QUICK } from './together'
import type { Sound } from './audio'
import type { Inbox } from './net'
import { serverOn, api, getMe } from './net'
import { addDemoBond, demoBonded, block, bondEvent, myAlias, setAlias, cleanName, cachedBonds, loadBonds, localMode, demoGift } from './bonds'
import { dayKey } from './learnlog'
import type { Talk } from './talk'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const NEAR_M = 12          // 「인연」 버튼이 보이는 거리
const WALK_GAP = 5         // 동행: 이보다 벌어지면 빠르기를 맞춘다
const WALK_LOST_S = 25     // 동행 상대가 이만큼 보이지 않으면 동행 끝
const SIT_S = 30           // 함께 앉아 숨 고르기

export interface SocialDeps {
  world: () => World | null
  together: () => Together | null
  sound: () => Sound | null
  toast: (t: string, ms?: number) => void
  bubble: (t: string, ms?: number) => void
  addCredit: (n: number) => void
  /** 오늘의 수행 기록 */
  did: (k: string) => void
  /** 걷기를 멈추게(창이 열린 동안) */
  onBusy: (b: boolean) => void
}

export class Social {
  /** 지금 인연 창을 연 사람 */
  private pick: string | null = null
  private pending: Inbox[] = []
  private asking: Inbox | null = null
  private askTimer = 0
  /** 동행 */
  walk: { id: string; name: string; lostT: number; acc: number } | null = null
  private walkReqTo = new Map<string, number>()
  private bondReqTo = new Map<string, number>()
  /** 함께 앉기 남은 초 */
  sitT = 0
  private sitWith = new Set<string>()
  private demoGreeted = new Set<string>()
  private blockSure: { id: string; at: number } | null = null
  /** v35 가까이 대화 */
  talk: Talk | null = null

  constructor(private o: SocialDeps) {
    $('btn-p-close').addEventListener('click', () => this.close())
    $('person').addEventListener('click', e => { if (e.target === $('person')) this.close() })
    $('btn-p-bow').addEventListener('click', () => { this.close(); $('btn-hapjang').click() })
    $('btn-p-bond').addEventListener('click', () => void this.askBond())
    // v35 말 걸기: 가까이(6m) 있을 때만 · 상대가 「좋아요」를 눌러야 대화가 열린다
    $('btn-p-talk').addEventListener('click', async () => {
      const id = this.pick; if (!id || !this.talk) return
      const m = await this.talk.ask(id); this.msg(m)
      if (/말을 걸었어요/.test(m)) setTimeout(() => { if (this.pick === id) this.close() }, 900)
    })
    // v40 목소리로 말 걸기: 상대가 「좋아요」를 누르면 가까이 있는 동안 서로 목소리로(녹음 없음)
    $('btn-p-voice').addEventListener('click', async () => {
      const id = this.pick; if (!id || !this.talk) return
      const m = await this.talk.ask(id, true); this.msg(m)
      if (/말을 걸었어요/.test(m)) setTimeout(() => { if (this.pick === id) this.close() }, 900)
    })
    $('btn-p-walk').addEventListener('click', () => void (this.walk?.id === this.pick ? this.endWalk(true) : this.askWalk()))
    $('btn-p-sit').addEventListener('click', () => { this.close(); this.sit() })
    $('btn-p-gift').addEventListener('click', () => void this.gift())
    $('btn-p-block').addEventListener('click', () => void this.blockPick())
    $('btn-sa-yes').addEventListener('click', () => void this.answer(true))
    $('btn-sa-no').addEventListener('click', () => void this.answer(false))
    $('btn-walk-end').addEventListener('click', () => void this.endWalk(true))
    $('btn-sit-up').addEventListener('click', () => this.standUp())
    $('btn-people').addEventListener('click', () => { const n = this.nearest(); if (n) this.open(n) })
    const ph = $('p-phrases')
    // v35 인사말이 32개로 늘어 인연 창에는 자주 쓰는 12개만(나머지는 대화창 「더보기」)
    QUICK.slice(0, 12).forEach(i => {
      const t = PHRASES[i]
      const b = document.createElement('button'); b.textContent = t; b.className = 'phr'
      b.addEventListener('click', () => this.say(i)); ph.appendChild(b)
    })
    $<HTMLInputElement>('p-alias').addEventListener('change', e => void setAlias((e.target as HTMLInputElement).value))
  }
  get busy() { return this.sitT > 0 }
  private tg() { return this.o.together() }

  // ── 인연 창 ──
  open(id: string) {
    const w = this.tg()?.who(id); if (!w) return
    this.pick = id
    const demo = id.startsWith('demo')
    $('person-name').textContent = w.name
    $('person-kind').textContent = demo ? '미리보기 길벗 · 실제 사람이 아닙니다(서버가 없는 미리보기 주소)' : w.bond ? '나의 인연' : '함께 걷는 수행자'
    $('person-badge').classList.toggle('hide', !w.bond)
    const bonded = w.bond
    $('btn-p-bond').classList.toggle('hide', bonded)
    $('btn-p-gift').classList.toggle('hide', !bonded)
    $('btn-p-walk').querySelector('span')!.textContent = this.walk?.id === id ? '동행 그만' : '함께 걷기'
    // 손님은 인연 목록에 보일 이름을 정할 수 있다
    const member = !!getMe()?.member
    $('p-alias-row').classList.toggle('hide', member)
    $<HTMLInputElement>('p-alias').value = myAlias()
    $('person-msg').textContent = ''
    // v35 말 걸기 단추: 가까울 때만 눌린다
    const st = this.talk?.state(id) ?? { can: false, note: '' }
    $('btn-p-talk').toggleAttribute('disabled', !st.can)
    $('btn-p-voice').toggleAttribute('disabled', !st.can)
    $('btn-p-voice').classList.toggle('hide', !this.talk?.voiceOk)
    $('p-talk-note').textContent = st.note
    $('person').classList.remove('hide')
  }
  close() { this.pick = null; $('person').classList.add('hide') }
  private msg(t: string) { $('person-msg').textContent = t }
  private nearest() {
    const l = this.tg()?.nearby(NEAR_M) ?? []
    const me = this.o.world()?.d ?? 0
    return l.sort((a, b) => Math.abs(a.d - me) - Math.abs(b.d - me))[0]?.id ?? null
  }

  private aliasFirst() {
    const v = cleanName($<HTMLInputElement>('p-alias').value || '')
    if (v) void setAlias(v)
    return v
  }
  private async send(to: string, kind: string): Promise<any> {
    if (to.startsWith('demo') || !serverOn) return { ok: true, demo: true }
    return api('POST', '/social', { to, kind, ...(this.aliasFirst() ? { name: this.aliasFirst() } : {}) })
  }

  // ── 정형 말 ──
  say(i: number) {
    const tg = this.tg(); if (!tg) return
    tg.say(i); this.o.bubble(PHRASES[i], 2600); this.o.sound()?.chime()
    this.close()
    // 미리보기 길벗은 다정하게 답한다
    const near = tg.nearby(NEAR_M).filter(w => w.id.startsWith('demo'))
    if (near.length) {
      const reply = i === 9 ? 0 : i === 3 ? 3 : i === 4 ? 4 : i === 5 ? 5 : i === 10 ? 10 : i === 0 || i === 1 ? 1 : 9
      setTimeout(() => this.tg()?.botSay(near[0].id, reply), 1600)
    }
  }

  // ── 인연 맺기 ──
  /** v35 대화창에서 인연 맺기: 인연 창과 같은 일을 하고, 보일 말을 돌려준다 */
  async askBondFor(id: string) {
    const keep = this.pick; this.pick = id; $('person-msg').textContent = ''
    await this.askBond(); const m = $('person-msg').textContent ?? ''
    this.pick = keep; return m
  }
  bondedWith(id: string) { return !!this.tg()?.who(id)?.bond || (id.startsWith('demo') && demoBonded(id)) }
  private async askBond() {
    const id = this.pick; if (!id) return
    const w = this.tg()?.who(id); if (!w) return
    if (Date.now() - (this.bondReqTo.get(id) ?? 0) < 60e3) { this.msg('인연을 청했습니다 · 대답을 기다리는 중입니다'); return }
    this.bondReqTo.set(id, Date.now())
    const r = await this.send(id, 'bond_req')
    if (!r) { this.msg('연결되지 않습니다. 잠시 뒤 다시 해 주세요'); return }
    if (!r.ok) { this.msg(r.error === 'gone' ? '그 수행자가 숲을 떠났습니다' : '지금은 인연을 청할 수 없습니다'); return }
    if (r.already) { this.msg('이미 맺은 인연입니다'); return }
    this.msg(`${w.name}에게 인연을 청했습니다 · 받아들이면 인연의 나무에 잎이 돋습니다`)
    this.o.sound()?.chime()
    if (r.demo) setTimeout(() => this.bonded(id, w.name, w.char), 1800)
  }
  /** 인연이 맺어졌을 때(내가 받아들였거나, 상대가 받아들였을 때) */
  private bonded(id: string, name: string, char: string) {
    if (id.startsWith('demo') || localMode()) { addDemoBond(id, id.startsWith('demo') ? `미리보기 ${name}${id.slice(-1)}` : name, char); this.tg()?.setDemoBond(id, true) }
    else void loadBonds()
    this.o.sound()?.chime(); this.o.bubble(`${name}과 인연을 맺었습니다 · 인연의 나무에 잎이 하나 돋았습니다`, 3400)
    this.o.did('bond')
    if (this.pick === id) this.open(id)
  }

  // ── 함께 걷기(동행) ──
  private async askWalk() {
    const id = this.pick; if (!id) return
    const w = this.tg()?.who(id); if (!w) return
    if (this.walk) { this.msg(`지금 ${this.walk.name}과 동행 중입니다 · 먼저 동행을 그만하세요`); return }
    if (Date.now() - (this.walkReqTo.get(id) ?? 0) < 30e3) { this.msg('함께 걷자고 청했습니다 · 대답을 기다리는 중입니다'); return }
    this.walkReqTo.set(id, Date.now())
    const r = await this.send(id, 'walk_req')
    if (!r?.ok) { this.msg(r?.error === 'gone' ? '그 수행자가 숲을 떠났습니다' : '연결되지 않습니다'); return }
    this.msg(`${w.name}에게 함께 걷자고 청했습니다`)
    if (r.demo) setTimeout(() => this.startWalk(id, w.name), 1500)
  }
  private startWalk(id: string, name: string) {
    this.walk = { id, name, lostT: 0, acc: 0 }
    $('walk-name').textContent = name
    $('walk-chip').classList.remove('hide')
    this.o.sound()?.chime(); this.o.toast(`${name}과 함께 걷습니다 · 빠르기가 서로 맞춰집니다 · 언제든 「그만」`, 3400)
    this.o.did('walk')
    if (this.pick === id) this.open(id)
  }
  async endWalk(mine: boolean) {
    const w = this.walk; if (!w) return
    this.walk = null
    $('walk-chip').classList.add('hide')
    const wd = this.o.world(); if (wd) wd.paceMul = 1
    if (w.acc > 5) bondEvent(w.id, 'walk', { n: w.acc })
    if (mine) { void this.send(w.id, 'walk_end'); this.o.toast(`${w.name}과의 동행을 마쳤습니다 · 다음에 또 함께 걸어요`, 2600) }
    else this.o.toast(`${w.name}이 동행을 마쳤습니다 · 각자의 길을 이어 갑니다`, 2800)
    if (this.pick === w.id) this.open(w.id)
  }

  // ── 함께 앉아 숨 고르기(고요의 쉼터·함께 명상) ──
  sit() {
    const w = this.o.world(); if (!w || this.sitT > 0) return
    this.sitT = SIT_S; this.sitWith.clear()
    this.o.onBusy(true)
    w.player.sit()
    $('sit-chip').classList.remove('hide')
    this.o.toast('잠시 앉아 숨을 고릅니다 · 곁의 길벗도 앉으면 함께 명상이 됩니다', 3200)
    this.tg()?.say(4)
    // 미리보기 길벗은 곁에 와서 함께 앉는다
    const tg = this.tg(); if (tg?.demo) tg.botsSit(w.d)
  }
  standUp() {
    const w = this.o.world()
    const done = this.sitT <= 0.5
    this.sitT = 0
    $('sit-chip').classList.add('hide')
    if (w) void w.player.stand()
    const tg = this.tg(); if (tg?.demo) tg.botsRelease()
    this.o.onBusy(false)
    const n = this.sitWith.size
    if (done) {
      this.o.did('sit')
      if (n) { this.o.bubble(`길벗 ${n}명과 함께 고요히 앉았습니다`, 3000); for (const id of this.sitWith) bondEvent(id, 'meditate') }
      else this.o.bubble('숨이 고요해졌습니다', 2400)
    }
  }

  // ── 꽃 선물(인연에게) ──
  private async gift() {
    const id = this.pick; if (!id) return
    const g = (window as unknown as { __garden?: { take: (k: string) => boolean; give: (k: string) => void } }).__garden
    if (!g?.take('flower')) { this.msg('주머니에 꽃이 없습니다 · 오늘의 수행·여정으로 꽃을 얻을 수 있어요'); return }
    if (id.startsWith('demo') || localMode()) {
      const b = cachedBonds().find(x => x.tag === id); if (b) demoGift(b.id)
      this.msg('꽃 한 송이를 선물했습니다 · 상대의 정원에 놓입니다'); this.o.sound()?.chime(); this.o.did('gift'); return
    }
    const r = await api('POST', '/garden/gift', { tag: id, kind: 'flower' })
    if (!r?.ok) { g.give('flower'); this.msg(r?.error === 'too_many' ? '같은 인연에게는 하루 세 번까지 선물할 수 있어요' : '선물을 보내지 못했습니다'); return }
    this.msg('꽃 한 송이를 선물했습니다 · 상대의 정원에 놓입니다'); this.o.sound()?.chime(); this.o.did('gift')
  }

  // ── 차단 ──
  private async blockPick() {
    const id = this.pick; if (!id) return
    const w = this.tg()?.who(id); if (!w) return
    // 두 번 확인: 같은 사람을 8초 안에 다시 누르면 차단(느린 폰에서도 놓치지 않게 시각으로 잰다)
    const now = Date.now()
    if (!this.blockSure || this.blockSure.id !== id || now - this.blockSure.at > 8000) {
      this.blockSure = { id, at: now }; this.msg('한 번 더 누르면 차단합니다 · 서로 보이지 않고, 인연도 풀립니다'); return
    }
    this.blockSure = null
    if (this.walk?.id === id) await this.endWalk(true)
    await block({ tag: id, name: w.name })
    this.close(); this.o.toast(`${w.name}을 차단했습니다 · 인연의 나무에서 풀 수 있어요`, 3000)
  }

  // ── 받은 소식 ──
  inbox(list: Inbox[]) {
    for (const m of list) {
      if (m.kind === 'bond_ok') { this.bonded(m.from, m.name ?? '길벗', this.tg()?.who(m.from)?.char ?? 'monk'); continue }
      if (m.kind === 'bond_no') { this.o.toast(`${m.name ?? '길벗'}이 지금은 인연을 미뤘습니다`, 2600); continue }
      if (m.kind === 'walk_ok') { if (!this.walk) this.startWalk(m.from, m.name ?? '길벗'); continue }
      if (m.kind === 'walk_no') { this.o.toast(`${m.name ?? '길벗'}은 지금 혼자 걷고 싶어 합니다`, 2600); continue }
      if (m.kind === 'walk_end') { if (this.walk?.id === m.from) void this.endWalk(false); continue }
      // v40 목소리 요청: 어린이 안전(인사말만 쓰기)이면 묻지 않고 「다음에」
      if (m.kind === 'voice_req' && (this.talk?.kid || !this.talk?.voiceOk)) { this.talk?.answerVoice(m, false); continue }
      if (m.kind === 'bond_req' || m.kind === 'walk_req' || m.kind === 'talk_req' || m.kind === 'voice_req') { if (!this.pending.some(p => p.from === m.from && p.kind === m.kind)) this.pending.push(m); continue }
      if (m.kind.startsWith('talk') || m.kind.startsWith('voice')) this.talk?.inbox(m)
    }
    this.nextAsk()
  }
  private nextAsk() {
    if (this.asking || !this.pending.length) return
    const m = this.pending.shift()!
    this.asking = m
    const name = m.name ?? '길벗'
    const talk = m.kind === 'talk_req' || m.kind === 'voice_req'
    // v40 목소리로: 처음부터 목소리로 청함(talk_req v=voice) 또는 이야기 중에 목소리로(voice_req)
    const voice = m.kind === 'voice_req' || (m.kind === 'talk_req' && m.v === 'voice' && !this.talk?.kid && !!this.talk?.voiceOk)
    $('sa-text').textContent = voice ? `${name}이 목소리로 이야기하고 싶어해요` : talk ? `${name}이 이야기하고 싶어해요` : m.kind === 'bond_req' ? `${name}이 인연을 맺자고 합니다` : `${name}이 함께 걷자고 합니다`
    $('sa-sub').textContent = voice ? '「좋아요」를 누르면 가까이 있는 동안 서로 목소리로 이야기해요 · 녹음하지 않아요 · 멀어지면 저절로 끝나요' : talk ? '「좋아요」를 누르면 가까이 있는 동안 말풍선으로 이야기할 수 있어요' : m.kind === 'bond_req' ? '인연을 맺으면 인연의 나무에 잎이 돋고, 함께한 일이 기록됩니다' : '함께 걸으면 빠르기가 서로 맞춰집니다 · 언제든 그만할 수 있어요'
    $('btn-sa-yes').textContent = talk ? '좋아요' : m.kind === 'bond_req' ? '인연 맺기' : '함께 걷기'
    $('btn-sa-no').textContent = talk ? '다음에' : m.kind === 'bond_req' ? '다음에' : '혼자 걷기'
    $('social-ask').classList.toggle('talk', talk)
    // v35 말 걸기 요청은 30초 안에 대답하지 않으면 저절로 「다음에」
    clearTimeout(this.askTimer)
    if (talk) this.askTimer = window.setTimeout(() => { if (this.asking === m) void this.answer(false) }, 30e3)
    $('social-ask').classList.remove('hide')
    this.o.sound()?.chime()
  }
  private async answer(yes: boolean) {
    const m = this.asking; if (!m) return
    this.asking = null
    $('social-ask').classList.add('hide')
    if (m.kind === 'talk_req') { await this.talk?.answer(m, yes); this.nextAsk(); return }
    if (m.kind === 'voice_req') { this.talk?.answerVoice(m, yes); this.nextAsk(); return }
    const kind = m.kind === 'bond_req' ? (yes ? 'bond_ok' : 'bond_no') : (yes ? 'walk_ok' : 'walk_no')
    const r = await this.send(m.from, kind)
    if (yes) {
      if (!r?.ok) this.o.toast(r?.error === 'gone' ? '그 수행자가 숲을 떠났습니다' : '연결되지 않습니다', 2600)
      else if (m.kind === 'bond_req') this.bonded(m.from, m.name ?? '길벗', this.tg()?.who(m.from)?.char ?? 'monk')
      else if (!this.walk) this.startWalk(m.from, m.name ?? '길벗')
    }
    this.nextAsk()
  }

  /** 서로 합장했을 때: 같은 사람과 하루 한 번 크레딧 1(서버 확인. 미리보기는 이 기기) */
  async greeted(id: string) {
    this.o.did('greet')
    if (id.startsWith('demo') || !serverOn) {
      const k = `${id}:${dayKey()}`
      if (this.demoGreeted.has(k)) return
      this.demoGreeted.add(k); this.o.addCredit(1); this.o.toast('서로 합장했습니다 · 크레딧 +1(같은 길벗과는 하루 한 번)', 2600); return
    }
    const r = await api('POST', '/social', { to: id, kind: 'greet' })
    if (r?.credit) this.o.toast('서로 합장했습니다 · 크레딧 +1(같은 길벗과는 하루 한 번)', 2600)
  }

  /** 미리보기 길벗이 먼저 인연을 청한다(시험·미리보기에서 받는 쪽 화면 보기) */
  demoAsk(kind: 'bond_req' | 'walk_req' | 'talk_req' | 'voice_req', v: string | null = null) {
    const near = this.tg()?.nearby(30).filter(w => w.id.startsWith('demo') && (kind !== 'bond_req' || !demoBonded(w.id)))[0]
    if (!near) return false
    this.inbox([{ id: Date.now(), from: near.id, name: near.name, kind, v, ago: 0 }]); return true
  }

  /** 매 장면 */
  update(dt: number) {
    const tg = this.tg(), w = this.o.world()
    if (!tg || !w) return
    // 「인연」 버튼: 가까이 다른 수행자가 있을 때
    const near = tg.nearby(NEAR_M).length > 0
    $('btn-people').classList.toggle('hide', !near)
    // 동행: 빠르기 맞추기 · 함께 걸은 시간
    if (this.walk) {
      const p = tg.who(this.walk.id)
      if (!p) { this.walk.lostT += dt; if (this.walk.lostT > WALK_LOST_S) void this.endWalk(false); w.paceMul = 1 }
      else {
        this.walk.lostT = 0
        const gap = p.d - w.d
        w.paceMul = gap > WALK_GAP ? 1.25 : gap < -WALK_GAP ? 0.82 : 1
        if (Math.abs(gap) < 12 && w.walking) { this.walk.acc += dt; if (this.walk.acc >= 30) { bondEvent(this.walk.id, 'walk', { n: this.walk.acc }); this.walk.acc = 0 } }
      }
    }
    // 함께 앉기
    if (this.sitT > 0) {
      this.sitT = Math.max(0, this.sitT - dt)
      $('sit-left').textContent = `${Math.ceil(this.sitT)}`
      for (const o of tg.nearby(8)) if (o.clip === 'sit') this.sitWith.add(o.id)
      if (this.sitT <= 0) this.standUp()
    }
  }
}
