// 도인(일주문 문지기): 정면 영상 스프라이트. 평소엔 지팡이를 짚고 서 있다가,
// 수행자가 합장하면 지팡이를 팔에 걸고 합장 → 허리 굽혀 답례 → 일어나 합장한 채로 머문다.
// 판은 세로축만 카메라를 향해 돈다(어느 각도에서 다가와도 수행자를 바라봄).
import * as THREE from 'three'
import sprites from './sprites.json'
import { blobTexture } from './player'

/** v43 base: 아틀라스 안의 첫 칸(세계마다 다른 스승 그림 sageN.webp 은 한 칸짜리 정지 그림) */
type Cfg = typeof sprites.keeper_bow & { base?: number }
const SPEED = 1.15            // 영상보다 조금 빠르게(약 4.5초)

export class Keeper {
  group = new THREE.Group()
  private tex: THREE.Texture
  private mesh: THREE.Mesh
  private t = 0
  private frame = -1
  private state: 'idle' | 'bow' | 'held' = 'idle'
  private waiters: (() => void)[] = []
  /** 허리를 가장 깊이 굽힌 순간(종소리 맞추기용) */
  onDeepest: (() => void) | null = null
  private deepFired = false
  private cfg: Cfg
  private speed: number

  /** v17: 천왕문 큰스님도 같은 방식(그림 설정 cfg, 빠르기 speed만 다름) */
  constructor(image: HTMLImageElement, height: number, aniso: number, cfg: Cfg = sprites.keeper_bow, speed = SPEED) {
    this.cfg = cfg; this.speed = speed
    this.tex = new THREE.Texture(image)
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.tex.repeat.set(1 / cfg.cols, 1 / cfg.rows)
    this.tex.anisotropy = aniso
    this.tex.needsUpdate = true
    const h = height / cfg.charH, w = h * cfg.fw / cfg.fh
    const geo = new THREE.PlaneGeometry(w, h)
    geo.translate(w * (0.5 - cfg.anchorX), h * (0.5 - cfg.feetY), 0)
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.3 }))
    this.mesh.renderOrder = 8
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.5), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.5 }))
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; blob.renderOrder = 5
    this.group.add(blob, this.mesh)
    this.setFrame(0)
  }

  private setFrame(i: number) {
    const cfg = this.cfg
    if (i === this.frame) return
    const j = i + (cfg.base ?? 0), col = j % cfg.cols, row = Math.floor(j / cfg.cols)
    this.tex.offset.set(col / cfg.cols, 1 - (row + 1) / cfg.rows)
    this.frame = i
  }

  /** v28 가르침 스님이 나타나고 사라질 때 */
  setOpacity(o: number) {
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = o
    ;((this.group.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.5 * o
    this.group.visible = o > 0.01
  }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose() }
  get bowing() { return this.state === 'bow' }
  get greeted() { return this.state !== 'idle' }

  /** 답례 시작(이미 합장한 상태면 다시 하지 않음) */
  bow() { if (this.state === 'idle') { this.state = 'bow'; this.t = 0; this.deepFired = false } }
  /** 답례가 끝날 때까지 기다림(서 있기만 하는 중이면 바로 끝남) */
  done(): Promise<void> {
    if (this.state !== 'bow') return Promise.resolve()
    return new Promise(res => this.waiters.push(res))
  }
  reset() { this.state = 'idle'; this.t = 0; this.setFrame(0); const w = this.waiters; this.waiters = []; w.forEach(f => f()) }

  update(dt: number, cam: THREE.Vector3) {
    // 카메라 쪽으로 몸을 돌림(세로축만)
    const p = this.group.position
    this.mesh.rotation.y = Math.atan2(cam.x - p.x, cam.z - p.z)
    const cfg = this.cfg
    // v43 한 칸짜리 그림: 몸을 앞으로 살짝 숙였다 일으키는 것으로 답례(약 1.8초)
    if (cfg.frames <= 1) {
      if (this.state === 'bow') {
        this.t += dt / 1.8 * this.speed
        if (!this.deepFired && this.t >= 0.5) { this.deepFired = true; this.onDeepest?.() }
        if (this.t >= 1) { this.state = 'held'; this.mesh.rotation.x = 0; this.mesh.scale.y = 1; const w = this.waiters; this.waiters = []; w.forEach(fn => fn()); return }
        const k = Math.sin(Math.PI * this.t)
        this.mesh.rotation.order = 'YXZ'; this.mesh.rotation.x = -0.32 * k; this.mesh.scale.y = 1 - 0.05 * k
      }
      return
    }
    if (this.state === 'bow') {
      this.t += dt * cfg.fps * this.speed
      const f = Math.floor(this.t)
      if (!this.deepFired && f >= Math.round(cfg.frames * 0.6)) { this.deepFired = true; this.onDeepest?.() }
      if (f >= cfg.frames - 1) {
        this.state = 'held'; this.setFrame(cfg.frames - 1)
        const w = this.waiters; this.waiters = []; w.forEach(fn => fn())
        return
      }
      this.setFrame(f)
    }
  }
}
