import { describe, it, expect } from 'vitest'
import {
  BlinkDetector, Series, bestLagCorrelation, detrend, expectedMouth, headPoseFromMatrix, matchMouth, motionPerSec,
  mouthShape, pearson, qualityOf, softLine, stillnessOf,
} from '../src/meditation/signals'

/** x축 회전 deg 도 행렬 (열 우선 4x4) */
function rotX(deg: number, tz = -30): number[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  // 행: [1 0 0 0; 0 c -s 0; 0 s c tz]  → 열 우선
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, tz, 1]
}
function rotY(deg: number): number[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  // 행: [c 0 s; 0 1 0; -s 0 c]
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, -30, 1]
}

describe('카메라 실험 · 머리 방향', () => {
  it('앞뒤 끄덕임(pitch)과 거리(tz)를 읽는다', () => {
    const p = headPoseFromMatrix(rotX(12, -35))!
    expect(p.pitch).toBeCloseTo(12, 3)
    expect(p.yaw).toBeCloseTo(0, 3)
    expect(p.tz).toBe(-35)
  })
  it('좌우 돌림(yaw)', () => {
    expect(headPoseFromMatrix(rotY(20))!.yaw).toBeCloseTo(20, 3)
  })
  it('이상한 입력은 null', () => {
    expect(headPoseFromMatrix([1, 2, 3])).toBeNull()
  })
})

describe('카메라 실험 · 눈 깜빡임', () => {
  it('감았다 뜨면 1번, 너무 빠른 반복은 1번으로 센다', () => {
    const b = new BlinkDetector()
    let n = 0, t = 0
    const feed = (v: number) => { t += 33; if (b.push(t, v)) n++ }
    ;[0.1, 0.2, 0.7, 0.8, 0.4, 0.1].forEach(feed)
    expect(n).toBe(1)
    // 바로 뒤(66ms)에 또 감았다 뜸 → 한 번으로 센다
    ;[0.9, 0.1].forEach(feed)
    expect(n).toBe(1)
    // 반쯤만 감김(0.4)은 깜빡임이 아니다
    ;[0.1, 0.4, 0.4, 0.1, 0.1, 0.1].forEach(feed)
    expect(n).toBe(1)
    // 충분히 떨어진 다음 깜빡임은 센다
    ;[0.9, 0.1].forEach(feed)
    expect(n).toBe(2)
  })
  it('분당 횟수', () => {
    const b = new BlinkDetector()
    for (let i = 0; i < 6; i++) { b.push(i * 5000 + 100, 0.9); b.push(i * 5000 + 300, 0.1) }
    expect(b.perMinute(30_000, 30_000)).toBeCloseTo(12, 5)
  })
})

describe('카메라 실험 · 입 모양', () => {
  it('열림·오므림·닫힘', () => {
    expect(mouthShape({ jawOpen: 0.4, mouthPucker: 0 })).toBe('open')
    expect(mouthShape({ jawOpen: 0.1, mouthPucker: 0.6 })).toBe('pursed')
    expect(mouthShape({ jawOpen: 0.02, mouthPucker: 0.05 })).toBe('closed')
  })
  it('단계별 기대: 4-7-8 내쉬기는 열거나 오므림, 벌 호흡은 늘 닫힘, 박스는 따지지 않음', () => {
    expect(expectedMouth('breathing_478', 'out')).toBe('open')
    expect(expectedMouth('breathing_478', 'in')).toBe('closed')
    expect(expectedMouth('bhramari', 'hum')).toBe('closed')
    expect(expectedMouth('box', 'out')).toBe('any')
    expect(matchMouth('open', 'pursed')).toBe(true)
    expect(matchMouth('open', 'closed')).toBe(false)
    expect(matchMouth('closed', 'open')).toBe(false)
    expect(matchMouth('any', 'open')).toBe(true)
  })
})

