// v45.7 교차로 이정표(혜화 님 「교차로마다 등산로 이정표처럼 크게 잘 보이게」).
//  · 그림: ChatGPT 로 그린 세계별 나무·돌 이정표 8가지(public/assets/signs.webp, 판 자리 client/signart.json)
//  · 자리: 오솔길 끝·길끼리 만나는 곳 가운데 세 갈래 이상 갈리는 곳(14m 안은 하나로)
//  · 글: 갈래마다 「가는 곳 · 거리」와 그 쪽을 가리키는 화살표. 화살표는 지금 내가 보는 쪽에 맞춰 돌아간다(앞 = 위)
//  · 그리기: 기둥은 묶음 한 번(Batch), 글은 가까운 이정표 4개만 캔버스로 덧그림
import * as THREE from 'three'
import { bldAt, inPond, landPathDist, type Land } from './land'
import { toWorld, groundAt, locate } from './track'
import { Batch, type BB } from './billboard'
import { assetUrl } from './assets'
import ART from './signart.json'

type P = { X: number; Z: number }
interface Line { pts: P[]; cum: number[]; a: string; b: string; road: boolean }
export interface Arm { name: string; m: number; dir: number }
export interface Sign { X: number; Z: number; jX: number; jZ: number; y: number; arms: Arm[]; cell: number; h: number; w: number }

// v46 혜화 님: 1세계 나무 기둥 이정표가 좋다 → 모든 세계 같은 모양(판 두 장, 판마다 한 곳)
const CELL_OF = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]   // 세계 → 그림 칸
const SIGN_H = 5.6

