// v10 장애물: 길 위의 작은 일들(원본 지시서 §5 제1세계 — 돌·쓰러진 나무·웅덩이, §56 「명상형 장애물」).
// · 바윗돌·쓰러진 나무: 톡 쳐서 뛰어넘거나(낮은 것) 옆으로 돌아간다. 부딪히면 그 자리에 멈출 뿐, 벌은 없다.
// · 물웅덩이: 그냥 지나가면 걸음이 느려지고 물소리, 뛰어넘으면 젖지 않는다.
// · 큰 쓰러진 나무: 너무 높아 넘을 수 없다 → 앞에서 합장하면 나무가 옆으로 비켜나 길이 열린다.
// 좌표는 길 좌표(d = 걸어온 거리, x = 옆 거리). 판정은 world.ts 가 매 프레임 부른다.
import * as THREE from 'three'
import { toWorld, groundAt, walkY, BRIDGE, inClimb } from './track'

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
  { kind: 'log', d: 139.5, x0: -2.4, x1: 2.4, depth: 0.5, h: 0.42, stage: 2 },     // 경내 전나무 숲길(v36: 144 → 139.5 · 단호스님 인사 자리 바로 앞이라 인사 뒤 길이 막힌 듯 보였음)
]

const r = (s: number) => { let x = s; return () => ((x = (x * 16807) % 2147483647) / 2147483647) }
function puddleMask() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128)
  const gr = g.createRadialGradient(64, 64, 20, 64, 64, 62)
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, '#ddd'); gr.addColorStop(1, '#000')
  g.fillStyle = gr; g.beginPath(); g.ellipse(64, 64, 62, 58, 0, 0, Math.PI * 2); g.fill()
  return new THREE.CanvasTexture(cv)
}

function tex(src: HTMLImageElement | HTMLCanvasElement) {
  const t = new THREE.Texture(src as HTMLImageElement); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t
}

/** 장애물 그림을 만들어 장면에 올린다
 *  v19: 통나무·바위·큰 쓰러진 나무는 ChatGPT 그림(ob_*.webp). 길을 가로지르는 세운 판으로 놓는다 */
export function buildObstacles(scene: THREE.Scene, img: { ob_log: HTMLImageElement; ob_rock: HTMLImageElement; ob_tree: HTMLImageElement; water: HTMLImageElement },
  aspect: { ob_log: number; ob_rock: number; ob_tree: number }) {
  const logT = tex(img.ob_log), rockT = tex(img.ob_rock), treeT = tex(img.ob_tree)
  const waterT = tex(img.water); waterT.wrapS = waterT.wrapT = THREE.RepeatWrapping
  const mask = puddleMask()
  // v27 다리·징검돌·언 강 위(세계마다 자리가 다름)에는 두지 않는다
  const list = OBSTACLES.filter(o => (o.d < BRIDGE.d0 - 1.5 || o.d > BRIDGE.d1 + 1.5) && !inClimb(o.d, 2)).map(o => ({ ...o }))
  for (const o of list) {
    const mid = (o.x0 + o.x1) / 2, span = o.x1 - o.x0
    const p = toWorld(o.d, mid), th = p.f.th
    if (o.kind !== 'puddle') {
      // 판 크기: 바위는 막는 폭보다 조금 넓게, 통나무는 길 양쪽 풀숲까지, 큰 나무는 더 넓게
      const kind = o.kind === 'rock' ? 'ob_rock' : o.kind === 'log' ? 'ob_log' : 'ob_tree'
      const w = o.kind === 'rock' ? span * 1.3 : span + (o.kind === 'log' ? 1.4 : 2.6)
      const h = w / aspect[kind]
      const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2 - h * 0.04, 0)   // 아래 가장자리가 땅에 살짝 묻히게
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: kind === 'ob_rock' ? rockT : kind === 'ob_log' ? logT : treeT, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }))
      m.renderOrder = 7
      m.position.set(p.X, o.kind === 'rock' ? groundAt(p.X, p.Z) : walkY(o.d), p.Z); m.rotation.y = -th
      o.obj = m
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

/** v47.5 세계마다 다른 길막이 그림(obN.webp · obart.json: log·rock·bigtree 칸마다 [u0,v0,u1,v1,가로세로비]).
 *  혜화 님 「같은 방식의 길을 막는 통나무 등 중복된 표현을 하지 말고」 — 2세계부터는 그 세계에 맞는 것(물가 고목·뒤집힌 배·모래 묻힌 들보·종유석…) */
export function restyleObstacles(list: Obstacle[], map: THREE.Texture, uv: Record<string, number[]>) {
  for (const o of list) {
    if (o.kind === 'puddle' || !o.obj) continue
    const u = uv[o.kind]; if (!u) continue
    const span = o.x1 - o.x0
    const w = o.kind === 'rock' ? span * 1.3 : span + (o.kind === 'log' ? 1.4 : 2.6)
    let h = w / u[4]
    if (o.kind === 'log') h = Math.min(h, 1.6); if (o.kind === 'rock') h = Math.min(h, 1.9); if (o.kind === 'bigtree') h = Math.max(h, 2.8)
    const ww = h * u[4]
    const g = new THREE.PlaneGeometry(ww, h); g.translate(0, h / 2 - h * 0.04, 0)
    const a = g.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) a.setXY(i, u[0] + a.getX(i) * (u[2] - u[0]), u[1] + a.getY(i) * (u[3] - u[1]))
    const m = o.obj as THREE.Mesh
    m.geometry.dispose(); m.geometry = g
    const mat = m.material as THREE.MeshBasicMaterial; mat.map = map; mat.needsUpdate = true
  }
}
