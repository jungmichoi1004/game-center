// v32 나만의 정원(원본 지시서 §44): 여행에서 얻은 것으로 꾸미는 작은 산사 마당(8×8 칸)
//  · 심을 것은 이 기기의 여정 기록으로 센다(여정마다 연꽃, 지난 세계마다 나무, 숨은 곳·여정으로 등불, 배운 가르침마다 가르침의 꽃잎 …)
//  · 오늘의 수행·인연의 선물로 꽃을 얻는다. 꽃은 인연에게 선물할 수 있다(하루 같은 인연에게 3번)
//  · 매일 오지 않아도 꽃이 시들거나 잃는 것은 없다
//  · 그림은 게임의 그림(나무·풀꽃·석등·정자·석탑·연꽃)을 그대로 쓴다. 놓은 자리는 서버(있으면)와 이 기기에 둔다
import { serverOn, api } from './net'
import { assetUrl } from './assets'
import atlas from './atlas.json'
import { learnedIds, teachingById } from './learnlog'
import { foundCount } from './places'
import { cachedBonds, demoGift, localMode, type Bond } from './bonds'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const GW = 8, GH = 8
export type GKind = 'lotus' | 'tree' | 'pine' | 'flower' | 'lantern' | 'pond' | 'pavilion' | 'pagoda' | 'petal' | 'stone' | 'bench' | 'bamboo'
export interface GItem { k: GKind; x: number; y: number; t?: string }
export const GINFO: Record<GKind, { name: string; how: string }> = {
  lotus: { name: '연꽃', how: '여정 하나를 마칠 때마다' },
  pond: { name: '작은 연못', how: '여정 세 번마다' },
  flower: { name: '꽃', how: '오늘의 수행·인연의 선물' },
  tree: { name: '벚나무', how: '지나온 세계마다' },
  pine: { name: '소나무', how: '여정 세 번마다' },
  bamboo: { name: '대나무', how: '여정 두 번마다' },
  lantern: { name: '석등', how: '숨겨진 곳을 찾을 때 · 여정 다섯 번마다' },
  stone: { name: '돌탑', how: '지혜 경주·기록 경주를 마칠 때마다' },
  bench: { name: '쉼돌', how: '인연을 맺을 때마다' },
  petal: { name: '가르침의 꽃잎', how: '가르침을 하나 배울 때마다' },
  pavilion: { name: '정자', how: '가르침 다섯 개를 배우면' },
  pagoda: { name: '석탑', how: '세 세계를 지나면' },
}
const ORDER: GKind[] = ['flower', 'lotus', 'pond', 'tree', 'pine', 'bamboo', 'lantern', 'stone', 'bench', 'petal', 'pagoda', 'pavilion']
const IKEY = 'gow.garden', BKEY = 'gow.garden.bag'
const loadJ = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d } catch { return d } }
const saveJ = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* */ } }

/** 여정 기록으로 센 「얻은 것」 */
export function earned(): Record<GKind, number> {
  const j = loadJ<{ w?: number }[]>('gow.journal', [])
  const worlds = new Set(j.map(e => e.w ?? 1)).size
  const races = loadJ<unknown[]>('gow.races', []).length + loadJ<unknown[]>('gow.records', []).length
  const learned = learnedIds().length
  const bag = loadJ<Partial<Record<GKind, number>>>(BKEY, {})
  const n = j.length
  const e: Record<GKind, number> = {
    lotus: n, pond: Math.floor(n / 3), flower: 0, tree: worlds, pine: Math.floor(n / 3), bamboo: Math.floor(n / 2),
    lantern: foundCount() + Math.floor(n / 5), stone: races, bench: cachedBonds().length, petal: learned,
    pavilion: learned >= 5 ? 1 : 0, pagoda: worlds >= 3 ? 1 : 0,
  }
  for (const k of ORDER) e[k] += bag[k] ?? 0
  return e
}
/** 주머니에 남은 것 = 얻은 것 − 놓은 것 */
export function inventory(items = loadItems()): Record<GKind, number> {
  const e = earned()
  for (const it of items) e[it.k] = (e[it.k] ?? 0) - 1
  return e
}
const loadItems = () => loadJ<GItem[]>(IKEY, [])
/** 꽃 등을 주머니에 더하기(오늘의 수행·받은 선물) / 빼기(선물 보냄) */
export function give(k: GKind, n = 1) { const b = loadJ<Partial<Record<GKind, number>>>(BKEY, {}); b[k] = (b[k] ?? 0) + n; saveJ(BKEY, b) }
export function take(k: GKind) { if (inventory()[k] <= 0) return false; give(k, -1); return true }

