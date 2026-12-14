/**
 * REST API (Hono on Cloudflare Workers/Pages + D1).
 * See docs/API.md for the full specification.
 */
import { Hono, type Context } from 'hono'
import { resolveUser, type Env, type AuthUser } from './auth'
import { loadSettings, validateSettingsPatch, type ServerSettings } from './config'
import { stroopApi } from './stroop-api'
import { memoryApi } from './memory-api'
import { bubbleApi } from './bubble-api'
import { hiddenApi } from './hidden-api'
import { linkMember, ticketKind, verifyTicket } from './member-link'
import { checkStatuses, flushGrants, purgeDue, membersOnly, scheduleJobs, sendWorldGrant, worldApiOn, worldBalance, worldSubOf, NOT_HIDDEN_S, type WorldGrantOutcome } from './world'
import { cleanNickname, randomToken, randomU32, rateLimit, safeEqual, sha256Hex } from './util'
import { ENGINE_VERSION, replay, type Move } from '../engine/game'
import {
  dailySeed,
  kstDate,
  kstMonth,
  kstWeek,
  levelFromXp,
  missionsForDate,
  tierFor,
  xpForGame,
  type MissionDef,
} from '../engine/progression'

/** Engine versions the server can verify. Add old versions here when rules change. */
export const SUPPORTED_ENGINE_VERSIONS = [ENGINE_VERSION]
const RANKED_MODES = ['flow', 'daily'] as const
type RankedMode = (typeof RANKED_MODES)[number]

export const api = new Hono<Env>()

api.use('*', async (c, next) => {
  const u = await resolveUser(c)
  c.header('Cache-Control', 'no-store')
  // 원브레인월드 회원만 이용 (MEMBERS_ONLY=1): 손님 토큰은 막되 지우지 않게 401 이 아닌 403 으로 알림
  if (u && u.provider === 'guest' && membersOnly(c.env) && !/^\/api\/(health|access|auth\/)/.test(c.req.path)) {
    return c.json({ error: 'members_only' }, 403)
  }
  c.set('user', u)
  await next()
})

const err = (c: any, status: number, code: string, extra: object = {}) => c.json({ error: code, ...extra }, status)

function requireUser(c: any): AuthUser | null {
  return c.get('user')
}

async function limited(c: any, user: AuthUser | null, settings?: ServerSettings): Promise<boolean> {
  const s = settings || (await loadSettings(c.env.DB))
  const key = user ? `u:${user.id}` : `ip:${c.req.header('cf-connecting-ip') || 'local'}`
  return !(await rateLimit(c.env.DB, key, s.rateLimitPerMin))
}

async function creditBalance(db: D1Database, userId: number): Promise<number> {
  const r = await db.prepare('SELECT COALESCE(SUM(amount),0) AS b FROM credit_ledger WHERE user_id = ?').bind(userId).first<{ b: number }>()
  return r?.b ?? 0
}

async function earnedToday(db: D1Database, userId: number, day: string): Promise<number> {
  const r = await db
    .prepare(`SELECT COALESCE(SUM(amount),0) AS e FROM credit_ledger WHERE user_id = ? AND day = ? AND reason IN ('mission','level_up','best_record')`)
    .bind(userId, day)
    .first<{ e: number }>()
  return r?.e ?? 0
}

/**
 * Idempotent credit grant. `ref` is unique, so repeated calls never pay twice.
 * Capped reasons are trimmed to the remaining daily allowance.
 * Returns the amount actually granted (0 if already granted / capped).
 */
async function grantCredits(
  db: D1Database,
  settings: ServerSettings,
  userId: number,
  amount: number,
  reason: string,
  ref: string,
  now: number
): Promise<{ granted: number; duplicate: boolean }> {
  const day = kstDate(now)
  let amt = Math.max(0, Math.floor(amount))
  if (['mission', 'level_up', 'best_record'].includes(reason)) {
    const left = Math.max(0, settings.dailyCreditCap - (await earnedToday(db, userId, day)))
    amt = Math.min(amt, left)
  }
  const r = await db
    .prepare('INSERT OR IGNORE INTO credit_ledger (user_id, amount, reason, ref, day, is_test, created_at) VALUES (?,?,?,?,?,1,?)')
    .bind(userId, amt, reason, ref, day, now)
    .run()
  const inserted = (r.meta?.changes ?? 0) > 0
  return { granted: inserted ? amt : 0, duplicate: !inserted }
}

