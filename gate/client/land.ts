// v41 넓은 땅(혜화 님: 「길이 3개 정도가 아니라 엄청 많아야 한다 · 공간도 더 많아야 · 건물 안으로 들어갈 수 있도록 큰 건물도 많이」).
// 세계마다 큰길(지금까지의 길) 둘레로 약 500m × 500m 땅을 펼치고, 그 안에 마을·절·정자·암자·들판 같은 「곳」(POI)을 흩어 두고
// 곳과 곳, 곳과 큰길을 잇는 오솔길을 그물처럼 30갈래 넘게 낸다. 수행자는 길 밖 어디든 걸을 수 있다(가파른 비탈·물·건물만 막힘).
// 좌표: 실제 좌표(X, Z). 곳의 자리는 큰길 기준 (d, x) 로 정해서 세계의 길 모양을 따라간다.
import { toWorld, locate, heightAt, pureLand, PATH, RIVER, D_MIN } from './track'
/** course.ts 의 STOP_D·GATE_D 와 같다(서로 불러 쓰면 고리가 생겨서 숫자로 둔다) */
const STOP_D = 114, GATE_D = 133

export type PoiKind = 'temple' | 'village' | 'pavilion' | 'hermit' | 'field' | 'pond' | 'market' | 'tower' | 'shrine' | 'grove'
export interface Poi { id: number; kind: PoiKind; name: string; X: number; Z: number; r: number; d: number; x: number }
export interface LandPath { pts: { X: number; Z: number }[]; w: number; kind: 'road' | 'trail'; hidden?: boolean }
export type BldKind = 'hall' | 'house' | 'pavilion' | 'gatehouse' | 'tower' | 'stall' | 'pagoda' | 'cave'
export interface Bld { kind: BldKind; X: number; Z: number; rot: number; w: number; dp: number; h: number; enter: boolean; name: string; poi: number; tiled?: boolean }
export interface Pond { X: number; Z: number; r: number }
/** v49 아라연잎찐빵 함안본점: 큰길에서 가장 먼 쪽 깊은 곳의 넓은 마당(곳 목록에는 넣지 않는다 — 이정표·지도에 안 나와서 직접 찾아야 한다).
 *  (ux, uz) = 마당 가운데에서 가게 쪽 방향, ent = 숨은 오솔길이 마당에 닿는 자리 */
export interface Ara { X: number; Z: number; r: number; ux: number; uz: number; name: string; shop: Bld; ent: { X: number; Z: number }; pond?: Pond }
export const ARA_NAME = '아라연잎찐빵 함안본점'
export interface Land { n: number; pois: Poi[]; paths: LandPath[]; blds: Bld[]; ponds: Pond[]; x0: number; z0: number; size: number; amp: number; ara?: Ara }

