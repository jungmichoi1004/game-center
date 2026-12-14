/**
 * BRAIN TOUCH : 버블바다 API (mounted at /api/bubble).
 *
 * - The server issues the seed; on submit every move is replayed through the
 *   shared engine (client score is never trusted).
 * - A stage can only be started when the previous stage reached its pass
 *   target (목표 점수 미달 시 다음 단계 진입 불가). Replays are unlimited.
 * - Help items (무지개 버블 · 섞기 · +3번) are owned in bubble_wallet and are
 *   consumed when a session starts. Pearls (진주) are earned by playing and
 *   buy more items. Pearls are an in-game reward only — not credits.
 * - Stage 0 = 오늘의 바다: same seed for everyone per KST day, no help items.
 */
import { NOT_HIDDEN, NOT_HIDDEN_S } from './world'
import { Hono } from 'hono'
import type { Env, AuthUser } from './auth'
import { loadSettings } from './config'
import { awardForSubmission } from './rewards'
import { randomToken, randomU32, rateLimit } from './util'
import { dailySeed, kstDate, kstMonth, kstWeek, levelFromXp } from '../engine/progression'
import {
  BOOSTERS,
  BUBBLE_ENGINE_VERSION,
  STAGES,
  STAGE_COUNT,
  isStageUnlocked,
  normBoosters,
  pearlsFor,
  replayBubble,
  starsFor,
  xpForBubble,
  type BoosterId,
} from '../bubble/engine'
import { bubbleTargets } from '../bubble/targets'

export const bubbleApi = new Hono<Env>()
const err = (c: any, status: number, code: string, extra: object = {}) => c.json({ error: code, ...extra }, status)

/** a new player starts with a few items so the help feature can be tried right away */
export const STARTER = { pearls: 0, rainbow: 2, shuffle: 1, plus: 1 }
/** fastest plausible gap between two moves (drag through 3 bubbles) */
export const MIN_MOVE_GAP_MS = 250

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
  const r = await db.prepare('SELECT stage, best_score, stars, plays, cleared_at FROM bubble_progress WHERE user_id = ? AND stage > 0').bind(userId).all<ProgressRow>()
  return new Map((r.results || []).map((x) => [x.stage, x]))
}
const passOf = (n: number) => bubbleTargets(n).pass
const unlocked = (map: Map<number, ProgressRow>, n: number) => isStageUnlocked(map, n, passOf)

interface Wallet {
  pearls: number
  rainbow: number
  shuffle: number
  plus: number
}
async function wallet(db: D1Database, userId: number): Promise<Wallet> {
  const w = await db.prepare('SELECT pearls, rainbow, shuffle, plus FROM bubble_wallet WHERE user_id = ?').bind(userId).first<Wallet>()
  if (w) return w
  await db
    .prepare('INSERT OR IGNORE INTO bubble_wallet (user_id, pearls, rainbow, shuffle, plus, updated_at) VALUES (?,?,?,?,?,?)')
    .bind(userId, STARTER.pearls, STARTER.rainbow, STARTER.shuffle, STARTER.plus, Date.now())
    .run()
  return (await db.prepare('SELECT pearls, rainbow, shuffle, plus FROM bubble_wallet WHERE user_id = ?').bind(userId).first<Wallet>())!
}

const dailyKey = (now: number) => kstDate(now)
const dailySeedFor = (date: string) => dailySeed('bubble-sea:' + date)

bubbleApi.use('*', async (c, next) => {
  if (!c.get('user')) return err(c, 401, 'unauthorized')
  await next()
})

