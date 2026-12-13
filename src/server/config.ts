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
  // DB 에 직접 큰 값이 들어가도 넘지 않게 (센터 하루 한도 ≤ 월드 회원 하루 한도)
  if (!(s.dailyCreditCap >= 0) || s.dailyCreditCap > MAX_DAILY_CREDIT_CAP) s.dailyCreditCap = Math.min(MAX_DAILY_CREDIT_CAP, Math.max(0, Number(s.dailyCreditCap) || 0))
  return s
}

/**
 * 2026-12-13 월드·대표님 결정 (다시 정하기 전까지 그대로):
 *  - 주간 순위 보상은 센터 하루 한도 밖 (주간 보상 받는 날 최대 1,600 → 월드가 1,500 넘는 부분만 limited)
 *  - 센터 하루 경계는 자정(00:00 KST), 월드는 06:00 KST
 *  - 보상 금액을 올리기 전에 반드시 월드에 먼저 알린다 (하루 1,500 에 가까워지면 경계 06:00 맞추기·주간 보상 한도 포함을 다시 정함)
 */
/** 한 번에 지급하는 금액의 상한 (2026-12-13 월드 권장: 회원 하루 한도 1,500 의 10분의 1). 이보다 큰 보상은 설정할 수 없고 월드로 보내지 않는다. */
export const MAX_REWARD_PER_GRANT = 150
/** 센터 하루 한도의 상한 = 월드 회원 하루 한도 */
export const MAX_DAILY_CREDIT_CAP = 1500

export function validateSettingsPatch(patch: any): Partial<ServerSettings> | string {
  if (!patch || typeof patch !== 'object') return 'invalid body'
  const out: any = {}
  const nums: (keyof ServerSettings)[] = ['dailyCreditCap', 'levelUpReward', 'bestRecordReward', 'minMsPerMove', 'maxSessionAgeMs', 'rateLimitPerMin']
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULT_SETTINGS)) return `unknown key ${k}`
    if (nums.includes(k as any)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9) return `bad value for ${k}`
      if ((k === 'levelUpReward' || k === 'bestRecordReward') && v > MAX_REWARD_PER_GRANT) return `${k} must be <= ${MAX_REWARD_PER_GRANT}`
      if (k === 'dailyCreditCap' && v > MAX_DAILY_CREDIT_CAP) return `dailyCreditCap must be <= ${MAX_DAILY_CREDIT_CAP}`
    } else if (k === 'weeklyRankRewards') {
      if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== 'number' || x < 0 || x > MAX_REWARD_PER_GRANT)) return `weeklyRankRewards: each must be 0..${MAX_REWARD_PER_GRANT}`
    } else if (k === 'missionRewards') {
      if (typeof v !== 'object' || v === null || Object.values(v).some((x) => typeof x !== 'number' || x < 0 || x > MAX_REWARD_PER_GRANT)) return `missionRewards: each must be 0..${MAX_REWARD_PER_GRANT}`
    }
    out[k] = v
  }
  return out
}
