/* Schedule registration searches the active business sites visible to the signed-in user. */
(function(){
 'use strict';
 const style=document.createElement('style');style.id='dfScheduleCompanySearchStyle';style.textContent='#scheduleCompanySmartList .df-schedule-search-info{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;font-size:11px;color:#667f90;border-bottom:1px solid #dce5eb}#scheduleCompanySmartList .df-schedule-search-info button{font:inherit;white-space:nowrap;padding:4px 6px;border:1px solid #c3d1db;border-radius:4px;background:#fff;color:#365e78;cursor:pointer}#scheduleCompanySmartList .smart-pick-option.keyboard-active{background:#edf5fb;color:#174f79}';document.head.append(style);
 const text=v=>String(v??'').trim(),norm=v=>text(v).normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|\(주\)|\(유\)/g,'').replace(/[\s\-_/().,\[\]]+/g,'');
 const uid=()=>typeof dfCloudUser==='undefined'?'':text(dfCloudUser?.id),client=()=>typeof dfSupabase==='undefined'?null:dfSupabase;
 function canSearch(){
  const profile=typeof dfCloudProfile==='undefined'?null:dfCloudProfile;
  const access=profile?.access_permissions||profile?.board_permissions;
  return typeof dfMenuCan==='function'&&dfMenuCan('schedule','view',access?.schedule!==false);
 }
 const base=()=>typeof companyState==='undefined'?[]:companyState.db?.Companies||[];
 const esc=v=>text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let cache=null,flight=null,serial=0,errorText='',active=-1;
 const input=()=>document.getElementById('scheduleAddCompany'),list=()=>document.getElementById('scheduleCompanySmartList');
 function valid(s){return !!s&&!!uid()&&s.user===uid()&&s.client===client()&&canSearch();}
 function models(rows){
  const existing=new Map(base().map(c=>[text(c.OnlineId||c.Id),c]));
  return rows.filter(r=>r.active!==false&&text(r.name)).map(r=>({
   ...existing.get(text(r.id)),Id:text(r.legacy_id||r.id),OnlineId:text(r.id),
   Name:text(r.name),Address:text(r.address),BizNo:text(r.biz_no),Active:true,ContractOnly:false
  }));
 }
 function companies(){return valid(cache)?cache.companies:[];}
 function items(){return companies().map(c=>({id:text(c.Id),label:c.Name,sub:[c.Address,c.BizNo].filter(Boolean).join(' · '),raw:c}));}
 function matching(query){const q=norm(query);return items().filter(x=>!q||[x.label,x.raw.Address,x.raw.BizNo].some(v=>norm(v).includes(q)));}
 function resolveSelection(){
  const id=text(document.getElementById('scheduleAddCompanyId')?.value),rows=companies();
  if(id){const hits=rows.filter(c=>text(c.Id)===id||text(c.OnlineId)===id);return hits.length===1?hits[0]:null;}
  const q=norm(input()?.value);if(!q)return null;const hits=rows.filter(c=>norm(c.Name)===q);return hits.length===1?hits[0]:null;
 }
 function pick(id){const c=companies().find(c=>text(c.Id)===text(id));if(!c){refresh(true);return false;}scheduleAddOnCompany({raw:c});input()?.setAttribute('aria-expanded','false');active=-1;return true;}
 function render(){
  const el=input(),box=list();if(!el||!box)return;active=-1;
  const rows=matching(el.value),loading=valid(flight),known=valid(cache);
  const summary=errorText||(loading?'업체 목록을 불러오는 중…':known?`등록 업체 검색 결과 ${rows.length}개`:'업체 목록을 확인하는 중…');
  let empty='';
  if(!errorText&&!loading&&known&&!rows.length){
   const hint=dfMenuCan('company','create')?' 신규 업체는 업체현황의 ‘+ 업체 추가’에서 등록할 수 있습니다.':'';
   empty='<div class="smart-pick-empty">검색 결과가 없습니다.'+hint+'</div>';
  }
  box.innerHTML=`<div class="df-schedule-search-info"><span role="status">${esc(summary)}</span><button type="button" data-schedule-search-refresh ${loading?'disabled':''}>다시 조회</button></div>`+
   rows.map(x=>`<button type="button" class="smart-pick-option" data-smart-id="${esc(x.id)}" role="option" aria-selected="false"><strong>${esc(x.label)}</strong>${x.sub?`<span>${esc(x.sub)}</span>`:''}</button>`).join('')+empty;
  box.hidden=false;el.setAttribute('aria-expanded','true');box.querySelector('[data-schedule-search-refresh]').onclick=()=>refresh(true);
  for(const b of box.querySelectorAll('[data-smart-id]'))b.onclick=()=>pick(b.dataset.smartId);
 }
 function redraw(){const el=input(),box=list();if(el&&box&&(document.activeElement===el||box.contains(document.activeElement)||!box.hidden))render();}
 async function refresh(force=false){
  const api=client(),user=uid();if(!api||!user||!canSearch()){redraw();return false;}
  if(valid(flight))return flight.promise;
  if(!force&&valid(cache)&&Date.now()-cache.at<15000){redraw();return true;}
  const job={client:api,user,serial:++serial,promise:null};flight=job;errorText='';redraw();
  job.promise=(async()=>{
   try{
    const rows=await dfV68FetchAll('companies','id,legacy_id,name,biz_no,address,active','name');
    if(job.serial!==serial||!valid(job))return false;
    if(!Array.isArray(rows)||rows.some(r=>!r||!text(r.id)))throw Error('업체 목록 응답을 확인해주세요.');
    cache={client:api,user,at:Date.now(),companies:models(rows)};
    errorText='';return true;
   }catch(e){if(job.serial===serial&&valid(job)){cache=null;errorText='업체 조회에 실패했습니다. 다시 조회해주세요.';window.DF_DIAG?.warn('SCHEDULE-COMPANY-SEARCH','일정 업체 조회 실패',e.code||e.message||String(e));}return false;}
   finally{if(flight===job){flight=null;redraw();}}
  })();return job.promise;
 }
 function bind(){
  const el=input(),box=list();if(!el||!box||el.dataset.dfContractSearchBound)return;el.dataset.dfContractSearchBound='1';
  el.placeholder='업체명 · 주소 · 사업자번호 검색';el.setAttribute('aria-controls',box.id);el.setAttribute('aria-autocomplete','list');
  el.addEventListener('focus',()=>{render();refresh();});
  el.addEventListener('input',()=>{const hidden=document.getElementById('scheduleAddCompanyId');if(hidden)hidden.value='';render();if(!valid(flight))refresh();});
  el.addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229){if(e.key==='Enter')e.stopImmediatePropagation();return;}
   if(box.hidden&&(e.key==='ArrowDown'||e.key==='ArrowUp'))render();
   const buttons=[...box.querySelectorAll('[data-smart-id]')];
   if((e.key==='ArrowDown'||e.key==='ArrowUp')&&buttons.length){e.preventDefault();e.stopImmediatePropagation();active=e.key==='ArrowDown'?Math.min(active+1,buttons.length-1):Math.max(active-1,0);buttons.forEach((b,i)=>{b.classList.toggle('keyboard-active',i===active);b.setAttribute('aria-selected',String(i===active));});buttons[active]?.scrollIntoView?.({block:'nearest'});}
   else if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();box.hidden=true;el.setAttribute('aria-expanded','false');active=-1;}
   else if(e.key==='Enter'){
    e.preventDefault();const chosen=!box.hidden&&active>=0?buttons[active]:!resolveSelection()&&buttons.length===1?buttons[0]:null;
    if(chosen)pick(chosen.dataset.smartId);
    if(!resolveSelection()){e.stopImmediatePropagation();render();const msg=document.createElement('div');msg.className='smart-pick-empty';msg.textContent='검색 결과에서 업체를 선택해주세요. 같은 이름이면 주소를 확인해주세요.';box.prepend(msg);}
   }
  },true);
 }
 function invalidate(){serial++;cache=null;flight=null;errorText='';active=-1;const box=list();if(box){box.replaceChildren();box.hidden=true;}const hidden=document.getElementById('scheduleAddCompanyId');if(hidden)hidden.value='';if(document.activeElement===input())refresh(true);}
 document.addEventListener('df:menu-permissions-changed',invalidate);
 window.DFScheduleCompanySearch=Object.freeze({normalize:norm,companies,items,resolve:resolveSelection,refresh,render,bind});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();
