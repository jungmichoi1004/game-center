// v10 장애물: 길 위의 작은 일들(원본 지시서 §5 제1세계 — 돌·쓰러진 나무·웅덩이, §56 「명상형 장애물」).
// · 바윗돌·쓰러진 나무: 톡 쳐서 뛰어넘거나(낮은 것) 옆으로 돌아간다. 부딪히면 그 자리에 멈출 뿐, 벌은 없다.
// · 물웅덩이: 그냥 지나가면 걸음이 느려지고 물소리, 뛰어넘으면 젖지 않는다.
// · 큰 쓰러진 나무: 너무 높아 넘을 수 없다 → 앞에서 합장하면 나무가 옆으로 비켜나 길이 열린다.
// 좌표는 길 좌표(d = 걸어온 거리, x = 옆 거리). 판정은 world.ts 가 매 프레임 부른다.
import * as THREE from 'three'
import { toWorld, groundAt, walkY } from './track'

export type ObKind = 'rock' | 'log' | 'puddle' | 'bigtree'
export interface Obstacle {
  kind: ObKind
  d: number                // 가운데 위치
  x0: number; x1: number   // 옆으로 막는 범위
  depth: number            // 길 방향 두께
  h: number                // 이 높이보다 높이 뛰면 넘어감(웅덩이 = 0)
  stage: 1 | 2
  open?: boolean           // 큰 나무: 합장으로 길이 열림
  obj?: THREE.Object3D
  openT?: number
}

/** 배치(연꽃 11·27·52·77·98·111·141·156·177·189 와 겹치지 않게) */
export const OBSTACLES: Obstacle[] = [
  { kind: 'rock', d: 21, x0: -0.2, x1: 1.25, depth: 0.7, h: 0.55, stage: 1 },     // 벚꽃길: 오른쪽 절반을 막는 바윗돌(돌아가도 됨)
  { kind: 'puddle', d: 35, x0: -1.6, x1: 1.6, depth: 1.6, h: 0, stage: 1 },        // 벚꽃길 끝: 길 가득한 물웅덩이
  { kind: 'log', d: 65, x0: -2.4, x1: 2.4, depth: 0.5, h: 0.42, stage: 1 },        // 다리 건너 대숲 앞: 길을 가로지른 나무(뛰어넘기)
  { kind: 'bigtree', d: 82, x0: -2.6, x1: 2.6, depth: 1.2, h: 9, stage: 1 },       // 대나무 숲 안: 큰 쓰러진 나무(합장하면 열림)
  { kind: 'rock', d: 101.5, x0: -1.3, x1: 0.15, depth: 0.7, h: 0.55, stage: 1 },  // 쉼터 지나 왼쪽 바윗돌
  { kind: 'log', d: 144, x0: -2.4, x1: 2.4, depth: 0.5, h: 0.42, stage: 2 },       // 경내 전나무 숲길
]

