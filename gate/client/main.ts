// 불사의 문 v5 — 타이틀 → 알아차림의 숲 1구간(약 114m, 6구역) → 일주문 문지기의 물음
import { loadAll, loadTerrain, type Loaded } from './assets'
import { ARA_CREDIT, type AraFood } from './ara'
import { setPath, PATH_N, groundAt as _g, locate as _l, heightAt as _h, frame as _f, toWorld } from './track'
import { PATHS } from './paths'
import { Sound, type Channel } from './audio'
import { World, KEEPER, GUIDE, type KeeperArt, type GateArt } from './world'
import keepersCfg from './keepers.json'
import gateArtCfg from './gateart.json'
import { assetUrl } from './assets'
import { Together } from './together'
import { Lanes } from './lanes'
import { Find, type GoTarget } from './find'
import { bldAt as _bldAt, inPond as _inPond } from './land'
import { Voice } from './voice'
import { Learn, fillLearnList } from './learn'
import { teachingById } from './learnlog'
import { setupHome, addJournal } from './home'
import { setupCharPick, loadChar, charCfg } from './chars'
import { journeyQuiz, useWorldBank, WORLD1, applyReview, forceNext, setRaceDeck } from './quiz'
import { createRace } from './race'
import { sage, sageImg } from './sages'
import { WORLDS, WORLD_N, KEEPERS, currentWorld, setWorld, unlockAfter, josa, raiseOpen, openCount } from './worlds'
import { loadArt, hasArt } from './worldart'
import { TR_CREDIT, TR_NAME } from './treasure'
import { drawLandMap, drawMiniMap, bunIconUrl, mapToWorld, mapScale, mapPan, mapZoom, mapCenter, mapZoomLevel } from './landmap'
import { foundAt, addMonk } from './places'
import { setupLibrary } from './library'
import { setLearnTime } from './learnlog'
import { skyFilter, skyClass, skyLabel, seasonIn, tod, todSetting, seasonSetting, setTod, setSeason, isNight, type Tod, type Season } from './sky'
import { initNet, sendJourney, onMe, fetchReview, serverOn } from './net'
import { Social } from './social'
import { Talk } from './talk'
import { keepAwake, wakeInfo } from './wake'
import { setMicReload } from './michelp'
import { shouldOfferMic, openMicCheck } from './miccheck'
import { micPerm } from './voicecall'
import { setupTree } from './tree'
import { setupGarden } from './garden'
import { setupDaily } from './daily'
import { Coop } from './coop'
import { bondEvent, loadBonds } from './bonds'
import { addCredit, totalCredit, giftLamp } from './credits'
import type { PlayerChar } from './player'
import { ITEM_INFO, TEACHINGS, iconCanvas, type ItemKind } from './items'
import { ZONES, STOP_D, GATE_D, STOP2_D, PAGODA_D, INNER_ZONE, zoneIndex } from './course'
/** 구역별 햇살 세기(숲길 입구·벚꽃길·계곡·대숲·쉼터·일주문 길·전나무·연못·돌계단·석탑 마당) */
const ZONES_SUN = [0.55, 0.4, 0.25, 0.5, 0.3, 0.45, 0.6, 0.25, 0.3, 0.25]
import { ICON } from './icons'
import { setupSelfie } from './selfie'
import { createGateUi, type Phase } from './gateui'
import { Governor, initialTier, lower, TIER_LABEL, type QualityMode, type Tier } from './quality'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const QKEY = 'gow.quality', VKEY = 'gow.view2', BKEY = 'gow.bob'

let loaded: Loaded | null = null
let world: World | null = null
let together: Together | null = null
/** v38 길 나누기 · 도반 모임 */
let lanesUi: Lanes | null = null
let sound: Sound | null = null
let gov: Governor | null = null
let mode: QualityMode = (localStorage.getItem(QKEY) as QualityMode) || 'auto'
let viewPref: 'first' | 'third' = (localStorage.getItem(VKEY) as 'first' | 'third') || 'third'   // v21: 캐릭터가 보이는 뒷모습이 기본, 1인칭은 고르면
let last = 0, raf = 0, toastTimer = 0, msgTimer = 0, zoneTimer = 0
let journeyStart = 0
const showFps = new URLSearchParams(location.search).has('fps')

// 아이콘 채우기
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) el.insertAdjacentHTML('afterbegin', ICON[el.dataset.icon as keyof typeof ICON])

let toastHold = 0
/** 동물·풍경 알림: 사람 말이나 중요한 알림이 떠 있으면 덮지 않는다 */
function soft(text: string, ms = 2400) { if (performance.now() < toastHold) return; toast(text, ms) }
function toast(text: string, ms = 2400) {
  const el = $('toast'); el.textContent = text; el.classList.add('show')
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
function bubble(text: string, ms = 2600) {
  const el = $('bubble'); el.textContent = text; el.classList.toggle('long', text.length > 34); el.classList.add('show')
  clearTimeout(msgTimer); msgTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
// ── v26 열 개의 세계: 세계마다 색·날씨·구역 이름·문지기·물음을 바꾼다(길은 제1세계 것을 함께 씀) ──
const ZONES0 = ZONES.map(z => [z.name, z.sub] as [string, string])
let worldN = 1
let lastPc: PlayerChar | undefined
/** v27.1 세계 n 의 문지기 그림(없거나 못 받으면 undefined → 도인) */
const keeperCache = new Map<string, Promise<HTMLImageElement>>()
async function loadKeeper(n: number): Promise<KeeperArt | undefined> {
  return loadKeeperArt(KEEPERS[n - 1])
}
/** v32.2 제1세계: 첫 관문(천불암)을 지나면 단호스님이 맞아 준다 */
const GUIDE_LINE = '허허, 불사의 문에 들어가 보겠다고 여기까지 왔느냐? 잘 왔다. 한번 도전해 보거라. 도전만으로도 참 의미 있는 여정이 될 테니까...'
const loadGuide = (n: number) => n === 1 ? loadKeeperArt({ id: 'danho', short: '단호스님', h: 1.7 }) : Promise.resolve(undefined)
async function loadKeeperArt(k: (typeof KEEPERS)[number] | undefined): Promise<KeeperArt | undefined> {
  const cfg = k && (keepersCfg as Record<string, unknown>)[k.id]
  if (!k || !cfg) return undefined
  let p = keeperCache.get(k.id)
  if (!p) { const im = new Image(); im.src = assetUrl(`kbow_${k.id}.webp`); p = im.decode().then(() => im); p.catch(() => keeperCache.delete(k.id)); keeperCache.set(k.id, p) }
  try { return { img: await p, cfg, h: k.h } } catch { return undefined }
}
/** v34 세계마다 다른 첫 관문 그림(그림이 없는 세계·제1세계는 원래 일주문) */
const gateCache = new Map<number, Promise<GateArt | undefined>>()
function loadGate(n: number): Promise<GateArt | undefined> {
  const m = (gateArtCfg as Record<string, { plaque: number[]; plaqueOpen: number[]; w?: number; inner?: { pagoda?: boolean; w2?: number } }>)[String(n)]
  if (!m) return Promise.resolve(undefined)
  let p = gateCache.get(n)
  if (!p) {
    const one = (f: string) => { const im = new Image(); im.src = assetUrl(f); return im.decode().then(() => im) }
    const inner = m.inner ? Promise.all([one(`wcheon${n}.webp`), one(`wcheon${n}_open.webp`), m.inner.pagoda ? one(`wpagoda${n}.webp`) : Promise.resolve(undefined)])
      .then(([cheon, cheonOpen, pagoda]) => ({ cheon, cheonOpen, pagoda, w2: m.inner!.w2 })).catch(() => undefined) : Promise.resolve(undefined)
    p = Promise.all([one(`wgate${n}.webp`), one(`wgate${n}_open.webp`), inner]).then(([gate, open, inn]) => ({ gate, open, plaque: m.plaque, plaqueOpen: m.plaqueOpen, w: m.w, inner: inn })).catch(() => { gateCache.delete(n); return undefined })
    gateCache.set(n, p)
  }
  return p
}
let rebuilding: Promise<void> | null = null
/** v27 세계마다 길 모양이 달라서, 다른 세계로 가면 장면을 새로 만든다 */
async function rebuildWorld() {
  if (!world || !loaded) return
  cancelAnimationFrame(raf)
  learn.reset()
  together?.stop()
  const old = world; world = null
  old.dispose()
  const [terr, ka, ga, gt] = await Promise.all([loadTerrain(PATHS[worldN - 1]), loadKeeper(worldN), loadGuide(worldN), loadGate(worldN)])
  try { startWorld(loaded, lastPc, terr, ka, ga, gt) } catch (e) { console.error(e); $('lost').classList.remove('hide'); throw e }
  // v44.2 혜화 님 「도반찾기 후 음성말하기가 되지 않고 다른 아바타가 보이다 안보이다」: 다른 세계로 옮기면 함께 걷기를 새로 만들고
  //   시작하지 않아서, 옮긴 세계에서는 내 자리를 알리지도 남을 받지도 못했다(목소리·말 걸기·합장도 안 됨) → 바로 다시 시작
  together?.start()
}
function applyWorld(n: number): Promise<void> {
  worldN = n
  if (PATH_N !== n) setPath(n)
  const w = WORLDS[n - 1]
  useWorldBank(n)
  WORLD1.keeper = KEEPERS[n - 1]?.short ?? '도인'
  ZONES.forEach((z, i) => { const t = w.zones[i] ?? ZONES0[i]; z.name = t[0]; z.sub = t[1] })
  syncSky()
  syncArt()
  $('scene').setAttribute('aria-label', `${w.name} 여행 화면`)
  document.body.dataset.world = String(n)
  syncFx()
  $('title-world').textContent = `제${n}세계 · ${w.name} · ${skyLabel(n)}`
  sound?.setWorld(n, assetUrl)
  if (world && world.pathN !== n) rebuilding = rebuildWorld().finally(() => { rebuilding = null })
  return rebuilding ?? Promise.resolve()
}
/** v26 세계 그림: 세계에 들어갈 때 받아서 나무·풀꽃·먼 배경을 그 세계 그림으로 바꾼다(못 받으면 임시 색 그대로) */
function syncArt() {
  const n = worldN, w = world
  if (!w) return
  if (n === 1 || !hasArt(n)) { w.setArt(n, null); return }
  void loadArt(n).then(a => { if (world === w && worldN === n) w.setArt(n, a) })
}
function syncFx() {
  const w = WORLDS[worldN - 1]
  $('fx').className = world?.tier === 'low' ? `fx fx-${w.fx} fx-lite` : `fx fx-${w.fx}`
  $('sky-fx').className = skyClass(worldN, world?.tier === 'low')
}
/** v31 사계절·시간대: 세계 색 뒤에 시간·계절 색을 이어 입히고 덮개를 바꾼다(시계가 바뀌면 1분마다 따라감) */
function syncSky() {
  const n = worldN, w = WORLDS[n - 1]
  $('scene').style.filter = [hasArt(n) ? w.artFilter ?? w.filter : w.filter, skyFilter(n)].filter(Boolean).join(' ')
  $('sky-fx').className = skyClass(n, world?.tier === 'low')
  document.body.dataset.tod = tod()
  setLearnTime(tod(), seasonIn(n))
  if (world) world.rides.night = isNight()
}
let skyKey = ''
const HIDDEN_CREDIT = 5
/** ?special=1 이면 길가의 특별한 스님이 꼭 나온다(시험·미리보기) */
const SPECIAL_FORCE = new URLSearchParams(location.search).get('special') === '1'
/** v31 발견 카드(숨겨진 암자·특별한 만남) */
function showFind(title: string, text: string) {
  $('find-title').textContent = title; $('find-text').textContent = text
  $('find').classList.remove('hide'); void voice.say(text.replace(/ · 크레딧 \+\d+/, ''), false, 'n')
}
$('btn-find-close').addEventListener('click', () => $('find').classList.add('hide'))
// v49 아라연잎찐빵 주문 단추(누른 손가락이 땅 누르기·조이스틱으로 넘어가지 않게)
for (const b of Array.from($('ara-ask').querySelectorAll('button'))) {
  for (const ev of ['pointerdown', 'touchstart'] as const) b.addEventListener(ev, e => e.stopPropagation(), { passive: true })
  b.addEventListener('click', e => { e.stopPropagation(); world?.ara?.choose(((b as HTMLElement).dataset.f || null) as AraFood | null) })
}
const RAY_MUL: Record<Tod, number> = { dawn: 0.6, day: 1, dusk: 0.45, night: 0 }
setInterval(() => { const k = skyLabel(worldN); if (k !== skyKey) { skyKey = k; syncSky(); $('title-world').textContent = `제${worldN}세계 · ${WORLDS[worldN - 1].name} · ${k}` } }, 60000)
const enterLine = () => { const w = WORLDS[worldN - 1]; return `${w.name}${josa(w.name, '로', '으로')} 들어갑니다` }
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

$('btn-start').addEventListener('click', () => {
  if ($('btn-start').dataset.retry) { location.reload(); return }
  if (!loaded) return
  unlockSound()
  keepAwake(assetUrl('keepawake.mp4'))   // v47.12 기념사진·마이크 창을 거쳐도 화면 유지는 바로 이 터치 안에서 켠다
  // v33 처음 들어갈 때 한 번: 아바타와 기념사진을 권한다(건너뛰기 = 닫기 ✕ → 다시 「여행 시작」)
  // v47.18 혜화 님 「시작할 때 사진 찍는 페이지는 필요 없다 · 바로 입장」: 기념사진은 타이틀의 「기념사진」 단추로 원하는 사람만
  const go = () => { void beginJourney() }
  // v45.6 들어가기 전에 마이크 먼저(일상토크 입장 화면처럼)
  if (shouldOfferMic()) { openMicCheck(go); return }
  // v46.2 이미 허락된 기기는 창 없이 들어가되, 마이크가 준비됐다고 알려 준다
  if (micPerm === 'granted' && localStorage.getItem('gow.kidtalk') !== '1') setTimeout(() => toast('🎙 마이크 허용됨 · 길벗과 목소리로 이야기할 수 있어요', 2600), 1500)
  go()
})
// v33 아바타 기념사진(타이틀의 「기념사진」에서 언제든)
const selfie = setupSelfie()
$('btn-selfie').addEventListener('click', () => { unlockSound(); keepAwake(assetUrl('keepawake.mp4')); selfie.open({ enter: () => { if (loaded) void beginJourney() }, char: pickedChar().id }) })
let unlocking: Promise<unknown> | null = null
/** 터치 이벤트 안에서 바로 호출(아이폰 소리·음성 허용) */
// v46 설정 「마이크 점검」: 언제든 허락 창·소리 막대로 마이크를 확인
$('btn-miccheck').addEventListener('click', () => openMicCheck(() => {}))
$('btn-miccheck').classList.add('hide')   // v47 목소리 대화를 쓰지 않는다
// v46 목소리 대화 중에는 게임 소리를 멈추고(아이폰 무음 버그 피하기), 끝나면 다시
window.addEventListener('gow-voice', ev => {
  const on = (ev as CustomEvent<boolean>).detail
  if (sound) sound.held = on
  if (on) { voice.stop(); void sound?.ctx?.suspend().catch(() => {}) } else void sound?.ctx?.resume().catch(() => {})
})
function unlockSound() {
  if (!loaded || unlocking) return
  sound ??= new Sound(loaded.sounds, loaded.lateSounds)
  voice.unlock()
  unlocking = sound.unlock()
}
/** 여행 화면 열기. raceWorld 가 있으면 v30 지혜 경주(그 세계, 경기방이 출발시킴) */
async function beginJourney(raceWorld?: number) {
  if (!loaded || world) return
  keepAwake(assetUrl('keepawake.mp4'))   // v36 걷는 동안 휴대폰 화면이 꺼지지 않게
  $('btn-start').setAttribute('disabled', '')
  unlockSound()
  // v17: 고른 아이의 그림(대개 타이틀에서 미리 받아 둠). 못 받으면 동자승으로 간다.
  const ch = pickedChar(); let pc: PlayerChar | undefined
  const pl = loadChar(ch.id)
  if (pl) { try { pc = { images: await pl, cfgs: charCfg(ch.id), h: ch.h } } catch { toast('그림을 받지 못해 동자승으로 떠납니다') } }
  void applyWorld(raceWorld ?? currentWorld())
  lastPc = pc
  const [terr0, ka0, ga0, gt0] = await Promise.all([loadTerrain(PATHS[worldN - 1]), loadKeeper(worldN), loadGuide(worldN), loadGate(worldN)])
  startWorld(loaded, pc, terr0, ka0, ga0, gt0)
  await unlocking?.catch(() => {})
  sound?.startLoops(); sound?.setWorld(worldN, assetUrl)
  syncSoundUi()
  $('title').classList.add('hide')
  $('hud').classList.remove('hide')
  together?.start()
  learn.newJourney(); coop.newJourney()
  journeyStart = performance.now(); journeyQuiz.length = 0
  if (!race.on) resumeCp()
  if (race.on) { setTimeout(() => { sound?.chime(); bubble(`${WORLDS[worldN - 1].name} · 지혜 경주 출발 줄에 섰습니다`, 2600) }, 700); return }
  // 뒷모습으로 출발 → 잠시 뒤 수행자의 눈으로(1인칭) 넘어간다
  setTimeout(() => { sound?.chime(); bubble(enterLine()) }, 900)
  // v31 시간대 인사: 저녁에는 멀리서 범종, 밤에는 손에 등불
  { const t = tod(); if (t !== 'day') setTimeout(() => { if (t === 'dusk') sound?.bell(); toast(t === 'dawn' ? '이른 아침 · 안개 사이로 새소리가 들립니다' : t === 'dusk' ? '노을 지는 저녁 · 멀리서 범종 소리가 울립니다' : '달빛 내린 밤 · 등불을 들고 걷습니다', 3200) }, 4200) }
  setTimeout(() => { if (world && viewPref === 'first' && !(window as unknown as { __noAutoFp?: boolean }).__noAutoFp) { world.view = 'first'; syncViewUi() } }, 5200)
}

// ── v34 걷던 자리 기억: 휴대폰이 화면을 새로 불러와도(메모리 부족·전화·다른 앱) 처음부터가 아니라 걷던 자리에서 이어 걷는다 ──
const CP = 'gow.cp', CP_MAX_AGE = 6 * 3600e3
interface Cp { w: number; stage: 1 | 2; d: number; at: number }
function saveCp() {
  const w = world
  if (!w || race.on || hiddenSeed || w.d < 3 || document.body.dataset.gate === 'finish') return
  try { localStorage.setItem(CP, JSON.stringify({ w: worldN, stage: w.stage, d: Math.round(w.d * 10) / 10, at: Date.now() } satisfies Cp)) } catch { /* */ }
}
function clearCp() { try { localStorage.removeItem(CP) } catch { /* */ } }
function readCp(): Cp | null {
  try { const c = JSON.parse(localStorage.getItem(CP) || 'null') as Cp | null; return c && c.w === worldN && Date.now() - c.at < CP_MAX_AGE && c.d > 3 ? c : null } catch { return null }
}
setInterval(saveCp, 3000)
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCp() })
addEventListener('pagehide', saveCp)
/** 여정을 시작할 때 걷던 자리가 있으면 그 자리로(관문을 지났으면 열린 문 안쪽에서) */
function resumeCp() {
  const c = readCp(), w = world
  if (!c || !w) return false
  if (c.stage === 2) { w.openGate(); w.enterGate(); w.autoTo = -1; w.d = Math.max(w.d, Math.min(c.d, STOP2_D - 4)) }
  else w.d = Math.min(c.d, STOP_D - 6)
  w.targetX = w.x = 0
  setTimeout(() => toast(c.stage === 2 ? '지난번에 걷던 경내에서 이어 걷습니다' : '지난번에 걷던 자리에서 이어 걷습니다', 3000), 1400)
  return true
}

