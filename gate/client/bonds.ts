// v32 인연 기록(원본 지시서 §16 인연 맺기, §43 인연의 나무)
//  · 서버가 있으면 서버(/api/bonds …)가 기록을 가진다. 서버가 없는 미리보기 주소에서는 이 기기(localStorage)에 미리보기 길벗과의 인연만 적는다
//  · 접속 상태는 서로 「길 위에 있음 보이기」를 켠 인연끼리만 보인다(상호 동의)
import { serverOn, api, getMe } from './net'

export interface Bond {
  id: string; name: string; char: string; since: number
  walkS: number; learns: number; meditates: number; helps: number; giftsIn: number; giftsOut: number
  tids: string[]
  /** 서로 보이기를 켰을 때만: 지금 걷는 세계 번호(0 = 숨은 세계), 아니면 null */
  online: number | null
  /** 미리보기 길벗(이 기기에서만) */
  demo?: boolean; tag?: string
}
export interface Blocked { id: string; name: string; at: number }
export interface BondsView { bonds: Bond[]; blocked: Blocked[]; share: boolean; alias: string | null }

const LKEY = 'gow.bonds.local', AKEY = 'gow.alias'
const empty = (): BondsView => ({ bonds: [], blocked: [], share: false, alias: null })
const loadL = (): BondsView => { try { return { ...empty(), ...JSON.parse(localStorage.getItem(LKEY) || '{}') } } catch { return empty() } }
const saveL = (v: BondsView) => { try { localStorage.setItem(LKEY, JSON.stringify(v)) } catch { /* */ } }
let cache: BondsView | null = null
const listeners: (() => void)[] = []
export const onBonds = (f: () => void) => { listeners.push(f) }
const changed = () => { for (const f of listeners) f() }

/** 서버가 없을 때(미리보기)만 이 기기 기록을 쓴다 */
export const localMode = () => !serverOn

export async function loadBonds(): Promise<BondsView> {
  if (localMode()) { cache = loadL(); cache.alias = myAlias() || null; return cache }
  const r = await api('GET', '/bonds')
  if (r?.ok) {
    cache = { bonds: (r.bonds as any[]).map(b => ({ ...b, id: String(b.id) })), blocked: (r.blocked as any[]).map(b => ({ ...b, id: String(b.id) })), share: !!r.share, alias: r.alias ?? null }
    if (cache.alias) localStorage.setItem(AKEY, cache.alias)
  }
  return cache ?? empty()
}
export const cachedBonds = () => cache?.bonds ?? (localMode() ? loadL().bonds : [])

/** 손님 이름(인연 목록에 보임). 회원은 원브레인월드 별명 */
export function myAlias(): string { return getMe()?.member ? getMe()!.nickname ?? '' : (localStorage.getItem(AKEY) || localStorage.getItem('gow.racename') || '') }
export function cleanName(s: string) { return s.normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 8) }
export async function setAlias(name: string) {
  const n = cleanName(name); if (!n) return
  localStorage.setItem(AKEY, n)
  if (!localMode()) await api('POST', '/share', { name: n })
}
export async function setShare(on: boolean) {
  if (localMode()) { const v = loadL(); v.share = on; saveL(v); cache = v; return }
  await api('POST', '/share', { on }); if (cache) cache.share = on
}

/** 미리보기 길벗과 인연 맺기(이 기기) */
export function addDemoBond(tag: string, name: string, char: string) {
  const v = loadL()
  if (v.bonds.some(b => b.tag === tag)) return
  v.bonds.unshift({ id: 'd' + tag, tag, name, char, since: Date.now(), walkS: 0, learns: 0, meditates: 0, helps: 0, giftsIn: 0, giftsOut: 0, tids: [], online: null, demo: true })
  saveL(v); cache = v; changed()
}
export const demoBonded = (tag: string) => loadL().bonds.some(b => b.tag === tag)

export async function endBond(id: string) {
  if (localMode()) { const v = loadL(); v.bonds = v.bonds.filter(b => b.id !== id); saveL(v); cache = v; changed(); return true }
  const r = await api('POST', `/bonds/${encodeURIComponent(id)}/end`, {})
  if (r?.ok) { if (cache) cache.bonds = cache.bonds.filter(b => b.id !== id); changed() }
  return !!r?.ok
}
/** 차단: 길에서 본 사람(tag) 또는 인연(bond id) */
export async function block(t: { tag?: string; bond?: string; name: string }) {
  if (localMode()) {
    const v = loadL()
    const b = t.bond ? v.bonds.find(x => x.id === t.bond) : v.bonds.find(x => x.tag === t.tag)
    v.bonds = v.bonds.filter(x => x !== b)
    v.blocked.unshift({ id: t.tag ?? b?.tag ?? t.bond ?? '', name: t.name, at: Date.now() })
    saveL(v); cache = v; changed(); return true
  }
  const r = await api('POST', '/block', t.tag ? { tag: t.tag } : { bond: +(t.bond ?? 0) })
  if (r?.ok) { await loadBonds(); changed() }
  return !!r?.ok
}
export async function unblock(id: string) {
  if (localMode()) { const v = loadL(); v.blocked = v.blocked.filter(b => b.id !== id); saveL(v); cache = v; changed(); return }
  await api('POST', '/unblock', { id: +id }); await loadBonds(); changed()
}
export const isBlockedLocal = (tag: string) => localMode() && loadL().blocked.some(b => b.id === tag)

/** 인연과 함께한 일(나무가 자란다). 인연이 아니면 서버가 아무것도 적지 않는다 */
export function bondEvent(tag: string, kind: 'walk' | 'learn' | 'meditate' | 'help', o: { n?: number; t?: string } = {}) {
  if (localMode()) {
    const v = loadL(), b = v.bonds.find(x => x.tag === tag); if (!b) return
    if (kind === 'walk') b.walkS += Math.round(o.n ?? 0)
    else if (kind === 'learn' && o.t && !b.tids.includes(o.t)) { b.tids.push(o.t); b.learns = b.tids.length }
    else if (kind === 'meditate') b.meditates++
    else if (kind === 'help') b.helps++
    saveL(v); cache = v; changed(); return
  }
  void api('POST', '/bond/event', { tag, kind, ...o })
}
/** 선물 수(이 기기 미리보기) */
export function demoGift(bondId: string) { const v = loadL(), b = v.bonds.find(x => x.id === bondId); if (b) { b.giftsOut++; saveL(v); cache = v; changed() } }

// ── 인연의 나무: 잎 = 인연, 꽃 = 함께 공부한 가르침, 크기 = 함께 걸은 시간 + 명상 + 도움 + 선물 ──
export function treeOf(bonds: Bond[]) {
  const leaves = bonds.length
  const flowers = bonds.reduce((a, b) => a + b.learns, 0)
  const growth = bonds.reduce((a, b) => a + b.walkS / 60 + b.meditates * 2 + b.helps * 3 + b.giftsIn + b.giftsOut, 0)
  // 자람 단계 0~5(어린 싹 → 큰 나무). 처음 인연 하나로도 싹이 돋는다
  const stage = leaves === 0 ? 0 : Math.min(5, 1 + Math.floor(Math.log2(1 + growth / 4)))
  return { leaves, flowers, growth: Math.round(growth), stage }
}
export const STAGE_NAME = ['씨앗', '새싹', '어린 나무', '자라는 나무', '우거진 나무', '큰 인연의 나무']
