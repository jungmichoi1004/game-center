/**
 * 크레딧 보상 알림창 (5개 게임 공통).
 *  - 작은 보상(합계 < 30, 레벨·돌파 기념 없음): 화면 아래에 크게 떴다가 4초 뒤 저절로 사라짐 (눌러도 닫힘)
 *  - 큰 보상(합계 ≥ 30 이거나 레벨 상승·돌파 기념 포함): 화면 가운데 큰 창, "확인" 버튼을 눌러야 닫힘
 * 서버가 이미 지급을 끝낸 뒤 보여주는 알림이라, 닫지 않고 떠나도 크레딧은 그대로다.
 */
export interface RewardNote {
  kind?: string
  reason: string
  amount: number
  world?: { state: string; granted: number | null; limited: boolean } | null
}

const STYLE_ID = 'reward-pop-style'
const CSS = `
.rwp-wrap{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(10,20,40,.55);padding:20px;animation:rwpFade .2s ease}
.rwp-card{width:min(92vw,420px);background:#fffdf5;color:#2b2b2b;border-radius:26px;padding:26px 22px 22px;text-align:center;box-shadow:0 14px 50px rgba(0,0,0,.35);font-family:inherit;animation:rwpPop .35s cubic-bezier(.2,1.4,.4,1)}
.rwp-coin{font-size:54px;line-height:1}
.rwp-title{font-size:26px;font-weight:900;margin:8px 0 2px}
.rwp-total{font-size:44px;font-weight:900;color:#d97706;margin:4px 0 10px}
.rwp-total small{font-size:22px;margin-left:4px}
.rwp-list{list-style:none;margin:0 0 14px;padding:0;text-align:left}
.rwp-list li{display:flex;justify-content:space-between;gap:10px;font-size:22px;font-weight:700;color:#1f1f1f;padding:9px 4px;border-top:1px solid #eadfc2}
.rwp-list li:first-child{border-top:0}
.rwp-list b{color:#d97706;white-space:nowrap}
.rwp-note{font-size:16px;color:#8a6b1f;margin:0 0 12px}
.rwp-ok{width:100%;min-height:60px;border:0;border-radius:18px;background:#f59e0b;color:#fff;font-size:26px;font-weight:900;cursor:pointer}
.rwp-ok:active{transform:scale(.98)}
.rwp-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:9000;width:min(92vw,420px);background:#fffdf5;color:#2b2b2b;border:3px solid #f59e0b;border-radius:22px;padding:14px 18px;box-shadow:0 10px 34px rgba(0,0,0,.3);font-size:22px;font-weight:800;display:flex;align-items:center;gap:12px;animation:rwpUp .3s ease;cursor:pointer}
.rwp-toast .rwp-coin{font-size:34px}
.rwp-toast .rwp-txt{flex:1;line-height:1.3}
.rwp-toast .rwp-txt small{display:block;font-size:19px;font-weight:800;color:#5a4a1c}
.rwp-toast b{font-size:28px;color:#d97706;white-space:nowrap}
.rwp-out{opacity:0;transition:opacity .35s}
@keyframes rwpFade{from{opacity:0}to{opacity:1}}
@keyframes rwpPop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes rwpUp{from{transform:translate(-50%,30px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
`

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string)

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const st = document.createElement('style')
  st.id = STYLE_ID
  st.textContent = CSS
  document.head.appendChild(st)
}

/** 확인이 꼭 필요한 큰 보상인가 */
export function isBigReward(list: RewardNote[]): boolean {
  const total = list.reduce((a, r) => a + r.amount, 0)
  return total >= 30 || list.some((r) => r.kind === 'level_up' || r.kind === 'milestone' || /레벨 \d+ 달성/.test(r.reason))
}

let closeCurrent: (() => void) | null = null

export interface RewardHooks {
  /** 소리·진동 (게임마다 설정이 달라서 밖에서 넣어줌) */
  onShow?: (big: boolean) => void
}

/** 받은 보상을 보여준다. 닫힐 때 resolve. 보상이 없으면 바로 resolve. */
export function showRewards(list: RewardNote[] | undefined | null, hooks: RewardHooks = {}): Promise<void> {
  const items = (list || []).filter((r) => r && r.amount > 0)
  if (!items.length || typeof document === 'undefined') return Promise.resolve()
  ensureStyle()
  closeCurrent?.()
  const total = items.reduce((a, r) => a + r.amount, 0)
  const big = isBigReward(items)
  const limitedNote = items.some((r) => r.world?.limited) ? '월드 지갑은 오늘 받을 수 있는 한도에 도달했어요.' : ''
  try {
    hooks.onShow?.(big)
  } catch {
    /* 소리 실패는 무시 */
  }
  return new Promise<void>((resolve) => {
    const el = document.createElement('div')
    let timer: number | undefined
    let done = false
    const close = () => {
      if (done) return
      done = true
      if (timer) window.clearTimeout(timer)
      el.classList.add('rwp-out')
      window.setTimeout(() => el.remove(), 350)
      if (closeCurrent === close) closeCurrent = null
      resolve()
    }
    closeCurrent = close
    if (big) {
      el.className = 'rwp-wrap'
      el.setAttribute('role', 'dialog')
      el.setAttribute('aria-modal', 'true')
      el.setAttribute('aria-label', '크레딧 받음')
      el.innerHTML = `<div class="rwp-card">
        <div class="rwp-coin">🪙</div>
        <div class="rwp-title">크레딧을 받았어요!</div>
        <div class="rwp-total">+${total}<small>크레딧</small></div>
        <ul class="rwp-list">${items.map((r) => `<li><span>${esc(r.reason)}</span><b>+${r.amount}</b></li>`).join('')}</ul>
        ${limitedNote ? `<p class="rwp-note">${limitedNote}</p>` : ''}
        <button type="button" class="rwp-ok" id="rwp-ok">확인</button>
      </div>`
      document.body.appendChild(el)
      el.querySelector<HTMLButtonElement>('#rwp-ok')!.addEventListener('click', close)
      el.querySelector<HTMLButtonElement>('#rwp-ok')!.focus()
    } else {
      el.className = 'rwp-toast'
      el.setAttribute('role', 'status')
      const first = items[0]
      const more = items.length > 1 ? ` 외 ${items.length - 1}건` : ''
      el.innerHTML = `<span class="rwp-coin">🪙</span><span class="rwp-txt">${esc(first.reason)}${more}<small>크레딧을 받았어요</small></span><b>+${total}</b>`
      document.body.appendChild(el)
      el.addEventListener('click', close)
      timer = window.setTimeout(close, 4000)
    }
  })
}
