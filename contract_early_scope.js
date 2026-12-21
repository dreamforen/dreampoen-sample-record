/* v120.81 계약예정 업체 미리 반영
 * 계약 상태는 계약 체결일 기준이라, 체결일이 아직 오지 않은 계약(계약예정)의 업체는
 * 업체현황·일정의 업체 목록에 나오지 않았다. 계약서를 먼저 쓰고 일정을 잡을 수 있도록,
 * "지금 진행 중인 계약이 없는 업체"의 계약예정 계약은 등록한 때부터 진행 계약처럼 다룬다.
 * 이미 진행 중인 계약이 있는 업체(재계약)는 바꾸지 않는다. 내년 계약의 측정주기가 올해 현황에 섞이지 않게 하기 위해서다.
 * 직원 화면의 업체 목록은 서버 함수(df_measurement_company_scope)가 정하므로 SQL(v120.81)도 함께 적용한다.
 */
(function(){
  'use strict';
  if(typeof dfV73ContractIsCurrent!=='function'||typeof dfV73ApplyCompanyStatusFromContracts!=='function'||typeof dfV68ContractStatus!=='function')return;
  const LABEL='계약예정 · 미리 반영';
  const BLOCKED=['계약종결','종결','계약만료','만료','계약중지','중지','계약취소','취소','중도해지','해지','임시저장'];
  const baseCurrent=dfV73ContractIsCurrent,baseApply=dfV73ApplyCompanyStatusFromContracts,baseStatus=dfV68ContractStatus;
  let early=new Set();
  const idOf=r=>String(r?.id??'');
  function isFuture(r){
    const source=String(r?.source_status||'').trim().replace(/\s+/g,'');
    if(BLOCKED.includes(source))return false;
    try{return baseStatus(r).key==='future'}catch(_){return false}
  }
  // 계약 목록과 사업장 연결을 보고 "미리 반영할 계약"을 다시 정한다.
  function compute(contracts,knownLinks){
    const next=new Set();
    try{
      const base=(companyState?.db?.Companies||[]).filter(c=>c.Active!==false);
      const hit=window.DFContractSites.resolverAll(base,knownLinks),busy=new Set(),futures=[];
      for(const r of contracts||[]){
        if(baseCurrent(r)){for(const c of hit(r))busy.add(String(c.Id));}
        else if(isFuture(r)&&idOf(r))futures.push(r);
      }
      for(const r of futures){const sites=hit(r);if(!sites.some(c=>busy.has(String(c.Id))))next.add(idOf(r));}
    }catch(e){console.warn('계약예정 미리 반영 계산 실패 - 기존 기준 유지',e);return new Set();}
    return next;
  }
  dfV73ContractIsCurrent=function(r){return baseCurrent(r)||(early.size>0&&early.has(idOf(r))&&isFuture(r));};
  dfV73ApplyCompanyStatusFromContracts=function(contracts,knownLinks){
    early=compute(contracts,knownLinks);
    return baseApply.apply(this,arguments);
  };
  // 계약관리 목록의 상태 글자만 바꾼다(상태 종류는 그대로 '계약예정').
  dfV68ContractStatus=function(r){
    const st=baseStatus(r);
    return st&&st.key==='future'&&early.has(idOf(r))?{...st,label:LABEL}:st;
  };
  window.DFContractEarlyScope=Object.freeze({has:r=>early.has(idOf(r)),ids:()=>[...early],_test:{compute,isFuture}});
})();
