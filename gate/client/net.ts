// v20 서버 연결: 진행 저장 · 크레딧 · 문제 신고 · 회원 입장권
// 원칙: 서버가 없거나 끊겨도 게임은 그대로(기기 저장). 보낼 것은 기기에 모아 두었다가 다음에 보낸다.
// 미리보기·로컬 시험 주소에서는 서버를 부르지 않는다(?api=1 이면 부름).

const TKEY = 'gow.token', OUTBOX = 'gow.outbox', LBOX = 'gow.learnbox', SBOX = 'gow.spendbox', RSENT = 'gow.reports.sent', MEKEY = 'gow.me'
export interface Me { member: boolean; nickname: string | null; credits: number; journeys: number; bestSec: number | null; /** v32 손님 이름 · 원브레인월드로 아직 안 보낸 크레딧 */ alias?: string | null; worldPending?: number; /** v34 서버에 저장된 열린 세계 수 */ worldOpen?: number }
export interface JourneyOut { id: string; sec: number; lotus: number; items: Record<string, number>; /** v31 세계 번호(숨겨진 암자 보상은 세계마다 한 번) */ w?: number; char?: string; ver?: string; quiz: { id: string; ok: boolean; tries: number; hints: number; ms?: number }[] }

const qs = new URLSearchParams(location.search)
const host = location.hostname
export let serverOn = qs.get('api') === '1' || (qs.get('api') !== '0' && !/^(localhost|127\.|\[::1\])|claudeusercontent|claude\.ai|claude\.site/.test(host))

const load = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 가득 참 */ } }

let me: Me | null = load<Me | null>(MEKEY, null)
let busy = false
const listeners: ((m: Me | null) => void)[] = []
export const onMe = (f: (m: Me | null) => void) => { listeners.push(f); f(me) }
const setMe = (m: Me | null) => { me = m; save(MEKEY, m); for (const f of listeners) f(m) }
export const getMe = () => me

async function call(method: 'GET' | 'POST', path: string, body?: unknown, token?: string | null): Promise<any | null> {
  if (!serverOn) return null
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 6000)
  try {
    const r = await fetch('/api' + path, { method, signal: ctrl.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => null)
    if (r.status === 503 && j?.error === 'server_off') { serverOn = false; return null }   // 아직 서버(DB)를 켜지 않은 배포: 이번에는 더 부르지 않음
    if (r.status === 401 && token) { localStorage.removeItem(TKEY); return null }   // 토큰이 없어졌으면 다음에 손님으로 새로
    return j && typeof j === 'object' ? { status: r.status, ...j } : null
  } catch { return null } finally { clearTimeout(t) }
}

async function token(): Promise<string | null> {
  const t = localStorage.getItem(TKEY)
  if (t) return t
  const g = await call('POST', '/guest')
  if (g?.ok && typeof g.token === 'string') { localStorage.setItem(TKEY, g.token); setMe(g.me); return g.token }
  return null
}

/** 주소의 #t=<입장권> 을 읽어 회원으로 들어간다(입장권은 바로 주소에서 지운다) */
async function enterWithTicket(): Promise<string | null> {
  const m = /[#&]t=([A-Za-z0-9_.-]{20,2048})/.exec(location.hash)
  if (!m) return null
  history.replaceState(null, '', location.pathname + location.search)
  const r = await call('POST', '/enter', { ticket: m[1] }, localStorage.getItem(TKEY))
  if (r?.ok && typeof r.token === 'string') { localStorage.setItem(TKEY, r.token); setMe(r.me); return null }
  return r?.error ?? 'network'
}

/** 기기에 쌓인 여정·신고를 보낸다 */
export async function flush() {
  if (!serverOn || busy) return
  busy = true
  try {
    const tok = await token(); if (!tok) return
    const box = load<JourneyOut[]>(OUTBOX, [])
    while (box.length) {
      const r = await call('POST', '/journey', box[0], tok)
      if (!r?.ok && r?.status !== 400) break        // 끊김 → 다음에 다시
      box.shift(); save(OUTBOX, box)
      if (r?.me) setMe(r.me)
    }
    // v28 배움(가르침) 기록: 크레딧은 서버가 같은 가르침 하루 한 번·하루 3번까지로 다시 정한다
    const lb = load<LearnOut[]>(LBOX, [])
    while (lb.length) {
      const r = await call('POST', '/learn', lb[0], tok)
      if (!r?.ok && r?.status !== 400) break
      lb.shift(); save(LBOX, lb)
      if (r?.me) setMe(r.me)
    }
    // v29 크레딧 쓰기(힌트·문제 바꾸기): 서버가 남은 크레딧을 확인해 장부에 적는다
    const sb = load<SpendOut[]>(SBOX, [])
    while (sb.length) {
      const r = await call('POST', '/spend', sb[0], tok)
      if (!r?.ok && r?.status !== 400 && r?.status !== 409) break
      sb.shift(); save(SBOX, sb)
      if (r?.me) setMe(r.me)
    }
    const reps = load<unknown[]>('gow.reports', []), sent = Math.min(+(localStorage.getItem(RSENT) || 0), reps.length)
    if (reps.length > sent) {
      const r = await call('POST', '/report', { list: reps.slice(sent, sent + 20) }, tok)
      if (r?.ok) localStorage.setItem(RSENT, String(Math.min(reps.length, sent + 20)))
    }
    const m = await call('GET', '/me', undefined, tok)
    if (m?.ok) setMe(m.me)
  } finally { busy = false }
}

/** 처음 열 때: 입장권이 있으면 회원으로, 그다음 밀린 것 보내기 */
export async function initNet(): Promise<string | null> {
  if (!serverOn) return null
  const err = await enterWithTicket()
  await flush()
  addEventListener('online', () => void flush())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void flush() })
  return err
}

