/* v120.77 다른 사업장 설비 인수
 * 계약 수정 창의 "계약 설비" 칸에 버튼 하나를 붙인다.
 * 실제 변경은 서버 함수(df_facility_takeover_v1) 한 번으로 처리해서, 전부 되거나 전부 안 되게 한다.
 * 기존 계약·업체·설비 화면의 동작은 바꾸지 않는다.
 */
(function(){
  'use strict';
  if(typeof window==='undefined'||!window.document)return;
  const RPC='df_facility_takeover_v1';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=v=>String(v??'').trim();
  const norm=v=>clean(v).toLowerCase().normalize('NFKC').replace(/[\s\-_/().,㈜]+/g,'');
  const client=()=>{try{return typeof dfSupabase!=='undefined'?dfSupabase:null}catch(_){return null}};
  const userId=()=>{try{return typeof dfCloudUser!=='undefined'&&dfCloudUser?clean(dfCloudUser.id):''}catch(_){return ''}};
  const canEdit=()=>{try{return !!dfMenuCan('contract','update',dfV68IsAdmin())}catch(_){return false}};
  const companies=()=>{try{return (companyState?.db?.Companies||[]).filter(c=>c&&!c.ContractOnly)}catch(_){return []}};
  const online=c=>clean(c?.OnlineId||c?.id);
  let currentContract=null;

  // ---- 지금 열려 있는 계약을 기억해 둔다 ----
  if(typeof window.dfV70OpenContractEditor==='function'){
    const baseOpen=window.dfV70OpenContractEditor;
    window.dfV70OpenContractEditor=function(r,options){
      currentContract=r&&r.id?r:(options&&options.seed&&options.seed.id?options.seed:null);
      return baseOpen.apply(this,arguments);
    };
  }
  function latestContract(){
    if(!currentContract)return null;
    try{return (dfV68ContractState?.rows||[]).find(r=>clean(r.id)===clean(currentContract.id))||currentContract}catch(_){return currentContract}
  }
  function targetCompany(contract){
    try{
      const list=(typeof dfV75SourceCompanies==='function'?dfV75SourceCompanies():companies()).filter(c=>!c.ContractOnly);
      return window.DFContractSites.resolve(contract,list)||window.DFContractSites.resolve(contract,companies());
    }catch(_){return null}
  }

  // ---- "계약 설비" 칸에 버튼 붙이기 ----
  function attachButton(){
    const section=document.getElementById('v1203ContractCycleSection');
    const head=section?.querySelector('.v1203-cycle-section-head');
    if(!head||head.querySelector('.dfto-open')||!currentContract?.id||!canEdit())return;
    const b=document.createElement('button');
    b.type='button';b.className='company-btn secondary dfto-open';b.textContent='다른 사업장 설비 인수';
    b.title='이사·인수로 다른 사업장의 설비를 넘겨받을 때 사용합니다.';
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open()});
    const badge=head.querySelector('.v1203-cycle-badge');
    if(badge)head.insertBefore(b,badge);else head.appendChild(b);
  }
  function watch(){
    const body=document.getElementById('contractModalBody');if(!body)return;
    style();
    new MutationObserver(()=>{try{attachButton()}catch(_){}}).observe(body,{childList:true,subtree:true});
  }

  function style(){
    if(document.getElementById('dftoStyle'))return;
    const s=document.createElement('style');s.id='dftoStyle';
    s.textContent=`
.v1203-cycle-section-head .dfto-open{margin-left:auto;white-space:nowrap;font-size:12px;padding:6px 11px}
dialog.dfto-back{position:fixed;inset:0;z-index:10050;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;box-sizing:border-box;background:rgba(16,24,40,.45);display:flex;align-items:center;justify-content:center;padding:20px;overflow:hidden}
dialog.dfto-back::backdrop{background:transparent}
.dfto-panel{width:min(760px,100%);max-height:calc(100vh - 40px);display:flex;flex-direction:column;background:#fff;border-radius:16px;box-shadow:0 24px 64px rgba(16,24,40,.24);overflow:hidden;color:#1d2939;font-size:14px;text-align:left}
.dfto-head{display:flex;align-items:flex-start;gap:12px;padding:20px 24px 16px;border-bottom:1px solid #eaecf0}
.dfto-head h2{margin:0 0 4px;font-size:18px;font-weight:700;letter-spacing:-.01em}
.dfto-head p{margin:0;color:#667085;font-size:13px;line-height:1.5}
.dfto-x{margin-left:auto;border:0;background:none;font-size:22px;line-height:1;color:#667085;cursor:pointer;padding:4px 8px;border-radius:8px}
.dfto-x:hover{background:#f2f4f7}
.dfto-body{padding:18px 24px;overflow:auto;display:grid;gap:20px}
.dfto-sec>h3{margin:0 0 8px;font-size:14px;font-weight:700;display:flex;align-items:baseline;gap:8px}
.dfto-sec>h3 small{font-weight:500;color:#667085;font-size:12px}
.dfto-sec>h3 button{margin-left:auto;border:0;background:none;color:#1f5f8b;font-size:12px;font-weight:600;cursor:pointer;padding:2px 4px}
.dfto-search{width:100%;box-sizing:border-box;border:1px solid #d0d5dd;border-radius:10px;padding:10px 12px;font-size:14px}
.dfto-search:focus{outline:2px solid #b9d4e8;border-color:#5b9bc7}
.dfto-list{border:1px solid #eaecf0;border-radius:10px;overflow:hidden;margin-top:8px}
.dfto-list:empty{display:none}
.dfto-row{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-top:1px solid #f2f4f7;width:100%;box-sizing:border-box;background:#fff;border-left:0;border-right:0;border-bottom:0;text-align:left;font:inherit;color:inherit}
.dfto-row:first-child{border-top:0}
button.dfto-row{cursor:pointer}button.dfto-row:hover{background:#f6f9fc}
label.dfto-row{cursor:pointer}label.dfto-row:hover{background:#fafbfc}
.dfto-row input{margin:3px 0 0;flex:none;width:16px;height:16px}
.dfto-row b{display:block;font-weight:600}
.dfto-row span{display:block;color:#667085;font-size:12px;margin-top:2px;overflow-wrap:anywhere}
.dfto-row .dfto-grow{flex:1;min-width:0}
.dfto-row em{font-style:normal;color:#667085;font-size:12px;white-space:nowrap}
.dfto-picked{display:flex;align-items:center;gap:10px;border:1px solid #cfe1ee;background:#f4f9fc;border-radius:10px;padding:10px 12px}
.dfto-picked .dfto-grow{flex:1;min-width:0}
.dfto-picked b{display:block;font-weight:700}.dfto-picked span{display:block;color:#667085;font-size:12px;margin-top:2px}
.dfto-empty{color:#667085;font-size:13px;padding:10px 2px}
.dfto-tag{display:inline-block;margin-left:7px;padding:1px 7px;border-radius:999px;background:#f2f4f7;color:#475467;font-style:normal;font-size:11px;font-weight:600;vertical-align:1px}
.dfto-addr{display:flex;gap:10px;align-items:flex-start;border:1px solid #eaecf0;border-radius:10px;padding:10px 12px;cursor:pointer}
.dfto-addr input{margin:3px 0 0;width:16px;height:16px;flex:none}
.dfto-addr span{display:block;color:#667085;font-size:12px;margin-top:3px;overflow-wrap:anywhere}
.dfto-foot{display:flex;align-items:center;gap:10px;padding:14px 24px;border-top:1px solid #eaecf0;background:#fcfcfd}
.dfto-sum{flex:1;min-width:0;color:#475467;font-size:13px}
.dfto-err{color:#b42318;font-size:13px;white-space:pre-line}
@media(max-width:640px){dialog.dfto-back{padding:0}.dfto-panel{border-radius:0;max-height:100vh;height:100%}.dfto-foot{flex-wrap:wrap}.dfto-sum{flex-basis:100%}}`;
    document.head.appendChild(s);
  }

  // 주소 비교: 띄어쓰기, 괄호 안 동 이름, '경기도/경기' 같은 표기 차이는 같은 주소로 본다.
  const REGION=[['서울특별시','서울'],['부산광역시','부산'],['대구광역시','대구'],['인천광역시','인천'],['광주광역시','광주'],['대전광역시','대전'],['울산광역시','울산'],['세종특별자치시','세종'],['경기도','경기'],['강원특별자치도','강원'],['강원도','강원'],['충청북도','충북'],['충청남도','충남'],['전북특별자치도','전북'],['전라북도','전북'],['전라남도','전남'],['경상북도','경북'],['경상남도','경남'],['제주특별자치도','제주']];
  function addressKey(value){let v=clean(value).normalize('NFKC').replace(/\([^)]*\)/g,'');for(const [long,short] of REGION)if(v.startsWith(long)){v=short+v.slice(long.length);break}return v.replace(/[\s,.\-·]/g,'');}
  const isArchive=c=>clean(c?.Id).startsWith('closed-')||/\(폐쇄 설비\)$/.test(clean(c?.Name));
  function currentIds(){try{return new Set((companyState?.contractCompanies||[]).map(c=>clean(c.Id)))}catch(_){return new Set()}}
  // 업체 상태: '' = 계약 진행 중, 그 밖에는 검색 결과에 표시한다.
  function stateOf(c,ids){if(c?.Active===false)return '숨김';return (ids||currentIds()).has(clean(c?.Id))?'':'계약 없음';}
  const rank=c=>c?.Active===false?2:currentIds().has(clean(c?.Id))?0:1;
  const facName=f=>clean(f.name||f.facility_name||f.prevention_facility)||'이름 없는 설비';
  function facLine(f){
    const parts=[];
    if(clean(f.emission_facility))parts.push('배출 '+clean(f.emission_facility));
    if(clean(f.prevention_facility)&&clean(f.prevention_facility)!==facName(f))parts.push('방지 '+clean(f.prevention_facility));
    if(f.stack_height!=null&&clean(f.stack_height)!=='')parts.push('굴뚝 높이 '+clean(f.stack_height)+'m');
    const w=clean(f.stack_w??f.stack_width),h=clean(f.stack_h);
    if(f.diameter!=null&&clean(f.diameter)!=='')parts.push('지름 '+clean(f.diameter));
    else if(w&&h)parts.push('단면 '+w+'×'+h);
    if(clean(f.cycle))parts.push(clean(f.cycle));
    return parts.join(' · ')||'설비 정보 없음';
  }
  async function loadFacilities(companyId){
    const {data,error}=await client().from('facilities').select('*').eq('company_id',companyId);
    if(error)throw Error(error.message||'설비를 불러오지 못했습니다.');
    return (data||[]).filter(f=>f.active!==false).sort((a,b)=>facName(a).localeCompare(facName(b),'ko'));
  }
  async function implicitContracts(target){
    const S=window.DFContractSites,snapshot=await S.snapshot();
    const resolve=S.resolver(companies(),snapshot.links);
    const linkMap=new Map((snapshot.links||[]).map(l=>[clean(l.contract_id),clean(l.company_id)]));
    return (snapshot.contracts||[]).filter(r=>S.same(resolve(r),target)&&!S.explicitRef(r,linkMap)).map(r=>r.id);
  }

  // ---- 인수 창 ----
  async function open(){
    const contract=latestContract();
    if(!contract?.id)return alert('계약을 먼저 저장한 뒤 사용할 수 있습니다.');
    if(!client()||!userId())return alert('로그인 후 다시 눌러주세요.');
    if(!canEdit())return alert('계약 수정 권한이 필요합니다.');
    if(window.DFContractSites?.hasMultipleSites(contract))return alert('공장이 여러 곳인 계약은 이 기능을 쓸 수 없습니다.');
    const target=targetCompany(contract);
    if(!target||!online(target))return alert('이 계약에 연결된 사업장을 찾지 못했습니다.\n계약의 연결 사업장을 먼저 확인해주세요.');
    style();
    const st={contract,target,source:null,sourceFacilities:[],targetFacilities:[],take:new Set(),close:new Set(),address:true,memo:true,busy:false,error:'',query:''};
    const back=document.createElement('dialog');back.className='dfto-back';back.id='dftoModal';
    back.innerHTML=`<div class="dfto-panel" role="dialog" aria-modal="true" aria-labelledby="dftoTitle">
      <div class="dfto-head"><div><h2 id="dftoTitle">다른 사업장 설비 인수</h2><p><b>${esc(target.Name)}</b>이(가) 다른 사업장의 설비를 넘겨받을 때 사용합니다. 지난 측정 기록은 가져오지 않습니다.</p></div><button type="button" class="dfto-x" aria-label="닫기">×</button></div>
      <div class="dfto-body"></div>
      <div class="dfto-foot"><div class="dfto-sum"></div><button type="button" class="company-btn secondary" data-dfto-cancel>취소</button><button type="button" class="company-btn primary" data-dfto-apply>적용</button></div>
    </div>`;
    document.body.appendChild(back);
    // 계약의 "설비 · 측정주기" 창 위에 떠야 하므로 같은 방식(맨 위 층)으로 연다.
    try{back.showModal()}catch(_){back.setAttribute('open','')}
    const body=back.querySelector('.dfto-body'),sum=back.querySelector('.dfto-sum'),applyBtn=back.querySelector('[data-dfto-apply]');
    // 이 웹의 다른 창과 같이 Esc·바깥 클릭으로는 닫히지 않는다. (아래 계약 창만 닫혀 버리는 일도 막는다)
    const onKey=e=>{if(e.key==='Escape'||e.key==='Esc'){e.preventDefault();e.stopImmediatePropagation()}};
    window.addEventListener('keydown',onKey,true);
    const close=()=>{if(st.busy)return;window.removeEventListener('keydown',onKey,true);try{if(back.open)back.close()}catch(_){}back.remove()};
    back.addEventListener('cancel',e=>e.preventDefault());
    back.querySelector('.dfto-x').onclick=close;back.querySelector('[data-dfto-cancel]').onclick=close;

    try{st.targetFacilities=await loadFacilities(online(target))}catch(e){st.error=e.message||String(e)}

    function candidates(){
      const q=norm(st.query);if(!q)return [];
      // v120.81: 계약이 끝났거나 숨긴 업체도 찾는다(상호·사업자번호만 바뀐 사업장의 설비를 넘겨받는 경우).
      // 설비 인수 때 만들어진 '폐쇄 설비' 보관용 업체는 빼고, 진행 중인 업체를 먼저 보여 준다.
      return companies().filter(c=>online(c)&&online(c)!==online(target)&&!isArchive(c))
        .filter(c=>norm([c.Name,c.BizNo,c.Address].join(' ')).includes(q))
        .sort((a,b)=>rank(a)-rank(b)||clean(a.Name).localeCompare(clean(b.Name),'ko')).slice(0,10);
    }
    function summary(){
      if(st.error){sum.innerHTML=`<span class="dfto-err">${esc(st.error)}</span>`;}
      else if(!st.source)sum.textContent='넘겨받을 사업장을 먼저 골라주세요.';
      else{
        const parts=[`설비 ${st.take.size}개 인수`];
        if(st.close.size)parts.push(`기존 설비 ${st.close.size}개 폐쇄`);
        if(addressWillChange())parts.push('주소 변경');
        sum.textContent=parts.join(' · ');
      }
      applyBtn.disabled=st.busy||!st.source||!st.take.size;
      applyBtn.textContent=st.busy?'적용 중...':'적용';
    }
    const addressDiffers=()=>!!(st.source&&clean(st.source.Address)&&addressKey(st.source.Address)!==addressKey(st.target.Address));
    const addressWillChange=()=>!!(st.address&&addressDiffers());
    function checkList(rows,set,attr){
      return rows.length?`<div class="dfto-list">${rows.map(f=>`<label class="dfto-row"><input type="checkbox" ${attr}="${esc(f.id)}" ${set.has(f.id)?'checked':''}><div class="dfto-grow"><b>${esc(facName(f))}</b><span>${esc(facLine(f))}</span></div></label>`).join('')}</div>`:'';
    }
    function paintResults(){
      const box=body.querySelector('[data-dfto-results]');if(!box)return;
      const list=candidates();
      const ids=currentIds();
      box.innerHTML=list.map(c=>{const tag=stateOf(c,ids);return `<button type="button" class="dfto-row" data-dfto-pick="${esc(online(c))}"><div class="dfto-grow"><b>${esc(c.Name)}${tag?`<i class="dfto-tag">${esc(tag)}</i>`:''}</b><span>${esc([c.BizNo,c.Address].filter(Boolean).join(' · ')||'주소 없음')}</span></div><em>설비 ${(c.Facilities||[]).length}개</em></button>`}).join('');
      const empty=body.querySelector('[data-dfto-noresult]');if(empty)empty.hidden=!(norm(st.query)&&!list.length);
      box.querySelectorAll('[data-dfto-pick]').forEach(b=>b.onclick=()=>pick(b.dataset.dftoPick));
    }
    function paint(){
      const src=st.source;
      const step1=src
        ?`<div class="dfto-picked"><div class="dfto-grow"><b>${esc(src.Name)}${stateOf(src)?`<i class="dfto-tag">${esc(stateOf(src))}</i>`:''}</b><span>${esc([src.BizNo,src.Address].filter(Boolean).join(' · ')||'주소 없음')}</span></div><button type="button" class="company-btn secondary" data-dfto-change>바꾸기</button></div>`
        :`<input type="search" class="dfto-search" data-dfto-search placeholder="업체명 · 사업자번호 · 주소로 찾기" autocomplete="off" value="${esc(st.query)}"><div class="dfto-list" data-dfto-results></div><div class="dfto-empty" data-dfto-noresult hidden>찾는 사업장이 없습니다. 계약이 끝났거나 숨긴 업체도 이름·사업자번호·주소로 찾을 수 있습니다.</div>`;
      let html=`<section class="dfto-sec"><h3>넘겨받을 사업장</h3>${step1}</section>`;
      if(src){
        html+=`<section class="dfto-sec"><h3>가져올 설비 <small>${esc(src.Name)}</small>${st.sourceFacilities.length?'<button type="button" data-dfto-all="take">전체 선택·해제</button>':''}</h3>${checkList(st.sourceFacilities,st.take,'data-dfto-take')||'<div class="dfto-empty">이 사업장에는 등록된 설비가 없습니다.</div>'}</section>`;
        html+=`<section class="dfto-sec"><h3>폐쇄할 기존 설비 <small>${esc(st.target.Name)}</small>${st.targetFacilities.length?'<button type="button" data-dfto-all="close">전체 선택·해제</button>':''}</h3>${checkList(st.targetFacilities,st.close,'data-dfto-close')||'<div class="dfto-empty">기존 설비가 없습니다.</div>'}${st.targetFacilities.length?'<div class="dfto-empty">체크한 설비는 화면에서 사라지고, 지난 기록은 지우지 않고 따로 보관합니다.</div>':''}</section>`;
        const from=clean(st.target.Address)||'주소 없음',to=clean(src.Address);
        html+=`<section class="dfto-sec"><h3>주소</h3>${addressDiffers()
          ?`<label class="dfto-addr"><input type="checkbox" data-dfto-address ${st.address?'checked':''}><div><b>넘겨받은 사업장의 주소로 바꾸기</b><span>${esc(from)} → ${esc(to)}</span></div></label>`
          :`<div class="dfto-empty">${to?'두 사업장의 주소가 같아 바꾸지 않습니다.':'넘겨주는 사업장에 주소가 없어 바꾸지 않습니다.'}</div>`}</section>`;
        html+=`<section class="dfto-sec"><h3>기록</h3><label class="dfto-addr"><input type="checkbox" data-dfto-memo ${st.memo?'checked':''}><div><b>업체 메모에 인수 기록 남기기</b><span>${esc(memoLine(st.target,src,st.take.size))}</span></div></label></section>`;
      }
      body.innerHTML=html;
      const search=body.querySelector('[data-dfto-search]');
      if(search){search.oninput=()=>{st.query=search.value;paintResults()};paintResults();setTimeout(()=>search.focus(),0)}
      body.querySelector('[data-dfto-change]')?.addEventListener('click',()=>{if(st.busy)return;st.source=null;st.take.clear();st.error='';paint()});
      body.querySelectorAll('[data-dfto-take]').forEach(el=>el.onchange=()=>{el.checked?st.take.add(el.dataset.dftoTake):st.take.delete(el.dataset.dftoTake);const line=body.querySelector('[data-dfto-memo]')?.closest('label')?.querySelector('span');if(line)line.textContent=memoLine(st.target,st.source,st.take.size);summary()});
      body.querySelectorAll('[data-dfto-close]').forEach(el=>el.onchange=()=>{el.checked?st.close.add(el.dataset.dftoClose):st.close.delete(el.dataset.dftoClose);summary()});
      body.querySelectorAll('[data-dfto-all]').forEach(b=>b.onclick=()=>{
        const take=b.dataset.dftoAll==='take',rows=take?st.sourceFacilities:st.targetFacilities,set=take?st.take:st.close;
        if(set.size===rows.length)set.clear();else rows.forEach(f=>set.add(f.id));paint();
      });
      const addr=body.querySelector('[data-dfto-address]');if(addr)addr.onchange=()=>{st.address=addr.checked;summary()};
      const memo=body.querySelector('[data-dfto-memo]');if(memo)memo.onchange=()=>{st.memo=memo.checked};
      summary();
    }
    async function pick(id){
      const c=companies().find(x=>online(x)===id);if(!c)return;
      st.error='';st.busy=true;summary();
      try{
        const [src,tgt]=await Promise.all([loadFacilities(id),loadFacilities(online(st.target))]);
        st.source=c;st.sourceFacilities=src;st.targetFacilities=tgt;
        st.take=new Set(src.map(f=>f.id));
        st.close=new Set([...st.close].filter(x=>tgt.some(f=>f.id===x)));
      }catch(e){st.error=e.message||String(e)}
      finally{st.busy=false;paint()}
    }
    applyBtn.onclick=async()=>{
      if(st.busy||!st.source||!st.take.size)return;
      const takeRows=st.sourceFacilities.filter(f=>st.take.has(f.id)),closeRows=st.targetFacilities.filter(f=>st.close.has(f.id));
      const lines=[`${st.target.Name}에 아래 내용을 적용할까요?`,'',`· ${st.source.Name}의 설비 ${takeRows.length}개를 가져옵니다.`];
      if(closeRows.length)lines.push(`· 기존 설비 ${closeRows.length}개를 폐쇄합니다: ${closeRows.map(facName).join(', ')}`);
      if(addressWillChange())lines.push(`· 주소를 바꿉니다: ${clean(st.source.Address)}`);
      lines.push('',`${st.source.Name}의 설비와 기록은 그대로 둡니다.`);
      if(!confirm(lines.join('\n')))return;
      st.busy=true;st.error='';summary();
      try{
        const changeAddress=addressWillChange();
        const linkIds=changeAddress?await implicitContracts(st.target):[];
        const args={p_contract_id:st.contract.id,p_target_company_id:online(st.target),p_source_company_id:online(st.source),
          p_facility_ids:takeRows.map(f=>f.id),p_close_ids:closeRows.map(f=>f.id),p_change_address:changeAddress,p_link_contract_ids:linkIds};
        const work=()=>client().rpc(RPC,args);
        const {data,error}=await (window.DF_STABILITY?.write?window.DF_STABILITY.write('company',online(st.target),work):work());
        if(error){
          if(['PGRST202','42883'].includes(String(error.code||''))||/Could not find the function|does not exist/i.test(String(error.message||'')))
            throw Error('설비 인수 기능이 아직 준비되지 않았습니다.\n관리자가 SQL(v120.77)을 한 번 실행하면 사용할 수 있습니다.');
          throw Error(error.message||'적용하지 못했습니다.');
        }
        if(!data||data.ok!==true)throw Error('적용 결과를 확인하지 못했습니다. 업체현황에서 설비를 확인해주세요.');
        let memoNote='';
        if(st.memo){try{await addMemo(online(st.target),memoLine(st.target,st.source,data.copied))}catch(e){memoNote='메모에 기록을 남기지 못했습니다. 설비 인수는 정상 처리됐습니다.';console.warn('인수 기록 메모 실패',e)}}
        st.busy=false;close();
        await refresh();
        alert([`${st.target.Name} 설비 인수를 마쳤습니다.`,'',
          ...[`· 가져온 설비 ${data.copied}개`,data.closed?`· 폐쇄한 설비 ${data.closed}개`:'',data.address_changed?`· 주소 변경: ${data.new_address}`:''].filter(Boolean),
          ...(memoNote?['',memoNote]:[]),'','계약을 다시 열어 측정주기를 확인해주세요.'].join('\n'));
      }catch(e){st.busy=false;st.error=e.message||String(e);summary()}
    };
    paint();
  }
  const today=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
  function memoLine(target,source,count){return `[설비 인수 ${today()}] ${clean(source?.Name)}${clean(source?.BizNo)?'('+clean(source.BizNo)+')':''}의 설비 ${count}개를 넘겨받음`;}
  // 업체 메모(업체 수정 화면의 메모 칸)에 한 줄을 덧붙인다. 다른 값은 건드리지 않는다.
  async function addMemo(companyId,line){
    const api=client();
    const cur=await api.from('companies').select('id,extra_data,updated_at').eq('id',companyId).maybeSingle();
    if(cur.error)throw cur.error;if(!cur.data)throw Error('업체를 찾지 못했습니다.');
    const extra=cur.data.extra_data&&typeof cur.data.extra_data==='object'?cur.data.extra_data:{},old=clean(extra.CompanyInternalMemo);
    if(old.includes(line))return;
    const next={...extra,CompanyInternalMemo:(old?old+'\n':'')+line};
    const up=await api.from('companies').update({extra_data:next}).eq('id',companyId).eq('updated_at',cur.data.updated_at).select('id').maybeSingle();
    if(up.error)throw up.error;if(!up.data)throw Error('그 사이 업체 정보가 바뀌어 메모를 남기지 못했습니다.');
  }
  async function refresh(){
    try{if(typeof dfV69CloseContractModal==='function')dfV69CloseContractModal()}catch(_){}
    try{window.DFContractSites?.invalidate?.()}catch(_){}
    try{if(typeof dfV68ContractState!=='undefined')dfV68ContractState.loaded=false;if(typeof dfV68LoadContracts==='function')await dfV68LoadContracts(true)}catch(e){console.warn('계약 목록 새로고침 실패',e)}
    try{if(typeof dfV68PullCompanies==='function')await dfV68PullCompanies({render:true})}catch(e){console.warn('업체 목록 새로고침 실패',e)}
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch,{once:true});else watch();
  window.DFFacilityTakeover=Object.freeze({open,_test:{facLine}});
})();
