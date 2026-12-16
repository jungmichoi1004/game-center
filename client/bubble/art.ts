/**
 * 버블바다 — SVG art (cartoon outline style, shared by DOM screens and the canvas sprites).
 * 까꿍이 = the puffer-fish mascot. Colours carry a white symbol for colour-blind players.
 */
export const INK = '#0B2E4F'
/** engine colour index → [light, mid, dark] */
export const COL: string[][] = [
  ['#FFB3BE', '#FF4D63', '#B8173A'], // 0 빨강 · 하트
  ['#B5E3FF', '#2F8EF5', '#1450B0'], // 1 파랑 · 물고기
  ['#FFF2A8', '#FFC21E', '#C27C00'], // 2 노랑 · 별
  ['#B6F7C9', '#2DCF73', '#10834A'], // 3 초록 · 나뭇잎
  ['#E2CCFF', '#9A63FF', '#5B2FC2'], // 4 보라 · 다이아
  ['#D2F6FF', '#45CFEF', '#137FA8'], // 5 하늘 · 물방울
]
export const COLOR_KO = ['빨강', '파랑', '노랑', '초록', '보라', '하늘']
export const COLOR_SYM = ['하트', '물고기', '별', '나뭇잎', '다이아', '물방울']

let gid = 0
const uid = () => 'bb' + gid++
const f = (n: number) => n.toFixed(1)

/** white symbol on each colour (colour-blind helper) */
export function mark(k: number, x: number, y: number, s: number): string {
  const w = `fill="#fff" stroke="${INK}" stroke-width="${f(Math.max(1.2, s * 0.045))}" stroke-linejoin="round"`
  if (k === 0) return `<path ${w} d="M${f(x)} ${f(y + s * 0.3)}c-${f(s * 0.5)}-${f(s * 0.3)}-${f(s * 0.5)}-${f(s * 0.74)}-${f(s * 0.22)}-${f(s * 0.74)}c${f(s * 0.12)} 0 ${f(s * 0.2)} ${f(s * 0.08)} ${f(s * 0.22)} ${f(s * 0.18)}c${f(s * 0.02)}-${f(s * 0.1)} ${f(s * 0.1)}-${f(s * 0.18)} ${f(s * 0.22)}-${f(s * 0.18)}c${f(s * 0.28)} 0 ${f(s * 0.28)} ${f(s * 0.44)}-${f(s * 0.22)} ${f(s * 0.74)}z"/>`
  if (k === 1)
    return `<path ${w} d="M${f(x - s * 0.3)} ${f(y)}c${f(s * 0.12)}-${f(s * 0.22)} ${f(s * 0.42)}-${f(s * 0.26)} ${f(s * 0.56)}-${f(s * 0.02)}l${f(s * 0.12)}-${f(s * 0.14)}v${f(s * 0.32)}l-${f(s * 0.12)}-${f(s * 0.14)}c-${f(s * 0.14)} ${f(s * 0.24)}-${f(s * 0.44)} ${f(s * 0.2)}-${f(s * 0.56)}-${f(s * 0.02)}z"/><circle cx="${f(x - s * 0.14)}" cy="${f(y - s * 0.03)}" r="${f(s * 0.04)}" fill="${INK}"/>`
  if (k === 2) {
    let p = ''
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 ? s * 0.13 : s * 0.31
      p += (i ? 'L' : 'M') + f(x + Math.cos(a) * rr) + ' ' + f(y + Math.sin(a) * rr)
    }
    return `<path ${w} d="${p}z"/>`
  }
  if (k === 3) return `<path ${w} d="M${f(x - s * 0.24)} ${f(y + s * 0.26)}C${f(x - s * 0.3)} ${f(y - s * 0.2)} ${f(x)} ${f(y - s * 0.32)} ${f(x + s * 0.3)} ${f(y - s * 0.3)}C${f(x + s * 0.3)} ${f(y + s * 0.04)} ${f(x + s * 0.1)} ${f(y + s * 0.3)} ${f(x - s * 0.24)} ${f(y + s * 0.26)}z"/>`
  if (k === 4) return `<path ${w} d="M${f(x)} ${f(y - s * 0.3)}L${f(x + s * 0.24)} ${f(y)}L${f(x)} ${f(y + s * 0.3)}L${f(x - s * 0.24)} ${f(y)}z"/>`
  if (k === 5) return `<path ${w} d="M${f(x)} ${f(y - s * 0.32)}C${f(x + s * 0.06)} ${f(y - s * 0.16)} ${f(x + s * 0.24)} ${f(y - s * 0.02)} ${f(x + s * 0.24)} ${f(y + s * 0.1)}A${f(s * 0.24)} ${f(s * 0.24)} 0 0 1 ${f(x - s * 0.24)} ${f(y + s * 0.1)}C${f(x - s * 0.24)} ${f(y - s * 0.02)} ${f(x - s * 0.06)} ${f(y - s * 0.16)} ${f(x)} ${f(y - s * 0.32)}z"/>`
  return ''
}