let resizeOn = false
/** v32.2 단호스님 인사를 이번 여정에 했는지 · 인사가 끝나는 시각 */
let guideSaid = false, guideUntil = 0
function startWorld(l: Loaded, pc?: PlayerChar, terr?: Awaited<ReturnType<typeof loadTerrain>>, ka?: KeeperArt, ga?: KeeperArt, gt?: GateArt) {
  const tier: Tier = mode === 'auto' ? initialTier() : mode
  world = new World($<HTMLCanvasElement>('scene'), l, tier, pc, terr, ka, WORLD1.gate, ga, gt)
  world.turnMul = turnMul
  { const w0 = world, big = sage(worldN, 0); if (big) void sageImg(worldN).then(img => { if (world === w0 && w0.stage !== 2) w0.setBig({ img, cfg: big.cfg, h: big.h }) }).catch(() => {}) }
  guideSaid = false
  world.onPathNote = t => toast(t, 3200)
  // v41 마을 사람의 말·부탁·선물
  world.npcs.onSay = (who, text) => { toast(`${who}: ${text}`, 4200); toastHold = performance.now() + 4200 }
  world.npcs.onReward = (c, text) => { sound?.chime(); if (!race.on) addCredit(c); toast(text, 4000) }
  // v49 아라연잎찐빵 함안본점
  $('ara-ask').classList.add('hide')
  if (world.ara) {
    const A = world.ara
    A.onFound = () => { sound?.chime(); if (!race.on) addCredit(ARA_CREDIT); toast(`숨은 가게 「${A.A.name}」를 찾았어요! 먼 길 오셨네요 · 크레딧 +${ARA_CREDIT}`, 4600); toastHold = performance.now() + 4600 }
    A.onAsk = on => $('ara-ask').classList.toggle('hide', !on)
    A.onSay = text => { sound?.chime(); toast(text, 3200) }
  }
  world.onLandPlace = name => { $('place').textContent = name; $('dist').textContent = '' }
  world.onSealed = () => toast(`「${world!.seal?.name}」 입구가 큰 돌로 막혀 있어요 · 친구와 함께 문 앞에서 합장하면 열려요`, 4000)
  // v41 보물찾기
  const trSync = () => { const T = world!.treasures; $('tr-n').textContent = `${T.count}/${T.total}`; $('tr-chip').classList.toggle('hide', !T.total); $('map-chip').classList.toggle('hide', !world!.land?.n) }
  trSync()
  world.treasures.onFind = (t, s) => {
    sound?.lotus(); bump($('tr-chip')); trSync()
    together?.announceTreasure(t.kind, t.where)
    const c = TR_CREDIT[t.kind]; if (c && !race.on) addCredit(c)
    if (t.kind === 'map') toast(s.map >= 3 ? `옛 지도 조각 3/3 · 황금 보물상자가 「${world!.treasures.gold?.where}」에 나타났어요!` : `옛 지도 조각 ${s.map}/3 · 세 조각을 모으면 황금 보물상자가 나타나요`, 4200)
    else toast(`${t.where}에서 ${TR_NAME[t.kind]}를 찾았어요${c ? ` · 크레딧 +${c}` : ''}`, 3200)
  }
  let placeWas = ''
  world.onRoom = name => { if (name) { placeWas = $('place').textContent ?? ''; toast(`${name} 안으로 들어왔어요 · 문 쪽으로 걸으면 밖으로`, 3200); $('place').textContent = name } else { toast('밖으로 나왔어요', 1800); $('place').textContent = placeWas } }
  syncSky()
  // v31 숨겨진 암자: 다가가면 흰 사슴·풍경 소리로 귀띔, 길 가장자리에서 그쪽을 바라보면 발견
  world.places.onHint = p => { if (!foundAt(worldN)) toast(`${p.side < 0 ? '왼쪽' : '오른쪽'} 숲 사이로 희미한 풍경 소리 · 길 가장자리에서 그쪽을 바라보세요`, 3400) }
  world.places.onFound = (p, first) => {
    sound?.chime()
    const credit = first && !race.on
    if (credit) { addCredit(HIDDEN_CREDIT); world!.places.awarded = true }
    showFind(p.name, p.line + (credit ? ` · 크레딧 +${HIDDEN_CREDIT}` : first ? '' : ' · 다시 찾아온 곳입니다'))
  }
  world.rides.onBoard = k => { sound?.chime(); if (k === 'crane') sound?.crane() }
  world.rides.onLand = k => toast(k === 'raft' ? '뗏목에서 내려 호숫가를 걷습니다' : '학이 내려 주고 하늘로 날아갑니다', 2600)
  syncArt()
  // v24 함께 걷기
  together?.stop()
  together = new Together(world.scene, world.camera, { walk: l.images.walk, hapjang: l.images.hapjang, sit: l.images.sit }, 4,
    () => { const q = world!.pos(); return { ...world!.presencePos(), stage: world!.stage, clip: talk.open && !world!.walking && world!.player.clip !== 'sit' ? 'talk' : world!.player.clip, moving: world!.walking, char: pickedChar().id, world: worldN, wx: +q.X.toFixed(1), wz: +q.Z.toFixed(1) } },
    $('walkers'), tier === 'low' ? 2 : 4, tier !== 'low', tier === 'low' ? 18 : 36)
  // v30 지혜 경주: 함께 걷기 서버 대신 경기방 참가자(최대 7명)를 그린다
  if (race.on) { together.source = () => race.others(); together.setLimits(tier === 'low' ? 4 : 7, tier !== 'low') }
  $('find-chip').classList.toggle('hide', !together.active || race.on)   // v44 도반 찾기
  together.yAt = (d, x, inr) => world!.standY(d, x, inr)
  // v41 길벗이 보물을 찾으면: 인연이거나 가까우면 알려 준다
  together.onTreasure = (name, k, where, bond) => { const nm = TR_NAME[k as keyof typeof TR_NAME]; if (nm) toast(`${bond ? '💗 ' : ''}${name}이 ${where}에서 ${nm}를 찾았어요!`, 3600) }
  const nearSaid = new Set<string>()
  together.onNear = name => { if (nearSaid.has(name) || nearSaid.size > 6) return; nearSaid.add(name); toast(`${name}이 곁에서 함께 걷습니다 · 합장으로 인사해 보세요`, 3400) }
  // v32.3 바로 옆 수행자가 나에게 합장하면: 가던 길을 멈추고 그쪽으로 돌아서서 마주 합장
  // v46 저절로 돌아서서 답례 합장하던 것은 없앴다(가던 길을 멈추지 않게) · 알려만 준다
  let bowSaid = 0
  together.onBowNear = o => {
    if (!world || Date.now() - bowSaid < 8000) return
    bowSaid = Date.now()
    bubble(`🙏 ${o.name}${josa(o.name, '이', '가')} 합장했어요 · 합장 단추로 답례할 수 있어요`, 2400)
  }
  together.onGreet = (name, id) => { sound?.chime(); bubble(`${name}과 서로 합장했습니다`, 2800); if (!race.on) { void social.greeted(id); setTimeout(() => void learn.meet(id, 'greet'), 2200) } }
  // v32 이름표를 누르면 인연 창 · 받은 소식(인연·동행 요청 등)
  together.onPick = id => { if (!race.on) social.open(id) }
  together.onInbox = l => social.inbox(l)
  together.onLongPress = id => { if (!race.on) talk.menu(id) }
  if (hiddenSeed) together.room = 'h' + hiddenSeed
  together.onWalkTogether = (_name, id) => { if (!race.on) void learn.meet(id, 'walk') }
  // v38 아래 칩: 「연꽃길 · 함께 28명」(누르면 길 고르기·도반 모임) · 길이 정해지면 알림 · 동행·대화 상대는 늘 또렷하게
  together.onCount = () => lanesUi?.syncChip()
  together.onLane = l => lanesUi?.onLane(l)
  together.pinned = () => [social.walk?.id, talk.with?.id]
  world.onLotus = n => {
    sound?.lotus(); $('lotus-n').textContent = `${n}/${world!.lotusTotal}`; bump($('lotus-chip'))
    // v30 경주 중에는 크레딧을 주지 않는다(같은 길을 여러 번 달려 크레딧을 모으지 않게)
    if (race.on) { toast('작은 연꽃을 발견했습니다', 1600); return }
    toast('작은 연꽃을 발견했습니다 · 크레딧 +1'); addCredit(1); daily.did('lotus')
  }
  // v13 아이템
  world.onItem = k => {
    sound?.lotus(); if (k !== 'scroll') toast(ITEM_INFO[k].text, 3200); bump($('lotus-chip')); if (!race.on) addCredit(ITEM_INFO[k].credit)
    if (k === 'golden' || k === 'gem') sound?.chime()
    if (k === 'scroll' && !race.on) openScroll()
  }
  world.onShield = () => toast('마음의 방패가 장애물을 넘게 도와주었습니다', 2600)
  world.onDeer = () => soft('오른쪽 숲가에 흰 사슴이 서 있습니다', 3200)
  world.life.onFlock = () => sound?.chirp(2 + Math.floor(Math.random() * 3))
  world.squirrels.onRun = () => sound?.chirp(1)
  world.hares.onRun = () => soft('산토끼 한 마리가 숲으로 깡충 뛰어갑니다', 2400)
  world.pheasants.onRun = () => soft('꿩 한 마리가 푸드득 날아오릅니다', 2400)
  world.raccoons.onRun = () => soft('너구리 한 마리가 종종걸음으로 숲에 숨습니다', 2400)
  world.life.onCrane = () => { sound?.crane(); soft('학 한 마리가 계곡 위를 천천히 날아갑니다', 3400) }
  world.onAmb = (f, s, b) => sound?.setAmbience(f, s, b)
  world.onArrive = () => { sound?.bell(); setWalkUi(); if (hiddenSeed) { finishHidden(); return } void gate.arrive() }
  world.onLost = () => { saveCp(); cancelAnimationFrame(raf); $('lost').classList.remove('hide') }
  world.player.onStep = () => {
    if (!world || (world.fp >= 0.9 && world.speed <= 0.3)) return
    if (world.onBridge) sound?.stepWood(); else sound?.step()
  }
  let bridgeSaid = false
  world.onZone = i => {
    zoneCard(i); if (i === 4 || i === 5 || i >= INNER_ZONE) sound?.chime(); if (i === 0) bridgeSaid = false
    if (i === 4 && !race.on) setTimeout(() => learn.restArea(), 2600)
    // v31 길가의 특별한 스님·도인: 대숲 구역에 들어서면 여정마다 한 번(열에 여섯 번꼴), 시간대·계절에 맞는 가르침
    if (i === 3 && !race.on && (SPECIAL_FORCE || Math.random() < 0.6)) setTimeout(() => learn.roadside(tod(), seasonIn(worldN)), 2600)   // v28 쉼터: 혼자 걷고 있으면 스님이 가르침을 권한다
    if (i === INNER_ZONE) toast(`${WORLD1.gate}${josa(WORLD1.gate, '를', '을')} 지나 경내로 들어섭니다`, 3000)
  }
  world.onCourtyard = () => { void courtyard() }
  world.onBridgeEnter = () => { if (!bridgeSaid && worldN === 1) { bridgeSaid = true; toast('나무다리를 건너 강을 지납니다', 2800) } }
  world.onKeeperSeen = () => toast(`${WORLD1.gate} 앞에 ${WORLD1.keeper}${josa(WORLD1.keeper, '가', '이')} 서 있습니다`, 3000)
  // v10 장애물 안내(꾸짖지 않고, 어떻게 하면 되는지만)
  const OB_NEAR = { rock: '앞에 바윗돌 · 화면을 톡 치면 뛰어넘습니다', log: '길을 가로지른 나무 · 톡 쳐서 뛰어넘으세요', puddle: '물웅덩이 · 톡 쳐서 뛰어넘으면 젖지 않아요', bigtree: '큰 나무가 쓰러져 길을 막았습니다 · 합장해 보세요' }
  world.onObstacleNear = o => toast(OB_NEAR[o.kind], 3200)
  world.onBlocked = o => bubble(o.kind === 'bigtree' ? '너무 높아 넘을 수 없습니다 · 합장해 보세요' : '톡 쳐서 뛰어넘거나 옆으로 돌아가세요', 2400)
  world.onPuddle = () => { sound?.step(); bubble('철벅! 발이 조금 젖었습니다', 1800) }
  world.onLand = () => sound?.step()
  world.keeper.onDeepest = () => sound?.chime()
  world.player.onBow = () => sound?.chime()
  world.bobScale = localStorage.getItem(BKEY) === '0' ? 0 : 1
  $('lotus-n').textContent = `0/${world.lotusTotal}`
  const resize = () => { viewH0 = -1; syncKb() }
  if (!resizeOn) { resizeOn = true; window.addEventListener('resize', resize) }
  resize()
  world.warmup()
  world.walking = false
  setWalkUi(); syncViewUi()
  setTimeout(() => showHint(), 1600)
  let wasAuto = false, lastRays = -1, wasTalk = false
  last = performance.now()
  const prevFps = gov?.fps ?? 0
  gov = new Governor(() => { if (!world) return; world.applyTier(lower(world.tier)); together?.setLimits(race.on ? (world.tier === 'low' ? 4 : 7) : world.tier === 'low' ? 2 : 4, world.tier !== 'low', world.tier === 'low' ? 18 : 36); resize(); syncQualityUi(); syncFx() })
  gov.fps = prevFps   // v27 세계를 바꿔 장면을 새로 만들어도 마지막 측정값은 보여 준다
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000); last = now
    if (document.hidden || !world || !gov) return
    keyDrive(dt)
    world.update(dt)
    together?.update(dt, window.innerWidth, viewH())
    learn.update(dt)
    social.update(dt)
    talk.update(dt, window.innerWidth, viewH())
    // v46.6 이야기가 열리면 멈춰 서서 상대를 마주 본다
    { const pid = talk.partnerId, pp = pid ? together?.posOf(pid) : null
      if (pid && !wasTalk) { world.stopGoal(); if (autoWalk) setAuto(false); world.setTalkShift(true) }
      if (!pid && wasTalk) world.setTalkShift(false)
      wasTalk = !!pid
      world.talkFace = pp && !world.room ? _l(pp.x, pp.z) : null
      { const me = world.player.group.position; world.talkGroup = pp && together ? together.around((me.x + pp.x) / 2, (me.z + pp.z) / 2, 7) : [] } }
    coop.update(dt)
    // 일주문을 저절로 지나고 나면 다시 손가락으로 걷도록 안내
    const isAuto = world.autoTo >= 0
    if (wasAuto && !isAuto) { const wait = Math.max(0, guideUntil - Date.now()); setTimeout(() => { if (Date.now() >= guideUntil) bubble('손가락으로 밀어 경내를 걸어 보세요', 3200) }, wait) }
    wasAuto = isAuto
    // v32.2 첫 관문(천불암)을 지나 문 안으로 들어서면 단호스님이 합장하며 맞아 준다(여정마다 한 번)
    if (world.guide && !guideSaid && world.stage === 2 && world.d >= GUIDE.d - 5.5 && world.d <= GUIDE.d + 1 && world.passage < 0.08 && !race.on && !document.body.dataset.hidden) {
      guideSaid = true
      void world.bowFirst(world.guide, GUIDE.d, GUIDE.x); sound?.chime()
      const ms = 11000; guideUntil = Date.now() + ms
      bubble(`단호스님 · 「${GUIDE_LINE}」`, ms)
      void voice.say(GUIDE_LINE, false, 'm')
    }
    gov.sample(dt, mode === 'auto', world.tier)
    const inner = world.stage === 2
    const left = Math.max(0, Math.round((inner ? PAGODA_D : GATE_D) - world.d))
    $('dist').textContent = world.arrived ? '도착' : world.landPlace || world.room ? '' : `${left}m`
    const prog = inner ? (world.d - STOP_D) / (STOP2_D - STOP_D) : world.d / STOP_D
    $('progress-bar').style.width = `${Math.max(0, Math.min(100, prog * 100))}%`
    $('passage').style.opacity = world.passage > 0.002 ? world.passage.toFixed(3) : '0'
    // v11 햇살: 해(앞쪽)를 바라볼 때, 나무가 많은 구간에서 더 진하게. 낮은 화질에서는 끈다
    const zi = ZONES_SUN[Math.min(ZONES_SUN.length - 1, zoneIndex(world.d))]
    const face = Math.max(0, Math.cos(world.yaw))
    const rays = world.tier === 'low' ? 0 : zi * face * face * (world.arrived ? 0.5 : 1) * RAY_MUL[tod()]   // v31 밤에는 햇살 없음, 저녁·아침은 엷게
    if (Math.abs(rays - lastRays) > 0.02) { $('rays').style.opacity = rays.toFixed(2); lastRays = rays }
    if (gov.fps) {
      const s = world.stats()
      const txt = `${Math.round(gov.fps)} fps · ${TIER_LABEL[s.tier]} · ${s.w}×${s.h}`
      if (showFps) $('fps').textContent = `${txt} · ${s.calls}dc`
      if (!$('settings').classList.contains('hide')) $('perf-now').textContent = `지금: ${txt}`
    }
  }
  raf = requestAnimationFrame(loop)
  if (showFps) $('fps').classList.remove('hide')
  ;(window as unknown as { __landDbg: unknown }).__landDbg = { bldAt: _bldAt, inPond: _inPond, locate: _l, toWorld }
  ;(window as unknown as { __gow: unknown }).__gow = { world, get gov() { return gov }, get together() { return together }, get lanes() { return lanesUi }, get gate() { return gate }, get learn() { return learn }, get auto() { return [autoWalk, autoRun, !!resumeAuto] }, track: { groundAt: _g, locate: _l, heightAt: _h, frame: _f }, locate: _l, frame: _f }
  ;(window as unknown as { __applyWorld: unknown }).__applyWorld = (n: number) => { setWorld(n); return applyWorld(n) }   // 시험용
}
function bump(el: HTMLElement) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump') }

