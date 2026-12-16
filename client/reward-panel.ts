import { api } from './net'
import { esc } from './avatar'
import type {rewardPreview} from '../src/server/rewards'
import type {Sport} from '../src/server/reward-plan'

type Plan=Awaited<ReturnType<typeof rewardPreview>>
const fmt=(n:number)=>n.toLocaleString('ko-KR')
const line=(name:string,value:string)=>`<div class="cr-line"><span>${esc(name)}</span><strong>${esc(value)}</strong></div>`
const bar=(n:number,max:number)=>`<div class="cr-track"><div style="width:${Math.min(100,n/max*100)}%"></div></div>`
const coin='<i class="cr-coin" aria-hidden="true">C</i>'
const styles=document.createElement('style')
styles.textContent=`
.cr-box{box-sizing:border-box;width:100%;background:linear-gradient(135deg,#1c376a,#12254c);padding:16px;border:1px solid #94bcff38;border-radius:20px;text-align:left;letter-spacing:-.035em;color:#f6f9ff;font:600 16px/1.45 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all;font-variant-numeric:tabular-nums;text-shadow:none;margin:12px 0}
.cr-box *{box-sizing:border-box}
.cr-box .cr-line,.cr-box .cr-title,.cr-flex{display:flex;align-items:center;justify-content:space-between;gap:9px}
.cr-box .cr-line{padding:4px 0;color:#e0ebff}
.cr-box strong,.cr-gold{color:#ffda73;white-space:nowrap;font-weight:850}
.cr-box .cr-title{font-size:18px;font-weight:850;margin-bottom:8px;color:white}
.cr-box .cr-sub{color:#c0d2ef;font-size:14px;font-weight:550;margin-top:6px}
.cr-box .cr-mint{color:#89f0d9;font-size:15px}
.cr-box .cr-track{height:9px;background:#0a1836;border-radius:9px;overflow:hidden;margin:8px 0}
.cr-track>div{height:100%;background:linear-gradient(100deg,#f2a93d,#ffe495);border-radius:10px}
.cr-box .cr-total{border-top:1px dashed #adc7fb55;padding-top:9px;margin-top:9px}
.cr-box .cr-big{font-size:26px;display:inline-flex;gap:8px;align-items:center;line-height:1.2;font-weight:900}
.cr-box .cr-coin{display:inline-grid;place-items:center;background:linear-gradient(145deg,#fff9cb,#ffc333 75%);color:#8a5001;font:bold 15px sans-serif;width:25px;height:25px;border-radius:50%;border:2px solid #ffeb8c;box-shadow:inset 0 0 0 2px #efad30,0 2px #a16417;transform:rotate(-10deg)}
.cr-box .cr-go{background:#ffda73;display:block;color:#1e1806;text-align:center;text-decoration:none;padding:12px 6px;border-radius:14px;font-size:17px;font-weight:850;margin-top:12px}
.cr-path{display:flex;justify-content:space-around;margin:14px 0;position:relative}
.cr-path:before{position:absolute;content:"";left:16%;right:16%;top:24px;border-top:2px dashed #6383b5}
.cr-stop{display:grid;justify-items:center;position:relative;gap:6px;font-size:14px}
.cr-stop .appicon,.cr-list .appicon{width:48px;height:48px;border-radius:15px;position:relative;flex:none}
.cr-stop .appicon svg,.cr-list .appicon svg{width:100%;height:100%}
.cr-stop .appicon{outline:2px solid #6febce}
.cr-stop.cr-next .appicon{outline:2px dashed #ffda73}
.cr-stop em{position:absolute;top:31px;right:0;background:#80f7d8;color:#093036;border-radius:50%;width:21px;height:21px;text-align:center;font-style:normal;font-weight:900}
.cr-list{border-top:1px solid #ffffff20;padding:11px 0;gap:12px}
.cr-box .cr-list .appicon{width:38px;height:38px;border-radius:12px}
.cr-list>div{flex:1}
.cr-box .cr-list .cr-track{height:6px;margin:6px 0 0}
.cr-box summary{cursor:pointer;padding:7px 0;font-weight:750}
.cr-box .cr-cta{color:#ffda73;display:block;text-decoration:none;text-align:center;margin-top:10px;padding:6px}
.cr-box.cr-result{overflow-wrap:anywhere;background:radial-gradient(ellipse at top right,#2a5a91,transparent 74%),#132b52}
.cr-result .cr-title{flex-wrap:wrap}
.cr-result summary{touch-action:pan-y}
.cr-box .cr-amount{font-size:32px}
@media(prefers-reduced-motion:no-preference){.cr-result .cr-coin{animation:crBounce .7s ease-out}}
@keyframes crBounce{0%{transform:translateY(-9px) rotate(-100deg)}65%{transform:translateY(3px) rotate(15deg)}}
#cr-home{margin:12px 16px 18px}
#cr-home .cr-box{margin:0}
.cr-home-links{display:flex;justify-content:space-between;align-items:center;gap:10px}
.cr-home-links button{padding:12px 0;color:#ffdc83;font-size:15px;font-weight:750}
.cr-box.cr-mini{padding:10px 13px;font-size:14px;margin:6px 0}
#cr-detail{scroll-margin-top:86px}#cr-block{max-width:100%}#cr-block details[open]{max-height:30vh;overflow:auto}.cr-mini summary{padding:1px 0}
@media(max-width:355px){.cr-box{padding:12px;font-size:15px}.cr-box .cr-title{font-size:16px}.cr-box .cr-big{font-size:22px}.cr-stop{font-size:13px}}
`
document.head.appendChild(styles)

