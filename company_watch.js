/* v121.01 관리대상 업체 표시
   - 매출·수금 ERP 업체 목록(미수금이 보이는 표)에서 "관리대상"으로 지정한다. 업체정보 창에서도 지정·해제할 수 있다.
   - ERP 업체와 업체현황 업체는 사업자번호(없으면 업체명)로 잇는다. ERP 자료는 읽지도 바꾸지도 않는다.
   - 업체현황 목록, 일정관리(달력·일별 목록·일정등록)에 표시되어 모든 직원이 본다.
   - 직원 화면에는 "관리대상" 표시만 나온다. 사유(메모)는 지정 권한이 있는 계정에만 보인다.
   - 저장 위치: companies.extra_data.ManagementWatch 한 칸. 업체의 다른 정보·시설·일정은 바꾸지 않는다.
   - 기존 화면을 그리는 코드는 건드리지 않고, 그려진 뒤에 표시만 덧붙인다. */
(function(global,document){
  'use strict';
  if(global.DF_COMPANY_WATCH)return;
  const KEY='ManagementWatch',REFRESH_MS=60000;
  const text=value=>String(value??'').trim();
  const esc=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nameKey=value=>text(value).normalize('NFKC').replace(/주식회사|\(주\)|㈜/g,'').replace(/[\s·.,()\-]/g,'').toLowerCase();
  const digits=value=>text(value).replace(/\D/g,'');
  const erpKey=value=>text(value).normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|㈜|\(주\)|[^0-9a-z가-힣]/g,'');
  const state={companies:[],index:new Map(),byBiz:new Map(),byErpName:new Map(),byId:new Map(),byName:new Map(),loadedAt:0,flight:null,owner:'',editor:null,timer:0};
  const db=()=>typeof dfSupabase!=='undefined'?dfSupabase:null;
  const user=()=>typeof dfCloudUser!=='undefined'&&dfCloudUser?text(dfCloudUser.id):'';
  const profile=()=>typeof dfCloudProfile!=='undefined'&&dfCloudProfile?dfCloudProfile:{};
  const canEdit=()=>!!user()&&(text(profile().role).toLowerCase()==='admin'||global.DFMenuPermissions?.can?.('billing','update',false)===true);
  const clean=watch=>watch&&watch.on===true?{on:true,reason:text(watch.reason).slice(0,60),by:text(watch.by),at:text(watch.at),source:text(watch.source)}:null;

  // ── 읽기
  function remember(row){
    const watch=clean(row.watch??row.extra_data?.[KEY]),id=text(row.id);
    const known=state.index?.get(id);
    if(known)known.watch=watch;
    else{const company={id,legacy:text(row.legacy_id),name:text(row.name),biz:digits(row.biz_no),watch};state.companies.push(company);(state.index||(state.index=new Map())).set(id,company);}
  }
  // 표시용 찾기 표를 다시 만든다. 이름으로 찾는 표에는 지정된 업체만 넣는다.
  function reindex(){
    state.byId.clear();state.byName.clear();state.byBiz=new Map();state.byErpName=new Map();
    const add=(map,key,company)=>{if(!key)return;if(!map.has(key))map.set(key,[]);map.get(key).push(company);};
    for(const company of state.companies){
      add(state.byBiz,company.biz.length===10?company.biz:'',company);add(state.byErpName,erpKey(company.name),company);
      if(!company.watch)continue;
      const hit={...company.watch,name:company.name};
      for(const id of [company.id,company.legacy].filter(Boolean))state.byId.set(id,hit);
      const key=nameKey(company.name);if(key)state.byName.set(key,hit);
    }
  }
  async function load(force){
    const client=db(),owner=user();if(!client||!owner)return false;
    if(state.owner!==owner){state.companies=[];state.index=new Map();reindex();state.loadedAt=0;state.owner=owner;}
    if(!force&&state.loadedAt&&Date.now()-state.loadedAt<REFRESH_MS)return true;
    if(state.flight)return state.flight;
    state.flight=(async()=>{
      try{
        const rows=[];
        for(let from=0;from<10000;from+=1000){const r=await client.from('companies').select('id,legacy_id,name,biz_no,watch:extra_data->'+KEY).order('id',{ascending:true}).range(from,from+999);if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<1000)break;}
        if(client!==db()||owner!==user())return false;
        state.companies=[];state.index=new Map();for(const row of rows)remember(row);reindex();
        state.loadedAt=Date.now();paint();return true;
      }catch(error){global.DF_DIAG?.warn?.('COMPANY-WATCH','관리대상 업체 조회 실패',text(error?.message||error));return false;}
      finally{state.flight=null;}
    })();
    return state.flight;
  }
  function find(ids,names){
    for(const id of [].concat(ids||[]).map(text).filter(Boolean)){const hit=state.byId.get(id);if(hit)return hit;}
    for(const name of [].concat(names||[])){const hit=state.byName.get(nameKey(name));if(hit)return hit;}
    return null;
  }
  function findAll(ids,names){
    const out=new Map();
    for(const id of [].concat(ids||[]).map(text).filter(Boolean)){const hit=state.byId.get(id);if(hit)out.set(nameKey(hit.name),hit);}
    for(const name of [].concat(names||[])){const hit=state.byName.get(nameKey(name));if(hit)out.set(nameKey(hit.name),hit);}
    return [...out.values()];
  }
  const memo=hit=>canEdit()?text(hit.reason):'';
  const tip=hits=>hits.map(hit=>'관리대상: '+hit.name+(memo(hit)?' · '+memo(hit):'')).join('\n');

  // ── 쓰기 (관리자만). 이 업체의 extra_data 중 ManagementWatch 한 칸만 바꾼다.
  async function save(companyId,on,reason,source){
    if(!canEdit())throw Error('관리자 계정에서만 지정할 수 있습니다.');
    const client=db();if(!client)throw Error('온라인 DB에 연결되어 있지 않습니다.');
    for(let attempt=0;attempt<2;attempt++){
      const cur=await client.from('companies').select('id,legacy_id,name,extra_data,updated_at').eq('id',companyId).maybeSingle();
      if(cur.error)throw cur.error;if(!cur.data)throw Error('업체를 찾지 못했습니다.');
      const extra={...(cur.data.extra_data&&typeof cur.data.extra_data==='object'?cur.data.extra_data:{})};
      if(on)extra[KEY]={on:true,reason:text(reason).slice(0,60),by:text(profile().name||profile().display_name),at:new Date().toISOString(),...(source?{source:text(source)}:{})};else delete extra[KEY];
      let write=client.from('companies').update({extra_data:extra}).eq('id',companyId);
      if(cur.data.updated_at)write=write.eq('updated_at',cur.data.updated_at);
      const up=await write.select('id,legacy_id,name,extra_data').maybeSingle();
      if(up.error)throw up.error;
      if(up.data){remember(up.data);reindex();paint();return clean(up.data.extra_data?.[KEY]);}
    }
    throw Error('다른 곳에서 이 업체가 방금 수정되었습니다. 잠시 뒤 다시 눌러 주세요.');
  }

  // ── 표시
  function style(){
    if(document.getElementById('dfCompanyWatchStyle'))return;
    const node=document.createElement('style');node.id='dfCompanyWatchStyle';
    node.textContent=`.df-watch-badge{display:inline-block;margin-left:6px;padding:1px 6px;border:1px solid #f0c2b8;border-radius:4px;background:#fff6f3;color:#b3361c;font-size:11px;font-weight:700;line-height:1.5;white-space:nowrap;vertical-align:middle}
.schedule-entry.df-watch-entry{box-shadow:inset 3px 0 0 #c8452a}
.schedule-entry .df-watch-tag{display:inline-block;margin-right:3px;padding:0 3px;border-radius:3px;background:#c8452a;color:#fff;font-size:10px;font-weight:700;line-height:1.45;font-style:normal}
#dfWatchScheduleNote{grid-column:1/-1;margin:2px 0 0;padding:8px 11px;border:1px solid #f0c2b8;border-radius:6px;background:#fff6f3;color:#9c2f18;font-size:13px;line-height:1.5}
#dfWatchScheduleNote b{font-weight:700}
#dfWatchEditor{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 12px;padding:10px 14px;border:1px solid #e3e9ee;border-radius:8px;background:#fff;font-size:13px;color:#27384b}
#dfWatchEditor.on{border-color:#f0c2b8;background:#fff6f3}
#dfWatchEditor strong{font-size:13px;font-weight:700}
#dfWatchEditor.on strong{color:#9c2f18}
#dfWatchEditor label{display:flex;align-items:center;gap:6px;cursor:pointer;margin:0}
#dfWatchEditor input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:#c8452a}
#dfWatchEditor input[type=text]{flex:1;min-width:200px;height:32px;padding:0 9px;border:1px solid #d5dfe7;border-radius:5px;font:inherit;font-size:13px;background:#fff;color:#27384b}
#dfWatchEditor button{height:32px;padding:0 13px;border:1px solid #c9d3dc;border-radius:5px;background:#fff;color:#27384b;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
#dfWatchEditor button:disabled{opacity:.5;cursor:default}
#dfWatchEditor small{color:#6b7c8c;font-size:12px}
#dfWatchEditor .reason{color:#9c2f18}
.df-watch-erp{display:block;margin:5px 0 0;height:22px;padding:0 8px;border:1px solid #d5dde5;border-radius:999px;background:#fff;color:#6b7c8c;font:inherit;font-size:11px;font-weight:600;line-height:1;white-space:nowrap;cursor:pointer;vertical-align:middle}
td.df-watch-cell{position:relative}
.df-watch-erp.quiet{position:absolute;right:6px;top:50%;margin:0;transform:translateY(-50%);opacity:0;pointer-events:none;box-shadow:0 0 0 4px #fff;transition:opacity .12s}
tr:hover .df-watch-erp.quiet,.df-watch-erp.quiet:focus-visible{opacity:1;pointer-events:auto}
.df-watch-erp[data-kind=off]:hover{border-color:#c8452a;color:#b3361c}
.df-watch-erp[data-kind=on],.df-watch-erp[data-kind=part]{border-color:#c8452a;background:#c8452a;color:#fff;font-weight:700}
.df-watch-erp[data-kind=part]{background:#fff6f3;color:#b3361c}
.df-watch-erp[data-kind=none]{border-style:dashed;color:#9aa7b3;cursor:default}
.df-watch-erp:disabled{cursor:default}
.df-watch-erp:focus-visible{outline:2px solid #1d4b78;outline-offset:2px}
@media print{.df-watch-badge,.df-watch-tag,.df-watch-erp,#dfWatchScheduleNote,#dfWatchEditor{display:none!important}}`;
    document.head.append(node);
  }
  function paintCompanyList(){
    const body=document.getElementById('companyTbody');if(!body)return;
    for(const row of body.querySelectorAll('tr[data-company-id]')){
      const name=row.querySelector('td.v82-name strong')||row.querySelector('td strong');if(!name)continue;
      const hit=find([row.dataset.companyId],[name.textContent]),old=row.querySelector('.df-watch-badge');
      if(!hit){old?.remove();continue;}
      if(old){if(old.title!==tip([hit]))old.title=tip([hit]);continue;}
      const badge=document.createElement('span');badge.className='df-watch-badge';badge.textContent='관리대상';badge.title=tip([hit]);name.after(badge);
    }
  }
  function schedules(){try{return typeof scheduleByDate==='function'?scheduleByDate:null;}catch(error){return null;}}
  function scheduleHits(item){return item?findAll(item.CompanyIds,(item.Companies&&item.Companies.length)?item.Companies:[item.Company]):[];}
  function paintCalendar(){
    const grid=document.getElementById('scheduleCalendarGrid'),byDate=schedules();if(!grid||!byDate)return;
    for(const cell of grid.querySelectorAll('.schedule-day-cell[data-schedule-date]')){
      const iso=cell.dataset.scheduleDate;if(!iso)continue;
      let items=[];try{items=byDate(iso).slice(0,4);}catch(error){continue;}
      cell.querySelectorAll('.schedule-entry').forEach((entry,index)=>{
        const hits=scheduleHits(items[index]),old=entry.querySelector('.df-watch-tag');
        if(!hits.length){if(old){old.remove();entry.classList.remove('df-watch-entry');}return;}
        if(old)return;
        const tag=document.createElement('i');tag.className='df-watch-tag';tag.textContent='관리';
        entry.classList.add('df-watch-entry');entry.prepend(tag);entry.title=(entry.title?entry.title+'\n':'')+tip(hits);
      });
    }
  }
  function paintDay(){
    const body=document.getElementById('scheduleDayTbody');if(!body)return;
    let list=[];try{list=typeof scheduleItems==='function'?scheduleItems():[];}catch(error){return;}
    for(const row of body.querySelectorAll('tr[data-schedule-id]')){
      const cell=row.children[3];if(!cell)continue;
      const hits=scheduleHits(list.find(item=>text(item.Id)===row.dataset.scheduleId)),old=cell.querySelector('.df-watch-badge');
      if(!hits.length){old?.remove();continue;}
      if(old)continue;
      const badge=document.createElement('span');badge.className='df-watch-badge';
      const many=cell.textContent.includes(' / ');badge.textContent=many?'관리대상: '+hits.map(hit=>hit.name).join(', '):'관리대상';badge.title=tip(hits);cell.append(badge);
    }
  }
  function paintScheduleAdd(){
    const view=document.getElementById('dfViewScheduleAdd'),input=document.getElementById('scheduleAddCompany'),hidden=document.getElementById('scheduleAddCompanyId');if(!view||!input)return;
    const picked=[...view.querySelectorAll('#scheduleSelectedCompanies [data-company-id],#scheduleSelectedCompanies [data-id]')];
    const ids=[hidden?.value,...picked.map(node=>node.dataset.companyId||node.dataset.id)],names=[input.value,...picked.map(node=>node.dataset.companyName||node.dataset.name||'')];
    const hits=findAll(ids,names);let note=document.getElementById('dfWatchScheduleNote');
    if(!hits.length){note?.remove();return;}
    const html=hits.map(hit=>'<b>관리대상 업체</b> · '+esc(hit.name)+(memo(hit)?' · '+esc(memo(hit)):'')).join('<br>');
    if(!note){note=document.createElement('div');note.id='dfWatchScheduleNote';note.setAttribute('role','status');(input.closest('label')||input).after(note);}
    if(note.innerHTML!==html)note.innerHTML=html;
  }
  // ── 매출·수금 ERP 업체 목록: 업체명 옆에서 지정·해제
  // ERP 업체 키는 사업자번호 숫자이거나 'name:업체명'. 같은 사업자번호(없으면 같은 업체명)의 업체현황 업체를 모두 잇는다.
  function companiesForErp(key,name){
    const biz=/^\d{10}$/.test(text(key))?text(key):'';
    if(biz){const hits=state.byBiz?.get(biz);if(hits?.length)return hits;}
    return state.byErpName?.get(erpKey(name))||[];
  }
  function paintErp(){
    const ledger=document.getElementById('dfErpLedger');if(!ledger)return;
    // 업체 목록 창은 처음 열 때 만들어지므로, 보이는 순간부터 다시 그려질 때마다 따라 그린다.
    if(!ledger._dfWatchObserved){ledger._dfWatchObserved=true;new MutationObserver(schedulePaint).observe(ledger,{childList:true,subtree:true});}
    if(!state.loadedAt){load(false);return;}
    const edit=canEdit();
    for(const row of ledger.querySelectorAll('tr[data-erp-customer]')){
      const cell=row.querySelector('td.col-company'),link=cell?.querySelector('[data-erp-open-detail]');if(!cell||!link)continue;
      const hits=companiesForErp(row.dataset.erpCustomer,link.textContent),on=hits.length>0&&hits.every(company=>company.watch),some=hits.some(company=>company.watch);
      const due=!!row.querySelector('.col-state .df-erp-state.due');
      const kind=!hits.length?(due?'none':''):on?'on':some?'part':'off';
      let pill=cell.querySelector('.df-watch-erp');
      if(!kind){pill?.remove();continue;}
      if(pill&&pill.dataset.busy==='1')continue;
      if(!pill){pill=document.createElement('button');pill.type='button';pill.className='df-watch-erp';link.after(pill);}
      const label=kind==='on'?'관리대상':kind==='part'?'관리대상 (일부)':kind==='off'?'관리대상 지정':'업체현황 미연결';
      if(pill.dataset.kind!==kind||pill.textContent!==label){pill.dataset.kind=kind;pill.textContent=label;}
      pill.classList.toggle('quiet',kind==='off'&&!due);cell.classList.add('df-watch-cell');
      pill.disabled=kind==='none'||!edit;
      pill.title=kind==='none'?'업체현황에서 같은 사업자번호나 업체명을 찾지 못했습니다. 업체현황의 업체정보 창에서 직접 지정해 주세요.':(kind==='on'?'누르면 해제합니다. ':'누르면 직원 화면에 관리대상으로 표시됩니다. ')+'업체현황: '+hits.map(company=>company.name).join(', ');
      pill.onclick=kind==='none'?null:async event=>{
        event.preventDefault();event.stopPropagation();if(!canEdit())return;
        const turnOn=kind!=='on';pill.dataset.busy='1';pill.disabled=true;pill.textContent='저장 중';
        try{for(const company of hits){if(!!company.watch!==turnOn)await save(company.id,turnOn,'','erp');}}
        catch(error){global.alert('관리대상 '+(turnOn?'지정':'해제')+'을 저장하지 못했습니다.\n'+text(error?.message||error));}
        delete pill.dataset.busy;pill.dataset.kind='';paint();
      };
    }
  }
  function paintErpSafe(){try{paintErp();}catch(error){}}
  function paint(){style();try{paintCompanyList();paintCalendar();paintDay();paintScheduleAdd();paintEditor();paintErp();}catch(error){global.DF_DIAG?.warn?.('COMPANY-WATCH','표시 실패',text(error?.message||error));}}
  function schedulePaint(){clearTimeout(state.timer);state.timer=setTimeout(paint,60);}

  // ── 업체정보 창 맨 위: 관리자는 지정·해제, 직원은 보기만
  function paintEditor(){
    const body=document.getElementById('companyModalBody'),company=state.editor;let box=document.getElementById('dfWatchEditor');
    const modal=document.getElementById('companyModal');
    if(!body||!company||!company.OnlineId||!modal||modal.hidden){box?.remove();return;}
    const hit=find([company.OnlineId,company.Id],[]),edit=canEdit();
    if(!edit&&!hit){box?.remove();return;}
    const signature=[company.OnlineId,edit,hit&&edit?hit.reason:'',!!hit,hit?hit.source:''].join('|');
    if(box&&box.dataset.signature===signature&&box.parentNode===body&&body.firstElementChild===box)return;
    if(box&&box.dataset.busy==='1')return;
    box?.remove();box=document.createElement('div');box.id='dfWatchEditor';box.dataset.signature=signature;box.className=hit?'on':'';
    box.innerHTML=edit
      ?'<label><input type="checkbox" data-watch-on'+(hit?' checked':'')+'><strong>관리대상 업체</strong></label><input type="text" data-watch-reason maxlength="60" placeholder="메모 (직원 화면에는 보이지 않습니다)" value="'+esc(hit?hit.reason:'')+'" aria-label="관리대상 메모"><button type="button" data-watch-save>적용</button><small data-watch-status>'+(hit&&hit.at?esc(hit.at.slice(0,10))+(hit.by?' '+esc(hit.by):'')+' 지정'+(hit.source==='erp'?' (매출 ERP)':''):'직원 화면에는 "관리대상" 표시만 나옵니다')+'</small>'
      :'<strong>관리대상 업체</strong>';
    body.prepend(box);
    const button=box.querySelector('[data-watch-save]');if(!button)return;
    button.onclick=async()=>{
      const on=box.querySelector('[data-watch-on]').checked,reason=box.querySelector('[data-watch-reason]').value,status=box.querySelector('[data-watch-status]');
      button.disabled=true;box.dataset.busy='1';status.textContent='저장 중';
      try{await save(company.OnlineId,on,reason);delete box.dataset.busy;box.dataset.signature='';paintEditor();const next=document.querySelector('#dfWatchEditor [data-watch-status]');if(next)next.textContent=on?'관리대상으로 지정했습니다':'관리대상에서 해제했습니다';}
      catch(error){delete box.dataset.busy;button.disabled=false;status.textContent='저장하지 못했습니다: '+text(error?.message||error);}
    };
  }
  function wrapEditor(){
    const base=global.dfV75OpenCompanyEditor;if(typeof base!=='function'||base._dfWatch)return;
    const wrapped=function(company,isNew){const result=base.apply(this,arguments);try{state.editor=isNew||!company||company.ContractOnly?null:{Id:text(company.Id),OnlineId:text(company.OnlineId)};load(false);paintEditor();}catch(error){}return result;};
    wrapped._dfWatch=true;global.dfV75OpenCompanyEditor=wrapped;
  }

  function install(){
    style();wrapEditor();
    const watch=(id,options)=>{const node=document.getElementById(id);if(node)new MutationObserver(schedulePaint).observe(node,options||{childList:true});};
    watch('companyTbody');watch('scheduleCalendarGrid');watch('scheduleDayTbody');watch('companyModalBody');
    watch('companyModal',{attributes:true,attributeFilter:['hidden','style','class']});
    const add=document.getElementById('dfViewScheduleAdd');
    if(add){for(const type of ['input','change','click','keyup'])add.addEventListener(type,schedulePaint,true);new MutationObserver(schedulePaint).observe(add,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','style','value']});}
    document.addEventListener('click',event=>{if(event.target.closest?.('[data-view="company"],[data-view="schedule"],[data-view="schedule-add"],[data-view="billing"]'))load(false);},true);
    for(const type of ['click','change','input'])document.addEventListener(type,event=>{if(event.target.closest?.('#dfViewBilling,.df-erp-overlay'))setTimeout(paintErpSafe,150);},true);
    global.addEventListener('focus',()=>load(false));
    let tries=0;const first=setInterval(()=>{tries+=1;if(user()){load(true).then(ok=>{if(ok||tries>40)clearInterval(first);});}else if(tries>120)clearInterval(first);},1500);
  }
  global.DF_COMPANY_WATCH={load,find,findAll,save,paint,canEdit,companiesForErp,state};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(install,0),{once:true});else setTimeout(install,0);
})(window,document);
