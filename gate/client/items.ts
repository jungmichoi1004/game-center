// v13 여행 중 발견하는 아이템(원본 지시서 §12). 가끔 만나는 작은 행운처럼, 길가에 드문드문.
// 그림은 캔버스로 직접 그린다. 줍는 방법은 연꽃과 같다(그 위를 지나가기).
import * as THREE from 'three'
import { toWorld, walkY } from './track'

export type ItemKind = 'golden' | 'gem' | 'shield' | 'wind' | 'scroll'
export const ITEM_INFO: Record<ItemKind, { name: string; credit: number; text: string }> = {
  golden: { name: '황금 연꽃', credit: 3, text: '황금 연꽃을 찾았습니다 · 크레딧 +3' },
  gem:    { name: '청정의 보석', credit: 2, text: '맑게 빛나는 청정의 보석 · 크레딧 +2' },
  shield: { name: '마음의 방패', credit: 0, text: '마음의 방패 · 다음 바윗돌이나 나무는 저절로 넘습니다' },
  wind:   { name: '동행의 바람', credit: 0, text: '동행의 바람이 붑니다 · 잠시 발걸음이 가벼워집니다' },
  scroll: { name: '지혜의 두루마리', credit: 0, text: '지혜의 두루마리를 펼쳐 봅니다' },
}
/** 배치(연꽃 11·27·52·77·98·111·141·156·177·189 와 2m 넘게 떨어지게, 길 폭 안) */
export const ITEMS: { kind: ItemKind; d: number; x: number }[] = [
  { kind: 'wind', d: 14.5, x: -1.5 },     // 숲길 입구
  { kind: 'gem', d: 33, x: 1.9 },         // 벚꽃길 끝 길가
  { kind: 'shield', d: 61, x: 0.8 },      // 다리 건너, 통나무(65m) 앞
  { kind: 'golden', d: 94.5, x: 2.0 },    // 쉼터 정자 쪽 길가(조금 숨어 있음)
  { kind: 'scroll', d: 107, x: -1.4 },    // 일주문 가는 길
  { kind: 'golden', d: 172, x: 1.2 },     // 돌계단 위
  { kind: 'gem', d: 197, x: -5.6 },       // 석탑 마당 왼쪽 구석
]
/** 지혜의 두루마리에 적힌 짧은 가르침(차례로 한 줄씩) */
export const TEACHINGS = [
  '걸을 때는 걷는 줄 알고, 멈출 때는 멈추는 줄 압니다. 알아차림은 거기서 시작됩니다.',
  '서두르는 마음을 알아차리면, 이미 한 걸음 느려진 것입니다.',
  '숨이 들어오고 나가는 것을 세 번만 바라보세요. 마음이 제자리로 돌아옵니다.',
]

export function iconCanvas(kind: ItemKind) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128
  const g = cv.getContext('2d')!; const c = 64
  g.lineJoin = 'round'; g.lineCap = 'round'
  if (kind === 'golden') {
    for (let i = 0; i < 7; i++) {                              // 꽃잎 7장
      const a = -Math.PI / 2 + (i - 3) * 0.42
      const gr = g.createLinearGradient(c, 104, c + Math.cos(a) * 52, 104 + Math.sin(a) * 60)
      gr.addColorStop(0, '#b8862b'); gr.addColorStop(0.5, '#ffd76a'); gr.addColorStop(1, '#fff3c4')
      g.fillStyle = gr; g.strokeStyle = '#9a6d1e'; g.lineWidth = 2
      g.beginPath(); g.ellipse(c + Math.cos(a) * 26, 100 + Math.sin(a) * 30, 12, 32, a + Math.PI / 2, 0, Math.PI * 2); g.fill(); g.stroke()
    }
    g.fillStyle = '#ffeaa0'; g.beginPath(); g.ellipse(c, 102, 16, 8, 0, 0, Math.PI * 2); g.fill()
  } else if (kind === 'gem') {
    const gr = g.createLinearGradient(30, 20, 100, 110); gr.addColorStop(0, '#e9fffb'); gr.addColorStop(0.5, '#6fd3d0'); gr.addColorStop(1, '#2a7f9a')
    g.fillStyle = gr; g.strokeStyle = '#1f5f74'; g.lineWidth = 3
    g.beginPath(); g.moveTo(c, 14); g.lineTo(104, 50); g.lineTo(c, 116); g.lineTo(24, 50); g.closePath(); g.fill(); g.stroke()
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2
    g.beginPath(); g.moveTo(24, 50); g.lineTo(104, 50); g.moveTo(c, 14); g.lineTo(46, 50); g.lineTo(c, 116); g.moveTo(c, 14); g.lineTo(82, 50); g.lineTo(c, 116); g.stroke()
  } else if (kind === 'shield') {
    const gr = g.createRadialGradient(c - 10, 52, 6, c, c, 50); gr.addColorStop(0, '#fff1c8'); gr.addColorStop(0.6, '#e0a93c'); gr.addColorStop(1, '#8a5a1a')
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, 48, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#7a4d16'; g.lineWidth = 4; g.stroke()
    g.fillStyle = '#b8323a'; g.beginPath(); g.arc(c, c, 30, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#ffe9b0'; g.lineWidth = 3.5                 // 가운데 연꽃 무늬
    g.beginPath(); g.moveTo(c, 42); g.quadraticCurveTo(c + 12, 58, c, 80); g.quadraticCurveTo(c - 12, 58, c, 42); g.stroke()
    g.beginPath(); g.moveTo(c - 4, 78); g.quadraticCurveTo(c - 22, 66, c - 20, 54); g.moveTo(c + 4, 78); g.quadraticCurveTo(c + 22, 66, c + 20, 54); g.stroke()
  } else if (kind === 'wind') {
    g.strokeStyle = 'rgba(235,255,240,0.95)'; g.lineWidth = 7
    for (const [y, r, s] of [[46, 22, 1], [70, 30, -1], [92, 18, 1]] as const) {
      g.beginPath(); g.moveTo(14, y); g.lineTo(c + 10, y)
      g.arc(c + 10, y - s * r * 0.5, r * 0.5, Math.PI / 2 * s, -Math.PI / 2 * s, s > 0); g.stroke()
    }
    g.fillStyle = '#8fd18a'
    for (const [x, y, a] of [[30, 32, -0.6], [96, 98, 0.8], [40, 108, 0.3]] as const) { g.beginPath(); g.ellipse(x, y, 9, 4.5, a, 0, Math.PI * 2); g.fill() }
  } else {
    g.fillStyle = '#efe0bc'; g.strokeStyle = '#8b6b3e'; g.lineWidth = 3
    g.fillRect(30, 30, 68, 70); g.strokeRect(30, 30, 68, 70)
    for (const y of [24, 100]) { g.fillStyle = '#7a4a24'; g.fillRect(22, y, 84, 10) }
    g.strokeStyle = '#6b5a44'; g.lineWidth = 2
    for (let y = 44; y < 92; y += 10) { g.beginPath(); g.moveTo(40, y); g.lineTo(88, y); g.stroke() }
    g.fillStyle = '#c0392b'; g.fillRect(58, 30, 12, 70)
  }
  return cv
}

