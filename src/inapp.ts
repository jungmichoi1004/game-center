/**
 * In-app browser escape (KakaoTalk, LINE).
 * Inserted at the very top of <head> on every page so the redirect happens before anything renders.
 *  - KakaoTalk (iOS + Android): kakaotalk://web/openExternal?url=… opens the phone's default browser
 *    (Safari / Chrome / Samsung Internet).
 *  - LINE: ?openExternalBrowser=1 does the same.
 * If the hand-off doesn't happen (old app version, blocked scheme), a small banner offers a
 * manual "기본 브라우저로 열기" button and the page still works inside the in-app browser.
 */
export const INAPP_SCRIPT = `<script>(function(){try{
var ua=navigator.userAgent||'',href=location.href;
var framed=false;try{framed=window.self!==window.top}catch(e){framed=true}
if(framed)return;
if(/KAKAOTALK/i.test(ua)){
  var go=function(){var u='kakaotalk://web/openExternal?url='+encodeURIComponent(href);if(window.__inappNav)window.__inappNav(u);else location.href=u};
  go();
  window.__inappOpen=go;
  document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){banner('카카오톡 안에서 열려 있어요')},1200)});
}else if(/ Line\\//i.test(ua)&&!/openExternalBrowser=1/.test(href)){
  var lu=href+(href.indexOf('?')<0?'?':'&')+'openExternalBrowser=1';if(window.__inappNav)window.__inappNav(lu);else location.replace(lu);
}
function banner(msg){
  if(document.getElementById('inapp-bar'))return;
  var b=document.createElement('div');b.id='inapp-bar';
  b.setAttribute('style','position:fixed;left:10px;right:10px;bottom:calc(env(safe-area-inset-bottom,0px) + 90px);z-index:99999;display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-radius:16px;background:rgba(20,26,48,.96);color:#fff;font:600 14px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)');
  b.innerHTML='<span style="flex:1">'+msg+'<br><small style="opacity:.75;font-weight:500">기본 브라우저에서 더 잘 동작해요</small></span><button type="button" style="flex:none;border:0;border-radius:12px;padding:10px 12px;background:#FEE500;color:#191919;font:800 14px sans-serif">기본 브라우저로 열기</button><button type="button" aria-label="닫기" style="flex:none;border:0;background:none;color:#fff;font:700 20px sans-serif;padding:4px 6px">×</button>';
  var bt=b.querySelectorAll('button');bt[0].onclick=function(){window.__inappOpen&&window.__inappOpen()};bt[1].onclick=function(){b.remove()};
  document.body.appendChild(b);
}
}catch(e){}})();</script>
<script>(function(){try{
var V='bt-portal-v24',sw=navigator.serviceWorker;
if(!sw||!sw.controller||!window.MessageChannel)return;
var done=false,ch=new MessageChannel();
ch.port1.onmessage=function(e){done=true;if(!e.data||e.data.v!==V)fix()};
sw.controller.postMessage({type:'bt-v'},[ch.port2]);
setTimeout(function(){if(!done)fix()},2500);
function fix(){
  try{if(sessionStorage.getItem('bt-swfix'))return;sessionStorage.setItem('bt-swfix','1')}catch(e){return}
  var a=window.caches?caches.keys().then(function(k){return Promise.all(k.filter(function(n){return /^bt-portal-v[0-9]+$/.test(n)}).map(function(n){return caches.delete(n)}))}):Promise.resolve();
  var b=sw.getRegistrations?sw.getRegistrations().then(function(r){return Promise.all(r.filter(function(x){var w=x.active||x.waiting||x.installing;return w&&new URL(w.scriptURL).pathname==='/sw.js'}).map(function(x){return x.unregister()}))}):Promise.resolve();
  Promise.all([a,b]).then(function(){location.reload()},function(){location.reload()});
}
}catch(e){}})();</script>`

/** Must equal CACHE in public/sw.js. Old workers (no version reply) are removed once per session by the guard above. */
export const SW_VERSION = 'bt-portal-v24'
