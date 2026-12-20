// v41 큰 건물(한옥): ChatGPT 가 그린 재질 시트(hanok_kit.webp, 4x2 칸) 한 장으로 기단·벽·창살문·단청·기와지붕을 짜 맞춘다.
// 모든 건물을 한 덩어리로 합쳐 그리기 1번. 빛 계산 없이 면 방향마다 밝기만 달리해서(정점 색) 입체로 보이게 한다.
// 칸: 0 기와 · 1 회벽과 기둥 · 2 창살문 · 3 단청 띠 · 4 화강암 기단 · 5 나무 마루 · 6 단청 천장 · 7 박석
import * as THREE from 'three'
import type { Bld } from './land'

export const VS = /* glsl */`
attribute vec4 cell; attribute vec3 color;
varying vec2 vUv; varying vec4 vCell; varying vec3 vCol;
#include <fog_pars_vertex>
void main() {
  vUv = uv; vCell = cell; vCol = color;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
export const FS = /* glsl */`
uniform sampler2D map;
varying vec2 vUv; varying vec4 vCell; varying vec3 vCol;
#include <fog_pars_fragment>
void main() {
  vec2 f = fract(vUv);
  vec2 a = vCell.xy + f * vCell.zw;
  vec2 g = vUv * vCell.zw;   // 칸 안에서 반복해도 경계에서 흐림 단계가 튀지 않게
  vec4 c = textureGrad(map, a, dFdx(g), dFdy(g));
  if (c.a < 0.4) discard;   // v47.5 장식(열린 문·현판·등)은 투명한 바탕
  gl_FragColor = vec4(c.rgb * vCol, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

const COLS = 4, INSET = 0.035
/** 칸 k 의 (u0, v0, du, dv) — 텍스처 v 는 아래가 0 */
function cellOf(k: number, ROWS: number, cols = COLS) {
  const cx = k % cols, cy = Math.floor(k / cols)
  const du = 1 / cols, dv = 1 / ROWS
  return [cx * du + du * INSET, 1 - (cy + 1) * dv + dv * INSET, du * (1 - 2 * INSET), dv * (1 - 2 * INSET)]
}

export class Mesher {
  /** rows: 시트의 줄 수(한옥 재질 시트 4줄 = 칸 0~15, 실내 시트 2줄) */
  constructor(public rows = 4, public cols = COLS) {}
  pos: number[] = []; uv: number[] = []; cell: number[] = []; col: number[] = []; idx: number[] = []
  /** 네 점 사각형(반시계) · 텍스처 반복 수(ru, rv) · 칸 · 밝기 */
  quad(p: THREE.Vector3[], ru: number, rv: number, k: number, shade: number, tint: [number, number, number] = [1, 1, 1]) {
    const b = this.pos.length / 3, c = cellOf(k, this.rows, this.cols)
    const uvs = [[0, 0], [ru, 0], [ru, rv], [0, rv]]
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i].x, p[i].y, p[i].z); this.uv.push(uvs[i][0], uvs[i][1]); this.cell.push(...c)
      this.col.push(shade * tint[0], shade * tint[1], shade * tint[2])
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  /** 상자(옆면 4 + 윗면) */
  box(o: THREE.Matrix4, w: number, h: number, d: number, k: number, top: number, tile: number, tint?: [number, number, number], y0 = 0) {
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(o)
    const x = w / 2, z = d / 2
    this.quad([P(-x, y0, z), P(x, y0, z), P(x, y0 + h, z), P(-x, y0 + h, z)], w / tile, h / tile, k, 0.98, tint)
    this.quad([P(x, y0, -z), P(-x, y0, -z), P(-x, y0 + h, -z), P(x, y0 + h, -z)], w / tile, h / tile, k, 0.72, tint)
    this.quad([P(x, y0, z), P(x, y0, -z), P(x, y0 + h, -z), P(x, y0 + h, z)], d / tile, h / tile, k, 0.85, tint)
    this.quad([P(-x, y0, -z), P(-x, y0, z), P(-x, y0 + h, z), P(-x, y0 + h, -z)], d / tile, h / tile, k, 0.8, tint)
    this.quad([P(-x, y0 + h, z), P(x, y0 + h, z), P(x, y0 + h, -z), P(-x, y0 + h, -z)], w / tile, d / tile, top, 1.0, tint)
  }
  /** 팔작지붕 비슷한 우진각 지붕: 처마 끝이 살짝 들리고, 아래는 단청 천장 */
  roof(o: THREE.Matrix4, w: number, d: number, y: number, rise: number, over: number, tint?: [number, number, number], rc = 0, under = 6) {
    const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
    const W = w / 2 + over, D = d / 2 + over, rx = Math.max(0.6, W - D * 0.9), up = Math.min(0.7, over * 0.35)
    // 네 모서리(들린 처마), 용마루 두 점
    const c = [P(-W, y + up, D), P(W, y + up, D), P(W, y + up, -D), P(-W, y + up, -D)]
    const mid = [P(-W * 0.55, y - 0.05, D), P(W * 0.55, y - 0.05, D), P(W * 0.55, y - 0.05, -D), P(-W * 0.55, y - 0.05, -D)]
    const r0 = P(-rx, y + rise, 0), r1 = P(rx, y + rise, 0)
    const tile = 1.6
    // 앞·뒤 경사면(가운데가 처진 두 조각씩)
    this.quad([c[0], mid[0], r0, r0], 1, 1, rc, 0.95, tint) // 왼쪽 앞 삼각(작음)
    this.quad([mid[0], mid[1], r1, r0], (W * 1.1) / tile, (D + rise) / tile, rc, 0.95, tint)
    this.quad([mid[1], c[1], r1, r1], 1, 1, rc, 0.95, tint)
    this.quad([c[2], mid[2], r1, r1], 1, 1, rc, 0.7, tint)
    this.quad([mid[2], mid[3], r0, r1], (W * 1.1) / tile, (D + rise) / tile, rc, 0.7, tint)
    this.quad([mid[3], c[3], r0, r0], 1, 1, rc, 0.7, tint)
    // 옆 경사면(합각)
    this.quad([c[1], c[2], r1, r1], (D * 2) / tile, rise / tile + 0.5, rc, 0.84, tint)
    this.quad([c[3], c[0], r0, r0], (D * 2) / tile, rise / tile + 0.5, rc, 0.8, tint)
    // 용마루
    this.box(new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(0, y + rise - 0.05, 0)), rx * 2 + 0.4, 0.35, 0.45, 4, 4, 1.2, [0.55, 0.55, 0.6])
    // 처마 밑(단청 천장) — 아래에서 올려다볼 때
    this.quad([c[3], c[2], c[1], c[0]], (W * 2) / 2.2, (D * 2) / 2.2, under, 0.75)
  }
}

