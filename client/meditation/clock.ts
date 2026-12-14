/**
 * 서버 시계 맞추기 (§4-3). 기기 시계가 아니라 서버 시각으로 모두 같은 숨을 쉰다.
 *  - /api/meditation/clock 을 5번 불러 왕복 시간(RTT)이 가장 짧은 값으로 offset 을 정한다.
 *  - 이후 beat 응답으로 조금씩(100ms 이하) 보정한다.
 *  - ?speed=N (개발 미리보기 전용, localhost 에서만): 시험용 빠른 시계. 운영에서는 무시된다.
 */
import { api } from '../net'

let offset = 0
let speed = 1
const VIRTUAL_BASE = Date.UTC(2026, 11, 14, 15, 0, 0) // programs.ts EPOCH 와 같은 값 (빠른 시계의 기준점)

export const isDevHost = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
export const getSpeed = () => speed
export const getOffset = () => offset

/** 지금의 서버 시각 (ms) */
export function serverNow(): number {
  if (speed === 1) return Date.now() + offset
  // 빠른 시계: 서버 시각을 기준점에서부터 N배로 늘려 쓴다 → 기기가 달라도 같은 가상 시간을 본다
  return VIRTUAL_BASE + (Date.now() + offset - VIRTUAL_BASE) * speed
}

export function enableSpeed(n: number) {
  if (!isDevHost() || !(n > 1) || n > 60) return false
  speed = n
  return true
}

/** 5번 재서 가장 빠른 왕복의 값을 쓴다. 실패해도 이전 값 유지. */
export async function syncClock(samples = 5): Promise<boolean> {
  let best: { rtt: number; off: number } | null = null
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now()
    try {
      const r = await api<{ now: number }>('/meditation/clock', { timeout: 4000 })
      const t1 = Date.now()
      const rtt = t1 - t0
      const off = r.now + rtt / 2 - t1
      if (!best || rtt < best.rtt) best = { rtt, off }
    } catch {
      /* 다음 시도 */
    }
  }
  if (!best) return false
  offset = best.off
  return true
}

/** beat 응답으로 보정: 한 번에 100ms 넘게 바꾸지 않는다. 왕복이 느린 응답(>1.2초)은 믿지 않는다. */
export function observe(serverTime: number, t0: number, t1: number) {
  if (speed !== 1) return
  const rtt = t1 - t0
  if (!(rtt >= 0) || rtt > 1200) return
  const target = serverTime + rtt / 2 - t1
  const d = target - offset
  offset += Math.max(-100, Math.min(100, d))
}
