/**
 * Pure, deterministic game-rule engine. No DOM, no timers – runs identically
 * in the browser (gameplay) and on Cloudflare Workers (server replay check).
 */
import { Rng, seedToState } from './rng'
import { SHAPES } from './shapes'
import { canPlace, clearMasks, fullLines, hasAnyPlacement, masksFromCells, N, type Lines } from './board'
import { generateTray, type GenMode } from './generator'
import { SCORE_RULES, clearPoints } from './scoring'

export const ENGINE_VERSION = '1.0.0'
export const COLOR_COUNT = 7 // blue, cyan, purple, green, orange, pink, gold

export interface TrayPiece {
  shape: number // index into SHAPES
  color: number // 0..COLOR_COUNT-1
}

export interface GameState {
  version: string
  mode: GenMode
  seed: number
  rng: number
  /** 64 cells; 0 = empty, otherwise color + 1 */
  cells: number[]
  tray: (TrayPiece | null)[]
  trayCount: number
  recent: number[]
  score: number
  combo: number
  sinceClear: number // placements since the last line clear
  moves: number
  stats: {
    cellsPlaced: number
    linesCleared: number
    blocksCleared: number
    maxCombo: number
    perfectClears: number
    maxLinesAtOnce: number
  }
  over: boolean
}

export type Move = [slot: number, row: number, col: number]

export interface MoveResult {
  ok: boolean
  placedCells: number[]
  lines: Lines
  /** cleared cell indexes with their former color index (0-based) */
  cleared: [number, number][]
  points: { place: number; clear: number; perfect: number; total: number }
  combo: number
  comboBroken: boolean
  perfect: boolean
  newTray: boolean
  gameOver: boolean
}

function pickColors(rng: Rng, n: number, prev: number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    let c = rng.int(COLOR_COUNT)
    // keep the three tray colors distinct for readability
    let guard = 0
    while ((out.includes(c) || (guard < 2 && prev.includes(c) && i === 0)) && guard < 10) {
      c = (c + 1 + rng.int(COLOR_COUNT - 1)) % COLOR_COUNT
      guard++
    }
    out.push(c)
  }
  return out
}

function deal(state: GameState): void {
  const rng = new Rng(state.rng)
  const shapes = generateTray(masksFromCells(state.cells), rng, {
    mode: state.mode,
    trayCount: state.trayCount,
    recent: state.recent,
  })
  const prevColors = state.tray.filter(Boolean).map((p) => p!.color)
  const colors = pickColors(rng, 3, prevColors)
  state.tray = shapes.map((s, i) => ({ shape: s.index, color: colors[i] }))
  state.recent = shapes.map((s) => s.index)
  state.trayCount++
  state.rng = rng.state
}

export function newGame(seed: number, mode: GenMode = 'flow'): GameState {
  const state: GameState = {
    version: ENGINE_VERSION,
    mode,
    seed: seed >>> 0,
    rng: seedToState(seed >>> 0),
    cells: new Array(64).fill(0),
    tray: [null, null, null],
    trayCount: 0,
    recent: [],
    score: 0,
    combo: 0,
    sinceClear: 0,
    moves: 0,
    stats: { cellsPlaced: 0, linesCleared: 0, blocksCleared: 0, maxCombo: 0, perfectClears: 0, maxLinesAtOnce: 0 },
    over: false,
  }
  deal(state)
  return state
}

export function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s))
}

export function canPlacePiece(state: GameState, slot: number, r: number, c: number): boolean {
  const p = state.tray[slot]
  if (!p) return false
  return canPlace(masksFromCells(state.cells), SHAPES[p.shape], r, c)
}

/** Lines that would be completed if the piece were placed (for preview highlight). */
export function previewLines(state: GameState, slot: number, r: number, c: number): Lines | null {
  const p = state.tray[slot]
  if (!p) return null
  const m = masksFromCells(state.cells)
  const s = SHAPES[p.shape]
  if (!canPlace(m, s, r, c)) return null
  for (let i = 0; i < s.h; i++) m[r + i] |= s.rows[i] << c
  return fullLines(m)
}

