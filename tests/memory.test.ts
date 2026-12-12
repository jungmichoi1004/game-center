import { describe, it, expect } from 'vitest'
import {
  AVAILABLE_STAGES,
  CHAPTERS,
  DAILY,
  MemRun,
  STAGES,
  START_HEARTS,
  generateRounds,
  isStageUnlocked,
  metricsOf,
  nextAvailable,
  perfectTaps,
  prevAvailable,
  replayMemory,
  starsFor,
  answerOf,
  type Round,
} from '../src/memory/engine'
import { MEMORY_TARGETS, memTargets } from '../src/memory/targets'

function playPerfect(seed: number, stage: number) {
  const rounds = generateRounds(seed, stage)
  const run = new MemRun(stage, rounds)
  for (const r of rounds) {
    for (const t of perfectTaps(r)) expect(run.input(t)).not.toBeNull()
    expect(run.endRound(3000)).toBe(true)
  }
  return run
}
function wrongTap(r: Round, pos: number): number {
  if (r.kind === 'where') { const c = r.items[r.order[pos]].cell; return (c + 1) % (r.cols * r.rows) }
  if (r.kind === 'seq') return (r.seq[pos] + 1) % (r.cols * r.rows)
  if (r.kind === 'path') return (r.path[pos + 1] + 1) % (r.size * r.size)
  if (r.kind === 'digits') return (r.digits[pos] + 1) % 10
  return 0
}

