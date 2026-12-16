/**
 * 버블바다 API integration tests against a running server (default http://localhost:3000).
 *   npx vitest run tests/bubble-api.int.test.ts
 * Sessions are opened first and submitted after one shared wait, because the server
 * refuses a finished game that arrives faster than its own move timestamps.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LEGACY_BUBBLE_VERSION, BUBBLE_ENGINE_VERSION, BubbleRun, findChain, type Boosters } from '../src/bubble/engine'
import { bubbleTargets } from '../src/bubble/targets'

const BASE = process.env.BASE || 'http://localhost:3000'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const GAP = 320 // ms between moves in the simulated games

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}
const guest = async () => (await call('/auth/guest', { body: {} })).data.token as string

/** plays a whole game locally. good = longest chains, bad = only 3-chains. */
function play(seed: number, stage: number, boosters: Boosters, quality: 'good' | 'bad', gap = GAP) {
  const run = new BubbleRun(stage, seed, boosters)
  let t = 0
  for (let k = 0; k < 300 && !run.finished; k++) {
    t += gap
    if (run.timed && t > run.limitMs) break
    let mv: number[]
    if (quality === 'good') {
      const bomb = run.cells.findIndex((c) => c.t === 1)
      mv = bomb >= 0 ? [bomb] : findChain(run, { maxLen: 12, budget: 20000, clams: true, color: run.target })
      if (!mv.length) mv = findChain(run, { maxLen: 12, budget: 20000, clams: true })
    } else mv = findChain(run, { maxLen: 3, budget: 4000 })
    expect(run.apply([t, ...mv])).not.toBeNull()
  }
  run.timeUp()
  return run
}
const open = async (token: string, stage: number, boosters: Boosters = {}) => call('/bubble/sessions', { token, body: { stage, boosters, engineVersion: BUBBLE_ENGINE_VERSION } })
const submit = (token: string, id: string, run: BubbleRun, extra: object = {}) =>
  call(`/bubble/sessions/${id}/submit`, { token, body: { moves: run.responses, score: run.score, engineVersion: BUBBLE_ENGINE_VERSION, ...extra } })
const lastT = (run: BubbleRun) => run.responses[run.responses.length - 1][0]