describe('카메라 실험 · 숨과 머리 움직임이 같이 가는지', () => {
  const dt = 66 // ms
  const N = 300 // 약 20초
  const T = 10_000 // 10초 숨
  const guide = Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i * dt) / T))
  it('pearson: 같은 모양 1, 뒤집힌 모양 -1', () => {
    expect(pearson(guide, guide)).toBeCloseTo(1, 6)
    expect(pearson(guide, guide.map((x) => -x))).toBeCloseTo(-1, 6)
    expect(pearson([1, 1, 1, 1], [1, 2, 3, 4])).toBe(0)
  })
  it('0.6초 늦게 따라가는 신호를 찾고 늦은 시간을 맞게 말한다', () => {
    const k = Math.round(600 / dt)
    const sig = guide.map((_, i) => guide[Math.max(0, i - k)] * 2 + 7)
    const r = bestLagCorrelation(guide, sig, dt)
    expect(r.r).toBeGreaterThan(0.97)
    expect(Math.abs(r.lagMs - k * dt)).toBeLessThanOrEqual(dt)
  })
  it('들이쉴 때 아래로 가는(반대 방향) 신호는 r 이 음수', () => {
    const r = bestLagCorrelation(guide, guide.map((x) => -x), dt, 0)
    expect(r.r).toBeLessThan(-0.99)
  })
  it('숨과 상관 없는 신호는 r 이 작다', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5
    const noise = Array.from({ length: N }, rnd)
    expect(Math.abs(bestLagCorrelation(guide, noise, dt).r)).toBeLessThan(0.35)
  })
  it('detrend: 느리게 흘러가는 값(서서히 숙임)을 빼도 숨 모양은 남는다', () => {
    const drift = guide.map((x, i) => x + i * 0.01)
    const d = detrend(drift, 60)
    expect(bestLagCorrelation(guide, d, dt, 500).r).toBeGreaterThan(0.8)
  })
})

describe('카메라 실험 · 움직임·품질·한 줄 말', () => {
  it('가만히 있으면 움직임 0', () => {
    expect(motionPerSec([0.5, 0.5, 0.5], [0.5, 0.5, 0.5], 66)).toBe(0)
  })
  it('초당 움직임: 66ms 에 0.01 이동 → 약 0.15/초', () => {
    const xs = [0, 0, 0, 0], ys = [0, 0.01, 0.02, 0.03]
    expect(motionPerSec(xs, ys, 66)).toBeCloseTo(0.01 / 0.066, 3)
  })
  it('고요함 3단계(임시 기준)', () => {
    expect(stillnessOf(0.02)).toBe('still')
    expect(stillnessOf(0.1)).toBe('small')
    expect(stillnessOf(0.5)).toBe('moving')
  })
  it('품질: 어려우면 이유를 말한다 (점수가 낮은 게 아니다)', () => {
    const ok = { samples: 60, faceRatio: 1, luma: 120, faceWidth: 0.4, motion: 0.05 }
    expect(qualityOf(ok)).toBe('ok')
    expect(qualityOf({ ...ok, samples: 3 })).toBe('starting')
    expect(qualityOf({ ...ok, luma: 20 })).toBe('dark')
    expect(qualityOf({ ...ok, faceRatio: 0.2 })).toBe('noface')
    expect(qualityOf({ ...ok, faceWidth: 0.08 })).toBe('far')
    expect(qualityOf({ ...ok, motion: 0.9 })).toBe('moving')
  })
  it('한 줄 말에는 숫자·점수·건강 효과 말이 없다', () => {
    const lines = new Set<string>()
    for (const q of ['ok', 'noface', 'dark', 'far', 'moving', 'starting'] as const)
      for (const s of ['still', 'small', 'moving'] as const)
        for (const r of [0, 0.7]) lines.add(softLine(q, s, r))
    for (const l of lines) {
      expect(l).not.toMatch(/\d|점|등급|순위|효과|치료|안정시|낮아/)
    }
    expect(softLine('dark', 'still', 0.9)).toContain('어두워')
  })
  it('Series 는 최대 길이를 넘기지 않는다', () => {
    const s = new Series(3); for (let i = 0; i < 10; i++) s.push(i)
    expect(s.v).toEqual([7, 8, 9])
  })
})
