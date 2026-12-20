// 불사의 문 서버(/api) 시험. 로컬 wrangler pages dev 에 대고 돌린다.
//   API=http://127.0.0.1:3200 SECRET=<.dev.vars 의 GATE_TICKET_SECRET> node tests/api.mjs
import crypto from 'node:crypto'

const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
const SECRET = process.env.SECRET || ''
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function call(method, path, body, token) {
  const r = await fetch(API + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const b64u = b => Buffer.from(b).toString('base64url')
function ticket(p, secret = SECRET) {
  const head = b64u(JSON.stringify(p))
  return head + '.' + b64u(crypto.createHmac('sha256', secret).update(head).digest())
}
const jid = () => 'j' + crypto.randomBytes(8).toString('hex')

// 손님
const g = await call('POST', '/guest')
ok(g.status === 200 && /^[a-f0-9]{64}$/.test(g.j.token) && g.j.me.member === false, '손님 토큰 발급')
const T = g.j.token
ok((await call('GET', '/me')).status === 401, '토큰 없이 /me → 401')

// 여정: 연꽃 7 + 황금 연꽃 1(3) + 보석 2(4) = 14
const id1 = jid()
const j1 = await call('POST', '/journey', { id: id1, sec: 260, lotus: 7, items: { golden: 1, gem: 2, scroll: 1, bogus: 5 }, char: 'monk', ver: 'test', quiz: [{ id: 'q001', ok: true, tries: 1, hints: 0 }] }, T)
ok(j1.status === 200 && j1.j.credit === 14 && j1.j.me.credits === 14 && j1.j.me.journeys === 1, `여정 저장 · 크레딧 서버 계산 14 (${j1.j?.credit})`)
const j1b = await call('POST', '/journey', { id: id1, sec: 260, lotus: 7, items: {} }, T)
ok(j1b.j.dup === true && j1b.j.me.credits === 14 && j1b.j.me.journeys === 1, '같은 여정 두 번 → 한 번만')
const j2 = await call('POST', '/journey', { id: jid(), sec: 30, lotus: 10, items: { golden: 2 } }, T)
ok(j2.j.credit === 0 && j2.j.me.credits === 14 && j2.j.me.journeys === 2, '너무 짧은 여정(30초) → 기록만, 크레딧 0')
const j3 = await call('POST', '/journey', { id: jid(), sec: 200, lotus: 99, items: { golden: 9 } }, T)
ok(j3.j.credit === 16, `연꽃·아이템 수는 최대치로 자름 (10+3×2=16, 받은 값 ${j3.j?.credit})`)
ok((await call('POST', '/journey', { id: 'x', sec: 200, lotus: 1 }, T)).status === 400, '이상한 여정 id → 400')
ok((await call('GET', '/me', null, T)).j.me.bestSec === 200, '가장 빠른 기록(60초 이상만) 200초')

// 신고
const rp = await call('POST', '/report', { list: [{ id: 'q001', version: 1, reason: '답이 둘' }, { id: '<bad>', reason: 'x' }] }, T)
ok(rp.j.saved === 1, '문제 신고 저장(형식 틀린 건 버림)')

// 회원 입장권
if (SECRET) {
  const sub = 'w' + crypto.randomBytes(16).toString('hex')
  const bad = await call('POST', '/enter', { ticket: ticket({ aud: 'gate', sub, nick: '혜화', exp: Date.now() + 60000 }, 'wrong-secret-wrong-secret-wrong-secret') })
  ok(bad.status === 400 && bad.j.error === 'invalid_ticket', '서명 틀린 입장권 → 거절')
  ok((await call('POST', '/enter', { ticket: ticket({ aud: 'training', sub, exp: Date.now() + 60000 }) })).j.error === 'wrong_audience', '다른 곳(트레이닝센터)용 입장권 → 거절')
  ok((await call('POST', '/enter', { ticket: ticket({ aud: 'gate', sub, exp: Date.now() - 1000 }) })).j.error === 'ticket_expired', '지난 입장권 → 거절')
  ok((await call('POST', '/enter', { ticket: ticket({ aud: 'gate', sub, exp: Date.now() + 3600000 }) })).j.error === 'invalid_ticket', '너무 먼 만료 시각 → 거절')
  // 이 손님(크레딧 30)이 회원이 됨
  const e1 = await call('POST', '/enter', { ticket: ticket({ aud: 'gate', sub, nick: '혜화', exp: Date.now() + 60000 }) }, T)
  ok(e1.status === 200 && e1.j.me.member && e1.j.me.credits === 30 && e1.j.me.nickname === '혜화', `손님 → 회원, 크레딧 그대로 (${e1.j?.me?.credits})`)
  // 다른 기기(새 손님)에서 여정 1번 하고 같은 회원으로 들어오면 합쳐짐
  const g2 = (await call('POST', '/guest')).j.token
  await call('POST', '/journey', { id: jid(), sec: 300, lotus: 2, items: {} }, g2)
  const e2 = await call('POST', '/enter', { ticket: ticket({ aud: 'gate', sub, nick: '혜화', exp: Date.now() + 60000 }) }, g2)
  ok(e2.j.me.credits === 32 && e2.j.me.journeys === 4, `다른 기기 손님 기록이 회원에게 합쳐짐 (크레딧 ${e2.j?.me?.credits}, 여정 ${e2.j?.me?.journeys})`)
  ok((await call('GET', '/me', null, g2)).j.me.member === true, '합친 뒤 옛 손님 토큰도 회원으로 보임')
  ok((await call('GET', '/me', null, e2.j.token)).j.me.credits === 32, '새 회원 토큰으로 /me')
} else console.log('SKIP 입장권 시험 (SECRET 없음)')


// v24 함께 걷기
const A = (await call('POST', '/guest')).j.token, B = (await call('POST', '/guest')).j.token
ok((await call('POST', '/presence', { d: 10, x: 0 })).status === 401, '함께 걷기: 토큰 없이 → 401')
ok((await call('POST', '/presence', { d: 'x', x: 0 }, A)).status === 400, '함께 걷기: 이상한 자리 → 400')
const pa = await call('POST', '/presence', { d: 10, x: 0.5, stage: 1, clip: 'walk', moving: true, char: 'tiger' }, A)
ok(pa.status === 200 && Array.isArray(pa.j.others), '함께 걷기: 내 자리 알리기')
const pb = await call('POST', '/presence', { d: 12, x: -0.5, stage: 1, clip: 'walk', moving: false, char: '<x>', bow: true }, B)
const seenA = pb.j.others.find(o => o.char === 'tiger')
ok(seenA && Math.abs(seenA.d - 10) < 0.01 && seenA.name === null && /^[a-f0-9]{12}$/.test(seenA.id) && !('player_id' in seenA), `함께 걷기: 다른 수행자가 보임(손님 이름 없음, 임시 번호만) · 지금 ${pb.j.online}명`)
const pa2 = await call('POST', '/presence', { d: 11, x: 0.5, clip: 'hapjang', moving: false, char: 'tiger', bow: true }, A)
const seenB = pa2.j.others.find(o => Math.abs(o.d - 12) < 0.01)
ok(seenB && seenB.char === 'monk' && seenB.bowAgo !== null && seenB.bowAgo < 5000, '함께 걷기: 합장 시각이 전해짐 · 이상한 아이 이름은 동자승으로')
ok(!pa2.j.others.some(o => o.id === seenA.id && o.d === 11), '함께 걷기: 나는 목록에 없음')

// v28 인연의 가르침: 가르침 상태가 함께 걷는 사람에게 보이고, 세계가 다르면 안 보이며, 배움 보상은 하루 한 번
const pa3 = await call('POST', '/presence', { d: 11, x: 0.5, clip: 'sit', moving: false, char: 'tiger', world: 1, learn: 'T04:q:2' }, A)
ok(/^[a-f0-9]{12}$/.test(pa3.j.you) && pa3.j.you === seenA.id, `가르침: 서버가 내 임시 번호를 알려 줌 (${pa3.j.you})`)
const pb3 = await call('POST', '/presence', { d: 12, x: -0.5, clip: 'sit', moving: false, char: 'monk', world: 1, learn: '<script>' }, B)
ok(pb3.j.others.find(o => o.id === seenA.id)?.learn === 'T04:q:2', '가르침: 길벗이 고른 답(T04:q:2)이 전해짐')
ok((await call('POST', '/presence', { d: 11, x: 0.5, world: 1 }, A)).j.others.find(o => o.id === pb3.j.you)?.learn === null, '가르침: 이상한 상태 값은 버림')
const pc = await call('POST', '/presence', { d: 11, x: 0, world: 3 }, B)
ok(!pc.j.others.some(o => o.id === seenA.id), '함께 걷기: 다른 세계(제3세계)에 있으면 서로 안 보임')
const lid = () => 'l' + crypto.randomBytes(8).toString('hex')
const L0 = (await call('GET', '/me', null, A)).j.me.credits
const l1 = await call('POST', '/learn', { id: lid(), t: 'T04', ok: true, with: 1, both: true }, A)
ok(l1.status === 200 && l1.j.credit === 2 && l1.j.me.credits === L0 + 2, `배움 저장 · 함께 맞혀 크레딧 2 (${l1.j?.credit})`)
const id2 = lid()
const l2 = await call('POST', '/learn', { id: id2, t: 'T04', ok: true, with: 1, both: true }, A)
ok(l2.j.credit === 0 && l2.j.me.credits === L0 + 2, '같은 가르침 같은 날 두 번째 → 기록만, 크레딧 0')
ok((await call('POST', '/learn', { id: id2, t: 'T04' }, A)).j.dup === true, '같은 배움 id 두 번 → 한 번만')
const l3 = await call('POST', '/learn', { id: lid(), t: 'T01', ok: false, with: 0, both: true }, A)
ok(l3.j.credit === 1, '혼자 배움 → 크레딧 1(함께 맞힘 보너스 없음)')
await call('POST', '/learn', { id: lid(), t: 'T02', ok: true, with: 0 }, A)
const l5 = await call('POST', '/learn', { id: lid(), t: 'T03', ok: true, with: 0 }, A)
ok(l5.j.credit === 0, '하루 보상은 가르침 3번까지(네 번째는 0)')
ok((await call('POST', '/learn', { id: lid(), t: 'X1' }, A)).status === 400, '이상한 가르침 번호 → 400')

console.log(`${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