/** 건물 하나를 짓는다(실제 좌표, 땅 높이 y) */
function build(m: Mesher, b: Bld, y: number, tint?: [number, number, number], dm?: Mesher, fm?: Mesher) {
  const o = new THREE.Matrix4().makeRotationY(-b.rot).premultiply(new THREE.Matrix4().makeTranslation(b.X, y, b.Z))
  const T = (x: number, yy: number, z: number) => new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(x, yy, z))
  const base = b.kind === 'stall' ? 0.25 : b.kind === 'house' ? 0.5 : 0.8
  const hsh = Math.abs(Math.sin(b.X * 12.9898 + b.Z * 78.233) * 43758.5453) % 1
  if (b.kind === 'pagoda' && dm) {
    // v47.5 석탑: ChatGPT 그림(삼층·오층 두 가지)을 십자로 세운다 + 낮은 돌 받침
    const five = hsh < 0.5, asp = five ? 0.4 : 0.6, H = Math.max(5.5, b.w * (five ? 2.9 : 2.3)), W = H * asp
    const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
    m.box(o, W * 1.15, 0.25, W * 1.15, 4, 4, 1.2, undefined, -0.3)
    for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
      const c = Math.cos(a) * W / 2, sn = Math.sin(a) * W / 2
      dm.quad([P(-c, -0.1, -sn), P(c, -0.1, sn), P(c, H, sn), P(-c, H, -sn)], 1, 1, five ? DET.pagoda5 : DET.pagoda3, a === 0 ? 1 : 0.9)
    }
    return
  }
  if (b.kind === 'pagoda') {
    let w = b.w, yy = 0
    m.box(o, w + 0.8, 0.7, w + 0.8, 4, 4, 1.2)
    yy = 0.7
    for (let i = 0; i < 5; i++) {
      const h = 0.9 - i * 0.08
      m.box(T(0, yy, 0), w, h, w, 4, 4, 1.0); yy += h
      m.box(T(0, yy, 0), w + 0.6, 0.18, w + 0.6, 4, 4, 1.0, [0.8, 0.8, 0.82]); yy += 0.18
      w *= 0.86
    }
    m.box(T(0, yy, 0), 0.3, 1.2, 0.3, 4, 4, 1.0, [0.9, 0.8, 0.5])
    return
  }
  if (b.kind === 'cave' && dm) {
    // v47.5 동굴: 바위 언덕 + 앞면에 나무 틀·등불 달린 굴 입구 그림(ChatGPT) — 들어갈 수 있는 곳임이 보이게
    const g: [number, number, number] = [0.85, 0.88, 0.82]
    m.box(T(0, -0.6, 0), b.w, b.h * 0.55 + 0.6, b.dp, 15, 15, 2.4, g)
    m.box(T(-b.w * 0.18, b.h * 0.5, -b.dp * 0.1), b.w * 0.7, b.h * 0.3, b.dp * 0.75, 15, 15, 2.4, [0.8, 0.84, 0.78])
    m.roof(T(0, 0, 0), b.w * 0.92, b.dp * 0.9, b.h * 0.55, b.h * 0.42, 0.2, [0.78, 0.8, 0.74], 15, 15)
    const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
    const z = b.dp / 2 + 0.08, ew = Math.min(b.w * 0.8, 7.5), eh = ew / 1.06
    dm.quad([P(-ew / 2, -0.25, z), P(ew / 2, -0.25, z), P(ew / 2, eh - 0.25, z), P(-ew / 2, eh - 0.25, z)], 1, 1, DET.cave, 1)
    return
  }
  if (b.kind === 'cave') {
    // 동굴: 이끼 낀 바위 언덕(바위 재질 15·12) + 앞면 가운데 어두운 굴 입구
    const g: [number, number, number] = [0.85, 0.88, 0.82]
    m.box(T(0, -0.6, 0), b.w, b.h * 0.55 + 0.6, b.dp, 15, 15, 2.4, g)
    m.box(T(-b.w * 0.18, b.h * 0.5, -b.dp * 0.1), b.w * 0.7, b.h * 0.3, b.dp * 0.75, 15, 15, 2.4, [0.8, 0.84, 0.78])
    m.roof(T(0, 0, 0), b.w * 0.92, b.dp * 0.9, b.h * 0.55, b.h * 0.42, 0.2, [0.78, 0.8, 0.74], 15, 15)
    const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
    const z = b.dp / 2 + 0.03, ew = 1.5, eh = Math.min(3, b.h * 0.5)
    m.quad([P(-ew, 0, z), P(ew, 0, z), P(ew * 0.75, eh, z), P(-ew * 0.75, eh, z)], 1, 1, 12, 0.1)          // 굴 입구(어둠)
    m.quad([P(-ew - 0.5, 0, z + 0.02), P(-ew, 0, z + 0.02), P(-ew * 0.75, eh + 0.3, z + 0.02), P(-ew - 0.3, eh, z + 0.02)], 1, 1, 13, 0.7)
    m.quad([P(ew, 0, z + 0.02), P(ew + 0.5, 0, z + 0.02), P(ew + 0.3, eh, z + 0.02), P(ew * 0.75, eh + 0.3, z + 0.02)], 1, 1, 13, 0.7)
    return
  }
  // 기단
  m.box(o, b.w + 1.6, base, b.dp + 1.6, 4, 7, 1.4, undefined, -0.4)
  const wallH = b.kind === 'hall' ? b.h * 0.48 : b.kind === 'tower' ? b.h * 0.36 : b.h * 0.55
  const y1 = base - 0.4
  if (b.kind === 'pavilion' || b.kind === 'stall') {
    // 기둥만(사방이 트인 정자)
    m.box(T(0, y1, 0), b.w, 0.25, b.dp, 5, 5, 1.6)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(T(sx * (b.w / 2 - 0.3), y1, sz * (b.dp / 2 - 0.3)), 0.35, wallH, 0.35, 1, 5, 2, [1.0, 0.55, 0.45])
    m.box(T(0, y1 + wallH - 0.5, 0), b.w, 0.5, b.dp, 3, 6, 1.0)
    m.roof(T(0, 0, 0), b.w, b.dp, y1 + wallH, b.kind === 'stall' ? 1.2 : 2.2, b.kind === 'stall' ? 0.6 : 1.5, b.kind === 'stall' ? [0.85, 0.72, 0.5] : undefined)
    if (dm) {
      const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
      const y0 = y1 + 0.25, W = b.w / 2 - 0.3, D = b.dp / 2 - 0.3
      if (b.kind === 'pavilion') {
        // 정자 난간: 네 면(앞 가운데는 오르는 자리로 비움)
        const rh = 0.75
        const rail = (a: THREE.Vector3, c: THREE.Vector3, sh: number) => dm.quad([a, c, c.clone().setY(c.y + rh), a.clone().setY(a.y + rh)], Math.max(1, Math.round(a.distanceTo(c) / 2.2)), 1, DET.railing, sh)
        rail(P(-W, y0, -D), P(W, y0, -D), 0.75); rail(P(W, y0, -D), P(W, y0, D), 0.85); rail(P(-W, y0, D), P(-W, y0, -D), 0.8)
        rail(P(-W, y0, D), P(-0.8, y0, D), 1); rail(P(0.8, y0, D), P(W, y0, D), 1)
      } else {
        // 장터 가게: 과일·떡·항아리 놓인 판매대
        const cw = Math.min(b.w - 0.4, 3.4), ch = cw * 0.62
        dm.quad([P(-cw / 2, -0.1, D + 0.35), P(cw / 2, -0.1, D + 0.35), P(cw / 2, ch - 0.1, D + 0.35), P(-cw / 2, ch - 0.1, D + 0.35)], 1, 1, DET.stall, 1)
      }
    }
    return
  }
  let wy = y1
  // 마을 집·암자는 초가(짚 지붕 8, 흙벽 9) — 절 건물과 달라 보이게
  const thatch = b.kind === 'house' && !b.tiled, wc = thatch ? 9 : 1
  if (b.kind === 'tower') {
    // 아래층은 기둥, 위층은 벽(누각)
    const lh = b.h * 0.34
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) m.box(T(sx * (b.w / 2 - 0.3), wy, sz * (b.dp / 2 - 0.3)), 0.4, lh, 0.4, 1, 5, 2, [1.0, 0.55, 0.45])
    m.box(T(0, wy + lh, 0), b.w + 0.8, 0.3, b.dp + 0.8, 5, 5, 1.6)
    wy += lh + 0.3
  }
  // 벽: 앞면 가운데 칸은 창살문, 나머지는 회벽(문은 건물 앞쪽 +z)
  let bays = Math.max(1, Math.round(b.w / 3)); if (bays % 2 === 0) bays++   // 홀수 칸: 문이 앞면 한가운데
  const bw = b.w / bays
  const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
  for (let i = 0; i < bays; i++) {
    const x0 = -b.w / 2 + i * bw, x1 = x0 + bw, mid = i === Math.floor(bays / 2) || (bays >= 5 && Math.abs(i - (bays - 1) / 2) <= 1)
    m.quad([P(x0, wy, b.dp / 2), P(x1, wy, b.dp / 2), P(x1, wy + wallH, b.dp / 2), P(x0, wy + wallH, b.dp / 2)], 1, mid ? 1 : wallH / 2.4, mid ? 2 : wc, 1.0)
    m.quad([P(x1, wy, -b.dp / 2), P(x0, wy, -b.dp / 2), P(x0, wy + wallH, -b.dp / 2), P(x1, wy + wallH, -b.dp / 2)], 1, wallH / 2.4, wc, 0.72)
  }
  const sb = Math.max(1, Math.round(b.dp / 3)), sw = b.dp / sb
  for (let i = 0; i < sb; i++) {
    const z0 = -b.dp / 2 + i * sw, z1 = z0 + sw
    m.quad([P(b.w / 2, wy, z1), P(b.w / 2, wy, z0), P(b.w / 2, wy + wallH, z0), P(b.w / 2, wy + wallH, z1)], 1, wallH / 2.4, wc, 0.86)
    m.quad([P(-b.w / 2, wy, z0), P(-b.w / 2, wy, z1), P(-b.w / 2, wy + wallH, z1), P(-b.w / 2, wy + wallH, z0)], 1, wallH / 2.4, wc, 0.8)
  }
  // v47.16 혜화 님 「건물을 더 정교하게」: 세계마다 ChatGPT 가 그린 앞면 그림(facadeN.webp, 위에서부터 0 큰 법당 · 1 작은 절집 · 2 기와 민가 · 3 초가)을 앞벽 한 장으로
  const fc = fm && b.kind !== 'gatehouse' ? (thatch ? 3 : b.kind === 'house' ? 2 : b.kind === 'hall' && b.w >= 12 ? 0 : 1) : -1
  if (fm && fc >= 0) fm.quad([P(-b.w / 2, wy, b.dp / 2 + 0.03), P(b.w / 2, wy, b.dp / 2 + 0.03), P(b.w / 2, wy + wallH, b.dp / 2 + 0.03), P(-b.w / 2, wy + wallH, b.dp / 2 + 0.03)], 1, 1, fc, 1.0)   // v47.20 왼쪽 위 꼭짓점: 바뀐 뒤 좌표에 setY 를 해서 높은 땅의 건물은 앞면이 비스듬히 깨졌다
  // v47.17 옆벽도 같은 그림의 왼쪽 한 칸(창·기둥)을 이어 붙인다(문은 앞에만)
  if (fm && fc >= 0) {
    const fr = fc === 0 ? 0.2 : 0.33, seg = b.w * fr, n = Math.max(1, Math.round(b.dp / seg)), sl = b.dp / n, X = b.w / 2 + 0.03
    for (let i = 0; i < n; i++) {
      const z1 = b.dp / 2 - i * sl, z0 = z1 - sl
      fm.quad([P(X, wy, z1), P(X, wy, z0), P(X, wy + wallH, z0), P(X, wy + wallH, z1)], fr, 1, fc, 0.86)
      fm.quad([P(-X, wy, z0), P(-X, wy, z1), P(-X, wy + wallH, z1), P(-X, wy + wallH, z0)], fr, 1, fc, 0.8)
    }
    const nb = Math.max(1, Math.round(b.w / seg)), bl = b.w / nb, Zb = -b.dp / 2 - 0.03
    for (let i = 0; i < nb; i++) {
      const x1 = b.w / 2 - i * bl, x0 = x1 - bl
      fm.quad([P(x1, wy, Zb), P(x0, wy, Zb), P(x0, wy + wallH, Zb), P(x1, wy + wallH, Zb)], fr, 1, fc, 0.72)
    }
  }
  if (dm) details(m, dm, b, P, T, wy, wallH, base, bays, bw, thatch, fc >= 0)
  // 처마 밑 단청 띠
  m.box(T(0, wy + wallH, 0), b.w + 0.2, 0.7, b.dp + 0.2, thatch ? 5 : 3, thatch ? 5 : 6, 0.7)
  const rise = b.kind === 'hall' ? Math.max(2.4, b.h * 0.42) : b.kind === 'house' ? 1.8 : 2.4
  m.roof(T(0, 0, 0), b.w, b.dp, wy + wallH + 0.7, thatch ? rise * 0.8 : rise, b.kind === 'hall' ? 1.9 : 1.3, tint, thatch ? 8 : 0, thatch ? 5 : 6)
}