/** 로컬 지급 뒤 월드 회원이면 월드 지갑에도 보낸다 (스위치 켜졌을 때만). */
async function grantBoth(c: any, settings: ServerSettings, u: AuthUser, amount: number, reason: string, ref: string, now: number): Promise<{ granted: number; duplicate: boolean; world: WorldGrantOutcome | null }> {
  const g = await grantCredits(c.env.DB, settings, u.id, amount, reason, ref, now)
  if (!g.granted || !worldSubOf(u)) return { ...g, world: null }
  return { ...g, world: await sendWorldGrant(c.env, u, g.granted, reason, ref) }
}
const worldNote = (w: WorldGrantOutcome | null) => (w ? { state: w.state, granted: w.granted, limited: w.limited } : null)

function publicUser(u: AuthUser, credits: number) {
  const lv = levelFromXp(u.xp)
  return {
    id: u.id,
    nickname: u.nickname,
    avatar: u.avatar,
    charId: u.char_id ?? null,
    provider: u.provider,
    xp: u.xp,
    level: lv.level,
    levelXp: lv.into,
    levelNeed: lv.need,
    tier: tierFor(lv.level),
    bestScore: u.best_score,
    credits,
    creditsAreTest: true,
    /** 원브레인월드 지갑 연결 (월드 회원 + 지급 스위치 켜짐) */
    worldWallet: u.provider === 'world',
  }
}

api.route('/stroop', stroopApi)
api.route('/memory', memoryApi)
api.route('/bubble', bubbleApi)
api.route('/hidden', hiddenApi)

/* ------------------------------------------------------------------ health */
api.get('/health', (c) => c.json({ ok: true, engineVersion: ENGINE_VERSION, supported: SUPPORTED_ENGINE_VERSIONS, time: Date.now() }))

/* ------------------------------------------------------------ access info */
api.get('/access', (c) => c.json({ membersOnly: membersOnly(c.env), worldLogin: 'https://world.ilovebrain.kr/hub', worldWallet: worldApiOn(c.env) }))

/* -------------------------------------------------------------------- auth */
api.post('/auth/guest', async (c) => {
  if (membersOnly(c.env)) return err(c, 403, 'members_only')
  if (await limited(c, null)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const nickname = cleanNickname(body?.nickname) || `플레이어${Math.floor(1000 + Math.random() * 9000)}`
  const avatar = Number.isInteger(body?.avatar) && body.avatar >= 0 && body.avatar < 12 ? body.avatar : Math.floor(Math.random() * 12)
  const token = randomToken()
  const now = Date.now()
  const r = await c.env.DB.prepare(
    'INSERT INTO users (token_hash, provider, nickname, avatar, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, nickname, avatar, xp, best_score, provider'
  )
    .bind(await sha256Hex(token), 'guest', nickname, avatar, now, now)
    .first<AuthUser>()
  return c.json({ token, user: publicUser(r!, 0) })
})

/* --------------------------------------------- 뉴로메트릭 멤버십 앱 회원 연결 */
// The app signs a short-lived ticket (see src/server/member-link.ts). The browser
// sends it here once with its current guest token (if any) and gets a member token.
// 원브레인월드 회원 입장권(sub "w…")도 같은 주소로 받는다 — sub 첫 글자로 서명 키를 고르고, 그 키로 검증한다.
async function memberAuth(c: Context<Env>) {
  if (await limited(c, null)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => null)
  const kind = ticketKind(body?.ticket)
  const secret = kind === 'world' ? c.env.TRAINING_TOKEN_SECRET_WORLD : c.env.TRAINING_TOKEN_SECRET
  if (!secret || secret.length < 32) return err(c, 503, 'not_configured')
  const v = await verifyTicket(body?.ticket, secret)
  if (!v.ok) return err(c, 401, v.error)
  if ((v.payload.sub[0] === 'w') !== (kind === 'world')) return err(c, 401, 'invalid_ticket')
  // each ticket works once (the browser strips it from the address right away)
  const now = Date.now()
  await c.env.DB.prepare('DELETE FROM used_tickets WHERE exp < ?').bind(now).run()
  const used = await c.env.DB.prepare('INSERT OR IGNORE INTO used_tickets (hash, exp) VALUES (?, ?)').bind(await sha256Hex(body.ticket), v.payload.exp).run()
  if ((used.meta?.changes ?? 0) === 0) return err(c, 401, 'ticket_used')
  const cur = requireUser(c)
  const r = await linkMember(c, cur, v.payload, kind)
  if ('error' in r) return err(c, 403, r.error)
  const u = await c.env.DB.prepare('SELECT id, nickname, avatar, xp, best_score, provider, external_id, char_id FROM users WHERE id = ?').bind(r.userId).first<AuthUser>()
  return c.json({ token: r.token, user: publicUser(u!, await creditBalance(c.env.DB, r.userId)), created: r.created, upgraded: r.upgraded })
}
api.post('/auth/neuro', memberAuth)
api.post('/auth/member', memberAuth)

/* ---------------------------------------------------------------------- me */
api.get('/me', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  await c.env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(Date.now(), u.id).run()
  scheduleJobs(c)
  return c.json({ user: publicUser(u, await creditBalance(c.env.DB, u.id)) })
})

