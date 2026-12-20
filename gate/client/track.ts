// 산길: 굽이(좌우로 돌아감)·오르막·양옆 비탈을 「걸어온 거리 d」의 함수로 정의한다.
// - 길 위의 한 점은 (d, x) 로 나타낸다. x = 길 가운데에서 오른쪽(+)/왼쪽(-)으로 떨어진 거리.
// - toWorld(d, x) 로 실제 3D 좌표를, groundAt(X, Z) 로 그 자리 땅 높이를 얻는다.
// - 굽이는 곡률을 부드러운 종 모양으로 넣어서 카메라가 꺾이지 않고 자연스럽게 돈다.
import * as THREE from 'three'
import { PATHS, type PathDef, type Turn, type Key3, type Branch } from './paths'

export const D_MIN = -40, D_MAX = 240
const STEP = 0.25
/** 길을 가로지르는 강(v7): d0~d1 사이가 물. 양옆 산을 깎아 협곡처럼 흐른다 */
const RIVER0 = { d0: 48.5, d1: 58.5, depth: 1.5, water: 0.8, half: 34, flow: 0.11 }
export const RIVER = { ...RIVER0 }
/** 나무 다리: 강보다 양쪽으로 길게, 가운데가 살짝 솟은 무지개 모양 */
const BRIDGE0 = { d0: 45, d1: 62, w: 3.2, arch: 0.5 }
export const BRIDGE = { ...BRIDGE0 }
/** v8 일주문 안(경내): 연못 가운데 돌길(양옆이 물), 돌계단, 석탑 마당 */
export const POND = { d0: 149, d1: 165, xin: 2.0, xout: 13, depth: 0.8, water: 0.45, walk: 1.75 }
export const STAIRS = { d0: 169, d1: 185, w: 3.6, step: 0.42 }
export const PLAZA = { d0: 186.5, d1: 207, half: 7.5 }
/** 길 양옆 평평한 폭(이 바깥부터 비탈) */
export const FLAT_W = 5.4

/** 일주문 안(경내)은 모든 세계가 같다 */
const IN_TURNS: Turn[] = [{ s: 146, len: 18, deg: -22 }]   // v8: 연못 가운데 돌길에서 살짝 왼쪽으로
// v8 경내: 전나무 숲길·연못가는 거의 평지 → 돌계단(약 2.4m 오름) → 석탑 마당은 평지
const IN_GRADE: [number, number][] = [[137, 0.015], [165, 0.015], [169, 0.16], [183, 0.16], [186.5, 0], [999, 0]]
// v8: 전나무 숲길은 양쪽이 살짝 솟음, 연못가는 왼쪽이 낮게 트임, 계단 양옆은 언덕, 마당은 넓게
const IN_SIDES: Key3[] = [[140, 3.5, 3.5], [149, 0, 3.5], [168, 0, 3.5], [173, 4.5, 4.5], [184, 4.5, 4.5], [191, 2, 2], [999, 2, 2]]
/** v27 세계마다 다른 바깥 길(paths.ts). setPath(n) 으로 바꾼다 */
let TURNS: Turn[] = [], GRADE: [number, number][] = [], SIDES: Key3[] = [], STEEP: Key3[] = [], FLAT: Key3[] = []
export let PATH: PathDef = PATHS[0]
export let PATH_N = 0
let BUMP = 1

