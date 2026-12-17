// v11 살아 있는 숲: 새 떼 · 나비 · 학(계곡 이벤트). 그림은 캔버스로 직접 그린다(새 그림 파일 없음).
// 모두 한 묶음(InstancedBufferGeometry)으로 그려서 draw call 1개.
import * as THREE from 'three'
import { toWorld, heightAt, walkY } from './track'
import { zoneIndex, INNER_ZONE } from './course'

// 그림판(512×128): 새 4장(64×32, y0) · 나비 2장(32×32, x256 y0) · 학 4장(128×64, y64)
function atlasCanvas() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128
  const g = cv.getContext('2d')!
  // 새: 날개 각도 4단계(위·중간·아래·중간)
  const wing = [-0.75, -0.2, 0.45, -0.2]
  wing.forEach((a, i) => {
    const cx = i * 64 + 32, cy = 17
    g.fillStyle = 'rgba(52,40,44,0.92)'; g.strokeStyle = 'rgba(52,40,44,0.92)'; g.lineCap = 'round'
    g.beginPath(); g.ellipse(cx, cy, 6, 2.6, 0, 0, Math.PI * 2); g.fill()
    for (const s of [-1, 1]) {
      g.lineWidth = 3.2; g.beginPath(); g.moveTo(cx + s * 3, cy)
      g.quadraticCurveTo(cx + s * 13, cy + a * 14 - 3, cx + s * 27, cy + a * 18); g.stroke()
    }
  })
  // 나비: 날개 펼침 / 반쯤 접음(흰색 → 재질 색으로 물들임)
  ;[1, 0.35].forEach((open, i) => {
    const cx = 256 + i * 32 + 16, cy = 16
    for (const s of [-1, 1]) {
      g.fillStyle = 'rgba(255,255,255,0.97)'; g.strokeStyle = 'rgba(90,70,60,0.8)'; g.lineWidth = 1
      g.beginPath(); g.ellipse(cx + s * 6.5 * open, cy - 4, 7 * open + 1, 6.5, s * 0.5, 0, Math.PI * 2); g.fill(); g.stroke()
      g.beginPath(); g.ellipse(cx + s * 5 * open, cy + 5, 5 * open + 1, 4.5, -s * 0.4, 0, Math.PI * 2); g.fill(); g.stroke()
      g.fillStyle = 'rgba(80,60,50,0.55)'; g.beginPath(); g.arc(cx + s * 8 * open, cy - 6, 1.6, 0, Math.PI * 2); g.fill()
    }
    g.fillStyle = '#3c2e28'; g.fillRect(cx - 1, cy - 8, 2, 16)
  })
  // 학: 흰 몸, 검은 날개 끝, 붉은 정수리, 뒤로 뻗은 다리
  ;[-0.7, -0.15, 0.4, -0.15].forEach((a, i) => {
    const cx = i * 128 + 64, cy = 64 + 34
    g.lineCap = 'round'
    g.strokeStyle = '#2b2b2b'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 14, cy + 2); g.lineTo(cx - 44, cy + 4); g.stroke()   // 다리
    g.fillStyle = '#f7f5ef'; g.beginPath(); g.ellipse(cx, cy, 16, 6, 0, 0, Math.PI * 2); g.fill()                                     // 몸
    g.strokeStyle = '#f7f5ef'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(cx + 12, cy - 1); g.quadraticCurveTo(cx + 26, cy - 5, cx + 40, cy - 6); g.stroke()  // 목
    g.strokeStyle = '#2b2b2b'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx + 22, cy - 4); g.lineTo(cx + 34, cy - 6); g.stroke()   // 검은 목
    g.fillStyle = '#f7f5ef'; g.beginPath(); g.arc(cx + 41, cy - 6, 3.4, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#d33'; g.beginPath(); g.arc(cx + 41.5, cy - 8, 1.6, 0, Math.PI * 2); g.fill()                                     // 붉은 정수리
    g.strokeStyle = '#c9a25a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx + 44, cy - 6); g.lineTo(cx + 52, cy - 5); g.stroke()   // 부리
    // 넓은 날개(옆에서 본 모습, 위아래로 퍼덕임) + 검은 끝깃
    const tipX = cx - 6, tipY = cy + a * 40
    g.fillStyle = '#f4f1e8'
    g.beginPath(); g.moveTo(cx + 12, cy - 2); g.quadraticCurveTo(cx + 8, (cy + tipY) / 2, tipX + 6, tipY)
    g.lineTo(tipX - 10, tipY + (a < 0 ? 4 : -4)); g.quadraticCurveTo(cx - 16, (cy + tipY) / 2, cx - 12, cy - 1); g.closePath(); g.fill()
    g.strokeStyle = 'rgba(150,140,125,0.7)'; g.lineWidth = 1; g.stroke()
    g.fillStyle = '#25211e'   // 날개 뒤쪽 끝(검은 깃)
    g.beginPath(); g.moveTo(tipX + 6, tipY); g.lineTo(tipX - 10, tipY + (a < 0 ? 4 : -4)); g.lineTo(tipX - 12, tipY - a * 12); g.lineTo(tipX + 2, tipY - a * 14); g.closePath(); g.fill()
  })
  return cv
}

