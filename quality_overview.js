/* v120.43 · 품질문서 한눈에 보기. 기존 문서·개정·결재 자료를 읽기만 한다(쓰기 없음). */
(function(){'use strict';
 const KINDS=[['manual','매뉴얼','QM'],['procedure','절차서','QP'],['instruction','지침서','QI']];
 const NUMBER={1:'1.1',2:'2.1',3:'2.2',4:'2.3',5:'2.4',6:'2.5',7:'2.6',8:'2.7',9:'2.8',10:'2.9',11:'2.10',12:'3.1',13:'3.2',14:'3.3',15:'3.4',16:'3.5',17:'3.6',18:'3.7',19:'3.8',20:'3.9'};
 const GROUP=n=>n===1?'1. 일반':n>=2&&n<=11?'2. 경영 요건':n>=12&&n<=20?'3. 기술 요건':'기타';
 const S={loading:false,loadedAt:0,actor:'',error:'',docs:new Map(),forms:new Map(),query:'',ready:false};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rev=n=>Number.isInteger(Number(n))&&n!==null&&n!==''?'Rev.'+String(Number(n)).padStart(2,'0'):'—';
 const bridge=()=>window.DFQualityBridge;
 const chapterOf=key=>{const m=String(key||'').match(/^DFEN-Q(?:M|P|I|PF|IF)-(\d{2})/);return m?Number(m[1]):null;};
 const kindOf=key=>/^DFEN-QM-/.test(key)?'manual':/^DFEN-QP-/.test(key)?'procedure':/^DFEN-QI-/.test(key)?'instruction':null;
 const keyFor=(kind,n)=>'DFEN-'+KINDS.find(k=>k[0]===kind)[2]+'-'+String(n).padStart(2,'0');
 function host(){
  let el=document.getElementById('dfQualityOverview');
  if(el)return el;
  const head=document.querySelector('#dfViewQuality .df-module-hub .df-module-head');
  if(!head)return null;
  el=document.createElement('section');el.id='dfQualityOverview';el.className='df-qov';el.setAttribute('aria-label','품질문서 한눈에 보기');
  head.after(el);
  const grid=document.querySelector('#dfViewQuality .df-module-grid.quality');
  if(grid&&!document.getElementById('dfQualityOverviewShortcuts')){const label=document.createElement('p');label.id='dfQualityOverviewShortcuts';label.className='df-qov-shortcuts';label.textContent='바로가기';grid.before(label);}
  el.addEventListener('click',onClick);
  el.addEventListener('input',e=>{if(e.target.id==='dfQovSearch'){S.query=e.target.value;renderRows();}});
  return el;
 }
 async function safe(promise){try{const r=await promise;return r&&r.error?null:(r?.data??r??null);}catch(_){return null;}}
 async function load(force){
  const b=bridge(),ctx=b?.context?.()||{},api=ctx.api,actor=ctx.user?.id||'';
  if(!api||!actor){S.ready=false;S.docs.clear();S.forms.clear();render();return;}
  if(S.loading)return;
  if(!force&&S.actor===actor&&Date.now()-S.loadedAt<30000){render();return;}
  S.loading=true;S.error='';if(!S.ready)render();
  try{
   const [index,sources,working,forms]=await Promise.all([
    safe(api.rpc('df_qw_current_index')),
    safe(api.from('quality_workspace_sources').select('doc_key,kind,title,base_revision').order('doc_key')),
    safe(api.from('quality_workspace_revisions').select('doc_key,revision,status,approval_id,reason,effective_date,updated_at').in('status',['draft','submitted','active']).order('updated_at',{ascending:false}).limit(1000)),
    safe(window.DF_DOCUMENT_REVISIONS?.refresh?.())
   ]);
   if(actor!==(b.context().user?.id||''))return;
   if(!Array.isArray(sources)&&!Array.isArray(index)){S.error='문서 목록을 불러오지 못했습니다. 아래 바로가기로 열 수 있습니다.';S.ready=false;return;}
   const docs=new Map();
   for(const s of sources||[]){const kind=kindOf(s.doc_key);if(!kind||chapterOf(s.doc_key)===null)continue;docs.set(s.doc_key,{key:s.doc_key,kind,title:s.title||'',revision:s.base_revision,work:null,date:'',reason:''});}
   for(const r of index||[]){const kind=kindOf(r.doc_key);if(!kind)continue;const d=docs.get(r.doc_key)||{key:r.doc_key,kind,title:'',revision:null,work:null,date:'',reason:''};
    if(r.title)d.title=r.title;if(Number.isInteger(r.revision))d.revision=r.revision;if(r.effective_date)d.date=String(r.effective_date).slice(0,10);docs.set(r.doc_key,d);}
   for(const r of working||[]){const d=docs.get(r.doc_key);if(!d)continue;
    if(['draft','submitted'].includes(r.status)){if(!d.work)d.work={revision:r.revision,status:r.approval_id||r.status==='submitted'?'결재 중':'개정 중',reason:r.reason||''};}
    else if(r.status==='active'&&!d.reason&&Number(r.revision)===Number(d.revision)){d.reason=r.reason||'';if(!d.date&&r.effective_date)d.date=String(r.effective_date).slice(0,10);}}
   const registered=window.DF_DOCUMENT_REVISIONS,formMap=new Map();
   for(const f of Array.isArray(forms)?forms:[]){const code=f?.doc_code;if(!/^DFEN-Q(?:PF|IF)-\d{2}-\d{2}$/.test(code||'')||f.status==='obsolete')continue;const n=chapterOf(code);if(!formMap.has(n))formMap.set(n,[]);formMap.get(n).push({code,revision:f.revision});}
   void registered;
   S.docs=docs;S.forms=formMap;S.ready=true;S.actor=actor;S.loadedAt=Date.now();
  }finally{S.loading=false;render();document.dispatchEvent(new CustomEvent('df:quality-overview-loaded'));}
 }
 function chapters(){
  const set=new Set();for(const d of S.docs.values()){const n=chapterOf(d.key);if(n)set.add(n);}for(const n of S.forms.keys())if(n)set.add(n);
  return [...set].sort((a,b)=>a-b).map(n=>{
   const cells=Object.fromEntries(KINDS.map(([kind])=>[kind,S.docs.get(keyFor(kind,n))||null]));
   const title=(cells.manual||cells.procedure||cells.instruction)?.title||'';
   const dated=Object.values(cells).filter(Boolean).filter(d=>d.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
   const work=Object.values(cells).filter(Boolean).find(d=>d.work);
   return {n,number:NUMBER[n]||String(n).padStart(2,'0'),group:GROUP(n),title,cells,forms:S.forms.get(n)||[],last:work?('진행 중'+(work.work.reason?' · '+work.work.reason:'')):dated?(dated.date+(dated.reason?' · '+dated.reason:'')):'',working:!!work};
  });
 }
 function cell(d,allowed){
  if(!d)return '<span class="df-qov-none">—</span>';
  const label=d.work?rev(d.revision)+' → '+String(Number(d.work.revision)||'').padStart(2,'0')+' <i>'+esc(d.work.status)+'</i>':rev(d.revision);
  if(!allowed)return '<span class="df-qov-cell'+(d.work?' work':'')+'">'+label+'</span>';
  return '<button type="button" class="df-qov-cell'+(d.work?' work':'')+'" data-qov-open="'+esc(d.key)+'" title="'+esc(d.key+' '+d.title)+'">'+label+'</button>';
 }
 function renderRows(){
  const body=document.getElementById('dfQovBody');if(!body)return;
  const q=S.query.trim().toLowerCase(),b=bridge(),allow=Object.fromEntries(KINDS.map(([k])=>[k,!!b?.can?.(k,'view')]));
  const rows=chapters().filter(c=>!q||[c.number,c.title,...KINDS.map(([k])=>c.cells[k]?.key||''),...KINDS.map(([k])=>c.cells[k]?.title||''),...c.forms.map(f=>f.code)].join(' ').toLowerCase().includes(q));
  let group='',html='';
  for(const c of rows){
   if(c.group!==group){group=c.group;html+='<tr class="df-qov-group"><td colspan="7">'+esc(group)+'</td></tr>';}
   html+='<tr'+(c.working?' class="on"':'')+'><td class="no">'+esc(c.number)+'</td><td class="ttl">'+esc(c.title||'—')+'</td>'+KINDS.map(([k])=>'<td>'+cell(c.cells[k],allow[k])+'</td>').join('')+
    '<td>'+(c.forms.length?'<button type="button" class="df-qov-cell" data-qov-forms="'+c.n+'" title="'+esc(c.forms.map(f=>f.code+' '+rev(f.revision)).join('\n'))+'">'+c.forms.length+'종</button>':'<span class="df-qov-none">—</span>')+'</td><td class="last">'+esc(c.last)+'</td></tr>';
  }
  body.innerHTML=html||'<tr><td colspan="7" class="df-qov-empty">'+(q?'검색 결과가 없습니다.':'등록된 문서가 없습니다.')+'</td></tr>';
 }
 function render(){
  const el=host();if(!el)return;
  if(!S.ready){el.innerHTML=S.error?'<p class="df-qov-message">'+esc(S.error)+'</p>':S.loading?'<p class="df-qov-message">문서 현황을 불러오는 중입니다.</p>':'';return;}
  const docs=[...S.docs.values()].filter(d=>chapterOf(d.key)),count=k=>docs.filter(d=>d.kind===k).length,forms=[...S.forms.values()].reduce((s,a)=>s+a.length,0),working=docs.filter(d=>d.work).length;
  const active=document.activeElement?.id==='dfQovSearch',caret=active?document.activeElement.selectionStart:null;
  el.innerHTML='<div class="df-qov-head"><div><h2>한눈에 보기</h2><p>같은 장의 매뉴얼 · 절차서 · 지침서 · 서식을 한 줄로 묶었습니다. 칸을 누르면 그 문서가 열립니다.</p></div>'+
   '<input id="dfQovSearch" type="search" placeholder="문서번호 · 제목 검색" value="'+esc(S.query)+'" aria-label="품질문서 검색"></div>'+
   '<div class="df-qov-counts"><span><b>'+count('manual')+'</b>매뉴얼</span><span><b>'+count('procedure')+'</b>절차서</span><span><b>'+count('instruction')+'</b>지침서</span><span><b>'+forms+'</b>서식</span>'+(working?'<span class="work"><b>'+working+'</b>개정 진행 중</span>':'')+'</div>'+
   '<div class="df-qov-table"><table><thead><tr><th>장</th><th>제목</th><th>매뉴얼 QM</th><th>절차서 QP</th><th>지침서 QI</th><th>서식</th><th>최근 개정</th></tr></thead><tbody id="dfQovBody"></tbody></table></div>';
  renderRows();
  if(active){const input=document.getElementById('dfQovSearch');input?.focus();try{input.setSelectionRange(caret,caret);}catch(_){}}
 }
 function onClick(e){
  const open=e.target.closest?.('[data-qov-open]');
  if(open){const key=open.dataset.qovOpen,kind=kindOf(key);if(kind)bridge()?.openPreview?.(kind,key);return;}
  if(e.target.closest?.('[data-qov-forms]'))document.querySelector('#dfViewQuality [data-doc-category="quality_form"]')?.click();
 }
 function visible(){const v=document.getElementById('dfViewQuality');return !!v&&!v.hidden&&v.style.display!=='none';}
 function siblings(key){
  const n=chapterOf(key),current=kindOf(key);if(!n||!current)return [];
  return KINDS.map(([kind,label])=>{const d=S.docs.get(keyFor(kind,n));return {kind,label,key:keyFor(kind,n),exists:!!d,current:kind===current,revision:d?rev(d.revision):'',working:!!d?.work,allowed:!!bridge()?.can?.(kind,'view')};});
 }
 function init(){
  const view=document.getElementById('dfViewQuality');if(!view)return;
  new MutationObserver(()=>{if(visible())load(false);}).observe(view,{attributes:true,attributeFilter:['hidden','style']});
  document.addEventListener('df:quality-revision-changed',()=>{S.loadedAt=0;if(visible())load(true);});
  document.addEventListener('df:menu-permissions-changed',()=>{S.loadedAt=0;if(visible())load(true);});
  if(visible())load(false);
 }
 window.DFQualityOverview=Object.freeze({load,siblings,isReady:()=>S.ready});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
