import { api } from "./net"
import { gameArt } from "../src/portal/art"
import { avatarHtml, esc } from './avatar'
const fmt = (n:number) => n.toLocaleString('ko-KR')
export interface Entry {
  userId:number; rank:number; nickname:string; score:number; avatar:number; charId?:string
  breakdown?:Record<string,number>
}
interface Board {
  participants:number; top:Entry[]; me:Entry|null; key:string; period:string
  nearby?:Entry[]; rivals?:Entry[]
}
const face = (r:Entry,size='sm') => avatarHtml(r.avatar,'avatar '+size,r.charId)
function podium(top:Entry[]) {
  if (!top.length) return '<p class="empty">아직 순위에 오른 참여자가 없어요.</p>'
  return `<div class="podium">${[2,1,3].map(n=>{
    const r=top[n-1]
    return r ? `<div class="pd p${n}">${n===1?'<svg width="36" height="24" viewBox="0 0 38 25" aria-hidden="true"><path fill="#ffda69" d="M1 5L11 11L19 0L27 11L37 5L33 21H5Z M5 23H33V25H5Z"/></svg>':''}
      ${face(r,'lg')}<span class="pd-name">${esc(r.nickname)}</span><b>${fmt(r.score)}점</b><div class="pd-base">${n}위</div></div>` : '<div></div>'
  }).join('')}</div>`
}
const path=(id:string)=>'/games/'+(id==='blockflow'?'block-flow':id)
export function target(me:Entry,near:Entry[]){
  const ahead=near.find(r=>r.rank===me.rank-1)
  return ahead?ahead.score-me.score+1:null
}
function personal(d:Board,game:string,nameOf:(id:string)=>string){
  const me=d.me, overall=game==='overall'
  if(!me)return `<div class="league-card">이 기간 내 기록이 없어요. <a href="${overall?'#games':path(game)}">훈련 시작하기</a></div>`
  const need=target(me,d.nearby??d.top)
  // An unscored training contributes its full score. FLOW offers a single-record goal otherwise.
  const fresh=['blockflow','memory','hidden','bubble','stroop'].find(id=>!me.breakdown?.[id])
  const choice=overall?(fresh??'blockflow'):game
  const best=overall?me.breakdown?.[choice]??0:me.score
  const daily=['daily','challenge'].includes(d.period)
  const label=daily?'오늘의 도전':choice==='blockflow'?'FLOW 최고점':'단계별 최고점 합계'
  return `<section class="league-card">
    <div class="league-line">${face(me,'lg')}<div>내 순위<strong>${fmt(me.rank)}위</strong></div>
      <div class="league-score"><b>${fmt(me.score)}점</b>${overall?'<small data-change></small>':''}</div></div>
    ${need?`<div class="league-line pursuit">${fmt(me.rank-1)}위 추월까지<b>${fmt(need)}점</b></div>`:
      me.rank===1?'<div class="pursuit">현재 1위예요. 내 최고 기록에 도전해 보세요.</div>':''}
    </section>
    <div class="league-goal">
      <div class="league-line">${gameArt(choice,'rank-goal')}<div><small>${overall?'추천 훈련':'기록 도전'} · ${label}</small><h4>${esc(nameOf(choice))}</h4></div></div>
      ${need?`<p>${fmt(best)}점 → <b>목표 ${fmt(best+need)}점 이상</b></p><small>${overall&&fresh?'이 기간에 아직 점수가 없는 훈련이에요.':'현재 순위 기준 · 동점보다 1점 높게 잡았어요.'}</small>`:''}
      <a href="${path(choice)}">${daily?'도전 훈련 열기':'훈련 시작하기'} →</a>
    </div>`
}

export function boardHtml(d:Board,game:string,note:string,nameOf:(id:string)=>string){
  return `<p class="rank-note">${fmt(d.participants)}명 참여 · ${note}</p>${podium(d.top)}${personal(d,game,nameOf)}
    <div data-leaders></div>${game==='overall'?'<div data-history></div>':''}`
}