const VS = /* glsl */`
attribute vec3 iPos; attribute vec2 iSize; attribute vec4 iUv; attribute vec3 iCol;
varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  mvPosition.xy += position.xy * iSize;          // 카메라를 바로 보는 판
  gl_Position = projectionMatrix * mvPosition;
  vUv = mix(iUv.xy, iUv.zw, uv); vCol = iCol;
  #include <fog_vertex>
}`
const FS = /* glsl */`
uniform sampler2D map; varying vec2 vUv; varying vec3 vCol;
#include <fog_pars_fragment>
void main() {
  vec4 c = texture2D(map, vUv); if (c.a < 0.08) discard;
  c.rgb *= vCol; gl_FragColor = c;
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

interface Bird { x: number; y: number; d: number; vx: number; ph: number; s: number }
interface Fly { d: number; x: number; y: number; ax: number; ad: number; ay: number; ph: number; col: [number, number, number]; sp: number }
const MAX = 32
const CRANE_T = 11   // 학이 화면을 가로지르는 시간(초)
const BUTTERFLY_COLS: [number, number, number][] = [[1, 1, 1], [1, 0.9, 0.45], [0.75, 0.86, 1], [1, 0.78, 0.86]]

export class Life {
  private geo: THREE.InstancedBufferGeometry
  private aPos: Float32Array; private aSize: Float32Array; private aUv: Float32Array; private aCol: Float32Array
  private birds: Bird[] = []
  private side = 1
  private nextFlock = 6
  private flies: Fly[] = []
  private crane: { t: number; side: number; ax: number; az: number; ay: number; dx: number; dz: number } | null = null
  craneDone = false
  /** 새 떼가 나타날 때(소리용) / 학이 날 때 */
  onFlock?: () => void
  onCrane?: () => void
  readonly mesh: THREE.Mesh

  constructor(scene: THREE.Scene) {
    const base = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'))
    this.aPos = new Float32Array(MAX * 3); this.aSize = new Float32Array(MAX * 2); this.aUv = new Float32Array(MAX * 4); this.aCol = new Float32Array(MAX * 3)
    const dyn = (a: Float32Array, n: number) => { const b = new THREE.InstancedBufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b }
    g.setAttribute('iPos', dyn(this.aPos, 3)); g.setAttribute('iSize', dyn(this.aSize, 2)); g.setAttribute('iUv', dyn(this.aUv, 4)); g.setAttribute('iCol', dyn(this.aCol, 3))
    g.instanceCount = 0; this.geo = g
    const tex = new THREE.CanvasTexture(atlasCanvas()); tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]) })
    mat.uniforms.map.value = tex
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9
    scene.add(this.mesh)
  }

  reset() { this.birds = []; this.flies = []; this.crane = null; this.craneDone = false; this.nextFlock = 6 }

  /** 나비가 노는 곳: 꽃이 많은 구역(숲길 입구·벚꽃길·쉼터·일주문 가는 길·경내) */
  private flowery(d: number) { const z = zoneIndex(d); return z === 0 || z === 1 || z === 4 || z === 5 || z >= INNER_ZONE }

  update(dt: number, t: number, pd: number, cam: THREE.Camera) {
    // ── 새 떼: 18~32초마다 앞쪽 하늘을 가로질러 난다
    this.nextFlock -= dt
    if (this.nextFlock <= 0 && this.birds.length === 0) {
      this.side = Math.random() < 0.5 ? -1 : 1
      const n = 3 + Math.floor(Math.random() * 4), d0 = pd + 26 + Math.random() * 14, y0 = 13 + Math.random() * 7
      for (let i = 0; i < n; i++) this.birds.push({ x: -this.side * (34 + i * 2.2 + Math.random()), d: d0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.6, y: y0 - i * 0.5 + Math.random(), vx: this.side * (7 + Math.random()), ph: Math.random() * 6, s: 0.9 + Math.random() * 0.3 })
      this.nextFlock = 18 + Math.random() * 14
      this.onFlock?.()
    }
    for (const b of this.birds) { b.x += b.vx * dt; b.y += Math.sin(t * 1.3 + b.ph) * dt * 0.4 }
    // 반대편 하늘 끝(40m)을 지난 새만 지운다(예전엔 |x|<40 이라 34m+ 바깥에서 출발한 4~6번째 새가 바로 사라져 떼가 늘 3마리 이하였다)
    this.birds = this.birds.filter(b => b.x * Math.sign(b.vx) < 40)
    // ── 나비: 플레이어 앞 4~16m 꽃밭 위를 팔랑팔랑
    const want = this.flowery(pd) ? 6 : this.flowery(pd + 12) ? 3 : 0
    while (this.flies.length < want) {
      const ad = pd + 5 + Math.random() * 11, ax = (Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random() * 2.2)
      this.flies.push({ d: ad, x: ax, y: 0.9, ad, ax, ay: 0.6 + Math.random() * 0.9, ph: Math.random() * 6, col: BUTTERFLY_COLS[Math.floor(Math.random() * 4)], sp: 0.7 + Math.random() * 0.6 })
    }
    this.flies = this.flies.filter((f, i) => i < want + 2 && f.ad > pd - 4 && f.ad < pd + 30)
    for (const f of this.flies) {
      const k = t * f.sp + f.ph
      f.d = f.ad + Math.sin(k * 0.9) * 1.4; f.x = f.ax + Math.sin(k * 1.3 + 1) * 0.9; f.y = f.ay + Math.sin(k * 2.1) * 0.25 + Math.abs(Math.sin(k * 5)) * 0.12
    }
    // ── 학: 계곡에 다가가면 한 번, 강 위를 천천히 가로지른다
    if (!this.crane && !this.craneDone && pd > 41 && pd < 50) {
      // 지금 바라보는 쪽 18m 앞을 가운데로, 시선과 직각으로 가로지른다
      const dir = cam.getWorldDirection(new THREE.Vector3()); dir.y = 0; dir.normalize()
      this.crane = { t: 0, side: Math.random() < 0.5 ? -1 : 1, ax: cam.position.x + dir.x * 18, az: cam.position.z + dir.z * 18, ay: cam.position.y + 3.2, dx: dir.x, dz: dir.z }
      this.craneDone = true; this.onCrane?.()
    }
    if (this.crane) { this.crane.t += dt; if (this.crane.t > CRANE_T) this.crane = null }
    this.write(t)
  }

  private write(t: number) {
    let n = 0
    const putW = (X: number, Z: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, col: [number, number, number]) => {
      if (n >= MAX) return
      this.aPos.set([X, y, Z], n * 3); this.aSize.set([w, h], n * 2); this.aUv.set([u0, v0, u1, v1], n * 4); this.aCol.set(col, n * 3); n++
    }
    const put = (d: number, x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, col: [number, number, number]) => {
      if (n >= MAX) return
      const p = toWorld(d, x)
      this.aPos.set([p.X, y, p.Z], n * 3); this.aSize.set([w, h], n * 2); this.aUv.set([u0, v0, u1, v1], n * 4); this.aCol.set(col, n * 3); n++
    }
    // 그림판 좌표(위가 v=1)
    const U = (x: number) => x / 512, V = (y: number) => 1 - y / 128
    for (const b of this.birds) {
      const f = Math.floor((t * 7 + b.ph) % 6); const fr = f < 4 ? f : 1           // 날갯짓 4장 + 잠깐 활공
      const flip = b.vx < 0
      const u0 = U(fr * 64), u1 = U(fr * 64 + 64)
      put(b.d, b.x, heightAt(b.d) + b.y, 1.6 * b.s, 0.8 * b.s, flip ? u1 : u0, V(32), flip ? u0 : u1, V(0), [1, 1, 1])
    }
    for (const f of this.flies) {
      const fr = Math.floor((t * 9 + f.ph) % 2)
      put(f.d, f.x, walkY(f.d) + f.y, 0.32, 0.32, U(256 + fr * 32), V(32), U(256 + fr * 32 + 32), V(0), f.col)
    }
    if (this.crane) {
      const c = this.crane, e = c.t / CRANE_T
      const fr = Math.floor((c.t * 2.2) % 4), flip = c.side < 0
      const s = c.side * (-11 + 22 * e), f = e * 4          // 오른쪽 방향 = (-dz, dx)
      const X = c.ax - c.dz * s + c.dx * f, Z = c.az + c.dx * s + c.dz * f
      const u0 = U(fr * 128), u1 = U(fr * 128 + 128)
      putW(X, Z, c.ay + Math.sin(c.t * 0.8) * 0.5, 6.4, 3.2, flip ? u1 : u0, V(128), flip ? u0 : u1, V(64), [1, 1, 1])
    }
    this.geo.instanceCount = n
    for (const k of ['iPos', 'iSize', 'iUv', 'iCol']) (this.geo.getAttribute(k) as THREE.InstancedBufferAttribute).needsUpdate = true
    this.mesh.visible = n > 0
  }
  /** 테스트·디버그용 */
  get counts() { return { birds: this.birds.length, flies: this.flies.length, crane: !!this.crane } }
}
