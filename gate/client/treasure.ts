// v41 보물찾기: 세계마다 작은 상자·큰 상자·연꽃 보석(들판·길 끝·먼 곳), 건물 안에도 하나씩, 지도 조각 3장을 모으면 황금 상자가 나타난다.
// 그림은 ChatGPT 보물 시트(treasure.webp, 4x2: 0 작은 상자 · 1 열림 · 2 큰 상자 · 3 열림 · 4 황금 상자 · 5 열림 · 6 지도 조각 · 7 연꽃 보석).
// 찾은 보물은 세계마다 기기에 남는다(크레딧은 처음 한 번만).
import * as THREE from 'three'
import type { Land, Bld, Poi } from './land'
import { landPathDist, inPond, bldAt } from './land'
import { toWorldXZ, ROOM_DY } from './room'

export type TrKind = 'small' | 'big' | 'gold' | 'map' | 'gem'
export interface Tr {
  id: string; kind: TrKind; X: number; Z: number; y: number; room: Bld | null; where: string
  found: boolean; sp: THREE.Sprite; openT: number
}
const CELL: Record<TrKind, [number, number]> = { small: [0, 1], big: [2, 3], gold: [4, 5], map: [6, 6], gem: [7, 7] }
const SIZE: Record<TrKind, number> = { small: 0.85, big: 1.15, gold: 1.35, map: 0.75, gem: 0.7 }
export const TR_CREDIT: Record<TrKind, number> = { small: 1, big: 3, gold: 10, map: 0, gem: 1 }
export const TR_NAME: Record<TrKind, string> = { small: '작은 보물상자', big: '큰 단청 보물상자', gold: '황금 보물상자', map: '옛 지도 조각', gem: '연꽃 보석' }

function hashId(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }

