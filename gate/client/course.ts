// 알아차림의 숲 1구간 — 정해진 코스(v5: 약 114m, 1분 40초 안팎). 같은 배치가 매번 나오도록 고정 시드 사용.
// v4까지는 339m(약 5분)였으나 같은 풍경이 구역마다 60~70m씩 반복되어 지루하다는 의견 → 구역마다 볼거리만 남기고 압축.
// 좌표: 길은 x=0 을 따라 앞으로(-z) 뻗고, d = 출발점에서 걸어온 거리(= -z).
import atlas from './atlas.json'
import type { BB, Role } from './billboard'
import { toWorld, groundAt, locate, heightAt, RIVER, BRIDGE, POND, STAIRS, PLAZA, inExtra, PATH } from './track'
import { landPathDist, inPond, bldAt, type Land, type Poi } from './land'
import { regionAt, palette } from './variety'

/** 일주문 앞에 멈추는 곳 / 일주문 자리(멈춘 곳에서 19m 앞에 보임) */
export const STOP_D = 114
export const GATE_D = STOP_D + 19
export const COURSE_LEN = GATE_D + 2
/** v8 일주문 안(경내): 석탑 마당에 멈추는 곳 / 석탑 자리 */
export const STOP2_D = 192
export const PAGODA_D = 200.5
/** v16 제2관문 천왕문 자리(마당 안쪽 끝) */
export const GATE2_D = 204
export interface Zone { from: number; name: string; sub: string; petals: number }
export const ZONES: Zone[] = [
  { from: 0, name: '숲길 입구', sub: '소나무 향기가 나는 길', petals: 0.4 },
  { from: 16, name: '벚꽃길', sub: '꽃잎이 바람에 흩날립니다', petals: 1.6 },
  { from: 40, name: '맑은 계곡', sub: '나무다리를 건너 강을 지납니다', petals: 0.35 },
  { from: 66, name: '대나무 숲', sub: '바람이 댓잎을 스칩니다', petals: 0.15 },
  { from: 88, name: '고요한 쉼터', sub: '정자와 석탑이 있는 곳', petals: 0.5 },
  { from: 104, name: '천불암 가는 길', sub: '저 앞에 첫 번째 문, 천불암이 보입니다', petals: 0.3 },
  // v8: 일주문 안(경내)
  { from: GATE_D, name: '전나무 숲길', sub: '천불암 문 안, 곧게 뻗은 전나무 사이로', petals: 0.1 },
  { from: POND.d0, name: '연못가', sub: '연잎 위로 바람이 지나갑니다', petals: 0.25 },
  { from: STAIRS.d0, name: '돌계단', sub: '한 계단씩, 숨을 고르며 오릅니다', petals: 0.1 },
  { from: PLAZA.d0, name: '석탑 마당', sub: '고요한 절 마당에 들어섭니다', petals: 0.35 },
]
/** 일주문 안쪽 첫 구역 번호 */
export const INNER_ZONE = ZONES.findIndex(z => z.from === GATE_D)
export const zoneIndex = (d: number) => { let i = 0; for (let k = 0; k < ZONES.length; k++) if (d >= ZONES[k].from) i = k; return i }
export const BAMBOO = { d0: 67, d1: 87 }
/** 쉼터의 정자·석탑, 흰 사슴, 석등, 연꽃 자리 */
export const REST = { pavilion: 97, pagoda: 92 }
export const DEER_D = 32
const LANTERNS = [6, 93, 108, STOP_D + 6]
const LOTUS_D = [11, 27, 52, 77, 98, 111]
/** v8: 경내 연꽃 4송이 · 석등 */
const LOTUS2_D = [141, 156, 177, 189]
const LANTERNS2: [number, number[]][] = [[139, [-1, 1]], [146.5, [-1, 1]], [167, [-1, 1]], [187.5, [-1, 1]]]
export const LOTUS_LANES = [-1.2, 0, 1.2]