/** 원브레인월드 지갑 잔액 (월드 회원 + 스위치 켜짐일 때만, 화면 표시용) */
api.get('/world/balance', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  if (!worldSubOf(u)) return c.json({ linked: false })
  if (!worldApiOn(c.env)) return c.json({ linked: true, on: false })
  const b = await worldBalance(c.env, u)
  if (!b || 'error' in b) return c.json({ linked: true, on: true, error: (b as any)?.error || 'error' })
  return c.json({ linked: true, on: true, ...b })
})

api.patch('/me', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => null)
  // members use the nickname from the 뉴로메트릭 app / 원브레인월드 (refreshed on every entry) — not editable here
  if ((u.provider === 'neuro' || u.provider === 'world') && body?.nickname !== undefined && body.nickname !== u.nickname) return err(c, 403, 'nickname_managed')
  const nickname = body?.nickname !== undefined ? cleanNickname(body.nickname) : u.nickname
  if (!nickname) return err(c, 400, 'invalid_nickname')
  const avatar = body?.avatar !== undefined ? body.avatar : u.avatar
  if (!Number.isInteger(avatar) || avatar < 0 || avatar >= 12) return err(c, 400, 'invalid_avatar')
  await c.env.DB.prepare('UPDATE users SET nickname = ?, avatar = ? WHERE id = ?').bind(nickname, avatar, u.id).run()
  return c.json({ user: publicUser({ ...u, nickname, avatar }, await creditBalance(c.env.DB, u.id)) })
})

/* ---------------------------------------------------------------- sessions */
api.post('/sessions', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const mode: RankedMode = body?.mode === 'daily' ? 'daily' : 'flow'
  const now = Date.now()
  const date = kstDate(now)
  const seed = mode === 'daily' ? dailySeed(date) : randomU32()
  const id = randomToken(16)
  await c.env.DB.prepare(
    'INSERT INTO sessions (id, user_id, mode, seed, engine_version, challenge_date, started_at) VALUES (?,?,?,?,?,?,?)'
  )
    .bind(id, u.id, mode, seed, ENGINE_VERSION, mode === 'daily' ? date : null, now)
    .run()
  return c.json({ sessionId: id, seed, mode, engineVersion: ENGINE_VERSION, challengeDate: mode === 'daily' ? date : null })
})

interface SessionRow {
  id: string
  user_id: number
  mode: RankedMode
  seed: number
  engine_version: string
  status: string
  reject_reason: string | null
  started_at: number
  score: number | null
  xp_awarded: number | null
  is_best: number
}