// v47.5 혜화 님 「건물 디테일을 살리고 진짜 건물같이 · 문이 열려 있어야 들어갈 수 있음을 안다」
//  장식 시트(hanok_det.webp, 4x2 · ChatGPT): 0 열린 문 · 1 현판 · 2 돌계단 · 3 단청 기둥 · 4 청사초롱 · 5 서까래 · 6 불 켜진 창 · 7 석등
//  두 번째 시트(8~15): 8 동굴 입구 · 9 삼층석탑 · 10 오층석탑 · 11 초가 판자문(열림) · 12 붉은 대문(열림) · 13 난간 · 14 장터 판매대 · 15 풍경
const DET = { door: 0, plaque: 1, steps: 2, pillar: 3, lantern: 4, rafter: 5, window: 6, stoneLamp: 7, cave: 8, pagoda3: 9, pagoda5: 10, farmDoor: 11, gateDoors: 12, railing: 13, stall: 14, chime: 15 }
type PF = (x: number, yy: number, z: number) => THREE.Vector3
function details(m: Mesher, dm: Mesher, b: Bld, P: PF, T: (x: number, yy: number, z: number) => THREE.Matrix4, wy: number, wallH: number, base: number, bays: number, bw: number, thatch: boolean, fac = false) {
  const zf = b.dp / 2, temple = !thatch
  const face = (cx: number, y0: number, w: number, h: number, z: number, k: number, shade = 1) =>
    dm.quad([P(cx - w / 2, y0, z), P(cx + w / 2, y0, z), P(cx + w / 2, y0 + h, z), P(cx - w / 2, y0 + h, z)], 1, 1, k, shade)
  // 기둥: 앞면 칸 사이마다(앞으로 살짝 나와 입체감) · 옆면 모서리
  for (let i = 0; i <= bays; i++) {
    if (fac) break   // 앞면 그림에 기둥이 그려져 있다
    const x = -b.w / 2 + i * bw
    if (temple) face(x, wy, 0.42, wallH, zf + 0.12, DET.pillar, 0.98)
    else m.box(T(x, wy, zf + 0.1), 0.3, wallH, 0.3, 5, 5, 1.2, [0.82, 0.7, 0.55])
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (temple) {
    const x = sx * (b.w / 2 + 0.12), z = sz * (b.dp / 2 - 0.2)
    dm.quad([P(x, wy, z - 0.21), P(x, wy, z + 0.21), P(x, wy + wallH, z + 0.21), P(x, wy + wallH, z - 0.21)], 1, 1, DET.pillar, sx > 0 ? 0.86 : 0.8)
  }
  // 앞면 창: 문 아닌 칸마다 불 켜진 창호
  const mid = Math.floor(bays / 2)
  for (let i = 0; i < bays; i++) {
    if (i === mid || fac) continue
    const cx = -b.w / 2 + (i + 0.5) * bw
    face(cx, wy + wallH * 0.32, Math.min(bw * 0.62, 1.8), Math.min(wallH * 0.45, 1.5), zf + 0.06, DET.window)
  }
  // 문: 들어갈 수 있는 건물은 활짝 열린 문(안이 보이게) · 아니면 닫힌 창살문 그대로
  const dw = Math.min(bw * 0.9, 2.6), dh = Math.min(wallH * 0.9, 3.2)
  if (b.kind === 'gatehouse') face(0, wy, Math.min(bw * 0.95, 3.4), Math.min(wallH * 0.95, 3.6), zf + 0.07, DET.gateDoors)
  else if (b.enter) {
    face(0, wy, dw, dh, zf + 0.07, thatch ? DET.farmDoor : DET.door)
    // 돌계단(기단 앞으로 세 단)
    const st = 3, sh = base / st
    for (let k = 0; k < st; k++) m.box(T(0, -0.4 + k * sh, zf + 0.8 + (st - k) * 0.38 - 0.19), dw + 0.6, sh + 0.4 * (k === 0 ? 1 : 0), 0.38, 4, 4, 1.0, [0.95, 0.95, 0.97], k === 0 ? -0.4 : 0)
    // 청사초롱 한 쌍
    if (temple) for (const sx of [-1, 1]) face(sx * (dw / 2 + 0.45), wy + dh - 0.95, 0.42, 0.78, zf + 0.2, DET.lantern)
  }
  // 현판(문 위)
  if (temple && b.kind !== 'house') face(0, wy + wallH - 0.05 - Math.min(0.75, bw * 0.28), Math.min(bw * 0.85, 2.4), Math.min(0.75, bw * 0.28), zf + 0.16, DET.plaque)
  // 서까래(처마 밑 앞·뒤)
  if (temple) for (const sz of [1, -1]) {
    const z = sz * (b.dp / 2 + 0.5), y0 = wy + wallH + 0.45, W = b.w + 1.6
    dm.quad(sz > 0 ? [P(-W / 2, y0, z), P(W / 2, y0, z), P(W / 2, y0 + 0.55, z + sz * 0.5), P(-W / 2, y0 + 0.55, z + sz * 0.5)]
      : [P(W / 2, y0, z), P(-W / 2, y0, z), P(-W / 2, y0 + 0.55, z + sz * 0.5), P(W / 2, y0 + 0.55, z + sz * 0.5)], Math.max(1, Math.round(W / 2.2)), 1, DET.rafter, 0.8)
  }
  // 풍경: 절 건물 처마 네 귀퉁이
  if (temple && b.kind !== 'house') for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (b.w / 2 + 1.0), z = sz * (b.dp / 2 + 1.0), y0 = wy + wallH - 0.35
    dm.quad([P(x - 0.17, y0, z), P(x + 0.17, y0, z), P(x + 0.17, y0 + 0.8, z), P(x - 0.17, y0 + 0.8, z)], 1, 1, DET.chime, 0.95)
    dm.quad([P(x, y0, z - 0.17), P(x, y0, z + 0.17), P(x, y0 + 0.8, z + 0.17), P(x, y0 + 0.8, z - 0.17)], 1, 1, DET.chime, 0.85)
  }
  // 누각 위층 난간
  if (b.kind === 'tower') { const W = b.w / 2 + 0.3; dm.quad([P(-W, wy - 0.05, zf + 0.4), P(W, wy - 0.05, zf + 0.4), P(W, wy + 0.7, zf + 0.4), P(-W, wy + 0.7, zf + 0.4)], Math.max(1, Math.round(b.w / 2.2)), 1, DET.railing, 1) }
  // 큰 법당·절 앞 석등 한 쌍(십자로 세워 옆에서도 보이게)
  if (b.enter && b.kind === 'hall') for (const sx of [-1, 1]) {
    const x = sx * (b.w / 2 - 0.4), z = zf + 3.2
    face(x, -0.1, 0.9, 1.7, z, DET.stoneLamp)
    dm.quad([P(x, -0.1, z - 0.45), P(x, -0.1, z + 0.45), P(x, 1.6, z + 0.45), P(x, 1.6, z - 0.45)], 1, 1, DET.stoneLamp, 0.85)
  }
}

