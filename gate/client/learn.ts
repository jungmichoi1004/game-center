// v28 개발 3단계 「인연의 가르침」(원본 지시서 §19~28, §58): 길에서 만난 수행자들이 스님·도인에게 함께 배운다.
// 흐름: 만남 알아채기(서로 합장 · 오래 함께 걷기 · 이미 배우는 사람 곁) → 풍경 소리와 함께 스님이 길 앞에 나타남 → 초대(함께 배우기 / 다음에 배우기)
//       → 모두 그 자리에 앉음 → 음성 + 자막으로 다섯 마디 → 함께 푸는 물음(길벗이 고른 답이 보임) → 마침(작은 보상 · 수행일지 기록)
// · 혼자 걷는 사람: 쉼터에서 스님이 같은 가르침을 권한다. 수행일지에서 언제든 다시 보기(보상 없음)
// · 여럿이 같은 가르침: 서로 합장하면 임시 번호가 작은 쪽이 가르침을 고르고(내 상태 learn = "T03:i") 다른 쪽은 그것을 받아 같은 가르침을 듣는다.
//   진행은 각자 따로(한 사람이 나가도 나머지는 그대로), 물음에서 고른 답(learn = "T03:q:2", 원래 보기 번호)만 서로 보인다
// · 스님 그림은 문지기 그림(kbow_*)을 쓴다. 지금 세계의 문지기와 같은 사람은 고르지 않는다
import type { World } from './world'
import type { Together } from './together'
import type { Voice } from './voice'
import type { Sound } from './audio'
import { Keeper } from './keeper'
import sprites from './sprites.json'
import keepersCfg from './keepers.json'
import { assetUrl } from './assets'
import { toWorld, walkY, inClimb, BRIDGE } from './track'
import { STOP_D } from './course'
import { CHARS } from './chars'
import { sageById, sageImg, sageUrl } from './sages'
import { TEACHINGS, teachingById, teacherFor, teacherDef, metTeachers, pickTeaching, pickSpecial, canReward, markRewarded, addLearn, learnLog, learnedIds, type Teaching } from './learnlog'
import { sendLearn } from './net'
import { josa } from './worlds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const qs = new URLSearchParams(location.search)
/** ?learn=0 이면 길에서 가르침이 나타나지 않는다(자동 시험용) */
export const learnOff = qs.get('learn') === '0'
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

type Kind = 'pair' | 'solo' | 'join'
type State = 'idle' | 'invite' | 'lesson' | 'question' | 'done'
type Cfg = typeof sprites.keeper_bow

export interface LearnDeps {
  world: () => World | null
  together: () => Together | null
  voice: Voice
  sound: () => Sound | null
  toast: (t: string, ms?: number) => void
  bubble: (t: string, ms?: number) => void
  addCredit: (n: number) => void
  worldN: () => number
  keeperId: () => string | undefined
  place: () => string
  /** 기본 도인 그림(sprites.keeper_bow) */
  dosaImg: () => HTMLImageElement | null
  /** 이 가르침 때문에 걷기·합장 버튼을 막는다 */
  onBusy: (busy: boolean) => void
}

const imgCache = new Map<string, Promise<HTMLImageElement>>()
function teacherImg(id: string): Promise<HTMLImageElement> {
  let p = imgCache.get(id)
  if (!p) { const im = new Image(); im.src = assetUrl(`kbow_${id}.webp`); p = im.decode().then(() => im); p.catch(() => imgCache.delete(id)); imgCache.set(id, p) }
  return p
}
const cfgOf = (id: string) => (sageById(id)?.cfg ?? (id === 'dosa' ? sprites.keeper_bow : (keepersCfg as Record<string, Cfg>)[id])) as (Cfg & { base?: number }) | undefined
const srcOf = (id: string) => { const s = sageById(id); return s ? sageUrl(s.w) : id === 'dosa' ? assetUrl('keeper_bow.webp') : assetUrl(`kbow_${id}.webp`) }
/** 첫 장면(서 있는 모습) 머리 쪽을 동그란 얼굴 그림으로 */
function portrait(el: HTMLElement, id: string) {
  const c = cfgOf(id); if (!c) { el.style.backgroundImage = ''; return }
  const W = 132, H = W * c.fh / c.fw    // 얼굴이 동그라미(56px)를 채우도록 크게
  el.style.backgroundImage = `url("${srcOf(id)}")`
  el.style.backgroundSize = `${W * c.cols}px ${H * c.rows}px`
  const b = c.base ?? 0, bx = (b % c.cols) * W, by = Math.floor(b / c.cols) * H
  el.style.backgroundPosition = `${-(W * c.anchorX - 28) - bx}px ${-(H * (1 - c.charH - c.feetY)) + 2 - by}px`
}
const faceUrl = (char: string) => assetUrl(`face_${CHARS.some(c => c.id === char) ? char : 'monk'}.webp`)

