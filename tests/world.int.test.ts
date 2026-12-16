/**
 * 원브레인월드 회원·크레딧 연동 (2026-12-13 확정 지시문) — 실서버 + 가짜 월드 지급 서버(tests/world-mock.mjs)
 *   pm2 start tests/world-mock.mjs --name world-mock ; .dev.vars: WORLD_API_ON=1, WORLD_PAY_BASE=http://127.0.0.1:8899
 *   npx vitest run tests/world.int.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { execSync } from 'node:child_process'
import { newGame, applyMove, previewLines, type GameState, type Move } from '../src/engine/game'
import { SHAPES } from '../src/engine/shapes'
import { canPlace, masksFromCells } from '../src/engine/board'
import { worldRef, parseTime } from '../src/server/world'

const BASE = process.env.BASE || 'http://localhost:3000'
const MOCK = process.env.WORLD_MOCK || 'http://127.0.0.1:8899'
const vars = readFileSync('.dev.vars', 'utf8')
const v = (k: string) => new RegExp('^' + k + '=(\\S+)', 'm').exec(vars)![1]
const ADMIN = v('ADMIN_KEY')
const W_SECRET = v('TRAINING_TOKEN_SECRET_WORLD')
const N_SECRET = v('TRAINING_TOKEN_SECRET')

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (payload: object, secret: string) => {
  const p = b64u(JSON.stringify(payload))
  return p + '.' + b64u(createHmac('sha256', secret).update(p).digest())
}
/** 월드 쪽 계산 그대로: "w" + HMAC(secret, "training-sub:" + 회원번호) 앞 16바이트 */
const wSub = (memberNo: string) => 'w' + createHmac('sha256', W_SECRET).update('training-sub:' + memberNo).digest('hex').slice(0, 32)
const wTicket = (memberNo: string, nick: string, extra: object = {}) => sign({ sub: wSub(memberNo), nick, role: 'member', aud: 'training', exp: Date.now() + 600000, ...extra }, W_SECRET)

async function call(path: string, opts: { method?: string; body?: unknown; token?: string; admin?: boolean } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: 'Bearer ' + opts.token } : {}), ...(opts.admin ? { 'x-admin-key': ADMIN } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  })
  return { status: res.status, data: (await res.json().catch(() => ({}))) as any }
}
const ctl = (b: object) => fetch(MOCK + '/__ctl', { method: 'POST', body: JSON.stringify(b) })
const mockLog = async () => (await (await fetch(MOCK + '/__log')).json()) as any

function bot(s: GameState): Move | null {
  let best: Move | null = null
  let bs = -1
  for (let k = 0; k < 3; k++) {
    const p = s.tray[k]
    if (!p) continue
    const sh = SHAPES[p.shape]
    const m = masksFromCells(s.cells)
    for (let r = 0; r <= 8 - sh.h; r++)
      for (let c = 0; c <= 8 - sh.w; c++) {
        if (!canPlace(m, sh, r, c)) continue
        const l = previewLines(s, k, r, c)!
        const sc = (l.rows.length + l.cols.length) * 100 + sh.size + (r * 8 + c) * 0.001
        if (sc > bs) { bs = sc; best = [k, r, c] }
      }
  }
  return best
}
async function playGame(token: string) {
  const s = await call('/sessions', { token, body: { mode: 'flow' } })
  expect(s.status).toBe(200)
  const st = newGame(s.data.seed, 'flow')
  const moves: Move[] = []
  while (!st.over) { const mv = bot(st)!; applyMove(st, mv); moves.push(mv) }
  const r = await call(`/sessions/${s.data.sessionId}/submit`, { token, body: { moves, score: st.score, engineVersion: s.data.engineVersion } })
  expect(r.status).toBe(200)
  return r.data
}
// Random short rounds can finish below the 100 XP threshold.
async function earnLevel(token:string) {
  for (let i=0; i<10; i++) {
    const g = await playGame(token)
    expect(g.status).toBe('verified')
    const lv = g.rewards.find((x:any) => String(x.reason).includes('레벨'))
    if (lv) return lv
  }
  throw new Error('레벨 상승 보상 누락')
}
const rnd = () => Math.random().toString(36).slice(2, 10)

let prevSettings: any = null
beforeAll(async () => {
  const h = await fetch(MOCK + '/__log').catch(() => null)
  expect(h?.ok, 'world mock must be running').toBe(true)
  await ctl({ reset: true })
  prevSettings = (await call('/admin/settings', { admin: true })).data
  await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: 0, rateLimitPerMin: 1000 } })
})
afterAll(async () => {
  if (prevSettings) await call('/admin/settings', { method: 'PUT', admin: true, body: { minMsPerMove: prevSettings.minMsPerMove, rateLimitPerMin: prevSettings.rateLimitPerMin } })
})