const sstep = (a: number, b: number, t: number) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t) }
function keyed<T extends number[]>(keys: T[], d: number, i: number) {
  for (let k = 1; k < keys.length; k++) if (d <= keys[k][0]) {
    const a = keys[k - 1], b = keys[k]
    return a[i] + (b[i] - a[i]) * sstep(a[0], b[0], d)
  }
  return keys[keys.length - 1][i]
}
/** v27.1 절벽 오르기 구간의 기울기(높이/거리) — 구간 밖은 0 */
export function climbGrade(d: number) { for (const c of PATH.climbs ?? []) if (d > c[0] && d < c[1]) return c[2] / (c[1] - c[0]); return 0 }
/** 절벽 오르기 중인가(구간 앞뒤 조금 여유) */
export const inClimb = (d: number, pad = 0) => (PATH.climbs ?? []).some(c => d > c[0] - pad && d < c[1] + pad)
export const gradeAt = (d: number) => keyed(GRADE, d, 1) + climbGrade(d)
const flatW = (d: number, x: number) => FLAT.length ? keyed(FLAT, d, x < 0 ? 1 : 2) : FLAT_W
const steepW = (d: number, x: number) => STEEP.length ? keyed(STEEP, d, x < 0 ? 1 : 2) : 16
/** v41 갈림길 가운데(큰길에서 옆 거리) — 갈라지는 곳·다시 만나는 곳에서 부드럽게 */
export function branchCenter(b: Branch, d: number) {
  if (d <= b.d0 || d >= b.d1) return 0
  const ramp = Math.min(10, (b.d1 - b.d0) / 3)
  return b.off * sstep(b.d0, b.d0 + ramp, d) * (b.dead ? 1 : 1 - sstep(b.d1 - ramp, b.d1, d))
}
export interface Band { a: number; b: number }
/** v41 그 자리에서 걸을 수 있는 띠들(큰길 + 갈림길 + 들판). main = 큰길 반폭 */
export function walkBands(d: number, main: number): Band[] {
  const out: Band[] = [{ a: -main, b: main }]
  for (const f of PATH.fields ?? []) if (d > f.d0 && d < f.d1) {
    const e = Math.min(1, (d - f.d0) / 3, (f.d1 - d) / 3)   // 들판 앞뒤 끝은 둥글게
    out.push({ a: -Math.max(main, f.L * e), b: Math.max(main, f.R * e) })
  }
  for (const b of PATH.branches ?? []) if (d > b.d0 && d < b.d1) { const c = branchCenter(b, d); out.push({ a: c - b.w, b: c + b.w }) }
  return out
}
/** 걸을 수 있는 띠 안으로 x 를 붙잡는다(가장 가까운 띠) */
export function clampBands(d: number, x: number, main: number) {
  const bs = walkBands(d, main); let best = x, bd = Infinity
  for (const b of bs) { const c = Math.min(b.b, Math.max(b.a, x)), q = Math.abs(c - x); if (q < bd) { bd = q; best = c } }
  return best
}
/** 땅을 평평하게 두는 띠들(큰길 평평한 폭 + 갈림길·들판 둘레) */
function flatBands(d: number): Band[] {
  const out: Band[] = [{ a: -flatW(d, -1), b: flatW(d, 1) }]
  for (const f of PATH.fields ?? []) if (d > f.d0 - 2 && d < f.d1 + 2) {
    const e = Math.max(0, Math.min(1, (d - f.d0 + 2) / 4, (f.d1 + 2 - d) / 4))
    out.push({ a: -Math.max(0, (f.L + 2) * e), b: Math.max(0, (f.R + 2) * e) })
  }
  for (const b of PATH.branches ?? []) if (d > b.d0 && d < b.d1 + 2) {
    const c = d >= b.d1 ? (b.dead ? b.off : 0) : branchCenter(b, d)
    const end = b.dead ? Math.max(0, Math.min(1, (b.d1 + 2 - d) / 2)) : 1
    out.push({ a: c - (b.w + 1.4) * end, b: c + (b.w + 1.4) * end })
  }
  return out
}
/** 가장 가까운 평평한 띠까지 거리(안이면 0)와, 양쪽에 띠가 있는 틈(섬)인지 */
function bandDist(d: number, x: number) {
  const bs = flatBands(d); let dl = Infinity, dr = Infinity
  for (const b of bs) { if (x >= b.a && x <= b.b) return { dist: 0, gap: 0 }; if (b.b < x) dl = Math.min(dl, x - b.b); else dr = Math.min(dr, b.a - x) }
  return { dist: Math.min(dl, dr), gap: dl < Infinity && dr < Infinity ? dl + dr : 0 }
}
/** 그 자리에서 걸을 수 있는 옆 거리(좁은 벼랑길·동굴은 좁게). 없으면 -1 */
export function narrowAt(d: number) {
  if (inClimb(d, 0.3)) return 0.75
  for (const n of PATH.narrow ?? []) if (d > n[0] && d < n[1]) return n[2]; return -1 }
/** v41 옆 거리 x 에서 길 방향 1m 가 실제로 몇 m 인가(굽이 안쪽은 짧고 바깥쪽은 길다) */
export const metricAt = (d: number, x: number) => Math.max(0.35, 1 - x * curvature(d))
function curvature(d: number) {
  let k = 0
  for (const t of TURNS) if (d > t.s && d < t.s + t.len) k += (t.deg * Math.PI / 180) * (1 - Math.cos(2 * Math.PI * (d - t.s) / t.len)) / t.len
  return k
}

