// v33 아바타와 기념사진(입장 전): ① 배경 고르기 → ② 같이 찍을 친구(최대 2) → ③ 찍기(카메라·앨범) → ④ 사진 다듬기(사람 지우기·얼굴 고르기) → ⑤ 자리 맞추기 → ⑥ 완성(저장·보내기·들어가기)
// v33.2 (아이폰 의견): 찍기 = 큰 버튼 2개(누를 때 카메라 켜기, 타이머 없음), 붙어 선 사람도 얼굴로 나누기, 굵은 붓, 완성 = 아래 창(저장·공유·다시 고치기), 아이폰은 파일 다운로드 대신 공유창
// v33.1 (주인 휴대폰 의견): 보정 슬라이더 5개 → 얼굴 3장(원본·자연스럽게·화사하게) 중 고르기, 사진을 크게 놓고 주변 사람 지우기(누르기·문지르기·되돌리기), 큰 버튼
// - 사진은 이 기기 안에서만 쓴다. 저장·전송 없음(받는 것은 MediaPipe 도구·모델 파일뿐).
// - 내 모습 오리기 = MediaPipe 셀카 분리(selfie_segmenter), 얼굴 보정 = beautify.ts(WebGL).
// - 첫 장은 무료, 그다음부터 완성할 때마다 게임 크레딧 100(credits.ts COST.selfie, 서버 SPEND_COST.selfie).
// - 배경은 BGS 목록에 그림만 더하면 늘어난다(지금은 천불암 하나).
import { assetUrl } from './assets'
import { CHARS } from './chars'
import { COST, spend, totalCredit } from './credits'
import { getMe } from './net'
import { facePts, makeBeautifier, type Beauty, type FacePts } from './beautify'

const MP_VER = '0.10.14'
/** 미리보기처럼 바깥 주소를 못 쓰는 곳은 window.__GOW_MP 로 도구 위치를 바꾼다(같은 서버의 파일) */
const MPO = (window as unknown as { __GOW_MP?: { vision?: string; wasm?: string; seg?: string; face?: string } }).__GOW_MP ?? {}
const VISION_URL = MPO.vision ?? `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/vision_bundle.mjs`
const WASM_BASE = MPO.wasm ?? `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm`
const SEG_MODEL = MPO.seg ?? 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'
const FACE_MODEL = MPO.face ?? 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

