// 시험용: 진짜 소리를 이어 주는 작은 SFU(werift). 이 파일을 werift 가 깔린 폴더로 복사해 실행: mkdir /tmp/wsfu && cd /tmp/wsfu && npm i werift && cp <repo>/gate/tests/_werift-sfu.mjs sfu.mjs && node sfu.mjs
// 서버 .dev.vars: SFU_API=http://127.0.0.1:3299 SFU_APP_ID=testapp SFU_APP_SECRET=test-secret (+ TURN 값). 그다음 tests/voice-two.mjs
// 진짜 소리가 오가는 시험용 SFU(werift). Cloudflare Realtime API 모양만 흉내 낸다.
import http from 'node:http'
import { RTCPeerConnection, RTCRtpCodecParameters } from 'werift'
const PORT = +(process.env.PORT || 3299)
const codecs = { audio: [new RTCRtpCodecParameters({ mimeType: 'audio/opus', clockRate: 48000, channels: 2, payloadType: 111 })] }
const sessions = new Map(), published = new Map()
let n = 0
const stats = { forwarded: 0 }
http.createServer((req, res) => {
  let body = ''
  req.on('data', c => { body += c })
  req.on('end', async () => {
    const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    try {
      const j = body ? JSON.parse(body) : null, u = req.url
      if (u === '/_stats') return send(stats)
      if (/generate-ice-servers$/.test(u)) return send({ iceServers: [] })
      if (/\/sessions\/new$/.test(u)) { const id = 'sess' + (++n) + 'x'.repeat(20); const pc = new RTCPeerConnection({ codecs }), sess = { pc, byMid: new Map() }
        pc.onTrack.subscribe((track, tr) => { stats.tracks = (stats.tracks || 0) + 1; track.onReceiveRtp.subscribe(rtp => { stats.rtp = (stats.rtp || 0) + 1; const e = sess.byMid.get((tr ?? pc.getTransceivers().find(x => x.receiver.track === track))?.mid); if (e) for (const snd of e.subs) { snd.sendRtp(rtp); stats.forwarded++ } }) })
        sessions.set(id, sess); return send({ sessionId: id }) }
      const m = /\/sessions\/([\w-]+)\/(tracks\/new|renegotiate|tracks\/close)$/.exec(u)
      const s = m && sessions.get(m[1]); if (!s) return send({ errorCode: 'no_session' }, 404)
      const pc = s.pc
      if (m[2] === 'tracks/new' && j.tracks[0].location === 'local') {
        for (const t of j.tracks) { const entry = { subs: [] }; published.set(t.trackName, entry); s.byMid.set(t.mid, entry) }
        await pc.setRemoteDescription(j.sessionDescription)
        await pc.setLocalDescription(await pc.createAnswer())
        return send({ sessionDescription: { type: 'answer', sdp: pc.localDescription.sdp }, tracks: j.tracks.map(t => ({ mid: t.mid, trackName: t.trackName })) })
      }
      if (m[2] === 'tracks/new') {
        const out = []
        for (const t of j.tracks) {
          const src = published.get(t.trackName); if (!src) { out.push({ trackName: t.trackName, errorCode: 'not_found' }); continue }
          const tr = pc.addTransceiver('audio', { direction: 'sendonly' })
          src.subs.push(tr.sender)
          out.push({ trackName: t.trackName, tr })
        }
        await pc.setLocalDescription(await pc.createOffer())
        return send({ sessionDescription: { type: 'offer', sdp: pc.localDescription.sdp }, requiresImmediateRenegotiation: true, tracks: out.map(o => o.tr ? { trackName: o.trackName, mid: o.tr.mid } : o) })
      }
      if (m[2] === 'renegotiate') { await pc.setRemoteDescription(j.sessionDescription); return send({}) }
      if (m[2] === 'tracks/close') return send({ tracks: j.tracks.map(t => ({ mid: t.mid })) })
    } catch (e) { console.error(e); send({ errorCode: 'err', errorDescription: String(e) }, 500) }
  })
}).listen(PORT, '127.0.0.1', () => console.log('werift sfu on', PORT))
