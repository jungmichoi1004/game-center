// v36 혜화 님: 「플레이하다 보면 화면이 어두워지면서 꺼진다」 — 걷는 동안에는 휴대폰 화면이 꺼지지 않게 한다.
//   1) Screen Wake Lock(아이폰 Safari 16.4+, 안드로이드 Chrome) 2) 안 되면 소리 없는 아주 작은 영상을 반복 재생(옛 아이폰·인앱 브라우저)
//   화면이 다시 보이면(다른 앱 갔다 오기·잠금 해제) 다시 요청한다. 반드시 터치 안에서 처음 켠다.
type Sentinel = { released: boolean; release: () => Promise<void>; addEventListener: (t: 'release', f: () => void) => void }
let pending: Promise<boolean> | null = null
let want = false, lock: Sentinel | null = null, video: HTMLVideoElement | null = null, url = '', lockErr = '', vidErr = ''

async function lockOn(): Promise<boolean> {
  const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock
  if (!wl) { lockErr = '지원 안 함'; return false }
  try {
    lock = await wl.request('screen'); lockErr = ''
    lock.addEventListener('release', () => { lock = null; if (want && !document.hidden) setTimeout(() => void apply(), 300) })   // v45.3 놓치면 곧 다시
    return true
  } catch (e) { lockErr = (e as Error)?.name || '거절'; return false }
}
function videoOn() {
  if (!url) return
  if (!video) {
    video = document.createElement('video')
    // v47.11 혜화 님 「자동 걷기·달리기 중 화면을 안 만지면 꺼진다」: 아이폰은 소리 끈(muted) 영상을 「재생 중인 미디어」로 치지 않아 자동 잠금이 그대로 왔다
    //  → NoSleep.js 와 같이 소리 켠(소리 줄은 무음) 영상을 터치 안에서 튼다. 아이폰 홈 화면 앱(18.4 전)은 Wake Lock 이 듣지 않아 이 영상이 유일한 방법
    video.setAttribute('playsinline', ''); video.setAttribute('title', '불사의 문'); video.muted = false; video.loop = true
    video.setAttribute('aria-hidden', 'true')
    // v46.5 홈 화면 앱(아이폰 18.4 전)은 Wake Lock 이 듣지 않아 영상에 기대는데, 화면 뒤(z-index -1)·1px 영상은 「안 보이는 영상」으로 쳐서 멈추기도 한다
    //   → 화면 맨 위 구석에 4px, 거의 투명하게. 소리 없는 소리 줄도 넣은 10초 영상(NoSleep 방식)
    // v47.12 혜화 님 「안드로이드(갤럭시 노트10)에서도 꺼진다」: 화면 밖(-100%) 영상은 안드로이드 Chrome 이 「보이지 않는 영상」으로 쳐서 화면을 붙잡지 않는다
    //  → 화면 안 왼쪽 위 구석에 2px, 거의 투명하게 둔다(보이는 영상으로 쳐야 화면이 켜진 채 남는다)
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.02;pointer-events:none;z-index:2147483647'
    video.src = url
    // v47.10 혜화 님 「화면이 어두워지며 꺼진다」(다시): 소리·말소리·다른 영상이 이 영상을 멈추면 30초 뒤에야 다시 틀어서 그 사이 화면이 꺼졌다
    //  → 멈추는 즉시 다시 틀고, NoSleep 방식대로 재생 위치를 계속 움직여 「재생 중」으로 남게 한다
    video.addEventListener('pause', () => { if (want && !document.hidden) setTimeout(() => { if (want && video?.paused) void video.play().catch(() => {}) }, 250) })
    video.addEventListener('timeupdate', () => { if (video && video.currentTime > 0.5) video.currentTime = Math.random() * 0.4 })
    document.body.appendChild(video)
  }
  void video.play().then(() => { vidErr = '' }, e => { vidErr = (e as Error)?.name || '멈춤' })
}
async function apply() {
  if (!want || document.hidden) return
  // v45.3 아이폰 일부 버전은 Wake Lock 을 받아도 화면이 꺼진다 → 소리 없는 영상도 늘 함께 돌린다
  videoOn()
  if (lock && !lock.released) return
  // v47.12 한 터치에 여러 번 불려도 요청은 하나만
  if (!pending) pending = lockOn().finally(() => { pending = null })
  await pending
}
/** 걷기 시작(터치 안에서 부르기) */
export function keepAwake(videoUrl: string) {
  url = videoUrl; want = true
  void apply()
}
export function letSleep() {
  want = false
  void lock?.release().catch(() => {}); lock = null
  video?.pause()
}
/** v47.12 설정 화면에 보여 줄 화면 유지 상태(혜화 님이 휴대폰에서 바로 확인) */
export function wakeInfo(): { ok: boolean; text: string } {
  const l = !!(lock && !lock.released), v = !!(video && !video.paused)
  const parts = [l ? '화면 유지 요청 ✓' : `화면 유지 요청 ✕${lockErr ? '(' + lockErr + ')' : ''}`, v ? '보조 영상 ✓' : `보조 영상 ✕${vidErr ? '(' + vidErr + ')' : ''}`]
  return { ok: l || v, text: (want ? '' : '아직 여행 전 · ') + parts.join(' · ') }
}
export const awake = () => want && (!!(lock && !lock.released) || !!(video && !video.paused))
document.addEventListener('visibilitychange', () => { if (!document.hidden) void apply() })
// 아이폰은 화면을 다시 만질 때에만 영상 재생이 허용되기도 한다
addEventListener('touchend', () => { if (want && (!lock || lock.released || !video || video.paused)) void apply() }, { passive: true })
addEventListener('click', () => { if (want && (!lock || lock.released || !video || video.paused)) void apply() }, { passive: true })
addEventListener('pointerdown', () => { if (want && (!lock || lock.released || !video || video.paused)) void apply() }, { passive: true })
// v45.3 30초마다 확인(목소리·소리 재생이 영상을 멈추게 하는 경우 등)
setInterval(() => { if (want && !document.hidden && (!lock || lock.released || !video || video.paused)) void apply() }, 5e3)   // v47.10 30초 → 5초(아이폰 자동 잠금은 최소 30초)
