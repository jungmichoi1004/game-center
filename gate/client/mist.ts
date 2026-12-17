// v19 움직이는 안개: 길 앞쪽 숲 사이로 엷은 안개 띠가 천천히 옆으로 흘러간다.
// 판 여러 장을 한 번에 그린다(InstancedBufferGeometry → draw call 1개). 카메라를 바로 보는 판.
import * as THREE from 'three'
import { toWorld, groundAt } from './track'

const VS = /* glsl */`
attribute vec3 iPos; attribute vec2 iSize; attribute vec2 iA;
varying vec2 vUv; varying float vA; varying float vE;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  mvPosition.xy += position.xy * iSize;
  gl_Position = projectionMatrix * mvPosition;
  vUv = vec2(mix(iA.y, iA.y + 0.5, uv.x), uv.y); vA = iA.x; vE = uv.x;
  // 카메라에 아주 가까우면 흐리게(얼굴 앞을 덮지 않게)
  vA *= smoothstep(3.0, 9.0, -mvPosition.z);
  #include <fog_vertex>
}`
const FS = /* glsl */`
uniform sampler2D map; uniform vec3 uCol; varying vec2 vUv; varying float vA; varying float vE;
void main() {
  float a = texture2D(map, vUv).r * vA * smoothstep(0.0, 0.3, vE) * smoothstep(1.0, 0.7, vE);   // 판 좌우 끝도 부드럽게
  if (a < 0.004) discard;
  gl_FragColor = vec4(uCol, a);
  #include <colorspace_fragment>
}`

/** 가로로 긴 부드러운 안개 덩어리(빨강 채널 = 진하기). 가로 2배 길이로 그려 두고 판마다 다른 부분을 쓴다 */
function mistCanvas() {
  const W = 512, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
  let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 70; i++) {
    const x = R() * W, y = H * (0.42 + (R() - 0.5) * 0.35), r = 18 + R() * 40
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, 'rgba(80,80,80,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.6, 0, 0, Math.PI * 2); g.fill()
  }
  // 위·아래·양끝을 부드럽게 0으로
  g.globalCompositeOperation = 'destination-in'
  const v = g.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.35, '#000'); v.addColorStop(0.6, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = v; g.fillRect(0, 0, W, H)
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping
  return tex
}

interface Wisp { d: number; x: number; y: number; w: number; h: number; v: number; a: number; u: number }
const N = 9

export class Mist {
  private geo: THREE.InstancedBufferGeometry
  private aPos = new Float32Array(N * 3); private aSize = new Float32Array(N * 2); private aA = new Float32Array(N * 2)
  private list: Wisp[] = []
  readonly mesh: THREE.Mesh
  private mat: THREE.ShaderMaterial

  constructor(scene: THREE.Scene) {
    const base = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'))
    const dyn = (a: Float32Array, n: number) => { const b = new THREE.InstancedBufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b }
    g.setAttribute('iPos', dyn(this.aPos, 3)); g.setAttribute('iSize', dyn(this.aSize, 2)); g.setAttribute('iA', dyn(this.aA, 2))
    g.instanceCount = N; this.geo = g
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: mistCanvas() }, uCol: { value: new THREE.Color('#eef1ee') } }]) })
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6
    scene.add(this.mesh)
    this.reset()
  }

  private spawn(pd: number, w?: Wisp): Wisp {
    const side = Math.random() < 0.5 ? -1 : 1
    const o = w ?? ({} as Wisp)
    o.d = pd + 8 + Math.random() * 30; o.x = side * (1.5 + Math.random() * 11); o.y = 0.3 + Math.random() * 1.8
    o.w = 9 + Math.random() * 10; o.h = 2.2 + Math.random() * 1.8; o.v = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.3)
    o.a = 0; o.u = Math.random()
    return o
  }

  reset() { this.list = []; for (let i = 0; i < N; i++) this.list.push(this.spawn(0)) }

  /** pd: 걸어온 거리, dens: 0~1 안개 짙기(구역마다), col: 안개 색(장소 안개색과 맞춤) */
  update(dt: number, pd: number, dens: number, col?: THREE.Color) {
    if (col) this.mat.uniforms.uCol.value.copy(col).lerp(new THREE.Color('#ffffff'), 0.55)
    for (const [i, w] of this.list.entries()) {
      w.x += w.v * dt
      w.u += w.v * dt * 0.01
      // 지나쳤거나 너무 멀어진 안개는 앞쪽에 새로 만든다(천천히 나타나게 a=0 부터)
      if (w.d < pd - 4 || w.d > pd + 60 || Math.abs(w.x) > 22) this.spawn(pd, w)
      const target = 0.6 * dens
      w.a += (target - w.a) * Math.min(1, dt * 0.6)
      const p = toWorld(w.d, w.x)
      this.aPos[i * 3] = p.X; this.aPos[i * 3 + 1] = groundAt(p.X, p.Z) + w.y + w.h * 0.25; this.aPos[i * 3 + 2] = p.Z
      this.aSize[i * 2] = w.w; this.aSize[i * 2 + 1] = w.h
      this.aA[i * 2] = w.a; this.aA[i * 2 + 1] = w.u
    }
    this.mesh.visible = dens > 0.01
    for (const k of ['iPos', 'iSize', 'iA']) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true
  }
}
