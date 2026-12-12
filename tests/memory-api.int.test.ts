/**
 * 기억의 마을 API integration tests against a running server (default http://localhost:3000).
 *   npx vitest run tests/memory-api.int.test.ts
 * Sessions are opened in parallel and submitted after one shared wait, because the
 * server refuses a finished game that arrives faster than its memorise phases.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { MEMORY_ENGINE_VERSION, MemRun, displayMs, generateRounds, perfectTaps, type Round } from '../src/memory/engine'
import { memTargets } from '../src/memory/targets'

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
const guest = async () => (await call('/auth/guest', { body: {} })).data.token as string

function wrongTaps(r: Round): number[] {
  const p = perfectTaps(r)
  if (r.kind === 'digits') return p.map((d) => (d + 1) % 10)
  if (r.kind === 'pairs') return [] // not used in these tests
  const n = r.kind === 'path' ? r.size * r.size : r.cols * r.rows
  if (r.kind === 'where') return p.map((v) => (v + 1) % n)
  return [(p[0] + 1) % n] // seq/path: first tap wrong ends the round
}
/** plays a whole game with the shared engine; msPerTap = answer time per tap */
function play(seed: number, stage: number, quality: 'good' | 'bad', msPerTap = 500) {
  const rounds = generateRounds(seed, stage)
  const run = new MemRun(stage, rounds)
  while (!run.finished) {
    const r = run.round
    const taps = quality === 'good' ? perfectTaps(r) : wrongTaps(r)
    for (const v of taps) run.input(v)
    run.endRound(taps.length * msPerTap)
  }
  return { run, rounds }
}
const submit = (token: string, id: string, body: any) => call(`/memory/sessions/${id}/submit`, { token, body })
const bodyOf = (run: MemRun) => ({ responses: run.responses, score: run.score, engineVersion: MEMORY_ENGINE_VERSION })

