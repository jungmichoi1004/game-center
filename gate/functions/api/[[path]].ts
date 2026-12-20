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
 *  - v32 7단계: POST /api/social(인연·동행 요청, 합장 보상) · GET /api/bonds · /bonds/:id/end · /block · /unblock · /share · /bond/event,
 *  - v38 길 나누기: /api/presence 가 길(lane)을 정해 준다(도반 → 인연 → 북적이는 길 먼저 채우기), GET /api/lanes(세계의 길·인연·도반이 있는 곳),
 *          도반 모임 GET·POST /api/doban · /doban/join · /doban/leave (2~6명이 늘 같은 길로)
 *  - v35 가까이 대화: /api/social kind talk_req·talk_ok·talk_no·talk_end·talk(가까이 있을 때만, 나쁜 말은 🙏) · POST /api/talk/report(사람 신고)
 *          정원 GET·POST /api/garden · /garden/gift · /garden/claim · /garden/of/:bond, POST /api/daily, 기록 경주 /record/start · /record/finish · GET /records,
 *          공동 경주대회 GET /tour · POST /tour/join · GET /tour/board, 공동 지혜의 문 POST /coop, 크레딧 연동 POST /admin/world-sync(꺼져 있음)
 *  - v40 목소리로 이야기하기: /api/social kind voice_req·voice_ok·voice_no·voice_end(이야기가 열린 둘만) · talk_req { voice: true }(처음부터 목소리로)
 *          GET /api/voice(켜져 있나) · POST /api/voice { op }(함께성장 일상토크와 같은 Cloudflare Realtime SFU 음성 중계, server/voice.ts)
 *  - DB 바인딩(DB)이 없으면 모든 요청에 503 server_off → 게임은 기기 저장으로 그대로 돈다.
 * 키·토큰 값은 로그에 남기지 않는다.
 */
import { Hono } from 'hono'
import { handle } from 'hono/cloudflare-pages'
import { QUESTIONS, WORLD_FILES, typeOf, shownAnswer, type SQ } from '../../server/bank'
import { cleanTalk } from '../../server/words'
import { LANE_CAP, LANE_KEEP, DOBAN_MAX, laneName } from '../../server/lanes'
import { handleVoice, sfuReady, voiceClose, voiceOnly, pairRoom, type VoiceEnv } from '../../server/voice'

interface Bindings extends VoiceEnv { DB?: D1Database; GATE_TICKET_SECRET?: string; ADMIN_KEY?: string; /** v32 크레딧 연동(원브레인월드). 둘 다 있어야 켜짐 */ WORLD_CREDIT_URL?: string; WORLD_CREDIT_SECRET?: string }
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
  const p = await db.prepare('SELECT world_sub, nickname, credits, journeys, best_sec, alias FROM players WHERE id = ?').bind(pid).first<any>()
  // v32 크레딧 연동: 회원이면 아직 원브레인월드로 안 보낸 크레딧
  const pend = p?.world_sub ? await db.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM credit_ledger WHERE player_id = ? AND world_sent = 0 AND amount > 0').bind(pid).first<{ s: number }>() : null
  // v34 열린 세계 수(0007 이전 DB 에서도 /me 가 깨지지 않게 따로 묻는다)
  const wo = await db.prepare('SELECT world_open FROM players WHERE id = ?').bind(pid).first<{ world_open: number }>().catch(() => null)
  return { member: !!p?.world_sub, nickname: p?.nickname ?? null, credits: p?.credits ?? 0, journeys: p?.journeys ?? 0, bestSec: p?.best_sec ?? null, alias: p?.world_sub ? null : p?.alias ?? null, worldPending: pend?.s ?? 0, worldOpen: wo?.world_open ?? 1 }
}

