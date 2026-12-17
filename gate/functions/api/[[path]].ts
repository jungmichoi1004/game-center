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
 *  - v29 4단계: POST /api/spend(힌트·문제 바꾸기 크레딧), GET /api/content/review(관리자 승인 상태),
 *          친구에게 묻기 POST /api/ask · GET /api/ask/:key(친구 페이지, 로그인 없음) · POST /api/ask/:key/answer · GET /api/ask/:key/tally · POST /api/ask/:key/close,
 *          관리자 /api/admin/*(x-admin-key = ADMIN_KEY, 24자 이상)
 *  - v30 5단계 지혜 경주: POST /api/race(방 만들기) · /race/:code/join · /start(방장) · /tick(1.5초마다 자리·방 소식) · /finish(정답 확인 후 도착) · /cheer · /again(재경주) · /leave
 *  - DB 바인딩(DB)이 없으면 모든 요청에 503 server_off → 게임은 기기 저장으로 그대로 돈다.
 * 키·토큰 값은 로그에 남기지 않는다.
 */
import { Hono } from 'hono'
import { handle } from 'hono/cloudflare-pages'
import { QUESTIONS, WORLD_FILES, typeOf, shownAnswer } from '../../server/bank'

interface Bindings { DB?: D1Database; GATE_TICKET_SECRET?: string; ADMIN_KEY?: string }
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
app.use('/spend', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })
app.use('/report', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })

// 함께 걷기는 2초마다 부르므로 토큰 사용 시각은 고치지 않는다(쓰기 줄이기)
app.use('/presence', async (c, next) => { const p = await playerOf(c, false); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })

app.get('/me', async c => c.json({ ok: true, me: await me(c.env.DB!, c.get('pid')) }))

interface JourneyIn { id?: unknown; sec?: unknown; lotus?: unknown; items?: unknown; w?: unknown; char?: unknown; ver?: unknown; quiz?: unknown }
/** v31 숨겨진 암자 첫 발견: 세계마다 한 번만 5 크레딧(원본 지시서 §13) */
const HERMIT_CREDIT = 5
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
  let credit = fair ? lotus + Object.entries(items).reduce((a, [k, n]) => a + (ITEM_CREDIT[k] ?? 0) * n, 0) : 0
  // v31 숨겨진 암자: 이 세계에서 처음이면 +5(장부 ref 로 세계마다 한 번)
  const hw = int(b.w, 1, 10), hermitRef = hw && b.items && typeof b.items === 'object' && (b.items as Record<string, unknown>).hermit === 1 ? `hermit:${pid}:${hw}` : null
  const hermitNew = fair && hermitRef ? !(await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(hermitRef).first()) : false
  if (hermitNew) credit += HERMIT_CREDIT
  const charId = typeof b.char === 'string' && /^[a-z]{2,16}$/.test(b.char) ? b.char : null
  const ver = typeof b.ver === 'string' ? b.ver.slice(0, 40) : null
  const stmts = [
    db.prepare('INSERT INTO journeys (id, player_id, at, sec, lotus, items, credit, char_id, ver) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(b.id, pid, t, sec, lotus, JSON.stringify(items), credit, charId, ver),
    db.prepare(`UPDATE players SET journeys = journeys + 1, credits = credits + ?, best_sec = CASE WHEN ? >= ? AND (best_sec IS NULL OR ? < best_sec) THEN ? ELSE best_sec END,
                  char_id = COALESCE(?, char_id), last_at = ? WHERE id = ?`).bind(credit, sec, MIN_JOURNEY_SEC, sec, sec, charId, t, pid),
  ]
  if (credit > 0) stmts.push(db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind('journey:' + b.id, pid, credit - (hermitNew ? HERMIT_CREDIT : 0), 'journey', t))
  if (hermitNew) stmts.push(db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind(hermitRef, pid, HERMIT_CREDIT, 'hermit', t))
  if (Array.isArray(b.quiz)) for (const q of b.quiz.slice(0, 4)) {
    if (!q || typeof q !== 'object' || typeof q.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(q.id)) continue
    stmts.push(db.prepare('INSERT INTO quiz_log (player_id, journey_id, qid, ok, tries, hints, at, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(pid, b.id, q.id, q.ok ? 1 : 0, int(q.tries, 0, 20) ?? 0, int(q.hints, 0, 20) ?? 0, t, int(q.ms, 0, 600000)))
  }
  await db.batch(stmts)
  return c.json({ ok: true, credit, me: await me(db, pid) })
})

// ── v28 인연의 가르침: 배움 하나 = 한 줄. 크레딧 1(함께 맞히면 2) · 같은 가르침은 한국 날짜로 하루 한 번 · 하루 3번까지 ──
const LEARN_PER_DAY = 3
const kstDay = (t: number) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10)
app.post('/learn', async c => {
  const b = await c.req.json().catch(() => null) as { id?: unknown; t?: unknown; ok?: unknown; with?: unknown; both?: unknown } | null
  if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id) || typeof b.t !== 'string' || !/^T\d{2,3}$/.test(b.t)) return c.json({ ok: false, error: 'bad_input' }, 400)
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
  const learn = typeof b.learn === 'string' && /^T\d{2,3}:(i|d|q|q:\d|l\d)$/.test(b.learn) ? b.learn : null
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


