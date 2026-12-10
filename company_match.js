/* DREAMFOREN · 업체 매칭·점검
 * 계약 ↔ 업체(공장) 연결 상태를 점검하고, 사람이 직접 연결·추가·제외할 수 있는 화면.
 * 읽기는 자유롭게, 쓰기는 계약의 연결 정보(extra_data / contract_company_links)만 바꿉니다.
 * 업체·시설·측정기록 데이터는 수정하거나 삭제하지 않습니다. */
(function(root){
  'use strict';
  const doc=root.document,VERSION='match-2.0.0',IGNORE_KEY='df_match_ignored_v1';
  const S={open:false,busy:false,loaded:false,tab:'contract',data:null,issues:[],sel:'',q:'',undo:[],msg:'',msgKind:'',ignored:new Set(),pop:null,filter:'need'};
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
  async function actDeactivate(company){
    if(typeof dfMenuRequire==='function'&&!dfMenuRequire('company','update',dfV68IsAdmin?.()))throw Error('업체 수정 권한이 없습니다.');
    if(S.data.linkedCurrent.has(company.id))throw Error('진행 중인 계약에 연결된 업체입니다. 먼저 계약 연결을 푸세요.');
    const q=await Sites().request(dfSupabase.from('companies').update({active:false}).eq('id',company.id).select('id'),'업체 사용 안 함');
    if(q.error)throw q.error;
    S.undo.push({companyId:company.id,text:cname(company)+' 사용 안 함'});
    root.DF_DIAG?.info?.('MATCH','업체 사용 안 함',company.id);
    await after();
  }
  async function actUndo(){
    const u=S.undo.pop();if(!u)return;
    if(u.companyId){
      const q=await Sites().request(dfSupabase.from('companies').update({active:true}).eq('id',u.companyId),'되돌리기');if(q.error)throw q.error;
      await after();return;
    }
    require('update');
    const db=dfSupabase,api=Sites().request;
    let r=await api(db.from('contracts').update({extra_data:u.prevExtra}).eq('id',u.contractId),'되돌리기');if(r.error)throw r.error;
    if(u.prevLink){r=await api(db.from('contract_company_links').upsert({contract_id:u.contractId,company_id:u.prevLink,linked_by:dfCloudUser.id,linked_at:new Date().toISOString()},{onConflict:'contract_id'}),'되돌리기');if(r.error)throw r.error;}
    else{r=await api(db.from('contract_company_links').delete().eq('contract_id',u.contractId),'되돌리기');if(r.error)throw r.error;}
    root.DF_DIAG?.info?.('MATCH','되돌리기',u.text);
    await after();
  }

  /* ── 화면 (게시판 형식) ── */
  const siteLine=c=>'<b>'+esc(cname(c))+'</b><small>'+esc([fmtBiz(c.biz_no)||'사업자번호 없음',clean(c.address)||'주소 없음'].join(' · '))+'</small>';
  const statInfo=r=>{let l=isCur(r)?'계약중':'종료';try{const k=root.dfV68ContractStatus?.(r);if(k?.label)l=k.label;}catch(_){}return {label:l,cur:isCur(r)};};
  const stat=r=>{const s=statInfo(r);return '<span class="mc-st '+(s.cur?'on':'off')+'">'+esc(s.label)+'</span>';};
  const cdate=r=>(clean(r.start_date)||clean(r.contract_date)||'-')+' ~ '+(clean(r.end_date)||'-');
  const sname=r=>contractSiteName(r).replace(/\[\.\]/g,' / ');
  const live=()=>S.issues.filter(i=>!S.ignored.has(i.key));
  function contractIssues(id){return live().filter(i=>i.contract&&i.contract.id===id);}
  function contractCands(id){const seen=new Set(),out=[];for(const i of contractIssues(id))if(i.type==='siblings'||i.type==='multiname')for(const x of i.cands)if(!seen.has(x.c.id)){seen.add(x.c.id);out.push(x);}return out;}
  function chips(id){
    const list=contractIssues(id),out=[];
    if(list.some(i=>i.type==='unlinked'))out.push('<span class="mc-chip bad">업체 연결 안 됨</span>');
    const n=contractCands(id).length;if(n)out.push('<span class="mc-chip warn">공장 '+n+'곳 매칭 필요</span>');
    if(list.some(i=>i.type==='bizmismatch'))out.push('<span class="mc-chip warn">사업자번호 다름</span>');
    return out.join('');
  }
  function companyOptions(d,q,skip){
    const k=N(q),bq=B(q),list=[];
    for(const c of d.active){if(list.length>=50)break;if(skip?.has(c.id))continue;if(!k||N(c.name+' '+c.address).includes(k)||(bq.length>=3&&B(c.biz_no).includes(bq)))list.push(c);}
    return list;
  }
  const optHtml=list=>'<option value="">'+(list.length?'업체 선택':'검색 결과 없음')+'</option>'+list.map(c=>'<option value="'+esc(c.id)+'">'+esc(cname(c)+' · '+(fmtBiz(c.biz_no)||'번호 없음')+' · '+(clean(c.address)||'주소 없음'))+'</option>').join('');
  function contractBoard(){
    const d=S.data,q=N(S.q),need=new Set(live().filter(i=>i.contract).map(i=>i.contract.id));
    let rows=d.contracts.filter(r=>S.filter==='need'?need.has(r.id):S.filter==='cur'?isCur(r):S.filter==='old'?!isCur(r):true);
    if(q)rows=rows.filter(r=>N([r.contract_no,contractSiteName(r),r.requester_name,(d.sitesOf.get(r.id)||[]).map(c=>c.name).join(' ')].join(' ')).includes(q));
    rows.sort((a,b)=>{const na=need.has(a.id),nb=need.has(b.id);if(na!==nb)return na?-1:1;const ca=isCur(a),cb=isCur(b);if(ca!==cb)return ca?-1:1;return clean(b.contract_date||b.start_date).localeCompare(clean(a.contract_date||a.start_date));});
    const total=rows.length;rows=rows.slice(0,300);
    if(!rows.length)return '<div class="mc-empty">'+(S.filter==='need'&&!q?'확인이 필요한 계약이 없습니다.':'해당하는 계약이 없습니다.')+'</div>';
    return '<div class="mc-board"><table><thead><tr><th>계약번호</th><th>측정대상 사업장</th><th>계약기간</th><th>계약상태</th><th>연결 업체</th><th>확인 사항</th></tr></thead><tbody>'+
      rows.map(r=>{const s=d.sitesOf.get(r.id)||[];return '<tr data-act="open-contract" data-id="'+esc(r.id)+'" tabindex="0"><td class="mc-no">'+esc(r.contract_no)+'</td><td class="mc-nm">'+esc(sname(r))+'</td><td class="mc-dt">'+esc(cdate(r))+'</td><td>'+stat(r)+'</td><td>'+(s.length?esc(cname(s[0]))+(s.length>1?' <em>외 '+(s.length-1)+'곳</em>':''):'<span class="mc-none">없음</span>')+'</td><td>'+chips(r.id)+'</td></tr>';}).join('')+
      '</tbody></table></div>'+(total>300?'<p class="mc-foot">'+total+'건 중 300건 표시 · 검색으로 좁혀 주세요.</p>':'');
  }
  function groupBoard(){
    const d=S.data,q=N(S.q),label={bizdup:'사업자번호 중복',namedup:'이름 비슷',bizbad:'번호 형식'};
    let rows=live().filter(i=>!i.contract).map(i=>({i,list:i.list||[i.company]}));
    if(q)rows=rows.filter(x=>N(x.list.map(c=>c.name+' '+c.biz_no).join(' ')).includes(q));
    if(!rows.length)return '<div class="mc-empty">'+(q?'해당하는 업체가 없습니다.':'중복이 의심되는 업체가 없습니다.')+'</div>';
    return '<div class="mc-board"><table><thead><tr><th>구분</th><th>업체</th><th>사업자번호</th><th>업체 수</th><th>진행 계약</th><th>설비</th></tr></thead><tbody>'+
      rows.map(({i,list})=>{
        const cur=list.reduce((n,c)=>n+((d.usage.get(c.id)||{cur:0}).cur),0),fac=list.reduce((n,c)=>n+(d.facCount.get(c.id)||0),0);
        const nm=esc(cname(list[0]))+(list.length>1?' <em>외 '+(list.length-1)+'곳</em>':'');
        const biz=i.type==='bizdup'?fmtBiz(i.biz):(list.map(c=>fmtBiz(c.biz_no)).find(Boolean)||'-');
        return '<tr data-act="open-group" data-key="'+esc(i.key)+'" tabindex="0"><td><span class="mc-chip '+(i.type==='bizbad'?'bad':'info')+'">'+label[i.type]+'</span></td><td class="mc-nm">'+nm+'</td><td class="mc-dt">'+esc(biz)+'</td><td class="mc-dt">'+list.length+'</td><td>'+(cur?'<span class="mc-st on">'+cur+'건</span>':'<span class="mc-none">없음</span>')+'</td><td class="mc-dt">'+fac+'</td></tr>';
      }).join('')+'</tbody></table></div>';
  }
  function historyRows(d,contracts,curId){
    if(!contracts.length)return '<div class="mc-none mc-pad">계약 이력이 없습니다.</div>';
    return '<table class="mc-mini"><thead><tr><th>계약번호</th><th>측정대상 사업장</th><th>계약기간</th><th>상태</th></tr></thead><tbody>'+contracts.map(r=>'<tr class="'+(r.id===curId?'cur':'')+'" data-act="open-contract" data-id="'+esc(r.id)+'"><td class="mc-no">'+esc(r.contract_no)+'</td><td>'+esc(sname(r))+'</td><td class="mc-dt">'+esc(cdate(r))+'</td><td>'+stat(r)+'</td></tr>').join('')+'</tbody></table>';
  }
  const byDate=(a,b)=>clean(b.contract_date||b.start_date).localeCompare(clean(a.contract_date||a.start_date));
  function contractPop(id){
    const d=S.data,r=d.contracts.find(x=>x.id===id);if(!r)return '';
    const sites=d.sitesOf.get(id)||[],primary=sites[0],extra=additional(r),resolved=new Set(sites.map(c=>c.id)),missing=extra.filter(i=>!resolved.has(i)),extraSet=new Set(extra);
    const cands=contractCands(id),issues=contractIssues(id),mis=issues.find(i=>i.type==='bizmismatch');
    const bizSet=new Set(sites.map(c=>B(c.biz_no)).filter(Boolean)),own=Sites().site(r).biz;if(own)bizSet.add(own);
    const related=d.contracts.filter(x=>x.id===id||(d.sitesOf.get(x.id)||[]).some(c=>resolved.has(c.id))||(bizSet.size&&bizSet.has(Sites().site(x).biz))).sort(byDate);
    const skip=new Set(resolved);
    let h='<header class="mc-pop-head"><div><h3>'+esc(r.contract_no)+' '+stat(r)+'</h3><p>'+esc(sname(r))+' · '+esc(cdate(r))+'</p></div><button type="button" class="mc-x" data-act="close-pop" aria-label="닫기">×</button></header><div class="mc-pop-body">';
    h+='<section><h4>연결 업체</h4><ul class="mc-sites">';
    h+=primary?'<li><span class="mc-role">대표</span><div>'+siteLine(primary)+'</div></li>':'<li class="none"><span class="mc-role bad">대표</span><div><b>연결된 업체 없음</b></div></li>';
    for(const c of sites.slice(1))h+='<li><span class="mc-role sub">공장</span><div>'+siteLine(c)+'</div>'+(extraSet.has(c.id)?'<button type="button" class="mc-btn danger" data-act="remove-site" data-id="'+esc(id)+'" data-company="'+esc(c.id)+'">제외</button>':'')+'</li>';
    for(const m of missing)h+='<li class="none"><span class="mc-role bad">없음</span><div><b>삭제된 공장</b><small>업체현황에 없는 공장입니다</small></div><button type="button" class="mc-btn danger" data-act="remove-site" data-id="'+esc(id)+'" data-company="'+esc(m)+'">삭제</button></li>';
    h+='</ul>'+(mis?'<p class="mc-warnline">계약서 사업자번호 '+esc(fmtBiz(mis.cbiz))+' ≠ 업체 '+esc(fmtBiz(mis.site.biz_no))+'</p>':'');
    h+='<div class="mc-pick" data-pick="main"><input type="search" placeholder="업체 검색" data-pick-q><select data-pick-sel>'+optHtml(companyOptions(d,'',new Set(primary?[primary.id]:[])))+'</select><button type="button" class="mc-btn" data-act="set-main" data-id="'+esc(id)+'">'+(primary?'대표 변경':'대표로 연결')+'</button></div></section>';
    if(primary){
      if(cands.length)h+='<section class="mc-need"><h4>매칭 필요 <span>'+cands.length+'</span></h4><ul class="mc-check">'+cands.map(x=>'<li><label><input type="checkbox" data-cand="'+esc(x.c.id)+'" checked><span>'+siteLine(x.c)+'</span></label><button type="button" class="mc-btn danger" data-act="deactivate" data-company="'+esc(x.c.id)+'">사용 안 함</button></li>').join('')+'</ul><div class="mc-actions"><button type="button" class="mc-btn primary" data-act="add-sites" data-id="'+esc(id)+'">선택한 공장 추가</button></div></section>';
      h+='<section><h4>공장 추가</h4><div class="mc-pick" data-pick="add"><input type="search" placeholder="공장 검색" data-pick-q><select data-pick-sel>'+optHtml(companyOptions(d,'',skip))+'</select><button type="button" class="mc-btn" data-act="add-one" data-id="'+esc(id)+'">추가</button></div></section>';
    }
    h+='<section><h4>계약 현황 <span>'+related.length+'</span></h4>'+historyRows(d,related,id)+'</section>';
    if(issues.length)h+='<footer class="mc-pop-foot"><button type="button" class="mc-link" data-act="ignore-contract" data-id="'+esc(id)+'">확인 사항 숨기기</button></footer>';
    return h+'</div>';
  }
  function groupPop(key){
    const d=S.data,i=live().find(x=>x.key===key);if(!i)return '';
    const list=i.list||[i.company],title={bizdup:'사업자번호 중복 · '+fmtBiz(i.biz),namedup:'이름이 비슷한 업체',bizbad:'사업자번호 형식 오류'}[i.type];
    let h='<header class="mc-pop-head"><div><h3>'+esc(title)+'</h3><p>업체 '+list.length+'곳</p></div><button type="button" class="mc-x" data-act="close-pop" aria-label="닫기">×</button></header><div class="mc-pop-body">';
    for(const c of list){
      const cs=d.contracts.filter(r=>(d.sitesOf.get(r.id)||[]).some(x=>x.id===c.id)).sort(byDate),lock=d.linkedCurrent.has(c.id);
      h+='<section><h4>'+esc(cname(c))+' <small>'+esc(fmtBiz(c.biz_no)||'번호 없음')+' · 설비 '+(d.facCount.get(c.id)||0)+'</small>'+(lock?'<span class="mc-lock">진행 계약 있음</span>':'<button type="button" class="mc-btn danger mc-del" data-act="deactivate" data-company="'+esc(c.id)+'">업체 사용 안 함</button>')+'</h4>'+historyRows(d,cs,'')+'</section>';
    }
    return h+'<footer class="mc-pop-foot"><button type="button" class="mc-link" data-act="ignore" data-key="'+esc(key)+'">문제 없음으로 숨기기</button></footer></div>';
  }
  function renderBody(){
    if(!host)return;const d=S.data;
    host.querySelector('[data-body]').innerHTML=!d?'<div class="mc-empty">불러오는 중…</div>':(S.tab==='group'?groupBoard():contractBoard());
  }
  function render(){
    if(!host)return;
    const d=S.data,lv=live(),need=new Set(lv.filter(i=>i.contract).map(i=>i.contract.id)).size,grp=lv.filter(i=>!i.contract).length;
    host.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.tab===S.tab);const n=b.querySelector('i');if(n)n.textContent=d?(b.dataset.tab==='group'?grp:need):'';});
    host.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('on',b.dataset.filter===S.filter));
    host.querySelector('[data-filters]').hidden=S.tab!=='contract';
    renderBody();
    const pop=host.querySelector('[data-pop]');let html='';
    if(d&&S.pop)html=S.pop.kind==='contract'?contractPop(S.pop.id):groupPop(S.pop.key);
    if(!html)S.pop=null;
    if(html){
      const last=S.undo[S.undo.length-1];
      html+='<div class="mc-pop-bar"><span class="mc-msg '+esc(S.msgKind)+'" data-pop-msg>'+esc(S.msg)+'</span>'+(last?'<button type="button" class="mc-btn" data-act="undo">되돌리기 · '+esc(last.text)+'</button>':'')+'</div>';
    }
    pop.hidden=!html;pop.innerHTML=html?'<div class="mc-pop-box" role="dialog" aria-modal="true">'+html+'</div>':'';
    const msg=host.querySelector('[data-msg]');msg.textContent=S.msg;msg.className='mc-msg '+S.msgKind;
    const u=host.querySelector('[data-undo]');u.hidden=!S.undo.length;u.title=S.undo.length?S.undo[S.undo.length-1].text:'';
    const ig=host.querySelector('[data-unignore]');ig.hidden=!S.ignored.size;
  }
  function say(t,k){S.msg=t;S.msgKind=k||'';if(!host)return;host.querySelectorAll('[data-msg],[data-pop-msg]').forEach(m=>{m.textContent=t;m.className='mc-msg '+(k||'');});}
  async function load(quiet){
    if(S.busy&&!quiet)return;
    if(!quiet){S.busy=true;say('불러오는 중…');}
    try{
      Sites().invalidateReads();
      const d=indexData(await fetchAll());S.data=d;S.issues=computeIssues(d);
      if(!S.loaded){S.loaded=true;if(!live().some(i=>i.contract))S.filter='cur';}
      if(!quiet)say('');
    }catch(e){say('불러오지 못했습니다: '+(e.message||e),'bad');}
    finally{S.busy=false;render();}
  }
  async function run(label,fn){
    if(S.busy)return;S.busy=true;say(label+' 중…');
    try{await fn();say(label+' 완료','ok');}
    catch(e){say(label+' 실패: '+(e.message||e),'bad');}
    finally{S.busy=false;render();}
  }
  function shell(){
    return '<div class="mc-shell"><header class="mc-top"><h2>업체 매칭 · 점검</h2><div class="mc-top-actions"><span class="mc-msg" data-msg role="status"></span><button type="button" class="mc-btn" data-undo data-act="undo" hidden>되돌리기</button><button type="button" class="mc-btn" data-act="reload">새로 점검</button><button type="button" class="mc-btn" data-act="close">닫기</button></div></header>'+
      '<div class="mc-bar"><nav class="mc-tabs"><button type="button" data-tab="contract">계약 <i></i></button><button type="button" data-tab="group">업체 중복 <i></i></button></nav>'+
      '<div class="mc-filters" data-filters><button type="button" data-filter="need">확인 필요</button><button type="button" data-filter="cur">진행 계약</button><button type="button" data-filter="old">만료·종료</button><button type="button" data-filter="all">전체</button></div>'+
      '<button type="button" class="mc-link" data-unignore data-act="unignore" hidden>숨긴 항목 다시 보기</button>'+
      '<input type="search" class="mc-search" placeholder="계약번호 · 업체명 검색" data-q autocomplete="off"></div>'+
      '<div class="mc-body" data-body></div><div class="mc-pop" data-pop hidden></div></div>';
  }
  function selectedCompany(box){const id=box.querySelector('[data-pick-sel]').value;return S.data.byId.get(id)||null;}
  function bind(){
    host.addEventListener('click',e=>{
      if(e.target.matches('[data-pop]')){S.pop=null;render();return;}
      const t=e.target.closest('[data-act],[data-tab],[data-filter]');if(!t)return;
      if(t.dataset.tab){S.tab=t.dataset.tab;render();return;}
      if(t.dataset.filter){S.filter=t.dataset.filter;render();return;}
      const a=t.dataset.act,d=S.data,contract=d?.contracts.find(r=>r.id===t.dataset.id);
      if(a==='close')return close();
      if(a==='reload')return load();
      if(a==='undo'){const last=S.undo[S.undo.length-1];if(last&&root.confirm('방금 한 작업을 되돌릴까요?\n'+last.text))run('되돌리기',actUndo);return;}
      if(a==='unignore'){S.ignored.clear();saveIgnored();render();return;}
      if(a==='ignore'){S.ignored.add(t.dataset.key);saveIgnored();S.pop=null;render();return;}
      if(a==='close-pop'){S.pop=null;render();return;}
      if(a==='deactivate'){
        const c=d.byId.get(t.dataset.company);if(!c)return;
        if(!root.confirm(cname(c)+' 을(를) 사용 안 함으로 바꿀까요?\n\n업체현황과 매칭 대상에서 빠집니다.\n설비·측정 기록은 지워지지 않고 남습니다.'))return;
        return run('업체 사용 안 함',()=>actDeactivate(c));
      }
      if(a==='open-group'){S.pop={kind:'group',key:t.dataset.key};render();return;}
      if(!contract)return;
      if(a==='open-contract'){S.pop={kind:'contract',id:contract.id};render();return;}
      if(a==='ignore-contract'){contractIssues(contract.id).forEach(i=>S.ignored.add(i.key));saveIgnored();render();return;}
      if(a==='set-main'){
        const c=selectedCompany(t.closest('.mc-pick'));if(!c)return say('업체를 먼저 고르세요.','bad');
        const cur=(d.sitesOf.get(contract.id)||[])[0];
        if(!root.confirm('계약 '+contract.contract_no+'의 대표 업체를\n'+(cur?cname(cur)+' → ':'')+cname(c)+'\n(으)로 연결할까요?'))return;
        return run('대표 업체 연결',()=>actSetMain(contract,c));
      }
      if(a==='add-sites'){
        const ids=[...t.closest('section').querySelectorAll('[data-cand]:checked')].map(x=>x.dataset.cand),cs=ids.map(i=>d.byId.get(i)).filter(Boolean);
        if(!cs.length)return say('추가할 공장을 체크해 주세요.','bad');
        if(!root.confirm('계약 '+contract.contract_no+'에 공장 '+cs.length+'곳을 추가할까요?\n\n'+cs.map(c=>'· '+cname(c)).join('\n')))return;
        return run('공장 추가',()=>actAdd(contract,cs));
      }
      if(a==='add-one'){
        const c=selectedCompany(t.closest('.mc-pick'));if(!c)return say('공장을 먼저 고르세요.','bad');
        if(!root.confirm('계약 '+contract.contract_no+'에 '+cname(c)+' 을(를) 추가할까요?'))return;
        return run('공장 추가',()=>actAdd(contract,[c]));
      }
      if(a==='remove-site'){
        const c=d.byId.get(t.dataset.company)||{id:t.dataset.company,name:'삭제된 공장'};
        if(!root.confirm('계약 '+contract.contract_no+'에서 '+cname(c)+' 을(를) 제외할까요?\n업체·설비 자료는 지워지지 않습니다.'))return;
        return run('공장 제외',()=>actRemove(contract,c));
      }
    });
    host.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('tr[data-act]'))e.target.click();});
    // 한글 입력 중에는 입력칸을 다시 그리지 않고 목록만 바꾼다.
    host.addEventListener('input',e=>{
      if(e.target.matches('[data-q]')){S.q=e.target.value;renderBody();return;}
      if(e.target.matches('[data-pick-q]')){
        const box=e.target.closest('.mc-pick'),sel=box.querySelector('[data-pick-sel]'),d=S.data,id=S.pop?.id;
        const sites=d.sitesOf.get(id)||[],skip=new Set(box.dataset.pick==='add'?sites.map(c=>c.id):sites.slice(0,1).map(c=>c.id));
        sel.innerHTML=optHtml(companyOptions(d,e.target.value,skip));
        if(sel.options.length===2)sel.selectedIndex=1;
      }
    });
    // 왼쪽 메뉴에서 다른 화면을 누르면 점검 화면을 닫고 그 화면으로 간다.
    const navTarget=e=>{if(!S.open)return null;const t=e.target?.closest?.('.df-sidebar a,.df-sidebar button,.df-sidebar-brand,#dfBrandHomeReset,.df-mobile-nav a,.df-mobile-nav button');return t&&t.id!=='dfMatchCenterNav'?t:null;};
    root.addEventListener('pointerdown',e=>{if(navTarget(e)){S.pop=null;close();}},true);
    root.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&navTarget(e)){S.pop=null;close();}},true);
    doc.addEventListener('keydown',e=>{if(!S.open||e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;if(S.pop){S.pop=null;render();}else close();});
  }
  function positionHost(){
    if(!host||host.hidden)return;const main=doc.querySelector('.df-main-area');
    const set=(l,t)=>{host.style.left=l+'px';host.style.top=t+'px';host.style.setProperty('--mc-left',l+'px');host.style.setProperty('--mc-top',t+'px');};
    if(!main||root.innerWidth<=768){set(0,0);return;}
    const r=main.getBoundingClientRect();set(Math.max(0,r.left),Math.max(0,r.top));
  }
  async function open(opts){
    if(typeof dfSupabase==='undefined'||!dfSupabase||typeof dfCloudUser==='undefined'||!dfCloudUser){root.alert('로그인한 뒤에 사용할 수 있습니다.');return;}
    if(!host){host=doc.createElement('div');host.id='dfMatchCenter';host.className='mc-root';host.innerHTML=shell();doc.body.append(host);bind();root.addEventListener('resize',positionHost);}
    host.hidden=false;S.open=true;doc.documentElement.classList.add('mc-locked');positionHost();
    if(opts?.contractId){S.pop={kind:'contract',id:opts.contractId};S.tab='contract';S.filter='all';}
    render();await load();
  }
  function close(){if(!host)return;S.pop=null;host.hidden=true;host.querySelector('[data-pop]').hidden=true;S.open=false;doc.documentElement.classList.remove('mc-locked');}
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
