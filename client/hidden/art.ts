/** 숨은그림 — small flat SVG art (돋보기 · 별 · 하트 · 아이콘). 까꿍이는 버블바다와 같은 복어. */
export { puffer } from '../bubble/art'
const INK = '#4A3426'
export const svg = (w: number, h: number, inner: string, cls = '') => `<svg ${cls ? `class="${cls}" ` : ''}width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`
export function star(on: boolean, size = 22): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="${on ? '#FFC53D' : '#E6D7BF'}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`
}
export const stars = (n: number, size = 18) => [0, 1, 2].map((i) => star(i < n, size)).join('')
export function heart(on: boolean, size = 22): string {
  return `<svg class="${on ? '' : 'off'}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.8-8 10.6-8 10.6z" fill="#E8574B" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`
}
export function magnifier(size = 96): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <path d="M62 64l24 24" stroke="${INK}" stroke-width="15" stroke-linecap="round"/><path d="M62 64l24 24" stroke="#C9773A" stroke-width="9" stroke-linecap="round"/>
    <circle cx="40" cy="40" r="28" fill="#DFF3FB" fill-opacity=".75" stroke="${INK}" stroke-width="5"/><circle cx="40" cy="40" r="22" fill="none" stroke="#FFC53D" stroke-width="4"/>
    <path d="M27 31a16 16 0 0 1 12-9" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`
}
export const XMARK = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="#fff" stroke="${INK}" stroke-width="3"/><path d="M16 16l16 16M32 16L16 32" stroke="#E8574B" stroke-width="5" stroke-linecap="round"/></svg>`
export const I = {
  back: '<svg class="ico" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  gear: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  lock: '<svg class="ico" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  bulb: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  zin: '<svg class="ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6"/></svg>',
  zout: '<svg class="ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21M7.5 10.5h6"/></svg>',
  play: '<svg class="ico" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/></svg>',
  redo: '<svg class="ico" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>',
  eye: '<svg class="ico" viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  diff: '<svg class="ico" viewBox="0 0 24 24"><rect x="2.5" y="5" width="8.5" height="14" rx="2"/><rect x="13" y="5" width="8.5" height="14" rx="2"/><circle cx="17.2" cy="12" r="2"/></svg>',
  find: '<svg class="ico" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
  heart: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.8-8 10.6-8 10.6z"/></svg>',
}
