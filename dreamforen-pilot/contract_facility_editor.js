/* Facility rows for the original task-plan table. Data stays in common.facilities. */
(function(root){
 'use strict';
 const COLUMNS=[['emission','배출시설'],['prevention','방지시설'],['cycle','측정주기'],['items','측정항목'],['quantity','수량']];
 const copy=value=>JSON.parse(JSON.stringify(value));
 function normalize(value){
  const source=Array.isArray(value)&&value.length?value:[{}];
  if(source.length>100)throw Error('시설은 최대 100개까지 추가할 수 있습니다.');
  return source.map(row=>Object.fromEntries(COLUMNS.map(([key])=>[key,String(row?.[key]??'').replace(/\r\n?/g,'\n')])));
 }
 function mount(options={}){
  const doc=options.document,panel=options.panel;
  if(!doc?.querySelector||!panel?.append)throw Error('시설 편집 화면을 확인해주세요.');
  const first=doc.querySelector('[data-hwp-p="51"]'),table=first?.closest('table'),firstRow=first?.closest('tr');
  if(!table||!firstRow||firstRow.querySelectorAll('td').length!==5)throw Error('과업수행계획서의 측정시설 표를 찾지 못했습니다.');
  const template=firstRow.cloneNode(true),body=doc.body;
  let rows=normalize(options.rows),enabled=options.editable!==false,selected=0,destroyed=false,composing=null,pending=null;
  const replace=options.replaceText||((node,text)=>{node.textContent=text;});
  const owner=panel.ownerDocument,section=owner.createElement('section');section.className='dfcw-facility-editor';section.setAttribute('aria-label','측정시설 편집');
  const heading=owner.createElement('strong');heading.textContent='측정시설';
  const controls=owner.createElement('div');controls.className='dfcw-facility-actions';
  const chooser=owner.createElement('select');chooser.setAttribute('aria-label','수정할 시설');
  const add=owner.createElement('button');add.type='button';add.textContent='+ 시설 추가';
  const remove=owner.createElement('button');remove.type='button';remove.textContent='시설 삭제';
  controls.append(chooser,add,remove);section.append(heading,controls);
  const fields=new Map();
  for(const [key,title] of COLUMNS){
   const label=owner.createElement('label');label.textContent=title;
   const input=owner.createElement(['emission','prevention','items'].includes(key)?'textarea':'input');
   if(input.tagName==='TEXTAREA')input.rows=2;else input.type='text';
   input.setAttribute('aria-label','시설 '+title);input.dataset.facilityField=key;
   if(key==='quantity')input.inputMode='decimal';
   label.append(input);section.append(label);fields.set(key,input);
  }
  panel.append(section);
  const style=doc.createElement('style');style.dataset.facilityEditorStyle='452';style.textContent='[data-facility-row].dfcw-facility-selected{outline:1px dashed #80a4bc;outline-offset:-1px}@media print{[data-facility-row].dfcw-facility-selected{outline:none!important}}';doc.head.append(style);
  const rowNodes=()=>[...doc.querySelectorAll('tr[data-facility-row]')].sort((a,b)=>Number(a.dataset.facilityRow)-Number(b.dataset.facilityRow));
  const paragraph=(row,col)=>row.querySelector('[data-facility-cell="'+col+'"]');
  function caretEnd(p){
   // A trailing text LF needs one empty browser line for the next keystroke.
   // Keep the marker out of textContent/native data and never touch live IME.
   const markers=[...p.querySelectorAll('[data-facility-caret-end],[data-hwp-caret-end]')];
   if(!p.textContent.endsWith('\n')){markers.forEach(n=>n.remove());return;}
   const walker=doc.createTreeWalker(p,4);let last=null,node;
   while((node=walker.nextNode()))if(node.data.length)last=node;
   if(!last)return;
   if(markers.length===1&&last.nextSibling===markers[0])return;
   markers.forEach(n=>n.remove());const br=doc.createElement('br');br.dataset.facilityCaretEnd='1';last.parentNode.insertBefore(br,last.nextSibling);
  }
  function sync(){
   if(destroyed)return;
   selected=Math.max(0,Math.min(rows.length-1,selected));
   if(chooser.options.length!==rows.length){chooser.replaceChildren(...rows.map((_,i)=>{const o=owner.createElement('option');o.value=String(i);o.textContent='시설 '+(i+1);return o;}));}
   chooser.value=String(selected);add.disabled=!enabled||rows.length>=100||!!composing;remove.disabled=!enabled||rows.length<=1||!!composing;
   for(const [key,input]of fields){input.disabled=!enabled;if(owner.activeElement!==input)input.value=rows[selected][key];}
   rowNodes().forEach(row=>row.classList.toggle('dfcw-facility-selected',Number(row.dataset.facilityRow)===selected&&enabled));
  }
  function notify(){options.onChange?.(copy(rows));options.layout?.();}
  function decorateRow(row,index){
   row.dataset.facilityRow=String(index);row.querySelectorAll('[data-facility-caret-end],[data-hwp-caret-end]').forEach(n=>n.remove());
   [...row.querySelectorAll('td')].forEach((cell,col)=>{
    const p=cell.querySelector('p')||cell.appendChild(doc.createElement('p'));
    p.dataset.facilityCell=String(col);p.dataset.facilityIndex=String(index);
    if(index){for(const n of [p,...p.querySelectorAll('*')])for(const attr of [...n.attributes])if(attr.name.startsWith('data-hwp-'))n.removeAttribute(attr.name);}
    p.setAttribute('role','textbox');p.setAttribute('aria-label','시설 '+(index+1)+' '+COLUMNS[col][1]);p.setAttribute('aria-multiline','true');
    p.setAttribute('contenteditable',enabled?'plaintext-only':'false');p.setAttribute('aria-readonly',String(!enabled));
    replace(p,rows[index][COLUMNS[col][0]]);caretEnd(p);
   });
  }
  function rebuild(){
   if(destroyed)return;
   root.DF_CONTRACT_FORM_LAYOUT?.resetPlanFacilities?.(doc);
   const parent=firstRow.parentNode;if(!parent)throw Error('측정시설 표가 닫혔습니다.');
   [...parent.querySelectorAll('tr')].filter(row=>row!==firstRow&&row.hasAttribute('data-facility-row')).forEach(row=>row.remove());
   decorateRow(firstRow,0);
   for(let i=1;i<rows.length;i++){const row=template.cloneNode(true);decorateRow(row,i);parent.append(row);}
   sync();options.layout?.();
  }
  function locate(node){const p=node?.nodeType===1?node.closest('[data-facility-cell]'):node?.parentElement?.closest('[data-facility-cell]');if(!p||!table.isConnected||!doc.body.contains(p))return null;const row=Number(p.dataset.facilityIndex),col=Number(p.dataset.facilityCell);return Number.isInteger(row)&&rows[row]&&COLUMNS[col]?{p,row,col}:null;}
  function select(cell){if(!cell)return;selected=cell.row;sync();options.onSelect?.({row:cell.row,column:cell.col,paragraph:cell.row===0?51+cell.col:null});}
  function commit(cell){
   if(!cell||destroyed||!enabled)return false;
   const text=cell.p.textContent.replace(/\r\n?/g,'\n'),key=COLUMNS[cell.col][0];caretEnd(cell.p);
   if(rows[cell.row][key]===text){sync();return false;}
   rows[cell.row][key]=text;selected=cell.row;sync();notify();return true;
  }
  function commitPanel(input){
   if(!enabled||destroyed||!input?.dataset.facilityField)return false;
   const key=input.dataset.facilityField,text=input.value.replace(/\r\n?/g,'\n');if(rows[selected][key]===text)return false;
   rows[selected][key]=text;
   const row=rowNodes().find(n=>Number(n.dataset.facilityRow)===selected),cell=row&&paragraph(row,COLUMNS.findIndex(c=>c[0]===key));if(cell){replace(cell,text);caretEnd(cell);}
   sync();notify();return true;
  }
  function flushPending(){const value=pending;pending=null;composing=null;if(value?.panel)commitPanel(value.panel);else if(value)commit(value);sync();}
  function insert(cell,text){
   if(!enabled||destroyed||!cell)return;
   const selection=doc.getSelection(),current=selection?.rangeCount?selection.getRangeAt(0):null,range=current&&cell.p.contains(current.commonAncestorContainer)?current:doc.createRange();
   if(!current||!cell.p.contains(range.commonAncestorContainer)){range.selectNodeContents(cell.p);range.collapse(false);}
   range.deleteContents();const node=doc.createTextNode(text);range.insertNode(node);range.setStart(node,node.length);range.collapse(true);selection?.removeAllRanges();selection?.addRange(range);return commit(cell);
  }
  function insertLineBreak(node,caret){
   if(!enabled||destroyed)return false;flushPending();const cell=locate(node);if(!cell)return false;
   if(caret&&Number.isFinite(caret.start)&&Number.isFinite(caret.end)){
    const point=offset=>{const walker=doc.createTreeWalker(cell.p,4);let left=Math.max(0,Number(offset)),part,last;while((part=walker.nextNode())){last=part;if(left<=part.data.length)return [part,left];left-=part.data.length;}if(last)return [last,last.data.length];const blank=doc.createTextNode('');cell.p.append(blank);return [blank,0];};
    const range=doc.createRange(),start=point(caret.start),end=point(Math.max(caret.start,caret.end));range.setStart(...start);range.setEnd(...end);const selection=doc.getSelection();selection?.removeAllRanges();selection?.addRange(range);
   }
   return insert(cell,'\n');
  }
  function setCellText(node,text){
   if(!enabled||destroyed)return false;flushPending();const cell=locate(node);if(!cell)return false;replace(cell.p,String(text??'').replace(/\r\n?/g,'\n'));return commit(cell);
  }
  const handlers={
   focusin(event){const cell=locate(event.target);if(cell)select(cell);},
   click(event){const cell=locate(event.target);if(cell)select(cell);},
   compositionstart(event){const cell=locate(event.target);if(!cell)return;event.stopImmediatePropagation();if(!enabled)return;composing=cell;pending=cell;select(cell);},
   compositionend(event){const cell=locate(event.target);if(!cell)return;event.stopImmediatePropagation();composing=null;pending=cell;queueMicrotask(()=>{if(!composing&&pending===cell)flushPending();});},
   input(event){const cell=locate(event.target);if(!cell)return;event.stopImmediatePropagation();if(!enabled)return;if(event.isComposing||composing){pending=cell;return;}if(pending){pending=cell;queueMicrotask(()=>{if(!composing)flushPending();});return;}commit(cell);},
   keydown(event){const cell=locate(event.target);if(!cell)return;if(event.key==='Enter'&&!event.isComposing&&!composing&&event.keyCode!==229){event.preventDefault();event.stopImmediatePropagation();insert(cell,'\n');}},
   beforeinput(event){const cell=locate(event.target);if(!cell)return;event.stopImmediatePropagation();if(!enabled){event.preventDefault();return;}if(!event.isComposing&&!composing&&['insertParagraph','insertLineBreak'].includes(event.inputType)){event.preventDefault();insert(cell,'\n');}},
   paste(event){const cell=locate(event.target);if(!cell)return;event.preventDefault();event.stopImmediatePropagation();if(enabled&&!composing)insert(cell,(event.clipboardData?.getData('text/plain')||'').replace(/\r\n?/g,'\n'));},
   focusout(event){const cell=locate(event.target);if(!cell)return;event.stopImmediatePropagation();flushPending();}
  };
  for(const [name,handler]of Object.entries(handlers))body.addEventListener(name,handler,true);
  for(const input of fields.values()){
   input.addEventListener('compositionstart',()=>{composing={panel:input};pending=composing;sync();});
   input.addEventListener('compositionend',()=>{composing=null;pending={panel:input};queueMicrotask(()=>{if(!composing)flushPending();});});
   input.addEventListener('input',event=>{if(event.isComposing||composing){pending={panel:input};return;}commitPanel(input);});
   input.addEventListener('blur',()=>flushPending());
  }
  chooser.addEventListener('change',()=>{const value=Number(chooser.value);flushPending();selected=value;sync();});
  add.addEventListener('click',()=>{if(!enabled||destroyed||rows.length>=100||composing)return;flushPending();rows.splice(selected+1,0,{emission:'',prevention:'',cycle:rows[selected].cycle,items:'',quantity:'1'});selected++;rebuild();notify();});
  remove.addEventListener('click',()=>{if(!enabled||destroyed||rows.length<=1||composing)return;flushPending();rows.splice(selected,1);selected=Math.min(selected,rows.length-1);rebuild();notify();});
  rebuild();
  return {
   rows:()=>copy(rows),flushPending,insertLineBreak,setCellText,
   update(value){if(destroyed)return;flushPending();const next=normalize(value);if(JSON.stringify(next)===JSON.stringify(rows)){sync();return;}rows=next;rebuild();},
   setEditable(value){enabled=!!value;if(!enabled){pending=null;composing=null;}rowNodes().forEach(row=>row.querySelectorAll('[data-facility-cell]').forEach(p=>{p.setAttribute('contenteditable',enabled?'plaintext-only':'false');p.setAttribute('aria-readonly',String(!enabled));}));sync();},
   refreshStyles(){for(const row of rowNodes()){for(let col=0;col<5;col++){const target=paragraph(row,col),source=paragraph(firstRow,col);if(target&&source){if(Number(row.dataset.facilityRow)){target.className=source.className;target.setAttribute('style',source.getAttribute('style')||'');const spans=[...source.querySelectorAll('span')];[...target.querySelectorAll('span')].forEach((span,index)=>{const original=spans[index]||spans.at(-1);if(original){span.className=original.className;span.setAttribute('style',original.getAttribute('style')||'');}});}if(!composing)caretEnd(target);}}}options.layout?.();},
   destroy(){if(destroyed)return;destroyed=true;pending=null;composing=null;for(const [name,handler]of Object.entries(handlers))body.removeEventListener(name,handler,true);section.remove();style.remove();}
  };
 }
 root.DF_CONTRACT_FACILITY_EDITOR=Object.freeze({version:'452',mount,_test:{normalize}});
})(typeof window!=='undefined'?window:globalThis);
