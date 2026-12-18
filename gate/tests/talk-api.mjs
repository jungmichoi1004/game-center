// v35 가까이 대화 서버 시험: 말 걸기(가까이만) → 수락(청함 있어야) → 말 주고받기(인사말 번호·직접 쓴 말, 나쁜 말·전화번호 🙏) → 멀어지면 막힘 → 그만 → 신고 · 차단하면 대화 끝
//   로컬 wrangler pages dev(D1 local, migrations 0001~0008):  API=http://127.0.0.1:3200 node tests/talk-api.mjs
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function post(path, body, token) {
  const r = await fetch(API + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const guest = async () => (await post('/guest')).j.token
const ROOM = 'h' + Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, '0')
const here = (t, d, x = 0) => post('/presence', { d, x, world: 3, room: ROOM, clip: 'walk', char: 'monk' }, t)
const A = await guest(), B = await guest(), C = await guest()
const tagA = (await here(A, 10)).j.you, tagB = (await here(B, 30)).j.you, tagC = (await here(C, 11)).j.you
// 멀리서는 말 걸기 안 됨
ok((await post('/social', { to: tagB, kind: 'talk_req' }, A)).j.error === 'far', '20m 떨어져서 말 걸기 → far')
await here(B, 14, 1)
// 청함 없이 수락 → 거절
ok((await post('/social', { to: tagA, kind: 'talk_ok' }, B)).j.error === 'no_request', '청하지 않은 대화 수락 → no_request')
// 열리기 전에는 말이 안 감
ok((await post('/social', { to: tagB, kind: 'talk', phrase: 16 }, A)).j.error === 'no_talk', '대화가 열리기 전에는 말이 안 감')
ok((await post('/social', { to: tagB, kind: 'talk_req' }, A)).j.ok, '가까이(4m)에서 말 걸기')
const inB = (await here(B, 14, 1)).j.inbox
ok(inB.length === 1 && inB[0].kind === 'talk_req' && inB[0].from === tagA, 'B 소식함에 「이야기하고 싶어해요」')
// C 는 A 의 청함을 수락할 수 없음
ok((await post('/social', { to: tagA, kind: 'talk_ok' }, C)).j.error === 'no_request', '다른 사람(C)은 수락 못 함')
ok((await post('/social', { to: tagA, kind: 'talk_ok' }, B)).j.ok, 'B 가 「좋아요」 → 대화 열림')
ok((await here(A, 10)).j.inbox.some(m => m.kind === 'talk_ok' && m.from === tagB), 'A 에게 「좋아요」 소식')
// 인사말 번호
const s1 = await post('/social', { to: tagB, kind: 'talk', phrase: 16 }, A)
ok(s1.j.ok && s1.j.v === 'p:16', '인사말(번호) 보냄 p:16')
ok((await post('/social', { to: tagB, kind: 'talk', phrase: 99 }, A)).j.v === 'p:31', '없는 번호는 마지막 번호로 맞춤')
// 직접 쓴 말: 나쁜 말·전화번호 거르기, 60자
const s2 = await post('/social', { to: tagA, kind: 'talk', text: '씨 발 경치 좋다 010-2222-3333 ' + 'ㅎ'.repeat(80) }, B)
ok(s2.j.ok && /^t:🙏 경치 좋다 🙏/.test(s2.j.v) && !/010|발/.test(s2.j.v) && s2.j.v.length <= 64, `나쁜 말·전화번호는 🙏 · 60자까지 「${s2.j.v.slice(0, 20)}…」`)
const inA = (await here(A, 10)).j.inbox.filter(m => m.kind === 'talk')
ok(inA.length === 1 && inA[0].v === s2.j.v, 'A 에게 거른 말 그대로 도착')
ok((await post('/social', { to: tagB, kind: 'talk', text: '   ' }, A)).j.error === 'bad_input', '빈 말 → bad_input')
// 멀어지면 막힘
await here(B, 40)
ok((await post('/social', { to: tagB, kind: 'talk', phrase: 0 }, A)).j.error === 'far', '30m 멀어지면 말이 안 감 → far')
await here(B, 14)
ok((await post('/social', { to: tagB, kind: 'talk', phrase: 0 }, A)).j.ok, '다시 가까이 오면 이어짐')
// 그만
ok((await post('/social', { to: tagB, kind: 'talk_end' }, A)).j.ok, 'A 가 그만')
ok((await here(B, 14)).j.inbox.some(m => m.kind === 'talk_end'), 'B 에게 그만 소식')
ok((await post('/social', { to: tagA, kind: 'talk', phrase: 0 }, B)).j.error === 'no_talk', '그만한 뒤에는 말이 안 감')
// 거절
await post('/social', { to: tagB, kind: 'talk_req' }, C)
ok((await post('/social', { to: tagC, kind: 'talk_no' }, B)).j.ok && (await post('/social', { to: tagB, kind: 'talk_ok' }, C)).j.error === 'no_request', '「다음에」 하면 청함이 사라짐')
// 신고
const rp = await post('/talk/report', { tag: tagB, text: '나쁜 말' }, A)
ok(rp.j?.ok, '신고 저장')
ok((await post('/talk/report', { tag: 'zzz', text: 'x' }, A)).status === 404, '없는 사람 신고 → 404')
// 차단하면 대화도 끝
await post('/social', { to: tagC, kind: 'talk_req' }, A); await post('/social', { to: tagA, kind: 'talk_ok' }, C)
ok((await post('/social', { to: tagC, kind: 'talk', phrase: 1 }, A)).j.ok, 'A·C 대화 열림')
ok((await post('/block', { tag: tagA }, C)).j.ok, 'C 가 A 를 차단')
const after = await post('/social', { to: tagC, kind: 'talk', phrase: 1 }, A)
ok(after.j.quiet || after.j.error === 'no_talk', '차단 뒤에는 말이 가지 않음')
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