// 표 만들기(0.25m 간격)
const N = Math.round((D_MAX - D_MIN) / STEP) + 1
const TX = new Float64Array(N), TZ = new Float64Array(N), TY = new Float64Array(N), TH = new Float64Array(N)
function buildTables() {
  let x = 0, z = -D_MIN, y = 0, th = 0
  for (let i = 0; i < N; i++) {
    const d = D_MIN + i * STEP
    TX[i] = x; TZ[i] = z; TY[i] = y; TH[i] = th
    const dm = d + STEP / 2
    th += curvature(dm) * STEP
    x += Math.sin(th) * STEP; z -= Math.cos(th) * STEP; y += gradeAt(dm) * STEP
  }
  const i0 = Math.round(-D_MIN / STEP), y0 = TY[i0]
  for (let i = 0; i < N; i++) TY[i] -= y0
}
/** v27 세계 n(1부터)의 길로 바꾼다. 장면(World)은 이 다음에 새로 만들어야 한다 */
export function setPath(n: number) {
  const p = PATHS[Math.max(0, Math.min(PATHS.length - 1, n - 1))]
  PATH = p; PATH_N = n
  TURNS = [...p.turns, ...IN_TURNS]
  GRADE = [...p.grade, ...IN_GRADE]
  SIDES = [...p.sides, ...IN_SIDES]
  STEEP = p.steep ? [...p.steep, [133, 16, 16]] : []
  FLAT = p.flat ? [...p.flat, [133, FLAT_W, FLAT_W]] : []
  BUMP = p.bumps ?? 1
  Object.assign(RIVER, RIVER0, p.river ?? {})
  Object.assign(BRIDGE, BRIDGE0, p.bridge ?? {})
  // 징검다리·언 강은 다리 대신 강 폭만큼(흙길을 비우는 구간으로도 쓴다)
  if (p.crossing !== 'bridge') { BRIDGE.d0 = RIVER.d0 - 1.4; BRIDGE.d1 = RIVER.d1 + 1.4 }
  // 징검돌은 물 위로 한 뼘쯤만 나오게
  if (p.crossing === 'stones' || p.crossing === 'lotus') RIVER.water = Math.min(RIVER.water, p.crossing === 'lotus' ? 0.06 : 0.12)
  buildTables()
}
setPath(1)

