/**
 * 기억의 마을 API integration tests against a running server (default http://localhost:3000).
 *   npx vitest run tests/memory-api.int.test.ts
 * Sessions are opened in parallel and submitted after one shared wait, because the
 * server refuses a finished game that arrives faster than its memorise phases.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { execSync } from 'node:child_process'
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
  if (r.kind === 'where') return p.map((v) => (v + 1) % (r.cols * r.rows))
  if (r.kind === 'seq') return [(p[0] + 1) % (r.cols * r.rows)] // first tap wrong ends the round
  if (r.kind === 'path') return [(p[0] + 1) % (r.size * r.size) === r.path[0] ? (p[0] + 2) % (r.size * r.size) : (p[0] + 1) % (r.size * r.size)]
  if (r.kind === 'names' || r.kind === 'appt') return p.map((v) => (v + 1) % 4)
  if (r.kind === 'change') return [(r.target + 1) % (r.cols * r.rows)]
  if (r.kind === 'shop') return r.goods.map((g, i) => (r.list.includes(g) ? -1 : i)).filter((i) => i >= 0).slice(0, r.list.length)
  return [] // pairs: not used in these tests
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
    expect(p.data.summary.playable).toBe(30)
    expect(p.data.summary.recommended).toBe(1)
    const r = await call('/memory/sessions', { token, body: { stage: 2 } })
    expect(r.status).toBe(403)
    expect(r.data.error).toBe('stage_locked')
    const later = await call('/memory/sessions', { token, body: { stage: 13 } })
    expect(later.status).toBe(403)
    expect(later.data.error).toBe('stage_locked')
    expect((await call('/memory/sessions', { token, body: { stage: 31 } })).status).toBe(400)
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

  it('2차 games (장보기·얼굴과 이름·약속·거실) are re-scored by the server and unlock in order', async () => {
    const t2 = await guest()
    expect((await call('/memory/sessions', { token: t2, body: { stage: 13 } })).data.error).toBe('stage_locked')
    // give this account cleared stages right before each new chapter (local DB), then play the new games for real
    const uid = (await call('/me', { token: t2 })).data.user.id
    const now = Date.now()
    const vals = [12, 18, 21, 24].map((st) => `(${uid},${st},9999,3,1,${now},${now})`).join(',')
    execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT OR REPLACE INTO memory_progress (user_id,stage,best_score,stars,plays,cleared_at,updated_at) VALUES ${vals}"`, { stdio: 'ignore' })
    const stages = [13, 19, 22, 25]
    const sess = await Promise.all(stages.map((st) => call('/memory/sessions', { token: t2, body: { stage: st } })))
    sess.forEach((x) => expect(x.status).toBe(200))
    // stage 14 is still locked (13 not cleared yet)
    expect((await call('/memory/sessions', { token: t2, body: { stage: 14 } })).data.error).toBe('stage_locked')
    const games = sess.map((x, i) => play(x.data.seed, stages[i], i === 2 ? 'bad' : 'good'))
    const need = Math.max(...games.map((g) => (displayMs(g.rounds) + g.run.responses.reduce((a, r) => a + r[1], 0)) * 0.8))
    await sleep(need + 1500)
    for (let i = 0; i < stages.length; i++) {
      const r = await submit(t2, sess[i].data.sessionId, bodyOf(games[i].run))
      expect(r.status).toBe(200)
      expect(r.data.score).toBe(games[i].run.score)
      expect(r.data.passed).toBe(i !== 2)
    }
    const p = await call('/memory/progress', { token: t2 })
    expect(p.data.stages[13].unlocked).toBe(true) // 14 opens after clearing 13
    expect(p.data.stages[22].unlocked).toBe(false) // 23 stays locked: 22 was played badly
    expect(p.data.stages[25].unlocked).toBe(true)
    const st = await call('/memory/stats', { token: t2 })
    expect(st.data.all.kinds.shop).toBe(100)
    expect(st.data.all.kinds.names).toBe(100)
    expect(st.data.all.kinds.appt).toBe(0)
    expect(st.data.all.kinds.change).toBe(100)
  }, 90000)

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
