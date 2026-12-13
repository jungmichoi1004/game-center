// 불사의 문 0단계 — 타이틀 → 로딩 → 알아차림의 숲 자유 여행(걷기/멈춤, 좌우 이동, 합장, 연꽃, 흰 사슴)
import { loadAll, type Loaded } from './assets'
import { Sound, type Channel } from './audio'
import { World, LANE } from './world'
import { Governor, initialTier, lower, TIER_LABEL, type QualityMode, type Tier } from './quality'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const QKEY = 'gow.quality'

let loaded: Loaded | null = null
let world: World | null = null
let sound: Sound | null = null
let mode: QualityMode = (localStorage.getItem(QKEY) as QualityMode) || 'auto'
let last = 0, raf = 0, toastTimer = 0, msgTimer = 0
const showFps = new URLSearchParams(location.search).has('fps')

function toast(text: string, ms = 2200) {
  const el = $('toast'); el.textContent = text; el.classList.add('show')
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
function bubble(text: string, ms = 2600) {
  const el = $('bubble'); el.textContent = text; el.classList.add('show')
  clearTimeout(msgTimer); msgTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}

// ── 로딩(타이틀 화면이 보이는 동안 뒤에서 받기) ──
const loading = loadAll(p => {
  $('load-bar').style.width = `${Math.round(p * 100)}%`
}).then(l => {
  loaded = l
  $('load-wrap').classList.add('done')
  $('btn-start').removeAttribute('disabled')
  $('btn-start').textContent = '여행 시작'
  return l
}).catch(e => {
  console.error(e)
  $('load-text').textContent = '자원을 받지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.'
  $('btn-start').textContent = '다시 시도'
  $('btn-start').removeAttribute('disabled')
  $('btn-start').dataset.retry = '1'
  throw e
})
loading.catch(() => {})

$('btn-start').addEventListener('click', async () => {
  if ($('btn-start').dataset.retry) { location.reload(); return }
  if (!loaded) return
  $('btn-start').setAttribute('disabled', '')
  sound = new Sound(loaded.sounds)
  const unlocking = sound.unlock()        // 터치 이벤트 안에서 바로 호출(아이폰 소리 허용)
  startWorld(loaded)
  await unlocking.catch(() => {})
  sound.startLoops()
  syncSoundUi()
  $('title').classList.add('hide')
  $('hud').classList.remove('hide')
  setTimeout(() => { sound?.chime(); bubble('알아차림의 숲에 오신 것을 환영합니다.') }, 900)
})

function startWorld(l: Loaded) {
  const tier: Tier = mode === 'auto' ? initialTier() : mode
  const cv = $<HTMLCanvasElement>('scene')
  world = new World(cv, l, tier)
  world.onLotus = n => { sound?.lotus(); $('lotus-n').textContent = String(n); toast('작은 연꽃을 발견했습니다 🪷'); bump($('lotus-chip')) }
  world.onDeer = () => toast('숲 사이로 흰 사슴이 지나갑니다', 2600)
  world.onLost = () => { cancelAnimationFrame(raf); $('lost').classList.remove('hide') }
  world.player.onStep = () => sound?.step()
  world.player.onBow = () => sound?.chime()
  const resize = () => world?.resize(window.innerWidth, window.innerHeight)
  window.addEventListener('resize', resize); resize()
  world.warmup()
  world.walking = true
  setWalkUi()
  last = performance.now()
  const gov = new Governor(() => {
    if (!world) return
    const t = lower(world.tier); world.applyTier(t); resize(); syncQualityUi()
  })
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    if (document.hidden || !world) return
    world.update(dt)
    gov.sample(dt, mode === 'auto', world.tier)
    $('dist').textContent = `${Math.floor(world.distance)} m`
    if (showFps && gov.fps) { const s = world.stats(); $('fps').textContent = `${gov.fps.toFixed(0)}fps · ${s.tier} · ${s.w}×${s.h} · ${s.calls}dc` }
  }
  raf = requestAnimationFrame(loop)
  if (showFps) $('fps').classList.remove('hide')
  ;(window as unknown as { __gow: unknown }).__gow = { world, gov }
}
function bump(el: HTMLElement) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump') }

