/**
 * ⑥ 사전 확인 (샌드박스 + 가짜 월드): 스위치가 꺼진 동안 생긴 보상은 켠 뒤에도 월드로 나가지 않는가?
 *   phase A (WORLD_API_ON 꺼짐) : 월드 회원 만들기 → 블록 맞추기 한 판 (레벨 보상 생김) → world_grants 0 확인
 *   phase B (WORLD_API_ON 켜짐) : 정리 작업 실행 → 월드 호출 0 → 첫 게임 미션 받기 → 월드 1건(10)
 *                                 → 그 행을 pending 으로 되돌려 재전송 → duplicate:true, 같은 sub·amount·reason
 *   npx esbuild tests/world-offbefore.ts --bundle --platform=node --outfile=/tmp/wob.js && node /tmp/wob.js A|B
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { execSync } from 'node:child_process'
import { newGame, applyMove, previewLines, type GameState, type Move } from '../src/engine/game'
import { SHAPES } from '../src/engine/shapes'
import { canPlace, masksFromCells } from '../src/engine/board'

const BASE = 'http://localhost:3000'
const MOCK = 'http://127.0.0.1:8899'
const vars = readFileSync('.dev.vars', 'utf8')
const v = (k: string) => new RegExp('^' + k + '=(\\S+)', 'm').exec(vars)![1]
const ADMIN = v('ADMIN_KEY'), W = v('TRAINING_TOKEN_SECRET_WORLD')
const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p: object) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const STATE = '/tmp/wob-state.json'
let pass = 0, fail = 0
const check = (n: string, ok: boolean, d: unknown = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : ''}`) }
async function call(path: string, o: { method?: string; body?: unknown; token?: string; admin?: boolean } = {}) {
  const r = await fetch(BASE + '/api' + path, { method: o.method || (o.body !== undefined ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(o.token ? { authorization: 'Bearer ' + o.token } : {}), ...(o.admin ? { 'x-admin-key': ADMIN } : {}) }, body: o.body !== undefined ? JSON.stringify(o.body) : undefined })
  return { status: r.status, data: (await r.json().catch(() => ({}))) as any }
}
const local = (sql: string) => JSON.parse(execSync(`npx wrangler d1 execute brain-touch-games-db --local --json --command "${sql.replace(/"/g, '\\"')}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results as any[]
const mockGrants = async (sub: string) => ((await (await fetch(MOCK + '/__log')).json()) as any).log.filter((e: any) => e.path === '/internal/training/grant' && e.body?.sub === sub)
function bot(s: GameState): Move | null {
  let best: Move | null = null, bs = -1
  for (let k = 0; k < 3; k++) { const p = s.tray[k]; if (!p) continue; const sh = SHAPES[p.shape]; const m = masksFromCells(s.cells)
    for (let r = 0; r <= 8 - sh.h; r++) for (let c = 0; c <= 8 - sh.w; c++) { if (!canPlace(m, sh, r, c)) continue; const l = previewLines(s, k, r, c)!; const sc = (l.rows.length + l.cols.length) * 100 + sh.size + (r * 8 + c) * 0.001; if (sc > bs) { bs = sc; best = [k, r, c] } } }
  return best
}

const phase = process.argv[2]
if (phase === 'A') {
  const acc = (await call('/access')).data
  check('스위치 꺼짐 상태에서 시작', acc.worldWallet === false, acc)
  const no = 'wob-' + Date.now()
  const sub = 'w' + createHmac('sha256', W).update('training-sub:' + no).digest('hex').slice(0, 32)
  const a = await call('/auth/member', { body: { ticket: sign({ sub, nick: '단호시험', role: 'member', aud: 'training', exp: Date.now() + 600000, char_id: 'monk_m2' }) } })
  check('월드 회원 입장', a.status === 200 && a.data.user.provider === 'world', a.status)
  const tok = a.data.token, uid = a.data.user.id
  // 대표님 계정과 같은 XP(662)로 맞춰 한 판에 레벨이 오르게 함 (로컬 DB만)
  local(`UPDATE users SET xp=662 WHERE id=${uid}`)
  const prev = (await call('/admin/settings', { admin: true })).data
  await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: 0, rateLimitPerMin: 1000 } })
  const s = await call('/sessions', { token: tok, body: { mode: 'flow' } })
  const st = newGame(s.data.seed, 'flow'); const moves: Move[] = []
  while (!st.over) { const mv = bot(st)!; applyMove(st, mv); moves.push(mv) }
  const r = await call(`/sessions/${s.data.sessionId}/submit`, { token: tok, body: { moves, score: st.score, engineVersion: s.data.engineVersion } })
  await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: prev.minMsPerMove, rateLimitPerMin: prev.rateLimitPerMin } })
  check('한 판 기록됨', r.status === 200 && r.data.status === 'verified', r.status)
  const rewards = r.data.rewards || []
  check('꺼진 동안 레벨 보상 생김 (센터 안)', rewards.some((x: any) => /레벨/.test(x.reason)), rewards.map((x: any) => `${x.reason} ${x.amount} world=${JSON.stringify(x.world)}`).join(', '))
  check('응답의 월드 상태 = off (보내지 않음)', rewards.every((x: any) => !x.world || x.world.state === 'off'), rewards.map((x: any) => x.world))
  const led = local(`SELECT reason, amount FROM credit_ledger WHERE user_id=${uid}`)
  check('센터 장부에는 레벨 보상 기록', led.some((x) => x.reason === 'level_up'), led)
  const wg = local(`SELECT COUNT(*) n FROM world_grants WHERE user_id=${uid}`)[0].n
  check('보낼 목록(world_grants)에는 0건', wg === 0, wg)
  const m = (await call('/missions', { token: tok })).data.missions.find((x: any) => x.id === 'first_game')
  check('「오늘 첫 게임 완료」 미션은 완료·미수령', !!m && m.done && !m.claimed, m)
  writeFileSync(STATE, JSON.stringify({ tok, uid, sub }))
} else if (phase === 'B') {
  const { tok, uid, sub } = JSON.parse(readFileSync(STATE, 'utf8'))
  const acc = (await call('/access')).data
  check('스위치 켜짐', acc.worldWallet === true, acc)
  await fetch(MOCK + '/__ctl', { method: 'POST', body: JSON.stringify({ statuses: { [sub]: { status: 'active' } } }) })
  // 켠 직후 정리 작업 (재전송) 강제 실행 + 요청이 올 때 도는 작업도 실행
  local(`UPDATE world_jobs SET last_run=0`)
  const run = await call('/admin/world/run', { admin: true, method: 'POST', body: {} })
  await call('/rankings', { token: tok }); await call('/me', { token: tok })
  await new Promise((r) => setTimeout(r, 1500))
  check('켠 뒤 정리 작업: 보낼 것 0건', run.data.flushed === 0 && run.data.pending === 0, run.data)
  check('켠 뒤에도 꺼진 동안의 레벨 보상은 월드로 안 나감 (월드 호출 0)', (await mockGrants(sub)).length === 0, (await mockGrants(sub)).length)
  const c = await call('/missions/first_game/claim', { token: tok, body: {} })
  check('첫 게임 미션 보상 받기 → 월드 done, granted 10', c.status === 200 && c.data.granted === 10 && c.data.world?.state === 'done' && c.data.world?.granted === 10, c.data)
  let g = await mockGrants(sub)
  check('월드로 간 지급 1건 (mission, 10)', g.length === 1 && g[0].body.amount === 10 && g[0].body.ref === `mission:${sub}:${g[0].body.ref.split(':')[2]}:first_game`, g.map((x: any) => ({ ...x.body, sub: '<sub>', ref: x.body.ref.replace(sub, '<sub>') })))
  const first = g[0].body
  const row = local(`SELECT status, granted, limited, reason, amount FROM world_grants WHERE user_id=${uid}`)
  check('센터 보낼 목록: 1건 done', row.length === 1 && row[0].status === 'done' && row[0].granted === 10, row)
  // 같은 ref 재전송: 그 한 건을 pending 으로 되돌리고 정리 작업이 다시 보내게 함
  local(`UPDATE world_grants SET status='pending' WHERE user_id=${uid}`)
  local(`UPDATE world_jobs SET last_run=0 WHERE name='flush'`)
  await call('/rankings', { token: tok })
  await new Promise((r) => setTimeout(r, 2500))
  g = await mockGrants(sub)
  const second = g[1]?.body
  check('재전송 1번 더 (총 2회 호출)', g.length === 2, g.length)
  check('재전송은 sub·amount·reason·ref 가 처음과 완전히 같음', !!second && second.sub === first.sub && second.amount === first.amount && second.reason === first.reason && second.ref === first.ref, { reason1: first.reason, reason2: second?.reason, amount1: first.amount, amount2: second?.amount })
  const row2 = local(`SELECT status, granted, attempts FROM world_grants WHERE user_id=${uid}`)
  check('재전송 뒤 다시 done (새 지급 없음)', row2.length === 1 && row2[0].status === 'done' && row2[0].attempts === 2, row2)
  const bal = await (await fetch(MOCK + '/internal/training/balance?sub=' + sub, { headers: { 'x-service-key': v('TRAINING_CREDIT_KEY') } })).json() as any
  check('가짜 월드 잔액 10 그대로 (한 번만 반영)', bal.balance === 10, bal.balance)
}
console.log(`\n${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
