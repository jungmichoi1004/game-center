import { readFileSync } from 'node:fs'
import { createHmac } from 'node:crypto'
const W = /^TRAINING_TOKEN_SECRET_WORLD=(\S+)/m.exec(readFileSync('.dev.vars', 'utf8'))[1]
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sign = (p) => { const a = b64u(JSON.stringify(p)); return a + '.' + b64u(createHmac('sha256', W).update(a).digest()) }
const t = sign({ sub: 'w' + createHmac('sha256', W).update('training-sub:capapi' + Math.random()).digest('hex').slice(0, 32), nick: '한도', role: 'member', aud: 'training', exp: Date.now() + 600000 })
const a = await (await fetch('http://localhost:3000/api/auth/member', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: t }) })).json()
const h = { authorization: 'Bearer ' + a.token }
const m = await (await fetch('http://localhost:3000/api/missions', { headers: h })).json()
const r = await (await fetch('http://localhost:3000/api/rewards', { headers: h })).json()
console.log('missions.dailyCap', m.dailyCap, '| rewards.policy', JSON.stringify(r.policy), '| weekly table', JSON.stringify(r.weekly.rewardTable))
