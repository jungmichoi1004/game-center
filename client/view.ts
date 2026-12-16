/**
 * Game view: Canvas 2D renderer + Pointer Events input + effects.
 *
 * Why Canvas 2D (not PixiJS/WebGL): the scene is ≤ 64 board cells + ≤ 3 pieces
 * + a small particle pool. Pre-rendered block sprites drawn with drawImage are
 * GPU-composited by every mobile browser, cost ~0.3 ms/frame and add 0 KB of
 * dependencies (PixiJS ≈ 450 KB). Rendering is on-demand: when nothing moves the
 * RAF loop stops completely, so a static board uses no GPU/CPU (battery/heat).
 */
import { SHAPES, type ShapeDef } from '../src/engine/shapes'
import { type GameState, type MoveResult, canPlacePiece, previewLines, pieceFits } from '../src/engine/game'
import { comboLabel } from '../src/engine/scoring'
import { SpriteCache, roundRect, rgba, type Theme } from './theme'

export type FxLevel = 'high' | 'low' | 'off'
export type Quality = 'auto' | 'high' | 'saver'

export interface ViewHooks {
  /** Attempt to place; returns the engine result (ok=false if rejected). */
  place(slot: number, r: number, c: number): MoveResult | null
  onPick(slot: number): void
  onDeny(overBoard: boolean): void
  onFirstGesture(): void
}

interface Anim {
  t0: number
  dur: number
  kind: 'pop' | 'clear' | 'float' | 'banner' | 'ring' | 'return' | 'trayIn' | 'sweep' | 'gray'
  data: any
}

interface Particle {
  alive: boolean
  x: number; y: number; vx: number; vy: number
  life: number; max: number; size: number; color: string; rot: number; vr: number
}

const ease = {
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  outBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
  },
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
}
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Pretendard", "Noto Sans KR", "Segoe UI", Roboto, sans-serif'

export class GameView {
  private ctx: CanvasRenderingContext2D
  private sprites = new SpriteCache()
  private dpr = 1
  private W = 0
  private H = 0
  // layout
  private bx = 0; private by = 0; private cell = 0; private bw = 0
  private trayY = 0; private trayH = 0; private slotW = 0; private trayX = 0; private trayCell = 0
  private boardCache: HTMLCanvasElement | null = null

  private state: GameState | null = null
  private anims: Anim[] = []
  private particles: Particle[] = []
  private raf = 0
  private hidden = false
  private gesturedOnce = false
  private input = true

  private drag: null | {
    slot: number; id: number; type: string
    px: number; py: number; sx: number; sy: number; t0: number
    fromX: number; fromY: number; fromScale: number
    target: { r: number; c: number } | null
    lines: { rows: number[]; cols: number[] } | null
    overBoard: boolean
  } = null
  private selected: number | null = null // tap-assist selection
  private tapPreview: { r: number; c: number } | null = null
  private hiddenSlots = new Set<number>() // slots hidden during return animation
  private grayFrom = -1 // game-over gray sweep start time

  theme: Theme
  fx: FxLevel = 'high'
  quality: Quality = 'auto'
  tapAssist = false
  /** 1 = normal, ~1.15 = "큰 글씨" setting (canvas labels) */
  textScale = 1
  /** first-game finger demo (drag a tray piece onto the board) */
  private demo: null | { slot: number; r: number; c: number; t0: number } = null
  private demoWanted = false
  private demoTimer = 0

