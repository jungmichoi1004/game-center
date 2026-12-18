// v41 넓은 땅(혜화 님: 「길이 3개 정도가 아니라 엄청 많아야 한다 · 공간도 더 많아야 · 건물 안으로 들어갈 수 있도록 큰 건물도 많이」).
// 세계마다 큰길(지금까지의 길) 둘레로 약 500m × 500m 땅을 펼치고, 그 안에 마을·절·정자·암자·들판 같은 「곳」(POI)을 흩어 두고
// 곳과 곳, 곳과 큰길을 잇는 오솔길을 그물처럼 30갈래 넘게 낸다. 수행자는 길 밖 어디든 걸을 수 있다(가파른 비탈·물·건물만 막힘).
// 좌표: 실제 좌표(X, Z). 곳의 자리는 큰길 기준 (d, x) 로 정해서 세계의 길 모양을 따라간다.
import { toWorld, locate, heightAt, PATH, RIVER, D_MIN } from './track'
/** course.ts 의 STOP_D·GATE_D 와 같다(서로 불러 쓰면 고리가 생겨서 숫자로 둔다) */
const STOP_D = 114, GATE_D = 133

export type PoiKind = 'temple' | 'village' | 'pavilion' | 'hermit' | 'field' | 'pond' | 'market' | 'tower' | 'shrine' | 'grove'
export interface Poi { id: number; kind: PoiKind; name: string; X: number; Z: number; r: number; d: number; x: number }
export interface LandPath { pts: { X: number; Z: number }[]; w: number; kind: 'road' | 'trail' }
export type BldKind = 'hall' | 'house' | 'pavilion' | 'gatehouse' | 'tower' | 'stall' | 'pagoda' | 'cave'
export interface Bld { kind: BldKind; X: number; Z: number; rot: number; w: number; dp: number; h: number; enter: boolean; name: string; poi: number }
export interface Pond { X: number; Z: number; r: number }
export interface Land { n: number; pois: Poi[]; paths: LandPath[]; blds: Bld[]; ponds: Pond[]; x0: number; z0: number; size: number; amp: number }