/** 여정을 마치면: 기기에 먼저 담고 보낸다 */
export function sendJourney(j: Omit<JourneyOut, 'id'>) {
  const id = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const box = load<JourneyOut[]>(OUTBOX, []); box.push({ id, ...j }); save(OUTBOX, box.slice(-30))
  void flush()
}

/** 아직 못 보낸 여정의 크레딧(서버 합계에 더해 보여 줌) */
export function pendingCredit(credit: (j: JourneyOut) => number) { return load<JourneyOut[]>(OUTBOX, []).reduce((a, j) => a + credit(j), 0) }

// ── v24 함께 걷기 ──
export interface Other { id: string; d: number; x: number; stage: number; clip: string; moving: boolean; char: string; name: string | null; bowAgo: number | null; age: number; learn?: string | null
  /** v32 머리 위 정형 말(번호)과 지난 시간 · 공동 지혜의 문 상태 · 나와 인연인가 */
  say?: number | null; sayAgo?: number | null; coop?: string | null; bond?: boolean
  /** v41 들어가 있는 건물(b12) · 방금 찾은 보물(종류:곳) */
  inr?: string | null; tr?: string | null; trAgo?: number | null }
/** v32 나에게 온 소식 */
export interface Inbox { id: number; from: string; name: string | null; kind: string; v: string | null; ago: number }
export interface PresenceOut { d: number; x: number; stage: number; clip: string; moving: boolean; char: string; bow?: boolean; world?: number; learn?: string; say?: number; coop?: string; room?: string; lane?: number; inr?: string; tr?: string }
/** 내 자리를 알리고 가까운 수행자들을 받는다. 서버가 없거나 끊기면 null */
export interface PresenceIn { online: number; others: Other[]; you?: string; inbox: Inbox[]
  /** v38 길 나누기: 내 길 번호·이름, 세계 전체 사람 수, 길 수, 길이 정해진 까닭, 꽉 차서 못 간 길 */
  lane?: number; laneName?: string | null; all?: number; lanes?: number; why?: string; full?: number; fullName?: string }
export async function presence(p: PresenceOut): Promise<PresenceIn | null> {
  if (!serverOn) return null
  const tok = await token(); if (!tok) return null
  const r = await call('POST', '/presence', p, tok)
  return r?.ok && Array.isArray(r.others) ? { online: +r.online || 1, others: r.others as Other[], you: typeof r.you === 'string' ? r.you : undefined, inbox: Array.isArray(r.inbox) ? r.inbox as Inbox[] : [],
    lane: typeof r.lane === 'number' ? r.lane : undefined, laneName: r.laneName ?? null, all: +r.all || undefined, lanes: +r.lanes || undefined, why: typeof r.why === 'string' ? r.why : undefined,
    full: typeof r.full === 'number' ? r.full : undefined, fullName: typeof r.fullName === 'string' ? r.fullName : undefined } : null
}