// ── 조작: 아래 「v42 조이스틱」 ──
function syncViewUi() {
  const fpv = world?.view === 'first'
  const b = $('btn-view')
  b.innerHTML = (fpv ? ICON.person : ICON.eye) + `<span>${fpv ? '뒷모습' : '내 눈으로'}</span>`
  b.setAttribute('aria-label', fpv ? '뒷모습 보기' : '1인칭 시점')
}
$('btn-view').addEventListener('click', () => {
  if (!world) return
  world.view = world.view === 'first' ? 'third' : 'first'
  viewPref = world.view; localStorage.setItem(VKEY, viewPref); syncViewUi()
})
$('btn-hapjang').addEventListener('click', async () => {
  if (!world || world.player.clip === 'hapjang') return
  $('btn-hapjang').setAttribute('disabled', '')
  // v32.3 바로 옆 수행자가 있으면 그쪽으로 돌아서서 마주 합장
  const nb = together?.closest() ?? null
  if (nb) world.faceTo(nb.d, nb.x)
  bubble(nb ? `${nb.name}${josa(nb.name, '와', '과')} 마주 보고 합장합니다` : '합장합니다')
  together?.bow()
  const tree = !!world.nearTree()
  const seal = world.nearSeal(), mates = together?.nearby(8).length ?? 0
  await world.hapjang()
  // v41 함께 여는 돌문: 곁(8m 안)에 길벗이 있을 때 합장하면 열린다
  if (seal) {
    if (mates >= 1) { world.openSeal(); sound?.chime(); toast(`함께 합장하니 「${world.seal?.name}」 돌문이 열렸어요! 안에 큰 보물상자가 있어요`, 4200) }
    else toast('이 돌문은 두 사람 이상이 곁에서 함께 합장해야 열려요 · 친구를 불러 보세요', 4000)
  }
  // v10: 큰 쓰러진 나무 앞에서 합장하면 길이 열린다
  if (tree && world.openTree()) { sound?.chime(); toast('쓰러진 나무가 비켜나 길이 열렸습니다', 3000) }
  $('btn-hapjang').removeAttribute('disabled')
})
// v45 혜화 님 「좀만 움직여도 팍팍 돌아요」 → 설정 「몸 돌리는 빠르기」(기본 천천히 0.65)를 곱한다
let turnMul = Math.max(0.3, Math.min(1.6, +(localStorage.getItem('gow.turn') ?? '0.65') || 0.65))
const TURN = 0.0105            // 손가락 1px 당 도는 각도(라디안): 화면 폭(약 390px)을 끌면 약 235°
// v42 혜화 님 「위아래로 밀며 걸으니 엄지가 화면을 많이 가린다」 → 다른 게임처럼 왼쪽 아래 조이스틱 + 오른쪽 단추
// · 왼쪽 아래(JOY_ZONE)를 누르면 조이스틱: 늘 보이는 원 가까이면 원이 그 자리에, 아니면 누른 자리로 원이 옮겨 온다
// · 기울인 쪽으로 몸을 틀며 걷고(옆으로 많이 기울일수록 빨리 돎), 끝까지 기울이면 달리기, 아래로 당기면 제자리에서 뒤로 돎
// · 그 밖의 곳(오른쪽)을 옆으로 끌면 몸만 돈다(예전과 같음). 두 손가락으로 같이 쓸 수 있다
// · v42.1 톡: 땅·건물이면 그곳으로 걸어가기, 다른 수행자면 인연 창 · 점프는 점프 단추 · 설정에서 「자동 걷기 단추」
// v43.1 혜화 님 「조이스틱이 너무 민감」 → 가운데 쉼 칸을 넓히고(16px), 곧게 가는 각도를 넓히고(±22°), 도는 빠르기를 줄이고 미는 만큼만 돈다
const KNOB_MAX = 44, JOY_DEAD = 16, RUN_AT = 0.92
const JOY_TURN = 1.6, JOY_STRAIGHT = 0.38, JOY_BACK = 1.75   // 돌기 빠르기(라디안/초) · 이 각도 안은 곧게 · v46 가로보다 아래(100°)로 당기면 그쪽으로 돌아서기
const BACK_TURN = 3.6   // v46 뒤돌아서기 빠르기(라디안/초): 반 바퀴 약 0.9초
const JOY_ZONE_X = 0.5, JOY_ZONE_Y = 0.4, JOY_GRAB = 72
// v25: 오른쪽을 끌 때 처음 TURN_DEAD px 까지는 돌지 않는다. 곧게 걷는 동안에는 몸이 길 방향으로 살며시 돌아온다(작게 틀어진 경우만)
const TURN_DEAD = 24, ALIGN_MAX = 0.35, ALIGN_RATE = 1.6
type Touch = { id: number; ox: number; oy: number; sx: number; sy: number; t: number; moved: number; f: number; kx: number; ky: number; spun?: number; goal?: number | null; base?: number }
let joy: Touch | null = null, look: Touch | null = null
let autoWalk = false, autoRun = false
const deadTurn = (kx: number) => Math.sign(kx) * Math.max(0, Math.abs(kx) - TURN_DEAD)
let hintTimer = 0
const canDrive = () => !!world && !race.locked && !learn.busy && !social.busy && !coop.busy && gate.phase === 'idle' && document.body.dataset.gate !== 'finish' && world.autoTo < 0 && !world.arrived
function showHint(ms = 7000) {
  const el = $('hint'); el.classList.add('show')
  clearTimeout(hintTimer); hintTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}
