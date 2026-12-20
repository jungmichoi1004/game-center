// v44 도반 찾기 서버 시험: 세계마다 사람 수 · 도반(보이기 켬)·인연(둘 다 켬)만 자리 · 숨긴 사람은 수만 · 차단 · 모인 곳(이름 없이)
//   로컬 wrangler pages dev(D1 local):  API=http://127.0.0.1:3200 node tests/find-api.mjs
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function req(method, path, body, token) {
  const r = await fetch(API + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const post = (p, b, t) => req('POST', p, b, t), get = (p, t) => req('GET', p, undefined, t)
const guest = async (name) => { const t = (await post('/guest')).j.token; if (name) await post('/share', { name }, t); return t }
const at = (t, world, d, x = 0, extra = {}) => post('/presence', { d, x, world, clip: 'walk', char: 'monk', ...extra }, t)
ok((await get('/find')).status === 401, '로그인 없이 → 401')
const A = await guest('가람'), B = await guest('보리'), C = await guest('채운'), D = await guest('도담')
const a = await at(A, 1, 10)
// B: A 와 도반 모임 · 3세계에 있음, 보이기 켬
const code = (await post('/doban', {}, A)).j.code
await post('/doban/join', { code }, B); await post('/share', { on: true }, B)
await at(B, 3, 55, 20)
// E: 같은 도반 모임 · 보이기를 켜지 않음 → v46.2 도반은 늘 보인다
const E = await guest('은솔'); await post('/doban/join', { code }, E); await at(E, 6, 40, 1)
// C: A 와 인연 · 4세계 · 보이기 켬(A 는 아직 끔)
const c1 = await at(C, 4, 30, -2)
await post('/social', { to: c1.j.you, kind: 'bond_req' }, A); await post('/social', { to: a.j.you, kind: 'bond_ok' }, C)
await post('/share', { on: true }, C)
// 모르는 사람 여럿: 5세계 한곳에 4명
const S = await Promise.all([1, 2, 3, 4].map(() => guest()))
await Promise.all(S.map((t, i) => at(t, 5, 70 + i, 3)))
let f = await get('/find', A)
ok(f.j?.ok, '/find 200')
const wn = Object.fromEntries(f.j.worlds.map(r => [r.w, r.n]))
ok(f.j.worlds.length === 10 && wn[1] >= 1 && wn[3] >= 1 && wn[4] >= 1 && wn[5] >= 4, `세계마다 사람 수 [${JSON.stringify(wn)}]`)
const fb = f.j.friends.find(x => x.name === '보리')
ok(fb && fb.kind === 'doban' && fb.world === 3 && fb.d === 55 && fb.x === 20 && fb.laneName, `도반 보리 → 3세계 ${fb?.laneName} (55, 20)`)
ok(f.j.friends.some(x => x.name === '은솔' && x.kind === 'doban' && x.world === 6), '도반 은솔은 보이기를 안 켜도 보임(6세계)')
ok(!f.j.friends.some(x => x.name === '채운') && f.j.hidden === 1 && !f.j.share, `인연 채운은 내가 보이기를 안 켜서 자리 숨김(hidden ${f.j.hidden})`)
await post('/share', { on: true }, A); await at(A, 1, 10)
f = await get('/find', A)
const fc = f.j.friends.find(x => x.name === '채운')
ok(fc && fc.kind === 'bond' && fc.world === 4 && f.j.hidden === 0, `둘 다 켜면 인연 채운 → 4세계`)
ok(f.j.friends[0].kind === 'doban', '도반이 먼저')
const sp = f.j.spots.find(s => s.world === 5)
ok(sp && sp.n >= 4 && !('name' in sp) && Math.abs(sp.d - 71) < 2, `모인 곳: 5세계 ${sp?.n}명 (이름 없음, d=${sp?.d})`)
ok(!f.j.spots.some(s => s.n < 2), '혼자 있는 곳은 모인 곳이 아님')
// D 는 아무 관계 없음 → 친구 목록 비어 있음, 모인 곳은 보임
await at(D, 2, 5)
const fd = await get('/find', D)
ok(fd.j.friends.length === 0 && fd.j.spots.length >= 1, `모르는 사람(D): 도반·인연 없음, 모인 곳 ${fd.j.spots.length}곳`)
// 차단하면 사라짐
const blk = await post('/block', { tag: (await at(C, 4, 30, -2)).j.you }, A)
f = await get('/find', A)
ok(!f.j.friends.some(x => x.name === '채운'), `차단한 인연은 안 보임 (block ${blk.status})`)
// 숨은 세계(h…)는 세지 않음
await at(D, 1, 5, 0, { room: 'h1a2b3c4d' })
const f2 = await get('/find', A)
ok(f2.j.worlds.reduce((s, r) => s + r.n, 0) === f.j.worlds.reduce((s, r) => s + r.n, 0) - 1, '숨은 세계로 간 사람은 세계 수에서 빠짐')
console.log(`${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