/** 세계마다 땅의 성격: 언덕 높이, 곳 이름들, 길 바닥 */
interface Theme { amp: number; surface: 'dirt' | 'stone' | 'sand' | 'snow' | 'cave' | 'cloud'; names: [PoiKind, string][] }
const THEMES: Theme[] = [
  { amp: 2.2, surface: 'dirt', names: [['temple', '숲속 절'], ['village', '산골 마을'], ['field', '꽃잎 마당'], ['pavilion', '느티나무 정자'], ['hermit', '솔바람 암자'], ['pond', '연꽃 연못'], ['tower', '바람 누각'], ['market', '숲길 장터'], ['grove', '대숲 터'], ['shrine', '산신각'], ['village', '찻집 마을'], ['field', '유채 들판'], ['pavilion', '계곡 정자'], ['hermit', '토굴 암자'], ['grove', '단풍 숲'], ['temple', '작은 절'], ['field', '민들레 언덕'], ['pond', '숲 연못']] },
  { amp: 3.2, surface: 'stone', names: [['temple', '누각 절'], ['village', '물레방아 마을'], ['field', '자갈밭'], ['pavilion', '너럭바위 정자'], ['hermit', '물소리 토굴'], ['pond', '소(沼)'], ['tower', '바위 누각'], ['market', '나루 장터'], ['grove', '이끼 숲'], ['shrine', '용왕각'], ['village', '뱃사공 마을'], ['field', '물안개 들'], ['pavilion', '폭포 정자'], ['hermit', '바위굴'], ['grove', '수국 숲'], ['pond', '맑은 웅덩이']] },
  { amp: 1.6, surface: 'dirt', names: [['temple', '연꽃 절'], ['village', '호숫가 마을'], ['field', '갈대 언덕'], ['pavilion', '물가 정자'], ['hermit', '물안개 암자'], ['pond', '작은 호수'], ['tower', '달맞이 누각'], ['market', '나루터 장터'], ['grove', '버드나무 숲'], ['shrine', '칠성각'], ['village', '어부 마을'], ['field', '창포 들'], ['pavilion', '버들 정자'], ['pond', '연잎 못'], ['grove', '갈대숲']] },
  { amp: 4.2, surface: 'sand', names: [['temple', '석굴 사원'], ['village', '오아시스 마을'], ['field', '모래 언덕'], ['pavilion', '그늘 천막'], ['hermit', '옛 절터'], ['pond', '오아시스'], ['tower', '망루'], ['market', '사막 장터'], ['grove', '야자 숲'], ['shrine', '돌탑 터'], ['village', '대상 쉼터'], ['field', '붉은 바위 들'], ['pond', '샘물'], ['grove', '선인장 숲']] },
  { amp: 2.0, surface: 'cave', names: [['temple', '동굴 법당'], ['village', '등불 마을'], ['field', '하늘 구멍 광장'], ['pavilion', '수정 정자'], ['hermit', '수정 석굴'], ['pond', '지하 호수'], ['tower', '종유석 누각'], ['market', '등불 장터'], ['grove', '버섯 숲'], ['shrine', '마애불 터'], ['field', '반딧불 들'], ['pond', '맑은 샘']] },
  { amp: 6.0, surface: 'stone', names: [['temple', '산꼭대기 절'], ['village', '산중 마을'], ['field', '야생화 고원'], ['pavilion', '구름 정자'], ['hermit', '구름 끝 암자'], ['pond', '천지 못'], ['tower', '봉수대'], ['market', '약초 장터'], ['grove', '소나무 숲'], ['shrine', '산신각'], ['village', '약초꾼 마을'], ['field', '억새 능선'], ['pavilion', '전망 정자'], ['grove', '자작나무 숲']] },
  { amp: 4.0, surface: 'snow', names: [['temple', '눈 속 선원'], ['village', '눈 마을'], ['field', '눈 고원'], ['pavilion', '얼음 정자'], ['hermit', '눈 속 토굴'], ['pond', '언 호수'], ['tower', '눈 누각'], ['market', '겨울 장터'], ['grove', '전나무 숲'], ['shrine', '산신각'], ['field', '썰매 언덕'], ['grove', '자작나무 숲'], ['hermit', '단호스님 토굴']] },
  { amp: 1.4, surface: 'stone', names: [['temple', '꽃 만다라 절'], ['village', '정원사 마을'], ['field', '나비 정원'], ['pavilion', '등나무 정자'], ['hermit', '꽃 그늘 암자'], ['pond', '연꽃 연못'], ['tower', '꽃 누각'], ['market', '꽃 장터'], ['grove', '매화 숲'], ['shrine', '관음전'], ['field', '작약 밭'], ['pavilion', '연못 정자'], ['pond', '수련 못'], ['grove', '동백 숲'], ['field', '모란 밭']] },
  { amp: 1.8, surface: 'stone', names: [['temple', '장경각 절'], ['village', '서당 마을'], ['field', '성 안 마당'], ['pavilion', '글 읽는 정자'], ['hermit', '경판 서고'], ['pond', '먹물 연못'], ['tower', '성루'], ['market', '책 장터'], ['grove', '대나무 숲'], ['shrine', '문묘'], ['village', '선비 마을'], ['tower', '종루'], ['field', '활터'], ['pavilion', '연못 정자'], ['grove', '은행나무 숲']] },
  { amp: 2.6, surface: 'cloud', names: [['temple', '하늘 절'], ['village', '선인 마을'], ['field', '구름 꽃밭'], ['pavilion', '무지개 정자'], ['hermit', '하늘 연못 암자'], ['pond', '하늘 연못'], ['tower', '별 누각'], ['market', '구름 장터'], ['grove', '빛나무 숲'], ['shrine', '학 사당'], ['field', '빛의 들'], ['pavilion', '달 정자']] },
]
export const themeOf = (n: number) => THEMES[Math.max(0, Math.min(THEMES.length - 1, n - 1))]

function mulberry(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
const sstep = (a: number, b: number, t: number) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t) }

export let LAND: Land = { n: 0, pois: [], paths: [], blds: [], ponds: [], x0: 0, z0: 0, size: 1, amp: 0 }
/** 걸을 수 있는 큰길 구간(1구간 바깥 길: 출발 ~ 일주문 앞) */
export const LAND_D0 = -6, LAND_D1 = STOP_D - 4

