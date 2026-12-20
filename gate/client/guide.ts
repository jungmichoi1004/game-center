// v45 길 안내: 목적지(지도에서 고른 곳·도반)까지 길을 따라 가는 길을 찾아 땅 위에 화살표 줄로 보여 준다.
//  · 2m 칸으로 땅 전체를 나눠 길(큰길·오솔길) 칸은 싸게, 풀밭은 비싸게, 건물·연못·강·문 옆은 막힘 → A*
//  · 내 자리에서 앞으로 40m 만큼 화살표가 흐르듯 움직인다. 길에서 벗어나거나 목적지가 움직이면 다시 찾는다
//  · 가까이(4m) 오면 끝
import * as THREE from 'three'
import { landPathDist, type Land } from './land'
import { toWorld, D_MIN } from './track'

type P2 = { X: number; Z: number }
export interface GuideTarget { name: string; at: () => P2 | null; /** 다 와도 끝내지 않는다(움직이는 도반을 계속 가리킴) */ keep?: boolean }
export interface GuideHost {
  land: Land
  scene: THREE.Scene
  /** 서 있을 수 있는 곳인가(비탈 무시) */
  canStand: (X: number, Z: number) => boolean
  groundY: (X: number, Z: number) => number
  me: () => P2 | null
  roadD: [number, number]
}