export function bubbleSvg(k: number, x: number, y: number, R: number, o: { glow?: boolean; dim?: boolean } = {}): string {
  const c = COL[k] || ['#DDE6F0', '#AFC0D4', '#7C90A8']
  const id = uid()
  let s = `<defs><radialGradient id="${id}" cx="38%" cy="30%" r="78%"><stop offset="0" stop-color="${c[0]}"/><stop offset=".55" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient></defs>`
  if (o.glow) s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R + 7)}" fill="${c[0]}" opacity=".55"/>`
  s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="url(#${id})" stroke="${INK}" stroke-width="${f(Math.max(1.6, R * 0.12))}" ${o.dim ? 'opacity=".38"' : ''}/>`
  if (!o.dim) {
    s += `<path d="M${f(x - R * 0.62)} ${f(y - R * 0.12)}a${f(R * 0.66)} ${f(R * 0.66)} 0 0 1 ${f(R * 0.6)}-${f(R * 0.56)}" stroke="#fff" stroke-width="${f(R * 0.2)}" fill="none" stroke-linecap="round" opacity=".85"/>`
    s += `<circle cx="${f(x + R * 0.42)}" cy="${f(y + R * 0.42)}" r="${f(R * 0.09)}" fill="#fff" opacity=".6"/>`
    s += mark(k, x + R * 0.04, y + R * 0.06, R * 1.05)
  }
  return s
}
export function iceSvg(x: number, y: number, r: number): string {
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 1)}" fill="#E8FAFF" fill-opacity=".62" stroke="#fff" stroke-width="${f(r * 0.14)}"/><path d="M${f(x - r * 0.55)} ${f(y - r * 0.2)}l${f(r * 0.32)} ${f(r * 0.16)}l-${f(r * 0.08)} ${f(r * 0.3)}M${f(x + r * 0.15)} ${f(y + r * 0.5)}l${f(r * 0.28)}-${f(r * 0.32)}" stroke="#7FD4F5" stroke-width="${f(r * 0.12)}" fill="none" stroke-linecap="round"/><path d="M${f(x + r * 0.3)} ${f(y - r * 0.55)}l${f(r * 0.08)} ${f(r * 0.16)}l${f(r * 0.16)} ${f(r * 0.04)}l-${f(r * 0.16)} ${f(r * 0.06)}l-${f(r * 0.08)} ${f(r * 0.16)}l-${f(r * 0.06)}-${f(r * 0.16)}l-${f(r * 0.16)}-${f(r * 0.06)}l${f(r * 0.16)}-${f(r * 0.04)}z" fill="#fff"/>`
}
export function urchinSvg(x: number, y: number, R: number): string {
  let s = ''
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI * 2) / 14
    s += `<path d="M${f(x + Math.cos(a - 0.18) * R * 0.7)} ${f(y + Math.sin(a - 0.18) * R * 0.7)}L${f(x + Math.cos(a) * R * 1.12)} ${f(y + Math.sin(a) * R * 1.12)}L${f(x + Math.cos(a + 0.18) * R * 0.7)} ${f(y + Math.sin(a + 0.18) * R * 0.7)}z" fill="#3A1A5C" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
  }
  const id = uid()
  return (
    s +
    `<defs><radialGradient id="${id}" cx="38%" cy="32%"><stop offset="0" stop-color="#B784FF"/><stop offset="1" stop-color="#4B1F86"/></radialGradient></defs><circle cx="${f(x)}" cy="${f(y)}" r="${f(R * 0.78)}" fill="url(#${id})" stroke="${INK}" stroke-width="${f(R * 0.12)}"/><circle cx="${f(x - R * 0.25)}" cy="${f(y - R * 0.05)}" r="${f(R * 0.15)}" fill="#fff"/><circle cx="${f(x + R * 0.25)}" cy="${f(y - R * 0.05)}" r="${f(R * 0.15)}" fill="#fff"/><circle cx="${f(x - R * 0.22)}" cy="${f(y - R * 0.02)}" r="${f(R * 0.075)}" fill="${INK}"/><circle cx="${f(x + R * 0.28)}" cy="${f(y - R * 0.02)}" r="${f(R * 0.075)}" fill="${INK}"/><path d="M${f(x - R * 0.18)} ${f(y + R * 0.28)}q${f(R * 0.18)} ${f(R * 0.14)} ${f(R * 0.36)} 0" stroke="${INK}" stroke-width="${f(R * 0.09)}" fill="none" stroke-linecap="round"/>`
  )
}
export function clamSvg(x: number, y: number, R: number): string {
  const id = uid()
  let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE3EC"/><stop offset="1" stop-color="#F59AB6"/></linearGradient></defs>`
  s += `<path d="M${f(x - R)} ${f(y + R * 0.2)}Q${f(x - R)} ${f(y - R * 0.95)} ${f(x)} ${f(y - R * 0.95)}Q${f(x + R)} ${f(y - R * 0.95)} ${f(x + R)} ${f(y + R * 0.2)}Q${f(x)} ${f(y + R * 0.5)} ${f(x - R)} ${f(y + R * 0.2)}z" fill="url(#${id})" stroke="${INK}" stroke-width="${f(R * 0.12)}" stroke-linejoin="round"/>`
  for (let i = -2; i <= 2; i++) s += `<path d="M${f(x)} ${f(y + R * 0.25)}L${f(x + i * R * 0.38)} ${f(y - R * 0.78)}" stroke="#E06D92" stroke-width="${f(R * 0.09)}" stroke-linecap="round"/>`
  s += `<path d="M${f(x - R)} ${f(y + R * 0.2)}Q${f(x)} ${f(y + R * 1.15)} ${f(x + R)} ${f(y + R * 0.2)}Q${f(x)} ${f(y + R * 0.5)} ${f(x - R)} ${f(y + R * 0.2)}z" fill="#F7A9C1" stroke="${INK}" stroke-width="${f(R * 0.12)}" stroke-linejoin="round"/>`
  s += `<text x="${f(x)}" y="${f(y + R * 0.08)}" text-anchor="middle" font-size="${f(R * 0.8)}" font-weight="900" fill="${INK}" font-family="sans-serif">?</text>`
  return s
}
export function inkSvg(x: number, y: number, R: number): string {
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="#1B0A26" stroke="#000" stroke-width="${f(R * 0.12)}"/><circle cx="${f(x - R * 0.5)}" cy="${f(y - R * 0.55)}" r="${f(R * 0.28)}" fill="#1B0A26" stroke="#000" stroke-width="2"/><circle cx="${f(x + R * 0.62)}" cy="${f(y - R * 0.35)}" r="${f(R * 0.2)}" fill="#1B0A26" stroke="#000" stroke-width="2"/><path d="M${f(x - R * 0.55)} ${f(y - R * 0.2)}a${f(R * 0.6)} ${f(R * 0.6)} 0 0 1 ${f(R * 0.45)}-${f(R * 0.4)}" stroke="#7A4C99" stroke-width="${f(R * 0.14)}" fill="none" stroke-linecap="round"/>`
}
export function rainbowSvg(x: number, y: number, R: number): string {
  const id = uid()
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF4D63"/><stop offset=".25" stop-color="#FFC21E"/><stop offset=".5" stop-color="#2DCF73"/><stop offset=".75" stop-color="#2F8EF5"/><stop offset="1" stop-color="#9A63FF"/></linearGradient></defs><circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="url(#${id})" stroke="${INK}" stroke-width="${f(Math.max(1.6, R * 0.12))}"/><path d="M${f(x - R * 0.62)} ${f(y - R * 0.12)}a${f(R * 0.66)} ${f(R * 0.66)} 0 0 1 ${f(R * 0.6)}-${f(R * 0.56)}" stroke="#fff" stroke-width="${f(R * 0.2)}" fill="none" stroke-linecap="round" opacity=".9"/><path d="M${f(x)} ${f(y - R * 0.36)}l${f(R * 0.1)} ${f(R * 0.24)}l${f(R * 0.26)} ${f(R * 0.03)}l-${f(R * 0.2)} ${f(R * 0.17)}l${f(R * 0.07)} ${f(R * 0.26)}l-${f(R * 0.23)}-${f(R * 0.14)}l-${f(R * 0.23)} ${f(R * 0.14)}l${f(R * 0.07)}-${f(R * 0.26)}l-${f(R * 0.2)}-${f(R * 0.17)}l${f(R * 0.26)}-${f(R * 0.03)}z" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`
}
export function star5(x: number, y: number, R: number, fill: string, sw = 2.6): string {
  let p = ''
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? R * 0.45 : R
    p += (i ? 'L' : 'M') + f(x + Math.cos(a) * rr) + ' ' + f(y + Math.sin(a) * rr)
  }
  return `<path d="${p}z" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`
}
export const svg = (w: number, h: number, inner: string, cls = '') => `<svg ${cls ? `class="${cls}" ` : ''}width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`
export const starIcon = (on: boolean, size = 22) => svg(24, 24, star5(12, 12.5, 10.5, on ? '#FFC93C' : '#9DB7CC', 2)).replace('width="24" height="24"', `width="${size}" height="${size}"`)
export const starsRow = (n: number, size = 20) => [0, 1, 2].map((i) => starIcon(i < n, size)).join('')
export function swatch(k: number, size = 30): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${bubbleSvg(k, 20, 20, 17)}</svg>`
}

/* ------------------------------------------------------------ 까꿍이 (puffer) */
export type Mood = 'happy' | 'wow' | 'sad' | 'wink'
export function puffer(size: number, mood: Mood = 'happy'): string {
  const s = size
  const c = s / 2
  let spikes = ''
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16
    const r1 = s * 0.36
    const r2 = s * 0.47
    spikes += `<path d="M${f(c + Math.cos(a - 0.13) * r1)} ${f(c + Math.sin(a - 0.13) * r1)}L${f(c + Math.cos(a) * r2)} ${f(c + Math.sin(a) * r2)}L${f(c + Math.cos(a + 0.13) * r1)} ${f(c + Math.sin(a + 0.13) * r1)}z" fill="#FFB21E" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`
  }
  const mouth =
    mood === 'wow'
      ? `<ellipse cx="${f(c)}" cy="${f(c + s * 0.15)}" rx="${f(s * 0.06)}" ry="${f(s * 0.08)}" fill="#B8173A" stroke="${INK}" stroke-width="2.2"/>`
      : mood === 'sad'
        ? `<path d="M${f(c - s * 0.09)} ${f(c + s * 0.18)}q${f(s * 0.09)}-${f(s * 0.08)} ${f(s * 0.18)} 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`
        : `<path d="M${f(c - s * 0.1)} ${f(c + s * 0.11)}q${f(s * 0.1)} ${f(s * 0.12)} ${f(s * 0.2)} 0" fill="#B8173A" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`
  const rightEye =
    mood === 'wink'
      ? `<path d="M${f(c + s * 0.05)} ${f(c - s * 0.04)}q${f(s * 0.08)}-${f(s * 0.07)} ${f(s * 0.16)} 0" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`
      : `<circle cx="${f(c + s * 0.13)}" cy="${f(c - s * 0.05)}" r="${f(s * 0.1)}" fill="#fff" stroke="${INK}" stroke-width="2.2"/><circle cx="${f(c + s * 0.15)}" cy="${f(c - s * 0.03)}" r="${f(s * 0.05)}" fill="${INK}"/><circle cx="${f(c + s * 0.165)}" cy="${f(c - s * 0.05)}" r="${f(s * 0.018)}" fill="#fff"/>`
  const brow = mood === 'sad' ? `<path d="M${f(c - s * 0.22)} ${f(c - s * 0.2)}l${f(s * 0.12)} ${f(s * 0.04)}M${f(c + s * 0.22)} ${f(c - s * 0.2)}l-${f(s * 0.12)} ${f(s * 0.04)}" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` : ''
  return `<svg class="puffer" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true">${spikes}
  <path d="M${f(c + s * 0.33)} ${f(c + s * 0.02)}l${f(s * 0.16)}-${f(s * 0.12)}v${f(s * 0.26)}z" fill="#FF8F3C" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="${f(c)}" cy="${f(c)}" r="${f(s * 0.37)}" fill="#FFD84D" stroke="${INK}" stroke-width="2.8"/>
  <ellipse cx="${f(c)}" cy="${f(c + s * 0.16)}" rx="${f(s * 0.25)}" ry="${f(s * 0.16)}" fill="#FFF3C4"/>
  <path d="M${f(c - s * 0.26)} ${f(c - s * 0.14)}a${f(s * 0.3)} ${f(s * 0.3)} 0 0 1 ${f(s * 0.22)}-${f(s * 0.17)}" stroke="#fff" stroke-width="${f(s * 0.05)}" fill="none" stroke-linecap="round"/>
  <circle cx="${f(c - s * 0.13)}" cy="${f(c - s * 0.05)}" r="${f(s * 0.1)}" fill="#fff" stroke="${INK}" stroke-width="2.2"/><circle cx="${f(c - s * 0.11)}" cy="${f(c - s * 0.03)}" r="${f(s * 0.05)}" fill="${INK}"/><circle cx="${f(c - s * 0.095)}" cy="${f(c - s * 0.05)}" r="${f(s * 0.018)}" fill="#fff"/>
  ${rightEye}${brow}
  <ellipse cx="${f(c - s * 0.25)}" cy="${f(c + s * 0.07)}" rx="${f(s * 0.05)}" ry="${f(s * 0.03)}" fill="#FF8FA6" opacity=".8"/><ellipse cx="${f(c + s * 0.25)}" cy="${f(c + s * 0.07)}" rx="${f(s * 0.05)}" ry="${f(s * 0.03)}" fill="#FF8FA6" opacity=".8"/>
  ${mouth}
  <path d="M${f(c - s * 0.36)} ${f(c + s * 0.1)}q-${f(s * 0.1)} ${f(s * 0.02)}-${f(s * 0.1)} ${f(s * 0.12)}q${f(s * 0.08)} ${f(s * 0.02)} ${f(s * 0.14)}-${f(s * 0.06)}z" fill="#FF8F3C" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  </svg>`
}