  constructor(private canvas: HTMLCanvasElement, private stage: HTMLElement, theme: Theme, private hooks: ViewHooks) {
    this.theme = theme
    this.ctx = canvas.getContext('2d', { alpha: true }) as CanvasRenderingContext2D
    for (let i = 0; i < 140; i++) this.particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: '#fff', rot: 0, vr: 0 })
    new ResizeObserver(() => this.resize()).observe(stage)
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250))
    this.bindInput()
    this.resize()
  }

  /* ================================================================ public */
  setState(s: GameState, animateTray = false) {
    this.state = s
    this.drag = null
    this.selected = null
    this.tapPreview = null
    this.hiddenSlots.clear()
    this.stopDemo()
    this.grayFrom = s.over ? performance.now() - 5000 : -1
    this.anims = this.anims.filter((a) => a.kind === 'banner' || a.kind === 'float')
    if (animateTray) this.trayIn()
    this.invalidate()
  }

  setTheme(t: Theme) {
    this.theme = t
    this.sprites.clear()
    this.buildBoardCache()
    this.invalidate()
  }

  setQuality(q: Quality) {
    this.quality = q
    this.resize()
  }

  setInputEnabled(v: boolean) {
    this.input = v
    if (!v) this.cancelDrag(false)
  }

  setHidden(h: boolean) {
    this.hidden = h
    if (h) {
      this.cancelDrag(false)
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else this.invalidate()
  }

  /** Visual + audio-sync hooks for a completed move. */
  playMove(res: MoveResult, slot: number, r: number, c: number, colorIdx: number) {
    const now = performance.now()
    const s = this.state!
    // pop placed cells
    this.anims.push({ t0: now, dur: 190, kind: 'pop', data: { cells: res.placedCells } })
    const shape = SHAPES[this.lastPlacedShape ?? 0]
    const cx = this.bx + (c + shape.w / 2) * this.cell
    const cy = this.by + (r + shape.h / 2) * this.cell
    if (res.cleared.length) {
      // staggered crystal shatter from the placement origin
      const maxD = 8
      const clearCells = res.cleared.map(([idx, col]) => {
        const rr = idx >> 3, cc = idx & 7
        const d = Math.hypot(rr + 0.5 - (r + shape.h / 2), cc + 0.5 - (c + shape.w / 2))
        return { idx, col, delay: (d / maxD) * 170 }
      })
      this.anims.push({ t0: now, dur: 520, kind: 'clear', data: { cells: clearCells } })
      // light wave across each cleared line
      for (const row of res.lines.rows) this.anims.push({ t0: now, dur: 380, kind: 'sweep', data: { row, col: -1, color: this.theme.colors[colorIdx] } })
      for (const col of res.lines.cols) this.anims.push({ t0: now, dur: 380, kind: 'sweep', data: { row: -1, col, color: this.theme.colors[colorIdx] } })
      // particles
      if (this.fx !== 'off') {
        const lines = res.lines.rows.length + res.lines.cols.length
        const per = this.fx === 'high' ? (lines >= 2 || res.combo >= 3 ? 3 : 2) : 1
        for (const cc of clearCells) {
          const px = this.bx + ((cc.idx & 7) + 0.5) * this.cell
          const py = this.by + ((cc.idx >> 3) + 0.5) * this.cell
          for (let k = 0; k < per; k++) this.spawnParticle(px, py, this.theme.colors[cc.col] || '#fff', cc.delay)
        }
      }
      const pts = res.points.clear + res.points.place
      this.anims.push({ t0: now + 60, dur: 900, kind: 'float', data: { x: cx, y: cy - this.cell * 0.4, text: '+' + pts.toLocaleString(), size: res.combo >= 3 ? 1.15 : 1 } })
      const label = comboLabel(res.combo)
      const lines = res.lines.rows.length + res.lines.cols.length
      if (res.perfect) {
        this.anims.push({ t0: now + 260, dur: 1500, kind: 'banner', data: { text: 'PERFECT CLEAR', sub: '+' + res.points.perfect.toLocaleString(), gold: true } })
        this.anims.push({ t0: now + 220, dur: 1100, kind: 'ring', data: {} })
      } else if (label) {
        this.anims.push({ t0: now + 80, dur: 1000, kind: 'banner', data: { text: label, sub: lines >= 2 ? `${lines} LINES` : '', gold: res.combo >= 6, level: res.combo } })
      } else if (lines >= 2) {
        this.anims.push({ t0: now + 80, dur: 900, kind: 'banner', data: { text: lines >= 4 ? 'AMAZING' : lines === 3 ? 'GREAT' : 'NICE', sub: `${lines} LINES`, gold: lines >= 4 } })
      }
    }
    if (res.newTray) this.trayIn(res.cleared.length ? 120 : 0)
    if (res.gameOver) this.grayFrom = now + (res.cleared.length ? 650 : 250)
    void s
    this.invalidate()
  }
  private lastPlacedShape: number | null = null

  /** Shows a short, non-blocking banner over the board. */
  banner(text: string, sub = '', gold = false, delay = 0) {
    this.anims.push({ t0: performance.now() + delay, dur: 1300, kind: 'banner', data: { text, sub, gold } })
    this.invalidate()
  }

  /** Starts the looping finger demo: a hand drags one tray piece to a free spot. */
  startDemo(delay = 400): boolean {
    const s = this.state
    if (!s || s.over) return false
    let best: { slot: number; r: number; c: number; d: number } | null = null
    for (let slot = 0; slot < 3 && !best; slot++) {
      const p = s.tray[slot]
      if (!p) continue
      const sh = SHAPES[p.shape]
      for (let r = 0; r <= 8 - sh.h; r++)
        for (let c = 0; c <= 8 - sh.w; c++) {
          if (!canPlacePiece(s, slot, r, c)) continue
          const d = Math.hypot(r + sh.h / 2 - 4.5, c + sh.w / 2 - 4)
          if (!best || d < best.d) best = { slot, r, c, d }
        }
    }
    if (!best) return false
    this.demo = { slot: best.slot, r: best.r, c: best.c, t0: performance.now() + delay }
    this.demoWanted = true
    this.invalidate()
    return true
  }

  stopDemo() {
    this.demo = null
    this.demoWanted = false
    clearTimeout(this.demoTimer)
    this.invalidate()
  }

  get demoActive() {
    return !!this.demo
  }

  hasActivity() {
    return this.anims.length > 0 || !!this.drag || !!this.demo || this.particles.some((p) => p.alive)
  }

  /* ================================================================ layout */
  private resize() {
    const rect = this.stage.getBoundingClientRect()
    const W = Math.max(1, Math.floor(rect.width))
    const H = Math.max(1, Math.floor(rect.height))
    const cap = this.quality === 'saver' ? 1.5 : this.quality === 'high' ? 3 : (navigator.hardwareConcurrency || 4) <= 4 ? 2 : 2.5
    this.dpr = Math.min(window.devicePixelRatio || 1, cap)
    this.W = W
    this.H = H
    this.canvas.width = Math.round(W * this.dpr)
    this.canvas.height = Math.round(H * this.dpr)
    this.canvas.style.width = W + 'px'
    this.canvas.style.height = H + 'px'

    const pad = Math.max(10, Math.min(18, W * 0.04))
    // board gets the largest area; tray height is proportional to the cell size
    const trayRatio = 3.7 // tray height in board cells
    let bw = Math.min(W - pad * 2, 560)
    let cell = bw / 8
    const gap = Math.max(10, H * 0.025)
    if (bw + gap + cell * trayRatio > H - 8) {
      cell = (H - 8 - gap) / (8 + trayRatio)
      bw = cell * 8
    }
    this.cell = Math.floor(cell * 2) / 2
    this.bw = this.cell * 8
    // spare height (tall phones): give it to the tray so pieces are bigger and easier to grab,
    // and keep the board close to the HUD instead of floating in the middle
    const spare = H - 8 - (this.bw + gap + this.cell * trayRatio)
    this.trayH = Math.round(this.cell * trayRatio + Math.max(0, Math.min(spare * 0.75, this.cell * 2.4)))
    const total = this.bw + gap + this.trayH
    const top = Math.max(4, Math.floor((H - total) * 0.2))
    this.bx = Math.round((W - this.bw) / 2)
    this.by = top
    this.trayY = this.by + this.bw + gap
    const trayW = Math.min(W - pad, this.bw + this.cell * 1.2)
    this.trayX = Math.round((W - trayW) / 2)
    this.slotW = trayW / 3
    this.trayCell = this.cell * 0.8 // per piece: trayCellFor()
    this.sprites.clear()
    this.buildBoardCache()
    this.invalidate()
  }

  private buildBoardCache() {
    if (!this.cell) return
    const pad = Math.round(this.cell * 0.14)
    const size = this.bw + pad * 2
    const c = this.boardCache || document.createElement('canvas')
    c.width = Math.round(size * this.dpr)
    c.height = Math.round(size * this.dpr)
    const g = c.getContext('2d')!
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, size, size)
    // panel
    roundRect(g, 0, 0, size, size, this.cell * 0.32)
    g.fillStyle = this.theme.boardBg
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = 'rgba(168,181,200,0.10)'
    g.stroke()
    // empty cells
    const inset = this.cell * 0.05
    for (let r = 0; r < 8; r++)
      for (let k = 0; k < 8; k++) {
        const x = pad + k * this.cell + inset
        const y = pad + r * this.cell + inset
        const w = this.cell - inset * 2
        roundRect(g, x, y, w, w, w * 0.18)
        g.fillStyle = this.theme.cell
        g.fill()
        // subtle inner top shadow for depth
        roundRect(g, x, y, w, w * 0.5, w * 0.18)
        g.fillStyle = 'rgba(0,0,0,0.06)'
        g.fill()
      }
    this.boardCache = c
  }

  /* ================================================================ input */
  private bindInput() {
    const cv = this.canvas
    const pos = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top] as const
    }
    cv.addEventListener('pointerdown', (e) => {
      if (!this.gesturedOnce) {
        this.gesturedOnce = true
      }
      this.hooks.onFirstGesture()
      if (!this.input || !this.state || this.state.over) return
      if (this.drag) return // ignore secondary pointers
      const [x, y] = pos(e)
      const slot = this.slotAt(x, y)
      if (slot !== null && this.state.tray[slot] && !this.hiddenSlots.has(slot)) {
        e.preventDefault()
        try { cv.setPointerCapture(e.pointerId) } catch { /* noop */ }
        const { x: fx, y: fy, scale } = this.trayPiecePos(slot)
        this.drag = {
          slot, id: e.pointerId, type: e.pointerType,
          px: x, py: y, sx: x, sy: y, t0: performance.now(),
          fromX: fx, fromY: fy, fromScale: scale,
          target: null, lines: null, overBoard: false,
        }
        this.tapPreview = null
        this.demo = null // user is trying – pause the demo (resumes if the drop fails)
        this.hooks.onPick(slot)
        this.updateTarget()
        this.invalidate()
        return
      }
      // tap-assist: tap on board with a selected piece
      if (this.tapAssist && this.selected !== null && this.inBoard(x, y)) {
        e.preventDefault()
        this.handleBoardTap(x, y)
      }
    }, { passive: false })

    cv.addEventListener('pointermove', (e) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      e.preventDefault()
      // use coalesced events for the most recent precise position
      const list = (e as any).getCoalescedEvents?.() as PointerEvent[] | undefined
      const last = list && list.length ? list[list.length - 1] : e
      const [x, y] = pos(last)
      d.px = x
      d.py = y
      this.updateTarget()
      this.invalidate()
    }, { passive: false })

    const end = (e: PointerEvent, cancelled: boolean) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      try { cv.releasePointerCapture(e.pointerId) } catch { /* noop */ }
      const moved = Math.hypot(d.px - d.sx, d.py - d.sy)
      const quick = performance.now() - d.t0 < 260
      if (!cancelled && this.tapAssist && moved < 10 && quick) {
        // treat as selection tap
        this.selected = this.selected === d.slot ? null : d.slot
        this.drag = null
        this.invalidate()
        return
      }
      if (!cancelled && d.target) {
        const { r, c } = d.target
        const slot = d.slot
        const shapeIdx = this.state!.tray[slot]!.shape
        const color = this.state!.tray[slot]!.color
        this.drag = null
        this.lastPlacedShape = shapeIdx
        const res = this.hooks.place(slot, r, c)
        if (res && res.ok) {
          this.selected = null
          this.playMove(res, slot, r, c, color)
          return
        }
        // should not happen (target was validated) – fall through to return anim
        this.drag = d
      }
      this.cancelDrag(!cancelled && d.overBoard && moved > 12)
    }
    cv.addEventListener('pointerup', (e) => end(e, false))
    cv.addEventListener('pointercancel', (e) => end(e, true))
    cv.addEventListener('lostpointercapture', (e) => {
      if (this.drag && e.pointerId === this.drag.id) end(e, true)
    })
    // block context menu / long-press callouts on the game canvas
    cv.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  private handleBoardTap(x: number, y: number) {
    const slot = this.selected!
    const p = this.state!.tray[slot]
    if (!p) return
    const sh = SHAPES[p.shape]
    const gc = Math.round((x - this.bx) / this.cell - sh.w / 2)
    const gr = Math.round((y - this.by) / this.cell - sh.h / 2)
    const r = Math.max(0, Math.min(8 - sh.h, gr))
    const c = Math.max(0, Math.min(8 - sh.w, gc))
    if (this.tapPreview && this.tapPreview.r === r && this.tapPreview.c === c) {
      if (canPlacePiece(this.state!, slot, r, c)) {
        const color = p.color
        this.lastPlacedShape = p.shape
        const res = this.hooks.place(slot, r, c)
        if (res && res.ok) {
          this.selected = null
          this.tapPreview = null
          this.playMove(res, slot, r, c, color)
          return
        }
      }
      this.hooks.onDeny(true)
    } else {
      this.tapPreview = { r, c }
      if (!canPlacePiece(this.state!, slot, r, c)) this.hooks.onDeny(true)
    }
    this.invalidate()
  }

  private cancelDrag(deny: boolean) {
    const d = this.drag
    if (!d) return
    this.drag = null
    const cur = this.dragRenderPos(d, performance.now())
    this.hiddenSlots.add(d.slot)
    const to = this.trayPiecePos(d.slot)
    this.anims.push({ t0: performance.now(), dur: 200, kind: 'return', data: { slot: d.slot, from: cur, to } })
    if (deny) this.hooks.onDeny(true)
    if (this.demoWanted) {
      clearTimeout(this.demoTimer)
      this.demoTimer = window.setTimeout(() => { if (this.demoWanted && !this.drag && !this.demo) this.startDemo(0) }, 1600)
    }
    this.invalidate()
  }

  private inBoard(x: number, y: number) {
    return x >= this.bx && x < this.bx + this.bw && y >= this.by && y < this.by + this.bw
  }

  private slotAt(x: number, y: number): number | null {
    if (y < this.trayY - this.cell * 0.4 || y > this.trayY + this.trayH + this.cell) return null
    const k = Math.floor((x - this.trayX) / this.slotW)
    if (k < 0 || k > 2) return x < this.trayX ? 0 : 2
    return k
  }

  private liftFor(type: string, h: number) {
    // touch: lift piece above the finger so it stays visible
    return type === 'mouse' ? -h / 2 : Math.max(this.cell * 1.15, 46)
  }

  /** Target piece top-left (screen) while dragging, after pickup interpolation. */
  private dragRenderPos(d: NonNullable<GameView['drag']>, now: number) {
    const p = this.state!.tray[d.slot]!
    const sh = SHAPES[p.shape]
    const w = sh.w * this.cell
    const h = sh.h * this.cell
    const tx = d.px - w / 2
    const ty = d.py - this.liftFor(d.type, h) - h
    const k = ease.outCubic(Math.min(1, (now - d.t0) / 110))
    const scale = d.fromScale + (1 - d.fromScale) * k
    return {
      x: d.fromX + (tx - d.fromX) * k,
      y: d.fromY + (ty - d.fromY) * k,
      scale,
      tx, ty,
    }
  }

  private updateTarget() {
    const d = this.drag!
    const p = this.state!.tray[d.slot]
    if (!p) return
    const sh = SHAPES[p.shape]
    const { tx, ty } = this.dragRenderPos(d, Infinity)
    const gx = (tx - this.bx) / this.cell
    const gy = (ty - this.by) / this.cell
    d.overBoard = gx > -sh.w * 0.6 && gy > -sh.h * 0.6 && gx < 8 - sh.w * 0.4 && gy < 8 - sh.h * 0.4
    let best: { r: number; c: number } | null = null
    if (d.overBoard) {
      const r0 = Math.round(gy), c0 = Math.round(gx)
      let bestD = 0.78
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const r = r0 + dr, c = c0 + dc
          const dist = Math.hypot(r - gy, c - gx)
          if (dist < bestD && canPlacePiece(this.state!, d.slot, r, c)) {
            bestD = dist
            best = { r, c }
          }
        }
    }
    const changed = (best?.r ?? -9) !== (d.target?.r ?? -9) || (best?.c ?? -9) !== (d.target?.c ?? -9)
    d.target = best
    if (changed) d.lines = best ? previewLines(this.state!, d.slot, best.r, best.c) : null
  }

  /** Tray cell size for one piece: as big as its slot allows (long pieces get smaller cells). */
  private trayCellFor(slot: number) {
    const p = this.state?.tray[slot]
    const sh = p ? SHAPES[p.shape] : SHAPES[0]
    return Math.min(this.trayCell, (this.slotW - 18) / sh.w, (this.trayH - 16) / sh.h)
  }

  /** Top-left and scale of a tray piece (at tray cell size). */
  private trayPiecePos(slot: number) {
    const p = this.state?.tray[slot]
    const sh = p ? SHAPES[p.shape] : SHAPES[0]
    const tc = this.trayCellFor(slot)
    const scale = tc / this.cell
    const w = sh.w * tc
    const h = sh.h * tc
    const cx = this.trayX + this.slotW * (slot + 0.5)
    const cy = this.trayY + this.trayH / 2
    return { x: cx - w / 2, y: cy - h / 2, scale }
  }

  private trayIn(delay = 0) {
    const now = performance.now() + delay
    for (let i = 0; i < 3; i++) this.anims.push({ t0: now + i * 55, dur: 300, kind: 'trayIn', data: { slot: i } })
  }

  private spawnParticle(x: number, y: number, color: string, delay: number) {
    const p = this.particles.find((q) => !q.alive)
    if (!p) return
    const a = Math.random() * Math.PI * 2
    const sp = this.cell * (1.6 + Math.random() * 2.6)
    p.alive = true
    p.x = x + (Math.random() - 0.5) * this.cell * 0.5
    p.y = y + (Math.random() - 0.5) * this.cell * 0.5
    p.vx = Math.cos(a) * sp
    p.vy = Math.sin(a) * sp - this.cell * 1.5
    p.max = 0.45 + Math.random() * 0.3
    p.life = -delay / 1000
    p.size = this.cell * (0.1 + Math.random() * 0.12)
    p.color = color
    p.rot = Math.random() * Math.PI
    p.vr = (Math.random() - 0.5) * 10
  }

  /* ================================================================ render */
  invalidate() {
    if (this.hidden || this.raf) return
    this.raf = requestAnimationFrame((t) => this.frame(t))
  }

  private lastT = 0
  private frame(t: number) {
    this.raf = 0
    const dt = Math.min(0.05, this.lastT ? (t - this.lastT) / 1000 : 0.016)
    this.lastT = t
    this.draw(performance.now(), dt)
    const grayActive = this.grayFrom > 0 && performance.now() - this.grayFrom < 900
    if (this.hasActivity() || grayActive) this.invalidate()
    else this.lastT = 0
  }

  private sprite(color: number, size: number, gray = false) {
    return this.sprites.get(this.theme, color, size, this.dpr, gray ? 'gray' : 'normal')
  }

  private draw(now: number, dt: number) {
    const g = this.ctx
    const s = this.state
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, this.W, this.H)
    if (!s || !this.boardCache) return
    const cell = this.cell
    const pad = Math.round(cell * 0.14)
    g.drawImage(this.boardCache, this.bx - pad, this.by - pad, this.bw + pad * 2, this.bw + pad * 2)

    // retire finished anims
    this.anims = this.anims.filter((a) => now - a.t0 < a.dur)
    const pops = new Map<number, number>()
    for (const a of this.anims) if (a.kind === 'pop') {
      const k = (now - a.t0) / a.dur
      for (const idx of a.data.cells) pops.set(idx, k)
    }

    const d = this.drag
    const lineSet = new Set<number>()
    let dragColor = -1
    if (d && d.lines && d.target) {
      for (const row of d.lines.rows) for (let k = 0; k < 8; k++) lineSet.add(row * 8 + k)
      for (const col of d.lines.cols) for (let k = 0; k < 8; k++) lineSet.add(k * 8 + col)
      dragColor = s.tray[d.slot]!.color
    }

    // game-over gray sweep: rows turn gray top → bottom
    const grayRow = this.grayFrom > 0 ? Math.floor(Math.max(0, now - this.grayFrom) / 90) : -1

    // placed cells
    for (let i = 0; i < 64; i++) {
      const v = s.cells[i]
      if (!v) continue
      const r = i >> 3, c = i & 7
      let x = this.bx + c * cell, y = this.by + r * cell, sz = cell
      const pk = pops.get(i)
      if (pk !== undefined) {
        const sc = 1 + Math.sin(Math.min(1, pk) * Math.PI) * 0.09
        x -= (cell * (sc - 1)) / 2
        y -= (cell * (sc - 1)) / 2
        sz = cell * sc
      }
      const gray = grayRow >= 0 && r < grayRow
      const color = lineSet.has(i) ? dragColor : v - 1
      g.drawImage(this.sprite(color, cell, gray), x, y, sz, sz)
    }

    // completing-line highlight (soft glow over the line)
    if (lineSet.size) {
      g.save()
      const col = this.theme.colors[dragColor]
      g.fillStyle = rgba(col, 0.12)
      for (const row of d!.lines!.rows) {
        roundRect(g, this.bx + 1, this.by + row * cell + 1, this.bw - 2, cell - 2, cell * 0.2)
        g.fill()
      }
      for (const cc of d!.lines!.cols) {
        roundRect(g, this.bx + cc * cell + 1, this.by + 1, cell - 2, this.bw - 2, cell * 0.2)
        g.fill()
      }
      g.restore()
    }

    // ghost preview (drag target or tap-assist preview)
    const ghost = d?.target ? { slot: d.slot, ...d.target } : this.tapPreview && this.selected !== null ? { slot: this.selected, ...this.tapPreview } : null
    if (ghost && s.tray[ghost.slot]) {
      const p = s.tray[ghost.slot]!
      const sh = SHAPES[p.shape]
      const valid = canPlacePiece(s, ghost.slot, ghost.r, ghost.c)
      g.save()
      g.globalAlpha = valid ? 0.42 : 0.22
      for (const [dr, dc] of sh.cells) {
        const rr = ghost.r + dr, cc = ghost.c + dc
        if (rr < 0 || cc < 0 || rr > 7 || cc > 7) continue
        g.drawImage(this.sprite(p.color, cell, !valid), this.bx + cc * cell, this.by + rr * cell, cell, cell)
      }
      g.restore()
    }

    // clearing cells & line sweeps
    for (const a of this.anims) {
      const el = now - a.t0
      if (el < 0) continue
      if (a.kind === 'clear') {
        for (const cc of a.data.cells) {
          const k = (el - cc.delay) / 300
          const r = cc.idx >> 3, c = cc.idx & 7
          const x0 = this.bx + c * cell, y0 = this.by + r * cell
          if (k < 0) {
            g.drawImage(this.sprite(cc.col, cell), x0, y0, cell, cell)
            continue
          }
          if (k >= 1) continue
          const e = ease.outCubic(k)
          const sc = 1 - e * 0.9 + Math.sin(k * Math.PI) * 0.12
          const sz = cell * sc
          g.save()
          g.globalAlpha = 1 - e
          g.drawImage(this.sprite(cc.col, cell), x0 + (cell - sz) / 2, y0 + (cell - sz) / 2, sz, sz)
          // white flash on the crystal
          g.globalAlpha = (1 - k) * 0.55
          g.fillStyle = '#ffffff'
          roundRect(g, x0 + (cell - sz) / 2 + 2, y0 + (cell - sz) / 2 + 2, sz - 4, sz - 4, sz * 0.2)
          g.fill()
          g.restore()
        }
      } else if (a.kind === 'sweep' && this.fx !== 'off') {
        const k = el / a.dur
        g.save()
        const isRow = a.data.row >= 0
        const len = this.bw
        const pos = ease.inOut(k) * (len + cell * 3) - cell * 1.5
        const grad = isRow
          ? g.createLinearGradient(this.bx + pos - cell * 1.5, 0, this.bx + pos + cell * 1.5, 0)
          : g.createLinearGradient(0, this.by + pos - cell * 1.5, 0, this.by + pos + cell * 1.5)
        const alpha = 0.55 * (1 - k)
        grad.addColorStop(0, 'rgba(255,255,255,0)')
        grad.addColorStop(0.5, `rgba(255,255,255,${alpha})`)
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = grad
        if (isRow) g.fillRect(this.bx, this.by + a.data.row * cell + cell * 0.08, this.bw, cell * 0.84)
        else g.fillRect(this.bx + a.data.col * cell + cell * 0.08, this.by, cell * 0.84, this.bw)
        g.restore()
      }
    }

    // tray
    const returning = new Map<number, Anim>()
    const trayIns = new Map<number, Anim>()
    for (const a of this.anims) {
      if (a.kind === 'return') returning.set(a.data.slot, a)
      if (a.kind === 'trayIn') trayIns.set(a.data.slot, a)
    }
    for (const slot of [...this.hiddenSlots]) if (!returning.has(slot)) this.hiddenSlots.delete(slot)
    for (let slot = 0; slot < 3; slot++) {
      const p = s.tray[slot]
      if (!p || (d && d.slot === slot) || this.hiddenSlots.has(slot)) continue
      const pos = this.trayPiecePos(slot)
      const sh = SHAPES[p.shape]
      let ox = 0, alpha = 1, sc = 1
      const ti = trayIns.get(slot)
      if (ti) {
        const k = Math.max(0, (now - ti.t0) / ti.dur)
        const e = ease.outBack(Math.min(1, k))
        ox = (1 - e) * this.cell * 2.2
        alpha = Math.min(1, k * 2)
        if (now < ti.t0) alpha = 0
      }
      const fits = pieceFits(s, slot)
      if (this.selected === slot) {
        sc = 1.12
        g.save()
        g.fillStyle = 'rgba(241,245,249,0.07)'
        roundRect(g, this.trayX + this.slotW * slot + 6, this.trayY + 4, this.slotW - 12, this.trayH - 8, 16)
        g.fill()
        g.restore()
      }
      this.drawPiece(sh, p.color, pos.x + ox - (sh.w * this.trayCellFor(slot) * (sc - 1)) / 2, pos.y - (sh.h * this.trayCellFor(slot) * (sc - 1)) / 2, this.trayCellFor(slot) * sc, alpha * (fits ? 1 : 0.32), !fits)
      // also at game over: the player sees which pieces had no place (the reason the game ended)
      if (!fits && alpha > 0.5) this.drawNoFit(slot)
    }
    // returning pieces
    for (const a of returning.values()) {
      const p = s.tray[a.data.slot]
      if (!p) continue
      const k = ease.outCubic(Math.min(1, (now - a.t0) / a.dur))
      const { from, to } = a.data
      const x = from.x + (to.x - from.x) * k
      const y = from.y + (to.y - from.y) * k
      const scale = from.scale + (to.scale - from.scale) * k
      this.drawPiece(SHAPES[p.shape], p.color, x, y, this.cell * scale, 1, false)
    }

    // dragged piece (on top, with soft drop shadow)
    if (d && s.tray[d.slot]) {
      const p = s.tray[d.slot]!
      const sh = SHAPES[p.shape]
      const pos = this.dragRenderPos(d, now)
      const sz = this.cell * pos.scale * 1.0
      g.save()
      g.globalAlpha = 0.25
      g.fillStyle = '#000'
      for (const [dr, dc] of sh.cells) {
        roundRect(g, pos.x + dc * sz + sz * 0.1, pos.y + dr * sz + sz * 0.22, sz * 0.9, sz * 0.9, sz * 0.2)
        g.fill()
      }
      g.restore()
      this.drawPiece(sh, p.color, pos.x, pos.y, sz, 1, false)
    }

    if (this.demo && !d) this.drawDemo(now)

    // particles
    if (this.fx !== 'off') {
      for (const p of this.particles) {
        if (!p.alive) continue
        p.life += dt
        if (p.life < 0) continue
        if (p.life > p.max) { p.alive = false; continue }
        p.vy += this.cell * 9 * dt
        p.vx *= 0.985
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vr * dt
        const k = p.life / p.max
        g.save()
        g.globalAlpha = (1 - k) * 0.95
        g.translate(p.x, p.y)
        g.rotate(p.rot)
        g.fillStyle = p.color
        const z = p.size * (1 - k * 0.4)
        // diamond shard
        g.beginPath()
        g.moveTo(0, -z); g.lineTo(z * 0.7, 0); g.lineTo(0, z); g.lineTo(-z * 0.7, 0)
        g.closePath()
        g.fill()
        g.fillStyle = 'rgba(255,255,255,0.6)'
        g.beginPath()
        g.moveTo(0, -z); g.lineTo(z * 0.7, 0); g.lineTo(0, 0)
        g.closePath()
        g.fill()
        g.restore()
      }
    }

    // ring, floaters, banners
    for (const a of this.anims) {
      const el = now - a.t0
      if (el < 0) continue
      const k = el / a.dur
      if (a.kind === 'ring' && this.fx !== 'off') {
        const cx = this.bx + this.bw / 2, cy = this.by + this.bw / 2
        g.save()
        g.globalAlpha = (1 - k) * 0.7
        g.strokeStyle = '#F0BE4A'
        g.lineWidth = cell * 0.18 * (1 - k) + 1
        g.beginPath()
        g.arc(cx, cy, ease.outCubic(k) * this.bw * 0.75, 0, Math.PI * 2)
        g.stroke()
        g.restore()
      } else if (a.kind === 'float') {
        const y = a.data.y - ease.outCubic(k) * cell * 1.1
        g.save()
        g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3
        g.font = `800 ${Math.round(cell * 0.46 * a.data.size)}px ${FONT}`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.lineWidth = 4
        g.strokeStyle = 'rgba(13,21,40,0.75)'
        const x = Math.max(this.bx + cell, Math.min(this.bx + this.bw - cell, a.data.x))
        g.strokeText(a.data.text, x, y)
        g.fillStyle = '#F1F5F9'
        g.fillText(a.data.text, x, y)
        g.restore()
      } else if (a.kind === 'banner') {
        this.drawBanner(a, k)
      }
    }
  }

  private drawBanner(a: Anim, k: number) {
    const g = this.ctx
    const cell = this.cell
    const cx = this.bx + this.bw / 2
    const cy = this.by + this.bw * 0.42
    const inK = Math.min(1, k / 0.18)
    const outK = k > 0.75 ? (k - 0.75) / 0.25 : 0
    const sc = 0.7 + ease.outBack(inK) * 0.3
    g.save()
    g.globalAlpha = Math.min(1, inK * 1.4) * (1 - outK)
    g.translate(cx, cy - outK * cell * 0.5)
    g.scale(sc, sc)
    const size = Math.round(cell * (a.data.text.length > 10 ? 0.62 : 0.74))
    g.font = `900 ${size}px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const tw = g.measureText(a.data.text).width
    // soft backdrop pill so text stays legible over blocks
    g.fillStyle = 'rgba(13,21,40,0.62)'
    roundRect(g, -tw / 2 - cell * 0.4, -size * 0.85, tw + cell * 0.8, size * (a.data.sub ? 2.2 : 1.7), size * 0.5)
    g.fill()
    let fill: string | CanvasGradient = '#F1F5F9'
    if (a.data.gold) {
      const gr = g.createLinearGradient(0, -size / 2, 0, size / 2)
      gr.addColorStop(0, '#FFE6A3')
      gr.addColorStop(1, '#E9A93A')
      fill = gr
    } else if (a.data.level >= 3) {
      const gr = g.createLinearGradient(-tw / 2, 0, tw / 2, 0)
      gr.addColorStop(0, '#9CC2FF')
      gr.addColorStop(1, '#C9B6FF')
      fill = gr
    }
    g.fillStyle = fill
    g.fillText(a.data.text, 0, 0)
    if (a.data.sub) {
      g.font = `700 ${Math.round(size * 0.42)}px ${FONT}`
      g.fillStyle = '#A8B5C8'
      g.fillText(a.data.sub, 0, size * 0.78)
    }
    g.restore()
  }

  /** "놓을 곳 없음" pill under a tray piece that cannot be placed anywhere. */
  private drawNoFit(slot: number) {
    const g = this.ctx
    const px = Math.round(13 * this.textScale)
    const cx = this.trayX + this.slotW * (slot + 0.5)
    // just under the piece (the tray can be tall now), but inside the tray
    const p = this.trayPiecePos(slot)
    const sh = this.state?.tray[slot] ? SHAPES[this.state!.tray[slot]!.shape] : SHAPES[0]
    const y = Math.min(this.trayY + this.trayH - px * 0.9, p.y + sh.h * this.trayCellFor(slot) + px * 1.2)
    g.save()
    g.font = `700 ${px}px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const text = '놓을 곳 없음'
    const tw = Math.min(g.measureText(text).width, this.slotW - 12)
    g.fillStyle = 'rgba(13,21,40,0.82)'
    roundRect(g, cx - tw / 2 - 8, y - px * 0.8, tw + 16, px * 1.6, px * 0.8)
    g.fill()
    g.strokeStyle = 'rgba(168,181,200,0.35)'
    g.lineWidth = 1
    g.stroke()
    g.fillStyle = '#C5D0E0'
    g.fillText(text, cx, y + 0.5, this.slotW - 12)
    g.restore()
  }

  /** Looping finger demo: press a tray piece → drag it to a free spot → release. */
  private drawDemo(now: number) {
    const dm = this.demo!
    const s = this.state!
    const p = s.tray[dm.slot]
    if (!p) { this.demo = null; return }
    const el = now - dm.t0
    if (el < 0) return
    const CYCLE = 2800
    const t = el % CYCLE
    const sh = SHAPES[p.shape]
    const g = this.ctx
    const cell = this.cell
    const from = this.trayPiecePos(dm.slot)
    const fromSize = this.trayCellFor(dm.slot)
    const toX = this.bx + dm.c * cell, toY = this.by + dm.r * cell
    // phases (ms): 0–350 hand in · 350–650 press · 650–1650 drag · 1650–2100 drop · 2100–2800 fade
    const k = t < 650 ? 0 : t < 1650 ? ease.inOut((t - 650) / 1000) : 1
    const size = fromSize + (cell - fromSize) * k
    const px = from.x + (toX - from.x) * k
    const py = from.y + (toY - from.y) * k
    const fade = t < 350 ? t / 350 : t > 2100 ? Math.max(0, 1 - (t - 2100) / 500) : 1
    // target outline (where it will land)
    if (t >= 650) {
      g.save()
      g.globalAlpha = 0.5 * fade * (t < 1650 ? (t - 650) / 1000 : 1)
      g.strokeStyle = '#F1F5F9'
      g.lineWidth = 2
      g.setLineDash([5, 4])
      for (const [dr, dc] of sh.cells) {
        roundRect(g, toX + dc * cell + 3, toY + dr * cell + 3, cell - 6, cell - 6, cell * 0.22)
        g.stroke()
      }
      g.restore()
    }
    // ghost piece travelling with the finger
    if (t >= 350) this.drawPiece(sh, p.color, px, py, size, 0.85 * fade, false)
    // finger tip sits just under the piece (like a real drag with lift)
    const tipX = px + (sh.w * size) / 2
    const tipY = py + sh.h * size + Math.min(cell * 0.9, 34) * k + size * 0.2 * (1 - k)
    const pressed = t >= 350 && t < 1650
    if (t >= 350 && t < 900 && this.fx !== 'off') {
      const rk = (t - 350) / 550
      g.save()
      g.globalAlpha = (1 - rk) * 0.6 * fade
      g.strokeStyle = '#9CC2FF'
      g.lineWidth = 3
      g.beginPath()
      g.arc(from.x + (sh.w * fromSize) / 2, from.y + sh.h * fromSize + fromSize * 0.2, 8 + rk * cell * 0.9, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }
    this.drawHand(tipX, tipY, cell, fade, pressed)
    // caption
    const fpx = Math.round(15 * this.textScale)
    g.save()
    g.globalAlpha = Math.min(1, el / 350)
    g.font = `800 ${fpx}px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const text = '블록을 끌어서 보드에 놓으세요'
    const maxW = this.bw - 24
    const tw = Math.min(g.measureText(text).width, maxW)
    const cy = this.by + Math.max(cell * 0.75, fpx * 1.3)
    g.fillStyle = 'rgba(13,21,40,0.86)'
    roundRect(g, this.bx + this.bw / 2 - tw / 2 - 14, cy - fpx * 1.05, tw + 28, fpx * 2.1, fpx)
    g.fill()
    g.strokeStyle = 'rgba(156,194,255,0.45)'
    g.lineWidth = 1.5
    g.stroke()
    g.fillStyle = '#F1F5F9'
    g.fillText(text, this.bx + this.bw / 2, cy + 1, maxW)
    g.restore()
  }

  /** Simple pointing hand; (x, y) is the fingertip. */
  private drawHand(x: number, y: number, cell: number, alpha: number, pressed: boolean) {
    if (alpha <= 0) return
    const g = this.ctx
    const u = (Math.max(cell, 30) * 1.45) / 24 // hand is ~24 units tall
    g.save()
    g.globalAlpha = alpha
    g.translate(x, y)
    g.scale(u * (pressed ? 0.92 : 1), u * (pressed ? 0.92 : 1))
    g.rotate(-0.18)
    const path = new Path2D()
    const rr = (x0: number, y0: number, w: number, h: number, r: number) => {
      path.moveTo(x0 + r, y0)
      path.arcTo(x0 + w, y0, x0 + w, y0 + h, r)
      path.arcTo(x0 + w, y0 + h, x0, y0 + h, r)
      path.arcTo(x0, y0 + h, x0, y0, r)
      path.arcTo(x0, y0, x0 + w, y0, r)
      path.closePath()
    }
    rr(-2.6, 0, 5.2, 14, 2.6) // index finger
    rr(1.8, 7.2, 4.6, 8, 2.3)
    rr(5.6, 8.4, 4.4, 7.4, 2.2)
    rr(9.0, 9.8, 4, 6.6, 2)
    rr(-3.2, 11, 16.4, 12.5, 5) // palm
    rr(-7.2, 12.4, 6.6, 4.4, 2.2) // thumb
    g.shadowColor = 'rgba(0,0,0,0.45)'
    g.shadowBlur = 8
    g.shadowOffsetY = 3
    g.fillStyle = '#F8FAFC'
    g.fill(path, 'nonzero')
    g.shadowColor = 'transparent'
    g.strokeStyle = 'rgba(30,44,70,0.9)'
    g.lineWidth = 1.1
    g.stroke(path)
    g.restore()
  }

  private drawPiece(sh: ShapeDef, color: number, x: number, y: number, size: number, alpha: number, gray: boolean) {
    const g = this.ctx
    if (alpha <= 0) return
    g.save()
    g.globalAlpha = alpha
    const spr = this.sprite(color, size, gray)
    for (const [dr, dc] of sh.cells) g.drawImage(spr, x + dc * size, y + dr * size, size, size)
    g.restore()
  }
}
