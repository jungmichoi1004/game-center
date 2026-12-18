// v41 마을 사람과 부탁: 세계마다 마을·장터·연못·절·들판에 사람들이 있고, 몇 사람은 잃어버린 물건을 찾아 달라고 부탁한다.
// 다가가면 부탁을 듣고(화면을 가리지 않는 짧은 말), 물건을 찾아 가져다주면 크레딧. 가끔 귀한 손님(떠돌이 악사)이 나타나 선물을 준다.
// 그림: ChatGPT 마을 사람 시트(npc.webp 4x2: 0 할머니 · 1 나무꾼 · 2 상인 · 3 어부 · 4 선비 · 5 약초꾼 · 6 악사 · 7 노스님),
//       잃어버린 물건 시트(lost.webp 4x2: 0 목탁 · 1 염주 · 2 고무신 · 3 약초 · 4 부채 · 5 피리 · 6 붓 · 7 방패연)
import * as THREE from 'three'
import type { Land, Poi, Bld } from './land'
import { inPond, bldAt } from './land'
import { toWorldXZ, ROOM_DY } from './room'

import { castOf } from './cast'
interface Who { cell: number; name: string; h: number; kinds: string[]; greet: string; lost: number[] }
const ITEMS = ['목탁', '염주', '고무신 한 짝', '약초 다발', '한지 부채', '대나무 피리', '붓과 먹', '방패연']
export const ASK_CREDIT = 3, GUEST_CREDIT = 3

export interface Npc { who: Who; X: number; Z: number; y: number; sp: THREE.Sprite; poi: string; ask: number | null; state: 0 | 1 | 2 | 3; item?: { X: number; Z: number; y: number; room: Bld | null; sp: THREE.Sprite; where: string }; guest?: boolean }

function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }
/** 받침에 맞는 조사(을/를, 은/는) */
const jo = (w: string, a: string, b: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b) }
const dayKey = () => new Date().toISOString().slice(0, 10)

