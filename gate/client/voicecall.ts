// v40 목소리로 이야기하기 — 함께성장(Emo-Zoom) 일상토크의 음성 연결(src/sfu-room.ts)을 그대로 옮겨 온 것.
//  같은 Cloudflare Realtime SFU 약속(open · publish · announce · subscribe · answer · close-tracks · presence · ice · leave)을 쓰고,
//  일상토크에서 검증된 것들을 그대로 가져왔다:
//   · Opus FEC(소리 조각이 빠지면 앞뒤로 메움) · ICE-lite 라 후보를 다 기다리지 않는 빠른 협상 · 입장 즉시 세션 미리 열기
//   · 연결이 6초 넘게 끊기면 새로 열기 · 받는 소리가 15초 넘게 멈추면 수신 세션 다시 열기(간격을 늘려 가며)
//   · 내 송출이 서버에서 사라지면 다시 보내기 · 409 가 두 번이면 수신 세션 다시 열기
//   · 말소리용 마이크 설정(울림·잡음 줄이기·음량 고르게) · 말소리 우선 전송(40kbps, priority high)
//  카메라·화면 공유·화질·분석·사진·방장 기능은 불사의 문에 필요 없어 뺐다(마이크와 상대 목소리만).
//  화면 쪽 표시는 client/talk.ts 가 한다. 소리는 저장하지 않는다.

type Ref = { name: string; kind: 'microphone' }
type Peer = { id: string; tracks: Ref[] }
type Reply = {
  peers?: Peer[]
  policy?: { beat?: number }
  publications?: Ref[]
  closed?: string[]
  iceServers?: RTCIceServer[]
  sessionDescription?: RTCSessionDescriptionInit
  tracks?: { mid?: string; trackName: string; errorCode?: string }[]
}

/** 받는 쪽이 FEC 를 원한다고 알려야 보내는 쪽이 복구용 정보를 싣는다(일상토크와 같음) */
export function withOpusFec(sdp: string) {
  const pts = [...sdp.matchAll(/^a=rtpmap:(\d+) opus\/48000/gim)].map(m => m[1])
  let out = sdp
  for (const pt of pts) {
    const fmtp = new RegExp('^a=fmtp:' + pt + ' (.*)$', 'm')
    const found = out.match(fmtp)
    if (found) { if (!/useinbandfec=1/.test(found[1])) out = out.replace(fmtp, line => line.replace(/;?\s*useinbandfec=0/, '') + ';useinbandfec=1') }
    else out = out.replace(new RegExp('^(a=rtpmap:' + pt + ' opus\\/48000[^\r\n]*)(\r?\n)', 'im'), (_, line, nl) => line + nl + 'a=fmtp:' + pt + ' useinbandfec=1' + nl)
  }
  return out
}

/** 연결이 「끊김」으로 이만큼 지나면 새로 연다 */
const LOST_MS = 6000

/** SFU 는 ICE-lite: 첫 후보가 생기면 잠깐만 더 모으고 보낸다 */
async function description(pc: RTCPeerConnection, type: 'offer' | 'answer') {
  await pc.setLocalDescription(type === 'offer' ? await pc.createOffer() : await pc.createAnswer())
  const has = () => /a=candidate/.test(pc.localDescription?.sdp ?? '')
  if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
    let grace = 0
    const finish = () => {
      clearTimeout(hard); clearTimeout(grace)
      pc.removeEventListener('icegatheringstatechange', check); pc.removeEventListener('icecandidate', onCand)
      resolve()
    }
    const check = () => { if (pc.iceGatheringState === 'complete') finish() }
    const onCand = () => { if (!grace && has()) grace = window.setTimeout(finish, 350) }
    const hard = window.setTimeout(finish, 1500)
    pc.addEventListener('icegatheringstatechange', check); pc.addEventListener('icecandidate', onCand)
    if (has()) onCand()
  })
  return pc.localDescription
}

export interface VoiceEvents {
  /** 상대 목소리가 들어옴/나감(상대 id) */
  onPeer?: (id: string, on: boolean) => void
  /** 계속 실패할 때 한 번 알림 */
  onTrouble?: (msg: string) => void
  /** 서버가 방이 닫혔다고 함(상대가 그만둠 등) */
  onEnded?: () => void
}

