// 알아차림의 숲 1구간 — 2.5D 장면 (v2: 정해진 코스 + 1인칭 전환 + 걸음 속도 일치)
// · AI가 그린 그림을 3D 공간에 세우고(세로축만 카메라를 향함), 조명 계산 없이 그린다(휴대폰 부담 최소화).
// · 화면 이동 속도 = 걷기 영상의 보폭 ÷ 걸음 주기 → 발이 미끄러지지 않는다.
import * as THREE from 'three'
import type { Loaded, TerrainImgs } from './assets'
import { Player, blobTexture, type PlayerChar } from './player'
import { Batch, windTime, playerPos, type BB } from './billboard'
import { Signs } from './signs'
import type { WorldArt } from './worldart'
import { Life } from './life'
import { Mist } from './mist'
import { Squirrels, HARE, PHEASANT, RACCOON } from './squirrel'
import { Items, type ItemKind } from './items'
import { buildCourse, landScatter, STOP_D, GATE_D, BAMBOO, ZONES, zoneIndex, REST, DEER_D, STOP2_D, PAGODA_D, GATE2_D } from './course'
import atlas from './atlas.json'
import sprites from './sprites.json'
import { frame, toWorld, groundAt, heightAt, gradeAt, buildTerrain, ribbon, wallStrip, D_MIN, RIVER, BRIDGE, archAt, walkY, onBridge, riverDist, POND, STAIRS, PLAZA, pondDist, PATH, PATH_N, narrowAt, onStones, STONE_GAP, STONE_TOP, flatW, inClimb, climbGrade, rideAt, walkBands, clampBands, branchCenter, metricAt } from './track'
import { Rides } from './rides'
import { buildHanok, Mesher, meshOf } from './hanok'
import { buildRoom, toLocal, toWorldXZ, ROOM_DY, type Room } from './room'
import { Treasures } from './treasure'
import { Npcs } from './npc'
import { AraShop } from './ara'
import { regionAt, palette, fix } from './variety'
import { loadLand, loadFlow, loadSky, loadKit, loadOb, loadProps, loadCaveRock, loadSurf, loadFacade, loadTrees } from './worldart'
import { Guide } from './guide'
import { buildLand, makePads, padGround, landAbs, landPathDist, themeOf, inPond, bldAt, LAND_D0, LAND_D1, type Land, type Bld } from './land'
import { setLandHook, setPadHook, locate, type LandSplat } from './track'
import { Places } from './places'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** v9: 달리기 빠르기(걷기의 배수) — 걷기 영상도 같은 배율로 빨라져 발이 미끄러지지 않는다 */
export const RUN_MUL = 3.2   // v10.1: 휴대폰 의견「달리기가 느리다」→ 1.9 에서 3.2 로
/** v10 점프: 높이 약 0.78m, 공중 약 0.8초 */
const JUMP_V = 3.9, GRAVITY = 9.8
/** 그 자리에서 길 옆으로 갈 수 있는 거리(다리·돌길·계단은 좁게, 마당은 넓게) */
function sideLimit(d: number) {
  if (rideAt(d)) return 0.3            // v31 뗏목·학 위
  if (onBridge(d)) return 1.25
  if (onStones(d) && d > RIVER.d0 - 0.6 && d < RIVER.d1 + 0.6) return 0.55   // v27 징검돌 위
  const nw = narrowAt(d); if (nw > 0) return nw
  if (d > POND.d0 - 0.7 && d < POND.d1 + 0.7) return POND.walk - 0.3
  if (d > STAIRS.d0 - 0.3 && d < STAIRS.d1 + 0.3) return STAIRS.w / 2 - 0.3
  if (d > GATE_D - 1.5 && d < GATE_D + 1.5) return 1.5
  if (d >= PLAZA.d0) return PLAZA.half - 1
  return 2.2
}
import { Keeper } from './keeper'
import { propSpots, propItems, caveRockItems } from './props'
import { buildObstacles, restyleObstacles, type Obstacle } from './obstacles'
import { MAX_PETALS, TIERS, type Tier, type TierCfg } from './quality'

const GW = 9                                   // 가운데 땅(길 포함) 폭
const GL = GW * 939 / 1024                     // 땅 그림 한 장의 길이
export const LANE = 1.2
/** 걷기 영상 1주기(18프레임 ÷ 12fps = 1.5초) 동안 두 걸음 = 1.5m → 초당 1.0m */
export const STRIDE = 1.5
export const CYCLE_SEC = sprites.walk.frames / sprites.walk.fps
export const WALK_SPEED = STRIDE / CYCLE_SEC
const FP_SPEED_MUL = 1.15
const BOB_Y = 0.016, BOB_X = 0.012            // 1인칭 흔들림 크기(m)
// v16: 첫 발이 닿는 위치는 player.contact(걷기 그림 장 수에 따라 다름)                      // 1인칭(다리가 안 보임)에서는 조금 더 경쾌하게
const FOV = +(new URLSearchParams(location.search).get('fov') ?? 62) || 62   // v47.4 혜화 님 B 「넓고 시원하게」 55 → 62   // ?fov= 은 시안 비교용
const SKY_IMG_ASPECT = 1080 / 1920, SKY_HORIZON_IMG = 0.62
// v41 한낮 하늘 파노라마(ChatGPT, 2:1, 양 끝 이어짐): 고개·길 방향을 따라 하늘이 돈다. 산 아래끝(지평선)은 그림의 0.985
const PANO_ASPECT = 2, PANO_HORIZON = 0.985
// 안개: 흰색이 아니라 숲의 푸른 회색. 장소에 따라 색이 바뀐다(계곡은 물빛, 대나무 숲은 초록).
const FOG = new THREE.Color('#c9d3d2')
const FOG_STREAM = new THREE.Color('#b4c8c3')
const FOG_BAMBOO = new THREE.Color('#9fb197')
const FOG_TEMPLE = new THREE.Color('#d3d0c4')     // v8 경내: 따뜻한 회백색
/** 도인 자리: 멈추는 곳보다 3.4m 앞, 길 오른쪽(수행자와 마주 보는 거리) */
export const KEEPER = { x: 1.45, d: STOP_D + 3.4, h: 1.86 }
/** v17 천왕문 큰스님(덩치 큰 어른 스님) — 석탑 마당 멈춤 자리 앞 */
const MIST_DENS: Record<string, number> = { '숲길 입구': 0.55, '벚꽃길': 0.25, '맑은 계곡': 1, '대나무 숲': 0.8, '고요한 쉼터': 0.45, '천불암 가는 길': 0.6, '전나무 숲길': 1, '연못가': 0.9, '돌계단': 0.5, '석탑 마당': 0.3 }
export const BIGMONK = { x: 1.5, d: STOP2_D + 3.4, h: 2.0 }
/** v32.2 첫 관문(천불암)을 지나면 길 옆에서 맞아 주는 단호스님(제1세계) */
/** v32.3 수행자가 합장을 시작하고 스님이 답례하기까지(초) */
const REPLY_LEAD = 0.7
export const GUIDE = { x: -0.95, d: GATE_D + 15, h: 1.7 }   // 합장할 때 뒤로 물러나는 카메라가 문빛(GATE_D+4 까지)에 걸리지 않을 만큼 안쪽
/** v32.2 문 위 현판(그림 속 빈 판자 자리, 그림 크기에 대한 비율)에 관문 이름을 쓴다 */
const PLAQUE = { x0: 0.396, x1: 0.606, y0: 0.287, y1: 0.366 }
/** v34 세계마다 다른 문 그림(public/assets/wgate{n}.webp · wgate{n}_open.webp) — 현판 자리 [x0, x1, y0, y1](그림 비율) */
export interface GateArt { gate: HTMLImageElement; open: HTMLImageElement; plaque: number[]; plaqueOpen: number[]; w?: number
  /** v34 문 안 경내도 세계마다: 천왕문(닫힘·열림) · 석탑 */
  inner?: { cheon: HTMLImageElement; cheonOpen: HTMLImageElement; pagoda?: HTMLImageElement; w2?: number } }
function plaque(im: HTMLImageElement, text: string, y0 = PLAQUE.y0, y1 = PLAQUE.y1, x0 = PLAQUE.x0, x1 = PLAQUE.x1): HTMLImageElement | HTMLCanvasElement {
  if (!text) return im
  const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d'); if (!g) return im
  g.drawImage(im, 0, 0)
  const bx = x0 * W, bw = (x1 - x0) * W, by = y0 * H, bh = (y1 - y0) * H
  // 글자 수에 맞춰 크기와 자간(현판처럼 넉넉하게)
  const n = [...text].length, size = Math.min(bh * 0.66, (bw * 0.84) / (n + (n - 1) * 0.35))
  g.font = `700 ${size}px "Nanum Myeongjo","Noto Serif KR","AppleMyungjo","Batang",serif`
  g.textBaseline = 'middle'; g.textAlign = 'center'
  const gap = size * 1.35, cx = bx + bw / 2, cy = by + bh / 2 + size * 0.04
  ;[...text].forEach((ch, i) => {
    const x = cx + (i - (n - 1) / 2) * gap
    g.fillStyle = 'rgba(25,12,4,0.75)'; g.fillText(ch, x + size * 0.04, cy + size * 0.05)   // 새긴 그림자
    const gr = g.createLinearGradient(0, cy - size / 2, 0, cy + size / 2)
    gr.addColorStop(0, '#fff1b8'); gr.addColorStop(0.5, '#e2b85a'); gr.addColorStop(1, '#a9782a')
    g.fillStyle = gr; g.fillText(ch, x, cy)
  })
  return cv
}
const CAM3 = { y: 3.0, back: 6.4, lookY: 2.8, ahead: 12 }   // v47.4 B 「넓고 시원하게」   // v41 혜화 님 「하늘도 안보이고」: 조금 낮게·멀리 보아 화면 위 1/4 쯤 하늘이 보이게
{ const c = new URLSearchParams(location.search).get('cam'); if (c) { const [y, back, lookY, ahead] = c.split(',').map(Number); Object.assign(CAM3, { y, back, lookY, ahead }) } }   // v21·v22: 카메라를 올리고 가까운 땅을 보게 해 캐릭터가 화면 가운데쯤(발 약 67%, 머리 약 48%) → 엄지와 멀리
const VIEW_SHIFT = +(new URLSearchParams(location.search).get('vs') ?? 0.15) || 0.15,   // v47.4 B: 아바타는 단추 바로 위
  VIEW_SHIFT_MAX = 0.42   // v46.4 아바타를 더 위로(단추와 겹치지 않게) · v47.2 「하늘이 안 보인다, 조금 내려와도 된다」 0.36 → 0.27
const CAM1 = { y: 1.62, back: -0.1, lookY: 1.32, ahead: 10 }

const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const rand = (a: number, b: number) => a + Math.random() * (b - a)

function mkTex(img: HTMLImageElement | HTMLCanvasElement, o: { wrapS?: THREE.Wrapping; wrapT?: THREE.Wrapping; aniso?: number } = {}) {
  const t = new THREE.Texture(img as HTMLImageElement)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = o.wrapS ?? THREE.ClampToEdgeWrapping
  t.wrapT = o.wrapT ?? THREE.ClampToEdgeWrapping
  t.anisotropy = o.aniso ?? 1
  t.needsUpdate = true
  return t
}
function radial(size: number, stops: [number, string][]) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size
  const g = cv.getContext('2d')!; const r = size / 2
  const gr = g.createRadialGradient(r, r, 0, r, r, r)
  for (const [o, c] of stops) gr.addColorStop(o, c)
  g.fillStyle = gr; g.fillRect(0, 0, size, size)
  return cv
}
function petalCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32
  const g = cv.getContext('2d')!
  g.translate(16, 16); g.rotate(0.6)
  const gr = g.createRadialGradient(0, 0, 1, 0, 0, 12)
  gr.addColorStop(0, 'rgba(255,236,242,1)'); gr.addColorStop(0.7, 'rgba(247,180,200,0.95)'); gr.addColorStop(1, 'rgba(247,180,200,0)')
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 11, 6, 0, 0, Math.PI * 2); g.fill()
  return cv
}
/** 가장자리가 부드럽게 사라지는 흑백 마스크(alphaMap 용) */
function edgeMask(w: number, h: number, ex: number, ey: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')!; const id = g.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = ex > 0 ? smooth(Math.min(x, w - 1 - x) / (w * ex)) : 1, fy = ey > 0 ? smooth(Math.min(y, h - 1 - y) / (h * ey)) : 1
    const v = Math.round(255 * fx * fy), i = (y * w + x) * 4
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255
  }
  g.putImageData(id, 0, 0)
  return new THREE.CanvasTexture(cv)
}

