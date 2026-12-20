import { Hono } from 'hono'
import { api } from './server/api'
import type { Env } from './server/auth'
import { renderPage } from './page'
import { renderPortal } from './portal/page'
import { renderStroopPage } from './stroop/page'
import { renderMemoryPage } from './memory/page'
import { renderBubblePage } from './bubble/page'
import { renderHiddenPage } from './hidden/page'
import { renderMeditationPage } from './meditation/page'
import { renderMeditationLabPage } from './meditation/lab-page'

const app = new Hono<Env>()

app.use('*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  // 카메라는 「포켓명상 카메라 실험」 한 곳에서만 허용 (영상은 이 기기 안에서만 쓰고 보내지 않는다)
  c.header('Permissions-Policy', c.req.path === '/games/meditation/lab' ? 'camera=(self), microphone=(), geolocation=()' : 'camera=(), microphone=(), geolocation=()')
  c.header('Content-Security-Policy', "frame-ancestors 'self' https://neuro.ilovebrain.kr https://ilovebrain.kr https://www.ilovebrain.kr https://neurometric-member.pages.dev https://*.neurometric-member.pages.dev https://world.ilovebrain.kr")
})

app.route('/api', api)

// OneBrain Center main page (game portal)
app.get('/', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderPortal())
})

// 불사의 문: 따로 있는 게임이라 첫 화면의 안내 창에서 입장권을 받아 들어가요
app.get('/games/gate', (c) => c.redirect('/', 302))
app.get('/games/gate/', (c) => c.redirect('/', 302))

// BRAIN TOUCH : BLOCK FLOW
app.get('/games/block-flow', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderPage())
})
app.get('/games/block-flow/', (c) => c.redirect('/games/block-flow', 301))
app.get('/block-flow', (c) => c.redirect('/games/block-flow', 301))

// BRAIN TOUCH : STROOP
app.get('/games/stroop', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderStroopPage())
})
app.get('/games/stroop/', (c) => c.redirect('/games/stroop', 301))
app.get('/stroop', (c) => c.redirect('/games/stroop', 301))

// BRAIN TOUCH : 기억의 마을 (MEMORY VILLAGE)
app.get('/games/memory', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderMemoryPage())
})
app.get('/games/memory/', (c) => c.redirect('/games/memory', 301))
app.get('/memory', (c) => c.redirect('/games/memory', 301))

// BRAIN TOUCH : 버블바다 (BUBBLE SEA)
app.get('/games/bubble', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderBubblePage())
})
app.get('/games/bubble/', (c) => c.redirect('/games/bubble', 301))
app.get('/bubble', (c) => c.redirect('/games/bubble', 301))

// BRAIN TOUCH : 숨은그림 (틀린그림 · 숨은그림 100단계)
app.get('/games/hidden', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderHiddenPage())
})
app.get('/games/hidden/', (c) => c.redirect('/games/hidden', 301))
app.get('/hidden', (c) => c.redirect('/games/hidden', 301))

// 포켓명상 (함께 숨쉬기)
app.get('/games/meditation', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderMeditationPage())
})
app.get('/games/meditation/lab', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderMeditationLabPage())
})
app.get('/games/meditation/', (c) => c.redirect('/games/meditation', 301))
app.get('/meditation', (c) => c.redirect('/games/meditation', 301))

app.notFound((c) => (c.req.path.startsWith('/api') ? c.json({ error: 'not_found' }, 404) : c.redirect('/')))

app.onError((e, c) => {
  console.error(e)
  return c.json({ error: 'internal_error' }, 500)
})

export default app
