// v17 주인공 고르기: 타이틀 화면에서 아이를 골라 그 아이의 그림(걷기/합장/앉기)으로 여행한다.
// 동자승 그림은 처음 받기(loadAll)에 들어 있고, 다른 아이는 고를 때 그 아이 것만 따로 받는다(3장, 약 0.4MB).
import chars from './chars.json'
import front from './front.json'
import { assetUrl } from './assets'

export interface CharInfo { id: string; name: string; h: number }
type Clips = Record<'walk' | 'hapjang' | 'sit', HTMLImageElement> & { climb?: HTMLImageElement }
export const CHARS = chars.list as CharInfo[]
const KEY = 'gow.char'

export function savedChar(): CharInfo {
  const id = localStorage.getItem(KEY)
  return CHARS.find(c => c.id === id) ?? CHARS[0]
}

const cache = new Map<string, Promise<Clips>>()
function img(file: string): Promise<HTMLImageElement> {
  const im = new Image(); im.decoding = 'async'; im.src = assetUrl(file)
  return im.decode().then(() => im)
}
/** 동자승이 아닌 아이의 그림 3장을 받는다(한 번 받으면 다시 받지 않음) */
export function loadChar(id: string): Promise<Clips> | null {
  if (id === 'monk') return null
  let p = cache.get(id)
  if (!p) {
    // v27.1 오르기 그림은 있으면 받고, 없으면(아직 안 그린 아이) 걷기 그림으로 오른다
    // v34 절벽 오르기를 없애서 오르기 그림은 받지 않는다(휴대폰 메모리 아끼기)
    const climb = Promise.resolve(undefined)
    p = Promise.all([img(`walk_${id}.webp`), img(`hapjang_${id}.webp`), img(`sit_${id}.webp`), climb])
      .then(([walk, hapjang, sit, climb]) => ({ walk, hapjang, sit, climb }))
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return p
}
/** v34 길벗끼리 마주 보고 합장: 아이마다 앞모습 합장 그림(hapf_{id}.webp, 설정은 front.json) */
const frontCache = new Map<string, Promise<{ img: HTMLImageElement; cfg: never } | null>>()
export function loadFront(id: string) {
  const cfg = (front as Record<string, unknown>)[id]
  if (!cfg) return Promise.resolve(null)
  let p = frontCache.get(id)
  if (!p) { p = img(`hapf_${id}.webp`).then(im => ({ img: im, cfg: cfg as never })).catch(() => null); frontCache.set(id, p) }
  return p
}
/** chars.json 의 그림 설정(동자승은 undefined → sprites.json) */
export function charCfg(id: string) {
  return (chars.clips as Record<string, unknown>)[id] as Record<'walk' | 'hapjang' | 'sit' | 'climb', never> | undefined
}

/** 타이틀 화면의 아이 고르기 줄 */
export function setupCharPick(el: HTMLElement, onPick?: (c: CharInfo) => void) {
  let cur = savedChar()
  el.innerHTML = ''
  for (const c of CHARS) {
    const b = document.createElement('button')
    b.className = 'char'; b.dataset.id = c.id
    b.setAttribute('aria-label', c.name)
    b.innerHTML = `<img src="${assetUrl(`face_${c.id}.webp`)}" alt=""><span>${c.name}</span>`
    b.addEventListener('click', () => {
      cur = c; localStorage.setItem(KEY, c.id); sync()
      void loadChar(c.id)?.catch(() => {})
      onPick?.(c)
    })
    el.appendChild(b)
  }
  const sync = () => el.querySelectorAll<HTMLButtonElement>('.char').forEach(b => b.classList.toggle('on', b.dataset.id === cur.id))
  sync()
  // 고른 아이가 줄 밖에 있으면 보이게 옮겨 둔다
  requestAnimationFrame(() => { const b = el.querySelector<HTMLElement>('.char.on'); if (b) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2 })
  void loadChar(cur.id)?.catch(() => {})
  return () => cur
}