function hideHint() { clearTimeout(hintTimer); $('hint').classList.remove('show') }
let follow = { X: 0, Z: 0, t: 0, n: 0 }
function setAuto(on: boolean, run = false) {
  const was = autoWalk
  autoWalk = on; autoRun = on && run
  const b = $('btn-auto'); b.classList.toggle('on', on); b.classList.toggle('run', autoRun); b.setAttribute('aria-pressed', String(on))
  // v47.10 혜화 님: 한 번 누르면 자동 걷기 → 한 번 더 누르면 달리기 → 한 번 더 누르면 끄기(단추 글씨는 지금 하는 것)
  b.querySelector('span')!.textContent = !on ? '자동 걷기' : autoRun ? '달리는 중' : '걷는 중'
  if (world && on && !autoRun) world.running = false
  if (!on && world && !joy) { if (was) world.stopGoal(); world.walking = false; world.running = false }   // 화살표 따라 걷던 목표만 지운다(톡 해서 걸어가는 목표는 그대로)
  if (on && world?.nav?.on) { follow = { X: 0, Z: 0, t: performance.now(), n: 0 }; toast('🧭 화살표를 따라 저절로 걸어가요 · 조이스틱을 쓰면 잠깐 직접 걸어요', 2600) }
}
/** 다른 창이 열리는 등 조작을 멈춰야 할 때 */
function releaseDrive(busy = true) {
  if (world) { world.walking = false; world.running = false }
  joy = null; look = null; if (busy) setAuto(false); setWalkUi()
}
const stage = $('scene')
// v46.5 화면 크기에 맞춘 단추 배율(아이폰 13 = 1, SE 작게, 프로맥스·태블릿 크게)
/** v47 키보드: 아이폰은 키보드가 떠도 창 높이가 그대로라 visualViewport 로 잰다.
 *  글 쓰는 동안 게임 그림은 입력칸 위쪽만큼으로 줄여서 둘이 마주 선 모습이 키보드에 가리지 않게 */
