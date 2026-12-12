/**
 * Monte-Carlo calibration of 기억의 마을 target scores.
 *   npx esbuild scripts/memory-calibrate.ts --bundle --platform=node --format=esm --outfile=/tmp/mcal.mjs && node /tmp/mcal.mjs [--write]
 *
 * Simulated player with skill a (0..1):
 *  - where : each answer correct with probability a
 *  - seq/path/digits : whole round correct with probability a^((L-2)/2) (longer = harder)
 *  - pairs : remembers each previewed / revealed card with probability a
 * pass = median score at a=0.80 · ★★ = median at a=0.90 · ★★★ = median at a=0.97
 */
import { writeFileSync } from 'node:fs'
import { Rng } from '../src/engine/rng'
import { AVAILABLE_STAGES, MemRun, generateRounds, perfectTaps, stageDef, type Round } from '../src/memory/engine'

function simTaps(rng: Rng, r: Round, a: number): number[] {
  if (r.kind === 'where') {
    return r.order.map((i) => {
      const cell = r.items[i].cell
      if (rng.next() < a) return cell
      const n = r.cols * r.rows
      return (cell + 1 + rng.int(n - 1)) % n
    })
  }
  if (r.kind === 'seq' || r.kind === 'path' || r.kind === 'digits') {
    const target = r.kind === 'seq' ? r.seq : r.kind === 'path' ? r.path.slice(1) : r.digits
    const L = target.length
    const p = Math.pow(a, Math.max(1, L - 2) / 2)
    if (rng.next() < p) return target.slice()
    const n = r.kind === 'seq' ? r.cols * r.rows : r.kind === 'path' ? r.size * r.size : 10
    if (r.kind === 'digits') {
      const out = target.slice()
      const k = rng.int(L)
      out[k] = (out[k] + 1 + rng.int(9)) % 10
      if (rng.next() < 0.3) {
        const k2 = rng.int(L)
        if (k2 !== k) out[k2] = (out[k2] + 1 + rng.int(9)) % 10
      }
      return out
    }
    const k = rng.int(L)
    return [...target.slice(0, k), (target[k] + 1 + rng.int(n - 1)) % n]
  }
  if (r.kind === 'shop') {
    // remembers each list item with probability a, otherwise picks a random other good
    const out: number[] = []
    const used = new Set<number>()
    for (const g of r.list) {
      let v = r.goods.indexOf(g)
      if (rng.next() >= a || used.has(v)) {
        const free = r.goods.map((_, i) => i).filter((i) => !used.has(i) && i !== v)
        v = free[rng.int(free.length)]
      }
      used.add(v)
      out.push(v)
    }
    return out
  }
  if (r.kind === 'names' || r.kind === 'appt') {
    // multiple choice (4): correct with p = a, then a random guess among the rest
    const per = r.kind === 'names' ? Math.pow(a, 1 + (r.people.length - 2) * 0.25) : Math.pow(a, 1 + (r.items.length - 2) * 0.25 + (r.time ? 0.4 : 0))
    return perfectTaps(r).map((ans) => (rng.next() < per ? ans : (ans + 1 + rng.int(3)) % 4))
  }
  if (r.kind === 'change') {
    const n = r.cols * r.rows
    const p = Math.pow(a, 1 + (r.before.filter((x) => x >= 0).length - 4) * 0.12)
    return [rng.next() < p ? r.target : (r.target + 1 + rng.int(n - 1)) % n]
  }
  // pairs
  if (r.kind !== 'pairs') throw new Error('unknown kind')
  const cards = r.cards
  const known = new Map<number, number>() // index → face
  cards.forEach((f, i) => { if (rng.next() < a * 0.75) known.set(i, f) })
  const matched = new Set<number>()
  const taps: number[] = []
  let tries = 0
  const remember = (i: number) => { if (rng.next() < a) known.set(i, cards[i]) }
  while (matched.size < cards.length && tries < r.tries) {
    // a known pair?
    let pair: [number, number] | null = null
    for (const [i, f] of known) {
      if (matched.has(i)) continue
      for (const [j, g] of known) if (j !== i && g === f && !matched.has(j)) { pair = [i, j]; break }
      if (pair) break
    }
    let x: number, y: number
    if (pair) [x, y] = pair
    else {
      const unknown = cards.map((_, i) => i).filter((i) => !matched.has(i) && !known.has(i))
      const pool = unknown.length ? unknown : cards.map((_, i) => i).filter((i) => !matched.has(i))
      x = pool[rng.int(pool.length)]
      const partner = [...known].find(([j, g]) => j !== x && g === cards[x] && !matched.has(j))
      if (partner) y = partner[0]
      else {
        const rest = pool.filter((i) => i !== x)
        const rest2 = rest.length ? rest : cards.map((_, i) => i).filter((i) => !matched.has(i) && i !== x)
        y = rest2[rng.int(rest2.length)]
      }
    }
    taps.push(x, y)
    tries++
    if (cards[x] === cards[y]) matched.add(x), matched.add(y)
    else remember(x), remember(y)
  }
  return taps
}

