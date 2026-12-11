/** STROOP shared engine unit tests:  npx vitest run tests/stroop.test.ts */
import { describe, it, expect } from 'vitest'
import {
  STAGES,
  StroopRun,
  generateTrials,
  metricsOf,
  replayRun,
  starsFor,
  targetsFor,
  HEARTS,
  HEART_BONUS,
  OVER_PENALTY,
  FEVER_COMBO,
} from '../src/stroop/engine'
import { TARGETS } from '../src/stroop/targets'

describe('stage table', () => {
  it('has 15 stages in 5 chapters, every 3rd a boss', () => {
    expect(STAGES.length).toBe(15)
    STAGES.forEach((s, i) => {
      expect(s.n).toBe(i + 1)
      expect(s.chapter).toBe(Math.floor(i / 3) + 1)
      expect(s.boss).toBe(i % 3 === 2)
    })
  })
  it('targets are ordered pass < s2 < s3 for every stage', () => {
    expect(TARGETS.length).toBe(15)
    for (let n = 1; n <= 15; n++) {
      const t = targetsFor(n)
      expect(t.pass).toBeGreaterThan(0)
      expect(t.s2).toBeGreaterThan(t.pass)
      expect(t.s3).toBeGreaterThan(t.s2)
    }
  })
  it('starsFor follows targets', () => {
    const t = targetsFor(5)
    expect(starsFor(5, t.pass - 1)).toBe(0)
    expect(starsFor(5, t.pass)).toBe(1)
    expect(starsFor(5, t.s2)).toBe(2)
    expect(starsFor(5, t.s3)).toBe(3)
  })
})

describe('trial generation', () => {
  it('is deterministic per seed and stage', () => {
    expect(generateTrials(42, 9)).toEqual(generateTrials(42, 9))
    expect(generateTrials(42, 9)).not.toEqual(generateTrials(43, 9))
    expect(generateTrials(42, 9)).not.toEqual(generateTrials(42, 8))
  })
  it('produces valid trials with the right features per chapter', () => {
    for (const st of STAGES) {
      for (let seed = 1; seed <= 40; seed++) {
        const ts = generateTrials(seed * 7919, st.n)
        expect(ts.length).toBe(st.trials)
        ts.forEach((t, i) => {
          expect(t.buttons.length).toBe(st.colors)
          expect(new Set(t.buttons).size).toBe(st.colors)
          if (t.answer >= 0) expect(t.buttons).toContain(t.answer)
          if (t.kind === 'stroop') {
            expect(t.answer).toBe(t.nogo ? -1 : t.rule === 'color' ? t.ink : t.word)
          } else {
            const prev = ts[i - 1]
            expect(prev.kind).toBe('stroop')
            expect(t.answer).toBe(prev.ink)
          }
          if (st.trap) {
            expect(t.btnInk).not.toBeNull()
            t.btnInk!.forEach((ink, k) => expect(ink).not.toBe(t.buttons[k])) // label never in its own colour
          } else expect(t.btnInk).toBeNull()
          if (!st.switchP) expect(t.rule === 'meaning').toBe(false)
          if (!st.nogoP) expect(t.nogo).toBe(false)
          if (!st.memoryP) expect(t.kind).toBe('stroop')
        })
      }
    }
  })
  it('special cards actually appear in their chapters', () => {
    const count = (n: number, f: (t: ReturnType<typeof generateTrials>[number]) => boolean) =>
      Array.from({ length: 30 }, (_, s) => generateTrials(s + 1, n).filter(f).length).reduce((a, b) => a + b, 0)
    expect(count(7, (t) => t.rule === 'meaning')).toBeGreaterThan(30)
    expect(count(10, (t) => t.nogo)).toBeGreaterThan(30)
    expect(count(13, (t) => t.kind === 'memory')).toBeGreaterThan(20)
  })
})

