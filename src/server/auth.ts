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
  /** 'neuro:<sub>' | 'world:<sub>' for members, null for guests */
  external_id?: string | null
  /** 원브레인월드 캐릭터 종류 (월드 회원만) */
  char_id?: string | null
}

export type Env = {
  Bindings: {
    DB: D1Database
    ADMIN_KEY?: string
    /** shared with the 뉴로메트릭 멤버십 app (same value on both sides, ≥ 32 chars) */
    TRAINING_TOKEN_SECRET?: string
    /** 원브레인월드 입장권 서명 키 (월드 haa-mail 과 같은 값, 뉴로메트릭 키와 다른 값) */
    TRAINING_TOKEN_SECRET_WORLD?: string
    /** 원브레인월드 지급 전용 키 (월드 haa-pay 와 같은 값) — x-service-key 로 보냄 */
    TRAINING_CREDIT_KEY?: string
    /** 월드 지급 서버 주소 (기본 https://haa-pay.danhobeats.workers.dev) */
    WORLD_PAY_BASE?: string
    /** '1' = 월드 지급·잔액·상태 확인 호출 켜기 (월드가 「열렸어요」 알린 뒤) */
    WORLD_API_ON?: string
    /** '1' = 회원만 이용 (손님 입장 금지, 월드 입장권 발급이 열린 뒤) */
    MEMBERS_ONLY?: string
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
    `SELECT id, nickname, avatar, xp, best_score, provider, external_id, char_id FROM users WHERE token_hash = ?1 AND hidden_at IS NULL
     UNION ALL
     SELECT u.id, u.nickname, u.avatar, u.xp, u.best_score, u.provider, u.external_id, u.char_id FROM user_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?1 AND u.hidden_at IS NULL
     LIMIT 1`
  )
    .bind(hash)
    .first<AuthUser>()
  return u || null
}