/** v8 돌계단 한 칸(위: 밟는 면, 아래 끝: 다음 칸과의 그늘진 턱) — 길이 방향으로 반복 */
function stepCanvas() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64
  const g = cv.getContext('2d')!
  const gr = g.createLinearGradient(0, 0, 0, 64)
  gr.addColorStop(0, '#8d877b'); gr.addColorStop(0.16, '#b9b2a3'); gr.addColorStop(0.8, '#c9c2b2'); gr.addColorStop(0.9, '#d8d1c1'); gr.addColorStop(1, '#6f6a60')
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64)
  let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 900; i++) { const v = 150 + R() * 70 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},${0.18 + R() * 0.2})`; g.fillRect(R() * 256, 6 + R() * 52, 1 + R() * 3, 1 + R() * 2) }
  // 돌 이음매(한 칸에 두세 장)
  g.fillStyle = 'rgba(70,64,56,.55)'; for (const x of [78 + R() * 20, 168 + R() * 20]) g.fillRect(x, 6, 2, 50)
  g.fillStyle = 'rgba(40,36,30,.5)'; g.fillRect(0, 0, 256, 3)
  return cv
}
/** v41 땅 길 그물 자리(흰색 = 길). 2048칸 = 땅 한 변 */
function landMaskCanvas(L: Land) {
  const W = 2048, cv = document.createElement('canvas'); cv.width = cv.height = W
  const g = cv.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, W, W)
  const px = (X: number) => (X - L.x0) / L.size * W, pz = (Z: number) => (Z - L.z0) / L.size * W, m = W / L.size
  g.lineCap = g.lineJoin = 'round'
  // 곳의 마당(절·마을·장터는 넓게, 들판은 엷게)
  for (const p of L.pois) {
    const a = p.kind === 'temple' || p.kind === 'market' ? 0.95 : p.kind === 'village' ? 0.7 : p.kind === 'field' || p.kind === 'grove' || p.kind === 'pond' ? 0 : 0.8
    if (!a) continue
    const rr = (p.kind === 'temple' ? p.r * 0.85 : p.kind === 'village' ? p.r * 0.45 : Math.min(7, p.r * 0.6)) * m
    const gr = g.createRadialGradient(px(p.X), pz(p.Z), rr * 0.6, px(p.X), pz(p.Z), rr)
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.beginPath(); g.arc(px(p.X), pz(p.Z), rr, 0, Math.PI * 2); g.fill()
  }
  // v49 찐빵집 넓은 마당(다져진 흙 마당)
  if (L.ara) {
    const A = L.ara, rr = A.r * m, gr = g.createRadialGradient(px(A.X), pz(A.Z), rr * 0.75, px(A.X), pz(A.Z), rr)
    gr.addColorStop(0, 'rgba(255,255,255,0.92)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.beginPath(); g.arc(px(A.X), pz(A.Z), rr, 0, Math.PI * 2); g.fill()
  }
  // v47.14 혜화 님 「길이 정말 길처럼 보이지 않는다」: 세 겹(바깥 흙 테두리 .3 · 길 폭 .72 · 가운데 닳은 곳 1)으로 그려
  //   셰이더가 길 가장자리를 또렷하게 자르고, 테두리 풀을 어둡게, 가운데를 밝게(많이 밟힌 곳) 칠한다
  for (const pass of [0, 1, 2]) for (const p of L.paths) {
    g.strokeStyle = pass === 2 ? '#fff' : pass ? 'rgb(184,184,184)' : 'rgb(77,77,77)'
    g.lineWidth = (pass === 2 ? p.w * 0.45 : p.w + (pass ? 0 : 1.4)) * m
    g.beginPath()
    p.pts.forEach((q, i) => i ? g.lineTo(px(q.X), pz(q.Z)) : g.moveTo(px(q.X), pz(q.Z)))
    g.stroke()
  }
  // v41.2 길마다 바닥이 다르다: 따로 그린 종류 그림(불투명)을 G 채널에 넣는다(0·85·170·255 = 그 세계 바닥 1~4번째, 마당은 0)
  const sv = document.createElement('canvas'); sv.width = sv.height = W
  const h = sv.getContext('2d')!; h.fillStyle = '#000'; h.fillRect(0, 0, W, W); h.lineCap = h.lineJoin = 'round'
  for (const [i, p] of L.paths.entries()) {
    const gk = pathStyle(L.n, i) * 85; h.strokeStyle = `rgb(${gk},${gk},${gk})`; h.lineWidth = (p.w + 5) * m
    h.beginPath(); p.pts.forEach((q, j) => j ? h.lineTo(px(q.X), pz(q.Z)) : h.moveTo(px(q.X), pz(q.Z))); h.stroke()
  }
  h.fillStyle = '#000'
  for (const p of L.pois) { const rr = p.r * 0.9 * m; h.beginPath(); h.arc(px(p.X), pz(p.Z), rr, 0, Math.PI * 2); h.fill() }
  if (L.ara) { h.beginPath(); h.arc(px(L.ara.X), pz(L.ara.Z), L.ara.r * 0.95 * m, 0, Math.PI * 2); h.fill() }
  const A = g.getImageData(0, 0, W, W), B = h.getImageData(0, 0, W, W)
  // v47.14 종류 경계의 흐린(안티에일리어싱) 칸은 이웃의 바른 값으로(중간 값이면 엉뚱한 바닥이 줄로 비친다)
  const ok = (v: number) => v === 0 || v === 85 || v === 170 || v === 255, D = B.data
  for (let i = 1; i < A.data.length; i += 4) {
    let v = D[i]
    if (!ok(v)) { v = 0; for (const o of [4, -4, W * 4, -W * 4, 8, -8, W * 8, -W * 8]) { const u = D[i + o]; if (u !== undefined && ok(u) && u > 0) { v = u; break } } }
    A.data[i] = v
  }
  g.putImageData(A, 0, 0)
  return cv
}
/** v41.2 길 하나하나의 바닥 종류(0~3): 이웃 길끼리 다르게 */
export const pathStyle = (n: number, i: number) => (i * 3 + n + (i >> 2)) % 4
/** 세계마다 길 바닥 네 가지 */
// v45 혜화 님 「돌길이 너무 많다」 → 돌 박석은 9세계 한 가지만, 나머지는 흙·풀·자갈·징검돌·나무 널·마사토
// v47.14 땅 위 길(world XZ 로 깔리는 무늬)은 방향이 없는 바닥만: 징검돌·나무 널·벽돌은 길 방향과 어긋나 보여서 뺐다
const SURF: string[][] = [
  ['dirt', 'pine', 'gravel', 'petal'], ['mossdirt', 'gravel', 'dirt', 'pine'], ['dirt', 'masa', 'gravel', 'petal'], ['sand', 'masa', 'gravel', 'dirt'], ['cave', 'crystal', 'gravel', 'dirt'],
  ['masa', 'leaf', 'dirt', 'pine'], ['masa', 'gravel', 'pine', 'dirt'], ['petal', 'masa', 'grass', 'gravel'], ['masa', 'gravel', 'dirt', 'leaf'], ['cloud', 'petal', 'crystal', 'masa']]
/** v45 세계마다 연못 가운데 길 · 안마당 바닥(회색 박석 대신) */
const POND_WALK = ['board', 'steps', 'board', 'gravel', 'steps', 'board', 'board', 'board', 'steps', 'petal']
const PLAZA_FLOOR = ['masa', 'masa', 'masa', 'sand', 'cave', 'masa', 'masa', 'petal', 'masa', 'cloud']
export const surfacesOf = (n: number) => SURF[Math.max(0, Math.min(9, n - 1))]
/** v41 땅 길 바닥 그림(세계마다): 흙·돌·모래·눈·동굴·구름 */
function surfaceCanvas(kind: string) {
  if (kind === 'stone') return pavingCanvas()
  if (kind === 'grass') {   // 풀밭에 발자국으로 닳은 흙 자국
    const cv = document.createElement('canvas'); cv.width = cv.height = 256
    const g = cv.getContext('2d')!
    let s = 29; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    g.fillStyle = '#7a9450'; g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${130 + R() * 30},${108 + R() * 20},${74 + R() * 14},.5)`; g.beginPath(); g.ellipse(70 + R() * 116, R() * 256, 6 + R() * 14, 4 + R() * 9, R() * 3, 0, 7); g.fill() }
    for (let i = 0; i < 1400; i++) { const x = R() * 256; if (x > 90 && x < 166 && R() < 0.7) continue; g.fillStyle = `rgba(${50 + R() * 50},${100 + R() * 60},${36 + R() * 24},.7)`; g.fillRect(x, R() * 256, 1.5, 4 + R() * 4) }
    return cv
  }
  if (kind === 'brick' || kind === 'board' || kind === 'steps') {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256
    const g = cv.getContext('2d')!
    let s = 17; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    if (kind === 'board') {   // 나무 널 길
      g.fillStyle = '#6a4a30'; g.fillRect(0, 0, 256, 256)
      for (let y = 0; y < 256; y += 32) { const v = 150 + R() * 40 | 0; g.fillStyle = `rgb(${v},${v * 0.72 | 0},${v * 0.48 | 0})`; g.fillRect(0, y + 2, 256, 28); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(80,50,30,.25)'; g.fillRect(R() * 256, y + 4 + R() * 24, 20 + R() * 50, 1) } g.fillStyle = 'rgba(40,26,16,.7)'; g.fillRect(40 + R() * 160, y + 12, 3, 3) }
    } else if (kind === 'brick') {   // 벽돌 길
      g.fillStyle = '#7a5a48'; g.fillRect(0, 0, 256, 256)
      for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const v = 150 + R() * 50 | 0; g.fillStyle = `rgb(${v},${v * 0.62 | 0},${v * 0.5 | 0})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28) }
    } else {   // 풀밭 위 징검돌
      g.fillStyle = '#6f8a48'; g.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${60 + R() * 40},${110 + R() * 50},${40 + R() * 20},.6)`; g.fillRect(R() * 256, R() * 256, 2, 5) }
      for (let k = 0; k < 4; k++) { const v = 168 + R() * 30 | 0, x = (k % 2) * 128 + 64, y = (k >> 1) * 128 + 64; g.fillStyle = `rgb(${v},${v - 4},${v - 14})`; g.beginPath(); g.ellipse(x + (R() - 0.5) * 20, y + (R() - 0.5) * 20, 40 + R() * 12, 32 + R() * 10, R() * 3, 0, 7); g.fill() }
    }
    return cv
  }
  const P: Record<string, [number[], number[]]> = { leaf: [[150, 104, 62], [196, 120, 52]], pine: [[118, 86, 58], [150, 112, 72]], masa: [[214, 196, 166], [186, 166, 134]], mossdirt: [[128, 116, 82], [96, 112, 70]], gravel: [[170, 164, 150], [120, 114, 104]], petal: [[200, 160, 150], [236, 196, 200]], crystal: [[150, 130, 190], [190, 180, 230]], dirt: [[150, 118, 82], [112, 86, 60]], sand: [[226, 196, 140], [196, 160, 104]], snow: [[236, 240, 246], [206, 214, 226]], cave: [[132, 120, 140], [96, 86, 104]], cloud: [[252, 236, 196], [236, 210, 150]] }
  const [a, b] = P[kind] ?? P.dirt
  const cv = document.createElement('canvas'); cv.width = cv.height = 256
  const g = cv.getContext('2d')!; g.fillStyle = `rgb(${a})`; g.fillRect(0, 0, 256, 256)
  let s = 5; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 1600; i++) { const t = R(), c = a.map((v, k) => Math.round(v + (b[k] - v) * t)); g.fillStyle = `rgba(${c},${0.25 + R() * 0.4})`; const r = 1 + R() * 4; g.beginPath(); g.arc(R() * 256, R() * 256, r, 0, 7); g.fill() }
  if (kind === 'dirt' || kind === 'masa' || kind === 'mossdirt' || kind === 'sand' || kind === 'gravel' || kind === 'petal' || kind === 'crystal') for (let i = 0; i < 90; i++) { const v = 150 + R() * 70 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 20})`; g.beginPath(); g.ellipse(R() * 256, R() * 256, 2 + R() * 4, 1.5 + R() * 3, R() * 3, 0, 7); g.fill() }
  return cv
}
/** v8 마당 박석(넓적한 돌을 엇갈려 깐 바닥) */
function pavingCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256
  const g = cv.getContext('2d')!
  g.fillStyle = '#8f897d'; g.fillRect(0, 0, 256, 256)
  let s = 11; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const rows = 4, rh = 256 / rows
  for (let y = 0; y < rows; y++) {
    let x = y % 2 ? -32 : 0
    while (x < 256) {
      const w = 52 + R() * 40, v = 176 + R() * 34 | 0
      g.fillStyle = `rgb(${v},${v - 6},${v - 16})`
      g.fillRect(x + 2, y * rh + 2, Math.min(w, 256 - x) - 4, rh - 4)
      if (x < 0) { g.fillRect(256 + x + 2, y * rh + 2, -x - 4, rh - 4) }
      for (let i = 0; i < 40; i++) { const q = v - 20 + R() * 40 | 0; g.fillStyle = `rgba(${q},${q - 5},${q - 14},.35)`; g.fillRect(x + 4 + R() * (w - 8), y * rh + 4 + R() * (rh - 8), 2, 2) }
      x += w
    }
  }
  return cv
}

/** v27 바위 무늬(절벽·동굴 벽·돌담·징검돌): 가로로 결이 진 회갈색 바위. 거울 반복으로 이음매를 숨긴다 */
function rockCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256
  const g = cv.getContext('2d')!
  let s = 23; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const gr = g.createLinearGradient(0, 0, 0, 256)
  gr.addColorStop(0, '#8a8174'); gr.addColorStop(0.5, '#7a7266'); gr.addColorStop(1, '#8d8377')
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256)
  // 결(층): 높이가 다른 띠
  for (let y = 0; y < 256;) {
    const h = 10 + R() * 26, v = 105 + R() * 50 | 0
    g.fillStyle = `rgba(${v},${v - 6},${v - 16},.55)`; g.fillRect(0, y, 256, h)
    g.fillStyle = 'rgba(40,34,28,.45)'; g.fillRect(0, y + h - 2, 256, 2)
    y += h
  }
  // 세로 갈라짐과 얼룩
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(35,30,25,${0.25 + R() * 0.3})`; g.lineWidth = 1 + R() * 1.5; g.beginPath(); let x = R() * 256, y = R() * 256; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 14; y += 8 + R() * 14; g.lineTo(x, y) } g.stroke() }
  for (let i = 0; i < 1400; i++) { const v = 80 + R() * 110 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},${0.12 + R() * 0.2})`; g.fillRect(R() * 256, R() * 256, 1 + R() * 4, 1 + R() * 3) }
  for (let i = 0; i < 18; i++) { const v = 70 + R() * 40 | 0; g.fillStyle = `rgba(${v + 10},${v + 22},${v - 4},.18)`; g.beginPath(); g.ellipse(R() * 256, R() * 256, 8 + R() * 22, 4 + R() * 10, 0, 0, Math.PI * 2); g.fill() }
  return cv
}

/** v27.1 세계별 문지기 그림 */
export interface KeeperArt { img: HTMLImageElement; cfg: unknown; h: number }

interface Lotus { g: THREE.Group; flower: THREE.Sprite; glow: THREE.Sprite; d: number; x: number; state: 0 | 1 | 2; f: number }

/** v47.20 세계별 땅 바위 그림(landN rock 8칸) 중 들판에 흩뿌리면 어색한 조형물 칸(폭포·석등·사당·계단·다리·탑·불상·과녁 등) */
const ODD_ROCK: Record<number, number[]> = { 1: [7], 2: [6], 3: [2], 4: [7], 5: [4, 6, 7], 6: [1], 7: [2, 7], 8: [1, 3, 4, 7], 9: [1, 2, 3, 4, 6], 10: [2] }
export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 260)
  readonly renderer: THREE.WebGLRenderer
  readonly player: Player
  private readonly tall: number
  d = 0; x = 0; targetX = 0; speed = 0
  private deckY = 0
  /** v45 길 안내(지도 목적지·도반) */
  nav: Guide | null = null
  signs: Signs | null = null
  /** 서 있을 수 있는 곳인가(비탈 무시) — 길 안내용 */
  canStand(X: number, Z: number) {
    const L = this.land, m = 6
    if (X < L.x0 + m || X > L.x0 + L.size - m || Z < L.z0 + m || Z > L.z0 + L.size - m) return false
    if (inPond(X, Z) || bldAt(X, Z, 0.9)) return false
    if (this.trunkAt(X, Z) && landPathDist(X, Z) > 0.3) return false
    const l = locate(X, Z)
    if (Math.abs(l.x) > sideLimit(l.d) && Math.abs(l.x) < 30 && (l.d > LAND_D1 || l.d < LAND_D0 - 30)) return false
    // v47.8 혜화 님 「목적지를 정하면 화살표를 따라 앞으로 나갈 수 없다」: 출발선 뒤 큰길(minD 뒤)은 걸어 들어갈 수 없는데
    //  길 안내는 그쪽으로 길을 냈다 → 출발에서 화살표가 뒤로 가고 아바타는 제자리걸음. 큰길 띠의 출발선 뒤는 못 서는 곳
    if (this.stage === 1 && Math.abs(l.x) <= sideLimit(l.d) + 0.3 && l.d < this.minD + 0.8) return false
    { const ax = Math.abs(l.x), lim = sideLimit(l.d)   // canRoam 과 같게: 길 양 끝(LAND_D0 앞·LAND_D1 뒤)에서는 큰길 곁(3m 안) 길 밖으로 못 나감
      if (this.stage === 1 && ax > lim + 0.3 && ax <= lim + 3 && (l.d < LAND_D0 + 0.5 || l.d > LAND_D1 - 0.5)) return false }
    // 큰길 반쪽을 막은 바윗돌 자리는 피해서 길을 낸다(통나무는 저절로 뛰어넘고, 큰 나무는 합장하면 열린다)
    for (const o of this.obstacles) if (o.kind === 'rock' && o.stage === this.stage && Math.abs(l.d - o.d) < o.depth / 2 + 0.4 && l.x > o.x0 - 0.4 && l.x < o.x1 + 0.4) return false
    if (l.d > RIVER.d0 - 1.2 && l.d < RIVER.d1 + 1.2 && Math.abs(l.x) < RIVER.half - 1 && PATH.crossing !== 'ice') return Math.abs(l.x) < 1.2
    return true
  }
  /** v45 몸 돌리는 빠르기(설정) */
  turnMul = 0.65
  private deckBase = new Map<Bld, number>()
  /** v45 이 자리의 정자 마루·건물 기단 윗면 높이(없으면 -Infinity) */
  deckAt(X: number, Z: number) {
    let top = -Infinity
    if (!this.land || this.room) return top
    for (const b of this.land.blds) {
      if (b.kind === 'cave') continue
      const dx = X - b.X, dz = Z - b.Z
      if (dx * dx + dz * dz > (b.w + b.dp + 4) ** 2 / 4) continue
      const c = Math.cos(-b.rot), s = Math.sin(-b.rot), lx = dx * c - dz * s, lz = dx * s + dz * c
      const ext = b.kind === 'pagoda' ? 0.4 : 0.8
      if (Math.abs(lx) > b.w / 2 + ext || Math.abs(lz) > b.dp / 2 + ext) continue
      let y = this.deckBase.get(b)
      if (y === undefined) {   // hanok.ts 와 같게: 네 귀퉁이·가운데 중 가장 낮은 땅
        y = Infinity
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const cc = Math.cos(b.rot), ss = Math.sin(b.rot), ax = sx * b.w / 2, az = sz * b.dp / 2; y = Math.min(y, groundAt(b.X + ax * cc - az * ss, b.Z + ax * ss + az * cc)) }
        this.deckBase.set(b, y)
      }
      const base = b.kind === 'stall' ? 0.25 : b.kind === 'house' ? 0.5 : b.kind === 'pagoda' ? 0.7 : 0.8
      const inner = (b.kind === 'pavilion' || b.kind === 'stall') && Math.abs(lx) < b.w / 2 && Math.abs(lz) < b.dp / 2
      top = Math.max(top, y + base - 0.4 + (inner ? 0.25 : 0))
    }
    return top
  }
  walking = false
  /** v9: 달리기(걷는 중 손가락을 더 밀면) */
  running = false
  /** v9: 몸이 길 방향에서 돌아간 각도(라디안, + 오른쪽). 한 바퀴 돌아 뒤도 볼 수 있다 */
  yaw = 0
  /** v9: 이 거리까지는 저절로 길 방향으로 걷는다(일주문 통과 등) */
  autoTo = -1
  /** v10 점프 높이(m)와 위로 솟는 빠르기 */
  jumpY = 0
  private jumpV = 0
  /** 낮은 장애물 앞에서 톡: 그 장애물 너머까지 폴짝 건너뛴다(한 손가락으로도 넘을 수 있게) */
  private hop: { from: number; to: number; t: number } | null = null
  private pendingHop = false
  get airborne() { return this.jumpY > 0 || this.jumpV > 0 }
  readonly obstacles: Obstacle[]
  /** v11 새 떼·나비·학 */
  readonly life: Life
  readonly mist: Mist
  readonly squirrels: Squirrels
  /** v17 산토끼(다람쥐와 같은 방식) */
  readonly hares: Squirrels
  readonly pheasants: Squirrels
  readonly raccoons: Squirrels
  /** v13 아이템 */
  readonly items: Items
  /** v31 뗏목·학·등불·회랑 */
  readonly rides: Rides
  /** v31 숨겨진 암자 */
  readonly places: Places
  private rideWas: 'raft' | 'crane' | null = null
  /** 동행의 바람(남은 초) · 마음의 방패(남은 개수) */
  boostT = 0
  /** v32 동행: 함께 걷는 사람과 빠르기 맞추기(0.82~1.25) */
  paceMul = 1
  shields = 0
  onItem?: (k: ItemKind) => void
  onShield?: () => void
  private obNear = new Set<Obstacle>()
  private obBlockT = 0
  private inPuddle: Obstacle | null = null
  onJump: (() => void) | null = null
  onLand: (() => void) | null = null
  onObstacleNear: ((o: Obstacle) => void) | null = null
  onBlocked: ((o: Obstacle) => void) | null = null
  onPuddle: ((o: Obstacle) => void) | null = null
  onTreeOpen: (() => void) | null = null
  /** 1구간 출발점 뒤로는 못 감 */
  private minD = -3
  arrived = false
  view: 'first' | 'third' = 'third'
  fp = 0                                       // 0 = 뒷모습(3인칭) … 1 = 1인칭
  bobScale = 1                                 // 걸음 흔들림(설정에서 끌 수 있음)
  lotusCount = 0
  readonly lotusTotal: number
  zone = -1
  tier: Tier
  cfg: TierCfg
  onLotus: ((n: number) => void) | null = null
  onDeer: (() => void) | null = null
  onZone: ((i: number) => void) | null = null
  onArrive: (() => void) | null = null
  onLost: (() => void) | null = null
  onAmb: ((forest: number, stream: number, bamboo: number) => void) | null = null
  onBridgeEnter: (() => void) | null = null
  onKeeperSeen: (() => void) | null = null
  /** v8: 석탑 마당 도착 */
  onCourtyard: (() => void) | null = null
  /** 1 = 일주문까지, 2 = 일주문 안(경내) */
  stage: 1 | 2 = 1
  /** 일주문을 지날 때 화면을 감싸는 빛(0~1, 화면 덮개에 쓰임) */
  passage = 0
  private gateParts: THREE.Object3D[] = []
  private wasOnBridge = false
  /** v27 이 장면을 만든 길(세계) 번호 · 안개 밝기 배수 */
  pathN = 1
  private fogMul = 1
  /** v27 길 안내(벼랑길·징검다리 등)를 처음 지날 때 */
  onPathNote: ((text: string) => void) | null = null
  private noteI = 0
  private wasClimb = false
  private keeperSeen = false

  private time = 0
  private sky: THREE.Mesh
  private skyTex: THREE.Texture
  private skyW = 1; private skyH = 1; private hfov = 0.6
  private batches: Batch[] = []
  /** v26 세계 그림으로 바꿀 수 있는 묶음과 원래 배치·원래 그림 */
  private skins: [Batch, BB[]][] = []
  private smallsB!: Batch
  private skinOrig: THREE.Texture[] | null = null
  private skinTex: THREE.Texture[] = []
  /** v26 세계 n 의 그림(없으면 제1세계 그림으로 되돌림). 그리기 횟수는 늘지 않는다 */
  setArt(n: number, art: { sheet: HTMLImageElement; far?: HTMLImageElement; uv: WorldArt } | null) {
    const all: [Batch, BB[]][] = [...this.skins, [this.smallsB, this.smallsList]]
    const mats = all.map(([b]) => (b.meshes[0].material as THREE.ShaderMaterial).uniforms.map.value as THREE.Texture)
    this.skinOrig ??= mats
    for (const t of this.skinTex) t.dispose()
    this.skinTex = []
    if (!art) { all.forEach(([b, items], i) => b.restyle(this.skinOrig![i], items)); this.applyFlowers(); return }
    const sheet = mkTex(art.sheet, { aniso: 2 }); this.skinTex.push(sheet)
    const far = art.far ? mkTex(art.far, { aniso: 2 }) : null; if (far) this.skinTex.push(far)
    const U = art.uv
    const trees = U.tree.length ? U.tree : U.big, bigs = U.big.length ? U.big : U.small, smalls = U.small.length ? U.small : bigs
    const tall = U.fac.filter(u => u[4] < 0.85), wide = U.fac.filter(u => u[4] >= 0.85)
    let seed = n * 7919
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const pickOf = (l: number[][]) => l[Math.floor(rnd() * l.length) % l.length]
    // v43 큰길 나무·바위도 구역(22m 마디)마다 다른 조합으로
    const pickReg = (l: number[][], it: BB) => { if (l.length < 4) return pickOf(l); const k = 3, pal = palette(regionAt(it.x, it.z), l.length, k, 4); return l[pal[Math.floor(fix(it.x, it.z, 2) * k) % k]] }
    const narrow = trees.filter(u => u[4] < 0.75).length ? trees.filter(u => u[4] < 0.75) : [trees.reduce((a, u) => u[4] < a[4] ? u : a, trees[0])]
    all.forEach(([b, items], bi) => {
      // 대나무 회랑은 세계 그림에 대나무가 없으니 1/3만 가는 나무로 바꾸고 나머지는 숨긴다(길 옆이 답답하지 않게)
      if (b === this.skins[3]?.[0]) {
        b.restyle(sheet, items.map(it => {
          if (rnd() > 0.34) return { w: 0, h: 0, uv: narrow[0] }
          const uv = pickOf(narrow), h = Math.min(9, Math.max(5, it.h)) * (0.85 + rnd() * 0.25)
          return { w: Math.min(h * uv[4], 3.6), h, uv }
        }))
        return
      }
      if (items[0]?.r === 'far') {
        if (!far) { b.restyle(this.skinOrig![bi], items); return }
        const a = art.uv.far ?? 1.78
        b.restyle(far, items.map(it => { const h = it.h * 1.15; return { w: h * a, h, uv: [0, 0, 1, 1] } }))
        return
      }
      b.restyle(sheet, items.map(it => {
        const role = it.r ?? 'small'
        let uv: number[], h: number
        if (role === 'tree') { uv = pickReg(trees, it); h = Math.min(12.5, Math.max(5.5, it.h)) * (0.85 + rnd() * 0.3); h = Math.min(h, 5.8 / uv[4]) }   // 옆으로 넓은 나무는 길을 덮지 않게 폭 5.8m 까지
        else if (role === 'big') { uv = pickReg(bigs, it); h = 1.1 + rnd() * 1.9; h = Math.min(h, 3.6 / uv[4]) }
        else if (role === 'fac') { uv = pickOf(tall.length ? tall : U.fac.length ? U.fac : bigs); h = 1.5 + rnd() * 0.7 }
        else if (role === 'facw') { uv = pickOf(wide.length ? wide : U.fac.length ? U.fac : bigs); h = (uv[4] >= 0.85 ? 3.2 : 2.4) + rnd() * 1.0 }
        else { uv = pickOf(smalls); h = Math.min(1.25, Math.max(0.35, it.h)) * (0.9 + rnd() * 0.35) }
        return { w: h * uv[4], h, uv }
      }))
    })
    this.applyFlowers()
  }
  private smallsList: BB[] = []
  private flowArt: { tex: THREE.Texture; uv: number[][] } | null = null
  /** v43 길가 풀꽃을 그 세계 풀꽃 그림으로: 구역마다 다른 3가지 조합, 위치로 고정(다시 그려도 같음) */
  private applyFlowers() {
    const f = this.flowArt; if (!f || !this.smallsB) return
    const regs = new Map<string, number[]>()
    this.smallsB.restyle(f.tex, this.smallsList.map(it => {
      const key = `${Math.round(it.x / 4)},${Math.round(it.z / 4)}`
      let pal = regs.get(key); if (!pal) { pal = palette(regionAt(it.x, it.z), f.uv.length, 3, 2); regs.set(key, pal) }
      const uv = f.uv[pal[Math.floor(fix(it.x, it.z) * 3) % 3]]
      const h = Math.min(1.05, Math.max(0.38, it.h)) * (0.85 + fix(it.z, it.x, 1) * 0.35)
      return { w: h * uv[4], h, uv }
    }))
  }
  private waterTex: THREE.Texture
  private waterTex2: THREE.Texture
  private pondTex!: THREE.Texture
  readonly keeper: Keeper
  /** v17 천왕문 큰스님 */
  bigmonk: Keeper
  /** v32.2 첫 관문을 지나면 맞아 주는 단호스님(제1세계만) */
  guide: Keeper | null = null
  private greetBig = false
  private greetKeeper = false
  private gateGlow: THREE.Sprite
  private gateOpenMat: THREE.MeshBasicMaterial
  private gateOpenT = -1                       // -1 = 닫힘, 0~1 = 열리는 중/열림
  /** v16 제2관문 천왕문: 열린 문 그림(처음엔 투명) / 열림 진행 */
  private gate2OpenMat!: THREE.MeshBasicMaterial
  private gate2Glow!: THREE.Sprite
  private gate2OpenT = -1
  private gate2Mats: THREE.MeshBasicMaterial[] = []
  /** 일주문 밖(1구간)에서는 숨김 → draw call 아낌 */
  private gate2Parts: THREE.Object3D[] = []
  gateOpened = false
  private lotus: Lotus[] = []
  private deer = { d: DEER_D, shown: false }
  private petals: THREE.Points
  private petalPos: Float32Array
  private petalPh: Float32Array
  private ambT = 0
  private bowPending: (() => void) | null = null
  land!: Land

  /** v43 세계마다 다른 천왕문 큰스님 그림으로 바꾼다(sageN.webp 칸 0) */
  setBig(art: KeeperArt) {
    const old = this.bigmonk, aniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy())
    const k = new Keeper(art.img, art.h, aniso, art.cfg as typeof sprites.keeper_bow, 1)
    k.group.position.copy(old.group.position); k.group.visible = old.group.visible
    this.scene.remove(old.group); old.dispose(); this.scene.add(k.group); this.bigmonk = k
  }
  constructor(readonly canvas: HTMLCanvasElement, loaded: Loaded, tier: Tier, char?: PlayerChar, terr?: TerrainImgs, keeperArt?: KeeperArt, gateName = '', guideArt?: KeeperArt, gateArt?: GateArt) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    this.tier = tier; this.cfg = TIERS[tier]
    const img = loaded.images
    // v8.1: 낮음이 아니면 계단 현상(가장자리 톱니) 줄이기
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: tier !== 'low', alpha: false, powerPreference: 'high-performance' })
    this.renderer.setClearColor(FOG)
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.onLost?.() })
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())

    this.scene.background = FOG.clone()
    this.scene.fog = new THREE.Fog(FOG.clone(), 26, 100)
    this.scene.add(this.camera)

    // 하늘(카메라에 붙인 판 — 지평선 위치는 매 프레임 카메라 기울기에 맞춘다)
    this.skyTex = mkTex(img.sky_day, { wrapS: THREE.RepeatWrapping })
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.skyTex, depthTest: false, depthWrite: false, fog: false }))
    this.sky.renderOrder = -10
    this.camera.add(this.sky)
    void loadSky(PATH_N).then(im => { if (im) { this.skyTex.image = im; this.skyTex.needsUpdate = true } })

    // 땅: 가운데 흙길 + 양옆 풀밭(거울 반복). 코스가 정해져 있으므로 움직이지 않는 판 하나씩.
    // v6: 굽이치며 오르는 산길 — 땅은 언덕·비탈이 있는 격자, 흙길은 길을 따라 휘는 띠
    const rockTex = mkTex(terr?.rock ?? rockCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
    const groundTex = terr?.ground ? mkTex(terr.ground, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
      : mkTex(img.grass_l, { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, aniso })
    // v41 넓은 땅(1구간 바깥 길 둘레 약 500m): 곳·길 그물·건물 자리를 정하고, 땅 높이에 언덕을 건다
    const land = buildLand(PATH_N); setLandHook(landAbs); this.land = land
    setPadHook(null); makePads(groundAt); setPadHook(padGround)   // v47.13 건물 자리를 평평하게(땅에 묻히지 않게)
    // v45.7 교차로 이정표
    this.signs = new Signs(this.scene, land, [-8, STOP_D - 4])
    this.nav = new Guide({ land, scene: this.scene, canStand: (X, Z) => this.canStand(X, Z), groundY: (X, Z) => Math.max(groundAt(X, Z), this.deckAt(X, Z)), me: () => this.room ? null : this.pos(), roadD: [-1, STOP_D - 2] })
    const splat: LandSplat = { x0: land.x0, z0: land.z0, size: land.size, mask: mkTex(landMaskCanvas(land)), tex: mkTex(surfaceCanvas(surfacesOf(PATH_N)[0]), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso }), tex2: surfacesOf(PATH_N).slice(1).map(k => mkTex(surfaceCanvas(k), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })), tile: 2.2, rim: PATH_N === 5 || PATH_N === 10 ? 0.25 : 1 }
    splat.mask.colorSpace = THREE.NoColorSpace
    // v47.14 그림 길 바닥이 오면 바꿔 끼운다(오기 전에는 그려 둔 임시 바닥)
    for (const [i, k] of surfacesOf(PATH_N).entries()) { const t = i ? splat.tex2![i - 1] : splat.tex; void loadSurf(k).then(im => { if (im && this.land === land) { t.image = im; t.needsUpdate = true } }) }
    this.scene.add(buildTerrain(groundTex, this.land.n ? 3.4 : 2.5, 62, rockTex, terr?.ground ? terr.tile : undefined, splat))
    this.pathN = PATH_N; this.fogMul = PATH.fog ?? 1
    // 흙길: 다리 구간은 비우고 앞뒤 두 토막(무늬가 이어지도록 v 오프셋 맞춤)
    const pd0 = D_MIN, pd1 = PLAZA.d0 + 1
    const roadMask = edgeMask(128, 4, 0.2, 0)
    // v8: 다리 구간과 연못 가운데 돌길 구간은 흙길을 비운다. v27.1 절벽 오르기 구간도 비우고, 조각들은 한 묶음(그리기 1번)
    {
      const cuts: [number, number][] = [[BRIDGE.d0 + 0.4, BRIDGE.d1 - 0.4] as [number, number], [POND.d0 - 0.3, POND.d1 + 0.3] as [number, number], ...(PATH.climbs ?? []).map(c => [c[0] - 0.15, c[1] + 0.15] as [number, number])].sort((a, b) => a[0] - b[0])
      const pieces: [number, number][] = []; let at = pd0
      for (const [c0, c1] of cuts) { if (c0 > at + 0.5) pieces.push([at, c0]); at = Math.max(at, c1) }
      if (pd1 > at + 0.5) pieces.push([at, pd1])
      // 좁은 길(벼랑길·동굴)은 흙길도 좁게
      const half = (d: number) => { const n = narrowAt(d); return n > 0 ? Math.min(GW / 2, n + 1.1) : GW / 2 }
      const rt = PATH.roadTex, tileL = rt ? rt[1] : GL
      const geos = pieces.map(([a0, a1]) => {
        const g = ribbon(a0, a1, d => -half(d), d => half(d), 0.02, 0.5, tileL)
        const uv = g.attributes.uv as THREE.BufferAttribute
        for (let i = 0; i < uv.count; i++) { uv.setY(i, uv.getY(i) + (a0 - pd0) / tileL); if (rt) uv.setX(i, uv.getX(i) * GW / rt[1]) }
        return g
      })
      const src = !rt ? img.path : rt[0] === 'paving' ? pavingCanvas() : rt[0].startsWith('g_') ? surfaceCanvas(rt[0].slice(2)) : terr?.road ?? img.path
      const t = mkTex(src, { wrapS: rt ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping, aniso })
      if (rt?.[0].startsWith('g_')) void loadSurf(rt[0].slice(2)).then(im => { if (im) { t.image = im; t.needsUpdate = true } })   // v47.14 그림 바닥
      const road = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({
        map: t, color: PATH.roadTint ?? '#ffffff', transparent: true, alphaMap: roadMask, depthWrite: false, opacity: PATH.road ?? 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))
      road.renderOrder = 0
      this.scene.add(road)
      // v41 갈림길 흙길(험한 길·숨은 오솔길): 갈라졌다가 다시 만나는 띠
      if (PATH.branches?.length) {
        const bg = PATH.branches.map(b => {
          const e = b.dead ? b.d1 : b.d1, c = (d: number) => branchCenter(b, d), hw = b.w + 0.35
          const g = ribbon(b.d0 + 2, e, d => c(d) - hw, d => c(d) + hw, 0.025, 0.5, tileL)
          const uv = g.attributes.uv as THREE.BufferAttribute
          for (let i = 0; i < uv.count; i++) { uv.setY(i, uv.getY(i) + (b.d0 - pd0) / tileL); if (rt) uv.setX(i, uv.getX(i) * hw * 2 / rt[1]) }
          return g
        })
        const br = new THREE.Mesh(mergeGeometries(bg), road.material); br.renderOrder = 0; this.scene.add(br)
      }
    }
    // v27.1 절벽 오르기: 바위 벽 판 + 가운데 밧줄(정점 색으로 한 묶음)
    if (PATH.climbs?.length) {
      const geos: THREE.BufferGeometry[] = []
      const tint = (g: THREE.BufferGeometry, r: number, gg: number, b: number) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }
      for (const [c0, c1] of PATH.climbs) {
        const wall = ribbon(c0 - 0.5, c1 + 0.3, -3.2, 3.2, 0.03, 0.05)
        const uv = wall.attributes.uv as THREE.BufferAttribute, pos = wall.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < uv.count; i++) { uv.setX(i, uv.getX(i) * 6.4 / 3.5); uv.setY(i, pos.getY(i) / 3.5) }
        geos.push(tint(wall, 1, 1, 1))
        for (const rx of [-0.35, 0.4]) geos.push(tint(ribbon(c0 - 0.6, c1 + 0.5, rx - 0.045, rx + 0.045, 0.1, 0.05), 0.55, 0.38, 0.22))
      }
      const rt2 = mkTex(terr?.rock ?? rockCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
      const cl = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: rt2, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
      cl.renderOrder = 1; this.scene.add(cl)
    }

    // v7: 길을 가로질러 흐르는 강(오른쪽→왼쪽으로 흐름) + 무지개 모양 나무다리
    this.waterTex = mkTex(img.water, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
    const rw = RIVER.half * 2, rl = RIVER.d1 - RIVER.d0 + 3
    this.waterTex.repeat.set(rw / 2.6, rl / 2.6)
    const ice = PATH.crossing === 'ice'
    const water = new THREE.Mesh(ribbon(RIVER.d0 - 1.5, RIVER.d1 + 1.5, -RIVER.half, RIVER.half, -RIVER.water, 0.5), new THREE.MeshBasicMaterial({
      map: this.waterTex, color: ice ? '#ffffff' : '#e4f6f2', transparent: true, opacity: ice ? 0.98 : 0.96, alphaMap: edgeMask(256, 16, 0.12, 0), depthWrite: false }))
    if (ice) { (water.material as THREE.MeshBasicMaterial).color.setRGB(1.25, 1.3, 1.35) }
    water.renderOrder = 2
    // 물빛 반짝임(같은 물 그림을 반대 방향으로 천천히 흘려 겹침)
    this.waterTex2 = this.waterTex.clone(); this.waterTex2.needsUpdate = true
    this.waterTex2.repeat.set(rw / 4.1, rl / 4.1)
    const sheen = new THREE.Mesh(water.geometry, new THREE.MeshBasicMaterial({
      map: this.waterTex2, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, alphaMap: water.material.alphaMap }))
    sheen.position.y = 0.01; sheen.renderOrder = 2
    this.scene.add(water, sheen)

    if (PATH.crossing === 'bridge') {
      const B = BRIDGE, bh = B.w / 2, deckY = (d: number) => archAt(d) + 0.06
      const deckTex = mkTex(img.bridge_deck, { wrapT: THREE.RepeatWrapping, aniso })
      deckTex.repeat.set(1, (B.d1 - B.d0) / (B.w * 0.9))
      const deck = new THREE.Mesh(ribbon(B.d0, B.d1, -bh, bh, deckY, 0.25), new THREE.MeshBasicMaterial({ map: deckTex }))
      deck.renderOrder = 3
      // 옆판(널판 두께) — 어둡게
      const sideTex = mkTex(img.bridge_deck, { wrapS: THREE.RepeatWrapping, aniso })
      sideTex.repeat.set(1 / 1.4, 0.12)
      const sideMat = new THREE.MeshBasicMaterial({ map: sideTex, color: '#7d5e40', side: THREE.DoubleSide })
      const beamY0 = (d: number) => archAt(d) - 0.3
      for (const sx of [-1, 1]) this.scene.add(new THREE.Mesh(wallStrip(B.d0, B.d1, sx * bh, beamY0, deckY, 0.25), sideMat))
      // 난간(기둥 사이로 물과 숲이 보임)
      const railH = 0.95, tileL = railH * atlas.single.bridge_rail
      const railTex = mkTex(img.bridge_rail, { wrapS: THREE.RepeatWrapping, aniso })
      railTex.repeat.set(1 / tileL, 1)
      const railMat = new THREE.MeshBasicMaterial({ map: railTex, transparent: true, alphaTest: 0.45, side: THREE.DoubleSide })
      const rl0 = B.d0 + 0.35, rl1 = B.d1 - 0.35
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(wallStrip(rl0, rl1, sx * (bh - 0.06), deckY, (d: number) => deckY(d) + railH, 0.25), railMat)
        rail.renderOrder = 6; this.scene.add(rail)
      }
      // 다리 기둥(물속으로)
      const piers = [B.d0 + 3.6, (B.d0 + B.d1) / 2, B.d1 - 3.6]
      const pierMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 1, 0.26), new THREE.MeshBasicMaterial({ color: '#4d3a28' }), piers.length * 2)
      let pi = 0
      for (const pd of piers) for (const sx of [-1, 1]) {
        const f = frame(pd), X = f.x + Math.cos(f.th) * sx * (bh - 0.2), Z = f.z + Math.sin(f.th) * sx * (bh - 0.2)
        const top = f.y + archAt(pd) - 0.2, bot = f.y - RIVER.depth
        m4.compose(v3.set(X, (top + bot) / 2, Z), q.setFromAxisAngle(up, -f.th), s3.set(1, top - bot, 1)); pierMesh.setMatrixAt(pi++, m4)
      }
      this.scene.add(deck, pierMesh)
    }
    // v27 징검다리: 강바닥에서 솟은 납작한 돌(한 묶음 = 그리기 1번)
    if (PATH.crossing === 'stones' || PATH.crossing === 'lotus') {
      const lotusPads = PATH.crossing === 'lotus'   // v31 연꽃 발판: 물 위에 뜬 넓은 연잎
      const geo = lotusPads ? new THREE.CylinderGeometry(0.62, 0.6, 1, 14, 1) : new THREE.CylinderGeometry(0.46, 0.6, 1, 10, 1)
      const cols = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < geo.attributes.position.count; i++) {
        const y = geo.attributes.position.getY(i), ny = geo.attributes.normal.getY(i)
        const v = ny > 0.9 ? 1.08 : y > 0 ? 0.78 : 0.42
        cols[i * 3] = v; cols[i * 3 + 1] = v; cols[i * 3 + 2] = v * 0.97
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      const n = Math.ceil((RIVER.d1 - RIVER.d0 + 2.4) / STONE_GAP) + 1
      const stones = new THREE.InstancedMesh(geo, lotusPads ? new THREE.MeshBasicMaterial({ color: '#5f9a48', vertexColors: true })
        : new THREE.MeshBasicMaterial({ map: mkTex(terr?.stone ?? rockCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), color: terr?.stone ? '#ffffff' : '#b8b2a6', vertexColors: true }), n)
      const buds = lotusPads ? new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.3, 7), new THREE.MeshBasicMaterial({ color: '#f2a6c2' }), n) : null
      let bk = 0
      let k = 0
      for (let d = RIVER.d0 - 1.2; d <= RIVER.d1 + 1.2 + 1e-6 && k < n; d += STONE_GAP) {
        const f = frame(d), x = (k % 2 ? 0.2 : -0.2), X = f.x + Math.cos(f.th) * x, Z = f.z + Math.sin(f.th) * x
        const top = f.y + STONE_TOP - 0.02, bot = lotusPads ? top - 0.07 : f.y - RIVER.depth - 0.2, sc = 0.85 + ((k * 37) % 10) / 40
        m4.compose(v3.set(X, (top + bot) / 2, Z), q.setFromAxisAngle(up, k * 1.7), s3.set(sc, top - bot, sc * 0.9)); stones.setMatrixAt(k, m4)
        if (buds && k % 3 === 1) {   // 세 잎에 하나꼴로 연잎 가장자리에 분홍 연꽃 봉오리
          const bx = x + (k % 2 ? 0.42 : -0.42), B = toWorld(d + 0.15, bx)
          m4.compose(v3.set(B.X, top + 0.15, B.Z), q.identity(), s3.set(1, 1, 1)); buds.setMatrixAt(bk++, m4)
        }
        k++
      }
      stones.count = k; stones.renderOrder = 3
      this.scene.add(stones)
      if (buds) { buds.count = bk; buds.renderOrder = 3; this.scene.add(buds) }
    }

    // v8 경내: 돌계단(길 가운데 돌판 + 양옆 낮은 돌 테두리), 석탑 마당 박석, 왼쪽 연못
    const S = STAIRS, sh = S.w / 2
    const stepTex = mkTex(stepCanvas(), { wrapT: THREE.RepeatWrapping, aniso })
    // v27 세계마다 바깥 길의 오르막 돌계단도 같은 그림·같은 묶음(그리기 1번)으로
    const stairGeos = [ribbon(S.d0, S.d1, -sh, sh, 0.05, 0.1, S.step), ...(PATH.stairs ?? []).map(([a, b]) => ribbon(a, b, -1.7, 1.7, 0.05, 0.1, S.step))]
    const stairs = new THREE.Mesh(mergeGeometries(stairGeos), new THREE.MeshBasicMaterial({ map: stepTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }))
    stairs.renderOrder = 1
    const curbMat = new THREE.MeshBasicMaterial({ map: mkTex(stepCanvas(), { wrapS: THREE.RepeatWrapping }), color: '#9a9488', side: THREE.DoubleSide })
    ;(curbMat.map as THREE.Texture).repeat.set(1 / 1.6, 0.25)
    {
      const curbs: THREE.BufferGeometry[] = []
      for (const sx of [-1, 1]) {
        curbs.push(wallStrip(S.d0 - 0.3, S.d1 + 0.3, sx * (sh + 0.05), () => -0.05, () => 0.24, 0.2))
        for (const [a, b] of PATH.stairs ?? []) curbs.push(wallStrip(a - 0.3, b + 0.3, sx * 1.75, () => -0.05, () => 0.22, 0.2))
      }
      this.scene.add(new THREE.Mesh(mergeGeometries(curbs), curbMat))
    }
    // v27 낭떠러지 쪽 나무 난간(모두 한 묶음)
    if (PATH.rails?.length) {
      const railH = 0.85, tileL = railH * atlas.single.bridge_rail
      const t = mkTex(img.bridge_rail, { wrapS: THREE.RepeatWrapping, aniso }); t.repeat.set(1 / tileL, 1)
      const geos = PATH.rails.map(([a, b, sd]) => wallStrip(a, b, sd * (flatW((a + b) / 2, sd) - 0.25), () => 0, () => railH, 0.5))
      const rail = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.45, side: THREE.DoubleSide }))
      rail.renderOrder = 6; this.scene.add(rail)
    }
    // v27 돌담: 평평한 폭 끝에 세운 돌 벽(마당 박석 그림을 어둡게, 한 묶음)
    if (PATH.walls?.length) {
      const t = mkTex(pavingCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso }); t.repeat.set(1 / 2.4, 1)
      const geos: THREE.BufferGeometry[] = []
      for (const [a, b, h] of PATH.walls) for (const sd of [-1, 1]) geos.push(wallStrip(a, b, sd * (flatW((a + b) / 2, sd) - 0.05), () => -0.3, () => h, 0.5))
      const wall = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: t, color: '#a49a88', side: THREE.DoubleSide }))
      this.scene.add(wall)
    }
    // v27 동굴 천장(벽과 이어지도록 평평한 폭보다 조금 넓게)
    if (PATH.ceiling) {
      const [c0, c1, ch] = PATH.ceiling
      const t = mkTex(terr?.rock ?? rockCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
      t.repeat.set(3, (c1 - c0) / 5)
      const ceil = new THREE.Mesh(ribbon(c0, c1, d => -flatW(d, -1) - 1.6, d => flatW(d, 1) + 1.6, d => ch + Math.sin(d * 0.7) * 0.25, 0.5), new THREE.MeshBasicMaterial({ map: t, color: '#6e6660', side: THREE.DoubleSide }))
      this.scene.add(ceil)
    }
    const wi = Math.max(0, Math.min(9, PATH_N - 1))
    const pave = mkTex(surfaceCanvas(PLAZA_FLOOR[wi]), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
    pave.repeat.set(PLAZA.half * 2 / 3.2, (PLAZA.d1 - PLAZA.d0) / 3.2)
    void loadSurf(PLAZA_FLOOR[wi]).then(im => { if (im) { pave.image = im; pave.needsUpdate = true } })
    const plaza = new THREE.Mesh(ribbon(PLAZA.d0 - 0.6, PLAZA.d1, -PLAZA.half, PLAZA.half, 0.03, 0.5), new THREE.MeshBasicMaterial({
      map: pave, transparent: true, alphaMap: edgeMask(128, 64, 0.06, 0.05), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))
    plaza.renderOrder = 0
    // 연못(길 양옆 물) + 가운데 돌길(박석) + 돌길 양옆 석축
    const pondTex = this.waterTex.clone(); pondTex.needsUpdate = true
    pondTex.repeat.set((POND.xout * 2 + 2) / 3.2, (POND.d1 - POND.d0 + 3) / 3.2)
    this.pondTex = pondTex
    const pondMesh = new THREE.Mesh(ribbon(POND.d0 - 1.2, POND.d1 + 1.2, -POND.xout - 1, POND.xout + 1, -POND.water, 0.5), new THREE.MeshBasicMaterial({
      map: pondTex, color: '#cfe6dc', transparent: true, opacity: 0.95, alphaMap: edgeMask(128, 64, 0.1, 0.1), depthWrite: false }))
    pondMesh.renderOrder = 2
    const walkTex = mkTex(surfaceCanvas(POND_WALK[wi]), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
    walkTex.repeat.set(POND.walk * 2 / 2.0, (POND.d1 - POND.d0 + 1.4) / 2.0)
    const walk = new THREE.Mesh(ribbon(POND.d0 - 0.7, POND.d1 + 0.7, -POND.walk, POND.walk, 0.04, 0.25), new THREE.MeshBasicMaterial({ map: walkTex }))
    walk.renderOrder = 3
    for (const sx of [-1, 1]) this.scene.add(new THREE.Mesh(wallStrip(POND.d0 - 0.7, POND.d1 + 0.7, sx * POND.walk, () => -POND.depth, () => 0.04, 0.25), curbMat))
    this.scene.add(stairs, plaza, pondMesh, walk)

    // 코스 배치(고정 시드 → 매번 같은 숲)
    const course = buildCourse()
    // v41 넓은 땅: 먼 숲 띠(벽처럼 두른 그림)는 걷어 내고, 땅 전체에 나무·바위·꽃을 흩뿌린다
    course.forest = course.forest.filter(b => {
      const l = locate(b.x, b.z)
      if (l.d > LAND_D1 + 10) return true
      if (Math.abs(l.x) >= 12) return false
      // 큰길 옆 숲은 길 입구를 비우고 듬성듬성(넓은 땅이 들여다보이게)
      if (landPathDist(b.x, b.z) < 3.5) return false
      const h = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233) * 43758.5453) % 1
      return Math.abs(l.x) < 5 || h < 0.45
    })
    landScatter(course, this.land)
    // v46 나무 몸통·큰 바위는 지나갈 수 없다(아이가 나무 속으로 들어가 화면이 꽃나무로 덮이던 일)
    this.trunks = new Map()
    const addTrunk = (x: number, z: number, r: number) => { const k = `${Math.floor(x / 4)},${Math.floor(z / 4)}`; let a = this.trunks.get(k); if (!a) this.trunks.set(k, a = []); a.push({ x, z, r }) }
    for (const b of [...course.trees, ...course.trees2, ...course.land]) {
      if (b.r === 'tree' && b.h > 2.5) addTrunk(b.x, b.z, Math.min(0.9, Math.max(0.35, b.w * 0.07)))
      else if (b.r === 'big' && b.h > 1.4) addTrunk(b.x, b.z, Math.min(1.4, b.w * 0.32))
    }
    for (const sg of this.signs?.list ?? []) addTrunk(sg.X, sg.Z, 0.4)   // 이정표 기둥도
    // v47.5 세계마다 다른 소품(건물 둘레·마당·오솔길 가) — 그림은 나중에 와도 자리는 먼저 막는다
    const pspots = propSpots(this.land)
    for (const p of pspots) addTrunk(p.X, p.Z, 0.45)
    void loadCaveRock().then(a => { if (!a) return; const it = caveRockItems(this.land, a.uv, groundAt); if (!it.length) return; const b = new Batch(this.scene, mkTex(a.img, { aniso: 2 }), it, 6); b.setDensity(this.cfg.density); b.setFar(this.cfg.far); this.batches.push(b) })
    void loadProps(PATH_N).then(a => { if (!a || !pspots.length) return; const b = new Batch(this.scene, mkTex(a.img, { aniso: 2 }), propItems(pspots, PATH_N, a.uv, groundAt), 6); b.setDensity(this.cfg.density); b.setFar(this.cfg.far); this.batches.push(b) })
    // v41 큰 건물(한옥) — 모두 한 덩어리
    this.kitTex = mkTex(img.hanok_kit, { aniso }); this.innerTex = mkTex(img.hanok_inner, { aniso })
    void loadKit(PATH_N).then(im => { if (im) { this.kitTex.image = im; this.kitTex.needsUpdate = true } })
    if (this.land.blds.length) {
      const detTex = mkTex(img.hanok_det, { aniso }), land0 = this.land
      let hm = buildHanok(this.land.blds, this.kitTex, groundAt, detTex); this.scene.add(hm)
      // v47.16 세계마다 다른 앞면 그림이 오면 건물을 다시 짓는다(앞벽 한 장 그림 · 창·기둥 장식은 그림에 들어 있다)
      void loadFacade(PATH_N).then(im => {
        if (!im || this.land !== land0) return
        const nm = buildHanok(land0.blds, this.kitTex, groundAt, detTex, mkTex(im, { aniso }))
        this.scene.remove(hm); hm.geometry.dispose(); for (const c of hm.children) (c as THREE.Mesh).geometry?.dispose()
        hm = nm; this.scene.add(nm)
      })
    }
    this.treasures = new Treasures(this.scene, mkTex(img.treasure), this.land, PATH_N, groundAt)
    this.npcs = new Npcs(this.scene, mkTex(img.lost), this.land, PATH_N, groundAt)
    // v49 아라연잎찐빵 함안본점(큰길에서 가장 먼 깊은 마당)
    this.ara = this.land.ara ? new AraShop(this.scene, this.land, groundAt, mkTex(radial(64, [[0, 'rgba(255,255,255,.95)'], [0.45, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]))) : null
    if (this.ara) for (const b of this.ara.blocks) addTrunk(b.X, b.Z, b.r)
    // v41 함께 여는 돌문: 세계마다 동굴 하나는 큰 돌로 막혀 있다(두 사람 이상 함께 합장하면 열림)
    this.seal = this.land.blds.find(b => b.kind === 'cave') ?? null
    this.sealOpen = !this.seal || localStorage.getItem(`gow.seal.${PATH_N}`) === '1'
    if (this.seal) {
      const b = this.seal, m = new Mesher(4)
      const o = new THREE.Matrix4().makeRotationY(-b.rot).premultiply(new THREE.Matrix4().makeTranslation(b.X, groundAt(b.X, b.Z), b.Z))
      m.box(new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(0, -0.2, b.dp / 2 - 0.2)), 3.6, 3.4, 0.5, 13, 13, 1.6, [0.95, 0.95, 0.9])
      m.box(new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(0, 1.2, b.dp / 2 + 0.07)), 1.3, 1.0, 0.06, 3, 3, 1.3)   // 단청 무늬 봉인
      this.sealObj = meshOf(m, this.kitTex); this.sealObj.visible = !this.sealOpen; this.scene.add(this.sealObj)
    }
    this.smallsList = course.smalls
    // 나무 발밑 그림자
    const sg = new THREE.PlaneGeometry(1, 0.6); sg.rotateX(-Math.PI / 2)
    const shadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), course.shadows.length)
    course.shadows.forEach((s, i) => { m4.compose(v3.set(s.x, (s.y ?? 0) + 0.05, s.z), q, s3.set(s.w, 1, s.w)); shadows.setMatrixAt(i, m4) })
    shadows.renderOrder = 3; this.scene.add(shadows)

    const tex = (im: HTMLImageElement) => mkTex(im, { aniso: 2 })
    const pagodaIm = gateArt?.inner?.pagoda ?? img.pagoda, pagodaAsp = gateArt?.inner?.pagoda ? pagodaIm.naturalWidth / pagodaIm.naturalHeight : atlas.single.pagoda
    const one = (_im: HTMLImageElement, x: number, d: number, h: number, aspect: number) => { const p = toWorld(d, x); return [{ x: p.X, z: p.Z, y: groundAt(p.X, p.Z), w: h * aspect, h, uv: [0, 0, 1, 1], lod: 0, tint: 1 }] }
    // v26 세계 그림 바꾸기용으로 먼 숲·나무·새 나무·대나무·풀꽃 묶음과 원래 배치를 기억해 둔다
    const bForest = new Batch(this.scene, tex(img.forest_far), course.forest, 5, 0.16, 0.22)   // 먼 숲 판: 가장자리를 흐리게 지워 사각형 테두리가 안 보이게
    const bTrees = new Batch(this.scene, tex(img.trees), course.trees, 6, 0, 0, 0.014)
    const bTrees2 = new Batch(this.scene, tex(img.props2), course.trees2, 6, 0, 0, 0.012)   // v16 새 나무·바위
    const bBamboo = new Batch(this.scene, tex(img.bamboo), course.bamboo, 6, 0, 0, 0.022)
    // v41.2 넓은 땅 나무·바위: 세계 그림(landN)이 오면 구역마다 다른 디자인으로 바꾼다
    const bLand = new Batch(this.scene, tex(img.props2), course.land, 6, 0, 0, 0.012)
    this.batches.push(bLand)
    void Promise.all([loadLand(PATH_N), loadTrees(PATH_N)]).then(([a, hi]) => {
      if (!a) return
      const T = [...(a.uv.tree ?? []), ...(a.uv.treeb ?? [])], Rk = [...(a.uv.rock ?? []), ...(a.uv.rockb ?? [])]
      const lt = mkTex(a.img, { aniso: 2 })
      // v47.17 큰 나무 8가지는 더 자세한 그림(treeN)으로 따로 그린다 — 원래 판은 크기 0
      const isHi = (it: BB) => !!hi && T.length > 0 && (it.li ?? 0) < 100 && ((it.li ?? 0) % T.length) < hi.uv.length
      const sizeOf = (it: BB, uv: number[], rock: boolean) => {
        const rel = uv[5] ?? 0.72, j = 0.85 + ((it.x * 7.1 + it.z * 3.3) % 1 + 1) % 1 * 0.3
        let h = rock ? 2.4 * (rel / 0.72) * j : 8.5 * Math.pow(rel / 0.72, 2) * j
        h = Math.min(h, (rock ? 4.2 : 7.5) / uv[4])
        return { w: h * uv[4], h, uv }
      }
      if (hi && T.length) {
        const items = course.land.filter(isHi).map(it => ({ ...it, ...sizeOf(it, hi.uv[(it.li ?? 0) % T.length], false) }))
        if (items.length) { const b = new Batch(this.scene, mkTex(hi.img, { aniso: 4 }), items, 6, 0, 0, 0.012); b.setDensity(this.cfg.density); b.setFar(this.cfg.far); this.batches.push(b) }
      }
      if (T.length && Rk.length) bLand.restyle(lt, course.land.map(it => {
        if (isHi(it)) return { w: 0, h: 0, uv: [0, 0, 0, 0] }
        const li = it.li ?? 0, rock = li >= 100, L = rock ? Rk : T
        let ix = (li % 100) % L.length
        // v47.20 혜화 님 「폭포 같은 바위가 작게 여러 번, 어울리지 않는다」: 바위 칸 중 폭포·석등·다리·탑·불상 같은 조형물은
        //  들판 바위로 흩뿌리지 않는다 → 같은 세계의 보통 바위 칸으로 바꾼다
        if (rock && ODD_ROCK[PATH_N]?.includes(ix % 8)) { const ok = [0, 1, 2, 3, 4, 5, 6, 7].filter(k => k < L.length && !ODD_ROCK[PATH_N].includes(k)); ix = ok[(li * 7 + 3) % ok.length] }
        const uv = L[ix]
        // 시트 안에서 그려진 키(uv[5])를 따라: 떨기나무는 작게, 큰 나무는 크게
        const rel = uv[5] ?? 0.72, j = 0.85 + ((it.x * 7.1 + it.z * 3.3) % 1 + 1) % 1 * 0.3
        let h = rock ? 2.4 * (rel / 0.72) * j : 8.5 * Math.pow(rel / 0.72, 2) * j
        h = Math.min(h, (rock ? 4.2 : 7.5) / uv[4])
        return { w: h * uv[4], h, uv }
      }))
      if (a.uv.char) this.npcs.setArt(lt, a.uv.char)
    })
    // v43 세계마다 다른 풀꽃: 구역(길)마다 8가지 중 3가지 조합으로
    void loadFlow(PATH_N).then(f => { if (!f) return; this.flowArt = { tex: mkTex(f.img, { aniso: 2 }), uv: f.uv }; this.applyFlowers() })
    this.skins = [[bForest, course.forest], [bTrees, course.trees], [bTrees2, course.trees2], [bBamboo, course.bamboo]]
    this.batches.push(
      bForest, bTrees, bTrees2, bBamboo,
      new Batch(this.scene, tex(img.pavilion), one(img.pavilion, 5.7, REST.pavilion, 6.2 / atlas.single.pavilion, atlas.single.pavilion), 6),
      new Batch(this.scene, tex(pagodaIm), one(pagodaIm, -3.5, REST.pagoda, 4.2, pagodaAsp), 6),
      new Batch(this.scene, tex(img.deer), one(img.deer, 3.3, this.deer.d, 1.5, atlas.single.deer), 7),
      new Batch(this.scene, tex(img.stream_rocks), course.rocks, 7),
      new Batch(this.scene, tex(img.lantern), course.lanterns, 7),
      this.smallsB = new Batch(this.scene, tex(img.smalls), course.smalls, 8, 0, 0, 0.05),
      // v8 경내: 연못 연꽃, 마당의 큰 석탑, 오른쪽 정자(종각 자리)
      new Batch(this.scene, tex(img.lotus), course.pondLotus, 7),
      // v16: 마당 가운데는 천왕문(아래에서 따로), 큰 석탑은 마당 왼쪽으로
      new Batch(this.scene, tex(pagodaIm), one(pagodaIm, -4.4, PLAZA.d0 + 13.5, 6.2, pagodaAsp), 6),
      new Batch(this.scene, tex(img.pavilion), one(img.pavilion, 9.6, PLAZA.d0 + 9, 6.8 / atlas.single.pavilion, atlas.single.pavilion), 6),
    )

    // 일주문(정면 판) + 문틈 빛
    const ga = gateArt, ratio = (im: HTMLImageElement) => im.naturalWidth / im.naturalHeight
    const gw = ga?.w ?? 9.6, gh = gw / (ga ? ratio(ga.gate) : atlas.single.gate)
    const gateMap = ga ? plaque(ga.gate, gateName, ga.plaque[2], ga.plaque[3], ga.plaque[0], ga.plaque[1]) : plaque(img.gate, gateName)
    const gate = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshBasicMaterial({ map: mkTex(gateMap, { aniso: 2 }), transparent: true, alphaTest: 0.04 }))
    const gp = frame(GATE_D), gnx = -Math.sin(gp.th), gnz = Math.cos(gp.th)   // 문 앞쪽(걸어오는 쪽) 방향
    gate.position.set(gp.x, gp.y + gh / 2 - 0.05, gp.z); gate.rotation.y = -gp.th; gate.renderOrder = 4
    this.gateGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mkTex(radial(128, [[0, 'rgba(255,236,170,1)'], [0.3, 'rgba(255,210,120,0.55)'], [1, 'rgba(255,200,120,0)']])),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.4 }))
    this.gateGlow.scale.set(2.6, gh * 0.62, 1); this.gateGlow.position.set(gp.x + gnx * 0.08, gp.y + gh * 0.3, gp.z + gnz * 0.08); this.gateGlow.renderOrder = 9
    // 열린 문(같은 자리, 처음에는 투명 → 정답이면 서서히 나타남)
    const ow = gw, oh = ow / (ga ? ratio(ga.open) : atlas.single.gate_open)
    const openMap = ga ? plaque(ga.open, gateName, ga.plaqueOpen[2], ga.plaqueOpen[3], ga.plaqueOpen[0], ga.plaqueOpen[1]) : plaque(img.gate_open, gateName, 0.289, 0.368)
    this.gateOpenMat = new THREE.MeshBasicMaterial({ map: mkTex(openMap, { aniso: 2 }), transparent: true, opacity: 0, depthWrite: false })
    const gateOpen = new THREE.Mesh(new THREE.PlaneGeometry(ow, oh), this.gateOpenMat)
    gateOpen.position.set(gp.x + gnx * 0.02, gp.y + oh / 2 - 0.05, gp.z + gnz * 0.02); gateOpen.rotation.y = -gp.th; gateOpen.renderOrder = 5
    this.scene.add(gate, gateOpen, this.gateGlow)
    this.gateParts = [gate, gateOpen, this.gateGlow]

    // v16 제2관문 천왕문(정면 판, 닫힘 → 정답이면 열린 문 그림이 서서히 나타남)
    {
      const inn = gateArt?.inner
      const w2 = inn?.w2 ?? 8.6, h2 = w2 / (inn ? inn.cheon.naturalWidth / inn.cheon.naturalHeight : atlas.single.cheonwang)
      const p2 = frame(GATE2_D), nx = -Math.sin(p2.th), nz = Math.cos(p2.th)
      const mk = (im: HTMLImageElement, o: number, dz: number, ro: number) => {
        const m = new THREE.MeshBasicMaterial({ map: tex(im), transparent: true, alphaTest: o ? 0.04 : 0, opacity: o, depthWrite: !!o })
        const g = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), m)
        g.position.set(p2.x + nx * dz, p2.y + h2 / 2 - 0.05, p2.z + nz * dz); g.rotation.y = -p2.th; g.renderOrder = ro
        this.scene.add(g); this.gate2Parts.push(g); return m
      }
      this.gate2Mats.push(mk(inn?.cheon ?? img.cheonwang, 1, 0, 4))
      this.gate2OpenMat = mk(inn?.cheonOpen ?? img.cheonwang_open, 0, 0.02, 5); this.gate2Mats.push(this.gate2OpenMat)
      this.gate2Glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.gateGlow.material.map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 }))
      this.gate2Glow.scale.set(3.2, h2 * 0.55, 1); this.gate2Glow.position.set(p2.x + nx * 0.1, p2.y + h2 * 0.3, p2.z + nz * 0.1); this.gate2Glow.renderOrder = 9
      this.scene.add(this.gate2Glow); this.gate2Parts.push(this.gate2Glow)
    }

    // 연꽃(정해진 10곳)
    const glowTex = mkTex(radial(128, [[0, 'rgba(255,240,200,0.95)'], [0.35, 'rgba(255,200,215,0.45)'], [1, 'rgba(255,200,215,0)']]))
    const lotusTex = tex(img.lotus)
    for (const p of course.lotus) {
      const lim = sideLimit(p.d) - 0.15; p.x = Math.max(-lim, Math.min(lim, p.x))   // v27 좁은 길·징검돌 위에서도 닿게
      const g = new THREE.Group()
      const flower = new THREE.Sprite(new THREE.SpriteMaterial({ map: lotusTex, transparent: true, depthWrite: false }))
      flower.center.set(0.5, 0); flower.scale.set(0.42 * atlas.single.lotus, 0.42, 1)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      glow.scale.set(1.3, 1.3, 1); glow.position.y = 0.2
      g.add(glow, flower); { const lp = toWorld(p.d, p.x); g.position.set(lp.X, walkY(p.d), lp.Z) } g.renderOrder = 9
      this.scene.add(g)
      this.lotus.push({ g, flower, glow, d: p.d, x: p.x, state: 0, f: 0 })
    }
    this.lotusTotal = this.lotus.length
    this.items = new Items(this.scene, glowTex)
    this.rides = new Rides(this.scene, glowTex, tier)
    this.places = new Places(this.scene, img.pavilion, glowTex, PATH_N)
    this.items.onPick = k => {
      if (k === 'wind') this.boostT = 15
      if (k === 'shield') this.shields++
      this.onItem?.(k)
    }

    // 꽃잎
    this.petalPos = new Float32Array(MAX_PETALS * 3); this.petalPh = new Float32Array(MAX_PETALS)
    for (let i = 0; i < MAX_PETALS; i++) {
      this.petalPos[i * 3] = rand(-6, 6); this.petalPos[i * 3 + 1] = rand(0, 6); this.petalPos[i * 3 + 2] = rand(-22, 4)
      this.petalPh[i] = Math.random()
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(this.petalPos, 3))
    this.petals = new THREE.Points(pg, new THREE.PointsMaterial({ map: mkTex(petalCanvas()), size: 0.13, transparent: true, depthWrite: false, alphaTest: 0.05 }))
    this.petals.frustumCulled = false; this.petals.renderOrder = 9
    this.scene.add(this.petals)

    // 도인(문지기): 정면으로 서서 수행자를 바라본다. 합장 인사를 받으면 같이 허리 굽혀 답례
    // v27.1 세계마다 다른 문지기(그림이 없으면 도인)
    this.keeper = keeperArt ? new Keeper(keeperArt.img, keeperArt.h, aniso, keeperArt.cfg as typeof sprites.keeper_bow, 1) : new Keeper(img.keeper_bow, KEEPER.h, aniso)
    { const kp = toWorld(KEEPER.d, KEEPER.x); this.keeper.group.position.set(kp.X, groundAt(kp.X, kp.Z), kp.Z) }
    this.scene.add(this.keeper.group)
    this.bigmonk = new Keeper(img.bigmonk_bow, BIGMONK.h, aniso, sprites.bigmonk_bow as typeof sprites.keeper_bow, 1)
    { const bp = toWorld(BIGMONK.d, BIGMONK.x); this.bigmonk.group.position.set(bp.X, groundAt(bp.X, bp.Z), bp.Z) }
    this.scene.add(this.bigmonk.group)
    if (guideArt) {
      this.guide = new Keeper(guideArt.img, guideArt.h, aniso, guideArt.cfg as typeof sprites.keeper_bow, 1)
      const gp2 = toWorld(GUIDE.d, GUIDE.x); this.guide.group.position.set(gp2.X, groundAt(gp2.X, gp2.Z), gp2.Z)
      this.guide.group.visible = false
      this.scene.add(this.guide.group)
    }

    // v10 장애물
    this.obstacles = buildObstacles(this.scene, img, atlas.single)
    void loadOb(PATH_N).then(a => { if (a) restyleObstacles(this.obstacles, mkTex(a.img, { aniso: 2 }), a.uv) })
    this.life = new Life(this.scene)
    this.mist = new Mist(this.scene)
    this.squirrels = new Squirrels(this.scene, img.squirrel)
    this.hares = new Squirrels(this.scene, img.hare, HARE)
    this.pheasants = new Squirrels(this.scene, img.pheasant, PHEASANT)
    this.raccoons = new Squirrels(this.scene, img.raccoon, RACCOON)

    // 수행자
    // v17: 고른 아이(없으면 동자승)
    this.player = new Player(char?.images ?? { walk: img.walk, hapjang: img.hapjang, sit: img.sit, climb: img.climb }, aniso, char?.cfgs, char?.h)
    this.player.setOnTop(true)
    // v18: 큰스님처럼 키 큰 주인공은 카메라를 조금 뒤·위로(아이 키 1.32m 기준)
    this.tall = Math.max(0, (char?.h ?? 1.32) - 1.32)
    this.scene.add(this.player.group)

    this.applyTier(tier)
    this.update(0)
  }

  applyTier(t: Tier) {
    this.tier = t; this.cfg = TIERS[t]
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.cfg.pr))
    for (const b of this.batches) { b.setDensity(this.cfg.density); b.setFar(this.cfg.far); b.setSoft(t !== 'low') }
    const fog = this.scene.fog as THREE.Fog; fog.near = this.cfg.far * 0.5; fog.far = this.cfg.far + 12   // v39 혜화 님 「흐릿하다」: 안개는 먼 곳에서만(0.3 → 0.5)
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // v43.1 혜화 님 「아바타가 너무 아래 있어서 버튼에 가린다」: 같은 시선 그대로 그림을 위로 13% 올린다(발 89% → 약 76%)
    this.vw = w; this.vh = h; this.applyShift()
    const dist = 200
    this.skyH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2)); this.skyW = this.skyH * this.camera.aspect
    this.hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * this.camera.aspect)
    this.sky.scale.set(this.skyW, this.skyH * (1 + 2 * VIEW_SHIFT_MAX), 1); this.sky.position.set(0, -this.skyH * this.shift, -dist)
  }
  /** v43.1 관문 물음·숨 고르기처럼 아래쪽에 큰 단추가 뜰 때는 그림을 더 올려(발 약 63%) 아바타가 단추에 가리지 않게 */
  shift = VIEW_SHIFT; shiftGoal = VIEW_SHIFT; private vw = 1; private vh = 1
  setLift(on: boolean) { this.shiftGoal = on ? VIEW_SHIFT_MAX : VIEW_SHIFT }
  /** v46.6 이야기 중에는 두 사람이 화면 가운데 위쪽(아래 대화창 위)에 오게 */
  setTalkShift(on: boolean) { this.shiftGoal = on ? 0.18 : VIEW_SHIFT }
  private applyShift() {
    this.camera.setViewOffset(this.vw, this.vh, 0, Math.round(this.vh * this.shift), this.vw, this.vh)
    this.camera.updateProjectionMatrix()
    if (this.skyH) this.sky.position.y = -this.skyH * this.shift
  }

  /** 그림 속 산 아래 안개선이 실제 지평선(카메라 기울기에 따라 달라짐)에 오도록 하늘 그림을 맞춘다 */
  private placeSky(pitch: number, yaw: number) {
    {
      // 파노라마: 화면 가로 = 그림 가로의 hfov/2π
      const horizon = (1 - Math.tan(pitch) / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / 2
      // 그림 한 장이 화면 높이의 0.62배(먼 산이 화면의 1/8 쯤) → 그림 가로가 덮는 각도 A 만큼 돌면 다음 장으로 이어진다
      const Wi = this.skyH * 0.62 * PANO_ASPECT, A = this.hfov * Wi / this.skyW
      const hiFrac = (Wi / PANO_ASPECT) / this.skyH
      const top = horizon - PANO_HORIZON * hiFrac
      this.skyTex.repeat.set(this.skyW / Wi, 1 / hiFrac)
      this.skyTex.offset.set(yaw / A - this.skyW / Wi / 2, 1 - (1 - top) / hiFrac)
      return
    }
    const horizon = (1 - Math.tan(pitch) / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / 2
    const Wi = this.skyW * 1.1
    const hiFrac = (Wi / SKY_IMG_ASPECT) / this.skyH
    const top = horizon - SKY_HORIZON_IMG * hiFrac
    const base = (1 - this.skyW / Wi) / 2
    this.skyTex.repeat.set(this.skyW / Wi, 1 / hiFrac)
    // 길이 굽으면(고개를 돌리면) 먼 산도 그만큼 옆으로 흘러간다
    this.skyTex.offset.set(base + THREE.MathUtils.clamp(this.x / LANE, -1, 1) * base * 0.8 + yaw / this.hfov * (this.skyW / Wi), 1 - (1 - top) / hiFrac)
  }

  /** 합장: 1인칭이면 먼저 뒷모습으로 물러난 뒤 동작을 재생한다 */
  hapjang(): Promise<void> {
    // 도인이 가까이(앞 22m 안) 있으면 도인도 합장으로 답례한다
    // v32.3 (혜화 님) 수행자가 먼저 스님 쪽으로 돌아서 합장하고, 그다음 스님이 답례한다
    const near = KEEPER.d - this.d
    this.greetKeeper = this.stage === 1 && near > -2 && near < 22
    // v17 경내에서는 천왕문 큰스님이 답례
    const near2 = BIGMONK.d - this.d
    this.greetBig = this.stage === 2 && near2 > -2 && near2 < 22
    const near3 = GUIDE.d - this.d
    if (this.greetKeeper) return this.bowFirst(this.keeper, KEEPER.d, KEEPER.x)
    if (this.greetBig) return this.bowFirst(this.bigmonk, BIGMONK.d, BIGMONK.x)
    if (this.guide && this.stage === 2 && near3 > -2 && near3 < 10) return this.bowFirst(this.guide, GUIDE.d, GUIDE.x)
    return this.bowSelf()
  }
  private bowSelf(): Promise<void> {
    if (this.player.clip === 'hapjang' || this.bowPending) return Promise.resolve()
    return new Promise(res => { this.bowPending = res })
  }
  /** v32.3 스님(k)에게 인사: 수행자가 그쪽으로 돌아서서 먼저 합장 → 잠시 뒤 스님이 답례. d·x 가 있으면 그 자리를 마주 본다 */
  bowFirst(k: Keeper | null | undefined, d?: number, x?: number): Promise<void> {
    if (d !== undefined && x !== undefined) this.faceTo(d, x)
    if (k && !this.replies.some(r => r.k === k)) this.replies.push({ k, t: REPLY_LEAD })
    return this.bowSelf()
  }
  /** v32.3 합장할 상대(스님·다른 수행자)를 마주 본다: 몸(과 뒤따르는 카메라)을 그쪽으로 돌림 */
  /** v46.6 이야기하는 상대 자리(길 좌표). 서 있는 동안 그쪽을 보고, 카메라는 내 어깨 너머로 비켜선다 */
  talkFace: { d: number; x: number } | null = null
  /** v47.19 이야기 무리에 곁에 선 다른 사람들(넓은 대화 화면에 함께 담기) */
  talkGroup: { X: number; Z: number }[] = []
  private talkSide = 0
  /** v50 합장하려고 돌아서는 중·합장 중(자동 걷기가 몸을 돌리지 않게) */
  get bowing() { return !!this.faceT || !!this.bowPending || this.player.clip === 'hapjang' }
  faceTo(d: number, x: number) { if (!this.faceT && this.turnBack === null) this.turnBack0 = this.yaw; this.faceT = { d, x } }
  private faceT: { d: number; x: number } | null = null
  /** 인사를 마치면 가던 방향으로 다시 돌아선다 */
  private turnBack: number | null = null
  /** v36 이번 장면 사이에 손가락·화살표로 직접 몸을 돌렸는지(main 이 켜고 update 가 끈다) */
  steered = false
  private turnBack0 = 0
  private replies: { k: Keeper; t: number }[] = []
  /** 도인과 마주하여 서로 합장(수행자 동작과 도인 답례가 모두 끝나면 resolve) */
  async greet() {
    await this.hapjang()
    await Promise.all([this.keeper.done(), this.bigmonk.done()])
  }
  get onBridge() { return onBridge(this.d) }

  /** v10 점프(땅에 있을 때만). 걷는 중이면 앞으로 날아가고, 서 있으면 제자리에서 뛴다 */
  jump() {
    const busy = this.player.clip !== 'walk' || !!this.bowPending
    if (this.airborne || busy || this.arrived || this.autoTo >= 0 || inClimb(this.d, 0.4) || rideAt(this.d)) return false
    this.jumpV = JUMP_V
    // 바로 앞(1.6m 안)에 넘을 수 있는 낮은 장애물(바윗돌·나무·웅덩이)이 있고 그쪽을 보고 있으면 너머로 건너뛴다
    const cy = Math.cos(this.yaw)
    const o = cy > 0.5 ? this.obstacles
      .filter(o => o.kind !== 'bigtree' && o.stage === this.stage && this.x > o.x0 - 0.3 && this.x < o.x1 + 0.3)
      .find(o => { const a = o.d - this.d; return a > 0 && a < o.depth / 2 + 1.6 }) : undefined
    this.hop = o ? { from: this.d, to: o.d + o.depth / 2 + 0.45, t: 0 } : null
    this.onJump?.(); return true
  }
  /** 합장 앞에 큰 쓰러진 나무가 있으면(앞 6m 안) 길을 연다 */
  /** v47.8 바로 앞(1.6m 안) 큰길 장애물 — 화살표 따라 걷기에서 저절로 넘거나 합장 안내 */
  obAhead() {
    if (this.roaming || this.room || this.stage !== 1) return null
    return this.obstacles.find(o => o.kind !== 'puddle' && !o.open && o.stage === this.stage && this.x > o.x0 - 0.3 && this.x < o.x1 + 0.3 && o.d - this.d > 0 && o.d - this.d < o.depth / 2 + 1.6) ?? null
  }
  nearTree() { return this.obstacles.find(o => o.kind === 'bigtree' && !o.open && o.d - this.d > -0.5 && o.d - this.d < 6.5) ?? null }
  openTree() { const o = this.nearTree(); if (!o) return false; o.open = true; o.openT = 0; this.onTreeOpen?.(); return true }

  /** 오답 뒤 잠시 앉아 명상 / 다시 일어서기 */
  sit() { this.player.sit() }
  stand() { return this.player.stand() }
  /** 정답: 문이 열린다(약 1.8초에 걸쳐 열린 문 그림이 나타나고 빛이 밝아짐) */
  openGate() { if (this.gateOpenT < 0) { this.gateOpenT = 0; this.gateOpened = true } }
  /** v16 천왕문 물음을 풀면: 천왕문이 열리고 안에서 빛이 나온다 */
  openGate2() { if (this.gate2OpenT < 0) this.gate2OpenT = 0 }
  get gate2Opened() { return this.gate2OpenT >= 0 }

  /** v8: 열린 일주문을 지나 경내로 걸어 들어간다 */
  enterGate() {
    if (!this.gateOpened || this.stage === 2) return
    this.stage = 2; this.arrived = false; this.autoTo = GATE_D + 5; this.minD = GATE_D + 0.6
  }
  /** v41 지금 길 밖으로 나가 걸을 수 있나 */
  roaming = false
  // 길 밖에서는 실제 좌표가 기준(길 좌표로 되돌리면 굽은 길 안쪽에서 어긋남). d·x 가 그대로일 때만 쓴다
  private rp: { X: number; Z: number; d: number; x: number } | null = null
  camH = 0
  /** v47.10 화살표 따라 저절로 걷는 중: 화면 방향을 천천히 따라간다(몸이 조금씩 고쳐 돌 때마다 화면이 흔들렸다) */
  followCam = false
  // v41 큰 건물 안
  room: Room | null = null
  treasures!: Treasures
  npcs!: Npcs
  ara: AraShop | null = null
  /** 넓은 땅에서 지금 있는 곳 이름 */
  landPlace = ''
  onLandPlace: ((name: string) => void) | null = null
  seal: Bld | null = null
  sealOpen = true
  private sealObj: THREE.Object3D | null = null
  private sealSaid = -99
  onSealed: (() => void) | null = null
  /** 막힌 돌문 앞(5m 안)인가 */
  nearSeal() {
    if (!this.seal || this.sealOpen || this.room) return false
    const p = toWorldXZ(this.seal, 0, this.seal.dp / 2 + 1), q = this.player.group.position
    return Math.hypot(q.x - p.X, q.z - p.Z) < 5
  }
  openSeal() {
    if (!this.seal || this.sealOpen) return
    this.sealOpen = true; localStorage.setItem(`gow.seal.${PATH_N}`, '1')
    if (this.sealObj) this.sealObj.visible = false
  }
  roomX = 0; roomZ = 0; roomH = 0; private roomYaw0 = 0
  private rooms = new Map<Bld, Room>()
  private kitTex!: THREE.Texture
  private innerTex!: THREE.Texture
  onRoom: ((name: string | null) => void) | null = null
  /** 들어갈 수 있는 건물의 문 앞(앞쪽 가운데)인가 */
  private doorAt(X: number, Z: number): Bld | null {
    for (const b of this.land.blds) {
      if (!b.enter) continue
      const { lx, lz } = toLocal(b, X, Z)
      if (Math.abs(lx) < 1.5 && lz > b.dp / 2 - 0.3 && lz < b.dp / 2 + 0.7) return b
    }
    return null
  }
  /** v41 함께 걷기로 알릴 내 자리: 건물 안이면 방 안 자리와 건물 번호 */
  presencePos() {
    if (this.room) { const l = locate(this.roomX, this.roomZ); return { d: l.d, x: l.x, inr: 'b' + this.land.blds.indexOf(this.room.b) } }
    return { d: this.d, x: this.x, inr: null as string | null }
  }
  /** v41 길벗이 서 있는 높이 */
  standY(d: number, x: number, inr: string | null) {
    if (inr && this.land) { const b = this.land.blds[+inr.slice(1)]; if (b) return groundAt(b.X, b.Z) + ROOM_DY }
    if (Math.abs(x) <= sideLimit(d) + 0.05) return walkY(d)
    const p = toWorld(d, x); return Math.max(groundAt(p.X, p.Z), this.deckAt(p.X, p.Z))
  }
  /** 실제 좌표 (X, Z) 에 세우고 H 쪽을 보게 한다(큰길에서 먼 곳은 길 좌표가 어긋나므로 실제 좌표를 기준으로 둔다) */
  placeAt(X: number, Z: number, H: number) {
    const l = locate(X, Z)
    this.d = l.d; this.x = this.targetX = l.x
    this.rp = { X, Z, d: l.d, x: l.x }
    const w = H - frame(l.d).th; this.yaw = Math.atan2(Math.sin(w), Math.cos(w)); this.camH = H
  }

  /** v45.4 갇혔을 때(낭떠러지 아래·구석): 가장 가까운 길(오솔길·큰길) 위로 옮긴다. 옮겼으면 true */
  backToPath() {
    if (this.room || this.stage !== 1) return false
    const p = this.pos()
    let best: { X: number; Z: number; H: number } | null = null, bd = Infinity
    const g0 = groundAt(p.X, p.Z)
    const consider = (a: { X: number; Z: number }, b: { X: number; Z: number }) => {
      const dd = Math.hypot(a.X - p.X, a.Z - p.Z)
      if (dd < 2 || dd >= bd || !this.canStand(a.X, a.Z)) return
      // 지금 있는 구덩이와 높이가 비슷한 곳보다 원래 다니던 길 높이를 고르도록, 높이 차는 거리에 조금 더한다
      const cost = dd + Math.abs(groundAt(a.X, a.Z) - g0) * 0.5
      if (cost < bd) { bd = cost; best = { X: a.X, Z: a.Z, H: Math.atan2(b.X - a.X, -(b.Z - a.Z)) } }
    }
    // 길 꼭짓점 사이가 멀 수 있으므로 1.5m 마다 살핀다(꼭짓점만 보면 100m 넘게 멀리 옮겨지기도 함)
    for (const pa of this.land.paths) for (let i = 0; i + 1 < pa.pts.length; i++) {
      const a = pa.pts[i], b = pa.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Z - a.Z) / 1.5))
      for (let k = 0; k < n; k++) consider({ X: a.X + (b.X - a.X) * k / n, Z: a.Z + (b.Z - a.Z) * k / n }, b)
    }
    for (let d = D_MIN + 2; d < STOP_D - 4; d += 1) consider(toWorld(d, 0), toWorld(d + 1, 0))
    if (!best) return false
    const b = best as { X: number; Z: number; H: number }
    this.goal = null; this.walking = false; this.running = false; this.speed = 0
    this.placeAt(b.X, b.Z, b.H)
    return true
  }
  /** v44 도반 찾기: 길벗 곁으로 옮긴다. 건물 안이면 그 건물 문 앞, 문 안 경내(2단계)면 천왕문 앞(문은 스스로 지나야 하므로) */
  warpNear(d: number, x: number, inr: string | null, stage: 1 | 2): 'near' | 'door' | 'gate' {
    if (this.room) { this.room.obj.visible = false; this.room = null; this.onRoom?.(null) }
    this.goal = null; this.walking = false; this.running = false; this.speed = 0; this.autoTo = -1
    if (stage === 2 && this.stage === 1) {
      this.rp = null; this.d = STOP_D - 9; this.x = this.targetX = 0; this.yaw = 0
      return 'gate'
    }
    if (stage === 2 && this.stage === 2) {   // 둘 다 문 안 경내: 경내 길 위 그 자리 조금 뒤로
      this.rp = null; this.d = Math.max(d - 1.5, GATE_D + 1); this.x = this.targetX = Math.max(-2, Math.min(2, x)); this.yaw = 0
      return 'near'
    }
    const b = inr && this.land ? this.land.blds[+inr.slice(1)] : null
    if (b) { const p = toWorldXZ(b, 0, b.dp / 2 + 2.6); this.placeAt(p.X, p.Z, b.rot); return 'door' }
    // v44.2 「만나도 잘 보이지 않는다」: 바로 앞 2m 에 세우면 내 몸에 가려졌다 → 같은 길 위 3.4m 뒤에서(옆 숲·덤불로 들어가지 않게)
    //   도반 쪽을 조금 비껴 보아 도반이 화면 가운데 조금 옆, 내 머리 위쪽에 보이게
    const f = toWorld(d, x), b0 = toWorld(Math.max(D_MIN + 1, d - 3.4), x)
    const want = Math.atan2(f.X - b0.X, -(f.Z - b0.Z))
    this.placeAt(b0.X, b0.Z, want + 0.2)
    return 'near'
  }
  /** v44 길 위치(d, x) 근처 곳 이름(이 세계의 땅에서 가장 가까운 곳, 멀면 null) */
  placeName(d: number, x: number) {
    if (!this.land) return null
    const p = toWorld(d, x); let best: { name: string; r: number } | null = null, bd = 1e9
    for (const q of this.land.pois) { const k = Math.hypot(q.X - p.X, q.Z - p.Z) - q.r; if (k < bd) { bd = k; best = q } }
    return best && bd < 30 ? best.name : null
  }

  // ── v42 톡 눌러서 걸어가기: 화면의 한 점 → 땅 위 실제 좌표, 그쪽으로 몸을 돌려 걷는다 ──
  goal: { X: number; Z: number; room: Bld | null; best: number; stuck: number; run: boolean } | null = null
  /** 지금 서 있는 실제 좌표 */
  pos() {
    if (this.room) return { X: this.roomX, Z: this.roomZ }
    const rp = this.rp && this.rp.d === this.d && this.rp.x === this.x ? this.rp : null
    return rp ? { X: rp.X, Z: rp.Z } : toWorld(this.d, this.x)
  }
  /** 실제로 몸이 향한 쪽(바깥: 길 방향 + yaw, 방 안: roomH) */
  heading() { return this.room ? this.roomH : toWorld(this.d, this.x).f.th + this.yaw }
  /** 화면 좌표(px)가 가리키는 땅 위 점. 하늘·너무 먼 곳이면 null */
  groundHit(sx: number, sy: number, w: number, h: number) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(sx / w * 2 - 1, -(sy / h) * 2 + 1), this.camera)
    const o = ray.ray.origin, v = ray.ray.direction
    if (this.room) {   // 방 바닥은 평평하다
      if (v.y > -0.02) return null
      const t = (this.room.y - o.y) / v.y; return { X: o.x + v.x * t, Z: o.z + v.z * t }
    }
    let prev = 0
    for (let t = 0.6; t < 140; t += t < 30 ? 0.35 : 0.9) {
      const X = o.x + v.x * t, Z = o.z + v.z * t, y = o.y + v.y * t
      if (y <= groundAt(X, Z)) {   // 한 번 더 좁혀 정확히
        let a = prev, b = t
        for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (o.y + v.y * m <= groundAt(o.x + v.x * m, o.z + v.z * m)) b = m; else a = m }
        return { X: o.x + v.x * b, Z: o.z + v.z * b }
      }
      prev = t
    }
    return null
  }
  /** 그 점으로 걸어가기 시작. 건물을 누르면 그 건물 문으로 간다(문에 닿으면 저절로 들어감) */
  /** v43.1 톡 한 번 = 걸어가기, 두 번 = 달려가기(run) */
  goTo(X: number, Z: number, run = false) {
    if (!this.room && this.land) {
      const b = bldAt(X, Z, 0.6)
      if (b && b.enter) { const q = toWorldXZ(b, 0, b.dp / 2 - 0.3); X = q.X; Z = q.Z }
    }
    const p = this.pos()
    if (Math.hypot(X - p.X, Z - p.Z) < 0.8) { this.goal = null; return false }
    this.goal = { X, Z, room: this.room?.b ?? null, best: Infinity, stuck: 0, run }
    return true
  }
  stopGoal() { if (this.goal) { this.goal = null; this.walking = false; this.running = false } }
  /** 매 프레임: 목표 쪽으로 몸을 돌리고 걷는다. 다 왔거나 막히면 멈춘다 */
  driveGoal(dt: number) {
    const g = this.goal
    if (!g) return
    if ((this.room?.b ?? null) !== g.room) { this.goal = null; this.walking = false; this.running = false; return }   // 건물에 들어가거나 나오면 끝
    const p = this.pos(), dist = Math.hypot(g.X - p.X, g.Z - p.Z)
    if (dist < 0.9) { this.goal = null; this.walking = false; this.running = false; return }
    if (dist < g.best - 0.05) { g.best = dist; g.stuck = 0 } else if ((g.stuck += dt) > 1.6) { this.goal = null; this.walking = false; this.running = false; return }
    const want = Math.atan2(g.X - p.X, -(g.Z - p.Z)), left = Math.atan2(Math.sin(want - this.heading()), Math.cos(want - this.heading()))
    // v45 톡 해서 걸어갈 때도 휙 돌지 않게(초당 최대 약 2.2라디안 × 빠르기)
    const maxTurn = 2.2 * Math.max(0.5, this.turnMul) * dt
    this.yaw += Math.max(-maxTurn, Math.min(maxTurn, left * Math.min(1, dt * 5))); this.steered = true
    this.walking = Math.abs(left) < 1.2; this.running = this.walking && g.run && dist > 1.5
  }
  enterRoom(b: Bld) {
    let r = this.rooms.get(b)
    if (!r) { r = buildRoom(b, groundAt(b.X, b.Z) + ROOM_DY, this.kitTex, this.innerTex); this.rooms.set(b, r); this.scene.add(r.obj) }
    r.obj.visible = true
    this.room = r
    const p = toWorldXZ(b, 0, Math.max(0, r.D / 2 - 3.2))
    this.roomX = p.X; this.roomZ = p.Z
    this.roomH = b.rot              // 문에서 안쪽(-z)을 바라본다(걷는 방향 hd: X+=sin, Z-=cos)
    this.roomYaw0 = this.yaw
    this.camH = this.roomH
    this.onRoom?.(b.name || '집')
  }
  leaveRoom() {
    const r = this.room; if (!r) return
    const b = r.b
    r.obj.visible = false
    this.room = null
    const p = toWorldXZ(b, 0, b.dp / 2 + 2.6)
    this.placeAt(p.X, p.Z, b.rot + Math.PI)            // 문 밖으로(+z 쪽)
    this.onRoom?.(null)
  }
  private canRoam(ride: unknown) {
    if (!this.land || this.stage !== 1 || ride || this.hop || this.arrived || this.autoTo >= 0) return false
    if (Math.abs(this.x) > sideLimit(this.d) + 3) return true   // 큰길에서 멀면 큰길의 다리·징검다리·길 끝과 상관없다
    if (onBridge(this.d) || inClimb(this.d, 1)) return false
    if (this.d < LAND_D0 || this.d > LAND_D1) return false   // 길 끝(일주문 쪽)에서는 길 옆으로 새지 않게
    if (onStones(this.d) && this.d > RIVER.d0 - 1 && this.d < RIVER.d1 + 1) return false
    return true
  }
  private trunks = new Map<string, { x: number; z: number; r: number }[]>()
  /** v46 나무 몸통·큰 바위에 부딪히나(그려진 길 위는 막지 않는다) */
  trunkAt(X: number, Z: number) {
    const cx = Math.floor(X / 4), cz = Math.floor(Z / 4)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of this.trunks.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(t.x - X, t.z - Z) < t.r + 0.25) return true
    return false
  }
  /** v47.8 (X0,Z0)에서 (X1,Z1)까지 곧게 걸어갈 수 있나(0.3m 걸음마다 walkable) — 화살표 따라가다 막힐 때 비켜 갈 쪽 고르기 */
  canWalkLine(X0: number, Z0: number, X1: number, Z1: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(X1 - X0, Z1 - Z0) / 0.3))
    let px = X0, pz = Z0
    for (let k = 1; k <= n; k++) {
      const X = X0 + (X1 - X0) * k / n, Z = Z0 + (Z1 - Z0) * k / n
      if (!this.walkable(X, Z, Math.max(groundAt(px, pz), this.deckAt(px, pz)), Math.hypot(X - px, Z - pz))) return false
      px = X; pz = Z
    }
    return true
  }
  /** v41 (X, Z) 로 한 걸음 옮겨도 되나: 땅 끝·물·건물·가파른 비탈·일주문 쪽 길 밖은 막힘 */
  private walkable(X: number, Z: number, g0: number, len: number) {
    const L = this.land, m = 6
    if (X < L.x0 + m || X > L.x0 + L.size - m || Z < L.z0 + m || Z > L.z0 + L.size - m) return false
    if (inPond(X, Z) || bldAt(X, Z)) return false
    const l = locate(X, Z)
    if (Math.abs(l.x) > sideLimit(l.d) && Math.abs(l.x) < 30 && (l.d > LAND_D1 || l.d < LAND_D0 - 30)) return false
    if (l.d > RIVER.d0 - 1.2 && l.d < RIVER.d1 + 1.2 && Math.abs(l.x) < RIVER.half - 1 && PATH.crossing !== 'ice') return false
    if (this.trunkAt(X, Z) && landPathDist(X, Z) > 0.3 && Math.abs(l.x) > 2.4) return false
    const g1 = groundAt(X, Z)
    if (g1 - g0 > len * 0.85 + 0.03 || g0 - g1 > len * 1.6 + 0.05) {
      // v45 그려진 길 위는 가팔라도 걸어 오르내린다(길이 있는데 못 가는 일 없게)
      // v46 혜화 님 「교차로인데 앞으로 못 간다」: 길 위·길 둘레 1.2m 안은 비탈이 얼마든 걸어 오르내린다(땅 높이가 갑자기 바뀌는 길 이음매에서 막히던 곳들)
      if (landPathDist(X, Z) < 1.2) return true
      return false
    }
    return true
  }
  /** 지금 구간에서 멈추는 곳 */
  get stopD() { return this.stage === 1 ? STOP_D : STOP2_D }

  restart() {
    if (this.room) { this.room.obj.visible = false; this.room = null }
    this.items.reset(); this.boostT = 0; this.shields = 0; this.places.reset()
    this.life.reset(); this.mist.reset(); this.squirrels.reset(); this.hares.reset(); this.pheasants.reset(); this.raccoons.reset()
    this.stage = 1; this.passage = 0; for (const o of this.gateParts) o.visible = true
    this.jumpY = 0; this.jumpV = 0; this.hop = null; this.obNear.clear(); this.inPuddle = null
    for (const o of this.obstacles) if (o.kind === 'bigtree' && o.obj) { o.open = false; o.openT = undefined; o.obj.visible = true; o.obj.userData.p0 && o.obj.position.copy(o.obj.userData.p0) }
    this.gateOpenT = -1; this.gateOpened = false; this.gateOpenMat.opacity = 0
    this.gate2OpenT = -1; this.gate2OpenMat.opacity = 0; this.gate2Glow.material.opacity = 0
    this.keeper.reset(); this.bigmonk.reset(); this.guide?.reset(); this.replies = []; this.faceT = null; this.turnBack = null
    if (this.player.clip === 'sit') void this.player.stand()
    this.d = 0; this.x = 0; this.targetX = 0; this.speed = 0; this.fp = 0; this.yaw = 0; this.autoTo = -1; this.minD = -3; this.walking = false; this.running = false
    this.arrived = false; this.zone = -1; this.deer.shown = false; this.keeperSeen = false; this.wasOnBridge = false; this.lotusCount = 0; this.noteI = 0; this.rideWas = null
    for (const l of this.lotus) { l.state = 0; l.f = 0; l.g.visible = true; l.flower.material.opacity = 1; l.glow.scale.setScalar(1.3) }
  }

  update(dt: number) {
    this.nav?.update(dt)
    this.signs?.update(dt, this.camera, this.room || this.stage !== 1 ? null : this.pos())
    { const p = this.room ? null : this.pos(); if (p) playerPos.value.set(p.X, 0, p.Z); else playerPos.value.set(0, 0, 1e5) }
    if (Math.abs(this.shift - this.shiftGoal) > 0.002) { this.shift += (this.shiftGoal - this.shift) * Math.min(1, dt * 4); this.applyShift() }
    this.time += dt
    windTime.value += dt
    // v31 뗏목·학: 그 구간에서는 앉은 채 저절로 앞으로 건너간다(조작 없음)
    const ride = Math.abs(this.x) < sideLimit(this.d) + 3 ? rideAt(this.d) : null   // 뗏목·학은 큰길 위에서만
    if (ride !== this.rideWas) { if (ride) this.player.sit(); else if (this.rideWas && this.player.clip === 'sit') void this.player.stand(); this.rideWas = ride }
    const busy = this.player.clip === 'hapjang' || (this.player.clip === 'sit' && !ride) || !!this.bowPending
    // v32.3 합장 상대 쪽으로 몸을 돌린다(다 돈 뒤에 합장 시작)
    let faceLeft = 0
    if (this.faceT && !ride) {
      const tgt = Math.atan2(this.faceT.x - this.x, this.faceT.d - this.d)
      faceLeft = Math.atan2(Math.sin(tgt - this.yaw), Math.cos(tgt - this.yaw))
      this.yaw += faceLeft * Math.min(1, dt * 6)
      if (Math.abs(faceLeft) < 0.12 && this.player.clip !== 'hapjang' && !this.bowPending && !this.replies.length) { this.faceT = null; this.turnBack = this.turnBack0 }
    } else this.faceT = null
    if (!this.faceT && this.turnBack !== null) {
      // v36 혜화 님 「1세계를 마치면 이어지지 않는다」: 엄지로 계속 걷고 있으면 예전엔 몸을 되돌리지 않아 스님 쪽(길 옆)으로만 걸어 막혔다.
      //   이제는 걸으면서도 길 방향으로 되돌리고, 손가락으로 직접 방향을 틀 때만 그만둔다
      const left = Math.atan2(Math.sin(this.turnBack - this.yaw), Math.cos(this.turnBack - this.yaw))
      if (this.steered || ride || Math.abs(left) < 0.02) this.turnBack = null
      else this.yaw += left * Math.min(1, dt * 4)
    }
    if (this.talkFace && !this.faceT && !ride && !this.walking && !this.steered && this.player.clip !== 'sit') {
      const tgt = Math.atan2(this.talkFace.x - this.x, this.talkFace.d - this.d)
      const left = Math.atan2(Math.sin(tgt - this.yaw), Math.cos(tgt - this.yaw))
      this.yaw += left * Math.min(1, dt * 3); this.turnBack = null
    }
    this.steered = false
    if (this.bowPending && this.fp < 0.3 && Math.abs(faceLeft) < 0.25) { const done = this.bowPending; this.bowPending = null; this.player.hapjang().then(done) }
    // 수행자가 합장을 시작한 뒤 스님이 답례
    if (!this.bowPending && this.replies.length) for (const r of [...this.replies]) { r.t -= dt; if (r.t <= 0) { r.k.bow(); this.replies.splice(this.replies.indexOf(r), 1) } }
    // 걷기 속도(부드럽게 출발/정지)
    // v47.2 autoTo 는 -1 이 「없음」인데, 길 시작 뒤쪽 땅(d < -1)에서는 -1 > d 라서 「저절로 걷기」로 잘못 여겨
    //  몸이 자꾸 길 방향으로 되돌아가고 저절로 걸었다 → 그쪽에서는 화살표를 따라가도 돌아서지 못하고 옆으로만 미끄러졌다
    const auto = this.autoTo >= 0 && this.autoTo > this.d && !this.arrived
    if (this.autoTo >= 0 && !auto) this.autoTo = -1
    const target = ride ? (ride === 'crane' ? 2.4 : 1.3) : busy || this.arrived ? 0 : auto ? 1 : this.walking ? (this.running && !inClimb(this.d, 0.2) ? RUN_MUL : 1) : 0
    // 달리기로 올릴 때는 빨리(약 0.3초) 붙고, 멈출 때는 부드럽게
    this.speed += (target - this.speed) * Math.min(1, dt * (target > this.speed && target > 1 ? 5 : 2.5))
    // 도착·저절로 걷기 때는 몸을 길 방향으로 천천히 되돌린다
    if ((auto || this.arrived || ride) && !this.faceT) { const w = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)); this.yaw = w - w * Math.min(1, dt * 2.2) }
    if (this.speed < 0.003 && target === 0) this.speed = 0
    // 시점 전환(합장·관문 도착 때는 잠시 뒷모습으로 빠져서 동작을 보여준다)
    const fpTarget = this.view === 'first' && !busy && !this.arrived ? 1 : 0
    const rate = fpTarget < this.fp ? 1 / 0.9 : 1 / 2.6
    this.fp += Math.sign(fpTarget - this.fp) * Math.min(Math.abs(fpTarget - this.fp), dt * rate)
    const k = smooth(this.fp)
    // 오르막에서는 걸음이 조금 느려진다(영상 재생 속도도 같이 줄어 발은 미끄러지지 않음)
    const cg = climbGrade(this.d)
    const mul = ride ? 1 : cg > 0 ? 0.8 / Math.sqrt(1 + cg * cg)    // v27.1 절벽: 몸이 위로 오르는 빠르기 ≈ 걷기의 0.8배
      : lerp(1, FP_SPEED_MUL, k) * (1 - Math.min(0.15, Math.max(0, gradeAt(this.d))) * 1.6)
    // 이동: 화면 이동량 = 걸음 영상 재생 속도 × 보폭 (같은 값 사용)
    // v9: 몸이 향한 쪽으로 걷는다(길을 따라 앞뒤 cos, 옆으로 sin). 길 밖으로는 못 나간다
    // v10 점프(위로 솟았다가 떨어짐)
    if (this.airborne) {
      this.jumpV -= GRAVITY * dt; this.jumpY += this.jumpV * dt
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; this.hop = null; this.onLand?.() }
    }
    // v10 물웅덩이: 그냥 지나가면 걸음이 느려진다(뛰어넘으면 괜찮음)
    const pud = this.obstacles.find(o => o.kind === 'puddle' && Math.abs(this.d - o.d) < o.depth / 2 && this.x > o.x0 - 0.2 && this.x < o.x1 + 0.2) ?? null
    if (pud && this.jumpY < 0.05 && pud !== this.inPuddle) this.onPuddle?.(pud)
    this.inPuddle = pud && this.jumpY < 0.05 ? pud : (pud ? this.inPuddle : null)
    const wet = (this.inPuddle ? 0.55 : 1) * (this.boostT > 0 ? 1.35 : 1) * this.paceMul   // v13 동행의 바람: 잠시 1.35배
    if (this.boostT > 0) this.boostT = Math.max(0, this.boostT - dt)
    const step = this.speed * WALK_SPEED * mul * (ride ? 1 : wet) * dt, cy = ride ? 1 : Math.cos(this.yaw), sy = ride ? 0 : Math.sin(this.yaw)
    // v41 넓은 땅: 큰길 가장자리를 넘어 걸으면 실제 좌표로 걷는다(길 밖 어디든 — 가파른 비탈·물·건물·땅 끝만 막힘)
    const lim0 = sideLimit(this.d)
    const roam = this.canRoam(ride) && (Math.abs(this.x) > lim0 + 0.02 || Math.abs(this.x + step * sy) > lim0)
    this.roaming = roam
    if (this.room) {
      // 방 안: 실제 좌표로 걷고 벽에서 멈춘다. 앞벽 가운데(문)로 걸어 나가면 밖으로
      const r = this.room, b = r.b
      this.roomH += this.yaw - this.roomYaw0; this.roomYaw0 = this.yaw
      if (step > 0) {
        const nX = this.roomX + Math.sin(this.roomH) * step, nZ = this.roomZ - Math.cos(this.roomH) * step
        const { lx, lz } = toLocal(b, nX, nZ)
        if (lz > r.D / 2 - 0.5 && Math.abs(lx) < 1.5) { this.leaveRoom() }
        else {
          const q = toWorldXZ(b, Math.max(-r.W / 2 + 0.5, Math.min(r.W / 2 - 0.5, lx)), Math.max(-r.D / 2 + 0.5, Math.min(r.D / 2 - 0.5, lz)))
          this.roomX = q.X; this.roomZ = q.Z
        }
      }
    } else if (roam && step > 0) {
      const rp = this.rp && this.rp.d === this.d && this.rp.x === this.x ? this.rp : null
      const T0 = toWorld(this.d, this.x), P0 = rp ? { X: rp.X, Z: rp.Z } : T0, hd = T0.f.th + this.yaw
      const fx = Math.sin(hd) * step, fz = -Math.cos(hd) * step
      const g0 = groundAt(P0.X, P0.Z)
      // 막히면 벽을 따라 미끄러지듯(앞뒤·옆 한쪽만) 움직여 본다
      for (const [mx, mz] of [[fx, fz], [fx, 0], [0, fz]] as const) {
        const nX = P0.X + mx, nZ = P0.Z + mz
        // v47.8 비탈은 0.5m 앞 땅으로 잰다: 한 장면 걸음(2~3cm)으로 재면 땅 이음매의 작은 턱(30cm대)도 「낭떠러지」로 보여 그 자리에서 영영 막혔다
        const ml = Math.hypot(mx, mz), la = ml > 1e-6 ? 0.5 / ml : 0
        //  (전처럼 한 장면 걸음으로 잰 것과 같은 정도: 0.5m에 오르막 1.0m·내리막 1.9m까지, 그려진 길 둘레는 상관없음)
        const rise = groundAt(P0.X + mx * la, P0.Z + mz * la) - g0
        const slopeOk = (rise <= 1.0 && -rise <= 1.9) || landPathDist(nX, nZ) < 1.2
        if (!this.walkable(nX, nZ, g0, 1e3) || !slopeOk) {
          const db = mx === fx && mz === fz ? this.doorAt(nX, nZ) : null
          if (db && db === this.seal && !this.sealOpen) { if (this.time - this.sealSaid > 5) { this.sealSaid = this.time; this.onSealed?.() } continue }
          if (db) { this.enterRoom(db); break }
          continue
        }
        const l = locate(nX, nZ)
        this.d = l.d; this.x = l.x; this.targetX = l.x
        this.rp = { X: nX, Z: nZ, d: l.d, x: l.x }
        const w = hd - frame(l.d).th; this.yaw = Math.atan2(Math.sin(w), Math.cos(w))   // 실제 방향은 그대로(길이 굽어도 몸이 돌지 않게)
        break
      }
    } else if (!roam)   // 길 밖에서 서 있을 때는 길 좌표로 되돌리지 않는다
    {
      // v10 장애물: 넘을 높이보다 낮게 있으면 들어가지 못하고 그 자리에 멈춘다(옆으로는 움직일 수 있음)
      let nd = Math.max(this.minD, Math.min(this.stopD, this.d + step * cy / metricAt(this.d, this.x)))   // v41 갈림길·들판(길 옆 멀리)에서도 실제 걸음 빠르기가 같게
      const nx = this.x + step * sy
      this.obBlockT -= dt
      if (this.hop) {   // 건너뛰기: 공중에 있는 동안(약 0.8초) 장애물 너머 자리로 옮겨 간다
        const h = this.hop; h.t = Math.min(1, h.t + dt / (2 * JUMP_V / GRAVITY))
        nd = Math.max(nd, h.from + (h.to - h.from) * smooth(h.t))
      } else for (const o of this.obstacles) {
        if (o.kind === 'puddle' || o.open || this.jumpY >= o.h) continue
        const reach = o.depth / 2 + 0.3
        const inX = nx > o.x0 - 0.3 && nx < o.x1 + 0.3
        if (inX && Math.abs(nd - o.d) < reach && Math.abs(this.d - o.d) >= reach - 1e-6) {
          nd = this.d
          // v13 마음의 방패: 낮은 장애물에 막히면 하나를 써서 저절로 건너뛴다
          if (this.shields > 0 && o.kind !== 'bigtree' && this.jumpY === 0 && this.speed > 0.2) { this.shields--; this.onShield?.(); this.pendingHop = true }
          else if (this.obBlockT <= 0 && this.speed > 0.2) { this.obBlockT = 2.5; this.onBlocked?.(o) }
        }
      }
      // v41 막다른 오솔길 끝에서는 더 나아가지 않는다
      for (const b of PATH.branches ?? []) if (b.dead && nd > b.d1 - 0.6 && this.d <= b.d1 && Math.abs(this.x - b.off) < b.w + 0.6) nd = Math.min(nd, b.d1 - 0.6)
      this.d = nd
      for (const o of this.obstacles) {
        const ahead = o.d - this.d
        if (!o.open && !this.obNear.has(o) && ahead > 0 && ahead < 6 && cy > 0.4) { this.obNear.add(o); this.onObstacleNear?.(o) }
      }
      // 멀리 있는(앞 45m 밖·뒤 12m 밖) 장애물은 그리지 않는다(draw call 절약)
      for (const o of this.obstacles) if (o.obj && !(o.openT !== undefined && o.openT >= 1)) { const a = o.d - this.d; o.obj.visible = a < 45 && a > -12 }
      // 큰 나무가 비켜나는 움직임(1.8초): 오른쪽 비탈로 밀려 내려가며 사라짐
      for (const o of this.obstacles) if (o.openT !== undefined && o.obj && o.openT < 1) {
        if (!o.obj.userData.p0) o.obj.userData.p0 = o.obj.position.clone()
        o.openT = Math.min(1, o.openT + dt / 1.8)
        const e = smooth(o.openT), f = frame(o.d)
        o.obj.position.copy(o.obj.userData.p0).add(new THREE.Vector3(Math.cos(f.th), 0, Math.sin(f.th)).multiplyScalar(e * 4.5)).add(new THREE.Vector3(0, -e * 1.6, 0))
        if (o.openT >= 1) o.obj.visible = false
      }
    }
    if (!roam && !this.room) {
      const lim = sideLimit(this.d)
      this.x += step * sy
      // v41 갈림길·들판: 걸을 수 있는 띠 안으로(가장 가까운 띠)
      const cx = clampBands(this.d, this.x, lim)
      if (cx !== this.x) this.x += Math.sign(cx - this.x) * Math.min(Math.abs(cx - this.x), Math.max(step, dt * 3))
      this.targetX = this.x
    }
    if (this.d >= this.stopD && !this.arrived && Math.abs(this.x) < 4) {
      this.arrived = true; this.walking = false
      if (this.stage === 1) this.onArrive?.(); else this.onCourtyard?.()
    }
    const pw = toWorld(this.d, this.x)
    if (this.rp && this.rp.d === this.d && this.rp.x === this.x) { pw.X = this.rp.X; pw.Z = this.rp.Z }
    let py = Math.abs(this.x) <= sideLimit(this.d) + 0.05 ? walkY(this.d) : groundAt(pw.X, pw.Z)
    // v45 정자 마루·건물 기단 위에 서면 그 높이로(땅 높이에 서서 다리가 바닥에 묻히던 문제)
    const deck = this.deckAt(pw.X, pw.Z)
    this.deckY += ((deck > py ? deck - py : 0) - this.deckY) * Math.min(1, dt * 10)
    py += this.deckY
    this.player.group.position.set(pw.X, py, pw.Z)
    this.player.setAir(this.jumpY)
    this.player.setClimb(inClimb(this.d, 0) && !this.arrived)
    this.player.group.rotation.y = -pw.f.th - this.yaw
    if (this.room) { this.player.group.position.set(this.roomX, this.room.y, this.roomZ); this.player.group.rotation.y = -this.roomH }
    // 걷기 영상은 2.2배까지만 빨리 돌린다(그 이상은 다리가 너무 바쁘게 보임). 달리기 전용 영상이 생기면 교체
    this.player.update(dt, ride ? 0 : Math.min(2.2, this.speed) * mul * wet, this.airborne)
    this.treasures?.update(dt, this.time, this.player.group.position, this.room?.b ?? null)
    this.npcs?.update(this.time, this.player.group.position, this.room?.b ?? null)
    if (this.ara) { const e = this.camera.matrixWorld.elements; this.ara.update(dt, this.time, this.player.group.position, !!this.room, { X: e[0], Z: e[2] }, { X: e[12], Z: e[14] }) }
    this.rides.update(dt, this.time, this.d, this.x, this.player.group, this.player.group.rotation.y)
    this.places.update(this.time, this.d, this.x, this.yaw, sideLimit(this.d), this.stage)
    this.player.setOpacity(1 - smooth((this.fp - 0.5) / 0.35))

    // 카메라
    // 1인칭 걸음 흔들림: 발이 땅에 닿는 순간(걷기 영상 4·13프레임) 가장 낮고, 걸음 사이에 가장 높은
    // 부드러운 사인 곡선(걸음마다 1번 = 1주기에 2번). 좌우는 그 절반 빠르기로 아주 작게.
    // 시선 목표도 같이 올라가고 내려가서 화면이 '끄덕이지' 않고 몸 전체가 오르내리는 느낌만 남는다.
    const ph = (this.player.phase - this.player.contact) * Math.PI * 2
    const amp = this.speed * k * this.bobScale
    const bob = -Math.cos(ph * 2) * BOB_Y * amp
    const sway = Math.sin(ph) * BOB_X * amp
    // 카메라는 길을 따라 뒤(back)에 서서 길 앞쪽(ahead)을 본다 → 굽이에서는 자연스럽게 돌아가고,
    // 오르막에서는 앞쪽 땅이 높아져 시선이 언덕 위로 들린다.
    const ahead = lerp(CAM3.ahead, CAM1.ahead, k), back = lerp(CAM3.back + this.tall * 1.6, CAM1.back, k)
    // v9: 몸이 돌아간 만큼(yaw) 카메라도 수행자 뒤에서 같은 쪽을 바라본다(길 좌표에서 돌림 → 굽이도 자연스럽게)
    // 옆이나 뒤를 볼 때 카메라가 길 밖 숲(나무 둥치) 속으로 들어가지 않게 길 폭 안으로 붙잡는다
    // (카메라를 수행자 바로 뒤 같은 선 위에서 당겨 온다 → 수행자는 항상 화면 가운데)
    const side = Math.min(1, Math.abs(sy) * 2)        // 옆·뒤를 볼수록 카메라가 수행자와 같은 선에 선다
    const band = walkBands(this.d, sideLimit(this.d)).find(b => this.x >= b.a - 0.05 && this.x <= b.b + 0.05)
    const camL = sideLimit(this.d) + 0.8
    const off = smooth((Math.abs(this.x) - sideLimit(this.d)) / 2)   // v41 큰길 밖(갈림길·들판)에서는 카메라가 수행자를 바로 뒤에서 따른다
    const cx0 = lerp(lerp(lerp(this.x * 0.55, this.x, k), this.x, side), this.x, off)
    let bk = back
    if (Math.abs(sy) > 1e-3 && back > 0) { const edge = sy > 0 ? (band?.a ?? -camL + 0.8) - 0.8 : (band?.b ?? camL - 0.8) + 0.8; const fit = (cx0 - edge) / sy; if (fit < bk) bk = Math.max(Math.min(back, 2.2), fit) }
    const cp = toWorld(this.d - bk * cy, cx0 - bk * sy + sway * cy)
    const camNear = back > 0 ? bk / back : 1             // 카메라를 당겨 왔으면 시선도 가까이·낮게
    const ah = ahead * lerp(0.45, 1, camNear)
    const lp = toWorld(this.d + ah * cy, lerp(lerp(lerp(this.x * 0.7, this.x, k), this.x, side), this.x, off) + ah * sy + sway * cy)
    { // v41 멀리 보면 굽이에서 수행자가 화면 밖으로 밀리므로, 몸이 향한 곧은 방향과 섞는다
      const H0 = pw.f.th + this.yaw, sX = pw.X + Math.sin(H0) * ah, sZ = pw.Z - Math.cos(H0) * ah
      lp.X = lerp(lp.X, sX, 0.6); lp.Z = lerp(lp.Z, sZ, 0.6) }
    const hy = py
    const camY = hy + lerp(lerp(1.95, CAM3.y, camNear) + this.tall * 0.9, CAM1.y + this.tall * 0.4, k) + bob + this.jumpY * lerp(0.45, 1, k)
    const lookY = lerp(hy, walkY(this.d + ah * cy), 0.75) + lerp(CAM3.lookY + this.tall * 0.4, CAM1.lookY + this.tall * 0.4, k) + bob + this.jumpY * lerp(0.3, 0.9, k)
    // v27.1 절벽 오르기: 카메라를 수행자 높이 가까이 내리고 벽 위쪽(수행자 머리 위)을 올려다본다 → 오르는 모습이 화면 가운데
    let cf = 0
    for (const c of PATH.climbs ?? []) cf = Math.max(cf, smooth((this.d - (c[0] - 2.5)) / 2) * (1 - smooth((this.d - (c[1] + 0.2)) / 1.6)))
    if (cf > 0) {
      const wp = toWorld(Math.max(this.d + 0.4, (PATH.climbs ?? []).find(c => this.d < c[1] + 2)?.[0] ?? this.d), this.x)
      const cy2 = lerp(camY, py + 0.9 + this.tall * 0.5, cf), ly2 = lerp(lookY, py + 1.9 + this.tall * 0.6, cf)
      const bp2 = toWorld(this.d - lerp(bk, Math.max(bk, 4.2), cf) * cy, cx0 - bk * sy)
      this.camera.position.set(lerp(cp.X, bp2.X, cf), cy2, lerp(cp.Z, bp2.Z, cf))
      this.camera.lookAt(lerp(lp.X, wp.X, cf), ly2, lerp(lp.Z, wp.Z, cf))
    } else {
      // v41 길 밖(넓은 땅)에서는 실제 좌표로 수행자 뒤를 따른다(길 좌표는 멀리서 휘어 보이므로)
      const H = pw.f.th + this.yaw
      const dh = Math.atan2(Math.sin(H - this.camH), Math.cos(H - this.camH)); this.camH += dh * Math.min(1, dt * (this.followCam ? 2.2 : 6))   // v46.4 좌우로 쏠린 아바타가 빨리 가운데로 · v47.10 화살표 따라 저절로 걸을 때는 천천히(화면 흔들림)
      if (off > 0.001) {
        const sH = Math.sin(this.camH), cH = Math.cos(this.camH)
        let bkF = back   // 카메라가 건물 벽 안으로 들어가면 수행자 쪽으로 당긴다
        while (bkF > 1.2 && bldAt(pw.X - sH * bkF, pw.Z + cH * bkF, 2.2)) bkF -= 0.4   // 처마까지
        const fX = pw.X - sH * bkF, fZ = pw.Z + cH * bkF
        const fY = Math.max(py + lerp(lerp(1.75, CAM3.y, bkF / back) + this.tall * 0.9, CAM1.y + this.tall * 0.4, k) + bob + this.jumpY * lerp(0.45, 1, k), groundAt(fX, fZ) + 0.9)   // 처마 밑으로 당기면 낮게
        const near = bkF / back   // 건물 때문에 카메라를 당겼으면 가까이·낮게 본다(수행자가 화면 아래로 빠지지 않게)
        const aheadF = lerp(ahead * 2, ahead, k) * lerp(0.3, 1, near)   // 넓은 땅에서는 멀리(지평선·하늘이 화면 위 1/4 에 보이게)
        const aX = pw.X + sH * aheadF, aZ = pw.Z - cH * aheadF
        const aY = lerp(py, groundAt(aX, aZ), 0.5) + lerp(lerp(0.6, CAM3.lookY + 0.9, near) + this.tall * 0.4, CAM1.lookY + this.tall * 0.4, k) + bob
        this.camera.position.set(lerp(cp.X, fX, off), lerp(camY, fY, off), lerp(cp.Z, fZ, off))
        this.camera.lookAt(lerp(lp.X, aX, off), lerp(lookY, aY, off), lerp(lp.Z, aZ, off))
      } else {
        this.camera.position.set(cp.X, camY, cp.Z)
        this.camera.lookAt(lp.X, lookY, lp.Z)
      }
    }
    if (this.room) {
      // 방 안 카메라: 수행자 뒤 위에서, 벽 밖으로 나가지 않게
      const r = this.room, b = r.b
      const dh = Math.atan2(Math.sin(this.roomH - this.camH), Math.cos(this.roomH - this.camH)); this.camH += dh * Math.min(1, dt * 4)
      const sH = Math.sin(this.camH), cH = Math.cos(this.camH), bkR = lerp(3.4, 0.01, k)
      const c = toLocal(b, this.roomX - sH * bkR, this.roomZ + cH * bkR)
      const q = toWorldXZ(b, Math.max(-r.W / 2 + 0.25, Math.min(r.W / 2 - 0.25, c.lx)), Math.max(-r.D / 2 + 0.25, Math.min(r.D / 2 - 0.25, c.lz)))
      this.camera.position.set(q.X, r.y + lerp(Math.min(2.4, r.H - 0.4), 1.25, k), q.Z)
      this.camera.lookAt(this.roomX + sH * 4, r.y + lerp(1.3, 1.25, k), this.roomZ - cH * 4)
    }
    // v47.2 혜화 님 「좌우로 움직이면 아바타가 가운데가 아니라 한쪽으로 쏠려 조작이 안 된다 · 늘 이게 문제」:
    //  카메라가 몸 방향·길 방향을 늦게 따라가서 아바타가 화면 옆으로 밀렸다 → 카메라를 옆으로 옮겨(보는 방향은 그대로) 아바타가 늘 화면 가로 가운데에 오게
    if (!this.room && k < 0.5) {
      this.camera.updateMatrixWorld()
      const e = this.camera.matrixWorld.elements, c = this.camera.position, me = this.player.group.position
      const side = (me.x - c.x) * e[0] + (me.y - c.y) * e[1] + (me.z - c.z) * e[2]
      const f = (1 - 2 * k) * (1 - this.talkSide)
      c.x += e[0] * side * f; c.y += e[1] * side * f; c.z += e[2] * side * f
    }
    // v46.6 이야기 중(서 있을 때): 카메라가 내 어깨 너머(뒤쪽 비스듬히)로 가서, 마주 선 상대의 앞모습과 내 뒷모습이 함께 보인다
    { const want = this.talkFace && !this.walking && !this.room && this.fp < 0.3 ? 1 : 0
      this.talkSide += (want - this.talkSide) * Math.min(1, dt * 2.5)
      if (this.talkSide > 0.005 && this.talkFace) {
        const k = smooth(this.talkSide), me = this.player.group.position, q = toWorld(this.talkFace.d, this.talkFace.x)
        let ux = q.X - me.x, uz = q.Z - me.z; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L
        const rx = -uz, rz = ux   // 내 오른쪽
        // v47.19 혜화 님 「대화할 때 아바타들이 전부 보여야 하고 말풍선도 보여야 한다 · 여러 명이어도 작게」:
        //  어깨 너머 가까운 화면 → 높고 넓게 물러나 이야기하는 사람 모두(나·상대·곁에 선 사람)가 작게 한 화면에 들어오게
        const pts = [{ X: me.x, Z: me.z }, { X: q.X, Z: q.Z }, ...this.talkGroup]
        let mx = 0, mz = 0; for (const o of pts) { mx += o.X; mz += o.Z } mx /= pts.length; mz /= pts.length
        let R = 0; for (const o of pts) R = Math.max(R, Math.hypot(o.X - mx, o.Z - mz))
        let bx = -ux * 0.85 + rx * 0.5, bz = -uz * 0.85 + rz * 0.5; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl
        const D = 3.9 + R * 1.8, H = D * 0.7
        const c = this.camera.position
        const tx = mx + bx * D, tz = mz + bz * D, ty = me.y + 1 + H
        c.set(c.x + (tx - c.x) * k, c.y + (ty - c.y) * k, c.z + (tz - c.z) * k)
        this.camera.updateMatrixWorld()
        const e = this.camera.matrixWorld.elements, T = { x: c.x - e[8] * 5, y: c.y - e[9] * 5, z: c.z - e[10] * 5 }
        const M = { x: mx, y: me.y + 0.9, z: mz }
        this.camera.lookAt(T.x + (M.x - T.x) * k, T.y + (M.y - T.y) * k, T.z + (M.z - T.z) * k)
      } }
    this.camera.updateMatrixWorld()
    this.squirrels.update(dt, this.d, this.camera)
    this.hares.update(dt, this.d, this.camera)
    this.pheasants.update(dt, this.d, this.camera)
    this.raccoons.update(dt, this.d, this.camera)
    this.life.update(dt, this.time, this.d, this.camera)   // 카메라가 자리 잡은 뒤(학이 시선 앞에 나타나도록)
    // v19 안개: 계곡·대숲·전나무 숲·연못에서 짙게, 꽃길·마당은 엷게
    const mz = ZONES[Math.max(0, zoneIndex(this.d))].name
    this.mist.update(dt, this.d, this.tier === 'low' ? 0 : (MIST_DENS[mz] ?? 0.4) * 0.5, (this.scene.fog as THREE.Fog).color)   // 화질 낮음에서는 안개를 끈다(draw call 아끼기)
    const hd = Math.hypot(lp.X - cp.X, lp.Z - cp.Z)
    { const e = this.camera.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10]   // 실제 카메라가 보는 쪽
      this.placeSky(Math.atan2(-fy, Math.hypot(fx, fz)), Math.atan2(fx, -fz)) }
    this.keeper.update(dt, this.camera.position)
    this.bigmonk.group.visible = this.stage === 2
    if (this.stage === 2) this.bigmonk.update(dt, this.camera.position)
    if (this.guide) { this.guide.group.visible = this.stage === 2; if (this.stage === 2) this.guide.update(dt, this.camera.position) }

    // v8: 일주문 통과 — 카메라가 문에 닿기 전부터 빛이 차오르고, 문을 지나면 걷히며 경내가 보인다
    if (this.stage === 2) {
      const camD = this.d - back * cy, g0 = GATE_D - 0.6
      this.passage = 0.55 * (camD < g0 ? smooth((camD - (g0 - 2.5)) / 2.5) : 1 - smooth((camD - g0) / 1.6))   // v41 혜화 님: 문 지나고 하얀 빛에 경내가 안 보임 → 짧고 옅게(전: 앞 5.5m·뒤 4.5m, 진하기 1)
      const past = camD > GATE_D - 0.4
      for (const o of this.gateParts) o.visible = !past
    } else this.passage = 0

    // 구역
    // v41 큰길 사건(사슴·다리·안내·문지기)은 큰길 가까이에서만. 넓은 땅에서는 가까운 곳(마을·연못…) 이름을 보여 준다
    const onRoad = Math.abs(this.x) < sideLimit(this.d) + 6 && !this.room
    if (onRoad) {
      if (this.landPlace) { this.landPlace = ''; this.zone = -1 }
      const zi = zoneIndex(this.d)
      if (zi !== this.zone) { this.zone = zi; this.onZone?.(zi) }
      if (!this.deer.shown && this.d > this.deer.d - 24) { this.deer.shown = true; this.onDeer?.() }
      const ob = onBridge(this.d); if (ob && !this.wasOnBridge) this.onBridgeEnter?.(); this.wasOnBridge = ob
      const cl = inClimb(this.d, 1.2); if (cl && !this.wasClimb && this.d < (PATH.climbs ?? []).find(c => this.d < c[1] + 1.2)![0]) this.onPathNote?.('앞에 절벽 · 위로 밀면 손발로 타고 오릅니다'); this.wasClimb = cl
      const notes = PATH.notes ?? []
      while (this.noteI < notes.length && this.d >= notes[this.noteI][0]) { if (this.d - notes[this.noteI][0] < 6) this.onPathNote?.(notes[this.noteI][1]); this.noteI++ }
      if (this.stage === 1 && !this.keeperSeen && this.d > KEEPER.d - 16) { this.keeperSeen = true; this.onKeeperSeen?.() }
    } else if (this.land && !this.room) {
      const P = this.player.group.position
      let best = '', bd = Infinity
      for (const p of this.land.pois) { const q = Math.hypot(P.x - p.X, P.z - p.Z) - p.r; if (q < 14 && q < bd) { bd = q; best = p.name } }
      const A = this.land.ara
      if (A && Math.hypot(P.x - A.X, P.z - A.Z) < A.r + 6) best = A.name
      const nm = best || '들판'
      if (nm !== this.landPlace) { this.landPlace = nm; this.onLandPlace?.(nm) }
    }

    // 계곡 물 흐름, 일주문 빛
    this.waterTex.offset.x = (this.waterTex.offset.x + dt * RIVER.flow) % 1          // 길을 가로질러 흐름
    this.pondTex.offset.y = Math.sin(this.time * 0.25) * 0.04; this.pondTex.offset.x = (this.pondTex.offset.x + dt * 0.012) % 1   // 연못은 아주 천천히 일렁임
    this.waterTex2.offset.x = (this.waterTex2.offset.x + dt * 0.05) % 1; this.waterTex2.offset.y = Math.sin(this.time * 0.4) * 0.03
    const near = smooth((this.d - (GATE_D - 45)) / 30)
    this.gateGlow.material.opacity = this.arrived ? 0.95 + Math.sin(this.time * 1.6) * 0.05 : near * (0.6 + Math.sin(this.time * 1.6) * 0.08)
    if (this.gateOpenT >= 0 && this.gateOpenT < 1) {
      this.gateOpenT = Math.min(1, this.gateOpenT + dt / 1.8)
      this.gateOpenMat.opacity = smooth(this.gateOpenT)
    }
    if (this.gateOpenT > 0) {
      const o = smooth(this.gateOpenT)
      this.gateGlow.material.opacity = Math.max(this.gateGlow.material.opacity, o * (1 + Math.sin(this.time * 1.2) * 0.04))
      this.gateGlow.scale.x = 2.6 + o * 1.4
    } else this.gateGlow.scale.x = 2.6
    // v16 천왕문: 마당에 가까워지면 문틈 빛, 열리면 크게
    for (const o of this.gate2Parts) o.visible = this.stage === 2
    if (this.gate2OpenT >= 0 && this.gate2OpenT < 1) { this.gate2OpenT = Math.min(1, this.gate2OpenT + dt / 1.8); this.gate2OpenMat.opacity = smooth(this.gate2OpenT) }
    {
      const o2 = this.gate2OpenT > 0 ? smooth(this.gate2OpenT) : 0
      const near2 = this.stage === 2 ? smooth((this.d - (GATE2_D - 30)) / 20) : 0
      this.gate2Glow.material.opacity = Math.max(near2 * (0.35 + Math.sin(this.time * 1.6) * 0.05), o2 * (1 + Math.sin(this.time * 1.2) * 0.04))
      this.gate2Glow.scale.x = 3.2 + o2 * 1.6
    }

    // 연꽃
    for (const l of this.lotus) {
      if (l.state === 2) continue
      const rel = l.d - this.d
      l.g.visible = rel > -3 && rel < 70
      if (!l.g.visible) continue
      if (l.state === 0) {
        l.flower.position.y = 0.12 + Math.sin(this.time * 2.2 + l.d) * 0.05
        l.glow.material.opacity = 0.75 + Math.sin(this.time * 3 + l.d) * 0.2
        if (Math.abs(rel) < 0.6 && Math.abs(l.x - this.x) < 0.7) { l.state = 1; this.lotusCount++; this.onLotus?.(this.lotusCount) }
      } else {
        l.f += dt / 0.8
        l.flower.position.y = 0.12 + l.f * 0.9
        l.flower.material.opacity = Math.max(0, 1 - l.f)
        l.glow.scale.setScalar(1.3 + l.f * 1.6); l.glow.material.opacity = Math.max(0, 1 - l.f)
        if (l.f >= 1) { l.state = 2; l.g.visible = false }
      }
    }

    // v13 아이템
    this.items.update(dt, this.time, this.d, this.x, this.jumpY)
    if (this.pendingHop) { this.pendingHop = false; this.jump() }

    // 꽃잎(카메라 주변 상자 안에서 순환, 구역마다 양이 다름)
    const n = Math.min(MAX_PETALS, Math.round(this.cfg.petals * ZONES[Math.max(0, zoneIndex(this.d))].petals))
    this.petals.geometry.setDrawRange(0, n)
    this.petals.visible = n > 0
    if (n > 0) {
      const P = this.petalPos, pc = toWorld(this.d + 7, this.x)
      for (let i = 0; i < n; i++) {
        const p = this.petalPh[i], j = i * 3
        P[j] += (Math.sin(this.time * 0.9 + p * 6.28) * 0.35 + 0.18) * dt
        P[j + 1] -= (0.32 + p * 0.25) * dt
        P[j + 2] += 0.12 * dt
        if (P[j + 1] < pc.f.y - 0.5) P[j + 1] += 7; else if (P[j + 1] > pc.f.y + 6.5) P[j + 1] -= 7
        const rx = P[j] - pc.X; if (rx > 10) P[j] -= 20; else if (rx < -10) P[j] += 20
        const rz = P[j + 2] - pc.Z; if (rz > 10) P[j + 2] -= 20; else if (rz < -10) P[j + 2] += 20
      }
      ;(this.petals.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }

    // 안개 색: 장소에 맞게 부드럽게
    {
      const sD = riverDist(this.d), bD = Math.max(0, BAMBOO.d0 - this.d, this.d - BAMBOO.d1)
      const st = 1 - smooth(sD / 12), bt = 1 - smooth(bD / 8)
      const fc = (this.scene.fog as THREE.Fog).color
      fc.copy(FOG).lerp(FOG_STREAM, st).lerp(FOG_BAMBOO, bt).lerp(FOG_TEMPLE, smooth((this.d - GATE_D + 4) / 14))
      if (this.fogMul !== 1) fc.multiplyScalar(lerp(this.fogMul, 1, smooth((this.d - 116) / 14)))   // v27 동굴: 어두운 안개 → 출구에서 밝아짐
      ;(this.scene.background as THREE.Color).copy(fc)
    }
    // 주변 소리(0.25초마다): 계곡에 가까울수록 물소리, 대나무 숲 안에서는 댓잎 소리
    this.ambT -= dt
    if (this.ambT <= 0) {
      this.ambT = 0.25
      const sDist = riverDist(this.d)
      const stream = Math.max(1 - smooth(sDist / 18), (1 - smooth(pondDist(this.d) / 10)) * 0.35)   // 연못가는 잔잔한 물소리만
      const bDist = Math.max(0, BAMBOO.d0 - this.d, this.d - BAMBOO.d1)
      const bamboo = 1 - smooth(bDist / 8)
      this.onAmb?.(1 - bamboo * 0.55, stream, bamboo)
    }
    const dc = (window as unknown as { __camAt?: number[] }).__camAt   // 시험용: 사진 찍을 때 카메라 자리 고정
    if (dc) { this.camera.position.set(dc[0], dc[1], dc[2]); this.camera.lookAt(dc[3], dc[4], dc[5]) }
    this.renderer.render(this.scene, this.camera)
  }

  /** v27 다른 세계로 갈 때: GPU 자원을 모두 풀고 렌더러를 닫는다(같은 canvas 에 새 장면을 만든다) */
  dispose() {
    const texs = new Set<THREE.Texture>()
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const mt of mats) { for (const v of Object.values(mt)) if (v instanceof THREE.Texture) texs.add(v); mt.dispose() }
    })
    for (const t of texs) t.dispose()
    for (const t of this.skinTex) t.dispose()
    this.renderer.renderLists.dispose()
    this.renderer.dispose()
  }

  /** 시작 전에 셰이더·텍스처를 GPU 에 미리 올려서 첫 화면 끊김을 줄인다 */
  warmup() { this.renderer.compile(this.scene, this.camera); this.renderer.render(this.scene, this.camera) }

  stats() {
    const i = this.renderer.info.render
    return { calls: i.calls, tris: i.triangles, pr: this.renderer.getPixelRatio(), tier: this.tier, w: this.canvas.width, h: this.canvas.height }
  }
}
