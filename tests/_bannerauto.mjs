// 상단 배너: 앱이 열린 상태에서 무작위로 바뀌는지 + 알림 안내 모양 확인
import { chromium, devices } from 'playwright'
const base = process.argv[2] || 'http://localhost:3000'
const b = await chromium.launch(); const errs = []
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage()
p.on('pageerror', e => errs.push(e.message))
await p.goto(base + '/', { waitUntil: 'networkidle' })
const curOf = () => p.evaluate(() => [...document.querySelectorAll('#carousel-dots button')].findIndex(d => d.classList.contains('on')))
// 1) 가만히 두면 바뀌는지 (5초마다) — 30초 동안 기록
const seen = []
for (let k = 0; k < 6; k++) { await p.waitForTimeout(5300); seen.push(await curOf()) }
const changes = seen.filter((v, i) => i && v !== seen[i - 1]).length
check('열린 채로 배너가 저절로 바뀜', changes >= 4, seen.join(' → '))
const seq = seen.join(',')
check('순서가 차례대로가 아님(무작위)', !/0,1,2,3|1,2,3,4|2,3,4,5/.test(seq), seq)
// 2) 손가락으로 만지면 잠시 멈춤
await p.dispatchEvent('#carousel', 'pointerdown')
const before = await curOf(); await p.waitForTimeout(6000)
check('만지면 잠시 멈춤', (await curOf()) === before)
// 3) 다른 탭에 있을 때는 멈추고, 투데이로 돌아오면 다른 배너
await p.tap('[data-tab="games"]'); await p.waitForTimeout(400)
const atGames = await curOf(); await p.waitForTimeout(6000)
check('다른 탭에서는 멈춤', (await curOf()) === atGames)
await p.tap('[data-tab="home"]'); await p.waitForTimeout(900)
check('투데이로 돌아오면 다른 배너', (await curOf()) !== atGames)
// 4) 알림 안내
await p.evaluate(() => { const c = document.getElementById('carousel'); const g = c.querySelector('[data-game="gate"]'); c.scrollTo({ left: g.offsetLeft - 16 }) })
await p.dispatchEvent('#carousel', 'pointerdown'); await p.waitForTimeout(500)
await p.tap('#carousel [data-game="gate"] [data-notify]'); await p.waitForTimeout(500)
await p.screenshot({ path: '/tmp/notify-new.png' })
const t = await p.evaluate(() => { const e = document.getElementById('toast'); const r = e.getBoundingClientRect(); return { cls: e.className, title: e.querySelector('b')?.textContent, sub: e.querySelector('small')?.textContent, w: r.width, vw: innerWidth } })
check('알림 안내: 제목 + 설명 2줄 카드', t.cls.includes('ok') && t.cls.includes('show') && !!t.title && !!t.sub, `${t.title} / ${t.sub}`)
check('알림 안내가 화면 안에 들어옴', t.w <= t.vw - 24 && t.sub.includes('문이 나오면'), `${Math.round(t.w)} / ${t.vw}`)
const btn = await p.textContent('#carousel [data-game="gate"] [data-notify]')
check('배너 버튼이 「신청됨」으로 바뀜', btn.includes('신청됨'), btn.trim())
await p.tap('#toast'); await p.waitForTimeout(400)
check('확인 카드를 누르면 닫힘', !(await p.getAttribute('#toast', 'class')).includes('show'))
await p.tap('#carousel [data-game="gate"] [data-notify]'); await p.waitForTimeout(400)
check('두 번 누르면 「이미 신청」 안내', (await p.textContent('#toast b')).includes('이미'))
await p.reload({ waitUntil: 'networkidle' })
check('다시 열어도 「신청됨」 유지', (await p.textContent('#carousel [data-game="gate"] [data-notify]')).includes('신청됨'))
// 좁은 화면
const ctx2 = await b.newContext({ ...devices['iPhone SE'], viewport: { width: 320, height: 568 } }); const p2 = await ctx2.newPage()
p2.on('pageerror', e => errs.push(e.message))
await p2.goto(base + '/', { waitUntil: 'networkidle' })
await p2.evaluate(() => { const c = document.getElementById('carousel'); const g = c.querySelector('[data-game="gate"]'); c.scrollTo({ left: g.offsetLeft - 16 }) })
await p2.dispatchEvent('#carousel', 'pointerdown'); await p2.waitForTimeout(400)
await p2.tap('#carousel [data-game="gate"] [data-notify]'); await p2.waitForTimeout(500)
await p2.screenshot({ path: '/tmp/notify-se.png' })
const t2 = await p2.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth } })
check('[320px] 알림 안내가 화면 안에 들어옴', t2.l >= 8 && t2.r <= t2.vw - 8, JSON.stringify(t2))
check('JS 오류 없음', errs.length === 0, errs.join(' | '))
console.log(`\n${pass}/${pass + fail} checks passed`)
await b.close(); process.exit(fail ? 1 : 0)
