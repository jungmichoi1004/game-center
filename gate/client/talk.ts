// v35 가까이서 합장하고 대화하기 (혜화 님 아이디어, 2026-12-18)
//  ① 아주 가까이(3m) 가면 둘 사이가 환하게 밝아지고, 서로 마주 보며 합장한다(같은 사람과는 40초에 한 번)
//  ② 상대(캐릭터·이름표)를 톡 누르면 인연 창 맨 위에 「말 걸기」 → 상대에게 「○○ 님이 이야기하고 싶어해요」 → 「좋아요」를 눌러야 대화가 열린다
//  ③ 가까이 있을 때만 대화: 8m부터 대화창이 흐려지고 12m를 넘으면(또는 상대가 안 보이면) 닫힌다
//  ④ 말은 머리 위 말풍선으로(풍경을 가리지 않게) · 준비된 인사말을 톡 누르거나 직접 적는다
//  ⑤ 나쁜 말·개인 정보는 🙏 로 바뀐다(server/words.ts, 서버도 한 번 더) · 이름표·말풍선을 길게 누르면 신고·차단
//     「인사말만 쓰기」(설정, 어린이 안전)를 켜면 직접 쓰기가 사라지고 남이 직접 쓴 말도 🙏 로만 보인다
//  ⑥ 대화창의 「인연 맺기」로 다음에도 만날 수 있다
//  · 미리보기 주소(서버 없음)에서는 미리보기 길벗이 받아 주고 다정하게 답한다
import * as THREE from 'three'
import type { World } from './world'
import type { Together } from './together'
import { PHRASES, QUICK, BOW_NEAR_M } from './together'
import type { Sound } from './audio'
import type { Inbox } from './net'
import { serverOn, api } from './net'
import { block } from './bonds'
import { cleanTalk, TALK_MAX } from '../server/words'
import { CHAR_HEIGHT } from './player'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const TALK_ASK_M = 6       // 「말 걸기」가 되는 거리
const TALK_FADE_M = 8              // 이보다 멀어지면 대화창이 흐려지기 시작
const TALK_END_M = 12              // 이보다 멀어지면 대화가 끝남
const LOST_S = 4                   // 상대가 이만큼 안 보이면 끝
const ASK_WAIT_S = 30              // 대답을 기다리는 시간
const BOW_AGAIN_MS = 40000         // 같은 사람과 다시 저절로 합장하기까지
const KID_KEY = 'gow.kidtalk'

export interface TalkDeps {
  world: () => World | null
  together: () => Together | null
  sound: () => Sound | null
  toast: (t: string, ms?: number) => void
  /** 지금 저절로 합장·대화를 해도 되나(경주·관문·배우기 중이 아님) */
  allowed: () => boolean
  /** 바로 옆 수행자와 마주 보고 합장 */
  bowTo: (o: { id: string; name: string; d: number; x: number }) => void
  /** 인연 맺기 청하기(인연 창의 것과 같음) */
  askBond: (id: string) => Promise<string>
  /** 이 사람과 인연인가 */
  bonded: (id: string) => boolean
}

interface Line { me: boolean; text: string }

export class Talk {
  /** 이야기 중인 사람 */
  with: { id: string; name: string; lostT: number; lines: Line[]; last: string } | null = null
  /** 말 걸고 대답을 기다리는 중 */
  private asking: { id: string; name: string; t: number } | null = null
  private askedAt = new Map<string, number>()
  private bowedAt = new Map<string, number>()
  private glow = 0
  private glowMesh: THREE.Mesh | null = null
  private glowSprite: THREE.Sprite | null = null
  private pokeT = 0
  private myBubbleT = 0
  private menuFor: string | null = null
  kid = localStorage.getItem(KID_KEY) === '1'
  /** 마지막으로 대화가 끝난 까닭(시험용) */
  lastEnd: string | null = null

