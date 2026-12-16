/**
 * 버블바다 — canvas board: hex layout, SVG sprites, finger-drag input, animations.
 * Every finished drag is handed to the play layer, which applies it through the
 * shared engine (the server replays the very same moves).
 */
import { BubbleRun, RAINBOW, type Cell, type MoveEvent } from '../../src/bubble/engine'
import { COL, INK, bubbleSvg, clamSvg, iceSvg, inkSvg, rainbowSvg, urchinSvg } from './art'

type AnimKind = 'swirl' | 'pearl' | 'pop' | 'crack' | 'ring' | 'float' | 'shake' | 'reveal'
interface Anim { k: AnimKind; i?: number; x: number; y: number; t0: number; dur: number; key?: string; text?: string; color?: string; size?: number }

export interface BoardHooks {
  canInput: () => boolean
  onMove: (cells: number[]) => void
  onShort: (len: number, kind: 'short' | 'ink') => void
  onStep: (len: number, color: number | null) => void
}

const HAND = '<path d="M12 2c4 0 6 3 6 6v14l8-3c4-1 7 2 6 6l-6 16c-2 5-6 8-12 8h-6c-5 0-9-3-10-8L2 30c-1-3 1-6 4-6s5 2 6 4V8c0-3 1-6 0-6z" fill="#FFE0C2" stroke="#0B2E4F" stroke-width="2.6" stroke-linejoin="round"/>'
const easeOutBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)
export const cellKey = (c: Cell) => (c.t === 1 ? 'ur' : c.t === 2 ? 'ink' : c.clam ? 'cl' : c.c === RAINBOW ? 'rb' : 'b' + c.c)

export class Board {
  private ctx: CanvasRenderingContext2D
  private sprites = new Map<string, HTMLCanvasElement>()
  private spriteR = 0
  private building = 0
  private dpr = 1
  S = 40
  V = 35
  R = 18
  ox = 0
  oy = 0
  W = 0
  H = 0
  chain: number[] = []
  private bombAt = -1
  private pid: number | null = null
  private lastPt: { x: number; y: number } | null = null
  private anims: Anim[] = []
  private spawnAt = new Map<number, number>()
  private raf = 0
  private dead = false
  private shells = new Map<number, number>()
  revealShells(indices: number[], now = performance.now()) {
    for (const i of indices) {
      this.shells.delete(i)
      if (this.run.cells[i].clam) this.shells.set(i, Math.max(now, this.spawnAt.get(i) ?? 0) + 1500)
    }
    this.invalidate()
  }
  private wake = 0
  private idleSince = performance.now()
  hint: number[] = []
  demo: number[] | null = null
  private demoT0 = 0
  /** fish flag: only this colour scores — others are drawn faded */
  dimOthers: number | null = null
  fever = false
  private ro: ResizeObserver

  constructor(public canvas: HTMLCanvasElement, public run: BubbleRun, private hooks: BoardHooks) {
    this.ctx = canvas.getContext('2d', { alpha: true }) as CanvasRenderingContext2D
    canvas.addEventListener('pointerdown', (e) => this.down(e))
    canvas.addEventListener('pointermove', (e) => this.move(e))
    canvas.addEventListener('pointerup', (e) => this.up(e))
    canvas.addEventListener('pointercancel', (e) => this.cancelPtr(e))
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.ro = new ResizeObserver(() => this.layout())
    this.ro.observe(canvas.parentElement!)
    this.layout()
  }
  destroy() {
    clearTimeout(this.wake)
    this.dead = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
  }
  get ready() {
    return this.sprites.size > 0
  }
  /** resolves once sprites for the current size exist */
  async whenReady() {
    for (let k = 0; k < 100 && (!this.ready || this.building); k++) await new Promise((r) => setTimeout(r, 30))
  }

