// v34 1세계 → 10세계 이어 가기(혜화 님: 「10단계까지 연결되지 않는다 · 1단계에서 처음으로 돌아간다」)
// 세계마다: 문지기 물음 → 문 안으로 → 석탑 마당 → 천왕문 물음 → 여정 마침 → 「다음 세계로 떠나기」.
// 중간에 화면을 다시 불러와도(메모리 부족 등) 걷던 자리·세계에서 이어지는지도 본다.
// 쓰는 법: dist 를 띄운 뒤 BASE=http://localhost:3101/ CHROME=... node tests/worlds-chain.mjs
import { chromium, devices } from '../../node_modules/playwright/index.mjs'
import fs from 'node:fs'
const BASE = process.env.BASE || 'http://localhost:3101/'
const FILES = Array.from({ length: 10 }, (_, i) => JSON.parse(fs.readFileSync(new URL(`../content/w${i + 1}.json`, import.meta.url))))
const ALL = [...FILES.flatMap(f => f.questions), ...JSON.parse(fs.readFileSync(new URL('../content/bank.json', import.meta.url))).questions]
let fail = 0
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++ }
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ ...devices['iPhone 13'] })
await ctx.addInitScript(() => { window.__noAutoFp = true })
const page = await ctx.newPage(); const errs = []
page.on('pageerror', e => errs.push(String(e)))
const start = async () => {
  await page.goto(BASE + '?learn=0&voice=0', { waitUntil: 'load' })
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled, null, { timeout: 60000 })
  await page.tap('#btn-start')
  await page.waitForFunction(() => window.__gow?.world && document.getElementById('title').classList.contains('hide'), null, { timeout: 30000 })
  await page.waitForTimeout(1500)
}
/** 보기 4개짜리 물음만 나오게 하고 정답을 누른다 */
async function answer(n) {
  await pump(`() => document.querySelector('#gate-quiz.show')`, 300000)
  await page.waitForTimeout(400)
  const s = await page.evaluate(() => ({ text: document.getElementById('q-text').textContent, choices: [...document.querySelectorAll('.qchoice span')].map(e => e.textContent) }))
  const q = ALL.find(x => x.q === s.text)
  const idx = q ? s.choices.indexOf(q.choices[q.answer]) : -1
  if (idx < 0) { ok(false, `제${n}세계 물음을 찾지 못함 「${s.text.slice(0, 20)}」`); return false }
  await page.tap(`.qchoice[data-i="${idx}"]`)
  await page.waitForSelector('#gate-quiz.show #q-result:not(.hide)', { timeout: 20000 })
  await page.waitForTimeout(300)
  await page.tap('#btn-again')
  return true
}
/** 소프트웨어 그래픽은 무거운 세계에서 아주 느려서, 기다리는 동안 장면 시간을 손으로 흘려 보낸다 */
const pump = (cond, timeout = 240000) => (console.log('    … ' + cond.slice(6, 70)), page.waitForFunction(`(() => { const w = window.__gow?.world; if (w) for (let i = 0; i < 8; i++) w.update(0.05); return (${cond})() })()`, null, { timeout, polling: 150 }))
const choiceIds = n => FILES[n - 1].questions.filter(q => !q.type || q.type === 'choice').map(q => q.id)

await start()
ok(await page.evaluate(() => localStorage.getItem('gow.open') === null && document.body.dataset.world === '1'), '처음에는 제1세계만')
for (let n = 1; n <= (+process.env.MAXW || 10); n++) {
  const ids = choiceIds(n)
  await page.waitForFunction(() => window.__gow?.world && !window.__gow.world.arrived, null, { timeout: 30000 })
  ok(await page.evaluate(n => document.body.dataset.world === String(n) && window.__gow.world.pathN === n, n), `제${n}세계 길에 섬`)
  await page.evaluate(id => window.__quiz.forceNext(id), ids[0])
  await page.evaluate(() => { const w = window.__gow.world; w.d = 110; w.x = w.targetX = 0; w.walking = true })
  await page.waitForTimeout(300)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 113.95; w.walking = true })
  await pump(`() => window.__gow.world.arrived`)
  if (!await answer(n)) break
  await pump(`() => { const w = window.__gow.world; return w.stage === 2 && w.player.clip !== 'hapjang' && !w.bowPending && !w['replies'].length }`)
  // 3세계에서는 경내에서 화면을 새로 불러온다 → 같은 세계 경내에서 이어 걷기
  if (n === 3) {
    await page.evaluate(() => { window.__gow.world.d = 160 })
    await page.waitForTimeout(3600)
    await start()
    const r = await page.evaluate(() => { const w = window.__gow.world; return { w: document.body.dataset.world, stage: w.stage, d: w.d } })
    ok(r.w === '3' && r.stage === 2 && r.d > 150, `다시 불러와도 제3세계 경내에서 이어 걷기 (stage ${r.stage}, d ${r.d.toFixed(0)})`)
  }
  await page.evaluate(id => window.__quiz.forceNext(id), ids[1] ?? ids[0])
  // 문 안 단호스님과 마주 합장(수행자 먼저)이 끝날 때까지
  await page.evaluate(() => { window.__gow.world.d = Math.max(window.__gow.world.d, 146) }); await page.waitForTimeout(800)
  await page.evaluate(() => { window.__gow.world.d = Math.max(window.__gow.world.d, 154) }); await page.waitForTimeout(1600)
  await pump(`() => { const w = window.__gow.world; return !w.guide || (w.guide.greeted && w.player.clip !== 'hapjang' && !w.bowPending && !w['faceT'] && w['turnBack'] === null) }`)
  await page.evaluate(() => { const w = window.__gow.world; w.d = 191.95; w.walking = true })
  await pump(`() => window.__gow.world.arrived && window.__gow.world.stage === 2`)
  if (!await answer(n)) break
  await pump(`() => document.querySelector('#finish:not(.hide)')`)
  const f = await page.evaluate(() => ({ open: localStorage.getItem('gow.open'), cur: localStorage.getItem('gow.world'), next: !document.getElementById('btn-finish-next').classList.contains('hide'), txt: document.getElementById('finish-next').textContent }))
  if (n < 10) {
    ok(f.open === String(n + 1) && f.cur === String(n + 1) && f.next, `제${n}세계 마침 → 제${n + 1}세계 열림·다음 시작 자리 (${f.txt})`)
    if (n === 1) {
      // 마침 카드에서 화면을 새로 불러와도 제2세계에서 시작(전에는 제1세계 처음으로 돌아감)
      await start()
      ok(await page.evaluate(() => document.body.dataset.world === '2' && window.__gow.world.d < 3), '마친 뒤 다시 들어오면 제2세계부터')
      continue
    }
    await page.evaluate(() => document.getElementById('btn-finish-next').click())
    await page.waitForFunction(n => window.__gow?.world?.pathN === n, n + 1, { timeout: 30000 })
    await page.waitForTimeout(800)
  } else {
    ok(f.open === '10' && !f.next && /모두/.test(f.txt), `제10세계 마침 · 열 개의 세계를 모두 지남 (${f.txt})`)
  }
}
await page.screenshot({ path: '/tmp/chain_end.png' })
ok(!errs.length, '오류 없음 ' + errs.slice(0, 3).join(' | '))
await browser.close()
console.log(fail ? `실패 ${fail}` : '모두 통과')
process.exit(fail ? 1 : 0)
