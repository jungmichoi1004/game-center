// v41 큰 건물 안: 문 앞에서 걸어 들어가면 그 건물의 방(땅 아래 따로 지은 방)으로 옮겨 간다.
// 벽·마루·천장은 한옥 재질 시트(hanok_kit), 불단·벽화·책장·병풍·찻상은 실내 시트(hanok_inner, ChatGPT) 로 붙인다.
// 실내 시트 칸: 0 불단 · 1 벽화 · 2 경전 책장 · 3 연등 단청 천장 · 4 나무 마루 · 5 꽃살문(햇빛) · 6 병풍 · 7 찻상 선반
import * as THREE from 'three'
import type { Bld } from './land'
import { Mesher, VS, FS } from './hanok'

export const ROOM_DY = -400   // 방은 땅 아래 깊이 짓는다(밖이 보이지 않게)
export interface Room { b: Bld; y: number; W: number; D: number; H: number; obj: THREE.Group }

function mesh(m: Mesher, tex: THREE.Texture) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2))
  g.setAttribute('cell', new THREE.Float32BufferAttribute(m.cell, 4))
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3))
  g.setIndex(m.idx); g.computeBoundingSphere()
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { map: { value: tex } }, fog: false, side: THREE.DoubleSide })
  return new THREE.Mesh(g, mat)
}