api.post('/sessions/:id/submit', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  const settings = await loadSettings(c.env.DB)
  if (await limited(c, u, settings)) return err(c, 429, 'rate_limited')
  const id = c.req.param('id')
  const sess = await c.env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND user_id = ?').bind(id, u.id).first<SessionRow>()
  if (!sess) return err(c, 404, 'session_not_found')

  // Idempotent re-submission: return the stored outcome, never re-award.
  if (sess.status === 'verified') return c.json({ status: 'verified', duplicate: true, score: sess.score, xp: sess.xp_awarded, isBest: !!sess.is_best })
  if (sess.status === 'rejected') return err(c, 409, 'session_rejected', { reason: sess.reject_reason })

  const body = await c.req.json().catch(() => null)
  const moves = body?.moves as Move[]
  const claimedScore = body?.score
  if (!Array.isArray(moves) || moves.length === 0 || moves.length > 20000) return err(c, 400, 'invalid_moves')
  if (body?.engineVersion !== sess.engine_version || !SUPPORTED_ENGINE_VERSIONS.includes(sess.engine_version)) return err(c, 400, 'engine_version_mismatch')

  const now = Date.now()
  const reject = async (reason: string) => {
    await c.env.DB.prepare("UPDATE sessions SET status='rejected', reject_reason=?, submitted_at=? WHERE id=? AND status='open'").bind(reason, now, id).run()
    return err(c, 422, 'rejected', { reason })
  }
  if (now - sess.started_at > settings.maxSessionAgeMs) return reject('session_expired')
  if (now - sess.started_at < moves.length * settings.minMsPerMove) return reject('too_fast')

  const rep = replay(sess.seed, sess.mode, moves)
  if (!rep.valid) return reject(rep.error || 'invalid_replay')
  const st = rep.state
  if (!st.over) return err(c, 400, 'game_not_over')
  if (typeof claimedScore === 'number' && claimedScore !== st.score) return reject('score_mismatch')

  const day = kstDate(now)
  const isBest = st.score > u.best_score
  const xp = xpForGame({
    score: st.score,
    cellsPlaced: st.stats.cellsPlaced,
    linesCleared: st.stats.linesCleared,
    blocksCleared: st.stats.blocksCleared,
    maxCombo: st.stats.maxCombo,
    perfectClears: st.stats.perfectClears,
    isBest,
  })

  // Atomic state transition: only the first successful submit flips open→verified.
  const upd = await c.env.DB.prepare(
    `UPDATE sessions SET status='verified', submitted_at=?, score=?, moves_count=?, lines_cleared=?, blocks_cleared=?,
       cells_placed=?, max_combo=?, perfect_clears=?, xp_awarded=?, is_best=?, day=?, week=?, month=?
     WHERE id=? AND status='open'`
  )
    .bind(now, st.score, moves.length, st.stats.linesCleared, st.stats.blocksCleared, st.stats.cellsPlaced, st.stats.maxCombo,
      st.stats.perfectClears, xp, isBest ? 1 : 0, day, kstWeek(now), kstMonth(now), id)
    .run()
  if ((upd.meta?.changes ?? 0) === 0) return c.json({ status: 'verified', duplicate: true })

  const before = levelFromXp(u.xp)
  const after = levelFromXp(u.xp + xp)
  await c.env.DB.prepare('UPDATE users SET xp = xp + ?, best_score = MAX(best_score, ?), last_seen = ? WHERE id = ?').bind(xp, st.score, now, u.id).run()

  const rewards: { reason: string; amount: number }[] = []
  for (let lv = before.level + 1; lv <= after.level; lv++) {
    const g = await grantBoth(c, settings, u, settings.levelUpReward, 'level_up', `levelup:${u.id}:${lv}`, now)
    if (g.granted) rewards.push({ reason: `레벨 ${lv} 달성`, amount: g.granted, world: worldNote(g.world) } as any)
  }
  if (isBest && u.best_score > 0) {
    const g = await grantBoth(c, settings, u, settings.bestRecordReward, 'best_record', `best:${u.id}:${day}`, now)
    if (g.granted) rewards.push({ reason: '최고 기록 갱신', amount: g.granted, world: worldNote(g.world) } as any)
  }

  return c.json({
    status: 'verified',
    score: st.score,
    stats: st.stats,
    xp,
    isBest,
    levelBefore: before.level,
    levelAfter: after.level,
    rewards,
    user: publicUser({ ...u, xp: u.xp + xp, best_score: Math.max(u.best_score, st.score) }, await creditBalance(c.env.DB, u.id)),
  })
})

