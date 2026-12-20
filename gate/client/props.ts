// v47.5 세계마다 다른 소품(ChatGPT → propN.webp · propart.json: 칸마다 [u0,v0,u1,v1,가로세로비]).
// 혜화 님 「소품 등을 더 추가하세요 · 너무 조잡해요 · 정말 게임처럼」 — 건물 둘레·곳(마을·장터…) 마당·오솔길 가에
// 그 세계다운 살림살이(장독대·평상·물레방아·북·향로…)를 놓는다. 같은 건물 둘레에는 같은 소품이 겹치지 않는다.
import type { BB } from './billboard'
import { landPathDist, inPond, bldAt, GATE_D, type Land } from './land'
import { locate } from './track'

/** 세계마다 소품 8가지의 키(m). 순서는 그림 칸 순서 */
export const PROP_H: Record<number, number[]> = {
  1: [1.1, 0.9, 2.4, 3.4, 2.0, 1.6, 1.6, 1.2],   // 장독대 평상 장승 솟대 짚가리 지게 우물 벌통
  2: [3.2, 0.9, 1.5, 0.8, 1.3, 1.1, 0.9, 1.5],   // 물레방아 통발 대나무 물길 빨래터 돌탑 말뚝 평상 석등
  3: [1.1, 1.2, 2.0, 0.9, 1.7, 1.6, 2.2, 0.9],   // 연꽃 독 부두 말뚝 그물 틀 벤치 귀부 갈대 등롱 나룻배
  4: [1.2, 1.2, 2.4, 1.6, 2.2, 1.9, 1.2, 1.3],   // 짐 물항아리 차양 돌무더기 우물 양탄자 선인장 화분 불두
  5: [1.1, 0.9, 1.3, 1.4, 2.2, 1.0, 1.9, 2.6],   // 촛불 제단 버섯 광석 수레 돌부처 수정등 향로 석순 사다리
  6: [3.2, 1.7, 1.1, 1.5, 0.8, 1.2, 1.6, 0.9],   // 오색 깃발 약초 채반 산신 제단 지게 통나무 의자 장작 돌기둥 물확
  7: [3.0, 0.8, 1.7, 0.9, 1.0, 1.7, 1.1, 1.6],   // 기도 깃발 주전자 화로 담요 틀 연꽃 돌 맷돌 마니차 바구니 작은 사당
  8: [1.3, 1.0, 1.3, 2.4, 0.9, 1.4, 0.8, 1.3],   // 매화 분재 수반 해시계 등나무 그늘 화분 대울타리 돌다리 석등
  9: [2.3, 3.2, 1.7, 1.6, 2.0, 1.3, 1.2, 1.1],   // 북 깃발 과녁 해태 횃불 화로 나무통 말뚝 가마니
  10: [1.3, 1.8, 1.3, 1.0, 2.6, 1.9, 2.6, 1.4],  // 구름 연꽃대 등 향로 옥 거북 하늘 종 학 구름 무지개 문 별 수정
}

export interface PropSpot { X: number; Z: number; k: number }