describe('기억의 마을 API', () => {
  let token = ''
  beforeAll(async () => {
    token = await guest()
  })

  it('requires auth', async () => {
    expect((await call('/memory/progress')).status).toBe(401)
    expect((await call('/memory/sessions', { body: { stage: 1 } })).status).toBe(401)
  })

  it('new player: only stage 1 open, stage 2 refused, unreleased chapter refused', async () => {
    const p = await call('/memory/progress', { token })
    expect(p.status).toBe(200)
    expect(p.data.stages.length).toBe(30)
    expect(p.data.stages[0].unlocked).toBe(true)
    expect(p.data.stages.slice(1).every((s: any) => !s.unlocked)).toBe(true)
    expect(p.data.summary.playable).toBe(18)
    expect(p.data.summary.recommended).toBe(1)
    const r = await call('/memory/sessions', { token, body: { stage: 2 } })
    expect(r.status).toBe(403)
    expect(r.data.error).toBe('stage_locked')
    const soon = await call('/memory/sessions', { token, body: { stage: 13 } })
    expect(soon.status).toBe(403)
    expect(soon.data.error).toBe('stage_unavailable')
  })

  it('anti-cheat, re-scoring, lock → unlock, idempotent submit', async () => {
    const open = async () => (await call('/memory/sessions', { token, body: { stage: 1 } })).data as { sessionId: string; seed: number; engineVersion: string }
    const [sFast, sTamper, sMismatch, sBot, sBad, sGood] = await Promise.all([open(), open(), open(), open(), open(), open()])
    expect(sGood.engineVersion).toBe(MEMORY_ENGINE_VERSION)

    // 1) instantly submitted perfect game → too_fast
    const fast = play(sFast.seed, 1, 'good')
    const rf = await submit(token, sFast.sessionId, bodyOf(fast.run))
    expect(rf.status).toBe(422)
    expect(rf.data.reason).toBe('too_fast')
    // 2) tampered taps (extra round) → rejected by replay
    const tam = play(sTamper.seed, 1, 'good')
    const rt = await submit(token, sTamper.sessionId, { ...bodyOf(tam.run), responses: [...tam.run.responses, [[0], 900]] })
    expect(rt.status).toBe(422)
    expect(rt.data.reason).toBe('bad_length')

    // wait long enough for the honest sessions (memorise time + answer time) × 0.8
    const good = play(sGood.seed, 1, 'good')
    const need = (displayMs(good.rounds) + good.run.responses.reduce((a, r) => a + r[1], 0)) * 0.8
    await sleep(need + 1500)

    // 3) client claims a higher score than the taps earn → score_mismatch
    const mm = play(sMismatch.seed, 1, 'good')
    const rm = await submit(token, sMismatch.sessionId, { ...bodyOf(mm.run), score: mm.run.score + 500 })
    expect(rm.status).toBe(422)
    expect(rm.data.reason).toBe('score_mismatch')
    // 4) robot speed (40 ms per tap in every round) → implausible_speed
    const bot = play(sBot.seed, 1, 'good', 40)
    const rb = await submit(token, sBot.sessionId, bodyOf(bot.run))
    expect(rb.status).toBe(422)
    expect(rb.data.reason).toBe('implausible_speed')

    // 5) honest bad game → verified, below target, stage 2 stays locked
    const bad = play(sBad.seed, 1, 'bad')
    const rbad = await submit(token, sBad.sessionId, bodyOf(bad.run))
    expect(rbad.status).toBe(200)
    expect(rbad.data.passed).toBe(false)
    expect(rbad.data.score).toBe(bad.run.score)
    expect(rbad.data.next.unlocked).toBe(false)
    let p = await call('/memory/progress', { token })
    expect(p.data.stages[1].unlocked).toBe(false)

    // 6) honest perfect game → server score equals engine score, stage 2 unlocks
    const rg = await submit(token, sGood.sessionId, bodyOf(good.run))
    expect(rg.status).toBe(200)
    expect(rg.data.score).toBe(good.run.score)
    expect(rg.data.score).toBeGreaterThanOrEqual(memTargets(1).pass)
    expect(rg.data.stars).toBe(3)
    expect(rg.data.firstClear).toBe(true)
    expect(rg.data.next).toMatchObject({ stage: 2, unlocked: true })
    expect(rg.data.lastScore).toBe(bad.run.score)
    p = await call('/memory/progress', { token })
    expect(p.data.stages[0]).toMatchObject({ cleared: true, stars: 3, plays: 2 })
    expect(p.data.stages[1].unlocked).toBe(true)
    expect(p.data.stages[2].unlocked).toBe(false)
    expect((await call('/memory/sessions', { token, body: { stage: 2 } })).status).toBe(200)

    // 7) re-submitting the same session doesn't count twice
    const again = await submit(token, sGood.sessionId, bodyOf(good.run))
    expect(again.data.duplicate).toBe(true)
    p = await call('/memory/progress', { token })
    expect(p.data.stages[0].plays).toBe(2)
    // rejected session stays rejected
    expect((await submit(token, sFast.sessionId, bodyOf(fast.run))).status).toBe(409)
  }, 60000)

  it('오늘의 기억: same seed for everyone today, counted in daily ranking', async () => {
    const other = await guest()
    const a = await call('/memory/sessions', { token, body: { stage: 0 } })
    const b = await call('/memory/sessions', { token: other, body: { stage: 0 } })
    expect(a.status).toBe(200)
    expect(a.data.seed).toBe(b.data.seed)
    const g = play(a.data.seed, 0, 'good')
    const need = (displayMs(g.rounds) + g.run.responses.reduce((s, r) => s + r[1], 0)) * 0.8
    await sleep(need + 1500)
    const r = await submit(token, a.data.sessionId, bodyOf(g.run))
    expect(r.status).toBe(200)
    expect(r.data.score).toBe(g.run.score)
    const p = await call('/memory/progress', { token })
    expect(p.data.daily.best).toBe(g.run.score)
    expect(p.data.stages.every((s: any) => s.stage !== 0)).toBe(true)
    const rk = await call('/memory/rankings?period=daily', { token })
    expect(rk.status).toBe(200)
    expect(rk.data.me?.score).toBe(g.run.score)
  }, 60000)

  it('rankings + stats', async () => {
    for (const period of ['day', 'week', 'month', 'all']) {
      const rk = await call(`/memory/rankings?period=${period}`, { token })
      expect(rk.status).toBe(200)
      expect(rk.data.me?.score).toBeGreaterThanOrEqual(memTargets(1).pass)
    }
    expect((await call('/memory/rankings?period=nope', { token })).status).toBe(400)
    const st = await call('/memory/stats', { token })
    expect(st.status).toBe(200)
    expect(st.data.all.games).toBe(3)
    expect(st.data.all.kinds.where).toBeGreaterThan(0)
    expect(st.data.recent.length).toBe(3)
  })
})