// ── v32 7단계 공통 ──
/** 정형 말 개수(client/social.ts PHRASES 와 같게) */
export const PHRASE_N = 32
const COOP_RE = /^C[0-9a-f]{8}:(i|q|ok|d)$/
/** 다른 사람에게 보일 이름: 회원 별명 → 손님이 정한 이름 → 없음('길벗') */
function displayName(p: { world_sub: string | null; nickname: string | null; alias?: string | null } | null) {
  if (!p) return null
  if (p.world_sub && p.nickname) return p.nickname.slice(0, 12)
  return p.alias ? p.alias.slice(0, 8) : null
}
function cleanAlias(v: unknown) {
  return typeof v === 'string' ? v.normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 8) : ''
}
/** 나와 인연을 맺은 사람들(수행자 번호) */
async function bondMates(db: D1Database, pid: number) {
  const r = await db.prepare('SELECT CASE WHEN a = ?1 THEN b ELSE a END AS o FROM bonds WHERE a = ?1 OR b = ?1').bind(pid).all<{ o: number }>()
  return new Set((r.results ?? []).map(x => x.o))
}
/** 임시 번호(함께 걷기 tag) → 수행자 번호. 지금 숲에 있는 사람만 */
async function pidOfTag(db: D1Database, tag: unknown, t: number) {
  if (typeof tag !== 'string' || !/^[0-9a-f]{12}$/.test(tag)) return null
  const r = await db.prepare('SELECT player_id FROM presence WHERE tag = ? AND at > ?').bind(tag, t - PRESENCE_DROP_MS).first<{ player_id: number }>()
  return r?.player_id ?? null
}
async function blockedEither(db: D1Database, a: number, b: number) {
  return !!(await db.prepare('SELECT 1 FROM blocks WHERE (pid = ? AND blocked = ?) OR (pid = ? AND blocked = ?)').bind(a, b, b, a).first())
}
const pair = (x: number, y: number) => x < y ? [x, y] : [y, x]
/** 고른 답이 맞는가(서버 확인). order = 보이는 차례, pick = 고른 자리(들) */
function rightPick(q: SQ, order: unknown, pick: unknown) {
  if (!isPerm(order, q.choices.length)) return false
  const ans = shownAnswer(q, order as number[]), ty = typeOf(q)
  const pk = Array.isArray(pick) ? (pick as unknown[]).map(Number) : [Number(pick)]
  return ty === 'multi' ? [...pk].sort((x, y) => x - y).join(',') === ans.join(',') : ty === 'order' ? pk.join(',') === ans.join(',') : pk.length === 1 && pk[0] === ans[0]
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
          // v32 인연·정원·차단·기록도 회원 쪽으로(같은 사람과 이미 인연이면 회원 쪽을 둔다)
          db.prepare(`INSERT OR IGNORE INTO bonds (a, b, since, walk_s, learns, meditates, helps, gifts_ab, gifts_ba, last_at)
            SELECT MIN(?1, CASE WHEN a = ?2 THEN b ELSE a END), MAX(?1, CASE WHEN a = ?2 THEN b ELSE a END), since, walk_s, learns, meditates, helps, gifts_ab, gifts_ba, last_at
            FROM bonds WHERE (a = ?2 OR b = ?2) AND (CASE WHEN a = ?2 THEN b ELSE a END) != ?1`).bind(member.id, guest),
          db.prepare('DELETE FROM bonds WHERE a = ? OR b = ?').bind(guest, guest),
          db.prepare('UPDATE OR IGNORE gardens SET pid = ? WHERE pid = ?').bind(member.id, guest),
          db.prepare('UPDATE garden_gifts SET to_pid = ? WHERE to_pid = ?').bind(member.id, guest),
          db.prepare('UPDATE OR IGNORE blocks SET pid = ? WHERE pid = ?').bind(member.id, guest),
          db.prepare('UPDATE records SET player_id = ? WHERE player_id = ?').bind(member.id, guest),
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
  // v34 여정을 마친 세계의 다음 세계를 서버에도 열어 둔다(0007 전이면 조용히 넘어감)
  if (hw) await db.prepare('UPDATE players SET world_open = MAX(world_open, ?) WHERE id = ?').bind(Math.min(10, hw + 1), pid).run().catch(() => null)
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
  // v34 여정을 마친 세계의 다음 세계를 서버에도 열어 둔다(0007 전이면 조용히 넘어감)
  if (hw) await db.prepare('UPDATE players SET world_open = MAX(world_open, ?) WHERE id = ?').bind(Math.min(10, hw + 1), pid).run().catch(() => null)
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
const PRESENCE_MAX = 40                // v38 한 번에 돌려주는 다른 수행자 수(가까운 순 · 먼 사람은 화면이 작고 단순하게 그림)
const CLIPS = new Set(['walk', 'hapjang', 'sit', 'talk'])   // v46.6 'talk' = 이야기 중(멈춰 서서 마주 봄)
const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null
app.post('/presence', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const d = num(b?.d, -400, 2000), x = num(b?.x, -420, 420), stage = b?.stage === 2 ? 2 : 1   // v41 넓은 땅: 큰길에서 멀리 · v45 길 시작 뒤쪽 땅(d -180)·먼 옆(±290m)도 그대로
  if (!b || d === null || x === null) return c.json({ ok: false, error: 'bad_input' }, 400)
  const clip = typeof b.clip === 'string' && CLIPS.has(b.clip) ? b.clip : 'walk'
  const charId = typeof b.char === 'string' && /^[a-z]{2,16}$/.test(b.char) ? b.char : 'monk'
  const moving = b.moving ? 1 : 0, bow = b.bow === true
  // v28 세계마다 다른 방(같은 세계를 걷는 사람끼리만 보임) · 가르침 상태(T01:i / T01:l3 / T01:q:2 / T01:d)
  // v32 숨은 세계(공동 지혜의 문을 함께 연 사람끼리): room = h + 8자
  const world = int(b.world, 1, 10) ?? 1
  const learn = typeof b.learn === 'string' && /^T\d{2,3}:(i|d|q|q:\d|l\d)$/.test(b.learn) ? b.learn : null
  const coop = typeof b.coop === 'string' && COOP_RE.test(b.coop) ? b.coop : null
  const say = int(b.say, 0, PHRASE_N - 1)
  // v41 건물·동굴 안(b + 번호) · 방금 찾은 보물 소식(종류:곳 이름, 30자까지)
  const inr = typeof b.inr === 'string' && /^b\d{1,3}$/.test(b.inr) ? b.inr : null
  const tr = typeof b.tr === 'string' && /^(small|big|gold|map|gem):[^<>&"']{1,24}$/.test(b.tr) ? b.tr : null
  // v45 실제 좌표(없으면 null → 거리는 (d, x) 로)
  const wx = num(b.wx, -2000, 2000), wz = num(b.wz, -2000, 2000)
  const db = c.env.DB!, pid = c.get('pid'), t = now(), room = typeof b.room === 'string' && /^h[0-9a-f]{8}$/.test(b.room) ? b.room : 'w' + world
  // v38 길 나누기: 처음 들어올 때·세계가 바뀔 때·길을 골라 옮길 때만 길을 새로 정한다(2초마다 부르므로 평소엔 그대로)
  const wish = int(b.lane, 1, 999)
  const cur = await db.prepare('SELECT room, lane, at FROM presence WHERE player_id = ?').bind(pid).first<{ room: string; lane: number; at: number }>()
  let lane = cur && cur.room === room && cur.at > t - PRESENCE_DROP_MS ? cur.lane : -1, why: string | null = null, full: number | null = null
  if (!room.startsWith('w')) lane = 0
  else if (lane < 1 || (wish && wish !== lane)) {
    const ch = await chooseLane(db, pid, room, t, wish, lane)
    lane = ch.lane; why = ch.why; full = ch.full
  }
  const p = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(pid).first<{ world_sub: string | null; nickname: string | null; alias: string | null }>()
  const name = displayName(p)
  const tag = [...crypto.getRandomValues(new Uint8Array(6))].map(v => v.toString(16).padStart(2, '0')).join('')
  await db.batch([
    db.prepare(`INSERT INTO presence (player_id, tag, room, d, x, stage, clip, moving, char_id, name, bow_at, at, learn, say, say_at, coop, lane, inr, tr, tr_at, wx, wz) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET room = excluded.room, lane = excluded.lane, d = excluded.d, x = excluded.x, stage = excluded.stage, clip = excluded.clip, moving = excluded.moving,
        char_id = excluded.char_id, name = excluded.name, bow_at = CASE WHEN ? THEN excluded.bow_at ELSE presence.bow_at END, at = excluded.at, learn = excluded.learn,
        say = CASE WHEN ? THEN excluded.say ELSE presence.say END, say_at = CASE WHEN ? THEN excluded.say_at ELSE presence.say_at END, coop = excluded.coop, inr = excluded.inr, wx = excluded.wx, wz = excluded.wz,
        tr = CASE WHEN ? THEN excluded.tr ELSE presence.tr END, tr_at = CASE WHEN ? THEN excluded.tr_at ELSE presence.tr_at END`)
      .bind(pid, tag, room, d, x, stage, clip, moving, charId, name, bow ? t : 0, t, learn, say, say !== null ? t : null, coop, lane, inr, tr, tr ? t : null, wx, wz, bow ? 1 : 0, say !== null ? 1 : 0, say !== null ? 1 : 0, tr ? 1 : 0, tr ? 1 : 0),
    db.prepare('DELETE FROM presence WHERE at < ?').bind(t - PRESENCE_DROP_MS),
  ])
  const mine = await db.prepare('SELECT tag FROM presence WHERE player_id = ?').bind(pid).first<{ tag: string }>()
  // v32 차단한 사람·나를 차단한 사람은 서로 보이지 않는다
  const rows = await db.prepare(`SELECT player_id, tag, d, x, stage, clip, moving, char_id, name, bow_at, at, learn, say, say_at, coop, inr, tr, tr_at FROM presence
      WHERE room = ? AND lane = ? AND at > ? AND player_id != ?
        AND player_id NOT IN (SELECT blocked FROM blocks WHERE pid = ?) AND player_id NOT IN (SELECT pid FROM blocks WHERE blocked = ?)
      ORDER BY ABS(d - ?) LIMIT ?`).bind(room, lane, t - PRESENCE_LIVE_MS, pid, pid, pid, d, PRESENCE_MAX).all<any>()
  // v38 길마다 사람 수(내 길 = online, 세계 전체 = all)
  const lc = (await db.prepare('SELECT lane, COUNT(*) AS n FROM presence WHERE room = ? AND at > ? GROUP BY lane').bind(room, t - PRESENCE_LIVE_MS).all<{ lane: number; n: number }>()).results ?? []
  const cnt = { n: lc.find(r => r.lane === lane)?.n ?? 1 }, all = lc.reduce((a, r) => a + r.n, 0)
  const mates = await bondMates(db, pid)
  // v32 나에게 온 소식(인연·동행 요청, 수락, 선물). 받으면 지운다(인연 요청은 수락 확인을 위해 10분 남겨 둠)
  const inbox = await db.prepare('SELECT id, from_tag, from_name, kind, v, at FROM social_msgs WHERE to_pid = ? AND kind != ? AND at > ? ORDER BY id LIMIT 10').bind(pid, 'bond_seen', t - 120e3).all<any>()
  const ids = (inbox.results ?? []).map(m => m.id as number)
  if (ids.length) await db.batch([
    db.prepare(`UPDATE social_msgs SET kind = 'bond_seen' WHERE kind = 'bond_req' AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids),
    db.prepare(`DELETE FROM social_msgs WHERE kind != 'bond_seen' AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids),
  ])
  return c.json({
    ok: true, now: t, online: cnt?.n ?? 1, you: mine?.tag ?? null,
    lane, laneName: lane ? laneName(lane) : null, all, lanes: lc.length, ...(why ? { why } : {}), ...(full ? { full, fullName: laneName(full) } : {}),
    others: (rows.results ?? []).map(r => ({ id: r.tag, d: r.d, x: r.x, stage: r.stage, clip: r.clip, moving: !!r.moving, char: r.char_id, name: r.name, bowAgo: r.bow_at ? t - r.bow_at : null, age: t - r.at, learn: r.learn ?? null,
      say: r.say ?? null, sayAgo: r.say_at ? t - r.say_at : null, coop: r.coop ?? null, bond: mates.has(r.player_id),
      inr: r.inr ?? null, tr: r.tr ?? null, trAgo: r.tr_at ? t - r.tr_at : null })),
    inbox: (inbox.results ?? []).map(m => ({ id: m.id, from: m.from_tag, name: m.from_name, kind: m.kind, v: m.v, ago: t - m.at })),
  })
})

// ── v29 크레딧 쓰기(§37): 1단계 힌트 5 · 2단계 힌트 10 · 문제 바꾸기 15 · v33 기념사진 50(v37). 남은 크레딧이 모자라면 409 ──
export const SPEND_COST: Record<string, number> = { hint1: 5, hint2: 10, swap: 15, selfie: 50 }  // v33 기념사진(첫 장은 기기에서 무료)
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
/** v32 공동 경주대회 조: 정해진 시각이 되면 방장 없이 함께 출발 */
async function tourKick(db: D1Database, r: any, t: number) {
  if (!r?.tour || r.state !== 'lobby' || !r.plan_at || t < r.plan_at - RACE.COUNT_MS) return r
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483647 || 1
  await db.batch([
    db.prepare("UPDATE races SET state = 'run', start_at = ?, seed = ? WHERE code = ? AND state = 'lobby'").bind(r.plan_at, seed, r.code),
    db.prepare("DELETE FROM race_players WHERE code = ? AND left_at IS NOT NULL").bind(r.code),
    db.prepare("UPDATE race_players SET phase = 'run', d = 0 WHERE code = ?").bind(r.code),
  ])
  return (await raceRow(db, r.code)) ?? r
}
async function raceView(db: D1Database, r: any, pid: number, t: number, since = 0) {
  const rows = await db.prepare('SELECT * FROM race_players WHERE code = ? ORDER BY slot').bind(r.code).all<any>()
  const list = (rows.results ?? []).filter(p => !(r.state === 'lobby' && p.left_at))
  const mine = list.find(p => p.player_id === pid)
  const cheers = since >= 0 ? await db.prepare('SELECT id, from_tag, from_name, at FROM race_cheers WHERE code = ? AND id > ? ORDER BY id DESC LIMIT 10').bind(r.code, since).all<any>() : { results: [] }
  return {
    ok: true, now: t,
    room: { code: r.code, world: r.world, state: r.state, startAt: r.start_at, endAt: r.end_at, seed: r.seed, next: r.next_code, host: r.host_id === pid, limitMs: RACE.LIMIT_MS, stopD: RACE.STOP_D, tour: r.tour ?? null, planAt: r.plan_at ?? null },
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
  r = await settleRace(db, await tourKick(db, r, t), t)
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
  r = await tourKick(db, r, t)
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
  if (r.tour) return c.json({ ok: false, error: 'tour_again' }, 409)   // 대회는 「다음 조로」(/tour/join)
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

// ══ v32 7단계 공동체와 장기 성장(원본 지시서 §16~18 보충, §42~45, §62) ══
const authed = async (c: any, next: () => Promise<void>) => { const p = await playerOf(c, false); if (!p) return c.json({ ok: false, error: 'no_player' }, 401); c.set('pid', p); await next() }
for (const r of ['/social', '/talk/report', '/bonds', '/bonds/*', '/bond/*', '/block', '/unblock', '/share', '/garden', '/garden/*', '/daily', '/record/*', '/records', '/tour/*', '/coop', '/lanes', '/doban', '/doban/*', '/voice', '/find']) app.use(r, authed)

// ══ v38 길 나누기 · 도반 모임 ══
/** 내 도반(같은 모임) 수행자 번호 */
async function dobanOf(db: D1Database, pid: number) {
  const r = await db.prepare('SELECT m.pid, d.code FROM doban_members m JOIN dobans d ON d.code = m.code WHERE m.code = (SELECT code FROM doban_members WHERE pid = ?) ').bind(pid).all<{ pid: number; code: string }>()
  const list = r.results ?? []
  return { code: list[0]?.code ?? null, mates: list.map(x => x.pid).filter(x => x !== pid) }
}
/** 어느 길로 들어갈까: 고른 길(꽉 차지 않았거나 인연·도반이 있으면) → 지금 길 → 도반이 많은 길 → 인연이 많은 길 → 가장 북적이는 덜 찬 길 → 새 길 */
async function chooseLane(db: D1Database, pid: number, room: string, t: number, wish: number | null, cur: number): Promise<{ lane: number; why: string; full: number | null }> {
  const counts = new Map<number, number>()
  for (const r of (await db.prepare('SELECT lane, COUNT(*) AS n FROM presence WHERE room = ? AND at > ? AND player_id != ? AND lane > 0 GROUP BY lane').bind(room, t - PRESENCE_LIVE_MS, pid).all<{ lane: number; n: number }>()).results ?? []) counts.set(r.lane, r.n)
  const dob = await dobanOf(db, pid), bonds = await bondMates(db, pid)
  const friends = (await db.prepare(`SELECT player_id, lane FROM presence WHERE room = ? AND at > ? AND lane > 0 AND player_id != ?
      AND player_id NOT IN (SELECT blocked FROM blocks WHERE pid = ?) AND player_id NOT IN (SELECT pid FROM blocks WHERE blocked = ?)`)
    .bind(room, t - PRESENCE_LIVE_MS, pid, pid, pid).all<{ player_id: number; lane: number }>()).results?.filter(r => bonds.has(r.player_id) || dob.mates.includes(r.player_id)) ?? []
  const friendIn = (l: number) => friends.some(f => f.lane === l)
  const n = (l: number) => counts.get(l) ?? 0
  const ok = (l: number) => n(l) < LANE_CAP || (n(l) < LANE_CAP + LANE_KEEP && friendIn(l))
  let full: number | null = null
  if (wish) {
    // 내가 있는 길도 넣어 센다(GET /lanes 의 「새 길」과 같은 셈)
    const maxLane = Math.max(0, cur, ...counts.keys())
    const inRange = wish <= maxLane + 1
    if (inRange && ok(wish)) return { lane: wish, why: 'wish', full }
    if (inRange) full = wish
    if (cur >= 1) return { lane: cur, why: 'stay', full }
  }
  const best = (ids: number[]) => {
    const m = new Map<number, number>()
    for (const f of friends) if (ids.includes(f.player_id)) m.set(f.lane, (m.get(f.lane) ?? 0) + 1)
    return [...m.entries()].filter(([l]) => ok(l)).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null
  }
  const dl = best(dob.mates); if (dl) return { lane: dl, why: 'doban', full }
  const bl = best([...bonds]); if (bl) return { lane: bl, why: 'bond', full }
  const fill = [...counts.entries()].filter(([, c]) => c > 0 && c < LANE_CAP).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]
  if (fill) return { lane: fill, why: 'fill', full }
  let l = 1; while (n(l) >= LANE_CAP) l++
  return { lane: l, why: n(l) ? 'fill' : 'new', full }
}
/** 이 세계의 길들: 사람 수 · 인연(서로 「길 위에 있음 보이기」를 켰으면 이름, 아니면 수만) · 도반 */
app.get('/lanes', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const world = int(+(c.req.query('world') ?? 1), 1, 10) ?? 1, room = 'w' + world
  const rows = (await db.prepare(`SELECT pr.player_id, pr.lane, pr.name, p.share_online FROM presence pr JOIN players p ON p.id = pr.player_id WHERE pr.room = ? AND pr.at > ? AND pr.lane > 0`)
    .bind(room, t - PRESENCE_LIVE_MS).all<{ player_id: number; lane: number; name: string | null; share_online: number }>()).results ?? []
  const me = await db.prepare('SELECT share_online FROM players WHERE id = ?').bind(pid).first<{ share_online: number }>()
  const bonds = await bondMates(db, pid), dob = await dobanOf(db, pid)
  const blocked = new Set(((await db.prepare('SELECT blocked AS o FROM blocks WHERE pid = ?1 UNION SELECT pid AS o FROM blocks WHERE blocked = ?1').bind(pid).all<{ o: number }>()).results ?? []).map(r => r.o))
  const lanes = new Map<number, { n: number; name: string; count: number; bonds: number; bondNames: string[]; doban: string[] }>()
  const L = (l: number) => { let v = lanes.get(l); if (!v) { v = { n: l, name: laneName(l), count: 0, bonds: 0, bondNames: [], doban: [] }; lanes.set(l, v) } return v }
  let mine: number | null = null
  for (const r of rows) {
    if (r.player_id === pid) { mine = r.lane; L(r.lane).count++; continue }
    const v = L(r.lane); v.count++
    if (blocked.has(r.player_id)) continue
    if (dob.mates.includes(r.player_id)) v.doban.push(r.name ?? '길벗')
    else if (bonds.has(r.player_id)) { v.bonds++; if (me?.share_online && r.share_online) v.bondNames.push(r.name ?? '길벗') }
  }
  const list = [...lanes.values()].sort((a, b) => a.n - b.n)
  const next = Math.max(0, ...lanes.keys()) + 1
  return c.json({ ok: true, world, mine, cap: LANE_CAP, keep: LANE_KEEP, lanes: list.map(v => ({ ...v, open: v.count < LANE_CAP || (v.count < LANE_CAP + LANE_KEEP && (v.bonds > 0 || v.doban.length > 0)) })),
    next: { n: next, name: laneName(next) } })
})
// ══ v44 도반 찾기(혜화 님 2026-12-19 「각 도반이 어디 세계에 있는지 보고 이동」) ══
//  · 세계마다 지금 걷는 사람 수(숨은 세계·경주 제외)
//  · 내 도반(모임)·인연이 어느 세계 어느 길 어디쯤 있나: 도반은 「길 위에 있음 보이기」를 켠 사람만(도반 모임과 같은 약속),
//    인연은 나와 그 사람 둘 다 켰을 때만(인연 목록과 같은 약속). 차단한·차단된 사람은 빠진다
//  · 사람들이 모인 곳 다섯 군데: 이름 없이 수만(40m 칸으로 묶음)
const FIND_CELL = 40
app.get('/find', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const rows = (await db.prepare(`SELECT pr.player_id, pr.room, pr.lane, pr.d, pr.x, pr.stage, pr.inr, pr.char_id, pr.name, p.share_online FROM presence pr JOIN players p ON p.id = pr.player_id
      WHERE pr.at > ? AND pr.room LIKE 'w%'`).bind(t - PRESENCE_LIVE_MS).all<any>()).results ?? []
  const me = await db.prepare('SELECT share_online FROM players WHERE id = ?').bind(pid).first<{ share_online: number }>()
  const bonds = await bondMates(db, pid), dob = await dobanOf(db, pid)
  const blocked = new Set(((await db.prepare('SELECT blocked AS o FROM blocks WHERE pid = ?1 UNION SELECT pid AS o FROM blocks WHERE blocked = ?1').bind(pid).all<{ o: number }>()).results ?? []).map(r => r.o))
  const worlds = Array.from({ length: 10 }, (_, i) => ({ w: i + 1, n: 0 }))
  const cells = new Map<string, { world: number; lane: number; d: number; x: number; n: number }>()
  const friends: any[] = []
  let hidden = 0
  for (const r of rows) {
    const w = +String(r.room).slice(1); if (!(w >= 1 && w <= 10)) continue
    worlds[w - 1].n++
    if (r.player_id === pid) continue
    const k = `${w}:${r.lane}:${Math.round(r.d / FIND_CELL)}:${Math.round(r.x / FIND_CELL)}`
    const cl = cells.get(k) ?? { world: w, lane: r.lane, d: 0, x: 0, n: 0 }; cl.d += r.d; cl.x += r.x; cl.n++; cells.set(k, cl)
    if (blocked.has(r.player_id)) continue
    const isDob = dob.mates.includes(r.player_id), isBond = bonds.has(r.player_id)
    if (!isDob && !isBond) continue
    // v46.2 도반(함께 모임에 든 사람)은 서로 자리가 늘 보인다(혜화 님 「접속한 도반이 보이지 않는다」). 인연은 예전처럼 둘 다 「길 위에 있음 보이기」를 켰을 때만
    const can = isDob ? true : !!me?.share_online && !!r.share_online
    if (!can) { hidden++; continue }
    friends.push({ kind: isDob ? 'doban' : 'bond', name: r.name ?? '길벗', char: r.char_id ?? 'monk', world: w, lane: r.lane || null, laneName: r.lane ? laneName(r.lane) : null,
      d: Math.round(r.d * 10) / 10, x: Math.round(r.x * 10) / 10, stage: r.stage === 2 ? 2 : 1, inr: r.inr ?? null })
  }
  friends.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'doban' ? -1 : 1) || a.world - b.world)
  const spots = [...cells.values()].filter(v => v.n >= 2).sort((a, b) => b.n - a.n).slice(0, 5)
    .map(v => ({ world: v.world, lane: v.lane || null, laneName: v.lane ? laneName(v.lane) : null, d: Math.round(v.d / v.n), x: Math.round(v.x / v.n), n: v.n }))
  return c.json({ ok: true, worlds, friends: friends.slice(0, 30), hidden, spots, share: !!me?.share_online })
})
/** 내 도반 모임: 코드 · 사람들 · 지금 어느 세계 어느 길에 있나 */
async function dobanView(db: D1Database, pid: number, t: number) {
  const code = (await db.prepare('SELECT code FROM doban_members WHERE pid = ?').bind(pid).first<{ code: string }>())?.code
  if (!code) return { code: null, max: DOBAN_MAX, members: [] }
  const r = (await db.prepare(`SELECT m.pid, p.world_sub, p.nickname, p.alias, p.char_id, p.share_online, d.leader, pr.room, pr.lane, pr.at AS here_at FROM doban_members m JOIN players p ON p.id = m.pid JOIN dobans d ON d.code = m.code
      LEFT JOIN presence pr ON pr.player_id = m.pid WHERE m.code = ? ORDER BY m.at`).bind(code).all<any>()).results ?? []
  return { code, max: DOBAN_MAX, members: r.map(m => {
    // 어디 있는지는 「길 위에 있음 보이기」를 켠 사람만 보인다(인연 목록과 같은 약속)
    const here = m.here_at && t - m.here_at < PRESENCE_LIVE_MS && String(m.room).startsWith('w')
    return { me: m.pid === pid, leader: m.leader === m.pid, name: displayName(m) ?? '길벗', char: m.char_id ?? 'monk',
      world: here ? +String(m.room).slice(1) : null, lane: here && m.lane ? m.lane : null, laneName: here && m.lane ? laneName(m.lane) : null }
  }) }
}
async function leaveDoban(db: D1Database, pid: number) {
  const code = (await db.prepare('SELECT code FROM doban_members WHERE pid = ?').bind(pid).first<{ code: string }>())?.code
  if (!code) return
  await db.prepare('DELETE FROM doban_members WHERE pid = ?').bind(pid).run()
  const left = await db.prepare('SELECT pid FROM doban_members WHERE code = ? ORDER BY at LIMIT 1').bind(code).first<{ pid: number }>()
  if (!left) await db.prepare('DELETE FROM dobans WHERE code = ?').bind(code).run()
  else await db.prepare('UPDATE dobans SET leader = ? WHERE code = ? AND leader = ?').bind(left.pid, code, pid).run()
}
app.get('/doban', async c => c.json({ ok: true, ...(await dobanView(c.env.DB!, c.get('pid'), now())) }))
/** 도반 모으기: 새 모임(이미 있으면 그 모임) */
app.post('/doban', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const has = await db.prepare('SELECT code FROM doban_members WHERE pid = ?').bind(pid).first()
  if (!has) {
    let code = newCode()
    for (let i = 0; i < 5 && await db.prepare('SELECT 1 FROM dobans WHERE code = ?').bind(code).first(); i++) code = newCode()
    await db.batch([db.prepare('INSERT INTO dobans (code, leader, at) VALUES (?, ?, ?)').bind(code, pid, t), db.prepare('INSERT INTO doban_members (pid, code, at) VALUES (?, ?, ?)').bind(pid, code, t)])
  }
  return c.json({ ok: true, ...(await dobanView(db, pid, t)) })
})
app.post('/doban/join', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const code = typeof b?.code === 'string' ? b.code.trim().toUpperCase() : ''
  if (!codeOk(code)) return c.json({ ok: false, error: 'bad_code' }, 400)
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  // 코드 맞히기 막기: 10분에 10번까지
  const tries = await db.prepare('SELECT COUNT(*) AS n FROM doban_tries WHERE pid = ? AND at > ?').bind(pid, t - 10 * 60e3).first<{ n: number }>().catch(() => null)
  if ((tries?.n ?? 0) >= 10) return c.json({ ok: false, error: 'slow_down' }, 429)
  await db.batch([db.prepare('INSERT INTO doban_tries (pid, at) VALUES (?, ?)').bind(pid, t), db.prepare('DELETE FROM doban_tries WHERE at < ?').bind(t - 3600e3)]).catch(() => {})
  if (!await db.prepare('SELECT 1 FROM dobans WHERE code = ?').bind(code).first()) return c.json({ ok: false, error: 'no_doban' }, 404)
  const mineNow = (await db.prepare('SELECT code FROM doban_members WHERE pid = ?').bind(pid).first<{ code: string }>())?.code
  if (mineNow !== code) {
    const n = (await db.prepare('SELECT COUNT(*) AS n FROM doban_members WHERE code = ?').bind(code).first<{ n: number }>())?.n ?? 0
    if (n >= DOBAN_MAX) return c.json({ ok: false, error: 'full' }, 409)
    await leaveDoban(db, pid)
    await db.prepare('INSERT INTO doban_members (pid, code, at) VALUES (?, ?, ?)').bind(pid, code, t).run()
  }
  return c.json({ ok: true, ...(await dobanView(db, pid, t)) })
})
app.post('/doban/leave', async c => {
  const db = c.env.DB!, pid = c.get('pid')
  await leaveDoban(db, pid)
  return c.json({ ok: true, code: null, max: DOBAN_MAX, members: [] })
})

