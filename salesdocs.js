// DREAMFOREN v120.37 independent quotations and transaction statements
(function(){
  'use strict';
  const salesModule=type=>type==='quote'?'sales-quotes':'sales-statements';
  const permit=(module,action)=>window.DFMenuPermissions?window.DFMenuPermissions.can(module,action,true):true;
  const requireAction=(module,action)=>{if(permit(module,action))return true;alert('이 메뉴의 '+({create:'작성',update:'수정',delete:'삭제',upload:'업로드'}[action]||action)+' 권한이 없습니다.');return false;};
  const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const num=v=>Number(String(v??'').replace(/[^0-9.-]/g,''))||0,money=v=>Math.round(num(v)).toLocaleString('ko-KR')+'원',today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  function quoteValidThrough(writtenOn){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(writtenOn||''))return '';
    const day=new Date(writtenOn+'T00:00:00Z');
    if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==writtenOn)return '';
    day.setUTCDate(day.getUTCDate()+30);
    return day.toISOString().slice(0,10);
  }
  const quoteDisplayedValidity=d=>d.valid_until||quoteValidThrough(d.issue_date);
  let documents=[],items=[],prices=[],settings={supplier_name:'주식회사 드림포이엔',supplier_biz_no:'529-88-02491',supplier_representative:'하준명',supplier_phone:'031-420-2156 ~ 8',supplier_fax:'031-420-2155',supplier_address:'경기도 안양시 만안구 덕천로152번길 25, B동 2005호',manager_text:'하준명 대표(010.5657.1251) naynay2@naver.com'};
  const boardOrder=(a,b)=>window.DF_CONTRACT_BOARD_ORDER?.compare(a,b)??String(b.issue_date||'').localeCompare(String(a.issue_date||''));
  async function all(table,order='created_at'){let out=[];for(let from=0;;from+=1000){let q=dfSupabase.from(table).select('*').range(from,from+999);if(order)q=q.order(order,{ascending:false});if(table==='sales_documents')q=q.order('document_no',{ascending:true}).order('id',{ascending:true});const r=await q;if(r.error)throw r.error;out.push(...(r.data||[]));if((r.data||[]).length<1000)break}return out}
  async function load(){if(typeof dfSupabase==='undefined'||!dfSupabase||typeof dfCloudUser==='undefined'||!dfCloudUser)return;try{const [d,i,p,s]=await Promise.all([all('sales_documents','issue_date'),all('sales_document_items','sort_order'),all('sales_price_list','item_name'),dfSupabase.from('sales_document_settings').select('*').eq('setting_key','supplier').maybeSingle(),window.DFQuoteFacilities?.load(dfSupabase,dfCloudUser.id)]);documents=d;items=i;prices=p;if(s.data?.setting_value)settings={...settings,...s.data.setting_value};renderAll();fillSettings()}catch(e){['dfSalesQuoteList','dfSalesStatementList','dfSalesPriceList','dfSalesHistoryList'].forEach(id=>{if($(id))$(id).innerHTML=`<div class="df-doc-empty">영업·문서관리 DB 준비 필요: ${esc(e.message||e)}</div>`});window.DF_DIAG?.error('SALES-DOCS','영업문서 조회 실패',e.message||String(e))}}
  const typeLabel=t=>t==='quote'?'견적서':'거래명세서',statusLabel=s=>({draft:'작성중',issued:'발행',accepted:'수주·완료',cancelled:'취소'}[s]||s);
  function filtered(type){
    const prefix=type==='quote'?'Quote':'Statement',q=String($(`dfSales${prefix}Search`)?.value||'').trim().toLowerCase(),status=$(`dfSales${prefix}Status`)?.value||'all';
    return documents.filter(x=>x.document_type===type&&(!q||[x.document_no,x.company_name,x.title].join(' ').toLowerCase().includes(q))&&(status==='all'||x.status===status)).sort(boardOrder);
  }
  function documentActions(x){
    const module=salesModule(x.document_type),id=esc(x.id);
    return `<div class="df-sales-row-actions">
      <button type="button" class="company-btn secondary" data-df-menu-module="${module}" data-df-menu-action="update" data-df-menu-legacy="true" data-sales-edit="${id}">수정</button>
      <button type="button" class="company-btn secondary" data-sales-preview="${id}">미리보기</button>
      <button type="button" class="company-btn primary" data-sales-print="${id}">인쇄</button>
      ${permit(module,'delete')?`<button type="button" class="company-btn danger" data-df-menu-module="${module}" data-df-menu-action="delete" data-df-menu-legacy="true" data-sales-delete="${id}">삭제</button>`:''}
    </div>`;
  }
  function renderList(type){
    const quote=type==='quote',list=$(quote?'dfSalesQuoteList':'dfSalesStatementList'),rows=filtered(type);if(!list)return;
    list.innerHTML=`<table class="df-sales-table"><thead><tr><th>순번</th><th>${quote?'견적번호':'명세서번호'}</th><th>제목</th><th>업체명</th><th>가격</th><th>상태</th><th>관리</th></tr></thead><tbody>
      ${rows.map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc(x.document_no)}</b></td><td class="df-sales-${quote?'quote':'statement'}-title" title="${esc(x.title||'')}">${esc(x.title?.trim()||'-')}</td><td>${esc(x.company_name)}</td><td class="money">${money(x.total_amount)}</td><td><span class="df-sales-status ${esc(x.status)}">${esc(statusLabel(x.status))}</span></td><td>${documentActions(x)}</td></tr>`).join('')||'<tr><td colspan="7">등록된 문서가 없습니다.</td></tr>'}
    </tbody></table>`;
  }

  function renderPrices(){const rows=prices.slice().sort((a,b)=>window.DF_CONTRACT_BOARD_ORDER?.compare(a,b,{dateKeys:['updated_at'],numberKey:'',nameKey:'item_name'})??String(b.updated_at||'').localeCompare(String(a.updated_at||'')));$('dfSalesPriceList').innerHTML=`<table class="df-sales-table"><thead><tr><th>순번</th><th>항목</th><th>기본단가</th><th>비고</th><th>관리</th></tr></thead><tbody>${rows.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.item_name)}</td><td class="money">${money(x.unit_price)}</td><td>${esc(x.note||'')}</td><td><button class="company-btn secondary" data-df-menu-module="sales-prices" data-df-menu-action="update" data-df-menu-legacy="true" data-price-edit="${x.id}">수정</button><button class="company-btn danger" data-df-menu-module="sales-prices" data-df-menu-action="delete" data-df-menu-legacy="true" data-price-delete="${x.id}">삭제</button></td></tr>`).join('')||'<tr><td colspan="5">등록된 단가가 없습니다.</td></tr>'}</tbody></table>`}
  function renderHistory(){const rows=documents.slice().sort(boardOrder);$('dfSalesHistoryList').innerHTML=`<table class="df-sales-table"><thead><tr><th>순번</th><th>구분</th><th>문서번호</th><th>업체명</th><th>금액</th><th>상태</th><th>최근수정</th></tr></thead><tbody>${rows.map((x,i)=>`<tr><td>${i+1}</td><td>${typeLabel(x.document_type)}</td><td>${esc(x.document_no)}</td><td>${esc(x.company_name)}</td><td class="money">${money(x.total_amount)}</td><td>${statusLabel(x.status)}</td><td>${new Date(x.updated_at||x.created_at).toLocaleString('ko-KR')}</td></tr>`).join('')||'<tr><td colspan="7">발행 이력이 없습니다.</td></tr>'}</tbody></table>`}
  function renderAll(){renderList('quote');renderList('statement');renderPrices();renderHistory()}
  const sequenceText=value=>(String(value??'').replace(/\D/g,'').slice(0,12)||'01').padStart(2,'0');
  const numberPrefix=(type,date)=>`DFEN-${type==='quote'?'Q':'C'}-${String(date||today()).replace(/-/g,'').slice(0,8)}-`;
  function makeNo(type,date,suffix='01'){return numberPrefix(type,date)+sequenceText(suffix);}
  function nextSequence(type,date,records=documents,floor=1){
    const prefix=numberPrefix(type,date);let next=Math.max(1,Number(floor)||1);
    for(const row of records){const value=String(row.document_no||'');if(!value.startsWith(prefix))continue;const suffix=value.slice(prefix.length);if(!/^\d{1,12}$/.test(suffix))continue;next=Math.max(next,Number(suffix)+1);}
    if(!Number.isSafeInteger(next)||next>999999999999)throw Error('이 날짜의 문서번호 범위를 확인해주세요.');
    return String(next).padStart(2,'0');
  }
  async function currentNumbers(client,type,date){
    const found=[];
    for(let start=0;;start+=1000){const result=await client.from('sales_documents').select('id,document_no').eq('document_type',type).like('document_no',numberPrefix(type,date)+'%').order('id',{ascending:true}).range(start,start+999);if(result.error)throw result.error;found.push(...(result.data||[]));if((result.data||[]).length<1000)break;}
    return found;
  }
  const numberConflict=error=>String(error?.code)==='23505'&&/sales_documents_document_no_key/.test([error.message,error.details,error.hint,error.constraint].filter(Boolean).join(' '));
  function modal(html){let m=$('dfSalesModal');if(!m){m=document.createElement('div');m.id='dfSalesModal';m.className='company-modal-backdrop';document.body.appendChild(m)}m.hidden=false;m.style.display='flex';m.innerHTML=html;const close=()=>{m.hidden=true;m.style.display='none'};m.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);m.onclick=e=>{if(e.target===m)close()};return {m,close}}
  const QUOTE_TOTAL_MARKER='__DFEN_QUOTE_TOTAL_V1__';
  const quoteIsTotal=x=>x?.specification===QUOTE_TOTAL_MARKER&&num(x.quantity)===0&&num(x.unit_price)===0;
  function itemRow(x={},quote=false){
    const total=quote&&quoteIsTotal(x),handle=quote?'<button type="button" class="df-sales-item-no df-quote-row-select" data-quote-row-select aria-pressed="false" title="끌어서 순서 변경 (Alt+위/아래 키)"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M5 3h1v1H5zm5 0h1v1h-1zM5 7h1v1H5zm5 0h1v1h-1zM5 11h1v1H5zm5 0h1v1h-1z"/></svg><span data-quote-row-number></span></button>':'<span class="df-sales-item-no"></span>';
    const controls=quote?'<div class="df-quote-inline-actions"><button type="button" class="company-btn secondary" data-item-insert aria-label="다음 행 추가" title="다음 행 추가">+</button><button type="button" class="company-btn danger" data-item-remove aria-label="이 행 삭제" title="이 행 삭제">−</button></div>':'<button type="button" class="company-btn danger" data-item-remove>삭제</button>';
    if(total)return `<div class="df-sales-item-row df-quote-total-row" data-quote-total="true" data-quote-block="total">${handle}<input name="item_name" value="${esc(x.item_name||'합계')}" aria-label="중간 합계 제목"><input type="hidden" name="specification" value="${QUOTE_TOTAL_MARKER}" hidden><input type="hidden" name="quantity" value="0" hidden><input type="hidden" name="unit_price" value="0" hidden><output aria-label="중간 공급가액 합계">0원</output>${controls}</div>`;
    return `<div class="df-sales-item-row">${handle}<input name="item_name" list="dfSalesPriceNames" value="${esc(x.item_name||'')}" placeholder="항목·품목">${quote?'<textarea name="specification" rows="1" placeholder="규격·시설">'+esc(x.specification||'')+'</textarea>':'<input name="specification" value="'+esc(x.specification||'')+'" placeholder="규격·시설">'}<input name="quantity" aria-label="수량" type="number" min="0" step="0.01" value="${x.quantity==null?1:num(x.quantity)}"><input name="unit_price" aria-label="단가" type="number" min="0" step="1" value="${num(x.unit_price)||''}" placeholder="단가"><output>${money(x.supply_amount||num(x.quantity)*num(x.unit_price))}</output>${controls}</div>`;
  }

  function bindQuoteItemOrder(form,makeRow,recalc){
    const container=form.querySelector('#dfSalesItemRows'),toolbar=form.querySelector('[data-quote-row-toolbar]'),editor=form.closest('.df-sales-editor');
    let selected=null,drag=null,frame=0,suppressClickUntil=0;
    const rows=()=>[...container.querySelectorAll('.df-sales-item-row')];
    function refresh(){
      const all=rows();if(!all.includes(selected))selected=all[0]||null;
      all.forEach((row,index)=>{
        const active=row===selected,button=row.querySelector('[data-quote-row-select]');
        row.classList.toggle('df-quote-row-selected',active);
        button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',(index+1)+'번 항목 선택 · 끌어서 순서 변경');
      });
      const index=all.indexOf(selected);
      if(toolbar){toolbar.querySelector('[data-quote-row-status]').textContent=drag?.started?'항목 이동 중':'';}
    }
    function select(row){if(row&&container.contains(row))selected=row;refresh();}
    function place(row,before,kind='row'){
      if(before&&!container.contains(before))before=null;
      if(kind==='group'){if(before)before.before(row);else container.append(row);}else if(!window.DFQuoteFacilities?.placeRow(form,row,before)){if(before)before.before(row);else container.append(row);}
      select(row.matches('.df-sales-item-row')?row:row.querySelector('.df-sales-item-row'));recalc();
    }
    function clearMarkers(){container.querySelectorAll('.df-quote-drop-before,.df-quote-drop-after').forEach(row=>row.classList.remove('df-quote-drop-before','df-quote-drop-after'));}
    function locateDrop(y){
      if(!drag?.started)return;
      const other=(drag.kind==='group'?[...container.querySelectorAll(':scope > [data-quote-block]')]:rows().filter(row=>!container.classList.contains('df-quote-facility-mode')||!row.hasAttribute('data-quote-total'))).filter(row=>row!==drag.row);
      drag.before=other.find(row=>{const rect=row.getBoundingClientRect();return y<rect.top+rect.height/2;})||null;
      clearMarkers();
      if(drag.before)drag.before.classList.add('df-quote-drop-before');
      else other.at(-1)?.classList.add('df-quote-drop-after');
    }
    function autoScroll(){
      frame=0;if(!drag?.started)return;
      if(!form.isConnected||editor.closest('[hidden]')||editor.style.display==='none'){finishDrag(false);return;}
      const rect=editor.getBoundingClientRect(),edge=40;
      const delta=drag.y<rect.top+edge?-Math.min(18,(rect.top+edge-drag.y)/2):drag.y>rect.bottom-edge?Math.min(18,(drag.y-rect.bottom+edge)/2):0;
      if(delta){editor.scrollTop+=delta;locateDrop(drag.y);}
      frame=requestAnimationFrame(autoScroll);
    }
    function finishDrag(commit){
      if(!drag)return;
      const state=drag;drag=null;
      if(frame)cancelAnimationFrame(frame);frame=0;
      clearMarkers();container.classList.remove('df-quote-reordering');state.row.classList.remove('df-quote-row-dragging');
      if(state.started){
        suppressClickUntil=Date.now()+250;
        if(commit&&container.contains(state.row))place(state.row,state.before,state.kind);
        else refresh();
        if(state.handle.isConnected)state.handle.focus({preventScroll:true});
      }else refresh();
      try{if(state.handle.hasPointerCapture(state.id))state.handle.releasePointerCapture(state.id);}catch{}
    }
    container.addEventListener('focusin',event=>{if(!drag?.started)select(event.target.closest('.df-sales-item-row'));});
    container.addEventListener('click',event=>{
      if(Date.now()<suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();return;}
      const row=event.target.closest('.df-sales-item-row');if(!row||!container.contains(row))return;
      if(event.target.closest('[data-item-remove]')&&row===selected)selected=row.nextElementSibling||row.previousElementSibling;
      else select(row);
    },true);
    container.addEventListener('pointerdown',event=>{
      const explicit=event.target.closest('[data-quote-row-select],[data-quote-group-handle]'),background=!event.target.closest('input,textarea,select,button,a,output')&&event.target.closest('.df-sales-item-row'),handle=explicit||background;
      if(!handle||event.button!==0||event.isPrimary===false||drag)return;
      const block=handle.closest('[data-quote-total]'),kind=handle.hasAttribute('data-quote-group-handle')||(block&&container.classList.contains('df-quote-facility-mode'))?'group':'row',row=kind==='group'?(block||handle.closest('[data-quote-facility-group]')):handle.closest('.df-sales-item-row');select(row.matches('.df-sales-item-row')?row:row.querySelector('.df-sales-item-row'));if((kind==='group'?container.querySelectorAll(':scope > [data-quote-block]').length:rows().length)<2)return;
      drag={row,handle,kind,id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,started:false,before:null};
      handle.focus({preventScroll:true});
      try{handle.setPointerCapture(event.pointerId);}catch{drag=null;}
    });
    container.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      drag.x=event.clientX;drag.y=event.clientY;
      if(!drag.started){
        if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
        drag.started=true;container.classList.add('df-quote-reordering');drag.row.classList.add('df-quote-row-dragging');refresh();
        frame=requestAnimationFrame(autoScroll);
      }
      event.preventDefault();locateDrop(event.clientY);
    },{passive:false});
    container.addEventListener('pointerup',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      if(drag.started){event.preventDefault();locateDrop(event.clientY);}
      const rect=editor.getBoundingClientRect();
      finishDrag(event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom);
    });
    container.addEventListener('pointercancel',event=>{if(drag&&event.pointerId===drag.id)finishDrag(false);});
    container.addEventListener('lostpointercapture',event=>{if(drag&&event.pointerId===drag.id)finishDrag(false);});
    form.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();finishDrag(false);return;}
      const handle=event.target.closest('[data-quote-row-select],[data-quote-group-handle]');
      if(handle&&event.altKey&&(event.key==='ArrowUp'||event.key==='ArrowDown')){
        event.preventDefault();const block=handle.closest('[data-quote-total]'),kind=handle.hasAttribute('data-quote-group-handle')||(block&&container.classList.contains('df-quote-facility-mode'))?'group':'row',row=kind==='group'?(block||handle.closest('[data-quote-facility-group]')):handle.closest('.df-sales-item-row');
        if(event.key==='ArrowUp'&&row.previousElementSibling)place(row,row.previousElementSibling,kind);
        if(event.key==='ArrowDown'&&row.nextElementSibling){const next=row.nextElementSibling;if(kind==='row'&&container.classList.contains('df-quote-facility-mode')&&!next.nextElementSibling){next.after(row);select(row);recalc();}else place(row,next.nextElementSibling,kind);}
        handle.focus({preventScroll:true});return;
      }
    },true);
    select(rows()[0]);return {refresh,select};
  }
  async function readQuoteForStatement(id){
    const client=typeof dfSupabase==='undefined'?null:dfSupabase,actor=typeof dfCloudUser==='undefined'?'':dfCloudUser?.id;
    if(!client||!actor||!permit('sales-quotes','view'))throw Error('견적서 열람 권한을 확인해주세요.');
    const read=()=>client.from('sales_documents').select('*').eq('id',id).eq('document_type','quote').maybeSingle();
    const first=await read();if(first.error)throw first.error;if(!first.data)throw Error('선택한 견적서를 찾을 수 없습니다. 목록을 새로고침해주세요.');
    const detail=[];
    for(let from=0;;from+=1000){
      const result=await client.from('sales_document_items').select('*').eq('document_id',id).order('sort_order',{ascending:true}).order('id',{ascending:true}).range(from,from+999);
      if(result.error)throw result.error;detail.push(...(result.data||[]));if((result.data||[]).length<1000)break;
    }
    const last=await read();if(last.error)throw last.error;
    if(!last.data||JSON.stringify(first.data)!==JSON.stringify(last.data))throw Error('불러오는 동안 견적서가 변경되었습니다. 다시 불러와주세요.');
    if(client!==dfSupabase||actor!==dfCloudUser?.id||!permit('sales-quotes','view'))throw Error('로그인 또는 견적서 열람 권한이 변경되었습니다. 다시 확인해주세요.');
    const rows=detail.filter(x=>!quoteIsTotal(x)).sort((a,b)=>num(a.sort_order)-num(b.sort_order)||String(a.id||'').localeCompare(String(b.id||''))).map((x,i)=>({sort_order:i+1,item_name:String(x.item_name||''),specification:String(x.specification||''),quantity:num(x.quantity),unit_price:num(x.unit_price)}));
    if(!rows.length)throw Error('선택한 견적서에 불러올 품목이 없습니다.');
    return {quote:last.data,detail:rows,client,actor};
  }
  function mountStatementQuoteImport(form,{doc,recalc,makeRow,onImported}){
    if(!permit('sales-quotes','view'))return;
    const host=document.createElement('section');host.className='df-sales-quote-import';host.setAttribute('aria-label','견적서 불러오기');
    host.innerHTML='<label>견적서 검색<input type="search" data-quote-import-search placeholder="견적번호 · 제목 · 업체명" aria-label="불러올 견적서 검색"></label><label>견적서 선택<select data-quote-import-select data-search-ready="1" aria-label="불러올 견적서 선택"></select></label><button type="button" class="company-btn secondary" data-quote-import-apply>불러오기</button><span role="status" aria-live="polite" data-quote-import-status></span>';
    form.prepend(host);
    const search=host.querySelector('[data-quote-import-search]'),select=host.querySelector('select'),button=host.querySelector('button'),status=host.querySelector('[role=status]');
    // The shared money formatter changes 140123 to 140,123 asynchronously.
    // Compare amounts by value so that formatting cannot cancel an untouched import.
    const content=()=>JSON.stringify([...form.querySelectorAll('input[name],textarea[name],select[name]')].map(el=>[el.name,/^(quantity|unit_price|discount_amount|statement_receivable)$/.test(el.name)&&el.value!==''?num(el.value):el.value]));
    const initial=content();let imported=false,busy=false;
    function render(){
      const current=select.value,q=search.value.trim().toLocaleLowerCase('ko-KR'),quotes=documents.filter(x=>x.document_type==='quote'&&(!q||[x.document_no,x.title,x.company_name].join(' ').toLocaleLowerCase('ko-KR').includes(q))).sort(boardOrder);
      select.innerHTML='<option value="">'+(quotes.length?'견적서를 선택해주세요':'조건에 맞는 견적서가 없습니다')+'</option>'+quotes.map(x=>'<option value="'+esc(x.id)+'">'+esc([x.document_no,x.title||'-',x.company_name,money(x.total_amount)].join(' · '))+'</option>').join('');
      if(quotes.some(x=>x.id===current))select.value=current;button.disabled=busy||!select.value;
    }
    search.addEventListener('input',render);select.addEventListener('change',()=>{button.disabled=busy||!select.value;status.textContent='';});render();
    button.onclick=async()=>{
      if(busy||!select.value||!requireAction('sales-quotes','view')||!requireAction('sales-statements',doc?'update':'create'))return;
      const before=content(),selected=select.value,controls=[...form.querySelectorAll('[type=submit],[data-preview]')].map(el=>({el,disabled:el.disabled}));
      busy=true;button.disabled=true;search.disabled=true;select.disabled=true;controls.forEach(({el})=>el.disabled=true);status.textContent='견적서 불러오는 중';
      const active=()=>form.isConnected&&!form.closest('.company-modal-backdrop')?.hidden;
      try{
        const data=await readQuoteForStatement(selected);if(!active())return;
        if(content()!==before)throw Error('불러오는 동안 작성 내용이 바뀌었습니다. 입력 내용을 확인한 뒤 다시 불러와주세요.');
        if((doc||imported||before!==initial)&&!confirm('작성 중인 업체정보·제목·품목·할인·비고를 선택한 견적서 내용으로 바꿀까요? 명세서 번호·날짜·상태·인쇄용 추가정보는 유지됩니다.')){status.textContent='불러오기를 취소했습니다.';return;}
        if(!active()||data.client!==dfSupabase||data.actor!==dfCloudUser?.id||!permit('sales-quotes','view')||!permit('sales-statements',doc?'update':'create'))throw Error('로그인 또는 문서 권한이 변경되었습니다. 다시 확인해주세요.');
        for(const key of ['company_name','recipient','biz_no','address','title','note'])form.elements[key].value=data.quote[key]||'';
        form.elements.discount_amount.value=String(num(data.quote.discount_amount));
        form.querySelector('#dfSalesItemRows').innerHTML=data.detail.map(makeRow).join('');
        recalc();onImported?.();imported=true;status.textContent=data.quote.document_no+' 불러옴';
      }catch(error){if(active())status.textContent='불러오기 실패: '+(error.message||error);}
      finally{busy=false;if(form.isConnected){search.disabled=false;select.disabled=false;button.disabled=!select.value;controls.forEach(({el,disabled})=>el.disabled=disabled);}}
    };
  }
  async function openDocument(type,doc=null,preferredLayout='item'){if(!requireAction(salesModule(type),doc?'update':'create'))return;const issue=doc?.issue_date||today(),suffix=doc?.document_no?String(doc.document_no).split('-').at(-1):nextSequence(type,issue),docNo=doc?.document_no||makeNo(type,issue,suffix),docItems=doc?items.filter(x=>x.document_id===doc.id).sort((a,b)=>a.sort_order-b.sort_order):[{}],{m,close}=modal(`<div class="company-modal df-sales-editor${type==='statement'?' df-sales-statement-editor':' df-sales-quote-editor'}"><div class="company-modal-head"><div><h2>${typeLabel(type)} ${doc?'수정':'작성'}${type==='statement'?'<span data-statement-heading></span>':''}</h2><small>${esc(docNo)} · 계약·업체현황과 별도 관리</small></div><button class="company-modal-close" data-close>×</button></div><form id="dfSalesDocForm"><div class="df-sales-form-grid">${type==='statement'?`<label class="df-sales-title-field">제목 / 거래내용<input name="title" value="${esc(doc?.title||'')}" placeholder="예: 11월 대기배출시설 자가측정"></label>`:''}<label>문서번호<input name="document_no" value="${esc(docNo)}" readonly></label><label>마지막 번호 직접 입력<input name="document_seq" inputmode="numeric" maxlength="12" value="${esc(suffix)}" placeholder="00"></label><label>상태<select name="status"><option value="draft">작성중</option><option value="issued">발행</option><option value="accepted">${type==='quote'?'수주':'완료'}</option><option value="cancelled">취소</option></select></label><label>작성일<input name="issue_date" type="date" value="${issue}" required></label><label>업체명<input name="company_name" value="${esc(doc?.company_name||'')}" required></label><label>수신·담당자<input name="recipient" value="${esc(doc?.recipient||'')}"></label><label>사업자번호<input name="biz_no" value="${esc(doc?.biz_no||'')}"></label><label>${type==='quote'?'유효기간 (작성일 + 30일)':'거래일'}<input name="valid_until" type="date" value="${esc(type==='quote'?quoteValidThrough(issue):(doc?.valid_until||issue))}"${type==='quote'?' readonly':''}></label><label class="wide">주소<input name="address" value="${esc(doc?.address||'')}"></label><label>할인·NEGO<input name="discount_amount" type="number" min="0" value="${num(doc?.discount_amount)||0}"></label>${type==='quote'?`<label class="wide">제목<input name="title" value="${esc(doc?.title||'')}" placeholder="대기배출시설 측정용역"></label>`:''}</div><div class="df-sales-items-head"><h3>세부 항목</h3><button type="button" class="company-btn secondary" data-item-add>+ 항목 추가</button></div><datalist id="dfSalesPriceNames">${prices.map(x=>`<option value="${esc(x.item_name)}">`).join('')}</datalist><div id="dfSalesItemRows">${docItems.map(x=>itemRow(x,type==='quote')).join('')}</div><div class="df-sales-totals"><span>공급가액 <b data-subtotal>0원</b></span><span>세액 <b data-tax>0원</b></span><span>총금액 <b data-total>0원</b></span></div><label class="df-sales-note">비고<textarea name="note" rows="3">${esc(doc?.note||'')}</textarea></label><div class="df-sales-editor-actions">${doc?'<button type="button" class="company-btn danger" data-df-menu-module="'+salesModule(type)+'" data-df-menu-action="delete" data-df-menu-legacy="true" data-doc-delete>문서 삭제</button>':''}<button type="button" class="company-btn secondary" data-preview>미리보기</button>${doc?'<button type="submit" class="company-btn secondary df-sales-save-as" data-save-as-new data-df-menu-module="'+salesModule(type)+'" data-df-menu-action="create" data-df-menu-legacy="true" title="기존 문서는 그대로 두고 새 번호로 저장합니다">새 문서로 저장</button>':''}<button type="submit" class="company-btn primary" data-df-menu-module="${salesModule(type)}" data-df-menu-action="${doc?'update':'create'}" data-df-menu-legacy="true">${doc?'수정 저장':'저장'}</button></div></form></div>`),form=$('dfSalesDocForm');form.elements.status.value=doc?.status||'draft';
    form.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229&&event.target.tagName==='INPUT')event.preventDefault();
    },true);
    if(type==='statement'){
      statementFields364(form,doc);
      const heading=m.querySelector('[data-statement-heading]');
      const showTitle=()=>{const title=form.elements.title.value.trim();heading.textContent=title?' · '+title:'';};
      form.elements.title.addEventListener('input',showTitle);showTitle();
    }
    let quoteOrder=null,quoteFacilities=null;
    const rows=()=>[...$('dfSalesItemRows').querySelectorAll('.df-sales-item-row')],recalc=()=>{quoteFacilities?.sync();let sub=0,block=0;rows().forEach((r,i)=>{(r.querySelector('[data-quote-row-number]')||r.querySelector('.df-sales-item-no')).textContent=i+1;const q=num(r.querySelector('[name=quantity]').value),u=num(r.querySelector('[name=unit_price]').value),s=q*u;if(r.hasAttribute('data-quote-total')){r.querySelector('output').textContent=money(block);block=0;}else{sub+=s;block+=s;r.querySelector('output').textContent=money(s)}});const discount=num(form.elements.discount_amount.value),tax=Math.round(sub*.1),total=sub+tax-discount;m.querySelector('[data-subtotal]').textContent=money(sub);m.querySelector('[data-tax]').textContent=money(tax);m.querySelector('[data-total]').textContent=money(total);quoteOrder?.refresh();return{sub,tax,total}};
    $('dfSalesItemRows').oninput=e=>{if(e.target.name==='item_name'&&!e.target.closest('[data-quote-total]')){const p=prices.find(x=>x.item_name===e.target.value);if(p)e.target.closest('.df-sales-item-row').querySelector('[name=unit_price]').value=p.unit_price}recalc()};$('dfSalesItemRows').onclick=e=>{const insert=e.target.closest('[data-item-insert]');if(insert){const row=insert.closest('.df-sales-item-row');let added=window.DFQuoteFacilities?.insertRow(form,row,'after');if(!added){row.insertAdjacentHTML('afterend',itemRow({},type==='quote'));added=row.nextElementSibling;}recalc();quoteOrder?.select(added);added.querySelector('[name=item_name]').focus();return;}if(e.target.closest('[data-item-remove]')){if(rows().length>1)e.target.closest('.df-sales-item-row').remove();recalc()}};form.querySelector('[data-item-add]').onclick=()=>{const added=type==='quote'&&window.DFQuoteFacilities?.appendRow(form,form.querySelector('.df-quote-row-selected'));if(added){quoteOrder?.select(added);return;}$('dfSalesItemRows').insertAdjacentHTML('beforeend',itemRow({},type==='quote'));recalc();quoteOrder?.select(rows().at(-1));if(quoteOrder)rows().at(-1).querySelector('[name=item_name]').focus()};form.elements.discount_amount.oninput=recalc;let manualSequence=!!doc,saving=false;const syncNo=()=>{form.elements.document_seq.value=sequenceText(form.elements.document_seq.value);form.elements.document_no.value=makeNo(type,form.elements.issue_date.value,form.elements.document_seq.value);const header=m.querySelector('.company-modal-head small');if(header)header.textContent=form.elements.document_no.value+' · 계약·업체현황과 별도 관리';};const syncDate=()=>{if(!doc&&!manualSequence)form.elements.document_seq.value=nextSequence(type,form.elements.issue_date.value);syncNo();if(type==='quote')form.elements.valid_until.value=quoteValidThrough(form.elements.issue_date.value);};
    if(type==='quote')quoteFacilities=window.DFQuoteFacilities?.mount(form,doc,{makeRow:x=>itemRow(x,true),recalc,preferred:preferredLayout,sourceItems:docItems})||null;
    if(type==='quote')quoteOrder=bindQuoteItemOrder(form,()=>itemRow({},true),recalc);
    form.elements.issue_date.oninput=syncDate;form.elements.issue_date.onchange=syncDate;form.elements.document_seq.oninput=()=>{manualSequence=true;syncNo();};recalc();
    if(type==='statement')mountStatementQuoteImport(form,{doc,recalc,makeRow:x=>itemRow(x,false),onImported:()=>form.elements.title.dispatchEvent(new Event('input',{bubbles:true}))});
    const collect=()=>{quoteFacilities?.sync();return rows().map((r,i)=>({sort_order:i+1,item_name:r.querySelector('[name=item_name]').value.trim()||(r.hasAttribute('data-quote-total')?'합계':''),specification:r.querySelector('[name=specification]').value.trim(),quantity:num(r.querySelector('[name=quantity]').value),unit_price:num(r.querySelector('[name=unit_price]').value)})).filter(x=>x.item_name);};
    const validThrough=()=>type==='quote'?quoteValidThrough(form.elements.issue_date.value):(form.elements.valid_until.value||null);
    form.querySelector('[data-preview]').onclick=()=>{
      try{
        const expires=validThrough();
        if(type==='quote'&&!expires){form.elements.issue_date.reportValidity();return;}
        const detail=collect(),facility_layout=quoteFacilities?.capture(detail);
        printDocumentV2({...Object.fromEntries(new FormData(form)),valid_until:expires,...(type==='quote'?{facility_layout}:{}),
          ...(type==='statement'?{statement_options:statementOptions364(form)}:{}),document_type:type,id:doc?.id||'',items:detail});
      }catch(error){alert(error.message);}
    };
    let numberFloor=1;
    form.onsubmit=async e=>{
      e.preventDefault();const asNew=!!doc&&!!e.submitter?.hasAttribute('data-save-as-new'),target=asNew?null:doc;if(saving||!requireAction(salesModule(type),target?'update':'create'))return;
      if(asNew&&!confirm('지금 화면의 내용으로 새 '+typeLabel(type)+'를 만듭니다.\n기존 '+doc.document_no+' 문서는 그대로 남고, 새 번호가 붙습니다.'))return;
      const client=typeof dfSupabase==='undefined'?null:dfSupabase,actor=typeof dfCloudUser==='undefined'?'':dfCloudUser?.id;
      if(!client||!actor)return alert('로그인 상태를 확인한 뒤 다시 저장해주세요.');
      const expires=validThrough();if(type==='quote'&&!expires)return alert('견적서 작성일을 확인해주세요.');
      const calc=recalc(),payload={document_type:type,document_no:form.elements.document_no.value,company_name:form.elements.company_name.value.trim(),recipient:form.elements.recipient.value.trim(),biz_no:form.elements.biz_no.value.trim(),address:form.elements.address.value.trim(),title:form.elements.title.value.trim(),issue_date:form.elements.issue_date.value,valid_until:expires,subtotal:calc.sub,tax_amount:calc.tax,discount_amount:num(form.elements.discount_amount.value),total_amount:calc.total,status:form.elements.status.value,note:form.elements.note.value.trim(),...(!target?{created_by:actor}:{}),updated_at:new Date().toISOString()};
      const detail=collect().map(x=>({...x,supply_amount:x.quantity*x.unit_price,tax_amount:Math.round(x.quantity*x.unit_price*.1)}));
      let facilityLayout,layout;
      try{facilityLayout=quoteFacilities?.capture(detail);if(quoteFacilities?.needsSave()&&quoteFacilities.saveError())throw Error(quoteFacilities.saveError());if(type==='statement')layout=statementOptions364(form);}
      catch(error){return alert(error.message);}
      const controls=[...form.querySelectorAll('input,textarea,select,button')].map(el=>({el,disabled:el.disabled}));
      const active=()=>form.isConnected&&!m.hidden&&client===dfSupabase&&actor===dfCloudUser?.id;
      const setNumber=suffix=>{form.elements.document_seq.value=suffix;syncNo();payload.document_no=form.elements.document_no.value;};
      const adoptNumber=(records,floor=numberFloor)=>setNumber(nextSequence(type,payload.issue_date,records,floor));
      const confirmNumber=number=>confirm('문서번호 '+payload.document_no+'는 이미 사용 중입니다. 기존 문서를 유지하고 새 번호 '+number+'로 저장할까요?');
      const write=()=>type==='statement'?client.rpc('df_statement_template_save_v364',{p_document:{...payload,...(target?{id:target.id}:{})},p_items:detail,p_expected_updated_at:target?.updated_at||null,p_statement_options:layout}):quoteFacilities?.needsSave()?client.rpc('df_quote_facility_save_v424',{p_document:{...payload,...(target?{id:target.id}:{})},p_items:detail,p_expected_updated_at:target?.updated_at||null,p_layout:facilityLayout}):client.rpc('df_menu_sales_save',{p_document:{...payload,...(target?{id:target.id}:{})},p_items:detail,p_expected_updated_at:target?.updated_at||null});
      const beforeNo=form.elements.document_no.value,beforeSeq=form.elements.document_seq.value,beforeManual=manualSequence;let savedOk=false;
      saving=true;controls.forEach(({el})=>el.disabled=true);
      try{
        if(!target){
          const records=await currentNumbers(client,type,payload.issue_date);if(!active())return;
          if(!manualSequence||asNew)adoptNumber(records);
          else if(records.some(row=>row.document_no===payload.document_no)){
            const next=nextSequence(type,payload.issue_date,records,numberFloor);
            if(!confirmNumber(makeNo(type,payload.issue_date,next)))return;
            manualSequence=false;setNumber(next);
          }
        }
        let result;
        for(let attempt=0;attempt<3;attempt++){
          if(!active())return;if(!requireAction(salesModule(type),target?'update':'create'))return;
          result=await write();if(!active())return;
          if(!result.error)break;
          if(target||!numberConflict(result.error)||attempt===2)break;
          // A concurrent new document won this number. Never reuse or overwrite its ID.
          numberFloor=Math.max(numberFloor,Number(String(payload.document_no).split('-').at(-1))+1);
          const records=await currentNumbers(client,type,payload.issue_date);if(!active())return;
          const next=nextSequence(type,payload.issue_date,records,numberFloor);
          if(manualSequence&&!asNew&&!confirmNumber(makeNo(type,payload.issue_date,next)))return;
          manualSequence=false;setNumber(next);
        }
        if(result.error){
          if(numberConflict(result.error))return alert('같은 문서번호가 이미 있습니다. 작성 내용은 유지했습니다. 마지막 번호를 변경하거나 다시 저장해주세요.');
          if(type==='quote'&&quoteFacilities?.needsSave()&&['PGRST202','42883'].includes(result.error.code))return alert('설비별 견적 저장 준비가 필요합니다. 배포파일의 01_apply_all.sql을 적용해주세요.');
          return alert('문서 저장 실패: '+(type==='statement'&&result.error.code==='PGRST202'?'거래명세서 양식 저장 기능이 준비되지 않았습니다. 85번 SQL 전체를 적용한 뒤 다시 저장해주세요.':result.error.message));
        }
        savedOk=true;if(active()){const savedNo=payload.document_no;close();await load();if(asNew)alert('새 '+typeLabel(type)+'로 저장했습니다 · '+savedNo+'\n기존 '+doc.document_no+' 문서는 그대로 있습니다.');}
      }catch(error){if(active())alert('문서 저장 실패: '+(error.message||error));}
      finally{saving=false;if(asNew&&!savedOk&&form.isConnected){form.elements.document_no.value=beforeNo;form.elements.document_seq.value=beforeSeq;manualSequence=beforeManual;}if(form.isConnected)controls.forEach(({el,disabled})=>el.disabled=disabled);}
    };
    form.querySelector('[data-doc-delete]')?.addEventListener('click',async()=>{if(!requireAction(salesModule(type),'delete'))return;if(!confirm(`${doc.document_no} 문서를 삭제할까요?`))return;const q=await dfSupabase.from('sales_documents').delete().eq('id',doc.id);if(q.error)return alert(q.error.message);close();await load()});
  }
  function printDocument(d){const its=d.items||items.filter(x=>x.document_id===d.id),sub=its.reduce((s,x)=>s+num(x.quantity)*num(x.unit_price),0),tax=Math.round(sub*.1),discount=num(d.discount_amount),total=sub+tax-discount,date=String(d.issue_date||today()).split('-'),supplier=settings;const itemRows=its.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.item_name)}</td><td>${esc(x.specification||'')}</td><td>${num(x.quantity).toLocaleString()}</td><td>${num(x.unit_price).toLocaleString()}</td><td>${(num(x.quantity)*num(x.unit_price)).toLocaleString()}</td><td>${Math.round(num(x.quantity)*num(x.unit_price)*.1).toLocaleString()}</td></tr>`).join('');const company=`<table class="parties"><tr><th>수신</th><td>${esc(d.company_name)} ${esc(d.recipient||'')} 귀하</td><th>상호</th><td>${esc(supplier.supplier_name)}</td></tr><tr><th>등록번호</th><td>${esc(d.biz_no||'-')}</td><th>사업자등록번호</th><td>${esc(supplier.supplier_biz_no)}</td></tr><tr><th>주소</th><td>${esc(d.address||'-')}</td><th>대표</th><td>${esc(supplier.supplier_representative)}</td></tr><tr><th>문서번호</th><td>${esc(d.document_no)}</td><th>연락처</th><td>${esc(supplier.supplier_phone)} / FAX ${esc(supplier.supplier_fax)}</td></tr></table>`;let body;if(d.document_type==='quote'){body=`<section class="paper quote"><h1>견 적 서</h1>${company}<p class="amount">견적금액: ${total.toLocaleString()}원 (VAT 포함)</p><p>위와 같이 견적합니다.</p><table class="lines"><thead><tr><th>번호</th><th>항목</th><th>규격·시설</th><th>수량</th><th>단가</th><th>공급가액</th><th>세액</th></tr></thead><tbody>${itemRows}${'<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>'.repeat(Math.max(0,14-its.length))}</tbody><tfoot><tr><th colspan="5">합계</th><td>${sub.toLocaleString()}</td><td>${tax.toLocaleString()}</td></tr><tr><th colspan="5">NEGO</th><td colspan="2">-${discount.toLocaleString()}</td></tr><tr><th colspan="5">총 금액</th><td colspan="2">${total.toLocaleString()}원</td></tr></tfoot></table><p class="manager">담당자: ${esc(supplier.manager_text)}</p><p class="note">${esc(d.note||'')}</p></section>`}else{const copy=label=>`<section class="statement-copy"><h1>거 래 명 세 서 <small>(${label})</small></h1>${company}<p class="amount">합계금액(VAT 포함): ${total.toLocaleString()}원</p><table class="lines statement"><thead><tr><th>년</th><th>월</th><th>일</th><th>품목</th><th>규격</th><th>수량</th><th>단가</th><th>공급가액</th><th>세액</th></tr></thead><tbody>${its.map(x=>`<tr><td>${date[0]?.slice(2)}</td><td>${date[1]}</td><td>${date[2]}</td><td>${esc(x.item_name)}</td><td>${esc(x.specification||'')}</td><td>${num(x.quantity)}</td><td>${num(x.unit_price).toLocaleString()}</td><td>${(num(x.quantity)*num(x.unit_price)).toLocaleString()}</td><td>${Math.round(num(x.quantity)*num(x.unit_price)*.1).toLocaleString()}</td></tr>`).join('')}${'<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>'.repeat(Math.max(0,7-its.length))}</tbody></table><div class="sign"><span>인수자　　　　　　　　　인</span><span>납품자　　　　　　　　　인</span></div></section>`;body=`<section class="paper statement-paper">${copy('공급받는자 보관용')}${copy('공급자 보관용')}</section>`}const w=window.open('about:blank','_blank');if(!w)return alert('미리보기를 위해 팝업 차단을 해제해주세요.');w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(d.document_no)}</title><style>@page{size:A4 portrait;margin:14mm 13mm}*{box-sizing:border-box}body{margin:0;font-family:'Malgun Gothic',sans-serif;color:#111}.paper{width:100%;min-height:267mm}h1{text-align:center;letter-spacing:9px;font-size:25px;margin:0 0 18px}.parties,.lines{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}.parties th,.parties td,.lines th,.lines td{border:1px solid #333;padding:5px;text-align:center;word-break:break-all}.parties th{width:13%;background:#f4f4f4}.parties td{width:37%;text-align:left}.amount{font-weight:700;margin:11px 0}.lines th{background:#f2f2f2}.lines td:nth-last-child(-n+3){text-align:right}.lines tbody tr{height:8mm}.manager,.note{font-size:10px;margin:12px 0}.statement-copy{height:128mm}.statement-copy+ .statement-copy{border-top:1px dashed #888;padding-top:7mm}.statement-copy h1{font-size:18px;letter-spacing:5px;margin-bottom:7px}.statement-copy h1 small{font-size:9px;letter-spacing:0}.statement-copy .parties{font-size:8px}.statement-copy .parties th,.statement-copy .parties td{padding:3px}.statement-copy .amount{font-size:9px;margin:4px 0}.statement{font-size:7.5px}.statement tbody tr{height:5mm}.sign{display:flex;justify-content:space-between;border:1px solid #333;border-top:0;padding:5px;font-size:8px}@media print{button{display:none}}</style></head><body>${body}<script>setTimeout(()=>window.print(),250)<\/script></body></html>`);w.document.close()}
  // v120.37.8: 승인된 견적서 A4 디자인에서 로고를 제거하고 인감 경로를 이중화한다.
  function printQuoteDocumentV3(d,autoPrint=false){
    const its=(d.items||items.filter(x=>x.document_id===d.id)).slice().sort((a,b)=>num(a.sort_order)-num(b.sort_order)),sub=its.reduce((sum,x)=>sum+num(x.quantity)*num(x.unit_price),0),tax=Math.round(sub*.1),discount=num(d.discount_amount),total=sub+tax-discount,s=settings;
    const facilityParts=window.DFQuoteFacilities?.printParts(d,its);
    const seal=new URL('company_seal.png',location.href).href,sealFallback=new URL('assets/company_seal.png',location.href).href;
    const email=(String(s.manager_text||'').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)||[])[0]||String(s.manager_text||'').trim()||'-';
    const number=v=>Math.round(num(v)).toLocaleString('ko-KR'),amountCell=v=>num(v)?number(v):'-';
    const normalize=v=>String(v||'').replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ').trim(),titles='사원|대리|과장|차장|부장|팀장|실장|이사|대표';
    let recipient=normalize(d.company_name).replace(/\s*귀하\s*$/,'').trim(),contact=normalize(d.recipient);
    const contactParts=contact.match(new RegExp(`^([가-힣]{2,4})\\s*(${titles})\\s*님?$`));
    if(contactParts){
      contact=`${contactParts[1]} ${contactParts[2]}님`;
      recipient=recipient.replace(new RegExp(`\\s*${contactParts[1]}\\s*${contactParts[2]}\\s*님?\\s*$`),'').trim();
    }else if(!contact){
      const joined=recipient.match(new RegExp(`^(.*?)([가-힣]{2,4})(${titles})(님)?$`)),spaced=recipient.match(new RegExp(`^(.*\\S)\\s+([가-힣]{2,4})\\s+(${titles})(님)?$`)),match=joined||spaced;
      if(match){recipient=normalize(match[1]);contact=`${match[2]} ${match[3]}님`;}
    }
    const minRows=Math.max(7,its.length),rows=Array.from({length:minRows},(_,i)=>its[i]||null);
    let blockAmount=0;
    const rowHtml=facilityParts?.rows||rows.map((x,i)=>{
      if(!x)return `<tr><td class="no">${i+1}</td><td class="item"></td><td class="spec"></td><td></td><td class="money"></td><td class="money"></td><td class="money"></td></tr>`;
      if(quoteIsTotal(x)){const amount=blockAmount;blockAmount=0;return `<tr class="df55-block-total"><th colspan="5">${esc(x.item_name||'합계')}</th><td class="money">${number(amount)}</td><td class="money">${number(Math.round(amount*.1))}</td></tr>`;}
      const supply=num(x.quantity)*num(x.unit_price),lineTax=Math.round(supply*.1);blockAmount+=supply;
      return `<tr><td class="no">${i+1}</td><td class="item">${esc(x.item_name||'')}</td><td class="spec">${esc(x.specification||'-')}</td><td>${num(x.quantity).toLocaleString('ko-KR')}</td><td class="money">${amountCell(x.unit_price)}</td><td class="money">${amountCell(supply)}</td><td class="money">${number(lineTax)}</td></tr>`;
    }).join('');
    const validity=quoteDisplayedValidity(d),noteText=String(d.note||'').trim();
    const validityItem=validity?`<li>유효기간: ${esc(validity)}까지</li>`:'';
    const noteItems=validityItem+(noteText?noteText.split(/\r?\n/).filter(Boolean).map(line=>`<li>${esc(line)}</li>`).join(''):'<li>실제 거래 시 세부 사양 및 수량에 따라 금액이 변동될 수 있습니다.</li>');
    const discountRow=discount>0?`<div class="df55-sum-row discount"><div class="label">할인·NEGO</div><div class="value">-${number(discount)}</div></div>`:'';
    const css=`
@page{size:A4 portrait;margin:12.5mm 10.5mm 11mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#edf1f4;color:#243443;font-family:"Pretendard","Noto Sans KR","Malgun Gothic",Arial,sans-serif}
.df55-toolbar{position:sticky;top:0;z-index:50;height:46px;background:#163149;display:flex;justify-content:flex-end;align-items:center;padding:0 18px}.df55-toolbar button{border:0;border-radius:7px;background:#2b668c;color:#fff;font-weight:700;padding:8px 16px;cursor:pointer}
.df55-page{width:210mm;min-height:297mm;margin:12px auto;background:#fff;padding:12.5mm 10.5mm 11mm;position:relative;box-shadow:0 5px 22px rgba(20,42,58,.12);overflow:visible}
.df55-title{text-align:center;margin:0 0 4.3mm;font-size:30pt;line-height:1.1;font-weight:800;letter-spacing:.38em;text-indent:.38em;color:#17324b}.df55-title-rule{height:.55mm;background:#254f70;margin:0 0 5.5mm}
.df55-head{display:grid;grid-template-columns:1fr 1.06fr;gap:7mm;align-items:stretch;min-height:67mm}.df55-left{padding:1.8mm 1.5mm 0 .8mm}.df55-right{border-left:.28mm solid #cbd6df;padding:1.8mm 0 0 6.5mm}
.df55-row{display:grid;grid-template-columns:22mm 1fr;column-gap:4mm;align-items:start;min-height:8mm;font-size:10pt;line-height:1.45}.df55-row .label{font-weight:700;color:#506777;letter-spacing:.06em;white-space:nowrap;text-align:left}.df55-row .value{font-weight:520;color:#243443;word-break:keep-all;overflow-wrap:anywhere;text-align:left}
.df55-left-sep{height:.25mm;background:#d6dfe6;margin:1.2mm 0 4mm}.df55-statement{font-size:11.2pt;font-weight:700;color:#233746;margin:3.6mm 0 3.8mm}.df55-totalbox{border:.25mm solid #b6d0e0;border-radius:1.4mm;background:linear-gradient(90deg,#f5fafc,#edf6fb);padding:3.5mm 5.7mm 3mm;display:flex;align-items:center;gap:5.8mm;width:100%;min-height:18mm}.df55-totalbox .tlabel{font-size:12.3pt;font-weight:800;color:#1f5275}.df55-totalbox .tvalue{font-size:21pt;font-weight:850;color:#183f60;letter-spacing:.01em;white-space:nowrap}.df55-totalbox .vat{font-size:8.7pt;font-weight:650;color:#506f85;margin-top:.7mm;text-align:center}.df55-email{margin-top:4mm;display:grid;grid-template-columns:22mm 1fr;column-gap:4mm;font-size:9.5pt;line-height:1.5}.df55-email .label{font-weight:700;color:#506777}.df55-email .value{color:#344b5b;overflow-wrap:anywhere}
.df55-company-row{display:grid;grid-template-columns:27mm 1fr;column-gap:4mm;align-items:center;min-height:8.2mm;font-size:9.7pt;line-height:1.45}.df55-company-row .label{font-weight:750;color:#516a7b;text-align:left;white-space:nowrap}.df55-company-row .value{font-weight:540;color:#253947;text-align:left;word-break:keep-all;overflow-wrap:anywhere}.df55-rep-value{display:flex;align-items:center;gap:3mm;min-height:11mm}.df55-seal{width:16mm;height:16mm;object-fit:contain;display:block;flex:0 0 auto;margin-left:1mm}
.df55-table-wrap{margin-top:8.2mm}.df55-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:8.8pt;color:#344858}.df55-table thead th{height:10.2mm;background:#eef5f8;color:#263f53;border-top:.45mm solid #567b95;border-bottom:.25mm solid #b9cbd7;border-left:.18mm solid #cad7df;padding:1.7mm 1mm;text-align:center;font-weight:750}.df55-table thead th:last-child{border-right:.18mm solid #cad7df}.df55-table tbody td{height:8.4mm;border-left:.18mm solid #d1dbe2;border-bottom:.18mm solid #d1dbe2;padding:1.5mm 1.8mm;text-align:center;vertical-align:middle}.df55-table tbody td:last-child{border-right:.18mm solid #d1dbe2}.df55-table tbody .item{text-align:left;padding-left:2mm;font-size:8.4pt;overflow-wrap:anywhere}.df55-table tbody .spec{text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5}.df55-table tbody .no,.df55-table tbody .money{font-size:8.4pt}.df55-table tbody .money{text-align:right;padding-left:1mm;padding-right:1.5mm;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.df55-table tbody tr:nth-child(even){background:#fcfdfe}.c-no{width:9mm}.c-item{width:30mm}.c-spec{width:60mm}.c-qty{width:11mm}.c-unit{width:25mm}.c-supply{width:30mm}.c-tax{width:24mm}
.df55-block-total th,.df55-block-total td{background:#edf4f8;border-top:.28mm solid #8da8bb;border-bottom:.28mm solid #8da8bb;font-weight:750;padding:1.8mm}.df55-block-total th{text-align:right;border-left:.18mm solid #d1dbe2}.df55-document-title .value{font-weight:700}.df55-table thead{display:table-header-group}.df55-table tbody{display:table-row-group}.df55-table tr{break-inside:avoid;page-break-inside:avoid}
.df55-summary{break-inside:avoid;page-break-inside:avoid;width:69mm;margin:4.5mm 0 0 auto;border-top:0}.df55-sum-row{display:grid;grid-template-columns:1fr 33mm;min-height:9mm;border-bottom:.18mm solid #cdd9e1;font-size:9.4pt}.df55-sum-row>div{display:flex;align-items:center;padding:1.4mm 3mm}.df55-sum-row .label{font-weight:700;color:#496275;border-left:.18mm solid #d4dee5}.df55-sum-row .value{justify-content:flex-end;text-align:right;font-weight:700;color:#253c50;border-left:.18mm solid #d4dee5;border-right:.18mm solid #d4dee5}.df55-sum-row.total{background:#eaf3f8;min-height:10.5mm}.df55-sum-row.total .label,.df55-sum-row.total .value{font-size:10.8pt;font-weight:850;color:#193f5f}
.df55-ending{break-inside:avoid;page-break-inside:avoid}.df55-sum-row:first-child{border-top:.18mm solid #cdd9e1}.df55-notes{margin-top:7mm;break-inside:avoid;page-break-inside:avoid}.df55-notes li{orphans:2;widows:2}.df55-notes-title{font-size:9.6pt;font-weight:800;color:#244560;border-bottom:.28mm solid #9db3c2;padding:0 1mm 2mm}.df55-notes ol{margin:2.5mm 0 0 6mm;padding:0;font-size:7.9pt;line-height:1.7;color:#566c7c}.df55-footer{position:static;margin-top:6mm;break-inside:avoid;page-break-inside:avoid;border-top:.18mm solid #cbd7df;padding-top:2.3mm;display:flex;justify-content:space-between;font-size:7.2pt;color:#90a2af}
${facilityParts?.css||''}
@media print{html,body{background:#fff!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}.df55-toolbar{display:none!important}.df55-page{margin:0!important;width:189mm;min-height:273.5mm;padding:0!important;overflow:visible!important;box-shadow:none!important;break-after:page;page-break-after:always}.df55-page:last-child{break-after:auto;page-break-after:auto}}
`;
    const autoScript=autoPrint?'<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),250));<\/script>':'';
    const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>견적서 ${esc(d.document_no||'')}</title><style>${css}</style></head><body><div class="df55-toolbar"><button type="button" onclick="window.print()">인쇄 / PDF</button></div><main class="df55-page"><h1 class="df55-title">견 적 서</h1><div class="df55-title-rule"></div><section class="df55-head"><div class="df55-left"><div class="df55-row"><div class="label">수 신</div><div class="value">${esc(recipient||'-')}</div></div><div class="df55-row"><div class="label">담당자</div><div class="value">${esc(contact||'-')}</div></div><div class="df55-left-sep"></div><div class="df55-row"><div class="label">견적번호</div><div class="value">${esc(d.document_no||'-')}</div></div><div class="df55-row"><div class="label">작성일자</div><div class="value">${esc(d.issue_date||'-')}</div></div>${d.title?.trim()?`<div class="df55-row df55-document-title"><div class="label">제목</div><div class="value">${esc(d.title.trim())}</div></div>`:''}<div class="df55-left-sep"></div><div class="df55-statement">위와 같이 견적합니다.</div><div class="df55-totalbox"><div class="tlabel">총 금액</div><div><div class="tvalue">₩${number(total)}</div><div class="vat">(VAT 포함)</div></div></div><div class="df55-email"><div class="label">담당자 메일</div><div class="value">${esc(email)}</div></div></div><div class="df55-right"><div class="df55-company-row"><div class="label">상 호</div><div class="value">${esc(s.supplier_name||'-')}</div></div><div class="df55-company-row"><div class="label">사업자번호</div><div class="value">${esc(s.supplier_biz_no||'-')}</div></div><div class="df55-company-row"><div class="label">대표자</div><div class="value df55-rep-value"><span>${esc(s.supplier_representative||'-')}</span><img class="df55-seal" src="${seal}" data-fallback="${sealFallback}" onerror="this.onerror=null;this.src=this.dataset.fallback" alt="인감"></div></div><div class="df55-company-row"><div class="label">전화</div><div class="value">${esc(s.supplier_phone||'-')}</div></div><div class="df55-company-row"><div class="label">팩스</div><div class="value">${esc(s.supplier_fax||'-')}</div></div><div class="df55-company-row"><div class="label">주소</div><div class="value">${esc(s.supplier_address||'-')}</div></div></div></section><section class="df55-table-wrap"><table class="df55-table"><colgroup>${facilityParts?.cols||'<col class="c-no"><col class="c-item"><col class="c-spec"><col class="c-qty"><col class="c-unit"><col class="c-supply"><col class="c-tax">'}</colgroup><thead><tr>${facilityParts?.head||'<th>번호</th><th>품목</th><th>규격</th><th>수량</th><th>단가</th><th>공급가액</th><th>세액</th>'}</tr></thead><tbody>${rowHtml}</tbody></table></section><div class="df55-summary"><div class="df55-sum-row"><div class="label">공급가액</div><div class="value">${number(sub)}</div></div><div class="df55-sum-row"><div class="label">VAT (10%)</div><div class="value">${number(tax)}</div></div>${discountRow}<div class="df55-sum-row total"><div class="label">합계금액</div><div class="value">${number(total)}</div></div></div><div class="df55-ending"><section class="df55-notes"><div class="df55-notes-title">비고</div><ol>${noteItems}</ol></section><div class="df55-footer"><span>DREAMFOREN&nbsp;&nbsp;|&nbsp;&nbsp;Dream For Environment</span><span>${esc(d.document_no||'견적서')}</span></div></div></main>${autoScript}</body></html>`;
    const w=window.open('about:blank','_blank');if(!w)return alert('미리보기를 위해 팝업 차단을 해제해주세요.');w.document.write(html);w.document.close();
  }
  function buildStatementTemplate364(d, its, supplier, options={}){
    d=d||{};supplier=supplier||{};
    const string=v=>String(v??''),escape=v=>string(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const numeric=v=>Number(string(v).replace(/[^0-9.\-]/g,''))||0;
    const number=v=>numeric(v).toLocaleString('ko-KR'),multiline=v=>escape(v).replace(/\r\n?|\n/g,'<br>');
    const printOptions=d.statement_options&&typeof d.statement_options==='object'?d.statement_options:{};
    const sealUrl=string(options.sealUrl).trim(),sealFallback=string(options.sealFallback).trim();
    const representativeCell=()=>sealUrl?`<td colspan="5" class="statement-representative-cell"><span class="statement-representative-name">${multiline(supplier.supplier_representative)}</span><span class="statement-seal-slot"><span class="seal-mark">인</span><img class="statement-company-seal" src="${escape(sealUrl)}" data-fallback="${escape(sealFallback)}" alt="회사 인감"></span></td>`:`<td colspan="5">${multiline(supplier.supplier_representative)}</td>`;
    const rawDate=string(d.valid_until||d.issue_date||today()),date=rawDate.split('-');
    const previewTitle=String(d.title||'').trim(),previewLabel='거래명세서'+(previewTitle?' · '+previewTitle:'');
    const source=(Array.isArray(its)?its:[]).map((x,index)=>({source:x||{},index,supply:numeric(x?.quantity)*numeric(x?.unit_price)}));
    const subtotal=source.reduce((sum,x)=>sum+x.supply,0),tax=Math.round(subtotal*.1),discount=numeric(d.discount_amount),total=subtotal+tax-discount;
    const lineTax=source.reduce((sum,x)=>sum+Math.round(x.supply*.1),0),taxAdjustment=tax-lineTax;
    // Continuation display lines retain every character without charging an item twice.
    // One wide character occupies approximately two Latin character positions at 9pt.
    const splitText=(value,capacity)=>{
      const lines=[];let line='',weight=0;
      for(const char of string(value).replace(/\r\n?/g,'\n')){
        if(char==='\n'){lines.push(line);line='';weight=0;continue;}
        const size=/[\u0000-\u00ff]/.test(char)?1:2;
        if(line&&weight+size>capacity){lines.push(line);line='';weight=0;}
        line+=char;weight+=size;
      }
      lines.push(line);return lines;
    };
    const rows=[];
    for(const item of source){
      const names=splitText(item.source.item_name,26),specs=splitText(item.source.specification,16),count=Math.max(names.length,specs.length);
      for(let part=0;part<count;part++)rows.push({item,part,name:names[part]||'',spec:specs[part]||''});
    }
    const chunks=[];for(let start=0;start<rows.length;start+=12)chunks.push(rows.slice(start,start+12));if(!chunks.length)chunks.push([]);
    const receivingName=printOptions.receiver_name??d.recipient??'',deliveringName=printOptions.supplier_signer??'';
    const receivable=printOptions.receivable_amount===null||printOptions.receivable_amount===undefined||string(printOptions.receivable_amount).trim()===''?'':number(printOptions.receivable_amount);
    const columns='<colgroup>'+Array.from({length:33},(_,i)=>`<col style="width:${i<3?'3.8':'2.9533333333'}%">`).join('')+'</colgroup>';
    const headings='<tr class="items-head"><th>년</th><th>월</th><th>일</th><th colspan="8">품　　　　　　목</th><th colspan="5">규격</th><th colspan="4">수량</th><th colspan="4">단가</th><th colspan="5">공급가액</th><th colspan="4">세액</th></tr>';
    const itemRow=(row,pageFirst)=>{
      if(!row)return '<tr class="item-row empty-row" aria-hidden="true"><td>&nbsp;</td><td></td><td></td><td colspan="8"></td><td colspan="5"></td><td colspan="4"></td><td colspan="4"></td><td colspan="5"></td><td colspan="4"></td></tr>';
      const first=row.part===0,showDate=pageFirst;
      return `<tr class="item-row${first?'':' continuation-row'}" data-item-index="${row.item.index}" data-item-part="${row.part}"><td>${showDate?escape((date[0]||'').slice(-2)):''}</td><td>${showDate?escape(date[1]||''):''}</td><td>${showDate?escape(date[2]||''):''}</td><td colspan="8" class="item-name">${escape(row.name)}</td><td colspan="5" class="item-spec">${escape(row.spec)}</td><td colspan="4" class="numeric">${first?number(row.item.source.quantity):''}</td><td colspan="4" class="numeric">${first?number(row.item.source.unit_price):''}</td><td colspan="5" class="numeric">${first?number(row.item.supply):''}</td><td colspan="4" class="numeric">${first?number(Math.round(row.item.supply*.1)):''}</td></tr>`;
    };
    const copy=(label,index,chunk,page)=>{
      const body=Array.from({length:12},(_,i)=>itemRow(chunk[i],i===0)).join('');
      const annotations=[];
      if(chunks.length>1){const real=chunk.filter(x=>x.part===0);annotations.push(`${page+1}/${chunks.length}장 · 합계금액은 문서 전체 기준 · 이번 장 공급가액 ${number(real.reduce((v,x)=>v+x.item.supply,0))}원 · 세액 ${number(real.reduce((v,x)=>v+Math.round(x.item.supply*.1),0))}원`);}
      if(taxAdjustment)annotations.push(`세액 반올림 조정 ${taxAdjustment>0?'+':''}${number(taxAdjustment)}원`);
      if(discount)annotations.push(`할인·NEGO -${number(discount)}원`);
      if(string(d.note).trim())annotations.push('비고 별지 참조');
      return `<section class="statement-copy copy-${index}" data-copy="${index}" aria-label="${escape(label)}"><table class="statement-form">${columns}<thead><tr class="title-row"><th colspan="33">거 래 명 세 서 <span>(${escape(label)})</span></th></tr><tr class="party-row"><th rowspan="4" class="vertical">공<br>급<br>받<br>는<br>자</th><th colspan="4">상　호<br>(법인명)</th><td colspan="10" class="recipient-name">${multiline(d.company_name)}</td><th rowspan="4" class="vertical">공<br><br>급<br><br>자</th><th colspan="4">등록번호</th><td colspan="13">${multiline(supplier.supplier_biz_no)}</td></tr><tr class="party-row"><th colspan="4">사업장<br>주　소</th><td colspan="10" class="address">${multiline(d.address)}</td><th colspan="4">상　호<br>(법인명)</th><td colspan="6">${multiline(supplier.supplier_name)}</td><th colspan="2">성 명</th>${representativeCell()}</tr><tr class="party-row"><th colspan="4">전화번호</th><td colspan="10">${multiline(printOptions.recipient_phone??'')}</td><th colspan="4">사업장<br>주　소</th><td colspan="13" class="address">${multiline(supplier.supplier_address)}</td></tr><tr class="party-row"><th colspan="4">합계금액<br>(VAT포함)</th><td colspan="10" class="total-amount">${number(total)}</td><th colspan="4">전　화</th><td colspan="6">${multiline(supplier.supplier_phone)}</td><th colspan="2">팩 스</th><td colspan="5">${multiline(supplier.supplier_fax)}</td></tr>${headings}</thead><tbody>${body}</tbody><tfoot><tr class="sign-row"><th colspan="6">인 수 자</th><td colspan="3">${multiline(receivingName)}</td><td>인</td><th colspan="5">납 품 자</th><td colspan="5">${multiline(deliveringName)}</td><td>인</td><th colspan="5">미 수 금</th><td colspan="7" class="receivable">${receivable}</td></tr></tfoot></table>${annotations.length?`<div class="statement-adjustments">${annotations.map(escape).join(' · ')}</div>`:''}</section>`;
    };
    const hasAdjustments=chunks.length>1||!!taxAdjustment||!!discount||!!string(d.note).trim();
    const sheets=chunks.map((chunk,page)=>`<article class="statement-page${hasAdjustments?' has-adjustments':''}" data-statement-page="${page+1}">${copy('공급받는자 보관용',0,chunk,page)}<div class="copy-gap" aria-hidden="true"></div>${copy('공급자 보관용',1,chunk,page)}</article>`).join('');
    const note=string(d.note).trim();
    const notes=note?`<article class="statement-notes"><h1>거래명세서 비고</h1><p class="note-document">${escape(d.company_name)}${d.document_no?' · '+escape(d.document_no):''}</p><div class="note-content">${multiline(note)}</div></article>`:'';
    const css=`@page{size:A4 portrait;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;color:#000;font-family:'GulimChe','굴림체','Malgun Gothic','Noto Sans CJK KR',sans-serif}body{background:#e4e7eb}.statement-toolbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:center;gap:12px;min-height:50px;background:#fff;border-bottom:1px solid #d1d8df;font:14px 'Malgun Gothic',sans-serif}.statement-toolbar button{padding:9px 18px;border:1px solid #8293a1;border-radius:5px;background:#fff;cursor:pointer;color:#172f42}.statement-toolbar .statement-preview-title{font-size:13px;max-width:min(50vw,540px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.statement-toolbar small{font-size:12px;color:#4b6478}.statement-page{width:210mm;min-height:297mm;margin:12px auto;background:#fff;padding:24.5mm 15mm;break-after:page;page-break-after:always;box-shadow:0 3px 16px #0002}.statement-page:last-child{break-after:auto;page-break-after:auto}.statement-copy{--ink:#0000ff;position:relative;break-inside:avoid;page-break-inside:avoid}.copy-1{--ink:#ff0000}.statement-form{width:100%;border-collapse:collapse;table-layout:fixed;border:.45mm solid var(--ink);font-size:9pt;color:#000}.statement-form th,.statement-form td{border:.2mm solid var(--ink);padding:.38mm .5mm;text-align:center;vertical-align:middle;overflow-wrap:anywhere;word-break:normal}.statement-form th{font-weight:400;color:var(--ink)}.statement-form .title-row{height:9.2mm}.statement-form .title-row th{font-size:19pt;font-weight:700;border-bottom-width:.45mm;white-space:normal;padding:.5mm 0;line-height:1.12}.statement-form .title-row span{font-size:17pt}.statement-form .party-row{height:9.1mm}.statement-form .vertical{line-height:1.12;padding:.4mm 0;font-size:9pt}.statement-form .party-row th{font-size:8.5pt}.statement-form .party-row td{font-size:8.7pt;line-height:1.15}.statement-form .recipient-name{font-size:10pt!important}.statement-form .address{text-align:left;padding-left:1mm;padding-right:1mm}.statement-form .total-amount{font-size:11pt!important;font-weight:700;font-variant-numeric:tabular-nums;text-align:right;padding-right:1mm}.statement-form .items-head{height:4.6mm}.statement-form .items-head th{font-size:8.7pt}.statement-form .item-row{height:4.6mm}.statement-form .item-row td{font-size:8.5pt;line-height:1.1}.statement-form .item-name{text-align:left;padding-left:1mm}.statement-form .item-spec{text-align:left}.statement-form .numeric{text-align:right;font-variant-numeric:tabular-nums;white-space:normal}.statement-form .sign-row{height:9.1mm}.statement-form .sign-row th,.statement-form .sign-row td{font-size:8.5pt}.statement-form .receivable{font-variant-numeric:tabular-nums;text-align:right;padding-right:1mm}.statement-representative-cell{position:relative;padding-right:10mm!important}.statement-representative-name{display:block;min-width:0}.statement-seal-slot{position:absolute;right:.5mm;top:50%;transform:translateY(-50%);width:9mm;height:9mm;display:flex;align-items:center;justify-content:center}.statement-company-seal{position:absolute;inset:0;width:9mm;height:9mm;object-fit:contain;display:block}.statement-seal-slot.seal-loaded .seal-mark{visibility:hidden}.statement-company-seal[hidden]{display:none!important}.statement-seal-warning{color:#b12323;font-size:12px}.copy-gap{height:9mm}.statement-page.has-adjustments{padding-top:21mm;padding-bottom:21mm}.statement-page.has-adjustments .copy-gap{height:3mm}.statement-adjustments{font-size:8pt;line-height:1.3;overflow-wrap:anywhere;margin:.8mm .2mm 0;color:#222}.statement-notes{width:210mm;min-height:297mm;background:#fff;margin:12px auto;padding:24mm 18mm;break-before:page;page-break-before:always;font-size:10pt;line-height:1.6}.statement-notes h1{font-size:17pt;margin:0 0 7mm}.note-document{margin:0 0 7mm;font-size:10pt}.note-content{overflow-wrap:anywhere;white-space:normal}.statement-notes p,.note-content{orphans:3;widows:3}@media print{html,body{background:#fff!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}.statement-toolbar{display:none!important}.statement-page,.statement-notes{box-shadow:none;margin:0 auto}.statement-page{width:210mm;min-height:297mm}.statement-notes{padding-top:24mm}.statement-page:last-child{break-after:auto;page-break-after:auto}}@media screen and (max-width:820px){body{overflow-x:auto}.statement-toolbar{position:sticky;left:0;min-width:100vw}.statement-toolbar small{display:none}.statement-page,.statement-notes{margin:10px 0}}`;
    // Browser pagination may remove unused blank rows when unusually long party
    // fields need more height. It never removes an item or a continuation line.
    const script=`(function(){const loadSeal=img=>new Promise(resolve=>{let done=false,tried=false,timer=0;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.removeEventListener('load',loaded);img.removeEventListener('error',failed);img.hidden=!ok;img.closest('.statement-seal-slot')?.classList.toggle('seal-loaded',ok);resolve(ok);};const failed=()=>{const fallback=img.dataset.fallback;if(!tried&&fallback&&fallback!==img.getAttribute('src')){tried=true;img.src=fallback;}else finish(false);};const loaded=()=>{try{const decoded=typeof img.decode==='function'?img.decode():null;Promise.resolve(decoded).then(()=>finish(true),failed);}catch(_){failed();}};img.addEventListener('load',loaded);img.addEventListener('error',failed);timer=setTimeout(()=>finish(false),8000);if(img.complete){if(img.naturalWidth>0)loaded();else failed();}});const ready=async()=>{try{if(document.fonts&&document.fonts.ready)await document.fonts.ready;}catch(_){}const seals=[...document.querySelectorAll('.statement-company-seal')];const sealResults=await Promise.all(seals.map(loadSeal));const sealReady=sealResults.every(Boolean);window.__statementSealReady=sealReady;if(seals.length){const printButton=document.querySelector('.statement-toolbar button');if(printButton)printButton.disabled=!sealReady;}if(!sealReady){const notice=document.createElement('span');notice.className='statement-seal-warning';notice.setAttribute('role','status');notice.textContent='인감 이미지를 불러오지 못했습니다. 새로고침 후 확인해주세요.';document.querySelector('.statement-toolbar')?.appendChild(notice);}const ruler=document.createElement('div');ruler.style.cssText='position:absolute;width:1mm;height:100mm;visibility:hidden;pointer-events:none';document.body.appendChild(ruler);const unit=ruler.getBoundingClientRect().height/100;ruler.remove();if(unit){document.querySelectorAll('.statement-page').forEach(page=>{const naturalHeight=()=>{const last=page.lastElementChild;if(!last)return 0;return last.getBoundingClientRect().bottom-page.getBoundingClientRect().top+(parseFloat(getComputedStyle(page).paddingBottom)||0);};let height=naturalHeight(),guard=0;while(height>297*unit+.75&&guard++<12){const copies=[...page.querySelectorAll('.statement-copy')];if(!copies.every(copy=>copy.querySelector('.empty-row')))break;const removed=copies.map(copy=>{const blanks=copy.querySelectorAll('.empty-row'),node=blanks[blanks.length-1],parent=node.parentNode,next=node.nextSibling;node.remove();return {node,parent,next};});const nextHeight=naturalHeight();if(nextHeight>=height-.1){removed.forEach(x=>x.parent.insertBefore(x.node,x.next));break;}height=nextHeight;}});}window.__statementTemplateReady=true;${options.autoPrint?'if(sealReady)window.print();':''}};if(document.readyState==='complete')ready();else window.addEventListener('load',ready,{once:true});})();`;
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(previewLabel)}</title><style>${css}</style></head><body><div class="statement-toolbar"><button type="button" onclick="window.print()"${sealUrl?' disabled':''}>인쇄 / PDF 저장</button><strong class="statement-preview-title">${escape(previewLabel)}</strong><small>A4 세로 · 공급받는자 / 공급자 보관용</small></div>${sheets}${notes}<script>${script}<\/script></body></html>`;
  }

  function statementOptions364(form){
    const raw=String(form.elements.statement_receivable?.value||'').normalize('NFKC').replace(/[,\s₩원]/g,'');
    let receivable=null;
    if(raw!==''){
      if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('미수금은 0원 이상의 원 단위 정수로 입력해주세요.');
      receivable=Number(raw);
    }
    return {recipient_phone:form.elements.statement_phone?.value.trim()||'',receivable_amount:receivable,receiver_name:form.elements.recipient.value.trim(),supplier_signer:form.elements.statement_supplier_signer?.value.trim()||''};
  }
  function statementFields364(form,doc){
    const values=doc?.statement_options||{};
    form.elements.recipient.closest('label').firstChild.textContent='인수자(선택)';form.elements.recipient.maxLength=200;
    const grid=form.querySelector('.df-sales-form-grid');
    grid.insertAdjacentHTML('beforeend',`<label>공급받는자 전화번호<input name="statement_phone" type="tel" maxlength="100" value="${esc(values.recipient_phone||'')}" placeholder="거래처 전화번호"></label><label>미수금(인쇄용·선택)<input name="statement_receivable" type="text" inputmode="numeric" value="${values.receivable_amount===0?'0':values.receivable_amount?esc(Number(values.receivable_amount).toLocaleString('ko-KR')):''}" placeholder="비우면 인쇄 칸을 비워둡니다"></label><label>납품자(선택)<input name="statement_supplier_signer" maxlength="200" value="${esc(values.supplier_signer||'')}"></label>`);
    const input=form.elements.statement_receivable;
    input.addEventListener('input',()=>{
      const raw=input.value.normalize('NFKC');if(!/^[\d,\s]*$/.test(raw)){input.setCustomValidity('미수금은 0원 이상의 원 단위 정수로 입력해주세요.');return;}
      const count=(raw.slice(0,input.selectionStart||0).match(/\d/g)||[]).length,digits=raw.replace(/[,\s]/g,'').replace(/^0+(?=\d)/,'');
      if(digits&&!Number.isSafeInteger(Number(digits))){input.setCustomValidity('미수금이 입력 가능한 금액 범위를 벗어났습니다.');return;}
      input.setCustomValidity('');input.value=digits.replace(/\B(?=(\d{3})+(?!\d))/g,',');
      let position=0,n=0;for(;position<input.value.length&&n<count;position++)if(/\d/.test(input.value[position]))n++;
      input.setSelectionRange(position,position);
    });
  }
  function printStatementDocument364(d,autoPrint=false){
    const detail=d.items||items.filter(x=>x.document_id===d.id).sort((a,b)=>a.sort_order-b.sort_order);
    const html=buildStatementTemplate364(d,detail,settings,{autoPrint,sealUrl:new URL('assets/company_seal.png',location.href).href,sealFallback:new URL('company_seal.png',location.href).href});
    const w=window.open('about:blank','_blank');if(!w)return alert('미리보기를 위해 팝업 차단을 해제해주세요.');
    w.document.write(html);w.document.close();
  }
  function printDocumentV2(d,autoPrint=false){
    if(d.document_type==='quote')return printQuoteDocumentV3(d,autoPrint);
    return printStatementDocument364(d,autoPrint);
  }
  async function deleteDocument(doc){if(!doc||!requireAction(salesModule(doc.document_type),'delete'))return;if(!confirm(`${doc.document_no} 문서를 삭제할까요?`))return;const result=await dfSupabase.from('sales_documents').delete().eq('id',doc.id);if(result.error)return alert(result.error.message);await load();}
  function priceModal(x=null){if(!requireAction('sales-prices',x?'update':'create'))return;const {m,close}=modal(`<div class="company-modal df-sales-price-modal"><div class="company-modal-head"><h2>단가 ${x?'수정':'추가'}</h2><button class="company-modal-close" data-close>×</button></div><form><label>항목<input name="item" value="${esc(x?.item_name||'')}" required></label><label>기본단가<input name="price" type="number" min="0" value="${num(x?.unit_price)||''}" required></label><label>비고<input name="note" value="${esc(x?.note||'')}"></label><button class="company-btn primary" data-df-menu-module="sales-prices" data-df-menu-action="${x?'update':'create'}" data-df-menu-legacy="true">저장</button></form></div>`),f=m.querySelector('form');f.onsubmit=async e=>{e.preventDefault();if(!requireAction('sales-prices',x?'update':'create'))return;/* v120.62: form.elements.item 은 입력칸이 아니라 내장 함수(item())라서 저장이 멈췄다. 이름으로 직접 찾는다. */const field=name=>f.querySelector('[name="'+name+'"]'),payload={item_name:field('item').value.trim(),unit_price:num(field('price').value),note:field('note').value.trim(),updated_at:new Date().toISOString()};if(!payload.item_name)return alert('항목을 입력해 주세요.');const q=x?await dfSupabase.from('sales_price_list').update(payload).eq('id',x.id).select('id'):await dfSupabase.from('sales_price_list').insert(payload);if(q.error)return alert(q.error.code==='23505'?'같은 이름의 항목이 이미 있습니다.':q.error.message);if(x&&Array.isArray(q.data)&&!q.data.length)return alert('저장되지 않았습니다. 이 계정에 단가표 수정 권한이 있는지 확인해 주세요.');close();await load()}}
  function fillSettings(){const f=$('dfSalesSettingsForm');if(!f)return;Object.entries(settings).forEach(([k,v])=>{if(f.elements[k])f.elements[k].value=v})}
  window.dfSalesDocumentsLoad=load;
  document.addEventListener('DOMContentLoaded',()=>{
    [['dfSalesQuoteNew','sales-quotes','create'],['dfSalesStatementNew','sales-statements','create'],['dfSalesPriceNew','sales-prices','create'],['dfSalesSettingsForm','sales-settings','update']].forEach(([id,module,action])=>{const button=$(id);if(button){button.dataset.dfMenuModule=module;button.dataset.dfMenuAction=action;button.dataset.dfMenuLegacy='true';}});window.DFMenuPermissions?.apply?.(document);
    $('dfSalesQuoteNew')?.addEventListener('click',()=>openDocument('quote'));window.DFQuoteFacilities?.init(()=>openDocument('quote',null,'facility'));$('dfSalesStatementNew')?.addEventListener('click',()=>openDocument('statement'));$('dfSalesPriceNew')?.addEventListener('click',()=>priceModal());
    ['Quote','Statement'].forEach(t=>{$(`dfSales${t}Search`)?.addEventListener('input',()=>renderList(t==='Quote'?'quote':'statement'));$(`dfSales${t}Status`)?.addEventListener('change',()=>renderList(t==='Quote'?'quote':'statement'));$(`dfSales${t}Refresh`)?.addEventListener('click',load)});$('dfSalesHistoryRefresh')?.addEventListener('click',load);
    document.addEventListener('click',async e=>{const del=e.target.closest('[data-sales-delete]');if(del){await deleteDocument(documents.find(x=>x.id===del.dataset.salesDelete));return;}const edit=e.target.closest('[data-sales-edit]'),preview=e.target.closest('[data-sales-preview]'),print=e.target.closest('[data-sales-print]'),pe=e.target.closest('[data-price-edit]'),pd=e.target.closest('[data-price-delete]');if(edit){const d=documents.find(x=>x.id===edit.dataset.salesEdit);openDocument(d.document_type,d)}if(preview){const d=documents.find(x=>x.id===preview.dataset.salesPreview);printDocumentV2({...d,items:items.filter(x=>x.document_id===d.id)},false)}if(print){const d=documents.find(x=>x.id===print.dataset.salesPrint);printDocumentV2({...d,items:items.filter(x=>x.document_id===d.id)},true)}if(pe)priceModal(prices.find(x=>x.id===pe.dataset.priceEdit));if(pd&&requireAction('sales-prices','delete')&&confirm('이 단가를 삭제할까요?')){const q=await dfSupabase.from('sales_price_list').delete().eq('id',pd.dataset.priceDelete);if(q.error)alert(q.error.message);else load()}});
    $('dfSalesSettingsForm')?.addEventListener('submit',async e=>{e.preventDefault();if(!requireAction('sales-settings','update'))return;settings=Object.fromEntries(new FormData(e.target));const q=await dfSupabase.from('sales_document_settings').upsert({setting_key:'supplier',setting_value:settings,updated_at:new Date().toISOString()});if(q.error)return alert(q.error.message);alert('문서 설정을 저장했습니다.')});
    document.querySelectorAll('[data-view^="sales-"]').forEach(b=>b.addEventListener('click',()=>setTimeout(load,120)));setTimeout(load,1200);
  },{once:true});
})();

