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
  /** v49 아라연잎찐빵을 찾았나(찾기 전에는 숨은 오솔길·가게가 지도에 없다) */
  ara?: boolean
}
let view = { cx: 0, cz: 0, k: 1, Wp: 1, Hp: 1 }
/** v45 지도 위 한 점(px) → 땅 좌표 */
export function mapToWorld(px: number, py: number) { return { X: view.cx + (px - view.Wp / 2) / view.k, Z: view.cz + (py - view.Hp / 2) / view.k } }
export function mapScale() { return view.k }
// v45.4 지도 안에서만 확대·이동(혜화 님 「확대하면 휴대폰 화면 전체가 커진다」): zoom 1 = 땅 전체, 8 = 약 60m
let zoom = 1, ccx: number | null = null, ccz: number | null = null
let near = false
/** 손가락으로 끈 만큼(px) 지도를 옮긴다 */
export function mapPan(dx: number, dy: number) { if (ccx == null || ccz == null) { ccx = view.cx; ccz = view.cz } ccx -= dx / view.k; ccz -= dy / view.k }
/** px 자리를 붙잡고 f 배 확대 */
export function mapZoom(f: number, px?: number, py?: number) {
  const nz = Math.max(1, Math.min(8, zoom * f)); if (nz === zoom) return
  const ax = px ?? view.Wp / 2, ay = py ?? view.Hp / 2, a = mapToWorld(ax, ay)
  const k2 = view.k * nz / zoom; zoom = nz
  ccx = a.X - (ax - view.Wp / 2) / k2; ccz = a.Z - (ay - view.Hp / 2) / k2
}
export function mapCenter(X: number, Z: number, z?: number) { ccx = X; ccz = Z; if (z) zoom = z }
export function mapZoomLevel() { return zoom }
export function drawLandMap(cv: HTMLCanvasElement, m: MapInput) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const Wp = cv.clientWidth || 340, Hp = cv.clientHeight || 340
  cv.width = Wp * dpr; cv.height = Hp * dpr
  const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const L = m.land
  const span = L.size / zoom, half = span / 2
  near = zoom >= 2.5
  // 땅 밖으로 너무 나가지 않게
  const cx = Math.max(L.x0 + half * 0.5, Math.min(L.x0 + L.size - half * 0.5, ccx ?? L.x0 + L.size / 2)), cz = Math.max(L.z0 + half * 0.5, Math.min(L.z0 + L.size - half * 0.5, ccz ?? L.z0 + L.size / 2))
  if (zoom === 1) { ccx = null; ccz = null } else if (ccx != null && ccz != null) { ccx = cx; ccz = cz }   // 끝까지 끌어도 되돌아올 때 헛도는 일 없게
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
  // v49.3 혜화 님 「지도에 아라연잎찐빵 위치는 명확해야 한다」: 처음부터 정확한 자리 + 이름 상자(지도 밖으로 안 나가게)
  if (L.ara) {
    const A = L.ara, [x, y] = P(A.X, A.Z), rr = Math.max(9, A.r * k)
    g.lineWidth = 2.5; g.strokeStyle = '#b0461c'; g.fillStyle = 'rgba(255,236,200,.92)'
    g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); g.stroke()
    drawBun(g, x, y + 1, Math.min(11, Math.max(7, rr * 0.55)))
    g.font = '800 12px sans-serif'
    const bw = g.measureText(A.name).width + 14, tx = Math.min(Wp - bw / 2 - 2, Math.max(bw / 2 + 2, x)), by = y + rr + 4
    g.fillStyle = '#b0461c'; g.beginPath(); g.roundRect(tx - bw / 2, by, bw, 19, 7); g.fill()
    g.fillStyle = '#fff'; g.fillText(A.name, tx, by + 10)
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
/** v45.4 플레이 중 작은 원형 지도: 내 둘레 70m, 내가 보는 쪽이 위. 목적지가 원 밖이면 테두리에 깃발 */
export function drawMiniMap(cv: HTMLCanvasElement, L: Land, me: { X: number; Z: number; H: number }, route: { X: number; Z: number }[] | null, dest: { X: number; Z: number } | null, roadD: [number, number]) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 88
  // v46.4 캔버스 기본 크기가 300×150 이라, 아이폰(dpr 2 → 300)에서는 가로만 맞고 세로가 150 그대로 남아 지도가 달걀처럼 위아래로 늘어났다 → 가로·세로 둘 다 본다
  if (cv.width !== W * dpr || cv.height !== W * dpr) { cv.width = W * dpr; cv.height = W * dpr }
  const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, W)
  const R = W / 2, k = R / 70
  g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.clip()
  g.fillStyle = 'rgba(196,218,160,.66)'; g.fillRect(0, 0, W, W)   // v47.8 혜화 님 「작은 지도 바탕을 어느 정도 투명하게」 · v47.9 「너무 비쳐 길이 안 보임 → 조금만 투명」
  g.translate(R, R); g.rotate(-me.H); g.scale(k, k); g.translate(-me.X, -me.Z)
  g.fillStyle = '#7fb9d8'; for (const p of L.ponds) { g.beginPath(); g.arc(p.X, p.Z, p.r, 0, 7); g.fill() }
  g.lineCap = g.lineJoin = 'round'
  // v47.9 혜화 님 「길 색이 바탕과 비슷해 잘 안 보인다」: 흰 테두리 + 진한 밤색 길(모래·풀 바탕 어디서나 또렷하게)
  const paths = () => { for (const pa of L.paths) { g.lineWidth = Math.max(pa.w, 2 / k) + lw; g.beginPath(); pa.pts.forEach((q, i) => i ? g.lineTo(q.X, q.Z) : g.moveTo(q.X, q.Z)); g.stroke() } }
  const road = () => { g.beginPath(); for (let d = roadD[0], i = 0; d <= roadD[1]; d += 2, i++) { const w = toWorld(d, 0); if (i) g.lineTo(w.X, w.Z); else g.moveTo(w.X, w.Z) } g.stroke() }
  let lw = 2.2 / k
  g.strokeStyle = 'rgba(255,252,240,.95)'; paths(); g.lineWidth = 4.4 + lw; road()
  lw = 0
  g.strokeStyle = '#6b3f16'; paths()
  g.strokeStyle = '#4a2a0c'; g.lineWidth = 4.4; road()
  for (const b of L.blds) { g.save(); g.translate(b.X, b.Z); g.rotate(b.rot); g.fillStyle = b.kind === 'cave' ? '#7d7a86' : '#8a5a40'; g.fillRect(-b.w / 2, -b.dp / 2, b.w, b.dp); g.restore() }
  if (route && route.length > 1) {
    // v46.5 혜화 님 「네비게이션에 방향 길표시」: 굵은 노란 길 + 진한 테두리 + 가는 쪽 꺾쇠(›)를 일정 간격으로
    const line = () => { g.beginPath(); route.forEach((q, i) => i ? g.lineTo(q.X, q.Z) : g.moveTo(q.X, q.Z)); g.stroke() }
    g.strokeStyle = 'rgba(90,50,0,.85)'; g.lineWidth = 8 / k; line()
    g.strokeStyle = '#ffd23a'; g.lineWidth = 5 / k; line()
    g.strokeStyle = '#5a3200'; g.lineWidth = 1.8 / k
    const step = 14 / k * 1.0; let acc = step * 0.6
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i], L = Math.hypot(b.X - a.X, b.Z - a.Z); if (L < 1e-3) continue
      const ux = (b.X - a.X) / L, uz = (b.Z - a.Z) / L, cs = 2.6 / k
      while (acc <= L) {
        const X = a.X + ux * acc, Z = a.Z + uz * acc
        g.beginPath(); g.moveTo(X - ux * cs - uz * cs, Z - uz * cs + ux * cs); g.lineTo(X, Z); g.lineTo(X - ux * cs + uz * cs, Z - uz * cs - ux * cs); g.stroke()
        acc += step
      }
      acc -= L
    }
  }
  g.restore()
  // v49.3 아라연잎찐빵: 작은 지도에도 늘 찐빵 표시 (멀면 테두리에)
  if (L.ara) {
    const dx = L.ara.X - me.X, dz = L.ara.Z - me.Z, c = Math.cos(-me.H), s = Math.sin(-me.H)
    let x = (dx * c - dz * s) * k, y = (dx * s + dz * c) * k
    const r = Math.hypot(x, y); if (r > R - 8) { x *= (R - 8) / r; y *= (R - 8) / r }
    drawBun(g, R + x, R + y, 6)
  }
  // 목적지: 안이면 깃발, 밖이면 테두리에
  if (dest) {
    const dx = dest.X - me.X, dz = dest.Z - me.Z, c = Math.cos(-me.H), s = Math.sin(-me.H)
    let x = (dx * c - dz * s) * k, y = (dx * s + dz * c) * k
    const r = Math.hypot(x, y); if (r > R - 9) { x *= (R - 9) / r; y *= (R - 9) / r }
    g.font = '700 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🚩', R + x + 3, R + y - 4)
  }
  // 나(가운데, 위를 봄)
  g.fillStyle = '#e8432f'; g.strokeStyle = '#fff'; g.lineWidth = 1.6
  g.beginPath(); g.moveTo(R, R - 7); g.lineTo(R + 5, R + 5); g.lineTo(R, R + 2); g.lineTo(R - 5, R + 5); g.closePath(); g.fill(); g.stroke()
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.stroke()
}

