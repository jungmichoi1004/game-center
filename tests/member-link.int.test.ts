/**
 * 뉴로메트릭 멤버십 앱 → 트레이닝센터 회원 연결 (POST /api/auth/neuro).
 *   npx vitest run tests/member-link.int.test.ts   (server on BASE; secret from .dev.vars)
 * The ticket is signed here exactly as the app's server will sign it (see docs/neurometric-training-instruction.md).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { verifyTicket, nickFromApp } from '../src/server/member-link'

const BASE = process.env.BASE || 'http://localhost:3000'
const SECRET = /TRAINING_TOKEN_SECRET=(\S+)/.exec(readFileSync('.dev.vars', 'utf8'))![1]
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** reference signer — same as the app side: base64url(JSON) + "." + base64url(HMAC-SHA256(secret, base64url(JSON))) */
function sign(payload: object, secret = SECRET) {
  const p = b64u(JSON.stringify(payload))
  return p + '.' + b64u(createHmac('sha256', secret).update(p).digest())
}
const subOf = (memberId: string, secret = SECRET) => 'n' + createHmac('sha256', secret).update('training-sub:' + memberId).digest('hex').slice(0, 32)
const ticketFor = (memberId: string, nick: string, extra: object = {}) => sign({ sub: subOf(memberId), nick, role: 'member', aud: 'training', exp: Date.now() + 10 * 60000, ...extra })

async function call(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}
const rnd = () => Math.random().toString(36).slice(2, 10)

describe('ticket verification (unit)', () => {
  it('accepts a valid ticket and rejects tampering, other secrets, wrong audience, expiry', async () => {
    const sub = subOf('m1')
    const good = sign({ sub, nick: '김영희', role: 'member', aud: 'training', exp: Date.now() + 60000 })
    expect((await verifyTicket(good, SECRET)).ok).toBe(true)
    const [p, s] = good.split('.')
    const forged = b64u(JSON.stringify({ sub, nick: '관리자', role: 'member', aud: 'training', exp: Date.now() + 60000 })) + '.' + s
    expect(await verifyTicket(forged, SECRET)).toEqual({ ok: false, error: 'invalid_ticket' })
    expect((await verifyTicket(sign({ sub, nick: 'x', aud: 'training', exp: Date.now() + 60000 }, 'another-secret-another-secret-123456'), SECRET)).ok).toBe(false)
    expect(await verifyTicket(sign({ sub, nick: 'x', aud: 'touch', exp: Date.now() + 60000 }), SECRET)).toEqual({ ok: false, error: 'wrong_audience' })
    expect(await verifyTicket(sign({ sub, nick: 'x', aud: 'training', exp: Date.now() - 1 }), SECRET)).toEqual({ ok: false, error: 'ticket_expired' })
    expect((await verifyTicket(sign({ sub, nick: 'x', aud: 'training', exp: Date.now() + 48 * 3600000 }), SECRET)).ok).toBe(false) // too far ahead
    expect((await verifyTicket(sign({ sub: '12345', nick: 'x', aud: 'training', exp: Date.now() + 60000 }), SECRET)).ok).toBe(false) // bad sub
    expect((await verifyTicket(sign({ sub, nick: 'x', role: 'admin', aud: 'training', exp: Date.now() + 60000 }), SECRET)).ok).toBe(false)
    for (const bad of ['', 'abc', p, 'a.b.c', 123, null, 'x'.repeat(5000)]) expect((await verifyTicket(bad, SECRET)).ok).toBe(false)
  })

  it('nickname from the app: kept as-is when valid, cleaned / replaced when not', () => {
    const sub = subOf('m2')
    expect(nickFromApp('김영희', sub)).toBe('김영희')
    expect(nickFromApp('  두뇌왕 123 ', sub)).toBe('두뇌왕 123')
    expect(nickFromApp('<b>해커</b>', sub)).toBe('b해커b')
    expect(nickFromApp('아주아주아주아주긴대화명입니다', sub)).toHaveLength(12)
    expect(nickFromApp('', sub)).toMatch(/^회원[0-9A-F]{4}$/)
    expect(nickFromApp('😀', sub)).toMatch(/^회원/)
  })
})