function mkLine(pts: P[], a: string, b: string, road = false): Line {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].X - pts[i - 1].X, pts[i].Z - pts[i - 1].Z))
  return { pts, cum, a, b, road }
}
function project(l: Line, p: P) {
  let best = { d: Infinity, s: 0 }
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1], b = l.pts[i], dx = b.X - a.X, dz = b.Z - a.Z, L2 = dx * dx + dz * dz || 1
    const t = Math.max(0, Math.min(1, ((p.X - a.X) * dx + (p.Z - a.Z) * dz) / L2))
    const d = Math.hypot(a.X + dx * t - p.X, a.Z + dz * t - p.Z)
    if (d < best.d) best = { d, s: l.cum[i - 1] + t * Math.sqrt(L2) }
  }
  return best
}
function at(l: Line, s: number): P {
  s = Math.max(0, Math.min(l.cum[l.cum.length - 1], s))
  for (let i = 1; i < l.pts.length; i++) if (l.cum[i] >= s) { const f = (s - l.cum[i - 1]) / ((l.cum[i] - l.cum[i - 1]) || 1); return { X: l.pts[i - 1].X + (l.pts[i].X - l.pts[i - 1].X) * f, Z: l.pts[i - 1].Z + (l.pts[i].Z - l.pts[i - 1].Z) * f } }
  return l.pts[l.pts.length - 1]
}
const head = (from: P, to: P) => Math.atan2(to.X - from.X, -(to.Z - from.Z))
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** 땅의 교차로를 찾아 이정표 자리와 갈래(가는 곳·거리·방향)를 만든다 */
export function findSigns(L: Land, roadD: [number, number]): Sign[] {
  const road: P[] = []; for (let d = roadD[0]; d <= roadD[1]; d += 2) road.push(toWorld(d, 0))
  const nameAt = (p: P) => {
    let best = '', bd = Infinity
    for (const q of L.pois) { const d = Math.hypot(q.X - p.X, q.Z - p.Z) - q.r; if (d < bd) { bd = d; best = q.name } }
    if (bd < 10) return best
    for (const b of L.blds) if (b.enter && b.name && Math.hypot(b.X - p.X, b.Z - p.Z) < Math.max(b.w, b.dp) / 2 + 8) return b.name
    return best
  }
  const lines: Line[] = [mkLine(road, '큰길 들머리', '큰 문', true)]
  for (const pa of L.paths) if (pa.pts.length > 1 && !pa.hidden) lines.push(mkLine(pa.pts, nameAt(pa.pts[0]), nameAt(pa.pts[pa.pts.length - 1])))
  // 갈림 후보: 오솔길 끝 + 길끼리 엇갈리는 곳
  const cand: P[] = []
  for (const l of lines) if (!l.road) cand.push(l.pts[0], l.pts[l.pts.length - 1])
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const A = lines[i].pts, B = lines[j].pts
    for (let a = 1; a < A.length; a++) for (let b = 1; b < B.length; b++) {
      const p = A[a - 1], r = { X: A[a].X - p.X, Z: A[a].Z - p.Z }, q = B[b - 1], s = { X: B[b].X - q.X, Z: B[b].Z - q.Z }
      const den = r.X * s.Z - r.Z * s.X; if (Math.abs(den) < 1e-6) continue
      const t = ((q.X - p.X) * s.Z - (q.Z - p.Z) * s.X) / den, u = ((q.X - p.X) * r.Z - (q.Z - p.Z) * r.X) / den
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) cand.push({ X: p.X + r.X * t, Z: p.Z + r.Z * t })
    }
  }
  // 한 길로 같이 가다 갈라지는 곳(나란히 붙어 가던 두 길이 3m 넘게 벌어지기 시작하는 곳)
  for (const A of lines) for (const B of lines) {
    if (A === B) continue
    const len = A.cum[A.cum.length - 1]
    let prev = Infinity
    for (let s0 = 0; s0 <= len; s0 += 2) {
      const p = at(A, s0), d = project(B, p).d
      if (prev <= 2.2 && d > 2.2) cand.push(at(A, Math.max(0, s0 - 2)))
      prev = d
    }
  }
  const armsAt = (c: P): Arm[] => {
    let arms: Arm[] = []
    for (const l of lines) {
      const pr = project(l, c); if (pr.d > 3.5) continue
      const len = l.cum[l.cum.length - 1], here = at(l, pr.s)
      if (pr.s > 6) arms.push({ name: l.a, m: pr.s, dir: head(here, at(l, pr.s - 6)) })
      if (len - pr.s > 6) arms.push({ name: l.b, m: len - pr.s, dir: head(here, at(l, pr.s + 6)) })
    }
    arms = arms.filter(a => a.m > 12).sort((a, b) => a.m - b.m)
    const out: Arm[] = []
    for (const a of arms) if (!out.some(o => o.name === a.name && (angDiff(o.dir, a.dir) < 0.5 || a.m - o.m > 150))) out.push(a)
    return out
  }
  const found: { p: P; arms: Arm[] }[] = []
  for (const c of cand) {
    const out = armsAt(c)
    // 갈래(서로 다른 쪽)가 셋 이상이면 갈림길
    const ways: number[] = []; for (const a of out) if (!ways.some(w => angDiff(w, a.dir) < 0.3)) ways.push(a.dir)
    if (out.length >= 3 && ways.length >= 2) found.push({ p: c, arms: out })
  }
  // 세울 자리(길을 막지 않게 갈래 사이 빈 쪽)를 먼저 찾고, 14m 안은 하나로(갈래가 많은 쪽)
  const spotOf = (k: { p: P; arms: Arm[] }): P | null => {
    const dirs = k.arms.map(a => a.dir).sort((a, b) => a - b)
    const gaps: { mid: number; w: number }[] = []
    for (let i = 0; i < dirs.length; i++) { const a = dirs[i], b = i + 1 < dirs.length ? dirs[i + 1] : dirs[0] + Math.PI * 2; gaps.push({ mid: (a + b) / 2, w: b - a }) }
    gaps.sort((a, b) => b.w - a.w)
    // v46.2 혜화 님 「표지판이 길 가운데 있다」 → 길 밖 길가(길 끝에서 0.9m 넘게)에만 세운다
    const offRoad = (q: P) => { if (landPathDist(q.X, q.Z) < 1.8) return false; const l = locate(q.X, q.Z); return !(l.d > roadD[0] - 6 && l.d < roadD[1] + 6 && Math.abs(l.x) < 4.4) }
    // 마당(절·장터·마을 바닥) 한가운데도 피한다(안 되면 그때만 마당 안 길가에)
    const yards = L.pois.filter(p => p.kind !== 'field' && p.kind !== 'grove' && p.kind !== 'pond').map(p => ({ X: p.X, Z: p.Z, r: p.kind === 'temple' ? p.r * 0.85 : p.kind === 'village' ? p.r * 0.45 : Math.min(7, p.r * 0.6) }))
    let strict = true
    const inYard = (q: P) => strict && yards.some(y => Math.hypot(q.X - y.X, q.Z - y.Z) < y.r + 0.5)
    // v47.5 건물 문 앞(문 너비 양옆 2.4m · 앞으로 7m)은 비운다: 이정표 기둥이 열린 문을 가리던 일
    const doorFront = (q: P) => L.blds.some(b => { if (!b.enter) return false; const dx = q.X - b.X, dz = q.Z - b.Z, c = Math.cos(-b.rot), sn = Math.sin(-b.rot), lx = dx * c - dz * sn, lz = dx * sn + dz * c; return Math.abs(lx) < 2.4 + Math.min(1.3, b.w * 0.1) && lz > b.dp / 2 - 0.5 && lz < b.dp / 2 + 7 })
    const ok = (q: P) => offRoad(q) && !inYard(q) && !doorFront(q) && !bldAt(q.X, q.Z, 0.6) && !inPond(q.X, q.Z) && Math.abs(q.X - (L.x0 + L.size / 2)) < L.size / 2 - 8 && Math.abs(q.Z - (L.z0 + L.size / 2)) < L.size / 2 - 8
    for (const st of [true, false]) {
      strict = st
      for (const off of [2.6, 3.4, 2.0, 4.4, 5.5, 7, 9, 11]) for (const g of gaps) for (const dm of [0, 0.35, -0.35, 0.7, -0.7]) {
        if (Math.abs(dm) > g.w / 2 - 0.15 && dm !== 0) continue
        if (strict && off > 7) continue   // 마당 밖은 가까울 때만(멀리 떨어진 표지판은 안 보인다)
        const h = g.mid + dm, q = { X: k.p.X + Math.sin(h) * off, Z: k.p.Z - Math.cos(h) * off }
        if (ok(q)) return q
      }
      for (const off of strict ? [3, 5] : [3, 5, 8, 12, 15]) for (let i = 0; i < 16; i++) { const h = i / 16 * Math.PI * 2, q = { X: k.p.X + Math.sin(h) * off, Z: k.p.Z - Math.cos(h) * off }; if (ok(q)) return q }
    }
    return null
  }
  found.sort((a, b) => b.arms.length - a.arms.length)
  const cell = CELL_OF[(L.n - 1) % 10] ?? 0
  const signs: Sign[] = []
  const placed: P[] = []
  for (const k of found) {
    if (placed.some(q => Math.hypot(q.X - k.p.X, q.Z - k.p.Z) < 14)) continue
    const spot = spotOf(k); if (!spot) continue
    placed.push(k.p)
    const arms = k.arms.slice(0, 6).map(a => ({ ...a, m: a.m + 2 }))
    signs.push({ X: spot.X, Z: spot.Z, jX: k.p.X, jZ: k.p.Z, y: groundAt(spot.X, spot.Z), arms, cell, h: SIGN_H, w: SIGN_H * ART.cw / ART.ch })
  }
  // 빠짐없이: 오솔길이 다른 길과 닿는 곳인데 아직 이정표가 없으면(갈래가 둘이어도) 세운다
  for (const l of lines) if (!l.road) for (const e of [l.pts[0], l.pts[l.pts.length - 1]]) {
    if (placed.some(q => Math.hypot(q.X - e.X, q.Z - e.Z) < 15)) continue
    const touches = lines.some(o => o !== l && project(o, e).d < 3.5); if (!touches) continue
    const arms = armsAt(e); if (arms.length < 2) continue
    const k = { p: e, arms }, spot = spotOf(k); if (!spot) continue
    placed.push(e)
    signs.push({ X: spot.X, Z: spot.Z, jX: e.X, jZ: e.Z, y: groundAt(spot.X, spot.Z), arms: arms.slice(0, 6).map(a => ({ ...a, m: a.m + 2 })), cell, h: SIGN_H, w: SIGN_H * ART.cw / ART.ch })
  }
  return signs
}

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
const ARROW_A = ARROWS.map((_, i) => i * Math.PI / 4)
/** 판에 적을 두 곳: 같은 곳은 가까운 한 번만, 바로 뒤(지나온 쪽)는 빼고, 앞쪽에 가까운 순 */
export function pickArms(s: Sign, H: number) {
  const best = new Map<string, Arm>()
  for (const a of s.arms) { const o = best.get(a.name); if (!o || a.m < o.m) best.set(a.name, a) }
  const all = [...best.values()].map(a => ({ a, r: Math.atan2(Math.sin(a.dir - H), Math.cos(a.dir - H)) }))
  let c = all.filter(q => Math.abs(q.r) < Math.PI * 0.78)
  if (c.length < 2) c = all
  if (!c.length) return []
  c.sort((x, y) => Math.abs(x.r) - Math.abs(y.r))
  // 두 번째는 첫째와 방향이 다른 곳을 고른다
  const out = c.slice(0, 1)
  const second = c.slice(1).find(q => Math.abs(Math.atan2(Math.sin(q.r - out[0].r), Math.cos(q.r - out[0].r))) > 0.5) ?? c[1]
  if (second) out.push(second)
  return out.map(q => ({ a: q.a, r: Math.round(q.r / (Math.PI / 4)) * (Math.PI / 4) }))
}

