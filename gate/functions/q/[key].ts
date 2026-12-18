/**
 * v37 친구에게 묻기 공유 페이지: GET /q/<key>
 *  · 답 페이지(ask.html)를 그대로 돌려주되, 카카오톡·문자 미리보기에 뜨는 글(og:title·og:description)에
 *    「누가 어느 문 앞에서 무엇을 묻는지」를 넣어 준다 → 링크만 보내도 문제와 불사의 문이 함께 보인다
 *  · 정답·해설은 넣지 않는다. 키는 DB 에 sha256 으로만 있다. 못 찾으면 기본 글 그대로(페이지가 「찾을 수 없음」을 보여 줌)
 */
import { QUESTIONS, WORLD_FILES } from '../../server/bank'

interface Env { DB?: D1Database; ASSETS: { fetch: (r: Request | string) => Promise<Response> } }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function shareMeta(db: D1Database | undefined, key: string): Promise<{ title: string; desc: string } | null> {
  if (!db || !/^[A-Za-z0-9_-]{32}$/.test(key)) return null
  try {
    const a = await db.prepare('SELECT qid, nick, world FROM asks WHERE key_hash = ?').bind(await sha256Hex(key)).first<{ qid: string; nick: string | null; world: number }>()
    const q = a ? QUESTIONS.get(a.qid) : undefined
    if (!a || !q) return null
    const w = WORLD_FILES[a.world - 1] ?? WORLD_FILES[0]
    const qt = q.q.length > 70 ? q.q.slice(0, 69) + '…' : q.q
    return { title: `불사의 문 · ${a.nick || '한 수행자'}님이 지혜를 구합니다`, desc: `「${w.gate}」 앞의 물음: ${qt} — 앱 설치·가입 없이 바로 답할 수 있어요.` }
  } catch { return null }
}

export const onRequestGet = async ({ request, env, params }: { request: Request; env: Env; params: Record<string, string | string[]> }) => {
  const key = String(params.key ?? '')
  const page = await env.ASSETS.fetch(new Request(new URL('/ask', request.url)))
  let html = await page.text()
  const url = new URL(request.url)
  const m = await shareMeta(env.DB, key)
  // 페이지가 /q/ 아래에 있으므로 그림·스크립트 주소는 사이트 맨 위 기준으로
  html = html.replace('<head>', '<head>\n<base href="/">')
  if (m) {
    html = html
      // 바꿀 글을 함수로 넘긴다: 별명·문제에 $' $& 같은 글자가 있어도 그대로 들어가게
      .replace(/<meta property="og:title" content="[^"]*">/, () => `<meta property="og:title" content="${esc(m.title)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/, () => `<meta property="og:description" content="${esc(m.desc)}">`)
      .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(m.title)}</title>`)
  }
  html = html.replace(/(<meta property="og:image" content=")https:\/\/[^/"]+/, (_, a: string) => a + url.origin)
    .replace('<meta property="og:type"', () => `<meta property="og:url" content="${esc(url.origin + url.pathname)}">\n<meta property="og:type"`)
  return new Response(html, { status: 200, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex',
  } })
}
