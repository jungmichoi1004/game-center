/* BRAIN TOUCH : BLOCK FLOW service worker
 * - App shell (/, css, js, icons): stale-while-revalidate → instant offline start
 * - /api/*: network only (never cached – rankings / credits must be live)
 */
const CACHE = 'bt-portal-v19' // keep in sync with SW_VERSION in src/inapp.ts
const SHELL = ['/', '/games/block-flow', '/static/portal.css', '/static/portal.js', '/static/app.css', '/static/game.js', '/games/stroop', '/static/stroop.css', '/static/stroop.js', '/games/memory', '/static/memory.css', '/static/memory.js', '/games/bubble', '/static/bubble.css', '/static/bubble.js', '/games/hidden', '/static/hidden.css', '/static/hidden.js', '/static/hidden/scenes.json', '/games/meditation', '/static/meditation.css', '/static/meditation.js', '/static/icons/logo.svg', '/static/icons/icon-192.png', '/manifest.webmanifest']

self.addEventListener('install', (e) => {
  // cache: 'reload' — 브라우저 HTTP 캐시(정적 파일 1년 보관)에 남은 옛 파일을 다시 담지 않도록 항상 서버에서 받음
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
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
  // ?v=<build> 가 붙은 요청은 정확히 그 버전만 쓴다. 주소만 같은 옛 파일로 대신하지 않는다
  // (새 화면 + 옛 CSS 로 디자인이 깨지던 문제, 2026-12-13). 옛 파일은 오프라인일 때만 비상용으로 쓴다.
  const versioned = url.search.length > 1
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const exact = await cache.match(e.request)
      const byPath = versioned ? null : await cache.match(key)
      const net = fetch(e.request)
        .then((res) => {
          if (res.ok) { cache.put(e.request, res.clone()); if (versioned) cache.put(key, res.clone()) }
          return res
        })
        .catch(async () => exact || byPath || (await cache.match(key)))
      const isPage = !url.pathname.startsWith('/static/') && !url.pathname.includes('.')
      if (isPage) return net.then((r) => r || exact || byPath)
      return exact || byPath || net
    })
  )
})
