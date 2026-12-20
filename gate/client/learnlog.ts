// v28 인연의 가르침 — 가르침 글과 이 기기의 배움 기록(그림·장면과 상관없는 부분만. 관문 물음 고르기에서도 쓴다)
// · 기록(gow.learn.log): 배운 가르침마다 한 줄(언제·어느 세계·어디서·몇 명과·물음을 맞혔는지·보상을 받았는지)
// · 보상(gow.learn.reward): 같은 가르침은 하루에 한 번, 하루에 보상받는 배움은 3번까지(원본 지시서 §25). 보상이 없어도 다시 배울 수 있다
// · 함께 배운 사람의 이름은 적지 않는다(서로 공개에 동의하는 기능이 생기기 전까지는 「길벗 n명」만)
import data from '../content/teachings.json'
import { sageById, hasSages } from './sages'

export interface TQuestion { q: string; choices: string[]; answer: number; explain: string }
export interface Teaching {
  id: string; title: string; teacher: string; field: string; worlds: number[]; concepts: string[]
  invite: string; solo: string; lines: string[]; summary: string; refs: string[]; question: TQuestion
  /** v31 가르침 갈래(원본 지시서 §27): 일반·장소·계절·뇌과학·경전·명상·융합·특별 */
  kind?: string
  /** v31 이 계절·시간대에 더 자주 만남(spring|summer|autumn|winter · dawn|day|dusk|night) */
  season?: string; tod?: string
  /** v31 길가의 특별한 만남에서 건네는 첫마디(있으면 특별 초청 가르침) */
  special?: string
  /** v31 난이도 1~3(짧은·일반·깊은) */
  level?: number
  status?: string
}
export interface TeacherDef { name: string; role: string; h: number }
export const TEACHINGS = data.teachings as Teaching[]
export const TEACHERS = data.teachers as Record<string, TeacherDef>
export const teachingById = (id: string) => TEACHINGS.find(t => t.id === id)
/** v43 세계마다 다른 스승: 가르침마다 그 세계의 스승 7명(sages.ts 칸 1~7) 가운데 한 분이 차례로 맡는다.
 *  같은 스승이 다른 세계에 나오지 않고, 한 세계 안에서도 가르침이 고르게 나뉜다. 스승 그림이 없는 세계는 예전 스승 */
export function teacherFor(t: Teaching, world: number): string {
  if (!hasSages(world)) return t.teacher
  const list = TEACHINGS.filter(x => x.worlds.includes(world))
  let i = list.indexOf(t)
  if (i < 0) { i = 0; for (const c of t.id) i = (i * 31 + c.charCodeAt(0)) >>> 0 }
  return `s${world}_${1 + i % 7}`
}
/** v43 이번 여정에서 이미 만난 스승(같은 분이 또 나오지 않게) */
export const metTeachers = new Set<string>()
/** 스승 이름·역할·키(세계 스승 또는 예전 스승) */
export function teacherDef(id: string): TeacherDef & { g: 'm' | 'f' } {
  const s = sageById(id); if (s) return { name: s.name, role: s.role, h: s.h, g: s.g }
  const d = TEACHERS[id] ?? TEACHERS.oldmonk
  return { ...d, g: /nun|bosal/.test(id) ? 'f' : 'm' }
}
/** 지금 시간대·계절(sky.ts 가 넣어 준다) */
let curTod = 'day', curSeason: string | null = null
export function setLearnTime(tod: string, season: string | null) { curTod = tod; curSeason = season }

export interface LearnEntry { t: string; at: string; w: number; place: string; with: number; ok: boolean; rewarded: boolean; credit: number }
const LOG = 'gow.learn.log', RW = 'gow.learn.reward'
export const REWARD_PER_DAY = 3
const load = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 가득 참 */ } }

export const learnLog = () => load<LearnEntry[]>(LOG, [])
export function addLearn(e: LearnEntry) { const l = learnLog(); l.push(e); save(LOG, l.slice(-100)) }
/** 한 번이라도 배운 가르침 id(처음 배운 차례대로) */
export function learnedIds(): string[] { const s: string[] = []; for (const e of learnLog()) if (!s.includes(e.t)) s.push(e.t); return s }

