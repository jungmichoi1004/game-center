/**
 * BRAIN TOUCH : 기억의 마을 API (mounted at /api/memory).
 *
 * - The server issues the seed; rounds are regenerated on submit and every tap
 *   is replayed through the shared engine (client score is never trusted).
 * - A stage can only be started when the previous playable stage was cleared
 *   (목표 점수 미달 시 다음 단계 진입 불가). Replays are unlimited.
 * - Stage 0 = 오늘의 기억: same seed for everyone per KST day.
 */
import { NOT_HIDDEN, NOT_HIDDEN_S } from './world'
import { Hono } from 'hono'
import type { Env, AuthUser } from './auth'
import { loadSettings } from './config'
import { awardForSubmission } from './rewards'
import { randomToken, randomU32, rateLimit } from './util'
import { dailySeed, kstDate, kstMonth, kstWeek, levelFromXp } from '../engine/progression'
import {
  AVAILABLE_STAGES,
  KINDS,
  MEMORY_ENGINE_VERSION,
  MIN_TAP_MS,
  STAGES,
  STAGE_COUNT,
  displayMs,
  generateRounds,
  isStageUnlocked,
  nextAvailable,
  prevAvailable,
  replayMemory,
  starsFor,
  xpForMemory,
} from '../memory/engine'
import { memTargets } from '../memory/targets'

export const memoryApi = new Hono<Env>()
const err = (c: any, status: number, code: string, extra: object = {}) => c.json({ error: code, ...extra }, status)

async function limited(c: any, u: AuthUser): Promise<boolean> {
  const s = await loadSettings(c.env.DB)
  return !(await rateLimit(c.env.DB, `u:${u.id}`, s.rateLimitPerMin))
}

interface ProgressRow {
  stage: number
  best_score: number
  stars: number
  plays: number
  cleared_at: number | null
}
async function progressMap(db: D1Database, userId: number): Promise<Map<number, ProgressRow>> {
  const r = await db.prepare('SELECT stage, best_score, stars, plays, cleared_at FROM memory_progress WHERE user_id = ? AND stage > 0').bind(userId).all<ProgressRow>()
  return new Map((r.results || []).map((x) => [x.stage, x]))
}
const passOf = (n: number) => memTargets(n).pass
export const unlocked = (map: Map<number, ProgressRow>, n: number) => isStageUnlocked(map, n, passOf)

function stageList(map: Map<number, ProgressRow>) {
  return STAGES.map((s) => {
    const p = map.get(s.n)
    return {
      stage: s.n,
      chapter: s.chapter,
      boss: s.boss,
      available: s.available,
      targets: s.available ? memTargets(s.n) : null,
      best: p?.best_score ?? 0,
      stars: p?.stars ?? 0,
      plays: p?.plays ?? 0,
      cleared: !!p?.cleared_at || (s.available && (p?.best_score ?? 0) >= passOf(s.n)),
      unlocked: unlocked(map, s.n),
    }
  })
}

const dailyKey = (now: number) => kstDate(now)
const dailySeedFor = (date: string) => dailySeed('memory-village:' + date)

memoryApi.use('*', async (c, next) => {
  if (!c.get('user')) return err(c, 401, 'unauthorized')
  await next()
})

