/**
 * v40 목소리로 이야기하기 — 서버 쪽 음성 중계(Cloudflare Realtime SFU).
 * 함께성장(Emo-Zoom) 일상토크의 cloudflare/sfu.mjs 를 그대로 옮기고, 수업방·요금·방장·사진·분석 부분만 뺐다.
 *  - 손님/회원 기기 토큰으로 들어온 수행자(pid)가 「목소리 대화가 열린(talks.voice = 2)」 방에만 들어갈 수 있다.
 *  - 마이크만 보낸다(카메라·화면 없음). 소리는 Cloudflare 를 거쳐 상대에게만 가고, 어디에도 저장하지 않는다.
 *  - 함께성장 서버·DB 는 쓰지 않는다(불사의 문 D1 의 voice_members 표만 쓴다).
 * 필요한 비밀값: SFU_APP_ID · SFU_APP_SECRET (없으면 음성 기능이 꺼짐) · SFU_TURN_KEY_ID · SFU_TURN_KEY_SECRET (있으면 막힌 망에서도 연결)
 */
/** D1 (이 파일은 화면 쪽 tsconfig 에도 들어가므로 필요한 모양만 적는다) */
type D1Database = { prepare: (q: string) => any; batch: (s: any[]) => Promise<any[]> }
export interface VoiceEnv { /** 시험용: 가짜 SFU 주소(없으면 Cloudflare) */ SFU_API?: string; SFU_APP_ID?: string; SFU_APP_SECRET?: string; SFU_TURN_KEY_ID?: string; SFU_TURN_KEY_SECRET?: string }
export const sfuReady = (env: VoiceEnv) => Boolean(env.SFU_APP_ID && env.SFU_APP_SECRET)
export const turnReady = (env: VoiceEnv) => Boolean(env.SFU_TURN_KEY_ID && env.SFU_TURN_KEY_SECRET)
/** 한 음성 방 정원(둘이 이야기는 2명, 나중 정자 모임은 6명까지) */
export const VOICE_CAP = 6
/** 이보다 오래 소식이 없으면 방에서 뺀다(일상토크와 같은 15초) */
export const VOICE_FRESH_MS = 15_000
const KINDS = ['microphone']

type Res = { status: number; body: Record<string, unknown> }
const out = (body: Record<string, unknown>, status = 200): Res => ({ status, body })

async function callSfu(env: VoiceEnv, path: string, method: string, input?: unknown) {
  const res = await fetch((env.SFU_API || 'https://rtc.live.cloudflare.com') + '/v1/apps/' + encodeURIComponent(env.SFU_APP_ID!) + path, {
    signal: AbortSignal.timeout(10_000),
    method, headers: { Authorization: 'Bearer ' + env.SFU_APP_SECRET, 'Content-Type': 'application/json' },
    body: input ? JSON.stringify(input) : undefined,
  })
  const result = await res.json().catch(() => ({})) as any
  if (!res.ok || result.errorCode) {
    // 원인을 찾을 수 있게 Cloudflare 오류 코드만 남긴다(세션 ID·트랙 이름은 남기지 않음)
    console.error('SFU error', method, path.replace(/[\w-]{20,}/g, '…'), res.status, result.errorCode ?? '', String(result.errorDescription ?? '').slice(0, 200))
    throw new Error('SFU request failed')
  }
  return result
}

async function turnServers(env: VoiceEnv): Promise<Res> {
  if (!turnReady(env)) return out({})
  const r = await fetch((env.SFU_API || 'https://rtc.live.cloudflare.com') + '/v1/turn/keys/' + encodeURIComponent(env.SFU_TURN_KEY_ID!) + '/credentials/generate-ice-servers', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + env.SFU_TURN_KEY_SECRET, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 14_400 }),
  })
  if (!r.ok) return out({}, 502)
  const { iceServers } = await r.json() as any
  return Array.isArray(iceServers) ? out({ iceServers }) : out({}, 502)
}

