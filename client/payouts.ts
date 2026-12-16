import { api } from './net'
import { esc } from './avatar'
import type { Period,Receipt,payouts } from '../src/server/payouts'

type Page = Awaited<ReturnType<typeof payouts>>
const fmt = (n:number)=>n.toLocaleString('ko-KR')
const short = (day:string)=>day.slice(5).replace('-','.')
const labels:Record<Period,string> = {today:'오늘',week:'이번 주',month:'이번 달',all:'누적'}
const reasons:Record<string,string> = {
  balanced:'골고루 훈련하기',practice_count:'누적 훈련',steady:'꾸준한 훈련',
  daily_first:'하루 첫 훈련',daily_challenge:'오늘의 도전',best_record:'최고 기록 갱신',
  level_up:'레벨 상승',weekly_rank:'주간 순위',mission:'미션 달성',
  stage_clear:'첫 통과',star_up:'별 승급',milestone:'단계 돌파'
}
const state = {paid:'지급 완료',partial:'일부 지급 · 한도 적용',limited:'한도 도달',pending:'지급 확인 중',check:'지급 확인 필요'}
const reason = (r:Receipt) => (r.stage ? r.stage+'단계 ' : '') + (reasons[r.reason] || '훈련 보상')
const art = `<svg class="pay-art" aria-hidden="true" viewBox="0 0 130 120"><defs><linearGradient id="payCoin" x2=".55" y2="1"><stop stop-color="#fff9b3"/><stop offset=".52" stop-color="#ffdb65"/><stop offset="1" stop-color="#ff9d34"/></linearGradient></defs><ellipse cx="68" cy="98" rx="49" ry="9" fill="#301673" opacity=".4"/>${[91,82,73].map(y=>`<rect x="22" y="${y-10}" width="63" height="18" rx="9" fill="url(#payCoin)" stroke="#cb7726"/><ellipse cx="53" cy="${y-8}" rx="31" ry="7" fill="#ffdf73"/>`).join('')}<g transform="rotate(18 77 54)"><circle cx="76" cy="58" r="34" fill="#d8761a"/><circle cx="76" cy="54" r="34" fill="url(#payCoin)" stroke="#fff49a" stroke-width="2"/><circle cx="76" cy="54" r="26" fill="#f5a231" stroke="#ffe78b" stroke-width="3"/><path d="M85 44a13 13 0 1 0 0 20" stroke="#fff3aa" stroke-width="8" stroke-linecap="round" fill="none"/></g><path d="M27 17l3 10 9 3-9 3-3 10-3-10-9-3 9-3zM110 69l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" fill="white"/></svg>`

