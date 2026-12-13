// 알아차림의 숲 1구간 — 2.5D 장면 (v2: 정해진 코스 + 1인칭 전환 + 걸음 속도 일치)
// · AI가 그린 그림을 3D 공간에 세우고(세로축만 카메라를 향함), 조명 계산 없이 그린다(휴대폰 부담 최소화).
// · 화면 이동 속도 = 걷기 영상의 보폭 ÷ 걸음 주기 → 발이 미끄러지지 않는다.
import * as THREE from 'three'
import type { Loaded } from './assets'
import { Player, blobTexture } from './player'
import { Batch } from './billboard'
import { buildCourse, STOP_D, GATE_D, STREAM, BAMBOO, ZONES, zoneIndex, REST, DEER_D } from './course'
import atlas from './atlas.json'
import sprites from './sprites.json'
import { frame, toWorld, groundAt, heightAt, gradeAt, buildTerrain, ribbon, D_MIN } from './track'
import { MAX_PETALS, TIERS, type Tier, type TierCfg } from './quality'

const GW = 9                                   // 가운데 땅(길 포함) 폭
const GL = GW * 939 / 1024                     // 땅 그림 한 장의 길이
export const LANE = 1.2
/** 걷기 영상 1주기(18프레임 ÷ 12fps = 1.5초) 동안 두 걸음 = 1.5m → 초당 1.0m */
export const STRIDE = 1.5
export const CYCLE_SEC = sprites.walk.frames / sprites.walk.fps
export const WALK_SPEED = STRIDE / CYCLE_SEC
const FP_SPEED_MUL = 1.15
const BOB_Y = 0.016, BOB_X = 0.012            // 1인칭 흔들림 크기(m)
const CONTACT = 4 / 18                         // 걷기 영상에서 첫 발이 닿는 위치                      // 1인칭(다리가 안 보임)에서는 조금 더 경쾌하게
const FOV = 55
const SKY_IMG_ASPECT = 1080 / 1920, SKY_HORIZON_IMG = 0.62
// 안개: 흰색이 아니라 숲의 푸른 회색. 장소에 따라 색이 바뀐다(계곡은 물빛, 대나무 숲은 초록).
const FOG = new THREE.Color('#c9d3d2')
const FOG_STREAM = new THREE.Color('#b4c8c3')
const FOG_BAMBOO = new THREE.Color('#9fb197')
/** 문지기 자리: 멈추는 곳보다 5.5m 앞, 길 오른쪽 */
export const KEEPER = { x: 1.75, d: STOP_D + 5.5, h: 1.86 }
const CAM3 = { y: 2.75, back: 5.4, lookY: 1.25, ahead: 8 }
const CAM1 = { y: 1.62, back: -0.1, lookY: 1.32, ahead: 10 }

const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const rand = (a: number, b: number) => a + Math.random() * (b - a)

function mkTex(img: HTMLImageElement | HTMLCanvasElement, o: { wrapS?: THREE.Wrapping; wrapT?: THREE.Wrapping; aniso?: number } = {}) {
  const t = new THREE.Texture(img as HTMLImageElement)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = o.wrapS ?? THREE.ClampToEdgeWrapping
  t.wrapT = o.wrapT ?? THREE.ClampToEdgeWrapping
  t.anisotropy = o.aniso ?? 1
  t.needsUpdate = true
  return t
}
function radial(size: number, stops: [number, string][]) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size
  const g = cv.getContext('2d')!; const r = size / 2
  const gr = g.createRadialGradient(r, r, 0, r, r, r)
  for (const [o, c] of stops) gr.addColorStop(o, c)
  g.fillStyle = gr; g.fillRect(0, 0, size, size)
  return cv
}
function petalCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 32
  const g = cv.getContext('2d')!
  g.translate(16, 16); g.rotate(0.6)
  const gr = g.createRadialGradient(0, 0, 1, 0, 0, 12)
  gr.addColorStop(0, 'rgba(255,236,242,1)'); gr.addColorStop(0.7, 'rgba(247,180,200,0.95)'); gr.addColorStop(1, 'rgba(247,180,200,0)')
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 11, 6, 0, 0, Math.PI * 2); g.fill()
  return cv
}
/** 가장자리가 부드럽게 사라지는 흑백 마스크(alphaMap 용) */
function edgeMask(w: number, h: number, ex: number, ey: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')!; const id = g.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = ex > 0 ? smooth(Math.min(x, w - 1 - x) / (w * ex)) : 1, fy = ey > 0 ? smooth(Math.min(y, h - 1 - y) / (h * ey)) : 1
    const v = Math.round(255 * fx * fy), i = (y * w + x) * 4
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255
  }
  g.putImageData(id, 0, 0)
  return new THREE.CanvasTexture(cv)
}

