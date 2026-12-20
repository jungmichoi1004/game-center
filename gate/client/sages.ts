// v43 세계마다 다른 스승들(혜화 님: 물음을 주는 스님·도인이 여러 번 겹쳐 나오지 않게).
// 그림: ChatGPT 세계별 인물 시트 → public/assets/sageN.webp (칸 256x512, 4x2). 칸 0 = 그 세계 천왕문 큰스님, 1~7 = 가르침 스승.
// 열 세계 80명이 모두 다르고, 관문 문지기(kbow_*)·길 사람들(cast.ts)과도 겹치지 않는다.
import data from './sages.json'
import sprites from './sprites.json'
import { assetUrl } from './assets'

export type Gender = 'm' | 'f'
interface Cell { g: Gender; name: string; charH: number; feetY: number }
export interface Sage { id: string; w: number; i: number; g: Gender; name: string; role: string; h: number; cfg: typeof sprites.keeper_bow & { base: number } }

const CELLS = data as unknown as Cell[][]
const roleOf = (name: string) =>
  /큰스님|큰비구니/.test(name) ? '천왕문을 지키는 큰스님' : /선사/.test(name) ? '선을 지도하는 선사' : /비구니/.test(name) ? '명상을 지도하는 비구니 스님'
  : /도인/.test(name) ? '산속에 머무는 도인' : /학승/.test(name) ? '경전과 마음을 공부하는 학승' : /행자/.test(name) ? '부지런히 수행하는 행자'
  : /보살/.test(name) ? '자비로운 보살' : /할머니/.test(name) ? '세월의 지혜를 가진 할머니' : '길 위의 지혜로운 처사'
const hOf = (name: string, i: number) => i === 0 ? 1.86 : /할머니/.test(name) ? 1.48 : /보살/.test(name) ? 1.6 : /비구니/.test(name) ? 1.64 : /행자|학승/.test(name) ? 1.72 : 1.76

/** 세계 n(1부터)의 칸 i 스승. 그림이 없는 세계는 undefined */
export function sage(w: number, i: number): Sage | undefined {
  const c = CELLS[w - 1]?.[i]; if (!c) return undefined
  return {
    id: `s${w}_${i}`, w, i, g: c.g, name: c.name, role: roleOf(c.name), h: hOf(c.name, i),
    cfg: { fw: 256, fh: 512, cols: 4, rows: 2, frames: 1, fps: 1, anchorX: 0.5, feetY: c.feetY, charH: c.charH, atlasW: 1024, atlasH: 1024, base: i },
  }
}
export const sageById = (id: string) => { const m = /^s(\d+)_(\d)$/.exec(id); return m ? sage(+m[1], +m[2]) : undefined }
export const hasSages = (w: number) => !!CELLS[w - 1]?.length
export const sageUrl = (w: number) => assetUrl(`sage${w}.webp`)
const imgs = new Map<number, Promise<HTMLImageElement>>()
export function sageImg(w: number): Promise<HTMLImageElement> {
  let p = imgs.get(w)
  if (!p) { const im = new Image(); im.src = sageUrl(w); p = im.decode().then(() => im); p.catch(() => imgs.delete(w)); imgs.set(w, p) }
  return p
}
