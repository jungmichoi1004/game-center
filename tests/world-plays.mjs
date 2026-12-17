// 월드앱통계 3단계: 게임 판 기록 보내기 (단독 시험, 서버 없이)
//   node --experimental-strip-types tests/world-plays.mjs
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { flushPlays, BACKFILL_DAYS } from '../src/server/world-plays.ts'

function d1() {
  const raw = new DatabaseSync(':memory:')
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    all: async () => ({ results: raw.prepare(sql).all(...args) }),
    first: async () => raw.prepare(sql).get(...args) ?? null,
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: r.changes } } },
  })
  return { raw, prepare: (sql) => wrap(sql) }
}
const db = d1()
db.raw.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY, provider TEXT, external_id TEXT, hidden_at INTEGER);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id INTEGER, mode TEXT, status TEXT, submitted_at INTEGER, score INTEGER, active_ms INTEGER);
CREATE TABLE stroop_sessions (id TEXT PRIMARY KEY, user_id INTEGER, stage INTEGER, status TEXT, submitted_at INTEGER, score INTEGER, stars INTEGER, passed INTEGER, active_ms INTEGER);
CREATE TABLE memory_sessions AS SELECT * FROM stroop_sessions WHERE 0;
CREATE TABLE bubble_sessions AS SELECT * FROM stroop_sessions WHERE 0;
CREATE TABLE hidden_sessions (id TEXT PRIMARY KEY, user_id INTEGER, stage INTEGER, status TEXT, submitted_at INTEGER, score INTEGER, stars INTEGER, cleared INTEGER, active_ms INTEGER);
CREATE TABLE meditation_sessions (id TEXT PRIMARY KEY, user_id INTEGER, program TEXT, status TEXT, ended_at INTEGER, sec INTEGER, completed INTEGER);
`)
const SUB = 'w' + 'a'.repeat(32)
db.raw.exec(`INSERT INTO users VALUES (1,'world','world:${SUB}',NULL),(2,'guest',NULL,NULL),(3,'world','world:w${'b'.repeat(32)}',123)`)
const NOW = Date.UTC(2026, 11, 17, 12)
const ins = (t, cols, vals) => db.raw.prepare(`INSERT INTO ${t} (${cols}) VALUES (${cols.split(',').map(() => '?').join(',')})`).run(...vals)
const hex = (n) => n.toString(16).padStart(32, '0')
// 블록: 월드 회원 2판(1판은 거절), 손님 1판, 숨김 회원 1판, 너무 오래된 1판
ins('sessions', 'id,user_id,mode,status,submitted_at,score,active_ms', [hex(1), 1, 'flow', 'verified', NOW - 3600e3, 900, 120000])
ins('sessions', 'id,user_id,mode,status,submitted_at,score,active_ms', [hex(2), 1, 'flow', 'rejected', NOW - 3000e3, 1, 1])
ins('sessions', 'id,user_id,mode,status,submitted_at,score,active_ms', [hex(3), 2, 'flow', 'verified', NOW - 2000e3, 5, 5])
ins('sessions', 'id,user_id,mode,status,submitted_at,score,active_ms', [hex(4), 3, 'flow', 'verified', NOW - 2000e3, 5, 5])
ins('sessions', 'id,user_id,mode,status,submitted_at,score,active_ms', [hex(5), 1, 'daily', 'verified', NOW - (BACKFILL_DAYS + 1) * 86400e3, 5, 5])
// 같은 시각 2판 + 150판(여러 묶음)
ins('stroop_sessions', 'id,user_id,stage,status,submitted_at,score,stars,passed,active_ms', [hex(10), 1, 3, 'verified', NOW - 100e3, 50, 2, 1, 30000])
ins('stroop_sessions', 'id,user_id,stage,status,submitted_at,score,stars,passed,active_ms', [hex(11), 1, 3, 'verified', NOW - 100e3, 40, 1, 0, 30000])
for (let i = 0; i < 150; i++) ins('memory_sessions', 'id,user_id,stage,status,submitted_at,score,stars,passed,active_ms', [hex(100 + i), 1, 1, 'verified', NOW - 50000e3 + i * 1000, i, 1, 1, 1000])
ins('hidden_sessions', 'id,user_id,stage,status,submitted_at,score,stars,cleared,active_ms', [hex(300), 1, 2, 'verified', NOW - 10e3, 70, 3, 1, 90000])
ins('meditation_sessions', 'id,user_id,program,status,ended_at,sec,completed', [hex(400), 1, 'breath3', 'done', NOW - 5e3, 180, 1])
ins('meditation_sessions', 'id,user_id,program,status,ended_at,sec,completed', [hex(401), 1, 'breath3', 'open', null, null, 0])

let got = [], fail = false
const post = async (body) => { if (fail) return { ok: false, error: 'network' }; got.push(...body.items); return { ok: true, data: { saved: body.items.length } } }

// 1) 전송 실패 → 아무것도 앞으로 옮기지 않음
fail = true
let r = await flushPlays(db, post, NOW)
assert.equal(r.sent, 0); assert.equal(r.error, 'network')
assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM settings").get().n, 0)

// 2) 성공 → 월드 회원·완료 판만, 오래된 판·손님·숨김·거절·진행 중 제외
fail = false
r = await flushPlays(db, post, NOW)
assert.equal(r.error, undefined)
const by = (g) => got.filter((x) => x.game === g)
assert.equal(by('block').length, 1)
assert.deepEqual(by('block')[0], { ref: 'block:' + hex(1), sub: SUB, game: 'block', mode: 'flow', stage: null, score: 900, stars: null, passed: null, active_ms: 120000, at: NOW - 3600e3 })
assert.equal(by('stroop').length, 2)
assert.equal(by('memory').length, 150)
assert.equal(by('hidden')[0].passed, 1)
assert.deepEqual([by('meditation').length, by('meditation')[0].active_ms, by('meditation')[0].passed, by('meditation')[0].mode], [1, 180000, 1, 'breath3'])
assert.equal(r.sent, got.length)
assert.ok(got.every((x) => !('_id' in x) && x.sub === SUB))

// 3) 다시 돌려도 같은 판은 다시 보내지 않음, 새 판만
const before = got.length
r = await flushPlays(db, post, NOW + 1000)
assert.equal(r.sent, 0)
ins('stroop_sessions', 'id,user_id,stage,status,submitted_at,score,stars,passed,active_ms', [hex(12), 1, 4, 'verified', NOW - 100e3, 10, 0, 0, 1000])  // 같은 시각, 더 큰 번호
r = await flushPlays(db, post, NOW + 2000)
assert.equal(r.sent, 1); assert.equal(got.length, before + 1); assert.equal(got.at(-1).ref, 'stroop:' + hex(12))
console.log('world-plays: ok', got.length, 'plays')
