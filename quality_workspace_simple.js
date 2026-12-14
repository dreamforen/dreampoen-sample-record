/* v120.43 · 문서 화면 단순화: 같은 장 이동 탭 + 서식 도구 접기. 문서 저장·결재 기능은 건드리지 않는다. */
(function(){'use strict';
 const $=id=>document.getElementById(id);
 const overview=()=>{try{return parent!==window?parent.DFQualityOverview:null;}catch(_){return null;}};
 const bridge=()=>{try{return parent!==window?parent.DFQualityBridge:null;}catch(_){return null;}};
 function currentKey(){return ($('code')?.textContent||'').match(/DFEN-Q[MPI]-\d{2}/)?.[0]||'';}
 function renderTabs(){
  const bar=$('qwSiblingTabs');if(!bar)return;
  const key=currentKey(),list=key?overview()?.siblings?.(key)||[]:[];
  if(!list.length||list.filter(x=>x.exists).length<2){bar.hidden=true;bar.replaceChildren();return;}
  bar.hidden=false;bar.replaceChildren(...list.map(x=>{
   const b=document.createElement('button');b.type='button';b.className='qw-sibling'+(x.current?' now':'')+(x.working?' work':'');
   b.disabled=!x.exists||!x.allowed||x.current;if(x.current)b.setAttribute('aria-current','page');
   const name=document.createElement('span');name.textContent=x.label;const rev=document.createElement('i');rev.textContent=x.exists?x.revision+(x.working?' · 개정 중':''):'없음';
   b.append(name,rev);if(!b.disabled)b.addEventListener('click',()=>bridge()?.openPreview?.(x.kind,x.key));return b;}));
 }
 function init(){
  const docbar=document.querySelector('.docbar');
  if(docbar&&!$('qwSiblingTabs')){const bar=document.createElement('nav');bar.id='qwSiblingTabs';bar.className='qw-siblings';bar.hidden=true;bar.setAttribute('aria-label','같은 장의 다른 문서');docbar.before(bar);}
  const row=document.querySelector('.toolbar .toolbar-row .document-links');
  if(row&&!$('qwToolsToggle')){
   const t=document.createElement('button');t.type='button';t.id='qwToolsToggle';t.setAttribute('aria-expanded','false');t.textContent='서식 도구';
   t.addEventListener('click',()=>{const open=document.body.classList.toggle('qw-tools-open');t.setAttribute('aria-expanded',String(open));});
   row.append(t);
  }
  const code=$('code');if(code)new MutationObserver(renderTabs).observe(code,{childList:true,characterData:true,subtree:true});
  try{parent.document.addEventListener('df:quality-overview-loaded',renderTabs);}catch(_){}
  if(overview()&&!overview().isReady())overview().load(false);
  renderTabs();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
