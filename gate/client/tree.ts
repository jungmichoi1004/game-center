// v32 인연의 나무(원본 지시서 §43): 새 인연 = 잎 하나, 함께 공부 = 작은 꽃, 함께 걷고·명상하고·돕고·선물하면 나무가 자란다
//  · 인연 목록: 만난 날 · 함께 걸은 시간 · 함께 공부한 가르침 · 함께 명상 · 선물 주고받음
//  · 인연 풀기 · 차단 · 차단 풀기. 「길 위에 있음 보이기」는 서로 켰을 때만 보인다(기본 끔)
import { loadBonds, endBond, block, unblock, setShare, setAlias, myAlias, treeOf, STAGE_NAME, localMode, onBonds, type Bond, type BondsView } from './bonds'
import { teachingById } from './learnlog'
import { WORLDS } from './worlds'
import { getMe } from './net'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

/** 씨앗 고정 난수(같은 인연이면 잎 자리가 늘 같게) */
function rnd(seed: number) { let a = seed >>> 0 || 1; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 } }

export function treeSvg(bonds: Bond[]) {
  const t = treeOf(bonds)
  const W = 320, H = 300, gx = W / 2, gy = H - 34
  const s = [0.25, 0.45, 0.62, 0.76, 0.88, 1][t.stage]
  const trunkH = 40 + 150 * s, trunkW = 6 + 16 * s
  let out = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="인연의 나무 · ${STAGE_NAME[t.stage]} · 잎 ${t.leaves} · 꽃 ${t.flowers}">`
  out += `<defs><radialGradient id="tglow" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#fff6d8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
    <linearGradient id="tbark" x1="0" x2="1"><stop offset="0" stop-color="#6b4a2c"/><stop offset=".5" stop-color="#8a6440"/><stop offset="1" stop-color="#5a3c22"/></linearGradient></defs>`
  out += `<ellipse cx="${gx}" cy="${gy - trunkH * 0.6}" rx="${70 + 80 * s}" ry="${60 + 70 * s}" fill="url(#tglow)"/>`
  // 언덕
  out += `<path d="M 0 ${gy + 6} Q ${gx} ${gy - 22} ${W} ${gy + 6} L ${W} ${H} L 0 ${H} Z" fill="#a9b98a"/><path d="M 0 ${gy + 14} Q ${gx} ${gy - 6} ${W} ${gy + 14} L ${W} ${H} L 0 ${H} Z" fill="#94a875"/>`
  if (t.stage === 0) {
    out += `<ellipse cx="${gx}" cy="${gy - 4}" rx="9" ry="6" fill="#7a5a36"/><text x="${gx}" y="${gy - 30}" text-anchor="middle" font-size="13" fill="#5b4630">첫 인연을 맺으면 싹이 돋습니다</text></svg>`
    return out
  }
  // 줄기 · 가지
  out += `<path d="M ${gx - trunkW} ${gy} C ${gx - trunkW * 0.6} ${gy - trunkH * 0.5}, ${gx - trunkW * 0.3} ${gy - trunkH * 0.8}, ${gx} ${gy - trunkH} C ${gx + trunkW * 0.3} ${gy - trunkH * 0.8}, ${gx + trunkW * 0.6} ${gy - trunkH * 0.5}, ${gx + trunkW} ${gy} Z" fill="url(#tbark)"/>`
  const branches: { x1: number; y1: number; x2: number; y2: number }[] = []
  const nb = 2 + t.stage * 2
  for (let i = 0; i < nb; i++) {
    const side = i % 2 ? 1 : -1, k = (i + 1) / (nb + 1)
    const y1 = gy - trunkH * (0.35 + 0.6 * k), len = (40 + 70 * s) * (1 - k * 0.45)
    const x2 = gx + side * len, y2 = y1 - len * (0.35 + 0.25 * k)
    branches.push({ x1: gx, y1, x2, y2 })
    out += `<path d="M ${gx} ${y1} Q ${gx + side * len * 0.5} ${y1 - len * 0.05} ${x2} ${y2}" stroke="#6b4a2c" stroke-width="${Math.max(2, trunkW * 0.45 * (1 - k * 0.5))}" fill="none" stroke-linecap="round"/>`
  }
  // 잎(인연마다 하나) · 꽃(함께 공부한 가르침마다)
  const leafSpots = (n: number, seed: number) => {
    const r = rnd(seed), pts: { x: number; y: number; a: number }[] = []
    for (let i = 0; i < n; i++) {
      const b = branches[i % branches.length], f = 0.45 + r() * 0.55
      pts.push({ x: b.x1 + (b.x2 - b.x1) * f + (r() - 0.5) * 22, y: b.y1 + (b.y2 - b.y1) * f + (r() - 0.5) * 18 - 4, a: (r() - 0.5) * 120 })
    }
    return pts
  }
  // 바탕 잎 무리(자람 정도)
  const crown = leafSpots(10 + t.stage * 14, 11)
  for (const p of crown) out += `<ellipse cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="9" ry="5" transform="rotate(${p.a.toFixed(0)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})" fill="#8fb36d" opacity=".55"/>`
  bonds.forEach((b, i) => {
    const p = leafSpots(i + 1, 97)[i]
    const fresh = Date.now() - b.since < 3 * 86400e3
    out += `<g class="leaf" data-i="${i}"><ellipse cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" rx="11" ry="6" transform="rotate(${p.a.toFixed(0)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})" fill="${fresh ? '#a6d96a' : '#4f8f3a'}" stroke="#2f5a22" stroke-width=".8"/></g>`
  })
  const fl = leafSpots(Math.min(60, t.flowers), 51)
  for (const p of fl) {
    let petals = ''
    for (let k = 0; k < 5; k++) { const a = k * 72 * Math.PI / 180; petals += `<circle cx="${(p.x + Math.cos(a) * 3.2).toFixed(1)}" cy="${(p.y + Math.sin(a) * 3.2).toFixed(1)}" r="2.6" fill="#f7c6d4"/>` }
    out += `<g>${petals}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.6" fill="#e5b44a"/></g>`
  }
  return out + '</svg>'
}

