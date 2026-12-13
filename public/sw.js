/* BRAIN TOUCH : BLOCK FLOW service worker
 * - App shell (/, css, js, icons): stale-while-revalidate → instant offline start
 * - /api/*: network only (never cached – rankings / credits must be live)
 */
const CACHE = 'bt-portal-v14'
const SHELL = ['/', '/games/block-flow', '/static/portal.css', '/static/portal.js', '/static/app.css', '/static/game.js', '/games/stroop', '/static/stroop.css', '/static/stroop.js', '/games/memory', '/static/memory.css', '/static/memory.js', '/games/bubble', '/static/bubble.css', '/static/bubble.js', '/games/hidden', '/static/hidden.css', '/static/hidden.js', '/static/hidden/scenes.json', '/static/icons/logo.svg', '/static/icons/icon-192.png', '/manifest.webmanifest']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  )
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  const key = url.pathname // ignore ?v= cache-busters for offline fallback
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = (await cache.match(e.request)) || (await cache.match(key))
      const net = fetch(e.request)
        .then((res) => {
          if (res.ok) { cache.put(e.request, res.clone()); if (key !== url.pathname + url.search) cache.put(key, res.clone()) }
          return res
        })
        .catch(() => cached)
      const isPage = !url.pathname.startsWith('/static/') && !url.pathname.includes('.')
      return isPage ? net.then((r) => r || cached) : cached || net
    })
  )
})
