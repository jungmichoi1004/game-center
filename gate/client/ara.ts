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
import bigStallMeta from './ara_bigstall.json'
import stoveMeta from './ara_stove.json'
import animalMeta from './ara_animals.json'
import lotusMeta from './ara_lotus.json'

type V2 = { X: number; Z: number }
interface Meta { cols: number; rows: number; cw: number; ch: number; h: number[] }
const SM = staffMeta as Meta, PM = propMeta as Meta, WM = walkMeta as Meta, TM = stallMeta as Meta, NM = animalMeta as Meta
export type AraFood = 'bun' | 'rice' | 'both'
const FOOD_NAME: Record<AraFood, string> = { bun: '찐빵', rice: '연잎밥', both: '찐빵과 연잎밥' }
export const ARA_CREDIT = 3

/** 사람 하나: 줄(row) · 키(m) · 다니는 자리 */
interface Staff {
  name: string; row: number; h: number; sp: THREE.Sprite; tex: THREE.Texture[]
  X: number; Z: number; to: V2 | null; wait: number; pose: number; job: (s: Staff) => void; flip: boolean
  bub: THREE.Sprite; bubUntil: number; bubText: string; speed: number
  /** v49.4 걷기: 앞·뒤·옆 그림(줄마다 4동작, 옆은 왼쪽을 본 그림 · 오른쪽은 뒤집은 그림) */
  walk: THREE.Texture[][] | null; walkR: THREE.Texture[] | null; dir: number; dist: number; v: number; best: number; stuck: number; bestTo?: V2 | null; run?: boolean; carry?: number; hold?: THREE.Sprite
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
  /** v49.5 마당 동물(닭·오리·진돗개·염소): 줄 = 종류, 칸 = 걷기1·걷기2·쉬는 몸짓·정면 */
  private animals: { kind: number; sp: THREE.Sprite; tex: THREE.Texture[]; texR: THREE.Texture[]; X: number; Z: number; to: V2 | null; wait: number; idle: number; flip: boolean; dist: number; speed: number; stride: number; h: number; dir: number }[] = []
  private puffs: { sp: THREE.Sprite; t: number; big: boolean }[] = []
  private column: THREE.Sprite
  private food: THREE.Sprite | null = null
  private foodUntil = 0
  private steamAt: V2
  private stoves: V2[] = []
  private cam: V2 | null = null
  private flames: { sp: THREE.Sprite; glow: THREE.Sprite; at: V2; ph: number }[] = []
  private flameTex: THREE.Texture[] = []
  private st: Record<string, V2> = {}
  private tables: V2[] = []
  private order: { food: AraFood; t0: number; step: number } | null = null
  private asked = -99
  private lastNear = false
  private time = 0
  private bubTex = new Map<string, THREE.Texture>()
  private ready = false
  private propsTex: THREE.Texture | null = null
  private pondTex: THREE.Texture | null = null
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
      counter: P(11.5, 10), front: P(0.4, 4.4), steam: P(-11.3, 10), steamFront: P(-11.3, 8.4), door: P(0.6, 8.0), dough: P(6.2, 4.2),
      shout: P(1.6, 3.6), behind: P(9.8, 8.3), steamSide: P(-8.2, 8.4),
    }
    this.tables = [P(-8.5, -1.5), P(-3.6, -5.5), P(4.2, -4.8), P(9.2, -0.8), P(-11, -9), P(-5, -13), P(6.5, -12), P(12, -7)]
    this.steamAt = this.st.steam
    // v49.5 혜화 님 「진열대는 건물 옆으로 2단까지만 길게 · 아궁이 5개를 건물 옆에 모아 · 불꽃이 움직이게」
    this.stoves = [0, 1, 2, 3, 4].map(i => P(-8.2 - i * 1.55, 10 - Math.abs(i - 2) * 0.25))
    // 간판: 가게 앞벽 위쪽
    const shop = A.shop, sy = this.groundAt(shop.X, shop.Z)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.99), new THREE.MeshBasicMaterial({ map: smoothTex(signCanvas(A.name)), transparent: true }))
    const fx = -Math.sin(shop.rot), fz = Math.cos(shop.rot)
    // v49.2 혜화 님 「간판 글씨가 지붕에 잘려 보인다」: 처마 아래 앞벽(벽 높이 약 3.1m)에 붙인다
    sign.position.set(shop.X + fx * (shop.dp / 2 + 0.12), sy + 2.5, shop.Z + fz * (shop.dp / 2 + 0.12))
    sign.rotation.y = -shop.rot; sign.renderOrder = 5
    this.group.add(sign)
    // v49.6 혜화 님 「개점 중이니 가운데 문을 열어 안이 보이게」: 활짝 열린 문 + 불 켜진 부엌(ChatGPT 그림)을 앞벽 가운데에
    {
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.85 * 1004 / 762, 1.85), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.2 }))
      door.position.set(shop.X + fx * (shop.dp / 2 + 0.08), sy + 0.12 + 1.85 / 2, shop.Z + fz * (shop.dp / 2 + 0.08))
      door.rotation.y = -shop.rot; door.renderOrder = 4; door.visible = false; this.group.add(door)
      void load('ara_door.webp').then(im => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; const m = door.material as THREE.MeshBasicMaterial; m.map = t; m.needsUpdate = true; door.visible = true }).catch(() => {})
    }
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
    { const rx = -A.uz, rz = A.ux; for (const r of [-2.3, -0.8, 0.8, 2.3]) this.blocks.push({ X: this.st.counter.X + rx * r, Z: this.st.counter.Z + rz * r, r: 0.85 }) }
    for (const s of this.stoves) this.blocks.push({ ...s, r: 0.8 })
    void Promise.all([load('ara_staff.webp'), load('ara_props.webp').catch(() => null), load('ara_walk.webp').catch(() => null), load('ara_stall.webp').catch(() => null), load('ara_animals.webp').catch(() => null), load('ara_bigstall.webp').catch(() => null), load('ara_stove.webp').catch(() => null)]).then(([si, pi, wi, ti, ni, bi, vi]) => { this.build(si, pi, wi, ti); if (ni) this.buildAnimals(ni); this.buildYardKit(bi, vi, glow) })
    if (A.pond) void Promise.all([load('ara_lotus.webp'), load('water.webp')]).then(([li, wi]) => this.buildPond(A.pond!, li, wi)).catch(() => {})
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
      return { name, row, h, sp, tex, X: at.X, Z: at.Z, to: null, wait: 0, pose: 0, job, flip: false, bub, bubUntil: 0, bubText: '', speed, walk, walkR, dir: 0, dist: 0, v: 0, best: 1e9, stuck: 0 }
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

      const A = this.A, rx = -A.uz, rz = A.ux
      put(4, { X: A.X + rx * 13.5 + A.ux * 4, Z: A.Z + rz * 13.5 + A.uz * 4 })
      this.blocks.push({ X: A.X + rx * 13.5 + A.ux * 4, Z: A.Z + rz * 13.5 + A.uz * 4, r: 1.2 })
      this.plateTex = [cellTex(pt, PM, 5)]
      this.plateH = PM.h[5]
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
      // 긴 진열대 양끝 땅에 찐빵 소쿠리
      for (const r of [-3.4, 3.4]) { const X = c.X + rx * r - A.ux * 0.4, Z = c.Z + rz * r - A.uz * 0.4, b = spr(1, 0.7); b.position.set(X, this.groundAt(X, Z), Z) }
      const bmS = this.staff[0], dhS = this.staff[2]
      bmS.hold = spr(1, 0.5, 5); bmS.hold.center.set(0.5, 0.5); bmS.hold.visible = false
      dhS.hold = spr(2, 0.72, 5); dhS.hold.center.set(0.5, 0.5); dhS.hold.visible = false
      this.plateTex = [cellTex(tt, TM, 3)]; this.plateH = TM.h[3]; this.plateMeta = TM
    }
    this.ready = true
  }
  /** 건물 옆 긴 2단 진열대(약 5.8m × 1.7m) · 아궁이 5개(찜기 3단) · 일렁이는 불꽃 */
  private buildYardKit(bi: HTMLImageElement | null, vi: HTMLImageElement | null, glow: THREE.Texture) {
    const texOf = (im: HTMLImageElement) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t }
    if (bi) {
      const B = bigStallMeta as { w: number; h: number }, H = 1.7, c = this.st.counter
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texOf(bi), transparent: true, alphaTest: 0.12 }))
      sp.scale.set(H * B.w / B.h, H, 1); sp.center.set(0.5, 0.02); sp.renderOrder = 3
      sp.position.set(c.X, this.groundAt(c.X, c.Z), c.Z); this.group.add(sp)
    }
    if (vi) {
      const VM = stoveMeta as Meta, base = texOf(vi), H = 1.9, cellH = H / VM.h[0]
      this.flameTex = [1, 2, 3].map(k => cellTex(base, VM, k))
      for (const [i, at] of this.stoves.entries()) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cellTex(base, VM, 0), transparent: true, alphaTest: 0.12 }))
        sp.scale.set(cellH * VM.cw / VM.ch, cellH, 1); sp.center.set(0.5, 0.012); sp.renderOrder = 3
        sp.position.set(at.X, this.groundAt(at.X, at.Z), at.Z); this.group.add(sp)
        // 불꽃: 아궁이 입구(그림 기준 아래에서 약 17%, 가운데보다 조금 오른쪽)
        const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flameTex[i % 3], transparent: true, depthWrite: false, alphaTest: 0.05 }))
        fl.center.set(0.5, 0.0); fl.renderOrder = 4
        const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffa040, transparent: true, depthWrite: false, opacity: 0.6, blending: THREE.AdditiveBlending }))
        gl.renderOrder = 4; this.group.add(fl, gl)
        this.flames.push({ sp: fl, glow: gl, at, ph: i * 1.7 })
      }
    }
  }
  /** v50 혜화 님 「아라연잎찐빵 좌측에 연꽃이 피어 있는 연꽃 호수, 주변에 연꽃도 많이」 */
  private buildPond(pd: { X: number; Z: number; r: number }, li: HTMLImageElement, wi: HTMLImageElement) {
    const R = (() => { let a = (Math.round(pd.X * 7 + pd.Z * 13) >>> 0) || 1; return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296 } })()
    // 물 높이: 둘레 땅에서 가장 낮은 곳보다 조금 아래
    let rim = Infinity
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; rim = Math.min(rim, this.groundAt(pd.X + Math.cos(a) * (pd.r + 0.4), pd.Z + Math.sin(a) * (pd.r + 0.4))) }
    const wy = rim - 0.3
    const wt = new THREE.Texture(wi); wt.colorSpace = THREE.SRGBColorSpace; wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(pd.r / 1.6, pd.r / 1.6); wt.needsUpdate = true
    this.pondTex = wt
    // 물 가장자리는 땅에 스며들듯 흐리게(딱 잘린 테두리가 보이지 않게)
    const ac = document.createElement('canvas'); ac.width = ac.height = 128
    const ag = ac.getContext('2d')!, gr = ag.createRadialGradient(64, 64, 0, 64, 64, 64)
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.8, '#fff'); gr.addColorStop(0.93, '#777'); gr.addColorStop(1, '#000'); ag.fillStyle = gr; ag.fillRect(0, 0, 128, 128)
    const water = new THREE.Mesh(new THREE.CircleGeometry(pd.r + 1.2, 64), new THREE.MeshBasicMaterial({ map: wt, color: '#cfe6dc', transparent: true, opacity: 0.94, depthWrite: false, alphaMap: new THREE.CanvasTexture(ac) }))
    water.rotation.x = -Math.PI / 2; water.position.set(pd.X, wy, pd.Z); water.renderOrder = 2
    this.group.add(water)
    const LM = lotusMeta as Meta, base = new THREE.Texture(li); base.colorSpace = THREE.SRGBColorSpace; base.anisotropy = 4; base.needsUpdate = true
    const cells = [0, 1, 2, 3].map(k => cellTex(base, LM, k))
    // 물 위에 떠 있는 연잎 무리(바로 위에서 본 그림을 물 위에 눕힌다)
    const padMat = new THREE.MeshBasicMaterial({ map: cells[3], transparent: true, alphaTest: 0.2, depthWrite: false, side: THREE.DoubleSide })
    for (let i = 0; i < 16; i++) {
      const a = R() * Math.PI * 2, q = Math.sqrt(R()) * (pd.r - 1.6), sz = 1.8 + R() * 1.6
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), padMat)
      m.rotation.set(-Math.PI / 2, 0, R() * 6.28); m.position.set(pd.X + Math.cos(a) * q, wy + 0.02 + i * 0.002, pd.Z + Math.sin(a) * q); m.renderOrder = 3
      this.group.add(m)
    }
    // 물에서 솟은 연꽃·연잎 덤불: 가장자리에 빽빽이, 가운데에도 드문드문
    const put = (k: number, X: number, Z: number, H: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cells[k], transparent: true, alphaTest: 0.15 }))
      const cellH = H / LM.h[k]; sp.scale.set(cellH * LM.cw / LM.ch * (R() < 0.5 ? 1 : 1), cellH, 1); sp.center.set(0.5, 0.0); sp.renderOrder = 3
      sp.position.set(X, wy - 0.05, Z); this.group.add(sp)
    }
    const n = Math.round(pd.r * 4.2)
    for (let i = 0; i < n; i++) {
      const a = (i + R() * 0.6) / n * Math.PI * 2, q = pd.r - 0.9 - R() * 1.4
      const k = R() < 0.42 ? 1 : R() < 0.7 ? 0 : 2
      put(k, pd.X + Math.cos(a) * q, pd.Z + Math.sin(a) * q, k === 1 ? 1.6 + R() * 0.7 : 1.0 + R() * 0.5)
    }
    for (let i = 0; i < Math.round(pd.r * 1.3); i++) {
      const a = R() * Math.PI * 2, q = Math.sqrt(R()) * (pd.r - 3)
      const k = R() < 0.5 ? 0 : R() < 0.5 ? 1 : 2
      put(k, pd.X + Math.cos(a) * q, pd.Z + Math.sin(a) * q, k === 1 ? 1.5 + R() * 0.6 : 0.9 + R() * 0.5)
    }
  }
  private buildAnimals(ni: HTMLImageElement) {
    const nt = new THREE.Texture(ni); nt.colorSpace = THREE.SRGBColorSpace; nt.anisotropy = 2; nt.needsUpdate = true
    const A = this.A, rx = -A.uz, rz = A.ux
    // [종류, 키(m), 빠르기, 한 걸음, 마릿수]
    const kinds: [number, number, number, number, number][] = [[0, 0.5, 0.8, 0.14, 3], [1, 0.55, 0.6, 0.12, 2], [2, 0.72, 1.5, 0.3, 1], [3, 0.95, 0.7, 0.3, 2]]
    let n = 0
    for (const [kind, h, speed, stride, cnt] of kinds) for (let i = 0; i < cnt; i++, n++) {
      // 칸: 0·1 옆 걷기(왼쪽) · 2 쉬는 몸짓 · 3 정면 · 4·5 앞으로 걷기 · 6·7 뒤로 걷기
      const tex = [0, 1, 2, 3, 4, 5, 6, 7].map(c => cellTex(nt, NM, kind * 8 + c))
      const texR = [0, 1, 2].map(c => { const t = cellTex(nt, NM, kind * 8 + c); t.repeat.x *= -1; t.offset.x += 1 / NM.cols; return t })
      const cellH = h / Math.max(0.3, NM.h[kind * 8 + 3])
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[3], transparent: true, alphaTest: 0.15 }))
      sp.scale.set(cellH * NM.cw / NM.ch, cellH, 1); sp.center.set(0.5, 0.03); sp.renderOrder = 3; this.group.add(sp)
      const a = n * 2.39 + 0.5, r = 5 + (n * 3.7) % 11
      const X = A.X + Math.cos(a) * r, Z = A.Z + Math.sin(a) * r
      this.animals.push({ kind, sp, tex, texR, X, Z, to: null, wait: Math.random() * 3, idle: 3, flip: false, dist: 0, speed, stride, h, dir: 2 })
    }
    void rx; void rz
  }
  /** 동물 그림 바꾸기: 앞뒤 걷기 그림(두 번째 시트)은 그림 크기 기준이 달라 키를 다시 맞춘다 */
  private animalTex(c: { sp: THREE.Sprite; h: number; kind: number }, t: THREE.Texture, fb: boolean) {
    const m = c.sp.material as THREE.SpriteMaterial
    if (m.map !== t) { m.map = t; m.needsUpdate = true }
    const cellH = c.h / Math.max(0.3, NM.h[c.kind * 8 + (fb ? 4 : 3)]); c.sp.scale.set(cellH * NM.cw / NM.ch, cellH, 1)
  }
  /** 마당 안, 막힘 밖의 아무 곳 */
  private yardSpot(near: V2, far: number): V2 {
    const A = this.A
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * 6.283, r = 1.5 + Math.random() * far
      const X = near.X + Math.cos(a) * r, Z = near.Z + Math.sin(a) * r
      if (Math.hypot(X - A.X, Z - A.Z) > A.r - 2) continue
      if (this.blocks.some(b => Math.hypot(X - b.X, Z - b.Z) < b.r + 0.5)) continue
      return { X, Z }
    }
    return { X: A.X + (Math.random() - 0.5) * 8, Z: A.Z + (Math.random() - 0.5) * 8 }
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
  update(dt: number, _t: number, P: THREE.Vector3, inRoom: boolean, camRight: V2, cam?: V2) {
    this.cam = cam ?? null
    // 세계 시각(world.time)은 음수에서 시작할 수 있어 따로 센다
    const time = this.time += Math.max(0, Math.min(0.1, dt))
    if (this.pondTex) { this.pondTex.offset.x = (this.pondTex.offset.x + dt * 0.012) % 1; this.pondTex.offset.y = Math.sin(time * 0.25) * 0.04 }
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
      if (L > 2.2) { sh.to = { X: P.x + dx / L * 1.6, Z: P.z + dz / L * 1.6 }; sh.wait = 0.2; sh.run = true }
      else { sh.run = false; this.say(sh, '찐빵 드릴까요? 연잎밥 드릴까요?', 6); this.onAsk?.(true); this.asked = time + 1e6 }
    } else if (!inYard && this.asked > time) { this.asked = time; this.onAsk?.(false) }
    // 사람 움직임 — v49.4 혜화 님 「옆으로·뒤로 걸어 다닌다, 진짜 아바타처럼 걸어야」:
    //   가는 방향(화면 기준)에 맞춰 앞·뒤·옆 걷기 그림, 걸음 수는 실제 걸은 거리로, 천천히 출발·멈춤, 탁자·계산대는 돌아서 간다
    const fwX = camRight.Z, fwZ = -camRight.X
    for (const s of this.staff) {
      if (s.to) {
        const dx = s.to.X - s.X, dz = s.to.Z - s.Z, L = Math.hypot(dx, dz)
        if (L > 0.1) {
          const vmax = s.speed * rush * (o && o.step === 3 && s === bm ? 1.35 : 1) * (s.run ? 1.8 : 1)   // 손님에게는 뛰어나온다
          s.v = Math.min(vmax, s.v + dt * 2.4, L * 1.8 + 0.35)
          let ux = dx / L, uz = dz / L
          for (const b of this.blocks) {
            if (Math.hypot(s.to.X - b.X, s.to.Z - b.Z) < b.r + 1.7 || L < 1.6) continue
            const ox = s.X - b.X, oz = s.Z - b.Z, dd = Math.hypot(ox, oz) || 1, rr = b.r + 0.45
            if (dd > rr + 1.2 || ox * ux + oz * uz > 0) continue
            // 옆으로 비켜 돌아간다(가는 길 쪽 바깥으로)
            const side = (ox * uz - oz * ux) >= 0 ? 1 : -1, w = Math.min(1.5, (rr + 1.2 - dd) / 1.2 * 1.6)
            const px = uz * side, pz = -ux * side
            ux += px * w + ox / dd * w * 0.5; uz += pz * w + oz / dd * w * 0.5
          }
          const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n
          const step = Math.min(L, s.v * dt); s.X += ux * step; s.Z += uz * step; s.dist += step
          // v49.5 혜화 님 「걷다가 앞뒤로 못 움직이는 버그」: 가까워지지 않으면(막힘·맴돌기) 2.5초 뒤 그 자리에서 멈추고 다음 일로
          if (s.bestTo !== s.to) { s.bestTo = s.to; s.best = 1e9; s.stuck = 0 }
          if (L < s.best - 0.05) { s.best = L; s.stuck = 0 } else if ((s.stuck += dt) > 2.5) { s.to = null; s.v = 0; s.stuck = 0; s.best = 1e9 }
          this.face(s, ...this.view(s.X, s.Z, ux, uz, camRight))
          this.walkFrame(s)
        } else { s.to = null; s.v = 0 }
        if (!s.to) { s.best = 1e9; s.run = false }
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
    // 불꽃: 세 장을 엇갈려 바꾸고 크기·밝기가 일렁인다. 아궁이 입구 바로 앞(카메라 쪽)에 둔다
    const camF = { X: -camRight.Z, Z: camRight.X }
    for (const f of this.flames) {
      const y0 = this.groundAt(f.at.X, f.at.Z), k = Math.floor(time * 9 + f.ph * 3) % 3, m = f.sp.material as THREE.SpriteMaterial
      if (m.map !== this.flameTex[k]) { m.map = this.flameTex[k]; m.needsUpdate = true }
      const fl = 1 + Math.sin(time * 13 + f.ph) * 0.08 + Math.sin(time * 7.3 + f.ph * 2) * 0.06
      const ox = camRight.X * 0.06 + camF.X * 0.3, oz = camRight.Z * 0.06 + camF.Z * 0.3
      f.sp.scale.set(0.5 * (2 - fl), 0.5 * fl, 1); f.sp.position.set(f.at.X + ox, y0 + 0.08, f.at.Z + oz)
      f.glow.position.set(f.at.X + ox * 1.1, y0 + 0.32, f.at.Z + oz * 1.1); f.glow.scale.setScalar(1.0 + (fl - 1) * 3)
      ;(f.glow.material as THREE.SpriteMaterial).opacity = 0.45 + (fl - 1) * 2
    }
    const sy = this.groundAt(this.steamAt.X, this.steamAt.Z) + 1.95
    for (const [pi, p] of this.puffs.entries()) {
      const at = this.stoves.length ? this.stoves[pi % this.stoves.length] : this.steamAt
      p.t += dt * (p.big ? 0.9 : 0.45); if (p.t > 1) { p.t -= 1; p.big = false }
      const m = p.sp.material as THREE.SpriteMaterial, k = p.big ? 1.8 : 1
      m.opacity = Math.sin(p.t * Math.PI) * (p.big ? 0.85 : 0.5)
      p.sp.scale.setScalar((0.4 + p.t * 1.2) * k)
      p.sp.position.set(at.X + Math.sin(p.t * 5 + p.sp.id) * 0.3, sy + p.t * (p.big ? 3.4 : 2.2), at.Z + Math.cos(p.t * 4 + p.sp.id) * 0.3)
    }
    // 동물: 걷다가(옆모습 두 동작, 가는 쪽을 봄) 멈추면 쪼기·퍼덕·앉기·풀 뜯기 또는 정면 보기. 진돗개는 손님이 오면 따라다닌다
    for (const c of this.animals) {
      if (c.to) {
        const dx = c.to.X - c.X, dz = c.to.Z - c.Z, L = Math.hypot(dx, dz)
        if (L < 0.08) { c.to = null; c.wait = 1.5 + Math.random() * 4; c.idle = Math.random() < 0.6 ? 2 : 3 }
        else {
          const st = Math.min(L, c.speed * dt); c.X += dx / L * st; c.Z += dz / L * st; c.dist += st
          // v49.6 혜화 님 「동물이 앞뒤옆으로 움직이지 않고 이상하게」: 다가오면 앞모습, 멀어지면 뒷모습, 옆으로 가면 옆모습
          const [sr, sf] = this.view(c.X, c.Z, dx / L, dz / L, camRight), ar = Math.abs(sr), af = Math.abs(sf)
          if (af > ar * (c.dir === 2 ? 1.15 : 0.87)) c.dir = sf > 0 ? 1 : 0
          else if (ar > af) { c.dir = 2; c.flip = sr > 0 }
          const k = Math.floor(c.dist / c.stride) % 2
          this.animalTex(c, c.dir === 2 ? (c.flip ? c.texR[k] : c.tex[k]) : c.tex[(c.dir === 0 ? 4 : 6) + k], c.dir !== 2)
        }
      } else {
        this.animalTex(c, c.idle === 2 ? (c.flip ? c.texR[2] : c.tex[2]) : c.tex[3], false)
        if ((c.wait -= dt) <= 0) {
          const dog = c.kind === 2 && inYard
          c.to = dog ? this.yardSpot({ X: P.x, Z: P.z }, 1.5) : this.yardSpot({ X: c.X, Z: c.Z }, c.kind === 2 ? 9 : 4)
          if (dog) c.speed = 1.9; else if (c.kind === 2) c.speed = 1.5
        }
      }
      const y = this.groundAt(c.X, c.Z), hop = c.to ? Math.abs(Math.sin(c.dist / c.stride * Math.PI)) * c.h * 0.05 : 0
      c.sp.position.set(c.X, y + hop, c.Z)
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
  /** v49.6 혜화 님 「아바타가 옆으로 움직인다」: 앞·뒤·옆은 '그 사람에게서 카메라 쪽' 기준으로 잰다
   *  (화면 가장자리의 사람은 카메라 정면 방향과 실제로 보이는 방향이 달라 옆모습으로 비스듬히 다가오는 것처럼 보였다) */
  private view(X: number, Z: number, ux: number, uz: number, camRight: V2): [number, number] {
    let tx = -camRight.Z, tz = camRight.X   // 카메라 쪽(뒤)
    if (this.cam) { const dx = this.cam.X - X, dz = this.cam.Z - Z, L = Math.hypot(dx, dz); if (L > 0.5) { tx = dx / L; tz = dz / L } }
    // 오른쪽 = 카메라 쪽을 보는 사람이 볼 때 화면 오른쪽
    const rx = tz, rz = -tx
    return [ux * rx + uz * rz, -(ux * tx + uz * tz)]
  }
  private face(s: Staff, sr: number, sf: number) {
    const ar = Math.abs(sr), af = Math.abs(sf)
    const keep = s.dir === 2 ? 1.15 : 0.87
    if (af > ar * keep) s.dir = sf > 0 ? 1 : 0
    else if (ar > af * 1.0) { s.dir = 2; s.flip = sr > 0 }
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
