// v32 오늘의 수행: 한국 날짜마다 세 가지(혼자 할 수 있는 둘 + 하나). 하나 마칠 때마다 정원의 꽃 한 송이, 셋 다 마치면 크레딧 2(하루 한 번)
//  · 매일 오지 않았다고 잃는 것은 없다(연속 기록을 깎지 않고 「마친 날 수」만 센다)
//  · 함께해야 하는 수행이 나왔는데 길에 아무도 없으면 하루 한 번 다른 수행으로 바꿀 수 있다
import { dayKey } from './learnlog'
import { serverOn, api } from './net'
import { give } from './garden'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export interface Mission { id: string; text: string; need: number; solo: boolean }
export const MISSIONS: Mission[] = [
  { id: 'journey', text: '여정 하나 마치기', need: 1, solo: true },
  { id: 'lotus', text: '작은 연꽃 다섯 송이 줍기', need: 5, solo: true },
  { id: 'learn', text: '스님의 가르침 하나 듣기', need: 1, solo: true },
  { id: 'library', text: '지혜의 도서관에서 가르침 하나 읽기', need: 1, solo: true },
  { id: 'review', text: '틀렸던 물음 하나 다시 풀기', need: 1, solo: true },
  { id: 'sit', text: '잠시 앉아 30초 숨 고르기', need: 1, solo: true },
  { id: 'garden', text: '나만의 정원에 하나 심기', need: 1, solo: true },
  { id: 'record', text: '기록 경주 한 번 달리기', need: 1, solo: true },
  { id: 'greet', text: '길벗과 서로 합장하기', need: 1, solo: false },
  { id: 'walk', text: '길벗과 함께 걷기(동행)', need: 1, solo: false },
  { id: 'bond', text: '새 인연 맺기', need: 1, solo: false },
  { id: 'gift', text: '인연에게 꽃 선물하기', need: 1, solo: false },
]
const KEY = 'gow.daily', DONE_DAYS = 'gow.daily.days'
interface DayState { day: string; ids: string[]; prog: Record<string, number>; swapped: boolean; paid: boolean }

function rng(s: number) { let a = s >>> 0 || 1; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 } }
function shuffle<T>(l: T[], r: () => number) { const o = l.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]] } return o }
function pickFor(day: string, skip: string[] = []): string[] {
  const r = rng([...day].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7))
  const solo = shuffle(MISSIONS.filter(m => m.solo && !skip.includes(m.id)), r)
  const any = shuffle(MISSIONS.filter(m => !skip.includes(m.id)), r)
  const out = solo.slice(0, 2).map(m => m.id)
  for (const m of any) if (!out.includes(m.id)) { out.push(m.id); break }
  return out
}
function load(): DayState {
  const day = dayKey()
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null') as DayState | null; if (s && s.day === day) return s } catch { /* */ }
  return { day, ids: pickFor(day), prog: {}, swapped: false, paid: false }
}
const save = (s: DayState) => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* */ } }
export const doneDays = () => +(localStorage.getItem(DONE_DAYS) || 0)

export function setupDaily(o: { toast: (t: string, ms?: number) => void; chime: () => void; addCredit: (n: number) => void }) {
  let s = load()
  const mis = (id: string) => MISSIONS.find(m => m.id === id)!
  const isDone = (id: string) => (s.prog[id] ?? 0) >= mis(id).need
  const count = () => s.ids.filter(isDone).length
  function paintCard() {
    const n = count()
    $('daily-card').innerHTML = `<b>오늘의 수행</b><span>${n} / 3</span>${n === 3 ? '<em>마침</em>' : ''}`
    $('daily-card').classList.toggle('done', n === 3)
  }
  function paint() {
    if (s.day !== dayKey()) s = load()
    const ul = $('daily-list'); ul.innerHTML = ''
    for (const id of s.ids) {
      const m = mis(id), p = Math.min(m.need, s.prog[id] ?? 0)
      const li = document.createElement('li'); li.className = p >= m.need ? 'done' : ''
      li.innerHTML = '<i></i><span></span><b></b>'
      li.querySelector('span')!.textContent = m.text + (m.solo ? '' : ' · 함께')
      li.querySelector('b')!.textContent = m.need > 1 ? `${p}/${m.need}` : p >= m.need ? '마침' : ''
      ul.appendChild(li)
    }
    const n = count()
    $('daily-note').textContent = n === 3 ? `오늘의 수행을 모두 마쳤습니다 · 크레딧 +2${s.paid ? '' : '(보내는 중)'}` : '하나 마칠 때마다 정원에 심을 꽃 한 송이 · 셋 다 마치면 크레딧 2'
    $('daily-days').textContent = `지금까지 마친 날 ${doneDays()}일 · 쉬어 가도 잃는 것은 없습니다`
    const canSwap = !s.swapped && s.ids.some(id => !mis(id).solo && !isDone(id))
    $('btn-daily-swap').classList.toggle('hide', !canSwap)
    paintCard()
  }
  async function payout() {
    if (s.paid) return
    if (!serverOn) { o.addCredit(2); s.paid = true; save(s); return }
    const r = await api('POST', '/daily', { day: s.day, done: s.ids })
    if (r?.ok) { s.paid = true; save(s); paint() }
  }
  /** 수행 하나를 했을 때(여러 곳에서 부름) */
  function did(id: string, n = 1) {
    if (s.day !== dayKey()) s = load()
    if (!s.ids.includes(id) || isDone(id)) return
    s.prog[id] = (s.prog[id] ?? 0) + n
    if (isDone(id)) {
      give('flower'); o.chime()
      const c = count()
      o.toast(c === 3 ? '오늘의 수행을 모두 마쳤습니다 · 꽃 한 송이 · 크레딧 +2' : `오늘의 수행 「${mis(id).text}」 마침 · 정원의 꽃 한 송이 (${c}/3)`, 3200)
      if (c === 3) { localStorage.setItem(DONE_DAYS, String(doneDays() + 1)); save(s); void payout() }
    }
    save(s); paintCard()
  }
  $('daily-card').addEventListener('click', () => { paint(); $('daily').classList.remove('hide') })
  $('btn-close-daily').addEventListener('click', () => $('daily').classList.add('hide'))
  $('btn-daily-swap').addEventListener('click', () => {
    const id = s.ids.find(x => !mis(x).solo && !isDone(x)); if (!id) return
    const nx = pickFor(s.day + 'x', s.ids).find(x => mis(x).solo)
    if (!nx) return
    s.ids = s.ids.map(x => x === id ? nx : x); s.swapped = true; save(s); paint()
    o.toast('함께하는 수행 대신 혼자 할 수 있는 수행으로 바꿨습니다', 2400)
  })
  // 날이 바뀌면 새 수행
  setInterval(() => { if (s.day !== dayKey()) { s = load(); paintCard() } }, 60000)
  paintCard()
  if (count() === 3 && !s.paid) void payout()
  return { did, open: () => { paint(); $('daily').classList.remove('hide') }, get state() { return s } }
}