interface It { kind: ItemKind; d: number; x: number; g: THREE.Group; icon: THREE.Sprite; glow: THREE.Sprite; state: 0 | 1 | 2; f: number }

export class Items {
  private list: It[] = []
  /** 이번 여정에서 주운 것 */
  got: Record<ItemKind, number> = { golden: 0, gem: 0, shield: 0, wind: 0, scroll: 0 }
  onPick?: (k: ItemKind) => void

  constructor(scene: THREE.Scene, glowTex: THREE.Texture) {
    const tex = {} as Record<ItemKind, THREE.Texture>
    for (const it of ITEMS) {
      if (!tex[it.kind]) { const t = new THREE.CanvasTexture(iconCanvas(it.kind)); t.colorSpace = THREE.SRGBColorSpace; tex[it.kind] = t }
      const g = new THREE.Group()
      const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[it.kind], transparent: true, depthWrite: false }))
      icon.center.set(0.5, 0); icon.scale.set(0.5, 0.5, 1)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
        color: it.kind === 'gem' ? '#bff6ff' : it.kind === 'wind' ? '#d9ffe0' : '#fff0c0' }))
      glow.scale.set(1.2, 1.2, 1); glow.position.y = 0.22
      g.add(glow, icon); const p = toWorld(it.d, it.x); g.position.set(p.X, walkY(it.d), p.Z); g.renderOrder = 9
      scene.add(g)
      this.list.push({ ...it, g, icon, glow, state: 0, f: 0 })
    }
  }
  reset() {
    this.got = { golden: 0, gem: 0, shield: 0, wind: 0, scroll: 0 }
    for (const i of this.list) { i.state = 0; i.f = 0; i.g.visible = true; i.icon.material.opacity = 1; i.glow.material.opacity = 1; i.glow.scale.setScalar(1.2) }
  }
  /** 이번 여정 크레딧(아이템 몫) */
  get credits() { return (Object.keys(this.got) as ItemKind[]).reduce((s, k) => s + this.got[k] * ITEM_INFO[k].credit, 0) }

  update(dt: number, time: number, d: number, x: number, air: number) {
    for (const i of this.list) {
      if (i.state === 2) continue
      const rel = i.d - d
      i.g.visible = rel > -3 && rel < 40
      if (!i.g.visible) continue
      if (i.state === 0) {
        i.icon.position.y = 0.14 + Math.sin(time * 2 + i.d) * 0.06
        i.icon.material.rotation = Math.sin(time * 1.4 + i.d) * 0.12
        i.glow.material.opacity = 0.7 + Math.sin(time * 3 + i.d) * 0.2
        if (Math.abs(rel) < 0.6 && Math.abs(i.x - x) < 0.7 && air < 0.9) { i.state = 1; this.got[i.kind]++; this.onPick?.(i.kind) }
      } else {
        i.f += dt / 0.8
        i.icon.position.y = 0.14 + i.f * 0.9; i.icon.material.opacity = Math.max(0, 1 - i.f)
        i.glow.scale.setScalar(1.2 + i.f * 1.6); i.glow.material.opacity = Math.max(0, 1 - i.f)
        if (i.f >= 1) { i.state = 2; i.g.visible = false }
      }
    }
  }
  /** 테스트용 */
  where(kind: ItemKind) { return this.list.filter(i => i.kind === kind && i.state === 0).map(i => ({ d: i.d, x: i.x })) }
}