describe('POST /api/auth/neuro (server)', () => {
  let guest = ''
  let guestId = 0
  beforeAll(async () => {
    const g = await call('/auth/guest', { body: {} })
    guest = g.data.token
    guestId = g.data.user.id
  })

  it('rejects missing / invalid / wrong-audience tickets', async () => {
    expect((await call('/auth/neuro', { body: {} })).status).toBe(401)
    expect((await call('/auth/neuro', { body: { ticket: 'x.y' } })).data.error).toBe('invalid_ticket')
    const wrong = sign({ sub: subOf('m3'), nick: 'x', aud: 'hitel', exp: Date.now() + 60000 })
    expect((await call('/auth/neuro', { body: { ticket: wrong } })).data.error).toBe('wrong_audience')
  })

  it('first entry keeps the guest records (guest → member), nickname = app 대화명, not editable', async () => {
    const member = 'mem-' + rnd()
    const r = await call('/auth/neuro', { body: { ticket: ticketFor(member, '김영희') }, token: guest })
    expect(r.status).toBe(200)
    expect(r.data.upgraded).toBe(true)
    expect(r.data.user.id).toBe(guestId)
    expect(r.data.user.nickname).toBe('김영희')
    expect(r.data.user.provider).toBe('neuro')
    expect(JSON.stringify(r.data)).not.toContain(member) // the raw member id never reaches this site
    const me = await call('/me', { token: r.data.token })
    expect(me.data.user.nickname).toBe('김영희')
    expect((await call('/me', { method: 'PATCH', body: { nickname: '바꿔볼까' }, token: r.data.token })).data.error).toBe('nickname_managed')
    expect((await call('/me', { method: 'PATCH', body: { avatar: 3 }, token: r.data.token })).status).toBe(200) // avatar is still free
  })

  it('same member on another device → same account; 대화명 change follows the app; ticket is one-time', async () => {
    const member = 'mem-' + rnd()
    const t1 = ticketFor(member, '박철수')
    const a = await call('/auth/neuro', { body: { ticket: t1 } })
    expect(a.status).toBe(200)
    expect(a.data.created).toBe(true)
    expect((await call('/auth/neuro', { body: { ticket: t1 } })).data.error).toBe('ticket_used')
    const otherGuest = (await call('/auth/guest', { body: {} })).data.token
    const b = await call('/auth/neuro', { body: { ticket: ticketFor(member, '박철수짱') }, token: otherGuest })
    expect(b.data.user.id).toBe(a.data.user.id) // the second device's guest is not merged — the member account is used
    expect(b.data.upgraded).toBe(false)
    expect(b.data.user.nickname).toBe('박철수짱')
    // both device tokens work
    expect((await call('/me', { token: a.data.token })).data.user.nickname).toBe('박철수짱')
    expect((await call('/me', { token: b.data.token })).data.user.id).toBe(a.data.user.id)
  })

  it('member nickname appears in the rankings', async () => {
    const member = 'mem-' + rnd()
    const nick = '랭킹' + rnd().slice(0, 4)
    const r = await call('/auth/neuro', { body: { ticket: ticketFor(member, nick) } })
    const tok = r.data.token
    // play stage 1 of 기억의 마을 honestly (engine replay) and submit after the minimum time
    const { generateRounds, MemRun, perfectTaps, displayMs, MEMORY_ENGINE_VERSION } = await import('../src/memory/engine')
    const s = await call('/memory/sessions', { token: tok, body: { stage: 1 } })
    const rounds = generateRounds(s.data.seed, 1)
    const run = new MemRun(1, rounds)
    for (const rd of rounds) { const t = perfectTaps(rd); t.forEach((v) => run.input(v)); run.endRound(t.length * 500) }
    await new Promise((res) => setTimeout(res, (displayMs(rounds) + run.responses.reduce((a, x) => a + x[1], 0)) * 0.8 + 1200))
    const sub = await call(`/memory/sessions/${s.data.sessionId}/submit`, { token: tok, body: { responses: run.responses, score: run.score, engineVersion: MEMORY_ENGINE_VERSION } })
    expect(sub.status).toBe(200)
    const rk = await call('/memory/rankings?period=week', { token: tok })
    expect(rk.data.me.nickname).toBe(nick)
    expect(rk.data.top.some((x: any) => x.nickname === nick)).toBe(true)
  }, 40000)
})