/** 한국 시각 날짜(보상은 한국 날짜로 하루에 한 번) */
export const dayKey = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10)
/** 이 가르침으로 오늘 보상을 받을 수 있는가 */
export function canReward(tid: string, t = Date.now()) {
  const r = load<{ day: string; ids: string[] }>(RW, { day: '', ids: [] })
  if (r.day !== dayKey(t)) return true
  return !r.ids.includes(tid) && r.ids.length < REWARD_PER_DAY
}
export function markRewarded(tid: string, t = Date.now()) {
  let r = load<{ day: string; ids: string[] }>(RW, { day: '', ids: [] })
  if (r.day !== dayKey(t)) r = { day: dayKey(t), ids: [] }
  if (!r.ids.includes(tid)) r.ids.push(tid)
  save(RW, r)
}

/** 최근에 배운 개념들(관문에서 응용 문제를 섞을 때). 오래된 것부터 20개 배움까지만 본다 */
export function learnedConcepts(): Map<string, string> {
  const m = new Map<string, string>()
  for (const e of learnLog().slice(-20)) { const t = teachingById(e.t); if (t) for (const c of t.concepts) m.set(c, t.title) }
  return m
}
/** 이 개념을 배운 가르침의 제목(배운 적 없으면 null) */
export const linkedTitle = (concept: string) => learnedConcepts().get(concept) ?? null

/** v31 길가의 특별한 스님: 지금 시간대·계절에 맞는 특별 가르침 → 이 시간·계절 가르침 → 아무 가르침(안 배운 것 먼저) */
export function pickSpecial(world: number, tod: string, season: string | null, avoidTeacher?: string, rnd = Math.random): Teaching {
  const done = learnedIds()
  const tf = (t: Teaching) => teacherFor(t, world)
  const fresh = (t: Teaching) => !done.includes(t.id) && tf(t) !== avoidTeacher && !metTeachers.has(tf(t))
  const fit = (t: Teaching) => (!t.tod || t.tod === tod) && (!t.season || t.season === season)
  const pools = [
    TEACHINGS.filter(t => fresh(t) && t.special && fit(t) && (t.tod || t.season)),
    TEACHINGS.filter(t => fresh(t) && t.special && fit(t)),
    TEACHINGS.filter(t => fresh(t) && (t.tod === tod || (season && t.season === season))),
  ]
  for (const p of pools) if (p.length) return p[Math.floor(rnd() * p.length)]
  return pickTeaching(world, avoidTeacher, rnd)
}
/** 이 세계에서 만날 가르침 고르기: 안 배운 것 중 이 세계에 어울리는 것 → 안 배운 것 → 가장 오래전에 배운 것 */
export function pickTeaching(world: number, avoidTeacher?: string, rnd = Math.random): Teaching {
  const done = learnedIds()
  const tf = (t: Teaching) => teacherFor(t, world)
  const ok0 = (t: Teaching) => tf(t) !== avoidTeacher
  const ok = (t: Teaching) => ok0(t) && !metTeachers.has(tf(t))
  // v31 계절·시간대가 따로 있는 가르침은 그때가 아니면 미룬다(같은 곳도 다른 때 오면 새 가르침 §27)
  const nowOk = (t: Teaching) => (!t.season || t.season === curSeason) && (!t.tod || t.tod === curTod)
  const pools = [
    TEACHINGS.filter(t => ok(t) && !done.includes(t.id) && t.worlds.includes(world) && nowOk(t) && !t.special),
    TEACHINGS.filter(t => ok(t) && !done.includes(t.id) && nowOk(t)),
    TEACHINGS.filter(t => ok(t) && !done.includes(t.id)),
    TEACHINGS.filter(t => ok0(t) && !done.includes(t.id) && t.worlds.includes(world) && nowOk(t) && !t.special),
    TEACHINGS.filter(t => ok0(t) && !done.includes(t.id)),
  ]
  for (const p of pools) if (p.length) return p[Math.floor(rnd() * p.length)]
  // 모두 배웠으면: 최근에 배운 것은 덜 나오게(가장 오래전에 배운 것들 중에서)
  const order = done.slice()
  for (const e of learnLog()) { const i = order.indexOf(e.t); if (i >= 0) { order.splice(i, 1); order.push(e.t) } }
  const old = order.slice(0, Math.max(1, Math.ceil(order.length / 2))).map(teachingById).filter((t): t is Teaching => !!t && ok0(t))
  return old.length ? old[Math.floor(rnd() * old.length)] : TEACHINGS[0]
}
