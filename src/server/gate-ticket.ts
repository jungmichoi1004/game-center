/**
 * 불사의 문 입장권 (2026-12-17 대표님 결정: 트레이닝센터를 거쳐 입장).
 *  - 원브레인월드 회원이 트레이닝센터에서 「불사의 문」을 누르면 이 서버가 짧은 입장권을 서명해 준다.
 *  - 입장권 = base64url(JSON) + "." + base64url(HMAC-SHA256(GATE_TICKET_SECRET, 앞부분))
 *    JSON = { aud: "gate", sub: <월드 sub>, nick, exp(ms) } — 불사의 문 서버(gate/functions/api)가 같은 키로 확인한다.
 *  - 원브레인월드 코드는 건드리지 않는다. 키 값은 코드·로그에 남기지 않는다.
 */
export const GATE_URL_DEFAULT = 'https://gate-of-wisdom.pages.dev/'
export const GATE_TICKET_TTL_MS = 5 * 60 * 1000

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function signGateTicket(secret: string, sub: string, nick: string, now = Date.now()): Promise<string> {
  const enc = new TextEncoder()
  const head = b64u(enc.encode(JSON.stringify({ aud: 'gate', sub, nick: nick.slice(0, 20), exp: now + GATE_TICKET_TTL_MS })))
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(head)))
  return head + '.' + b64u(sig)
}

/** 입장 주소(입장권은 # 뒤에 → 서버 로그·Referer 에 남지 않음) */
export function gateUrl(base: string | undefined, ticket: string) {
  const u = (base && /^https:\/\//.test(base) ? base : GATE_URL_DEFAULT).replace(/#.*$/, '')
  return u + '#t=' + ticket
}
