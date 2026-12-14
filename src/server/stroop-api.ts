/**
 * BRAIN TOUCH : STROOP API (mounted at /api/stroop).
 *
 * - The server issues the seed; trials are regenerated from it on submit and
 *   the whole response list is re-scored (client score is never trusted).
 * - Stage N+1 can only be started when the verified best score of stage N
 *   reaches its pass target  → 점수 미달 시 다음 단계 진입 불가.
 * - Unlimited plays; replaying cleared stages (별 3개 다시 따기) is allowed.
 */
import { NOT_HIDDEN, NOT_HIDDEN_S } from './world'
import { Hono } from 'hono'
import type { Env, AuthUser } from './auth'
import { loadSettings } from './config'
import { awardForSubmission } from './rewards'
import { randomToken, randomU32, rateLimit } from './util'
import { kstDate, kstMonth, kstWeek, levelFromXp } from '../engine/progression'
import {
  MIN_HUMAN_RT,
  STAGES,
  STAGE_COUNT,
  STROOP_ENGINE_VERSION,
  replayRun,
  starsFor,
  targetsFor,
  xpForStroop,
} from '../stroop/engine'

export const stroopApi = new Hono<Env>()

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
  const r = await db.prepare('SELECT stage, best_score, stars, plays, cleared_at FROM stroop_progress WHERE user_id = ?').bind(userId).all<ProgressRow>()
  return new Map((r.results || []).map((x) => [x.stage, x]))
}

/** Stage n is playable when n = 1 or the previous stage's best reached its pass target. */
export function isUnlocked(map: Map<number, ProgressRow>, n: number): boolean {
  if (n <= 1) return true
  const prev = map.get(n - 1)
  // cleared_at is set the first time the pass target was reached → re-calibrating
  // TARGETS later never re-locks a stage the player already opened.
  return !!prev && (!!prev.cleared_at || prev.best_score >= targetsFor(n - 1).pass)
}

function stageList(map: Map<number, ProgressRow>) {
  return STAGES.map((s) => {
    const p = map.get(s.n)
    return {
      stage: s.n,
      chapter: s.chapter,
      boss: s.boss,
      targets: targetsFor(s.n),
      best: p?.best_score ?? 0,
      stars: p?.stars ?? 0,
      plays: p?.plays ?? 0,
      cleared: !!p?.cleared_at || (p?.best_score ?? 0) >= targetsFor(s.n).pass,
      unlocked: isUnlocked(map, s.n),
    }
  })
}

function summary(list: ReturnType<typeof stageList>) {
  const cleared = list.filter((s) => s.cleared).length
  const stars = list.reduce((a, s) => a + s.stars, 0)
  // recommended: first unlocked stage not cleared; else the lowest stage below 3 stars; else 15
  const rec = list.find((s) => s.unlocked && !s.cleared) || list.find((s) => s.stars < 3) || list[list.length - 1]
  return { cleared, stars, maxStars: STAGE_COUNT * 3, recommended: rec.stage, bestScore: Math.max(0, ...list.map((s) => s.best)) }
}

stroopApi.use('*', async (c, next) => {
  if (!c.get('user')) return err(c, 401, 'unauthorized')
  await next()
})

/* ---------------------------------------------------------------- progress */
stroopApi.get('/progress', async (c) => {
  const u = c.get('user')!
  const list = stageList(await progressMap(c.env.DB, u.id))
  const now = Date.now()
  const today = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM stroop_sessions WHERE user_id = ? AND status = 'verified' AND day = ?")
    .bind(u.id, kstDate(now))
    .first<{ n: number }>()
  const days = await c.env.DB.prepare("SELECT DISTINCT day FROM stroop_sessions WHERE user_id = ? AND status = 'verified' ORDER BY day DESC LIMIT 60")
    .bind(u.id)
    .all<{ day: string }>()
  const last = await c.env.DB.prepare("SELECT focus FROM stroop_sessions WHERE user_id = ? AND status = 'verified' ORDER BY submitted_at DESC LIMIT 1")
    .bind(u.id)
    .first<{ focus: number }>()
  return c.json({
    engineVersion: STROOP_ENGINE_VERSION,
    stages: list,
    summary: { ...summary(list), todayPlays: today?.n ?? 0, streak: streakOf((days.results || []).map((d) => d.day), now), lastFocus: last?.focus ?? null },
  })
})