describe('월드 회신 형식 (2026-12-13 확정)', () => {
  it('withdrawn_at · purge_after 는 ISO 8601 UTC 문자열', () => {
    expect(parseTime('2026-12-13T05:21:00Z')).toBe(Date.UTC(2026, 11, 13, 5, 21, 0))
    expect(parseTime('2027-01-12T05:21:00Z')! - parseTime('2026-12-13T05:21:00Z')!).toBe(30 * 86400000)
  })
})

describe('월드 ref 변환 (unit)', () => {
  it('회원 번호 대신 sub, 월드 표의 접두어', () => {
    const sub = 'w' + 'a'.repeat(32)
    expect(worldRef('mission:12:2026-12-13:first_game', sub)).toBe(`mission:${sub}:2026-12-13:first_game`)
    expect(worldRef('levelup:12:3', sub)).toBe(`level:${sub}:3`)
    expect(worldRef('best:12:2026-12-13', sub)).toBe(`best:${sub}:2026-12-13`)
    expect(worldRef('weekly:12:2026-W50', sub)).toBe(`weekly:${sub}:2026-W50`)
    expect(worldRef('admin:12:x', sub)).toBeNull()
  })
})

describe('w 입장권 (provider world)', () => {
  it('월드 회원으로 로그인 · 손님 기록은 옮기지 않음 · 닉네임은 월드 것', async () => {
    const guest = (await call('/auth/guest', { body: {} })).data
    const r = await call('/auth/member', { body: { ticket: wTicket('m-' + rnd(), '김월드') }, token: guest.token })
    expect(r.status).toBe(200)
    expect(r.data.user.provider).toBe('world')
    expect(r.data.user.nickname).toBe('김월드')
    expect(r.data.upgraded).toBe(false)
    expect(r.data.user.id).not.toBe(guest.user.id) // 손님 계정은 그대로 남음
    expect((await call('/me', { token: guest.token })).status).toBe(200) // 손님 기록 지우지 않음
    expect((await call('/me', { method: 'PATCH', token: r.data.token, body: { nickname: '바꿔요' } })).data.error).toBe('nickname_managed')
  })
  it('예전 주소(/auth/neuro)로 보내도 w 입장권을 받음 · 한 번만 · 서명/용도/만료 검사', async () => {
    const no = 'm-' + rnd()
    const t = wTicket(no, '박월드')
    expect((await call('/auth/neuro', { body: { ticket: t } })).status).toBe(200)
    expect((await call('/auth/member', { body: { ticket: t } })).data.error).toBe('ticket_used')
    // 뉴로메트릭 키로 서명한 w 입장권 → 거절 (키 섞임 방지)
    expect((await call('/auth/member', { body: { ticket: sign({ sub: wSub(no), nick: 'x', role: 'member', aud: 'training', exp: Date.now() + 60000 }, N_SECRET) } })).data.error).toBe('invalid_ticket')
    // 월드 키로 서명한 n 입장권 → 거절
    expect((await call('/auth/member', { body: { ticket: sign({ sub: 'n' + 'b'.repeat(32), nick: 'x', role: 'member', aud: 'training', exp: Date.now() + 60000 }, W_SECRET) } })).status).toBe(401)
    expect((await call('/auth/member', { body: { ticket: wTicket(no, 'x', { aud: 'hitel' }) } })).data.error).toBe('wrong_audience')
    expect((await call('/auth/member', { body: { ticket: wTicket(no, 'x', { exp: Date.now() - 1 }) } })).data.error).toBe('ticket_expired')
  })
  it('같은 월드 회원 → 다른 기기에서도 같은 계정, 닉네임 갱신', async () => {
    const no = 'm-' + rnd()
    const a = await call('/auth/member', { body: { ticket: wTicket(no, '최월드') } })
    const b = await call('/auth/member', { body: { ticket: wTicket(no, '최월드짱') } })
    expect(b.data.user.id).toBe(a.data.user.id)
    expect(b.data.user.nickname).toBe('최월드짱')
  })
})

