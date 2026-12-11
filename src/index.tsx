import { Hono } from 'hono'
import { api } from './server/api'
import type { Env } from './server/auth'
import { renderPage } from './page'

const app = new Hono<Env>()

app.use('*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
})

app.route('/api', api)

app.get('/', (c) => {
  c.header('Cache-Control', 'no-cache')
  return c.html(renderPage())
})

app.notFound((c) => (c.req.path.startsWith('/api') ? c.json({ error: 'not_found' }, 404) : c.redirect('/')))

app.onError((e, c) => {
  console.error(e)
  return c.json({ error: 'internal_error' }, 500)
})

export default app