interface Lotus { g: THREE.Group; flower: THREE.Sprite; glow: THREE.Sprite; d: number; x: number; state: 0 | 1 | 2; f: number }

export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 260)
  readonly renderer: THREE.WebGLRenderer
  readonly player: Player
  d = 0; x = 0; targetX = 0; speed = 0
  walking = false
  arrived = false
  view: 'first' | 'third' = 'third'
  fp = 0                                       // 0 = 뒷모습(3인칭) … 1 = 1인칭
  bobScale = 1                                 // 걸음 흔들림(설정에서 끌 수 있음)
  lotusCount = 0
  readonly lotusTotal: number
  zone = -1
  tier: Tier
  cfg: TierCfg
  onLotus: ((n: number) => void) | null = null
  onDeer: (() => void) | null = null
  onZone: ((i: number) => void) | null = null
  onArrive: (() => void) | null = null
  onLost: (() => void) | null = null
  onAmb: ((forest: number, stream: number, bamboo: number) => void) | null = null

  private time = 0
  private sky: THREE.Mesh
  private skyTex: THREE.Texture
  private skyW = 1; private skyH = 1; private hfov = 0.6
  private batches: Batch[] = []
  private waterTex: THREE.Texture
  private gateGlow: THREE.Sprite
  private gateOpenMat: THREE.MeshBasicMaterial
  private gateOpenT = -1                       // -1 = 닫힘, 0~1 = 열리는 중/열림
  gateOpened = false
  private lotus: Lotus[] = []
  private deer = { d: DEER_D, shown: false }
  private petals: THREE.Points
  private petalPos: Float32Array
  private petalPh: Float32Array
  private ambT = 0
  private bowPending: (() => void) | null = null

  constructor(readonly canvas: HTMLCanvasElement, loaded: Loaded, tier: Tier) {
    this.tier = tier; this.cfg = TIERS[tier]
    const img = loaded.images
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setClearColor(FOG)
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.onLost?.() })
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())

    this.scene.background = FOG
    this.scene.fog = new THREE.Fog(FOG.clone(), 26, 100)
    this.scene.add(this.camera)

    // 하늘(카메라에 붙인 판 — 지평선 위치는 매 프레임 카메라 기울기에 맞춘다)
    this.skyTex = mkTex(img.sky, { wrapS: THREE.MirroredRepeatWrapping })
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.skyTex, depthTest: false, depthWrite: false, fog: false }))
    this.sky.renderOrder = -10
    this.camera.add(this.sky)

    // 땅: 가운데 흙길 + 양옆 풀밭(거울 반복). 코스가 정해져 있으므로 움직이지 않는 판 하나씩.
    // v6: 굽이치며 오르는 산길 — 땅은 언덕·비탈이 있는 격자, 흙길은 길을 따라 휘는 띠
    this.scene.add(buildTerrain(mkTex(img.grass_l, { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, aniso }), 2))
    const pd0 = D_MIN, pd1 = GATE_D + 60
    const pathTex = mkTex(img.path, { wrapT: THREE.RepeatWrapping, aniso })
    pathTex.repeat.set(1, (pd1 - pd0) / GL)
    const road = new THREE.Mesh(ribbon(pd0, pd1, -GW / 2, GW / 2, 0.02, 0.5), new THREE.MeshBasicMaterial({
      map: pathTex, transparent: true, alphaMap: edgeMask(128, 4, 0.2, 0), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))
    road.renderOrder = 0
    this.scene.add(road)

    // 계곡: 젖은 물가(어두운 띠) + 흐르는 물
    const sd0 = STREAM.d0 - 4, sd1 = STREAM.d1 + 4, sl = sd1 - sd0
    const bw = (STREAM.w + 2.6) / 2
    const bank = new THREE.Mesh(ribbon(sd0 - 2, sd1 + 2, STREAM.x - bw, STREAM.x + bw, 0.03, 0.5), new THREE.MeshBasicMaterial({
      color: '#46532f', transparent: true, opacity: 0.6, alphaMap: edgeMask(64, 256, 0.35, 0.08), depthWrite: false }))
    bank.renderOrder = 1
    this.waterTex = mkTex(img.water, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, aniso })
    this.waterTex.repeat.set(STREAM.w / 2.4, sl / 2.4)
    const water = new THREE.Mesh(ribbon(sd0, sd1, STREAM.x - STREAM.w / 2, STREAM.x + STREAM.w / 2, 0.04, 0.5), new THREE.MeshBasicMaterial({
      map: this.waterTex, color: '#d9efec', transparent: true, alphaMap: edgeMask(64, 256, 0.2, 0.05), depthWrite: false }))
    water.renderOrder = 2
    this.scene.add(bank, water)

    // 코스 배치(고정 시드 → 매번 같은 숲)
    const course = buildCourse()
    // 나무 발밑 그림자
    const sg = new THREE.PlaneGeometry(1, 0.6); sg.rotateX(-Math.PI / 2)
    const shadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), course.shadows.length)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3()
    course.shadows.forEach((s, i) => { m4.compose(v3.set(s.x, (s.y ?? 0) + 0.05, s.z), q, s3.set(s.w, 1, s.w)); shadows.setMatrixAt(i, m4) })
    shadows.renderOrder = 3; this.scene.add(shadows)

    const tex = (im: HTMLImageElement) => mkTex(im, { aniso: 2 })
    const one = (_im: HTMLImageElement, x: number, d: number, h: number, aspect: number) => { const p = toWorld(d, x); return [{ x: p.X, z: p.Z, y: groundAt(p.X, p.Z), w: h * aspect, h, uv: [0, 0, 1, 1], lod: 0, tint: 1 }] }
    this.batches.push(
      new Batch(this.scene, tex(img.forest_far), course.forest, 5),
      new Batch(this.scene, tex(img.trees), course.trees, 6),
      new Batch(this.scene, tex(img.bamboo), course.bamboo, 6),
      new Batch(this.scene, tex(img.pavilion), one(img.pavilion, 5.7, REST.pavilion, 6.2 / atlas.single.pavilion, atlas.single.pavilion), 6),
      new Batch(this.scene, tex(img.pagoda), one(img.pagoda, -3.5, REST.pagoda, 4.2, atlas.single.pagoda), 6),
      new Batch(this.scene, tex(img.deer), one(img.deer, 3.3, this.deer.d, 1.5, atlas.single.deer), 7),
      // 일주문 문지기(길 오른쪽, 문 조금 앞)
      new Batch(this.scene, tex(img.keeper), one(img.keeper, KEEPER.x, KEEPER.d, KEEPER.h, atlas.single.keeper), 7),
      new Batch(this.scene, tex(img.stream_rocks), course.rocks, 7),
      new Batch(this.scene, tex(img.lantern), course.lanterns, 7),
      new Batch(this.scene, tex(img.smalls), course.smalls, 8),
    )

    // 일주문(정면 판) + 문틈 빛
    const gw = 9.6, gh = gw / atlas.single.gate
    const gate = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshBasicMaterial({ map: tex(img.gate), transparent: true, alphaTest: 0.04 }))
    const gp = frame(GATE_D), gnx = -Math.sin(gp.th), gnz = Math.cos(gp.th)   // 문 앞쪽(걸어오는 쪽) 방향
    gate.position.set(gp.x, gp.y + gh / 2 - 0.05, gp.z); gate.rotation.y = -gp.th; gate.renderOrder = 4
    this.gateGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mkTex(radial(128, [[0, 'rgba(255,236,170,1)'], [0.3, 'rgba(255,210,120,0.55)'], [1, 'rgba(255,200,120,0)']])),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.4 }))
    this.gateGlow.scale.set(2.6, gh * 0.62, 1); this.gateGlow.position.set(gp.x + gnx * 0.08, gp.y + gh * 0.3, gp.z + gnz * 0.08); this.gateGlow.renderOrder = 9
    // 열린 문(같은 자리, 처음에는 투명 → 정답이면 서서히 나타남)
    const ow = gw, oh = ow / atlas.single.gate_open
    this.gateOpenMat = new THREE.MeshBasicMaterial({ map: tex(img.gate_open), transparent: true, opacity: 0, depthWrite: false })
    const gateOpen = new THREE.Mesh(new THREE.PlaneGeometry(ow, oh), this.gateOpenMat)
    gateOpen.position.set(gp.x + gnx * 0.02, gp.y + oh / 2 - 0.05, gp.z + gnz * 0.02); gateOpen.rotation.y = -gp.th; gateOpen.renderOrder = 5
    this.scene.add(gate, gateOpen, this.gateGlow)

    // 연꽃(정해진 10곳)
    const glowTex = mkTex(radial(128, [[0, 'rgba(255,240,200,0.95)'], [0.35, 'rgba(255,200,215,0.45)'], [1, 'rgba(255,200,215,0)']]))
    const lotusTex = tex(img.lotus)
    for (const p of course.lotus) {
      const g = new THREE.Group()
      const flower = new THREE.Sprite(new THREE.SpriteMaterial({ map: lotusTex, transparent: true, depthWrite: false }))
      flower.center.set(0.5, 0); flower.scale.set(0.42 * atlas.single.lotus, 0.42, 1)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      glow.scale.set(1.3, 1.3, 1); glow.position.y = 0.2
      g.add(glow, flower); { const lp = toWorld(p.d, p.x); g.position.set(lp.X, heightAt(p.d), lp.Z) } g.renderOrder = 9
      this.scene.add(g)
      this.lotus.push({ g, flower, glow, d: p.d, x: p.x, state: 0, f: 0 })
    }
    this.lotusTotal = this.lotus.length

    // 꽃잎
    this.petalPos = new Float32Array(MAX_PETALS * 3); this.petalPh = new Float32Array(MAX_PETALS)
    for (let i = 0; i < MAX_PETALS; i++) {
      this.petalPos[i * 3] = rand(-6, 6); this.petalPos[i * 3 + 1] = rand(0, 6); this.petalPos[i * 3 + 2] = rand(-22, 4)
      this.petalPh[i] = Math.random()
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(this.petalPos, 3))
    this.petals = new THREE.Points(pg, new THREE.PointsMaterial({ map: mkTex(petalCanvas()), size: 0.13, transparent: true, depthWrite: false, alphaTest: 0.05 }))
    this.petals.frustumCulled = false; this.petals.renderOrder = 9
    this.scene.add(this.petals)

    // 수행자
    this.player = new Player({ walk: img.walk, hapjang: img.hapjang, sit: img.sit }, aniso)
    this.scene.add(this.player.group)

    this.applyTier(tier)
    this.update(0)
  }

  applyTier(t: Tier) {
    this.tier = t; this.cfg = TIERS[t]
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.cfg.pr))
    for (const b of this.batches) { b.setDensity(this.cfg.density); b.setFar(this.cfg.far); b.setSoft(t !== 'low') }
    const fog = this.scene.fog as THREE.Fog; fog.near = this.cfg.far * 0.3; fog.far = this.cfg.far + 12
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const dist = 200
    this.skyH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2)); this.skyW = this.skyH * this.camera.aspect
    this.hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * this.camera.aspect)
    this.sky.scale.set(this.skyW, this.skyH, 1); this.sky.position.set(0, 0, -dist)
  }

  /** 그림 속 산 아래 안개선이 실제 지평선(카메라 기울기에 따라 달라짐)에 오도록 하늘 그림을 맞춘다 */
  private placeSky(pitch: number, yaw: number) {
    const horizon = (1 - Math.tan(pitch) / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / 2
    const Wi = this.skyW * 1.1
    const hiFrac = (Wi / SKY_IMG_ASPECT) / this.skyH
    const top = horizon - SKY_HORIZON_IMG * hiFrac
    const base = (1 - this.skyW / Wi) / 2
    this.skyTex.repeat.set(this.skyW / Wi, 1 / hiFrac)
    // 길이 굽으면(고개를 돌리면) 먼 산도 그만큼 옆으로 흘러간다
    this.skyTex.offset.set(base + THREE.MathUtils.clamp(this.x / LANE, -1, 1) * base * 0.8 + yaw / this.hfov * (this.skyW / Wi), 1 - (1 - top) / hiFrac)
  }

  /** 합장: 1인칭이면 먼저 뒷모습으로 물러난 뒤 동작을 재생한다 */
  hapjang(): Promise<void> {
    if (this.player.clip === 'hapjang' || this.bowPending) return Promise.resolve()
    return new Promise(res => { this.bowPending = res })
  }

  /** 오답 뒤 잠시 앉아 명상 / 다시 일어서기 */
  sit() { this.player.sit() }
  stand() { return this.player.stand() }
  /** 정답: 문이 열린다(약 1.8초에 걸쳐 열린 문 그림이 나타나고 빛이 밝아짐) */
  openGate() { if (this.gateOpenT < 0) { this.gateOpenT = 0; this.gateOpened = true } }

  restart() {
    this.gateOpenT = -1; this.gateOpened = false; this.gateOpenMat.opacity = 0
    if (this.player.clip === 'sit') void this.player.stand()
    this.d = 0; this.x = 0; this.targetX = 0; this.speed = 0; this.fp = 0
    this.arrived = false; this.zone = -1; this.deer.shown = false; this.lotusCount = 0
    for (const l of this.lotus) { l.state = 0; l.f = 0; l.g.visible = true; l.flower.material.opacity = 1; l.glow.scale.setScalar(1.3) }
  }

  update(dt: number) {
    this.time += dt
    const busy = this.player.clip === 'hapjang' || this.player.clip === 'sit' || !!this.bowPending
    if (this.bowPending && this.fp < 0.3) { const done = this.bowPending; this.bowPending = null; this.player.hapjang().then(done) }
    // 걷기 속도(부드럽게 출발/정지)
    const target = this.walking && !busy && !this.arrived ? 1 : 0
    this.speed += (target - this.speed) * Math.min(1, dt * 2.5)
    if (this.speed < 0.003 && target === 0) this.speed = 0
    // 시점 전환(합장·관문 도착 때는 잠시 뒷모습으로 빠져서 동작을 보여준다)
    const fpTarget = this.view === 'first' && !busy && !this.arrived ? 1 : 0
    const rate = fpTarget < this.fp ? 1 / 0.9 : 1 / 2.6
    this.fp += Math.sign(fpTarget - this.fp) * Math.min(Math.abs(fpTarget - this.fp), dt * rate)
    const k = smooth(this.fp)
    // 오르막에서는 걸음이 조금 느려진다(영상 재생 속도도 같이 줄어 발은 미끄러지지 않음)
    const mul = lerp(1, FP_SPEED_MUL, k) * (1 - Math.min(0.15, Math.max(0, gradeAt(this.d))) * 1.6)
    // 이동: 화면 이동량 = 걸음 영상 재생 속도 × 보폭 (같은 값 사용)
    this.d = Math.min(STOP_D, this.d + this.speed * WALK_SPEED * mul * dt)
    if (this.d >= STOP_D && !this.arrived) { this.arrived = true; this.walking = false; this.onArrive?.() }
    this.x += (this.targetX - this.x) * Math.min(1, dt * 5)
    const pw = toWorld(this.d, this.x)
    this.player.group.position.set(pw.X, pw.f.y, pw.Z)
    this.player.group.rotation.y = -pw.f.th
    this.player.update(dt, this.speed * mul)
    this.player.setOpacity(1 - smooth((this.fp - 0.5) / 0.35))

    // 카메라
    // 1인칭 걸음 흔들림: 발이 땅에 닿는 순간(걷기 영상 4·13프레임) 가장 낮고, 걸음 사이에 가장 높은
    // 부드러운 사인 곡선(걸음마다 1번 = 1주기에 2번). 좌우는 그 절반 빠르기로 아주 작게.
    // 시선 목표도 같이 올라가고 내려가서 화면이 '끄덕이지' 않고 몸 전체가 오르내리는 느낌만 남는다.
    const ph = (this.player.phase - CONTACT) * Math.PI * 2
    const amp = this.speed * k * this.bobScale
    const bob = -Math.cos(ph * 2) * BOB_Y * amp
    const sway = Math.sin(ph) * BOB_X * amp
    // 카메라는 길을 따라 뒤(back)에 서서 길 앞쪽(ahead)을 본다 → 굽이에서는 자연스럽게 돌아가고,
    // 오르막에서는 앞쪽 땅이 높아져 시선이 언덕 위로 들린다.
    const ahead = lerp(CAM3.ahead, CAM1.ahead, k), back = lerp(CAM3.back, CAM1.back, k)
    const cp = toWorld(this.d - back, lerp(this.x * 0.55, this.x, k) + sway)
    const lp = toWorld(this.d + ahead, lerp(this.x * 0.7, this.x, k) + sway)
    const hy = pw.f.y
    const camY = hy + lerp(CAM3.y, CAM1.y, k) + bob
    const lookY = lerp(hy, lp.f.y, 0.75) + lerp(CAM3.lookY, CAM1.lookY, k) + bob
    this.camera.position.set(cp.X, camY, cp.Z)
    this.camera.lookAt(lp.X, lookY, lp.Z)
    const hd = Math.hypot(lp.X - cp.X, lp.Z - cp.Z)
    this.placeSky(Math.atan2(camY - lookY, hd), Math.atan2(lp.X - cp.X, -(lp.Z - cp.Z)))

    // 구역
    const zi = zoneIndex(this.d)
    if (zi !== this.zone) { this.zone = zi; this.onZone?.(zi) }
    if (!this.deer.shown && this.d > this.deer.d - 24) { this.deer.shown = true; this.onDeer?.() }

    // 계곡 물 흐름, 일주문 빛
    this.waterTex.offset.y = (this.waterTex.offset.y + dt * 0.09) % 1
    const near = smooth((this.d - (GATE_D - 45)) / 30)
    this.gateGlow.material.opacity = this.arrived ? 0.95 + Math.sin(this.time * 1.6) * 0.05 : near * (0.6 + Math.sin(this.time * 1.6) * 0.08)
    if (this.gateOpenT >= 0 && this.gateOpenT < 1) {
      this.gateOpenT = Math.min(1, this.gateOpenT + dt / 1.8)
      this.gateOpenMat.opacity = smooth(this.gateOpenT)
    }
    if (this.gateOpenT > 0) {
      const o = smooth(this.gateOpenT)
      this.gateGlow.material.opacity = Math.max(this.gateGlow.material.opacity, o * (1 + Math.sin(this.time * 1.2) * 0.04))
      this.gateGlow.scale.x = 2.6 + o * 1.4
    } else this.gateGlow.scale.x = 2.6

    // 연꽃
    for (const l of this.lotus) {
      if (l.state === 2) continue
      const rel = l.d - this.d
      l.g.visible = rel > -3 && rel < 70
      if (!l.g.visible) continue
      if (l.state === 0) {
        l.flower.position.y = 0.12 + Math.sin(this.time * 2.2 + l.d) * 0.05
        l.glow.material.opacity = 0.75 + Math.sin(this.time * 3 + l.d) * 0.2
        if (Math.abs(rel) < 0.6 && Math.abs(l.x - this.x) < 0.7) { l.state = 1; this.lotusCount++; this.onLotus?.(this.lotusCount) }
      } else {
        l.f += dt / 0.8
        l.flower.position.y = 0.12 + l.f * 0.9
        l.flower.material.opacity = Math.max(0, 1 - l.f)
        l.glow.scale.setScalar(1.3 + l.f * 1.6); l.glow.material.opacity = Math.max(0, 1 - l.f)
        if (l.f >= 1) { l.state = 2; l.g.visible = false }
      }
    }

    // 꽃잎(카메라 주변 상자 안에서 순환, 구역마다 양이 다름)
    const n = Math.min(MAX_PETALS, Math.round(this.cfg.petals * ZONES[Math.max(0, zi)].petals))
    this.petals.geometry.setDrawRange(0, n)
    this.petals.visible = n > 0
    if (n > 0) {
      const P = this.petalPos, pc = toWorld(this.d + 7, this.x)
      for (let i = 0; i < n; i++) {
        const p = this.petalPh[i], j = i * 3
        P[j] += (Math.sin(this.time * 0.9 + p * 6.28) * 0.35 + 0.18) * dt
        P[j + 1] -= (0.32 + p * 0.25) * dt
        P[j + 2] += 0.12 * dt
        if (P[j + 1] < pc.f.y - 0.5) P[j + 1] += 7; else if (P[j + 1] > pc.f.y + 6.5) P[j + 1] -= 7
        const rx = P[j] - pc.X; if (rx > 10) P[j] -= 20; else if (rx < -10) P[j] += 20
        const rz = P[j + 2] - pc.Z; if (rz > 10) P[j + 2] -= 20; else if (rz < -10) P[j + 2] += 20
      }
      ;(this.petals.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }

    // 안개 색: 장소에 맞게 부드럽게
    {
      const sD = Math.max(0, STREAM.d0 - this.d, this.d - STREAM.d1), bD = Math.max(0, BAMBOO.d0 - this.d, this.d - BAMBOO.d1)
      const st = 1 - smooth(sD / 12), bt = 1 - smooth(bD / 8)
      const fc = (this.scene.fog as THREE.Fog).color
      fc.copy(FOG).lerp(FOG_STREAM, st).lerp(FOG_BAMBOO, bt)
    }
    // 주변 소리(0.25초마다): 계곡에 가까울수록 물소리, 대나무 숲 안에서는 댓잎 소리
    this.ambT -= dt
    if (this.ambT <= 0) {
      this.ambT = 0.25
      const sDist = Math.max(0, STREAM.d0 - this.d, this.d - STREAM.d1)
      const stream = 1 - smooth(sDist / 14)
      const bDist = Math.max(0, BAMBOO.d0 - this.d, this.d - BAMBOO.d1)
      const bamboo = 1 - smooth(bDist / 8)
      this.onAmb?.(1 - bamboo * 0.55, stream, bamboo)
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** 시작 전에 셰이더·텍스처를 GPU 에 미리 올려서 첫 화면 끊김을 줄인다 */
  warmup() { this.renderer.compile(this.scene, this.camera); this.renderer.render(this.scene, this.camera) }

  stats() {
    const i = this.renderer.info.render
    return { calls: i.calls, tris: i.triangles, pr: this.renderer.getPixelRatio(), tier: this.tier, w: this.canvas.width, h: this.canvas.height }
  }
}