export class Treasures {
  list: Tr[] = []
  private tex: THREE.Texture[] = []
  private key: string
  onFind: ((t: Tr, left: { map: number }) => void) | null = null
  constructor(private scene: THREE.Scene, atlas: THREE.Texture, land: Land, private n: number, groundAt: (X: number, Z: number) => number) {
    this.key = `gow.tr.${n}`
    for (let k = 0; k < 8; k++) {
      const t = atlas.clone(); t.needsUpdate = true
      t.repeat.set(1 / 4, 1 / 2); t.offset.set((k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 2)
      this.tex.push(t)
    }
    const found = new Set<string>(JSON.parse(localStorage.getItem(this.key) || '[]'))
    const R = rng(n * 7919 + 17)
    const add = (id: string, kind: TrKind, X: number, Z: number, y: number, room: Bld | null, where: string) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex[CELL[kind][0]], transparent: true, alphaTest: 0.08, fog: !room }))
      const s = SIZE[kind]; sp.scale.set(s, s, 1); sp.center.set(0.5, 0.02)
      sp.position.set(X, y, Z); sp.visible = false; sp.renderOrder = 4
      scene.add(sp)
      this.list.push({ id, kind, X, Z, y, room, where, found: found.has(id), sp, openT: found.has(id) ? 1 : -1 })
    }
    // 바깥: 곳(POI) 둘레 빈자리
    const spot = (p: Poi, rmin: number, rmax: number) => {
      for (let i = 0; i < 40; i++) {
        const a = R() * Math.PI * 2, r = rmin + R() * (rmax - rmin), X = p.X + Math.cos(a) * r, Z = p.Z + Math.sin(a) * r
        if (inPond(X, Z) || bldAt(X, Z, 1.2)) continue
        if (X < land.x0 + 12 || X > land.x0 + land.size - 12 || Z < land.z0 + 12 || Z > land.z0 + land.size - 12) continue
        return { X, Z }
      }
      return null
    }
    const far = [...land.pois].sort((a, b) => Math.hypot(b.X - land.x0 - land.size / 2, b.Z - land.z0 - land.size / 2) - Math.hypot(a.X - land.x0 - land.size / 2, a.Z - land.z0 - land.size / 2))
    // 큰 상자 3: 가장 먼 곳들(험한 길 끝)
    for (let i = 0; i < 3 && i < far.length; i++) { const p = far[i], q = spot(p, 3, p.r + 4); if (q) add(`big${i}`, 'big', q.X, q.Z, groundAt(q.X, q.Z), null, p.name) }
    // 작은 상자 8: 들판·마당·숲·정자·연못가·장터
    const soft = land.pois.filter(p => ['field', 'grove', 'pavilion', 'pond', 'market', 'village'].includes(p.kind))
    for (let i = 0; i < 8 && soft.length; i++) { const p = soft[i % soft.length], q = spot(p, 2, p.r + 6); if (q) add(`small${i}`, 'small', q.X, q.Z, groundAt(q.X, q.Z), null, p.name) }
    // 연꽃 보석 12: 오솔길 가장자리(큰길에서 먼 길)
    const paths = land.paths.filter(p => p.pts.length > 3)
    for (let i = 0, tries = 0; i < 12 && tries < 200 && paths.length; tries++) {
      const pa = paths[Math.floor(R() * paths.length)], k = 1 + Math.floor(R() * (pa.pts.length - 2)), c = pa.pts[k]
      const side = R() < 0.5 ? -1 : 1, nx = pa.pts[k + 1].Z - pa.pts[k - 1].Z, nz = -(pa.pts[k + 1].X - pa.pts[k - 1].X), nl = Math.hypot(nx, nz) || 1
      const X = c.X + nx / nl * side * (pa.w / 2 + 0.9), Z = c.Z + nz / nl * side * (pa.w / 2 + 0.9)
      if (inPond(X, Z) || bldAt(X, Z, 1) || landPathDist(X, Z) < -0.2) continue
      if (this.list.some(t => Math.hypot(t.X - X, t.Z - Z) < 14)) continue
      add(`gem${i}`, 'gem', X, Z, groundAt(X, Z), null, '오솔길'); i++
    }
    // 건물 안: 지도 조각 3(절·암자·누각 쪽 먼저), 나머지는 작은 상자나 보석
    const inside = land.blds.filter(b => b.enter)
    const holy = inside.filter(b => b.kind === 'hall' || b.kind === 'tower').concat(inside.filter(b => b.kind === 'house'))
    const mapB = new Set<Bld>()
    for (const b of holy) { if (mapB.size >= 3) break; if (![...mapB].some(m => m.poi === b.poi)) mapB.add(b) }
    for (const b of holy) { if (mapB.size >= 3) break; mapB.add(b) }
    inside.forEach((b, i) => {
      const kind: TrKind = mapB.has(b) ? 'map' : b.kind === 'cave' ? 'big' : i % 2 ? 'small' : 'gem'   // 동굴 안에는 큰 상자
      const y = groundAt(b.X, b.Z) + ROOM_DY
      const lx = b.kind === 'cave' ? 0 : (R() - 0.5) * (b.w - 3), lz = -(b.dp - 0.6) / 2 + (b.kind === 'cave' ? 2.4 : 1.1)   // 안쪽 벽 앞(동굴은 돌 자리 앞)
      const p = toWorldXZ(b, lx, lz)
      add(`in${i}`, kind, p.X, p.Z, y + 0.02, b, b.name || '집')
    })
    // 황금 상자: 지도 조각을 다 모으면 가장 먼 절(없으면 가장 먼 곳) 마당에
    const gp = far.find(p => p.kind === 'temple') ?? far[0]
    if (gp) { const q = spot(gp, 2, 6) ?? { X: gp.X, Z: gp.Z }; add('gold', 'gold', q.X, q.Z, groundAt(q.X, q.Z), null, gp.name) }
  }
  get total() { return this.list.length }
  get count() { return this.list.filter(t => t.found).length }
  get maps() { return this.list.filter(t => t.kind === 'map' && t.found).length }
  get goldOpen() { return this.maps >= 3 }
  /** 황금 상자 자리(지도 조각을 다 모았을 때 알려 준다) */
  get gold() { return this.list.find(t => t.kind === 'gold') ?? null }
  private save() { localStorage.setItem(this.key, JSON.stringify(this.list.filter(t => t.found).map(t => t.id))) }
  reset() { /* 세계를 다시 걸어도 찾은 보물은 그대로 */ }
  update(dt: number, time: number, P: THREE.Vector3, room: Bld | null) {
    for (const t of this.list) {
      const near = Math.hypot(t.X - P.x, t.Z - P.z)
      const here = t.room ? room === t.room : !room && near < 35
      const hidden = t.kind === 'gold' && !this.goldOpen
      if (t.found && t.openT >= 1) { t.sp.visible = false; continue }
      t.sp.visible = here && !hidden
      if (!t.sp.visible) continue
      const s = SIZE[t.kind]
      if (t.openT >= 0) {
        // 여는 중: 열린 그림으로 바꾸고 살짝 커졌다가 사라진다
        t.openT = Math.min(1, t.openT + dt / 1.6)
        const e = t.openT
        t.sp.material.map = this.tex[CELL[t.kind][1]]
        t.sp.scale.setScalar(s * (1 + 0.25 * Math.sin(Math.min(1, e * 2) * Math.PI / 2)))
        t.sp.material.opacity = e < 0.7 ? 1 : 1 - (e - 0.7) / 0.3
        t.sp.position.y = t.y + e * 0.4
        continue
      }
      // 보석·지도는 둥실둥실
      if (t.kind === 'gem' || t.kind === 'map') t.sp.position.y = t.y + 0.25 + Math.sin(time * 2 + t.X) * 0.12
      if (near < 1.3 && Math.abs(P.y - t.y) < 2) {
        t.found = true; t.openT = 0; this.save()
        this.onFind?.(t, { map: this.maps })
      }
    }
  }
  /** 가장 가까운 아직 못 찾은 보물까지 거리·방향(소리 나침반용) */
  nearest(P: THREE.Vector3, room: Bld | null, part?: { i: number; n: number }) {
    let best: Tr | null = null, bd = Infinity
    for (const t of this.list) {
      if (t.found || (t.kind === 'gold' && !this.goldOpen) || (t.room ? t.room !== room : !!room)) continue
      // 함께 찾을 때는 보물을 사람 수만큼 나눠 쪽지를 준다(같은 보물로 몰리지 않게)
      if (part && part.n > 1 && hashId(t.id) % part.n !== part.i) continue
      const d = Math.hypot(t.X - P.x, t.Z - P.z); if (d < bd) { bd = d; best = t }
    }
    return best ? { t: best, d: bd } : null
  }
}
