/* Facility trends of saved measurement reports. */
(function(window,document){
 'use strict';
 if(window.DF_MEASUREMENT_TREND)return;
 const text=v=>String(v??'').trim(),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const compare=(a,b)=>String(a).localeCompare(String(b),'ko',{numeric:true});
 const client=()=>typeof dfSupabase!=='undefined'?dfSupabase:null;
 const user=()=>typeof dfCloudUser!=='undefined'?dfCloudUser:null;
 const profile=()=>typeof dfCloudProfile!=='undefined'?dfCloudProfile:null;
 const model=()=>window.DFMeasurementTrendModel;
 const colors=['#24658c','#ce772b','#35917d','#885cb3','#be566e','#657c28','#357fbb','#a86531'];
 const PAGE_SIZE=50;
 let dialog=null,active=null,serial=0,board=null,directRequest=0;
 const companyEditorBindings=new WeakMap();
 function can(){
  const u=user(),p=profile();
  if(!u?.id||!p||!client()||typeof client().from!=='function'||p.active===false||p.retired_at||p.id&&p.id!==u.id||document.body.classList.contains('df-auth-locked'))return false;
  const legacy=module=>()=>text(p.role).toLowerCase()==='admin'||(p.access_permissions||p.board_permissions||{})[module==='company'?'company':'repository']!==false;
  const permissions=window.DFMenuPermissions;
  return !!permissions&&permissions.can('company','view',legacy('company'))&&permissions.can('measurement-reports','view',legacy('measurement-reports'));
 }
 function canEdit(){
  const p=profile();return can()&&window.DFMenuPermissions.can('measurement-reports','update',()=>['admin','관리자'].includes(text(p.role).toLowerCase())||(p.access_permissions||p.board_permissions||{}).repository!==false);
 }
 function current(s=active){return !!s&&active===s&&client()===s.client&&text(user()?.id)===s.owner&&can();}
 function byId(id){return dialog.querySelector('#'+id);}
 function koreaYear(now=new Date()){return Number(new Date(now.getTime()+9*3600000).toISOString().slice(0,4));}
 function dateRange(mode,year,from,to){
  if(mode==='all')return {from:'',to:'',label:'전체 기간'};
  if(mode==='year'){
   if(!/^\d{4}$/.test(text(year))||Number(year)<1900||Number(year)>9999)throw Error('조회할 연도를 네 자리 숫자로 입력해주세요.');
   return {from:year+'-01-01',to:year+'-12-31',label:year+'년'};
  }
  if(mode!=='custom'||!from||!to||model().date(from)!==from||model().date(to)!==to)throw Error('조회 시작일과 종료일을 정확히 입력해주세요.');
  if(from>to)throw Error('조회 시작일은 종료일보다 늦을 수 없습니다.');
  return {from,to,label:from+' ~ '+to};
 }
 function option(value,label,selected){return '<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';}
 function makeViewer(host){
  const inline=!!host;
  dialog=document.createElement(inline?'section':'dialog');dialog.id='dfMeasurementTrend';
  if(inline){dialog.className='mt-inline';dialog.setAttribute('aria-label','설비별 측정 추이');}
  else{dialog.setAttribute('aria-labelledby','mtTitle');dialog.setAttribute('data-df-modal-root','');}
  const header=inline?'':'<header class="mt-header"><div><h2 id="mtTitle">측정 추이</h2><p id="mtCompany"></p></div><button type="button" id="mtClose" class="mt-close" aria-label="측정 추이 닫기">×</button></header>';
  dialog.innerHTML=header+
   '<div class="mt-body"><div class="mt-facility-field"><label id="mtFacilityLabel" for="mtFacilityToggle">설비명</label>'+
   '<button type="button" id="mtFacilityToggle" aria-labelledby="mtFacilityLabel mtFacilityValue" aria-haspopup="listbox" aria-controls="mtFacilityOptions" aria-expanded="false" disabled><span id="mtFacilityValue">설비 선택</span></button>'+
   '<select id="mtFacility" aria-label="설비명" hidden disabled></select><div id="mtFacilityMenu" hidden>'+
   '<input type="text" id="mtFacilityQuery" role="combobox" aria-label="설비명 검색" aria-autocomplete="list" aria-expanded="true" aria-controls="mtFacilityOptions" placeholder="설비명 검색" autocomplete="off">'+
   '<div id="mtFacilityOptions" role="listbox" aria-label="설비 목록"></div></div></div>'+
   '<p id="mtStatus" class="mt-status" role="status" aria-live="polite"></p>'+
   '<div id="mtFacilityPanel" role="region" aria-label="설비별 측정결과"><section class="mt-visual" aria-label="측정값 추이"><div class="mt-chart-head"><div><h3 id="mtChartTitle">측정값</h3><p id="mtRange"></p></div>'+
   '<div class="mt-selectors"><label>측정항목<select id="mtItem" disabled></select></label><label>단위<select id="mtUnit" disabled></select></label></div>'+
   '<div class="mt-chart-tools"><span id="mtCount"></span><details id="mtAxisControls"><summary>세로축 설정</summary><form id="mtAxisForm"><label>최솟값<input type="number" step="any" id="mtAxisMin" required></label><label>최댓값<input type="number" step="any" id="mtAxisMax" required></label><label>눈금 간격<input type="number" step="any" id="mtAxisStep" required></label><button type="submit" id="mtAxisSave">저장</button><button type="button" id="mtAxisAuto">자동 범위</button></form></details></div></div><div id="mtChart" class="mt-chart"></div><div id="mtPointDetail" class="mt-point-detail" aria-live="polite" hidden></div></section>'+
   '<form id="mtPeriodForm" class="mt-period"><label>조회기간<select id="mtMode" aria-label="조회기간"><option value="year">연도별</option><option value="custom">기간 지정</option><option value="all">전체 기간</option></select></label>'+
   '<label id="mtYearLabel">연도<input id="mtYear" type="number" min="1900" max="9999" step="1" required></label>'+
   '<label id="mtFromLabel" hidden>시작일<input id="mtFrom" type="date"></label><label id="mtToLabel" hidden>종료일<input id="mtTo" type="date"></label>'+
   '<button type="submit" id="mtQuery" class="mt-primary">기간 적용</button><button type="button" id="mtAddPeriod" disabled title="이전 측정일과 측정값 추가">기간 추가</button><button type="button" id="mtRefresh">새로고침</button><button type="button" id="mtPreview" disabled>미리보기</button><button type="button" id="mtPdf" disabled>PDF 저장</button><button type="button" id="mtPrint" disabled>인쇄</button><button type="button" id="mtCsv" disabled>CSV 저장</button></form>'+
   '<div class="mt-table-scroll"><table id="mtTable"><thead><tr><th>측정일</th><th>접수번호</th><th>시설</th><th>측정값</th><th>단위</th><th>허용기준</th><th>표준산소</th><th>비고 · 특이사항</th></tr></thead><tbody></tbody></table></div>'+
   '<footer class="mt-footer"><p>미만·불검출 등은 수치표에서 원문으로 확인할 수 있습니다.</p><div><button type="button" id="mtPrev">이전</button><span id="mtPage"></span><button type="button" id="mtNext">다음</button></div></footer></div></div>';
  (host||document.body).appendChild(dialog);
  if(!inline){
   byId('mtClose').addEventListener('click',()=>close());
   dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
   dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'&&event.target.matches('select'))event.preventDefault();});
  }
  wireFacilityPicker();
  byId('mtMode').addEventListener('change',periodControls);
  byId('mtPeriodForm').addEventListener('submit',event=>{event.preventDefault();void query();});
  byId('mtAddPeriod').addEventListener('click',openPeriodEntry);
  byId('mtRefresh').addEventListener('click',()=>void query());
  for(const id of ['mtFacility','mtItem','mtUnit'])byId(id).addEventListener('change',()=>{
   if(!current())return;
   if(id==='mtFacility')refreshItems();else if(id==='mtItem')refreshUnits();
   active.page=1;render();
  });
  byId('mtPrev').addEventListener('click',()=>{if(current()&&active.page>1){active.page--;renderTable();}});
  byId('mtNext').addEventListener('click',()=>{if(current()&&active.page*PAGE_SIZE<filtered().length){active.page++;renderTable();}});
  byId('mtCsv').addEventListener('click',downloadCsv);
  for(const [id,action] of [['mtPreview','preview'],['mtPdf','pdf'],['mtPrint','print']])byId(id).addEventListener('click',()=>exportReport(action));
  byId('mtAxisForm').addEventListener('submit',event=>{event.preventDefault();void saveAxis(false);});
  byId('mtAxisAuto').addEventListener('click',()=>void saveAxis(true));
  byId('mtTable').addEventListener('input',editRow);
  byId('mtTable').addEventListener('click',event=>{
   const button=event.target.closest('[data-mt-save-row]');if(button)void saveRow(button.dataset.mtSaveRow);
  });
  function point(event){
   const target=event.target.closest('[data-mt-point]');if(!target||!current())return;
   const row=active.visibleRows[Number(target.dataset.mtPoint)];if(!row)return;
   const detail=byId('mtPointDetail');detail.hidden=false;
   detail.textContent=[row.date,row.facilityName,row.receipt,row.displayValue+(row.unit?' '+row.unit:''),row.basisLabel,row.standardOxygen?'표준산소 '+oxygenLabel(row.standardOxygen):''].filter(Boolean).join(' · ');
  }
  byId('mtChart').addEventListener('click',point);byId('mtChart').addEventListener('focusin',point);
  byId('mtChart').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();point(event);}});
  return dialog;
 }
 function closeFacilityMenu(restoreFocus=false){
  byId('mtFacilityMenu').hidden=true;byId('mtFacilityToggle').setAttribute('aria-expanded','false');
  byId('mtFacilityQuery').removeAttribute('aria-activedescendant');
  if(restoreFocus)byId('mtFacilityToggle').focus({preventScroll:true});
 }
 function wireFacilityPicker(){
  const field=byId('mtFacility'),toggle=byId('mtFacilityToggle'),menu=byId('mtFacilityMenu');
  const input=byId('mtFacilityQuery'),list=byId('mtFacilityOptions'),wrap=toggle.closest('.mt-facility-field');
  let cursor=-1,composing=false;
  function highlight(i){
   const entries=list.querySelectorAll('[role=option]');cursor=i;
   entries.forEach((entry,n)=>entry.classList.toggle('mt-highlight',n===i));
   if(!entries[i]){input.removeAttribute('aria-activedescendant');return;}
   input.setAttribute('aria-activedescendant',entries[i].id);
   const bounds=list.getBoundingClientRect(),position=entries[i].getBoundingClientRect();
   if(position.top<bounds.top)list.scrollTop-=bounds.top-position.top;
   else if(position.bottom>bounds.bottom)list.scrollTop+=position.bottom-bounds.bottom;
  }
  function populate(opening=false){
   const words=input.value.trim().split(/\s+/).map(searchKey).filter(Boolean);
   const matches=Array.from(field.options).filter(o=>words.every(word=>searchKey(o.textContent).includes(word)));
   list.innerHTML=matches.map((o,i)=>'<button type="button" tabindex="-1" role="option" class="mt-facility-option" id="mtFacilityOption'+i+'" data-facility="'+esc(o.value)+'" aria-selected="'+(o.value===field.value)+'">'+esc(o.textContent)+'</button>').join('')||
    '<p class="mt-empty" role="status">일치하는 설비가 없습니다.</p>';
   highlight(opening?matches.findIndex(o=>o.value===field.value):-1);
  }
  function showMenu(){
   if(!current()||field.disabled)return;
   input.value='';menu.hidden=false;toggle.setAttribute('aria-expanded','true');
   populate(true);input.focus({preventScroll:true});
  }
  function commit(entry){
   if(!entry||!current()||field.disabled)return;
   const previous=field.value;field.value=entry.dataset.facility;
   closeFacilityMenu(true);
   if(previous!==field.value){
    field.dispatchEvent(new Event('change'));
    if(active.inline)window.DF_NAVIGATION_GUARD?.changed({persist:true});
   }
  }
  toggle.addEventListener('click',()=>{if(menu.hidden)showMenu();else closeFacilityMenu(true);});
  toggle.addEventListener('keydown',event=>{
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();showMenu();}
  });
  input.addEventListener('compositionstart',()=>{composing=true;});
  input.addEventListener('compositionend',()=>{composing=false;populate();});
  input.addEventListener('input',event=>{if(!composing&&!event.isComposing)populate();});
  input.addEventListener('keydown',event=>{
   if(composing||event.isComposing||event.keyCode===229)return;
   const entries=list.querySelectorAll('[role=option]'),last=entries.length-1;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeFacilityMenu(true);return;}
   if(event.key==='Enter'){event.preventDefault();commit(entries[cursor<0?0:cursor]);return;}
   if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
   event.preventDefault();
   if(last<0)return;
   highlight(event.key==='ArrowDown'?(cursor>=last?0:cursor+1):(cursor<=0?last:cursor-1));
  });
  list.addEventListener('mousedown',event=>{if(event.target.closest('[role=option]'))event.preventDefault();});
  list.addEventListener('click',event=>commit(event.target.closest('[role=option]')));
  wrap.addEventListener('focusout',event=>{if(!menu.hidden&&!wrap.contains(event.relatedTarget))closeFacilityMenu();});
 }
 function syncFacilityPicker(){
  const field=byId('mtFacility'),toggle=byId('mtFacilityToggle');
  active.facility=field.value;toggle.disabled=field.disabled;
  byId('mtFacilityValue').textContent=field.selectedOptions[0]?.textContent||
   (dialog.getAttribute('aria-busy')==='true'?'설비 불러오는 중':'표시할 설비 없음');
  if(!byId('mtFacilityMenu').hidden)closeFacilityMenu();
 }
 function syncPeriodButton(){
  const button=byId('mtAddPeriod');
  button.hidden=!canEdit();
  button.disabled=!active?.entriesReady||!canEdit()||dialog.getAttribute('aria-busy')==='true'||
   !byId('mtFacility').options.length||!window.DFMeasurementTrendPeriod;
 }
 function openPeriodEntry(){
  const s=active,trigger=byId('mtAddPeriod');
  if(!current(s)||trigger.disabled||!canEdit()||!s.entriesReady)return;
  if(s.savingNotes.size||s.axisSaving||s.drafts.size){
   status('편집 중인 행과 축 설정을 저장한 뒤 기간을 추가해주세요.');return;
  }
  const facilities=allFacilityOptions(s).filter(f=>facilityIncluded(s,f.id));
  if(!facilities.length)return;
  const site=boardCurrent()?board.sites.find(site=>site.company.OnlineId===s.companyId):null;
  window.DFMeasurementTrendPeriod.open({
   trigger,companyName:site?.label||text(s.company.Name||s.company.name),facilities,
   facilityId:byId('mtFacility').value,item:byId('mtItem').value,unit:byId('mtUnit').value,rows:s.rows,
   isCurrent:()=>current(s),canEdit:()=>current(s)&&canEdit(),
   async save(records){
    if(!current(s)||!canEdit()||!s.entriesReady||!s.targets.includedCompany(s.company)||
      records.some(record=>!facilities.some(f=>f.id===record.facilityId)||!facilityIncluded(s,record.facilityId))){
     throw Error('사업장과 설비의 추이 대상 설정을 다시 확인해주세요.');
    }
    await s.entries.addManual(records);
   },
   async onSaved({facilityId,item,unit,from,to,count}){
    if(!current(s))return;
    const range=s.range;
    if(range?.from&&(from<range.from||to>range.to)){
     byId('mtMode').value='custom';
     byId('mtFrom').value=from<range.from?from:range.from;
     byId('mtTo').value=to>range.to?to:range.to;
    }else if(range){
     // Keep the applied period if the toolbar currently has unapplied edits.
     if(!range.from)byId('mtMode').value='all';
     else if(/^\d{4}년$/.test(range.label)){
      byId('mtMode').value='year';byId('mtYear').value=range.from.slice(0,4);
     }else{byId('mtMode').value='custom';byId('mtFrom').value=range.from;byId('mtTo').value=range.to;}
    }
    periodControls();
    await query({facility:facilityId,item,unit});
    if(current(s)&&!byId('mtStatus').textContent)status('과거 측정값 '+count+'건을 추가했습니다.');
   }
  });
 }
 function periodControls(){
  const mode=byId('mtMode').value;
  byId('mtYearLabel').hidden=mode!=='year';byId('mtYear').disabled=mode!=='year';
  for(const key of ['From','To']){byId('mt'+key+'Label').hidden=mode!=='custom';byId('mt'+key).disabled=mode!=='custom';}
 }
 function status(message,error=false){byId('mtStatus').textContent=message;byId('mtStatus').classList.toggle('mt-error',error);}
 function busy(value){
  dialog.setAttribute('aria-busy',String(value));
  for(const id of ['mtQuery','mtRefresh'])byId(id).disabled=value;
  for(const id of ['mtFacility','mtItem','mtUnit'])byId(id).disabled=value||!byId(id).options.length;
  syncFacilityPicker();syncPeriodButton();
  if(value)byId('mtAxisControls').hidden=true;
  outputDisabled(value||!active?.visibleRows.length);
 }
 function clearResult(){
  for(const id of ['mtFacility','mtItem','mtUnit']){byId(id).innerHTML='';byId(id).disabled=true;}
  closeFacilityMenu();byId('mtFacilityOptions').replaceChildren();
  outputDisabled(true);byId('mtChart').innerHTML='<p class="mt-empty">조회할 자료를 불러오고 있습니다.</p>';
  byId('mtTable').querySelector('tbody').innerHTML='';byId('mtRange').textContent='';byId('mtCount').textContent='';
  byId('mtPage').textContent='';byId('mtPrev').disabled=true;byId('mtNext').disabled=true;
  byId('mtPointDetail').hidden=true;
 }
 async function query(wantedOverride={}){
  const s=active;if(!current(s)){close(false);return;}
  const mode=byId('mtMode').value,year=byId('mtYear').value;
  let range;try{range=dateRange(mode,year,byId('mtFrom').value,byId('mtTo').value);}catch(error){status(error.message,true);return;}
  if(s.savingNotes.size||s.axisSaving){status('저장 중입니다. 완료 후 다시 조회해주세요.');return;}
  if(s.drafts.size){
   if(!window.confirm('저장하지 않은 행이 있습니다. 변경 내용을 버리고 다시 조회할까요?'))return;
   s.drafts.clear();
  }
  const token=++s.request;const wanted={facility:byId('mtFacility').value||s.facility,item:byId('mtItem').value,unit:byId('mtUnit').value,...wantedOverride};
  s.rows=[];s.facilities=[];s.visibleRows=[];s.entriesReady=false;s.legacyNotes=false;s.settingsReady=false;clearResult();busy(true);status('설비별 성적서와 분석값을 불러오는 중입니다.');
  try{
   const loaded=await s.store.load({company:s.company,from:range.from,to:range.to,includeSaved:true,onFacilities:facilities=>{
    if(current(s)&&token===s.request){s.facilities=facilities;refreshFacilities(wanted);}
   }});
   if(!current(s)){if(active===s)close(false);return;}if(token!==s.request)return;
   s.companyId=loaded.companyIdAliases[0];
   s.facilities=loaded.facilities||s.company.Facilities||s.company.facilities||[];
   const scope={companyIdAliases:loaded.companyIdAliases,facilities:s.facilities,includeSaved:true,isRetired:row=>!!window.DF_RECEIPT_RETIREMENT?.isRetired(row)};
   const saved=model().buildRows(loaded.reports,scope).rows;
   let analyzed=[],analysisWarning='';
   try{
    analyzed=window.DFMeasurementTrendAnalysis.buildRows(loaded.sources||[],{
     ...scope,model:model(),reports:loaded.reports,reportRows:saved,onWarning:message=>{analysisWarning=message;}
    });
   }catch(error){analysisWarning=error.message||'연결된 분석값을 불러오지 못했습니다.';}
   const originals=saved.concat(analyzed).filter(row=>(!range.from||row.date>=range.from)&&(!range.to||row.date<=range.to));
   let manual=[],settingsWarning='',entriesWarning='',defaultsAttempted=false;
   // Prior versions kept report notes and axis settings together. Hydrate
   // those notes before applying the newer per-row overrides.
   async function loadDefaults(manualRows){
    if(!current(s)||token!==s.request)return;
    defaultsAttempted=true;
    try{
     if(!s.settings)throw Error('축 설정과 기존 비고 기능을 불러오지 못했습니다.');
     await s.settings.load(originals.concat(manualRows));
     if(current(s)&&token===s.request)s.settingsReady=true;
    }catch(error){settingsWarning=text(error.message)||'축 설정과 기존 비고를 불러오지 못했습니다.';}
   }
   try{
    if(!s.entries)throw Error('추이표 편집 기능을 불러오지 못했습니다. 배포 파일을 확인해주세요.');
    manual=await s.entries.load({companyId:s.companyId,rows:originals,from:range.from,to:range.to,loadDefaults});
    if(!current(s)||token!==s.request)return;
    s.entriesReady=true;
   }catch(error){
    if(!current(s)||token!==s.request)return;
    entriesWarning=text(error.message)||'추이표 편집값을 불러오지 못했습니다.';
    s.legacyNotes=['42P01','42703','PGRST204','PGRST205'].includes(error.code);
    if(!defaultsAttempted)await loadDefaults([]);
   }
   if(!current(s)||token!==s.request)return;
   s.rows=originals.concat(manual).sort((a,b)=>a.date.localeCompare(b.date)||compare(a.receipt,b.receipt)||a.id.localeCompare(b.id));
   s.range=range;s.page=1;
   if(s.inline)syncBoardYear(range,mode,year);
   s.byRowId=new Map(s.rows.map(row=>[row.id,row]));
   refreshFacilities(wanted);render();
   const empty=byId('mtFacility').options.length&&!s.rows.some(row=>facilityIncluded(s,row.facilityId))?'선택한 기간에 저장된 측정값이 없습니다.':'';
   const warnings=[loaded.warning,analysisWarning,settingsWarning,entriesWarning].filter(Boolean);
   status([...warnings,empty].filter(Boolean).join(' '),warnings.length>0);
  }catch(error){if(!current(s)){if(active===s)close(false);return;}if(token===s.request){status(error.message||'자료를 불러오지 못했습니다. 다시 조회해주세요.',true);byId('mtChart').innerHTML='<p class="mt-empty">새로고침을 눌러 다시 불러올 수 있습니다.</p>';}}
  finally{if(current(s)&&token===s.request)busy(false);}
 }
 function allFacilityOptions(s=active){
  const facilities=new Map();
  for(const facility of s?.facilities||[]){
   const id=text(facility.OnlineId||facility.id||facility.Id||facility.legacy_id);
   if(id)facilities.set(id,text(facility.FacilityName||facility.PreventionFacility||facility.EmissionFacility||facility.name)||'시설명 미기재');
  }
  for(const row of s?.rows||[])if(row.facilityId&&!facilities.has(row.facilityId))facilities.set(row.facilityId,row.facilityName);
  const list=[...facilities].sort((a,b)=>compare(a[1],b[1])||compare(a[0],b[0]));
  const counts=new Map(),ordinals=new Map();
  for(const [,name] of list)counts.set(name,(counts.get(name)||0)+1);
  return list.map(([id,name])=>{
   const ordinal=(ordinals.get(name)||0)+1;ordinals.set(name,ordinal);
   return {id,name,label:counts.get(name)>1?name+' ('+ordinal+')':name};
  });
 }
 function facilityIncluded(s,facilityId){
  return s.targets.includedFacility(s.companyId,facilityId);
 }
 function refreshFacilities(wanted={}){
  const list=allFacilityOptions().filter(entry=>facilityIncluded(active,entry.id));
  const measured=new Set(active.rows.map(row=>row.facilityId)),field=byId('mtFacility');
  const choice=list.some(entry=>entry.id===wanted.facility)||wanted.facility==='*'&&list.length>1?wanted.facility:
   (list.find(entry=>measured.has(entry.id))||list[0])?.id||'';
  field.innerHTML=list.map(entry=>option(entry.id,entry.label,entry.id===choice)).join('')+
   (list.length>1?option('*','전체 시설 비교',choice==='*'):'');
  syncFacilityPicker();refreshItems(wanted);
 }
 function facilityRows(){
  const field=byId('mtFacility'),chosen=field.value;
  if(!chosen)return [];
  const ids=chosen==='*'?Array.from(field.options,o=>o.value).filter(id=>id!=='*'):[chosen];
  const included=new Set(ids.filter(id=>facilityIncluded(active,id)));
  return active.rows.filter(row=>included.has(row.facilityId));
 }
 function refreshItems(wanted={}){
  const old=wanted.item||byId('mtItem').value,items=[...new Set(facilityRows().map(row=>row.item))].sort((a,b)=>(a==='먼지'?-1:b==='먼지'?1:compare(a,b)));
  const chosen=items.includes(old)?old:items[0];byId('mtItem').innerHTML=items.map(item=>option(item,item,item===chosen)).join('');refreshUnits(wanted);
 }
 function refreshUnits(wanted={}){
  const old=wanted.unit??byId('mtUnit').value,units=[...new Set(facilityRows().filter(row=>row.item===byId('mtItem').value).map(row=>row.unitKey))].sort(compare);
  const chosen=units.includes(old)?old:units[0];byId('mtUnit').innerHTML=units.map(unit=>option(unit,unit||'단위 미기재',unit===chosen)).join('');
 }
 function filtered(){return active?facilityRows().filter(row=>row.item===byId('mtItem').value&&row.unitKey===byId('mtUnit').value):[];}
 function oxygenLabel(value){const raw=text(value);if(!raw)return '미기재';return /[%％]$/.test(raw)||model().number(raw)===null?raw:raw+'%';}
 function seriesKey(row){
  const oxygen=text(row.standardOxygen).replace(/\s*[%％]\s*$/,'');
  return JSON.stringify([row.facilityId,row.basis,model().number(oxygen)??oxygen]);
 }
 function valueLabel(value){return new Intl.NumberFormat('ko-KR',{maximumSignificantDigits:14}).format(value);}
 function autoAxis(rows){
  let min=0,max=0;
  for(const row of rows)if(Number.isFinite(row.value)){min=Math.min(min,row.value);max=Math.max(max,row.value);}
  if(max===min)max=min+1;
  const rough=(max-min)/4,unit=10**Math.floor(Math.log10(rough));
  const step=([1,2,2.5,5,10].find(value=>value>=rough/unit)||10)*unit;
  return {min:Math.floor(min/step)*step,max:Math.ceil(max/step)*step,step};
 }
 function savedAxis(){
  return active?.settingsReady?active.settings.axis(byId('mtItem').value,byId('mtUnit').value):null;
 }
 function refreshAxis(rows){
  const panel=byId('mtAxisControls'),custom=savedAxis(),axis=custom||autoAxis(rows);
  panel.hidden=!rows.length;
  const editable=!!(active.settingsReady&&canEdit()&&!active.axisSaving&&rows.length);
  for(const key of ['Min','Max','Step']){
   const field=byId('mtAxis'+key);
   field.value=Number(axis[key.toLowerCase()].toPrecision(14));field.disabled=!editable;
  }
  byId('mtAxisSave').disabled=!editable;
  byId('mtAxisAuto').disabled=!editable||!custom;
 }
 async function saveAxis(reset){
  const s=active;if(!current(s)||!s.settingsReady||s.axisSaving||!canEdit())return;
  const item=byId('mtItem').value,unit=byId('mtUnit').value;
  const input=reset?null:{min:byId('mtAxisMin').value,max:byId('mtAxisMax').value,step:byId('mtAxisStep').value};
  s.axisSaving=true;byId('mtAxisSave').disabled=true;byId('mtAxisAuto').disabled=true;
  try{
   await s.settings.saveAxis(item,unit,input);
   if(!current(s))return;
   s.axisSaving=false;render();
   status(item+' 세로축을 '+(reset?'자동 범위로 변경했습니다.':'저장했습니다.'));
  }catch(error){
   if(!current(s))return;
   s.axisSaving=false;byId('mtAxisSave').disabled=!canEdit();byId('mtAxisAuto').disabled=!canEdit()||!savedAxis();
   status(error.message||'세로축을 저장하지 못했습니다.',true);
  }
 }
 function pointLabels(points,left,top,right,bottom){
  if(!points.length)return '';
  // A small occupancy grid keeps labels off markers and one another, even for
  // many readings on the same day. All readings remain accessible in the table.
  const cell=4,cols=Math.ceil((right-left)/cell),rows=Math.ceil((bottom-top)/cell);
  if(cols<1||rows<1)return '';
  const occupied=new Uint8Array(cols*rows);
  function box(x1,y1,x2,y2,mark){
   const startX=Math.max(0,Math.floor((x1-left)/cell)),endX=Math.min(cols-1,Math.floor((x2-left)/cell));
   const startY=Math.max(0,Math.floor((y1-top)/cell)),endY=Math.min(rows-1,Math.floor((y2-top)/cell));
   for(let y=startY;y<=endY;y++)for(let x=startX;x<=endX;x++){
    const offset=y*cols+x;
    if(mark)occupied[offset]=1;
    else if(occupied[offset])return false;
   }
   return true;
  }
  for(const p of points)box(p.x-4,p.y-4,p.x+4,p.y+4,true);
  const fontSize=11,measure=document.createElement('canvas').getContext?.('2d');
  if(measure)measure.font=fontSize+'px sans-serif';
  let labels='';
  for(const p of points){
   const labelWidth=measure?measure.measureText(p.text).width:String(p.text).length*fontSize;
   const halfWidth=Math.ceil(labelWidth/2)+2;
   if(halfWidth*2>right-left)continue;
   const offsets=[[0,-13],[0,22],[halfWidth+9,4],[-halfWidth-9,4]];
   for(const [dx,dy] of offsets){
    const x=Math.max(left+halfWidth,Math.min(right-halfWidth,p.x+dx)),y=p.y+dy;
    const bounds=[x-halfWidth,y-fontSize,x+halfWidth,y+3];
    if(bounds[1]<top||bounds[3]>bottom||!box(...bounds,false))continue;
    box(...bounds,true);
    labels+='<text class="mt-point-value" x="'+x.toFixed(2)+'" y="'+y.toFixed(2)+'">'+esc(p.text)+'</text>';
    break;
   }
  }
  return '<g pointer-events="none" aria-hidden="true" text-anchor="middle" font-family="sans-serif" font-size="'+fontSize+'" fill="#637784" stroke="white" stroke-width="2" paint-order="stroke fill">'+labels+'</g>';
 }
 function chartMarkup(rows,dimensions={}){
  const numeric=rows.filter(row=>row.value!==null);if(!numeric.length)return '<p class="mt-empty">숫자로 표시할 측정값이 없습니다. 아래 표에서 입력값을 확인해주세요.</p>';
  const groups=new Map();
  rows.forEach((row,index)=>{
   const key=seriesKey(row);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({row,index});
  });
  const W=dimensions.width||1000,H=dimensions.height||425,L=W<450?65:83,R=W<450?44:57,T=H<250?18:28,B=H<250?35:56,width=W-L-R,height=H-T-B;
  const first=Date.parse(rows[0].date+'T00:00:00Z'),last=Date.parse(rows[rows.length-1].date+'T00:00:00Z');
  const {min, max, step}=savedAxis()||autoAxis(rows);
  const x=row=>L+(first===last?width/2:(Date.parse(row.date+'T00:00:00Z')-first)/(last-first)*width);
  const y=value=>T+(max-value)/(max-min)*height;
  let svg='<svg viewBox="0 0 '+W+' '+H+'" role="group" aria-labelledby="mtSvgTitle" aria-describedby="mtSvgDesc"><title id="mtSvgTitle">'+esc(byId('mtItem').value)+' 측정 추이</title><desc id="mtSvgDesc">가로축은 측정일, 세로축은 '+esc(byId('mtUnit').value||'단위 미기재')+'입니다. 상세 값은 아래 표에서 확인할 수 있습니다.</desc>';
  svg+='<defs><clipPath id="mtPlotClip"><rect x="'+(L-5)+'" y="'+(T-5)+'" width="'+(width+10)+'" height="'+(height+10)+'"/></clipPath></defs>';
  const grid=[];
  for(let i=0;i<101;i++){
   const tick=min+step*i;
   if(tick>=max-step*1e-8)break;
   grid.push(tick);
  }
  grid.push(max);
  const every=Math.max(1,Math.ceil((grid.length-1)/Math.max(1,Math.floor(height/28))));
  grid.forEach((value,index)=>{
   const pos=y(value);
   svg+='<line class="mt-grid" x1="'+L+'" y1="'+pos+'" x2="'+(W-R)+'" y2="'+pos+'"/>';
   if(index===grid.length-1||index%every===0&&(index===0||y(value)-T>=15))svg+='<text class="mt-axis" x="'+(L-10)+'" y="'+(pos+5)+'" text-anchor="end">'+esc(valueLabel(value))+'</text>';
  });
  const days=[...new Set(rows.map(row=>row.date))],tickCount=Math.max(2,Math.min(6,Math.floor(width/100)+1));
  const ticks=days.length<=tickCount?days:Array.from({length:tickCount},(_,i)=>days[Math.round((days.length-1)*i/(tickCount-1))]);
  for(const day of ticks){const pos=x({date:day});svg+='<text class="mt-axis" x="'+pos+'" y="'+(H-Math.round(B/2))+'" text-anchor="middle">'+esc(day)+'</text>';}
  let groupIndex=0;
  const labelPoints=[];
  svg+='<g clip-path="url(#mtPlotClip)">';
  for(const points of groups.values()){
   const color=colors[groupIndex%colors.length],dash=groupIndex>=colors.length?' stroke-dasharray="6 3"':'';groupIndex++;
   let previous=null,gap=false,path='',bridges='';
   for(const {row} of points){
    if(row.value===null){gap=true;continue;}
    const pos=x(row).toFixed(2)+' '+y(row.value).toFixed(2);
    if(previous&&gap)bridges+=' M'+previous+' L'+pos;
    path+=(previous&&!gap?' L':' M')+pos;previous=pos;gap=false;
   }
   if(path)svg+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linejoin="round"'+dash+'/>';
   if(bridges)svg+='<path d="'+bridges+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-dasharray="4 5"/>';
   for(const {row,index} of points){
    if(row.value===null||row.value<min||row.value>max)continue;
    const label=[row.date,row.facilityName,row.displayValue,row.unit,row.receipt].filter(Boolean).join(' · ');
    labelPoints.push({x:x(row),y:y(row.value),text:row.displayValue});
    svg+='<circle cx="'+x(row).toFixed(2)+'" cy="'+y(row.value).toFixed(2)+'" r="4.5" fill="'+color+'" stroke="white" stroke-width="1.4" tabindex="0" role="button" aria-label="'+esc(label)+'" data-mt-point="'+index+'"><title>'+esc(label)+'</title></circle>';
   }
  }
  svg+='</g>';
  svg+=pointLabels(labelPoints,L,T,W-R,H-B);
  const outside=numeric.filter(row=>row.value<min||row.value>max).length;
  if(outside)svg+='<text class="mt-axis" x="'+(W-R)+'" y="'+(T-11)+'" text-anchor="end">세로축 범위 밖 '+outside+'건</text>';
  return svg+'</svg>';
 }
 function renderChart(){
  const chart=byId('mtChart'),rows=active.visibleRows;
  const width=Math.max(240,chart.clientWidth||750),height=Math.max(120,chart.clientHeight||180);
  active.chartWidth=chart.clientWidth;active.chartHeight=chart.clientHeight;
  chart.innerHTML=rows.length?chartMarkup(rows,{width,height}):'<p class="mt-empty">'+
   (byId('mtFacility').options.length?'선택한 조건에 측정값이 없습니다.':'조회할 설비가 없습니다.')+'</p>';
 }
 function render(){
  if(!current())return;
  const rows=filtered();active.visibleRows=rows;
  byId('mtChartTitle').textContent=[byId('mtItem').value||'측정값',byId('mtUnit').value].filter(Boolean).join(' · ');
  const site=active.inline?board?.sites.find(site=>site.company.OnlineId===active.company.OnlineId):null;
  byId('mtRange').textContent=[site?.label,active.range?.label].filter(Boolean).join(' · ');
  const analysisCount=rows.filter(row=>row.sourceOnly).length,manualCount=rows.filter(row=>row.manual).length;
  byId('mtCount').textContent=rows.length+'건 · 그래프 '+rows.filter(row=>row.value!==null).length+'점'+
   (analysisCount?' · 분석서 '+analysisCount+'건':'')+(manualCount?' · 직접 입력 '+manualCount+'건':'');
  renderChart();
  byId('mtPointDetail').hidden=true;
  outputDisabled(!rows.length);
  for(const id of ['mtFacility','mtItem','mtUnit'])byId(id).disabled=!byId(id).options.length;
  syncFacilityPicker();refreshAxis(rows);syncPeriodButton();
  renderTable();
 }
 function editingKey(s,row){
  if(!canEdit())return null;
  if(s.entriesReady)return s.entries.rowKey(row);
  return s.legacyNotes&&s.settingsReady?s.settings.noteKey(row):null;
 }
 function rowValues(row){
  return {limitText:text(row.limitText),standardOxygen:text(row.standardOxygen),note:String(row.note??'')};
 }
 function rowEditCells(row){
  const s=active,key=editingKey(s,row);
  const limits='<td>'+esc(row.limitText||'—')+'</td><td>'+esc(oxygenLabel(row.standardOxygen))+'</td>';
  if(!key)return limits+'<td class="mt-note-read">'+esc(row.note||'—')+'</td>';
  const dirty=s.drafts.has(key),pending=s.savingNotes.has(key),values=s.drafts.get(key)||rowValues(row);
  const id=esc(row.id),label=esc([row.date,row.facilityName,row.item].join(' '))+' ',disabled=pending?' disabled':'';
  const input=(name,title,placeholder,attrs)=>'<td><input type="text" class="mt-meta-input" data-mt-field="'+name+'" aria-label="'+label+title+'" placeholder="'+placeholder+'" value="'+esc(values[name])+'" '+attrs+disabled+'></td>';
  const fields=s.entriesReady?input('limitText','허용기준','—','maxlength="80"')+
   input('standardOxygen','표준산소 (%)','미기재','maxlength="80" inputmode="decimal" title="표준산소 (%)"'):limits;
  return fields+'<td><div class="mt-note-edit"><textarea rows="1" maxlength="2000" aria-label="'+label+'비고 · 특이사항" data-mt-field="note" data-mt-note="'+id+'"'+disabled+'>'+esc(values.note)+'</textarea><button type="button" data-mt-save-row="'+id+'" data-mt-save-note="'+id+'"'+(!dirty||pending?' disabled':'')+'>'+(pending?'저장 중':'저장')+'</button></div></td>';
 }
 function editRow(event){
  const s=active,field=event.target.closest('[data-mt-field]');
  if(!field||!current(s))return;
  const tr=field.closest('[data-mt-row]'),row=tr&&s.byRowId.get(tr.dataset.mtRow);
  if(!row)return;
  const key=editingKey(s,row),name=field.dataset.mtField;
  if(!key||s.savingNotes.has(key)||!s.entriesReady&&name!=='note')return;
  const before=rowValues(row),values={...(s.drafts.get(key)||before),[name]:field.value};
  const dirty=Object.keys(before).some(field=>before[field]!==values[field]);
  if(dirty)s.drafts.set(key,values);else s.drafts.delete(key);
  tr.querySelector('[data-mt-save-row]').disabled=!dirty;
 }
 async function saveRow(id){
  const s=active;if(!current(s))return;
  const row=s.byRowId.get(id);if(!row)return;
  const key=editingKey(s,row),draft=s.drafts.get(key);
  if(!key||!draft||s.savingNotes.has(key))return;
  s.savingNotes.add(key);refreshTableRow(row);
  try{
   if(s.entriesReady)await s.entries.saveRow(row,draft);
   else await s.settings.saveNote(row,draft.note);
   if(!current(s))return;
   s.drafts.delete(key);renderChart();byId('mtPointDetail').hidden=true;status('행의 변경 내용을 저장했습니다.');
  }catch(error){if(current(s))status(error.message||'변경 내용을 저장하지 못했습니다.',true);}
  finally{s.savingNotes.delete(key);if(current(s))refreshTableRow(row);}
 }
 function tableRow(row){
  return '<tr data-mt-row="'+esc(row.id)+'"><td>'+esc(row.date)+'</td><td>'+esc(row.receipt||'—')+'</td><td class="mt-facility-cell">'+esc(row.facilityName)+'</td><td class="mt-value" title="'+esc(row.basisLabel)+'">'+esc(row.displayValue||'—')+'</td><td>'+esc(row.unit||'미기재')+'</td>'+rowEditCells(row)+'</tr>';
 }
 function refreshTableRow(row){
  const target=Array.from(byId('mtTable').tBodies[0].rows).find(tr=>tr.dataset.mtRow===row.id);
  if(target)target.outerHTML=tableRow(row);
 }
 function renderTable(){
  const rows=filtered().slice().reverse(),pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));active.page=Math.max(1,Math.min(active.page,pages));
  const page=rows.slice((active.page-1)*PAGE_SIZE,active.page*PAGE_SIZE);
  byId('mtTable').querySelector('tbody').innerHTML=page.length?page.map(tableRow).join(''):'<tr><td colspan="8" class="mt-empty">조회된 측정값이 없습니다.</td></tr>';
  byId('mtPage').textContent=active.page+' / '+pages;byId('mtPrev').disabled=active.page<=1;byId('mtNext').disabled=active.page>=pages;
 }
 function csvText(rows){
  const cell=value=>{let raw=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(raw))raw="'"+raw;return '"'+raw.replace(/"/g,'""')+'"';};
  const columns=['측정일','접수번호','시설','측정항목','측정값','단위','허용기준','표준산소','표시기준','비고 · 특이사항'];
  return '\ufeff'+[columns,...rows.map(row=>[row.date,row.receipt,row.facilityName,row.item,row.displayValue,row.unit,row.limitText,row.standardOxygen,row.basisLabel,row.note])].map(row=>row.map(cell).join(',')).join('\r\n');
 }
 function outputDisabled(value){for(const id of ['mtCsv','mtPreview','mtPdf','mtPrint'])byId(id).disabled=value;}
 function exportReport(action){
  const s=active;if(!current(s)||!s.visibleRows.length)return;
  if(!window.DFMeasurementTrendOutput){status('출력 기능을 불러오지 못했습니다. 새로고침해주세요.',true);return;}
  const chart=document.createElement('div');chart.innerHTML=chartMarkup(s.visibleRows,{width:760,height:415});
  void window.DFMeasurementTrendOutput.open({company:text(s.company.Name||s.company.name)||'업체',
   facility:byId('mtFacility').selectedOptions[0]?.textContent||'시설',item:byId('mtItem').value,unit:byId('mtUnit').value,
   period:s.range?.label||'',rows:s.visibleRows.map(row=>({...row})),
   chart,isCurrent:()=>current(s)},action);
 }
 function downloadCsv(){
  if(!current())return;const rows=filtered();if(!rows.length)return;
  const blob=new Blob([csvText(rows)],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=(text(active.company.Name||active.company.name)||'업체').replace(/[\\/:*?"<>|]/g,'_')+'_측정추이_'+text(active.range?.label).replace(/[^0-9가-힣-]/g,'_')+'.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function close(restore=true){
  if(restore&&active?.savingNotes.size){status('행 저장이 끝난 뒤 닫아주세요.');return;}
  if(restore&&active?.drafts.size&&!window.confirm('저장하지 않은 행이 있습니다. 닫으시겠습니까?'))return;
  window.DFMeasurementTrendPeriod?.close(true);window.DFMeasurementTrendOutput?.close();
  const previous=active;previous?.chartObserver?.disconnect();active=null;serial++;directRequest++;if(!dialog)return;
  if(dialog.open)dialog.close();dialog.remove();dialog=null;
  if(restore&&previous?.trigger?.isConnected)previous.trigger.focus();
 }
 async function viewerTargets(){
  if(boardCurrent()&&board.loaded&&board.targets)return board.targets;
  const session=client(),owner=text(user()?.id);
  if(!window.DFMeasurementTrendTargets)throw Error('조회 대상 설정을 불러오지 못했습니다. 새로고침해주세요.');
  const targets=window.DFMeasurementTrendTargets.create({client:session,isCurrent:()=>can()&&client()===session&&text(user()?.id)===owner,canEdit});
  await targets.load();return targets;
 }
 async function directCompany(company,targets){
  if(!company||company.ContractOnly)return null;
  if(targets.includedCompany(company))return company;
  const aliases=model()?.companyAliases(company)||[];
  if(aliases.length!==1||company.OnlineId||company.online_id)return null;
  const session=client(),owner=text(user()?.id);
  const store=window.DFMeasurementTrendStore.create({client:session,userId:owner,can,isCurrent:()=>can()&&client()===session&&text(user()?.id)===owner});
  const sites=boardCurrent()&&board.loaded?board.sites.map(site=>site.company):
   await store.listCompanies({includeIds:targets.addedCompanyIds()});
  const match=sites.find(site=>site.Id===aliases[0]&&targets.includedCompany(site));
  return match?{...company,OnlineId:match.OnlineId,Name:company.Name||company.name||match.Name}:null;
 }
 async function open(company,trigger){
  const request=++directRequest;
  if(!can()){window.alert('업체현황과 성적서의 조회 권한을 확인해주세요.');return;}
  let targets;
  try{targets=await viewerTargets();company=await directCompany(company,targets);}
  catch(error){if(request===directRequest&&can())window.alert(error.message||'조회 대상을 불러오지 못했습니다.');return;}
  if(request===directRequest&&can())return openViewer(company,trigger,null,'',targets);
 }
 function openInline(company,host,initialFacility=''){directRequest++;return openViewer(company,null,host,initialFacility,board.targets);}
 async function openViewer(company,trigger,host,initialFacility,targets){
  if(!can()){window.alert('업체현황과 성적서의 조회 권한을 확인해주세요.');return;}
  if(!model()||!window.DFMeasurementTrendStore?.companyGroup||!targets){window.alert('측정 추이 기능을 불러오지 못했습니다. 새로고침해주세요.');return;}
  if(!company||company.ContractOnly||!targets.includedCompany(company)){window.alert('추이표에 등록된 사업장을 선택해주세요.');return;}
  if(active)close(false);makeViewer(host);
  const s={inline:!!host,targets,companyId:text(company.OnlineId||company.online_id||company.id||company.Id),facility:initialFacility,editable:canEdit(),settingsReady:false,byRowId:new Map(),drafts:new Map(),savingNotes:new Set(),axisSaving:false,id:++serial,client:client(),owner:text(user().id),company:JSON.parse(JSON.stringify(company)),trigger,rows:[],facilities:[],visibleRows:[],request:0,page:1,range:null};
  active=s;
  if(window.ResizeObserver){
   s.chartObserver=new ResizeObserver(()=>{
    if(current(s)&&s.visibleRows.length&&(s.chartWidth!==byId('mtChart').clientWidth||s.chartHeight!==byId('mtChart').clientHeight))renderChart();
   });
   s.chartObserver.observe(byId('mtChart'));
  }
  s.settings=window.DFMeasurementTrendSettings?.create({client:s.client,isCurrent:()=>current(s),canEdit});
  s.entries=window.DFMeasurementTrendEntries?.create({client:s.client,isCurrent:()=>current(s),canEdit});
  s.store=window.DFMeasurementTrendStore.create({client:s.client,userId:s.owner,isCurrent:()=>current(s),can,isIncluded:row=>{
   if(!targets.includedCompany(row))return false;
   s.companyId=text(row.OnlineId)||s.companyId;return true;
  }});
  if(!host)byId('mtCompany').textContent=text(company.Name||company.name);
  const selectedYear=host&&/^\d{4}$/.test(board.year)?board.year:'',year=selectedYear||koreaYear();
  byId('mtMode').value=selectedYear?'year':'all';byId('mtAxisControls').open=false;byId('mtYear').value=year;byId('mtFrom').value=year+'-01-01';byId('mtTo').value=year+'-12-31';periodControls();clearResult();
  if(!host){dialog.showModal();byId('mtClose').focus();}
  await query();
 }
 async function bindCompanyEditor(container,company){
  const head=container?.querySelector('.v12063-company-dates .v75-facility-head');if(!head)return;
  const ticket={};companyEditorBindings.set(head,ticket);head.querySelector('[data-mt-open]')?.remove();
  if(!can()||!company||company.ContractOnly||!model()?.companyAliases(company).length)return;
  let targets;
  try{targets=await viewerTargets();company=await directCompany(company,targets);}catch{return;}
  if(ticket!==companyEditorBindings.get(head)||!can()||!company)return;
  const button=document.createElement('button');button.type='button';button.className='company-btn secondary mt-open';button.textContent='측정 추이';button.setAttribute('data-mt-open','');
  button.onclick=()=>void open(company,button);head.insertBefore(button,head.querySelector('#v12063AddCompanyDate'));
 }
 function boardCurrent(value=board){return !!value&&value===board&&value.client===client()&&value.owner===text(user()?.id)&&can();}
 function boardRoot(){return document.getElementById('dfMeasurementTrendApp');}
 function searchKey(value){return text(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'');}
 function siteName(company){
  return text(company.Name).normalize('NFKC').replace(/^(?:주식회사|\(주\))\s*/,'').replace(/\s*(?:주식회사|\(주\))$/,'').replace(/\s+/g,' ').trim();
 }
 function buildSites(companies){
  const store=window.DFMeasurementTrendStore,counts=new Map(),ordinals=new Map();
  const sites=companies.map(company=>({company,group:store.companyGroup(company),name:siteName(company)}));
  const rank=group=>group?store.companyGroups.indexOf(group):store.companyGroups.length;
  sites.sort((a,b)=>rank(a.group)-rank(b.group)||compare(a.name,b.name)||compare(a.company.OnlineId,b.company.OnlineId));
  for(const site of sites){const key=searchKey(site.name);counts.set(key,(counts.get(key)||0)+1);}
  for(const site of sites){
   const key=searchKey(site.name),ordinal=(ordinals.get(key)||0)+1;
   ordinals.set(key,ordinal);site.hint=counts.get(key)>1?'사업장 '+ordinal:'';
   site.label=site.name+(site.hint?' · '+site.hint:'');
   const c=site.company;
   site.search=searchKey([site.group,c.Name,site.label,c.Address,c.BizNo,text(c.BizNo).replace(/\D/g,''),c.EnvironmentManager,c.Representative].join(' '));
  }
  return sites;
 }
 function boardRows(){
  if(!boardCurrent())return [];
  const words=board.query.trim().split(/\s+/).map(searchKey).filter(Boolean);
  return board.sites.filter(site=>words.every(word=>site.search.includes(word)));
 }
 function paintPicker(){
  const b=board;if(!boardCurrent(b))return;
  const root=boardRoot(),input=root.querySelector('#mtBoardQuery'),list=root.querySelector('#mtCompanyOptions');
  const rows=boardRows();
  input.setAttribute('aria-expanded',String(b.expanded));input.removeAttribute('aria-activedescendant');
  list.hidden=!b.expanded;
  if(!b.expanded){list.replaceChildren();return;}
  if(b.cursor>=rows.length)b.cursor=-1;
  list.innerHTML=rows.map((site,i)=>'<button type="button" tabindex="-1" role="option" id="mtSiteOption'+i+'" data-mt-site="'+esc(site.company.OnlineId)+'" aria-selected="'+(i===b.cursor)+'" class="mt-site-option"><span class="mt-option-name">'+esc(site.name)+'</span>'+(site.hint?'<small class="mt-site-hint">'+esc(site.hint)+'</small>':'')+'</button>').join('')||'<div class="mt-board-empty" role="presentation">'+(b.loading?'업체를 불러오는 중입니다.':'일치하는 업체가 없습니다.')+'</div>';
  if(b.cursor>=0)input.setAttribute('aria-activedescendant','mtSiteOption'+b.cursor);
 }
 function finishSearch(){
  if(!boardCurrent())return;
  board.expanded=false;board.query='';board.cursor=-1;
  boardRoot().querySelector('#mtBoardQuery').value=board.sites.find(site=>site.company.OnlineId===board.selectedId)?.label||'';
  paintPicker();
 }
 function canSwitchSite(){
  if(!active?.inline)return true;
  if(active.savingNotes.size||active.axisSaving){status('저장이 끝난 뒤 사업장을 변경해주세요.');return false;}
  return !active.drafts.size||window.confirm('저장하지 않은 행이 있습니다. 다른 사업장으로 이동할까요?');
 }
 async function selectSite(site,facility='',userAction=false){
  const b=board;if(!boardCurrent(b)||!site||!b.targets.includedCompany(site.company))return;
  const id=site.company.OnlineId,host=boardRoot().querySelector('#mtViewerHost');
  const same=b.selectedId===id&&active?.inline&&host.contains(dialog);
  if(userAction&&!same&&!canSwitchSite()){finishSearch();return;}
  if(!same)host.replaceChildren();
  b.selectedId=id;
  if(userAction||!b.expanded)finishSearch();
  if(!same||facility&&facility!==active.facility)b.viewerTask=openInline(site.company,host,facility);
  if(userAction)window.DF_NAVIGATION_GUARD?.changed({persist:true});
  await b.viewerTask;
 }
 function attachPicker(root){
  const picker=root.querySelector('.mt-company-picker'),input=root.querySelector('#mtBoardQuery'),list=root.querySelector('#mtCompanyOptions');
  let composing=false,selectOnClick=false;
  function expand(){
   if(!boardCurrent()||board.expanded)return;
   board.expanded=true;board.query='';board.cursor=-1;paintPicker();
  }
  input.addEventListener('focus',()=>{expand();input.select();});
  input.addEventListener('pointerdown',()=>{selectOnClick=boardCurrent()&&!board.expanded;});
  input.addEventListener('click',()=>{expand();if(selectOnClick)input.select();selectOnClick=false;});
  function search(){if(boardCurrent()){board.expanded=true;board.query=input.value;board.cursor=-1;paintPicker();}}
  input.addEventListener('compositionstart',()=>{composing=true;});
  input.addEventListener('compositionend',()=>{composing=false;search();});
  input.addEventListener('input',event=>{if(!composing&&!event.isComposing)search();});
  input.addEventListener('keydown',event=>{
   if(!boardCurrent()||composing||event.isComposing||event.keyCode===229)return;
   const b=board;
   if(event.key==='Escape'&&b.expanded){event.preventDefault();event.stopPropagation();finishSearch();input.select();return;}
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();expand();const rows=boardRows();if(!rows.length)return;
    b.cursor=event.key==='ArrowDown'?(b.cursor+1)%rows.length:(b.cursor<=0?rows.length-1:b.cursor-1);
    paintPicker();list.children[b.cursor]?.scrollIntoView({block:'nearest'});return;
   }
   if(event.key==='Enter'&&b.expanded){
    event.preventDefault();const rows=boardRows();
    const chosen=rows[b.cursor]||(!b.query&&rows.find(site=>site.company.OnlineId===b.selectedId))||rows[0];
    if(chosen)void selectSite(chosen,'',true);
   }
  });
  list.addEventListener('mousedown',event=>{if(event.target.closest('[role=option]'))event.preventDefault();});
  list.addEventListener('click',event=>{
   const option=event.target.closest('[data-mt-site]');if(!option||!boardCurrent())return;
   const site=board.sites.find(site=>site.company.OnlineId===option.dataset.mtSite);
   input.focus({preventScroll:true});void selectSite(site,'',true);
  });
  picker.addEventListener('focusout',event=>{if(!picker.contains(event.relatedTarget))finishSearch();});
 }
 function showEmptyBoard(){
  boardRoot().querySelector('#mtViewerHost').innerHTML='<p class="mt-board-empty">업체를 검색해 사업장을 선택해주세요.</p>';
 }
 function clearSelection(b,resetYear){
  if(!boardCurrent(b))return;
  close(false);b.selectedId='';b.viewerTask=null;
  if(resetYear){b.year='';boardRoot().querySelector('#mtBoardYear').value='';}
  finishSearch();showEmptyBoard();
 }
 function syncBoardYear(range,mode,year){
  if(!boardCurrent()||!active?.inline)return;
  const field=boardRoot().querySelector('#mtBoardYear');
  const value=mode==='year'?String(year):mode==='custom'?'custom':'';
  if(value&&![...field.options].some(option=>option.value===value))field.add(new Option(value+'년',value));
  field.value=value;board.year=value==='custom'?'':value;
 }
 function canManage(b){return boardCurrent(b)&&canEdit();}
 function boardVisible(b){return boardCurrent(b)&&!!boardRoot()?.getClientRects().length;}
 function updateManageButton(b){
  const btn=boardRoot()?.querySelector('#mtManageTargets');if(!btn)return;
  btn.hidden=!canManage(b);btn.disabled=!b.loaded||b.managing;
  const report=boardRoot()?.querySelector('#mtReportOpen');if(report)report.disabled=!b.loaded||!b.sites.length;
 }
 async function openManagement(b){
  if(!canManage(b)||!b.loaded||b.managing)return;
  finishSearch();b.managing=true;updateManageButton(b);
  const message=boardRoot().querySelector('#mtBoardStatus');
  message.classList.remove('mt-board-error');message.textContent='관리할 업체 목록을 불러오는 중입니다.';
  try{
   const sites=buildSites(await b.store.listCompanies({all:true}));
   if(!boardVisible(b)||!canManage(b))return;
   message.textContent=b.warning;
   window.DFMeasurementTrendManage.open({
    sites,targets:b.targets,store:b.store,selectedId:b.selectedId,canEdit:()=>canManage(b),isCurrent:()=>boardVisible(b),
    extraFacilities:id=>active?.inline&&active.companyId===id?allFacilityOptions(active):[],
    canChange(id,facilityId,include){
     if(!boardCurrent(b)||!canEdit())return false;
     if(include||id!==b.selectedId||!active?.inline)return true;
     if(active.savingNotes.size||active.axisSaving)return false;
     return !!facilityId||canSwitchSite();
    },
    onChange(id){
     if(!boardCurrent(b))return;
     b.sites=sites.filter(site=>b.targets.includedCompany(site.company));
     const selected=b.sites.find(site=>site.company.OnlineId===b.selectedId);
     if(b.selectedId&&!selected)clearSelection(b,false);
     else if(active?.inline&&b.selectedId===id&&dialog.getAttribute('aria-busy')!=='true'){
      refreshFacilities({facility:active.facility});active.page=1;render();
     }
     finishSearch();message.textContent=b.warning;
     window.DFMeasurementTrendReport?.setSites?.(b.sites);
    }
   });
  }catch(error){
   if(boardVisible(b)){message.textContent=error.message||'관리할 업체 목록을 불러오지 못했습니다. 다시 시도해주세요.';message.classList.add('mt-board-error');}
  }finally{b.managing=false;if(boardCurrent(b))updateManageButton(b);}
 }
 function renderBoard(b){
  const root=boardRoot(),year=koreaYear();
  let years=option('','전체 연도',true);
  for(let y=year+2;y>=Math.min(2025,year-5);y--)years+=option(String(y),y+'년',false);
  // v120.59: 예전 검색 화면은 숨겨 두고(동작은 그대로), 결과보고를 이 페이지에 바로 표시한다.
  root.innerHTML='<div class="mt-board"><div class="mt-legacy" hidden style="display:none"><header class="mt-board-head"><h1>성적서 추이</h1></header>'+
   '<div class="mt-search-row"><label class="mt-board-year" for="mtBoardYear">관리연도<select id="mtBoardYear">'+years+'<option value="custom" hidden disabled>기간 지정</option></select></label>'+
   '<div class="mt-company-picker"><label for="mtBoardQuery">업체 검색</label><div class="mt-combobox"><input type="search" id="mtBoardQuery" role="combobox" maxlength="300" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="mtCompanyOptions" placeholder="상호·공장명·주소·사업자번호·담당자 검색"><div id="mtCompanyOptions" role="listbox" aria-label="업체 및 사업장" hidden></div></div></div>'+
   '<button type="button" id="mtBoardReset">검색 초기화</button><button type="button" id="mtReportOpen" disabled>결과보고</button><button type="button" id="mtManageTargets" disabled>추이 대상 관리</button></div>'+
   '<div id="mtViewerHost"></div></div><div id="mtBoardStatus" role="status" aria-live="polite"></div><div id="mtReportHost"></div></div>';
  attachPicker(root);showEmptyBoard();updateManageButton(b);
  root.querySelector('#mtBoardReset').addEventListener('click',()=>{if(boardCurrent(b)&&canSwitchSite())clearSelection(b,true);});
  root.querySelector('#mtManageTargets').addEventListener('click',()=>void openManagement(b));
  // 결과보고: 업체(여러 사업장)의 모든 설비·항목을 회차별로 한 장에 모아 본다. 자료는 읽기만 한다.
  root.querySelector('#mtReportOpen').addEventListener('click',()=>{
   if(!boardCurrent(b)||!b.loaded)return;
   if(!window.DFMeasurementTrendReport){window.alert('결과보고 기능을 불러오지 못했습니다. 새로고침해주세요.');return;}
   window.DFMeasurementTrendReport.open({sites:b.sites,targets:b.targets,client:b.client,owner:b.owner,can,canEdit:()=>canManage(b),isCurrent:()=>boardCurrent(b),selectedId:b.selectedId,year:b.year});
  });
  root.querySelector('#mtBoardStatus').addEventListener('click',event=>{if(event.target.closest('[data-mt-retry]')&&boardCurrent(b))void loadSites(b);});
  root.querySelector('#mtBoardYear').addEventListener('change',event=>{
   if(!boardCurrent(b))return;
   const year=event.target.value;
   if(active?.inline&&(active.savingNotes.size||active.axisSaving)){
    event.target.value=b.year;status('저장이 끝난 뒤 조회기간을 변경해주세요.');return;
   }
   b.year=year;
   if(!active?.inline)return;
   byId('mtMode').value=year?'year':'all';if(year)byId('mtYear').value=year;
   periodControls();void query();
  });
 }
 function mountReport(b){
  const host=boardRoot()?.querySelector('#mtReportHost');
  if(!host||!boardCurrent(b)||!b.loaded)return;
  const report=window.DFMeasurementTrendReport;
  if(!report?.mount||!report.mount(host,{sites:b.sites,targets:b.targets,client:b.client,owner:b.owner,can,canEdit:()=>canManage(b),isCurrent:()=>boardCurrent(b),
    selectedKey:b.reportKey||'',year:'',onKey:key=>{b.reportKey=key;},onManage:()=>void openManagement(b)}))
   host.innerHTML='<p class="mt-board-empty">성적서 추이 화면을 불러오지 못했습니다. 새로고침(Ctrl+F5)해 주세요.</p>';
 }
 async function loadSites(b){
  if(b.loaded||b.loading)return b.loading;
  const statusEl=boardRoot().querySelector('#mtBoardStatus');
  statusEl.classList.remove('mt-board-error');statusEl.textContent='업체를 불러오는 중입니다.';
  b.loading=(async()=>{
   try{
    const result=await b.targets.load();
    if(!boardCurrent(b))return;
    const companies=await b.store.listCompanies({includeIds:b.targets.addedCompanyIds()});
    if(!boardCurrent(b))return;
    b.sites=buildSites(companies).filter(site=>b.targets.includedCompany(site.company));
    b.warning=result.warning||'';b.loaded=true;
    statusEl.textContent=b.warning||(!b.sites.length?'추이 대상에 등록된 업체가 없습니다.':'');
   }catch(error){
    if(!boardCurrent(b))return;
    statusEl.classList.add('mt-board-error');
    statusEl.innerHTML=esc(error.message||'업체를 불러오지 못했습니다.')+' <button type="button" data-mt-retry>다시 시도</button>';
   }finally{b.loading=null;if(boardCurrent(b)){updateManageButton(b);paintPicker();}}
  })();
  return b.loading;
 }
 function clearBoard(){
  window.DFMeasurementTrendManage?.close(true);window.DFMeasurementTrendReport?.close();
  if(active?.inline)close(false);
  board=null;const root=boardRoot();if(root)root.innerHTML='<p class="mt-board-empty">업체현황과 성적서 조회 권한을 확인해주세요.</p>';
 }
 async function openBoard(){
  const root=boardRoot();if(!root)return;
  if(!can()){clearBoard();return;}
  if(!model()||!window.DFMeasurementTrendStore||!window.DFMeasurementTrendTargets||!window.DFMeasurementTrendManage){
   clearBoard();root.textContent='성적서 추이 화면을 불러오지 못했습니다. 새로고침해주세요.';return;
  }
  window.DFMeasurementTrendManage.close(true);close(false);
  const b={client:client(),owner:text(user().id),sites:[],selectedId:'',year:'',query:'',expanded:false,cursor:-1,loaded:false,loading:null,managing:false,viewerTask:null,warning:''};
  board=b;
  b.targets=window.DFMeasurementTrendTargets.create({client:b.client,isCurrent:()=>boardCurrent(b),canEdit:()=>canManage(b)});
  b.store=window.DFMeasurementTrendStore.create({client:b.client,userId:b.owner,isCurrent:()=>boardCurrent(b),can,isIncluded:company=>b.targets.includedCompany(company)});
  window.DFMeasurementTrendReport?.close();
  renderBoard(b);await loadSites(b);mountReport(b);
 }
 const navigation={
  capture(){return {key:'board',data:{}};},
  dismissOverlay(){if(window.DFMeasurementTrendPeriod?.isOpen()){window.DFMeasurementTrendPeriod.close();return true;}if(window.DFMeasurementTrendManage?.close()||window.DFMeasurementTrendOutput?.close())return true;if(active&&!active.inline){close();return true;}return false;},
  canLeave(){return !window.DFMeasurementTrendPeriod?.isSaving()&&(!active?.inline||(!active.savingNotes.size&&!active.axisSaving));},
  confirmLeave(){return !active?.inline||!active.drafts.size||window.confirm('저장하지 않은 행이 있습니다. 화면을 이동할까요?');},
  restore(){return openBoard();}
 };
 function permissionChanged(){if(!canEdit())window.DFMeasurementTrendPeriod?.close(true);if(active&&!current())close(false);else if(active&&active.editable!==canEdit()){active.editable=canEdit();if(!active.editable)active.drafts.clear();render();}if(board&&!boardCurrent())clearBoard();else if(board){updateManageButton(board);if(!canEdit())window.DFMeasurementTrendManage?.close(true);}document.querySelectorAll('[data-mt-open]').forEach(button=>button.disabled=!can());}
 document.addEventListener('df:menu-permissions-changed',permissionChanged);
 new MutationObserver(permissionChanged).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.DF_MEASUREMENT_TREND=Object.freeze({version:'477',openBoard,navigation,bindCompanyEditor,open,close,_test:{dateRange,koreaYear,csvText,chartMarkup,filtered,current,boardRows}});
})(window,document);