describe('월드 지갑 지급 (x-service-key, 같은 ref 한 번만, 하루 한도)', () => {
  let tok = ''
  let sub = ''
  beforeAll(async () => {
    const no = 'm-' + rnd()
    sub = wSub(no)
    const r = await call('/auth/member', { body: { ticket: wTicket(no, '지급시험') } })
    tok = r.data.token
    await ctl({ register: [sub] }) // 월드가 입장권 발급 때 sub 짝을 저장한 것과 같음
  })

  it('한도 0 → 레벨 업 보상은 로컬에만, 월드는 limited (게임은 정상)', async () => {
    await ctl({ cap: 0 })
    const lv = await earnLevel(tok)
    expect(lv.world).toMatchObject({ state: 'done', granted: 0, limited: true })
    const log = await mockLog()
    const call1 = log.log.find((x: any) => x.path === '/internal/training/grant' && x.body?.ref?.startsWith('level:'))
    expect(call1.keyOk).toBe(true)
    expect(call1.body.ref).toContain(sub)
    expect(call1.body.reason).toBe('level_up')
  })

  it('월드가 잠시 busy → 보관했다가 같은 ref 로 다시 보내 한 번만 반영', async () => {
    await ctl({ cap: 1500, failNext: { error: 'busy', status: 503, count: 1 } })
    const before = (await mockLog()).wallets[sub]
    const m = await call('/missions', { token: tok })
    const done = m.data.missions.find((x: any) => x.done && !x.claimed)
    expect(done, 'a finished mission after one game').toBeTruthy()
    const c = await call(`/missions/${done.id}/claim`, { token: tok, body: {} })
    expect(c.status).toBe(200)
    expect(c.data.world.state).toBe('pending')
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.flushed).toBeGreaterThanOrEqual(1)
    const log = await mockLog()
    const sent = log.log.filter((x: any) => x.body?.ref?.startsWith('mission:' + sub))
    expect(sent.length).toBe(2) // 실패 1번 + 재전송 1번, 같은 ref
    expect(new Set(sent.map((x: any) => x.body.ref)).size).toBe(1)
    expect(log.wallets[sub]).toBe(before + c.data.granted)
    expect((await call(`/missions/${done.id}/claim`, { token: tok, body: {} })).data.error).toBe('already_claimed')
    const run2 = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run2.data.pending).toBe(0)
    expect((await mockLog()).wallets[sub]).toBe(before + c.data.granted) // 두 번 들어가지 않음
  })

  /** 전송 실패(거절 아님) → 보관했다가 같은 sub·amount·reason·ref 로 다시 보냄, 월드에는 한 번만 (2026-12-13 월드 질문) */
  async function sendFailCase(label: string, fail: object, opts: { slow?: boolean } = {}) {
    const no = 'm-' + rnd()
    const s2 = wSub(no)
    const t2 = (await call('/auth/member', { body: { ticket: wTicket(no, label) } })).data.token
    await ctl({ register: [s2] })
    await playGame(t2) // 레벨 보상은 정상 전송 (실패 설정 전)
    const before = (await mockLog()).wallets[s2]
    if (opts.slow) await ctl({ slowNext: { count: 1, ms: 6000 } })
    else await ctl({ failNext: { count: 1, ...fail } })
    const c = await call('/missions/first_game/claim', { token: t2, body: {} })
    expect(c.status, label + ': 게임 쪽 보상은 정상').toBe(200)
    expect(c.data.world.state, label + ': 결과를 모르니 보관(pending)').toBe('pending')
    if (opts.slow) await new Promise((r) => setTimeout(r, 2500)) // 늦은 응답이 끝날 때까지
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.pending, label + ': 재전송 뒤 보관 0').toBe(0)
    const log = await mockLog()
    const sent = log.log.filter((x: any) => x.path === '/internal/training/grant' && x.body?.ref?.startsWith('mission:' + s2))
    expect(sent.length, label + ': 처음 1번 + 재전송 1번').toBe(2)
    const keyOf = (b: any) => JSON.stringify([b.sub, b.amount, b.reason, b.ref])
    expect(new Set(sent.map((x: any) => keyOf(x.body))).size, label + ': sub·amount·reason·ref 똑같음').toBe(1)
    expect(sent[0].body.reason).toBe('mission')
    expect(log.wallets[s2], label + ': 월드에는 한 번만').toBe(before + 10)
    return sent
  }
  it('전송 실패: 5xx(JSON 아닌 화면) → 같은 ref 로 다시 보내 한 번만', async () => {
    await sendFailCase('오류502', { mode: 'raw', status: 502 })
  })
  it('전송 실패: 연결 끊김(응답 없음) → 같은 ref 로 다시 보내 한 번만', async () => {
    await sendFailCase('끊김', { mode: 'drop' })
  })
  it('전송 실패: 월드는 처리했지만 응답이 늦어 시간 초과(4초) → 재전송은 duplicate, 한 번만', async () => {
    const sent = await sendFailCase('늦음', {}, { slow: true })
    expect(sent[0].slow).toBe(true)
  }, 30000)
  it('월드 TRAINING_API 닫힘(404 not_found) · 서비스 키 틀림(401 unauthorized) → 거절이 아니라 다시 보냄, 같은 ref 로 한 번만', async () => {
    await sendFailCase('월드닫힘', { error: 'not_found', status: 404 })
    await sendFailCase('키틀림', { error: 'unauthorized', status: 401 })
  })
  it('404 라도 unknown_sub 는 거절 → 다시 보내지 않음 (이름으로 구분)', async () => {
    const no = 'm-' + rnd()
    const t4 = (await call('/auth/member', { body: { ticket: wTicket(no, '미등록2') } })).data.token // 월드에 sub 등록 안 함
    await playGame(t4)
    const c = await call('/missions/first_game/claim', { token: t4, body: {} })
    expect(c.data.world.state).toBe('failed')
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.pending).toBe(0)
  })
  it('limited:true 로 일부만(또는 0) 들어가면 그 건은 끝 — 부족분을 새 ref 로 보내지 않음', async () => {
    const no = 'm-' + rnd()
    const s5 = wSub(no)
    const t5 = (await call('/auth/member', { body: { ticket: wTicket(no, '한도') } })).data.token
    await ctl({ register: [s5] })
    await playGame(t5)
    const used = (await mockLog()).dayUsed[s5] || 0
    await ctl({ cap: used + 4 }) // 남은 한도 4 → 미션 10 중 4만
    const c = await call('/missions/first_game/claim', { token: t5, body: {} })
    expect(c.data.world).toMatchObject({ state: 'done', granted: 4, limited: true })
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.pending).toBe(0)
    await ctl({ cap: 1500 })
    await call('/admin/world/run', { method: 'POST', admin: true })
    const sent = (await mockLog()).log.filter((x: any) => x.path === '/internal/training/grant' && x.body?.sub === s5 && x.body?.ref?.startsWith('mission:'))
    expect(sent.length).toBe(1) // 다시 보내지도, 새 ref 로 보내지도 않음
  })
  it('전송 실패는 7일 동안 다시 보내고, 7일이 지나면 멈춤 (failed)', async () => {
    const no = 'm-' + rnd()
    const s3 = wSub(no)
    const t3 = (await call('/auth/member', { body: { ticket: wTicket(no, '계속실패') } })).data.token
    await ctl({ register: [s3] })
    await playGame(t3)
    await ctl({ failNext: { count: 100, mode: 'raw', status: 503 } })
    expect((await call('/missions/first_game/claim', { token: t3, body: {} })).data.world.state).toBe('pending')
    let last: any = null
    for (let i = 0; i < 35; i++) last = (await call('/admin/world/run', { method: 'POST', admin: true })).data
    expect(last.pending).toBeGreaterThanOrEqual(1) // 35번 실패해도 7일 안이면 계속 기다림
    // 7일 지난 것으로 만들기 (로컬 DB 만)
    execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "UPDATE world_grants SET created_at = created_at - 8*86400000 WHERE sub='${s3}'"`, { stdio: 'ignore' })
    last = (await call('/admin/world/run', { method: 'POST', admin: true })).data
    await ctl({ failNext: { count: 0 } })
    expect(last.pending).toBe(0)
  }, 120000)

  it('한 번에 150 초과 금액: 설정으로 못 넣고(400), DB 에 직접 들어가도 월드로 보내지 않음 (2026-12-13 월드 요청)', async () => {
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { levelUpReward: 151 } })).status).toBe(400)
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { weeklyRankRewards: [200] } })).status).toBe(400)
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { missionRewards: { first_game: 500 } } })).status).toBe(400)
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 1501 } })).status).toBe(400)
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { levelUpReward: 150 } })).status).toBe(200)
    // DB 에 직접 200 을 넣은 경우 (로컬 DB 만). 하루 한도가 150 이면 200 이 150 으로 깎이므로 1,500 으로 올려 둠
    expect((await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 1500 } })).status).toBe(200)
    execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT INTO settings (key, value, updated_at) VALUES ('levelUpReward','200',0) ON CONFLICT(key) DO UPDATE SET value='200'"`, { stdio: 'ignore' })
    const no = 'm-' + rnd()
    const s6 = wSub(no)
    const t6 = (await call('/auth/member', { body: { ticket: wTicket(no, '상한') } })).data.token
    await ctl({ register: [s6] })
    const lv = await earnLevel(t6)
    expect(lv.world.state).toBe('failed')
    const sent = (await mockLog()).log.filter((x: any) => x.path === '/internal/training/grant' && x.body?.sub === s6 && x.body?.ref?.startsWith('level:'))
    expect(sent.length).toBe(0)
    await call('/admin/settings', { method: 'PUT', admin: true, body: { levelUpReward: 20, dailyCreditCap: 150 } })
  })
  it('센터 하루 한도: DB 에 1,500 보다 큰 값이 있어도 1,500 으로 씀', async () => {
    execSync(`npx wrangler d1 execute brain-touch-games-db --local --command "INSERT INTO settings (key, value, updated_at) VALUES ('dailyCreditCap','99999',0) ON CONFLICT(key) DO UPDATE SET value='99999'"`, { stdio: 'ignore' })
    expect((await call('/admin/settings', { admin: true })).data.dailyCreditCap).toBe(1500)
    await call('/admin/settings', { method: 'PUT', admin: true, body: { dailyCreditCap: 150 } })
  })

  it('내 기록은 본인에게 확정 지급된 금액만 집계한다', async () => {
    const path = '/training/payouts?period=all'
    expect((await call(path)).status).toBe(401)
    expect((await call('/training/payouts?period=no',{token:tok})).status).toBe(400)
    const r = await call(path,{token:tok})
    expect(r.status).toBe(200)
    expect(r.data.summary.total).toBeGreaterThan(0)
    expect(r.data.first.paid).toBeGreaterThan(0)
    expect(r.data.summary.total).toBe((await mockLog()).wallets[sub] - 1000)
    const byTraining = await call('/training/payouts?period=week',{token:tok})
    const weekTotal = byTraining.data.distribution.filter((v:any)=>v.day>=byTraining.data.week)
      .reduce((n:number,v:any)=>n+v.paid,0)
    expect(weekTotal).toBe(byTraining.data.summary.total)
    expect(JSON.stringify(r.data)).not.toContain(sub)
    const items = [...r.data.items]
    let cursor = r.data.next
    while (cursor) {
      const page = await call(path+'&cursor='+cursor,{token:tok})
      items.push(...page.data.items)
      cursor = page.data.next
    }
    expect(items.length).toBe(r.data.summary.entries)
    expect(items.reduce((n,x)=>n+x.paid,0)).toBe(r.data.summary.total)
    expect(items.at(-1).day <= r.data.first.day).toBe(true)
  })
  it('잔액 조회 (화면 표시용)', async () => {
    const b = await call('/world/balance', { token: tok })
    expect(b.data).toMatchObject({ linked: true, on: true })
    expect(b.data.balance).toBe((await mockLog()).wallets[sub])
    expect(typeof b.data.dayLeft).toBe('number')
  })

  it('입장권 짝이 없는 sub(unknown_sub) → 다시 보내지 않음, 게임은 정상', async () => {
    const r = await call('/auth/member', { body: { ticket: wTicket('m-' + rnd(), '미등록') } })
    const lv = await earnLevel(r.data.token)
    expect(lv.world.state).toBe('failed')
  })

  it('뉴로메트릭(n) · 손님은 월드로 보내지 않음', async () => {
    const before = (await mockLog()).log.length
    const guest = (await call('/auth/guest', { body: {} })).data.token
    const g = await playGame(guest)
    expect((g.rewards || []).every((x: any) => !x.world)).toBe(true)
    expect((await mockLog()).log.filter((x: any) => x.path === '/internal/training/grant').length).toBe((await mockLog()).log.slice(0, before).filter((x: any) => x.path === '/internal/training/grant').length)
  })
})