// ── v28 인연의 가르침 ──
export interface LearnOut { id: string; t: string; ok: boolean; with: number; both: boolean; at: number }
/** 가르침을 마치고 보상을 받았을 때: 기기에 먼저 담고 보낸다 */
export function sendLearn(l: Omit<LearnOut, 'id' | 'at'>) {
  const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const box = load<LearnOut[]>(LBOX, []); box.push({ id, at: Date.now(), ...l }); save(LBOX, box.slice(-30))
  void flush()
}

// ── v29 크레딧 쓰기 ──
export interface SpendOut { id: string; kind: string; cost: number; qid: string; at: number }
export function sendSpend(s: Omit<SpendOut, 'id' | 'at'>) {
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const box = load<SpendOut[]>(SBOX, []); box.push({ id, at: Date.now(), ...s }); save(SBOX, box.slice(-50))
  void flush()
}
/** 아직 서버에 못 보낸 쓰기 합(서버 합계에서 빼서 보여 줌) */
export const pendingSpend = () => load<SpendOut[]>(SBOX, []).reduce((a, s) => a + s.cost, 0)

// ── v29 문제 검수 상태(관리자 승인) ──
export async function fetchReview(): Promise<Record<string, string> | null> {
  const r = await call('GET', '/content/review')
  return r?.ok && r.review && typeof r.review === 'object' ? r.review as Record<string, string> : null
}

// ── v29 친구에게 묻기(§38~40, §52) ──
export interface AskMade { key: string; createdAt: number; deadline: number; now: number }
export interface AskTally { state: 'open' | 'closed'; counts: number[]; n: number; createdAt: number; deadline: number; now: number }
export async function askCreate(a: { qid: string; version: number; order: number[]; nick?: string; world: number; mode: 'free' | 'race' }): Promise<AskMade | null> {
  const tok = await token(); if (!tok) return null
  const r = await call('POST', '/ask', a, tok)
  return r?.ok && typeof r.key === 'string' ? r as AskMade : null
}
export async function askTally(key: string): Promise<AskTally | null> {
  const tok = await token(); if (!tok) return null
  const r = await call('GET', `/ask/${encodeURIComponent(key)}/tally`, undefined, tok)
  return r?.ok && Array.isArray(r.counts) ? r as AskTally : null
}
export async function askClose(key: string, solved: boolean) {
  const tok = await token(); if (!tok) return
  await call('POST', `/ask/${encodeURIComponent(key)}/close`, { solved }, tok)
}

// ── v30 5단계 지혜 경주(§41, §60) ──
export interface RacePlayer { id: string; slot: number; name: string; char: string; d: number; x: number; clip: string; phase: string; finishMs: number | null; misses: number; hints: number; asks: number; checked: boolean; gone: boolean; left: boolean; host: boolean; age: number }
export interface RaceRoom { code: string; world: number; state: 'lobby' | 'run' | 'done'; startAt: number | null; endAt: number | null; seed: number; next: string | null; host: boolean; limitMs: number; stopD: number
  /** v32 공동 경주대회 조(대회 번호 · 정해진 출발 시각) · 기록 경주(혼자) */
  tour?: string | null; planAt?: number | null; solo?: boolean }
export interface RaceView { ok: true; now: number; room: RaceRoom; you: string | null; me: { d: number; x: number; phase: string; finishMs: number | null; slot: number } | null; players: RacePlayer[]; cheers: { id: number; from: string; name: string; ago: number }[]; status?: number }
export interface RaceErr { ok: false; error: string; status?: number }
/** 경주 요청. 서버가 없으면 null, 끊기면 null, 거절이면 { ok:false, error } */
export async function raceCall(path: string, body: unknown = {}): Promise<RaceView | RaceErr | null> {
  const tok = await token(); if (!tok) return null
  const t0 = Date.now()
  const r = await call('POST', '/race' + path, body, tok)
  if (!r) return null
  if (r.ok && r.room) { (r as RaceView & { rtt?: number }).rtt = Date.now() - t0; return r as RaceView }
  return { ok: false, error: typeof r.error === 'string' ? r.error : 'error', status: r.status }
}

// ── v32 7단계 공동체와 장기 성장 ──
/** 서버에 묻기(토큰 붙여서). 서버가 없거나 끊기면 null */
export async function api(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any | null> {
  if (!serverOn) return null
  const tok = await token(); if (!tok) return null
  const r = await call(method, path, body, tok)
  if (r?.me) setMe(r.me)
  return r
}
/** 서버 합계를 다시 받아 둔다(인사·오늘의 수행 크레딧 뒤) */
export async function refreshMe() { const r = await api('GET', '/me'); return r?.ok ? r.me as Me : null }