const r = (s: number) => { let x = s; return () => ((x = (x * 16807) % 2147483647) / 2147483647) }
/** 나무 껍질(길이 방향 결) */
function barkCanvas(dark = 1) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128
  const g = cv.getContext('2d')!, R = r(5)
  const gr = g.createLinearGradient(0, 0, 0, 128)   // 위가 밝고 아래가 어두운 둥근 느낌
  gr.addColorStop(0, `rgb(${150 * dark | 0},${118 * dark | 0},${82 * dark | 0})`); gr.addColorStop(0.45, `rgb(${112 * dark | 0},${84 * dark | 0},${56 * dark | 0})`)
  gr.addColorStop(1, `rgb(${52 * dark | 0},${38 * dark | 0},${26 * dark | 0})`)
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128)
  for (let i = 0; i < 140; i++) {
    const y = R() * 128, x = R() * 256, l = 20 + R() * 70
    g.strokeStyle = `rgba(${30 + R() * 30 | 0},${22 + R() * 20 | 0},${14},${0.25 + R() * 0.35})`; g.lineWidth = 1 + R() * 2.5
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l * 0.3, y + R() * 6 - 3, x + l * 0.7, y + R() * 6 - 3, x + l, y + R() * 4 - 2); g.stroke()
  }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${90 + R() * 40 | 0},${120 + R() * 40 | 0},${60},${0.25 + R() * 0.25})`; g.beginPath(); g.ellipse(R() * 256, R() * 50, 6 + R() * 14, 3 + R() * 5, 0, 0, Math.PI * 2); g.fill() }  // 이끼
  return cv
}
/** 잘린 면(나이테) */
function ringsCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d')!
  g.fillStyle = '#5a4128'; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#d8b884'; g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.fill()
  for (let k = 52; k > 4; k -= 5) { g.strokeStyle = `rgba(140,98,56,${0.35 + (k % 10) / 30})`; g.lineWidth = 1.5; g.beginPath(); g.arc(64 + Math.sin(k) * 1.5, 64, k, 0, Math.PI * 2); g.stroke() }
  return cv
}
function puddleMask() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128)
  const gr = g.createRadialGradient(64, 64, 20, 64, 64, 62)
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, '#ddd'); gr.addColorStop(1, '#000')
  g.fillStyle = gr; g.beginPath(); g.ellipse(64, 64, 62, 58, 0, 0, Math.PI * 2); g.fill()
  return new THREE.CanvasTexture(cv)
}

/** 조명 계산 없이 둥글게 보이도록: 위를 향한 면은 밝게, 아래·옆은 어둡게 꼭짓점 색을 굽는다 */
function shade(g: THREE.BufferGeometry) {
  const n = g.getAttribute('normal'), c = new Float32Array(n.count * 3)
  for (let i = 0; i < n.count; i++) { const v = 0.42 + 0.58 * Math.max(0, n.getY(i)) + 0.12 * Math.max(0, n.getZ(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = Math.min(1.1, v) }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
}

function tex(src: HTMLImageElement | HTMLCanvasElement) {
  const t = new THREE.Texture(src as HTMLImageElement); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t
}

/** 장애물 그림을 만들어 장면에 올린다 */
export function buildObstacles(scene: THREE.Scene, img: { stream_rocks: HTMLImageElement; water: HTMLImageElement }, rocksAspect: number) {
  const barkT = tex(barkCanvas()); barkT.wrapS = THREE.RepeatWrapping
  const barkBig = tex(barkCanvas(0.92)); barkBig.wrapS = THREE.RepeatWrapping; barkBig.repeat.set(2, 1)
  const rings = tex(ringsCanvas())
  const rockT = tex(img.stream_rocks)
  const waterT = tex(img.water); waterT.wrapS = waterT.wrapT = THREE.RepeatWrapping
  const mask = puddleMask()
  const list = OBSTACLES.map(o => ({ ...o }))
  for (const o of list) {
    const mid = (o.x0 + o.x1) / 2, span = o.x1 - o.x0
    const p = toWorld(o.d, mid), th = p.f.th
    if (o.kind === 'rock') {
      const h = 0.62, w = h * rocksAspect
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: rockT, transparent: true, alphaTest: 0.35 }))
      s.center.set(0.5, 0.06); s.scale.set(Math.max(w, span * 1.15), h, 1)
      s.position.set(p.X, groundAt(p.X, p.Z), p.Z); s.renderOrder = 7
      o.obj = s
    } else if (o.kind === 'log' || o.kind === 'bigtree') {
      const big = o.kind === 'bigtree', rad = big ? 0.62 : 0.22, len = span + (big ? 2.4 : 1.2)
      const g = new THREE.CylinderGeometry(rad, rad * 0.92, len, 18, 1)
      g.rotateZ(Math.PI / 2)                       // 옆으로 눕힘(길을 가로지름)
      shade(g)
      const side = new THREE.MeshBasicMaterial({ map: big ? barkBig : barkT, vertexColors: true })
      const cap = new THREE.MeshBasicMaterial({ map: rings })
      const m = new THREE.Mesh(g, [side, cap, cap])
      const grp = new THREE.Group(); grp.add(m)
      m.position.y = rad * 0.9
      if (big) {   // 큰 나무: 부러진 가지 두어 개
        for (const [ox, ang, l] of [[-0.8, 0.7, 1.6], [1.1, -0.5, 1.3]] as const) {
          const bg = new THREE.CylinderGeometry(0.06, 0.1, l, 6); shade(bg)
          const b = new THREE.Mesh(bg, side)
          b.position.set(ox, rad * 1.6, 0); b.rotation.z = ang; grp.add(b)
        }
      }
      grp.position.set(p.X, walkY(o.d), p.Z); grp.rotation.y = -th
      o.obj = grp
    } else {
      const g = new THREE.PlaneGeometry(span + 0.4, o.depth + 0.6); g.rotateX(-Math.PI / 2)
      const t = waterT.clone(); t.needsUpdate = true; t.repeat.set(1.2, 0.8)
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, color: '#b9cfc8', transparent: true, opacity: 0.92, alphaMap: mask, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }))
      m.position.set(p.X, walkY(o.d) + 0.03, p.Z); m.rotation.y = -th; m.renderOrder = 2
      o.obj = m
    }
    scene.add(o.obj)
  }
  return list
}
