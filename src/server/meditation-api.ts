/**
 * 포켓명상(함께 숨쉬기) API (mounted at /api/meditation).
 *
 * - 같은 호흡 방의 숨은 서버 시계 하나(EPOCH + 한 숨 길이)로 돌아간다 → 서로 신호를 주고받지 않아도 같은 순간에 숨쉰다.
 * - 5초마다 beat 로 「나 여기 있어요」를 보내고, 같은 방 사람 목록을 받는다 (D1, 15초 안 출석 = 방에 있음).
 * - 시간·완료는 서버가 계산한다 (클라이언트가 보낸 시간·완료를 믿지 않는다).
 * - 다른 사람에게 보이는 것은 대화명·캐릭터 얼굴·상태뿐 (회원 번호·이메일 등은 내보내지 않음).
 */
import { Hono } from 'hono'
import type { Env, AuthUser } from './auth'
import { loadSettings } from './config'
import { awardDailyFirst } from './rewards'
import { creditBalance } from './credits'
import { randomToken, rateLimit, sha256Hex } from './util'
import { kstDate, kstMonth, kstWeek } from '../engine/progression'
import { PROGRAMS, programById, nextCycleStart, type Program } from '../meditation/programs'
import { BEAT_MS, PRESENCE_TTL_MS, isCompleted, streakFromDays, togetherSec } from '../meditation/rules'

export const meditationApi = new Hono<Env>()
const err = (c: any, status: number, code: string, extra: object = {}) => c.json({ error: code, ...extra }, status)

/** 이름 없이 함께하기를 켠 사람에게 붙는 이름 */
export const ANON_NAME = '명상 친구'
/** 한 번에 내려 주는 최대 인원 (화면은 12명까지만 그림) */
const LIST_MAX = 40
/** 두 번째 beat 가 이 시간 안에 또 오면 쓰기 없이 목록만 돌려준다 (D1 쓰기 보호) */
const MIN_WRITE_GAP_MS = 1500
/** 출석 횟수로 세는 최소 간격 (5초마다 오는 정상 요청은 모두 통과, 연타로 횟수를 부풀릴 수는 없음) */
const MIN_COUNT_GAP_MS = 3500

meditationApi.use('*', async (c, next) => {
  // leave 는 sendBeacon(헤더를 못 붙임) 으로 오므로 sessionId(추측 불가 128비트)를 열쇠로 쓴다
  if (c.req.path.endsWith('/leave')) return next()
  if (!c.get('user')) return err(c, 401, 'unauthorized')
  await next()
})

/** 분당 호출 제한 (beat 는 따로: 위 MIN_WRITE_GAP_MS 로 보호) */
async function limited(c: any, u: AuthUser, limit = 60): Promise<boolean> {
  return !(await rateLimit(c.env.DB, `med:${u.id}`, limit))
}

interface SessRow {
  id: string
  user_id: number
  program: string
  started_at: number
  last_beat: number
  beats: number
  ended_at: number | null
  sec: number | null
  completed: number
  max_together: number
  together_ids: string | null
  status: string
  day: string | null
}
const getSession = (db: D1Database, id: string) => db.prepare('SELECT * FROM meditation_sessions WHERE id = ?').bind(id).first<SessRow>()

/** 열린 판을 닫고 함께한 시간·완료를 서버가 계산해 적는다 */
async function closeSession(db: D1Database, s: SessRow, p: Program | undefined, status: 'done' | 'left', now: number) {
  const sec = togetherSec(s.started_at, s.last_beat, now)
  const done = p ? isCompleted(p, sec, s.beats) : false
  await db
    .prepare("UPDATE meditation_sessions SET status=?, ended_at=?, sec=?, completed=? WHERE id=? AND status='open'")
    .bind(status, now, sec, done ? 1 : 0, s.id)
    .run()
  return { sec, completed: done }
}

const cleanState = (v: unknown): 'preparing' | 'breathing' | 'resting' => (v === 'preparing' || v === 'resting' ? v : 'breathing')

