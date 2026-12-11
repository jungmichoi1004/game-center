import type { ShapeDef } from './shapes'

export const N = 8
export const FULL_ROW = 0xff

/** Occupancy is represented as 8 row bitmasks (bit c = column c). */
export type Masks = number[]

export function masksFromCells(cells: ArrayLike<number>): Masks {
  const m = [0, 0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < 64; i++) if (cells[i]) m[i >> 3] |= 1 << (i & 7)
  return m
}

export function canPlace(m: Masks, s: ShapeDef, r: number, c: number): boolean {
  if (r < 0 || c < 0 || r + s.h > N || c + s.w > N) return false
  for (let i = 0; i < s.h; i++) if (m[r + i] & (s.rows[i] << c)) return false
  return true
}

/** Returns a new mask array with the shape placed (no validation). */
export function placed(m: Masks, s: ShapeDef, r: number, c: number): Masks {
  const out = m.slice()
  for (let i = 0; i < s.h; i++) out[r + i] |= s.rows[i] << c
  return out
}

export interface Lines {
  rows: number[]
  cols: number[]
}

export function fullLines(m: Masks): Lines {
  const rows: number[] = []
  const cols: number[] = []
  let colAnd = FULL_ROW
  for (let r = 0; r < N; r++) {
    if (m[r] === FULL_ROW) rows.push(r)
    colAnd &= m[r]
  }
  if (colAnd) for (let c = 0; c < N; c++) if (colAnd & (1 << c)) cols.push(c)
  return { rows, cols }
}

/** Clears the given lines in-place on a mask array. */
export function clearMasks(m: Masks, lines: Lines): void {
  let colMask = 0
  for (const c of lines.cols) colMask |= 1 << c
  for (let r = 0; r < N; r++) {
    if (lines.rows.includes(r)) m[r] = 0
    else m[r] &= ~colMask & FULL_ROW
  }
}

export function countLines(m: Masks): number {
  const l = fullLines(m)
  return l.rows.length + l.cols.length
}

export function hasAnyPlacement(m: Masks, s: ShapeDef): boolean {
  for (let r = 0; r + s.h <= N; r++)
    for (let c = 0; c + s.w <= N; c++) if (canPlace(m, s, r, c)) return true
  return false
}

export function filledCount(m: Masks): number {
  let n = 0
  for (let r = 0; r < N; r++) {
    let x = m[r]
    while (x) {
      x &= x - 1
      n++
    }
  }
  return n
}

/**
 * Depth-first check: can all shapes be placed (in any order) given line clears
 * between placements? `budget.n` caps the number of placement attempts so the
 * check is bounded and deterministic. Returns true / false / null (unknown).
 */
export function canPlaceAll(m: Masks, shapes: ShapeDef[], budget: { n: number }): boolean | null {
  if (shapes.length === 0) return true
  let exhausted = false
  const tried = new Set<number>()
  for (let k = 0; k < shapes.length; k++) {
    const s = shapes[k]
    if (tried.has(s.index)) continue
    tried.add(s.index)
    const rest = shapes.slice(0, k).concat(shapes.slice(k + 1))
    for (let r = 0; r + s.h <= N; r++) {
      for (let c = 0; c + s.w <= N; c++) {
        if (!canPlace(m, s, r, c)) continue
        if (--budget.n < 0) return null
        const next = placed(m, s, r, c)
        const l = fullLines(next)
        if (l.rows.length || l.cols.length) clearMasks(next, l)
        const res = canPlaceAll(next, rest, budget)
        if (res === true) return true
        if (res === null) exhausted = true
        if (budget.n < 0) return null
      }
    }
  }
  return exhausted ? null : false
}
