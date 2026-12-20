// v24 함께 걷기: 같은 때 숲길을 걷는 다른 수행자가 보이고, 가까이에서 합장하면 서로 인사가 된다.
// · 서버(/api/presence)에 2초마다 내 자리를 알리고 가까운 수행자 몇 명을 받는다 → 그 사이는 부드럽게 이어 그린다
// · 이름은 원브레인월드 회원 별명, 손님은 '길벗'. 이름표는 화면 글(그리기 부담 없음)
// · 낮은 화질에서는 2명까지, 그림자 없이(그리기 횟수 예산)
// · 미리보기 주소(서버 없음)에서는 미리보기용 길벗 둘이 함께 걷는다(?together=demo 로 어디서나)
import * as THREE from 'three'
import { Player, CHAR_HEIGHT } from './player'
import { toWorld, walkY, locate } from './track'
import { loadChar, charCfg, CHARS, loadFront } from './chars'
import { presence, serverOn, type Other, type Inbox } from './net'
import { WALK_SPEED } from './world'
import { Crowd } from './crowd'
import { laneName } from '../server/lanes'

type Clips = Record<'walk' | 'hapjang' | 'sit', HTMLImageElement>
export interface Me { d: number; x: number; stage: number; clip: string; moving: boolean; char: string; world?: number; inr?: string | null; wx?: number; wz?: number }

interface Walker {
  id: string; char: string; p: Player; name: string; label: HTMLElement
  d: number; x: number; td: number; tx: number; v: number
  /** v44.2 넓은 땅: 실제 좌표로 따라간다(지금 · 따라갈 곳 · 마지막으로 받은 곳 · 빠르기 m/s) */
  wx: number; wz: number; gx: number; gz: number; rx: number; rz: number; vx: number; vz: number
  seen: number; clip: string; bowAt: number; greeted: number; near: boolean
  /** v28 함께 배우기: 이 수행자의 가르침 상태(T01:q:2 등) · 가까이 함께 있은 시간(초) */
  learn: string | null; nearT: number; walked: boolean
  /** v32 머리 위 말풍선 · 공동 지혜의 문 상태 · 나와 인연인가 · 마지막으로 본 말 시각 */
  sayEl: HTMLElement; sayAt: number; coop: string | null; bond: boolean
  /** v41 들어가 있는 건물·동굴(b12) · 마지막으로 알린 보물 소식 시각 */
  inr: string | null; trAt: number
  /** v35 화면 위 자리(누르기 판정) */
  rect: { x0: number; y0: number; x1: number; y1: number } | null
}
/** v32 정형 말(원본 지시서 §17) — 서버 PHRASE_N 과 개수를 같게 */
export const PHRASES = ['반갑습니다', '합장합니다 🙏', '어디로 가시나요?', '함께 가실까요?', '잠시 쉬었다 갈까요?', '함께 공부해 볼까요?', '좋은 가르침이네요', '새로운 것을 배웠습니다',
  '도와드릴까요?', '감사합니다', '다음에 만나요', '🙂', '🌸', '👍', '힘내세요 💪', '고요히 🍃',
  // v35 가까이 대화: 간단한 인사말 더(번호는 뒤에만 붙인다 · 서버 PHRASE_N 과 같게)
  '안녕하세요', '좋은 하루예요 ☀️', '같이 가요', '천천히 가요', '먼저 가세요', '경치가 참 좋네요', '여기 정말 예뻐요', '문제 같이 풀어요',
  '정답 찾았어요!', '축하해요 🎉', '고마워요 🙏', '괜찮아요', '미안해요', '응원할게요', '또 만나요 👋', '오늘도 수고했어요']
/** v35 대화창 빠른 인사말 차례(자주 쓰는 것 먼저) */
export const QUICK = [16, 0, 18, 21, 26, 15, 9, 30, 17, 19, 20, 22, 23, 24, 25, 27, 28, 29, 31, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14]
const SAY_MS = 4500
/** v28 함께 걷다 이만큼(초) 가까이 머물면 「오래 함께 걸었다」 */
export const WALK_TOGETHER_S = 25

const SEND_MS = 2000
const GREET_M = 6          // 이만큼 가까이에서
const GREET_WINDOW = 8000
/** v32.3 이만큼 가까우면 「바로 옆」: 서로 멈춰 서서 마주 합장 */
export const BOW_NEAR_M = 3
const SHOW_M = 45          // 이보다 멀면 안 그림
const qs = new URLSearchParams(location.search)
/** v38 미리보기에서 북적이는 길(먼 길벗 여럿)도 보여 준다(시험 주소 ?together=demo 에서는 ?crowd=demo 일 때만) */
export const crowdDemo = qs.get('crowd') === 'demo' || (qs.get('crowd') !== '0' && /claudeusercontent|claude\.ai|claude\.site/.test(location.hostname))
export const demoOn = qs.get('together') === 'demo' || (!serverOn && qs.get('together') !== '0' && /claudeusercontent|claude\.ai|claude\.site/.test(location.hostname))

