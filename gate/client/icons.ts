// 단순한 선 아이콘(SVG). 이모지 대신 사용해 기기마다 모양이 달라지지 않게 한다.
const svg = (d: string, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`
export const ICON = {
  play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>'),
  pause: svg('<rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none"/>'),
  palms: svg('<path d="M12 21V8.5c0-2 1-4.5 2-5.5.6 1 1 2.6 1 4v5.5l2.6 3.2c.5.6.7 1.4.5 2.1L17.5 21"/><path d="M12 21V8.5c0-2-1-4.5-2-5.5-.6 1-1 2.6-1 4v5.5l-2.6 3.2c-.5.6-.7 1.4-.5 2.1l.6 3.2"/>'),
  eye: svg('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  person: svg('<circle cx="12" cy="6.5" r="2.8"/><path d="M6.5 21c.4-4.6 2.3-8 5.5-8s5.1 3.4 5.5 8"/>'),
  left: svg('<path d="M14.5 6l-6 6 6 6"/>'),
  right: svg('<path d="M9.5 6l6 6-6 6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2"/><circle cx="12" cy="12" r="7"/>'),
  lotus: svg('<path d="M12 19c-3.5 0-7-1.8-8.5-5 2.5-.4 5 .4 6.5 2"/><path d="M12 19c3.5 0 7-1.8 8.5-5-2.5-.4-5 .4-6.5 2"/><path d="M12 19c-2-1.6-3-4-3-6.5S10.3 7.3 12 5c1.7 2.3 3 5 3 7.5s-1 4.9-3 6.5z"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  sound: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>'),
  mute: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
}
