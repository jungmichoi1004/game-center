/**
 * Authentication module.
 *
 * Current provider: `guest` — the client receives a random 256-bit device
 * token once (POST /api/auth/guest); only its SHA-256 hash is stored.
 *
 * OneBrainWorld integration point: add a provider that verifies the platform's
 * signed token (e.g. JWT via Web Crypto + a secret in `env`), then looks up /
 * creates the user by `external_id`. Keep the rest of the API unchanged – every
 * route only depends on `AuthUser`.
 */
import type { Context } from 'hono'
import { sha256Hex } from './util'

export interface AuthUser {
  id: number
  nickname: string
  avatar: number
  xp: number
  best_score: number
  provider: string
}

export type Env = {
  Bindings: {
    DB: D1Database
    ADMIN_KEY?: string
    /** shared with the 뉴로메트릭 멤버십 app (same value on both sides, ≥ 32 chars) */
    TRAINING_TOKEN_SECRET?: string
  }
  Variables: { user: AuthUser | null }
}

export async function resolveUser(c: Context<Env>): Promise<AuthUser | null> {
  const h = c.req.header('authorization') || ''
  const m = /^Bearer ([a-f0-9]{64})$/i.exec(h)
  if (!m) return null
  const hash = await sha256Hex(m[1].toLowerCase())
  // guest device token (users.token_hash) or a member device token (user_tokens)
  const u = await c.env.DB.prepare(
    `SELECT id, nickname, avatar, xp, best_score, provider FROM users WHERE token_hash = ?1
     UNION ALL
     SELECT u.id, u.nickname, u.avatar, u.xp, u.best_score, u.provider FROM user_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?1
     LIMIT 1`
  )
    .bind(hash)
    .first<AuthUser>()
  return u || null
}
