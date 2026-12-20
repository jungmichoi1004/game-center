// 그림 판(billboard)을 한 번에 수백 개 그리는 묶음. 같은 그림판(atlas)을 쓰는 것들은 draw call 1~2개로 끝난다.
// - 세로축만 카메라를 향해 돌아서(원통형) 나무가 기울어 보이지 않는다.
// - 1차: 알파 0.5 이상만 그리고 깊이 기록(정렬 불필요) / 2차: 가장자리 반투명만 섞어서 부드럽게.
// - uDensity: 화질 단계별로 일부 인스턴스를 숨김(lod 값이 큰 것부터).
import * as THREE from 'three'

/** r(v26) = 세계별 그림으로 바꿀 때의 종류: tree 나무 · big 큰 바위/덤불 · small 풀꽃 · fac 길가 작은 시설 · facw 길에서 먼 큰 시설 · far 먼 배경 */
export type Role = 'tree' | 'big' | 'small' | 'fac' | 'facw' | 'far'
export interface BB { x: number; z: number; w: number; h: number; uv: number[]; lod: number; tint: number; y?: number; r?: Role; /** v41.2 넓은 땅 그림 칸(나무 0~15 · 바위 100~115) */ li?: number }

const VS = /* glsl */`
attribute vec3 iPos; attribute vec2 iSize; attribute vec4 iUv; attribute vec2 iMisc;
uniform float uDensity; uniform float uFar; uniform float uTime; uniform float uSway; uniform vec3 uPlayer;
varying vec2 vUv; varying vec2 vLoc; varying float vTint; varying float vNear; varying float vFade;
#include <fog_pars_vertex>
void main() {
  float dist = length(cameraPosition.xz - iPos.xz);
  float behind = (viewMatrix * vec4(iPos, 1.0)).z;          // 카메라 뒤쪽(+z) 14m 넘으면 그리지 않음
  if (iMisc.x > uDensity || dist > uFar || behind > 14.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = vec2(0.0); vTint = 0.0; vNear = 1.0; vFade = 1.0; return; }
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 right = normalize(vec3(r.x, 0.0, r.z) + vec3(1e-5, 0.0, 0.0));
  vec3 wp = iPos + right * (position.x * iSize.x) + vec3(0.0, position.y * iSize.y, 0.0);
  // v11 바람: 위쪽일수록 좌우로 살짝 흔들린다(뿌리는 고정). 나무마다 박자가 다르다
  float k = max(position.y, 0.0); k *= k;
  float ph = iPos.x * 0.31 + iPos.z * 0.17;
  wp += right * ((sin(uTime * 1.15 + ph) * 0.7 + sin(uTime * 2.3 + ph * 1.9) * 0.3) * k * iSize.y * uSway);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = mix(iUv.xy, iUv.zw, uv); vLoc = uv;
  vTint = iMisc.y;
  // v41.2 카메라와 아이 사이에 들어온 나무·바위는 점점 비친다(카메라가 나무 속에 들어가 화면을 가리지 않게)
  vNear = step(3.4, -behind);
  // v46 카메라와 아이 사이(또는 아이가 그 안에 선) 큰 나무·바위는 반쯤 비친다(꽃나무가 화면을 다 덮지 않게)
  vec2 cp = uPlayer.xz - cameraPosition.xz; float L = length(cp); vec2 dr = cp / max(L, 1e-3);
  vec2 rl = iPos.xz - cameraPosition.xz; float t = dot(rl, dr), perp = abs(dot(rl, vec2(-dr.y, dr.x)));
  vFade = (L > 0.5 && iSize.y > 2.0 && t > 0.0 && t < L + 1.6 && perp < iSize.x * 0.42 + 0.7) ? 0.28 : 1.0;
  #include <fog_vertex>
}`
const FS = /* glsl */`
uniform sampler2D map; uniform float uPass; uniform vec2 uFeather;
varying vec2 vUv; varying vec2 vLoc; varying float vTint; varying float vNear; varying float vFade;
#include <fog_pars_fragment>
void main() {
  if (vNear < 0.5) discard;
  vec4 c = texture2D(map, vUv);
  // 판 가장자리 흐리게(좌우 uFeather.x, 위 uFeather.y) — 먼 숲 그림의 안개가 판 끝에서 사각형으로 잘려 보이지 않게
  if (uFeather.x > 0.0) c.a *= smoothstep(0.0, uFeather.x, vLoc.x) * smoothstep(0.0, uFeather.x, 1.0 - vLoc.x) * smoothstep(0.0, uFeather.y, 1.0 - vLoc.y);
  if (vFade < 0.99) { if (uPass < 0.5 || c.a < 0.03) discard; c.a *= vFade; }   // 비치는 나무는 반투명 패스에서만
  else if (uPass < 0.5) { if (c.a < 0.5) discard; c.a = 1.0; }
  else { if (c.a >= 0.5 || c.a < 0.03) discard; }
  c.rgb *= vTint;
  gl_FragColor = c;
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** 바람 시계(모든 그림판이 같이 쓴다). world.update 에서 흐르게 한다 */
export const windTime = { value: 0 }
/** v46 아이 자리(카메라와 아이 사이 나무를 비치게) — world.update 에서 채운다 */
export const playerPos = { value: new THREE.Vector3(0, 0, 1e5) }

export class Batch {
  readonly meshes: THREE.Mesh[] = []
  private uniforms: Record<string, THREE.IUniform>
  constructor(scene: THREE.Scene, tex: THREE.Texture, items: BB[], order: number, featherX = 0, featherY = 0, sway = 0) {
    const base = new THREE.PlaneGeometry(1, 1); base.translate(0, 0.47, 0)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('uv', base.getAttribute('uv'))
    const n = items.length
    const pos = new Float32Array(n * 3), size = new Float32Array(n * 2), uv = new Float32Array(n * 4), misc = new Float32Array(n * 2)
    items.forEach((it, i) => {
      pos.set([it.x, it.y ?? 0, it.z], i * 3); size.set([it.w, it.h], i * 2)
      uv.set(it.uv.slice(0, 4), i * 4); misc.set([it.lod, it.tint], i * 2)
    })
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3))
    g.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 2))
    g.setAttribute('iUv', new THREE.InstancedBufferAttribute(uv, 4))
    g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(misc, 2))
    g.instanceCount = n
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDensity: { value: 1 }, uFar: { value: 95 }, uFeather: { value: new THREE.Vector2(featherX, featherY) }, uSway: { value: sway } }])
    this.uniforms.uTime = windTime; this.uniforms.uPlayer = playerPos
    for (const pass of [0, 1]) {
      const u = { ...this.uniforms, map: { value: tex }, uPass: { value: pass } }
      const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, fog: true,
        transparent: pass === 1, depthWrite: pass === 0 })
      const m = new THREE.Mesh(g, mat)
      m.frustumCulled = false
      m.renderOrder = pass === 0 ? 0 : order
      scene.add(m); this.meshes.push(m)
    }
  }
  setDensity(v: number) { this.uniforms.uDensity.value = v }
  /** v26 세계 그림 바꾸기: 그리기 횟수는 그대로, 그림(텍스처)과 각 나무의 크기·그림 칸만 바꾼다 */
  restyle(tex: THREE.Texture, items: { w: number; h: number; uv: number[] }[]) {
    const g = this.meshes[0].geometry as THREE.InstancedBufferGeometry
    const size = g.getAttribute('iSize') as THREE.InstancedBufferAttribute, uv = g.getAttribute('iUv') as THREE.InstancedBufferAttribute
    const pos = g.getAttribute('iPos') as THREE.InstancedBufferAttribute
    items.forEach((it, i) => { size.setXY(i, it.w, it.h); uv.setXYZW(i, it.uv[0], it.uv[1], it.uv[2], it.uv[3]) })
    size.needsUpdate = true; uv.needsUpdate = true; void pos
    for (const m of this.meshes) (m.material as THREE.ShaderMaterial).uniforms.map.value = tex
  }
  setFar(v: number) { this.uniforms.uFar.value = v }
  /** 가장자리 부드럽게(2차 패스) — 낮은 화질에서는 끈다 */
  setSoft(on: boolean) { this.meshes[1].visible = on }
}