export class Together {
  readonly group = new THREE.Group()
  private walkers = new Map<string, Walker>()
  /** v41 땅 지도에 그릴 길벗들(이름·길 좌표·인연인가) */
  /** v45 이름으로 길벗의 지금 실제 자리(보이는 사람만) */
  /** v46.6 지금 나와 이야기하는 사람(내 화면에서 이 사람은 나를 보고 선다) */
  talkId: string | null = null
  private rings: { mesh: THREE.Mesh; sign: HTMLElement }[] = []
  private ringTex: THREE.Texture | null = null
  posByName(name: string) { for (const w of this.walkers.values()) if (w.name === name) return { X: w.wx, Z: w.wz }; return null }
  mapPeople() { return [...this.walkers.values()].map(w => ({ name: w.name, d: w.d, x: w.x, bond: w.bond, inr: w.inr })) }
  /** v41 길벗이 서 있는 높이(큰길 밖·건물 안) — main 이 world 로 채운다 */
  private yAt0: ((d: number, x: number, inr: string | null) => number) | null = null
  get yAt() { return this.yAt0 }
  set yAt(f) { this.yAt0 = f; this.crowd.yAt = f ? (d, x) => f(d, x, this.me().inr ?? null) : null }
  /** v41 길벗이 보물을 찾았다는 소식 */
  onTreasure?: (name: string, kind: string, where: string, bond: boolean) => void
  private trToSend: string | null = null
  /** 내가 보물을 찾았다고 알린다(다음 소식 때 함께 보냄) */
  announceTreasure(kind: string, where: string) { this.trToSend = `${kind}:${where.replace(/[<>&"']/g, '').slice(0, 24)}`; void this.tick() }
  /** 두 사람 사이 실제 거리(큰길 밖에서는 d 만으로 재면 틀린다) */
  private far(d0: number, x0: number, d1: number, x1: number) { const a = toWorld(d0, x0), b = toWorld(d1, x1); return Math.hypot(a.X - b.X, a.Z - b.Z) }
  online = 0
  private myBowAt = -1e9
  private bowToSend = false
  private timer = 0
  private busy = false
  private v = new THREE.Vector3()
  /** 서로 합장했을 때 */
  onGreet?: (name: string, id: string) => void
  /** v32.3 바로 옆 수행자가 나에게 합장함 */
  onBowNear?: (o: { id: string; name: string; d: number; x: number }) => void
  /** v32.3 바로 옆(3m 안) 가장 가까운 수행자 */
  closest(maxM = BOW_NEAR_M, seen = false) {
    const m = this.me(); let best: Walker | null = null, bd = maxM
    for (const w of this.walkers.values()) { const dd = seen ? this.far(w.d, w.x, m.d, m.x) : this.far(w.td, w.tx, m.d, m.x); if (dd < bd && w.p.clip !== 'sit') { bd = dd; best = w } }
    return best ? { id: best.id, name: best.name, d: best.td, x: best.tx } : null
  }
  /** v28 가까이에서 오래 함께 걸었을 때 */
  onWalkTogether?: (name: string, id: string) => void
  /** v28 내 가르침 상태(서버로 보냄) · 서버가 알려 준 내 임시 번호 */
  learn: string | null = null
  myTag: string | null = null
  /** 다른 수행자가 처음 가까이 왔을 때 */
  onNear?: (name: string) => void
  /** 숲에 있는 사람 수가 바뀔 때(나 포함) */
  onCount?: (n: number) => void
  private bots: { id: string; char: string; name: string; d: number; x: number; v: number; bowAt: number; sit: number; wait?: number; learn?: string | null; say?: number; sayAt?: number; coop?: string | null; follow?: boolean; crowd?: boolean; lamp?: boolean }[] = []
  /** v38 먼 사람은 작고 단순하게(Crowd) · 가까운 max 명만 또렷하게 */
  readonly crowd: Crowd
  /** v38 늘 또렷하게 그릴 사람(동행·대화 상대) */
  pinned?: () => (string | null | undefined)[]
  /** v38 길 나누기: 지금 길 번호·이름 · 세계 전체 사람 수 · 다음 소식에 실어 보낼 「이 길로 옮기기」 */
  lane = 0
  laneName: string | null = null
  all = 0
  lanesN = 0
  private laneWish: number | null = null
  /** v38 길이 정해지거나 바뀌었을 때(why: new·fill·bond·doban·wish·stay, full: 꽉 차서 못 간 길) */
  onLane?: (o: { lane: number; name: string; why: string | null; full: string | null }) => void

  /** v32 이름표를 눌렀을 때(인연 창) · 나에게 온 소식 · 보낼 말 · 공동 지혜의 문 상태 · 방(숨은 세계) · 인연인 미리보기 길벗 */
  onPick?: (id: string) => void
  onInbox?: (list: Inbox[]) => void
  private sayToSend: number | null = null
  coop: string | null = null
  room: string | null = null
  demoBonds = new Set<string>()

  constructor(scene: THREE.Scene, private camera: THREE.Camera, private monk: Clips, private aniso: number,
              private me: () => Me, private layer: HTMLElement, private max = 4, private shadow = true, crowdMax = 36) {
    scene.add(this.group)
    this.crowd = new Crowd(scene, monk.walk, crowdMax)
  }
  /** v30 지혜 경주: 함께 걷기 서버 대신 경기방 참가자를 그린다 */
  source: (() => Other[]) | null = null
  get active() { return serverOn || demoOn || !!this.source }

