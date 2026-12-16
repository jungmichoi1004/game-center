// v16 다람쥐: 길가에 앉아 도토리를 들고 있다가, 가까이 오면 숲 쪽으로 쪼르르 달아난다.
// 그림 1장(squirrel.webp: 왼쪽 앉음 · 오른쪽 달림) · 4마리 = draw call 4개(작고 가까울 때만 보임)
import * as THREE from 'three'
import { toWorld, groundAt } from './track'
import atlas from './atlas.json'

const SPOTS: { d: number; x: number }[] = [{ d: 22, x: 3.3 }, { d: 59, x: -3.4 }, { d: 99, x: 3.1 }, { d: 151, x: -3.2 }]
const H = 0.5                       // 앉은 키(m) — 아이 키 1.32m
const NEAR = 7.5                    // 이만큼 다가오면 달아남
const RUN_T = 1.5, RUN_V = 3.4

interface Sq { d: number; x: number; mesh: THREE.Mesh; tex: THREE.Texture; state: 0 | 1 | 2; t: number; dir: number }

export class Squirrels {
  private list: Sq[] = []
  private camR = new THREE.Vector3()
  onRun: (() => void) | null = null

  constructor(scene: THREE.Scene, img: HTMLImageElement) {
    const aspect = (atlas.single as Record<string, number>).squirrel ?? 1.7
    for (const s of SPOTS) {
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
    for (const s of this.list) {
      s.state = 0; s.t = 0; s.mesh.visible = true; s.tex.offset.x = 0
      const p = toWorld(s.d, s.x); s.mesh.position.set(p.X, groundAt(p.X, p.Z), p.Z)
    }
  }

  /** pd: 아이가 걸어온 거리 */
  update(dt: number, pd: number, cam: THREE.Camera) {
    this.camR.set(1, 0, 0).applyQuaternion(cam.quaternion)
    for (const s of this.list) {
      if (s.state === 2) continue
      const ahead = s.d - pd
      s.mesh.visible = ahead > -6 && ahead < 26
      if (!s.mesh.visible) continue
      if (s.state === 0 && ahead < NEAR) { s.state = 1; s.t = 0; s.tex.offset.x = 0.5; this.onRun?.() }
      if (s.state === 1) {
        s.t += dt
        s.x += s.dir * RUN_V * dt
        const p = toWorld(s.d, s.x), hop = Math.abs(Math.sin(s.t * 16)) * 0.08
        s.mesh.position.set(p.X, groundAt(p.X, p.Z) + hop, p.Z)
        if (s.t > RUN_T) { s.state = 2; s.mesh.visible = false; continue }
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
