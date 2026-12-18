// 시험용 가짜 Cloudflare Realtime SFU(API 모양만). 실제 소리는 오가지 않는다.
//   PORT=3299 node tests/_fake-sfu.mjs  → 서버 .dev.vars 에 SFU_API=http://127.0.0.1:3299
import http from 'node:http'
const PORT = +(process.env.PORT || 3299)
let n = 0
const log = []
http.createServer((req, res) => {
  let body = ''
  req.on('data', c => { body += c })
  req.on('end', () => {
    const j = body ? JSON.parse(body) : null
    const u = req.url
    const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    if (u === '/_log') return send(log)
    log.push({ m: req.method, u: u.replace(/sessions\/(?!new\b)[\w-]+/, 'sessions/S'), auth: req.headers.authorization === 'Bearer test-secret', j })
    if (/\/turn\/keys\/.+\/credentials\/generate-ice-servers$/.test(u)) return send({ iceServers: [{ urls: ['turn:turn.example:3478'], username: 'u', credential: 'c' }] })
    if (/\/sessions\/new$/.test(u)) return send({ sessionId: 'sess' + (++n) + 'x'.repeat(20) })
    if (/\/tracks\/new$/.test(u)) {
      const local = j.tracks?.[0]?.location === 'local'
      if (local) return send({ sessionDescription: { type: 'answer', sdp: 'v=0\r\na=rtpmap:111 opus/48000/2\r\n' }, tracks: j.tracks.map(t => ({ mid: t.mid, trackName: t.trackName })) })
      return send({ sessionDescription: { type: 'offer', sdp: 'v=0\r\n' }, requiresImmediateRenegotiation: true, tracks: j.tracks.map((t, i) => ({ mid: String(i), trackName: t.trackName, sessionId: t.sessionId })) })
    }
    if (/\/renegotiate$/.test(u)) return send({})
    if (/\/tracks\/close$/.test(u)) return send({ tracks: j.tracks.map(t => ({ mid: t.mid })) })
    send({ errorCode: 'nope' }, 404)
  })
}).listen(PORT, '127.0.0.1', () => console.log('fake sfu on', PORT))
