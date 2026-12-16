import { api } from './net'
import { esc } from './avatar'

export type LinkState = {action:'offer'|'confirm'|'cancel'|'linked';nickname?:string;xp?:number;nonce?:string}

export function linkHtml(state?:LinkState) {
  if(!state)return ''
  const {action}=state
  if(action==='linked')return '<p class="member-row">뉴로메트릭 훈련 기록 통합 완료</p>'
  const [text,label]=action==='offer'
    ? ['연결된 원브레인월드로 훈련 기록을 옮길 수 있어요. 요청 후 10분 안에 월드에서 트레이닝센터를 다시 열고 내 프로필에서 확인해 주세요.','월드로 기록 통합 요청']
    :action==='cancel'
    ? ['통합 요청을 보냈어요. 원브레인월드에서 내 프로필을 열어 마무리해 주세요.','통합 요청 취소']
    :[`뉴로메트릭 <b>${esc(state.nickname)}</b>의 훈련 기록과 ${(state.xp??0).toLocaleString('ko-KR')} XP를 이 월드 계정에 합쳐요. 단계별 최고점과 별은 더 높은 값을 유지해요. 시험용 크레딧은 지급되지 않아요.`,'기록 통합 확정']
  return `<section class="profile-link"><p>${text}</p>
    ${action==='confirm'?'<label><input type="checkbox"> 두 계정이 모두 제 계정이며 통합 후 직접 되돌릴 수 없음을 확인했어요.</label>':''}
    <button type="button" ${action==='confirm'?'disabled':''}>${label}</button><p role="status"></p></section>`
}

export function bindLink(root:HTMLElement,state:LinkState|undefined,reload:()=>Promise<void>){
  const panel=root.querySelector<HTMLElement>('.profile-link')
  if(!panel||!state)return
  const button=panel.querySelector('button')!
  const check=panel.querySelector('input')
  if(check)check.onchange=()=>{button.disabled=!check.checked}
  button.onclick=async()=>{
    if(check&&!check.checked)return
    button.disabled=true
    if(check)check.disabled=true
    const status=panel.querySelector('[role=status]')!
    status.textContent='확인 중이에요.'
    try{
      await api('/training/link',{body:{action:state.action,nonce:state.nonce}})
      await reload()
      const card=root.querySelector('details')
      if(card)card.open=true
    }catch{
      status.textContent='처리 결과를 확인하려면 내 기록을 다시 열어 주세요. 요청이 만료되었다면 두 서비스에서 다시 입장해 주세요.'
    }
  }
}