  /* ------------------------------------------------------------ layout */
  layout() {
    if (this.dead) return
    const box = this.canvas.parentElement!.getBoundingClientRect()
    const w = Math.max(120, Math.floor(box.width))
    const h = Math.max(120, Math.floor(box.height))
    const { cols, rows } = this.run
    const pad = 12
    const S = Math.min((w - pad * 2) / (cols + 0.5), (h - pad * 2) / ((rows - 1) * 0.88 + 1), 70)
    this.S = S
    this.V = S * 0.88
    this.R = S * 0.45
    this.W = w
    this.H = h
    this.ox = (w - S * (cols + 0.5)) / 2
    this.oy = (h - S * ((rows - 1) * 0.88 + 1)) / 2
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.canvas.style.width = w + 'px'
    this.canvas.style.height = h + 'px'
    if (Math.abs(this.R - this.spriteR) > 0.5) void this.buildSprites()
    this.invalidate()
  }
  center(i: number): [number, number] {
    const c = this.run.cols
    const r = Math.floor(i / c)
    const k = i % c
    return [this.ox + k * this.S + this.S / 2 + (r & 1 ? this.S / 2 : 0), this.oy + r * this.V + this.S / 2]
  }
  hit(x: number, y: number, rad: number): number {
    let best = -1
    let bd = rad * rad
    for (let i = 0; i < this.run.size; i++) {
      const [cx, cy] = this.center(i)
      const d = (cx - x) ** 2 + (cy - y) ** 2
      if (d < bd) (bd = d), (best = i)
    }
    return best
  }

