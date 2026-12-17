// v16 다람쥐: 길가에 앉아 도토리를 들고 있다가, 가까이 오면 숲 쪽으로 쪼르르 달아난다.
// 그림 1장(squirrel.webp: 왼쪽 앉음 · 오른쪽 달림) · 4마리 = draw call 4개(작고 가까울 때만 보임)
import * as THREE from 'three'
import { toWorld, groundAt } from './track'
import atlas from './atlas.json'

/** v17: 같은 방식으로 산토끼도 쓴다(그림 왼쪽 앉음 · 오른쪽 뜀) */
export interface Critter { key: string; spots: { d: number; x: number }[]; h: number; near: number; runT: number; runV: number; hopH: number; hopF: number; far: number; lift?: number }
export const SQUIRREL: Critter = {
  key: 'squirrel', spots: [{ d: 22, x: 3.3 }, { d: 59, x: -3.4 }, { d: 99, x: 3.1 }, { d: 151, x: -3.2 }],
  h: 0.5, near: 7.5, runT: 1.5, runV: 3.4, hopH: 0.08, hopF: 16, far: 26,       // 앉은 키 0.5m — 아이 키 1.32m
}
/** v19 꿩: 길가에 서 있다가 가까이 가면 푸드득 뛰어오르며 날아간다 */
export const PHEASANT: Critter = {
  key: 'pheasant', spots: [{ d: 25, x: 2.0 }, { d: 112, x: 2.0 }, { d: 137, x: 1.9 }],
  h: 0.72, near: 9, runT: 1.9, runV: 4.6, hopH: 0.05, hopF: 12, far: 18, lift: 1.5,
}
/** v19 너구리: 대숲·쉼터·전나무 숲 길가에 앉아 있다가 종종걸음으로 숲에 숨는다 */
export const RACCOON: Critter = {
  key: 'raccoon', spots: [{ d: 74, x: 2.0 }, { d: 96, x: -2.0 }, { d: 126, x: -1.9 }],
  h: 0.66, near: 7.5, runT: 1.6, runV: 3.6, hopH: 0.05, hopF: 13, far: 22,
}
export const HARE: Critter = {
  key: 'hare', spots: [{ d: 41, x: -3.8 }, { d: 104, x: 3.9 }, { d: 141, x: -3.6 }],
  h: 0.55, near: 9, runT: 1.7, runV: 5.2, hopH: 0.2, hopF: 9, far: 22,
}

interface Sq { d: number; x: number; mesh: THREE.Mesh; tex: THREE.Texture; state: 0 | 1 | 2; t: number; dir: number }

export class Squirrels {
  private list: Sq[] = []
  private camR = new THREE.Vector3()
  onRun: (() => void) | null = null

  constructor(scene: THREE.Scene, img: HTMLImageElement, private k: Critter = SQUIRREL) {
    const aspect = (atlas.single as Record<string, number>)[k.key] ?? 1.7, H = k.h
    for (const s of k.spots) {
      const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(0.5, 1); tex.needsUpdate = true
      const geo = new THREE.PlaneGeometry(H * aspect, H); geo.translate(0, H / 2, 0)
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: false }))
      mesh.renderOrder = 8
      scene.add(mesh)
      this.list.push({ ...s, mesh, tex, state: 0, t: 0, dir: Math.sign(s.x) || 1 })
    }
    this.reset()
  }

  reset() {
    for (const [i, s] of this.list.entries()) {
      s.state = 0; s.t = 0; s.mesh.visible = true; s.tex.offset.x = 0; s.x = this.k.spots[i].x
      const p = toWorld(s.d, s.x); s.mesh.position.set(p.X, groundAt(p.X, p.Z), p.Z)
    }
  }

  /** pd: 아이가 걸어온 거리 */
  update(dt: number, pd: number, cam: THREE.Camera) {
    this.camR.set(1, 0, 0).applyQuaternion(cam.quaternion)
    for (const s of this.list) {
      if (s.state === 2) continue
      const ahead = s.d - pd
      s.mesh.visible = ahead > -6 && ahead < this.k.far
      if (!s.mesh.visible) continue
      if (s.state === 0 && ahead < this.k.near) { s.state = 1; s.t = 0; s.tex.offset.x = 0.5; this.onRun?.() }
      if (s.state === 1) {
        s.t += dt
        s.x += s.dir * this.k.runV * dt
        const p = toWorld(s.d, s.x), hop = Math.abs(Math.sin(s.t * this.k.hopF)) * this.k.hopH
        s.mesh.position.set(p.X, groundAt(p.X, p.Z) + hop + (this.k.lift ?? 0) * s.t * s.t, p.Z)
        if (s.t > this.k.runT) { s.state = 2; s.mesh.visible = false; continue }
      }
      // 카메라를 바라보는 판(세로축만 돌림). 달릴 때는 화면에서 가는 쪽으로 얼굴을 돌린다(그림은 오른쪽을 봄)
      s.mesh.rotation.set(0, Math.atan2(cam.position.x - s.mesh.position.x, cam.position.z - s.mesh.position.z), 0)
      if (s.state === 1) {
        const p0 = toWorld(s.d, s.x), p1 = toWorld(s.d, s.x + s.dir)
        const vx = p1.X - p0.X, vz = p1.Z - p0.Z
        s.mesh.scale.x = vx * this.camR.x + vz * this.camR.z >= 0 ? 1 : -1
      } else s.mesh.scale.x = s.x > 0 ? -1 : 1     // 앉아 있을 땐 길 쪽을 본다
    }
  }
}
