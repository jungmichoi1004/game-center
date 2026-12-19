// v45.4 혜화 님 「아이폰에서 눌러서 마이크 켜기가 안 된다 · 허용해도 안 된다」
//  아이폰에서 마이크가 막히는 경우는 셋이다. 경우마다 할 일을 한 장으로 보여 준다(토스트 한 줄로는 따라 하기 어려움).
//   ① 카카오톡·네이버·인스타그램 같은 앱 안의 브라우저: 아이폰은 이런 곳에서 마이크를 주지 않는다 → Safari 로 열기
//   ② Safari 가 이 페이지에서 한 번 「허용 안 함」을 기억함: 설정에서 허용으로 바꿔도 페이지를 새로 열어야 적용 → 새로고침
//   ③ 그 밖(다른 앱이 마이크 사용 중 등)
const $ = (id: string) => document.getElementById(id)!
const UA = navigator.userAgent
export const isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
/** 앱 안 브라우저(카카오톡 등). 아이폰 일반 웹보기(WKWebView)는 Safari 표시가 없다 */
export function inAppName(): string | null {
  if (/KAKAOTALK/i.test(UA)) return '카카오톡'
  if (/NAVER\(inapp|NAVER/i.test(UA) && !/Whale/i.test(UA)) return '네이버'
  if (/Instagram/i.test(UA)) return '인스타그램'
  if (/FBAN|FBAV/i.test(UA)) return '페이스북'
  if (/\bLine\//i.test(UA)) return '라인'
  if (/BAND\//i.test(UA)) return '밴드'
  if (/DaumApps/i.test(UA)) return '다음'
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true
  if (isIOS && !standalone && !/Safari\//.test(UA)) return '앱'
  return null
}
export type MicFail = 'inapp' | 'denied' | 'other'
export function micFailKind(err: unknown): MicFail {
  if (inAppName()) return 'inapp'
  const n = (err as Error)?.name
  return n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'other'
}
let onReload: (() => void) | null = null
export function setMicReload(f: () => void) { onReload = f }
/** 마이크를 못 썼을 때 할 일 한 장 */
export function showMicHelp(kind: MicFail, err?: unknown) {
  const box = $('mic-help'), t = $('mh-text'), go = $('btn-mh-go') as HTMLButtonElement
  const app = inAppName()
  go.onclick = null
  if (kind === 'inapp') {
    t.innerHTML = ''
    t.append(`지금 ${app === '앱' ? '다른 앱' : app} 안의 브라우저로 열려 있어요. ${isIOS ? '아이폰은' : '이런 앱은'} 이런 곳에서 마이크를 막는 일이 많아요.`, document.createElement('br'),
      isIOS ? 'Safari(사파리)로 열면 목소리로 이야기할 수 있어요.' : '크롬 같은 브라우저로 열면 목소리로 이야기할 수 있어요.')
    if (app === '카카오톡') { go.textContent = isIOS ? 'Safari로 열기' : '브라우저로 열기'; go.onclick = () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) } }
    else { go.textContent = '주소 복사(사파리에 붙여 넣기)'; go.onclick = () => { void navigator.clipboard?.writeText(location.href).then(() => { go.textContent = '복사했어요 · 사파리 주소창에 붙여 넣어요' }, () => { go.textContent = location.href }) } }
  } else if (kind === 'denied') {
    t.innerHTML = ''
    t.append(isIOS ? '아이폰이 이 페이지의 마이크를 막아 두었어요(전에 「허용 안 함」을 눌렀거나 설정이 「거부」).' : '브라우저가 이 페이지의 마이크를 막아 두었어요.', document.createElement('br'),
      isIOS ? '① 주소창 왼쪽 「aA」(또는 ⚙︎) → 「웹 사이트 설정」 → 마이크 「허용」(또는 「묻기」)' : '① 주소창 왼쪽 자물쇠 → 권한 → 마이크 「허용」', document.createElement('br'),
      '② 아래 「새로고침」을 눌러요(바꾼 설정은 페이지를 새로 열어야 적용돼요). 걷던 자리는 그대로예요.', document.createElement('br'),
      '③ 다시 길벗에게 「목소리로」를 눌러요.')
    go.textContent = '새로고침'; go.onclick = () => { onReload?.() }
  } else {
    t.innerHTML = ''
    t.append('마이크를 켜지 못했어요. 다른 앱(전화·영상통화·녹음)이 마이크를 쓰고 있으면 닫고 다시 눌러 주세요.', document.createElement('br'), `(알림: ${(err as Error)?.name ?? '알 수 없음'})`)
    go.textContent = '새로고침'; go.onclick = () => { onReload?.() }
  }
  box.classList.remove('hide')
}
const bindClose = () => document.getElementById('btn-mh-close')?.addEventListener('click', () => $('mic-help').classList.add('hide'))
if (document.getElementById('btn-mh-close')) bindClose(); else document.addEventListener('DOMContentLoaded', bindClose)