  /* ------------------------------------------------------------ sprites */
  private async buildSprites() {
    const R = this.R
    const token = ++this.building
    const half = R * 1.3
    const size = half * 2
    const px = Math.max(8, Math.round(size * this.dpr))
    const defs: [string, string][] = [
      ...COL.map((_, k) => ['b' + k, bubbleSvg(k, half, half, R)] as [string, string]),
      ['rb', rainbowSvg(half, half, R)],
      ['ur', urchinSvg(half, half, R)],
      ['cl', clamSvg(half, half + R * 0.08, R)],
      ['ink', inkSvg(half, half, R * 0.92)],
      ['ice', iceSvg(half, half, R)],
      ['hand', `<g transform="translate(${half - R * 0.62} ${half - R * 0.1}) scale(${(R * 1.5) / 56})">${HAND}</g>`],
    ]
    const out = new Map<string, HTMLCanvasElement>()
    await Promise.all(
      defs.map(async ([key, inner]) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size.toFixed(2)} ${size.toFixed(2)}">${inner}</svg>`
        const img = new Image()
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
        try {
          await img.decode()
        } catch {
          await new Promise((r) => { img.onload = r; img.onerror = r; if (img.complete) r(null) })
        }
        const cv = document.createElement('canvas')
        cv.width = cv.height = px
        try { cv.getContext('2d')!.drawImage(img, 0, 0, px, px) } catch { /* broken image → fallback circle */ }
        out.set(key, cv)
      })
    )
    if (token !== this.building || this.dead) return
    this.sprites = out
    this.spriteR = R
    this.building = 0
    this.invalidate()
  }
  private blit(key: string, x: number, y: number, sc = 1, a = 1) {
    const g = this.ctx
    const s = this.sprites.get(key)
    const half = this.R * 1.3 * sc
    if (a < 1) g.globalAlpha = a
    if (s) g.drawImage(s, x - half, y - half, half * 2, half * 2)
    else {
      g.fillStyle = key.startsWith('b') ? COL[Number(key.slice(1))]?.[1] || '#888' : '#556'
      g.beginPath()
      g.arc(x, y, this.R * sc, 0, Math.PI * 2)
      g.fill()
    }
    if (a < 1) g.globalAlpha = 1
  }

  /* ------------------------------------------------------------ input */
  private pt(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  idle() {
    this.idleSince = performance.now()
    this.invalidate()
    if (this.hint.length) (this.hint = []), this.invalidate()
  }
  private down(e: PointerEvent) {
    if (!this.hooks.canInput() || this.pid !== null) return
    const p = this.pt(e)
    const i = this.hit(p.x, p.y, this.S * 0.56)
    if (i < 0) return
    e.preventDefault()
    this.idle()
    const c = this.run.cells[i]
    if (c.t === 2) {
      this.push({ k: 'shake', i, x: 0, y: 0, t0: performance.now(), dur: 320 })
      this.hooks.onShort(0, 'ink')
      return
    }
    this.pid = e.pointerId
    try { this.canvas.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    if (c.t === 1) this.bombAt = i
    else {
      this.chain = [i]
      this.hooks.onStep(1, this.run.visibleColor(this.chain))
    }
    this.lastPt = p
    this.invalidate()
  }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.pid || !this.lastPt) return
    const p = this.pt(e)
    // sample along the finger path so quick swipes don't skip bubbles
    const dx = p.x - this.lastPt.x
    const dy = p.y - this.lastPt.y
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (this.S * 0.22)))
    for (let k = 1; k <= n; k++) this.step(this.lastPt.x + (dx * k) / n, this.lastPt.y + (dy * k) / n)
    this.lastPt = p
  }
  private step(x: number, y: number) {
    if (this.bombAt >= 0 || !this.chain.length) return
    const j = this.hit(x, y, this.S * 0.47)
    if (j < 0) return
    const ch = this.chain
    if (j === ch[ch.length - 1]) return
    if (ch.length >= 2 && j === ch[ch.length - 2]) {
      ch.pop()
      this.hooks.onStep(ch.length, this.run.visibleColor(ch))
      this.invalidate()
      return
    }
    if (this.run.canExtend(ch, j)) {
      ch.push(j)
      this.hooks.onStep(ch.length, this.run.visibleColor(ch))
      this.invalidate()
    }
  }
  private up(e: PointerEvent) {
    if (e.pointerId !== this.pid) return
    this.pid = null
    this.lastPt = null
    if (this.bombAt >= 0) {
      const i = this.bombAt
      this.bombAt = -1
      const p = this.pt(e)
      if (this.hit(p.x, p.y, this.S * 0.75) === i && this.hooks.canInput()) this.hooks.onMove([i])
      this.invalidate()
      return
    }
    const ch = this.chain
    this.chain = []
    if (ch.length >= 3 && this.hooks.canInput()) this.hooks.onMove(ch)
    else if (ch.length > 0) this.hooks.onShort(ch.length, 'short')
    this.invalidate()
  }
  private cancelPtr(e: PointerEvent) {
    if (e.pointerId !== this.pid) return
    this.cancel()
  }
  /** drops a drag in progress (pause / time up) */
  cancel() {
    this.pid = null
    this.lastPt = null
    this.bombAt = -1
    this.chain = []
    this.invalidate()
  }

  /* ------------------------------------------------------------ events → animations */
  private push(a: Anim) {
    this.anims.push(a)
    this.invalidate()
  }
  floatText(i: number, text: string, color = '#fff', size = 1) {
    const [x, y] = this.center(i)
    this.push({ k: 'float', x, y: y - this.R, t0: performance.now(), dur: 1000, text, color, size })
  }
  /** animate a move that was already applied to the engine (`before` = cells before the move) */
  play(e: MoveEvent, before: Cell[], cells: number[]) {
    const now = performance.now()
    this.idle()
    const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (e.autoShuffle && motion) this.anims.push({ k:'swirl',x:this.W/2,y:this.H/2,t0:now,dur:720 })
    if (e.kind === 'chain' && motion) for (const i of cells) if (before[i].clam) {
      const [x,y] = this.center(i)
      this.anims.push({ k:'pearl', x,y,t0:now,dur:680 })
    }
    const fullRedraw = e.kind === 'shuffle' || e.autoShuffle
    for (const i of e.popped) {
      const [x, y] = this.center(i)
      this.anims.push({ k: 'pop', i, x, y, t0: now, dur: 320, key: cellKey(before[i]) })
    }
    for (const i of e.inkCleared) {
      const [x, y] = this.center(i)
      this.anims.push({ k: 'pop', i, x, y, t0: now, dur: 320, key: 'ink' })
    }
    for (const i of e.refilled) this.spawnAt.set(i, now + 170 + (Math.floor(i / this.run.cols) * 18))
    for (const i of e.cracked) {
      const [x, y] = this.center(i)
      this.anims.push({ k: 'crack', i, x, y, t0: now, dur: 380 })
    }
    for (const i of e.clamOpened) {
      const [x, y] = this.center(i)
      this.anims.push({ k: 'reveal', i, x, y, t0: now, dur: 900 })
    }
    for (const i of e.inkAdded) this.spawnAt.set(i, now + 420)
    if (e.kind === 'bomb') {
      const [x, y] = this.center(cells[0])
      this.anims.push({ k: 'ring', x, y, t0: now, dur: 460 })
    }
    if (fullRedraw) for (let i = 0; i < this.run.size; i++) if (!this.spawnAt.has(i)) this.spawnAt.set(i, now + 380 + (i % this.run.cols) * 25)
    this.revealShells([...e.refilled,...e.inkAdded,...e.clamOpened], now)
    const last = cells[cells.length - 1]
    if (e.kind === 'chain' && cells.length >= 5 && !e.offTarget) {
      const [x,y] = this.center(last)
      this.anims.push({ k: 'ring', x,y,t0:now,dur:520 })
    }
    if (e.kind === 'chain' || e.kind === 'bomb') {
      if (e.offTarget) this.floatText(last, '0점', '#C9D6E2', 0.9)
      else if (e.points > 0) this.floatText(last, '+' + e.points.toLocaleString('ko-KR'), e.feverUsed ? '#FFC93C' : '#fff', e.points >= 300 ? 1.25 : 1)
    }
    this.invalidate()
  }

  /* ------------------------------------------------------------ render */
  invalidate() {
    if (this.dead || this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      const now = performance.now()
      this.draw(now)
      if (this.active(now)) this.invalidate()
    })
  }
  private active(now: number) {
    clearTimeout(this.wake)
    if (!this.hint.length && !this.chain.length && this.bombAt < 0 && !this.demo && this.hooks.canInput() && now - this.idleSince >= 5000)
      this.hint = this.run.visibleMove()
    if (this.shells.size || this.anims.length || this.spawnAt.size || this.chain.length || this.bombAt >= 0 || this.demo || this.hint.length || this.fever) return true
    const remaining = 5000 - (now - this.idleSince)
    this.wake = window.setTimeout(() => this.invalidate(), remaining > 0 ? remaining : 1000)
    return false
  }
  startDemo(path: number[]) {
    this.demo = path.length >= 3 ? path : null
    this.demoT0 = performance.now()
    this.invalidate()
  }
  stopDemo() {
    this.demo = null
    this.invalidate()
  }

  private rr(x: number, y: number, w: number, h: number, r: number) {
    const g = this.ctx
    g.beginPath()
    g.moveTo(x + r, y)
    g.arcTo(x + w, y, x + w, y + h, r)
    g.arcTo(x + w, y + h, x, y + h, r)
    g.arcTo(x, y + h, x, y, r)
    g.arcTo(x, y, x + w, y, r)
    g.closePath()
  }

  private draw(now: number) {
    const g = this.ctx
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, this.W, this.H)
    const { cols, rows } = this.run
    // board panel
    const bw = this.S * (cols + 0.5)
    const bh = this.S * ((rows - 1) * 0.88 + 1)
    const p = 8
    this.rr(this.ox - p, this.oy - p, bw + p * 2, bh + p * 2, Math.min(30, this.S * 0.6))
    g.fillStyle = this.fever ? 'rgba(60,20,90,.6)' : 'rgba(3,30,62,.55)'
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = this.fever ? '#FFC93C' : INK
    g.stroke()
    if (this.fever) {
      g.lineWidth = 2
      g.strokeStyle = `rgba(255,201,60,${0.4 + 0.3 * Math.sin(now / 160)})`
      this.rr(this.ox - p + 5, this.oy - p + 5, bw + p * 2 - 10, bh + p * 2 - 10, Math.min(26, this.S * 0.55))
      g.stroke()
    }

    this.anims = this.anims.filter((a) => now - a.t0 < a.dur)
    const popping = new Set(this.anims.filter((a) => a.k === 'pop').map((a) => a.i))
    const chainSet = new Set(this.chain)
    const chainCol = this.run.visibleColor(this.chain)

    // glow under the chain
    if (this.chain.length) {
      g.fillStyle = chainCol !== null ? COL[chainCol][0] : '#ffffff'
      g.globalAlpha = 0.55
      for (const i of this.chain) {
        const [x, y] = this.center(i)
        g.beginPath()
        g.arc(x, y, this.R + 7, 0, Math.PI * 2)
        g.fill()
      }
      g.globalAlpha = 1
    }
    for (const [i,end] of this.shells) if (now >= end) this.shells.delete(i)
    // cells
    for (let i = 0; i < this.run.size; i++) {
      const sp = this.spawnAt.get(i)
      let sc = 1
      if (sp !== undefined) {
        const k = (now - sp) / 260
        if (k < 0) {
          if (!popping.has(i)) continue
          continue
        }
        if (k >= 1) this.spawnAt.delete(i)
        else sc = Math.max(0.05, easeOutBack(k))
      } else if (popping.has(i)) continue
      const c = this.run.cells[i]
      let [x, y] = this.center(i)
      const sh = this.anims.find((a) => a.k === 'shake' && a.i === i)
      if (sh) x += Math.sin((now - sh.t0) / 22) * 4 * (1 - (now - sh.t0) / sh.dur)
      if (chainSet.has(i)) sc *= 1.1
      if (this.bombAt === i) sc *= 1.08 + 0.04 * Math.sin(now / 80)
      let a = 1
      if (this.dimOthers !== null && c.t === 0 && !c.clam && c.c !== RAINBOW && c.c !== this.dimOthers && !chainSet.has(i)) a = 0.4
      if (c.clam && this.shells.has(i)) {
        this.blit('b'+c.c, x,y,sc,a)
        this.blit('cl', x+this.R*0.55,y+this.R*0.55,sc*0.54,a)
      } else this.blit(cellKey(c), x, y, sc, a)
      if (c.ice) this.blit('ice', x, y, sc, a)
    }
    // hint rings
    if (this.hint.length && !this.chain.length) {
      const idle = now - this.idleSince
      g.lineWidth = idle < 8000 ? 2 : 4
      g.strokeStyle = `rgba(255,255,255,${(idle < 8000 ? 0.42 : 0.8) + 0.18 * Math.sin(now / 260)})`
      if (idle >= 12000 && this.hint.length === 3) {
        const t = ((idle - 12000) % 2100) / 1050
        const k = Math.floor(t)
        const [x,y] = this.center(this.hint[k]), [u,v] = this.center(this.hint[k+1])
        this.drawLine(this.hint, this.run.visibleColor(this.hint) ?? 1)
        g.fillStyle = '#fff'
        g.beginPath()
        g.arc(x+(u-x)*(t-k),y+(v-y)*(t-k),this.R*0.32,0,Math.PI*2)
        g.fill()
      }
      for (const i of this.hint) {
        const [x, y] = this.center(i)
        g.beginPath()
        g.arc(x, y, this.R + 5, 0, Math.PI * 2)
        g.stroke()
      }
    }
    // chain line + count badge
    if (this.chain.length >= 2) this.drawLine(this.chain, chainCol ?? 1)
    if (this.chain.length) {
      const [lx, ly] = this.center(this.chain[this.chain.length - 1])
      const ok = this.chain.length >= 3
      const bx = lx
      const by = Math.max(16, ly - this.R - 14)
      g.beginPath()
      g.arc(bx, by, 15, 0, Math.PI * 2)
      g.fillStyle = ok ? (chainCol !== null ? COL[chainCol][1] : '#2F8EF5') : '#7C90A8'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = INK
      g.stroke()
      g.fillStyle = '#fff'
      g.font = '900 17px sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(String(this.chain.length), bx, by + 1)
      if (ok) {
        const conditional = this.chain.some(i => this.run.cells[i].clam)
        const text = (conditional ? '성공 시 +' : '예상 +') + this.run.previewChain(this.chain).toLocaleString('ko-KR') + '점'
        g.font = 'bold 15px sans-serif'
        const w = g.measureText(text).width + 20
        const x = Math.max(4,Math.min(this.W-w-4,bx-w/2))
        const y = by < 52 ? by+20 : by-49
        this.rr(x,y,w,28,14)
        g.fillStyle = '#082546'
        g.fill()
        g.fillStyle = '#ffe17a'
        g.fillText(text,x+w/2,y+15)
      }
    }
    // effects
    for (const a of this.anims) {
      const k = (now - a.t0) / a.dur
      if (a.k === 'pop') {
        g.globalAlpha = Math.max(0, 1 - k)
        this.blit(a.key!, a.x, a.y, 1 + 0.45 * k)
        g.globalAlpha = 1
        g.strokeStyle = '#fff'
        g.lineWidth = 3.5
        g.lineCap = 'round'
        g.globalAlpha = Math.max(0, 1 - k)
        for (let s = 0; s < 6; s++) {
          const ang = (s * Math.PI) / 3 + 0.3
          const r1 = this.R * (0.7 + k * 0.6)
          const r2 = this.R * (0.95 + k * 0.9)
          g.beginPath()
          g.moveTo(a.x + Math.cos(ang) * r1, a.y + Math.sin(ang) * r1)
          g.lineTo(a.x + Math.cos(ang) * r2, a.y + Math.sin(ang) * r2)
          g.stroke()
        }
        g.globalAlpha = 1
      } else if (a.k === 'swirl') {
        g.save()
        g.translate(a.x,a.y)
        g.rotate(k*4)
        g.globalAlpha = Math.sin(k*Math.PI)*0.85
        g.lineWidth = 5
        g.strokeStyle = '#a6faff'
        for (let j=1; j<=4; j++) {
          g.beginPath()
          g.arc(0,0,this.R*j*1.4,j,j+4.5)
          g.stroke()
        }
        g.restore()
      } else if (a.k === 'pearl') {
        const y = a.y - k*this.S
        g.globalAlpha = 1-k*k
        g.fillStyle = '#fff'
        g.strokeStyle = '#ffbddd'
        g.lineWidth = 3
        g.beginPath()
        g.arc(a.x,y,this.R*.55,0,Math.PI*2)
        g.fill()
        g.stroke()
        g.globalAlpha = 1
      } else if (a.k === 'crack') {
        g.globalAlpha = Math.max(0, 1 - k)
        g.fillStyle = '#E8FAFF'
        for (let s = 0; s < 5; s++) {
          const ang = s * 1.26
          const d = this.R * (0.4 + k * 1.1)
          g.beginPath()
          g.moveTo(a.x + Math.cos(ang) * d, a.y + Math.sin(ang) * d - 6)
          g.lineTo(a.x + Math.cos(ang) * d + 6, a.y + Math.sin(ang) * d + 4)
          g.lineTo(a.x + Math.cos(ang) * d - 5, a.y + Math.sin(ang) * d + 5)
          g.fill()
        }
        g.globalAlpha = 1
      } else if (a.k === 'ring') {
        g.globalAlpha = Math.max(0, 1 - k)
        g.lineWidth = 8 * (1 - k) + 2
        g.strokeStyle = '#FFC93C'
        g.beginPath()
        g.arc(a.x, a.y, this.S * (0.6 + k * 1.6), 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      } else if (a.k === 'reveal') {
        g.lineWidth = 5
        g.strokeStyle = `rgba(255,90,107,${Math.max(0, 1 - k)})`
        g.beginPath()
        g.arc(a.x, a.y, this.R + 6, 0, Math.PI * 2)
        g.stroke()
        if (k < 0.7) {
          g.lineWidth = 5
          g.beginPath()
          g.moveTo(a.x - 9, a.y - 9)
          g.lineTo(a.x + 9, a.y + 9)
          g.moveTo(a.x + 9, a.y - 9)
          g.lineTo(a.x - 9, a.y + 9)
          g.stroke()
        }
      } else if (a.k === 'float') {
        const size = Math.round(Math.max(18, this.R * 1.05) * (a.size || 1))
        g.font = `900 ${size}px NanumSquareRound, 'Noto Sans CJK KR', sans-serif`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        const y = a.y - k * this.S * 1.1
        g.globalAlpha = k < 0.75 ? 1 : Math.max(0, (1 - k) / 0.25)
        g.lineWidth = 6
        g.lineJoin = 'round'
        g.strokeStyle = INK
        g.strokeText(a.text!, a.x, y)
        g.fillStyle = a.color || '#fff'
        g.fillText(a.text!, a.x, y)
        g.globalAlpha = 1
      }
    }
    // finger demo
    if (this.demo) this.drawDemo(now)
  }

  private drawLine(path: number[], col: number) {
    const g = this.ctx
    const pts = path.map((i) => this.center(i))
    const line = (w: number, color: string, dash: number[] = []) => {
      g.setLineDash(dash)
      g.lineWidth = w
      g.strokeStyle = color
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.beginPath()
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)))
      g.stroke()
      g.setLineDash([])
    }
    line(this.S * 0.42, INK)
    line(this.S * 0.27, '#ffffff')
    line(this.S * 0.12, COL[col][1], [2, this.S * 0.22])
  }

  private drawDemo(now: number) {
    const path = this.demo!
    const seg = 520
    const cycle = 600 + seg * (path.length - 1) + 900
    const t = (now - this.demoT0) % cycle
    let pos: [number, number]
    let upto = 0
    if (t < 600) pos = this.center(path[0])
    else if (t < 600 + seg * (path.length - 1)) {
      const u = (t - 600) / seg
      const k = Math.floor(u)
      const f = u - k
      const [ax, ay] = this.center(path[k])
      const [bx, by] = this.center(path[k + 1])
      pos = [ax + (bx - ax) * f, ay + (by - ay) * f]
      upto = k + (f > 0.5 ? 1 : 0)
    } else {
      pos = this.center(path[path.length - 1])
      upto = path.length - 1
    }
    if (upto >= 1) this.drawLine(path.slice(0, upto + 1), this.run.visibleColor(path) ?? 0)
    const g = this.ctx
    g.lineWidth = 4
    g.strokeStyle = 'rgba(255,255,255,.85)'
    for (const i of path) {
      const [x, y] = this.center(i)
      g.beginPath()
      g.arc(x, y, this.R + 5, 0, Math.PI * 2)
      g.stroke()
    }
    const fade = t > cycle - 400 ? (cycle - t) / 400 : 1
    this.blit('hand', pos[0], pos[1] + this.R * 0.2, 1.25, Math.max(0, fade))
  }
}
