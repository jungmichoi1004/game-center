// 불사의 문 v5 — 타이틀 → 알아차림의 숲 1구간(약 114m, 6구역) → 일주문 문지기의 물음
import { loadAll, type Loaded } from './assets'
import { Sound, type Channel } from './audio'
import { World, LANE } from './world'
import { ZONES, STOP_D, GATE_D, STOP2_D, PAGODA_D, INNER_ZONE } from './course'
import { ICON } from './icons'
import { createGateUi, type Phase } from './gateui'
import { Governor, initialTier, lower, TIER_LABEL, type QualityMode, type Tier } from './quality'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const QKEY = 'gow.quality', VKEY = 'gow.view', BKEY = 'gow.bob'

let loaded: Loaded | null = null
let world: World | null = null
let sound: Sound | null = null
let gov: Governor | null = null
let mode: QualityMode = (localStorage.getItem(QKEY) as QualityMode) || 'auto'
let viewPref: 'first' | 'third' = (localStorage.getItem(VKEY) as 'first' | 'third') || 'first'
let last = 0, raf = 0, toastTimer = 0, msgTimer = 0, zoneTimer = 0
let journeyStart = 0
const showFps = new URLSearchParams(location.search).has('fps')

// 아이콘 채우기
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) el.insertAdjacentHTML('afterbegin', ICON[el.dataset.icon as keyof typeof ICON])

function toast(text: string, ms = 2400) {
  const el = $('toast'); el.textContent = text; el.classList.add('show')
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
function bubble(text: string, ms = 2600) {
  const el = $('bubble'); el.textContent = text; el.classList.add('show')
  clearTimeout(msgTimer); msgTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
function zoneCard(i: number) {
  const z = ZONES[i]
  $('zone-name').textContent = z.name; $('zone-sub').textContent = z.sub
  $('place').textContent = z.name
  const el = $('zone-card'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show')
  clearTimeout(zoneTimer); zoneTimer = window.setTimeout(() => el.classList.remove('show'), 3800)
}

// ── 로딩(타이틀 화면이 보이는 동안 뒤에서 받기) ──
loadAll(p => { $('load-bar').style.width = `${Math.round(p * 100)}%` }).then(l => {
  loaded = l
  $('load-wrap').classList.add('done')
  $('btn-start').removeAttribute('disabled')
  $('btn-start').textContent = '여행 시작'
}).catch(e => {
  console.error(e)
  $('load-text').textContent = '자원을 받지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.'
  $('btn-start').textContent = '다시 시도'
  $('btn-start').removeAttribute('disabled')
  $('btn-start').dataset.retry = '1'
})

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
  journeyStart = performance.now()
  // 뒷모습으로 출발 → 잠시 뒤 수행자의 눈으로(1인칭) 넘어간다
  setTimeout(() => { sound?.chime(); bubble('알아차림의 숲으로 들어갑니다') }, 900)
  setTimeout(() => { if (world && viewPref === 'first' && !(window as unknown as { __noAutoFp?: boolean }).__noAutoFp) { world.view = 'first'; syncViewUi() } }, 5200)
})

function startWorld(l: Loaded) {
  const tier: Tier = mode === 'auto' ? initialTier() : mode
  world = new World($<HTMLCanvasElement>('scene'), l, tier)
  world.onLotus = n => { sound?.lotus(); $('lotus-n').textContent = `${n}/${world!.lotusTotal}`; toast('작은 연꽃을 발견했습니다'); bump($('lotus-chip')) }
  world.onDeer = () => toast('오른쪽 숲가에 흰 사슴이 서 있습니다', 3200)
  world.onAmb = (f, s, b) => sound?.setAmbience(f, s, b)
  world.onArrive = () => { sound?.bell(); setWalkUi(); void gate.arrive() }
  world.onLost = () => { cancelAnimationFrame(raf); $('lost').classList.remove('hide') }
  world.player.onStep = () => {
    if (!world || (world.fp >= 0.9 && world.speed <= 0.3)) return
    if (world.onBridge) sound?.stepWood(); else sound?.step()
  }
  let bridgeSaid = false
  world.onZone = i => {
    zoneCard(i); if (i === 4 || i === 5 || i >= INNER_ZONE) sound?.chime(); if (i === 0) bridgeSaid = false
    if (i === INNER_ZONE) toast('일주문을 지나 경내로 들어섭니다', 3000)
  }
  world.onCourtyard = () => { void courtyard() }
  world.onBridgeEnter = () => { if (!bridgeSaid) { bridgeSaid = true; toast('나무다리를 건너 강을 지납니다', 2800) } }
  world.onKeeperSeen = () => toast('일주문 앞에 도인이 서 있습니다', 3000)
  world.keeper.onDeepest = () => sound?.chime()
  world.player.onBow = () => sound?.chime()
  world.bobScale = localStorage.getItem(BKEY) === '0' ? 0 : 1
  $('lotus-n').textContent = `0/${world.lotusTotal}`
  const resize = () => world?.resize(window.innerWidth, window.innerHeight)
  window.addEventListener('resize', resize); resize()
  world.warmup()
  world.walking = true
  setWalkUi(); syncViewUi()
  last = performance.now()
  gov = new Governor(() => { if (!world) return; world.applyTier(lower(world.tier)); resize(); syncQualityUi() })
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    if (document.hidden || !world || !gov) return
    world.update(dt)
    gov.sample(dt, mode === 'auto', world.tier)
    const inner = world.stage === 2
    const left = Math.max(0, Math.round((inner ? PAGODA_D : GATE_D) - world.d))
    $('dist').textContent = world.arrived ? '도착' : `${left}m`
    const prog = inner ? (world.d - STOP_D) / (STOP2_D - STOP_D) : world.d / STOP_D
    $('progress-bar').style.width = `${Math.max(0, Math.min(100, prog * 100))}%`
    $('passage').style.opacity = world.passage > 0.002 ? world.passage.toFixed(3) : '0'
    if (gov.fps) {
      const s = world.stats()
      const txt = `${Math.round(gov.fps)} fps · ${TIER_LABEL[s.tier]} · ${s.w}×${s.h}`
      if (showFps) $('fps').textContent = `${txt} · ${s.calls}dc`
      if (!$('settings').classList.contains('hide')) $('perf-now').textContent = `지금: ${txt}`
    }
  }
  raf = requestAnimationFrame(loop)
  if (showFps) $('fps').classList.remove('hide')
  ;(window as unknown as { __gow: unknown }).__gow = { world, get gov() { return gov } }
}
function bump(el: HTMLElement) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump') }