/** 세계 n 의 넓은 땅을 만든다(setPath(n) 다음에 부른다) */
export function buildLand(n: number): Land {
  const T = themeOf(n), R = mulberry(4100 + n * 97)
  const r = (a: number, b: number) => a + R() * (b - a)
  // 땅 범위: 1구간 큰길(출발~일주문)을 가운데에 두고 약 500m 정사각
  let cx = 0, cz = 0, k = 0
  for (let d = 0; d <= GATE_D; d += 4) { const p = toWorld(d, 0); cx += p.X; cz += p.Z; k++ }
  cx /= k; cz /= k
  const size = 500, x0 = cx - size / 2, z0 = cz - size / 2
  const inside = (X: number, Z: number, m = 24) => X > x0 + m && X < x0 + size - m && Z > z0 + m && Z < z0 + size - m
  // 큰길·강(호수)에서 충분히 떨어진 자리인가
  const clearOf = (X: number, Z: number, rad: number) => {
    const l = locate(X, Z)
    if (Math.abs(l.x) < rad + 9 && l.d > D_MIN + 4 && l.d < GATE_D + 80) return false
    if (l.d > RIVER.d0 - rad - 6 && l.d < RIVER.d1 + rad + 6 && Math.abs(l.x) < RIVER.half + rad + 4) return false
    return true
  }
  const pois: Poi[] = []
  for (const [kind, name] of T.names) {
    const rad = kind === 'temple' ? 26 : kind === 'village' ? 24 : kind === 'field' ? 22 : kind === 'market' ? 16 : kind === 'pond' ? 12 : kind === 'grove' ? 18 : 10
    for (let tries = 0; tries < 400; tries++) {
      // 큰길을 따라 고르게: 길 위치 d 하나를 고르고 옆으로 15~200m
      const d = r(-10, STOP_D - 6), side = R() < 0.5 ? -1 : 1, x = side * r(rad + 14, 200)
      const p = toWorld(d, x)
      if (!inside(p.X, p.Z, rad + 8) || !clearOf(p.X, p.Z, rad)) continue
      if (pois.some(q => Math.hypot(q.X - p.X, q.Z - p.Z) < q.r + rad + 14)) continue
      pois.push({ id: pois.length, kind, name, X: p.X, Z: p.Z, r: rad, d, x }); break
    }
  }
  // 길 그물: 곳마다 가까운 곳 2~3곳과 잇고(겹치는 길은 빼고), 큰길과도 1~2갈래로 잇는다
  const paths: LandPath[] = []
  const edges = new Set<string>()
  const link = (a: { X: number; Z: number }, b: { X: number; Z: number }, w: number, kind: LandPath['kind']) => {
    const L = Math.hypot(b.X - a.X, b.Z - a.Z), nseg = Math.max(2, Math.round(L / 14))
    const nx = -(b.Z - a.Z) / L, nz = (b.X - a.X) / L, wig = Math.min(14, L * 0.12)
    const ph = r(0, 6.28), f = r(1, 2.2)
    const pts = []
    for (let i = 0; i <= nseg; i++) {
      const t = i / nseg, s = Math.sin(t * Math.PI) * (Math.sin(t * Math.PI * f + ph) * wig)
      pts.push({ X: a.X + (b.X - a.X) * t + nx * s, Z: a.Z + (b.Z - a.Z) * t + nz * s })
    }
    paths.push({ pts, w, kind })
  }
  for (const p of pois) {
    const near = pois.filter(q => q !== p).sort((a, b) => Math.hypot(a.X - p.X, a.Z - p.Z) - Math.hypot(b.X - p.X, b.Z - p.Z))
    let made = 0
    for (const q of near) {
      if (made >= (p.kind === 'temple' || p.kind === 'village' || p.kind === 'market' ? 3 : 2)) break
      const key = p.id < q.id ? `${p.id}-${q.id}` : `${q.id}-${p.id}`
      if (edges.has(key)) { made++; continue }
      if (Math.hypot(q.X - p.X, q.Z - p.Z) > 190) break
      // 강·큰길을 가로지르는 연결은 하지 않는다(큰길로 이어 가면 된다)
      let ok = true
      for (let t = 0.1; t < 0.95; t += 0.1) { const X = p.X + (q.X - p.X) * t, Z = p.Z + (q.Z - p.Z) * t; if (!clearOf(X, Z, -6)) { ok = false; break } }
      if (!ok) continue
      edges.add(key); made++
      link(p, q, p.kind === 'village' || q.kind === 'village' || p.kind === 'temple' || q.kind === 'temple' ? 2.6 : 1.8, 'trail')
    }
    // 큰길로 이어지는 길(그 곳에서 가장 가까운 큰길 자리)
    const l = locate(p.X, p.Z)
    const dd = Math.max(LAND_D0 + 4, Math.min(LAND_D1 - 4, l.d + r(-12, 12)))
    const riverHit = dd > RIVER.d0 - 4 && dd < RIVER.d1 + 4
    const mainP = toWorld(riverHit ? (dd < (RIVER.d0 + RIVER.d1) / 2 ? RIVER.d0 - 6 : RIVER.d1 + 6) : dd, Math.sign(p.x) * 2)
    link(mainP, p, 2.4, 'road')
  }
  // 건물: 곳의 종류에 따라
  const blds: Bld[] = []
  let caveN = 0
  const B = (poi: Poi, kind: BldKind, ox: number, oz: number, rot: number, w: number, dp: number, h: number, enter: boolean, name: string) => {
    const c = Math.cos(poi.d * 0.02), s = Math.sin(poi.d * 0.02)   // 곳마다 살짝 다른 방향
    blds.push({ kind, X: poi.X + ox * c - oz * s, Z: poi.Z + ox * s + oz * c, rot: rot + poi.d * 0.02, w, dp, h, enter, name, poi: poi.id })
  }
  for (const p of pois) {
    switch (p.kind) {
      case 'temple':
        B(p, 'hall', 0, -12, 0, 16, 10, 9, true, '대웅전')
        B(p, 'hall', -14, 2, Math.PI / 2, 10, 7, 6.5, true, '명부전')
        B(p, 'house', 14, 2, -Math.PI / 2, 12, 6, 5.5, true, '요사채')
        B(p, 'pavilion', 9, 14, 0, 5, 5, 6, false, '범종각')
        B(p, 'pagoda', 0, 2, 0, 3, 3, 7, false, '석탑')
        B(p, 'gatehouse', 0, 22, 0, 8, 4, 6, false, '사천왕문')
        break
      case 'village': {
        const n = 6 + Math.floor(R() * 4)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + r(-0.2, 0.2), rr = r(9, 17)
          B(p, 'house', Math.cos(a) * rr, Math.sin(a) * rr, -a - Math.PI / 2, r(7, 10), r(4.5, 6), r(4.2, 5.2), i % 3 === 0, i % 3 === 0 ? '초가집' : '')
        }
        break
      }
      case 'market':
        for (let i = 0; i < 6; i++) B(p, 'stall', (i % 3 - 1) * 6, i < 3 ? -4 : 4, i < 3 ? 0 : Math.PI, 4, 3, 3, false, '')
        break
      case 'pavilion': B(p, 'pavilion', 0, 0, r(0, 3), 6, 6, 6.5, false, p.name); break
      case 'tower': B(p, 'tower', 0, 0, r(0, 3), 9, 7, 11, true, p.name); break
      case 'hermit': B(p, 'house', 0, 0, r(0, 3), 8, 5, 5, true, p.name); B(p, 'cave', r(-4, 4), -15, r(-0.4, 0.4), 12, 9, 7, true, CAVE_NAMES[caveN++ % CAVE_NAMES.length]); break
      case 'grove': if (R() < 0.6) B(p, 'cave', r(-6, 6), r(-6, 6), r(0, 6.3), 11, 8, 6.5, true, CAVE_NAMES[caveN++ % CAVE_NAMES.length]); break
      case 'shrine': B(p, 'hall', 0, 0, r(0, 3), 6, 5, 5.5, true, p.name); break
      default: break
    }
  }
  const ponds: Pond[] = pois.filter(p => p.kind === 'pond').map(p => ({ X: p.X, Z: p.Z, r: p.r * 0.75 }))
  LAND = { n, pois, paths, blds, ponds, x0, z0, size, amp: T.amp }
  buildBase()
  return LAND
}