  constructor(private o: TalkDeps) {
    const chips = $('talk-chips')
    QUICK.forEach((i, k) => {
      const b = document.createElement('button'); b.className = 'chip' + (k >= 8 ? ' more' : ''); b.textContent = PHRASES[i]
      b.addEventListener('click', () => void this.send({ phrase: i })); chips.appendChild(b)
    })
    const more = document.createElement('button'); more.className = 'chip tog'; more.textContent = '더보기'
    more.addEventListener('click', () => { const on = chips.classList.toggle('all'); more.textContent = on ? '접기' : '더보기' }); chips.appendChild(more)
    const inp = $<HTMLInputElement>('talk-input'); inp.maxLength = TALK_MAX
    $('talk-form').addEventListener('submit', e => { e.preventDefault(); const v = inp.value; inp.value = ''; if (v.trim()) void this.send({ text: v }) })
    $('btn-talk-end').addEventListener('click', () => this.end('mine'))
    $('btn-talk-bond').addEventListener('click', () => { const w = this.with; if (w) void this.o.askBond(w.id).then(m => m && this.o.toast(m, 3000)) })
    $('btn-tm-report').addEventListener('click', () => void this.report())
    $('btn-tm-block').addEventListener('click', () => void this.blockIt())
    $('btn-tm-close').addEventListener('click', () => this.menu(null))
    $('talk-menu').addEventListener('click', e => { if (e.target === $('talk-menu')) this.menu(null) })
    // 대화창 글줄을 길게 눌러도 신고·차단
    let pt = 0
    $('talk-log').addEventListener('pointerdown', () => { clearTimeout(pt); pt = window.setTimeout(() => { if (this.with) this.menu(this.with.id) }, 600) })
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('talk-log').addEventListener(ev, () => clearTimeout(pt))
    const kid = $<HTMLInputElement>('opt-kidtalk'); kid.checked = this.kid
    kid.addEventListener('change', () => { this.kid = kid.checked; localStorage.setItem(KID_KEY, this.kid ? '1' : '0'); this.syncKid() })
    this.syncKid()
  }
  private tg() { return this.o.together() }
  private syncKid() { $('talk-form').classList.toggle('hide', this.kid); $('talk-kid').classList.toggle('hide', !this.kid) }
  get open() { return !!this.with }

  // ── ② 말 걸기 ──
  /** 인연 창에 보일 말: 말을 걸 수 있나 */
  state(id: string): { can: boolean; note: string } {
    const g = this.tg()?.gap(id)
    if (this.with?.id === id) return { can: false, note: '지금 이야기하고 있어요' }
    if (g == null) return { can: false, note: '' }
    if (g > TALK_ASK_M) return { can: false, note: '조금 더 가까이 가면 말을 걸 수 있어요' }
    return { can: true, note: g < BOW_NEAR_M + 0.5 ? '바로 곁에 있어요' : '가까이 있어요' }
  }
  async ask(id: string): Promise<string> {
    const tg = this.tg(), w = tg?.who(id); if (!tg || !w) return '그 수행자가 숲을 떠났습니다'
    if (this.with) return `지금 ${this.with.name}과 이야기하고 있어요 · 먼저 「그만」을 눌러 주세요`
    const g = tg.gap(id) ?? 99
    if (g > TALK_ASK_M) return '조금 더 가까이 가면 말을 걸 수 있어요'
    if (Date.now() - (this.askedAt.get(id) ?? 0) < 20e3) return '말을 걸었어요 · 대답을 기다리는 중이에요'
    this.askedAt.set(id, Date.now())
    if (id.startsWith('demo') || !serverOn) {
      this.asking = { id, name: w.name, t: 0 }
      setTimeout(() => { if (this.asking?.id === id) { this.asking = null; this.begin(id, w.name) } }, 1600)
    } else {
      const r = await api('POST', '/social', { to: id, kind: 'talk_req' })
      if (!r?.ok) return r?.error === 'far' ? '조금 더 가까이 가면 말을 걸 수 있어요' : r?.error === 'gone' ? '그 수행자가 숲을 떠났습니다' : '연결되지 않습니다. 잠시 뒤 다시 해 주세요'
      if (r.quiet) return `${w.name}에게 말을 걸었어요`
      this.asking = { id, name: w.name, t: 0 }
    }
    this.o.sound()?.chime()
    this.chip(`${w.name}의 대답을 기다려요…`)
    return `${w.name}에게 말을 걸었어요 · 「좋아요」를 누르면 이야기가 열려요`
  }
  /** 받은 요청에 대답(인연 창의 받은 요청 칸에서) */
  async answer(m: Inbox, yes: boolean) {
    const name = m.name ?? '길벗'
    if (!yes) { if (serverOn && !m.from.startsWith('demo')) void api('POST', '/social', { to: m.from, kind: 'talk_no' }); return }
    if (this.with) this.end('mine')
    if (serverOn && !m.from.startsWith('demo')) {
      const r = await api('POST', '/social', { to: m.from, kind: 'talk_ok' })
      if (!r?.ok) { this.o.toast(r?.error === 'far' ? '그새 멀어졌어요 · 다시 가까이 가서 말을 걸어 보세요' : '이야기를 열지 못했어요', 2800); return }
    }
    this.begin(m.from, name)
  }