/* ------------------------------------------------------------ fish holding a flag */
export function fishFlag(k: number, w = 74, h = 50): string {
  const c = COL[k] || COL[0]
  return `<svg width="${w}" height="${h}" viewBox="0 0 74 50" aria-hidden="true"><path d="M8 33c6-14 30-16 40 0c-10 16-34 14-40 0z" fill="#FF8F3C" stroke="${INK}" stroke-width="2.4"/><path d="M46 33l12-10v20z" fill="#FF6A3C" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="18" cy="30" r="5" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="17" cy="30" r="2.4" fill="${INK}"/><path d="M28 22v-19" stroke="${INK}" stroke-width="2.4"/><path d="M28 3h30l-6 7l6 7h-30z" fill="${c[1]}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>${mark(k, 41, 10.5, 15)}<path d="M14 39q4 3 8 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`
}

/* ------------------------------------------------------------ octopus king */
export function octopus(w: number, h: number, mood: 'angry' | 'hit' | 'beaten' | 'smug' | 'surprised' | 'worried' = 'angry'): string {
  const x = 179
  const y = 82
  let t = ''
  for (let i = 0; i < 8; i++) {
    const sx = x - 70 + i * 20
    const dir = i % 2 ? 1 : -1
    t += `<path d="M${sx} ${y + 30}q${dir * 18} 40 ${dir * -6} 70q-6 8 4 10" stroke="${INK}" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M${sx} ${y + 30}q${dir * 18} 40 ${dir * -6} 70q-6 8 4 10" stroke="#B66CFF" stroke-width="13" fill="none" stroke-linecap="round"/>`
  }
  t += `<ellipse cx="${x}" cy="${y}" rx="84" ry="66" fill="#B66CFF" stroke="${INK}" stroke-width="4"/><ellipse cx="${x - 30}" cy="${y - 30}" rx="22" ry="12" fill="#fff" opacity=".45" transform="rotate(-25 ${x - 30} ${y - 30})"/>`
  t += `<path class="crown" d="M${x - 60} ${y - 60}l-6-20l18 10l10-22l10 22l12-24l10 24l12-22l10 22l18-10l-6 20z" fill="#FFC93C" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`
  if (mood === 'beaten') {
    t += `<path d="M${x - 42} ${y - 6}l22 20M${x - 20} ${y - 6}l-22 20M${x + 20} ${y - 6}l22 20M${x + 42} ${y - 6}l-22 20" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><ellipse cx="${x}" cy="${y + 40}" rx="12" ry="9" fill="#5B1F86" stroke="${INK}" stroke-width="3"/>`
  } else {
    t += `<circle cx="${x - 30}" cy="${y + 4}" r="17" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="${x + 30}" cy="${y + 4}" r="17" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="${x - 26}" cy="${y + 8}" r="8" fill="${INK}"/><circle cx="${x + 26}" cy="${y + 8}" r="8" fill="${INK}"/>`
    if (mood === 'smug') t += `<path d="M155 116q21 25 48 -4" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    else if (mood === 'surprised') t += `<ellipse cx="179" cy="122" rx="10" ry="12" fill="${INK}"/><path d="M132 59q13-13 28-4M198 55q15-9 28 4" stroke="${INK}" stroke-width="5" fill="none"/>`
    else if (mood === 'worried') t += `<path d="M129 67l31-16M229 67l-31-16M157 128q22-26 44 0" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M241 57q-21 26 0 27q20-1 0-27" fill="#91faff" stroke="${INK}" stroke-width="3"/>`
    else t += `<path d="M${x - 50} ${y - 18}l30 10M${x + 50} ${y - 18}l-30 10" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M${x - 14} ${y + 40}q14-10 28 0" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`
  }
  t += `<circle cx="${x - 58}" cy="${y + 26}" r="7" fill="#FF8FD0" opacity=".7"/><circle cx="${x + 58}" cy="${y + 26}" r="7" fill="#FF8FD0" opacity=".7"/>`
  if (mood === 'hit') t += `<g stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M${x + 64} ${y - 40}l14-12M${x + 80} ${y - 20}l18 0M${x + 70} ${y - 60}l4-16"/></g>`
  return `<svg class="octo" width="${w}" height="${h}" viewBox="0 -20 358 198" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${t}</svg>`
}