// ── 인연 맺기 · 함께 걷기(동행) · 합장 인사 보상(§16~18) ──
const SOCIAL_KINDS = new Set(['bond_req', 'bond_ok', 'bond_no', 'walk_req', 'walk_ok', 'walk_no', 'walk_end', 'greet', 'talk_req', 'talk_ok', 'talk_no', 'talk_end', 'talk', 'voice_req', 'voice_ok', 'voice_no', 'voice_end'])
// v35 가까이 대화: 말 걸기는 이만큼(m) 안에서만, 대화는 이만큼 안에 있을 때만 오간다(화면은 8m부터 흐려지고 12m에서 닫힘)
const TALK_ASK_M = 9, TALK_KEEP_M = 14, TALK_ASK_MS = 90e3
/** 두 사람이 같은 방에서 지금 얼마나 떨어져 있나(m). 한 사람이라도 숲에 없으면 null */
async function gapOf(db: D1Database, a: number, b: number, t: number) {
  const r = (await db.prepare('SELECT player_id, d, x, room, lane, wx, wz FROM presence WHERE player_id IN (?, ?) AND at > ?').bind(a, b, t - PRESENCE_LIVE_MS).all<{ player_id: number; d: number; x: number; room: string; lane: number; wx: number | null; wz: number | null }>()).results ?? []
  if (r.length < 2 || r[0].room !== r[1].room || r[0].lane !== r[1].lane) return null
  // v45 둘 다 실제 좌표가 있으면 그것으로(큰길에서 먼 땅에서는 (d, x) 거리가 크게 틀린다)
  if (r[0].wx != null && r[0].wz != null && r[1].wx != null && r[1].wz != null) return Math.hypot(r[0].wx - r[1].wx, r[0].wz - r[1].wz)
  return Math.hypot(r[0].d - r[1].d, r[0].x - r[1].x)
}
const SOCIAL_PER_MIN = 30
const GREET_CREDIT_PER_DAY = 5
app.post('/social', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const kind = typeof b?.kind === 'string' && SOCIAL_KINDS.has(b.kind) ? b.kind : null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  if (!b || !kind) return c.json({ ok: false, error: 'bad_input' }, 400)
  const to = await pidOfTag(db, b.to, t)
  if (!to || to === pid) return c.json({ ok: false, error: 'gone' }, 404)
  // 손님은 인연 목록에 보일 이름을 함께 보낼 수 있다
  const alias = cleanAlias(b.name)
  if (alias) await db.prepare('UPDATE players SET alias = ? WHERE id = ? AND world_sub IS NULL').bind(alias, pid).run()
  if (await blockedEither(db, pid, to)) return c.json({ ok: true, quiet: true })   // 차단된 사이: 조용히 보내지 않음
  const sent = await db.prepare('SELECT COUNT(*) AS n FROM social_msgs WHERE from_pid = ? AND at > ?').bind(pid, t - 60e3).first<{ n: number }>()
  if ((sent?.n ?? 0) >= SOCIAL_PER_MIN) return c.json({ ok: false, error: 'slow_down' }, 429)
  const meRow = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(pid).first<any>()
  const myTag = (await db.prepare('SELECT tag FROM presence WHERE player_id = ?').bind(pid).first<{ tag: string }>())?.tag
  if (!myTag) return c.json({ ok: false, error: 'not_here' }, 409)
  const [a, bb] = pair(pid, to)
  const send = (k: string, v: string | null = null) => db.prepare('INSERT INTO social_msgs (to_pid, from_pid, from_tag, from_name, kind, v, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(to, pid, myTag, displayName(meRow), k, v, t)
  if (kind === 'greet') {
    // 서로 합장(15초 안)했을 때만, 같은 사람과는 하루 한 번, 하루 5번까지 크레딧 1
    const bows = await db.prepare('SELECT player_id, bow_at FROM presence WHERE player_id IN (?, ?)').bind(pid, to).all<{ player_id: number; bow_at: number }>()
    const ok = (bows.results ?? []).length === 2 && (bows.results ?? []).every(r => t - r.bow_at < 20000)
    if (!ok) return c.json({ ok: true, credit: 0 })
    const day = kstDay(t), ref = `greet:${pid}:${to}:${day}`
    const n = await db.prepare("SELECT COUNT(*) AS n FROM credit_ledger WHERE player_id = ? AND reason = 'greet' AND at > ?").bind(pid, Date.parse(day + 'T00:00:00+09:00')).first<{ n: number }>()
    if ((n?.n ?? 0) >= GREET_CREDIT_PER_DAY || await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(ref).first()) return c.json({ ok: true, credit: 0, me: await me(db, pid) })
    await db.batch([
      db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, 1, ?, ?)').bind(ref, pid, 'greet', t),
      db.prepare('UPDATE players SET credits = credits + 1 WHERE id = ?').bind(pid),
    ])
    return c.json({ ok: true, credit: 1, me: await me(db, pid) })
  }
  if (kind === 'bond_req') {
    if (await db.prepare('SELECT 1 FROM bonds WHERE a = ? AND b = ?').bind(a, bb).first()) return c.json({ ok: true, already: true })
    await db.batch([db.prepare("DELETE FROM social_msgs WHERE from_pid = ? AND to_pid = ? AND kind IN ('bond_req', 'bond_seen')").bind(pid, to), send('bond_req')])
    return c.json({ ok: true })
  }
  if (kind === 'bond_ok') {
    // 상대가 먼저 인연을 청했을 때만(10분 안) 맺어진다
    const req = await db.prepare("SELECT id FROM social_msgs WHERE from_pid = ? AND to_pid = ? AND kind IN ('bond_req', 'bond_seen') AND at > ?").bind(to, pid, t - 10 * 60e3).first<{ id: number }>()
    if (!req) return c.json({ ok: false, error: 'no_request' }, 409)
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO bonds (a, b, since, last_at) VALUES (?, ?, ?, ?)').bind(a, bb, t, t),
      db.prepare("DELETE FROM social_msgs WHERE kind IN ('bond_req', 'bond_seen') AND ((from_pid = ? AND to_pid = ?) OR (from_pid = ? AND to_pid = ?))").bind(to, pid, pid, to),
      send('bond_ok'),
    ])
    const bond = await db.prepare('SELECT id FROM bonds WHERE a = ? AND b = ?').bind(a, bb).first<{ id: number }>()
    return c.json({ ok: true, bond: bond?.id ?? null })
  }
  // ── v35 가까이 대화 ──
  if (kind === 'talk_req') {
    const wantVoice = b.voice === true && sfuReady(c.env)
    const g = await gapOf(db, pid, to, t)
    if (g === null || g > TALK_ASK_M) return c.json({ ok: false, error: 'far' }, 409)
    await db.batch([
      // v40 처음부터 목소리로 청하면 voice = 1(받는 쪽 「좋아요」로 목소리까지 열림)
      db.prepare("INSERT OR REPLACE INTO talks (a, b, asker, state, at, last_at, voice, voice_asker) VALUES (?, ?, ?, 'ask', ?, ?, ?, ?)").bind(a, bb, pid, t, t, wantVoice ? 1 : 0, wantVoice ? pid : null),
      db.prepare("DELETE FROM social_msgs WHERE from_pid = ? AND to_pid = ? AND kind = 'talk_req'").bind(pid, to), send('talk_req', wantVoice ? 'voice' : null),
    ])
    return c.json({ ok: true, voice: wantVoice })
  }
  if (kind === 'talk_ok') {
    const r = await db.prepare("SELECT asker, at, voice FROM talks WHERE a = ? AND b = ? AND state = 'ask'").bind(a, bb).first<{ asker: number; at: number; voice: number }>()
    if (!r || r.asker !== to || t - r.at > TALK_ASK_MS) return c.json({ ok: false, error: 'no_request' }, 409)
    const g = await gapOf(db, pid, to, t)
    if (g === null || g > TALK_KEEP_M) return c.json({ ok: false, error: 'far' }, 409)
    // v40 목소리로 청한 것을 받으면(받는 쪽이 「글로만」을 고르지 않았으면) 목소리도 바로 열린다
    const voice = r.voice === 1 && b.voice !== false && sfuReady(c.env)
    if (voice) await voiceOnly(db, a, bb)
    await db.batch([db.prepare("UPDATE talks SET state = 'on', last_at = ?, voice = ? WHERE a = ? AND b = ?").bind(t, voice ? 2 : 0, a, bb), send('talk_ok', voice ? 'voice' : null)])
    return c.json({ ok: true, voice })
  }
  if (kind === 'talk') {
    const on = await db.prepare("SELECT 1 FROM talks WHERE a = ? AND b = ? AND state = 'on'").bind(a, bb).first()
    if (!on) return c.json({ ok: false, error: 'no_talk' }, 409)
    const g = await gapOf(db, pid, to, t)
    if (g === null || g > TALK_KEEP_M) return c.json({ ok: false, error: 'far' }, 409)
    // 정형 말(번호) 또는 직접 쓴 말(나쁜 말·개인 정보는 🙏)
    const ph = int(b.phrase, 0, PHRASE_N - 1)
    const v = ph !== null ? `p:${ph}` : (() => { const ct = cleanTalk(b.text); return ct.text ? `t:${ct.text}` : null })()
    if (!v) return c.json({ ok: false, error: 'bad_input' }, 400)
    await db.batch([db.prepare('UPDATE talks SET last_at = ? WHERE a = ? AND b = ?').bind(t, a, bb), send('talk', v)])
    return c.json({ ok: true, v })
  }
  // ── v40 목소리로 이야기하기(이야기가 열린 둘 사이에서만) ──
  if (kind === 'voice_req') {
    if (!sfuReady(c.env)) return c.json({ ok: false, error: 'voice_off' }, 503)
    const on = await db.prepare("SELECT voice FROM talks WHERE a = ? AND b = ? AND state = 'on'").bind(a, bb).first<{ voice: number }>()
    if (!on) return c.json({ ok: false, error: 'no_talk' }, 409)
    if (on.voice === 2) return c.json({ ok: true, voice: true })
    await db.batch([
      db.prepare('UPDATE talks SET voice = 1, voice_asker = ?, last_at = ? WHERE a = ? AND b = ?').bind(pid, t, a, bb),
      db.prepare("DELETE FROM social_msgs WHERE from_pid = ? AND to_pid = ? AND kind = 'voice_req'").bind(pid, to), send('voice_req'),
    ])
    return c.json({ ok: true })
  }
  if (kind === 'voice_ok') {
    const r = await db.prepare("SELECT voice, voice_asker FROM talks WHERE a = ? AND b = ? AND state = 'on'").bind(a, bb).first<{ voice: number; voice_asker: number | null }>()
    if (!r || r.voice !== 1 || r.voice_asker !== to) return c.json({ ok: false, error: 'no_request' }, 409)
    await voiceOnly(db, a, bb)
    await db.batch([db.prepare('UPDATE talks SET voice = 2, last_at = ? WHERE a = ? AND b = ?').bind(t, a, bb), send('voice_ok')])
    return c.json({ ok: true, voice: true })
  }
  if (kind === 'voice_no' || kind === 'voice_end') {
    // 둘 사이에 이야기가 없으면 아무것도 하지 않는다(남의 음성을 끊거나 소식함을 채우지 못하게)
    const on = await db.prepare('SELECT 1 FROM talks WHERE a = ? AND b = ?').bind(a, bb).first()
    if (!on) return c.json({ ok: true })
    await db.prepare('UPDATE talks SET voice = 0, voice_asker = NULL WHERE a = ? AND b = ?').bind(a, bb).run()
    await voiceClose(db, pid, to)
  }
  if (kind === 'talk_no' || kind === 'talk_end') { await db.prepare('DELETE FROM talks WHERE a = ? AND b = ?').bind(a, bb).run(); await voiceClose(db, pid, to) }
  if (kind === 'bond_no') await db.prepare("DELETE FROM social_msgs WHERE kind IN ('bond_req', 'bond_seen') AND from_pid = ? AND to_pid = ?").bind(to, pid).run()
  await send(kind).run()
  return c.json({ ok: true })
})

