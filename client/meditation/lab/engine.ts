/**
 * 포켓명상 카메라 실험 — 카메라·얼굴 읽기·신호 모으기.
 * 영상은 이 기기 안에서만 쓴다. 저장·전송 없음 (fetch 는 모델 파일 받기 한 가지뿐).
 * 모델/WASM 은 처음 켤 때만 CDN 에서 받는다 (실험용. 실제 출시 때는 우리 서버로 옮긴다).
 */
import { phaseAt, scaleOf, SCALE_MIN, type Program } from '../../../src/meditation/programs'
import {
  BlinkDetector, Series, bestLagCorrelation, detrend, expectedMouth, headPoseFromMatrix, matchMouth, mean,
  motionPerSec, mouthShape, qualityOf, softLine, stillnessOf, type MouthShape, type Quality, type Stillness,
} from '../../../src/meditation/signals'

const VER = '0.10.14'
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

export interface Frame {
  t: number; found: boolean
  pitch: number; yaw: number; nx: number; ny: number; size: number
  jaw: number; pucker: number; funnel: number; blink: number
}
export interface Metrics {
  quality: Quality; stillness: Stillness; motion: number
  rPitch: number; lagPitch: number; rY: number; lagY: number; rSize: number; lagSize: number
  mouth: MouthShape; mouthMatch: number // 0~1 (최근 20초), -1 = 따지지 않음
  blinkPerMin: number; blinkTotal: number
  line: string; fps: number; luma: number; secs: number
}
export interface Sample { t: number; guide: number; pitch: number; ny: number; size: number; jaw: number; blink: number; found: boolean }

const WIN_MS = 30_000

export class Lab {
  readonly S = { t: new Series(900), guide: new Series(900), pitch: new Series(900), ny: new Series(900), size: new Series(900), jaw: new Series(900), blink: new Series(900), nx: new Series(900), found: new Series(900), match: new Series(900) }
  readonly blinks = new BlinkDetector()
  luma = 128
  fps = 0
  private frames = 0
  private fpsT = 0
  private started = 0
  metrics: Metrics = this.empty()
  mouthNow: MouthShape = 'closed'
  constructor(public prog: Program) {}

  private empty(): Metrics {
    return { quality: 'starting', stillness: 'still', motion: 0, rPitch: 0, lagPitch: 0, rY: 0, lagY: 0, rSize: 0, lagSize: 0, mouth: 'closed', mouthMatch: -1, blinkPerMin: 0, blinkTotal: 0, line: '살펴보고 있어요', fps: 0, luma: 128, secs: 0 }
  }
  guideAt(now: number) {
    const ph = phaseAt(this.prog, now)
    const s = scaleOf(this.prog, ph.phase.kind, ph.into / ph.phase.ms)
    return { g: Math.max(0, Math.min(1, (s - SCALE_MIN) / (1 - SCALE_MIN))), ph }
  }
  push(f: Frame) {
    if (!this.started) this.started = f.t
    const { g, ph } = this.guideAt(f.t)
    const exp = expectedMouth(this.prog.id, ph.phase.kind)
    const sh = mouthShape({ jawOpen: f.jaw, mouthPucker: f.pucker, mouthFunnel: f.funnel })
    if (f.found) { this.mouthNow = sh; this.blinks.push(f.t, f.blink) }
    const S = this.S
    S.t.push(f.t); S.guide.push(g); S.pitch.push(f.pitch); S.ny.push(f.ny); S.nx.push(f.nx); S.size.push(f.size); S.jaw.push(f.jaw); S.blink.push(f.blink)
    S.found.push(f.found ? 1 : 0)
    S.match.push(exp === 'any' || !f.found ? -1 : matchMouth(exp, sh) ? 1 : 0)
    // 오래된 값 버리기 (Series 최대 길이로 이미 제한, 시간 기준도 맞춤)
    this.frames++
    if (!this.fpsT) this.fpsT = f.t
    if (f.t - this.fpsT >= 1000) { this.fps = (this.frames * 1000) / (f.t - this.fpsT); this.frames = 0; this.fpsT = f.t }
  }
  /** 0.5초마다 불러서 계산 */
  compute(now: number): Metrics {
    const S = this.S
    const n = S.t.length
    if (n < 5) return (this.metrics = { ...this.empty(), fps: this.fps, luma: this.luma })
    const t0 = now - WIN_MS
    let i0 = 0
    while (i0 < n && S.t.v[i0] < t0) i0++
    const cut = <T,>(a: T[]) => a.slice(i0)
    const ts = cut(S.t.v), found = cut(S.found.v)
    const m = ts.length
    const dt = m > 1 ? (ts[m - 1] - ts[0]) / (m - 1) : 66
    const faceRatio = mean(found.slice(-45))
    const size = cut(S.size.v), nx = cut(S.nx.v), ny = cut(S.ny.v)
    const recent = 5000 / dt
    const motion = motionPerSec(nx.slice(-recent), ny.slice(-recent), dt)
    const faceWidth = mean(size.slice(-15))
    const q = qualityOf({ samples: m, faceRatio, luma: this.luma, faceWidth, motion })
    const st = stillnessOf(motion)
    // 숨과 머리의 같이 움직임: 느린 흐름 뺀 뒤 안내 곡선과 비교 (최소 12초 모였을 때)
    let rP = 0, lP = 0, rY = 0, lY = 0, rS = 0, lS = 0
    if (m * dt >= 12_000 && faceRatio > 0.6) {
      const g = cut(S.guide.v)
      const win = Math.round((this.prog.cycle.reduce((a, x) => a + x.ms, 0) * 1.5) / dt)
      const p = bestLagCorrelation(g, detrend(cut(S.pitch.v), win), dt); rP = p.r; lP = p.lagMs
      const y = bestLagCorrelation(g, detrend(ny, win), dt); rY = y.r; lY = y.lagMs
      const z = bestLagCorrelation(g, detrend(size, win), dt); rS = z.r; lS = z.lagMs
    }
    const mm = cut(S.match.v).filter((x) => x >= 0).slice(-Math.round(20_000 / dt))
    const mouthMatch = mm.length >= 20 ? mean(mm) : -1
    const best = Math.max(Math.abs(rP), Math.abs(rY), Math.abs(rS))
    return (this.metrics = {
      quality: q, stillness: st, motion, rPitch: rP, lagPitch: lP, rY, lagY: lY, rSize: rS, lagSize: lS,
      mouth: this.mouthNow, mouthMatch, blinkPerMin: this.blinks.perMinute(now, 60_000), blinkTotal: this.blinks.times.length,
      line: softLine(q, st, best), fps: this.fps, luma: this.luma, secs: (now - this.started) / 1000,
    })
  }
}