/** 세계마다 땅의 성격: 언덕 높이, 곳 이름들, 길 바닥 */
interface Theme { amp: number; surface: 'dirt' | 'stone' | 'sand' | 'snow' | 'cave' | 'cloud'; names: [PoiKind, string][] }
const THEMES: Theme[] = [
  { amp: 2.2, surface: 'dirt', names: [['temple', '숲속 절'], ['village', '산골 마을'], ['field', '꽃잎 마당'], ['pavilion', '느티나무 정자'], ['hermit', '솔바람 암자'], ['pond', '연꽃 연못'], ['tower', '바람 누각'], ['market', '숲길 장터'], ['grove', '대숲 터'], ['shrine', '산신각'], ['village', '찻집 마을'], ['field', '유채 들판'], ['pavilion', '계곡 정자'], ['hermit', '토굴 암자'], ['grove', '단풍 숲'], ['temple', '작은 절'], ['field', '민들레 언덕'], ['pond', '숲 연못']] },
  { amp: 3.2, surface: 'stone', names: [['temple', '누각 절'], ['village', '물레방아 마을'], ['field', '자갈밭'], ['pavilion', '너럭바위 정자'], ['hermit', '물소리 토굴'], ['pond', '소(沼)'], ['tower', '바위 누각'], ['market', '나루 장터'], ['grove', '이끼 숲'], ['shrine', '용왕각'], ['village', '뱃사공 마을'], ['field', '물안개 들'], ['pavilion', '폭포 정자'], ['hermit', '바위굴'], ['grove', '수국 숲'], ['pond', '맑은 웅덩이']] },
  { amp: 1.6, surface: 'dirt', names: [['temple', '연꽃 절'], ['village', '호숫가 마을'], ['field', '갈대 언덕'], ['pavilion', '물가 정자'], ['hermit', '물안개 암자'], ['pond', '작은 호수'], ['tower', '달맞이 누각'], ['market', '나루터 장터'], ['grove', '버드나무 숲'], ['shrine', '칠성각'], ['village', '어부 마을'], ['field', '창포 들'], ['pavilion', '버들 정자'], ['pond', '연잎 못'], ['grove', '갈대숲']] },
  { amp: 4.2, surface: 'sand', names: [['temple', '석굴 사원'], ['village', '오아시스 마을'], ['field', '모래 언덕'], ['pavilion', '그늘 천막'], ['hermit', '옛 절터'], ['pond', '오아시스'], ['tower', '망루'], ['market', '사막 장터'], ['grove', '야자 숲'], ['shrine', '돌탑 터'], ['village', '대상 쉼터'], ['field', '붉은 바위 들'], ['pond', '샘물'], ['grove', '선인장 숲']] },
  { amp: 2.0, surface: 'cave', names: [['temple', '동굴 법당'], ['village', '등불 마을'], ['field', '하늘 구멍 광장'], ['pavilion', '수정 정자'], ['hermit', '수정 석굴'], ['pond', '지하 호수'], ['tower', '종유석 누각'], ['market', '등불 장터'], ['grove', '버섯 숲'], ['shrine', '마애불 터'], ['field', '반딧불 들'], ['pond', '맑은 샘']] },
  { amp: 6.0, surface: 'stone', names: [['temple', '산꼭대기 절'], ['village', '산중 마을'], ['field', '야생화 고원'], ['pavilion', '구름 정자'], ['hermit', '구름 끝 암자'], ['pond', '천지 못'], ['tower', '봉수대'], ['market', '약초 장터'], ['grove', '소나무 숲'], ['shrine', '산신각'], ['village', '약초꾼 마을'], ['field', '억새 능선'], ['pavilion', '전망 정자'], ['grove', '자작나무 숲']] },
  { amp: 4.0, surface: 'dirt', names: [['temple', '구름 위 선원'], ['village', '고원 마을'], ['field', '바람 고원'], ['pavilion', '하늘 정자'], ['hermit', '바위 토굴'], ['pond', '맑은 산정호수'], ['tower', '바람 누각'], ['market', '고개 장터'], ['grove', '전나무 숲'], ['shrine', '산신각'], ['field', '야생화 언덕'], ['grove', '자작나무 숲'], ['hermit', '단호스님 토굴']] },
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
    // v46.3 일주문 쪽 막힌 자리(걸어 들어갈 수 없음)에 곳이 걸치면 그 곳 마당·문으로 가는 길이 막힌다(1세계 절 마당)
    if (rad > 0 && Math.abs(l.x) - rad < 34 && (l.d + rad > LAND_D1 - 3 || l.d - rad < LAND_D0 - 27)) return false
    return true
  }
  const pois: Poi[] = []
  for (const [kind, name] of T.names) {
    const rad = kind === 'temple' ? 30 : kind === 'village' ? 27 : kind === 'field' ? 22 : kind === 'market' ? 16 : kind === 'pond' ? 12 : kind === 'grove' ? 18 : kind === 'hermit' ? 25 : kind === 'tower' || kind === 'shrine' ? 13 : 10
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
  // v41.2 들어가는 건물은 모두 안이 16×12m 이상(아바타 30명 이상), 이름은 세계마다 다르게
  const NM = ROOM_NAMES[Math.max(0, Math.min(9, n - 1))]
  const pick = (k: keyof typeof NM, i: number) => { const a = NM[k]; return (i >= a.length ? '깊은 ' : '') + a[i % a.length] }
  const used = { hall: 0, hall2: 0, lodge: 0, cave: 0, house: 0 }
  const BIG = (p: Poi, kind: BldKind, ox: number, oz: number, rot: number, name: string, w = 17, dp = 13, h = 6.5) => B(p, kind, ox, oz, rot, w, dp, h, true, name)
  for (const p of pois) {
    switch (p.kind) {
      case 'temple':
        BIG(p, 'hall', 0, -12, 0, pick('hall', used.hall++), 22, 15, 10)
        // v46.3 곁채 둘은 마당 쪽을 보게(예전엔 바깥을 봐서 마당에서 문이 안 보였다), 마당·탑 둘레를 넓혀 길이 사천왕문 옆으로 들어와 대웅전 문 앞까지 닿게
        BIG(p, 'hall', -18, 5, -Math.PI / 2, pick('hall2', used.hall2++), 17, 13, 7)
        BIG(p, 'house', 18, 5, Math.PI / 2, pick('lodge', used.lodge++), 18, 13, 6); blds[blds.length - 1].tiled = true
        B(p, 'pavilion', -8, 17, 0, 5, 5, 6, false, '범종각')
        B(p, 'pagoda', 0, 6, 0, 3, 3, 7, false, '석탑')
        B(p, 'gatehouse', 0, 24, 0, 8, 4, 6, false, '사천왕문')
        break
      case 'village': {
        // 마을 가운데 뒤쪽에 큰 집 하나(들어감) + 둘레에 작은 초가(구경만)
        BIG(p, 'house', 0, -13, 0, pick('house', used.house++), 17, 13, 6)
        const n2 = 5 + Math.floor(R() * 3)
        for (let i = 0; i < n2; i++) {
          const a = Math.PI * 0.15 + (i / (n2 - 1)) * Math.PI * 1.7 + r(-0.12, 0.12), rr = r(13, 19)
          const X = Math.sin(a) * rr, Z = Math.cos(a) * rr
          if (Z < -4 && Math.abs(X) < 13) continue
          B(p, 'house', X, Z, Math.atan2(-X, -Z), r(6, 8.5), r(4.5, 5.5), r(4.2, 5), false, '')
        }
        break
      }
      case 'market':
        for (let i = 0; i < 6; i++) B(p, 'stall', (i % 3 - 1) * 6, i < 3 ? -6 : 6, i < 3 ? 0 : Math.PI, 4, 3, 3, false, '')
        break
      case 'pavilion': B(p, 'pavilion', 0, 0, r(0, 3), 6, 6, 6.5, false, p.name); break
      case 'tower': BIG(p, 'tower', 0, 0, r(0, 3), p.name, 17, 13, 12); break
      case 'hermit': BIG(p, 'house', 0, 0, r(0, 3), p.name, 17, 13, 6); BIG(p, 'cave', r(-3, 3), -27, r(-0.3, 0.3), pick('cave', used.cave++), 18, 14, 7.5); break
      case 'grove': if (R() < 0.6) BIG(p, 'cave', r(-3, 3), r(-3, 3), r(0, 6.3), pick('cave', used.cave++), 18, 14, 7.5); break
      case 'shrine': BIG(p, 'hall', 0, 0, r(0, 3), p.name, 17, 13, 7); break
      default: break
    }
  }
  const ponds: Pond[] = pois.filter(p => p.kind === 'pond').map(p => ({ X: p.X, Z: p.Z, r: p.r * 0.75 }))
  if (n > 1) for (const b of blds) if (b.kind === 'house') b.tiled = true   // 2세계부터 초가 대신 그 세계 지붕
  // v49 아라연잎찐빵(혜화 님 「메인길에서 멀리 떨어진 곳 · 힘들게 찾아가 보니 넓은 공간 · 테이블과 넓은 마당」):
  //  다른 곳·길·건물과 떨어진 자리 중 큰길에서 가장 먼 곳. 따로 쓰는 난수라 다른 배치는 그대로다
  const ara = placeAra(n, pois, paths, blds, ponds, inside, clearOf)
  if (ara) {
    blds.push(ara.shop)
    if (ara.pond) ponds.push(ara.pond)
    // 숨은 오솔길 한 갈래: 가장 가까운 곳에서만(큰길로 바로 이어지지 않음, 이정표 없음)
    const near = pois.filter(p => p.kind !== 'pond').sort((a, b) => Math.hypot(a.X - ara.ent.X, a.Z - ara.ent.Z) - Math.hypot(b.X - ara.ent.X, b.Z - ara.ent.Z))[0]
    if (near) {
      const a = { X: near.X, Z: near.Z }, b = ara.ent, L = Math.hypot(b.X - a.X, b.Z - a.Z), nseg = Math.max(3, Math.round(L / 9))
      const nx = -(b.Z - a.Z) / L, nz = (b.X - a.X) / L, wig = Math.min(18, L * 0.16)
      const pts = []
      for (let i = 0; i <= nseg; i++) { const t = i / nseg, s2 = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2.6 + n) * wig; pts.push({ X: a.X + (b.X - a.X) * t + nx * s2, Z: a.Z + (b.Z - a.Z) * t + nz * s2 }) }
      pts.push({ X: ara.X, Z: ara.Z })
      paths.push({ pts, w: 1.5, kind: 'trail', hidden: true })
    }
  }
  // v45 혜화 님 「길은 있는데 앞으로 못 가지는 길이 많다」: 곳과 곳을 잇는 길이 곳 가운데 건물 벽·연못을 그대로 지나가
  //   보이는 길 끝이 벽·물에 막혔다(길 걸음의 약 13%) → 건물·연못을 비켜 돌아가게 하고, 들어가는 건물이면 문 앞에서 끝낸다
  const tR = performance.now()
  for (let i = 0; i < paths.length; i++) paths[i] = routeAround(paths[i], blds, ponds)
  for (let i = paths.length - 1; i >= 0; i--) if (paths[i].pts.length < 2) paths.splice(i, 1)
  ;(globalThis as { __routeMs?: number }).__routeMs = performance.now() - tR
  LAND = { n, pois, paths, blds, ponds, x0, z0, size, amp: T.amp, ara: ara ?? undefined }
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

