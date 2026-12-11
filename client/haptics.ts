/**
 * Haptics. Uses the Vibration API where available (Android Chrome).
 * iOS Safari has no Vibration API; Safari 18+ produces a system haptic tick
 * when an `<input type=checkbox switch>` is toggled, so we use that as a
 * best-effort fallback (works only during a user gesture). If neither is
 * supported the game works identically without haptics.
 */
export type HapticKind = 'place' | 'clear' | 'combo' | 'best' | 'deny'

const PATTERNS: Record<HapticKind, number | number[]> = {
  place: 8,
  deny: [6, 40, 6],
  clear: 18,
  combo: [16, 40, 22],
  best: [20, 60, 20, 60, 30],
}

export class Haptics {
  enabled = true
  private canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
  private iosSwitch: HTMLLabelElement | null = null
  private last = 0

  constructor() {
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (!this.canVibrate && isIOS) this.iosSwitch = document.getElementById('haptic-label') as HTMLLabelElement | null
  }

  get supported(): boolean {
    return this.canVibrate || !!this.iosSwitch
  }

  fire(kind: HapticKind, level = 1) {
    if (!this.enabled) return
    const now = performance.now()
    if (now - this.last < 35) return
    this.last = now
    if (this.canVibrate) {
      let p = PATTERNS[kind]
      if (kind === 'combo' && Array.isArray(p)) {
        const k = Math.min(level, 6)
        p = [14 + k * 3, 35, 18 + k * 4]
      }
      try { navigator.vibrate(p) } catch { /* ignore */ }
    } else if (this.iosSwitch) {
      try {
        this.iosSwitch.click()
        if (kind === 'combo' || kind === 'best') setTimeout(() => this.iosSwitch?.click(), 90)
      } catch { /* ignore */ }
    }
  }
}