// ── 조작 ──
function setWalkUi() {
  const w = world?.walking
  $('btn-walk').innerHTML = w ? '<span class="ic">⏸</span><span>멈추기</span>' : '<span class="ic">▶</span><span>걷기</span>'
  $('btn-walk').setAttribute('aria-pressed', w ? 'true' : 'false')
}
$('btn-walk').addEventListener('click', () => { if (!world) return; world.walking = !world.walking; setWalkUi() })
$('btn-hapjang').addEventListener('click', async () => {
  if (!world || world.player.clip === 'hapjang') return
  $('btn-hapjang').setAttribute('disabled', '')
  bubble('합장합니다 🙏')
  await world.player.hapjang()
  $('btn-hapjang').removeAttribute('disabled')
})
const nudge = (dir: number) => { if (world) world.targetX = Math.max(-LANE, Math.min(LANE, world.targetX + dir * LANE)) }
$('btn-left').addEventListener('click', () => nudge(-1))
$('btn-right').addEventListener('click', () => nudge(1))
// 화면 밀기(스와이프): 좌우 = 길 안에서 옮겨 걷기, 위 = 걷기, 아래 = 멈추기
let sx = 0, sy = 0, st = 0
const stage = $('scene')
stage.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; st = performance.now() })
stage.addEventListener('pointerup', e => {
  const dx = e.clientX - sx, dy = e.clientY - sy
  if (performance.now() - st > 700 || Math.hypot(dx, dy) < 36 || !world) return
  if (Math.abs(dx) > Math.abs(dy)) nudge(dx > 0 ? 1 : -1)
  else { world.walking = dy < 0; setWalkUi() }
})
window.addEventListener('keydown', e => {
  if (!world) return
  if (e.key === 'ArrowLeft') nudge(-1)
  else if (e.key === 'ArrowRight') nudge(1)
  else if (e.key === ' ') { world.walking = !world.walking; setWalkUi(); e.preventDefault() }
  else if (e.key === 'h') $('btn-hapjang').click()
})

// ── 설정(소리·화질) ──
$('btn-settings').addEventListener('click', () => { syncSoundUi(); syncQualityUi(); $('settings').classList.remove('hide') })
$('btn-close-settings').addEventListener('click', () => $('settings').classList.add('hide'))
$('settings').addEventListener('click', e => { if (e.target === $('settings')) $('settings').classList.add('hide') })
for (const c of ['music', 'nature', 'sfx'] as Channel[]) {
  $<HTMLInputElement>(`vol-${c}`).addEventListener('input', e => sound?.setVol(c, +(e.target as HTMLInputElement).value / 100))
}
$('btn-mute').addEventListener('click', () => { if (!sound) return; sound.setMuted(!sound.muted); syncSoundUi() })
function syncSoundUi() {
  if (!sound) return
  for (const c of ['music', 'nature', 'sfx'] as Channel[]) $<HTMLInputElement>(`vol-${c}`).value = String(Math.round(sound.vol[c] * 100))
  $('btn-mute').textContent = sound.muted ? '🔇' : '🔊'
  $('btn-mute').setAttribute('aria-label', sound.muted ? '소리 켜기' : '소리 끄기')
}
document.querySelectorAll<HTMLButtonElement>('#quality button').forEach(b => b.addEventListener('click', () => {
  mode = b.dataset.q as QualityMode
  localStorage.setItem(QKEY, mode)
  if (world) {
    const t: Tier = mode === 'auto' ? initialTier() : mode
    world.applyTier(t); world.resize(window.innerWidth, window.innerHeight)
  }
  syncQualityUi()
}))
function syncQualityUi() {
  document.querySelectorAll<HTMLButtonElement>('#quality button').forEach(b => b.classList.toggle('on', b.dataset.q === mode))
  $('quality-now').textContent = world ? `현재: ${TIER_LABEL[world.tier]}` : ''
}
$('btn-reload').addEventListener('click', () => location.reload())
