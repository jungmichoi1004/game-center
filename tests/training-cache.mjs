import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const base = process.env.BASE || 'http://localhost:3000'
assert(['127.0.0.1','localhost'].includes(new URL(base).hostname))
const browser = await chromium.launch()
try {
  const p = await browser.newPage()
  await p.goto(base+'/',{waitUntil:'domcontentloaded'})
  await p.evaluate(async()=>{
    await caches.open('other-app')
    await caches.open('bt-portal-v1')
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
  })
  await p.waitForFunction(()=>navigator.serviceWorker.controller)
  const keys = await p.evaluate(()=>caches.keys())
  assert(keys.includes('other-app') && !keys.includes('bt-portal-v1'))
  const entries = await p.evaluate(async()=>{
    for(const path of ['/static/portal.css?v=1','/static/portal.css?v=2','/api/training/summary']) await (await fetch(path)).text()
    const cache = await caches.open((await caches.keys()).find(k=>k.startsWith('bt-portal-v')))
    return (await cache.keys()).map(k=>new URL(k.url).pathname + new URL(k.url).search)
  })
  assert.deepEqual(entries.filter(k=>k.startsWith('/static/portal.css')),['/static/portal.css?v=2'])
  assert(!entries.some(k=>k.startsWith('/api/')))
  await p.context().setOffline(true)
  assert(await p.evaluate(async()=> (await fetch('/static/portal.css?v=2')).ok && (await fetch('/games/hidden')).ok))
  assert(await p.evaluate(async()=>fetch('/api/training/summary').then(()=>false,()=>true)))
  console.log('PASS service worker install, scoped cleanup, version replacement, offline shell and API exclusion')
} finally {await browser.close()}