export interface Frame { x: number; z: number; y: number; th: number }
/** 길 가운데 점(d)의 위치·높이·방향(th: 0 = -z 방향, + 오른쪽으로 돈 각도) */
export function frame(d: number): Frame {
  const f = (d - D_MIN) / STEP
  if (f <= 0) return { x: TX[0] + Math.sin(TH[0]) * (d - D_MIN), z: TZ[0] - Math.cos(TH[0]) * (d - D_MIN), y: TY[0], th: TH[0] }
  if (f >= N - 1) { const e = d - D_MAX; return { x: TX[N - 1] + Math.sin(TH[N - 1]) * e, z: TZ[N - 1] - Math.cos(TH[N - 1]) * e, y: TY[N - 1], th: TH[N - 1] } }
  const i = Math.floor(f), t = f - i
  return { x: TX[i] + (TX[i + 1] - TX[i]) * t, z: TZ[i] + (TZ[i + 1] - TZ[i]) * t, y: TY[i] + (TY[i + 1] - TY[i]) * t, th: TH[i] + (TH[i + 1] - TH[i]) * t }
}
export const heightAt = (d: number) => frame(d).y
/** 다리 위 솟음(다리 밖은 0) */
export const archAt = (d: number) => d <= BRIDGE.d0 || d >= BRIDGE.d1 ? 0 : BRIDGE.arch * Math.sin(Math.PI * (d - BRIDGE.d0) / (BRIDGE.d1 - BRIDGE.d0))
export const onBridge = (d: number) => PATH.crossing === 'bridge' && d > BRIDGE.d0 && d < BRIDGE.d1
/** v27 징검다리 돌 자리(길 방향 간격 STONE_GAP) */
export const STONE_GAP = 0.82
export const STONE_TOP = 0.16
export const onStones = (d: number) => (PATH.crossing === 'stones' || PATH.crossing === 'lotus') && d > RIVER.d0 - 1.2 && d < RIVER.d1 + 1.2
/** v31 탈것(원본 지시서 §8 「뗏목 타기」「학을 타고 하늘 이동」): 그 구간이면 'raft' | 'crane' */
export function rideAt(d: number): 'raft' | 'crane' | null {
  const c = PATH.crossing
  if (c === 'raft') return d > RIVER.d0 - 0.6 && d < RIVER.d1 + 0.6 ? 'raft' : null
  if (c === 'crane') return d > BRIDGE.d0 && d < BRIDGE.d1 ? 'crane' : null
  return null
}
/** 뗏목 바닥 높이(물 위) · 학 등 위 높이(하늘로 솟았다 내려앉음) — 길 높이에서 더할 값 */
export const RAFT_TOP = 0.3
export const CRANE_UP = 3.2
function rideLift(d: number) {
  const c = PATH.crossing
  if (c === 'raft') {
    const k = sstep(RIVER.d0 - 1.6, RIVER.d0 - 0.2, d) * (1 - sstep(RIVER.d1 + 0.2, RIVER.d1 + 1.6, d))
    return k * (RAFT_TOP - RIVER.water)
  }
  if (c === 'crane' && d > BRIDGE.d0 && d < BRIDGE.d1) {
    const t = (d - BRIDGE.d0) / (BRIDGE.d1 - BRIDGE.d0)
    return CRANE_UP * Math.sin(Math.PI * t) ** 0.8 + 0.55 * sstep(0, 0.08, t) * (1 - sstep(0.92, 1, t))
  }
  return 0
}
/** 수행자가 밟는 높이(땅 또는 다리 널판·징검돌 위). 징검돌은 돌마다 살짝 올라섰다 내려온다 */
export const walkY = (d: number) => heightAt(d) + rideLift(d) + (onBridge(d) ? archAt(d) + 0.07
  : onStones(d) ? STONE_TOP * sstep(RIVER.d0 - 1.2, RIVER.d0 - 0.4, d) * (1 - sstep(RIVER.d1 + 0.4, RIVER.d1 + 1.2, d)) * (0.75 + 0.25 * Math.abs(Math.cos(Math.PI * (d - RIVER.d0) / STONE_GAP))) : 0)
/** 강바닥이 파인 정도(0~1) */
export const riverMask = (d: number) => sstep(RIVER.d0 - 1.6, RIVER.d0 + 0.8, d) * (1 - sstep(RIVER.d1 - 0.8, RIVER.d1 + 1.6, d))
export const riverDist = (d: number) => Math.max(0, RIVER.d0 - d, d - RIVER.d1)
/** 연못이 파인 정도(0~1): 길 양옆(가운데 돌길은 그대로) */
export const pondMask = (d: number, x: number) => { const a = Math.abs(x)
  return sstep(POND.d0 - 1, POND.d0 + 1.5, d) * (1 - sstep(POND.d1 - 1.5, POND.d1 + 1, d)) * sstep(POND.xin, POND.xin + 1.0, a) * (1 - sstep(POND.xout - 3, POND.xout, a)) }
export const pondDist = (d: number) => Math.max(0, POND.d0 - d, d - POND.d1)
/** (d, x) → 실제 좌표(X, Z). 오른쪽 방향 = (cos th, sin th) */
export function toWorld(d: number, x: number) {
  const f = frame(d)
  return { X: f.x + Math.cos(f.th) * x, Z: f.z + Math.sin(f.th) * x, f }
}

