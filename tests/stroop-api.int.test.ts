/**
 * STROOP API integration tests against a running server (default http://localhost:3000).
 *   npx vitest run tests/stroop-api.int.test.ts
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { generateTrials, StroopRun, targetsFor, STROOP_ENGINE_VERSION } from '../src/stroop/engine'

const BASE = process.env.BASE || 'http://localhost:3000'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}

async function guest() {
  const r = await call('/auth/guest', { body: {} })
  return r.data.token as string
}

/** play a whole stage: quality 'good' = all correct & fast, 'bad' = mostly timeouts */
function playStage(seed: number, stage: number, quality: 'good' | 'bad', rt = 200) {
  const ts = generateTrials(seed, stage)
  const run = new StroopRun(stage, ts)
  ts.forEach((t, k) => {
    if (quality === 'good') run.apply(t.answer, t.nogo ? t.limitMs : rt)
    else run.apply(k < 3 ? t.answer : t.answer === -1 ? t.buttons[0] : (t.answer + 1) % t.buttons.length, 350) // mostly wrong → low score
  })
  return run
}

async function startAndSubmit(token: string, stage: number, quality: 'good' | 'bad') {
  const s = await call('/stroop/sessions', { token, body: { stage } })
  expect(s.status).toBe(200)
  const run = playStage(s.data.seed, stage, quality)
  // the server rejects submissions faster than the summed reaction times
  const rtSum = run.responses.reduce((a, r) => a + r[1], 0)
  await sleep(Math.min(rtSum * 0.95, 70000))
  const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, {
    token,
    body: { responses: run.responses, score: run.score, engineVersion: STROOP_ENGINE_VERSION },
  })
  return { session: s.data, run, res: r }
}