/* ------------------------------------------------------------ treasure chest */
export function chest(w: number, h: number, pearls: number | null): string {
  const x = 179
  let t = `<ellipse cx="${x}" cy="186" rx="120" ry="12" fill="rgba(0,0,0,.25)"/>`
  if (pearls !== null) {
    t += `<path d="M${x - 60} 60Q${x} 0 ${x + 60} 60" fill="rgba(255,240,160,.5)"/>`
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.9 + (i * Math.PI * 0.8) / 6
      t += `<path d="M${x} 100L${f(x + Math.cos(a) * 170)} ${f(100 + Math.sin(a) * 170)}" stroke="rgba(255,240,170,.55)" stroke-width="10" stroke-linecap="round"/>`
    }
  }
  const open = pearls !== null
  t += open
    ? `<path d="M${x - 80} 60q80-70 160 0v18h-160z" fill="#B3672E" stroke="${INK}" stroke-width="4" stroke-linejoin="round" transform="rotate(-14 ${x - 80} 78)"/>`
    : `<path d="M${x - 82} 96q82-60 164 0z" fill="#B3672E" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`
  t += `<rect x="${x - 82}" y="96" width="164" height="86" rx="12" fill="#C8783A" stroke="${INK}" stroke-width="4"/><rect x="${x - 82}" y="96" width="164" height="22" fill="#A85E26" stroke="${INK}" stroke-width="4"/><rect x="${x - 14}" y="110" width="28" height="34" rx="6" fill="#FFC93C" stroke="${INK}" stroke-width="3"/><path d="M${x - 82} 150h164" stroke="#FFC93C" stroke-width="6"/>`
  if (open) {
    const ps: [number, number, number][] = [[x - 50, 88, 12], [x - 20, 70, 14], [x + 12, 80, 13], [x + 44, 66, 12], [x + 64, 92, 10], [x - 70, 60, 9], [x + 2, 46, 11], [x + 90, 50, 9], [x - 96, 80, 8]]
    ps.forEach(([px, py, r], i) => {
      const id = uid()
      t += `<g class="pearl" style="animation-delay:${0.15 + i * 0.06}s"><defs><radialGradient id="${id}" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#F7E6D0"/><stop offset="1" stop-color="#D2B48C"/></radialGradient></defs><circle cx="${px}" cy="${py}" r="${r}" fill="url(#${id})" stroke="${INK}" stroke-width="2.4"/></g>`
    })
    if (pearls > 0) t += `<text x="${x + 104}" y="128" font-size="28" font-weight="900" fill="#fff" stroke="${INK}" stroke-width="6" paint-order="stroke" font-family="sans-serif">+${pearls}</text>`
  }
  return `<svg class="chest" width="${w}" height="${h}" viewBox="0 0 358 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${t}</svg>`
}