/* ---------------------------------------------------------------- progress */
bubbleApi.get('/progress', async (c) => {
  const u = c.get('user')!
  const now = Date.now()
  const map = await progressMap(c.env.DB, u.id)
  const stages = STAGES.map((s) => {
    const p = map.get(s.n)
    return {
      stage: s.n,
      chapter: s.chapter,
      boss: s.boss,
      targets: bubbleTargets(s.n),
      best: p?.best_score ?? 0,
      stars: p?.stars ?? 0,
      plays: p?.plays ?? 0,
      cleared: !!p?.cleared_at || (p?.best_score ?? 0) >= passOf(s.n),
      unlocked: unlocked(map, s.n),
    }
  })
  const rec = stages.find((s) => s.unlocked && !s.cleared) || stages.find((s) => s.stars < 3) || stages[stages.length - 1]
  const agg = await c.env.DB.prepare(`SELECT MAX(longest) AS lg, COUNT(DISTINCT day) AS days, COUNT(*) AS games FROM bubble_sessions WHERE user_id=? AND status='verified'`)
    .bind(u.id)
    .first<{ lg: number | null; days: number; games: number }>()
  const daily = await c.env.DB.prepare(`SELECT MAX(score) AS best, COUNT(*) AS n FROM bubble_sessions WHERE user_id=? AND status='verified' AND stage=0 AND challenge_date=?`)
    .bind(u.id, dailyKey(now))
    .first<{ best: number | null; n: number }>()
  return c.json({
    engineVersion: BUBBLE_ENGINE_VERSION,
    stages,
    summary: {
      cleared: stages.filter((s) => s.cleared).length,
      total: STAGE_COUNT,
      stars: stages.reduce((a, s) => a + s.stars, 0),
      maxStars: STAGE_COUNT * 3,
      recommended: rec.stage,
      bestScore: Math.max(0, ...stages.map((s) => s.best)),
      longest: agg?.lg ?? 0,
      days: agg?.days ?? 0,
      games: agg?.games ?? 0,
    },
    daily: { date: dailyKey(now), best: daily?.best ?? 0, plays: daily?.n ?? 0, targets: bubbleTargets(0) },
    wallet: await wallet(c.env.DB, u.id),
  })
})

/* ---------------------------------------------------------------- shop */
bubbleApi.post('/shop', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const item = BOOSTERS.find((b) => b.id === body?.item)
  if (!item) return err(c, 400, 'invalid_item')
  await wallet(c.env.DB, u.id)
  const col = item.id as BoosterId
  // single conditional UPDATE: cannot go below zero even with parallel requests
  const r = await c.env.DB.prepare(`UPDATE bubble_wallet SET pearls = pearls - ?, ${col} = ${col} + 1, updated_at = ? WHERE user_id = ? AND pearls >= ? AND ${col} < 99`)
    .bind(item.price, Date.now(), u.id, item.price)
    .run()
  if ((r.meta?.changes ?? 0) === 0) return err(c, 409, 'not_enough_pearls', { wallet: await wallet(c.env.DB, u.id) })
  return c.json({ ok: true, item: item.id, wallet: await wallet(c.env.DB, u.id) })
})

/* ---------------------------------------------------------------- sessions */
bubbleApi.post('/sessions', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const stage = Number(body?.stage)
  if (!Number.isInteger(stage) || stage < 0 || stage > STAGE_COUNT) return err(c, 400, 'invalid_stage')
  const now = Date.now()
  let seed: number
  let challengeDate: string | null = null
  let boosters = normBoosters({})
  if (stage === 0) {
    challengeDate = dailyKey(now)
    seed = dailySeedFor(challengeDate)
  } else {
    const map = await progressMap(c.env.DB, u.id)
    if (!unlocked(map, stage)) return err(c, 403, 'stage_locked', { stage, requires: { stage: stage - 1, score: passOf(stage - 1), best: map.get(stage - 1)?.best_score ?? 0 } })
    seed = randomU32()
    boosters = normBoosters(body?.boosters)
  }
  const want = (Object.keys(boosters) as BoosterId[]).filter((k) => boosters[k])
  if (want.length) {
    await wallet(c.env.DB, u.id)
    const set = want.map((k) => `${k} = ${k} - 1`).join(', ')
    const cond = want.map((k) => `${k} >= 1`).join(' AND ')
    const r = await c.env.DB.prepare(`UPDATE bubble_wallet SET ${set}, updated_at = ? WHERE user_id = ? AND ${cond}`).bind(now, u.id).run()
    if ((r.meta?.changes ?? 0) === 0) return err(c, 409, 'not_enough_items', { wallet: await wallet(c.env.DB, u.id) })
  }
  const id = randomToken(16)
  await c.env.DB.prepare('INSERT INTO bubble_sessions (id, user_id, stage, seed, engine_version, boosters, started_at, challenge_date) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, u.id, stage, seed, BUBBLE_ENGINE_VERSION, want.join(','), now, challengeDate)
    .run()
  return c.json({ sessionId: id, seed, stage, boosters, challengeDate, engineVersion: BUBBLE_ENGINE_VERSION, targets: bubbleTargets(stage), wallet: want.length ? await wallet(c.env.DB, u.id) : undefined })
})