// ── 조작 ──
function setWalkUi() {
  const w = !!world?.walking
  const b = $('btn-walk')
  b.innerHTML = (w ? ICON.pause : ICON.play) + `<span>${w ? '멈추기' : '걷기'}</span>`
  b.setAttribute('aria-pressed', w ? 'true' : 'false')
  b.classList.toggle('on', w)
}
function syncViewUi() {
  const fpv = world?.view === 'first'
  const b = $('btn-view')
  b.innerHTML = (fpv ? ICON.person : ICON.eye) + `<span>${fpv ? '뒷모습' : '내 눈으로'}</span>`
  b.setAttribute('aria-label', fpv ? '뒷모습 보기' : '1인칭 시점')
}
$('btn-walk').addEventListener('click', () => { if (!world || world.arrived) return; world.walking = !world.walking; setWalkUi() })
$('btn-view').addEventListener('click', () => {
  if (!world) return
  world.view = world.view === 'first' ? 'third' : 'first'
  viewPref = world.view; localStorage.setItem(VKEY, viewPref); syncViewUi()
})
$('btn-hapjang').addEventListener('click', async () => {
  if (!world || world.player.clip === 'hapjang') return
  $('btn-hapjang').setAttribute('disabled', '')
  bubble('합장합니다')
  await world.hapjang()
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
  if (performance.now() - st > 700 || Math.hypot(dx, dy) < 36 || !world || world.arrived) return
  if (Math.abs(dx) > Math.abs(dy)) nudge(dx > 0 ? 1 : -1)
  else { world.walking = dy < 0; setWalkUi() }
})
window.addEventListener('keydown', e => {
  if (!world || gate.phase !== 'idle') return
  if (e.key === 'ArrowLeft') nudge(-1)
  else if (e.key === 'ArrowRight') nudge(1)
  else if (e.key === ' ') { $('btn-walk').click(); e.preventDefault() }
  else if (e.key === 'h') $('btn-hapjang').click()
  else if (e.key === 'v') $('btn-view').click()
})
// ── 제1관문(일주문) ──
const gate = createGateUi({
  world: () => world,
  sound: () => sound,
  toast,
  onPhase: syncAsk,
  onEnter: () => {
    if (!world) return
    // 도인이 다시 합장하며 배웅하고, 수행자는 열린 문 안으로 걸어 들어간다
    gate.reset()
    world.keeper.reset(); world.keeper.bow()
    bubble('도인이 합장하며 배웅합니다', 2600)
    world.enterGate(); setWalkUi()
  },
})
function walkAgain() {
  if (!world) return
  gate.reset(); world.restart(); world.walking = true
  journeyStart = performance.now()
  $('finish').classList.add('hide'); $('btn-journey').classList.add('hide')
  if (viewPref === 'first') setTimeout(() => { if (world && !world.arrived) { world.view = 'first'; syncViewUi() } }, 2500)
  else world.view = 'third'
  setWalkUi(); syncViewUi()
}
// ── v8: 경내 석탑 마당 도착 → 석탑 앞 합장 → 여정 마침 ──
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
async function courtyard() {
  if (!world) return
  sound?.bell(); setWalkUi()
  document.body.dataset.gate = 'finish'
  await sleep(900)
  bubble('석탑 앞에서 두 손을 모읍니다', 2800)
  await world.hapjang()
  await sleep(600)
  if (!world || world.stage !== 2 || !world.arrived) return
  const sec = Math.round((performance.now() - journeyStart) / 1000)
  $('finish-lotus').textContent = `${world.lotusCount} / ${world.lotusTotal}송이`
  $('finish-time').textContent = sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`
  $('finish').classList.remove('hide')
}
$('btn-finish-stay').addEventListener('click', () => { $('finish').classList.add('hide'); $('btn-journey').classList.remove('hide') })
$('btn-finish-again').addEventListener('click', walkAgain)
$('btn-journey').addEventListener('click', () => { $('btn-journey').classList.add('hide'); $('finish').classList.remove('hide') })
function syncAsk(p: Phase) {
  const b = $('btn-ask')
  const show = (p === 'asking' || p === 'done') && !gate.sheetOpen
  b.classList.toggle('hide', !show)
  b.textContent = p === 'done' ? '풀이 보기 · 문 안으로' : '물음 다시 보기'
}
$('btn-ask').addEventListener('click', () => { gate.reopen(); syncAsk(gate.phase) })

// ── 설정(소리·화질) ──
$('btn-settings').addEventListener('click', () => { syncSoundUi(); syncQualityUi(); $('perf-now').textContent = '지금: 측정 중…'; $('settings').classList.remove('hide') })
$('btn-close-settings').addEventListener('click', () => $('settings').classList.add('hide'))
$('settings').addEventListener('click', e => { if (e.target === $('settings')) $('settings').classList.add('hide') })
for (const c of ['music', 'nature', 'sfx'] as Channel[]) {
  $<HTMLInputElement>(`vol-${c}`).addEventListener('input', e => sound?.setVol(c, +(e.target as HTMLInputElement).value / 100))
}
$('btn-mute').addEventListener('click', () => { if (!sound) return; sound.setMuted(!sound.muted); syncSoundUi() })
function syncSoundUi() {
  if (!sound) return
  for (const c of ['music', 'nature', 'sfx'] as Channel[]) $<HTMLInputElement>(`vol-${c}`).value = String(Math.round(sound.vol[c] * 100))
  $('btn-mute').innerHTML = sound.muted ? ICON.mute : ICON.sound
  $('btn-mute').setAttribute('aria-label', sound.muted ? '소리 켜기' : '소리 끄기')
}
document.querySelectorAll<HTMLButtonElement>('#quality button').forEach(b => b.addEventListener('click', () => {
  mode = b.dataset.q as QualityMode
  localStorage.setItem(QKEY, mode)
  if (world) { world.applyTier(mode === 'auto' ? initialTier() : mode); world.resize(window.innerWidth, window.innerHeight); gov?.reset() }
  syncQualityUi()
}))
function syncQualityUi() {
  document.querySelectorAll<HTMLButtonElement>('#quality button').forEach(b => b.classList.toggle('on', b.dataset.q === mode))
}
$<HTMLInputElement>('opt-bob').checked = localStorage.getItem(BKEY) !== '0'
$<HTMLInputElement>('opt-bob').addEventListener('change', e => {
  const on = (e.target as HTMLInputElement).checked
  localStorage.setItem(BKEY, on ? '1' : '0'); if (world) world.bobScale = on ? 1 : 0
})
$('btn-reload').addEventListener('click', () => location.reload())
