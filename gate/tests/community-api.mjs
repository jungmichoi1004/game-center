// v32 7단계 공동체 서버 시험: 같이 걷기(presence)·인연 맺기(청함→수락)·정형 말·합장 크레딧·동행·인연 일(나무)·차단(서로 안 보임, 인연 풀림)·
// 정원 저장/선물/받기/들르기·오늘의 수행(하루 한 번)·기록 경주(서버 시각, 너무 빠르면 순위 제외)·공동 경주대회(닫힘/강제 열기)·공동 지혜의 문·원브레인월드 연동(꺼짐)
//   로컬 wrangler pages dev(D1 local, migrations 0001~0006):  API=http://127.0.0.1:3200 ADMIN=<.dev.vars 의 ADMIN_KEY> node tests/community-api.mjs
import fs from 'node:fs'
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
const ADMIN = process.env.ADMIN || ''
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function req(method, path, body, token, extra = {}) {
  const r = await fetch(API + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...extra }, ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }) })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const post = (p, b, t, e) => req('POST', p, b, t, e), get = (p, t, e) => req('GET', p, null, t, e)
const guest = async () => (await post('/guest')).j.token
const W1 = JSON.parse(fs.readFileSync(new URL('../content/w1.json', import.meta.url))).questions
const q = W1.find(x => (x.type ?? 'choice') === 'choice'), ord = q.choices.map((_, i) => i), right = q.answer, wrong = (q.answer + 1) % q.choices.length
// 시험마다 따로 숨은 세계 방을 쓴다(앞선 시험의 손님이 섞이지 않게)
const ROOM = 'h' + Math.floor(Math.random() * 2 ** 32).toString(16).padStart(8, '0')
const here = (t, d, extra = {}) => post('/presence', { d, x: 0, world: 2, room: ROOM, clip: 'walk', char: 'monk', ...extra }, t)

