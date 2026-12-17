// v29 4단계 서버 시험: 크레딧 쓰기 · 친구에게 묻기(만들기·친구 답·집계·닫기·닫힌 뒤 거절·다른 물음 섞임 방지) · 관리자 검수 · 운영 값
//   로컬 wrangler pages dev(D1 local, migrations 0001~0004) 에 대고:  API=http://127.0.0.1:3200 ADMIN=<.dev.vars ADMIN_KEY> node tests/ask-api.mjs
import crypto from 'node:crypto'
const API = (process.env.API || 'http://127.0.0.1:3200').replace(/\/$/, '')
const ADMIN = process.env.ADMIN || ''
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m) } else { fail++; console.log('FAIL', m) } }
async function call(method, path, body, token, admin) {
  const r = await fetch(API + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(admin ? { 'x-admin-key': admin } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const rid = p => p + crypto.randomBytes(8).toString('hex')
const voter = () => crypto.randomBytes(16).toString('hex')

const g = await call('POST', '/guest'); const T = g.j.token
// 크레딧 쓰기: 처음엔 0 → 모자람
const s0 = await call('POST', '/spend', { id: rid('s'), kind: 'hint1', qid: 'W1-001' }, T)
ok(s0.status === 409 && s0.j.error === 'not_enough', '크레딧 0 에서 힌트 → 409 모자람')
await call('POST', '/journey', { id: rid('j'), sec: 200, lotus: 10, items: { golden: 2, gem: 2 } }, T)   // 10+6+4 = 20
const sid = rid('s')
const s1 = await call('POST', '/spend', { id: sid, kind: 'hint1', qid: 'W1-001' }, T)
ok(s1.status === 200 && s1.j.me.credits === 15, `1단계 힌트 −5 → ${s1.j?.me?.credits}`)
const s1b = await call('POST', '/spend', { id: sid, kind: 'hint1', qid: 'W1-001' }, T)
ok(s1b.j.dup === true && s1b.j.me.credits === 15, '같은 쓰기 두 번 → 한 번만')
const s2 = await call('POST', '/spend', { id: rid('s'), kind: 'swap', qid: 'W1-001', cost: 1 }, T)
ok(s2.j.me.credits === 0, `문제 바꾸기 −15(보낸 cost 는 무시, 서버 값) → ${s2.j?.me?.credits}`)
ok((await call('POST', '/spend', { id: rid('s'), kind: 'free', qid: 'x' }, T)).status === 400, '모르는 쓰기 종류 → 400')

// 친구에게 묻기
ok((await call('POST', '/ask', { qid: 'B-BUD-002', order: [3, 1, 0, 2] })).status === 401, '토큰 없이 묻기 → 401')
ok((await call('POST', '/ask', { qid: 'B-BUD-002', order: [0, 0, 1, 2] }, T)).status === 400, '보기 순서가 이상하면 400')
const a = await call('POST', '/ask', { qid: 'B-INT-006', version: 1, order: [3, 1, 0, 2], world: 3, mode: 'free' }, T)
ok(a.status === 200 && /^[A-Za-z0-9_-]{32}$/.test(a.j.key) && a.j.deadline - a.j.createdAt === 1800e3, `물음 만들기 · 32자 공유 열쇠 · 자유 여행 30분`)
const K = a.j.key
const f = await call('GET', `/ask/${K}`)
ok(f.status === 200 && f.j.state === 'open' && f.j.q.choices.length === 4 && f.j.answer === undefined && f.j.explain === undefined && f.j.worldName === '기억의 호수', '친구 페이지: 열려 있는 동안 정답·해설 없음, 보기는 게임과 같은 차례')
ok((await call('GET', `/ask/${'A'.repeat(32)}`)).status === 404, '없는 열쇠 → 404')
// 정답(원문 0,1,2) → 보이는 자리: order [3,1,0,2] 에서 0→2, 1→1, 2→3
const v1 = voter(), v2 = voter(), v3 = voter()
ok((await call('POST', `/ask/${K}/answer`, { voter: v1, pick: [1, 2, 3] })).j?.ok, '친구 1 답(복수)')
await call('POST', `/ask/${K}/answer`, { voter: v2, pick: [0, 1] })
await call('POST', `/ask/${K}/answer`, { voter: v3, pick: [1, 2, 3] })
await call('POST', `/ask/${K}/answer`, { voter: v2, pick: [1, 2] })   // 답 바꾸기
ok((await call('POST', `/ask/${K}/answer`, { voter: v1, pick: [9] })).status === 400, '없는 보기 → 400')
ok((await call('POST', `/ask/${K}/answer`, { voter: 'nope', pick: [1] })).status === 400, '이상한 친구 번호 → 400')
const t1 = await call('GET', `/ask/${K}/tally`, null, T)
ok(t1.j.n === 3 && t1.j.counts.join() === '0,3,3,2' && typeof t1.j.now === 'number', `집계: 3명, 보기별 ${t1.j?.counts} (바꾼 답 반영)`)
const g2 = await call('POST', '/guest')
ok((await call('GET', `/ask/${K}/tally`, null, g2.j.token)).status === 404, '남의 물음 집계는 못 봄')
// 새 물음을 만들면 앞 물음은 닫힌다 → 앞 물음에 온 답은 거절, 새 물음 집계에 섞이지 않음
const b = await call('POST', '/ask', { qid: 'W1-001', version: 1, order: [0, 1, 2, 3], world: 1 }, T)
const r = await call('POST', `/ask/${K}/answer`, { voter: voter(), pick: [1] })
ok(r.status === 409 && r.j.error === 'closed', '앞 물음(닫힘)에 온 답 → 409')
const t2 = await call('GET', `/ask/${b.j.key}/tally`, null, T)
ok(t2.j.n === 0, '새 물음 집계는 0명(앞 물음 답이 넘어오지 않음)')
const fc = await call('GET', `/ask/${K}?v=${v1}`)
ok(fc.j.state === 'closed' && fc.j.answer.join() === '1,2,3' && fc.j.explain.length > 20 && fc.j.mine === '1,2,3', `닫힌 물음: 정답(보이는 자리 ${fc.j?.answer}) · 해설 · 내 답`)
await call('POST', `/ask/${b.j.key}/answer`, { voter: v1, pick: 0 })
ok((await call('POST', `/ask/${b.j.key}/close`, { solved: true }, T)).j.ok, '문제를 풀면 닫기')
const fb = await call('GET', `/ask/${b.j.key}`)
ok(fb.j.state === 'closed' && fb.j.solved === true && fb.j.answer[0] === 0, '풀린 물음 → 친구 페이지 「수행자가 문을 열었습니다」')

// 관리자
ok((await call('GET', '/admin/overview')).status === 401 || !ADMIN, '관리자 키 없이 → 401')
ok((await call('GET', '/admin/overview', null, null, 'x'.repeat(30))).status === 401 || !ADMIN, '틀린 관리자 키 → 401')
if (ADMIN) {
  const ov = await call('GET', '/admin/overview', null, null, ADMIN)
  ok(ov.status === 200 && ov.j.settings.ask_free_sec === 1800 && ov.j.settings.ask_race_sec === 60, '관리자 요약 · 기본 운영 값(30분·60초)')
  ok((await call('POST', '/admin/review', { qid: 'B-NEU-001', status: 'expert_reviewed' }, null, ADMIN)).j.error === 'need_reviewer', '검수자 이름 없이 승인 → 거절')
  ok((await call('POST', '/admin/review', { qid: 'B-NEU-001', status: 'expert_reviewed', reviewer: '시험 박사', note: '확인' }, null, ADMIN)).j.ok, '승인')
  await call('POST', '/admin/review', { qid: 'W1-002', status: 'retired', reviewer: '시험 박사' }, null, ADMIN)
  const rv = await call('GET', '/content/review')
  ok(rv.j.review['B-NEU-001'] === 'expert_reviewed' && rv.j.review['W1-002'] === 'retired', '게임이 받는 검수 상태에 반영')
  ok((await call('POST', '/admin/settings', { ask_race_sec: 90 }, null, ADMIN)).j.saved === 1, '지혜 경주 묻기 시간 90초로')
  const c = await call('POST', '/ask', { qid: 'W1-001', order: [0, 1, 2, 3], mode: 'race' }, T)
  ok(c.j.deadline - c.j.createdAt === 90e3, '바꾼 운영 값이 새 물음에 적용(90초)')
  const st = await call('GET', '/admin/overview', null, null, ADMIN)
  ok(st.j.review.length >= 2, '관리자 요약에 검수 기록')
}
console.log(`\n${pass} PASS / ${fail} FAIL`)
process.exit(fail ? 1 : 0)