describe('scoring', () => {
  const perfect = (n: number, rtFrac: number) => {
    const ts = generateTrials(777, n)
    const run = new StroopRun(n, ts)
    ts.forEach((t) => run.apply(t.answer, t.nogo ? t.limitMs : t.limitMs * rtFrac))
    return run
  }
  it('fast perfect play reaches 3 stars on every stage', () => {
    for (const st of STAGES) {
      const run = perfect(st.n, 0.25)
      expect(run.finished).toBe(true)
      expect(starsFor(st.n, run.score)).toBe(3)
      expect(run.hearts).toBe(HEARTS)
      expect(run.heartBonus).toBe(HEARTS * HEART_BONUS)
    }
  })
  it('combo multiplier and fever x2', () => {
    const ts = generateTrials(5, 1).map((t) => ({ ...t, nogo: false }))
    const run = new StroopRun(1, ts)
    const ev: number[] = []
    for (let k = 0; k < FEVER_COMBO; k++) ev.push(run.apply(ts[k].answer, ts[k].limitMs).points) // slowest → no speed bonus
    expect(ev[0]).toBe(100)
    expect(ev[1]).toBe(105)
    expect(ev[FEVER_COMBO - 1]).toBe(200)
  })
  it('mistakes cost hearts first, then -100 points; play continues to the end', () => {
    const ts = generateTrials(9, 2)
    const run = new StroopRun(2, ts)
    run.apply(ts[0].answer, 500)
    const s1 = run.score
    const wrong = (k: number) => (ts[k].answer + 1) % 4
    for (let k = 1; k <= 3; k++) expect(run.apply(wrong(k), 600).heartLost).toBe(true)
    expect(run.hearts).toBe(0)
    expect(run.score).toBe(s1)
    const ev = run.apply(wrong(4), 600)
    expect(ev.penalty).toBe(Math.min(OVER_PENALTY, s1))
    for (let k = 5; k < ts.length; k++) run.apply(-1, 99999) // all timeouts
    expect(run.finished).toBe(true)
    expect(run.score).toBeGreaterThanOrEqual(0)
    expect(run.heartBonus).toBe(0)
  })
  it('no-go: waiting is correct, pressing is a miss', () => {
    let ts = generateTrials(1, 10)
    for (let s = 2; !ts.some((t) => t.nogo); s++) ts = generateTrials(s, 10)
    const i = ts.findIndex((t) => t.nogo)
    const a = new StroopRun(10, ts)
    const b = new StroopRun(10, ts)
    for (let k = 0; k < i; k++) (a.apply(ts[k].answer, 800), b.apply(ts[k].answer, 800))
    expect(a.apply(-1, 0).outcome).toBe('held')
    expect(b.apply(ts[i].buttons[0], 400).outcome).toBe('pressed')
  })
  it('metrics: interference = incongruent - congruent RT', () => {
    const ts = generateTrials(31, 1)
    const run = new StroopRun(1, ts)
    ts.forEach((t) => run.apply(t.answer, t.word === t.ink ? 800 : 1100))
    const m = metricsOf(run)
    expect(m.accuracy).toBe(1)
    if (m.interferenceMs !== null) expect(m.interferenceMs).toBe(300)
    expect(m.focus).toBeGreaterThan(0)
    expect(m.focus).toBeLessThanOrEqual(100)
  })
})

describe('server replay', () => {
  it('re-scores identically to the client', () => {
    for (const n of [1, 6, 9, 12, 15]) {
      const ts = generateTrials(2024, n)
      const run = new StroopRun(n, ts)
      ts.forEach((t, k) => run.apply(k % 5 === 0 ? -1 : t.answer, 300 + ((k * 137) % 1500)))
      const r = replayRun(2024, n, run.responses)
      expect(r.valid).toBe(true)
      expect(r.run!.score).toBe(run.score)
    }
  })
  it('rejects malformed responses', () => {
    const ts = generateTrials(1, 1)
    const ok = ts.map((t) => [t.answer, 700])
    expect(replayRun(1, 1, ok.slice(1)).valid).toBe(false)
    expect(replayRun(1, 1, 'x').valid).toBe(false)
    expect(replayRun(1, 1, ok.map((r, i) => (i === 3 ? [9, 700] : r))).error).toBe('bad_answer') // colour 9 not in a 4-colour stage
    expect(replayRun(1, 1, ok.map((r, i) => (i === 3 ? [r[0], -5] : r))).error).toBe('bad_rt')
    expect(replayRun(1, 1, ok.map((r, i) => (i === 3 ? [r[0], 999999] : r))).error).toBe('bad_rt')
  })
})