/** 같은 방 사람 목록 (나 포함). 보이는 것: 임시 번호·대화명·캐릭터 얼굴·상태·들어온 시각 */
async function roomPeople(db: D1Database, program: string, meId: number, now: number) {
  const rows = await db
    .prepare(
      `SELECT p.user_id, p.session_id, p.state, p.anon, p.joined_at, u.nickname, u.avatar, u.char_id, COUNT(*) OVER () AS total
       FROM meditation_presence p JOIN users u ON u.id = p.user_id
       WHERE p.program = ? AND p.last_seen >= ? AND u.hidden_at IS NULL
       ORDER BY (p.user_id = ?) DESC, p.joined_at ASC LIMIT ${LIST_MAX}`
    )
    .bind(program, now - PRESENCE_TTL_MS, meId)
    .all<any>()
  const list = rows.results || []
  const people = []
  for (const r of list) {
    const me = r.user_id === meId
    const uid = (await sha256Hex(r.session_id)).slice(0, 10) // 세션마다 바뀌는 화면용 번호 (회원 번호 아님)
    const hide = !!r.anon && !me
    people.push({
      uid,
      nick: hide ? ANON_NAME : r.nickname,
      charId: hide ? null : r.char_id ?? null,
      avatar: hide ? parseInt(uid.slice(0, 2), 16) % 12 : r.avatar,
      state: r.state,
      since: r.joined_at,
      me,
      _uid: r.user_id as number,
      _anon: !!r.anon,
    })
  }
  return { people, total: (list[0]?.total as number) ?? 0 }
}

/* ------------------------------------------------------------------- clock */
meditationApi.get('/clock', (c) => c.json({ now: Date.now() }))

/* ------------------------------------------------------------------- rooms */
meditationApi.get('/rooms', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u, 90)) return err(c, 429, 'rate_limited')
  const now = Date.now()
  const r = await c.env.DB.prepare('SELECT program, COUNT(*) AS n FROM meditation_presence WHERE last_seen >= ? GROUP BY program').bind(now - PRESENCE_TTL_MS).all<{ program: string; n: number }>()
  const rooms: Record<string, number> = {}
  for (const p of PROGRAMS) rooms[p.id] = 0
  for (const x of r.results || []) if (x.program in rooms) rooms[x.program] = x.n
  return c.json({ now, rooms })
})

/* ------------------------------------------------------------------- start */
meditationApi.post('/start', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => null)
  const p = programById(body?.program)
  if (!p) return err(c, 400, 'invalid_program')
  const anon = body?.anon ? 1 : 0
  const now = Date.now()
  const db = c.env.DB
  // 이전에 열려 있던 판(다른 기기·비정상 종료)은 닫는다 → 같은 사람은 나중 것만 출석
  const open = await db.prepare("SELECT * FROM meditation_sessions WHERE user_id = ? AND status = 'open'").bind(u.id).all<SessRow>()
  for (const s of open.results || []) await closeSession(db, s, programById(s.program), 'left', now)
  const startAt = nextCycleStart(p, now, 3000)
  const id = randomToken(16)
  await db
    .prepare('INSERT INTO meditation_sessions (id, user_id, program, started_at, last_beat, day, week, month) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, u.id, p.id, startAt, now, kstDate(now), kstWeek(now), kstMonth(now))
    .run()
  await db
    .prepare(
      `INSERT INTO meditation_presence (user_id, session_id, program, state, anon, joined_at, last_seen) VALUES (?,?,?,'preparing',?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET session_id=excluded.session_id, program=excluded.program, state='preparing', anon=excluded.anon, joined_at=excluded.joined_at, last_seen=excluded.last_seen`
    )
    .bind(u.id, id, p.id, anon, now, now)
    .run()
  return c.json({ sessionId: id, startAt, now, program: p.id })
})

