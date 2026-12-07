// DREAMFOREN Beta 3.63 · audited manual receipt settlement and cancellation
(function(){
  'use strict';
  const permit=(action,module='billing')=>window.DFMenuPermissions?window.DFMenuPermissions.can(module,action,true):true;
  const requireAction=(action,module='billing')=>{if(permit(action,module))return true;alert('이 메뉴의 '+({create:'작성',update:'수정',delete:'삭제',upload:'업로드'}[action]||action)+' 권한이 없습니다.');return false;};
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const digits=v=>String(v||'').replace(/\D/g,'');
  const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|㈜|\(주\)|[^0-9a-z가-힣]/g,'');
  const amount=v=>Number(String(v??'').replace(/[^0-9.-]/g,''))||0;
  const money=v=>Math.round(Number(v||0)).toLocaleString('ko-KR')+'원';
  const state={customers:[],invoices:[],payments:[],aliases:[],stagedInvoices:[],stagedPayments:[]};let bidSuccessText='-';
  const el=id=>document.getElementById(id);
  const setStatus=(msg,bad=false)=>{const x=el('dfErpStatus');if(x){x.textContent=msg;x.classList.toggle('bad',bad)}};
  const customerKey=(biz,name)=>digits(biz)||('name:'+norm(name));
  const textTokens=v=>String(v||'').normalize('NFKC').toLowerCase().split(/[\s,./()\[\]{}\-_]+/).map(norm).filter(x=>x.length>=2);
  const bizFromText=v=>{const m=String(v||'').match(/(?:^|\D)(\d{3})[-\s]?(\d{2})[-\s]?(\d{5})(?:\D|$)/);return m?m[1]+m[2]+m[3]:''};
  const iso=v=>{if(!v)return'';if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);const s=String(v).trim().replace(/[.\/]/g,'-'),m=s.match(/(20\d{2})-?(\d{1,2})-?(\d{1,2})/);return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:''};
  const keySafe=v=>String(v||'').normalize('NFKC').replace(/[\u0000-\u001f]/g,'').slice(0,500);
  async function all(table,client=dfSupabase){const out=[];for(let from=0;;){const q=await client.from(table).select('*').order(table==='erp_customers'?'customer_key':table==='erp_customer_aliases'?'alias_key':'unique_key',{ascending:true}).range(from,from+999);if(q.error)throw q.error;const rows=q.data||[];if(!rows.length)break;out.push(...rows);from+=rows.length;}return out;}
  function staged(){const box=el('dfErpStaged'),files=[...state.stagedInvoices.map((f,i)=>({f,i,kind:'invoice',label:'국세청'})),...state.stagedPayments.map((f,i)=>({f,i,kind:'payment',label:'입출금'}))];if(!box)return;box.innerHTML=files.length?files.map(x=>`<span><b>${x.label}</b> ${esc(x.f.name)} <small>${(x.f.size/1024).toFixed(1)}KB</small><button type="button" data-stage-remove="${x.kind}:${x.i}">×</button></span>`).join(''):'<span>선택된 파일이 없습니다.</span>'}
  async function loadWhenReady(tries=0){const dbReady=typeof dfSupabase!=='undefined'&&!!dfSupabase,userReady=typeof dfCloudUser!=='undefined'&&!!dfCloudUser;if(dbReady&&userReady)return load();if(tries>=30){setStatus('앱 로그인이 완료되지 않았습니다. 화면을 새로고침한 뒤 다시 확인해주세요.',true);return}setStatus('온라인 DB 로그인 정보를 확인하는 중...');setTimeout(()=>loadWhenReady(tries+1),500)}
  async function load(){
    if(typeof dfSupabase==='undefined'||!dfSupabase||!actorId())return false;
    const actor=actorId(),client=dfSupabase,epoch=++loadEpoch;setStatus('ERP 원장을 불러오는 중...');
    try{const data=await Promise.all([all('erp_customers',client),all('erp_invoices',client),all('erp_payments',client),all('erp_customer_aliases',client)]);if(actor!==actorId()||client!==dfSupabase||epoch!==loadEpoch)return false;loadedClient=client;[state.customers,state.invoices,state.payments,state.aliases]=data;await readGoals(actor,epoch);if(actor!==actorId()||client!==dfSupabase||epoch!==loadEpoch)return false;loadedActor=actor;render();setStatus(`누적 계산서 ${state.invoices.filter(x=>x.status==='active').length}건 · 입금 ${state.payments.filter(x=>x.status!=='excluded').length}건`);return true;}catch(e){if(actor!==actorId()||epoch!==loadEpoch)return false;setStatus('ERP 조회 실패: '+(e.message||e)+' · 표시된 금액은 마지막 조회 기준입니다.',true);window.DF_DIAG?.error('ERP-LOAD','ERP 조회 실패',e.message||String(e));return false;}
  }
  function aggregate(asOf='all',includeReceiptOnly=false){
    const end=asOf==='all'?'all':asOf+'-12-31',settled=DFErpDashboard.settlement(state,end);
    const reviewKeys=new Set(duplicateGroups(asOf).flat().map(p=>p.matched_customer_key).filter(Boolean));
    return state.customers.map(c=>{
      const a=settled.accountByCustomer.get(c.customer_key);
      if(!a||(!a.invoiceCount&&(!includeReceiptOnly||!a.paymentCount)))return null;
      return {c,invoiceCount:a.invoiceCount,paymentCount:a.paymentCount,issued:a.issued,paid:a.paid,rawPaid:a.rawPaid,due:a.due,
        ...DFErpDashboard.cashPosition(a),priorYearPaid:DFErpDashboard.priorYearPaid(a.payments,asOf),
        latestIssueDate:a.invoices.at(-1)?.day||'',latestPaymentDate:a.payments.at(-1)?.day||'',review:reviewKeys.has(c.customer_key)};
    }).filter(Boolean);
  }
  const paidInFull=g=>g.issued>0&&g.due===0&&g.unallocated===0&&!g.review;
  function render(){
    let year=el('dfErpYear')?.value||'all';
    const filter=el('dfErpFilter')?.value||'all',sort=el('dfErpSort')?.value||'date',q=norm(el('dfErpSearch')?.value);
    const years=[...new Set([dashboardYear,...state.invoices.map(x=>String(x.issue_date||'').slice(0,4)),...state.payments.map(x=>String(x.payment_date||'').slice(0,4))].filter(Boolean))].sort().reverse(),ys=el('dfErpYear'),old=ys?.value||year;
    if(ys){ys.innerHTML='<option value="all">전체 연도</option>'+years.map(y=>`<option value="${y}">${y}년 말 누적</option>`).join('');ys.value=years.includes(old)||old==='all'?old:'all';year=ys.value;}
    let rows=aggregate(year,true);
    if(q)rows=rows.filter(g=>norm(`${g.c.company_name} ${g.c.biz_no} ${g.c.representative} ${g.c.phone} ${g.c.note||''}`).includes(q));
    if(filter==='due')rows=rows.filter(g=>g.due>0||g.review);
    if(filter==='paid')rows=rows.filter(paidInFull);
    if(filter==='excess')rows=rows.filter(g=>g.excess>0);
    const companyOrder=(a,b)=>String(a.c.company_name||'').localeCompare(String(b.c.company_name||''),'ko')||String(a.c.customer_key).localeCompare(String(b.c.customer_key));
    const newest=(a,b)=>b.latestIssueDate.localeCompare(a.latestIssueDate)||companyOrder(a,b);
    if(sort==='due_desc')rows.sort((a,b)=>b.due-a.due||newest(a,b));
    else if(sort==='excess_desc')rows.sort((a,b)=>b.excess-a.excess||newest(a,b));
    else if(sort==='company')rows.sort(companyOrder);
    else rows.sort(newest);
    renderDashboard();
    if(el('dfErpListCount'))el('dfErpListCount').textContent=`표시 ${rows.length.toLocaleString()}개 업체 · 업체를 누르면 월별 거래내역이 열립니다.`;
    el('dfErpLedger').innerHTML=`<table class="df-erp-table"><thead><tr><th class="col-state">상태</th><th class="col-company">업체명</th><th class="col-count">계산서</th><th class="col-issued">발급금액</th><th class="col-paid">수금 반영</th><th class="col-due">미수금</th><th class="col-excess" title="누적 실제 입금이 계산서 순발급금액을 초과한 부분입니다. 발행 전 입금 등은 미반영으로 따로 표시합니다.">초과수금</th><th class="col-date">최근 발급일</th><th class="col-date">최근 입금일</th><th class="col-phone">연락처</th><th class="col-note">업체 비고</th></tr></thead><tbody>${rows.map(renderCompanyRow).join('')||'<tr><td colspan="11">조건에 맞는 자료가 없습니다.</td></tr>'}</tbody></table>`;
  }
  const customerDrafts=new Map();
  const contactValue=(c,name)=>String(c?.[name]??'');
  const contactDirty=d=>!!d&&(d.phone!==d.basePhone||d.note!==d.baseNote);
  function customerDraft(c,create=false){
    let draft=customerDrafts.get(c.customer_key);
    if(!draft&&create){draft={phone:contactValue(c,'phone'),note:contactValue(c,'note'),basePhone:contactValue(c,'phone'),baseNote:contactValue(c,'note'),expectedUpdatedAt:c.updated_at||null,revision:0,saving:false,resetting:false,message:'',error:false};customerDrafts.set(c.customer_key,draft);}
    if(draft&&!contactDirty(draft)&&!draft.saving&&!draft.resetting){draft.phone=draft.basePhone=contactValue(c,'phone');draft.note=draft.baseNote=contactValue(c,'note');draft.expectedUpdatedAt=c.updated_at||null;}
    return draft;
  }
  function renderCompanyRow(g){
    const c=g.c,d=customerDraft(c),canEdit=permit('update'),busy=!!(d?.saving||d?.resetting),dirty=contactDirty(d),phone=d?d.phone:contactValue(c,'phone'),note=d?d.note:contactValue(c,'note');
    const status=d?.message|| (dirty?'미저장':'');
    const badges=[g.review?'<span class="df-erp-state due">확인 필요</span>':'',g.due?'<span class="df-erp-state due">미수</span>':'',g.excess?'<span class="df-erp-state excess">초과수금</span>':''].filter(Boolean);
    if(!badges.length)badges.push(paidInFull(g)?'<span class="df-erp-state paid">입금완료</span>':'<span class="df-erp-state">잔액 없음</span>');
    return `<tr data-erp-customer="${esc(c.customer_key)}"><td class="col-state"><div class="erp-state-badges">${badges.join('')}</div></td><td class="col-company"><button type="button" class="erp-company-link" data-erp-open-detail="${esc(c.customer_key)}" title="${esc(c.company_name)} 상세·수정">${esc(c.company_name)}</button></td><td class="col-count">${g.invoiceCount}건</td><td class="money col-issued">${money(g.issued)}</td><td class="money paid col-paid">${money(g.paid)}<small class="erp-cash-note" title="연결된 실제 입금 합계 ${money(g.rawPaid)}">입금 ${g.paymentCount}건</small>${g.priorYearPaid?`<small class="erp-cash-note erp-prior-receipt">이전 연도분 ${money(g.priorYearPaid)}</small>`:''}</td><td class="money due col-due">${money(g.due)}${g.review?'<small class="df-erp-integrity-note">확인 필요 · 잠정금액</small>':''}</td><td class="money col-excess">${g.excess?`<strong>+${money(g.excess)}</strong>`:'–'}${g.otherUnallocated?`<small class="erp-cash-note">기타 미반영 ${money(g.otherUnallocated)}</small>`:''}</td><td class="col-date">${esc(g.latestIssueDate||'-')}</td><td class="col-date">${esc(g.latestPaymentDate||'-')}</td><td class="col-phone"><input class="erp-inline-phone" type="tel" maxlength="100" aria-label="${esc(c.company_name)} 연락처" placeholder="연락처 입력" value="${esc(phone)}" ${!canEdit||busy?'disabled':''}></td><td class="col-note"><div class="erp-inline-field"><textarea class="erp-inline-note" rows="1" maxlength="2000" aria-label="${esc(c.company_name)} 업체 비고" placeholder="업체 비고 입력" ${!canEdit||busy?'disabled':''}>${esc(note)}</textarea><button type="button" class="company-btn secondary erp-inline-save" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true" ${!canEdit||busy||!dirty?'disabled':''}>저장</button><button type="button" class="company-btn secondary erp-inline-reset" ${!canEdit||busy?'disabled':''} ${!dirty&&!d?.error?'hidden':''}>되돌리기</button></div><span class="erp-inline-status ${d?.error?'bad':status==='저장됨'?'saved':''}" role="status" ${!status?'hidden':''}>${esc(status)}</span></td></tr>`;
  }
  function updateInlineCustomer(key,values=false){
    const c=state.customers.find(x=>x.customer_key===key);if(!c)return;
    const row=[...document.querySelectorAll('#dfErpLedger tr[data-erp-customer]')].find(x=>x.dataset.erpCustomer===key);if(!row)return;
    const d=customerDraft(c),dirty=contactDirty(d),busy=!!(d?.saving||d?.resetting),canEdit=permit('update'),phone=row.querySelector('.erp-inline-phone'),note=row.querySelector('.erp-inline-note'),save=row.querySelector('.erp-inline-save'),reset=row.querySelector('.erp-inline-reset'),status=row.querySelector('.erp-inline-status');
    if(values){phone.value=d?d.phone:contactValue(c,'phone');note.value=d?d.note:contactValue(c,'note');}
    phone.disabled=note.disabled=!canEdit||busy;save.disabled=!canEdit||busy||!dirty;save.textContent=d?.saving?'저장 중':'저장';reset.disabled=!canEdit||busy;reset.hidden=!dirty&&!d?.error;
    const text=d?.message||(dirty?'미저장':'');status.hidden=!text;status.textContent=text;status.classList.toggle('bad',!!d?.error);status.classList.toggle('saved',text==='저장됨');
    row.querySelector('[data-erp-open-detail]').textContent=c.company_name;
  }
  function editCustomerContact(key,name,value){
    const c=state.customers.find(x=>x.customer_key===key);if(!c||!['phone','note'].includes(name))return;
    const d=customerDraft(c,true);d[name]=String(value);d.revision++;d.message=contactDirty(d)?'미저장':'';d.error=false;updateInlineCustomer(key);
  }
  function metadataError(error){
    if(error?.code==='PGRST204'||error?.code==='42703')return '업체 비고 저장 칸이 아직 없습니다. 80번 SQL 전체를 먼저 적용해주세요.';
    return error?.message||String(error);
  }
  async function writeCustomerFields(key,changes,expected,actor,client){
    assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');if(!requireAction('update'))throw Error('업체정보 수정 권한이 필요합니다.');
    if('phone' in changes&&String(changes.phone).length>100)throw Error('연락처는 100자 이내로 입력해주세요.');
    if('note' in changes&&String(changes.note).length>2000)throw Error('업체 비고는 2,000자 이내로 입력해주세요.');
    let query=client.from('erp_customers').update({...changes,updated_at:new Date().toISOString()}).eq('customer_key',key);query=expected?query.eq('updated_at',expected):query.is('updated_at',null);
    const q=await query.select('*').maybeSingle();if(q.error)throw q.error;assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');if(!permit('view'))throw Error('ERP 조회 권한을 확인해주세요.');
    if(!q.data)throw Error('다른 곳에서 업체정보가 수정됐습니다. 최신값을 불러온 뒤 다시 입력해주세요.');
    const i=state.customers.findIndex(c=>c.customer_key===key);if(i>=0)state.customers[i]={...state.customers[i],...q.data};return q.data;
  }
  function acceptCustomerSave(key,saved,d,revision){
    d.basePhone=contactValue(saved,'phone');d.baseNote=contactValue(saved,'note');d.expectedUpdatedAt=saved.updated_at||null;
    if(d.revision===revision){d.phone=d.basePhone;d.note=d.baseNote;}
    d.saving=false;d.error=false;d.message=contactDirty(d)?'새 수정 미저장':'저장됨';updateInlineCustomer(key,true);
  }
  async function saveInlineCustomer(key){
    const c=state.customers.find(x=>x.customer_key===key);if(!c)return;const d=customerDraft(c);if(!d||d.saving||d.resetting||!contactDirty(d))return;
    if(!requireAction('update'))return;const actor=actorId(),client=dfSupabase,revision=d.revision;d.saving=true;d.message='저장 중';d.error=false;updateInlineCustomer(key);
    try{const saved=await writeCustomerFields(key,{phone:d.phone.trim(),note:d.note.trim()},d.expectedUpdatedAt,actor,client);assertActor(actor);acceptCustomerSave(key,saved,d,revision);setStatus('업체 연락처·비고를 저장했습니다.');}
    catch(error){if(actor===actorId()){d.saving=false;d.error=true;d.message=metadataError(error);updateInlineCustomer(key);setStatus(d.message,true);}}
  }
  async function resetCustomerDraft(key){
    const c=state.customers.find(x=>x.customer_key===key);if(!c)return null;const d=customerDraft(c,true);if(d.saving||d.resetting)return null;const actor=actorId(),client=dfSupabase;d.resetting=true;d.message='최신값 조회 중';d.error=false;updateInlineCustomer(key);
    try{assertActor(actor);const q=await client.from('erp_customers').select('*').eq('customer_key',key).maybeSingle();if(q.error)throw q.error;assertActor(actor);if(client!==dfSupabase||!permit('view'))throw Error('로그인 연결·조회 권한을 확인해주세요.');if(!q.data)throw Error('업체의 최신 정보를 찾지 못했습니다.');const index=state.customers.findIndex(x=>x.customer_key===key);if(index>=0)state.customers[index]=q.data;customerDrafts.delete(key);updateInlineCustomer(key,true);return q.data;}
    catch(error){if(actor===actorId()){d.resetting=false;d.error=true;d.message='최신값 조회 실패: '+metadataError(error);updateInlineCustomer(key);}return null;}
  }
  function printCurrentList(){const source=el('dfErpLedger')?.querySelector('table');if(!source)return alert('인쇄할 ERP 목록이 없습니다.');const table=source.cloneNode(true);table.querySelectorAll('input,textarea').forEach(input=>{const span=document.createElement('span');span.textContent=input.value||'-';input.replaceWith(span)});table.querySelectorAll('[data-erp-open-detail]').forEach(button=>{const span=document.createElement('span');span.textContent=button.textContent;button.replaceWith(span);});table.querySelectorAll('button,.erp-inline-status').forEach(button=>button.remove());const year=el('dfErpYear')?.selectedOptions?.[0]?.textContent||'전체 연도',status=el('dfErpFilter')?.selectedOptions?.[0]?.textContent||'전체 상태',rows=table.tBodies[0]?.rows.length||0,w=window.open('about:blank','_blank');if(!w)return alert('인쇄 미리보기를 위해 팝업 차단을 해제해주세요.');w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>ERP ${esc(status)} 목록</title><style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{margin:0;color:#111;font-family:'Malgun Gothic',sans-serif}h1{margin:0 0 3px;text-align:center;font-size:17px}.meta{display:flex;justify-content:space-between;margin:0 0 7px;font-size:9px;color:#444}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9.5px}thead{display:table-header-group}th,td{border:1px solid #555;padding:3px 2px;text-align:center;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#f1f3f5;font-weight:700}td:nth-child(2){font-weight:700}th:nth-child(1){width:5%}th:nth-child(2){width:17%}th:nth-child(3){width:4%}th:nth-child(4),th:nth-child(5),th:nth-child(6){width:10%}th:nth-child(7),th:nth-child(8){width:8%}th:nth-child(9){width:12%}th:nth-child(10){width:16%}.money{text-align:right}.df-erp-state{font-weight:700}.due{color:#b93818}.paid{color:#08783d}</style></head><body><h1>매출·수금 ERP ${esc(status)} 목록</h1><div class="meta"><span>${esc(year)} · ${esc(status)} · ${rows}건</span><span>출력 ${new Date().toLocaleString('ko-KR')}</span></div>${table.outerHTML}</body></html>`);w.document.close();setTimeout(()=>w.print(),250)}
  let importBusy=false,loadEpoch=0,loadedActor='',loadedClient=null;
  const actorId=()=>typeof dfCloudUser!=='undefined'?dfCloudUser?.id||'':'';
  const assertActor=id=>{if(!id||id!==actorId())throw Error('로그인 계정이 바뀌었습니다. 다시 열어주세요.');};
  function duplicateGroups(asOf='all'){return window.DFErpImport?DFErpTransactions.groups(state.payments.filter(p=>!manualBankHeld(p)&&(asOf==='all'||String(p.payment_date||'')<=asOf+'-12-31'))):[];}
  function erpAudit(){
    const groups=duplicateGroups();const {modal,close}=openModal('dfErpAuditModal',`<div class="company-modal df-erp-audit-modal"><div class="company-modal-head"><div><h2>입금 중복 의심 점검</h2><small>같은 날짜·금액·입금자입니다. 실제로 각각 입금된 거래일 수도 있으므로 통장과 대조해주세요.</small></div><button class="company-modal-close">×</button></div><div class="company-modal-body">${groups.map((rows,i)=>`<section data-audit-group="${i}"><h3>${esc(rows[0].payment_date)} · ${money(rows[0].amount)} · ${esc(rows[0].depositor_name||'입금자 미상')} (${rows.length}건)</h3><table><thead><tr><th>원본파일 / 거래내용</th><th>연결 업체 / 상태</th><th>저장시각 / 식별자</th><th>관리</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${esc(p.source_file||'-')}<small>${esc(p.bank_name||'')} · ${esc(p.description||'-')}</small></td><td>${esc(state.customers.find(c=>c.customer_key===p.matched_customer_key)?.company_name||'미매칭')}<small>${esc(p.status)}</small></td><td>${esc(p.created_at||'-')}<small>${esc(p.unique_key)}</small></td><td>${permit('delete')?`<button class="company-btn danger" data-audit-exclude="${esc(p.unique_key)}">중복 확인 후 제외</button>`:''}</td></tr>`).join('')}</tbody></table>${permit('update')?`<button class="company-btn secondary" data-audit-confirm="${i}">통장 대조 완료 · 각각 실제 입금으로 확인</button>`:''}</section>`).join('')||'<p>미확인 중복 의심 묶음이 없습니다.</p>'}</div></div>`);
    const actor=actorId();modal.onclick=async e=>{const exclusion=e.target.closest('[data-audit-exclude]'),confirmation=e.target.closest('[data-audit-confirm]');if(!exclusion&&!confirmation)return;const button=exclusion||confirmation;if(button.disabled)return;
     try{assertActor(actor);if(exclusion){if(!requireAction('delete'))return;const p=state.payments.find(x=>x.unique_key===exclusion.dataset.auditExclude);if(!p)return;if(!confirm(`${p.payment_date} · ${money(p.amount)} · ${p.depositor_name}\n원본: ${p.source_file}\n통장에서 중복으로 확인한 이 한 건만 집계에서 제외할까요?\n원본 행은 보관됩니다.`))return;button.disabled=true;const q=await dfSupabase.rpc('df_erp_exclude_duplicate_v351',{p_key:p.unique_key,p_expected_updated_at:p.updated_at});if(q.error)throw q.error;if(!q.data)throw Error('제외된 행을 확인하지 못했습니다.');}
      else{if(!requireAction('update'))return;const rows=groups[Number(confirmation.dataset.auditConfirm)];if(!confirm(`통장에 ${rows.length}건이 각각 실제로 입금된 것을 확인했습니까?\n확인 기록을 저장하며 금액이나 매칭은 바꾸지 않습니다.`))return;button.disabled=true;const q=await dfSupabase.rpc('df_erp_confirm_payment_group_v351',{p_keys:rows.map(x=>x.unique_key)});if(q.error)throw q.error;}
      assertActor(actor);close();await load();erpAudit();
     }catch(error){button.disabled=false;alert('점검 처리 실패: '+(error.message||error));}
    };
  }
  async function reviewImport(bundle){
    const M=DFErpImport,actor=actorId(),working=state.payments.slice(),seen=new Set(),rows=[];
    for(const p of bundle.payments){if(seen.has(p.unique_key))continue;seen.add(p.unique_key);const existing=working.find(x=>x.unique_key===p.unique_key);if(existing){p.decision='skip';continue;}const matches=M.candidates(p,working);rows.push({p,matches,review:matches.length>0});working.push(p);}
    if(!rows.some(x=>x.review)){for(const p of bundle.payments){p.decision=state.payments.some(x=>x.unique_key===p.unique_key)?'skip':'new';p.candidate_keys=[];}return true;}
    return new Promise(resolve=>{
     const {modal,close}=openModal('dfErpImportReviewModal',`<div class="company-modal df-erp-import-review"><div class="company-modal-head"><div><h2>업로드 전 금액·중복 확인</h2><small>모든 파일을 검증한 뒤 한 번에 저장합니다. 기존 원장과 매칭·비고는 덮어쓰지 않습니다.</small></div><button class="company-modal-close">×</button></div><div class="company-modal-body"><div class="df-erp-import-totals">계산서 읽음 ${bundle.invoices.length}건 · ${money(M.safeSum(bundle.invoices.map(x=>x.total_amount)))}<br>입금 읽음 ${bundle.payments.length}건 · ${money(M.safeSum(bundle.payments.map(x=>x.amount)))}<br><strong data-import-total></strong></div><p>같은 파일의 재업로드는 자동 제외합니다. 날짜·금액·입금자가 같아도 별도 실제 입금일 수 있으므로 원본 통장과 대조해 선택해주세요.</p>${rows.some(x=>x.review)?rows.filter(x=>x.review).map(({p,matches})=>`<section class="df-erp-review-row" data-import-key="${esc(p.unique_key)}"><h3>${esc(p.payment_date)} · ${money(p.amount)} · ${esc(p.depositor_name||'입금자 미상')}</h3><p>새 원본: ${esc(p.source_file)} ${p.import_meta.row_number}행 · ${esc(p.description||'-')}</p><details><summary>같은 입금 후보 ${matches.length}건 보기</summary>${matches.map(x=>`<p>원본 ${esc(x.source_file||'-')} · ${esc(x.description||'-')} · ${esc(x.status||'이번 업로드 대기')} · ${esc(state.customers.find(c=>c.customer_key===x.matched_customer_key)?.company_name||'미매칭')}<small>${esc(x.unique_key)}</small></p>`).join('')}</details><label>통장 대조 결과<select data-import-decision><option value="">선택해주세요</option><option value="skip">같은 거래 또는 제외된 거래 → 추가 저장 안 함</option><option value="new">실제로 별도 입금된 거래 → 새로 추가</option></select></label></section>`).join(''):'<p>추가로 판단할 같은 입금 후보가 없습니다.</p>'}<p data-import-error role="status"></p></div><div class="df-erp-import-footer"><button class="company-btn secondary" data-import-cancel>취소</button><button class="company-btn primary" data-import-save>확인한 내용으로 저장</button></div></div>`);
     let done=false;const finish=value=>{if(done)return;done=true;close();resolve(value);};
     modal._erpRequestClose=()=>finish(false);modal.querySelector('.company-modal-close').onclick=()=>finish(false);modal.querySelector('[data-import-cancel]').onclick=()=>finish(false);
     const total=()=>{const newRows=rows.filter(x=>!x.review||modal.querySelector(`[data-import-key="${CSS.escape(x.p.unique_key)}"] select`).value==='new');modal.querySelector('[data-import-total]').textContent=`추가할 입금 ${newRows.length}건 · ${money(M.safeSum(newRows.map(x=>x.p.amount)))}`;};modal.onchange=total;total();
     modal.querySelector('[data-import-save]').onclick=()=>{try{assertActor(actor);const future=state.payments.slice();for(const p of bundle.payments){if(future.some(x=>x.unique_key===p.unique_key)){p.decision='skip';p.candidate_keys=[];continue;}const matches=M.candidates(p,future),select=modal.querySelector(`[data-import-key="${CSS.escape(p.unique_key)}"] select`);p.decision=matches.length?(select?.value||''):'new';if(!p.decision)throw Error('중복 의심 입금을 모두 대조하고 선택해주세요.');p.candidate_keys=matches.map(x=>x.unique_key).sort();if(p.decision==='new')future.push(p);}finish(true);}catch(e){modal.querySelector('[data-import-error]').textContent=e.message;}};
     modal.addEventListener('df:erp-account-changed',()=>finish(false),{once:true});
    });
  }
  async function commitStaged(){
    if(importBusy||stageBusy||!requireAction('upload'))return;
    if(!state.stagedInvoices.length&&!state.stagedPayments.length)return alert('계산서·입출금 파일을 먼저 선택해주세요.');
    if(!requireAction('create')||!requireAction('update'))return;
    if(!window.DFErpTransactions||!window.DFErpMatching||!window.DFErpFileRouter)return setStatus('새 ERP 구성요소를 불러오지 못했습니다. Ctrl+F5로 새로고침해주세요.',true);
    const actor=actorId(),client=dfSupabase;let committed=false,importResult=null;importBusy=true;
    const controls=['dfErpCommit','dfErpDrop','dfErpFiles','dfErpAddItem'].map(el).filter(Boolean);controls.forEach(b=>b.disabled=true);
    try{
      assertActor(actor);setStatus('파일 원본과 거래 식별정보를 확인하는 중...');
      if(!await load())throw Error('최신 ERP 원장을 불러오지 못했습니다.');assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');
      const bundle=await DFErpFileRouter.parse([...state.stagedInvoices,...state.stagedPayments],state.customers);assertActor(actor);
      if(!bundle.invoices.length&&!bundle.payments.length)throw Error('처리할 계산서·입금이 없습니다. 조회기간과 파일을 확인해주세요.');
      const customers=new Map(state.customers.map(c=>[c.customer_key,c])),invoices=new Map(state.invoices.map(i=>[i.unique_key,i]));
      for(const c of bundle.customers)if(!customers.has(c.customer_key))customers.set(c.customer_key,c);
      for(const i of bundle.invoices)if(!invoices.has(i.unique_key))invoices.set(i.unique_key,i);
      const matcher=receiptMatcher([...customers.values()],[...invoices.values()]);
      for(const p of bundle.payments){const hit=matcher.matchPayment(p);p.import_meta.sales_classification={decision:hit.decision,category:hit.category||'',reason:hit.reason};}
      assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');setStatus('같은 거래는 유지하고 새 거래만 저장하는 중...');
      const q=await client.rpc('df_erp_import_v357',{p_actor:actor,p_customers:bundle.customers,p_invoices:bundle.invoices,p_payments:bundle.payments});
      if(q.error){if(q.error.code==='PGRST202')throw Error('새 안전 업로드 함수가 없습니다. 74번 SQL 전체 실행 후 다시 확인해주세요.');throw q.error;}
      committed=true;assertActor(actor);importResult=q.data;if(!importResult||!Number.isInteger(importResult.payments_added))throw Error('저장 결과 조회가 필요합니다. 원본을 다시 선택해도 확인된 같은 거래는 추가되지 않습니다.');
      state.stagedInvoices=[];state.stagedPayments=[];staged();if(!await load())throw Error('업로드한 최신 자료를 불러오지 못했습니다. 새로고침 후 확인해주세요.');assertActor(actor);setStatus('저장 완료 · 미연결 입금의 업체명·대표자명 확인 중...');
      // Reconsider still-pending receipts after invoice-only uploads as well. Existing manual links/exclusions remain protected by CAS.
      const result=await autoMatch({fromImport:true,actor});assertActor(actor);
      const excluded=bundle.payments.filter(p=>p.import_meta.sales_classification.decision==='non_revenue').length;
      setStatus(`업로드 완료 · 계산서 신규 ${importResult.invoices_added}건 · 입금 신규 ${importResult.payments_added}건 · 같은 입금 유지 ${importResult.payments_skipped||0}건 · 자동연결 ${result.matched}건 · 매출 외 ${excluded}건 · 확인 필요 ${result.pending}건`);
    }catch(error){if(actor===actorId()){setStatus((committed?'업로드 완료 · 자동매칭 미완료: ':'업로드 중단: ')+(error.message||error),true);window.DF_DIAG?.error('ERP-UPLOAD','ERP 거래 식별 업로드 확인',error.message||String(error));}}
    finally{importBusy=false;controls.forEach(b=>b.disabled=false);window.DFMenuPermissions?.apply?.(document);}
  }
  function manualBankHeld(payment){return payment?.import_meta?.manual_receipt_review?.status==='pending'||!!window.DFErpManualBank?.isHeld?.(payment);}
  function receiptMatcher(customers=state.customers,invoices=state.invoices){
    return DFErpMatching.createMatcher({customers,invoices,aliases:state.aliases,ownCompanyNames:['주식회사 드림포이엔'],ownRepresentativeNames:['하준명'],ownBusinessNumbers:['5298802491'],dueByCustomer:new Map(aggregate().map(g=>[g.c.customer_key,g.due]))});
  }
  function matchCustomer(p){const hit=receiptMatcher().matchPayment(p);return hit.decision==='match'?{key:hit.key,score:1000,reason:hit.reason}:null;}
  async function autoMatch(options={}){
    if(importBusy&&!options.fromImport)throw Error('업로드 처리 중입니다.');
    if(!requireAction('update'))throw Error('업체 매칭 수정 권한이 필요합니다.');
    const actor=options.actor||actorId(),client=dfSupabase;assertActor(actor);
    const suspicious=new Set(duplicateGroups().flat().map(p=>p.unique_key));
    const pending=state.payments.filter(p=>p.status==='pending'&&p.import_meta?.manual_receipt_review?.status!=='pending'&&!manualBankHeld(p)&&!suspicious.has(p.unique_key)&&(!options.keys||options.keys.has(p.unique_key))),updates=[],matcher=receiptMatcher();
    for(const p of pending){const hit=matcher.matchPayment(p);if(hit.decision==='match')updates.push({unique_key:p.unique_key,customer_key:hit.key,expected_updated_at:p.updated_at||null,match_method:'auto:'+hit.method+':'+hit.reason});}
    let matched=0,skipped=0;
    if(updates.length){assertActor(actor);const q=await client.rpc('df_erp_apply_matches_v356',{p_actor:actor,p_updates:updates});if(q.error)throw q.error;assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');if(!q.data||!Number.isInteger(q.data.matched))throw Error('자동매칭 결과를 확인하지 못했습니다.');matched=q.data.matched;skipped=q.data.skipped||0;}
    if(!await load())throw Error('자동매칭 후 최신 자료 조회가 필요합니다.');assertActor(actor);
    if(updates.length){matched=updates.filter(update=>state.payments.some(payment=>payment.unique_key===update.unique_key&&payment.status==='matched'&&payment.matched_customer_key===update.customer_key&&!manualBankHeld(payment))).length;skipped=updates.length-matched;}
    return {matched,skipped,pending:state.payments.filter(p=>p.status==='pending'&&!manualBankHeld(p)&&(!options.keys||options.keys.has(p.unique_key))).length};
  }
  function canManuallySettlePayment(customerKeyValue,paymentKey){
    const settled=DFErpDashboard.settlement(state),payment=settled.paymentByKey.get(paymentKey);
    return !!(payment?.included&&payment.customerKey===customerKeyValue&&payment.unallocated>0&&!payment.row.import_meta?.manual_settlement?.enabled&&settled.invoices.some(x=>x.included&&x.customerKey===customerKeyValue&&x.amount>0&&x.remaining>0));
  }
  const isArchivedBank=p=>p.status==='excluded'&&!p.unique_key.startsWith('PAY:MANUAL:');
  function bankExclusion(row){
    const meta=row.import_meta||{},review=meta.manual_receipt_review,method=String(row.match_method||'');
    if(review?.status==='same'||method==='manual_bank:same')
      return {reason:'기존 직접등록 입금과 같은 거래로 대조한 통장 원본입니다.',manual:review?.manual_key};
    if(review?.status==='pending'||method==='manual_bank:review')
      return {reason:'직접등록 입금과 통장 원본의 대조가 진행 중입니다.'};
    if(meta.duplicate_exclusion||meta.repair_batch||meta.kept_payment||/duplicat|중복/i.test(method))
      return {reason:meta.kept_payment?'중복 정리 기록이 있으며 별도로 보존된 원본이 있습니다.':'중복으로 확인해 제외한 입금입니다.',kept:meta.kept_payment};
    if(row.matched_customer_key||meta.manual_settlement?.enabled===true||meta.manual_bank_link?.bank_key)
      return {reason:'기존 업체 또는 계산서 연결 기록을 먼저 확인해 주세요.'};
    if(meta.sales_classification?.decision==='non_revenue'||method.startsWith('non_revenue:'))
      return {reason:meta.sales_classification?.reason||'매출 외 거래로 분류되었습니다.',restore:true};
    return {reason:'저장된 제외 사유가 없습니다. 실제 통장 원본을 확인해 주세요.',restore:true};
  }
  function bankArchiveIndex(payments){
    const byKey=new Map(),byIdentity=new Map();
    for(const p of payments){
      byKey.set(p.unique_key,p);
      if(p.status==='excluded')continue;
      const key=DFErpImport.base(p),rows=byIdentity.get(key);
      if(rows)rows.push(p);else byIdentity.set(key,[p]);
    }
    return {byKey,byIdentity};
  }
  function archiveReview(p,index){
    const review=bankExclusion(p);
    if(!review.restore)return review;
    const bucket=index.byIdentity.get(DFErpImport.base(p))||[];
    const pending={...p,status:'pending'};
    const others=DFErpTransactions.candidates(p,bucket).filter(row=>DFErpTransactions.groups([pending,row]).length);
    if(others.length){
      return {reason:review.reason+' 같은 거래로 볼 수 있는 입금 원본이 있어 연결 상태를 먼저 확인해 주세요.',others};
    }
    return review;
  }
  function archiveBankRow(p,index){
    const review=archiveReview(p,index),manual=review.manual&&index.byKey.get(review.manual);
    const origin=[p.bank_name,p.source_file,p.description,p.note].filter(Boolean).map(esc).join(' · ');
    const retained=review.kept&&index.byKey.get(review.kept);
    const otherInfo=(retained?[retained]:review.others||[]).map(row=>{
      const name=state.customers.find(c=>c.customer_key===row.matched_customer_key)?.company_name;
      return '<small>'+esc((name||'미연결')+' · '+(row.depositor_name||'입금자 미상')+' · '+(row.source_file||'원본 파일명 미기재'))+'</small>';
    }).join('');
    let action='';
    if(review.restore&&permit('update'))action='<button type="button" class="company-btn secondary" data-restore>입금 확인으로 복원</button>';
    else if(manual?.matched_customer_key&&permit('view'))action='<button type="button" class="company-btn secondary" data-view-manual-source="'+esc(manual.unique_key)+'">연결된 직접입금 확인</button>';
    return '<div class="df-erp-match-row" tabindex="-1" data-payment="'+esc(p.unique_key)+'"><section><b>'+esc(p.depositor_name||'입금자 미상')+'</b><span>'+esc(p.payment_date)+' · '+money(p.amount)+'</span><small>'+origin+'</small><small class="erp-match-reason">'+esc(review.reason)+'</small>'+otherInfo+'</section>'+action+'</div>';
  }
  function focusMatchPayment(modal,key){
    if(!key)return;
    const row=[...modal.querySelectorAll('[data-payment]')].find(item=>item.dataset.payment===key);
    if(!row)return;
    setTimeout(()=>{if(row.isConnected&&!modal.hidden){row.scrollIntoView({block:'center'});(row.querySelector('input,button')||row).focus({preventScroll:true});}},0);
  }
  function matchModal(mode='pending',linkedPaymentKey='',linkWarning='',focusKey=''){
    const archive=mode==='non_revenue',matcher=receiptMatcher(),rows=state.payments.filter(p=>archive?isArchivedBank(p):p.status==='pending'&&!manualBankHeld(p)),pendingCount=state.payments.filter(p=>p.status==='pending'&&!manualBankHeld(p)).length,heldCount=state.payments.filter(manualBankHeld).length,archiveCount=state.payments.filter(isArchivedBank).length;
    const archiveIndex=archive?bankArchiveIndex(state.payments):null;
    const eligible=new Set(state.invoices.filter(i=>i.status==='active').map(i=>i.customer_key)),opts=state.customers.filter(c=>eligible.has(c.customer_key)).map(c=>`<option value="${esc(c.customer_key)}">${esc(c.company_name)} · ${esc(c.representative||'')} · ${esc(c.biz_no||'번호없음')}</option>`).join('');
    const linked=state.payments.find(p=>p.unique_key===linkedPaymentKey),bridge=linked&&canManuallySettlePayment(linked.matched_customer_key,linked.unique_key);
    const actor=actorId(),client=dfSupabase,{modal,close}=openModal('dfErpMatchModal',`<div class="company-modal df-erp-match-modal"><div class="company-modal-head"><div><h2>입금 확인·업체 연결</h2><small>업체 연결 후 입금일까지 발행된 계산서에 자동 반영합니다. 발행 전 입금은 실제 내역을 확인해 수동 입금처리할 수 있습니다.</small></div><button type="button" class="company-modal-close">×</button></div>${linked?`<div class="company-modal-body" role="status"><p>입금의 업체 연결을 저장했습니다.${bridge?' 미반영 금액은 계산서를 선택해 처리할 수 있습니다.':' 수금 반영 내역은 업체 상세에서 확인해주세요.'}</p>${bridge?`<button type="button" class="company-btn primary" data-linked-manual="${esc(linked.unique_key)}" data-linked-customer="${esc(linked.matched_customer_key)}" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">이 입금 수동 입금처리</button>`:''}${linkWarning?`<p>${esc(linkWarning)}</p>`:''}</div>`:linkWarning?`<p role="status">${esc(linkWarning)}</p>`:''}<div class="erp-receipt-tabs">${heldCount?`<button type="button" class="company-btn primary" data-manual-bank-review data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">직접등록 입금·통장 내역 대조 ${heldCount}건</button>`:''}<button type="button" class="company-btn secondary" data-receipt-tab="pending" aria-selected="${!archive}">확인 필요 ${pendingCount}건</button><button type="button" class="company-btn secondary" data-receipt-tab="non_revenue" aria-selected="${archive}">제외·매출 외 보관 ${archiveCount}건</button></div><div class="df-erp-match-list erp-modal-scroll">${rows.map(p=>archive?archiveBankRow(p,archiveIndex):`<div class="df-erp-match-row" data-payment="${esc(p.unique_key)}"><section><b>${esc(p.depositor_name||'입금자 미상')}</b><span>${esc(p.payment_date)} · ${money(p.amount)}</span><small>${esc(p.description||'')}</small><small class="erp-match-reason">${esc(matcher.matchPayment(p).reason)}</small></section><input type="search" placeholder="업체·대표자 검색"><select><option value="">연결할 업체 선택</option>${opts}</select><button type="button" class="company-btn primary" data-force>연결</button><button type="button" class="company-btn secondary" data-exclude>매출 외로 보관</button></div>`).join('')||'<div class="df-doc-empty">해당 내역이 없습니다.</div>'}</div></div>`);
    focusMatchPayment(modal,focusKey);
    modal.onclick=async event=>{
      const source=event.target.closest('[data-view-manual-source]');
      if(source){
        if(!requireAction('view')||actor!==actorId()||client!==dfSupabase)return;
        const manual=state.payments.find(p=>p.unique_key===source.dataset.viewManualSource);
        if(manual?.matched_customer_key)detailModal(manual.matched_customer_key);
        return;
      }
      if(event.target.closest('[data-manual-bank-review]')){if(!requireAction('update'))return;if(!window.DFErpManualBank?.open)return alert('입금 대조 화면을 불러오지 못했습니다. 새로고침 후 다시 확인해주세요.');window.DFErpManualBank.open({openModal,client,actorId,getClient:()=>dfSupabase,requireAction,load,setStatus,onResolved:()=>matchModal(mode),state});return;}
      const bridge=event.target.closest('[data-linked-manual]');if(bridge){manualSettlementModal(bridge.dataset.linkedCustomer,'','',{payment:bridge.dataset.linkedManual});return;}
      const tab=event.target.closest('[data-receipt-tab]');if(tab){matchModal(tab.dataset.receiptTab);return;}
      const row=event.target.closest('.df-erp-match-row'),button=event.target.closest('[data-force],[data-exclude],[data-restore]');if(!row||!button||button.disabled)return;
      const p=rows.find(x=>x.unique_key===row.dataset.payment);if(!p)return;
      const restoring=button.hasAttribute('data-restore');
      if(!requireAction(button.hasAttribute('data-exclude')?'delete':'update'))return;
      try{assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');button.disabled=true;
        let fields;
        if(button.hasAttribute('data-force')){const selected=row.querySelector('select').value;if(!selected){button.disabled=false;return alert('연결할 업체를 선택해주세요.');}fields={matched_customer_key:selected,status:'matched',match_method:'manual',updated_at:new Date().toISOString()};}
        else if(restoring){
          if(!await load())throw Error('최신 통장 원장을 읽지 못했습니다. 잠시 후 다시 조회해 주세요.');
          if(actor!==actorId()||client!==dfSupabase||!button.isConnected||modal.hidden)return;
          const latest=state.payments.find(payment=>payment.unique_key===p.unique_key);
          if(!latest||!isArchivedBank(latest)||latest.updated_at!==p.updated_at||latest.match_method!==p.match_method||
             latest.matched_customer_key!==p.matched_customer_key||latest.depositor_name!==p.depositor_name||
             latest.payment_date!==p.payment_date||Number(latest.amount)!==Number(p.amount)||
             JSON.stringify(latest.import_meta)!==JSON.stringify(p.import_meta)||!archiveReview(latest,bankArchiveIndex(state.payments)).restore){
            matchModal(mode,'','거래 상태가 변경됐습니다. 현재 표시된 원본을 다시 확인해 주세요.',p.unique_key);return;
          }
          if(!confirm(p.payment_date+' · '+money(p.amount)+' · '+(p.depositor_name||'입금자 미상')+'\n실제 통장에서 이 입금이 업체 대금이고 다른 원본과 중복되지 않는 것을 확인했습니까? 확인하면 업체 연결 대기로 복원합니다.')){button.disabled=false;return;}
          if(!requireAction('update')){button.disabled=false;return;}
          fields={status:'pending',matched_customer_key:null,match_method:'manual-review',updated_at:new Date().toISOString()};
        }
        else fields={status:'excluded',matched_customer_key:null,match_method:'non_revenue:manual',import_meta:{...(p.import_meta||{}),sales_classification:{decision:'non_revenue',category:'manual',reason:'사용자가 매출 외 거래로 보관했습니다.'}},updated_at:new Date().toISOString()};
        let query=client.from('erp_payments').update(fields).eq('unique_key',p.unique_key);
        query=p.updated_at==null?query.is('updated_at',null):query.eq('updated_at',p.updated_at);
        if(restoring){
          query=query.eq('status','excluded').is('matched_customer_key',null).eq('amount',p.amount);
          query=p.payment_date==null?query.is('payment_date',null):query.eq('payment_date',p.payment_date);
          if(p.updated_at==null)query=p.depositor_name==null?query.is('depositor_name',null):query.eq('depositor_name',p.depositor_name);
          query=p.match_method==null?query.is('match_method',null):query.eq('match_method',p.match_method);
          for(const marker of ['duplicate_exclusion','repair_batch','kept_payment']){
            query=query.is('import_meta->>'+marker,null);
          }
          for(const [field,property] of [['manual_receipt_review','status'],['manual_settlement','enabled'],['manual_bank_link','bank_key'],['sales_classification','decision']]){
            const path='import_meta->'+field+'->>'+property,value=p.import_meta?.[field]?.[property];
            query=value==null?query.is(path,null):query.eq(path,String(value));
          }
        }
        const q=await query.select('unique_key,status,matched_customer_key,match_method,import_meta,updated_at').single();if(q.error)throw q.error;if(!q.data)throw Error('다른 곳에서 거래가 수정됐습니다. 새로 조회해주세요.');assertActor(actor);if(client!==dfSupabase)return;state.payments=state.payments.map(payment=>payment.unique_key===p.unique_key?{...payment,...q.data}:payment);const linked=button.hasAttribute('data-force')&&q.data.status==='matched'&&q.data.matched_customer_key===fields.matched_customer_key&&!manualBankHeld(q.data);
        let aliasWarning='';
        if(linked){const alias=norm(p.depositor_name||p.description);if(alias){try{const a=await client.from('erp_customer_aliases').upsert({alias_key:alias,alias_name:p.depositor_name||p.description,customer_key:fields.matched_customer_key},{onConflict:'alias_key'});if(a.error)throw a.error;}catch(error){aliasWarning='입금 연결은 저장됐습니다. 다음 자동매칭을 위한 이름 기억은 저장하지 못했습니다: '+(error.message||String(error));}}}
        const refreshed=await load();assertActor(actor);if(client!==dfSupabase||!button.isConnected||modal.hidden)return;
        const latest=refreshed?state.payments.find(payment=>payment.unique_key===p.unique_key):q.data;
        if(restoring){
          const held=latest&&manualBankHeld(latest),ready=latest?.status==='pending'&&!latest.matched_customer_key&&!held;
          const notice=held?'통장 원본을 직접등록 입금과 대조해야 합니다. 대조 목록에서 확인해 주세요.':
            ready?'원본을 연결 대기로 복원했습니다. 통장과 대조한 업체를 선택해 연결해 주세요.':'현재 원본이 연결 대기로 복원되지 않았습니다. 최신 상태를 확인해 주세요.';
          matchModal(ready||held?'pending':mode,'',notice,ready?latest.unique_key:'');
          setStatus(notice+(refreshed?'':' 최신 원장 조회를 위해 새로고침해 주세요.'),!ready||!refreshed);return;
        }
        if(!latest){matchModal(mode,'','거래 상태가 변경됐습니다. 최신 원장을 확인해 주세요.');return;}
        const held=manualBankHeld(latest),linkedNow=button.hasAttribute('data-force')&&latest.status==='matched'&&latest.matched_customer_key===fields.matched_customer_key&&!held,notice=held?'업체 연결을 보류했습니다. 직접등록 입금과 같은 실제 입금인지 통장 내역 대조에서 확인해주세요. 금액은 추가 반영하지 않았습니다.':button.hasAttribute('data-force')&&!linkedNow?'업체 연결이 완료되지 않았습니다. 최신 입금내역을 확인해주세요.':aliasWarning;matchModal(mode,linkedNow?p.unique_key:'',notice);setStatus((held||button.hasAttribute('data-force')&&!linkedNow?notice:'입금 연결·보관 상태를 저장했습니다.'+(aliasWarning?' '+aliasWarning:''))+(!refreshed?' 최신 원장 조회를 위해 새로고침해주세요.':''),!!aliasWarning||!refreshed);
      }catch(error){if(actor===actorId()){button.disabled=false;alert(error.message||String(error));}}
    };
    modal.querySelectorAll('.df-erp-match-row').forEach(row=>{const input=row.querySelector('input'),select=row.querySelector('select');if(!input||!select)return;const original=[...select.options].map(o=>({v:o.value,t:o.textContent}));input.oninput=()=>{const query=DFErpMatching.norm(input.value),value=select.value;select.innerHTML='';original.filter(o=>!query||DFErpMatching.norm(o.t).includes(query)).forEach(o=>select.add(new Option(o.t,o.v)));if([...select.options].some(o=>o.value===value))select.value=value;};});
    window.DFMenuPermissions?.apply?.(modal);
  }
  function customerOptions(selected=''){return state.customers.slice().sort((a,b)=>a.company_name.localeCompare(b.company_name,'ko')).map(c=>`<option value="${esc(c.customer_key)}" ${c.customer_key===selected?'selected':''}>${esc(c.company_name)} · ${esc(c.biz_no||'번호없음')}</option>`).join('')}
  function addItemModal(){
    if(!requireAction('create'))return;
    const actor=actorId(),client=dfSupabase,today=new Date().toISOString().slice(0,10),{modal,close}=openModal('dfErpEntryModal',`<div class="company-modal df-erp-entry-modal"><div class="company-modal-head"><div><h2>ERP 항목 직접 추가</h2><small>입금은 통장에서 확인한 실제 내역을 등록하고 선택 계산서에 반영합니다.</small></div><button class="company-modal-close">×</button></div><form class="df-erp-entry-form"><label>항목 종류<select name="kind"><option value="invoice">세금계산서</option><option value="payment">입금내역</option></select></label><label>업체<select name="customer" required><option value="">업체 선택</option>${customerOptions()}</select></label><label class="invoice-only">일자<input name="date" type="date" value="${today}" required></label><label class="invoice-only">금액<input name="amount" type="number" min="0" step="1" required placeholder="금액"></label><label class="invoice-only">승인번호<input name="approval" placeholder="없으면 자동 생성"></label><p class="wide payment-only">입금은 다음 화면에서 미수 계산서를 선택하고, 실제 입금일·입금자명·금액을 확인해 등록합니다. ERP 작성·수정 권한이 모두 필요합니다.</p><label class="wide">비고<textarea name="note" rows="3" placeholder="특이사항을 입력하세요."></textarea></label><div class="wide"><button class="company-btn primary" type="submit" data-df-menu-module="billing" data-df-menu-action="create" data-df-menu-legacy="true">저장</button></div></form></div>`),form=modal.querySelector('form'),kind=form.elements.kind;
    const toggle=()=>{const payment=kind.value==='payment';form.querySelectorAll('.payment-only').forEach(x=>{x.hidden=!payment;x.style.display=payment?'block':'none';});form.querySelectorAll('.invoice-only').forEach(x=>{x.hidden=payment;x.style.display=payment?'none':'grid';x.querySelectorAll('input').forEach(input=>input.disabled=payment);});form.querySelector('[type="submit"]').textContent=payment?'실제 입금 등록창 열기':'저장';};kind.onchange=toggle;toggle();
    let saving=false;modal._erpRequestClose=()=>{if(!saving)close();};
    form.onsubmit=async e=>{
      e.preventDefault();if(saving||!requireAction('create'))return;if(actor!==actorId()||client!==dfSupabase)return alert('로그인 연결이 바뀌었습니다. 다시 열어주세요.');
      const entryKind=kind.value,ck=form.elements.customer.value,note=form.elements.note.value.trim();if(!ck)return alert('업체를 선택해주세요.');
      if(entryKind==='payment'){if(!requireAction('update'))return;close();await manualSettlementModal(ck,'','',{mode:'direct',reason:note});return;}
      const date=form.elements.date.value,sum=amount(form.elements.amount.value);if(!date||sum<=0)return alert('업체·일자·금액을 확인해주세요.');
      const stamp=Date.now(),controls=[...form.querySelectorAll('input,select,textarea,button')],disabled=controls.map(x=>x.disabled);let saved=false;
      try{
        saving=true;controls.forEach(x=>x.disabled=true);const approval=form.elements.approval.value.trim()||`직접-${stamp}`,q=await client.from('erp_invoices').insert({unique_key:keySafe('INV:MANUAL:'+approval+':'+stamp),customer_key:ck,issue_date:date,approval_no:approval,total_amount:sum,supply_amount:sum,tax_amount:0,item_name:'직접 입력',source_file:'직접 입력',status:'active',note});if(q.error)throw q.error;saved=true;if(actor!==actorId()||client!==dfSupabase)return;
        close();const refreshed=await load();if(actor!==actorId()||client!==dfSupabase)return;setStatus('항목을 추가했습니다.'+(refreshed?' 전체 금액을 다시 계산했습니다.':' 최신 원장 조회를 위해 새로고침해주세요.'),!refreshed);
      }catch(error){if(actor===actorId()&&client===dfSupabase)alert((saved?'항목은 저장됐습니다. 최신 자료를 다시 조회해주세요. ':'저장 실패: ')+(error.message||String(error)));}
      finally{saving=false;if(actor===actorId()&&client===dfSupabase)controls.forEach((x,i)=>x.disabled=disabled[i]);}
    };
  }
  function rematchPayment(paymentKey){
    if(!requireAction('update'))return;
    const p=state.payments.find(x=>x.unique_key===paymentKey);if(!p)return;
    const actor=actorId(),client=dfSupabase,old=state.customers.find(c=>c.customer_key===p.matched_customer_key),{modal,close}=openModal('dfErpRematchModal',`<div class="company-modal df-erp-entry-modal"><div class="company-modal-head"><div><h2>입금 매칭 수정</h2><small>입금의 연결 업체를 변경합니다. 수금은 계산서 발행일 기준으로 다시 계산하며, 발행 전 입금은 별도 확인 후 수동 입금처리할 수 있습니다.</small></div><button class="company-modal-close">×</button></div><form class="df-erp-entry-form"><div class="wide"><b>${esc(p.depositor_name||'입금자 미상')}</b><p>${esc(p.payment_date||'-')} · ${money(p.amount)} · 현재 연결: ${esc(old?.company_name||'없음')}</p></div><label class="wide">업체 검색<input name="search" type="search" placeholder="업체명·대표자·사업자번호 검색"></label><label class="wide">새 연결 업체<select name="customer" required><option value="">업체 선택</option>${customerOptions(p.matched_customer_key)}</select></label><label class="wide">비고<textarea name="note" rows="3">${esc(p.note||'')}</textarea></label><div class="wide"><button class="company-btn primary" type="submit" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">매칭 수정 저장</button></div></form></div>`),form=modal.querySelector('form'),select=form.elements.customer,original=[...select.options].map(o=>({v:o.value,t:o.textContent,selected:o.selected}));
    form.elements.search.oninput=()=>{const q=norm(form.elements.search.value),oldValue=select.value;select.innerHTML='';original.filter(o=>!q||norm(o.t).includes(q)).forEach(o=>select.add(new Option(o.t,o.v,false,o.v===oldValue)));};
    let saving=false;
    form.onsubmit=async e=>{
      e.preventDefault();if(saving||!requireAction('update'))return;if(!select.value)return alert('새로 연결할 업체를 선택해주세요.');
      const customerKeyValue=select.value,button=form.querySelector('[type="submit"]');let saved=false;
      try{
        assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');saving=true;button.disabled=true;
        const q=await client.from('erp_payments').update({matched_customer_key:customerKeyValue,status:'matched',match_method:'manual-correction',note:form.elements.note.value.trim(),updated_at:new Date().toISOString()}).eq('unique_key',p.unique_key).select('unique_key,status,matched_customer_key,import_meta,updated_at,note').single();if(q.error)throw q.error;saved=true;assertActor(actor);if(client!==dfSupabase)return;if(!q.data)throw Error('저장된 입금 상태를 확인하지 못했습니다.');state.payments=state.payments.map(payment=>payment.unique_key===p.unique_key?{...payment,...q.data}:payment);const linked=q.data.status==='matched'&&q.data.matched_customer_key===customerKeyValue&&!manualBankHeld(q.data);
        const aliasName=String(p.depositor_name||'').trim(),aliasKey=norm(aliasName);let aliasWarning='';
        if(linked&&aliasKey){try{const a=await client.from('erp_customer_aliases').upsert({alias_key:aliasKey,alias_name:aliasName,customer_key:customerKeyValue},{onConflict:'alias_key'});if(a.error)throw a.error;}catch(error){aliasWarning='입금 연결은 저장됐습니다. 다음 자동매칭을 위한 이름 기억은 저장하지 못했습니다: '+(error.message||String(error));}}
        const refreshed=await load();assertActor(actor);if(client!==dfSupabase)return;const latest=state.payments.find(payment=>payment.unique_key===p.unique_key)||q.data,held=manualBankHeld(latest),linkedNow=latest.status==='matched'&&latest.matched_customer_key===customerKeyValue&&!held;close();if(!linkedNow){const notice=held?'업체 연결 변경을 보류했습니다. 직접등록 입금과 같은 실제 입금인지 통장 내역 대조에서 확인해주세요. 금액은 추가 반영하지 않았습니다.':'업체 연결 변경이 완료되지 않았습니다. 최신 입금내역을 확인해주세요.';matchModal('pending','',notice);setStatus(notice+(!refreshed?' 최신 원장 조회를 위해 새로고침해주세요.':''),!refreshed);}else{detailModal(customerKeyValue);setStatus(`${old?.company_name||'기존 업체'} → ${state.customers.find(c=>c.customer_key===customerKeyValue)?.company_name||'새 업체'}로 입금 연결을 수정했습니다.`+(aliasWarning?' '+aliasWarning:'')+(!refreshed?' 최신 원장 조회를 위해 새로고침해주세요.':''),!!aliasWarning||!refreshed);}
      }catch(error){if(actor===actorId()&&client===dfSupabase)alert((saved?'서버의 입금 처리 결과를 최신 자료에서 다시 확인해주세요. ':'매칭 수정 실패: ')+(error.message||String(error)));}
      finally{saving=false;button.disabled=false;}
    };
  }
  const manualStamp=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(d);};
  function manualHistory(row){
    const history=row.import_meta?.manual_settlement_history;
    if(!Array.isArray(history)||!history.length)return '';
    return `<details class="erp-manual-history"><summary>수동처리 이력 ${history.length}건</summary>${history.slice().reverse().map(x=>`<p>${x.enabled?'수동 입금처리':'수동처리 취소'} · ${esc(manualStamp(x.at))} · ${money(x.amount)}<br>${esc(x.reason||'')}</p>`).join('')}</details>`;
  }
  function manualBankEvidence(row){
    const link=row.import_meta?.manual_bank_link,key=String(link?.bank_key||'').trim();if(!key)return '';
    const bank=state.payments.find(payment=>payment.unique_key===key),details=bank?`${esc(bank.payment_date||'-')} · ${money(bank.amount)} · ${esc(bank.depositor_name||'입금자 미상')}<br>원본 파일 ${esc(bank.source_file||'파일명 미등록')}`:`연결 원본 ${esc(key)}`;
    return `<details class="erp-txn-more" data-manual-bank-evidence><summary>통장 원본 연결 확인</summary><small>${details}</small><small>확인 ${esc(manualStamp(link.at)||'일시 미등록')}<br>${esc(link.reason||'')}</small>${bank?.updated_at&&permit('update')?'<label>다시 확인하는 사유<input type="text" data-bank-reopen-reason maxlength="1000" placeholder="두 글자 이상 입력해주세요."></label><button type="button" class="company-btn secondary" data-bank-reopen data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">통장 대조 다시 확인</button><small role="status" data-bank-reopen-status></small>':''}</details>`;
  }
  const manualCreateRpc='df_erp_create_manual_receipt_v367',manualSaveRpc='df_erp_save_manual_settlement';
  const pendingManualRequests=new Map(),manualWrites=new Map();
  // The diagnostic export only needs the most recent request in this signed-in tab.
  const receiptTraceKey='df-erp-last-manual-diagnostic-v1';
  const receiptRequestId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  let receiptTrace;
  function lastReceiptTrace(){
    if(receiptTrace===undefined){
      try{receiptTrace=JSON.parse(sessionStorage.getItem(receiptTraceKey));}catch{receiptTrace=null;}
    }
    return receiptTrace;
  }
  function recordReceiptStage(client,actor,request,stage,started,result){
    if(!actor||actor!==actorId()||client!==dfSupabase||!client?.supabaseUrl)return;
    const requestId=request.payload.p_request_id;
    if(!receiptRequestId.test(requestId))return;
    const scope=JSON.stringify([client.supabaseUrl,actor]),now=Date.now(),previous=lastReceiptTrace();
    const same=previous?.scope===scope&&previous.requestId===requestId;
    if(!same&&stage!=='write'&&(stage!=='verify'||previous?.scope===scope))return;
    // Rechecking the ledger must not evict the last write response or its error code.
    const steps=same&&stage!=='write'&&Array.isArray(previous.steps)?previous.steps.filter(s=>s?.stage!==stage).slice(-4):[];
    steps.push({stage,at:new Date(now).toISOString(),ms:Math.max(0,now-started),result});
    receiptTrace={scope,requestId,steps};
    try{sessionStorage.setItem(receiptTraceKey,JSON.stringify(receiptTrace));}catch{/* In-memory diagnostics still work in this tab. */}
  }
  window.dfErpManualDiagnosticStatus=()=>{
    const actor=actorId(),client=typeof dfSupabase!=='undefined'?dfSupabase:null;
    if(!actor||!client?.supabaseUrl)return null;
    const trace=lastReceiptTrace();
    if(trace?.scope!==JSON.stringify([client.supabaseUrl,actor])||!receiptRequestId.test(trace.requestId)||!Array.isArray(trace.steps))return null;
    const steps=trace.steps.slice(-5).filter(s=>['write','reply','verify','ledger','confirmed'].includes(s?.stage)&&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s.at)&&Number.isFinite(s.ms)&&
      /^(?:started|retry|ok|current|changed|missing|NETWORK|DF_TIMEOUT|HTTP [1-5]\d\d|[0-9A-Z]{5}|PGRST\d{3})$/.test(s.result))
      .map(({stage,at,ms,result})=>({stage,at,ms,result}));
    return steps.length?{requestId:trace.requestId,steps}:null;
  };
  const manualCheckpointKey=(client,actor,customer)=>'df-erp-manual-v479:'+JSON.stringify([client.supabaseUrl||'',actor,customer]);
  function readManualCheckpoints(key,customer){
    if(pendingManualRequests.has(key))return pendingManualRequests.get(key);
    let stored;
    try{stored=JSON.parse(sessionStorage.getItem(key));}catch{return [];}
    // Beta479/480 stored a single outstanding request per customer.
    const entries=Array.isArray(stored)?stored:[stored];
    return entries.filter(r=>[manualCreateRpc,manualSaveRpc].includes(r?.rpc)&&r.payload?.p_customer_key===customer&&r.payload.p_request_id);
  }
  const manualWriteKey=(key,request)=>key+':'+request.payload.p_request_id;
  function manualReceiptSource(request){
    const p=request.payload;
    const bank=p.p_payment_key?state.payments.find(row=>row.unique_key===p.p_payment_key):null;
    return {day:p.p_payment_date||request.paymentDay||bank?.payment_date||'',amount:request.sourceAmount??bank?.amount??p.p_amount};
  }
  function manualRequestDates(request){
    const p=request.payload,invoiceKey=p.p_invoice_key||request.targetInvoice||request.invoiceKey;
    const invoiceDay=request.invoiceDay||state.invoices.find(row=>row.unique_key===invoiceKey)?.issue_date;
    return '계산서 발행일 '+(invoiceDay||'확인 필요')+' · 실제 입금일 '+(manualReceiptSource(request).day||'확인 필요');
  }
  function sameManualSource(a,b){
    if(a.rpc===manualSaveRpc&&b.rpc===manualSaveRpc)return a.payload.p_payment_key===b.payload.p_payment_key;
    const left=manualReceiptSource(a),right=manualReceiptSource(b);
    return !!left.day&&left.day===right.day&&Number(left.amount)===Number(right.amount);
  }
  function renderManualCheckpoints(key,customer){
    const list=el('dfErpDetailModal')?.querySelector('[data-manual-checkpoints]');
    if(list?.dataset.manualCheckpoints!==key)return;
    list.replaceChildren();
    for(const entry of readManualCheckpoints(key,customer)){
      const button=document.createElement('button');
      button.type='button';button.className='company-btn secondary';button.dataset.manualCheckpoint=key;
      button.textContent='저장 결과 확인 · '+manualRequestDates(entry)+' · '+money(manualReceiptSource(entry).amount);
      button.onclick=()=>manualSettlementModal(customer,'','',null,null,{requestId:entry.payload.p_request_id});
      list.appendChild(button);
    }
  }
  function manualCheckpoint(key,request,remove=false){
    const customer=request.payload.p_customer_key,id=request.payload.p_request_id;
    const entries=readManualCheckpoints(key,customer).filter(r=>r.payload.p_request_id!==id);
    if(remove)manualWrites.delete(manualWriteKey(key,request));else entries.push(request);
    pendingManualRequests.set(key,entries);
    try{if(entries.length)sessionStorage.setItem(key,JSON.stringify(entries));else sessionStorage.removeItem(key);}catch{/* Keep current tab recoverable in memory. */}
    renderManualCheckpoints(key,customer);
  }
  async function manualResponse(query,readOnly,timeoutMs=readOnly?15000:75000){
    const controller=new AbortController();let timer;
    try{
      const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{
        reject(Object.assign(Error('서버 응답 시간이 초과됐습니다.'),{code:'DF_TIMEOUT'}));controller.abort();
      },timeoutMs);});
      const result=await Promise.race([query.abortSignal?query.abortSignal(controller.signal):query,deadline]);
      if(result.error)throw Object.assign(new Error(result.error.message||'서버 응답을 확인하지 못했습니다.'),{code:result.error.code,httpStatus:result.status});
      return result.data;
    }finally{clearTimeout(timer);}
  }
  const manualRpc=(client,name,values)=>manualResponse(client.rpc(name,values),name==='df_erp_manual_settlement_context');
  function startManualWrite(key,client,request,retry){
    const previous=manualWrites.get(key);
    if(previous&&!previous.done)return previous;
    const write={id:request.payload.p_request_id,started:Date.now(),retry,done:false,data:null,error:null};
    const actor=actorId();
    manualWrites.set(key,write);
    recordReceiptStage(client,actor,request,'write',write.started,retry?'retry':'started');
    write.complete=(async()=>{
      try{write.data=await manualRpc(client,request.rpc,request.payload);}
      catch(error){write.error=error;}
      finally{
        write.done=true;
        recordReceiptStage(client,actor,request,'reply',write.started,write.error?manualErrorCode(write.error):'ok');
      }
    })();
    return write;
  }
  function manualErrorCode(error){
    const code=String(error?.code||'');
    if(/^(?:[0-9A-Z]{5}|PGRST\d{3}|DF_TIMEOUT)$/.test(code))return code;
    if(/서버 응답이 지연되어|시간.*초과|timed? ?out/i.test(error?.message||''))return 'DF_TIMEOUT';
    if(error?.httpStatus>=100)return 'HTTP '+error.httpStatus;
    return 'NETWORK';
  }
  function manualLockError(error){
    return /^(55P03|40P01)$/.test(error?.code)||error?.code==='40001'&&/저장이 진행 중|could not serialize|lock/i.test(error.message);
  }
  const duplicateReceiptError=error=>/ERP_MANUAL_RECEIPT_DUPLICATE|ERP_MANUAL_BANK_EXISTS/.test(error?.message||'');
  function receiptCandidates(rows,customer,payer){
    const normalize=window.DFErpTransactions?.canonical||(s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s/g,''));
    const name=normalize(payer);
    return rows.filter(row=>{
      const sameCompany=row.matched_customer_key===customer;
      const otherName=normalize(row.depositor_name);
      const separate=row.status==='matched'&&row.matched_customer_key?.trim()&&!sameCompany&&name&&otherName&&otherName!==name;
      return (!row.unique_key.startsWith('PAY:MANUAL:')&&!separate)||sameCompany||(name&&name===otherName);
    });
  }
  function bindReceiptCandidates({form,client,actor,customer,context,candidates,hasInvoice,canView,canAct,choose}){
    const panel=form.querySelector('[data-receipt-candidates]'),date=form.elements.paymentDate,amount=form.elements.amount,payer=form.elements.depositorName;
    let result=null,version=0,displayedInputs;
    const inputKey=()=>JSON.stringify([date.value,amount.value.replaceAll(',',''),payer.value,amount.validity.customError]);
    const criteria=()=>({day:date.value,won:Number(amount.value.replaceAll(',',''))});
    const localRows=(day,won)=>{
      const byKey=new Map();
      if(loadedActor===actor&&loadedClient===client){
        for(const row of state.payments){
          if(row.status==='matched'&&row.matched_customer_key===customer)continue;
          if(row.payment_date===day&&Number(row.amount)===won)byKey.set(row.unique_key,row);
        }
      }
      for(const row of context.payments)if(row.payment_date===day&&Number(row.amount)===won)byKey.set(row.unique_key,row);
      return [...byKey.values()];
    };
    function render(){
      displayedInputs=inputKey();
      panel.replaceChildren();panel.hidden=true;
      const {day,won}=criteria();
      if(!canView()||!day||!Number.isSafeInteger(won)||won<=0||amount.validity.customError)return;
      const last=result?.day===day&&result?.won===won?result:null;
      const rows=receiptCandidates(last?.rows||localRows(day,won),customer,payer.value);
      if(!rows.length&&!last)return;
      panel.hidden=false;
      const title=document.createElement('strong');
      title.textContent=rows.length?'같은 날짜·금액의 기존 입금 후보 '+rows.length+'건':'같은 날짜·금액의 입금 확인';
      panel.append(title);
      if(last?.message||(!rows.length&&last?.rows)){
        const message=document.createElement('p');message.textContent=last.message||'현재 조회 가능한 원장에서 이 입력값과 일치하는 후보를 찾지 못했습니다.';panel.append(message);
      }
      for(const row of rows){
        const entry=document.createElement('div');
        entry.style.cssText='padding:8px 0;border-top:1px solid #dbe4e7';
        const kind=row.unique_key.startsWith('PAY:MANUAL:')?'직접등록':'통장 원본',held=manualBankHeld(row);
        const status=held?'수기입금 대조 대기':({matched:'연결됨',pending:'연결 대기',excluded:'제외됨'}[row.status]||'상태 확인 필요');
        const knownCompany=loadedActor===actor&&loadedClient===client?state.customers.find(c=>c.customer_key===row.matched_customer_key):null;
        const companyName=knownCompany?.company_name||row.matched_customer_key||'미연결';
        const line=document.createElement('div');line.textContent=kind+' · '+day+' · '+money(won)+' · '+(row.depositor_name||'입금자 미상');
        const note=document.createElement('small');note.textContent=status+' · 업체 '+companyName;
        const flag=row.import_meta?.manual_settlement,eligible=candidates.find(p=>p.key===row.unique_key);
        if(flag?.enabled===true){
          const invoice=context.invoices.find(i=>i.unique_key===flag.invoice_key);
          note.textContent+=' · 계산서 수동 지정'+(invoice?.issue_date?' ('+invoice.issue_date+')':'');
        }else if(held)note.textContent+=' · 입금 확인·업체 연결의 수기입금 대조에서 확인하세요.';
        else if(row.status==='matched'&&row.matched_customer_key!==customer)note.textContent+=' · 해당 업체의 입금 내역에서 확인하세요.';
        else if(row.status==='matched'&&!eligible)note.textContent+=' · 업체 상세에서 계산서별 반영 내역을 확인하세요.';
        else if(isArchivedBank(row))note.textContent+=' · '+bankExclusion(row).reason;
        entry.append(line,note);
        if(eligible&&hasInvoice()&&row.status==='matched'&&row.matched_customer_key===customer&&!held&&!flag?.enabled){
          const button=document.createElement('button');
          button.type='button';button.className='company-btn secondary';button.dataset.useReceipt=row.unique_key;
          button.textContent='기존 입금 선택 · 미반영 '+money(eligible.unallocated);
          button.onclick=()=>{if(canAct()&&requireAction('update'))choose(row.unique_key);};
          entry.append(document.createElement('br'),button);
        }else if(isArchivedBank(row)){
          const button=document.createElement('button');
          button.type='button';button.className='company-btn secondary';button.dataset.viewExclusion=row.unique_key;button.textContent='제외 사유·원본 확인';
          button.onclick=async()=>{
            if(!canAct())return;
            button.disabled=true;
            const ok=await load();
            if(!canAct()||!button.isConnected)return;
            button.disabled=false;
            if(!ok){note.textContent='최신 원장을 조회하지 못했습니다. 잠시 후 다시 확인해 주세요.';return;}
            const bank=state.payments.find(p=>p.unique_key===row.unique_key);
            if(!bank||!isArchivedBank(bank)){note.textContent='원본 상태가 바뀌었습니다. 최신 입금 내역을 다시 확인해 주세요.';return;}
            matchModal('non_revenue','','',row.unique_key);
          };
          entry.append(document.createElement('br'),button);
        }else if(row.status==='pending'&&!held){
          const button=document.createElement('button');
          button.type='button';button.className='company-btn secondary';button.textContent='업체 연결 화면에서 확인';
          button.onclick=async()=>{
            if(!canAct()||!requireAction('update'))return;
            button.disabled=true;
            const known=loadedActor===actor&&loadedClient===client&&state.payments.some(p=>p.unique_key===row.unique_key&&p.status==='pending'&&!manualBankHeld(p));
            const latest=known||await load();
            if(!canAct()||!button.isConnected)return;
            button.disabled=false;
            if(!latest){note.textContent='최신 원장을 읽지 못했습니다. 잠시 후 다시 확인해 주세요.';return;}
            const bank=state.payments.find(p=>p.unique_key===row.unique_key);
            if(!bank||bank.status!=='pending'||manualBankHeld(bank)){note.textContent='입금 상태가 바뀌었습니다. 최신 입금 내역을 확인해 주세요.';return;}
            matchModal('pending');
            const item=[...el('dfErpMatchModal').querySelectorAll('[data-payment]')].find(item=>item.dataset.payment===row.unique_key);
            setTimeout(()=>{if(item?.isConnected&&!el('dfErpMatchModal').hidden){item.scrollIntoView({block:'center'});item.querySelector('input')?.focus({preventScroll:true});}},0);
          };
          entry.append(document.createElement('br'),button);
        }
        panel.append(entry);
      }
    }
    async function refresh(day,won){
      const turn=++version;
      result={day,won,message:'서버에서 같은 날짜·금액의 입금 내역을 조회하고 있습니다.'};render();
      const rows=[];
      try{
        for(let offset=0;;){
          if(!canView()||version!==turn)return;
          const query=client.from('erp_payments').select('unique_key,payment_date,amount,depositor_name,status,matched_customer_key,match_method,import_meta,updated_at,bank_name,description,source_file,note')
            .eq('payment_date',day).eq('amount',won).order('unique_key').range(offset,offset+999);
          const page=await manualResponse(query,true);
          if(!Array.isArray(page))throw Error('조회 결과를 확인할 수 없습니다.');
          if(!page.length)break;
          rows.push(...page);offset+=page.length;
        }
        if(!canView()||version!==turn)return;
        result={day,won,rows:rows.filter(row=>row.payment_date===day&&Number(row.amount)===won)};
      }catch{
        if(!canView()||version!==turn)return;
        result={day,won,message:'최신 후보 조회에 실패했습니다. ERP 원장을 새로고침한 뒤 확인해 주세요.'};
      }
      render();
    }
    // A repeated change on blur must leave the button under the pointer intact.
    const inputsChanged=()=>{if(displayedInputs!==inputKey())render();};
    [date,payer,amount].forEach(input=>['input','change'].forEach(event=>input.addEventListener(event,inputsChanged)));
    // A committed bank original already linked to this customer, or still
    // unassigned and pending/excluded, always blocks a second direct entry.
    function definiteBank(row){
      return !!row?.unique_key&&!row.unique_key.startsWith('PAY:MANUAL:')&&
        (row.matched_customer_key===customer||(!row.matched_customer_key&&['pending','excluded'].includes(row.status)));
    }
    function displayedRows(day,won){
      return result?.day===day&&result.won===won&&Array.isArray(result.rows)?result.rows:localRows(day,won);
    }
    function knownBank(day,won){
      return canView()?displayedRows(day,won).find(definiteBank)?.unique_key:null;
    }
    async function confirmBank(key,day,won){
      const turn=++version;
      try{
        const query=client.from('erp_payments').select('unique_key,payment_date,amount,depositor_name,status,matched_customer_key,import_meta,updated_at,match_method,note,source_file,bank_name,description')
          .eq('unique_key',key).eq('payment_date',day).eq('amount',won).maybeSingle();
        const row=await manualResponse(query,true,2000);
        if(!canView()||turn!==version)return false;
        const matches=row?.unique_key===key&&row.payment_date===day&&Number(row.amount)===won;
        const rows=displayedRows(day,won).filter(p=>p.unique_key!==key);
        if(matches)rows.push(row);
        result={day,won,rows};
        render();
        return matches&&definiteBank(row);
      }catch{
        // The transaction will still perform its original authoritative check.
        return false;
      }
    }
    return {render,refresh,knownBank,confirmBank};
  }
  function manualDiagnostic(error,rpc){
    const code=manualErrorCode(error),raw=error?.message||'';
    let message;
    if(manualLockError(error))message='다른 거래가 입금 원장을 사용 중이어서 이번 저장 요청이 중단됐습니다.';
    else if(code==='57014')message='데이터베이스가 처리 중인 요청을 취소했습니다.';
    else if(code==='42501'||code==='HTTP 403')message='이 계정에 필요한 ERP 권한이 없습니다.';
    else if(code==='PGRST301'||code==='HTTP 401')message='로그인 세션을 다시 확인해주세요.';
    else if(code==='PGRST202')message=rpc===manualCreateRpc?'실제 입금 등록 함수가 없습니다. 89번 SQL 적용 상태를 확인해주세요.':'수동 입금처리 함수가 없습니다. 83번 SQL 적용 상태를 확인해주세요.';
    else if(duplicateReceiptError(error))message='같은 날짜와 금액의 입금이 원장에 있습니다. 기존 입금내역에서 업체 연결을 확인해주세요.';
    else if(code==='40001')message='계산서·입금 내역이 변경돼 서버가 저장을 중단했습니다. 최신 내역에서 금액을 확인해주세요.';
    else if(code==='DF_TIMEOUT'||/지연|timed? ?out/i.test(raw))message='제한 시간 안에 서버의 처리 결과를 받지 못했습니다.';
    else if(code==='NETWORK'||code.startsWith('08'))message='서버 연결이 끊겨 처리 결과를 받지 못했습니다.';
    else if(code==='P0001'&&/^(실제 입금|수동 처리|같은 업체|입금을 등록할|통장의 실제|원 단위|계산서의|이미 연결|[0-9]+번 )/.test(raw)&&/^[가-힣A-Za-z0-9· ,.…\-]{1,200}$/.test(raw))message=raw;
    else message='서버가 요청 오류를 반환했습니다.';
    return message+' ('+code+')';
  }
  function manualSaveProof(payment,request,actor){
    const p=request.payload,direct=request.rpc===manualCreateRpc;
    if(payment?.unique_key!==(direct?'PAY:MANUAL:367:'+p.p_request_id:p.p_payment_key))return '';
    const meta=payment.import_meta||{};
    if(direct){
      const receipt=meta.manual_receipt,original=receipt?.request_payload;
      if(receipt?.request_id!==p.p_request_id||receipt.actor!==actor||original?.customer_key!==p.p_customer_key||
        original.invoice_key!==p.p_invoice_key||Number(original.amount)!==p.p_amount||original.payment_date!==p.p_payment_date||
        original.depositor_name!==p.p_depositor_name||original.reason!==p.p_reason||original.confirmed!==true)return '';
    }
    const matches=mark=>mark?.request_id===p.p_request_id&&mark.actor===actor&&mark.customer_key===p.p_customer_key&&
      mark.enabled===(direct||p.p_enabled)&&mark.reason===p.p_reason&&(!mark.enabled||(mark.invoice_key===p.p_invoice_key&&Number(mark.amount)===p.p_amount));
    if(matches(meta.manual_settlement)&&payment.matched_customer_key===p.p_customer_key&&payment.status==='matched'&&
      (!direct||(Number(payment.amount)===p.p_amount&&payment.payment_date===p.p_payment_date&&payment.depositor_name===p.p_depositor_name)))return 'current';
    return Array.isArray(meta.manual_settlement_history)&&meta.manual_settlement_history.some(matches)?'changed':'';
  }
  async function manualSettlementModal(customerKeyValue,invoiceKeyValue='',cancelPaymentKey='',draft=null,latestContext=null,options={}){
    if(!requireAction('update'))return;
    const actor=actorId(),client=dfSupabase,cancel=!!cancelPaymentKey,chooseInvoice=!cancel&&!invoiceKeyValue,token={};
    const {modal,close}=openModal('dfErpManualSettlementModal',`<div class="company-modal df-erp-entry-modal"><div class="company-modal-head"><div><h2>${cancel?'수동 입금처리 취소':'수동 입금처리'}</h2><small>최신 계산서·입금 내역을 확인하고 있습니다.</small></div><button type="button" class="company-modal-close">×</button></div><div class="company-modal-body" role="status">불러오는 중…</div></div>`);
    modal._erpManualToken=token;let saving=false;
    modal._erpRequestClose=()=>{if(!saving)close();};
    const current=()=>actor===actorId()&&client===dfSupabase&&modal._erpManualToken===token&&!modal.hidden;
    const errorMessage=(error,rpc='')=>error?.code==='PGRST202'?(rpc==='df_erp_create_manual_receipt_v367'?'실제 입금 등록 기능이 아직 준비되지 않았습니다. 89번 SQL 전체 적용 후 다시 열어주세요.':'수동처리 저장 기능이 아직 준비되지 않았습니다. 83번 SQL 전체 적용 후 다시 열어주세요.'):(error?.message||String(error)).replaceAll('목표 금액','처리 금액');
    const checkpointKey=manualCheckpointKey(client,actor,customerKeyValue);
    const validContext=data=>data?.customer_key===customerKeyValue&&typeof data.snapshot==='string'&&Array.isArray(data.invoices)&&Array.isArray(data.payments);
    const readContext=async()=>{
      const data=await manualRpc(client,'df_erp_manual_settlement_context',{p_customer_key:customerKeyValue});
      if(!validContext(data))throw Error('최신 거래 내역을 확인하지 못했습니다.');
      return data;
    };
    const finish=(saved,request,proof,context)=>{
      if(!current())return;
      recordReceiptStage(client,actor,request,'confirmed',Date.now(),proof);
      manualCheckpoint(checkpointKey,request,true);
      const scoped=validContext(context),payments=scoped?context.payments:[saved];
      const retained=state.payments.filter(row=>!scoped||row.status!=='matched'||row.matched_customer_key!==customerKeyValue);
      const currentPayments=new Map(retained.map(row=>[row.unique_key,row]));
      payments.forEach(row=>currentPayments.set(row.unique_key,row));
      if(saved)currentPayments.set(saved.unique_key,saved);
      state.payments=[...currentPayments.values()];
      if(scoped)state.invoices=state.invoices.filter(row=>row.customer_key!==customerKeyValue).concat(context.invoices);
      if(loadedActor===actor)++loadEpoch;
      else void load();
      close();
      try{render();detailModal(customerKeyValue);}catch{setStatus('입금 처리 이력을 확인했습니다. 최신 원장 화면은 새로고침해주세요.',true);return;}
      const message=proof==='changed'?'이 요청은 저장된 뒤 다른 처리로 변경되었습니다. 현재 입금 내역을 확인해주세요.':
        request.rpc===manualCreateRpc?'실제 입금을 등록하고 선택 계산서에 반영했습니다.':
        request.payload.p_enabled?'확인한 입금을 수동 반영했습니다.':'수동 입금처리를 취소했습니다.';
      setStatus(message,proof==='changed');
    };
    const rejected=error=>[401,403].includes(error?.httpStatus)||/^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error?.code||'')&&!/^(08|40003$)/.test(error.code)&&!(error.httpStatus>=500&&error.code.startsWith('PGRST'));
    async function reopenRejected(request,context,explanation,duplicate=false){
      const p=request.payload,direct=request.rpc===manualCreateRpc;
      const draft={mode:direct?'direct':'existing',invoice:p.p_invoice_key,payment:p.p_payment_key||'',amount:p.p_amount,
        directAmount:p.p_amount,paymentDate:p.p_payment_date,depositorName:p.p_depositor_name,confirmed:p.p_confirmed,reason:p.p_reason};
      const next=manualSettlementModal(customerKeyValue,request.invoiceKey,request.cancelKey,draft,context,{newEntry:true,duplicate});
      const nextToken=modal._erpManualToken;
      await next;
      if(nextToken!==modal._erpManualToken||actor!==actorId()||client!==dfSupabase||modal.hidden)return;
      const out=modal.querySelector('[data-manual-error]')||modal.querySelector('.company-modal-body');
      if(out)out.textContent=[explanation,out.textContent].filter(Boolean).join(' ');
    }
    const recover=(request,{currentWrite=false,overlaps=false}={})=>{
      if(!current())return;
      const card=modal.querySelector('.company-modal'),p=request.payload,direct=request.rpc===manualCreateRpc,writeKey=manualWriteKey(checkpointKey,request);
      card.innerHTML=`<div class="company-modal-head"><h2>수동 입금처리 결과 확인</h2><button type="button" class="company-modal-close" aria-label="닫기">×</button></div><div class="company-modal-body">${overlaps?'<p>같은 입금에 대해 이미 보낸 요청이 있습니다. 재시도하면 아래 계산서에 반영됩니다.</p>':''}<p>${esc(state.customers.find(c=>c.customer_key===customerKeyValue)?.company_name||customerKeyValue)} · ${direct?esc(p.p_depositor_name)+' · ':''}${p.p_enabled===false?'수동처리 취소':money(p.p_amount)}</p><p>${esc(manualRequestDates(request))}</p><p>사유 · ${esc(p.p_reason)}</p><p role="status" data-manual-error></p><button type="button" class="company-btn secondary" data-manual-refresh>저장 결과 다시 확인</button> <button type="button" class="company-btn primary" data-manual-retry disabled>같은 요청 재시도</button> ${cancel?'':'<button type="button" class="company-btn secondary" data-manual-other>다른 입금 입력</button>'}<p><small>요청번호 ${esc(p.p_request_id)}</small></p></div>`;
      const status=card.querySelector('[data-manual-error]'),check=card.querySelector('[data-manual-refresh]'),retry=card.querySelector('[data-manual-retry]');
      const visible=()=>current()&&status.isConnected;
      let readVersion=0,slowTimer,write=manualWrites.get(writeKey);
      const stop=()=>{clearTimeout(slowTimer);++readVersion;};
      modal._erpRequestClose=()=>{stop();close();};card.querySelector('.company-modal-close').onclick=modal._erpRequestClose;
      const writeMessage=()=>{
        if(write?.error)return '저장 응답 · '+manualDiagnostic(write.error,request.rpc)+' ';
        if(write&&!write.done)return '저장 요청을 보냈고 서버의 응답을 기다리고 있습니다. ';
        if(write?.done)return '서버 응답에서 입금 반영을 확인하지 못했습니다. ';
        return '';
      };
      async function verify(){
        if(!visible())return;
        const version=++readVersion,valid=()=>visible()&&readVersion===version;
        const readStarted=Date.now();
        recordReceiptStage(client,actor,request,'verify',readStarted,'started');
        check.disabled=true;retry.disabled=true;
        status.textContent=writeMessage()+'원장에서 저장 이력을 조회하고 있습니다…';
        try{
          const context=await readContext();if(!valid())return;
          const key=direct?'PAY:MANUAL:367:'+p.p_request_id:p.p_payment_key;
          let saved=context.payments.find(row=>row.unique_key===key);
          const serverError=write?.error;
          if(!saved&&write?.retry&&serverError&&rejected(serverError)){
            // Resolve an audited receipt even if it was later excluded or reassigned.
            saved=await manualResponse(client.from('erp_payments').select('*').eq('unique_key',key).maybeSingle(),true);
            if(!valid())return;
          }
          const proof=manualSaveProof(saved,request,actor);
          recordReceiptStage(client,actor,request,'ledger',readStarted,proof||'missing');
          if(proof){stop();finish(saved,request,proof,context);return;}
          // A success received while the dialog was closed proves the request committed,
          // even if an operator subsequently moved or excluded the payment.
          if(manualSaveProof(write?.data?.payment,request,actor)){stop();finish(saved,request,'changed',context);return;}
          if(serverError&&rejected(serverError)&&!manualLockError(serverError)&&serverError.code!=='57014'){
            const explanation=manualDiagnostic(serverError,request.rpc)+' · 요청번호 '+p.p_request_id;
            stop();manualCheckpoint(checkpointKey,request,true);
            await reopenRejected(request,context,explanation,direct&&duplicateReceiptError(serverError));
            return;
          }
          const active=write&&!write.done;
          status.textContent=writeMessage()+'원장 조회 결과, 이 요청의 저장 이력은 아직 없습니다. '+(active?'서버 응답이 도착하면 다시 확인합니다.':'같은 요청번호로 재시도할 수 있습니다.');
          retry.disabled=!!active;
        }catch(error){
          if(valid()){
            recordReceiptStage(client,actor,request,'ledger',readStarted,manualErrorCode(error));
            status.textContent=writeMessage()+'원장 조회 실패 · '+manualDiagnostic(error,'df_erp_manual_settlement_context')+' 연결 후 저장 결과를 다시 확인해주세요.';
          }
        }
        finally{if(valid())check.disabled=false;}
      }
      function observe(activeWrite,reopened=false){
        write=activeWrite;clearTimeout(slowTimer);++readVersion;
        retry.disabled=true;check.disabled=false;status.textContent='저장 중… 서버 응답을 기다리고 있습니다.';
        if(!write.done)slowTimer=setTimeout(verify,Math.max(0,15000-(Date.now()-write.started)));
        write.complete.then(()=>{
          if(!visible()||write!==activeWrite)return;
          clearTimeout(slowTimer);++readVersion;
          const data=write.data,proof=manualSaveProof(data?.payment,request,actor);
          if(proof&&!reopened){finish(data.payment,request,proof,data.context);return;}
          void verify();
        });
      }
      function submitWrite(retryAttempt){
        if(!visible()||write&&!write.done||!requireAction('update')||direct&&!requireAction('create'))return;
        observe(startManualWrite(writeKey,client,request,retryAttempt));
      }
      check.onclick=()=>{if(!check.disabled)void verify();};
      retry.onclick=()=>{if(!retry.disabled)submitWrite(true);};
      card.querySelector('[data-manual-other]')?.addEventListener('click',()=>{
        stop();void manualSettlementModal(customerKeyValue,invoiceKeyValue,'',null,null,{newEntry:true});
      });
      if(write?.id===p.p_request_id)observe(write,!currentWrite);
      else{write=null;void verify();}
    };
    try{
      const outstanding=readManualCheckpoints(checkpointKey,customerKeyValue);
      const paymentKey=cancelPaymentKey||draft?.payment;
      const selected=outstanding.find(r=>{
        if(options.requestId)return r.payload.p_request_id===options.requestId;
        if(options.newEntry)return false;
        if(paymentKey)return r.payload.p_payment_key===paymentKey;
        return !!invoiceKeyValue&&r.payload.p_invoice_key===invoiceKeyValue;
      });
      if(selected){recover(selected);return;}
      const context=latestContext||await readContext();if(!current())return;
      if(options.requestId){close();detailModal(customerKeyValue);return;}
      for(const other of outstanding){
        const source=other.rpc===manualCreateRpc?'PAY:MANUAL:367:'+other.payload.p_request_id:other.payload.p_payment_key;
        const saved=context.payments.find(row=>row.unique_key===source);
        if(manualSaveProof(saved,other,actor))manualCheckpoint(checkpointKey,other,true);
      }
      const settled=DFErpDashboard.settlement(context),eligibleInvoices=settled.invoices.filter(x=>x.included&&x.customerKey===customerKeyValue&&x.amount>0&&x.remaining>0),cancelPayment=context.payments.find(p=>p.unique_key===cancelPaymentKey),flag=cancelPayment?.import_meta?.manual_settlement;
      let invoice=settled.invoiceByKey.get(invoiceKeyValue);
      if(cancel){if(!flag?.enabled)throw Error('이미 취소됐거나 수동처리 내역이 변경됐습니다. 목록을 새로고침해주세요.');}
      else if(chooseInvoice){if(!eligibleInvoices.length)throw Error('현재 이 업체에 남은 미수 계산서가 없습니다. 목록을 새로고침해주세요.');invoice=draft&&Object.prototype.hasOwnProperty.call(draft,'invoice')?(eligibleInvoices.find(x=>x.key===draft.invoice)||null):(eligibleInvoices.length===1?eligibleInvoices[0]:null);}
      else if(!invoice?.included||invoice.customerKey!==customerKeyValue||invoice.amount<=0||invoice.remaining<=0)throw Error('현재 이 계산서에 남은 미수금이 없습니다. 목록을 새로고침해주세요.');
      const unallocated=cancel?[]:settled.payments.filter(p=>p.included&&p.customerKey===customerKeyValue&&p.unallocated>0),candidates=unallocated.filter(p=>!p.row.import_meta?.manual_settlement?.enabled),blocked=unallocated.filter(p=>p.row.import_meta?.manual_settlement?.enabled);
      const linkedReceipts=cancel?[]:context.payments.filter(p=>p.status==='matched'&&p.matched_customer_key===customerKeyValue),includedReceipts=cancel?[]:settled.payments.filter(p=>p.included&&p.customerKey===customerKeyValue),fullyUsed=includedReceipts.filter(p=>p.unallocated<=0),activeManual=includedReceipts.filter(p=>p.row.import_meta?.manual_settlement?.enabled),pendingCount=state.payments.filter(p=>p.status==='pending'&&!manualBankHeld(p)).length;
      const canCreate=permit('create'),hasDraftPayment=!!draft&&Object.prototype.hasOwnProperty.call(draft,'payment');
      let mode=!cancel&&canCreate&&(draft?.mode==='direct'||(!draft?.mode&&!hasDraftPayment&&!linkedReceipts.length))?'direct':'existing';
      const receiptSummary=`연결 입금 ${linkedReceipts.length}건 · 계산 가능한 입금 ${includedReceipts.length}건 · 미반영 ${money(settled.accountByCustomer.get(customerKeyValue)?.unallocated||0)}`;
      const unavailableReason='현재 등록된 입금 중 선택할 수 있는 미반영 금액이 없습니다.';
      const unavailableDetails=[!linkedReceipts.length?'이 업체에 연결된 실제 입금내역이 없습니다.':'',fullyUsed.length?`기존 계산서에 전액 반영된 입금 ${fullyUsed.length}건이 있습니다.`:'',activeManual.length?`이미 계산서 1건에 수동 연결된 입금 ${activeManual.length}건은 추가 수동 연결할 수 없습니다.`:'',linkedReceipts.length>includedReceipts.length?`일자·금액·업체 연결을 확인해야 하는 입금 ${linkedReceipts.length-includedReceipts.length}건이 있습니다.`:'',pendingCount?`전체 미연결 입금 ${pendingCount}건은 실제 내역을 확인한 뒤 업체 연결이 필요합니다.`:''].filter(Boolean).join(' ');
      const company=state.customers.find(c=>c.customer_key===customerKeyValue),todayKst=new Date(Date.now()+9*60*60*1000).toISOString().slice(0,10),invoiceInfo=()=>invoice?`계산서 ${esc(invoice.day)} · ${money(invoice.amount)}<br>남은 미수 ${money(invoice.remaining)}`:'처리할 미수 계산서를 선택해주세요.',info=cancel?`원본 입금 ${esc(cancelPayment.payment_date)} · ${money(cancelPayment.amount)}<br>수동처리 ${money(flag.amount)} · ${esc(flag.reason||'')}`:invoiceInfo();
      const body=`<div class="company-modal-head"><div><h2>${cancel?'수동 입금처리 취소':'수동 입금처리'}</h2><small>${esc(company?.company_name||'선택 업체')}</small></div><button type="button" class="company-modal-close" aria-label="닫기">×</button></div><form class="df-erp-entry-form">${chooseInvoice?`<label class="wide">처리할 계산서<select name="invoice" required><option value="">계산서 선택</option>${eligibleInvoices.map(x=>`<option value="${esc(x.key)}" ${x.key===invoice?.key?'selected':''}>${esc(x.day)} · ${esc(x.row.item_name||x.row.approval_no||'세금계산서')} · 미수 ${money(x.remaining)}</option>`).join('')}</select></label>`:''}<p class="wide" data-manual-invoice-info>${info}</p>${cancel?'':`<div class="wide erp-receipt-tabs"><button type="button" class="company-btn secondary" data-manual-mode="existing">기존 입금 선택</button><button type="button" class="company-btn secondary" data-manual-mode="direct" data-df-menu-module="billing" data-df-menu-action="create" data-df-menu-legacy="true" ${canCreate?'':'disabled'}>실제 입금 직접등록</button></div><p class="wide" id="dfErpManualReceiptSummary" data-manual-receipt-summary><strong>${receiptSummary}</strong><span data-bank-unavailable>${!candidates.length?`<br>${unavailableReason}<br>${unavailableDetails}`:''}</span></p>${!canCreate?'<p class="wide">실제 입금 직접등록은 ERP 작성·수정 권한이 모두 필요합니다. 기존 입금 선택은 현재 수정 권한으로 사용할 수 있습니다.</p>':''}<div class="wide" data-manual-bank-fields><label>사용할 입금<select name="payment" required><option value="">입금 선택</option>${candidates.map(p=>`<option value="${esc(p.key)}">${esc(p.day)} · ${esc(p.row.depositor_name||'입금자 미상')} · 미반영 ${money(p.unallocated)} (원본 ${money(p.amount)})</option>`).join('')}</select></label>${blocked.length?'<p>한 입금은 계산서 1건에 수동 연결할 수 있습니다. 기존 입금의 잔액을 새 입금으로 다시 등록하지 마세요. 연결을 변경하려면 기존 처리내역을 확인한 뒤 먼저 취소해주세요.</p>':''}</div><div class="wide" data-manual-direct-fields><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"><label>실제 입금일<input name="paymentDate" type="date" max="${todayKst}" value="" required></label><label>통장 입금자명<input name="depositorName" type="text" maxlength="200" value="" required placeholder="통장에 표시된 이름 그대로"></label></div><p>통장에서 실제로 확인한 입금만 등록해주세요. 입금액 전체를 선택 계산서에 반영합니다. 실제 입금액이 남은 미수보다 크거나 여러 계산서를 합산한 입금이면 금액을 줄여 입력하지 말고 통장 내역 업로드로 처리해주세요.</p><label style="display:flex;align-items:flex-start;gap:8px"><input name="confirmed" type="checkbox" required style="width:auto;flex:none;margin-top:3px">통장 실제입금을 확인했습니다. 기존 입금내역에 없는 실제 입금일·입금자명·금액을 입력했습니다.</label><p>직접 등록한 입금도 이후 통장 파일에 포함되면 대조 대상입니다. 같은 실제 입금을 다시 등록하지 마세요.</p></div><label class="wide"><span data-manual-amount-label>처리 금액 (원)</span><input name="amount" type="text" inputmode="numeric" required placeholder="원 단위 금액"></label><p class="wide erp-goal-amount-preview" id="dfErpManualAmountPreview"></p><section class="wide" data-receipt-candidates aria-label="기존 입금 후보" hidden></section>`}<label class="wide">${cancel?'취소 사유':'확인 사유'}<textarea name="reason" rows="2" maxlength="1000" required placeholder="예: 실제 입금 확인"></textarea></label><p class="wide" data-manual-policy>${cancel?'입금 원본과 이력은 유지하고 자동 계산 기준으로 되돌립니다.':'선택한 실제 입금 중 미반영 금액을 이 계산서에 반영합니다. 발행 전 입금도 직접 확인한 경우 처리할 수 있습니다.'}</p><p class="wide" role="status" data-manual-error></p><div class="wide"><button type="submit" class="company-btn primary">${cancel?'수동처리 취소 저장':'확인한 금액 입금처리'}</button><button type="button" class="company-btn secondary" data-manual-refresh>최신 자료 다시 조회</button>${!cancel&&pendingCount?`<button type="button" class="company-btn secondary" data-manual-link-review data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">미연결 입금 확인·연결 (${pendingCount}건)</button>`:''}</div></form>`;
      const card=modal.querySelector('.company-modal');card.innerHTML=body;card.setAttribute('aria-label',cancel?'수동 입금처리 취소':'수동 입금처리');card.querySelector('.company-modal-close').onclick=()=>modal._erpRequestClose();
      const form=card.querySelector('form'),submit=form.querySelector('[type="submit"]'),errorBox=form.querySelector('[data-manual-error]');
      let invalidFocusPending=false;
      const invalidMessage=control=>{
        const message={invoice:'처리할 미수 계산서를 선택해주세요.',payment:'사용할 실제 입금내역을 선택해주세요.',paymentDate:control.validity?.rangeOverflow?'실제 입금일은 오늘 또는 이전 날짜로 확인해주세요.':'실제 입금일을 입력해주세요.',depositorName:'통장에 표시된 실제 입금자명을 입력해주세요.',confirmed:'통장 실제입금 확인란에 체크해주세요.',amount:control.validity?.customError?errorMessage({message:control.validationMessage}):'처리 금액을 원 단위 숫자로 입력해주세요.',reason:cancel?'취소 사유를 입력해주세요.':'확인 사유를 입력해주세요.'}[control.name]||'필수 입력 내용을 확인해주세요.';
        return '저장되지 않았습니다. '+message;
      };
      form.addEventListener('invalid',event=>{event.preventDefault();if(invalidFocusPending)return;const first=[...form.elements].find(control=>control.willValidate&&!control.validity.valid)||event.target;errorBox.textContent=invalidMessage(first);invalidFocusPending=true;Promise.resolve().then(()=>{invalidFocusPending=false;if(!current()||saving||!first.isConnected)return;first.focus({preventScroll:true});first.scrollIntoView?.({block:'center'});});},true);
      let moneyInput=null,bankAmount='',directAmount=draft?.directAmount||'',applyMode=()=>{},receiptPanel;
      if(!cancel){
        const amountInput=form.elements.amount,preview=form.querySelector('#dfErpManualAmountPreview');moneyInput=DFErpGoalInput.bind(amountInput,preview);
        const labelMoney=()=>{preview.textContent=preview.textContent.replaceAll('목표 금액','처리 금액');if(amountInput.validity.customError)amountInput.setCustomValidity(amountInput.validationMessage.replaceAll('목표 금액','처리 금액'));};
        const updateMoney=()=>{moneyInput.update();labelMoney();};labelMoney();['input','blur','compositionend'].forEach(name=>amountInput.addEventListener(name,labelMoney));
        const rememberAmount=()=>{if(mode==='direct')directAmount=amountInput.value;else bankAmount=amountInput.value;};amountInput.addEventListener('input',rememberAmount);amountInput.addEventListener('blur',rememberAmount);
        const fillAmount=()=>{const p=candidates.find(p=>p.key===form.elements.payment.value);bankAmount=p&&invoice?money(Math.min(p.unallocated,invoice.remaining)).replace('원',''):'';if(mode==='existing'){amountInput.value=bankAmount;updateMoney();}};
        form.elements.payment.onchange=()=>{fillAmount();if(invoice&&candidates.some(p=>p.key===form.elements.payment.value))errorBox.textContent='';};
        if(hasDraftPayment){if(candidates.some(p=>p.key===draft.payment)){form.elements.payment.value=draft.payment;fillAmount();if(draft.amount!==undefined)bankAmount=draft.amount;}else if(draft.payment)errorBox.textContent='이전에 선택한 입금의 미반영 상태가 변경됐습니다. 사용할 입금을 다시 선택하고 금액을 확인해주세요.';}
        else if(candidates.length===1){form.elements.payment.value=candidates[0].key;fillAmount();}
        form.elements.paymentDate.value=draft?.paymentDate||'';form.elements.depositorName.value=draft?.depositorName||'';form.elements.confirmed.checked=draft?.confirmed===true;
        receiptPanel=bindReceiptCandidates({form,client,actor,customer:customerKeyValue,context,candidates,hasInvoice:()=>!!invoice,
          canView:()=>current()&&form.isConnected&&mode==='direct'&&permit('view'),
          canAct:()=>current()&&form.isConnected&&!saving&&mode==='direct'&&permit('view'),
          choose:key=>{rememberAmount();mode='existing';form.elements.payment.value=key;fillAmount();applyMode();errorBox.textContent='';}
        });
        applyMode=()=>{
          const direct=mode==='direct',bankFields=form.querySelector('[data-manual-bank-fields]'),directFields=form.querySelector('[data-manual-direct-fields]');
          bankFields.hidden=direct;bankFields.style.display=direct?'none':'block';form.elements.payment.disabled=direct;
          directFields.hidden=!direct;directFields.style.display=direct?'block':'none';directFields.querySelectorAll('input').forEach(x=>x.disabled=!direct);
          form.querySelectorAll('[data-manual-mode]').forEach(button=>{const selected=button.dataset.manualMode===mode;button.classList.toggle('primary',selected);button.classList.toggle('secondary',!selected);button.setAttribute('aria-pressed',String(selected));button.disabled=button.dataset.manualMode==='direct'&&!permit('create');});
          form.querySelector('[data-manual-amount-label]').textContent=direct?'실제 입금액 (원)':'처리 금액 (원)';amountInput.value=direct?directAmount:bankAmount;updateMoney();
          submit.disabled=!direct&&!candidates.length;submit.textContent=direct?'실제 입금 등록·입금처리':!candidates.length?'사용할 미반영 입금 없음':'확인한 금액 입금처리';submit.title=submit.disabled?unavailableReason:'';submit.style.opacity=submit.disabled?'.5':'';submit.style.cursor=submit.disabled?'not-allowed':'';
          if(submit.disabled)submit.setAttribute('aria-describedby','dfErpManualReceiptSummary');else submit.removeAttribute('aria-describedby');
          form.querySelector('[data-bank-unavailable]').style.display=direct?'none':'';
          receiptPanel.render();
          form.querySelector('[data-manual-policy]').textContent=direct?'입금 원본과 선택 계산서 반영내역을 함께 저장합니다. 입금액은 새 매출이 아니며, 기존 계산서의 수금으로 반영됩니다.':'선택한 실제 입금 중 미반영 금액을 이 계산서에 반영합니다. 발행 전 입금도 직접 확인한 경우 처리할 수 있습니다.';
        };
        form.querySelectorAll('[data-manual-mode]').forEach(button=>button.onclick=()=>{if(saving||!current())return;const next=button.dataset.manualMode;if(next==='direct'&&!requireAction('create'))return;rememberAmount();mode=next;applyMode();errorBox.textContent=mode==='existing'&&!candidates.length?unavailableReason:'';});
        if(chooseInvoice)form.elements.invoice.onchange=()=>{rememberAmount();invoice=eligibleInvoices.find(x=>x.key===form.elements.invoice.value)||null;form.querySelector('[data-manual-invoice-info]').innerHTML=invoiceInfo();if(mode==='existing')fillAmount();receiptPanel.render();if(invoice)errorBox.textContent='';};
        if(chooseInvoice&&draft?.invoice&&!invoice)errorBox.textContent='이전에 선택한 계산서의 미수 상태가 변경됐습니다. 처리할 계산서를 다시 선택하고 금액을 확인해주세요.';
        applyMode();if(mode==='existing'&&!candidates.length)errorBox.textContent=blocked.length?'이미 수동처리된 입금의 잔액은 다른 계산서에 추가 연결할 수 없습니다. 기존 연결을 변경하려면 처리내역을 확인한 뒤 먼저 취소해주세요.':unavailableReason;
      }
      if(options.duplicate&&mode==='direct'&&receiptPanel)void receiptPanel.refresh(draft.paymentDate,Number(draft.directAmount));
      if(draft)form.elements.reason.value=draft.reason||'';
      form.querySelector('[data-manual-link-review]')?.addEventListener('click',()=>{if(!saving&&current()&&requireAction('update'))matchModal('pending');});
      form.querySelector('[data-manual-refresh]').onclick=async()=>{
        if(saving||!current())return;
        if(!cancel){if(mode==='direct')directAmount=form.elements.amount.value;else bankAmount=form.elements.amount.value;}
        const entry={mode,invoice:invoice?.key||'',payment:form.elements.payment?.value||'',amount:bankAmount,directAmount,paymentDate:form.elements.paymentDate?.value||'',depositorName:form.elements.depositorName?.value||'',confirmed:form.elements.confirmed?.checked===true,reason:form.elements.reason.value};
        saving=true;lock(true);errorBox.textContent='최신 입금 내역을 조회하고 있습니다…';
        try{const latest=await readContext();if(current())await manualSettlementModal(customerKeyValue,invoiceKeyValue,cancelPaymentKey,entry,latest,{newEntry:options.newEntry});}
        catch(error){if(current())errorBox.textContent='입력 내용은 유지했습니다. '+errorMessage(error);}
        finally{saving=false;if(current())lock(false);}
      };
      const lock=value=>{form.querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=value);if(!value&&!cancel)applyMode();};
      form.onsubmit=async event=>{
        event.preventDefault();if(saving||submit.disabled)return;
        let request,direct=false,paymentKey='';
        try{
          assertActor(actor);if(!current())return;if(!requireAction('update'))return;direct=!cancel&&mode==='direct';if(direct&&!requireAction('create'))return;
          const reason=form.elements.reason.value.trim();if(reason.length<2)throw Error('확인 또는 취소 사유를 두 글자 이상 입력해주세요.');
          if(!cancel){if(direct)directAmount=form.elements.amount.value;else bankAmount=form.elements.amount.value;}
          const value=cancel?0:moneyInput.value();paymentKey=cancel?cancelPaymentKey:form.elements.payment.value;
          let paymentDate='',depositorName='';
          if(!cancel){
            invoice=eligibleInvoices.find(x=>x.key===(chooseInvoice?form.elements.invoice.value:invoiceKeyValue));if(!invoice)throw Error('처리할 미수 계산서를 선택해주세요.');
            if(value<=0||value>invoice.remaining)throw Error(direct?'실제 입금액 전체가 선택 계산서의 남은 미수금 이내여야 합니다. 금액을 줄여 입력하지 말고 합산·초과 입금은 통장 내역 업로드로 처리해주세요.':'처리 금액은 계산서 미수금 이내여야 합니다.');
            const trial=JSON.parse(JSON.stringify(context)),manual={enabled:true,invoice_key:invoice.key,amount:value,reason,actor,at:new Date().toISOString(),request_id:crypto.randomUUID()};let source;
            if(direct){paymentDate=form.elements.paymentDate.value;depositorName=form.elements.depositorName.value.trim();if(!DFErpSettlement.date(paymentDate)||paymentDate>todayKst)throw Error('통장에서 확인한 실제 입금일을 오늘 또는 이전 날짜로 입력해주세요.');if(!depositorName)throw Error('통장에 표시된 실제 입금자명을 입력해주세요.');if(!form.elements.confirmed.checked)throw Error('통장 실제입금 확인란에 체크해주세요.');source={unique_key:'PAY:TRIAL:'+crypto.randomUUID(),matched_customer_key:customerKeyValue,status:'matched',payment_date:paymentDate,amount:value,depositor_name:depositorName,import_meta:{manual_settlement:manual}};trial.payments.push(source);}
            else{const p=candidates.find(p=>p.key===paymentKey);if(!p||value>p.unallocated)throw Error('처리 금액은 선택 입금의 미반영 금액 이내여야 합니다.');source=trial.payments.find(x=>x.unique_key===paymentKey);source.import_meta={...(source.import_meta||{}),manual_settlement:manual};}
            const projected=DFErpDashboard.settlement(trial),effective=projected.paymentByKey.get(source.unique_key);if(effective?.manual_amount!==value||projected.totals.paid-settled.totals.paid!==value)throw Error('입금 배분이 변경돼 금액을 확인해야 합니다. 최신 자료를 다시 조회해주세요.');
          }
          const values=direct?{p_customer_key:customerKeyValue,p_invoice_key:invoice.key,p_payment_date:paymentDate,p_amount:value,p_depositor_name:depositorName,p_reason:reason,p_confirmed:true,p_expected_snapshot:context.snapshot}:{p_customer_key:customerKeyValue,p_payment_key:paymentKey,p_invoice_key:cancel?'':invoice.key,p_amount:value,p_reason:reason,p_enabled:!cancel,p_expected_snapshot:context.snapshot};
          const bank=direct?null:context.payments.find(row=>row.unique_key===paymentKey);
          const targetInvoice=invoice?.key||flag?.invoice_key||'';
          request={rpc:direct?manualCreateRpc:manualSaveRpc,payload:{...values,p_request_id:crypto.randomUUID()},
            invoiceKey:invoiceKeyValue,cancelKey:cancelPaymentKey,targetInvoice,
            invoiceDay:settled.invoiceByKey.get(targetInvoice)?.day||'',paymentDay:direct?paymentDate:bank?.payment_date,
            sourceAmount:direct?value:bank?.amount};
          const pending=readManualCheckpoints(checkpointKey,customerKeyValue).find(other=>sameManualSource(other,request));
          if(pending){recover(pending,{overlaps:true});return;}
          const existingBank=direct&&receiptPanel.knownBank(paymentDate,value);
          if(existingBank){
            saving=true;lock(true);
            errorBox.textContent='기존 통장 원본을 확인하고 있습니다…';
            const confirmedBank=await receiptPanel.confirmBank(existingBank,paymentDate,value);
            if(!current()||!form.isConnected)return;
            if(!permit('view')||!permit('create')||!permit('update')){
              lock(false);errorBox.textContent='입금 등록 권한이 변경되었습니다. 권한과 입금 내역을 확인해주세요.';return;
            }
            if(mode!=='direct'||form.elements.paymentDate.value!==paymentDate||form.elements.depositorName.value.trim()!==depositorName||
              moneyInput.value()!==value||form.elements.reason.value.trim()!==reason||!form.elements.confirmed.checked||
              (chooseInvoice&&form.elements.invoice.value!==invoice.key)){
              lock(false);errorBox.textContent='입력 내용이 변경되었습니다. 확인 후 다시 저장해주세요.';return;
            }
            if(confirmedBank){
              lock(false);errorBox.textContent='같은 날짜와 금액의 기존 통장 원본을 확인했습니다. 기존 입금 후보에서 원본의 연결·반영 상태를 확인해주세요.';return;
            }
          }
          manualCheckpoint(checkpointKey,request);
          saving=true;lock(true);modal._erpRequestClose=close;
          errorBox.textContent='입금을 저장하고 있습니다…';
          const write=startManualWrite(manualWriteKey(checkpointKey,request),client,request,false);
          const delayed=setTimeout(()=>{if(current()&&form.isConnected)recover(request,{currentWrite:true});},15000);
          await write.complete;clearTimeout(delayed);
          if(!current()||!form.isConnected)return;
          const data=write.data,proof=manualSaveProof(data?.payment,request,actor);
          if(proof){finish(data.payment,request,proof,data.context);return;}
          if(write.error&&rejected(write.error)&&!manualLockError(write.error)&&write.error.code!=='57014'){
            manualCheckpoint(checkpointKey,request,true);
            const explanation=manualDiagnostic(write.error,request.rpc)+' · 요청번호 '+request.payload.p_request_id;
            if(write.error.code==='40001'&&/(입금·계산서|입금의 업체 연결|업체 정보|입금 자료).*변경|stale.*snapshot/i.test(write.error.message)){
              errorBox.textContent=explanation+' 최신 잔액을 조회하고 있습니다…';
              let latest;
              try{latest=await readContext();}
              catch(error){
                if(current()){lock(false);errorBox.textContent=explanation+' 최신 자료 조회 실패 · '+manualDiagnostic(error,'df_erp_manual_settlement_context');}
                return;
              }
              if(current()&&form.isConnected)await reopenRejected(request,latest,explanation);
            }else{
              lock(false);errorBox.textContent=explanation;
              if(direct&&duplicateReceiptError(write.error))void receiptPanel.refresh(request.payload.p_payment_date,request.payload.p_amount);
            }
            return;
          }
          recover(request,{currentWrite:true});
        }catch(error){
          if(!current())return;
          errorBox.textContent=errorMessage(error,request?.rpc);lock(false);
        }
        finally{saving=false;}
      };
      window.DFMenuPermissions?.apply?.(modal);form.querySelector('select:not(:disabled),input:not(:disabled),textarea')?.focus();
    }catch(error){if(!current())return;const out=modal.querySelector('[data-manual-error]')||modal.querySelector('.company-modal-body');if(out)out.textContent=errorMessage(error);}
  }
  function detailModal(customerKeyValue){
    const customer=state.customers.find(c=>c.customer_key===customerKeyValue);if(!customer)return;const contactDraft=customerDraft(customer);
    const year=el('dfErpYear')?.value||'all',board=DFErpDashboard.customerInvoiceTrace({customerKey:customerKeyValue,invoices:state.invoices,payments:state.payments,year});
    const entry=(x,kind)=>{
      const payment=kind==='payment',allocated=payment&&x.allocation_amount!==undefined,displayAmount=payment?(allocated?x.allocation_amount:x.trace_unallocated?x.unallocated_amount:x.amount):x.total_amount;
      const title=payment?x.depositor_name:x.item_name||x.approval_no||'세금계산서';
      const paymentSummary=allocated?(x.trace_reference?'다른 연도 발행분 반영 ':'이 계산서 반영 ')+money(x.allocation_amount)+(x.allocation_method==='manual'?' · 수동':''):'현재 미반영 '+money(x.unallocated_amount||0);
      return `<div class="df-erp-detail-row" data-kind="${kind}" data-key="${esc(x.unique_key)}"><div class="erp-txn-line"><time>${esc(payment?x.payment_date:x.issue_date)}</time><span class="erp-txn-title" title="${esc(title||'')}">${esc(title||'입금자 미상')}</span><strong>${money(displayAmount)}</strong></div>${payment?`<small class="df-erp-settlement-line">${paymentSummary} · 원입금 ${money(x.amount)}</small>`:''}${x.trace_reference?`<small class="erp-trace-other-links">${(x.invoice_links||[]).map(link=>`${esc(link.invoiceDate)} 발행분 ${money(link.amount)}`).join(' · ')}</small>`:''}${payment&&x.trace_unallocated&&x.settlement_reason?`<small>${esc(x.settlement_reason)}</small>`:''}${payment&&x.unallocated_amount>0&&!x.import_meta?.manual_settlement?.enabled&&board.currentAccountDue>0&&permit('update')?'<button type="button" class="company-btn secondary" data-payment-settle data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">수동 입금처리</button>':''}${!payment&&Number(x.total_amount)>0&&x.remaining_amount>0&&permit('update')?'<button type="button" class="company-btn secondary" data-manual-settle data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">수동 입금처리</button>':''}${payment&&x.import_meta?.manual_settlement?.enabled?`<small>${allocated?'수동처리 사유':'원입금 수동 반영 '+money(x.manual_amount||0)} · ${esc(x.import_meta.manual_settlement.reason||'')}</small>${['invalid','partial'].includes(x.manual_status)?'<small role="status">수동처리 금액 또는 연결 확인 필요</small>':x.manual_status==='deferred'?'<small>수동처리 대상 계산서는 조회기간 이후입니다.</small>':''}${permit('update')?'<button type="button" class="company-btn secondary" data-manual-cancel data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">수동처리 취소</button>':''}`:''}${payment&&x.import_meta?.manual_settlement?.enabled&&x.unallocated_amount>0?'<small role="status">계산서 1건에 수동 연결된 입금입니다. 남은 금액의 추가 수동 연결은 지원하지 않습니다. 연결을 변경하려면 기존 처리내역을 확인하고 취소해주세요.</small>':''}${payment?manualHistory(x)+manualBankEvidence(x):''}<details class="erp-txn-more"><summary>${x.note?'비고 있음 · ':'비고·수정'}</summary><small class="df-erp-source-file">${esc(x.source_file||'직접 입력')}</small><textarea aria-label="${payment?'입금':'계산서'} 비고" placeholder="비고">${esc(x.note||'')}</textarea><div class="erp-txn-actions">${payment?'<button type="button" class="company-btn secondary" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true" data-rematch>업체 연결 수정</button>':''}<button type="button" class="company-btn secondary" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true" data-note>비고 저장</button><button type="button" class="company-btn danger" data-df-menu-module="billing" data-df-menu-action="delete" data-df-menu-legacy="true" data-delete>항목 제외</button></div></details></div>`;
    };
    const invoiceStatus=x=>Number(x.total_amount)<0?'수정계산서':x.net_amount===0&&x.credited_amount>0?'감액 완료':x.remaining_amount>0?(x.settled_amount>0?'일부 입금':'미수'):'입금 완료';
    const invoiceRows=board.invoices.map(x=>`<section class="erp-invoice-trace-row" data-trace-invoice="${esc(x.unique_key)}"><div class="erp-trace-invoice">${entry(x,'invoice')}</div><div class="erp-trace-payments">${x.receipts.map(receipt=>entry(receipt,'payment')).join('')||'<span class="erp-trace-empty">연결 입금 없음</span>'}${x.credits.length?`<div class="erp-trace-credit">${x.credits.map(link=>`${esc(Number(x.total_amount)<0?link.invoice_date:link.credit_date)} ${Number(x.total_amount)<0?'발행분 감액 적용':'수정계산서 감액'} ${money(link.amount)}`).join('<br>')}</div>`:''}${x.unapplied_credit_amount?`<div class="erp-trace-credit">미적용 감액 ${money(x.unapplied_credit_amount)}</div>`:''}</div><div class="erp-trace-balance"><strong>${money(x.remaining_amount)}</strong><small>${invoiceStatus(x)}</small>${x.credited_amount?`<small>감액 ${money(x.credited_amount)}</small>`:''}</div></section>`).join('');
    const trace=`<div class="erp-invoice-trace"><header class="erp-invoice-trace-columns"><span>발행내역</span><span>연결 입금일 · 반영금액</span><span>현재 미수</span></header>${invoiceRows||'<div class="df-doc-empty">해당 연도에 발행된 계산서가 없습니다.</div>'}</div>${board.unallocatedPayments.length?`<section class="erp-trace-extra"><header><h4>미반영 입금 · 전체 기간</h4><span>${money(board.unallocated)} (${board.unallocatedPayments.length}건)</span></header>${board.unallocatedPayments.map(payment=>entry({...payment,trace_unallocated:true},'payment')).join('')}</section>`:''}${board.otherYearReceipts.length?`<details class="erp-trace-reference"><summary>${esc(year)}년 입금 중 다른 연도 발행분 수금 · 참고 ${money(DFErpDashboard.sum(board.otherYearReceipts.map(x=>x.allocation_amount)))}</summary>${board.otherYearReceipts.map(payment=>entry({...payment,trace_reference:true},'payment')).join('')}</details>`:''}`;
    const actor=actorId(),client=dfSupabase,{modal,close}=openModal('dfErpDetailModal',`<div class="company-modal erp-detail-modal"><div class="company-modal-head"><div><h2>${esc(customer.company_name)}</h2><small>${year==='all'?'전체 발행분':year+'년 발행분'} · 발급 ${money(board.issued)} (${board.invoiceCount}건) · 현재 수금 ${money(board.paid)}${board.credited?' · 감액 '+money(board.credited):''} · 현재 미수 ${money(board.due)}</small><small class="erp-cash-note">다음 연도 입금까지 반영한 현재 상태 · 업체 전체 현재 미수 ${money(board.currentAccountDue)}${board.unallocated?' · 전체 기간 미반영 입금 '+money(board.unallocated):''}</small></div><button type="button" class="company-modal-close" aria-label="상세 닫기">×</button></div><div class="erp-modal-scroll"><section class="erp-company-info"><h3 class="erp-company-info-title">업체 기본정보</h3><p class="erp-company-info-meta">사업자번호 ${esc(customer.biz_no||'미등록')}</p><form class="df-erp-company-edit"><label>업체명<input name="companyName" value="${esc(customer.company_name)}" required maxlength="300"></label><label>대표자<input name="representative" value="${esc(customer.representative||'')}" maxlength="200"></label><label>연락처<input name="phone" type="tel" value="${esc(contactDraft?contactDraft.phone:customer.phone||'')}" maxlength="100"></label><label class="erp-company-note-field">업체 비고<textarea name="companyNote" rows="2" maxlength="2000" placeholder="업체별 참고사항을 입력하세요.">${esc(contactDraft?contactDraft.note:customer.note||'')}</textarea></label><div class="erp-company-form-actions"><span role="status" aria-live="polite" data-customer-save-status></span><button type="button" class="company-btn secondary" data-erp-reset-company>최신값 불러오기</button><button class="company-btn primary" type="submit" data-df-menu-module="billing" data-df-menu-action="update" data-df-menu-legacy="true">업체정보 저장</button></div></form></section><div class="erp-board-title"><h3>발행내역별 수금</h3><p>발행 연도 기준 · 입금은 연도와 관계없이 연결 · 반영금액은 각 계산서에 배분된 금액입니다.</p></div><div class="erp-invoice-board">${trace}</div></div></div>`),companyForm=modal.querySelector('.df-erp-company-edit');
    const bankReopenToken={},bankReopenRequests=new Map();modal._erpBankReopenToken=bankReopenToken;
    const checkpointKey=manualCheckpointKey(client,actor,customerKeyValue),recoveries=document.createElement('div');
    recoveries.dataset.manualCheckpoints=checkpointKey;
    modal.querySelector('.erp-board-title').appendChild(recoveries);
    renderManualCheckpoints(checkpointKey,customerKeyValue);
    let expectedUpdatedAt=contactDraft?.expectedUpdatedAt||customer.updated_at||null;
    const formStatus=companyForm.querySelector('[data-customer-save-status]'),saveButton=companyForm.querySelector('[type="submit"]'),resetButton=companyForm.querySelector('[data-erp-reset-company]');
    const lockCompanyForm=busy=>{companyForm.querySelectorAll('input,textarea').forEach(x=>x.disabled=busy||!permit('update'));saveButton.disabled=busy||!permit('update');resetButton.disabled=busy;};
    const showCompanyForm=saved=>{companyForm.elements.companyName.value=saved.company_name||'';companyForm.elements.representative.value=saved.representative||'';companyForm.elements.phone.value=saved.phone||'';companyForm.elements.companyNote.value=saved.note||'';modal.querySelector('.company-modal-head h2').textContent=saved.company_name;};
    companyForm.addEventListener('input',event=>{const name=event.target.name;if(name==='phone'||name==='companyNote')editCustomerContact(customerKeyValue,name==='phone'?'phone':'note',event.target.value);formStatus.textContent='미저장';formStatus.className='';});
    resetButton.onclick=async()=>{lockCompanyForm(true);const saved=await resetCustomerDraft(customerKeyValue);if(actor!==actorId())return;if(saved){expectedUpdatedAt=saved.updated_at||null;showCompanyForm(saved);formStatus.textContent='최신값을 불러왔습니다.';formStatus.className='';}else{formStatus.textContent='최신값 조회에 실패했습니다. 입력 내용은 유지됩니다.';formStatus.className='bad';}lockCompanyForm(false);};
    companyForm.onsubmit=async event=>{
      event.preventDefault();if(saveButton.disabled||!requireAction('update'))return;
      const current=state.customers.find(c=>c.customer_key===customerKeyValue);if(!current)return;const d=customerDraft(current,true);
      const changes={company_name:companyForm.elements.companyName.value.trim(),representative:companyForm.elements.representative.value.trim(),phone:companyForm.elements.phone.value.trim(),note:companyForm.elements.companyNote.value.trim()};
      if(!changes.company_name){formStatus.textContent='업체명을 입력해주세요.';formStatus.className='bad';return;}
      d.phone=companyForm.elements.phone.value;d.note=companyForm.elements.companyNote.value;d.revision++;const revision=d.revision;d.saving=true;d.expectedUpdatedAt=expectedUpdatedAt;d.error=false;d.message='저장 중';updateInlineCustomer(customerKeyValue);lockCompanyForm(true);formStatus.textContent='저장 중';formStatus.className='';
      try{const saved=await writeCustomerFields(customerKeyValue,changes,expectedUpdatedAt,actor,client);assertActor(actor);expectedUpdatedAt=saved.updated_at||null;acceptCustomerSave(customerKeyValue,saved,d,revision);showCompanyForm(saved);formStatus.textContent='저장됨';formStatus.className='saved';setStatus('업체 기본정보·연락처·비고를 저장했습니다.');}
      catch(error){if(actor===actorId()){d.saving=false;d.error=true;d.message=metadataError(error);updateInlineCustomer(customerKeyValue);formStatus.textContent=d.message;formStatus.className='bad';setStatus(d.message,true);}}
      finally{if(actor===actorId())lockCompanyForm(false);}
    };
    lockCompanyForm(false);
    modal.onclick=async event=>{
      if(event.target===modal){close();return;}const row=event.target.closest('.df-erp-detail-row');if(!row)return;const table=row.dataset.kind==='invoice'?'erp_invoices':'erp_payments';
      if(event.target.closest('[data-bank-reopen]')){
        if(!requireAction('update'))return;const button=event.target.closest('[data-bank-reopen]'),proof=button.closest('[data-manual-bank-evidence]'),reasonInput=proof.querySelector('[data-bank-reopen-reason]'),status=proof.querySelector('[data-bank-reopen-status]');if(button.disabled||button.dataset.reopening==='1')return;
        let serverConfirmed=false;
        try{
          assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');
          const manual=state.payments.find(payment=>payment.unique_key===row.dataset.key),bankKey=String(manual?.import_meta?.manual_bank_link?.bank_key||''),bank=state.payments.find(payment=>payment.unique_key===bankKey),reason=reasonInput.value.trim();
          if(!bank?.unique_key||!bank.updated_at)throw Error('연결 통장 원본의 최신 상태를 먼저 조회해주세요.');if(reason.length<2){status.textContent='다시 확인하는 사유를 두 글자 이상 입력해주세요.';reasonInput.focus();return;}
          if(!confirm('이 통장 원본의 대조 결과를 다시 확인하시겠습니까?\n실제 입금 금액과 계산서 반영 금액은 변경하지 않습니다.'))return;
          const values={p_bank_key:bank.unique_key,p_expected_updated_at:bank.updated_at,p_reason:reason},signature=JSON.stringify(values);let request=bankReopenRequests.get(bank.unique_key);if(!request||request.signature!==signature){request={signature,id:crypto.randomUUID()};bankReopenRequests.set(bank.unique_key,request);}
          button.disabled=true;button.dataset.reopening='1';reasonInput.disabled=true;status.textContent='통장 대조를 다시 확인할 수 있도록 처리 중…';
          const q=await client.rpc('df_erp_reopen_manual_bank_v367',{...values,p_request_id:request.id});if(q.error)throw q.error;serverConfirmed=true;assertActor(actor);if(client!==dfSupabase)return;
          if(!q.data?.bank||q.data.bank.unique_key!==bank.unique_key)throw Error('서버의 대조 처리 결과를 최신 자료에서 다시 확인해주세요.');
          const refreshed=await load();assertActor(actor);if(client!==dfSupabase||modal._erpBankReopenToken!==bankReopenToken||modal.hidden)return;
          detailModal(customerKeyValue);setStatus('통장 원본을 대조 대기로 되돌렸습니다. 실제 입금 금액과 계산서 반영은 유지됩니다.'+(!refreshed?' 최신 원장 조회를 위해 새로고침해주세요.':''),!refreshed);
          if(window.DFErpManualBank?.open)window.DFErpManualBank.open({openModal,client,actorId,getClient:()=>dfSupabase,requireAction,load,setStatus,onResolved:()=>detailModal(customerKeyValue),state});else alert('통장 대조는 다시 확인 대기로 변경됐습니다. 대조 화면을 불러오려면 새로고침해주세요.');
        }catch(error){if(actor===actorId()&&client===dfSupabase&&modal._erpBankReopenToken===bankReopenToken&&button.isConnected){status.textContent=serverConfirmed?'서버 처리는 완료됐습니다. 같은 요청을 반복하지 말고 최신 자료를 다시 조회해주세요.':error?.code==='PGRST202'?'통장 대조 재확인 기능이 준비되지 않았습니다. 89번 통합 SQL(직접입금·통장 대조) 전체 적용 후 다시 시도해주세요.':(error.message||String(error));}}
        finally{if(actor===actorId()&&client===dfSupabase&&modal._erpBankReopenToken===bankReopenToken&&button.isConnected){button.dataset.reopening='0';if(!serverConfirmed){button.disabled=false;reasonInput.disabled=false;}}}
        return;
      }
      if(event.target.closest('[data-manual-settle]')){manualSettlementModal(customerKeyValue,row.dataset.key);return;}
      if(event.target.closest('[data-payment-settle]')){manualSettlementModal(customerKeyValue,'','',{payment:row.dataset.key});return;}
      if(event.target.closest('[data-manual-cancel]')){manualSettlementModal(customerKeyValue,'',row.dataset.key);return;}
      if(event.target.closest('[data-rematch]')){close();rematchPayment(row.dataset.key);return;}
      if(event.target.closest('[data-note]')){if(!requireAction('update'))return;const button=event.target.closest('[data-note]');if(button.disabled)return;try{assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');const note=row.querySelector('textarea').value.trim(),payload={note,...(table==='erp_payments'?{updated_at:new Date().toISOString()}:{})};button.disabled=true;const q=await client.from(table).update(payload).eq('unique_key',row.dataset.key).select('unique_key,note').single();if(q.error)throw q.error;assertActor(actor);if(!q.data)throw Error('저장된 행을 확인하지 못했습니다.');const source=table==='erp_payments'?state.payments:state.invoices,item=source.find(x=>x.unique_key===row.dataset.key);if(item)item.note=String(q.data.note??note);row.querySelector('textarea').value=String(q.data.note??note);button.textContent='저장됨';render();setTimeout(()=>{if(button.isConnected){button.disabled=false;button.textContent='비고 저장';}},800);}catch(error){if(actor===actorId()){button.disabled=false;alert('비고 저장 실패: '+error.message);}}return;}
      if(event.target.closest('[data-delete]')){if(!requireAction('delete'))return;if(!confirm('이 항목을 ERP 금액 집계에서 제외할까요?'))return;const button=event.target.closest('[data-delete]');if(button.disabled)return;try{assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');button.disabled=true;const fields=table==='erp_payments'?{status:'excluded',matched_customer_key:null,updated_at:new Date().toISOString()}:{status:'excluded'};const q=await client.from(table).update(fields).eq('unique_key',row.dataset.key);if(q.error)throw q.error;assertActor(actor);await load();detailModal(customerKeyValue);setStatus('항목을 제외하고 금액을 다시 계산했습니다.');}catch(error){if(actor===actorId()){button.disabled=false;alert('항목 제외 실패: '+error.message);}}}
    };window.DFMenuPermissions?.apply?.(modal);
  }
  async function bidSuccess(){if(!actorId())return;try{const q=await dfSupabase.from('bid_records').select('id,status,our_bid_amount,winning_amount');if(q.error)throw q.error;const exact=(q.data||[]).filter(x=>amount(x.our_bid_amount)>0&&amount(x.our_bid_amount)===amount(x.winning_amount)&&x.status!=='won');for(const x of (permit('update','bid')?exact:[]))await dfSupabase.from('bid_records').update({status:'won',updated_at:new Date().toISOString()}).eq('id',x.id);const rows=(q.data||[]).map(x=>exact.some(y=>y.id===x.id)?{...x,status:'won'}:x),done=rows.filter(x=>['won','lost'].includes(x.status)),won=done.filter(x=>x.status==='won').length;bidSuccessText=done.length?`${(won/done.length*100).toFixed(1)}%`:'-';const label=el('dfBidAvg')?.previousElementSibling;if(label)label.textContent='투찰 성공률';if(el('dfBidAvg'))el('dfBidAvg').textContent=bidSuccessText;if(exact.length)setTimeout(()=>el('dfBidRefresh')?.click(),150)}catch(_){}}
  function polishBid(){document.querySelectorAll('.df-bid-state').forEach(x=>{const label=x.classList.contains('open')?'투찰진행':x.classList.contains('submitted')?'투찰완료':x.classList.contains('abandoned')?'투찰포기':'';if(label&&x.textContent!==label)x.textContent=label});const filter=el('dfBidState');if(filter&&![...filter.options].some(o=>o.value==='abandoned'))filter.add(new Option('투찰포기','abandoned'));const status=el('bidStatus');if(status&&![...status.options].some(o=>o.value==='abandoned'))status.add(new Option('투찰포기','abandoned'),2)}
  let dashboardYear=new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()),goals=[],goalsReady=false,goalsError=false,stageBusy=false,stageEpoch=0,stagePending=0,stageQueue=Promise.resolve();
  const modalStack=[];let modalOverflow=null;
  const percent=value=>value===null?'—':Number(value).toLocaleString('ko-KR',{maximumFractionDigits:1})+'%';
  function dashboardData(){return DFErpDashboard.dashboard({customers:state.customers,invoices:state.invoices,payments:state.payments,year:dashboardYear,goal:goals.find(g=>String(g.goal_year)===dashboardYear)?.goal_amount||0,reviewPaymentKeys:duplicateGroups(dashboardYear).flat().map(p=>p.unique_key)});}
  async function readGoals(actor,epoch){
    try{const q=await dfSupabase.from('erp_revenue_goals').select('*').order('goal_year');if(q.error)throw q.error;if(actor!==actorId()||epoch!==loadEpoch)return;goals=q.data||[];goalsReady=true;goalsError=false;}
    catch(error){if(actor!==actorId()||epoch!==loadEpoch)return;goals=[];goalsReady=false;goalsError=true;window.DF_DIAG?.warn('ERP-GOAL','목표 조회 보류',error.message);}
  }
  function renderDashboard(){
    const current=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()));
    const years=[...new Set([dashboardYear,String(current-1),String(current),String(current+1),...state.invoices.map(x=>String(x.issue_date||'').slice(0,4)),...state.payments.map(x=>String(x.payment_date||'').slice(0,4)),...goals.map(g=>String(g.goal_year))])].filter(y=>/^20\d{2}$/.test(y)).sort().reverse();
    const select=el('dfErpDashboardYear');if(!select)return;select.innerHTML=years.map(y=>`<option value="${y}">${y}년</option>`).join('');select.value=dashboardYear;
    const d=dashboardData();el('dfErpGoalYear').textContent=dashboardYear+' ANNUAL TARGET';el('dfErpAchievement').textContent=percent(d.achievement.percent);el('dfErpGoalAmount').textContent=d.goal?money(d.goal):'미설정';el('dfErpIssued').textContent=money(d.annual.issued);el('dfErpGoalRemaining').textContent=d.goal?d.achievement.remaining?money(d.achievement.remaining):'목표 달성':'—';
    const progress=el('dfErpGoalProgress');progress.firstElementChild.style.width=d.achievement.progressPercent+'%';progress.setAttribute('aria-valuenow',String(d.achievement.progressPercent));progress.setAttribute('aria-valuetext',d.goal?percent(d.achievement.percent):'목표 미설정');
    el('dfErpGoalNote').textContent=goalsReady?'세금계산서 발급금액 기준 · 부가세 포함':goalsError?'목표 설정을 사용하려면 71번 SQL을 먼저 적용해주세요.':'목표 매출을 불러오는 중입니다.';
    el('dfErpGoalEdit').textContent=d.goal?'목표 수정':'목표 설정';el('dfErpGoalEdit').disabled=!goalsReady||!permit(goals.some(g=>String(g.goal_year)===dashboardYear)?'update':'create');
    el('dfErpReceivableRate').textContent=percent(d.receivable.ratePercent);el('dfErpDue').textContent=money(d.receivable.due);el('dfErpCumulativeIssued').textContent=money(d.receivable.issuedThroughYear);el('dfErpDueCustomerCount').textContent=d.receivable.customerCount+'개 업체';el('dfErpRateBasis').textContent=dashboardYear+'년 말까지 누적 발급금액 대비 · 자동 기준과 수동 확인분 반영'+(d.review.provisional?' · 집계 확인 필요':'');
    el('dfErpInvoiceCount').textContent=d.annual.invoiceCount.toLocaleString()+'건';el('dfErpPaid').textContent=money(d.annual.paid);el('dfErpUnmatched').textContent=d.unmatched.count.toLocaleString()+'건';el('dfErpPendingAmount').textContent=money(d.unmatched.amount);el('dfErpAdvance').textContent=money(d.receivable.unallocated);
    const maximum=Math.max(1,...d.months.flatMap(m=>[m.issued,m.paid]));el('dfErpMonthlyChart').innerHTML=d.months.map(m=>`<div class="erp-month-column" title="${m.month} · 발급 ${money(m.issued)} · 수금 반영 ${money(m.paid)} · 미반영 ${money(m.unallocated)}"><div class="erp-bars"><span style="height:${Math.max(0,m.issued)/maximum*100}%"></span><span style="height:${Math.max(0,m.paid)/maximum*100}%"></span></div><small>${Number(m.month.slice(5))}월</small></div>`).join('');
    el('dfErpCompanySummary').textContent=`등록 ${state.customers.length.toLocaleString()}개 업체 · 계산서·입금·비고를 월별로 확인하세요.`;
    const groups=duplicateGroups(),banner=el('dfErpIntegrityAlert');banner.hidden=!groups.length;banner.querySelector('span').textContent=`확인이 필요한 입금 ${groups.length}묶음 · 집계 확인 필요`;
    el('dfErpMatchAlert').hidden=!state.payments.some(p=>p.status==='pending'||isArchivedBank(p));const pendingCount=state.payments.filter(p=>p.status==='pending'&&!manualBankHeld(p)).length,heldCount=state.payments.filter(manualBankHeld).length;el('dfErpUnmatched').title=heldCount?`전체 확인 대상에 직접등록 입금과 대조할 통장 내역 ${heldCount}건이 포함됩니다. 대조 대기 통장 금액은 수금에 중복 반영하지 않습니다.`:'';el('dfErpPendingAmount').title=el('dfErpUnmatched').title;el('dfErpMatchAlert').querySelector('span').textContent=heldCount?`직접등록 입금·통장 내역 대조 ${heldCount}건${pendingCount?' · 업체 연결 확인 '+pendingCount+'건':''}`:pendingCount?`업체 연결 확인 ${pendingCount}건 · 매출 외 거래는 별도로 보관합니다.`:'제외·매출 외 보관에서 통장 원본과 제외 사유를 확인할 수 있습니다.';
  }
  function openModal(id,html){
    let modal=el(id);if(!modal){modal=document.createElement('div');modal.id=id;document.body.appendChild(modal);}
    const old=modalStack.indexOf(modal);if(old>=0)modalStack.splice(old,1);
    if(!modalStack.length&&!modalOverflow){modalOverflow={body:document.body.style.overflow,html:document.documentElement.style.overflow};document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden';}
    modal.className='company-modal-backdrop df-erp-overlay';modal.hidden=false;modal.style.display='flex';modal.style.zIndex=String(140100+modalStack.length*10);modal.innerHTML=html;modalStack.push(modal);
    const opener=document.activeElement,dialog=modal.querySelector('.company-modal');dialog?.setAttribute('role','dialog');dialog?.setAttribute('aria-modal','true');dialog?.setAttribute('aria-label',dialog.querySelector('h2')?.textContent||'ERP');dialog?.setAttribute('tabindex','-1');
    const close=()=>{const i=modalStack.indexOf(modal);if(i>=0)modalStack.splice(i,1);modal.hidden=true;modal.style.display='none';if(!modalStack.length&&modalOverflow){document.body.style.overflow=modalOverflow.body;document.documentElement.style.overflow=modalOverflow.html;modalOverflow=null;}if(opener?.isConnected&&typeof opener.focus==='function')opener.focus();};
    modal._erpClose=close;modal._erpRequestClose=close;modal.querySelector('.company-modal-close')?.addEventListener('click',()=>modal._erpRequestClose());modal.onclick=e=>{if(e.target===modal)modal._erpRequestClose();};
    if(!modal.dataset.erpBound){modal.dataset.erpBound='1';modal.addEventListener('click',e=>{if(e.target===modal)modal._erpRequestClose?.();});modal.addEventListener('wheel',e=>{if(e.target===modal)e.preventDefault();},{passive:false});}
    setTimeout(()=>{if(!modal.hidden)(modal.querySelector('button,input,select,textarea')||dialog)?.focus();},0);
    return {modal,close};
  }
  document.addEventListener('keydown',event=>{const modal=modalStack.at(-1);if(!modal||modal.hidden)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();modal._erpRequestClose?.();return;}if(event.key!=='Tab')return;const focusable=[...modal.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(x=>!x.disabled&&!x.hidden&&!x.closest('[hidden]')&&x.getClientRects().length);if(!focusable.length){event.preventDefault();modal.querySelector('[role="dialog"]')?.focus();return;}const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){event.preventDefault();last.focus();}else if(!event.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){event.preventDefault();first.focus();}},true);
  function ensureCompanies(){
    if(el('dfErpCompaniesModal'))return;
    const modal=document.createElement('div');modal.id='dfErpCompaniesModal';modal.className='company-modal-backdrop df-erp-overlay';modal.hidden=true;modal.style.display='none';modal.innerHTML=companiesMarkup();document.body.appendChild(modal);bindCompanies(modal);
  }
  function companiesMarkup(){return `<div class="company-modal erp-company-modal"><div class="company-modal-head"><div><h2>업체별 매출·수금</h2><small id="dfErpListCount">업체 목록</small></div><button type="button" class="company-modal-close" aria-label="업체 목록 닫기">×</button></div><div class="erp-modal-scroll"><div class="df-erp-toolbar"><select id="dfErpYear" aria-label="업체 목록 연도"><option value="all">전체 연도</option></select><select id="dfErpFilter" aria-label="수금 상태"><option value="all">전체 상태</option><option value="due">미수금만</option><option value="paid">입금완료</option><option value="excess">초과수금만</option></select><select id="dfErpSort" aria-label="업체 목록 정렬"><option value="date">최근 발급순</option><option value="due_desc">미수금 높은 순</option><option value="excess_desc">초과수금 높은 순</option><option value="company">업체명순</option></select><input id="dfErpSearch" type="search" placeholder="업체명 · 대표자 · 사업자번호 · 연락처 · 비고 검색" aria-label="업체 검색"><button type="button" class="company-btn secondary" id="dfErpPrintList">목록 인쇄</button></div><div class="df-erp-ledger" id="dfErpLedger"></div></div></div>`;}
  function bindCompanies(modal){
    ['dfErpYear','dfErpFilter','dfErpSort'].forEach(id=>el(id)?.addEventListener('change',render));el('dfErpSearch')?.addEventListener('input',render);el('dfErpPrintList')?.addEventListener('click',printCurrentList);
    el('dfErpLedger')?.addEventListener('click',event=>{const button=event.target.closest('[data-erp-open-detail]');if(button){detailModal(button.dataset.erpOpenDetail);return;}const row=event.target.closest('tr[data-erp-customer]');if(!row)return;if(event.target.closest('.erp-inline-save'))saveInlineCustomer(row.dataset.erpCustomer);if(event.target.closest('.erp-inline-reset'))resetCustomerDraft(row.dataset.erpCustomer);});
    el('dfErpLedger')?.addEventListener('input',event=>{const row=event.target.closest('tr[data-erp-customer]');if(!row)return;const name=event.target.classList.contains('erp-inline-phone')?'phone':event.target.classList.contains('erp-inline-note')?'note':'';if(name)editCustomerContact(row.dataset.erpCustomer,name,event.target.value);});
  }
  function openCompanies(filter){
    ensureCompanies();const values=['dfErpYear','dfErpFilter','dfErpSort','dfErpSearch'].map(id=>[id,el(id)?.value]);
    const {modal}=openModal('dfErpCompaniesModal',companiesMarkup());bindCompanies(modal);render();for(const [id,value] of values)if(el(id)&&value!==undefined)el(id).value=value;if(filter){el('dfErpFilter').value=filter;el('dfErpYear').value=dashboardYear;}render();
  }
  function goalModal(){
    if(!goalsReady)return alert('목표 설정 DB를 준비해주세요. 71번 SQL 전체 실행 후 새로고침하면 됩니다.');
    const year=dashboardYear,existing=goals.find(g=>String(g.goal_year)===year),action=existing?'update':'create';if(!requireAction(action))return;
    const actor=actorId(),client=dfSupabase,{modal,close}=openModal('dfErpGoalModal',`<div class="company-modal df-erp-entry-modal"><div class="company-modal-head"><div><h2>${year}년 목표 매출 설정</h2><small>세금계산서 발급금액 기준 · 부가세 포함</small></div><button type="button" class="company-modal-close">×</button></div><form class="df-erp-entry-form"><label class="wide">목표 금액 (원)<input name="goal" type="text" inputmode="numeric" value="${existing?.goal_amount?Number(existing.goal_amount).toLocaleString('ko-KR'):''}" placeholder="예: 500,000,000" required></label><p class="wide erp-goal-amount-preview" id="dfErpGoalAmountPreview" role="status" aria-live="polite"></p><p class="wide">연도별로 저장되며 PC·모바일에서 같은 목표를 사용합니다.</p><p class="wide" role="status" data-goal-error></p><div class="wide"><button type="submit" class="company-btn primary">목표 저장</button></div></form></div>`),form=modal.querySelector('form');
    const goalInput=DFErpGoalInput.bind(form.elements.goal,form.querySelector('#dfErpGoalAmountPreview'));
    form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('[type="submit"]');if(button.disabled)return;try{assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다. 다시 열어주세요.');if(!requireAction(action))return;const value=goalInput.value();if(value<0)throw Error('목표 금액은 0원 이상으로 입력해주세요.');button.disabled=true;const q=await client.rpc('df_erp_save_revenue_goal',{p_year:Number(year),p_amount:value,p_expected_updated_at:existing?.updated_at||null});if(q.error)throw q.error;assertActor(actor);if(client!==dfSupabase)throw Error('로그인 연결이 바뀌었습니다.');goals=goals.filter(g=>String(g.goal_year)!==year).concat(q.data);close();renderDashboard();setStatus(year+'년 목표 매출을 저장했습니다.');}catch(error){if(actor===actorId()){form.querySelector('[data-goal-error]').textContent=error.message;button.disabled=false;}}};
  }
  function stageFiles(files){
    if(importBusy){setStatus('업로드 처리 중입니다. 완료 후 파일을 추가해주세요.',true);return Promise.resolve();}
    if(!requireAction('upload')||!files?.length)return Promise.resolve();
    const batch=Array.from(files),actor=actorId(),epoch=stageEpoch;stagePending++;stageBusy=true;el('dfErpCommit').disabled=true;setStatus('파일 내용을 확인하고 종류를 구분하는 중...');
    stageQueue=stageQueue.catch(()=>{}).then(async()=>{
      try{assertActor(actor);if(epoch!==stageEpoch)return;const result=await DFErpFileRouter.route([...state.stagedInvoices,...state.stagedPayments,...batch]);assertActor(actor);if(epoch!==stageEpoch)return;state.stagedInvoices=result.invoices;state.stagedPayments=result.payments;staged();setStatus(`계산서 ${result.invoices.length}개 · 입출금 ${result.payments.length}개 선택됨${result.duplicates.length?' · 같은 파일 중복 선택 제외 '+result.duplicates.length+'개':''}`);}
      catch(error){if(actor===actorId()&&epoch===stageEpoch)setStatus('파일 선택 확인: '+error.message,true);}
      finally{stagePending--;stageBusy=stagePending>0;el('dfErpCommit').disabled=stageBusy||!permit('upload');}
    });return stageQueue;
  }
  document.addEventListener('df:menu-permissions-changed',()=>{
    if(loadedActor&&(loadedActor!==actorId()||!permit('view'))){loadEpoch++;stageEpoch++;stageBusy=false;customerDrafts.clear();state.customers=[];state.invoices=[];state.payments=[];state.aliases=[];state.stagedInvoices=[];state.stagedPayments=[];goals=[];goalsReady=false;loadedActor='';for(const modal of [...modalStack].reverse()){modal.dispatchEvent(new Event('df:erp-account-changed'));modal._erpClose?.();}staged();render();}
  });
  window.dfErpLoad=loadWhenReady;
  document.addEventListener('DOMContentLoaded',()=>{
    ensureCompanies();
    [['dfErpDrop','upload'],['dfErpFiles','upload'],['dfErpCommit','upload'],['dfErpAddItem','create']].forEach(([id,action])=>{const button=el(id);if(button){button.dataset.dfMenuModule='billing';button.dataset.dfMenuAction=action;button.dataset.dfMenuLegacy='true';}});window.DFMenuPermissions?.apply?.(document);
    el('dfViewBilling')?.style.removeProperty('display');
    el('dfErpRefresh')?.addEventListener('click',()=>loadWhenReady());el('dfErpDrop')?.addEventListener('click',()=>{if(!importBusy&&!stageBusy&&requireAction('upload'))el('dfErpFiles').click();});
    const drop=el('dfErpDrop'),uploadArea=el('dfErpUploadArea');
    const hasDropFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files')||Array.from(e.dataTransfer?.items||[]).some(x=>x.kind==='file')||!!e.dataTransfer?.files?.length;
    const canDrop=()=>!!actorId()&&!importBusy&&!stageBusy&&!drop?.disabled&&permit('upload');
    for(const type of ['dragenter','dragover'])uploadArea?.addEventListener(type,event=>{
      if(!hasDropFiles(event))return;
      event.preventDefault();const ready=canDrop();drop?.classList.toggle('dragover',ready);
      if(event.dataTransfer)event.dataTransfer.dropEffect=ready?'copy':'none';
    });
    uploadArea?.addEventListener('dragleave',event=>{if(!event.relatedTarget?.nodeType||!uploadArea.contains(event.relatedTarget))drop?.classList.remove('dragover');});
    uploadArea?.addEventListener('drop',event=>{
      if(!hasDropFiles(event))return;
      event.preventDefault();event.stopPropagation();drop?.classList.remove('dragover');
      if(!canDrop()){setStatus(importBusy||stageBusy?'파일 처리가 끝난 뒤 다시 끌어놓아 주세요.':'파일 업로드 권한을 확인해 주세요.',true);return;}
      const files=Array.from(event.dataTransfer?.files||[]);if(files.length)stageFiles(files);
    });
    el('dfErpFiles')?.addEventListener('change',event=>{const files=Array.from(event.target.files||[]);event.target.value='';stageFiles(files);});el('dfErpStaged')?.addEventListener('click',event=>{const button=event.target.closest('[data-stage-remove]');if(!button||importBusy||stageBusy)return;const [kind,i]=button.dataset.stageRemove.split(':');(kind==='invoice'?state.stagedInvoices:state.stagedPayments).splice(Number(i),1);staged();});
    el('dfErpCommit')?.addEventListener('click',commitStaged);el('dfErpAddItem')?.addEventListener('click',addItemModal);el('dfErpIntegrityOpen')?.addEventListener('click',erpAudit);el('dfErpOpenMatch')?.addEventListener('click',matchModal);el('dfErpGoalEdit')?.addEventListener('click',goalModal);el('dfErpOpenCompanies')?.addEventListener('click',()=>openCompanies());
    el('dfErpDashboardYear')?.addEventListener('change',event=>{dashboardYear=event.target.value;renderDashboard();});
    document.querySelector('[data-view="billing"]')?.addEventListener('click',()=>setTimeout(()=>loadWhenReady(),250));
    document.querySelector('[data-view="bid"]')?.addEventListener('click',()=>setTimeout(()=>{bidSuccess();polishBid()},500));el('dfBidRefresh')?.addEventListener('click',()=>setTimeout(()=>{bidSuccess();polishBid()},500));document.querySelectorAll('[data-menu-toggle]').forEach(button=>button.addEventListener('click',()=>button.closest('.df-nav-group')?.classList.toggle('open')));document.querySelectorAll('.df-nav-sub [data-view]').forEach(button=>button.addEventListener('click',()=>button.closest('.df-nav-group')?.classList.add('open')));const bidRate=el('dfBidAvg');if(bidRate)new MutationObserver(()=>{if(!document.querySelector('#dfBidList .df-bid-table')&&bidRate.textContent!==bidSuccessText)bidRate.textContent=bidSuccessText}).observe(bidRate,{childList:true,characterData:true,subtree:true});const bidList=el('dfBidList');if(bidList)new MutationObserver(polishBid).observe(bidList,{childList:true,subtree:true});new MutationObserver(polishBid).observe(document.body,{childList:true,subtree:true});
    staged();renderDashboard();setTimeout(()=>loadWhenReady(),800);setTimeout(polishBid,1200);window.DF_DIAG?.info('ERP-356','매출 목표·월별 거래·통합 업로드 화면 준비 완료');
  },{once:true});
})();
