/**
 * BRAIN TOUCH : 숨은그림 API (mounted at /api/hidden).
 *
 * - 단계 2n−1 = 틀린그림, 2n = 숨은그림 (장면 n). 100단계.
 * - A stage opens when the previous stage was cleared (모두 찾기). Replays are unlimited.
 * - On submit the server replays every tap through the shared engine against the
 *   scene data bundled into the Worker; the client score is never trusted.
 */
import { NOT_HIDDEN, NOT_HIDDEN_S } from './world'
import { Hono } from 'hono'
import type { Env, AuthUser } from './auth'
import { loadSettings } from './config'
import { awardForSubmission } from './rewards'
import { randomToken, rateLimit } from './util'
import { kstDate, kstMonth, kstWeek, levelFromXp } from '../engine/progression'
import { HIDDEN_ENGINE_VERSION, STAGE_COUNT, isStageUnlocked, modeOf, replayHidden, sceneNoOf, xpForHidden } from '../hidden/engine'
import { sceneByNo } from '../hidden/scenes'

export const hiddenApi = new Hono<Env>()
const err = (c: any, status: number, code: string, extra: object = {}) => c.json({ error: code, ...extra }, status)
/** quick consecutive hits (< 0.2 s) tolerated before a game is rejected */
export const MAX_QUICK_HITS = 3

async function limited(c: any, u: AuthUser): Promise<boolean> {
  const s = await loadSettings(c.env.DB)
  return !(await rateLimit(c.env.DB, `u:${u.id}`, s.rateLimitPerMin))
}

interface ProgressRow { stage: number; best_score: number; stars: number; plays: number; kk: number; best_sec: number | null; cleared_at: number | null }
async function progressMap(db: D1Database, userId: number): Promise<Map<number, ProgressRow>> {
  const r = await db.prepare('SELECT stage, best_score, stars, plays, kk, best_sec, cleared_at FROM hidden_progress WHERE user_id = ?').bind(userId).all<ProgressRow>()
  return new Map((r.results || []).map((x) => [x.stage, x]))
}

hiddenApi.use('*', async (c, next) => {
  if (!c.get('user')) return err(c, 401, 'unauthorized')
  await next()
})

/* ---------------------------------------------------------------- progress */
hiddenApi.get('/progress', async (c) => {
  const u = c.get('user')!
  const map = await progressMap(c.env.DB, u.id)
  const stages = []
  for (let n = 1; n <= STAGE_COUNT; n++) {
    const p = map.get(n)
    stages.push({ stage: n, best: p?.best_score ?? 0, stars: p?.stars ?? 0, plays: p?.plays ?? 0, kk: !!p?.kk, bestSec: p?.best_sec ?? null, cleared: !!p?.cleared_at, unlocked: isStageUnlocked(map, n) })
  }
  const rec = stages.find((s) => s.unlocked && !s.cleared) || stages.find((s) => s.stars < 3) || stages[stages.length - 1]
  const agg = await c.env.DB.prepare(`SELECT COUNT(DISTINCT day) AS days, COUNT(*) AS games, SUM(kk) AS kk FROM hidden_sessions WHERE user_id=? AND status='verified'`)
    .bind(u.id)
    .first<{ days: number; games: number; kk: number | null }>()
  return c.json({
    engineVersion: HIDDEN_ENGINE_VERSION,
    stages,
    summary: {
      cleared: stages.filter((s) => s.cleared).length,
      total: STAGE_COUNT,
      stars: stages.reduce((a, s) => a + s.stars, 0),
      maxStars: STAGE_COUNT * 3,
      kk: stages.filter((s) => s.kk).length,
      recommended: rec.stage,
      days: agg?.days ?? 0,
      games: agg?.games ?? 0,
    },
  })
})

/* ---------------------------------------------------------------- sessions */
hiddenApi.post('/sessions', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const stage = Number(body?.stage)
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_COUNT) return err(c, 400, 'invalid_stage')
  const scene = sceneByNo(sceneNoOf(stage))
  if (!scene) return err(c, 404, 'scene_not_found')
  const map = await progressMap(c.env.DB, u.id)
  if (!isStageUnlocked(map, stage)) return err(c, 403, 'stage_locked', { stage, requires: stage - 1 })
  const id = randomToken(16)
  const now = Date.now()
  await c.env.DB.prepare('INSERT INTO hidden_sessions (id, user_id, stage, scene, scene_rev, engine_version, started_at) VALUES (?,?,?,?,?,?,?)')
    .bind(id, u.id, stage, scene.id, scene.rev, HIDDEN_ENGINE_VERSION, now)
    .run()
  return c.json({ sessionId: id, stage, mode: modeOf(stage), scene: scene.id, rev: scene.rev, engineVersion: HIDDEN_ENGINE_VERSION })
})

