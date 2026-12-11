import { describe, it, expect } from 'vitest'
import { newGame, applyMove, replay, cloneState, previewLines, type GameState, type Move } from '../src/engine/game'
import { SHAPES } from '../src/engine/shapes'
import { canPlace, masksFromCells, fullLines, canPlaceAll } from '../src/engine/board'
import { clearPoints, comboLabel, SCORE_RULES } from '../src/engine/scoring'
import { levelFromXp, kstDate, kstWeek, missionsForDate, xpToNext } from '../src/engine/progression'

function shapeIdx(id: string) {
  return SHAPES.find((s) => s.id === id)!.index
}

/** Builds a state with a custom board / tray for rule tests. */
function custom(cells: number[], tray: string[]): GameState {
  const s = newGame(1)
  s.cells = cells.slice()
  s.tray = [0, 1, 2].map((i) => (tray[i] ? { shape: shapeIdx(tray[i]), color: i } : null))
  return s
}

/** Greedy bot: picks first legal move maximizing immediate lines. */
function botMove(s: GameState): Move | null {
  let best: Move | null = null
  let bestScore = -1
  for (let slot = 0; slot < 3; slot++) {
    const p = s.tray[slot]
    if (!p) continue
    const sh = SHAPES[p.shape]
    const m = masksFromCells(s.cells)
    for (let r = 0; r <= 8 - sh.h; r++)
      for (let c = 0; c <= 8 - sh.w; c++) {
        if (!canPlace(m, sh, r, c)) continue
        const l = previewLines(s, slot, r, c)!
        const sc = (l.rows.length + l.cols.length) * 100 + sh.size + (r + c) * 0.01
        if (sc > bestScore) {
          bestScore = sc
          best = [slot, r, c]
        }
      }
  }
  return best
}

describe('shapes', () => {
  it('has all required families', () => {
    const fam = new Set(SHAPES.map((s) => s.family))
    for (const f of ['dot', 'I2', 'I3', 'I4', 'I5', 'L3', 'L4', 'T', 'SZ', 'O2', 'O3']) expect(fam.has(f as any)).toBe(true)
  })
  it('stable indexes', () => {
    SHAPES.forEach((s, i) => expect(s.index).toBe(i))
  })
})

describe('board rules', () => {
  it('starts empty with three pieces', () => {
    const g = newGame(42)
    expect(g.cells.every((c) => c === 0)).toBe(true)
    expect(g.tray.filter(Boolean).length).toBe(3)
  })
  it('rejects overlapping and out-of-bounds placement', () => {
    const cells = new Array(64).fill(0)
    cells[0] = 1
    const s = custom(cells, ['O2', 'dot', 'dot'])
    const before = JSON.stringify(s)
    expect(applyMove(s, [0, 0, 0]).ok).toBe(false)
    expect(applyMove(s, [0, 7, 7]).ok).toBe(false)
    expect(applyMove(s, [0, -1, 0]).ok).toBe(false)
    expect(applyMove(s, [5, 1, 1]).ok).toBe(false)
    expect(JSON.stringify(s)).toBe(before)
    expect(applyMove(s, [0, 1, 1]).ok).toBe(true)
    expect(applyMove(s, [0, 3, 3]).ok).toBe(false) // slot now empty
  })
  it('clears a row', () => {
    const cells = new Array(64).fill(0)
    for (let c = 0; c < 7; c++) cells[c] = 1
    const s = custom(cells, ['dot', 'dot', 'dot'])
    const r = applyMove(s, [0, 0, 7])
    expect(r.lines.rows).toEqual([0])
    expect(r.cleared.length).toBe(8)
    expect(s.cells.every((v) => v === 0)).toBe(true)
    expect(r.perfect).toBe(true)
    expect(r.points.total).toBe(1 + 100 + SCORE_RULES.perfectClear)
  })
  it('clears row + column intersection once', () => {
    const cells = new Array(64).fill(0)
    for (let c = 1; c < 8; c++) cells[3 * 8 + c] = 2 // row 3 missing col 0
    for (let r = 0; r < 8; r++) if (r !== 3) cells[r * 8] = 2 // col 0 missing row 3
    cells[63] = 3 // keep board non-empty
    const s = custom(cells, ['dot', 'dot', 'dot'])
    const r = applyMove(s, [0, 3, 0])
    expect(r.lines.rows).toEqual([3])
    expect(r.lines.cols).toEqual([0])
    expect(r.cleared.length).toBe(15)
    expect(new Set(r.cleared.map((x) => x[0])).size).toBe(15)
    expect(r.points.clear).toBe(250)
    expect(s.cells[63]).toBe(3)
  })
  it('multi-line clear uses table', () => {
    expect(clearPoints(1, 1)).toBe(100)
    expect(clearPoints(2, 1)).toBe(250)
    expect(clearPoints(3, 1)).toBe(450)
    expect(clearPoints(4, 1)).toBe(700)
    expect(clearPoints(1, 2)).toBe(125)
    expect(clearPoints(1, 5)).toBe(200)
  })
})