/** consecutive KST days with at least one verified play, ending today (or yesterday) */
export function streakOf(daysDesc: string[], now: number): number {
  const set = new Set(daysDesc)
  const dayMs = 86400000
  let t = now
  if (!set.has(kstDate(t))) t -= dayMs
  let n = 0
  while (set.has(kstDate(t))) {
    n++
    t -= dayMs
  }
  return n
}

/* ---------------------------------------------------------------- sessions */
stroopApi.post('/sessions', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const body = await c.req.json().catch(() => ({}))
  const stage = Number(body?.stage)
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_COUNT) return err(c, 400, 'invalid_stage')
  const map = await progressMap(c.env.DB, u.id)
  if (!isUnlocked(map, stage)) {
    const need = targetsFor(stage - 1).pass
    return err(c, 403, 'stage_locked', { stage, requires: { stage: stage - 1, score: need, best: map.get(stage - 1)?.best_score ?? 0 } })
  }
  const id = randomToken(16)
  const seed = randomU32()
  const now = Date.now()
  await c.env.DB.prepare('INSERT INTO stroop_sessions (id, user_id, stage, seed, engine_version, started_at) VALUES (?,?,?,?,?,?)')
    .bind(id, u.id, stage, seed, STROOP_ENGINE_VERSION, now)
    .run()
  return c.json({ sessionId: id, seed, stage, engineVersion: STROOP_ENGINE_VERSION, targets: targetsFor(stage) })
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
}

