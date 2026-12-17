// 산길: 굽이(좌우로 돌아감)·오르막·양옆 비탈을 「걸어온 거리 d」의 함수로 정의한다.
// - 길 위의 한 점은 (d, x) 로 나타낸다. x = 길 가운데에서 오른쪽(+)/왼쪽(-)으로 떨어진 거리.
// - toWorld(d, x) 로 실제 3D 좌표를, groundAt(X, Z) 로 그 자리 땅 높이를 얻는다.
// - 굽이는 곡률을 부드러운 종 모양으로 넣어서 카메라가 꺾이지 않고 자연스럽게 돈다.
import * as THREE from 'three'

export const D_MIN = -40, D_MAX = 240
const STEP = 0.25
/** 길을 가로지르는 강(v7): d0~d1 사이가 물. 양옆 산을 깎아 협곡처럼 흐른다 */
export const RIVER = { d0: 48.5, d1: 58.5, depth: 1.5, water: 0.8, half: 34 }
/** 나무 다리: 강보다 양쪽으로 길게, 가운데가 살짝 솟은 무지개 모양 */
export const BRIDGE = { d0: 45, d1: 62, w: 3.2, arch: 0.5 }
/** v8 일주문 안(경내): 연못 가운데 돌길(양옆이 물), 돌계단, 석탑 마당 */
export const POND = { d0: 149, d1: 165, xin: 2.0, xout: 13, depth: 0.8, water: 0.45, walk: 1.75 }
export const STAIRS = { d0: 169, d1: 185, w: 3.6, step: 0.42 }
export const PLAZA = { d0: 186.5, d1: 207, half: 7.5 }
/** 길 양옆 평평한 폭(이 바깥부터 비탈) */
export const FLAT_W = 5.4

/** 굽이: s 에서 시작해 len 동안 deg 만큼 돈다(+ 오른쪽, - 왼쪽) */
const TURNS = [
  { s: 12, len: 14, deg: -34 },   // 벚꽃길 들머리: 왼쪽으로
  { s: 27, len: 12, deg: 42 },    // 벚꽃 사이로 오른쪽
  { s: 39, len: 6, deg: 14 },     // 계곡 들머리(다리 앞뒤 46~62m 는 곧게)
  { s: 66, len: 20, deg: -64 },   // 대나무 숲 안에서 크게 왼쪽(앞이 가려졌다가 열림)
  { s: 88, len: 10, deg: 12 },    // 쉼터
  { s: 99, len: 12, deg: 32 },    // 모퉁이를 돌면 언덕 위 일주문이 나타남
  { s: 146, len: 18, deg: -22 },  // v8: 연못 가운데 돌길에서 살짝 왼쪽으로
]
/** 오르막 기울기(높이/거리) — 사이는 부드럽게 이어짐 */
const GRADE: [number, number][] = [
  [-40, 0], [0, 0.02], [14, 0.05], [40, 0.02], [44, 0], [63, 0], [67, 0.07], [86, 0.09], [90, 0.01], [102, 0.02], [108, 0.12], [126, 0.12], [131, 0],
  // v8 경내: 전나무 숲길·연못가는 거의 평지 → 돌계단(약 2.4m 오름) → 석탑 마당은 평지
  [137, 0.015], [165, 0.015], [169, 0.16], [183, 0.16], [186.5, 0], [999, 0],
]
/** 양옆 비탈 높이 [d, 왼쪽, 오른쪽] (+ 솟은 산, - 내려가는 골짜기) */
const SIDES: [number, number, number][] = [
  [-40, 1.5, 1.5], [12, 1.5, 1.5], [20, -1.5, 4.5], [36, -1.5, 4.5], [45, 3, 5], [62, 3, 5],
  [70, 5.5, 3.5], [86, 5.5, 3.5], [92, 1, 2], [102, 1, 2], [111, 6.5, 6.5], [132, 6.5, 6.5],
  // v8: 전나무 숲길은 양쪽이 살짝 솟음, 연못가는 왼쪽이 낮게 트임, 계단 양옆은 언덕, 마당은 넓게
  [140, 3.5, 3.5], [149, 0, 3.5], [168, 0, 3.5], [173, 4.5, 4.5], [184, 4.5, 4.5], [191, 2, 2], [999, 2, 2],
]

