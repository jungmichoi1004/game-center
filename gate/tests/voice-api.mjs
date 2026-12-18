// v40 목소리로 이야기하기 서버 시험(가짜 SFU tests/_fake-sfu.mjs 와 함께):
//   목소리로 말 걸기 → 좋아요 → 둘 다 음성 방 → 마이크 보내기·받기 → 다른 사람은 못 들어옴 → 목소리 그만·대화 그만·차단하면 닫힘
//   API=http://127.0.0.1:3200 SFU=http://127.0.0.1:3299 node tests/voice-api.mjs
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
const SFU = (process.env.SFU || 'http://127.0.0.1:3299').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function post(path, body, token) {
  const r = await fetch(API + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const get = async (path, token) => { const r = await fetch(API + '/api' + path, { headers: { authorization: 'Bearer ' + token } }); return { status: r.status, j: await r.json().catch(() => null) } }
const guest = async () => (await post('/guest')).j.token
const ROOM = 'h' + Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, '0')
const here = (t, d, x = 0) => post('/presence', { d, x, world: 2, room: ROOM, clip: 'walk', char: 'monk' }, t)
const P = new Map()   // 각자 화면이 보내는 이야기 상대(임시 번호)
const v = (t, body) => post('/voice', { ...body, ...(P.get(t) ? { with: P.get(t) } : {}) }, t)
const A = await guest(), B = await guest(), C = await guest()
const tagA = (await here(A, 10)).j.you, tagB = (await here(B, 13)).j.you, tagC = (await here(C, 11)).j.you

P.set(A, tagB); P.set(B, tagA); P.set(C, tagA)
ok((await get('/voice', A)).j?.ready === true, '음성 중계가 켜져 있음(GET /voice ready)')
ok((await v(A, { op: 'presence' })).status === 403, '이야기가 없으면 음성 방에 못 들어감(403)')
// ① 처음부터 목소리로 말 걸기
const rq = await post('/social', { to: tagB, kind: 'talk_req', voice: true }, A)
ok(rq.j.ok && rq.j.voice === true, 'A → B 「목소리로 말 걸기」')
const inB = (await here(B, 13)).j.inbox
ok(inB.some(m => m.kind === 'talk_req' && m.v === 'voice'), 'B 소식함: 목소리로 이야기하고 싶어해요(v=voice)')
ok((await v(A, { op: 'presence' })).status === 403, '「좋아요」 전에는 음성 방 없음')
const okB = await post('/social', { to: tagA, kind: 'talk_ok', voice: true }, B)
ok(okB.j.ok && okB.j.voice === true, 'B 「좋아요」 → 목소리 열림')
ok((await here(A, 10)).j.inbox.some(m => m.kind === 'talk_ok' && m.v === 'voice'), 'A 에게 「좋아요(목소리)」 소식')
// ② 일상토크와 같은 순서: ice → open(받기·보내기) → publish → announce → 상대가 subscribe → answer
const ice = await v(A, { op: 'ice' })
ok(ice.j?.iceServers?.[0]?.urls?.[0]?.startsWith('turn:'), 'TURN 서버 받음')
ok((await v(A, { op: 'open', direction: 'subscribe' })).status === 200 && (await v(A, { op: 'open', direction: 'publish' })).status === 200, 'A 받기·보내기 세션 열림')
const pub = await v(A, { op: 'publish', description: { type: 'offer', sdp: 'v=0\r\n' }, tracks: [{ kind: 'microphone', mid: '0' }] })
ok(pub.status === 200 && pub.j.publications?.[0]?.kind === 'microphone' && pub.j.sessionDescription?.type === 'answer', 'A 마이크 보냄(answer 받음)')
ok((await v(A, { op: 'publish', description: { type: 'offer', sdp: 'v=0' }, tracks: [{ kind: 'camera', mid: '1' }] })).status === 400, '카메라는 못 보냄(마이크만)')
await v(A, { op: 'announce', tracks: pub.j.publications })
const pB = await v(B, { op: 'presence' })
const aPeer = pB.j?.peers?.find(p => p.id === tagA)
ok(pB.status === 200 && aPeer?.tracks?.length === 1 && pB.j.peers.some(p => p.id === 'me'), 'B 가 보는 방: A(마이크 1개) + 나')
await v(B, { op: 'open', direction: 'subscribe' })
const sub = await v(B, { op: 'subscribe', names: [aPeer.tracks[0].name] })
ok(sub.status === 200 && sub.j.sessionDescription?.type === 'offer' && sub.j.tracks?.[0]?.trackName === aPeer.tracks[0].name, 'B 가 A 목소리 받기(offer)')
ok((await v(B, { op: 'answer', description: { type: 'answer', sdp: 'v=0\r\n' } })).status === 200, 'B answer 보냄')
ok((await v(B, { op: 'subscribe', names: ['999:nope'] })).status === 409, '없는 소리는 못 받음(409)')
// ③ 다른 사람은 들어올 수 없음
ok((await v(C, { op: 'presence' })).status === 403, 'C(이야기 상대 아님)는 음성 방에 못 들어감')
// ④ 목소리 그만 → 둘 다 방에서 빠짐, 이야기는 계속
ok((await post('/social', { to: tagA, kind: 'voice_end' }, B)).j.ok, 'B 「목소리 그만」')
ok((await here(A, 10)).j.inbox.some(m => m.kind === 'voice_end'), 'A 에게 목소리 그만 소식')
ok((await v(A, { op: 'presence' })).status === 403, '목소리 그만 뒤 A 음성 방 닫힘')
ok((await post('/social', { to: tagB, kind: 'talk', phrase: 0 }, A)).j.ok, '인사말 이야기는 계속됨')
// ⑤ 이야기 중 「목소리로」 다시 청하기
ok((await post('/social', { to: tagB, kind: 'voice_ok' }, A)).j.error === 'no_request', '청함 없이 목소리 수락 → no_request')
ok((await post('/social', { to: tagB, kind: 'voice_req' }, A)).j.ok, 'A 이야기 중 「🎙 목소리로」')
ok((await here(B, 13)).j.inbox.some(m => m.kind === 'voice_req' && m.from === tagA), 'B 소식함에 목소리 요청')
ok((await post('/social', { to: tagB, kind: 'voice_ok' }, A)).j.error === 'no_request', '청한 사람 스스로는 수락 못 함')
ok((await post('/social', { to: tagA, kind: 'voice_ok' }, B)).j.voice === true, 'B 수락 → 목소리 다시 열림')
ok((await v(B, { op: 'presence' })).status === 200, 'B 음성 방 들어감')
ok((await v(A, { op: 'presence' })).status === 200, 'A 음성 방 들어감')
// 다른 사람(C)이 A·B 목소리를 끊지 못함
ok((await post('/social', { to: tagA, kind: 'voice_end' }, C)).j.ok && (await v(A, { op: 'presence' })).status === 200, 'C 가 A 에게 「목소리 그만」을 보내도 A·B 목소리는 그대로')
await post('/social', { to: tagA, kind: 'talk_req' }, C); await post('/social', { to: tagC, kind: 'talk_no' }, A)
const keep = await v(B, { op: 'presence' })
ok(keep.status === 200 && keep.j.peers.some(p => p.id === tagA), 'A 가 C 의 말 걸기를 「다음에」 해도 A·B 음성 방은 그대로')
ok((await post('/voice', { op: 'presence', with: tagC }, A)).status === 403, '상대를 C 로 바꿔 보내면 음성 방 없음(상대마다 방이 따로)')
ok((await post('/voice', { op: 'presence' }, A)).status === 403, '상대를 안 보내면 음성 방 없음')
// ⑥ 거절
// ⑦ 대화 그만 → 음성도 닫힘
ok((await post('/social', { to: tagB, kind: 'talk_end' }, A)).j.ok, 'A 대화 그만')
ok((await v(B, { op: 'presence' })).status === 403, '대화가 끝나면 음성도 닫힘')
ok((await v(B, { op: 'leave' })).status === 200, '나가기(leave) 정상')
// ⑧ 목소리 없는 「좋아요」(어린이 안전 등): voice:false 로 받으면 글로만
await post('/social', { to: tagC, kind: 'talk_req', voice: true }, A)
const kid = await post('/social', { to: tagA, kind: 'talk_ok', voice: false }, C)
ok(kid.j.ok && kid.j.voice === false, '「인사말만」인 사람이 받으면 글로만 열림')
ok((await v(C, { op: 'presence' })).status === 403, '그때는 음성 방 없음')
// ⑨ 목소리 중 차단 → 음성 닫힘
await post('/social', { to: tagC, kind: 'voice_req' }, A); await post('/social', { to: tagA, kind: 'voice_ok' }, C)
P.set(A, tagC)
ok((await v(A, { op: 'presence' })).status === 200, 'A·C 목소리 열림')
await post('/block', { tag: tagA }, C)
ok((await v(A, { op: 'presence' })).status === 403, 'C 가 차단하면 음성 닫힘')
ok((await post('/voice', { op: 'presence' })).status === 401, '토큰 없이 음성 못 씀(401)')
// 가짜 SFU 가 받은 요청: 비밀값으로 부르고, 소리 저장 같은 다른 호출은 없음
const log = await (await fetch(SFU + '/_log')).json()
ok(log.length > 0 && log.every(l => l.auth || /turn/.test(l.u)), `Cloudflare 호출은 모두 비밀값으로(${log.length}번)`)
ok(log.every(l => /sessions\/new|tracks\/new|renegotiate|tracks\/close|generate-ice-servers/.test(l.u)), '일상토크와 같은 SFU 호출만 씀')
console.log(`\n${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
