// v11 3D 모델 시험: 숲길 입구~벚꽃길(0~40m)의 그림판(빌보드) 나무·풀·꽃을 진짜 3D 모델로 바꾼다.
// · 모델: Kenney Nature Kit (CC0, https://kenney.nl/assets/nature-kit) → assets-src/build_models.py 가 nature3d.bin 으로 구움
// · 빛: 하늘빛+땅빛(반구광) + 저녁 해(방향광). 360° 어느 쪽에서 봐도 입체로 보인다
// · 같은 모델은 한 번에 그린다(InstancedMesh). 바람에 나무 끝이 살짝 흔들림
// · 시험 결과 그림판보다 어색해 기본은 끔. 주소에 ?m3d=1 을 붙이면 켜짐
import * as THREE from 'three'
import type { BB } from './billboard'
import atlas from './atlas.json'
import { locate } from './track'

export const M3D_END = 40   // 이 거리(m)까지 3D 로 바꾼다(시험 구간)
export const m3dOn = () => /[?&]m3d=1/.test(location.search)   // 시험: 기본은 끔, ?m3d=1 로 켬

type Key = 'pine1' | 'pine2' | 'cherry1' | 'cherry2' | 'zelk' | 'bush' | 'grass' | 'azalea' | 'wflower' | 'violet' | 'rock1' | 'rock2'
interface Head { off: number; v: number; i: number; h: number; r: number }

function parse(buf: ArrayBuffer): Record<Key, THREE.BufferGeometry> {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<Key, Head>
  const base = 4 + n, out = {} as Record<Key, THREE.BufferGeometry>
  const lin = (c: number) => Math.pow(c / 255, 2.2)   // 꼭짓점 색은 sRGB → 선형으로
  for (const k of Object.keys(head) as Key[]) {
    const h = head[k]; let o = base + h.off
    const pos = new Float32Array(buf.slice(o, o + h.v * 12)); o += h.v * 12
    const nrm = new Float32Array(buf.slice(o, o + h.v * 12)); o += h.v * 12
    const c8 = new Uint8Array(buf, o, h.v * 4); o += h.v * 4
    const idx = new Uint16Array(buf.slice(o, o + h.i * 2))
    const col = new Float32Array(h.v * 3)
    for (let v = 0; v < h.v; v++) for (let c = 0; c < 3; c++) col[v * 3 + c] = lin(c8[v * 4 + c])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1))
    g.userData.h = h.h
    out[k] = g
  }
  return out
}

const same = (uv: number[], u: number[]) => Math.abs(uv[0] - u[0]) < 1e-4 && Math.abs(uv[1] - u[1]) < 1e-4
function treeKey(b: BB, i: number): Key | null {
  const t = atlas.trees as Record<string, number[]>
  if (same(b.uv, t.tree_pine)) return i % 2 ? 'pine2' : 'pine1'
  if (same(b.uv, t.tree_cherry)) return i % 2 ? 'cherry2' : 'cherry1'
  if (same(b.uv, t.tree_zelkova)) return 'zelk'
  return null
}
const SMALL: Record<string, Key> = { grass: 'grass', clover: 'grass', whiteflower: 'wflower', dandelion: 'wflower', violet: 'violet', azalea: 'azalea', fern: 'bush', fern2: 'bush', bush: 'bush', pebbles: 'rock2', rock: 'rock2' }
function smallKey(b: BB): Key | null {
  for (const [k, u] of Object.entries(atlas.smalls as Record<string, number[]>)) if (same(b.uv, u)) return SMALL[k] ?? null
  return null
}

export class Nature3D {
  readonly meshes: THREE.InstancedMesh[] = []
  private uTime = { value: 0 }
  readonly count: number

  /** trees·smalls 에서 시험 구간 것을 빼 3D 로 바꾸고, 남은 것(그림판)을 돌려준다 */
  constructor(scene: THREE.Scene, buf: ArrayBuffer, trees: BB[], smalls: BB[]) {
    const geo = parse(buf)
    const items = new Map<Key, { b: BB; s: number; xz: number }[]>()
    const add = (k: Key, b: BB, s: number, xz: number) => { if (!items.has(k)) items.set(k, []); items.get(k)!.push({ b, s, xz }) }
    const inside = (b: BB) => locate(b.x, b.z).d < M3D_END
    let ti = 0
    this.keptTrees = trees.filter(b => {
      if (!inside(b)) return true
      const k = treeKey(b, ti++); if (!k) return true
      // 그림 나무 높이에 맞추고, 3D 나무는 가늘어 보이므로 옆으로 조금 넓힌다
      add(k, b, b.h * 0.92 / geo[k].userData.h, k.startsWith('pine') ? 1.35 : 1.15); return false
    })
    this.keptSmalls = smalls.filter(b => {
      if (!inside(b)) return true
      const k = smallKey(b); if (!k) return true
      add(k, b, Math.max(0.35, b.h) / geo[k].userData.h * (k === 'grass' ? 0.8 : 1), 1.4); return false
    })
    // 재질: 빛을 받는 Lambert + 꼭짓점 색. 나무는 바람에 위쪽이 살짝 흔들린다
    const sway = (m: THREE.MeshLambertMaterial, amp: number) => {
      m.onBeforeCompile = sh => {
        sh.uniforms.uTime = this.uTime
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
          float ph = ip.x * 0.37 + ip.z * 0.23;
          float k = max(0.0, transformed.y) * max(0.0, transformed.y);
          transformed.x += sin(uTime * 1.3 + ph) * k * ${amp.toFixed(3)};
          transformed.z += cos(uTime * 1.1 + ph * 1.7) * k * ${(amp * 0.6).toFixed(3)};
          #endif`)
      }
    }
    const R = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647) })()
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3()
    let count = 0
    for (const [k, list] of items) {
      const tree = /pine|cherry|zelk/.test(k)
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
      sway(mat, tree ? 0.012 : 0.06)
      const im = new THREE.InstancedMesh(geo[k], mat, list.length)
      list.forEach((it, i) => {
        const tint = it.b.tint
        e.set((R() - 0.5) * 0.06, R() * Math.PI * 2, (R() - 0.5) * 0.06); q.setFromEuler(e)
        m4.compose(v.set(it.b.x, (it.b.y ?? 0) - 0.04, it.b.z), q, sc.set(it.s * it.xz, it.s, it.s * it.xz))
        im.setMatrixAt(i, m4)
        im.setColorAt(i, new THREE.Color(tint, tint, tint * 0.98))
      })
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true
      im.computeBoundingSphere()
      im.renderOrder = tree ? 6 : 8
      scene.add(im); this.meshes.push(im); count += list.length
    }
    this.count = count
    // 빛(3D 모델만 받는다. 그림판·땅은 빛을 쓰지 않는 재질이라 그대로)
    scene.add(new THREE.HemisphereLight('#fff0e0', '#6b7a4a', 2.2))
    const sun = new THREE.DirectionalLight('#ffe2bc', 2.4); sun.position.set(0.35, 0.8, 0.55); scene.add(sun)
  }
  keptTrees: BB[] = []
  keptSmalls: BB[] = []

  update(dt: number, d: number) {
    this.uTime.value += dt
    const show = d < M3D_END + 35
    for (const m of this.meshes) m.visible = show
  }
}
