// v33 아바타와 기념사진(입장 전): ① 배경 고르기 → ② 같이 찍을 친구(최대 2) → ③ 찍기(카메라·앨범) → ④ 자리 맞추기·얼굴 보정 → ⑤ 완성(저장·보내기·들어가기)
// - 사진은 이 기기 안에서만 쓴다. 저장·전송 없음(받는 것은 MediaPipe 도구·모델 파일뿐).
// - 내 모습 오리기 = MediaPipe 셀카 분리(selfie_segmenter), 얼굴 보정 = beautify.ts(WebGL).
// - 첫 장은 무료, 그다음부터 완성할 때마다 게임 크레딧 100(credits.ts COST.selfie, 서버 SPEND_COST.selfie).
// - 배경은 BGS 목록에 그림만 더하면 늘어난다(지금은 천불암 하나).
import { assetUrl } from './assets'
import { CHARS } from './chars'
import { COST, spend, totalCredit } from './credits'
import { getMe } from './net'
import { BEAUTY0, facePts, makeBeautifier, type Beauty, type FacePts } from './beautify'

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
<div id="sf-head"><div id="sf-dots"></div><h2 id="sf-title"></h2><p id="sf-sub"></p><button id="sf-close" aria-label="닫기">✕</button></div>
<div id="sf-stage"><canvas id="sf-cv" width="${W}" height="${H}"></canvas><img id="sf-done" alt="완성된 기념사진" class="hide"><div id="sf-wait" class="hide"></div></div>
<div id="sf-panel">
  <div class="sf-step" data-s="0"><div id="sf-bgs" class="sf-grid"></div><button class="sf-main" id="sf-bg-ok">이 배경으로</button><button class="sf-link" id="sf-skip">건너뛰고 바로 들어가기</button></div>
  <div class="sf-step" data-s="1"><div id="sf-friends" class="sf-grid sf-friends"></div><button class="sf-main" id="sf-fr-ok">다음</button></div>
  <div class="sf-step" data-s="2"><p class="sf-note">사진은 폰 밖으로 나가지 않아요</p>
    <div class="sf-row"><button id="sf-album" class="sf-ghost">앨범에서</button><button id="sf-shot" class="sf-shutter" aria-label="찍기"></button><button id="sf-timer" class="sf-ghost">3초 타이머</button></div>
    <input id="sf-file" type="file" accept="image/*" class="hide"></div>
  <div class="sf-step" data-s="3">
    <div class="sf-sliders">
      <label>피부 매끈<input type="range" id="sf-b-smooth" min="0" max="100"></label><label>화사하게<input type="range" id="sf-b-white" min="0" max="100"></label>
      <label>얼굴 갸름<input type="range" id="sf-b-slim" min="0" max="100"></label><label>눈 크게<input type="range" id="sf-b-eye" min="0" max="100"></label>
      <label>노을빛<input type="range" id="sf-b-warm" min="0" max="100"></label></div>
    <div class="sf-row sf-small"><button id="sf-flip" class="sf-ghost">좌우 뒤집기</button><button id="sf-order" class="sf-ghost">앞/뒤 바꾸기</button><button id="sf-reset" class="sf-ghost">처음대로</button></div>
    <div class="sf-row"><button id="sf-retake" class="sf-ghost">다시 찍기</button><button class="sf-main" id="sf-make">완성</button></div></div>
  <div class="sf-step" data-s="4">
    <div class="sf-row sf-small"><button id="sf-save" class="sf-ghost">저장하기</button><button id="sf-share" class="sf-ghost">보내기</button><button id="sf-again" class="sf-ghost">다시 찍기</button></div>
    <button class="sf-main" id="sf-enter">불사의 문 들어가기 ▶</button></div>
  <p id="sf-msg" aria-live="polite"></p>
