/**
 * Original SVG thumbnails for BRAIN TOUCH games + the brand mark.
 * Every call takes a `uid` so gradient ids are unique per instance —
 * duplicate ids break gradients when the first instance lives in a hidden
 * (display:none) panel.
 */
const lg = (id: string, a: string, b: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`

const svg = (inner: string) => `<svg viewBox="0 0 120 120" width="120" height="120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${inner}</svg>`

export function logoArt(uid: string): string {
  const u = (k: string) => `lg-${uid}-${k}`
  return svg(`<defs>${lg(u('a'), '#6EA8FF', '#3566D6')}${lg(u('b'), '#6FE3F0', '#1A9BB3')}${lg(u('c'), '#B49BFF', '#6D45D9')}${lg(u('d'), '#FFE08A', '#D9A21E')}</defs>
    <path d="M33 37 L60 60 L87 37 M33 83 L60 60 L87 83" stroke="#A8B5C8" stroke-opacity=".45" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <rect x="14" y="18" width="38" height="38" rx="10" fill="url(#${u('a')})"/><rect x="14" y="64" width="38" height="38" rx="10" fill="url(#${u('c')})"/>
    <rect x="68" y="64" width="38" height="38" rx="10" fill="url(#${u('b')})"/><circle cx="87" cy="37" r="15" fill="url(#${u('d')})"/>
    <circle cx="87" cy="37" r="22" fill="none" stroke="#E9B949" stroke-opacity=".5" stroke-width="2.4"/><circle cx="60" cy="60" r="4.2" fill="#F1F5F9"/>`)
}

export function gameArt(id: string, uid: string): string {
  const u = (k: string) => `${id}-${uid}-${k}`
  switch (id) {
    case 'blockflow': {
      const blk = (c: number, r: number, f: string) => {
        const x = 14 + c * 23.5, y = 14 + r * 23.5, s = 21
        return `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.22}" fill="url(#${u(f)})"/><rect x="${x + 3}" y="${y + 2.5}" width="${s * 0.5}" height="2.1" rx="1" fill="#fff" fill-opacity=".38"/>`
      }
      const cells: [number, number, string][] = [[0,0,'a'],[1,0,'a'],[3,0,'d'],[0,1,'a'],[2,1,'b'],[3,1,'d'],[0,2,'c'],[1,2,'c'],[2,2,'b'],[3,2,'b'],[1,3,'e'],[2,3,'e']]
      return svg(`<defs>${lg(u('a'), '#6EA8FF', '#3566D6')}${lg(u('b'), '#6FE3F0', '#1A9BB3')}${lg(u('c'), '#B49BFF', '#6D45D9')}${lg(u('d'), '#FFD27A', '#E09A2A')}${lg(u('e'), '#FF9DC2', '#D9558D')}</defs>${cells.map(([c, r, f]) => blk(c, r, f)).join('')}`)
    }
    case 'stroop': {
      const tile = (x: number, y: number, r: number, a: string, b: string, t: string, col: string) =>
        `<g transform="rotate(${r} ${x + 22} ${y + 18})"><rect x="${x}" y="${y}" width="44" height="36" rx="9" fill="url(#${u(a)})"/><rect x="${x + 5}" y="${y + 3}" width="22" height="3" rx="1.5" fill="#fff" fill-opacity=".4"/><text x="${x + 22}" y="${y + 25}" font-size="15" font-weight="900" text-anchor="middle" fill="${col}" font-family="sans-serif">${t}</text></g>`
      return svg(`<defs>${lg(u('a'), '#FFFFFF', '#E6E1FF')}${lg(u('b'), '#FF8A96', '#E23B4E')}${lg(u('c'), '#64A8FF', '#2A63D6')}${lg(u('d'), '#4BE596', '#16A35A')}</defs>
        ${tile(10, 18, -9, 'a', '', '파랑', '#2DBE6E')}${tile(64, 12, 8, 'a', '', '노랑', '#E23B4E')}
        <rect x="18" y="66" width="38" height="38" rx="11" fill="url(#${u('b')})"/><rect x="64" y="66" width="38" height="38" rx="11" fill="url(#${u('c')})"/>
        <circle cx="37" cy="85" r="7" fill="#fff" fill-opacity=".9"/><rect x="76" y="78" width="14" height="14" rx="2.5" fill="#fff" fill-opacity=".9"/>`)
    }
    case 'bubble': {
      // 버블바다: sea bubbles with white symbols + a small puffer (까꿍이)
      const b: [number, number, number, string, string][] = [[34,40,18,'a','h'],[76,30,15,'b','f'],[90,64,13,'c','s'],[30,84,12,'d','l']]
      const sym = (k: string, x: number, y: number, r: number) =>
        k === 'h' ? `<path d="M${x} ${y + r * 0.32}c-${r * 0.5}-${r * 0.3}-${r * 0.5}-${r * 0.74}-${r * 0.22}-${r * 0.74}c${r * 0.12} 0 ${r * 0.2} ${r * 0.08} ${r * 0.22} ${r * 0.18}c${r * 0.02}-${r * 0.1} ${r * 0.1}-${r * 0.18} ${r * 0.22}-${r * 0.18}c${r * 0.28} 0 ${r * 0.28} ${r * 0.44}-${r * 0.22} ${r * 0.74}z" fill="#fff"/>`
        : k === 'f' ? `<ellipse cx="${x}" cy="${y}" rx="${r * 0.32}" ry="${r * 0.18}" fill="#fff"/>`
        : k === 's' ? `<circle cx="${x}" cy="${y}" r="${r * 0.22}" fill="#fff"/>`
        : `<path d="M${x - r * 0.26} ${y + r * 0.26}C${x - r * 0.3} ${y - r * 0.2} ${x} ${y - r * 0.32} ${x + r * 0.3} ${y - r * 0.3}C${x + r * 0.3} ${y + r * 0.04} ${x + r * 0.1} ${y + r * 0.3} ${x - r * 0.26} ${y + r * 0.26}z" fill="#fff"/>`
      let spikes = ''
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI * 2) / 12
        spikes += `<path d="M${(78 + Math.cos(a - 0.2) * 17).toFixed(1)} ${(92 + Math.sin(a - 0.2) * 17).toFixed(1)}L${(78 + Math.cos(a) * 23).toFixed(1)} ${(92 + Math.sin(a) * 23).toFixed(1)}L${(78 + Math.cos(a + 0.2) * 17).toFixed(1)} ${(92 + Math.sin(a + 0.2) * 17).toFixed(1)}z" fill="#FFB21E" stroke="#0B2E4F" stroke-width="1.6" stroke-linejoin="round"/>`
      }
      return svg(`<defs>${lg(u('a'), '#FF8FA6', '#D9304C')}${lg(u('b'), '#8CC6FF', '#2F7FE0')}${lg(u('c'), '#FFE38A', '#E0A400')}${lg(u('d'), '#8DF0B6', '#22A85E')}</defs>${b
        .map(([x, y, r, f, k]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${u(f)})" stroke="#0B2E4F" stroke-width="2"/><ellipse cx="${x - r * 0.35}" cy="${y - r * 0.42}" rx="${r * 0.3}" ry="${r * 0.16}" fill="#fff" fill-opacity=".6"/>${sym(k, x, y + 1, r)}`)
        .join('')}${spikes}<circle cx="78" cy="92" r="18" fill="#FFD84D" stroke="#0B2E4F" stroke-width="2.2"/><circle cx="72" cy="89" r="4.6" fill="#fff" stroke="#0B2E4F" stroke-width="1.4"/><circle cx="84" cy="89" r="4.6" fill="#fff" stroke="#0B2E4F" stroke-width="1.4"/><circle cx="73" cy="90" r="2.2" fill="#0B2E4F"/><circle cx="85" cy="90" r="2.2" fill="#0B2E4F"/><path d="M74 97q4 4 8 0" fill="none" stroke="#0B2E4F" stroke-width="1.8" stroke-linecap="round"/>`)
    }
    case 'gate':
      // 불사의 문: 일주문 그림 (gate/public/assets/gate.webp 축소본)
      return svg(`<circle cx="60" cy="40" r="26" fill="#FFD9A0" fill-opacity=".55"/><image href="/static/shots/gate-mark.webp" x="4" y="4" width="112" height="112"/>`)
    case 'meditation': {
      // 포켓명상: 숨 따라 커지는 동그라미 + 함께 앉은 사람들
      return svg(`<defs><radialGradient id="${u('o')}" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#FFFDF0"/><stop offset=".35" stop-color="#DDF1F8"/><stop offset="1" stop-color="#6FB1D3"/></radialGradient></defs>
        <circle cx="60" cy="52" r="40" fill="none" stroke="#BFE6F5" stroke-opacity=".28" stroke-width="2.5"/><circle cx="60" cy="52" r="31" fill="none" stroke="#BFE6F5" stroke-opacity=".5" stroke-width="2.5"/>
        <circle cx="60" cy="52" r="22" fill="url(#${u('o')})"/>
        <g fill="#0B1A2E" fill-opacity=".9"><circle cx="24" cy="88" r="7"/><path d="M12 108q1-14 12-15t12 15z"/><circle cx="60" cy="92" r="8"/><path d="M47 112q1-16 13-17t13 17z"/><circle cx="96" cy="88" r="7"/><path d="M84 108q1-14 12-15t12 15z"/></g>
        <g fill="#BFE6F5"><circle cx="24" cy="81" r="2.2"/><circle cx="60" cy="84" r="2.4"/><circle cx="96" cy="81" r="2.2"/></g>`)
    }
    case 'merge':
      return svg(`<defs>${lg(u('a'), '#FFD27A', '#E09A2A')}${lg(u('b'), '#FF9F6E', '#E0603A')}</defs>
        <rect x="12" y="20" width="38" height="38" rx="10" fill="url(#${u('a')})"/><text x="31" y="47" font-size="22" font-weight="800" text-anchor="middle" fill="#fff" font-family="sans-serif">2</text>
        <rect x="12" y="64" width="38" height="38" rx="10" fill="url(#${u('a')})"/><text x="31" y="91" font-size="22" font-weight="800" text-anchor="middle" fill="#fff" font-family="sans-serif">2</text>
        <path d="M56 61h14m-6-7 7 7-7 7" stroke="#A8B5C8" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="74" y="38" width="44" height="44" rx="12" fill="url(#${u('b')})"/><text x="96" y="70" font-size="26" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">4</text>`)
    case 'memory': {
      const star = (x: number, y: number) => `<path transform="translate(${x - 60} ${y - 32})" d="M60 32l3.5 7 7.5 1-5.5 5 1.4 7.6L60 49l-6.9 3.6 1.4-7.6-5.5-5 7.5-1z" fill="#F0BE4A"/>`
      const back = (x: number, y: number) => `<rect x="${x}" y="${y}" width="30" height="40" rx="7" fill="url(#${u('a')})"/><circle cx="${x + 15}" cy="${y + 20}" r="5" fill="#fff" fill-opacity=".35"/>`
      const front = (x: number, y: number) => `<rect x="${x}" y="${y}" width="30" height="40" rx="7" fill="url(#${u('b')})"/>${star(x + 15, y + 10)}`
      return svg(`<defs>${lg(u('a'), '#8E9BFF', '#4C5BD9')}${lg(u('b'), '#FFFFFF', '#E6ECF7')}</defs>${back(10, 22)}${front(45, 22)}${back(80, 22)}${back(10, 68)}${back(45, 68)}${front(80, 68)}`)
    }
    case 'hidden': {
      // 숨은그림: 액자 속 그림 + 돋보기
      return svg(`<defs>${lg(u('a'), '#FFF4E0', '#FCE0B8')}${lg(u('b'), '#8ED6F5', '#4FA9DA')}</defs>
        <rect x="12" y="16" width="80" height="62" rx="10" fill="url(#${u('a')})" stroke="#4A3426" stroke-width="3.5"/>
        <rect x="18" y="22" width="68" height="34" rx="5" fill="url(#${u('b')})"/>
        <path d="M18 56l18-18 14 12 10-8 26 14z" fill="#5DBB6A"/><circle cx="72" cy="31" r="6" fill="#FFC53D"/>
        <rect x="24" y="62" width="22" height="9" rx="3" fill="#FF8A3D"/><rect x="52" y="62" width="28" height="9" rx="3" fill="#E8D3B2"/>
        <path d="M84 86l20 20" stroke="#4A3426" stroke-width="12" stroke-linecap="round"/><path d="M84 86l20 20" stroke="#C9773A" stroke-width="6.5" stroke-linecap="round"/>
        <circle cx="72" cy="74" r="20" fill="#DFF3FB" fill-opacity=".8" stroke="#4A3426" stroke-width="4"/><circle cx="72" cy="74" r="15" fill="none" stroke="#FFC53D" stroke-width="3"/>
        <path d="M63 67a10 10 0 0 1 8-6" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>`)
    }
    case 'rhythm': {
      const bars: [number, number][] = [[22,0.5],[34,0.8],[46,1],[58,0.65],[70,0.9],[82,0.55],[94,0.75]]
      return svg(`<defs>${lg(u('a'), '#6FE3F0', '#1A9BB3')}${lg(u('b'), '#B49BFF', '#6D45D9')}</defs>${[18, 34, 50]
        .map((r, i) => `<circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#${u(i % 2 ? 'b' : 'a')})" stroke-width="3" stroke-opacity="${0.9 - i * 0.25}"/>`)
        .join('')}${bars.map(([x, h]) => `<rect x="${x}" y="${60 - 18 * h}" width="6" height="${36 * h}" rx="3" fill="#fff" fill-opacity=".85"/>`).join('')}`)
    }
    default:
      return svg('<rect x="20" y="20" width="80" height="80" rx="18" fill="#2A3956"/>')
  }
}