  start() {
    if (!this.active) return
    if (demoOn && !serverOn && !this.source) {
      const m = this.me()
      this.bots = [
        { id: 'demo1', char: 'hanbok', name: '', d: m.d + 9, x: -0.7, v: 0.55, bowAt: 0, sit: 0 },
        { id: 'demo2', char: 'scholar', name: '', d: m.d - 5, x: 0.8, v: 0.95, bowAt: 0, sit: 0 },
      ]
      if (crowdDemo) this.demoCrowd(this.demoLaneN(1))
      this.setLane(1, 'new', null)
    }
    void this.tick()
    this.timer = window.setInterval(() => void this.tick(), SEND_MS)
  }
  stop() { clearInterval(this.timer); for (const id of [...this.walkers.keys()]) this.drop(id); this.crowd.clear() }
  setLimits(max: number, shadow: boolean, crowdMax?: number) { this.max = max; this.shadow = shadow; if (crowdMax !== undefined) this.crowd.max = crowdMax }

  // ── v38 길 나누기 ──
  /** 「이 길로 옮기기」: 다음 소식에 실어 보내고, 서버가 정해 준 길로 바뀐다 */
  switchLane(n: number) {
    if (this.bots.length) {   // 미리보기: 길마다 다른 길벗들
      const full = this.demoLaneN(n) >= 40 && n !== 1
      if (full) { this.onLane?.({ lane: this.lane, name: this.laneName ?? '', why: 'stay', full: laneName(n) }); return }
      this.bots = this.bots.filter(b => !b.crowd)
      if (crowdDemo) this.demoCrowd(this.demoLaneN(n))
      this.setLane(n, 'wish', null); this.applyBots(); return
    }
    this.laneWish = n; void this.tick()
  }
  private setLane(n: number, why: string | null, full: string | null) {
    const changed = n !== this.lane
    this.lane = n; this.laneName = n ? laneName(n) : null
    if (changed || full) {
      if (changed) { for (const id of [...this.walkers.keys()]) this.drop(id); this.crowd.clear() }
      this.onLane?.({ lane: n, name: this.laneName ?? '', why, full })
    }
  }
  /** 미리보기 길마다 사람 수(연꽃길은 북적, 다른 길은 조금) */
  demoLaneN(n: number) { return [0, 28, 12, 41, 5][n] ?? 0 }
  private demoCrowd(n: number) {
    const m = this.me(), ids = CHARS.map(c => c.id)
    for (let i = 0; i < Math.max(0, n - 3); i++) {
      const r = (k: number) => { const v = Math.sin((i + 1) * 12.9898 * k + n * 7.1) * 43758.5453; return v - Math.floor(v) }
      this.bots.push({ id: `c${n}_${i}`, char: ids[Math.floor(r(1) * ids.length)], name: '', d: Math.max(2, m.d - 25 + r(2) * 95), x: (r(3) - 0.5) * 2.4, v: 0.45 + r(4) * 0.7, bowAt: 0, sit: r(5) < 0.15 ? 6 + r(6) * 20 : 0, crowd: true, lamp: n === 28 && i < 2 })
    }
  }

  /** 내가 합장했을 때(합장 버튼) */
  bow() {
    this.myBowAt = performance.now(); this.bowToSend = true
    for (const w of this.walkers.values()) this.checkGreet(w)
    if (this.bots.length) for (const b of this.bots) {
      // v32.3 바로 옆(3m 안) 길벗은 걸음을 멈추고 돌아서서 마주 합장한다
      const m = this.me(), close = Math.hypot(b.d - m.d, b.x - m.x) < BOW_NEAR_M
      if (close) b.wait = 4.5
      if (Math.abs(b.d - m.d) < GREET_M) setTimeout(() => { b.bowAt = Date.now() }, close ? 900 : 1300)
    }
    void this.tick()
  }

  private async tick() {
    if (this.busy || document.hidden) return
    this.busy = true
    try {
      const m = this.me(), bow = this.bowToSend
      this.bowToSend = false
      if (this.source) { this.apply(this.source()); return }
      if (this.bots.length) { this.applyBots(); return }
      const say = this.sayToSend; this.sayToSend = null
      const tr = this.trToSend; this.trToSend = null
      const wish = this.laneWish
      const r = await presence({ ...m, inr: undefined, d: +m.d.toFixed(2), x: +m.x.toFixed(2), ...(bow ? { bow: true } : {}), ...(this.learn ? { learn: this.learn } : {}),
        ...(say !== null ? { say } : {}), ...(this.coop ? { coop: this.coop } : {}), ...(this.room ? { room: this.room } : {}), ...(wish ? { lane: wish } : {}), ...(m.inr ? { inr: m.inr } : {}), ...(tr ? { tr } : {}) })
      if (!r) { if (bow) this.bowToSend = true; if (say !== null) this.sayToSend = say; if (tr) this.trToSend = tr; return }
      // 보낸 바람만 지운다(요청 중에 새로 고른 길은 다음 번에 보냄)
      if (this.laneWish === wish) this.laneWish = null
      this.all = r.all ?? r.online; this.lanesN = r.lanes ?? 1
      if (typeof r.lane === 'number' && (r.lane !== this.lane || r.full)) this.setLane(r.lane, r.why ?? null, r.fullName ?? null)
      if (r.inbox.length) this.onInbox?.(r.inbox)
      if (r.you) this.myTag = r.you
      if (r.online !== this.online) { this.online = r.online; this.onCount?.(r.online) }
      this.apply(r.others)
    } finally { this.busy = false }
  }

