/** Shared avatar palette (game + portal). */
export const AVATAR_COLORS = ['#4C8DFF', '#2EC4D9', '#8C6CF0', '#3CC78A', '#FF9A4D', '#F06A9F', '#F0BE4A', '#5B7FA8', '#E07A5F', '#81B29A', '#9D8DF1', '#56CFE1']
export const AVATAR_GLYPHS = ['◆', '●', '▲', '■', '★', '♥', '✦', '⬢', '✚', '◐', '❖', '✿']

/** 원브레인월드 캐릭터 종류 (월드 입장권 char_id) — 센터도 같은 형식만 쓴다 */
export const CHAR_ID_RE = /^[a-z0-9_]{1,24}$/
export const WORLD_CHAR_BASE = 'https://world.ilovebrain.kr/static/metaverse/char_'

/**
 * 월드 캐릭터 얼굴을 동그라미 안에 덮는다 (2026-12-13 A안).
 *  그림 160x224 의 왼쪽 위 (7,2) 에서 29x29 를 잘라 원 크기에 맞춰 확대 → 비율만 쓰므로 어느 크기의 원에도 맞음
 *  (허브 52px 원: 배경 288x403, 위치 -13,-3 과 같은 비율). 그림이 안 오면(404 등) 덮개째 지워 기본 표시로 돌아감.
 *  부모 요소에 position(relative/absolute) 이 있어야 한다.
 */
export function faceHtml(charId?: string | null): string {
  if (!charId || !CHAR_ID_RE.test(charId)) return ''
  return `<span class="cf-wrap" aria-hidden="true" style="position:absolute;inset:0;border-radius:50%;overflow:hidden;background:var(--av,#24335a);pointer-events:none"><img alt="" src="${WORLD_CHAR_BASE}${charId}.webp" referrerpolicy="no-referrer" decoding="async" onerror="this.parentNode&&this.parentNode.remove()" style="position:absolute;left:-24.138%;top:-6.897%;width:551.72%;max-width:none;height:auto;image-rendering:pixelated;image-rendering:crisp-edges"></span>`
}

export function avatarHtml(i: number, cls = 'avatar', charId?: string | null): string {
  const k = ((i % 12) + 12) % 12
  return `<span class="${cls}" style="--av:${AVATAR_COLORS[k]}">${AVATAR_GLYPHS[k]}${faceHtml(charId)}</span>`
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}
