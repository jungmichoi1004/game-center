// v30 지혜 경주의 순수 계산: 씨앗 난수 · 모두 같은 물음 차례 · 순위 · 미리보기 가상 참가자(시간만으로 자리가 정해짐 → 새로고침해도 그대로)
import type { RacePlayer, RaceRoom, RaceView } from './net'
import { CHARS } from './chars'

export const STOP = 114            // course.ts STOP_D 와 같다(서버 RACE.STOP_D 도)
export const COUNT_MS = 5000       // 출발 신호까지
export const LIMIT_MS = 15 * 60e3  // 이 시간이 지나면 경기 끝(아직 못 온 사람은 「완주 못함」)

export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
/** 모두에게 같은 차례로 섞기(씨앗이 같으면 같은 결과) */
export function seededOrder<T>(list: T[], seed: number): T[] {
  const r = rng(seed), out = list.slice()
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

/** 순위: 도착한 사람(빠른 순) → 달리는 사람(멀리 간 순, 관문 앞이면 물음 단계) → 끊긴 사람 → 나간 사람 */
export function ranked(ps: RacePlayer[]): RacePlayer[] {
  const key = (p: RacePlayer) => p.finishMs !== null && p.checked ? 0 : p.left ? 4 : p.gone ? 3 : p.finishMs !== null ? 2 : 1
  return ps.slice().sort((a, b) => key(a) - key(b) || (a.finishMs !== null && b.finishMs !== null ? a.finishMs - b.finishMs : 0) || b.d - a.d || a.slot - b.slot)
}
export const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }
export const timeKo = (ms: number) => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초` }
/** 출발 줄 자리(옆 위치) */
export const lane = (slot: number) => [-0.45, 0.45, -1.25, 1.25, -0.85, 0.85, 0, -1.6][slot % 8]

// ── 미리보기 경기방(서버 없는 주소): 가상 참가자 3명. 상태는 기기에 저장 → 새로고침해도 이어진다 ──
const DKEY = 'gow.race.demo'
const BOT_NAMES = ['바람', '솔잎', '냇물', '구름', '이슬']
interface DemoBot { id: string; name: string; char: string; slot: number; joinAt: number; v: number; obst: number; think1: number; wrong: boolean; think2: number; hints: number; ask: boolean }
interface DemoState { code: string; world: number; host: boolean; createdAt: number; startAt: number | null; seed: number; name: string; char: string; bots: DemoBot[]
  me: { d: number; x: number; clip: string; phase: string; finishMs: number | null; misses: number; hints: number; asks: number }; cheers: { id: number; from: string; name: string; at: number }[]; next: string | null; endAt: number | null; autoStart: number | null; tour?: string | null }

const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('') }
function makeBots(seed: number, myChar: string, t: number): DemoBot[] {
  const r = rng(seed)
  const chars = CHARS.map(c => c.id).filter(id => id !== myChar)
  const names = seededOrder(BOT_NAMES, seed)
  return [0, 1, 2].map(i => ({
    id: 'bot' + i, name: names[i], char: chars[Math.floor(r() * chars.length)] ?? 'monk', slot: i + 1, joinAt: t + 1200 + i * 1300,
    v: 1.7 + r() * 1.3, obst: 2000 + r() * 4000, think1: 7000 + r() * 14000, wrong: r() < 0.4, think2: 5000 + r() * 8000, hints: r() < 0.3 ? 1 : 0, ask: r() < 0.25,
  }))
}
function save(s: DemoState | null) { try { if (s) localStorage.setItem(DKEY, JSON.stringify(s)); else localStorage.removeItem(DKEY) } catch { /* */ } }
function load(): DemoState | null { try { return JSON.parse(localStorage.getItem(DKEY) || 'null') } catch { return null } }

/** 가상 참가자 한 명의 경기 e(ms, 출발 뒤) 때 모습 */
function botAt(b: DemoBot, e: number) {
  const ta = STOP / b.v * 1000 + b.obst, q0 = ta + 6000
  const fin = q0 + b.think1 + (b.wrong ? 15000 + b.think2 : 0)
  if (e < 0) return { d: 0, phase: 'run', clip: 'walk', finishMs: null as number | null, moving: false }
  if (e < ta) return { d: Math.min(STOP - 0.6, STOP * e / ta), phase: 'run', clip: 'walk', finishMs: null, moving: true }
  if (e >= fin) return { d: STOP + 1, phase: 'done', clip: 'hapjang', finishMs: Math.round(fin), moving: false }
  const sitting = b.wrong && e > q0 + b.think1 && e < q0 + b.think1 + 15000
  return { d: STOP - 0.3, phase: sitting ? 'sit' : b.ask && e < q0 + 8000 ? 'ask' : 'quiz', clip: sitting ? 'sit' : 'walk', finishMs: null, moving: false }
}

export class DemoRace {
  s: DemoState
  constructor(s: DemoState) { this.s = s }
  static saved(): DemoRace | null { const s = load(); return s ? new DemoRace(s) : null }
  /** v32 미리보기 공동 경주대회 조: 가상 참가자 3명과 10초 뒤 함께 출발(방장 없음) */
  static tour(world: number, name: string, char: string, id: string): DemoRace {
    const d = DemoRace.create(world, name, char, newCode()); d.s.tour = id; d.s.host = false; d.s.autoStart = Date.now() + 10000; save(d.s); return d
  }
  static create(world: number, name: string, char: string, code?: string): DemoRace {
    const t = Date.now(), seed = Math.floor(Math.random() * 2e9) + 1
    const s: DemoState = { code: code ?? newCode(), world, host: !code, createdAt: t, startAt: null, seed, name: name || '나', char, bots: makeBots(seed, char, t),
      me: { d: 0, x: 0, clip: 'walk', phase: 'lobby', finishMs: null, misses: 0, hints: 0, asks: 0 }, cheers: [], next: null, endAt: null, autoStart: code ? t + 7000 : null }
    // 코드로 들어간 경우: 가상 방장(첫 참가자)이 이미 있고, 잠시 뒤 출발을 누른다
    if (code) { s.bots[0].slot = 0; s.bots[0].joinAt = t - 1; s.bots.forEach((b, i) => { if (i) b.slot = i + 1 }) }
    save(s)
    return new DemoRace(s)
  }
  private now() { return Date.now() }
  view(): RaceView {
    const s = this.s, t = this.now()
    if (s.autoStart && !s.startAt && t >= s.autoStart) { s.startAt = s.autoStart + COUNT_MS; s.autoStart = null; s.me.phase = 'run'; save(s) }
    const e = s.startAt ? t - s.startAt : -1
    const mySlot = s.host ? 0 : 1
    const bots = s.bots.filter(b => t >= b.joinAt)
    const players: RacePlayer[] = bots.map(b => {
      const a = s.startAt ? botAt(b, e) : { d: 0, phase: 'lobby', clip: 'walk', finishMs: null, moving: false }
      const done = a.finishMs !== null
      return { id: b.id, slot: b.slot, name: b.name, char: b.char, d: a.d, x: lane(b.slot), clip: a.clip, phase: a.phase, finishMs: a.finishMs, misses: done && b.wrong ? 1 : 0, hints: done ? b.hints : 0, asks: done && b.ask ? 1 : 0, checked: true, gone: false, left: false, host: !s.host && b.slot === 0, age: 0 }
    })
    players.push({ id: 'me', slot: mySlot, name: s.name, char: s.char, d: s.me.d, x: s.me.x, clip: s.me.clip, phase: s.me.phase, finishMs: s.me.finishMs, misses: s.me.misses, hints: s.me.hints, asks: s.me.asks, checked: true, gone: false, left: false, host: s.host, age: 0 })
    players.sort((a, b) => a.slot - b.slot)
    // 가상 참가자의 응원: 먼저 도착한 참가자가 3초 뒤 한 번
    for (const b of bots) {
      const a = s.startAt ? botAt(b, e) : null
      if (a?.finishMs != null && s.me.finishMs === null && e > a.finishMs + 3000 && !s.cheers.some(c => c.from === b.id)) { s.cheers.push({ id: s.cheers.length + 1, from: b.id, name: b.name, at: t }); save(s) }
    }
    let state: RaceRoom['state'] = s.startAt ? 'run' : 'lobby'
    if (s.startAt && (players.every(p => p.finishMs !== null) || e > LIMIT_MS)) { state = 'done'; if (!s.endAt) { s.endAt = t; save(s) } }
    return { ok: true, now: t, you: 'me', me: { d: s.me.d, x: s.me.x, phase: s.me.phase, finishMs: s.me.finishMs, slot: mySlot },
      room: { code: s.code, world: s.world, state, startAt: s.startAt, endAt: s.endAt, seed: s.seed, next: s.next, host: s.host, limitMs: LIMIT_MS, stopD: STOP, tour: s.tour ?? null, planAt: s.tour ? (s.autoStart ?? 0) + COUNT_MS : null },
      players, cheers: s.cheers.map(c => ({ id: c.id, from: c.from, name: c.name, ago: t - c.at })) }
  }
  tick(p: { d: number; x: number; clip: string; phase: string }) {
    const m = this.s.me
    if (m.finishMs === null) { m.d = this.s.startAt && Date.now() >= this.s.startAt ? p.d : 0; m.x = p.x; m.clip = p.clip; if (this.s.startAt && p.phase !== 'done') m.phase = p.phase }
    save(this.s); return this.view()
  }
  start(): RaceView | { ok: false; error: string } {
    const v = this.view()
    if (v.players.length < 2) return { ok: false, error: 'need_two' }
    this.s.startAt = Date.now() + COUNT_MS; this.s.me.phase = 'run'
    this.s.bots = this.s.bots.filter(b => Date.now() >= b.joinAt)
    save(this.s); return this.view()
  }
  finish(at: number, st: { misses: number; hints: number; asks: number }) {
    const s = this.s
    if (s.startAt && s.me.finishMs === null) { s.me.finishMs = Math.max(0, at - s.startAt); s.me.phase = 'done'; s.me.d = Math.max(s.me.d, STOP); Object.assign(s.me, st) }
    save(s); return this.view()
  }
  cheer() { return { ok: true } }
  again(): DemoRace { const n = DemoRace.create(this.s.world, this.s.name, this.s.char); this.s.next = n.s.code; return n }
  leave() { save(null) }
}

// ── v32 기록 경주(혼자): 내 지난 최고 기록이 「지난 나」로 함께 달린다 ──
export interface PB { ms: number; trace: [number, number][]; at: string }
const PBKEY = (w: number) => `gow.pb.${w}`
export function loadPB(world: number): PB | null { try { return JSON.parse(localStorage.getItem(PBKEY(world)) || 'null') } catch { return null } }
export function savePB(world: number, pb: PB) { try { localStorage.setItem(PBKEY(world), JSON.stringify(pb)) } catch { /* */ } }
/** 기록 자취에서 e(ms) 때 자리 */
export function traceAt(tr: [number, number][], e: number) {
  if (!tr.length || e <= 0) return 0
  for (let i = 1; i < tr.length; i++) if (tr[i][0] >= e) { const [e0, d0] = tr[i - 1], [e1, d1] = tr[i]; return d0 + (d1 - d0) * (e - e0) / Math.max(1, e1 - e0) }
  return tr[tr.length - 1][1]
}
export const SOLO_COUNT_MS = 3000
export class SoloRace {
  s: { world: number; name: string; char: string; startAt: number; me: { d: number; x: number; clip: string; phase: string; finishMs: number | null; misses: number; hints: number; asks: number }; trace: [number, number][]; endAt: number | null; rec: string | null }
  pb: PB | null
  constructor(world: number, name: string, char: string, startAt = Date.now() + SOLO_COUNT_MS, rec: string | null = null) {
    this.s = { world, name: name || '나', char, startAt, me: { d: 0, x: 0, clip: 'walk', phase: 'run', finishMs: null, misses: 0, hints: 0, asks: 0 }, trace: [[0, 0]], endAt: null, rec }
    this.pb = loadPB(world)
  }
  view(): RaceView {
    const s = this.s, t = Date.now(), e = t - s.startAt
    const players: RacePlayer[] = [{ id: 'me', slot: 0, name: s.name, char: s.char, d: s.me.d, x: s.me.x, clip: s.me.clip, phase: s.me.phase, finishMs: s.me.finishMs, misses: s.me.misses, hints: s.me.hints, asks: s.me.asks, checked: true, gone: false, left: false, host: true, age: 0 }]
    if (this.pb) {
      const done = e >= this.pb.ms
      players.push({ id: 'ghost', slot: 1, name: '지난 나', char: s.char, d: done ? STOP + 1 : Math.min(STOP - 0.3, traceAt(this.pb.trace, Math.max(0, e))), x: lane(1), clip: 'walk', phase: done ? 'done' : 'run', finishMs: done ? this.pb.ms : null, misses: 0, hints: 0, asks: 0, checked: true, gone: false, left: false, host: false, age: 0 })
    }
    const state: RaceRoom['state'] = s.me.finishMs !== null || e > LIMIT_MS ? 'done' : 'run'
    if (state === 'done' && !s.endAt) s.endAt = t
    return { ok: true, now: t, you: 'me', me: { d: s.me.d, x: s.me.x, phase: s.me.phase, finishMs: s.me.finishMs, slot: 0 },
      room: { code: '혼자', world: s.world, state, startAt: s.startAt, endAt: s.endAt, seed: s.startAt % 2147483647 || 1, next: null, host: true, limitMs: LIMIT_MS, stopD: STOP, solo: true },
      players, cheers: [] }
  }
  tick(p: { d: number; x: number; clip: string; phase: string }) {
    const m = this.s.me, e = Date.now() - this.s.startAt
    if (m.finishMs === null && e > 0) { m.d = p.d; m.x = p.x; m.clip = p.clip; if (p.phase !== 'done') m.phase = p.phase; const last = this.s.trace[this.s.trace.length - 1]; if (e - last[0] >= 900) this.s.trace.push([Math.round(e), +p.d.toFixed(1)]) }
    return this.view()
  }
  start() { return this.view() }
  /** 도착(ms 를 서버가 정했으면 그 값) */
  finish(at: number, st: { misses: number; hints: number; asks: number }, serverMs?: number) {
    const m = this.s.me
    if (m.finishMs === null) { m.finishMs = Math.max(0, serverMs ?? at - this.s.startAt); m.phase = 'done'; m.d = Math.max(m.d, STOP); Object.assign(m, st); this.s.trace.push([m.finishMs, STOP]) }
    return this.view()
  }
  /** 지난 최고보다 빠르면 새 최고로(자취와 함께) */
  keepBest(): { best: boolean; prev: number | null } {
    const ms = this.s.me.finishMs; if (ms === null) return { best: false, prev: this.pb?.ms ?? null }
    const prev = this.pb?.ms ?? null
    if (prev === null || ms < prev) { savePB(this.s.world, { ms, trace: this.s.trace.slice(0, 400), at: new Date().toISOString() }); return { best: true, prev } }
    return { best: false, prev }
  }
  cheer() { return { ok: true } }
  leave() { /* 기기에 남기지 않음 */ }
}

// ── v32 공동 경주대회 시간표(서버 TOUR 와 같게): 한국 시각 12:30~13:00, 21:00~21:30. 세계는 날마다 1~3 돌아가며 ──
export const TOUR_SLOTS: [number, number][] = [[12 * 60 + 30, 30], [21 * 60, 30]]
export function tourAt(t = Date.now()) {
  const day = new Date(t + 9 * 3600e3).toISOString().slice(0, 10), d0 = Date.parse(day + 'T00:00:00+09:00')
  const mk = (dd: number, i: number) => { const [m, len] = TOUR_SLOTS[i]; const open = dd + m * 60e3, dn = Math.floor(dd / 86400e3); return { id: `${new Date(dd + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')}${i}`, world: (dn * 2 + i) % 3 + 1, openAt: open, closeAt: open + len * 60e3 } }
  let cur = null as ReturnType<typeof mk> | null, next = null as ReturnType<typeof mk> | null
  for (let i = 0; i < TOUR_SLOTS.length; i++) { const s = mk(d0, i); if (t >= s.openAt && t < s.closeAt) cur = s; if (!next && s.openAt > t) next = s }
  return { cur, next: next ?? mk(d0 + 86400e3, 0) }
}