// ── v29 크레딧 쓰기(§37): 1단계 힌트 5 · 2단계 힌트 10 · 문제 바꾸기 15. 남은 크레딧이 모자라면 409 ──
export const SPEND_COST: Record<string, number> = { hint1: 5, hint2: 10, swap: 15 }
app.post('/spend', async c => {
  const b = await c.req.json().catch(() => null) as { id?: unknown; kind?: unknown; cost?: unknown; qid?: unknown } | null
  if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id) || typeof b.kind !== 'string' || !(b.kind in SPEND_COST)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const cost = SPEND_COST[b.kind], db = c.env.DB!, pid = c.get('pid'), t = now(), ref = 'spend:' + b.id
  if (await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(ref).first()) return c.json({ ok: true, dup: true, me: await me(db, pid) })
  const qid = typeof b.qid === 'string' ? b.qid.slice(0, 40) : ''
  // 남은 크레딧이 있을 때만 줄인다(동시에 두 번 들어와도 음수가 되지 않게 UPDATE 조건으로 확인)
  const r = await db.prepare('UPDATE players SET credits = credits - ?, last_at = ? WHERE id = ? AND credits >= ?').bind(cost, t, pid, cost).run()
  if (!r.meta.changes) return c.json({ ok: false, error: 'not_enough', me: await me(db, pid) }, 409)
  await db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind(ref, pid, -cost, `${b.kind}:${qid}`, t).run()
  return c.json({ ok: true, me: await me(db, pid) })
})

// ── v29 문제 검수 상태: 관리자 페이지에서 승인·보류·뺀 문제(게임이 받아서 출제에 반영) ──
app.get('/content/review', async c => {
  const rows = await c.env.DB!.prepare('SELECT qid, status FROM content_review').all<{ qid: string; status: string }>()
  const review: Record<string, string> = {}
  for (const r of rows.results ?? []) review[r.qid] = r.status
  c.header('cache-control', 'public, max-age=60')
  return c.json({ ok: true, review })
})

// ── v29 친구에게 묻기(§38~40, §52) ──
const ASK_DEFAULTS: Record<string, number> = { ask_free_sec: 1800, ask_race_sec: 60 }
const ASKS_PER_DAY = 30, ANSWERS_PER_ASK = 300
async function setting(db: D1Database, k: string) {
  const r = await db.prepare('SELECT v FROM settings WHERE k = ?').bind(k).first<{ v: string }>()
  const v = r ? +r.v : NaN
  return Number.isFinite(v) && v > 0 ? v : ASK_DEFAULTS[k]
}
function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const keyOk = (k: string) => /^[A-Za-z0-9_-]{32}$/.test(k)
const isPerm = (o: unknown, n: number): o is number[] => Array.isArray(o) && o.length === n && o.every(v => Number.isInteger(v)) && new Set(o).size === n && o.every((v: number) => v >= 0 && v < n)

