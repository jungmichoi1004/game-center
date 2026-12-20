// v43 길마다 다른 풍경(혜화 님: 각 길마다 나무·돌·꽃이 거의 겹치지 않게).
// 땅의 한 점이 어느 「구역」인지 정한다: 큰길은 22m 마디마다, 땅 길은 가장 가까운 길(16m 안), 그 밖은 곳·70m 칸.
// 구역마다 디자인 조합(16가지 나무 중 3 · 바위 16 중 2 · 꽃 8 중 3)을 서로 다른 조합 번호로 준다 → 어느 두 길도 같은 조합이 아니다.
import { locate } from './track'
import { LAND } from './land'
const GATE_D = 133   // course.ts 와 같은 값(서로 부르지 않게)

function segDist(X: number, Z: number, a: { X: number; Z: number }, b: { X: number; Z: number }) {
  const vx = b.X - a.X, vz = b.Z - a.Z, L2 = vx * vx + vz * vz || 1
  const t = Math.max(0, Math.min(1, ((X - a.X) * vx + (Z - a.Z) * vz) / L2))
  return Math.hypot(X - a.X - vx * t, Z - a.Z - vz * t)
}
/** 가장 가까운 땅 길 번호와 거리 */
export function nearPath(X: number, Z: number): { i: number; d: number } {
  let best = Infinity, bi = -1
  LAND.paths.forEach((p, pi) => {
    const a0 = p.pts[0], a1 = p.pts[p.pts.length - 1]
    if (Math.min(a0.X, a1.X) - 40 > X || Math.max(a0.X, a1.X) + 40 < X || Math.min(a0.Z, a1.Z) - 40 > Z || Math.max(a0.Z, a1.Z) + 40 < Z) return
    for (let i = 0; i < p.pts.length - 1; i++) { const d = segDist(X, Z, p.pts[i], p.pts[i + 1]) - p.w / 2; if (d < best) { best = d; bi = pi } }
  })
  return { i: bi, d: best }
}
/** 구역 번호: 큰길 마디 0~ · 땅 길 1000+i · 그 밖 2000+칸 */
export function regionAt(X: number, Z: number): number {
  const l = locate(X, Z)
  if (Math.abs(l.x) < 24 && l.d > -45 && l.d < GATE_D + 90) return Math.floor((l.d + 45) / 22)
  const np = nearPath(X, Z)
  if (np.i >= 0 && np.d < 16) return 1000 + np.i
  return 2000 + Math.floor((X - LAND.x0) / 70) * 11 + Math.floor((Z - LAND.z0) / 70)
}
/** 구역 순번(큰길 마디 → 땅 길 → 칸 차례로 0,1,2…): 조합 번호를 서로 다르게 고르기 위해 */
function ordinal(reg: number) { return reg < 1000 ? reg : reg < 2000 ? 13 + (reg - 1000) : 90 + (reg - 2000) }

const combos = new Map<string, number[][]>()
function allCombos(n: number, k: number): number[][] {
  const key = `${n}_${k}`; let out = combos.get(key); if (out) return out
  out = []; const cur: number[] = []
  const go = (s: number) => { if (cur.length === k) { out!.push(cur.slice()); return } for (let i = s; i < n; i++) { cur.push(i); go(i + 1); cur.pop() } }
  go(0); combos.set(key, out); return out
}
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
/** 구역의 디자인 조합(n 가지 중 k 개). 구역 순번마다 다른 조합(조합 수만큼은 하나도 겹치지 않음) */
export function palette(reg: number, n: number, k: number, salt = 0): number[] {
  const C = allCombos(n, k), N = C.length
  let step = Math.floor(N * 0.618) | 1; while (gcd(step, N) !== 1) step++
  return C[(ordinal(reg) * step + salt * 7) % N]
}
/** 위치로 고정된 0~1 값(다시 그려도 같은 그림) */
export const fix = (X: number, Z: number, s = 0) => { const v = Math.sin(X * 12.9898 + Z * 78.233 + s * 37.719) * 43758.5453; return v - Math.floor(v) }