function mulberry(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

type TreeKind = 'tree_pine' | 'tree_cherry' | 'tree_zelkova'
type SmallKind = keyof typeof atlas.smalls
const SMALL_H: Record<SmallKind, [number, number]> = {
  grass: [0.5, 0.8], whiteflower: [0.35, 0.55], violet: [0.3, 0.45], azalea: [0.65, 0.95], fern2: [0.5, 0.8], pebbles: [0.22, 0.38],
  dandelion: [0.35, 0.5], clover: [0.25, 0.38], bush: [0.8, 1.3], fern: [0.75, 1.15], rock: [0.5, 1.0],
}

export interface Course {
  trees: BB[]; /** v16 새 나무·바위 그림(props2.webp) */ trees2: BB[]; /** v41.2 넓은 땅 나무·바위(세계 그림 landN 으로 바뀐다) */ land: BB[]; smalls: BB[]; bamboo: BB[]; forest: BB[]; rocks: BB[]; lanterns: BB[]
  shadows: { x: number; z: number; w: number; y?: number }[]
  lotus: { d: number; x: number }[]
  deer: { d: number; x: number }
  /** v8: 연못 위 연잎·연꽃(장식) */
  pondLotus: BB[]
}

export function buildCourse(): Course {
  const R = mulberry(20261213)
  const r = (a: number, b: number) => a + R() * (b - a)
  const pick = <T extends string>(w: Partial<Record<T, number>>): T => {
    const e = Object.entries(w) as [T, number][]; let s = e.reduce((a, [, v]) => a + v, 0) * R()
    for (const [k, v] of e) { s -= v; if (s <= 0) return k }
    return e[e.length - 1][0]
  }
  const c: Course = { trees: [], trees2: [], land: [], smalls: [], bamboo: [], forest: [], rocks: [], lanterns: [], shadows: [], lotus: [], deer: { d: DEER_D, x: 4.6 }, pondLotus: [] }
  // 강(협곡) 안에는 나무·풀을 두지 않는다
  const inStream = (d: number, _x?: number) => d > RIVER.d0 - 2.2 && d < RIVER.d1 + 2.2
  // 강가는 큰 나무를 비워서 강이 시원하게 트여 보이게(다리 앞 6m, 뒤 5m)
  const riverOpen = (d: number, x: number) => d > RIVER.d0 - 6 - Math.max(0, Math.abs(x) - 6) * 0.3 && d < RIVER.d1 + 5
  const P = REST.pavilion, Q = REST.pagoda
  const inRest = (d: number, x: number) => (d > P - 10 && d < P + 10 && x > 2.4 && x < 10) || (d > Q - 6 && d < Q + 6 && x < -2.2 && x > -5.4) || (d > GATE_D - 11 && d < GATE_D + 10 && Math.abs(x) < 5.4)
  const inBamboo = (d: number) => d > BAMBOO.d0 && d < BAMBOO.d1
  const blocked = (d: number, x: number) => inStream(d, x) || inRest(d, x)

  const small = (k: SmallKind, x: number, d: number, lodMax = 1, hs = 1) => {
    const [a, b] = SMALL_H[k]; const h = r(a, b) * hs; const u = atlas.smalls[k]
    c.smalls.push({ x, z: -d, w: h * u[4], h, uv: u, lod: R() * lodMax, tint: r(0.88, 1.04), r: 'small' })
  }
  const tree = (k: TreeKind, x: number, d: number, near: boolean) => {
    const h = k === 'tree_pine' ? r(7, 10.5) : k === 'tree_cherry' ? r(5, 7.2) : r(8.5, 11.5)
    const u = atlas.trees[k]; const w = h * u[4]
    c.trees.push({ x, z: -d, w, h, uv: u, lod: near ? R() * 0.55 : R(), tint: r(0.86, 1.04), r: 'tree' })
    c.shadows.push({ x, z: -d, w: w * 0.62 })
    if (R() < 0.55) small(R() < 0.5 ? 'fern' : 'bush', x + r(-0.5, 0.5), d - r(0.3, 0.9), near ? 0.6 : 1, 0.9)
  }
  const TREES: Partial<Record<TreeKind, number>>[] = [
    { tree_pine: 7, tree_zelkova: 1.2, tree_cherry: 0.6 }, { tree_cherry: 7, tree_pine: 2 }, { tree_pine: 5, tree_zelkova: 2, tree_cherry: 1 },
    { tree_pine: 3, tree_zelkova: 1 }, { tree_pine: 4, tree_cherry: 2, tree_zelkova: 1 }, { tree_pine: 8, tree_cherry: 0.8 }]
  const EDGES: Partial<Record<SmallKind, number>>[] = [
    { azalea: 3, whiteflower: 3, grass: 3, fern2: 1 }, { whiteflower: 3, violet: 3, dandelion: 2, grass: 2, clover: 1 },
    { fern2: 3, pebbles: 2, grass: 3, violet: 1 }, { clover: 3, grass: 3, pebbles: 2, fern2: 1 },
    { azalea: 3, whiteflower: 2, violet: 2, grass: 2 }, { whiteflower: 3, grass: 3, dandelion: 1, clover: 1 }]
  // 1구간 배치는 v7 과 똑같이 나오도록 마지막 구역(일주문 가는 길) 것을 그대로 쓴다(일주문 안쪽은 아래에서 따로 배치)
  const zoneTrees = (d: number) => TREES[Math.min(5, zoneIndex(d))]
  const edgeKinds = (d: number) => EDGES[Math.min(5, zoneIndex(d))]
  const fieldKinds = (d: number): Partial<Record<SmallKind, number>> =>
    inBamboo(d) ? { clover: 2, grass: 3, fern2: 2, pebbles: 1 } : { grass: 4, bush: 2, fern: 2, rock: 1, whiteflower: 1, fern2: 1 }

  for (const side of [-1, 1]) {
    // 가까운 나무 줄
    for (let d = -14; d < GATE_D + 60; d += r(3.6, 5.6)) {
      if (inBamboo(d)) continue
      const x = side * r(3.4, 6.6); if (blocked(d, x) || riverOpen(d, x)) continue
      tree(pick(zoneTrees(d)), x, d, true)
    }
    // 뒤쪽 나무 줄
    for (let d = -14; d < GATE_D + 60; d += r(3.5, 6)) {
      const x = side * r(7.2, 13); if (blocked(d, x) || riverOpen(d, x)) continue
      tree(pick(zoneTrees(d)), x, d, false)
    }
    // 먼 숲 띠(벽처럼 둘러싸기)
    for (let d = -24; d < GATE_D + 100; d += r(8, 11)) {
      if (inStream(d)) continue
      const h = r(8, 11.5)
      c.forest.push({ x: side * r(14, 19), z: -d, w: h * atlas.bands.forest_far, h, uv: [0, 0, 1, 1], lod: R() * 0.3, tint: r(0.9, 1.02), r: 'far' })
    }
    // 길 가장자리 꽃·풀
    for (let d = -10; d < GATE_D + 7; d += r(0.55, 1.4)) {
      const x = side * r(1.45, 2.25); if (d > BRIDGE.d0 - 0.5 && d < BRIDGE.d1 + 0.5) continue
      small(pick(edgeKinds(d)), x, d, 0.7)
    }
    // 들판 작은 것들
    for (let d = -10; d < GATE_D + 22; d += r(0.7, 1.6)) {
      const x = side * r(2.3, 8.5); if (blocked(d, x)) continue
      small(pick(fieldKinds(d)), x, d)
    }
    // 대나무 숲 회랑
    for (let d = BAMBOO.d0; d < BAMBOO.d1; d += r(0.8, 1.4)) {
      const edge = Math.min(d - BAMBOO.d0, BAMBOO.d1 - d)
      if (edge < 4 && R() > edge / 4) continue
      for (const [x0, x1] of [[2.6, 3.4], [3.6, 5.6]] as const) {
        const i = Math.floor(R() * atlas.bamboo.length); const u = atlas.bamboo[i]; const h = r(7, 9.8)
        c.bamboo.push({ x: side * r(x0, x1), z: -(d + r(-0.3, 0.3)), w: h * u[4], h, uv: u, lod: x0 < 3 ? R() * 0.5 : R(), tint: x0 < 3 ? r(0.86, 1.0) : r(0.7, 0.86), r: 'tree' })
      }
    }
  }
  // 강: 양쪽 물가 바위·고사리, 물속 바위(다리 밑은 비움)
  for (const [bd, dir] of [[RIVER.d0 - 0.1, -1], [RIVER.d1 + 0.1, 1]] as const) for (const side of [-1, 1]) {
    for (let x = r(2.3, 3.2); x < RIVER.half - 4; x += r(1.6, 3.6)) {
      const h = r(0.55, 1.15)
      c.rocks.push({ x: side * x, z: -(bd + dir * r(0, 0.6)), w: h * atlas.single.stream_rocks, h, uv: [0, 0, 1, 1], lod: x > 12 ? R() * 0.8 : 0, tint: r(0.86, 1.02) })
      if (R() < 0.55) small(R() < 0.5 ? 'fern' : 'fern2', side * (x + r(-0.6, 0.6)), bd + dir * r(0.9, 1.8), 1, 1.1)
    }
  }
  for (let k = 0; k < 9; k++) {
    const side = R() < 0.5 ? -1 : 1, x = side * r(2.6, 16), d = r(RIVER.d0 + 1.2, RIVER.d1 - 1.2), h = r(0.35, 0.7)
    c.rocks.push({ x, z: -d, y: heightAt(d) - RIVER.water - 0.18, w: h * atlas.single.stream_rocks, h, uv: [0, 0, 1, 1], lod: 0, tint: r(0.82, 0.95) })
  }
  // 석등: 입구, 쉼터, 일주문 앞
  for (const d of LANTERNS) for (const side of [-1, 1]) {
    c.lanterns.push({ x: side * 1.95, z: -d, w: 1.45 * atlas.single.lantern, h: 1.45, uv: [0, 0, 1, 1], lod: 0, tint: 1 })
  }
  // 연꽃 6송이(좌·가운데·우 세 줄 중 하나)
  for (const d of LOTUS_D) c.lotus.push({ d, x: LOTUS_LANES[Math.floor(R() * 3)] })
  inner(c)
  variety(c)
  richer(c, (d, x) => blocked(d, x) || riverOpen(d, x) || (inBamboo(d) && Math.abs(x) < 6.2))
  clearings(c)
  // 굽은 산길로 옮기기
  c.trees = place(c.trees); c.trees2 = place(c.trees2); c.smalls = place(c.smalls); c.bamboo = place(c.bamboo)
  c.forest = place(c.forest); c.rocks = place(c.rocks); c.lanterns = place(c.lanterns); c.pondLotus = place(c.pondLotus)
  c.shadows = c.shadows.flatMap(sh => { const q = place([{ x: sh.x, z: sh.z, w: sh.w, h: 1, uv: [], lod: 0, tint: 1 }]); return q.map(b => ({ x: b.x, z: b.z, y: b.y, w: sh.w })) })
  return c
}

/** v41 갈림길·들판 자리는 나무·바위를 비우고(꽃·풀은 낮은 것만), 들판에는 큰 나무 한 그루와 앉을 돌·꽃무더기를 둔다 */
function clearings(c: Course) {
  const out = (b: BB) => !inExtra(-b.z, b.x)
  c.trees = c.trees.filter(out); c.trees2 = c.trees2.filter(b => out(b) || b.h < 0.6); c.rocks = c.rocks.filter(out)
  c.bamboo = c.bamboo.filter(out); c.forest = c.forest.filter(out); c.lanterns = c.lanterns.filter(out)
  c.smalls = c.smalls.filter(b => out(b) || b.h < 0.7); c.shadows = c.shadows.filter(b => !inExtra(-b.z, b.x))
  const R = mulberry(20261219), r = (a: number, b: number) => a + R() * (b - a)
  for (const f of PATH.fields ?? []) {
    const side = f.R >= f.L ? 1 : -1, far = side > 0 ? f.R : f.L
    // 큰 그늘나무(들판 안쪽 끝) + 그 밑 앉을 돌
    const dm = (f.d0 + f.d1) / 2, xt = side * Math.max(4, far * 0.62)
    const u = atlas.trees.tree_zelkova, h = 12.5
    c.trees.push({ x: xt, z: -dm, w: h * u[4], h, uv: u, lod: 0, tint: 1, r: 'tree' }); c.shadows.push({ x: xt, z: -dm, w: h * u[4] * 0.7 })
    const sl = atlas.props2.slab, hs = 0.55
    c.trees2.push({ x: xt - side * 2.2, z: -(dm - 1.6), w: hs * sl[4], h: hs, uv: sl, lod: 0, tint: 1, r: 'big' })
    // 들판 꽃무더기
    for (let k = 0; k < 26; k++) {
      const d = r(f.d0 + 2, f.d1 - 2), x = side * r(2.6, far - 0.5)
      const kk = (['azalea', 'whiteflower', 'violet', 'dandelion', 'clover'] as SmallKind[])[Math.floor(R() * 5)], u2 = atlas.smalls[kk], [a, b] = SMALL_H[kk]
      for (let j = 0; j < 4; j++) { const hh = r(a, b); c.smalls.push({ x: x + r(-0.7, 0.7), z: -(d + r(-0.7, 0.7)), w: hh * u2[4], h: hh, uv: u2, lod: R() * 0.5, tint: r(0.9, 1.05), r: 'small' }) }
    }
    // 들판 가장자리를 두르는 나무(벽처럼 막지 않게 듬성듬성)
    for (let d = f.d0; d < f.d1; d += r(3.5, 5.5)) {
      const x = side * (far + r(1.5, 4)); const u3 = atlas.trees[R() < 0.5 ? 'tree_cherry' : 'tree_pine'], hh = r(6, 9)
      c.trees.push({ x, z: -d, w: hh * u3[4], h: hh, uv: u3, lod: R() * 0.4, tint: r(0.88, 1.03), r: 'tree' })
    }
  }
}

/** v8 일주문 안(경내) 배치: 전나무 숲길 → 연못가 → 돌계단 → 석탑 마당.
 *  1구간 배치 순서(난수)를 건드리지 않도록 일주문 너머의 1구간 것들을 지우고 따로 시드를 써서 놓는다. */
function inner(c: Course) {
  const cut = GATE_D + 1.5
  const keep = (b: { z: number }) => -b.z < cut
  c.trees = c.trees.filter(keep); c.smalls = c.smalls.filter(keep); c.shadows = c.shadows.filter(keep); c.rocks = c.rocks.filter(keep)
  const R = mulberry(20261216)
  const r = (a: number, b: number) => a + R() * (b - a)
  const pond = (d: number, x: number) => Math.abs(x) > POND.walk - 0.2 && d > POND.d0 - 1.5 && d < POND.d1 + 1.5
  const plaza = (d: number, x: number) => d > PLAZA.d0 - 1 && d < PLAZA.d1 && Math.abs(x) < PLAZA.half + 1.5
  const gateYard = (d: number, x: number) => d < GATE_D + 3.5 && Math.abs(x) < 5.6
  const blocked = (d: number, x: number) => pond(d, x) || plaza(d, x) || gateYard(d, x)
  const tree = (k: 'tree_pine' | 'tree_zelkova' | 'tree_cherry', x: number, d: number, h: number, near: boolean) => {
    const u = atlas.trees[k]; const w = h * u[4]
    c.trees.push({ x, z: -d, w, h, uv: u, lod: near ? R() * 0.4 : R(), tint: r(0.84, 1.0), r: 'tree' })
    c.shadows.push({ x, z: -d, w: w * 0.62 })
  }
  const small = (k: SmallKind, x: number, d: number, lodMax = 1, hs = 1) => {
    const [a, b] = SMALL_H[k]; const h = r(a, b) * hs; const u = atlas.smalls[k]
    c.smalls.push({ x, z: -d, w: h * u[4], h, uv: u, lod: R() * lodMax, tint: r(0.88, 1.04), r: 'small' })
  }
  const pick = <T extends string>(w: Record<T, number>): T => {
    const e = Object.entries(w) as [T, number][]; let s = e.reduce((a, [, v]) => a + v, 0) * R()
    for (const [k, v] of e) { s -= v; if (s <= 0) return k }
    return e[e.length - 1][0]
  }
  for (const side of [-1, 1]) {
    // 전나무 숲길: 길 양옆에 곧고 키 큰 소나무를 줄지어(일주문 뒤 ~ 연못 앞, 계단 옆)
    for (let d = GATE_D + 4; d < PLAZA.d0 - 1; d += r(3.8, 4.8)) {
      const x = side * r(3.0, 3.6); if (blocked(d, x)) continue
      if (d > STAIRS.d0 - 1 && d < STAIRS.d1 + 1) { tree('tree_pine', side * r(3.6, 4.6), d, r(8.5, 11), true); continue }
      tree('tree_pine', x, d, r(10, 13), true)
    }
    // 뒤쪽 숲(소나무·느티나무)
    for (let d = GATE_D + 3; d < PLAZA.d1 + 16; d += r(3.4, 5.5)) {
      const x = side * r(6.5, 13); if (blocked(d, x)) continue
      tree(R() < 0.75 ? 'tree_pine' : 'tree_zelkova', x, d, r(8, 11.5), false)
    }
    // 길가 꽃·풀(계단 양옆은 철쭉·고사리)
    for (let d = GATE_D + 2; d < PLAZA.d0; d += r(0.6, 1.3)) {
      const st = d > STAIRS.d0 - 0.5 && d < STAIRS.d1 + 0.5
      const x = side * (st ? r(2.05, 2.6) : r(1.45, 2.25)); if (pond(d, x)) continue
      small(st ? pick({ azalea: 3, fern2: 2, grass: 2, pebbles: 1 }) : pick({ whiteflower: 2, grass: 3, fern2: 2, clover: 2, violet: 1 }), x, d, 0.7)
    }
    // 들판
    for (let d = GATE_D + 2; d < PLAZA.d1 + 10; d += r(0.8, 1.7)) {
      const x = side * r(2.4, 8.5); if (blocked(d, x)) continue
      small(pick({ grass: 4, fern: 2, bush: 2, fern2: 1, rock: 1 }), x, d)
    }
    // 마당 가장자리: 낮은 덤불과 바위로 둘러싸기
    for (let d = PLAZA.d0; d < PLAZA.d1; d += r(1.2, 2.2)) small(pick({ bush: 3, azalea: 2, rock: 1 }), side * r(PLAZA.half + 0.3, PLAZA.half + 1.4), d, 0.5)
  }
  // 연못: 물가 바위·고사리, 물 위 연잎과 연꽃
  // 연못 바깥 물가: 바위·고사리(돌길 옆은 비워 물이 바로 보이게)
  for (const side of [-1, 1]) for (let d = POND.d0 - 0.5; d < POND.d1 + 0.5; d += r(1.4, 2.6)) {
    const h = r(0.5, 1.0)
    c.rocks.push({ x: side * r(POND.xout - 2.4, POND.xout - 1.2), z: -d, w: h * atlas.single.stream_rocks, h, uv: [0, 0, 1, 1], lod: R() * 0.5, tint: r(0.86, 1.0) })
    if (R() < 0.6) small(R() < 0.5 ? 'fern' : 'bush', side * r(POND.xout - 1.2, POND.xout), d + r(-0.4, 0.4), 0.8)
  }
  for (let k = 0; k < 30; k++) {
    const d = r(POND.d0 + 1, POND.d1 - 1), x = (R() < 0.5 ? -1 : 1) * r(POND.xin + 0.9, POND.xout - 3.5), h = r(0.28, 0.48)
    c.pondLotus.push({ x, z: -d, y: heightAt(d) - POND.water + 0.02, w: h * atlas.single.lotus, h, uv: [0, 0, 1, 1], lod: R() * 0.5, tint: r(0.85, 1.05) })
  }
  // 석등
  for (const [d, sides] of LANTERNS2) for (const side of sides) c.lanterns.push({ x: side * 1.95, z: -d, w: 1.45 * atlas.single.lantern, h: 1.45, uv: [0, 0, 1, 1], lod: 0, tint: 1 })
  for (const side of [-1, 1]) c.lanterns.push({ x: side * 2.4, z: -(PAGODA_D - 1.2), w: 1.6 * atlas.single.lantern, h: 1.6, uv: [0, 0, 1, 1], lod: 0, tint: 1 })
  // 연꽃(주울 수 있는 것) 4송이
  for (const d of LOTUS2_D) c.lotus.push({ d, x: LOTUS_LANES[Math.floor(R() * 3)] })
}

/** (옆거리 x, z = -d) 로 놓인 것들을 굽은 길 위 실제 좌표로. 굽이 안쪽에서 다른 구간의 길 위로 들어가 버린 것은 뺀다 */
export function place(list: BB[]): BB[] {
  const out: BB[] = []
  for (const b of list) {
    const p = toWorld(-b.z, b.x)
    const loc = locate(p.X, p.Z)
    if (Math.abs(loc.x) < Math.abs(b.x) * 0.75 - 0.6) continue   // 굽이 안쪽에서 다른 구간 길에 너무 가까워진 것
    // v27 절벽·동굴 벽·돌담 같은 가파른 면에는 세우지 않는다(먼 숲 판은 그대로)
    if (b.y === undefined && b.r !== 'far') {
      const e = 0.8, gx = groundAt(p.X + e, p.Z) - groundAt(p.X - e, p.Z), gz = groundAt(p.X, p.Z + e) - groundAt(p.X, p.Z - e)
      if (Math.hypot(gx, gz) / (2 * e) > 0.9) continue
    }
    // v27 먼 숲 판이 낭떠러지 아래에 서면 길 옆에 벽처럼 보인다 → 빼서 먼 산이 트이게
    if (b.r === 'far' && b.y === undefined && groundAt(p.X, p.Z) < heightAt(loc.d) - 5) continue
    out.push({ ...b, x: p.X, z: p.Z, y: b.y ?? groundAt(p.X, p.Z) })
  }
  return out
}

/** v16 나무·바위 종류 늘리기: 옛 배치(자리)는 그대로 두고, 따로 시드를 써서
 *  나무 일부를 새 나무 그림으로 바꾸고 · 들판 바위 일부를 새 바위·그루터기·돌탑으로 바꾸고 · 숲가에 바위를 조금 더 놓는다. */
type P2 = keyof typeof atlas.props2
const P2_H: Record<P2, [number, number]> = {
  pine2: [9, 12], maple: [6, 8.5], birch: [7.5, 10], oak: [7.5, 10], apricot: [5, 7], ginkgo: [6.5, 9], pine3: [6.5, 9], fir: [9.5, 13],
  boulder: [0.9, 1.6], rocks3: [0.6, 1.0], slab: [0.35, 0.6], stump: [0.5, 0.8], cairn: [0.7, 1.1], rockazalea: [1.0, 1.6],
  // v17 숲 바닥 소품
  f_azalea: [0.6, 0.95], f_fern: [0.5, 0.8], f_aster: [0.35, 0.55], f_mushroom: [0.32, 0.5], f_lantern: [1.05, 1.35], f_log: [0.34, 0.48],
  f_lily: [0.6, 0.9], f_berry: [0.55, 0.85],
}
const P2_TREES = new Set(['pine2', 'maple', 'birch', 'oak', 'apricot', 'ginkgo', 'pine3', 'fir'])
const P2_BIG = new Set(['boulder', 'rocks3', 'slab', 'stump', 'cairn', 'rockazalea', 'f_log'])
/** v26 props2 그림 종류 → 세계 그림으로 바꿀 때의 종류 */
const roleOf = (k: string): Role => P2_TREES.has(k) ? 'tree' : P2_BIG.has(k) ? 'big' : k === 'f_lantern' ? 'fac' : 'small'
function variety(c: Course) {
  const R = mulberry(20261217)
  const r = (a: number, b: number) => a + R() * (b - a)
  const pick = (w: Partial<Record<P2, number>>): P2 => {
    const e = Object.entries(w) as [P2, number][]; let s = e.reduce((a, [, v]) => a + v, 0) * R()
    for (const [k, v] of e) { s -= v; if (s <= 0) return k }
    return e[e.length - 1][0]
  }
  const TREE_MIX = (d: number): Partial<Record<P2, number>> =>
    d >= GATE_D ? { fir: 4, pine2: 3, pine3: 1, oak: 1, ginkgo: 1 }
      : d < 16 ? { pine2: 3, oak: 2, birch: 2, maple: 1 }
      : d < 40 ? { apricot: 3, maple: 2, birch: 1, pine3: 1 }
      : d < 88 ? { oak: 2, maple: 2, pine2: 2, birch: 1, pine3: 1 }
      : { pine3: 2, ginkgo: 2, maple: 2, pine2: 1, fir: 1 }
  const mk = (k: P2, x: number, d: number, lod: number, tint: number, hs = 1): BB => {
    const u = atlas.props2[k], h = r(P2_H[k][0], P2_H[k][1]) * hs
    return { x, z: -d, w: h * u[4], h, uv: u, lod, tint, r: roleOf(k) }
  }
  // 나무: 약 45%를 새 그림으로
  c.trees = c.trees.filter(t => {
    if (R() > 0.45) return true
    const d = -t.z, k = pick(TREE_MIX(d))
    c.trees2.push(mk(k, t.x, d, t.lod, t.tint, t.h > 9 && k === 'fir' ? 1.05 : 1)); return false
  })
  // 들판 바위: 옛 'rock' 그림의 절반을 새 바위 종류로
  const rockUv = atlas.smalls.rock
  c.smalls = c.smalls.filter(sm => {
    if (sm.uv !== rockUv || R() > 0.6) return true
    c.trees2.push(mk(pick({ boulder: 2, rocks3: 3, slab: 2, stump: 2, cairn: 1, rockazalea: 1 }), sm.x, -sm.z, sm.lod, sm.tint)); return false
  })
  // v17 길가 풀·꽃 일부(약 30%)를 숲 바닥 소품으로: 구간마다 어울리는 것
  const FLOOR_MIX = (d: number): Partial<Record<P2, number>> =>
    d >= GATE_D ? { f_fern: 3, f_azalea: 2, f_mushroom: 1, f_aster: 1 }
      : d < 16 ? { f_fern: 2, f_aster: 2, f_mushroom: 1, f_berry: 1 }
      : d < 40 ? { f_azalea: 3, f_aster: 2, f_lily: 1 }
      : d < 88 ? { f_fern: 2, f_lily: 2, f_mushroom: 2, f_log: 1, f_aster: 1 }
      : { f_berry: 3, f_aster: 2, f_mushroom: 1, f_log: 1 }
  c.smalls = c.smalls.filter(sm => {
    if (sm.uv === rockUv || R() > 0.3) return true
    const d = -sm.z, k = pick(FLOOR_MIX(d))
    if (k === 'f_log' && Math.abs(sm.x) < 2.6) return true             // 통나무는 길에서 조금 떨어진 곳에만
    c.trees2.push(mk(k, sm.x, d, sm.lod, sm.tint)); return false
  })
  // 작은 석등: 일주문 앞 길과 경내 숲길 양옆에 드문드문
  for (const d of [GATE_D - 9, GATE_D + 8, GATE_D + 17]) for (const side of [-1, 1]) c.trees2.push(mk('f_lantern', side * r(2.35, 2.6), d + r(-0.4, 0.4), 0, r(0.92, 1.0)))
  // 숲가에 바위·그루터기를 조금 더(나무 줄 사이 빈 곳, 1구간만)
  for (const side of [-1, 1]) for (let d = -4; d < STOP_D; d += r(9, 16)) {
    if (d > RIVER.d0 - 3 && d < RIVER.d1 + 3) continue
    c.trees2.push(mk(pick({ boulder: 3, rocks3: 2, stump: 2, rockazalea: 2, cairn: d > 88 ? 1.5 : 0.3 }), side * r(4.6, 7.5), d, R() * 0.6, r(0.88, 1.02)))
  }
}

/** v26 「경치를 훨씬 풍부하게」(대표님 2026-12-17): 옛 배치는 그대로 두고 따로 시드로 더 얹는다.
 *  · 가운데 나무 줄(x 4.8~8.5)과 먼 숲 줄(x 13~24)을 더해 숲이 겹겹이 보이게
 *  · 나무 밑 덤불·고사리, 길가 꽃무더기(같은 꽃 3~5포기씩), 바위·그루터기, 작은 석등·돌탑
 *  그리기 횟수(draw call)는 늘지 않는다(같은 그림 묶음에 개수만 늘림). 많이 늘어난 것은 lod 를 높게 줘서 화질 「낮음」에서는 덜 그린다. */
function richer(c: Course, outerBlocked: (d: number, x: number) => boolean) {
  const R = mulberry(20261226)
  const r = (a: number, b: number) => a + R() * (b - a)
  const pickW = <T extends string>(w: Partial<Record<T, number>>): T => {
    const e = Object.entries(w) as [T, number][]; let s = e.reduce((a, [, v]) => a + (v as number), 0) * R()
    for (const [k, v] of e) { s -= v as number; if (s <= 0) return k }
    return e[e.length - 1][0]
  }
  const pond = (d: number, x: number) => Math.abs(x) > POND.walk - 0.2 && Math.abs(x) < POND.xout + 0.5 && d > POND.d0 - 1.5 && d < POND.d1 + 1.5
  const plaza = (d: number, x: number) => d > PLAZA.d0 - 1 && d < PLAZA.d1 && Math.abs(x) < PLAZA.half + 1.5
  const gateYard = (d: number, x: number) => d > GATE_D - 11 && d < GATE_D + 3.5 && Math.abs(x) < 5.6
  const stairs = (d: number, x: number) => d > STAIRS.d0 - 1 && d < STAIRS.d1 + 1 && Math.abs(x) < 3.4
  const blocked = (d: number, x: number) => d < GATE_D + 1.5 ? outerBlocked(d, x) || gateYard(d, x) : pond(d, x) || plaza(d, x) || gateYard(d, x) || stairs(d, x)
  const END = PLAZA.d1 + 14
  const mix = (d: number): Partial<Record<P2 | TreeKind, number>> =>
    d >= GATE_D ? { fir: 4, pine2: 3, tree_pine: 3, pine3: 1, oak: 1, ginkgo: 1, tree_zelkova: 1 }
      : d < 16 ? { tree_pine: 3, pine2: 3, oak: 2, birch: 2, maple: 1, tree_zelkova: 1 }
      : d < 40 ? { tree_cherry: 3, apricot: 3, maple: 2, birch: 1, tree_pine: 1 }
      : d < 66 ? { tree_zelkova: 2, oak: 2, maple: 2, pine2: 2, birch: 1 }
      : d < 88 ? { tree_pine: 2, pine2: 2, pine3: 1 }
      : { pine3: 2, ginkgo: 2, maple: 2, tree_pine: 2, fir: 1, tree_cherry: 1 }
  const TREE_H: Record<TreeKind, [number, number]> = { tree_pine: [7, 10.5], tree_cherry: [5, 7.2], tree_zelkova: [8.5, 11.5] }
  const addTree = (x: number, d: number, lod: number, shadow: boolean, hs = 1) => {
    const k = pickW(mix(d))
    if (k in atlas.trees) {
      const u = atlas.trees[k as TreeKind], h = r(...TREE_H[k as TreeKind]) * hs, w = h * u[4]
      c.trees.push({ x, z: -d, w, h, uv: u, lod, tint: r(0.84, 1.03), r: 'tree' })
      if (shadow) c.shadows.push({ x, z: -d, w: w * 0.62 })
    } else {
      const u = atlas.props2[k as P2], h = r(...P2_H[k as P2]) * hs
      c.trees2.push({ x, z: -d, w: h * u[4], h, uv: u, lod, tint: r(0.84, 1.03), r: 'tree' })
      if (shadow) c.shadows.push({ x, z: -d, w: h * u[4] * 0.62 })
    }
  }
  const small = (k: SmallKind, x: number, d: number, lod: number, hs = 1) => {
    const [a, b] = SMALL_H[k]; const h = r(a, b) * hs; const u = atlas.smalls[k]
    c.smalls.push({ x, z: -d, w: h * u[4], h, uv: u, lod, tint: r(0.86, 1.05), r: 'small' })
  }
  const prop = (k: P2, x: number, d: number, lod: number, hs = 1, role?: Role) => {
    const u = atlas.props2[k], h = r(...P2_H[k]) * hs
    c.trees2.push({ x, z: -d, w: h * u[4], h, uv: u, lod, tint: r(0.86, 1.03), r: role ?? roleOf(k) })
  }
  for (const side of [-1, 1]) {
    // 가운데 나무 줄 + 나무 밑 덤불
    for (let d = -12; d < END; d += r(2.4, 4.0)) {
      const x = side * r(4.2, 8.5); if (blocked(d, x)) continue
      addTree(x, d, 0.25 + R() * 0.75, true)
      const n = 1 + Math.floor(R() * 2)
      for (let k = 0; k < n; k++) small(pickW<SmallKind>({ fern: 3, bush: 3, fern2: 2, grass: 1 }), x + r(-1.1, 1.1), d + r(-0.9, 0.9), 0.35 + R() * 0.65, 0.95)
    }
    // 먼 숲 줄(겹겹이 보이게)
    for (let d = -20; d < END + 20; d += r(2.6, 4.2)) {
      const x = side * r(13, 24); if (blocked(d, x)) continue
      addTree(x, d, 0.4 + R() * 0.6, false, r(1.0, 1.25))
    }
    // 길가 꽃무더기: 같은 꽃 3~5포기
    for (let d = -6; d < END - 10; d += r(1.6, 3.0)) {
      const x0 = side * r(1.6, 3.4); if (blocked(d, x0) || (d > BRIDGE.d0 - 0.5 && d < BRIDGE.d1 + 0.5)) continue
      const inner = d >= GATE_D
      const k = inner ? pickW<SmallKind>({ azalea: 3, whiteflower: 2, violet: 2, fern2: 1 })
        : d < 40 ? pickW<SmallKind>({ azalea: 3, whiteflower: 2, violet: 2, dandelion: 2 })
        : pickW<SmallKind>({ whiteflower: 2, violet: 2, azalea: 2, dandelion: 1, clover: 1 })
      const n = 3 + Math.floor(R() * 3)
      for (let j = 0; j < n; j++) small(k, x0 + side * r(-0.3, 0.9), d + r(-0.8, 0.8), 0.3 + R() * 0.7)
      if (R() < 0.35) prop(pickW<P2>({ f_aster: 2, f_lily: 2, f_azalea: 2, f_berry: 1 }), x0 + side * r(0.6, 1.4), d + r(-0.6, 0.6), 0.5 + R() * 0.5)
    }
    // 들판 풀·꽃을 더 촘촘히
    for (let d = -10; d < END; d += r(0.5, 1.1)) {
      const x = side * r(2.4, 11); if (blocked(d, x)) continue
      small(pickW<SmallKind>({ grass: 4, fern2: 2, clover: 2, whiteflower: 1, violet: 1, bush: 1 }), x, d, 0.45 + R() * 0.55)
    }
    // 떨기나무 층: 길에서 조금 떨어진 곳(x 2.5~6)에 진달래 바위·열매 덤불·고사리·나리를 촘촘히
    for (let d = -8; d < END; d += r(1.8, 3.2)) {
      const x = side * r(2.5, 6); if (blocked(d, x)) continue
      const inner = d >= GATE_D
      prop(pickW<P2>(inner ? { f_fern: 3, f_azalea: 2, rockazalea: 1, f_mushroom: 1 } : d < 40 ? { f_azalea: 3, rockazalea: 2, f_berry: 2, f_aster: 1 } : { f_fern: 3, f_berry: 2, f_lily: 2, rockazalea: 1 }), x, d, 0.3 + R() * 0.7, r(0.9, 1.2))
      if (R() < 0.5) small(pickW<SmallKind>({ bush: 3, fern: 2 }), x + side * r(0.5, 1.5), d + r(-0.8, 0.8), 0.4 + R() * 0.6, 1.1)
    }
    // 바위·그루터기·숲 바닥 소품
    for (let d = -8; d < END; d += r(5, 9)) {
      const x = side * r(3.2, 10); if (blocked(d, x)) continue
      prop(pickW<P2>({ boulder: 3, rocks3: 3, slab: 1, stump: 2, f_mushroom: 2, f_log: Math.abs(x) > 4 ? 2 : 0, f_fern: 2 }), x, d, 0.3 + R() * 0.7)
    }
  }
  // 시설: 길가 작은 석등(약 18m마다 번갈아) · 쉼터와 경내 돌탑
  let side = 1
  for (let d = 4; d < END - 8; d += r(15, 21)) {
    side = -side; const x = side * r(2.3, 2.6); if (blocked(d, x) || (d > BRIDGE.d0 - 1 && d < BRIDGE.d1 + 1)) continue
    prop('f_lantern', x, d, 0.2)
  }
  for (const d of [REST.pavilion - 4, REST.pavilion + 5, GATE_D + 12, STAIRS.d1 + 1.5]) prop('cairn', (R() < 0.5 ? -1 : 1) * r(3.6, 4.6), d, 0.4)
  // 큰 시설 자리(길에서 5~8m): 제1세계에서는 돌탑·석등, 다른 세계에서는 그 세계의 정자·탑·우물 같은 시설로 바뀐다
  for (let d = 10; d < END - 6; d += r(16, 24)) {
    side = -side; const x = side * r(5.2, 8); if (blocked(d, x)) continue
    prop(R() < 0.5 ? 'cairn' : 'f_lantern', x, d, 0.15, 1, 'facw')
  }
}

/** v41 넓은 땅에 나무·바위·풀꽃을 흩뿌린다(실제 좌표). 길·곳 마당·연못·건물·큰길 둘레(이미 채움)는 비운다.
 *  곳의 종류에 따라: 숲(grove)은 빽빽하게, 들판(field)은 꽃만, 절·마을 둘레는 듬성듬성 */
export function landScatter(c: Course, L: Land) {
  if (!L.n) return
  const R = mulberry(7700 + L.n), r = (a: number, b: number) => a + R() * (b - a)
  const T2: P2[] = ['pine2', 'oak', 'birch', 'maple', 'fir', 'ginkgo', 'apricot', 'pine3']
  const ROCK: P2[] = ['boulder', 'rocks3', 'slab', 'stump', 'cairn', 'rockazalea', 'f_log']
  const FLOW: SmallKind[] = ['azalea', 'whiteflower', 'violet', 'dandelion', 'clover', 'grass', 'fern2']
  const step = 5.2
  for (let gz = L.z0 + 4; gz < L.z0 + L.size - 4; gz += step) for (let gx = L.x0 + 4; gx < L.x0 + L.size - 4; gx += step) {
    const X = gx + r(-2.2, 2.2), Z = gz + r(-2.2, 2.2)
    const l = locate(X, Z)
    if (Math.abs(l.x) < 24 && l.d > -45 && l.d < GATE_D + 90) continue          // 큰길 둘레는 원래 배치가 있다
    if (l.d > RIVER.d0 - 3 && l.d < RIVER.d1 + 3 && Math.abs(l.x) < RIVER.half + 1) continue
    if (inPond(X, Z) || bldAt(X, Z, 3)) continue
    if (L.ara && Math.hypot(X - L.ara.X, Z - L.ara.Z) < L.ara.r + 2) continue   // v49 찐빵집 마당(탁자·평상 자리)
    const pd = landPathDist(X, Z)
    if (pd < 1.6) continue
    let poi: Poi | null = null, pq = Infinity
    for (const p of L.pois) { const q = Math.hypot(X - p.X, Z - p.Z) / p.r; if (q < pq) { pq = q; poi = p } }
    const inPoi = poi && pq < 1
    const kind = inPoi ? poi!.kind : 'wild'
    const y = groundAt(X, Z)
    // 나무
    const edge = !inPoi && pq < 1.6   // 곳 바로 바깥은 나무로 둘러 정원처럼
    const treeP = kind === 'grove' ? 0.62 : kind === 'wild' ? (edge ? 0.34 : pd < 5 ? 0.16 : 0.3) : kind === 'field' || kind === 'pond' ? 0.03 : 0.1
    // v43 구역(가까운 길 · 곳 · 70m 칸)마다 나무 16가지 중 3가지, 바위 16가지 중 2가지 — 구역마다 다른 조합(variety.ts)
    const reg = regionAt(X, Z)
    const pick3 = (base: number) => base === 0 ? palette(reg, 16, 3)[Math.floor(R() * 3)] : palette(reg, 16, 2, 1)[Math.floor(R() * 2)]
    if (R() < treeP && pd > 3) {
      const k = T2[Math.floor(R() * T2.length)], u = atlas.props2[k], h = r(6, 11.5)
      c.land.push({ x: X, z: Z, y, w: h * u[4], h, uv: u, lod: R(), tint: r(0.86, 1.04), r: 'tree', li: pick3(0) }); c.shadows.push({ x: X, z: Z, y, w: h * 0.5 })
      continue
    }
    // 바위·그루터기
    if (R() < (kind === 'wild' ? 0.06 : 0.03) && pd > 2.2) { const k = ROCK[Math.floor(R() * ROCK.length)], u = atlas.props2[k], h = r(0.9, 2.4); c.land.push({ x: X, z: Z, y, w: h * u[4], h, uv: u, lod: R() * 0.8, tint: r(0.88, 1.02), r: 'big', li: 100 + pick3(3) }); continue }
    // 풀꽃(들판은 꽃무더기 가득)
    const fl = kind === 'field' ? 0.95 : kind === 'wild' ? 0.35 : 0.3
    if (R() < fl) {
      const kk = kind === 'field' ? FLOW[Math.floor(R() * 5)] : FLOW[Math.floor(R() * FLOW.length)], u = atlas.smalls[kk], [a, b] = SMALL_H[kk]
      const n = kind === 'field' ? 5 : 2
      for (let j = 0; j < n; j++) { const hh = r(a, b), xx = X + r(-1.4, 1.4), zz = Z + r(-1.4, 1.4); c.smalls.push({ x: xx, z: zz, y: groundAt(xx, zz), w: hh * u[4], h: hh, uv: u, lod: R() * 0.9, tint: r(0.88, 1.05), r: 'small' }) }
    }
  }
  // v47.14 혜화 님 「길이 정말 길처럼」: 길 가장자리를 따라 풀포기·풀꽃(길 경계가 풀에 묻혀 진짜 오솔길처럼), 가끔 작은 돌
  const EDGE: SmallKind[] = ['grass', 'grass', 'fern2', 'clover', 'grass', 'whiteflower', 'violet', 'dandelion']
  for (const p of L.paths) for (let i = 0; i < p.pts.length - 1; i++) {
    const a = p.pts[i], b = p.pts[i + 1], len = Math.hypot(b.X - a.X, b.Z - a.Z); if (len < 0.1) continue
    const tx = (b.X - a.X) / len, tz = (b.Z - a.Z) / len
    for (let s = R() * 1.3; s < len; s += 1.3) for (const side of [-1, 1]) {
      if (R() > 0.75) continue
      const off = p.w / 2 + r(0.25, 0.8), X = a.X + tx * s - tz * off * side, Z = a.Z + tz * s + tx * off * side
      const l = locate(X, Z)
      if (Math.abs(l.x) < 7 && l.d > -45 && l.d < GATE_D + 90) continue
      if (inPond(X, Z) || bldAt(X, Z, 1.5) || landPathDist(X, Z) < p.w * 0.1 + 0.2) continue
      if (L.pois.some(q => Math.hypot(X - q.X, Z - q.Z) < q.r * 0.6)) continue
      if (L.ara && Math.hypot(X - L.ara.X, Z - L.ara.Z) < L.ara.r) continue
      const y = groundAt(X, Z)
      if (R() < 0.05) { const u = atlas.props2.rocks3, hh = r(0.35, 0.6); c.land.push({ x: X, z: Z, y, w: hh * u[4], h: hh, uv: u, lod: R() * 0.8, tint: r(0.88, 1.02), r: 'big', li: 100 + palette(regionAt(X, Z), 16, 2, 1)[0] }); continue }
      const kk = EDGE[Math.floor(R() * EDGE.length)], u = atlas.smalls[kk], [lo, hi] = SMALL_H[kk], hh = r(lo, hi) * 0.85
      c.smalls.push({ x: X, z: Z, y, w: hh * u[4], h: hh, uv: u, lod: R() * 0.9, tint: r(0.88, 1.05), r: 'small' })
    }
  }
}
