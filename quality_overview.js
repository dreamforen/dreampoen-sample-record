/* v120.51 · 품질문서 한눈에 보기 (품질문서 총괄관리 안의 탭). 기존 문서·개정·결재 자료를 읽기만 한다. */
(function(){'use strict';
 const KINDS=[['manual','매뉴얼'],['procedure','절차서'],['instruction','지침서']];
 const NUMBER={1:'1.1',2:'2.1',3:'2.2',4:'2.3',5:'2.4',6:'2.5',7:'2.6',8:'2.7',9:'2.8',10:'2.9',11:'2.10',12:'3.1',13:'3.2',14:'3.3',15:'3.4',16:'3.5',17:'3.6',18:'3.7',19:'3.8',20:'3.9'};
 // 절차서·지침서는 매뉴얼과 번호 체계가 달라 제목으로 같은 장에 묶는다(총괄관리의 추천 기준과 동일).
 const WORDS={'2.1':['조직','비밀정보'],'2.2':['품질시스템'],'2.3':['문서관리'],'2.4':['시험의뢰','계약'],'2.5':['위탁'],'2.6':['물품구매'],'2.7':['고객','불만'],'2.8':['부적합'],'2.9':['기록관리'],'2.10':['내부정도관리','내부심사'],'3.1':['직원'],'3.2':['시설','환경조건','안전관리'],'3.3':['시험방법'],'3.4':['시험장비','표준물질'],'3.5':['시료채취'],'3.6':['시료관리'],'3.7':['시험결과의보증'],'3.8':['결과보고'],'3.9':['리스크']};
 const GROUP=n=>n===1?'1. 일반':n>=2&&n<=11?'2. 경영 요건':'3. 기술 요건';
 const S={loading:false,loadedAt:0,actor:'',error:'',docs:new Map(),forms:new Map(),query:'',ready:false,checked:new Map(),text:null,notes:[]};
 // 웹에서 바로 작성하는 서식의 이름(작성용 품질문서 폴더에 올린 서식은 그 제목을 쓴다).
 const WEB_FORMS={'DFEN-QPF-01-03':'서약서','DFEN-QPF-02-02':'품질문서 제·개·폐 신청서','DFEN-QPF-04-03':'검수보고서','DFEN-QPF-09-03':'업무분장표','DFEN-QPF-13-01':'장비관리대장','DFEN-QPF-13-02':'표준물질 관리대장','DFEN-QPF-13-03':'시약 관리대장','DFEN-QPF-13-05':'시험장비 등록대장','DFEN-QPF-14-01':'시료채취기록지','DFEN-QPF-14-02':'원통여지 관리대장','DFEN-QPF-17-03':'시험기록부','DFEN-QPF-17-04':'인수인계대장'};
 const TEXT_KEY='dfQualityOverviewText:v2';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s??'').replace(/\s/g,'').replace(/[·ㆍ․・]/g,'').toLowerCase();
 const rev=n=>n!==null&&n!==''&&Number.isInteger(Number(n))?'Rev.'+String(Number(n)).padStart(2,'0'):'—';
 const bridge=()=>window.DFQualityBridge;
 const numberOf=key=>{const m=String(key||'').match(/^DFEN-Q(?:M|P|I|PF|IF)-(\d{2})/);return m?Number(m[1]):null;};
 const kindOf=key=>/^DFEN-QM-\d{2}$/.test(key)?'manual':/^DFEN-QP-\d{2}$/.test(key)?'procedure':/^DFEN-QI-\d{2}$/.test(key)?'instruction':null;
 const host=()=>document.getElementById('dfQualityOverview');
 async function safe(promise){try{const r=await promise;return r&&r.error?null:(r?.data??r??null);}catch(_){return null;}}
 // 본문(sections[].html)의 글자만 비교한다. 머리글·바닥글과 서식·여백만 다른 경우는 "바뀐 글자 없음".
 function bodyText(payload){
  const parts=Array.isArray(payload?.sections)?payload.sections.map(x=>String(x?.html||'')):[];
  return parts.join(' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,'');
 }
 const plain=bodyText;
 // 본문에서 문서번호 인용과 개정이력 날짜를 뽑는다(관리자 화면에서만, 원본이 바뀔 때만 다시 읽는다).
 async function loadText(api,index){
  // 현재 유효본(정정·승인 반영) 기준. 문서가 바뀐 경우에만 다시 읽는다.
  const list=(index||[]).filter(x=>/^DFEN-Q[MPI]-\d{2}$/.test(x.doc_key||''));
  const stamp=list.map(x=>[x.doc_key,x.revision,x.lock_version,x.basis_version,x.updated_at].join(':')).join('|');
  try{const saved=JSON.parse(localStorage.getItem(TEXT_KEY)||'null');if(saved&&saved.stamp===stamp)return saved;}catch(_){}
  const out={stamp,refs:{},dates:{}};
  for(let i=0;i<list.length;i+=6){
   const part=await Promise.all(list.slice(i,i+6).map(x=>safe(api.rpc('df_qw_current',{p_key:x.doc_key}))));
   for(const r of part){
    if(!r?.doc_key){out.partial=true;continue;} // 못 읽은 문서는 건너뛰고 다음에 다시 읽는다
    const text=[...(Array.isArray(r.payload?.sections)?r.payload.sections:[])].map(x=>String(x?.html||'')).join(' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ');
    out.refs[r.doc_key]=[...new Set([...text.matchAll(/Q(?:M|P|I|PF|IF) ?- ?\d{2}(?:-\d{2})?/g)].map(m=>m[0].replace(/ /g,'')))].sort();
    if(/-00$/.test(r.doc_key))out.dates[r.doc_key]=[...new Set([...text.matchAll(/(20\d{2})[.\-] ?(\d{1,2})[.\-] ?(\d{1,2})/g)].map(m=>m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')))].sort();
   }
  }
  if(!out.partial)try{localStorage.setItem(TEXT_KEY,JSON.stringify(out));}catch(_){}
  return out;
 }
 async function checkDrafts(api,actor,drafts){
  for(const r of drafts.slice(0,30)){
   const stamp=r.id+'|'+r.updated_at;if(S.checked.has(stamp))continue;
   if(r.updated_at&&r.updated_at===r.created_at){S.checked.set(stamp,false);continue;} // 열기만 하고 저장한 적 없는 초안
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
   const [index,sources,revisions,forms,uploaded]=await Promise.all([
    safe(api.rpc('df_qw_current_index')),
    safe(api.from('quality_workspace_sources').select('doc_key,kind,title,base_revision,source_sha256').order('doc_key')),
    safe(api.from('quality_workspace_revisions').select('id,doc_key,revision,status,approval_id,reason,effective_date,created_at,updated_at').in('status',['draft','submitted','active']).order('updated_at',{ascending:false}).limit(1000)),
    safe(window.DF_DOCUMENT_REVISIONS?.refresh?.()),
    safe(api.from('quality_documents').select('*').eq('category','quality_form'))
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
   S.docs=docs;S.covers=Object.fromEntries((sources||[]).filter(x=>/-00$/.test(x.doc_key)).map(x=>[x.doc_key,x.base_revision]));
   for(const r of index||[])if(/-00$/.test(r.doc_key||'')&&Number.isInteger(r.revision))S.covers[r.doc_key]=r.revision;
   // 서식 이름·개정: 서식 등록부 → 작성용 품질문서에 올린 서식 → 웹 서식 순으로 채운다.
   const formMap=new Map(),put=(code,data)=>{if(!/^DFEN-Q(?:PF|IF)-\d{2}-\d{2}$/.test(code))return;const f=formMap.get(code)||{code,title:'',revision:null,date:'',registered:false};
    if(data.title&&!f.title)f.title=data.title;if(f.revision===null&&data.revision!==null&&data.revision!==undefined&&data.revision!=='')f.revision=data.revision;if(data.date&&!f.date)f.date=data.date;if(data.registered)f.registered=true;formMap.set(code,f);};
   for(const f of Array.isArray(forms)?forms:[]){if(f?.status==='obsolete')continue;put(f.doc_code,{title:f.title||f.doc_title||f.document_title||'',revision:f.revision,date:String(f.effective_date||f.approved_at||'').slice(0,10),registered:true});}
   for(const u of Array.isArray(uploaded)?uploaded:[]){
    const label=[u.doc_no,u.doc_code,u.code,u.title,u.file_name].filter(Boolean).join(' '),m=label.match(/Q(?:PF|IF) ?- ?\d{2} ?- ?\d{2}/);if(!m)continue;
    const code='DFEN-'+m[0].replace(/ /g,''),revision=label.match(/\((\d{2})\)/)?.[1],title=String(u.title||'').replace(/DFEN-[A-Z]+-[0-9-]+/gi,'').replace(/\(\d{2}\)/g,'').replace(/\.[a-z0-9]{2,5}$/i,'').trim();
    put(code,{title,revision:revision===undefined?null:Number(revision),date:String(u.updated_at||u.created_at||'').slice(0,10),registered:true});
   }
   for(const [code,title] of Object.entries(WEB_FORMS))put(code,{title,registered:true});
   S.forms=formMap;
   S.text=await loadText(api,index||[]);
   if(actor!==(b.context().user?.id||''))return;
   // 개정일: 승인된 개정은 시행일, 기준자료는 그 책의 개정이력표에서 해당 개정번호의 날짜.
   for(const d of docs.values()){
    if(d.date||!S.text)continue;
    const dates=S.text.dates[d.key.replace(/-\d{2}$/,'-00')]||[],n=Number(d.revision);
    if(Number.isInteger(n)&&dates[n]){d.date=dates[n];d.fromHistory=true;}
   }
   S.notes=buildNotes(docs);
   applyDrafts(drafts);
   S.ready=true;S.actor=actor;S.loadedAt=Date.now();
  }finally{S.loading=false;render();document.dispatchEvent(new CustomEvent('df:quality-overview-loaded'));}
  if(S.ready&&drafts.length)checkDrafts(api,actor,drafts).catch(()=>{});
 }
 const refsOf=key=>S.text?.refs?.[key]||[];
 const formsOf=doc=>refsOf(doc.key).filter(x=>/^Q(?:PF|IF)-\d{2}-\d{2}$/.test(x)).map(x=>{const code='DFEN-'+x,f=S.forms.get(code);return {code,title:f?.title||'',revision:f?.revision??null,date:f?.date||'',registered:!!f?.registered,cited:doc.key.replace('DFEN-','')};});
 function buildNotes(docs){
  const notes=[],text=S.text;if(!text)return notes;
  for(const [kind,label,prefix] of [['manual','매뉴얼','QM'],['procedure','절차서','QP'],['instruction','지침서','QI']]){
   const dates=text.dates['DFEN-'+prefix+'-00']||[],cover=Number(S.covers?.['DFEN-'+prefix+'-00']),behind=[...docs.values()].filter(d=>d.kind===kind&&Number(d.revision)<dates.length-1).length;
   if(kind!=='instruction'&&dates.length&&Number.isInteger(cover)&&dates.length-1>cover)notes.push(label+': 개정이력표에는 '+dates[dates.length-1].replace(/-/g,'.')+' 개정(Rev.'+String(dates.length-1).padStart(2,'0')+'에 해당)까지 적혀 있는데, 표지와 등록 개정번호는 Rev.'+String(cover).padStart(2,'0')+'입니다. (해당 문서 '+behind+'건)');
  }
  return notes;
 }
 function rows(){
  const all=[...S.docs.values()],used=new Set(),list=[];
  const manuals=all.filter(d=>d.kind==='manual').sort((a,b)=>a.key.localeCompare(b.key));
  for(const m of manuals){
   const n=numberOf(m.key),number=NUMBER[n]||String(n).padStart(2,'0'),words=(WORDS[number]||[]).map(norm);
   const match=kind=>all.filter(d=>d.kind===kind&&words.some(w=>norm(d.title).includes(w))).sort((a,b)=>a.key.localeCompare(b.key));
   const procedure=match('procedure'),instruction=match('instruction');
   [...procedure,...instruction].forEach(d=>used.add(d.key));used.add(m.key);
   const r=row(number,GROUP(n),m.title,[m],procedure,instruction);
   const cited=refsOf(m.key).filter(x=>/^QP-\d{2}$/.test(x)),linked=procedure.map(d=>d.key.replace('DFEN-',''));
   const primary=words[0]||'';
   if(linked.length&&cited.length&&procedure.some(d=>norm(d.title).includes(primary))&&!linked.some(x=>cited.includes(x)))r.mismatch='매뉴얼 본문은 '+cited.join(', ')+' 를 인용하는데, 같은 제목의 절차서 문서번호는 '+linked.join(', ')+' 입니다.';
   list.push(r);
  }
  for(const d of all.filter(d=>!used.has(d.key)).sort((a,b)=>a.key.localeCompare(b.key)))
   list.push(row(d.key.replace('DFEN-',''),'그 밖의 문서',d.title,d.kind==='manual'?[d]:[],d.kind==='procedure'?[d]:[],d.kind==='instruction'?[d]:[]));
  return list;
 }
 function row(number,group,title,manual,procedure,instruction){
  const docs=[...manual,...procedure,...instruction],merged=new Map();
  for(const f of docs.flatMap(formsOf)){const m=merged.get(f.code);if(m){if(!m.cited.includes(f.cited))m.cited.push(f.cited);}else merged.set(f.code,{...f,cited:[f.cited]});}
  const forms=[...merged.values()].sort((a,b)=>a.code.localeCompare(b.code));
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
  void 0;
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
  const mismatches=rows().filter(r=>r.mismatch),notes=[...S.notes,...mismatches.map(r=>r.number+' '+r.title+': '+r.mismatch)],formCount=new Set(rows().flatMap(r=>r.forms.map(f=>f.code))).size;
  const active=document.activeElement?.id==='dfQovSearch',caret=active?document.activeElement.selectionStart:null;
  el.innerHTML='<div class="df-qov-head"><div class="df-qov-counts"><span><b>'+count('manual')+'</b>매뉴얼</span><span><b>'+count('procedure')+'</b>절차서</span><span><b>'+count('instruction')+'</b>지침서</span><span><b>'+formCount+'</b>서식</span>'+(working?'<span class="work"><b>'+working+'</b>개정 진행 중</span>':'')+'</div>'+
   '<div class="df-qov-tools">'+(window.DFQualityFix2026?.allowed?.()?'<button type="button" class="df-qov-fix" data-qov-fix>번호 · 개정번호 정정</button>':'')+'<input id="dfQovSearch" type="search" placeholder="문서번호 · 제목 검색" value="'+esc(S.query)+'" aria-label="품질문서 검색"></div></div>'+
   (notes.length?'<details class="df-qov-notes"><summary>확인 필요 '+notes.length+'건</summary><ul>'+notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>':'')+
   '<div class="df-qov-table"><table><thead><tr><th>장</th><th>제목</th><th>매뉴얼</th><th>절차서</th><th>지침서</th><th>서식</th><th>최근 개정</th></tr></thead><tbody id="dfQovBody"></tbody></table></div>';
  renderRows();
  if(active){const input=document.getElementById('dfQovSearch');input?.focus();try{input.setSelectionRange(caret,caret);}catch(_){}}
 }
 function closePopup(){document.getElementById('dfQovPopup')?.remove();}
 function openForms(r){
  closePopup();
  const d=document.createElement('dialog');d.id='dfQovPopup';d.className='df-qov-popup';d.setAttribute('aria-labelledby','dfQovPopupTitle');
  d.innerHTML='<header><div><h3 id="dfQovPopupTitle">'+esc(r.number+' '+r.title)+' · 서식 '+r.forms.length+'종</h3><p>이 장의 문서 본문에 적혀 있는 서식입니다.</p></div><button type="button" data-qov-close aria-label="닫기">닫기</button></header>'+
   '<div class="df-qov-table"><table><thead><tr><th>문서번호</th><th>서식명</th><th>개정</th><th>인용한 문서</th><th>웹 등록</th></tr></thead><tbody>'+r.forms.map(f=>'<tr><td class="no">'+esc(f.code)+'</td><td class="ttl">'+esc(f.title||'—')+'</td><td>'+esc(rev(f.revision))+'</td><td class="last">'+esc(f.cited.join(' · '))+'</td><td class="last">'+(f.registered?'있음':'본문에만 있음')+'</td></tr>').join('')+'</tbody></table></div>'+
   '<footer><button type="button" data-qov-forms-open>작성용 품질문서 열기</button></footer>';
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-qov-close]'))closePopup();else if(e.target.closest('[data-qov-forms-open]')){closePopup();window.DF_QPF_FORMS?.open?.();}});
  d.addEventListener('close',closePopup);
  document.body.append(d);try{d.showModal();}catch(_){d.setAttribute('open','');}
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest?.('#dfQualityOverview'))return;
  const open=e.target.closest('[data-qov-open]');
  if(open){const key=open.dataset.qovOpen,kind=kindOf(key);if(kind){const b=bridge();if(window.DFQualityManager?.isOpen?.())b?.openManaged?.(kind,key,'preview');else b?.openPreview?.(kind,key);}return;}
  if(e.target.closest('[data-qov-fix]')){window.DFQualityFix2026?.open?.();return;}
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
