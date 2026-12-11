/**
 * Score & combo rules. Versioned together with ENGINE_VERSION so the server
 * can verify games recorded with any supported rule set.
 */
export const SCORE_RULES = {
  perCell: 1,
  /** base points by number of lines cleared simultaneously */
  lineTable: [0, 100, 250, 450, 700, 1000, 1350],
  /** for > table length: last + (n - last index) * extraPerLine */
  extraPerLine: 350,
  perfectClear: 1000,
  /**
   * Combo multiplier in quarters: (4 + min(combo - 1, comboCapSteps)) / 4
   * combo 1 → x1.00, 2 → x1.25, 3 → x1.50, 5 → x2.00 … capped at x4.00
   */
  comboCapSteps: 12,
  /**
   * Combo is kept if the next line clear happens within this many placements.
   * The N-th consecutive placement without a clear resets combo to 0.
   */
  comboWindow: 3,
} as const

export function lineBase(lines: number): number {
  const t = SCORE_RULES.lineTable
  if (lines < t.length) return t[lines]
  return t[t.length - 1] + (lines - (t.length - 1)) * SCORE_RULES.extraPerLine
}

export function clearPoints(lines: number, combo: number): number {
  if (lines <= 0) return 0
  const steps = Math.min(Math.max(combo - 1, 0), SCORE_RULES.comboCapSteps)
  return Math.floor((lineBase(lines) * (4 + steps)) / 4)
}

export function comboMultiplierLabel(combo: number): string {
  const steps = Math.min(Math.max(combo - 1, 0), SCORE_RULES.comboCapSteps)
  return 'x' + ((4 + steps) / 4).toFixed(2).replace(/\.?0+$/, '')
}

/** Display label for a combo level (null = nothing to show). */
export function comboLabel(combo: number): string | null {
  if (combo < 2) return null
  if (combo <= 5) return `COMBO ${combo}`
  if (combo <= 7) return 'SUPER COMBO'
  return 'AMAZING'
}