export class Learn {
  state: State = 'idle'
  /** 마디가 끝나면 저절로 다음 마디로(시험에서는 끔) */
  auto = true
  kind: Kind = 'pair'
  t: Teaching | null = null
  /** v43 이 가르침을 맡은 스승(세계마다 다름) */
  tid = ''
  /** 이번 여정에서 배운 수 · 혼자 배우기 권한 적 있는가 */
  journeyLessons = 0
  private soloOffered = false
  /** v31 길가의 특별한 스님(이번 여정에 한 번) */
  private specialOffered = false
  private special = false
  /** 특별한 스님·도인을 만났을 때(세계지도 기록) */
  onMeet?: (name: string) => void
  private replay = false
  private keeper: Keeper | null = null
  private kd = 0; private kx = 0; private fade = 0; private fadeTo = 0
  private line = 0
  private lineSeq = 0
  private quietUntil = 0
  private declined = new Set<string>()
  private pick = -1
  private order: number[] = []
  private companions = 0
  private qTimer = 0
  private demoTimers: number[] = []
  private pendingFrom: string | null = null
  private inviteAt = 0

  constructor(private o: LearnDeps) {
    $('btn-learn-yes').addEventListener('click', () => void this.accept())
    $('btn-learn-no').addEventListener('click', () => this.decline())
    $('btn-ls-again').addEventListener('click', () => void this.speakLine(true))
    $('btn-ls-big').addEventListener('click', () => { const on = document.body.classList.toggle('learn-big'); localStorage.setItem('gow.learn.big', on ? '1' : '0') })
    $('btn-ls-next').addEventListener('click', () => this.next())
    $('btn-ls-leave').addEventListener('click', () => this.leave())
    $('btn-lq-check').addEventListener('click', () => this.check())
    $('btn-lq-done').addEventListener('click', () => this.finish())
    $('btn-ld-walk').addEventListener('click', () => this.close())
    $('btn-ld-journal').addEventListener('click', () => { this.close(); this.onJournal?.() })
    if (localStorage.getItem('gow.learn.big') === '1') document.body.classList.add('learn-big')
  }
  onJournal?: () => void
  /** v32 가르침을 마쳤을 때(가르침 번호, 함께 들은 길벗 임시 번호들) */
  onLearned?: (tid: string, ids: string[]) => void
  /** v50 초대를 받은 지 몇 ms(초대 중이 아니면 -1) — 자동 달리기 중에는 합장하고 지나간다 */
  get inviteAge() { return this.state === 'invite' ? performance.now() - this.inviteAt : -1 }
  get busy() { return this.state === 'lesson' || this.state === 'question' || this.state === 'done' }