</div>`

export function setupSelfie() {
  const root = document.createElement('section'); root.id = 'selfie'; root.className = 'hide'; root.innerHTML = HTML; document.body.appendChild(root)
  const cv = $<HTMLCanvasElement>('sf-cv'), ctx = cv.getContext('2d')!
  const STEPS = [['배경 고르기', '기념사진을 찍을 곳을 골라요'], ['같이 찍을 친구 고르기', '최대 2명까지 · 다시 누르면 빼기'], ['찍기', '화면 속 그림 안에 내 모습이 들어가요'],
    ['자리 맞추기 · 얼굴 보정', '끌어서 옮기고, 두 손가락으로 크기 조절'], ['완성', '길게 누르거나 「저장하기」로 간직해요']]
  let step = 0, bg = 0, bgImg: HTMLImageElement | null = null
  let picked: string[] = [], items: Item[] = [], sel: Item | null = null
  let onEnter: () => void = () => {}
  const poses = new Map<string, Promise<HTMLImageElement>>()
  const pose = (id: string) => { let p = poses.get(id); if (!p) { p = loadImg(`pose_${id}.webp`); p.catch(() => poses.delete(id)); poses.set(id, p) } return p }
  const msg = (t: string) => { $('sf-msg').textContent = t }
  const wait = (t: string) => { const w = $('sf-wait'); w.textContent = t; w.classList.toggle('hide', !t) }

  // ── 그리기 ──
  let warm = 0.25
  const draw = (withSel = true) => {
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
      if (withSel && it === sel && step === 3) {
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
      try { face = await mod.FaceLandmarker.createFromOptions(fs, { baseOptions: { ...await model(FACE_MODEL), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1 }) } catch (e) { console.warn('face', e) }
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
    if (warm > 0) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(255,170,95,${warm * 0.3})`; c.fillRect(0, 0, out.width, out.height); c.globalCompositeOperation = 'source-over' }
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
  const stopCam = () => { camTok++; cancelAnimationFrame(live); live = 0; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null }
  const startCam = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { msg('이 브라우저에서는 카메라를 쓸 수 없어요. 「앨범에서」로 사진을 골라 주세요'); return }
    const tok = ++camTok   // 기다리는 사이 앨범으로 찍었거나 다른 단계로 가면 여기서 멈춘다
    wait('카메라를 켜고 있어요')
    let s: MediaStream
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } }, audio: false })
    } catch { if (tok === camTok) { wait(''); msg('카메라를 켜지 못했어요. 「앨범에서」로 사진을 골라도 돼요') } return }
    if (tok !== camTok) { s.getTracks().forEach(t => t.stop()); return }
    stream = s; video.srcObject = s; try { await video.play() } catch { /* 아래 readyState 로 기다림 */ }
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
  /** 찍은 사진(거울로 뒤집은 것) 또는 앨범 사진 → 오리기·얼굴 점 → ④ */
  let still: HTMLCanvasElement | null = null, stillMask: HTMLCanvasElement | null = null, face: FacePts | null = null, stillAx = .5
  const beauty: Beauty = { ...BEAUTY0 }
  const beautifier = makeBeautifier()
  const meCut = document.createElement('canvas'), meWarm = document.createElement('canvas')
  const renderMe = () => {
    if (!still) return
    const b = beautifier ? beautifier.run(still, beauty, face) : still
    cutOut(b, still.width, still.height, stillMask, meCut)
    putMe(warmIt(meCut, meWarm), stillAx); draw()
  }
  const useStill = async (c: HTMLCanvasElement) => {
    stopCam(); still = c; stillMask = null; face = null; stillAx = .5
    wait('내 모습을 오리고 있어요'); const m = await loadMp(); wait('')
    if (m) {
      try { await setMode(m.seg, 'IMAGE'); const r = m.seg.segment(c); const mc = maskToCanvas(r.confidenceMasks[0]); stillMask = document.createElement('canvas'); stillMask.width = mc.width; stillMask.height = mc.height; stillMask.getContext('2d')!.drawImage(mc, 0, 0); stillAx = maskCenter(stillMask); r.close?.() } catch (e) { console.warn(e) }
      try { const fr = m.face?.detect(c); const l = fr?.faceLandmarks?.[0]; if (l) face = facePts(l, c.width, c.height) } catch (e) { console.warn(e) }
    }
    msg(face ? '' : beautifier ? '얼굴을 찾지 못해 피부·밝기 보정만 해요' : '')
    renderMe(); sel = items.find(i => i.kind === 'me') ?? null; go(3)
  }
  const shoot = () => {
    if (!stream || !video.videoWidth) { msg('카메라가 아직 켜지지 않았어요'); return }
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight
    const x = c.getContext('2d')!; x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(video, 0, 0)
    $('sf-stage').classList.add('flash'); setTimeout(() => $('sf-stage').classList.remove('flash'), 300)
    void useStill(c)
  }
  $('sf-shot').addEventListener('click', shoot)
  $('sf-timer').addEventListener('click', () => {
    let n = 3; const tick = () => { if (step !== 2) { wait(''); return } if (n === 0) { wait(''); shoot(); return } wait(String(n)); n--; setTimeout(tick, 1000) }; tick()
  })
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

  // ── ④ 자리 맞추기 · 보정 ──
  const sliders: [keyof Beauty | 'warm', string][] = [['smooth', 'sf-b-smooth'], ['white', 'sf-b-white'], ['slim', 'sf-b-slim'], ['eye', 'sf-b-eye'], ['warm', 'sf-b-warm']]
  let rq = 0
  for (const [k, id] of sliders) {
    const el = $<HTMLInputElement>(id); el.value = String(Math.round((k === 'warm' ? warm : beauty[k]) * 100))
    el.addEventListener('input', () => { const v = +el.value / 100; if (k === 'warm') warm = v; else beauty[k] = v; cancelAnimationFrame(rq); rq = requestAnimationFrame(renderMe) })
  }
  const toStage = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height } }
  const hit = (p: { x: number; y: number }) => {
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i], w = it.h * it.iw / it.ih, ax = it.flip ? 1 - (it.ax ?? .5) : (it.ax ?? .5), x0 = it.x - w * ax; if (p.x > x0 && p.x < x0 + w && p.y < it.y && p.y > it.y - it.h) return it }
    return null
  }
  const pts = new Map<number, { x: number; y: number }>()
  let drag: { it: Item; x: number; y: number; ix: number; iy: number } | null = null, pinch: { d: number; h: number; it: Item } | null = null
  cv.addEventListener('pointerdown', e => {
    if (step !== 3) return
    cv.setPointerCapture(e.pointerId); const p = toStage(e); pts.set(e.pointerId, p)
    if (pts.size === 1) { const it = hit(p) ?? sel; if (it) { sel = it; drag = { it, x: p.x, y: p.y, ix: it.x, iy: it.y } } draw() }
    else if (pts.size === 2 && sel) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), h: sel.h, it: sel }; drag = null }
  })
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return
    const p = toStage(e); pts.set(e.pointerId, p)
    if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()]; pinch.it.h = Math.max(160, Math.min(2400, pinch.h * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(20, pinch.d))); draw() }
    else if (drag) { drag.it.x = drag.ix + p.x - drag.x; drag.it.y = drag.iy + p.y - drag.y; draw() }
  })
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  cv.addEventListener('wheel', e => { if (step !== 3 || !sel) return; e.preventDefault(); sel.h = Math.max(160, Math.min(2400, sel.h * (e.deltaY < 0 ? 1.06 : 0.94))); draw() }, { passive: false })
  $('sf-flip').addEventListener('click', () => { if (sel) { sel.flip = !sel.flip; draw() } })
  $('sf-order').addEventListener('click', () => { const me = items.find(i => i.kind === 'me'); if (!me) return; const i = items.indexOf(me); items.splice(i, 1); if (i === items.length) items.unshift(me); else items.push(me); draw() })
  $('sf-reset').addEventListener('click', () => { const me = items.find(i => i.kind === 'me'); items = me ? [me] : []; if (me) Object.assign(me, { x: ME_X, y: H + 40, h: meH(me.iw, me.ih), flip: false }); void layoutFriends() })
  $('sf-retake').addEventListener('click', () => go(2))

  // ── ⑤ 완성(첫 장 무료, 그다음 100 크레딧) ──
  const freeLeft = () => !localStorage.getItem(FREE_KEY)
  const makeLabel = () => { $('sf-make').textContent = freeLeft() ? '완성 (첫 장 무료)' : `완성 · ${COST.selfie} 크레딧 (지금 ${totalCredit()})` }
  let doneUrl = '', doneBlob: Blob | null = null
  const stampText = () => {
    const d = new Date(), nick = getMe()?.nickname || getMe()?.alias || ''
    return `${nick ? nick + ' · ' : ''}${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} 첫 도전 기념`
  }
  const finish = async () => {
    if (!items.some(i => i.kind === 'me')) { msg('먼저 사진을 찍어 주세요'); return }
    if (freeLeft()) localStorage.setItem(FREE_KEY, String(Date.now()))
    else if (!spend('selfie', BGS[bg].id)) { msg(`크레딧이 모자라요. 기념사진은 ${COST.selfie} 크레딧이에요 (지금 ${totalCredit()}). 여정을 다니며 연꽃을 모아 보세요`); return }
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
    go(4)
  }
  $('sf-make').addEventListener('click', () => void finish())
  const fileName = () => { const d = new Date(); return `불사의문-기념사진-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.jpg` }
  const download = () => { const a = document.createElement('a'); a.href = doneUrl; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove(); msg('사진을 내려받았어요. 안 되면 사진을 길게 눌러 저장해 주세요') }
  const shareFile = async (text?: string) => {
    if (!doneBlob) return false
    const file = new File([doneBlob], fileName(), { type: 'image/jpeg' })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], ...(text ? { text } : {}) }); return true } catch { return true } }
    return false
  }
  $('sf-save').addEventListener('click', async () => { if (/iPhone|iPad|Android/i.test(navigator.userAgent) && await shareFile()) return; download() })
  $('sf-share').addEventListener('click', async () => { if (!await shareFile('불사의 문 · 천불암 앞에서 아바타 친구들과 찍은 기념사진이에요')) download() })
  $('sf-again').addEventListener('click', () => go(2))
  $('sf-enter').addEventListener('click', () => { close(); onEnter() })
  $('sf-close').addEventListener('click', () => close())
  $('sf-skip').addEventListener('click', () => { close(); onEnter() })
  $('sf-bg-ok').addEventListener('click', () => go(1))
  $('sf-fr-ok').addEventListener('click', () => { if (!picked.length) { msg('같이 찍을 친구를 한 명 이상 골라 주세요'); return } go(2) })

  // ── 단계 바꾸기 ──
  const go = (s: number) => {
    step = s; msg('')
    $('sf-dots').innerHTML = STEPS.map((_, i) => `<i class="${i <= s ? 'on' : ''}"></i>`).join('')
    $('sf-title').textContent = `${'①②③④⑤'[s]} ${STEPS[s][0]}`; $('sf-sub').textContent = STEPS[s][1]
    for (const el of root.querySelectorAll<HTMLElement>('.sf-step')) el.classList.toggle('hide', +el.dataset.s! !== s)
    $('sf-done').classList.toggle('hide', s !== 4); cv.classList.toggle('hide', s === 4)
    if (s === 2) { void startCam() } else if (s !== 2) stopCam()
    if (s === 3) makeLabel()
    if (s < 2) draw()
  }
  const close = () => { stopCam(); root.classList.add('hide'); wait('') }
  // 점검용(테스트에서 읽기만)
  ;(window as unknown as { __selfie: unknown }).__selfie = { get step() { return step }, get items() { return items.map(i => ({ kind: i.kind, id: i.id, x: i.x, y: i.y, h: i.h })) }, get face() { return !!face }, get mask() { return !!stillMask }, get picked() { return [...picked] } }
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