describe('기억의 마을 engine', () => {
  it('10 chapters × 3 stages; 2nd release = all 10 chapters (30 stages)', () => {
    expect(CHAPTERS).toHaveLength(10)
    expect(CHAPTERS.every((c) => c.available)).toBe(true)
    expect(STAGES).toHaveLength(30)
    expect(AVAILABLE_STAGES).toEqual(Array.from({ length: 30 }, (_, i) => i + 1))
    for (const n of AVAILABLE_STAGES) expect(STAGES[n - 1].rounds.length).toBeGreaterThan(0)
    expect(STAGES.filter((s) => s.boss).map((s) => s.n)).toEqual([3, 6, 9, 12, 15, 18, 21, 24, 27, 30])
  })

  it('targets exist for every playable stage, ordered pass < ★★ < ★★★ < perfect score', () => {
    for (const n of [0, ...AVAILABLE_STAGES]) {
      const t = memTargets(n)
      expect(MEMORY_TARGETS[n]).toBeDefined()
      expect(t.pass).toBeLessThan(t.s2)
      expect(t.s2).toBeLessThan(t.s3)
      for (const seed of [1, 99, 123456, 0xdeadbeef]) expect(playPerfect(seed, n).score).toBeGreaterThan(t.s3)
    }
    expect(memTargets(31).pass).toBeGreaterThan(1e8) // unknown stage → unreachable
  })

  it('generation is deterministic per (seed, stage) and differs between seeds', () => {
    expect(generateRounds(42, 7)).toEqual(generateRounds(42, 7))
    expect(JSON.stringify(generateRounds(42, 7))).not.toEqual(JSON.stringify(generateRounds(43, 7)))
    expect(generateRounds(5, 0).map((r) => r.kind)).toEqual(DAILY.rounds.map((r) => r.kind))
  })

  it('generated rounds are well-formed (distinct cells, valid paths, pairs twice)', () => {
    for (let seed = 1; seed < 200; seed++)
      for (const n of AVAILABLE_STAGES)
        for (const r of generateRounds(seed, n)) {
          if (r.kind === 'where') expect(new Set(r.items.map((x) => x.cell)).size).toBe(r.items.length)
          if (r.kind === 'seq') for (let i = 1; i < r.seq.length; i++) expect(r.seq[i]).not.toBe(r.seq[i - 1])
          if (r.kind === 'path') {
            expect(new Set(r.path).size).toBe(r.path.length)
            for (let i = 1; i < r.path.length; i++) {
              const a = r.path[i - 1], b = r.path[i]
              const d = Math.abs(Math.floor(a / r.size) - Math.floor(b / r.size)) + Math.abs((a % r.size) - (b % r.size))
              expect(d).toBe(1)
            }
          }
          if (r.kind === 'shop') {
            expect(new Set(r.goods).size).toBe(r.goods.length)
            expect(r.list.every((g) => r.goods.includes(g))).toBe(true)
            expect(new Set(r.list).size).toBe(r.list.length)
          }
          if (r.kind === 'names' || r.kind === 'appt') {
            const n = r.kind === 'names' ? r.people.length : r.items.length
            expect(r.order.length).toBe(n)
            r.options.forEach((o, q) => {
              expect(o).toHaveLength(4)
              expect(new Set(o).size).toBe(4)
              expect(answerOf(r, q)).toBeGreaterThanOrEqual(0)
            })
            if (r.kind === 'names') expect(new Set(r.people.map((p) => p.name)).size).toBe(n)
            if (r.kind === 'appt') expect(new Set(r.items.map((x) => x.day)).size).toBe(n)
          }
          if (r.kind === 'change') {
            const diff = r.before.map((v, i) => (v !== r.after[i] ? i : -1)).filter((i) => i >= 0)
            expect(diff).toEqual([r.target])
            if (r.ctype === 'new') expect(r.before[r.target]).toBe(-1)
            if (r.ctype === 'gone') expect(r.after[r.target]).toBe(-1)
            if (r.ctype === 'swap') expect(r.after[r.target]).not.toBe(r.before[r.target])
            // the new object never already stands elsewhere in the room
            if (r.after[r.target] >= 0) expect(r.before.filter((v) => v === r.after[r.target]).length).toBe(0)
          }
          if (r.kind === 'pairs') {
            const cnt = new Map<number, number>()
            r.cards.forEach((f) => cnt.set(f, (cnt.get(f) || 0) + 1))
            expect([...cnt.values()].every((v) => v === 2)).toBe(true)
            expect(r.cards.length).toBe(r.cols * r.rows)
          }
        }
  })

  it('perfect play: full accuracy, hearts kept, heart bonus, server replay gives the same score', () => {
    const run = playPerfect(777, 30)
    const m = metricsOf(run)
    expect(m.accuracy).toBe(1)
    expect(run.hearts).toBe(START_HEARTS)
    expect(run.heartBonus).toBe(START_HEARTS * 150)
    const rep = replayMemory(777, 30, run.responses)
    expect(rep.valid).toBe(true)
    expect(rep.run!.score).toBe(run.score)
    expect(rep.metrics!.spanSeq).toBe(6)
  })

  it('mistakes: lose a heart, break combo; after 3 hearts → points are deducted but the game continues', () => {
    const rounds = generateRounds(11, 7) // 5 digit rounds
    const run = new MemRun(7, rounds)
    for (let k = 0; k < 5; k++) {
      const r = rounds[k] as Extract<Round, { kind: 'digits' }>
      const taps = r.digits.map((d, i) => (i === 0 ? (d + 1) % 10 : d)) // first digit wrong
      for (const t of taps) run.input(t)
      run.endRound(2000)
    }
    expect(run.finished).toBe(true)
    expect(run.hearts).toBe(0)
    expect(run.combo).toBe(0)
    expect(metricsOf(run).accuracy).toBe(0)
    // partial credit (digits correct) minus the 2 dead-heart penalties
    expect(run.score).toBeGreaterThanOrEqual(0)
    expect(run.score).toBeLessThan(memTargets(7).pass)
  })

  it('seq/path: a wrong tap ends the round immediately with partial credit', () => {
    const rounds = generateRounds(3, 4)
    const run = new MemRun(4, rounds)
    const r = rounds[0] as Extract<Round, { kind: 'seq' }>
    expect(run.input(r.seq[0])!.type).toBe('step')
    const ev = run.input(wrongTap(r, 1))!
    expect(ev.type).toBe('roundFail')
    expect(ev.done).toBe(true)
    expect(ev.heartLost).toBe(true)
    expect(run.input(r.seq[1])).toBeNull() // no more taps after the round ended
  })

  it('pairs: try limit ends the round; no hearts lost; bonus for remaining tries', () => {
    const rounds = generateRounds(9, 10)
    const r = rounds[0] as Extract<Round, { kind: 'pairs' }>
    const run = new MemRun(10, rounds)
    // always flip two different faces → misses until tries run out
    const a = 0, b = r.cards.findIndex((f) => f !== r.cards[0])
    let ev: any
    for (let i = 0; i < r.tries; i++) { run.input(a); ev = run.input(b) }
    expect(ev.done).toBe(true)
    expect(run.hearts).toBe(START_HEARTS)
    expect(run.input(a)).toBeNull()
    const p = new MemRun(10, rounds)
    const taps = perfectTaps(r)
    let last: any
    for (const t of taps) last = p.input(t)
    expect(last.bonus).toBe((r.tries - r.cards.length / 2) * 20)
  })

  it('replay rejects tampered data', () => {
    const run = playPerfect(55, 16)
    const good = run.responses
    expect(replayMemory(55, 16, good).valid).toBe(true)
    expect(replayMemory(56, 16, good).valid).toBe(false) // other seed
    expect(replayMemory(55, 16, good.slice(0, -1)).error).toBe('bad_length')
    const extra = JSON.parse(JSON.stringify(good)); extra[0][0].push(0)
    expect(replayMemory(55, 16, extra).error).toBe('extra_taps')
    const short = JSON.parse(JSON.stringify(good)); short[0][0].pop()
    expect(replayMemory(55, 16, short).error).toBe('round_incomplete')
    const bad = JSON.parse(JSON.stringify(good)); bad[0][0][0] = 999
    expect(replayMemory(55, 16, bad).error).toBe('invalid_input')
    expect(replayMemory(55, 31, good).valid).toBe(false) // unknown stage
    expect(replayMemory(55, 16, 'x').valid).toBe(false)
  })

  it('unlock order runs 1 → 30 in sequence and never re-locks a played stage', () => {
    const pass = (n: number) => memTargets(n).pass
    const m = new Map<number, { best_score: number; cleared_at: number | null }>()
    expect(isStageUnlocked(m, 1, pass)).toBe(true)
    expect(isStageUnlocked(m, 2, pass)).toBe(false)
    m.set(1, { best_score: pass(1) - 10, cleared_at: null })
    expect(isStageUnlocked(m, 2, pass)).toBe(false) // below target
    m.set(1, { best_score: pass(1), cleared_at: 1 })
    expect(isStageUnlocked(m, 2, pass)).toBe(true)
    expect(prevAvailable(13)).toBe(12)
    expect(nextAvailable(12)).toBe(13)
    expect(nextAvailable(18)).toBe(19)
    expect(nextAvailable(30)).toBe(null)
    expect(isStageUnlocked(m, 13, pass)).toBe(false)
    m.set(12, { best_score: pass(12), cleared_at: 1 })
    expect(isStageUnlocked(m, 13, pass)).toBe(true)
    expect(isStageUnlocked(m, 16, pass)).toBe(false) // 1차 players who cleared 12 must now clear 13–15 first
    const m2 = new Map([[16, { best_score: 10, cleared_at: null }]])
    expect(isStageUnlocked(m2, 16, pass)).toBe(true) // already played in 1차 → stays open
  })

  it('shop: any order, each list item scores; wrong pick costs a heart; picking twice is invalid', () => {
    const rounds = generateRounds(21, 13)
    const r = rounds[0] as Extract<Round, { kind: 'shop' }>
    const run = new MemRun(13, rounds)
    const right = perfectTaps(r).reverse()
    const wrong = r.goods.findIndex((g) => !r.list.includes(g))
    expect(run.input(right[0])!.type).toBe('ok')
    expect(run.input(right[0])).toBeNull()
    const ev = run.input(wrong)!
    expect(ev.type).toBe('bad')
    expect(ev.heartLost).toBe(true)
    expect(run.input(right[1])!.done).toBe(true)
    expect(metricsOf(run).kinds.shop).toEqual({ units: 3, correct: 2 })
  })

  it('names / appt: one answer per question, wrong answer reveals the right option', () => {
    for (const stage of [19, 24]) {
      const rounds = generateRounds(8, stage)
      const r = rounds[0] as Extract<Round, { kind: 'names' | 'appt' }>
      const run = new MemRun(stage, rounds)
      const p = perfectTaps(r)
      const ev = run.input((p[0] + 1) % 4)!
      expect(ev.type).toBe('bad')
      expect(ev.expect).toBe(p[0])
      expect(run.input(4)).toBeNull() // out of range
      for (let q = 1; q < p.length; q++) run.input(p[q])
      expect(run.roundDone).toBe(true)
    }
    const a = generateRounds(3, 24)[0] as Extract<Round, { kind: 'appt' }>
    expect(a.time).toBe(true)
  })

  it('change: exactly one tap, right cell = +150 × combo, wrong = heart', () => {
    const rounds = generateRounds(4, 25)
    const r = rounds[0] as Extract<Round, { kind: 'change' }>
    const run = new MemRun(25, rounds)
    const ev = run.input(r.target)!
    expect(ev.type).toBe('roundOk')
    expect(ev.points).toBe(150)
    expect(run.input(r.target)).toBeNull()
    run.endRound(1500)
    const r2 = rounds[1] as Extract<Round, { kind: 'change' }>
    expect(run.input((r2.target + 1) % (r2.cols * r2.rows))!.type).toBe('roundFail')
    expect(run.hearts).toBe(START_HEARTS - 1)
  })

  it('boss 30 mixes all nine games', () => {
    expect(new Set(STAGES[29].rounds.map((r) => r.kind)).size).toBe(9)
  })

  it('stars follow the targets', () => {
    const t = { pass: 100, s2: 200, s3: 300 }
    expect([99, 100, 200, 300].map((s) => starsFor(s, t))).toEqual([0, 1, 2, 3])
  })
})
