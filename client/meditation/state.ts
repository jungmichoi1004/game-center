/** 포켓명상 — 공용 상태·작은 도우미 */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
export interface Profile { id: number; nickname: string; charId?: string | null; avatar: number; provider?: string }
export const S = {
  token: null as string | null,
  profile: null as Profile | null,
}
export const ls = {
  get(k: string): string | null { try { return localStorage.getItem('pm:' + k) } catch { return null } },
  set(k: string, v: string) { try { localStorage.setItem('pm:' + k, v) } catch { /* ignore */ } },
}

export type ScreenId = 'pick' | 'breath' | 'end'
export function show(id: ScreenId) {
  document.querySelectorAll<HTMLElement>('.scr').forEach((s) => s.classList.toggle('on', s.id === 'scr-' + id))
  const el = document.getElementById('scr-' + id)
  if (el) el.scrollTop = 0
}

export function openOverlay(html: string, opts: { onClose?: () => void; closable?: boolean } = {}) {
  const ov = $('overlay')
  ov.innerHTML = `<div class="ov" id="ov-back" role="dialog" aria-modal="true">${html}</div>`
  const back = $('ov-back')
  const close = () => { closeOverlay(); opts.onClose?.() }
  if (opts.closable !== false) {
    back.addEventListener('click', (e) => { if (e.target === back) close() })
    back.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => b.addEventListener('click', close))
  }
  return back
}
export function closeOverlay() { $('overlay').innerHTML = '' }

let toastT = 0
export function toast(msg: string, ms = 2600) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastT)
  toastT = window.setTimeout(() => t.classList.remove('show'), ms)
}
