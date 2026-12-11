/** Shared avatar palette (game + portal). */
export const AVATAR_COLORS = ['#4C8DFF', '#2EC4D9', '#8C6CF0', '#3CC78A', '#FF9A4D', '#F06A9F', '#F0BE4A', '#5B7FA8', '#E07A5F', '#81B29A', '#9D8DF1', '#56CFE1']
export const AVATAR_GLYPHS = ['◆', '●', '▲', '■', '★', '♥', '✦', '⬢', '✚', '◐', '❖', '✿']

export function avatarHtml(i: number, cls = 'avatar'): string {
  const k = ((i % 12) + 12) % 12
  return `<span class="${cls}" style="--av:${AVATAR_COLORS[k]}">${AVATAR_GLYPHS[k]}</span>`
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
