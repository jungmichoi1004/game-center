// v38 길 나누기·도반 모임 서버 시험: 북적이는 길부터 채우기(40명) → 41번째는 새 길 → 꽉 찬 길에 인연은 들어감(남긴 10자리)·다른 사람은 못 감
//   → 들어갈 때 인연이 있는 길로 · 도반이 있는 길로 → 다른 길 사람은 안 보임 · 다른 길이면 말 걸기 안 됨 → 도반 코드·6명·나가기 → /lanes · /bonds 길 이름
//   로컬 wrangler pages dev(D1 local, migrations 0001~0009):  API=http://127.0.0.1:3200 node tests/lanes-api.mjs
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function req(method, path, body, token) {
  const r = await fetch(API + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const post = (p, b, t) => req('POST', p, b, t), get = (p, t) => req('GET', p, undefined, t)
const guest = async () => (await post('/guest')).j.token
// 시험마다 다른 세계를 쓰면 지난 시험의 사람과 섞이지 않는다(9초 지나면 떠난 사람)
const W = +(process.env.WORLD || (2 + Math.floor(Math.random() * 8)))
const here = (t, d = 10, extra = {}) => post('/presence', { d, x: 0, world: W, clip: 'walk', char: 'monk', ...extra }, t)
const bond = async (t1, tag1, t2, tag2) => { await post('/social', { to: tag2, kind: 'bond_req' }, t1); return (await post('/social', { to: tag1, kind: 'bond_ok' }, t2)).j }
console.log('세계', W)
let crowd = []
const fresh = () => Promise.all(crowd.map((t, i) => here(t, 6 + i * 2)))   // 9초 지나면 떠난 사람이 되므로 다시 알림

// ① 처음 온 사람: 1번 길(연꽃길) 새로 엶
const A = await guest()
const a1 = await here(A, 5)
ok(a1.j.lane === 1 && a1.j.laneName === '연꽃길' && a1.j.why === 'new', `첫 사람 → 1번 연꽃길(new) [${a1.j.lane} ${a1.j.laneName} ${a1.j.why}]`)
const tagA = a1.j.you
// ② 북적이는 길부터: 39명 더 → 모두 1번 길(fill)
for (let i = 0; i < 39; i++) crowd.push(await guest())
const cr = await Promise.all(crowd.map((t, i) => here(t, 6 + i * 2)))
ok(cr.every(r => r.j.lane === 1), `39명 더 들어와도 모두 연꽃길 (${cr.filter(r => r.j.lane === 1).length}/39)`)
const a2 = await here(A, 5)
ok(a2.j.online === 40 && a2.j.all === 40 && !a2.j.why, `연꽃길 40명 · 길은 그대로(why 없음) [online ${a2.j.online}, all ${a2.j.all}]`)
ok(a2.j.others.length === 39, `가까운 사람 39명까지 받음(예전 6명) [${a2.j.others.length}]`)
// ③ 41번째: 연꽃길이 꽉 차서 2번 솔바람길
const Y = await guest(), y1 = await here(Y, 30)
ok(y1.j.lane === 2 && y1.j.laneName === '솔바람길' && y1.j.why === 'new', `41번째 → 솔바람길(new) [${y1.j.lane} ${y1.j.why}]`)
ok(!y1.j.others.length && y1.j.online === 1 && y1.j.all === 41, `다른 길 사람은 안 보임 · 세계 전체 41명 [others ${y1.j.others.length}, all ${y1.j.all}]`)
ok(!(await here(A, 5)).j.others.some(o => o.id === y1.j.you), 'A 화면에도 솔바람길 사람 없음')
// ④ 꽉 찬 연꽃길로 옮기기: 인연 없는 Y 는 못 감
const y2 = await here(Y, 30, { lane: 1 })
ok(y2.j.lane === 2 && y2.j.full === 1 && y2.j.fullName === '연꽃길', `인연 없이 꽉 찬 길 → 못 감(full 연꽃길, 그대로 솔바람길) [${y2.j.lane} ${y2.j.full}]`)
// ⑤ Z 는 A 와 인연 → 꽉 찬 연꽃길에도 들어감(남겨 둔 자리)
const Z = await guest(), z0 = await post('/presence', { d: 3, x: 0, world: W, clip: 'walk', char: 'monk', room: 'h0000abcd' }, Z)
ok(z0.j.lane === 0, `숨은 세계(h 방)는 길 나누기 없음(lane 0) [${z0.j.lane}]`)
const bz = await bond(A, tagA, Z, z0.j.you)
ok(bz?.ok && bz.bond, 'A·Z 인연 맺음')
await fresh(); await here(A, 5)
const z1 = await here(Z, 8)
ok(z1.j.lane === 1 && z1.j.why === 'bond' && z1.j.online === 41, `들어올 때 인연(A)이 있는 연꽃길로 — 꽉 찼어도(41명) [${z1.j.lane} ${z1.j.why} ${z1.j.online}]`)
// ⑥ 다른 길이면 말 걸기 안 됨(같은 d 라도)
await here(Y, 8)
ok((await post('/social', { to: y1.j.you, kind: 'talk_req' }, Z)).j.error === 'far', '다른 길 사람에게 말 걸기 → far')
// ⑦ Y 가 A 와 인연을 맺으면 꽉 찬 연꽃길로 옮길 수 있음
await bond(A, tagA, Y, y1.j.you)
await fresh(); await here(A, 5); await here(Z, 8)
const y3 = await here(Y, 30, { lane: 1 })
ok(y3.j.lane === 1 && y3.j.why === 'wish' && !y3.j.full, `인연이 생기면 꽉 찬 연꽃길로 옮기기 됨 [${y3.j.lane} ${y3.j.why}]`)
const y4 = await here(Y, 30, { lane: 2 })
ok(y4.j.lane === 2 && y4.j.why === 'wish', `다시 솔바람길로 [${y4.j.lane}]`)
{ const y9 = (await here(Y, 30, { lane: 9 })).j; ok(y9.lane === 2 && !y9.full, `아직 없는 먼 길 번호(9)는 못 감 · 「꽉 찼어요」라고 하지 않음 [${y9.lane}]`) }

// ⑧ 도반 모임
ok((await post('/doban/join', { code: 'abc' }, Y)).status === 400, '잘못된 코드 → 400')
ok((await post('/doban/join', { code: 'ZZZZZ' }, Y)).status === 404, '없는 모임 → 404')
const R = await guest(), mk = await post('/doban', {}, R)
const code = mk.j.code
ok(mk.j.ok && /^[A-HJKMNP-Z2-9]{5}$/.test(code) && mk.j.members.length === 1 && mk.j.members[0].me && mk.j.members[0].leader, `도반 모으기 → 코드 ${code}, 나 1명(모임장)`)
ok((await post('/doban', {}, R)).j.code === code, '한 번 더 눌러도 같은 모임')
// R 은 새 길(3번 대숲길)을 골라 엶
const r1 = await here(R, 50, { lane: 3 })
ok(r1.j.lane === 3 && r1.j.laneName === '대숲길', `빈 새 길(3 대숲길) 열기 [${r1.j.lane}]`)
const S = await guest(), js = await post('/doban/join', { code: code.toLowerCase() }, S)
ok(js.j.ok && js.j.members.length === 2 && js.j.members.some(m => m.me), `코드(소문자도)로 들어가기 → 2명`)
const s1 = await here(S, 50)
ok(s1.j.lane === 3 && s1.j.why === 'doban', `들어올 때 도반(R)이 있는 대숲길로 — 덜 찬 솔바람길보다 먼저 [${s1.j.lane} ${s1.j.why}]`)
let dv = await get('/doban', R)
ok(dv.j.members.length === 2 && dv.j.members.find(m => m.me).lane === 3 && dv.j.members.find(m => !m.me).lane === null, '모임 보기: 「길 위에 있음 보이기」를 안 켠 도반은 자리가 안 보임')
await post('/share', { on: true }, S)
dv = await get('/doban', R)
ok(dv.j.members.every(m => m.world === W && m.lane === 3 && m.laneName === '대숲길'), '켜면 두 사람 모두 지금 세계·대숲길이 보임')
// 6명까지
const more = []; for (let i = 0; i < 4; i++) more.push(await guest())
const jm = await Promise.all(more.map(t => post('/doban/join', { code }, t)))
ok(jm.every(r => r.j.ok) && jm.at(-1).j.members.length === 6, '6명까지 들어감')
ok((await post('/doban/join', { code }, await guest())).status === 409, '7번째 → 409 full')
// 모임장이 나가면 다음 사람이 모임장
ok((await post('/doban/leave', {}, R)).j.code === null, '모임 나가기')
const dv2 = await get('/doban', S)
ok(dv2.j.members.length === 5 && dv2.j.members.find(m => m.me).leader, `모임장이 나가면 다음 사람(S)이 모임장 · 5명`)
ok((await get('/doban', R)).j.code === null, 'R 은 모임 없음')

// ⑨ 길 목록(/lanes): 사람 수 · 인연 수(이름은 서로 「길 위에 있음 보이기」를 켰을 때만) · 도반 · 다음 새 길
await post('/share', { on: true }, A); await post('/share', { on: true }, Z)
await fresh(); await here(A, 5); await here(Z, 8); await here(Y, 30); await here(S, 50)
const ln = await get(`/lanes?world=${W}`, A)
const l1 = ln.j.lanes.find(l => l.n === 1), l2 = ln.j.lanes.find(l => l.n === 2), l3 = ln.j.lanes.find(l => l.n === 3)
ok(ln.j.mine === 1 && ln.j.cap === 40 && ln.j.keep === 10, `/lanes: 내 길 1 · 40명+10자리`)
ok(l1.count === 41 && l1.bonds === 1 && l1.bondNames.length === 1 && l1.open, `연꽃길 41명 · 인연 1(Z, 이름 보임) · 인연 자리가 남아 열림 [${l1.count} ${l1.bonds} ${l1.bondNames}]`)
ok(l2 && l2.bonds === 1 && l2.bondNames.length === 0 && l2.open, `솔바람길: 인연 Y 1명(보이기 안 켜서 이름 없음) · 열림`)
ok(l3 && l3.count >= 2 && l3.doban.length === 0, '대숲길(도반 모임은 A 와 상관없음)')
ok(ln.j.next.n === 4 && ln.j.next.name === '이슬길', `다음 새 길 = 4 이슬길`)
const lnS = await get(`/lanes?world=${W}`, S)
ok(lnS.j.lanes.find(l => l.n === 3).doban.length === 0 && lnS.j.mine === 3, 'S: 같은 길에 있는 내 자리')
// ⑩ 인연 목록에 지금 길 이름
const bl = await get('/bonds', A)
const zb = bl.j.bonds.find(b => b.online === W)
ok(zb && zb.lane === 1 && zb.laneName === '연꽃길', `인연 목록: Z 는 ${W}세계 연꽃길에 있음`)
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