const queries=new WeakMap<HTMLElement,symbol>()
async function mount(root:HTMLElement,query:string,draw:(d:Plan)=>string) {
  const key=Symbol()
  queries.set(root,key)
  try{
    const d=await api<Plan>('/training/reward-plan'+query)
    if(root.isConnected && queries.get(root)===key) root.innerHTML=draw(d)
  }catch{
    if(root.isConnected && queries.get(root)===key)root.innerHTML='<div class="cr-box cr-mini">보상을 확인할 수 없어요. 연결 후 내 기록을 확인해 주세요.</div>'
  }
}
const available=(d:Plan,id:string)=>Math.max(0,Math.min(d.cap-d.used,d.sportCap-(d.items.find(i=>i.id===id)?.used??0)))
function next(d:Plan,id:string){
  if(d.used>=d.cap)return '하루 적립 한도 도달 · 오전 6시에 다시 적립할 수 있어요.'
  if(!available(d,id))return '이 종목은 오늘 한도에 도달했어요. 다른 훈련에 도전해 보세요.'
  const variety=d.variety.needed-d.kinds
  if(variety===1)return '새로운 종목 한 가지를 완료하면 +60 C'
  const step=d.thresholds.find(([n])=>d.count<n)
  if(d.steady<10 && d.dry%3 && (!step || 3-d.dry%3<step[0]-d.count))return `보상 없는 훈련 ${3-d.dry%3}회 더 완료 시 최대 +10 C`
  return step?`${step[0]-d.count}회 더 완료하면 최대 +${step[1]} C`:variety>0?`다른 ${variety}종 완료 시 +60 C`:'오늘의 참여 목표를 모두 달성했어요!'
}
export function preview(root:HTMLElement,game:Sport,stage:number,mini=false){
  mount(root,`?game=${game}&stage=${stage}`,d=>{
    const left=available(d,game)
    const rows=d.options.map(r=>line(r.label,'+'+r.amount+' C')).join('')
    const content=`${rows||'<div class="cr-mint">'+(left?'기록과 경험치는 계속 쌓여요.':'점수와 경험치는 계속 쌓여요.')+'</div>'}
    ${!mini&&d.total?`<div class="cr-flex cr-total"><b>최대 획득 가능</b><strong class="cr-big">${coin}+${d.total} C</strong></div>`:''}
    <div class="cr-sub">이 종목 남은 한도 ${left} C · 오전 6시 초기화</div>
    <div class="cr-sub">${!left?next(d,game):d.total?'레벨 상승은 별도 · 월드 한도에 따라 달라져요.':next(d,game)}</div>`
    return `<div class="cr-box ${mini?'cr-mini':''}">${mini?`<details><summary>이번 훈련 보상 · ${d.total?'최대 +'+d.total+' C':'적립 조건 보기'}</summary>${content}</details>`:`<div class="cr-title">${d.total?'🎁 이번 도전에서 받을 수 있어요':'오늘의 보상 안내'}</div>${content}`}</div>`
  })
}
export function resultPanel(anchor:HTMLElement,server:any,game:Sport){
  if(!anchor || server?.status!=='verified' || server.duplicate)return
  const root=document.createElement('div')
  root.className='cr-box cr-result'
  const rewards:any[]=server.rewards||[]
  const pending=rewards.filter(r=>r.world && r.world.state!=='done')
  const amount=(r:any)=>r.world?(r.world.state==='done'?r.world.granted||0:0):r.amount
  const paid=rewards.reduce((s,r)=>s+amount(r),0)
  const wallet=rewards.some(r=>r.world)
  const waiting=pending.filter(r=>r.world.state==='pending').reduce((n,r)=>n+r.amount,0)
  const title=paid?(wallet?'월드 지급 완료':'시험용 적립'):pending.length?(waiting?'지급 확인 중':'지급 확인 필요'):'훈련 기록 저장 완료'
  root.innerHTML=`<div class="cr-title"><b>${title}</b>${paid?`<strong class="cr-big cr-amount">${coin}+${fmt(paid)} C</strong>`:''}</div>
    ${waiting?line('지급 확인 중',fmt(waiting)+' C')+'<a class="cr-cta" href="/#me">내 기록에서 지급 상태 확인 →</a>':''}
    ${rewards.length?'<details><summary>보상 '+rewards.length+'건 자세히 보기</summary>':''}
    ${rewards.map(r=>line(r.reason,r.world&&r.world.state!=='done'?(r.world.state==='pending'?'확인 중':'확인 필요'):amount(r)?'+'+amount(r)+' C':'한도 도달')).join('')}
    ${rewards.length?'</details>':''}
    ${rewards.some(r=>r.world?.limited)?'<div class="cr-sub">월드 한도가 적용됐어요.</div>':''}<div class="cr-follow"></div>`
  anchor.insertAdjacentElement('afterend',root)
  mount(root.querySelector('.cr-follow')!,'',d=>`<div class="cr-total">${line(d.paid>=d.goal?'오늘 목표 달성':'오늘 누적',fmt(d.paid)+' / '+d.goal+' C')}${bar(d.paid,d.goal)}
    ${!available(d,game)?line('이 종목 한도 사용',(d.items.find(s=>s.id===game)?.used||0)+' / '+d.sportCap+' C'):''}
    <div class="cr-mint">${next(d,game)}</div>${!available(d,game)&&d.used<d.cap?'<a class="cr-cta" href="/#games">다른 훈련 보기 →</a>':''}</div>`)
}