/** 모든 건물을 한 덩어리로 */
export function buildHanok(blds: Bld[], kit: THREE.Texture, groundAt: (X: number, Z: number) => number, det?: THREE.Texture, fac?: THREE.Texture) {
  const m = new Mesher(), dm = det ? new Mesher(4) : undefined, fm = fac ? new Mesher(4, 1) : undefined
  for (const b of blds) {
    // 건물 네 귀퉁이 중 가장 낮은 땅에 맞춘다(기단이 땅에 묻히게)
    let y = Infinity
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot), lx = sx * b.w / 2, lz = sz * b.dp / 2
      y = Math.min(y, groundAt(b.X + lx * c - lz * s, b.Z + lx * s + lz * c))
    }
    build(m, b, y, undefined, dm, fm)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2))
  g.setAttribute('cell', new THREE.Float32BufferAttribute(m.cell, 4))
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3))
  g.setIndex(m.idx)
  g.computeBoundingSphere()
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]), fog: true, side: THREE.DoubleSide })
  mat.uniforms.map.value = kit
  const mesh = new THREE.Mesh(g, mat)
  mesh.renderOrder = 3
  if (dm && det && dm.idx.length) { const d = meshOf(dm, det); d.renderOrder = 3; mesh.add(d) }
  if (fm && fac && fm.idx.length) { const f = meshOf(fm, fac); f.renderOrder = 3; mesh.add(f) }
  return mesh
}

/** v41 돌문 같은 작은 덩어리: Mesher 로 짠 것을 같은 재질로 */
export function meshOf(m: Mesher, kit: THREE.Texture) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2))
  g.setAttribute('cell', new THREE.Float32BufferAttribute(m.cell, 4))
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3))
  g.setIndex(m.idx); g.computeBoundingSphere()
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]), fog: true, side: THREE.DoubleSide })
  mat.uniforms.map.value = kit
  return new THREE.Mesh(g, mat)
}