/** 실제 좌표에서 가장 가까운 길 위치(d)와 옆 거리(x) */
export function locate(X: number, Z: number) {
  let best = 0, bd = Infinity
  for (let i = 0; i < N; i += 8) { const dx = X - TX[i], dz = Z - TZ[i], q = dx * dx + dz * dz; if (q < bd) { bd = q; best = i } }
  const lo = Math.max(0, best - 10), hi = Math.min(N - 1, best + 10)
  for (let i = lo; i <= hi; i++) { const dx = X - TX[i], dz = Z - TZ[i], q = dx * dx + dz * dz; if (q < bd) { bd = q; best = i } }
  const th = TH[best], dx = X - TX[best], dz = Z - TZ[best]
  // v45 길 양 끝 너머(넓은 땅의 먼 곳·건물)는 자르지 않고 그대로 늘인다 → toWorld 로 정확히 되돌아온다
  //  (전에는 잘려서 길벗 자리가 수십 m 어긋나 같은 건물 안에서도 서로 안 보였다)
  const a0 = dx * Math.sin(th) - dz * Math.cos(th)
  const along = best === 0 ? Math.min(STEP, a0) : best === N - 1 ? Math.max(-STEP, a0) : Math.max(-STEP, Math.min(STEP, a0))
  let d = D_MIN + best * STEP + along, x = dx * Math.cos(th) + dz * Math.sin(th)
  // v45 몇 번 다듬어 toWorld(d, x) 가 이 점으로 정확히 돌아오게(멀리 떨어진 점도)
  let p = toWorld(d, x), e2 = (X - p.X) ** 2 + (Z - p.Z) ** 2
  for (let k = 0, s = 1; k < 8 && e2 > 1e-4; k++) {
    const ex = X - p.X, ez = Z - p.Z, t = p.f.th
    const d2 = d + s * (ex * Math.sin(t) - ez * Math.cos(t)), x2 = x + s * (ex * Math.cos(t) + ez * Math.sin(t))
    const q = toWorld(d2, x2), f2 = (X - q.X) ** 2 + (Z - q.Z) ** 2
    if (f2 < e2) { d = d2; x = x2; p = q; e2 = f2 } else s *= 0.5   // 나빠지면 덜 움직인다
  }
  return { d, x }
}

/** 옆 비탈: 평평한 폭 바깥으로 산이 솟거나 골짜기로 내려간다 */
export { flatW }
/** v41 넓은 땅 높이(land.ts 가 걸어 둔다) */
let landHook: ((X: number, Z: number) => number) | null = null
export function setLandHook(f: ((X: number, Z: number) => number) | null) { landHook = f }
export function sideProfile(d: number, x: number) {
  const { dist, gap } = bandDist(d, x)
  if (dist <= 0) return 0
  // v41 큰길과 갈림길 사이(섬): 나무가 자라는 낮은 둔덕
  if (gap > 0) return Math.min(2.4, gap * 0.22) * sstep(0, Math.min(3, gap / 2), dist)
  const h = keyed(SIDES, d, x < 0 ? 1 : 2), tw = steepW(d, x)
  return h * sstep(0, tw, dist) + Math.max(0, dist - tw) * 0.18 * Math.sign(h)
}
/** v41 큰길이 아닌 갈림길·들판 띠 안(+여유 m)인가 — 나무·바위를 비운다 */
export function inExtra(d: number, x: number, pad = 0.6) {
  for (const f of PATH.fields ?? []) if (d > f.d0 - pad && d < f.d1 + pad && x > -f.L - pad && x < f.R + pad && (x < -2.2 || x > 2.2)) return true
  for (const b of PATH.branches ?? []) if (d > b.d0 && d < b.d1 + (b.dead ? 2 : 0)) { const c = d >= b.d1 ? b.off : branchCenter(b, d); if (Math.abs(x - c) < b.w + pad + 0.4) return true }
  return false
}
/** v41 땅 높이 계산용: 평평한 띠 밖으로 얼마나 나갔나 */
export const outsideFlat = (d: number, x: number) => bandDist(d, x).dist
const bumps = (X: number, Z: number) => 0.55 * Math.sin(X * 0.21 + 1.3) * Math.sin(Z * 0.17 + 0.4) + 0.35 * Math.sin(X * 0.07 - Z * 0.11 + 2.1)
/** 길 위치 (d, x) 기준 땅 높이 */
function groundFrom(d: number, x: number, X: number, Z: number) {
  const hy = heightAt(d), bp = bumps(X, Z)
  let base = hy + sideProfile(d, x) + bp * BUMP * sstep(0, 5, outsideFlat(d, x))
  // v41 넓은 땅: 큰길 옆 비탈 바깥은 세계 땅(언덕·곳)의 높이로 부드럽게 이어진다
  if (landHook) {
    const R0 = flatW(d, x) + steepW(d, x), w = sstep(R0 + 2, R0 + 20, Math.abs(x)) * (d < D_MIN + 10 ? sstep(D_MIN - 30, D_MIN + 10, d) : 1)
    if (w > 0) base += (landHook(X, Z) - base) * w   // 넓은 땅의 실제 높이(매끈한 바탕 + 언덕)
  }
  const m = riverMask(d) * (1 - sstep(RIVER.half - 6, RIVER.half, Math.abs(x)))
  const g = m > 0 ? base + (Math.min(base, hy - RIVER.depth + bp * 0.12) - base) * m : base   // v27 강은 땅을 파기만 한다(낭떠러지를 메우지 않음)
  const pm = pondMask(d, x)
  return pm > 0 ? g + (hy - POND.depth - g) * pm : g
}
/** v50 이 자리 땅 높이가 넓은 땅 높이(landHook)만으로 정해지는가 — 큰길 비탈·강·굽이 건너편 길과 섞이면 높이가 뚝 끊길 수 있다 */
export function pureLand(X: number, Z: number) {
  const pure = (d: number, x: number) => {
    if (d < D_MIN + 10) return false
    const R0 = flatW(d, x) + steepW(d, x)
    if (Math.abs(x) < R0 + 20) return false
    if (riverMask(d) > 0 && Math.abs(x) < RIVER.half) return false
    return pondMask(d, x) <= 0
  }
  const { d, x } = locate(X, Z)
  if (!pure(d, x)) return false
  const l2 = locate2(X, Z)
  if (l2.b2 < 0 || l2.r2 - l2.r1 > 14) return true
  const th = TH[l2.b2], dx = X - TX[l2.b2], dz = Z - TZ[l2.b2]
  return pure(D_MIN + l2.b2 * STEP, dx * Math.cos(th) + dz * Math.sin(th))
}
/** v27 가장 가까운 길 구간과, 길을 따라 멀리 떨어진 다른 구간(굽이 건너편) 중 가장 가까운 곳 */
function locate2(X: number, Z: number) {
  let b1 = 0, q1 = Infinity
  for (let i = 0; i < N; i += 8) { const dx = X - TX[i], dz = Z - TZ[i], q = dx * dx + dz * dz; if (q < q1) { q1 = q; b1 = i } }
  let b2 = -1, q2 = Infinity
  for (let i = 0; i < N; i += 8) { if (Math.abs(i - b1) < 80) continue; const dx = X - TX[i], dz = Z - TZ[i], q = dx * dx + dz * dz; if (q < q2) { q2 = q; b2 = i } }
  return { r1: Math.sqrt(q1), r2: Math.sqrt(q2), b2 }
}
/** 그 자리 땅 높이(지형 격자와 나무·풀 배치가 같은 값을 쓴다).
 *  v27: 굽이 건너편 구간과 높이가 크게 다르면(벼랑·언덕) 두 구간의 경계에서 땅이 뚝 끊겨 판자 같은 벽이 생긴다 →
 *  두 구간까지 거리가 비슷한 곳에서는 두 높이를 부드럽게 섞는다 */
