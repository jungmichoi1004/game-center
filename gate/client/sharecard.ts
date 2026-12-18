// v37 문제 공유 그림 — 친구에게 보내는 한 장짜리 그림이 곧 불사의 문 홍보지가 되게
//  · 위: 불사의 문 대문·노스님 그림 + 「불사의 문 · 걸으며 배우는 지혜의 길」
//  · 가운데: 누가 어느 문 앞에서 묻는지, 문제와 보기
//  · 아래: 친구 답 페이지로 가는 QR + 주소 + 「앱 설치·가입 없이」 + 게임 소개 한 줄
//  그림만 따로 퍼져도(캡처·단체방 재전송) QR·주소로 답 페이지와 게임에 들어올 수 있다
import qrcode from 'qrcode-generator'
import { assetUrl } from './assets'

export const PROMO_HOST = 'gate-of-wisdom.pages.dev'
export const PROMO_LINE = '문을 지나 열 개의 세계를 걸으며 배우는 지혜 여행'
const CIRCLED = ['①', '②', '③', '④', '⑤']

export interface CardInfo {
  nick: string; gate: string; worldName: string; field?: string
  q: string; type: 'choice' | 'ox' | 'multi' | 'order'; choices: string[]
  url: string
}

const img = (src: string) => new Promise<HTMLImageElement | null>(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src })
const font = (w: string, s: number) => `${w} ${s}px "Noto Serif KR", "Apple SD Gothic Neo", "Malgun Gothic", serif`

function lines(g: CanvasRenderingContext2D, text: string, w: number, max: number) {
  const out: string[] = []; let line = ''
  for (const ch of text) { if (g.measureText(line + ch).width > w && line) { out.push(line); line = '' } line += ch }
  if (line) out.push(line)
  if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].slice(0, -1) + '…' }
  return out
}
function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}

/** 주소를 QR 로(너무 길면 null — 미리보기 링크처럼 문제를 주소에 담은 경우) */
export function qrCanvas(url: string, px: number): HTMLCanvasElement | null {
  if (url.length > 900) return null
  let qr
  try { qr = qrcode(0, 'M'); qr.addData(url); qr.make() } catch { return null }
  const n = qr.getModuleCount(), q = 2, cell = Math.max(1, Math.floor(px / (n + q * 2)))
  const size = cell * (n + q * 2)
  const cv = document.createElement('canvas'); cv.width = cv.height = size
  const g = cv.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#2a1c0e'
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + q) * cell, (r + q) * cell, cell, cell)
  return cv
}