/** 인연 목록 · 인연의 나무 · 차단 목록(§43) */
app.get('/bonds', async c => {
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const rows = await db.prepare(`SELECT bo.*, p.world_sub, p.nickname, p.alias, p.char_id, p.share_online,
        (SELECT at FROM presence pr WHERE pr.player_id = p.id) AS here_at, (SELECT room FROM presence pr WHERE pr.player_id = p.id) AS here_room,
        (SELECT lane FROM presence pr WHERE pr.player_id = p.id) AS here_lane
      FROM bonds bo JOIN players p ON p.id = CASE WHEN bo.a = ?1 THEN bo.b ELSE bo.a END WHERE bo.a = ?1 OR bo.b = ?1 ORDER BY bo.last_at DESC LIMIT 200`).bind(pid).all<any>()
  const mine = await db.prepare('SELECT share_online, alias, world_sub FROM players WHERE id = ?').bind(pid).first<any>()
  const learns = await db.prepare(`SELECT bl.bond_id, bl.tid FROM bond_learns bl JOIN bonds bo ON bo.id = bl.bond_id WHERE bo.a = ?1 OR bo.b = ?1`).bind(pid).all<{ bond_id: number; tid: string }>()
  const tids = new Map<number, string[]>()
  for (const l of learns.results ?? []) { const a = tids.get(l.bond_id) ?? []; a.push(l.tid); tids.set(l.bond_id, a) }
  const blocked = await db.prepare('SELECT blocked, name, at FROM blocks WHERE pid = ? ORDER BY at DESC LIMIT 100').bind(pid).all<any>()
  const bonds = (rows.results ?? []).map(r => {
    const iAmA = r.a === pid
    // 서로 「길 위에 있음 보이기」를 켰을 때만 지금 걷는 세계를 알려 준다(§43 상호 동의)
    const online = !!mine?.share_online && !!r.share_online && r.here_at && t - r.here_at < PRESENCE_LIVE_MS
    return { id: r.id, name: displayName(r) ?? '길벗', char: r.char_id ?? 'monk', since: r.since, walkS: r.walk_s, learns: r.learns, meditates: r.meditates, helps: r.helps,
      giftsOut: iAmA ? r.gifts_ab : r.gifts_ba, giftsIn: iAmA ? r.gifts_ba : r.gifts_ab, tids: tids.get(r.id) ?? [],
      online: online ? (String(r.here_room).startsWith('w') ? +String(r.here_room).slice(1) : 0) : null,
      lane: online && r.here_lane ? r.here_lane : null, laneName: online && r.here_lane ? laneName(r.here_lane) : null }
  })
  return c.json({ ok: true, share: !!mine?.share_online, alias: mine?.world_sub ? null : mine?.alias ?? null, bonds,
    blocked: (blocked.results ?? []).map(r => ({ id: r.blocked, name: r.name ?? '길벗', at: r.at })) })
})
app.post('/bonds/:id/end', async c => {
  const db = c.env.DB!, pid = c.get('pid'), id = int(+c.req.param('id'), 1, 1e12)
  if (!id) return c.json({ ok: false, error: 'bad_input' }, 400)
  const r = await db.prepare('DELETE FROM bonds WHERE id = ? AND (a = ? OR b = ?)').bind(id, pid, pid).run()
  if (r.meta.changes) await db.prepare('DELETE FROM bond_learns WHERE bond_id = ?').bind(id).run()
  return c.json({ ok: true, ended: !!r.meta.changes })
})
/** 차단: 길에서 보이던 사람(tag) 또는 인연(bond). 인연도 함께 풀린다 */
app.post('/block', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  let other: number | null = null
  if (b?.tag) other = await pidOfTag(db, b.tag, t)
  else if (b?.bond) { const r = await db.prepare('SELECT a, b FROM bonds WHERE id = ? AND (a = ? OR b = ?)').bind(int(b.bond, 1, 1e12) ?? 0, pid, pid).first<any>(); if (r) other = r.a === pid ? r.b : r.a }
  if (!other || other === pid) return c.json({ ok: false, error: 'gone' }, 404)
  const o = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(other).first<any>()
  const [a, bb] = pair(pid, other)
  const bond = await db.prepare('SELECT id FROM bonds WHERE a = ? AND b = ?').bind(a, bb).first<{ id: number }>()
  await db.batch([
    db.prepare('INSERT OR REPLACE INTO blocks (pid, blocked, name, at) VALUES (?, ?, ?, ?)').bind(pid, other, displayName(o) ?? '길벗', t),
    db.prepare('DELETE FROM bonds WHERE a = ? AND b = ?').bind(a, bb),
    db.prepare('DELETE FROM bond_learns WHERE bond_id = ?').bind(bond?.id ?? 0),
    db.prepare('DELETE FROM social_msgs WHERE (from_pid = ? AND to_pid = ?) OR (from_pid = ? AND to_pid = ?)').bind(pid, other, other, pid),
    db.prepare('DELETE FROM talks WHERE a = ? AND b = ?').bind(a, bb),
    db.prepare('DELETE FROM voice_members WHERE pid IN (?, ?) AND room = ?').bind(pid, other, pairRoom(pid, other)),
  ])
  return c.json({ ok: true })
})
/** v35 신고: 길에서 보이던 사람(tag)과 그 사람이 한 말. 관리자가 살펴본다 */
// ── v40 목소리 중계(함께성장 일상토크와 같은 Cloudflare Realtime SFU) ──
app.get('/voice', c => c.json({ ok: true, ready: sfuReady(c.env) }))
app.post('/voice', async c => {
  const b = await c.req.json().catch(() => null)
  try {
    // 화면이 보낸 이야기 상대(임시 번호)로 방을 정한다
    const partner = b && typeof b === 'object' && 'with' in b ? await pidOfTag(c.env.DB!, (b as any).with, now()) : null
    const r = await handleVoice(c.env, c.env.DB!, c.get('pid'), b, partner)
    return c.json(r.body, r.status as 200)
  } catch { return c.json({ ok: false, error: 'sfu' }, 502) }
})