// 넓은 땅의 바탕 높이: 가장 가까운 큰길 자리의 높이는 큰길이 굽은 안쪽 경계에서 갑자기 바뀌므로(작은 벼랑),
// 8m 칸 격자에 담아 여러 번 흐리게 한 값을 쓴다
const BC = 8
let BASE: { n: number; v: Float32Array } = { n: 0, v: new Float32Array(0) }
function buildBase() {
  const n = Math.ceil(LAND.size / BC) + 3, v = new Float32Array(n * n), t = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const X = LAND.x0 + (i - 1) * BC, Z = LAND.z0 + (j - 1) * BC
    v[j * n + i] = heightAt(locate(X, Z).d)
  }
  for (let pass = 0; pass < 10; pass++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let sum = 0, c = 0
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj
        if (a < 0 || b < 0 || a >= n || b >= n) continue
        sum += v[b * n + a]; c++
      }
      t[j * n + i] = sum / c
    }
    v.set(t)
  }
  BASE = { n, v }
}
function baseAt(X: number, Z: number) {
  const { n, v } = BASE
  const fx = Math.max(0, Math.min(n - 1.001, (X - LAND.x0) / BC + 1)), fz = Math.max(0, Math.min(n - 1.001, (Z - LAND.z0) / BC + 1))
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j
  const a = v[j * n + i], b = v[j * n + i + 1], c = v[(j + 1) * n + i], d = v[(j + 1) * n + i + 1]
  return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w
}
/** 큰길에서 먼 땅의 실제 높이(바탕 + 언덕) */
export function landAbs(X: number, Z: number) { return baseAt(X, Z) + landRel(X, Z) }