/** v49.4 혜화 님 「지도 표시가 만두 → 찐빵으로」: 둥글고 하얀 찐빵(아래는 평평, 위는 봉긋) + 김 두 줄 */
export function drawBun(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save()
  g.fillStyle = 'rgba(80,40,10,.28)'; g.beginPath(); g.ellipse(x, y + r * 0.62, r * 1.05, r * 0.28, 0, 0, 7); g.fill()
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.15)
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#fbf3e2'); gr.addColorStop(1, '#e2cfa8')
  g.fillStyle = gr; g.strokeStyle = '#a88452'; g.lineWidth = Math.max(1, r * 0.12)
  g.beginPath(); g.moveTo(x - r, y + r * 0.55)
  g.bezierCurveTo(x - r * 1.08, y - r * 0.55, x - r * 0.5, y - r * 0.95, x, y - r * 0.95)
  g.bezierCurveTo(x + r * 0.5, y - r * 0.95, x + r * 1.08, y - r * 0.55, x + r, y + r * 0.55)
  g.quadraticCurveTo(x, y + r * 0.78, x - r, y + r * 0.55); g.closePath(); g.fill(); g.stroke()
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.45, r * 0.22, r * 0.13, -0.5, 0, 7); g.fill()
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1, r * 0.13); g.lineCap = 'round'
  for (const dx of [-0.3, 0.3]) { g.beginPath(); g.moveTo(x + r * dx, y - r * 1.15); g.bezierCurveTo(x + r * (dx - 0.25), y - r * 1.45, x + r * (dx + 0.25), y - r * 1.6, x + r * dx, y - r * 1.95); g.stroke() }
  g.restore()
}
let bunUrl = ''
/** 목록에 쓰는 작은 찐빵 그림 */
export function bunIconUrl() {
  if (bunUrl) return bunUrl
  const cv = document.createElement('canvas'); cv.width = cv.height = 48
  drawBun(cv.getContext('2d')!, 24, 30, 15); return (bunUrl = cv.toDataURL())
}