  private applyBots() {
    const now = Date.now()
    const list: Other[] = this.bots.map(b => ({ id: b.id, d: b.d, x: b.x, stage: 1, clip: b.sit > 0 ? 'sit' : 'walk', moving: b.v > 0 && b.sit <= 0, char: b.char, name: null, bowAgo: b.bowAt ? now - b.bowAt : null, age: 0, learn: b.learn ?? null,
      say: b.say ?? null, sayAgo: b.sayAt ? now - b.sayAt : null, coop: b.coop ?? null, bond: this.demoBonds.has(b.id) || !!b.lamp }))
    const n = this.bots.length + 1
    this.all = n + 20; this.lanesN = 4
    if (this.online !== n) { this.online = n; this.onCount?.(n) }
    this.apply(list)
  }

  private apply(all: Other[]) {
    const t = performance.now()
    // v38 가까운 max 명만 또렷하게, 나머지는 작고 단순하게(Crowd). 이미 또렷한 사람은 조금 멀어져도 그대로(자주 바뀌지 않게)
    const m0 = this.me(), dist = (o: Other) => this.far(o.d, o.x, m0.d, m0.x)
    // v41 같은 건물 안(또는 둘 다 바깥)인 사람만 보인다
    const valid = all.filter(o => typeof o.id === 'string' && Number.isFinite(o.d) && Number.isFinite(o.x) && (o.inr ?? null) === (m0.inr ?? null)).sort((a, b) => dist(a) - dist(b))
    const pin = new Set((this.pinned?.() ?? []).filter(Boolean) as string[])
    const near = new Set<string>()
    for (const o of valid) if (pin.has(o.id) && near.size < this.max) near.add(o.id)
    valid.forEach((o, i) => { if (near.size < this.max && this.walkers.has(o.id) && i < this.max + 2) near.add(o.id) })
    for (const o of valid) { if (near.size >= this.max) break; near.add(o.id) }
    for (const id of [...this.walkers.keys()]) if (!near.has(id) && valid.some(o => o.id === id)) this.drop(id)
    this.crowd.set(valid.filter(o => !near.has(o.id)))
    const list = valid.filter(o => near.has(o.id))
    for (const o of list) {
      let w: Walker | null | undefined = this.walkers.get(o.id)
      if (!w) w = this.add(o)
      if (!w) continue
      // 받은 자리 + 그 사이 움직인 만큼 앞으로(2초마다라 멈칫하지 않게)
      // v44.2 혜화 님 「다른 아바타가 보이다 안보이다」: 예전에는 길 방향(d)으로만, 그것도 앞으로만 미리 걸려 두어서
      //   들판·옆길·뒤로 걷는 사람은 2초마다 엉뚱한 곳으로 밀렸다가 튀어 돌아왔다 → 실제 좌표(X, Z)의 빠르기로 따라간다
      const P = toWorld(o.d, o.x), el = Math.max(0.5, (t - w.seen) / 1000)
      const jx = P.X - w.rx, jz = P.Z - w.rz, jump = Math.hypot(jx, jz)
      if (jump > 25) { w.wx = w.gx = P.X; w.wz = w.gz = P.Z; w.vx = w.vz = 0; w.d = o.d; w.x = o.x }   // 순간 이동(도반 찾기·문 지나기)
      else {
        const sp = jump / el, k = sp > WALK_SPEED * 3.4 ? WALK_SPEED * 3.4 / sp : 1
        w.vx = o.moving ? jx / el * k : 0; w.vz = o.moving ? jz / el * k : 0
        w.gx = P.X; w.gz = P.Z
      }
      w.rx = P.X; w.rz = P.Z
      w.v = Math.hypot(w.vx, w.vz)
      w.td = o.d; w.tx = o.x; w.seen = t
      w.learn = typeof o.learn === 'string' ? o.learn : null
      w.coop = typeof o.coop === 'string' ? o.coop : null
      w.inr = o.inr ?? null
      // v41 보물 소식: 새 소식이면 한 번 알린다
      if (typeof o.tr === 'string' && o.trAgo != null && o.trAgo < 8000) {
        const at = t - o.trAgo
        if (at - w.trAt > 3000) { w.trAt = at; const [k, ...wh] = o.tr.split(':'); this.onTreasure?.(w.name, k, wh.join(':'), w.bond) }
      }
      if (!!o.bond !== w.bond) { w.bond = !!o.bond; w.label.classList.toggle('bond', w.bond) }
      // v32 머리 위 말풍선: 새 말이면 4.5초 보인다
      if (typeof o.say === 'number' && o.sayAgo != null && o.sayAgo < SAY_MS && PHRASES[o.say]) {
        const at = t - o.sayAgo
        if (at - w.sayAt > 1500) { w.sayAt = at; this.sayOn(w, PHRASES[o.say]) }
      }
      if (o.clip !== w.clip) {
        w.clip = o.clip
        if (o.clip === 'sit') w.p.sit(); else if (w.p.clip === 'sit') void w.p.stand()
      }
      if (o.bowAgo !== null && o.bowAgo >= 0 && o.bowAgo < 4000) {
        const at = t - o.bowAgo
        if (at - w.bowAt > 3000) {
          w.bowAt = at; if (w.p.clip !== 'sit') void w.p.hapjang(this.facesMe(w)); this.checkGreet(w)
          // v32.3 바로 옆에서 나에게 합장하면 나도 멈춰 서서 마주 보고 합장(내가 먼저 했으면 답례는 하지 않음)
          const m = this.me()
          if (this.far(w.td, w.tx, m.d, m.x) < BOW_NEAR_M && t - this.myBowAt > 6000) this.onBowNear?.({ id: w.id, name: w.name, d: w.td, x: w.tx })
        }
      }
    }
    for (const [id, w] of this.walkers) if (t - w.seen > SEND_MS * 3.5) this.drop(id)
  }

