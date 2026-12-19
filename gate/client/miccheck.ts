// v45.6 입장할 때 마이크 먼저 켜기(함께성장 일상토크 입장 화면과 같은 방식).
//  걷다가 허락 창이 뜨면 화면을 만지다 닫히기 쉽고, 몇 번 닫히면 크롬은 그 사이트를 아예 막는다.
//  조용한 화면에서 단추를 누를 때 물으면 창이 잘 뜨고, 아이폰도 한 번 허락하면 게임을 끌 때까지 다시 묻지 않는다.
//  소리 막대로 내 목소리가 잡히는지 바로 보여 준다. 「나중에」면 7일 동안 다시 묻지 않는다.
import { showMicHelp, micFailKind } from './michelp'
import { micPerm } from './voicecall'

const $ = (id: string) => document.getElementById(id)!
const LATER = 'gow.miclater'
export function shouldOfferMic() {
  if (Date.now() > 0) return false   // v47 목소리 대화를 쓰지 않는다 → 입장 때 마이크 묻기도 없음
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') return false
  if (localStorage.getItem('gow.kidtalk') === '1') return false
  if (micPerm === 'granted') return false
  if (window.top !== window.self && !new URLSearchParams(location.search).has('miccheck')) return false   // 미리보기 창(다른 페이지 안)에서는 마이크를 쓸 수 없다
  const force = new URLSearchParams(location.search).get('miccheck') === '1'
  if (navigator.webdriver && !force) return false   // 자동 시험에서는 건너뛴다
  // v46.2 「나중에」는 이번 접속 동안만(다음에 들어올 때 다시 묻는다)
  if (!force && sessionStorage.getItem(LATER)) return false
  return true
}
export function openMicCheck(done: () => void) {
  const box = $('mic-check'), go = $('btn-mc-go') as HTMLButtonElement, later = $('btn-mc-later') as HTMLButtonElement
  const bar = $('mc-bar'), msg = $('mc-msg'), meter = $('mc-meter')
  let stream: MediaStream | null = null, ac: AudioContext | null = null, raf = 0, heard = false, closed = false
  const finish = () => {
    if (closed) return; closed = true
    cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); void ac?.close().catch(() => {})
    box.classList.add('hide'); go.onclick = null; later.onclick = null; done()
  }
  const reset = () => {
    go.textContent = '🎙 마이크 켜기'; go.disabled = false; meter.classList.add('hide')
    msg.textContent = '누르면 허락 창이 떠요 → 「허용」을 눌러 주세요 · 녹음하지 않아요'
    go.onclick = start
  }
  const listen = (s: MediaStream) => {
    // 허락 창이 떠 있는 동안 「나중에」를 눌렀으면 받은 마이크를 바로 끈다(빨간 마이크 표시가 남지 않게)
    if (closed) { s.getTracks().forEach(t => t.stop()); return }
    stream = s
    meter.classList.remove('hide'); go.textContent = '들어가기'; go.onclick = finish
    msg.textContent = '「아—」 하고 말해 보세요 · 막대가 움직이면 잘 들려요'
    try {
      if (ac && ac.state === 'suspended') void ac.resume()
      const an = ac!.createAnalyser(); an.fftSize = 512; ac!.createMediaStreamSource(s).connect(an)
      const buf = new Uint8Array(an.fftSize)
      const tick = () => {
        an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128))
        const lv = Math.min(1, m / 50); bar.style.width = `${Math.round(lv * 100)}%`
        if (lv > 0.25 && !heard) { heard = true; msg.textContent = '✓ 잘 들려요 · 길벗과 목소리로 이야기할 수 있어요' }
        raf = requestAnimationFrame(tick)
      }
      tick()
    } catch { msg.textContent = '✓ 마이크가 켜졌어요' }
  }
  const get = () => navigator.mediaDevices.getUserMedia({ audio: true })
  function start() {
    go.disabled = true; go.textContent = '허락 창에서 「허용」을 눌러 주세요…'
    // 아이폰: 소리 측정기는 누른 그 순간에 만들어 둔다
    try { ac ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)() } catch { ac = null }
    get().then(s => { go.disabled = false; listen(s) }, e => {
      if (closed) return
      reset()
      const k = micFailKind(e)
      msg.textContent = '마이크가 막혀 있어요 · 아래 안내대로 풀거나 「나중에」를 눌러요'
      showMicHelp(k, e, () => get().then(s => { $('mic-help').classList.add('hide'); listen(s); return true }, () => false))
    })
  }
  later.onclick = () => { sessionStorage.setItem(LATER, '1'); finish() }
  reset()
  box.classList.remove('hide')
}
