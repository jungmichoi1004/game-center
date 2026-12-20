// 수행자 캐릭터: AI 영상에서 뽑은 스프라이트 아틀라스를 판(plane)에 붙여 프레임을 넘긴다.
import * as THREE from 'three'
import sprites from './sprites.json'

/** 수행자 동작만(도인 동작 keeper_bow 는 keeper.ts 에서 따로 씀) */
const CLIPS = ['walk', 'hapjang', 'sit'] as const
type BaseClip = typeof CLIPS[number]
/** v27.1 절벽 오르기(그림이 있을 때만) */
type ClipName = BaseClip | 'climb' | 'hapf'
export const CHAR_HEIGHT = 1.32      // 월드 단위(미터 느낌) — v16 일곱 살 동자승(어른 도인보다 작게)

type Cfg = typeof sprites['walk'] & { steps?: number[]; air?: number; hold?: number }
/** v17 고른 아이: 그림 3장, 그림 설정, 키 */
export interface PlayerChar { images?: Record<BaseClip, HTMLImageElement> & { climb?: HTMLImageElement }; cfgs?: Partial<Record<ClipName, Cfg>>; h?: number }
interface Clip { mesh: THREE.Mesh; tex: THREE.Texture; cfg: Cfg }

export class Player {
  group = new THREE.Group()
  private clips = {} as Record<BaseClip, Clip> & { climb?: Clip; hapf?: Clip }
  private height: number
  private cur: ClipName = 'walk'
  private t = 0
  frame = 0
  /** 걷기 1주기 안에서 발이 땅에 닿는 프레임(sprites.json steps, 없으면 옛 18장 기준) */
  private get stepFrames() { return this.clips.walk.cfg.steps ?? [4, 13] }
  onStep: (() => void) | null = null
  onBow: (() => void) | null = null
  private hapjangDone: (() => void) | null = null
  private bowFired = false
  /** 앉기: 1 = 앉는 중/앉아 있음, -1 = 일어나는 중 */
  private sitDir = 0
  private sitHold = 0
  private standDone: (() => void) | null = null
  private mats: THREE.MeshBasicMaterial[] = []
  private blobMat: THREE.MeshBasicMaterial