/** 세계마다 다른 건물·동굴 이름 */
const ROOM_NAMES: { hall: string[]; hall2: string[]; lodge: string[]; cave: string[]; house: string[] }[] = [
  { hall: ['대웅전', '극락전'], hall2: ['명부전', '응진전'], lodge: ['요사채', '심검당'], cave: ['다람쥐 굴', '솔방울 굴', '이끼 동굴'], house: ['숲 사랑채', '찻집 큰집'] },
  { hall: ['관음전', '원통전'], hall2: ['나한전', '용화전'], lodge: ['수월당', '청류당'], cave: ['폭포 뒤 굴', '물방울 동굴', '수달 굴'], house: ['물레방앗간', '뱃사공 큰집'] },
  { hall: ['극락보전', '무량수전'], hall2: ['연화당', '수월관'], lodge: ['물가 요사', '백련당'], cave: ['호숫가 굴', '거북 바위 굴', '진주 동굴'], house: ['호숫가 큰집', '그물 창고'] },
  { hall: ['석굴 대전', '천불 석굴'], hall2: ['벽화 석실', '경전 석실'], lodge: ['대상 숙소', '모래 요사'], cave: ['모래 바람 굴', '붉은 바위 굴', '별 보는 굴'], house: ['오아시스 객잔', '대상 창고'] },
  { hall: ['동굴 대웅전', '수정 법당'], hall2: ['등불 법당', '마애 석실'], lodge: ['등불 요사', '촛불 방'], cave: ['종유 동굴', '박쥐 동굴', '빛 이끼 굴'], house: ['등불 공방', '버섯 창고'] },
  { hall: ['적멸보궁', '팔상전'], hall2: ['산신 대전', '구름 법당'], lodge: ['단풍 요사', '선방'], cave: ['단풍 굴', '매 둥지 굴', '약초 굴'], house: ['약초 건조장', '봉화 막사'] },
  { hall: ['고원 선원', '구름 법당'], hall2: ['고요당', '청풍전'], lodge: ['온돌 요사', '화롯가 방'], cave: ['바람 동굴', '수정 굴', '산토끼 굴'], house: ['고원 사랑채', '약초 창고'] },
  { hall: ['원통보전', '자비전'], hall2: ['약사전', '꽃 법당'], lodge: ['정원 요사', '향기 방'], cave: ['꽃 그늘 굴', '나비 굴', '등나무 굴'], house: ['온실 큰집', '꿀벌 집'] },
  { hall: ['대적광전', '비로전'], hall2: ['장경판전', '화엄전'], lodge: ['서원 강당', '선비 요사'], cave: ['경판 굴', '먹물 굴', '활터 굴'], house: ['서당', '한지 공방'] },
  { hall: ['하늘 대웅전', '광명전'], hall2: ['구름 법당', '별빛 법당'], lodge: ['선인 요사', '학의 방'], cave: ['구름 굴', '무지개 굴', '빛 동굴'], house: ['선인 큰집', '하늘 찻집'] },
]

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
  const A = LAND.ara
  if (A) { const q = Math.hypot(X - A.X, Z - A.Z); if (q < A.r + 14) h *= sstep(A.r, A.r + 14, q) }
  if (A?.pond) { const q = Math.hypot(X - A.pond.X, Z - A.pond.Z); if (q < A.pond.r + 12) h *= sstep(A.pond.r + 1, A.pond.r + 12, q) }   // v50 연꽃 호수 둘레 평평하게(물 높이 한 가지)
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

