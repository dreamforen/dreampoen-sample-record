/* DREAMFOREN · 업체 매칭·점검
 * 계약 ↔ 업체(공장) 연결 상태를 점검하고, 사람이 직접 연결·추가·제외할 수 있는 화면.
 * 읽기는 자유롭게, 쓰기는 계약의 연결 정보(extra_data / contract_company_links)만 바꿉니다.
 * 업체·시설·측정기록 데이터는 수정하거나 삭제하지 않습니다. */
(function(root){
  'use strict';
  const doc=root.document,VERSION='match-1.0.0',IGNORE_KEY='df_match_ignored_v1';
  const S={open:false,busy:false,loaded:false,tab:'check',data:null,issues:[],sel:'',q:'',undo:[],msg:'',msgKind:'',ignored:new Set(),pop:'',cq:''};
  let host=null;
  try{JSON.parse(root.localStorage.getItem(IGNORE_KEY)||'[]').forEach(k=>S.ignored.add(k));}catch(_){}
  const clean=v=>String(v??'').trim();
  const esc=v=>clean(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const Sites=()=>root.DFContractSites;
  const N=v=>Sites().name(v),B=v=>Sites().biz(v);
  const isActive=c=>c&&c.active!==false;
  const isCur=r=>typeof root.dfV73ContractIsCurrent==='function'?!!root.dfV73ContractIsCurrent(r):true;
  const cname=c=>clean(c?.name).replace(/\s+/g,' ');
  const contractSiteName=r=>clean(r.target_name)||clean(r.requester_name);
  const fmtBiz=v=>{const d=B(v);return d.length===10?d.slice(0,3)+'-'+d.slice(3,5)+'-'+d.slice(5):clean(v);};
  const saveIgnored=()=>{try{root.localStorage.setItem(IGNORE_KEY,JSON.stringify([...S.ignored]));}catch(_){}};
  const can=a=>{try{return !!root.dfMenuCan?.('contract',a,root.dfV68IsAdmin?.());}catch(_){return false;}};

  /* ── 이름 해석 ── */
  const baseKey=name=>N(name).replace(/제?\d+(공장|호|호기|사업장|지점)?$/,'').replace(/(공장|사업장|지점)$/,'');
  const numTok=name=>{const s=N(name);const m=s.match(/(\d+)(?=공장|호|지점|사업장)/)||s.match(/(\d+)$/);return m?m[1]:'';};

  /* ── 자료 읽기 ── */
  async function fetchAll(){
    const F=root.dfV68FetchAll;if(typeof F!=='function')throw Error('앱 데이터 함수를 찾지 못했습니다. 새로고침해주세요.');
    const [contracts,companies,links,facilities]=await Promise.all([
      F('contracts','*','contract_date'),
      F('companies','id,legacy_id,name,biz_no,address,active,updated_at'),
      F('contract_company_links','contract_id,company_id'),
      F('facilities','id,company_id')
    ]);
    return {contracts,companies,links,facilities};
  }
  function indexData(d){
    d.active=d.companies.filter(isActive);
    d.byId=new Map(d.companies.map(c=>[c.id,c]));
    d.resolve=Sites().resolverAll(d.active,d.links);
    d.sitesOf=new Map();d.usage=new Map();
    d.facCount=new Map();for(const f of d.facilities)d.facCount.set(f.company_id,(d.facCount.get(f.company_id)||0)+1);
    d.linkedCurrent=new Set();
    for(const r of d.contracts){
      const sites=d.resolve(r);d.sitesOf.set(r.id,sites);const cur=isCur(r);
      for(const c of sites){
        const u=d.usage.get(c.id)||{cur:0,old:0};if(cur)u.cur++;else u.old++;d.usage.set(c.id,u);
        if(cur)d.linkedCurrent.add(c.id);
      }
    }
    return d;
  }

  /* ── 문제 찾기 ── */
  function candidatesFor(d,r){
    const s=Sites().site(r),b=s.biz,out=[],seen=new Set();
    const add=(c,why)=>{if(!seen.has(c.id)){seen.add(c.id);out.push({c,why});}};
    if(b)d.active.filter(c=>B(c.biz_no)===b).forEach(c=>add(c,'사업자번호 같음'));
    const key=baseKey(s.name);
    if(key.length>=2)d.active.filter(c=>baseKey(c.name)===key).forEach(c=>add(c,'이름 비슷함'));
    return out;
  }
  function computeIssues(d){
    const out=[],cur=d.contracts.filter(isCur);
    for(const r of cur){
      const sites=d.sitesOf.get(r.id)||[];
      if(!sites.length){out.push({type:'unlinked',key:'unlinked:'+r.id,contract:r,cands:candidatesFor(d,r)});continue;}
      const have=new Set(sites.map(c=>c.id)),primary=sites[0],pk=baseKey(primary.name),pn=numTok(primary.name),pb=B(primary.biz_no);
      // 계약서에 [.]로 여러 공장 이름이 적힌 경우
      const names=contractSiteName(r).split(/\[\.\]|\n/).map(clean).filter(Boolean);
      if(names.length>1){
        const found=[],lost=[];
        for(const n of names){const c=d.active.find(x=>N(x.name)===N(n));if(c){if(!have.has(c.id))found.push({c,why:'계약서에 이름이 적혀 있음'});}else lost.push(n);}
        if(found.length||lost.length)out.push({type:'multiname',key:'multiname:'+r.id+':'+found.map(x=>x.c.id).sort().join(','),contract:r,sites,cands:found,lost});
      }
      // 같은 업체의 다른 공장이 연결 없이 숨어 있는 경우
      const sib=[];
      for(const c of d.active){
        if(have.has(c.id)||d.linkedCurrent.has(c.id))continue;
        const sameBiz=pb&&B(c.biz_no)===pb,sameKey=pk.length>=2&&baseKey(c.name)===pk;
        if(sameKey&&numTok(c.name)!==pn)sib.push({c,why:'같은 업체의 다른 공장으로 보임'});
        else if(sameBiz&&!sameKey)sib.push({c,why:'사업자번호 같음'});
      }
      if(sib.length)out.push({type:'siblings',key:'siblings:'+r.id+':'+sib.map(x=>x.c.id).sort().join(','),contract:r,sites,cands:sib});
      const cb=B(r.target_biz_no||r.requester_biz_no);
      if(cb&&pb&&cb!==pb)out.push({type:'bizmismatch',key:'bizmismatch:'+r.id,contract:r,site:primary,cbiz:cb});
    }
    const byBiz=new Map();
    for(const c of d.active){const b=B(c.biz_no);if(b)(byBiz.get(b)||byBiz.set(b,[]).get(b)).push(c);}
    for(const [b,list] of byBiz)if(list.length>1)out.push({type:'bizdup',key:'bizdup:'+b+':'+list.map(c=>c.id).sort().join(','),biz:b,list});
    const byName=new Map();
    for(const c of d.active){const k=baseKey(c.name);if(k.length<2)continue;const kk=k+'|'+numTok(c.name);(byName.get(kk)||byName.set(kk,[]).get(kk)).push(c);}
    for(const [k,list] of byName){
      if(list.length<2)continue;
      const biz=new Set(list.map(c=>B(c.biz_no)).filter(Boolean));
      if(biz.size===1&&list.every(c=>B(c.biz_no)))continue; // 위 사업자번호 중복에서 이미 보여줌
      out.push({type:'namedup',key:'namedup:'+list.map(c=>c.id).sort().join(','),list});
    }
    for(const c of d.active){const b=B(c.biz_no);if(clean(c.biz_no)&&b.length!==10)out.push({type:'bizbad',key:'bizbad:'+c.id,company:c});}
    return out;
  }

  /* ── 쓰기 (계약의 연결 정보만) ── */
  const require=a=>{if(typeof root.dfMenuRequire==='function'&&!root.dfMenuRequire('contract',a,root.dfV68IsAdmin?.()))throw Error('계약 수정 권한이 없습니다.');};
  async function freshContract(id){
    const q=await Sites().request(dfSupabase.from('contracts').select('*').eq('id',id).single(),'계약 조회');
    if(q.error)throw q.error;return q.data;
  }
  async function writeExtra(id,mutate){
    const fresh=await freshContract(id),prev=fresh.extra_data==null?null:JSON.parse(JSON.stringify(fresh.extra_data));
    const next=mutate({...(fresh.extra_data||{})});
    let q=dfSupabase.from('contracts').update({extra_data:next}).eq('id',id);
    if(fresh.updated_at)q=q.eq('updated_at',fresh.updated_at);
    const res=await Sites().request(q.select('*'),'계약 연결 저장');
    if(res.error)throw res.error;
    if(!res.data||res.data.length!==1)throw Error('다른 곳에서 먼저 계약이 바뀌었습니다. 새로고침한 뒤 다시 해주세요.');
    return {prevExtra:prev,prevLink:S.data.links.find(l=>l.contract_id===id)?.company_id||null};
  }
  const additional=r=>Sites().additionalIds(r);
  async function after(){
    Sites().invalidateReads();
    await load(true);
    try{await root.dfV68RefreshCurrentContractCompaniesOnline?.();}catch(_){}
  }
  async function actSetMain(contract,company){
    require('update');
    const fresh=await freshContract(contract.id),prevLink=S.data.links.find(l=>l.contract_id===contract.id)?.company_id||null;
    const prevExtra=fresh.extra_data==null?null:JSON.parse(JSON.stringify(fresh.extra_data));
    await Sites().persistLink(fresh,company);
    S.undo.push({contractId:contract.id,prevExtra,prevLink,text:fresh.contract_no+' · 대표 사업장 → '+cname(company)});
    root.DF_DIAG?.info?.('MATCH','대표 사업장 연결',fresh.contract_no+' → '+company.id);
    await after();
  }
  async function actAdd(contract,companies){
    require('update');
    const ids=companies.map(c=>c.id);
    const rec=await writeExtra(contract.id,x=>{const cur=additional({extra_data:x});x.site_group_version=1;x.additional_site_company_ids=[...new Set([...cur,...ids])];return x;});
    S.undo.push({contractId:contract.id,...rec,text:contract.contract_no+' · 공장 '+companies.length+'곳 추가'});
    root.DF_DIAG?.info?.('MATCH','공장 추가',contract.contract_no+' + '+ids.join(','));
    await after();
  }
  async function actRemove(contract,company){
    require('update');
    const rec=await writeExtra(contract.id,x=>{const cur=additional({extra_data:x}).filter(i=>i!==company.id);x.site_group_version=1;x.additional_site_company_ids=cur;return x;});
    S.undo.push({contractId:contract.id,...rec,text:contract.contract_no+' · '+cname(company)+' 제외'});
    await after();
  }
  async function actUndo(){
    const u=S.undo.pop();if(!u)return;
    require('update');
    const db=dfSupabase,api=Sites().request;
    let r=await api(db.from('contracts').update({extra_data:u.prevExtra}).eq('id',u.contractId),'되돌리기');if(r.error)throw r.error;
    if(u.prevLink){r=await api(db.from('contract_company_links').upsert({contract_id:u.contractId,company_id:u.prevLink,linked_by:dfCloudUser.id,linked_at:new Date().toISOString()},{onConflict:'contract_id'}),'되돌리기');if(r.error)throw r.error;}
    else{r=await api(db.from('contract_company_links').delete().eq('contract_id',u.contractId),'되돌리기');if(r.error)throw r.error;}
    root.DF_DIAG?.info?.('MATCH','되돌리기',u.text);
    await after();
  }

  /* ── 화면 ── */
  const usageText=(d,c)=>{const u=d.usage.get(c.id)||{cur:0,old:0};return '진행 계약 '+u.cur+' · 만료 계약 '+u.old+' · 설비 '+(d.facCount.get(c.id)||0);};
  const siteLine=c=>'<b>'+esc(cname(c))+'</b><small>'+esc([fmtBiz(c.biz_no)||'사업자번호 없음',clean(c.address)||'주소 없음'].join(' · '))+'</small>';
  const stat=r=>{let l=isCur(r)?'진행 중':'만료·종료';try{const k=root.dfV68ContractStatus?.(r);if(k?.label)l=k.label;}catch(_){}return '<span class="mc-tag '+(isCur(r)?'ok':'mute')+'">'+esc(l)+'</span>';};
  const cdate=r=>(clean(r.start_date)||'?')+' ~ '+(clean(r.end_date)||'?');
  function companyOptions(d,q,pre){
    const k=N(q),seen=new Set(),list=[];
    for(const x of pre||[])if(!seen.has(x.c.id)){seen.add(x.c.id);list.push(x.c);}
    if(k||!list.length)for(const c of d.active){if(list.length>=40)break;if(seen.has(c.id))continue;if(!k||N(c.name+c.biz_no+c.address).includes(k)||B(c.biz_no).includes(B(q)||'x')){seen.add(c.id);list.push(c);}}
    return list;
  }
  function pickerHtml(d,id,pre,btn){
    const opts=companyOptions(d,'',pre);
    return '<div class="mc-pick" data-pick="'+esc(id)+'"><input type="search" placeholder="업체 이름·사업자번호로 찾기" data-pick-q><select data-pick-sel>'+
      '<option value="">업체를 고르세요</option>'+opts.map(c=>'<option value="'+esc(c.id)+'">'+esc(cname(c)+' · '+(fmtBiz(c.biz_no)||'번호 없음')+' · '+(clean(c.address)||'주소 없음'))+'</option>').join('')+
      '</select><button type="button" class="mc-btn primary" data-act="set-main" data-id="'+esc(id)+'">'+btn+'</button></div>';
  }
  function issueCard(d,it){
    const ig='<button type="button" class="mc-btn ghost" data-act="ignore" data-key="'+esc(it.key)+'">문제 없음</button>';
    if(it.type==='unlinked'){
      const r=it.contract;
      return '<article class="mc-card bad"><header><span class="mc-tag bad">연결 안 됨</span><h4>'+esc(r.contract_no)+' · '+esc(contractSiteName(r))+'</h4>'+stat(r)+'</header>'+
        '<p>진행 중인 계약인데 어느 업체에도 연결되지 않아 업체현황에 나오지 않아요.</p><p class="mc-sub">계약기간 '+esc(cdate(r))+'</p>'+
        (it.cands.length?'<div class="mc-hint">비슷한 업체: '+it.cands.map(x=>esc(cname(x.c))+'('+x.why+')').join(', ')+'</div>':'<div class="mc-hint">비슷한 업체를 찾지 못했어요. 아래에서 직접 골라 주세요.</div>')+
        pickerHtml(d,r.id,it.cands,'이 업체로 연결')+'</article>';
    }
    if(it.type==='siblings'||it.type==='multiname'){
      const r=it.contract,title=it.type==='multiname'?'계약서에는 적혀 있는데 연결이 빠진 공장':'같은 업체의 다른 공장이 숨어 있을 수 있어요';
      return '<article class="mc-card warn"><header><span class="mc-tag warn">공장 확인</span><h4>'+esc(r.contract_no)+' · '+esc(contractSiteName(r).replace(/\[\.\]/g,' / '))+'</h4>'+stat(r)+'<small class="mc-sub">'+esc(cdate(r))+'</small></header>'+
        '<p>'+title+'. 지금 이 계약에 연결된 공장: <b>'+it.sites.map(c=>esc(cname(c))).join(', ')+'</b></p>'+
        '<ul class="mc-check">'+it.cands.map(x=>'<li><label><input type="checkbox" data-cand="'+esc(x.c.id)+'" checked><span>'+siteLine(x.c)+'<em>'+esc(x.why)+' · '+esc(usageText(d,x.c))+'</em></span></label></li>').join('')+'</ul>'+
        (it.lost?.length?'<div class="mc-hint">업체현황에서 못 찾은 이름: '+it.lost.map(esc).join(', ')+'</div>':'')+
        '<div class="mc-actions"><button type="button" class="mc-btn primary" data-act="add-sites" data-id="'+esc(r.id)+'" data-key="'+esc(it.key)+'">선택한 공장을 이 계약에 추가</button>'+ig+'</div></article>';
    }
    if(it.type==='bizmismatch'){
      const r=it.contract;
      return '<article class="mc-card warn"><header><span class="mc-tag warn">번호 다름</span><h4>'+esc(r.contract_no)+' · '+esc(contractSiteName(r))+'</h4>'+stat(r)+'</header>'+
        '<p>계약서의 사업자번호(<b>'+esc(fmtBiz(it.cbiz))+'</b>)와 연결된 업체(<b>'+esc(cname(it.site))+'</b>, '+esc(fmtBiz(it.site.biz_no))+')의 번호가 달라요.</p>'+
        '<div class="mc-actions"><button type="button" class="mc-btn" data-act="open-contract" data-id="'+esc(r.id)+'">이 계약 연결 확인하기</button>'+ig+'</div></article>';
    }
    if(it.type==='bizdup'||it.type==='namedup'){
      const head=it.type==='bizdup'?'사업자번호 '+fmtBiz(it.biz)+' 가 여러 업체에 있어요':'이름이 거의 같은 업체가 둘 이상 있어요';
      return '<article class="mc-card info"><header><span class="mc-tag info">중복 의심</span><h4>'+esc(head)+'</h4></header>'+
        '<p>같은 공장이 두 번 등록된 것일 수도, 서로 다른 공장일 수도 있어요. 아래 사용 현황을 보고 판단해 주세요.</p>'+
        '<ul class="mc-dup">'+it.list.map(c=>'<li>'+siteLine(c)+'<em>'+esc(usageText(d,c))+'</em></li>').join('')+'</ul>'+
        '<div class="mc-actions">'+ig+'</div></article>';
    }
    if(it.type==='bizbad'){
      const c=it.company;
      return '<article class="mc-card info"><header><span class="mc-tag info">번호 형식</span><h4>'+esc(cname(c))+'</h4></header><p>사업자번호 <b>'+esc(c.biz_no)+'</b> 가 10자리가 아니에요. 업체현황에서 바로잡아 주세요.</p><div class="mc-actions">'+ig+'</div></article>';
    }
    return '';
  }
  function issueRow(d,it){
    let who='',sum='',tag='';
    if(it.contract){const r=it.contract;who='<b>'+esc(r.contract_no)+'</b><span>'+esc(contractSiteName(r).replace(/\[\.\]/g,' / '))+'</span>';tag=stat(r)+'<small class="mc-sub">'+esc(cdate(r))+'</small>';}
    if(it.type==='unlinked')sum='업체 연결 안 됨';
    else if(it.type==='siblings'||it.type==='multiname')sum='숨은 공장 '+it.cands.length+'곳: '+it.cands.map(x=>esc(cname(x.c))).join(', ');
    else if(it.type==='bizmismatch')sum='사업자번호가 업체와 다름';
    else if(it.type==='bizdup'){who='<b>'+esc(fmtBiz(it.biz))+'</b><span>사업자번호 중복</span>';sum=it.list.map(c=>esc(cname(c))).join(' / ');}
    else if(it.type==='namedup'){who='<b>이름 비슷한 업체</b>';sum=it.list.map(c=>esc(cname(c))).join(' / ');}
    else if(it.type==='bizbad'){who='<b>'+esc(cname(it.company))+'</b><span>사업자번호 형식</span>';sum=esc(it.company.biz_no);}
    return '<li class="mc-row"><div class="mc-row-who">'+who+'</div><div class="mc-row-tag">'+tag+'</div><div class="mc-row-sum">'+sum+'</div><button type="button" class="mc-btn primary" data-act="open-issue" data-key="'+esc(it.key)+'">처리하기</button></li>';
  }
  function issueText(d,it){return N([it.contract?.contract_no,it.contract?contractSiteName(it.contract):'',(it.cands||[]).map(x=>x.c.name).join(' '),(it.list||[]).map(c=>c.name).join(' '),it.company?.name,(it.sites||[]).map(c=>c.name).join(' ')].join(' '));}
  function checkView(){
    const d=S.data,q=N(S.cq),vis=S.issues.filter(i=>!S.ignored.has(i.key)&&(!q||issueText(d,i).includes(q)));
    const groups=[['unlinked','연결이 끊긴 계약'],['multiname','계약서에 적힌 공장 중 빠진 것'],['siblings','숨어 있을 수 있는 공장'],['bizmismatch','사업자번호가 다른 연결'],['bizdup','사업자번호 중복'],['namedup','이름이 비슷한 업체'],['bizbad','사업자번호 형식']];
    let html='<input type="search" class="mc-search mc-checkq" placeholder="계약번호·업체명으로 찾기 (예: 미코)" data-check-q value="'+esc(S.cq)+'">';
    let n=0;
    for(const [t,label] of groups){
      const list=vis.filter(i=>i.type===t);if(!list.length)continue;n+=list.length;
      html+='<section class="mc-group"><h3>'+label+' <span>'+list.length+'</span></h3><ul class="mc-rows">'+list.map(i=>issueRow(d,i)).join('')+'</ul></section>';
    }
    if(!n)html+='<div class="mc-empty"><b>'+(q?'찾는 항목이 없어요.':'발견된 문제가 없어요.')+'</b></div>';
    const hidden=S.issues.length-S.issues.filter(i=>!S.ignored.has(i.key)).length;
    html+=(hidden?'<p class="mc-foot">"문제 없음"으로 숨긴 항목 '+hidden+'개 · <button type="button" class="mc-link" data-act="unignore">다시 보기</button></p>':'');
    const cur=S.pop&&S.issues.find(i=>i.key===S.pop&&!S.ignored.has(i.key));
    if(cur)html+='<div class="mc-pop" data-mc-pop><div class="mc-pop-box"><button type="button" class="mc-btn mc-pop-x" data-act="close-pop">닫기</button>'+issueCard(d,cur)+'</div></div>';else S.pop='';
    return html;
  }
  function contractView(){
    const d=S.data,q=N(S.q);
    const list=d.contracts.filter(r=>!q||N(r.contract_no+contractSiteName(r)+clean(r.requester_name)).includes(q)).sort((a,b)=>{const ca=isCur(a),cb=isCur(b);return ca===cb?clean(b.contract_date).localeCompare(clean(a.contract_date)):ca?-1:1;}).slice(0,120);
    const sel=d.contracts.find(r=>r.id===S.sel);
    let right='<div class="mc-empty"><b>왼쪽에서 계약을 고르세요.</b><p>그 계약에 묶인 공장을 보고, 바꾸거나 추가할 수 있어요.</p></div>';
    if(sel){
      const sites=d.sitesOf.get(sel.id)||[],extraIds=new Set(additional(sel)),primary=sites[0];
      right='<div class="mc-detail"><header><h3>'+esc(sel.contract_no)+'</h3>'+stat(sel)+'</header>'+
        '<p class="mc-sub">'+esc(contractSiteName(sel).replace(/\[\.\]/g,' / '))+' · '+esc(cdate(sel))+'</p>'+
        '<h4>대표 사업장</h4>'+(primary?'<div class="mc-site main">'+siteLine(primary)+'<em>'+esc(usageText(d,primary))+'</em></div>':'<div class="mc-site none">연결된 업체가 없어요</div>')+
        pickerHtml(d,sel.id,candidatesFor(d,sel),primary?'대표 사업장 바꾸기':'이 업체로 연결')+
        '<h4>같은 계약의 다른 공장 <span>'+Math.max(0,sites.length-1)+'</span></h4>'+
        (sites.length>1?'<ul class="mc-sites">'+sites.slice(1).map(c=>'<li><div>'+siteLine(c)+'</div>'+(extraIds.has(c.id)?'<button type="button" class="mc-btn danger" data-act="remove-site" data-id="'+esc(sel.id)+'" data-company="'+esc(c.id)+'">제외</button>':'')+'</li>').join('')+'</ul>':'<div class="mc-site none">추가된 공장이 없어요</div>')+
        '<div class="mc-pick" data-pick-add="'+esc(sel.id)+'"><input type="search" placeholder="추가할 공장 이름으로 찾기" data-pick-q><select data-pick-sel><option value="">공장을 고르세요</option>'+
        d.active.filter(c=>!sites.some(s=>s.id===c.id)).slice(0,60).map(c=>'<option value="'+esc(c.id)+'">'+esc(cname(c)+' · '+(fmtBiz(c.biz_no)||'번호 없음'))+'</option>').join('')+'</select>'+
        '<button type="button" class="mc-btn primary" data-act="add-one" data-id="'+esc(sel.id)+'">공장 추가</button></div></div>';
    }
    return '<div class="mc-split"><aside><input type="search" class="mc-search" placeholder="계약번호·업체명 검색" data-contract-q value="'+esc(S.q)+'"><ul class="mc-list">'+
      list.map(r=>{const s=d.sitesOf.get(r.id)||[];return '<li><button type="button" class="'+(r.id===S.sel?'on':'')+'" data-act="pick-contract" data-id="'+esc(r.id)+'"><b>'+esc(r.contract_no)+'</b><span>'+esc(contractSiteName(r).replace(/\[\.\]/g,' / '))+'</span><em class="'+(s.length?(isCur(r)?'ok':'mute'):'bad')+'">'+(s.length?(isCur(r)?'진행 · 공장 '+s.length:'만료·종료 · 공장 '+s.length):'연결 안 됨')+'</em><small class="mc-dt">'+esc(cdate(r))+'</small></button></li>';}).join('')+'</ul></aside><section>'+right+'</section></div>';
  }
  function render(){
    if(!host)return;
    const d=S.data,vis=S.issues.filter(i=>!S.ignored.has(i.key)),bad=vis.filter(i=>i.type==='unlinked').length;
    host.querySelector('[data-body]').innerHTML=!d?'<div class="mc-empty"><b>불러오는 중…</b></div>':(S.tab==='check'?checkView():contractView());
    host.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===S.tab));
    host.querySelector('[data-sum]').innerHTML=d?'<span class="'+(bad?'bad':'ok')+'">연결 끊긴 계약 '+bad+'</span><span class="'+(vis.length-bad?'warn':'ok')+'">확인 필요 '+(vis.length-bad)+'</span>':'';
    const msg=host.querySelector('[data-msg]');msg.textContent=S.msg;msg.className='mc-msg '+S.msgKind;
    const u=host.querySelector('[data-undo]');u.hidden=!S.undo.length;u.textContent=S.undo.length?'되돌리기 · '+S.undo[S.undo.length-1].text:'';
  }
  function say(t,k){S.msg=t;S.msgKind=k||'';if(host){const m=host.querySelector('[data-msg]');m.textContent=t;m.className='mc-msg '+(k||'');}}
  async function load(quiet){
    if(S.busy&&!quiet)return;
    if(!quiet){S.busy=true;say('연결 상태를 불러오는 중…');}
    try{
      Sites().invalidateReads();
      const d=indexData(await fetchAll());S.data=d;S.issues=computeIssues(d);S.loaded=true;
      if(!quiet)say('');
    }catch(e){say('불러오지 못했어요: '+(e.message||e),'bad');}
    finally{S.busy=false;render();}
  }
  async function run(label,fn){
    if(S.busy)return;S.busy=true;say(label+' 중…');
    try{await fn();say(label+' 완료 ✓ 업체현황에 반영됐어요.','ok');}
    catch(e){say(label+' 실패: '+(e.message||e),'bad');}
    finally{S.busy=false;render();}
  }
  function shell(){
    return '<div class="mc-shell"><header class="mc-top"><div><h2>업체 매칭 · 점검</h2><p>계약과 업체(공장)가 제대로 이어져 있는지 확인하고, 직접 바로잡을 수 있어요.</p></div><div class="mc-top-actions"><span class="mc-sum" data-sum></span><button type="button" class="mc-btn" data-act="reload">새로 점검</button><button type="button" class="mc-btn" data-act="close">닫기</button></div></header>'+
      '<nav class="mc-tabs"><button type="button" data-tab="check">점검 결과</button><button type="button" data-tab="contract">계약별 공장 연결</button><button type="button" class="mc-undo" data-undo hidden data-act="undo"></button></nav><div class="mc-msg" data-msg role="status"></div><div class="mc-body" data-body></div></div>';
  }
  function selectedCompany(box){const id=box.querySelector('[data-pick-sel]').value;return S.data.byId.get(id)||null;}
  function bind(){
    host.addEventListener('click',e=>{
      const t=e.target.closest('[data-act],[data-tab]');if(!t)return;
      if(t.dataset.tab){S.tab=t.dataset.tab;render();return;}
      const a=t.dataset.act,d=S.data,contract=d?.contracts.find(r=>r.id===t.dataset.id);
      if(a==='close')return close();
      if(a==='reload')return load();
      if(a==='undo'){const last=S.undo[S.undo.length-1];if(last&&root.confirm('방금 한 작업을 되돌릴까요?\n'+last.text))run('되돌리기',actUndo);return;}
      if(a==='unignore'){S.ignored.clear();saveIgnored();render();return;}
      if(a==='ignore'){S.ignored.add(t.dataset.key);saveIgnored();render();return;}
      if(a==='open-issue'){S.pop=t.dataset.key;render();return;}
      if(a==='close-pop'){S.pop='';render();return;}
      if(a==='pick-contract'){S.sel=t.dataset.id;render();return;}
      if(a==='open-contract'){S.sel=t.dataset.id;S.tab='contract';render();return;}
      if(!contract)return;
      if(a==='set-main'){
        const c=selectedCompany(t.closest('.mc-pick'));if(!c)return say('연결할 업체를 먼저 고르세요.','bad');
        const cur=(d.sitesOf.get(contract.id)||[])[0];
        if(!root.confirm('계약 '+contract.contract_no+'의 대표 사업장을\n'+(cur?cname(cur)+' → ':'')+cname(c)+'\n(으)로 연결할까요?'))return;
        return run('대표 사업장 연결',()=>actSetMain(contract,c));
      }
      if(a==='add-sites'){
        const ids=[...t.closest('.mc-card').querySelectorAll('[data-cand]:checked')].map(x=>x.dataset.cand),cs=ids.map(i=>d.byId.get(i)).filter(Boolean);
        if(!cs.length)return say('추가할 공장을 체크해 주세요.','bad');
        if(!root.confirm('계약 '+contract.contract_no+'에 다음 공장을 추가할까요?\n\n'+cs.map(c=>'· '+cname(c)).join('\n')+'\n\n업체현황에서 이 공장들이 계약 중으로 보이게 됩니다.'))return;
        return run('공장 추가',()=>actAdd(contract,cs));
      }
      if(a==='add-one'){
        const c=selectedCompany(t.closest('.mc-pick'));if(!c)return say('추가할 공장을 먼저 고르세요.','bad');
        if(!root.confirm('계약 '+contract.contract_no+'에 '+cname(c)+' 을(를) 공장으로 추가할까요?'))return;
        return run('공장 추가',()=>actAdd(contract,[c]));
      }
      if(a==='remove-site'){
        const c=d.byId.get(t.dataset.company);if(!c)return;
        if(!root.confirm('계약 '+contract.contract_no+'에서 '+cname(c)+' 을(를) 제외할까요?\n업체·설비 자료는 지워지지 않고, 이 계약과의 연결만 끊어져요.'))return;
        return run('공장 제외',()=>actRemove(contract,c));
      }
    });
    host.addEventListener('input',e=>{
      if(e.target.matches('[data-contract-q]')){S.q=e.target.value;const pos=e.target.selectionStart;render();const i=host.querySelector('[data-contract-q]');if(i){i.focus();i.setSelectionRange(pos,pos);}return;}
      if(e.target.matches('[data-check-q]')){S.cq=e.target.value;const pos=e.target.selectionStart;render();const i=host.querySelector('[data-check-q]');if(i){i.focus();i.setSelectionRange(pos,pos);}return;}
      if(e.target.matches('[data-pick-q]')){
        const box=e.target.closest('.mc-pick'),sel=box.querySelector('[data-pick-sel]'),d=S.data;
        const sitesIds=new Set((d.sitesOf.get(box.dataset.pickAdd||box.dataset.pick)||[]).map(c=>c.id));
        const adding=!!box.dataset.pickAdd,list=companyOptions(d,e.target.value,null).filter(c=>!adding||!sitesIds.has(c.id));
        sel.innerHTML='<option value="">'+(list.length?'업체를 고르세요':'검색 결과가 없어요')+'</option>'+list.map(c=>'<option value="'+esc(c.id)+'">'+esc(cname(c)+' · '+(fmtBiz(c.biz_no)||'번호 없음')+' · '+(clean(c.address)||'주소 없음'))+'</option>').join('');
      }
    });
    doc.addEventListener('keydown',e=>{if(S.open&&e.key==='Escape'&&!e.defaultPrevented)close();});
  }
  function positionHost(){
    if(!host||host.hidden)return;const main=doc.querySelector('.df-main-area');
    if(!main||root.innerWidth<=768){host.style.left='0';host.style.top='0';return;}
    const r=main.getBoundingClientRect();host.style.left=Math.max(0,r.left)+'px';host.style.top=Math.max(0,r.top)+'px';
  }
  async function open(opts){
    if(typeof dfSupabase==='undefined'||!dfSupabase||typeof dfCloudUser==='undefined'||!dfCloudUser){root.alert('로그인한 뒤에 사용할 수 있습니다.');return;}
    if(!host){host=doc.createElement('div');host.id='dfMatchCenter';host.className='mc-root';host.innerHTML=shell();doc.body.append(host);bind();root.addEventListener('resize',positionHost);}
    host.hidden=false;S.open=true;doc.documentElement.classList.add('mc-locked');positionHost();
    if(opts?.contractId){S.sel=opts.contractId;S.tab='contract';}
    render();await load();
  }
  function close(){if(!host)return;host.hidden=true;S.open=false;doc.documentElement.classList.remove('mc-locked');}
  function mountNav(){
    if(doc.getElementById('dfMatchCenterNav'))return;
    const anchor=doc.getElementById('dfContractStudioNav')||doc.querySelector('[data-menu-panel="contract-docs"] [data-dfcd-nav="documents"]');if(!anchor)return;
    const b=doc.createElement('button');b.type='button';b.className='df-nav-item df-cs-nav';b.id='dfMatchCenterNav';b.textContent='업체 매칭·점검';
    b.addEventListener('click',e=>{e.preventDefault();open().catch(err=>root.alert(err?.message||err));});
    anchor.after(b);
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',()=>setTimeout(mountNav,300));else setTimeout(mountNav,300);
  root.DF_MATCH_CENTER=Object.freeze({version:VERSION,open,close,_test:{state:S,computeIssues,indexData,baseKey,numTok}});
})(window);