/** 두 사람의 음성 방 이름 */
export const pairRoom = (x: number, y: number) => `p${Math.min(x, y)}_${Math.max(x, y)}`
/** 이 수행자가 지금 이 상대(partner)와 들어갈 수 있는 음성 방(없으면 null). 상대는 화면이 보낸 이야기 상대로만 정한다 */
export async function voiceRoomOf(db: D1Database, pid: number, partner: number | null) {
  if (!partner || partner === pid) return null
  const a = Math.min(pid, partner), b = Math.max(pid, partner)
  const r = await db.prepare("SELECT 1 FROM talks WHERE a = ? AND b = ? AND state = 'on' AND voice = 2").bind(a, b).first()
  return r ? pairRoom(a, b) : null
}
/** 둘 사이 음성만 닫는다(대화가 끝나거나 목소리 그만). 두 사람이 다른 사람과 하는 음성은 그대로 */
export async function voiceClose(db: D1Database, a: number, b: number) {
  await db.prepare('DELETE FROM voice_members WHERE pid IN (?, ?) AND room = ?').bind(a, b, pairRoom(a, b)).run()
}
/** 새 목소리 대화가 열리면, 두 사람이 다른 사람과 열어 둔 목소리는 닫는다(한 번에 한 사람과만) */
export async function voiceOnly(db: D1Database, a: number, b: number) {
  const [x, y] = [Math.min(a, b), Math.max(a, b)]
  await db.prepare("UPDATE talks SET voice = 0, voice_asker = NULL WHERE voice = 2 AND (a IN (?1, ?2) OR b IN (?1, ?2)) AND NOT (a = ?1 AND b = ?2)").bind(x, y).run()
}

/**
 * POST /api/voice { op, ... } — 일상토크 /sfu 와 같은 약속(op):
 *  presence(2초마다: 방 사람·트랙 목록) · ice(TURN) · open(송신/수신 세션) · publish(마이크 offer) · announce(트랙 알리기)
 *  subscribe(상대 소리 받기) · answer(받기 answer) · close-tracks · leave
 */