/* -------------------------------------------------------------------- beat */
meditationApi.post('/beat', async (c) => {
  const u = c.get('user')!
  const body = await c.req.json().catch(() => null)
  const sid = typeof body?.sessionId === 'string' ? body.sessionId : ''
  const db = c.env.DB
  const sess = sid ? await getSession(db, sid) : null
  if (!sess) return err(c, 404, 'session_not_found')
  if (sess.user_id !== u.id) return err(c, 403, 'forbidden')
  if (sess.status !== 'open') return err(c, 409, 'session_closed')
  const now = Date.now()
  const state = cleanState(body?.state)
  const gap = now - sess.last_beat
  if (gap >= MIN_WRITE_GAP_MS) {
    const r = await db.prepare('UPDATE meditation_presence SET state = ?, last_seen = ? WHERE user_id = ? AND session_id = ?').bind(state, now, u.id, sid).run()
    if ((r.meta?.changes ?? 0) === 0) {
      const cur = await db.prepare('SELECT session_id FROM meditation_presence WHERE user_id = ?').bind(u.id).first<{ session_id: string }>()
      // 다른 기기의 새 판이 차지했으면 이 판은 끝난 것으로 본다
      if (cur && cur.session_id !== sid) return err(c, 409, 'session_closed')
      await db
        .prepare('INSERT INTO meditation_presence (user_id, session_id, program, state, anon, joined_at, last_seen) VALUES (?,?,?,?,0,?,?) ON CONFLICT(user_id) DO UPDATE SET session_id=excluded.session_id, last_seen=excluded.last_seen, state=excluded.state')
        .bind(u.id, sid, sess.program, state, now, now)
        .run()
    }
  }
  const { people, total } = await roomPeople(db, sess.program, u.id, now)
  if (gap >= MIN_WRITE_GAP_MS) {
    // 함께한 사람 기록 (이름 없이 함께한 분은 얼굴을 남기지 않고 인원 수에만 센다)
    const ids: number[] = (() => { try { return JSON.parse(sess.together_ids || '[]') } catch { return [] } })()
    let changed = false
    for (const pe of people) if (!pe.me && !pe._anon && !ids.includes(pe._uid) && ids.length < 30) { ids.push(pe._uid); changed = true }
    const count = now >= sess.started_at && gap >= MIN_COUNT_GAP_MS ? 1 : 0
    await db
      .prepare('UPDATE meditation_sessions SET last_beat = ?, beats = beats + ?, max_together = MAX(max_together, ?)' + (changed ? ', together_ids = ?' : '') + " WHERE id = ? AND status = 'open'")
      .bind(...[now, count, Math.max(1, total), ...(changed ? [JSON.stringify(ids)] : []), sid])
      .run()
    // 가끔 1시간 지난 출석 행 지우기
    if (Math.random() < 1 / 50) await db.prepare('DELETE FROM meditation_presence WHERE last_seen < ?').bind(now - 3600_000).run()
  }
  return c.json({
    now,
    count: Math.max(total, people.length),
    people: people.map(({ _uid, _anon, ...x }) => x),
  })
})

/* ------------------------------------------------------------------- leave */
meditationApi.post('/leave', async (c) => {
  // sendBeacon 은 text/plain 으로 오기도 한다
  let sid = ''
  const raw = await c.req.text().catch(() => '')
  try { sid = String(JSON.parse(raw)?.sessionId || '') } catch { sid = raw.trim() }
  if (!/^[a-f0-9]{32}$/.test(sid)) return c.json({ ok: true })
  const db = c.env.DB
  await db.prepare('DELETE FROM meditation_presence WHERE session_id = ?').bind(sid).run()
  const s = await getSession(db, sid)
  if (s && s.status === 'open') await closeSession(db, s, programById(s.program), 'left', Date.now())
  return c.json({ ok: true })
})