/* ------------------------------------------------------------ booster icons */
export function boosterIcon(id: string, size = 52): string {
  const s = size
  if (id === 'rainbow') return `<svg width="${s}" height="${s}" viewBox="0 0 52 52" aria-hidden="true">${rainbowSvg(26, 26, 19)}</svg>`
  if (id === 'shuffle')
    return `<svg width="${s}" height="${s}" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="20" fill="#9FE6FF" stroke="${INK}" stroke-width="2.6"/><path d="M15 20h8l8 12h6M15 32h8l8-12h6M33 16l4 4-4 4M33 28l4 4-4 4" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  return `<svg width="${s}" height="${s}" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="20" fill="#8BF5A0" stroke="${INK}" stroke-width="2.6"/><text x="26" y="33" text-anchor="middle" font-size="20" font-weight="900" fill="${INK}" font-family="sans-serif">+3</text></svg>`
}
export function pearlIcon(size = 24): string {
  const id = uid()
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="${id}" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#F7E6D0"/><stop offset="1" stop-color="#D2B48C"/></radialGradient></defs><circle cx="12" cy="12" r="9.5" fill="url(#${id})" stroke="${INK}" stroke-width="2"/></svg>`
}
export function tank(frac: number, label: string): string {
  const w = Math.max(0, Math.min(1, frac)) * 50
  const col = frac < 0.2 ? '#FF5A6B' : frac < 0.4 ? '#FFC93C' : '#3FB4F2'
  return `<svg width="66" height="30" viewBox="0 0 66 30" aria-hidden="true"><rect x="2" y="5" width="56" height="20" rx="10" fill="#E2F7FF" stroke="${INK}" stroke-width="2.6"/><rect x="5" y="8" width="${f(w)}" height="14" rx="7" fill="${col}"/><rect x="58" y="10" width="6" height="10" rx="2" fill="#9DB7CC" stroke="${INK}" stroke-width="2"/><text x="30" y="20" text-anchor="middle" font-size="12.5" font-weight="900" fill="${INK}" font-family="sans-serif">${label}</text></svg>`
}

