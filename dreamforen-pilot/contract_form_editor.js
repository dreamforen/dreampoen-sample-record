/* Original HWP-derived HTML editor. Native HWP is the source of saved/exported text. */
(function(root){
 'use strict';
 const cache=new Map(),enc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const showText=v=>{const raw=String(v??'').replace(/[\u001e\u001f]/g,'\u2002');return root.DF_CONTRACT_FORM_MODEL?.plain?root.DF_CONTRACT_FORM_MODEL.plain(raw):raw;};
 function retainAnchors(raw,next){
  const controls=new Set([2,3,4,5,6,7,8,9,11,12,14,15,16,17,18,21,22,23]),anchors=[];let plain='',visible=0;
  for(let i=0;i<raw.length;i++){const code=raw.charCodeAt(i);if(controls.has(code)){anchors.push({position:visible,raw:raw.slice(i,i+8)});i+=7;}else if(code===30||code===31){plain+=' ';visible++;}else if(code>=32||code===10){plain+=raw[i];visible++;}}
  let pre=0,suf=0;while(pre<plain.length&&pre<next.length&&plain[pre]===next[pre])pre++;while(suf<plain.length-pre&&suf<next.length-pre&&plain[plain.length-1-suf]===next[next.length-1-suf])suf++;
  const mapped=anchors.map(a=>({...a,position:a.position<=pre?a.position:a.position>=plain.length-suf?a.position+next.length-plain.length:pre}));
  let out=next;for(const a of mapped.slice().reverse())out=out.slice(0,a.position)+a.raw+out.slice(a.position);return out;
 }
 function runs(node){const doc=node.ownerDocument,walk=doc.createTreeWalker(node,4),out=[];let n;while((n=walk.nextNode()))out.push(n);return out;}
 function replaceText(node,next){
  const all=runs(node),before=all.map(x=>x.data).join('');next=showText(next);if(before===next)return;
  if(!all.length){const span=node.ownerDocument.createElement('span');span.className=node.firstElementChild?.className||'';span.textContent=next;node.append(span);return;}
  let prefix=0,suffix=0;while(prefix<before.length&&prefix<next.length&&before[prefix]===next[prefix])prefix++;
  while(suffix<before.length-prefix&&suffix<next.length-prefix&&before[before.length-1-suffix]===next[next.length-1-suffix])suffix++;
  const stop=before.length-suffix,insert=next.slice(prefix,next.length-suffix);let pos=0,done=false;
  for(const part of all){const start=pos,end=pos+part.data.length;pos=end;
   if(end<=prefix||start>=stop&&done)continue;
   const left=part.data.slice(0,Math.max(0,Math.min(part.data.length,prefix-start))),right=part.data.slice(Math.max(0,Math.min(part.data.length,stop-start)));
   part.data=left+(!done?insert:'')+right;done=true;
  }
  if(!done)all[all.length-1].data+=insert;
 }
 function signatureColumns(doc,type,common){return root.DF_CONTRACT_FORM_LAYOUT?.signatureColumns(doc,type,common);}
 function selectionOffset(node){const selection=node.ownerDocument.getSelection();if(!selection?.rangeCount||!node.contains(selection.anchorNode))return null;const range=selection.getRangeAt(0).cloneRange();range.selectNodeContents(node);range.setEnd(selection.anchorNode,selection.anchorOffset);return range.toString().length;}
 function restoreSelection(node,offset){if(offset===null)return;const doc=node.ownerDocument,selection=doc.getSelection(),range=doc.createRange();let left=offset;for(const n of runs(node)){if(left<=n.length){range.setStart(n,left);range.collapse(true);selection.removeAllRanges();selection.addRange(range);return;}left-=n.length;}range.selectNodeContents(node);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}
 function caretEnd(node){node.querySelectorAll('[data-hwp-caret-end]').forEach(n=>n.remove());if(!node.textContent.endsWith('\n'))return;const last=runs(node).filter(n=>n.data.length).at(-1);if(!last)return;const br=node.ownerDocument.createElement('br');br.dataset.hwpCaretEnd='1';last.parentNode.insertBefore(br,last.nextSibling);}
 function cleanFormat(value){
  const out={};if(!value||typeof value!=='object'||Array.isArray(value))return out;
  if(typeof value.fontFamily==='string'&&value.fontFamily.trim()&&value.fontFamily.length<=80&&!/[\x00-\x1f;{}<>]/.test(value.fontFamily))out.fontFamily=value.fontFamily.trim();
  if(value.fontSize!==''&&value.fontSize!==null&&Number.isFinite(Number(value.fontSize))&&Number(value.fontSize)>=6&&Number(value.fontSize)<=96)out.fontSize=Number(value.fontSize);
  for(const key of ['bold','italic','underline'])if(typeof value[key]==='boolean')out[key]=value[key];
  if(['left','center','right','justify'].includes(value.textAlign))out.textAlign=value.textAlign;
  const limits={charWidth:[50,200],letterSpacing:[-30,50],lineHeight:[80,300],textIndent:[-72,144],marginLeft:[0,144],marginRight:[0,144],spaceBefore:[0,72],spaceAfter:[0,72]};
  for(const [key,[min,max]]of Object.entries(limits)){const v=value[key];if(v!==''&&v!==null&&(typeof v==='number'||typeof v==='string')&&Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max)out[key]=['charWidth','letterSpacing','lineHeight'].includes(key)?Math.round(Number(v)):Math.round(Number(v)*200)/200;}
  return out;
 }
 const signatureParts=index=>Number(index)===46?['client','provider','clientContinuation','providerContinuation']:['client','provider'];
 const partLabel=part=>({client:'의뢰기관',provider:'드림포이엔',clientContinuation:'의뢰기관 주소 다음 줄',providerContinuation:'드림포이엔 주소 다음 줄'})[part]||'';
 function cleanStyles(value,indices){const out={};for(const [key,format]of Object.entries(value||{})){if(!/^\d+$/.test(key)||!indices.has(Number(key)))continue;const next=cleanFormat(format);if([45,46,47].includes(Number(key))&&format?.parts&&typeof format.parts==='object'&&!Array.isArray(format.parts)){const parts={};for(const part of signatureParts(key)){const patch=cleanFormat(format.parts[part]);if(Object.keys(patch).length)parts[part]=patch;}if(Object.keys(parts).length)next.parts=parts;}if(Object.keys(next).length)out[key]=next;}return out;}
 function followToolbar(host,toolbar){
  // An overflow-x:hidden ancestor creates a non-scrolling sticky container.
  // Keep the panel in its grid column and move it with the actual scrollport.
  let queued=0,shift=0,disposed=false;
  const view=host.ownerDocument.defaultView,viewport=view.visualViewport;
  toolbar.classList.add('dfcw-follow-tools');
  const update=()=>{queued=0;if(disposed||!host.isConnected||!toolbar.isConnected)return;const area=host.getBoundingClientRect();if(!area.width||!area.height)return;
   const edge=viewport?.offsetTop||0,height=viewport?.height||view.innerHeight;
   let top=edge+12;for(const bar of host.closest('#dfcdPage')?.querySelectorAll('.dfcw-tabs,.dfcw-tools')||[]){const r=bar.getBoundingClientRect();if(r.bottom>top&&r.top<=top&&r.bottom<edge+height*.45)top=r.bottom+8;}
   const available=Math.max(100,height-(top-edge)-12),limit=view.matchMedia('(max-width:900px)').matches?Math.min(available,height*.34):available;
   const maxHeight=Math.round(limit)+'px';if(toolbar.style.maxHeight!==maxHeight)toolbar.style.maxHeight=maxHeight;
   const rect=toolbar.getBoundingClientRect(),natural=rect.top-shift,next=Math.max(0,Math.min(top-natural,area.bottom-natural-rect.height-8));
   if(Math.abs(next-shift)>.25){shift=next;toolbar.style.setProperty('--dfcw-tools-shift',shift+'px');}
  };
  const schedule=()=>{if(!disposed&&!queued)queued=view.requestAnimationFrame(update);};
  view.addEventListener('scroll',schedule,true);view.addEventListener('resize',schedule);viewport?.addEventListener('resize',schedule);viewport?.addEventListener('scroll',schedule);
  const resize=new view.ResizeObserver(schedule);resize.observe(host);resize.observe(toolbar);schedule();
  return {update:schedule,destroy(){disposed=true;view.cancelAnimationFrame(queued);resize.disconnect();view.removeEventListener('scroll',schedule,true);view.removeEventListener('resize',schedule);viewport?.removeEventListener('resize',schedule);viewport?.removeEventListener('scroll',schedule);toolbar.classList.remove('dfcw-follow-tools');toolbar.style.removeProperty('--dfcw-tools-shift');toolbar.style.removeProperty('max-height');}};
 }
 function formatParagraph(p,format){
  const f=cleanFormat(format),all=[p,...p.querySelectorAll('span')],props={fontFamily:'font-family',fontSize:'font-size',bold:'font-weight',italic:'font-style',underline:'text-decoration'};
  for(const [key,property]of Object.entries(props))if(Object.prototype.hasOwnProperty.call(f,key)){
   const value=key==='fontFamily'?JSON.stringify(f[key]):key==='fontSize'?f[key]+'pt':key==='bold'?(f[key]?'bold':'normal'):key==='italic'?(f[key]?'italic':'normal'):(f[key]?'underline':'none');
   all.forEach(n=>n.style.setProperty(property,value,'important'));
  }
  if(f.textAlign)p.style.setProperty('text-align',f.textAlign,'important');
  if(f.charWidth!==undefined){p.style.transform='scaleX('+(f.charWidth/100)+')';p.style.transformOrigin='left top';p.style.width=(10000/f.charWidth)+'%';}
  if(f.letterSpacing!==undefined)all.forEach(n=>n.style.setProperty('letter-spacing',(f.letterSpacing/100)+'em','important'));
  if(f.lineHeight!==undefined)all.forEach(n=>n.style.setProperty('line-height',String(f.lineHeight/100),'important'));
  const pointProps={textIndent:'text-indent',marginLeft:'margin-left',marginRight:'margin-right',spaceBefore:'margin-top',spaceAfter:'margin-bottom'};
  for(const [key,property]of Object.entries(pointProps))if(f[key]!==undefined)p.style.setProperty(property,f[key]+'pt','important');
  if(f.textIndent!==undefined)p.style.setProperty('padding-left',Math.max(0,-f.textIndent)+'pt','important');
 }
 async function template(type){
  if(!['contract','plan','notice'].includes(type))throw Error('지원하지 않는 계약 서식입니다.');
  if(!cache.has(type)){const base=new URL('assets/contract_docs/originals/web/'+type+'/',location.href);const pending=Promise.all([fetch(new URL('index.xhtml',base)),fetch(new URL('styles.css',base))]).then(async([html,css])=>{if(!html.ok||!css.ok)throw Error('원본 계약 서식 파일을 불러오지 못했습니다.');return {base:base.href,html:await html.text(),css:await css.text()};});cache.set(type,pending);pending.catch(()=>cache.delete(type));}
  return cache.get(type);
 }
 async function mount(host,options={}){
  const type=options.type||'contract',supportsBreaks=['contract','plan'].includes(type),breakKey=type==='plan'?'plan_breaks':'contract_breaks',[source,native]=await Promise.all([template(type),root.DF_CONTRACT_ORIGINAL_HWP.inspect(type)]);
  if(!host.isConnected)throw Error('계약 작성 화면이 바뀌었습니다.');
  const model=root.DF_CONTRACT_FORM_MODEL;if(!model)throw Error('계약 입력 구성요소를 불러오지 못했습니다.');
  let common={...(options.common||{})},overrides={...(options.overrides||{})},enabled=!!options.editable,destroyed=false;
  let composingParagraph=null,pendingParagraph=null,compositionTimer=null,explicitComposition=false;
  let facilityEditor=null,panelDraft=null,panelComposing=false,savedCaret=null;
  const cancelPending=()=>{if(compositionTimer!==null)root.clearTimeout(compositionTimer);compositionTimer=null;composingParagraph=null;pendingParagraph=null;explicitComposition=false;};
  const validIndices=new Set(native.paragraphs.map(p=>Number(p.index)));let styles=cleanStyles(options.styles,validIndices),selected=null,selectedPart=null;
  const changes=()=>model.buildChanges(type,common,overrides);
  const parser=new DOMParser(),doc=parser.parseFromString(source.html,'text/html');
  doc.querySelectorAll('script,iframe,object,embed').forEach(n=>n.remove());doc.querySelectorAll('link[rel=stylesheet]').forEach(n=>n.remove());
  root.DF_CONTRACT_FORM_LAYOUT?.prepare(doc,type);
  const base=doc.createElement('base');base.href=source.base;doc.head.prepend(base);
  const style=doc.createElement('style');style.textContent=source.css+'\n'+
   'body{background:#fff} table{border:0!important} .Paper{border:0;margin:0 auto} .Page p{white-space:pre-wrap} :is([contenteditable="plaintext-only"],[contenteditable="true"]){outline:1px dashed transparent;min-width:1em} :is([contenteditable="plaintext-only"],[contenteditable="true"]):hover{outline-color:#b7cdbc} :is([contenteditable="plaintext-only"],[contenteditable="true"]):focus{outline:1px solid #7da88a;background:#f8fcf8} .dfcw-sign-columns{display:grid;grid-template-columns:1fr 1fr;white-space:normal!important}.dfcw-sign-columns>.dfcw-sign-column{white-space:pre-wrap;min-width:0} @media print{body{padding:0}.Paper{margin:0;border:0} [contenteditable]{outline:0!important;background:transparent!important}}';doc.head.append(style);
  const byIndex=new Map(native.paragraphs.map(x=>[Number(x.index),x])),initial=changes(),originals=new Map();
  for(const p of doc.querySelectorAll('[data-hwp-p]')){
   const index=Number(p.dataset.hwpP),info=byIndex.get(index);originals.set(index,p.innerHTML);
   if(Object.prototype.hasOwnProperty.call(initial,index))replaceText(p,initial[index]);
   // Fixed control anchors/signature columns stay in the original native file.
   // Their customer values update through the primary name/address fields.
   const field=model.descriptors?.(type)?.fields.find(x=>Number(x.paragraph)===index);
   if(info?.editable||field){p.dataset.hwpEditable='1';p.setAttribute('aria-label',field?.label||'문서 입력 '+(index+1));p.setAttribute('role','textbox');}
   if(type==='contract'&&[45,46,47].includes(index)){p.dataset.hwpEditable='1';p.dataset.hwpBreakOnly='1';p.setAttribute('role','textbox');p.setAttribute('aria-label',({45:'하단 업체명 줄바꿈',46:'하단 주소 줄바꿈',47:'하단 서명란 줄바꿈'})[index]);p.title='자동입력 영역 · Enter 또는 Shift+Enter로 줄바꿈';}
   if(p.hasAttribute('data-hwp-editable')||info?.editable||field||showText(info?.text||info?.rawText||'').trim()){p.dataset.hwpFormat='1';if(!p.hasAttribute('data-hwp-editable')){p.tabIndex=0;p.setAttribute('aria-label','문단 서식 '+(index+1));}}
  }
  const frame=document.createElement('iframe');frame.className='dfcw-original-frame';frame.title=({contract:'표준계약서',plan:'과업수행계획서',notice:'계약체결사실통보서'}[type])+' 원본 작성';frame.setAttribute('sandbox','allow-same-origin');frame.setAttribute('scrolling','no');frame.style.cssText='width:calc(210mm + 8px);border:0;display:block;margin:0 auto;min-height:297mm;overflow:hidden';
  const toolbar=document.createElement('div');toolbar.className='dfcw-formatbar';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','문단 글자 서식');
  const faces=[...new Set(['맑은 고딕','바탕','돋움','굴림','궁서','함초롬바탕','함초롬돋움','Arial','Times New Roman',...(native.fontOptions||native.fonts||[]).map(f=>typeof f==='string'?f:f.name||f.fontFamily||'')].filter(Boolean))];
  toolbar.innerHTML='<span class="dfcw-format-target">수정할 문단 선택</span><label>글꼴 <select aria-label="글꼴"><option value="">원본 글꼴</option>'+faces.map(f=>'<option value="'+enc(f)+'">'+enc(f)+'</option>').join('')+'</select></label><label>크기 <input type="number" min="6" max="96" step="0.5" placeholder="원본" aria-label="글자 크기"></label>'+[['bold','굵게'],['italic','기울임'],['underline','밑줄'],['left','왼쪽정렬'],['center','가운데정렬'],['right','오른쪽정렬'],['reset','원본서식']].map(([k,title])=>'<button type="button" data-format="'+k+'"'+(['bold','italic','underline'].includes(k)?' aria-pressed="false"':'')+'>'+title+'</button>').join('');
  const breakButton=document.createElement('button');breakButton.type='button';breakButton.textContent='줄바꿈';breakButton.hidden=!supportsBreaks;breakButton.setAttribute('aria-label','줄바꿈');breakButton.addEventListener('mousedown',event=>event.preventDefault());toolbar.append(breakButton);
  let pageSelect=null,pageNumber=null,pageHint=null;
  if(type==='plan'){
   const panel=document.createElement('label');panel.className='dfcw-page-placement';
   panel.innerHTML='<span>문단의 쪽 배치 <small data-plan-page-number></small></span><select data-plan-page-break aria-label="문단의 쪽 배치"><option value="">자동 배치</option><option value="flow">앞 문단에 이어 쓰기</option><option value="before">이 문단부터 새 쪽</option></select><small data-plan-page-hint></small>';
   pageSelect=panel.querySelector('select');pageNumber=panel.querySelector('[data-plan-page-number]');pageHint=panel.querySelector('[data-plan-page-hint]');toolbar.append(panel);
  }
  const spacingToggle=document.createElement('button');spacingToggle.type='button';spacingToggle.textContent='간격 조절';spacingToggle.setAttribute('aria-expanded','false');toolbar.append(spacingToggle);
  const spacingPanel=document.createElement('div');spacingPanel.className='dfcw-spacing-panel';spacingPanel.hidden=true;spacingPanel.setAttribute('role','group');spacingPanel.setAttribute('aria-label','문단 간격');
  const spacingFields=[['letterSpacing','자간 (%)',-30,50,1],['charWidth','장평 (%)',50,200,1],['lineHeight','줄 간격 (%)',80,300,5],['textIndent','들여쓰기 (pt)',-72,144,1],['marginLeft','왼쪽 여백 (pt)',0,144,1],['marginRight','오른쪽 여백 (pt)',0,144,1],['spaceBefore','문단 앞 (pt)',0,72,1],['spaceAfter','문단 뒤 (pt)',0,72,1]];
  spacingPanel.innerHTML=spacingFields.map(([key,label,min,max,step])=>'<label>'+label+' <input type="number" data-spacing="'+key+'" aria-label="'+label+'" min="'+min+'" max="'+max+'" step="'+step+'" placeholder="원본"></label>').join('');toolbar.append(spacingPanel);
  spacingToggle.addEventListener('click',()=>{spacingPanel.hidden=!spacingPanel.hidden;spacingToggle.setAttribute('aria-expanded',String(!spacingPanel.hidden));});
  const textPanel=document.createElement('label');textPanel.className='dfcw-text-panel';textPanel.textContent='선택한 문단 내용';
  const textEditor=document.createElement('textarea');textEditor.rows=5;textEditor.setAttribute('aria-label','선택한 문단 내용');textEditor.placeholder='문서에서 수정할 글을 선택하세요.';textPanel.append(textEditor);toolbar.append(textPanel);
  const resetBreaks=document.createElement('button');resetBreaks.type='button';resetBreaks.className='dfcw-reset-breaks';resetBreaks.textContent='줄바꿈 초기화';resetBreaks.hidden=!supportsBreaks;toolbar.append(resetBreaks);
  const facilityPanel=document.createElement('section');facilityPanel.className='dfcw-facility-panel';facilityPanel.hidden=type!=='plan';toolbar.append(facilityPanel);
  const title=document.createElement('strong');title.className='dfcw-format-heading';title.textContent='문서 수정';toolbar.prepend(title);
  const rangePanel=document.createElement('label');rangePanel.className='dfcw-format-range';rangePanel.textContent='수정 범위 ';rangePanel.hidden=true;
  const rangeSelect=document.createElement('select');rangeSelect.setAttribute('aria-label','하단 정보 수정 범위');rangePanel.append(rangeSelect);toolbar.querySelector('.dfcw-format-target').after(rangePanel);
  const scroll=document.createElement('div');scroll.className='dfcw-paper-scroll';scroll.append(frame);host.classList.add('dfcw-editing-layout');host.replaceChildren(toolbar,scroll);
  let cancelLoad;
  const ready=new Promise((resolve,reject)=>{cancelLoad=()=>reject(Error('문서 작성 화면이 닫혔습니다.'));frame.onload=()=>{if(destroyed||!host.isConnected||!frame.isConnected)return cancelLoad();resolve();};frame.onerror=()=>reject(Error('원본 문서 화면을 열지 못했습니다.'));});
  const loadWatch=new MutationObserver(()=>{if(!host.isConnected||!frame.isConnected)cancelLoad();});loadWatch.observe(host.ownerDocument,{childList:true,subtree:true});
  frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;
  try{await ready;}catch(error){toolbar.remove();scroll.remove();throw error;}finally{loadWatch.disconnect();frame.onload=null;frame.onerror=null;}
  if(!host.isConnected||!frame.isConnected){toolbar.remove();scroll.remove();throw Error('문서 작성 화면이 닫혔습니다.');}
  const content=frame.contentDocument,body=content.body;
  // HWP line-spacing is relative to its character size, never the browser's
  // default 16px body. Apply the already-derived native run size to each para.
  const probe=content.createElement('p');probe.className='Normal';probe.style.cssText='position:absolute;visibility:hidden;height:0;overflow:hidden';const run=content.createElement('span');run.className='lang-ko charshape-0';probe.append(run);body.append(probe);
  const baseSize=content.defaultView.getComputedStyle(run).fontSize;if(baseSize)body.style.fontSize=baseSize;
  for(const p of content.querySelectorAll('p[data-hwp-p]')){const info=byIndex.get(Number(p.dataset.hwpP));run.className='lang-ko charshape-'+(info?.charShapes?.[0]?.id||0);probe.className=p.className;const size=content.defaultView.getComputedStyle(run).fontSize;if(size)p.style.fontSize=size;}
  probe.remove();signatureColumns(content,type,common);
  const originalInline=new Map([...content.querySelectorAll('[data-hwp-p]')].map(p=>[p.dataset.hwpP,Object.fromEntries(['font-family','font-size','font-weight','font-style','text-decoration','text-align','letter-spacing','line-height','text-indent','padding-left','margin-left','margin-right','margin-top','margin-bottom','transform','transform-origin','width'].map(k=>[k,{value:p.style.getPropertyValue(k),priority:p.style.getPropertyPriority(k)}]))]));
  // Screen sheets may contain several editable views of one native HWP paragraph.
  // Logical offsets count only its original UTF-16 text, never an automatic page break.
  const layout=root.DF_CONTRACT_FORM_LAYOUT;
  const paragraphId=p=>p?.dataset.hwpContinuation??p?.dataset.hwpP;
  const isClause=p=>type==='plan'&&layout?.canSetPlanPageBreak?.(paragraphId(p));
  const paragraphFor=id=>content.querySelector('[data-hwp-p="'+id+'"]');
  const paragraphSelector='[data-hwp-p],[data-hwp-continuation]';
  const paragraphAt=n=>(n?.nodeType===1?n:n?.parentElement)?.closest(paragraphSelector);
  const pieces=p=>{
   if(!isClause(p))return p?[p]:[];
   const id=paragraphId(p);
   return [paragraphFor(id),...content.querySelectorAll('p[data-hwp-continuation="'+id+'"]')].filter(Boolean);
  };
  const paragraphText=p=>pieces(p).map(el=>el.textContent).join('').replace(/\r\n?/g,'\n');
  function pointOffset(p,node,offset){
   const range=content.createRange();range.selectNodeContents(p);range.setEnd(node,offset);
   return range.toString().length;
  }
  function logicalSelection(){
   const s=content.getSelection();
   if(!s?.rangeCount)return null;
   const anchor=paragraphAt(s.anchorNode),head=paragraphAt(s.focusNode);
   if(!isClause(anchor)||paragraphId(anchor)!==paragraphId(head))return null;
   const parts=pieces(anchor),offset=(el,node,at)=>{
    let count=0;
    for(const part of parts){if(part===el)return count+pointOffset(el,node,at);count+=part.textContent.length;}
    return count;
   };
   return {id:paragraphId(anchor),anchor:offset(anchor,s.anchorNode,s.anchorOffset),
    head:offset(head,s.focusNode,s.focusOffset),anchorNext:pointOffset(anchor,s.anchorNode,s.anchorOffset)===0,
    headNext:pointOffset(head,s.focusNode,s.focusOffset)===0};
  }
  function logicalPoint(parts,offset,next){
   let remaining=Math.max(0,offset);
   for(let i=0;i<parts.length;i++){
    const p=parts[i],length=p.textContent.length;
    if(remaining<length||remaining===length&&(!next||i===parts.length-1)||i===parts.length-1){
     for(const n of runs(p)){if(remaining<=n.length)return {p,n,at:remaining};remaining-=n.length;}
     return {p,n:p,at:p.childNodes.length};
    }
    remaining-=length;
   }
  }
  function restoreLogical(pos,focus=true){
   if(!pos)return;
   const parts=pieces(paragraphFor(pos.id));if(!parts.length)return;
   const a=logicalPoint(parts,pos.anchor,pos.anchorNext),h=logicalPoint(parts,pos.head,pos.headNext);
   if(focus&&content.activeElement!==h.p)h.p.focus({preventScroll:true});
   const s=content.getSelection();s.setBaseAndExtent(a.n,a.at,h.n,h.at);
  }
  const collapsed=(id,position,next=true)=>({id,anchor:position,head:position,anchorNext:next,headNext:next});
  function revealClauseCaret(){
   // The editing iframe is as tall as the document. Focus alone cannot reveal a
   // caret moved across a sheet gap in an outer scrolling panel or viewport.
   if(frame.ownerDocument.activeElement!==frame||!isClause(content.activeElement))return;
   const selection=content.getSelection();
   if(!selection?.rangeCount||!selection.focusNode)return;
   const range=content.createRange();range.setStart(selection.focusNode,selection.focusOffset);range.collapse(true);
   const rect=range.getClientRects()[0]||content.activeElement.querySelector('[data-hwp-caret-end]')?.getBoundingClientRect();
   if(!rect)return;
   const outer=frame.ownerDocument,view=outer.defaultView;
   function delta(top,bottom){
    const frameBox=frame.getBoundingClientRect(),scale=frameBox.height/(frame.offsetHeight||frameBox.height)||1;
    const lineTop=frameBox.top+(frame.clientTop+rect.top)*scale;
    const lineBottom=frameBox.top+(frame.clientTop+rect.bottom)*scale;
    const inset=Math.min(24,(bottom-top)/6);
    if(lineTop<top+inset)return lineTop-top-inset;
    if(lineBottom>bottom-inset)return lineBottom-bottom+inset;
    return 0;
   }
   for(let panel=frame.parentElement;panel&&panel!==outer.scrollingElement;panel=panel.parentElement){
    if(panel.scrollHeight<=panel.clientHeight||!/(auto|scroll|overlay)/.test(view.getComputedStyle(panel).overflowY))continue;
    const top=panel.getBoundingClientRect().top+panel.clientTop;
    panel.scrollTop+=delta(top,top+panel.clientHeight);
   }
   const viewport=view.visualViewport,top=viewport?.offsetTop||0;
   const dy=delta(top,top+(viewport?.height||view.innerHeight));
   if(dy)view.scrollBy(0,dy);
  }
  function moveCaret(pos){
   const old=decorating;decorating=true;
   try{restoreLogical(pos);}finally{decorating=old;}
   rememberCaret();
   const sel=content.getSelection(),p=paragraphAt(sel?.focusNode);
   if(p){selected=paragraphId(p);syncToolbar();revealClauseCaret();}
  }
  // Reparenting the focused paragraph can fire focusout before the new sheet is ready.
  let decorating=false;
  const decorate=(write,selection)=>{
   if(decorating||composingParagraph&&!write)return;
   const pos=selection===undefined&&document.activeElement===frame?logicalSelection():selection;
   decorating=true;
   try{
    if(type==='plan')layout?.joinPlanFragments?.(content);
    write?.();
    signatureColumns(content,type,common);
    for(const p of content.querySelectorAll('[data-hwp-p]')){
     formatParagraph(p,styles[p.dataset.hwpP]);
     for(const part of p.querySelectorAll(':scope>.dfcfl-sign-piece'))formatParagraph(part,styles[p.dataset.hwpP]?.parts?.[part.dataset.signaturePart]);
     if(p.hasAttribute('data-hwp-editable')&&!p.hasAttribute('data-facility-cell'))caretEnd(p);
    }
    layout?.apply(content,type,{native,common});
    if(pos)restoreLogical(pos);
   }finally{decorating=false;}
  };decorate();
  const size=()=>{if(!destroyed&&frame.isConnected)frame.style.height=Math.ceil(body.getBoundingClientRect().height+12)+'px';};
  const observer=new ResizeObserver(size);observer.observe(body);content.fonts?.ready.then(()=>{if(!destroyed){decorate();size();}});body.querySelectorAll('img').forEach(img=>img.addEventListener('load',size));
  const editingText=paragraphText;
  const lastCommitted=new Map([...content.querySelectorAll('[data-hwp-p]')].map(p=>[Number(p.dataset.hwpP),editingText(p)]));
  const currentFormat=()=>{const base={...byIndex.get(Number(selected))?.format,...cleanFormat(styles[selected])};if(!selectedPart)return base;for(const key of ['marginLeft','marginRight','spaceBefore','spaceAfter','textIndent'])delete base[key];base.textAlign='left';return {...base,...styles[selected]?.parts?.[selectedPart]};};
  const syncToolbar=({refreshText=false}={})=>{
   const p=selected&&content.querySelector('[data-hwp-p="'+selected+'"]'),f=currentFormat(),part=selectedPart&&p?.querySelector('[data-signature-part="'+selectedPart+'"]');toolbar.querySelector('.dfcw-format-target').textContent=(p?.getAttribute('aria-label')||'수정할 문단 선택')+(selectedPart?' · '+partLabel(selectedPart):'');
   rangePanel.hidden=!p?.classList.contains('dfcfl-signature');if(!rangePanel.hidden){const options=signatureParts(selected).filter(key=>p.querySelector('[data-signature-part="'+key+'"]'));rangeSelect.innerHTML='<option value="">문단 전체</option>'+options.map(key=>'<option value="'+key+'">'+partLabel(key)+'</option>').join('');rangeSelect.value=selectedPart||'';}
   toolbar.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!facilityPanel.contains(n))n.disabled=!enabled||!p||!!composingParagraph;});
   if(pageSelect){
    const eligible=!!p&&root.DF_CONTRACT_FORM_LAYOUT?.canSetPlanPageBreak?.(selected);
    const focus=paragraphAt(content.getSelection()?.focusNode);
    const page=eligible?(paragraphId(focus)===selected?focus:p).closest('[data-form-page]')?.dataset.formPage:null;
    pageSelect.disabled=!enabled||!eligible||!!composingParagraph;
    pageSelect.value=eligible?common.plan_page_breaks?.[selected]||'':'';
    pageNumber.textContent=page?page+'쪽':'';
    pageHint.textContent=eligible?(pageSelect.value==='flow'?'앞쪽에 공간이 있으면 앞 문단에 이어집니다.':''):'본문에서 조항 제목이나 문단을 선택하세요.';
    pageHint.hidden=!pageHint.textContent;
   }
   const canText=!!p?.hasAttribute('data-hwp-editable')&&!p.hasAttribute('data-hwp-break-only')&&!p.hasAttribute('data-facility-cell');
   textEditor.readOnly=!canText;textEditor.disabled=!enabled||!p||!!composingParagraph;
   textPanel.firstChild.textContent=p?.hasAttribute('data-hwp-break-only')?'자동 입력 내용 · 줄바꿈 조정':'선택한 문단 내용';
   if((refreshText||document.activeElement!==textEditor)&&!panelComposing)textEditor.value=part?.textContent??paragraphText(p);
   resetBreaks.disabled=!enabled||!p?.hasAttribute('data-hwp-editable')||!!composingParagraph;
   facilityEditor?.setEditable(enabled&&!composingParagraph);
   breakButton.disabled=breakButton.disabled||!p?.hasAttribute('data-hwp-editable')||!supportsBreaks;
   const face=toolbar.querySelector('select[aria-label="글꼴"]'),font=f.fontFamily||'';if(font&&![...face.options].some(o=>o.value===font)){const o=document.createElement('option');o.value=font;o.textContent=font;face.append(o);}face.value=font;if(document.activeElement!==toolbar.querySelector('input'))toolbar.querySelector('input').value=f.fontSize??'';
   for(const b of toolbar.querySelectorAll('[aria-pressed]'))b.setAttribute('aria-pressed',String(f[b.dataset.format]===true));
   for(const input of spacingPanel.querySelectorAll('input'))if(document.activeElement!==input)input.value=f[input.dataset.spacing]??'';
  };
  const setEditable=value=>{enabled=!!value;if(!enabled)cancelPending();content.querySelectorAll('[data-hwp-editable]').forEach(n=>{n.contentEditable=enabled?(n.hasAttribute('data-hwp-break-only')?'true':'plaintext-only'):'false';n.setAttribute('aria-readonly',String(!enabled));});facilityEditor?.setEditable(enabled);syncToolbar();};setEditable(enabled);
  pageSelect?.addEventListener('change',()=>{
   const rule=pageSelect.value,p=selected&&content.querySelector('[data-hwp-p="'+selected+'"]');
   if(!enabled||destroyed||composingParagraph||!p||!root.DF_CONTRACT_FORM_LAYOUT?.canSetPlanPageBreak?.(selected)||!['','flow','before'].includes(rule))return;
   flushPending();
   const stored=common.plan_page_breaks||{};
   if((stored[selected]||'')===rule)return;
   const rules={...stored};
   if(rule)rules[selected]=rule;else delete rules[selected];
   common.plan_page_breaks=rules;
   decorate();size();syncToolbar();
   options.onChange?.({type,commonPatch:{plan_page_breaks:{...rules}}});
   p.scrollIntoView?.({block:'nearest',inline:'nearest'});
  });
  const emit=index=>options.onChange?.({type,index,text:overrides[index]??paragraphText(paragraphFor(index)),commonPatch:{},overrides:{...overrides},styles:JSON.parse(JSON.stringify(styles))});
  const applyFormat=(patch,reset=false)=>{
   flushPending();const p=selected&&content.querySelector('[data-hwp-p="'+selected+'"]');if(!enabled||!p||destroyed)return;
   if(selectedPart){const next={...(styles[selected]||{})},parts={...(next.parts||{})};if(reset)delete parts[selectedPart];else{const local=cleanFormat({...parts[selectedPart],...patch});if(Object.keys(local).length)parts[selectedPart]=local;else delete parts[selectedPart];}if(Object.keys(parts).length)next.parts=parts;else delete next.parts;if(Object.keys(next).length)styles[selected]=next;else delete styles[selected];}
   else if(reset)delete styles[selected];else{const next={...cleanFormat({...styles[selected],...patch})};if(styles[selected]?.parts)next.parts=styles[selected].parts;if(Object.keys(next).length)styles[selected]=next;else delete styles[selected];}
   const text=paragraphText(p),offset=selectionOffset(p);
   decorate(()=>{p.innerHTML=originals.get(Number(selected))||'';replaceText(p,text);for(const [key,old]of Object.entries(originalInline.get(selected)||{}))if(old.value)p.style.setProperty(key,old.value,old.priority);else p.style.removeProperty(key);});
   facilityEditor?.refreshStyles?.();if(!isClause(p)&&document.activeElement===frame)restoreSelection(p,offset);syncToolbar();emit(Number(selected));size();
  };
  toolbar.querySelectorAll('button[data-format]').forEach(b=>{b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{const key=b.dataset.format;if(key==='reset')applyFormat({},true);else if(['left','center','right'].includes(key))applyFormat({textAlign:key});else applyFormat({[key]:!(currentFormat()[key]===true)});});});
  toolbar.querySelector('select[aria-label="글꼴"]').addEventListener('change',e=>applyFormat({fontFamily:e.target.value||null}));
  const fontSizeInput=toolbar.querySelector('input');
  fontSizeInput.addEventListener('input',e=>{const value=Number(e.target.value);if(e.target.value!==''&&(!Number.isFinite(value)||value<6||value>96))return;applyFormat({fontSize:e.target.value===''?null:value});});
  fontSizeInput.addEventListener('change',e=>{const value=Number(e.target.value);if(e.target.value!==''&&(!Number.isFinite(value)||value<6||value>96)){syncToolbar();return;}applyFormat({fontSize:e.target.value===''?null:value});});
  for(const input of spacingPanel.querySelectorAll('input')){const change=event=>{const value=Number(input.value),valid=input.value===''||Number.isFinite(value)&&value>=Number(input.min)&&value<=Number(input.max);if(!valid){if(event.type==='change')syncToolbar();return;}applyFormat({[input.dataset.spacing]:input.value===''?null:value});};input.addEventListener('input',change);input.addEventListener('change',change);}
  function rememberCaret(){
   const pos=logicalSelection();
   if(pos){savedCaret={index:pos.id,start:Math.min(pos.anchor,pos.head),end:Math.max(pos.anchor,pos.head),pos};return;}
   const selection=content.getSelection();if(!selection?.rangeCount)return;const range=selection.getRangeAt(0),p=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer.closest?.('[data-hwp-p]'):range.commonAncestorContainer.parentElement?.closest('[data-hwp-p]');
   if(!p||!p.hasAttribute('data-hwp-editable'))return;const prefix=range.cloneRange();prefix.selectNodeContents(p);prefix.setEnd(range.startContainer,range.startOffset);const through=range.cloneRange();through.selectNodeContents(p);through.setEnd(range.endContainer,range.endOffset);savedCaret={index:p.dataset.hwpP,start:prefix.toString().length,end:through.toString().length};
  }
  content.addEventListener('selectionchange',rememberCaret);
  const selectTarget=event=>{const p=event.target.closest('[data-hwp-format]');if(p){const part=event.target.closest('[data-signature-part]');selectedPart=part?.dataset.signaturePart||(p.classList.contains('dfcfl-signature')?(selected===p.dataset.hwpP?selectedPart:'client'):null);selected=paragraphId(p);syncToolbar();}};
  body.addEventListener('focusin',selectTarget);body.addEventListener('click',selectTarget);
  rangeSelect.addEventListener('change',()=>{selectedPart=rangeSelect.value||null;syncToolbar({refreshText:true});});
  function insertPlain(p,text,{restoreSaved=false}={}){
   if(!enabled||destroyed||!p?.hasAttribute('data-hwp-editable'))return false;
   if(isClause(p)){
    const pos=(restoreSaved&&savedCaret?.pos?.id===paragraphId(p)?savedCaret.pos:logicalSelection())||collapsed(paragraphId(p),paragraphText(p).length);
    return replaceClauseSelection(p,pos,text);
   }
   if(p.hasAttribute('data-facility-cell')&&facilityEditor&&text==='\n'){const changed=facilityEditor.insertLineBreak(p,savedCaret?.index===p.dataset.hwpP?savedCaret:undefined);rememberCaret();syncToolbar({refreshText:true});return changed;}
   const selection=content.getSelection();let range=selection?.rangeCount&&p.contains(selection.getRangeAt(0).commonAncestorContainer)?selection.getRangeAt(0):content.createRange();
   if(savedCaret?.index===p.dataset.hwpP&&(restoreSaved||!p.contains(range.commonAncestorContainer))){
    const nodes=runs(p),at=offset=>{let left=offset;for(const node of nodes){if(left<=node.length)return [node,left];left-=node.length;}const last=nodes.at(-1);return last?[last,last.length]:[p,0];};
    range=content.createRange();const from=at(savedCaret.start),to=at(savedCaret.end);range.setStart(...from);range.setEnd(...to);
   }
   if(!p.contains(range.commonAncestorContainer)){range.selectNodeContents(p);range.collapse(false);}if(p.hasAttribute('data-hwp-break-only')&&!range.collapsed)range.collapse(true);range.deleteContents();const node=content.createTextNode(text);range.insertNode(node);range.setStart(node,node.length);range.collapse(true);selection.removeAllRanges();selection.addRange(range);selected=p.dataset.hwpP;
   const changed=commitParagraph(p);rememberCaret();syncToolbar({refreshText:restoreSaved});return changed;
  }
  breakButton.addEventListener('click',()=>{
   const p=selected&&content.querySelector('[data-hwp-p="'+selected+'"]');
   if(document.activeElement===textEditor&&!textEditor.readOnly&&!textEditor.disabled){const at=textEditor.selectionStart,end=textEditor.selectionEnd;panelDraft={index:selected,text:textEditor.value.slice(0,at)+'\n'+textEditor.value.slice(end)};commitPanel();syncToolbar({refreshText:true});textEditor.setSelectionRange(at+1,at+1);return;}
   flushPending();insertPlain(p,'\n',{restoreSaved:true});
  });
  function commitPanel(){
   const draft=panelDraft;panelDraft=null;if(!draft||!enabled||destroyed)return false;const p=content.querySelector('[data-hwp-p="'+draft.index+'"]');if(!p?.hasAttribute('data-hwp-editable')||p.hasAttribute('data-hwp-break-only')||p.hasAttribute('data-facility-cell'))return false;
   if(!isClause(p))replaceText(p,draft.text);const changed=commitParagraph(p,{restore:false,text:isClause(p)?draft.text:undefined});syncToolbar();return changed;
  }
  textEditor.addEventListener('focus',()=>{if(savedCaret?.index===selected&&!textEditor.readOnly){const length=textEditor.value.length;textEditor.setSelectionRange(Math.min(savedCaret.start,length),Math.min(savedCaret.end,length));}});
  textEditor.addEventListener('compositionstart',()=>{panelComposing=true;});
  textEditor.addEventListener('compositionend',()=>{panelComposing=false;panelDraft={index:selected,text:textEditor.value};commitPanel();});
  textEditor.addEventListener('input',event=>{panelDraft={index:selected,text:textEditor.value};if(!event.isComposing&&!panelComposing)commitPanel();});
  textEditor.addEventListener('blur',()=>{panelComposing=false;commitPanel();});
  resetBreaks.addEventListener('mousedown',event=>event.preventDefault());
  resetBreaks.addEventListener('click',()=>{
   flushPending();const p=selected&&content.querySelector('[data-hwp-p="'+selected+'"]');if(!enabled||!p?.hasAttribute('data-hwp-editable'))return;
   if(p.hasAttribute('data-facility-cell')&&facilityEditor){facilityEditor.setCellText(p,p.textContent.replace(/\n/g,''));syncToolbar({refreshText:true});return;}
   if(p.hasAttribute('data-hwp-break-only')){
    const map={...(common.contract_breaks||{})};delete map[selected];common.contract_breaks=map;delete overrides[selected];p.innerHTML=originals.get(Number(selected))||'';replaceText(p,changes()[selected]??model.templateParagraphs(type)[selected]);lastCommitted.set(Number(selected),editingText(p));decorate();syncToolbar({refreshText:true});options.onChange?.({type,index:Number(selected),commonPatch:{contract_breaks:map},overrides:{...overrides},styles:JSON.parse(JSON.stringify(styles))});size();
   }else{const text=paragraphText(p).replace(/\n/g,'');if(!isClause(p))replaceText(p,text);commitParagraph(p,{text,restore:document.activeElement===frame});syncToolbar({refreshText:true});}
  });
  let inputCaret=null;
  const undo=[],redo=[];
  const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ko',{granularity:'grapheme'}):null;
  function rememberEdit(id,before,after,prior,following){
   if(before===undefined)return;
   let at=0,endBefore=before.length,endAfter=after.length;
   while(at<endBefore&&at<endAfter&&before[at]===after[at])at++;
   while(endBefore>at&&endAfter>at&&before[endBefore-1]===after[endAfter-1]){endBefore--;endAfter--;}
   id=String(id);
   undo.push({id,at,removed:before.slice(at,endBefore),added:after.slice(at,endAfter),
    prior:prior?.id===id?prior:collapsed(id,endBefore),following:following?.id===id?following:collapsed(id,endAfter)});
   if(undo.length>100)undo.shift();
   redo.length=0;
  }
  function applyHistory(forward){
   const stack=forward?redo:undo,entry=stack.at(-1);if(!entry)return;
   const p=paragraphFor(entry.id);if(!p)return;
   const text=paragraphText(p),from=forward?entry.removed:entry.added,to=forward?entry.added:entry.removed;
   if(text.slice(entry.at,entry.at+from.length)!==from)return;
   const caret=forward?entry.following:entry.prior;
   selected=entry.id;
   const changed=commitParagraph(p,{text:text.slice(0,entry.at)+to+text.slice(entry.at+from.length),caret,history:false});
   if(changed){stack.pop();(forward?undo:redo).push(entry);rememberCaret();syncToolbar({refreshText:true});}
  }
  function replaceClauseSelection(p,pos,insert){
   const id=paragraphId(p),value=paragraphText(p);
   const at=Math.min(pos.anchor,pos.head),end=Math.max(pos.anchor,pos.head),after=collapsed(id,at+insert.length);
   selected=id;
   const changed=commitParagraph(p,{text:value.slice(0,at)+insert+value.slice(end),caret:after,priorCaret:pos});
   if(!changed)moveCaret(after);
   rememberCaret();syncToolbar({refreshText:true});return changed;
  }
  function nextCharacter(value,at,forward){
   if(forward&&at>=value.length||!forward&&at<=0)return at;
   if(graphemes){
    const step=graphemes.segment(value).containing(forward?at:at-1);
    return forward?step.index+step.segment.length:step.index;
   }
   if(forward)return at+(value.codePointAt(at)>0xffff?2:1);
   return at-(/[\uDC00-\uDFFF]/.test(value[at-1])&&at>1?2:1);
  }
  function deleteAtSeam(p,pos,forward){
   const part=paragraphAt(content.getSelection()?.focusNode),parts=pieces(p);
   if(!part||parts.length<2||!pos)return false;
   const range=content.getSelection().getRangeAt(0);
   if(pos.anchor!==pos.head){
    if(part.contains(range.commonAncestorContainer))return false;
    replaceClauseSelection(p,pos,'');return true;
   }
   const local=pointOffset(part,range.endContainer,range.endOffset),idx=parts.indexOf(part);
   if(forward?idx===parts.length-1||local!==part.textContent.length:idx===0||local!==0)return false;
   const to=nextCharacter(paragraphText(p),pos.head,forward);
   replaceClauseSelection(p,{...pos,head:to},'');return true;
  }
  function caretRangeAt(x,y){
   const pos=content.caretPositionFromPoint?.(x,y);
   if(pos){const range=content.createRange();range.setStart(pos.offsetNode,pos.offset);range.collapse(true);return range;}
   return content.caretRangeFromPoint?.(x,y);
  }
  function verticalEdge(part,forward){
   const nodes=runs(part).filter(n=>n.length);
   const node=forward?nodes.at(-1):nodes[0],range=content.createRange();
   if(!node)return part.getBoundingClientRect();
   range.selectNodeContents(node);
   const rects=range.getClientRects();
   return (forward?rects[rects.length-1]:rects[0])||part.getBoundingClientRect();
  }
  function clauseKey(event,p){
   if(!enabled)return false;
   const pos=logicalSelection();if(!pos)return false;
   const key=event.key,command=event.ctrlKey||event.metaKey;
   if(command&&(!event.altKey)&&(/^[zZ]$/.test(key)||/^[yY]$/.test(key))){
    event.preventDefault();applyHistory(key.toLowerCase()==='y'||event.shiftKey);return true;
   }
   const parts=pieces(p);if(parts.length<2)return false;
   if(command&&key.toLowerCase()==='a'){
    event.preventDefault();moveCaret({...collapsed(pos.id,0),head:paragraphText(p).length});return true;
   }
   if(key==='Backspace'||key==='Delete'){
    if(!deleteAtSeam(p,pos,key==='Delete'))return false;
    event.preventDefault();return true;
   }
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)||command||event.altKey)return false;
   const s=content.getSelection(),part=paragraphAt(s.focusNode),idx=parts.indexOf(part);
   if(idx<0)return false;
   const forward=key==='ArrowRight'||key==='ArrowDown',neighbor=parts[idx+(forward?1:-1)];
   const horizontal=key==='ArrowRight'||key==='ArrowLeft',local=pointOffset(part,s.focusNode,s.focusOffset);
   let to=pos.head,next=forward;
   if(pos.anchor!==pos.head&&!event.shiftKey&&horizontal){
    to=forward?Math.max(pos.anchor,pos.head):Math.min(pos.anchor,pos.head);
   }else if(horizontal){
    if(pos.anchor!==pos.head&&event.shiftKey&&!part.contains(s.anchorNode)){
     to=nextCharacter(paragraphText(p),pos.head,forward);
    }else if(!neighbor||(forward?local!==part.textContent.length:local!==0))return false;
   }else{
    if(!neighbor)return false;
    const caret=content.createRange();caret.setStart(s.focusNode,s.focusOffset);caret.collapse(true);
    const rect=caret.getBoundingClientRect(),edge=verticalEdge(part,forward);
    if(!rect.height||Math.abs(rect.top-edge.top)>Math.max(2,rect.height*.55))return false;
    const row=verticalEdge(neighbor,!forward),x=Math.max(row.left+.5,Math.min(row.right-.5,rect.left));
    const hit=caretRangeAt(x,row.top+row.height/2);
    const base=parts.slice(0,idx+(forward?1:-1)).reduce((n,el)=>n+el.textContent.length,0);
    const offset=hit&&neighbor.contains(hit.startContainer)?pointOffset(neighbor,hit.startContainer,hit.startOffset):forward?0:neighbor.textContent.length;
    to=base+offset;next=offset===0;
   }
   event.preventDefault();
   moveCaret(event.shiftKey?{...pos,head:to,headNext:next}:collapsed(pos.id,to,next));return true;
  }
  function clauseBeforeInput(event,p){
   const pos=logicalSelection();inputCaret=pos;
   if(!pos)return false;
   if(event.inputType==='historyUndo'||event.inputType==='historyRedo'){
    event.preventDefault();applyHistory(event.inputType==='historyRedo');return true;
   }
   if(event.inputType==='deleteContentBackward'||event.inputType==='deleteContentForward'){
    if(!deleteAtSeam(p,pos,event.inputType==='deleteContentForward'))return false;
    event.preventDefault();return true;
   }
   const s=content.getSelection();
   if(pos.anchor!==pos.head&&paragraphAt(s.anchorNode)!==paragraphAt(s.focusNode)&&event.inputType==='insertText'&&event.data!==null){
    event.preventDefault();replaceClauseSelection(p,pos,event.data);return true;
   }
   return false;
  }
  for(const kind of ['copy','cut'])body.addEventListener(kind,event=>{
   const pos=logicalSelection(),s=content.getSelection();
   if(!pos||pos.anchor===pos.head||paragraphAt(s.anchorNode)===paragraphAt(s.focusNode)||!event.clipboardData)return;
   const p=paragraphFor(pos.id),text=paragraphText(p);
   event.preventDefault();
   event.clipboardData.setData('text/plain',text.slice(Math.min(pos.anchor,pos.head),Math.max(pos.anchor,pos.head)));
   if(kind==='cut'&&enabled&&!composingParagraph)replaceClauseSelection(p,pos,'');
  });
  // Separate editable page surfaces share one mouse selection for a split paragraph.
  // Double-click word selection and touch selection stay with the browser.
  let dragSelection=null;
  function hitClause(event){
   const hit=caretRangeAt(event.clientX,event.clientY);
   const p=paragraphAt(hit?.startContainer);
   if(!hit||!isClause(p))return null;
   const parts=pieces(p);
   if(parts.length<2)return null;
   const local=pointOffset(p,hit.startContainer,hit.startOffset);
   const offset=parts.slice(0,parts.indexOf(p)).reduce((sum,part)=>sum+part.textContent.length,local);
   return {id:paragraphId(p),offset,next:local===0};
  }
  body.addEventListener('mousedown',event=>{
   dragSelection=null;
   if(!enabled||composingParagraph||event.sourceCapabilities?.firesTouchEvents||event.button!==0||event.detail!==1||event.ctrlKey||event.metaKey||event.altKey)return;
   const target=paragraphAt(event.target);if(!isClause(target))return;
   const hit=hitClause(event);if(!hit||paragraphId(target)!==hit.id)return;
   const prior=event.shiftKey&&logicalSelection();
   const pos=prior?.id===hit.id?{...prior,head:hit.offset,headNext:hit.next}:collapsed(hit.id,hit.offset,hit.next);
   event.preventDefault();dragSelection=pos;moveCaret(pos);
  });
  content.addEventListener('mousemove',event=>{
   if(!dragSelection)return;
   if(!(event.buttons&1)){dragSelection=null;return;}
   const hit=hitClause(event);if(!hit||hit.id!==dragSelection.id)return;
   event.preventDefault();
   moveCaret({...dragSelection,head:hit.offset,headNext:hit.next});
  });
  content.addEventListener('mouseup',()=>{dragSelection=null;});
  body.addEventListener('keydown',event=>{const p=event.target.closest('[data-hwp-editable]');if(!p||event.isComposing||composingParagraph||event.keyCode===229)return;if(isClause(p)&&clauseKey(event,p))return;if(event.key==='Enter'){event.preventDefault();if(supportsBreaks)insertPlain(p,'\n');return;}const key={b:'bold',i:'italic',u:'underline'}[event.key.toLowerCase()];if(key&&(event.ctrlKey||event.metaKey)){event.preventDefault();selected=paragraphId(p);applyFormat({[key]:!(currentFormat()[key]===true)});}});
  body.addEventListener('beforeinput',event=>{
   const p=event.target.closest('[data-hwp-editable]');if(!p)return;if(!enabled){event.preventDefault();return;}if(event.isComposing||composingParagraph)return;
   if(isClause(p)&&clauseBeforeInput(event,p))return;
   if(event.inputType==='insertParagraph'||event.inputType==='insertLineBreak'){event.preventDefault();if(supportsBreaks)insertPlain(p,'\n');return;}
   if(!p.hasAttribute('data-hwp-break-only'))return;
   const selection=content.getSelection(),range=selection?.rangeCount?selection.getRangeAt(0):null,offset=selectionOffset(p),text=editingText(p);let allowed=false;
   if(range&&p.contains(range.commonAncestorContainer)){
    if(!range.collapsed)allowed=/^\n+$/.test(range.toString())&&event.inputType.startsWith('delete');
    else if(event.inputType==='deleteContentBackward')allowed=offset>0&&text[offset-1]==='\n';
    else if(event.inputType==='deleteContentForward')allowed=text[offset]==='\n';
   }if(!allowed)event.preventDefault();
  });
  body.addEventListener('paste',event=>{const p=event.target.closest('[data-hwp-editable]');if(!p)return;event.preventDefault();if(!enabled||composingParagraph)return;let text=(event.clipboardData?.getData('text/plain')||'').replace(/\r\n?/g,'\n');if(!supportsBreaks)text=text.replace(/\n/g,' ');if(p.hasAttribute('data-hwp-break-only')&&!/^\n*$/.test(text))return;insertPlain(p,text);});
  function commitParagraph(p,{restore=true,text,caret,history=true,priorCaret}={}){
   if(!p||!p.isConnected||!enabled||destroyed)return false;
   const index=Number(paragraphId(p)),before=lastCommitted.get(index),clause=isClause(p);
   text=text??editingText(p);
   if(before===text)return false;
   const pos=clause&&restore?(caret||logicalSelection()):null;
   const offset=clause?null:selectionOffset(p);
   if(clause)p=paragraphFor(index);
   let breakPatch=null;
   if(supportsBreaks&&typeof model.captureBreaks==='function'){
    const baseCommon={...common,[breakKey]:{}},base=model.buildChanges(type,baseCommon,{})[index]??model.templateParagraphs(type)[index],sameText=model.displayText(base).replace(/\n/g,'')===text.replace(/\n/g,''),captured=sameText?model.captureBreaks(base,text):null;
    if(captured!==null){const map={...(common[breakKey]||{})};map[index]=captured;common[breakKey]=map;breakPatch={[breakKey]:map};delete overrides[index];}
    else if(p.hasAttribute('data-hwp-break-only')){const current=changes()[index]??model.templateParagraphs(type)[index];p.innerHTML=originals.get(index)||'';replaceText(p,current);decorate();restoreSelection(p,offset);return false;}
   }
   const raw=byIndex.get(index)?.rawText?.replace(/\r$/,'')||'';if(!breakPatch)overrides[index]=retainAnchors(raw,text);
   // Reapply source run styles, including mixed-font labels, after plaintext paste.
   const write=()=>{p.innerHTML=originals.get(index)||'';replaceText(p,text);};
   let patch=breakPatch||{};if(!breakPatch&&typeof model.extractCommon==='function'){
    const next=model.extractCommon(type,index,supportsBreaks?text.replace(/\n/g,''):text,common)||common;
    for(const [key,value]of Object.entries(next))if(common[key]!==value)patch[key]=value;
    if(Object.keys(patch).length){Object.assign(common,patch);delete overrides[index];}
   }
   if(!breakPatch&&supportsBreaks&&model.descriptors(type).primary[index]&&typeof model.captureBreaks==='function'&&(text.includes('\n')||Object.prototype.hasOwnProperty.call(common[breakKey]||{},index))){
    const base=model.buildChanges(type,{...common,[breakKey]:{}},{})[index]??model.templateParagraphs(type)[index],captured=model.captureBreaks(base,text);
    if(captured!==null){const map={...(common[breakKey]||{})};map[index]=captured;common[breakKey]=map;patch[breakKey]=map;delete overrides[index];}
   }
   if(clause&&history)rememberEdit(index,before,text,priorCaret||inputCaret,pos);
   inputCaret=null;
   lastCommitted.set(index,text);decorate(write,pos);if(restore&&!clause)restoreSelection(p,offset);if(clause&&selected===String(index))syncToolbar();options.onChange?.({type,index,text:overrides[index]??text,commonPatch:patch,overrides:{...overrides},styles:JSON.parse(JSON.stringify(styles))});size();if(clause&&pos)revealClauseCaret();return true;
  }
  function flushPending(){facilityEditor?.flushPending();panelComposing=false;const panelChanged=commitPanel(),p=pendingParagraph||composingParagraph;cancelPending();const changed=commitParagraph(p);syncToolbar();return panelChanged||changed;}
  function deferComposition(p){pendingParagraph=p;if(compositionTimer!==null)root.clearTimeout(compositionTimer);compositionTimer=root.setTimeout(()=>{compositionTimer=null;if(composingParagraph||destroyed||!enabled)return;flushPending();},0);}
  body.addEventListener('compositionstart',event=>{const p=event.target.closest('[data-hwp-editable]');if(!p||!enabled||destroyed)return;if(pendingParagraph&&pendingParagraph!==p)flushPending();composingParagraph=p;pendingParagraph=p;explicitComposition=true;selected=paragraphId(p);inputCaret=logicalSelection();syncToolbar();});
  body.addEventListener('compositionend',event=>{const p=event.target.closest('[data-hwp-editable]');if(!p||!enabled||destroyed)return;composingParagraph=null;explicitComposition=false;deferComposition(p);syncToolbar();});
  body.addEventListener('input',event=>{const p=event.target.closest('[data-hwp-editable]');if(!p||!enabled||destroyed)return;if(event.isComposing){composingParagraph=p;pendingParagraph=p;return;}if(composingParagraph&&explicitComposition){pendingParagraph=p;return;}if(composingParagraph||pendingParagraph===p){composingParagraph=null;deferComposition(p);return;}commitParagraph(p);});
  body.addEventListener('focusout',()=>{
   if(destroyed||decorating||layout?.isPlanReflowing?.(content))return;flushPending();const next=changes();
   const active=paragraphId(paragraphAt(content.activeElement));
   const stale=Object.keys(next).filter(id=>id!==active&&paragraphFor(id)&&paragraphText(paragraphFor(id))!==showText(next[id]));
   if(!stale.length)return;
   decorate(()=>{for(const id of stale){const p=paragraphFor(id),index=Number(id);p.innerHTML=originals.get(index)||'';replaceText(p,next[index]);lastCommitted.set(index,p.textContent);}});size();
  });
  if(type==='plan'&&root.DF_CONTRACT_FACILITY_EDITOR?.mount){
   facilityEditor=root.DF_CONTRACT_FACILITY_EDITOR.mount({document:content,panel:facilityPanel,rows:model.facilityRows(common,overrides),editable:enabled,replaceText,onSelect:({paragraph})=>{selected=paragraph===null?null:String(paragraph);syncToolbar();},layout:()=>{decorate();size();},onChange:rows=>{
    if(!enabled||destroyed)return;common.facilities=rows;for(let index=51;index<=55;index++){delete overrides[index];const p=content.querySelector('[data-hwp-p="'+index+'"]');if(p)lastCommitted.set(index,editingText(p));}
    options.onChange?.({type,commonPatch:{facilities:JSON.parse(JSON.stringify(rows))},overrides:{...overrides},styles:JSON.parse(JSON.stringify(styles))});size();
   }});
  }syncToolbar();size();const follow=followToolbar(host,toolbar);
  return {destroy(){destroyed=true;cancelPending();facilityEditor?.destroy();follow.destroy();observer.disconnect();host.classList.remove('dfcw-editing-layout');toolbar.remove();scroll.remove();},setEditable,changes,flushPending,styles:()=>JSON.parse(JSON.stringify(styles)),
   html(){flushPending();const copy=content.documentElement.cloneNode(true);copy.querySelectorAll('[contenteditable]').forEach(p=>{p.removeAttribute('contenteditable');p.removeAttribute('role');p.removeAttribute('aria-readonly');});return '<!doctype html>'+copy.outerHTML;},frame,
   update(values){if(values.common)common={...values.common};if(values.overrides)overrides={...values.overrides};if(values.styles)styles=cleanStyles(values.styles,validIndices);const next=changes(),active=paragraphId(paragraphAt(content.activeElement));decorate(()=>{for(const p of content.querySelectorAll('[data-hwp-p]')){const index=Number(p.dataset.hwpP);if(Object.prototype.hasOwnProperty.call(next,index)&&p.dataset.hwpP!==active&&!p.contains(content.activeElement)&&!p.hasAttribute('data-facility-cell')){p.innerHTML=originals.get(index)||'';replaceText(p,next[index]);lastCommitted.set(index,p.textContent);}}});facilityEditor?.update(model.facilityRows(common,overrides));syncToolbar();size();follow.update();},
  };
 }
 root.DF_CONTRACT_FORM_EDITOR={mount,_test:{replaceText,showText,retainAnchors,signatureColumns,cleanFormat,cleanStyles,formatParagraph,followToolbar}};
})(window);