const sstep = (a: number, b: number, t: number) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t) }
function keyed<T extends number[]>(keys: T[], d: number, i: number) {
  for (let k = 1; k < keys.length; k++) if (d <= keys[k][0]) {
    const a = keys[k - 1], b = keys[k]
    return a[i] + (b[i] - a[i]) * sstep(a[0], b[0], d)
  }
  return keys[keys.length - 1][i]
}
export const gradeAt = (d: number) => keyed(GRADE, d, 1)
function curvature(d: number) {
  let k = 0
  for (const t of TURNS) if (d > t.s && d < t.s + t.len) k += (t.deg * Math.PI / 180) * (1 - Math.cos(2 * Math.PI * (d - t.s) / t.len)) / t.len
  return k
}

// 표 만들기(0.25m 간격)
const N = Math.round((D_MAX - D_MIN) / STEP) + 1
const TX = new Float64Array(N), TZ = new Float64Array(N), TY = new Float64Array(N), TH = new Float64Array(N)
{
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
export const onBridge = (d: number) => d > BRIDGE.d0 && d < BRIDGE.d1
/** 수행자가 밟는 높이(땅 또는 다리 널판 위) */
export const walkY = (d: number) => heightAt(d) + (onBridge(d) ? archAt(d) + 0.07 : 0)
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
  const along = Math.max(-STEP, Math.min(STEP, dx * Math.sin(th) - dz * Math.cos(th)))
  return { d: D_MIN + best * STEP + along, x: dx * Math.cos(th) + dz * Math.sin(th) }
}

/** 옆 비탈: 평평한 폭 바깥으로 산이 솟거나 골짜기로 내려간다 */
export function sideProfile(d: number, x: number) {
  const a = Math.abs(x)
  if (a <= FLAT_W) return 0
  const h = keyed(SIDES, d, x < 0 ? 1 : 2)
  return h * sstep(FLAT_W, FLAT_W + 16, a) + Math.max(0, a - FLAT_W - 16) * 0.18 * Math.sign(h)
}
const bumps = (X: number, Z: number) => 0.55 * Math.sin(X * 0.21 + 1.3) * Math.sin(Z * 0.17 + 0.4) + 0.35 * Math.sin(X * 0.07 - Z * 0.11 + 2.1)
/** 그 자리 땅 높이(지형 격자와 나무·풀 배치가 같은 값을 쓴다) */
export function groundAt(X: number, Z: number) {
  const { d, x } = locate(X, Z)
  const hy = heightAt(d), bp = bumps(X, Z)
  const base = hy + sideProfile(d, x) + bp * sstep(FLAT_W, FLAT_W + 5, Math.abs(x))
  const m = riverMask(d) * (1 - sstep(RIVER.half - 6, RIVER.half, Math.abs(x)))
  const g = m > 0 ? base + (hy - RIVER.depth + bp * 0.12 - base) * m : base
  const pm = pondMask(d, x)
  return pm > 0 ? g + (hy - POND.depth - g) * pm : g
}

/** 지형 격자(길 주변 전체). 풀 그림은 실제 좌표 기준으로 반복해서 굽이에서도 늘어나지 않게 한다 */
export function buildTerrain(tex: THREE.Texture, cell = 3, margin = 62) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < N; i += 8) { x0 = Math.min(x0, TX[i]); x1 = Math.max(x1, TX[i]); z0 = Math.min(z0, TZ[i]); z1 = Math.max(z1, TZ[i]) }
  x0 -= margin; x1 += margin; z0 -= margin; z1 += margin
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2)
  const TW = 2.93, TL = 8.25                     // 풀 그림 한 장의 실제 크기(m)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const X = x0 + i * cell, Z = z0 + j * cell, k = j * nx + i
    // 길 바로 밑은 아주 조금 낮춰서 흙길 띠가 깜빡이지 않게
    const { x } = locate(X, Z)
    pos[k * 3] = X; pos[k * 3 + 1] = groundAt(X, Z) - (Math.abs(x) < FLAT_W ? 0.04 : 0); pos[k * 3 + 2] = Z
    uv[k * 2] = X / TW; uv[k * 2 + 1] = -Z / TL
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
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex }))
}

/** 길을 따라 휘는 띠(흙길·물·물가). uv 는 0~1(가로 xa→xb, 세로 d0→d1) */
export function ribbon(d0: number, d1: number, xa: number, xb: number, lift: number | ((d: number) => number), step = 1) {
  const rows = Math.ceil((d1 - d0) / step) + 1
  const pos = new Float32Array(rows * 2 * 3), uv = new Float32Array(rows * 2 * 2)
  for (let r = 0; r < rows; r++) {
    const d = Math.min(d1, d0 + r * step), f = frame(d)
    const c = Math.cos(f.th), s = Math.sin(f.th), v = (d - d0) / (d1 - d0)
    const ly = typeof lift === 'number' ? lift : lift(d)
    for (let k = 0; k < 2; k++) {
      const x = k ? xb : xa, o = (r * 2 + k)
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