/* ---------------------------------------------------------------- progress */
memoryApi.get('/progress', async (c) => {
  const u = c.get('user')!
  const now = Date.now()
  const list = stageList(await progressMap(c.env.DB, u.id))
  const avail = list.filter((s) => s.available)
  const cleared = avail.filter((s) => s.cleared).length
  const stars = avail.reduce((a, s) => a + s.stars, 0)
  const rec = avail.find((s) => s.unlocked && !s.cleared) || avail.find((s) => s.stars < 3) || avail[avail.length - 1]
  const agg = await c.env.DB.prepare(
    `SELECT MAX(span_seq) AS sq, MAX(span_digits) AS sd, MAX(span_path) AS sp, COUNT(DISTINCT day) AS days FROM memory_sessions WHERE user_id=? AND status='verified'`
  )
    .bind(u.id)
    .first<{ sq: number | null; sd: number | null; sp: number | null; days: number }>()
  const recent = await c.env.DB.prepare(`SELECT accuracy FROM memory_sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 10`).bind(u.id).all<{ accuracy: number }>()
  const accs = (recent.results || []).map((r) => r.accuracy)
  const daily = await c.env.DB.prepare(`SELECT MAX(score) AS best, COUNT(*) AS n FROM memory_sessions WHERE user_id=? AND status='verified' AND stage=0 AND challenge_date=?`)
    .bind(u.id, dailyKey(now))
    .first<{ best: number | null; n: number }>()
  return c.json({
    engineVersion: MEMORY_ENGINE_VERSION,
    stages: list,
    summary: {
      cleared,
      playable: avail.length,
      total: STAGE_COUNT,
      stars,
      maxStars: avail.length * 3,
      recommended: rec.stage,
      bestScore: Math.max(0, ...avail.map((s) => s.best)),
      span: Math.max(agg?.sq ?? 0, 0),
      spanDigits: agg?.sd ?? 0,
      spanPath: agg?.sp ?? 0,
      days: agg?.days ?? 0,
      memIndex: accs.length ? Math.round((accs.reduce((a, b) => a + b, 0) / accs.length) * 100) : null,
    },
    daily: { date: dailyKey(now), best: daily?.best ?? 0, plays: daily?.n ?? 0, targets: memTargets(0) },
  })
})

/* ---------------------------------------------------------------- sessions */
memoryApi.post('/sessions', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const stage = Number(body?.stage)
  if (!Number.isInteger(stage) || stage < 0 || stage > STAGE_COUNT) return err(c, 400, 'invalid_stage')
  const now = Date.now()
  let seed: number
  let challengeDate: string | null = null
  if (stage === 0) {
    challengeDate = dailyKey(now)
    seed = dailySeedFor(challengeDate)
  } else {
    if (!STAGES[stage - 1].available) return err(c, 403, 'stage_unavailable', { stage })
    const map = await progressMap(c.env.DB, u.id)
    if (!unlocked(map, stage)) {
      const prev = prevAvailable(stage)!
      return err(c, 403, 'stage_locked', { stage, requires: { stage: prev, score: passOf(prev), best: map.get(prev)?.best_score ?? 0 } })
    }
    seed = randomU32()
  }
  const id = randomToken(16)
  await c.env.DB.prepare('INSERT INTO memory_sessions (id, user_id, stage, seed, engine_version, started_at, challenge_date) VALUES (?,?,?,?,?,?,?)')
    .bind(id, u.id, stage, seed, MEMORY_ENGINE_VERSION, now, challengeDate)
    .run()
  return c.json({ sessionId: id, seed, stage, challengeDate, engineVersion: MEMORY_ENGINE_VERSION, targets: memTargets(stage) })
})

interface SessionRow {
  id: string
  user_id: number
  stage: number
  seed: number
  engine_version: string
  status: string
  reject_reason: string | null
  started_at: number
  score: number | null
  stars: number | null
  passed: number | null
  xp_awarded: number | null
  challenge_date: string | null
}

