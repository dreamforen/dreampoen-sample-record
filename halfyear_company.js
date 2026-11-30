/* 반기보고서 업체현황 정보: 식별자 확인 → 변경검토 → 서버 원자반영. */
(function(global){
  'use strict';
  const VERSION='Beta 3.9.9';
  const FIELD_LABELS={company_name:'보고서 업체명',site_class:'사업장 종',local_authority:'제출 지자체',representative:'대표자',manager:'환경기술인',phone:'연락처',address:'사업장 소재지',operating_hours:'일일 가동시간',facility_class:'시설 종'};
  const COMPANY_FIELDS=['company_name','site_class','local_authority','representative','manager','phone','address'];
  const FACILITY_FIELDS=['operating_hours','facility_class'];
  const state={options:{},companies:[],facilities:[],loaded:false,promise:null,error:'',plans:new Map(),sequence:0};
  let catalogGeneration=0,adoptionSerial=0,catalogContext=null,adoptedContext=null,pendingContext=null;
  let activeEditor=null,editorObserver=null,observedBody=null,editorMountQueued=false,permissionBound=false;
  const facilityEditors=new WeakMap();
  let companyIndex=new Map(),facilityIndex=new Map();
  const str=v=>String(v??'').trim();
  const clone=v=>JSON.parse(JSON.stringify(v));
  const esc=v=>str(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const present=v=>v!==null&&v!==undefined&&str(v)!=='';
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function database(){return state.options.database||(typeof dfSupabase!=='undefined'?dfSupabase:null);}
  function canUpdate(){const p=typeof dfCloudProfile!=='undefined'?dfCloudProfile:{},legacy=p?.active!==false&&['admin','관리자'].includes(str(p?.role).toLowerCase());return global.DFMenuPermissions?global.DFMenuPermissions.can('company','update',legacy):legacy;}
  function localCompanies(){const src=state.options.companies;return (typeof src==='function'?src():src)||(typeof companyState!=='undefined'?companyState?.db?.Companies:[])||[];}
  function configure(options={}){
    if(options.database&&state.options.database&&options.database!==state.options.database){catalogGeneration++;catalogContext=null;adoptedContext=null;state.loaded=false;state.companies=[];state.facilities=[];state.plans.clear();rebuildIndexes();}
    state.options={...state.options,...options};return api;
  }
  async function readAll(table,columns){
    const db=database();if(!db)throw Error('온라인 DB에 연결되어 있지 않습니다.');
    const rows=[];
    for(let start=0;;start+=1000){
      const {data,error}=await db.from(table).select(columns).order('id',{ascending:true}).range(start,start+999);
      if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break;
    }
    return rows;
  }
  function ensureCatalogContext(){
    const changedPending=pendingContext&&!sameContext(pendingContext);
    if(!(catalogContext&&!sameContext(catalogContext))&&!changedPending)return true;
    catalogGeneration++;catalogContext=null;adoptedContext=null;state.loaded=false;state.companies=[];state.facilities=[];state.plans.clear();rebuildIndexes();
    // A request from the previous session may finish later; it must neither
    // block this account's read nor clear its independent in-flight request.
    if(changedPending){state.promise=null;pendingContext=null;}
    return false;
  }
  async function load(force=false){
    ensureCatalogContext();
    // A verified master pull may finish while an older profile-only read is
    // still in flight. Its adopted snapshot is already ready for view callers.
    if(state.loaded&&!force&&adoptedContext&&sameContext(adoptedContext)){hydrate();return snapshot();}
    if(state.promise){
      if(!force)return state.promise;
      // 일반 업체수정 직후의 새로고침은 수정 이전에 시작한 조회결과로 대체하지 않습니다.
      try{await state.promise;}catch(error){}
      return load(true);
    }
    if(state.loaded&&!force&&catalogContext&&sameContext(catalogContext)){hydrate();return snapshot();}
    const context=profileContext(),generation=catalogGeneration;
    adoptedContext=null;pendingContext=context;
    const promise=(async()=>{
      try{
        const result=await Promise.all([
          readAll('companies','id,legacy_id,name,address,representative,environment_manager,phone,industry,grade,active,halfyear_profile,updated_at'),
          readAll('facilities','*')
        ]);
        if(!sameContext(context))throw Error('조회 중 로그인이 변경되었습니다.');
        if(generation!==catalogGeneration){if(state.loaded&&catalogContext&&sameContext(catalogContext))return snapshot();throw Error('업체정보 조회 기준이 변경되었습니다. 다시 불러와주세요.');}
        state.companies=result[0];state.facilities=result[1];catalogContext=context;rebuildIndexes();state.loaded=true;state.error='';hydrate();return snapshot();
      }catch(error){
        if(generation!==catalogGeneration&&sameContext(context)&&state.loaded&&catalogContext&&sameContext(catalogContext))return snapshot();
        if(generation===catalogGeneration&&sameContext(context)){state.loaded=false;state.error=String(error.message||error);}
        throw Error('반기보고서 업체정보를 불러오지 못했습니다. 37번 SQL 적용 및 권한을 확인해 주세요. '+String(error.message||error));
      }
      finally{if(state.promise===promise){state.promise=null;pendingContext=null;}}
    })();state.promise=promise;return promise;
  }
  function snapshot(){return clone({companies:state.companies,facilities:state.facilities});}
  function adoptCatalog(companies,facilities,{client,userId}={}){
    const context=profileContext();
    if(!client||client!==context.client||client!==context.db||!str(userId)||str(userId)!==context.identity)return false;
    if(!Array.isArray(companies)||!companies.length||!Array.isArray(facilities))return false;
    const ids=new Set(),facilityIds=new Set();
    const profile=row=>Object.prototype.hasOwnProperty.call(row,'halfyear_profile')&&(row.halfyear_profile===null||!!row.halfyear_profile&&typeof row.halfyear_profile==='object'&&!Array.isArray(row.halfyear_profile));
    for(const row of companies){if(!row||typeof row!=='object'||!str(row.id)||ids.has(str(row.id))||!profile(row))return false;ids.add(str(row.id));}
    for(const row of facilities){if(!row||typeof row!=='object'||!str(row.id)||facilityIds.has(str(row.id))||!ids.has(str(row.company_id))||!profile(row))return false;facilityIds.add(str(row.id));}
    let incoming;
    try{incoming=clone({companies,facilities});}catch(_){return false;}
    // Adopt only a complete, verified same-account pull. Raw query results stay
    // detached so local model hydration cannot change the master's source rows.
    if(!sameContext(context))return false;
    ensureCatalogContext();
    catalogGeneration++;adoptionSerial++;catalogContext=context;adoptedContext=context;
    state.companies=incoming.companies;state.facilities=incoming.facilities;state.loaded=true;state.error='';rebuildIndexes();hydrate();return true;
  }
  function rebuildIndexes(){
    companyIndex=new Map();facilityIndex=new Map();
    const add=(index,key,row)=>{if(!key)return;const rows=index.get(key);if(rows)rows.push(row);else index.set(key,[row]);};
    for(const row of state.companies)for(const key of new Set([str(row.id),str(row.legacy_id)]))add(companyIndex,key,row);
    for(const row of state.facilities){
      const owner=str(row.company_id);let index=facilityIndex.get(owner);if(!index)facilityIndex.set(owner,index=new Map());
      for(const key of new Set([str(row.id),str(row.legacy_id)]))add(index,key,row);
    }
  }
  function exactCompany(id,onlineId){
    const key=str(id),oid=str(onlineId);
    const found=(companyIndex.get(key||oid)||[]).filter(c=>(!key||str(c.id)===key||str(c.legacy_id)===key)&&(!oid||str(c.id)===oid));
    return (key||oid)&&found.length===1?found[0]:null;
  }
  function exactFacility(company,id,onlineId){
    if(!company)return null;const key=str(id),oid=str(onlineId);
    const found=(facilityIndex.get(str(company.id))?.get(key||oid)||[]).filter(f=>(!key||str(f.id)===key||str(f.legacy_id)===key)&&(!oid||str(f.id)===oid));
    return (key||oid)&&found.length===1?found[0]:null;
  }
  function get(companyId,facilityId){
    if(!ensureCatalogContext()||!state.loaded)return {};
    const company=exactCompany(companyId);if(!company)return {};
    if(facilityId!==undefined&&facilityId!==null&&str(facilityId)!=='')return clone(exactFacility(company,facilityId)?.halfyear_profile||{});
    const profile=clone(company.halfyear_profile||{}),grade=str(company.grade).replace(/\s*종$/,'');
    // 기존 업체정보 화면에서 나중에 수정한 사업장 종이 과거 엑셀 출처값보다 우선합니다.
    profile.site_class=/^[1-5]$/.test(grade)?grade:'';
    return profile;
  }
  function hydrate(){
    if(!ensureCatalogContext()||!state.loaded)return;
    for(const company of localCompanies()){
      const online=exactCompany(company.Id||company.id,company.OnlineId||company.online_id);if(!online)continue;
      company.HalfyearProfile=get(online.id);
      for(const facility of company.Facilities||company.facilities||[]){
        const row=exactFacility(online,facility.Id||facility.id,facility.OnlineId||facility.online_id);if(!row)continue;
        facility.HalfyearProfile=clone(row.halfyear_profile||{});
        // 새 필드만 캐시에 추가하며 측정주기·측정값 등 기존 시설필드는 수정하지 않습니다.
        if(present(row.halfyear_profile?.operating_hours))facility.OperatingHoursPerDay=row.halfyear_profile.operating_hours;
        if(present(row.halfyear_profile?.facility_class))facility.FacilityClass=row.halfyear_profile.facility_class;
      }
    }
    refreshVisibleCards();
  }
  function normalized(field,value){
    if(!present(value))return undefined;
    if(field==='operating_hours'){
      const raw=str(value);if(!/^\d+(?:\.\d+)?$/.test(raw))throw Error('일일 가동시간은 0~24 사이의 숫자로 입력해 주세요.');
      const number=Number(raw);if(!Number.isFinite(number)||number<0||number>24)throw Error('일일 가동시간은 0~24시간입니다.');return number;
    }
    if(field==='facility_class'||field==='site_class'){
      if(field==='facility_class'&&['설치면제','면제'].includes(str(value)))return str(value);
      const valueString=str(value).replace(/\s*종$/,'');if(!/^[1-5]$/.test(valueString))throw Error('종별은 1~5종으로 입력해 주세요.');return valueString;
    }
    const valueString=str(value);if(valueString.length>1000)throw Error(FIELD_LABELS[field]+' 값이 너무 깁니다.');return valueString;
  }
  function provenance(row,scope,field){
    const source=scope==='company'?row.source_company:row.source_facility;
    const cellFields={company_name:'name',site_class:'company_class',local_authority:'authority',operating_hours:'hours_per_day'};
    const sourceField=cellFields[field]||field;
    const origin=row.source||{};
    return {kind:'workbook',file:str(origin.filename||row.source_file||source?.filename),sha256:str(origin.sha256),
      sheet:str(origin.sheet||row.source_company?.sheet||'거래처DB'),row:row.source_company?.row??origin.row??null,
      cell:str(source?.source_cells?.[sourceField]),source_key:str(source?.source_key||row.key)};
  }
  function preview(mappedRows){
    if(!state.loaded)throw Error('먼저 온라인 업체정보를 불러와 주세요.');
    const edits=[],issues=[],skipped=[];
    for(const row of mappedRows||[]){
      if(row.status==='skipped'){skipped.push(row.key);continue;}
      if(row.status!=='matched'){issues.push({key:row.key,message:'업체와 시설 연결을 먼저 확인해 주세요.'});continue;}
      const sc=row.source_company||{},sf=row.source_facility||{};
      const companyValues={company_name:sc.name,site_class:sc.company_class,local_authority:sc.authority,representative:sc.representative,manager:sc.manager,phone:sc.phone,address:sc.address};
      const facilityValues={operating_hours:sf.hours_per_day,facility_class:sf.facility_class};
      edits.push({company_id:row.company_id,company_online_id:row.company_online_id,scope:'company',changes:companyValues,
        sources:Object.fromEntries(COMPANY_FIELDS.map(field=>[field,provenance(row,'company',field)])),key:row.key});
      if(row.facility_id||row.facility_online_id)edits.push({company_id:row.company_id,company_online_id:row.company_online_id,
        facility_id:row.facility_id,facility_online_id:row.facility_online_id,scope:'facility',changes:facilityValues,
        sources:Object.fromEntries(FACILITY_FIELDS.map(field=>[field,provenance(row,'facility',field)])),key:row.key});
      else if(Object.values(facilityValues).some(present))issues.push({key:row.key,message:'시설별 값을 저장할 시설 연결이 없습니다.'});
    }
    return makePlan(edits,issues,skipped);
  }
  function previewEdits(edits){
    if(!state.loaded)throw Error('먼저 온라인 업체정보를 불러와 주세요.');
    return makePlan((edits||[]).map(e=>({...e,scope:e.scope||(e.facility_id||e.facility_online_id?'facility':'company'),
      sources:e.sources||Object.fromEntries(Object.keys(e.changes||{}).map(field=>[field,{kind:'manual',screen:'업체현황'}]))})),[],[]);
  }
  function makePlan(edits,issues=[],skipped=[]){
    const tasks=new Map(),changes=[];
    for(const edit of edits){
      const company=exactCompany(edit.company_id,edit.company_online_id);
      if(!company){issues.push({key:edit.key,message:'현재 온라인 업체 식별자가 일치하지 않습니다.'});continue;}
      const row=edit.scope==='facility'?exactFacility(company,edit.facility_id,edit.facility_online_id):company;
      if(!row){issues.push({key:edit.key,message:'시설 식별자 또는 소속업체가 일치하지 않습니다.'});continue;}
      const allowed=edit.scope==='facility'?FACILITY_FIELDS:COMPANY_FIELDS,taskKey=edit.scope+':'+row.id;
      if(!tasks.has(taskKey))tasks.set(taskKey,{scope:edit.scope,id:row.id,company_id:company.id,expected_name:row.name,
        expected_grade:edit.scope==='company'?str(company.grade):undefined,expected_profile:clone(row.halfyear_profile||{}),changes:{},sources:{},
        companyName:company.name,facilityName:edit.scope==='facility'?row.name:'',companyId:company.legacy_id||company.id,facilityId:edit.scope==='facility'?row.legacy_id||row.id:null});
      const task=tasks.get(taskKey);
      for(const [field,raw] of Object.entries(edit.changes||{})){
        if(!allowed.includes(field)){issues.push({key:edit.key,message:'지원하지 않는 업체정보 필드: '+field});continue;}
        let value;try{value=normalized(field,raw);}catch(error){issues.push({key:edit.key,message:error.message});continue;}
        if(value===undefined)continue; // 누락값은 0으로 만들거나 기존값을 삭제하지 않습니다.
        if(Object.hasOwn(task.changes,field)&&!same(task.changes[field],value)){
          issues.push({key:edit.key,message:task.companyName+' '+task.facilityName+'의 '+FIELD_LABELS[field]+' 값이 원본 여러 행에서 다릅니다. 한 행을 선택해 주세요.'});continue;
        }
        task.changes[field]=value;task.sources[field]=clone(edit.sources?.[field]||{kind:'manual'});
      }
    }
    const payload=[];
    for(const task of tasks.values()){
      for(const field of Object.keys(task.changes)){
        let before=task.expected_profile[field];if(field==='site_class')before=task.expected_grade;
        const after=task.changes[field];
        const gradeDiff=field==='site_class'&&str(task.expected_grade)!==str(after);
        if(same(before,after)&&!gradeDiff){delete task.changes[field];delete task.sources[field];continue;}
        changes.push({scope:task.scope,companyId:task.companyId,facilityId:task.facilityId,companyName:task.companyName,facilityName:task.facilityName,
          field,label:FIELD_LABELS[field],before:before??'',after,conflict:present(before)&&!same(before,after),source:clone(task.sources[field])});
      }
      if(Object.keys(task.changes).length){const {companyName,facilityName,companyId,facilityId,...data}=task;payload.push(data);}
    }
    const id='halfyear-plan-'+(++state.sequence),plan={id,changes,issues,skipped,ready:!issues.length&&payload.length>0,count:changes.length,targets:payload.length};
    state.plans.set(id,{payload:clone(payload),plan:clone(plan)});
    // 열린 검토의 원본만 보관합니다. 화면에서 수정한 plan 객체를 SQL 입력으로 신뢰하지 않습니다.
    if(state.plans.size>12)state.plans.delete(state.plans.keys().next().value);
    return plan;
  }
  async function apply(plan){
    if(!canUpdate())throw Error("업체현황 수정 권한이 없습니다.");
    if(plan?.confirmed!==true)throw Error('변경 내용을 확인한 뒤 업체현황 반영을 눌러 주세요.');
    const stored=state.plans.get(plan.id);if(!stored)throw Error('검토정보가 만료되었습니다. 다시 검토해 주세요.');
    if(!stored.plan.ready)throw Error(stored.plan.issues.length?'연결 또는 입력 오류를 먼저 해결해 주세요.':'반영할 변경사항이 없습니다.');
    const db=database();if(!db)throw Error('온라인 DB에 연결되어 있지 않습니다.');
    const {data,error}=await db.rpc('apply_halfyear_company_profiles',{p_changes:stored.payload});
    if(error)throw Error('업체현황 반영 실패: '+(error.message||error));
    if(!data||!Array.isArray(data.companies)||!Array.isArray(data.facilities))throw Error('서버 저장 응답을 확인하지 못했습니다. 새로 불러와 확인해 주세요.');
    for(const row of data.companies){const index=state.companies.findIndex(c=>c.id===row.id);if(index>=0)state.companies[index]={...state.companies[index],...row};}
    for(const row of data.facilities){const index=state.facilities.findIndex(f=>f.id===row.id);if(index>=0)state.facilities[index]={...state.facilities[index],...row};}
    rebuildIndexes();
    // 온라인 성공이 확인된 뒤에만 기존 캐시의 사업장 종과 새 시설정보를 변경합니다.
    for(const row of data.companies){const local=localCompanies().filter(c=>(str(c.Id||c.id)===str(row.legacy_id)||str(c.Id||c.id)===str(row.id))&&(!c.OnlineId||str(c.OnlineId)===str(row.id)));if(local.length===1)local[0].Grade=row.grade;}
    hydrate();state.plans.delete(plan.id);
    try{await state.options.onChanged?.(clone(data));}catch(error){console.warn('반기보고서 정보는 저장되었으나 화면 갱신에 실패했습니다.',error);}
    return clone(data);
  }
  function displayProfile(company){
    const cp=profileDefaults(company);return `<section class="df-halfyear-profile-panel v399-report-profile"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><h4 style="margin:0">반기별 자가측정결과보고서</h4><button type="button" class="company-btn secondary" data-hyp-edit>업체·가동시간·종별 수정</button></div><dl>${COMPANY_FIELDS.map(field=>`<div><dt>${FIELD_LABELS[field]}</dt><dd>${esc(field==='site_class'?classLabel(cp[field]):cp[field]||'미등록')}</dd></div>`).join('')}</dl></section>`;
  }
  function cardLabels(companyId,facilityId){
    if(!state.loaded)return {kind:state.error?'조회 실패':'확인 중',hours:state.error?'조회 실패':'확인 중'};
    const p=get(companyId,facilityId);
    return {kind:classLabel(p.facility_class),hours:present(p.operating_hours)?str(p.operating_hours)+' 시간/일':'미등록'};
  }
  function refreshVisibleCards(){
    if(!global.document)return;
    document.querySelectorAll('[data-hyp-company-id][data-hyp-facility-id]').forEach(card=>{
      const p=get(card.dataset.hypCompanyId,card.dataset.hypFacilityId),inputs=[...card.querySelectorAll('[data-hyp-editor-field]')];
      if(state.loaded&&inputs.length){
        for(const input of inputs){
          if(input.dataset.hypDirty!=='true')input.value=present(p[input.dataset.hypEditorField])?p[input.dataset.hypEditorField]:'';
          if(!document.getElementById('v75CompanySave')?.disabled){input.disabled=!canUpdate();input.removeAttribute('data-hyp-waiting');}
        }
        if(!inputs.some(input=>input.dataset.hypDirty==='true')){card.dataset.hypProfileBase=JSON.stringify(p);card.dataset.hypProfileReady='1';}
      }
      const kind=inputs.find(input=>input.dataset.hypEditorField==='facility_class'),hours=inputs.find(input=>input.dataset.hypEditorField==='operating_hours');
      const labels=inputs.length?{kind:classLabel(kind?.value),hours:present(hours?.value)?str(hours.value)+' 시간/일':'미등록'}:cardLabels(card.dataset.hypCompanyId,card.dataset.hypFacilityId);
      for(const [selector,value] of [['[data-hyp-card-class]',labels.kind],['[data-hyp-card-hours]',labels.hours]]){
        const el=card.querySelector(selector);if(el&&el.textContent!==value)el.textContent=value;
      }
    });
  }
  function decorateFacilityCard(html,facility,company){
    if(typeof html!=='string'||!company||!facility)return html;
    const cid=str(company.Id||company.id),fid=str(facility.Id||facility.id),draft=facility._halfyearEditorDraft;
    const base=draft?.base||get(cid,fid),values=draft?.values||base,ready=state.loaded||!facility.OnlineId;
    const disabled=!canUpdate()||!ready?' disabled':'',waiting=ready?'':' data-hyp-waiting';
    html=html.replace('class="v75-facility-card"','class="v75-facility-card" data-hyp-company-id="'+esc(cid)+'" data-hyp-facility-id="'+esc(fid)+'" data-hyp-profile-base="'+esc(JSON.stringify(base))+'" data-hyp-profile-ready="'+(ready?'1':'0')+'"');
    return html.replace('<div class="v75-facility-grid">','<div class="v75-facility-grid"><label>시설 종수</label><select aria-label="시설 종수" data-hyp-editor-field="facility_class"'+disabled+waiting+(draft?' data-hyp-dirty="true"':'')+'>'+classOptions(values.facility_class,true)+'</select><label>일일 가동시간(시간/일)</label><input aria-label="일일 가동시간" type="number" min="0" max="24" step="any" data-hyp-editor-field="operating_hours" value="'+esc(values.operating_hours)+'"'+disabled+waiting+(draft?' data-hyp-dirty="true"':'')+' title="빈칸은 기존 값을 유지합니다.">');
  }
  function collectFacilityFields(card,facility){
    const inputs=[...card.querySelectorAll('[data-hyp-editor-field]')];if(!inputs.length||card.dataset.hypProfileReady!=='1')return;
    const base=JSON.parse(card.dataset.hypProfileBase||'{}'),values=Object.fromEntries(inputs.map(input=>[input.dataset.hypEditorField,input.value]));
    if(inputs.some(input=>str(values[input.dataset.hypEditorField])!==str(base[input.dataset.hypEditorField])))facility._halfyearEditorDraft={base,values};else delete facility._halfyearEditorDraft;
  }
  function bindFacilityEditor(container,company,facilities){
    if(!container)return;const bound=facilityEditors.has(container);facilityEditors.set(container,{company,facilities});
    if(bound)return;
    container.addEventListener('input',event=>{
      const card=event.target.closest?.('[data-v75-facility]');if(!card)return;const editor=facilityEditors.get(container),facility=editor?.facilities[Number(card.dataset.v75Facility)];if(!facility)return;
      if(event.target.matches('[data-hyp-editor-field]')){event.target.dataset.hypDirty='true';collectFacilityFields(card,facility);}
      const name=card.querySelector('[data-v399-facility-name]'),emission=card.querySelector('.v399-emission'),items=card.querySelector('.v399-items');
      if(name)name.textContent=card.querySelector('[data-f="FacilityName"]')?.value||'새 시설';if(emission)emission.textContent=card.querySelector('[data-f="EmissionFacility"]')?.value||'—';
      if(items){const rows=[...card.querySelectorAll('.v75-item-row')].map(row=>({item:row.querySelector('[data-i="Item"]')?.value,cycle:row.querySelector('[data-i="Cycle"]')?.value})).filter(x=>x.item);items.textContent=rows.length?rows.length+'개 항목 · '+[...new Set(rows.map(x=>x.cycle).filter(Boolean))].join(' / '):'항목 미등록';items.title=rows.map(x=>[x.item,x.cycle].filter(Boolean).join(' · ')).join(' / ');}
      refreshVisibleCards();
    });
  }
  function captureFacilityDrafts(company){
    const drafts=[];
    for(const f of company?.Facilities||[]){
      const draft=f._halfyearEditorDraft;if(!draft)continue;const changes={};
      for(const field of FACILITY_FIELDS){const after=normalized(field,draft.values[field]),before=normalized(field,draft.base[field]);if(after!==undefined&&!same(before,after))changes[field]=after;}
      if(Object.keys(changes).length)drafts.push({id:str(f.Id||f.id),onlineId:str(f.OnlineId||f.online_id),base:clone(draft.base),changes});
    }
    if(drafts.length&&!canUpdate())throw Error('시설 종수·가동시간 수정 권한이 없습니다.');return drafts;
  }
  const profileContext=()=>({db:database(),client:typeof dfSupabase!=='undefined'?dfSupabase:null,identity:typeof dfCloudUser!=='undefined'?str(dfCloudUser?.id):str(state.options.currentUser?.id||state.options.currentUser)});
  function sameContext(context){const now=profileContext();return context.db===now.db&&context.client===now.client&&context.identity===now.identity;}
  async function saveFacilityDrafts(company,drafts,context){
    if(!drafts.length)return;
    try{
      if(!sameContext(context))throw Error('로그인이 변경되었습니다.');
      await load(true);
      if(!sameContext(context))throw Error('로그인이 변경되었습니다.');
      const edits=[];
      for(const draft of drafts){
        const f=(company.Facilities||[]).find(f=>str(f.Id||f.id)===draft.id);if(!f)throw Error('저장할 시설을 찾지 못했습니다.');
        const current=get(company.OnlineId||company.Id,f.OnlineId||f.Id);
        for(const field of Object.keys(draft.changes))if(!same(normalized(field,current[field]),normalized(field,draft.base[field]))&&!same(normalized(field,current[field]),draft.changes[field]))throw Error((f.FacilityName||'시설')+'의 '+FIELD_LABELS[field]+' 값이 다른 곳에서 변경됐습니다. 입력값을 확인해주세요.');
        edits.push({company_id:company.Id,company_online_id:company.OnlineId,facility_id:f.Id,facility_online_id:f.OnlineId,scope:'facility',changes:draft.changes});
      }
      const plan=previewEdits(edits);if(plan.issues.length)throw Error(plan.issues.map(x=>x.message).join('\n'));if(plan.ready)await apply({...plan,confirmed:true});
      for(const f of company.Facilities||[]){
        const p=get(company.OnlineId||company.Id,f.OnlineId||f.Id);f.HalfyearProfile=clone(p);if(present(p.operating_hours))f.OperatingHoursPerDay=p.operating_hours;if(present(p.facility_class))f.FacilityClass=p.facility_class;delete f._halfyearEditorDraft;
      }
      for(const card of document.querySelectorAll('[data-hyp-company-id][data-hyp-facility-id]')){
        if(![str(company.Id),str(company.OnlineId)].includes(card.dataset.hypCompanyId))continue;
        const f=(company.Facilities||[]).find(f=>[str(f.Id),str(f.OnlineId)].includes(card.dataset.hypFacilityId));if(!f)continue;
        const p=get(company.OnlineId||company.Id,f.OnlineId||f.Id);card.dataset.hypProfileBase=JSON.stringify(p);card.dataset.hypProfileReady='1';card.querySelectorAll('[data-hyp-editor-field]').forEach(input=>delete input.dataset.hypDirty);
      }
      refreshVisibleCards();
    }catch(error){throw Error('업체·시설 기본정보는 저장됐지만, 시설 종수·가동시간은 저장을 완료하지 못했습니다. '+error.message);}
  }
  function profileSignature(company){return JSON.stringify([profileDefaults(company),(company.Facilities||[]).map(f=>[str(f.Id||f.id),str(f.FacilityName||f.PreventionFacility),get(company.Id||company.id,f.Id||f.id)])]);}
  function profileAnchor(container){return container.querySelector('.v75-base-grid')?.closest('.v75-editor-section')||container.querySelector('.company-detail-grid')||container.querySelector('.company-facilities')||container.querySelector('.v75-facilities')?.closest('.v75-editor-section');}
  async function mountPanel(container,company,force=false,editorToken=null){
    if(!container||!company)return;
    if(editorToken&&activeEditor!==editorToken)return;
    const id=str(company.Id||company.id);container.dataset.hypCompany=id;
    let error=null;try{await load();}catch(e){error=e;}
    if(!container.isConnected||container.dataset.hypCompany!==id||(editorToken&&activeEditor!==editorToken))return;
    const anchor=profileAnchor(container);if(!anchor)return;
    refreshVisibleCards();
    const existing=container.querySelector('.df-halfyear-profile-panel');
    const editingPanel=editorToken&&editorToken.profilePanel;
    if(!force&&editingPanel&&!editingPanel.isConnected&&editingPanel.querySelector('[data-hyp-company]')){
      if(existing)existing.remove();anchor.after(editingPanel);return;
    }
    // Background reads and ordinary facility redraws must not replace an active editor.
    if(existing&&!force&&existing.querySelector('[data-hyp-company]'))return;
    const signature=error?'error:'+error.message:profileSignature(company);
    if(existing&&!force&&existing.dataset.hypSignature===signature)return;
    if(error){
      const panel=document.createElement('section');panel.className='df-halfyear-profile-panel';panel.dataset.hypSignature=signature;
      panel.style.cssText='margin:14px 0;padding:14px;border:1px solid #dfcda3;border-radius:10px;background:#fff9ed';
      const message=document.createElement('p');message.textContent='시설 종수·가동시간을 불러오지 못했습니다. '+error.message;panel.appendChild(message);
      const retry=document.createElement('button');retry.type='button';retry.className='company-btn secondary';retry.textContent='다시 불러오기';retry.onclick=()=>{retry.disabled=true;void mountPanel(container,company,true,editorToken);};panel.appendChild(retry);
      if(existing)existing.replaceWith(panel);else anchor.after(panel);return;
    }
    if(existing)existing.remove();anchor.insertAdjacentHTML('afterend',displayProfile(company));
    const panel=container.querySelector('.df-halfyear-profile-panel');panel.dataset.hypSignature=signature;
    const button=panel.querySelector('[data-hyp-edit]');if(button){button.disabled=!canUpdate();button.onclick=()=>editProfile(company,container,editorToken);}
  }
  function scheduleEditorPanel(){
    if(editorMountQueued)return;editorMountQueued=true;
    Promise.resolve().then(()=>{
      editorMountQueued=false;const editor=activeEditor,container=editor&&editor.container;
      if(!container||!container.isConnected||!container.querySelector('#v75CompanySave'))return;
      refreshVisibleCards();if(editor.company&&!editor.isNew)void mountPanel(container,editor.company,false,editor);
    });
  }
  function watchEditor(company,isNew){
    const container=document.getElementById('companyModalBody');if(!container||!container.querySelector('#v75CompanySave'))return;
    activeEditor={company,isNew,container};container.dataset.hypCompany=str(company?.Id||company?.id);
    if(observedBody!==container){
      editorObserver?.disconnect();observedBody=container;
      if(global.MutationObserver){editorObserver=new MutationObserver(scheduleEditorPanel);editorObserver.observe(container,{childList:true});}
    }
    scheduleEditorPanel();
  }
  function editProfile(company,container,editorToken=null){
    if(!canUpdate()){global.alert?.("업체현황 수정 권한이 없습니다.");return;}
    const panel=container.querySelector('.df-halfyear-profile-panel');if(!panel)return;
    if(editorToken){if(activeEditor!==editorToken)return;editorToken.profilePanel=panel;}
    const ownsPanel=()=>container.dataset.hypCompany===str(company.Id||company.id)&&(editorToken?activeEditor===editorToken:panel.isConnected&&container.contains(panel));
    const cp=profileDefaults(company),facilities=company.Facilities||[];
    panel.innerHTML=`<h4>반기보고서 업체 기본값 수정</h4><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px;margin-bottom:14px">${COMPANY_FIELDS.map(field=>`<label style="display:flex;flex-direction:column;gap:6px">${FIELD_LABELS[field]} ${field==='site_class'?`<select data-hyp-company="site_class">${classOptions(cp.site_class)}</select>`:`<input data-hyp-company="${field}" value="${esc(cp[field])}" maxlength="1000">`}</label>`).join('')}</div><p style="font-size:13px;color:#607067">보고서 업체명과 연락정보는 반기보고서 기본값으로 저장됩니다. 연결된 업체·시설은 그대로 유지됩니다.</p><button type="button" class="company-btn secondary" data-hyp-facility-jump>시설별 가동시간·종수 입력으로 이동</button><p data-hyp-message style="white-space:pre-line;color:#53655d">빈칸은 기존 값을 유지합니다. 변경검토 후 반영해 주세요.</p><div data-hyp-review></div><div style="display:flex;gap:8px;margin-top:12px"><button type="button" class="company-btn primary" data-hyp-check>변경내용 확인</button><button type="button" class="company-btn secondary" data-hyp-cancel>닫기</button></div>`;
    panel.querySelector('[data-hyp-cancel]').onclick=()=>{if(!ownsPanel())return;if(editorToken)editorToken.profilePanel=null;void mountPanel(container,company,true,editorToken);};
    panel.querySelector('[data-hyp-facility-jump]').onclick=()=>{
      const show=()=>{const target=container.querySelector('[data-v399-facility-id]');if(target){target.open=true;target.scrollIntoView?.({block:'center',behavior:'smooth'});target.querySelector('[data-hyp-editor-field]')?.focus();}};
      if(container.querySelector('[data-v399-facility-id]'))show();else{global.dfV75OpenCompanyEditor?.(company,false);setTimeout(show,0);}
    };
    panel.querySelector('[data-hyp-check]').onclick=()=>{
      const message=panel.querySelector('[data-hyp-message]');
      try{
        const edits=[{company_id:company.Id,scope:'company',changes:Object.fromEntries([...panel.querySelectorAll('[data-hyp-company]')].map(e=>[e.dataset.hypCompany,e.value]))}];
        panel.querySelectorAll('[data-hyp-facility]').forEach(row=>edits.push({company_id:company.Id,facility_id:row.dataset.hypFacility,changes:Object.fromEntries([...row.querySelectorAll('[data-hyp-field]')].map(e=>[e.dataset.hypField,e.value]))}));
        const plan=previewEdits(edits);message.textContent=plan.issues.length?plan.issues.map(x=>x.message).join('\n'):plan.count?`${plan.count}개 변경사항을 확인해 주세요.`:'변경사항이 없습니다.';
        panel.querySelector('[data-hyp-review]').innerHTML=plan.ready?`<ul>${plan.changes.map(c=>`<li>${esc(c.facilityName||c.companyName)} · ${esc(c.label)}: ${esc(c.before)||'미등록'} → <strong>${esc(c.after)}</strong></li>`).join('')}</ul><button type="button" class="company-btn primary" data-hyp-apply>확인한 내용으로 저장</button>`:'';
        const button=panel.querySelector('[data-hyp-apply]');if(button)button.onclick=async()=>{
          if(!ownsPanel())return;
          const controls=[...panel.querySelectorAll('input,select,button')];controls.forEach(el=>el.disabled=true);
          try{await apply({...plan,confirmed:true});if(ownsPanel()){if(editorToken)editorToken.profilePanel=null;await mountPanel(container,company,true,editorToken);}}
          catch(error){if(ownsPanel()){message.textContent=error.message;controls.forEach(el=>el.disabled=false);}else global.alert?.((company.Name||'업체')+'의 반기 기본값을 저장하지 못했습니다. '+error.message);}
        };
      }catch(error){message.textContent=error.message;}
    };
    panel.querySelectorAll('input,select').forEach(input=>input.addEventListener('input',()=>{panel.querySelector('[data-hyp-review]').innerHTML='';}));
  }
  function profileDefaults(company){const profile=get(company.Id||company.id);return {company_name:company.Name||'',representative:company.Representative||'',manager:company.EnvironmentManager||'',address:company.Address||'',phone:company.Phone||'',site_class:company.Grade||'',...profile};}
  function classLabel(value){return present(value)?/^[1-5]$/.test(str(value))?str(value)+'종':str(value):'미등록';}
  function classOptions(value,facility=false){return '<option value="">미등록</option>'+[1,2,3,4,5,...(facility?['설치면제','면제']:[])].map(n=>`<option value="${n}" ${str(value)===String(n)?'selected':''}>${classLabel(n)}</option>`).join('');}
  function installCompanyHooks(){
    if(global.document&&!permissionBound){permissionBound=true;document.addEventListener('df:menu-permissions-changed',refreshVisibleCards);}
    const card=global.dfV75FacilityCard;
    if(typeof card==='function'&&!card.__halfyearProfileHook){
      const wrapped=function(f,i,c){return decorateFacilityCard(card.apply(this,arguments),f,c);};wrapped.__halfyearProfileHook=true;global.dfV75FacilityCard=wrapped;
    }
    const editor=global.dfV75OpenCompanyEditor;
    if(typeof editor==='function'&&!editor.__halfyearProfileHook){
      const wrapped=function(c,isNew){activeEditor=null;const result=editor.apply(this,arguments);watchEditor(c,!!isNew);return result;};wrapped.__halfyearProfileHook=true;global.dfV75OpenCompanyEditor=wrapped;
    }

    for(const name of ['companyRenderDetail','companyOpenDetailPopup','dfV68PullCompanies','dfV68SyncCompany']){
      const original=global[name];if(typeof original!=='function'||original.__halfyearProfileHook)continue;
      const wrapped=function(...args){
        const readContext=profileContext(),beforeAdoption=adoptionSerial;
        const drafts=name==='dfV68SyncCompany'?captureFacilityDrafts(args[0]):[];
        const context=drafts.length?profileContext():null;
        const result=original.apply(this,args);
        const after=value=>{
          if(!sameContext(readContext))return;
          hydrate();
          const company=name==='companyOpenDetailPopup'?args[0]:(typeof companySelected==='function'?companySelected():null);
          const container=global.document?.getElementById(name==='companyOpenDetailPopup'?'companyModalBody':'companyDetail');
          if(name==='dfV68PullCompanies'||name==='dfV68SyncCompany'){
            if(name==='dfV68PullCompanies'&&value!==false&&adoptionSerial>beforeAdoption&&adoptedContext&&sameContext(adoptedContext)){if(company&&container)void mountPanel(container,company);return;}
            void load(true).then(()=>{if(company&&container&&sameContext(readContext))return mountPanel(container,company);}).catch(()=>{});return;
          }
          if(company&&container)void mountPanel(container,company);
        };
        if(result&&typeof result.then==='function')return result.then(async value=>{if(drafts.length)await saveFacilityDrafts(args[0],drafts,context);after(value);if(name==='dfV68SyncCompany')setTimeout(refreshVisibleCards,0);return value;});
        after(result);return result;
      };
      wrapped.__halfyearProfileHook=true;global[name]=wrapped;
    }
  }
  const api={version:VERSION,configure,load,get,preview,previewEdits,apply,hydrate,adoptCatalog,installCompanyHooks,collectFacilityFields,bindFacilityEditor};
  global.DF_HALFYEAR_COMPANY=api;
  if(global.document){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installCompanyHooks,{once:true});else installCompanyHooks();}
})(typeof window!=='undefined'?window:globalThis);