const dayKo = (t: number) => { const d = new Date(t); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일` }
const minKo = (s: number) => s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.round(s % 3600 / 60)}분` : `${Math.round(s / 60)}분`

export function setupTree(o: { toast: (t: string, ms?: number) => void; garden: { visitBond: (b: Bond) => void; giftTo: (b: Bond) => Promise<boolean> } }) {
  let v: BondsView | null = null
  const paint = () => {
    if (!v) return
    const t = treeOf(v.bonds)
    $('tree-svg').innerHTML = treeSvg(v.bonds)
    $('tree-sum').innerHTML = `<li><b>${t.leaves}</b><span>인연(잎)</span></li><li><b>${t.flowers}</b><span>함께 배움(꽃)</span></li><li><b>${STAGE_NAME[t.stage]}</b><span>나무</span></li>`
    $<HTMLInputElement>('opt-share').checked = v.share
    const member = !!getMe()?.member
    $('tree-alias-row').classList.toggle('hide', member)
    $<HTMLInputElement>('tree-alias').value = myAlias()
    $('tree-note').textContent = localMode() ? '미리보기 주소: 서버가 없어 미리보기 길벗과의 인연만 이 기기에 적습니다. 실제 인연은 배포 뒤 서버에 보관됩니다.'
      : member ? '원브레인월드 회원 계정에 보관됩니다.' : '손님 기록은 이 기기에 묶여 있습니다. 트레이닝센터에서 회원으로 들어오면 인연이 회원 계정으로 옮겨집니다.'
    const ul = $('bond-list'); ul.innerHTML = ''
    if (!v.bonds.length) ul.innerHTML = '<li class="empty">아직 맺은 인연이 없습니다. 길에서 만난 수행자의 이름표를 눌러 인연을 청해 보세요.</li>'
    for (const b of v.bonds) {
      const li = document.createElement('li')
      li.innerHTML = `<div class="bhead"><b></b><span class="bon"></span><small></small></div><p class="bstat"></p><p class="btids"></p>
        <div class="bbtns"><button class="ghost" data-a="visit">정원 들르기</button><button class="ghost" data-a="gift">꽃 선물</button><button class="ghost" data-a="end">인연 풀기</button><button class="ghost warn" data-a="block">차단</button></div>`
      li.querySelector('b')!.textContent = b.name
      li.querySelector('.bon')!.textContent = b.online != null ? `지금 길 위 · ${b.online ? `제${b.online}세계 ${WORLDS[b.online - 1]?.name ?? ''}` : '숨은 세계'}` : ''
      li.querySelector('small')!.textContent = `${dayKo(b.since)} 만남`
      li.querySelector('.bstat')!.textContent = `함께 걸음 ${minKo(b.walkS)} · 함께 공부 ${b.learns} · 함께 명상 ${b.meditates} · 서로 도움 ${b.helps} · 선물 보냄 ${b.giftsOut} / 받음 ${b.giftsIn}`
      li.querySelector('.btids')!.textContent = b.tids.length ? `함께 배운 가르침: ${b.tids.map(id => teachingById(id)?.title ?? id).join(', ')}` : ''
      li.querySelector('[data-a="visit"]')!.addEventListener('click', () => { $('tree').classList.add('hide'); o.garden.visitBond(b) })
      li.querySelector('[data-a="gift"]')!.addEventListener('click', async () => { if (await o.garden.giftTo(b)) void refresh() })
      const endB = li.querySelector<HTMLButtonElement>('[data-a="end"]')!, blkB = li.querySelector<HTMLButtonElement>('[data-a="block"]')!
      endB.addEventListener('click', async () => {
        if (!endB.dataset.sure) { endB.dataset.sure = '1'; endB.textContent = '정말 풀기'; return }
        await endBond(b.id); o.toast(`${b.name}과의 인연을 풀었습니다`, 2200); void refresh()
      })
      blkB.addEventListener('click', async () => {
        if (!blkB.dataset.sure) { blkB.dataset.sure = '1'; blkB.textContent = '정말 차단'; return }
        await block({ bond: b.id, name: b.name }); o.toast(`${b.name}을 차단했습니다 · 서로 보이지 않습니다`, 2600); void refresh()
      })
      ul.appendChild(li)
    }
    const bl = $('block-list'); bl.innerHTML = ''
    $('block-wrap').classList.toggle('hide', !v.blocked.length)
    for (const b of v.blocked) {
      const li = document.createElement('li'); li.innerHTML = '<span></span><button class="ghost">차단 풀기</button>'
      li.querySelector('span')!.textContent = b.name
      li.querySelector('button')!.addEventListener('click', async () => { await unblock(b.id); void refresh() })
      bl.appendChild(li)
    }
  }
  async function refresh() { v = await loadBonds(); paint() }
  async function open() { $('tree').classList.remove('hide'); await refresh() }
  $('btn-close-tree').addEventListener('click', () => $('tree').classList.add('hide'))
  $<HTMLInputElement>('opt-share').addEventListener('change', e => void setShare((e.target as HTMLInputElement).checked))
  $<HTMLInputElement>('tree-alias').addEventListener('change', e => { void setAlias((e.target as HTMLInputElement).value); o.toast('이름을 정했습니다 · 인연 목록과 이름표에 보입니다', 2200) })
  onBonds(() => { if (!$('tree').classList.contains('hide')) void refresh() })
  return { open }
}