describe('버블바다 API', () => {
  let token = ''
  beforeAll(async () => {
    token = await guest()
  })

  it('requires auth', async () => {
    expect((await call('/bubble/progress')).status).toBe(401)
    expect((await call('/bubble/sessions', { body: { stage: 1 } })).status).toBe(401)
    expect((await call('/bubble/shop', { body: { item: 'rainbow' } })).status).toBe(401)
  })

  it('new player: 30 stages, only stage 1 open, starter help items, invalid stage refused', async () => {
    const p = await call('/bubble/progress', { token })
    expect(p.status).toBe(200)
    expect(p.data.stages.length).toBe(30)
    expect(p.data.stages[0].unlocked).toBe(true)
    expect(p.data.stages.slice(1).every((s: any) => !s.unlocked)).toBe(true)
    expect(p.data.summary.recommended).toBe(1)
    expect(p.data.wallet).toEqual({ pearls: 0, rainbow: 2, shuffle: 1, plus: 1 })
    const r = await open(token, 2)
    expect(r.status).toBe(403)
    expect(r.data.error).toBe('stage_locked')
    expect(r.data.requires.stage).toBe(1)
    expect((await open(token, 31)).status).toBe(400)
    expect((await open(token, -1)).status).toBe(400)
  })

  it('anti-cheat, server re-scoring, lock → unlock, idempotent submit, pearls', async () => {
    const pass = bubbleTargets(1).pass
    // open several sessions in parallel
    const s = await Promise.all([open(token, 1), open(token, 1), open(token, 1), open(token, 1), open(token, 1), open(token, 1), open(token, 1)])
    for (const x of s) expect(x.status).toBe(200)
    const [sFast, sBad, sMismatch, sSeed, sSpeed, sGood, sOther] = s.map((x) => x.data as { sessionId: string; seed: number })

    // 1) submitted immediately although the last move is many seconds in → too_fast
    const rFast = play(sFast.seed, 1, {}, 'good', 2000)
    const f = await submit(token, sFast.sessionId, rFast)
    expect(f.status).toBe(422)
    expect(f.data.reason).toBe('too_fast')
    // a rejected session stays rejected
    expect((await submit(token, sFast.sessionId, rFast)).status).toBe(409)

    // games to submit after a shared wait
    const rBad = play(sBad.seed, 1, {}, 'bad')
    expect(rBad.score).toBeLessThan(pass)
    const rMis = play(sMismatch.seed, 1, {}, 'good')
    const rSeed = play(sSeed.seed + 1, 1, {}, 'good') // played on another seed
    const rSpeed = play(sSpeed.seed, 1, {}, 'good', 60) // bot speed
    const rGood = play(sGood.seed, 1, {}, 'good')
    expect(rGood.score).toBeGreaterThanOrEqual(pass)
    const wait = Math.max(lastT(rBad), lastT(rMis), lastT(rSeed), lastT(rGood)) + 300
    await sleep(wait)

    // 2) client claims a higher score → rejected
    const m = await submit(token, sMismatch.sessionId, rMis, { score: rMis.score + 500 })
    expect(m.status).toBe(422)
    expect(m.data.reason).toBe('score_mismatch')
    // 3) moves from a different board → illegal / mismatch
    const sd = await submit(token, sSeed.sessionId, rSeed)
    expect(sd.status).toBe(422)
    // 4) inhumanly fast moves
    const sp = await submit(token, sSpeed.sessionId, rSpeed)
    expect(sp.status).toBe(422)
    expect(sp.data.reason).toBe('implausible_speed')
    // 5) another user's session
    const other = await guest()
    expect((await submit(other, sOther.sessionId, rGood)).status).toBe(404)

    // 6) bad game: verified but below target → stage 2 stays locked
    const b = await submit(token, sBad.sessionId, rBad)
    expect(b.status).toBe(200)
    expect(b.data.score).toBe(rBad.score)
    expect(b.data.passed).toBe(false)
    expect(b.data.stars).toBe(0)
    expect(b.data.next.unlocked).toBe(false)
    expect(b.data.pearls).toBe(5)
    expect((await open(token, 2)).status).toBe(403)

    // 7) good game: passed → stage 2 opens, pearls, first clear
    const g = await submit(token, sGood.sessionId, rGood)
    expect(g.status).toBe(200)
    expect(g.data.score).toBe(rGood.score)
    expect(g.data.passed).toBe(true)
    expect(g.data.firstClear).toBe(true)
    expect(g.data.next).toEqual({ stage: 2, unlocked: true, newlyUnlocked: true })
    expect(g.data.pearls).toBe(10 + g.data.stars * 10 + 20)
    expect(g.data.wallet.pearls).toBe(5 + g.data.pearls)
    expect(g.data.todayRank.rank).toBeGreaterThanOrEqual(1)
    // duplicate submit → no double reward
    const dup = await submit(token, sGood.sessionId, rGood)
    expect(dup.status).toBe(200)
    expect(dup.data.duplicate).toBe(true)
    const p = await call('/bubble/progress', { token })
    expect(p.data.wallet.pearls).toBe(5 + g.data.pearls)
    expect(p.data.stages[0].cleared).toBe(true)
    expect(p.data.stages[0].best).toBe(rGood.score)
    expect(p.data.stages[1].unlocked).toBe(true)
    expect(p.data.stages[2].unlocked).toBe(false)
    expect((await open(token, 2)).status).toBe(200)
    // replays of a cleared stage stay allowed
    expect((await open(token, 1)).status).toBe(200)
  }, 60000)

  it('help items: consumed at start, refused when empty, shop with pearls', async () => {
    const t = await guest()
    // starter: rainbow 2, shuffle 1, plus 1
    const a = await open(t, 1, { rainbow: true, shuffle: true, plus: true })
    expect(a.status).toBe(200)
    expect(a.data.boosters).toEqual({ rainbow: true, shuffle: true, plus: true })
    expect(a.data.wallet).toEqual({ pearls: 0, rainbow: 1, shuffle: 0, plus: 0 })
    const b = await open(t, 1, { shuffle: true })
    expect(b.status).toBe(409)
    expect(b.data.error).toBe('not_enough_items')
    // nothing was taken by the refused request
    expect((await call('/bubble/progress', { token: t })).data.wallet.rainbow).toBe(1)
    // shop without pearls
    const sh = await call('/bubble/shop', { token: t, body: { item: 'rainbow' } })
    expect(sh.status).toBe(409)
    expect(sh.data.error).toBe('not_enough_pearls')
    expect((await call('/bubble/shop', { token: t, body: { item: 'gold' } })).status).toBe(400)
    // the booster game replays with its boosters: +3 moves and a rainbow on the board
    const run = play(a.data.seed, 1, a.data.boosters, 'good')
    expect(run.movesMax).toBe(18)
    await sleep(lastT(run) + 300)
    const r = await submit(t, a.data.sessionId, run)
    expect(r.status).toBe(200)
    expect(r.data.score).toBe(run.score)
    // playing it as if no boosters were used must not verify
    const c = await open(t, 1)
    const plain = play(c.data.seed, 1, { plus: true }, 'good')
    await sleep(lastT(plain) + 300)
    expect((await submit(t, c.data.sessionId, plain)).status).toBe(422)
    // pearls now buy an item (price 40 for rainbow)
    const w = (await call('/bubble/progress', { token: t })).data.wallet
    expect(w.pearls).toBeGreaterThanOrEqual(40)
    const buy = await call('/bubble/shop', { token: t, body: { item: 'rainbow' } })
    expect(buy.status).toBe(200)
    expect(buy.data.wallet.pearls).toBe(w.pearls - 40)
    expect(buy.data.wallet.rainbow).toBe(w.rainbow + 1)
  }, 60000)

  it('parallel shop requests cannot overspend pearls', async () => {
    const t = await guest()
    const s = (await open(t, 1)).data
    const run = play(s.seed, 1, {}, 'good')
    await sleep(lastT(run) + 300)
    await submit(t, s.sessionId, run)
    const before = (await call('/bubble/progress', { token: t })).data.wallet
    const res = await Promise.all(Array.from({ length: 6 }, () => call('/bubble/shop', { token: t, body: { item: 'plus' } })))
    const ok = res.filter((r) => r.status === 200).length
    const after = (await call('/bubble/progress', { token: t })).data.wallet
    expect(ok).toBe(Math.floor(before.pearls / 50))
    expect(after.pearls).toBe(before.pearls - ok * 50)
    expect(after.pearls).toBeGreaterThanOrEqual(0)
    expect(after.plus).toBe(before.plus + ok)
  }, 60000)

  it('daily: same seed for everyone, no help items, daily ranking + stats', async () => {
    const t2 = await guest()
    const d1 = await open(token, 0, { rainbow: true })
    const d2 = await open(t2, 0)
    expect(d1.status).toBe(200)
    expect(d1.data.seed).toBe(d2.data.seed)
    expect(d1.data.boosters).toEqual({ rainbow: false, shuffle: false, plus: false })
    const run = play(d1.data.seed, 0, {}, 'good')
    await sleep(lastT(run) + 300)
    const r = await submit(token, d1.data.sessionId, run)
    expect(r.status).toBe(200)
    expect(r.data.next).toBeNull()
    const rk = await call('/bubble/rankings?period=daily', { token })
    expect(rk.status).toBe(200)
    expect(rk.data.me.score).toBe(run.score)
    const wk = await call('/bubble/rankings?period=week', { token })
    expect(wk.status).toBe(200)
    expect(wk.data.me).not.toBeNull()
    const ids = wk.data.top.map((x: any) => x.userId)
    expect(new Set(ids).size).toBe(ids.length)
    expect((await call('/bubble/rankings?period=year', { token })).status).toBe(400)
    const st = await call('/bubble/stats', { token })
    expect(st.status).toBe(200)
    expect(st.data.all.games).toBeGreaterThanOrEqual(3)
    expect(st.data.all.longest).toBeGreaterThanOrEqual(3)
    expect(st.data.recent[0].stage).toBe(0)
  }, 60000)

  it('pins legacy sessions and rejects unknown versions before spending items', async () => {
    const t = await guest()
    const bad = await call('/bubble/sessions',{token:t,body:{stage:1,boosters:{shuffle:true},engineVersion:'unknown'}})
    expect(bad.status).toBe(400)
    const old = await call('/bubble/sessions',{token:t,body:{stage:1,boosters:{shuffle:true}}})
    expect(old.data.engineVersion).toBe(LEGACY_BUBBLE_VERSION)
    expect(old.data.wallet.shuffle).toBe(0)
    const current = await open(t,1)
    expect(current.data.engineVersion).toBe(BUBBLE_ENGINE_VERSION)
  })

  it('engine version mismatch refused', async () => {
    const s = (await open(token, 1)).data
    const r = await call(`/bubble/sessions/${s.sessionId}/submit`, { token, body: { moves: [], score: 0, engineVersion: 'b0.0.1' } })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('engine_version_mismatch')
  })
})