export async function drawShareCard(c: CardInfo): Promise<HTMLCanvasElement> {
  const W = 720, PAD = 36, H0 = 1500
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H0
  const g = cv.getContext('2d')!
  const bg = g.createLinearGradient(0, 0, 0, H0); bg.addColorStop(0, '#fbf3e1'); bg.addColorStop(1, '#efe0bf')
  g.fillStyle = bg; g.fillRect(0, 0, W, H0)

  // ── 위: 대문 그림 + 제목 ──
  const HERO = 378
  const hero = await img(assetUrl('share_card.jpg'))
  if (hero) g.drawImage(hero, 0, 0, W, HERO)
  else { g.fillStyle = '#c9b48a'; g.fillRect(0, 0, W, HERO) }
  const fade = g.createLinearGradient(0, HERO - 170, 0, HERO); fade.addColorStop(0, 'rgba(32,20,8,0)'); fade.addColorStop(1, 'rgba(32,20,8,.82)')
  g.fillStyle = fade; g.fillRect(0, HERO - 170, W, 170)
  const pill = '친구에게 묻기 · 지혜를 구합니다'
  g.font = font('700', 19); const pw = g.measureText(pill).width + 30
  g.fillStyle = 'rgba(32,20,8,.55)'; rrect(g, PAD - 6, 22, pw, 40, 20); g.fill()
  g.fillStyle = '#f8e6b4'; g.fillText(pill, PAD + 9, 49)
  g.fillStyle = '#fff8e6'; g.font = font('800', 54); g.fillText('불사의 문', PAD, HERO - 58)
  g.fillStyle = '#f3dfae'; g.font = font('600', 22); g.fillText('걸으며 배우는 지혜의 길', PAD + 2, HERO - 24)

  // ── 가운데: 누가 + 문제 ──
  let y = HERO + 48
  g.fillStyle = '#2f261c'; g.font = font('700', 25)
  for (const l of lines(g, `${c.nick}님이 「${c.gate}」 앞에서 당신의 지혜를 기다립니다.`, W - PAD * 2, 2)) { g.fillText(l, PAD, y); y += 36 }
  y += 10
  // 문제 상자(높이를 먼저 잰다)
  g.font = font('700', 29); const ql = lines(g, c.q, W - PAD * 2 - 48, 5)
  g.font = font('500', 25); const cl = c.choices.map(t => lines(g, t, W - PAD * 2 - 96, 2))
  const how = c.type === 'multi' ? '맞는 것을 모두 고르세요' : c.type === 'order' ? '차례대로 번호를 매기세요' : c.type === 'ox' ? '맞으면 O, 틀리면 X' : ''
  const boxH = 30 + (c.field ? 30 : 0) + ql.length * 42 + (how ? 34 : 0) + 14 + cl.reduce((a, l) => a + l.length * 34 + 10, 0) + 16
  g.save(); g.shadowColor = 'rgba(60,40,10,.16)'; g.shadowBlur = 18; g.shadowOffsetY = 6
  g.fillStyle = 'rgba(255,253,246,.96)'; rrect(g, PAD, y, W - PAD * 2, boxH, 22); g.fill(); g.restore()
  g.strokeStyle = '#e3d3ad'; g.lineWidth = 2; rrect(g, PAD, y, W - PAD * 2, boxH, 22); g.stroke()
  let by = y + 44
  if (c.field) { g.fillStyle = '#a8803a'; g.font = font('700', 19); g.fillText(`${c.worldName} · ${c.field}`, PAD + 24, by); by += 34 }
  g.fillStyle = '#2f261c'; g.font = font('700', 29)
  for (const l of ql) { g.fillText(l, PAD + 24, by); by += 42 }
  if (how) { g.fillStyle = '#7a5512'; g.font = font('500', 19); g.fillText(how, PAD + 24, by); by += 34 }
  by += 10
  g.font = font('500', 25)
  c.choices.forEach((_, i) => {
    g.fillStyle = '#7a4a1e'; g.font = font('800', 25); g.fillText(c.type === 'ox' ? (i ? 'X' : 'O') : CIRCLED[i] ?? String(i + 1), PAD + 26, by)
    g.fillStyle = '#2f261c'; g.font = font('500', 25)
    for (const l of cl[i]) { g.fillText(l, PAD + 66, by); by += 34 }
    by += 10
  })
  y += boxH + 30

  // ── 아래: QR + 주소 + 게임 소개 ──
  const FH = 236
  g.fillStyle = '#3b2814'; rrect(g, PAD, y, W - PAD * 2, FH, 22); g.fill()
  const qr = qrCanvas(c.url, 180)
  let tx = PAD + 28
  if (qr) {
    g.fillStyle = '#fff'; rrect(g, PAD + 24, y + 26, 184, 184, 14); g.fill()
    g.imageSmoothingEnabled = false; g.drawImage(qr, PAD + 26, y + 28, 180, 180); g.imageSmoothingEnabled = true
    tx = PAD + 232
  }
  const tw = W - PAD - 24 - tx
  g.fillStyle = '#f8e6b4'; g.font = font('800', 27)
  let fy = y + 62
  for (const l of lines(g, qr ? 'QR을 찍거나 링크를 열어 답해 주세요' : '링크를 열어 답해 주세요', tw, 2)) { g.fillText(l, tx, fy); fy += 36 }
  g.fillStyle = '#e9d6ac'; g.font = font('500', 19); g.fillText('앱 설치·가입 없이 바로 답할 수 있어요', tx, fy + 4); fy += 40
  g.fillStyle = '#fff'; g.font = font('800', 22); g.fillText(PROMO_HOST, tx, fy + 4); fy += 34
  g.fillStyle = '#cdb98e'; g.font = font('500', 17)
  for (const l of lines(g, PROMO_LINE, tw, 2)) { g.fillText(l, tx, fy); fy += 24 }
  y += FH + 28

  const out = document.createElement('canvas'); out.width = W; out.height = Math.min(H0, y)
  out.getContext('2d')!.drawImage(cv, 0, 0)
  return out
}
