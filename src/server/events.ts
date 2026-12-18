import type { Context } from 'hono'
import type { Env, AuthUser } from './auth'

/**
 * Client event log: why a game ended, errors on the phone, re-entry screens.
 * Only for finding bugs from player reports. No personal data beyond the user id.
 * The table is created on first use, so deploying needs no manual DB step.
 */
const GAMES = /^(blockflow|stroop|memory|bubble|hidden|portal|meditation)$/
const KINDS = /^(gameover|error|gate|exit|stuck)$/
const DAY_CAP = 200 // per user per day
const MAX_DETAIL = 2000
let ready = false

async function ensureTable(db: D1Database) {
  if (ready) return
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS client_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER,
      created_at INTEGER NOT NULL, game TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT)`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_client_events_time ON client_events(created_at)'),
  ])
  ready = true
}

export async function logClientEvent(c: Context<Env>, user: AuthUser | null) {
  const body = await c.req.json().catch(() => null) as { game?: unknown; kind?: unknown; detail?: unknown } | null
  const game = typeof body?.game === 'string' ? body.game : ''
  const kind = typeof body?.kind === 'string' ? body.kind : ''
  if (!GAMES.test(game) || !KINDS.test(kind)) return c.json({ error: 'invalid_event' }, 400)
  let detail = ''
  try { detail = JSON.stringify(body?.detail ?? null).slice(0, MAX_DETAIL) } catch { detail = '' }
  const db = c.env.DB
  const now = Date.now()
  try {
    await ensureTable(db)
    if (user) {
      const n = await db.prepare('SELECT COUNT(*) AS n FROM client_events WHERE user_id=? AND created_at>?')
        .bind(user.id, now - 86400000).first<{ n: number }>()
      if ((n?.n ?? 0) >= DAY_CAP) return c.json({ ok: true, dropped: true })
    }
    await db.prepare('INSERT INTO client_events (user_id,created_at,game,kind,detail) VALUES (?,?,?,?,?)')
      .bind(user?.id ?? null, now, game, kind, detail).run()
    if (Math.random() < 0.01) await db.prepare('DELETE FROM client_events WHERE created_at<?').bind(now - 30 * 86400000).run()
  } catch (e) {
    console.warn('[client-events] store failed', (e as Error)?.message)
    return c.json({ ok: false }, 503)
  }
  return c.json({ ok: true })
}