let padHook: ((X: number, Z: number, g: number) => number) | null = null
/** v47.13 건물 자리 고르기(땅을 깎고 메워 건물 기단 높이로) */
export function setPadHook(f: ((X: number, Z: number, g: number) => number) | null) { padHook = f }
export function groundAt(X: number, Z: number) {
  const g = groundRaw(X, Z)
  if (!padHook) return g
  const { d, x } = locate(X, Z)
  const w = sstep(0.5, 3.5, bandDist(d, x).dist)   // 큰길·갈림길 바닥은 건드리지 않는다
  return w > 0 ? g + (padHook(X, Z, g) - g) * w : g
}
function groundRaw(X: number, Z: number) {
  const { d, x } = locate(X, Z)
  const g1 = groundFrom(d, x, X, Z)
  if (Math.abs(x) < 8) return g1
  const l2 = locate2(X, Z)
  if (l2.b2 < 0 || l2.r2 - l2.r1 > 14) return g1
  const th = TH[l2.b2], dx = X - TX[l2.b2], dz = Z - TZ[l2.b2]
  const d2 = D_MIN + l2.b2 * STEP, x2 = dx * Math.cos(th) + dz * Math.sin(th)
  const g2 = groundFrom(d2, x2, X, Z)
  const w = 0.5 * (1 - sstep(0, 14, l2.r2 - l2.r1))
  return g1 + (g2 - g1) * w
}