/* ------------------------------------------------------------ decorative sea */
function seaweed(x: number, base: number, h: number, col: string) {
  const d = `M${x} ${base}C${x - 14} ${base - h * 0.3} ${x + 14} ${base - h * 0.55} ${x - 6} ${base - h}`
  return `<path d="${d}" stroke="${INK}" stroke-width="13" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${col}" stroke-width="8" fill="none" stroke-linecap="round"/>`
}
function coral(x: number, y: number, s: number, col: string) {
  const d = 'M0 0v-40M0 -22l-16-14v-14M0 -30l14-10v-12M-16 -36l-8-6M14 -40l9 -8'
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${d}" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${col}" stroke-width="7" fill="none" stroke-linecap="round"/></g>`
}
/** sea floor (sand + seaweed + coral) as a bottom-anchored strip */
export function seaFloor(sand = '#F5D79B'): string {
  return `<svg class="floor" viewBox="0 0 390 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    ${seaweed(30, 150, 120, '#2DCF73')}${seaweed(52, 150, 84, '#57E08E')}${seaweed(362, 150, 136, '#2DCF73')}${coral(318, 146, 1.1, '#FF6F7D')}${coral(96, 150, 0.85, '#FF9E5A')}
    <path d="M0 96Q100 72 200 90T390 82V150H0z" fill="${sand}" stroke="${INK}" stroke-width="3"/>
    <circle cx="60" cy="122" r="4" fill="#E2BC72"/><circle cx="300" cy="132" r="5" fill="#E2BC72"/><circle cx="210" cy="114" r="3" fill="#E2BC72"/></svg>`
}