/** 소품 자리 고르기(그림이 없어도 자리는 같다: 막힘 판정에 쓴다) */
export function propSpots(L: Land): PropSpot[] {
  if (!L.n) return []
  let s = 9100 + L.n * 131
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const out: PropSpot[] = []
  const ok = (X: number, Z: number, pad = 1.5) => {
    if (inPond(X, Z) || bldAt(X, Z, 0.9)) return false
    if (L.ara && Math.hypot(X - L.ara.X, Z - L.ara.Z) < L.ara.r + 4) return false   // v49 찐빵집 마당은 따로 꾸민다
    if (landPathDist(X, Z) < pad) return false
    const l = locate(X, Z)
    if (Math.abs(l.x) < 5 && l.d > -45 && l.d < GATE_D + 90) return false        // 큰길 위·바로 옆은 비운다
    for (const o of out) if (Math.hypot(o.X - X, o.Z - Z) < 2.2) return false
    return true
  }
  const pickK = (used: Set<number>) => { for (let t = 0; t < 12; t++) { const k = Math.floor(R() * 8); if (!used.has(k)) { used.add(k); return k } } return Math.floor(R() * 8) }
  // 1) 건물 둘레: 앞 양 귀퉁이·옆·뒤 중 2~3곳(문 앞 통로는 비움)
  for (const b of L.blds) {
    if (b.kind === 'pagoda') continue
    const c = Math.cos(b.rot), sn = Math.sin(b.rot), used = new Set<number>()
    const W = b.w / 2, D = b.dp / 2
    const cand: [number, number][] = [
      [-(W + 1.2), D + 1.0], [W + 1.2, D + 1.0], [-(W + 1.4), 0], [W + 1.4, -D * 0.4], [-(W * 0.5), -(D + 1.4)], [W * 0.6, -(D + 1.4)],
      [-(Math.max(2.2, W * 0.75)), D + 2.0], [Math.max(2.2, W * 0.75), D + 2.0],
    ]
    const want = b.kind === 'stall' ? 2 : b.kind === 'cave' ? 3 : 3 + (R() < 0.5 ? 1 : 0)
    let n = 0
    for (let t = 0; t < cand.length && n < want; t++) {
      const [lx, lz] = cand[Math.floor(R() * cand.length)]
      const X = b.X + lx * c - lz * sn, Z = b.Z + lx * sn + lz * c
      if (!ok(X, Z, 1.2)) continue
      out.push({ X, Z, k: pickK(used) }); n++
    }
  }
  // 2) 곳 마당: 반지름 0.35~0.9 둘레에 3~5개
  for (const p of L.pois) {
    const used = new Set<number>(), want = 5 + Math.floor(R() * 3)
    let n = 0
    for (let t = 0; t < 40 && n < want; t++) {
      const a = R() * Math.PI * 2, q = p.r * (0.35 + R() * 0.55)
      const X = p.X + Math.cos(a) * q, Z = p.Z + Math.sin(a) * q
      if (!ok(X, Z)) continue
      out.push({ X, Z, k: pickK(used) }); n++
    }
  }
  // 3) 오솔길 가: 30m 마다 길 옆 2.4m
  for (const path of L.paths) {
    let acc = 12
    for (let i = 0; i < path.pts.length - 1; i++) {
      const a = path.pts[i], b = path.pts[i + 1], len = Math.hypot(b.X - a.X, b.Z - a.Z)
      acc += len
      if (acc < 22) continue
      acc = 0
      const nx = -(b.Z - a.Z) / (len || 1), nz = (b.X - a.X) / (len || 1), side = R() < 0.5 ? -1 : 1, off = path.w / 2 + 1.9
      const X = (a.X + b.X) / 2 + nx * off * side, Z = (a.Z + b.Z) / 2 + nz * off * side
      // v47.20 혜화 님 「길을 가다 보면 같은 조형물이 여러 번 나온다」: 같은 소품은 70m 안에 다시 두지 않는다
      if (!ok(X, Z, 1.3)) continue
      for (let t = 0; t < 8; t++) { const k = Math.floor(R() * 8); if (!out.some(o => o.k === k && Math.hypot(o.X - X, o.Z - Z) < 70)) { out.push({ X, Z, k }); break } }
    }
  }
  return out
}

/** 그림 칸(uv)이 오면 판(billboard) 목록으로 */
export function propItems(spots: PropSpot[], n: number, uv: number[][], groundAt: (X: number, Z: number) => number): BB[] {
  const H = PROP_H[n] ?? PROP_H[1]
  return spots.map((p, i) => {
    const u = uv[p.k % uv.length], j = 1.1 + ((i * 0.618) % 1) * 0.25, h = H[p.k % H.length] * j
    const lift = n === 10 && p.k % 8 === 1 ? 0.7 : 0   // 하늘 세계 떠 있는 등은 땅에서 띄운다
    return { x: p.X, z: p.Z, y: groundAt(p.X, p.Z) - 0.05 + lift, w: h * u[4], h, uv: u, lod: (i % 10) / 14, tint: 0.92 + ((i * 0.37) % 1) * 0.1 }
  })
}

/** v47.5 동굴 언덕 둘레 바위 무더기(caverock.webp 4칸): 상자 같던 동굴 언덕 가장자리를 바위로 덮는다 */
export function caveRockItems(L: Land, uv: number[][], groundAt: (X: number, Z: number) => number): BB[] {
  const out: BB[] = []
  let s = 5300 + L.n * 17
  const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (const b of L.blds) {
    if (b.kind !== 'cave') continue
    const c = Math.cos(b.rot), sn = Math.sin(b.rot), W = b.w / 2, D = b.dp / 2
    const spots: [number, number, number][] = [
      [-(W + 0.2), D - 0.4, 0.75], [W + 0.2, D - 0.4, 0.75], [-(W + 0.4), 0, 0.95], [W + 0.4, -D * 0.3, 0.9],
      [-(W * 0.5), -(D + 0.4), 1.0], [W * 0.4, -(D + 0.4), 0.95], [-(W * 0.98), D + 0.3, 0.5], [W * 0.98, D + 0.35, 0.5],
    ]
    for (const [lx, lz, k] of spots) {
      const X = b.X + lx * c - lz * sn, Z = b.Z + lx * sn + lz * c, u = uv[Math.floor(R() * uv.length)]
      const h = Math.max(1.6, b.h * k * (0.8 + R() * 0.3))
      out.push({ x: X, z: Z, y: groundAt(X, Z) - 0.2, w: Math.min(h * u[4], b.w * 0.75), h, uv: u, lod: 0, tint: 0.9 + R() * 0.1 })
    }
  }
  return out
}