  // ── 받은 소식 ──
  inbox(m: Inbox) {
    const name = m.name ?? '길벗'
    if (m.kind === 'talk_ok') { if (this.asking?.id === m.from) { this.asking = null; this.begin(m.from, name) } return }
    if (m.kind === 'talk_no') { if (this.asking?.id === m.from) { this.asking = null; this.chip(null); this.o.toast(`${name}은 지금 조용히 걷고 싶어 해요`, 2600) } return }
    if (m.kind === 'talk_end') { if (this.with?.id === m.from) this.end('theirs'); return }
    if (m.kind === 'talk' && this.with?.id === m.from && m.v) this.heard(m.v)
  }

  // ── 대화 ──
  private begin(id: string, name: string) {
    this.chip(null)
    this.with = { id, name, lostT: 0, lines: [], last: '' }
    $('talk-name').textContent = name
    $('talk-log').innerHTML = ''
    $('btn-talk-bond').classList.toggle('hide', this.o.bonded(id))
    $('talk').classList.remove('hide', 'far'); $('talk').style.opacity = '1'
    document.body.classList.add('talking')
    this.tg()?.botStay(id, true)
    this.o.sound()?.chime()
    this.o.toast(`${name}과 이야기가 열렸어요 · 가까이 있는 동안 이야기할 수 있어요`, 2800)
  }
  end(why: 'mine' | 'theirs' | 'far') {
    const w = this.with; if (!w) return
    this.with = null; this.lastEnd = why
    $('talk').classList.add('hide'); document.body.classList.remove('talking'); $('my-say').classList.remove('show')
    this.tg()?.botStay(w.id, false)
    if (why !== 'theirs' && serverOn && !w.id.startsWith('demo')) void api('POST', '/social', { to: w.id, kind: 'talk_end' })
    this.o.toast(why === 'far' ? '멀어져서 이야기가 끝났어요 · 다시 가까이 가면 말을 걸 수 있어요'
      : why === 'theirs' ? `${w.name}이 이야기를 마쳤어요` : `${w.name}과의 이야기를 마쳤어요`, 3000)
  }
  /** 보내기: 정형 말 번호 또는 직접 쓴 말 */
  async send(m: { phrase?: number; text?: string }) {
    const w = this.with; if (!w) return
    if ((this.tg()?.gap(w.id) ?? 99) > TALK_END_M) { this.o.toast('너무 멀어요 · 가까이 가야 말이 닿아요', 2200); return }
    let v: string
    if (m.phrase !== undefined) v = `p:${m.phrase}`
    else { if (this.kid) return; const c = cleanTalk(m.text); if (!c.text) return; v = `t:${c.text}`; if (c.hit) this.o.toast('고운 말로 바꿔서 보냈어요 🙏', 2200) }
    if (serverOn && !w.id.startsWith('demo')) {
      const r = await api('POST', '/social', { to: w.id, kind: 'talk', ...(m.phrase !== undefined ? { phrase: m.phrase } : { text: v.slice(2) }) })
      if (!r?.ok) { this.o.toast(r?.error === 'far' ? '너무 멀어요 · 가까이 가야 말이 닿아요' : r?.error === 'slow_down' ? '조금 천천히 보내 주세요' : '말을 보내지 못했어요', 2200); if (r?.error === 'no_talk') this.end('theirs'); return }
      if (typeof r.v === 'string') v = r.v
      this.tg()?.poke()
    }
    const text = this.textOf(v, true)
    this.line(true, text); this.mySay(text)
    this.o.sound()?.chime()
    if (w.id.startsWith('demo')) this.demoReply(w.id, v)
  }
  private textOf(v: string, mine = false) {
    if (v.startsWith('p:')) return PHRASES[+v.slice(2)] ?? '🙏'
    const t = v.slice(2)
    if (this.kid && !mine) return '🙏'
    return cleanTalk(t).text || '🙏'
  }
  private heard(v: string) {
    const w = this.with; if (!w) return
    const text = this.textOf(v)
    w.last = text
    this.line(false, text)
    this.tg()?.showSay(w.id, text, 3800 + text.length * 120)
    this.o.sound()?.chime()
  }
  private line(me: boolean, text: string) {
    const w = this.with; if (!w) return
    w.lines.push({ me, text }); if (w.lines.length > 30) w.lines.shift()
    const log = $('talk-log'), el = document.createElement('p')
    el.className = me ? 'me' : 'you'; el.textContent = text
    log.appendChild(el); while (log.children.length > 3) log.firstElementChild!.remove()
  }
  /** 내 머리 위 말풍선 */
  private mySay(text: string) {
    const el = $('my-say'); el.textContent = text; el.classList.toggle('txt', text.length > 12)
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show')
    this.myBubbleT = 3.8 + text.length * 0.12
  }
  private demoReply(id: string, v: string) {
    const i = v.startsWith('p:') ? +v.slice(2) : -1
    const map: Record<number, number> = { 0: 16, 16: 0, 1: 1, 2: 18, 3: 18, 18: 19, 19: 22, 21: 22, 22: 9, 23: 5, 26: 9, 9: 27, 30: 30, 10: 30, 27: 26, 28: 26, 29: 26, 31: 26, 24: 27, 25: 9, 20: 21 }
    const reply = i >= 0 ? PHRASES[map[i] ?? 11] : ['그렇군요 🙂', '맞아요!', '좋아요, 함께 가요', '고마워요 🙏'][Math.floor(Math.random() * 4)]
    setTimeout(() => { if (this.with?.id === id) this.heard(`t:${reply}`) }, 1500)
  }

