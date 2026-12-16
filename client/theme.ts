/**
 * Theme system: palette + block style + sound instrument.
 * Themes are cosmetic only and never affect scoring or generation.
 */
export type BlockStyle = 'crystal' | 'jelly' | 'flat' | 'gem'
export type Instrument = 'glass' | 'bell' | 'marimba' | 'soft'

export interface Theme {
  id: string
  name: string
  unlockLevel: number
  colors: string[] // 7 colors: blue, cyan, purple, green, orange, pink, gold
  style: BlockStyle
  instrument: Instrument
  boardBg: string
  cell: string
  cellEdge: string
}

export const THEMES: Theme[] = [
  {
    id: 'crystal', name: 'Crystal', unlockLevel: 1, style: 'crystal', instrument: 'glass',
    colors: ['#4C8DFF', '#2EC4D9', '#8C6CF0', '#3CC78A', '#FF9A4D', '#F06A9F', '#F0BE4A'],
    boardBg: '#17243A', cell: '#223149', cellEdge: '#1B2840',
  },
  {
    id: 'classic', name: 'Classic', unlockLevel: 1, style: 'flat', instrument: 'marimba',
    colors: ['#3E7BEA', '#22B3C9', '#7E5BE0', '#34B57A', '#F08A3C', '#E05A8E', '#E3AE36'],
    boardBg: '#17243A', cell: '#223149', cellEdge: '#1B2840',
  },
  {
    id: 'ocean', name: 'Ocean', unlockLevel: 3, style: 'crystal', instrument: 'soft',
    colors: ['#3A86FF', '#1FB5C9', '#5E7CF0', '#27B79A', '#F2A65A', '#E87A9B', '#E9C46A'],
    boardBg: '#132539', cell: '#1C3149', cellEdge: '#16293F',
  },
  {
    id: 'jelly', name: 'Soft Jelly', unlockLevel: 5, style: 'jelly', instrument: 'soft',
    colors: ['#5D9BFF', '#4FD1E0', '#A487F5', '#5AD69D', '#FFAE6B', '#F783B0', '#F6CB63'],
    boardBg: '#1A2540', cell: '#253350', cellEdge: '#1E2B46',
  },
  {
    id: 'aurora', name: 'Aurora', unlockLevel: 8, style: 'gem', instrument: 'bell',
    colors: ['#5B8CFF', '#36D1C4', '#9D6BFF', '#4ADE80', '#FB923C', '#F472B6', '#FACC15'],
    boardBg: '#161F3A', cell: '#212C4D', cellEdge: '#1B2544',
  },
  {
    id: 'nature', name: 'Nature', unlockLevel: 12, style: 'flat', instrument: 'marimba',
    colors: ['#4F86C6', '#3FA7A0', '#8A78C9', '#6BAF5C', '#D9894A', '#C96F86', '#D6B04C'],
    boardBg: '#18263A', cell: '#22334A', cellEdge: '#1C2B41',
  },
]

export function themeById(id: string): Theme {
  return THEMES.find((t) => t.id === id) || THEMES[0]
}

/* ------------------------------------------------------------ color utils */
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export function shade(hex: string, amt: number, alpha = 1): string {
  const [r, g, b] = hexToRgb(hex)
  const f = (v: number) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))
  return `rgba(${f(r)},${f(g)},${f(b)},${alpha})`
}
export function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  // The inset can exceed the last frame of a shrinking block.
  if (w <= 0 || h <= 0) return
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