app.post('/talk/report', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const other = await pidOfTag(db, b?.tag, t)
  if (!other || other === pid) return c.json({ ok: false, error: 'gone' }, 404)
  const n = await db.prepare('SELECT COUNT(*) AS n FROM talk_reports WHERE pid = ? AND at > ?').bind(pid, t - 3600e3).first<{ n: number }>()
  if ((n?.n ?? 0) >= 10) return c.json({ ok: false, error: 'slow_down' }, 429)
  const text = typeof b?.text === 'string' ? b.text.normalize('NFC').slice(0, 120) : null
  await db.prepare('INSERT INTO talk_reports (pid, other, text, at) VALUES (?, ?, ?, ?)').bind(pid, other, text, t).run()
  return c.json({ ok: true })
})
app.post('/unblock', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  await c.env.DB!.prepare('DELETE FROM blocks WHERE pid = ? AND blocked = ?').bind(c.get('pid'), int(b?.id, 1, 1e12) ?? 0).run()
  return c.json({ ok: true })
})
/** 내 이름(손님) · 인연에게 길 위에 있음 보이기 */
app.post('/share', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid')
  if (typeof b?.on === 'boolean') await db.prepare('UPDATE players SET share_online = ? WHERE id = ?').bind(b.on ? 1 : 0, pid).run()
  const alias = cleanAlias(b?.name)
  if (alias) await db.prepare('UPDATE players SET alias = ? WHERE id = ? AND world_sub IS NULL').bind(alias, pid).run()
  return c.json({ ok: true })
})
/** 인연과 함께한 일: 함께 걸은 시간·함께 공부·함께 명상·서로 도움(인연의 나무가 자란다). 인연이 아니면 아무것도 적지 않는다 */
const BOND_EVENTS = new Set(['walk', 'learn', 'meditate', 'help'])
app.post('/bond/event', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const kind = typeof b?.kind === 'string' && BOND_EVENTS.has(b.kind) ? b.kind : null
  const other = kind ? await pidOfTag(db, b!.tag, t) : null
  if (!kind || !other) return c.json({ ok: false, error: 'bad_input' }, 400)
  const [a, bb] = pair(pid, other)
  const bond = await db.prepare('SELECT id, last_at FROM bonds WHERE a = ? AND b = ?').bind(a, bb).first<{ id: number; last_at: number }>()
  if (!bond) return c.json({ ok: true, bond: false })
  if (kind === 'walk') {
    // 한 번에 2분까지(기기가 30초쯤마다 보냄). 둘 다 보내므로 반으로 나눠 더한다
    const s = int(b!.n, 0, 120) ?? 0
    await db.prepare('UPDATE bonds SET walk_s = walk_s + ?, last_at = ? WHERE id = ?').bind(Math.round(s / 2), t, bond.id).run()
  } else if (kind === 'learn') {
    const tid = typeof b!.t === 'string' && /^T\d{2,3}$/.test(b!.t) ? b!.t : null
    if (!tid) return c.json({ ok: false, error: 'bad_input' }, 400)
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO bond_learns (bond_id, tid, at) VALUES (?, ?, ?)').bind(bond.id, tid, t),
      db.prepare('UPDATE bonds SET learns = (SELECT COUNT(*) FROM bond_learns WHERE bond_id = ?1), last_at = ? WHERE id = ?1').bind(bond.id, t),
    ])
  } else {
    // 함께 명상·서로 도움: 같은 인연은 10분에 한 번
    const col = kind === 'meditate' ? 'meditates' : 'helps'
    const ref = `bond:${bond.id}:${kind}:${Math.floor(t / 600e3)}`
    if (await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(ref).first()) return c.json({ ok: true, bond: true, dup: true })
    await db.batch([
      db.prepare(`UPDATE bonds SET ${col} = ${col} + 1, last_at = ? WHERE id = ?`).bind(t, bond.id),
      db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, 0, ?, ?)').bind(ref, pid, 'bond_' + kind, t),
    ])
  }
  return c.json({ ok: true, bond: true })
})

