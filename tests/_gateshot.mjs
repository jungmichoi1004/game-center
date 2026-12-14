import { chromium, devices } from 'playwright'
const b = await chromium.launch(); const errs=[]
const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage()
p.on('pageerror', e => errs.push(e.message))
const orders=[]
for (let k=0;k<4;k++){ await p.goto(''+(process.argv[2]||'http://localhost:3000')+'/', { waitUntil: 'networkidle' }); orders.push(await p.evaluate(()=>[...document.querySelectorAll('#carousel .slide')].map(s=>s.dataset.game).join(','))) }
console.log(orders.join('\n'))
await p.evaluate(()=>{const c=document.getElementById('carousel');const g=c.querySelector('[data-game="gate"]');c.scrollTo({left:g.offsetLeft-16})})
await p.waitForTimeout(800); await p.screenshot({ path: '/tmp/gate-banner.png' })
await p.tap('#carousel [data-game="gate"] [data-notify]'); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/gate-notify.png' })
await p.evaluate(()=>scrollTo(0,700)); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/gate-list.png' })
console.log('errors',errs); await b.close()
