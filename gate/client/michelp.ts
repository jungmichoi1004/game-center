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
  if (/Android/.test(UA) && /; wv\)/.test(UA)) return '앱'   // 안드로이드 앱 속 웹보기(마이크 허락 창을 띄우지 못하는 앱이 많다)
  if (isIOS && !isStandalone() && !/Safari\//.test(UA)) return '앱'
  return null
}
/** 홈 화면에 깐 웹앱으로 열림(주소창 없음) */
export function isStandalone() {
  return (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: minimal-ui)').matches
}
export const isAndroid = /Android/.test(UA)
export type MicFail = 'inapp' | 'denied' | 'other'
export function micFailKind(err: unknown): MicFail {
  if (inAppName()) return 'inapp'
  const n = (err as Error)?.name
  return n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'other'
}
let onReload: (() => void) | null = null
export function setMicReload(f: () => void) { onReload = f }
/** 아이폰의 다른 브라우저(크롬 등): 마이크는 「설정」 앱의 그 앱 칸에서 켠다(주소창 aA 가 없다) */
export function iosBrowser(): string | null {
  if (!isIOS) return null
  if (/CriOS/.test(UA)) return 'Chrome'
  if (/FxiOS/.test(UA)) return 'Firefox'
  if (/EdgiOS/.test(UA)) return 'Edge'
  if (/Whale/i.test(UA)) return '웨일'
  if (/SamsungBrowser/.test(UA)) return '삼성 인터넷'
  return null
}
const br = () => document.createElement('br')
/** 마이크를 못 썼을 때 할 일 한 장. retry = 이 손길에서 마이크를 다시 물어보기(대화는 그대로) */
export function showMicHelp(kind: MicFail, err?: unknown, retry?: () => Promise<boolean>) {
  const box = $('mic-help'), t = $('mh-text'), go = $('btn-mh-go') as HTMLButtonElement, alt = $('btn-mh-alt') as HTMLButtonElement
  const app = inAppName(), other = iosBrowser()
  go.onclick = null; alt.onclick = null; alt.classList.add('hide'); go.disabled = false
  t.innerHTML = ''
  const retryBtn = (b: HTMLButtonElement) => {
    b.textContent = '🎙 마이크 다시 켜기'
    b.onclick = () => {
      if (!retry) return
      b.disabled = true; b.textContent = '마이크를 켜는 중…'
      void retry().then(ok => {
        b.disabled = false
        if (ok) { box.classList.add('hide'); return }
        b.textContent = '🎙 마이크 다시 켜기'
        note.textContent = '아직 막혀 있어요 · 위 순서대로 마이크를 「허용」으로 바꾼 뒤 다시 눌러 주세요'
      })
    }
  }
  const note = document.createElement('b'); note.className = 'mh-note'
  if (kind === 'inapp') {
    t.append(`지금 ${app === '앱' ? '다른 앱' : app} 안에서 열려 있어요. ${isIOS ? '아이폰은' : '이런 앱은'} 이런 곳에서 마이크를 막는 일이 많아요.`, br(),
      isIOS ? 'Safari(사파리)로 열면 목소리로 이야기할 수 있어요.' : '크롬 같은 브라우저로 열면 목소리로 이야기할 수 있어요.')
    if (app === '카카오톡') { go.textContent = isIOS ? 'Safari로 열기' : '브라우저로 열기'; go.onclick = () => { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href) } }
    else if (isAndroid) { go.textContent = 'Chrome으로 열기'; go.onclick = () => { location.href = `intent://${location.host}${location.pathname}${location.search}${location.hash}#Intent;scheme=https;package=com.android.chrome;end` } }
    else { go.textContent = '주소 복사(사파리에 붙여 넣기)'; go.onclick = () => { void navigator.clipboard?.writeText(location.href).then(() => { go.textContent = '복사했어요 · 사파리 주소창에 붙여 넣어요' }, () => { go.textContent = location.href }) } }
  } else if (kind === 'denied') {
    const pwa = isStandalone()
    if (other) {
      t.append(`아이폰이 ${other} 앱의 마이크를 막아 두었어요.`, br(),
        `① 아이폰 「설정」 앱을 열어요 → 아래로 내려 「${other}」 → 「마이크」를 켜요`, br(),
        `② 다시 ${other} 로 돌아와 아래 「마이크 다시 켜기」를 눌러요`)
    } else if (isIOS) {
      t.append(pwa ? '홈 화면에 깐 게임이라 주소창이 없어요. 아이폰 설정에서 켜요.' : '아이폰 Safari 가 이 게임의 마이크를 막아 두었어요.', br(),
        pwa ? '① 아이폰 「설정」 앱 → 「앱」 → 「Safari」 → 아래쪽 「마이크」 → 「허용」(또는 「묻기」)'
          : '① 주소창 왼쪽 「aA」 → 「웹 사이트 설정」 → 「마이크」 → 「허용」 (없으면: 「설정」 앱 → 「앱」 → 「Safari」 → 「마이크」 → 「허용」)', br(),
        '② 게임으로 돌아와 아래 「마이크 다시 켜기」를 눌러요 · 대화는 그대로예요', br(),
        pwa ? '③ 그래도 안 되면 게임을 완전히 닫고(위로 밀어 끄기) 다시 열어요' : '③ 그래도 안 되면 「새로고침」 뒤 다시 「목소리로」를 눌러요')
    } else if (isAndroid) {
      // 안드로이드 크롬: 한 번 「차단」하거나 허락 창을 몇 번 닫으면 다시 묻지 않고 바로 막는다(다른 앱처럼 창이 뜨지 않는 까닭)
      t.append(pwa ? '전에 이 게임의 마이크를 「차단」해 두어서, 이제는 허락 창을 띄우지 않고 바로 막혀요. 홈 화면 웹앱이라 주소창이 없으니 크롬에서 풀어요.' : '전에 이 게임의 마이크를 「차단」해 두어서, 이제는 허락 창을 띄우지 않고 바로 막혀요.', br(),
        /SamsungBrowser/.test(UA) ? '① 삼성 인터넷 앱 → 아래 ≡ → 「설정」 → 「사이트 및 다운로드」 → 「사이트 권한」 → 「마이크」' :
        pwa ? '① 크롬(Chrome) 앱을 열어요 → 오른쪽 위 ⋮ → 「설정」 → 「사이트 설정」 → 「마이크」' : '① 주소창 왼쪽 ⓘ(또는 자물쇠) → 「권한」 → 「마이크」', br(),
        pwa ? `② 「차단됨」 목록의 ${location.host} 을 눌러 「허용」` : '② 「허용」으로 바꿔요', br(),
        '③ 게임으로 돌아와 아래 「마이크 다시 켜기」를 눌러요 · 대화는 그대로예요', br(),
        `(휴대폰 「설정」 → 「애플리케이션」 → 「${/SamsungBrowser/.test(UA) ? '삼성 인터넷' : 'Chrome'}」 → 「권한」 → 「마이크」도 「허용」이어야 해요)`)
    } else {
      t.append('브라우저가 이 게임의 마이크를 막아 두었어요.', br(),
        '① 주소창 왼쪽 자물쇠(또는 ⓘ) → 권한 → 마이크 「허용」', br(),
        '② 아래 「마이크 다시 켜기」를 눌러요 · 대화는 그대로예요')
    }
    if (retry) { retryBtn(go); alt.textContent = '새로고침(지금 대화는 끝나요)'; alt.onclick = () => { onReload?.() }; alt.classList.remove('hide') }
    else { go.textContent = '새로고침'; go.onclick = () => { onReload?.() } }
  } else {
    t.append('마이크를 켜지 못했어요. 전화·영상통화·녹음 같은 다른 앱이 마이크를 쓰고 있으면 닫고 다시 눌러 주세요.')
    if (retry) retryBtn(go); else { go.textContent = '새로고침'; go.onclick = () => { onReload?.() } }
  }
  t.append(br(), note)
  const info = document.createElement('small'); info.className = 'mh-info'
  info.textContent = `(${other ?? app ?? (isIOS ? 'Safari' : isAndroid ? (/SamsungBrowser/.test(UA) ? '삼성 인터넷' : 'Chrome') : '브라우저')}${isStandalone() ? ' · 홈 화면 웹앱' : ''} · ${(err as Error)?.name ?? '알 수 없음'})`
  // 아직 「묻기」 상태면(허락 창을 닫았을 뿐) 단추 한 번이면 창이 다시 뜬다
  void (navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(st => { if (st.state === 'prompt' && kind === 'denied') note.textContent = '「마이크 다시 켜기」를 누르면 허락 창이 떠요 · 「허용」을 눌러 주세요' }, () => {}))
  t.append(br(), info)
  box.classList.remove('hide')
}
const bindClose = () => document.getElementById('btn-mh-close')?.addEventListener('click', () => $('mic-help').classList.add('hide'))
if (document.getElementById('btn-mh-close')) bindClose(); else document.addEventListener('DOMContentLoaded', bindClose)
