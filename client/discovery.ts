export type Preview = {previous:string;xp:number;current:string;currentXp:number;existing:boolean;challenge:string}

export function askToMerge(p:Preview):Promise<'merge'|'later'> {
  const dialog=document.createElement('dialog')
  dialog.id='training-merge'
  dialog.setAttribute('aria-labelledby','merge-title')
  dialog.innerHTML=`<style>
    #training-merge{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(410px,92vw);max-height:90dvh;overflow:auto;border:1px solid #395080;border-radius:24px;padding:22px;background:#142349;color:#f5f7ff;font:500 16px/1.55 system-ui,sans-serif;text-align:left;word-break:keep-all;overflow-wrap:anywhere}
    #training-merge::backdrop{background:#050d22ed}
    #training-merge h2{font-size:21px;margin:0 0 16px;line-height:1.4}
    #training-merge p{margin:14px 0;color:#d1def8;font-size:15px}
    #training-merge .person{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;background:#0b1734;border-radius:14px;margin:6px 0;padding:12px}
    #training-merge small{grid-column:1/-1;color:#b5c9ef;font-size:14px}
    #training-merge strong{color:#ffda72}
    #training-merge label{display:flex;gap:10px;align-items:flex-start;font-size:15px}
    #training-merge input{flex:none;width:21px;height:21px;accent-color:#ffda72;margin:2px 0}
    #training-merge button{display:block;width:100%;min-height:48px;border:0;border-radius:14px;font:700 16px system-ui;color:#ecf2ff;background:none}
    #training-merge button.primary{color:#121b32;background:#ffda72;margin:18px 0 4px}
    #training-merge button:disabled{opacity:.5}
  </style>
  <h2 id="merge-title">이전 훈련 기록을 찾았어요</h2>
  <div class="person"><small>뉴로메트릭 · 이전 기록</small><b></b><strong></strong></div>
  <div class="person"><small>원브레인월드 · 통합할 계정</small><b></b><strong></strong></div>
  <p>경험치는 합산하고 단계별 최고점과 별은 더 높은 값을 유지해요. 순위는 다시 계산하며 시험용 크레딧은 지급되지 않아요.</p>
  <label><input type="checkbox">두 계정이 모두 제 계정이며 통합 후 직접 되돌릴 수 없음을 확인했어요.</label>
  <button class="primary" type="button" disabled>이전 기록 통합하기</button>
  <button type="button">${p.existing?'나중에 하기':'나중에 하기 · 월드로 돌아가기'}</button>`
  dialog.querySelectorAll('.person').forEach((row,i)=>{
    row.querySelector('b')!.textContent=i?p.current:p.previous
    row.querySelector('strong')!.textContent=(i?p.currentXp:p.xp).toLocaleString('ko-KR')+' XP'
  })
  const check=dialog.querySelector('input')!
  const [merge,later]=dialog.querySelectorAll('button')
  check.onchange=()=>{merge.disabled=!check.checked}
  document.body.appendChild(dialog)
  dialog.showModal()
  return new Promise(resolve=>{
    const finish=(action:'later'|'merge')=>{
      dialog.close()
      dialog.remove()
      resolve(action)
    }
    merge.onclick=()=>{if(check.checked)finish('merge')}
    later.onclick=()=>finish('later')
    dialog.oncancel=e=>{e.preventDefault();finish('later')}
  })
}