/** Draws one block (unit cell) at (0,0) size s in the given context. */
export function drawBlock(ctx: CanvasRenderingContext2D, s: number, color: string, style: BlockStyle) {
  const inset = s * 0.045
  const x = inset
  const y = inset
  const w = s - inset * 2
  if (style === 'flat') {
    const r = w * 0.14
    roundRect(ctx, x, y, w, w, r)
    ctx.fillStyle = color
    ctx.fill()
    ctx.save()
    roundRect(ctx, x, y, w, w, r)
    ctx.clip()
    const b = w * 0.14
    // top/left light bevel
    ctx.fillStyle = shade(color, 0.32)
    ctx.beginPath()
    ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - b, y + b); ctx.lineTo(x + b, y + b); ctx.lineTo(x + b, y + w - b); ctx.lineTo(x, y + w)
    ctx.closePath(); ctx.fill()
    // bottom/right dark bevel
    ctx.fillStyle = shade(color, -0.28)
    ctx.beginPath()
    ctx.moveTo(x + w, y); ctx.lineTo(x + w, y + w); ctx.lineTo(x, y + w); ctx.lineTo(x + b, y + w - b); ctx.lineTo(x + w - b, y + w - b); ctx.lineTo(x + w - b, y + b)
    ctx.closePath(); ctx.fill()
    ctx.restore()
    return
  }
  const r = w * (style === 'jelly' ? 0.3 : 0.2)
  // base body gradient
  const g = ctx.createLinearGradient(0, y, 0, y + w)
  if (style === 'jelly') {
    g.addColorStop(0, shade(color, 0.22))
    g.addColorStop(1, shade(color, -0.12))
  } else {
    g.addColorStop(0, shade(color, 0.2))
    g.addColorStop(0.55, color)
    g.addColorStop(1, shade(color, -0.24))
  }
  roundRect(ctx, x, y, w, w, r)
  ctx.fillStyle = g
  ctx.fill()

  ctx.save()
  roundRect(ctx, x, y, w, w, r)
  ctx.clip()
  if (style === 'crystal' || style === 'gem') {
    // crystal facets: diagonal lighter facet top-left, darker facet bottom-right
    ctx.fillStyle = 'rgba(255,255,255,0.10)'
    ctx.beginPath()
    ctx.moveTo(x, y); ctx.lineTo(x + w * 0.78, y); ctx.lineTo(x, y + w * 0.78)
    ctx.closePath(); ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,0.10)'
    ctx.beginPath()
    ctx.moveTo(x + w, y + w * 0.35); ctx.lineTo(x + w, y + w); ctx.lineTo(x + w * 0.35, y + w)
    ctx.closePath(); ctx.fill()
    if (style === 'gem') {
      // central table facet
      const c = w * 0.26
      roundRect(ctx, x + c, y + c, w - c * 2, w - c * 2, w * 0.08)
      ctx.fillStyle = 'rgba(255,255,255,0.10)'
      ctx.fill()
    }
    // top inner gloss
    const gl = ctx.createLinearGradient(0, y, 0, y + w * 0.5)
    gl.addColorStop(0, 'rgba(255,255,255,0.34)')
    gl.addColorStop(1, 'rgba(255,255,255,0)')
    roundRect(ctx, x + w * 0.08, y + w * 0.06, w * 0.84, w * 0.42, r * 0.7)
    ctx.fillStyle = gl
    ctx.fill()
  } else {
    // jelly: soft glossy ellipse
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.beginPath()
    ctx.ellipse(x + w * 0.42, y + w * 0.26, w * 0.3, w * 0.14, -0.15, 0, Math.PI * 2)
    ctx.fill()
  }
  // bottom inner shade
  const bs = ctx.createLinearGradient(0, y + w * 0.7, 0, y + w)
  bs.addColorStop(0, 'rgba(0,0,0,0)')
  bs.addColorStop(1, 'rgba(0,0,0,0.18)')
  ctx.fillStyle = bs
  ctx.fillRect(x, y + w * 0.7, w, w * 0.3)
  ctx.restore()

  // crisp edges
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, w - 1, r)
  ctx.lineWidth = Math.max(1, s * 0.025)
  ctx.strokeStyle = shade(color, 0.45, 0.45)
  ctx.stroke()
  if (style !== 'jelly') {
    // tiny specular
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.beginPath()
    ctx.arc(x + w * 0.22, y + w * 0.2, w * 0.045, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Sprite cache keyed by theme/color/pixel size. */
export class SpriteCache {
  private map = new Map<string, HTMLCanvasElement>()
  get(theme: Theme, colorIdx: number, cssSize: number, dpr: number, variant: 'normal' | 'gray' = 'normal'): HTMLCanvasElement {
    const px = Math.max(4, Math.round(cssSize * dpr))
    const key = `${theme.id}|${colorIdx}|${px}|${variant}`
    let c = this.map.get(key)
    if (!c) {
      c = document.createElement('canvas')
      c.width = c.height = px
      const ctx = c.getContext('2d')!
      const color = variant === 'gray' ? '#56647A' : theme.colors[colorIdx % theme.colors.length]
      drawBlock(ctx, px, color, theme.style)
      this.map.set(key, c)
      if (this.map.size > 160) {
        const first = this.map.keys().next().value
        if (first) this.map.delete(first)
      }
    }
    return c
  }
  clear() {
    this.map.clear()
  }
}