export function mountPayouts(root:HTMLElement, name:(id:string)=>string, icon:(id:string,uid:string)=>string,
  onDistribution:(data:Page['distribution'],period:Period)=>void, refreshDetail?:()=>void) {
  const lookup = (r:Receipt)=>r.training ? esc(name(r.training)) : '공통 보상'
  root.innerHTML = `<div class="pay-tabs">${Object.entries(labels).map(([key,label])=>
    `<button data-span="${key}">${label}</button>`).join('')}</div>
    <div class="pay-hero">${art}<div id="pay-total" aria-live="polite"></div>
      <div class="pay-balance"><span>월드 지갑 잔액</span><b id="wallet">조회 중</b></div></div>
    <div id="pay-history"></div>
    <div id="pay-compare" class="pay-alert" role="status" hidden></div>
    <details class="pay-help"><summary>받은 크레딧과 지갑 잔액이 왜 다른가요?</summary>
    <p>받은 크레딧은 월드 지급이 확인된 날을 기준으로 합산해요. 지갑 잔액은 다른 곳에서 받은 금액과 사용한 금액도 반영해요.</p>
    <p>매일 한국 시간 오전 6시에 초기화되며, 확인 중인 건은 지급액에 포함되지 않아요. 한도에 걸리면 지급된 금액만 표시해요.</p><p id="wallet-limit"></p></details>`
  const total = root.querySelector<HTMLElement>('#pay-total')!
  const history = root.querySelector<HTMLElement>('#pay-history')!
  const tabs = root.querySelectorAll<HTMLButtonElement>('[data-span]')
  let version=0
  async function load(period:Period) {
    const request=++version
    tabs.forEach(t=>t.setAttribute('aria-pressed',String(t.dataset.span===period)))
    const title = period==='all'?'지금까지':labels[period]
    total.innerHTML=`<h3>${title} 받은 크레딧</h3><p>지급 내역 확인 중</p>`
    history.replaceChildren()
    const path='/training/payouts?period='+period
    try {
      const page=await api<Page>(path)
      if(request!==version || !root.isConnected) return
      const s=page.summary
      if(!s || page.period!==period) throw Error('invalid report')
      const first=page.first
      const status=[s.pending && '지급 확인 중 '+s.pending+'건'+(s.pendingAmount?' · '+fmt(s.pendingAmount)+' C':''),s.checks && '지급 확인 필요 '+s.checks+'건',s.limits && '한도 적용 '+s.limits+'건'].filter(Boolean).join(' · ')
      const range=period==='all'?'전체 기간':period==='today'?short(page.today):short(page.start)+' – '+short(page.today)
      total.innerHTML=`<h3>${title} 받은 크레딧</h3><p>${range} · 오전 6시 기준</p>
        <strong>${s.total?'+'+fmt(s.total):'0'} <span>C</span></strong>
        <b class="pay-badge">${s.count?'✓ 월드 지급 완료 · '+fmt(s.count)+'건':'지급 완료 내역 없음'}</b>
        ${status?`<p class="pay-alert">${status}</p>`:''}`
      onDistribution(page.distribution,period)
      let expanded=false
      const draw=()=>{
        const items=expanded?page.items:page.items.slice(0,3)
        history.innerHTML=`${first?`<div class="first-pay"><span class="seal">★</span><div>
          <div><b>처음 받은 크레딧</b><b>+${fmt(first.paid)} C</b></div>
          <p>${first.day.replaceAll('-','.')} · ${lookup(first)}<br>${reason(first)}${first.state==='partial'?' · 일부 지급':''}</p></div></div>`:''}
          <div class="pay-heading"><h3>크레딧 지급 내역</h3><span>${expanded?'전체 '+s.entries+'건':'최근 '+items.length+'건'}</span></div>
          <div class="receipts">${items.map((r,i)=>`<div class="receipt">
            ${r.training?icon(r.training,'pay'+i):'<span class="seal">C</span>'}
            <div><b>${lookup(r)}</b><p>${period==='all'?r.day.replaceAll('-','.'):short(r.day)} · ${reason(r)}</p></div>
            <div class="receipt-state">${r.paid?`<strong>+${fmt(r.paid)} C</strong>`:''}<p class="${r.state==='paid'?'confirmed':'attention'}">${state[r.state]}</p></div></div>`).join('') ||
            '<p class="no-receipts">이 기간에는 지급 내역이 없어요.</p>'}
            ${s.entries>3?`<button class="pay-more">${!expanded?'지급 내역 '+fmt(s.entries)+'건 모두 보기 ⌄':page.next?'더 보기 · '+items.length+' / '+s.entries:'내역 접기 ⌃'}</button>`:''}
          </div>`
        const more=history.querySelector<HTMLButtonElement>('.pay-more')
        if(more)more.onclick=async()=>{
          if(!expanded || !page.next) {
            expanded=!expanded
            draw()
            if(!expanded)history.scrollIntoView({block:'center'})
            return
          }
          more.disabled=true
          more.textContent='불러오는 중'
          try {
            const result=await api<Page>(path+'&cursor='+encodeURIComponent(page.next))
            if(request!==version || !root.isConnected)return
            if(result.today!==page.today)return void load(period)
            page.items.push(...result.items)
            page.next=result.next
            draw()
          } catch {
            more.disabled=false
            more.textContent='내역 다시 불러오기'
          }
        }
      }
      draw()
    } catch {
      if(request!==version)return
      total.innerHTML='<h3>지급액을 확인하지 못했어요</h3><button class="pay-retry">다시 조회</button>'
      total.querySelector('button')!.onclick=()=>void load(period)
    }
  }
  tabs.forEach(t=>t.onclick=()=>void load(t.dataset.span as Period))
  void load('week')
  const wallet=root.querySelector<HTMLElement>('#wallet')!
  const limit=root.querySelector<HTMLElement>('#wallet-limit')!
  const compare=root.querySelector<HTMLElement>('#pay-compare')!
  async function balance(attempt=0){
    const data=await api<any>('/world/balance').catch(()=>null)
    if(!root.isConnected)return
    if(data?.on && Number.isFinite(data.balance)){
      wallet.textContent=fmt(data.balance)+' C'
      compare.hidden=data.reconciliation!=='mismatch'
      if(!compare.hidden)compare.textContent='오늘 월드 지급액과 센터 기록에 차이가 있어요. 잠시 후 다시 확인해 주세요.'
      if(attempt<2 && ['pending','settling','mismatch'].includes(data.reconciliation)){
        setTimeout(()=>{
          if(!root.isConnected)return
          void balance(attempt+1)
          const tab=root.querySelector<HTMLElement>('[data-span][aria-pressed="true"]')
          if(tab && data.reconciliation==='pending'){
            void load(tab.dataset.span as Period)
            refreshDetail?.()
          }
        },attempt?30000:6500)
      }
      if(Number.isFinite(data.dayLeft))limit.textContent='오늘 월드 지급 잔여 한도 '+fmt(data.dayLeft)+' C'
    } else {
      wallet.innerHTML='<button>잔액 다시 조회</button>'
      wallet.querySelector('button')!.onclick=()=>{wallet.textContent='조회 중';void balance()}
    }
  }
  void balance()
}