/** 이정표 그리기: 기둥(묶음) + 가까운 이정표 글(캔버스) */
export class Signs {
  readonly list: Sign[]
  private batch: Batch | null = null
  private pool: { mesh: THREE.Mesh; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string; idx: number }[] = []
  private t = 0
  constructor(private scene: THREE.Scene, land: Land, roadD: [number, number]) {
    this.list = findSigns(land, roadD)
    if (!this.list.length) return
    const img = new Image(); img.src = assetUrl('signs.webp')
    void img.decode().then(() => {
      const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 2; tex.needsUpdate = true
      const items: BB[] = this.list.map(s => {
        const cx = s.cell % 4, cy = Math.floor(s.cell / 4)
        return { x: s.X, z: s.Z, y: s.y - 0.1, w: s.w, h: s.h, uv: [cx / 4, 1 - (cy + 1) / 2, (cx + 1) / 4, 1 - cy / 2], lod: 0, tint: 1 }
      })
      this.batch = new Batch(scene, tex, items, 6)
    }).catch(() => {})
    for (let i = 0; i < 3; i++) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 1024
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
      const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.47, 0)
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
      mesh.visible = false; mesh.renderOrder = 7; scene.add(mesh)
      this.pool.push({ mesh, cv, tex, key: '', idx: -1 })
    }
  }
  /** 가까운 이정표에 글을 올린다(0.25초마다) */
  update(dt: number, camera: THREE.Camera, me: P | null) {
    if (!this.list.length) return
    const now = performance.now(); if (now - this.t < 250) return; this.t = now
    const e = camera.matrixWorld.elements, rx = e[0], rz = e[2], H = Math.atan2(-e[8], e[10])
    const th = Math.atan2(-rz, rx), nx = Math.sin(th), nz = Math.cos(th)
    const near = me ? this.list.map((s, i) => ({ i, d: Math.hypot(s.X - me.X, s.Z - me.Z) })).filter(o => o.d < 32).sort((a, b) => a.d - b.d).slice(0, this.pool.length) : []
    // v46 혜화 님 「안내문 글씨가 화면에 나온다」: 카메라 바로 앞(4.5m 안)이거나 카메라와 아이 사이에 든 이정표 글씨는 숨긴다(기둥은 비친다)
    const cx = e[12], cz = e[14], L = me ? Math.hypot(me.X - cx, me.Z - cz) : 0
    const inWay = (s: Sign) => {
      if (Math.hypot(s.X - cx, s.Z - cz) < 4.5) return true
      if (!me || L < 0.5) return false
      const dx = (me.X - cx) / L, dz = (me.Z - cz) / L, rx = s.X - cx, rz = s.Z - cz, t = rx * dx + rz * dz
      return t > 0 && t < L + 1.6 && Math.abs(rx * dz - rz * dx) < s.w * 0.42 + 0.7
    }
    this.pool.forEach((p, k) => {
      const o = near[k]; if (!o) { p.mesh.visible = false; p.idx = -1; return }
      const s = this.list[o.i]
      if (inWay(s)) { p.mesh.visible = false; return }
      // 화살표 방향: 내가 보는 쪽 기준(15° 단위로 고정해 너무 자주 다시 그리지 않게)
      const pick = pickArms(s, H)
      const key = `${o.i}:${pick.map(q => q.a.name + q.r).join(',')}`
      if (key !== p.key) { p.key = key; this.draw(p.cv, s, pick); p.tex.needsUpdate = true }
      p.mesh.visible = true
      p.mesh.position.set(s.X + nx * 0.04, s.y - 0.1, s.Z + nz * 0.04)
      p.mesh.rotation.set(0, th, 0); p.mesh.scale.set(s.w, s.h, 1)
    })
  }
  /** 판 두 장에 한 곳씩: 오른쪽을 가리키는 판엔 오른쪽 길, 왼쪽 판엔 왼쪽 길. 화살표는 8방향(앞 ↑) */
  private draw(cv: HTMLCanvasElement, s: Sign, pick: { a: Arm; r: number }[]) {
    const g = cv.getContext('2d')!, W = cv.width, Hh = cv.height
    g.clearRect(0, 0, W, Hh)
    const boards = ART.cells[s.cell].boards
    const R = boards.findIndex(b => b.dir > 0), Lb = boards.findIndex(b => b.dir < 0)
    // 오른쪽으로 더 가는 곳 → 오른쪽 판
    const sorted = [...pick].sort((x, y) => y.r - x.r)
    const slots: ({ a: Arm; r: number } | undefined)[] = boards.map(() => undefined)
    if (sorted.length === 1) slots[sorted[0].r < 0 && Lb >= 0 ? Lb : (R >= 0 ? R : 0)] = sorted[0]
    else { slots[R >= 0 ? R : 0] = sorted[0]; slots[Lb >= 0 ? Lb : 1] = sorted[1] }
    boards.forEach((b, bi) => {
      const q = slots[bi]; if (!q) return
      const x0 = b.x0 * W, x1 = b.x1 * W, y0 = b.y0 * Hh, y1 = b.y1 * Hh, bh = y1 - y0, cy = (y0 + y1) / 2
      // 판의 뾰족한 끝 쪽 15%는 비운다
      const tip = (x1 - x0) * 0.15, lx = b.dir > 0 ? x0 + 14 : x0 + tip, rx = b.dir > 0 ? x1 - tip : x1 - 14
      const glyph = ARROWS[((Math.round(q.r / (Math.PI / 4)) % 8) + 8) % 8]
      const dist = q.a.m < 1000 ? `${Math.round(q.a.m / 10) * 10}m` : `${(q.a.m / 1000).toFixed(1)}km`
      const font = (px: number) => `900 ${px}px "Apple SD Gothic Neo","Noto Sans KR",sans-serif`
      g.textBaseline = 'middle'; g.lineJoin = 'round'
      // 나무에 인두로 새긴 글씨처럼: 아래 밝은 결 + 짙은 밤색
      const ink = (t: string, px: number, X: number, Y: number, col: string) => { g.font = font(px); g.fillStyle = 'rgba(255,238,200,.55)'; g.fillText(t, X + 1, Y + 2.5); g.fillStyle = col; g.fillText(t, X, Y); return g.measureText(t).width }
      const wOf = (t: string, px: number) => { g.font = font(px); return g.measureText(t).width }
      // 한 줄(이름 + 거리)이 크게 들어가면 한 줄, 아니면 이름 위 · 거리 아래 두 줄
      const cr = bh * 0.3
      let fs = Math.min(bh * 0.6, 74)
      const one = () => cr * 2 + 8 + wOf(q.a.name, fs) + 10 + wOf(dist, fs * 0.62)
      while (fs > 44 && one() > rx - lx) fs -= 2
      const twoLine = one() > rx - lx
      let ns = fs
      if (twoLine) { ns = Math.min(bh * 0.5, 64); while (ns > 20 && cr * 2 + 8 + wOf(q.a.name, ns) > rx - lx) ns -= 2 }
      const w = twoLine ? cr * 2 + 8 + Math.max(wOf(q.a.name, ns), wOf(dist, ns * 0.6)) : one()
      let x = lx + Math.max(0, (rx - lx - w) / 2)
      // 화살표 동그라미
      // 화살표: 판에 새긴 굵은 화살(8방향)
      g.save(); g.translate(x + cr, cy); g.rotate(ARROW_A[ARROWS.indexOf(glyph)])
      const k = cr * 0.95
      const arrow = () => { g.beginPath(); g.moveTo(0, -k); g.lineTo(k * 0.78, -k * 0.05); g.lineTo(k * 0.3, -k * 0.05); g.lineTo(k * 0.3, k); g.lineTo(-k * 0.3, k); g.lineTo(-k * 0.3, -k * 0.05); g.lineTo(-k * 0.78, -k * 0.05); g.closePath() }
      g.translate(1, 2.5); arrow(); g.fillStyle = 'rgba(255,238,200,.55)'; g.fill(); g.translate(-1, -2.5); arrow(); g.fillStyle = '#8a1f12'; g.fill(); g.restore()
      x += cr * 2 + 8
      if (!twoLine) { const nw = ink(q.a.name, fs, x, cy + 2, '#3a2010'); ink(dist, fs * 0.62, x + nw + 10, cy + 4, '#6b3a18') }
      else { ink(q.a.name, ns, x, cy - bh * 0.17, '#3a2010'); ink(dist, ns * 0.6, x, cy + bh * 0.27, '#6b3a18') }
    })
  }
  setVisible(v: boolean) { for (const m of this.batch?.meshes ?? []) m.visible = v; if (!v) for (const p of this.pool) p.mesh.visible = false }
}
