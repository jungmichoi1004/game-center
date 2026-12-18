// gate/ 빌드: client/*.ts → dist/game.js, index.html·style.css·assets 복사, 버전 문자열 주입
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'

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
for (const f of fs.readdirSync(path.join(root, 'public/assets'))) {
  fs.copyFileSync(path.join(root, 'public/assets', f), path.join(dist, 'assets', f))
  manifest[f] = fs.statSync(path.join(root, 'public/assets', f)).size
}

await build({
  entryPoints: [path.join(root, 'client/main.ts')],
  bundle: true, format: 'esm', target: ['es2020', 'safari15'], minify: true, legalComments: 'none',
  outfile: path.join(dist, 'game.js'),
  define: { __VER__: JSON.stringify(VER), __MANIFEST__: JSON.stringify(manifest), __KAKAO_KEY__: JSON.stringify(KAKAO) },
  logLevel: 'info',
})
// v29 친구 답 페이지(ask.html) · 관리자 페이지(admin.html): 게임과 따로 작게 묶는다
for (const [name, entry] of [['ask', 'askpage'], ['admin', 'admin']]) {
  await build({
    entryPoints: [path.join(root, `client/${entry}.ts`)], bundle: true, format: 'esm', target: ['es2020', 'safari15'], minify: true, legalComments: 'none',
    outfile: path.join(dist, `${name}.js`), logLevel: 'warning',
  })
  fs.writeFileSync(path.join(dist, `${name}.html`), fs.readFileSync(path.join(root, `client/${name}.html`), 'utf8').replaceAll('__VER__', VER))
}
fs.writeFileSync(path.join(dist, 'index.html'), fs.readFileSync(path.join(root, 'client/index.html'), 'utf8').replaceAll('__VER__', VER))
fs.copyFileSync(path.join(root, 'client/style.css'), path.join(dist, 'style.css'))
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
