/**
 * Deterministic PRNG (mulberry32). State is a single uint32 so it can be
 * serialized into save data and replayed on the server bit-for-bit.
 */
export function nextRandom(state: number): [number, number] {
  let s = (state + 0x6d2b79f5) >>> 0
  let t = s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return [s, value]
}

/** Mutable wrapper used inside the engine. */
export class Rng {
  constructor(public state: number) {
    this.state = state >>> 0
  }
  next(): number {
    const [s, v] = nextRandom(this.state)
    this.state = s
    return v
  }
  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive)
  }
  pickWeighted(weights: number[]): number {
    let total = 0
    for (const w of weights) total += w
    if (total <= 0) return this.int(weights.length)
    let r = this.next() * total
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i]
      if (r < 0) return i
    }
    return weights.length - 1
  }
}

/** Scramble an arbitrary 32-bit seed into an initial state. */
export function seedToState(seed: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}