memoryApi.post('/sessions/:id/submit', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const settings = await loadSettings(c.env.DB)
  const id = c.req.param('id')
  const sess = await c.env.DB.prepare('SELECT * FROM memory_sessions WHERE id = ? AND user_id = ?').bind(id, u.id).first<SessionRow>()
  if (!sess) return err(c, 404, 'session_not_found')
  if (sess.status === 'verified') return c.json({ status: 'verified', duplicate: true, score: sess.score, stars: sess.stars, passed: !!sess.passed, xp: sess.xp_awarded })
  if (sess.status === 'rejected') return err(c, 409, 'session_rejected', { reason: sess.reject_reason })

  const body = await c.req.json().catch(() => null)
  if (body?.engineVersion !== sess.engine_version || sess.engine_version !== MEMORY_ENGINE_VERSION) return err(c, 400, 'engine_version_mismatch')
  const now = Date.now()
  const reject = async (reason: string) => {
    await c.env.DB.prepare("UPDATE memory_sessions SET status='rejected', reject_reason=?, submitted_at=? WHERE id=? AND status='open'").bind(reason, now, id).run()
    return err(c, 422, 'rejected', { reason })
  }
  if (now - sess.started_at > settings.maxSessionAgeMs) return reject('session_expired')

  const rep = replayMemory(sess.seed, sess.stage, body?.responses)
  if (!rep.valid) return reject(rep.error || 'invalid_replay')
  const run = rep.run!
  const m = rep.metrics!
  // timing plausibility: the game shows each memorise phase for a fixed time, then the
  // player needs time to answer. A finished game can't arrive faster than that.
  const inputMs = run.responses.reduce((a, r) => a + r[1], 0)
  const minMs = (displayMs(generateRounds(sess.seed, sess.stage)) + inputMs) * 0.8
  if (now - sess.started_at < minMs) return reject('too_fast')
  const botRounds = run.responses.filter(([taps, ms]) => taps.length >= 2 && ms < taps.length * MIN_TAP_MS).length
  if (botRounds > 1) return reject('implausible_speed')
  if (typeof body?.score === 'number' && body.score !== run.score) return reject('score_mismatch')

  const t = memTargets(sess.stage)
  const stars = starsFor(run.score, t)
  const passed = run.score >= t.pass
  const daily = sess.stage === 0
  const before = daily
    ? null
    : await c.env.DB.prepare('SELECT best_score, stars, cleared_at FROM memory_progress WHERE user_id=? AND stage=?')
        .bind(u.id, sess.stage)
        .first<{ best_score: number; stars: number; cleared_at: number | null }>()
  const prevBest = daily
    ? (await c.env.DB.prepare("SELECT MAX(score) AS b FROM memory_sessions WHERE user_id=? AND stage=0 AND status='verified' AND challenge_date=?").bind(u.id, sess.challenge_date).first<{ b: number | null }>())?.b ?? 0
    : before?.best_score ?? 0
  const firstClear = !daily && passed && !before?.cleared_at
  const xp = xpForMemory(run.score, stars, firstClear)
  const k = (kind: string) => m.kinds[kind as keyof typeof m.kinds]
  const upd = await c.env.DB.prepare(
    `UPDATE memory_sessions SET status='verified', submitted_at=?, score=?, stars=?, passed=?, accuracy=?, mem_index=?, span_seq=?, span_digits=?, span_path=?,
       where_units=?, where_correct=?, seq_units=?, seq_correct=?, digits_units=?, digits_correct=?, pairs_units=?, pairs_correct=?, path_units=?, path_correct=?,
       shop_units=?, shop_correct=?, names_units=?, names_correct=?, appt_units=?, appt_correct=?, change_units=?, change_correct=?,
       max_combo=?, hearts_left=?, xp_awarded=?, day=?, week=?, month=?
     WHERE id=? AND status='open'`
  )
    .bind(now, run.score, stars, passed ? 1 : 0, m.accuracy, m.memIndex, m.spanSeq || null, m.spanDigits || null, m.spanPath || null,
      ...KINDS.flatMap((kd) => [k(kd)?.units ?? null, k(kd)?.correct ?? null]),
      m.maxCombo, m.heartsLeft, xp, kstDate(now), kstWeek(now), kstMonth(now), id)
    .run()
  if ((upd.meta?.changes ?? 0) === 0) return c.json({ status: 'verified', duplicate: true })

  if (!daily)
    await c.env.DB.prepare(
      `INSERT INTO memory_progress (user_id, stage, best_score, stars, plays, cleared_at, updated_at) VALUES (?,?,?,?,1,?,?)
       ON CONFLICT(user_id, stage) DO UPDATE SET best_score = MAX(best_score, excluded.best_score), stars = MAX(stars, excluded.stars),
         plays = plays + 1, cleared_at = COALESCE(cleared_at, excluded.cleared_at), updated_at = excluded.updated_at`
    )
      .bind(u.id, sess.stage, run.score, stars, passed ? now : null, now)
      .run()
  await c.env.DB.prepare('UPDATE users SET xp = xp + ?, last_seen = ? WHERE id = ?').bind(xp, now, u.id).run()

  const award = await awardForSubmission(c, settings, u, { game: 'memory', stage: sess.stage, daily: daily, passed: passed, stars, xpGain: xp, now })
  const last = await c.env.DB.prepare("SELECT score FROM memory_sessions WHERE user_id=? AND stage=? AND status='verified' AND id<>? ORDER BY submitted_at DESC LIMIT 1")
    .bind(u.id, sess.stage, id)
    .first<{ score: number }>()
  let next: { stage: number; unlocked: boolean; newlyUnlocked: boolean } | null = null
  if (!daily) {
    const nx = nextAvailable(sess.stage)
    if (nx) next = { stage: nx, unlocked: unlocked(await progressMap(c.env.DB, u.id), nx), newlyUnlocked: firstClear }
  }
  return c.json({
    status: 'verified',
    stage: sess.stage,
    score: run.score,
    stars,
    passed,
    targets: t,
    prevBest,
    isBest: run.score > prevBest,
    lastScore: last?.score ?? null,
    firstClear,
    xp,
    levelBefore: levelFromXp(u.xp).level,
    levelAfter: levelFromXp(u.xp + xp).level,
    next,
    metrics: m,
    rewards: award.rewards,
    credits: award.credits,
  })
})