stroopApi.post('/sessions/:id/submit', async (c) => {
  const u = c.get('user')!
  if (await limited(c, u)) return err(c, 429, 'rate_limited')
  const settings = await loadSettings(c.env.DB)
  const id = c.req.param('id')
  const sess = await c.env.DB.prepare('SELECT * FROM stroop_sessions WHERE id = ? AND user_id = ?').bind(id, u.id).first<SessionRow>()
  if (!sess) return err(c, 404, 'session_not_found')
  if (sess.status === 'verified')
    return c.json({ status: 'verified', duplicate: true, score: sess.score, stars: sess.stars, passed: !!sess.passed, xp: sess.xp_awarded })
  if (sess.status === 'rejected') return err(c, 409, 'session_rejected', { reason: sess.reject_reason })

  const body = await c.req.json().catch(() => null)
  if (body?.engineVersion !== sess.engine_version || sess.engine_version !== STROOP_ENGINE_VERSION) return err(c, 400, 'engine_version_mismatch')
  const now = Date.now()
  const reject = async (reason: string) => {
    await c.env.DB.prepare("UPDATE stroop_sessions SET status='rejected', reject_reason=?, submitted_at=? WHERE id=? AND status='open'").bind(reason, now, id).run()
    return err(c, 422, 'rejected', { reason })
  }
  if (now - sess.started_at > settings.maxSessionAgeMs) return reject('session_expired')

  const rep = replayRun(sess.seed, sess.stage, body?.responses)
  if (!rep.valid) return reject(rep.error || 'invalid_replay')
  const run = rep.run!
  const m = rep.metrics!
  // timing plausibility: the game cannot finish faster than the sum of reaction times,
  // and sub-human reaction times (anticipation / bots) are capped.
  const rtSum = run.responses.reduce((a, r) => a + r[1], 0)
  if (now - sess.started_at < rtSum * 0.9) return reject('too_fast')
  const anticip = run.responses.filter((r) => r[0] !== -1 && r[1] < MIN_HUMAN_RT).length
  if (anticip > 2) return reject('implausible_rt')
  if (typeof body?.score === 'number' && body.score !== run.score) return reject('score_mismatch')

  const t = targetsFor(sess.stage)
  const stars = starsFor(sess.stage, run.score)
  const passed = run.score >= t.pass
  const before = await c.env.DB.prepare('SELECT best_score, stars, cleared_at FROM stroop_progress WHERE user_id=? AND stage=?')
    .bind(u.id, sess.stage)
    .first<{ best_score: number; stars: number; cleared_at: number | null }>()
  const prevBest = before?.best_score ?? 0
  const firstClear = passed && !before?.cleared_at
  const xp = xpForStroop(run.score, stars, firstClear)
  const day = kstDate(now)

  const upd = await c.env.DB.prepare(
    `UPDATE stroop_sessions SET status='verified', submitted_at=?, score=?, stars=?, passed=?, accuracy=?, avg_rt=?, congruent_rt=?, incongruent_rt=?,
       interference_ms=?, switch_cost_ms=?, nogo_total=?, nogo_pressed=?, memory_total=?, memory_correct=?, focus=?, max_combo=?, hearts_left=?,
       xp_awarded=?, day=?, week=?, month=?
     WHERE id=? AND status='open'`
  )
    .bind(now, run.score, stars, passed ? 1 : 0, m.accuracy, m.avgRt, m.congruentRt, m.incongruentRt, m.interferenceMs, m.switchCostMs,
      m.nogoTotal, m.nogoPressed, m.memoryTotal, m.memoryCorrect, m.focus, m.maxCombo, m.heartsLeft, xp, day, kstWeek(now), kstMonth(now), id)
    .run()
  if ((upd.meta?.changes ?? 0) === 0) return c.json({ status: 'verified', duplicate: true })

  await c.env.DB.prepare(
    `INSERT INTO stroop_progress (user_id, stage, best_score, stars, plays, cleared_at, updated_at) VALUES (?,?,?,?,1,?,?)
     ON CONFLICT(user_id, stage) DO UPDATE SET
       best_score = MAX(best_score, excluded.best_score),
       stars = MAX(stars, excluded.stars),
       plays = plays + 1,
       cleared_at = COALESCE(cleared_at, excluded.cleared_at),
       updated_at = excluded.updated_at`
  )
    .bind(u.id, sess.stage, run.score, stars, passed ? now : null, now)
    .run()
  await c.env.DB.prepare('UPDATE users SET xp = xp + ?, last_seen = ? WHERE id = ?').bind(xp, now, u.id).run()

  const prevFocus = await c.env.DB.prepare(
    "SELECT focus, interference_ms FROM stroop_sessions WHERE user_id=? AND status='verified' AND id<>? ORDER BY submitted_at DESC LIMIT 1"
  )
    .bind(u.id, id)
    .first<{ focus: number; interference_ms: number | null }>()

  const award = await awardForSubmission(c, settings, u, { game: 'stroop', stage: sess.stage, daily: false, passed: passed, stars, xpGain: xp, now })
  const map = await progressMap(c.env.DB, u.id)
  const next = sess.stage < STAGE_COUNT ? sess.stage + 1 : null
  const lvB = levelFromXp(u.xp)
  const lvA = levelFromXp(u.xp + xp)
  return c.json({
    status: 'verified',
    stage: sess.stage,
    score: run.score,
    stars,
    passed,
    targets: t,
    prevBest,
    isBest: run.score > prevBest,
    firstClear,
    xp,
    levelBefore: lvB.level,
    levelAfter: lvA.level,
    next: next ? { stage: next, unlocked: isUnlocked(map, next), newlyUnlocked: firstClear } : null,
    metrics: m,
    prev: prevFocus ? { focus: prevFocus.focus, interferenceMs: prevFocus.interference_ms } : null,
    rewards: award.rewards,
    credits: award.credits,
  })
})