  /** v17: 고른 아이의 그림 설정(chars.json)과 키. 없으면 동자승(sprites.json). */
  constructor(images: Record<BaseClip, HTMLImageElement> & { climb?: HTMLImageElement }, aniso: number, cfgs?: Partial<Record<ClipName, Cfg>>, height = CHAR_HEIGHT) {
    this.height = height
    const names: ClipName[] = [...CLIPS]
    const climbCfg = cfgs ? cfgs.climb : (sprites as Record<string, unknown>).climb as Cfg | undefined
    if (images.climb && climbCfg) names.push('climb')
    for (const name of names) {
      const cfg = (name === 'climb' ? climbCfg : cfgs?.[name as BaseClip] ?? sprites[name as BaseClip]) as Cfg
      this.addClip(name, images[name as BaseClip | 'climb']!, cfg, aniso)
    }
    // 발밑 그림자
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.5 })
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), this.blobMat)
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.01; blob.renderOrder = 5
    this.group.add(blob)
    this.setFrame(0)
  }
  /** v34 앞모습 합장 그림을 나중에 붙인다(길벗이 나를 마주 보고 합장할 때) */
  setFront(img: HTMLImageElement, cfg: Cfg, aniso = 1) { if (!this.clips.hapf) this.addClip('hapf', img, cfg, aniso) }
  /** 키(m) — 머리 위 말풍선 자리 */
  get h() { return this.height }
  /** v47.10 앉았다 일어서는 중(이때 몸을 돌리거나 걸으면 앉은 그림째 빙글 돌아 화면이 흔들렸다) */
  get standingUp() { return this.cur === 'sit' && this.sitDir < 0 }
  get hasFront() { return !!this.clips.hapf }
  /** v46.6 대화할 때 서서 이쪽(카메라)을 보는 앞모습: 합장(앞) 그림의 첫 장면으로 멈춰 선다 */
  private standF = false
  frontStand(on: boolean) {
    if (on === this.standF) return
    this.standF = on
    if (on) { if (this.clips.hapf && this.cur === 'walk') { this.use('hapf'); this.setFrame(0) } }
    else if (this.cur === 'hapf' && !this.hapjangDone) this.use('walk')
  }
  private addClip(name: ClipName, image: HTMLImageElement, cfg: Cfg, aniso: number) {
    const height = this.height
    {
      const tex = new THREE.Texture(image)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.repeat.set(1 / cfg.cols, 1 / cfg.rows)
      tex.anisotropy = aniso
      tex.needsUpdate = true
      const h = height / cfg.charH
      const w = h * cfg.fw / cfg.fh
      const geo = new THREE.PlaneGeometry(w, h)
      geo.translate(w * (0.5 - cfg.anchorX), h * (0.5 - cfg.feetY), 0)
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02, depthWrite: false, fog: false, depthTest: !this.onTop })
      this.mats.push(mat)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 10
      mesh.visible = name === 'walk'
      this.group.add(mesh)
      this.clips[name] = { mesh, tex, cfg }
    }
  }

  /** v45 내 아바타는 나무·풀·정자 바닥에 가려 잘리지 않게 늘 맨 앞에 그린다 */
  private onTop = false
  setOnTop(on: boolean) { this.onTop = on; for (const m of this.mats) { m.depthTest = !on; m.needsUpdate = true } }
  get clip() { return this.cur }
  /** 걷기 1주기 안의 위치(0~1) — 1인칭 머리 흔들림을 발걸음에 맞추는 데 사용 */
  /** 걷기 1주기 안에서 첫 발이 닿는 위치(0~1) */
  get contact() { return this.stepFrames[0] / this.clips.walk.cfg.frames }
  get phase() { return this.cur === 'walk' ? this.t / this.clips.walk.cfg.frames : 0 }
  setOpacity(o: number) {
    for (const m of this.mats) m.opacity = o
    this.blobMat.opacity = 0.5 * o
    this.group.visible = o > 0.01
  }

  /** v27.1 절벽에 붙으면 오르기 동작(그림이 없으면 걷기 그대로) */
  get canClimb() { return !!this.clips.climb }
  setClimb(on: boolean) {
    if (on && this.clips.climb && this.cur === 'walk') this.use('climb')
    else if (!on && this.cur === 'climb') this.use('walk')
  }

  private setFrame(i: number) {
    const c = this.clips[this.cur]!
    const col = i % c.cfg.cols, row = Math.floor(i / c.cfg.cols)
    c.tex.offset.set(col / c.cfg.cols, 1 - (row + 1) / c.cfg.rows)
    this.frame = i
  }

  private use(name: ClipName) {
    if (this.cur === name) return
    this.clips[this.cur]!.mesh.visible = false
    this.cur = name; this.clips[name]!.mesh.visible = true; this.t = 0; this.setFrame(0)
  }

  /** 합장 인사 1회 재생 → 끝나면 resolve */
  hapjang(front = false): Promise<void> {
    if (this.cur === 'climb') this.use('walk')
    this.use(front && this.clips.hapf ? 'hapf' : 'hapjang'); this.bowFired = false
    return new Promise(res => { this.hapjangDone = res })
  }

  /** 그 자리에 앉아 명상(앉은 뒤에는 마지막 몇 프레임을 천천히 오가며 숨 쉬는 느낌) */
  sit() { if (this.cur === 'sit' && this.sitDir > 0) return; this.use('sit'); this.sitDir = 1; this.sitHold = 0 }
  /** 일어서기(앉는 동작을 거꾸로) → 끝나면 걷기 자세로 */
  stand(): Promise<void> {
    if (this.cur !== 'sit') return Promise.resolve()
    this.sitDir = -1
    return new Promise(res => { this.standDone = res })
  }

  /** speed: 걸음 빠르기(1 = 영상 원래 속도). 화면 이동 속도와 같은 값을 넣어야 발이 미끄러지지 않는다 */
  update(dt: number, speed: number, air = false) {
    const c = this.clips[this.cur]!
    if (air && this.cur === 'walk') return
    if (this.cur === 'sit') {
      const N = c.cfg.frames, HOLD = c.cfg.hold ?? 5
      if (this.sitDir > 0) {
        if (this.t < N - 1) { this.t = Math.min(N - 1, this.t + dt * c.cfg.fps) }
        else {
          // 앉은 뒤: 마지막 HOLD 프레임을 느리게 왕복(초당 2.5프레임)
          this.sitHold += dt * (HOLD <= 2 ? 0.5 : 2.5)   // 장 수가 적으면 숨 쉬듯 느리게
          const k = this.sitHold % (HOLD * 2 - 2)
          this.t = N - 1 - (k < HOLD - 1 ? k : HOLD * 2 - 2 - k)
        }
      } else {
        this.t -= dt * c.cfg.fps * 1.5
        if (this.t <= 0) { this.sitDir = 0; this.use('walk'); const d = this.standDone; this.standDone = null; d?.(); return }
      }
      const f = Math.max(0, Math.min(N - 1, Math.floor(this.t)))
      if (f !== this.frame) this.setFrame(f)
      return
    }
    if (this.standF && this.clips.hapf && !this.hapjangDone) {
      if (this.cur === 'walk') this.use('hapf')
      if (this.cur === 'hapf') { if (this.frame !== 0) this.setFrame(0); this.t = 0; return }
    }
    if (this.cur === 'hapjang' || this.cur === 'hapf') {
      this.t += dt * c.cfg.fps * 1.35
      const f = Math.floor(this.t)
      if (f >= c.cfg.frames) { this.use('walk'); const d = this.hapjangDone; this.hapjangDone = null; d?.(); return }
      if (!this.bowFired && f >= Math.floor(c.cfg.frames * 0.45)) { this.bowFired = true; this.onBow?.() }
      if (f !== this.frame) this.setFrame(f)
      return
    }
    if (speed < 0.02) { if (this.frame !== 0) this.setFrame(0); this.t = 0; return }
    const prev = this.frame
    this.t = (this.t + dt * c.cfg.fps * speed) % c.cfg.frames
    const f = Math.floor(this.t)
    if (f !== prev) {
      for (const s of this.stepFrames) {
        const crossed = prev < f ? (prev < s && f >= s) : (prev < s || f >= s)
        if (crossed) this.onStep?.()
      }
      this.setFrame(f)
    }
  }

  /** v10 점프: 그림만 위로 띄우고(그림자는 땅에), 다리를 벌린 걸음 한 장면으로 멈춘다 */
  setAir(lift: number) {
    for (const c of Object.values(this.clips)) c.mesh.position.y = lift
    const air = this.clips.walk.cfg.air ?? 9
    if (lift > 0.01 && this.cur === 'walk') { if (this.frame !== air) this.setFrame(air); this.t = air }
    const s = 1 - Math.min(0.45, lift * 0.5); this.group.children[this.group.children.length - 1].scale.set(s, s, s)
  }

  setAniso(a: number) { for (const c of Object.values(this.clips)) { c.tex.anisotropy = a; c.tex.needsUpdate = true } }
}

let _blob: THREE.Texture | null = null
export function blobTexture(): THREE.Texture {
  if (_blob) return _blob
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d')!
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62)
  gr.addColorStop(0, 'rgba(30,40,25,0.85)'); gr.addColorStop(0.5, 'rgba(30,40,25,0.35)'); gr.addColorStop(1, 'rgba(30,40,25,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  _blob = new THREE.CanvasTexture(cv)
  return _blob
}
