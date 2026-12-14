import { describe, it, expect } from 'vitest'
import {
  PROGRAMS, EPOCH, cycleMs, phaseAt, nextCycleStart, buildTimeline, stateAt, scaleOf, programById, durationLabel, fmtMs, fmtClock,
} from '../src/meditation/programs'
import { isCompleted, togetherSec, streakFromDays } from '../src/meditation/rules'

const P = (id: string) => programById(id)!

describe('논문 값 불변 시험 (대표님 허락 없이 바꾸지 말 것)', () => {
  it('프로그램은 4가지', () => {
    expect(PROGRAMS.map((p) => p.id).sort()).toEqual(['bhramari', 'box', 'breathing_478', 'sigh'])
  })
  it('박스 호흡 4·4·4·4 / 한 숨 16초 / 5분 (Balban 2023)', () => {
    const p = P('box')
    expect(p.cycle.map((x) => [x.kind, x.ms])).toEqual([['in', 4000], ['hold', 4000], ['out', 4000], ['hold2', 4000]])
    expect(cycleMs(p)).toBe(16_000)
    expect(p.totalMs).toBe(300_000)
  })
  it('4-7-8: 4·7·8 / 6번×3세트 / 쉼 60초 / 462,000ms (Vierra 2022)', () => {
    const p = P('breathing_478')
    expect(p.cycle.map((x) => [x.kind, x.ms])).toEqual([['in', 4000], ['hold', 7000], ['out', 8000]])
    expect(cycleMs(p)).toBe(19_000)
    expect(p.cyclesPerSet).toBe(6)
    expect(p.sets).toBe(3)
    expect(p.restBetweenSetsMs).toBe(60_000)
    expect(p.totalMs).toBe(462_000)
    expect(p.prep).toBeTruthy()
  })
  it('벌 호흡: 한 숨 10초(1분 6번) / 5분 / 허밍 내쉬기 (Nivethitha 2017)', () => {
    const p = P('bhramari')
    expect(cycleMs(p)).toBe(10_000)
    expect(60_000 / cycleMs(p)).toBe(6)
    expect(p.totalMs).toBe(300_000)
    expect(p.cycle.some((x) => x.kind === 'hum')).toBe(true)
  })
  it('한숨 호흡: 두 번 들이쉬기(in, in2) + 내쉬기 / 5분 (Balban 2023)', () => {
    const p = P('sigh')
    expect(p.cycle.map((x) => x.kind)).toEqual(['in', 'in2', 'out'])
    expect(p.totalMs).toBe(300_000)
  })
  it('네 프로그램 모두 1분 10번 미만의 느린 호흡', () => {
    for (const p of PROGRAMS) expect(60_000 / cycleMs(p)).toBeLessThan(10)
  })
  it('고르기 카드 시간 문구', () => {
    expect(durationLabel(P('box'))).toBe('5분')
    expect(durationLabel(P('breathing_478'))).toBe('7분 42초')
  })
  it('기준 시각은 2026-12-15 00:00 KST', () => {
    expect(EPOCH).toBe(Date.parse('2026-12-15T00:00:00+09:00'))
  })
})

