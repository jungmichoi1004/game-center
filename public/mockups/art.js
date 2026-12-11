// Shared game thumbnails (original SVG art) + logo for the portal mockups.
(function () {
  const g = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
  const blk = (x, y, s, f) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.22}" fill="url(#${f})"/><rect x="${x + s * 0.14}" y="${y + s * 0.12}" width="${s * 0.5}" height="${s * 0.1}" rx="${s * 0.05}" fill="#fff" fill-opacity=".38"/>`
  const ART = {
    logo: `<svg viewBox="0 0 120 120"><defs>${g('la', '#6EA8FF', '#3566D6')}${g('lb', '#6FE3F0', '#1A9BB3')}${g('lc', '#B49BFF', '#6D45D9')}${g('ld', '#FFE08A', '#D9A21E')}</defs>
      <path d="M33 37 L60 60 L87 37 M33 83 L60 60 L87 83" stroke="#A8B5C8" stroke-opacity=".45" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <rect x="14" y="18" width="38" height="38" rx="10" fill="url(#la)"/><rect x="14" y="64" width="38" height="38" rx="10" fill="url(#lc)"/>
      <rect x="68" y="64" width="38" height="38" rx="10" fill="url(#lb)"/><circle cx="87" cy="37" r="15" fill="url(#ld)"/>
      <circle cx="87" cy="37" r="22" fill="none" stroke="#E9B949" stroke-opacity=".5" stroke-width="2.4"/><circle cx="60" cy="60" r="4.2" fill="#F1F5F9"/></svg>`,
    blockflow: `<svg viewBox="0 0 120 120"><defs>${g('b1', '#6EA8FF', '#3566D6')}${g('b2', '#6FE3F0', '#1A9BB3')}${g('b3', '#B49BFF', '#6D45D9')}${g('b4', '#FFD27A', '#E09A2A')}${g('b5', '#FF9DC2', '#D9558D')}</defs>
      ${[[0,0,'b1'],[1,0,'b1'],[3,0,'b4'],[0,1,'b1'],[2,1,'b2'],[3,1,'b4'],[0,2,'b3'],[1,2,'b3'],[2,2,'b2'],[3,2,'b2'],[1,3,'b5'],[2,3,'b5']].map(([c,r,f]) => blk(14 + c * 23.5, 14 + r * 23.5, 21, f)).join('')}</svg>`,
    bubble: `<svg viewBox="0 0 120 120"><defs>${g('u1', '#7FD8FF', '#2A8FE0')}${g('u2', '#FFB5D2', '#E2558E')}${g('u3', '#C6B2FF', '#7653E0')}${g('u4', '#9BF0C4', '#2BB57A')}</defs>
      ${[[38,40,20,'u1'],[78,36,16,'u2'],[60,72,22,'u3'],[28,82,13,'u4'],[92,74,12,'u1'],[84,98,9,'u2']].map(([x,y,r,f]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${f})"/><ellipse cx="${x - r * 0.35}" cy="${y - r * 0.4}" rx="${r * 0.32}" ry="${r * 0.18}" fill="#fff" fill-opacity=".55"/>`).join('')}</svg>`,
    merge: `<svg viewBox="0 0 120 120"><defs>${g('m1', '#FFD27A', '#E09A2A')}${g('m2', '#FF9F6E', '#E0603A')}</defs>
      <rect x="12" y="20" width="38" height="38" rx="10" fill="url(#m1)"/><text x="31" y="47" font-size="22" font-weight="800" text-anchor="middle" fill="#fff" font-family="sans-serif">2</text>
      <rect x="12" y="64" width="38" height="38" rx="10" fill="url(#m1)"/><text x="31" y="91" font-size="22" font-weight="800" text-anchor="middle" fill="#fff" font-family="sans-serif">2</text>
      <path d="M56 61h14m-6-7 7 7-7 7" stroke="#A8B5C8" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="74" y="38" width="44" height="44" rx="12" fill="url(#m2)"/><text x="96" y="70" font-size="26" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">4</text></svg>`,
    memory: `<svg viewBox="0 0 120 120"><defs>${g('c1', '#8E9BFF', '#4C5BD9')}${g('c2', '#FFFFFF', '#E6ECF7')}</defs>
      <rect x="10" y="22" width="30" height="40" rx="7" fill="url(#c1)"/><rect x="45" y="22" width="30" height="40" rx="7" fill="url(#c2)"/><path d="M60 32l3.5 7 7.5 1-5.5 5 1.4 7.6L60 49l-6.9 3.6 1.4-7.6-5.5-5 7.5-1z" fill="#F0BE4A"/>
      <rect x="80" y="22" width="30" height="40" rx="7" fill="url(#c1)"/><rect x="10" y="68" width="30" height="40" rx="7" fill="url(#c1)"/>
      <rect x="45" y="68" width="30" height="40" rx="7" fill="url(#c1)"/><rect x="80" y="68" width="30" height="40" rx="7" fill="url(#c2)"/><path d="M95 78l3.5 7 7.5 1-5.5 5 1.4 7.6L95 95l-6.9 3.6 1.4-7.6-5.5-5 7.5-1z" fill="#F0BE4A"/>
      ${[[25,42],[95,42],[25,88],[60,88]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#fff" fill-opacity=".35"/>`).join('')}</svg>`,
    rhythm: `<svg viewBox="0 0 120 120"><defs>${g('r1', '#6FE3F0', '#1A9BB3')}${g('r2', '#B49BFF', '#6D45D9')}</defs>
      ${[18, 34, 50].map((r, i) => `<circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#r${i % 2 + 1})" stroke-width="3" stroke-opacity="${0.9 - i * 0.25}"/>`).join('')}
      ${[[22,0.5],[34,0.8],[46,1],[58,0.65],[70,0.9],[82,0.55],[94,0.75]].map(([x,h]) => `<rect x="${x}" y="${60 - 18 * h}" width="6" height="${36 * h}" rx="3" fill="#fff" fill-opacity=".85"/>`).join('')}</svg>`,
  }
  window.GAMES = [
    { id: 'blockflow', name: 'BLOCK FLOW', ko: '블록 플로우', tag: '블록 퍼즐', area: '공간지각 · 전략', desc: '세 개의 블록을 8×8 판에 배치해 가로·세로 줄을 완성하세요. 시간제한 없이 내 속도로 즐기는 퍼즐입니다.', status: 'live', color: '#4C8DFF', time: '5~10분' },
    { id: 'memory', name: 'MEMORY', ko: '메모리', tag: '카드 기억', area: '기억력 · 집중', desc: '뒤집힌 카드의 위치를 기억해 같은 그림을 찾아보세요.', status: 'soon', color: '#6B78F0', time: '3~5분' },
    { id: 'bubble', name: 'BUBBLE', ko: '버블', tag: '색 맞추기', area: '순발력 · 색 구분', desc: '같은 색 버블을 세 개 이상 이어 터뜨리는 가벼운 게임입니다.', status: 'soon', color: '#E2558E', time: '3~5분' },
    { id: 'merge', name: 'MERGE', ko: '머지', tag: '숫자 합치기', area: '계획력 · 수 감각', desc: '같은 숫자를 합쳐 더 큰 수를 만들어 가는 전략 퍼즐입니다.', status: 'soon', color: '#E0803A', time: '5분' },
    { id: 'rhythm', name: 'RHYTHM', ko: '리듬', tag: '리듬 터치', area: '집중력 · 리듬감', desc: '음악에 맞춰 화면을 터치하며 리듬을 이어가세요.', status: 'soon', color: '#1A9BB3', time: '2~3분' },
  ]
  window.ART = ART
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-art]').forEach((el) => { el.innerHTML = ART[el.dataset.art] || '' })
  })
})()
