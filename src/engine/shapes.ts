/**
 * Block shape catalog. Shapes are defined as ASCII patterns and compiled into
 * per-row bitmasks (bit j = column j) for very fast placement tests.
 *
 * Orientation variants belong to a "family". Spawn weights are assigned per
 * family (then split evenly across its orientations) so that adding a new
 * orientation never silently changes the overall frequency of a family.
 */
export interface ShapeDef {
  /** Stable index used in save data / replays. NEVER reorder – append only. */
  index: number
  id: string
  family: FamilyId
  w: number
  h: number
  rows: number[]
  cells: [number, number][] // [row, col]
  size: number
}

export type FamilyId =
  | 'dot' | 'I2' | 'I3' | 'I4' | 'I5' | 'O2' | 'O3' | 'R23'
  | 'L3' | 'L4' | 'L5' | 'T' | 'SZ'

/** [easyWeight, hardWeight] – linearly interpolated by difficulty 0..1 */
export const FAMILY_WEIGHTS: Record<FamilyId, [number, number]> = {
  dot: [5, 1.5],
  I2: [8, 4.5],
  I3: [9, 6.5],
  L3: [9, 6],
  O2: [9, 7.5],
  I4: [6, 7],
  T: [5.5, 7],
  SZ: [3.5, 6],
  L4: [6.5, 8],
  R23: [2.5, 5],
  I5: [2.5, 5.5],
  O3: [2, 5],
  L5: [2, 5.5],
}

const RAW: [string, FamilyId, string[]][] = [
  ['dot', 'dot', ['X']],
  ['I2h', 'I2', ['XX']],
  ['I2v', 'I2', ['X', 'X']],
  ['I3h', 'I3', ['XXX']],
  ['I3v', 'I3', ['X', 'X', 'X']],
  ['I4h', 'I4', ['XXXX']],
  ['I4v', 'I4', ['X', 'X', 'X', 'X']],
  ['I5h', 'I5', ['XXXXX']],
  ['I5v', 'I5', ['X', 'X', 'X', 'X', 'X']],
  ['O2', 'O2', ['XX', 'XX']],
  ['O3', 'O3', ['XXX', 'XXX', 'XXX']],
  ['R23', 'R23', ['XXX', 'XXX']],
  ['R32', 'R23', ['XX', 'XX', 'XX']],
  ['L3a', 'L3', ['X.', 'XX']],
  ['L3b', 'L3', ['.X', 'XX']],
  ['L3c', 'L3', ['XX', 'X.']],
  ['L3d', 'L3', ['XX', '.X']],
  ['L4a', 'L4', ['X.', 'X.', 'XX']],
  ['L4b', 'L4', ['.X', '.X', 'XX']],
  ['L4c', 'L4', ['XX', 'X.', 'X.']],
  ['L4d', 'L4', ['XX', '.X', '.X']],
  ['L4e', 'L4', ['XXX', 'X..']],
  ['L4f', 'L4', ['XXX', '..X']],
  ['L4g', 'L4', ['X..', 'XXX']],
  ['L4h', 'L4', ['..X', 'XXX']],
  ['Ta', 'T', ['XXX', '.X.']],
  ['Tb', 'T', ['.X.', 'XXX']],
  ['Tc', 'T', ['X.', 'XX', 'X.']],
  ['Td', 'T', ['.X', 'XX', '.X']],
  ['Sh', 'SZ', ['.XX', 'XX.']],
  ['Sv', 'SZ', ['X.', 'XX', '.X']],
  ['Zh', 'SZ', ['XX.', '.XX']],
  ['Zv', 'SZ', ['.X', 'XX', 'X.']],
  ['L5a', 'L5', ['X..', 'X..', 'XXX']],
  ['L5b', 'L5', ['..X', '..X', 'XXX']],
  ['L5c', 'L5', ['XXX', 'X..', 'X..']],
  ['L5d', 'L5', ['XXX', '..X', '..X']],
]

export const SHAPES: ShapeDef[] = RAW.map(([id, family, pattern], index) => {
  const h = pattern.length
  const w = Math.max(...pattern.map((r) => r.length))
  const rows: number[] = []
  const cells: [number, number][] = []
  pattern.forEach((line, r) => {
    let m = 0
    for (let c = 0; c < line.length; c++) {
      if (line[c] === 'X') {
        m |= 1 << c
        cells.push([r, c])
      }
    }
    rows.push(m)
  })
  return { index, id, family, w, h, rows, cells, size: cells.length }
})

export const FAMILY_SIZE: Record<string, number> = {}
for (const s of SHAPES) FAMILY_SIZE[s.family] = (FAMILY_SIZE[s.family] || 0) + 1

/** Per-shape spawn weight for difficulty d in [0,1]. */
export function shapeWeight(shape: ShapeDef, d: number): number {
  const [a, b] = FAMILY_WEIGHTS[shape.family]
  return (a + (b - a) * d) / FAMILY_SIZE[shape.family]
}