interface SessionRow {
  id: string
  user_id: number
  stage: number
  seed: number
  engine_version: string
  boosters: string
  status: string
  reject_reason: string | null
  started_at: number
  score: number | null
  stars: number | null
  passed: number | null
  xp_awarded: number | null
  pearls_awarded: number | null
  challenge_date: string | null
}

bubbleApi.post('/sessions/:id/submit', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const settings = await loadSettings(c.env.DB)
  const id = c.req.param('id')
  const sess = await c.env.DB.prepare('SELECT * FROM bubble_sessions WHERE id = ? AND user_id = ?').bind(id, u.id).first<SessionRow>()
  if (!sess) return err(c, 404, 'session_not_found')
  if (sess.status === 'verified') return c.json({ status: 'verified', duplicate: true, score: sess.score, stars: sess.stars, passed: !!sess.passed, xp: sess.xp_awarded, pearls: sess.pearls_awarded })
  if (sess.status === 'rejected') return err(c, 409, 'session_rejected', { reason: sess.reject_reason })

  const body = await c.req.json().catch(() => null)
  if (body?.engineVersion !== sess.engine_version || sess.engine_version !== BUBBLE_ENGINE_VERSION) return err(c, 400, 'engine_version_mismatch')
  const now = Date.now()
  const reject = async (reason: string) => {
    await c.env.DB.prepare("UPDATE bubble_sessions SET status='rejected', reject_reason=?, submitted_at=? WHERE id=? AND status='open'").bind(reason, now, id).run()
    return err(c, 422, 'rejected', { reason })
  }
  if (now - sess.started_at > settings.maxSessionAgeMs) return reject('session_expired')

  const boosters = normBoosters(Object.fromEntries(sess.boosters.split(',').filter(Boolean).map((k) => [k, true])))
  const rep = replayBubble(sess.seed, sess.stage, boosters, body?.moves)
  if (!rep.valid) return reject(rep.error || 'invalid_replay')
  const run = rep.run!
  // timing plausibility: move times are ms since the game started (after the countdown)
  const lastT = run.responses.length ? run.responses[run.responses.length - 1][0] : 0
  if (now - sess.started_at < lastT * 0.9) return reject('too_fast')
  let quick = 0
  for (let k = 1; k < run.responses.length; k++) if (run.responses[k][0] - run.responses[k - 1][0] < MIN_MOVE_GAP_MS) quick++
  if (quick > 2) return reject('implausible_speed')
  if (typeof body?.score === 'number' && body.score !== run.score) return reject('score_mismatch')

  const m = run.metrics()
  const t = bubbleTargets(sess.stage)
  const stars = starsFor(run.score, t)
  const passed = run.score >= t.pass
  const daily = sess.stage === 0
  const before = daily
    ? null
    : await c.env.DB.prepare('SELECT best_score, stars, cleared_at FROM bubble_progress WHERE user_id=? AND stage=?').bind(u.id, sess.stage).first<{ best_score: number; stars: number; cleared_at: number | null }>()
  const prevBest = daily
    ? (await c.env.DB.prepare("SELECT MAX(score) AS b FROM bubble_sessions WHERE user_id=? AND stage=0 AND status='verified' AND challenge_date=?").bind(u.id, sess.challenge_date).first<{ b: number | null }>())?.b ?? 0
    : before?.best_score ?? 0
  const firstClear = !daily && passed && !before?.cleared_at
  const xp = xpForBubble(run.score, stars, firstClear)
  const pearls = pearlsFor(passed, stars, firstClear)
  const upd = await c.env.DB.prepare(
    `UPDATE bubble_sessions SET status='verified', submitted_at=?, score=?, stars=?, passed=?, chains=?, longest=?, pops=?, moves=?, avg_ms=?, clam_ok=?, clam_miss=?,
       bombs=?, ink_cleared=?, fevers=?, mission_done=?, boss_win=?, xp_awarded=?, pearls_awarded=?, day=?, week=?, month=?
     WHERE id=? AND status='open'`
  )
    .bind(now, run.score, stars, passed ? 1 : 0, m.chains, m.longest, m.pops, m.moves, m.avgMs, m.clamOk, m.clamMiss, m.bombs, m.inkCleared, m.fevers,
      m.missionDone ? 1 : 0, m.bossWin ? 1 : 0, xp, pearls, kstDate(now), kstWeek(now), kstMonth(now), id)
    .run()
  if ((upd.meta?.changes ?? 0) === 0) return c.json({ status: 'verified', duplicate: true })

  if (!daily)
    await c.env.DB.prepare(
      `INSERT INTO bubble_progress (user_id, stage, best_score, stars, plays, cleared_at, updated_at) VALUES (?,?,?,?,1,?,?)
       ON CONFLICT(user_id, stage) DO UPDATE SET best_score = MAX(best_score, excluded.best_score), stars = MAX(stars, excluded.stars),
         plays = plays + 1, cleared_at = COALESCE(cleared_at, excluded.cleared_at), updated_at = excluded.updated_at`
    )
      .bind(u.id, sess.stage, run.score, stars, passed ? now : null, now)
      .run()
  await c.env.DB.prepare('UPDATE users SET xp = xp + ?, last_seen = ? WHERE id = ?').bind(xp, now, u.id).run()
  await wallet(c.env.DB, u.id)
  await c.env.DB.prepare('UPDATE bubble_wallet SET pearls = MIN(99999, pearls + ?), updated_at = ? WHERE user_id = ?').bind(pearls, now, u.id).run()

  const award = await awardForSubmission(c, settings, u, { game: 'bubble', stage: sess.stage, daily: daily, passed: passed, stars, xpGain: xp, now })
  const last = await c.env.DB.prepare("SELECT score FROM bubble_sessions WHERE user_id=? AND stage=? AND status='verified' AND id<>? ORDER BY submitted_at DESC LIMIT 1")
    .bind(u.id, sess.stage, id)
    .first<{ score: number }>()
  let next: { stage: number; unlocked: boolean; newlyUnlocked: boolean } | null = null
  if (!daily && sess.stage < STAGE_COUNT) next = { stage: sess.stage + 1, unlocked: unlocked(await progressMap(c.env.DB, u.id), sess.stage + 1), newlyUnlocked: firstClear }
  // today's rank for this stage (best per user, verified sessions submitted today)
  const rk = await c.env.DB.prepare(
    `WITH b AS (SELECT user_id, MAX(score) AS s FROM bubble_sessions WHERE status='verified' AND stage=? AND day=? GROUP BY user_id)
     SELECT (SELECT COUNT(*) FROM b WHERE s > (SELECT s FROM b WHERE user_id=?)) + 1 AS rank, (SELECT COUNT(*) FROM b) AS n`
  )
    .bind(sess.stage, kstDate(now), u.id)
    .first<{ rank: number; n: number }>()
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
    pearls,
    wallet: await wallet(c.env.DB, u.id),
    levelBefore: levelFromXp(u.xp).level,
    levelAfter: levelFromXp(u.xp + xp).level,
    next,
    todayRank: rk ? { rank: rk.rank, of: rk.n } : null,
    metrics: m,
    rewards: award.rewards,
    credits: award.credits,
  })
})