/** 기념사진 배경. 나중에 그림(세로 900x1600)을 public/assets 에 넣고 여기에 한 줄 더하면 된다 */
export const BGS = [{ id: 'cheonbulam', name: '천불암', file: 'selfie_bg.webp', stamp: '불사의 문 · 천불암' }]
/** 같이 찍을 친구: 아이 12명 + 단호스님(키: 그림 높이 px, 배경 1280 기준) */
const FRIENDS = [...CHARS.map(c => ({ id: c.id, name: c.name, h: c.id === 'bigmonk' ? 600 : 470 })), { id: 'danho', name: '단호스님', h: 560 }]
const W = 720, H = 1280
/** 나(사진)의 처음 자리: 왼쪽, 아래가 살짝 잘리게(셀카처럼) */
const ME_X = 190, meH = (w: number, h: number) => Math.round(H * 0.64 * Math.max(1, h / w * 0.75))
const FREE_KEY = 'gow.selfie.free', OFFER_KEY = 'gow.selfie.offered'
/** 얼굴 고르기 3가지(휴대폰이 이미 보정해 주므로 갸름·눈 키우기는 쓰지 않는다). 노을빛은 배경에 맞춰 늘 조금 */
export const LOOKS: { name: string; b: Beauty }[] = [
  { name: '원본', b: { smooth: 0, white: 0, slim: 0, eye: 0 } },
  { name: '자연스럽게', b: { smooth: 0.45, white: 0.25, slim: 0, eye: 0 } },
  { name: '화사하게', b: { smooth: 0.7, white: 0.5, slim: 0, eye: 0 } },
]
const WARM = 0.2
const SVG = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const IC = {
  erase: SVG('<path d="M4 15.5 13.5 6l6 6-9.5 9.5H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m9 10.5 6 6M11 21.5h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  face: SVG('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="10" r="1.3" fill="currentColor"/><circle cx="15" cy="10" r="1.3" fill="currentColor"/><path d="M8 14.5q4 3.5 8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  undo: SVG('<path d="M5 8h9a5.5 5.5 0 0 1 0 11H8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="m8.5 4-4 4 4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  flip: SVG('<path d="M12 3v18" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2.5"/><path d="M9.5 6 3 18h6.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14.5 6 21 18h-6.5z" fill="currentColor"/>'),
  cam: SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/>'),
  shot: SVG('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="6" fill="currentColor"/>'),
  album: SVG('<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m4 18 5.5-6 4 4 2.5-2.5L20 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="9" r="1.6" fill="currentColor"/>'),
  save: SVG('<path d="M12 3v11m-4.5-4.5L12 14l4.5-4.5M4 20h16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  share: SVG('<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  order: SVG('<rect x="3" y="3" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="9" width="12" height="12" rx="2" fill="currentColor"/>'),
}

interface Item { kind: 'friend' | 'me'; id: string; img: CanvasImageSource; iw: number; ih: number; x: number; y: number; h: number; flip: boolean; /** 사람 몸 가운데(그림 폭 비율, 기본 .5) */ ax?: number }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const loadImg = (file: string) => { const im = new Image(); im.decoding = 'async'; im.src = assetUrl(file); return im.decode().then(() => im) }

/** 첫 입장 때 한 번 권한다(테스트 브라우저에서는 ?selfie=1 일 때만) */
export function shouldOffer(): boolean {
  if (localStorage.getItem(OFFER_KEY)) return false
  if ((navigator as Navigator & { webdriver?: boolean }).webdriver && !/[?&]selfie=1/.test(location.search)) return false
  return true
}

const HTML = `
<div id="sf-head"><div id="sf-dots"></div><h2 id="sf-title"></h2><p id="sf-sub"></p><button id="sf-close" aria-label="닫기">✕</button><button id="sf-enter" class="hide">들어가기 ▶</button></div>
<div id="sf-stage"><canvas id="sf-cv" width="${W}" height="${H}"></canvas><img id="sf-done" alt="완성된 기념사진" class="hide"><div id="sf-wait" class="hide"></div><button id="sf-pop" class="hide"></button></div>
<div id="sf-panel">
  <div class="sf-step" data-s="0"><div id="sf-bgs" class="sf-grid"></div><button class="sf-main" id="sf-bg-ok">이 배경으로</button><button class="sf-link" id="sf-skip">건너뛰고 바로 들어가기</button></div>
  <div class="sf-step" data-s="1"><div id="sf-friends" class="sf-grid sf-friends"></div><button class="sf-main" id="sf-fr-ok">다음</button></div>
  <div class="sf-step" data-s="2">
    <div id="sf-camhelp" class="sf-help hide"></div>
    <div class="sf-tabs sf-two"><button id="sf-shot" class="sf-tab sf-pri">${IC.cam}<span>카메라로 찍기</span></button><button id="sf-album" class="sf-tab">${IC.album}<span>앨범에서 고르기</span></button></div>
    <p class="sf-note">사진은 폰 밖으로 나가지 않아요</p>
    <input id="sf-file" type="file" accept="image/*" class="hide"></div>
  <div class="sf-step" data-s="3">
    <div id="sf-faces" class="sf-faces hide">${LOOKS.map((l, i) => `<button data-k="${i}"><canvas width="160" height="128"></canvas><span>${l.name}</span></button>`).join('')}</div>
    <p id="sf-hint" class="sf-note">지울 사람을 눌러요 · 겹쳐 있으면 손가락으로 문질러요</p>
    <div class="sf-tabs"><button id="sf-t-erase" class="sf-tab on">${IC.erase}<span>사람 지우기</span></button><button id="sf-t-face" class="sf-tab">${IC.face}<span>얼굴 고르기</span></button><button id="sf-undo" class="sf-tab">${IC.undo}<span>되돌리기</span></button></div>
    <div class="sf-row"><button id="sf-retake" class="sf-ghost sf-big sf-side">다시 찍기</button><button class="sf-main sf-big" id="sf-tidy-ok">다음</button></div></div>
  <div class="sf-step" data-s="4">
    <div class="sf-tabs"><button id="sf-flip" class="sf-tab">${IC.flip}<span>좌우 바꾸기</span></button><button id="sf-order" class="sf-tab">${IC.order}<span>앞뒤 바꾸기</span></button><button id="sf-reset" class="sf-tab">${IC.undo}<span>처음대로</span></button></div>
    <div class="sf-row"><button id="sf-back" class="sf-ghost sf-big sf-side">← 다듬기</button><button class="sf-main sf-big" id="sf-make">완성하기</button></div></div>
  <div class="sf-step sf-sheet" data-s="5"><i class="sf-grip"></i>
    <p class="sf-sheet-t">기념사진이 완성됐어요</p>
    <div class="sf-tabs"><button id="sf-save" class="sf-tab sf-pri">${IC.save}<span>저장</span></button><button id="sf-share" class="sf-tab">${IC.share}<span>공유</span></button><button id="sf-again" class="sf-tab">${IC.undo}<span>다시 고치기</span></button></div>
    <p class="sf-note">저장: 사진 앱(갤러리)에 넣어요</p></div>
  <p id="sf-msg" aria-live="polite"></p>
</div>`

export function setupSelfie() {
  const root = document.createElement('section'); root.id = 'selfie'; root.className = 'hide'; root.innerHTML = HTML; document.body.appendChild(root)
  const cv = $<HTMLCanvasElement>('sf-cv'), ctx = cv.getContext('2d')!
  const STEPS = [['배경 고르기', '기념사진을 찍을 곳을 골라요'], ['같이 찍을 친구 고르기', '최대 2명까지 · 다시 누르면 빼기'], ['찍기', '화면 속 그림 안에 내 모습이 들어가요'],
    ['사진 다듬기', '지울 사람은 지우고, 얼굴을 골라요'], ['자리 맞추기', '끌어서 옮기고, 두 손가락으로 크기'], ['완성', '「저장」을 누르면 사진 앱에 넣을 수 있어요']]
  let step = 0, bg = 0, bgImg: HTMLImageElement | null = null
  let picked: string[] = [], items: Item[] = [], sel: Item | null = null
  let onEnter: () => void = () => {}
  const poses = new Map<string, Promise<HTMLImageElement>>()
  const pose = (id: string) => { let p = poses.get(id); if (!p) { p = loadImg(`pose_${id}.webp`); p.catch(() => poses.delete(id)); poses.set(id, p) } return p }
  const msg = (t: string) => { $('sf-msg').textContent = t }
  const wait = (t: string) => { const w = $('sf-wait'); w.textContent = t; w.classList.toggle('hide', !t) }

  // ── 그리기 ──
  const draw = (withSel = true) => {
    if (step === 3) { drawTidy(); return }
    ctx.clearRect(0, 0, W, H)
    if (bgImg) ctx.drawImage(bgImg, 0, 0, W, H); else { ctx.fillStyle = '#e8c49a'; ctx.fillRect(0, 0, W, H) }
    for (const it of items) {
      const w = it.h * it.iw / it.ih, ax = it.flip ? 1 - (it.ax ?? .5) : (it.ax ?? .5), x0 = it.x - w * ax, y0 = it.y - it.h
      if (it.kind === 'friend') {   // 발밑 그림자
        ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.filter = 'blur(8px)'; ctx.beginPath(); ctx.ellipse(it.x, it.y - 4, w * 0.42, w * 0.08, 0, 0, 7); ctx.fill(); ctx.restore()
      }
      ctx.save()
      if (it.flip) { const cx = x0 + w / 2; ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0) }
      ctx.drawImage(it.img, x0, y0, w, it.h)
      ctx.restore()
      if (withSel && it === sel && step === 4 && (drag || pinch)) {
        ctx.save(); ctx.setLineDash([14, 10]); ctx.lineWidth = 4; ctx.strokeStyle = '#ffd779'; ctx.strokeRect(x0, Math.max(y0, 0), w, Math.min(it.h, H - Math.max(y0, 0))); ctx.restore()
      }
    }
  }

  // ── ① 배경 ──
  const bgGrid = $('sf-bgs')
  const drawBgs = () => {
    bgGrid.innerHTML = BGS.map((b, i) => `<button data-i="${i}" class="${i === bg ? 'on' : ''}"><img src="${assetUrl(b.file)}" alt=""><span>${b.name}</span></button>`).join('')
      + '<div class="sf-soon"><span>새 배경<br>곧 열려요</span></div>'
  }
  bgGrid.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (!b) return; bg = +(b.dataset.i ?? 0); drawBgs(); void loadBg() })
  const loadBg = async () => { try { bgImg = await loadImg(BGS[bg].file) } catch { bgImg = null } draw() }

  // ── ② 친구 ──
  const frGrid = $('sf-friends')
  const drawFriends = () => {
    frGrid.innerHTML = FRIENDS.map(f => {
      const n = picked.indexOf(f.id)
      return `<button data-id="${f.id}" class="${n >= 0 ? 'on' : ''}"><img src="${assetUrl(`pose_${f.id}.webp`)}" alt=""><span>${f.name}</span>${n >= 0 ? `<b>${n + 1}</b>` : ''}</button>`
    }).join('')
  }
  /** 고른 친구를 배경 오른쪽에 나란히 세운다(사람은 왼쪽) */
  const layoutFriends = async () => {
    const imgs = await Promise.all(picked.map(id => pose(id).catch(() => null)))
    const me = items.find(i => i.kind === 'me')
    items = []
    const xs = picked.length === 1 ? [540] : [500, 632]
    picked.forEach((id, k) => {
      const im = imgs[k]; if (!im) return
      const f = FRIENDS.find(x => x.id === id)!
      items.push({ kind: 'friend', id, img: im, iw: im.naturalWidth, ih: im.naturalHeight, x: xs[k], y: 1010 - k * 18, h: f.h, flip: false })
    })
    if (me) items.push(me)
    draw()
  }
  frGrid.addEventListener('click', e => {
    const b = (e.target as Element).closest('button'); if (!b) return
    const id = b.dataset.id!, n = picked.indexOf(id)
    if (n >= 0) picked.splice(n, 1); else { if (picked.length >= 2) picked.shift(); picked.push(id) }
    drawFriends(); void layoutFriends()
  })

  // ── MediaPipe (처음 쓸 때 한 번 받기) ──
  /** 모델 위치: 보통은 주소, 미리보기는 .mjs(모델을 base64 로 담은 파일) */
  const model = async (u: string) => {
    if (!u.endsWith('.mjs')) return { modelAssetPath: u }
    const b = atob((await import(/* @vite-ignore */ u)).default as string), a = new Uint8Array(b.length)
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i)
    return { modelAssetBuffer: a }
  }
  let mp: Promise<{ seg: any; face: any } | null> | null = null
  const loadMp = () => mp ??= (async () => {
    try {
      const mod: any = await import(/* @vite-ignore */ VISION_URL)
      const fs = await mod.FilesetResolver.forVisionTasks(WASM_BASE)
      const sm = await model(SEG_MODEL)
      const mk = (d: 'GPU' | 'CPU') => mod.ImageSegmenter.createFromOptions(fs, { baseOptions: { ...sm, delegate: d }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false })
      let seg: any; try { seg = await mk('GPU') } catch { seg = await mk('CPU') }
      let face: any = null
      try { face = await mod.FaceLandmarker.createFromOptions(fs, { baseOptions: { ...await model(FACE_MODEL), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 4 }) } catch (e) { console.warn('face', e) }
      return { seg, face }
    } catch (e) { console.warn('mediapipe', e); return null }
  })()
  let segMode: 'VIDEO' | 'IMAGE' = 'VIDEO'
  const setMode = async (seg: any, m: 'VIDEO' | 'IMAGE') => { if (segMode !== m) { await seg.setOptions({ runningMode: m }); segMode = m } }
  /** 신뢰도 가림막 → 알파 캔버스 */
  const maskCv = document.createElement('canvas'), mctx = maskCv.getContext('2d')!
  const maskToCanvas = (mask: any) => {
    const w = mask.width, h = mask.height, f: Float32Array = mask.getAsFloat32Array()
    if (maskCv.width !== w || maskCv.height !== h) { maskCv.width = w; maskCv.height = h }
    const id = mctx.createImageData(w, h)
    for (let i = 0; i < w * h; i++) { const a = Math.min(1, Math.max(0, (f[i] - 0.25) / 0.5)); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = a * 255 }
    mctx.putImageData(id, 0, 0)
    return maskCv
  }
  /** 가림막에서 사람 몸의 가로 가운데(0~1). 못 찾으면 .5 */
  const maskCenter = (m: HTMLCanvasElement) => {
    const d = m.getContext('2d')!.getImageData(0, 0, m.width, m.height).data; let sx = 0, n = 0
    for (let y = 0; y < m.height; y += 3) for (let x = 0; x < m.width; x += 3) { const a = d[(y * m.width + x) * 4 + 3]; if (a > 128) { sx += x; n++ } }
    return n > 50 ? sx / n / m.width : .5
  }
  /** src 에 가림막을 씌운 새 캔버스(가림막 없으면 둥근 액자) */
  const cutOut = (src: CanvasImageSource, w: number, h: number, mask: HTMLCanvasElement | null, out?: HTMLCanvasElement) => {
    const o = out ?? document.createElement('canvas'); if (o.width !== w || o.height !== h) { o.width = w; o.height = h }
    const c = o.getContext('2d')!; c.globalCompositeOperation = 'source-over'; c.filter = 'none'; c.clearRect(0, 0, w, h)
    if (mask) {
      c.drawImage(src, 0, 0, w, h); c.globalCompositeOperation = 'destination-in'; c.filter = `blur(${Math.max(1, w / 500)}px)`; c.drawImage(mask, 0, 0, w, h)
    } else {   // 오리기 도구를 못 받았을 때: 둥근 사진 액자
      const r = w * 0.06; c.beginPath(); if (c.roundRect) c.roundRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92, r); else c.rect(w * 0.04, h * 0.04, w * 0.92, h * 0.92)
      c.fillStyle = '#fff8ec'; c.fill(); c.save(); c.clip(); c.drawImage(src, w * 0.07, h * 0.07, w * 0.86, h * 0.86); c.restore()
    }
    c.globalCompositeOperation = 'source-over'; c.filter = 'none'
    return o
  }
  const warmIt = (src: HTMLCanvasElement, out: HTMLCanvasElement) => {
    if (out.width !== src.width || out.height !== src.height) { out.width = src.width; out.height = src.height }
    const c = out.getContext('2d')!; c.clearRect(0, 0, out.width, out.height); c.drawImage(src, 0, 0)
    { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(255,170,95,${WARM * 0.3})`; c.fillRect(0, 0, out.width, out.height); c.globalCompositeOperation = 'source-over' }
    return out
  }

  // ── ③ 찍기 ──
  const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.setAttribute('playsinline', '')
  let stream: MediaStream | null = null, live = 0, camTok = 0, mpNow: { seg: any; face: any } | null = null
  const frameCv = document.createElement('canvas'), liveCut = document.createElement('canvas')
  const meItem = (img: HTMLCanvasElement): Item => {
    const old = items.find(i => i.kind === 'me')
    return old ? Object.assign(old, { img, iw: img.width, ih: img.height }) : { kind: 'me', id: 'me', img, iw: img.width, ih: img.height, x: ME_X, y: H + 40, h: meH(img.width, img.height), flip: false }
  }
  const putMe = (img: HTMLCanvasElement, ax?: number) => { const it = meItem(img); if (ax !== undefined) it.ax = ax; if (!items.includes(it)) items.push(it); return it }
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  const CAM_DENIED = isIOS ? '카메라가 막혀 있어요. 주소창 왼쪽 「가가」 → 웹사이트 설정 → 카메라 「허용」으로 바꾼 뒤 다시 눌러 주세요'
    : '카메라가 막혀 있어요. 주소창 왼쪽 자물쇠 → 권한 → 카메라 「허용」으로 바꾼 뒤 다시 눌러 주세요'
  const camHelp = (t: string) => { const h = $('sf-camhelp'); h.textContent = t; h.classList.toggle('hide', !t) }
  const shotLabel = (on: boolean) => { $('sf-shot').innerHTML = on ? `${IC.shot}<span>찍기</span>` : `${IC.cam}<span>카메라로 찍기</span>` }
  const stopCam = () => { shotLabel(false); camTok++; cancelAnimationFrame(live); live = 0; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null }
  const startCam = async () => {
    camHelp('')
    if (!navigator.mediaDevices?.getUserMedia) { camHelp('이 브라우저에서는 카메라를 쓸 수 없어요. 「앨범에서 고르기」로 사진을 넣어 주세요'); return }
    const tok = ++camTok   // 기다리는 사이 앨범으로 찍었거나 다른 단계로 가면 여기서 멈춘다
    wait('카메라를 켜고 있어요')
    let s: MediaStream
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } }, audio: false })
    } catch (e) {
      if (tok === camTok) { wait(''); camHelp((e as Error)?.name === 'NotAllowedError' ? CAM_DENIED : '카메라를 켜지 못했어요. 다른 앱이 카메라를 쓰고 있으면 닫고 다시 눌러 주세요. 「앨범에서 고르기」도 돼요') }
      return
    }
    if (tok !== camTok) { s.getTracks().forEach(t => t.stop()); return }
    stream = s; video.srcObject = s; try { await video.play() } catch { /* 아래 readyState 로 기다림 */ }
    shotLabel(true)
    wait('내 모습 오리는 도구를 받고 있어요 (처음 한 번)')
    const m0 = await loadMp(); if (tok !== camTok) return
    mpNow = m0; wait('')
    if (!mpNow) msg('오리는 도구를 받지 못해 사진 액자로 넣어요')
    else await setMode(mpNow.seg, 'VIDEO')
    let lastT = -1, lastRun = 0, liveAx: number | undefined
    const loop = () => {
      live = requestAnimationFrame(loop)
      const now = performance.now()
      if (video.readyState < 2 || video.currentTime === lastT || now - lastRun < 66) return
      lastT = video.currentTime; lastRun = now
      const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return
      if (frameCv.width !== vw || frameCv.height !== vh) { frameCv.width = vw; frameCv.height = vh }
      const fc = frameCv.getContext('2d')!; fc.save(); fc.translate(vw, 0); fc.scale(-1, 1); fc.drawImage(video, 0, 0); fc.restore()   // 거울처럼
      let m: HTMLCanvasElement | null = null
      if (mpNow) { try { const r = mpNow.seg.segmentForVideo(frameCv, now); m = maskToCanvas(r.confidenceMasks[0]); r.close?.() } catch (e) { console.warn(e) } }
      if (m && liveAx === undefined) liveAx = maskCenter(m)
      putMe(cutOut(frameCv, vw, vh, m, liveCut), liveAx); draw()
    }
    live = requestAnimationFrame(loop)
  }
  /** 찍은 사진(거울로 뒤집은 것) 또는 앨범 사진 → 오리기·사람 나누기·얼굴 점 → ④ 다듬기 */
  let still: HTMLCanvasElement | null = null, stillMask: HTMLCanvasElement | null = null, face: FacePts | null = null, stillAx = .5
  let look = 1, faceN = 0
  const beautifier = makeBeautifier()
  const meCut = document.createElement('canvas'), meWarm = document.createElement('canvas')
  /** 보정한 사진(지금 고른 얼굴) */
  const pretty = document.createElement('canvas')
  const makePretty = () => {
    if (!still) return
    const b = beautifier && look > 0 ? beautifier.run(still, LOOKS[look].b, face) : still
    if (pretty.width !== still.width || pretty.height !== still.height) { pretty.width = still.width; pretty.height = still.height }
    const c = pretty.getContext('2d')!; c.clearRect(0, 0, pretty.width, pretty.height); c.drawImage(b, 0, 0)
  }
  // ── 사람 나누기: 가림막의 이어진 덩어리 = 사람 하나(겹친 사람은 한 덩어리 → 붓으로) ──
  let mineId = 0, labels: Int32Array | null = null, comps: { id: number; n: number }[] = [], removed = new Set<number>(), cand = 0
  const brush = document.createElement('canvas'), bctx = brush.getContext('2d')!
  const keep = document.createElement('canvas')
  const history: { removed: number[]; brush: ImageData }[] = []
  const splitPeople = (m: HTMLCanvasElement) => {
    const w = m.width, h = m.height, d = m.getContext('2d')!.getImageData(0, 0, w, h).data
    const lab = new Int32Array(w * h), out: { id: number; n: number }[] = [], q = new Int32Array(w * h)
    for (let i = 0; i < w * h; i++) {
      if (lab[i] || d[i * 4 + 3] < 60) continue
      const id = out.length + 1; let qs = 0, qe = 0, n = 0; q[qe++] = i; lab[i] = id
      while (qs < qe) {
        const k = q[qs++]; n++; const x = k % w, y = (k - x) / w
        const nb = [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y > 0 ? k - w : -1, y < h - 1 ? k + w : -1]
        for (const j of nb) if (j >= 0 && !lab[j] && d[j * 4 + 3] >= 60) { lab[j] = id; q[qe++] = j }
      }
      out.push({ id, n })
    }
    labels = lab; comps = out
  }
  /** 덩어리 l 을 가까운 중심(얼굴·누른 곳)마다 나눈다. 돌려주는 값 = 중심마다의 새 번호(첫째는 l 그대로) */
  const splitComp = (l: number, cs: [number, number][]) => {
    if (!labels || !stillMask) return [l]
    const w = stillMask.width, h = stillMask.height
    const ids = cs.map((_, k) => { if (k === 0) return l; const id = comps.length + 1; comps.push({ id, n: 0 }); return id })
    const cnt = new Array(cs.length).fill(0)
    for (let i = 0; i < w * h; i++) {
      if (labels[i] !== l) continue
      const u = (i % w) / w, v = Math.floor(i / w) / h
      let best = 0, bd = Infinity
      cs.forEach((c, k) => { const dx = u - c[0], dy = (v - c[1]) * 0.35; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k } })
      labels[i] = ids[best]; cnt[best]++
    }
    ids.forEach((id, k) => { const c = comps.find(x => x.id === id); if (c) c.n = cnt[k] })
    return ids
  }
  /** 붙어 선 사람: 한 덩어리 안에 얼굴이 둘 이상이면 가까운 얼굴 쪽으로 나눈다 */
  const splitByFaces = (fs: FacePts[]) => {
    if (!labels || fs.length < 2) return
    const by = new Map<number, [number, number][]>()
    for (const f of fs) { const l = compAt(f.center[0], f.center[1], 6); if (l) { const a = by.get(l) ?? []; a.push(f.center); by.set(l, a) } }
    for (const [l, cs] of by) if (cs.length >= 2) splitComp(l, cs)
  }
  /** 사진 좌표(0~1) → 덩어리 번호(주변 몇 칸까지 찾음) */
  const compAt = (u: number, v: number, r = 0) => {
    if (!labels || !stillMask) return 0
    const w = stillMask.width, h = stillMask.height, x0 = Math.round(u * w), y0 = Math.round(v * h)
    for (let rr = 0; rr <= r; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue
      const l = labels[y * w + x]; if (l) return l
    }
    return 0
  }
  /** 남길 사람만 담은 가림막(지운 덩어리·붓 자국 빼기) */
  const buildKeep = () => {
    if (!stillMask || !labels) return null
    const w = stillMask.width, h = stillMask.height
    if (keep.width !== w || keep.height !== h) { keep.width = w; keep.height = h }
    const src = stillMask.getContext('2d')!.getImageData(0, 0, w, h), bd = bctx.getImageData(0, 0, w, h).data
    for (let i = 0; i < w * h; i++) {
      const l = labels[i]
      if (l && removed.has(l)) src.data[i * 4 + 3] = 0
      else if (bd[i * 4 + 3]) src.data[i * 4 + 3] = src.data[i * 4 + 3] * (1 - bd[i * 4 + 3] / 255)
      else if (!l && src.data[i * 4 + 3] < 60) {   // 덩어리 가장자리의 흐린 테두리: 가까운 덩어리를 따른다
        const x = i % w, y = (i - x) / w
        for (const j of [i - 2, i + 2, i - 2 * w, i + 2 * w]) { if (j < 0 || j >= w * h || (j === i - 2 && x < 2) || (j === i + 2 && x >= w - 2) || (y < 2 && j === i - 2 * w)) continue; const lj = labels[j]; if (lj && removed.has(lj)) { src.data[i * 4 + 3] = 0; break } }
      }
    }
    keep.getContext('2d')!.putImageData(src, 0, 0)
    return keep
  }
  const pushHist = () => { history.push({ removed: [...removed], brush: bctx.getImageData(0, 0, brush.width, brush.height) }); if (history.length > 30) history.shift() }
  const renderMe = () => {
    if (!still) return
    makePretty()
    const k = buildKeep() ?? stillMask
    cutOut(pretty, still.width, still.height, k, meCut)
    stillAx = k ? maskCenter(k) : .5
    putMe(warmIt(meCut, meWarm), stillAx)
  }
  // 얼굴 3장(고르기)
  const thumbs = () => {
    if (!still) return
    const sw = still.width, sh = still.height
    let cx = .5, cy = .3, r = .22
    if (face) { cx = face.center[0]; cy = face.center[1]; r = face.rad[0] * 1.5 }
    const tw = r * 2 * sw, th = tw * 0.8
    root.querySelectorAll<HTMLButtonElement>('#sf-faces button').forEach((bt, k) => {
      const c = bt.querySelector('canvas')!, x = c.getContext('2d')!
      const img = beautifier && k > 0 ? beautifier.run(still!, LOOKS[k].b, face) : still!
      x.fillStyle = '#3a2c20'; x.fillRect(0, 0, c.width, c.height)
      x.drawImage(img, cx * sw - tw / 2, cy * sh - th / 2, tw, th, 0, 0, c.width, c.height)
      bt.classList.toggle('on', k === look)
    })
  }
  const useStill = async (c: HTMLCanvasElement) => {
    stopCam(); still = c; stillMask = null; face = null; stillAx = .5; labels = null; comps = []; removed = new Set(); cand = 0; history.length = 0
    wait('내 모습을 오리고 있어요'); const m = await loadMp(); wait('')
    let faces: FacePts[] = []
    if (m) {
      try { await setMode(m.seg, 'IMAGE'); const r = m.seg.segment(c); const mc = maskToCanvas(r.confidenceMasks[0]); stillMask = document.createElement('canvas'); stillMask.width = mc.width; stillMask.height = mc.height; stillMask.getContext('2d')!.drawImage(mc, 0, 0); r.close?.() } catch (e) { console.warn(e) }
      try { const fr = m.face?.detect(c); faces = (fr?.faceLandmarks ?? []).map((l: { x: number; y: number }[]) => facePts(l, c.width, c.height)) } catch (e) { console.warn(e) }
    }
    faces.sort((a, b) => b.rad[0] - a.rad[0]); face = faces[0] ?? null; faceN = faces.length   // 가장 큰 얼굴 = 나
    let gone = 0
    if (stillMask) {
      splitPeople(stillMask); splitByFaces(faces)
      brush.width = stillMask.width; brush.height = stillMask.height; bctx.clearRect(0, 0, brush.width, brush.height)
      // 처음엔 나만 남긴다: 가장 큰 얼굴이 있는 덩어리(얼굴이 없으면 가장 큰 덩어리)
      const big = [...comps].sort((a, b) => b.n - a.n)
      const mine = face ? compAt(face.center[0], face.center[1], 6) || big[0]?.id : big[0]?.id
      const total = comps.reduce((t, x) => t + x.n, 0)
      mineId = mine ?? 0
      for (const x of comps) if (x.id !== mine) { removed.add(x.id); if (x.n > total * 0.02) gone++ }
    }
    makePretty(); thumbs(); sel = null
    go(3)
    msg(!stillMask ? '' : gone ? `뒤에 찍힌 사람 ${gone}명을 지웠어요 · 누르면 되살아나요` : !face && beautifier ? '얼굴을 찾지 못해 피부·밝기만 보정해요' : '')
  }
  // ── ④ 다듬기 그리기: 사진을 크게, 지운 곳은 어둡게, 고른 사람은 빨갛게 ──
  let tidyRect = { x: 0, y: 0, w: W, h: H }
  const ov = document.createElement('canvas')
  const drawTidy = () => {
    ctx.fillStyle = '#120d09'; ctx.fillRect(0, 0, W, H)
    if (!still) return
    const s0 = Math.min(W / still.width, H / still.height), w = still.width * s0, h = still.height * s0
    tidyRect = { x: (W - w) / 2, y: (H - h) / 2, w, h }
    ctx.drawImage(pretty, tidyRect.x, tidyRect.y, w, h)
    if (!stillMask || !labels) return
    const mw = stillMask.width, mh = stillMask.height
    if (ov.width !== mw || ov.height !== mh) { ov.width = mw; ov.height = mh }
    const oc = ov.getContext('2d')!, id = oc.createImageData(mw, mh), bd = bctx.getImageData(0, 0, mw, mh).data, md = stillMask.getContext('2d')!.getImageData(0, 0, mw, mh).data
    for (let i = 0; i < mw * mh; i++) {
      const l = labels[i]
      if (l && l === cand) { id.data[i * 4] = 255; id.data[i * 4 + 1] = 60; id.data[i * 4 + 2] = 40; id.data[i * 4 + 3] = 120 }
      else if ((l && removed.has(l)) || (bd[i * 4 + 3] > 40 && md[i * 4 + 3] >= 60)) { id.data[i * 4] = 18; id.data[i * 4 + 1] = 14; id.data[i * 4 + 2] = 10; id.data[i * 4 + 3] = 205 }
    }
    oc.putImageData(id, 0, 0)
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(ov, tidyRect.x, tidyRect.y, w, h); ctx.restore()
    if (brushing?.moved) {   // 손가락 자리 = 붓 동그라미
      ctx.save(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 6
      ctx.beginPath(); ctx.arc(brushing.x, brushing.y, BRUSH, 0, 7); ctx.stroke(); ctx.restore()
    }
  }
  let tidyTab: 'erase' | 'face' = 'erase'
  const setTab = (t: 'erase' | 'face') => {
    tidyTab = t; $('sf-t-erase').classList.toggle('on', t === 'erase'); $('sf-t-face').classList.toggle('on', t === 'face')
    $('sf-faces').classList.toggle('hide', t !== 'face'); $('sf-hint').classList.toggle('hide', t !== 'erase')
    cand = 0; pop(null); draw()
  }
  $('sf-t-erase').addEventListener('click', () => setTab('erase'))
  $('sf-t-face').addEventListener('click', () => setTab('face'))
  $('sf-faces').addEventListener('click', e => {
    const b = (e.target as Element).closest('button'); if (!b) return
    look = +b.dataset.k!; root.querySelectorAll('#sf-faces button').forEach((x, k) => x.classList.toggle('on', k === look))
    makePretty(); draw()
  })
  $('sf-undo').addEventListener('click', () => {
    const h = history.pop(); if (!h) { msg('되돌릴 것이 없어요'); return }
    removed = new Set(h.removed); bctx.putImageData(h.brush, 0, 0); cand = 0; pop(null); msg(''); draw()
  })
  /** 고른 사람 옆에 뜨는 「지우기 / 되살리기」 */
  const pop = (at: { x: number; y: number } | null) => {
    const b = $('sf-pop'); if (!at || !cand) { b.classList.add('hide'); return }
    const r = cv.getBoundingClientRect(), sr = $('sf-stage').getBoundingClientRect()
    b.textContent = removed.has(cand) ? '되살리기' : '지우기'; b.classList.remove('hide')
    const x = r.left - sr.left + at.x * r.width / W, y = r.top - sr.top + at.y * r.height / H
    b.style.left = `${Math.max(8, Math.min(sr.width - 140, x - 66))}px`; b.style.top = `${Math.max(8, Math.min(sr.height - 70, y - 80))}px`
  }
  $('sf-pop').addEventListener('click', () => {
    if (!cand) return
    pushHist(); const was = removed.has(cand); if (was) removed.delete(cand); else removed.add(cand)
    msg(was ? '되살렸어요' : '지웠어요 · 「되돌리기」로 되돌릴 수 있어요'); cand = 0; pop(null); draw()
  })
  const toPhoto = (p: { x: number; y: number }) => ({ u: (p.x - tidyRect.x) / tidyRect.w, v: (p.y - tidyRect.y) / tidyRect.h })
  const BRUSH = 36   // 붓 반지름(그림 720 기준)
  let brushing: { x: number; y: number; moved: boolean } | null = null
  const brushLine = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    if (!stillMask) return
    const pa = toPhoto(a), pb = toPhoto(b), mw = brush.width, mh = brush.height
    bctx.strokeStyle = '#fff'; bctx.lineCap = 'round'; bctx.lineWidth = Math.max(6, BRUSH * 2 / tidyRect.w * mw)
    bctx.beginPath(); bctx.moveTo(pa.u * mw, pa.v * mh); bctx.lineTo(pb.u * mw, pb.v * mh); bctx.stroke()
  }
  const shoot = () => {
    if (!stream || !video.videoWidth) { msg('카메라를 켜고 있어요. 잠시 뒤 다시 눌러 주세요'); return }
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight
    const x = c.getContext('2d')!; x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(video, 0, 0)
    $('sf-stage').classList.add('flash'); setTimeout(() => $('sf-stage').classList.remove('flash'), 300)
    void useStill(c)
  }
  $('sf-shot').addEventListener('click', () => { if (stream && video.videoWidth) shoot(); else void startCam() })
  $('sf-album').addEventListener('click', () => $<HTMLInputElement>('sf-file').click())
  $<HTMLInputElement>('sf-file').addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (!f) return
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      await useStill(c)
    } catch { msg('사진을 열지 못했어요') }
  })

  // ── ④ 다듬기 · ⑤ 자리 맞추기: 손가락 ──
  let rq = 0
  const toStage = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height } }
  const hit = (p: { x: number; y: number }) => {
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i], w = it.h * it.iw / it.ih, ax = it.flip ? 1 - (it.ax ?? .5) : (it.ax ?? .5), x0 = it.x - w * ax; if (p.x > x0 && p.x < x0 + w && p.y < it.y && p.y > it.y - it.h) return it }
    return null
  }
  const pts = new Map<number, { x: number; y: number }>()
  let drag: { it: Item; x: number; y: number; ix: number; iy: number } | null = null, pinch: { d: number; h: number; it: Item } | null = null
  cv.addEventListener('pointerdown', e => {
    if (step === 3) {
      if (tidyTab !== 'erase' || !stillMask) return
      cv.setPointerCapture(e.pointerId); brushing = { ...toStage(e), moved: false }; return
    }
    if (step !== 4) return
    cv.setPointerCapture(e.pointerId); const p = toStage(e); pts.set(e.pointerId, p)
    if (pts.size === 1) { const it = hit(p) ?? sel; if (it) { sel = it; drag = { it, x: p.x, y: p.y, ix: it.x, iy: it.y } } draw() }
    else if (pts.size === 2 && sel) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), h: sel.h, it: sel }; drag = null }
  })
  cv.addEventListener('pointermove', e => {
    if (step === 3 && brushing) {
      const p = toStage(e)
      if (!brushing.moved && Math.hypot(p.x - brushing.x, p.y - brushing.y) < 10) return
      if (!brushing.moved) { brushing.moved = true; pushHist(); cand = 0; pop(null) }
      brushLine(brushing, p); brushing.x = p.x; brushing.y = p.y
      cancelAnimationFrame(rq); rq = requestAnimationFrame(() => draw()); return
    }
    if (!pts.has(e.pointerId)) return
    const p = toStage(e); pts.set(e.pointerId, p)
    if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()]; pinch.it.h = Math.max(160, Math.min(2400, pinch.h * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(20, pinch.d))); draw() }
    else if (drag) { drag.it.x = drag.ix + p.x - drag.x; drag.it.y = drag.iy + p.y - drag.y; draw() }
  })
  const up = (e: PointerEvent) => {
    if (step === 3 && brushing) {
      const b = brushing; brushing = null
      if (b.moved || e.type === 'pointercancel') { draw(); return }
      const t = toPhoto(b); let l = t.u >= 0 && t.u <= 1 && t.v >= 0 && t.v <= 1 ? compAt(t.u, t.v, 3) : 0
      // 얼굴을 못 찾은 사람이 나와 붙어 있으면: 내 얼굴에서 먼 곳을 누르면 그 쪽만 따로 고른다
      if (l && l === mineId && face && Math.abs(t.u - face.center[0]) > face.rad[0] * 1.6) l = splitComp(l, [face.center, [t.u, t.v]])[1]
      cand = l === cand ? 0 : l; pop(cand ? b : null); draw(); return
    }
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { const d = drag; drag = null; if (d) draw() }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  cv.addEventListener('wheel', e => { if (step !== 4 || !sel) return; e.preventDefault(); sel.h = Math.max(160, Math.min(2400, sel.h * (e.deltaY < 0 ? 1.06 : 0.94))); draw() }, { passive: false })
  $('sf-flip').addEventListener('click', () => { const it = sel ?? items.find(i => i.kind === 'me'); if (it) { it.flip = !it.flip; draw() } })
  $('sf-order').addEventListener('click', () => { const me = items.find(i => i.kind === 'me'); if (!me) return; const i = items.indexOf(me); items.splice(i, 1); if (i === items.length) items.unshift(me); else items.push(me); draw() })
  $('sf-reset').addEventListener('click', () => { const me = items.find(i => i.kind === 'me'); items = me ? [me] : []; if (me) Object.assign(me, { x: ME_X, y: H + 40, h: meH(me.iw, me.ih), flip: false }); void layoutFriends() })
  $('sf-retake').addEventListener('click', () => go(2))
  $('sf-back').addEventListener('click', () => go(3))
  $('sf-tidy-ok').addEventListener('click', () => { renderMe(); sel = items.find(i => i.kind === 'me') ?? null; go(4) })

  // ── ⑤ 완성(첫 장 무료, 그다음 100 크레딧) ──
  const freeLeft = () => !localStorage.getItem(FREE_KEY)
  const makeLabel = () => { $('sf-make').innerHTML = freeLeft() ? '완성하기<small>첫 장은 무료</small>' : `완성하기 · ${COST.selfie}<small>불사의 문 크레딧 ${totalCredit()}</small>` }
  let doneUrl = '', doneBlob: Blob | null = null
  const stampText = () => {
    const d = new Date(), nick = getMe()?.nickname || getMe()?.alias || ''
    return `${nick ? nick + ' · ' : ''}${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} 첫 도전 기념`
  }
  const finish = async () => {
    if (!items.some(i => i.kind === 'me')) { msg('먼저 사진을 찍어 주세요'); return }
    if (freeLeft()) localStorage.setItem(FREE_KEY, String(Date.now()))
    else if (!spend('selfie', BGS[bg].id)) { msg(`불사의 문 크레딧이 모자라요 (지금 ${totalCredit()}, 기념사진 ${COST.selfie}). 트레이닝센터 크레딧과는 따로예요. 여정에서 연꽃을 모아 보세요`); return }
    draw(false)
    // 액자 · 기념 도장 · 입장 도장
    ctx.save(); ctx.strokeStyle = '#f5e6c8'; ctx.lineWidth = 24; ctx.strokeRect(12, 12, W - 24, H - 24)
    const y = H - 230; ctx.fillStyle = 'rgba(120,30,25,.86)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(70, y, W - 140, 112, 20); else ctx.rect(70, y, W - 140, 112); ctx.fill()
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe196'; ctx.font = "800 40px 'Noto Serif KR', serif"; ctx.fillText(BGS[bg].stamp, W / 2, y + 52)
    ctx.fillStyle = '#fff0dc'; ctx.font = '500 24px sans-serif'; ctx.fillText(stampText(), W / 2, y + 92)
    ctx.strokeStyle = '#c8322a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(W - 110, 130, 62, 0, 7); ctx.stroke()
    ctx.fillStyle = '#c8322a'; ctx.font = '800 34px serif'; ctx.fillText('입장', W - 110, 128); ctx.font = '700 20px sans-serif'; ctx.fillText('불사의 문', W - 110, 158)
    ctx.restore()
    doneBlob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/jpeg', 0.92))
    if (doneUrl) URL.revokeObjectURL(doneUrl)
    doneUrl = doneBlob ? URL.createObjectURL(doneBlob) : cv.toDataURL('image/jpeg', 0.9)
    $<HTMLImageElement>('sf-done').src = doneUrl
    go(5)
  }
  $('sf-make').addEventListener('click', () => void finish())
  const fileName = () => { const d = new Date(); return `불사의문-기념사진-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.jpg` }
  const download = () => { const a = document.createElement('a'); a.href = doneUrl; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove(); msg('사진을 저장했어요 (갤러리 · 다운로드). 안 보이면 사진을 꾹 눌러 저장해 주세요') }
  const shareFile = async (text?: string) => {
    if (!doneBlob) return false
    const file = new File([doneBlob], fileName(), { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], ...(text ? { text } : {}) }); return true } catch { return true } }
    return false
  }
  // 아이폰은 웹페이지가 사진 앱에 바로 넣을 수 없다 → 공유창(「이미지 저장」), 그것도 안 되면 꾹 눌러 저장 안내. 파일 다운로드는 하지 않는다
  $('sf-save').addEventListener('click', async () => {
    if (isIOS) { if (!await shareFile()) msg('사진을 꾹 눌러 「사진 앱에 저장」을 눌러 주세요'); else msg('열린 창에서 「이미지 저장」을 누르면 사진 앱에 들어가요'); return }
    download()
  })
  $('sf-share').addEventListener('click', async () => { if (!await shareFile('불사의 문 · 천불암 앞에서 아바타 친구들과 찍은 기념사진이에요')) msg('이 브라우저는 공유를 못 해요. 먼저 저장한 뒤 보내 주세요') })
  $('sf-again').addEventListener('click', () => go(4))
  $('sf-enter').addEventListener('click', () => { close(); onEnter() })
  $('sf-close').addEventListener('click', () => close())
  $('sf-skip').addEventListener('click', () => { close(); onEnter() })
  $('sf-bg-ok').addEventListener('click', () => go(1))
  $('sf-fr-ok').addEventListener('click', () => { if (!picked.length) { msg('같이 찍을 친구를 한 명 이상 골라 주세요'); return } go(2) })

  // ── 단계 바꾸기 ──
  const go = (s: number) => {
    step = s; msg('')
    $('sf-dots').innerHTML = STEPS.map((_, i) => `<i class="${i <= s ? 'on' : ''}"></i>`).join('')
    $('sf-title').textContent = `${'①②③④⑤⑥'[s]} ${STEPS[s][0]}`; $('sf-sub').textContent = STEPS[s][1]
    for (const el of root.querySelectorAll<HTMLElement>('.sf-step')) el.classList.toggle('hide', +el.dataset.s! !== s)
    $('sf-done').classList.toggle('hide', s !== 5); cv.classList.toggle('hide', s === 5)
    $('sf-enter').classList.toggle('hide', s !== 5); $('sf-close').classList.toggle('hide', s === 5); root.classList.toggle('sf-fin', s === 5)
    cand = 0; pop(null)
    if (s === 3) setTab(tidyTab)
    if (s !== 2) stopCam(); else { camHelp(''); shotLabel(!!stream) }
    if (s === 4) { makeLabel(); draw() }
    if (s < 2) draw()
  }
  const close = () => { stopCam(); root.classList.add('hide'); wait('') }
  // 점검용(테스트에서 읽기만)
  ;(window as unknown as { __selfie: unknown }).__selfie = { get step() { return step }, get items() { return items.map(i => ({ kind: i.kind, id: i.id, x: i.x, y: i.y, h: i.h })) }, get face() { return !!face }, get mask() { return !!stillMask }, get picked() { return [...picked] }, get people() { return comps.filter(c => c.n > comps.reduce((t, x) => t + x.n, 0) * 0.02).length }, get removed() { return [...removed] }, get look() { return look }, get faceN() { return faceN }, get tidyRect() { return tidyRect } }
  return {
    /** opts.enter = 「들어가기」를 누르면 할 일(여행 시작) */
    open(opts: { enter: () => void; char?: string }) {
      onEnter = opts.enter; localStorage.setItem(OFFER_KEY, '1')
      if (!picked.length) picked = [opts.char && FRIENDS.some(f => f.id === opts.char) ? opts.char : 'monk', 'danho']
      root.classList.remove('hide'); drawBgs(); drawFriends(); void loadBg(); void layoutFriends(); go(0)
      void loadMp()   // 미리 받아 두기
    },
  }
}