// ── 나만의 정원(§44): 놓은 것은 서버에, 무엇을 심을 수 있는지는 기기가 여정 기록으로 센다(꾸미기일 뿐 크레딧과 무관) ──
export const GARDEN = { W: 8, H: 8, MAX: 64, KINDS: ['lotus', 'tree', 'pine', 'flower', 'lantern', 'pond', 'pavilion', 'pagoda', 'petal', 'stone', 'bench', 'bamboo'] }
const GIFT_PER_DAY = 3
function cleanGarden(v: unknown) {
  if (!Array.isArray(v)) return null
  const out: { k: string; x: number; y: number; t?: string }[] = [], used = new Set<string>()
  for (const it of v.slice(0, GARDEN.MAX)) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    // 칸 밖은 끝으로 당기지 않고 버린다
    const inGrid = (v: unknown, n: number) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n ? v : null
    const x = inGrid(o.x, GARDEN.W), y = inGrid(o.y, GARDEN.H)
    if (typeof o.k !== 'string' || !GARDEN.KINDS.includes(o.k) || x === null || y === null || used.has(`${x},${y}`)) continue
    used.add(`${x},${y}`)
    out.push({ k: o.k, x, y, ...(o.k === 'petal' && typeof o.t === 'string' && /^T\d{2,3}$/.test(o.t) ? { t: o.t } : {}) })
  }
  return out
}
app.get('/garden', async c => {
  const db = c.env.DB!, pid = c.get('pid')
  const g = await db.prepare('SELECT items FROM gardens WHERE pid = ?').bind(pid).first<{ items: string }>()
  const gifts = await db.prepare('SELECT id, from_name, kind, at FROM garden_gifts WHERE to_pid = ? AND claimed = 0 ORDER BY id LIMIT 30').bind(pid).all<any>()
  const got = await db.prepare('SELECT COUNT(*) AS n FROM garden_gifts WHERE to_pid = ?').bind(pid).first<{ n: number }>()
  return c.json({ ok: true, items: g ? JSON.parse(g.items) : null, gifts: (gifts.results ?? []).map(r => ({ id: r.id, name: r.from_name ?? '길벗', kind: r.kind, at: r.at })), giftsAll: got?.n ?? 0 })
})
app.post('/garden', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const items = cleanGarden(b?.items)
  if (!items) return c.json({ ok: false, error: 'bad_input' }, 400)
  await c.env.DB!.prepare('INSERT INTO gardens (pid, items, updated_at) VALUES (?, ?, ?) ON CONFLICT(pid) DO UPDATE SET items = excluded.items, updated_at = excluded.updated_at').bind(c.get('pid'), JSON.stringify(items), now()).run()
  return c.json({ ok: true, n: items.length })
})
/** 받은 꽃 선물을 주머니에 넣기 */
app.post('/garden/claim', async c => {
  const db = c.env.DB!, pid = c.get('pid')
  const r = await db.prepare('SELECT id, kind FROM garden_gifts WHERE to_pid = ? AND claimed = 0 LIMIT 30').bind(pid).all<{ id: number; kind: string }>()
  const ids = (r.results ?? []).map(x => x.id)
  if (ids.length) await db.prepare(`UPDATE garden_gifts SET claimed = 1 WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).run()
  return c.json({ ok: true, claimed: (r.results ?? []).map(x => x.kind) })
})
/** 인연에게 꽃 선물(같은 인연에게 하루 3번까지) */
app.post('/garden/gift', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  // 인연 번호(인연의 나무) 또는 길에서 만난 사람의 임시 번호(인연 창)
  let bond: any = null
  if (b?.tag) { const o = await pidOfTag(db, b.tag, t); if (o) { const [x, y] = pair(pid, o); bond = await db.prepare('SELECT * FROM bonds WHERE a = ? AND b = ?').bind(x, y).first<any>() } }
  else bond = await db.prepare('SELECT * FROM bonds WHERE id = ? AND (a = ? OR b = ?)').bind(int(b?.bond, 1, 1e12) ?? 0, pid, pid).first<any>()
  const kind = b?.kind === 'lotus' ? 'lotus' : 'flower'
  if (!bond) return c.json({ ok: false, error: 'not_bond' }, 403)
  const other = bond.a === pid ? bond.b : bond.a
  if (await blockedEither(db, pid, other)) return c.json({ ok: false, error: 'not_bond' }, 403)
  const n = await db.prepare('SELECT COUNT(*) AS n FROM garden_gifts WHERE from_pid = ? AND to_pid = ? AND at > ?').bind(pid, other, Date.parse(kstDay(t) + 'T00:00:00+09:00')).first<{ n: number }>()
  if ((n?.n ?? 0) >= GIFT_PER_DAY) return c.json({ ok: false, error: 'too_many' }, 429)
  const meRow = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(pid).first<any>()
  await db.batch([
    db.prepare('INSERT INTO garden_gifts (to_pid, from_pid, from_name, kind, at) VALUES (?, ?, ?, ?, ?)').bind(other, pid, displayName(meRow) ?? '길벗', kind, t),
    db.prepare(`UPDATE bonds SET ${bond.a === pid ? 'gifts_ab = gifts_ab' : 'gifts_ba = gifts_ba'} + 1, last_at = ? WHERE id = ?`).bind(t, bond.id),
  ])
  return c.json({ ok: true })
})
/** 인연의 정원 들르기(인연끼리만) */
app.get('/garden/of/:bond', async c => {
  const db = c.env.DB!, pid = c.get('pid')
  const bond = await db.prepare('SELECT a, b FROM bonds WHERE id = ? AND (a = ? OR b = ?)').bind(int(+c.req.param('bond'), 1, 1e12) ?? 0, pid, pid).first<any>()
  if (!bond) return c.json({ ok: false, error: 'not_bond' }, 403)
  const other = bond.a === pid ? bond.b : bond.a
  const g = await db.prepare('SELECT items FROM gardens WHERE pid = ?').bind(other).first<{ items: string }>()
  const o = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(other).first<any>()
  return c.json({ ok: true, name: displayName(o) ?? '길벗', items: g ? JSON.parse(g.items) : [] })
})

// ── 오늘의 수행: 세 가지를 마치면 하루 한 번 크레딧 2(이어 오지 않았다고 잃는 것은 없음) ──
const DAILY_CREDIT = 2
app.post('/daily', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now(), day = kstDay(t)
  const done = Array.isArray(b?.done) ? (b!.done as unknown[]).filter(x => typeof x === 'string' && /^[a-z_]{2,20}$/.test(x)) : []
  if (b?.day !== day || new Set(done).size < 3) return c.json({ ok: false, error: 'bad_input' }, 400)
  const ref = `daily:${pid}:${day}`
  if (await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(ref).first()) return c.json({ ok: true, dup: true, credit: 0, me: await me(db, pid) })
  await db.batch([
    db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind(ref, pid, DAILY_CREDIT, 'daily:' + done.slice(0, 3).join(','), t),
    db.prepare('UPDATE players SET credits = credits + ? WHERE id = ?').bind(DAILY_CREDIT, pid),
  ])
  return c.json({ ok: true, credit: DAILY_CREDIT, me: await me(db, pid) })
})

// ── 기록 경주(혼자 달리기): 출발·도착 모두 서버 시각. 정답은 서버가 확인. 이번 주(월요일, 한국 시각) 순위 ──
export const RECORD = { MIN_MS: 25000, LIMIT_MS: 15 * 60e3, PER_DAY: 60 }
export function weekKey(t: number) { const k = new Date(t + 9 * 3600e3); const dow = (k.getUTCDay() + 6) % 7; k.setUTCDate(k.getUTCDate() - dow); return k.toISOString().slice(0, 10) }
async function board(db: D1Database, world: number, week: string, pid: number) {
  const top = await db.prepare(`SELECT player_id, name, MIN(ms) AS ms FROM records WHERE world = ? AND week = ? AND ms IS NOT NULL AND flags = 0 GROUP BY player_id ORDER BY ms LIMIT 10`).bind(world, week).all<any>()
  const best = await db.prepare('SELECT MIN(ms) AS ms FROM records WHERE world = ? AND week = ? AND player_id = ? AND ms IS NOT NULL AND flags = 0').bind(world, week, pid).first<{ ms: number | null }>()
  const rank = best?.ms != null ? await db.prepare('SELECT COUNT(*) AS n FROM (SELECT player_id, MIN(ms) AS m FROM records WHERE world = ? AND week = ? AND ms IS NOT NULL AND flags = 0 GROUP BY player_id) WHERE m < ?').bind(world, week, best.ms).first<{ n: number }>() : null
  const all = await db.prepare('SELECT MIN(ms) AS ms FROM records WHERE world = ? AND player_id = ? AND ms IS NOT NULL AND flags = 0').bind(world, pid).first<{ ms: number | null }>()
  return { week, world, top: (top.results ?? []).map(r => ({ name: r.name ?? '수행자', ms: r.ms, me: r.player_id === pid })), best: best?.ms ?? null, rank: rank ? rank.n + 1 : null, allBest: all?.ms ?? null }
}
app.post('/record/start', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now(), world = int(b?.world, 1, 10) ?? 1
  const n = await db.prepare('SELECT COUNT(*) AS n FROM records WHERE player_id = ? AND at > ?').bind(pid, t - 24 * 3600e3).first<{ n: number }>()
  if ((n?.n ?? 0) >= RECORD.PER_DAY) return c.json({ ok: false, error: 'too_many' }, 429)
  const p = await db.prepare('SELECT world_sub, nickname, alias FROM players WHERE id = ?').bind(pid).first<any>()
  const id = 'r' + newTag() + newTag()
  // 3초 세기 뒤 출발(기기와 같은 값)
  const startAt = t + 3000
  await db.prepare('INSERT INTO records (id, player_id, world, week, start_at, name, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, pid, world, weekKey(startAt), startAt, displayName(p) ?? (cleanAlias(b?.name) || '수행자'), t).run()
  return c.json({ ok: true, id, startAt, now: t })
})
app.post('/record/finish', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const r = typeof b?.id === 'string' ? await db.prepare('SELECT * FROM records WHERE id = ? AND player_id = ?').bind(b.id, pid).first<any>() : null
  if (!r) return c.json({ ok: false, error: 'not_found' }, 404)
  if (r.ms != null) return c.json({ ok: true, dup: true, ms: r.ms, flagged: r.flags > 0, board: await board(db, r.world, r.week, pid) })
  const q = typeof b!.qid === 'string' ? QUESTIONS.get(b!.qid) : undefined
  if (!q || !rightPick(q, b!.order, b!.pick)) return c.json({ ok: false, error: 'wrong' }, 400)
  const ms = t - r.start_at
  if (ms > RECORD.LIMIT_MS) return c.json({ ok: false, error: 'too_late' }, 409)
  // 너무 빠른 기록(걸어서 114m 와 물음을 25초 안에)은 순위에 넣지 않는다
  const flags = ms < RECORD.MIN_MS ? 1 : 0
  await db.prepare('UPDATE records SET ms = ?, flags = ? WHERE id = ?').bind(ms, flags, r.id).run()
  return c.json({ ok: true, ms, flagged: flags > 0, board: await board(db, r.world, r.week, pid) })
})
app.get('/records', async c => {
  const db = c.env.DB!, t = now()
  return c.json({ ok: true, board: await board(db, int(+(c.req.query('world') ?? 1), 1, 10) ?? 1, weekKey(t), c.get('pid')) })
})

// ── 공동 경주대회: 매일 정해진 시간(한국 시각 12:30~13:00, 21:00~21:30)에 열림. 3분마다 출발 조(최대 8명), 방장 없이 정해진 시각에 함께 출발 ──
export const TOUR = { SLOTS: [[12 * 60 + 30, 30], [21 * 60, 30]] as [number, number][], HEAT_MIN: 3, JOIN_BEFORE_MS: 10000 }
export function tourAt(t: number, force = false) {
  const k = new Date(t + 9 * 3600e3), day = k.toISOString().slice(0, 10), mins = k.getUTCHours() * 60 + k.getUTCMinutes()
  const d0 = Date.parse(day + 'T00:00:00+09:00'), dayN = Math.floor(d0 / 86400e3)
  const mk = (dd: number, i: number) => { const [m, len] = TOUR.SLOTS[i]; const open = dd + m * 60e3; const dn = Math.floor(dd / 86400e3); return { id: `${new Date(dd + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')}${i}`, world: (dn * 2 + i) % 3 + 1, openAt: open, closeAt: open + len * 60e3 } }
  let cur = null, next = null
  for (let i = 0; i < TOUR.SLOTS.length; i++) {
    const s = mk(d0, i)
    if (t >= s.openAt && t < s.closeAt) cur = s
    if (!next && s.openAt > t) next = s
  }
  if (!next) next = mk(d0 + 86400e3, 0)
  void mins; void dayN
  // 관리자 시험 열기: 3분 눈금에 맞춰 열린 것으로(같은 3분 안에 들어온 사람은 같은 조)
  if (force && !cur) { const open = Math.floor(t / 180e3) * 180e3; cur = { id: 'test' + day.replace(/-/g, ''), world: 1, openAt: open, closeAt: open + 30 * 60e3 } }
  return { cur, next }
}
/** 다음 출발 시각(대회 시작부터 3분마다, 지금부터 최소 JOIN_BEFORE_MS 뒤) */
function nextHeat(tour: { openAt: number; closeAt: number }, t: number) {
  const step = TOUR.HEAT_MIN * 60e3
  let at = tour.openAt + Math.ceil((t + TOUR.JOIN_BEFORE_MS + 20000 - tour.openAt) / step) * step
  if (at < tour.openAt + step) at = tour.openAt + step
  return at < tour.closeAt + step ? at : null
}
app.get('/tour', async c => {
  const t = now(), tr = tourAt(t, c.req.query('force') === '1' && !!c.env.ADMIN_KEY && sameStr(c.req.header('x-admin-key') || '', c.env.ADMIN_KEY))
  return c.json({ ok: true, now: t, cur: tr.cur, next: tr.next, heatAt: tr.cur ? nextHeat(tr.cur, t) : null })
})
app.post('/tour/join', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now()
  const tour = tourAt(t, b?.force === true && !!c.env.ADMIN_KEY && sameStr(c.req.header('x-admin-key') || '', c.env.ADMIN_KEY)).cur
  if (!tour) return c.json({ ok: false, error: 'tour_closed' }, 409)
  // 이 대회에서 아직 달리는(또는 기다리는) 조가 있으면 그리로
  const have = await db.prepare(`SELECT r.code FROM races r JOIN race_players p ON p.code = r.code WHERE r.tour = ? AND p.player_id = ? AND p.left_at IS NULL AND p.finish_ms IS NULL AND r.state != 'done' ORDER BY r.created_at DESC LIMIT 1`).bind(tour.id, pid).first<{ code: string }>()
  if (have) { const r = await tourKick(db, (await raceRow(db, have.code))!, t); return c.json(await raceView(db, r, pid, t)) }
  const heat = nextHeat(tour, t)
  if (!heat) return c.json({ ok: false, error: 'tour_closed' }, 409)
  let room = await db.prepare(`SELECT r.code FROM races r WHERE r.tour = ? AND r.state = 'lobby' AND r.plan_at = ?
      AND (SELECT COUNT(*) FROM race_players p WHERE p.code = r.code AND p.left_at IS NULL) < ? ORDER BY r.created_at LIMIT 1`).bind(tour.id, heat, RACE.MAX).first<{ code: string }>()
  if (!room) {
    let code = newCode()
    for (let i = 0; i < 4 && await raceRow(db, code); i++) code = newCode()
    await db.prepare("INSERT INTO races (code, host_id, world, state, created_at, tour, plan_at) VALUES (?, 0, ?, 'lobby', ?, ?, ?)").bind(code, tour.world, t, tour.id, heat).run()
    room = { code }
  }
  const r = (await raceRow(db, room.code))!
  const err = await joinRace(db, r, pid, b, t)
  if (err) return c.json({ ok: false, error: err }, 409)
  return c.json(await raceView(db, r, pid, t))
})
/** 대회 전체 순위(모든 조의 도착 기록 중 사람마다 가장 빠른 것) */
app.get('/tour/board', async c => {
  const db = c.env.DB!, pid = c.get('pid'), id = c.req.query('id') || ''
  if (!/^(\d{9}|test\d{8})$/.test(id)) return c.json({ ok: false, error: 'bad_input' }, 400)
  const rows = await db.prepare(`SELECT p.player_id, p.name, MIN(p.finish_ms) AS ms FROM race_players p JOIN races r ON r.code = p.code
      WHERE r.tour = ? AND p.finish_ms IS NOT NULL AND p.flags < 3 GROUP BY p.player_id ORDER BY ms LIMIT 50`).bind(id).all<any>()
  const list = (rows.results ?? []).map((r, i) => ({ rank: i + 1, name: r.name, ms: r.ms, me: r.player_id === pid }))
  const n = await db.prepare('SELECT COUNT(DISTINCT p.player_id) AS n FROM race_players p JOIN races r ON r.code = p.code WHERE r.tour = ?').bind(id).first<{ n: number }>()
  return c.json({ ok: true, id, list: list.slice(0, 20), mine: list.find(x => x.me) ?? null, n: n?.n ?? 0 })
})

// ── 공동 지혜의 문(§42): 세 수행자가 불교·명상·뇌과학 물음을 하나씩. 서버가 정답을 확인하고 하루 한 번 크레딧 3 ──
const COOP_CREDIT = 3
app.post('/coop', async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null
  const db = c.env.DB!, pid = c.get('pid'), t = now(), day = kstDay(t)
  const q = typeof b?.qid === 'string' ? QUESTIONS.get(b.qid) : undefined
  const seed = typeof b?.seed === 'string' && /^[0-9a-f]{8}$/.test(b.seed) ? b.seed : null
  if (!b || !q || !seed || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id)) return c.json({ ok: false, error: 'bad_input' }, 400)
  if (!rightPick(q, b.order, b.pick)) return c.json({ ok: false, error: 'wrong' }, 400)
  if (await db.prepare('SELECT 1 FROM coop_log WHERE id = ?').bind(b.id).first()) return c.json({ ok: true, dup: true, me: await me(db, pid) })
  const mates = int(b.mates, 0, 7) ?? 0
  const ref = `coop:${pid}:${day}`
  const credit = mates >= 2 && b.all === true && !(await db.prepare('SELECT 1 FROM credit_ledger WHERE ref = ?').bind(ref).first()) ? COOP_CREDIT : 0
  const stmts = [db.prepare('INSERT INTO coop_log (id, player_id, seed, field, qid, mates, credit, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(b.id, pid, seed, q.field, q.id, mates, credit, t)]
  if (credit) stmts.push(
    db.prepare('INSERT INTO credit_ledger (ref, player_id, amount, reason, at) VALUES (?, ?, ?, ?, ?)').bind(ref, pid, credit, 'coop', t),
    db.prepare('UPDATE players SET credits = credits + ? WHERE id = ?').bind(credit, pid))
  await db.batch(stmts)
  // v34 여정을 마친 세계의 다음 세계를 서버에도 열어 둔다(0007 전이면 조용히 넘어감)
  if (hw) await db.prepare('UPDATE players SET world_open = MAX(world_open, ?) WHERE id = ?').bind(Math.min(10, hw + 1), pid).run().catch(() => null)
  return c.json({ ok: true, credit, me: await me(db, pid) })
})

// ── 크레딧 연동(원브레인월드): 관리자가 눌러 보낸다. WORLD_CREDIT_URL·WORLD_CREDIT_SECRET 이 없으면 꺼져 있음 ──
//   회원 장부 중 아직 안 보낸 +크레딧을 사람마다 묶어 보내고, 받았다고 하면 world_sent = 1. 하루 한 사람 50 까지
export const WORLD_SYNC = { DAILY_MAX: 50, BATCH: 200 }
async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)))].map(x => x.toString(16).padStart(2, '0')).join('')
}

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

