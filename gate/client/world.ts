// 알아차림의 숲 — 2.5D 장면. AI가 그린 그림(하늘·나무·소품)을 3D 공간에 세우고,
// 땅은 위에서 내려다본 그림을 반복해서 끝없는 숲길을 만든다. 조명은 그림에 이미 그려져 있으므로
// 모든 재질은 조명 계산이 없는 MeshBasic/Sprite 를 쓴다(휴대폰 부담 최소화).
import * as THREE from 'three'
import type { Loaded } from './assets'
import { Player } from './player'
import { MAX_TIER, TIERS, type Tier, type TierCfg } from './quality'

const GW = 9                          // 가운데 땅(길 포함) 폭
const GL = GW * 939 / 1024            // 땅 그림 한 장의 길이
const SIDE_N = 8                      // 양옆 풀밭 반복 수
const SIDE_W = GW * 500 / 1536 * SIDE_N
const AHEAD = 100, BEHIND = 14
const SPAN = AHEAD + 10               // 장식물이 순환하는 구간 길이
export const LANE = 1.25              // 좌우로 움직일 수 있는 범위(길 폭 안)
const WALK_SPEED = 1.9                // 초당 이동 거리(보통 걸음)
const CAM = { y: 3.4, back: 7, lookY: 1.2, lookAhead: 8, fov: 52 }
const SKY_IMG_ASPECT = 1080 / 1920
const SKY_HORIZON_IMG = 0.62          // 하늘 그림에서 산 아래 안개가 시작되는 높이(위에서부터 비율)
const FOG = new THREE.Color('#dfe4ee')

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const fract = (v: number) => ((v % 1) + 1) % 1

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

type DecoKind = 'tree_pine' | 'tree_cherry' | 'bush' | 'fern' | 'rock'
interface Deco { s: THREE.Sprite; side: number; slot: number }