const storageKey=(id:number)=>'training.rivals.'+id
export function savedRivals(id?:number):number[]{
  if(!id)return []
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey(id))||'[]')
    return saved.filter((n:number)=>Number.isSafeInteger(n)&&n>0&&n!==id).slice(0,5)
  }catch{return []}
}
export function leaders(body:HTMLElement,d:Board,url:string,id?:number){
  let saved=savedRivals(id)
  const known=new Map([...(d.rivals??[]),...d.top,...(d.nearby??[])].map(r=>[r.userId,r]))
  const star=(r:Entry)=>!id||id===r.userId?'':`<button title="라이벌 등록 또는 해제" data-star="${r.userId}" aria-label="${esc(r.nickname)} 라이벌" aria-pressed="${saved.includes(r.userId)}">${saved.includes(r.userId)?'★':'☆'}</button>`
  const el=body.querySelector<HTMLElement>('[data-leaders]')!
  if(!d.top.length&&!saved.length)return
  let page=d, busy=false
  let mode=d.me&&d.nearby?.length?'내 주변':'전체 순위'
  function draw(){
    const rivals=saved.flatMap(i=>known.has(i)?[known.get(i)!]:[]).sort((a,b)=>a.rank-b.rank)
    const entries=(mode==='내 주변'?d.nearby:mode==='라이벌'?rivals:page.top)??[]
    el.innerHTML=`<div class="seg league-tabs">${['내 주변','전체 순위','라이벌'].map(n=>`<button data-view="${n}" aria-pressed="${mode===n}" class="${mode===n?'on':''}">${n}</button>`).join('')}</div>
      ${entries.length?`<ol class="rank-list">${entries.map(r=>`<li class="rank-row ${d.me?.userId===r.userId?'me':''}"><span class="rk-no">${r.rank}위</span>${face(r)}<span class="rk-name">${esc(r.nickname)}</span><b>${fmt(r.score)}점</b>${star(r)}</li>`).join('')}</ol>`:mode==='라이벌'?'<p class="rank-note">이 기간에 순위가 있는 라이벌이 없어요.</p>':'<p class="rank-note">훈련을 완료하면 내 주변 순위가 표시돼요.</p>'}
      ${mode==='라이벌'?`<small>☆을 눌러 이 기기에 최대 5명까지 저장할 수 있어요.</small>
        ${saved.length>rivals.length?'<button data-clear>이 기간에 기록이 없는 라이벌 일괄 해제</button>':''}`:''}
      ${mode==='전체 순위'&&page.participants>50?`<div class="league-line">
        <button data-offset="${entries[0].rank-51}" ${entries[0].rank===1?'disabled':''}>이전</button>
        ${entries[0].rank}–${entries.at(-1)!.rank}위 / ${fmt(page.participants)}명
        <button data-offset="${entries.at(-1)!.rank}" ${entries.at(-1)!.rank>=page.participants?'disabled':''}>다음</button></div>`:''}
      <small role="status"></small>`
  }
  draw()
  el.onclick=async e=>{
    const btn=(e.target as HTMLElement).closest('button')
    if(!btn||busy)return
    if(btn.dataset.view){mode=btn.dataset.view;draw();return}
    if(id&&(btn.dataset.star||btn.hasAttribute('data-clear'))){
      const n=Number(btn.dataset.star)
      const next=n?saved.includes(n)?saved.filter(i=>i!==n):[...saved,n]:saved.filter(i=>known.has(i))
      const msg=el.querySelector('[role=status]')!
      if(next.length>5){msg.textContent='라이벌은 최대 5명까지 저장할 수 있어요.';return}
      try{
        localStorage.setItem(storageKey(id),JSON.stringify(next))
        saved=next
        draw()
      }catch{msg.textContent='이 기기에서 저장할 수 없어요.'}
      return
    }
    if(btn.dataset.offset){
      busy=true
      const msg=el.querySelector('small')!
      msg.textContent='순위를 불러오고 있어요.'
      try{
        const next=await api<Board>(url+'&offset='+btn.dataset.offset)
        if(!next.top.length)throw Error()
        next.top.forEach(r=>known.set(r.userId,r))
        page=next
        draw()
        el.scrollIntoView({block:'start'})
      }catch{msg.textContent='목록을 갱신하지 못했어요. 다시 시도해 주세요.'}
      finally{busy=false}
    }
  }
}

