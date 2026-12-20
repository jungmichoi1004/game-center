// v38 길 나누기 · 많이 보이게, 그래도 가볍게
//  · 가까운 몇 명은 지금처럼 또렷하게(Player: 걷기·합장·앉기 그림, 이름표, 그림자)
//  · 그보다 먼 사람은 「작고 단순하게」: 아이마다 걷기 그림 두 장(발 디딤 두 컷)만 잘라 함께 쓰고, 판 하나(Sprite)로 그린다
//    → 사람마다 큰 그림을 새로 올리지 않아서 40명이 걸어도 휴대폰이 느려지지 않는다
//  · 인연인 사람 머리 위에는 작은 등불(인연의 등불)
import * as THREE from 'three'
import sprites from './sprites.json'
import { CHARS, charCfg, loadChar } from './chars'
import { CHAR_HEIGHT } from './player'
import { toWorld, walkY } from './track'
import { WALK_SPEED } from './world'

interface Look { a: THREE.Texture; b: THREE.Texture; w: number; h: number; cx: number; cy: number }
interface Far { id: string; char: string; s: THREE.Sprite; lamp: THREE.Sprite | null; d: number; x: number; td: number; tx: number; v: number; seen: number; t: number; moving: boolean; sit: boolean; bond: boolean }
type Cfg = { fw: number; fh: number; cols: number; rows: number; anchorX: number; feetY: number; charH: number; steps?: number[] }