  // ── 안전: 신고·차단 ──
  menu(id: string | null) {
    this.menuFor = id
    $('talk-menu').classList.toggle('hide', !id)
    if (id) $('tm-name').textContent = this.tg()?.who(id)?.name ?? '길벗'
  }
  private async report() {
    const id = this.menuFor; if (!id) return
    const text = this.with?.id === id ? this.with.lines.filter(l => !l.me).slice(-3).map(l => l.text).join(' / ') : ''
    if (serverOn && !id.startsWith('demo')) await api('POST', '/talk/report', { tag: id, text })
    this.menu(null); this.o.toast('신고했어요 · 살펴보겠습니다. 불편하면 차단도 할 수 있어요', 3000)
  }
  private async blockIt() {
    const id = this.menuFor; if (!id) return
    const name = this.tg()?.who(id)?.name ?? '길벗'
    if (this.with?.id === id) this.end('mine')
    await block({ tag: id, name })
    this.menu(null); this.o.toast(`${name}을 차단했어요 · 서로 보이지 않아요(인연의 나무에서 풀 수 있어요)`, 3200)
  }

  /** 받는 쪽 대기 칩: 대답을 기다리는 동안 */
  private chip(t: string | null) { const c = $('talk-wait'); c.classList.toggle('hide', !t); if (t) $('talk-wait-t').textContent = t }

