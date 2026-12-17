/**
 * 불사의 문 서버 (Cloudflare Pages Functions, /api/*). brain-touch-games 와 완전히 별도.
 *
 *  - 손님: 처음 열면 POST /api/guest → 기기 토큰(64자 hex). 원문은 기기에만, DB 에는 sha256 만.
 *  - 회원: POST /api/enter { ticket } — 서명 입장권(aud "gate")을 확인하고 같은 world sub 의 수행자로 묶는다.
 *          손님으로 쌓은 기록·크레딧은 회원 쪽으로 옮긴다. 입장권 서명 키: GATE_TICKET_SECRET (≥32자)
 *  - GET  /api/me       : 이름·회원 여부·크레딧 합계·여정 수·가장 빠른 기록
 *  - POST /api/journey  : 여정 하나(기기가 만든 id 로 한 번만). 크레딧은 서버가 연꽃·아이템 수로 다시 계산
 *  - POST /api/report   : 「이 문제가 이상해요」
 *  - POST /api/presence : v24 함께 걷기 — 내 자리(길 위 거리·옆·동작)를 알리고, 지금 가까이 있는 다른 수행자 몇 명을 받는다
 *  - POST /api/learn    : v28 인연의 가르침 — 배움 하나(기기가 만든 id 로 한 번만). 크레딧은 같은 가르침 하루 한 번, 하루 3번까지
 *  - DB 바인딩(DB)이 없으면 모든 요청에 503 server_off → 게임은 기기 저장으로 그대로 돈다.
 * 키·토큰 값은 로그에 남기지 않는다.
 */
import { Hono } from 'hono'
import { handle } from 'hono/cloudflare-pages'

interface Bindings { DB?: D1Database; GATE_TICKET_SECRET?: string }
type Env = { Bindings: Bindings; Variables: { pid: number } }

export const TICKET_AUD = 'gate'
const MAX_TICKET_LEN = 2048
const MAX_TICKET_AHEAD_MS = 15 * 60 * 1000
/** 여정 하나에서 받을 수 있는 크레딧: 작은 연꽃 1 · 황금 연꽃 3 · 청정의 보석 2 (client/items.ts 와 같게) */
const ITEM_CREDIT: Record<string, number> = { golden: 3, gem: 2, shield: 0, wind: 0, scroll: 0 }
const MAX_LOTUS = 10
const MAX_ITEM = { golden: 2, gem: 2, shield: 1, wind: 1, scroll: 1 } as Record<string, number>
/** 여정은 아무리 빨라도 이보다 짧을 수 없다(걸어서 200m 남짓) */
const MIN_JOURNEY_SEC = 60
const MAX_JOURNEYS_PER_DAY = 30

const enc = new TextEncoder()
const now = () => Date.now()
async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}
function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('')
}
function b64urlToBytes(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  try { const bin = atob(b); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out } catch { return null }
}

export interface GateTicket { sub: string; nick: string; exp: number }
/** 입장권 = base64url(JSON) + "." + base64url(HMAC-SHA256(secret, 앞부분)) — 트레이닝센터 입장권과 같은 꼴, aud 만 "gate" */
export async function verifyTicket(ticket: unknown, secret: string, t = now()): Promise<{ ok: true; p: GateTicket } | { ok: false; error: string }> {
  if (typeof ticket !== 'string' || !ticket || ticket.length > MAX_TICKET_LEN) return { ok: false, error: 'invalid_ticket' }
  const [p, s, extra] = ticket.split('.')
  if (!p || !s || extra !== undefined) return { ok: false, error: 'invalid_ticket' }
  const sig = b64urlToBytes(s), body = b64urlToBytes(p)
  if (!sig || !body || sig.length !== 32) return { ok: false, error: 'invalid_ticket' }
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  if (!(await crypto.subtle.verify('HMAC', key, sig, enc.encode(p)))) return { ok: false, error: 'invalid_ticket' }
  let pl: any
  try { pl = JSON.parse(new TextDecoder().decode(body)) } catch { return { ok: false, error: 'invalid_ticket' } }
  if (!pl || typeof pl !== 'object') return { ok: false, error: 'invalid_ticket' }
  if (pl.aud !== TICKET_AUD) return { ok: false, error: 'wrong_audience' }
  if (typeof pl.sub !== 'string' || !/^[a-z][0-9a-f]{16,64}$/.test(pl.sub)) return { ok: false, error: 'invalid_ticket' }
  if (typeof pl.exp !== 'number' || !Number.isFinite(pl.exp)) return { ok: false, error: 'invalid_ticket' }
  if (pl.exp <= t) return { ok: false, error: 'ticket_expired' }
  if (pl.exp - t > MAX_TICKET_AHEAD_MS) return { ok: false, error: 'invalid_ticket' }
  const nick = typeof pl.nick === 'string' ? pl.nick.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) : ''
  return { ok: true, p: { sub: pl.sub, nick, exp: pl.exp } }
}