describe('phaseAt', () => {
  const box = P('box')
  it('경계값: 0, 단계 끝 −1ms, 단계 끝, 한 숨 끝', () => {
    expect(phaseAt(box, EPOCH).index).toBe(0)
    expect(phaseAt(box, EPOCH).into).toBe(0)
    expect(phaseAt(box, EPOCH + 3999).index).toBe(0)
    expect(phaseAt(box, EPOCH + 3999).left).toBe(1)
    expect(phaseAt(box, EPOCH + 4000).index).toBe(1)
    expect(phaseAt(box, EPOCH + 15_999).index).toBe(3)
    expect(phaseAt(box, EPOCH + 16_000).index).toBe(0)
    expect(phaseAt(box, EPOCH + 16_000).cycleStart).toBe(EPOCH + 16_000)
  })
  it('기준 시각 이전(음수 시간)도 같은 공식', () => {
    const a = phaseAt(box, EPOCH - 1)
    expect(a.index).toBe(3)
    expect(a.left).toBe(1)
    expect(phaseAt(box, EPOCH - 16_000).index).toBe(0)
  })
  it('아주 큰 시간에서도 맞다', () => {
    const t = EPOCH + 16_000 * 10_000_000 + 9_000
    expect(phaseAt(box, t).index).toBe(2)
    expect(phaseAt(box, t).into).toBe(1000)
  })
  it('두 기기가 같은 serverNow 면 같은 결과 (함께 숨쉬기)', () => {
    for (const p of PROGRAMS) for (let k = 0; k < 50; k++) {
      const t = EPOCH + k * 1234 + 7
      expect(phaseAt(p, t).index).toBe(phaseAt(p, t).index)
      expect(phaseAt(p, t).cycleStart + phaseAt(p, t).into).toBeLessThanOrEqual(t + cycleMs(p))
    }
  })
  it('항상 단계 합이 한 숨과 같고 left+into=ms', () => {
    for (const p of PROGRAMS) for (let k = 0; k < 200; k++) {
      const r = phaseAt(p, EPOCH + k * 997)
      expect(r.into + r.left).toBe(r.phase.ms)
    }
  })
})

describe('nextCycleStart', () => {
  const box = P('box')
  it('다음 숨 처음 (여유 3초 이상)', () => {
    expect(nextCycleStart(box, EPOCH + 1000)).toBe(EPOCH + 16_000)
    expect(nextCycleStart(box, EPOCH + 1000) - (EPOCH + 1000)).toBeGreaterThanOrEqual(3000)
  })
  it('3초도 안 남았으면 그다음 숨', () => {
    const now = EPOCH + 16_000 - 2500
    expect(nextCycleStart(box, now)).toBe(EPOCH + 32_000)
  })
  it('딱 3초 남았으면 그 숨', () => {
    expect(nextCycleStart(box, EPOCH + 13_000)).toBe(EPOCH + 16_000)
  })
  it('정확히 숨 시작 순간이면 minLead=0 일 때 바로 지금', () => {
    expect(nextCycleStart(box, EPOCH + 32_000, 0)).toBe(EPOCH + 32_000)
    expect(nextCycleStart(box, EPOCH + 32_000)).toBe(EPOCH + 48_000)
  })
  it('항상 숨 처음에 정렬된다', () => {
    for (const p of PROGRAMS) for (let k = 0; k < 100; k++) {
      const s = nextCycleStart(p, EPOCH + k * 3331 + 5)
      expect((s - EPOCH) % cycleMs(p)).toBe(0)
    }
  })
})

describe('4-7-8 세트 진행', () => {
  const p = P('breathing_478')
  const start = EPOCH + 19_000 * 50 // 숨 시작에 정렬
  const tl = buildTimeline(p, start)
  it('숨 6번 → 쉼 60초 → 다시 준비 → … 총 3세트', () => {
    const kinds = tl.segments.map((s) => s.kind)
    expect(kinds.filter((k) => k === 'breath')).toHaveLength(3)
    expect(kinds.filter((k) => k === 'rest')).toHaveLength(2)
    for (const s of tl.segments.filter((x) => x.kind === 'breath')) expect(s.end - s.start).toBe(6 * 19_000)
    for (const s of tl.segments.filter((x) => x.kind === 'rest')) expect(s.end - s.start).toBe(60_000)
  })
  it('쉼이 끝나면 다음 숨 처음에 다시 들어가고, 최대 한 숨(19초)만 길어진다', () => {
    for (const s of tl.segments.filter((x) => x.kind === 'breath' && x.set > 1)) expect((s.start - EPOCH) % 19_000).toBe(0)
    expect(tl.endAt - start).toBeGreaterThanOrEqual(462_000)
    expect(tl.endAt - start).toBeLessThanOrEqual(462_000 + 2 * 19_000)
  })
  it('숨 수 18번 보장 (세 세트 × 6번)', () => {
    let breaths = 0
    for (const s of tl.segments) if (s.kind === 'breath') breaths += (s.end - s.start) / 19_000
    expect(breaths).toBe(18)
  })
  it('stateAt: 시작 전·숨 중·쉼·다시 준비·마침', () => {
    expect(stateAt(p, tl, start, start - 5000).kind).toBe('before')
    const a = stateAt(p, tl, start, start + 20_000)
    expect(a.kind).toBe('breath')
    if (a.kind === 'breath') { expect(a.cycleNo).toBe(2); expect(a.set).toBe(1) }
    const restStart = tl.segments.find((s) => s.kind === 'rest')!.start
    expect(stateAt(p, tl, start, restStart + 1000).kind).toBe('rest')
    expect(stateAt(p, tl, start, tl.endAt).kind).toBe('done')
    expect(stateAt(p, tl, start, tl.endAt - 1).kind).toBe('breath')
  })
  it('세트 없는 프로그램은 한 덩어리', () => {
    const box = P('box')
    const t2 = buildTimeline(box, EPOCH)
    expect(t2.segments).toHaveLength(1)
    expect(t2.endAt).toBe(EPOCH + 300_000)
  })
})

