/**
 * Block generation engine ("dealer").
 *
 * Goals (see README – Generator policy):
 *  - early game is easy to learn (small/simple shapes, guaranteed solvable trays)
 *  - difficulty ramps by number of trays dealt (NOT by payment, credits or level)
 *  - avoid quick unfair game overs: trays are checked for full solvability with
 *    a bounded search; the guarantee probability fades slowly in late game so the
 *    game can't become endlessly easy
 *  - offer line-clear / combo opportunities ("helper" picks) more often when the
 *    board is crowded
 *  - avoid repetition (same family twice in a tray, same shape as previous tray)
 *
 * Everything is driven by the deterministic Rng, so the same seed + same moves
 * always yields the same trays (server replay verification depends on this).
 */
import { Rng } from './rng'
import { SHAPES, shapeWeight, type ShapeDef } from './shapes'
import { canPlace, canPlaceAll, countLines, filledCount, hasAnyPlacement, N, placed, type Masks } from './board'

export type GenMode = 'flow' | 'daily' | 'practice'

export interface GenContext {
  mode: GenMode
  trayCount: number // trays dealt so far (0 for first)
  recent: number[] // shape indexes of previous tray
}

export const GEN_PARAMS = {
  rampTrays: 40, // trays until max difficulty in ranked modes
  practiceMaxDifficulty: 0.3,
  attempts: 14,
  searchBudget: 2500,
  /** probability of enforcing a solvable tray at difficulty 0 / 1 */
  guaranteeEasy: 1.0,
  guaranteeHard: 0.72,
  /** probability of inserting a line-clearing helper piece */
  helperBase: 0.18,
  helperCrowded: 0.45,
  practiceHelper: 0.6,
}

export function difficultyFor(ctx: GenContext): number {
  const raw = Math.min(1, ctx.trayCount / GEN_PARAMS.rampTrays)
  // ease-in curve: gentle start, then steadier ramp
  const d = raw * raw * (3 - 2 * raw)
  return ctx.mode === 'practice' ? Math.min(d, GEN_PARAMS.practiceMaxDifficulty) : d
}

/** Finds the shape that would clear the most lines on this board (ties broken by rng). */
function bestHelper(m: Masks, rng: Rng, d: number): ShapeDef | null {
  let best: ShapeDef[] = []
  let bestScore = 0
  for (const s of SHAPES) {
    let local = 0
    for (let r = 0; r + s.h <= N && local < 3; r++)
      for (let c = 0; c + s.w <= N; c++) {
        if (!canPlace(m, s, r, c)) continue
        const l = countLines(placed(m, s, r, c))
        if (l > local) local = l
      }
    if (local === 0) continue
    // prefer clearing more lines, then bigger shapes in harder phases
    const score = local * 10 + s.size * (0.3 + d)
    if (score > bestScore + 0.001) {
      bestScore = score
      best = [s]
    } else if (Math.abs(score - bestScore) <= 0.001) best.push(s)
  }
  if (!best.length) return null
  return best[rng.int(best.length)]
}

function drawTray(rng: Rng, d: number, recent: number[]): ShapeDef[] {
  const tray: ShapeDef[] = []
  const families = new Set<string>()
  for (let k = 0; k < 3; k++) {
    const weights = SHAPES.map((s) => {
      let w = shapeWeight(s, d)
      if (families.has(s.family)) w *= 0.25
      if (recent.includes(s.index)) w *= 0.45
      return w
    })
    const s = SHAPES[rng.pickWeighted(weights)]
    tray.push(s)
    families.add(s.family)
  }
  return tray
}

export function generateTray(m: Masks, rng: Rng, ctx: GenContext): ShapeDef[] {
  const d = difficultyFor(ctx)
  const fill = filledCount(m) / 64
  const practice = ctx.mode === 'practice'
  const guaranteeP = practice
    ? 1
    : GEN_PARAMS.guaranteeEasy + (GEN_PARAMS.guaranteeHard - GEN_PARAMS.guaranteeEasy) * d
  const enforce = rng.next() < guaranteeP
  const helperP = practice
    ? GEN_PARAMS.practiceHelper
    : GEN_PARAMS.helperBase + (GEN_PARAMS.helperCrowded - GEN_PARAMS.helperBase) * Math.min(1, fill * 1.6)
  const useHelper = ctx.trayCount > 0 && rng.next() < helperP

  let fallback: ShapeDef[] | null = null
  for (let attempt = 0; attempt < GEN_PARAMS.attempts; attempt++) {
    // later attempts relax difficulty to find something playable
    const dd = d * (1 - attempt / GEN_PARAMS.attempts)
    const tray = drawTray(rng, dd, ctx.recent)
    if (useHelper && attempt < GEN_PARAMS.attempts - 2) {
      const h = bestHelper(m, rng, dd)
      if (h) tray[rng.int(3)] = h
    }
    if (!enforce) {
      // still require at least one piece to be placeable – an instantly-dead
      // tray feels unfair even in late game
      if (tray.some((s) => hasAnyPlacement(m, s))) return tray
      continue
    }
    const res = canPlaceAll(m, tray, { n: GEN_PARAMS.searchBudget })
    if (res === true) return tray
    if (res === null && !fallback && tray.every((s) => hasAnyPlacement(m, s))) fallback = tray
  }
  if (fallback) return fallback
  // last resort: smallest placeable pieces (or dots if board is hopeless)
  const small = SHAPES.filter((s) => s.size <= 2 && hasAnyPlacement(m, s))
  const pool = small.length ? small : [SHAPES[0]]
  return [0, 1, 2].map(() => pool[rng.int(pool.length)])
}