/** 말소리용 마이크(울림·잡음 줄이기·음량 고르게, 일상토크 'clean' 과 같음) */
// v45.4 함께성장 일상토크처럼 가장 단순한 조건({ audio: true })을 먼저 묻는다(아이폰은 이 조건이 가장 잘 된다).
//  울림 줄이기·잡음 줄이기는 브라우저가 목소리 통화에서 기본으로 켜 둔다. 받은 뒤 되는 만큼 더 건다.
// v46 아이폰(웹킷 버그 179363): 마이크를 다시 받으면 먼저 받은 마이크가 꺼진다 → 켜져 있는 마이크가 있으면 그것을 같이 쓴다
let held: MediaStream | null = null
const live = (s: MediaStream | null) => !!s && s.getAudioTracks().some(t => t.readyState === 'live')
/** 지금 목소리 방이 쓰고 있는 마이크(미리 받은 마이크를 2분 뒤 끌 때 이것은 끄지 않는다) */
let inUse: MediaStream | null = null
function getMic(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(Object.assign(new Error('no_media'), { name: 'NoMedia' }))
  if (live(held)) return Promise.resolve(held!)
  const p = navigator.mediaDevices.getUserMedia({ audio: true })
  return p.then(s => {
    held = s
    const tr = s.getAudioTracks()[0]
    void tr?.applyConstraints?.({ echoCancellation: true, noiseSuppression: true, autoGainControl: true }).catch(() => {})
    return s
  })
}
/** 마지막으로 마이크를 못 받은 까닭(안내용) */
export let lastMicError: unknown = null
let primed: { p: Promise<MediaStream>; at: number } | null = null
/** v45 「목소리로」·「좋아요」를 누른 그 순간 마이크를 미리 묻는다(허락 창이 손길 안에서 뜨게). 2분 안에 목소리가 열리면 그대로 쓴다 */
export function primeMic() {
  if (primed && Date.now() - primed.at < 120e3) return
  const p = getMic()
  primed = { p, at: Date.now() }
  // v45.5 일상토크처럼 허락 창이 뜨는 동안은 화면을 덮어 둔다: 게임을 만지다 허락 창이 닫히면(몇 번 되풀이되면 크롬은 그 사이트를 아예 막는다)
  if (micPerm !== 'granted') {
    const box = document.getElementById('mic-wait')
    box?.classList.remove('hide')
    const off = () => box?.classList.add('hide')
    const t = setTimeout(off, 25e3); void p.then(() => { clearTimeout(t); off() }, () => { clearTimeout(t); off() })
  }
  p.catch(e => { lastMicError = e; if (primed?.p === p) primed = null })
  setTimeout(() => { if (primed?.p === p) { primed = null; void p.then(s => { if (s !== inUse) s.getTracks().forEach(t => t.stop()) }, () => {}) } }, 120e3)
}
/** 이 게임의 마이크 허락 상태(브라우저가 알려 주면): granted·prompt·denied */
export let micPerm: string = 'unknown'
void navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(st => { micPerm = st.state; st.onchange = () => { micPerm = st.state } }, () => {})
/** 상대가 싫다고 하면 미리 받은 마이크를 끈다 */
export function dropPrimed() { const p = takePrimed(); void p?.then(s => { if (s !== inUse) s.getTracks().forEach(t => t.stop()) }, () => {}) }
export function takePrimed() { const p = primed?.p; primed = null; return p }