const CAVE_NAMES = ['박쥐 동굴', '수정 동굴', '용소 굴', '반딧불 굴', '바람 굴', '옛 수행 굴']

/** 점에서 선분까지 거리 */
function segDist(X: number, Z: number, a: { X: number; Z: number }, b: { X: number; Z: number }) {
  const vx = b.X - a.X, vz = b.Z - a.Z, L2 = vx * vx + vz * vz || 1
  const t = Math.max(0, Math.min(1, ((X - a.X) * vx + (Z - a.Z) * vz) / L2))
  return Math.hypot(X - a.X - vx * t, Z - a.Z - vz * t)
}
/** 가장 가까운 땅 길까지 거리(m) */
export function landPathDist(X: number, Z: number) {
  let best = Infinity
  for (const p of LAND.paths) {
    const a0 = p.pts[0], a1 = p.pts[p.pts.length - 1]
    // 빠른 거르기: 길 전체 상자 밖으로 멀면 건너뛴다
    if (Math.min(a0.X, a1.X) - 30 > X || Math.max(a0.X, a1.X) + 30 < X || Math.min(a0.Z, a1.Z) - 30 > Z || Math.max(a0.Z, a1.Z) + 30 < Z) continue
    for (let i = 0; i < p.pts.length - 1; i++) best = Math.min(best, segDist(X, Z, p.pts[i], p.pts[i + 1]) - p.w / 2)
  }
  return best
}
/** 큰길에서 멀어진 땅의 언덕(큰길 높이에 더하는 값). 곳 자리는 평평하게 */
export function landRel(X: number, Z: number) {
  if (!LAND.n) return 0
  const a = LAND.amp
  let h = a * (0.55 * Math.sin(X * 0.031 + 1.7) * Math.sin(Z * 0.027 + 0.3) + 0.3 * Math.sin(X * 0.071 - Z * 0.053 + 2.2) + 0.15 * Math.sin(X * 0.13 + Z * 0.11))
  for (const p of LAND.pois) {
    const q = Math.hypot(X - p.X, Z - p.Z)
    if (q < p.r + 12) h *= sstep(p.r * 0.85, p.r + 12, q)
  }
  // 건물(동굴 포함) 둘레도 평평하게: 문 앞에서 비탈에 막히지 않게
  for (const b of LAND.blds) {
    const R = Math.max(b.w, b.dp) / 2 + 2, q = Math.hypot(X - b.X, Z - b.Z)
    if (q < R + 8) h *= sstep(R, R + 8, q)
  }
  for (const p of LAND.ponds) { const q = Math.hypot(X - p.X, Z - p.Z); if (q < p.r + 2) h -= 1.4 * (1 - sstep(p.r - 3, p.r + 2, q)) }
  return h
}
/** 연못 물 높이 아래인가 */
export function inPond(X: number, Z: number) { return LAND.ponds.some(p => Math.hypot(X - p.X, Z - p.Z) < p.r - 0.6) }
/** 건물 벽 안인가(들어갈 수 있는 건물은 문 앞까지 와서 들어간다) */
export function bldAt(X: number, Z: number, pad = 0.4): Bld | null {
  for (const b of LAND.blds) {
    const dx = X - b.X, dz = Z - b.Z, c = Math.cos(-b.rot), s = Math.sin(-b.rot)
    const lx = dx * c - dz * s, lz = dx * s + dz * c
    const hw = b.kind === 'pavilion' ? 0.6 : b.w / 2 + pad, hd = b.kind === 'pavilion' ? 0.6 : b.dp / 2 + pad
    if (Math.abs(lx) < hw && Math.abs(lz) < hd) return b
  }
  return null
}
export { heightAt, PATH, GATE_D }