app.use('/ask', async (c, next) => { const p = await playerOf(c); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() })
app.post('/ask', async c => {
  const b = await c.req.json().catch(() => null) as { qid?: unknown; version?: unknown; order?: unknown; world?: unknown; mode?: unknown } | null
  const q = typeof b?.qid === 'string' ? QUESTIONS.get(b.qid) : undefined
  if (!b || !q || !isPerm(b.order, q.choices.length)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const n = await db.prepare('SELECT COUNT(*) AS n FROM asks WHERE player_id = ? AND created_at > ?').bind(pid, t - 24 * 3600e3).first<{ n: number }>()
  if ((n?.n ?? 0) >= ASKS_PER_DAY) return c.json({ ok: false, error: 'too_many' }, 429)
  const mode = b.mode === 'race' ? 'race' : 'free'
  const sec = await setting(db, mode === 'race' ? 'ask_race_sec' : 'ask_free_sec')
  const p = await db.prepare('SELECT world_sub, nickname FROM players WHERE id = ?').bind(pid).first<{ world_sub: string | null; nickname: string | null }>()
  const nick = p?.world_sub && p.nickname ? p.nickname.slice(0, 12) : null
  const key = newKey(), deadline = t + sec * 1000
  // 같은 수행자의 앞선 열린 물음은 닫는다(종료된 문제의 답이 새 문제로 넘어가지 않게, 열쇠도 서로 다름)
  await db.batch([
    db.prepare('UPDATE asks SET closed_at = ? WHERE player_id = ? AND closed_at IS NULL').bind(t, pid),
    db.prepare('INSERT INTO asks (key_hash, player_id, qid, qver, ord, nick, world, mode, created_at, deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(await sha256Hex(key), pid, q.id, q.version, JSON.stringify(b.order), nick, int(b.world, 1, 10) ?? 1, mode, t, deadline),
  ])
  return c.json({ ok: true, key, createdAt: t, deadline, now: t })
})
async function askRow(db: D1Database, key: string) {
  if (!keyOk(key)) return null
  return db.prepare('SELECT * FROM asks WHERE key_hash = ?').bind(await sha256Hex(key)).first<any>()
}
const askOpen = (a: any, t: number) => !a.closed_at && t < a.deadline
// 친구 페이지: 로그인 없이. 열려 있는 동안에는 정답·해설을 보내지 않는다
app.get('/ask/:key', async c => {
  const db = c.env.DB!, t = now(), a = await askRow(db, c.req.param('key'))
  const q = a ? QUESTIONS.get(a.qid) : undefined
  if (!a || !q) return c.json({ ok: false, error: 'not_found' }, 404)
  const ord = JSON.parse(a.ord) as number[], w = WORLD_FILES[a.world - 1] ?? WORLD_FILES[0]
  const open = askOpen(a, t)
  const voter = c.req.query('v')
  let mine: string | null = null
  if (voter && /^[a-f0-9]{16,64}$/.test(voter)) mine = (await db.prepare('SELECT pick FROM ask_answers WHERE key_hash = ? AND voter_hash = ?').bind(a.key_hash, await sha256Hex(voter)).first<{ pick: string }>())?.pick ?? null
  const base = { ok: true, state: open ? 'open' : 'closed', nick: a.nick, world: a.world, worldName: w.name, gate: w.gate, createdAt: a.created_at, deadline: a.deadline, now: t, mine,
    q: { text: q.q, type: typeOf(q), field: q.field, level: q.level, choices: ord.map(i => q.choices[i]) } }
  if (open) return c.json(base)
  return c.json({ ...base, solved: !!a.solved, answer: shownAnswer(q, ord), explain: q.explain, why: q.why ? ord.map(i => q.why![i] ?? '') : null, refs: q.refs.map(r => r.t) })
})
app.post('/ask/:key/answer', async c => {
  const db = c.env.DB!, t = now(), a = await askRow(db, c.req.param('key'))
  const q = a ? QUESTIONS.get(a.qid) : undefined
  if (!a || !q) return c.json({ ok: false, error: 'not_found' }, 404)
  if (!askOpen(a, t)) return c.json({ ok: false, error: 'closed' }, 409)
  const b = await c.req.json().catch(() => null) as { voter?: unknown; pick?: unknown } | null
  if (typeof b?.voter !== 'string' || !/^[a-f0-9]{16,64}$/.test(b.voter)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const n = q.choices.length, ty = typeOf(q), pick = b.pick
  let s: string | null = null
  if ((ty === 'choice' || ty === 'ox') && Number.isInteger(pick) && (pick as number) >= 0 && (pick as number) < n) s = String(pick)
  if (ty === 'multi' && Array.isArray(pick) && pick.length >= 1 && pick.length <= n && pick.every(v => Number.isInteger(v) && v >= 0 && v < n) && new Set(pick).size === pick.length) s = [...pick].sort((x, y) => x - y).join(',')
  if (ty === 'order' && isPerm(pick, n)) s = (pick as number[]).join(',')
  if (s === null) return c.json({ ok: false, error: 'bad_input' }, 400)
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM ask_answers WHERE key_hash = ?').bind(a.key_hash).first<{ n: number }>()
  if ((cnt?.n ?? 0) >= ANSWERS_PER_ASK) return c.json({ ok: false, error: 'full' }, 429)
  await db.prepare(`INSERT INTO ask_answers (key_hash, voter_hash, pick, at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key_hash, voter_hash) DO UPDATE SET pick = excluded.pick, at = excluded.at`).bind(a.key_hash, await sha256Hex(b.voter), s, t).run()
  return c.json({ ok: true })
})
// 수행자 화면: 보기별 응답 수(서버 시각과 함께). 자기 물음만
async function ownAsk(c: any) {
  const pid = await playerOf(c, false); if (!pid) return { err: c.json({ ok: false, error: 'no_player' }, 401) }
  const a = await askRow(c.env.DB!, c.req.param('key'))
  if (!a || a.player_id !== pid) return { err: c.json({ ok: false, error: 'not_found' }, 404) }
  return { a }
}
app.get('/ask/:key/tally', async c => {
  const o = await ownAsk(c); if (o.err) return o.err
  const a = o.a, t = now(), q = QUESTIONS.get(a.qid)!
  const rows = await c.env.DB!.prepare('SELECT pick, COUNT(*) AS n FROM ask_answers WHERE key_hash = ? GROUP BY pick').bind(a.key_hash).all<{ pick: string; n: number }>()
  const counts = q.choices.map(() => 0), seqs: { seq: number[]; n: number }[] = []
  let n = 0
  for (const r of rows.results ?? []) {
    n += r.n
    const p = r.pick.split(',').map(Number)
    if (typeOf(q) === 'order') seqs.push({ seq: p, n: r.n })
    else for (const i of p) counts[i] += r.n
  }
  seqs.sort((x, y) => y.n - x.n)
  return c.json({ ok: true, state: askOpen(a, t) ? 'open' : 'closed', counts, seqs: seqs.slice(0, 3), n, createdAt: a.created_at, deadline: a.deadline, now: t })
})
app.post('/ask/:key/close', async c => {
  const o = await ownAsk(c); if (o.err) return o.err
  const b = await c.req.json().catch(() => null) as { solved?: unknown } | null
  await c.env.DB!.prepare('UPDATE asks SET closed_at = COALESCE(closed_at, ?), solved = ? WHERE key_hash = ?').bind(now(), b?.solved === true ? 1 : 0, o.a.key_hash).run()
  return c.json({ ok: true })
})

// ── v30 5단계 다자간 지혜 경주(§41, §60): 경기방 · 동시 출발 · 서버 기준 시각 · 서버가 검증한 순위 ──
//  · 시간은 모두 서버 시각(start_at 부터). 카카오톡으로 넘어가 있거나 명상 중에도 계속 흐른다
//  · 이동은 서버가 빠르기를 확인해 자른다(RACE_V_MAX). 도착은 관문 물음의 정답을 서버가 다시 확인한 뒤에만
//  · 끊겼다 다시 들어오면 마지막 자리에서 이어 달린다(같은 수행자 토큰)
export const RACE = { MAX: 8, MIN: 2, V_MAX: 6, MIN_MS: 25000, COUNT_MS: 5000, LIMIT_MS: 15 * 60e3, LOBBY_MS: 30 * 60e3, GONE_MS: 20000, STOP_D: 114, PER_DAY: 40 }
const RACE_PHASES = new Set(['lobby', 'run', 'quiz', 'sit', 'ask', 'done'])
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const codeOk = (s: string) => /^[A-HJKMNP-Z2-9]{5}$/.test(s)
function newCode() { const b = crypto.getRandomValues(new Uint8Array(5)); return [...b].map(v => CODE_ABC[v % CODE_ABC.length]).join('') }
const newTag = () => [...crypto.getRandomValues(new Uint8Array(5))].map(v => v.toString(16).padStart(2, '0')).join('')
/** 경기에서 쓸 이름: 회원이면 별명, 아니면 보낸 이름(한글·영문·숫자 1~8자), 그것도 없으면 「수행자 n」 */
function raceName(member: string | null, asked: unknown, slot: number) {
  if (member) return member.slice(0, 12)
  const s = typeof asked === 'string' ? asked.normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 8) : ''
  return s || `수행자 ${slot + 1}`
}
async function raceRow(db: D1Database, code: string) {
  return codeOk(code) ? db.prepare('SELECT * FROM races WHERE code = ?').bind(code).first<any>() : null
}
/** 모두 도착했거나(나간 사람·오래 끊긴 사람 빼고) 제한 시간이 지나면 경기 끝 */
async function settleRace(db: D1Database, r: any, t: number) {
  if (r.state !== 'run' || t < r.start_at) return r
  const rows = await db.prepare('SELECT finish_ms, at, left_at FROM race_players WHERE code = ?').bind(r.code).all<any>()
  const live = (rows.results ?? []).filter(p => !p.left_at && (p.finish_ms !== null || t - p.at < 3 * 60e3))
  const allIn = live.length > 0 && live.every(p => p.finish_ms !== null)
  if (allIn || t > r.start_at + RACE.LIMIT_MS) {
    await db.prepare("UPDATE races SET state = 'done', end_at = ? WHERE code = ? AND state = 'run'").bind(t, r.code).run()
    return { ...r, state: 'done', end_at: t }
  }
  return r
}
async function raceView(db: D1Database, r: any, pid: number, t: number, since = 0) {
  const rows = await db.prepare('SELECT * FROM race_players WHERE code = ? ORDER BY slot').bind(r.code).all<any>()
  const list = (rows.results ?? []).filter(p => !(r.state === 'lobby' && p.left_at))
  const mine = list.find(p => p.player_id === pid)
  const cheers = since >= 0 ? await db.prepare('SELECT id, from_tag, from_name, at FROM race_cheers WHERE code = ? AND id > ? ORDER BY id DESC LIMIT 10').bind(r.code, since).all<any>() : { results: [] }
  return {
    ok: true, now: t,
    room: { code: r.code, world: r.world, state: r.state, startAt: r.start_at, endAt: r.end_at, seed: r.seed, next: r.next_code, host: r.host_id === pid, limitMs: RACE.LIMIT_MS, stopD: RACE.STOP_D },
    you: mine ? mine.tag : null,
    me: mine ? { d: mine.d, x: mine.x, phase: mine.phase, finishMs: mine.finish_ms, slot: mine.slot } : null,
    players: list.map(p => ({ id: p.tag, slot: p.slot, name: p.name, char: p.char_id, d: p.d, x: p.x, clip: p.clip, phase: p.phase, finishMs: p.finish_ms,
      misses: p.misses, hints: p.hints, asks: p.asks, checked: p.flags < 3, gone: !p.left_at && p.finish_ms === null && t - p.at > RACE.GONE_MS, left: !!p.left_at, host: p.player_id === r.host_id, age: t - p.at })),
    cheers: (cheers.results ?? []).reverse().map((c: any) => ({ id: c.id, from: c.from_tag, name: c.from_name, ago: t - c.at })),
  }
}
async function joinRace(db: D1Database, r: any, pid: number, b: any, t: number) {
  const have = await db.prepare('SELECT slot, left_at FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).first<any>()
  if (have) {   // 다시 들어오기(끊김 복구). 나갔던 사람도 경기 중이면 이어서
    await db.prepare('UPDATE race_players SET left_at = NULL, at = ? WHERE code = ? AND player_id = ?').bind(t, r.code, pid).run()
    return null
  }
  if (r.state !== 'lobby') return 'started'
  const cnt = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(slot), -1) AS s FROM race_players WHERE code = ? AND left_at IS NULL').bind(r.code).first<{ n: number; s: number }>()
  if ((cnt?.n ?? 0) >= RACE.MAX) return 'full'
  const p = await db.prepare('SELECT world_sub, nickname FROM players WHERE id = ?').bind(pid).first<{ world_sub: string | null; nickname: string | null }>()
  const used = await db.prepare('SELECT slot FROM race_players WHERE code = ?').bind(r.code).all<{ slot: number }>()
  const taken = new Set((used.results ?? []).map(u => u.slot)); let slot = 0; while (taken.has(slot)) slot++
  const charId = typeof b?.char === 'string' && /^[a-z]{2,16}$/.test(b.char) ? b.char : 'monk'
  await db.prepare('INSERT INTO race_players (code, player_id, slot, tag, name, char_id, joined_at, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(r.code, pid, slot, newTag(), raceName(p?.world_sub ? p.nickname : null, b?.name, slot), charId, t, t).run()
  return null
}
const raceAuth = async (c: any, next: () => Promise<void>) => { const p = await playerOf(c, false); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() }
app.use('/race', raceAuth)
app.use('/race/*', raceAuth)
// 경기방 만들기(만든 사람이 첫 참가자)
app.post('/race', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const n = await db.prepare('SELECT COUNT(*) AS n FROM races WHERE host_id = ? AND created_at > ?').bind(pid, t - 24 * 3600e3).first<{ n: number }>()
  if ((n?.n ?? 0) >= RACE.PER_DAY) return c.json({ ok: false, error: 'too_many' }, 429)
  let code = newCode()
  for (let i = 0; i < 4 && await raceRow(db, code); i++) code = newCode()
  await db.prepare("INSERT INTO races (code, host_id, world, state, created_at) VALUES (?, ?, ?, 'lobby', ?)").bind(code, pid, int(b?.world, 1, 10) ?? 1, t).run()
  const r = await raceRow(db, code)
  await joinRace(db, r, pid, b, t)
  return c.json(await raceView(db, r, pid, t))
})
app.post('/race/:code/join', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  let r = await raceRow(db, c.req.param('code').toUpperCase())
  if (!r || (r.state === 'lobby' && t - r.created_at > RACE.LOBBY_MS)) return c.json({ ok: false, error: 'not_found' }, 404)
  const b = await c.req.json().catch(() => null)
  const err = await joinRace(db, r, pid, b, t)
  if (err) return c.json({ ok: false, error: err }, 409)
  r = await settleRace(db, r, t)
  return c.json(await raceView(db, r, pid, t))
})
// 출발(방을 만든 사람만, 2명 이상). 5초 뒤 서버 시각으로 모두 함께
app.post('/race/:code/start', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const r = await raceRow(db, c.req.param('code'))
  if (!r) return c.json({ ok: false, error: 'not_found' }, 404)
  if (r.host_id !== pid) return c.json({ ok: false, error: 'not_host' }, 403)
  if (r.state !== 'lobby') return c.json({ ok: false, error: 'started' }, 409)
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM race_players WHERE code = ? AND left_at IS NULL AND at > ?').bind(r.code, t - RACE.GONE_MS).first<{ n: number }>()
  if ((cnt?.n ?? 0) < RACE.MIN) return c.json({ ok: false, error: 'need_two' }, 409)
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483647 || 1
  await db.batch([
    db.prepare("UPDATE races SET state = 'run', start_at = ?, seed = ? WHERE code = ? AND state = 'lobby'").bind(t + RACE.COUNT_MS, seed, r.code),
    db.prepare("DELETE FROM race_players WHERE code = ? AND left_at IS NOT NULL").bind(r.code),
    db.prepare("UPDATE race_players SET phase = 'run', d = 0 WHERE code = ?").bind(r.code),
  ])
  return c.json(await raceView(db, (await raceRow(db, r.code))!, pid, t))
})
// 내 자리 알리기 + 방 소식 받기(1.5초마다). 빠르기는 서버가 확인해 자른다
app.post('/race/:code/tick', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  let r = await raceRow(db, c.req.param('code'))
  if (!r) return c.json({ ok: false, error: 'not_found' }, 404)
  const me0 = await db.prepare('SELECT * FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).first<any>()
  if (!me0) return c.json({ ok: false, error: 'not_member' }, 403)
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  let d = num(b?.d, -5, RACE.STOP_D + 40) ?? me0.d
  const x = num(b?.x, -6, 6) ?? me0.x
  const clip = typeof b?.clip === 'string' && CLIPS.has(b.clip) ? b.clip : 'walk'
  let phase = typeof b?.phase === 'string' && RACE_PHASES.has(b.phase) ? b.phase : me0.phase
  let flags = me0.flags
  if (r.state === 'lobby' || t < (r.start_at ?? Infinity)) { d = Math.min(d, 0.5); if (r.state === 'lobby') phase = 'lobby' }
  else if (me0.finish_ms === null) {
    const from = Math.max(me0.at, r.start_at), allow = me0.d + RACE.V_MAX * Math.max(0, t - from) / 1000 + 2
    if (d > allow) { if (d - allow > 3) flags++; d = allow }
    if (phase === 'done') phase = 'quiz'          // 도착은 /finish 로만
  } else { d = Math.max(d, me0.d); phase = 'done' }
  await db.prepare('UPDATE race_players SET d = ?, x = ?, clip = ?, phase = ?, at = ?, flags = ?, left_at = NULL WHERE code = ? AND player_id = ?')
    .bind(d, x, clip, phase, t, flags, r.code, pid).run()
  r = await settleRace(db, r, t)
  return c.json(await raceView(db, r, pid, t, int(b?.since, 0, 1e12) ?? 0))
})
// 도착: 관문 물음의 정답을 서버가 다시 확인. 시각은 기기가 잰 서버 시각을 받되, 마지막 소식과 지금 사이로 자른다(끊김 복구)
app.post('/race/:code/finish', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  let r = await raceRow(db, c.req.param('code'))
  if (!r || r.state === 'lobby' || t < r.start_at) return c.json({ ok: false, error: 'not_running' }, 409)
  const me0 = await db.prepare('SELECT * FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).first<any>()
  if (!me0) return c.json({ ok: false, error: 'not_member' }, 403)
  if (me0.finish_ms !== null) return c.json(await raceView(db, r, pid, t))
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const q = typeof b?.qid === 'string' ? QUESTIONS.get(b.qid) : undefined
  if (!b || !q || !isPerm(b.order, q.choices.length)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const ans = shownAnswer(q, b.order as number[]), ty = typeOf(q)
  const pick = Array.isArray(b.pick) ? (b.pick as unknown[]).map(Number) : [Number(b.pick)]
  const right = ty === 'multi' ? [...pick].sort((x, y) => x - y).join(',') === ans.join(',') : ty === 'order' ? pick.join(',') === ans.join(',') : pick.length === 1 && pick[0] === ans[0]
  if (!right) return c.json({ ok: false, error: 'wrong' }, 400)
  const d = Math.max(me0.d, num(b.d, 0, RACE.STOP_D + 40) ?? 0)
  const allow = me0.d + RACE.V_MAX * Math.max(0, t - Math.max(me0.at, r.start_at)) / 1000 + 2
  if (Math.min(d, allow) < RACE.STOP_D - 4) return c.json({ ok: false, error: 'not_arrived' }, 409)
  const at = int(b.at, 0, 1e15) ?? t
  const fin = Math.max(Math.min(at, t), Math.min(me0.at, t)) - r.start_at
  const flags = me0.flags + (fin < RACE.MIN_MS ? 3 : 0)
  await db.prepare("UPDATE race_players SET finish_ms = ?, phase = 'done', d = ?, at = ?, misses = ?, hints = ?, asks = ?, flags = ? WHERE code = ? AND player_id = ?")
    .bind(Math.max(fin, 0), Math.min(Math.max(d, RACE.STOP_D), allow + 1), t, int(b.misses, 0, 50) ?? 0, int(b.hints, 0, 50) ?? 0, int(b.asks, 0, 20) ?? 0, flags, r.code, pid).run()
  r = await settleRace(db, r, t)
  return c.json(await raceView(db, r, pid, t))
})
// 응원(먼저 도착한 사람 → 달리는 사람들). 3초에 한 번
app.post('/race/:code/cheer', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const r = await raceRow(db, c.req.param('code'))
  const me0 = r ? await db.prepare('SELECT tag, name FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).first<any>() : null
  if (!r || !me0) return c.json({ ok: false, error: 'not_member' }, 403)
  const last = await db.prepare('SELECT at FROM race_cheers WHERE code = ? AND from_tag = ? ORDER BY id DESC LIMIT 1').bind(r.code, me0.tag).first<{ at: number }>()
  if (last && t - last.at < 3000) return c.json({ ok: false, error: 'slow_down' }, 429)
  await db.prepare('INSERT INTO race_cheers (code, from_tag, from_name, at) VALUES (?, ?, ?, ?)').bind(r.code, me0.tag, me0.name, t).run()
  return c.json({ ok: true })
})
// 재경주: 같은 세계로 새 방을 만들고 옛 방에 알린다(다른 사람들은 「다시 달리기」로 들어옴)
app.post('/race/:code/again', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const r = await raceRow(db, c.req.param('code'))
  const mine = r ? await db.prepare('SELECT name, char_id FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).first<any>() : null
  if (!r || !mine) return c.json({ ok: false, error: 'not_member' }, 403)
  if (r.state !== 'done') return c.json({ ok: false, error: 'not_done' }, 409)
  if (r.next_code) {
    const nr = await raceRow(db, r.next_code)
    if (nr) { const err = await joinRace(db, nr, pid, { name: mine.name, char: mine.char_id }, t); if (err) return c.json({ ok: false, error: err }, 409); return c.json(await raceView(db, nr, pid, t)) }
  }
  let code = newCode()
  for (let i = 0; i < 4 && await raceRow(db, code); i++) code = newCode()
  await db.batch([
    db.prepare("INSERT INTO races (code, host_id, world, state, created_at) VALUES (?, ?, ?, 'lobby', ?)").bind(code, pid, r.world, t),
    db.prepare('UPDATE races SET next_code = COALESCE(next_code, ?) WHERE code = ?').bind(code, r.code),
  ])
  const fresh = await raceRow(db, r.code)
  const nr = (await raceRow(db, fresh.next_code))!
  const err = await joinRace(db, nr, pid, { name: mine.name, char: mine.char_id }, t)
  if (err) return c.json({ ok: false, error: err }, 409)
  return c.json(await raceView(db, nr, pid, t))
})
app.post('/race/:code/leave', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const r = await raceRow(db, c.req.param('code'))
  if (!r) return c.json({ ok: false, error: 'not_found' }, 404)
  if (r.state === 'lobby') await db.prepare('DELETE FROM race_players WHERE code = ? AND player_id = ?').bind(r.code, pid).run()
  else await db.prepare('UPDATE race_players SET left_at = ? WHERE code = ? AND player_id = ? AND finish_ms IS NULL').bind(t, r.code, pid).run()
  // 방장이 로비에서 나가면 다음 사람이 방장
  if (r.state === 'lobby' && r.host_id === pid) {
    const nx = await db.prepare('SELECT player_id FROM race_players WHERE code = ? ORDER BY slot LIMIT 1').bind(r.code).first<{ player_id: number }>()
    if (nx) await db.prepare('UPDATE races SET host_id = ? WHERE code = ?').bind(nx.player_id, r.code).run()
  }
  return c.json({ ok: true })
})

