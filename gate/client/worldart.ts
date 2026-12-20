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

// v41.2 넓은 땅 그림(세계마다 다른 나무 16 · 바위 16 · 사람 8, ChatGPT → landN.webp · landart.json)
import landMeta from './landart.json'
export interface LandArt { tree?: number[][]; treeb?: number[][]; char?: number[][]; rock?: number[][]; rockb?: number[][] }
const LMETA = landMeta as unknown as Record<string, LandArt>
const lcache = new Map<number, Promise<{ img: HTMLImageElement; uv: LandArt } | null>>()
export function loadLand(n: number) {
  const uv = LMETA[String(n)]
  if (!uv) return Promise.resolve(null)
  let p = lcache.get(n)
  if (!p) { p = img(`land${n}.webp`).then(im => ({ img: im, uv })).catch(() => { lcache.delete(n); return null }); lcache.set(n, p) }
  return p
}
/** v41.2 세계마다 다른 하늘(sky2~10.webp). 없으면 null → 기본 하늘(sky_day) */
export function loadSky(n: number): Promise<HTMLImageElement | null> {
  const has = (landMeta as unknown as { skies?: number[] }).skies ?? []
  return has.includes(n) ? img(`sky${n}.webp`).catch(() => null) : Promise.resolve(null)
}
/** v41.2 세계마다 다른 한옥 재질(hanok_kit2~10.webp) */
export function loadKit(n: number): Promise<HTMLImageElement | null> {
  const has = (landMeta as unknown as { kits?: number[] }).kits ?? []
  return has.includes(n) ? img(`hanok_kit${n}.webp`).catch(() => null) : Promise.resolve(null)
}
/** v43 세계마다 다른 풀꽃 8가지(ChatGPT → flowN.webp · flowart.json, 칸마다 [u0,v0,u1,v1,가로세로비]) */
import flowMeta from './flowart.json'
export function loadFlow(n: number): Promise<{ img: HTMLImageElement; uv: number[][] } | null> {
  const uv = (flowMeta as unknown as Record<string, number[][]>)[String(n)]
  if (!uv) return Promise.resolve(null)
  return img(`flow${n}.webp`).then(im => ({ img: im, uv })).catch(() => null)
}
/** v47.5 세계마다 다른 길막이(obN.webp · obart.json) */
import obMeta from './obart.json'
export function loadOb(n: number): Promise<{ img: HTMLImageElement; uv: Record<string, number[]> } | null> {
  const uv = (obMeta as unknown as Record<string, Record<string, number[]>>)[String(n)]
  if (!uv) return Promise.resolve(null)
  return img(`ob${n}.webp`).then(im => ({ img: im, uv })).catch(() => null)
}
/** v47.5 세계마다 다른 소품 8가지(propN.webp · propart.json) */
import propMeta from './propart.json'
export function loadProps(n: number): Promise<{ img: HTMLImageElement; uv: number[][] } | null> {
  const uv = (propMeta as unknown as Record<string, number[][]>)[String(n)]
  if (!uv) return Promise.resolve(null)
  return img(`prop${n}.webp`).then(im => ({ img: im, uv })).catch(() => null)
}
/** v47.5 동굴 언덕 바위(caverock.webp · propart.json "rock") */
export function loadCaveRock(): Promise<{ img: HTMLImageElement; uv: number[][] } | null> {
  const uv = (propMeta as unknown as Record<string, number[][]>).rock
  if (!uv) return Promise.resolve(null)
  return img('caverock.webp').then(im => ({ img: im, uv })).catch(() => null)
}

/** v47.14 혜화 님 「길이 정말 길처럼 완성도가 높아야」: ChatGPT 로 그린 위에서 본 길 바닥(surf_<종류>.webp, 512 이음새 없는 타일) */
export const SURF_ART = ['dirt', 'gravel', 'mossdirt', 'masa', 'sand', 'petal', 'leaf', 'pine', 'cave', 'crystal', 'cloud', 'grass'] as const
const scache = new Map<string, Promise<HTMLImageElement | null>>()
export function loadSurf(kind: string): Promise<HTMLImageElement | null> {
  if (!(SURF_ART as readonly string[]).includes(kind)) return Promise.resolve(null)
  let p = scache.get(kind)
  if (!p) { p = img(`surf_${kind}.webp`).catch(() => { scache.delete(kind); return null }); scache.set(kind, p) }
  return p
}
/** v47.16 세계마다 다른 건물 앞면 그림(facadeN.webp, 한 줄 네 칸: 큰 법당·작은 절집·기와 민가·초가) */
export const FACADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export function loadFacade(n: number): Promise<HTMLImageElement | null> {
  return FACADES.includes(n) ? img(`facade${n}.webp`).catch(() => null) : Promise.resolve(null)
}

/** v47.17 혜화 님 「자연을 더 정교하게」: 세계마다 큰 나무 8그루를 더 크고 자세하게 다시 그린 그림(treeN.webp, 칸 512x1024 · treeart.json) */
import treeMeta from './treeart.json'
export function loadTrees(n: number): Promise<{ img: HTMLImageElement; uv: number[][] } | null> {
  const uv = (treeMeta as unknown as Record<string, number[][]>)[String(n)]
  if (!uv) return Promise.resolve(null)
  return img(`tree${n}.webp`).then(im => ({ img: im, uv })).catch(() => null)
}