/** v47.13 혜화 님 「건물이 땅속에 있는 것처럼 나온다」: 큰길 옆 비탈·언덕 위에 선 건물은 가장 낮은 귀퉁이에 맞춰 놓아서
 *  오르막 쪽 땅이 벽·지붕까지 덮었다 → 건물마다 평평한 자리(기단 높이 = 자리 땅의 가운데 값)를 만들고, 둘레는 비탈로 깎고 메운다 */
const PAD_SKIRT = 9
let pads: { b: Bld; y: number; hw: number; hd: number; R: number; c: number; s: number }[] = []
export function makePads(ground: (X: number, Z: number) => number) {
  pads = []
  for (const b of LAND.blds) {
    if (b.kind === 'cave') continue   // 동굴은 언덕에 파고든 입구
    const hw = (b.kind === 'pavilion' ? b.w : b.w) / 2 + 1.6, hd = b.dp / 2 + 1.6, c = Math.cos(b.rot), s = Math.sin(b.rot)
    const hs: number[] = []
    for (const fx of [-1, -0.5, 0, 0.5, 1]) for (const fz of [-1, -0.5, 0, 0.5, 1]) {
      const lx = fx * b.w / 2, lz = fz * b.dp / 2
      hs.push(ground(b.X + lx * c - lz * s, b.Z + lx * s + lz * c))
    }
    hs.sort((a, z) => a - z)
    pads.push({ b, y: hs[hs.length >> 1], hw, hd, R: Math.hypot(hw, hd) + PAD_SKIRT, c, s })
  }
  // 같은 곳(절 마당·마을·장터)의 건물끼리 자리가 겹치면 한 높이로 맞춘다(자리끼리 둑이 생기지 않게)
  // v47.20 혜화 님 사진(뱃사공 마을 큰집이 언덕에 묻혀 깨져 보임): 예전에는 건물마다 「가까운 이웃」만 보고 따로 가운데 값을 골라
  //  이웃끼리 높이가 1~2m 달라졌고, 겹친 자리가 섞이며 벽 앞에 비탈이 생겼다 → 겹치는 무리를 통째로 묶어 한 높이(가운데 값)로
  const grp = pads.map((_, i) => i)
  const root = (i: number): number => grp[i] === i ? i : (grp[i] = root(grp[i]))
  for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
    const p = pads[i], o = pads[j]
    if (p.b.poi === o.b.poi && Math.hypot(o.b.X - p.b.X, o.b.Z - p.b.Z) < p.R + o.R) grp[root(i)] = root(j)
  }
  const byRoot = new Map<number, number[]>()
  pads.forEach((p, i) => { const r = root(i); const a = byRoot.get(r) ?? []; a.push(p.y); byRoot.set(r, a) })
  pads.forEach((p, i) => { const ys = byRoot.get(root(i))!; if (ys.length > 1) { const s2 = [...ys].sort((a, z) => a - z); p.y = s2[s2.length >> 1] } })
}
export function clearPads() { pads = [] }
/** 땅 높이 g 를 건물 자리 높이로 끌어당긴다(자리 안 = 그 높이, 둘레 PAD_SKIRT m 에 걸쳐 원래 땅으로) */
export function padGround(X: number, Z: number, g: number) {
  // 여러 건물 자리가 겹치면(마을·장터) 가까운 자리일수록 무겁게 섞는다
  let sw = 0, sy = 0, mw = 0
  for (const p of pads) {
    const dx = X - p.b.X, dz = Z - p.b.Z
    if (Math.abs(dx) > p.R || Math.abs(dz) > p.R) continue
    const lx = dx * p.c + dz * p.s, lz = -dx * p.s + dz * p.c
    const q = Math.hypot(Math.max(0, Math.abs(lx) - p.hw), Math.max(0, Math.abs(lz) - p.hd))
    if (q >= PAD_SKIRT) continue
    const w = 1 - sstep(0, PAD_SKIRT, q), k = w * w * w + 1e-6
    sw += k; sy += k * p.y; mw = Math.max(mw, w)
  }
  return sw ? g + (sy / sw - g) * mw : g
}