describe('STROOP API', () => {
  let token = ''
  beforeAll(async () => {
    token = await guest()
  })

  it('requires auth', async () => {
    expect((await call('/stroop/progress')).status).toBe(401)
    expect((await call('/stroop/sessions', { body: { stage: 1 } })).status).toBe(401)
  })

  it('new player: only stage 1 unlocked, stage 2 session is refused', async () => {
    const p = await call('/stroop/progress', { token })
    expect(p.status).toBe(200)
    expect(p.data.stages.length).toBe(15)
    expect(p.data.stages[0].unlocked).toBe(true)
    expect(p.data.stages.slice(1).every((s: any) => !s.unlocked)).toBe(true)
    const r = await call('/stroop/sessions', { token, body: { stage: 2 } })
    expect(r.status).toBe(403)
    expect(r.data.error).toBe('stage_locked')
    expect(r.data.requires).toEqual({ stage: 1, score: targetsFor(1).pass, best: 0 })
    expect((await call('/stroop/sessions', { token, body: { stage: 99 } })).status).toBe(400)
  })

  it('a score below the target does NOT unlock the next stage', async () => {
    const { run, res } = await startAndSubmit(token, 1, 'bad')
    expect(run.score).toBeLessThan(targetsFor(1).pass)
    expect(res.status).toBe(200)
    expect(res.data.status).toBe('verified')
    expect(res.data.passed).toBe(false)
    expect(res.data.stars).toBe(0)
    expect(res.data.next.unlocked).toBe(false)
    expect((await call('/stroop/sessions', { token, body: { stage: 2 } })).status).toBe(403)
  }, 60000)

  it('reaching the target unlocks the next stage (server re-scored)', async () => {
    const { run, res } = await startAndSubmit(token, 1, 'good')
    expect(res.status).toBe(200)
    expect(res.data.score).toBe(run.score)
    expect(res.data.passed).toBe(true)
    expect(res.data.stars).toBe(3)
    expect(res.data.firstClear).toBe(true)
    expect(res.data.next).toEqual({ stage: 2, unlocked: true, newlyUnlocked: true })
    expect(res.data.metrics.accuracy).toBe(1)
    const p = await call('/stroop/progress', { token })
    expect(p.data.stages[0]).toMatchObject({ cleared: true, stars: 3, plays: 2 })
    expect(p.data.stages[1].unlocked).toBe(true)
    expect(p.data.stages[2].unlocked).toBe(false)
    expect(p.data.summary.recommended).toBe(2)
    expect((await call('/stroop/sessions', { token, body: { stage: 2 } })).status).toBe(200)
    expect((await call('/stroop/sessions', { token, body: { stage: 3 } })).status).toBe(403)
  }, 60000)

  it('replaying a cleared stage is allowed and a worse score never lowers the best', async () => {
    const before = (await call('/stroop/progress', { token })).data.stages[0]
    const { res } = await startAndSubmit(token, 1, 'bad')
    expect(res.data.status).toBe('verified')
    expect(res.data.next.unlocked).toBe(true) // still open
    const after = (await call('/stroop/progress', { token })).data.stages[0]
    expect(after.best).toBe(before.best)
    expect(after.stars).toBe(3)
    expect(after.plays).toBe(before.plays + 1)
  }, 60000)

  it('re-submission is idempotent', async () => {
    const s = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const run = playStage(s.data.seed, 1, 'bad')
    await sleep(run.responses.reduce((a, r) => a + r[1], 0) * 0.95)
    const body = { responses: run.responses, score: run.score, engineVersion: STROOP_ENGINE_VERSION }
    const a = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { token, body })
    const b = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { token, body })
    expect(a.data.status).toBe('verified')
    expect(b.data).toMatchObject({ status: 'verified', duplicate: true, score: a.data.score })
  }, 60000)

  it('rejects a forged score', async () => {
    const s = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const run = playStage(s.data.seed, 1, 'bad')
    await sleep(run.responses.reduce((a, r) => a + r[1], 0) * 0.95)
    const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, {
      token,
      body: { responses: run.responses, score: run.score + 5000, engineVersion: STROOP_ENGINE_VERSION },
    })
    expect(r.status).toBe(422)
    expect(r.data.reason).toBe('score_mismatch')
    expect((await call(`/stroop/sessions/${s.data.sessionId}/submit`, { token, body: {} })).status).toBe(409)
  }, 60000)

  it('rejects answers to a different seed (cannot reuse a good run)', async () => {
    const s = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const run = playStage((s.data.seed + 1) >>> 0, 1, 'good', 900)
    await sleep(run.responses.reduce((a, r) => a + r[1], 0) * 0.95)
    const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, {
      token,
      body: { responses: run.responses, score: run.score, engineVersion: STROOP_ENGINE_VERSION },
    })
    expect(r.status).toBe(422) // server re-scores with its own seed → score mismatch
  }, 60000)

  it('rejects impossibly fast submissions and bot-like reaction times', async () => {
    const s = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const run = playStage(s.data.seed, 1, 'good', 900)
    const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, {
      token,
      body: { responses: run.responses, score: run.score, engineVersion: STROOP_ENGINE_VERSION },
    })
    expect(r.status).toBe(422)
    expect(r.data.reason).toBe('too_fast')

    const s2 = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const bot = playStage(s2.data.seed, 1, 'good', 60)
    await sleep(3000)
    const r2 = await call(`/stroop/sessions/${s2.data.sessionId}/submit`, {
      token,
      body: { responses: bot.responses, score: bot.score, engineVersion: STROOP_ENGINE_VERSION },
    })
    expect(r2.status).toBe(422)
    expect(r2.data.reason).toBe('implausible_rt')
  }, 60000)

  it('another user cannot submit my session', async () => {
    const s = await call('/stroop/sessions', { token, body: { stage: 1 } })
    const other = await guest()
    const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { token: other, body: { responses: [], engineVersion: STROOP_ENGINE_VERSION } })
    expect(r.status).toBe(404)
  })

  it('stats and rankings reflect verified plays', async () => {
    const st = await call('/stroop/stats', { token })
    expect(st.status).toBe(200)
    expect(st.data.games).toBeGreaterThanOrEqual(4)
    expect(st.data.recent.length).toBeGreaterThan(0)
    for (const period of ['day', 'week', 'month', 'all']) {
      const rk = await call(`/stroop/rankings?period=${period}`, { token })
      expect(rk.status).toBe(200)
      expect(rk.data.me).not.toBeNull()
      expect(rk.data.me.score).toBeGreaterThanOrEqual(targetsFor(1).pass)
    }
    expect((await call('/stroop/rankings?period=year', { token })).status).toBe(400)
  })
})