const looks = new Map<string, Look | Promise<Look | null>>()
/** 걷기 그림(아틀라스)에서 한 컷을 작은 캔버스로 잘라 낸다(세로 96px — 멀리 있는 사람은 그 정도로 충분) */
function cut(img: HTMLImageElement, cfg: Cfg, i: number) {
  const H = 96, W = Math.round(H * cfg.fw / cfg.fh)
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const col = i % cfg.cols, row = Math.floor(i / cfg.cols)
  cv.getContext('2d')!.drawImage(img, col * cfg.fw, row * cfg.fh, cfg.fw, cfg.fh, 0, 0, W, H)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true
  return t
}
function makeLook(img: HTMLImageElement, cfg: Cfg, h0: number): Look {
  const st = cfg.steps ?? [0, 4]
  const h = h0 / cfg.charH, w = h * cfg.fw / cfg.fh
  return { a: cut(img, cfg, st[0]), b: cut(img, cfg, st[1] ?? 4), w, h, cx: cfg.anchorX, cy: cfg.feetY }
}
let lampTex: THREE.Texture | null = null
function lamp() {
  if (lampTex) return lampTex
  const cv = document.createElement('canvas'); cv.width = cv.height = 64
  const g = cv.getContext('2d')!, gr = g.createRadialGradient(32, 32, 2, 32, 32, 30)
  gr.addColorStop(0, 'rgba(255,248,220,1)'); gr.addColorStop(0.35, 'rgba(255,190,90,.85)'); gr.addColorStop(1, 'rgba(255,150,40,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  lampTex = new THREE.CanvasTexture(cv); lampTex.colorSpace = THREE.SRGBColorSpace
  return lampTex
}

const SHOW_M = 80          // 이보다 멀면 안 그림(안개 속으로 사라짐)

export class Crowd {
  /** v41 큰길 밖·건물 안 높이 */
  yAt: ((d: number, x: number) => number) | null = null
  readonly group = new THREE.Group()
  private far = new Map<string, Far>()
  constructor(scene: THREE.Scene, private monkWalk: HTMLImageElement, public max = 36) { scene.add(this.group) }

  private look(char: string): Look | null {
    const v = looks.get(char)
    if (v && !(v instanceof Promise)) return v
    if (!v) {
      const h = CHARS.find(c => c.id === char)?.h ?? CHAR_HEIGHT
      if (char === 'monk') { const l = makeLook(this.monkWalk, sprites.walk as Cfg, h); looks.set(char, l); return l }
      const cfg = (charCfg(char) as unknown as Record<string, Cfg> | undefined)?.walk
      const p = loadChar(char)
      if (!p || !cfg) return null
      const pr = p.then(c => { const l = makeLook(c.walk, cfg, h); looks.set(char, l); return l }).catch(() => { looks.delete(char); return null })
      looks.set(char, pr)
    }
    return null
  }

  /** 먼 사람 목록을 받는다(가까운 사람은 Together 가 또렷하게 그림) */
  set(list: { id: string; d: number; x: number; char: string; moving: boolean; clip: string; bond?: boolean }[]) {
    const t = performance.now(), keep = new Set<string>()
    for (const o of list.slice(0, this.max)) {
      keep.add(o.id)
      let f = this.far.get(o.id)
      if (!f) {
        const char = CHARS.some(c => c.id === o.char) ? o.char : 'monk'
        const mat = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.05, depthWrite: false })
        const s = new THREE.Sprite(mat); s.visible = false; s.renderOrder = 9
        this.group.add(s)
        f = { id: o.id, char, s, lamp: null, d: o.d, x: o.x, td: o.d, tx: o.x, v: 0, seen: t, t: Math.random() * 2, moving: o.moving, sit: false, bond: false }
        this.far.set(o.id, f)
      }
      const dv = (o.d - f.td) / Math.max(0.5, (t - f.seen) / 1000)
      f.v = o.moving ? Math.max(0, Math.min(WALK_SPEED * 3.4, dv > 0 ? dv : f.v)) : 0
      f.td = o.d; f.tx = o.x; f.seen = t; f.moving = o.moving; f.sit = o.clip === 'sit'
      if (!!o.bond !== f.bond) {
        f.bond = !!o.bond
        if (f.bond && !f.lamp) { f.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: lamp(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); f.lamp.scale.set(0.55, 0.55, 1); this.group.add(f.lamp) }
        if (f.lamp) f.lamp.visible = f.bond
      }
    }
    for (const id of [...this.far.keys()]) if (!keep.has(id)) this.drop(id)
  }
  private drop(id: string) {
    const f = this.far.get(id); if (!f) return
    this.group.remove(f.s); (f.s.material as THREE.SpriteMaterial).dispose()
    if (f.lamp) { this.group.remove(f.lamp); (f.lamp.material as THREE.SpriteMaterial).dispose() }
    this.far.delete(id)
  }
  clear() { for (const id of [...this.far.keys()]) this.drop(id) }
  get count() { return this.far.size }
  /** 그려지고 있는 먼 사람 수(시험용) */
  get shown() { let n = 0; for (const f of this.far.values()) if (f.s.visible) n++; return n }

  update(dt: number, myD: number) {
    for (const f of this.far.values()) {
      const L = this.look(f.char)
      if (!L) { f.s.visible = false; if (f.lamp) f.lamp.visible = false; continue }
      f.td += f.v * dt
      f.d += (f.td - f.d) * Math.min(1, dt * 2)
      f.x += (f.tx - f.x) * Math.min(1, dt * 2)
      const dist = Math.abs(f.d - myD)
      const o = 1 - Math.max(0, Math.min(1, (dist - (SHOW_M - 15)) / 15))
      const mat = f.s.material as THREE.SpriteMaterial
      f.s.visible = o > 0.02
      if (!f.s.visible) { if (f.lamp) f.lamp.visible = false; continue }
      // 걷는 사람은 발 디딤 두 컷을 번갈아(한 걸음 0.37초) + 살짝 위아래
      if (f.moving) f.t += dt * Math.max(0.6, f.v / WALK_SPEED)
      const step = f.moving ? Math.floor(f.t / 0.37) % 2 : 0
      const map = step ? L.b : L.a
      if (mat.map !== map) { mat.map = map; mat.needsUpdate = true }
      mat.opacity = o
      const sh = f.sit ? 0.7 : 1
      f.s.scale.set(L.w, L.h * sh, 1); f.s.center.set(L.cx, L.cy)
      const p = toWorld(f.d, f.x), y = (this.yAt ? this.yAt(f.d, f.x) : walkY(f.d)) + (f.moving ? Math.abs(Math.sin(f.t * Math.PI / 0.37)) * 0.03 : 0)
      f.s.position.set(p.X, y, p.Z)
      if (f.lamp) { f.lamp.visible = f.bond; f.lamp.position.set(p.X, y + (CHARS.find(c => c.id === f.char)?.h ?? CHAR_HEIGHT) * sh + 0.35, p.Z); (f.lamp.material as THREE.SpriteMaterial).opacity = o }
    }
  }
}