type P2 = { X: number; Z: number }
/** 건물 안쪽 좌표(가로 lx, 세로 lz — 문은 +lz 쪽) */
function bldLocal(b: Bld, X: number, Z: number) {
  const dx = X - b.X, dz = Z - b.Z, c = Math.cos(-b.rot), s = Math.sin(-b.rot)
  return { lx: dx * c - dz * s, lz: dx * s + dz * c }
}
function bldWorld(b: Bld, lx: number, lz: number): P2 {
  const c = Math.cos(-b.rot), s = Math.sin(-b.rot)
  return { X: b.X + lx * c + lz * s, Z: b.Z - lx * s + lz * c }
}
/** 길(폭 w)이 이 점을 지나면 건물·연못에 걸리나 */
function hitAt(X: number, Z: number, w: number, blds: Bld[], ponds: Pond[]): Bld | Pond | null {
  const pad = w / 2 + 1.0
  for (const b of blds) {
    const { lx, lz } = bldLocal(b, X, Z)
    const hw = (b.kind === 'pavilion' ? 0.6 : b.w / 2) + pad, hd = (b.kind === 'pavilion' ? 0.6 : b.dp / 2) + pad
    if (Math.abs(lx) < hw && Math.abs(lz) < hd) return b
  }
  for (const p of ponds) if (Math.hypot(X - p.X, Z - p.Z) < p.r + pad) return p
  // 천왕문 쪽 큰길 옆(문을 돌아가지 못하게 막아 둔 곳)으로는 길을 내지 않는다
  const l = locate(X, Z)
  if (Math.abs(l.x) > 2.5 && Math.abs(l.x) < 32 && (l.d > LAND_D1 - 1 || l.d < LAND_D0 - 29)) return GATE_ZONE
  // 강·호수(건너는 곳은 큰길의 다리·징검돌뿐)
  if (PATH.crossing !== 'ice' && l.d > RIVER.d0 - 2 && l.d < RIVER.d1 + 2 && Math.abs(l.x) < RIVER.half) return GATE_ZONE
  return null
}
const GATE_ZONE: Pond = { X: 0, Z: 0, r: 0 }
/** v45 길을 건물·연못에서 비켜 돌린다. 끝이 들어가는 건물에 박히면 그 건물 문 앞에서 끝낸다 */
function routeAround(path: LandPath, blds: Bld[], ponds: Pond[]): LandPath {
  // 1.5m 간격으로 촘촘하게
  let pts: P2[] = []
  for (let i = 0; i < path.pts.length - 1; i++) {
    const a = path.pts[i], b = path.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Z - a.Z) / 1.5))
    for (let k = 0; k < n; k++) pts.push({ X: a.X + (b.X - a.X) * k / n, Z: a.Z + (b.Z - a.Z) * k / n })
  }
  pts.push({ ...path.pts[path.pts.length - 1] })
  const hit = (p: P2) => hitAt(p.X, p.Z, path.w, blds, ponds)
  // 양 끝: 건물 가까이(박히거나 옆·뒤에서) 끝나면 그 건물 앞(문 쪽 +lz)까지 돌아서 간다.
  // v46.3 예전엔 벽에서 잘라 문 점을 곧게 이어 붙여서, 옆·뒤로 온 길은 벽 앞에서 막히고 문이 안 보였다
  const fixEnds = () => {
    for (const end of [1, 0]) {
      if (pts.length < 2) break
      const last = end ? pts[pts.length - 1] : pts[0]
      let b: Bld | null = null, best = Infinity
      for (const o of blds) {
        if (o.kind === 'pavilion') continue
        const { lx, lz } = bldLocal(o, last.X, last.Z)
        const ex = Math.max(0, Math.abs(lx) - o.w / 2), ez = Math.max(0, Math.abs(lz) - o.dp / 2), d = Math.hypot(ex, ez)
        if (d < path.w / 2 + 4 && d < best) { best = d; b = o }
      }
      const h = hit(last)
      if (b && !b.enter && !h) b = null   // 구경만 하는 탑·가게 곁에서 끝나는 길은 그대로
      if (!b && !h) continue
      if (h) { if (end) { while (pts.length > 2 && hit(pts[pts.length - 1])) pts.pop() } else { while (pts.length > 2 && hit(pts[0])) pts.shift() } }
      if (!b) continue
      const front = bldWorld(b, 0, b.dp / 2 + path.w / 2 + 1.4)
      if (hit(front)) continue
      const from = end ? pts[pts.length - 1] : pts[0]
      const { lx, lz } = bldLocal(b, from.X, from.Z)
      if (Math.abs(lx) < 1.5 && lz > b.dp / 2) { if (end) pts.push(front); else pts.unshift(front); continue }
      const way = astar(from, front, hit)
      if (!way) continue
      if (end) pts.push(...way.slice(1)); else pts.unshift(...way.slice(1).reverse())
    }
  }
  fixEnds()
  // (문 앞 점까지 다시 촘촘하게)
  { const d: P2[] = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Z - a.Z) / 1.5)); for (let k = 0; k < n; k++) d.push({ X: a.X + (b.X - a.X) * k / n, Z: a.Z + (b.Z - a.Z) * k / n }) } d.push(pts[pts.length - 1]); pts = d }
  // 가운데 걸린 구간: 그 앞뒤 빈 점 사이를 1.5m 칸 길찾기(A*)로 돌아간다. 못 찾으면 그 구간에서 길을 끊는다
  const outPts: P2[] = []
  const pieces: P2[][] = []
  for (let i = 0; i < pts.length; i++) {
    if (!hit(pts[i])) { outPts.push(pts[i]); continue }
    let j = i; while (j < pts.length && hit(pts[j])) j++
    const a = outPts[outPts.length - 1], b = j < pts.length ? pts[j] : null
    const way = a && b ? astar(a, b, hit) : null
    if (way) outPts.push(...way.slice(1, -1))
    else if (outPts.length) { pieces.push(outPts.splice(0)) }
    i = j - 1
  }
  if (outPts.length) pieces.push(outPts)
  pts = pieces.sort((x, y) => y.length - x.length)[0] ?? []   // 끊기면 가장 긴 토막만
  if (pts.length < 2) return { ...path, pts: [] }
  // 끊긴 토막 끝이 건물 옆·뒤에 남으면 그 건물 앞으로 다시 돌려 준다(v46.3)
  fixEnds()
  // 비켜 간 자리를 부드럽게(부드럽게 한 점이 다시 걸리면 그대로 둠)
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < pts.length - 1; i++) {
    const q = { X: (pts[i - 1].X + pts[i].X * 2 + pts[i + 1].X) / 4, Z: (pts[i - 1].Z + pts[i].Z * 2 + pts[i + 1].Z) / 4 }
    if (!hit(q)) pts[i] = q
  }
  // 다시 성기게(3m 간격): 그리기·찾기 가볍게
  // (건너뛰는 사이가 건물·연못을 스치면 그 점은 남긴다)
  const clear = (a: P2, b: P2) => { const n = Math.ceil(Math.hypot(b.X - a.X, b.Z - a.Z) / 0.7); for (let k = 1; k < n; k++) if (hit({ X: a.X + (b.X - a.X) * k / n, Z: a.Z + (b.Z - a.Z) * k / n })) return false; return true }
  const out: P2[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) { const o = out[out.length - 1]; if (Math.hypot(pts[i].X - o.X, pts[i].Z - o.Z) >= 3 || !clear(o, pts[i + 1])) out.push(pts[i]) }
  out.push(pts[pts.length - 1])
  return { ...path, pts: out }
}
/** 1.5m 칸 길찾기(8방향). a·b 를 둘러싼 상자(+30m) 안에서만 */
function astar(a: P2, b: P2, hit: (p: P2) => unknown): P2[] | null {
  const C = 1.5, M = 30
  const x0 = Math.min(a.X, b.X) - M, z0 = Math.min(a.Z, b.Z) - M
  const nx = Math.ceil((Math.abs(a.X - b.X) + 2 * M) / C) + 1, nz = Math.ceil((Math.abs(a.Z - b.Z) + 2 * M) / C) + 1
  if (nx * nz > 40000) return null
  const id = (i: number, j: number) => j * nx + i
  const P = (k: number): P2 => ({ X: x0 + (k % nx) * C, Z: z0 + Math.floor(k / nx) * C })
  const si = Math.round((a.X - x0) / C), sj = Math.round((a.Z - z0) / C), gi = Math.round((b.X - x0) / C), gj = Math.round((b.Z - z0) / C)
  const S = id(si, sj), G = id(gi, gj)
  const blocked = new Int8Array(nx * nz).fill(-1)
  const isB = (k: number) => { if (blocked[k] < 0) blocked[k] = hit(P(k)) ? 1 : 0; return blocked[k] === 1 }
  const g = new Float32Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1)
  const heap: [number, number][] = []
  const push = (f: number, k: number) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
  const h = (k: number) => Math.hypot((k % nx) - gi, Math.floor(k / nx) - gj)
  g[S] = 0; push(h(S), S)
  let n = 0
  while (heap.length && n++ < 30000) {
    const [, k] = pop()
    if (k === G) break
    const i = k % nx, j = Math.floor(k / nx)
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue
      const a2 = i + di, b2 = j + dj; if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= nz) continue
      const q = id(a2, b2); if (q !== G && isB(q)) continue
      const c = g[k] + (di && dj ? 1.414 : 1)
      if (c < g[q]) { g[q] = c; from[q] = k; push(c + h(q), q) }
    }
  }
  if (from[G] < 0) return null
  const way: P2[] = []
  for (let k = G; k >= 0; k = from[k]) { way.push(P(k)); if (k === S) break }
  way.reverse(); way[0] = a; way[way.length - 1] = b
  return way
}

