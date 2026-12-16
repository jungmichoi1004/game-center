/* BRAIN TOUCH : BLOCK FLOW service worker
 * - App shell (/, css, js, icons): network-first pages and versioned assets
 * - /api/*: network only (never cached – rankings / credits must be live)
 */
const CACHE = 'bt-portal-v24' // keep in sync with SW_VERSION in src/inapp.ts
const SHELL = ['/', '/games/block-flow', '/static/portal.css', '/static/portal.js', '/static/app.css', '/static/game.js', '/games/stroop', '/static/stroop.css', '/static/stroop.js', '/games/memory', '/static/memory.css', '/static/memory.js', '/games/bubble', '/static/bubble.css', '/static/bubble.js', '/games/hidden', '/static/hidden.css', '/static/hidden.js', '/static/hidden/scenes.json', '/static/icons/logo.svg', '/static/icons/icon-192.png', '/manifest.webmanifest']

self.addEventListener('install', (e) => {
  // cache: 'reload' — 브라우저 HTTP 캐시에 남은 옛 파일을 다시 담지 않도록 항상 서버에서 받음
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => /^bt-portal-v[0-9]+$/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  )
})
// pages ask "which version are you?" — an old worker (no handler) never answers, so the page can recover
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'bt-v' && e.ports && e.ports[0]) e.ports[0].postMessage({ v: CACHE })
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  const key = url.pathname
  const page = !key.startsWith('/static/')
  if (page && !SHELL.includes(key)) return
  const versioned = !page && url.searchParams.has('v')
  // Keep only the most recent version per path. Never cache member-specific URLs.
  const task = caches.open(CACHE).then(async cache => {
    const cached = await cache.match(page ? key : e.request)
    if (versioned && cached) return cached
    try {
      const res = await fetch(e.request)
      if (res.ok && res.status===200 && !res.redirected) {
        try {
          await cache.put(page ? key : e.request, res.clone())
          if (versioned) {
            const keys = await cache.keys(key,{ignoreSearch:true})
            for(const old of keys) if (old.url !== url.href) await cache.delete(old)
          }
        } catch { /* Storage pressure must not fail a successful network response. */ }
      }
      return res
    } catch {
      return cached || await cache.match(key,{ignoreSearch:true}) || Response.error()
    }
  })
  e.respondWith(task)
})