const C = 2
export class Guide {
  target: GuideTarget | null = null
  route: P2[] = []
  /** v47.2 찾은 길(첫 점은 내가 길 위에 가장 가까이 닿은 곳 · 내 자리로 덮어쓰지 않는다) */
  private pts: P2[] = []
  /** keep 안내에서 지금 곁(4m 안)에 있나 */
  near = false
  /** 목적지까지 곧은 거리(m) */
  direct = 0
  private cost: Float32Array | null = null
  /** 칸 가운데 땅 높이(낭떠러지 피하기) */
  private hgt: Float32Array | null = null
  private onp: Uint8Array | null = null
  private road: Uint8Array | null = null
  /** v47.8 칸 안 턱 검사 결과(0 아직, 1 괜찮음, 2 턱 있음) — 길 찾기에서 지나갈 칸만 그때그때 잰다(처음 한 번에 다 재면 1초 넘게 멈췄다) */
  private steep: Uint8Array | null = null
  /** 칸 가운데 높이만 보면 칸 안의 둔덕·턱(걸어서는 못 오르는 비탈)을 몰라 화살표가 그쪽으로 났다 → 0.5m 간격으로 재서 턱 있는 칸은 아주 비싸게 */
  private steepCost(k: number) {
    const st = this.steep!
    if (!st[k]) {
      if (this.road![k] || this.onp![k]) st[k] = 1
      else {
        const n = this.nx, i = k % n, j = Math.floor(k / n), q = 0.5, m = Math.round(C / q), gy = this.h.groundY
        const X0 = this.x0 + i * C + q / 2, Z0 = this.z0 + j * C + q / 2, H: number[] = []
        for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) H.push(gy(X0 + a * q, Z0 + b * q))
        let bad = false
        for (let b = 0; b < m && !bad; b++) for (let a = 0; a < m; a++) {
          const h = H[b * m + a]
          if ((a + 1 < m && Math.abs(H[b * m + a + 1] - h) > q * 0.85) || (b + 1 < m && Math.abs(H[(b + 1) * m + a] - h) > q * 0.85)) { bad = true; break }
        }
        st[k] = bad ? 2 : 1
      }
    }
    return st[k] === 2 ? 14 : 0
  }
  private nx = 0
  private x0 = 0; private z0 = 0
  private mesh: THREE.InstancedMesh
  private tex: THREE.CanvasTexture
  private lastFind = 0
  private lastGoal: P2 | null = null
  private flow = 0
  onArrive?: (name: string) => void
  private force = false
  /** v47.2 막혀서 못 가면 지금 자리에서 길을 다시 찾는다 */
  reroute() { this.force = true; this.lastFind = 0 }
  onFail?: (name: string) => void

  constructor(private readonly h: GuideHost) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64
    const g = cv.getContext('2d')!
    g.fillStyle = 'rgba(255,214,90,1)'; g.strokeStyle = 'rgba(120,70,0,.85)'; g.lineWidth = 4; g.lineJoin = 'round'
    g.beginPath(); g.moveTo(32, 6); g.lineTo(58, 40); g.lineTo(44, 40); g.lineTo(44, 58); g.lineTo(20, 58); g.lineTo(20, 40); g.lineTo(6, 40); g.closePath(); g.stroke(); g.fill()
    this.tex = new THREE.CanvasTexture(cv)
    const geo = new THREE.PlaneGeometry(1.25, 1.25); geo.rotateX(-Math.PI / 2)
    // v45.7 땅 그물(3.4m 칸)이 실제 높이보다 높은 곳에서 화살표가 묻혀 「끊어져」 보였다 → 늘 보이게(depthTest 끔), 조금 띄움
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0.95 })
    this.mesh = new THREE.InstancedMesh(geo, mat, 32); this.mesh.count = 0; this.mesh.renderOrder = 3; this.mesh.frustumCulled = false
    h.scene.add(this.mesh)
  }

  start(t: GuideTarget) { this.target = t; this.route = []; this.pts = []; this.lastFind = 0; this.lastGoal = null; this.update(0) }
  stop() { this.target = null; this.route = []; this.pts = []; this.mesh.count = 0; this.mesh.instanceMatrix.needsUpdate = true }
  get on() { return !!this.target }
  /** v45.7 길을 따라 앞으로 약 m 미터 간 곳(네비게이션처럼 「어느 쪽으로 가야 하나」) */
  ahead(m = 6) {
    const R = this.route; if (R.length < 2) return null
    let acc = 0
    for (let i = 1; i < R.length; i++) { const L = Math.hypot(R[i].X - R[i - 1].X, R[i].Z - R[i - 1].Z); if (acc + L >= m) { const f = (m - acc) / L; return { X: R[i - 1].X + (R[i].X - R[i - 1].X) * f, Z: R[i - 1].Z + (R[i].Z - R[i - 1].Z) * f } } acc += L }
    return R[R.length - 1]
  }
  /** 지금 남은 거리(m, 길 따라) */
  get left() { let s = 0; for (let i = 1; i < this.route.length; i++) s += Math.hypot(this.route[i].X - this.route[i - 1].X, this.route[i].Z - this.route[i - 1].Z); return s }

  private grid() {
    if (this.cost) return
    const L = this.h.land
    this.x0 = L.x0; this.z0 = L.z0; this.nx = Math.ceil(L.size / C)
    const n = this.nx, cost = new Float32Array(n * n)
    // v46.5 칸 가운데만 보면 칸 안 나무 밑동·건물 모서리에 걸려 화살표 따라가다 막혔다 → 네 귀퉁이도 보고, 걸리면 비싸게(피해 가게)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const X = this.x0 + (i + 0.5) * C, Z = this.z0 + (j + 0.5) * C
      if (!this.h.canStand(X, Z)) { cost[j * n + i] = 0; continue }
      let bad = 0; for (const [a, b] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) if (!this.h.canStand(X + a, Z + b)) bad++
      cost[j * n + i] = bad ? 2.4 + bad * 2 : 2.4
    }
    // 길 칸은 싸게(길을 따라가게)
    const mark = (X: number, Z: number) => { const i = Math.floor((X - this.x0) / C), j = Math.floor((Z - this.z0) / C); if (i >= 0 && j >= 0 && i < n && j < n) { const k = j * n + i; if (cost[k] > 0 || this.h.canStand(X, Z)) cost[k] = 1 } }
    const line = (a: P2, b: P2) => { const s = Math.ceil(Math.hypot(b.X - a.X, b.Z - a.Z) / (C * 0.5)); for (let k = 0; k <= s; k++) mark(a.X + (b.X - a.X) * k / s, a.Z + (b.Z - a.Z) * k / s) }
    for (const p of L.paths) for (let k = 1; k < p.pts.length; k++) line(p.pts[k - 1], p.pts[k])
    // v47.8 큰길 칸은 따로 기억(아래 비탈 검사에서 큰길도 「길 위」 — 개울 징검돌·다리에서 칸 높이 차로 끊겨 강 건너로 길을 못 냈다)
    const road = new Uint8Array(n * n)
    for (let d = Math.max(D_MIN + 1, this.h.roadD[0]); d < this.h.roadD[1]; d += 0.5) { const p = toWorld(d, 0); mark(p.X, p.Z); const c = this.cell(p); road[c.j * n + c.i] = 1 }
    this.cost = cost
    const hgt = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (cost[j * n + i]) hgt[j * n + i] = this.h.groundY(this.x0 + (i + 0.5) * C, this.z0 + (j + 0.5) * C)
    this.hgt = hgt
    // 칸 가운데가 정말 길 위인지(걷기는 길 위에서만 가파른 곳을 오르내릴 수 있다)
    const onp = new Uint8Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (cost[j * n + i] === 1) onp[j * n + i] = road[j * n + i] || landPathDist(this.x0 + (i + 0.5) * C, this.z0 + (j + 0.5) * C) < 1.0 ? 1 : 0   // v46.5 걷기와 같이 길 둘레 1m 안은 비탈 상관없음
    this.onp = onp
    this.steep = new Uint8Array(n * n)
    this.road = road
  }
  private cell(p: P2) { return { i: Math.max(0, Math.min(this.nx - 1, Math.floor((p.X - this.x0) / C))), j: Math.max(0, Math.min(this.nx - 1, Math.floor((p.Z - this.z0) / C))) } }
  /** 막히지 않은 가장 가까운 칸 */
  private open(i: number, j: number) {
    const n = this.nx
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue
      if (this.cost![b * n + a] > 0) return b * n + a
    }
    return -1
  }
  /** 길 찾기(실패하면 null) */
  find(a: P2, b: P2): P2[] | null {
    this.grid()
    const n = this.nx, cost = this.cost!
    const ca = this.cell(a), cb = this.cell(b)
    const S = this.open(ca.i, ca.j), G = this.open(cb.i, cb.j)
    if (S < 0 || G < 0) return null
    const gi = G % n, gj = Math.floor(G / n)
    const g = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1)
    const hp: number[] = [], hk: number[] = []
    const push = (f: number, k: number) => { hp.push(f); hk.push(k); let i = hp.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hp[p] <= hp[i]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; [hk[p], hk[i]] = [hk[i], hk[p]]; i = p } }
    const pop = () => { const k = hk[0]; const lf = hp.pop()!, lk = hk.pop()!; if (hp.length) { hp[0] = lf; hk[0] = lk; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hp.length && hp[l] < hp[m]) m = l; if (r < hp.length && hp[r] < hp[m]) m = r; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; [hk[m], hk[i]] = [hk[i], hk[m]]; i = m } } return k }
    const hh = (k: number) => Math.hypot((k % n) - gi, Math.floor(k / n) - gj)
    g[S] = 0; push(hh(S), S)
    let it = 0, best = S, bh = hh(S)
    // v46.5 한 번 다 본 칸을 또 펼치던(닫힌 칸 표시 없음) 탓에 9만 번에서 멈춰, 먼 곳은 「길을 찾지 못했어요」가 나왔다 → 닫힌 칸은 건너뛴다
    const closed = new Uint8Array(n * n)
    while (hp.length && it++ < 120000) {
      const k = pop()
      if (closed[k]) continue
      closed[k] = 1
      if (k === G) break
      const hk0 = hh(k); if (hk0 < bh) { bh = hk0; best = k }
      const i = k % n, j = Math.floor(k / n)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const a2 = i + di, b2 = j + dj; if (a2 < 0 || b2 < 0 || a2 >= n || b2 >= n) continue
        const q = b2 * n + a2, cq = cost[q]; if (!cq) continue
        if (di && dj && (!cost[j * n + a2] || !cost[b2 * n + i])) continue   // 모서리 끼어 지나가지 않게
        // v45.4 낭떠러지·가파른 비탈은 건너지 않는다(그려진 길 위만 가파라도 됨) — 혜화 님 「화살표 따라가다 낭떠러지에 빠짐」
        { const dh = this.hgt![q] - this.hgt![k], len = (di && dj ? 1.414 : 1) * C, onPath = this.onp![q] === 1 && this.onp![k] === 1
          if (this.road![q] && this.road![k]) { /* 큰길 따라는 늘 걸을 수 있다(징검돌·구름다리 높이는 땅 높이와 다름) */ } else if (onPath ? Math.abs(dh) > len * 2 : dh > len * 0.6 || -dh > len * 0.8) continue }
        const c = g[k] + (di && dj ? 1.414 : 1) * (cq + this.steepCost(q) + cost[k] + this.steepCost(k)) / 2
        if (c < g[q]) { g[q] = c; from[q] = k; push(c + hh(q), q) }
      }
    }
    // 닿지 못하면(담·건물로 둘러싸인 마당 등) 가장 가까이 갈 수 있는 곳까지
    let E = G
    if (S !== G && from[G] < 0) { if (bh > 15) return null; E = best }
    const way: P2[] = []
    for (let k = E; k >= 0; k = from[k]) { way.push({ X: this.x0 + ((k % n) + 0.5) * C, Z: this.z0 + (Math.floor(k / n) + 0.5) * C }); if (k === S) break }
    way.reverse()
    way[0] = { ...a }
    // v47.2 첫 칸 가운데는 내 뒤쪽일 수 있다(그러면 화살표가 처음에 뒤로 꺾여 「반대로 가요」가 잘못 떴다) → 버린다
    if (way.length > 2) way.splice(1, 1)
   ; if (E === G && this.h.canStand(b.X, b.Z)) way.push({ ...b })   // 건물 안 등 막힌 곳이면 가장 가까운 열린 칸까지
    // 부드럽게(두 번)
    for (let r = 0; r < 4; r++) for (let i = 1; i < way.length - 1; i++) way[i] = { X: (way[i - 1].X + way[i].X * 2 + way[i + 1].X) / 4, Z: (way[i - 1].Z + way[i].Z * 2 + way[i + 1].Z) / 4 }
    return way
  }

  /** 매 프레임 */
  update(dt: number) {
    const t = this.target
    if (!t) return
    const me = this.h.me(), goal = t.at()
    if (!me || !goal) { this.mesh.count = 0; return }
    const end = this.route[this.route.length - 1]
    this.direct = Math.hypot(goal.X - me.X, goal.Z - me.Z)
    this.near = this.direct < 4
    if (t.keep) {
      if (this.near) { this.route = []; this.mesh.count = 0; this.mesh.instanceMatrix.needsUpdate = true; return }
    // v46.5 혜화 님 「목적지를 찾지 못한다」: 목적지가 건물·물 안이라 가장 가까운 곳까지만 가는 길이면, 그 끝에 닿아도 끝나지 않고 맴돌았다 → 길 끝에 닿으면 다 온 것
    } else if (Math.hypot(goal.X - me.X, goal.Z - me.Z) < 4 || (this.route.length > 1 && end && Math.hypot(end.X - me.X, end.Z - me.Z) < 2.5 && this.left < 4)) { const nm = t.name; this.stop(); this.onArrive?.(nm); return }
    const now = performance.now()
    // 길에서 4m 넘게 벗어났거나 목적지가 5m 넘게 움직였으면 다시 찾는다(1.2초에 한 번까지)
    // v47.2 혜화 님 「화살표를 따라가도 앞으로 가지 않는다」: 전에는 길의 첫 점을 매번 내 자리로 덮어써서, 가장 가까운 점이 늘 그 첫 점이 되어
    //  지나온 점이 지워지지 않았다 → 길이 늘 지나온 곳으로 한 번 되돌아갔다(화살표가 뒤를 가리키고 「반대로 가요」). 이제는 길 위에 내 자리를 내려 그 앞만 남긴다
    let near = Infinity, bi = 1, bp: P2 | null = null
    { let acc = 0; const R = this.pts
      for (let i = 1; i < R.length && acc < 40; i++) {
        const a = R[i - 1], b = R[i], vx = b.X - a.X, vz = b.Z - a.Z, L2 = vx * vx + vz * vz || 1e-9
        const f = Math.max(0, Math.min(1, ((me.X - a.X) * vx + (me.Z - a.Z) * vz) / L2)), px = a.X + vx * f, pz = a.Z + vz * f
        const dd = Math.hypot(me.X - px, me.Z - pz); if (dd < near - 1e-6) { near = dd; bi = i; bp = { X: px, Z: pz } }
        acc += Math.sqrt(L2)
      } }
    const moved = !this.lastGoal || Math.hypot(goal.X - this.lastGoal.X, goal.Z - this.lastGoal.Z) > 5
    if ((this.pts.length < 2 || near > 4 || moved || this.force) && now - this.lastFind > 1200) {
      this.lastFind = now; this.lastGoal = { ...goal }; this.force = false
      const r = this.find(me, goal)
      if (!r) { if (!this.pts.length && !t.keep) { const nm = t.name; this.stop(); this.onFail?.(nm) } return }
      this.pts = r
    } else if (bp) this.pts = [bp, ...this.pts.slice(bi)]
    this.route = this.pts.length ? [{ ...me }, ...this.pts.slice(1)] : []
    // 화살표: 내 앞 2m 부터 1.6m 간격, 흐르듯 앞으로
    this.flow = (this.flow + dt * 1.4) % 1.6
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3()
    let cnt = 0, acc = 0, want = 2 + this.flow
    for (let i = 1; i < this.route.length && cnt < 32; i++) {
      const a = this.route[i - 1], b = this.route[i], L = Math.hypot(b.X - a.X, b.Z - a.Z)
      while (L > 0 && want <= acc + L && cnt < 32) {
        const f = (want - acc) / L, X = a.X + (b.X - a.X) * f, Z = a.Z + (b.Z - a.Z) * f
        q.setFromAxisAngle(up, Math.atan2(-(b.X - a.X), -(b.Z - a.Z)))
        p.set(X, this.h.groundY(X, Z) + 0.12, Z)
        const fade = cnt > 24 ? (32 - cnt) / 8 : 1
        s.setScalar(fade)
        m.compose(p, q, s); this.mesh.setMatrixAt(cnt++, m)
        want += 1.6
      }
      acc += L
    }
    this.mesh.count = cnt; this.mesh.instanceMatrix.needsUpdate = true
  }
}