/* ------------------------------------------------------------------- stats */
memoryApi.get('/stats', async (c) => {
  const u = c.get('user')!
  const now = Date.now()
  const sumKinds = (since: number | null) =>
    c.env.DB.prepare(
      `SELECT COUNT(*) AS games, AVG(accuracy) AS acc, MAX(span_seq) AS sq, MAX(span_digits) AS sd, MAX(span_path) AS sp,
        SUM(where_units) AS wu, SUM(where_correct) AS wc, SUM(seq_units) AS su, SUM(seq_correct) AS sc, SUM(digits_units) AS du, SUM(digits_correct) AS dc,
        SUM(pairs_units) AS pu, SUM(pairs_correct) AS pc, SUM(path_units) AS tu, SUM(path_correct) AS tc,
        SUM(shop_units) AS hu, SUM(shop_correct) AS hc, SUM(names_units) AS nu, SUM(names_correct) AS nc,
        SUM(appt_units) AS au, SUM(appt_correct) AS ac, SUM(change_units) AS cu, SUM(change_correct) AS cc, COUNT(DISTINCT day) AS days
       FROM memory_sessions WHERE user_id=? AND status='verified' ${since ? 'AND submitted_at >= ?' : ''}`
    )
      .bind(...(since ? [u.id, since] : [u.id]))
      .first<any>()
  const pct = (cor: number | null, units: number | null) => (units ? Math.round(((cor || 0) / units) * 100) : null)
  const shape = (a: any) => ({
    games: a?.games ?? 0,
    days: a?.days ?? 0,
    memIndex: a?.acc === null || a?.acc === undefined ? null : Math.round(a.acc * 100),
    span: { seq: a?.sq ?? 0, digits: a?.sd ?? 0, path: a?.sp ?? 0 },
    kinds: { where: pct(a?.wc, a?.wu), seq: pct(a?.sc, a?.su), digits: pct(a?.dc, a?.du), pairs: pct(a?.pc, a?.pu), path: pct(a?.tc, a?.tu),
      shop: pct(a?.hc, a?.hu), names: pct(a?.nc, a?.nu), appt: pct(a?.ac, a?.au), change: pct(a?.cc, a?.cu) },
  })
  const all = shape(await sumKinds(null))
  const week = shape(await sumKinds(now - 7 * 86400000))
  const older = await c.env.DB.prepare(
    `SELECT AVG(accuracy) AS acc FROM memory_sessions WHERE user_id=? AND status='verified' AND submitted_at < ? AND submitted_at >= ?`
  )
    .bind(u.id, now - 21 * 86400000, now - 35 * 86400000)
    .first<{ acc: number | null }>()
  const recent = await c.env.DB.prepare(
    `SELECT id, stage, score, stars, passed, accuracy, mem_index, submitted_at FROM memory_sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 20`
  )
    .bind(u.id)
    .all<any>()
  return c.json({
    all,
    week,
    memIndex4wAgo: older?.acc === null || older?.acc === undefined ? null : Math.round(older.acc * 100),
    recent: (recent.results || []).map((x: any) => ({ stage: x.stage, score: x.score, stars: x.stars, passed: !!x.passed, accuracy: x.accuracy, memIndex: x.mem_index, at: x.submitted_at })),
  })
})

