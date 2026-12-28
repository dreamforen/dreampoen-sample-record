/* DFEN-QPF-17-03 (01) 시험기록부 — 작성용 품질문서의 웹 양식.
   v121.10: 항목 추가(같은 성분의 다른 시험방법 등)와 기본양식 등록. 추가한 항목도 시료채취기록지와 연동된다.
   v121.09: 전 항목(염화수소·플루오린·금속·폼알데하이드·염소·암모니아·벤젠). 항목별 기본 양식은 qpf_test_journal_defaults.js.
   v121.05: 시료채취기록지와 연동 — 검량선이 필요한 항목의 시료 중 아직 일지에 없는 것을 '대기'로 보여 주고, 새 기록부에 접수번호를 미리 넣는다.
   v121.02: 염화수소(IC). 시험일자마다 한 장, 월별로 모아 보고, 원본과 같은 A4 양식으로 PDF를 만든다.
   저장 위치: quality_documents (다른 작성용 품질문서와 같은 표, doc_no로 구분). 다른 자료는 읽기만 한다. */
(function(){'use strict';
 const CODE='DFEN-QPF-17-03',REV='01',TABLE='quality_documents',PACK='dreamforen.testjournal.v1',VIEW='qpf-test-journal',TITLE='DFEN-QPF-17-03 (01) 시험기록부';
 const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const text=v=>String(v??'').trim(),copy=v=>JSON.parse(JSON.stringify(v));
 const db=()=>typeof dfSupabase!=='undefined'?dfSupabase:null,user=()=>typeof dfCloudUser!=='undefined'?dfCloudUser:null,profile=()=>typeof dfCloudProfile!=='undefined'&&dfCloudProfile?dfCloudProfile:{};
 const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const num=v=>{const t=text(v).replace(/,/g,'');return t!==''&&Number.isFinite(Number(t))?Number(t):null;};

 // ── 시험항목. 기본 양식(반복되는 글)은 qpf_test_journal_defaults.js 에서 온다. 새 기록부는 "지난 장"을 이어받는다.
 const DEFAULTS=window.DF_TEST_JOURNAL_DEFAULTS||{};
 const item=(key,label,short,names,extra)=>({key,label,short,names,ready:!!DEFAULTS[key],cfg:DEFAULTS[key]?.cfg||{labels:{},rows:{}},form:()=>copy(DEFAULTS[key]?.form||{}),...extra});
 // mbkFactor: 방법바탕시료 µg/mL 값을 ppm(금속은 mg/Sm3)으로 바꾸는 계수. 엑셀 양식의 수식과 같다. null이면 직접 적는다.
 const ITEMS={
  hcl:item('hcl','염화수소 (IC)','염화수소',['염화수소','hcl'],{mbkFactor:100/20*22.4/35.453}),
  f:item('f','플루오린화합물 (IC)','플루오린화합물',['플루오린화합물','불소화합물'],{mbkFactor:10/40*22.4/18.998}),
  metal:item('metal','금속화합물 (ICP)','금속화합물',[],{metal:true,mbkFactor:1/4}),
  hcho:item('hcho','폼알데하이드','폼알데하이드',['hcho','폼알데하이드','포름알데하이드'],{mbkFactor:null}),
  cl2:item('cl2','염소','염소',['염소'],{mbkFactor:5/20*22.4/70.906}),
  nh3:item('nh3','암모니아','암모니아',['암모니아','nh3'],{mbkFactor:100/20*22.4/35.453}),
  benzene:item('benzene','벤젠','벤젠',['벤젠','benzene'],{mbkFactor:1/1000/3*22.4/78.12})
 };
 // 시료채취기록지의 항목 이름("염화수소(IC)", "HCHO" 등)을 괄호·빈칸 없이 비교한다.
 const itemKey=v=>text(v).normalize('NFKC').replace(/\([^)]*\)/g,'').replace(/\s/g,'').toLowerCase();
 // 시료 이름의 괄호 안 글자(IC, UV 등)는 시험방법 표시로 본다. 같은 성분에 항목이 둘 이상이면(예: 염화수소 IC / UV) 이 표시로 나눈다.
 const tagOf=v=>(text(v).normalize('NFKC').match(/\(([^)]*)\)/)?.[1]||'').replace(/\s/g,'').toLowerCase();
 function ownerOf(base,tag){const list=Object.values(ITEMS).filter(it=>!it.metal&&it.names.includes(base));return (tag&&list.find(it=>it.tag&&tag.includes(it.tag)))||list.find(it=>!it.tag)||null;}
 const sampled=(row,key)=>{const d=row.gas!==undefined||row.metals!==undefined?{gasRows:row.gas,metalItems:row.metals}:(row.measurement_data?.data||{}),metals=Array.isArray(d.metalItems)?d.metalItems.filter(text):[];if(ITEMS[key].metal)return metals.length>0;return (Array.isArray(d.gasRows)?d.gasRows.map(g=>g?.item||g?.name||g?.pollutant):[]).some(name=>ownerOf(itemKey(name),tagOf(name))?.key===key);};
 const SLOTS={staff:'담당자',chief:'책임기술자'};
 // 화면 제목은 작성용 품질문서 목록에서 바꾼 폴더 이름을 따른다(3번 폴더). 바꾸지 않았으면 기본 이름.
 function heading(){const row=(window.DF_QPF_FORMS?.state?.folderRows||[]).find(r=>Number(r.document_number)===3);return text(row?.display_name)||TITLE;}
 function header(){if($('dfDocTitle'))$('dfDocTitle').textContent=heading();if($('dfDocDescription'))$('dfDocDescription').textContent='';}
 const state={active:false,identity:null,busy:false,load:0,rows:[],samples:null,item:'hcl',year:Number(today().slice(0,4)),month:Number(today().slice(5,7)),currentId:null,currentUpdated:null,pendingId:null,form:null,signs:{},dirty:false,scope:'one'};

 function can(action){const p=profile();return !!user()&&(window.DFMenuPermissions?window.DFMenuPermissions.can('quality-forms',action,action==='view'||p.role==='admin'||p.access_permissions?.quality_edit===true):action==='view'||p.role==='admin'||p.access_permissions?.quality_edit===true);}
 function context(identity){if(!db()||!user()||user().id!==identity)throw Error('로그인이 변경되었습니다. 시험기록부를 다시 열어주세요.');if(!can('view'))throw Error('작성용 품질문서 조회 권한이 없습니다.');return db();}
 function info(row){try{const m=JSON.parse(row.content);return m&&m.schema===PACK&&['record','signature','item','template'].includes(m.role)?m:null;}catch{return null;}}
 const myName=()=>text(profile().name||profile().display_name||user()?.email||'');
 function message(value,error=false){const el=$('qpfTjStatus');if(!el)return;el.textContent=value;el.classList.toggle('error',!!error);}

 // ── 계산: 검정곡선식·R²·적합여부. 직접 적은 값이 있으면 그 값을 쓴다.
 function regression(rows){
  const pts=(rows||[]).map(r=>[num(r.conc),num(r.area)]).filter(p=>p[0]!==null&&p[1]!==null);if(pts.length<2)return null;
  const n=pts.length,sx=pts.reduce((a,p)=>a+p[0],0),sy=pts.reduce((a,p)=>a+p[1],0),mx=sx/n,my=sy/n;
  let sxx=0,sxy=0,syy=0;for(const [x,y] of pts){sxx+=(x-mx)*(x-mx);sxy+=(x-mx)*(y-my);syy+=(y-my)*(y-my);}
  if(!sxx)return null;const slope=sxy/sxx,intercept=my-slope*mx,r2=syy?sxy*sxy/(sxx*syy):1;
  return {slope,intercept,r2};
 }
 const sig=v=>Math.abs(v)>=1e6?String(Math.round(v)):Number(v).toPrecision(6);
 const eqText=(reg,inverse)=>reg?(inverse?'C = ':'Y = ')+sig(reg.slope)+(inverse?' * A ':' * X ')+(reg.intercept<0?'- ':'+ ')+sig(Math.abs(reg.intercept)):'';
 const within=(v,ref)=>Math.abs(v-ref)<=Math.abs(ref)*0.1+1e-12;
 const symbolOf=label=>text(label).replace(/[①②③④⑤]/g,'').match(/[A-Za-z]+/)?.[0]||'';
 // "Cr, Zn : 0.064\nNi : 0.008" 같은 글에서 그 원소의 방법검출한계를 찾는다.
 function limitFor(value,symbol){const lines=text(value).split(/\n/).map(text).filter(Boolean);for(const line of lines){const at=line.lastIndexOf(':');if(at<0)continue;if(line.slice(0,at).split(/[\s,]+/).includes(symbol))return num(line.slice(at+1));}return lines.length===1?num(lines[0].includes(':')?lines[0].slice(lines[0].lastIndexOf(':')+1):lines[0]):null;}
 // 자동으로 채우는 칸의 목록(항목에 따라 다르다).
 function autoKeys(form,key){return ITEMS[key].metal?[...(form.elements||[]).flatMap((_,i)=>['elements.'+i+'.equation','elements.'+i+'.r2','elements.'+i+'.mbk_mg']),'qc.verdict','qc.mbk_verdict','std.'+((form.std||[]).length-1)+'.opened']:['curve.equation','curve.r2','qc.verdict','qc.mbk_ppm','qc.mbk_verdict','std.1.opened'];}
 function auto(form,key){
  const it=ITEMS[key],out={},q=form.qc||{},made=validDate(form.test_date)?form.test_date.slice(2).replace(/-/g,'.'):'';
  if(it.metal){
   const checks=[],blanks=[];
   (form.elements||[]).forEach((el,i)=>{const reg=regression(el.rows),mbk=num(el.mbk),limit=limitFor(q.mdl_ug,symbolOf(el.label));
    out['elements.'+i+'.equation']=eqText(reg,false);out['elements.'+i+'.r2']=reg?reg.r2.toFixed(6):'';out['elements.'+i+'.mbk_mg']=mbk!==null?String(Number((mbk*it.mbkFactor).toFixed(4))):'';
    for(const [v,ref] of [[num(el.icv),num(q.icv_ref)],[num(el.ccv),num(q.ccv_ref)]])if(v!==null&&ref!==null&&ref!==0)checks.push(within(v,ref));
    if(mbk!==null&&limit!==null)blanks.push(mbk<=limit);});
   out['qc.verdict']=checks.length?(checks.every(Boolean)?'적합':'부적합'):'';out['qc.mbk_verdict']=blanks.length?(blanks.every(Boolean)?'적합':'부적합'):'';
   out['std.'+((form.std||[]).length-1)+'.opened']=made;return out;
  }
  // 흡광광도법(염소·암모니아)은 "C = a × A + b" (흡광도 → 농도), 나머지는 "Y = a × X + b" (농도 → 신호)
  const rows=form.curve?.rows||[],reg=regression(it.cfg.inverse?rows.map(r=>({conc:r.area,area:r.conc})):rows);
  out['curve.equation']=eqText(reg,!!it.cfg.inverse);out['curve.r2']=reg?reg.r2.toFixed(6):'';
  const checks=[[num(q.icv),num(q.icv_ref)],[num(q.ccv),num(q.ccv_ref)]].filter(c=>c[0]!==null&&c[1]!==null&&c[1]!==0);
  out['qc.verdict']=checks.length?(checks.every(c=>within(c[0],c[1]))?'적합':'부적합'):'';
  const mbk=num(q.mbk),mdl=num(q.mdl_ugml);
  out['qc.mbk_ppm']=mbk!==null&&it.mbkFactor?String(Number((mbk*it.mbkFactor).toFixed(4))):'';
  out['qc.mbk_verdict']=mbk!==null&&mdl!==null?(mbk<=mdl?'적합':'부적합'):'';
  out['std.1.opened']=made;return out;
 }
 const MANUAL=new Set(['receipts','test_date','qc.icv','qc.ccv','qc.mbk','curve.rt']);
 const isManual=path=>MANUAL.has(path)||/^curve\.rows\.\d+\.area$/.test(path)||/^reagents\.\d+\.amount$/.test(path)||/^elements\.\d+\.(rows\.\d+\.area|icv|ccv|mbk)$/.test(path);
 function get(form,path){return path.split('.').reduce((o,k)=>o==null?undefined:o[k],form);}
 function set(form,path,value){const keys=path.split('.');let o=form;for(let i=0;i<keys.length-1;i++){if(o[keys[i]]==null)o[keys[i]]=/^\d+$/.test(keys[i+1])?[]:{};o=o[keys[i]];}o[keys.at(-1)]=value;}
 function normalize(form,key){
  const it=ITEMS[key],base={receipts:'',test_date:'',tester:'',staff_name:'',chief_name:'',...it.form()},f={...base,...copy(form||{})};
  f.qc={...base.qc,...(f.qc||{})};
  const stds=Array.isArray(f.std)&&f.std.length?f.std:base.std||[];
  f.std=Array.from({length:Math.max(2,stds.length)},(_,i)=>({kind:'',conc:'',maker:'',code:'',opened:'',expiry:'',...(stds[i]||{})}));
  if(it.metal){
   const els=Array.isArray(f.elements)&&f.elements.length?f.elements:base.elements||[{}];
   f.elements=els.slice(0,3).map(el=>({label:String(el.label??''),rows:Array.from({length:6},(_,i)=>({conc:text(el.rows?.[i]?.conc),area:text(el.rows?.[i]?.area)})),equation:text(el.equation),r2:text(el.r2),icv:text(el.icv),ccv:text(el.ccv),mbk:text(el.mbk),mbk_mg:text(el.mbk_mg)}));
   delete f.curve;delete f.reagents;return f;
  }
  f.curve={...base.curve,...(f.curve||{})};
  f.curve.rows=Array.from({length:5},(_,i)=>({conc:text(f.curve.rows?.[i]?.conc),area:text(f.curve.rows?.[i]?.area)}));
  f.reagents=Array.from({length:it.cfg.rt?6:7},(_,i)=>({name:text(f.reagents?.[i]?.name),amount:text(f.reagents?.[i]?.amount)}));
  return f;
 }
 // "20261207-01~03", "20260106-01,02" 같은 표기에서 접수 건수를 센다.
 function countReceipts(value){let total=0;for(const m of text(value).matchAll(/\d{8}-(\d{2})((?:\s*[,~]\s*\d{2}(?!\d))*)/g)){let prev=Number(m[1]);total+=1;for(const t of m[2].matchAll(/([,~])\s*(\d{2})/g)){const n=Number(t[2]);total+=t[1]==='~'?Math.max(0,n-prev):1;prev=n;}}return total;}
 // "20261207-01~03", "20260106-01,02" 를 접수번호 하나하나로 푼다.
 function expandReceipts(value){const out=[];for(const m of text(value).matchAll(/(\d{8})-(\d{2})((?:\s*[,~]\s*\d{2}(?!\d))*)/g)){let prev=Number(m[2]);const add=n=>out.push(m[1]+'-'+String(n).padStart(2,'0'));add(prev);for(const t of m[3].matchAll(/([,~])\s*(\d{2})/g)){const n=Number(t[2]);if(t[1]==='~'){for(let k=prev+1;k<=n;k++)add(k);}else add(n);prev=n;}}return out;}
 // 접수번호를 업체별·날짜별로 묶어 "20261207-01~03\n(업체명)" 모양으로 적는다.
 function compose(picked){const groups=new Map();for(const x of picked){const key=text(x.company_name);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(text(x.receipt_no));}
  const lines=[];for(const [company,list] of groups){const byDay=new Map();for(const no of list.sort()){const [day,seq]=no.split('-');if(!byDay.has(day))byDay.set(day,[]);byDay.get(day).push(seq);}
   for(const [day,seqs] of byDay){const nums=seqs.map(Number),run=nums.length>2&&nums.every((n,i)=>i===0||n===nums[i-1]+1);lines.push(day+'-'+(run?seqs[0]+'~'+seqs.at(-1):seqs.join(',')));}lines.push('('+company+')');}
  return lines.join('\n');}
 // 대기: 시료채취기록지에는 있는데 아직 이 항목의 일지에 없는 시료.
 // 이미 일지에 적은 가장 늦은 접수번호보다 뒤의 것만 센다(그 앞은 이미 처리한 것으로 본다). 일지가 하나도 없으면 최근 14일.
 function pending(item){
  if(!state.samples)return [];const used=new Set();for(const r of state.rows.filter(x=>x.status!=='obsolete'&&info(x)?.role==='record'&&info(x).item===item))for(const no of expandReceipts(info(r).form?.receipts))used.add(no);
  if(item===state.item&&state.form)for(const no of expandReceipts(state.form.receipts))used.add(no);
  const last=[...used].sort().at(-1)||'',since=new Date(Date.parse(today()+'T00:00:00Z')-14*86400000).toISOString().slice(0,10);
  return state.samples.filter(x=>sampled(x,item)&&!used.has(text(x.receipt_no))&&(last?text(x.receipt_no)>last:text(x.measure_date)>=since));
 }
 async function loadSamples(){
  const identity=state.identity,api=context(identity),start=new Date(Date.parse(today()+'T00:00:00Z')-60*86400000).toISOString().slice(0,10);
  const r=await api.from('dreampoen_repository').select('receipt_no,measure_date,company_name,facility_name,hidden,gas:measurement_data->data->gasRows,metals:measurement_data->data->metalItems').gte('measure_date',start).lte('measure_date',today()).order('receipt_no',{ascending:true}).limit(2000);
  if(r.error)throw r.error;if(identity!==state.identity||!state.active)return;
  state.samples=(r.data||[]).filter(x=>x.hidden!==true&&/^\d{8}-\d{2}$/.test(text(x.receipt_no))&&text(x.measure_date)>=start&&text(x.measure_date)<=today());
 }
 // ── 자료
 const recordRows=()=>state.rows.filter(r=>r.status!=='obsolete'&&info(r)?.role==='record');
 const itemRows=(item=state.item)=>recordRows().filter(r=>info(r).item===item).sort((a,b)=>info(a).test_date.localeCompare(info(b).test_date)||String(a.created_at||'').localeCompare(String(b.created_at||'')));
 const monthRows=()=>itemRows().filter(r=>{const d=info(r).test_date;return Number(d.slice(0,4))===state.year&&Number(d.slice(5,7))===state.month;});
 const itemDefs=()=>state.rows.filter(r=>r.status!=='obsolete'&&info(r)?.role==='item');
 const templateOf=key=>state.rows.filter(r=>r.status!=='obsolete'&&info(r)?.role==='template'&&info(r).item===key).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')))[0]||null;
 // 직접 추가한 항목을 항목 목록에 올린다. 양식 모양과 기본 내용은 바탕으로 고른 항목의 것을 쓴다.
 function syncItems(){
  for(const key of Object.keys(ITEMS))if(ITEMS[key].custom)delete ITEMS[key];
  for(const row of itemDefs()){const m=info(row),base=ITEMS[m.base];if(!base||base.custom||ITEMS[m.key])continue;
   ITEMS[m.key]={...base,key:m.key,label:text(m.label),short:text(m.label),names:(m.names||[]).map(itemKey).filter(Boolean),tag:text(m.tag).replace(/\s/g,'').toLowerCase(),custom:true,base:m.base,rowId:row.id,rowUpdated:row.updated_at||null,form:()=>({...base.form(),item_name:text(m.item_name)||base.form().item_name})};}
  if(!ITEMS[state.item])state.item='hcl';
 }
 const signRows=()=>state.rows.filter(r=>r.status!=='obsolete'&&info(r)?.role==='signature');
 const signOf=id=>{const row=signRows().find(r=>info(r).user_id===id);return row?{row,...info(row)}:null;};
 async function reload(){
  const identity=state.identity,token=++state.load,api=context(identity);let rows=[];
  for(let from=0;;from+=500){const r=await api.from(TABLE).select('*').eq('category','quality_form').eq('doc_no',CODE).order('created_at',{ascending:false}).order('id').range(from,from+499);if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<500)break;}
  context(identity);if(token!==state.load||!state.active)return;state.rows=rows;syncItems();
 }
 function load(row){const m=info(row);state.currentId=row.id;state.currentUpdated=row.updated_at||null;state.pendingId=null;state.form=normalize(m.form,m.item);state.signs=copy(m.signs||{});state.dirty=false;state.year=Number(m.test_date.slice(0,4));state.month=Number(m.test_date.slice(5,7));}
 function clear(){state.currentId=null;state.currentUpdated=null;state.pendingId=null;state.form=null;state.signs={};state.dirty=false;}
 function discard(){return !state.busy&&(!state.dirty||confirm('저장하지 않은 내용이 있습니다.\n버리고 이동할까요?'));}

 // 그날그날 바뀌는 값(접수번호·시험일자·측정값·판정)을 비운다. 새 기록부와 기본양식 등록에 쓴다.
 function blankDay(form,key){
  form.receipts='';form.test_date='';
  if(ITEMS[key].metal){form.elements.forEach(el=>{el.rows.forEach(r=>{r.area='';});Object.assign(el,{equation:'',r2:'',icv:'',ccv:'',mbk:'',mbk_mg:''});});Object.assign(form.qc,{verdict:'',mbk_verdict:''});}
  else{form.curve.rows.forEach(r=>{r.area='';});form.curve.equation='';form.curve.r2='';form.curve.rt='';Object.assign(form.qc,{icv:'',ccv:'',verdict:'',mbk:'',mbk_ppm:'',mbk_verdict:''});}
  form.std.at(-1).opened='';return form;
 }
 // 새 기록부: 등록한 기본양식이 있으면 거기서, 없으면 같은 항목의 가장 최근 장에서 시작한다.
 function newRecord(){
  if(!can('create'))return message('시험기록부 작성 권한이 없습니다.',true);if(!discard())return;
  const tpl=templateOf(state.item),last=itemRows().at(-1),form=normalize(tpl?info(tpl).form:last?info(last).form:null,state.item);
  blankDay(form,state.item);
  const waiting=pending(state.item);form.receipts=waiting.length?compose(waiting):'';if(!form.tester)form.tester=myName();
  clear();state.form=form;state.dirty=true;state.year=Number(today().slice(0,4));state.month=Number(today().slice(5,7));
  // 서명을 고정해 둔 사람의 서명은 처음부터 넣는다.
  for(const slot of Object.keys(SLOTS)){const pinned=signRows().filter(r=>info(r).pin===slot).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')))[0];if(pinned){const m=info(pinned);state.signs[slot]={by:m.user_id,name:m.name,at:today()};form[slot+'_name']=m.name;}}
  if(!form.staff_name)form.staff_name=form.tester;
  render();message((waiting.length?'아직 일지에 없는 '+ITEMS[state.item].short+' 시료 '+waiting.length+'건을 넣었습니다. 이번에 분석하지 않은 것은 지워 주세요. ':'')+'시험일자를 고르고 파란 칸을 채운 뒤 저장해 주세요.'+(tpl?' (등록한 기본양식에서 시작)':last?' (지난 장 '+info(last).test_date+' 이어받음)':''));
 }
 async function save(){
  if(state.busy||!state.form)return;const identity=state.identity,api=context(identity),action=state.currentId?'update':'create';
  if(!can(action))throw Error('시험기록부 '+(action==='update'?'수정':'작성')+' 권한이 없습니다.');
  const form=normalize(state.form,state.item);if(!validDate(form.test_date))throw Error('시험일자를 골라 주세요.');
  const id=state.currentId||state.pendingId||crypto.randomUUID();state.pendingId=id;
  const payload={category:'quality_form',doc_no:CODE,title:'시험기록부 · '+ITEMS[state.item].short+' · '+form.test_date,version:REV,status:'active',content:JSON.stringify({schema:PACK,role:'record',item:state.item,test_date:form.test_date,record_year:Number(form.test_date.slice(0,4)),record_month:Number(form.test_date.slice(5,7)),form,signs:state.signs}),updated_by:identity,updated_at:new Date().toISOString()};
  state.busy=true;renderBars();message('저장 중…');
  try{
   let query;if(state.currentId){query=api.from(TABLE).update(payload).eq('id',id);query=state.currentUpdated?query.eq('updated_at',state.currentUpdated):query.is('updated_at',null);}else query=api.from(TABLE).insert({...payload,id,created_by:identity});
   let result=await query.select('*').maybeSingle();
   if(result.error){const found=await api.from(TABLE).select('*').eq('id',id).maybeSingle();if(!found.error&&found.data?.content===payload.content&&found.data?.updated_by===identity)result=found;else throw result.error;}
   if(!result.data)throw Error('다른 곳에서 먼저 수정한 기록부입니다. 입력한 내용은 화면에 남겨 두었습니다. 새로고침 후 확인해 주세요.');
   context(identity);await reload();const saved=state.rows.find(r=>r.id===id)||result.data;load(saved);message(form.test_date+' 기록부를 저장했습니다.');
  }finally{state.busy=false;render();}
 }
 async function remove(){
  if(state.busy||!state.form)return;if(!state.currentId){if(discard()){clear();render();}return;}
  if(!can('delete'))throw Error('시험기록부 삭제 권한이 없습니다.');if(!confirm(state.form.test_date+' 기록부를 삭제할까요?'))return;
  const api=context(state.identity),id=state.currentId;state.busy=true;renderBars();
  try{let q=api.from(TABLE).update({status:'obsolete',updated_by:state.identity,updated_at:new Date().toISOString()}).eq('id',id);q=state.currentUpdated?q.eq('updated_at',state.currentUpdated):q.is('updated_at',null);const r=await q.select('id').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('다른 곳에서 먼저 수정한 기록부입니다. 새로고침 후 다시 해 주세요.');clear();await reload();message('기록부를 삭제했습니다.');}
  finally{state.busy=false;render();}
 }

 // ── 기본양식 등록: 지금 장의 내용(그날 값은 뺌)을 이 항목의 기본양식으로 둔다. 새 기록부는 여기서 시작한다.
 async function upsert(row,body,title){
  const identity=state.identity,api=context(identity);if(!can(row?'update':'create'))throw Error('저장할 권한이 없습니다.');
  const id=row?.id||crypto.randomUUID(),payload={category:'quality_form',doc_no:CODE,title,version:REV,status:'active',content:JSON.stringify({schema:PACK,...body}),updated_by:identity,updated_at:new Date().toISOString()};
  const r=await(row?api.from(TABLE).update(payload).eq('id',id):api.from(TABLE).insert({...payload,id,created_by:identity})).select('*').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('저장하지 못했습니다. 새로고침 후 다시 해 주세요.');
  await reload();
 }
 async function retire(row){const api=context(state.identity);if(!can('delete')&&!can('update'))throw Error('권한이 없습니다.');const r=await api.from(TABLE).update({status:'obsolete',updated_by:state.identity,updated_at:new Date().toISOString()}).eq('id',row.id).select('id').maybeSingle();if(r.error)throw r.error;await reload();}
 async function registerTemplate(){
  if(state.busy||!state.form)return;const it=ITEMS[state.item];
  if(!confirm('지금 화면의 내용을 "'+it.label+'" 기본양식으로 등록할까요?\n접수번호·시험일자·측정값은 빼고 등록합니다.\n새 기록부는 앞으로 이 양식에서 시작합니다.'))return;
  state.busy=true;renderBars();
  try{const form=blankDay(normalize(state.form,state.item),state.item);await upsert(templateOf(state.item),{role:'template',item:state.item,form},'시험기록부 기본양식 · '+it.label);message('"'+it.label+'" 기본양식으로 등록했습니다. 새 기록부는 이 양식에서 시작합니다.');}
  finally{state.busy=false;renderBars();}
 }
 async function clearTemplate(){const row=templateOf(state.item);if(!row||state.busy||!confirm('등록한 기본양식을 해제할까요?\n해제하면 새 기록부는 지난 장을 이어받습니다.'))return;state.busy=true;renderBars();try{await retire(row);message('기본양식 등록을 해제했습니다.');}finally{state.busy=false;renderBars();}}
 // ── 항목 추가: 같은 성분의 다른 시험방법(예: 염화수소 UV)이나 새 성분. 양식은 기존 항목 하나를 바탕으로 한다.
 async function addItem(){
  if(state.busy||!can('create'))return message('항목을 추가할 권한이 없습니다.',true);if(!discard())return;
  const bases=Object.values(ITEMS).filter(it=>!it.custom&&it.ready);
  const made=await new Promise(resolve=>{let d=$('qpfTjItem');d?.remove();d=document.createElement('dialog');d.id='qpfTjItem';
   d.innerHTML='<form method="dialog"><h3>시험항목 추가</h3><p>같은 성분을 다른 방법으로 시험하는 경우(예: 염화수소를 UV로)나 새 성분을 추가합니다. 양식은 기존 항목 하나를 바탕으로 만들고, 내용은 추가한 뒤 고쳐서 [기본양식으로 등록]하면 됩니다.</p>'+
    '<label>항목 이름<input data-k="label" maxlength="30" placeholder="예: 염화수소 (UV)"></label>'+
    '<label>바탕으로 쓸 양식<select data-k="base">'+bases.map(it=>'<option value="'+it.key+'">'+esc(it.label)+(it.metal?' — 원소별 곡선':it.cfg.inverse?' — 흡광도 → 농도 식':it.cfg.rt?' — Ret. Time 있음':' — Ret. Time 없음')+'</option>').join('')+'</select></label>'+
    '<label>시료채취기록지의 항목 이름<input data-k="names" maxlength="60" placeholder="예: 염화수소 (여러 개면 쉼표로)"></label>'+
    '<label>괄호 안 방법 표시 <small>시료채취기록지에 "염화수소(UV)"처럼 적힌 것만 이 항목으로 받으려면 UV. 비우면 그 성분 전체</small><input data-k="tag" maxlength="12" placeholder="예: UV"></label>'+
    '<label>양식의 시험항목 글 <small>비우면 바탕 양식의 글</small><input data-k="item_name" maxlength="60" placeholder="예: 배출가스 중 염화수소"></label>'+
    '<div class="foot"><button type="button" data-cancel>취소</button><button type="button" class="primary" data-ok>추가</button></div></form>';
   document.body.append(d);const done=v=>{d.close();d.remove();resolve(v);};d.querySelector('[data-cancel]').onclick=()=>done(null);d.addEventListener('cancel',e=>{e.preventDefault();done(null);});
   d.querySelector('[data-ok]').onclick=()=>{const v=Object.fromEntries([...d.querySelectorAll('[data-k]')].map(el=>[el.dataset.k,text(el.value)]));if(!v.label)return alert('항목 이름을 적어 주세요.');if(Object.values(ITEMS).some(it=>it.label.replace(/\s/g,'')===v.label.replace(/\s/g,'')))return alert('같은 이름의 항목이 이미 있습니다.');done(v);};d.showModal();});
  if(!made)return;
  const key='c'+crypto.randomUUID().replace(/-/g,'').slice(0,10),names=made.names.split(/[,，]/).map(itemKey).filter(Boolean);
  state.busy=true;renderBars();
  try{await upsert(null,{role:'item',key,label:made.label,base:made.base,names,tag:made.tag,item_name:made.item_name},'시험기록부 항목 · '+made.label);clear();state.item=key;render();message('"'+made.label+'" 항목을 추가했습니다. [+ 새 기록부]로 내용을 고친 뒤 [기본양식으로 등록]해 두세요.');}
  finally{state.busy=false;render();}
 }
 async function removeItem(){
  const it=ITEMS[state.item];if(!it?.custom||state.busy)return;if(itemRows().length)return message('기록부가 있는 항목은 지울 수 없습니다.',true);
  if(!confirm('"'+it.label+'" 항목을 지울까요?'))return;const row=state.rows.find(r=>r.id===it.rowId),tpl=templateOf(it.key);
  state.busy=true;renderBars();try{if(tpl)await retire(tpl);if(row)await retire(row);clear();state.item='hcl';message('항목을 지웠습니다.');}finally{state.busy=false;render();}
 }
 // ── 서명: 사람마다 서명 하나를 저장해 두고, 기록부에는 "누가 언제"만 남긴다.
 async function saveSign(change){
  const identity=state.identity,api=context(identity),mine=signOf(identity);if(!can(mine?'update':'create'))throw Error('서명을 저장할 권한이 없습니다.');
  const body={schema:PACK,role:'signature',user_id:identity,name:myName(),image:mine?.image||'',text:mine?.text||'',pin:mine?.pin||'',...change};
  if(body.image&&(body.image.length>150000||!/^data:image\/png;base64,/.test(body.image)))throw Error('서명 그림이 너무 큽니다. 조금 작게 다시 그려 주세요.');
  const id=mine?.row.id||crypto.randomUUID(),payload={category:'quality_form',doc_no:CODE,title:'시험기록부 서명 · '+body.name,version:REV,status:'active',content:JSON.stringify(body),updated_by:identity,updated_at:new Date().toISOString()};
  const r=await(mine?api.from(TABLE).update(payload).eq('id',id):api.from(TABLE).insert({...payload,id,created_by:identity})).select('*').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('서명을 저장하지 못했습니다. 새로고침 후 다시 해 주세요.');
  const index=state.rows.findIndex(row=>row.id===id);if(index>=0)state.rows[index]=r.data;else state.rows.unshift(r.data);
 }
 function signPad(){return new Promise(resolve=>{
  const mine=signOf(state.identity);let d=$('qpfTjSignPad');d?.remove();d=document.createElement('dialog');d.id='qpfTjSignPad';
  d.innerHTML='<form method="dialog"><h3>내 서명</h3><p>한 번 저장해 두면 다음부터는 [서명하기]만 누르면 됩니다.</p><canvas width="560" height="200" aria-label="서명 그리기"></canvas><div class="row"><label>그리지 않고 이름으로 쓰기<input data-name maxlength="20" value="'+esc(mine?.text||'')+'" placeholder="'+esc(myName())+'"></label><button type="button" data-clear>다시 그리기</button></div><div class="foot"><button type="button" data-cancel>취소</button><button type="button" class="primary" data-ok>저장</button></div></form>';
  document.body.append(d);const canvas=d.querySelector('canvas'),ctx=canvas.getContext('2d');let drawing=false,inked=false;ctx.lineWidth=3.2;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#111';
  const at=e=>{const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)*canvas.width/b.width,(e.clientY-b.top)*canvas.height/b.height];};
  canvas.onpointerdown=e=>{drawing=true;canvas.setPointerCapture(e.pointerId);const [x,y]=at(e);ctx.beginPath();ctx.moveTo(x,y);};
  canvas.onpointermove=e=>{if(!drawing)return;const [x,y]=at(e);ctx.lineTo(x,y);ctx.stroke();inked=true;};
  canvas.onpointerup=canvas.onpointercancel=()=>{drawing=false;};
  d.querySelector('[data-clear]').onclick=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);inked=false;};
  const done=value=>{d.close();d.remove();resolve(value);};
  d.querySelector('[data-cancel]').onclick=()=>done(null);d.addEventListener('cancel',e=>{e.preventDefault();done(null);});
  d.querySelector('[data-ok]').onclick=()=>{const name=text(d.querySelector('[data-name]').value);if(!inked&&!name&&!mine?.image)return alert('서명을 그리거나 이름을 적어 주세요.');done({image:inked?canvas.toDataURL('image/png'):(name?'':mine?.image||''),text:name});};
  d.showModal();});}
 async function sign(slot){
  if(state.busy||!state.form)return;if(!can(state.currentId?'update':'create'))return message('서명할 권한이 없습니다.',true);
  if(!signOf(state.identity)){const made=await signPad();if(!made)return;state.busy=true;renderBars();try{await saveSign(made);}finally{state.busy=false;}}
  state.signs[slot]={by:state.identity,name:myName(),at:today()};state.form[slot+'_name']=myName();state.dirty=true;render();message(SLOTS[slot]+' 서명을 넣었습니다. 저장을 눌러 주세요.');
 }
 function unsign(slot){const s=state.signs[slot];if(!s||state.busy)return;if(s.by!==state.identity&&profile().role!=='admin')return message('서명한 본인만 취소할 수 있습니다.',true);delete state.signs[slot];state.dirty=true;render();message(SLOTS[slot]+' 서명을 지웠습니다. 저장을 눌러 주세요.');}
 async function pin(slot){
  if(state.busy)return;let mine=signOf(state.identity);
  state.busy=true;renderBars();
  try{if(!mine){state.busy=false;const made=await signPad();if(!made)return;state.busy=true;await saveSign(made);mine=signOf(state.identity);}
   const next=mine.pin===slot?'':slot;await saveSign({pin:next});message(next?SLOTS[slot]+' 칸에 내 서명을 고정했습니다. 새 기록부에 자동으로 들어갑니다.':'서명 고정을 풀었습니다.');
   if(next&&state.form&&!state.signs[slot]){state.signs[slot]={by:state.identity,name:myName(),at:state.form.test_date||today()};state.form[slot+'_name']=myName();state.dirty=true;}
  }finally{state.busy=false;render();}
 }
 async function redraw(){const made=await signPad();if(!made)return;state.busy=true;renderBars();try{await saveSign(made);message('내 서명을 바꿨습니다.');}finally{state.busy=false;render();}}
 function signMark(slot,signs){const s=signs?.[slot];if(!s)return '';const saved=signOf(s.by);return saved?.image?'<img class="tj-sign-img" src="'+esc(saved.image)+'" alt="'+esc(s.name)+' 서명">':'<span class="tj-sign-text">'+esc(saved?.text||s.name)+'</span>';}

 // ── 양식 한 장 (원본 엑셀과 같은 칸 배치). edit=true 이면 칸에서 바로 고친다.
 function sheet(form,signs,item,edit){
  const it=ITEMS[item],cfg=it.cfg,L=cfg.labels||{},R=cfg.rows||{},AK=autoKeys(form,item),a=auto(form,item),lock=!edit||state.busy||!can(state.currentId?'update':'create');
  const val=path=>{const stored=text(get(form,path));return AK.includes(path)?(stored||a[path]||''):String(get(form,path)??'');};
  const F=(path,label,kind)=>{const v=val(path),isCalc=AK.includes(path),cls=isCalc?'calc'+(text(get(form,path))?' manual':''):isManual(path)?'in':'auto';
   if(!edit)return '<div class="tj-v">'+esc(path==='test_date'?v.replace(/-/g,'.'):v)+'</div>';
   if(kind==='date')return '<input type="date" class="tj-f '+cls+'" data-f="'+path+'" aria-label="'+esc(label)+'" value="'+esc(v)+'"'+(lock?' disabled':'')+'>';
   return '<textarea class="tj-f '+cls+'" data-f="'+path+'" aria-label="'+esc(label)+'" rows="1" spellcheck="false"'+(isCalc?' placeholder="'+esc(a[path]||'')+'" title="자동으로 채워집니다. 직접 적으면 그 값을 쓰고, 지우면 다시 자동입니다."':'')+(lock?' disabled':'')+'>'+esc(v)+'</textarea>';};
  const td=(body,o={})=>'<td'+(o.c?' colspan="'+o.c+'"':'')+(o.r?' rowspan="'+o.r+'"':'')+' class="'+(o.k||'')+'">'+body+'</td>',th=(body,o={})=>td(esc(body).replace(/\n/g,'<br>'),{...o,k:'h '+(o.k||'')});
  const signCell=slot=>'<div class="tj-sign">'+(signs?.[slot]?signMark(slot,signs):'<span class="tj-seal">(인)</span>')+'</div>';
  const h=(mm,cells)=>'<tr style="height:'+mm+'mm">'+cells.join('')+'</tr>',tall=(n,fallback)=>Math.round((Number(n)||fallback)*4.9*10)/10;
  const head=[
   h(4.7,[td('<img class="tj-logo" src="assets/dreamforen_ci.jpg" alt="">',{r:5,k:'logo'}),td('시 험 기 록 부',{c:7,r:5,k:'title'}),th('결\n재',{r:5}),th('담당자'),th('책임기술자')]),
   h(4,[td(F('staff_name','담당자 이름'),{r:2,k:'c'}),td(F('chief_name','책임기술자 이름'),{r:2,k:'c'})]),h(4,[]),
   h(4,[td(signCell('staff'),{r:2,k:'c signbox'}),td(signCell('chief'),{r:2,k:'c signbox'})]),h(4,[]),
   h(4,[th('접수번호\n(사업장명)',{r:2}),td(F('receipts','접수번호(사업장명)'),{c:3,r:2,k:'c'}),th('시험항목',{r:2}),td(F('item_name','시험항목'),{c:6,r:2,k:'c'})]),h(7.3,[]),
   h(7.3,[th('시험일자'),td(F('test_date','시험일자','date'),{c:3,k:'c'}),th(it.metal?'담당자':'시험담당자'),td(F('tester','시험담당자'),{c:6,k:'c'})]),
   h(7.3,[th('시험방법'),td(F('method','시험방법'),{c:10})]),
   ...(cfg.model?[h(7.3,[th('사용기기\n(모델명)'),td(F('model','사용기기(모델명)'),{c:10})])]:[]),
   h(7.3,[th('시험결과 및\n계산자료'),td(F('result_note','시험결과 및 계산자료'),{c:10})]),
   h(tall(R.instrument,5),[th('기기조작\n조건'),td(F('instrument','기기조작 조건'),{c:10,k:'top'})]),
   h(tall(R.pretreatment,3),[th('시료\n전처리법'),td(F('pretreatment','시료 전처리법'),{c:10,k:'top'})]),
   h(7.3,[th('표준물질',{r:form.std.length+1}),th('구분'),th(L.std_conc||'농도'),th('제조사'),th('관리번호',{c:5}),th('개봉(제조)일자'),th('유효일자')]),
   ...form.std.map((_,i)=>h(7.3,[td(F('std.'+i+'.kind','표준물질 구분'),{k:'c'}),td(F('std.'+i+'.conc','표준물질 농도'),{k:'c'}),td(F('std.'+i+'.maker','제조사'),{k:'c'}),td(F('std.'+i+'.code','관리번호'),{c:5,k:'c'}),td(F('std.'+i+'.opened','개봉(제조)일자'),{k:'c'}),td(F('std.'+i+'.expiry','유효일자'),{k:'c'})])),
   h(tall(R.method,3),[th(L.method||'검정곡선\n제조방법'),td(F('curve_method','검정곡선 제조방법'),{c:10,k:'top'})])
  ];
  let body;
  if(it.metal){
   // 금속: 원소(최대 3개)별 검정곡선을 옆으로 나란히, 그 아래 QA/QC
   const els=form.elements,n=els.length,marks=['①','②','③'],rest=n===1?7:n===2?3:0,wide=e=>e===1?2:1;
   const names=['BK','STD1','STD2','STD3','STD4','STD5'];
   const line=(cells,first)=>[...cells,...(first&&rest?[td('',{c:rest,r:9})]:[])];
   body=[
    h(7.3,[th('검정곡선',{r:6}),...line(els.flatMap((_,e)=>[td(F('elements.'+e+'.label','원소 '+(e+1)),{k:'c h'}),th('농도'),th(L.signal||'Int.(c/s)',{c:wide(e)})]),true)]),
    ...names.map((name,k)=>h(7.3,[...(k===5?[th('정량방법')]:[]),...els.flatMap((_,e)=>[th(name),td(F('elements.'+e+'.rows.'+k+'.conc',name+' 농도'),{k:'c'}),td(F('elements.'+e+'.rows.'+k+'.area',name+' Int.'),{c:wide(e),k:'c'})])])),
    h(7.3,[th('External standard\ncalibration\n(절대검정곡선법)',{r:2,k:'small'}),...els.flatMap((_,e)=>[th('1차 검정곡선식'),td(F('elements.'+e+'.equation','1차 검정곡선식'),{c:1+wide(e),k:'c'})])]),
    h(7.3,els.flatMap((_,e)=>[th('R2'),td(F('elements.'+e+'.r2','R2'),{c:1+wide(e),k:'c'})])),
    h(7.3,[th('QA/QC',{r:n+3}),th('* 검량선 검증\n(지시값\n10% 이내)',{r:n+3}),th('확인항목'),th('ICV\n(µg/mL)'),th('CCV\n(µg/mL)'),td('',{r:n+3}),th('* 방법바탕시료\n(MBK)검증\n(방법검출한계이하)',{c:2,r:n+3}),th('확인항목'),th(L.mdl_a||'방법검출한계\n(mg/Sm3)'),th(L.mdl_b||'방법검출한계\n(µg/mL)')]),
    h(7.3,[th('지시값'),td(F('qc.icv_ref','ICV 지시값'),{k:'c'}),td(F('qc.ccv_ref','CCV 지시값'),{k:'c'}),th('지시값'),td(F('qc.mdl_mg','방법검출한계 mg/Sm3'),{k:'c'}),td(F('qc.mdl_ug','방법검출한계 µg/mL'),{k:'c'})]),
    ...els.map((el,e)=>{const name='실측값'+marks[e]+'\n('+(symbolOf(el.label)||'원소')+')';return h(7.3,[th(name),td(F('elements.'+e+'.icv','ICV 실측값'),{k:'c'}),td(F('elements.'+e+'.ccv','CCV 실측값'),{k:'c'}),th(name),td(F('elements.'+e+'.mbk_mg','MBK 실측값 mg/Sm3'),{k:'c'}),td(F('elements.'+e+'.mbk','MBK 실측값 µg/mL'),{k:'c'})]);}),
    h(7.3,[th('적합여부'),td(F('qc.verdict','검량선 검증 적합여부'),{c:2,k:'c'}),th('적합여부'),td(F('qc.mbk_verdict','MBK 적합여부'),{c:2,k:'c'})]),
    h(tall(Math.min(Number(R.note)||5,n>=3?4:n===2?5:7),5),[th('비고'),td(F('note','비고'),{c:10,k:'top'})])
   ];
  }else{
   const qc=[
    h(7.3,[th('정량방법'),th('검량선 검증\n(지시값\n10% 이내)',{r:4}),th('확인항목'),th(L.icv||'ICV\n(µg/mL)'),th(L.ccv||''),th('QA/QC',{r:4}),th('방법바탕시료\n(MBK)검증\n(방법검출한계\n이하)',{c:2,r:4}),th('확인항목'),th(L.mdl_a||'방법검출한계\n(ppm)'),th(L.mdl_b||'방법검출한계\n(µg/mL)')]),
    h(7.3,[th('External standard\ncalibration\n(절대검정곡선법)',{r:3,k:'small'}),th('지시값'),td(F('qc.icv_ref','ICV 지시값'),{k:'c'}),td(F('qc.ccv_ref','CCV 지시값'),{k:'c'}),th('지시값'),td(F('qc.mdl_ppm','방법검출한계 ppm'),{k:'c'}),td(F('qc.mdl_ugml','방법검출한계'),{k:'c'})]),
    h(7.3,[th('실측값'),td(F('qc.icv','ICV 실측값'),{k:'c'}),td(F('qc.ccv','CCV 실측값'),{k:'c'}),th('실측값'),td(F('qc.mbk_ppm','MBK 실측값 ppm'),{k:'c'}),td(F('qc.mbk','MBK 실측값'),{k:'c'})]),
    h(7.3,[th('적합여부'),td(F('qc.verdict','검량선 검증 적합여부'),{c:2,k:'c'}),th('적합여부'),td(F('qc.mbk_verdict','MBK 적합여부'),{c:2,k:'c'})])
   ];
   const reagent=i=>[td(String(i+1),{k:'c'}),td(F('reagents.'+i+'.name','시약명 '+(i+1)),{c:3,k:'c'}),td(F('reagents.'+i+'.amount','사용량 '+(i+1)),{k:'c'})];
   const reagentHead=[th(L.reagent||'사용시약',{r:cfg.rt?7:8}),th('No.'),th('시약명',{c:3}),th('사용량(mL)')];
   const std=i=>[th('STD'+(i+1)),td(F('curve.rows.'+i+'.conc','STD'+(i+1)+' 농도'),{k:'c'}),td(F('curve.rows.'+i+'.area','STD'+(i+1)+' 값'),{k:'c'})];
   const top=[th('검정곡선',{r:8}),td(F('curve.label','검정곡선 성분'),{k:'c h'}),th(L.conc||'농도 (µg/mL)'),th(L.signal||'peak area'),td('',{r:8})];
   // Ret. Time 줄이 있는 양식(IC·GC)은 그 아래부터 시약 6줄, 없는 양식은 첫 줄부터 시약 7줄
   const curve=cfg.rt?[
    h(7.3,[...top,th('Ret. Time (min)'),td(F('curve.rt','Ret. Time'),{c:5,k:'c'})]),
    ...[0,1,2,3,4].map(i=>h(7.3,[...std(i),...(i===0?reagentHead:reagent(i-1))])),
    h(7.3,[th('1차 검정곡선식'),td(F('curve.equation','1차 검정곡선식'),{c:2,k:'c'}),...reagent(4)]),
    h(7.3,[th('R2'),td(F('curve.r2','R2'),{c:2,k:'c'}),...reagent(5)])
   ]:[
    h(7.3,[...top,...reagentHead]),
    ...[0,1,2,3,4].map(i=>h(7.3,[...std(i),...reagent(i)])),
    h(7.3,[th('1차 검정곡선식'),td(F('curve.equation','1차 검정곡선식'),{c:2,k:'c'}),...reagent(5)]),
    h(7.3,[th('R2'),td(F('curve.r2','R2'),{c:2,k:'c'}),...reagent(6)])
   ];
   body=[...qc,...curve,h(tall(R.note,5),[th('비고'),td(F('note','비고'),{c:10,k:'top'})])];
  }
  return '<article class="tj-sheet'+(edit?' edit':'')+'"><table><colgroup><col style="width:11.8%"><col style="width:7.9%"><col style="width:7.9%"><col style="width:7.9%"><col style="width:7.9%"><col style="width:11.3%"><col style="width:5.2%"><col style="width:6.5%"><col style="width:8.2%"><col style="width:12.7%"><col style="width:12.7%"></colgroup><tbody>'+head.join('')+body.join('')+'</tbody></table><footer>'+CODE+' ('+REV+')</footer></article>';
 }

 // ── 화면
 function ensure(){
  if($('qpfTjPane'))return $('qpfTjPane');const root=$('dfQualityFormWorkspace');if(!root)return null;
  const pane=document.createElement('section');pane.id='qpfTjPane';pane.className='qic-pane';pane.hidden=true;
  pane.innerHTML='<div class="tj-layout"><aside class="tj-items"><h3>시험항목</h3><div id="qpfTjItems"></div><p class="tj-hint">"대기"는 시료채취기록지에 있는데 아직 일지에 없는 시료입니다.</p></aside><div class="tj-main"><div class="tj-months" id="qpfTjMonths"></div><div class="tj-records" id="qpfTjRecords"></div><div class="tj-bar" id="qpfTjBar"></div><p class="qic-status" id="qpfTjStatus" role="status"></p><div class="tj-signbar" id="qpfTjSignBar"></div><div class="tj-legend"><span><i class="in"></i>직접 넣는 칸</span><span><i class="auto"></i>이어받은 칸 (눌러서 고칠 수 있음)</span><span><i class="calc"></i>자동으로 계산·판정되는 칸 (직접 적으면 그 값)</span></div><div class="tj-editor" id="qpfTjEditor"></div></div></div>';
  root.append(pane);
  pane.addEventListener('click',event=>{const hit=sel=>event.target.closest(sel);let b;
   if((b=hit('[data-tj-month]'))){if(!discard())return;clear();state.month=Number(b.dataset.tjMonth);const first=monthRows().at(-1);if(first)load(first);render();return;}
   if((b=hit('[data-tj-record]'))){if(b.dataset.tjRecord===state.currentId||!discard())return;const row=state.rows.find(r=>r.id===b.dataset.tjRecord);if(row){load(row);render();}return;}
   if((b=hit('[data-tj-item]'))){if(ITEMS[b.dataset.tjItem]?.ready===false){const w=pending(b.dataset.tjItem);return message(ITEMS[b.dataset.tjItem].short+' 양식은 다음 단계에서 추가됩니다.'+(w.length?' 대기 중인 시료: '+w.map(x=>x.receipt_no).join(', '):''));}if(b.dataset.tjItem===state.item||!discard())return;clear();state.item=b.dataset.tjItem;const last=monthRows().at(-1);if(last)load(last);render();return;}
   if((b=hit('[data-tj-element]')))return changeElements(b.dataset.tjElement);
   if(hit('[data-tj-additem]'))return run(addItem)();if(hit('[data-tj-removeitem]'))return run(removeItem)();
   if(hit('[data-tj-template]'))return run(registerTemplate)();if(hit('[data-tj-untemplate]'))return run(clearTemplate)();
   if(hit('[data-tj-new]'))return newRecord();
   if(hit('[data-tj-save]'))return run(save)();if(hit('[data-tj-delete]'))return run(remove)();
   if((b=hit('[data-tj-scope]'))){state.scope=b.dataset.tjScope;renderBars();return;}
   if(hit('[data-tj-preview]'))return run(()=>preview())();if(hit('[data-tj-pdf]'))return run(()=>pdf())();
   if((b=hit('[data-tj-sign]')))return run(()=>sign(b.dataset.tjSign))();if((b=hit('[data-tj-unsign]')))return unsign(b.dataset.tjUnsign);
   if(hit('[data-tj-redraw]'))return run(redraw)();if(hit('[data-tj-pick]'))return run(pickReceipts)();
  });
  pane.addEventListener('change',event=>{const t=event.target;if(t.matches('[data-tj-pin]')){event.preventDefault();run(()=>pin(t.dataset.tjPin))();return;}if(t.id==='qpfTjYear'){if(!discard()){t.value=String(state.year);return;}clear();state.year=Number(t.value);const last=monthRows().at(-1);if(last)load(last);render();}});
  pane.addEventListener('input',event=>{const t=event.target,path=t.dataset?.f;if(!path||!state.form||state.busy)return;
   const AK=autoKeys(state.form,state.item);let value=t.value;if(AK.includes(path)&&text(value)===text(auto(state.form,state.item)[path]))value='';
   set(state.form,path,value);state.dirty=true;if(AK.includes(path))t.classList.toggle('manual',!!text(value));
   refreshAuto(t);const s=$('qpfTjDirty');if(s)s.textContent='저장하지 않은 변경사항';});
  // 방향키 ↑↓로 같은 열의 위·아래 칸으로 옮긴다(숫자를 세로로 이어 넣기 쉽게). 파란 숫자 칸에서는 Enter도 아래로.
  // 여러 줄 글이 들어 있는 칸에서는 방향키가 글 안에서 움직이도록 그대로 둔다.
  pane.addEventListener('keydown',event=>{
   const t=event.target;if(!t.classList?.contains('tj-f')||t.type==='date'||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
   const enter=event.key==='Enter'&&t.classList.contains('in')&&t.dataset.f!=='receipts',down=event.key==='ArrowDown'||enter,up=event.key==='ArrowUp';
   if(!down&&!up||(!enter&&t.value.includes('\n')))return;
   const me=t.getBoundingClientRect(),mid=me.left+me.width/2;let best=null,score=Infinity;
   for(const el of $('qpfTjEditor').querySelectorAll('.tj-f:not(:disabled)')){
    if(el===t||el.type==='date')continue;const r=el.getBoundingClientRect(),overlap=Math.min(me.right,r.right)-Math.max(me.left,r.left);
    if(overlap<Math.min(me.width,r.width)*0.3)continue;
    const gap=down?r.top-me.bottom:me.top-r.bottom;if(gap<-2)continue;
    const value=gap*1000+Math.abs(r.left+r.width/2-mid);if(value<score){score=value;best=el;}
   }
   if(!best)return;event.preventDefault();best.focus();if(!best.value.includes('\n'))best.select();
  });
  pane.addEventListener('focusout',event=>{const t=event.target,path=t.dataset?.f;if(path&&state.form&&autoKeys(state.form,state.item).includes(path)&&!text(t.value)){t.value=auto(state.form,state.item)[path]||'';t.classList.remove('manual');}});
  return pane;
 }
 // 금속: 원소(검정곡선)를 하나 더하거나 뺀다. 표준원액 줄도 함께 늘리고 줄인다.
 function changeElements(how){
  const f=state.form;if(!f||!ITEMS[state.item].metal||state.busy)return;
  if(how==='add'&&f.elements.length<3){const first=f.elements[0],mark=['①','②','③'][f.elements.length];
   f.elements.push({label:mark+' ',rows:first.rows.map(r=>({conc:r.conc,area:''})),equation:'',r2:'',icv:'',ccv:'',mbk:'',mbk_mg:''});
   f.std.splice(f.std.length-1,0,{kind:' 표준원액',conc:f.std[0]?.conc||'',maker:f.std[0]?.maker||'',code:'',opened:'-',expiry:''});}
  else if(how==='remove'&&f.elements.length>1){f.elements.pop();if(f.std.length>2)f.std.splice(f.std.length-2,1);}
  else return;
  state.dirty=true;render();message(how==='add'?'원소를 하나 더했습니다. 원소 이름(예: ② Cr (267.716))과 표준원액 줄을 적어 주세요.':'마지막 원소를 뺐습니다.');
 }
 // 숫자를 넣으면 계산 칸을 바로 다시 채운다(직접 적은 칸과 지금 쓰고 있는 칸은 그대로 둔다).
 function refreshAuto(skip){const a=auto(state.form,state.item);for(const path of autoKeys(state.form,state.item)){const el=$('qpfTjEditor')?.querySelector('[data-f="'+path+'"]');if(!el||el===skip)continue;if(!text(get(state.form,path))){el.value=a[path]||'';}el.placeholder=a[path]||'';}}
 function run(fn){return async()=>{try{await fn();}catch(error){state.busy=false;renderBars();message(error?.message||'처리하지 못했습니다.',true);}};}
 function renderBars(){
  const write=can('create'),itemsEl=$('qpfTjItems');if(!itemsEl)return;
  itemsEl.innerHTML=Object.values(ITEMS).map(it=>{const wait=pending(it.key).length,ready=it.ready!==false;return '<button type="button" class="tj-item'+(it.key===state.item?' on':'')+(ready?'':' soon')+'" data-tj-item="'+it.key+'"><span class="nm">'+esc(it.label)+(wait?'<em title="시료채취기록지에는 있는데 아직 일지에 없는 시료">대기 '+wait+'</em>':'')+'</span><span>'+(ready?itemRows(it.key).filter(r=>Number(info(r).test_date.slice(0,4))===state.year).length+'장':'준비 중')+'</span></button>';}).join('')+(write?'<button type="button" class="tj-item add" data-tj-additem>+ 항목 추가</button>':'');
  const years=[...new Set([state.year,Number(today().slice(0,4)),...itemRows().map(r=>Number(info(r).test_date.slice(0,4)))])].sort((x,y)=>y-x),counts=Array(13).fill(0);
  for(const r of itemRows()){const d=info(r).test_date;if(Number(d.slice(0,4))===state.year)counts[Number(d.slice(5,7))]++;}
  $('qpfTjMonths').innerHTML='<select id="qpfTjYear" aria-label="연도">'+years.map(y=>'<option value="'+y+'"'+(y===state.year?' selected':'')+'>'+y+'년</option>').join('')+'</select>'+Array.from({length:12},(_,i)=>i+1).map(m=>'<button type="button" class="tj-month'+(m===state.month?' on':'')+'" data-tj-month="'+m+'">'+m+'월'+(counts[m]?'<small>'+counts[m]+'</small>':'')+'</button>').join('');
  const list=monthRows(),unsaved=state.form&&!state.currentId;
  $('qpfTjRecords').innerHTML='<b>'+state.month+'월 기록부</b><span class="list">'+list.map(r=>{const m=info(r),n=countReceipts(m.form?.receipts);return '<button type="button" class="tj-rec'+(r.id===state.currentId?' on':'')+'" data-tj-record="'+esc(r.id)+'">'+esc(m.test_date.slice(5).replace('-','.'))+(n?' · 접수 '+n+'건':'')+'</button>';}).join('')+(unsaved?'<button type="button" class="tj-rec on" disabled>새 기록부 (저장 전)</button>':'')+(write?'<button type="button" class="tj-rec add" data-tj-new'+(state.busy?' disabled':'')+'>+ 새 기록부</button>':'')+'</span>'+(!list.length&&!unsaved?'<span class="empty">이 달에 작성한 기록부가 없습니다.</span>':'');
  const f=state.form,has=!!f,busy=state.busy?' disabled':'';
  $('qpfTjBar').innerHTML=has?'<b>'+esc(ITEMS[state.item].short)+' · '+esc((f.test_date||'').replace(/-/g,'.')||'시험일자를 골라 주세요')+'</b><small id="qpfTjDirty">'+(state.dirty?'저장하지 않은 변경사항':'')+'</small><span class="sp"></span>'+
   (can(state.currentId?'update':'create')?(ITEMS[state.item].metal?'<button type="button" class="qpf-button" data-tj-element="add"'+(busy||f.elements.length>=3?' disabled':'')+'>+ 원소</button><button type="button" class="qpf-button" data-tj-element="remove"'+(busy||f.elements.length<=1?' disabled':'')+'>− 원소</button>':'')+'<button type="button" class="qpf-button" data-tj-pick'+busy+'>접수번호 고르기</button><button type="button" class="qpf-button primary" data-tj-save'+busy+'>저장</button>':'')+(can('delete')||!state.currentId?'<button type="button" class="qpf-button danger" data-tj-delete'+busy+'>'+(state.currentId?'삭제':'취소')+'</button>':'')+
   '<span class="tj-seg"><button type="button" class="'+(state.scope==='one'?'on':'')+'" data-tj-scope="one">이 장</button><button type="button" class="'+(state.scope==='month'?'on':'')+'" data-tj-scope="month">'+state.month+'월 전체</button></span><button type="button" class="qpf-button" data-tj-preview'+busy+'>PDF 미리보기</button><button type="button" class="qpf-button" data-tj-pdf'+busy+'>PDF 저장</button>'+(signOf(state.identity)?'<button type="button" class="qpf-button" data-tj-redraw'+busy+'>내 서명 바꾸기</button>':'')+
   (can('update')?'<button type="button" class="qpf-button" data-tj-template'+busy+' title="지금 내용을 이 항목의 기본양식으로 둡니다. 새 기록부는 여기서 시작합니다.">'+(templateOf(state.item)?'기본양식 다시 등록':'기본양식으로 등록')+'</button>'+(templateOf(state.item)?'<button type="button" class="qpf-button" data-tj-untemplate'+busy+'>기본양식 해제</button>':''):''):
   (ITEMS[state.item].custom&&!itemRows().length&&can('delete')?'<span class="sp"></span><button type="button" class="qpf-button danger" data-tj-removeitem'+busy+'>이 항목 지우기</button>':'');
  // 결재 서명: 칸마다 [서명하기]와 [서명 고정]. 고정은 본인 서명을 새 기록부에 처음부터 넣는다.
  const editable=has&&can(state.currentId?'update':'create');
  $('qpfTjSignBar').innerHTML=has?'<b>결재 서명</b>'+Object.keys(SLOTS).map(slot=>{const s=state.signs[slot],pins=signRows().filter(r=>info(r).pin===slot),mine=pins.some(r=>info(r).user_id===state.identity),other=pins.find(r=>info(r).user_id!==state.identity);
   return '<span class="slot"><em>'+SLOTS[slot]+'</em>'+(s?'<span class="who">'+esc(s.name)+' · '+esc(text(s.at).slice(0,10).replace(/-/g,'.'))+'</span>':'<span class="who none">서명 전</span>')+(editable?(s?'<button type="button" data-tj-unsign="'+slot+'"'+busy+'>서명 취소</button>':'<button type="button" class="primary" data-tj-sign="'+slot+'"'+busy+'>서명하기</button>')+'<label title="켜 두면 새 기록부의 이 칸에 내 서명이 처음부터 들어갑니다."><input type="checkbox" data-tj-pin="'+slot+'"'+(mine?' checked':'')+busy+'>내 서명 고정</label>'+(other?'<small>'+esc(info(other).name)+' 고정 중</small>':''):'')+'</span>';}).join(''):'';$('qpfTjSignBar').hidden=!has;
 }
 function render(){if(!$('qpfTjPane'))return;renderBars();const editor=$('qpfTjEditor');
  editor.innerHTML=state.form?'<div class="tj-page">'+sheet(state.form,state.signs,state.item,true)+'</div>':'<div class="tj-empty">'+(monthRows().length?'위에서 기록부를 골라 주세요.':'[+ 새 기록부]를 눌러 시작하세요. 지난 장이 있으면 내용을 이어받습니다.')+'</div>';}

 // ── 시료분석(자료실)에서 접수번호 고르기: 읽기만 한다.
 // 접수번호 고르기: 체크한 것이 곧 접수번호 칸의 내용이다(덧붙이지 않고 다시 쓴다 → 같은 번호·업체명이 쌓이지 않는다).
 async function pickReceipts(){
  if(!state.form)return;const api=context(state.identity),end=validDate(state.form.test_date)?state.form.test_date:today(),start=new Date(Date.parse(end+'T00:00:00Z')-30*86400000).toISOString().slice(0,10),want=ITEMS[state.item].short;
  message('최근 30일 시료채취기록을 찾는 중…');
  const r=await api.from('dreampoen_repository').select('receipt_no,measure_date,company_name,facility_name,hidden,gas:measurement_data->data->gasRows,metals:measurement_data->data->metalItems').gte('measure_date',start).lte('measure_date',end).order('receipt_no',{ascending:true}).limit(1000);if(r.error)throw r.error;
  const rows=(r.data||[]).filter(x=>x.hidden!==true&&x.measure_date>=start&&x.measure_date<=end&&sampled(x,state.item));
  message(rows.length?'':'최근 30일 안에 '+want+' 시료가 없습니다. 접수번호를 직접 적어 주세요.',!rows.length);if(!rows.length)return;
  const current=new Set(expandReceipts(state.form.receipts)),elsewhere=new Set();
  for(const row of itemRows())if(row.id!==state.currentId)for(const no of expandReceipts(info(row).form?.receipts))elsewhere.add(no);
  const picked=await new Promise(resolve=>{let d=$('qpfTjPick');d?.remove();d=document.createElement('dialog');d.id='qpfTjPick';
   // 같은 업체의 시료(예: 1·2·3호기)는 검량선을 함께 쓰는 일이 많아, 업체 이름을 누르면 한 번에 고른다.
   const groups=new Map();rows.forEach((x,i)=>{const key=text(x.company_name)||'(업체명 없음)';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);});
   d.innerHTML='<form method="dialog"><h3>'+esc(want)+' 시료 고르기</h3><p>'+esc(start)+' ~ '+esc(end)+' 시료채취기록입니다. <b>체크한 것만</b> 접수번호 칸에 들어갑니다. 여러 건을 함께 고를 수 있고, 업체 이름을 체크하면 그 업체 시료가 모두 선택됩니다. 칸에 손으로 적은 호기 표시는 다시 적어 주세요.</p><div class="list">'+[...groups].map(([company,list],g)=>'<div class="grp"><label class="all"><input type="checkbox" data-group="'+g+'"><b>'+esc(company)+'</b><span>'+list.length+'건 모두</span></label>'+list.map(i=>{const x=rows[i];return '<label class="one"><input type="checkbox" value="'+i+'" data-of="'+g+'"'+(current.has(text(x.receipt_no))?' checked':'')+'><b>'+esc(x.receipt_no)+'</b><span>'+esc(x.facility_name)+'</span>'+(elsewhere.has(text(x.receipt_no))?'<em>다른 일지에 있음</em>':'')+'</label>';}).join('')+'</div>').join('')+'</div><div class="foot"><small data-count></small><button type="button" data-cancel>취소</button><button type="button" class="primary" data-ok>이대로 넣기</button></div></form>';
   const sync=()=>{d.querySelectorAll('[data-group]').forEach(head=>{const kids=[...d.querySelectorAll('[data-of="'+head.dataset.group+'"]')],on=kids.filter(k=>k.checked).length;head.checked=on===kids.length;head.indeterminate=on>0&&on<kids.length;});d.querySelector('[data-count]').textContent=d.querySelectorAll('input[value]:checked').length+'건 선택';};
   d.addEventListener('change',e=>{const t=e.target;if(t.dataset.group!==undefined)d.querySelectorAll('[data-of="'+t.dataset.group+'"]').forEach(k=>{k.checked=t.checked;});sync();});
   document.body.append(d);const done=v=>{d.close();d.remove();resolve(v);};d.querySelector('[data-cancel]').onclick=()=>done(null);d.addEventListener('cancel',e=>{e.preventDefault();done(null);});
   d.querySelector('[data-ok]').onclick=()=>done([...d.querySelectorAll('input[value]:checked')].map(i=>rows[Number(i.value)]));sync();d.showModal();});
  if(!picked)return message('');
  // 목록에 없는 접수번호(30일보다 앞선 것 등)를 손으로 적어 둔 경우에는 그대로 남긴다.
  const listed=new Set(rows.map(x=>text(x.receipt_no))),kept=[...current].filter(no=>!listed.has(no));
  state.form.receipts=[picked.length?compose(picked):'',...kept].filter(Boolean).join('\n');state.dirty=true;render();
  message('접수번호 '+(picked.length+kept.length)+'건으로 맞췄습니다. 호기 표시 등은 칸에서 바로 적어 주세요.');
 }

 // ── PDF: 미리보기(인쇄 창)와 파일 저장. 범위는 "이 장" 또는 "이 달 전체".
 function targets(){
  if(state.scope==='month'){const list=monthRows().map(r=>{const m=info(r);return r.id===state.currentId&&state.form?{form:state.form,signs:state.signs,item:m.item}:{form:normalize(m.form,m.item),signs:m.signs||{},item:m.item};});if(state.form&&!state.currentId)list.push({form:state.form,signs:state.signs,item:state.item});if(!list.length)throw Error('이 달에 작성한 기록부가 없습니다.');return list;}
  if(!state.form)throw Error('기록부를 먼저 골라 주세요.');return [{form:state.form,signs:state.signs,item:state.item}];
 }
 function styles(){return Array.from(document.styleSheets).map(s=>{try{const css=Array.from(s.cssRules).map(r=>r.cssText).join('\n');return /\.tj-sheet/.test(css)?css:'';}catch{return '';}}).filter(Boolean).join('\n');}
 // 접수번호 칸에서 "(업체명)"만 적힌 줄을 업체명으로 본다. "20260107-01 (1호기)"처럼 번호 뒤에 붙은 괄호는 업체명이 아니다.
 function companiesOf(form){const out=[];for(const line of text(form?.receipts).split(/\n/)){const m=line.trim().match(/^\((.+)\)$/);if(m&&text(m[1])&&!out.includes(text(m[1])))out.push(text(m[1]));}return out;}
 const safeName=v=>text(v).replace(/[\\/:*?"<>|#%\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();
 // PDF 파일명: 시험기록부_업체명_시험항목_접수번호 (업체가 여러 곳이면 "첫 업체 외 N곳", 한 달 전체는 "YYYY년 M월 전체")
 function fileName(){
  const item=ITEMS[state.item].short;
  if(state.scope==='month')return '시험기록부_'+state.year+'년 '+state.month+'월 전체_'+item+'.pdf';
  const names=companiesOf(state.form),who=names.length?safeName(names[0])+(names.length>1?' 외 '+(names.length-1)+'곳':''):'업체명 미입력';
  const numbers=(text(state.form?.receipts).match(/\d{8}-\d{2}(?:\s*[,~]\s*\d{2}(?!\d))*/g)||[]).map(t=>t.replace(/\s/g,'')),tail=numbers.length?'_'+safeName(numbers.slice(0,3).join(', ')+(numbers.length>3?' 외':'')):'';
  return '시험기록부_'+who+'_'+item+tail+'.pdf';
 }
 function preview(){
  const list=targets(),popup=window.open('about:blank','_blank');if(!popup)throw Error('브라우저에서 팝업을 허용해 주세요.');
  popup.document.open();popup.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><base href="'+esc(new URL('.',document.baseURI).href)+'"><title>'+esc(fileName().replace(/\.pdf$/,''))+'</title><style>'+styles()+'</style></head><body class="tj-print"><nav class="tj-print-tools"><b>'+list.length+'장</b><button onclick="window.print()">인쇄 · PDF로 저장</button></nav>'+list.map(x=>'<div class="tj-page">'+sheet(x.form,x.signs,x.item,false)+'</div>').join('')+'<script>('+fitPages.toString()+')(document);<\/script></body></html>');popup.document.close();
 }
 // 내용이 길어 A4 한 장을 넘는 장은 그 장만 비율대로 줄여 한 장에 맞춘다(인쇄·PDF 전용).
 function fitPages(root){root.querySelectorAll('.tj-page').forEach(function(page){var art=page.querySelector('article');if(!art)return;art.style.zoom='';var cs=getComputedStyle(page),room=297*96/25.4-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-1;if(art.offsetHeight>room)art.style.zoom=(room/art.offsetHeight).toFixed(4);});}
 let deps;
 function tools(){
  const once=(name,ready)=>ready()?Promise.resolve():new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=new URL('vendor/'+name,document.baseURI).href;el.onload=()=>ready()?resolve():reject(Error('PDF 기능을 불러오지 못했습니다.'));el.onerror=()=>reject(Error('PDF 기능을 불러오지 못했습니다. 연결을 확인해 주세요.'));document.head.append(el);});
  if(!deps)deps=Promise.all([once('pdf-lib-1.17.1.min.js',()=>!!window.PDFLib?.PDFDocument),once('html2canvas-1.4.1.min.js',()=>typeof window.html2canvas==='function')]).catch(e=>{deps=null;throw e;});return deps;
 }
 async function pdfBytes(list){
  await tools();const host=document.createElement('div');host.className='tj-render';host.innerHTML=list.map(x=>'<div class="tj-page">'+sheet(x.form,x.signs,x.item,false)+'</div>').join('');document.body.append(host);
  try{await Promise.all([...host.querySelectorAll('img')].map(img=>img.complete?null:new Promise(done=>{img.onload=img.onerror=done;})));
   const doc=await window.PDFLib.PDFDocument.create(),W=595.28,H=841.89;
   for(const page of host.querySelectorAll('.tj-page')){const canvas=await window.html2canvas(page,{scale:2,backgroundColor:'#fff',logging:false,useCORS:true});const png=await doc.embedPng(canvas.toDataURL('image/png'));
    // 한 장을 넘는 긴 양식은 비율을 지킨 채 A4 높이에 맞춰 줄인다.
    const tall=canvas.height/canvas.width>H/W,w=tall?H*canvas.width/canvas.height:W,hh=tall?H:W*canvas.height/canvas.width;doc.addPage([W,H]).drawImage(png,{x:(W-w)/2,y:H-hh,width:w,height:hh});}
   return await doc.save();
  }finally{host.remove();}
 }
 async function pdf(){
  const list=targets();state.busy=true;renderBars();message('PDF를 만드는 중… ('+list.length+'장)');
  try{const bytes=await pdfBytes(list),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=fileName();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);message('PDF '+list.length+'장을 저장했습니다.');}
  finally{state.busy=false;renderBars();}
 }

 function open(){
  if(state.busy)return;if(!can('view'))return window.alert('작성용 품질문서 조회 권한이 없습니다.');
  window.DF_QPF_FORMS?.open();const pane=ensure();if(!pane)return;
  state.active=true;state.identity=user().id;state.rows=[];state.samples=null;clear();window.DF_QPF_FORMS.state.view=VIEW;
  $('qpfFolderPane').hidden=true;$('qpfLedgerPane').hidden=true;pane.hidden=false;
  header();if($('dfDocBack'))$('dfDocBack').textContent='← 작성용 품질문서';
  render();message('시험기록부를 불러오는 중…');
  run(async()=>{await reload();const last=monthRows().at(-1)||itemRows().at(-1);if(last)load(last);render();message(itemRows().length?'':'아직 작성한 기록부가 없습니다. [+ 새 기록부]로 시작하세요.');try{await loadSamples();renderBars();}catch(error){window.DF_DIAG?.warn?.('TEST-JOURNAL','시료채취기록 조회 실패',text(error?.message||error));}})();
 }
 function close(){state.active=false;state.load++;if($('qpfTjPane'))$('qpfTjPane').hidden=true;if(!state.busy)state.dirty=false;}
 window.addEventListener('beforeunload',e=>{if(state.active&&(state.dirty||state.busy)){e.preventDefault();e.returnValue='';}});
 document.addEventListener('df:menu-permissions-changed',event=>{if(user()?.id!==state.identity||event.detail?.signedOut||(event.detail?.status==='ready'&&!can('view'))){state.rows=[];clear();close();}});
 const navigation={capture(){return {item:state.item,year:state.year,month:state.month,currentId:state.currentId};},canLeave(){return !state.busy&&!state.dirty;},restore(value){ensure();Object.assign(state,{item:value?.item||'hcl',year:value?.year||state.year,month:value?.month||state.month});state.active=true;state.identity=user()?.id;state.busy=false;clear();$('qpfTjPane').hidden=false;window.DF_QPF_FORMS.state.view=VIEW;header();render();run(async()=>{await reload();const row=state.rows.find(r=>r.id===value?.currentId)||monthRows().at(-1);if(row)load(row);render();})();}};
 window.DF_QPF_TEST_JOURNAL={open,close,confirmDiscard:discard,state,navigation,_model:{regression,auto,normalize,ITEMS,sheet,pdfBytes,info,countReceipts,expandReceipts,compose,pending,companiesOf,fileName,ownerOf,tagOf}};
})();
