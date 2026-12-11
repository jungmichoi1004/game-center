/** Admin-tunable settings with safe defaults. Stored in D1 `settings`. */
export interface ServerSettings {
  /** max test credits a user can earn per KST day (all reasons combined, excl. admin) */
  dailyCreditCap: number
  /** credits for a level up */
  levelUpReward: number
  /** credits for a new personal best (max once per day) */
  bestRecordReward: number
  /** weekly ranking rewards by rank (index 0 = rank 1) */
  weeklyRankRewards: number[]
  /** mission reward overrides by mission id */
  missionRewards: Record<string, number>
  /** minimum ms per move to be plausible (anti-bot) */
  minMsPerMove: number
  /** maximum session age before it can't be submitted (ms) */
  maxSessionAgeMs: number
  /** requests per minute per user for write endpoints */
  rateLimitPerMin: number
}

export const DEFAULT_SETTINGS: ServerSettings = {
  dailyCreditCap: 150,
  levelUpReward: 20,
  bestRecordReward: 10,
  weeklyRankRewards: [100, 70, 50, 30, 30, 20, 20, 20, 20, 20],
  missionRewards: {},
  minMsPerMove: 120,
  maxSessionAgeMs: 7 * 24 * 3600 * 1000,
  rateLimitPerMin: 100,
}

export async function loadSettings(db: D1Database): Promise<ServerSettings> {
  const rows = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()
  const s: any = { ...DEFAULT_SETTINGS }
  for (const r of rows.results || []) {
    if (r.key in DEFAULT_SETTINGS) {
      try {
        s[r.key] = JSON.parse(r.value)
      } catch {
        /* ignore malformed */
      }
    }
  }
  return s
}

export function validateSettingsPatch(patch: any): Partial<ServerSettings> | string {
  if (!patch || typeof patch !== 'object') return 'invalid body'
  const out: any = {}
  const nums: (keyof ServerSettings)[] = ['dailyCreditCap', 'levelUpReward', 'bestRecordReward', 'minMsPerMove', 'maxSessionAgeMs', 'rateLimitPerMin']
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULT_SETTINGS)) return `unknown key ${k}`
    if (nums.includes(k as any)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9) return `bad value for ${k}`
    } else if (k === 'weeklyRankRewards') {
      if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== 'number' || x < 0 || x > 1e6)) return 'bad weeklyRankRewards'
    } else if (k === 'missionRewards') {
      if (typeof v !== 'object' || v === null || Object.values(v).some((x) => typeof x !== 'number' || x < 0 || x > 1e6)) return 'bad missionRewards'
    }
    out[k] = v
  }
  return out
}
