// v31 개발 6단계 「사계절과 시간대」(원본 지시서 §10): 같은 길도 갈 때마다 조금씩 다른 풍경.
// · 시간대: 한국 시각으로 아침(5~9시)·낮(9~17시)·저녁(17~20시)·밤(20~5시). 설정에서 골라 둘 수도 있다
// · 계절: 한국 날짜로 봄(3~5월)·여름(6~8월)·가을(9~11월)·겨울(12~2월). 설정에서 골라 둘 수도 있다
// · 그리는 방법: 장면(canvas)에 CSS filter 를 하나 더 입히고, 화면 위에 얇은 덮개(#sky-fx)를 겹친다 → 그리기 횟수는 그대로
//   아침 = 엷은 안개와 여명 / 저녁 = 노을빛과 범종 / 밤 = 푸른 어둠·달·별·반딧불이·손에 든 등불
//   봄 = 꽃잎 / 여름 = 짙은 녹음 / 가을 = 단풍빛과 떨어지는 잎 / 겨울 = 설경과 내리는 눈
// · 세계 고유의 모습이 강한 곳은 계절을 덜 입힌다: 무명의 동굴(5)·고요의 설산(7, 늘 겨울)·불사의 문(10, 구름 위)
export type Tod = 'dawn' | 'day' | 'dusk' | 'night'
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export const TOD_NAME: Record<Tod, string> = { dawn: '아침', day: '낮', dusk: '저녁', night: '밤' }
export const SEASON_NAME: Record<Season, string> = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' }
const TODS: Tod[] = ['dawn', 'day', 'dusk', 'night'], SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter']
const KT = 'gow.tod', KS = 'gow.season'

const kst = (t = Date.now()) => new Date(t + 9 * 3600e3)
export function clockTod(t = Date.now()): Tod {
  const h = kst(t).getUTCHours()
  return h >= 5 && h < 9 ? 'dawn' : h >= 9 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night'
}
export function clockSeason(t = Date.now()): Season {
  const m = kst(t).getUTCMonth() + 1
  return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'
}
const qs = new URLSearchParams(location.search)
/** 설정값('auto' 또는 고른 값). 주소 ?tod=night&season=autumn 이 먼저(시험·미리보기용) */
export const todSetting = (): Tod | 'auto' => { const v = qs.get('tod') ?? localStorage.getItem(KT); return (TODS as string[]).includes(v ?? '') ? v as Tod : 'auto' }
export const seasonSetting = (): Season | 'auto' => { const v = qs.get('season') ?? localStorage.getItem(KS); return (SEASONS as string[]).includes(v ?? '') ? v as Season : 'auto' }
export function setTod(v: Tod | 'auto') { if (v === 'auto') localStorage.removeItem(KT); else localStorage.setItem(KT, v) }
export function setSeason(v: Season | 'auto') { if (v === 'auto') localStorage.removeItem(KS); else localStorage.setItem(KS, v) }
/** v34 혜화 님: 「밤 화면 없이」 — 시계를 따라 어두워지지 않고 늘 밝은 낮. 설정에서 아침·저녁만 골라 볼 수 있다(밤은 없앰) */
export const tod = (): Tod => { const s = todSetting(); return s === 'auto' || s === 'night' ? 'day' : s }
export const season = (): Season => { const s = seasonSetting(); return s === 'auto' ? clockSeason() : s }
/** 세계 n 에서 실제로 보일 계절(설산은 늘 겨울, 동굴·구름 위는 계절 없음) */
export function seasonIn(n: number): Season | null { return n === 7 ? 'winter' : n === 5 || n === 10 ? null : season() }

const TOD_FILTER: Record<Tod, string> = {
  dawn: 'brightness(1.03) saturate(0.88) sepia(0.1)',
  day: '',
  dusk: 'sepia(0.3) saturate(1.22) hue-rotate(-12deg) brightness(0.88)',
  night: 'brightness(0.52) saturate(0.6) contrast(1.1)',
}
const SEASON_FILTER: Record<Season, string> = {
  spring: 'saturate(1.06)',
  summer: 'saturate(1.18) contrast(1.03)',
  autumn: 'sepia(0.32) saturate(1.45) hue-rotate(-18deg)',
  winter: '',   // v39 혜화 님: 겨울에도 흐리게 바래지 않고 맑게(눈도 내리지 않음)
}
/** 세계 색(filter) 뒤에 이어 붙일 시간·계절 색 */
export function skyFilter(n: number): string {
  const t = tod(), s = seasonIn(n)
  const parts = [s ? SEASON_FILTER[s] : '', n === 5 && t === 'night' ? 'brightness(0.8)' : TOD_FILTER[t]]   // 동굴은 이미 어두워서 밤에도 조금만
  return parts.filter(Boolean).join(' ')
}
/** 화면 덮개 class (#sky-fx) */
export function skyClass(n: number, lite: boolean) {
  const t = tod(), s = seasonIn(n)
  return `sky sky-${t}${s ? ` sea-${s}` : ''}${n === 5 ? ' sky-cave' : ''}${lite ? ' sky-lite' : ''}`
}
/** 지금 풍경 이름(예: 「겨울 저녁」) */
export function skyLabel(n: number) { const s = seasonIn(n); return `${s ? SEASON_NAME[s] + ' ' : ''}${TOD_NAME[tod()]}` }
/** 밤이면 손에 등불을 든다 */
export const isNight = () => tod() === 'night'