// ── 그리기: 마름모 칸(아이소메트릭) 위에 게임 그림 ──
type Src = { img: string; uv?: number[]; ar: number; h: number }
const A = atlas as unknown as Record<string, Record<string, number[] | number>>
const atl = (sheet: string, key: string, h: number): Src => { const u = A[sheet][key] as number[]; return { img: sheet, uv: u, ar: u[4], h } }
const single = (key: string, h: number): Src => ({ img: key, ar: A.single[key] as number, h })
const SPR: Partial<Record<GKind, Src | Src[]>> = {
  tree: atl('trees', 'tree_cherry', 2.6), pine: atl('trees', 'tree_pine', 2.8), lantern: single('lantern', 1.05), pavilion: single('pavilion', 1.9), pagoda: single('pagoda', 2.4),
  lotus: single('lotus', 0.42), stone: atl('props2', 'cairn', 0.9), bench: atl('props2', 'slab', 0.45),
  flower: [atl('smalls', 'azalea', 0.55), atl('smalls', 'whiteflower', 0.5), atl('smalls', 'violet', 0.45), atl('props2', 'f_aster', 0.5)],
}
const imgs = new Map<string, HTMLImageElement>()
function img(name: string, redraw: () => void) {
  let im = imgs.get(name)
  if (!im) { im = new Image(); im.src = assetUrl(`${name}.webp`); im.onload = redraw; imgs.set(name, im) }
  return im
}