/* ------------------------------------------------------------------- stats */
bubbleApi.get('/stats', async (c) => {
  const u = c.get('user')!
  const now = Date.now()
  const agg = (since: number | null) =>
    c.env.DB.prepare(
      `SELECT COUNT(*) AS games, COUNT(DISTINCT day) AS days, MAX(longest) AS longest, SUM(chains) AS chains, SUM(pops) AS pops,
        AVG(CASE WHEN avg_ms > 0 THEN avg_ms END) AS avg_ms, SUM(clam_ok) AS clam_ok, SUM(clam_miss) AS clam_miss, SUM(bombs) AS bombs,
        SUM(boss_win) AS boss_wins, SUM(pearls_awarded) AS pearls
       FROM bubble_sessions WHERE user_id=? AND status='verified' ${since ? 'AND submitted_at >= ?' : ''}`
    )
      .bind(...(since ? [u.id, since] : [u.id]))
      .first<any>()
  const shape = (a: any) => ({
    games: a?.games ?? 0,
    days: a?.days ?? 0,
    longest: a?.longest ?? 0,
    chains: a?.chains ?? 0,
    pops: a?.pops ?? 0,
    avgMs: a?.avg_ms ? Math.round(a.avg_ms) : null,
    clamRate: a?.clam_ok || a?.clam_miss ? Math.round((a.clam_ok / (a.clam_ok + a.clam_miss)) * 100) : null,
    bombs: a?.bombs ?? 0,
    bossWins: a?.boss_wins ?? 0,
    pearls: a?.pearls ?? 0,
  })
  const older = await c.env.DB.prepare(`SELECT AVG(CASE WHEN avg_ms > 0 THEN avg_ms END) AS avg_ms FROM bubble_sessions WHERE user_id=? AND status='verified' AND submitted_at < ? AND submitted_at >= ?`)
    .bind(u.id, now - 21 * 86400000, now - 35 * 86400000)
    .first<{ avg_ms: number | null }>()
  const recent = await c.env.DB.prepare(
    `SELECT stage, score, stars, passed, longest, avg_ms, boosters, submitted_at FROM bubble_sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 20`
  )
    .bind(u.id)
    .all<any>()
  return c.json({
    all: shape(await agg(null)),
    week: shape(await agg(now - 7 * 86400000)),
    avgMs4wAgo: older?.avg_ms ? Math.round(older.avg_ms) : null,
    recent: (recent.results || []).map((x: any) => ({ stage: x.stage, score: x.score, stars: x.stars, passed: !!x.passed, longest: x.longest, avgMs: x.avg_ms, boosters: x.boosters ? x.boosters.split(',') : [], at: x.submitted_at })),
  })
})