export async function handleVoice(env: VoiceEnv, db: D1Database, pid: number, body: any, partner: number | null = null): Promise<Res> {
  if (!sfuReady(env)) return out({ ok: false, error: 'voice_off' }, 503)
  const op = typeof body?.op === 'string' ? body.op : ''
  const now = Date.now()
  if (op === 'leave') {
    await db.prepare('DELETE FROM voice_members WHERE pid = ?').bind(pid).run()
    return out({ ok: true })
  }
  const room = await voiceRoomOf(db, pid, partner)
  if (!room) {
    await db.prepare('DELETE FROM voice_members WHERE pid = ?').bind(pid).run()
    return out({ ok: false, error: 'no_voice', ended: true }, 403)
  }
  // 외부 호출은 D1 조회와 동시에 시작(일상토크와 같음)
  const opening = op === 'open' && (body.direction === 'publish' || body.direction === 'subscribe') ? callSfu(env, '/sessions/new', 'POST').catch(() => null) : null
  const turning = op === 'ice' ? turnServers(env).catch(() => out({}, 502)) : null
  const PEERS = `SELECT v.pid, v.publisher, v.tracks, p.tag FROM voice_members v LEFT JOIN presence p ON p.player_id = v.pid WHERE v.room = ?1 AND v.seen_at > ?2 ORDER BY v.pid`
  // 숲에 없는(임시 번호가 없는) 사람은 목록에 넣지 않는다(내부 번호를 보이지 않게)
  const batch = [
    db.prepare('SELECT * FROM voice_members WHERE pid = ?').bind(pid),
    // 다른 방에 있던 줄이면 새 방으로 옮기며 세션을 비운다 · 정원이 남았을 때만 새로 등록
    db.prepare(`INSERT INTO voice_members (pid, room, seen_at)
      SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM voice_members WHERE pid = ?1)
        OR (SELECT COUNT(*) FROM voice_members WHERE room = ?2 AND seen_at > ?4 AND pid <> ?1) < ?5
      ON CONFLICT(pid) DO UPDATE SET seen_at = excluded.seen_at,
        publisher = CASE WHEN voice_members.room = excluded.room THEN voice_members.publisher END,
        subscriber = CASE WHEN voice_members.room = excluded.room THEN voice_members.subscriber END,
        tracks = CASE WHEN voice_members.room = excluded.room THEN voice_members.tracks ELSE '[]' END,
        room = excluded.room`).bind(pid, room, now, now - VOICE_FRESH_MS, VOICE_CAP),
  ]
  if (op === 'presence') batch.push(db.prepare('DELETE FROM voice_members WHERE room = ? AND seen_at <= ?').bind(room, now - VOICE_FRESH_MS))
  if (op === 'presence' || op === 'subscribe') batch.push(db.prepare(PEERS).bind(room, now - VOICE_FRESH_MS))
  const done = await db.batch(batch)
  const prior = (done[0].results[0] ?? null) as any
  if (!prior && !done[1].meta.changes) return out({ ok: false, error: 'full' }, 409)
  if (op === 'ice') return turning!
  if (op === 'presence' || op === 'subscribe') {
    const results = (done[done.length - 1].results ?? []) as { pid: number; publisher: string | null; tracks: string; tag: string | null }[]
    if (op === 'presence') {
      return out({ now, policy: { beat: 2000, max: VOICE_CAP }, peers: results.filter(r => r.pid === pid || r.tag).map(r => ({
        id: r.pid === pid ? 'me' : r.tag!, tracks: JSON.parse(r.tracks).map(({ name, kind }: any) => ({ name, kind })),
      })) })
    }
    if (!Array.isArray(body.names) || body.names.length > 32) return out({}, 400)
    const names = new Set(body.names)
    const tracks = results.filter(r => r.pid !== pid && r.publisher).flatMap(r => JSON.parse(r.tracks)
      .filter((t: any) => names.has(t.name)).map((t: any) => ({ location: 'remote', sessionId: r.publisher, trackName: t.name })))
    const own = await db.prepare('SELECT subscriber FROM voice_members WHERE pid = ?').bind(pid).first() as { subscriber: string | null } | null
    if (!own?.subscriber || tracks.length !== names.size) return out({}, 409)
    return out(await callSfu(env, '/sessions/' + own.subscriber + '/tracks/new', 'POST', { tracks }))
  }
  const row = await db.prepare('SELECT publisher, subscriber, tracks, pending_tracks FROM voice_members WHERE pid = ?').bind(pid).first()
  if (!row) return out({}, 409)
  if (op === 'open') {
    const direction = body.direction === 'publish' ? 'publisher' : body.direction === 'subscribe' ? 'subscriber' : null
    if (!direction) return out({}, 400)
    const made = await opening
    const sessionId = made?.sessionId
    if (typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId)) return out({}, 502)
    if (direction === 'publisher') await db.prepare("UPDATE voice_members SET publisher = ?, tracks = '[]', pending_tracks = '[]' WHERE pid = ?").bind(sessionId, pid).run()
    else await db.prepare('UPDATE voice_members SET subscriber = ? WHERE pid = ?').bind(sessionId, pid).run()
    return out({})
  }
  if (op === 'publish' && row.publisher) {
    if (body.description?.type !== 'offer' || typeof body.description.sdp !== 'string' || body.description.sdp.length > 20000 || !Array.isArray(body.tracks) || body.tracks.length > 1 ||
        body.tracks.some((t: any) => !KINDS.includes(t.kind) || typeof t.mid !== 'string' || !/^[\w-]{1,32}$/.test(t.mid))) return out({}, 400)
    const tracks = body.tracks.map((t: any) => ({ kind: t.kind, name: pid + ':' + crypto.randomUUID(), mid: t.mid }))
    const result = await callSfu(env, '/sessions/' + row.publisher + '/tracks/new', 'POST', {
      sessionDescription: { type: 'offer', sdp: body.description.sdp },
      tracks: tracks.map((t: any) => ({ location: 'local', mid: t.mid, trackName: t.name })),
    })
    if (!result.sessionDescription || result.tracks?.length !== tracks.length || result.tracks.some((t: any) => t.errorCode)) return out({}, 502)
    await db.prepare('UPDATE voice_members SET pending_tracks = ? WHERE pid = ? AND publisher = ?').bind(JSON.stringify(tracks), pid, row.publisher).run()
    return out({ ...result, publications: tracks })
  }
  if (op === 'announce' && row.publisher) {
    const tracks = [...JSON.parse(row.tracks), ...JSON.parse(row.pending_tracks ?? '[]')]
    await db.prepare("UPDATE voice_members SET tracks = ?, pending_tracks = '[]' WHERE pid = ? AND publisher = ?").bind(JSON.stringify(tracks), pid, row.publisher).run()
    return out({})
  }
  if (op === 'close-tracks') {
    const publisher = body.direction === 'publish'
    if (!publisher && body.direction !== 'subscribe') return out({}, 400)
    const session = publisher ? row.publisher : row.subscriber
    if (!session || !Array.isArray(body.mids) || !body.mids.length || body.mids.length > 32 ||
        body.mids.some((m: any) => typeof m !== 'string' || !/^[\w-]{1,32}$/.test(m))) return out({}, 400)
    const result = await callSfu(env, '/sessions/' + session + '/tracks/close', 'PUT', { tracks: body.mids.map((mid: string) => ({ mid })), force: true })
    const closed = new Set((result.tracks ?? []).filter((t: any) => !t.errorCode || t.errorCode === 'close_track_error').map((t: any) => t.mid))
    if (publisher) {
      const tracks = JSON.parse(row.tracks).filter((t: any) => !closed.has(t.mid))
      await db.prepare('UPDATE voice_members SET tracks = ? WHERE pid = ? AND publisher = ?').bind(JSON.stringify(tracks), pid, row.publisher).run()
    }
    return out({ closed: [...closed] })
  }
  if (op === 'answer' && row.subscriber && body.description?.type === 'answer' && typeof body.description.sdp === 'string') {
    return out(await callSfu(env, '/sessions/' + row.subscriber + '/renegotiate', 'PUT', { sessionDescription: { type: 'answer', sdp: body.description.sdp } }))
  }
  return out({}, 400)
}
