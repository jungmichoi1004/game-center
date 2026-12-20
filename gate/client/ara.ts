// v49 아라연잎찐빵 함안본점(혜화 님 「10개 세계에 메인길에서 멀리 떨어진 곳 · 힘들게 찾아가 보니 넓은 공간에
//   바쁘게 움직이는 3명의 아바타 · 동적인 요소 · 테이블과 넓은 마당」, 「법모니·소향, 옆에는 항상 덕현 · 찐빵을 드릴까요? 연잎밥을 드릴까요?」).
// 세계마다 큰길에서 가장 먼 깊은 곳(land.ts placeAra)에 한 곳. 이정표·지도에 없고, 멀리서 보이는 하얀 김 기둥이 첫 힌트다.
// 세 사람은 쉬지 않고 찜기·계산대·탁자·부엌 문 사이를 엇갈려 다니고, 손님이 오면 소향이 뛰어나와 묻는다.
// 그림: ChatGPT 시트 ara_staff.webp(4x3: 줄마다 걷기1·걷기2·나르기·인사 — 법모니 · 소향 · 덕현),
//       ara_props.webp(4x2: 탁자 · 평상 · 찜기 탑 · 계산대 · 그네 · 찐빵 접시 · 닭 · 진돗개)
import * as THREE from 'three'
import type { Land, Ara } from './land'
import { assetUrl } from './assets'
import staffMeta from './ara_staff.json'
import propMeta from './ara_props.json'
import walkMeta from './ara_walk.json'
import stallMeta from './ara_stall.json'

type V2 = { X: number; Z: number }
interface Meta { cols: number; rows: number; cw: number; ch: number; h: number[] }
const SM = staffMeta as Meta, PM = propMeta as Meta, WM = walkMeta as Meta, TM = stallMeta as Meta
export type AraFood = 'bun' | 'rice' | 'both'
const FOOD_NAME: Record<AraFood, string> = { bun: '찐빵', rice: '연잎밥', both: '찐빵과 연잎밥' }
export const ARA_CREDIT = 3

/** 사람 하나: 줄(row) · 키(m) · 다니는 자리 */
interface Staff {
  name: string; row: number; h: number; sp: THREE.Sprite; tex: THREE.Texture[]
  X: number; Z: number; to: V2 | null; wait: number; pose: number; job: (s: Staff) => void; flip: boolean
  bub: THREE.Sprite; bubUntil: number; bubText: string; speed: number
  /** v49.4 걷기: 앞·뒤·옆 그림(줄마다 4동작, 옆은 왼쪽을 본 그림 · 오른쪽은 뒤집은 그림) */
  walk: THREE.Texture[][] | null; walkR: THREE.Texture[] | null; dir: number; dist: number; v: number; carry?: number; hold?: THREE.Sprite
}
interface Thing { sp: THREE.Sprite; X: number; Z: number; y: number; k: number }