/* ------------------------------------------------------------------ 진짜 카메라 */
export interface Source { stop(): void; video?: HTMLVideoElement; label: string }
type OnFrame = (f: Frame) => void

export async function startCamera(video: HTMLVideoElement, lab: Lab, onFrame: OnFrame, onStatus: (s: string) => void): Promise<Source> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 앱(브라우저)에서는 카메라를 쓸 수 없어요')
  onStatus('카메라를 켜고 있어요')
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
  video.srcObject = stream
  video.muted = true
  video.playsInline = true
  await video.play()
  onStatus('얼굴 읽는 도구를 받고 있어요 (처음 한 번, 조금 걸려요)')
  const mod: any = await import(/* @vite-ignore */ VISION_URL)
  const fileset = await mod.FilesetResolver.forVisionTasks(WASM_BASE)
  const make = (delegate: 'GPU' | 'CPU') => mod.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  })
  let landmarker: any
  try { landmarker = await make('GPU') } catch { landmarker = await make('CPU') }
  onStatus('')
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 24
  const cx = cv.getContext('2d', { willReadFrequently: true })!
  let alive = true, last = 0, lastLuma = 0, lastVideoT = -1, raf = 0
  const loop = () => {
    if (!alive) return
    raf = requestAnimationFrame(loop)
    const now = performance.now()
    if (now - last < 60 || video.readyState < 2 || video.currentTime === lastVideoT) return
    last = now; lastVideoT = video.currentTime
    if (now - lastLuma > 500) {
      lastLuma = now
      try { cx.drawImage(video, 0, 0, 32, 24); const d = cx.getImageData(0, 0, 32, 24).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; lab.luma = s / (d.length / 4) } catch { /* ignore */ }
    }
    let res: any
    try { res = landmarker.detectForVideo(video, now) } catch { return }
    const lm = res?.faceLandmarks?.[0]
    const t = Date.now()
    if (!lm) { onFrame({ t, found: false, pitch: 0, yaw: 0, nx: 0, ny: 0, size: 0, jaw: 0, pucker: 0, funnel: 0, blink: 0 }); return }
    const bs: Record<string, number> = {}
    for (const c of res.faceBlendshapes?.[0]?.categories ?? []) bs[c.categoryName] = c.score
    const mat = res.facialTransformationMatrixes?.[0]?.data
    const pose = mat ? headPoseFromMatrix(mat) : null
    const size = Math.abs(lm[454].x - lm[234].x) || 0.3
    onFrame({
      t, found: true,
      pitch: pose?.pitch ?? 0, yaw: pose?.yaw ?? 0,
      nx: lm[1].x / size, ny: lm[1].y / size, size,
      jaw: bs.jawOpen ?? 0, pucker: bs.mouthPucker ?? 0, funnel: bs.mouthFunnel ?? 0,
      blink: ((bs.eyeBlinkLeft ?? 0) + (bs.eyeBlinkRight ?? 0)) / 2,
    })
  }
  raf = requestAnimationFrame(loop)
  return {
    video, label: '카메라',
    stop() { alive = false; cancelAnimationFrame(raf); try { landmarker.close() } catch { /* ignore */ } stream.getTracks().forEach((tr) => tr.stop()); video.srcObject = null },
  }
}

/* ------------------------------------------------------------------ 모의 신호 (카메라 없이 화면 확인용: ?mock=1) */
export function startMock(lab: Lab, onFrame: OnFrame): Source {
  let alive = true
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5
  let blinkUntil = 0
  const id = setInterval(() => {
    if (!alive) return
    const t = Date.now()
    const { g, ph } = lab.guideAt(t)
    if (t > blinkUntil + 3000 + 2000 * (rnd() + 0.5) && rnd() > 0.4) blinkUntil = t + 160
    const out = ph.phase.kind === 'out' || ph.phase.kind === 'hum'
    const open = lab.prog.id === 'breathing_478' && out
    onFrame({
      t, found: true,
      pitch: -3 * (g - 0.5) + rnd() * 0.25, yaw: rnd() * 0.3,
      nx: 1.2 + rnd() * 0.01, ny: 1.5 - 0.06 * (g - 0.5) + rnd() * 0.004, size: 0.42 + 0.004 * (g - 0.5),
      jaw: open ? 0.45 + rnd() * 0.1 : 0.03, pucker: 0.05, funnel: 0.05,
      blink: t < blinkUntil ? 0.85 : 0.08,
    })
  }, 66)
  lab.luma = 130
  return { label: '모의 신호', stop() { alive = false; clearInterval(id) } }
}
