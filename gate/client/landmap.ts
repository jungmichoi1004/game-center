// v41 이 땅 지도: 큰길·오솔길 수십 갈래·곳 이름·건물·동굴·연못, 찾은 보물, 나와 길벗 자리.
// 「전체」(땅 전체 500m) ↔ 「가까이」(내 둘레 160m). 큰길에서 먼 곳을 헤매도 길을 찾을 수 있게.
import type { Land } from './land'
import type { Treasures } from './treasure'
import { toWorld } from './track'

export interface MapInput {
  land: Land; tr: Treasures; marks?: { X: number; Z: number; t: string }[]; me: { X: number; Z: number; H: number }; inRoom: string | null
  people: { name: string; d: number; x: number; bond: boolean }[]; roadD: [number, number]
  /** v45 다녀온 길 [X,Z,X,Z…] · 길 안내 중인 길 · 목적지 */
  trail?: number[]; route?: { X: number; Z: number }[]; dest?: { X: number; Z: number; name: string } | null
}
let view = { cx: 0, cz: 0, k: 1, Wp: 1, Hp: 1 }
/** v45 지도 위 한 점(px) → 땅 좌표 */
export function mapToWorld(px: number, py: number) { return { X: view.cx + (px - view.Wp / 2) / view.k, Z: view.cz + (py - view.Hp / 2) / view.k } }
export function mapScale() { return view.k }
let near = false
export function drawLandMap(cv: HTMLCanvasElement, m: MapInput) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const Wp = cv.clientWidth || 340, Hp = cv.clientHeight || 340
  cv.width = Wp * dpr; cv.height = Hp * dpr
  const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const L = m.land
  const span = near ? 160 : L.size, cx = near ? m.me.X : L.x0 + L.size / 2, cz = near ? m.me.Z : L.z0 + L.size / 2
  const k = Math.min(Wp, Hp) / span
  const P = (X: number, Z: number) => [Wp / 2 + (X - cx) * k, Hp / 2 + (Z - cz) * k] as const
  view = { cx, cz, k, Wp, Hp }
  // 바탕(풀밭)
  g.fillStyle = '#cfe0b0'; g.fillRect(0, 0, Wp, Hp)
  const [x0, y0] = P(L.x0, L.z0); g.fillStyle = '#bcd79a'; g.fillRect(x0, y0, L.size * k, L.size * k)
  // 곳 마당
  for (const p of L.pois) { const [x, y] = P(p.X, p.Z); g.fillStyle = p.kind === 'field' ? '#e9e09a' : p.kind === 'grove' ? '#9fc486' : '#dccfae'; g.beginPath(); g.arc(x, y, Math.max(3, p.r * k), 0, 7); g.fill() }
  // 연못
  g.fillStyle = '#7fb9d8'; for (const p of L.ponds) { const [x, y] = P(p.X, p.Z); g.beginPath(); g.arc(x, y, Math.max(2, p.r * k), 0, 7); g.fill() }
  // 오솔길
  g.lineCap = 'round'; g.lineJoin = 'round'
  for (const pa of L.paths) {
    g.strokeStyle = pa.kind === 'road' ? '#b58d5c' : '#a98257'; g.lineWidth = Math.max(1.2, pa.w * k)
    g.beginPath(); pa.pts.forEach((q, i) => { const [x, y] = P(q.X, q.Z); if (i) g.lineTo(x, y); else g.moveTo(x, y) }); g.stroke()
  }
  // 큰길
  g.strokeStyle = '#8a5a2b'; g.lineWidth = Math.max(2.5, 4.4 * k); g.beginPath()
  for (let d = m.roadD[0], i = 0; d <= m.roadD[1]; d += 2, i++) { const w = toWorld(d, 0); const [x, y] = P(w.X, w.Z); if (i) g.lineTo(x, y); else g.moveTo(x, y) }
  g.stroke()
  // 건물(동굴은 회색 바위)
  for (const b of L.blds) {
    const [x, y] = P(b.X, b.Z); g.save(); g.translate(x, y); g.rotate(b.rot)
    g.fillStyle = b.kind === 'cave' ? '#7d7a86' : b.kind === 'pagoda' ? '#9a9a9a' : b.enter ? '#7a4632' : '#9b6a50'
    g.fillRect(-b.w * k / 2, -b.dp * k / 2, Math.max(2, b.w * k), Math.max(2, b.dp * k))
    if (b.enter) { g.fillStyle = '#ffd66b'; g.fillRect(-0.8 * k, b.dp * k / 2 - 1, Math.max(2, 1.6 * k), 2) }   // 문
    g.restore()
  }
  // v45 다녀온 길(빨간 점선, 12m 넘게 끊긴 곳은 잇지 않음)
  if (m.trail && m.trail.length >= 4) {
    g.strokeStyle = 'rgba(226,70,50,.75)'; g.lineWidth = Math.max(2, 1.6 * k); g.setLineDash([4, 3]); g.beginPath()
    for (let i = 0; i < m.trail.length; i += 2) {
      const [x, y] = P(m.trail[i], m.trail[i + 1])
      if (i && Math.hypot(m.trail[i] - m.trail[i - 2], m.trail[i + 1] - m.trail[i - 1]) < 12) g.lineTo(x, y); else g.moveTo(x, y)
    }
    g.stroke(); g.setLineDash([])
  }
  // v45 길 안내 중인 길(노란 줄)과 목적지 깃발
  if (m.route && m.route.length > 1) {
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 6; g.beginPath(); m.route.forEach((q, i) => { const [x, y] = P(q.X, q.Z); if (i) g.lineTo(x, y); else g.moveTo(x, y) }); g.stroke()
    g.strokeStyle = '#f2b400'; g.lineWidth = 3.5; g.stroke()
  }
  if (m.dest) { const [x, y] = P(m.dest.X, m.dest.Z); g.font = '700 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🚩', x + 5, y + 2) }
  // 보물: 찾은 것은 ✓, 황금 상자는 지도 조각을 다 모으면 ★
  g.textAlign = 'center'; g.textBaseline = 'middle'
  for (const t of m.tr.list) {
    const [x, y] = P(t.X, t.Z)
    if (t.found) { g.fillStyle = '#2f7a3a'; g.font = '700 11px sans-serif'; g.fillText('✓', x, y) }
    else if (t.kind === 'gold' && m.tr.goldOpen) { g.fillStyle = '#e0a400'; g.font = '700 18px sans-serif'; g.fillText('★', x, y) }
  }
  // 마을 사람의 부탁(!) · 찾는 물건(?) · 귀한 손님(♪)
  for (const q of m.marks ?? []) {
    const [x, y] = P(q.X, q.Z)
    g.fillStyle = q.t === '?' ? '#7a3fc4' : q.t === '♪' ? '#d0478a' : '#d96b00'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill()
    g.fillStyle = '#fff'; g.font = '700 11px sans-serif'; g.fillText(q.t, x, y + 0.5)
  }
  // 곳 이름
  g.font = `600 ${near ? 12 : 10}px sans-serif`
  for (const p of L.pois) {
    const [x, y] = P(p.X, p.Z); if (x < -40 || y < -10 || x > Wp + 40 || y > Hp + 10) continue
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(p.name, x, y - Math.max(6, p.r * k) - 4)
    g.fillStyle = '#3d2c1c'; g.fillText(p.name, x, y - Math.max(6, p.r * k) - 4)
  }
  if (near) for (const b of L.blds) if (b.enter && b.name) {
    const [x, y] = P(b.X, b.Z); g.font = '500 10px sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.8)'; g.strokeText(b.name, x, y + 9); g.fillStyle = '#5a3020'; g.fillText(b.name, x, y + 9)
  }
  // 길벗(인연은 분홍)
  for (const o of m.people) {
    const w = toWorld(o.d, o.x), [x, y] = P(w.X, w.Z)
    g.fillStyle = o.bond ? '#ff7fa8' : '#4a7fd0'; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill()
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke()
    if (o.bond || near) { g.font = '600 10px sans-serif'; g.fillStyle = '#1d2a44'; g.fillText(o.name, x, y - 10) }
  }
  // 나(바라보는 쪽 화살표)
  const [mx, my] = P(m.me.X, m.me.Z)
  g.save(); g.translate(mx, my); g.rotate(m.me.H)
  g.fillStyle = '#e8432f'; g.strokeStyle = '#fff'; g.lineWidth = 2
  g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke()
  g.restore()
}
export function toggleNear() { near = !near; return near }
