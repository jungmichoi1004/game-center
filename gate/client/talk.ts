// v35 가까이서 합장하고 대화하기 (혜화 님 아이디어, 2026-12-18)
//  ① 아주 가까이(3m) 가면 둘 사이가 환하게 밝아지고, 서로 마주 보며 합장한다(같은 사람과는 40초에 한 번)
//  ② 상대(캐릭터·이름표)를 톡 누르면 인연 창 맨 위에 「말 걸기」 → 상대에게 「○○ 님이 이야기하고 싶어해요」 → 「좋아요」를 눌러야 대화가 열린다
//  ③ 가까이 있을 때만 대화: 8m부터 대화창이 흐려지고 12m를 넘으면(또는 상대가 안 보이면) 닫힌다
//  ④ 말은 머리 위 말풍선으로(풍경을 가리지 않게) · 준비된 인사말을 톡 누르거나 직접 적는다
//  ⑤ 나쁜 말·개인 정보는 🙏 로 바뀐다(server/words.ts, 서버도 한 번 더) · 이름표·말풍선을 길게 누르면 신고·차단
//     「인사말만 쓰기」(설정, 어린이 안전)를 켜면 직접 쓰기가 사라지고 남이 직접 쓴 말도 🙏 로만 보인다
//  ⑥ 대화창의 「인연 맺기」로 다음에도 만날 수 있다
//  · 미리보기 주소(서버 없음)에서는 미리보기 길벗이 받아 주고 다정하게 답한다
//  v40 목소리로 이야기하기(혜화 님 2026-12-18 「함께성장 일상토크의 음성만 그대로 가져와서」):
//  ⑦ 인연 창 「🎙 목소리로 말 걸기」 또는 이야기 중 「🎙 목소리로」 → 상대가 「좋아요」 → 서로 목소리(client/voicecall.ts, 일상토크와 같은 Cloudflare 음성 중계)
//  ⑧ 목소리 중에는 대화창이 한 줄로 접힌다(마이크 켜기/끄기 · 인사말 · 목소리 그만) · 말하는 사람 머리 위에 🔊
//  ⑨ 가까이 있는 동안만: 멀어질수록 작게, 12m 넘으면 이야기와 함께 끝 · 녹음 없음 · 「인사말만 쓰기」(어린이 안전)이면 목소리 없음
import * as THREE from 'three'
import type { World } from './world'
import type { Together } from './together'
import { PHRASES, QUICK, BOW_NEAR_M } from './together'
import type { Sound } from './audio'
import type { Inbox } from './net'
import { serverOn, api } from './net'
import { block } from './bonds'
import { cleanTalk, TALK_MAX } from '../server/words'
import { VoiceRoom, primeMic, dropPrimed, takePrimed, lastMicError } from './voicecall'
import { showMicHelp, micFailKind } from './michelp'
/** v47 혜화 님 「이제 목소리 대화 사용하지 않아요」: 글로만 이야기한다(목소리 코드는 남겨 두고 끈다) */
export const VOICE_ON = false
/** v47 말풍선은 8초 */
const SAY_S = 8
/** v47 자주 쓰는 말 단추는 짧게(보내는 말은 그대로) */
const CHIP: Record<number, string> = { 0: '반가워요', 1: '합장 🙏', 2: '어디 가요?', 3: '함께 가요', 4: '쉬어 가요', 5: '같이 공부해요', 6: '좋은 가르침', 7: '배웠어요',
  8: '도와줄까요?', 9: '감사해요', 10: '다음에 봐요', 14: '힘내요 💪', 17: '좋은 하루 ☀️', 19: '천천히 가요', 20: '먼저 가세요', 21: '경치 좋아요', 22: '예뻐요',
  23: '문제 같이 풀어요', 24: '정답 찾았어요', 25: '축하해요 🎉', 26: '고마워요', 29: '응원해요', 30: '또 만나요 👋', 31: '수고했어요' }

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
  /** v40 목소리 연결(이야기 상대와) */
  voice: VoiceRoom | null = null
  /** 미리보기: 서버 없이 내 마이크만 켜 둔 흉내 목소리 */
  private demoVoice: { stream: MediaStream | null; id: string } | null = null
  /** 서버가 목소리 중계를 켜 두었나(미리보기는 늘 켜짐) */
  voiceReady = !serverOn
  private voiceAsked = 0
  private speakT = 0
  private speakSaid = new Map<string, number>()

  constructor(private o: TalkDeps) {
    const chips = $('talk-chips')
    QUICK.forEach((i, k) => {
      const b = document.createElement('button'); b.className = 'chip' + (k >= 8 ? ' more' : ''); b.textContent = CHIP[i] ?? PHRASES[i]
      b.addEventListener('click', () => { void this.send({ phrase: i }); this.typing(false) }); chips.appendChild(b)
    })
    const more = document.createElement('button'); more.className = 'chip tog'; more.textContent = '더보기'
    more.addEventListener('click', () => { const on = chips.classList.toggle('all'); more.textContent = on ? '접기' : '더보기' }); chips.appendChild(more)
    const inp = $<HTMLInputElement>('talk-input'); inp.maxLength = TALK_MAX
    $('talk-form').addEventListener('submit', e => { e.preventDefault(); const v = inp.value; inp.value = ''; this.count(); if (v.trim()) { void this.send({ text: v }); this.typing(false) } })
    inp.addEventListener('input', () => this.count()); this.count()
    // v47 「말하기…」: 누르는 이 손길에서 바로 입력칸에 손을 넣어야 아이폰 키보드가 올라온다
    $('btn-talk-say').addEventListener('click', () => this.typing(true))
    $('btn-talk-close').addEventListener('click', () => this.typing(false))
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
    kid.addEventListener('change', () => { this.kid = kid.checked; localStorage.setItem(KID_KEY, this.kid ? '1' : '0'); this.syncKid(); if (this.kid && this.voiceOn) this.voiceOff(true) })
    this.syncKid()
    // v40 목소리
    $('btn-talk-voice').addEventListener('click', () => void this.askVoice())
    $('btn-tv-mic').addEventListener('click', () => this.toggleMic())
    $('btn-tv-text').addEventListener('click', () => $('talk').classList.toggle('chips'))
    $('btn-tv-off').addEventListener('click', () => this.voiceOff(true))
    // 아이폰: 소리가 막혀 있으면 화면을 누를 때 다시 튼다
    document.addEventListener('pointerdown', () => this.voice?.resume(), { passive: true })
    if (serverOn && VOICE_ON) void api('GET', '/voice').then(r => { this.voiceReady = !!r?.ready; this.syncVoiceBtn() })
  }
  /** 목소리 단추를 보일까(서버가 켜져 있고 어린이 안전이 꺼져 있고 마이크를 쓸 수 있는 기기) */
  get voiceOk() { return VOICE_ON && this.voiceReady && !this.kid && !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection !== 'undefined' }
  get voiceOn() { return !!this.voice || !!this.demoVoice }
  private syncVoiceBtn() { $('btn-talk-voice').classList.toggle('hide', !this.voiceOk || !this.with) }
  private tg() { return this.o.together() }
  private syncKid() { $('talk-form').classList.toggle('hide', this.kid); $('talk-kid').classList.toggle('hide', !this.kid); this.syncVoiceBtn() }
  get open() { return !!this.with }
  /** v47 글 쓰는 칸(자주 쓰는 말 + 입력칸)을 키보드 바로 위에 연다/닫는다 */
  typing(on: boolean) {
    if (on && !this.with) return
    const t = $('talk'), inp = $<HTMLInputElement>('talk-input')
    t.classList.toggle('typing', on); document.body.classList.toggle('typing', on)
    if (on && !this.kid) inp.focus({ preventScroll: true })
    if (!on) inp.blur()
    window.dispatchEvent(new CustomEvent('gow-typing', { detail: on }))
  }
  get isTyping() { return $('talk').classList.contains('typing') }
  private count() { const n = $<HTMLInputElement>('talk-input').value.length; $('talk-count').textContent = n ? `${n}/${TALK_MAX}` : '' }
  /** v46.6 지금 이야기하는 상대 */
  get partnerId() { return this.with?.id ?? null }

  // ── ② 말 걸기 ──
  /** 인연 창에 보일 말: 말을 걸 수 있나 */
  state(id: string): { can: boolean; note: string } {
    const g = this.tg()?.gap(id)
    if (this.with?.id === id) return { can: false, note: '지금 이야기하고 있어요' }
    if (g == null) return { can: false, note: '' }
    if (g > TALK_ASK_M) return { can: false, note: '조금 더 가까이 가면 말을 걸 수 있어요' }
    return { can: true, note: g < BOW_NEAR_M + 0.5 ? '바로 곁에 있어요' : '가까이 있어요' }
  }
  async ask(id: string, voice = false): Promise<string> {
    voice = voice && this.voiceOk
    const tg = this.tg(), w = tg?.who(id); if (!tg || !w) return '그 수행자가 숲을 떠났습니다'
    if (this.with) return `지금 ${this.with.name}과 이야기하고 있어요 · 먼저 「그만」을 눌러 주세요`
    const g = tg.gap(id) ?? 99
    if (g > TALK_ASK_M) return '조금 더 가까이 가면 말을 걸 수 있어요'
    if (Date.now() - (this.askedAt.get(id) ?? 0) < 20e3) return '말을 걸었어요 · 대답을 기다리는 중이에요'
    this.askedAt.set(id, Date.now())
    if (id.startsWith('demo') || !serverOn) {
      this.asking = { id, name: w.name, t: 0 }
      setTimeout(() => { if (this.asking?.id === id) { this.asking = null; this.begin(id, w.name); if (voice) void this.voiceStart(id) } }, 1600)
    } else {
      if (voice && this.voiceOk) primeMic()
      const r = await api('POST', '/social', { to: id, kind: 'talk_req', ...(voice ? { voice: true } : {}) })
      if (!r?.ok) return r?.error === 'far' ? '조금 더 가까이 가면 말을 걸 수 있어요' : r?.error === 'gone' ? '그 수행자가 숲을 떠났습니다' : '연결되지 않습니다. 잠시 뒤 다시 해 주세요'
      if (r.quiet) return `${w.name}에게 말을 걸었어요`
      this.asking = { id, name: w.name, t: 0 }
    }
    this.o.sound()?.chime()
    this.chip(`${w.name}의 대답을 기다려요…`)
    return voice ? `${w.name}에게 목소리로 말을 걸었어요 · 「좋아요」를 누르면 목소리로 이야기해요` : `${w.name}에게 말을 걸었어요 · 「좋아요」를 누르면 이야기가 열려요`
  }
  /** 받은 요청에 대답(인연 창의 받은 요청 칸에서) */
  async answer(m: Inbox, yes: boolean) {
    const name = m.name ?? '길벗'
    if (!yes) { if (serverOn && !m.from.startsWith('demo')) void api('POST', '/social', { to: m.from, kind: 'talk_no' }); return }
    if (this.with) this.end('mine')
    const wantVoice = m.v === 'voice' && this.voiceOk
    if (wantVoice) primeMic()
    let voice = wantVoice
    if (serverOn && !m.from.startsWith('demo')) {
      const r = await api('POST', '/social', { to: m.from, kind: 'talk_ok', voice: wantVoice })
      if (!r?.ok) { this.o.toast(r?.error === 'far' ? '그새 멀어졌어요 · 다시 가까이 가서 말을 걸어 보세요' : '이야기를 열지 못했어요', 2800); return }
      voice = !!r.voice
    }
    this.begin(m.from, name)
    if (voice) void this.voiceStart(m.from)
  }
  /** v40 이야기 중에 받은 「목소리로」 요청에 대답 */
  answerVoice(m: Inbox, yes: boolean) {
    const demo = m.from.startsWith('demo') || !serverOn
    if (!yes || !this.voiceOk || this.with?.id !== m.from) { if (!demo) void api('POST', '/social', { to: m.from, kind: 'voice_no' }); return }
    primeMic()
    if (demo) { void this.voiceStart(m.from); return }
    void api('POST', '/social', { to: m.from, kind: 'voice_ok' }).then(r => {
      if (r?.ok) void this.voiceStart(m.from); else this.o.toast('목소리를 잇지 못했어요 · 잠시 뒤 다시 해 주세요', 2600)
    })
  }
  /** v40 이야기 중 「🎙 목소리로」: 상대가 좋다고 하면 목소리가 열린다 */
  async askVoice() {
    const w = this.with; if (!w || this.voiceOn || !this.voiceOk) return
    if (Date.now() - this.voiceAsked < 15e3) { this.o.toast('목소리로 하자고 했어요 · 대답을 기다려요', 2200); return }
    this.voiceAsked = Date.now()
    primeMic()
    if (w.id.startsWith('demo') || !serverOn) { this.o.toast(`${w.name}에게 목소리로 하자고 했어요`, 1800); setTimeout(() => { if (this.with?.id === w.id) void this.voiceStart(w.id) }, 1400); return }
    const r = await api('POST', '/social', { to: w.id, kind: 'voice_req' })
    if (r?.voice) { void this.voiceStart(w.id); return }
    this.o.toast(r?.ok ? `${w.name}에게 목소리로 하자고 했어요 · 「좋아요」를 누르면 열려요` : r?.error === 'no_talk' ? '이야기가 끝났어요' : '목소리를 청하지 못했어요', 2600)
  }

  // ── 받은 소식 ──
  inbox(m: Inbox) {
    const name = m.name ?? '길벗'
    if (m.kind === 'talk_ok') { if (this.asking?.id === m.from) { this.asking = null; this.begin(m.from, name); if (m.v === 'voice' && this.voiceOk) void this.voiceStart(m.from) } return }
    if (m.kind === 'voice_ok') { if (this.with?.id === m.from && !this.voiceOn) void this.voiceStart(m.from); return }
    if (m.kind === 'voice_no') { dropPrimed(); if (this.with?.id === m.from) this.o.toast(`${name}은 지금은 글로 이야기하고 싶어 해요`, 2600); return }
    if (m.kind === 'voice_end') { if (this.with?.id === m.from && this.voiceOn) { this.voiceOff(false); this.o.toast(`${name}이 목소리를 껐어요 · 인사말로 이어서 이야기할 수 있어요`, 2800) } return }
    if (m.kind === 'talk_no') { dropPrimed(); if (this.asking?.id === m.from) { this.asking = null; this.chip(null); this.o.toast(`${name}은 지금 조용히 걷고 싶어 해요`, 2600) } return }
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
    $('talk').classList.remove('hide', 'far', 'voice', 'chips'); $('talk').style.opacity = '1'
    this.syncVoiceBtn()
    document.body.classList.add('talking')
    this.tg()?.botStay(id, true)
    { const tg = this.tg(); if (tg) tg.talkId = id }
    this.o.sound()?.chime()
    this.o.toast(`${name}과 이야기가 열렸어요 · 가까이 있는 동안 이야기할 수 있어요`, 2800)
  }
  end(why: 'mine' | 'theirs' | 'far') {
    const w = this.with; if (!w) return
    this.with = null; this.lastEnd = why
    if (this.voiceOn) this.voiceOff(false)
    this.typing(false)
    $('talk').classList.add('hide'); document.body.classList.remove('talking'); $('my-say').classList.remove('show')
    this.tg()?.botStay(w.id, false)
    { const tg = this.tg(); if (tg) tg.talkId = null }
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
    this.tg()?.showSay(w.id, text, Math.max(SAY_S * 1000, 3800 + text.length * 120))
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
    this.myBubbleT = Math.max(SAY_S, 3.8 + text.length * 0.12)
  }
  private demoReply(id: string, v: string) {
    const i = v.startsWith('p:') ? +v.slice(2) : -1
    const map: Record<number, number> = { 0: 16, 16: 0, 1: 1, 2: 18, 3: 18, 18: 19, 19: 22, 21: 22, 22: 9, 23: 5, 26: 9, 9: 27, 30: 30, 10: 30, 27: 26, 28: 26, 29: 26, 31: 26, 24: 27, 25: 9, 20: 21 }
    const reply = i >= 0 ? PHRASES[map[i] ?? 11] : ['그렇군요 🙂', '맞아요!', '좋아요, 함께 가요', '고마워요 🙏'][Math.floor(Math.random() * 4)]
    setTimeout(() => { if (this.with?.id === id) this.heard(`t:${reply}`) }, 1500)
  }

  // ── v40 목소리 ──
  /** 목소리 열기: 마이크 켜고 상대 목소리 받기 */
  private async voiceStart(id: string) {
    if (this.voiceOn || this.with?.id !== id) return
    $('talk').classList.add('voice'); $('talk').classList.remove('chips')
    $('talk-voice').classList.remove('hide', 'on', 'speak', 'muted', 'trouble')
    $('tv-state').textContent = '목소리 잇는 중…'
    $('btn-tv-mic').textContent = '🎙 마이크 켜짐'
    this.o.sound()?.chime()
    if (id.startsWith('demo') || !serverOn) {
      // 미리보기: 서버가 없어 상대 목소리는 없다. 내 마이크만 켜서 화면을 보여 준다
      this.demoVoice = { stream: null, id }
      try { this.demoVoice.stream = await (takePrimed() ?? navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })) } catch (e) {
        const k = micFailKind(e)
        if (k !== 'other') showMicHelp(k, e, () => navigator.mediaDevices.getUserMedia({ audio: true }).then(st => { if (this.demoVoice) { this.demoVoice.stream = st; this.micUi(true) } else st.getTracks().forEach(t => t.stop()); return true }, () => false))
      }
      if (!this.demoVoice) { this.demoVoice = null; return }
      $('talk-voice').classList.add('on'); $('tv-state').textContent = `${this.with?.name ?? '길벗'}과 목소리로 이야기 중(미리보기: 상대 목소리 없음)`
      return
    }
    const v = new VoiceRoom(async input => {
      const r = await api('POST', '/voice', { ...input, with: id })
      if (!r) throw new Error('voice (0)')
      if (r.status >= 400) throw new Error(`voice (${r.status})`)
      return r
    }, {
      onPeer: (who, on) => {
        if (this.voice !== v) return
        $('talk-voice').classList.toggle('on', on)
        $('tv-state').textContent = on ? `${this.tg()?.who(who)?.name ?? this.with?.name ?? '길벗'}과 목소리로 이야기 중` : '상대 목소리를 기다리는 중…'
        if (on) this.o.toast('목소리가 이어졌어요 · 가까이 있는 동안 이야기해요(녹음하지 않아요)', 2600)
      },
      onTrouble: msg => { if (this.voice === v) { $('talk-voice').classList.add('trouble'); this.o.toast(msg, 2600) } },
      onEnded: () => { if (this.voice === v) { this.voice = null; this.voiceUi(false) } },
    })
    this.voice = v
    await v.start()
    if (this.voice !== v) return
    if (v.noMic) {
      this.micUi(false); $('btn-tv-mic').textContent = '🎙 눌러서 마이크 켜기'
      // v45.4 앱 안 브라우저·막힘은 단추로 다시 눌러도 안 되므로 바로 할 일을 보여 준다
      const k = micFailKind(lastMicError)
      if (k === 'inapp' || k === 'denied') showMicHelp(k, lastMicError, this.micRetry(v)); else this.o.toast('「마이크 켜기」를 눌러 주세요 · 상대 목소리는 들을 수 있어요', 2600)
    }
    if (!v.peers.size) $('tv-state').textContent = '상대 목소리를 기다리는 중…'
  }
  /** v45.5 안내 카드의 「마이크 다시 켜기」: 대화를 끊지 않고 이 손길에서 다시 묻는다 */
  private micRetry(v: VoiceRoom) {
    return () => this.voice !== v ? Promise.resolve(false) : v.retryMic().then(r => {
      if (r !== 'ok' || this.voice !== v) return false
      this.micUi(true); this.o.toast('마이크가 켜졌어요 · 이제 말해 보세요', 2000); return true
    })
  }
  /** 목소리 끄기(이야기는 인사말로 이어짐). tell = 상대에게 알림 */
  voiceOff(tell: boolean) {
    const w = this.with
    const v = this.voice; this.voice = null
    if (v) void v.stop()
    if (this.demoVoice) { this.demoVoice.stream?.getTracks().forEach(t => t.stop()); this.demoVoice = null }
    if (tell && w && serverOn && !w.id.startsWith('demo')) void api('POST', '/social', { to: w.id, kind: 'voice_end' })
    this.voiceUi(false)
    if (tell) this.o.toast('목소리를 껐어요 · 인사말로 이어서 이야기할 수 있어요', 2400)
  }
  private voiceUi(on: boolean) {
    // v46 아이폰(웹킷) 버그: 게임 소리(Web Audio)·도인 목소리가 켜져 있으면 음성 통화가 무음이 될 수 있다 → 목소리 대화 동안 게임 소리를 멈춘다
    document.body.classList.toggle('voicing', on); window.dispatchEvent(new CustomEvent('gow-voice', { detail: on }))
    $('talk').classList.toggle('voice', on); $('talk').classList.remove('chips')
    $('talk-voice').classList.toggle('hide', !on)
    this.syncVoiceBtn()
  }
  private toggleMic() {
    const on = !(this.voice ? this.voice.micOn : this.demoVoice?.stream?.getAudioTracks()[0]?.enabled ?? false)
    if (this.voice) {
      this.voice.resume()
      if (this.voice.noMic) {
        const v = this.voice
        void v.retryMic().then(r => {
          if (this.voice !== v) return
          if (r === 'ok') { this.micUi(true); this.o.toast('마이크가 켜졌어요 · 이제 말해 보세요', 2000) }
          else showMicHelp(micFailKind(lastMicError), lastMicError, this.micRetry(v))
        })
        return
      }
      this.voice.setMic(on)
    }
    this.demoVoice?.stream?.getAudioTracks().forEach(t => { t.enabled = on })
    this.micUi(on)
  }
  private micUi(on: boolean) {
    $('talk-voice').classList.toggle('muted', !on)
    $('btn-tv-mic').textContent = on ? '🎙 마이크 켜짐' : '🔇 마이크 꺼짐'
  }
  /** 매 장면: 멀어질수록 작게 · 말하는 사람 머리 위에 🔊 */
  private voiceTick(dt: number, gap: number | null) {
    const v = this.voice, w = this.with
    if (!v || !w) return
    if (gap != null) v.setVolume(w.id, gap <= TALK_FADE_M ? 1 : Math.max(0.25, 1 - (gap - TALK_FADE_M) / (TALK_END_M - TALK_FADE_M) * 0.75))
    this.speakT += dt
    if (this.speakT < 0.5) return
    this.speakT = 0
    void v.speaking().then(set => {
      if (this.voice !== v) return
      $('talk-voice').classList.toggle('speak', set.size > 0)
      const t = Date.now()
      for (const id of set) if (t - (this.speakSaid.get(id) ?? 0) > 1600) { this.speakSaid.set(id, t); this.tg()?.showSay(id, '🔊', 1500) }
    })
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
    // v46 혜화 님 「사람과 마주하면 저절로 합장해서 사람이 많으면 앞으로 못 간다」 → 저절로 합장은 없앴다(합장 단추로만)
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
      this.voiceTick(dt, g)
    }
    // 내 말풍선을 내 머리 위에
    if (this.myBubbleT > 0) {
      this.myBubbleT -= dt
      // v47.7 고른 아이의 실제 키(동자승 1.32m 고정이 아님) · 앉으면 내려옴 · 머리에 바짝(가까운 내 머리 위 0.25m는 화면에서 너무 떠 보였다)
      const pl = w.player, p = tg.headOf(pl.group.position, pl.h * (pl.clip === 'sit' ? 0.62 : 1) - 0.13, w0, h0), el = $('my-say')
      // 1인칭(내 아바타가 사라짐)에서는 화면 가운데 아래쪽 고정 자리 — 보이지 않는 머리 위·화면 밖에 뜨지 않게
      const q = w.fp > 0.6 ? { x: w0 / 2, y: h0 * 0.62 } : p
      if (q) el.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -100%)`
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
    // v45 빛이 너무 커서 오류처럼 보였다 → 작고 은은하게
    const s = 1.8 + g * 0.8
    this.glowMesh.visible = this.glowSprite!.visible = true
    this.glowMesh.position.set(px, y, pz); this.glowMesh.scale.set(s, s, 1)
    ;(this.glowMesh.material as THREE.MeshBasicMaterial).opacity = g * 0.35
    this.glowSprite!.position.set(px, y + 1.0, pz); this.glowSprite!.scale.set(s * 0.7, 1.8, 1)
    ;(this.glowSprite!.material as THREE.SpriteMaterial).opacity = g * 0.15
  }
  private lastNear = new THREE.Vector3()
  private nearPos() {
    const tg = this.tg(); if (!tg) return null
    const c = tg.closest(BOW_NEAR_M + 1, true); if (!c) return null
    return tg.posOf(c.id)
  }
}