export function drawGarden(cv: HTMLCanvasElement, items: GItem[], sel: { x: number; y: number } | null, redraw: () => void) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = cv.clientWidth || 340, H = Math.round(W * 0.86)
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = `${H}px` }
  const g = cv.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, W, H)
  const tw = W / (GW + 0.6), th = tw * 0.5, ox = W / 2, oy = H * 0.24
  const at = (x: number, y: number) => ({ X: ox + (x - y) * tw / 2, Y: oy + (x + y) * th / 2 })
  // 먼 산 · 담장
  const sky = g.createLinearGradient(0, 0, 0, oy + th)
  sky.addColorStop(0, '#e9e2cf'); sky.addColorStop(1, '#d8d2bb'); g.fillStyle = sky; g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(90,110,96,.22)'; g.beginPath(); g.moveTo(0, oy); for (let x = 0; x <= W; x += 12) g.lineTo(x, oy - 18 - Math.abs(Math.sin(x * 0.02 + 1)) * 26); g.lineTo(W, oy + 10); g.lineTo(0, oy + 10); g.fill()
  // 마당 바닥(마름모)
  const c0 = at(0, 0), c1 = at(GW, 0), c2 = at(GW, GH), c3 = at(0, GH)
  g.beginPath(); g.moveTo(c0.X, c0.Y - th / 2); g.lineTo(c1.X + tw / 2, c1.Y); g.lineTo(c2.X, c2.Y + th / 2); g.lineTo(c3.X - tw / 2, c3.Y); g.closePath()
  const gr = g.createLinearGradient(0, c0.Y, 0, c2.Y); gr.addColorStop(0, '#9fb07a'); gr.addColorStop(1, '#7d9260'); g.fillStyle = gr; g.fill()
  g.strokeStyle = 'rgba(80,60,40,.35)'; g.lineWidth = 3; g.stroke()
  // 칸 선(흐리게)
  g.strokeStyle = 'rgba(255,255,240,.13)'; g.lineWidth = 1
  for (let i = 0; i <= GW; i++) { const a = at(i - 0.5, -0.5), b = at(i - 0.5, GH - 0.5); g.beginPath(); g.moveTo(a.X, a.Y); g.lineTo(b.X, b.Y); g.stroke() }
  for (let j = 0; j <= GH; j++) { const a = at(-0.5, j - 0.5), b = at(GW - 0.5, j - 0.5); g.beginPath(); g.moveTo(a.X, a.Y); g.lineTo(b.X, b.Y); g.stroke() }
  if (sel) { const p = at(sel.x, sel.y); diamond(g, p.X, p.Y, tw, th); g.fillStyle = 'rgba(255,236,170,.45)'; g.fill() }
  // 연못을 먼저(바닥에)
  for (const it of items) if (it.k === 'pond') { const p = at(it.x, it.y); g.save(); g.beginPath(); g.ellipse(p.X, p.Y, tw * 0.46, th * 0.46, 0, 0, Math.PI * 2); const w = g.createRadialGradient(p.X - 4, p.Y - 3, 2, p.X, p.Y, tw * 0.5); w.addColorStop(0, '#9fd0d8'); w.addColorStop(1, '#4f8a99'); g.fillStyle = w; g.fill(); g.strokeStyle = '#6e6450'; g.lineWidth = 2; g.stroke(); g.restore() }
  // 뒤에서 앞으로
  const sorted = items.filter(i => i.k !== 'pond').sort((a, b) => (a.x + a.y) - (b.x + b.y) || a.x - b.x)
  for (const it of sorted) {
    const p = at(it.x, it.y)
    if (it.k === 'petal') { petal(g, p.X, p.Y - th * 0.3, tw * 0.26); continue }
    if (it.k === 'bamboo') { bamboo(g, p.X, p.Y, tw); continue }
    let s = SPR[it.k]; if (!s) continue
    if (Array.isArray(s)) s = s[(it.x * 3 + it.y * 5) % s.length]
    if (it.k === 'lotus') { g.beginPath(); g.ellipse(p.X, p.Y, tw * 0.32, th * 0.32, 0, 0, Math.PI * 2); g.fillStyle = '#5d95a1'; g.fill() }
    const im = img(s.img, redraw); if (!im.complete || !im.naturalWidth) continue
    const hpx = s.h * tw * 0.62, wpx = hpx * s.ar
    // 그림자
    g.beginPath(); g.ellipse(p.X, p.Y, Math.min(wpx * 0.42, tw * 0.45), th * 0.22, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(30,40,20,.22)'; g.fill()
    if (s.uv) { const [u0, v0, u1, v1] = s.uv, IW = im.naturalWidth, IH = im.naturalHeight; g.drawImage(im, u0 * IW, (1 - v1) * IH, (u1 - u0) * IW, (v1 - v0) * IH, p.X - wpx / 2, p.Y - hpx + th * 0.12, wpx, hpx) }
    else g.drawImage(im, p.X - wpx / 2, p.Y - hpx + th * 0.12, wpx, hpx)
  }
  return { tw, th, ox, oy }
}
function diamond(g: CanvasRenderingContext2D, x: number, y: number, tw: number, th: number) { g.beginPath(); g.moveTo(x, y - th / 2); g.lineTo(x + tw / 2, y); g.lineTo(x, y + th / 2); g.lineTo(x - tw / 2, y); g.closePath() }
function petal(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save(); g.translate(x, y)
  const glow = g.createRadialGradient(0, 0, 1, 0, 0, r * 1.8); glow.addColorStop(0, 'rgba(255,228,150,.7)'); glow.addColorStop(1, 'rgba(255,228,150,0)')
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, r * 1.8, 0, Math.PI * 2); g.fill()
  for (let i = 0; i < 5; i++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.ellipse(0, -r * 0.55, r * 0.3, r * 0.6, 0, 0, Math.PI * 2); g.fillStyle = i % 2 ? '#f6c9d6' : '#fbe1e8'; g.fill() }
  g.beginPath(); g.arc(0, 0, r * 0.22, 0, Math.PI * 2); g.fillStyle = '#e6b84f'; g.fill(); g.restore()
}
function bamboo(g: CanvasRenderingContext2D, x: number, y: number, tw: number) {
  for (let i = 0; i < 3; i++) {
    const bx = x + (i - 1) * tw * 0.12, h = tw * (1.3 + i * 0.25)
    g.strokeStyle = i % 2 ? '#5f8a4a' : '#79a35a'; g.lineWidth = tw * 0.06; g.beginPath(); g.moveTo(bx, y); g.lineTo(bx + 2, y - h); g.stroke()
    g.strokeStyle = 'rgba(40,60,30,.5)'; g.lineWidth = 1; for (let k = 1; k < 5; k++) { const yy = y - h * k / 5; g.beginPath(); g.moveTo(bx - 3, yy); g.lineTo(bx + 3, yy); g.stroke() }
    g.fillStyle = '#86b066'; for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(bx + 6, y - h + k * 9, 8, 2.5, -0.5, 0, Math.PI * 2); g.fill() }
  }
}
/** 화면 좌표 → 칸 */
function cellAt(px: number, py: number, m: { tw: number; th: number; ox: number; oy: number }) {
  const a = (px - m.ox) / (m.tw / 2), b = (py - m.oy) / (m.th / 2)
  const x = Math.round((a + b) / 2), y = Math.round((b - a) / 2)
  return x >= 0 && y >= 0 && x < GW && y < GH ? { x, y } : null
}