/* ------------------------------------------------------------------- stats */
stroopApi.get('/stats', async (c) => {
  const u = c.get('user')!
  const recent = await c.env.DB.prepare(
    `SELECT id, stage, score, stars, passed, accuracy, avg_rt, congruent_rt, incongruent_rt, interference_ms, switch_cost_ms,
            nogo_total, nogo_pressed, memory_total, memory_correct, focus, max_combo, submitted_at
     FROM stroop_sessions WHERE user_id=? AND status='verified' ORDER BY submitted_at DESC LIMIT 20`
  )
    .bind(u.id)
    .all<any>()
  const agg = await c.env.DB.prepare(
    `SELECT COUNT(*) AS games, COALESCE(AVG(accuracy),0) AS acc, AVG(avg_rt) AS rt, AVG(interference_ms) AS inter,
            AVG(switch_cost_ms) AS sw, SUM(nogo_total) AS ngT, SUM(nogo_pressed) AS ngP, SUM(memory_total) AS mT, SUM(memory_correct) AS mC,
            MAX(focus) AS bestFocus, MAX(max_combo) AS maxCombo
     FROM stroop_sessions WHERE user_id=? AND status='verified'`
  )
    .bind(u.id)
    .first<any>()
  const r = (x: any) => (x === null || x === undefined ? null : Math.round(x))
  return c.json({
    games: agg?.games ?? 0,
    accuracy: agg?.acc ?? 0,
    avgRt: r(agg?.rt),
    interferenceMs: r(agg?.inter),
    switchCostMs: r(agg?.sw),
    nogoErrorRate: agg?.ngT ? agg.ngP / agg.ngT : null,
    memoryAccuracy: agg?.mT ? agg.mC / agg.mT : null,
    bestFocus: agg?.bestFocus ?? null,
    maxCombo: agg?.maxCombo ?? 0,
    recent: (recent.results || []).map((x: any) => ({
      id: x.id,
      stage: x.stage,
      score: x.score,
      stars: x.stars,
      passed: !!x.passed,
      accuracy: x.accuracy,
      avgRt: x.avg_rt,
      congruentRt: x.congruent_rt,
      incongruentRt: x.incongruent_rt,
      interferenceMs: x.interference_ms,
      switchCostMs: x.switch_cost_ms,
      focus: x.focus,
      maxCombo: x.max_combo,
      at: x.submitted_at,
    })),
  })
})

/* ---------------------------------------------------------------- rankings */
/**
 * Ranking score = sum over stages of the best verified score in the period
 * (rewards both progress and quality). Tie → more stars, then earlier.
 */
stroopApi.get('/rankings', async (c) => {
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
    WITH per AS (
      SELECT s.user_id, s.stage, MAX(s.score) AS best, MAX(s.stars) AS st, MAX(s.submitted_at) AS at
      FROM stroop_sessions s WHERE ${where} GROUP BY s.user_id, s.stage
    ), tot AS (
      SELECT user_id, SUM(best) AS total, SUM(st) AS stars, MAX(stage) AS top_stage, MAX(at) AS at FROM per GROUP BY user_id
    ), ranked AS (
      SELECT t.*, ROW_NUMBER() OVER (ORDER BY t.total DESC, t.stars DESC, t.at ASC, t.user_id ASC) AS rank FROM tot t
    )
    SELECT r.rank, r.user_id, r.total, r.stars, r.top_stage, u.nickname, u.avatar, u.char_id, u.xp FROM ranked r JOIN users u ON u.id = r.user_id`
  const top = await c.env.DB.prepare(sql + ' ORDER BY r.rank LIMIT 50').bind(...binds).all<any>()
  const me = await c.env.DB.prepare(sql + ' WHERE r.user_id = ?').bind(...binds, u.id).first<any>()
  const n = await c.env.DB.prepare(`SELECT COUNT(DISTINCT s.user_id) AS n FROM stroop_sessions s WHERE ${where}`).bind(...binds).first<{ n: number }>()
  const map = (x: any) => ({ rank: x.rank, userId: x.user_id, nickname: x.nickname, avatar: x.avatar, charId: x.char_id ?? null, level: levelFromXp(x.xp).level, score: x.total, stars: x.stars, topStage: x.top_stage })
  return c.json({ period, key, participants: n?.n ?? 0, top: (top.results || []).map(map), me: me ? map(me) : null })
})
