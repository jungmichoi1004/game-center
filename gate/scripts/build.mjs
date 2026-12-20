// gate/ 빌드: client/*.ts → dist/game.js, index.html·style.css·assets 복사, 버전 문자열 주입
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname))
// 문제 파일 검사(형식·길이·정답 누설 등) — 실패하면 빌드 중단
execSync('node tests/content-check.mjs', { cwd: root, stdio: 'inherit' })
const dist = path.join(root, 'dist')
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })

let sha = 'dev'
try { sha = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim() } catch {}
const VER = `${sha}-${Date.now().toString(36)}`
// v29 카카오톡 공유: Kakao 개발자 앱의 JavaScript 키(공개 키). 없으면 휴대폰 공유창·문자·링크 복사로 보낸다
const KAKAO = process.env.KAKAO_JS_KEY || ''

const manifest = {}
// v48.1 파일마다 내용 지문: 배포해도 내용이 같은 파일은 주소(?v=)가 그대로라 휴대폰이 다시 받지 않는다
const hashes = {}
for (const f of fs.readdirSync(path.join(root, 'public/assets'))) {
  const src = path.join(root, 'public/assets', f)
  fs.copyFileSync(src, path.join(dist, 'assets', f))
  manifest[f] = fs.statSync(src).size
  hashes[f] = crypto.createHash('sha1').update(fs.readFileSync(src)).digest('hex').slice(0, 10)
}
/** HTML·CSS 안의 assets/파일 주소에 그 파일 지문을 붙인다(assets/x.webp?v=__VER__ · url(assets/x.webp)) */
const stamp = s => s
  .replace(/assets\/([\w.-]+)\?v=__VER__/g, (m, f) => hashes[f] ? `assets/${f}?v=${hashes[f]}` : m)
  .replace(/url\((['"]?)assets\/([\w.-]+)\1\)/g, (m, q, f) => hashes[f] ? `url(${q}assets/${f}?v=${hashes[f]}${q})` : m)

await build({
  entryPoints: [path.join(root, 'client/main.ts')],
  bundle: true, format: 'esm', target: ['es2020', 'safari15'], minify: true, legalComments: 'none',
  outfile: path.join(dist, 'game.js'),
  define: { __VER__: JSON.stringify(VER), __MANIFEST__: JSON.stringify(manifest), __HASH__: JSON.stringify(hashes), __KAKAO_KEY__: JSON.stringify(KAKAO) },
  logLevel: 'info',
})
// v29 친구 답 페이지(ask.html) · 관리자 페이지(admin.html): 게임과 따로 작게 묶는다
for (const [name, entry] of [['ask', 'askpage'], ['admin', 'admin']]) {
  await build({
    entryPoints: [path.join(root, `client/${entry}.ts`)], bundle: true, format: 'esm', target: ['es2020', 'safari15'], minify: true, legalComments: 'none',
    outfile: path.join(dist, `${name}.js`), logLevel: 'warning',
  })
  fs.writeFileSync(path.join(dist, `${name}.html`), stamp(fs.readFileSync(path.join(root, `client/${name}.html`), 'utf8')).replaceAll('__VER__', VER))
}
fs.writeFileSync(path.join(dist, 'index.html'), stamp(fs.readFileSync(path.join(root, 'client/index.html'), 'utf8')).replaceAll('__VER__', VER))
fs.writeFileSync(path.join(dist, 'style.css'), stamp(fs.readFileSync(path.join(root, 'client/style.css'), 'utf8')))
// 자원은 ?v= 로 버전이 바뀌므로 길게 캐시, HTML 은 매번 확인
fs.writeFileSync(path.join(dist, '_headers'), [
  '/assets/*', '  Cache-Control: public, max-age=31536000, immutable', '',
  '/game.js', '  Cache-Control: public, max-age=31536000, immutable', '',
  '/style.css', '  Cache-Control: public, max-age=31536000, immutable', '',
  '/', '  Cache-Control: no-cache', '',
  '/index.html', '  Cache-Control: no-cache', '',
  '/ask.html', '  Cache-Control: no-cache', '  Referrer-Policy: no-referrer', '  X-Robots-Tag: noindex', '',
  '/ask.js', '  Cache-Control: public, max-age=31536000, immutable', '',
  '/admin.html', '  Cache-Control: no-cache', '  X-Robots-Tag: noindex', '  X-Frame-Options: DENY', '',
  '/admin.js', '  Cache-Control: public, max-age=31536000, immutable', '',
].join('\n'))
const total = Object.values(manifest).reduce((a, b) => a + b, 0) + fs.statSync(path.join(dist, 'game.js')).size
console.log(`VER=${VER}  total=${(total / 1048576).toFixed(2)} MB`)
