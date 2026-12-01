/* Beta458: on-demand, read-only trends of saved measurement reports. */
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
 let dialog=null,active=null,serial=0,board=null;
 function can(){
  const u=user(),p=profile();
  if(!u?.id||!p||!client()||typeof client().from!=='function'||p.active===false||p.retired_at||p.id&&p.id!==u.id||document.body.classList.contains('df-auth-locked'))return false;
  const legacy=module=>()=>text(p.role).toLowerCase()==='admin'||(p.access_permissions||p.board_permissions||{})[module==='company'?'company':'repository']!==false;
  const permissions=window.DFMenuPermissions;
  return !!permissions&&permissions.can('company','view',legacy('company'))&&permissions.can('measurement-reports','view',legacy('measurement-reports'));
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
 function makeDialog(){
  if(dialog)return dialog;
  dialog=document.createElement('dialog');dialog.id='dfMeasurementTrend';dialog.setAttribute('aria-labelledby','mtTitle');dialog.setAttribute('data-df-modal-root','');
  dialog.innerHTML='<header class="mt-header"><div><h2 id="mtTitle">측정 추이</h2><p id="mtCompany"></p></div><button type="button" id="mtClose" class="mt-close" aria-label="측정 추이 닫기">×</button></header>'+
   '<div class="mt-body"><form id="mtPeriodForm" class="mt-period"><label>조회기간<select id="mtMode" aria-label="조회기간"><option value="year">연도별</option><option value="custom">기간 지정</option><option value="all">전체 기간</option></select></label>'+
   '<label id="mtYearLabel">연도<input id="mtYear" type="number" min="1900" max="9999" step="1" required></label>'+
   '<label id="mtFromLabel" hidden>시작일<input id="mtFrom" type="date"></label><label id="mtToLabel" hidden>종료일<input id="mtTo" type="date"></label>'+
   '<button type="submit" id="mtQuery" class="mt-primary">조회</button><button type="button" id="mtRefresh">새로고침</button></form>'+
   '<p id="mtStatus" class="mt-status" role="status" aria-live="polite"></p>'+
   '<div class="mt-selectors"><label>성적서 상태<select id="mtReportScope"><option value="auto">자동 (발급완료 우선)</option><option value="issued">발급완료만</option><option value="saved">작성·검토 중만</option><option value="all">모든 상태</option></select></label><label>시설<select id="mtFacility" aria-label="시설" disabled></select></label><label>측정항목<select id="mtItem" aria-label="측정항목" disabled></select></label><label>단위<select id="mtUnit" aria-label="단위" disabled></select></label></div><div class="mt-report-actions"><button type="button" id="mtPreview" disabled>미리보기</button><button type="button" id="mtPdf" disabled>PDF 저장</button><button type="button" id="mtPrint" disabled>인쇄</button><button type="button" id="mtCsv" disabled>CSV 저장</button></div>'+
   '<section class="mt-visual" aria-label="측정값 추이"><div class="mt-chart-head"><div><h3 id="mtChartTitle">측정값</h3><p id="mtRange"></p></div><span id="mtCount"></span></div><div id="mtChart" class="mt-chart"></div><div id="mtLegend" class="mt-legend"></div><div id="mtPointDetail" class="mt-point-detail" aria-live="polite">그래프의 점을 선택하면 측정일과 기재값을 확인할 수 있습니다.</div></section>'+
   '<div class="mt-table-scroll"><table id="mtTable"><thead><tr><th>측정일</th><th>접수번호</th><th>시설</th><th>측정값</th><th>단위</th><th>허용기준</th><th>표준산소</th><th>성적서 번호</th><th>성적서 상태</th></tr></thead><tbody></tbody></table></div>'+
   '<footer class="mt-footer"><p>성적서 기재값을 그대로 표시합니다. 미만·불검출 등은 표에 표시하며 그래프의 숫자로 환산하지 않습니다.</p><div><button type="button" id="mtPrev">이전</button><span id="mtPage"></span><button type="button" id="mtNext">다음</button></div></footer></div>';
  document.body.appendChild(dialog);
  byId('mtClose').addEventListener('click',()=>close());
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'&&event.target.matches('select'))event.preventDefault();});
  byId('mtMode').addEventListener('change',periodControls);
  byId('mtPeriodForm').addEventListener('submit',event=>{event.preventDefault();void query();});
  byId('mtRefresh').addEventListener('click',()=>void query());
  for(const id of ['mtFacility','mtItem','mtUnit','mtReportScope'])byId(id).addEventListener('change',()=>{
   if(!current())return;
   if(id==='mtFacility'||id==='mtReportScope')refreshItems();else if(id==='mtItem')refreshUnits();
   active.page=1;render();
  });
  byId('mtPrev').addEventListener('click',()=>{if(current()&&active.page>1){active.page--;renderTable();}});
  byId('mtNext').addEventListener('click',()=>{if(current()&&active.page*PAGE_SIZE<filtered().length){active.page++;renderTable();}});
  byId('mtCsv').addEventListener('click',downloadCsv);
  for(const [id,action] of [['mtPreview','preview'],['mtPdf','pdf'],['mtPrint','print']])byId(id).addEventListener('click',()=>exportReport(action));
  function point(event){const target=event.target.closest('[data-mt-point]');if(!target||!current())return;const row=active.visibleRows[Number(target.dataset.mtPoint)];if(row)byId('mtPointDetail').textContent=[row.date,row.facilityName,row.receipt,row.displayValue+(row.unit?' '+row.unit:''),row.statusLabel,row.basisLabel,row.standardOxygen?'표준산소 '+oxygenLabel(row.standardOxygen):''].filter(Boolean).join(' · ');}
  byId('mtChart').addEventListener('click',point);byId('mtChart').addEventListener('focusin',point);
  byId('mtChart').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();point(event);}});
  return dialog;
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
  byId('mtReportScope').disabled=value||!active?.rows.length;
  outputDisabled(value||!active?.visibleRows.length);
 }
 function clearResult(){
  for(const id of ['mtFacility','mtItem','mtUnit']){byId(id).innerHTML='';byId(id).disabled=true;}
  outputDisabled(true);byId('mtChart').innerHTML='<p class="mt-empty">조회할 자료를 불러오고 있습니다.</p>';byId('mtLegend').innerHTML='';
  byId('mtTable').querySelector('tbody').innerHTML='';byId('mtRange').textContent='';byId('mtCount').textContent='';
  byId('mtPage').textContent='';byId('mtPrev').disabled=true;byId('mtNext').disabled=true;
  byId('mtPointDetail').textContent='그래프의 점을 선택하면 측정일과 기재값을 확인할 수 있습니다.';
 }
 async function query(){
  const s=active;if(!current(s)){close(false);return;}
  let range;try{range=dateRange(byId('mtMode').value,byId('mtYear').value,byId('mtFrom').value,byId('mtTo').value);}catch(error){status(error.message,true);return;}
  const token=++s.request;const wanted={facility:byId('mtFacility').value,item:byId('mtItem').value,unit:byId('mtUnit').value};
  s.rows=[];s.facilities=[];s.visibleRows=[];clearResult();busy(true);status('시설과 저장된 성적서를 불러오는 중입니다.');
  try{
   const loaded=await s.store.load({company:s.company,from:range.from,to:range.to,includeSaved:true,onFacilities:facilities=>{
    if(current(s)&&token===s.request){s.facilities=facilities;refreshFacilities(wanted);}
   }});
   if(!current(s)){if(active===s)close(false);return;}if(token!==s.request)return;
   s.facilities=loaded.facilities||s.company.Facilities||s.company.facilities||[];
   const built=model().buildRows(loaded.reports,{companyIdAliases:loaded.companyIdAliases,facilities:s.facilities,includeSaved:true,isRetired:row=>!!window.DF_RECEIPT_RETIREMENT?.isRetired(row)});
   s.rows=built.rows.filter(row=>(!range.from||row.date>=range.from)&&(!range.to||row.date<=range.to));s.range=range;s.page=1;
   refreshFacilities(wanted);render();
   status(loaded.warning || (s.rows.length?'':(s.facilities.length?'등록시설 '+s.facilities.length+'곳 · ':'')+'선택한 기간에 측정값이 입력된 성적서가 없습니다.'),!!loaded.warning);
  }catch(error){if(!current(s)){if(active===s)close(false);return;}if(token===s.request){status(error.message||'자료를 불러오지 못했습니다. 다시 조회해주세요.',true);byId('mtChart').innerHTML='<p class="mt-empty">조회 버튼을 눌러 다시 불러올 수 있습니다.</p>';}}
  finally{if(current(s)&&token===s.request)busy(false);}
 }
 function refreshFacilities(wanted={}){
  const facilities=new Map();
  for(const facility of active.facilities||[]){
   const id=text(facility.OnlineId||facility.id||facility.Id||facility.legacy_id);
   if(id)facilities.set(id,text(facility.FacilityName||facility.PreventionFacility||facility.EmissionFacility||facility.name)||'시설명 미기재');
  }
  for(const row of active.rows)if(!facilities.has(row.facilityId))facilities.set(row.facilityId,row.facilityName);
  const list=[...facilities].sort((a,b)=>compare(a[1],b[1])||compare(a[0],b[0]));
  const choice=(wanted.facility==='*'&&list.length>1)||facilities.has(wanted.facility)?wanted.facility
   :list.length>1?'*':list[0]?.[0]||'';
  const duplicates=new Map();list.forEach(([,name])=>duplicates.set(name,(duplicates.get(name)||0)+1));
  byId('mtFacility').innerHTML=(list.length>1?option('*','전체 시설 비교',choice==='*'):'')+list.map(([id,name])=>option(id,name+(duplicates.get(name)>1?' · '+id:''),id===choice)).join('');
  refreshItems(wanted);
 }
 function facilityRows(){
  const chosen=byId('mtFacility').value,scope=byId('mtReportScope').value;
  const rows=active.rows.filter(row=>chosen==='*'||row.facilityId===chosen);
  if(scope==='all')return rows;
  const issued=rows.filter(row=>row.reportStatus==='issued');
  if(scope==='issued'||scope==='auto'&&issued.length)return issued;
  return rows.filter(row=>row.reportStatus!=='issued');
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
 function seriesKey(row){return JSON.stringify([row.facilityId,row.basis,row.standardOxygen,row.reportStatus]);}
 function seriesLabel(row){return row.facilityName+' · '+row.statusLabel+' · '+row.basisLabel+(row.standardOxygen?' · 표준산소 '+oxygenLabel(row.standardOxygen):'');}
 function valueLabel(value){return new Intl.NumberFormat('ko-KR',{maximumSignificantDigits:7}).format(value);}
 function chartMarkup(rows){
  const numeric=rows.filter(row=>row.value!==null);if(!numeric.length)return '<p class="mt-empty">숫자로 표시할 측정값이 없습니다. 아래 표에서 성적서 기재값을 확인해주세요.</p>';
  const groups=new Map();rows.forEach((row,index)=>{const key=seriesKey(row);if(!groups.has(key))groups.set(key,[]);groups.get(key).push({row,index});});
  const W=1000,H=315,L=74,R=64,T=26,B=57,width=W-L-R,height=H-T-B;
  let first=Infinity,last=-Infinity,low=0,high=0;
  for(const row of rows){const timestamp=Date.parse(row.date+'T00:00:00Z');first=Math.min(first,timestamp);last=Math.max(last,timestamp);if(row.value!==null){low=Math.min(low,row.value);high=Math.max(high,row.value);}}
  const span=last-first||86400000;if(high===low)high=low+1;
  const rawStep=(high-low)/4,power=Math.pow(10,Math.floor(Math.log10(rawStep))),fraction=rawStep/power;
  const step=([1,2,2.5,5,10].find(value=>value>=fraction)||10)*power;
  low=Math.floor(low/step)*step;high=Math.ceil(high/step)*step;
  const x=row=>L+(first===last?width/2:(Date.parse(row.date+'T00:00:00Z')-first)/span*width),y=value=>T+(high-value)/(high-low)*height;
  let svg='<svg viewBox="0 0 '+W+' '+H+'" role="group" aria-labelledby="mtSvgTitle" aria-describedby="mtSvgDesc"><title id="mtSvgTitle">'+esc(byId('mtItem').value)+' 측정 추이</title><desc id="mtSvgDesc">가로축은 측정일, 세로축은 '+esc(byId('mtUnit').value||'단위 미기재')+'입니다. 상세 값은 아래 표에서 확인할 수 있습니다.</desc>';
  const tickCount=Math.round((high-low)/step);
  for(let i=0;i<=tickCount;i++){const value=low+step*i,pos=y(value);svg+='<line class="mt-grid" x1="'+L+'" y1="'+pos+'" x2="'+(W-R)+'" y2="'+pos+'"/><text class="mt-axis" x="'+(L-10)+'" y="'+(pos+5)+'" text-anchor="end">'+esc(valueLabel(value))+'</text>';}
  const days=[...new Set(rows.map(row=>row.date))],ticks=days.length<=6?days:[...new Set(Array.from({length:6},(_,i)=>days[Math.round((days.length-1)*i/5)]))];
  for(const day of ticks){const pos=x({date:day});svg+='<text class="mt-axis" x="'+pos+'" y="'+(H-28)+'" text-anchor="middle">'+esc(day)+'</text>';}
  let groupIndex=0;const legends=[];
  for(const points of groups.values()){
   const color=colors[groupIndex%colors.length],dash=groupIndex>=colors.length?' stroke-dasharray="'+(3+Math.floor(groupIndex/colors.length)*2)+' 4"':'';groupIndex++;
   let path='',continuing=false;
   for(const {row} of points){if(row.value===null){continuing=false;continue;}path+=(continuing?' L':' M')+x(row).toFixed(2)+' '+y(row.value).toFixed(2);continuing=true;}
   if(path)svg+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2.3"'+dash+'/>';
   for(const {row,index} of points){if(row.value===null)continue;const label=[row.date,row.facilityName,row.statusLabel,row.displayValue,row.unit,row.receipt].filter(Boolean).join(' · ');svg+='<circle cx="'+x(row).toFixed(2)+'" cy="'+y(row.value).toFixed(2)+'" r="4.5" fill="'+color+'" stroke="white" stroke-width="1.4" tabindex="0" role="button" aria-label="'+esc(label)+'" data-mt-point="'+index+'"><title>'+esc(label)+'</title></circle>';}
   legends.push('<span><i style="background:'+color+'"></i>'+esc(seriesLabel(points[0].row))+'</span>');
  }
  byId('mtLegend').innerHTML=legends.join('');return svg+'</svg>';
 }
 function render(){
  if(!current())return;
  const rows=filtered();active.visibleRows=rows;byId('mtChartTitle').textContent=(byId('mtItem').value||'측정값')+' · '+(byId('mtUnit').value||'단위 미기재');byId('mtRange').textContent=active.range?.label||'';
  byId('mtCount').textContent=rows.length+'건 · 그래프 '+rows.filter(row=>row.value!==null).length+'점';byId('mtLegend').innerHTML='';
  byId('mtChart').innerHTML=rows.length?chartMarkup(rows):'<p class="mt-empty">선택한 조건에 측정값이 없습니다.</p>';
  byId('mtPointDetail').textContent='그래프의 점을 선택하면 측정일과 기재값을 확인할 수 있습니다.';
  outputDisabled(!rows.length);
  for(const id of ['mtFacility','mtItem','mtUnit'])byId(id).disabled=!byId(id).options.length;
  byId('mtReportScope').disabled=!active.rows.length;
  renderTable();
 }
 function renderTable(){
  const rows=filtered().slice().reverse(),pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));active.page=Math.max(1,Math.min(active.page,pages));
  const page=rows.slice((active.page-1)*PAGE_SIZE,active.page*PAGE_SIZE);
  byId('mtTable').querySelector('tbody').innerHTML=page.length?page.map(row=>'<tr><td>'+esc(row.date)+'</td><td>'+esc(row.receipt||'—')+'</td><td class="mt-facility-cell">'+esc(row.facilityName)+'</td><td class="mt-value" title="'+esc(row.basisLabel)+'">'+esc(row.displayValue||'—')+'</td><td>'+esc(row.unit||'미기재')+'</td><td>'+esc(row.limitText||'—')+'</td><td>'+esc(oxygenLabel(row.standardOxygen))+'</td><td>'+esc(row.reportNo||'—')+'</td><td>'+esc(row.statusLabel)+'</td></tr>').join(''):'<tr><td colspan="9" class="mt-empty">조회된 측정값이 없습니다.</td></tr>';
  byId('mtPage').textContent=active.page+' / '+pages;byId('mtPrev').disabled=active.page<=1;byId('mtNext').disabled=active.page>=pages;
 }
 function csvText(rows){
  const cell=value=>{let raw=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(raw))raw="'"+raw;return '"'+raw.replace(/"/g,'""')+'"';};
  const columns=['측정일','접수번호','시설','측정항목','측정값','단위','허용기준','표준산소','성적서번호','표시기준','성적서 상태'];
  return '\ufeff'+[columns,...rows.map(row=>[row.date,row.receipt,row.facilityName,row.item,row.displayValue,row.unit,row.limitText,row.standardOxygen,row.reportNo,row.basisLabel,row.statusLabel])].map(row=>row.map(cell).join(',')).join('\r\n');
 }
 function outputDisabled(value){for(const id of ['mtCsv','mtPreview','mtPdf','mtPrint'])byId(id).disabled=value;}
 function exportReport(action){
  const s=active;if(!current(s)||!s.visibleRows.length)return;
  if(!window.DFMeasurementTrendOutput){status('출력 기능을 불러오지 못했습니다. 새로고침해주세요.',true);return;}
  void window.DFMeasurementTrendOutput.open({company:text(s.company.Name||s.company.name)||'업체',address:text(s.company.Address||s.company.address),
   facility:byId('mtFacility').selectedOptions[0]?.textContent||'시설',item:byId('mtItem').value,unit:byId('mtUnit').value,
   scope:byId('mtReportScope').selectedOptions[0]?.textContent||'',period:s.range?.label||'',rows:s.visibleRows.slice(),
   chart:byId('mtChart').cloneNode(true),legend:byId('mtLegend').cloneNode(true),isCurrent:()=>current(s)},action);
 }
 function downloadCsv(){
  if(!current())return;const rows=filtered();if(!rows.length)return;
  const blob=new Blob([csvText(rows)],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=(text(active.company.Name||active.company.name)||'업체').replace(/[\\/:*?"<>|]/g,'_')+'_측정추이_'+text(active.range?.label).replace(/[^0-9가-힣-]/g,'_')+'.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function close(restore=true){
  window.DFMeasurementTrendOutput?.close();
  const previous=active;active=null;serial++;if(!dialog)return;
  if(dialog.open)dialog.close();clearResult();status('');byId('mtCompany').textContent='';byId('mtChart').innerHTML='';
  if(restore&&previous?.trigger?.isConnected)previous.trigger.focus();
 }
 async function open(company,trigger){
  if(!can()){window.alert('업체현황과 성적서의 조회 권한을 확인해주세요.');return;}
  if(!model()||!window.DFMeasurementTrendStore){window.alert('측정 추이 기능을 불러오지 못했습니다. 새로고침해주세요.');return;}
  if(active)close(false);makeDialog();
  const s={id:++serial,client:client(),owner:text(user().id),company:JSON.parse(JSON.stringify(company)),trigger,rows:[],facilities:[],visibleRows:[],request:0,page:1,range:null};
  active=s;s.store=window.DFMeasurementTrendStore.create({client:s.client,userId:s.owner,isCurrent:()=>current(s),can});
  byId('mtCompany').textContent=text(company.Name||company.name)+(text(company.Address||company.address)?' · '+text(company.Address||company.address):'');
  const year=koreaYear();byId('mtMode').value='all';byId('mtReportScope').value='auto';byId('mtYear').value=year;byId('mtFrom').value=year+'-01-01';byId('mtTo').value=year+'-12-31';periodControls();clearResult();
  dialog.showModal();byId('mtClose').focus();await query();
 }
 function bindCompanyEditor(container,company){
  if(!container||!company||company.ContractOnly||!model()?.companyAliases(company).length)return;
  const head=container.querySelector('.v12063-company-dates .v75-facility-head');if(!head||head.querySelector('[data-mt-open]'))return;
  const button=document.createElement('button');button.type='button';button.className='company-btn secondary mt-open';button.textContent='측정 추이';button.setAttribute('data-mt-open','');button.disabled=!can();button.addEventListener('click',()=>void open(company,button));
  const add=head.querySelector('#v12063AddCompanyDate');if(add)head.insertBefore(button,add);else head.appendChild(button);
 }
 function boardCurrent(value=board){return !!value&&value===board&&value.client===client()&&value.owner===text(user()?.id)&&can();}
 function boardRoot(){return document.getElementById('dfMeasurementTrendApp');}
 function boardStatus(message,error=false){const el=boardRoot()?.querySelector('#mtBoardStatus');if(el){el.textContent=message;el.classList.toggle('mt-board-error',error);}}
 function searchKey(value){return text(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'');}
 function boardRows(){
  if(!boardCurrent())return [];
  const words=board.query.split(/\s+/).map(searchKey).filter(Boolean);
  return board.companies.filter(company=>words.every(word=>searchKey([company.Name,company.Address,company.BizNo].join(' ')).includes(word)));
 }
 function paintCompanies(){
  if(!boardCurrent())return;const root=boardRoot();if(!root)return;
  const rows=boardRows(),pages=Math.max(1,Math.ceil(rows.length/25));board.page=Math.max(1,Math.min(board.page,pages));
  root.querySelector('#mtBoardCount').textContent=rows.length+'개 업체';
  root.querySelector('#mtCompanyList').innerHTML=rows.length?rows.slice((board.page-1)*25,board.page*25).map((company,index)=>'<tr><td>'+((board.page-1)*25+index+1)+'</td><td><strong>'+esc(company.Name||'업체명 미기재')+'</strong></td><td>'+esc(company.BizNo||'—')+'</td><td class="mt-board-address">'+esc(company.Address||'주소 미기재')+'</td><td>'+esc(company.Active===false?'비활성':'사용 중')+'</td><td><button type="button" data-mt-company="'+esc(company.OnlineId)+'">추이 보기</button></td></tr>').join(''):'<tr><td colspan="6" class="mt-board-empty">'+(board.loaded?'검색 조건에 맞는 업체가 없습니다.':'업체 목록을 불러오는 중입니다.')+'</td></tr>';
  root.querySelector('#mtBoardPage').textContent=board.page+' / '+pages;root.querySelector('#mtBoardPrev').disabled=board.page<=1;root.querySelector('#mtBoardNext').disabled=board.page>=pages;
 }
 function renderBoard(){
  const root=boardRoot();if(!root||!boardCurrent())return;
  if(!root.querySelector('#mtBoardSearchForm')){
   root.innerHTML='<div class="mt-board"><header class="mt-board-head"><div><h1>성적서 추이</h1><p>업체를 선택하면 등록시설과 성적서에 저장된 측정값을 볼 수 있습니다.</p></div><button type="button" id="mtBoardRefresh">새로고침</button></header><form id="mtBoardSearchForm" class="mt-board-search"><label for="mtBoardQuery">업체 검색</label><div><input type="search" id="mtBoardQuery" placeholder="업체명 · 주소 · 사업자번호 검색" autocomplete="off"><button type="submit">검색</button><span id="mtBoardCount"></span></div></form><p id="mtBoardStatus" role="status" aria-live="polite"></p><div class="mt-board-table"><table><thead><tr><th>순번</th><th>업체명</th><th>사업자번호</th><th>주소</th><th>업체 상태</th><th>조회</th></tr></thead><tbody id="mtCompanyList"></tbody></table></div><nav class="mt-board-paging" aria-label="업체 목록 페이지"><button type="button" id="mtBoardPrev">이전</button><span id="mtBoardPage"></span><button type="button" id="mtBoardNext">다음</button></nav></div>';
   const input=root.querySelector('#mtBoardQuery');input.maxLength=300;let composing=false;
   const search=()=>{if(!boardCurrent())return;board.query=input.value;board.page=1;paintCompanies();window.DF_NAVIGATION_GUARD?.changed({persist:true});};
   input.addEventListener('compositionstart',()=>{composing=true;});input.addEventListener('compositionend',()=>{composing=false;search();});input.addEventListener('input',event=>{if(!composing&&!event.isComposing)search();});
   root.querySelector('#mtBoardSearchForm').addEventListener('submit',event=>{event.preventDefault();if(!composing)search();});
   root.querySelector('#mtBoardRefresh').addEventListener('click',()=>void loadBoard(true));
   root.querySelector('#mtBoardPrev').addEventListener('click',()=>{if(boardCurrent()&&board.page>1){board.page--;paintCompanies();}});
   root.querySelector('#mtBoardNext').addEventListener('click',()=>{if(boardCurrent()&&board.page*25<boardRows().length){board.page++;paintCompanies();}});
   root.querySelector('#mtCompanyList').addEventListener('click',event=>{const button=event.target.closest('[data-mt-company]');if(!button||!boardCurrent())return;const company=board.companies.find(row=>row.OnlineId===button.dataset.mtCompany);if(company)void open(company,button);});
  }
  root.querySelector('#mtBoardQuery').value=board.query;paintCompanies();
 }
 async function loadBoard(force=false){
  const b=board;if(!boardCurrent(b))return;
  if(b.loading)return b.promise;if(b.loaded&&!force){paintCompanies();return;}
  b.loading=true;boardRoot().querySelector('#mtBoardRefresh').disabled=true;boardStatus('업체 목록을 불러오는 중입니다.');
  b.promise=(async()=>{
   try{const companies=await b.store.listCompanies();if(!boardCurrent(b)){if(board===b)clearBoard();return;}b.companies=companies;b.loaded=true;paintCompanies();boardStatus('');}
   catch(error){if(boardCurrent(b)){b.companies=[];b.loaded=true;paintCompanies();boardStatus(error.message||'업체 목록을 불러오지 못했습니다.',true);}else if(board===b)clearBoard();}
   finally{b.loading=false;if(boardCurrent(b))boardRoot().querySelector('#mtBoardRefresh').disabled=false;}
  })();return b.promise;
 }
 function clearBoard(){board=null;const root=boardRoot();if(root)root.innerHTML='<div class="mt-board-empty">업체현황과 성적서 조회 권한을 확인한 뒤 다시 열어주세요.</div>';}
 async function openBoard(){
  const root=boardRoot();if(!root)return;
  if(!can()||!model()||!window.DFMeasurementTrendStore){clearBoard();return;}
  if(!boardCurrent()){
   if(active)close(false);root.innerHTML='';
   const b={client:client(),owner:text(user().id),companies:[],query:'',page:1,loaded:false,loading:false,promise:null};board=b;
   b.store=window.DFMeasurementTrendStore.create({client:b.client,userId:b.owner,isCurrent:()=>boardCurrent(b),can});
  }
  renderBoard();await loadBoard();
 }
 const navigation={
  capture(){return {key:'board',data:{query:boardCurrent()?board.query:'',page:boardCurrent()?board.page:1}};},
  dismissOverlay(){if(window.DFMeasurementTrendOutput?.close())return true;if(active){close();return true;}return false;},
  canLeave(){return true;},
  async restore(saved){await openBoard();if(!boardCurrent())return;const data=saved?.data||{};board.query=typeof data.query==='string'?data.query.slice(0,300):'';board.page=Number.isInteger(data.page)&&data.page>0?data.page:1;renderBoard();}
 };
 function permissionChanged(){if(active&&!current())close(false);if(board&&!boardCurrent())clearBoard();document.querySelectorAll('[data-mt-open]').forEach(button=>button.disabled=!can());}
 document.addEventListener('df:menu-permissions-changed',permissionChanged);
 new MutationObserver(permissionChanged).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.DF_MEASUREMENT_TREND=Object.freeze({version:'458',openBoard,navigation,bindCompanyEditor,open,close,_test:{dateRange,koreaYear,csvText,chartMarkup,filtered,current,boardRows}});
})(window,document);