describe('동그라미 크기', () => {
  const box = P('box'), sigh = P('sigh')
  it('들이쉬면 커지고 멈추면 그대로, 내쉬면 작아진다', () => {
    expect(scaleOf(box, 'in', 0)).toBeCloseTo(0.55)
    expect(scaleOf(box, 'in', 1)).toBeCloseTo(1)
    expect(scaleOf(box, 'hold', 0.5)).toBe(1)
    expect(scaleOf(box, 'out', 0)).toBeCloseTo(1)
    expect(scaleOf(box, 'out', 1)).toBeCloseTo(0.55)
    expect(scaleOf(box, 'hold2', 0.5)).toBeCloseTo(0.55)
  })
  it('한숨 호흡: 0.55→0.85, 한 번 더 0.85→1.0', () => {
    expect(scaleOf(sigh, 'in', 1)).toBeCloseTo(0.85)
    expect(scaleOf(sigh, 'in2', 0)).toBeCloseTo(0.85)
    expect(scaleOf(sigh, 'in2', 1)).toBeCloseTo(1)
  })
})

describe('완료 판정·연속 일수', () => {
  const box = P('box')
  it('완료: 95% − 5초 이상 + 출석 60% 이상', () => {
    expect(isCompleted(box, 300, 60)).toBe(true)
    expect(isCompleted(box, 280, 56)).toBe(true) // 285-5=280 경계
    expect(isCompleted(box, 279, 56)).toBe(false)
    expect(isCompleted(box, 300, 35)).toBe(false) // 출석 너무 적음
    expect(isCompleted(box, 300, 36)).toBe(true) // 300/5*0.6 = 36
    expect(isCompleted(box, 60, 12)).toBe(false) // 너무 일찍
  })
  it('함께한 초는 마지막 출석+5초까지만', () => {
    expect(togetherSec(1000, 61_000, 1_000_000)).toBe(65)
    expect(togetherSec(1000, 61_000, 31_000)).toBe(30)
    expect(togetherSec(5000, 1000, 2000)).toBe(0)
  })
  it('연속 일수: 오늘까지·어제까지·끊김·자정 경계', () => {
    expect(streakFromDays(['2026-12-14', '2026-12-13', '2026-12-12'], '2026-12-14')).toBe(3)
    expect(streakFromDays(['2026-12-13', '2026-12-12'], '2026-12-14')).toBe(2) // 오늘 아직 → 어제까지 유지
    expect(streakFromDays(['2026-12-12'], '2026-12-14')).toBe(0) // 이틀 전 → 끊김
    expect(streakFromDays(['2026-12-14', '2026-12-12'], '2026-12-14')).toBe(1)
    expect(streakFromDays(['2026-12-31', '2027-01-01'], '2027-01-01')).toBe(2) // 연말 경계
    expect(streakFromDays(['2026-12-14', '2026-12-14'], '2026-12-14')).toBe(1) // 중복
    expect(streakFromDays([], '2026-12-14')).toBe(0)
  })
})

describe('표시 문구', () => {
  it('fmtMs / fmtClock', () => {
    expect(fmtMs(462_000)).toBe('7분 42초')
    expect(fmtMs(300_000)).toBe('5분')
    expect(fmtMs(42_000)).toBe('42초')
    expect(fmtClock(192_000)).toBe('3:12')
  })
})