/* ---------------------------------------------------------------- rankings */
/** village ranking = sum of per-stage best in the period · daily = today's 오늘의 기억 best */
memoryApi.get('/rankings', async (c) => {
  const u = c.get('user')!
  const period = c.req.query('period') || 'week'
  const now = Date.now()
  const map = (x: any) => ({ rank: x.rank, userId: x.user_id, nickname: x.nickname, avatar: x.avatar, charId: x.char_id ?? null, level: levelFromXp(x.xp).level, score: x.total, stars: x.stars ?? 0, topStage: x.top_stage ?? 0 })
  if (period === 'daily') {
    const key = dailyKey(now)
    const sql = `WITH b AS (SELECT user_id, MAX(score) AS total, MIN(submitted_at) AS at FROM memory_sessions WHERE status='verified' AND stage=0 AND challenge_date=? AND ${NOT_HIDDEN} GROUP BY user_id),
      r AS (SELECT b.*, ROW_NUMBER() OVER (ORDER BY total DESC, at ASC, user_id ASC) AS rank FROM b)
      SELECT r.rank, r.user_id, r.total, u.nickname, u.avatar, u.char_id, u.xp FROM r JOIN users u ON u.id = r.user_id`
    const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(key).all<any>()
    const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(key, u.id).first<any>()
    return c.json({ period, key, participants: top.results?.length ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
  }
  let where = `s.status='verified' AND s.stage > 0 AND ${NOT_HIDDEN_S}`
  const binds: any[] = []
  let key: string | null = null
  if (period === 'day') (key = kstDate(now)), (where += ' AND s.day=?'), binds.push(key)
  else if (period === 'week') (key = kstWeek(now)), (where += ' AND s.week=?'), binds.push(key)
  else if (period === 'month') (key = kstMonth(now)), (where += ' AND s.month=?'), binds.push(key)
  else if (period !== 'all') return err(c, 400, 'invalid_period')
  const sql = `
    WITH per AS (SELECT s.user_id, s.stage, MAX(s.score) AS best, MAX(s.stars) AS st, MAX(s.submitted_at) AS at FROM memory_sessions s WHERE ${where} GROUP BY s.user_id, s.stage),
    tot AS (SELECT user_id, SUM(best) AS total, SUM(st) AS stars, MAX(stage) AS top_stage, MAX(at) AS at FROM per GROUP BY user_id),
    ranked AS (SELECT t.*, ROW_NUMBER() OVER (ORDER BY t.total DESC, t.stars DESC, t.at ASC, t.user_id ASC) AS rank FROM tot t)
    SELECT r.rank, r.user_id, r.total, r.stars, r.top_stage, u.nickname, u.avatar, u.char_id, u.xp FROM ranked r JOIN users u ON u.id = r.user_id`
  const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>()
  const n = await c.env.DB.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM memory_sessions s WHERE ${where}`).bind(...binds).first<{ n: number }>()
  return c.json({ period, key, participants: n?.n ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
})

export { AVAILABLE_STAGES }
