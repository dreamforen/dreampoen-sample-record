/* DREAMFOREN Beta 2: contracts identify measurement sites by stable company IDs. */
(function(global){
  'use strict';
  const clean=v=>String(v??'').trim();
  const name=v=>clean(v).normalize('NFKC').toLowerCase().replace(/주식회사|\(주\)|㈜/g,'').replace(/[\s\-_/().,\[\]]+/g,'');
  const biz=v=>clean(v).replace(/\D/g,'');
  const address=v=>clean(v).normalize('NFKC').toLowerCase().replace(/^(서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원특별자치도|강원도|충청북도|충청남도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|제주특별자치도|제주도)/,s=>({'서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','강원도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라북도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주','제주도':'제주'}[s])).replace(/\s|[,()]/g,'');
  const esc=v=>clean(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let links=new Map(),editing=null,saving=false;
  let membership=null,readCache=null,readFlight=null,readGeneration=0;
  const jobs=new Map();
  function invalidate(){membership=null;}
  function invalidateReads(){readGeneration++;readCache=null;readFlight=null;invalidate();}
  function once(key,work){
    if(jobs.has(key))return jobs.get(key);
    const pending=Promise.resolve().then(work).finally(()=>{if(jobs.get(key)===pending)jobs.delete(key);});
    jobs.set(key,pending);return pending;
  }
  async function request(query,label='온라인 조회',timeout=15000){
    const controller=typeof AbortController!=='undefined'?new AbortController():null;
    if(controller&&typeof query.abortSignal==='function')query=query.abortSignal(controller.signal);
    let timer;
    try{return await Promise.race([Promise.resolve(query),new Promise((_,reject)=>{timer=setTimeout(()=>{
      const error=Error(label+' 응답이 지연되어 대기를 종료했습니다. 새로고침하여 처리 결과를 확인해주세요.');error.code='DF_TIMEOUT';
      reject(error);controller?.abort();
    },timeout);})]);}finally{clearTimeout(timer);}
  }
  function snapshot(force=false){
    const client=dfSupabase,user=clean(typeof dfCloudUser==='undefined'?'':dfCloudUser?.id);
    if(readFlight&&readFlight.client===client&&readFlight.user===user)return readFlight.promise;
    if(!force&&readCache&&readCache.client===client&&readCache.user===user&&Date.now()-readCache.at<5000)return Promise.resolve(readCache.data);
    const generation=readGeneration,flight={client,user,promise:null};
    flight.promise=Promise.all([dfV68FetchAll('contracts','*','contract_date'),dfV68FetchAll('contract_company_links','contract_id,company_id')]).then(([contracts,rows])=>{
      if(generation!==readGeneration)return snapshot();
      const data={contracts,links:rows};
      if(generation===readGeneration){setLinks(rows);readCache={client,user,data,at:Date.now()};}
      return data;
    }).finally(()=>{if(readFlight===flight)readFlight=null;});
    readFlight=flight;return flight.promise;
  }
  async function loadOperationalCompanies(){
    const client=dfSupabase,user=dfCloudUser?.id;
    if(!client||!user)return {ok:false,source:'none',count:0};
    const result=await request(DFContractMultiScope.request(client),'측정업체 목록 조회');
    if(client!==dfSupabase||user!==dfCloudUser?.id)return {ok:false,source:'session-changed',count:0};
    if(result.error)throw result.error;
    if(!Array.isArray(result.data)||result.data.some(r=>!r||typeof r.company_id!=='string'))throw Error('측정업체 목록 응답을 확인해주세요.');
    const ids=new Set(result.data.map(r=>r.company_id));
    const companies=(companyState.db?.Companies||[]).filter(c=>c.Active!==false&&ids.has(String(c.OnlineId||c.Id)));
    companyState.operationalScope={user,ids};companyState.contractCompanies=companies;
    dfV73ContractCompanyIds=new Set(companies.map(c=>String(c.Id)));
    const badge=document.getElementById('companyContractFilterState');if(badge)badge.textContent='계약진행 업체 · '+companies.length+'개 (측정업무 조회)';
    return {ok:true,source:'operational-scope',count:companies.length};
  }
  function refreshViews(){return once('refresh-views',async()=>{
    await new Promise(resolve=>setTimeout(resolve,0));
    invalidate();companyRender();syncSampleCompanySelectors(true);scheduleRenderAll();
  });}
  function site(row){
    const contract=row&&('target_name'in row||'requester_name'in row);
    const target=contract&&!!clean(row.target_name);
    return contract?{name:clean(target?row.target_name:row.requester_name),biz:biz(target?row.target_biz_no:row.requester_biz_no),address:address(target?row.target_address:row.requester_address)}:
      {name:clean(row?.name??row?.Name),biz:biz(row?.biz_no??row?.BizNo),address:address(row?.address??row?.Address)};
  }
  const online=c=>clean(c?.OnlineId||c?.id);
  const legacy=c=>clean(c?.legacy_id||c?.Id);
  const active=c=>!!c&&!c.ContractOnly&&c.active!==false&&c.Active!==false;
  function same(a,b){if(!a||!b)return false;if(online(a)&&online(b))return online(a)===online(b);return !!legacy(a)&&legacy(a)===legacy(b);}
  function compatible(a,b){
    const x=site(a),y=site(b);
    return !!name(x.name)&&name(x.name)===name(y.name)&&!(x.biz&&y.biz&&x.biz!==y.biz)&&!(x.address&&y.address&&x.address!==y.address);
  }
  function auto(contract,companies){
    const candidates=(companies||[]).filter(c=>active(c)&&compatible(contract,c));
    return {company:candidates.length===1?candidates[0]:null,candidates,state:candidates.length===1?'matched':candidates.length?'ambiguous':'unmatched'};
  }
  function explicitRef(r,knownLinks){
    const extra=r?.extra_data||{};
    if(clean(extra.site_company_id))return {kind:'id',value:clean(extra.site_company_id)};
    if(clean(extra.manual_company_legacy_id))return {kind:'legacy',value:clean(extra.manual_company_legacy_id)};
    const id=knownLinks instanceof Map?knownLinks.get(clean(r?.id)):Array.isArray(knownLinks)?knownLinks.find(l=>clean(l.contract_id)===clean(r?.id))?.company_id:links.get(clean(r?.id));
    return id?{kind:'id',value:clean(id)}:null;
  }
  function resolve(r,companies,knownLinks){
    const ref=explicitRef(r,knownLinks);
    if(ref){const c=(companies||[]).find(c=>(ref.kind==='id'?online(c):legacy(c))===ref.value);return c&&active(c)?c:null;}
    return auto(r,companies).company;
  }
  // Build once per list operation; never scan every company for every contract check.
  function resolver(companies,knownLinks){
    const ids=new Map(),legacies=new Map(),names=new Map();
    const linkMap=Array.isArray(knownLinks)?new Map(knownLinks.map(r=>[clean(r.contract_id),clean(r.company_id)])):knownLinks||links;
    for(const c of companies||[]){
      if(!active(c))continue;
      if(online(c)&&!ids.has(online(c)))ids.set(online(c),c);
      if(legacy(c)&&!legacies.has(legacy(c)))legacies.set(legacy(c),c);
      const s=site(c),key=name(s.name);if(!key)continue;
      if(!names.has(key))names.set(key,[]);names.get(key).push({c,s});
    }
    return r=>{
      const ref=explicitRef(r,linkMap);if(ref)return (ref.kind==='id'?ids:legacies).get(ref.value)||null;
      const s=site(r),candidates=(names.get(name(s.name))||[]).filter(x=>!(s.biz&&x.s.biz&&s.biz!==x.s.biz)&&!(s.address&&x.s.address&&s.address!==x.s.address));
      return candidates.length===1?candidates[0].c:null;
    };
  }
  // Extra plants are opt-in UUID references. The primary resolver remains the
  // authority for legacy callers and for whether this contract is usable.
  function additionalIds(r){
    const extra=r?.extra_data;
    if(extra?.site_group_version!==1||!Array.isArray(extra.additional_site_company_ids))return [];
    return [...new Set(extra.additional_site_company_ids.filter(v=>typeof v==='string').map(clean).filter(v=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v)))];
  }
  function hasMultipleSites(r){return additionalIds(r).length>0;}
  function resolverAll(companies,knownLinks){
    const primary=resolver(companies,knownLinks),ids=new Map();
    for(const c of companies||[])if(active(c)&&online(c)&&!ids.has(online(c)))ids.set(online(c),c);
    return r=>{
      const first=primary(r);if(!first)return [];
      const out=[first],used=new Set([online(first)].filter(Boolean));
      for(const id of additionalIds(r)){
        const c=ids.get(id);if(!c||used.has(id)||same(first,c))continue;
        used.add(id);out.push(c);
      }
      return out;
    };
  }
  function resolveAll(r,companies,knownLinks){return resolverAll(companies,knownLinks)(r);}
  function isCurrent(c,contracts,companies,predicate){
    if(!membership||membership.contracts!==contracts||membership.companies!==companies||membership.links!==links){
      const hit=resolverAll(companies),ids=new Set(),legacies=new Set();
      for(const r of contracts||[]){if(!predicate(r))continue;for(const x of hit(r)){if(online(x))ids.add(online(x));if(legacy(x))legacies.add(legacy(x));}}
      const next={contracts,companies,links,ids,legacies};membership=next;
      // Share within a render only; edits and the next event must see fresh values.
      setTimeout(()=>{if(membership===next)membership=null;},0);
    }
    return online(c)?membership.ids.has(online(c)):membership.legacies.has(legacy(c));
  }
  function setLinks(rows){links=new Map((rows||[]).map(r=>[clean(r.contract_id),clean(r.company_id)]));invalidate();}
  async function loadLinks(force=false){return (await snapshot(force)).links;}
  function forgetContract(id){links.delete(clean(id));invalidateReads();}
  function matches(c,r,companies){return resolveAll(r,companies?.length?companies:[c]).some(x=>same(c,x));}
  function findCompany(c,rows){
    if(clean(c?.OnlineId))return rows.find(r=>online(r)===clean(c.OnlineId)&&active(r))||null;
    const found=clean(c?.Id)&&rows.find(r=>(online(r)===clean(c.Id)||legacy(r)===clean(c.Id))&&active(r));
    if(found)return found;
    if(c?.ContractOnly){
      const contract=typeof dfV68ContractState!=='undefined'?dfV68ContractState.rows.find(r=>clean(r.id)===clean(c.ContractId)):null;
      return contract?resolve(contract,rows):null;
    }
    if(clean(c?.Id))return null;
    return auto(c,rows).company;
  }
  function related(payload,rows){const p=site(payload);return rows.filter(c=>active(c)&&((p.biz&&p.biz===site(c).biz)||name(p.name)===name(site(c).name)));}
  function choose(payload,rows,choice='',existing=null,rename=false,contracts=[]){
    if(choice==='__new__')return {create:true};
    let c=choice?rows.find(c=>online(c)===choice&&active(c)):resolve(existing||payload,rows);
    if(!c&&!choice&&!explicitRef(existing||payload))c=auto(payload,rows).company;
    if(choice&&!c)throw Error('선택한 사업장을 찾을 수 없습니다. 계약창을 다시 열어주세요.');
    if(!c&&explicitRef(existing||payload)&&!choice)throw Error('기존 연결 사업장을 찾지 못했습니다. 연결 사업장을 직접 선택해주세요.');
    if(!c){if(related(payload,rows).length)throw Error('사업자번호 또는 이름이 같은 사업장이 있습니다. 연결 사업장을 선택하거나 새 사업장으로 분리 등록해주세요.');return {create:true};}
    const p=site(payload),s=site(c),old=existing?resolve(existing,rows):null;
    const sameSite=!!(rename&&existing&&same(old,c));
    if(p.biz&&s.biz&&p.biz!==s.biz&&!sameSite)throw Error('선택한 사업장과 사업자번호가 다릅니다. 같은 사업장의 정정이면 업체정보 함께 적용을 선택해주세요.');
    let renameTo='';
    if(name(p.name)!==name(s.name)){
      if(!sameSite)throw Error('계약의 사업장명과 연결된 사업장명이 다릅니다. 같은 사업장의 변경이면 업체정보 함께 적용을 선택해주세요.');
      const oldName=name(site(existing).name),currentName=name(s.name);
      const hit=resolver(rows);
      const conflicts=contracts.filter(r=>clean(r.id)!==clean(existing.id)&&same(hit(r),c)&&!([oldName,currentName,name(p.name)].includes(name(site(r).name))));
      if(conflicts.length)throw Error('다른 이름의 계약도 이 사업장에 연결되어 있습니다. 상호를 덮어쓰지 않고 계약별 연결 사업장을 먼저 구분해주세요.');
      renameTo=p.name;
    }
    const companyChanges=sameSite&&global.DFContractEditor?global.DFContractEditor.changes(existing,payload,c):{};
    if(renameTo&&!companyChanges.name)throw Error('기존 계약과 업체현황의 상호가 이미 다릅니다. 사업장 연결과 변경할 이름을 다시 확인해주세요.');
    return {company:c,companyChanges};
  }
  async function createCompany(payload){
    const p=site(payload);if(!p.name)throw Error('사업장명을 입력해주세요.');
    const target=!!clean(payload.target_name),row={legacy_id:`company-web-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,name:p.name,address:clean(target?payload.target_address:payload.requester_address),biz_no:clean(target?payload.target_biz_no:payload.requester_biz_no),grade:payload.grade||'',cycle:'',measurement_items:[],measurement_history:[],tracking:{},active:true,extra_data:{CreatedFrom:'contract',CreatedAt:new Date().toISOString()}};
    const q=await request(dfSupabase.from('companies').insert(row).select('id,legacy_id,name,biz_no,address,active').single(),'사업장 등록');if(q.error)throw q.error;return q.data;
  }
  async function ensureCompany(payload){
    if(!dfSupabase||!dfCloudUser)return null;
    const rows=await dfV68FetchAll('companies','id,legacy_id,name,biz_no,address,active');
    const decision=choose(payload,rows);
    return online(decision.company||await createCompany(payload));
  }
  function linkExtra(extra,c){return {...(extra||{}),site_company_id:online(c),manual_company_legacy_id:legacy(c)||online(c),site_link_version:2,manual_company_linked_at:new Date().toISOString()};}
  async function linkTable(contractId,c){
    try{
      const q=await request(dfSupabase.from('contract_company_links').upsert({contract_id:contractId,company_id:online(c),linked_by:dfCloudUser.id,linked_at:new Date().toISOString()},{onConflict:'contract_id'}),'사업장 연결');
      if(!q.error)links.set(clean(contractId),online(c));return q.error;
    }catch(e){return e;}finally{invalidateReads();}
  }
  // Saving a facility may be the first time a contract has a real site. Bind
  // only an empty (or already identical) link, even across concurrent editors.
  async function persistFacilityLink(contract,c,isCurrent){
    const api=dfSupabase,actor=dfCloudUser?.id,id=online(c),key=contract.id;
    const changed=()=>Error('계약의 측정대상 또는 연결 사업장이 변경되었습니다. 계약현황을 확인한 뒤 다시 저장해주세요.');
    const check=()=>{if(!isCurrent()||!actor||dfSupabase!==api||dfCloudUser?.id!==actor)throw Error('로그인이 변경되어 계약 연결을 중단했습니다.');};
    const read=async(q,label)=>{check();const result=await request(q,label);check();if(result.error)throw result.error;return result.data;};
    const readParent=()=>read(api.from('contracts').select('*').eq('id',key).maybeSingle(),'계약 연결 확인');
    const readLink=()=>read(api.from('contract_company_links').select('contract_id,company_id').eq('contract_id',key).maybeSingle(),'계약 연결표 확인');
    const assertParent=parent=>{
      if(!parent||parent.id!==key||!compatible(parent,c)||!compatible(contract,parent))throw changed();
      const extra=parent.extra_data||{};
      if((extra.site_company_id&&extra.site_company_id!==id)||
         (extra.manual_company_legacy_id&&![legacy(c),id].includes(extra.manual_company_legacy_id)))throw changed();
    };
    const [parent,prior]=await Promise.all([readParent(),readLink()]);
    assertParent(parent);if(prior&&prior.company_id!==id)throw changed();
    if(parent.extra_data?.site_company_id!==id){
      let q=api.from('contracts').update({extra_data:linkExtra(parent.extra_data,c)}).eq('id',key);
      if(parent.updated_at)q=q.eq('updated_at',parent.updated_at);
      q=parent.extra_data==null?q.is('extra_data',null):q.eq('extra_data',JSON.stringify(parent.extra_data));
      for(const field of ['target_name','target_address','target_biz_no','requester_name','requester_address','requester_biz_no']){
        if(Object.hasOwn(parent,field))q=parent[field]==null?q.is(field,null):q.eq(field,parent[field]);
      }
      const saved=await read(q.select('*').maybeSingle(),'계약 사업장 연결 저장');
      const verified=saved||await readParent();
      assertParent(verified);if(verified.extra_data?.site_company_id!==id)throw changed();
    }
    if(!prior){
      try{
        const saved=await read(api.from('contract_company_links').insert({contract_id:key,company_id:id,linked_by:actor,linked_at:new Date().toISOString()}).select('contract_id,company_id').single(),'계약 연결표 저장');
        if(saved?.contract_id!==key||saved.company_id!==id)throw changed();
      }catch(error){
        const other=await readLink();if(other?.company_id!==id)throw (other?changed():error);
      }
    }
    const confirmed=await readParent();assertParent(confirmed);
    if(confirmed.extra_data?.site_company_id!==id)throw changed();
    contract.extra_data=confirmed.extra_data;links.set(clean(key),id);invalidateReads();
  }
  async function persistLink(contract,c,options){
    if(!dfMenuRequire('contract','update',dfV68IsAdmin()))throw Error('사업장 연결 수정 권한이 없습니다.');
    if(!contract?.id||!online(c))throw Error('계약과 연결 사업장을 다시 선택해주세요.');
    if(options?.isCurrent)return persistFacilityLink(contract,c,options.isCurrent);
    const fresh=await request(dfSupabase.from('contracts').select('*').eq('id',contract.id).single(),'계약 조회');if(fresh.error)throw fresh.error;
    const extra=linkExtra(fresh.data.extra_data,c);
    const q=await request(dfSupabase.from('contracts').update({extra_data:extra}).eq('id',contract.id),'사업장 연결 저장');if(q.error)throw q.error;invalidateReads();
    contract.extra_data=extra;
    const error=await linkTable(contract.id,c);
    if(error)global.DF_DIAG?.warn('CONTRACT-SITE-LINK','계약의 사업장 연결은 저장됨 · 연결표 갱신 재시도 필요',error.message);
    return error;
  }
  function controls(){const root=document.getElementById('dfContractSiteSection');return root?{root,select:root.querySelector('select'),rename:root.querySelector('[data-site-rename]'),note:root.querySelector('[data-site-note]')}:null;}
  async function mount(existing){
    const body=document.getElementById('contractModalBody');if(!body)return;
    const state={existing,ready:false};editing=state;
    const section=document.createElement('section');section.id='dfContractSiteSection';section.className='contract-editor-section df-contract-site-section';
    section.innerHTML='<div class="df-site-bar"><span>이 계약의 업체</span><b data-site-name>불러오는 중…</b><small data-site-count></small><button type="button" class="company-btn secondary" data-site-open>업체 연결 바꾸기</button></div><div class="df-site-pop" data-site-pop hidden><div class="df-site-pop-box" role="dialog" aria-modal="true"><div class="df-site-pop-head"><h3>업체 연결</h3><button type="button" class="company-btn" data-site-close>확인</button></div><details data-site-connection open><summary>이 계약의 업체 <small data-site-summary>불러오는 중…</small></summary><p class="df-site-help">계약서의 사업장이 업체현황의 어느 업체와 이어지는지 정하는 곳입니다. 보통은 건드리지 않아도 자동으로 이어집니다.</p><label>다른 업체로 바꾸려면 검색<input type="search" data-site-search placeholder="업체 이름 · 사업자번호 · 주소"></label><label>대표 업체<select disabled><option value="">사업장 불러오는 중…</option></select></label><p data-site-note role="status"></p></details><label class="df-site-rename"><input type="checkbox" data-site-rename><span><b>업체현황에도 같이 바꾸기</b><small>이 계약에서 이름·주소·사업자번호를 고치면, 연결된 업체 정보도 같은 내용으로 바뀝니다.</small></span></label><button type="button" class="company-btn secondary df-site-match-btn" data-site-match>업체 연결 점검 열기</button></div></div>';
    body.querySelector('.contract-editor-actions')?.before(section);
    try{
      const [rows]=await Promise.all([dfV68FetchAll('companies','id,legacy_id,name,biz_no,address,active,updated_at'),loadLinks()]);
      if(editing!==state||!section.isConnected)return;
      state.rows=rows;state.ready=true;
      const c=resolve(existing,rows),select=section.querySelector('select'),search=section.querySelector('[data-site-search]');
      const can=dfMenuCan('contract',existing?.id?'update':'create',dfV68IsAdmin());
      const label=c=>`${c.name} · ${c.biz_no||'사업자번호 없음'} · ${c.address||'주소 없음'}`;
      const draw=()=>{const selected=select.value,q=name(search.value);select.innerHTML='<option value="">자동으로 찾기 (이름·주소가 같은 업체)</option><option value="__new__">+ 새 업체로 등록</option>'+rows.filter(c=>active(c)&&(online(c)===selected||!q||name(label(c)).includes(q))).map(c=>`<option value="${esc(online(c))}">${esc(label(c))}</option>`).join('');select.value=selected;};
      draw();select.value=c?online(c):'';search.oninput=draw;
      section.querySelectorAll('input,select').forEach(el=>el.disabled=!can);
      const sameSiteBox=section.querySelector('[data-site-rename]');
      sameSiteBox.checked=!!existing?.id&&!!c&&dfMenuCan('company','update',dfV68IsAdmin());
      sameSiteBox.disabled=!existing?.id||!can||!dfMenuCan('company','update',dfV68IsAdmin());
      if(!existing)section.querySelector('.df-site-rename').hidden=true;
      section.querySelector('[data-site-summary]').textContent=c?c.name:'연결 안 됨 — 확인 필요';
      const pop=section.querySelector('[data-site-pop]'),bar=()=>{const x=rows.find(r=>online(r)===select.value)||(select.value==='__new__'?null:c);section.querySelector('[data-site-name]').textContent=select.value==='__new__'?'새 업체로 등록':x?x.name:'연결 안 됨 — 확인 필요';const n=section.querySelectorAll('[data-additional-entry]').length;section.querySelector('[data-site-count]').textContent=n?'+ 다른 공장 '+n+'곳':'';section.querySelector('[data-site-name]').classList.toggle('bad',!x&&select.value!=='__new__');};
      section.querySelector('[data-site-open]').addEventListener('click',()=>{pop.hidden=false;});
      section.querySelector('[data-site-close]').addEventListener('click',()=>{pop.hidden=true;bar();});
      pop.addEventListener('click',e=>{if(e.target===pop){pop.hidden=true;bar();}});
      state.bar=bar;bar();
      section.querySelector('[data-site-connection]').open=true;section.querySelector('[data-site-match]')?.addEventListener('click',()=>global.DF_MATCH_CENTER?.open({contractId:existing?.id}));section.querySelector('[data-site-open]').disabled=!can;
      const hit=resolver(rows);
      const refresh=()=>{const x=rows.find(c=>online(c)===select.value),p=dfV70CollectContractForm(existing),similar=related(p,rows),note=section.querySelector('[data-site-note]');
        const shared=x?(typeof dfV68ContractState!=='undefined'?dfV68ContractState.rows:[]).filter(r=>clean(r.id)!==clean(existing?.id)&&same(hit(r),x)&&name(site(r).name)!==name(site(p).name)):[];
        note.textContent=select.value==='__new__'?'새 업체를 만들어 이 계약에 연결합니다. 기존 업체의 설비·측정 기록은 옮겨지지 않습니다.':x?`연결된 업체: ${label(x)}${name(site(p).name)!==name(site(x).name)?' — 계약서의 이름과 달라요. 맞는지 확인해 주세요.':''}${shared.length?' — 이 업체에 다른 이름의 계약이 '+shared.length+'건 더 있어요.':''}`:similar.length?'이름이나 번호가 같은 업체가 있어요. 위에서 맞는 업체를 골라 주세요.':'같은 업체가 있으면 자동으로 이어지고, 없으면 새 업체로 등록됩니다.';};
      select.onchange=()=>{section.dataset.siteChanged='true';sameSiteBox.checked=false;refresh();const cycle=document.getElementById('v1203ContractCycleSection');if(cycle)cycle.querySelectorAll('button,input').forEach(el=>el.disabled=true);};
      ['ct_target_name','ct_target_biz_no','ct_target_address','ct_requester_name'].forEach(id=>document.getElementById(id)?.addEventListener('input',refresh));refresh();
      global.DFContractMultiSites?.mount({section,existing,rows,can,primarySelect:select});state.bar?.();
      const additions=section.querySelector('[data-additional-sites]');
      if(additions)section.querySelector('[data-site-connection]').append(additions);
    }catch(e){if(editing===state){section.querySelector('[data-site-note]').textContent='사업장 연결을 불러오지 못했습니다. 계약창을 다시 열어주세요. '+e.message;}}
  }
  async function save(existing){
    if(saving)return;
    if(!dfSupabase||!dfCloudUser||!dfMenuRequire('contract',existing?.id?'update':'create',dfV68IsAdmin()))return;
    const ui=controls();if(!editing?.ready||!ui){alert('사업장 연결을 먼저 불러와야 합니다. 계약창을 다시 열어주세요.');return;}
    const state=editing,choice=ui.select.value,rename=ui.rename.checked,api=dfSupabase,actor=clean(dfCloudUser.id);
    const payload=dfV70CollectContractForm(existing);if(!site(payload).name){alert('의뢰기관명 또는 측정대상 사업장을 입력해주세요.');return;}
    if(payload.start_date&&payload.end_date&&payload.end_date<payload.start_date){alert('과업 종료일은 시작일 이후로 입력해주세요.');return;}
    saving=true;const button=document.getElementById('contractEditSave');if(button)button.disabled=true;
    const lockedControls=[...document.getElementById('contractModalBody').querySelectorAll('input,textarea,select,button')].map(el=>[el,el.disabled]);
    lockedControls.forEach(([el])=>el.disabled=true);
    let saved=null,created=null;
    try{
      const [rows,currentSnapshot]=await Promise.all([dfV68FetchAll('companies','id,legacy_id,name,biz_no,address,active,updated_at'),snapshot(true)]);
      const contracts=currentSnapshot.contracts;
      const assert=()=>{if(editing!==state||!ui.root.isConnected||document.getElementById('contractModal')?.hidden||api!==dfSupabase||actor!==clean(dfCloudUser?.id))throw Error('계약창 또는 로그인이 변경되어 저장을 중단했습니다.');};
      assert();
      const current=existing?.id?contracts.find(r=>clean(r.id)===clean(existing.id)):null;
      if(existing?.id&&!current)throw Error('계약이 삭제되었거나 조회되지 않습니다. 계약목록을 새로고침해주세요.');
      const ownRetry=!!state.changeEvent&&current?.extra_data?.company_identity_last_change_v421?.event_id===state.changeEvent;
      if(current&&existing.updated_at&&current.updated_at!==existing.updated_at&&!ownRetry)throw Error('다른 곳에서 계약이 변경되었습니다. 계약창을 다시 열어 최신 내용으로 수정해주세요.');
      const decision=choose(payload,rows,choice,current,rename,contracts.filter(r=>typeof dfV73ContractIsCurrent!=='function'||dfV73ContractIsCurrent(r)));
      const factoryPatch=global.DFContractMultiSites?.collect({section:ui.root,current,primary:decision.company,rows});
      if(!current&&existing?.extra_data?.contract_renewal_v441){
        if(!global.DFContractRenewal?.beforeSave)throw Error('계약 연장 기능을 다시 불러온 뒤 저장해주세요.');
        await global.DFContractRenewal.beforeSave(existing,{...payload,extra_data:{...payload.extra_data,...factoryPatch}},decision.company);assert();
      }
      const c=decision.company||(created=await createCompany(payload));
      if(created&&editing===state){state.rows.push(created);const option=document.createElement('option');option.value=online(c);option.textContent=c.name+' · '+(c.address||'주소 없음');ui.select.appendChild(option);ui.select.value=online(c);}
      payload.extra_data=linkExtra({...current?.extra_data,...payload.extra_data,...factoryPatch},c);
      if(current&&Object.keys(decision.companyChanges||{}).length){
        if(!dfMenuCan('company','update',dfV68IsAdmin()))throw Error('연결된 업체정보 수정 권한이 필요합니다.');
        if(!same(resolve(current,state.rows),c)||state.existing?.id!==current.id)throw Error('현재 연결된 같은 사업장만 변경할 수 있습니다.');
        if(factoryPatch)throw Error('공장 연결 변경을 먼저 계약에 저장한 뒤 업체정보를 변경해주세요.');
        const old=state.rows.find(x=>same(x,c));
        if(!old||['name','address','biz_no','updated_at'].some(k=>old[k]!==c[k]))throw Error('업체정보가 다른 곳에서 변경되었습니다. 계약창을 다시 열어 확인해주세요.');
        for(const [key,value] of Object.entries(decision.companyChanges))if(!clean(value))throw Error('업체명·주소·사업자번호는 비울 수 없습니다.');
        if(decision.companyChanges.biz_no&&!/^\d{10}$/.test(biz(decision.companyChanges.biz_no)))throw Error('사업자번호는 숫자 10자리로 입력해주세요.');
        const confirmed=await global.DFContractEditor.review({before:current,after:payload,company:c,patch:decision.companyChanges});
        if(!confirmed)return;assert();
        const event=state.changeEvent||global.crypto.randomUUID();state.changeEvent=event;
        const result=await request(api.rpc('df_contract_company_change_v421',{
          p_contract_id:current.id,p_company_id:online(c),p_expected_contract:current,
          p_expected_company:Object.fromEntries(['id','name','address','biz_no','updated_at'].map(k=>[k,c[k]??null])),
          p_contract_changes:payload,p_company_changes:decision.companyChanges,p_event_id:event
        }),'계약·업체정보 함께 저장');
        if(result.error){
          if(['PGRST202','42883'].includes(result.error.code)&&/df_contract_company_change_v421/.test(result.error.message||''))throw Error('01_contract_company_change.sql을 적용한 뒤 다시 저장해주세요. 계약과 업체정보는 변경하지 않았습니다.');
          throw result.error;
        }
        assert();
        if(result.data?.event_id!==event||clean(result.data?.contract?.id)!==clean(current.id)||clean(result.data?.company?.id)!==online(c)||
          Object.entries(decision.companyChanges).some(([key,value])=>result.data.company[key]!==value))throw Error('계약·업체정보 저장 결과를 확인하지 못했습니다. 다시 열어 확인해주세요.');
        saved=result.data.contract;
      }else{
        let query=current?api.from('contracts').update(payload).eq('id',current.id):api.from('contracts').insert(payload);
        if(current?.updated_at)query=query.eq('updated_at',current.updated_at);
        const q=await request(query.select('*').single(),'계약 저장');if(q.error)throw q.error;saved=q.data;if(saved?.id)invalidateReads();assert();
      }
      if(!saved?.id)throw Error('계약 저장 결과를 확인하지 못했습니다.');
      invalidateReads();
      const warnings=[];
      if(!current&&existing?.extra_data?.contract_renewal_v441&&global.DFContractRenewal?.afterSaved){
        try{const renewal=await global.DFContractRenewal.afterSaved(saved,existing);if(renewal?.contract?.id===saved.id)saved=renewal.contract;warnings.push(...(renewal?.warnings||[]));}
        catch(error){warnings.push('연장 계약은 저장됐습니다. 시설별 측정주기는 계약을 다시 열어 확인해주세요. '+(error.message||error));}
      }
      assert();
      const linkError=await linkTable(saved.id,c);if(linkError)warnings.push('계약의 연결은 저장됐지만 연결표 갱신에 실패했습니다. 다음 저장 시 다시 반영됩니다.');
      global.DF_CONTRACT_NUMBER_SYNC?.acceptSaved(saved);
      dfV68ContractState.loaded=false;dfV68ContractState.selectedId=saved.id;
      if(editing===state){dfV69CloseContractModal();editing=null;}
      try{if(await dfV70RefreshCompaniesOnline(false)===false)throw Error('refresh failed');await dfV68LoadContracts();}catch(e){warnings.push('화면 새로고침에 실패했습니다. 새로고침 후 저장 내용을 확인해주세요.');}
      alert((current?'계약내용과 연결 사업장을 수정했습니다.':'새 계약과 연결 사업장을 저장했습니다.')+(warnings.length?'\n'+warnings.join('\n'):''));
      return saved;
    }catch(e){alert((saved?'계약은 저장됐지만 후속 처리 중 오류가 발생했습니다.\n':'계약 저장 실패\n')+e.message+(created&&!saved?'\n새 사업장은 등록됐습니다. 선택된 사업장으로 다시 저장하면 됩니다.':''));}
    finally{saving=false;lockedControls.forEach(([el,disabled])=>{if(el.isConnected)el.disabled=disabled;});if(button)button.disabled=false;}
  }
  async function review(){
    if(!dfMenuRequire('contract','view',dfV68IsAdmin()))return;
    await dfV68LoadContracts(true);const rows=await dfV68FetchAll('companies','id,legacy_id,name,biz_no,address,active');await loadLinks();
    const contracts=dfV68ContractState.rows.filter(dfV73ContractIsCurrent);
    let modal=document.getElementById('dfContractSiteReview');if(!modal){modal=document.createElement('div');modal.id='dfContractSiteReview';modal.className='company-modal-backdrop';document.body.appendChild(modal);}
    modal.hidden=false;modal.style.display='flex';
    const hit=resolver(rows),groups=new Map();
    const records=contracts.map(r=>{const c=hit(r),s=site(r);if(c){const key=online(c)||legacy(c);if(!groups.has(key))groups.set(key,new Set());groups.get(key).add(name(s.name));}return {r,c,s,issue:!c||!compatible(r,c)};});
    records.forEach(x=>{if(x.c&&groups.get(online(x.c)||legacy(x.c)).size>1)x.issue=true;});
    records.sort((a,b)=>Number(b.issue)-Number(a.issue));
    modal.innerHTML=`<div class="company-modal df-site-review-panel"><div class="company-modal-head"><h2>계약별 사업장 연결 확인</h2><button type="button" class="company-modal-close">×</button></div><p>현재계약 ${records.length}건 · 연결 확인 필요 ${records.filter(x=>x.issue).length}건</p><input type="search" placeholder="계약번호 · 사업장명 · 사업자번호 · 주소 검색"><div class="df-site-review-list">${records.map(({r,c,issue,s})=>`<article data-site-contract="${esc(r.id)}" data-site-search-text="${esc(name([r.contract_no,s.name,s.biz,s.address,c?.name,c?.address].join(' ')))}"><div><strong>${esc(s.name)}</strong><small>${esc(r.contract_no)} · ${esc(s.biz)} · ${esc(r.target_address||r.requester_address)}</small><span>연결: ${esc(c?.name||'미연결')} · ${esc(c?.address||'')}</span><b>${issue?'연결 확인 필요':'사업장 연결됨'}</b></div><button type="button" class="company-btn secondary">연결 수정</button></article>`).join('')}</div></div>`;
    modal.querySelector('.company-modal-close').onclick=()=>{modal.hidden=true;modal.style.display='none';};
    modal.querySelector('input').oninput=e=>modal.querySelectorAll('[data-site-contract]').forEach(el=>el.hidden=!el.dataset.siteSearchText.includes(name(e.target.value)));
    modal.querySelectorAll('[data-site-contract]').forEach(el=>el.querySelector('button').onclick=()=>{modal.hidden=true;modal.style.display='none';dfV70OpenContractEditor(contracts.find(r=>clean(r.id)===el.dataset.siteContract));});
  }
  function init(){const host=document.getElementById('v12012ContractDiff');if(host&&!document.getElementById('dfContractSiteReviewBtn')){const b=document.createElement('button');b.type='button';b.id='dfContractSiteReviewBtn';b.className='company-btn secondary';b.textContent='사업장 연결 확인';b.onclick=()=>review().catch(e=>alert('사업장 연결 조회 실패\n'+e.message));host.after(b);}}
  if(global.document)document.addEventListener('df:menu-permissions-changed',function(event){
    if(event.detail?.status!=='ready'||!companyState?.db||!dfCloudUser)return;
    if(!['company','sample','schedule','navigation'].some(m=>dfMenuCan(m,'view',true)))return;
    dfV73BuildCompanyStatusFromContracts().then(()=>refreshViews()).catch(e=>global.DF_DIAG?.warn('STAFF-COMPANY-READ','업체 조회 재시도 실패',e.message));
  });
  global.DFContractSites={site,name,biz,address,online,legacy,same,compatible,auto,resolve,resolver,additionalIds,hasMultipleSites,resolveAll,resolverAll,isCurrent,invalidate,invalidateReads,once,request,snapshot,loadOperationalCompanies,refreshViews,forgetContract,matches,findCompany,setLinks,loadLinks,explicitRef,choose,ensureCompany,linkExtra,persistLink,mount,save,review};
  if(typeof module!=='undefined'&&module.exports)module.exports=global.DFContractSites;
  if(global.document){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,500),{once:true});else init();}
})(typeof window!=='undefined'?window:globalThis);

