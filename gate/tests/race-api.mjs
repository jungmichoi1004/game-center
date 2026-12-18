// v30 5단계 지혜 경주 서버 시험: 경기방 만들기·들어오기·방장만 출발·출발 뒤 못 들어옴·출발 전 못 움직임·빠르기 자르기·
// 정답 확인 뒤 도착·도착 안 하고 끝내기 거절·응원(3초 제한)·나가기·경기 끝·순위·재경주·다시 들어오기(끊김 복구)
//   로컬 wrangler pages dev(D1 local, migrations 0001~0005):  API=http://127.0.0.1:3200 node tests/race-api.mjs   (약 40초)
import fs from 'node:fs'
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function call(path, body, token) {
  const r = await fetch(API + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const guest = async () => (await call('/guest')).j.token
const W1 = JSON.parse(fs.readFileSync(new URL('../content/w1.json', import.meta.url))).questions
const q = W1.find(x => (x.type ?? 'choice') === 'choice'), ord = q.choices.map((_, i) => i)

const A = await guest(), B = await guest(), C = await guest(), D = await guest()
ok((await call('/race', {})).status === 401, '토큰 없이 경기방 → 401')
const mk = await call('/race', { world: 3, name: '연꽃<b>', char: 'girl' }, A)
const code = mk.j?.room?.code
ok(mk.status === 200 && /^[A-HJKMNP-Z2-9]{5}$/.test(code) && mk.j.room.host && mk.j.room.world === 3 && mk.j.players.length === 1, `경기방 만들기 → ${code} (방장, 제3세계)`)
ok(mk.j.players[0].name === '연꽃b', `이름에서 이상한 글자 뺌 → 「${mk.j.players[0].name}」`)
const jb = await call(`/race/${code}/join`, { name: '', char: 'boy' }, B)
ok(jb.status === 200 && jb.j.players.length === 2 && !jb.j.room.host && jb.j.players[1].name === '수행자 2', `들어오기 → 2명, 이름 없으면 「${jb.j?.players?.[1]?.name}」`)
ok((await call('/race/ZZZZZ/join', {}, C)).status === 404, '없는 경기방 → 404')
ok((await call(`/race/${code}/start`, {}, B)).j.error === 'not_host', '방장 아닌 사람 출발 → 거절')
const st = await call(`/race/${code}/start`, {}, A)
const startAt = st.j.room.startAt
ok(st.status === 200 && st.j.room.state === 'run' && startAt - st.j.now >= 4900 && st.j.room.seed > 0, `출발 → 5초 뒤 동시 출발(서버 시각), 씨앗 ${st.j.room.seed}`)
ok((await call(`/race/${code}/join`, {}, D)).j.error === 'started', '출발한 뒤에는 새로 못 들어옴')
const t0 = await call(`/race/${code}/tick`, { d: 30, x: 0.4, phase: 'run' }, A)
ok(t0.j.me.d <= 0.5, `출발 신호 전 앞으로 30m → 서버가 ${t0.j.me.d}m 로 자름`)
await sleep(startAt - Date.now() + 300)
// B: 한 번에 관문으로 순간 이동 → 잘림
await call(`/race/${code}/tick`, { d: 1, phase: 'run' }, B); await sleep(1000)
const tb = await call(`/race/${code}/tick`, { d: 114, phase: 'run' }, B)
ok(tb.j.me.d < 12, `1초 만에 114m → 서버가 ${tb.j.me.d.toFixed(1)}m 로 자름`)
ok((await call(`/race/${code}/finish`, { qid: q.id, order: ord, pick: 0, at: Date.now() }, B)).j.error === 'not_arrived', '관문에 닿지 않고 도착 → 거절')
// A: 초속 5m 로 정직하게 달림(약 23초) + 관문 물음
let d = 0
while (d < 114) { await sleep(1000); d = Math.min(114, d + 5); await call(`/race/${code}/tick`, { d, x: 0.4, clip: 'walk', phase: d >= 114 ? 'quiz' : 'run' }, A) }
await sleep(2500)
const wrong = await call(`/race/${code}/finish`, { qid: q.id, order: ord, pick: 1, at: Date.now() }, A)
ok(wrong.status === 400 && wrong.j.error === 'wrong', '틀린 답으로 도착 → 거절(서버가 정답 확인)')
await call(`/race/${code}/tick`, { d: 114, phase: 'sit', clip: 'sit' }, A)
const fa = await call(`/race/${code}/finish`, { qid: q.id, order: ord, pick: 0, at: Date.now() + 60000, misses: 1, hints: 2, asks: 1 }, A)
const meA = fa.j.players.find(p => p.id === fa.j.you)
ok(fa.status === 200 && meA.finishMs >= 25000 && meA.finishMs < 40000 && meA.checked && meA.phase === 'done', `정답 → 도착 ${meA.finishMs}ms (기기가 보낸 미래 시각은 서버 시각으로 자름)`)
ok(meA.misses === 1 && meA.hints === 2 && meA.asks === 1, '오답 명상·힌트·친구 수 기록')
ok(fa.j.room.state === 'run', 'B 가 아직 달리므로 경기 계속')
// 응원
ok((await call(`/race/${code}/cheer`, {}, A)).status === 200, '응원 보내기')
ok((await call(`/race/${code}/cheer`, {}, A)).status === 429, '3초 안에 또 응원 → 429')
const tb2 = await call(`/race/${code}/tick`, { d: 20, phase: 'run', since: 0 }, B)
ok(tb2.j.cheers.some(c => c.name === '연꽃b'), 'B 가 A 의 응원을 받음')
// 끊김 복구: B 가 다시 들어오면 같은 자리
const rj = await call(`/race/${code}/join`, {}, B)
ok(rj.status === 200 && Math.abs(rj.j.me.d - tb2.j.me.d) < 0.01 && rj.j.room.state === 'run', `끊겼다 다시 들어오기 → 같은 자리 ${rj.j.me.d.toFixed(1)}m`)
// B 나가기 → 모두 끝
ok((await call(`/race/${code}/leave`, {}, B)).status === 200, 'B 경기 나가기')
const end = await call(`/race/${code}/tick`, { d: 114 }, A)
ok(end.j.room.state === 'done' && end.j.players.find(p => p.left), '남은 사람이 모두 도착 → 경기 끝, B 는 「나감」')
// 재경주
ok((await call(`/race/${code}/again`, {}, C)).status === 403, '참가자 아닌 사람 재경주 → 거절')
const ag = await call(`/race/${code}/again`, {}, A)
const code2 = ag.j?.room?.code
ok(ag.status === 200 && code2 !== code && ag.j.room.host && ag.j.room.state === 'lobby' && ag.j.room.world === 3, `재경주 → 새 경기방 ${code2}(같은 세계, A 방장)`)
const agB = await call(`/race/${code}/again`, {}, B)
ok(agB.status === 200 && agB.j.room.code === code2 && agB.j.players.length === 2, 'B 도 「다시 달리기」 → 같은 새 경기방으로')
const old = await call(`/race/${code}/tick`, {}, A)
ok(old.j.room.next === code2, '옛 경기방에 다음 방 번호가 남음')
// 2명 미만 출발 거절
const solo = await call('/race', { world: 1 }, C)
ok((await call(`/race/${solo.j.room.code}/start`, {}, C)).j.error === 'need_two', '혼자서는 출발 못 함')
// 8명까지
const big = await call('/race', {}, C); const bc = big.j.room.code
for (let i = 0; i < 7; i++) await call(`/race/${bc}/join`, { name: 'p' + i }, await guest())
ok((await call(`/race/${bc}/join`, {}, await guest())).j.error === 'full', '9번째 사람 → 가득 참(8명)')
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
