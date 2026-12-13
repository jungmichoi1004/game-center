/** Shared client state + small UI helpers for BRAIN TOUCH : 기억의 마을. */
import { Haptics } from '../haptics'
import { Sfx } from '../stroop/sfx'
import { lsGet, lsSet } from '../storage'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const fmt = (n: number | null | undefined) => (n || 0).toLocaleString('ko-KR')
export const pct = (x: number | null | undefined) => (x === null || x === undefined ? '-' : Math.round(x * 100) + '%')

export interface StageInfo {
  stage: number
  chapter: number
  boss: boolean
  available: boolean
  targets: { pass: number; s2: number; s3: number } | null
  best: number
  stars: number
  plays: number
  cleared: boolean
  unlocked: boolean
}
export interface Progress {
  stages: StageInfo[]
  summary: { cleared: number; playable: number; total: number; stars: number; maxStars: number; recommended: number; bestScore: number; span: number; spanDigits: number; spanPath: number; days: number; memIndex: number | null }
  daily: { date: string; best: number; plays: number; targets: { pass: number; s2: number; s3: number } }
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
  seenIntro: string[]
}

export type Tab = 'home' | 'map' | 'records' | 'ranking'
export const S = {
  token: null as string | null,
  profile: null as Profile | null,
  progress: null as Progress | null,
  settings: lsGet<Settings>('memorySettings', { sound: true, haptic: true, seenIntro: [] }),
  nav: (_t: Tab) => {},
  refresh: async () => {},
  lastStage: 0,
}

export const sfx = new Sfx()
export const haptics = new Haptics()
sfx.enabled = S.settings.sound
haptics.enabled = S.settings.haptic
export function saveSettings() {
  lsSet('memorySettings', S.settings)
  sfx.enabled = S.settings.sound
  haptics.enabled = S.settings.haptic
}

export type ScreenId = Tab | 'play' | 'result'
export function show(id: ScreenId) {
  document.querySelectorAll<HTMLElement>('.scr').forEach((s) => s.classList.toggle('on', s.id === 'scr-' + id))
  const tabbed = ['home', 'map', 'records', 'ranking'].includes(id)
  $('tabbar').hidden = !tabbed
  $('mv-app').classList.toggle('playing', id === 'play')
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

export const ico = (id: string, cls = 'ico') => `<svg class="${cls}"><use href="#${id}"/></svg>`
export const item = (id: string, cls = 'it') => `<svg class="${cls}"><use href="#it-${id}"/></svg>`
export function starsHtml(n: number, size = 20) {
  return [0, 1, 2].map((i) => `<svg width="${size}" height="${size}"><use href="#${i < n ? 'star' : 'star0'}"/></svg>`).join('')
}
export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
export function initial(name: string | undefined) {
  return esc((name || '나').trim().charAt(0) || '나')
}
export function stageOf(n: number): StageInfo | undefined {
  return n >= 1 ? S.progress?.stages[n - 1] : undefined
}
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