  // ── 만남 알아채기 ──
  /** 서로 합장했을 때 · 오래 함께 걸었을 때 */
  async meet(id: string, how: 'greet' | 'walk') {
    if (!this.canOffer()) return
    const tg = this.o.together()
    // 임시 번호가 작은 쪽이 가르침을 고른다. 다른 쪽은 잠시 기다렸다가 그 가르침을 받는다(못 받으면 스스로 고름)
    const leader = !tg || tg.demo || !tg.myTag || tg.myTag < id
    let tid: string | null = null
    if (!leader) {
      this.pendingFrom = id
      for (let i = 0; i < 12 && !tid; i++) {
        await sleep(500)
        const w = tg?.nearby(14).find(x => x.id === id)
        const m = w?.learn ? /^(T\d{2,3}):/.exec(w.learn) : null
        if (m && teachingById(m[1])) tid = m[1]
      }
      this.pendingFrom = null
      if (!this.canOffer()) return
    }
    const t = tid ? teachingById(tid)! : pickTeaching(this.o.worldN(), this.o.keeperId())
    this.o.toast(how === 'greet' ? '두 수행자가 서로 합장했습니다 · 멀리서 은은한 풍경 소리가 들립니다' : '함께 걸어온 길 · 멀리서 은은한 풍경 소리가 들립니다', 3400)
    void this.offer(t, 'pair')
  }
  /** 매 장면: 이미 배우고 있는 수행자 곁에 오면 합류를 권한다 · 초대한 뒤 멀어지면 거둔다 · 스님 나타나기/사라지기 */
  update(dt: number) {
    const w = this.o.world()
    if (this.keeper && w) {
      this.fade += Math.sign(this.fadeTo - this.fade) * Math.min(Math.abs(this.fadeTo - this.fade), dt / 1.2)
      this.keeper.setOpacity(this.fade)
      this.keeper.update(dt, w.camera.position)
      if (this.fade <= 0 && this.fadeTo <= 0) this.dropKeeper()
    }
    if (!w) return
    if (this.state === 'invite') {
      // 초대를 받은 채 멀리 걸어가면(14m) 「다음에」로 본다. 40초가 지나도 마찬가지
      if (Math.abs(w.d - this.kd) > 14 || performance.now() - this.inviteAt > 40000) this.decline(true)
      return
    }
    if (this.state !== 'idle' || learnOff || performance.now() < this.quietUntil) return
    const tg = this.o.together(); if (!tg) return
    for (const x of tg.nearby(9)) {
      const m = x.learn ? /^(T\d{2,3}):(l\d|q)/.exec(x.learn) : null
      if (m && !this.declined.has(m[1]) && teachingById(m[1]) && this.canOffer()) {
        this.o.toast('곁의 수행자가 스님께 가르침을 듣고 있습니다', 3000)
        void this.offer(teachingById(m[1])!, 'join'); return
      }
    }
  }
  /** 쉼터에 들어섰을 때: 혼자 걷고 있으면 이 여정에서 한 번 권한다 */
  restArea() {
    if (this.soloOffered || this.journeyLessons > 0 || !this.canOffer()) return
    if ((this.o.together()?.nearby(14).length ?? 0) > 0) return
    this.soloOffered = true
    this.o.toast('쉼터에서 은은한 풍경 소리가 들립니다', 3000)
    void this.offer(pickTeaching(this.o.worldN(), this.o.keeperId()), 'solo')
  }
  /** v31 길가의 특별한 스님·도인(원본 지시서 §11 「길에서 만난 노스님」, §27 계절·시간·특별 초청 가르침).
   *  혼자 걷고 있을 때 여정마다 한 번, 시간대·계절에 맞는 스님이 길가에서 기다린다 */
  roadside(tod: string, season: string | null) {
    if (this.specialOffered || this.journeyLessons > 0 || !this.canOffer()) return false
    if ((this.o.together()?.nearby(14).length ?? 0) > 0) return false
    this.specialOffered = true
    const t = pickSpecial(this.o.worldN(), tod, season, this.o.keeperId())
    this.special = true
    this.o.toast('길가에 누군가 앉아 있습니다 · 합장으로 인사해 보세요', 3200)
    void this.offer(t, 'solo')
    return true
  }
  newJourney() { this.specialOffered = false; this.special = false; this.journeyLessons = 0; this.soloOffered = false; this.declined.clear(); this.quietUntil = 0; if (this.state !== 'idle') this.reset() }

  private canOffer() {
    const w = this.o.world()
    if (learnOff || !w || this.state !== 'idle' || this.pendingFrom || this.journeyLessons >= 3) return false
    if (performance.now() < this.quietUntil) return false
    if (w.stage !== 1 || w.arrived || w.autoTo >= 0 || document.body.dataset.gate === 'finish') return false
    if (w.d < 3 || w.d > STOP_D - 10) return false
    // 스님이 설 자리(앞 3~7m)가 절벽·강 건너는 곳이면 다음 기회에
    if (inClimb(w.d, 8) || (w.d > BRIDGE.d0 - 4 && w.d < BRIDGE.d1 + 2)) return false
    return true
  }

