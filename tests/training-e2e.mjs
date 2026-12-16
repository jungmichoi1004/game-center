// Local guest accounts only. Fixtures replace report rows after a real summary response.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
const base = process.env.BASE || 'http://localhost:3000'
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname))
const browser = await chromium.launch()
mkdirSync('screenshots',{recursive:true})
try {
  for (const width of [320,390,412]) {
    const p = await browser.newPage({viewport:{width,height:760}})
    const errors = []
    p.on('pageerror', e=>errors.push(e.message))
    let calls = 0
    await p.route('**/api/training/summary', async route => {
      calls++
      if (calls === 2) return route.fulfill({status:503,json:{error:'offline'}})
      const response = await route.fetch()
      if (calls===1) return route.fulfill({response})
      const json = await response.json()
      json.report = {
        today:'2026-12-31',week:'2026-12-28',month:'2026-12-01',recent:'2026-12-25',streak:3,
        days:[1,28,30,31].map(i=>({day:'2026-12-'+String(i).padStart(2,'0'),training:'memory',
          plays:1,measured:i===1?0:1,ms:i===1?0:61000,best:100*i})),
        earnings:[{training:'memory',day:'2026-12-31',amount:12},{training:null,day:'2026-12-01',amount:30}]
      }
      await route.fulfill({response,json})
    })
    await p.goto(base+'/#me',{waitUntil:'domcontentloaded'})
    const root = p.locator('#training-report')
    await root.waitFor()
    assert.match(await root.innerText(),/기록이 없어요/)
    await p.click('[data-tab=home]')
    await p.click('[data-tab=me]')
    await p.click('#retry-report')
    await root.waitFor()
    assert.equal(await root.locator('.habit-item').count(),5)
    for (const label of ['기억력','버블바다','숨은그림','색깔 맞히기','블록 맞추기']) assert((await root.innerText()).includes(label))
    assert.match(await root.innerText(),/3분 3초/)
    assert.match(await root.innerText(),/\+12 C/)
    assert.equal(await root.locator('.recommend a').getAttribute('href'),'/games/hidden')
    await root.getByText('오늘',{exact:true}).click()
    assert.match(await root.innerText(),/1분 1초/)
    await root.getByText('이번 달',{exact:true}).click()
    assert.match(await root.innerText(),/공통·기타 적립\s*\+30 C/)
    assert.match(await root.innerText(),/측정하지 않은 1회/)
    assert.equal(await root.locator('.habit-bars span').count(),31)
    assert.equal(await root.locator('.habit-bars span[aria-label$="점"]').count(),4)
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    await root.screenshot({style:'.tabbar, .top {visibility:hidden}', path:'screenshots/report-'+width+'.png'})
    await root.locator('select').selectOption('bubble')
    assert.match(await root.locator('#habit-chart').innerText(),/기록이 없어요/)
    assert.equal(calls,3)
    assert(!(await root.innerText()).includes('+0 C'))
    assert.match(await root.innerText(),/42 C/)
    assert.deepEqual(errors,[])
    console.log('PASS',width,'empty, retry, period, duration, credits, recommendation, chart, overflow, no extra fetch')
    await p.close()
  }
} finally { await browser.close() }