  private add(o: Other): Walker | null {
    const vis = [...this.walkers.values()]
    if (vis.length >= this.max) return null
    const known = CHARS.find(c => c.id === o.char)
    const char = known ? o.char : 'monk'
    const name = o.name ? `${o.name} 님` : '길벗'   // 미리보기 길벗도 '길벗'
    const label = document.createElement('div')
    label.className = 'walker-name'
    const nm = document.createElement('span'); nm.textContent = name; label.appendChild(nm)
    const sayEl = document.createElement('i'); sayEl.className = 'walker-say'; label.appendChild(sayEl)
    // v32 이름표를 누르면 인연 창(합장·인연 맺기·함께 걷기·말 건네기·선물·차단)
    label.setAttribute('role', 'button'); label.tabIndex = 0; label.setAttribute('aria-label', `${name} · 인연 창 열기`)
    label.addEventListener('click', () => { if (this.pressFired) { this.pressFired = false; return } this.onPick?.(o.id) })
    // v35 이름표·말풍선을 길게 누르면 신고·차단
    let pt = 0
    label.addEventListener('pointerdown', () => { clearTimeout(pt); pt = window.setTimeout(() => { this.pressFired = true; this.onLongPress?.(o.id) }, 600) })
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) label.addEventListener(ev, () => clearTimeout(pt))
    label.addEventListener('contextmenu', e => e.preventDefault())
    this.layer.appendChild(label)
    const p = this.makePlayer(char, this.monk)
    const P0 = toWorld(o.d, o.x)
    const w: Walker = { id: o.id, char, p, name, label, d: o.d, x: o.x, td: o.d, tx: o.x, v: 0, wx: P0.X, wz: P0.Z, gx: P0.X, gz: P0.Z, rx: P0.X, rz: P0.Z, vx: 0, vz: 0, seen: performance.now(), clip: 'walk', bowAt: -1e9, greeted: -1e9, near: false, learn: typeof o.learn === 'string' ? o.learn : null, nearT: 0, walked: false,
      sayEl, sayAt: -1e9, coop: typeof o.coop === 'string' ? o.coop : null, bond: !!o.bond, rect: null, inr: o.inr ?? null, trAt: 0 }
    if (w.bond) label.classList.add('bond')
    this.walkers.set(o.id, w)
    // 다른 아이 그림은 받아지면 바꿔 낀다
    const pl = loadChar(char)
    if (pl) pl.then(img => { const cur = this.walkers.get(o.id); if (!cur || cur.p !== p) return; this.group.remove(p.group); cur.p = this.makePlayer(char, img) }).catch(() => {})
    return w
  }

  /** v34 나보다 앞(화면 안쪽)에 있는 길벗은 뒤돌아 나를 마주 보고 합장한다(앞모습 그림) */
  private facesMe(w: Walker) { const m = this.me(); return w.d > m.d + 0.5 }
  private makePlayer(char: string, img: Clips) {
    const info = CHARS.find(c => c.id === char)
    const p = new Player(img, this.aniso, char === 'monk' ? undefined : charCfg(char), info?.h ?? CHAR_HEIGHT)
    void loadFront(char).then(f => { if (f) p.setFront(f.img, f.cfg, this.aniso) })
    if (!this.shadow) p.group.children[p.group.children.length - 1].visible = false
    this.group.add(p.group)
    return p
  }

  private drop(id: string) {
    const w = this.walkers.get(id); if (!w) return
    this.group.remove(w.p.group); w.label.remove(); this.walkers.delete(id)
  }

  private checkGreet(w: Walker) {
    const t = performance.now(), m = this.me()
    if (this.far(w.d, w.x, m.d, m.x) > GREET_M || t - w.greeted < 20000) return
    if (Math.abs(this.myBowAt - w.bowAt) < GREET_WINDOW && t - Math.min(this.myBowAt, w.bowAt) < GREET_WINDOW + 4000) {
      w.greeted = t; this.onGreet?.(w.name, w.id)
    }
  }

  /** 매 장면: 미리보기 길벗 걷기, 다른 수행자 자리·동작, 이름표 */
  update(dt: number, w0: number, h0: number) {
    const m = this.me()
    for (const b of this.bots) {
      // v38 미리보기의 먼 길벗들: 제 빠르기로 걷다가 길 끝에 닿으면 내 뒤에서 다시 걷는다
      if (b.crowd) {
        if (b.sit > 0) { b.sit -= dt; continue }
        b.d += WALK_SPEED * b.v * dt
        if (b.d > 118 || b.d < m.d - 40) { b.d = Math.max(2, m.d - 30 - Math.random() * 10); if (Math.random() < 0.2) b.sit = 8 + Math.random() * 12 }
        continue
      }
      // 미리보기 길벗: 내 앞뒤에서 천천히 걷고, 가끔 쉬어 앉는다
      if (b.sit > 0) { b.sit -= dt; continue }
      // v35 이야기하는 길벗은 내 곁(조금 앞)에서 함께 걷는다
      if (b.follow) { const tgt = m.d + 1.8, lim = WALK_SPEED * 3.4 * dt; b.d += Math.max(-lim, Math.min(lim, (tgt - b.d) * 1.8 * dt)); continue }
      if (b.wait && b.wait > 0) { b.wait -= dt; continue }
      if (this.held) continue
      const gap = b.d - m.d
      const sp = WALK_SPEED * (gap > 14 ? 0.15 : gap < -10 ? 1.6 : b.v)
      b.d = Math.min(118, b.d + sp * dt)
      if (b.d >= 118) b.v = 0
    }
    this.crowd.update(dt, m.d)
    let i = 0
    const half = 0.5
    // v46.6 혜화 님 「대화하려면 멈춰서 서로 마주 보고」: 이야기하는 사람들(서버 clip 'talk' + 지금 나와 이야기하는 사람 + 나)
    const mXZ = m.wx !== undefined && m.wz !== undefined ? { X: m.wx, Z: m.wz } : toWorld(m.d, m.x)
    const talkers: { id: string; X: number; Z: number }[] = []
    for (const w of this.walkers.values()) if (w.clip === 'talk' || w.id === this.talkId) talkers.push({ id: w.id, X: w.wx, Z: w.wz })
    if (this.talkId) talkers.push({ id: '', X: mXZ.X, Z: mXZ.Z })
    for (const w of this.walkers.values()) {
      const tk = w.clip === 'talk' || (w.id === this.talkId && Math.hypot(w.vx, w.vz) < 0.3)   // 걸어가는 중이면 걷는 모습 그대로
      if (tk) { w.vx = w.vz = 0 }   // 앞으로 미끄러지지 않게(받은 자리로는 따라간다)
      // 받은 자리를 향해 부드럽게, 그 사이는 걷던 빠르기로 앞으로
      // v32.3 합장하는 동안은 멈춰 섬 · v35 받은 자리로는 계속 다가간다(덜 따라온 자리에 얼어붙지 않게)
      // v44.2 실제 좌표로: 받은 자리를 향해 부드럽게, 그 사이(소식이 3초 넘게 없으면 멈춤)는 걷던 쪽·빠르기로
      if (w.p.clip !== 'hapjang' && w.p.clip !== 'hapf' && performance.now() - w.seen < 3000) { w.gx += w.vx * dt; w.gz += w.vz * dt }
      const ox = w.wx, oz = w.wz, kk = Math.min(1, dt * 2.6)
      w.wx += (w.gx - w.wx) * kk; w.wz += (w.gz - w.wz) * kk
      const mv = Math.hypot(w.wx - ox, w.wz - oz)
      const sp = mv / Math.max(dt, 1e-3) / WALK_SPEED
      if (mv > 1e-4) { const l = locate(w.wx, w.wz); w.d = l.d; w.x = l.x }
      const wy = this.yAt ? this.yAt(w.d, w.x, w.inr) : walkY(w.d)
      const pw = { X: w.wx, Z: w.wz }
      w.p.group.position.set(pw.X, wy, pw.Z)
      // 걷는 쪽을 본다(서 있으면 길 방향)
      // v45 그림(납작한 판)은 늘 내 카메라를 본다(옆으로 걸을 때 얇아지며 사라지던 문제)
      w.p.group.rotation.y = Math.atan2(this.camera.position.x - pw.X, this.camera.position.z - pw.Z)
      // 이야기하는 사람: 멈춰 서서, 함께 이야기하는 쪽이 내 카메라 쪽이면 앞모습(나를 보고 선다)
      if (tk) {
        let cx = 0, cz = 0, n = 0
        for (const q of talkers) if (q.id !== w.id && Math.hypot(q.X - w.wx, q.Z - w.wz) < 6) { cx += q.X; cz += q.Z; n++ }
        if (n) { cx /= n; cz /= n; w.p.frontStand((cx - w.wx) * (this.camera.position.x - w.wx) + (cz - w.wz) * (this.camera.position.z - w.wz) > 0) }
        else w.p.frontStand(false)
      } else w.p.frontStand(false)
      w.p.update(dt, tk ? 0 : Math.min(2.2, sp))
      const dist = this.far(w.d, w.x, m.d, m.x)
      const o = 1 - Math.max(0, Math.min(1, (dist - (SHOW_M - 10)) / 10))
      w.p.setOpacity(o)
      // 이름표: 머리 위
      this.v.set(pw.X, wy + (CHARS.find(c => c.id === w.char)?.h ?? CHAR_HEIGHT) * (w.p.clip === 'sit' ? 0.62 : 1) + 0.25, pw.Z).project(this.camera)   // v28 앉으면 이름표도 내려옴
      const on = o > 0.05 && this.v.z < 1 && Math.abs(this.v.x) < 1.1 && this.v.y > -1 && this.v.y < 1.1
      w.label.style.display = on ? '' : 'none'
      if (on) w.label.style.transform = `translate(${((this.v.x + 1) * half * w0).toFixed(1)}px, ${((1 - this.v.y) * half * h0).toFixed(1)}px) translate(-50%, -100%)`
      // v35 누르기 판정용 화면 자리: 발끝 ~ 머리 위
      if (on) {
        const hx = (this.v.x + 1) * half * w0, hy = (1 - this.v.y) * half * h0
        this.v.set(pw.X, wy, pw.Z).project(this.camera)
        const fy = (1 - this.v.y) * half * h0, hh = Math.max(24, fy - hy), hw = Math.max(34, hh * 0.5)
        w.rect = { x0: hx - hw / 2, y0: hy - 16, x1: hx + hw / 2, y1: fy + 8 }
      } else w.rect = null
      w.label.classList.toggle('glow', dist < BOW_NEAR_M + 0.3)
      const near = dist < 4.5
      if (near && !w.near) this.onNear?.(w.name)
      w.near = near
      // v28 오래 함께 걷기: 6m 안에 머문 시간을 모은다(멀어지면 천천히 줄어듦)
      w.nearT = dist < 6 ? w.nearT + dt : Math.max(0, w.nearT - dt * 0.5)
      if (!w.walked && w.nearT >= WALK_TOGETHER_S) { w.walked = true; this.onWalkTogether?.(w.name, w.id) }
      i++
    }
    this.drawRings(talkers, w0, h0)
    return i
  }
  /** v46.6 이야기하는 무리 둘레에 금빛 동그라미 + 「💬 이야기 나누는 중 · N명」(지나가는 사람도 알 수 있게) */
  private drawRings(talkers: { id: string; X: number; Z: number }[], w0: number, h0: number) {
    const groups: { id: string; X: number; Z: number }[][] = []
    const used = new Set<number>()
    for (let a = 0; a < talkers.length; a++) {
      if (used.has(a)) continue
      const g = [talkers[a]]; used.add(a)
      for (let k = 0; k < g.length; k++) for (let b = 0; b < talkers.length; b++) if (!used.has(b) && Math.hypot(talkers[b].X - g[k].X, talkers[b].Z - g[k].Z) < 6) { used.add(b); g.push(talkers[b]) }
      if (g.length >= 2) groups.push(g)
    }
    if (!this.ringTex) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256
      const c = cv.getContext('2d')!
      const gr = c.createRadialGradient(128, 128, 60, 128, 128, 126)
      gr.addColorStop(0, 'rgba(255,220,120,0)'); gr.addColorStop(0.72, 'rgba(255,220,120,.16)'); gr.addColorStop(0.86, 'rgba(255,206,80,.95)'); gr.addColorStop(0.93, 'rgba(255,236,170,.9)'); gr.addColorStop(1, 'rgba(255,206,80,0)')
      c.fillStyle = gr; c.fillRect(0, 0, 256, 256)
      this.ringTex = new THREE.CanvasTexture(cv)
    }
    while (this.rings.length < groups.length && this.rings.length < 6) {
      const geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2)
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, depthWrite: false, fog: false }))
      mesh.renderOrder = 4; this.group.add(mesh)
      const sign = document.createElement('div'); sign.className = 'talk-sign'; this.layer.appendChild(sign)
      this.rings.push({ mesh, sign })
    }
    this.rings.forEach((r, k) => {
      const g = groups[k]
      r.mesh.visible = !!g; r.sign.style.display = g ? '' : 'none'
      if (!g) return
      let X = 0, Z = 0; for (const q of g) { X += q.X; Z += q.Z } X /= g.length; Z /= g.length
      let R = 0; for (const q of g) R = Math.max(R, Math.hypot(q.X - X, q.Z - Z))
      R = Math.max(1.5, R + 0.7)
      const l = locate(X, Z), y = this.yAt ? this.yAt(l.d, l.x, this.me().inr ?? null) : walkY(l.d)
      r.mesh.position.set(X, y + 0.06, Z); r.mesh.scale.set(R, 1, R)
      this.v.set(X, y + 2.35, Z).project(this.camera)
      const on = this.v.z < 1 && Math.abs(this.v.x) < 1.1 && this.v.y > -1 && this.v.y < 1.1
      // v47.19 내가 든 무리는 아래 「이야기 나누는 중」 줄이 이미 알려 준다 → 머리 위 팻말이 상대 말풍선을 가리지 않게 숨김
      r.sign.style.display = on && !g.some(q => q.id === '') ? '' : 'none'
      if (on) { r.sign.textContent = `💬 이야기 나누는 중 · ${g.length}명`; r.sign.style.transform = `translate(${((this.v.x + 1) * 0.5 * w0).toFixed(1)}px, ${((1 - this.v.y) * 0.5 * h0).toFixed(1)}px) translate(-50%, -100%)` }
    })
  }
  /** v28 가까이(r m 안) 있는 수행자들 */
  nearby(r = 8) {
    const m = this.me()
    // 가까운 사람부터(미리보기에서 먼 길벗이 말을 걸어 와 곧바로 「멀어져서 끝남」이 되던 일 막기)
    return [...this.walkers.values()].map(w => ({ w, g: this.far(w.d, w.x, m.d, m.x) })).filter(o => o.g < r).sort((a, b) => a.g - b.g).map(o => o.w).map(w => ({ id: w.id, name: w.name, char: w.char, d: w.d, learn: w.learn, coop: w.coop, bond: w.bond, clip: w.p.clip }))
  }
  get demo() { return this.bots.length > 0 }
  /** v41 함께 보물 찾기: r m 안 길벗과 나를 이름순으로 줄 세운 내 차례(쪽지 나누기) */
  party(r = 30) {
    const ids = this.nearby(r).map(w => w.id), me = this.myTag ?? 'me'
    const all = [...ids, me].sort()
    return { i: all.indexOf(me), n: all.length, names: this.nearby(r).map(w => w.name) }
  }
  /** v28 미리보기 길벗: 내 곁으로 와서 함께 앉는다 / 다시 일어나 걷는다 */
  private held = false
  botsSit(d: number) {
    this.held = true
    this.bots.filter(b => !b.crowd).forEach((b, i) => { b.d = d + (i ? 0.5 : 0.8); b.x = i ? -0.8 : 0.8; b.sit = 1e6 })   // 뒷모습 화면(좁은 세로 화면) 안에 보이게 내 양옆 조금 앞
    if (this.bots.length) this.applyBots()
  }
  botsRelease() { this.held = false; this.bots.filter(b => !b.crowd).forEach(b => { b.sit = 0; b.learn = null }); if (this.bots.length) this.applyBots() }
  botLearn(id: string, v: string | null) { const b = this.bots.find(x => x.id === id); if (b) { b.learn = v; this.applyBots() } }
  // ── v32 인연 ──
  /** 머리 위 정형 말 보내기(다음 소식에 실림) */
  say(i: number) { this.sayToSend = i; void this.tick() }
  /** 한 사람 */
  who(id: string) { const w = this.walkers.get(id); return w ? { id: w.id, name: w.name, char: w.char, d: w.d, bond: w.bond, clip: w.p.clip, coop: w.coop } : null }
  /** 미리보기 길벗의 말·인연·공동 지혜의 문 상태 */
  botSay(id: string, i: number) { const b = this.bots.find(x => x.id === id); if (b) { b.say = i; b.sayAt = Date.now(); this.applyBots() } }
  botCoop(id: string, v: string | null) { const b = this.bots.find(x => x.id === id); if (b) { b.coop = v; this.applyBots() } }
  setDemoBond(id: string, on: boolean) { if (on) this.demoBonds.add(id); else this.demoBonds.delete(id); if (this.bots.length) this.applyBots() }
  /** 미리보기 길벗을 내 곁으로(공동 지혜의 문) */
  botsNear(d: number) { this.bots.filter(b => !b.crowd).forEach((b, i) => { b.d = d + (i ? -1.2 : 1.6); b.sit = 0 }); if (this.bots.length) this.applyBots() }
  // ── v35 가까이 대화 ──
  /** 이름표·말풍선을 길게 눌렀을 때(신고·차단) */
  onLongPress?: (id: string) => void
  private pressFired = false
  /** 화면의 (x, y) 를 누르면 그 자리에 선 수행자(여럿이면 가까운 사람) */
  hit(x: number, y: number) {
    const m = this.me(); let best: Walker | null = null, bd = 1e9
    for (const w of this.walkers.values()) {
      const r = w.rect; if (!r || x < r.x0 - 10 || x > r.x1 + 10 || y < r.y0 - 10 || y > r.y1 + 10) continue
      const dd = this.far(w.d, w.x, m.d, m.x); if (dd < bd) { bd = dd; best = w }
    }
    return best?.id ?? null
  }
  /** 머리 위 말풍선(정형 말 또는 직접 쓴 말) */
  private sayOn(w: Walker, text: string, ms = 4500) {
    w.sayEl.textContent = text; w.sayEl.classList.toggle('txt', text.length > 12)
    w.sayEl.style.animationDuration = `${ms}ms`
    w.sayEl.classList.remove('show'); void w.sayEl.offsetWidth; w.sayEl.classList.add('show')
  }
  showSay(id: string, text: string, ms = 4500) { const w = this.walkers.get(id); if (w) { w.sayAt = performance.now(); this.sayOn(w, text, ms) } }
  /** 지금 바로 소식을 주고받는다(대화 중에는 1초마다) */
  poke() { void this.tick() }
  /** 미리보기 길벗: 이야기하는 동안 내 곁에 머문다 */
  botStay(id: string, on: boolean) { const b = this.bots.find(x => x.id === id); if (b) { b.follow = on; b.wait = 0 } }
  /** 거리(m) — 나와 이 수행자 사이 */
  gap(id: string) { const w = this.walkers.get(id); if (!w) return null; const m = this.me(); return this.far(w.td, w.tx, m.d, m.x) }
  /** 이 수행자 그림의 3D 자리 */
  /** v47.19 (X,Z)에서 r m 안에 보이는 다른 수행자 자리 */
  around(X: number, Z: number, r = 7) { const o: { X: number; Z: number }[] = []; for (const w of this.walkers.values()) { const p = w.p.group.position; if (w.p.group.visible && Math.hypot(p.x - X, p.z - Z) < r) o.push({ X: p.x, Z: p.z }) } return o.slice(0, 8) }
  posOf(id: string) { return this.walkers.get(id)?.p.group.position ?? null }
  /** 화면 위 내 머리 자리(px) */
  headOf(pos: THREE.Vector3, h: number, w0: number, h0: number) {
    this.v.set(pos.x, pos.y + h + 0.25, pos.z).project(this.camera)
    return this.v.z < 1 ? { x: (this.v.x + 1) * 0.5 * w0, y: (1 - this.v.y) * 0.5 * h0 } : null
  }
  /** 시험용 */
  get count() { return this.walkers.size }
  names() { return [...this.walkers.values()].map(w => ({ name: w.name, d: w.d, x: w.x, clip: w.p.clip })) }
}
