// v12 도인 목소리: 휴대폰·컴퓨터에 들어 있는 한국어 음성(Web Speech API)으로 도인의 말과 물음·풀이를 읽는다.
// · 소리 파일이 필요 없다. 한국어 음성이 없는 기기에서는 조용히 넘어가고 버튼도 숨긴다
// · 낮고 느린 목소리(pitch 0.8, rate 0.9). 말하는 동안 배경음악을 줄인다
// · 설정에서 끌 수 있다(gow.voice = '0')
const KEY = 'gow.voice'

/** v23 읽기용 글 다듬기: 「고(苦)」「사띠(sati)」처럼 괄호 안 한자·영어를 기기 음성이 한 번 더 읽어
 *  같은 말이 되풀이되던 문제를 고친다. 한글이 든 괄호 「(선택 편향)」은 그대로 둔다.
 *  가운뎃점 · 은 쉼표로, 따옴표·책 표시는 뺀다. 화면 글은 바꾸지 않는다 */
/** 읽기 조각: 문장 끝(. ? ! 다.)에서 나누고, 그래도 50자가 넘으면 쉼표에서 더 나눈다 */
export function speechChunks(t: string, max = 50): string[] {
  const out: string[] = []
  for (const sen of t.split(/(?<=[.?!。])\s+/)) {
    if (sen.length <= max) { if (sen.trim()) out.push(sen.trim()); continue }
    let cur = ''
    for (const piece of sen.split(/(?<=,)\s*/)) {
      if (cur && (cur + ' ' + piece).length > max) { out.push(cur.trim()); cur = piece } else cur = cur ? cur + ' ' + piece : piece
    }
    if (cur.trim()) out.push(cur.trim())
  }
  return out.length ? out : [t]
}

export function speechText(t: string): string {
  return t
    .replace(/\s*[(（][^()（）]*[)）]/g, m => /[가-힣]/.test(m) ? m : '')
    .replace(/\s*[·‧ㆍ]\s*/g, ', ')
    .replace(/[「」『』《》〈〉"“”‘’']/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export class Voice {
  private synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
  private ko: SpeechSynthesisVoice | null = null
  on = localStorage.getItem(KEY) !== '0'
  /** 말하기 시작/끝(배경음악 줄이기용) */
  onSpeaking?: (speaking: boolean) => void
  /** 테스트용: 마지막으로 읽은 글 */
  last = ''

  constructor() {
    if (!this.synth) return
    const pick = () => {
      const vs = this.synth!.getVoices().filter(v => /^ko(-|_|$)/i.test(v.lang))
      // 남자 목소리로 보이는 것 → 기기 기본 → 아무 한국어
      this.ko = vs.find(v => /male|남|minsu|injoon|jinho|hyunsu/i.test(v.name) && !/female|여/i.test(v.name)) ?? vs.find(v => v.default) ?? vs[0] ?? null
    }
    pick(); this.synth.addEventListener?.('voiceschanged', pick)
  }
  /** 한국어 음성이 있는가(없으면 다시 듣기 버튼을 숨긴다) */
  get available() { return !!this.synth && (!!this.ko || this.synth.getVoices().length === 0) }
  setOn(v: boolean) { this.on = v; localStorage.setItem(KEY, v ? '1' : '0'); if (!v) this.stop() }
  /** 아이폰은 첫 터치 안에서 한 번 불러 두어야 나중에 소리가 난다 */
  unlock() { if (!this.synth) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; this.synth.speak(u) } catch {} }
  stop() { this.seq++; if (this.synth) { this.synth.cancel(); this.onSpeaking?.(false) } const c = this.cur; this.cur = null; c?.() }
  /** 읽기(앞의 말은 끊는다). force 는 「다시 듣기」 버튼용(목소리가 꺼져 있어도 읽음)
   *  v22: 다 읽으면 끝나는 Promise 를 돌려준다 → 다음 말을 정해진 시간이 아니라 읽기가 끝난 뒤에 시작(겹침·끊김 방지).
   *  끝 신호가 안 오는 기기를 위해 글 길이로 잡은 시간이 지나면 끝난 것으로 본다 */
  say(text: string, force = false): Promise<void> {
    this.last = text
    if (!this.synth || (!this.on && !force) || !text.trim() || (!this.ko && this.synth.getVoices().length > 0)) return Promise.resolve()
    const synth = this.synth
    const id = ++this.seq
    if (synth.speaking || synth.pending) synth.cancel()
    // v25: 긴 글을 한 번에 읽히면 안드로이드 크롬 등은 15초쯤에서 말을 끊는다 → 문장(길면 쉼표)마다 나눠 차례로 읽는다
    const parts = speechChunks(speechText(text))
    return new Promise<void>(resolve => {
      let done = false, i = 0, guard = 0
      const finish = () => { if (done) return; done = true; clearTimeout(guard); if (id === this.seq) this.onSpeaking?.(false); resolve() }
      this.cur = finish
      const next = () => {
        clearTimeout(guard)
        if (done) return
        if (id !== this.seq || i >= parts.length) { finish(); return }
        const part = parts[i++]
        const u = new SpeechSynthesisUtterance(part)
        u.lang = 'ko-KR'; if (this.ko) u.voice = this.ko
        u.pitch = 0.8; u.rate = 0.9; u.volume = 1
        u.onstart = () => this.onSpeaking?.(true)
        u.onend = () => next()
        // 끊김(interrupted·canceled)은 다른 말이 시작된 것이라 끝으로, 그 밖의 오류는 다음 조각으로
        u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') finish(); else next() }
        // 끝 신호가 오지 않는 기기를 위해: 조각 길이로 잡은 시간이 지나면 다음 조각
        guard = window.setTimeout(next, 2500 + part.length * 260)
        synth.speak(u)
        // 크롬: 오래 말하면 멈춰 있는 일이 있어 살짝 깨운다
        if (synth.paused) synth.resume()
      }
      // 크롬·사파리: cancel 바로 뒤의 speak 가 씹히는 일이 있어 한 박자 쉬고 말한다
      setTimeout(next, 80)
    })
  }
  private seq = 0
  private cur: (() => void) | null = null
}