export class VoiceRoom {
  private mic?: MediaStreamTrack
  private rawStream?: MediaStream
  private tx?: RTCPeerConnection
  private rx?: RTCPeerConnection
  private out?: { mid: string; sender: RTCRtpSender }
  private incoming = new Map<string, { mid: string; who: string; el: HTMLAudioElement }>()
  private timer?: number
  private closed = false
  private busy = false
  private updated = false
  private errors = 0
  private gone = 0
  private sub409 = 0
  private subFail = 0
  private beat = 2000
  private lastPoll = 0
  private iceServers: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]
  private iceUntil = 0
  private icePending?: Promise<RTCIceServer[]>
  private rxOpening?: Promise<RTCPeerConnection | undefined>
  private rxAt = 0
  private disconnectSince = new WeakMap<RTCPeerConnection, number>()
  private audioSeen = new Map<string, { packets: number; at: number }>()
  private audioHealAt = 0
  private audioHealGap = 30_000
  private lastCheck = 0
  private txQueue: Promise<unknown> = Promise.resolve()
  private holder: HTMLElement
  /** 마이크를 켰나(끄면 소리 대신 조용함을 보낸다 · 재협상 없음) */
  micOn = true
  /** 마이크를 쓸 수 없어 듣기만 하는 중 */
  noMic = false
  /** 지금 상대 목소리를 받고 있는 사람들 */
  peers = new Set<string>()
  /** 연결 상태(시험·표시용) */
  state: 'connecting' | 'on' | 'trouble' | 'closed' = 'connecting'

  constructor(private readonly send: (input: object) => Promise<Reply>, private readonly ev: VoiceEvents = {}) {
    this.holder = document.getElementById('voice-audio') ?? Object.assign(document.body.appendChild(document.createElement('div')), { id: 'voice-audio', hidden: true })
  }

  /** 마이크를 켜고 방에 들어간다(누른 손길 안에서 부르면 아이폰도 바로 소리가 난다) */
  async start() {
    // 마이크: 울림·잡음 줄이기·음량 고르게(일상토크 'clean' 과 같음)
    // v45 누른 손길에서 미리 받아 둔 마이크가 있으면 그것을 쓴다(아이폰은 소식을 받고 나서 물으면 막힐 수 있음)
    const capture = takePrimed() ?? getMic()
    this.timer = window.setInterval(() => { if (Date.now() - this.lastPoll >= this.beat - 300) void this.poll() }, 1000)
    void this.ice(); void this.openRx().catch(() => {})
    let stream: MediaStream
    try { stream = await capture }
    catch (e) {
      lastMicError = e
      // 마이크를 못 쓰면(허락 안 함 등) 듣기만 한다
      this.noMic = true; this.micOn = false
      window.addEventListener('online', this.wake); document.addEventListener('visibilitychange', this.wake)
      window.addEventListener('pointerdown', this.touchResume, { passive: true })
      void this.poll(); return
    }
    if (this.closed) { stream.getTracks().forEach(t => t.stop()); return }
    this.useStream(stream)
    window.addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.wake)
    window.addEventListener('pointerdown', this.touchResume, { passive: true })
    await this.queue(() => this.publish()).catch(() => { /* poll 이 다시 보낸다 */ })
    void this.poll()
  }
  private useStream(stream: MediaStream) {
    this.rawStream = stream; inUse = stream
    const track = stream.getAudioTracks()[0]
    try { track.contentHint = 'speech' } catch { /* 무시 */ }
    track.enabled = this.micOn
    this.mic = track
    track.addEventListener('ended', () => { if (!this.closed && this.mic === track) this.ev.onTrouble?.('마이크가 꺼졌어요') }, { once: true })
  }
  /** v45 마이크를 못 쓰던 중 「마이크」 단추를 누르면(손길 안) 다시 물어보고 이어서 보낸다. 'denied' = 기기·브라우저가 막음 */
  async retryMic(): Promise<'ok' | 'denied' | 'none'> {
    this.resume()
    let stream: MediaStream
    try { stream = await getMic() } catch (e) { lastMicError = e; return (e as Error)?.name === 'NotAllowedError' ? 'denied' : 'none' }
    if (this.closed) { stream.getTracks().forEach(t => t.stop()); return 'none' }
    this.noMic = false; this.micOn = true
    this.useStream(stream)
    await this.queue(() => this.publish()).catch(() => {})
    return 'ok'
  }

  setMic(on: boolean) { this.micOn = on; if (this.mic) this.mic.enabled = on }

  /** 아이폰: 소리가 막혀 있으면 누를 때 다시 틀기 */
  resume() { for (const { el } of this.incoming.values()) void el.play().catch(() => {}) }
  /** v45.4 아이폰은 손길 없이 소리 재생을 막기도 한다 → 화면을 만질 때마다 멈춘 상대 목소리를 다시 튼다(일상토크 startAudio 와 같은 일) */
  private touchResume = () => { for (const { el } of this.incoming.values()) if (el.paused) void el.play().catch(() => {}) }

  /** 상대 목소리 크기(0~1): 가까울수록 크게 */
  setVolume(id: string, v: number) {
    for (const t of this.incoming.values()) if (t.who === id) t.el.volume = Math.max(0, Math.min(1, v))
  }

  /** 지금 말하고 있는 사람(받는 소리 크기로) — 머리 위 표시용 */
  async speaking(): Promise<Set<string>> {
    const out = new Set<string>(), rx = this.rx
    if (!rx || rx.connectionState !== 'connected') return out
    const st = await rx.getStats().catch(() => null)
    const byMid = new Map([...this.incoming.values()].map(t => [t.mid, t.who]))
    st?.forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio' && (r.audioLevel ?? 0) > 0.02 && byMid.has(r.mid)) out.add(byMid.get(r.mid)!) })
    return out
  }

  private wake = () => { if (!this.closed && !document.hidden) void this.poll() }

  private queue(op: () => Promise<void>) { const r = this.txQueue.catch(() => {}).then(op); this.txQueue = r; return r }

  private connect(servers: RTCIceServer[]) {
    const pc = new RTCPeerConnection({ iceServers: servers, iceCandidatePoolSize: 2 })
    pc.addEventListener('connectionstatechange', () => {
      if (this.closed) return
      const s = pc.connectionState
      if (s === 'connected' && pc === this.tx) this.state = 'on'
      if (s === 'failed') this.kick()
      else if (s === 'disconnected') {
        if (!this.disconnectSince.has(pc)) this.disconnectSince.set(pc, Date.now())
        window.setTimeout(() => { if (pc.connectionState === 'disconnected') this.kick() }, LOST_MS + 100)
      }
    })
    return pc
  }
  private kick() { if (this.closed) return; if (this.busy) this.updated = true; else void this.poll() }
  private lost(pc?: RTCPeerConnection) {
    if (!pc || pc.connectionState === 'failed' || pc.connectionState === 'closed') return true
    if (pc.connectionState === 'connected' || pc.connectionState === 'new') { this.disconnectSince.delete(pc); return false }
    const since = this.disconnectSince.get(pc) ?? Date.now()
    this.disconnectSince.set(pc, since)
    return Date.now() - since >= LOST_MS
  }

  private ice(): Promise<RTCIceServer[]> {
    if (Date.now() < this.iceUntil) return Promise.resolve(this.iceServers)
    this.icePending ??= (async () => {
      try {
        const r = await this.send({ op: 'ice' }).catch(() => null)
        if (r?.iceServers?.length) this.iceServers = r.iceServers
        this.iceUntil = Date.now() + (r ? 3 * 60 * 60_000 : 30_000)
      } finally { this.icePending = undefined }
      return this.iceServers
    })()
    return this.icePending
  }

  private rxIdle() { return !!this.rx && this.rx.connectionState === 'new' && !this.incoming.size }
  private openRx(): Promise<RTCPeerConnection | undefined> {
    // 미리 열어 둔 수신 세션이 한 번도 안 붙은 채 오래되면 Cloudflare 가 거절한다 → 새로
    if (this.rx && this.rxIdle() && Date.now() - this.rxAt > 10_000) this.clearRx()
    if (this.rx) return Promise.resolve(this.rx)
    this.rxOpening ??= (async () => {
      try {
        const [, servers] = await Promise.all([this.send({ op: 'open', direction: 'subscribe' }), this.ice()])
        if (this.closed) return undefined
        this.rx = this.connect(servers); this.rxAt = Date.now()
        return this.rx
      } finally { this.rxOpening = undefined }
    })()
    return this.rxOpening
  }

  private async publish() {
    if (this.closed || !this.mic) return
    if (this.lost(this.tx)) {
      this.tx?.close(); this.out = undefined
      const [, servers] = await Promise.all([this.send({ op: 'open', direction: 'publish' }), this.ice()])
      if (this.closed) return
      this.tx = this.connect(servers)
    }
    if (this.out) return
    const pc = this.tx!
    try {
      // 네트워크가 바쁠 때도 말소리를 먼저 보낸다
      const tx = pc.addTransceiver(this.mic, { direction: 'sendonly', sendEncodings: [{ maxBitrate: 40_000, priority: 'high', networkPriority: 'high' }] })
      const offer = await description(pc, 'offer')
      const r = await this.send({ op: 'publish', description: offer, tracks: [{ kind: 'microphone', mid: tx.mid }] })
      if (!r.sessionDescription || !r.publications) throw new Error('voice publish')
      const answer = r.sessionDescription.sdp ? { ...r.sessionDescription, sdp: withOpusFec(r.sessionDescription.sdp) } : r.sessionDescription
      await pc.setRemoteDescription(answer)
      if (this.closed) return
      await this.send({ op: 'announce', tracks: r.publications })
      this.out = { mid: tx.mid!, sender: tx.sender }
    } catch (e) { pc.close(); throw e }
  }

  private clearRx() {
    this.audioSeen.clear()
    this.rx?.close(); this.rx = undefined
    for (const [, t] of this.incoming) { t.el.srcObject = null; t.el.remove(); this.peerChanged(t.who) }
    this.incoming.clear()
  }
  private peerChanged(who: string) {
    const on = [...this.incoming.values()].some(t => t.who === who)
    if (on !== this.peers.has(who)) { if (on) this.peers.add(who); else this.peers.delete(who); this.ev.onPeer?.(who, on) }
  }

  private async poll() {
    this.lastPoll = Date.now()
    if (this.closed || this.busy) return
    this.busy = true
    try {
      const reply = await this.send({ op: 'presence' })
      if (this.closed) return
      const { peers = [], policy } = reply
      if (policy?.beat && policy.beat >= 1500 && policy.beat <= 10_000) this.beat = policy.beat
      const self = peers.find(p => p.id === 'me'), remote = peers.filter(p => p.id !== 'me')
      // 내 송출이 서버 목록에서 두 번 연속 안 보이면 다시 보낸다
      if (self && this.out && !self.tracks.length) { if (++this.gone >= 2 && this.tx) { this.gone = 0; this.tx.close() } } else this.gone = 0
      const want = remote.flatMap(p => p.tracks.filter(t => t.kind === 'microphone').map(ref => ({ ref, who: p.id })))
      const names = new Set(want.map(t => t.ref.name))
      if (this.rx && this.lost(this.rx)) this.clearRx()
      const obsolete = [...this.incoming].filter(([n]) => !names.has(n))
      if (obsolete.length) {
        try {
          const r = await this.send({ op: 'close-tracks', direction: 'subscribe', mids: obsolete.map(([, t]) => t.mid) })
          for (const [n, t] of obsolete) if (r.closed?.includes(t.mid)) { this.incoming.delete(n); t.el.srcObject = null; t.el.remove(); this.peerChanged(t.who) }
        } catch { this.clearRx() }
      }
      const missing = want.filter(t => !this.incoming.has(t.ref.name))
      if (missing.length) await this.subscribe(missing)
      if (this.mic && (this.lost(this.tx) || !this.out)) await this.queue(async () => { if (!this.closed && (this.lost(this.tx) || !this.out)) await this.publish() })
      if (Date.now() - this.lastCheck >= 5000) { this.lastCheck = Date.now(); void this.checkAudio().catch(() => {}) }
      this.errors = 0
      if (this.state === 'trouble') this.state = this.tx?.connectionState === 'connected' ? 'on' : 'connecting'
    } catch (e) {
      if (/\(403\)/.test(String(e))) { this.ev.onEnded?.(); void this.stop(false); return }
      if (this.rx && (this.rx.signalingState !== 'stable' || this.rxIdle())) this.clearRx()
      if (!this.closed && ++this.errors === 3) { this.state = 'trouble'; this.ev.onTrouble?.('목소리 연결이 불안정해요 · 잠시 기다리면 다시 이어져요') }
    } finally {
      this.busy = false
      if (this.updated) { this.updated = false; void this.poll() }
    }
  }

  private async subscribe(batch: { ref: Ref; who: string }[]) {
    const pc = await this.openRx()
    if (!pc || this.closed) return
    const byName = new Map(batch.map(b => [b.ref.name, b]))
    let r: Reply
    try { r = await this.send({ op: 'subscribe', names: [...byName.keys()] }); this.sub409 = 0 }
    catch (e) {
      if (/\(409\)/.test(String(e))) { if (++this.sub409 >= 2) { this.sub409 = 0; this.clearRx() } }
      else if (++this.subFail >= 2) { this.subFail = 0; this.clearRx() }
      throw e
    }
    this.subFail = 0
    if (this.closed) return
    if (!r.sessionDescription) throw new Error('voice subscribe')
    const byMid = new Map<string, { ref: Ref; who: string }>()
    for (const row of r.tracks ?? []) { const b = byName.get(row.trackName); if (!row.errorCode && row.mid && b) byMid.set(row.mid, b) }
    const onTrack = (e: RTCTrackEvent) => {
      const b = byMid.get(e.transceiver.mid ?? ''); if (!b || this.closed) return
      byMid.delete(e.transceiver.mid!)
      const el = document.createElement('audio')
      el.autoplay = true; el.setAttribute('playsinline', ''); el.srcObject = new MediaStream([e.track])
      this.holder.appendChild(el); void el.play().catch(() => {})
      this.incoming.set(b.ref.name, { mid: e.transceiver.mid!, who: b.who, el })
      this.peerChanged(b.who)
    }
    pc.addEventListener('track', onTrack)
    try {
      await pc.setRemoteDescription(r.sessionDescription)
      const answer = await description(pc, 'answer')
      if (!this.closed) await this.send({ op: 'answer', description: answer })
    } catch (e) { if (this.rx === pc) this.clearRx(); throw e }
    finally { pc.removeEventListener('track', onTrack) }
    if (byMid.size) { if (++this.subFail >= 2) { this.subFail = 0; if (this.rx === pc) this.clearRx() } throw new Error('voice track') }
  }

  /** 받는 소리가 모두 15초 넘게 멈추면 수신 세션을 새로(30초→60초→…5분 간격) */
  private async checkAudio() {
    const pc = this.rx
    if (!pc || this.closed || pc.connectionState !== 'connected') { this.audioSeen.clear(); return }
    const st = await pc.getStats()
    if (this.closed || this.rx !== pc) return
    const now = Date.now(), seen = new Set<string>()
    let stalled = 0, flowing = 0
    st.forEach(r => {
      if (r.type !== 'inbound-rtp' || r.kind !== 'audio' || !Number.isFinite(r.packetsReceived)) return
      seen.add(r.id)
      const last = this.audioSeen.get(r.id)
      if (!last || r.packetsReceived !== last.packets) { this.audioSeen.set(r.id, { packets: r.packetsReceived, at: now }); flowing++; return }
      if (now - last.at >= 15_000) stalled++; else flowing++
    })
    for (const k of [...this.audioSeen.keys()]) if (!seen.has(k)) this.audioSeen.delete(k)
    if (flowing) this.audioHealGap = 30_000
    if (stalled && !flowing && now - this.audioHealAt >= this.audioHealGap) {
      this.audioHealAt = now; this.audioHealGap = Math.min(300_000, this.audioHealGap * 2)
      this.clearRx(); this.kick()
    }
  }

  /** 나가기: 마이크를 끄고 연결을 닫는다 */
  async stop(tell = true) {
    if (this.closed) return
    this.closed = true; this.state = 'closed'
    clearInterval(this.timer)
    window.removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.wake)
    window.removeEventListener('pointerdown', this.touchResume)
    if (inUse === this.rawStream) inUse = null; this.rawStream?.getTracks().forEach(t => t.stop()); this.mic = undefined
    this.tx?.close(); this.clearRx()
    if (tell) await this.send({ op: 'leave' }).catch(() => {})
  }
}
;(window as unknown as { __primeMic: unknown }).__primeMic = primeMic   // 시험용
