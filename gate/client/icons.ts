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
  lamp: svg('<path d="M12 3.5c-2.2 2.6-3.5 4.6-3.5 6.6a3.5 3.5 0 007 0c0-2-1.3-4-3.5-6.6z"/><path d="M9 17h6M10 20h4M12 13.6V17"/>'),
  flag: svg('<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2 3.7 2 3.7h-11"/>'),
  friends: svg('<circle cx="8.5" cy="8" r="2.6"/><circle cx="16" cy="9" r="2.2"/><path d="M3.5 19c.4-3.6 2.3-6 5-6s4.6 2.4 5 6M13.5 14.2c.8-.7 1.6-1 2.5-1 2.2 0 3.7 2 4 5"/>'),
  map: svg('<path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
  book: svg('<path d="M4.5 5.5c2.5-1 5-1 7.5.8v13c-2.5-1.8-5-1.8-7.5-.8z"/><path d="M19.5 5.5c-2.5-1-5-1-7.5.8v13c2.5-1.8 5-1.8 7.5-.8z"/>'),
  race: svg('<path d="M5 20l4-7 3 3 3-6 4 10"/><circle cx="15" cy="5.5" r="2"/>'),
  box: svg('<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  sound: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>'),
  mute: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
}