describe('탈퇴 확인 → 바로 숨김, 30일 뒤 삭제', () => {
  it('withdrawn: 순위에서 숨김 · 로그인 막힘 · 재입장 거절 · purge_after 지나면 기록 삭제', async () => {
    const noA = 'm-' + rnd()
    const noB = 'm-' + rnd()
    const A = (await call('/auth/member', { body: { ticket: wTicket(noA, '탈퇴예정') } })).data
    const B = (await call('/auth/member', { body: { ticket: wTicket(noB, '탈퇴완료') } })).data
    await ctl({ register: [wSub(noA), wSub(noB)] })
    await playGame(A.token)
    await playGame(B.token)
    const viewer = (await call('/auth/guest', { body: {} })).data.token
    let rk = await call('/rankings?period=day', { token: viewer })
    expect((await call('/rankings?period=day', { token: A.token })).data.me?.userId).toBe(A.user.id) // 탈퇴 전에는 순위에 있음 (top 50 밖일 수 있어 본인 순위로 확인)

    const now = Date.now()
    await ctl({
      statuses: {
        [wSub(noA)]: { status: 'withdrawn', withdrawn_at: new Date(now - 86400000).toISOString(), purge_after: new Date(now + 29 * 86400000).toISOString() },
        [wSub(noB)]: { status: 'withdrawn', withdrawn_at: new Date(now - 31 * 86400000).toISOString(), purge_after: new Date(now - 86400000).toISOString() },
      },
    })
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.status.withdrawn).toBeGreaterThanOrEqual(2)
    expect(run.data.purged).toBeGreaterThanOrEqual(1)

    rk = await call('/rankings?period=day', { token: viewer })
    expect(rk.data.top.some((r: any) => r.userId === A.user.id || r.userId === B.user.id)).toBe(false)
    for (const g of ['memory', 'bubble', 'hidden', 'stroop']) expect((await call(`/${g}/rankings?period=week`, { token: viewer })).status).toBe(200)
    expect((await call('/me', { token: A.token })).status).toBe(401)
    expect((await call('/auth/member', { body: { ticket: wTicket(noA, '다시') } })).data.error).toBe('member_inactive')
    // B 는 purge_after 가 지나 기록이 지워짐 → 같은 회원이 다시 오면 새 계정
    const B2 = await call('/auth/member', { body: { ticket: wTicket(noB, '새로') } })
    expect(B2.status).toBe(200)
    expect(B2.data.user.id).not.toBe(B.user.id)
    expect(B2.data.created).toBe(true)
  })

  it('suspended: 기록 유지, 지급만 거절 (member_inactive)', async () => {
    const no = 'm-' + rnd()
    const r = (await call('/auth/member', { body: { ticket: wTicket(no, '정지시험') } })).data
    await ctl({ register: [wSub(no)], statuses: { [wSub(no)]: { status: 'suspended' } } })
    const lv = await earnLevel(r.token)
    expect(lv.world.state).toBe('failed')
    expect((await call('/me', { token: r.token })).status).toBe(200)
  })

  it('상태 확인 suspended · unknown: 기록 유지·숨기지 않음·로그인 그대로, 다시 active 가 되면 되돌아옴 (2026-12-13 월드 요청)', async () => {
    const noS = 'm-' + rnd()
    const noU = 'm-' + rnd()
    const S = (await call('/auth/member', { body: { ticket: wTicket(noS, '정지확인') } })).data
    const U = (await call('/auth/member', { body: { ticket: wTicket(noU, '모름확인') } })).data
    await ctl({ register: [wSub(noS)], statuses: { [wSub(noS)]: { status: 'suspended' } } }) // noU 는 월드가 모르는 sub → unknown
    await playGame(S.token)
    await playGame(U.token)
    const run = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run.data.status.error).toBeUndefined()
    expect(run.data.status.suspended).toBeGreaterThanOrEqual(1)
    expect(run.data.status.unknown).toBeGreaterThanOrEqual(1)
    const viewer = (await call('/auth/guest', { body: {} })).data.token
    expect(viewer).toBeTruthy()
    expect((await call('/rankings?period=day', { token: S.token })).data.me?.userId).toBe(S.user.id) // 숨기지 않음 (본인 순위로 확인)
    expect((await call('/rankings?period=day', { token: U.token })).data.me?.userId).toBe(U.user.id)
    expect((await call('/me', { token: S.token })).status).toBe(200) // 로그인 그대로
    expect((await call('/me', { token: U.token })).status).toBe(200)
    expect((await call('/auth/member', { body: { ticket: wTicket(noS, '정지확인') } })).status).toBe(200) // 재입장 가능
    // 다시 active
    await ctl({ statuses: { [wSub(noS)]: { status: 'active' } } })
    const run2 = await call('/admin/world/run', { method: 'POST', admin: true })
    expect(run2.data.status.error).toBeUndefined()
    const g = await playGame(S.token)
    expect(g.status).toBe('verified')
  })

  it('관리자 실행 주소는 관리자 키 없이는 403', async () => {
    expect((await call('/admin/world/run', { method: 'POST' })).status).toBe(403)
  })
})