function cellTex(base: THREE.Texture, m: Meta, k: number) {
  const t = base.clone(); t.needsUpdate = true
  t.repeat.set(1 / m.cols, 1 / m.rows); t.offset.set((k % m.cols) / m.cols, 1 - (Math.floor(k / m.cols) + 1) / m.rows)
  return t
}
function load(file: string): Promise<HTMLImageElement> { const im = new Image(); im.decoding = 'async'; im.src = assetUrl(file); return im.decode().then(() => im) }
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
/** 머리 위 말풍선(그림 한 장) */
function bubbleCanvas(text: string) {
  const cv = document.createElement('canvas'), W = 640, H = 150; cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  g.font = '700 54px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'
  const tw = Math.min(W - 40, g.measureText(text).width + 56), x = (W - tw) / 2
  g.fillStyle = 'rgba(60,40,20,.25)'; roundRect(g, x + 3, 10, tw, 100, 34); g.fill()
  g.fillStyle = '#fffaf0'; roundRect(g, x, 4, tw, 100, 34); g.fill()
  g.beginPath(); g.moveTo(W / 2 - 16, 100); g.lineTo(W / 2 + 16, 100); g.lineTo(W / 2, 132); g.closePath(); g.fill()
  g.fillStyle = '#4a2a12'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, 56, W - 70)
  return cv
}
/** 가게 간판(나무 판에 금빛 글씨) */
function signCanvas(name: string) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 220
  const g = cv.getContext('2d')!
  const gr = g.createLinearGradient(0, 0, 0, 220); gr.addColorStop(0, '#7a4a2b'); gr.addColorStop(1, '#5a3219')
  g.fillStyle = '#3a2210'; roundRect(g, 0, 0, 1024, 220, 26); g.fill()
  g.fillStyle = gr; roundRect(g, 14, 14, 996, 192, 18); g.fill()
  g.strokeStyle = '#d6b066'; g.lineWidth = 6; roundRect(g, 30, 30, 964, 160, 12); g.stroke()
  // 연잎 무늬
  g.fillStyle = '#5e8c4a'; g.beginPath(); g.ellipse(105, 110, 52, 44, -0.3, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#e993ab'; g.beginPath(); g.ellipse(120, 92, 18, 26, 0.3, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#f7e2b0'; g.textAlign = 'center'; g.textBaseline = 'middle'
  const [a, ...rest] = name.split(' ')
  g.font = '700 96px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; g.fillText(a, 560, rest.length ? 92 : 110, 760)
  if (rest.length) { g.font = '700 46px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; g.fillText(rest.join(' '), 560, 164, 700) }
  return cv
}
const smoothTex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; return t }

export class AraShop {
  readonly A: Ara
  readonly key: string
  found: boolean
  staff: Staff[] = []
  /** 지나갈 수 없는 것(탁자·평상·계산대·찜기) */
  blocks: { X: number; Z: number; r: number }[] = []
  onFound: (() => void) | null = null
  /** 고르기 단추를 보여 달라(true) · 거둬 달라(false) */
  onAsk: ((on: boolean) => void) | null = null
  onSay: ((text: string) => void) | null = null
  private group = new THREE.Group()
  private things: Thing[] = []
  private critters: (Thing & { home: V2; to: V2; wait: number; flip: boolean; tex: THREE.Texture })[] = []
  private puffs: { sp: THREE.Sprite; t: number; big: boolean }[] = []
  private column: THREE.Sprite
  private food: THREE.Sprite | null = null
  private foodUntil = 0
  private steamAt: V2
  private st: Record<string, V2> = {}
  private tables: V2[] = []
  private order: { food: AraFood; t0: number; step: number } | null = null
  private asked = -99
  private lastNear = false
  private time = 0
  private bubTex = new Map<string, THREE.Texture>()
  private ready = false
  private propsTex: THREE.Texture | null = null
  private plateTex: THREE.Texture[] = []
  private plateH = 0.4
  private plateMeta: Meta = PM

