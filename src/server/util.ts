export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomU32(): number {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] >>> 0
}

/** constant-time string compare */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

/** Nickname: 2–12 chars, letters (any script), digits, space, _ - . */
export function cleanNickname(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.normalize('NFC').trim().replace(/\s+/g, ' ')
  if (s.length < 2 || s.length > 12) return null
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(s)) return null
  return s
}

/**
 * Fixed one-minute window rate limiter backed by D1.
 * Returns true if the request is allowed.
 */
export async function rateLimit(db: D1Database, key: string, limit: number): Promise<boolean> {
  const win = Math.floor(Date.now() / 60000)
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`
    )
    .bind(key, win)
    .first<{ count: number }>()
  return (row?.count ?? 0) <= limit
}
