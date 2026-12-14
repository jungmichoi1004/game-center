/**
 * 포켓명상 API 통합 시험 (실행 중인 서버 필요, 기본 http://localhost:3000).
 *   npx vitest run tests/meditation-api.int.test.ts
 * 시간이 걸리는 조건(15초 출석 만료, 완료 판정)은 로컬 D1 값을 직접 고쳐서 확인한다.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { execSync } from 'node:child_process'
import { EPOCH, cycleMs, programById } from '../src/meditation/programs'

const BASE = process.env.BASE || 'http://localhost:3000'
async function call(path: string, opts: { method?: string; body?: unknown; token?: string; raw?: string } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined || opts.raw !== undefined ? 'POST' : 'GET'),
    headers: { ...(opts.raw !== undefined ? { 'content-type': 'text/plain' } : { 'content-type': 'application/json' }), ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}) },
    body: opts.raw !== undefined ? opts.raw : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}
const guest = async (nickname: string) => (await call('/auth/guest', { body: { nickname } })).data.token as string
const sql = (q: string) => execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "${q.replace(/"/g, '\\"')}"`, { stdio: 'ignore' })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const rnd = () => Math.floor(Math.random() * 90000 + 10000)

describe('포켓명상 API', { timeout: 60_000 }, () => {
  let A = '', B = '', C = ''
  let nickA = '', nickB = ''
  beforeAll(async () => {
    nickA = `가온${rnd()}`.slice(0, 12)
    nickB = `나래${rnd()}`.slice(0, 12)
    A = await guest(nickA)
    B = await guest(nickB)
    C = await guest(`다솜${rnd()}`.slice(0, 12))
  })

  it('로그인 없음 401 / 없는 프로그램 400 / 시계', async () => {
    expect((await call('/meditation/clock')).status).toBe(401)
    expect((await call('/meditation/rooms')).status).toBe(401)
    expect((await call('/meditation/start', { body: { program: 'box' } })).status).toBe(401)
    expect((await call('/meditation/start', { token: A, body: { program: 'nope' } })).status).toBe(400)
    expect((await call('/meditation/start', { token: A, body: {} })).status).toBe(400)
    const t0 = Date.now()
    const c = await call('/meditation/clock', { token: A })
    expect(c.status).toBe(200)
    expect(Math.abs(c.data.now - t0)).toBeLessThan(3000)
  })

  it('시작: 다음 숨 처음(3초 이상 여유)에 맞춰 시작 시각을 준다', async () => {
    for (const id of ['box', 'breathing_478', 'bhramari']) {
      const p = programById(id)!
      const r = await call('/meditation/start', { token: A, body: { program: id } })
      expect(r.status).toBe(200)
      expect(r.data.startAt - r.data.now).toBeGreaterThanOrEqual(3000 - 50)
      expect(Math.abs((r.data.startAt - EPOCH) % cycleMs(p))).toBe(0) // EPOCH 보다 이전 시각이면 -0 이 나올 수 있음
      expect(r.data.sessionId).toMatch(/^[a-f0-9]{32}$/)
    }
    await call('/meditation/leave', { raw: '' })
  })

  it('같은 방의 두 사람은 서로 보이고, 다른 방은 안 보인다', async () => {
    const a = (await call('/meditation/start', { token: A, body: { program: 'box' } })).data
    const b = (await call('/meditation/start', { token: B, body: { program: 'box' } })).data
    const c = (await call('/meditation/start', { token: C, body: { program: 'bhramari' } })).data
    const ba = await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId, state: 'preparing' } })
    const bb = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId, state: 'preparing' } })
    const bc = await call('/meditation/beat', { token: C, body: { sessionId: c.sessionId, state: 'preparing' } })
    expect(ba.status).toBe(200)
    expect(bb.data.people.map((x: any) => x.nick)).toEqual(expect.arrayContaining([nickA, nickB]))
    expect(bb.data.people.find((x: any) => x.me).nick).toBe(nickB)
    expect(bb.data.count).toBeGreaterThanOrEqual(2)
    // 다른 방(벌) 사람 C 는 박스 방 목록에 없다
    expect(bb.data.people.some((x: any) => x.nick.startsWith('다솜'))).toBe(false)
    expect(bc.data.people.some((x: any) => x.nick === nickA)).toBe(false)
    const rooms = (await call('/meditation/rooms', { token: A })).data
    expect(rooms.rooms.box).toBeGreaterThanOrEqual(2)
    expect(rooms.rooms.bhramari).toBeGreaterThanOrEqual(1)
    expect(Object.keys(rooms.rooms).sort()).toEqual(['bhramari', 'box', 'breathing_478'])
    await call('/meditation/leave', { raw: JSON.stringify({ sessionId: c.sessionId }) })
  })

  it('응답에 회원 번호·이메일이 없다 (uid 는 임시 해시)', async () => {
    const a = (await call('/meditation/start', { token: A, body: { program: 'box' } })).data
    const b = (await call('/meditation/start', { token: B, body: { program: 'box' } })).data
    await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId } })
    const r = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    const txt = JSON.stringify(r.data)
    expect(txt).not.toMatch(/email|phone|external|user_id|token/i)
    for (const p of r.data.people) {
      expect(Object.keys(p).sort()).toEqual(['avatar', 'charId', 'me', 'nick', 'since', 'state', 'uid'])
      expect(p.uid).toMatch(/^[a-f0-9]{10}$/)
    }
    // 세션이 바뀌면 uid 도 바뀐다 (사람을 따라다니는 번호가 아님)
    const b2 = (await call('/meditation/start', { token: B, body: { program: 'box' } })).data
    const r2 = await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId } })
    const uidB1 = r.data.people.find((x: any) => x.me).uid
    const uidB2 = r2.data.people.find((x: any) => x.nick === nickB)?.uid
    expect(uidB2).toBeTruthy()
    expect(uidB2).not.toBe(uidB1)
    await call('/meditation/leave', { raw: b2.sessionId })
  })

  it('이름 없이 함께하기: 다른 사람에게는 「명상 친구」, 나는 내 이름', async () => {
    const a = (await call('/meditation/start', { token: A, body: { program: 'bhramari' } })).data
    const b = (await call('/meditation/start', { token: B, body: { program: 'bhramari', anon: true } })).data
    await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    const forA = await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId } })
    expect(forA.data.people.some((x: any) => x.nick === nickB)).toBe(false)
    expect(forA.data.people.some((x: any) => x.nick === '명상 친구' && x.charId === null)).toBe(true)
    await sleep(1600)
    const forB = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    expect(forB.data.people.find((x: any) => x.me).nick).toBe(nickB)
    await call('/meditation/leave', { raw: a.sessionId })
    await call('/meditation/leave', { raw: b.sessionId })
  })

  it('leave 는 즉시 사라지고, 15초 지나면 사라진다', async () => {
    const a = (await call('/meditation/start', { token: A, body: { program: 'bhramari' } })).data
    const b = (await call('/meditation/start', { token: B, body: { program: 'bhramari' } })).data
    await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId } })
    let r = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    expect(r.data.people.length).toBe(2)
    // leave (sendBeacon: text/plain 본문, 로그인 헤더 없음)
    expect((await call('/meditation/leave', { raw: JSON.stringify({ sessionId: a.sessionId }) })).status).toBe(200)
    await sleep(1600)
    r = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    expect(r.data.people.map((x: any) => x.nick)).toEqual([nickB])
    // 15초 만료: A 를 다시 넣고 last_seen 을 옛날로
    const a2 = (await call('/meditation/start', { token: A, body: { program: 'bhramari' } })).data
    sql(`UPDATE meditation_presence SET last_seen = last_seen - 20000 WHERE session_id = '${a2.sessionId}'`)
    await sleep(1600)
    r = await call('/meditation/beat', { token: B, body: { sessionId: b.sessionId } })
    expect(r.data.people.some((x: any) => x.nick === nickA)).toBe(false)
    expect((await call('/meditation/rooms', { token: B })).data.rooms.bhramari).toBe(1)
    await call('/meditation/leave', { raw: b.sessionId })
  })

  it('남의 세션 403 / 없는 세션 404 / 닫힌 세션 409', async () => {
    const a = (await call('/meditation/start', { token: A, body: { program: 'box' } })).data
    expect((await call('/meditation/beat', { token: B, body: { sessionId: a.sessionId } })).status).toBe(403)
    expect((await call('/meditation/finish', { token: B, body: { sessionId: a.sessionId } })).status).toBe(403)
    expect((await call('/meditation/beat', { token: A, body: { sessionId: 'x'.repeat(32) } })).status).toBe(404)
    expect((await call('/meditation/finish', { token: A, body: {} })).status).toBe(404)
    await call('/meditation/finish', { token: A, body: { sessionId: a.sessionId } })
    expect((await call('/meditation/beat', { token: A, body: { sessionId: a.sessionId } })).status).toBe(409)
  })

  it('같은 사람이 두 기기에서 열면 나중 세션만 출석한다', async () => {
    const s1 = (await call('/meditation/start', { token: A, body: { program: 'box' } })).data
    const s2 = (await call('/meditation/start', { token: A, body: { program: 'box' } })).data
    expect(s2.sessionId).not.toBe(s1.sessionId)
    // 처음 세션은 닫혔다
    expect((await call('/meditation/beat', { token: A, body: { sessionId: s1.sessionId } })).status).toBe(409)
    await sleep(1600)
    const r = await call('/meditation/beat', { token: A, body: { sessionId: s2.sessionId } })
    expect(r.status).toBe(200)
    expect(r.data.people.filter((x: any) => x.nick === nickA).length).toBe(1)
    await call('/meditation/leave', { raw: s2.sessionId })
  })

  it('완료 판정: 너무 일찍 / 출석이 너무 적음 / 정상 → 「오늘의 첫 훈련」 1번만', async () => {
    const who = await guest(`라온${rnd()}`.slice(0, 12))
    // 1) 너무 일찍
    const s1 = (await call('/meditation/start', { token: who, body: { program: 'box' } })).data
    await sleep(1600)
    await call('/meditation/beat', { token: who, body: { sessionId: s1.sessionId } })
    const f1 = await call('/meditation/finish', { token: who, body: { sessionId: s1.sessionId } })
    expect(f1.status).toBe(200)
    expect(f1.data.completed).toBe(false)
    expect(f1.data.rewards).toEqual([])
    // 2) 시간은 충분하지만 출석이 너무 적음 (beats 5, 300초)
    const s2 = (await call('/meditation/start', { token: who, body: { program: 'box' } })).data
    const now = Date.now()
    sql(`UPDATE meditation_sessions SET started_at = ${now - 310000}, last_beat = ${now - 1000}, beats = 5 WHERE id = '${s2.sessionId}'`)
    const f2 = await call('/meditation/finish', { token: who, body: { sessionId: s2.sessionId } })
    expect(f2.data.completed).toBe(false)
    expect(f2.data.sec).toBeGreaterThanOrEqual(300)
    // 3) 정상
    const s3 = (await call('/meditation/start', { token: who, body: { program: 'box' } })).data
    const n3 = Date.now()
    sql(`UPDATE meditation_sessions SET started_at = ${n3 - 310000}, last_beat = ${n3 - 1000}, beats = 62 WHERE id = '${s3.sessionId}'`)
    const f3 = await call('/meditation/finish', { token: who, body: { sessionId: s3.sessionId } })
    expect(f3.data.completed).toBe(true)
    expect(f3.data.rewards.map((r: any) => r.kind)).toEqual(['daily_first'])
    expect(f3.data.rewards[0].amount).toBe(10)
    expect(f3.data.streak).toBe(1)
    expect(f3.data.today.sessions).toBeGreaterThanOrEqual(3)
    // 같은 판 다시 끝내도 보상은 한 번 (멱등)
    const f3b = await call('/meditation/finish', { token: who, body: { sessionId: s3.sessionId } })
    expect(f3b.data.duplicate).toBe(true)
    expect(f3b.data.rewards).toEqual([])
    // 같은 날 두 번째 완료 판도 보상 없음 (하루 1번)
    const s4 = (await call('/meditation/start', { token: who, body: { program: 'bhramari' } })).data
    const n4 = Date.now()
    sql(`UPDATE meditation_sessions SET started_at = ${n4 - 310000}, last_beat = ${n4 - 1000}, beats = 62 WHERE id = '${s4.sessionId}'`)
    const f4 = await call('/meditation/finish', { token: who, body: { sessionId: s4.sessionId } })
    expect(f4.data.completed).toBe(true)
    expect(f4.data.rewards).toEqual([])
    const me = (await call('/meditation/me', { token: who })).data
    expect(me.total).toBe(2)
    expect(me.streak).toBe(1)
    expect(me.days).toHaveLength(14)
    expect(me.days[13].min).toBeGreaterThanOrEqual(10)
  })

  it('stoppedEarly 를 보내도 서버는 시간으로만 판정한다 (위조 불가)', async () => {
    const who = await guest(`마루${rnd()}`.slice(0, 12))
    const s = (await call('/meditation/start', { token: who, body: { program: 'box' } })).data
    const r = await call('/meditation/finish', { token: who, body: { sessionId: s.sessionId, stoppedEarly: false, completed: true, sec: 99999 } })
    expect(r.data.completed).toBe(false)
    expect(r.data.sec).toBeLessThan(60)
  })

  it('함께한 사람: 마침 응답에 인원과 얼굴 목록이 온다 (이름 없이 한 분은 얼굴 제외)', async () => {
    const x = await guest(`하늘${rnd()}`.slice(0, 12))
    const y = await guest(`바다${rnd()}`.slice(0, 12))
    const z = await guest(`구름${rnd()}`.slice(0, 12))
    const sx = (await call('/meditation/start', { token: x, body: { program: 'bhramari' } })).data
    const sy = (await call('/meditation/start', { token: y, body: { program: 'bhramari' } })).data
    const sz = (await call('/meditation/start', { token: z, body: { program: 'bhramari', anon: true } })).data
    await call('/meditation/beat', { token: y, body: { sessionId: sy.sessionId } })
    await call('/meditation/beat', { token: z, body: { sessionId: sz.sessionId } })
    await sleep(1600)
    await call('/meditation/beat', { token: x, body: { sessionId: sx.sessionId } })
    const f = await call('/meditation/finish', { token: x, body: { sessionId: sx.sessionId } })
    expect(f.data.together).toBe(2)
    expect(f.data.togetherFaces).toHaveLength(1)
    expect(Object.keys(f.data.togetherFaces[0]).sort()).toEqual(['avatar', 'charId', 'nick'])
    await call('/meditation/leave', { raw: sy.sessionId })
    await call('/meditation/leave', { raw: sz.sessionId })
  })
})