const app = new Hono<Env>().basePath('/api')

app.use('*', async (c, next) => {
  if (!c.env.DB) return c.json({ ok: false, error: 'server_off' }, 503)
  c.header('cache-control', 'no-store')
  await next()
})

async function playerOf(c: { env: Bindings; req: { header: (k: string) => string | undefined } }, touch = true): Promise<number | null> {
  const m = /^Bearer ([a-f0-9]{64})$/i.exec(c.req.header('authorization') || '')
  if (!m) return null
  const h = await sha256Hex(m[1].toLowerCase())
  const r = await c.env.DB!.prepare('SELECT player_id FROM tokens WHERE token_hash = ?').bind(h).first<{ player_id: number }>()
  if (!r) return null
  if (touch) await c.env.DB!.prepare('UPDATE tokens SET last_at = ? WHERE token_hash = ?').bind(now(), h).run()
  return r.player_id
}
async function issueToken(db: D1Database, pid: number) {
  const tok = newToken(), t = now()
  await db.prepare('INSERT INTO tokens (token_hash, player_id, created_at, last_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex(tok), pid, t, t).run()
  return tok
}
async function me(db: D1Database, pid: number) {
  const p = await db.prepare('SELECT world_sub, nickname, credits, journeys, best_sec FROM players WHERE id = ?').bind(pid).first<any>()
  return { member: !!p?.world_sub, nickname: p?.nickname ?? null, credits: p?.credits ?? 0, journeys: p?.journeys ?? 0, bestSec: p?.best_sec ?? null }
}

// 손님 수행자 만들기
app.post('/guest', async c => {
  const t = now()
  const r = await c.env.DB!.prepare('INSERT INTO players (created_at, last_at) VALUES (?, ?)').bind(t, t).run()
  const pid = Number(r.meta.last_row_id)
  return c.json({ ok: true, token: await issueToken(c.env.DB!, pid), me: await me(c.env.DB!, pid) })
})

// 회원 입장권으로 들어오기 (지금 쓰던 손님 기록은 회원 쪽으로 합친다)
app.post('/enter', async c => {
  const secret = c.env.GATE_TICKET_SECRET
  if (!secret || secret.length < 32) return c.json({ ok: false, error: 'members_off' }, 503)
  const body = await c.req.json().catch(() => null) as { ticket?: unknown } | null
  const v = await verifyTicket(body?.ticket, secret)
  if (!v.ok) return c.json({ ok: false, error: v.error }, 400)
  const db = c.env.DB!, t = now()
  const guest = await playerOf(c)
  let member = await db.prepare('SELECT id, world_sub FROM players WHERE world_sub = ?').bind(v.p.sub).first<{ id: number }>()
  if (!member) {
    const g = guest ? await db.prepare('SELECT id, world_sub FROM players WHERE id = ?').bind(guest).first<{ id: number; world_sub: string | null }>() : null
    if (g && !g.world_sub) {
      // 이 기기의 손님 수행자가 그대로 회원이 된다
      await db.prepare('UPDATE players SET world_sub = ?, nickname = ?, last_at = ? WHERE id = ?').bind(v.p.sub, v.p.nick || null, t, g.id).run()
      member = { id: g.id }
    } else {
      const r = await db.prepare('INSERT INTO players (world_sub, nickname, created_at, last_at) VALUES (?, ?, ?, ?)').bind(v.p.sub, v.p.nick || null, t, t).run()
      member = { id: Number(r.meta.last_row_id) }
    }
  } else {
    await db.prepare('UPDATE players SET nickname = COALESCE(?, nickname), last_at = ? WHERE id = ?').bind(v.p.nick || null, t, member.id).run()
    if (guest && guest !== member.id) {
      const g = await db.prepare('SELECT world_sub FROM players WHERE id = ?').bind(guest).first<{ world_sub: string | null }>()
      if (g && !g.world_sub) {
        // 손님 기록을 회원에게 옮기고 손님은 비운다
        await db.batch([
          db.prepare('UPDATE journeys SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
          db.prepare('UPDATE credit_ledger SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
          db.prepare('UPDATE quiz_log SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
          db.prepare('UPDATE reports SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
          db.prepare(`UPDATE players SET credits = (SELECT COALESCE(SUM(amount),0) FROM credit_ledger WHERE player_id = ?1),
                        journeys = (SELECT COUNT(*) FROM journeys WHERE player_id = ?1),
                        best_sec = (SELECT MIN(sec) FROM journeys WHERE player_id = ?1) WHERE id = ?1`).bind(member.id),
          db.prepare('UPDATE players SET credits = 0, journeys = 0, best_sec = NULL WHERE id = ?').bind(guest),
          db.prepare('UPDATE tokens SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
        ])
      }
    }
  }
  // 이 기기에 회원 토큰을 새로 준다(손님 토큰은 위에서 회원 쪽으로 옮겼거나 그대로 회원 것)
  return c.json({ ok: true, token: await issueToken(db, member.id), me: await me(db, member.id) })
})

app.use('/me', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })
app.use('/journey', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })
app.use('/learn', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })
app.use('/report', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })

// 함께 걷기는 2초마다 부르므로 토큰 사용 시각은 고치지 않는다(쓰기 줄이기)
app.use('/presence', async (c, next) => { const p = await playerOf(c, false); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })

app.get('/me', async c => c.json({ ok: true, me: await me(c.env.DB!, c.get('pid')) }))

interface JourneyIn { id?: unknown; sec?: unknown; lotus?: unknown; items?: unknown; char?: unknown; ver?: unknown; quiz?: unknown }
const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null

app.post('/journey', async c => {
  const b = await c.req.json().catch(() => null) as JourneyIn | null
  if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const sec = int(b.sec, 0, 24 * 3600), lotus = int(b.lotus, 0, MAX_LOTUS)
  if (sec === null || lotus === null) return c.json({ ok: false, error: 'bad_input' }, 400)
  const items: Record<string, number> = {}
  if (b.items && typeof b.items === 'object') for (const [k, n] of Object.entries(b.items as Record<string, unknown>)) if (k in MAX_ITEM) { const v = int(n, 0, MAX_ITEM[k]); if (v) items[k] = v }
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const dup = await db.prepare('SELECT credit FROM journeys WHERE id = ?').bind(b.id).first<{ credit: number }>()
  if (dup) return c.json({ ok: true, dup: true, credit: dup.credit, me: await me(db, pid) })
  const today = await db.prepare('SELECT COUNT(*) AS n FROM journeys WHERE player_id = ? AND at > ?').bind(pid, t - 24 * 3600 * 1000).first<{ n: number }>()
  // 너무 짧은 여정 · 하루 너무 많은 여정은 기록만 하고 크레딧은 주지 않는다
  const fair = sec >= MIN_JOURNEY_SEC && (today?.n ?? 0) < MAX_JOURNEYS_PER_DAY
  const credit = fair ? lotus + Object.entries(items).reduce((a, [k, n]) => a + (ITEM_CREDIT[k] ?? 0) * n, 0) : 0
  const charId = typeof b.char === 'string' && /^[a-z]{2,16}$/.test(b.char) ? b.char : null
  const ver = typeof b.ver === 'string' ? b.ver.slice(0, 40) : null
  const stmts = [
    db.prepare('INSERT INTO journeys (id, player_id, at, sec, lotus, items, credit, char_id, ver) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(b.id, pid, t, sec, lotus, JSON.stringify(items), credit, charId, ver),
    db.prepare(`UPDATE players SET journeys = journeys + 1, credits = credits + ?, best_sec = CASE WHEN ? >= ? AND (best_sec IS NULL OR ? < best_sec) THEN ? ELSE best_sec END,
                  char_id = COALESCE(?, char_id), last_at = ? WHERE id = ?`).bind(credit, sec, MIN_JOURNEY_SEC, sec, sec, charId, t, pid),
  ]
  if (credit > 0) stmts.push(db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind('journey:' + b.id, pid, credit, 'journey', t))
  if (Array.isArray(b.quiz)) for (const q of b.quiz.slice(0, 4)) {
    if (!q || typeof q !== 'object' || typeof q.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(q.id)) continue
    stmts.push(db.prepare('INSERT INTO quiz_log (player_id, journey_id, qid, ok, tries, hints, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(pid, b.id, q.id, q.ok ? 1 : 0, int(q.tries, 0, 20) ?? 0, int(q.hints, 0, 20) ?? 0, t))
  }
  await db.batch(stmts)
  return c.json({ ok: true, credit, me: await me(db, pid) })
})

// ── v28 인연의 가르침: 배움 하나 = 한 줄. 크레딧 1(함께 맞히면 2) · 같은 가르침은 한국 날짜로 하루 한 번 · 하루 3번까지 ──
const LEARN_PER_DAY = 3
const kstDay = (t: number) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10)
app.post('/learn', async c => {
  const b = await c.req.json().catch(() => null) as { id?: unknown; t?: unknown; ok?: unknown; with?: unknown; both?: unknown } | null
  if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id) || typeof b.t !== 'string' || !/^T\d\d$/.test(b.t)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const db = c.env.DB!, pid = c.get('pid'), t = now(), day = kstDay(t)
  const dup = await db.prepare('SELECT credit FROM learn_log WHERE id = ?').bind(b.id).first<{ credit: number }>()
  if (dup) return c.json({ ok: true, dup: true, credit: dup.credit, me: await me(db, pid) })
  const withN = int(b.with, 0, 6) ?? 0
  const same = await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(`learn:${pid}:${b.t}:${day}`).first()
  const n = await db.prepare("SELECT COUNT(*) AS n FROM credit_ledger WHERE player_id = ? AND reason = 'learn' AND at > ?").bind(pid, Date.parse(day + 'T00:00:00+09:00')).first<{ n: number }>()
  const credit = !same && (n?.n ?? 0) < LEARN_PER_DAY ? 1 + (b.both === true && withN > 0 ? 1 : 0) : 0
  const stmts = [db.prepare('INSERT INTO learn_log (id, player_id, tid, at, with_n, ok, credit) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(b.id, pid, b.t, t, withN, b.ok === true ? 1 : 0, credit)]
  if (credit > 0) stmts.push(
    db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind(`learn:${pid}:${b.t}:${day}`, pid, credit, 'learn', t),
    db.prepare('UPDATE players SET credits = credits + ?, last_at = ? WHERE id = ?').bind(credit, t, pid))
  await db.batch(stmts)
  return c.json({ ok: true, credit, me: await me(db, pid) })
})

app.post('/report', async c => {
  const b = await c.req.json().catch(() => null) as { list?: unknown } | null
  const list = Array.isArray(b?.list) ? b!.list.slice(0, 20) : []
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const stmts = []
  for (const r of list as any[]) {
    if (!r || typeof r.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(r.id) || typeof r.reason !== 'string') continue
    stmts.push(db.prepare('INSERT INTO reports (player_id, qid, version, reason, at) VALUES (?, ?, ?, ?, ?)').bind(pid, r.id, int(r.version, 0, 9999), r.reason.slice(0, 200), t))
  }
  if (stmts.length) await db.batch(stmts)
  return c.json({ ok: true, saved: stmts.length })
})

// ── v24 함께 걷기 ──
const PRESENCE_LIVE_MS = 9000          // 이보다 오래 소식이 없으면 숲을 떠난 것으로 본다
const PRESENCE_DROP_MS = 60000         // 이보다 오래된 줄은 지운다
const PRESENCE_MAX = 6                 // 한 번에 돌려주는 다른 수행자 수(가까운 순)
const CLIPS = new Set(['walk', 'hapjang', 'sit'])
const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null
app.post('/presence', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const d = num(b?.d, -50, 2000), x = num(b?.x, -20, 20), stage = b?.stage === 2 ? 2 : 1
  if (!b || d === null || x === null) return c.json({ ok: false, error: 'bad_input' }, 400)
  const clip = typeof b.clip === 'string' && CLIPS.has(b.clip) ? b.clip : 'walk'
  const charId = typeof b.char === 'string' && /^[a-z]{2,16}$/.test(b.char) ? b.char : 'monk'
  const moving = b.moving ? 1 : 0, bow = b.bow === true
  // v28 세계마다 다른 방(같은 세계를 걷는 사람끼리만 보임) · 가르침 상태(T01:i / T01:l3 / T01:q:2 / T01:d)
  const world = int(b.world, 1, 10) ?? 1
  const learn = typeof b.learn === 'string' && /^T\d\d:(i|d|q|q:\d|l\d)$/.test(b.learn) ? b.learn : null
  const db = c.env.DB!, pid = c.get('pid'), t = now(), room = 'w' + world
  const p = await db.prepare('SELECT world_sub, nickname FROM players WHERE id = ?').bind(pid).first<{ world_sub: string | null; nickname: string | null }>()
  const name = p?.world_sub && p.nickname ? p.nickname.slice(0, 12) : null
  const tag = [...crypto.getRandomValues(new Uint8Array(6))].map(v => v.toString(16).padStart(2, '0')).join('')
  await db.batch([
    db.prepare(`INSERT INTO presence (player_id, tag, room, d, x, stage, clip, moving, char_id, name, bow_at, at, learn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET room = excluded.room, d = excluded.d, x = excluded.x, stage = excluded.stage, clip = excluded.clip, moving = excluded.moving,
        char_id = excluded.char_id, name = excluded.name, bow_at = CASE WHEN ? THEN excluded.bow_at ELSE presence.bow_at END, at = excluded.at, learn = excluded.learn`)
      .bind(pid, tag, room, d, x, stage, clip, moving, charId, name, bow ? t : 0, t, learn, bow ? 1 : 0),
    db.prepare('DELETE FROM presence WHERE at < ?').bind(t - PRESENCE_DROP_MS),
  ])
  const mine = await db.prepare('SELECT tag FROM presence WHERE player_id = ?').bind(pid).first<{ tag: string }>()
  const rows = await db.prepare(`SELECT tag, d, x, stage, clip, moving, char_id, name, bow_at, at, learn FROM presence
      WHERE room = ? AND at > ? AND player_id != ? ORDER BY ABS(d - ?) LIMIT ?`).bind(room, t - PRESENCE_LIVE_MS, pid, d, PRESENCE_MAX).all<any>()
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM presence WHERE room = ? AND at > ?').bind(room, t - PRESENCE_LIVE_MS).first<{ n: number }>()
  return c.json({
    ok: true, now: t, online: cnt?.n ?? 1, you: mine?.tag ?? null,
    others: (rows.results ?? []).map(r => ({ id: r.tag, d: r.d, x: r.x, stage: r.stage, clip: r.clip, moving: !!r.moving, char: r.char_id, name: r.name, bowAgo: r.bow_at ? t - r.bow_at : null, age: t - r.at, learn: r.learn ?? null })),
  })
})

app.notFound(c => c.json({ ok: false, error: 'not_found' }, 404))
app.onError((_e, c) => c.json({ ok: false, error: 'server_error' }, 500))

export const onRequest = handle(app)
