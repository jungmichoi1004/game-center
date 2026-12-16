// 직접 연 일반 홈에만 안내한다. 앱의 인증과 화면 전환은 이 파일을 기다리지 않는다.
(() => {
  'use strict';
  const apps = {
    'training.ilovebrain.kr': ['train', '트레이닝센터'],
    'hitel.ilovebrain.kr': ['hitel', '하이텔'],
    'touch.ilovebrain.kr': ['grow', '함께성장']
  };
  const app = apps[location.hostname];
  if (!app || window.top !== window || !window.customElements) return;
  const [id, title] = app;
  const home = () => !location.hash && (location.pathname === '/' ||
    (id === 'grow' && /^\/touch\/?$/.test(location.pathname))) &&
    (!location.search || (id === 'grow' && location.search === '?app=obw'));
  if (!home() || customElements.get('obw-entry')) return;
  const endpoint = id === 'hitel' ? '/api/world-entry' : 'https://haa.kr/api/world-entry';
  const options = {credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', redirect:'error'};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  const hub = 'https://world.ilovebrain.kr/hub';
  let dismissed = false;
  const sent = new Set();
  function record(event) {
    if (sent.has(event) || !home()) return;
    sent.add(event);
    fetch(endpoint + '/' + event, {...options, method:'POST', keepalive:true}).catch(() => {});
  }
  function track(node) {
    node.addEventListener('click', () => record('click'), {once:true});
    if (!window.IntersectionObserver) return;
    const watcher = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting) && !(node.getRootNode().host || node).closest('[inert]')) {
        record('view');
        watcher.disconnect();
      }
    });
    watcher.observe(node);
    return watcher;
  }
  fetch(endpoint, {...options, signal:controller.signal})
    .then(r => r.ok ? r.json() : null).then(data => {
      if (!home() || !['home','resume'].includes(data?.mode)) return;
      const resume = data.mode === 'resume';
      const destination = resume ? hub + '/login?next=' + encodeURIComponent('/hub?app=' + id) : hub;
      // 센터의 일반 비회원 안내에만 복귀 주소를 붙인다. 연결 오류 안내는 그대로 둔다.
      if (id === 'train') {
        function gate() {
          if (!home()) return true;
          const button = document.querySelector('#members-gate a#mg-go');
          if (!button) return false;
          if (button.getAttribute('href') === hub && document.querySelector('#members-gate small')) {
            if (resume) button.href = destination;
            button.referrerPolicy = 'no-referrer';
            track(button);
          }
          return true;
        }
        if (!gate()) {
          const observer = new MutationObserver(() => { if (gate()) observer.disconnect(); });
          observer.observe(document.body, {childList:true});
          setTimeout(() => observer.disconnect(), 15000);
        }
      }
      customElements.define('obw-entry', class extends HTMLElement {
        connectedCallback() {
          if (dismissed || !home() || this.shadowRoot) return;
          const shadow = this.attachShadow({mode:'open'});
          const style = document.createElement('style');
          style.textContent = `
            :host{display:block;flex:none;min-width:0;margin:8px 12px;position:relative}
            div{display:flex;align-items:center;background:#142348;color:white;border-radius:16px;
                border:1px solid #435681;font:600 16px/1.4 system-ui,sans-serif;box-shadow:0 4px 12px #11234c14}
            a{flex:1;min-width:0;display:flex;align-items:center;gap:10px;color:white;text-decoration:none;
              padding:11px 0 11px 14px;word-break:keep-all;overflow-wrap:anywhere;border-radius:15px}
            span{flex:1} small{display:block;color:#a9ceff;letter-spacing:1.4px;font:700 11px/1.6 system-ui,sans-serif}
            b{font-size:21px;color:#ffda79} button{flex:none;width:44px;height:48px;border:0;background:none;
              font-size:22px;color:#dce8fa;cursor:pointer} :focus-visible{outline:3px solid #ffda79;outline-offset:-3px}
          `;
          const row=document.createElement('div'), link=document.createElement('a');
          const label=document.createElement('span'), brand=document.createElement('small');
          const arrow=document.createElement('b'), close=document.createElement('button');
          link.href=destination; link.referrerPolicy='no-referrer';
          brand.textContent='ONEBRAIN WORLD';
          label.append(brand, resume ? '월드에서 ' + title + ' 시작' : '원브레인월드 홈으로');
          arrow.textContent='→'; arrow.setAttribute('aria-hidden','true');
          link.append(label,arrow);
          close.type='button'; close.setAttribute('aria-label','월드 안내 닫기'); close.textContent='×';
          close.onclick=() => { dismissed=true; this.remove(); };
          row.append(link,close); shadow.append(style,row);
          this.hidden=false;
          this.watcher=track(link);
        }
        disconnectedCallback() { this.watcher?.disconnect(); }
      });
    }).catch(() => {}).finally(() => clearTimeout(timer));
})();
