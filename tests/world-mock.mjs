// 가짜 원브레인월드 지급 서버 (haa-pay /internal/training/*) — 시험 전용
//   node tests/world-mock.mjs   (PORT 기본 8899, 키는 .dev.vars TRAINING_CREDIT_KEY)
// 월드 확정 지시문(2026-12-13) 3장 규격을 흉내 낸다: x-service-key, 같은 ref 한 번만, 하루 한도, 오류 코드.
// 시험 조정용: POST /__ctl  { cap, statuses:{sub:{status,withdrawn_at,purge_after}}, failNext:{error,status,count, mode?:'raw'|'drop'}, slowNext:{count,ms}, reset }
//   mode raw = JSON 아닌 5xx 화면, drop = 연결 끊김(응답 없음), slowNext = 지급은 처리하고 응답만 늦게(센터 시간 초과)
//              GET  /__log  (받은 호출 목록 — 키 값은 남기지 않음)
import http from 'node:http'
import { readFileSync } from 'node:fs'

const PORT = Number(process.env.PORT || 8899)
const KEY = /TRAINING_CREDIT_KEY=(\S+)/.exec(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8'))?.[1]
if (!KEY) throw new Error('TRAINING_CREDIT_KEY missing in .dev.vars')

let st
function reset() {
  st = { cap: 1500, refs: new Map(), wallets: new Map(), dayUsed: new Map(), statuses: new Map(), fail: null, slow: null, log: [] }
}
reset()
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
const body = (req) => new Promise((ok) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { try { ok(JSON.parse(b || '{}')) } catch { ok(null) } }) })
const SUB = /^w[0-9a-f]{32}$/
const known = (sub) => st.statuses.has(sub) || st.wallets.has(sub)

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__ctl' && req.method === 'POST') {
    const b = (await body(req)) || {}
    if (b.reset) reset()
    if (typeof b.cap === 'number') st.cap = b.cap
    if (b.statuses) for (const [k, v] of Object.entries(b.statuses)) st.statuses.set(k, v)
    if (b.register) for (const s of b.register) { if (!st.wallets.has(s)) st.wallets.set(s, 1000); if (!st.statuses.has(s)) st.statuses.set(s, { status: 'active' }) }
    if (b.failNext) st.fail = { ...b.failNext }
    if (b.slowNext) st.slow = { ...b.slowNext }
    return send(res, 200, { ok: true })
  }
  if (url.pathname === '/__log') return send(res, 200, { log: st.log, wallets: Object.fromEntries(st.wallets), dayUsed: Object.fromEntries(st.dayUsed) })

  const keyOk = req.headers['x-service-key'] === KEY
  const entry = { method: req.method, path: url.pathname, keyOk, at: Date.now() }
  st.log.push(entry)
  if (!url.pathname.startsWith('/internal/training/')) return send(res, 404, { ok: false, error: 'not_found' })
  if (!keyOk) return send(res, 401, { ok: false, error: 'unauthorized' })
  const pre = req.method === 'POST' ? await body(req) : null
  if (pre && url.pathname.endsWith('/grant')) entry.body = pre
  if (st.fail && st.fail.count > 0) {
    st.fail.count--
    entry.failed = st.fail.error || st.fail.mode
    if (st.fail.mode === 'drop') return req.socket.destroy()
    if (st.fail.mode === 'raw') { res.writeHead(st.fail.status || 502, { 'content-type': 'text/html' }); return res.end('<html><body>502 Bad Gateway</body></html>') }
    return send(res, st.fail.status || 503, { ok: false, error: st.fail.error })
  }

  if (url.pathname === '/internal/training/grant' && req.method === 'POST') {
    const b = pre
    if (!b || !SUB.test(b.sub || '') || !Number.isInteger(b.amount) || b.amount <= 0 || !/^[A-Za-z0-9_.:-]{1,40}$/.test(b.reason || '') || !/^[A-Za-z0-9_.:-]{8,100}$/.test(b.ref || '')) return send(res, 400, { ok: false, error: 'bad_input' })
    const prev = st.refs.get(b.ref)
    if (prev) {
      if (prev.sub !== b.sub || prev.amount !== b.amount || prev.reason !== b.reason) return send(res, 409, { ok: false, error: 'ref_conflict' })
      return send(res, 200, { ...prev.result, duplicate: true })
    }
    if (!known(b.sub)) return send(res, 404, { ok: false, error: 'unknown_sub' })
    const s = st.statuses.get(b.sub)?.status || 'active'
    if (s !== 'active') return send(res, 403, { ok: false, error: 'member_inactive' })
    const used = st.dayUsed.get(b.sub) || 0
    const granted = Math.max(0, Math.min(b.amount, st.cap - used))
    st.dayUsed.set(b.sub, used + granted)
    st.wallets.set(b.sub, (st.wallets.get(b.sub) || 0) + granted)
    const result = { ok: true, duplicate: false, granted, limited: granted < b.amount, balance: st.wallets.get(b.sub), day_used: used + granted, day_left: st.cap - used - granted, resets_at: 1796937600 }
    st.refs.set(b.ref, { sub: b.sub, amount: b.amount, reason: b.reason, result })
    if (st.slow && st.slow.count > 0) { st.slow.count--; entry.slow = true; return setTimeout(() => send(res, 200, result), st.slow.ms || 6000) }
    return send(res, 200, result)
  }
  if (url.pathname === '/internal/training/status' && req.method === 'POST') {
    const b = pre
    if (!b || !Array.isArray(b.subs) || b.subs.length > 100) return send(res, 400, { ok: false, error: 'bad_input' })
    entry.count = b.subs.length
    return send(res, 200, { ok: true, items: b.subs.map((sub) => ({ sub, ...(st.statuses.get(sub) || { status: known(sub) ? 'active' : 'unknown' }) })) })
  }
  if (url.pathname === '/internal/training/balance' && req.method === 'GET') {
    const sub = url.searchParams.get('sub') || ''
    if (!known(sub)) return send(res, 404, { ok: false, error: 'unknown_sub' })
    const used = st.dayUsed.get(sub) || 0
    return send(res, 200, { ok: true, balance: st.wallets.get(sub) || 0, day_used: used, day_left: st.cap - used, resets_at: 1796937600 })
  }
  return send(res, 404, { ok: false, error: 'not_found' })
}).listen(PORT, '127.0.0.1', () => console.log('world mock on', PORT))
