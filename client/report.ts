import type { TrainingReport } from '../src/server/report'
import type { GameInfo } from '../src/portal/games'
import { esc } from './avatar'

function duration(ms: number) {
  const s = Math.floor(ms / 1000)
  if (s < 60) return ms && !s ? '1초 미만' : s + '초'
  const minutes = Math.floor(s / 60)
  return minutes < 60 ? minutes + '분' + (s%60 ? ' '+s%60+'초' : '') : Math.floor(minutes / 60) + '시간 ' + minutes % 60 + '분'
}
const fmt = (n: number) => n.toLocaleString('ko-KR')
const date = (iso: string) => iso.slice(5).replace('-', '/')

export function renderReport(root: HTMLElement, report: TrainingReport, games: GameInfo[], name: (id:string)=>string, area: (id:string)=>string,
  world:boolean, icon:(id:string,uid:string)=>string, sums:Record<string,{line:string;pct:number}>) {
  let confirmed: {training:string|null;day:string;paid:number}[] | undefined
  let selected = 1
  const {days, earnings, today, week, month, recent, streak} = report
  const count = (id: string) => days.reduce((n,d) => n + (d.day >= recent && d.training === id ? d.plays : 0), 0)
  const ordered = [...games].sort((a,b) => count(a.id) - count(b.id))
  const goal = ordered.map(g=>report.goals?.find(item=>item.training===g.id)).find(Boolean)
  const next = games.find(g=>g.id===goal?.training) || ordered[0]
  const stage = goal?.training==='hidden' ? Math.ceil(goal.stage/2)+'-'+(goal.stage%2?1:2) : goal?.stage
  const rec = `<div class="habit recommend">
    <div class="goal-info"><div><b>${goal?'다음 보상 도전':'오늘의 추천'}</b>
      <h4>${esc(name(next.id))} ${goal?stage+'단계':''}</h4>
      ${goal?`첫 통과 보상 <b>+${goal.amount} C</b><p>하루 지급 한도에 따라 달라질 수 있어요.</p>`:'최근 7일간 적게 한 훈련이에요.'}
    </div>${icon(next.id,'goal')}</div>
    <a href="${next.path}${goal?'#stage-'+goal.stage:''}">훈련 시작하기 →</a></div>`
  root.innerHTML = `
    <h3 class="sub-h">나의 훈련 습관</h3>
    <div class="habit">
      <div class="period">${['오늘','이번 주','이번 달'].map((label,i) =>
        `<button type="button" aria-pressed="${i===1}">${label}</button>`).join('')}</div>
      <div id="habit-summary" aria-live="polite"></div>
    </div>
    ${rec}
    <div id="habit-list"></div>
    <div class="habit">
      <label for="habit-select">훈련별 일일 최고점</label>
      <select id="habit-select">${[...ordered].reverse().map(g => `<option value="${g.id}">${esc(name(g.id))}</option>`).join('')}</select>
      <div id="habit-chart" aria-live="polite"></div>
    </div>
    `
  const select = root.querySelector('select')!
  const controls = root.querySelectorAll<HTMLButtonElement>('.period button')
  let start = week
  function chart() {
    const rows = days.filter(d => d.training === select.value && d.day >= start)
    const best = Math.max(0,...rows.map(r => r.best))
    const target = root.querySelector('#habit-chart')!
    if (!rows.length) {
      target.innerHTML = '<p>이 기간에 완료한 기록이 없어요.</p>'
      return
    }
    const bars: string[] = []
    const points: string[] = []
    const labels: string[] = []
    const length = Math.round((Date.parse(today)-Date.parse(start))/86400000)+1
    for (let t = Date.parse(start); t <= Date.parse(today); t += 86400000) {
      const day = new Date(t).toISOString().slice(0,10)
      const value = rows.find(r => r.day === day)?.best
      const label = date(day) + ' ' + (value == null ? '기록 없음' : fmt(value) + '점')
      if(value!=null) {
        const x = Math.round(32+bars.length*256/Math.max(1,length-1))
        const y = Math.round(102-75*value/(best||1))
        points.push(x+','+y)
        labels.push(`<circle cx="${x}" cy="${y}" r="5"/>`+
          (rows.length<=3 || (value===best && !labels.some(l=>l.includes('<text'))) ?
           `<text x="${x}" y="${y-12}" text-anchor="middle" font-size="16" fill="currentColor">${fmt(value)}</text>` : ''))
      }
      bars.push(`<span role="img" title="${label}" aria-label="${label}" style="height:${value == null ? 0 : Math.max(4,100*value/(best||1))}%"></span>`)
    }
    const plot = length>1 && length<=7 ? `<svg width="100%" viewBox="0 0 320 116" role="img" aria-label="일일 최고점 추이" fill="#71e6c2">
      <path d="M12 27H308M12 65H308M12 102H308" stroke="#ffffff33" stroke-dasharray="4 4"/>
      <polyline points="${points.join(' ')}" fill="none" stroke="#71e6c2" stroke-width="3"/>${labels.join('')}</svg>`
      : `<div class="habit-bars">${bars.join('')}</div>`
    target.innerHTML = `<p>기간 최고 <b>${fmt(best)}점</b></p>${plot}
      <div class="habit-axis">${date(start)}${start===today?'':'<span>'+date(today)+'</span>'}</div>
      <details><summary>날짜별 점수 보기</summary>${rows.sort((a,b)=>b.day.localeCompare(a.day)).map(d=>
        `<p>${date(d.day)} · ${fmt(d.best)}점 · ${d.plays}회</p>`).join('')}</details>`
  }
  function show(index: number) {
    selected=index
    start = [today,week,month][index]
    controls.forEach((button,i) => button.setAttribute('aria-pressed', String(i===index)))
    const rows = days.filter(d => d.day >= start)
    const plays = rows.reduce((n,d)=>n+d.plays,0)
    const measured = rows.reduce((n,d)=>n+d.measured,0)
    const time = rows.reduce((n,d)=>n+d.ms,0)
    const money = world ? (confirmed || []).map(r=>({...r,amount:r.paid})) : earnings
    const credits = (id: string | null) => money.reduce((n,e)=>n+(e.day>=start && e.training===id ? e.amount : 0),0)
    const total = money.reduce((n,e)=>n+(e.day>=start ? e.amount : 0),0)
    const items = games.map(g => {
      const records = rows.filter(d=>d.training===g.id)
      const n = records.reduce((v,d)=>v+d.plays,0)
      const ms = records.reduce((v,d)=>v+d.ms,0)
      const timed = records.reduce((v,d)=>v+d.measured,0)
      return {g,n,ms,timed,amount:credits(g.id)}
    }).sort((a,b)=>b.n-a.n || b.amount-a.amount)
    if (plays && !items.some(item=>item.n && item.g.id===select.value)) select.value = items[0].g.id
    const breakdown = items.map(({g,n,ms,timed,amount},i) => {
      const earned = amount ? '+'+fmt(amount)+' C' : n ? '완료 ✓' : '시작하기'
      const status = world && !confirmed ? '기록 보기' : earned
      return `<a class="rec habit-item" href="${g.path}${n||amount?'#records':''}">
        ${icon(g.id,'personal'+i)}<div class="rec-t"><b>${esc(name(g.id))}</b>
        <span>${n ? fmt(n)+'회 · '+(timed ? duration(ms) : '시간 미측정')+' · ' : ''}${esc(area(g.id))}</span>
        <span>${esc(sums[g.id]?.line || '')}</span></div>
        <strong class="${amount?'earned':''}">${status}</strong></a>`
    }).join('')
    const common = total - items.reduce((n,item)=>n+item.amount,0)
    const missing = plays-measured
    const calendar = Array.from('월화수목금토일').map((label,i)=>{
      const day = new Date(Date.parse(week)+i*86400000).toISOString().slice(0,10)
      const done = days.some(d=>d.day===day && d.plays)
      return `<div aria-label="${date(day)} ${done?'훈련 완료':'기록 없음'}">${label}<b class="${done?'done':''} ${day===today?'now':''}">${done?'✓':Number(day.slice(-2))}</b></div>`
    }).join('')
    root.querySelector('#habit-summary')!.innerHTML = `
      <p>${date(start)}${start===today?'':' – '+date(today)} · 한국 시간</p>
      <div class="habit-stats">
        <div>훈련 완료<b>${fmt(plays)}회</b></div><div>훈련 시간<b>${measured ? duration(time) : plays ? '미측정' : '기록 없음'}</b></div>
        <div>현재 연속<b>${fmt(streak)}일</b></div>
      </div>
      ${index===1?`<div class="habit-week">${calendar}</div>`:''}
      ${missing ? `<p class="habit-note">${measured ? '시간을 측정하지 않은 '+missing+'회는 합계에서 제외했어요.' : '완료한 '+plays+'회는 시간이 저장되지 않았어요. 횟수와 점수는 반영했어요.'}</p>` : ''}
      ${plays?'':'<p>이 기간에 완료한 훈련이 없어요.</p>'}`
    root.querySelector('#habit-list')!.innerHTML = `
      <div class="pay-heading"><h3>${['오늘','이번 주','이번 달'][index]} 훈련 성과</h3>
        <span>${world ? (confirmed?'지급 완료액':'지급액 미확인') : '시험용 적립 '+fmt(total)+' C'}</span></div>
      <div class="rec-list">${breakdown}
      ${common ? `<div class="rec">공통·기타 적립 <strong class="earned">+${fmt(common)} C</strong></div>` : ''}</div>`
    chart()
  }
  controls.forEach((button,i) => button.onclick = () => show(i))
  select.onchange = chart
  show(1)
  return (data:typeof confirmed, period:string) => {
    confirmed=data
    const index=['today','week','month'].indexOf(period)
    show(index<0?selected:index)
  }
}
