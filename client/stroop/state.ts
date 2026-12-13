/** Shared client state + small UI helpers for BRAIN TOUCH : STROOP. */
import { Haptics } from '../haptics'
import { Sfx } from './sfx'
import { lsGet, lsSet } from '../storage'
import { COLORS, type ColorDef } from '../../src/stroop/engine'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const fmt = (n: number | null | undefined) => (n || 0).toLocaleString('ko-KR')
export const sec = (ms: number | null | undefined) => (ms === null || ms === undefined ? '-' : (ms / 1000).toFixed(2) + '초')
export const pct = (x: number | null | undefined) => (x === null || x === undefined ? '-' : Math.round(x * 100) + '%')

export interface StageInfo {
  stage: number
  chapter: number
  boss: boolean
  targets: { pass: number; s2: number; s3: number }
  best: number
  stars: number
  plays: number
  cleared: boolean
  unlocked: boolean
}
export interface Progress {
  stages: StageInfo[]
  summary: { cleared: number; stars: number; maxStars: number; recommended: number; bestScore: number; todayPlays: number; streak: number; lastFocus: number | null }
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
  seenRules: number[]
}

export const S = {
  token: null as string | null,
  profile: null as Profile | null,
  progress: null as Progress | null,
  settings: lsGet<Settings>('stroopSettings', { sound: true, haptic: true, seenRules: [] }),
  /** set by main.ts */
  nav: (_tab: 'home' | 'world' | 'records' | 'ranking') => {},
  refresh: async () => {},
  openStage: (_n: number) => {},
  /** stage just played — world map opens on its chapter */
  lastStage: 0,
}

export function saveSettings() {
  lsSet('stroopSettings', S.settings)
  sfx.enabled = S.settings.sound
  haptics.enabled = S.settings.haptic
}

export const sfx = new Sfx()
export const haptics = new Haptics()
sfx.enabled = S.settings.sound
haptics.enabled = S.settings.haptic

/* ------------------------------------------------------------- screens */
export type ScreenId = 'home' | 'world' | 'records' | 'ranking' | 'play' | 'result'
export function show(id: ScreenId) {
  document.querySelectorAll<HTMLElement>('.scr').forEach((s) => s.classList.toggle('on', s.id === 'scr-' + id))
  const tabbed = ['home', 'world', 'records', 'ranking'].includes(id)
  $('tabbar').hidden = !tabbed
  $('st-app').classList.toggle('playing', id === 'play')
  document.querySelectorAll<HTMLElement>('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id))
}

/* ------------------------------------------------------------- overlay */
export function openOverlay(html: string, opts: { bottom?: boolean; onClose?: () => void; closable?: boolean } = {}) {
  const ov = $('overlay')
  ov.innerHTML = `<div class="ov ${opts.bottom ? 'bottom' : ''}" id="ov-back">${html}</div>`
  const back = $('ov-back')
  const close = () => {
    closeOverlay()
    opts.onClose?.()
  }
  if (opts.closable !== false) {
    back.addEventListener('click', (e) => {
      if (e.target === back) close()
    })
    back.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => b.addEventListener('click', close))
  }
  return back
}
export function closeOverlay() {
  $('overlay').innerHTML = ''
}

let toastT = 0
export function toast(msg: string) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastT)
  toastT = window.setTimeout(() => t.classList.remove('show'), 2400)
}

/* ------------------------------------------------------------- html bits */
export const ico = (id: string, cls = 'ico') => `<svg class="${cls}"><use href="#${id}"/></svg>`
export function starsHtml(n: number, size = 20) {
  return [0, 1, 2].map((i) => `<svg width="${size}" height="${size}"><use href="#${i < n ? 'star' : 'star0'}"/></svg>`).join('')
}
export function colorStyle(c: ColorDef) {
  return `--c:${c.c};--c2:${c.c2};--cd:${c.cd}`
}
export const color = (i: number) => COLORS[i]
export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
export function initial(name: string | undefined) {
  return esc((name || '나').trim().charAt(0) || '나')
}
export function stageOf(n: number): StageInfo | undefined {
  return S.progress?.stages[n - 1]
}