type Catalog={id:string;path?:string;status:string}[]
export function portalRewards(root:HTMLElement,catalog:Catalog,name:(id:string)=>string,icon:(id:string,uid:string)=>string,detail=false){
  return mount(root,'',d=>{
    const live=d.items.filter(s=>catalog.some(g=>g.id===s.id&&g.status==='live'&&g.path))
    const done=live.filter(s=>s.count)
    const todo=live.filter(s=>!s.count)
    const target=todo[0]||[...live].sort((a,b)=>a.used-b.used)[0]
    const header=`<div class="cr-title"><span>${d.world?'오늘 받은 크레딧':'오늘 시험용 적립'}</span><span class="cr-sub">오늘 목표 ${d.goal} C</span></div>
      <div class="cr-flex"><strong class="cr-big cr-amount">${coin} ${fmt(d.paid)} C</strong><span class="cr-mint">${d.paid>=d.goal?'목표 달성!':`목표까지 ${d.goal-d.paid} C`}</span></div>
      ${bar(d.paid,d.goal)}<div class="cr-sub">오늘 ${d.count}회 완료 · 오전 6시 초기화<br>30분 훈련 권장 · 달성한 미션에 따라 지급${d.pending?'<br>지급 확인 중 '+fmt(d.pendingAmount)+' C':''}${d.checks?' · 확인 필요 '+d.checks+'건':''}</div>`
    const variety=`<div class="cr-title cr-total"><b>골고루 훈련하기</b><strong>${d.kinds>=3?'✓ 3종 완료':'+60 C'}</strong></div>
      <div class="cr-sub">전체 ${live.length}종 중 원하는 3종 · 하루 한 번</div>
      <div class="cr-path">${[...done,...todo].slice(0,3).map(s=>`<div class="cr-stop ${s.count?'':'cr-next'}">${icon(s.id,'goal'+s.id)}${s.count?'<em>✓</em>':''}${esc(name(s.id))}</div>`).join('')}</div>`
    if(!detail)return `<div class="cr-box">${header}${variety}
      ${target?`<a class="cr-go" href="${esc(catalog.find(g=>g.id===target.id)!.path!)}">${esc(name(target.id))} 도전하기 →</a>`:''}
      <div class="cr-home-links"><button data-tab="games">전체 훈련 보기</button><button data-tab="me">훈련별 적립 보기 ›</button></div></div>`
    return `<div class="cr-box"><div class="cr-title">오늘의 보상 미션<strong>${d.count}회 완료</strong></div>
      ${[[1,20],...d.thresholds].map(([n,a])=>line((d.count>=n?'✓ ':'')+(n===1?'첫 훈련':n+'회 완료'),(d.count>=n?'달성':'+'+a+' C'))).join('')}
      ${line('서로 다른 3종 완료',d.kinds>=3?'✓ 달성':d.kinds+' / 3 · +60 C')}
      ${line('꾸준한 훈련',d.steady>=10?'달성':d.dry%3+' / 3 · +10 C')}
      <div class="cr-sub">점수가 있는 완료 기록 기준이에요. 별도 보상이 없는 훈련은 3회마다 최대 10 C씩 하루 10번까지 받아요.</div>
      <div class="cr-title cr-total">훈련별 적립<span class="cr-sub">종목당 최대 ${d.sportCap} C</span></div>
      ${[...done,...todo].map(s=>`<div class="cr-flex cr-list">${icon(s.id,'balance'+s.id)}<div>${esc(name(s.id))}${bar(s.used,d.sportCap)}</div><strong>${s.used>=d.sportCap?'한도 도달 · ':''}${s.paid} C</strong></div>`).join('')}
      ${line('공통 보상',d.shared+' C')}
      ${line('오늘 지급 완료',fmt(d.paid)+' C')}
      ${d.pending?line('지급 확인 중',fmt(d.pendingAmount)+' C'):''}
      ${d.checks?line('지급 확인 필요',d.checks+'건'):''}
      <div class="cr-sub">오늘 목표 ${d.goal} C · 전체 한도 ${fmt(d.cap)} C<br>오전 6시 초기화 · 막대는 한도 사용량, 금액은 지급 완료 기준이에요.</div></div>`
  })
}