let viewH0 = 0
function viewH() { return viewH0 > 0 ? viewH0 : window.innerHeight }
let topOff = 0
function syncKb() {
  const vv = window.visualViewport, typing = document.body.classList.contains('typing')
  // v47.2 혜화 님 「말하기 채팅이 잘 안 되고 대화 중 아바타·말풍선이 안 보인다」: 아이폰은 입력칸에 손을 넣으면 화면 전체를 위로 밀어 올려
  //  게임 그림 위쪽(아바타·말풍선)이 화면 밖으로 나갔다 → 밀린 만큼 되돌리고, 그래도 밀려 있으면 그림·말풍선을 보이는 곳으로 내린다
  if (typing && (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop)) { window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0 }
  const vtop = vv && typing ? Math.max(0, Math.round(vv.offsetTop)) : 0
  const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0
  document.documentElement.style.setProperty('--kb', `${kb}px`)
  document.documentElement.style.setProperty('--vv0', `${vtop}px`)
  // v47.19 A안(혜화 님 고름): 글 쓰는 칸은 보이는 화면 맨 위 → 키보드 높이를 잘못 재도 가려지지 않는다.
  //  게임 그림은 그 칸 바로 아래부터 키보드 위까지(보이는 곳만) 그린다
  let h = 0, top = 0
  if (typing) {
    const r = $('talk').getBoundingClientRect(), bottom = vv ? vv.offsetTop + vv.height : window.innerHeight
    top = Math.max(0, Math.round(r.bottom))
    if (bottom - top > 120) h = Math.round(bottom - top); else top = vtop
  }
  if (h === viewH0 && top === topOff) return
  viewH0 = h; topOff = top
  document.documentElement.style.setProperty('--vvtop', `${top}px`)
  if (!world) return
  const c = world.renderer.domElement
  c.style.height = h ? `${h}px` : ''; c.style.top = top ? `${top}px` : ''
  world.resize(window.innerWidth, viewH())
}
window.addEventListener('scroll', () => { if (document.body.classList.contains('typing')) syncKb() }, { passive: true })
window.visualViewport?.addEventListener('resize', syncKb)
window.visualViewport?.addEventListener('scroll', syncKb)
addEventListener('gow-typing', () => { syncKb(); for (const t of [120, 350, 700]) setTimeout(syncKb, t) })
function fitUi() { const u = Math.max(0.85, Math.min(1.3, Math.min(innerWidth / 390, innerHeight / 640))); document.documentElement.style.setProperty('--ui', u.toFixed(3)) }
fitUi(); addEventListener('resize', fitUi)
// v10 점프: 화면을 톡 치면(짧게 눌렀다 떼기) 점프. v42 점프 단추도
const tryJump = () => { if (world && canDrive()) world.jump() }
const newTouch = (e: PointerEvent, ox = e.clientX, oy = e.clientY): Touch => ({ id: e.pointerId, ox, oy, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, f: 0, kx: e.clientX - ox, ky: e.clientY - oy })
stage.addEventListener('pointerdown', e => {
  if (!world) return
  if (talk.isTyping) { talk.typing(false); return }   // v47 글 쓰다가 게임 그림을 누르면 키보드만 내린다(걸어가지 않게)
  const inZone = e.clientX < window.innerWidth * JOY_ZONE_X && e.clientY > window.innerHeight * JOY_ZONE_Y
  if (inZone && !joy) {
    const st = $('stick'), r = st.getBoundingClientRect(), hx = r.left + r.width / 2, hy = r.top + r.height / 2
    const near = Math.hypot(e.clientX - hx, e.clientY - hy) < JOY_GRAB
    joy = near ? newTouch(e, hx, hy) : newTouch(e)
    st.style.left = `${joy.ox}px`; st.style.top = `${joy.oy}px`; st.classList.add('float')
    knob(joy)
  } else if (!inZone && !look) look = newTouch(e)
  else { tryJump(); return }
  try { stage.setPointerCapture(e.pointerId) } catch {}
  setWalkUi(); hideHint()
})
function knob(j: Touch) {
  let kx = j.kx, ky = j.ky; const r = Math.hypot(kx, ky)
  if (r > KNOB_MAX) { kx *= KNOB_MAX / r; ky *= KNOB_MAX / r }
  $('stick-knob').style.transform = `translate(${kx}px, ${ky}px)`
}
stage.addEventListener('pointermove', e => {
  if (!world) return
  if (joy && e.pointerId === joy.id) {
    joy.kx = e.clientX - joy.ox; joy.ky = e.clientY - joy.oy
    joy.moved = Math.max(joy.moved, Math.hypot(e.clientX - joy.sx, e.clientY - joy.sy))
    if (joy.moved > 10) world.stopGoal()
    knob(joy)
  } else if (look && e.pointerId === look.id) {
    look.moved = Math.max(look.moved, Math.hypot(e.clientX - look.sx, e.clientY - look.sy))
    if (look.moved > 10) world.stopGoal()
    const f = deadTurn(e.clientX - look.ox)
    if (canDrive()) { world.yaw += (f - look.f) * TURN * turnMul * dragSign(); if (f !== look.f) world.steered = true }
    look.f = f
  }
})
const endDrag = (e: PointerEvent) => {
  const t = joy && e.pointerId === joy.id ? joy : look && e.pointerId === look.id ? look : null
  if (!t) return
  // 톡 치기 = 누른 자리(원 가운데가 아니라)에서 거의 움직이지 않고 짧게
  const tap = e.type === 'pointerup' && performance.now() - t.t < 280 && t.moved < 14
  if (t === joy) { joy = null; if (world && !autoWalk) { world.walking = false; world.running = false } } else look = null
  setWalkUi()
  // v35 다른 수행자를 톡 누르면 점프 대신 인연 창(「말 걸기」)
  // v42.1 톡: 다른 수행자면 인연 창, 땅·건물이면 그곳으로 걸어가기(점프는 점프 단추)
  if (tap && world) {
    const hit = !race.on && gate.phase === 'idle' ? together?.hit(e.clientX, e.clientY) : null
    if (hit) { social.open(hit); return }
    if (!canDrive()) return
    // v43.1 한 번 톡 = 그곳까지 걷기, 0.5초 안에 같은 곳을 한 번 더 톡 = 달려가기
    const now = performance.now(), dbl = now - lastTap.t < 500 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 60
    lastTap = { t: dbl ? 0 : now, x: e.clientX, y: e.clientY }
    if (dbl && world.goal) { world.goal.run = true; showTapMark(e.clientX, e.clientY, true); return }
    const g = world.groundHit(e.clientX, e.clientY, window.innerWidth, window.innerHeight)
    if (g && world.goTo(g.X, g.Z, dbl)) { showTapMark(e.clientX, e.clientY, dbl); setAuto(false) }
  }
}
let lastTap = { t: 0, x: 0, y: 0 }
function showTapMark(x: number, y: number, run = false) {
  const m = $('tap-mark'); m.style.left = `${x}px`; m.style.top = `${y}px`; m.classList.toggle('run', run)
  m.classList.remove('go'); void m.offsetWidth; m.classList.add('go')
}
stage.addEventListener('pointerup', endDrag)
stage.addEventListener('pointercancel', endDrag)
function setWalkUi() {
  const st = $('stick')
  st.classList.toggle('show', !!joy)
  if (!joy) { st.classList.remove('float', 'walk', 'run'); st.style.left = ''; st.style.top = ''; $('stick-knob').style.transform = '' }
}
$('btn-jump').addEventListener('pointerdown', e => { e.preventDefault(); tryJump(); hideHint() })
$('btn-auto').addEventListener('pointerdown', () => world?.stopGoal())
$('btn-auto').addEventListener('click', () => {
  resumeAuto = null
  if (!autoWalk) { setAuto(true); toast('🚶 자동 걷기 · 한 번 더 누르면 달려요', 1800) }
  else if (!autoRun) { setAuto(true, true); toast('🏃 자동 달리기 · 한 번 더 누르면 멈춰요', 1800) }
  else setAuto(false)
  hideHint()
  // v47.12 자동 걷기는 화면을 안 만지는 때라 화면 유지가 꼭 켜져 있어야 한다 → 이 터치 안에서 다시 켜고, 안 켜지면 알려 준다
  keepAwake(assetUrl('keepawake.mp4'))
  if (autoWalk) setTimeout(() => { const w = wakeInfo(); if (autoWalk && !w.ok) toast('⚠️ 이 휴대폰에서 화면 유지가 켜지지 않았어요 · 설정에서 상태를 볼 수 있어요', 3200) }, 1500)
})
/** v42 조이스틱·자동 걷기 → 걷기·달리기·몸 돌리기(매 장면) */
let treeBowAt = 0, gateBowAt = 0, resumeAuto: [boolean, boolean] | null = null, detour: { X: number; Z: number; until: number } | null = null
function padDrive(dt: number) {
  if (!world) return
  const ok = canDrive() && !world.player.standingUp
  world.setLift(gate.phase !== 'idle' || learn.busy)
  document.body.classList.toggle('moving', !!world.walking)
  // v47.2 혜화 님 「목적지를 정하고 자동 걷기를 하면 화살표를 따라 목적지까지」: 길 안내 중 자동 걷기 = 화살표 길을 따라 저절로 걷는다
  world.followCam = false
  // v50 혜화 님 「자동으로 달리는 중 합장해야 하는 자리에서 멈춰 화면만 뱅글뱅글 · 합장이 저절로 되고 이어 가야」:
  //  길가 스님 초대 → 1.2초 뒤 저절로 합장하고(「다음에」) 지나간다. 합장하느라 돌아서는 동안에는 자동 걷기가 몸을 돌리지 않는다(서로 돌려 뱅글뱅글)
  if (autoWalk && !joy) {
    if (learn.inviteAge > 1200) learn.decline()
    if (world.bowing) { world.walking = false; world.running = false; return }
  }
  if (autoWalk && ok && !joy && !look && world.nav?.on && !world.nav.near && world.stage === 1 && !world.room) {
    world.followCam = true
    // v47.10 혜화 님 「자동 걷기 중 화면이 흔들리고, 화살표를 따라가다 딴 데로 갔다 돌아오기를 반복」: 2.5m 앞 점을 쫓으면 길이 조금만 꺾여도 몸이 홱 돌았다 → 4m 앞
    let a = world.nav.ahead(4)
    // v47.8 화살표 길이 나무 밑동·바위·소품에 걸리면(2m 칸 길 찾기가 칸 모서리 장애물을 못 봄) 1초 안에 옆으로 비켜 돌아간다
    if (a && detour && performance.now() < detour.until) a = { X: detour.X, Z: detour.Z }
    else detour = null
    if (a) {
      const g = world.goal
      if (!g || Math.hypot(g.X - a.X, g.Z - a.Z) > 0.4) world.goTo(a.X, a.Z, autoRun)
      if (world.goal) world.goal.run = autoRun
      if (world.goal) { world.goal.stuck = 0; world.driveGoal(dt) }
      // v47.8 화살표 길 위 낮은 장애물(바윗돌·통나무)은 저절로 뛰어넘는다 · 큰 나무는 합장하면 열린다
      { const o = world.walking ? world.obAhead() : null
        if (o && o.kind !== 'bigtree' && Math.cos(world.yaw) > 0.5) world.jump()
        // 길을 막은 큰 나무 앞: 저절로 걷기 중이면 대신 합장해서 길을 연다(합장 단추와 같은 동작)
        if (o && o.kind === 'bigtree' && performance.now() - treeBowAt > 6000 && !$('btn-hapjang').hasAttribute('disabled')) { treeBowAt = performance.now(); $('btn-hapjang').click() } }
      const p = world.pos()
      // 막힘은 걸으려는데 못 나갈 때만 잰다(몸을 돌리느라 잠깐 서 있는 동안 옆으로 비켜 가기·길 다시 찾기가 끼어들어 딴 데로 갔다 돌아왔다)
      if (Math.hypot(p.X - follow.X, p.Z - follow.Z) > 0.6 || !world.walking) follow = { X: p.X, Z: p.Z, t: performance.now(), n: Math.hypot(p.X - follow.X, p.Z - follow.Z) > 3 ? 0 : follow.n }
      else if (performance.now() - follow.t > 2200) {
        follow.t = performance.now(); follow.n++
        // v47.20 혜화 님 「목적지 자동 달리기를 했는데 길로 돌아가기 단추만 나오고 제자리에서만 움직임」:
        //  길 밖 가파른 비탈에서는 길을 다시 찾아도 같은 곳에 막혔다 → 두 번 막히면 가까운 길 위로 옮겨 이어 간다
        if (follow.n >= 2 && world.backToPath()) { follow.n = 0; detour = null; toast('🧭 막혀서 가까운 길 위로 옮겨 이어 갈게요', 2400) }
        world.nav.reroute()   // 막히면 지금 자리에서 길을 다시 찾는다
      }
      else if (!detour && performance.now() - follow.t > 900) {
        const want = world.nav.ahead(4)
        if (want) {
          const dx = want.X - p.X, dz = want.Z - p.Z, L = Math.hypot(dx, dz) || 1
          for (const off of [0.6, -0.6, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2]) {
            const c = Math.cos(off), s = Math.sin(off), ux = (dx * c - dz * s) / L, uz = (dx * s + dz * c) / L
            if (world.canWalkLine(p.X, p.Z, p.X + ux * 1.8, p.Z + uz * 1.8)) { detour = { X: p.X + ux * 1.8, Z: p.Z + uz * 1.8, until: performance.now() + 1100 }; break }
          }
        }
      }
      return
    }
  }
  if (world.goal && !joy) { if (ok && !look) world.driveGoal(dt); else if (!ok) world.stopGoal(); return }
  // v50 관문 앞에 닿으면 자동 걷기 중에는 저절로 합장(문지기 인사 → 물음). 문을 지나면 자동 걷기를 다시 이어 간다
  if (autoWalk && world.arrived && gate.phase === 'idle' && performance.now() - gateBowAt > 5000 && !$('btn-hapjang').hasAttribute('disabled')) { gateBowAt = performance.now(); resumeAuto = [true, autoRun]; $('btn-hapjang').click() }
  if (autoWalk && (world.arrived || gate.phase !== 'idle' || document.body.dataset.gate === 'finish')) { if (!resumeAuto && gate.phase !== 'idle') resumeAuto = [true, autoRun]; setAuto(false) }
  if (resumeAuto && ok && gate.phase === 'idle' && !world.arrived && document.body.dataset.gate !== 'finish') { const [w0, r0] = resumeAuto; resumeAuto = null; setAuto(w0, r0) }
  let straight = !joy
  if (joy) {
    const r = Math.hypot(joy.kx, joy.ky), push = r > JOY_DEAD
    const a = Math.atan2(joy.kx, -joy.ky)          // 0 = 위(앞), + 오른쪽, ±π = 아래
    // v46 혜화 님 「뒤로 당기면 뒷걸음이나 뒤돌아서기가 안 된다」: 가로보다 아래로 당기면(왼쪽 아래·오른쪽 아래 포함)
    //  당긴 쪽으로 빠르게 돌아선 뒤(약 0.9초) 그쪽으로 걷는다. 전에는 135°보다 덜 당기면 앞으로 걸어 버렸다
    const backZone = push && Math.abs(a) > JOY_BACK
    if (!backZone) { joy.goal = null; joy.base = undefined }
    else { joy.base ??= world.yaw; joy.goal = joy.base + a }      // 당긴 쪽 = 당기기 시작할 때 몸 기준 그 방향(엄지를 옮기면 따라감)
    const left = joy.goal != null ? joy.goal - world.yaw : 0
    const turning = backZone && Math.abs(left) > 0.35
    world.walking = ok && (autoWalk || (push && !turning))
    world.running = world.walking && push && !backZone && r >= KNOB_MAX * RUN_AT
    if (backZone) {
      if (ok && Math.abs(left) > 0.01) { const dy = Math.sign(left) * Math.min(Math.abs(left), BACK_TURN * dt); world.yaw += dy; world.steered = true }
    }
    else if (ok && push && Math.abs(a) > JOY_STRAIGHT) {
      const s0 = Math.min(1, (Math.abs(a) - JOY_STRAIGHT) / (Math.PI / 2 - JOY_STRAIGHT))
      const amt = Math.min(1, (r - JOY_DEAD) / (KNOB_MAX - JOY_DEAD))   // 살짝 밀면 살살 돈다
      const s = s0 * (0.45 + 0.55 * amt)
      const dy = Math.sign(a) * s * JOY_TURN * turnMul * dt
      world.yaw += dy; world.steered = true
    } else straight = true
    const st = $('stick'); st.classList.toggle('walk', world.walking && !world.running); st.classList.toggle('run', world.running)
  } else if (autoWalk) {
    world.walking = ok; world.running = ok && autoRun
    // v50 화살표 없이 자동 걷기 중에도: 낮은 장애물은 저절로 뛰어넘고, 길을 막은 큰 나무 앞에서는 저절로 합장해 연다
    const o = ok ? world.obAhead() : null
    if (o && o.kind !== 'bigtree' && Math.cos(world.yaw) > 0.5) world.jump()
    if (o && o.kind === 'bigtree' && performance.now() - treeBowAt > 6000 && !$('btn-hapjang').hasAttribute('disabled')) { treeBowAt = performance.now(); $('btn-hapjang').click() }
  }
  // v25 곧게 걷기 도움: 조금 틀어진 몸을 길 방향으로 되돌린다
  // v50 혜화 님 「10세계 찐빵집 마당에서 앞으로 갈 수 없다」: 큰길에서 먼 들판·마당에서는 몸을 큰길 방향으로 되돌리지 않는다
  //  (자동 걷기 중 마당에서 몸이 자꾸 큰길 쪽으로 틀어져 건물·진열대로 걸어 들어가 막혔다)
  if (ok && world.walking && straight && (joy || autoWalk) && !(look && look.f !== 0) && Math.abs(world.yaw) < ALIGN_MAX && Math.abs(world.x) < 6) world.yaw -= world.yaw * Math.min(1, dt * ALIGN_RATE)
}
// 키보드(컴퓨터): ↑ 걷기, Shift+↑ 달리기, ←→ 몸 돌리기, h 합장, v 시점
const keys = new Set<string>()
window.addEventListener('keydown', e => {
  if (!world) return
  if (e.key === 'h' && gate.phase === 'idle' && !learn.busy) $('btn-hapjang').click()
  else if (e.key === ' ') { tryJump(); e.preventDefault() }
  else if (e.key === 'v') $('btn-view').click()
  else if (/^Arrow/.test(e.key) || e.key === 'Shift') { keys.add(e.key); world.stopGoal(); e.preventDefault() }
})
let keyWalk = false
window.addEventListener('keyup', e => { keys.delete(e.key) })
function keyDrive(dt: number) {
  padDrive(dt)
  if (!world || joy || look) return
  const ok = canDrive()
  if (ok && (keys.has('ArrowRight') || keys.has('ArrowLeft'))) { world.yaw += ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * 1.8 * dt; world.steered = true }
  // ↑ 를 누르고 있는 동안만 걷기(키를 떼면 멈춤). 키를 쓰지 않을 때는 걷기 상태를 건드리지 않는다
  const up = ok && keys.has('ArrowUp')
  if (up || keyWalk) { world.walking = up || autoWalk; world.running = up && keys.has('Shift'); keyWalk = up }
}
// ── 제1관문(일주문) ──
// v12 도인 목소리
const voice = new Voice()
voice.onSpeaking = on => sound?.duck(on)
$('btn-listen').classList.toggle('hide', !voice.available)
$<HTMLInputElement>('opt-voice').checked = voice.on
$<HTMLInputElement>('opt-voice').addEventListener('change', e => voice.setOn((e.target as HTMLInputElement).checked))
;(window as unknown as { __voice: Voice }).__voice = voice
;(window as unknown as { __quiz: unknown }).__quiz = { forceNext }
const gate = createGateUi({
  world: () => world,
  worldN: () => worldN,
  sound: () => sound,
  voice: () => voice,
  who: m => m === 1 ? (KEEPERS[worldN - 1]?.g ?? 'm') : (sage(worldN, 0)?.g ?? 'm'),
  toast,
  onPhase: syncAsk,
  onFinish: showFinish,
  race: () => race.on,
  onCorrect: (sh, pick) => { if (race.on) void race.finish(sh, pick) },
  onMiss: () => { if (race.on) race.countMiss() },
  onHint: () => { if (race.on) race.countHint() },
  onAsk: () => { if (race.on) race.countAsk() },
  onEnter: () => {
    if (!world) return
    if (race.on) { syncAsk(gate.phase); race.afterGate(); return }
    // 도인이 다시 합장하며 배웅하고, 수행자는 열린 문 안으로 걸어 들어간다
    gate.reset()
    world.keeper.reset(); void world.bowFirst(world.keeper, KEEPER.d, KEEPER.x)
    bubble(`${WORLD1.keeper}${josa(WORLD1.keeper, '가', '이')} 합장하며 배웅합니다`, 2600)
    world.enterGate(); setWalkUi()
  },
})
// ── v30 지혜 경주(5단계): 경기방 · 동시 출발 · 순위 · 관전·응원 · 재경주 · 끊김 복구 ──
const race = createRace({
  world: () => world, together: () => together, sound: () => sound, toast, bubble,
  char: () => pickedChar().id,
  ready: () => !!loaded,
  unlock: unlockSound,
  begin: async n => { if (world) return; await beginJourney(n) },
  restart: () => {
    if (!world) return
    gate.reset(); world.restart(); world.view = 'third'; syncViewUi(); setWalkUi()
    $('finish').classList.add('hide'); $('btn-journey').classList.add('hide')
    journeyStart = performance.now(); journeyQuiz.length = 0
  },
  exit: () => { const u = new URL(location.href); u.searchParams.delete('race'); location.href = u.pathname + u.search },
  did: k => daily.did(k),
})
setRaceDeck(() => race.on ? race.nextQuestion() : null)
;(window as unknown as { __race: unknown }).__race = race
// ── v28 인연의 가르침(3단계): 만나면 스님·도인이 나타나 함께 배운다 ──
const learn = new Learn({
  world: () => world, together: () => together, voice, sound: () => sound, toast, bubble, addCredit,
  worldN: () => worldN, keeperId: () => KEEPERS[worldN - 1]?.id,
  place: () => world ? (world.stage === 1 ? ZONES[zoneIndex(world.d)].name : ZONES[INNER_ZONE].name) : '',
  dosaImg: () => loaded?.images.keeper_bow ?? null,
  onBusy: b => { releaseDrive(b); if (b) hideHint() },
})
;(window as unknown as { __learn: Learn }).__learn = learn
// ══ v32 7단계 공동체와 장기 성장 ══
const daily = setupDaily({ toast, chime: () => sound?.chime(), addCredit })
const garden = setupGarden({ toast, chime: () => sound?.chime(), did: k => daily.did(k) })
const tree = setupTree({ toast, garden })
const social = new Social({
  world: () => world, together: () => together, sound: () => sound, toast, bubble, addCredit, did: k => daily.did(k),
  onBusy: b => {
    releaseDrive(b); if (b) hideHint()
    $('btn-rest').querySelector('span')!.textContent = b ? '일어나기' : '쉬기'; $('btn-rest').classList.toggle('on', b)
    if (!b && restAuto) { const r = restAuto; restAuto = null; const go = (n: number) => { if (!world || social.busy || n > 40) return; if (world.player.clip === 'sit') { setTimeout(() => go(n + 1), 150); return } setAuto(true, r[1]) }; go(0) }   // 다 일어선 뒤에 이어 걷기
  },
})
const coop = new Coop({
  world: () => world, together: () => together, sound: () => sound, toast, bubble, addCredit, worldN: () => worldN,
  blocked: () => race.on || learn.state !== 'idle' || social.busy || gate.phase !== 'idle' || !!hiddenSeed,
  onBusy: b => { releaseDrive(b); if (b) hideHint() },
  enterHidden: seed => enterHidden(seed),
})
learn.onLearned = (tid, ids) => { daily.did('learn'); for (const id of ids) bondEvent(id, 'learn', { t: tid }) }
// v47.10 혜화 님 「쉬기를 누른 뒤 일어나기가 안 된다」: 앉아 있을 때 쉬기 단추를 다시 누르면 일어난다(글씨도 「일어나기」) · 자동 걷기 중이었으면 일어나서 이어 간다
let restAuto: [boolean, boolean] | null = null
$('btn-rest').addEventListener('click', () => {
  if (social.busy) { social.standUp(); return }
  if (!canDrive()) return
  restAuto = autoWalk ? [true, autoRun] : null
  if (world) { world.speed = 0; world.stopGoal() }
  social.sit()
})
$('m-friends').addEventListener('click', () => void tree.open())
$('m-box').addEventListener('click', () => void garden.open())
$('btn-j-tree').addEventListener('click', () => { $('journal').classList.add('hide'); void tree.open() })
$('btn-j-garden').addEventListener('click', () => { $('journal').classList.add('hide'); void garden.open() })
$('btn-j-daily').addEventListener('click', () => { $('journal').classList.add('hide'); daily.open() })
// v35 가까이서 합장하고 대화하기
const talk = new Talk({
  world: () => world, together: () => together, sound: () => sound, toast,
  allowed: () => !race.on && !!world && canDrive() && !hiddenSeedGet(),
  bowTo: o => {
    if (!world || world.player.clip !== 'walk') return
    world.faceTo(o.d, o.x); together?.bow()
    bubble(`${o.name}${josa(o.name, '와', '과')} 마주 보고 합장합니다`, 2600)
    void world.hapjang()
  },
  askBond: id => social.askBondFor(id),
  bonded: id => social.bondedWith(id),
})
// v38 길 나누기 · 인연 따라 입장 · 도반 모으기
lanesUi = new Lanes({
  together: () => together, worldN: () => worldN, toast,
  onBusy: b => { releaseDrive(b); if (b) hideHint() },
})
// v44 도반 찾기: 도반·인연이 어느 세계에 있는지 보고 「그곳으로 가기」
const findUi = new Find({
  worldN: () => worldN, openCount, worldName: n => WORLDS[n - 1]?.name ?? '',
  me: () => world ? { ...world.presencePos(), lane: together?.lane ?? null, stage: world.stage } : null,
  placeName: (d, x) => world?.placeName(d, x) ?? null,
  go: t => void goFind(t),
  guide: t => startNavFriend(t),
  openLanes: () => void lanesUi?.open(),
  onBusy: b => { releaseDrive(b); if (b) hideHint() },
})
let finding = false
// ── v45 길 안내: 땅 위 화살표 줄 + 위쪽 칩(남은 거리 · 그만) ──
let navName = ''
let navDest: { X: number; Z: number; name: string } | null = null
function startNav(name: string, at: () => { X: number; Z: number } | null, quiet = false, keep = false) {
  const w = world; if (!w?.nav) return
  if (w.room) { toast('건물 밖으로 나가면 길을 안내할게요', 2600); return }
  if (w.stage !== 1) { toast('문 안 경내에서는 길 안내를 쓰지 않아요', 2600); return }
  navName = name
  const p0 = at(); navDest = p0 ? { ...p0, name } : null
  w.nav.onArrive = nm => { navDest = null; if (autoWalk) setAuto(false); world?.stopGoal(); $('nav-chip').classList.add('hide'); if (!quiet) { toast(`${nm}${/님$/.test(nm) ? ' 곁에' : '에'} 다 왔어요 🙏`, 2800); sound?.chime() } }
  w.nav.onFail = nm => { navDest = null; $('nav-chip').classList.add('hide'); toast(`${nm}까지 가는 길을 찾지 못했어요`, 2800) }
  w.nav.start({ name, keep, at: () => { const p = at(); if (p && navDest) { navDest.X = p.X; navDest.Z = p.Z } return p } })
  if (!w.nav.on) return
  hideHint()
  $('nav-chip').classList.remove('hide'); navChip()
  if (!quiet) toast(autoWalk ? `🧭 ${name}까지 화살표를 따라 저절로 걸어가요` : `🧭 ${name}까지 노란 화살표를 따라가요 · 「자동 걷기」를 누르면 저절로 가요`, 3000)
}
function navChip() {
  const n = world?.nav
  if (n?.on && world!.stage !== 1) n.stop()   // 문 안 경내에서는 안내 끝
  if (!n?.on) { $('nav-chip').classList.add('hide'); return }
  const m = Math.round(n.left)
  $('nav-txt').textContent = n.near ? `${navName} · 바로 곁에 있어요` : `${navName} · ${m > 0 ? `${m}m` : `${Math.round(n.direct)}m`}`
  // v45 위쪽 칩의 화살표: 목적지가 내 앞에서 어느 쪽인지(➤ 가 위를 보면 앞)
  const w = world!, me = w.pos(), dst = navDest
  if (dst) {
    const want = Math.atan2(dst.X - me.X, -(dst.Z - me.Z)), e = w.camera.matrixWorld.elements
    const camH = Math.atan2(-e[8], e[10])
    const rel = Math.atan2(Math.sin(want - camH), Math.cos(want - camH))
    $('nav-dir').style.transform = `rotate(${(rel * 180 / Math.PI - 90).toFixed(0)}deg)`
  }
}
setInterval(navChip, 200)
// v45.4 걸으려는데 2.5초 넘게 거의 못 움직이면(낭떠러지 아래·구석에 갇힘) 「길로 돌아가기」
let stuckAt = { X: 0, Z: 0, t: 0 }
setInterval(() => {
  const w = world, b = $('btn-unstuck')
  if (!w || w.room || w.stage !== 1 || !canDrive()) { b.classList.add('hide'); return }
  const p = w.pos(), now = performance.now()
  if (Math.hypot(p.X - stuckAt.X, p.Z - stuckAt.Z) > 0.8) { stuckAt = { X: p.X, Z: p.Z, t: now }; b.classList.add('hide'); return }
  if (!w.walking) { stuckAt.t = now; return }   // 서 있을 때는 단추를 그대로(누를 수 있게) 두고 시간만 다시 잰다
  if (now - stuckAt.t > 2500) b.classList.remove('hide')
}, 400)
$('btn-unstuck').addEventListener('click', () => {
  $('btn-unstuck').classList.add('hide')
  if (world?.backToPath()) { toast('가까운 길 위로 돌아왔어요', 2200); stuckAt.t = performance.now() }
  else toast('돌아갈 길을 찾지 못했어요 · 조이스틱을 아래로 당겨 뒤로 돌아 보세요', 2800)
})
$('btn-nav-end').addEventListener('click', () => { world?.nav?.stop(); navDest = null; $('nav-chip').classList.add('hide') })
function startNavFriend(t: GoTarget, quiet = false) {
  if (!world || t.d === undefined || t.x === undefined) return
  const fixed = toWorld(t.d, t.x), nm = t.name ? `${t.name}님` : '도반'
  if (t.lane && together && together.lane !== t.lane) { if (lanesUi) lanesUi.quietUntil = performance.now() + 8000; together.switchLane(t.lane) }
  startNav(nm, () => (t.name ? together?.posByName(t.name) : null) ?? fixed, quiet, true)
}
// ── v45 다녀온 길: 3m 마다 내 자리를 세계별로 기억(지도에 빨간 점선) ──
const TRAIL_MAX = 5000
let trail: number[] = [], trailW = -1, trailSaved = 0
function trailTick() {
  if (!world || world.room || world.stage !== 1) return
  if (trailW !== worldN) { trailW = worldN; try { trail = JSON.parse(localStorage.getItem(`gow.trail.${worldN}`) ?? '[]') } catch { trail = [] } }
  const p = world.pos(), n = trail.length
  if (n >= 2 && Math.hypot(p.X - trail[n - 2], p.Z - trail[n - 1]) < 3) return
  trail.push(Math.round(p.X * 2) / 2, Math.round(p.Z * 2) / 2)
  if (trail.length > TRAIL_MAX * 2) trail.splice(0, trail.length - TRAIL_MAX * 2)
  if (performance.now() - trailSaved > 6000) { trailSaved = performance.now(); try { localStorage.setItem(`gow.trail.${worldN}`, JSON.stringify(trail)) } catch { /* 꽉 참 */ } }
}
setInterval(trailTick, 1000)
async function goFind(t: GoTarget) {
  if (!world || finding) return
  if (race.on || hiddenSeed) { toast('지금은 다른 곳으로 옮길 수 없어요', 2600); return }
  if (gate.phase !== 'idle' && document.body.dataset.gate !== 'finish') { toast('관문 물음을 마친 뒤에 옮길 수 있어요', 2800); return }
  if (t.world > openCount()) { toast('아직 열리지 않은 세계예요 · 앞 세계를 마치면 열려요', 3000); return }
  finding = true
  try {
    const other = t.world !== worldN
    if (other) {
      setWorld(t.world); clearCp()
      try { await applyWorld(t.world) } catch { location.reload(); return }
      if (!world || worldN !== t.world) { location.reload(); return }
    }
    // 다른 세계·문 안 경내·여정 마침 뒤에는 그 세계 처음 상태로 돌린 다음 옮긴다
    // (내가 문 안에 있고 도반도 문 안이면 그대로 경내에서 곁으로)
    if (other || (world.stage === 2 && (t.stage ?? 1) === 1) || document.body.dataset.gate === 'finish') walkAgain(false)
    const w = world!
    sound?.chime()
    if (t.d !== undefined && t.x !== undefined) {
      const r = w.warpNear(t.d, t.x, t.inr ?? null, t.stage ?? 1)
      if (together?.demo && r === 'near') together.botsNear(t.d)   // 미리보기: 미리보기 길벗이 그 자리에 서 있게
      const nm = t.name ? `${t.name}님` : null
      // 옮긴 자리의 구역·사슴 알림이 먼저 뜨므로 조금 뒤에 「곁으로 왔어요」
      const say = (m: string) => { toast(m, 3600); setTimeout(() => toast(m, 3600), 1300) }
      say(r === 'gate' ? `${nm ?? '사람들'}은 천왕문 안 경내에 있어요 · 물음을 풀고 문을 지나면 만나요`
        : r === 'door' ? `${nm ?? '사람들'}이 이 건물 안에 있어요 · 문으로 들어가 보세요`
        : nm ? `${nm} 곁으로 왔어요 · 합장으로 인사해 보세요 🙏` : `제${t.world}세계, 사람들이 모인 곳으로 왔어요`)
    } else toast(`제${t.world}세계 ${WORLDS[t.world - 1].name}${josa(WORLDS[t.world - 1].name, '로', '으로')} 왔어요`, 2800)
    if (other) zoneCard(0)
    // v45 옮긴 뒤에도 도반이 어디 있는지 화살표로 알려 준다(바깥 땅에서)
    if (t.name && t.d !== undefined && w.stage === 1 && !w.room) setTimeout(() => { if (world === w && !w.nav?.on) startNavFriend(t, true) }, 1600)
    if (t.lane && together && together.lane !== t.lane) { if (lanesUi) lanesUi.quietUntil = performance.now() + 8000; together.switchLane(t.lane) }
    setWalkUi()
  } finally { finding = false }
}
;(window as unknown as { __find: unknown }).__find = { ui: findUi, go: goFind }
social.talk = talk
;(window as unknown as { __v32: unknown }).__v32 = { social, coop, daily, garden, tree, talk }
// ── 숨은 세계(연화장): 공동 지혜의 문을 함께 연 사람끼리 같은 방에서 걷는다. 끝에 닿으면 문지기는 묻지 않고 배웅한다 ──
let hiddenSeed: string | null = null
function hiddenSeedGet() { return hiddenSeed }
const HIDDEN_ZONES: [string, string][] = [['연화장 입구', '금빛 안개가 낮게 깔린 길'], ['연꽃 들판', '끝없이 피어난 연꽃'], ['보배 나무 숲', '잎마다 맑은 방울 소리'], ['향기 연못', '연꽃 향이 바람에 실려 옴'],
  ['고요한 정자', '함께 앉아 쉬어 가는 곳'], ['빛의 계단', '문으로 이어지는 금빛 계단']]