export function pieceFits(state: GameState, slot: number): boolean {
  const p = state.tray[slot]
  if (!p) return false
  return hasAnyPlacement(masksFromCells(state.cells), SHAPES[p.shape])
}

function checkOver(state: GameState): boolean {
  const m = masksFromCells(state.cells)
  for (const p of state.tray) if (p && hasAnyPlacement(m, SHAPES[p.shape])) return false
  return true
}

const EMPTY_RESULT = (): MoveResult => ({
  ok: false,
  placedCells: [],
  lines: { rows: [], cols: [] },
  cleared: [],
  points: { place: 0, clear: 0, perfect: 0, total: 0 },
  combo: 0,
  comboBroken: false,
  perfect: false,
  newTray: false,
  gameOver: false,
})

/** Applies a move in place. Invalid moves leave the state untouched (ok=false). */
export function applyMove(state: GameState, move: Move): MoveResult {
  const res = EMPTY_RESULT()
  const [slot, r, c] = move
  if (state.over || !Number.isInteger(slot) || slot < 0 || slot > 2) return res
  if (!Number.isInteger(r) || !Number.isInteger(c)) return res
  const piece = state.tray[slot]
  if (!piece) return res
  const shape = SHAPES[piece.shape]
  const m = masksFromCells(state.cells)
  if (!canPlace(m, shape, r, c)) return res

  res.ok = true
  for (const [dr, dc] of shape.cells) {
    const idx = (r + dr) * N + (c + dc)
    state.cells[idx] = piece.color + 1
    res.placedCells.push(idx)
  }
  for (let i = 0; i < shape.h; i++) m[r + i] |= shape.rows[i] << c
  state.tray[slot] = null
  state.moves++
  state.stats.cellsPlaced += shape.size
  res.points.place = shape.size * SCORE_RULES.perCell

  const lines = fullLines(m)
  const nLines = lines.rows.length + lines.cols.length
  res.lines = lines
  if (nLines > 0) {
    // collect unique cleared cells (intersection cells counted once)
    const seen = new Set<number>()
    for (const row of lines.rows) for (let k = 0; k < N; k++) seen.add(row * N + k)
    for (const col of lines.cols) for (let k = 0; k < N; k++) seen.add(k * N + col)
    for (const idx of [...seen].sort((a, b) => a - b)) {
      res.cleared.push([idx, state.cells[idx] - 1])
      state.cells[idx] = 0
    }
    clearMasks(m, lines)
    state.combo++
    state.sinceClear = 0
    res.points.clear = clearPoints(nLines, state.combo)
    state.stats.linesCleared += nLines
    state.stats.blocksCleared += seen.size
    state.stats.maxCombo = Math.max(state.stats.maxCombo, state.combo)
    state.stats.maxLinesAtOnce = Math.max(state.stats.maxLinesAtOnce, nLines)
    if (state.cells.every((v) => v === 0)) {
      res.perfect = true
      res.points.perfect = SCORE_RULES.perfectClear
      state.stats.perfectClears++
    }
  } else {
    state.sinceClear++
    if (state.combo > 0 && state.sinceClear >= SCORE_RULES.comboWindow) {
      state.combo = 0
      res.comboBroken = true
    }
  }
  res.combo = state.combo
  res.points.total = res.points.place + res.points.clear + res.points.perfect
  state.score += res.points.total

  if (state.tray.every((p) => p === null)) {
    deal(state)
    res.newTray = true
  }
  if (checkOver(state)) {
    state.over = true
    res.gameOver = true
  }
  return res
}

export interface ReplaySummary {
  valid: boolean
  error?: string
  state: GameState
}

/** Re-simulates a full game from seed + move list (used by the server). */
export function replay(seed: number, mode: GenMode, moves: Move[], maxMoves = 20000): ReplaySummary {
  const state = newGame(seed, mode)
  if (moves.length > maxMoves) return { valid: false, error: 'too_many_moves', state }
  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i]
    if (!Array.isArray(mv) || mv.length !== 3) return { valid: false, error: `bad_move_${i}`, state }
    const r = applyMove(state, mv)
    if (!r.ok) return { valid: false, error: `illegal_move_${i}`, state }
  }
  return { valid: true, state }
}

export { SHAPES }