interface Day {date:string;rank:number|null}
interface Week {week:string;range?:string;rank:number|null;winner:{nickname:string;score:number}|null}
interface HistoryData {previous:number|null; days:Day[]; weeks:Week[]; growth?:{nickname:string;rank:number;gain:number;mine:boolean}[]}
export function movement(rank:number,previous:number|null){
  if(!previous)return '이전 순위 없음'
  const diff=previous-rank
  return diff===0?'어제와 동일':`어제보다 ${diff>0?'▲':'▼'} ${fmt(Math.abs(diff))}위`
}
export function chart(days:Day[]){
  const ranks=days.flatMap(d=>d.rank?[d.rank]:[])
  if(!ranks.length)return '<p>이 기간에 종합 순위 기록이 없어요.</p>'
  const high=Math.min(...ranks),low=Math.max(...ranks)
  const x=(i:number)=>9+i*282/(days.length-1)
  const y=(rank:number)=>high===low?56:12+(rank-high)*88/(low-high)
  const points=days.map(({rank},i)=>{
    if(!rank)return ''
    const prev=days[i-1]?.rank
    return `${prev?`<line x1="${x(i-1)}" y1="${y(prev)}" x2="${x(i)}" y2="${y(rank)}" stroke="#89c8ff" stroke-width="3"/>`:''}
      <circle cx="${x(i)}" cy="${y(rank)}" r="4" fill="#ffdc77"><title>${days[i].date} · ${rank}위</title></circle>`
  }).join('')
  return `<p>기간 최고 <b>${high}위</b> · 최근 <b>${ranks.at(-1)}위</b></p>
    <svg viewBox="0 0 300 112" width="100%" role="img" aria-label="위로 갈수록 높은 순위. 날짜별 수치는 아래 목록에서 확인하세요.">
    <path d="M0 12H300M0 56H300M0 100H300" stroke="#ffffff29"/>${points}</svg>
    <div class="league-line"><small>${days[0].date.slice(5)}</small><small style="margin-left:auto">${days.at(-1)!.date.slice(5)}</small></div>
    <details><summary>날짜별 순위 보기</summary>${days.slice().reverse().map(d=>`<div class="league-line">${d.date}<b>${d.rank?d.rank+'위':'기록 없음'}</b></div>`).join('')}</details>`
}
export async function historyPanel(body:HTMLElement,d:Board){
  const el=body.querySelector<HTMLElement>('[data-history]')
  if(!el)return
  el.innerHTML='<p class="rank-note">종합 순위 변화를 계산하고 있어요.</p>'
  try{
    const data=await api<HistoryData>('/rankings/history?period='+d.period)
    if(!el.isConnected)return
    const change=body.querySelector<HTMLElement>('[data-change]')
    if(change&&d.me)change.textContent=movement(d.me.rank,data.previous)
    const badges=data.weeks.filter(w=>w.rank&&w.rank<=10)
    el.innerHTML=`<h3>일별 종합 순위</h3>
      <div class="league-card"><div class="seg"><button data-days="7">최근 7일</button><button data-days="30">최근 30일</button></div>
      <div data-trend></div></div>
      <h3>성장 순위</h3><div class="league-card"><small>지지난주 대비 지난주 종합 점수 상승률 · 두 주 모두 참여한 분 중 상위 10명과 나</small>
      ${data.growth?.map(g=>`<div class="league-line gain">${g.rank}위 <span>${esc(g.nickname)}${g.mine?' (나)':''}</span><b>+${fmt(g.gain)}%</b></div>`).join('')||'<p>아직 비교할 상승 기록이 없어요.</p>'}</div>
      <h3>주간 배지</h3>
      <div class="league-card"><small>최근 마감된 4주 · 매주 일요일 한국 시간 기준</small>
      ${badges.map(w=>`<div class="league-line medal"><span>★</span>${esc(w.range??w.week)}<b>종합 ${w.rank}위</b></div>`).join('')||'<p>한 주를 종합 10위 안에서 마치면 배지를 받아요.</p>'}
      </div><h3>명예의 전당</h3><div class="league-card"><small>지난 4주 종합 1위</small>
      ${data.weeks.map(w=>`<div class="honour"><small>${esc(w.range??w.week)}</small><div class="league-line">${w.winner?`<span>♛ ${esc(w.winner.nickname)}</span><b>${fmt(w.winner.score)}점</b>`:'기록 없음'}</div></div>`).join('')}</div>`
    const draw=(size:number)=>{
      el.querySelector<HTMLElement>('[data-trend]')!.innerHTML=chart(data.days.slice(-size))
      el.querySelectorAll<HTMLElement>('[data-days]').forEach(btn=>{
        const on=Number(btn.dataset.days)===size
        btn.classList.toggle('on',on)
        btn.setAttribute('aria-pressed',String(on))
        btn.onclick=()=>draw(Number(btn.dataset.days))
      })
    }
    draw(7)
  }catch{
    el.innerHTML='<button>순위 변화와 배지 다시 불러오기</button>'
    el.querySelector('button')!.onclick=()=>historyPanel(body,d)
  }
}