/** 건물 b 의 방을 짓는다. 방 가운데 바닥이 (b.X, y, b.Z), 문은 앞쪽(+z) */
export function buildRoom(b: Bld, y: number, kit: THREE.Texture, inner: THREE.Texture): Room {
  const W = b.w - 0.6, D = b.dp - 0.6, H = Math.min(6.5, Math.max(3.6, b.h * 0.62))
  const o = new THREE.Matrix4().makeRotationY(-b.rot).premultiply(new THREE.Matrix4().makeTranslation(b.X, y, b.Z))
  const P = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z).applyMatrix4(o)
  const k = new Mesher(4), n = new Mesher(2)
  const x = W / 2, z = D / 2
  if (b.kind === 'cave') {
    // 동굴 안: 보랏빛 바위벽(12), 바닥 돌(13), 이끼 바위(15) 종유석·돌기둥, 입구 쪽은 밝은 빛
    const rk: [number, number, number] = [0.95, 0.9, 1.05]
    k.quad([P(-x, 0, z), P(x, 0, z), P(x, 0, -z), P(-x, 0, -z)], W / 2.2, D / 2.2, 13, 0.5)
    k.quad([P(-x, H, -z), P(x, H, -z), P(x, H, z), P(-x, H, z)], W / 3, D / 3, 12, 0.38, rk)
    k.quad([P(x, 0, -z), P(-x, 0, -z), P(-x, H, -z), P(x, H, -z)], W / 3, H / 3, 12, 0.56, rk)
    k.quad([P(-x, 0, -z), P(-x, 0, z), P(-x, H, z), P(-x, H, -z)], D / 3, H / 3, 12, 0.5, rk)
    k.quad([P(x, 0, z), P(x, 0, -z), P(x, H, -z), P(x, H, z)], D / 3, H / 3, 12, 0.52, rk)
    k.quad([P(-x, 0, z), P(-1.6, 0, z), P(-1.6, H, z), P(-x, H, z)], (x - 1.6) / 3, H / 3, 12, 0.52, rk)
    k.quad([P(1.6, 0, z), P(x, 0, z), P(x, H, z), P(1.6, H, z)], (x - 1.6) / 3, H / 3, 12, 0.52, rk)
    k.quad([P(-1.6, 2.6, z), P(1.6, 2.6, z), P(1.6, H, z), P(-1.6, H, z)], 1, 0.5, 12, 0.52, rk)
    k.quad([P(-1.6, 0, z), P(1.6, 0, z), P(1.6, 2.6, z), P(-1.6, 2.6, z)], 1, 1, 7, 2.3, [1.0, 0.97, 0.85])   // 굴 밖 햇빛
    // 돌기둥·종유석
    const R = (i: number) => Math.abs(Math.sin(i * 12.9898 + b.X * 0.1) * 43758.5453) % 1
    for (let i = 0; i < 7; i++) {
      const px = (R(i) - 0.5) * (W - 2.5), pz = (R(i + 9) - 0.5) * (D - 3) - 0.6, hh = 0.6 + R(i + 3) * 1.6
      if (Math.abs(px) < 1.2 && pz > 0) continue
      const m = new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(px, 0, pz))
      k.box(m, 0.5 + R(i + 5) * 0.6, hh, 0.5 + R(i + 7) * 0.6, 15, 15, 1.2, [0.85, 0.85, 0.95])
      const m2 = new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(-px * 0.7, H - 0.9 - R(i + 2) * 0.8, pz * 0.6))
      k.box(m2, 0.35, 0.9 + R(i + 2) * 0.8, 0.35, 12, 12, 1.0, [0.9, 0.8, 1.1])
    }
    // 수행자가 앉던 돌 자리와 등잔(단청 띠 3)
    const sm = new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(0, 0, -z + 1.2))
    k.box(sm, 1.6, 0.35, 1.2, 13, 13, 1.0, [0.9, 0.9, 0.9])
    const g = new THREE.Group(); g.add(mesh(k, kit))
    return { b, y, W, D, H, obj: g }
  }
  const sacred = b.kind === 'hall' || b.kind === 'tower'
  // 마루·천장
  n.quad([P(-x, 0, z), P(x, 0, z), P(x, 0, -z), P(-x, 0, -z)], W / 2.4, D / 2.4, 4, 1.0)
  ;(sacred ? n : k).quad([P(-x, H, -z), P(x, H, -z), P(x, H, z), P(-x, H, z)], W / 3, D / 3, sacred ? 3 : 6, 0.95)
  // 벽(회벽·기둥) — 뒤·왼쪽·오른쪽
  k.quad([P(x, 0, -z), P(-x, 0, -z), P(-x, H, -z), P(x, H, -z)], W / 2.6, H / 2.6, 1, 0.9)
  k.quad([P(-x, 0, -z), P(-x, 0, z), P(-x, H, z), P(-x, H, -z)], D / 2.6, H / 2.6, 1, 0.82)
  k.quad([P(x, 0, z), P(x, 0, -z), P(x, H, -z), P(x, H, z)], D / 2.6, H / 2.6, 1, 0.86)
  // 앞벽: 햇빛 드는 꽃살문이 죽 이어진다(칸이 1:2 세로)
  const dh = H * 0.82, nd = Math.max(2, Math.round(W / (dh / 2))), dw = W / nd
  for (let i = 0; i < nd; i++) { const a = -x + i * dw; n.quad([P(a, 0, z), P(a + dw, 0, z), P(a + dw, dh, z), P(a, dh, z)], 1, 1, 5, 1.05) }
  k.quad([P(-x, dh, z), P(x, dh, z), P(x, H, z), P(-x, H, z)], W / 2.6, (H - dh) / 2.6, 3, 0.9)
  // 벽에 붙이는 판(살짝 앞으로 띄움). 실내 시트 칸은 가로:세로 = 1:2
  const panel = (cx: number, cz: number, ang: number, h: number, y0: number, cell: number, shade = 1) => {
    const c = Math.cos(ang), s = Math.sin(ang), hw = h / 4
    const A = (u: number, v: number) => P(cx + c * u, y0 + v, cz + s * u)
    n.quad([A(-hw, 0), A(hw, 0), A(hw, h), A(-hw, h)], 1, 1, cell, shade)
  }
  const e = 0.04
  // 벽 하나에 판을 줄지어(가운데 정렬, 간격 gap)
  const row = (wall: 'back' | 'left' | 'right', len: number, h: number, y0: number, cells: number[], gap = 0.5) => {
    const pw = h / 2, cnt = Math.max(1, Math.min(cells.length * 3, Math.floor((len + gap) / (pw + gap))))
    const tot = cnt * pw + (cnt - 1) * gap
    for (let i = 0; i < cnt; i++) {
      const u = -tot / 2 + pw / 2 + i * (pw + gap), cell = cells[i % cells.length]
      if (wall === 'back') panel(u, -z + e, 0, h, y0, cell)
      else if (wall === 'left') panel(-(x - e), -u, -Math.PI / 2, h, y0, cell, 0.95)
      else panel(x - e, u, Math.PI / 2, h, y0, cell, 0.95)
    }
  }
  if (sacred) {
    const ah = H - 0.25
    panel(0, -z + e, 0, ah, 0.05, 0)                                  // 가운데 불단
    if (W > ah * 1.6) for (const sd of [-1, 1]) panel(sd * (ah / 4 + ah * 0.22 + 0.4), -z + e, 0, ah * 0.85, 0.1, 1)   // 양옆 벽화
    row('left', D - 1.2, Math.min(H * 0.8, 3.6), 0.4, [1, 2])          // 벽화·경전
    row('right', D - 1.2, Math.min(H * 0.8, 3.6), 0.4, [1, 6])
    // 방석 줄
    for (let r = 0; r < 2; r++) for (let c = -2; c <= 2; c++) {
      const m = new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(c * 1.3, 0, -z * 0.15 + r * 1.5))
      k.box(m, 0.8, 0.14, 0.8, 3, 3, 0.8, [1.1, 0.55, 0.45])
    }
  } else {
    row('back', W - 1, Math.min(H * 0.8, 3.0), 0.05, [6, 7, 2])         // 병풍·찻상·책장
    row('left', D - 1.2, Math.min(H * 0.75, 2.8), 0.0, [2])
    row('right', D - 1.2, Math.min(H * 0.6, 2.4), 0.0, [7])
    const m = new THREE.Matrix4().multiplyMatrices(o, new THREE.Matrix4().makeTranslation(0, 0, z * 0.15))
    k.box(m, 1.6, 0.35, 1.0, 5, 5, 0.8)   // 가운데 낮은 상
  }
  const g = new THREE.Group()
  g.add(mesh(k, kit), mesh(n, inner))
  return { b, y, W, D, H, obj: g }
}

/** 방 안 좌표(lx, lz) ↔ 실제(X, Z) */
export function toLocal(b: Bld, X: number, Z: number) {
  const dx = X - b.X, dz = Z - b.Z, c = Math.cos(-b.rot), s = Math.sin(-b.rot)
  return { lx: dx * c - dz * s, lz: dx * s + dz * c }
}
export function toWorldXZ(b: Bld, lx: number, lz: number) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot)
  return { X: b.X + lx * c - lz * s, Z: b.Z + lx * s + lz * c }
}