// ── 미리보기 인연의 정원(이 기기, 씨앗으로 만든 꼴) ──
function demoGarden(seed: number): GItem[] {
  let a = seed
  const r = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff }
  const out: GItem[] = [], used = new Set<string>()
  const put = (k: GKind) => { for (let i = 0; i < 20; i++) { const x = Math.floor(r() * GW), y = Math.floor(r() * GH); if (!used.has(`${x},${y}`)) { used.add(`${x},${y}`); out.push({ k, x, y }); return } } }
  ;(['pond', 'lotus', 'lotus', 'tree', 'pine', 'lantern', 'stone', 'flower', 'flower', 'flower', 'bamboo', 'petal'] as GKind[]).forEach(put)
  return out
}

export function setupGarden(o: { toast: (t: string, ms?: number) => void; chime: () => void; did: (k: string) => void }) {
  let items = loadItems()
  let pickK: GKind | null = null
  let sel: { x: number; y: number } | null = null
  let visit: { name: string; items: GItem[]; bond: Bond | null } | null = null
  let metrics = { tw: 1, th: 1, ox: 0, oy: 0 }
  let saveT = 0
  const cv = $<HTMLCanvasElement>('garden-cv')
  const redraw = () => { metrics = drawGarden(cv, visit ? visit.items : items, visit ? null : sel, redraw) }

  function persist() {
    saveJ(IKEY, items)
    if (!serverOn) return
    clearTimeout(saveT); saveT = window.setTimeout(() => void api('POST', '/garden', { items }), 800)
  }
  function paintBag() {
    const inv = inventory(items), ul = $('garden-bag'); ul.innerHTML = ''
    for (const k of ORDER) {
      const li = document.createElement('button'); li.className = 'gk' + (pickK === k ? ' on' : '') + (inv[k] > 0 ? '' : ' none')
      li.innerHTML = '<b></b><span></span><small></small>'
      li.querySelector('b')!.textContent = String(Math.max(0, inv[k]))
      li.querySelector('span')!.textContent = GINFO[k].name
      li.querySelector('small')!.textContent = GINFO[k].how
      li.addEventListener('click', () => { if (inv[k] <= 0) { o.toast(`${GINFO[k].name}: ${GINFO[k].how} 얻습니다`, 2600); return } pickK = pickK === k ? null : k; paint() })
      ul.appendChild(li)
    }
  }
  function paintHelp() {
    const n = items.length
    $('garden-msg').textContent = visit ? `${visit.name}의 정원 · 둘러보기만 할 수 있어요`
      : pickK ? `${GINFO[pickK].name}을 놓을 빈 자리를 누르세요` : n ? `놓은 것 ${n}개 · 놓은 것을 누르면 주머니로 거둡니다` : '아래 주머니에서 고른 뒤, 마당의 빈 자리를 누르세요'
  }
  function paint() {
    $('garden-title').textContent = visit ? `${visit.name}의 정원` : '나만의 정원'
    $('garden-bag-wrap').classList.toggle('hide', !!visit)
    $('btn-garden-gift').classList.toggle('hide', !visit?.bond)
    $('btn-garden-home').classList.toggle('hide', !visit)
    paintBag(); paintHelp(); redraw()
  }
  cv.addEventListener('click', e => {
    if (visit) return
    const r = cv.getBoundingClientRect()
    const c = cellAt(e.clientX - r.left, e.clientY - r.top, metrics); if (!c) return
    const at = items.findIndex(it => it.x === c.x && it.y === c.y)
    if (pickK) {
      if (at >= 0) { o.toast('이미 놓인 자리입니다 · 다른 빈 자리를 고르세요', 1800); return }
      if (inventory(items)[pickK] <= 0) { pickK = null; paint(); return }
      const t = pickK === 'petal' ? learnedIds().find(id => !items.some(i => i.t === id)) : undefined
      items.push({ k: pickK, x: c.x, y: c.y, ...(t ? { t } : {}) }); o.chime()
      if (pickK === 'petal' && t) o.toast(`가르침의 꽃잎 · 「${teachingById(t)?.title ?? ''}」`, 2600)
      o.did('garden')
      if (inventory(items)[pickK] <= 0) pickK = null
      sel = c; persist(); paint(); return
    }
    if (at >= 0) { const it = items[at]; items.splice(at, 1); persist(); o.toast(`${GINFO[it.k].name}을 주머니로 거두었습니다`, 1600); sel = null; paint() }
  })

  async function open() {
    visit = null; pickK = null; sel = null
    $('garden').classList.remove('hide')
    paint()
    if (!serverOn) return
    const r = await api('GET', '/garden')
    if (!r?.ok) return
    if (Array.isArray(r.items)) { items = r.items as GItem[]; saveJ(IKEY, items) } else if (items.length) persist()
    // 받은 선물(꽃)을 주머니에
    if (r.gifts?.length) {
      const c = await api('POST', '/garden/claim', {})
      if (c?.ok) { for (const k of c.claimed as string[]) give(k === 'lotus' ? 'lotus' : 'flower'); o.toast(`인연이 보낸 꽃 ${c.claimed.length}송이를 받았습니다 · 주머니에 넣었습니다`, 3200) }
    }
    paint()
  }
  async function visitBond(b: Bond) {
    $('garden').classList.remove('hide')
    if (b.demo || localMode()) visit = { name: b.name, items: demoGarden([...b.id].reduce((a, ch) => a + ch.charCodeAt(0), 7)), bond: b }
    else {
      visit = { name: b.name, items: [], bond: b }; paint()
      const r = await api('GET', `/garden/of/${encodeURIComponent(b.id)}`)
      if (r?.ok) visit = { name: r.name, items: r.items as GItem[], bond: b }
    }
    paint()
  }
  async function giftTo(b: Bond) {
    if (!take('flower')) { o.toast('주머니에 꽃이 없습니다 · 오늘의 수행을 마치면 꽃을 얻어요', 2800); return false }
    if (b.demo || localMode()) { demoGift(b.id); o.chime(); o.toast(`${b.name}에게 꽃 한 송이를 선물했습니다`, 2400); o.did('gift'); return true }
    const r = await api('POST', '/garden/gift', { bond: +b.id, kind: 'flower' })
    if (!r?.ok) { give('flower'); o.toast(r?.error === 'too_many' ? '같은 인연에게는 하루 세 번까지 선물할 수 있어요' : '선물을 보내지 못했습니다', 2600); return false }
    o.chime(); o.toast(`${b.name}에게 꽃 한 송이를 선물했습니다`, 2400); o.did('gift'); return true
  }
  $('btn-close-garden').addEventListener('click', () => $('garden').classList.add('hide'))
  $('btn-garden-home').addEventListener('click', () => void open())
  $('btn-garden-gift').addEventListener('click', () => { if (visit?.bond) void giftTo(visit.bond) })
  addEventListener('resize', () => { if (!$('garden').classList.contains('hide')) redraw() })
  ;(window as unknown as { __garden: unknown }).__garden = { take: (k: string) => take(k as GKind), give: (k: string) => give(k as GKind), get items() { return items }, inventory: () => inventory(items) }
  return { open, visitBond, giftTo }
}