  constructor(scene: THREE.Scene, land: Land, private groundAt: (X: number, Z: number) => number, glow: THREE.Texture) {
    const A = this.A = land.ara!
    this.key = `gow.ara.${land.n}`
    this.found = localStorage.getItem(this.key) === '1'
    scene.add(this.group)
    // 마당 좌표: (옆 r, 앞 f) — 앞(+)은 가게 쪽
    const rx = -A.uz, rz = A.ux
    const P = (r: number, f: number): V2 => ({ X: A.X + rx * r + A.ux * f, Z: A.Z + rz * r + A.uz * f })
    this.st = {
      counter: P(4.4, 6.0), front: P(0.4, 4.4), steam: P(-5.2, 7.2), steamFront: P(-5.2, 5.6), door: P(0.6, 8.0), dough: P(8.6, 4.2),
      shout: P(1.6, 3.6), behind: P(1.8, 4.6), steamSide: P(-3.6, 7.4),
    }
    this.tables = [P(-8.5, -1.5), P(-3.6, -5.5), P(4.2, -4.8), P(9.2, -0.8), P(-11, -9), P(-5, -13), P(6.5, -12), P(12, -7)]
    this.steamAt = this.st.steam
    // 간판: 가게 앞벽 위쪽
    const shop = A.shop, sy = this.groundAt(shop.X, shop.Z)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.99), new THREE.MeshBasicMaterial({ map: smoothTex(signCanvas(A.name)), transparent: true }))
    const fx = -Math.sin(shop.rot), fz = Math.cos(shop.rot)
    // v49.2 혜화 님 「간판 글씨가 지붕에 잘려 보인다」: 처마 아래 앞벽(벽 높이 약 3.1m)에 붙인다
    sign.position.set(shop.X + fx * (shop.dp / 2 + 0.12), sy + 2.5, shop.Z + fz * (shop.dp / 2 + 0.12))
    sign.rotation.y = -shop.rot; sign.renderOrder = 5
    this.group.add(sign)
    // 멀리서도 보이는 하얀 김 기둥(찾아오는 첫 힌트)
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256
    const g = cv.getContext('2d')!, gr = g.createLinearGradient(0, 256, 0, 0)
    gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(0.55, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.beginPath(); g.ellipse(32, 128, 30, 128, 0, 0, Math.PI * 2); g.fill()
    this.column = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoothTex(cv), transparent: true, depthWrite: false, fog: false, opacity: 0.55 }))
    this.column.center.set(0.5, 0); this.column.scale.set(5, 26, 1)
    this.column.position.set(this.steamAt.X, this.groundAt(this.steamAt.X, this.steamAt.Z) + 2, this.steamAt.Z); this.column.renderOrder = 8
    this.group.add(this.column)
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, opacity: 0 }))
      sp.renderOrder = 8; this.group.add(sp); this.puffs.push({ sp, t: i / 14 * 3, big: false })
    }
    // 막힘(그림이 늦게 와도 자리는 먼저)
    for (const t of this.tables) this.blocks.push({ ...t, r: 1.25 })
    // v49.4 혜화 님 「집 앞 찐빵 진열대가 작다 → 크게, 찐빵 많이」: 큰 진열대(약 5m)라 막힘도 셋으로
    { const rx = -A.uz, rz = A.ux; for (const r of [-2.5, -1.2, 0, 1.2, 2.5]) this.blocks.push({ X: this.st.counter.X + rx * r, Z: this.st.counter.Z + rz * r, r: 0.9 }) }
    this.blocks.push({ ...this.st.steam, r: 1.0 })
    void Promise.all([load('ara_staff.webp'), load('ara_props.webp').catch(() => null), load('ara_walk.webp').catch(() => null), load('ara_stall.webp').catch(() => null)]).then(([si, pi, wi, ti]) => this.build(si, pi, wi, ti))
  }

  private build(si: HTMLImageElement, pi: HTMLImageElement | null, wi: HTMLImageElement | null, ti: HTMLImageElement | null) {
    const base = new THREE.Texture(si); base.colorSpace = THREE.SRGBColorSpace; base.anisotropy = 2; base.needsUpdate = true
    const wbase = wi ? new THREE.Texture(wi) : null
    if (wbase) { wbase.colorSpace = THREE.SRGBColorSpace; wbase.anisotropy = 2; wbase.needsUpdate = true }
    const mk = (name: string, row: number, h: number, at: V2, speed: number, job: (s: Staff) => void): Staff => {
      const tex = [0, 1, 2, 3].map(c => cellTex(base, SM, row * 4 + c))
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[0], transparent: true, alphaTest: 0.12 }))
      const cellH = h / SM.h[row * 4]
      sp.scale.set(cellH * SM.cw / SM.ch, cellH, 1); sp.center.set(0.5, 0.01); sp.renderOrder = 4
      const bub = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0 }))
      bub.scale.set(2.9, 0.68, 1); bub.center.set(0.5, 0); bub.renderOrder = 9
      this.group.add(sp, bub)
      // 걷기 그림: 줄 = 사람×3 + (0 앞 · 1 뒤 · 2 옆-왼쪽)
      const walk = wbase ? [0, 1, 2].map(d => [0, 1, 2, 3].map(c => cellTex(wbase, WM, (row * 3 + d) * 4 + c))) : null
      const walkR = wbase ? [0, 1, 2, 3].map(c => { const t = cellTex(wbase, WM, (row * 3 + 2) * 4 + c); t.repeat.x *= -1; t.offset.x += 1 / WM.cols; return t }) : null
      return { name, row, h, sp, tex, X: at.X, Z: at.Z, to: null, wait: 0, pose: 0, job, flip: false, bub, bubUntil: 0, bubText: '', speed, walk, walkR, dir: 0, dist: 0, v: 0 }
    }
    const st = this.st, tables = this.tables
    let bi = 0, si2 = 0
    // 법모니: 찜기 → 계산대 → 탁자(쟁반) → 계산대 … (나르는 동안 쟁반)
    const bm = mk('법모니', 0, 1.58, st.behind, 1.45, s => {
      const seq: [V2, number, number, string?][] = [
        [st.steamFront, 2.2, 0, '뚜껑 열어요~!'], [st.behind, 1.8, 2, '따끈따끈 나왔어요!'], [this.beside(tables[bi % tables.length]), 2.4, 2, '맛있게 드세요~'], [st.front, 1.6, 3],
      ]
      const [to, wait, pose, say] = seq[s.pose % seq.length]
      s.to = to; s.wait = wait; s.pose++; if (s.pose % seq.length === 3) bi++
      ;s.carry = pose === 2 ? 2 : 0
      if (say) this.say(s, say, 2.2, 0.55)
      if (s.pose % seq.length === 1) this.burst()
    })
    // 소향: 손님 쪽 마중 · 주문 외치기 · 연잎 싸기(탁자) · 부엌
    const sh = mk('소향', 1, 1.6, st.shout, 1.6, s => {
      const seq: [V2, number, string?][] = [[st.shout, 2.6, '찐빵 드릴까요? 연잎밥 드릴까요?'], [this.beside(tables[(si2 * 2 + 1) % tables.length]), 2.2, '연잎밥 하나 더요~'], [st.front, 1.6], [st.door, 1.6, '찐빵 둘이요~!']]
      const [to, wait, say] = seq[s.pose % seq.length]
      s.to = to; s.wait = wait; s.pose++; if (s.pose % seq.length === 0) si2++
      if (say) this.say(s, say, 2.4, 0.5)
    })
    // 덕현: 부엌 문 → 찜기 탑(찜기 들고) → 반죽 상 → … 늘 두 사람 곁에
    const dh = mk('덕현', 2, 1.78, st.door, 1.3, s => {
      const seq: [V2, number, number, string?][] = [[st.door, 1.8, 0], [st.steamSide, 2.0, 2, '찜기 지나가요~!'], [st.dough, 3.2, 3, '반죽 치대요, 영차!'], [st.behind, 1.6, 0]]
      const [to, wait, pose, say] = seq[s.pose % seq.length]
      s.to = to; s.wait = wait; s.pose++
      ;s.carry = pose
      if (say) this.say(s, say, 2.2, 0.45)
    })
    this.staff = [bm, sh, dh]
    for (const s of this.staff) s.job(s)
    // 마당 소품
    if (pi) {
      const pt = new THREE.Texture(pi); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 2; pt.needsUpdate = true
      this.propsTex = pt
      const H = [1.35, 1.05, 2.6, 1.45, 2.9, 0.55, 0.5, 0.85]
      const put = (k: number, at: V2, flip = false) => {
        const t = cellTex(pt, PM, k); if (flip) { t.repeat.x *= -1; t.offset.x += 1 / PM.cols }
        const cellH = H[k] / Math.max(0.2, PM.h[k])
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, alphaTest: 0.12 }))
        sp.scale.set(cellH * PM.cw / PM.ch, cellH, 1); sp.center.set(0.5, 0.02); sp.renderOrder = 3
        const y = this.groundAt(at.X, at.Z); sp.position.set(at.X, y, at.Z); this.group.add(sp)
        const th = { sp, X: at.X, Z: at.Z, y, k }; this.things.push(th); return { th, t }
      }
      tables.forEach((t, i) => put(i % 3 === 2 ? 1 : 0, t, i % 2 === 1))
      if (!ti) put(3, st.counter)
      put(2, st.steam)
      const A = this.A, rx = -A.uz, rz = A.ux
      put(4, { X: A.X + rx * 13.5 + A.ux * 4, Z: A.Z + rz * 13.5 + A.uz * 4 })
      this.blocks.push({ X: A.X + rx * 13.5 + A.ux * 4, Z: A.Z + rz * 13.5 + A.uz * 4, r: 1.2 })
      this.plateTex = [cellTex(pt, PM, 5)]
      this.plateH = PM.h[5]
      // 닭 둘, 진돗개 하나: 마당을 돌아다닌다
      for (const [k, r, f] of [[6, -6, -3], [6, 6, -8], [7, -14, -14]] as [number, number, number][]) {
        const home = { X: A.X + rx * r + A.ux * f, Z: A.Z + rz * r + A.uz * f }
        const { th, t } = put(k, home)
        this.things.pop()
        this.critters.push({ ...th, home, to: home, wait: 0, flip: false, tex: t })
      }
    }
    // 큰 찐빵 진열대 · 나를 때 드는 것(법모니 찐빵 바구니, 덕현 찜기) · 건네는 찐빵 접시
    if (ti) {
      const tt = new THREE.Texture(ti); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 4; tt.needsUpdate = true
      const spr = (k: number, h: number, ro = 3) => {
        const cellH = h / Math.max(0.2, TM.h[k])
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cellTex(tt, TM, k), transparent: true, alphaTest: 0.12 }))
        sp.scale.set(cellH * TM.cw / TM.ch, cellH, 1); sp.center.set(0.5, 0.02); sp.renderOrder = ro; this.group.add(sp); return sp
      }
      const c = this.st.counter, A = this.A, rx = -A.uz, rz = A.ux
      const stall = spr(0, 3.0); stall.position.set(c.X, this.groundAt(c.X, c.Z), c.Z)
      // 진열대 양옆 땅에도 찐빵 소쿠리
      for (const r of [-2.5, 2.5]) { const X = c.X + rx * r - A.ux * 0.6, Z = c.Z + rz * r - A.uz * 0.6, b = spr(1, 0.75); b.position.set(X, this.groundAt(X, Z), Z) }
      const bmS = this.staff[0], dhS = this.staff[2]
      bmS.hold = spr(1, 0.5, 5); bmS.hold.center.set(0.5, 0.5); bmS.hold.visible = false
      dhS.hold = spr(2, 0.72, 5); dhS.hold.center.set(0.5, 0.5); dhS.hold.visible = false
      this.plateTex = [cellTex(tt, TM, 3)]; this.plateH = TM.h[3]; this.plateMeta = TM
    }
    this.ready = true
  }
  private say(s: Staff, text: string, sec: number, p = 1) {
    if (Math.random() > p) return
    let t = this.bubTex.get(text)
    if (!t) { t = smoothTex(bubbleCanvas(text)); this.bubTex.set(text, t) }
    const m = s.bub.material as THREE.SpriteMaterial; m.map = t; m.needsUpdate = true
    s.bubUntil = this.time + sec; s.bubText = text
  }
  /** 찜기 뚜껑을 열어 김이 확 */
  private burst() { for (const p of this.puffs.slice(0, 6)) { p.t = Math.random() * 0.3; p.big = true } }
  /** 플레이어가 고른 것 */
  choose(food: AraFood | null) {
    this.onAsk?.(false)
    const sh = this.staff[1]
    if (!food) { if (sh) this.say(sh, '네~ 천천히 둘러보세요!', 2.4); this.asked = this.time; return }
    this.order = { food, t0: this.time, step: 0 }
  }
  get busy() { return !!this.order }
  /** 매 장면: P = 내 자리, camRight = 화면 오른쪽 방향(x,z) */
  update(dt: number, _t: number, P: THREE.Vector3, inRoom: boolean, camRight: V2) {
    // 세계 시각(world.time)은 음수에서 시작할 수 있어 따로 센다
    const time = this.time += Math.max(0, Math.min(0.1, dt))
    const A = this.A, dMe = Math.hypot(P.x - A.X, P.z - A.Z)
    const near = !inRoom && dMe < 70
    this.group.visible = !inRoom && dMe < 255
    // 김 기둥은 멀리서만 또렷(가까이 오면 찜기 김으로 넘어간다)
    ;(this.column.material as THREE.SpriteMaterial).opacity = (0.35 + 0.2 * Math.sin(time * 0.7)) * Math.min(1, Math.max(0.15, (dMe - 15) / 40))
    this.column.scale.x = 5 + Math.sin(time * 0.9) * 0.6
    if (!near || !this.ready) { for (const s of this.staff) { s.sp.visible = false; s.bub.visible = false } this.lastNear = near; return }
    // 찾았다!
    const inYard = dMe < A.r + 1
    if (inYard && !this.found) {
      this.found = true; localStorage.setItem(this.key, '1')
      for (const s of this.staff) this.say(s, '찾아오셨네요!', 3)
      this.onFound?.()
    }
    const rush = this.order ? 1.45 : inYard ? 1.15 : 1
    // 주문 흐름: 소향이 외치고 → 덕현이 찜기 → 법모니가 뚜껑 열고 → 쟁반 들고 와서 건네기
    const [bm, sh, dh] = this.staff
    const o = this.order
    if (o) {
      const t = time - o.t0, me: V2 = { X: P.x, Z: P.z }
      const by = (s: Staff, d = 1.3): V2 => { const dx = s.X - me.X, dz = s.Z - me.Z, L = Math.hypot(dx, dz) || 1; return { X: me.X + dx / L * d, Z: me.Z + dz / L * d } }
      if (o.step === 0) { this.say(sh, o.food === 'rice' ? '연잎밥 하나요~!' : o.food === 'both' ? '찐빵·연잎밥 하나씩이요~!' : '찐빵 하나요~!', 2.6); sh.to = this.st.front; sh.wait = 2; dh.to = this.st.steamSide; dh.wait = 2.6; dh.carry = 2; this.say(dh, '찜기 번쩍! 영차~', 2.4); bm.to = this.st.steamFront; bm.wait = 2.2; o.step = 1 }
      else if (o.step === 1 && t > 2.6) { this.burst(); this.say(bm, '따끈따끈 나왔어요!', 2.4); o.step = 2 }
      else if (o.step === 2 && t > 4.0) { bm.carry = 2; bm.to = by(bm); bm.wait = 99; o.step = 3 }
      else if (o.step === 3 && (Math.hypot(bm.X - P.x, bm.Z - P.z) < 1.8 || t > 8)) {
        bm.carry = 3; this.say(bm, '맛있게 드세요!', 2.6)
        this.say(sh, '또 오세요~!', 2.6); this.say(dh, '하하, 많이 드세요!', 2.6)
        this.showFood(P, o.food)
        this.onSay?.(`${FOOD_NAME[o.food]} 한 입… 따끈하고 쫄깃해요! 냠냠`)
        o.step = 4; o.t0 = time
      } else if (o.step === 4 && t > 2.2) { this.order = null; this.asked = time; bm.wait = 0.6; for (const s of this.staff) s.pose = 0 }
    } else if (inYard && time - this.asked > 24 && dMe < A.r - 2) {
      // 소향이 뛰어나와 묻는다
      const dx = sh.X - P.x, dz = sh.Z - P.z, L = Math.hypot(dx, dz) || 1
      if (L > 2.2) { sh.to = { X: P.x + dx / L * 1.6, Z: P.z + dz / L * 1.6 }; sh.wait = 0.2 }
      else { this.say(sh, '찐빵 드릴까요? 연잎밥 드릴까요?', 6); this.onAsk?.(true); this.asked = time + 1e6 }
    } else if (!inYard && this.asked > time) { this.asked = time; this.onAsk?.(false) }
    // 사람 움직임 — v49.4 혜화 님 「옆으로·뒤로 걸어 다닌다, 진짜 아바타처럼 걸어야」:
    //   가는 방향(화면 기준)에 맞춰 앞·뒤·옆 걷기 그림, 걸음 수는 실제 걸은 거리로, 천천히 출발·멈춤, 탁자·계산대는 돌아서 간다
    const fwX = camRight.Z, fwZ = -camRight.X
    for (const s of this.staff) {
      if (s.to) {
        const dx = s.to.X - s.X, dz = s.to.Z - s.Z, L = Math.hypot(dx, dz)
        if (L > 0.1) {
          const vmax = s.speed * rush * (o && o.step === 3 && s === bm ? 1.35 : 1)
          s.v = Math.min(vmax, s.v + dt * 2.4, L * 1.8 + 0.35)
          let ux = dx / L, uz = dz / L
          for (const b of this.blocks) {
            if (Math.hypot(s.to.X - b.X, s.to.Z - b.Z) < b.r + 0.4) continue
            const ox = s.X - b.X, oz = s.Z - b.Z, dd = Math.hypot(ox, oz) || 1, rr = b.r + 0.45
            if (dd > rr + 1.2 || ox * ux + oz * uz > 0) continue
            // 옆으로 비켜 돌아간다(가는 길 쪽 바깥으로)
            const side = (ox * uz - oz * ux) >= 0 ? 1 : -1, w = Math.min(1.5, (rr + 1.2 - dd) / 1.2 * 1.6)
            const px = uz * side, pz = -ux * side
            ux += px * w + ox / dd * w * 0.5; uz += pz * w + oz / dd * w * 0.5
          }
          const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n
          const step = Math.min(L, s.v * dt); s.X += ux * step; s.Z += uz * step; s.dist += step
          this.face(s, ux * camRight.X + uz * camRight.Z, ux * fwX + uz * fwZ)
          this.walkFrame(s)
        } else { s.to = null; s.v = 0 }
      } else {
        // 서 있을 때: 나르는 중이면 드는 그림, 인사할 땐 인사, 아니면 가던 쪽을 보고 선 그림
        const speaking = s.bubUntil > time
        if (s.carry === 3) this.frame(s, 3)
        else if (s.carry === 2) this.frame(s, 2)
        else if (s.row === 1 && speaking && s.bubText.includes('?')) this.frame(s, 3)
        else this.standFrame(s)
        s.wait -= dt
        if (s.wait <= 0 && !(this.order && s.wait > 50)) s.job(s)
      }
      const y = this.groundAt(s.X, s.Z), moving = !!s.to
      s.sp.position.set(s.X, y + (moving ? Math.abs(Math.sin(s.dist / 0.36 * Math.PI)) * 0.035 : 0), s.Z); s.sp.visible = true
      if (s.hold) {
        const show = moving && s.carry === 2 && !!s.walk
        s.hold.visible = show
        if (show) {
          { const hx = s.dir === 1 ? fwX : s.dir === 0 ? -fwX : (s.flip ? camRight.X : -camRight.X), hz = s.dir === 1 ? fwZ : s.dir === 0 ? -fwZ : (s.flip ? camRight.Z : -camRight.Z); s.hold.position.set(s.X + hx * 0.34, y + s.h * 0.5, s.Z + hz * 0.34) }
        }
      }
      const bm2 = s.bub.material as THREE.SpriteMaterial, left = s.bubUntil - time
      bm2.opacity = left > 0 ? Math.min(1, left * 3) : 0
      s.bub.visible = left > 0 && dMe < 40
      s.bub.position.set(s.X, y + s.h + 0.35 + (s.carry === 2 && s.row === 2 ? 0.7 : 0), s.Z)
    }
    // 김(찜기 위로 피어오르는 덩어리)
    const sy = this.groundAt(this.steamAt.X, this.steamAt.Z) + 2.3
    for (const p of this.puffs) {
      p.t += dt * (p.big ? 0.9 : 0.45); if (p.t > 1) { p.t -= 1; p.big = false }
      const m = p.sp.material as THREE.SpriteMaterial, k = p.big ? 1.8 : 1
      m.opacity = Math.sin(p.t * Math.PI) * (p.big ? 0.85 : 0.5)
      p.sp.scale.setScalar((0.5 + p.t * 1.6) * k)
      p.sp.position.set(this.steamAt.X + Math.sin(p.t * 5 + p.sp.id) * 0.3, sy + p.t * (p.big ? 3.4 : 2.2), this.steamAt.Z + Math.cos(p.t * 4 + p.sp.id) * 0.3)
    }
    // 닭·개
    for (const c of this.critters) {
      if (c.wait > 0) c.wait -= dt
      else {
        const dx = c.to.X - c.X, dz = c.to.Z - c.Z, L = Math.hypot(dx, dz), sp = c.k === 7 ? 1.4 : 0.9
        if (L < 0.1) { c.wait = 1 + Math.random() * 3; const a = Math.random() * 6.3, r = 1 + Math.random() * 4; c.to = { X: c.home.X + Math.cos(a) * r, Z: c.home.Z + Math.sin(a) * r } }
        else {
          const k = Math.min(1, sp * dt / L); c.X += dx * k; c.Z += dz * k
          const sr = dx * camRight.X + dz * camRight.Z, f = sr > 0
          if (f !== c.flip && Math.abs(sr) > 0.02) { c.flip = f; c.tex.repeat.x *= -1; c.tex.offset.x += c.tex.repeat.x < 0 ? 1 / PM.cols : -1 / PM.cols }
        }
      }
      c.y = this.groundAt(c.X, c.Z)
      c.sp.position.set(c.X, c.y + (c.wait > 0 ? 0 : Math.abs(Math.sin(time * 12)) * 0.05), c.Z)
    }
    // 손에 받은 찐빵(머리 위에 잠깐)
    if (this.food) {
      const left = this.foodUntil - time
      this.food.visible = left > 0
      this.food.position.set(P.x, P.y + 1.55 + (2.6 - left) * 0.1, P.z)
      ;(this.food.material as THREE.SpriteMaterial).opacity = Math.min(1, left * 2)
    }
    this.lastNear = near
  }
  private showFood(P: THREE.Vector3, _f: AraFood) {
    if (!this.plateTex.length) return
    if (!this.food) {
      this.food = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.plateTex[0], transparent: true, depthWrite: false }))
      const M = this.plateMeta, cellH = 0.42 / Math.max(0.2, this.plateH); this.food.scale.set(cellH * M.cw / M.ch, cellH, 1); this.food.center.set(0.5, 0.1); this.food.renderOrder = 9
      this.group.add(this.food)
    }
    this.foodUntil = this.time + 2.6; this.food.position.set(P.x, P.y + 1.75, P.z)
  }
  /** 서서 하는 그림(드는 것·인사 — 앞을 본 그림) */
  private frame(s: Staff, k: number) {
    this.setTex(s, s.tex[k], SM, s.row * 4)
  }
  /** 가는 방향: sr = 화면 오른쪽 성분, sf = 화면 안쪽(멀어지는) 성분. 경계에서 그림이 떨리지 않게 여유를 둔다 */
  private face(s: Staff, sr: number, sf: number) {
    const ar = Math.abs(sr), af = Math.abs(sf)
    if (af > ar * 1.25) s.dir = sf > 0 ? 1 : 0
    else if (ar > af * 1.25) { s.dir = 2; s.flip = sr > 0 }
    else if (s.dir === 2) s.flip = sr > 0
  }
  private walkFrame(s: Staff) {
    if (!s.walk) { this.setTex(s, s.tex[Math.floor(s.dist / 0.4) % 2], SM, s.row * 4); return }
    const k = Math.floor(s.dist / 0.36) % 4
    this.setTex(s, s.dir === 2 && s.flip ? s.walkR![k] : s.walk[s.dir][k], WM, s.row * 12)
  }
  private standFrame(s: Staff) {
    if (!s.walk) { this.setTex(s, s.tex[0], SM, s.row * 4); return }
    // 멈추면 사람 쪽(앞)을 보고 선다 — 옆·뒤로 굳어 있지 않게
    this.setTex(s, s.walk[0][1], WM, s.row * 12)
  }
  private setTex(s: Staff, t: THREE.Texture, M: Meta, ref: number) {
    const m = s.sp.material as THREE.SpriteMaterial
    if (m.map !== t) { m.map = t; m.needsUpdate = true }
    const cellH = s.h / Math.max(0.3, M.h[ref]); s.sp.scale.set(cellH * M.cw / M.ch, cellH, 1)
  }
  /** 탁자 바로 옆(탁자 위가 아니라) */
  private beside(t: V2): V2 {
    const A = this.A, dx = A.X - t.X, dz = A.Z - t.Z, L = Math.hypot(dx, dz) || 1
    return { X: t.X + dx / L * 1.9, Z: t.Z + dz / L * 1.9 }
  }
  dispose() { this.group.removeFromParent() }
}