/** v49 아라연잎찐빵 자리 고르기 */
function placeAra(n: number, pois: Poi[], paths: LandPath[], blds: Bld[], ponds: Pond[], inside: (X: number, Z: number, m?: number) => boolean, clearOf: (X: number, Z: number, rad: number) => boolean): Ara | null {
  const R = mulberry(77000 + n * 313), rad = 21
  // 가게는 큰길에서 먼 쪽(마당 안쪽), 문은 마당 쪽. 오솔길은 큰길 쪽(가까운 곳 쪽)에서 들어온다
  const dirOf = (X: number, Z: number): [number, number] => {
    const near = pois.filter(p => p.kind !== 'pond').sort((a, b) => Math.hypot(a.X - X, a.Z - Z) - Math.hypot(b.X - X, b.Z - Z))[0]
    if (!near) return [0, 1]
    const dx = X - near.X, dz = Z - near.Z, L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]
  }
  // v50 혜화 님 「아라연잎찐빵 좌측에 연꽃이 피어 있는 연꽃 호수, 주변에 연꽃도 많이」: 가게를 바라볼 때 왼쪽(아궁이 너머) 마당 끝.
  //   호수 자리가 없는 곳(땅 끝 언덕 등)은 가게 자리로 고르지 않는다
  const pondFor = (bX: number, bZ: number, ux: number, uz: number): Pond | null => {
    const rx = -uz, rz = ux
    for (const [r0, f0, pr] of [[-27, 4, 8], [-26, 0, 7.5], [-25, 8, 7], [-24, 3, 6]] as const) {
      const X = bX + rx * r0 + ux * f0, Z = bZ + rz * r0 + uz * f0
      if (!inside(X, Z, pr + 10) || !clearOf(X, Z, pr + 2)) continue
      if (pois.some(q => Math.hypot(q.X - X, q.Z - Z) < q.r + pr + 3)) continue
      if (blds.some(b => Math.hypot(b.X - X, b.Z - Z) < Math.max(b.w, b.dp) / 2 + pr + 3)) continue
      if (ponds.some(q => Math.hypot(q.X - X, q.Z - Z) < q.r + pr + 3)) continue
      let pd = Infinity
      for (const pa of paths) for (let i = 0; i < pa.pts.length - 1; i++) pd = Math.min(pd, segDist(X, Z, pa.pts[i], pa.pts[i + 1]))
      if (pd < pr + 4) continue
      return { X, Z, r: pr }
    }
    return null
  }
  // v50 땅 높이가 큰길 비탈·길 시작 앞·굽이 건너편 길과 섞이는 자리에서는 높이가 뚝 끊겨 마당 한가운데
  //   몇 m 짜리 비탈 벽이 생길 수 있다(시험 중 7세계 16m, 3세계 22m) → 마당·호수 자리가 모두 넓은 땅 높이만 쓰는 곳만 고른다
  const cliffy = (bX: number, bZ: number, ux: number, uz: number) => {
    const rx = -uz, rz = ux
    for (let f = -28; f <= 24; f += 4) for (let r = -40; r <= 26; r += 4) if (!pureLand(bX + rx * r + ux * f, bZ + rz * r + uz * f)) return true
    return false
  }
  let best: { X: number; Z: number; s: number; pond: Pond } | null = null
  for (let tries = 0; tries < 900; tries++) {
    const d = -10 + R() * (STOP_D - 4), x = (R() < 0.5 ? -1 : 1) * (110 + R() * 140)
    const p = toWorld(d, x)
    if (!inside(p.X, p.Z, rad + 12) || !clearOf(p.X, p.Z, rad)) continue
    if (pois.some(q => Math.hypot(q.X - p.X, q.Z - p.Z) < q.r + rad + 16)) continue
    if (blds.some(b => Math.hypot(b.X - p.X, b.Z - p.Z) < Math.max(b.w, b.dp) / 2 + rad + 8)) continue
    if (ponds.some(q => Math.hypot(q.X - p.X, q.Z - p.Z) < q.r + rad + 6)) continue
    let pd = Infinity
    for (const pa of paths) for (let i = 0; i < pa.pts.length - 1; i++) pd = Math.min(pd, segDist(p.X, p.Z, pa.pts[i], pa.pts[i + 1]))
    if (pd < rad + 6) continue
    const l = locate(p.X, p.Z), sc = Math.abs(l.x) + Math.min(pd, 60) * 0.5
    if (best && sc <= best.s) continue
    const [ux, uz] = dirOf(p.X, p.Z), pond = pondFor(p.X, p.Z, ux, uz)
    if (pond && !cliffy(p.X, p.Z, ux, uz)) best = { X: p.X, Z: p.Z, s: sc, pond }
  }
  if (!best) return null
  const [ux, uz] = dirOf(best.X, best.Z)
  const sx = best.X + ux * 12, sz = best.Z + uz * 12
  const shop: Bld = { kind: 'house', X: sx, Z: sz, rot: Math.atan2(ux, -uz), w: 13, dp: 7, h: 5.6, enter: false, name: ARA_NAME, poi: -1, tiled: true }
  return { X: best.X, Z: best.Z, r: rad, ux, uz, name: ARA_NAME, shop, ent: { X: best.X - ux * (rad - 1), Z: best.Z - uz * (rad - 1) }, pond: best.pond }
}