interface SessionRow { id: string; user_id: number; stage: number; scene: string; scene_rev: number; engine_version: string; status: string; reject_reason: string | null; started_at: number; score: number | null; stars: number | null; cleared: number | null; xp_awarded: number | null }

hiddenApi.post('/sessions/:id/submit', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const settings = await loadSettings(c.env.DB)
  const id = c.req.param('id')
  const sess = await c.env.DB.prepare('SELECT * FROM hidden_sessions WHERE id = ? AND user_id = ?').bind(id, u.id).first<SessionRow>()
  if (!sess) return err(c, 404, 'session_not_found')
  if (sess.status === 'verified') return c.json({ status: 'verified', duplicate: true, score: sess.score, stars: sess.stars, cleared: !!sess.cleared, xp: sess.xp_awarded })
  if (sess.status === 'rejected') return err(c, 409, 'session_rejected', { reason: sess.reject_reason })
  const body = await c.req.json().catch(() => null)
  if (body?.engineVersion !== sess.engine_version || sess.engine_version !== HIDDEN_ENGINE_VERSION) return err(c, 400, 'engine_version_mismatch')
  const now = Date.now()
  const reject = async (reason: string) => {
    await c.env.DB.prepare("UPDATE hidden_sessions SET status='rejected', reject_reason=?, submitted_at=? WHERE id=? AND status='open'").bind(reason, now, id).run()
    return err(c, 422, 'rejected', { reason })
  }
  if (now - sess.started_at > settings.maxSessionAgeMs) return reject('session_expired')
  const scene = sceneByNo(sceneNoOf(sess.stage))
  if (!scene || scene.id !== sess.scene || scene.rev !== sess.scene_rev) return reject('scene_changed')
  const rep = replayHidden(scene, modeOf(sess.stage), body?.events)
  if (!rep.valid) return reject(rep.error || 'invalid_replay')
  const run = rep.run!
  if (now - sess.started_at < run.endT * 0.9) return reject('too_fast')
  if (run.quickHits > MAX_QUICK_HITS) return reject('implausible_speed')
  if (typeof body?.score === 'number' && body.score !== run.score) return reject('score_mismatch')

  const m = run.metrics()
  const stars = run.stars
  const before = await c.env.DB.prepare('SELECT best_score, stars, cleared_at FROM hidden_progress WHERE user_id=? AND stage=?').bind(u.id, sess.stage).first<{ best_score: number; stars: number; cleared_at: number | null }>()
  const prevBest = before?.best_score ?? 0
  const firstClear = run.cleared && !before?.cleared_at
  const xp = xpForHidden(run.score, stars, firstClear)
  const upd = await c.env.DB.prepare(
    `UPDATE hidden_sessions SET status='verified', submitted_at=?, score=?, stars=?, cleared=?, found=?, wrong=?, hints=?, kk=?, sec=?, xp_awarded=?, day=?, week=?, month=? WHERE id=? AND status='open'`
  )
    .bind(now, run.score, stars, run.cleared ? 1 : 0, m.found, m.wrong, m.hints, m.kk ? 1 : 0, m.sec, xp, kstDate(now), kstWeek(now), kstMonth(now), id)
    .run()
  if ((upd.meta?.changes ?? 0) === 0) return c.json({ status: 'verified', duplicate: true })
  await c.env.DB.prepare(
    `INSERT INTO hidden_progress (user_id, stage, best_score, stars, plays, kk, best_sec, cleared_at, updated_at) VALUES (?,?,?,?,1,?,?,?,?)
     ON CONFLICT(user_id, stage) DO UPDATE SET best_score = MAX(best_score, excluded.best_score), stars = MAX(stars, excluded.stars), plays = plays + 1,
       kk = MAX(kk, excluded.kk), best_sec = CASE WHEN excluded.best_sec IS NULL THEN best_sec WHEN best_sec IS NULL THEN excluded.best_sec ELSE MIN(best_sec, excluded.best_sec) END,
       cleared_at = COALESCE(cleared_at, excluded.cleared_at), updated_at = excluded.updated_at`
  )
    .bind(u.id, sess.stage, run.score, stars, m.kk ? 1 : 0, run.cleared ? m.sec : null, run.cleared ? now : null, now)
    .run()
  await c.env.DB.prepare('UPDATE users SET xp = xp + ?, last_seen = ? WHERE id = ?').bind(xp, now, u.id).run()
  const award = await awardForSubmission(c, settings, u, { game: 'hidden', stage: sess.stage, daily: false, passed: run.cleared, stars, xpGain: xp, now })
  let next: { stage: number; unlocked: boolean; newlyUnlocked: boolean } | null = null
  if (sess.stage < STAGE_COUNT) next = { stage: sess.stage + 1, unlocked: isStageUnlocked(await progressMap(c.env.DB, u.id), sess.stage + 1), newlyUnlocked: firstClear }
  return c.json({
    status: 'verified',
    stage: sess.stage,
    score: run.score,
    stars,
    cleared: run.cleared,
    prevBest,
    isBest: run.score > prevBest,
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
hiddenApi.get('/stats', async (c) => {
  const u = c.get('user')!
  const now = Date.now()
  const agg = (since: number | null) =>
    c.env.DB.prepare(
      `SELECT COUNT(*) AS games, COUNT(DISTINCT day) AS days, SUM(cleared) AS cleared, SUM(found) AS found, SUM(wrong) AS wrong, SUM(hints) AS hints, SUM(kk) AS kk,
        AVG(CASE WHEN cleared=1 THEN sec END) AS avg_sec FROM hidden_sessions WHERE user_id=? AND status='verified' ${since ? 'AND submitted_at >= ?' : ''}`
    )
      .bind(...(since ? [u.id, since] : [u.id]))
      .first<any>()
  const shape = (a: any) => ({
    games: a?.games ?? 0,
    days: a?.days ?? 0,
    cleared: a?.cleared ?? 0,
    found: a?.found ?? 0,
    accuracy: a?.found || a?.wrong ? Math.round((a.found / (a.found + a.wrong)) * 100) : null,
    hints: a?.hints ?? 0,
    kk: a?.kk ?? 0,
    avgSec: a?.avg_sec ? Math.round(a.avg_sec) : null,
  })
  const recent = await c.env.DB.prepare(`SELECT stage, score, stars, cleared, found, wrong, hints, kk, sec, submitted_at FROM hidden_sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 20`)
    .bind(u.id)
    .all<any>()
  return c.json({
    all: shape(await agg(null)),
    week: shape(await agg(now - 7 * 86400000)),
    recent: (recent.results || []).map((x: any) => ({ stage: x.stage, score: x.score, stars: x.stars, cleared: !!x.cleared, found: x.found, wrong: x.wrong, hints: x.hints, kk: !!x.kk, sec: x.sec, at: x.submitted_at })),
  })
})

/* ---------------------------------------------------------------- rankings */
/** sum of per-stage best in the period */
hiddenApi.get('/rankings', async (c) => {
  const u = c.get('user')!
  const period = c.req.query('period') || 'week'
  const now = Date.now()
  let where = `s.status='verified' AND ${NOT_HIDDEN_S}`
  const binds: any[] = []
  let key: string | null = null
  if (period === 'day') (key = kstDate(now)), (where += ' AND s.day=?'), binds.push(key)
  else if (period === 'week') (key = kstWeek(now)), (where += ' AND s.week=?'), binds.push(key)
  else if (period === 'month') (key = kstMonth(now)), (where += ' AND s.month=?'), binds.push(key)
  else if (period !== 'all') return err(c, 400, 'invalid_period')
  const sql = `
    WITH per AS (SELECT s.user_id, s.stage, MAX(s.score) AS best, MAX(s.stars) AS st, MAX(s.submitted_at) AS at FROM hidden_sessions s WHERE ${where} GROUP BY s.user_id, s.stage),
    tot AS (SELECT user_id, SUM(best) AS total, SUM(st) AS stars, MAX(stage) AS top_stage, MAX(at) AS at FROM per GROUP BY user_id),
    ranked AS (SELECT t.*, ROW_NUMBER() OVER (ORDER BY t.total DESC, t.stars DESC, t.at ASC, t.user_id ASC) AS rank FROM tot t)
    SELECT r.rank, r.user_id, r.total, r.stars, r.top_stage, u.nickname, u.avatar, u.char_id, u.xp FROM ranked r JOIN users u ON u.id = r.user_id`
  const map = (x: any) => ({ rank: x.rank, userId: x.user_id, nickname: x.nickname, avatar: x.avatar, charId: x.char_id ?? null, level: levelFromXp(x.xp).level, score: x.total, stars: x.stars ?? 0, topStage: x.top_stage ?? 0 })
  const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>()
  const n = await c.env.DB.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM hidden_sessions s WHERE ${where}`).bind(...binds).first<{ n: number }>()
  return c.json({ period, key, participants: n?.n ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
})
