// v26 세계별 그림(ChatGPT 로 그린 ai-art/worldN → assets-src/build_worlds.py → wartN.webp · wfarN.webp · worldart.json)
// 세계에 들어갈 때만 그 세계 그림 두 장을 받는다(첫 로딩을 무겁게 하지 않으려고).
import meta from './worldart.json'
import { assetUrl } from './assets'

export interface WorldArt { tree: number[][]; big: number[][]; small: number[][]; fac: number[][]; far?: number }
const META = meta as unknown as Record<string, WorldArt>
export const hasArt = (n: number) => n >= 2 && !!META[String(n)]

const cache = new Map<number, Promise<{ sheet: HTMLImageElement; far?: HTMLImageElement; uv: WorldArt } | null>>()
async function img(file: string) { const im = new Image(); im.decoding = 'async'; im.src = assetUrl(file); await im.decode(); return im }
/** 세계 n 의 그림 받기(실패하면 null → 임시 색으로 둔다) */
export function loadArt(n: number) {
  if (!hasArt(n)) return Promise.resolve(null)
  let p = cache.get(n)
  if (!p) {
    const uv = META[String(n)]
    p = Promise.all([img(`wart${n}.webp`), uv.far ? img(`wfar${n}.webp`).catch(() => undefined) : Promise.resolve(undefined)])
      .then(([sheet, far]) => ({ sheet, far, uv }))
      .catch(() => { cache.delete(n); return null })
    cache.set(n, p)
  }
  return p
}
