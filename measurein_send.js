/* v120.53 · 측정인(환경측정분석 정보관리시스템)으로 보내기
   v121.00 · 성적서 작성 화면의 보내기 창에 [시료채취] 탭 추가: 같은 접수번호의 저장된 시료채취기록을 읽어 같은 값으로 보낸다.
   - 시료채취기록지: 시료채취/측정정보 값을 모아 크롬 확장 프로그램으로 넘긴다.
   - 성적서 작성 화면: 측정분석결과 값을 모아 넘긴다.
   - 이 파일은 값을 읽기만 한다. 기록·성적서·여지대장 등 기존 저장 자료는 바꾸지 않는다.
   - 측정인 사이트에는 직접 접속하지 않는다. 확장 프로그램이 직원 브라우저 안에서 칸을 채우고, 저장은 직원이 누른다. */
(function(){'use strict';
 const SOURCE='dreamforen-web',EXT='dreamforen-ext';
 const text=v=>String(v??'').trim();
 const esc=v=>text(v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
 const num=v=>{const n=parseFloat(text(v).replace(/,/g,''));return Number.isFinite(n)?n:null;};
 const fixed=(v,d)=>Number.isFinite(v)?String(Number(v.toFixed(d))):'';
 const isoDate=v=>{const m=text(v).match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/);return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';};
 const clock=v=>{const m=text(v).match(/(\d{1,2}):(\d{2})/);return m?m[1].padStart(2,'0')+':'+m[2]:'';};
 const extVersion=()=>document.documentElement.dataset.dfMeasurein||'';

 // ── 시료채취기록지에서 값 모으기 (화면에 보이는 계산 결과를 그대로 쓴다)
 function operationFromTemplate(cells){
  // 성적서 한글 원본의 '시설가동상황' 구역. 칸 번호는 r(행)c(열). 제목 칸 아래(없으면 오른쪽) 칸이 값이다.
  const list=(cells||[]).map(c=>{const m=/r(\d+)c(\d+)$/.exec(text(c.cellId));return m?{row:+m[1],col:+m[2],value:text(c.value)}:null;}).filter(Boolean);
  const kind=v=>{const k=v.replace(/\([^)]*\)/g,'').replace(/[\s·.:：]/g,'');
   if(!k||/가동상황/.test(k))return k?'title':'';
   if(/방지시설/.test(k))return 'prevention';
   if(/배출시설|시설명/.test(k))return 'facility';
   if(/연료/.test(k))return 'fuel';if(/제품|생산/.test(k))return 'production';if(/소각/.test(k))return 'incinerate';if(/원료/.test(k))return 'raw';
   if(k==='종류')return 'kind';if(k==='단위')return 'unit';return '';};
  const empty=v=>/^[-–—~\s]*$/.test(v),heads={};
  for(const cell of list){const name=kind(cell.value);cell.kind=name;if(name&&name!=='title'&&name!=='prevention'&&!heads[name])heads[name]=cell;}
  if(!Object.keys(heads).length)return [];
  const byRow=new Map();
  for(const [name,head] of Object.entries(heads)){
   let values=list.filter(c=>c.col===head.col&&c.row>head.row&&!c.kind&&!empty(c.value));
   let keyOf=c=>c.row;
   if(!values.length){values=list.filter(c=>c.row===head.row&&c.col>head.col&&!c.kind&&!empty(c.value)).slice(0,1);keyOf=()=>head.row*1000;}
   for(const cell of values){const k=keyOf(cell);if(!byRow.has(k))byRow.set(k,{});byRow.get(k)[name]=cell.value;}
  }
  return [...byRow.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]).filter(x=>Object.keys(x).length);
 }
 const TEMPLATE_TABLE='measurement_report_templates';
 const nameKey=v=>text(v).normalize('NFKC').replace(/주식회사|\(주\)|㈜/g,'').replace(/[\s·.,()\-]/g,'').toLowerCase();
 async function templateOperation(fields){
  // 업체·시설에 연결된 성적서 원본(등록 정보)을 읽기만 한다. 원본 파일이나 등록 내용은 바꾸지 않는다.
  const db=typeof dfSupabase!=='undefined'?dfSupabase:null;
  if(!db)return {rows:[],note:'온라인 DB에 연결되어 있지 않아 성적서 원본을 읽지 못했습니다.'};
  const columns='id,company_id,company_name,facility_id,facility_name,file_name,active,archived_at,mapping,updated_at';
  let rows=[];
  try{
   const companyId=text(fields.companyDbId),companyName=text(fields.company);
   if(companyId){const r=await db.from(TEMPLATE_TABLE).select(columns).eq('company_id',companyId);if(r.error)throw r.error;rows=r.data||[];}
   if(!rows.length&&companyName){const r=await db.from(TEMPLATE_TABLE).select(columns).eq('company_name',companyName);if(r.error)throw r.error;rows=r.data||[];}
  }catch(error){return {rows:[],note:'성적서 원본을 읽지 못했습니다: '+text(error?.message||error)};}
  rows=rows.filter(r=>r.active===true&&!r.archived_at);
  if(!rows.length)return {rows:[],note:'이 업체에 등록된 성적서 원본이 없습니다.'};
  const facilityId=text(fields.facilityDbId),facility=nameKey(fields.facility);
  let hits=facilityId?rows.filter(r=>text(r.facility_id)===facilityId):[];
  if(!hits.length&&facility)hits=rows.filter(r=>nameKey(r.facility_name)===facility);
  if(!hits.length&&facility)hits=rows.filter(r=>{const k=nameKey(r.facility_name);return k&&(k.includes(facility)||facility.includes(k));});
  if(!hits.length)return {rows:[],note:'이 시설에 연결된 성적서 원본을 찾지 못했습니다. 원본이 등록된 시설: '+rows.map(r=>text(r.facility_name)).filter(Boolean).join(', ')};
  const row=hits.sort((a,b)=>text(b.updated_at).localeCompare(text(a.updated_at)))[0],cells=row.mapping?.summary?.operation||[];
  const parsed=operationFromTemplate(cells),raw=cells.map(c=>text(c.value)).filter(Boolean).join(' | ').slice(0,200);
  return {rows:parsed,file:text(row.file_name),note:parsed.length?'':(raw?'성적서 원본('+text(row.file_name)+')의 시설가동상황 칸을 해석하지 못했습니다. 원본 내용: '+raw:'성적서 원본('+text(row.file_name)+')에 시설가동상황 칸이 저장되어 있지 않습니다.')};
 }
 async function samplePayload(){
  if(typeof collect!=='function'||typeof calcCore!=='function')throw Error('시료채취기록지 화면에서만 보낼 수 있습니다.');
  if(typeof recalc==='function')recalc();
  return buildSample(collect(),calcCore());
 }
 // o: 기록지 값(화면에서 모은 값 또는 저장된 기록), c: 그 값으로 계산한 결과
 async function buildSample(o,c){
  const f=o.fields||{};
  const receiptNo=text(f.receiptNo);if(!receiptNo)throw Error('접수번호가 없습니다. 접수번호를 입력한 뒤 보내 주세요.');
  const date=isoDate(f.measureDate);
  // 항목별로는 채취 시작·종료 시간만 보낸다. (시료채취량·흡인속도는 측정인에서 입력하지 않는 칸)
  const items=[],type=o.recordType||'dust',particle={start:clock(f.particleStart),end:clock(f.particleEnd)};
  if(particle.start||particle.end){
   if(type==='dust'||type==='combo')items.push({name:'먼지',...particle});
   if(type==='metal')for(const name of o.metalItems||[])items.push({name:text(name),...particle});
  }
  if(type==='combo'){ // 통합 기록지: 중금속은 중금속 탭의 시료채취시간을 보낸다(예전 기록은 공통 시간).
   const metal=o.comboMetalStart!==undefined?{start:clock(o.comboMetalStart),end:clock(o.comboMetalEnd)}:particle;
   if(metal.start||metal.end)for(const name of o.metalItems||[])items.push({name:text(name),...metal});
  }
  for(const g of o.gasRows||[]){
   const item={name:typeof window.dfGasItemName==='function'?window.dfGasItemName(text(g.item)):text(g.item),start:clock(g.start),end:clock(g.end)}; // v121.17: HCHO → 폼알데하이드
   if(item.name&&(item.start||item.end))items.push(item);
  }
  const operation=await templateOperation(f);
  return {v:1,kind:'sample',id:'sample:'+receiptNo,receiptNo,company:text(f.company),facility:text(f.facility),measureDate:date,sentAt:new Date().toISOString(),
   sample:{start:{date,time:clock(f.totalStart)},end:{date,time:clock(f.totalEnd)},
    area:[text(f.weatherRegion1),text(f.weatherRegion2),text(f.weatherRegion3)],
    weather:{wthr:text(f.weather),temper:text(f.airTemp),humd:text(f.humidity),atoms:text(f.locationPressure||f.pressure),wdir:text(f.windDir),wspd:text(f.windSpeed)},
    gas:{basisO2:text(f.stdO2),o2:Number.isFinite(c.o2)?fixed(c.o2,1):'',flowBefore:Number.isFinite(c.flow)?fixed(c.flow,1):'',flowAfter:c.oxygenCorrection&&Number.isFinite(c.correctedFlow)?fixed(c.correctedFlow,1):'',
     moisture:Number.isFinite(c.moist)?fixed(c.moist,1):'',temp:Number.isFinite(c.avgs?.temp)?fixed(c.avgs.temp,1):'',velocity:Number.isFinite(c.velocity)?fixed(c.velocity,2):''},
    items,operation:operation.rows,operationNote:operation.note,operationFile:operation.file||''}};
 }
 // 저장된 시료채취기록(같은 접수번호)을 서버에서 읽어, 시료채취 화면과 같은 계산식으로 값을 만든다. 읽기만 한다.
 async function savedSamplePayload(receiptNo){
  const no=text(receiptNo);if(!no)throw Error('접수번호가 없습니다.');
  const db=typeof dfSupabase!=='undefined'?dfSupabase:null;if(!db)throw Error('온라인 DB에 연결되어 있지 않아 시료채취기록을 읽지 못했습니다.');
  const r=await db.from('dreampoen_repository').select('receipt_no,hidden,measurement_data').eq('receipt_no',no).maybeSingle();
  if(r.error)throw Error('시료채취기록을 읽지 못했습니다: '+text(r.error.message||r.error));
  const saved=r.data?.measurement_data,record=saved?.data,gone=r.data?.hidden===true||[saved?.deleted,saved?._deleted].some(v=>/^(true|t|1|yes)$/i.test(text(v)));
  if(!record?.fields||gone)throw Error('접수번호 '+no+'의 저장된 시료채취기록을 찾지 못했습니다.');
  const metrics=window.DF_SAMPLE_STACK_METRICS?.fromSaved?.(record)?.metrics;
  if(!metrics)throw Error('시료채취기록의 계산값을 만들지 못했습니다. 시료채취 화면에서 보내 주세요.');
  if(!text(record.fields.receiptNo))record.fields.receiptNo=no;
  return buildSample(record,metrics);
 }
 function sampleRows(p){
  const s=p.sample,w=s.weather,g=s.gas,join=list=>list.filter(Boolean).join(' · '),need=(v,label)=>v?v:{missing:label+' 없음'};
  return [
   ['측정일(채취일)',s.start.date&&s.start.time&&s.end.time?s.start.date+' '+s.start.time+' ~ '+s.end.time:{missing:'측정날짜 또는 채취 시작·종료 시간이 비어 있습니다'}],
   ['위치',need(s.area.filter(Boolean).join(' / '),'위치')],
   ['현장기상',need(join([w.wthr,w.temper&&w.temper+' ℃',w.humd&&w.humd+' %',w.atoms&&w.atoms+' mmHg',w.wdir,w.wspd&&w.wspd+' m/s']),'기상')],
   ['산소농도 (표준 / 실측)',(g.basisO2||'—')+' / '+(g.o2?g.o2+' %':'—')],
   ['유량 (보정 전 / 후)',(g.flowBefore||'—')+' / '+(g.flowAfter||'—')+' Sm³/분'],
   ['수분량 · 온도 · 유속',need(join([g.moisture&&g.moisture+' %',g.temp&&g.temp+' ℃',g.velocity&&g.velocity+' m/s']),'측정값')],
   ['항목별 채취 시간',s.items.length?s.items.map(i=>i.name+' '+i.start+'~'+i.end).join('\n'):{missing:'채취 시간이 입력된 항목이 없습니다'}],
   ['배출시설 가동상황',s.operation.length?s.operation.map(r=>join([r.facility,r.fuel&&'연료 '+r.fuel,r.production&&'생산 '+r.production,r.incinerate&&'소각 '+r.incinerate,r.raw&&'원료 '+r.raw,r.kind,r.unit])).join('\n'):{missing:s.operationNote||'값 없음 (측정인에서 직접 입력)'}]
  ];
 }

 // ── 성적서 작성 화면에서 값 모으기
 function reportPayload(){
  const current=window.DF_REPORT_WRITER?.currentForMeasurein?.();
  if(!current?.form)throw Error('성적서 작성 화면에서만 보낼 수 있습니다.');
  const form=current.form,receiptNo=text(form.receipt_no||current.receiptNo);
  if(!receiptNo)throw Error('성적서에 접수번호가 없습니다.');
  const dates=[...text(form.analysis_period).matchAll(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/g)].map(m=>m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'));
  const analysts=text(form.analyst||form.analysis_engineer).replace(/\((?:서명|인)\)/g,' ').split(/[,，·/\s]+/).map(text).filter(Boolean);
  const noO2=!text(form.sampling?.standard_oxygen);
  const results=(form.results||[]).map(r=>{
   const label=text(r.item),unit=(label.match(/\(([^()]*)\)\s*$/)||[])[1]||text(r.unit),name=label.replace(/\([^()]*\)\s*$/,'').trim();
   return {name,unit:text(unit),value:text(r.result),limit:text(r.limit),method:text(r.method),analyst:analysts.length===1?analysts[0]:'',noO2};
  }).filter(r=>r.name);
  return {v:1,kind:'report',id:'report:'+receiptNo,receiptNo,company:text(current.company||form.requester?.company),facility:text(current.facility||form.request?.stack_name),
   measureDate:isoDate(form.sampling?.date),sentAt:new Date().toISOString(),
   report:{period:{start:dates[0]||'',end:dates[1]||dates[0]||''},analysts,results}};
 }
 function reportRows(p){
  const r=p.report,rows=[['분석기간',r.period.start?r.period.start+' ~ '+r.period.end:{missing:'성적서에 분석기간이 비어 있습니다'}]];
  if(r.analysts.length>1)rows.push(['분석자',{missing:'분석기술인이 여러 명('+r.analysts.join(', ')+')이라 항목별 분석자는 측정인에서 직접 고릅니다'}]);
  if(!r.results.length)rows.push(['측정항목',{missing:'성적서에 측정항목이 없습니다'}]);
  for(const x of r.results){
   const missing=[!x.value&&'측정분석값',!x.method&&'분석방법',r.analysts.length===0&&'분석자'].filter(Boolean);
   const line=[x.value?x.value+(x.unit?' '+x.unit:''):'',x.limit&&'기준 '+x.limit,x.method,x.analyst].filter(Boolean).join(' · ');
   rows.push([x.name,missing.length?{missing:(line?line+' · ':'')+'성적서에 '+missing.join(', ')+' 없음'}:line]);
  }
  return rows;
 }

 // ── 확장 프로그램으로 넘기기
 function push(payload){
  return new Promise((resolve,reject)=>{
   if(!extVersion())return reject(Error('NO_EXTENSION'));
   const nonce=Date.now()+':'+Math.random().toString(36).slice(2);
   const done=event=>{
    if(event.source!==window||event.origin!==location.origin)return;
    const d=event.data;if(!d||d.source!==EXT||d.type!=='DF_MEASUREIN_ACK'||d.nonce!==nonce)return;
    clearTimeout(timer);removeEventListener('message',done);d.ok?resolve(d):reject(Error(d.error||'확장 프로그램이 받지 못했습니다.'));
   };
   const timer=setTimeout(()=>{removeEventListener('message',done);reject(Error('확장 프로그램 응답이 없습니다. 크롬을 새로고침한 뒤 다시 눌러 주세요.'));},4000);
   addEventListener('message',done);
   window.postMessage({source:SOURCE,type:'DF_MEASUREIN_PUSH',nonce,payload},location.origin);
  });
 }

 // ── 보내기 창
 function style(){
  if(document.getElementById('dfMeasureinStyle'))return;
  const s=document.createElement('style');s.id='dfMeasureinStyle';
  s.textContent=`#dfMeasureinDialog{width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 48px);padding:0;border:1px solid #d5dce5;border-radius:10px;background:#fff;color:#18222e;font-family:inherit;overflow:hidden}
#dfMeasureinDialog::backdrop{background:rgba(24,34,46,.42)}
#dfMeasureinDialog header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:16px 20px 12px;border-bottom:1px solid #e2e7ed}
#dfMeasureinDialog h3{margin:0;font-size:16px;font-weight:700}
#dfMeasureinDialog header span{font-size:12px;color:#8b97a5;text-align:right}
#dfMeasureinDialog .body{max-height:calc(100vh - 220px);overflow:auto}
#dfMeasureinDialog table{width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;border:0!important;border-collapse:collapse;font-size:13px;table-layout:fixed!important}
#dfMeasureinDialog th,#dfMeasureinDialog td{padding:8px 20px;border:0;border-bottom:1px solid #eef1f5;text-align:left;vertical-align:top;font-weight:400;line-height:1.5;white-space:pre-line;background:#fff;word-break:keep-all}
#dfMeasureinDialog th{width:36%!important;color:#5d6b7a!important;text-align:left!important}
#dfMeasureinDialog td{width:64%!important;text-align:left!important}
#dfMeasureinDialog td{font-variant-numeric:tabular-nums}
#dfMeasureinDialog td.missing{color:#a1261c}
#dfMeasureinDialog .note{margin:0;padding:10px 20px;font-size:12.5px;line-height:1.6;color:#5d6b7a;background:#f6f8fa;border-bottom:1px solid #eef1f5}
#dfMeasureinDialog .note.bad{color:#a1261c;background:#fdf1f0}
#dfMeasureinDialog .note.ok{color:#1d6b3a;background:#eef8f1}
#dfMeasureinDialog footer{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:12px 20px}
#dfMeasureinDialog footer small{margin-right:auto;color:#8b97a5;font-size:12px}
#dfMeasureinDialog button{height:34px;padding:0 14px;border:1px solid #c9d2dc;border-radius:6px;background:#fff;color:#18222e;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
#dfMeasureinDialog button.primary{background:#1d4b78;border-color:#1d4b78;color:#fff}
#dfMeasureinDialog button:disabled{opacity:.5;cursor:default}
#dfMeasureinDialog button:focus-visible{outline:2px solid #1d4b78;outline-offset:2px}
#dfMeasureinDialog .tabs{display:flex;gap:6px;padding:10px 20px;border-bottom:1px solid #eef1f5}
#dfMeasureinDialog .tabs button{height:30px;padding:0 14px;border-radius:999px;font-weight:600;color:#5d6b7a}
#dfMeasureinDialog .tabs button[aria-selected=true]{background:#e9f0f7;border-color:#1d4b78;color:#1d4b78}
#btnMeasurein{margin-left:auto}`;
  document.head.append(s);
 }
 // tabs: [{label, payload, rows}] 또는 아직 읽는 중이면 {label, loading:true}, 못 읽었으면 {label, failed:'이유'}
 function show(tabs){
  style();
  let d=document.getElementById('dfMeasureinDialog');
  if(!d){d=document.createElement('dialog');d.id='dfMeasureinDialog';d.setAttribute('aria-labelledby','dfMeasureinTitle');document.body.append(d);d.addEventListener('close',()=>d.remove());}
  for(const tab of tabs)Object.assign(tab,{sent:false,busy:false,error:''});
  let active=0;
  const draw=()=>{
   if(!d.isConnected)return;
   const tab=tabs[active],ready=!!extVersion(),p=tab.payload,head=tabs.find(t=>t.payload)?.payload;
   d.innerHTML='<header><h3 id="dfMeasureinTitle">측정인 보내기 · '+esc(tab.label)+'</h3><span>'+esc((p||head)?.receiptNo)+((p||head)?.facility?' · '+esc((p||head).facility):'')+'</span></header>'+
    (tabs.length>1?'<div class="tabs" role="tablist">'+tabs.map((t,i)=>'<button type="button" role="tab" data-tab="'+i+'" aria-selected="'+(i===active)+'">'+esc(t.label)+(t.sent?' ✓':'')+'</button>').join('')+'</div>':'')+
    (tab.loading?'<p class="note">저장된 시료채취기록을 읽고 있습니다.</p>':
     tab.failed?'<p class="note bad">'+esc(tab.failed)+'</p>':
     tab.sent?'<p class="note ok">보냈습니다. 측정인 화면의 "드림포이엔 기록" 창에서 [채우기]를 눌러 주세요.</p>':
     tab.error?'<p class="note bad">'+esc(tab.error)+'</p>':
     ready?(tab.note?'<p class="note">'+esc(tab.note)+'</p>':''):'<p class="note bad">이 브라우저에 "드림포이엔 측정인 도우미" 확장 프로그램이 없습니다. 설치한 뒤 이 화면을 새로고침해 주세요.</p>')+
    '<div class="body"><table>'+(tab.rows||[]).map(([label,value])=>'<tr><th>'+esc(label)+'</th>'+(value&&value.missing?'<td class="missing">'+esc(value.missing)+'</td>':'<td>'+esc(value)+'</td>')+'</tr>').join('')+'</table></div>'+
    '<footer><small>'+(tab.sent||!p?'':'측정인에는 아직 입력되지 않습니다.')+'</small><button type="button" data-close>닫기</button>'+(tab.sent||!p?'':'<button type="button" class="primary" data-send'+(ready&&!tab.busy?'':' disabled')+'>'+(tab.busy?'보내는 중':'보내기')+'</button>')+'</footer>';
   d.querySelector('[data-close]').onclick=()=>d.close();
   d.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{active=Number(b.dataset.tab);draw();d.querySelector('[data-tab="'+active+'"]')?.focus();});
   const send=d.querySelector('[data-send]');
   if(send)send.onclick=async()=>{tab.busy=true;tab.error='';draw();try{await push(tab.payload);tab.sent=true;}catch(e){tab.error=e.message==='NO_EXTENSION'?'확장 프로그램을 찾지 못했습니다. 설치 후 새로고침해 주세요.':e.message;}tab.busy=false;draw();};
  };
  draw();if(!d.open)d.showModal();
  return draw;
 }
 async function openSample(){try{const p=await samplePayload();show([{label:'시료채취',payload:p,rows:sampleRows(p)}]);}catch(e){alert(e.message||'보낼 값을 모으지 못했습니다.');}}
 // 성적서 작성 화면: 분석결과와, 같은 접수번호의 시료채취 값을 한 창에서 탭으로 보낸다.
 function openReport(){
  let p;try{p=reportPayload();}catch(e){alert(e.message||'보낼 값을 모으지 못했습니다.');return;}
  const sample={label:'시료채취',loading:true},draw=show([{label:'분석결과',payload:p,rows:reportRows(p)},sample]);
  savedSamplePayload(p.receiptNo).then(s=>Object.assign(sample,{loading:false,payload:s,rows:sampleRows(s),note:'저장된 시료채취기록의 값입니다. 시료채취 화면에서 보내는 것과 같습니다.'}),e=>Object.assign(sample,{loading:false,failed:e.message||'시료채취기록을 읽지 못했습니다.'})).then(draw);
 }

 document.addEventListener('click',e=>{
  if(e.target.closest?.('#btnMeasurein')){e.preventDefault();openSample();}
  else if(e.target.closest?.('#rptEditorMeasurein')){e.preventDefault();openReport();}
 });
 window.DFMeasureinSend={openSample,openReport,samplePayload,savedSamplePayload,reportPayload,operationFromTemplate,_rows:{sampleRows,reportRows}};
})();
