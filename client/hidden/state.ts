/** Shared client state + small UI helpers for BRAIN TOUCH : 숨은그림. */
import { Haptics } from '../haptics'
import { Sfx } from '../stroop/sfx'
import { lsGet, lsSet } from '../storage'
import type { ScenesFile, SceneData } from '../../src/hidden/engine'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const fmt = (n: number | null | undefined) => (n || 0).toLocaleString('ko-KR')

export interface StageInfo { stage: number; best: number; stars: number; plays: number; kk: boolean; bestSec: number | null; cleared: boolean; unlocked: boolean }
export interface Progress {
  stages: StageInfo[]
  summary: { cleared: number; total: number; stars: number; maxStars: number; kk: number; recommended: number; days: number; games: number }
}
export interface Profile { id: number; charId?: string | null; nickname: string; provider?: string; avatar: number; xp: number; level: number }
export interface Settings { sound: boolean; haptic: boolean; big: boolean; seenRules: string[] }

export type Tab = 'home' | 'map' | 'records' | 'ranking'
export const S = {
  token: null as string | null,
  profile: null as Profile | null,
  progress: null as Progress | null,
  scenes: null as ScenesFile | null,
  settings: lsGet<Settings>('hiddenSettings', { sound: true, haptic: true, big: false, seenRules: [] }),
  nav: (_t: Tab) => {},
  refresh: async () => {},
}
if (!S.settings.seenRules) S.settings.seenRules = []

export const sfx = new Sfx()
export const haptics = new Haptics()
sfx.enabled = S.settings.sound
haptics.enabled = S.settings.haptic
export function saveSettings() {
  lsSet('hiddenSettings', S.settings)
  sfx.enabled = S.settings.sound
  haptics.enabled = S.settings.haptic
  document.documentElement.classList.toggle('big', S.settings.big)
}
document.documentElement.classList.toggle('big', S.settings.big)

export type ScreenId = Tab | 'play' | 'result'
export function show(id: ScreenId) {
  document.querySelectorAll<HTMLElement>('.scr').forEach((s) => s.classList.toggle('on', s.id === 'scr-' + id))
  $('tabbar').hidden = !['home', 'map', 'records', 'ranking'].includes(id)
  $('hp-app').scrollTop = 0
  $('toast').classList.remove('show')
  document.querySelectorAll<HTMLElement>('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id))
}

export function openOverlay(html: string, opts: { bottom?: boolean; onClose?: () => void; closable?: boolean } = {}) {
  const ov = $('overlay')
  $('toast').classList.remove('show')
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
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
export function stageOf(n: number): StageInfo | undefined {
  return n >= 1 ? S.progress?.stages[n - 1] : undefined
}
export function sceneOf(no: number): SceneData | undefined {
  return S.scenes?.scenes.find((s) => s.no === no)
}
export const img = (path: string) => (S.scenes?.base || '/static/hidden/') + path
/** stage unlocked? (server progress, or only stage 1 when offline with nothing saved) */
export const isOpen = (n: number) => (S.progress ? !!stageOf(n)?.unlocked : n === 1)