  // ── 스님 등장과 초대 ──
  private async offer(t: Teaching, kind: Kind) {
    const w = this.o.world(); if (!w || this.state !== 'idle') return
    this.t = t; this.kind = kind; this.replay = false
    this.tid = teacherFor(t, this.o.worldN())
    if (metTeachers.size >= 7) metTeachers.clear()
    metTeachers.add(this.tid)
    this.o.voice.who = teacherDef(this.tid).g
    this.state = 'invite'; this.inviteAt = performance.now()
    const tg = this.o.together(); if (tg) tg.learn = `${t.id}:i`
    // 길 앞 6m, 옆(왼쪽·오른쪽 번갈아)에 스님이 나타난다
    const side = Math.random() < 0.5 ? -1 : 1
    this.kd = w.d + 6
    await this.placeKeeper(this.tid, w.d + 6, side * 1.35)
    if (this.state !== 'invite' || this.t !== t) { this.fadeTo = 0; return }
    this.o.sound()?.chime()
    const tc = teacherDef(this.tid)
    $('li-role').textContent = tc.role
    portrait($('li-face'), this.tid)
    const text = kind === 'solo' ? (this.special && t.special ? t.special : t.solo) : kind === 'join' ? `마침 잘 오셨소. 지금 「${t.title}」${josa(t.title, '를', '을')} 함께 배우는 중이오. 곁에 앉아 들어 보겠소?` : t.invite
    $('li-text').textContent = text
    $('li-topic').textContent = `${this.special ? '특별한 만남' : '가르침'} · ${t.title} · 약 1분`
    if (this.special) this.onMeet?.(tc.name)
    $('learn-invite').classList.remove('hide')
    document.body.dataset.learnInvite = '1'
    void this.o.voice.say(text)
  }
  private async placeKeeper(id: string, d: number, x: number) {
    const w = this.o.world(); if (!w) return
    this.dropKeeper()
    const cfg = cfgOf(id)
    let img: HTMLImageElement | null = null
    try { const sg = sageById(id); img = sg ? await sageImg(sg.w) : id === 'dosa' ? this.o.dosaImg() : await teacherImg(id) } catch { img = null }
    if (!img || !cfg) { img = this.o.dosaImg(); if (!img) return }
    if (this.o.world() !== w) return
    const aniso = Math.min(4, w.renderer.capabilities.getMaxAnisotropy())
    this.keeper = new Keeper(img, teacherDef(id).h, aniso, (img === this.o.dosaImg() ? sprites.keeper_bow : cfg) as Cfg, 1)
    this.keeper.setOpacity(0); this.fade = 0; this.fadeTo = 1
    w.scene.add(this.keeper.group)
    this.moveKeeper(d, x)
  }
  /** v32.3 스님 답례: 수행자가 서 있으면 먼저 스님을 마주 보고 합장, 앉아 있으면 스님만 */
  private replyBow() {
    const w = this.o.world(), k = this.keeper; if (!k) return
    if (!w || w.player.clip === 'sit') { k.bow(); return }
    void w.bowFirst(k, this.kd, this.kx)
  }
  private moveKeeper(d: number, x: number) {
    if (!this.keeper) return
    this.kd = d; this.kx = x
    const p = toWorld(d, x)
    this.keeper.group.position.set(p.X, walkY(d), p.Z)
  }
  private dropKeeper() {
    if (!this.keeper) return
    this.keeper.group.parent?.remove(this.keeper.group); this.keeper.dispose(); this.keeper = null
  }

  decline(auto = false) {
    if (this.state !== 'invite' || !this.t) return
    this.declined.add(this.t.id)
    $('learn-invite').classList.add('hide'); delete document.body.dataset.learnInvite
    this.o.voice.stop()
    if (!auto) { this.replyBow(); this.o.bubble(`${teacherDef(this.tid).name}${josa(teacherDef(this.tid).name, '가', '이')} 합장하며 웃습니다 · 다음에 또 만나요`, 2600) }
    this.fadeTo = 0
    const tg = this.o.together(); if (tg) tg.learn = null
    this.state = 'idle'; this.t = null; this.special = false
    this.quietUntil = performance.now() + 60000
  }

