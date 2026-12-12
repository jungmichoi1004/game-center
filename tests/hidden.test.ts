/** 숨은그림 engine unit tests. npx vitest run tests/hidden.test.ts */
import { describe, it, expect } from 'vitest'
import { HEARTS, HINTS, HiddenRun, IMG_H, IMG_W, STAGE_COUNT, hitFactor, isStageUnlocked, kkHit, modeOf, replayHidden, sceneNoOf } from '../src/hidden/engine'
import { SCENES, sceneByNo } from '../src/hidden/scenes'

const s1 = sceneByNo(1)!
function solve(mode: 'diff' | 'find', gap = 3000, extra: number[][] = []) {
  const run = new HiddenRun(s1, mode)
  let t = 0
  for (const e of extra) expect(run.apply([(t += gap), ...e])).not.toBeNull()
  for (const tg of run.targets.slice(0, run.need)) expect(run.apply([(t += gap), 0, tg.cx, tg.cy])?.kind).toBe('hit')
  return run
}

describe('숨은그림 scenes data', () => {
  it('50 scenes, each with 5 diffs + 8 items, 까꿍이 not on any target', () => {
    expect(SCENES.scenes.length).toBe(50)
    expect(STAGE_COUNT).toBe(100)
    for (const s of SCENES.scenes) {
      expect(s.diffs.length).toBeGreaterThanOrEqual(5)
      expect(s.items.length).toBeGreaterThanOrEqual(8)
      for (const t of [...s.diffs, ...s.items]) expect(hitFactor(t, s.kk.x, s.kk.y)).toBeGreaterThan(0.3)
    }
  })
  it('stage → scene/mode mapping', () => {
    expect([sceneNoOf(1), modeOf(1), sceneNoOf(2), modeOf(2), sceneNoOf(99), modeOf(100)]).toEqual([1, 'diff', 1, 'find', 50, 'find'])
  })
})

describe('숨은그림 engine', () => {
  it('finds all diffs → cleared, 3 stars when fast and clean', () => {
    const r = solve('diff', 3000)
    expect(r.finished && r.cleared).toBe(true)
    expect(r.stars).toBe(3)
    expect(r.score).toBe(5 * 100 + r.timeBonus)
  })
  it('find mode needs 8 items', () => {
    const r = solve('find', 2000)
    expect(r.need).toBe(8)
    expect(r.cleared).toBe(true)
  })
  it('duplicate tap does not count or cost a heart; 까꿍이 gives bonus once', () => {
    const r = new HiddenRun(s1, 'diff')
    const d = r.targets[0]
    expect(r.apply([1000, 0, d.cx, d.cy])?.kind).toBe('hit')
    expect(r.apply([2000, 0, d.cx, d.cy])?.kind).toBe('dup')
    expect(r.hearts).toBe(HEARTS)
    expect(r.apply([3000, 0, s1.kk.x, s1.kk.y])?.kind).toBe('kk')
    expect(r.apply([4000, 0, s1.kk.x, s1.kk.y])?.kind).toBe('dup')
    expect(r.score).toBe(100 + 150)
    expect(kkHit(s1, s1.kk.x + 20 / IMG_W, s1.kk.y)).toBe(true)
  })
  it('wrong taps cost hearts; 5 misses end the game uncleared', () => {
    const r = new HiddenRun(s1, 'diff')
    // a point far from all targets and 까꿍이
    let p: [number, number] | null = null
    for (let y = 0.02; y < 1 && !p; y += 0.03)
      for (let x = 0.02; x < 1 && !p; x += 0.03)
        if (r.targets.every((t) => hitFactor(t, x, y) > 1) && !kkHit(s1, x, y)) p = [x, y]
    expect(p).not.toBeNull()
    for (let k = 0; k < HEARTS; k++) expect(r.apply([1000 * (k + 1), 0, p![0], p![1]])?.kind).toBe('miss')
    expect(r.finished).toBe(true)
    expect(r.cleared).toBe(false)
    expect(r.stars).toBe(0)
    expect(r.score).toBe(0)
  })
  it('hints: max 3, cost points, lower stars', () => {
    const r = solve('diff', 2000, [[1], [1]])
    expect(r.hints).toBe(2)
    expect(r.stars).toBe(1)
    const r2 = new HiddenRun(s1, 'diff')
    for (let k = 0; k < HINTS; k++) expect(r2.apply([k * 10, 1])).not.toBeNull()
    expect(r2.apply([100, 1])).toBeNull()
  })
  it('replay validation: rejects bad events, unfinished games, time going backwards', () => {
    const r = solve('diff')
    expect(replayHidden(s1, 'diff', r.events).run!.score).toBe(r.score)
    expect(replayHidden(s1, 'diff', r.events.slice(0, 2)).error).toBe('not_finished')
    expect(replayHidden(s1, 'diff', [[100, 0, 2, 2]]).error).toBe('invalid_event')
    expect(replayHidden(s1, 'diff', [[100, 0, 0.5, 0.5], [50, 0, 0.5, 0.5]]).error).toBe('invalid_event')
    expect(replayHidden(s1, 'diff', []).error).toBe('no_events')
  })
  it('tap tolerance: just outside the box still counts, far away does not', () => {
    const t = s1.diffs[1]
    expect(hitFactor(t, t.cx + (t.rx * IMG_W + 20) / IMG_W, t.cy)).toBeLessThanOrEqual(1)
    expect(hitFactor(t, t.cx + (t.rx * IMG_W + 200) / IMG_W, t.cy)).toBeGreaterThan(1)
    expect(IMG_H).toBe(880)
  })
  it('unlock chain: next stage opens only after clearing the previous one', () => {
    const m = new Map<number, { cleared_at: number | null }>()
    expect(isStageUnlocked(m, 1)).toBe(true)
    expect(isStageUnlocked(m, 2)).toBe(false)
    m.set(1, { cleared_at: null })
    expect(isStageUnlocked(m, 2)).toBe(false)
    m.set(1, { cleared_at: 1 })
    expect(isStageUnlocked(m, 2)).toBe(true)
    expect(isStageUnlocked(m, 101)).toBe(false)
  })
})
