/** 버블바다 engine unit tests. npx vitest run tests/bubble.test.ts */
import { describe, it, expect } from 'vitest'
import { Rng } from '../src/engine/rng'
import { LEGACY_BUBBLE_VERSION, BubbleRun, CHAPTERS, RAINBOW, STAGES, STAGE_COUNT, chainPoints, findChain, isStageUnlocked, neighborTable, replayBubble, starsFor } from '../src/bubble/engine'
import { BUBBLE_TARGETS, bubbleTargets } from '../src/bubble/targets'
import { botMove, simulate } from '../scripts/bubble-calibrate'

function playBot(stage: number, seed: number, a = 0.85, boosters = {}) {
  const run = new BubbleRun(stage, seed, boosters)
  const rng = new Rng(seed ^ 99)
  let t = 0
  while (!run.finished) {
    const mv = botMove(run, rng, a)
    t += run.timed ? 2500 : 1500
    if (run.timed && t > run.limitMs) break
    expect(run.apply([t, ...mv])).not.toBeNull()
  }
  run.timeUp()
  return run
}

describe('버블바다 engine', () => {
  it('30 stages in 10 chapters, targets for every stage + daily, increasing star thresholds', () => {
    expect(STAGES.length).toBe(STAGE_COUNT)
    expect(CHAPTERS.length).toBe(10)
    for (let n = 0; n <= 30; n++) {
      const t = bubbleTargets(n)
      expect(t.pass).toBeGreaterThan(0)
      expect(t.s2).toBeGreaterThan(t.pass)
      expect(t.s3).toBeGreaterThan(t.s2)
    }
    expect(Object.keys(BUBBLE_TARGETS).length).toBe(31)
    // bosses: passing = defeating the octopus king
    for (const s of STAGES.filter((s) => s.boss)) expect(bubbleTargets(s.n).pass).toBe(s.spec.boss!.hp)
    // early chapters use move limits, chapters 7-9 use the clock
    expect(STAGES.slice(0, 18).every((s) => !!s.spec.moves && !s.spec.timeSec)).toBe(true)
    expect(STAGES.slice(18, 27).every((s) => !!s.spec.timeSec)).toBe(true)
  })

  it('hex neighbours are symmetric and at most 6', () => {
    const nb = neighborTable(7, 8)
    for (let i = 0; i < 56; i++) {
      expect(nb[i].length).toBeLessThanOrEqual(6)
      for (const j of nb[i]) expect(nb[j]).toContain(i)
    }
    expect(nb[8].length).toBe(6) // inner cell
  })

  it('same seed → same board; starting board always has a move', () => {
    for (let s = 1; s <= 30; s++) {
      const a = new BubbleRun(s, 12345 + s)
      const b = new BubbleRun(s, 12345 + s)
      expect(JSON.stringify(a.cells)).toBe(JSON.stringify(b.cells))
      expect(a.hasMove()).toBe(true)
    }
  })

  it('rescues a shell-only board for free and preserves legacy behaviour', () => {
    for (const version of [undefined, LEGACY_BUBBLE_VERSION]) {
      const r = new BubbleRun(30, 5, {}, version)
      // One hidden triple and no ordinary path. An ink barrier surrounds it.
      for (const cell of r.cells) Object.assign(cell, { t: 2, c: 0, ice: 0, clam: 0 })
      for (const i of [0,1,2,3,4,5]) Object.assign(r.cells[i], { t: 0, c: i < 3 ? 0 : i-2 })
      r.cells[1].clam = 1
      r.cells[4].ice = 1
      expect(r.visibleMove()).toEqual([])
      expect(r.hasMove()).toBe(!!version)
      expect(r['ensureMove']()).toBe(!version)
      expect([r.movesUsed,r.score,r.bossDmg,r.shuffleUsed,r.cells[1].clam,r.cells[4].ice]).toEqual([0,0,0,false,1,1])
      if (!version) expect(r.apply([800,...r.visibleMove()])?.kind).toBe('chain')
    }
  })

  it('recovers the reported 10-3 layout for every possible hidden colour combination', () => {
    const rows = ['bkbrrkb','ygpkbpr','gyrpbrk','pgr?yyg','rgpgrgr','ykrgpbp','gprbr?r','bgbk?kg']
    for (let mask=0; mask<125; mask++) {
      const r = new BubbleRun(30,mask+1)
      let colors = mask
      for (const [i,ch] of [...rows.join('')].entries()) {
        const c = ch === '?' ? colors%5 : Math.max(0,'rbygp'.indexOf(ch))
        if (ch === '?') colors = Math.floor(colors/5)
        r.cells[i] = { t: ch === 'k' ? 2 : 0, c, ice: i===30 ? 1 : 0, clam: ch==='?' ? 1 : 0 }
      }
      r.movesUsed = 18
      r.score = r.bossDmg = 2420
      expect(r.visibleMove()).toEqual([])
      expect(r['ensureMove']()).toBe(true)
      expect([r.movesLeft,r.score,r.bossHpLeft,r.shuffleUsed]).toEqual([6,2420,1780,false])
      expect(r.cells.filter(c=>c.t===2)).toHaveLength(7)
      expect(r.cells.filter(c=>c.clam)).toHaveLength(3)
      expect(r.apply([1500,...r.visibleMove()])?.kind).toBe('chain')
    }
  })

  it('rescues isolated bubbles, hints bomb taps and sees rainbow endpoints', () => {
    const r = new BubbleRun(30, 77)
    for (const c of r.cells) Object.assign(c, { t: 2, c: 0, ice: 0, clam: 0 })
    r.cells[0].t = 1
    expect(r.visibleMove()).toEqual([0])
    for (const i of [0,1,2]) Object.assign(r.cells[i],{ t: 0,c: i===1 ? 1 : RAINBOW })
    expect(r.visibleMove()).toEqual([0,1,2])
    r.cells[1].t = 2
    expect(r['ensureMove']()).toBe(true)
    expect(r.visibleMove()).toHaveLength(3)
  })

  it('plays visible hints through every stage and replays the same score', () => {
    for (let stage=0; stage<=30; stage++) for (let seed=1; seed<=10; seed++) {
      const r = new BubbleRun(stage,seed)
      for (let t=1500; !r.finished && (!r.timed || t<r.limitMs); t+=1500) {
        const path=r.visibleMove()
        expect(path.some(i=>r.cells[i].clam)).toBe(false)
        const estimate = path.length >= 3 ? r.previewChain(path) : null
        const event = r.apply([t,...path])
        expect(event).toBeTruthy()
        if (estimate !== null) expect(event?.points).toBe(estimate)
      }
      r.timeUp()
      expect(replayBubble(seed,stage,{},r.responses).run?.score).toBe(r.score)
    }
  })

  it('keeps hidden shell answers out of previews and preserves the move on preview', () => {
    const r = new BubbleRun(30,8)
    for (const i of [0,1,2]) Object.assign(r.cells[i],{t:0,c:0,ice:0,clam:i===1 ? 1 : 0})
    const path = [0,1,2]
    const points = r.previewChain(path)
    r.cells[1].c = 1
    expect(r.previewChain(path)).toBe(points)
    expect(r.movesUsed).toBe(0)
    expect(r.apply([800,...path])?.kind).toBe('fail')
    expect(r.score).toBe(0)
    expect(r.movesUsed).toBe(1)
  })

  it('replays prior rules on a finished legacy boss round', () => {
    const r = new BubbleRun(30, 789, {}, LEGACY_BUBBLE_VERSION)
    for (let t=1000; !r.finished; t+=1000) {
      const move = r.visibleMove()
      expect(r.apply([t,...(move.length ? move : findChain(r,{clams:true,maxLen:3}))])).toBeTruthy()
    }
    expect(replayBubble(789,30,{},r.responses,LEGACY_BUBBLE_VERSION).run?.score).toBe(r.score)
  })

  it('chain scoring, illegal moves rejected', () => {
    const run = new BubbleRun(1, 777)
    const ch = findChain(run, { maxLen: 3 })
    expect(ch.length).toBe(3)
    // not adjacent / too short / repeated cell / bad time
    expect(new BubbleRun(1, 777).apply([100, ch[0], ch[1]])).toBeNull()
    expect(new BubbleRun(1, 777).apply([100, ch[0], ch[1], ch[0]])).toBeNull()
    expect(new BubbleRun(1, 777).apply([-5, ...ch])).toBeNull()
    const far = run.cells.findIndex((c, i) => i !== ch[0] && !run.nb[ch[1]].includes(i) && !ch.includes(i) && c.c === run.cells[ch[0]].c)
    if (far >= 0) expect(new BubbleRun(1, 777).apply([100, ch[0], ch[1], far])).toBeNull()
    const e = run.apply([100, ...ch])!
    expect(e.kind).toBe('chain')
    expect(e.points).toBe(chainPoints(3))
    expect(run.score).toBe(60)
    expect(run.movesUsed).toBe(1)
    expect(run.apply([50, ...findChain(run)])).toBeNull() // time going backwards
  })

  it('5+ chain makes an urchin bomb that clears neighbours', () => {
    let found = false
    for (let seed = 1; seed < 200 && !found; seed++) {
      const run = new BubbleRun(7, seed)
      const ch = findChain(run, { maxLen: 6 })
      if (ch.length < 5) continue
      const e = run.apply([500, ...ch])!
      expect(e.bombAt).toBeGreaterThanOrEqual(0)
      expect(run.cells[e.bombAt].t).toBe(1)
      const be = run.apply([900, e.bombAt])!
      expect(be.kind).toBe('bomb')
      expect(be.popped.length).toBeGreaterThanOrEqual(3)
      found = true
    }
    expect(found).toBe(true)
    // chapter 1-2 have no bombs
    for (let seed = 1; seed < 100; seed++) {
      const run = new BubbleRun(1, seed)
      const ch = findChain(run, { maxLen: 6 })
      if (ch.length >= 5) { expect(run.apply([500, ...ch])!.bombAt).toBe(-1); break }
    }
  })

  it('ice needs two pops; clam colour mismatch fails the move without points', () => {
    const run = new BubbleRun(11, 4242)
    const iced = run.cells.filter((c) => c.ice).length
    expect(iced).toBe(12)
    let st = new BubbleRun(26, 99)
    expect(st.cells.filter((c) => c.clam).length).toBe(8)
    // build a chain through a clam whose true colour differs from the chain colour
    let tested = false
    for (let seed = 1; seed < 400 && !tested; seed++) {
      st = new BubbleRun(26, seed)
      for (let i = 0; i < st.size && !tested; i++) {
        const c = st.cells[i]
        if (!c.clam) continue
        for (const a of st.nb[i]) for (const b of st.nb[a]) {
          if (tested || b === i || a === i) continue
          const ca = st.cells[a], cb = st.cells[b]
          if (ca.t || cb.t || ca.clam || cb.clam || ca.c === RAINBOW || ca.c !== cb.c || ca.c === c.c) continue
          const score0 = st.score
          const e = st.apply([300, b, a, i])!
          expect(e.kind).toBe('fail')
          expect(st.score).toBe(score0)
          expect(st.cells[i].clam).toBe(0)
          expect(st.clamMiss).toBe(1)
          tested = true
        }
      }
    }
    expect(tested).toBe(true)
  })

  it('fish flag: off-colour chains score 0; flag changes every N moves', () => {
    const run = new BubbleRun(19, 31337)
    const tgt = run.target!
    expect(tgt).not.toBeNull()
    const off = findChain(run, { maxLen: 3, color: run.spec.colors.find((c) => c !== tgt)! })
    const e = run.apply([1000, ...off])!
    expect(e.offTarget).toBe(true)
    expect(e.points).toBe(0)
    for (let k = 1; k < 4; k++) run.apply([1000 + k * 1000, ...findChain(run, { maxLen: 3 })])
    expect(run.movesUsed).toBe(4)
    expect(run.target).not.toBe(tgt) // consecutive flags differ
  })

  it('timed stage: moves after the clock are illegal; boss ends when beaten', () => {
    const run = new BubbleRun(22, 5)
    expect(run.apply([run.limitMs + 5000, ...findChain(run)])).toBeNull()
    const boss = playBot(30, 2024, 0.95)
    expect(boss.finished).toBe(true)
    if (boss.bossWin) expect(boss.score).toBeGreaterThanOrEqual(STAGES[29].spec.boss!.hp)
  })

  it('boosters: rainbow on board, plus adds moves/time, shuffle once', () => {
    const b = new BubbleRun(5, 1, { rainbow: true, plus: true, shuffle: true })
    expect(b.cells.filter((c) => c.c === RAINBOW).length).toBe(1)
    expect(b.movesMax).toBe(21)
    expect(new BubbleRun(22, 1, { plus: true }).limitMs).toBe(90000)
    expect(b.apply([100, -1])!.kind).toBe('shuffle')
    expect(b.apply([200, -1])).toBeNull()
    expect(new BubbleRun(5, 1).apply([100, -1])).toBeNull() // no booster
    expect(new BubbleRun(0, 1, { rainbow: true }).cells.some((c) => c.c === RAINBOW)).toBe(false) // daily ignores boosters
  })

  it('replay reproduces the exact score; tampering is detected', () => {
    for (const stage of [1, 9, 14, 20, 26, 29]) {
      const seed = 9000 + stage
      const boosters = stage % 2 ? { rainbow: true } : {}
      const run = playBot(stage, seed, 0.85, boosters)
      const rep = replayBubble(seed, stage, boosters, run.responses)
      expect(rep.valid).toBe(true)
      expect(rep.run!.score).toBe(run.score)
      // a different seed must not replay the same moves to the same score
      const other = replayBubble(seed + 1, stage, boosters, run.responses)
      expect(!other.valid || other.run!.score !== run.score).toBe(true)
    }
    const run = playBot(4, 55)
    expect(replayBubble(55, 4, {}, run.responses.slice(0, 3)).error).toBe('unfinished')
    const bad = run.responses.map((m) => m.slice())
    bad[0][1] = (bad[0][1] + 17) % 42
    expect(replayBubble(55, 4, {}, bad).valid).toBe(false)
    expect(replayBubble(55, 4, {}, 'x').valid).toBe(false)
  })

  it('unlock rule + stars', () => {
    const pass = (n: number) => bubbleTargets(n).pass
    const m = new Map<number, { best_score: number; cleared_at: number | null }>()
    expect(isStageUnlocked(m, 1, pass)).toBe(true)
    expect(isStageUnlocked(m, 2, pass)).toBe(false)
    m.set(1, { best_score: pass(1) - 1, cleared_at: null })
    expect(isStageUnlocked(m, 2, pass)).toBe(false)
    m.set(1, { best_score: pass(1), cleared_at: null })
    expect(isStageUnlocked(m, 2, pass)).toBe(true)
    expect(isStageUnlocked(m, 31, pass)).toBe(false)
    const t = { pass: 100, s2: 200, s3: 300 }
    expect([99, 100, 200, 300].map((s) => starsFor(s, t))).toEqual([0, 1, 2, 3])
  })

  it('targets vs calibration model: a good player clears most stages, a weak player rarely passes chapter 2+', () => {
    // uses the calibration bot's think-time model (weak players also move slower)
    let good = 0, weak = 0, n = 0
    for (let s = 1; s <= 30; s++) {
      for (let k = 0; k < 3; k++) {
        const seed = s * 1000 + k
        n++
        if (simulate(s, seed, 0.92) >= bubbleTargets(s).pass) good++
        if (s > 3 && simulate(s, seed, 0.4) >= bubbleTargets(s).pass) weak++
      }
    }
    expect(good / n).toBeGreaterThan(0.6)
    expect(weak / 81).toBeLessThan(0.15)
  })
})