  // ── 함께 앉아 듣기 ──
  async accept() {
    const w = this.o.world(), t = this.t
    if (this.state !== 'invite' || !w || !t) return
    $('learn-invite').classList.add('hide'); delete document.body.dataset.learnInvite
    this.o.voice.stop()
    this.state = 'lesson'
    this.o.onBusy(true)
    w.walking = false; w.running = false
    // 스님이 앞(3.3m)으로 와서 서고, 수행자들은 그 자리에 앉는다
    this.moveKeeper(w.d + 3.3, Math.max(-0.6, Math.min(0.6, w.x)))
    w.yaw = 0
    // v32.3 수행자가 먼저 스님을 마주 보고 합장 → 스님 답례 → 그 자리에 앉는다
    const k = this.keeper
    if (k) void w.bowFirst(k, this.kd, this.kx).then(() => { if (this.o.world() === w && this.keeper === k && w.player.clip !== 'sit') w.sit() })
    else w.sit()
    const tg = this.o.together()
    if (tg?.demo) tg.botsSit(w.d)
    this.companions = this.kind === 'solo' ? 0 : tg?.demo ? tg.count : Math.max(1, tg?.nearby(10).length ?? 0)
    this.o.sound()?.bell()
    this.showLesson(t)
  }
  /** 수행일지에서 다시 보기(장면 없이 글·목소리만, 보상 없음) */
  replayLesson(tid: string) {
    const t = teachingById(tid); if (!t || this.busy) return
    if (this.state === 'invite') this.decline(true)
    this.t = t; this.kind = 'solo'; this.replay = true; this.companions = 0
    { const e = learnLog().filter(x => x.t === tid).slice(-1)[0]; this.tid = teacherFor(t, e?.w || this.o.worldN()); this.o.voice.who = teacherDef(this.tid).g }
    this.state = 'lesson'
    this.o.onBusy(true)
    this.showLesson(t)
  }
  private showLesson(t: Teaching) {
    document.body.dataset.learn = this.replay ? 'replay' : 'on'
    $('lt-title').textContent = `가르침 · ${t.title}`
    $('lt-with').textContent = this.replay ? '다시 보기' : this.companions ? `함께 듣는 길벗 ${this.companions}명` : '혼자 듣는 중'
    $('lt-dots').innerHTML = t.lines.map(() => '<i></i>').join('')
    $('ls-role').textContent = `${teacherDef(this.tid).role} · 음성 + 자막`
    portrait($('ls-face'), this.tid)
    $('learn-top').classList.remove('hide'); $('learn-sub').classList.remove('hide')
    this.line = 0
    void this.speakLine()
  }
  private async speakLine(again = false) {
    const t = this.t; if (!t || this.state !== 'lesson') return
    const i = this.line, seq = ++this.lineSeq
    $('lt-n').textContent = `${i + 1} / ${t.lines.length}`
    $('lt-dots').querySelectorAll('i').forEach((el, k) => el.classList.toggle('on', k <= i))
    const el = $('ls-text'); el.textContent = t.lines[i]
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in')
    $('btn-ls-next').textContent = i >= t.lines.length - 1 ? '물음으로 ›' : '다음 ›'
    if (this.tgLearn() && !this.replay) this.tgLearn()!.learn = `${t.id}:l${i + 1}`
    const start = performance.now()
    await this.o.voice.say(t.lines[i], again)
    // 목소리가 없거나 꺼져 있으면 글 길이만큼 읽을 시간을 준다
    const read = Math.max(3200, t.lines[i].length * 95)
    const left = read - (performance.now() - start)
    await sleep(Math.max(1100, left))
    if (!this.auto) return
    if (seq === this.lineSeq && this.state === 'lesson' && !again) this.next()
    else if (seq === this.lineSeq && this.state === 'lesson' && again) { await sleep(600); if (seq === this.lineSeq && this.state === 'lesson') this.next() }
  }
  private tgLearn() { return this.replay ? null : this.o.together() }
  next() {
    const t = this.t; if (!t || this.state !== 'lesson') return
    this.lineSeq++
    this.o.voice.stop()
    if (this.line < t.lines.length - 1) { this.line++; void this.speakLine(); return }
    this.showQuestion()
  }
  /** 중간에 그만 듣기(불이익 없음, 기록·보상 없음) */
  leave() {
    if (this.state !== 'lesson' && this.state !== 'question') return
    this.lineSeq++
    this.o.voice.stop()
    const t = this.t
    this.hidePanels()
    if (!this.replay && t) { this.keeper?.reset(); this.replyBow(); this.o.bubble('언제든 다시 오시오 · 배움은 달아나지 않습니다', 2600); this.declined.add(t.id) }
    this.endLesson()
  }

