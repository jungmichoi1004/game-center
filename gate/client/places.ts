// v31 개발 6단계 「숨겨진 장소」(원본 지시서 §11 숨겨진 암자 · §13 숨겨진 암자 발견 5C · §45 세계지도 발견한 장소)
// · 세계마다 길에서 조금 비켜선 숲속에 암자(또는 숨은 연못·석굴) 하나. 멀리서는 나무 사이로 지붕만 보인다
// · 찾는 법: 그 근처에서 길 가장자리(그쪽)까지 가서 그쪽을 바라보면 발견(흰 사슴이 그쪽을 바라보며 귀띔)
// · 처음 찾으면 크레딧 5(서버는 세계마다 한 번만 인정), 세계지도에 기록. 다시 와도 보이지만 보상은 없다
// 그림은 쉼터 정자 그림(pavilion)을 작게·멀리 세워 쓴다(새 그림 없음, 그리기 +1~2).
import * as THREE from 'three'
import { toWorld, groundAt, PATH_N, PATH } from './track'

export interface HiddenPlace { d: number; side: -1 | 1; name: string; line: string }
/** 세계 1~10의 숨은 곳(d = 길 위치, side = 왼쪽 -1 · 오른쪽 1) */
export const HIDDEN: HiddenPlace[] = [
  { d: 75, side: 1, name: '솔바람 암자', line: '대숲 뒤 작은 암자에서 솔바람 소리가 들립니다. 아무도 없지만 향이 피어 있습니다.' },
  { d: 96, side: 1, name: '물소리 토굴', line: '폭포 소리 뒤에 숨은 토굴. 물소리가 마음을 씻어 줍니다.' },
  { d: 92, side: 1, name: '물안개 섬 암자', line: '물안개 너머 작은 섬 암자. 오래된 기억처럼 고요합니다.' },
  { d: 60, side: 1, name: '모래 속 옛 절터', line: '모래에 반쯤 묻힌 옛 절터. 붙잡지 않아도 남는 것이 있습니다.' },
  { d: 95, side: -1, name: '수정 석굴', line: '벽마다 수정이 빛나는 석굴. 작은 등불 하나가 놓여 있습니다.' },
  { d: 100, side: -1, name: '구름 끝 암자', line: '구름이 걸린 벼랑 끝 암자. 모든 길이 여기서 이어집니다.' },
  { d: 52, side: 1, name: '눈 속 토굴', line: '눈 덮인 토굴 안에 따뜻한 등불. 깊은 고요가 머뭅니다.' },
  { d: 60, side: -1, name: '꽃 그늘 암자', line: '꽃 그늘 아래 작은 암자. 새와 나비가 먼저 와 있습니다.' },
  { d: 92, side: 1, name: '경판 서고', line: '돌담 뒤에 숨은 오래된 경판 서고. 배운 것을 되새기기 좋은 곳입니다.' },
  { d: 98, side: -1, name: '하늘 연못', line: '구름 위의 작은 연못. 맑은 물에 하늘이 그대로 담깁니다.' },
]
const KEY = 'gow.places'
type Rec = Record<string, { hermit?: string; monks?: string[] }>
const load = (): Rec => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } }
const save = (r: Rec) => { try { localStorage.setItem(KEY, JSON.stringify(r)) } catch { /* 무시 */ } }
/** 세계 n 의 숨은 곳을 찾은 날(없으면 null) */
export const foundAt = (n: number) => load()[n]?.hermit ?? null
export const foundCount = () => Object.values(load()).filter(r => r.hermit).length
/** 만난 특별한 스님·도인(세계별) */
export const metMonks = (n: number) => load()[n]?.monks ?? []
export function addMonk(n: number, name: string) {
  const r = load(); const e = r[n] ?? (r[n] = {}); const m = e.monks ?? (e.monks = [])
  if (!m.includes(name)) { m.push(name); save(r) }
}
function markFound(n: number) { const r = load(); (r[n] ??= {}).hermit = new Date().toISOString(); save(r) }

export class Places {
  readonly place: HiddenPlace
  private sp: THREE.Sprite
  private glow: THREE.Sprite
  private near = false
  private trail: import('./paths').Branch | null = null
  /** 이번 여정에서 찾았는가(서버에 보낼 표시) */
  foundNow = false
  /** 이번 여정에서 첫 발견 보상을 받았는가 */
  awarded = false
  onHint?: (p: HiddenPlace) => void
  onFound?: (p: HiddenPlace, first: boolean) => void
  constructor(scene: THREE.Scene, pavilion: HTMLImageElement, glowTex: THREE.Texture, readonly n = PATH_N) {
    this.place = HIDDEN[Math.max(0, Math.min(HIDDEN.length - 1, n - 1))]
    const t = new THREE.Texture(pavilion); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true
    this.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, alphaTest: 0.3 }))
    const asp = pavilion.naturalWidth / Math.max(1, pavilion.naturalHeight), h = 3.4
    this.sp.center.set(0.5, 0.02); this.sp.scale.set(h * asp, h, 1)
    // v41 숨은 오솔길이 있는 세계는 그 막다른 끝에 암자가 있다
    this.trail = PATH.branches?.find(b => b.kind === 'hidden' && b.dead) ?? null
    if (this.trail) this.place = { ...this.place, d: this.trail.d1 + 2.6, side: this.trail.off < 0 ? -1 : 1 }
    const p = this.trail ? toWorld(this.trail.d1 + 2.6, this.trail.off) : toWorld(this.place.d, this.place.side * 7.2)
    this.sp.position.set(p.X, groundAt(p.X, p.Z), p.Z); this.sp.renderOrder = 6
    // 처마 밑 등불 빛
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd28a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }))
    this.glow.scale.set(1.4, 1.4, 1); this.glow.position.copy(this.sp.position).add(new THREE.Vector3(0, 1.3, 0)); this.glow.renderOrder = 7
    scene.add(this.sp, this.glow)
  }
  reset() { this.near = false; this.foundNow = false; this.awarded = false }
  /** 매 장면: 수행자 자리(d, x, yaw)와 걸을 수 있는 옆 거리(lim) */
  update(time: number, d: number, x: number, yaw: number, lim: number, stage: number) {
    const P = this.place, rel = P.d - d
    this.sp.visible = this.glow.visible = stage === 1 && rel > -25 && rel < 60
    this.glow.material.opacity = 0.55 + Math.sin(time * 2.1) * 0.15
    if (stage !== 1) return
    if (!this.near && rel < 14 && rel > 3) { this.near = true; this.onHint?.(P) }
    // 그 근처(앞뒤 4.5m)에서 그쪽 길 가장자리에 서서 그쪽을 바라보면 발견
    const T = this.trail
    const hit = T ? d > T.d1 - 2.5 && Math.abs(x - T.off) < T.w + 0.8
      : Math.abs(rel) < 4.5 && x * P.side > lim - 0.6 && Math.sin(yaw) * P.side > 0.35
    if (!this.foundNow && hit) {
      this.foundNow = true
      const first = !foundAt(this.n)
      if (first) markFound(this.n)
      this.onFound?.(P, first)
    }
  }
}