export class Npcs {
  list: Npc[] = []
  private key: string
  private said = new Map<Npc, number>()
  onSay: ((who: string, text: string) => void) | null = null
  onReward: ((credit: number, text: string) => void) | null = null
  constructor(scene: THREE.Scene, lost: THREE.Texture, land: Land, n: number, groundAt: (X: number, Z: number) => number) {
    const WHO: Who[] = castOf(n).map((c, i) => ({ ...c, cell: i }))
    this.key = `gow.ask.${n}`
    const done = new Set<string>(JSON.parse(localStorage.getItem(this.key) || '[]'))
    const cell = (atlas: THREE.Texture, k: number) => { const t = atlas.clone(); t.needsUpdate = true; t.repeat.set(1 / 4, 1 / 2); t.offset.set((k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 2); return t }
    const R = rng(n * 104729 + 3)
    const spot = (p: Poi, r0: number, r1: number) => {
      for (let i = 0; i < 30; i++) {
        const a = R() * Math.PI * 2, r = r0 + R() * (r1 - r0), X = p.X + Math.cos(a) * r, Z = p.Z + Math.sin(a) * r
        if (!inPond(X, Z) && !bldAt(X, Z, 1.5)) return { X, Z }
      }
      return { X: p.X, Z: p.Z }
    }
    const used = new Set<number>()
    let asks = 0
    // 사람마다 한 곳씩: 맞는 곳이 없으면 아무 빈 곳(손님 7번 빼고 7명 모두 나온다)
    const placed: [Who, Poi][] = []
    for (const p of land.pois) {
      const who = WHO.find((w, i) => i < 7 && !used.has(i) && w.kinds.includes(p.kind))
      if (who) { used.add(who.cell); placed.push([who, p]) }
    }
    const freeP = land.pois.filter(p => !placed.some(([, q]) => q === p))
    for (const w of WHO) if (w.cell < 7 && !used.has(w.cell) && freeP.length) { used.add(w.cell); placed.push([w, freeP.splice(Math.floor(R() * freeP.length), 1)[0]]) }
    for (const [who, p] of placed) {
      const q = spot(p, 2, Math.max(4, p.r * 0.6)), y = groundAt(q.X, q.Z)
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1 }))
      sp.scale.set(who.h * 0.4, who.h, 1); sp.center.set(0.5, 0.02); sp.position.set(q.X, y, q.Z); sp.visible = false; sp.renderOrder = 4
      scene.add(sp)
      const npc: Npc = { who, X: q.X, Z: q.Z, y, sp, poi: p.name, ask: null, state: 0 }
      // 부탁: 세계마다 앞에서부터 셋까지(물건은 다른 곳 — 건물 안이나 먼 곳)
      const ask = who.lost
      if (ask.length && asks < 3 && who.cell >= 2) {
        asks++
        const k = ask[n % ask.length], id = `ask${who.cell}`
        npc.ask = k; npc.state = done.has(id) ? 3 : 0
        const others = land.pois.filter(o => o !== p && Math.hypot(o.X - p.X, o.Z - p.Z) > 40)
        const inside = land.blds.filter(b => b.enter && b.poi !== p.id)
        let item: Npc['item']
        if (inside.length && R() < 0.5) {
          const b = inside[Math.floor(R() * inside.length)], w = toWorldXZ(b, (R() - 0.5) * (b.w - 3), (R() - 0.5) * (b.dp - 3))
          item = { X: w.X, Z: w.Z, y: groundAt(b.X, b.Z) + ROOM_DY, room: b, where: b.name || '집 안', sp: null! }
        } else {
          const o = others[Math.floor(R() * others.length)] ?? p, s = spot(o, 3, o.r + 5)
          item = { X: s.X, Z: s.Z, y: groundAt(s.X, s.Z), room: null, where: o.name, sp: null! }
        }
        item.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cell(lost, k), transparent: true, alphaTest: 0.1, fog: !item.room }))
        item.sp.scale.set(0.7, 0.7, 1); item.sp.center.set(0.5, 0.02); item.sp.position.set(item.X, item.y, item.Z); item.sp.visible = false; item.sp.renderOrder = 4
        scene.add(item.sp)
        npc.item = item
      }
      this.list.push(npc)
    }
    // 귀한 손님: 하루에 한 번, 어느 곳에 떠돌이 악사가 와 있다(만나면 선물)
    const gp = land.pois[(n * 7 + new Date().getDate()) % land.pois.length]
    if (gp) {
      const q = spot(gp, 3, gp.r + 3), y = groundAt(q.X, q.Z)
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1 }))
      sp.scale.set(WHO[7].h * 0.4, WHO[7].h, 1); sp.center.set(0.5, 0.02); sp.position.set(q.X, y, q.Z); sp.visible = false; sp.renderOrder = 4
      scene.add(sp)
      this.list.push({ who: WHO[7], X: q.X, Z: q.Z, y, sp, poi: gp.name, ask: null, state: localStorage.getItem(`gow.guest.${n}`) === dayKey() ? 3 : 0, guest: true })
    }
  }
  private art = false
  /** 세계 그림(landN.webp)이 오면 사람마다 제 칸을 붙인다 */
  setArt(tex: THREE.Texture, uv: number[][]) {
    for (const p of this.list) {
      const u = uv[p.who.cell]; if (!u) continue
      const t = tex.clone(); t.needsUpdate = true
      t.repeat.set(u[2] - u[0], u[3] - u[1]); t.offset.set(u[0], u[1])
      ;(p.sp.material as THREE.SpriteMaterial).map = t; (p.sp.material as THREE.SpriteMaterial).needsUpdate = true
      p.sp.scale.set(p.who.h * u[4], p.who.h, 1)
    }
    this.art = true
  }
  private save() { localStorage.setItem(this.key, JSON.stringify(this.list.filter(p => p.ask !== null && p.state === 3).map(p => `ask${p.who.cell}`))) }
  /** 지도에 그릴 것: 부탁하는 사람(!), 찾는 중인 물건(?) */
  marks() {
    const out: { X: number; Z: number; t: string }[] = []
    for (const p of this.list) {
      if (p.guest) { if (p.state !== 3) out.push({ X: p.X, Z: p.Z, t: '♪' }); continue }
      if (p.ask !== null && p.state === 0) out.push({ X: p.X, Z: p.Z, t: '!' })
      if (p.state === 1 && p.item) out.push({ X: p.item.X, Z: p.item.Z, t: '?' })
      if (p.state === 2) out.push({ X: p.X, Z: p.Z, t: '!' })
    }
    return out
  }
  update(time: number, P: THREE.Vector3, room: Bld | null) {
    for (const p of this.list) {
      const near = Math.hypot(p.X - P.x, p.Z - P.z)
      p.sp.visible = this.art && !room && near < 45
      if (p.item) {
        const it = p.item, here = it.room ? it.room === room : !room && Math.hypot(it.X - P.x, it.Z - P.z) < 35
        it.sp.visible = p.state === 1 && here
        if (it.sp.visible) {
          it.sp.position.y = it.y + 0.2 + Math.sin(time * 2.4) * 0.1
          if (Math.hypot(it.X - P.x, it.Z - P.z) < 1.3) {
            p.state = 2; this.onSay?.(p.who.name, `${jo(ITEMS[p.ask!], '을', '를')} 찾았어요 · ${p.poi}의 ${p.who.name}께 가져다드려요`)
          }
        }
      }
      if (room || near > 3.2) continue
      const last = this.said.get(p) ?? -99
      if (p.guest) {
        if (p.state !== 3) {
          p.state = 3; localStorage.setItem(`gow.guest.${this.key.split('.')[2]}`, dayKey())
          this.onReward?.(GUEST_CREDIT, `귀한 손님 ${p.who.name}을(를) 만났어요! ${p.who.greet} · 크레딧 +${GUEST_CREDIT}`)
        } else if (time - last > 25) { this.said.set(p, time); this.onSay?.(p.who.name, '오늘은 여기 들렀단다 · 내일은 다른 곳에 있을 거야') }
        continue
      }
      if (p.ask === null) { if (time - last > 30) { this.said.set(p, time); this.onSay?.(p.who.name, p.who.greet) } continue }
      if (p.state === 0) { p.state = 1; this.said.set(p, time); const kid = p.who.h < 1.2; this.onSay?.(p.who.name, `${jo(ITEMS[p.ask], '을', '를')} ${kid ? '잃어버렸어…' : '잃어버렸단다…'} 「${p.item?.where}」 ${p.item?.room ? '안' : '쪽'}에서 본 것 같은데, ${kid ? '같이 찾아 줄래?' : '찾아 주겠니?'}`) }
      else if (p.state === 1 && time - last > 25) { this.said.set(p, time); this.onSay?.(p.who.name, `${jo(ITEMS[p.ask], '은', '는')} 「${p.item?.where}」 ${p.item?.room ? '안' : '쪽'}에 있을 거야`) }
      else if (p.state === 2) { p.state = 3; this.save(); this.onReward?.(ASK_CREDIT, `${p.who.name}: ${p.who.h < 1.2 ? '와, 찾았다! 정말 고마워!' : '고맙구나! 정말 고마워'} · 크레딧 +${ASK_CREDIT}`) }
      else if (p.state === 3 && time - last > 40) { this.said.set(p, time); this.onSay?.(p.who.name, p.who.h < 1.2 ? '지난번엔 고마웠어!' : '지난번엔 고마웠단다') }
    }
  }
}
