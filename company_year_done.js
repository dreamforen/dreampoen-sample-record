/* 업체현황 연도 완료 처리 (v120.86)
   하반기부터 계약했거나 측정 면제로 연 1회만 측정하는 업체처럼, 주기대로는 횟수가 모자라도
   "이 해는 완료"로 표시할 수 있게 한다. 측정일·측정주기·일정 자료는 읽기만 하고 바꾸지 않는다.
   표시는 company_year_completions 표에 업체·연도별로 따로 적는다. */
(function(){
  'use strict';
  const TABLE='company_year_completions',REASONS=Object.freeze(['하반기부터 계약','측정 면제(연 1회)','다른 반기 측정으로 갈음','기타']);
  const S={map:new Map(),loaded:false,loading:null,noTable:false,owner:'',company:null,busy:false,message:''};
  const clean=v=>String(v??'').trim();
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const db=()=>{try{return dfSupabase;}catch(_){return null;}};
  const user=()=>{try{return dfCloudUser?.id||'';}catch(_){return '';}};
  const can=()=>{try{return typeof dfMenuCan==='function'?!!dfMenuCan('company','update'):!!user();}catch(_){return false;}};
  const uuid=c=>{const v=clean(c?.OnlineId||c?.online_id);return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():'';};
  const key=(id,year)=>id+':'+Number(year);
  const reasonOf=(c,year)=>{const id=uuid(c);return id&&S.map.has(key(id,year))?S.map.get(key(id,year)):null;};
  const missingTable=e=>!!e&&(e.code==='PGRST205'||e.code==='42P01'||/company_year_completions/.test(clean(e.message)));

  function rerender(){
    try{if(typeof companyRender==='function')companyRender();}catch(_){}
    try{if(typeof dfHomeRenderProgress==='function')dfHomeRenderProgress();}catch(_){}
    decorate();
  }
  function load(force){
    const me=user(),client=db();
    if(!me||!client)return Promise.resolve(false);
    if(S.loading)return S.loading;
    if(S.loaded&&S.owner===me&&!force)return Promise.resolve(true);
    S.loading=(async()=>{
      try{
        const map=new Map();
        for(let from=0;;from+=1000){
          const r=await client.from(TABLE).select('company_id,year,reason').range(from,from+999);
          if(r.error){if(missingTable(r.error)){S.noTable=true;S.map=new Map();S.loaded=true;S.owner=me;return false;}throw r.error;}
          for(const row of r.data||[])if(clean(row.company_id)&&Number(row.year))map.set(key(clean(row.company_id).toLowerCase(),row.year),clean(row.reason));
          if((r.data||[]).length<1000)break;
        }
        if(user()!==me)return false;
        S.noTable=false;S.map=map;S.loaded=true;S.owner=me;return true;
      }catch(error){console.warn('[연도 완료 처리] 불러오기 실패',error);return false;}
      finally{S.loading=null;}
    })();
    return S.loading.then(ok=>{rerender();return ok;});
  }
  function ensure(){const me=user();if(!me){if(S.loaded){S.map=new Map();S.loaded=false;S.owner='';}return;}if(!S.loaded||S.owner!==me)load();}

  /* ── 진행 판정: 완료 처리한 업체·연도는 완료로 본다 ── */
  function wrapProgress(){
    const base=window.dfV1206ProgressInfo;
    if(typeof base!=='function'||base.dfYearDone)return;
    const wrapped=function(c,year){
      const result=base.apply(this,arguments),reason=reasonOf(c,year);
      if(result&&reason!==null){
        result.manualDone=reason||'완료 처리';
        if(!result.ok||result.memoStatus){result.autoNext=result.next;result.ok=true;result.next='완료 처리'+(reason?' · '+reason:'');delete result.memoStatus;delete result.memoDetail;}
      }
      return result;
    };
    Object.assign(wrapped,base);wrapped.dfYearDone=true;window.dfV1206ProgressInfo=wrapped;
  }

  /* ── 업체정보 창의 측정일 이력에 버튼 넣기 ── */
  function boxHtml(year,reason){
    const able=can();
    if(S.noTable)return '<span class="cyd-note">완료 처리는 SQL_v120_86_연도완료처리.txt 실행 뒤에 쓸 수 있습니다.</span>';
    if(reason===null)return '<button type="button" class="company-btn secondary" data-cyd-set="'+year+'"'+(able&&!S.busy?'':' disabled')+' title="측정 횟수가 주기보다 적어도 이 해를 완료로 표시합니다">'+year+'년 완료 처리</button>';
    const list=REASONS.includes(reason)||!reason?REASONS:[reason,...REASONS];
    return '<span class="cyd-done">✔ '+year+'년 완료 처리됨</span><select data-cyd-reason="'+year+'" aria-label="'+year+'년 완료 처리 사유"'+(able&&!S.busy?'':' disabled')+'>'+list.map(r=>'<option'+(r===(reason||REASONS[0])?' selected':'')+'>'+esc(r)+'</option>').join('')+'</select><button type="button" class="company-btn secondary" data-cyd-clear="'+year+'"'+(able&&!S.busy?'':' disabled')+'>취소</button>';
  }
  function decorate(){
    const host=document.getElementById('v12063CompanyDateList'),id=uuid(S.company);
    if(!host)return;
    host.querySelectorAll('details.v442-date-year').forEach(group=>{
      const year=Number(group.dataset.v442DateYear),body=group.querySelector(':scope > div');if(!year||!body)return;
      let box=body.querySelector(':scope > .cyd-box');
      if(!id||!S.loaded){if(box)box.remove();return;}
      const reason=S.map.has(key(id,year))?S.map.get(key(id,year)):null,state=[year,reason===null?'-':reason,S.busy?1:0,can()?1:0,S.noTable?1:0,S.message].join('|');
      if(!box){box=document.createElement('div');box.className='cyd-box';body.append(box);}
      else if(box!==body.lastElementChild)body.append(box);
      if(box.dataset.cydState!==state){box.dataset.cydState=state;box.innerHTML=boxHtml(year,reason)+(S.message?'<span class="cyd-msg" role="status">'+esc(S.message)+'</span>':'');}
      const summary=group.querySelector(':scope > summary');let badge=summary?.querySelector('.cyd-badge');
      if(reason!==null&&summary&&!badge){badge=document.createElement('span');badge.className='cyd-badge';badge.textContent='완료 처리됨';summary.append(badge);}
      if(reason===null&&badge)badge.remove();
    });
  }
  async function change(kind,year,reason){
    const company=S.company,id=uuid(company),me=user(),client=db();year=Number(year);
    if(S.busy||!id||!year)return;
    S.message='';
    try{
      if(!me||!client)throw Error('온라인 DB에 로그인해주세요.');
      if(!can())throw Error('업체 수정 권한이 없습니다.');
      if(S.noTable)throw Error('SQL_v120_86_연도완료처리.txt를 먼저 실행해주세요.');
      S.busy=true;decorate();
      let r;
      if(kind==='clear')r=await client.from(TABLE).delete().eq('company_id',id).eq('year',year);
      else r=await client.from(TABLE).upsert({company_id:id,year,reason:clean(reason)||REASONS[0],updated_by:me,updated_at:new Date().toISOString()},{onConflict:'company_id,year'}).select('company_id');
      if(r.error){if(missingTable(r.error)){S.noTable=true;throw Error('SQL_v120_86_연도완료처리.txt를 먼저 실행해주세요.');}throw r.error;}
      if(kind==='clear')S.map.delete(key(id,year));else S.map.set(key(id,year),clean(reason)||REASONS[0]);
      S.message=kind==='clear'?'완료 처리를 취소했습니다.':'저장했습니다.';
    }catch(error){S.message='저장 실패 · '+(error?.message||error);}
    finally{S.busy=false;rerender();const shown=S.message;setTimeout(()=>{if(S.message===shown){S.message='';decorate();}},4000);}
  }
  function bindModal(){
    const body=document.getElementById('companyModalBody');if(!body||body.dataset.cydBound)return;body.dataset.cydBound='1';
    body.addEventListener('click',event=>{
      const set=event.target.closest?.('[data-cyd-set]');if(set){event.preventDefault();change('set',set.dataset.cydSet,REASONS[0]);return;}
      const clear=event.target.closest?.('[data-cyd-clear]');if(clear){event.preventDefault();change('clear',clear.dataset.cydClear);}
    });
    body.addEventListener('change',event=>{const select=event.target.closest?.('[data-cyd-reason]');if(select){event.stopPropagation();change('set',select.dataset.cydReason,select.value);}},true);
    let queued=false;
    new MutationObserver(()=>{if(queued)return;queued=true;Promise.resolve().then(()=>{queued=false;decorate();});}).observe(body,{childList:true,subtree:true});
  }
  function wrapEditor(){
    const base=window.dfV75OpenCompanyEditor;
    if(typeof base!=='function'||base.dfYearDone)return;
    const wrapped=function(company,isNew){
      S.company=isNew?null:(company||null);S.message='';
      const out=base.apply(this,arguments);
      bindModal();ensure();decorate();
      return out;
    };
    /* 다른 기능이 붙여 둔 표시(중복 연결 방지용)를 그대로 넘겨준다. */
    Object.assign(wrapped,base);wrapped.dfYearDone=true;window.dfV75OpenCompanyEditor=wrapped;
  }
  function style(){
    if(document.getElementById('cydStyle'))return;
    const el=document.createElement('style');el.id='cydStyle';
    el.textContent='.cyd-box{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-left:auto;padding-left:10px}.cyd-box select{height:32px;padding:4px 8px;border:1px solid #bdcfdb;border-radius:6px;background:#fff;font:inherit;font-size:12.5px;color:#28485e}.cyd-done{display:inline-flex;align-items:center;font-size:12.5px;font-weight:700;color:#1e6b45;background:#e8f5ee;border:1px solid #b9dcc8;border-radius:6px;padding:5px 9px}.cyd-badge{margin-left:8px;font-size:11px;font-weight:700;color:#1e6b45;background:#e8f5ee;border-radius:4px;padding:1px 6px}.cyd-note,.cyd-msg{font-size:12px;color:#6b7c8f}.cyd-msg{flex-basis:100%;text-align:right}';
    document.head.append(el);
  }
  function init(){
    style();wrapProgress();wrapEditor();
    for(const id of ['dfViewCompany','dfViewHome']){const el=document.getElementById(id);if(el)new MutationObserver(ensure).observe(el,{attributes:true,attributeFilter:['hidden','style','class']});}
    try{db()?.auth?.onAuthStateChange?.(()=>setTimeout(ensure,0));}catch(_){}
    document.addEventListener('df:menu-permissions-changed',()=>{ensure();decorate();});
    setTimeout(ensure,1200);setTimeout(ensure,4000);
  }
  window.DFCompanyYearDone={state:S,REASONS,load,reasonOf,decorate};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