function enterHidden(seed: string) {
  if (!world) return
  hiddenSeed = seed
  document.body.dataset.hidden = '1'
  if (together) together.room = 'h' + seed
  walkAgain()
  ZONES.forEach((z, i) => { const t = HIDDEN_ZONES[i]; if (t && i < INNER_ZONE) { z.name = t[0]; z.sub = t[1] } })
  zoneCard(0); sound?.chime(); sound?.bell()
  bubble('공동 지혜의 문을 지나 숨은 세계 「연화장」에 들어섰습니다', 3400)
  $('title-world').textContent = `숨은 세계 · 연화장`
  const tg = together; if (tg?.demo) tg.botsNear(world.d)
}
function finishHidden() {
  if (!world) return
  showFind('숨은 세계 · 연화장', '함께 문을 연 길벗들과 연꽃 가득한 숨은 세계를 끝까지 걸었습니다. 문지기 스님이 합장하며 배웅합니다.')
  world.keeper.reset(); void world.bowFirst(world.keeper, KEEPER.d, KEEPER.x)
  try { localStorage.setItem('gow.hidden', String(+(localStorage.getItem('gow.hidden') || 0) + 1)) } catch { /* */ }
  hiddenSeed = null
  delete document.body.dataset.hidden
  if (together) together.room = null
  // 원래 세계로 돌아가 다시 걷기(구역 이름·색을 되돌림)
  setTimeout(() => { void applyWorld(worldN).then(() => { walkAgain(); zoneCard(0) }) }, 600)
}
;(window as unknown as { __teach: unknown }).__teach = teachingById
function walkAgain(hint = true) {
  if (!world) return
  clearCp()
  guideSaid = false
  learn.newJourney(); coop.newJourney()
  gate.reset(); world.restart()
  if (hint) setTimeout(() => showHint(5000), 1200)   // v44.2 도반 찾기로 옮길 때는 조작 안내를 다시 띄우지 않음
  journeyStart = performance.now(); journeyQuiz.length = 0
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
  bubble('천왕문 앞 큰스님께 두 손 모아 예를 올립니다', 2800)
  await world.hapjang()
  await sleep(600)
  if (!world || world.stage !== 2 || !world.arrived) return
  // v14 제2관문: 석탑에 새겨진 물음 → 풀면 여정 마침 카드
  void gate.arrive2()
}
function showFinish() {
  if (!world) return
  document.body.dataset.gate = 'finish'
  const sec = Math.round((performance.now() - journeyStart) / 1000)
  $('finish-lotus').textContent = `${world.lotusCount} / ${world.lotusTotal}송이`
  $('finish-credit').textContent = `+${journeyCredit()}`
  $('finish-time').textContent = sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`
  // v26 다음 세계 열기
  const w = WORLDS[worldN - 1], nx = WORLDS[worldN]
  const fresh = unlockAfter(worldN)
  // v34 혜화 님: 「1세계를 마쳤는데 처음으로 돌아간다」 — 새 세계가 열렸으면 다음에 들어올 때 그 세계에서 시작한다
  if (fresh && !race.on) setWorld(worldN + 1)
  clearCp()
  $('finish-kicker').textContent = `제${worldN}세계 · ${w.name}`
  $('finish-text').innerHTML = `${w.name}${josa(w.name, '를', '을')} 걸어 ${WORLD1.gate}${josa(WORLD1.gate, '를', '을')} 지나<br>천왕문을 열고 여정을 마쳤습니다.`
  $('finish-next').textContent = nx ? `${fresh ? '새로 열린 세계' : '다음 세계'} · 제${worldN + 1}세계 ${nx.name}` : '열 개의 세계를 모두 지났습니다. 새로운 세계가 열립니다'
  $('btn-finish-next').classList.toggle('hide', !nx)
  $('finish').classList.remove('hide')
  addJournal({ at: new Date().toISOString(), sec, lotus: world.lotusCount, credit: journeyCredit(), w: worldN })
  // v20 서버에 여정 저장(끊겨 있으면 기기에 두었다가 다음에)
  sendJourney({ sec, lotus: world.lotusCount, items: { ...world.items.got, ...(world.places.foundNow && !race.on ? { hermit: 1 } : {}) }, w: worldN, char: pickedChar().id, ver: __VER__, quiz: journeyQuiz.slice(0, 4) })
  giftLamp()   // v29 여정마다 지혜의 등불 하나(최대 5)
  daily.did('journey')
}
$('btn-finish-stay').addEventListener('click', () => { $('finish').classList.add('hide'); $('btn-journey').classList.remove('hide') })
$('btn-finish-again').addEventListener('click', () => walkAgain())
$('btn-finish-next').addEventListener('click', async () => {
  if (worldN >= WORLD_N) return
  const next = worldN + 1
  unlockAfter(worldN); setWorld(next); clearCp()
  $('finish').classList.add('hide')
  // v36 다음 세계로 장면을 새로 만들다 실패하면(휴대폰 메모리 등) 그 세계에서 새로 연다
  try { await applyWorld(next) } catch { location.reload(); return }
  if (!world || worldN !== next) { location.reload(); return }
  walkAgain(); zoneCard(0); sound?.chime(); setTimeout(() => bubble(enterLine()), 700)
})
$('btn-journey').addEventListener('click', () => { $('btn-journey').classList.add('hide'); $('finish').classList.remove('hide') })
function syncAsk(p: Phase) {
  const b = $('btn-ask')
  const show = (p === 'asking' || p === 'done') && !gate.sheetOpen
  b.classList.toggle('hide', !show)
  b.textContent = p === 'done' ? (gate.mode === 1 ? '풀이 보기 · 문 안으로' : '풀이 보기 · 여정 마치기') : '물음 다시 보기'
}
$('btn-ask').addEventListener('click', () => { gate.reopen(); syncAsk(gate.phase) })

// ── 설정(소리·화질) ──
$('btn-settings').addEventListener('click', () => { { const w = wakeInfo(); $('wake-now').textContent = (w.ok ? '🔆 ' : '⚠️ ') + w.text }; syncSoundUi(); syncQualityUi(); $('perf-now').textContent = '지금: 측정 중…'; $('settings').classList.remove('hide') })
$('btn-close-settings').addEventListener('click', () => $('settings').classList.add('hide'))
// ── v13 수행 주머니 · 크레딧(지금은 이 기기에만 저장. 서버 연결은 나중에) ──
const journeyCredit = () => world ? world.lotusCount + world.items.credits + (world.places.awarded ? HIDDEN_CREDIT : 0) : 0
const BAG: ItemKind[] = ['golden', 'gem', 'shield', 'wind', 'scroll']
const iconUrl = {} as Record<ItemKind, string>
function openBag() {
  if (!world) return
  const ul = $('bag-list'); ul.innerHTML = ''
  const row = (img: string, name: string, sub: string, has: boolean) => {
    const li = document.createElement('li'); if (!has) li.className = 'none'
    li.innerHTML = `${img}<div><span></span><b></b></div>`
    li.querySelector('span')!.textContent = name; li.querySelector('b')!.textContent = sub; ul.appendChild(li)
  }
  row(`<span class="bag-lotus">${ICON.lotus}</span>`, '작은 연꽃', `${world.lotusCount} / ${world.lotusTotal}송이`, world.lotusCount > 0)
  for (const k of BAG) {
    iconUrl[k] ??= iconCanvas(k).toDataURL()
    const n = world.items.got[k]
    const sub = k === 'shield' ? (n ? `남은 방패 ${world.shields}` : '아직 못 찾음') : k === 'wind' ? (world.boostT > 0 ? `${Math.ceil(world.boostT)}초 남음` : n ? '지나간 바람' : '아직 못 찾음') : n ? `${n}개` : '아직 못 찾음'
    row(`<img src="${iconUrl[k]}" alt="">`, ITEM_INFO[k].name, sub, n > 0)
  }
  $('bag-credit').textContent = `+${journeyCredit()}`
  $('bag-credit-all').textContent = `(남은 크레딧 ${totalCredit()})`
  $('bag').classList.remove('hide')
}
$('lotus-chip').addEventListener('click', openBag)
// v41 이 땅 지도 · v45.4 지도 안에서만 확대·이동, 고르면 확인 카드, 가까운 곳 목록, 작은 지도
function landMapNow() {
  if (!world) return
  const e = world.camera.matrixWorld.elements, P = world.player.group.position
  const me = world.room ? { X: world.room.b.X, Z: world.room.b.Z } : { X: P.x, Z: P.z }
  drawLandMap($('lm-cv') as HTMLCanvasElement, { land: world.land, tr: world.treasures, marks: world.npcs.marks(), me: { ...me, H: Math.atan2(-e[8], e[10]) }, inRoom: world.room?.b.name ?? null, people: together?.mapPeople() ?? [], ara: !!world.ara?.found, roadD: [-8, 140], trail: trailW === worldN ? trail : [], route: world.nav?.on ? world.nav.route : undefined, dest: world.nav?.on ? navDest : null })
  const T = world.treasures
  $('lm-info').textContent = `보물 ${T.count}/${T.total} · 지도 조각 ${T.maps}/3${T.goldOpen ? ` · ★ 황금 보물상자: ${T.gold?.where}` : ''} · 노란 줄이 있는 건물과 회색 바위(동굴)는 들어갈 수 있어요`
}
type Dest = { X: number; Z: number; name: string; ic: string; t: 'place' | 'bld' | 'cave' | 'mark' | 'friend'; live?: () => { X: number; Z: number } | null }
const POI_IC: Record<string, string> = { temple: '🛕', village: '🏘', field: '🌾', pavilion: '⛩', hermit: '🧘', pond: '💧', tower: '🗼', market: '🏮', grove: '🌳', shrine: '🙏' }
function mapDests(): Dest[] {
  if (!world) return []
  const L = world.land, out: Dest[] = []
  // v46.5 곳 가운데가 건물 안이면(암자·누각·사당…) 그 곳의 들어가는 건물 문 앞으로 안내(가운데로 가면 벽 뒤에서 맴돌았다)
  for (const p of L.pois) {
    let at = { X: p.X, Z: p.Z }
    const own = L.blds.filter(b => b.poi === p.id && b.enter).sort((a, b) => Math.hypot(a.X - p.X, a.Z - p.Z) - Math.hypot(b.X - p.X, b.Z - p.Z))[0]
    if (own && !world.canStand(p.X, p.Z)) { const c = Math.cos(-own.rot), sn = Math.sin(-own.rot), lz = own.dp / 2 + 1.6; at = { X: own.X + lz * sn, Z: own.Z + lz * c } }
    out.push({ ...at, name: p.name, ic: POI_IC[p.kind] ?? '📍', t: 'place' })
  }
  for (const b of L.blds) if (b.enter && b.name) {
    const c = Math.cos(-b.rot), sn = Math.sin(-b.rot), lz = b.dp / 2 + 1.6
    out.push({ X: b.X + lz * sn, Z: b.Z + lz * c, name: b.name, ic: b.kind === 'cave' ? '🪨' : '🏯', t: b.kind === 'cave' ? 'cave' : 'bld' })
  }
  if (L.ara) out.push({ X: L.ara.ent.X, Z: L.ara.ent.Z, name: L.ara.name, ic: 'BUN', t: 'place' })
  for (const m of world.npcs.marks()) out.push({ X: m.X, Z: m.Z, name: m.t === '?' ? '찾아 달라는 물건' : m.t === '♪' ? '특별한 손님' : '부탁하는 사람', ic: m.t === '?' ? '🔎' : m.t === '♪' ? '🎵' : '❗', t: 'mark' })
  const T = world.treasures, gd = T.gold
  if (T.goldOpen && gd && !gd.found && !gd.room) out.push({ X: gd.X, Z: gd.Z, name: '황금 보물상자', ic: '🌟', t: 'mark' })
  for (const p of together?.mapPeople() ?? []) {
    const nm = p.name, at = together?.posByName(nm) ?? toWorld(p.d, p.x)
    out.push({ X: at.X, Z: at.Z, name: `${nm}님${p.inr ? ' · 건물 안' : ''}`, ic: p.bond ? '💛' : '🙂', t: 'friend', live: () => together?.posByName(nm) ?? null })
  }
  return out
}
const seenAt = (X: number, Z: number) => { if (trailW !== worldN) return false; for (let i = 0; i < trail.length; i += 2) if (Math.abs(trail[i] - X) < 10 && Math.abs(trail[i + 1] - Z) < 10) return true; return false }
let lmTab = 'all', lmPick: Dest | null = null, lmTimer = 0
function lmShowPick(d: Dest) {
  if (!world) return
  lmPick = d; const me = world.pos(), m = Math.round(Math.hypot(d.X - me.X, d.Z - me.Z))
  $('lmp-name').textContent = d.ic === 'BUN' ? d.name : `${d.ic} ${d.name}`; $('lmp-dist').textContent = ` · ${m}m`
  $('lm-pickcard').classList.remove('hide'); landMapNow()
}
function lmList() {
  if (!world) return
  const me = world.pos(), ul = $('lm-list'); ul.textContent = ''
  const list = mapDests().filter(d => lmTab === 'all' || d.t === lmTab)
    .map(d => ({ d, m: Math.hypot(d.X - me.X, d.Z - me.Z) })).sort((a, b) => a.m - b.m).slice(0, lmTab === 'all' ? 30 : 80)
  if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = lmTab === 'friend' ? '이 세계에 보이는 도반이 없어요' : '없어요'; ul.append(li); return }
  for (const { d, m } of list) {
    const li = document.createElement('li'), i = document.createElement('i'), b = document.createElement('b'), sm = document.createElement('small')
    if (d.ic === 'BUN') { const im = document.createElement('img'); im.src = bunIconUrl(); im.style.cssText = 'width:1.2em;height:1.2em;vertical-align:-0.2em'; i.append(im) } else i.textContent = d.ic
    b.textContent = d.name; sm.textContent = m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`
    li.append(i, b)
    if (d.t !== 'friend' && d.t !== 'mark' && seenAt(d.X, d.Z)) { const s = document.createElement('small'); s.className = 'seen'; s.textContent = '✓ 가 봄'; li.append(s) }
    li.append(sm)
    li.addEventListener('click', () => { mapCenter(d.X, d.Z, Math.max(3, mapZoomLevel())); lmShowPick(d) })
    ul.append(li)
  }
}
function openMap() {
  if (!world) return
  $('lm-title').textContent = `제${worldN}세계 지도`; $('landmap').classList.remove('hide'); $('lm-pickcard').classList.add('hide'); lmPick = null
  const me = world.pos(); mapCenter(me.X, me.Z, Math.max(2, mapZoomLevel()))
  landMapNow(); lmList(); clearInterval(lmTimer); lmTimer = window.setInterval(landMapNow, 1000)
}
const closeMap = () => { $('landmap').classList.add('hide'); clearInterval(lmTimer) }
$('map-chip').addEventListener('click', openMap)
$('minimap').addEventListener('click', openMap)
$('lm-close').addEventListener('click', closeMap)
$('lm-in').addEventListener('click', () => { mapZoom(1.6); landMapNow() })
$('lm-out').addEventListener('click', () => { mapZoom(1 / 1.6); landMapNow() })
$('lm-me').addEventListener('click', () => { if (!world) return; const me = world.pos(); mapCenter(me.X, me.Z, Math.max(3, mapZoomLevel())); landMapNow() })
for (const bt of document.querySelectorAll<HTMLButtonElement>('#lm-tabs button')) bt.addEventListener('click', () => {
  lmTab = bt.dataset.t ?? 'all'; for (const o of document.querySelectorAll('#lm-tabs button')) o.classList.toggle('on', o === bt); lmList()
})
$('lmp-no').addEventListener('click', () => { $('lm-pickcard').classList.add('hide'); lmPick = null })
$('lmp-go').addEventListener('click', () => {
  const d = lmPick; if (!d) return
  closeMap(); $('lm-pickcard').classList.add('hide'); lmPick = null
  const fx = { X: d.X, Z: d.Z }
  startNav(d.name, d.live ? () => d.live!() ?? fx : () => fx, false, d.t === 'friend')
})
// 지도 손가락: 한 손가락 끌기 = 옮기기, 두 손가락 = 확대, 살짝 누르기 = 고르기(바로 가지 않고 확인 카드)
{
  const cv = $('lm-cv') as HTMLCanvasElement, pts = new Map<number, { x: number; y: number }>()
  let down = { x: 0, y: 0, t: 0, moved: 0 }, pinch = 0
  const rel = (ev: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
  cv.addEventListener('pointerdown', ev => { cv.setPointerCapture(ev.pointerId); const p = rel(ev); pts.set(ev.pointerId, p); if (pts.size === 1) down = { ...p, t: performance.now(), moved: 0 }; else { down.moved = 99; const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y) } })
  cv.addEventListener('pointermove', ev => {
    const old = pts.get(ev.pointerId); if (!old) return
    const p = rel(ev); pts.set(ev.pointerId, p)
    if (pts.size === 1) { down.moved += Math.hypot(p.x - old.x, p.y - old.y); if (down.moved > 6) { mapPan(p.x - old.x, p.y - old.y); landMapNow() } }
    else if (pts.size === 2) { const [a, b] = [...pts.values()], dd = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 10) { mapZoom(dd / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); landMapNow() } pinch = dd }
  })
  const up = (ev: PointerEvent) => {
    const had = pts.delete(ev.pointerId); if (!had) return
    if (pts.size || !world || down.moved > 8 || performance.now() - down.t > 600) return
    const at = mapToWorld(down.x, down.y), rad = 28 / mapScale()
    let best: Dest | null = null, bd = Infinity
    for (const d of mapDests()) { const m = Math.hypot(d.X - at.X, d.Z - at.Z); if (m < rad && m < bd) { bd = m; best = d } }
    lmShowPick(best ?? { X: at.X, Z: at.Z, name: '고른 곳', ic: '🚩', t: 'place' })
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', ev => { pts.delete(ev.pointerId) })
  cv.addEventListener('wheel', ev => { ev.preventDefault(); const p = rel(ev as unknown as PointerEvent); mapZoom(ev.deltaY < 0 ? 1.25 : 0.8, p.x, p.y); landMapNow() }, { passive: false })
}
// iOS 사파리: 두 손가락 확대가 화면 전체를 키우지 않게
for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, ev => ev.preventDefault(), { passive: false } as AddEventListenerOptions)
// 작은 지도: 플레이 중 왼쪽 위, 내가 보는 쪽이 위, 목적지 방향과 남은 거리
let wrongT = 0, wrongSaid = 0
setInterval(() => {
  const mm = $('minimap'), w = world
  const show = !!w && !!w.land?.n && !w.room && $('landmap').classList.contains('hide') && gate.phase === 'idle' && !learn.busy
  mm.classList.toggle('hide', !show); if (!show || !w) return
  const e = w.camera.matrixWorld.elements, me = w.pos(), H = Math.atan2(-e[8], e[10])
  const on = !!w.nav?.on && !!navDest
  drawMiniMap($('mm-cv') as HTMLCanvasElement, w.land, { X: me.X, Z: me.Z, H }, on ? w.nav!.route : null, on ? navDest : null, [-8, w.stage === 1 ? 140 : 212])
  $('mm-dist').textContent = on && navDest ? `🚩 ${Math.round(w.nav!.left || Math.hypot(navDest.X - me.X, navDest.Z - me.Z))}m` : ''
  // v45.7 네비게이션처럼: 길을 따라 6m 앞이 내가 보는 쪽에서 어디인지 → 바른 길 / 왼쪽·오른쪽 / 반대로
  let st = ''
  const ah = on && !w.nav!.near ? w.nav!.ahead(6) : null
  if (ah && Math.hypot(ah.X - me.X, ah.Z - me.Z) > 1.2) {
    const want = Math.atan2(ah.X - me.X, -(ah.Z - me.Z)), rel = Math.atan2(Math.sin(want - H), Math.cos(want - H)), deg = rel * 180 / Math.PI
    st = Math.abs(deg) < 35 ? 'ok' : Math.abs(deg) > 115 ? 'back' : deg < 0 ? 'left' : 'right'
  }
  mm.dataset.turn = st
  $('mm-turn').textContent = st === 'ok' ? '✓ 바른 길' : st === 'back' ? '↩ 반대로 가요 · 뒤로 돌아요' : st === 'left' ? '⬅ 왼쪽으로' : st === 'right' ? '오른쪽으로 ➡' : ''
  // 반대로 1.5초 넘게 걸으면 크게 한 번 알려 준다
  if (st === 'back' && w.walking) { wrongT += 0.25; if (wrongT > 1.5 && performance.now() - wrongSaid > 8000) { wrongSaid = performance.now(); bubble('↩ 반대 방향이에요 · 조이스틱을 아래로 당기면 뒤로 돌아요', 2600) } } else wrongT = 0
}, 250)
// v41 보물 칩: 가장 가까운 보물이 어느 쪽에 있는지 알려 준다(소리 나침반 대신 글로)
$('tr-chip').addEventListener('click', () => {
  if (!world) return
  const T = world.treasures, P = world.player.group.position, party = together?.party(30) ?? { i: 0, n: 1, names: [] as string[] }
  const n = T.nearest(P, world.room?.b ?? null, party) ?? T.nearest(P, world.room?.b ?? null)
  if (!n) { toast(world.room ? '이 방의 보물은 다 찾았어요 · 밖에도 더 있어요' : `이 세계 보물 ${T.count}/${T.total} · ${T.count >= T.total ? '모두 찾았어요!' : '건물 안도 살펴보세요'}`, 3200); return }
  const e = world.camera.matrixWorld.elements, H = Math.atan2(-e[8], e[10]), A = Math.atan2(n.t.X - P.x, -(n.t.Z - P.z))
  const r = Math.atan2(Math.sin(A - H), Math.cos(A - H)), deg = r * 180 / Math.PI
  const dir = Math.abs(deg) < 30 ? '앞쪽' : Math.abs(deg) > 150 ? '뒤쪽' : deg > 0 ? (deg < 80 ? '오른쪽 앞' : '오른쪽') : (deg > -80 ? '왼쪽 앞' : '왼쪽')
  if (party.n > 1) toast(`함께 찾기 ${party.n}명 · 내 쪽지: ${dir} ${Math.round(n.d)}m (${n.t.where}) · 친구들은 다른 보물 쪽지를 받았어요`, 4200)
  else toast(`보물 ${T.count}/${T.total} · 가장 가까운 보물은 ${dir} ${Math.round(n.d)}m (${n.t.where})`, 3600)
})
$('btn-close-bag').addEventListener('click', () => $('bag').classList.add('hide'))
let scrollN = 0
function openScroll() { $('scroll-text').textContent = TEACHINGS[scrollN++ % TEACHINGS.length]; $('scroll').classList.remove('hide'); voice.say($('scroll-text').textContent!, false, 'n') }
$('btn-scroll-close').addEventListener('click', () => $('scroll').classList.add('hide'))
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
// v47.19 화면 끌어 돌리는 방향: 기본 = 사진·거리보기처럼 풍경을 손으로 잡아 끈다(오른쪽으로 끌면 왼쪽이 보임), 'game' = 게임처럼
function dragDir(): 'photo' | 'game' { try { return localStorage.getItem('gow.dragdir') === 'game' ? 'game' : 'photo' } catch { return 'photo' } }
function dragSign() { return dragDir() === 'game' ? 1 : -1 }
function syncDragUi() { for (const b of document.querySelectorAll<HTMLButtonElement>('#pick-drag button')) b.classList.toggle('on', b.dataset.v === dragDir()) }
for (const b of document.querySelectorAll<HTMLButtonElement>('#pick-drag button')) b.addEventListener('click', () => {
  try { localStorage.setItem('gow.dragdir', b.dataset.v!) } catch { /* */ }
  syncDragUi()
})
syncDragUi()
// v45 몸 돌리는 빠르기
function syncTurnUi() { for (const b of document.querySelectorAll<HTMLButtonElement>('#pick-turn button')) b.classList.toggle('on', Math.abs(+b.dataset.v! - turnMul) < 0.01) }
for (const b of document.querySelectorAll<HTMLButtonElement>('#pick-turn button')) b.addEventListener('click', () => {
  turnMul = +b.dataset.v!; try { localStorage.setItem('gow.turn', String(turnMul)) } catch { /* */ }
  if (world) world.turnMul = turnMul
  syncTurnUi()
})
syncTurnUi()
// v42 자동 걷기 단추(설정에서 켜면 왼쪽 조이스틱 위에 생긴다)
const AKEY = 'gow.autowalk'
function syncAutoUi() { const on = localStorage.getItem(AKEY) !== '0'; $('btn-auto').classList.toggle('hide', !on); if (!on) setAuto(false) }
$<HTMLInputElement>('opt-autowalk').checked = localStorage.getItem(AKEY) !== '0'
$<HTMLInputElement>('opt-autowalk').addEventListener('change', e => {
  try { localStorage.setItem(AKEY, (e.target as HTMLInputElement).checked ? '1' : '0') } catch { /* */ }
  syncAutoUi()
})
syncAutoUi()
// v34 다시 열어도 걷던 자리·세계에서 이어 간다(전에는 제1세계 처음으로 돌아갔다)
$('btn-reload').addEventListener('click', () => { saveCp(); location.reload() })
setMicReload(() => { saveCp(); location.reload() })   // v45.4 마이크 허락을 바꾼 뒤 새로고침(걷던 자리 그대로)
// v31 설정: 시간·계절(자동 = 한국 시각·날짜를 따름)
function syncSkyUi() {
  const t = todSetting(), se = seasonSetting()
  document.querySelectorAll<HTMLButtonElement>('#pick-tod button').forEach(b => b.classList.toggle('on', b.dataset.v === t))
  document.querySelectorAll<HTMLButtonElement>('#pick-season button').forEach(b => b.classList.toggle('on', b.dataset.v === se))
}
document.querySelectorAll<HTMLButtonElement>('#pick-tod button').forEach(b => b.addEventListener('click', () => { setTod(b.dataset.v as Tod | 'auto'); syncSkyUi(); applySkyNow() }))
document.querySelectorAll<HTMLButtonElement>('#pick-season button').forEach(b => b.addEventListener('click', () => { setSeason(b.dataset.v as Season | 'auto'); syncSkyUi(); applySkyNow() }))
function applySkyNow() { syncSky(); skyKey = skyLabel(worldN); $('title-world').textContent = `제${worldN}세계 · ${WORLDS[worldN - 1].name} · ${skyKey}` }
syncSkyUi()