/* ------------------------------------------------------------------ finish */
async function summaryFor(c: any, u: AuthUser, s: SessRow, now: number) {
  const db: D1Database = c.env.DB
  const day = kstDate(now)
  const t = await db.prepare("SELECT COALESCE(SUM(sec),0) AS s, COUNT(*) AS n FROM meditation_sessions WHERE user_id = ? AND day = ? AND status IN ('done','left') AND sec IS NOT NULL").bind(u.id, day).first<{ s: number; n: number }>()
  const ds = await db.prepare('SELECT DISTINCT day FROM meditation_sessions WHERE user_id = ? AND completed = 1 ORDER BY day DESC LIMIT 400').bind(u.id).all<{ day: string }>()
  const ids: number[] = (() => { try { return JSON.parse(s.together_ids || '[]') } catch { return [] } })().filter((x: number) => x !== u.id)
  let faces: { nick: string; charId: string | null; avatar: number }[] = []
  const pick = ids.slice(-6)
  if (pick.length) {
    const r = await db.prepare(`SELECT nickname, avatar, char_id FROM users WHERE id IN (${pick.map(() => '?').join(',')}) AND hidden_at IS NULL`).bind(...pick).all<any>()
    faces = (r.results || []).map((x) => ({ nick: x.nickname, charId: x.char_id ?? null, avatar: x.avatar }))
  }
  return {
    together: Math.max(0, (s.max_together || 1) - 1),
    togetherFaces: faces,
    today: { sec: t?.s ?? 0, min: Math.round((t?.s ?? 0) / 60), sessions: t?.n ?? 0 },
    streak: streakFromDays((ds.results || []).map((x) => x.day), day),
  }
}

meditationApi.post('/finish', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => null)
  const sid = typeof body?.sessionId === 'string' ? body.sessionId : ''
  const db = c.env.DB
  let s = sid ? await getSession(db, sid) : null
  if (!s) return err(c, 404, 'session_not_found')
  if (s.user_id !== u.id) return err(c, 403, 'forbidden')
  const now = Date.now()
  const p = programById(s.program)
  const settings = await loadSettings(db)
  let completed: boolean
  let sec: number
  let duplicate = false
  if (s.status === 'open') {
    // 시간·완료는 서버가 판정 (stoppedEarly 는 참고용 — 판정에 쓰지 않는다)
    const r = await closeSession(db, s, p, 'done', now)
    completed = r.completed
    sec = r.sec
    s = (await getSession(db, sid))!
  } else {
    duplicate = true
    completed = !!s.completed
    sec = s.sec ?? 0
  }
  await db.prepare('DELETE FROM meditation_presence WHERE user_id = ? AND session_id = ?').bind(u.id, sid).run()
  // 새 보상 금액은 만들지 않는다: 완료한 판이면 기존 공통 「오늘의 첫 훈련」(하루 1번, 다른 게임과 공유)만
  const rewards = []
  if (completed && !duplicate) {
    const d = await awardDailyFirst(c, settings, u, now)
    if (d) rewards.push(d)
  }
  const sum = await summaryFor(c, u, s, now)
  return c.json({ completed, sec, duplicate, ...sum, rewards, credits: await creditBalance(db, u.id) })
})

/* ---------------------------------------------------------------------- me */
meditationApi.get('/me', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u, 90)) return err(c, 429, 'rate_limited')
  const db = c.env.DB
  const now = Date.now()
  const today = kstDate(now)
  const from = kstDate(now - 13 * 86400000)
  const rows = await db.prepare("SELECT day, SUM(sec) AS s FROM meditation_sessions WHERE user_id = ? AND status IN ('done','left') AND sec IS NOT NULL AND day >= ? GROUP BY day").bind(u.id, from).all<{ day: string; s: number }>()
  const byDay = new Map((rows.results || []).map((r) => [r.day, r.s]))
  const days = []
  for (let i = 13; i >= 0; i--) {
    const d = kstDate(now - i * 86400000)
    days.push({ day: d, min: Math.round((byDay.get(d) ?? 0) / 60) })
  }
  const ds = await db.prepare('SELECT DISTINCT day FROM meditation_sessions WHERE user_id = ? AND completed = 1 ORDER BY day DESC LIMIT 400').bind(u.id).all<{ day: string }>()
  const tot = await db.prepare('SELECT COUNT(*) AS n FROM meditation_sessions WHERE user_id = ? AND completed = 1').bind(u.id).first<{ n: number }>()
  return c.json({
    todayMin: Math.round((byDay.get(today) ?? 0) / 60),
    todaySec: byDay.get(today) ?? 0,
    streak: streakFromDays((ds.results || []).map((x) => x.day), today),
    days,
    total: tot?.n ?? 0,
  })
})

export { BEAT_MS }
