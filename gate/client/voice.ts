// v12 도인 목소리: 휴대폰·컴퓨터에 들어 있는 한국어 음성(Web Speech API)으로 도인의 말과 물음·풀이를 읽는다.
// · 소리 파일이 필요 없다. 한국어 음성이 없는 기기에서는 조용히 넘어가고 버튼도 숨긴다
// · 낮고 느린 목소리(pitch 0.8, rate 0.9). 말하는 동안 배경음악을 줄인다
// · 설정에서 끌 수 있다(gow.voice = '0')
const KEY = 'gow.voice'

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
  stop() { if (this.synth) { this.synth.cancel(); this.onSpeaking?.(false) } }
  /** 읽기(앞의 말은 끊는다). force 는 「다시 듣기」 버튼용(목소리가 꺼져 있어도 읽음) */
  say(text: string, force = false) {
    this.last = text
    if (!this.synth || (!this.on && !force) || !text.trim()) return
    this.synth.cancel()
    const u = new SpeechSynthesisUtterance(text.replace(/[「」『』]/g, ''))
    u.lang = 'ko-KR'; if (this.ko) u.voice = this.ko
    u.pitch = 0.8; u.rate = 0.9; u.volume = 1
    u.onstart = () => this.onSpeaking?.(true)
    u.onend = u.onerror = () => { if (!this.synth!.speaking) this.onSpeaking?.(false) }
    this.synth.speak(u)
  }
}