// v32 크레딧 연동: 원브레인월드로 보내기(관리자). 끈 상태면 503 world_sync_off
app.post('/admin/world-sync', async c => {
  const url = c.env.WORLD_CREDIT_URL, secret = c.env.WORLD_CREDIT_SECRET
  if (!url || !secret || secret.length < 32 || !/^https:\/\//.test(url)) return c.json({ ok: false, error: 'world_sync_off' }, 503)
  const db = c.env.DB!, t = now(), day0 = Date.parse(kstDay(t) + 'T00:00:00+09:00')
  const rows = await db.prepare(`SELECT l.ref, l.amount, l.player_id, p.world_sub FROM credit_ledger l JOIN players p ON p.id = l.player_id
      WHERE l.world_sent = 0 AND l.amount > 0 AND p.world_sub IS NOT NULL ORDER BY l.at LIMIT ?`).bind(WORLD_SYNC.BATCH).all<any>()
  const per = new Map<string, { sub: string; amount: number; refs: string[] }>()
  for (const r of rows.results ?? []) {
    const sentToday = await db.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM credit_ledger WHERE player_id = ? AND world_sent = 1 AND at > ?').bind(r.player_id, day0).first<{ s: number }>()
    const cur = per.get(r.world_sub) ?? { sub: r.world_sub as string, amount: 0, refs: [] as string[] }
    if ((sentToday?.s ?? 0) + cur.amount + r.amount > WORLD_SYNC.DAILY_MAX) continue
    cur.amount += r.amount; cur.refs.push(r.ref); per.set(r.world_sub, cur)
  }
  const items = [...per.values()]
  if (!items.length) return c.json({ ok: true, sent: 0 })
  const body = JSON.stringify({ source: 'gate-of-wisdom', ts: t, items: items.map(i => ({ sub: i.sub, amount: i.amount, refs: i.refs })) })
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-gate-signature': await hmacHex(secret, body) }, body }).catch(() => null)
  if (!r || !r.ok) return c.json({ ok: false, error: 'world_rejected', status: r?.status ?? 0 }, 502)
  const refs = items.flatMap(i => i.refs)
  for (let i = 0; i < refs.length; i += 50) { const part = refs.slice(i, i + 50); await db.prepare(`UPDATE credit_ledger SET world_sent = 1 WHERE ref IN (${part.map(() => '?').join(',')})`).bind(...part).run() }
  return c.json({ ok: true, sent: refs.length, people: items.length })
})

app.notFound(c => c.json({ ok: false, error: 'not_found' }, 404))
app.onError((_e, c) => c.json({ ok: false, error: 'server_error' }, 500))

export const onRequest = handle(app)