  // ── 매 장면 ──
  update(dt: number, w0: number, h0: number) {
    const tg = this.tg(), w = this.o.world()
    if (!tg || !w) return
    // ① 아주 가까이: 빛 · 마주 합장
    // 빛은 눈에 보이는 자리로(합장하는 동안에도 꺼지지 않게) · 경주 중에는 없음
    const seen = tg.source ? null : tg.closest(BOW_NEAR_M + 0.4, true)
    this.glow += ((seen ? 1 : 0) - this.glow) * Math.min(1, dt * (seen ? 2.2 : 1.2))
    this.drawGlow(w, seen)
    const c = this.o.allowed() ? tg.closest(BOW_NEAR_M) : null
    if (c && w.player.clip === 'walk' && !w.arrived) {
      const t = Date.now()
      if (t - (this.bowedAt.get(c.id) ?? 0) > BOW_AGAIN_MS) { this.bowedAt.set(c.id, t); this.o.bowTo(c) }
    }
    // 말 걸고 기다리기
    if (this.asking) { this.asking.t += dt; if (this.asking.t > ASK_WAIT_S) { const n = this.asking.name; this.asking = null; this.chip(null); this.o.toast(`${n}의 대답이 없어요 · 바쁘신가 봐요`, 2600) } }
    // ③ 가까이 있을 때만
    const talk = this.with
    if (talk) {
      this.pokeT += dt; if (this.pokeT > 1) { this.pokeT = 0; tg.poke() }
      const g = tg.gap(talk.id)
      if (g == null) { talk.lostT += dt; if (talk.lostT > LOST_S) this.end('far') }
      else {
        talk.lostT = 0
        const f = Math.max(0, Math.min(1, (g - TALK_FADE_M) / (TALK_END_M - TALK_FADE_M)))
        $('talk').style.opacity = (1 - f * 0.65).toFixed(2)
        $('talk').classList.toggle('far', g > TALK_FADE_M)
        $('talk-dist').textContent = g > TALK_FADE_M ? '멀어지고 있어요' : g < BOW_NEAR_M + 0.5 ? '바로 곁에 있어요' : '가까이 있어요'
        if (g > TALK_END_M) this.end('far')
      }
    }
    // 내 말풍선을 내 머리 위에
    if (this.myBubbleT > 0) {
      this.myBubbleT -= dt
      const p = tg.headOf(w.player.group.position, CHAR_HEIGHT, w0, h0), el = $('my-say')
      if (p) el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`
      if (this.myBubbleT <= 0) el.classList.remove('show')
    }
  }

  /** 둘 사이 땅에 퍼지는 빛 + 은은한 빛 기둥 + 화면이 살짝 환해짐 */
  private drawGlow(w: World, _c: { d: number; x: number } | null) {
    const g = this.glow
    document.documentElement.style.setProperty('--near-glow', g.toFixed(3))
    if (g < 0.01) { if (this.glowMesh) { this.glowMesh.visible = false; this.glowSprite!.visible = false } return }
    if (!this.glowMesh) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128
      const x = cv.getContext('2d')!, gr = x.createRadialGradient(64, 64, 0, 64, 64, 64)
      gr.addColorStop(0, 'rgba(255,246,210,1)'); gr.addColorStop(0.35, 'rgba(255,228,160,.55)'); gr.addColorStop(1, 'rgba(255,220,150,0)')
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128)
      const tex = new THREE.CanvasTexture(cv)
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
      this.glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); this.glowMesh.rotation.x = -Math.PI / 2; this.glowMesh.renderOrder = 2
      this.glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
      w.scene.add(this.glowMesh, this.glowSprite)
    }
    const me = w.player.group.position
    // 상대 자리: 가장 가까운 수행자의 그림 위치(없으면 내 자리)
    const near = this.nearPos()
    if (near) { this.lastNear.copy(near) }
    const px = (me.x + this.lastNear.x) / 2, pz = (me.z + this.lastNear.z) / 2
    const y = Math.min(me.y, this.lastNear.y) + 0.06
    const s = 3.2 + g * 1.6
    this.glowMesh.visible = this.glowSprite!.visible = true
    this.glowMesh.position.set(px, y, pz); this.glowMesh.scale.set(s, s, 1)
    ;(this.glowMesh.material as THREE.MeshBasicMaterial).opacity = g * 0.9
    this.glowSprite!.position.set(px, y + 1.0, pz); this.glowSprite!.scale.set(s * 0.9, 2.6, 1)
    ;(this.glowSprite!.material as THREE.SpriteMaterial).opacity = g * 0.45
  }
  private lastNear = new THREE.Vector3()
  private nearPos() {
    const tg = this.tg(); if (!tg) return null
    const c = tg.closest(BOW_NEAR_M + 1, true); if (!c) return null
    return tg.posOf(c.id)
  }
}
