// v38 길 나누기: 한 세계를 걷는 사람이 많으면 길(방)을 여러 개로 나눈다. 서버(functions)와 화면(client)이 같은 이름을 쓴다.
//  · 한 길에 LANE_CAP 명까지 보통 입장, 인연·도반이 있는 길은 LANE_KEEP 자리를 더 쓸 수 있다(꽉 찬 길에도 인연은 들어감)
//  · 새 사람은 덜 찬 길 중 가장 북적이는 길부터 채운다(사람이 많이 보이게)
export const LANE_CAP = 40
export const LANE_KEEP = 10
export const LANE_NAMES = ['연꽃길', '솔바람길', '대숲길', '이슬길', '구름길', '산새길', '물소리길', '단풍길', '들꽃길', '이끼길', '바위길', '별빛길']
/** 길 번호(1부터) → 이름. 열두 길이 넘으면 「연꽃길 2」처럼 */
export function laneName(n: number) {
  if (!(n >= 1)) return '함께 걷는 길'
  const i = (n - 1) % LANE_NAMES.length, k = Math.floor((n - 1) / LANE_NAMES.length)
  return LANE_NAMES[i] + (k ? ` ${k + 1}` : '')
}
export const DOBAN_MAX = 6
