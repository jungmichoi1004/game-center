// 샌드박스 미리보기용 정적 서버(배포와 무관). 상위 brain-touch-games 설정/DB 를 읽지 않도록 wrangler 대신 사용.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), 'dist')   // ROOT·PORT 로 바꿀 수 있음(테스트용 사본)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json' }
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (p.endsWith('/')) p += 'index.html'
  const f = path.join(root, path.normalize(p).replace(/^(\.\.[/\\])+/, ''))
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
  fs.createReadStream(f).pipe(res)
}).listen(+(process.env.PORT || 3100), '0.0.0.0', () => console.log(`gate preview on :${process.env.PORT || 3100}`))
