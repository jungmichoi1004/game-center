// v31 개발 6단계 「다양한 이동 장면」(원본 지시서 §8): 조작은 그대로 두고, 세계마다 길을 건너는 방법만 달라진다.
// · 뗏목(제3세계 기억의 호수): 선착장에서 뗏목에 앉으면 호수를 천천히 저절로 건넌다
// · 학 타기(제10세계 불사의 문): 구름 골짜기 앞에 학이 내려앉고, 등에 앉아 하늘을 건넌 뒤 학은 날아간다
// · 등불 동굴(제5세계 무명의 동굴): 수행자 손에 따뜻한 등불 빛이 흔들린다
// · 회랑(제9세계 지혜의 성): 경내 숲길이 기둥과 지붕이 이어진 긴 회랑이 된다
// · 연꽃 발판(제8세계)은 징검돌과 같은 자리 계산을 쓰고 world.ts 에서 연잎 모양으로 그린다
// 그림은 캔버스로 직접 그린다(새 그림 파일 없음). 탈것마다 그리기 1~2회.
import * as THREE from 'three'
import { PATH, RIVER, BRIDGE, RAFT_TOP, toWorld, heightAt, walkY, ribbon, frame, rideAt } from './track'

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
function texOf(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t }

/** 뒤에서 본 학(날개 a: 위 -0.5 · 아래 0.3) 256×200 */
function craneBackCanvas(a: number) {
  const c = canvas(256, 200), g = c.getContext('2d')!
  {
    const cx = 128, cy = 112
    for (const s of [-1, 1]) {
      // 넓은 날개: 어깨에서 끝으로 갈수록 가늘어지는 두툼한 깃 + 검은 끝깃 + 깃 결
      const tipX = cx + s * 122, tipY = cy - 18 + a * 70
      g.fillStyle = '#f7f4ec'
      g.beginPath(); g.moveTo(cx + s * 14, cy - 18)
      g.bezierCurveTo(cx + s * 50, cy - 46 + a * 30, cx + s * 92, tipY - 22, tipX, tipY)
      g.bezierCurveTo(cx + s * 100, tipY + 30, cx + s * 58, cy + 26 + a * 18, cx + s * 12, cy + 14)
      g.closePath(); g.fill()
      g.strokeStyle = 'rgba(150,140,120,.55)'; g.lineWidth = 2; g.stroke()
      g.strokeStyle = 'rgba(170,160,140,.5)'; g.lineWidth = 1.4
      for (let k = 1; k <= 4; k++) { const t = k / 5; g.beginPath(); g.moveTo(cx + s * (16 + 70 * t), cy - 10 + a * 40 * t); g.lineTo(cx + s * (22 + 78 * t), cy + 18 + a * 30 * t); g.stroke() }
      g.fillStyle = '#25211e'
      g.beginPath(); g.moveTo(tipX, tipY); g.bezierCurveTo(tipX - s * 10, tipY + 22, tipX - s * 30, tipY + 30, tipX - s * 44, tipY + 26 - a * 8)
      g.lineTo(tipX - s * 40, tipY + 6 - a * 10); g.closePath(); g.fill()
    }
    // 몸(뒤에서 본 둥근 등) · 검은 꼬리깃 · 앞으로 뻗은 목과 붉은 정수리
    g.fillStyle = '#fcfaf4'; g.beginPath(); g.ellipse(cx, cy, 30, 24, 0, 0, Math.PI * 2); g.fill()
    g.strokeStyle = 'rgba(150,140,120,.5)'; g.lineWidth = 2; g.stroke()
    g.fillStyle = '#2a2522'; g.beginPath(); g.ellipse(cx, cy + 24, 18, 10, 0, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#2a2522'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy - 18); g.lineTo(cx, cy - 46); g.stroke()
    g.fillStyle = '#fcfaf4'; g.beginPath(); g.arc(cx, cy - 52, 8, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#d23a2e'; g.beginPath(); g.arc(cx, cy - 57, 4, 0, Math.PI * 2); g.fill()
  }
  return c
}
/** 뗏목 널판(통나무 여러 개를 묶은 모양) */
function raftCanvas() {
  const c = canvas(256, 256), g = c.getContext('2d')!
  for (let i = 0; i < 7; i++) {
    const x = i * 36 + 4, grd = g.createLinearGradient(x, 0, x + 34, 0)
    grd.addColorStop(0, '#5d4027'); grd.addColorStop(0.35, '#a37a4f'); grd.addColorStop(0.7, '#8a6440'); grd.addColorStop(1, '#4a321e')
    g.fillStyle = grd; g.fillRect(x, 0, 34, 256)
    g.strokeStyle = 'rgba(60,40,20,.35)'; g.lineWidth = 1
    for (let k = 0; k < 5; k++) { g.beginPath(); const y = 20 + k * 52 + (i * 13) % 20; g.moveTo(x + 6, y); g.quadraticCurveTo(x + 17, y + 6, x + 28, y); g.stroke() }
  }
  g.fillStyle = '#d8c39a'
  for (const y of [40, 216]) g.fillRect(0, y, 256, 10)    // 묶은 새끼줄
  return c
}
/** 기와 지붕 밑면·기둥 색(단청 느낌을 아주 단순하게) */
function roofCanvas() {
  const c = canvas(64, 256), g = c.getContext('2d')!
  g.fillStyle = '#3b4a44'; g.fillRect(0, 0, 64, 256)
  for (let y = 0; y < 256; y += 16) { g.fillStyle = y % 32 ? '#2e3b36' : '#4c5d55'; g.fillRect(0, y, 64, 8) }
  g.fillStyle = '#2f6d5e'; g.fillRect(0, 0, 6, 256); g.fillRect(58, 0, 6, 256)
  return c
}

export class Rides {
  private raft: THREE.Mesh | null = null
  private crane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null
  private craneTex: THREE.Texture[] = []
  private craneAway = -1
  private lamp: THREE.Sprite
  /** 이번 탈것을 처음 탄 순간(소리·안내용) */
  onBoard?: (k: 'raft' | 'crane') => void
  onLand?: (k: 'raft' | 'crane') => void
  private was: 'raft' | 'crane' | null = null

  constructor(private scene: THREE.Scene, glowTex: THREE.Texture, _tier: string) {
    if (PATH.crossing === 'raft') {
      const t = texOf(raftCanvas())
      const geo = new THREE.BoxGeometry(1.9, 0.22, 2.6)
      this.raft = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t }))
      this.raft.renderOrder = 7
      scene.add(this.raft)
    }
    if (PATH.crossing === 'crane') {
      this.craneTex = [texOf(craneBackCanvas(-0.5)), texOf(craneBackCanvas(0.3))]   // 날갯짓 두 장(그림을 바꿔 끼움)
      // 판 하나(수행자처럼 카메라 쪽을 향함). 수행자 바로 앞(조금 멀리)에 두어 등에 앉은 것처럼 보이게
      const geo = new THREE.PlaneGeometry(3.8, 2.97); geo.translate(0, 2.97 * (0.5 - 0.42), 0)
      this.crane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.craneTex[1], transparent: true, alphaTest: 0.35, fog: false, side: THREE.DoubleSide }))
      this.crane.renderOrder = 9   // 안개(6)보다 뒤에 그려야 가려지지 않는다 · 수행자(10)보다는 먼저
      scene.add(this.crane)
    }
    {
      this.lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffc36b', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
      this.lamp.scale.set(1.6, 1.6, 1); this.lamp.renderOrder = 10; this.lamp.visible = false
      scene.add(this.lamp)
    }
    if (PATH.corridor) this.buildCorridor(PATH.corridor[0], PATH.corridor[1])
  }

  /** 회랑: 양옆 붉은 기둥(한 묶음) + 지붕 밑면 띠(한 장) */
  private buildCorridor(d0: number, d1: number) {
    const gap = 2.3, n = Math.floor((d1 - d0) / gap) + 1
    const pil = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.16, 1, 8), new THREE.MeshBasicMaterial({ color: '#8c3a2a' }), n * 2)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3()
    let k = 0
    for (let i = 0; i < n; i++) {
      const d = d0 + i * gap, y0 = heightAt(d)
      for (const sx of [-1, 1]) {
        const p = toWorld(d, sx * 2.55)
        m4.compose(v.set(p.X, y0 + 2.1, p.Z), q, s.set(1, 4.2, 1)); pil.setMatrixAt(k++, m4)
      }
    }
    pil.count = k
    const roofT = texOf(roofCanvas()); roofT.wrapT = THREE.RepeatWrapping; roofT.repeat.set(1, (d1 - d0) / 4)
    const roof = new THREE.Mesh(ribbon(d0 - 0.6, d1 + 0.6, -3.2, 3.2, (d: number) => 4.3 + 0 * d, 0.5),
      new THREE.MeshBasicMaterial({ map: roofT, side: THREE.DoubleSide }))
    // 들보(지붕 가장자리 아래 붉은 띠)
    const beam = new THREE.Mesh(ribbon(d0 - 0.6, d1 + 0.6, -2.75, 2.75, 4.2, 0.5), new THREE.MeshBasicMaterial({ color: '#7a3325', side: THREE.DoubleSide }))
    roof.renderOrder = 5; beam.renderOrder = 5
    this.scene.add(pil, roof, beam)
  }

  /** 매 장면: 수행자 자리(d, x, 땅 높이 y)에 맞춰 탈것을 둔다 */
  update(dt: number, time: number, d: number, x: number, player: THREE.Object3D, camYaw = 0) {
    if (this.crane) this.crane.rotation.y = camYaw
    const now = rideAt(d)
    if (now !== this.was) { if (now) this.onBoard?.(now); else if (this.was) this.onLand?.(this.was); this.was = now }
    if (this.raft) {
      // 뗏목은 호수 안에서만 움직인다: 타기 전에는 선착장에서 기다리고, 내린 뒤에는 건너편에 남는다
      const rd = Math.max(RIVER.d0 - 0.2, Math.min(RIVER.d1 + 0.2, d + 0.25))
      const p = toWorld(rd, now ? x : 0), f = frame(rd)
      this.raft.position.set(p.X, heightAt(rd) - RIVER.water + RAFT_TOP - 0.11 + Math.sin(time * 1.3) * 0.025, p.Z)
      this.raft.rotation.set(Math.sin(time * 0.9) * 0.02, -f.th, Math.sin(time * 1.1) * 0.025)
      this.raft.visible = Math.abs(rd - d) < 60
    }
    if (this.crane) {
      const fr = now === 'crane' ? Math.floor(time * 2.4) % 2 : this.craneAway >= 0 ? Math.floor(time * 3) % 2 : 1
      if (this.crane.material.map !== this.craneTex[fr]) { this.crane.material.map = this.craneTex[fr] }
      if (now === 'crane') {
        this.craneAway = -1
        const f = frame(d)
        this.crane.position.set(player.position.x + Math.sin(f.th) * 0.15, player.position.y - 0.08, player.position.z - Math.cos(f.th) * 0.15)
        this.crane.material.opacity = 1; this.crane.visible = true
      } else if (d >= BRIDGE.d1) {
        // 내려 준 뒤: 앞쪽 하늘로 날아가며 사라짐
        if (this.craneAway < 0) this.craneAway = 0
        this.craneAway += dt
        const e = Math.min(1, this.craneAway / 3.5), dd = BRIDGE.d1 + e * 16, p = toWorld(dd, 2 * e)
        this.crane.position.set(p.X, walkY(BRIDGE.d1) + e * 9, p.Z)
        this.crane.material.opacity = 1 - e; this.crane.visible = e < 1
      } else {
        // 기다리는 학: 골짜기 앞 길 위에 날개를 접은 듯 낮게
        this.craneAway = -1
        const p = toWorld(BRIDGE.d0 + 0.3, 0)
        this.crane.position.set(p.X, heightAt(BRIDGE.d0 + 0.3) + 0.15 + Math.sin(time * 1.6) * 0.06, p.Z)
        this.crane.material.opacity = 1; this.crane.visible = BRIDGE.d0 - d < 40
      }
    }
    if (this.lamp) this.lamp.visible = !!PATH.lantern || this.night
    if (this.lamp?.visible) {
      // 손에 든 등불: 몸 오른쪽 앞, 걸음에 따라 살짝 흔들림
      const p = toWorld(d + 0.35, x + 0.32)
      this.lamp.position.set(p.X, player.position.y + 0.85 + Math.sin(time * 3.1) * 0.03, p.Z)
      const fl = 0.82 + Math.sin(time * 9.3) * 0.06 + Math.sin(time * 4.7) * 0.05
      this.lamp.material.opacity = fl; this.lamp.scale.setScalar(1.5 + fl * 0.3)
    }
  }
  get riding() { return this.was }
  /** v31 밤이면 어느 세계든 손에 등불을 든다 */
  night = false
}