export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 220)
  readonly renderer: THREE.WebGLRenderer
  readonly player: Player
  z = 0; x = 0; targetX = 0; speed = 0
  walking = false
  distance = 0
  lotusCount = 0
  tier: Tier
  cfg: TierCfg
  onLotus: ((n: number) => void) | null = null
  onDeer: (() => void) | null = null
  onLost: (() => void) | null = null

  private time = 0
  private horizon = 0.35
  private sky: THREE.Mesh
  private skyTex: THREE.Texture
  private skyBaseX = 0
  private skyParallax = 0
  private grounds: { mesh: THREE.Mesh; tex: THREE.Texture }[] = []
  private trees: Deco[] = []
  private smalls: Deco[] = []
  private lanterns: THREE.Sprite[] = []
  private deer: THREE.Sprite
  private deerArmed = false
  private lotus: THREE.Group
  private lotusMat: THREE.SpriteMaterial
  private lotusGlow: THREE.Sprite
  private lotusState = { active: true, fade: 0 }
  private petals: THREE.Points
  private petalPos: Float32Array
  private petalPh: Float32Array
  private mats = {} as Record<DecoKind | 'lantern' | 'deer', THREE.SpriteMaterial>
  private aspect = {} as Record<string, number>

  constructor(readonly canvas: HTMLCanvasElement, loaded: Loaded, tier: Tier) {
    this.tier = tier; this.cfg = TIERS[tier]
    const img = loaded.images
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setClearColor(FOG)
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.onLost?.() })

    this.scene.background = FOG
    this.scene.fog = new THREE.Fog(FOG, 10, 90)
    this.scene.add(this.camera)

    // 하늘(카메라에 붙인 판)
    this.skyTex = mkTex(img.sky)
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.skyTex, depthTest: false, depthWrite: false, fog: false }))
    this.sky.renderOrder = -10
    this.camera.add(this.sky)

    // 땅: 가운데 길 + 양옆 풀밭(거울 반복으로 이음매 없이)
    const L = AHEAD + BEHIND
    const mkGround = (image: HTMLImageElement, w: number, x: number, wrapS: THREE.Wrapping, rx: number, ox: number) => {
      const tex = mkTex(image, { wrapS, wrapT: THREE.RepeatWrapping, aniso: MAX_TIER.aniso })
      tex.repeat.set(rx, L / GL); tex.offset.x = ox
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, L), new THREE.MeshBasicMaterial({ map: tex }))
      mesh.rotation.x = -Math.PI / 2; mesh.position.x = x
      this.scene.add(mesh); this.grounds.push({ mesh, tex })
    }
    mkGround(img.path, GW, 0, THREE.ClampToEdgeWrapping, 1, 0)
    mkGround(img.grass_l, SIDE_W, -GW / 2 - SIDE_W / 2, THREE.MirroredRepeatWrapping, SIDE_N, 0)
    mkGround(img.grass_r, SIDE_W, GW / 2 + SIDE_W / 2, THREE.MirroredRepeatWrapping, SIDE_N, 1)

    // 장식물 재질(종류별 1개씩 공유)
    for (const k of ['tree_pine', 'tree_cherry', 'bush', 'fern', 'rock', 'lantern', 'deer'] as const) {
      const im = img[k]
      this.aspect[k] = im.naturalWidth / im.naturalHeight
      this.mats[k] = new THREE.SpriteMaterial({ map: mkTex(im, { aniso: 2 }), transparent: true, alphaTest: 0.04, depthWrite: false })
    }
    const mkSprite = (k: keyof typeof this.mats) => {
      const s = new THREE.Sprite(this.mats[k]); s.center.set(0.5, 0.03); this.scene.add(s); return s
    }
    for (let i = 0; i < MAX_TIER.trees * 2; i++) {
      const d: Deco = { s: mkSprite('tree_pine'), side: i % 2 ? 1 : -1, slot: i >> 1 }
      this.placeTree(d, this.z + 9 - (d.slot + Math.random()) * SPAN / MAX_TIER.trees); this.trees.push(d)
    }
    for (let i = 0; i < MAX_TIER.small * 2; i++) {
      const d: Deco = { s: mkSprite('bush'), side: i % 2 ? 1 : -1, slot: i >> 1 }
      this.placeSmall(d, this.z + 9 - (d.slot + Math.random()) * SPAN / MAX_TIER.small); this.smalls.push(d)
    }
    for (let i = 0; i < 3; i++) {
      const s = mkSprite('lantern'); const h = 1.45
      s.scale.set(h * this.aspect.lantern, h, 1)
      s.position.set(i % 2 ? 1.95 : -1.95, 0, this.z - 18 - i * 37)
      this.lanterns.push(s)
    }
    this.deer = mkSprite('deer')
    this.deer.scale.set(1.6 * this.aspect.deer, 1.6, 1)
    this.placeDeer(this.z - 75, true)

    // 연꽃(가끔 발견하는 작은 행운)
    this.lotus = new THREE.Group()
    this.lotusMat = new THREE.SpriteMaterial({ map: mkTex(img.lotus, { aniso: 2 }), transparent: true, depthWrite: false })
    const ls = new THREE.Sprite(this.lotusMat); ls.center.set(0.5, 0); const lh = 0.42
    ls.scale.set(lh * img.lotus.naturalWidth / img.lotus.naturalHeight, lh, 1)
    this.lotusGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mkTex(radial(128, [[0, 'rgba(255,240,200,0.95)'], [0.35, 'rgba(255,200,215,0.45)'], [1, 'rgba(255,200,215,0)']])),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
    }))
    this.lotusGlow.scale.set(1.3, 1.3, 1); this.lotusGlow.position.y = 0.2
    this.lotus.add(this.lotusGlow, ls)
    this.scene.add(this.lotus)
    this.spawnLotus(this.z - 22)

    // 꽃잎
    const N = MAX_TIER.petals
    this.petalPos = new Float32Array(N * 3); this.petalPh = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      this.petalPos[i * 3] = rand(-6, 6); this.petalPos[i * 3 + 1] = rand(0, 6); this.petalPos[i * 3 + 2] = this.z + rand(-22, 4)
      this.petalPh[i] = Math.random()
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(this.petalPos, 3))
    this.petals = new THREE.Points(pg, new THREE.PointsMaterial({ map: mkTex(petalCanvas()), size: 0.13, transparent: true, depthWrite: false, alphaTest: 0.05 }))
    this.petals.frustumCulled = false
    this.scene.add(this.petals)

    // 수행자
    this.player = new Player({ walk: img.walk, hapjang: img.hapjang }, MAX_TIER.aniso)
    this.scene.add(this.player.group)

    const pitch = Math.atan((CAM.y - CAM.lookY) / (CAM.back + CAM.lookAhead))
    this.horizon = (1 - Math.tan(pitch) / Math.tan(THREE.MathUtils.degToRad(CAM.fov / 2))) / 2
    this.applyTier(tier)
    this.update(0)
  }

  private placeTree(d: Deco, z: number) {
    const k: DecoKind = Math.random() < 0.68 ? 'tree_pine' : 'tree_cherry'
    d.s.material = this.mats[k]
    const h = k === 'tree_pine' ? rand(7, 10.5) : rand(5, 7)
    d.s.scale.set(h * this.aspect[k], h, 1)
    d.s.position.set(d.side * rand(3.1, 9.5), 0, z)
  }
  private placeSmall(d: Deco, z: number) {
    const r = Math.random()
    const k: DecoKind = r < 0.4 ? 'bush' : r < 0.75 ? 'fern' : 'rock'
    d.s.material = this.mats[k]
    const h = k === 'bush' ? rand(0.8, 1.3) : k === 'fern' ? rand(0.8, 1.25) : rand(0.55, 1.0)
    d.s.scale.set(h * this.aspect[k], h, 1)
    d.s.position.set(d.side * rand(1.75, 3.7), 0, z)
  }
  private placeDeer(z: number, show: boolean) {
    this.deer.visible = show
    this.deer.position.set((Math.random() < 0.5 ? -1 : 1) * rand(3.4, 4.8), 0, z)
    this.deerArmed = show
  }
  private spawnLotus(z: number) {
    this.lotus.position.set(rand(-1, 1), 0, z)
    this.lotus.visible = true; this.lotusMat.opacity = 1
    this.lotusState.active = true; this.lotusState.fade = 0
  }

  applyTier(t: Tier) {
    this.tier = t; this.cfg = TIERS[t]
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.cfg.pr))
    for (const d of this.trees) d.s.visible = d.slot < this.cfg.trees
    for (const d of this.smalls) d.s.visible = d.slot < this.cfg.small
    this.petals.geometry.setDrawRange(0, this.cfg.petals)
    this.petals.visible = this.cfg.petals > 0
    for (const g of this.grounds) { g.tex.anisotropy = Math.min(this.cfg.aniso, this.renderer.capabilities.getMaxAnisotropy()); g.tex.needsUpdate = true }
    this.player.setAniso(Math.min(this.cfg.aniso, this.renderer.capabilities.getMaxAnisotropy()))
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    // 하늘 판을 화면에 꽉 차게 맞추고, 그림 속 산 아래 안개선이 실제 지평선에 오도록 맞춘다
    const d = 150
    const H = 2 * d * Math.tan(THREE.MathUtils.degToRad(CAM.fov / 2)), W = H * this.camera.aspect
    this.sky.scale.set(W, H, 1); this.sky.position.set(0, 0, -d)
    const Wi = W * 1.08
    const hiFrac = (Wi / SKY_IMG_ASPECT) / H
    const top = this.horizon - SKY_HORIZON_IMG * hiFrac
    this.skyTex.repeat.set(W / Wi, 1 / hiFrac)
    this.skyBaseX = (1 - W / Wi) / 2
    this.skyParallax = this.skyBaseX * 0.9
    this.skyTex.offset.set(this.skyBaseX, 1 - (1 - top) / hiFrac)
  }

  update(dt: number) {
    this.time += dt
    const busy = this.player.clip === 'hapjang'
    const target = this.walking && !busy ? 1 : 0
    this.speed += (target - this.speed) * Math.min(1, dt * 3)
    if (this.speed < 0.003 && target === 0) this.speed = 0
    const dz = this.speed * WALK_SPEED * dt
    this.z -= dz; this.distance += dz
    this.x += (this.targetX - this.x) * Math.min(1, dt * 6)
    this.player.group.position.set(this.x, 0, this.z)
    this.player.update(dt, this.speed)

    const bob = Math.sin(this.time * 8.4) * 0.025 * this.speed
    this.camera.position.set(this.x * 0.55, CAM.y + bob, this.z + CAM.back)
    this.camera.lookAt(this.x * 0.75, CAM.lookY, this.z - CAM.lookAhead)
    this.skyTex.offset.x = this.skyBaseX + THREE.MathUtils.clamp(this.x / LANE, -1, 1) * this.skyParallax

    const gz = this.z - (AHEAD - BEHIND) / 2
    for (const g of this.grounds) { g.mesh.position.z = gz; g.tex.offset.y = fract(-gz / GL) }

    for (const d of this.trees) if (d.s.position.z > this.z + 9) this.placeTree(d, d.s.position.z - SPAN + rand(-2, 2))
    for (const d of this.smalls) if (d.s.position.z > this.z + 9) this.placeSmall(d, d.s.position.z - SPAN + rand(-1, 1))
    for (const s of this.lanterns) if (s.position.z > this.z + 9) s.position.z -= 3 * 37
    if (this.deer.position.z > this.z + 9) this.placeDeer(this.z - AHEAD + rand(-5, 0), Math.random() < 0.55)
    if (this.deerArmed && this.deer.position.z > this.z - 32) { this.deerArmed = false; this.onDeer?.() }

    // 연꽃
    const lz = this.lotus.position.z
    if (this.lotusState.active) {
      this.lotus.children[1].position.y = 0.12 + Math.sin(this.time * 2.2) * 0.05
      this.lotusGlow.material.opacity = 0.75 + Math.sin(this.time * 3) * 0.2
      if (Math.abs(lz - this.z) < 0.55 && Math.abs(this.lotus.position.x - this.x) < 0.7) {
        this.lotusState.active = false; this.lotusCount++; this.onLotus?.(this.lotusCount)
      } else if (lz > this.z + 4) this.spawnLotus(this.z - rand(40, 70))
    } else {
      this.lotusState.fade += dt / 0.8
      const f = this.lotusState.fade
      this.lotus.children[1].position.y = 0.12 + f * 0.9
      this.lotusMat.opacity = Math.max(0, 1 - f)
      this.lotusGlow.scale.setScalar(1.3 + f * 1.6); this.lotusGlow.material.opacity = Math.max(0, 1 - f)
      if (f >= 1) { this.lotus.visible = false; this.lotusGlow.scale.setScalar(1.3); this.spawnLotus(this.z - rand(45, 75)) }
    }

    // 꽃잎(카메라 주변 상자 안에서 순환)
    if (this.petals.visible) {
      const P = this.petalPos, n = this.cfg.petals
      for (let i = 0; i < n; i++) {
        const ph = this.petalPh[i], j = i * 3
        P[j] += (Math.sin(this.time * 0.9 + ph * 6.28) * 0.35 + 0.18) * dt
        P[j + 1] -= (0.32 + ph * 0.25) * dt
        P[j + 2] += 0.12 * dt
        if (P[j + 1] < 0) P[j + 1] += 6
        const rx = P[j] - this.x; if (rx > 6) P[j] -= 12; else if (rx < -6) P[j] += 12
        const rz = P[j + 2] - this.z; if (rz > 4) P[j + 2] -= 26; else if (rz < -22) P[j + 2] += 26
      }
      ;(this.petals.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** 시작 전에 텍스처를 GPU 에 미리 올려서 첫 화면 끊김을 줄인다 */
  warmup() { this.renderer.compile(this.scene, this.camera); this.renderer.render(this.scene, this.camera) }

  stats() {
    const i = this.renderer.info.render
    return { calls: i.calls, tris: i.triangles, pr: this.renderer.getPixelRatio(), tier: this.tier, w: this.canvas.width, h: this.canvas.height }
  }
}
