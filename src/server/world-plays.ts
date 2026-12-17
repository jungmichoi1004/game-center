/**
 * 월드앱통계 3단계: 게임 한 판 기록을 원브레인월드로 보낸다 (2026-12-17).
 *
 *  - 월드 회원(provider='world')이 끝낸 판만 보낸다. 손님·탈퇴 확인(hidden_at) 회원은 보내지 않는다.
 *  - 보내는 값: 게임 이름·단계·점수·별·통과·플레이 시간(ms)·끝난 시각. 닉네임 같은 개인정보는 보내지 않는다(회원은 sub 로만).
 *  - 게임마다 「어디까지 보냈는지」(끝난 시각|판 번호)를 settings 에 적어 두고, 월드가 받았다고 답한 뒤에만 앞으로 옮긴다.
 *    → 전송이 실패하면 다음 실행 때 같은 판부터 다시 보낸다. 월드는 ref(게임:판 번호)로 한 번만 저장한다.
 *  - 처음 켤 때는 최근 BACKFILL_DAYS 일 기록부터 보낸다(월드 원본 보관 기간과 같음).
 *  - 새 표 없음(settings 만 씀). 이 파일은 다른 서버 파일을 가져오지 않는다(전송 함수는 world.ts 가 넘겨줌) → 단독 시험 가능.
 */
export const BACKFILL_DAYS = 180
const BATCH = 100
const MAX_BATCHES = 5

type Post = (body: unknown) => Promise<{ ok: boolean; error?: string; data?: any }>

interface GameSrc { game: string; table: string; at: string; where: string; cols: string }
/** 게임 이름(월드 쪽 표시 이름은 월드가 붙임): block 블록 맞추기 · stroop 색깔 맞히기 · memory 기억의 마을 · bubble 버블바다 · hidden 숨은그림 · meditation 포켓명상 */
export const PLAY_SOURCES: GameSrc[] = [
  { game: 'block', table: 'sessions', at: 'submitted_at', where: "s.status='verified'", cols: 'NULL stage, s.score score, NULL stars, NULL passed, s.active_ms active_ms, s.mode mode' },
  { game: 'stroop', table: 'stroop_sessions', at: 'submitted_at', where: "s.status='verified'", cols: 's.stage stage, s.score score, s.stars stars, s.passed passed, s.active_ms active_ms, NULL mode' },
  { game: 'memory', table: 'memory_sessions', at: 'submitted_at', where: "s.status='verified'", cols: 's.stage stage, s.score score, s.stars stars, s.passed passed, s.active_ms active_ms, NULL mode' },
  { game: 'bubble', table: 'bubble_sessions', at: 'submitted_at', where: "s.status='verified'", cols: 's.stage stage, s.score score, s.stars stars, s.passed passed, s.active_ms active_ms, NULL mode' },
  { game: 'hidden', table: 'hidden_sessions', at: 'submitted_at', where: "s.status='verified'", cols: 's.stage stage, s.score score, s.stars stars, s.cleared passed, s.active_ms active_ms, NULL mode' },
  { game: 'meditation', table: 'meditation_sessions', at: 'ended_at', where: "s.status IN ('done','left')", cols: "NULL stage, NULL score, NULL stars, s.completed passed, s.sec*1000 active_ms, s.program mode" },
]

const KEY = (game: string) => 'world_plays:' + game
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)

async function cursorOf(db: D1Database, game: string, now: number): Promise<{ at: number; id: string }> {
  const r = await db.prepare('SELECT value FROM settings WHERE key=?').bind(KEY(game)).first<{ value: string }>()
  const m = r && /^(\d+)\|([A-Za-z0-9]*)$/.exec(r.value)
  return m ? { at: Number(m[1]), id: m[2] } : { at: now - BACKFILL_DAYS * 86400000, id: '' }
}

/** 한 게임의 보낼 판을 최대 BATCH 개 */
export async function pendingPlays(db: D1Database, src: GameSrc, cur: { at: number; id: string }) {
  const rows = await db
    .prepare(
      `SELECT s.id id, s.${src.at} at, substr(u.external_id, 7) sub, ${src.cols}
       FROM ${src.table} s JOIN users u ON u.id = s.user_id
       WHERE ${src.where} AND s.${src.at} IS NOT NULL AND (s.${src.at} > ?1 OR (s.${src.at} = ?1 AND s.id > ?2))
         AND u.provider='world' AND u.external_id LIKE 'world:%' AND u.hidden_at IS NULL
       ORDER BY s.${src.at}, s.id LIMIT ${BATCH}`
    )
    .bind(cur.at, cur.id)
    .all<any>()
  return (rows.results || []).map((r) => ({
    ref: src.game + ':' + r.id,
    sub: String(r.sub),
    game: src.game,
    mode: typeof r.mode === 'string' ? r.mode.slice(0, 30) : null,
    stage: int(r.stage),
    score: int(r.score),
    stars: int(r.stars),
    passed: r.passed == null ? null : r.passed ? 1 : 0,
    active_ms: int(r.active_ms),
    at: Number(r.at),
    _id: String(r.id),
  }))
}

/** 보낼 판을 모아 월드로 보낸다. 받은 만큼만 커서를 옮긴다. 반환: 보낸 판 수와 마지막 오류 */
export async function flushPlays(db: D1Database, post: Post, now = Date.now()): Promise<{ sent: number; error?: string }> {
  let sent = 0
  for (const src of PLAY_SOURCES) {
    for (let b = 0; b < MAX_BATCHES; b++) {
      const cur = await cursorOf(db, src.game, now)
      const items = await pendingPlays(db, src, cur)
      if (!items.length) break
      const r = await post({ items: items.map(({ _id, ...x }) => x) })
      if (!r.ok) return { sent, error: r.error || 'error' }
      const last = items[items.length - 1]
      await db
        .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at')
        .bind(KEY(src.game), last.at + '|' + last._id, now)
        .run()
      sent += items.length
      if (items.length < BATCH) break
    }
  }
  return { sent }
}
