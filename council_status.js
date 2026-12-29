/* 공업사 협의회 측정 현황 (v121.13) — 계약관리 맨 아래 메뉴. 관리자만 본다.
   지역(협의회)별 · 연도별 · 상/하반기별로 한 부씩 저장한다. 공문 1장 + 현황 표.
   자료는 council_status_docs 표에만 둔다(이 파일에는 업체 자료를 넣지 않는다).
   다른 화면의 기능·연동은 건드리지 않는다. 시료채취기록(자료실)은 읽기만 한다. */
(function(){
 'use strict';
 const TABLE='council_status_docs',SCHEMA='dreamforen.council.v1',IMPORT='dreamforen.council.import.v1',DEFAULT_REGIONS=['안양','평택','오산','안성'],AUTO_FROM=2027;
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const now=()=>new Date(Date.now()+9*3600000),thisYear=()=>now().getUTCFullYear(),thisHalf=()=>now().getUTCMonth()<6?1:2,halfName=h=>h===1?'상반기':'하반기';
 const state={open:false,ready:false,missing:false,index:[],regions:[],settingsId:null,region:'',year:thisYear(),half:thisHalf(),doc:null,dirty:false,sel:null,undo:[],busy:false,note:''};
 let seq=0;const uid=p=>p+Date.now().toString(36)+(++seq).toString(36);
 const db=()=>{try{return typeof dfSupabase!=='undefined'?dfSupabase:null;}catch(_){return null;}};
 const profile=()=>{try{return typeof dfCloudProfile!=='undefined'?dfCloudProfile:null;}catch(_){return null;}};
 const user=()=>{try{return typeof dfCloudUser!=='undefined'?dfCloudUser:null;}catch(_){return null;}};
 const admin=()=>{const p=profile();return !!p&&p.role==='admin'&&p.active!==false;};

 /* ── 자료 모양 ─────────────────────────────────────────── */
 const COLS=[['순번',5,'no'],['회 사 명',22,'text'],['대표자',8,'text'],['회 사 주 소',27,'text'],['회사전화',12,'text'],['방지\n시설',6,'text'],['측정\n일자',10,'date']];
 const column=(label,width,kind)=>({id:uid('c'),label,width,kind:kind||'text'});
 const blankRow=()=>({id:uid('r'),cells:{}});
 const blankSection=title=>({id:uid('s'),title:title||'',columns:COLS.map(c=>column(c[0],c[1],c[2])),rows:[blankRow(),blankRow(),blankRow()]});
 function blankDoc(region,year,half){
  return {schema:SCHEMA,orientation:'portrait',letter:{show:true,org:'주식회사 드림포이엔',to:'경기도자동차검사정비사업조합 '+region+'협의회',via:'',title:year+'년도 '+halfName(half)+' 대기배출시설 자가측정 완료의 건',body:'',mark:'- 아 래 -',detail:'',docNo:'',signer:'',address:'',contact:'',seal:true,logo:true},
   heading:'대기배출시설 자가측정 신청업체 현황',asOf:'',sections:[blankSection('1. 협회 선정업체 측정 - [  개소 ]')]};
 }
 function normalize(raw){
  const c=raw&&typeof raw==='object'?JSON.parse(JSON.stringify(raw)):{};c.schema=SCHEMA;c.orientation=c.orientation==='landscape'?'landscape':'portrait';
  const l=c.letter=c.letter&&typeof c.letter==='object'?c.letter:{};l.show=l.show!==false&&('show' in l);['org','to','via','title','body','mark','detail','docNo','signer','address','contact'].forEach(k=>{l[k]=typeof l[k]==='string'?l[k]:'';});l.seal=l.seal!==false;l.logo=l.logo!==false;
  c.heading=typeof c.heading==='string'?c.heading:'';c.asOf=typeof c.asOf==='string'?c.asOf:'';
  c.sections=(Array.isArray(c.sections)?c.sections:[]).map(s=>{
   const cols=(Array.isArray(s.columns)?s.columns:[]).map(x=>({id:String(x.id||uid('c')),label:String(x.label??''),width:Math.min(60,Math.max(3,Number(x.width)||10)),kind:['no','date'].includes(x.kind)?x.kind:'text'}));
   if(!cols.length)COLS.forEach(x=>cols.push(column(x[0],x[1],x[2])));
   const ids=new Set(cols.map(x=>x.id));
   const rows=(Array.isArray(s.rows)?s.rows:[]).map(r=>{const cells={},auto={};Object.entries(r.cells||{}).forEach(([k,v])=>{if(ids.has(k)&&v!==''&&v!=null)cells[k]=String(v);});Object.keys(r.auto||{}).forEach(k=>{if(ids.has(k)&&r.auto[k])auto[k]=true;});const row={id:String(r.id||uid('r')),cells};if(['red','blue'].includes(r.tone))row.tone=r.tone;if(Object.keys(auto).length)row.auto=auto;return row;});
   return {id:String(s.id||uid('s')),title:String(s.title??''),columns:cols,rows};
  });
  return c;
 }
 const key=label=>String(label||'').replace(/\s+/g,'');
 const nameColumn=s=>s.columns.find(c=>/회사명|업체명|상호|사업장/.test(key(c.label)))||s.columns.find(c=>c.kind==='text')||null;
 const dateColumn=s=>s.columns.find(c=>c.kind==='date')||null;
 // 업체 이름 견주기: 첫 줄만, (주)·㈜·주식회사·띄어쓰기·기호를 빼고 본다.
 const companyKey=v=>String(v||'').split('\n')[0].replace(/\(주\)|㈜|주식회사|\(유\)|㈲|유한회사/g,'').replace(/[\s·.,\-_()（）\[\]]/g,'').toLowerCase();
 const period=(year,half)=>half===1?[year+'-01-01',year+'-06-30']:[year+'-07-01',year+'-12-31'];
 const shortDate=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||''));return m?m[1].slice(2)+'.'+m[2]+'.'+m[3]:'';};
 // 일지(시료채취기록)의 측정일을 현황 표에 넣는다. 직접 적은 칸은 그대로 두고, 빈 칸과 앞서 자동으로 채운 칸만 바꾼다.
 function applyDates(content,records){
  const byName=new Map();records.forEach(r=>{const k=companyKey(r.company_name),d=String(r.measure_date||'').slice(0,10);if(!k||!/^\d{4}-\d{2}-\d{2}$/.test(d))return;if(!byName.has(k)||byName.get(k)<d)byName.set(k,d);});
  const out={filled:0,kept:0,none:0,changed:false};
  content.sections.forEach(s=>{const nc=nameColumn(s),dc=dateColumn(s);if(!nc||!dc)return;
   s.rows.forEach(r=>{const name=companyKey(r.cells[nc.id]);if(!name)return;const found=byName.get(name),cur=r.cells[dc.id]||'',wasAuto=!!(r.auto&&r.auto[dc.id]);
    if(!found){if(!cur)out.none++;return;}
    const text=shortDate(found);
    if(cur&&!wasAuto){out.kept++;return;}
    if(cur!==text||!wasAuto){r.cells[dc.id]=text;r.auto=Object.assign({},r.auto,{[dc.id]:true});out.changed=true;}
    out.filled++;});});
  return out;
 }
 // 지난 반기를 이어받아 새 반기를 만든다: 업체 목록은 그대로, 측정일자 칸만 비운다.
 function carry(prev,region,year,half,from){
  const c=normalize(prev);c.asOf='';
  const swap=t=>String(t||'').replace(new RegExp(from.year+'년도\\s*'+halfName(from.half),'g'),year+'년도 '+halfName(half)).replace(new RegExp(from.year+'년도','g'),year+'년도');
  c.letter.title=swap(c.letter.title);c.letter.body=swap(c.letter.body);c.letter.docNo='';
  c.sections.forEach(s=>{s.id=uid('s');const dates=s.columns.filter(x=>x.kind==='date').map(x=>x.id);s.rows.forEach(r=>{r.id=uid('r');dates.forEach(id=>{delete r.cells[id];});delete r.auto;});});
  return c;
 }
 const fileName=(ext)=>'협의회 측정현황_'+state.region+'_'+state.year+'년 '+halfName(state.half)+'.'+ext;

 /* ── 서버 ─────────────────────────────────────────────── */
 const missingTable=e=>!!e&&(e.code==='42P01'||e.code==='PGRST205'||/council_status_docs/.test(e.message||'')&&/not find|does not exist|schema cache/i.test(e.message||''));
 async function loadIndex(){
  const client=db();if(!client)throw Error('로그인 정보를 확인하지 못했습니다.');
  const {data,error}=await client.from(TABLE).select('id,region,year,half,updated_at,updated_by_name').order('year',{ascending:false});
  if(error){if(missingTable(error)){state.missing=true;state.index=[];state.regions=DEFAULT_REGIONS.slice();return;}throw error;}
  state.missing=false;const rows=data||[];state.index=rows.filter(r=>Number(r.half)===1||Number(r.half)===2).map(r=>({id:r.id,region:r.region,year:Number(r.year),half:Number(r.half),updated_at:r.updated_at,updated_by_name:r.updated_by_name||''}));
  const setting=rows.find(r=>Number(r.half)===0);state.settingsId=setting?setting.id:null;let saved=[];
  if(setting){const one=await client.from(TABLE).select('content').eq('id',setting.id).maybeSingle();saved=Array.isArray(one.data?.content?.regions)?one.data.content.regions.map(String):[];}
  const list=saved.length?saved.slice():DEFAULT_REGIONS.slice();state.index.forEach(r=>{if(!list.includes(r.region))list.push(r.region);});state.regions=list;
 }
 async function saveRegions(){
  const client=db(),row={region:'_설정',year:0,half:0,content:{regions:state.regions},updated_at:new Date().toISOString(),updated_by:user()?.id||null,updated_by_name:profile()?.name||''};
  const q=state.settingsId?client.from(TABLE).update(row).eq('id',state.settingsId).select('id'):client.from(TABLE).insert(row).select('id');
  const {data,error}=await q;if(error)throw error;const saved=Array.isArray(data)?data[0]:data;if(saved?.id)state.settingsId=saved.id;
 }
 const entry=(region,year,half)=>state.index.find(r=>r.region===region&&r.year===year&&r.half===half)||null;
 async function fetchDoc(region,year,half){
  const e=entry(region,year,half);if(!e)return null;
  const {data,error}=await db().from(TABLE).select('id,region,year,half,content,updated_at,updated_by_name').eq('id',e.id).maybeSingle();if(error)throw error;if(!data)return null;
  return {id:data.id,updated_at:data.updated_at,updated_by_name:data.updated_by_name||'',content:normalize(data.content)};
 }
 async function writeDoc(region,year,half,content,prior){
  const client=db(),row={region,year,half,content,updated_at:new Date().toISOString(),updated_by:user()?.id||null,updated_by_name:profile()?.name||''};
  if(prior?.id){
   const {data,error}=await client.from(TABLE).update(row).eq('id',prior.id).eq('updated_at',prior.updated_at).select('id,updated_at');if(error)throw error;
   const saved=Array.isArray(data)?data[0]:data;if(!saved)throw Object.assign(Error('다른 창에서 먼저 저장된 내용이 있습니다. 새로 고친 뒤 다시 고쳐 주세요.'),{conflict:true});
   return {id:saved.id,updated_at:saved.updated_at||row.updated_at};
  }
  const {data,error}=await client.from(TABLE).insert(row).select('id,updated_at');if(error){if(error.code==='23505')throw Error('같은 지역·반기의 현황이 이미 있습니다. 새로 고친 뒤 확인해 주세요.');throw error;}
  const saved=Array.isArray(data)?data[0]:data;return {id:saved.id,updated_at:saved.updated_at||row.updated_at};
 }
 async function records(year,half){
  const [from,to]=period(year,half),client=db(),all=[];
  for(let start=0;start<20000;start+=1000){const {data,error}=await client.from('dreampoen_repository').select('receipt_no,measure_date,company_name,hidden').gte('measure_date',from).lte('measure_date',to).order('receipt_no',{ascending:true}).range(start,start+999);if(error)throw error;all.push(...(data||[]));if(!data||data.length<1000)break;}
  return all.filter(r=>r.hidden!==true&&r.measure_date&&String(r.measure_date).slice(0,10)>=from&&String(r.measure_date).slice(0,10)<=to);
 }

 /* ── 종이 모양 (화면 · 미리보기 · PDF 공용) ─────────────── */
 const PAPER_CSS=`
.cs-paper,.cs-paper *{box-sizing:border-box}
.cs-paper{background:#fff;color:#111;font-family:"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR",sans-serif;font-size:9.5pt;line-height:1.45;width:210mm;padding:14mm 13mm 12mm;position:relative}
.cs-paper[data-orient="landscape"]{width:297mm;padding:12mm 12mm 10mm}
.cs-page{height:297mm;overflow:hidden;display:flex;flex-direction:column}
.cs-page[data-orient="landscape"]{height:210mm}
.cs-page .cs-flow{flex:1 1 auto;min-height:0;overflow:hidden}
.cs-paper table{min-width:0;width:100%;border-collapse:collapse;table-layout:fixed;margin:0}
.cs-letter-box{border:1px solid #111;display:flex;flex-direction:column;min-height:262mm;position:relative}
.cs-letter-org{font-size:19pt;font-weight:700;text-align:center;letter-spacing:.02em;padding:7mm 4mm 5mm;position:relative}
.cs-letter-logo{position:absolute;left:5mm;top:3.5mm;width:13mm;height:auto}
.cs-letter-head{border-bottom:2px solid #111;padding:0 2.5mm 2mm}
.cs-letter-head div{display:grid;grid-template-columns:30mm 1fr;min-height:8.5mm;align-items:center;font-size:10.5pt}
.cs-letter-body{padding:7mm 2.5mm 0;font-size:10.5pt;line-height:1.9;white-space:pre-wrap;min-height:26mm}
.cs-letter-mark{text-align:center;font-size:10.5pt;padding:5mm 0 9mm;min-height:8mm;white-space:pre-wrap}
.cs-letter-detail{padding:4mm 2.5mm 0 32mm;font-size:10.5pt;font-weight:700;line-height:2;white-space:pre-wrap;flex:1 1 auto}
.cs-letter-org.foot{padding:10mm 4mm 9mm}
.cs-letter-sign{display:grid;grid-template-columns:1fr 1fr;align-items:end;padding:0 2.5mm 4mm;font-size:9.5pt;position:relative}
.cs-letter-sign .signer{text-align:center;position:relative;padding:5mm 0}
.cs-letter-seal{position:absolute;right:6mm;top:50%;width:22mm;height:22mm;transform:translateY(-50%);opacity:.92;pointer-events:none}
.cs-letter-foot{padding:0 2.5mm 4mm;font-size:9.5pt;line-height:2;white-space:pre-wrap}
.cs-heading{font-size:17pt;font-weight:700;text-align:center;margin:3mm 0 0;letter-spacing:.01em}
.cs-heading-rule{border:0;border-top:1px dashed #111;width:58%;margin:4mm auto 2mm}
.cs-asof{text-align:right;font-size:10pt;margin:0 6mm 4mm 0}
.cs-sec-title{font-size:10.5pt;font-weight:700;color:#1d3fbf;margin:5mm 0 3mm;white-space:pre-wrap;min-height:5mm}
.cs-table th,.cs-table td{border:1px solid #111;padding:1.15mm 1mm;text-align:center;vertical-align:middle;font-size:8.6pt;font-weight:700;line-height:1.35;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}
.cs-table th{font-size:8.4pt;background:#fff}
.cs-table tr[data-tone="red"] td{color:#e11414}
.cs-table tr[data-tone="blue"] td{color:#1d3fbf}
.cs-paper[data-orient="landscape"] .cs-table th,.cs-paper[data-orient="landscape"] .cs-table td{font-size:8pt;padding:1mm .8mm}
`;
 const text=v=>esc(v);
 function letterHTML(l,edit){
  const f=(name,cls,tag)=>'<'+(tag||'div')+' class="'+cls+'"'+(edit?' contenteditable="plaintext-only" spellcheck="false" data-f="letter.'+name+'"':'')+'>'+text(l[name])+'</'+(tag||'div')+'>';
  return '<div class="cs-letter-box"><div class="cs-letter-org">'+(l.logo?'<img class="cs-letter-logo" src="dreamforen_ci.jpg" alt="">':'')+f('org','','span')+'</div>'
   +'<div class="cs-letter-head"><div><b>수신자</b>'+f('to','','span')+'</div><div><b>(경유)</b>'+f('via','','span')+'</div><div><b>제  목</b>'+f('title','','span')+'</div></div>'
   +f('body','cs-letter-body')+f('mark','cs-letter-mark')+f('detail','cs-letter-detail')
   +'<div class="cs-letter-org foot"><span>'+text(l.org)+'</span></div>'
   +'<div class="cs-letter-sign"><div>시행 '+f('docNo','','span')+'</div><div class="signer">'+f('signer','','span')+(l.seal?'<img class="cs-letter-seal" src="company_seal.png" alt="">':'')+'</div></div>'
   +f('address','cs-letter-foot')+f('contact','cs-letter-foot')+'</div>';
 }
 const colgroup=s=>{const total=s.columns.reduce((a,c)=>a+c.width,0)||1;return '<colgroup>'+s.columns.map(c=>'<col style="width:'+(c.width/total*100).toFixed(3)+'%">').join('')+'</colgroup>';};
 const headRow=(s,si,edit)=>'<tr>'+s.columns.map((c,ci)=>'<th'+(edit?' contenteditable="plaintext-only" spellcheck="false" data-s="'+si+'" data-h="'+ci+'"':'')+'>'+text(c.label)+'</th>').join('')+'</tr>';
 const bodyRow=(s,si,r,ri,edit)=>'<tr'+(r.tone?' data-tone="'+r.tone+'"':'')+'>'+s.columns.map((c,ci)=>'<td'+(edit?' contenteditable="plaintext-only" spellcheck="false" data-s="'+si+'" data-r="'+ri+'" data-c="'+ci+'"'+(r.auto&&r.auto[c.id]?' data-auto="1" title="일지의 측정일에서 자동으로 채운 칸입니다. 직접 고치면 그 값을 씁니다."':''):'')+'>'+text(r.cells[c.id]||'')+'</td>').join('')+'</tr>';
 const tableHTML=(s,si,edit)=>'<table class="cs-table">'+colgroup(s)+'<thead>'+headRow(s,si,edit)+'</thead><tbody>'+s.rows.map((r,ri)=>bodyRow(s,si,r,ri,edit)).join('')+'</tbody></table>';
 function editorHTML(c){
  const o=c.orientation;
  return (c.letter.show?'<section class="cs-paper cs-sheet" data-orient="portrait">'+letterHTML(c.letter,true)+'</section>':'')
   +'<section class="cs-paper cs-sheet" data-orient="'+o+'"><div class="cs-heading" contenteditable="plaintext-only" spellcheck="false" data-f="heading">'+text(c.heading)+'</div><hr class="cs-heading-rule"><div class="cs-asof"><span contenteditable="plaintext-only" spellcheck="false" data-f="asOf" data-ph="예: 2026. 12. 29.">'+text(c.asOf)+'</span> 현재</div>'
   +c.sections.map((s,si)=>'<div class="cs-sec" data-sec="'+si+'"><div class="cs-sec-title" contenteditable="plaintext-only" spellcheck="false" data-f="sections.'+si+'.title" data-ph="표 제목 (예: 1. 협회 선정업체 측정 - [ 41개소 ])">'+text(s.title)+'</div><div class="cs-sec-hint">표 '+s.rows.length+'줄 · 칸 '+s.columns.length+'개</div>'+tableHTML(s,si,true)+'</div>').join('')
   +'<button type="button" class="cs-add-sec" data-cs="add-section">+ 표 추가</button></section>';
 }
 // 미리보기·PDF: A4에 맞춰 줄 단위로 장을 나눈다(표 머리는 장마다 다시 넣는다).
 function paginate(c){
  const host=document.createElement('div');host.className='cs-render';document.body.append(host);
  const page=orient=>{const el=document.createElement('section');el.className='cs-paper cs-page';el.dataset.orient=orient;el.innerHTML='<div class="cs-flow"></div>';host.append(el);return el.firstChild;};
  if(c.letter.show){const flow=page('portrait');flow.innerHTML=letterHTML(c.letter,false);}
  let flow=page(c.orientation);const over=()=>flow.scrollHeight>flow.clientHeight+1;
  const top=document.createElement('div');top.innerHTML='<div class="cs-heading">'+text(c.heading)+'</div><hr class="cs-heading-rule"><div class="cs-asof">'+text(c.asOf)+(c.asOf?' 현재':'')+'</div>';flow.append(top);
  c.sections.forEach((s,si)=>{
   const title=()=>{const t=document.createElement('div');t.className='cs-sec-title';t.textContent=s.title;return t;};
   const table=()=>{const t=document.createElement('table');t.className='cs-table';t.innerHTML=colgroup(s)+'<thead>'+headRow(s,si,false)+'</thead><tbody></tbody>';return t;};
   const row=(r,ri)=>{const holder=document.createElement('tbody');holder.innerHTML=bodyRow(s,si,r,ri,false);return holder.firstChild;};
   let head=s.title?title():null,tbl=table();if(head)flow.append(head);flow.append(tbl);
   if(s.rows.length)tbl.tBodies[0].append(row(s.rows[0],0));
   if(over()&&flow.children.length>(head?2:1)){if(head)head.remove();tbl.remove();flow=page(c.orientation);if(head)flow.append(head);flow.append(tbl);}
   for(let ri=1;ri<s.rows.length;ri++){const tr=row(s.rows[ri],ri);tbl.tBodies[0].append(tr);if(over()){tr.remove();flow=page(c.orientation);tbl=table();flow.append(tbl);tbl.tBodies[0].append(tr);}}
  });
  return host;
 }
 let deps;
 function tools(){
  const once=(name,ready)=>ready()?Promise.resolve():new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=new URL('vendor/'+name,document.baseURI).href;el.onload=()=>ready()?resolve():reject(Error('PDF 기능을 불러오지 못했습니다.'));el.onerror=()=>reject(Error('PDF 기능을 불러오지 못했습니다. 연결을 확인해 주세요.'));document.head.append(el);});
  if(!deps)deps=Promise.all([once('pdf-lib-1.17.1.min.js',()=>!!window.PDFLib?.PDFDocument),once('html2canvas-1.4.1.min.js',()=>typeof window.html2canvas==='function')]).catch(e=>{deps=null;throw e;});return deps;
 }
 async function pdfBytes(content){
  await tools();const host=paginate(content);
  try{await Promise.all([...host.querySelectorAll('img')].map(img=>img.complete?null:new Promise(done=>{img.onload=img.onerror=done;})));
   const doc=await window.PDFLib.PDFDocument.create(),A=595.28,B=841.89;
   for(const page of host.querySelectorAll('.cs-page')){const land=page.dataset.orient==='landscape',W=land?B:A,H=land?A:B;const canvas=await window.html2canvas(page,{scale:2,backgroundColor:'#fff',logging:false,useCORS:true});const png=await doc.embedPng(canvas.toDataURL('image/png'));doc.addPage([W,H]).drawImage(png,{x:0,y:0,width:W,height:H});}
   return {bytes:await doc.save(),pages:host.querySelectorAll('.cs-page').length};
  }finally{host.remove();}
 }
 function preview(){
  const c=collect(),host=paginate(c),pages=host.querySelectorAll('.cs-page').length,html=host.innerHTML;host.remove();
  const popup=window.open('about:blank','_blank');if(!popup)throw Error('브라우저에서 팝업을 허용해 주세요.');
  popup.document.open();popup.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><base href="'+esc(new URL('.',document.baseURI).href)+'"><title>'+esc(fileName('pdf').replace(/\.pdf$/,''))+'</title><style>'+PAPER_CSS+'body{margin:0;background:#e9edf2}.cs-tools{position:sticky;top:0;z-index:2;display:flex;gap:12px;align-items:center;justify-content:center;padding:10px;background:#1f2d3d;color:#fff;font:600 14px "Malgun Gothic",sans-serif}.cs-tools button{font:inherit;padding:7px 16px;border:0;border-radius:8px;background:#fff;color:#1f2d3d;cursor:pointer}.cs-page{margin:14px auto;box-shadow:0 2px 14px rgba(15,23,42,.18)}@page{size:A4 portrait;margin:0}@page wide{size:A4 landscape;margin:0}@media print{body{background:#fff}.cs-tools{display:none}.cs-page{margin:0;box-shadow:none;break-after:page}.cs-page[data-orient="landscape"]{page:wide}.cs-page:last-child{break-after:auto}}</style></head><body><nav class="cs-tools"><span>'+pages+'장</span><button onclick="window.print()">인쇄 · PDF로 저장</button></nav>'+html+'</body></html>');popup.document.close();
 }
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}

 /* ── 화면 ─────────────────────────────────────────────── */
 function panel(){
  let el=$('dfCouncilPanel');if(el)return el;
  if(!$('dfCouncilPaperCss')){const st=document.createElement('style');st.id='dfCouncilPaperCss';st.textContent=PAPER_CSS;document.head.append(st);}
  el=document.createElement('section');el.id='dfCouncilPanel';el.hidden=true;el.setAttribute('aria-label','공업사 협의회 측정 현황');
  el.innerHTML='<header class="cs-top"><div><h1>공업사 협의회 측정 현황</h1><p>지역별 · 반기별로 한 부씩 보관합니다. 관리자만 볼 수 있습니다.</p></div><button type="button" class="cs-btn ghost" data-cs="close">닫기</button></header><div class="cs-body"><aside class="cs-side" id="csSide"></aside><div class="cs-main"><div class="cs-bar" id="csBar"></div><div class="cs-note" id="csNote" hidden></div><div class="cs-tools-row" id="csTools" hidden></div><div class="cs-stage" id="csStage"></div></div></div><input type="file" id="csFile" accept=".json,application/json" data-df-drop="off" hidden>';
  document.body.append(el);bind(el);return el;
 }
 function place(){const el=$('dfCouncilPanel'),main=document.querySelector('main.df-main-area');if(!el||!main)return;const r=main.getBoundingClientRect();el.style.left=Math.max(0,Math.round(r.left))+'px';el.style.top=Math.max(0,Math.round(r.top))+'px';}
 const message=(t,kind)=>{state.note=t||'';const n=$('csNote');if(!n)return;n.hidden=!t;n.textContent=t||'';n.dataset.kind=kind||'';};
 const years=()=>{const set=new Set([thisYear(),thisYear()+1,state.year]);state.index.forEach(r=>set.add(r.year));return [...set].sort((a,b)=>b-a);};
 function drawSide(){
  const side=$('csSide');if(!side)return;
  side.innerHTML='<h2>지역</h2>'+state.regions.map(r=>{const n=state.index.filter(x=>x.region===r).length,has=!!entry(r,state.year,state.half);return '<button type="button" class="cs-region'+(r===state.region?' on':'')+'" data-cs-region="'+esc(r)+'"><span>'+esc(r)+'</span><em'+(has?' class="has"':'')+'>'+(has?'작성':'—')+'</em><small>'+n+'부</small></button>';}).join('')+'<button type="button" class="cs-region add" data-cs="add-region">+ 지역 추가</button>';
 }
 function drawBar(){
  const bar=$('csBar');if(!bar)return;const d=state.doc;
  bar.innerHTML='<div class="cs-when"><select id="csYear" aria-label="연도">'+years().map(y=>'<option value="'+y+'"'+(y===state.year?' selected':'')+'>'+y+'년</option>').join('')+'</select><div class="cs-seg" role="tablist">'+[1,2].map(h=>'<button type="button" data-cs-half="'+h+'" class="'+(h===state.half?'on':'')+'">'+halfName(h)+(entry(state.region,state.year,h)?' <i></i>':'')+'</button>').join('')+'</div></div>'
   +'<div class="cs-title"><b>'+esc(state.region)+' · '+state.year+'년 '+halfName(state.half)+'</b>'+(d?(state.dirty?'<span class="cs-dirty">저장하지 않은 변경사항</span>':d.id?'<span class="cs-saved">저장됨'+(d.updated_by_name?' · '+esc(d.updated_by_name):'')+'</span>':'<span class="cs-dirty">아직 저장 전</span>'):'')+'</div>'
   +'<div class="cs-actions">'+(d?'<button type="button" class="cs-btn primary" data-cs="save"'+(state.dirty||!d.id?'':' disabled')+'>저장</button><button type="button" class="cs-btn" data-cs="preview">PDF 미리보기</button><button type="button" class="cs-btn" data-cs="pdf">PDF 저장</button><button type="button" class="cs-btn" data-cs="link" title="이 반기의 시료채취기록지(일지) 측정일을 측정일자 칸에 넣습니다. 직접 적은 칸은 바꾸지 않습니다.">일지 측정일 가져오기</button>':'')+'<button type="button" class="cs-btn" data-cs="import">파일 가져오기</button>'+(d?'<button type="button" class="cs-btn" data-cs="export">백업 받기</button>'+(d.id?'<button type="button" class="cs-btn danger" data-cs="delete">이 반기 지우기</button>':''):'')+'</div>';
 }
 function drawTools(){
  const el=$('csTools');if(!el)return;const d=state.doc;el.hidden=!d;if(!d)return;const c=d.content,on=!!state.sel,g=(label,items)=>'<div class="cs-group"><span>'+label+'</span>'+items.map(i=>'<button type="button" data-cs="'+i[0]+'"'+(i[2]===false?' disabled':'')+' title="'+esc(i[3]||'')+'">'+i[1]+'</button>').join('')+'</div>';
  el.innerHTML=g('줄',[['row-above','위에 추가',on],['row-below','아래에 추가',on],['row-up','▲ 위로',on],['row-down','▼ 아래로',on],['row-del','삭제',on]])
   +g('칸',[['col-left','왼쪽에 추가',on],['col-right','오른쪽에 추가',on],['col-prev','◀ 왼쪽으로',on],['col-next','▶ 오른쪽으로',on],['col-narrow','좁게',on],['col-wide','넓게',on],['col-date','측정일자 칸',on,'이 칸을 일지 측정일이 들어가는 칸으로 정합니다'],['col-del','삭제',on]])
   +g('글자색',[['tone-','검정',on],['tone-red','빨강',on],['tone-blue','파랑',on]])
   +g('표',[['renumber','순번 다시 매기기',on],['sec-del','이 표 삭제',on]])
   +g('용지',[['orient-portrait',c.orientation==='portrait'?'● 세로':'세로'],['orient-landscape',c.orientation==='landscape'?'● 가로':'가로']])
   +g('공문',[['letter',c.letter.show?'☑ 첫 장에 넣기':'☐ 첫 장에 넣기'],['seal',c.letter.seal?'☑ 직인':'☐ 직인',c.letter.show],['logo',c.letter.logo?'☑ 로고':'☐ 로고',c.letter.show]])
   +g('',[['undo','↶ 되돌리기',state.undo.length>0]])+(on?'':'<small class="cs-tip">표의 칸을 누르면 줄·칸 단추를 쓸 수 있습니다. ↑↓ 방향키와 Enter로 아래·위 칸으로 옮깁니다.</small>');
 }
 function drawStage(){
  const stage=$('csStage');if(!stage)return;
  if(state.missing){stage.innerHTML='<div class="cs-empty"><h3>아직 보관할 곳이 없습니다</h3><p>이 메뉴를 처음 쓰려면 받으신 SQL 파일을 Supabase에서 한 번 실행해야 합니다.<br>실행한 뒤 이 화면을 다시 열어 주세요.</p></div>';return;}
  if(!state.doc){const before=previous();stage.innerHTML='<div class="cs-empty"><h3>'+esc(state.region)+' · '+state.year+'년 '+halfName(state.half)+' 현황이 아직 없습니다</h3><p>아래에서 하나를 골라 시작하세요.</p><div class="cs-empty-actions">'+(before?'<button type="button" class="cs-btn primary" data-cs="new-carry">'+before.year+'년 '+halfName(before.half)+'에서 이어 만들기</button>':'')+'<button type="button" class="cs-btn'+(before?'':' primary')+'" data-cs="new-blank">빈 양식으로 만들기</button><button type="button" class="cs-btn" data-cs="import">파일 가져오기</button></div>'+(before?'<small>이어 만들면 업체 목록은 그대로 두고 측정일자 칸만 비웁니다.</small>':'')+'</div>';return;}
  stage.innerHTML='<div class="cs-doc">'+editorHTML(state.doc.content)+'</div>';
 }
 function draw(){drawSide();drawBar();drawTools();drawStage();message(state.note,$('csNote')?.dataset.kind);}
 const previous=()=>state.index.filter(r=>r.region===state.region&&(r.year<state.year||r.year===state.year&&r.half<state.half)).sort((a,b)=>b.year-a.year||b.half-a.half)[0]||null;
 // 화면의 글자를 자료로 옮긴다.
 function collect(){
  const d=state.doc,stage=$('csStage');if(!d||!stage)return d?d.content:null;const c=d.content,read=el=>el.innerText.replace(/\u00a0/g,' ').replace(/\n$/,'').replace(/[ \t]+$/gm,'');
  stage.querySelectorAll('[data-f]').forEach(el=>{const path=el.dataset.f.split('.');let o=c;for(let i=0;i<path.length-1;i++)o=o?.[path[i]];if(o)o[path[path.length-1]]=read(el);});
  stage.querySelectorAll('th[data-h]').forEach(el=>{const col=c.sections[+el.dataset.s]?.columns[+el.dataset.h];if(col)col.label=read(el);});
  stage.querySelectorAll('td[data-c]').forEach(el=>{const s=c.sections[+el.dataset.s],r=s?.rows[+el.dataset.r],col=s?.columns[+el.dataset.c];if(!r||!col)return;const v=read(el);if(v)r.cells[col.id]=v;else delete r.cells[col.id];});
  return c;
 }
 const touch=()=>{if(!state.dirty){state.dirty=true;drawBar();}};
 const snapshot=()=>{collect();state.undo.push(JSON.stringify(state.doc.content));if(state.undo.length>40)state.undo.shift();};
 function focusCell(s,r,c){const el=$('csStage')?.querySelector('td[data-s="'+s+'"][data-r="'+r+'"][data-c="'+c+'"]');if(!el)return false;el.focus();const range=document.createRange();range.selectNodeContents(el);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);return true;}
 function redraw(sel){const y=$('csStage')?.scrollTop||0;state.sel=sel||null;drawStage();drawTools();const st=$('csStage');if(st)st.scrollTop=y;if(sel)focusCell(sel.s,sel.r,sel.c);}
 function structural(action){
  const d=state.doc;if(!d)return;const c=d.content,sel=state.sel,s=sel?c.sections[sel.s]:null;
  const need=()=>{if(!s){message('먼저 표의 칸을 눌러 주세요.','warn');return false;}return true;};
  if(action==='undo'){if(!state.undo.length)return;d.content=normalize(JSON.parse(state.undo.pop()));touch();redraw(null);return;}
  if(action==='add-section'){snapshot();c.sections.push(blankSection((c.sections.length+1)+'. '));touch();redraw({s:c.sections.length-1,r:0,c:1});return;}
  if(action.startsWith('orient-')){snapshot();c.orientation=action.slice(7);touch();redraw(sel);return;}
  if(action==='letter'||action==='seal'||action==='logo'){snapshot();if(action==='letter')c.letter.show=!c.letter.show;else c.letter[action]=!c.letter[action];touch();redraw(sel);return;}
  if(!need())return;snapshot();let r=Math.min(sel.r,Math.max(0,s.rows.length-1)),ci=Math.min(sel.c,s.columns.length-1);
  if(action==='row-above'){s.rows.splice(r,0,blankRow());}
  else if(action==='row-below'){s.rows.splice(r+1,0,blankRow());r+=1;}
  else if(action==='row-up'){if(r>0){[s.rows[r-1],s.rows[r]]=[s.rows[r],s.rows[r-1]];r-=1;}}
  else if(action==='row-down'){if(r<s.rows.length-1){[s.rows[r+1],s.rows[r]]=[s.rows[r],s.rows[r+1]];r+=1;}}
  else if(action==='row-del'){const row=s.rows[r];if(row&&Object.keys(row.cells).length&&!window.confirm('이 줄을 지울까요?\n\n'+s.columns.map(x=>row.cells[x.id]).filter(Boolean).join(' · ').slice(0,120))){state.undo.pop();return;}s.rows.splice(r,1);if(!s.rows.length)s.rows.push(blankRow());r=Math.min(r,s.rows.length-1);}
  else if(action==='col-left'){s.columns.splice(ci,0,column('',10));}
  else if(action==='col-right'){s.columns.splice(ci+1,0,column('',10));ci+=1;}
  else if(action==='col-prev'){if(ci>0){[s.columns[ci-1],s.columns[ci]]=[s.columns[ci],s.columns[ci-1]];ci-=1;}}
  else if(action==='col-next'){if(ci<s.columns.length-1){[s.columns[ci+1],s.columns[ci]]=[s.columns[ci],s.columns[ci+1]];ci+=1;}}
  else if(action==='col-narrow'){s.columns[ci].width=Math.max(3,Math.round(s.columns[ci].width*0.87*10)/10);}
  else if(action==='col-wide'){s.columns[ci].width=Math.min(60,Math.round(s.columns[ci].width*1.15*10)/10);}
  else if(action==='col-date'){const col=s.columns[ci],was=col.kind==='date';s.columns.forEach(x=>{if(x.kind==='date')x.kind='text';});col.kind=was?'text':'date';message(was?'측정일자 칸 지정을 풀었습니다.':'"'+col.label.replace(/\n/g,'')+'" 칸에 일지 측정일을 넣습니다.','ok');}
  else if(action==='col-del'){const col=s.columns[ci];if(s.columns.length<=1){state.undo.pop();message('칸은 하나 이상 있어야 합니다.','warn');return;}const used=s.rows.filter(x=>x.cells[col.id]).length;if(used&&!window.confirm('"'+(col.label.replace(/\n/g,'')||'이름 없는 칸')+'" 칸을 지울까요?\n내용이 적힌 '+used+'줄의 글도 함께 지워집니다. (되돌리기로 살릴 수 있습니다)')){state.undo.pop();return;}s.columns.splice(ci,1);s.rows.forEach(x=>{delete x.cells[col.id];if(x.auto)delete x.auto[col.id];});ci=Math.min(ci,s.columns.length-1);}
  else if(action.startsWith('tone-')){const tone=action.slice(5),row=s.rows[r];if(tone)row.tone=tone;else delete row.tone;}
  else if(action==='renumber'){const no=s.columns.find(x=>x.kind==='no')||s.columns[0],nc=nameColumn(s);let n=0;s.rows.forEach(x=>{if(nc&&!x.cells[nc.id]){delete x.cells[no.id];return;}x.cells[no.id]=String(++n);});message('순번을 1부터 '+n+'까지 다시 매겼습니다. (이름이 빈 줄은 건너뜁니다)','ok');}
  else if(action==='sec-del'){if(!window.confirm('이 표를 통째로 지울까요?\n'+(s.title||'(제목 없음)')+' · '+s.rows.length+'줄\n(되돌리기로 살릴 수 있습니다)')){state.undo.pop();return;}c.sections.splice(sel.s,1);touch();redraw(null);return;}
  else{state.undo.pop();return;}
  touch();redraw({s:sel.s,r,c:ci});
 }
 async function choose(region,year,half,force){
  if(!force&&!leave())return false;
  state.region=region;state.year=year;state.half=half;state.doc=null;state.dirty=false;state.sel=null;state.undo=[];message('');draw();
  if(state.missing)return true;
  try{const doc=await fetchDoc(region,year,half);if(state.region!==region||state.year!==year||state.half!==half)return true;state.doc=doc;draw();if(doc&&year>=AUTO_FROM)await link(false);}
  catch(e){message('현황을 불러오지 못했습니다. '+(e.message||e),'error');}
  return true;
 }
 const leave=()=>!state.dirty||window.confirm('저장하지 않은 변경사항이 있습니다.\n저장하지 않고 넘어갈까요?');
 async function save(){
  const d=state.doc;if(!d||state.busy)return false;collect();state.busy=true;message('저장하는 중입니다…');
  try{const saved=await writeDoc(state.region,state.year,state.half,d.content,d.id?d:null);d.id=saved.id;d.updated_at=saved.updated_at;d.updated_by_name=profile()?.name||'';state.dirty=false;
   const e=entry(state.region,state.year,state.half);if(e){e.id=d.id;e.updated_at=d.updated_at;}else state.index.push({id:d.id,region:state.region,year:state.year,half:state.half,updated_at:d.updated_at,updated_by_name:d.updated_by_name});
   message('저장했습니다.','ok');drawSide();drawBar();return true;}
  catch(e){message('저장하지 못했습니다. '+(e.message||e),'error');return false;}
  finally{state.busy=false;}
 }
 async function link(manual){
  const d=state.doc;if(!d)return;collect();
  if(!d.content.sections.some(s=>dateColumn(s))){if(manual)message('측정일자 칸이 정해지지 않았습니다. 칸을 누르고 [측정일자 칸]을 눌러 주세요.','warn');return;}
  try{if(manual)message('일지의 측정일을 확인하는 중입니다…');const list=await records(state.year,state.half),before=JSON.stringify(d.content),result=applyDates(d.content,list);
   if(result.changed){state.undo.push(before);touch();redraw(state.sel);}
   if(manual||result.changed)message('일지 측정일: '+result.filled+'곳 채움'+(result.kept?' · 직접 적은 '+result.kept+'곳은 그대로 둠':'')+(result.none?' · 일지가 없는 곳 '+result.none+'곳(업체 이름이 다르면 못 찾습니다)':'')+(result.changed?' · [저장]을 눌러야 보관됩니다.':''),'ok');}
  catch(e){if(manual)message('일지를 확인하지 못했습니다. '+(e.message||e),'error');}
 }
 async function importFile(file){
  let parsed;try{parsed=JSON.parse(await file.text());}catch(_){throw Error('가져오기 파일(.json)을 읽지 못했습니다.');}
  if(parsed?.schema!==IMPORT||!Array.isArray(parsed.docs)||!parsed.docs.length)throw Error('협의회 현황 가져오기 파일이 아닙니다.');
  const docs=parsed.docs.filter(x=>x&&typeof x.region==='string'&&x.region.trim()&&Number.isInteger(x.year)&&(x.half===1||x.half===2)).map(x=>({region:x.region.trim(),year:x.year,half:x.half,content:normalize(x.content)}));
  if(!docs.length)throw Error('가져올 현황이 없습니다.');
  const exists=docs.filter(x=>entry(x.region,x.year,x.half)),label=x=>x.region+' '+x.year+'년 '+halfName(x.half);
  if(!window.confirm('현황 '+docs.length+'부를 가져옵니다.\n\n'+docs.map(label).join('\n')+(exists.length?'\n\n이미 있는 '+exists.length+'부('+exists.map(label).join(', ')+')는 가져온 내용으로 바뀝니다.':'')+'\n\n계속할까요?'))return false;
  message('가져오는 중입니다…');let regionsChanged=false;
  for(const x of docs){const e=entry(x.region,x.year,x.half);let prior=null;if(e){const cur=await fetchDoc(x.region,x.year,x.half);prior=cur?{id:cur.id,updated_at:cur.updated_at}:null;}
   const saved=await writeDoc(x.region,x.year,x.half,x.content,prior);if(e){e.id=saved.id;e.updated_at=saved.updated_at;}else state.index.push({id:saved.id,region:x.region,year:x.year,half:x.half,updated_at:saved.updated_at,updated_by_name:profile()?.name||''});
   if(!state.regions.includes(x.region)){state.regions.push(x.region);regionsChanged=true;}}
  if(regionsChanged)await saveRegions().catch(()=>{});
  const first=docs.find(x=>x.region===state.region&&x.year===state.year&&x.half===state.half)||docs[0];state.dirty=false;await choose(first.region,first.year,first.half,true);message('현황 '+docs.length+'부를 가져와 저장했습니다.','ok');return true;
 }
 async function act(action,target){
  try{
   if(action==='close')return close();
   if(action==='add-region'){const name=(window.prompt('추가할 지역(협의회) 이름을 적어 주세요.\n예: 화성')||'').trim().slice(0,20);if(!name)return;if(state.regions.includes(name)){message('이미 있는 지역입니다.','warn');return;}if(state.missing){message('SQL을 먼저 실행해야 지역을 추가할 수 있습니다.','warn');return;}state.regions.push(name);await saveRegions();await choose(name,state.year,state.half);return;}
   if(action==='import'){if(state.missing){message('SQL을 먼저 실행해야 가져올 수 있습니다.','warn');return;}if(!leave())return;$('csFile').value='';$('csFile').click();return;}
   if(action==='new-blank'||action==='new-carry'){
    if(action==='new-carry'){const p=previous(),src=p&&await fetchDoc(p.region,p.year,p.half);if(!src)throw Error('이어받을 지난 현황을 찾지 못했습니다.');state.doc={id:null,updated_at:null,content:carry(src.content,state.region,state.year,state.half,p)};}
    else state.doc={id:null,updated_at:null,content:normalize(blankDoc(state.region,state.year,state.half))};
    state.dirty=true;state.undo=[];state.sel=null;draw();message(action==='new-carry'?'업체 목록을 이어받았습니다. 측정일자 칸은 비워 두었습니다. [저장]을 눌러야 보관됩니다.':'빈 양식입니다. 파란 테두리가 뜨는 곳을 눌러 바로 적으세요.','ok');if(state.year>=AUTO_FROM)await link(false);return;}
   if(!state.doc)return;
   if(action==='save')return void await save();
   if(action==='preview')return preview();
   if(action==='pdf'){message('PDF를 만드는 중입니다…');const out=await pdfBytes(collect());download(new Blob([out.bytes],{type:'application/pdf'}),fileName('pdf'));message('PDF '+out.pages+'장을 저장했습니다.','ok');return;}
   if(action==='link')return void await link(true);
   if(action==='export'){download(new Blob([JSON.stringify({schema:IMPORT,docs:[{region:state.region,year:state.year,half:state.half,content:collect()}]})],{type:'application/json'}),fileName('json'));message('백업 파일을 받았습니다. [파일 가져오기]로 다시 넣을 수 있습니다.','ok');return;}
   if(action==='delete'){const d=state.doc;if(!d.id)return;if(!window.confirm(state.region+' · '+state.year+'년 '+halfName(state.half)+' 현황을 지울까요?\n\n지우면 되살릴 수 없습니다. 필요하면 먼저 [백업 받기]를 눌러 주세요.'))return;const {error}=await db().from(TABLE).delete().eq('id',d.id);if(error)throw error;state.index=state.index.filter(r=>r.id!==d.id);state.doc=null;state.dirty=false;state.undo=[];state.sel=null;draw();message('지웠습니다.','ok');return;}
   structural(action);
  }catch(e){message((e&&e.message)||String(e),'error');}
 }
 function bind(el){
  el.addEventListener('click',event=>{
   const region=event.target.closest('[data-cs-region]');if(region){choose(region.dataset.csRegion,state.year,state.half);return;}
   const half=event.target.closest('[data-cs-half]');if(half){choose(state.region,state.year,Number(half.dataset.csHalf));return;}
   const button=event.target.closest('[data-cs]');if(button&&!button.disabled)act(button.dataset.cs,button);
  });
  // 단추를 눌러도 표의 칸 선택이 풀리지 않게 한다.
  el.addEventListener('mousedown',event=>{if(event.target.closest('#csTools button'))event.preventDefault();});
  el.addEventListener('change',event=>{if(event.target.id==='csYear'){const y=Number(event.target.value);choose(state.region,y,state.half).then(ok=>{if(!ok)event.target.value=String(state.year);});}
   if(event.target.id==='csFile'&&event.target.files[0])importFile(event.target.files[0]).catch(e=>message(e.message||String(e),'error'));});
  el.addEventListener('focusin',event=>{const td=event.target.closest?.('td[data-c]');const next=td?{s:+td.dataset.s,r:+td.dataset.r,c:+td.dataset.c}:null;if(!!next!==!!state.sel||next&&(next.s!==state.sel.s||next.r!==state.sel.r||next.c!==state.sel.c)){if(next||!event.target.closest?.('#csTools')){state.sel=next;drawTools();}}
   $('csStage')?.querySelectorAll('tr.cs-cur').forEach(tr=>tr.classList.remove('cs-cur'));td?.parentElement.classList.add('cs-cur');});
  el.addEventListener('input',event=>{const t=event.target;if(!t.closest?.('#csStage'))return;if(t.matches('td[data-auto]')){t.removeAttribute('data-auto');t.removeAttribute('title');const s=state.doc.content.sections[+t.dataset.s],r=s?.rows[+t.dataset.r],col=s?.columns[+t.dataset.c];if(r?.auto&&col){delete r.auto[col.id];if(!Object.keys(r.auto).length)delete r.auto;}}touch();});
  el.addEventListener('paste',event=>{const t=event.target.closest?.('[contenteditable]');if(!t||!el.contains(t))return;event.preventDefault();const v=(event.clipboardData||window.clipboardData).getData('text').replace(/\r/g,'');document.execCommand('insertText',false,v);});
  el.addEventListener('keydown',event=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(state.doc)act('save');return;}
   const td=event.target.closest?.('td[data-c]');if(!td||event.isComposing||event.ctrlKey||event.metaKey)return;
   const enter=event.key==='Enter'&&!event.shiftKey&&!event.altKey,down=event.key==='ArrowDown'&&!event.shiftKey||enter,up=event.key==='ArrowUp'&&!event.shiftKey;
   if(!down&&!up)return;if(!enter&&td.innerText.replace(/\n$/,'').includes('\n'))return;
   const s=+td.dataset.s,r=+td.dataset.r,c=+td.dataset.c,rows=state.doc.content.sections[s].rows.length;event.preventDefault();
   if(down){if(r+1<rows)focusCell(s,r+1,c);else if(enter){state.sel={s,r,c};structural('row-below');focusCell(s,r+1,c);}}
   else if(r>0)focusCell(s,r-1,c);
  });
 }
 async function open(){
  if(!admin()){window.alert('관리자만 볼 수 있는 메뉴입니다.');return false;}
  const el=panel();place();el.hidden=false;state.open=true;document.body.classList.add('df-council-open');$('dfCouncilNav')?.classList.add('cs-on');
  if(!state.region)state.region=DEFAULT_REGIONS[0];state.regions=state.regions.length?state.regions:DEFAULT_REGIONS.slice();draw();message('불러오는 중입니다…');
  try{await loadIndex();if(!state.regions.includes(state.region))state.region=state.regions[0];message('');
   // 처음 열면 가장 최근에 작성한 반기를 먼저 보여 준다.
   if(!state.ready&&!entry(state.region,state.year,state.half)){const last=state.index.filter(r=>r.region===state.region).sort((a,b)=>b.year-a.year||b.half-a.half)[0];if(last){state.year=last.year;state.half=last.half;}}
   state.ready=true;await choose(state.region,state.year,state.half,true);}
  catch(e){draw();message('불러오지 못했습니다. '+(e.message||e),'error');}
  return true;
 }
 function close(force){
  if(!state.open)return true;if(!force&&!leave())return false;
  state.open=false;state.dirty=false;state.doc=null;state.sel=null;state.undo=[];const el=$('dfCouncilPanel');if(el)el.hidden=true;document.body.classList.remove('df-council-open');$('dfCouncilNav')?.classList.remove('cs-on');return true;
 }
 function mount(){
  const nav=$('dfCouncilNav');if(!nav||nav.dataset.csBound)return;nav.dataset.csBound='1';
  nav.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(state.open)return;open();});
  // 다른 메뉴를 누르면 이 화면을 닫는다(저장하지 않은 변경이 있으면 먼저 묻는다).
  window.addEventListener('click',event=>{if(!state.open)return;const other=event.target.closest?.('.df-sidebar .df-nav-item, .df-sidebar [data-view]');if(!other||other.id==='dfCouncilNav'||other.hasAttribute('data-menu-toggle'))return;if(!close()){event.preventDefault();event.stopImmediatePropagation();}},true);
  window.addEventListener('popstate',()=>{if(state.open)close(true);});
  window.addEventListener('resize',()=>{if(state.open)place();});
  window.addEventListener('beforeunload',event=>{if(state.open&&state.dirty){event.preventDefault();event.returnValue='';}});
  const main=document.querySelector('main.df-main-area');if(main&&window.ResizeObserver)new ResizeObserver(()=>{if(state.open)place();}).observe(main);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 window.DF_COUNCIL_STATUS={open,close,state,_model:{normalize,applyDates,carry,companyKey,paginate,pdfBytes,blankDoc,period,collect}};
})();
