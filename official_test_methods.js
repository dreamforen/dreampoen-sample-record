/* 공정시험법 전용 목록·본문. 기존 품질문서와 결재 자료는 읽거나 수정하지 않습니다. */
(function(global,document){
 'use strict';
 const ROUTE='official-test-methods',VIEW='dfViewOfficialTestMethods';
 const S={rows:[],selected:'',query:'',folder:'all',expanded:new Set(),catalog:{nodes:[],revision:null},tab:'file',font:16,ready:false,loading:false,opened:false,actor:'',client:null,epoch:0,paint:0,urls:[],viewer:null,blob:null,dialog:null,dirty:false,busy:false,flight:null};
 const $=id=>document.getElementById(id),M=()=>global.DFOfficialTestMethodModel;
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clean=value=>String(value??'').trim();
 function session(){try{return {client:typeof dfSupabase!=='undefined'?dfSupabase:null,userId:typeof dfCloudUser!=='undefined'?dfCloudUser?.id||'':''};}catch(_){return {client:null,userId:''};}}
 function legacy(action){try{return action==='view'||dfCloudProfile?.role==='admin'||dfCloudProfile?.access_permissions?.quality_edit===true;}catch(_){return action==='view';}}
 function can(action){const me=session();try{if(typeof dfCloudProfile!=='undefined'&&dfCloudProfile?.active===false)return false;}catch(_){}return !!me.userId&&!!me.client&&(typeof global.dfMenuCan==='function'?global.dfMenuCan('official-test-methods',action,()=>global.dfMenuCan('doc-hub',action,()=>legacy(action))):legacy(action));}
 const repo=()=>M().repository({getSession:session,can});
 function ticket(){return {epoch:S.epoch,actor:S.actor,client:S.client};}
 function valid(t){const me=session();return S.opened&&t.epoch===S.epoch&&t.actor===me.userId&&t.client===me.client&&can('view');}
 function say(message,bad=false){const el=$('dfOtmMessage');if(el){el.textContent=message||'';el.hidden=!message;el.classList.toggle('bad',!!bad);}}
 function disposePreview(){S.paint++;S.viewer?.destroy?.();S.viewer=null;S.blob=null;S.urls.forEach(url=>URL.revokeObjectURL(url));S.urls=[];$('dfOtmReader')?.querySelector('[data-otm-expand-pdf]')?.remove();}
 function url(blob){const result=URL.createObjectURL(blob);S.urls.push(result);return result;}
 function selected(){return S.rows.find(row=>String(row.id)===S.selected)||null;}
 const ALL='all', UNFILED='unfiled';
 const cachedDocuments=new WeakMap();
 function decoded(row){
  if(!cachedDocuments.has(row))cachedDocuments.set(row,M().decode(row));
  return cachedDocuments.get(row);
 }
 function tree(){
  const nodes=new Map(),children=new Map(),docs=new Map(),counts=new Map();
  for(const node of S.catalog.nodes){
   nodes.set(node.id,node);
   const parent=node.parentId||ALL;
   if(!children.has(parent))children.set(parent,[]);
   children.get(parent).push(node);
  }
  function path(id){
   const trail=[];
   for(let node=nodes.get(id);node&&trail.length<3;node=nodes.get(node.parentId))trail.unshift(node);
   return trail;
  }
  function location(row){const id=decoded(row).categoryId;return nodes.has(id)?id:UNFILED;}
  const ordered=S.rows.slice().sort((a,b)=>clean(a.title||a.file_name).localeCompare(clean(b.title||b.file_name),'ko',{numeric:true}));
  for(const row of ordered){
   const id=location(row);if(!docs.has(id))docs.set(id,[]);docs.get(id).push(row);
   if(id!==UNFILED)for(const node of path(id))counts.set(node.id,(counts.get(node.id)||0)+1);
  }
  counts.set(ALL,S.rows.length);counts.set(UNFILED,(docs.get(UNFILED)||[]).length);
  const showUnfiled=S.catalog.hideEmptyUnfiled!==true||docs.has(UNFILED);
  return {nodes,children,docs,counts,path,location,ordered,showUnfiled};
 }
 function hasFolder(id,T){return id===ALL|| (id===UNFILED?T.showUnfiled:T.nodes.has(id));}
 function folderName(id,T){return id===ALL?'전체 목차':id===UNFILED?'미분류':T.nodes.get(id)?.name||'미분류';}
 function fullPath(id,T){return T.path(id).map(n=>n.name).join(' › ')||folderName(id,T);}
 function filtered(T=tree()){
  const q=S.query.toLocaleLowerCase('ko');
  return T.ordered.filter(row=>{const d=decoded(row);return !q||[d.docNo,d.title,row.file_name,d.body,d.note,fullPath(T.location(row),T)].some(value=>String(value||'').toLocaleLowerCase('ko').includes(q));});
 }
 function reveal(id,T){for(const node of T.path(id))S.expanded.add(node.id);if(id===UNFILED)S.expanded.add(id);}
 function chooseFolder(id,T=tree()){
  if(!hasFolder(id,T))id=ALL;
  S.folder=id;S.selected='';S.query='';reveal(id,T);renderList(T);renderReader(T);remember();
 }
 function chooseDocument(id,T=tree()){
  const row=S.rows.find(item=>String(item.id)===id);if(!row)return;
  const keepFile=S.selected===id&&S.tab==='file'&&!!S.blob;
  S.selected=id;S.folder=T.location(row);S.query='';S.tab='file';reveal(S.folder,T);renderList(T);
  if(!keepFile)renderReader(T);
  const heading=$('dfOtmReader')?.querySelector('h2');
  if(heading&&global.matchMedia('(max-width: 800px)').matches){heading.tabIndex=-1;heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'});}
  remember();
 }
 function icon(kind){
  const shape=kind==='folder'?'<path d="M2.5 6.5v-2A1.5 1.5 0 0 1 4 3h5l2 2h9a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5z"/>':'<path d="M6 2.5h8l4 4v15H6z"/><path d="M14 2.5v5h4M9 12h6M9 15.5h6"/>';
  return '<svg aria-hidden="true" class="df-otm-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg>';
 }
 function crumbs(T){
  const ids=[ALL].concat(S.folder===UNFILED?[UNFILED]:T.path(S.folder).map(n=>n.id));
  return '<nav class="df-otm-crumb" aria-label="현재 위치">'+ids.map(id=>'<button type="button" data-otm-folder="'+esc(id)+'">'+esc(folderName(id,T))+'</button>').join('<span aria-hidden="true">›</span>')+'</nav>';
 }
 function uploadDestination(T){return T.nodes.has(S.folder)?S.folder:'';}
 const folderInputId=id=>'dfOtmFolderFiles-'+id;
 function dropAttributes(id){
  if(!can('create')||!can('upload'))return '';
  return 'data-otm-drop-folder="'+esc(id)+'" data-df-drop-input="'+esc(folderInputId(id))+'"';
 }
 let inputCatalog=null;
 function syncFolderInputs(writable,blocked){
  const bank=$('dfOtmFolderInputs'),catalog=writable?S.catalog:null;
  if(catalog!==inputCatalog){
   const fragment=document.createDocumentFragment();
   // The shared drop handler forwards the files to the input named by the hovered row.
   // A folder's input keeps its destination even if the selected document changes.
   if(catalog)for(const id of [UNFILED,...catalog.nodes.map(node=>node.id)]){
    const input=document.createElement('input');
    input.type='file';input.multiple=true;input.id=folderInputId(id);
    input.dataset.dfDrop='off';input.dataset.folder=id;fragment.append(input);
   }
   bank.replaceChildren(fragment);inputCatalog=catalog;
  }
  for(const input of bank.children)if(input.disabled!==blocked)input.disabled=blocked;
 }
 function bindFolderUploads(host){
  $('dfOtmFolderInputs').addEventListener('change',event=>{
   const input=event.target;if(!input.dataset.folder)return;
   const files=Array.from(input.files||[]);input.value='';
   uploadFiles(files,input.dataset.folder);
  });
  // Standalone hosts without the application's shared file-drop handler.
  if(global.DF_FILE_DROP?.helpers?.deliver)return;
  let hovered=null;
  function highlight(zone){
   if(hovered===zone)return;
   hovered?.classList.remove('df-file-drop-active');hovered=zone;zone?.classList.add('df-file-drop-active');
  }
  function target(event){
   if(!Array.from(event.dataTransfer?.types||[]).includes('Files')&&!event.dataTransfer?.files?.length)return null;
   return event.target.closest?.('[data-otm-drop-folder]');
  }
  for(const type of ['dragenter','dragover'])host.addEventListener(type,event=>{
   const zone=target(event);
   if(!zone){highlight(null);return;}
   event.preventDefault();
   const enabled=S.ready&&!S.loading&&!S.busy&&can('create')&&can('upload');
   event.dataTransfer.dropEffect=enabled?'copy':'none';highlight(enabled?zone:null);
  });
  host.addEventListener('dragleave',event=>{if(hovered&&!hovered.contains(event.relatedTarget))highlight(null);});
  host.addEventListener('drop',event=>{
   const zone=target(event);highlight(null);if(!zone)return;
   event.preventDefault();uploadFiles(event.dataTransfer.files,zone.dataset.otmDropFolder);
  });
  global.addEventListener('dragend',()=>highlight(null));
  global.addEventListener('blur',()=>highlight(null));
 }
 function remember(){
  const guard=global.DF_NAVIGATION_GUARD;if(!guard?.changed)return;
  // Replace a new selection in place; the guard separately persists same-screen filters.
  guard.changed({replace:true});guard.changed({persist:true});
 }
 function init(){
  const host=$('dfOfficialTestMethodsHost');if(!host||host.dataset.ready)return;
  host.dataset.ready='1';host.className='df-otm';
  host.innerHTML=`<header class="df-otm-head"><div class="df-otm-heading"><button type="button" class="company-btn secondary" data-otm-back aria-label="품질문서 목록으로 뒤로가기">뒤로가기</button><h1>공정시험법</h1></div>
   <div class="df-otm-head-actions"><span id="dfOtmUploadTarget" class="df-otm-upload-target"></span><span class="df-otm-upload df-otm-pick-wrap" id="dfOtmUpload" data-df-drop-input="dfOtmFiles" data-df-drop-trigger="dfOtmFiles"><button type="button" class="company-btn primary" data-otm-pick>PDF 업로드</button><input id="dfOtmFiles" type="file" accept=".pdf,application/pdf" multiple data-df-drop="off" tabindex="-1" aria-label="공정시험법 PDF 파일 선택"></span><button type="button" class="company-btn secondary" data-otm-refresh>새로고침</button><button type="button" class="company-btn secondary danger" data-otm-delete-all>전체 문서 삭제</button></div></header>
   <div id="dfOtmMessage" class="df-otm-message" role="status" aria-live="polite" hidden></div>
   <div class="df-otm-layout"><aside class="df-otm-sidebar"><div class="df-otm-sidebar-head"><h2>목차</h2><span id="dfOtmCount" class="df-otm-list-count"></span></div><div class="df-otm-search"><input id="dfOtmSearch" type="search" aria-label="공정시험법 목차 검색" placeholder="분류명 · 문서명 검색"></div><p id="dfOtmDropHint" class="df-otm-drop-hint" hidden>PDF 여러 개를 원하는 분류명 위에 놓으세요.</p><nav id="dfOtmList" class="df-otm-list" aria-label="공정시험법 목차"></nav></aside>
   <main id="dfOtmReader" class="df-otm-reader" aria-label="공정시험법 내용"></main></div>
   <div id="dfOtmFolderInputs" hidden></div><dialog id="dfOtmDialog" class="df-otm-dialog" aria-labelledby="dfOtmFormTitle"></dialog>`;
  bindFolderUploads(host);
  host.addEventListener('click',event=>{
   const b=event.target.closest('button');if(!b||b.disabled)return;
   if(b.hasAttribute('data-otm-back')){if(!discard())return;const navigate=global.DF_NAVIGATION_GUARD?.navigate||global.v62ShowOnly;if(navigate&&navigate('quality',{replace:true})!==false)close();}
   else if(b.hasAttribute('data-otm-refresh')){if(!S.busy)refresh();}
   else if(b.hasAttribute('data-otm-delete-all'))removeAll();
   else if(b.hasAttribute('data-otm-delete-unfiled'))removeFolder(UNFILED);
   else if(b.dataset.otmDeleteCategory)removeFolder(b.dataset.otmDeleteCategory);
   else if(b.dataset.otmToggle){const id=b.dataset.otmToggle;if(S.expanded.has(id))S.expanded.delete(id);else S.expanded.add(id);renderList();$('dfOtmList').querySelector('[data-otm-toggle="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});remember();}
   else if(b.dataset.otmFolder)chooseFolder(b.dataset.otmFolder);
   else if(b.hasAttribute('data-otm-folder-picker'))pick();
   else if(b.dataset.otmId)chooseDocument(b.dataset.otmId);
   else if(b.hasAttribute('data-otm-add'))showEditor('add');
   else if(b.hasAttribute('data-otm-rename'))showEditor('rename');
   else if(b.hasAttribute('data-otm-edit'))showEditor('document');
   else if(b.hasAttribute('data-otm-cancel'))closeEditor();
   else if(b.dataset.otmTab){S.tab=b.dataset.otmTab;renderReader();remember();}
   else if(b.hasAttribute('data-otm-delete'))removeSelected();
   else if(b.hasAttribute('data-otm-download'))download(selected());
   else if(b.hasAttribute('data-otm-print'))printSelected();
   else if(b.dataset.otmHistory!==undefined)previewHistory(Number(b.dataset.otmHistory));
   else if(b.dataset.otmHistoryDownload!==undefined){const row=selected(),history=decoded(row).history[Number(b.dataset.otmHistoryDownload)];if(history)download({...row,...history});}
   else if(b.dataset.otmFont){S.font=Math.max(12,Math.min(24,S.font+Number(b.dataset.otmFont)));const article=$('dfOtmReader')?.querySelector('.df-otm-document');article?.style.setProperty('--df-otm-body-size',S.font+'px');remember();}
  });
  const zone=$('dfOtmUpload'),input=$('dfOtmFiles');
  function pick(){if(S.ready&&!S.loading&&!S.busy&&can('create')&&can('upload'))input.click();}
  zone.addEventListener('click',event=>{if(event.target!==input)pick();});
  $('dfOtmDialog').addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
  zone.addEventListener('dragover',event=>{event.preventDefault();if(S.ready&&!S.loading&&!S.busy&&can('create')&&can('upload'))zone.classList.add('is-dragging');});
  zone.addEventListener('dragleave',()=>zone.classList.remove('is-dragging'));
  zone.addEventListener('drop',event=>{event.preventDefault();zone.classList.remove('is-dragging');uploadFiles(event.dataTransfer?.files);});
  input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';uploadFiles(files);};
  $('dfOtmSearch').addEventListener('input',event=>{S.query=event.target.value.trim();paintFiltered();});
 }
 function updateActions(){
  const host=$('dfOfficialTestMethodsHost');if(!host?.dataset.ready)return;
  const writable=can('create')&&can('upload'),blocked=!S.ready||S.loading||S.busy;
  syncFolderInputs(writable,blocked);$('dfOtmDropHint').hidden=!writable;
  const folderPicker=host.querySelector('[data-otm-folder-picker]');
  if(folderPicker){folderPicker.hidden=!writable;folderPicker.disabled=blocked||!writable;}
  const zone=$('dfOtmUpload'),input=$('dfOtmFiles'),pick=host.querySelector('[data-otm-pick]');
  zone.hidden=!writable;zone.setAttribute('aria-disabled',String(blocked));$('dfOtmUploadTarget').hidden=!writable;
  input.disabled=blocked||!writable;pick.disabled=blocked||!writable;
  const all=host.querySelector('[data-otm-delete-all]');all.hidden=!can('delete');all.disabled=blocked||!S.rows.length;
  host.querySelector('[data-otm-refresh]').disabled=S.loading||S.busy;
  for(const [selector,permission] of [['[data-otm-delete],[data-otm-delete-unfiled],[data-otm-delete-category]','delete'],['[data-otm-add]','create'],['[data-otm-rename],[data-otm-edit]','update']]){
   for(const el of host.querySelectorAll(selector)){el.hidden=!can(permission);el.disabled=blocked||el.hidden;}
  }
 }
 function treeDoc(row,depth){
  const active=String(row.id)===S.selected,title=row.title||row.file_name||'공정시험법';
  return `<button type="button" class="df-otm-tree-doc ${active?'selected':''}" style="--depth:${depth}" data-otm-id="${esc(row.id)}" aria-current="${active}">${icon('doc')}<span class="df-otm-label">${esc(title)}</span></button>`;
 }
 function treeBranch(id,depth,T){
  const name=folderName(id,T),expanded=S.expanded.has(id),active=id===S.folder&&!S.selected;
  const children=T.children.get(id)||[],docs=T.docs.get(id)||[],hasChildren=children.length||docs.length;
  const disclosure=hasChildren?`<button type="button" class="df-otm-toggle" data-otm-toggle="${esc(id)}" aria-label="${esc(name)} ${expanded?'접기':'펼치기'}" aria-expanded="${expanded}">${expanded?'−':'+'}</button>`:'<span class="df-otm-toggle" aria-hidden="true"></span>';
  const line=`<div class="df-otm-branch ${active?'selected':''}" style="--depth:${depth}" ${dropAttributes(id)}>${disclosure}<button type="button" class="df-otm-folder ${active?'selected':''}" data-otm-folder="${esc(id)}" data-otm-level="${id===UNFILED?0:depth+1}" aria-current="${active}">${icon('folder')}<span class="df-otm-label">${esc(name)}</span><span class="df-otm-count">${T.counts.get(id)||0}</span></button></div>`;
  return line+(expanded?children.map(n=>treeBranch(n.id,depth+1,T)).join('')+docs.map(row=>treeDoc(row,depth+1)).join(''):'');
 }
 function searchResult(attr,id,title,sub,kind,level){
  return `<button type="button" class="df-otm-search-result" ${attr}="${esc(id)}"${level?' data-otm-level="'+level+'"':''} ${kind==='folder'?dropAttributes(id):''}>${icon(kind)}<span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span></button>`;
 }
 function renderList(T=tree()){
  const list=$('dfOtmList');if(!list)return;
  $('dfOtmSearch').value=S.query;
  if(S.query){
   const q=S.query.toLocaleLowerCase('ko');
   const folders=[...T.nodes.values()].filter(n=>fullPath(n.id,T).toLocaleLowerCase('ko').includes(q));
   if(T.showUnfiled&&'미분류'.includes(q))folders.push({id:UNFILED,name:'미분류'});
   const rows=filtered(T);$('dfOtmCount').textContent='검색 '+(rows.length+folders.length)+'건';
   list.innerHTML=folders.map(n=>searchResult('data-otm-folder',n.id,n.name,fullPath(n.parentId||ALL,T),'folder',T.path(n.id).length)).join('')+
    rows.map(row=>searchResult('data-otm-id',row.id,row.title||row.file_name,fullPath(T.location(row),T),'doc')).join('')||'<p class="df-otm-empty">검색 결과가 없습니다.</p>';
  }else{
   $('dfOtmCount').textContent='문서 '+S.rows.length+'건';
   const active=S.folder===ALL&&!S.selected;
   list.innerHTML=`<div class="df-otm-branch ${active?'selected':''}" style="--depth:0"><span class="df-otm-toggle" aria-hidden="true"></span><button type="button" data-otm-folder="all" class="df-otm-folder ${active?'selected':''}" aria-current="${active}">${icon('folder')}<span class="df-otm-label">전체 목차</span><span class="df-otm-count">${S.rows.length}</span></button></div>`+
    (T.children.get(ALL)||[]).map(n=>treeBranch(n.id,0,T)).join('')+(T.showUnfiled?treeBranch(UNFILED,0,T):'');
  }
  const destination=uploadDestination(T)||UNFILED,path=fullPath(destination,T);
  $('dfOtmUploadTarget').textContent='업로드 위치 · '+(destination===UNFILED&&!T.showUnfiled?'분류 미지정':folderName(destination,T));$('dfOtmUploadTarget').title=path;
  $('dfOtmUpload').title=path+'에 PDF 업로드 · 여러 파일 선택 또는 끌어놓기 · 파일당 50MB 이하';
  $('dfOtmFiles').setAttribute('aria-label',path+'에 업로드할 PDF 파일 선택');updateActions();
 }
 function paintFiltered(){renderList();remember();}
 function overview(T){
  const id=S.folder,name=folderName(id,T),children=T.children.get(id)||[],rows=T.docs.get(id)||[],depth=T.path(id).length;
  const kind=['대분류','중분류','소분류'][depth];
  const actions=(id!==UNFILED&&kind&&can('create')?`<button type="button" class="company-btn secondary" data-otm-add>+ ${kind} 추가</button>`:'')+
   (T.nodes.has(id)&&can('update')?'<button type="button" class="company-btn secondary" data-otm-rename>분류명 수정</button>':'')+
   (T.nodes.has(id)&&can('delete')?'<button type="button" class="company-btn secondary danger" data-otm-delete-category="'+esc(id)+'">분류 삭제</button>':'')+
   (id===UNFILED&&!rows.length&&can('delete')?'<button type="button" class="company-btn secondary danger" data-otm-delete-unfiled>미분류 삭제</button>':'');
  function child(key){
   return `<button type="button" class="df-otm-overview-row" data-otm-folder="${esc(key)}" ${dropAttributes(key)}>${icon('folder')}<span class="df-otm-label">${esc(folderName(key,T))}</span><span class="df-otm-count">문서 ${T.counts.get(key)||0}건</span></button>`;
  }
  function doc(row){
   return `<button type="button" class="df-otm-overview-row" data-otm-id="${esc(row.id)}">${icon('doc')}<span class="df-otm-label">${esc(row.title||row.file_name)}</span>${row.doc_no?'<span class="df-otm-count">'+esc(row.doc_no)+'</span>':''}</button>`;
  }
  const contents=children.map(n=>child(n.id)).join('')+(id===ALL&&T.showUnfiled?child(UNFILED):'')+rows.map(doc).join('');
  let empty='이 분류에 등록된 문서가 없습니다.';
  if(id===UNFILED)empty='분류할 문서가 없습니다.';
  const placement=id!==ALL&&can('create')&&can('upload')?`<button type="button" class="df-otm-folder-picker" data-otm-folder-picker ${dropAttributes(id)}>이 분류에 PDF 끌어놓기 또는 파일 선택 <span>여러 파일 가능</span></button>`:'';
  const help=id===UNFILED&&rows.length&&can('delete')?
   '<p class="df-otm-form-context">'+(S.catalog.hideEmptyUnfiled?'문서를 모두 분류하면 미분류가 목차에서 사라집니다.':'문서를 모두 다른 분류로 옮기면 미분류를 삭제할 수 있습니다.')+'</p>':'';
  return `<section class="df-otm-overview"><div class="df-otm-overview-head"><h2>${esc(name)}</h2><div class="df-otm-actions">${actions}</div></div>${help}${placement}<div class="df-otm-overview-list">${contents||'<p class="df-otm-empty">'+empty+'</p>'}</div></section>`;
 }
 function previewCategoryBatch(edit){
  const plan=M().planCategories(edit.catalog,edit.id,$('dfOtmName').value);
  const counts=['추가할 분류 '+plan.names.length+'개'];
  if(plan.duplicates.length)counts.push('중복 제외 '+plan.duplicates.length+'개');
  if(plan.invalid.length)counts.push('수정할 줄 '+plan.invalid.length+'개');
  $('dfOtmBulkStatus').textContent=counts.join(' · ');
  const details=$('dfOtmBulkDetails');
  details.innerHTML=plan.invalid.map(line=>'<li>'+line+'번째 줄 · 분류명을 80자 이하로 줄여주세요.</li>').join('')+
   plan.duplicates.map(item=>'<li>'+item.line+'번째 줄 · '+esc(item.name)+' ('+(item.existing?'이미 등록됨':'반복 입력')+')</li>').join('');
  details.hidden=!details.childElementCount;
  const submit=$('dfOtmForm').querySelector('[type=submit]');
  submit.disabled=!plan.names.length||!!plan.invalid.length;
  submit.textContent=plan.names.length?plan.names.length+'개 추가':'추가';
  return plan;
 }
 function showEditor(mode){
  const T=tree(),row=selected(),id=S.folder;
  if(!S.ready||S.busy||S.loading||!can(mode==='add'?'create':'update'))return;
  if(mode==='add'&&(id===UNFILED||T.path(id).length>=3)||mode==='rename'&&!T.nodes.has(id)||mode==='document'&&!row)return;
  const dialog=$('dfOtmDialog'),isDocument=mode==='document';
  const descriptor=mode==='add'?['대분류','중분류','소분류'][T.path(id).length]+' 추가':mode==='rename'?'분류명 수정':'문서 정보 수정';
  const parent=mode==='rename'?(T.nodes.get(id).parentId||ALL):id;
  const value=isDocument?decoded(row).title:mode==='rename'?T.nodes.get(id).name:'';
  const options=['<option value="">미분류</option>'];
  function appendOptions(parentId){
   for(const child of T.children.get(parentId)||[]){
    options.push('<option value="'+esc(child.id)+'"'+(T.location(row)===child.id?' selected':'')+'>'+esc(fullPath(child.id,T))+'</option>');appendOptions(child.id);
   }
  }
  if(isDocument)appendOptions(ALL);
  const batch=mode==='add'&&id!==ALL;
  S.dialog={mode,id,row,catalog:S.catalog,batch};S.dirty=false;
  dialog.innerHTML=`<form id="dfOtmForm"><h2 id="dfOtmFormTitle">${esc(descriptor)}</h2>
   ${isDocument?'':'<p class="df-otm-form-context">상위 위치 · '+esc(fullPath(parent,T))+'</p>'}
   <label for="dfOtmName">${isDocument?'문서 제목':'분류명'}</label>
   ${batch?'<p class="df-otm-bulk-help" id="dfOtmBulkHelp">분류명을 한 줄에 하나씩 입력하거나 붙여넣으세요. 빈 줄과 중복 이름은 건너뜁니다.</p><textarea id="dfOtmName" name="name" rows="7" required aria-describedby="dfOtmBulkHelp dfOtmBulkStatus" placeholder="첫 번째 분류명&#10;두 번째 분류명"></textarea><p id="dfOtmBulkStatus" class="df-otm-bulk-summary" role="status"></p><ul id="dfOtmBulkDetails" class="df-otm-bulk-details" hidden></ul>':
    `<input id="dfOtmName" name="name" type="text" autocomplete="off" required maxlength="${isDocument?300:80}" value="${esc(value)}">`}
   ${isDocument?'<label for="dfOtmDestination">문서 분류</label><select id="dfOtmDestination" name="destination">'+options.join('')+'</select>':''}
   <p id="dfOtmFormError" class="df-otm-form-error" role="alert" hidden></p>
   <footer class="df-otm-actions"><button type="button" class="company-btn secondary" data-otm-cancel>취소</button><button type="submit" class="company-btn primary">저장</button></footer></form>`;
  $('dfOtmForm').addEventListener('input',()=>{
   S.dirty=true;$('dfOtmFormError').hidden=true;
   if(batch)previewCategoryBatch(S.dialog);
  });
  $('dfOtmForm').addEventListener('submit',saveEditor);
  if(batch)previewCategoryBatch(S.dialog);
  dialog.showModal();$('dfOtmName').focus();$('dfOtmName').select();
 }
 function closeEditor(force=false){
  if(!S.dialog)return true;
  if(!force&&S.busy)return false;
  const dialog=$('dfOtmDialog');dialog?.close();dialog?.replaceChildren();S.dialog=null;S.dirty=false;return true;
 }
 async function saveEditor(event){
  event.preventDefault();const edit=S.dialog;
  if(!edit||S.busy||!S.ready||S.loading)return;
  const t=ticket(),form=$('dfOtmForm'),errorBox=$('dfOtmFormError');
  const name=$('dfOtmName').value.trim(),destination=$('dfOtmDestination')?.value||'';
  const plan=edit.batch?previewCategoryBatch(edit):null;
  if(plan&&(!plan.names.length||plan.invalid.length))return;
  if(!name){errorBox.textContent=edit.mode==='document'?'문서 제목을 입력해주세요.':'분류명을 입력해주세요.';errorBox.hidden=false;$('dfOtmName').focus();return;}
  S.busy=true;updateActions();for(const control of form.elements)control.disabled=true;
  try{
   let catalog,updated;
   if(edit.batch)catalog=await repo().addCategories(edit.catalog,edit.id,$('dfOtmName').value);
   else if(edit.mode==='add')catalog=await repo().addCategory(edit.catalog,edit.id===ALL?'':edit.id,name);
   else if(edit.mode==='rename')catalog=await repo().renameCategory(edit.catalog,edit.id,name);
   else updated=await repo().updateDocument(edit.row,{title:name,categoryId:destination});
   if(!valid(t))return;
   closeEditor(true);S.busy=false;
   if(catalog){
    S.catalog=catalog;
    const openChild=edit.mode==='add'&&(!plan||plan.names.length===1);
    chooseFolder(openChild?catalog.nodes.at(-1).id:edit.id);
   }else{
    S.rows=S.rows.map(r=>r.id===updated.id?updated:r);
    const T=tree();S.folder=T.location(updated);S.query='';reveal(S.folder,T);
    const heading=$('dfOtmReader')?.querySelector('h2'),location=$('dfOtmReader')?.querySelector('.df-otm-crumb');
    if(heading&&location){heading.textContent=updated.title;location.outerHTML=crumbs(T);renderList(T);}
    else{renderList(T);renderReader(T);}
    remember();
   }
   say(plan?'분류 '+plan.names.length+'개를 추가했습니다.':edit.mode==='document'?'문서 제목과 분류를 저장했습니다.':'분류를 저장했습니다.');
  }catch(error){
   if(valid(t)&&S.dialog===edit){
    let message=error.message||'변경사항을 저장하지 못했습니다.';
    if(error.code==='CONFLICT'){
     message+=' 창을 닫고 새로고침해주세요.';
     if(edit.batch){
      try{
       const latest=await repo().catalog();
       if(!valid(t)||S.dialog!==edit)return;
       if(latest.nodes.some(node=>node.id===edit.id)){
        S.catalog=latest;edit.catalog=latest;
        const T=tree();renderList(T);renderReader(T);
        form.querySelector('.df-otm-form-context').textContent='상위 위치 · '+fullPath(edit.id,T);
        message='목차가 변경되어 최신 분류 목록을 반영했습니다. 추가할 이름을 확인한 뒤 다시 저장해주세요.';
       }
      }catch(_){/* Keep the entered names available for retry. */}
     }
    }
    errorBox.textContent=message;errorBox.hidden=false;
   }
  }finally{
   if(valid(t)){
    S.busy=false;for(const control of form.elements)control.disabled=false;
    if(edit.batch&&S.dialog===edit)previewCategoryBatch(edit);
    updateActions();
   }
  }
 }
 function bodyHtml(body){
  const paragraphs=String(body||'').replace(/\r\n?/g,'\n').split('\n');let heading=0;
  return paragraphs.map(line=>{const text=line.trim();if(!text)return '<p aria-hidden="true">&nbsp;</p>';if(/^(?:제\s*\d+\s*[장절조]|\d+(?:\.\d+){0,3}[.)]?\s+|[가-하][.)]\s+)/.test(text)&&text.length<100)return `<h3 class="df-otm-body-heading" id="dfOtmSection${++heading}">${esc(text)}</h3>`;return `<p>${esc(line)}</p>`;}).join('');
 }
 function renderReader(T=tree()){
  disposePreview();const host=$('dfOtmReader'),row=selected();if(!host)return;
  if(!row){host.innerHTML=S.ready?crumbs(T)+overview(T):'<div class="df-otm-empty">공정시험법을 불러오는 중입니다.</div>';updateActions();return;}
  const d=decoded(row),fileAllowed=!!row.storage_path;if(S.tab==='file'&&!fileAllowed)S.tab='body';if(S.tab==='body'&&!clean(d.body)&&fileAllowed)S.tab='file';
  const tabs=(fileAllowed&&clean(d.body))||d.history.length;
  host.innerHTML=crumbs(T)+`<article class="df-otm-document" style="--df-otm-body-size:${S.font}px"><header class="df-otm-document-head"><h2>${esc(d.title||row.file_name||'공정시험법')}</h2>${row.file_name?`<div class="df-otm-doc-meta">원본 파일 · ${esc(row.file_name)}</div>`:''}</header>${tabs?`<nav class="df-otm-tabs" aria-label="문서 보기">${fileAllowed?`<button type="button" data-otm-tab="file" aria-selected="${S.tab==='file'}">원본 파일</button>`:''}${clean(d.body)?`<button type="button" data-otm-tab="body" aria-selected="${S.tab==='body'}">기존 본문</button>`:''}${d.history.length?`<button type="button" data-otm-tab="history" aria-selected="${S.tab==='history'}">이전 파일 ${d.history.length}</button>`:''}</nav>`:''}<div class="df-otm-tools"><div>${S.tab==='body'?'<button type="button" class="company-btn secondary" data-otm-font="-1" aria-label="본문 글자 줄이기">가−</button><button type="button" class="company-btn secondary" data-otm-font="1" aria-label="본문 글자 키우기">가＋</button>':''}</div><div><button type="button" class="company-btn secondary" data-otm-edit>제목·분류 수정</button>${fileAllowed?'<button type="button" class="company-btn secondary" data-otm-download>원본 다운로드</button>':''}<button type="button" class="company-btn secondary" data-otm-print>인쇄 / PDF</button><button type="button" class="company-btn secondary danger" data-otm-delete>삭제</button></div></div><section class="df-otm-content" id="dfOtmContent"></section></article>`;
  const content=$('dfOtmContent');
  if(S.tab==='body')content.innerHTML=d.body?`<div class="df-otm-body-text">${bodyHtml(d.body)}</div>`:'<div class="df-otm-empty">본문이 없습니다. 원본 파일로 확인해주세요.</div>';
  else if(S.tab==='file')showFile(row,content);
  else content.innerHTML=d.history.length?`<ul class="df-otm-history">${d.history.slice().reverse().map((file,index)=>`<li><div><strong>${esc(file.file_name)}</strong><span>개정 ${esc(file.version||'0')} · ${esc(String(file.replaced_at||'').slice(0,10))}</span></div><div><button type="button" class="company-btn secondary" data-otm-history="${d.history.length-1-index}">보기</button><button type="button" class="company-btn secondary" data-otm-history-download="${d.history.length-1-index}">다운로드</button></div></li>`).join('')}</ul>`:'<div class="df-otm-empty">이전 파일이 없습니다.</div>';
  updateActions();
 }
 function openLargePdf(pdf,name){
  const popup=global.open('about:blank','_blank');
  if(!popup){say('새 창을 열 수 없습니다. 브라우저에서 이 사이트의 팝업을 허용해주세요.',true);return;}
  try{
   popup.opener=null;
   const doc=popup.document;
   doc.documentElement.lang='ko';doc.title=name+' · 공정시험법';
   const viewport=doc.createElement('meta');viewport.name='viewport';viewport.content='width=device-width, initial-scale=1';doc.head.append(viewport);
   const frame=doc.createElement('iframe');frame.title=name+' 크게 보기';
   frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0';
   // The new window owns its URL so the PDF stays readable when the original preview closes.
   frame.src=popup.URL.createObjectURL(pdf)+'#view=FitH';
   doc.body.replaceChildren(frame);
  }catch(error){popup.close();say('PDF를 새 창에 표시하지 못했습니다. 다시 시도해주세요.',true);}
 }
 async function showFile(row,host){
  const t=ticket(),paint=S.paint;host.classList.add('df-otm-preview');host.innerHTML='<div class="df-otm-empty">원본 파일을 불러오는 중입니다.</div>';
  try{
   const blob=await repo().file(row);if(!valid(t)||paint!==S.paint||!host.isConnected)return;S.blob=blob;host.replaceChildren();
   const extension=clean(row.file_name).split('.').pop().toLowerCase();
   if(extension==='pdf'){
    const pdf=blob.type==='application/pdf'?blob:new Blob([blob],{type:'application/pdf'});
    const frame=document.createElement('iframe');frame.className='df-otm-pdf';frame.title=row.file_name+' 미리보기';frame.src=url(pdf);host.append(frame);
    const expand=document.createElement('button');expand.type='button';expand.className='company-btn secondary';
    expand.dataset.otmExpandPdf='';expand.textContent='새 창으로 크게 보기';
    expand.onclick=()=>{if(valid(t)&&paint===S.paint)openLargePdf(pdf,row.file_name);};
    host.closest('.df-otm-document').querySelector('.df-otm-tools > div:last-child').prepend(expand);
   }else if(['png','jpg','jpeg'].includes(extension)){
    const image=document.createElement('img');image.className='df-otm-image';image.alt=row.file_name;image.src=url(blob);host.append(image);
   }else if(extension==='hwpx'){
    if(!global.DF_HWPX_PREVIEW?.render)throw Error('HWPX 미리보기를 불러오지 못했습니다. 새로고침 후 다시 확인해주세요.');
    const viewer=await global.DF_HWPX_PREVIEW.render(blob,{name:row.file_name});if(!valid(t)||paint!==S.paint){viewer.destroy();return;}S.viewer=viewer;host.append(viewer.element);
   }else if(extension==='hwp'){
    if(!global.XLSX?.CFB)throw Error('한글 파일을 미리볼 수 없습니다. 원본 다운로드를 이용해주세요.');
    const cfb=global.XLSX.CFB.read(new Uint8Array(await blob.arrayBuffer()),{type:'array'});if(!valid(t)||paint!==S.paint)return;
    const entry=cfb.FileIndex.find(item=>item.name==='PrvImage'),bytes=new Uint8Array(entry?.content||[]);
    const mime=bytes[0]===137&&bytes[1]===80?'image/png':bytes[0]===255&&bytes[1]===216?'image/jpeg':bytes[0]===66&&bytes[1]===77?'image/bmp':'';
    const note=document.createElement('p');note.textContent='한글 내장 미리보기 · 전체 문서는 원본 다운로드로 확인하세요.';host.append(note);
    if(mime){const image=document.createElement('img');image.className='df-otm-image';image.alt=row.file_name+' 첫 페이지';image.src=url(new Blob([bytes],{type:mime}));host.append(image);}
    else{const entry=cfb.FileIndex.find(item=>item.name==='PrvText');if(!entry?.content?.length)throw Error('내장 미리보기가 없는 한글 파일입니다. 원본 다운로드를 이용해주세요.');const pre=document.createElement('pre');pre.className='df-otm-hwp-text';pre.textContent=new TextDecoder('utf-16le').decode(new Uint8Array(entry.content)).replace(/\u0000/g,'');host.append(pre);}
   }else{
    const text=await extractText(blob,row.file_name);if(!valid(t)||paint!==S.paint)return;
    const pre=document.createElement('pre');pre.className='df-otm-hwp-text';pre.textContent=text||'본문을 확인할 수 없습니다. 원본 다운로드를 이용해주세요.';host.append(pre);
   }
  }catch(error){if(valid(t)&&paint===S.paint){host.replaceChildren();const message=document.createElement('div');message.className='df-otm-empty';message.textContent=error.message||'미리보기를 열지 못했습니다. 원본 다운로드를 이용해주세요.';host.append(message);}}
 }
 async function extractText(blob,name){
  const extension=clean(name).split('.').pop().toLowerCase();
  if(extension==='txt')return blob.text();
  if(extension==='hwp')throw Error('HWP 파일의 전체 본문은 한글에서 복사해 넣거나 HWPX·PDF 파일로 가져와주세요. 원본 HWP는 그대로 보관됩니다.');
  if(extension==='pdf'){
   const pdfjs=await import(new URL('assets/pdf.min.mjs',document.baseURI).href);pdfjs.GlobalWorkerOptions.workerSrc=new URL('assets/pdf.worker.min.mjs',document.baseURI).href;
   const task=pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer())});let pdf;
   try{pdf=await task.promise;if(pdf.numPages>500)throw Error('본문 가져오기는 500쪽 이하 문서에서 사용할 수 있습니다.');const texts=[];for(let page=1;page<=pdf.numPages;page++){const content=await(await pdf.getPage(page)).getTextContent();texts.push(content.items.map(item=>item.str+(item.hasEOL?'\n':' ')).join(''));if(texts.join('').length>1024*1024)throw Error('본문이 길어 원본 파일 보기로 이용해주세요.');}const result=texts.join('\n\n');if(!result.trim())throw Error('이미지로 저장된 PDF입니다. 원본 파일로 보거나 본문을 직접 입력해주세요.');return result;}finally{await pdf?.destroy?.();}
  }
  if(['hwpx','docx'].includes(extension)){
   if(!global.JSZip)throw Error('문서 읽기 기능을 불러오지 못했습니다.');const zip=await global.JSZip.loadAsync(blob),names=Object.keys(zip.files).filter(name=>extension==='hwpx'?/^Contents\/section\d+\.xml$/.test(name):name==='word/document.xml').sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));let total=0;const out=[];
   for(const name of names){const item=zip.file(name),size=item?._data?.uncompressedSize;if(size>8*1024*1024)throw Error('본문을 직접 입력하거나 원본 파일을 이용해주세요.');const text=await item.async('string');total+=text.length;if(total>8*1024*1024)throw Error('본문이 긴 문서입니다. 원본 파일로 이용해주세요.');const xml=new DOMParser().parseFromString(text,'application/xml');if(xml.querySelector('parsererror'))throw Error('문서 본문을 읽을 수 없습니다.');const paragraphs=Array.from(xml.getElementsByTagNameNS('*','p'));out.push(...paragraphs.map(p=>Array.from(p.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join('')));}
   return out.join('\n');
  }
  throw Error('본문 가져오기는 PDF·HWPX·DOCX·TXT에서 사용할 수 있습니다.');
 }
 async function refresh(){
  init();const t=ticket();if(S.loading&&S.flight)return S.flight;S.loading=true;S.ready=false;updateActions();say('공정시험법을 불러오는 중입니다.');
  const flight=(async()=>{
   try{
    const store=repo(),[catalog,rows]=await Promise.all([store.catalog(),store.list()]);
    if(!valid(t))return false;
    S.catalog=catalog;S.rows=rows;S.ready=true;
    const T=tree(),row=selected();
    if(row){S.folder=T.location(row);reveal(S.folder,T);}else if(S.selected||!hasFolder(S.folder,T)){S.selected='';S.folder=ALL;}
    renderList(T);renderReader(T);say('');return true;
   }catch(error){if(valid(t))say(error.message||'공정시험법을 불러오지 못했습니다.',true);return false;}
   finally{if(valid(t)){S.loading=false;updateActions();}if(S.flight===flight)S.flight=null;}
  })();S.flight=flight;return flight;
 }
 function resetWorkspace(){
  S.rows=[];S.catalog={nodes:[],revision:null};S.selected='';S.folder=ALL;S.expanded.clear();S.query='';S.tab='file';S.font=16;
  for(const id of ['dfOtmReader','dfOtmList','dfOtmCount','dfOtmUploadTarget'])$(id)?.replaceChildren();
  if($('dfOtmSearch'))$('dfOtmSearch').value='';if($('dfOtmUpload'))$('dfOtmUpload').title='';
  if($('dfOtmFiles'))$('dfOtmFiles').setAttribute('aria-label','공정시험법 PDF 파일 선택');say('');
 }
 async function open(){
  const me=session();if(!me.userId||!me.client||!can('view'))return;
  init();if(S.actor!==me.userId||S.client!==me.client){close(true);S.actor=me.userId;S.client=me.client;resetWorkspace();}
  S.opened=true;await refresh();
 }
 function go(){if(global.v62ShowOnly?.(ROUTE)===false)return;if(!global.DF_NAVIGATION_GUARD)open();}
 function close(force=false){if(!force&&!discard())return false;closeEditor(true);S.opened=false;S.epoch++;S.loading=false;S.ready=false;S.flight=null;disposePreview();S.dirty=false;S.busy=false;updateActions();return true;}
 function discard(){
  if(S.busy){say('저장 중입니다. 완료된 뒤 이동해주세요.',true);return false;}
  if(S.dirty&&!global.confirm('수정 중인 내용을 저장하지 않고 이동할까요?'))return false;
  return closeEditor();
 }
 function batchMessage(result,total,action){
  const done=action==='등록'?result.saved.length:result.deleted.length,failed=result.failed.length;
  const parts=[`${action} ${done}개 / 전체 ${total}개`];
  if(failed)parts.push('실패 '+failed+'개: '+result.failed.slice(0,5).map(item=>(item.name||item.title||item.id)+' ('+(item.error?.message||'처리 실패')+')').join(', '));
  if(result.stopped)parts.push('권한 또는 로그인이 변경되어 남은 작업을 중단했습니다.');
  if(result.warnings.length)parts.push([...new Set(result.warnings)].join(' '));
  if(action==='삭제'&&S.rows.length)parts.push(`현재 남아 있는 공정시험법 ${S.rows.length}개`);
  return parts.join(' · ');
 }
 async function uploadFiles(files,folder){
  const entries=Array.from(files||[]);if(!entries.length)return;if(S.busy){say('다른 파일을 처리 중입니다. 완료된 뒤 다시 올려주세요.',true);return;}if(!S.ready||S.loading){say('목록을 불러오는 중입니다. 완료된 뒤 파일을 다시 선택해주세요.',true);return;}if(!can('create')||!can('upload')){say('공정시험법 등록·업로드 권한을 확인해주세요.',true);return;}
  const t=ticket(),T=tree(),destination=folder??uploadDestination(T);
  const categoryId=destination===UNFILED?'':destination;
  if(categoryId&&!T.nodes.has(categoryId)){say('분류를 다시 확인한 뒤 업로드해주세요.',true);return;}
  const path=fullPath(categoryId||UNFILED,T);S.busy=true;updateActions();say(path+' · PDF 파일을 확인하는 중입니다.');
  try{
   const result=await repo().uploadPdfs(entries,{categoryId,onProgress:value=>{if(valid(t))say(`${path} · PDF 업로드 ${value.done}/${value.total} · ${value.name}`);}});
   if(!valid(t))return;S.rows=S.rows.concat(result.saved).filter((row,index,all)=>all.findIndex(item=>item.id===row.id)===index);
   if(result.saved.length){S.selected=String(result.saved.at(-1).id);S.query='';S.tab='file';}
   const refreshed=await refresh();
   if(refreshed&&valid(t)){
    const savedPath=fullPath(categoryId||UNFILED,tree());
    say(savedPath+' · '+batchMessage(result,entries.length,'등록'),!!result.failed.length||!!result.warnings.length||result.stopped);
   }
  }catch(error){if(valid(t))say([error.message,error.cleanupWarning].filter(Boolean).join(' '),true);}
  finally{if(valid(t)){S.busy=false;updateActions();}}
 }
 async function removeFolder(id){
  if(!S.ready||S.loading||S.busy||S.folder!==id||selected()||!can('delete'))return;
  const virtual=id===UNFILED,view=tree(),snapshot=S.catalog,node=view.nodes.get(id);
  if(virtual?(!view.showUnfiled||view.counts.get(id)>0):!node)return;
  const removed=virtual?new Set([UNFILED]):M().categorySubtree(snapshot.nodes,id);
  const path=fullPath(id,view);
  const prompt=virtual?'빈 미분류를 공정시험법 목차에서 삭제할까요?':
   `“${path}” 분류를 삭제할까요?\n함께 삭제할 하위 분류 ${removed.size-1}개 · 포함 문서 ${view.counts.get(id)||0}건\n이 분류와 하위 분류에 있는 문서는 미분류에서 다시 열 수 있습니다.`;
  if(!global.confirm(prompt))return;
  const t=ticket(),store=repo();
  S.busy=true;updateActions();
  try{
   const catalog=virtual?await store.removeEmptyUnfiled(snapshot):await store.removeCategory(snapshot,id);
   if(!valid(t))return;
   S.catalog=catalog;
   for(const key of removed)S.expanded.delete(key);
   const T=tree(),row=selected();
   if(row){S.folder=T.location(row);reveal(S.folder,T);}
   else if(!hasFolder(S.folder,T)){S.folder=node?.parentId||ALL;reveal(S.folder,T);}
   renderList(T);renderReader(T);remember();
   say(virtual?'빈 미분류를 목차에서 삭제했습니다.':'“'+path+'” 분류를 삭제했습니다.');
  }catch(error){
   if(!valid(t))return;
   if(error.code==='NOT_EMPTY'||error.code==='CONFLICT')await refresh();
   if(valid(t))say(error.message||'분류를 삭제하지 못했습니다.',true);
  }finally{if(valid(t)){S.busy=false;updateActions();}}
 }
 async function removeAll(){
  if(!S.ready||S.loading||S.busy||!can('delete')||!S.rows.length)return;
  const rows=S.rows.slice();if(!global.confirm(`공정시험법 전체 ${rows.length}개와 보관된 파일을 삭제할까요?\n검색 조건과 관계없이 전체 공정시험법이 대상입니다. 다른 품질문서는 삭제하지 않습니다.\n삭제 후 되돌릴 수 없습니다.`))return;
  const t=ticket();S.busy=true;updateActions();
  try{
   const result=await repo().removeAll(rows,{onProgress:value=>{if(valid(t))say(`공정시험법 삭제 ${value.done}/${value.total}`);}});
   if(!valid(t))return;S.rows=S.rows.filter(row=>!result.deleted.includes(String(row.id)));S.selected='';
   const refreshed=await refresh();if(refreshed&&valid(t))say(batchMessage(result,rows.length,'삭제'),!!result.failed.length||!!result.warnings.length||result.stopped);
  }catch(error){if(valid(t))say(error.message||'전체삭제를 완료하지 못했습니다.',true);}
  finally{if(valid(t)){S.busy=false;updateActions();}}
 }
 async function removeSelected(){
  const row=selected();if(!row||!S.ready||S.loading||S.busy||!can('delete')||!global.confirm('“'+row.title+'” 문서와 보관된 이전 파일을 삭제할까요? 삭제 후 되돌릴 수 없습니다.'))return;
  const t=ticket();S.busy=true;updateActions();try{const result=await repo().remove(row);if(!valid(t))return;S.rows=S.rows.filter(r=>r.id!==row.id);S.selected='';chooseFolder(S.folder);say(result.cleanupWarning||'문서를 삭제했습니다.',!!result.cleanupWarning);}catch(error){if(valid(t))say(error.message,true);}finally{if(valid(t)){S.busy=false;updateActions();}}
 }
 async function download(row){if(!row||!can('view'))return;const t=ticket();try{const blob=await repo().file(row);if(!valid(t))return;const href=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=href;anchor.download=row.file_name||'공정시험법';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}catch(error){if(valid(t))say(error.message,true);}}
 function previewHistory(index){const row=selected(),item=decoded(row).history[index];if(!item)return;disposePreview();const content=$('dfOtmContent');content.innerHTML=`<h3>${esc(item.file_name)} · 개정 ${esc(item.version||'0')}</h3>`;const host=document.createElement('section');host.className='df-otm-preview';content.append(host);showFile({...row,...item},host);}
 async function printSelected(){
  const row=selected();if(!row||!S.ready)return;const d=decoded(row);
  if(S.tab==='file'&&S.viewer?.print)return S.viewer.print();
  if(S.tab==='file'&&/\.pdf$/i.test(row.file_name||'')){
   const popup=global.open('about:blank','_blank');if(!popup)return say('팝업을 허용해주세요.',true);const t=ticket();try{const blob=S.blob||await repo().file(row);if(!valid(t)){popup.close();return;}const href=URL.createObjectURL(new Blob([blob],{type:'application/pdf'}));popup.location.replace(href);setTimeout(()=>URL.revokeObjectURL(href),300000);}catch(error){popup.close();if(valid(t))say(error.message,true);}return;
  }
  if(!clean(d.body))return say('본문을 입력하거나 원본 파일을 내려받아 인쇄해주세요.',true);
  const popup=global.open('about:blank','_blank');if(!popup)return say('팝업을 허용해주세요.',true);
  popup.document.open();popup.addEventListener('load',()=>{popup.focus();popup.print();},{once:true});popup.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>body{font-family:"Malgun Gothic",sans-serif;color:#172d43;font-size:11pt;line-height:1.8}h1{font-size:20pt}h3{break-after:avoid}p{margin:4px 0;white-space:pre-wrap}.meta{font-size:9pt;color:#5b7080;border-bottom:1px solid #9aafbb;padding-bottom:12px}@page{size:A4;margin:18mm}</style></head><body><h1>${esc(d.title)}</h1><div class="meta">${esc([d.docNo,'개정 '+d.version,d.effectiveDate&&'시행 '+d.effectiveDate].filter(Boolean).join(' · '))}</div>${bodyHtml(d.body)}</body></html>`);popup.document.close();
 }
 const navigation={
  capture(){return {key:S.selected||S.folder,data:{selected:S.selected,folder:S.folder,expanded:[...S.expanded],query:S.query,tab:S.tab,font:S.font}};},
  canLeave:discard,
  async restore(value){
   const state=value?.data||value||{};await open();if(!S.ready)return;
   const T=tree();S.selected=clean(state.selected);S.folder=hasFolder(state.folder,T)?state.folder:ALL;
   S.expanded=new Set((Array.isArray(state.expanded)?state.expanded:[]).filter(id=>id!==ALL&&hasFolder(id,T)));
   const row=selected();if(row){S.folder=T.location(row);reveal(S.folder,T);}else S.selected='';
   S.query=clean(state.query);S.tab=['body','file','history'].includes(state.tab)?state.tab:'file';S.font=Math.max(12,Math.min(24,Number(state.font)||16));
   renderList(T);renderReader(T);
  }
 };
 document.addEventListener('click',event=>{if(event.target.closest('[data-official-test-methods-open]')){event.preventDefault();go();}});
 document.addEventListener('df:menu-permissions-changed',()=>{
  const me=session();
  if(me.userId!==S.actor||me.client!==S.client||!can('view')){close(true);resetWorkspace();}
  else if(S.opened){
   if(S.dialog&&!can(S.dialog.mode==='add'?'create':'update'))closeEditor(true);
   const T=tree();renderList(T);if(!selected())renderReader(T);else updateActions();
  }
 });
 global.addEventListener('beforeunload',event=>{if(S.opened&&(S.dirty||S.busy)){event.preventDefault();event.returnValue='';}});
 global.DF_OFFICIAL_TEST_METHODS=Object.freeze({open,close,confirmDiscard:discard,navigation,state:S,_test:{bodyHtml,extractText,filtered,uploadFiles,removeAll,renderReader,renderList,refresh}});
})(window,document);