  // ── 함께 푸는 물음 ──
  private showQuestion() {
    const t = this.t!; this.state = 'question'
    $('learn-top').classList.add('hide'); $('learn-sub').classList.add('hide')
    const q = t.question
    this.order = q.choices.map((_, i) => i)
    for (let i = this.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]] }
    this.pick = -1
    $('lq-kicker').textContent = this.companions ? '함께 푸는 물음' : this.replay ? '다시 풀어 보는 물음' : '생각해 보는 물음'
    $('lq-text').textContent = q.q
    const ol = $('lq-choices'); ol.innerHTML = ''
    this.order.forEach((oi, k) => {
      const li = document.createElement('li'), b = document.createElement('button')
      b.className = 'lqchoice'; b.dataset.k = String(k)
      b.innerHTML = '<span class="n"></span><span class="t"></span><span class="faces"></span>'
      b.querySelector('.n')!.textContent = '①②③④'[k] ?? ''
      b.querySelector('.t')!.textContent = q.choices[oi]
      b.addEventListener('click', () => { if (this.state !== 'question' || $('lq-choices').classList.contains('done')) return; this.pick = k; ol.querySelectorAll('.lqchoice').forEach(x => x.classList.toggle('on', x === b)); $<HTMLButtonElement>('btn-lq-check').disabled = false })
      li.appendChild(b); ol.appendChild(li)
    })
    ol.classList.remove('done')
    $('lq-status').textContent = this.companions ? '길벗이 고른 답은 얼굴로 보입니다' : ''
    $('lq-explain').textContent = ''; $('lq-explain').classList.add('hide')
    $<HTMLButtonElement>('btn-lq-check').disabled = true
    $('btn-lq-check').classList.remove('hide'); $('btn-lq-done').classList.add('hide')
    $('learn-q').classList.remove('hide')
    const tg = this.tgLearn(); if (tg) tg.learn = `${t.id}:q`
    void this.o.voice.say(q.q)
    // 미리보기 길벗도 잠시 생각한 뒤 답을 고른다(대개 맞힘)
    if (tg?.demo) {
      this.demoTimers.push(window.setTimeout(() => tg.botLearn('demo1', `${t.id}:q:0`), 2600))
      this.demoTimers.push(window.setTimeout(() => tg.botLearn('demo2', `${t.id}:q:${Math.random() < 0.75 ? 0 : 2}`), 4800))
    }
    clearInterval(this.qTimer)
    this.qTimer = window.setInterval(() => this.syncFaces(), 500)
  }
  /** 같은 가르침을 듣는 길벗이 고른 답(원래 보기 번호) */
  private others() {
    const t = this.t, tg = this.tgLearn(); if (!t || !tg) return []
    const out: { char: string; name: string; a: number }[] = []
    for (const x of tg.nearby(14)) {
      const m = x.learn ? new RegExp(`^${t.id}:q:(\\d)$`).exec(x.learn) : null
      if (m) out.push({ char: x.char, name: x.name, a: +m[1] })
    }
    return out
  }
  private syncFaces() {
    if (this.state !== 'question') { clearInterval(this.qTimer); return }
    const os = this.others()
    $('lq-choices').querySelectorAll<HTMLElement>('.lqchoice').forEach(b => {
      const oi = this.order[+(b.dataset.k ?? 0)]
      const f = b.querySelector('.faces')!
      const want = os.filter(o => o.a === oi).map(o => o.char).join(',')
      if (f.getAttribute('data-c') !== want) {
        f.setAttribute('data-c', want); f.innerHTML = ''
        for (const o of os.filter(o => o.a === oi)) { const im = document.createElement('img'); im.src = faceUrl(o.char); im.alt = o.name; f.appendChild(im) }
      }
    })
    if (!$('lq-choices').classList.contains('done')) {
      const n = os.length
      $('lq-status').textContent = this.companions ? (n ? `길벗 ${n}명이 답을 골랐어요` : '길벗이 고른 답은 얼굴로 보입니다') : ''
    } else this.statusAfter()
  }
  private check() {
    const t = this.t; if (!t || this.state !== 'question' || this.pick < 0) return
    const q = t.question, oi = this.order[this.pick], right = this.order.indexOf(q.answer)
    $('lq-choices').classList.add('done')
    $('lq-choices').querySelectorAll<HTMLElement>('.lqchoice').forEach((b, k) => { b.classList.toggle('right', k === right); b.classList.toggle('wrong', k === this.pick && k !== right) })
    const tg = this.tgLearn(); if (tg) tg.learn = `${t.id}:q:${oi}`
    this.ok = oi === q.answer
    $('lq-explain').textContent = (this.ok ? '맞았습니다. ' : '괜찮습니다, 함께 다시 생각해 봅시다. ') + q.explain
    $('lq-explain').classList.remove('hide')
    $('btn-lq-check').classList.add('hide'); $('btn-lq-done').classList.remove('hide')
    this.statusAfter()
    if (this.ok) this.o.sound()?.chime()
    void this.o.voice.say(q.explain)
  }
  private ok = false
  private statusAfter() {
    const t = this.t; if (!t) return
    const os = this.others()
    if (!this.companions) { $('lq-status').textContent = ''; return }
    const same = os.filter(o => o.a === this.order[this.pick]).length
    const allOk = this.ok && os.length > 0 && os.every(o => o.a === t.question.answer)
    $('lq-status').textContent = allOk ? '✓ 함께 맞혔어요 · 크레딧 +1 더' : same ? `길벗 ${same}명도 같은 답을 골랐어요` : os.length ? '길벗은 다른 답을 골랐어요 · 풀이를 함께 읽어 봐요' : '길벗이 아직 생각 중이에요'
    $('lq-status').classList.toggle('good', allOk)
  }

  // ── 마침 ──
  private finish() {
    const t = this.t; if (!t || this.state !== 'question') return
    clearInterval(this.qTimer)
    this.o.voice.stop()
    $('learn-q').classList.add('hide')
    this.state = 'done'
    const os = this.others()
    const together = this.companions > 0
    const allOk = together && this.ok && os.length > 0 && os.every(o => o.a === t.question.answer)
    let credit = 0, rewarded = false
    if (!this.replay && canReward(t.id)) {
      rewarded = true; credit = 1 + (allOk ? 1 : 0)
      markRewarded(t.id); this.o.addCredit(credit)
      sendLearn({ t: t.id, ok: this.ok, with: this.companions, both: allOk })
    }
    const place = this.replay ? '수행일지' : this.o.place()
    if (!this.replay) {
      addLearn({ t: t.id, at: new Date().toISOString(), w: this.o.worldN(), place, with: this.companions, ok: this.ok, rewarded, credit })
      this.journeyLessons++
      // v32 함께 배운 길벗(인연이면 인연의 나무에 꽃) · 오늘의 수행
      this.onLearned?.(t.id, this.companions ? (this.o.together()?.nearby(14) ?? []).map(x => x.id) : [])
    }
    const tg = this.tgLearn(); if (tg) tg.learn = `${t.id}:d`
    $('ld-kicker').textContent = this.replay ? '다 시 보 았 습 니 다' : '배 움 을 마 쳤 습 니 다'
    $('ld-title').textContent = `가르침 「${t.title}」`
    $('ld-chips').innerHTML = rewarded ? `<li>지혜의 두루마리 1</li><li>크레딧 +${credit}</li>` : ''
    $('ld-note').textContent = this.replay ? '다시 보기에는 보상이 없어요. 언제든 또 들을 수 있어요' : rewarded ? '같은 가르침은 하루에 한 번만 보상해요' : '오늘은 이 가르침의 보상을 이미 받았어요 · 배움은 그대로 적어 둡니다'
    const d = new Date()
    $('ld-log').innerHTML = ''
    const head = document.createElement('b'); head.textContent = this.replay ? '오늘 배운 것' : '수행일지에 적었어요'
    const l1 = document.createElement('span'); l1.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 · ${place}에서`
    const l2 = document.createElement('span'); l2.textContent = `${this.companions ? `길벗 ${this.companions}명과 함께 ` : ''}「${t.title}」${josa(t.title, '를', '을')} 배움`
    const l3 = document.createElement('em'); l3.textContent = t.summary
    $('ld-log').append(head, l1, l2, l3)
    $('ld-refs').innerHTML = ''
    for (const r of t.refs) { const li = document.createElement('li'); li.textContent = r; $('ld-refs').appendChild(li) }
    $('btn-ld-walk').textContent = this.replay ? '닫기' : '계속 걷기'
    $('btn-ld-journal').classList.toggle('hide', this.replay)
    $('learn-done').classList.remove('hide')
    this.o.sound()?.lotus()
    if (!this.replay) {
      const bye = Math.random() < 0.5 ? '오늘 배운 것을 기억해 두십시오. 언젠가 이 지혜가 새로운 문을 여는 데 도움이 될 것입니다.' : '배움은 여기에서 끝나는 것이 아닙니다. 길을 걸으며 오늘의 가르침을 다시 생각해 보십시오.'
      $('ld-bye').textContent = `${teacherDef(this.tid).name}: “${bye}”`
      void this.o.voice.say(bye)
    } else $('ld-bye').textContent = ''
  }
  /** 마침 카드 닫기 → 합장하고 일어나 다시 걷는다 */
  close() {
    $('learn-done').classList.add('hide')
    this.o.voice.stop()
    if (!this.replay && this.keeper) { this.keeper.reset(); this.replyBow() }
    this.endLesson()
  }
  private endLesson() {
    const replay = this.replay
    this.hidePanels()
    clearInterval(this.qTimer); this.demoTimers.forEach(clearTimeout); this.demoTimers = []
    const tg = this.o.together()
    if (!replay) {
      tg?.botsRelease()
      const w = this.o.world()
      if (w) void w.stand().then(() => { if (this.o.world() === w && this.state === 'idle') void w.hapjang() })
      setTimeout(() => { this.fadeTo = 0 }, 1800)
      window.setTimeout(() => { if (tg && this.state === 'idle') tg.learn = null }, 8000)
      this.quietUntil = performance.now() + 90000
    }
    this.state = 'idle'; this.t = null; this.replay = false; this.special = false
    delete document.body.dataset.learn
    this.o.onBusy(false)
  }
  private hidePanels() { for (const id of ['learn-invite', 'learn-top', 'learn-sub', 'learn-q', 'learn-done']) $(id).classList.add('hide'); delete document.body.dataset.learnInvite }
  /** 세계를 바꾸거나 다시 걸을 때 */
  reset() {
    this.lineSeq++
    this.o.voice.stop()
    this.hidePanels(); clearInterval(this.qTimer); this.demoTimers.forEach(clearTimeout); this.demoTimers = []
    this.dropKeeper(); this.fade = this.fadeTo = 0
    this.o.together()?.botsRelease()
    const tg = this.o.together(); if (tg) tg.learn = null
    const wasBusy = this.busy
    this.state = 'idle'; this.t = null; this.replay = false
    delete document.body.dataset.learn
    if (wasBusy) this.o.onBusy(false)
  }
  /** 장면을 새로 만들 때(옛 장면의 스님은 버린다) */
  detach() { this.keeper = null; this.fade = this.fadeTo = 0 }
}

/** 수행일지의 「배운 가르침」 목록 */
export function fillLearnList(ul: HTMLElement, count: HTMLElement, onReplay: (tid: string) => void) {
  const ids = learnedIds(), log = learnLog()
  count.textContent = `${ids.length} / ${TEACHINGS.length}`
  ul.innerHTML = ''
  if (!ids.length) {
    const li = document.createElement('li'); li.className = 'empty'
    li.textContent = '아직 배운 가르침이 없어요. 길에서 다른 수행자와 합장하거나 함께 걸으면 스님이 나타납니다. 혼자일 때는 쉼터에서 만날 수 있어요.'
    ul.appendChild(li); return
  }
  for (const id of ids.slice().reverse()) {
    const t = teachingById(id); if (!t) continue
    const last = log.filter(e => e.t === id).slice(-1)[0], d = new Date(last.at)
    const li = document.createElement('li')
    li.innerHTML = '<div><b></b><span></span></div><button class="ghost">다시 보기</button>'
    li.querySelector('b')!.textContent = `「${t.title}」 · ${teacherDef(teacherFor(t, last.w || t.worlds[0] || 1)).name}`
    li.querySelector('span')!.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 · ${last.place}${last.with ? ` · 길벗 ${last.with}명과` : ' · 혼자'} · ${t.concepts.length}개 개념`
    li.querySelector('button')!.addEventListener('click', () => onReplay(id))
    ul.appendChild(li)
  }
}
