/** 불사의 문 입장권: 트레이닝센터가 서명한 것을 불사의 문 서버(gate/functions/api)와 같은 방식으로 확인한다. */
import { describe, it, expect } from 'vitest'
import { signGateTicket, gateUrl, GATE_URL_DEFAULT, GATE_TICKET_TTL_MS } from '../src/server/gate-ticket'

const SECRET = 'test-secret-only-for-local-0123456789abcdef'
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))

// gate/functions/api/[[path]].ts verifyTicket 과 같은 규칙
async function verify(ticket: string, secret: string, now: number) {
  const [p, s] = ticket.split('.')
  if (!p || !s) return { ok: false as const, error: 'invalid_ticket' }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  if (!(await crypto.subtle.verify('HMAC', key, fromB64u(s), new TextEncoder().encode(p)))) return { ok: false as const, error: 'invalid_ticket' }
  const pl = JSON.parse(new TextDecoder().decode(fromB64u(p)))
  if (pl.aud !== 'gate') return { ok: false as const, error: 'invalid_ticket' }
  if (typeof pl.exp !== 'number' || pl.exp < now) return { ok: false as const, error: 'ticket_expired' }
  if (pl.exp > now + 15 * 60 * 1000) return { ok: false as const, error: 'invalid_ticket' }
  if (!/^[a-z][0-9a-f]{16,64}$/.test(pl.sub)) return { ok: false as const, error: 'invalid_ticket' }
  return { ok: true as const, p: pl }
}

describe('gate ticket', () => {
  const sub = 'w' + '0123456789abcdef'.repeat(2)
  it('signs a ticket the gate accepts', async () => {
    const now = Date.now()
    const t = await signGateTicket(SECRET, sub, '혜화', now)
    const v = await verify(t, SECRET, now)
    expect(v.ok).toBe(true)
    if (v.ok) {
      expect(v.p.sub).toBe(sub)
      expect(v.p.nick).toBe('혜화')
      expect(v.p.exp).toBe(now + GATE_TICKET_TTL_MS)
    }
  })
  it('wrong key or late use is refused', async () => {
    const now = Date.now()
    const t = await signGateTicket(SECRET, sub, 'a', now)
    expect((await verify(t, SECRET + 'x', now)).ok).toBe(false)
    expect(await verify(t, SECRET, now + GATE_TICKET_TTL_MS + 1)).toMatchObject({ ok: false, error: 'ticket_expired' })
  })
  it('cuts long nicknames', async () => {
    const t = await signGateTicket(SECRET, sub, '가'.repeat(40))
    const v = await verify(t, SECRET, Date.now())
    expect(v.ok && v.p.nick.length).toBe(20)
  })
  it('puts the ticket after # and only allows https bases', () => {
    expect(gateUrl(undefined, 'abc')).toBe(GATE_URL_DEFAULT + '#t=abc')
    expect(gateUrl('https://gate.example/#old', 'abc')).toBe('https://gate.example/#t=abc')
    expect(gateUrl('javascript:alert(1)', 'abc')).toBe(GATE_URL_DEFAULT + '#t=abc')
  })
})
