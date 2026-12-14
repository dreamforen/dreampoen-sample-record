/* v120.44 · 품질문서 한눈에 보기 (품질문서 총괄관리 안의 탭). 기존 문서·개정·결재 자료를 읽기만 한다. */
(function(){'use strict';
 const KINDS=[['manual','매뉴얼'],['procedure','절차서'],['instruction','지침서']];
 const NUMBER={1:'1.1',2:'2.1',3:'2.2',4:'2.3',5:'2.4',6:'2.5',7:'2.6',8:'2.7',9:'2.8',10:'2.9',11:'2.10',12:'3.1',13:'3.2',14:'3.3',15:'3.4',16:'3.5',17:'3.6',18:'3.7',19:'3.8',20:'3.9'};
 // 절차서·지침서는 매뉴얼과 번호 체계가 달라 제목으로 같은 장에 묶는다(총괄관리의 추천 기준과 동일).
 const WORDS={'2.1':['조직'],'2.2':['품질시스템'],'2.3':['문서관리'],'2.4':['시험의뢰','계약'],'2.5':['위탁'],'2.6':['물품구매'],'2.7':['고객','불만'],'2.8':['부적합'],'2.9':['기록관리'],'2.10':['내부정도관리','내부심사'],'3.1':['직원'],'3.2':['시설','환경조건'],'3.3':['시험방법'],'3.4':['시험장비','표준물질'],'3.5':['시료채취'],'3.6':['시료관리'],'3.7':['시험결과의보증'],'3.8':['결과보고'],'3.9':['리스크']};
 const GROUP=n=>n===1?'1. 일반':n>=2&&n<=11?'2. 경영 요건':'3. 기술 요건';
 const S={loading:false,loadedAt:0,actor:'',error:'',docs:new Map(),forms:[],query:'',ready:false,checked:new Map()};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s??'').replace(/\s/g,'').replace(/[·ㆍ․・]/g,'').toLowerCase();
 const rev=n=>n!==null&&n!==''&&Number.isInteger(Number(n))?'Rev.'+String(Number(n)).padStart(2,'0'):'—';
 const bridge=()=>window.DFQualityBridge;
 const numberOf=key=>{const m=String(key||'').match(/^DFEN-Q(?:M|P|I|PF|IF)-(\d{2})/);return m?Number(m[1]):null;};
 const kindOf=key=>/^DFEN-QM-\d{2}$/.test(key)?'manual':/^DFEN-QP-\d{2}$/.test(key)?'procedure':/^DFEN-QI-\d{2}$/.test(key)?'instruction':null;
 const host=()=>document.getElementById('dfQualityOverview');
 async function safe(promise){try{const r=await promise;return r&&r.error?null:(r?.data??r??null);}catch(_){return null;}}
 // 저장값 안의 글자만 모아 비교한다(서식·여백만 다른 경우는 "바뀐 글자 없음").
 function plain(value){
  const out=[];(function walk(v){if(typeof v==='string'){out.push(v.replace(/<[^>]*>/g,' '));}else if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')Object.values(v).forEach(walk);})(value);
  return out.join(' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,'');
 }
 async function checkDrafts(api,actor,drafts){
  for(const r of drafts.slice(0,30)){
   const stamp=r.id+'|'+r.updated_at;if(S.checked.has(stamp))continue;
   const [draft,current]=await Promise.all([safe(api.from('quality_workspace_revisions').select('payload').eq('id',r.id).single()),safe(api.rpc('df_qw_current',{p_key:r.doc_key}))]);
   if(actor!==(bridge()?.context?.().user?.id||''))return;
   // 비교할 수 없으면 표시하지 않는다(글자가 바뀐 것이 확인된 경우에만 "개정 중").
   S.checked.set(stamp,!!draft?.payload&&!!current?.payload&&plain(draft.payload)!==plain(current.payload));
  }
  applyDrafts(drafts);render();
 }
 function applyDrafts(drafts){
  for(const d of S.docs.values())if(d.work&&d.work.kind==='draft')d.work=null;
  for(const r of drafts){const d=S.docs.get(r.doc_key);if(!d||d.work)continue;if(S.checked.get(r.id+'|'+r.updated_at)===true)d.work={kind:'draft',revision:r.revision,status:'개정 중',reason:r.reason||''};}
 }
 async function load(force){
  const b=bridge(),ctx=b?.context?.()||{},api=ctx.api,actor=ctx.user?.id||'';
  if(!api||!actor){S.ready=false;S.docs.clear();S.forms=[];render();return;}
  if(S.loading)return;
  if(!force&&S.actor===actor&&Date.now()-S.loadedAt<30000){render();return;}
  S.loading=true;S.error='';if(!S.ready)render();
  let drafts=[];
  try{
   const [index,sources,revisions,forms]=await Promise.all([
    safe(api.rpc('df_qw_current_index')),
    safe(api.from('quality_workspace_sources').select('doc_key,kind,title,base_revision').order('doc_key')),
    safe(api.from('quality_workspace_revisions').select('id,doc_key,revision,status,approval_id,reason,effective_date,created_at,updated_at').in('status',['draft','submitted','active']).order('updated_at',{ascending:false}).limit(1000)),
    safe(window.DF_DOCUMENT_REVISIONS?.refresh?.())
   ]);
   if(actor!==(b.context().user?.id||''))return;
   if(!Array.isArray(sources)&&!Array.isArray(index)){S.error='문서 목록을 불러오지 못했습니다.';S.ready=false;return;}
   const docs=new Map();
   const blank=(key,kind)=>({key,kind,title:'',revision:null,work:null,date:'',reason:''});
   for(const s of sources||[]){const kind=kindOf(s.doc_key);if(!kind||!numberOf(s.doc_key))continue;const d=blank(s.doc_key,kind);d.title=s.title||'';d.revision=s.base_revision;docs.set(s.doc_key,d);}
   for(const r of index||[]){const kind=kindOf(r.doc_key);if(!kind||!numberOf(r.doc_key))continue;const d=docs.get(r.doc_key)||blank(r.doc_key,kind);
    if(r.title)d.title=r.title;if(Number.isInteger(r.revision))d.revision=r.revision;if(r.effective_date)d.date=String(r.effective_date).slice(0,10);docs.set(r.doc_key,d);}
   for(const r of revisions||[]){const d=docs.get(r.doc_key);if(!d)continue;
    if(r.status==='submitted'||r.status==='draft'&&r.approval_id){if(!d.work||d.work.kind==='draft')d.work={kind:'approval',revision:r.revision,status:'결재 중',reason:r.reason||''};}
    else if(r.status==='draft')drafts.push(r);
    else if(r.status==='active'&&Number(r.revision)===Number(d.revision)){if(!d.reason)d.reason=r.reason||'';if(!d.date&&r.effective_date)d.date=String(r.effective_date).slice(0,10);}}
   S.docs=docs;
   S.forms=(Array.isArray(forms)?forms:[]).filter(f=>/^DFEN-Q(?:PF|IF)-\d{2}-\d{2}$/.test(f?.doc_code||'')&&f.status!=='obsolete')
    .map(f=>({code:f.doc_code,revision:f.revision,title:f.title||f.doc_title||f.document_title||f.name||'',date:String(f.effective_date||f.approved_at||'').slice(0,10)})).sort((a,b)=>a.code.localeCompare(b.code));
   applyDrafts(drafts);
   S.ready=true;S.actor=actor;S.loadedAt=Date.now();
  }finally{S.loading=false;render();document.dispatchEvent(new CustomEvent('df:quality-overview-loaded'));}
  if(S.ready&&drafts.length)checkDrafts(api,actor,drafts).catch(()=>{});
 }
 const formsOf=doc=>{const n=numberOf(doc.key),prefix=doc.kind==='procedure'?'DFEN-QPF-':doc.kind==='instruction'?'DFEN-QIF-':null;return prefix?S.forms.filter(f=>f.code.startsWith(prefix+String(n).padStart(2,'0')+'-')):[];};
 function rows(){
  const all=[...S.docs.values()],used=new Set(),list=[];
  const manuals=all.filter(d=>d.kind==='manual').sort((a,b)=>a.key.localeCompare(b.key));
  for(const m of manuals){
   const n=numberOf(m.key),number=NUMBER[n]||String(n).padStart(2,'0'),words=(WORDS[number]||[]).map(norm);
   const match=kind=>all.filter(d=>d.kind===kind&&words.some(w=>norm(d.title).includes(w))).sort((a,b)=>a.key.localeCompare(b.key));
   const procedure=match('procedure'),instruction=match('instruction');
   [...procedure,...instruction].forEach(d=>used.add(d.key));used.add(m.key);
   list.push(row(number,GROUP(n),m.title,[m],procedure,instruction));
  }
  for(const d of all.filter(d=>!used.has(d.key)).sort((a,b)=>a.key.localeCompare(b.key)))
   list.push(row(d.key.replace('DFEN-',''),'그 밖의 문서',d.title,d.kind==='manual'?[d]:[],d.kind==='procedure'?[d]:[],d.kind==='instruction'?[d]:[]));
  return list;
 }
 function row(number,group,title,manual,procedure,instruction){
  const docs=[...manual,...procedure,...instruction],forms=[...new Map([...procedure,...instruction].flatMap(formsOf).map(f=>[f.code,f])).values()];
  const work=docs.find(d=>d.work),dated=docs.filter(d=>d.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
  return {number,group,title,manual,procedure,instruction,forms,working:!!work,last:work?(work.work.status+(work.work.reason?' · '+work.work.reason:'')):dated?(dated.date+(dated.reason?' · '+dated.reason:'')):''};
 }
 function cell(list){
  if(!list.length)return '<span class="df-qov-none">—</span>';
  const b=bridge();
  return list.map(d=>{
   const label=(list.length>1||d.kind!=='manual'?'<em>'+esc(d.key.replace('DFEN-',''))+'</em>':'')+(d.work?rev(d.revision)+' → '+String(Number(d.work.revision)||'').padStart(2,'0')+' <i>'+esc(d.work.status)+'</i>':rev(d.revision));
   const cls='df-qov-cell'+(d.work?' work':'');
   return b?.can?.(d.kind,'view')?'<button type="button" class="'+cls+'" data-qov-open="'+esc(d.key)+'" title="'+esc(d.key+' '+d.title)+'">'+label+'</button>':'<span class="'+cls+'">'+label+'</span>';
  }).join('');
 }
 let shown=[];
 function renderRows(){
  const body=document.getElementById('dfQovBody');if(!body)return;
  const q=norm(S.query);
  shown=rows().filter(r=>!q||norm([r.number,r.title,...[...r.manual,...r.procedure,...r.instruction].flatMap(d=>[d.key,d.title]),...r.forms.flatMap(f=>[f.code,f.title])].join(' ')).includes(q));
  let group='',html='';
  shown.forEach((r,i)=>{
   if(r.group!==group){group=r.group;html+='<tr class="df-qov-group"><td colspan="7">'+esc(group)+'</td></tr>';}
   html+='<tr'+(r.working?' class="on"':'')+'><td class="no">'+esc(r.number)+'</td><td class="ttl">'+esc(r.title||'—')+'</td><td>'+cell(r.manual)+'</td><td>'+cell(r.procedure)+'</td><td>'+cell(r.instruction)+'</td>'+
    '<td>'+(r.forms.length?'<button type="button" class="df-qov-cell" data-qov-forms="'+i+'">'+r.forms.length+'종</button>':'<span class="df-qov-none">—</span>')+'</td><td class="last">'+esc(r.last||'—')+'</td></tr>';
  });
  body.innerHTML=html||'<tr><td colspan="7" class="df-qov-empty">'+(q?'검색 결과가 없습니다.':'등록된 문서가 없습니다.')+'</td></tr>';
 }
 function render(){
  const el=host();if(!el)return;
  if(!S.ready){el.innerHTML='<p class="df-qov-message">'+esc(S.error||(S.loading?'문서 현황을 불러오는 중입니다.':'문서 현황을 불러오지 못했습니다. 최신 자료 확인을 눌러 주세요.'))+'</p>';return;}
  const docs=[...S.docs.values()],count=k=>docs.filter(d=>d.kind===k).length,working=docs.filter(d=>d.work).length;
  const active=document.activeElement?.id==='dfQovSearch',caret=active?document.activeElement.selectionStart:null;
  el.innerHTML='<div class="df-qov-head"><div class="df-qov-counts"><span><b>'+count('manual')+'</b>매뉴얼</span><span><b>'+count('procedure')+'</b>절차서</span><span><b>'+count('instruction')+'</b>지침서</span><span><b>'+S.forms.length+'</b>서식</span>'+(working?'<span class="work"><b>'+working+'</b>개정 진행 중</span>':'')+'</div>'+
   '<input id="dfQovSearch" type="search" placeholder="문서번호 · 제목 검색" value="'+esc(S.query)+'" aria-label="품질문서 검색"></div>'+
   '<div class="df-qov-table"><table><thead><tr><th>장</th><th>제목</th><th>매뉴얼</th><th>절차서</th><th>지침서</th><th>서식</th><th>최근 개정</th></tr></thead><tbody id="dfQovBody"></tbody></table></div>';
  renderRows();
  if(active){const input=document.getElementById('dfQovSearch');input?.focus();try{input.setSelectionRange(caret,caret);}catch(_){}}
 }
 function closePopup(){document.getElementById('dfQovPopup')?.remove();}
 function openForms(r){
  closePopup();
  const d=document.createElement('dialog');d.id='dfQovPopup';d.className='df-qov-popup';d.setAttribute('aria-labelledby','dfQovPopupTitle');
  d.innerHTML='<header><div><h3 id="dfQovPopupTitle">'+esc(r.number+' '+r.title)+' · 서식 '+r.forms.length+'종</h3><p>'+esc([...r.procedure,...r.instruction].map(x=>x.key.replace('DFEN-','')).join(' · '))+' 에 딸린 서식입니다.</p></div><button type="button" data-qov-close aria-label="닫기">닫기</button></header>'+
   '<div class="df-qov-table"><table><thead><tr><th>문서번호</th><th>서식명</th><th>개정</th><th>개정일</th></tr></thead><tbody>'+r.forms.map(f=>'<tr><td class="no">'+esc(f.code)+'</td><td class="ttl">'+esc(f.title||'—')+'</td><td>'+esc(rev(f.revision))+'</td><td class="last">'+esc(f.date||'—')+'</td></tr>').join('')+'</tbody></table></div>'+
   '<footer><button type="button" data-qov-forms-open>작성용 품질문서 열기</button></footer>';
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-qov-close]'))closePopup();else if(e.target.closest('[data-qov-forms-open]')){closePopup();window.DF_QPF_FORMS?.open?.();}});
  d.addEventListener('close',closePopup);
  document.body.append(d);try{d.showModal();}catch(_){d.setAttribute('open','');}
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest?.('#dfQualityOverview'))return;
  const open=e.target.closest('[data-qov-open]');
  if(open){const key=open.dataset.qovOpen,kind=kindOf(key);if(kind){const b=bridge();if(window.DFQualityManager?.isOpen?.())b?.openManaged?.(kind,key,'preview');else b?.openPreview?.(kind,key);}return;}
  const forms=e.target.closest('[data-qov-forms]');if(forms&&shown[Number(forms.dataset.qovForms)])openForms(shown[Number(forms.dataset.qovForms)]);
 });
 document.addEventListener('input',e=>{if(e.target.id==='dfQovSearch'){S.query=e.target.value;renderRows();}});
 function siblings(key){
  const current=S.docs.get(key);if(!current)return [];
  const r=rows().find(x=>[...x.manual,...x.procedure,...x.instruction].some(d=>d.key===key));if(!r)return [];
  return [...r.manual,...r.procedure,...r.instruction].map(d=>({kind:d.kind,label:KINDS.find(k=>k[0]===d.kind)[1]+(d.kind==='manual'?'':' '+d.key.replace('DFEN-','')),key:d.key,exists:true,current:d.key===key,revision:rev(d.revision),working:!!d.work,allowed:!!bridge()?.can?.(d.kind,'view')}));
 }
 function mount(){render();load(false);}
 document.addEventListener('df:quality-revision-changed',()=>{S.loadedAt=0;if(host())load(true);});
 window.DFQualityOverview=Object.freeze({mount,load,siblings,isReady:()=>S.ready});
})();