// v15 첫 화면 메뉴(세계지도·수행일지·보관함·설정 등)
const pickedChar = setupCharPick($('char-pick'))
const openJournal = setupHome({ start: () => $('btn-start').click(), settings: () => $('btn-settings').click(), credits: totalCredit, pick: n => { setWorld(n); return applyWorld(n) }, race: () => race.openEntry(),
  onJournal: () => fillLearnList($('learn-list'), $('learn-count'), tid => { $('journal').classList.add('hide'); learn.replayLesson(tid) }) })
learn.onJournal = openJournal
learn.onMeet = name => addMonk(worldN, name)
// v31 지혜의 도서관 · 틀렸던 물음 다시 공부
const lib = setupLibrary(voice, k => daily.did(k))
$('btn-library').addEventListener('click', lib.openLibrary)
$('btn-j-library').addEventListener('click', () => { $('journal').classList.add('hide'); lib.openLibrary() })
$('btn-j-review').addEventListener('click', () => { $('journal').classList.add('hide'); lib.openReview() })
applyWorld(currentWorld())
// v30 경기방 링크(?race=번호)로 들어왔으면 지혜 경주 창을 연다 · 하던 경주가 있으면 돌아가기 버튼
{
  const rc = new URLSearchParams(location.search).get('race')
  if (rc && /^[A-Za-z0-9]{5}$/.test(rc)) race.openEntry(rc.toUpperCase())
  else if (race.resumable()) { $('btn-race').classList.add('glow'); $('title-note').textContent = '하던 지혜 경주가 있습니다 · 「지혜 경주」를 눌러 돌아가세요' }
}