const A = await guest(), B = await guest(), C = await guest()
// ── 함께 걷기 + 정형 말 ──
const pa = await here(A, 10), pb = await here(B, 12, { say: 3 }), pc = await here(C, 14)
const tagA = pa.j.you, tagB = pb.j.you, tagC = pc.j.you
const seenA = (await here(A, 10)).j
ok(seenA.others.length === 2 && seenA.others.some(o => o.id === tagB && o.say === 3 && o.sayAgo < 5000), '같은 세계 세 사람이 서로 보임 · 정형 말(번호만) 전달')
ok((await post('/presence', { d: 10, x: 0, world: 2, room: ROOM, say: 99 }, A)).j.others !== undefined, '없는 말 번호는 무시(오류 아님)')
// ── 인연: 청함 없이 수락 → 거절, 청함 → 상대 소식함 → 수락 → 맺음 ──
ok((await post('/social', { to: tagB, kind: 'bond_ok' }, A)).j.error === 'no_request', '청하지 않은 인연 수락 → 거절')
ok((await post('/social', { to: tagB, kind: 'bond_req', name: '연꽃<script>' }, A)).j.ok, 'A 가 B 에게 인연 청함(손님 이름 함께)')
const inB = (await here(B, 12)).j.inbox
ok(inB.length === 1 && inB[0].kind === 'bond_req' && inB[0].from === tagA && inB[0].name === '연꽃script', `B 소식함에 인연 청함 · 이름 정리 「${inB[0]?.name}」`)
ok((await here(B, 12)).j.inbox.length === 0, '소식은 한 번만 옴')
const okb = await post('/social', { to: tagA, kind: 'bond_ok' }, B)
ok(okb.j.ok && okb.j.bond > 0, `B 가 수락 → 인연 맺음 (#${okb.j.bond})`)
const inA = (await here(A, 10)).j
ok(inA.inbox.some(m => m.kind === 'bond_ok' && m.from === tagB) && inA.others.find(o => o.id === tagB)?.bond === true && inA.others.find(o => o.id === tagC)?.bond === false, 'A 에게 수락 소식 · 길에서 B 만 「인연」 표시')
ok((await post('/social', { to: tagB, kind: 'bond_req' }, A)).j.already, '이미 맺은 인연 다시 청함 → already')
// ── 합장 크레딧: 서로 20초 안에 합장했을 때만 ──
ok((await post('/social', { to: tagB, kind: 'greet' }, A)).j.credit === 0, '혼자 합장 → 크레딧 없음')
await here(A, 10, { bow: true }); await here(B, 12, { bow: true })
const g1 = await post('/social', { to: tagB, kind: 'greet' }, A)
ok(g1.j.credit === 1 && g1.j.me.credits === 1, '서로 합장 → 크레딧 1')
ok((await post('/social', { to: tagB, kind: 'greet' }, A)).j.credit === 0, '같은 사람과는 하루 한 번')
// ── 동행 요청·끝 ──
await post('/social', { to: tagB, kind: 'walk_req' }, A)
ok((await here(B, 12)).j.inbox.some(m => m.kind === 'walk_req'), '동행 청함 전달')
// ── 인연 일 → 나무 ──
await post('/bond/event', { kind: 'walk', tag: tagB, n: 60 }, A)
await post('/bond/event', { kind: 'learn', tag: tagB, t: 'T01' }, A); await post('/bond/event', { kind: 'learn', tag: tagB, t: 'T01' }, B)
await post('/bond/event', { kind: 'meditate', tag: tagB }, A)
ok((await post('/bond/event', { kind: 'meditate', tag: tagB }, A)).j.dup, '함께 명상은 10분에 한 번')
ok((await post('/bond/event', { kind: 'help', tag: tagC }, A)).j.bond === false, '인연 아닌 사람과의 일은 적지 않음')
const bl = (await get('/bonds', A)).j
const bAB = bl.bonds[0]
ok(bl.bonds.length === 1 && bAB.walkS === 30 && bAB.learns === 1 && bAB.tids[0] === 'T01' && bAB.meditates === 1, `인연의 나무 기록: 걸음 ${bAB.walkS}초·함께 배움 ${bAB.learns}·명상 ${bAB.meditates}`)
ok(bAB.online === null, '「길 위에 있음」 둘 다 켜지 않으면 위치 안 알려 줌')
await post('/share', { on: true }, A); await post('/share', { on: true }, B); await here(B, 12)
ok((await get('/bonds', A)).j.bonds[0].online === 0, '둘 다 켜면 지금 있는 곳 알려 줌(숨은 세계 = 0)')
// ── 정원 ──
ok((await post('/garden', { items: [{ k: 'lotus', x: 1, y: 1 }, { k: 'lotus', x: 1, y: 1 }, { k: 'bomb', x: 2, y: 2 }, { k: 'pine', x: 9, y: 0 }, { k: 'pagoda', x: 3, y: 4 }] }, A)).j.n === 2, '정원 저장: 겹친 칸·없는 것·밖의 칸은 버림')
ok((await get('/garden', A)).j.items.length === 2, '정원 다시 읽기')
for (let i = 0; i < 3; i++) await post('/garden/gift', { bond: bAB.id }, A)
ok((await post('/garden/gift', { bond: bAB.id }, A)).j.error === 'too_many', '같은 인연에게 꽃은 하루 세 번까지')
ok((await post('/garden/gift', { tag: tagC }, A)).j.error === 'not_bond', '인연 아닌 사람에게 선물 → 거절')
const gB = (await get('/garden', B)).j
ok(gB.gifts.length === 3 && gB.gifts[0].name === '연꽃script', `B 가 받은 꽃 ${gB.gifts.length}송이`)
ok((await post('/garden/claim', {}, B)).j.claimed.length === 3 && (await get('/garden', B)).j.gifts.length === 0, '받은 꽃 주머니에 넣기')
const of = (await get(`/garden/of/${bAB.id}`, B)).j
ok(of.ok && of.items.length === 2 && of.name === '연꽃script', 'B 가 A 의 정원에 들르기')
ok((await get(`/garden/of/${bAB.id}`, C)).j.error === 'not_bond', '인연 아닌 사람은 들를 수 없음')
// ── 차단: 서로 안 보이고 인연도 풀림, 소식도 안 감 ──
await here(C, 14)
ok((await post('/block', { tag: tagA }, B)).j.ok, 'B 가 A 를 차단')
const afterA = (await here(A, 10)).j, afterB = (await here(B, 12)).j
ok(!afterA.others.some(o => o.id === tagB) && !afterB.others.some(o => o.id === tagA) && afterA.others.some(o => o.id === tagC), '차단 뒤 서로 안 보임(다른 사람은 보임)')
ok((await get('/bonds', A)).j.bonds.length === 0 && (await get('/bonds', B)).j.blocked.length === 1, '차단하면 인연도 풀림 · B 차단 목록 1')
ok((await post('/social', { to: tagB, kind: 'bond_req' }, A)).j.quiet, '차단된 사이 인연 청함은 조용히 버림')
ok(!(await here(B, 12)).j.inbox.length, 'B 에게 아무 소식 없음')
await post('/unblock', { id: (await get('/bonds', B)).j.blocked[0].id }, B)
ok((await here(B, 12)).j.others.some(o => o.id === tagA), '차단 풀면 다시 보임')
// ── 오늘의 수행 ──
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
ok((await post('/daily', { day, done: ['lotus', 'lotus', 'journey'] }, C)).status === 400, '세 가지가 아니면 거절')
ok((await post('/daily', { day: '2020-01-01', done: ['a', 'b', 'c'] }, C)).status === 400, '다른 날짜 → 거절')
const d1 = await post('/daily', { day, done: ['lotus', 'journey', 'library'] }, C)
ok(d1.j.credit === 2 && d1.j.me.credits === 2, '오늘의 수행 세 가지 → 크레딧 2')
ok((await post('/daily', { day, done: ['lotus', 'journey', 'library'] }, C)).j.credit === 0, '하루 한 번만')
// ── 기록 경주 ──
const rs = await post('/record/start', { world: 1 }, C)
ok(rs.j.ok && rs.j.startAt - rs.j.now === 3000, '기록 경주 출발 → 3초 뒤(서버 시각)')
ok((await post('/record/finish', { id: rs.j.id, qid: q.id, order: ord, pick: wrong }, C)).j.error === 'wrong', '틀린 답 → 도착 아님')
const rf = await post('/record/finish', { id: rs.j.id, qid: q.id, order: ord, pick: right }, C)
ok(rf.j.ok && rf.j.flagged && rf.j.board.best === null, `너무 빠른 기록(${rf.j.ms}ms) → 순위에 안 넣음`)
ok((await post('/record/finish', { id: rs.j.id, qid: q.id, order: ord, pick: right }, C)).j.dup, '같은 기록 두 번 → dup')
ok((await post('/record/finish', { id: rs.j.id, qid: q.id, order: ord, pick: right }, A)).status === 404, '남의 기록 끝내기 → 404')
ok((await get('/records?world=1', C)).j.board.week.length === 10, '이번 주 순위표(월요일 기준)')
// ── 공동 경주대회 ──
const tour = (await get('/tour', C)).j
const kst = new Date(Date.now() + 9 * 3600e3), mins = kst.getUTCHours() * 60 + kst.getUTCMinutes()
const openNow = (mins >= 750 && mins < 780) || (mins >= 1260 && mins < 1290)
ok(!!tour.cur === openNow && tour.next.openAt > Date.now(), `대회 시간표: 지금 ${openNow ? '열림' : '닫힘'} · 다음 ${new Date(tour.next.openAt + 9 * 3600e3).toISOString().slice(11, 16)} (한국 시각)`)
if (!openNow) ok((await post('/tour/join', {}, C)).j.error === 'tour_closed', '대회 시간이 아니면 못 들어감')
if (ADMIN) {
  const j1 = await post('/tour/join', { force: true, name: '가', char: 'boy' }, A, { 'x-admin-key': ADMIN })
  const j2 = await post('/tour/join', { force: true, name: '나', char: 'girl' }, B, { 'x-admin-key': ADMIN })
  ok(j1.j.room?.tour && j1.j.room.code === j2.j.room.code && j1.j.room.planAt > Date.now() && j2.j.players.length >= 2 && !j1.j.room.host, `(관리자 시험 열기) 같은 출발 조 ${j1.j.room?.code} · 방장 없음 · 정해진 출발 시각`)
  ok((await post(`/race/${j1.j.room.code}/again`, {}, A)).j.error === 'tour_again', '대회 조는 「다시 달리기」 없음')
} else console.log('SKIP 대회 강제 열기(ADMIN 없음)')
// ── 공동 지혜의 문 ──
const cid = 'coopTest' + Date.now()
ok((await post('/coop', { id: cid, seed: 'abcd1234', qid: q.id, order: ord, pick: wrong, mates: 2, all: true }, A)).j.error === 'wrong', '공동 문 틀린 답 → 거절')
const c1 = await post('/coop', { id: cid, seed: 'abcd1234', qid: q.id, order: ord, pick: right, mates: 2, all: true }, A)
ok(c1.j.credit === 3, '세 사람 모두 풀면 크레딧 3')
ok((await post('/coop', { id: cid + 'b', seed: 'abcd1234', qid: q.id, order: ord, pick: right, mates: 2, all: true }, A)).j.credit === 0, '공동 문 크레딧은 하루 한 번')
ok((await post('/coop', { id: 'coopTest2' + Date.now(), seed: 'abcd1234', qid: q.id, order: ord, pick: right, mates: 1, all: true }, B)).j.credit === 0, '두 사람뿐이면 크레딧 없음')
// ── 원브레인월드 크레딧 연동: 열쇠가 없으면 꺼짐 ──
if (ADMIN) ok((await post('/admin/world-sync', {}, null, { 'x-admin-key': ADMIN })).j.error === 'world_sync_off', '원브레인월드 연동 열쇠 없음 → 꺼짐(503)')
ok((await post('/admin/world-sync', {}, null, { 'x-admin-key': 'x'.repeat(30) })).status === 401, '관리자 키 틀리면 401')
const meA = (await get('/me', A)).j.me
ok(meA.worldPending === 0, '손님은 원브레인월드로 보낼 크레딧 없음')

console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