/** 지형 격자(길 주변 전체). 풀 그림은 실제 좌표 기준으로 반복해서 굽이에서도 늘어나지 않게 한다 */
export interface LandSplat { x0: number; z0: number; size: number; mask: THREE.Texture; tex: THREE.Texture; tile: number; /** v41.2 길마다 다른 바닥 2~4번째(mask G 채널로 고른다) */ tex2?: THREE.Texture[]; /** v47.14 길 테두리 어둡게(0~1) */ rim?: number }
export function buildTerrain(tex: THREE.Texture, cell = 3, margin = 62, rockTex?: THREE.Texture, tile?: number, splat?: LandSplat) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < N; i += 8) { x0 = Math.min(x0, TX[i]); x1 = Math.max(x1, TX[i]); z0 = Math.min(z0, TZ[i]); z1 = Math.max(z1, TZ[i]) }
  x0 -= margin; x1 += margin; z0 -= margin; z1 += margin
  // v41 넓은 땅: 땅 전체(약 500m)를 덮는다
  if (splat) { x0 = Math.min(x0, splat.x0); z0 = Math.min(z0, splat.z0); x1 = Math.max(x1, splat.x0 + splat.size); z1 = Math.max(z1, splat.z0 + splat.size) }
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2)
  const rock = new Float32Array(nx * nz), ruv = new Float32Array(nx * nz * 2)
  const TW = tile ?? 2.93, TL = tile ?? 8.25     // 풀 그림 한 장의 실제 크기(m). v27 세계 땅 무늬는 정사각
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const X = x0 + i * cell, Z = z0 + j * cell, k = j * nx + i
    // 길 바로 밑은 아주 조금 낮춰서 흙길 띠가 깜빡이지 않게
    const { d, x } = locate(X, Z)
    pos[k * 3] = X; pos[k * 3 + 1] = groundAt(X, Z) - (outsideFlat(d, x) <= 0 ? 0.04 : 0); pos[k * 3 + 2] = Z
    uv[k * 2] = X / TW; uv[k * 2 + 1] = -Z / TL
    ruv[k * 2] = (d + x) / 4.2; ruv[k * 2 + 1] = pos[k * 3 + 1] / 4.2
  }
  // v27 가파른 곳(절벽·동굴 벽·돌담)은 바위 무늬로: 이웃 칸과의 높이 차로 기울기를 잰다
  if (rockTex) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, y = (a: number, b: number) => pos[((Math.min(nz - 1, Math.max(0, b))) * nx + Math.min(nx - 1, Math.max(0, a))) * 3 + 1]
    const gx = (y(i + 1, j) - y(i - 1, j)) / (2 * cell), gz = (y(i, j + 1) - y(i, j - 1)) / (2 * cell)
    rock[k] = sstep(0.55, 1.15, Math.hypot(gx, gz))
  }
  const idx: number[] = []
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, e = c + 1
    idx.push(a, c, b, b, c, e)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  const mat = new THREE.MeshBasicMaterial({ map: tex })
  if (rockTex) {
    const sp = splat
    g.setAttribute('rock', new THREE.BufferAttribute(rock, 1))
    g.setAttribute('ruv', new THREE.BufferAttribute(ruv, 2))
    mat.onBeforeCompile = sh => {
      sh.uniforms.rockMap = { value: rockTex }
      // v41 땅 길 그물: 길 자리 그림(mask)에 따라 길 바닥 그림을 섞는다
      sh.uniforms.pathMask = { value: sp?.mask ?? null }; sh.uniforms.pathTex = { value: sp?.tex ?? null }
      for (let k = 0; k < 3; k++) sh.uniforms['pathTex' + (k + 1)] = { value: sp?.tex2?.[k] ?? sp?.tex ?? null }
      sh.uniforms.rimK = { value: sp?.rim ?? 1 }; sh.uniforms.landBox = { value: new THREE.Vector4(sp?.x0 ?? 0, sp?.z0 ?? 0, sp?.size ?? 1, sp?.tile ?? 3) }
      sh.vertexShader = 'attribute float rock;\nattribute vec2 ruv;\nvarying float vRock;\nvarying vec2 vRuv;\nvarying vec2 vXZ;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vRock = rock; vRuv = ruv; vXZ = position.xz;')
      sh.fragmentShader = 'uniform sampler2D rockMap;\nuniform float rimK;\nuniform sampler2D pathMask;\nuniform sampler2D pathTex;\nuniform sampler2D pathTex1;\nuniform sampler2D pathTex2;\nuniform sampler2D pathTex3;\nuniform vec4 landBox;\nvarying float vRock;\nvarying vec2 vRuv;\nvarying vec2 vXZ;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(rockMap, vRuv).rgb, vRock);' +
        (sp ? '\n { vec2 lu = (vXZ - landBox.xy) / landBox.z; vec2 mu = vec2(lu.x, 1.0 - lu.y); vec4 mk = texture2D(pathMask, mu); float pm = mk.r; vec2 pu = vXZ / landBox.w; vec2 jt = (textureLod(pathTex, pu * 0.31 + 0.17, 5.0).rg - textureLod(pathTex, pu * 0.31 + 0.17, 7.0).rg) * 3.0 + (textureLod(pathTex, pu * 0.9 + 0.41, 4.0).gb - textureLod(pathTex, pu * 0.9 + 0.41, 7.0).gb) * 2.0; mk.g = textureLod(pathMask, (floor(mu * 2048.0 + jt * 2.2) + 0.5) / 2048.0, 0.0).g; vec3 pc = mk.g < 0.17 ? texture2D(pathTex, pu).rgb : mk.g < 0.5 ? texture2D(pathTex1, pu).rgb : mk.g < 0.83 ? texture2D(pathTex2, pu).rgb : texture2D(pathTex3, pu).rgb; float nz = (dot(pc, vec3(0.333)) - 0.45) * 0.4 + (texture2D(pathTex, pu * 0.23 + 0.31).r - 0.45) * 0.25; float fill = smoothstep(0.5, 0.64, pm + nz); float rim = smoothstep(0.1, 0.42, pm + nz) * (1.0 - fill); rim *= rimK; vec3 gr = diffuseColor.rgb * (1.0 - 0.34 * rim); gr = mix(gr, gr * vec3(1.05, 0.86, 0.66), rim * 0.55); vec3 pth = pc * (0.8 + 0.28 * smoothstep(0.74, 1.0, pm)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(gr, pth, fill), 1.0 - vRock); }' : ''))
    }
    mat.customProgramCacheKey = () => sp ? 'terrain-rock-land' : 'terrain-rock'
  }
  return new THREE.Mesh(g, mat)
}