// ── v20 서버 연결: 회원 표시 · 밀린 기록 보내기 ──
onMe(m => {
  const el = $('member-line')
  el.classList.toggle('hide', !m)
  if (m) el.textContent = m.member ? `${m.nickname ? m.nickname + ' 님 · ' : ''}원브레인월드 회원 · 불사의 문 크레딧 ${totalCredit()}` : `손님으로 걷는 중 · 불사의 문 크레딧 ${totalCredit()}`
  // v32 크레딧 연동: 원브레인월드로 보낼 크레딧(연동을 켜기 전까지는 「준비 중」)
  const jw = $('j-world'); jw.classList.toggle('hide', !m?.member)
  if (m?.member) jw.textContent = `지금까지 번 불사의 문 크레딧 ${m.worldPending ?? 0} · 원브레인월드(트레이닝센터) 크레딧과는 아직 따로예요. 협의 후 연동됩니다`
  // v34 다른 기기·브라우저에서 연 세계도 이어서(첫 화면이면 가장 앞선 세계로 옮겨 둔다)
  if (m && raiseOpen(m.worldOpen) && !race.on && !hiddenSeedGet()) {
    const n = openCount()
    if (!world) { setWorld(n); void applyWorld(n) }
    // v36 회원 확인이 늦게 와서 이미 제1세계 들머리를 걷기 시작했으면, 막 출발한 때에 한해 열린 세계로 옮긴다
    else if (world.stage === 1 && world.d < 12 && worldN < n && !world.arrived) {
      setWorld(n); clearCp()
      void applyWorld(n).then(() => { if (!world) return; walkAgain(); zoneCard(0); toast(`지난번에 연 제${n}세계에서 이어 걷습니다`, 3200) })
    }
  }
})
void initNet().then(async err => {
  if (serverOn) void loadBonds()
  void lanesUi?.joinPending()
  // v29 관리자가 승인·뺀 문제 반영(서버가 있을 때)
  const rv = await fetchReview(); if (rv) applyReview(rv)
  if (err) toast(err === 'ticket_expired' ? '입장권 시간이 지났습니다. 트레이닝센터에서 다시 들어와 주세요' : '회원 확인을 못 했습니다. 손님으로 걷고, 기록은 이 기기에 둡니다', 3600)
})