/* ---------------------------------------------------------------- rankings */
/**
 * 전체(종합) 순위 = 게임별 순위 점수의 합.
 *  - 블록 맞추기: 기간 안 한 판 최고 점수 (FLOW)
 *  - 색깔 맞히기·기억의 마을·버블바다·숨은그림: 기간 안 단계별 최고 점수의 합
 * 챌린지(오늘의 기억 등)는 합산하지 않는다. 동점이면 먼저 도달한 사람이 위.
 */
const OVERALL_GAMES = ['blockflow', 'stroop', 'memory', 'bubble', 'hidden'] as const
function overallSql(period: string, key: string) {
  const col = period === 'day' ? 's.day=?' : period === 'week' ? 's.week=?' : period === 'month' ? 's.month=?' : ''
  const w = (extra = '') => `s.status='verified' AND ${NOT_HIDDEN_S}${extra}${col ? ' AND ' + col : ''}`
  const perStage = (game: string, table: string, extra = '') =>
    `SELECT user_id, SUM(best) AS score, MAX(at) AS at, '${game}' AS game FROM (
       SELECT s.user_id, s.stage, MAX(s.score) AS best, MAX(s.submitted_at) AS at FROM ${table} s WHERE ${w(extra)} GROUP BY s.user_id, s.stage
     ) GROUP BY user_id`
  const g = [
    `SELECT s.user_id, MAX(s.score) AS score, MAX(s.submitted_at) AS at, 'blockflow' AS game FROM sessions s WHERE ${w(" AND s.mode='flow'")} GROUP BY s.user_id`,
    perStage('stroop', 'stroop_sessions'),
    perStage('memory', 'memory_sessions', ' AND s.stage > 0'),
    perStage('bubble', 'bubble_sessions', ' AND s.stage > 0'),
    perStage('hidden', 'hidden_sessions'),
  ].join(' UNION ALL ')
  return { cte: `g AS (${g})`, binds: col ? OVERALL_GAMES.map(() => key) : [] }
}