/** 길을 따라 휘는 띠(흙길·물·물가). uv 는 0~1(가로 xa→xb, 세로 d0→d1) */
export function ribbon(d0: number, d1: number, xa: number | ((d: number) => number), xb: number | ((d: number) => number), lift: number | ((d: number) => number), step = 1, vLen = 0) {
  const rows = Math.ceil((d1 - d0) / step) + 1
  const pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2)
  for (let r = 0; r < rows; r++) {
    const d = Math.min(d1, d0 + r * step), f = frame(d)
    const c = Math.cos(f.th), s = Math.sin(f.th), v = vLen ? (d - d0) / vLen : (d - d0) / (d1 - d0)
    const ly = typeof lift === 'number' ? lift : lift(d)
    for (let k = 0; k < 2; k++) {
      const xv = k ? xb : xa, x = typeof xv === 'number' ? xv : xv(d), o = (r * 2 + k)
      pos[o * 3] = f.x + c * x; pos[o * 3 + 1] = f.y + ly; pos[o * 3 + 2] = f.z + s * x
      uv[o * 2] = k; uv[o * 2 + 1] = v
    }
  }
  const idx: number[] = []
  for (let r = 0; r < rows - 1; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }   // 위에서 볼 때 반시계(앞면)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** 길을 따라 세운 벽 띠(다리 난간·옆판). x = 옆 거리, y0·y1 = 길 높이에서 아래·위(d 의 함수 가능), u = 길이(m) */
export function wallStrip(d0: number, d1: number, x: number, y0: (d: number) => number, y1: (d: number) => number, step = 0.5) {
  const rows = Math.ceil((d1 - d0) / step) + 1
  const pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2)
  for (let r = 0; r < rows; r++) {
    const d = Math.min(d1, d0 + r * step), f = frame(d)
    const X = f.x + Math.cos(f.th) * x, Z = f.z + Math.sin(f.th) * x
    for (let k = 0; k < 2; k++) {
      const o = r * 2 + k
      pos[o * 3] = X; pos[o * 3 + 1] = f.y + (k ? y1(d) : y0(d)); pos[o * 3 + 2] = Z
      uv[o * 2] = d - d0; uv[o * 2 + 1] = k
    }
  }
  const idx: number[] = []
  for (let r = 0; r < rows - 1; r++) { const a = r * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