function play(seed: number, stage: number, a: number | 'perfect'): number {
  const rounds = generateRounds(seed, stage)
  const run = new MemRun(stage, rounds)
  const rng = new Rng((seed * 7919 + 13) >>> 0)
  for (const r of rounds) {
    const taps = a === 'perfect' ? perfectTaps(r) : simTaps(rng, r, a)
    for (const t of taps) {
      if (run.roundDone) break
      if (!run.input(t)) throw new Error(`invalid sim tap stage ${stage} ${r.kind}`)
    }
    if (!run.roundDone) throw new Error(`round not done stage ${stage} ${r.kind}`)
    run.endRound(1000 + taps.length * 400)
  }
  return run.score
}

const median = (xs: number[]) => { const s = xs.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)] }
const N = 600
const out: Record<number, { pass: number; s2: number; s3: number; max: number }> = {}
for (const n of [0, ...AVAILABLE_STAGES]) {
  const seeds = Array.from({ length: N }, (_, i) => (i * 2654435761 + n * 97) >>> 0)
  const perfect = Math.min(...seeds.map((s) => play(s, n, 'perfect')))
  const at = (a: number) => median(seeds.map((s) => play(s, n, a)))
  const r10 = (x: number) => Math.floor(x / 10) * 10
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
  // simulated medians, then kept inside sane bands of the perfect score so that
  // ★★★ is always reachable (< perfect) and passing never demands near-perfect play
  const P = perfect
  let pass = clamp(at(0.8), 0.45 * P, 0.72 * P)
  let s2 = clamp(at(0.9), pass + 0.08 * P, 0.86 * P)
  let s3 = clamp(at(0.97), s2 + 0.06 * P, 0.95 * P)
  pass = r10(pass); s2 = r10(s2); s3 = r10(s3)
  if (!(pass < s2 && s2 < s3 && s3 < P)) throw new Error(`bad targets stage ${n}: ${pass} ${s2} ${s3} / ${P}`)
  out[n] = { pass, s2, s3, max: perfect }
  console.log(String(n).padStart(2), stageDef(n).title.padEnd(10), 'pass', pass, `(${Math.round((pass / perfect) * 100)}%)`, 's2', s2, `(${Math.round((s2 / perfect) * 100)}%)`, 's3', s3, `(${Math.round((s3 / perfect) * 100)}%)`, 'perfect', perfect)
}
if (process.argv.includes('--write')) {
  const body = Object.entries(out).map(([k, v]) => `  ${k}: { pass: ${v.pass}, s2: ${v.s2}, s3: ${v.s3} },`).join('\n')
  writeFileSync('src/memory/targets.ts', `/** Generated by scripts/memory-calibrate.ts — target scores per stage (0 = 오늘의 기억). */\nexport const MEMORY_TARGETS: Record<number, { pass: number; s2: number; s3: number }> = {\n${body}\n}\n\nexport function memTargets(n: number): { pass: number; s2: number; s3: number } {\n  return MEMORY_TARGETS[n] || { pass: 1e9, s2: 1e9, s3: 1e9 }\n}\n`)
  console.log('wrote src/memory/targets.ts')
}