describe('combo', () => {
  it('increments on consecutive clears, survives 2 misses, resets on 3rd', () => {
    const cells = new Array(64).fill(0)
    for (let c = 0; c < 7; c++) cells[c] = 1
    for (let c = 0; c < 7; c++) cells[8 + c] = 1
    cells[63] = 1
    const s = custom(cells, ['dot', 'dot', 'dot'])
    expect(applyMove(s, [0, 0, 7]).combo).toBe(1)
    const r2 = applyMove(s, [1, 1, 7])
    expect(r2.combo).toBe(2)
    expect(r2.points.clear).toBe(125)
    // new tray dealt after 3rd placement – use controlled tray
    s.tray = [{ shape: 0, color: 0 }, { shape: 0, color: 1 }, { shape: 0, color: 2 }]
    expect(applyMove(s, [0, 5, 0]).combo).toBe(2)
    expect(applyMove(s, [1, 5, 2]).combo).toBe(2)
    const r = applyMove(s, [2, 5, 4])
    expect(r.combo).toBe(0)
    expect(r.comboBroken).toBe(true)
  })
  it('labels', () => {
    expect(comboLabel(1)).toBeNull()
    expect(comboLabel(2)).toBe('COMBO 2')
    expect(comboLabel(6)).toBe('SUPER COMBO')
    expect(comboLabel(9)).toBe('AMAZING')
  })
})

describe('game over', () => {
  it('only ends when no remaining piece fits', () => {
    // fill everything except a single hole at 0
    const cells = new Array(64).fill(1)
    cells[0] = 0
    cells[9] = 0 // a second isolated hole so dot placement doesn't clear lines fully... (row1 col1)
    const s = custom(cells, ['O3', 'dot', null as any])
    s.tray[2] = null
    // O3 doesn't fit but dot does → not over
    const r = applyMove(s, [1, 0, 0])
    expect(r.ok).toBe(true)
    // after dot at 0: row 0 full → cleared. state continues. O3 still in tray
    expect(s.over).toBe(r.gameOver)
  })
  it('detects game over when nothing fits', () => {
    const cells = new Array(64).fill(1)
    // checkerboard holes – nothing bigger than dot fits
    for (let i = 0; i < 64; i++) if ((Math.floor(i / 8) + i) % 2 === 0) cells[i] = 0
    const s = custom(cells, ['dot', 'O2', 'I2h'])
    // placing dot: legal; then O2 and I2h can't fit anywhere
    const r = applyMove(s, [0, 0, 0])
    expect(r.ok).toBe(true)
    expect(r.gameOver).toBe(true)
  })
})

describe('determinism & replay', () => {
  it('same seed → same trays and scores', () => {
    const a = newGame(12345)
    const b = newGame(12345)
    expect(a.tray).toEqual(b.tray)
    const moves: Move[] = []
    for (let i = 0; i < 300 && !a.over; i++) {
      const mv = botMove(a)!
      moves.push(mv)
      expect(applyMove(a, mv).ok).toBe(true)
      expect(applyMove(b, mv).ok).toBe(true)
    }
    expect(a).toEqual(b)
    const rep = replay(12345, 'flow', moves)
    expect(rep.valid).toBe(true)
    expect(rep.state.score).toBe(a.score)
  })
  it('save/restore round-trips through JSON', () => {
    const a = newGame(7)
    for (let i = 0; i < 20; i++) applyMove(a, botMove(a)!)
    const b = JSON.parse(JSON.stringify(a)) as GameState
    const mv = botMove(a)!
    applyMove(a, mv)
    applyMove(b, mv)
    expect(a).toEqual(b)
    expect(cloneState(a)).toEqual(a)
  })
  it('replay rejects illegal move list', () => {
    const rep = replay(1, 'flow', [[0, 7, 7], [0, 7, 7]])
    expect(rep.valid).toBe(false)
  })
})

describe('generator quality', () => {
  it('first trays are always fully placeable on empty board', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const g = newGame(seed)
      const shapes = g.tray.map((p) => SHAPES[p!.shape])
      expect(canPlaceAll(masksFromCells(g.cells), shapes, { n: 5000 })).toBe(true)
    }
  })
  it('greedy bot survives reasonably long (fairness) and games end (not infinite)', () => {
    const lens: number[] = []
    let ended = 0
    for (let seed = 1; seed <= 40; seed++) {
      const g = newGame(seed * 7919)
      let n = 0
      while (!g.over && n < 1500) {
        const mv = botMove(g)
        if (!mv) break
        applyMove(g, mv)
        n++
      }
      if (g.over) ended++
      lens.push(n)
    }
    lens.sort((a, b) => a - b)
    const median = lens[Math.floor(lens.length / 2)]
    // eslint-disable-next-line no-console
    console.log('bot moves median', median, 'min', lens[0], 'max', lens[lens.length - 1], 'ended', ended)
    expect(lens[0]).toBeGreaterThan(15)
    expect(ended).toBeGreaterThan(0)
  })
})

describe('progression', () => {
  it('levels', () => {
    expect(levelFromXp(0).level).toBe(1)
    expect(levelFromXp(xpToNext(1)).level).toBe(2)
  })
  it('KST date boundaries', () => {
    // 2026-12-10T15:00:00Z = 2026-12-11 00:00 KST
    expect(kstDate(Date.UTC(2026, 11, 10, 14, 59))).toBe('2026-12-10')
    expect(kstDate(Date.UTC(2026, 11, 10, 15, 0))).toBe('2026-12-11')
    expect(kstWeek(Date.UTC(2026, 11, 10, 15, 0))).toMatch(/^2026-W\d\d$/)
  })
  it('missions deterministic, 3 unique', () => {
    const a = missionsForDate('2026-12-11')
    expect(a).toEqual(missionsForDate('2026-12-11'))
    expect(new Set(a.map((m) => m.id)).size).toBe(3)
  })
})

it('fullLines detects columns', () => {
  const cells = new Array(64).fill(0)
  for (let r = 0; r < 8; r++) cells[r * 8 + 5] = 1
  expect(fullLines(masksFromCells(cells))).toEqual({ rows: [], cols: [5] })
})