/* ---------------------------------------------------------------- rankings */
/** sea ranking = sum of per-stage best in the period · daily = today's 오늘의 바다 best */
bubbleApi.get('/rankings', async (c) => {
  const u = c.get('user')!
  const period = c.req.query('period') || 'week'
  const now = Date.now()
  const map = (x: any) => ({ rank: x.rank, userId: x.user_id, nickname: x.nickname, avatar: x.avatar, charId: x.char_id ?? null, level: levelFromXp(x.xp).level, score: x.total, stars: x.stars ?? 0, topStage: x.top_stage ?? 0 })
  if (period === 'daily') {
    const key = dailyKey(now)
    const sql = `WITH b AS (SELECT user_id, MAX(score) AS total, MIN(submitted_at) AS at FROM bubble_sessions WHERE status='verified' AND stage=0 AND challenge_date=? AND ${NOT_HIDDEN} GROUP BY user_id),
      r AS (SELECT b.*, ROW_NUMBER() OVER (ORDER BY total DESC, at ASC, user_id ASC) AS rank FROM b)
      SELECT r.rank, r.user_id, r.total, u.nickname, u.avatar, u.char_id, u.xp FROM r JOIN users u ON u.id = r.user_id`
    const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(key).all<any>()
    const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(key, u.id).first<any>()
    const n = await c.env.DB.prepare(`SELECT COUNT(DISTINCT user_id) AS n FROM bubble_sessions WHERE status='verified' AND stage=0 AND challenge_date=? AND ${NOT_HIDDEN}`).bind(key).first<{ n: number }>()
    return c.json({ period, key, participants: n?.n ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
  }
  let where = `s.status='verified' AND s.stage > 0 AND ${NOT_HIDDEN_S}`
  const binds: any[] = []
  let key: string | null = null
  if (period === 'day') (key = kstDate(now)), (where += ' AND s.day=?'), binds.push(key)
  else if (period === 'week') (key = kstWeek(now)), (where += ' AND s.week=?'), binds.push(key)
  else if (period === 'month') (key = kstMonth(now)), (where += ' AND s.month=?'), binds.push(key)
  else if (period !== 'all') return err(c, 400, 'invalid_period')
  const sql = `
    WITH per AS (SELECT s.user_id, s.stage, MAX(s.score) AS best, MAX(s.stars) AS st, MAX(s.submitted_at) AS at FROM bubble_sessions s WHERE ${where} GROUP BY s.user_id, s.stage),
    tot AS (SELECT user_id, SUM(best) AS total, SUM(st) AS stars, MAX(stage) AS top_stage, MAX(at) AS at FROM per GROUP BY user_id),
    ranked AS (SELECT t.*, ROW_NUMBER() OVER (ORDER BY t.total DESC, t.stars DESC, t.at ASC, t.user_id ASC) AS rank FROM tot t)
    SELECT r.rank, r.user_id, r.total, r.stars, r.top_stage, u.nickname, u.avatar, u.char_id, u.xp FROM ranked r JOIN users u ON u.id = r.user_id`
  const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>()
  const n = await c.env.DB.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM bubble_sessions s WHERE ${where}`).bind(...binds).first<{ n: number }>()
  return c.json({ period, key, participants: n?.n ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
})
