/* DREAMFOREN 계약작성 (새 화면) v1
 * 입력폼 하나로 표준계약서·과업수행계획서·체결사실통보서·계약체결 현황을 만든다.
 * - 한글(HWP) 파일은 기존 원본 생성기(DF_CONTRACT_FORM_MODEL + DF_CONTRACT_ORIGINAL_HWP)를 그대로 사용한다.
 * - 계약현황 반영 시 측정대상 사업장을 업체현황의 업체 1곳에 반드시 고정 연결한다.
 * - 기존 계약작성 화면, 계약문서 저장표(contract_document_packages)는 건드리지 않는다.
 *   작성 내용은 계약현황(contracts.extra_data.contract_studio_v1)에 함께 저장된다.
 */
(function(root){
 'use strict';
 const VERSION='studio-1.5.0';
 const DRAFT_KEY='dreamforen_contract_studio_draft_v1';
 const PROVIDER={name:'주식회사 드림포이엔',short:'㈜드림포이엔'};
 const doc=root.document;
 const clean=v=>String(v??'').trim();
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clone=v=>JSON.parse(JSON.stringify(v));
 const digits=v=>clean(v).replace(/\D/g,'');
 const pad=n=>String(n).padStart(2,'0');
 const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
 const nameKey=v=>clean(v).normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|㈜|\(주\)|\(유\)/g,'').replace(/[^0-9a-z가-힣]/g,'');
 const comma=v=>{const s=digits(v);return s?s.replace(/\B(?=(\d{3})+(?!\d))/g,','):'';};
 const dotted=v=>clean(v).replace(/-/g,'. ');
 const uuid=()=>root.crypto?.randomUUID?root.crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});

 const TABS=[['contract','표준계약서'],['plan','과업수행계획서'],['notice','체결사실통보서'],['ledger','계약체결 현황']];
 const FAC_COLS=[['emission','배출시설'],['prevention','방지시설'],['cycle','측정주기'],['items','측정항목'],['quantity','수량']];

 function defaults(){
  const t=today(),y=t.slice(0,4);
  return {contract_no:'',service_name:'대기자가측정 위탁용역',contract_date:t,signing_date:t,start_date:t,end_date:y+'-12-31',
   contract_amount:'',fee_basis:'반기 측정',vat_mode:'별도',field:'대기',grade:'',authority:'안양',
   client_name:'',client_address:'',client_representative:'',client_biz_no:'',client_phone:'',
   site_different:false,site_name:'',site_address:'',site_biz_no:'',
   contract_management_required:'',receipt_no:'',receipt_date:'',management_agency:'',contract_guarantee:'',advance_payment:'',penalty_rate:'',
   plan_year_month:t.slice(0,7),team_text:'측정팀 2인/1조',plan_payment_terms:'측정완료 후 성적서 발행 시',
   notice_sequence:'1',notice_items_cycle:'별첨',notice_analysis_fee:'',notice_remark:'',notice_recipient:'',
   facilities:[{emission:'',prevention:'',cycle:'반기 1회',items:'',quantity:'1'}],
   documents:{contract:{},plan:{},notice:{}},styles:{contract:{},plan:{},notice:{}},plan_page_breaks:{},
   // v120.80: 문서에서 직접 고친 줄바꿈과, 이어진 입력칸이 없는 값(완수기간 개월 수 등)
   contract_breaks:{},plan_breaks:{},doc_common:{}};
 }
 /* ---------- 기본 양식(기존 계약작성 화면과 같은 저장자료) ---------- */
 const TEMPLATE_NO='DFEN-CD-TEMPLATE-DEFAULTS',TEMPLATE_SCHEMA='dreamforen-contract-template-v1',PACKAGES='contract_document_packages';
 const DOC_TYPES=['contract','plan','notice'];
 const docMaps=v=>({contract:{...((v&&v.contract)||{})},plan:{...((v&&v.plan)||{})},notice:{...((v&&v.notice)||{})}});
 const writerCodec=()=>root.DF_CONTRACT_WRITER?._test||{};
 const decodeData=v=>{const f=writerCodec().restoreData;return f?f(v):v;};
 const encodeData=v=>{const f=writerCodec().storageData;return f?f(v):v;};
 const unsafeText=v=>{const f=writerCodec().unsafeUnicode;return f?f(v):v.includes('\u0000');};
 function hasUnsafe(v){if(typeof v==='string')return unsafeText(v);if(Array.isArray(v))return v.some(hasUnsafe);if(v&&typeof v==='object')return Object.entries(v).some(([k,x])=>unsafeText(k)||hasUnsafe(x));return false;}
 // 계약마다 달라지는 값은 기본 양식에서 가져오지 않는다.
 const TEMPLATE_SKIP=new Set(['contract_id','contract_no','client_name','client_address','client_representative','client_biz_no','client_phone','site_name','site_address','site_biz_no','contract_date','start_date','end_date','signing_date','receipt_no','receipt_date','plan_year_month','contract_amount','facilities','amount_korean','duration_months']);
 function newData(){
  const d=defaults(),t=S.template;if(!t)return d;
  for(const [key,value] of Object.entries(t.common||{}))if(!TEMPLATE_SKIP.has(key)&&Object.prototype.hasOwnProperty.call(d,key)&&value!==undefined&&value!==null)d[key]=clone(value);
  d.documents=docMaps(t.documents);d.styles=docMaps(t.styles);d.plan_page_breaks=clone(t.common?.plan_page_breaks||{});
  for(const k of ['contract_breaks','plan_breaks'])d[k]=t.common?.[k]&&typeof t.common[k]==='object'&&!Array.isArray(t.common[k])?clone(t.common[k]):{};d.doc_common={};
  return d;
 }
 function normalizeData(d){const x={...defaults(),...(d||{})};x.documents=docMaps(x.documents);x.styles=docMaps(x.styles);if(!x.plan_page_breaks||typeof x.plan_page_breaks!=='object')x.plan_page_breaks={};for(const k of ['contract_breaks','plan_breaks','doc_common'])if(!x[k]||typeof x[k]!=='object'||Array.isArray(x[k]))x[k]={};if(!Array.isArray(x.facilities)||!x.facilities.length)x.facilities=defaults().facilities;return x;}

 const S={open:false,tab:'contract',data:defaults(),template:null,templateMode:false,templateDraft:null,templateDirty:false,direct:false,editor:null,editorType:'',editorSerial:0,company:null,contract:null,companies:null,contracts:null,links:null,busy:false,dirty:false,focus:'',ledgerMonth:today().slice(0,7),ledgerExclude:new Set(),ledgerNotes:{},mobilePane:'form',saveTimer:0,previewTimer:0};

 /* ---------- 환경 ---------- */
 const api=()=>{try{return typeof dfSupabase!=='undefined'?dfSupabase:null;}catch(_){return null;}};
 const user=()=>{try{return typeof dfCloudUser!=='undefined'?dfCloudUser:null;}catch(_){return null;}};
 const isAdmin=()=>{try{return String(dfCloudProfile?.role||'').toLowerCase()==='admin';}catch(_){return false;}};
 const can=action=>root.DFMenuPermissions?root.DFMenuPermissions.can('contract',action,isAdmin()):isAdmin();
 const model=()=>{if(!root.DF_CONTRACT_FORM_MODEL)throw Error('계약서식 구성요소를 불러오지 못했습니다. 새로고침해주세요.');return root.DF_CONTRACT_FORM_MODEL;};
 async function req(query,label){
  if(root.DFContractSites?.request)return root.DFContractSites.request(query,label);
  return query;
 }
 async function fetchAll(table,columns,order){
  const client=api(),out=[];if(!client)throw Error('로그인 연결을 확인해주세요.');
  for(let from=0;;from+=1000){
   let q=client.from(table).select(columns).range(from,from+999);if(order)q=q.order(order,{ascending:true});if(order!=='id')q=q.order('id',{ascending:true});
   const r=await req(q,table+' 조회');if(r.error)throw r.error;out.push(...(r.data||[]));if(!r.data||r.data.length<1000)break;
  }
  return out;
 }

 /* ---------- 한국어 조사 보정 ---------- */
 function hasBatchim(ch){const c=ch.charCodeAt(0);if(c<0xAC00||c>0xD7A3)return null;return (c-0xAC00)%28;}
 function fixJosa(text,name){
  const n=clean(name);if(!n||!text||!text.includes(n))return text;
  const b=hasBatchim(n[n.length-1]);if(b===null)return text;
  const ro=b&&b!==8;
  const pick={'은':b?'은':'는','는':b?'은':'는','이':b?'이':'가','가':b?'이':'가','을':b?'을':'를','를':b?'을':'를','과':b?'과':'와','와':b?'과':'와','으로':ro?'으로':'로','로':ro?'으로':'로','으로부터':ro?'으로부터':'로부터','로부터':ro?'으로부터':'로부터'};
  const re=new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(으로부터|로부터|으로|은|는|이|가|을|를|과|와|로)(?![가-힣])','g');
  return text.replace(re,(m,j)=>n+(pick[j]||j));
 }

 /* ---------- 서식 생성기 입력값 ---------- */
 function siteOf(d){return d.site_different?{name:clean(d.site_name),address:clean(d.site_address),biz:clean(d.site_biz_no)}:{name:clean(d.client_name),address:clean(d.client_address).replace(/\s*\n\s*/g,' '),biz:clean(d.client_biz_no)};}
 function modelCommon(d,type){
  const s=siteOf(d);
  const c={client_name:clean(d.client_name),client_address:clean(d.client_address),client_representative:clean(d.client_representative),client_biz_no:clean(d.client_biz_no),client_phone:clean(d.client_phone),
   site_name:s.name,site_address:s.address,site_biz_no:s.biz,service_name:clean(d.service_name),contract_date:d.contract_date,signing_date:d.signing_date||d.contract_date,start_date:d.start_date,end_date:d.end_date,
   contract_amount:digits(d.contract_amount),fee_basis:clean(d.fee_basis),vat_mode:clean(d.vat_mode),
   contract_management_required:d.contract_management_required,receipt_no:d.receipt_no,receipt_date:d.receipt_date,management_agency:d.management_agency,contract_guarantee:d.contract_guarantee,advance_payment:d.advance_payment,penalty_rate:d.penalty_rate,
   plan_year_month:d.plan_year_month,team_text:d.team_text,plan_payment_terms:d.plan_payment_terms,
   notice_sequence:d.notice_sequence,notice_items_cycle:d.notice_items_cycle,notice_analysis_fee:d.notice_analysis_fee,notice_remark:d.notice_remark,
   facilities:(d.facilities||[]).filter(f=>FAC_COLS.some(([k])=>clean(f[k]))).map(f=>Object.fromEntries(FAC_COLS.map(([k])=>[k,clean(f[k])])))};
  if(!c.facilities.length)c.facilities=[{}];
  if(clean(d.notice_recipient))c.notice_authority=clean(d.notice_recipient);
  return c;
 }
 function paragraphs(type){
  const M=model(),c=modelCommon(S.data,type),base=M.templateParagraphs(type),ch=M.buildChanges(type,c);
  const out={};for(const [i,v] of Object.entries({...base,...ch}))out[i]=M.plain(typeof v==='string'?v:'').replace(/\r/g,'');
  if(type==='plan'&&c.client_name)for(const i of Object.keys(out))out[i]=fixJosa(out[i],c.client_name);
  return out;
 }

 /* ---------- 한글(HWP) 생성 ---------- */
 async function hwpBlob(type){
  const M=model(),H=root.DF_CONTRACT_ORIGINAL_HWP;if(!H?.generate)throw Error('한글 생성 구성요소를 불러오지 못했습니다. 새로고침해주세요.');
  const c=editorCommon(type),ov=effectiveOverrides(type),changes=M.buildChanges(type,c,ov);
  const opt={styles:clone(stylesFor(type))};if(type==='plan'){opt.facilityRows=M.facilityRows(c,ov);opt.pageBreaks=clone(c.plan_page_breaks||{});}
  return H.generate(type,changes,opt);
 }
 /* ---------- 원본 서식 화면(기존 계약작성의 한글 원본 편집기) ---------- */
 const docSource=()=>S.templateMode?S.templateDraft:S.data;
 const userOverrides=type=>docSource()?.documents?.[type]||{};
 const stylesFor=type=>docSource()?.styles?.[type]||{};
 function editorCommon(type){
  if(S.templateMode){const c=clone(S.template?.common||{});Object.assign(c,clone(S.templateDraft?.common||{}));c.plan_page_breaks=clone(S.templateDraft?.plan_page_breaks||{});return c;}
  const c=modelCommon(S.data,type);
  // 문서에서 직접 고친 값이 입력칸 값보다 우선한다.
  for(const [key,value] of Object.entries(S.data.doc_common||{}))if(typeof value==='string')c[key]=value;
  for(const key of PATCH_BREAKS){const map=S.data[key];if(map&&typeof map==='object'&&Object.keys(map).length)c[key]=clone(map);}
  c.plan_page_breaks=clone(S.data.plan_page_breaks||{});return c;
 }
 /* v120.80: 문서에서 직접 고친 내용이 되돌아가던 문제.
    편집기는 입력칸과 이어진 문단(상호·주소·날짜·금액 등)과 줄바꿈을 '값'으로 돌려준다(commonPatch).
    이 값을 받아 두지 않으면 화면을 다시 그릴 때 예전 값으로 돌아간다.
    - 이어진 입력칸이 있으면 입력값에 되돌려 적는다(입력 화면·문서·계약현황이 같은 값을 쓴다).
    - 이어진 입력칸이 없으면(완수기간 개월 수, 측정대행업자 정보 등) 문서용 값으로 따로 보관한다. */
 const PATCH_BREAKS=['contract_breaks','plan_breaks'];
 const PATCH_FIELDS=new Set(['client_name','client_address','client_representative','client_biz_no','client_phone','service_name','contract_date','signing_date','start_date','end_date','contract_amount','contract_management_required','receipt_no','receipt_date','management_agency','contract_guarantee','advance_payment','penalty_rate','plan_year_month','team_text','plan_payment_terms','notice_sequence','notice_items_cycle','notice_analysis_fee','notice_remark']);
 const SITE_FIELDS=['site_name','site_address','site_biz_no'];
 function applyCommonPatch(patch){
  if(!patch||typeof patch!=='object')return;
  if(S.templateMode){
   const draft=S.templateDraft;if(!draft)return;if(!draft.common||typeof draft.common!=='object')draft.common={};
   for(const [key,value] of Object.entries(patch)){if(key==='plan_page_breaks'||key==='facilities')continue;draft.common[key]=value&&typeof value==='object'?clone(value):value;}
   return;
  }
  const d=S.data;if(!d.doc_common||typeof d.doc_common!=='object')d.doc_common={};
  for(const [key,value] of Object.entries(patch)){
   if(key==='plan_page_breaks'||key==='facilities')continue;
   if(PATCH_BREAKS.includes(key)){d[key]=value&&typeof value==='object'&&!Array.isArray(value)?clone(value):{};continue;}
   if(value!==null&&typeof value==='object')continue;
   const text=String(value??'');
   if(PATCH_FIELDS.has(key)){d[key]=text;delete d.doc_common[key];if(key==='start_date'||key==='end_date')delete d.doc_common.duration_months;}
   else if(key==='notice_authority')d.notice_recipient=text;
   else if(SITE_FIELDS.includes(key)&&d.site_different){d[key]=text;delete d.doc_common[key];}
   else d.doc_common[key]=text;
  }
 }
 // 입력칸을 고치면, 그 값에서 나오던 문서용 값은 더 이상 맞지 않으므로 지운다.
 function dropStaleDocValues(key){
  const dc=S.data?.doc_common;if(!dc||typeof dc!=='object')return;
  if(key==='start_date'||key==='end_date')delete dc.duration_months;
  if(['site_different','client_name','client_address','client_biz_no',...SITE_FIELDS].includes(key))for(const k of SITE_FIELDS)delete dc[k];
 }
 // 업체명 뒤 조사(은/는, 과/와 …)를 화면과 한글 파일에 똑같이 보정한다. 사용자가 고친 문단은 건드리지 않는다.
 function josaOverrides(type){
  if(S.templateMode||type!=='plan')return {};
  const M=model(),c=modelCommon(S.data,type),name=c.client_name,user=userOverrides(type);if(!name)return {};
  const out={};for(const [i,v] of Object.entries(M.buildChanges(type,c,user))){if(typeof v!=='string'||Object.prototype.hasOwnProperty.call(user,i))continue;const f=fixJosa(v,name);if(f!==v)out[i]=f;}
  return out;
 }
 const effectiveOverrides=type=>({...josaOverrides(type),...userOverrides(type)});
 function destroyEditor(){try{S.editor?.destroy?.();}catch(_){}S.editor=null;S.editorType='';}
 async function mountEditor(){
  const type=S.tab;if(!DOC_TYPES.includes(type))return;
  const E=root.DF_CONTRACT_FORM_EDITOR;if(!E?.mount)throw Error('원본 서식 편집기를 불러오지 못했습니다. 새로고침해주세요.');
  const serial=++S.editorSerial;destroyEditor();
  const box=$('#cs-preview');if(!box)return;const direct=S.direct||S.templateMode;box.classList.toggle('cs-direct',direct);
  const holder=doc.createElement('div');holder.className='dfcw-editor';box.replaceChildren(holder);box.style.zoom='1';
  const editable=direct&&(can('update')||can('create'));
  let ed;
  try{ed=await E.mount(holder,{type,common:editorCommon(type),overrides:effectiveOverrides(type),styles:clone(stylesFor(type)),editable,onChange:ch=>onEditorChange(type,ch)});}
  catch(e){if(serial!==S.editorSerial)return;throw e;}
  if(serial!==S.editorSerial||S.tab!==type||!S.open){try{ed?.destroy?.();}catch(_){}return;}
  S.editor=ed;S.editorType=type;fitPaper();
 }
 function onEditorChange(type,ch){
  const target=docSource();if(!target||!ch)return;
  if(ch.overrides&&typeof ch.overrides==='object'){const jo=josaOverrides(type),next={};for(const [k,v] of Object.entries(ch.overrides)){if(Object.prototype.hasOwnProperty.call(jo,k)&&jo[k]===v)continue;next[k]=v;}target.documents[type]=next;}
  else if(ch.index!==undefined)target.documents[type][String(ch.index)]=String(ch.text??'');
  if(ch.styles&&typeof ch.styles==='object'&&!Array.isArray(ch.styles))target.styles[type]=clone(ch.styles);
  const patch=ch.commonPatch||{};
  applyCommonPatch(patch);
  if(patch.plan_page_breaks&&typeof patch.plan_page_breaks==='object')target.plan_page_breaks=clone(patch.plan_page_breaks);
  if(Array.isArray(patch.facilities)&&!S.templateMode){S.data.facilities=patch.facilities.map(f=>Object.fromEntries(FAC_COLS.map(([key])=>[key,String(f?.[key]??'')])));redrawFacilities();}
  if(S.templateMode){S.templateDirty=true;return;}
  S.dirty=true;clearTimeout(S.saveTimer);S.saveTimer=setTimeout(saveDraft,600);
  // 따로 저장 단추가 없으므로, 고친 내용이 보관됐다는 것을 알려 준다.
  setStatus('문서에서 고친 내용을 보관했습니다. 화면을 옮겨도 유지되고, 계약현황에 반영하면 함께 저장됩니다.','ok');
 }
 function updateEditor(){
  if(!DOC_TYPES.includes(S.tab))return renderPreview();
  if(S.editor&&S.editorType===S.tab){try{S.editor.update({common:editorCommon(S.tab),overrides:effectiveOverrides(S.tab),styles:clone(stylesFor(S.tab))});return;}catch(_){}}
  mountEditor().catch(e=>setStatus(e?.message||String(e),'bad'));
 }
 /* ---------- 기본 양식 불러오기/저장 ---------- */
 async function loadTemplate(force){
  if(S.template&&!force)return S.template;
  const r=await req(api().from(PACKAGES).select('*').eq('document_no',TEMPLATE_NO).maybeSingle(),'기본 양식 조회');
  if(r.error)throw r.error;
  const row=r.data,data=row?(decodeData(row.data)||{}):{};
  S.template={id:row?.id||null,updated_at:row?.updated_at||null,common:data.common&&typeof data.common==='object'?clone(data.common):{},documents:docMaps(data.documents),styles:docMaps(data.styles)};
  return S.template;
 }
 async function enterTemplate(){
  if(!(can('update')||can('create')))throw Error('기본 양식을 고칠 권한이 없습니다.');
  await loadTemplate(true);
  S.templateMode=true;S.templateDirty=false;S.templateDraft={documents:docMaps(S.template.documents),styles:docMaps(S.template.styles),plan_page_breaks:clone(S.template.common?.plan_page_breaks||{}),common:{}};
  if(!DOC_TYPES.includes(S.tab))S.tab='contract';
  render();setStatus('기본 양식을 고치는 중입니다. 오른쪽 문서에서 문단을 눌러 고친 뒤 "기본 양식 저장"을 누르세요.');
 }
 async function leaveTemplate(){
  if(S.templateDirty){const ok=await modal(`<h4>저장하지 않고 나갈까요?</h4><p>기본 양식에서 고친 내용이 저장되지 않았습니다.</p><div class="cs-modal-actions"><button type="button" data-m="cancel">계속 고치기</button><button type="button" class="cs-primary" data-m="ok">저장하지 않고 나가기</button></div>`);if(ok!=='ok')return;}
  S.templateMode=false;S.templateDraft=null;S.templateDirty=false;render();setStatus('계약 작성 화면으로 돌아왔습니다.');
 }
 async function saveTemplate(){
  const u=user();if(!u)throw Error('로그인 연결을 확인해주세요.');
  const fresh=await req(api().from(PACKAGES).select('id,updated_at,data').eq('document_no',TEMPLATE_NO).maybeSingle(),'기본 양식 확인');if(fresh.error)throw fresh.error;
  const action=fresh.data?'update':'create';if(!can(action))throw Error('기본 양식 '+(action==='create'?'작성':'수정')+' 권한이 없습니다.');
  if(fresh.data&&S.template?.updated_at&&String(fresh.data.updated_at)!==String(S.template.updated_at)){
   const go=await modal(`<h4>다른 곳에서 기본 양식이 바뀌었습니다</h4><p>불러온 뒤 다른 사람이 기본 양식을 저장했습니다. 지금 고친 내용으로 덮어쓸까요?</p><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-primary" data-m="ok">덮어쓰기</button></div>`);if(go!=='ok')return;}
  const base=fresh.data?(decodeData(fresh.data.data)||{}):{};
  const common={...((base.common&&typeof base.common==='object')?base.common:{}),...clone(S.templateDraft.common||{}),plan_page_breaks:clone(S.templateDraft.plan_page_breaks||{})};delete common.contract_id;
  const data={...base,schema:TEMPLATE_SCHEMA,editor_version:446,common,documents:docMaps(S.templateDraft.documents),styles:docMaps(S.templateDraft.styles),saved_by:u.id};
  delete data.linked_contract_id;delete data.linked_contract_no;delete data.deleted;
  const payload={document_no:TEMPLATE_NO,package_name:'계약 기본 양식',client_name:'주식회사 드림포이엔',contract_date:null,start_date:null,end_date:null,status:'draft',data:encodeData(data),updated_at:new Date().toISOString()};
  const q=fresh.data?api().from(PACKAGES).update(payload).eq('id',fresh.data.id).eq('updated_at',fresh.data.updated_at):api().from(PACKAGES).insert({...payload,id:uuid(),created_by:u.id});
  const r=await req(q.select('id,updated_at').maybeSingle(),'기본 양식 저장');
  if(r.error)throw Error('기본 양식을 저장하지 못했습니다.\n'+(r.error.message||''));if(!r.data)throw Error('다른 곳에서 기본 양식이 바뀌었습니다. 다시 열어 확인해주세요.');
  await loadTemplate(true);S.templateDirty=false;setStatus('기본 양식을 저장했습니다. 앞으로 새로 만드는 계약에 적용됩니다. 기존 계약작성 화면의 기본 양식과 같은 자료입니다.','ok');
 }
 function fileName(type,ext){
  const t={contract:'표준계약서',plan:'과업수행계획서',notice:'체결사실통보서',set:'계약문서3종'}[type];
  const n=(clean(S.data.client_name)||'업체명 미입력').replace(/[\\/:*?"<>|\u0000-\u001f&#']/g,'').replace(/[. ]+$/,'').slice(0,80)||'업체명 미입력';
  return t+'_'+n+'.'+ext;
 }
 function download(blob,name){const a=doc.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;doc.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1500);}

 /* ---------- 미리보기 문서 ---------- */
 const k=(key,value,ph)=>`<span class="cs-v" data-k="${key}">${clean(value)?esc(value):`<i class="cs-ph">${esc(ph||'　')}</i>`}</span>`;
 function dateKo(v){const m=clean(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[1]}년 ${m[2]}월 ${m[3]}일`:'';}
 function monthsBetween(a,b){const x=clean(a).split('-').map(Number),y=clean(b).split('-').map(Number);if(x.length<3||y.length<3||!x[0]||!y[0])return '';return String(Math.max(0,(y[0]-x[0])*12+y[1]-x[1]));}
 function koreanAmount(v){let s=digits(v);if(!s)return '';if(/^0+$/.test(s))return '영';const d='영일이삼사오육칠팔구',a=['','십','백','천'],b=['','만','억','조'];let out='',g=0;while(s){const part=s.slice(-4);s=s.slice(0,-4);let t='';for(let i=0;i<part.length;i++){const n=+part[i],p=part.length-1-i;if(n)t+=(n===1&&p?'':d[n])+a[p];}if(t)out=t+(b[g]||'')+out;g++;}return out;}

 function docContract(){
  const d=S.data,s=siteOf(d),addr=clean(d.client_address).split(/\n/),mr=d.contract_management_required;
  const box=v=>mr===v?'√':'&nbsp;&nbsp;';
  const amount=digits(d.contract_amount);
  return `<article class="cs-paper cs-docform">
  <p class="cs-law">■ 환경분야 시험ㆍ검사 등에 관한 법률 시행규칙 [별지 제19호의3서식] &lt;신설 2020. 9. 29.&gt;</p>
  <h2 class="cs-title">측정대행표준계약서</h2>
  <table class="cs-t cs-t-head"><colgroup><col style="width:26%"><col style="width:14%"><col style="width:20%"><col style="width:20%"><col style="width:20%"></colgroup>
   <tr><td class="cs-shade">측정대행계약관리 대상여부</td><td class="cs-shade cs-c" data-k="contract_management_required">여[${box('yes')}] 부[${box('no')}]</td><td class="cs-shade cs-vtop">접수번호 ${k('receipt_no',d.receipt_no,'')}</td><td class="cs-shade cs-vtop">접수일 ${k('receipt_date',dotted(d.receipt_date),'')}</td><td class="cs-shade cs-vtop">처리기간: 10일</td></tr>
   <tr><td class="cs-shade">측정대행계약관리기관명</td><td colspan="4" class="cs-shade">${k('management_agency',d.management_agency,'')}</td></tr>
  </table>
  <table class="cs-t"><colgroup><col style="width:50%"><col style="width:50%"></colgroup>
   <tr><td class="cs-party"><b>측정대행 의뢰기관</b><ol>
    <li>상호: ${k('client_name',d.client_name,'(상호)')}</li>
    <li>사업장 주소: ${k('client_address',addr.join(' '),'(주소)')}</li>
    <li>대표자 성명: ${k('client_representative',d.client_representative,'(대표자)')}</li>
    <li>사업자등록번호: ${k('client_biz_no',d.client_biz_no,'(사업자번호)')}</li>
    <li>전화번호(또는 휴대전화번호):<br>${k('client_phone',d.client_phone,'')}</li></ol></td>
   <td class="cs-party"><b>측정대행업자</b><ol>
    <li>상호: 주식회사 드림포이엔</li><li>사업장 주소: 경기도 안양시 만안구 덕천로 152번길 25, B동 2005호</li><li>대표자 성명: 하준명</li><li>사업자등록번호: 529-88-02491</li><li>전화번호(또는 휴대전화번호):<br>031-420-2156 ~ 8</li></ol></td></tr>
  </table>
  <table class="cs-t cs-rows"><colgroup><col style="width:50%"><col style="width:50%"></colgroup>
   <tr><td colspan="2">용 역 명: ${k('service_name',d.service_name,'')}</td></tr>
   <tr><td>계약일자: ${k('contract_date',dateKo(d.contract_date),'')}</td><td>완수기간: 착수일로부터 ${k('end_date',monthsBetween(d.start_date,d.end_date),'')} 개월</td></tr>
   <tr><td>착수일자: ${k('start_date',dateKo(d.start_date),'')}</td><td>완수일자: ${k('end_date',dateKo(d.end_date),'')}</td></tr>
   <tr><td colspan="2">측정대상 사업장 소재지: ${k('site_address',s.address,'')}</td></tr>
   <tr><td colspan="2">계약금액 : 금 ${k('contract_amount',amount?koreanAmount(amount)+'원정':'','　　　　원정')} (\\ ${k('contract_amount',comma(amount),'')}) *VAT ${k('vat_mode',d.vat_mode,'')} [${k('fee_basis',d.fee_basis,'')} 기준]</td></tr>
   <tr><td colspan="2">계약보증금 : ${k('contract_guarantee',d.contract_guarantee,'')}</td></tr>
   <tr><td colspan="2">선　　금 : ${k('advance_payment',d.advance_payment,'')}</td></tr>
   <tr><td colspan="2">지체상금률: ${k('penalty_rate',d.penalty_rate,'')}</td></tr>
  </table>
  <p class="cs-text">"측정대행 의뢰기관"과 "측정대행업자"는 합의에 따라 위와 같이 측정대행계약을 체결하고, 신의에 따라 성실히 계약상의 의무를 이행할 것을 확인하며, 이 계약의 증거로서 계약서를 2통 작성하여 각 1통씩 보관한다.</p>
  <div class="cs-attach"><span>첨부문서 :</span><div>1. 다음 각 목의 내용이 포함된 과업계획서<br>　가. 측정대행업무의 대상 및 범위<br>　나. 측정대행계약 시 준수사항<br>2. 그 밖에 계약의 내용을 확인할 수 있는 서류 (산출내역서 등 가격결정과 관련된 서류는 제외한다)</div></div>
  <p class="cs-date">${k('signing_date',dateKo(d.signing_date||d.contract_date),'　　년　　월　　일')}</p>
  <table class="cs-sign"><tr><td><b>측정대행 의뢰기관</b> ${k('client_name',d.client_name,'')}</td><td><b>측정대행업자</b> 주식회사 드림포이엔</td></tr>
   <tr><td>사업장 주소 ${k('client_address',addr.join(' '),'')}</td><td>사업장 주소 경기도 안양시 만안구 덕천로 152번길 25, B동 2005호</td></tr>
   <tr><td>대표자 성명 ${k('client_representative',d.client_representative,'')} <small>(서명 또는 인)</small></td><td>대표자 성명 하 준 명 <small>(서명 또는 인)</small></td></tr></table>
  <p class="cs-foot">210mm×297mm[백상지 80g/㎡]</p>
 </article>`;
 }

 function markValues(html,pairs){
  // 미리보기에서 입력값이 들어간 자리를 표시한다(문장 안의 값).
  let out=esc(html);
  for(const [key,value] of pairs){const v=clean(value);if(v.length<2)continue;const e=esc(v);out=out.split(e).join(`<span class="cs-v" data-k="${key}">${e}</span>`);}
  return out;
 }
 function docPlan(){
  const P=paragraphs('plan'),d=S.data,s=siteOf(d);
  const pairs=[['client_name',d.client_name],['site_address',s.address],['service_name',d.service_name],['team_text',d.team_text],['plan_payment_terms',d.plan_payment_terms],['contract_amount',comma(d.contract_amount)],['fee_basis',d.fee_basis]];
  const facilities=modelCommon(d,'plan').facilities;
  const facTable=`<table class="cs-t cs-grid"><thead><tr>${FAC_COLS.map(([,l])=>`<th>${l}</th>`).join('')}</tr></thead><tbody>${facilities.map((f,i)=>`<tr data-k="facilities" data-row="${i}">${FAC_COLS.map(([key])=>`<td>${esc(f[key]||'')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const equip=[];for(let i=66;i<=101;i+=5)equip.push([P[i],P[i+1],P[i+2],P[i+3],P[i+4]||'']);
  const equipTable=`<table class="cs-t cs-grid"><thead><tr><th>구분</th><th>장비명</th><th>제조사</th><th>모델명</th><th>비고</th></tr></thead><tbody>${equip.map(r=>`<tr>${r.map(c=>`<td>${esc(c||'')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const body=[];
  for(let i=30;i<=200;i++){
   if(P[i]===undefined)continue;
   if(i===45){body.push(facTable);continue;}if(i>=46&&i<=56)continue;
   if(i===60){body.push(equipTable);continue;}if(i>=61&&i<=105)continue;
   const t=P[i];if(!clean(t))continue;
   const head=/^\s*(Ⅰ|Ⅱ|Ⅲ)\./.test(t)?'cs-h1':/^\s*(\d+\.\s|제\d+조)/.test(t)?'cs-h2':'';
   body.push(`<p class="cs-pp ${head}">${markValues(t,pairs)}</p>`);
  }
  return `<article class="cs-paper cs-cover"><div class="cs-cover-in"><h2>${esc(P[5]||'과 업 수 행 계 획 서')}</h2><p class="cs-cover-sub">${markValues(P[6]||'',pairs)}</p><p class="cs-cover-date"><span class="cs-v" data-k="plan_year_month">${esc(P[16]||'')}</span></p><p class="cs-cover-co">(주) 드림포이엔</p></div></article>
  <article class="cs-paper cs-flow">${body.join('')}</article>`;
 }
 function docNotice(){
  const d=S.data,s=siteOf(d),sign=clean(d.signing_date||d.contract_date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const rec=clean(d.notice_recipient);
  return `<article class="cs-paper cs-docform">
  <p class="cs-law">■환경분야 시험 · 검사 등에 관한 법률 시행규칙 [별지 제19호의2서식] <span class="cs-r">&lt;개정 2020. 9. 29&gt;</span></p>
  <h2 class="cs-title cs-title-sm">측정대행계약 체결사실 통보서</h2>
  <table class="cs-t"><colgroup><col style="width:10%"><col style="width:45%"><col style="width:45%"></colgroup>
   <tr><td rowspan="3" class="cs-c cs-shade">측정<br>대행<br>업자</td><td><small>상호(사업장 명칭)</small><div class="cs-c">드림포이엔</div></td><td><small>측정대행업 등록번호</small><div class="cs-c">대기(제 20호)</div></td></tr>
   <tr><td><small>대표자 성명</small><div class="cs-c">하준명</div></td><td><small>생년월일</small><div class="cs-c">&nbsp;</div></td></tr>
   <tr><td colspan="2"><small>사업장 주소</small><div>경기 안양시 만안구 덕천로152번길 25 (안양동) 비동 2005호</div><div class="cs-rt">(전화번호: 031-420-2156 )</div></td></tr>
  </table>
  <table class="cs-t cs-grid cs-notice"><colgroup><col style="width:7%"><col style="width:5%"><col style="width:14%"><col style="width:18%"><col style="width:10%"><col style="width:13%"><col style="width:12.5%"><col style="width:12.5%"><col style="width:8%"></colgroup>
   <tr><th rowspan="3" class="cs-shade">측정<br>대행</th><th rowspan="2">번호</th><th rowspan="2">측정대행<br>의뢰기관 명칭</th><th rowspan="2">측정대행 의뢰기관<br>사업장 소재지</th><th rowspan="2">측정항목<br>및 주기</th><th rowspan="2">측정항목별<br>분석수수료<br>단가</th><th colspan="2">측정대행기간</th><th rowspan="2">비고</th></tr>
   <tr><th>개시일</th><th>종료(예정)일</th></tr>
   <tr><td>${k('notice_sequence',d.notice_sequence,'1')}</td><td>${k('client_name',d.client_name,'')}</td><td>${k('site_address',s.address,'')}</td><td>${k('notice_items_cycle',d.notice_items_cycle,'')}</td><td>${k('notice_analysis_fee',d.notice_analysis_fee,'')}</td><td class="cs-nw">${k('start_date',d.start_date,'')}</td><td class="cs-nw">${k('end_date',d.end_date,'')}</td><td>${k('notice_remark',d.notice_remark,'')}</td></tr>
  </table>
  <p class="cs-text">「환경분야 시험ㆍ검사 등에 관한 법률」 제16조제5항 및 같은 법 시행규칙 제15조의2에 따라 측정대행에 관한 계약을 체결한 사실을 통보합니다.</p>
  <p class="cs-date"><span class="cs-v" data-k="signing_date">${sign?`${sign[1]}년 ${sign[2]}월 ${sign[3]}일`:'　　년　　월　　일'}</span></p>
  <p class="cs-rt">통보인　　하준명　　<small>(서명 또는 인)</small></p>
  <p class="cs-recipient">${rec?k('notice_recipient',rec,''):'시 · 도지사<br>대도시 시장'} <small>귀하</small></p>
  <table class="cs-t"><tr><td class="cs-shade cs-c" style="width:14%">첨부서류</td><td>표준계약서에 따라 작성한 측정대행계약서 등 측정대행에 관한 계약 사실을 증명할 수 있는 서류 1부</td></tr></table>
 </article>`;
 }

 /* ---------- 계약체결 현황 ---------- */
 function monthRange(ym){const [y,m]=ym.split('-').map(Number);const last=new Date(y,m,0).getDate();return {y,m,from:`${y}-${pad(m)}-01`,to:`${y}-${pad(m)}-${pad(last)}`,last};}
 function ledgerRows(){
  const r=monthRange(S.ledgerMonth);
  return (S.contracts||[]).filter(c=>c.contract_date&&c.contract_date>=r.from&&c.contract_date<=r.to&&!/해지|취소|삭제/.test(c.source_status||''))
   .sort((a,b)=>(a.contract_date+(a.contract_no||'')).localeCompare(b.contract_date+(b.contract_no||'')));
 }
 const period=c=>(clean(c.start_date).replace(/-/g,'.')||'')+' ~ '+(clean(c.end_date).replace(/-/g,'.')||'');
 const ledgerTitle=()=>{const r=monthRange(S.ledgerMonth);return `측정대행업자 계약체결 현황(${r.y}.${pad(r.m)}.01~${r.y}.${pad(r.m)}.${pad(r.last)})`;};
 function ledgerData(){
  return ledgerRows().filter(c=>!S.ledgerExclude.has(c.id)).map(c=>[clean(c.authority),'주식회사 드림포이엔',clean(c.field)||'대기',clean(c.grade),clean(c.target_name)||clean(c.requester_name),period(c),clean(S.ledgerNotes[c.id])]);
 }
 function docLedger(forPrint){
  if(!S.contracts)return `<article class="cs-paper cs-docform"><p class="cs-empty">계약현황을 불러오는 중입니다.</p></article>`;
  const rows=ledgerRows();
  const body=rows.length?rows.map(c=>{const off=S.ledgerExclude.has(c.id);if(forPrint&&off)return '';return `<tr class="${off?'cs-off':''}">${forPrint?'':`<td class="cs-pick-col"><input type="checkbox" data-ledger-on="${esc(c.id)}" ${off?'':'checked'} aria-label="보고서에 포함"></td>`}<td>${esc(c.authority||'')}</td><td>주식회사 드림포이엔</td><td>${esc(c.field||'대기')}</td><td>${esc(c.grade||'')}</td><td class="cs-l">${esc(c.target_name||c.requester_name||'')}</td><td>${esc(period(c))}</td><td>${forPrint?esc(S.ledgerNotes[c.id]||''):`<input class="cs-note" data-ledger-note="${esc(c.id)}" value="${esc(S.ledgerNotes[c.id]||'')}" aria-label="비고">`}</td></tr>`;}).join(''):`<tr><td colspan="${forPrint?7:8}" class="cs-empty">이 달에 계약일이 있는 계약이 없습니다.</td></tr>`;
  return `<article class="cs-paper cs-docform cs-ledger"><h2 class="cs-ledger-title">${esc(ledgerTitle())}</h2>
  <table class="cs-t cs-grid"><colgroup>${forPrint?'':'<col style="width:5%">'}<col style="width:9%"><col style="width:${forPrint?19:18}%"><col style="width:6%"><col style="width:6%"><col style="width:${forPrint?28:26}%"><col style="width:${forPrint?24:22}%"><col style="width:8%"></colgroup>
  <thead><tr>${forPrint?'':'<th rowspan="2" class="cs-pick-col">포함</th>'}<th rowspan="2">관할기관</th><th rowspan="2">측정대행업체</th><th colspan="3">계약상대자</th><th rowspan="2">계약기간</th><th rowspan="2">비고</th></tr><tr><th>분야</th><th>종별</th><th>사업장명</th></tr></thead><tbody>${body}</tbody></table></article>`;
 }
 async function ledgerExcel(){
  if(!root.DFLoadExcelJS)throw Error('엑셀 구성요소를 불러오지 못했습니다. 새로고침해주세요.');
  const ExcelJS=await root.DFLoadExcelJS(),wb=new ExcelJS.Workbook(),r=monthRange(S.ledgerMonth),ws=wb.addWorksheet(r.m+'월',{pageSetup:{paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true}});
  ws.columns=[8,17.5,4.75,4.75,31.125,31.875,8].map(width=>({width}));
  const thin={style:'thin'},border={top:thin,left:thin,bottom:thin,right:thin},font={name:'맑은 고딕',size:10};
  ws.mergeCells('A1:G1');Object.assign(ws.getCell('A1'),{value:ledgerTitle(),font:{name:'굴림',size:16,bold:true},alignment:{horizontal:'left',vertical:'top'}});ws.getRow(1).height=20.25;ws.getRow(2).height=20.25;
  const head=[['A3','A4','관할기관'],['B3','B4','측정대행업체'],['C3','E3','계약상대자'],['F3','F4','계약기간'],['G3','G4','비고']];
  for(const [a,b,v] of head){ws.mergeCells(a+':'+b);ws.getCell(a).value=v;}
  ws.getCell('C4').value='분야';ws.getCell('D4').value='종별';ws.getCell('E4').value='사업장명';
  for(let row=3;row<=4;row++)for(let col=1;col<=7;col++){const c=ws.getRow(row).getCell(col);c.font={...font,bold:true};c.alignment={horizontal:'center',vertical:'middle',wrapText:true};c.border=border;c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFE699'}};}
  const rows=ledgerData();
  rows.forEach((values,i)=>{const row=ws.getRow(5+i);values.forEach((v,j)=>{const c=row.getCell(j+1);c.value=j===3&&/^\d+$/.test(v)?Number(v):v;c.font=font;c.border=border;c.alignment={horizontal:j===4?'left':'center',vertical:'middle',wrapText:true};});row.height=20;});
  const buf=await wb.xlsx.writeBuffer();
  return new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 }

 /* ---------- 화면 ---------- */
 let host=null;
 const $=sel=>host?.querySelector(sel);
 const $$=sel=>host?Array.from(host.querySelectorAll(sel)):[];
 const field=(key,label,opts={})=>{
  const v=S.data[key]??'',id='cs-f-'+key,type=opts.type||'text';
  const input=opts.options?`<select id="${id}" data-f="${key}">${opts.options.map(([val,lab])=>`<option value="${esc(val)}" ${String(v)===val?'selected':''}>${esc(lab)}</option>`).join('')}</select>`
   :opts.area?`<textarea id="${id}" data-f="${key}" rows="${opts.rows||2}" placeholder="${esc(opts.ph||'')}">${esc(v)}</textarea>`
   :`<input id="${id}" data-f="${key}" type="${type}" value="${esc(v)}" placeholder="${esc(opts.ph||'')}" ${opts.inputmode?`inputmode="${opts.inputmode}"`:''} autocomplete="off">`;
  return `<label class="cs-field ${opts.wide?'cs-wide':''}" for="${id}"><span>${esc(label)}</span>${input}${opts.hint?`<em class="cs-hint" data-hint="${key}">${esc(opts.hint)}</em>`:''}</label>`;
 };
 function companyChip(){
  const c=S.company;
  if(!c)return `<div class="cs-link cs-link-none"><strong>업체현황 연결 안 됨</strong><span>업체를 검색해서 고르면 이 계약이 그 업체에 고정 연결됩니다. 고르지 않으면 반영할 때 한 번 더 확인합니다.</span></div>`;
  return `<div class="cs-link cs-link-on"><strong>${esc(c.name)}</strong><span>${esc(c.biz_no||'사업자번호 없음')} · ${esc(c.address||'')}</span><button type="button" class="cs-ghost" data-act="unlink">연결 해제</button></div>`;
 }
 function facilityRowsHtml(){
  return (S.data.facilities||[]).map((f,i)=>`<tr>${FAC_COLS.map(([key,l])=>`<td><input data-fac="${i}" data-col="${key}" value="${esc(f[key]||'')}" aria-label="${l} ${i+1}행" ${key==='quantity'?'inputmode="numeric"':''}></td>`).join('')}<td class="cs-rowtools"><button type="button" data-fac-up="${i}" aria-label="${i+1}행 위로" ${i===0?'disabled':''}>↑</button><button type="button" data-fac-del="${i}" aria-label="${i+1}행 삭제">삭제</button></td></tr>`).join('');
 }
 /* v120.73: 왼쪽 입력칸을 탭마다 나눠 보여 준다. 값은 모두 같은 S.data 에 들어가므로 탭을 옮겨도 그대로 남는다. */
 function guideHtml(){
  const c=S.contract,from=S.copiedFrom;
  if(c)return `<div class="cs-guide cs-guide-edit"><strong>반영한 계약 ${esc(c.contract_no||'')} 고치는 중</strong><span>다시 반영하면 <b>이 계약의 내용이 바뀝니다.</b> 계약번호도 여기서 바꿀 수 있습니다. 다른 계약을 새로 만들려면 위의 "새 계약"이나 "기존 계약 불러오기"를 누르세요.</span></div>`;
  if(from)return `<div class="cs-guide cs-guide-new"><strong>새 계약 작성 중</strong><span>기존 계약 <b>${esc(from.contract_no||'')}</b>의 내용을 복사해 왔습니다. 반영하면 <b>새 계약으로 따로 저장</b>되고, 기존 계약은 바뀌지 않고 그대로 남습니다. <b>계약번호는 비워 두었으니 새 번호를 넣어 주세요.</b></span></div>`;
  return `<div class="cs-guide cs-guide-new"><strong>새 계약 작성 중</strong><span>반영하면 계약현황에 <b>새 계약</b>으로 저장됩니다.</span></div>`;
 }
 const nextHtml=(id,label)=>`<div class="cs-next"><button type="button" class="cs-primary" data-tab="${id}">다음 · ${label}</button></div>`;
 function formHtml(){
  const d=S.data;
  if(S.tab==='plan')return `${guideHtml()}
  <section class="cs-sec"><h3>측정시설</h3>
   <p class="cs-note-line">과업수행계획서의 측정시설 표가 됩니다. 행 수는 제한 없이 늘릴 수 있습니다.</p>
   <div class="cs-table-wrap"><table class="cs-fac"><thead><tr>${FAC_COLS.map(([,l])=>`<th>${l}</th>`).join('')}<th></th></tr></thead><tbody id="cs-fac-body">${facilityRowsHtml()}</tbody></table></div>
   <div class="cs-row-actions"><button type="button" data-act="fac-add">행 추가</button><button type="button" data-act="fac-load">업체현황 시설 불러오기</button></div>
  </section>
  <section class="cs-sec"><h3>과업수행계획서 항목</h3>
   <div class="cs-grid2">
    ${field('plan_year_month','표지 작성연월',{type:'month'})}
    ${field('team_text','측정 인원')}
    ${field('plan_payment_terms','수수료 청구 시점',{wide:true})}
   </div>
  </section>${nextHtml('notice','체결사실통보서')}`;
  if(S.tab==='notice')return `${guideHtml()}
  <section class="cs-sec"><h3>체결사실통보서 항목</h3>
   <div class="cs-grid2">
    ${field('notice_sequence','번호')}
    ${field('notice_items_cycle','측정항목 및 주기')}
    ${field('notice_analysis_fee','분석수수료 단가')}
    ${field('notice_remark','비고')}
    ${field('notice_recipient','수신 (비우면 "시·도지사 / 대도시 시장")',{wide:true})}
   </div>
  </section>
${nextHtml('ledger','계약체결 현황')}`;
  return `${guideHtml()}
  <section class="cs-sec"><h3>측정 사업장</h3>
   <div class="cs-search"><input id="cs-company-q" type="search" placeholder="업체명·사업자번호·주소로 업체현황 검색" autocomplete="off" aria-label="업체 검색"><div id="cs-company-list" class="cs-dropdown" hidden></div></div>
   <div id="cs-company-chip">${companyChip()}</div>
   <div class="cs-grid2">
    ${field('client_name','상호(의뢰기관)',{wide:true,ph:'주식회사 ○○'})}
    ${field('client_address','사업장 주소',{wide:true,area:true,rows:2,ph:'줄을 바꾸면 계약서에서도 두 줄로 나뉩니다'})}
    ${field('client_representative','대표자')}
    ${field('client_biz_no','사업자등록번호',{ph:'000-00-00000'})}
    ${field('client_phone','전화번호')}
   </div>
   <label class="cs-check"><input type="checkbox" data-f="site_different" ${d.site_different?'checked':''}> 측정대상 사업장이 의뢰기관과 다릅니다</label>
   <div class="cs-grid2" id="cs-site" ${d.site_different?'':'hidden'}>
    ${field('site_name','측정대상 사업장명',{wide:true})}
    ${field('site_address','측정대상 사업장 소재지',{wide:true})}
    ${field('site_biz_no','측정대상 사업자번호')}
   </div>
  </section>
  <section class="cs-sec"><h3>계약 조건</h3>
   <div class="cs-grid2">
    ${field('contract_no','계약번호',{wide:true,ph:S.copiedFrom&&!S.contract?'새 계약번호 (기존 '+(S.copiedFrom.contract_no||'')+' 와 달라야 합니다)':'측정인 계약번호',hint:'비워 두면 임시 번호가 붙고, 나중에 바꿀 수 있습니다. 이미 있는 번호로는 저장되지 않습니다.'})}
    ${field('service_name','용역명',{wide:true})}
    ${field('contract_date','계약일',{type:'date'})}
    ${field('signing_date','문서 작성일',{type:'date'})}
    ${field('start_date','착수일',{type:'date'})}
    ${field('end_date','완수일',{type:'date',hint:''})}
    ${field('contract_amount','계약금액(원)',{inputmode:'numeric',ph:'예: 300000',hint:''})}
    ${field('fee_basis','금액 기준',{ph:'반기 측정'})}
    ${field('vat_mode','부가세',{options:[['별도','별도'],['포함','포함']]})}
   </div>
  </section>
  <details class="cs-sec cs-fold" ${['contract_management_required','management_agency','receipt_no','receipt_date','contract_guarantee','advance_payment','penalty_rate'].some(k=>clean(d[k]))?'open':''}><summary><h3>표준계약서 추가 항목</h3><span>계약관리 대상여부 · 접수번호 · 보증금 · 선금 · 지체상금률 (필요할 때만)</span></summary>
   <div class="cs-grid2">
    ${field('contract_management_required','계약관리 대상여부',{options:[['','표시 안 함'],['yes','여'],['no','부']]})}
    ${field('management_agency','계약관리기관명')}
    ${field('receipt_no','접수번호')}
    ${field('receipt_date','접수일',{type:'date'})}
    ${field('contract_guarantee','계약보증금')}
    ${field('advance_payment','선금')}
    ${field('penalty_rate','지체상금률')}
   </div>
  </details>${nextHtml('plan','과업수행계획서')}`;
 }
 function ledgerFormHtml(){
  return `${guideHtml()}
  <section class="cs-sec"><h3>이 계약이 표에 들어갈 때 쓰는 값</h3>
   <div class="cs-grid2">
    ${field('authority','관할기관',{ph:'안양'})}
    ${field('field','분야',{ph:'대기'})}
    ${field('grade','종별',{options:[['','미지정'],['1','1종'],['2','2종'],['3','3종'],['4','4종'],['5','5종']]})}
   </div>
   <div class="cs-finish"><strong>문서를 다 확인했으면</strong><span>아래 오른쪽의 <b>${S.contract?'고친 내용 다시 반영':'새 계약으로 반영'}</b>을 누르세요. 반영한 계약은 오른쪽 표에 자동으로 들어갑니다.</span></div>
  </section>
  <section class="cs-sec"><h3>체결 현황 기간</h3>
   <div class="cs-grid2">${`<label class="cs-field" for="cs-ledger-month"><span>대상 월</span><input id="cs-ledger-month" type="month" value="${esc(S.ledgerMonth)}"></label>`}</div>
   <p class="cs-note-line">계약현황에 <b>반영한 계약 가운데 계약일이 이 달인 것</b>이 자동으로 모입니다. 따로 넣는 버튼은 없습니다. 보고서에서 뺄 계약은 체크를 해제하고, 비고는 표에 바로 적으면 됩니다.</p>
   <p class="cs-note-line">엑셀 파일은 아래 오른쪽의 <b>엑셀 받기</b>로 받습니다.</p>
   <div class="cs-row-actions"><button type="button" data-act="ledger-reload">계약현황 다시 불러오기</button></div>
  </section>`;
 }
 function shellHtml(){
  return `<div class="cs-shell" role="region" aria-labelledby="cs-title">
  <header class="cs-top"><div class="cs-brand"><h1 id="cs-title">계약작성</h1><span class="cs-badge" id="cs-badge"></span></div>
   <div class="cs-current" id="cs-current"></div>
   <div class="cs-top-actions" id="cs-top-actions"></div></header>
  <nav class="cs-tabs" role="tablist">${TABS.map(([id,l])=>`<button type="button" role="tab" data-tab="${id}" aria-selected="${S.tab===id}">${l}</button>`).join('')}<span class="cs-tabs-fill"></span><button type="button" class="cs-direct-btn" data-act="direct" id="cs-direct-btn">문서에서 직접 고치기</button></nav>
  <div class="cs-pane-switch"><button type="button" data-pane="form" aria-pressed="true">입력</button><button type="button" data-pane="preview" aria-pressed="false">미리보기</button></div>
  <div class="cs-body" data-pane-active="form"><div class="cs-form" id="cs-form"></div><div class="cs-desk" id="cs-desk"><div class="cs-template-tips" id="cs-tips" hidden></div><div class="cs-desk-in" id="cs-preview"></div></div></div>
  <footer class="cs-bar"><span class="cs-status" id="cs-status" role="status" aria-live="polite"></span><div class="cs-bar-actions" id="cs-bar"></div></footer>
  <div class="cs-modal-host" id="cs-modal"></div></div>`;
 }
 function topActionsHtml(){
  if(S.templateMode)return `<button type="button" data-act="template-leave">기본 양식 나가기</button>`;
  return `<button type="button" data-act="open-contract">기존 계약 불러오기</button><button type="button" data-act="new">새 계약</button><button type="button" data-act="template">기본 양식 설정</button><button type="button" class="cs-close" data-act="close" aria-label="계약작성 닫기">닫기</button>`;
 }
 function templateFormHtml(){
  return `<section class="cs-sec"><h3>기본 양식 설정</h3>
   <p class="cs-note-line" style="margin:0 0 10px">오른쪽 문서에서 고칠 문단을 눌러 문구를 바꾸세요. 글꼴·크기·줄바꿈도 오른쪽 도구로 바꿀 수 있습니다.</p>
   <ul class="cs-tips"><li>여기서 고친 문구(예: 대금 지급 지연 시 지연손해금 조항)는 <b>앞으로 새로 만드는 계약</b>에 기본으로 들어갑니다.</li><li>이미 만든 계약에는 바뀌지 않습니다.</li><li>기존 계약작성 화면의 "기본 양식"과 같은 자료라, 어느 화면에서 고쳐도 같이 바뀝니다.</li><li>업체명·날짜·금액처럼 계약마다 입력하는 칸은 계약 작성 화면에서 채워집니다.</li></ul>
  </section>`;
 }
 const reflectLabel=()=>S.contract?(S.overwrite?'이 계약에 덮어쓰기':'고친 내용 다시 반영'):'새 계약으로 반영';
 function barHtml(){
  if(S.templateMode)return `<button type="button" data-act="template-leave">나가기</button><button type="button" class="cs-primary" data-act="template-save">기본 양식 저장</button>`;
  if(S.tab==='ledger')return `<button type="button" data-act="print">인쇄·PDF</button><button type="button" class="cs-primary" data-act="ledger-excel">엑셀 받기</button><button type="button" class="cs-seal" data-act="reflect">${reflectLabel()}</button>`;
  return `<button type="button" data-act="print">인쇄·PDF</button><button type="button" data-act="hwp">한글 받기</button><button type="button" data-act="hwp-set">한글 3종 받기</button><button type="button" class="cs-seal" data-act="reflect">${reflectLabel()}</button>`;
 }
 function currentHtml(){
  const c=S.contract;
  if(!c)return S.copiedFrom?`<span class="cs-cur-new">새 계약 작성 중 · ${esc(S.copiedFrom.contract_no)} 내용 불러옴</span>`:`<span class="cs-cur-new">새 계약 작성 중</span>`;
  if(S.overwrite)return `<span class="cs-cur-edit" title="반영하면 이 계약이 바뀝니다. 새 계약은 생기지 않습니다.">기존 계약 고치는 중</span><span class="cs-cur-no">${esc(c.contract_no||'')}</span><span class="cs-cur-name">${esc(c.target_name||c.requester_name||'')}</span>`;
  return `<span class="cs-stamp" title="계약현황에 반영된 계약">반영</span><span class="cs-cur-no">${esc(c.contract_no||'')}</span><span class="cs-cur-name">${esc(c.target_name||c.requester_name||'')}</span>`;
 }
 function render(){
  if(!host)return;
  host.classList.toggle('cs-template-mode',S.templateMode);
  $$('.cs-tabs [data-tab]').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.tab===S.tab));b.hidden=S.templateMode&&b.dataset.tab==='ledger';});
  $('#cs-form').innerHTML=S.templateMode?templateFormHtml():S.tab==='ledger'?ledgerFormHtml():formHtml();
  $$('#cs-form [data-for]').forEach(s=>s.classList.toggle('cs-dim',s.dataset.for!==S.tab));
  $('#cs-bar').innerHTML=barHtml();$('#cs-current').innerHTML=S.templateMode?'<span class="cs-cur-new">새 계약에 쓸 기본 양식</span>':currentHtml();$('#cs-top-actions').innerHTML=topActionsHtml();
  $('#cs-badge').textContent=S.templateMode?'기본 양식 설정 중':'';
  const db=$('#cs-direct-btn');db.hidden=S.templateMode||!DOC_TYPES.includes(S.tab);db.textContent=S.direct?'입력 화면으로':'문서에서 직접 고치기';db.setAttribute('aria-pressed',String(S.direct));
  $('.cs-body').classList.toggle('cs-direct-mode',(S.direct||S.templateMode)&&DOC_TYPES.includes(S.tab));
  const tips=$('#cs-tips');if(tips){tips.hidden=!S.templateMode;tips.innerHTML=S.templateMode?templateFormHtml():'';}
  updateHints();
  if(DOC_TYPES.includes(S.tab)&&root.DF_CONTRACT_FORM_EDITOR?.mount)mountEditor().catch(e=>setStatus('원본 서식을 불러오지 못했습니다: '+(e?.message||e),'bad'));
  else{destroyEditor();renderPreview();}
 }
 function renderPreview(){
  if(!host)return;let html='';
  try{html=S.tab==='contract'?docContract():S.tab==='plan'?docPlan():S.tab==='notice'?docNotice():docLedger(false);}
  catch(e){html=`<article class="cs-paper"><p class="cs-empty">미리보기를 만들지 못했습니다: ${esc(e.message)}</p></article>`;}
  $('#cs-preview').innerHTML=html;applyFocus();fitPaper();
 }
 function fitPaper(){const desk=$('#cs-desk'),inner=$('#cs-preview');if(!desk||!inner)return;if((S.direct||S.templateMode)&&DOC_TYPES.includes(S.tab)){inner.style.zoom='1';return;}const w=desk.clientWidth-48,natural=DOC_TYPES.includes(S.tab)&&S.editor?812:794;inner.style.zoom=String(Math.min(1,Math.max(.4,w/natural)));}
 function applyFocus(){
  $$('#cs-preview .cs-on').forEach(e=>e.classList.remove('cs-on'));
  if(!S.focus)return;const hits=$$(`#cs-preview [data-k="${S.focus}"]`);hits.forEach(e=>e.classList.add('cs-on'));
  if(hits[0]){const desk=$('#cs-desk'),r=hits[0].getBoundingClientRect(),dr=desk.getBoundingClientRect();if(r.top<dr.top+40||r.bottom>dr.bottom-40)hits[0].scrollIntoView({block:'center',behavior:root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
 }
 function updateHints(){
  const d=S.data,amount=$('[data-hint="contract_amount"]'),end=$('[data-hint="end_date"]');
  if(amount)amount.textContent=digits(d.contract_amount)?'금 '+koreanAmount(d.contract_amount)+'원정 ('+comma(d.contract_amount)+'원)':'';
  if(end){const m=monthsBetween(d.start_date,d.end_date);end.textContent=d.start_date&&d.end_date?(d.start_date>d.end_date?'완수일이 착수일보다 빠릅니다':'착수일로부터 '+m+'개월'):'';end.classList.toggle('cs-warn',!!(d.start_date&&d.end_date&&d.start_date>d.end_date));}
 }
 function setStatus(text,tone){const el=$('#cs-status');if(!el)return;el.textContent=text||'';el.dataset.tone=tone||'';}
 function changed(){S.dirty=true;clearTimeout(S.saveTimer);S.saveTimer=setTimeout(saveDraft,600);clearTimeout(S.previewTimer);S.previewTimer=setTimeout(()=>{updateHints();updateEditor();},150);}

 /* ---------- 임시 저장(이 브라우저) ---------- */
 function saveDraft(){try{localStorage.setItem(DRAFT_KEY,JSON.stringify({v:1,at:new Date().toISOString(),data:S.data,company:S.company,copiedFrom:S.copiedFrom||null,overwrite:!!S.overwrite,contract:S.contract?{id:S.contract.id,contract_no:S.contract.contract_no,updated_at:S.contract.updated_at,target_name:S.contract.target_name,requester_name:S.contract.requester_name}:null}));}catch(_){}}
 function readDraft(){try{const v=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');return v&&v.v===1&&v.data?v:null;}catch(_){return null;}}
 function clearDraft(){try{localStorage.removeItem(DRAFT_KEY);}catch(_){}}

 /* ---------- 데이터 불러오기 ---------- */
 async function loadCompanies(force){
  if(S.companies&&!force)return S.companies;
  S.companies=(await fetchAll('companies','id,legacy_id,name,biz_no,address,representative,phone,active','name')).filter(c=>c.active!==false);
  return S.companies;
 }
 async function loadContracts(force){
  if(S.contracts&&!force)return S.contracts;
  S.contracts=await fetchAll('contracts','id,contract_no,contract_name,field,grade,authority,requester_name,requester_address,requester_biz_no,target_name,target_address,target_biz_no,contract_date,start_date,end_date,amount,source_status,updated_at,extra_data','contract_date');
  return S.contracts;
 }
 function searchCompanies(q){
  const list=S.companies||[],n=nameKey(q),dq=digits(q);if(!clean(q))return [];
  return list.map(c=>{let score=0;const nk=nameKey(c.name);if(dq.length>=5&&digits(c.biz_no).includes(dq))score=3;else if(n&&nk.startsWith(n))score=2;else if(n&&nk.includes(n))score=1.5;else if(clean(c.address).includes(clean(q)))score=1;return {c,score};}).filter(x=>x.score).sort((a,b)=>b.score-a.score||a.c.name.localeCompare(b.c.name,'ko')).slice(0,12).map(x=>x.c);
 }
 function applyCompany(c){
  S.company={id:c.id,legacy_id:c.legacy_id||'',name:c.name||'',biz_no:c.biz_no||'',address:c.address||''};
  const d=S.data;dropStaleDocValues('client_name');
  if(d.site_different){d.site_name=c.name||'';d.site_address=c.address||'';d.site_biz_no=c.biz_no||'';}
  else{d.client_name=c.name||'';d.client_address=c.address||'';d.client_biz_no=c.biz_no||'';if(c.representative)d.client_representative=c.representative;if(c.phone)d.client_phone=c.phone;}
 }
 async function loadCompanyFacilities(){
  if(!S.company)throw Error('먼저 업체현황에서 업체를 골라주세요.');
  const r=await req(api().from('facilities').select('id,facility_name,name,prevention_facility,emission_facility,cycle,items,active').eq('company_id',S.company.id).order('id',{ascending:true}),'등록 시설 조회');
  if(r.error)throw r.error;const rows=(r.data||[]).filter(f=>f.active!==false);
  if(!rows.length)throw Error('이 업체에 등록된 시설이 없습니다. 직접 입력해주세요.');
  const items=v=>Array.isArray(v)?v.map(x=>typeof x==='string'?x:(x?.name||x?.item||'')).filter(Boolean).join(', '):clean(v);
  const next=rows.map(f=>({emission:clean(f.emission_facility)||clean(f.facility_name)||clean(f.name),prevention:clean(f.prevention_facility),cycle:clean(f.cycle),items:items(f.items),quantity:'1'}));
  // 같은 내용의 시설은 수량으로 합친다.
  const merged=[];for(const f of next){const same=merged.find(m=>FAC_COLS.slice(0,4).every(([key])=>m[key]===f[key]));if(same)same.quantity=String(Number(same.quantity||1)+1);else merged.push(f);}
  return merged;
 }
 async function packageDocumentsFor(row){
  const id=clean(row.extra_data?.contract_document_package_id);if(!id||id.startsWith('studio:'))return null;
  const r=await req(api().from(PACKAGES).select('*').eq('id',id).maybeSingle(),'계약 문서 조회');if(r.error||!r.data)return null;
  try{const n=writerCodec().normalize?writerCodec().normalize(r.data):decodeData(r.data.data);return {documents:docMaps(n?.documents),styles:docMaps(n?.styles),plan_page_breaks:clone(n?.common?.plan_page_breaks||{})};}catch(_){return null;}
 }
 async function fromContractRow(row){
  // v120.72: 반영할 때 보관용으로 바꿔 둔 글자(한글 문서의 특수 제어 글자)를 원래대로 되돌려 읽는다.
  let saved=row.extra_data?.contract_studio_v1?.data;if(saved&&typeof saved==='object'){try{saved=decodeData(saved);}catch(_){saved=null;}}
  const M=model(),base=saved&&typeof saved==='object'?normalizeData(saved):newData();
  if(!(saved&&typeof saved==='object')){const pkg=await packageDocumentsFor(row);if(pkg){base.documents=pkg.documents;base.styles=pkg.styles;base.plan_page_breaks=pkg.plan_page_breaks;}}
  const live=M.fromContract(row);
  // 계약현황에서 직접 고친 값이 있으면 그 값을 우선한다.
  for(const key of ['contract_no','client_name','client_address','client_biz_no','contract_date','start_date','end_date','service_name'])if(clean(live[key])){if(base[key]!==live[key]&&base.doc_common){if(key==='start_date'||key==='end_date')delete base.doc_common.duration_months;if(key.startsWith('client_'))for(const k of SITE_FIELDS)delete base.doc_common[k];}base[key]=live[key];}
  if(row.amount!==null&&row.amount!==undefined)base.contract_amount=String(row.amount);
  if(clean(live.client_representative))base.client_representative=live.client_representative;if(clean(live.client_phone))base.client_phone=live.client_phone;
  const siteDiff=clean(row.target_name)&&nameKey(row.target_name)!==nameKey(row.requester_name);
  base.site_different=!!siteDiff;if(siteDiff){base.site_name=clean(row.target_name);base.site_address=clean(row.target_address);base.site_biz_no=clean(row.target_biz_no);}
  base.authority=clean(row.authority)||base.authority;base.field=clean(row.field)||base.field;base.grade=clean(row.grade);
  if(!Array.isArray(base.facilities)||!base.facilities.length)base.facilities=defaults().facilities;
  return base;
 }
 async function linkedCompanyFor(row){
  const e=row.extra_data||{};let id=clean(e.site_company_id);
  if(!id){const r=await req(api().from('contract_company_links').select('company_id').eq('contract_id',row.id).maybeSingle(),'계약 연결 조회');if(!r.error&&r.data)id=clean(r.data.company_id);}
  if(!id&&clean(e.manual_company_legacy_id)){const c=(S.companies||[]).find(x=>x.legacy_id===clean(e.manual_company_legacy_id));if(c)id=c.id;}
  const c=id?(S.companies||[]).find(x=>String(x.id)===id):null;
  return c?{id:c.id,legacy_id:c.legacy_id||'',name:c.name,biz_no:c.biz_no||'',address:c.address||''}:null;
 }

 /* ---------- 모달 ---------- */
 function modal(html,bind){
  return new Promise(resolve=>{
   const box=$('#cs-modal');box.innerHTML=`<div class="cs-scrim"></div><div class="cs-dialog" role="dialog" aria-modal="true">${html}</div>`;
   const dialog=box.querySelector('.cs-dialog'),prev=doc.activeElement;
   const done=v=>{box.innerHTML='';doc.removeEventListener('keydown',key,true);try{prev?.focus?.();}catch(_){}resolve(v);};
   const key=e=>{if(e.key==='Escape'){e.stopPropagation();done(null);}};doc.addEventListener('keydown',key,true);
   box.querySelector('.cs-scrim').onclick=()=>done(null);
   dialog.addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b)return;if(b.dataset.m==='cancel')done(null);else if(bind?.onAction)bind.onAction(b.dataset.m,b,done);else done(b.dataset.m);});
   bind?.init?.(dialog,done);(dialog.querySelector('[autofocus]')||dialog.querySelector('button,input'))?.focus();
  });
 }
 async function pickContract(){
  setStatus('계약현황을 불러오는 중…');await loadContracts(true);setStatus('');
  const list=S.contracts.slice().sort((a,b)=>(b.contract_date||'').localeCompare(a.contract_date||''));
  const row=c=>`<button type="button" class="cs-pick" data-m="pick" data-id="${esc(c.id)}"><b>${esc(c.target_name||c.requester_name||'(업체명 없음)')}</b><span>${esc(c.contract_no||'')} · 계약일 ${esc(c.contract_date||'-')} · ${esc(period(c))}</span>${c.extra_data?.contract_studio_v1?'<i>새 화면 작성</i>':''}</button>`;
  return modal(`<h4>기존 계약 불러오기</h4><p class="cs-modal-sub">계약을 고르면 <b>그 계약을 고칠지</b>, <b>복사해서 새 계약</b>으로 만들지 물어봅니다.</p><input type="search" class="cs-modal-q" placeholder="업체명·계약번호 검색" autofocus aria-label="계약 검색"><div class="cs-pick-list">${list.slice(0,60).map(row).join('')}</div><div class="cs-modal-actions"><button type="button" data-m="cancel">닫기</button></div>`,{
   init(dialog){const q=dialog.querySelector('.cs-modal-q'),box=dialog.querySelector('.cs-pick-list');q.oninput=()=>{const n=nameKey(q.value),t=clean(q.value);box.innerHTML=list.filter(c=>!t||nameKey(c.target_name+' '+c.requester_name).includes(n)||clean(c.contract_no).includes(t)).slice(0,60).map(row).join('')||'<p class="cs-empty">찾는 계약이 없습니다.</p>';};},
   onAction(act,b,done){if(act==='pick')done(list.find(c=>String(c.id)===b.dataset.id)||null);}
  });
 }
 /* v120.87: 불러온 계약을 그대로 고칠지(덮어쓰기), 복사해서 새 계약으로 만들지 고른다. */
 function chooseLoadMode(row){
  const able=can('update');
  return modal(`<h4>이 계약을 어떻게 쓸까요?</h4><p class="cs-modal-sub">${esc(row.target_name||row.requester_name||'(업체명 없음)')} · ${esc(row.contract_no||'')} · 계약일 ${esc(row.contract_date||'-')}</p>
   <button type="button" class="cs-choice cs-choice-main" data-m="edit"${able?' autofocus':' disabled'}><b>이 계약 고치기 (덮어쓰기)</b><span>대충 적어 둔 계약을 이어서 작성합니다. 반영하면 이 계약이 바뀌고, 새 계약은 생기지 않습니다.${able?'':' 계약현황 수정 권한이 필요합니다.'}</span></button>
   <button type="button" class="cs-choice" data-m="copy"><b>복사해서 새 계약 만들기</b><span>재계약처럼 새 계약번호로 따로 저장합니다. 기존 계약은 그대로 남습니다.</span></button>
   <div class="cs-modal-actions"><button type="button" data-m="back">뒤로</button></div>`);
 }
 function confirmOverwrite(existing,d,company,contractNo){
  const was=period(existing),now=period({start_date:d.start_date,end_date:d.end_date}),wasAmount=existing.amount===null||existing.amount===undefined?'-':comma(String(existing.amount))+'원',nowAmount=(comma(d.contract_amount)||'-')+'원',wasNo=clean(existing.contract_no),wasName=clean(existing.target_name)||clean(existing.requester_name),nowName=clean(siteOf(d).name)||clean(d.client_name);
  const line=(a,b)=>a===b?esc(b):`<s>${esc(a)}</s> → ${esc(b)}`;
  return modal(`<h4>기존 계약을 덮어씁니다</h4><p>새 계약은 만들지 않고, 아래 계약의 내용을 지금 작성한 내용으로 바꿉니다. 연결된 설비·측정주기 설정은 그대로 둡니다.</p><dl class="cs-dl"><dt>업체</dt><dd>${line(wasName,nowName)}</dd><dt>연결 업체</dt><dd>${esc(company.name||'')}</dd><dt>계약번호</dt><dd>${line(wasNo,contractNo)}</dd><dt>계약기간</dt><dd>${line(was,now)}</dd><dt>계약금액</dt><dd>${line(wasAmount,nowAmount)}</dd></dl><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-seal" data-m="ok">덮어쓰기</button></div>`);
 }
 async function chooseCompanyForReflect(site){
  await loadCompanies(true);
  const biz=digits(site.biz),key=nameKey(site.name);
  let candidates=biz?S.companies.filter(c=>digits(c.biz_no)===biz):[];
  if(!candidates.length)candidates=S.companies.filter(c=>nameKey(c.name)===key&&key);
  const opt=(c,i)=>`<label class="cs-cand"><input type="radio" name="cs-cand" value="${esc(c.id)}" ${i===0?'checked':''}><b>${esc(c.name)}</b><span>${esc(c.biz_no||'사업자번호 없음')} · ${esc(c.address||'주소 없음')}</span></label>`;
  if(candidates.length){
   const title=candidates.length===1?'이 업체에 연결합니다':'같은 정보의 업체가 여러 곳 있습니다';
   const note=candidates.length===1?`측정대상 사업장 <b>${esc(site.name)}</b>을(를) 업체현황의 아래 업체에 고정 연결합니다.`:`어느 업체에 연결할지 골라주세요. 사업자번호나 이름이 같아도 다른 사업장일 수 있습니다.`;
   const picked=await modal(`<h4>${title}</h4><p>${note}</p><div class="cs-cands">${candidates.map(opt).join('')}</div><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" data-m="new">새 업체로 등록</button><button type="button" class="cs-seal" data-m="link">연결하고 반영</button></div>`,{
    onAction(act,b,done){if(act==='link'){const v=b.closest('.cs-dialog').querySelector('input[name="cs-cand"]:checked')?.value;done(v?{id:v}:null);}else done(act==='new'?{create:true}:null);}
   });
   if(!picked)return null;if(picked.id)return S.companies.find(c=>String(c.id)===picked.id)||null;
   return confirmCreate(site,true);
  }
  return confirmCreate(site,false);
 }
 async function confirmCreate(site,similar){
  const ok=await modal(`<h4>업체현황에 없는 업체입니다</h4><p>${similar?'선택하지 않은 다른 사업장으로 ':''}아래 내용으로 <b>새 업체를 등록한 뒤</b> 이 계약을 연결할까요? 등록 후에는 업체현황에서 시설과 측정주기를 추가로 입력해주세요.</p>
   <dl class="cs-dl"><dt>상호</dt><dd>${esc(site.name||'-')}</dd><dt>사업자번호</dt><dd>${esc(site.biz||'-')}</dd><dt>주소</dt><dd>${esc(site.address||'-')}</dd></dl>
   <div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-seal" data-m="create">새 업체 등록하고 반영</button></div>`);
  if(ok!=='create')return null;
  const u=user();if(!u)throw Error('로그인 연결을 확인해주세요.');
  const d=S.data,row={legacy_id:`company-web-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,name:site.name,address:site.address,biz_no:site.biz,representative:d.site_different?'':clean(d.client_representative),phone:d.site_different?'':clean(d.client_phone),grade:clean(d.grade),cycle:'',measurement_items:[],measurement_history:[],tracking:{},active:true,extra_data:{CreatedFrom:'contract_studio',CreatedAt:new Date().toISOString()}};
  const r=await req(api().from('companies').insert(row).select('id,legacy_id,name,biz_no,address,representative,phone,active').single(),'업체 등록');
  if(r.error)throw Error('새 업체를 등록하지 못했습니다. 업체현황 등록 권한을 확인하거나 업체현황에서 먼저 등록해주세요.\n'+(r.error.message||''));
  S.companies.push(r.data);return r.data;
 }

 /* ---------- 계약현황 반영 ---------- */
 async function reflect(){
  const client=api(),u=user();if(!client||!u)throw Error('로그인 연결을 확인해주세요.');
  const action=S.contract?'update':'create';if(!can(action))throw Error('계약현황 '+(action==='create'?'작성':'수정')+' 권한이 없습니다.');
  const d=S.data,site=siteOf(d),W=root.DF_CONTRACT_WORKFLOW;if(!W?.project)throw Error('계약 반영 구성요소를 불러오지 못했습니다. 새로고침해주세요.');
  if(!clean(d.client_name))throw Error('상호(의뢰기관)를 입력해주세요.');
  // 업체 연결 확인창을 띄우기 전에 날짜·금액 입력을 먼저 확인한다.
  W.project({...modelCommon(d,'contract'),contract_no:'CHECK'},{existing:null,source:null,packageId:'check',contractNo:'CHECK',today:today()});
  // 1) 연결할 업체를 확정한다.
  let company=S.company?(await loadCompanies(true)).find(c=>String(c.id)===String(S.company.id)):null;
  if(S.company&&!company)throw Error('연결했던 업체가 업체현황에서 삭제되었거나 비활성입니다. 업체를 다시 골라주세요.');
  if(!company){company=await chooseCompanyForReflect(site);if(!company){setStatus('반영을 취소했습니다.');return;}}
  // 2) 기존 계약 최신 상태 확인
  let existing=null;
  if(S.contract){const r=await req(client.from('contracts').select('*').eq('id',S.contract.id).maybeSingle(),'계약 조회');if(r.error)throw r.error;existing=r.data;if(!existing)throw Error('이 계약이 계약현황에서 삭제되었습니다. 새 계약으로 반영하려면 "새 계약"을 누른 뒤 다시 입력해주세요.');
   if(S.contract.updated_at&&existing.updated_at&&String(existing.updated_at)!==String(S.contract.updated_at)){
    const go=await modal(`<h4>다른 곳에서 계약이 바뀌었습니다</h4><p>불러온 뒤 계약현황에서 이 계약이 수정되었습니다. 지금 입력한 내용으로 덮어쓸까요?</p><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-seal" data-m="ok">덮어쓰고 반영</button></div>`);if(go!=='ok')return;}
  }
  // v120.73: 계약번호는 계약마다 달라야 한다(측정인 계약번호). 이미 있는 번호를 적으면 저장하지 않는다.
  const typedNo=clean(d.contract_no);
  if(typedNo){const clash=(await loadContracts(true)).find(c=>clean(c.contract_no)===typedNo&&String(c.id)!==String(existing?.id||''));
   if(clash)throw Error('계약번호 "'+typedNo+'"는 이미 계약현황에 있는 번호입니다 ('+(clean(clash.target_name)||clean(clash.requester_name)||'다른 계약')+').\n기존 계약에는 저장하지 않았습니다. 새 계약번호를 넣어주세요.');}
  if(!existing&&S.copiedFrom){
   const go=await modal(`<h4>새 계약으로 저장합니다</h4><p>기존 계약 <b>${esc(S.copiedFrom.contract_no||'')}</b>은 바뀌지 않고 그대로 남습니다.</p><dl class="cs-dl"><dt>계약번호</dt><dd>${typedNo?esc(typedNo)+' (새 번호)':'비어 있음 · 임시 번호가 붙습니다. 측정인 계약번호가 나오면 넣고 다시 반영하세요.'}</dd><dt>업체</dt><dd>${esc(company.name||'')}</dd><dt>계약기간</dt><dd>${esc(clean(d.start_date)||'-')} ~ ${esc(clean(d.end_date)||'-')}</dd><dt>계약금액</dt><dd>${esc(comma(d.contract_amount)||'-')}원</dd></dl><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-seal" data-m="ok">새 계약으로 반영</button></div>`);
   if(go!=='ok'){setStatus('반영을 취소했습니다.');return;}
  }
  const id=existing?.id||uuid(),t=today();
  const contractNo=clean(d.contract_no)||clean(existing?.contract_no)||'DFEN-WEB-'+t.replace(/-/g,'')+'-'+id.replace(/-/g,'').slice(0,12).toUpperCase();
  const overwriting=!!(existing&&S.overwrite);
  if(overwriting){const go=await confirmOverwrite(existing,d,company,contractNo);if(go!=='ok'){setStatus('반영을 취소했습니다.');return;}}
  const common={...modelCommon(d,'contract'),contract_no:contractNo,notice_authority:clean(d.authority)};
  const keepPackage=clean(existing?.extra_data?.contract_document_package_id);
  const payload=W.project(common,{existing,source:null,packageId:keepPackage||'studio:'+id,contractNo,today:t});
  payload.field=clean(d.field)||'대기';payload.grade=clean(d.grade);payload.authority=clean(d.authority);
  if(!existing){payload.source_file='계약작성';if(S.copiedFrom?.id)payload.extra_data={...payload.extra_data,copied_from_contract_id:S.copiedFrom.id};if(S.copiedFrom?.extra_sites?.length){const mine=new Set([String(company.id)]);payload.extra_data.site_group_version=1;payload.extra_data.additional_site_company_ids=S.copiedFrom.extra_sites.filter(i=>!mine.has(String(i)));}}
  const snapshot=clone(d);snapshot.contract_no=contractNo;
  payload.extra_data={...payload.extra_data,site_company_id:String(company.id),manual_company_legacy_id:clean(company.legacy_id)||String(company.id),site_link_version:2,manual_company_linked_at:new Date().toISOString(),
   contract_studio_v1:{version:1,saved_at:new Date().toISOString(),saved_by:u.id,data:encodeData(snapshot)}};
  // v120.72: 예전 계약작성으로 만든 문서에는 DB가 받지 못하는 제어 글자가 들어 있을 수 있다(오류: unsupported Unicode escape sequence).
  if(hasUnsafe(payload))throw Error('문서에 저장할 수 없는 글자가 남아 있습니다. 새로고침(Ctrl+F5)한 뒤 다시 반영해주세요.');
  // 3) 저장
  setStatus('계약현황에 반영하는 중…');
  let result;
  if(existing){let q=client.from('contracts').update(payload).eq('id',id);result=await req(q.select('*').maybeSingle(),'계약 반영');}
  else result=await req(client.from('contracts').insert({...payload,id}).select('*').maybeSingle(),'계약 반영');
  if(result.error){const m=String(result.error.message||'');if(/contract_no|duplicate|unique/i.test(m))throw Error('계약번호 "'+contractNo+'"가 이미 다른 계약에 있습니다. 계약번호를 바꾸거나 비워두고 다시 반영해주세요.');throw Error('계약현황에 반영하지 못했습니다.\n'+m);}
  if(!result.data?.id)throw Error('계약현황 반영 결과를 확인하지 못했습니다. 계약현황 권한을 확인해주세요.');
  const saved=result.data;
  // 4) 연결표도 함께 고정한다(계약 정보 안의 연결이 우선이라 실패해도 연결은 유지된다).
  let linkWarn='';
  const lk=await req(client.from('contract_company_links').upsert({contract_id:saved.id,company_id:company.id,linked_by:u.id,linked_at:new Date().toISOString()},{onConflict:'contract_id'}),'업체 연결');
  if(lk?.error)linkWarn=' (연결표 갱신은 다음에 다시 시도됩니다)';
  S.contract={id:saved.id,contract_no:saved.contract_no,updated_at:saved.updated_at,target_name:saved.target_name,requester_name:saved.requester_name};
  S.company={id:company.id,legacy_id:company.legacy_id||'',name:company.name,biz_no:company.biz_no||'',address:company.address||''};
  S.data.contract_no=saved.contract_no;S.dirty=false;S.overwrite=false;saveDraft();
  if(S.contracts){const i=S.contracts.findIndex(c=>c.id===saved.id);if(i<0)S.contracts.push(saved);else S.contracts[i]=saved;}
  try{root.DFContractSites?.invalidateReads?.();if(typeof dfV68ContractState!=='undefined'){dfV68ContractState.loaded=false;}if(typeof root.dfV68LoadContracts==='function')root.dfV68LoadContracts(true);}catch(_){}
  render();setStatus(`${overwriting?'기존 계약에 덮어썼습니다':'계약현황에 반영했습니다'} · ${saved.contract_no} · ${company.name} 연결${linkWarn}`,'ok');
 }

 /* ---------- 인쇄 ---------- */
 /* v120.87: 인쇄 창의 "PDF로 저장" 파일 이름. 브라우저는 맨 위 창의 제목을 쓰므로 인쇄하는 동안만 제목을 바꾼다. */
 function pdfName(){
  if(S.tab==='ledger'){const r=monthRange(S.ledgerMonth);return '4.계약체결현황_'+r.y+'년 '+r.m+'월';}
  const order={contract:'1',plan:'2',notice:'3'}[S.tab]||'';
  return (order?order+'.':'')+fileName(S.tab,'pdf').replace(/\.pdf$/,'');
 }
 function printHtml(){
  const css=Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).filter(l=>/contract_studio\.css/.test(l.href)).map(l=>`<link rel="stylesheet" href="${esc(l.href)}">`).join('');
  const body=S.tab==='contract'?docContract():S.tab==='plan'?docPlan():S.tab==='notice'?docNotice():docLedger(true);
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(pdfName())}</title>${css}</head><body class="cs-print">${body}</body></html>`;
 }
 function print(){
  const name=pdfName();let html=DOC_TYPES.includes(S.tab)&&S.editor&&S.editorType===S.tab?S.editor.html():printHtml();
  html=/<title>[\s\S]*?<\/title>/i.test(html)?html.replace(/<title>[\s\S]*?<\/title>/i,()=>'<title>'+esc(name)+'</title>'):html.replace(/<head[^>]*>/i,m=>m+'<title>'+esc(name)+'</title>');
  const frame=doc.createElement('iframe');frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;';doc.body.append(frame);
  const w=frame.contentWindow;w.document.open();w.document.write(html);w.document.close();
  const original=S.printTitle===undefined?doc.title:S.printTitle;let restored=false;
  const restore=()=>{if(restored)return;restored=true;if(doc.title===name)doc.title=original;S.printTitle=undefined;root.removeEventListener('afterprint',restore);};
  const go=()=>{S.printTitle=original;doc.title=name;root.addEventListener('afterprint',restore);try{w.addEventListener('afterprint',restore,{once:true});}catch(_){}
   try{w.focus();w.print();}catch(e){restore();throw e;}finally{setTimeout(restore,60000);setTimeout(()=>frame.remove(),60000);}};
  const ready=()=>(w.document.fonts?.ready||Promise.resolve()).then(()=>setTimeout(go,150));
  if(w.document.readyState==='complete')ready();else w.addEventListener('load',ready,{once:true});
 }

 /* ---------- 이벤트 ---------- */
 async function run(fn,label){
  if(S.busy)return;S.busy=true;host?.classList.add('cs-busy');
  try{if(label)setStatus(label);await fn();if(label&&$('#cs-status')?.textContent===label)setStatus('');}
  catch(e){setStatus(e?.message||String(e),'bad');root.DF_DIAG?.warn?.('CONTRACT-STUDIO',e?.message||String(e));}
  finally{S.busy=false;host?.classList.remove('cs-busy');}
 }
 function bind(){
  host.addEventListener('input',e=>{
   const t=e.target;
   if(t.dataset.f){const key=t.dataset.f;S.data[key]=t.type==='checkbox'?t.checked:t.value;dropStaleDocValues(key);if(key==='site_different'){$('#cs-site').hidden=!t.checked;}if(key==='contract_date'&&!S.data.plan_year_month)S.data.plan_year_month=t.value.slice(0,7);changed();return;}
   if(t.dataset.fac!==undefined){S.data.facilities[+t.dataset.fac][t.dataset.col]=t.value;changed();return;}
   if(t.id==='cs-company-q'){showCompanyResults(t.value);return;}
   if(t.id==='cs-ledger-month'){S.ledgerMonth=t.value||today().slice(0,7);renderPreview();return;}
   if(t.dataset.ledgerNote){S.ledgerNotes[t.dataset.ledgerNote]=t.value;return;}
  });
  host.addEventListener('change',e=>{const t=e.target;if(t.dataset.ledgerOn){if(t.checked)S.ledgerExclude.delete(t.dataset.ledgerOn);else S.ledgerExclude.add(t.dataset.ledgerOn);t.closest('tr')?.classList.toggle('cs-off',!t.checked);}if(t.dataset.f&&t.tagName==='SELECT')renderPreview();});
  host.addEventListener('focusin',e=>{const key=e.target.dataset?.f||(e.target.dataset?.fac!==undefined?'facilities':'');if(key!==S.focus){S.focus=key;applyFocus();}});
  host.addEventListener('click',e=>{
   const tab=e.target.closest('[data-tab]');if(tab){S.tab=tab.dataset.tab;render();const fm=$('#cs-form');if(fm)fm.scrollTop=0;const dk=$('#cs-desk');if(dk)dk.scrollTop=0;const sec=$(`#cs-form [data-for="${S.tab}"]`);if(sec&&!root.matchMedia?.('(max-width:900px)').matches)sec.scrollIntoView({block:'nearest'});if(S.tab==='ledger'&&!S.contracts)run(async()=>{await loadContracts();renderPreview();},'계약현황을 불러오는 중…');return;}
   const pane=e.target.closest('[data-pane]');if(pane){S.mobilePane=pane.dataset.pane;$('.cs-body').dataset.paneActive=S.mobilePane;$$('[data-pane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pane===S.mobilePane)));const dk=$('#cs-desk');if(dk)dk.scrollTop=0;fitPaper();return;}
   const pick=e.target.closest('[data-company]');if(pick){const c=(S.companies||[]).find(x=>String(x.id)===pick.dataset.company);if(c){applyCompany(c);$('#cs-company-list').hidden=true;$('#cs-company-q').value='';render();changed();setStatus(c.name+' 업체에 연결했습니다. 반영할 때 이 업체로 고정됩니다.','ok');}return;}
   const up=e.target.closest('[data-fac-up]');if(up){const i=+up.dataset.facUp,f=S.data.facilities;[f[i-1],f[i]]=[f[i],f[i-1]];redrawFacilities();changed();return;}
   const del=e.target.closest('[data-fac-del]');if(del){const f=S.data.facilities;f.splice(+del.dataset.facDel,1);if(!f.length)f.push({emission:'',prevention:'',cycle:'',items:'',quantity:''});redrawFacilities();changed();return;}
   const b=e.target.closest('[data-act]');if(!b)return;const act=b.dataset.act;
   if(act==='close')return close();
   if(act==='direct'){S.direct=!S.direct;render();setStatus(S.direct?'문서에서 문단을 눌러 직접 고칠 수 있습니다. 고친 문단은 입력칸 값보다 우선합니다.':'입력 화면으로 돌아왔습니다.');return;}
   if(act==='template')return run(enterTemplate,'기본 양식을 불러오는 중…');
   if(act==='template-leave')return run(leaveTemplate);
   if(act==='template-save')return run(saveTemplate,'기본 양식을 저장하는 중…');
   if(act==='unlink'){S.company=null;$('#cs-company-chip').innerHTML=companyChip();changed();return;}
   if(act==='fac-add'){S.data.facilities.push({emission:'',prevention:'',cycle:'반기 1회',items:'',quantity:'1'});redrawFacilities();const last=$$('#cs-fac-body tr').pop();last?.querySelector('input')?.focus();changed();return;}
   if(act==='fac-load')return run(async()=>{const rows=await loadCompanyFacilities();const hasData=S.data.facilities.some(f=>FAC_COLS.some(([key])=>clean(f[key])&&!(key==='quantity'||key==='cycle')));if(hasData){const ok=await modal(`<h4>시설 표를 바꿀까요?</h4><p>업체현황에 등록된 시설 ${rows.length}행으로 지금 표를 바꿉니다.</p><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-primary" data-m="ok">바꾸기</button></div>`);if(ok!=='ok')return;}S.data.facilities=rows;redrawFacilities();changed();setStatus('업체현황 시설 '+rows.length+'행을 불러왔습니다.','ok');},'시설을 불러오는 중…');
   if(act==='new')return run(async()=>{if(S.dirty){const ok=await modal(`<h4>새 계약을 시작할까요?</h4><p>지금 입력 중인 내용은 지워집니다. 계약현황에 반영한 내용은 남아 있습니다.</p><div class="cs-modal-actions"><button type="button" data-m="cancel">취소</button><button type="button" class="cs-primary" data-m="ok">새 계약</button></div>`);if(ok!=='ok')return;}try{await loadTemplate(true);}catch(e){setStatus('기본 양식을 불러오지 못해 빈 양식으로 시작합니다: '+e.message,'bad');}S.data=newData();S.company=null;S.contract=null;S.copiedFrom=null;S.overwrite=false;S.dirty=false;S.tab='contract';clearDraft();render();setStatus('새 계약을 시작합니다. 기본 양식이 적용되었습니다.');});
   if(act==='open-contract')return run(async()=>{let row,mode;for(;;){row=await pickContract();if(!row)return;mode=await chooseLoadMode(row);if(mode==='back')continue;if(mode!=='edit'&&mode!=='copy')return;break;}
     await loadCompanies();S.data=await fromContractRow(row);const label=row.target_name||row.requester_name||'';
     if(mode==='edit'){
      // v120.87: 대충 적어 둔 계약을 그대로 이어서 쓴다. 계약번호·날짜를 바꾸지 않고 불러오고, 반영하면 그 계약을 고친다.
      if(!can('update'))throw Error('계약현황 수정 권한이 없습니다.');
      S.contract={id:row.id,contract_no:row.contract_no||'',updated_at:row.updated_at,target_name:row.target_name,requester_name:row.requester_name};S.copiedFrom=null;S.overwrite=true;S.company=await linkedCompanyFor(row);S.dirty=false;S.tab='contract';saveDraft();render();
      setStatus(label+' 계약을 불러왔습니다. 고친 뒤 [이 계약에 덮어쓰기]를 누르면 이 계약('+(row.contract_no||'')+')이 바뀝니다. 새 계약은 생기지 않습니다.','ok');return;
     }
     // 복사: 불러온 내용은 복사만 하고, 반영하면 새 계약번호로 따로 저장된다.
     const t=today();Object.assign(S.data,{contract_no:'',contract_date:t,signing_date:t,plan_year_month:t.slice(0,7),start_date:t,end_date:'',receipt_no:'',receipt_date:''});
     S.contract=null;S.overwrite=false;S.copiedFrom={id:row.id,contract_no:row.contract_no||'',extra_sites:(root.DFContractSites?.additionalIds?.(row)||[]).slice(0,50)};S.company=await linkedCompanyFor(row);S.dirty=true;S.tab='contract';saveDraft();render();
     setStatus(label+' 계약 내용을 새 계약으로 불러왔습니다. 계약일·기간·금액을 확인하세요. 반영하면 새 계약번호로 저장되고 기존 계약('+(row.contract_no||'')+')은 그대로 남습니다.','ok');});
   if(act==='print')return run(async()=>{if(S.tab==='ledger')await loadContracts();print();setStatus('인쇄 창에서 "PDF로 저장"을 고르면 PDF 파일이 됩니다.');});
   if(act==='hwp')return run(async()=>{download(await hwpBlob(S.tab),fileName(S.tab,'hwp'));setStatus(fileName(S.tab,'hwp')+' 파일을 만들었습니다.','ok');},'한글 파일을 만드는 중…');
   if(act==='hwp-set')return run(async()=>{if(!root.JSZip)throw Error('압축 구성요소를 불러오지 못했습니다. 새로고침해주세요.');const zip=new root.JSZip();for(const t of ['contract','plan','notice'])zip.file(fileName(t,'hwp'),await (await hwpBlob(t)).arrayBuffer());download(await zip.generateAsync({type:'blob',compression:'DEFLATE'}),fileName('set','zip'));setStatus('한글 3종을 압축 파일로 만들었습니다.','ok');},'한글 3종을 만드는 중…');
   if(act==='reflect')return run(reflect);
   if(act==='ledger-reload')return run(async()=>{await loadContracts(true);renderPreview();setStatus('계약현황을 다시 불러왔습니다.','ok');},'계약현황을 불러오는 중…');
   if(act==='ledger-excel')return run(async()=>{await loadContracts();const blob=await ledgerExcel();const r=monthRange(S.ledgerMonth);download(blob,`측정대행 계약체결현황_${r.y}년 ${r.m}월.xlsx`);setStatus('엑셀 파일을 만들었습니다.','ok');},'엑셀 파일을 만드는 중…');
  });
  host.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#cs-modal').children.length){const list=$('#cs-company-list');if(list&&!list.hidden)list.hidden=true;}});
  root.addEventListener('resize',()=>{positionHost();fitPaper();});
  root.addEventListener('scroll',positionHost,true);
  // 왼쪽 메뉴에서 다른 화면을 누르면 계약작성을 닫고 그 화면으로 간다(입력 중인 내용은 이 브라우저에 보관).
  // 메뉴 이동 처리기가 클릭을 먼저 가져가므로, 누르는 순간(pointerdown)과 키보드 선택(Enter/Space)에서 닫는다.
  const navTarget=e=>{if(!S.open)return null;const t=e.target?.closest?.('.df-sidebar .df-nav-item[data-view],#dfBrandHomeReset,.df-mobile-nav .df-nav-item[data-view]');return t&&t.id!=='dfContractStudioNav'?t:null;};
  root.addEventListener('pointerdown',e=>{if(navTarget(e))close();},true);
  root.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&navTarget(e))close();},true);
 }
 function redrawFacilities(){const b=$('#cs-fac-body');if(b)b.innerHTML=facilityRowsHtml();}
 let companyQueryToken=0;
 async function showCompanyResults(q){
  const list=$('#cs-company-list'),token=++companyQueryToken;if(!clean(q)){list.hidden=true;return;}
  if(!S.companies){list.hidden=false;list.innerHTML='<p class="cs-empty">업체현황을 불러오는 중…</p>';try{await loadCompanies();}catch(e){list.innerHTML=`<p class="cs-empty">${esc(e.message)}</p>`;return;}if(token!==companyQueryToken)return;}
  const hits=searchCompanies(q);list.hidden=false;
  list.innerHTML=hits.length?hits.map(c=>`<button type="button" data-company="${esc(c.id)}"><b>${esc(c.name)}</b><span>${esc(c.biz_no||'사업자번호 없음')} · ${esc(c.address||'')}</span></button>`).join(''):'<p class="cs-empty">찾는 업체가 없습니다. 새 업체라면 내용을 직접 입력하세요. 반영할 때 등록 여부를 묻습니다.</p>';
 }

 /* ---------- 열기/닫기 ---------- */
 // 왼쪽 메뉴는 그대로 두고 본문 자리에만 화면을 띄운다.
 function positionHost(){
  if(!host||host.hidden)return;const main=doc.querySelector('.df-main-area');
  if(!main||root.innerWidth<=768){host.style.left='0';host.style.top='0';return;}
  const r=main.getBoundingClientRect();host.style.left=Math.max(0,r.left)+'px';host.style.top=Math.max(0,r.top)+'px';
 }
 async function open(){
  if(!can('view')){alert('계약작성 조회 권한이 없습니다.');return;}
  if(!host){host=doc.createElement('div');host.id='dfContractStudio';host.className='cs-root';host.innerHTML=shellHtml();doc.body.append(host);bind();}
  host.hidden=false;S.open=true;doc.documentElement.classList.add('cs-locked');positionHost();
  doc.getElementById('dfContractStudioNav')?.classList.add('cs-nav-on');
  try{await loadTemplate();}catch(e){setStatus('기본 양식을 불러오지 못했습니다: '+e.message,'bad');}
  const draft=readDraft();
  if(draft&&!S.dirty&&S.data.client_name===''){S.data=normalizeData(draft.data);S.company=draft.company||null;S.contract=draft.contract||null;S.copiedFrom=draft.copiedFrom||null;S.overwrite=!!(draft.overwrite&&draft.contract);setStatus('이전에 작성하던 내용을 불러왔습니다 ('+new Date(draft.at).toLocaleString('ko-KR')+')');}
  else if(!S.dirty&&S.data.client_name===''&&!S.contract)S.data=newData();
  render();setTimeout(()=>$('#cs-company-q')?.focus(),50);
  loadCompanies().catch(e=>setStatus('업체현황을 불러오지 못했습니다: '+e.message,'bad'));
 }
 function close(){if(!host)return;if(!S.templateMode)saveDraft();destroyEditor();host.hidden=true;S.open=false;doc.documentElement.classList.remove('cs-locked');doc.getElementById('dfContractStudioNav')?.classList.remove('cs-nav-on');}

 function mountNav(){
  if(doc.getElementById('dfContractStudioNav'))return;
  const anchor=doc.querySelector('[data-menu-panel="contract-docs"] [data-dfcd-nav="documents"]');if(!anchor)return;
  const b=doc.createElement('button');b.type='button';b.className='df-nav-item df-cs-nav';b.id='dfContractStudioNav';b.textContent='계약작성';
  b.addEventListener('click',e=>{e.preventDefault();open().catch(err=>alert(err?.message||err));});
  anchor.after(b);
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mountNav);else mountNav();
 root.DF_CONTRACT_STUDIO=Object.freeze({version:VERSION,open,close,_test:{state:S,loadTemplate,effectiveOverrides,editorCommon,fixJosa,koreanAmount,modelCommon:d=>modelCommon(d||S.data,'contract'),paragraphs,hwpBlob,ledgerExcel,ledgerData,printHtml,searchCompanies}});
})(window);
