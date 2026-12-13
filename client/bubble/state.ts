/** Shared client state + small UI helpers for BRAIN TOUCH : 버블바다. */
import { Haptics } from '../haptics'
import { Sfx } from '../stroop/sfx'
import { lsGet, lsSet } from '../storage'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const fmt = (n: number | null | undefined) => (n || 0).toLocaleString('ko-KR')

export interface Targets { pass: number; s2: number; s3: number }
export interface StageInfo {
  stage: number
  chapter: number
  boss: boolean
  targets: Targets
  best: number
  stars: number
  plays: number
  cleared: boolean
  unlocked: boolean
}
export interface Wallet { pearls: number; rainbow: number; shuffle: number; plus: number }
export interface Progress {
  stages: StageInfo[]
  summary: { cleared: number; total: number; stars: number; maxStars: number; recommended: number; bestScore: number; longest: number; days: number; games: number }
  daily: { date: string; best: number; plays: number; targets: Targets }
  wallet: Wallet
}
export interface Profile {
  id: number
  /** 원브레인월드 캐릭터 종류 (얼굴 표시용) */
  charId?: string | null
  nickname: string
  provider?: string
  avatar: number
  xp: number
  level: number
  levelXp: number
  levelNeed: number
}
export interface Settings {
  sound: boolean
  haptic: boolean
  big: boolean
  seenDemo: boolean
  seenRules: number[]
  pick: { rainbow: boolean; shuffle: boolean; plus: boolean }
}

export type Tab = 'home' | 'map' | 'records' | 'ranking'
export const S = {
  token: null as string | null,
  profile: null as Profile | null,
  progress: null as Progress | null,
  settings: lsGet<Settings>('bubbleSettings', { sound: true, haptic: true, big: false, seenDemo: false, seenRules: [], pick: { rainbow: false, shuffle: false, plus: false } }),
  nav: (_t: Tab) => {},
  refresh: async () => {},
}
if (!S.settings.pick) S.settings.pick = { rainbow: false, shuffle: false, plus: false }
if (!S.settings.seenRules) S.settings.seenRules = []

export const sfx = new Sfx()
export const haptics = new Haptics()
sfx.enabled = S.settings.sound
haptics.enabled = S.settings.haptic
export function saveSettings() {
  lsSet('bubbleSettings', S.settings)
  sfx.enabled = S.settings.sound
  haptics.enabled = S.settings.haptic
  document.documentElement.classList.toggle('big', S.settings.big)
}
document.documentElement.classList.toggle('big', S.settings.big)

export type ScreenId = Tab | 'play' | 'result'
export function show(id: ScreenId) {
  document.querySelectorAll<HTMLElement>('.scr').forEach((s) => s.classList.toggle('on', s.id === 'scr-' + id))
  const tabbed = ['home', 'map', 'records', 'ranking'].includes(id)
  $('tabbar').hidden = !tabbed
  const app = $('bs-app')
  app.classList.toggle('playing', id === 'play')
  app.scrollTop = 0 // 바깥 틀이 밀려 올라가 윗줄(나가기)이 잘리는 현상 방지
  document.querySelectorAll<HTMLElement>('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id))
}

export function openOverlay(html: string, opts: { bottom?: boolean; onClose?: () => void; closable?: boolean } = {}) {
  const ov = $('overlay')
  ov.innerHTML = `<div class="ov ${opts.bottom ? 'bottom' : ''}" id="ov-back">${html}</div>`
  const back = $('ov-back')
  const close = () => {
    closeOverlay()
    opts.onClose?.()
  }
  if (opts.closable !== false) {
    back.addEventListener('click', (e) => { if (e.target === back) close() })
    back.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => b.addEventListener('click', close))
  }
  return back
}
export function closeOverlay() {
  $('overlay').innerHTML = ''
}

let toastT = 0
export function toast(msg: string, ms = 2400) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastT)
  toastT = window.setTimeout(() => t.classList.remove('show'), ms)
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
export function stageOf(n: number): StageInfo | undefined {
  return n >= 1 ? S.progress?.stages[n - 1] : undefined
}
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
export const X_ICON = '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
export const BACK_ICON = '<svg class="ico" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'
export const PAUSE_ICON = '<svg class="ico" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>'
export const GEAR_ICON = '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>'
export const LOCK_ICON = '<svg class="ico" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
export const PLAY_ICON = '<svg class="ico fill" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>'
export const REPLAY_ICON = '<svg class="ico" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>'
