/**
 * API integration tests against a running server (default http://localhost:3000).
 *   npm run test:api            (server must be running with local D1 + .dev.vars ADMIN_KEY)
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { newGame, applyMove, previewLines, type GameState, type Move } from '../src/engine/game'
import { SHAPES } from '../src/engine/shapes'
import { canPlace, masksFromCells } from '../src/engine/board'
import { readFileSync } from 'node:fs'

const BASE = process.env.BASE || 'http://localhost:3000'
const ADMIN = (() => {
  try {
    return /ADMIN_KEY=(.+)/.exec(readFileSync('.dev.vars', 'utf8'))?.[1].trim() || ''
  } catch {
    return ''
  }
})()

async function call(path: string, opts: { method?: string; body?: unknown; token?: string; admin?: boolean } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}),
      ...(opts.admin ? { 'x-admin-key': ADMIN } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}

function bot(s: GameState): Move | null {
  let best: Move | null = null
  let bs = -1
  for (let k = 0; k < 3; k++) {
    const p = s.tray[k]
    if (!p) continue
    const sh = SHAPES[p.shape]
    const m = masksFromCells(s.cells)
    for (let r = 0; r <= 8 - sh.h; r++)
      for (let c = 0; c <= 8 - sh.w; c++) {
        if (!canPlace(m, sh, r, c)) continue
        const l = previewLines(s, k, r, c)!
        const sc = (l.rows.length + l.cols.length) * 100 + sh.size + (r * 8 + c) * 0.001
        if (sc > bs) { bs = sc; best = [k, r, c] }
      }
  }
  return best
}

function playOut(seed: number, mode: 'flow' | 'daily'): { moves: Move[]; state: GameState } {
  const st = newGame(seed, mode)
  const moves: Move[] = []
  while (!st.over) {
    const mv = bot(st)!
    applyMove(st, mv)
    moves.push(mv)
  }
  return { moves, state: st }
}

let tokenA = ''
let tokenB = ''
let prevSettings: any = null

beforeAll(async () => {
  expect(ADMIN.length).toBeGreaterThanOrEqual(16)
  const s = await call('/admin/settings', { admin: true })
  expect(s.status).toBe(200)
  prevSettings = s.data
  // allow instant bot submissions during the test
  const u = await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: 0, rateLimitPerMin: 1000, dailyCreditCap: 1500 } })
  expect(u.status).toBe(200)
})

afterAll(async () => {
  if (prevSettings) await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: prevSettings.dailyCreditCap, minMsPerMove: prevSettings.minMsPerMove, rateLimitPerMin: prevSettings.rateLimitPerMin } })
})

describe('auth', () => {
  it('creates guest accounts', async () => {
    const a = await call('/auth/guest', { body: { nickname: '테스터A' } })
    expect(a.status).toBe(200)
    expect(a.data.token).toMatch(/^[a-f0-9]{64}$/)
    expect(a.data.user.nickname).toBe('테스터A')
    tokenA = a.data.token
    const b = await call('/auth/guest', { body: { nickname: 'Tester B' } })
    tokenB = b.data.token
  })
  it('rejects unauthenticated / bad tokens', async () => {
    expect((await call('/me')).status).toBe(401)
    expect((await call('/me', { token: 'f'.repeat(64) })).status).toBe(401)
    expect((await call('/sessions', { body: {} })).status).toBe(401)
  })
  it('validates nickname', async () => {
    expect((await call('/me', { method: 'PATCH', token: tokenA, body: { nickname: '<script>' } })).status).toBe(400)
    expect((await call('/me', { method: 'PATCH', token: tokenA, body: { nickname: 'a' } })).status).toBe(400)
    const ok = await call('/me', { method: 'PATCH', token: tokenA, body: { nickname: '블록 마스터' } })
    expect(ok.status).toBe(200)
    expect(ok.data.user.nickname).toBe('블록 마스터')
  })
  it('admin endpoints are protected', async () => {
    expect((await call('/admin/settings')).status).toBe(403)
    expect((await call('/admin/settings', { method: 'PUT', body: { dailyCreditCap: 99999 } })).status).toBe(403)
  })
})

describe('session verification', () => {
  let verifiedScore = 0
  it('verifies an honest game and awards XP once', async () => {
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    expect(s.status).toBe(200)
    const { moves, state } = playOut(s.data.seed, 'flow')
    const sub = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { activeMs: 1, moves, score: state.score, engineVersion: s.data.engineVersion } })
    expect(sub.status).toBe(200)
    expect(sub.data.status).toBe('verified')
    expect(sub.data.score).toBe(state.score)
    expect(sub.data.xp).toBeGreaterThan(0)
    verifiedScore = state.score
    // duplicate submit → idempotent, no double XP
    const me1 = await call('/me', { token: tokenA })
    const dup = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score, engineVersion: s.data.engineVersion } })
    expect(dup.status).toBe(200)
    expect(dup.data.duplicate).toBe(true)
    const me2 = await call('/me', { token: tokenA })
    expect(me2.data.user.xp).toBe(me1.data.user.xp)
    expect(me2.data.user.bestScore).toBe(verifiedScore)
  })

  it('isolates personal reports and counts a verified session once', async () => {
    const path = '/training/summary'
    expect((await call(path)).status).toBe(401)
    const { data } = await call(path, {token: tokenA})
    expect(data.report.streak).toBe(1)
    expect(data.report.days).toEqual([{day:data.report.today, training:'blockflow', best:verifiedScore, plays:1, measured:1, ms:1}])
    expect(data.report.earnings.some((x:any) => x.training === 'blockflow' && x.amount > 0)).toBe(true)
    expect((await call(path, {token: tokenB})).data.report.days).toEqual([])
  })

  it('concurrent duplicate submits only award once', async () => {
    const s = await call('/sessions', { token: tokenB, body: { mode: 'flow' } })
    const { moves, state } = playOut(s.data.seed, 'flow')
    const body = { moves, score: state.score, engineVersion: s.data.engineVersion }
    const rs = await Promise.all([1, 2, 3, 4].map(() => call(`/sessions/${s.data.sessionId}/submit`, { token: tokenB, body })))
    const fresh = rs.filter((r) => r.status === 200 && r.data.status === 'verified' && !r.data.duplicate)
    expect(fresh.length).toBe(1)
    const st = await call('/stats', { token: tokenB })
    expect(st.data.games).toBe(1)
  })

  it('rejects a tampered score', async () => {
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    const { moves, state } = playOut(s.data.seed, 'flow')
    const r = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score + 5000, engineVersion: s.data.engineVersion } })
    expect(r.status).toBe(422)
    expect(r.data.reason).toBe('score_mismatch')
    // and it stays rejected
    const again = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score, engineVersion: s.data.engineVersion } })
    expect(again.status).toBe(409)
  })

  it('rejects moves played against a different seed (forged replay)', async () => {
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    const { moves, state } = playOut((s.data.seed + 1) >>> 0, 'flow')
    const r = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score, engineVersion: s.data.engineVersion } })
    expect(r.status === 422 || r.status === 400).toBe(true)
  })

  it('rejects unfinished games and other users sessions', async () => {
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    const { moves } = playOut(s.data.seed, 'flow')
    const partial = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves: moves.slice(0, 3), engineVersion: s.data.engineVersion } })
    expect(partial.status).toBe(400)
    expect(partial.data.error).toBe('game_not_over')
    const other = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenB, body: { moves, engineVersion: s.data.engineVersion } })
    expect(other.status).toBe(404)
  })

  it('rejects wrong engine version', async () => {
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    const r = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves: [[0, 0, 0]], engineVersion: '0.0.1' } })
    expect(r.status).toBe(400)
    expect(r.data.error).toBe('engine_version_mismatch')
  })

  it('enforces too-fast check when enabled', async () => {
    await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: 120 } })
    const s = await call('/sessions', { token: tokenA, body: { mode: 'flow' } })
    const { moves, state } = playOut(s.data.seed, 'flow')
    const r = await call(`/sessions/${s.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score, engineVersion: s.data.engineVersion } })
    expect(r.status).toBe(422)
    expect(r.data.reason).toBe('too_fast')
    await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: 0 } })
  })
})

describe('daily challenge', () => {
  it('gives every player the same seed today', async () => {
    const a = await call('/sessions', { token: tokenA, body: { mode: 'daily' } })
    const b = await call('/sessions', { token: tokenB, body: { mode: 'daily' } })
    expect(a.data.seed).toBe(b.data.seed)
    expect(a.data.challengeDate).toBeTruthy()
    const { moves, state } = playOut(a.data.seed, 'daily')
    const r = await call(`/sessions/${a.data.sessionId}/submit`, { token: tokenA, body: { moves, score: state.score, engineVersion: a.data.engineVersion } })
    expect(r.data.status).toBe('verified')
    const rk = await call('/rankings?mode=daily', { token: tokenA })
    expect(rk.data.top.length).toBeGreaterThanOrEqual(1)
    expect(rk.data.me.score).toBe(state.score)
  })
})

describe('rankings', () => {
  it('lists one best entry per user, sorted, with my rank', async () => {
    for (const period of ['day', 'week', 'month', 'all']) {
      const r = await call(`/rankings?period=${period}`, { token: tokenA })
      expect(r.status).toBe(200)
      const ids = r.data.top.map((x: any) => x.userId)
      expect(new Set(ids).size).toBe(ids.length)
      for (let i = 1; i < r.data.top.length; i++) expect(r.data.top[i - 1].score).toBeGreaterThanOrEqual(r.data.top[i].score)
      expect(r.data.me).not.toBeNull()
    }
    expect((await call('/rankings?period=bogus')).status).toBe(400)
  })
})

describe('missions & credits', () => {
  it('first_game is issued automatically and cannot be claimed twice', async () => {
    const m = await call('/missions', { token: tokenA })
    expect(m.status).toBe(200)
    const first = m.data.missions.find((x: any) => x.id === 'first_game')
    expect(first.done).toBe(true)
    const before = (await call('/me', { token: tokenA })).data.user.credits
    const results = await Promise.all([1, 2, 3].map(() => call('/missions/first_game/claim', { token: tokenA, body: {} })))
    const ok = results.filter((r) => r.status === 200)
    expect(first.claimed).toBe(true)
    expect(ok.length).toBe(0)
    expect(results.every(r=>r.status===409)).toBe(true)
    const after = (await call('/me', { token: tokenA })).data.user.credits
    expect(after).toBe(before)
    const again = await call('/missions/first_game/claim', { token: tokenA, body: {} })
    expect(again.status).toBe(409)
  })
  it('cannot claim incomplete or unknown missions', async () => {
    const fresh = await call('/auth/guest', { body: {} })
    const r = await call('/missions/first_game/claim', { token: fresh.data.token, body: {} })
    expect(r.status).toBe(400)
    const u = await call('/missions/not_a_mission/claim', { token: fresh.data.token, body: {} })
    expect(u.status).toBe(404)
  })
  it('respects the daily credit cap', async () => {
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 0 } })
    const fresh = await call('/auth/guest', { body: {} })
    const t = fresh.data.token
    const s = await call('/sessions', { token: t, body: { mode: 'flow' } })
    const { moves, state } = playOut(s.data.seed, 'flow')
    await call(`/sessions/${s.data.sessionId}/submit`, { token: t, body: { moves, score: state.score, engineVersion: s.data.engineVersion } })
    const c = await call('/missions/first_game/claim', { token: t, body: {} })
    expect(c.status).toBe(200)
    expect(c.data.granted).toBe(0)
    expect(c.data.capped).toBe(true)
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: prevSettings.dailyCreditCap } })
  })
  it('rewards endpoint marks credits as test', async () => {
    const r = await call('/rewards', { token: tokenA })
    expect(r.status).toBe(200)
    expect(r.data.creditsAreTest).toBe(true)
    const w = await call('/rewards/weekly/claim', { token: tokenA, body: {} })
    expect([400, 200, 409]).toContain(w.status) // no previous-week data in a fresh DB → 400
  })
})

describe('stats', () => {
  it('returns aggregated verified stats', async () => {
    const r = await call('/stats', { token: tokenA })
    expect(r.status).toBe(200)
    expect(r.data.games).toBeGreaterThanOrEqual(2)
    expect(r.data.best).toBeGreaterThan(0)
    expect(Array.isArray(r.data.recent)).toBe(true)
  })
})