api.get('/rankings/overall', async (c) => {
  const u = requireUser(c)
  const period = c.req.query('period') || 'day'
  if (!['day', 'week', 'month', 'all'].includes(period)) return err(c, 400, 'invalid_period')
  const now = Date.now()
  const key = period === 'day' ? kstDate(now) : period === 'week' ? kstWeek(now) : period === 'month' ? kstMonth(now) : null
  const { cte, binds } = overallSql(period, key || '')
  const rankedSql = `WITH ${cte},
    tot AS (SELECT user_id, SUM(score) AS total, COUNT(*) AS games, MAX(at) AS at FROM g WHERE score > 0 GROUP BY user_id),
    ranked AS (SELECT t.*, ROW_NUMBER() OVER (ORDER BY t.total DESC, t.at ASC, t.user_id ASC) AS rank FROM tot t)
    SELECT r.rank, r.user_id, r.total, r.games, u.nickname, u.avatar, u.char_id, u.xp FROM ranked r JOIN users u ON u.id = r.user_id`
  scheduleJobs(c)
  const top = await c.env.DB.prepare(rankedSql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  const me = u ? await c.env.DB.prepare(rankedSql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>() : null
  const n = await c.env.DB.prepare(`WITH ${cte} SELECT COUNT(DISTINCT user_id) AS n FROM g WHERE score > 0`).bind(...binds).first<{ n: number }>()
  const byGame = u ? await c.env.DB.prepare(`WITH ${cte} SELECT game, score FROM g WHERE user_id = ? AND score > 0`).bind(...binds, u.id).all<{ game: string; score: number }>() : null
  const map = (r: any) => ({
    rank: r.rank,
    userId: r.user_id,
    nickname: r.nickname,
    avatar: r.avatar,
    charId: r.char_id ?? null,
    level: levelFromXp(r.xp).level,
    score: r.total,
    games: r.games,
  })
  const breakdown: Record<string, number> = {}
  for (const r of byGame?.results || []) breakdown[r.game] = r.score
  return c.json({
    period,
    mode: 'overall',
    key,
    participants: n?.n ?? 0,
    top: (top.results || []).map(map),
    me: me ? { ...map(me), breakdown } : null,
  })
})

api.get('/rankings', async (c) => {
  const u = requireUser(c)
  const period = c.req.query('period') || 'day'
  const mode: RankedMode = c.req.query('mode') === 'daily' ? 'daily' : 'flow'
  const now = Date.now()
  let where = `s.status='verified' AND s.mode=? AND ${NOT_HIDDEN_S}`
  const binds: any[] = [mode]
  let key: string | null = null
  if (mode === 'daily') {
    key = c.req.query('date') || kstDate(now)
    where += ' AND s.challenge_date=?'
    binds.push(key)
  } else if (period === 'day') {
    key = kstDate(now)
    where += ' AND s.day=?'
    binds.push(key)
  } else if (period === 'week') {
    key = c.req.query('week') || kstWeek(now)
    where += ' AND s.week=?'
    binds.push(key)
  } else if (period === 'month') {
    key = kstMonth(now)
    where += ' AND s.month=?'
    binds.push(key)
  } else if (period !== 'all') return err(c, 400, 'invalid_period')

  // Tie-break: higher score first; equal scores → whoever reached it first
  // (earlier submitted_at); then lower session id for total determinism.
  const sql = `
    WITH best AS (
      SELECT s.user_id, s.score, s.submitted_at, s.id,
             ROW_NUMBER() OVER (PARTITION BY s.user_id ORDER BY s.score DESC, s.submitted_at ASC, s.id ASC) AS rn
      FROM sessions s WHERE ${where}
    ), ranked AS (
      SELECT b.user_id, b.score, b.submitted_at,
             ROW_NUMBER() OVER (ORDER BY b.score DESC, b.submitted_at ASC, b.id ASC) AS rank
      FROM best b WHERE b.rn = 1
    )
    SELECT r.rank, r.user_id, r.score, r.submitted_at, u.nickname, u.avatar, u.char_id, u.xp
    FROM ranked r JOIN users u ON u.id = r.user_id`
  scheduleJobs(c)
  const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  let me = null
  if (u) {
    me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>()
  }
  const total = await c.env.DB.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM sessions s WHERE ${where}`).bind(...binds).first<{ n: number }>()
  const map = (r: any) => ({
    rank: r.rank,
    userId: r.user_id,
    nickname: r.nickname,
    avatar: r.avatar,
    charId: r.char_id ?? null,
    level: levelFromXp(r.xp).level,
    score: r.score,
    at: r.submitted_at,
  })
  return c.json({
    period: mode === 'daily' ? 'challenge' : period,
    mode,
    key,
    participants: total?.n ?? 0,
    top: (top.results || []).map(map),
    me: me ? map(me) : null,
  })
})

/* ---------------------------------------------------------------- missions */
async function missionProgress(db: D1Database, userId: number, day: string) {
  const agg = await db
    .prepare(
      `SELECT COUNT(*) AS games, COALESCE(MAX(score),0) AS bestScoreInGame, COALESCE(MAX(max_combo),0) AS maxCombo,
              COALESCE(SUM(blocks_cleared),0) AS blocksCleared, COALESCE(SUM(lines_cleared),0) AS linesCleared,
              COALESCE(SUM(is_best),0) AS newBest
       FROM sessions WHERE user_id = ? AND status='verified' AND day = ?`
    )
    .bind(userId, day)
    .first<Record<string, number>>()
  return agg || {}
}

async function missionList(c: any, u: AuthUser, settings: ServerSettings) {
  const now = Date.now()
  const day = kstDate(now)
  const defs = missionsForDate(day)
  const prog = await missionProgress(c.env.DB, u.id, day)
  const claimed = await c.env.DB.prepare("SELECT ref FROM credit_ledger WHERE user_id = ? AND reason='mission' AND day = ?").bind(u.id, day).all()
  const claimedRefs = new Set((claimed.results || []).map((r: any) => r.ref))
  return {
    day,
    missions: defs.map((m: MissionDef) => {
      const value = Math.min(prog[m.metric] ?? 0, m.target)
      return {
        id: m.id,
        title: m.title,
        target: m.target,
        value,
        reward: settings.missionRewards[m.id] ?? m.reward,
        done: value >= m.target,
        claimed: claimedRefs.has(`mission:${u.id}:${day}:${m.id}`),
      }
    }),
    earnedToday: await earnedToday(c.env.DB, u.id, day),
    dailyCap: settings.dailyCreditCap,
  }
}

api.get('/missions', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  return c.json(await missionList(c, u, await loadSettings(c.env.DB)))
})

api.post('/missions/:id/claim', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  const settings = await loadSettings(c.env.DB)
  if (await limited(c, u, settings)) return err(c, 429, 'rate_limited')
  const list = await missionList(c, u, settings)
  const m = list.missions.find((x: any) => x.id === c.req.param('id'))
  if (!m) return err(c, 404, 'mission_not_today')
  if (!m.done) return err(c, 400, 'mission_not_completed')
  if (m.claimed) return err(c, 409, 'already_claimed')
  const g = await grantBoth(c, settings, u, m.reward, 'mission', `mission:${u.id}:${list.day}:${m.id}`, Date.now())
  if (g.duplicate) return err(c, 409, 'already_claimed')
  return c.json({ granted: g.granted, capped: g.granted < m.reward, credits: await creditBalance(c.env.DB, u.id), world: worldNote(g.world) })
})

/* ------------------------------------------------------------ weekly reward */
function previousWeekKey(now: number): string {
  return kstWeek(now - 7 * 86400000)
}

async function weeklyRankOf(db: D1Database, userId: number, week: string): Promise<number | null> {
  const r = await db
    .prepare(
      `WITH best AS (
         SELECT user_id, score, submitted_at, id,
                ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY score DESC, submitted_at ASC, id ASC) rn
         FROM sessions WHERE status='verified' AND mode='flow' AND week=?
       ), ranked AS (
         SELECT user_id, ROW_NUMBER() OVER (ORDER BY score DESC, submitted_at ASC, id ASC) AS rank FROM best WHERE rn=1
       ) SELECT rank FROM ranked WHERE user_id=?`
    )
    .bind(week, userId)
    .first<{ rank: number }>()
  return r?.rank ?? null
}

api.get('/rewards', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  const settings = await loadSettings(c.env.DB)
  const now = Date.now()
  const week = previousWeekKey(now)
  const rank = await weeklyRankOf(c.env.DB, u.id, week)
  const amount = rank && rank <= settings.weeklyRankRewards.length ? settings.weeklyRankRewards[rank - 1] : 0
  const claimed = await c.env.DB.prepare('SELECT 1 AS x FROM credit_ledger WHERE ref = ?').bind(`weekly:${u.id}:${week}`).first()
  const ledger = await c.env.DB.prepare('SELECT amount, reason, ref, created_at FROM credit_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 30').bind(u.id).all()
  return c.json({
    credits: await creditBalance(c.env.DB, u.id),
    creditsAreTest: true,
    weekly: { week, rank, amount, claimed: !!claimed, rewardTable: settings.weeklyRankRewards },
    missions: await missionList(c, u, settings),
    ledger: ledger.results || [],
    policy: { dailyCap: settings.dailyCreditCap, levelUpReward: settings.levelUpReward, bestRecordReward: settings.bestRecordReward },
  })
})

api.post('/rewards/weekly/claim', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  const settings = await loadSettings(c.env.DB)
  if (await limited(c, u, settings)) return err(c, 429, 'rate_limited')
  const now = Date.now()
  const week = previousWeekKey(now)
  const rank = await weeklyRankOf(c.env.DB, u.id, week)
  if (!rank || rank > settings.weeklyRankRewards.length) return err(c, 400, 'not_eligible')
  const g = await grantBoth(c, settings, u, settings.weeklyRankRewards[rank - 1], 'weekly_rank', `weekly:${u.id}:${week}`, now)
  if (g.duplicate) return err(c, 409, 'already_claimed')
  return c.json({ granted: g.granted, rank, week, credits: await creditBalance(c.env.DB, u.id), world: worldNote(g.world) })
})

/* ------------------------------------------------------------------- stats */
api.get('/stats', async (c) => {
  const u = requireUser(c)
  if (!u) return err(c, 401, 'unauthorized')
  const now = Date.now()
  const db = c.env.DB
  const agg = await db
    .prepare(
      `SELECT COUNT(*) AS games, COALESCE(MAX(score),0) AS best, COALESCE(AVG(score),0) AS avg, COALESCE(MAX(max_combo),0) AS maxCombo,
              COALESCE(SUM(blocks_cleared),0) AS blocks, COALESCE(SUM(lines_cleared),0) AS lines, COALESCE(SUM(perfect_clears),0) AS perfects,
              COALESCE(MAX(CASE WHEN day=? THEN score END),0) AS today,
              COALESCE(MAX(CASE WHEN week=? THEN score END),0) AS week,
              COALESCE(MAX(CASE WHEN month=? THEN score END),0) AS month
       FROM sessions WHERE user_id=? AND status='verified'`
    )
    .bind(kstDate(now), kstWeek(now), kstMonth(now), u.id)
    .first<any>()
  const recent = await db
    .prepare("SELECT score, max_combo, submitted_at, mode FROM sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 30")
    .bind(u.id)
    .all<any>()
  const lv = levelFromXp(u.xp)
  return c.json({
    games: agg.games,
    best: agg.best,
    average: Math.round(agg.avg),
    maxCombo: agg.maxCombo,
    blocksCleared: agg.blocks,
    linesCleared: agg.lines,
    perfectClears: agg.perfects,
    todayBest: agg.today,
    weekBest: agg.week,
    monthBest: agg.month,
    level: lv.level,
    tier: tierFor(lv.level),
    xp: u.xp,
    recent: (recent.results || []).reverse(),
  })
})

/* ------------------------------------------------------------------- admin */
function adminOk(c: any): boolean {
  const key = c.env.ADMIN_KEY
  const given = c.req.header('x-admin-key') || ''
  return !!key && key.length >= 16 && safeEqual(given, key)
}

/** 원브레인월드 정리 작업을 바로 실행 (관리자 · 시험/운영 점검용): 못 보낸 지급 재전송 → 회원 상태 확인 → 30일 지난 기록 삭제 */
api.post('/admin/world/run', async (c) => {
  if (!adminOk(c)) return err(c, 403, 'forbidden')
  const now = Date.now()
  const flushed = await flushGrants(c.env)
  const status = await checkStatuses(c.env, now)
  const purged = await purgeDue(c.env.DB, now)
  const pending = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM world_grants WHERE status='pending'").first<{ n: number }>()
  const failed = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM world_grants WHERE status='failed'").first<{ n: number }>()
  return c.json({ on: worldApiOn(c.env), membersOnly: membersOnly(c.env), flushed, status, purged, pending: pending?.n ?? 0, failed: failed?.n ?? 0 })
})

api.get('/admin/settings', async (c) => {
  if (!adminOk(c)) return err(c, 403, 'forbidden')
  return c.json(await loadSettings(c.env.DB))
})

api.put('/admin/settings', async (c) => {
  if (!adminOk(c)) return err(c, 403, 'forbidden')
  const patch = validateSettingsPatch(await c.req.json().catch(() => null))
  if (typeof patch === 'string') return err(c, 400, 'invalid_settings', { detail: patch })
  const now = Date.now()
  const stmts = Object.entries(patch).map(([k, v]) =>
    c.env.DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').bind(k, JSON.stringify(v), now)
  )
  if (stmts.length) await c.env.DB.batch(stmts)
  return c.json(await loadSettings(c.env.DB))
})
