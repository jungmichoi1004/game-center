/**
 * 게임별 크레딧 지급 통합 시험 (서버 http://localhost:3000, .dev.vars ADMIN_KEY 필요)
 *   npx vitest run tests/credits-games.int.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { generateTrials, StroopRun, STROOP_ENGINE_VERSION } from '../src/stroop/engine'
import { HIDDEN_ENGINE_VERSION, HiddenRun } from '../src/hidden/engine'
import { sceneByNo } from '../src/hidden/scenes'
import { worldRef } from '../src/server/world'
import { stageClearReward, starReward, milestoneReward, DAILY_FIRST_REWARD } from '../src/server/rewards'

const BASE = process.env.BASE || 'http://localhost:3000'
const ADMIN = (() => {
  try {
    return /ADMIN_KEY=(.+)/.exec(readFileSync('.dev.vars', 'utf8'))?.[1].trim() || ''
  } catch {
    return ''
  }
})()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function call(path: string, opts: { method?: string; body?: unknown; token?: string; admin?: boolean } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}), ...(opts.admin ? { 'x-admin-key': ADMIN } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}
const guest = async () => (await call('/auth/guest', { body: {} })).data.token as string
const credits = async (t: string) => (await call('/me', { token: t })).data.user.credits as number
const sum = (r: any[]) => (r || []).reduce((a, x) => a + x.amount, 0)

async function stroopPlay(token: string, stage: number) {
  const s = await call('/stroop/sessions', { token, body: { stage } })
  expect(s.status).toBe(200)
  const run = new StroopRun(stage, generateTrials(s.data.seed, stage))
  generateTrials(s.data.seed, stage).forEach((t) => run.apply(t.answer, t.nogo ? t.limitMs : 200))
  await sleep(Math.min(run.responses.reduce((a, r) => a + r[1], 0) * 0.95, 70000))
  const r = await call(`/stroop/sessions/${s.data.sessionId}/submit`, { token, body: { responses: run.responses, score: run.score, engineVersion: STROOP_ENGINE_VERSION } })
  return { run, res: r, sessionId: s.data.sessionId as string }
}

describe('게임별 크레딧 규칙 (순수 함수)', () => {
  it('금액표가 설계와 같고 1회 상한 150 이하', () => {
    expect(stageClearReward('stroop', 1)).toBe(10)
    expect(stageClearReward('stroop', 8)).toBe(16)
    expect(stageClearReward('stroop', 15)).toBe(24)
    expect(stageClearReward('memory', 11)).toBe(8)
    expect(stageClearReward('bubble', 30)).toBe(12)
    expect(stageClearReward('hidden', 51)).toBe(4)
    expect(starReward('stroop', 3)).toBe(12)
    expect(starReward('hidden', 2)).toBe(0)
    expect(milestoneReward('stroop', 15)).toBe(50)
    expect(milestoneReward('memory', 20)).toBe(30)
    expect(milestoneReward('hidden', 30)).toBe(10)
    expect(milestoneReward('hidden', 31)).toBe(0)
    expect(DAILY_FIRST_REWARD).toBe(10)
    for (const g of ['stroop', 'memory', 'bubble', 'hidden'] as const)
      for (let st = 1; st <= 100; st++) expect(stageClearReward(g, st) + starReward(g, 2) + starReward(g, 3) + milestoneReward(g, st)).toBeLessThanOrEqual(150)
  })
})

describe('새 보상 ref 가 월드 ref 로 바뀐다 (failed 로 막히지 않음)', () => {
  const sub = 'w0123456789abcdef0123456789abcdef'
  it('stage/star/miles/daily/dchal', () => {
    expect(worldRef('stage:12:stroop:3', sub)).toBe(`stage:${sub}:stroop:3`)
    expect(worldRef('star:12:memory:4:3', sub)).toBe(`star:${sub}:memory:4:3`)
    expect(worldRef('miles:12:bubble:10', sub)).toBe(`miles:${sub}:bubble:10`)
    expect(worldRef('daily:12:2026-12-14', sub)).toBe(`daily:${sub}:2026-12-14`)
    expect(worldRef('dchal:12:memory:2026-12-14', sub)).toBe(`dchal:${sub}:memory:2026-12-14`)
    expect(worldRef('levelup:12:5', sub)).toBe(`level:${sub}:5`)
  })
})

describe('색깔 맞히기·숨은그림 크레딧 지급', () => {
  let token = ''
  let prevCap: number | null = null
  beforeAll(async () => {
    expect(ADMIN.length).toBeGreaterThanOrEqual(16)
    prevCap = (await call('/admin/settings', { admin: true })).data.dailyCreditCap
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 1500, minMsPerMove: 0, rateLimitPerMin: 1000 } })
    token = await guest()
  })
  afterAll(async () => {
    if (prevCap !== null) await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: prevCap } })
  })

  it('색깔 맞히기 1단계: 첫 클리어 + 별 + 하루 첫 훈련, 응답 합계 = 잔액 증가', async () => {
    const before = await credits(token)
    const { res, run } = await stroopPlay(token, 1)
    expect(res.status).toBe(200)
    expect(res.data.passed).toBe(true)
    const kinds = res.data.rewards.map((r: any) => r.kind)
    expect(kinds).toContain('stage_clear')
    expect(kinds).toContain('daily_first')
    expect(res.data.rewards.find((r: any) => r.kind === 'stage_clear').amount).toBe(10)
    expect(res.data.rewards.find((r: any) => r.kind === 'daily_first').amount).toBe(10)
    expect(run.score).toBe(res.data.score)
    const gain = sum(res.data.rewards)
    expect(gain).toBeGreaterThanOrEqual(20)
    expect(res.data.credits).toBe(before + gain)
    expect(await credits(token)).toBe(before + gain)
  }, 60000)

  it('같은 제출을 다시 보내도 크레딧이 늘지 않는다', async () => {
    const before = await credits(token)
    const first = await stroopPlay(token, 1) // 두 번째 플레이: 단계·별 보상은 이미 받음, 하루 첫 훈련도 이미 받음
    expect(first.res.data.rewards.filter((r: any) => ['stage_clear', 'daily_first'].includes(r.kind))).toHaveLength(0)
    const mid = await credits(token)
    const dupBody = { responses: first.run.responses, score: first.run.score, engineVersion: STROOP_ENGINE_VERSION }
    const dup = await call(`/stroop/sessions/${first.sessionId}/submit`, { token, body: dupBody })
    expect(dup.data.duplicate).toBe(true)
    expect(dup.data.rewards).toBeUndefined()
    expect(await credits(token)).toBe(mid)
    expect(mid).toBeGreaterThanOrEqual(before)
  }, 60000)

  it('하루 한도가 모자라면 단계 보상은 통째로 넘기고, 한도를 풀면 다음 도전에 받는다 (분실 없음)', async () => {
    const t2 = await guest()
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 5 } })
    const a = await stroopPlay(t2, 1)
    expect(a.res.data.passed).toBe(true)
    expect(a.res.data.rewards.filter((r: any) => r.kind === 'stage_clear')).toHaveLength(0)
    expect(await credits(t2)).toBeLessThanOrEqual(5)
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 1500 } })
    const b = await stroopPlay(t2, 1)
    expect(b.res.data.rewards.find((r: any) => r.kind === 'stage_clear')?.amount).toBe(10)
  }, 60000)

  it('숨은그림 1단계 클리어: 단계 보상 3 + 하루 첫 훈련 10', async () => {
    const t3 = await guest()
    const o = (await call('/hidden/sessions', { token: t3, body: { stage: 1 } })).data
    const scene = sceneByNo(1)!
    const run = new HiddenRun(scene, 'diff')
    let tt = 0
    for (const g of run.targets.slice(0, run.need)) run.apply([(tt += 250), 0, g.cx, g.cy])
    await sleep(2600)
    const before = await credits(t3)
    const r = await call(`/hidden/sessions/${o.sessionId}/submit`, { token: t3, body: { events: run.events, score: run.score, engineVersion: HIDDEN_ENGINE_VERSION } })
    expect(r.status).toBe(200)
    expect(r.data.cleared).toBe(true)
    expect(r.data.rewards.find((x: any) => x.kind === 'stage_clear').amount).toBe(3)
    expect(r.data.rewards.find((x: any) => x.kind === 'daily_first').amount).toBe(10)
    expect(r.data.credits).toBe(before + sum(r.data.rewards))
  }, 30000)

  it('실패한 판은 단계 보상 없음, 하루 첫 훈련은 지급 (그날 한 번만)', async () => {
    const t4 = await guest()
    const o = (await call('/hidden/sessions', { token: t4, body: { stage: 1 } })).data
    const run = new HiddenRun(sceneByNo(1)!, 'diff')
    let tt = 0
    for (let k = 0; k < 5; k++) run.apply([(tt += 250), 0, 0.001, 0.001])
    await sleep(1800)
    const r = await call(`/hidden/sessions/${o.sessionId}/submit`, { token: t4, body: { events: run.events, score: run.score, engineVersion: HIDDEN_ENGINE_VERSION } })
    expect(r.status).toBe(200)
    expect(r.data.cleared).toBe(false)
    expect(r.data.rewards.map((x: any) => x.kind)).toEqual(['daily_first'])
  }, 30000)
})
