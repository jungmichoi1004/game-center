/**
 * 숨은그림 API integration tests against a running server (default http://localhost:3000).
 *   npx vitest run tests/hidden-api.int.test.ts
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { HIDDEN_ENGINE_VERSION, HiddenRun, hitFactor, kkHit } from '../src/hidden/engine'
import { sceneByNo } from '../src/hidden/scenes'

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
/** plays stage locally; gap ms between taps (kept short so the test is quick, total < real elapsed) */
function play(stage: number, opt: { kk?: boolean; miss?: number; fail?: boolean; gap?: number } = {}) {
  const scene = sceneByNo(Math.ceil(stage / 2))!
  const run = new HiddenRun(scene, stage % 2 ? 'diff' : 'find')
  const gap = opt.gap ?? 250
  let t = 0
  let far: [number, number] = [0, 0]
  for (let y = 0.02; y < 1; y += 0.03) for (let x = 0.02; x < 1; x += 0.03) if (run.targets.every((g) => hitFactor(g, x, y) > 1) && !kkHit(scene, x, y)) far = [x, y]
  if (opt.kk) run.apply([(t += gap), 0, scene.kk.x, scene.kk.y])
  for (let k = 0; k < (opt.fail ? 5 : opt.miss || 0); k++) run.apply([(t += gap), 0, far[0], far[1]])
  if (!opt.fail) for (const g of run.targets.slice(0, run.need)) run.apply([(t += gap), 0, g.cx, g.cy])
  return run
}
const open = (token: string, stage: number) => call('/hidden/sessions', { token, body: { stage } })
const submit = (token: string, id: string, run: HiddenRun, extra: object = {}) =>
  call(`/hidden/sessions/${id}/submit`, { token, body: { events: run.events, score: run.score, engineVersion: HIDDEN_ENGINE_VERSION, ...extra } })

describe('숨은그림 API', () => {
  let token = ''
  beforeAll(async () => { token = await guest() })

  it('requires auth, validates stage, locks stage 2', async () => {
    expect((await call('/hidden/progress')).status).toBe(401)
    expect((await open(token, 0)).status).toBe(400)
    expect((await open(token, 101)).status).toBe(400)
    expect((await open(token, 2)).data.error).toBe('stage_locked')
  })

  it('failed game is stored but does not unlock; clear unlocks stage 2; server recomputes score', async () => {
    const a = (await open(token, 1)).data
    const b = (await open(token, 1)).data
    const fail = play(1, { fail: true })
    const win = play(1, { kk: true, miss: 1 })
    await sleep(2600)
    const rf = await submit(token, a.sessionId, fail)
    expect(rf.status).toBe(200)
    expect(rf.data.cleared).toBe(false)
    expect((await open(token, 2)).data.error).toBe('stage_locked')
    const rw = await submit(token, b.sessionId, win)
    expect(rw.status).toBe(200)
    expect(rw.data.cleared).toBe(true)
    expect(rw.data.score).toBe(win.score)
    expect(rw.data.metrics.kk).toBe(true)
    expect(rw.data.firstClear).toBe(true)
    expect(rw.data.next).toMatchObject({ stage: 2, unlocked: true })
    // duplicate submit is idempotent
    const dup = await submit(token, b.sessionId, win)
    expect(dup.data.duplicate).toBe(true)
    expect((await open(token, 2)).status).toBe(200)
    const pr = (await call('/hidden/progress', { token })).data
    expect(pr.stages[0]).toMatchObject({ cleared: true, kk: true, plays: 2 })
    expect(pr.stages[1].unlocked).toBe(true)
    expect(pr.summary.recommended).toBe(2)
  })

  it('rejects wrong score, unfinished games, too-fast games and bad engine version', async () => {
    const s1 = (await open(token, 1)).data
    const s2 = (await open(token, 1)).data
    const s3 = (await open(token, 1)).data
    const s4 = (await open(token, 1)).data
    const run = play(1)
    await sleep(1800)
    expect((await submit(token, s1.sessionId, run, { score: run.score + 100 })).data.reason).toBe('score_mismatch')
    expect((await submit(token, s2.sessionId, run, { events: run.events.slice(0, 2), score: undefined })).data.reason).toBe('not_finished')
    const slow = play(1, { gap: 60000 })
    expect((await submit(token, s3.sessionId, slow)).data.reason).toBe('too_fast')
    expect((await submit(token, s4.sessionId, run, { engineVersion: 'x' })).data.error).toBe('engine_version_mismatch')
    // rejected session cannot be resubmitted
    expect((await submit(token, s1.sessionId, run)).status).toBe(409)
  })

  it('stats + rankings', async () => {
    const st = (await call('/hidden/stats', { token })).data
    expect(st.all.games).toBeGreaterThanOrEqual(2)
    expect(st.all.kk).toBeGreaterThanOrEqual(1)
    const rk = (await call('/hidden/rankings?period=week', { token })).data
    expect(rk.me).not.toBeNull()
    expect(rk.top.length).toBeGreaterThan(0)
    expect((await call('/hidden/rankings?period=zzz', { token })).status).toBe(400)
  })
})