// ── v29 관리자(§54 문제 관리): x-admin-key 머리글 = ADMIN_KEY 비밀값 ──
const REVIEW_STATUS = new Set(['ai_draft', 'needs_fix', 'expert_reviewed', 'retired'])
function sameStr(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0 }
app.use('/admin/*', async (c, next) => {
  const k = c.env.ADMIN_KEY
  if (!k || k.length < 24) return c.json({ ok: false, error: 'admin_off' }, 503)
  if (!sameStr(c.req.header('x-admin-key') || '', k)) return c.json({ ok: false, error: 'no_admin' }, 401)
  await next()
})
app.get('/admin/overview', async c => {
  const db = c.env.DB!
  const [rv, st, rp, se] = await Promise.all([
    db.prepare('SELECT qid, status, version, reviewer, note, at FROM content_review').all<any>(),
    db.prepare('SELECT qid, COUNT(*) AS n, SUM(ok) AS ok, AVG(ms) AS ms FROM quiz_log GROUP BY qid').all<any>(),
    db.prepare('SELECT qid, COUNT(*) AS n FROM reports GROUP BY qid').all<any>(),
    db.prepare('SELECT k, v FROM settings').all<any>(),
  ])
  const settings: Record<string, number> = { ...ASK_DEFAULTS }
  for (const r of se.results ?? []) if (r.k in ASK_DEFAULTS && +r.v > 0) settings[r.k] = +r.v
  return c.json({ ok: true, review: rv.results ?? [], stats: st.results ?? [], reports: rp.results ?? [], settings })
})
app.post('/admin/review', async c => {
  const b = await c.req.json().catch(() => null) as { qid?: unknown; status?: unknown; reviewer?: unknown; note?: unknown } | null
  const q = typeof b?.qid === 'string' ? QUESTIONS.get(b.qid) : undefined
  if (!b || !q || typeof b.status !== 'string' || !REVIEW_STATUS.has(b.status)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const reviewer = typeof b.reviewer === 'string' ? b.reviewer.replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) : null
  if (b.status === 'expert_reviewed' && !reviewer) return c.json({ ok: false, error: 'need_reviewer' }, 400)
  const note = typeof b.note === 'string' ? b.note.slice(0, 1000) : null, t = now(), db = c.env.DB!
  await db.batch([
    db.prepare(`INSERT INTO content_review (qid, status, version, reviewer, note, at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(qid) DO UPDATE SET status = excluded.status, version = excluded.version, reviewer = excluded.reviewer, note = excluded.note, at = excluded.at`).bind(q.id, b.status, q.version, reviewer, note, t),
    db.prepare('INSERT INTO review_log (qid, status, version, reviewer, note, at) VALUES (?, ?, ?, ?, ?, ?)').bind(q.id, b.status, q.version, reviewer, note, t),
  ])
  return c.json({ ok: true })
})
app.get('/admin/reports', async c => {
  const qid = c.req.query('qid') || ''
  const rows = await c.env.DB!.prepare('SELECT qid, version, reason, at FROM reports WHERE qid = ? ORDER BY at DESC LIMIT 50').bind(qid).all<any>()
  return c.json({ ok: true, list: rows.results ?? [] })
})
app.post('/admin/settings', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const stmts = []
  for (const k of Object.keys(ASK_DEFAULTS)) {
    const v = int(b?.[k], 15, 24 * 3600)
    if (v !== null) stmts.push(c.env.DB!.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, String(v)))
  }
  if (stmts.length) await c.env.DB!.batch(stmts)
  return c.json({ ok: true, saved: stmts.length })
})

app.notFound(c => c.json({ ok: false, error: 'not_found' }, 404))
app.onError((_e, c) => c.json({ ok: false, error: 'server_error' }, 500))

export const onRequest = handle(app)
