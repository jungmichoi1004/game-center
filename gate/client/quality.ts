// 화질 3단계 + 자동 조절. 실제 휴대폰 성능에 따라 자동으로 한 단계씩 낮춘다(올리지는 않음 → 깜빡임 방지).
export type Tier = 'low' | 'mid' | 'high'
export type QualityMode = 'auto' | Tier
/** pr: 최대 픽셀 배율, density: 풀·나무 표시 비율(0~1), petals: 꽃잎 수, far: 그리는 거리 */
export interface TierCfg { pr: number; density: number; petals: number; aniso: number; far: number }
export const TIERS: Record<Tier, TierCfg> = {
  // v8.1: 대표님 폰이 「낮음」(배율 1)에서 60fps → 보통·높음의 화면 배율을 올려 선명하게(휴대폰 화면은 보통 2~3배 배율)
  low: { pr: 1, density: 0.5, petals: 0, aniso: 2, far: 70 },
  mid: { pr: 2, density: 0.85, petals: 80, aniso: 4, far: 90 },
  high: { pr: 2.5, density: 1, petals: 130, aniso: 8, far: 100 },
}
export const MAX_PETALS = 160
export const TIER_LABEL: Record<QualityMode, string> = { auto: '자동', low: '낮음', mid: '보통', high: '높음' }
const ORDER: Tier[] = ['low', 'mid', 'high']

export function initialTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number }
  const mem = nav.deviceMemory ?? 4
  const cores = nav.hardwareConcurrency ?? 4
  // v8.1: 아이폰은 메모리·코어 값을 알려 주지 않아(코어 4로 보임) 예전엔 「낮음」으로 시작 → 화면이 1/3 해상도로 뿌옇게 보였다.
  // 이제는 「보통」 이상으로 시작하고, 실제로 느리면(2초 평균 26fps 미만) 자동으로 한 단계씩 낮춘다.
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (mem <= 2 && !ios) return 'low'
  if (ios || (mem >= 6 && cores >= 6)) return 'high'
  return 'mid'
}

/** 2초 단위로 평균 fps를 재서, 자동 모드에서 계속 느리면 한 단계 낮춘다. */
export class Governor {
  private acc = 0; private n = 0; private warm = 3; private cool = 0
  fps = 0
  constructor(private onDrop: () => void) {}
  sample(dt: number, auto: boolean, tier: Tier) {
    this.acc += dt; this.n++
    if (this.acc < 2) return
    this.fps = this.n / this.acc; this.acc = 0; this.n = 0
    if (this.warm > 0) { this.warm -= 2; return }
    if (this.cool > 0) { this.cool -= 2; return }
    if (auto && this.fps < 26 && tier !== 'low') { this.cool = 6; this.onDrop() }
  }
  reset() { this.warm = 3; this.acc = 0; this.n = 0 }
}
export const lower = (t: Tier): Tier => ORDER[Math.max(0, ORDER.indexOf(t) - 1)]
