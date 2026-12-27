/* 적산유량 이어받기: 서버의 최근 기록도 함께 본다 (v120.90)
   지금까지는 '채취 전' 값을 이 태블릿에 보관된 기록에서만 찾았다. 다른 태블릿이나 다른 계정으로 쓴 기록은
   보이지 않아서, 예전 기록의 값이 들어가는 일이 있었다. 서버(자료실)에 저장된 최근 기록의 적산값만 가볍게
   읽어 와서 함께 본다. 읽기만 하고 어떤 기록도 바꾸지 않는다. */
(function(){
  'use strict';
  const TABLE='dreampoen_repository',DAYS=14,LIMIT=120,FRESH_MS=45000;
  // 다른 화면(성적서 추이)이 이미 쓰고 있는 것과 같은 방식으로, 필요한 칸만 골라 읽는다.
  const SELECT='receipt_no,measure_date,company_name,facility_name,rid:measurement_data->id,created:measurement_data->createdAt,updated:measurement_data->updatedAt,deleted:measurement_data->deleted,removed:measurement_data->_deleted,'+
    'team:measurement_data->data->selectedTeam,rtype:measurement_data->data->recordType,before:measurement_data->data->fields->meterBefore,combo_last:measurement_data->data->comboMeterLast,points:measurement_data->data->points,dust_points:measurement_data->data->comboDustPoints';
  const S={rows:[],at:0,owner:'',loading:null,failed:false};
  const clean=v=>String(v??'').trim();
  const db=()=>{try{return dfSupabase;}catch(_){return null;}};
  const user=()=>{try{return dfCloudUser?.id||'';}catch(_){return '';}};
  const day=offset=>{const d=new Date(Date.now()+32400000+offset*86400000);return d.toISOString().slice(0,10);};
  const volumes=list=>Array.isArray(list)?list.slice(0,60).map(p=>({volume:p&&typeof p==='object'?p.volume:''})):[];

  function normalize(row){
    const yes=v=>v===true||v==='true';
    if(!row||yes(row.deleted)||yes(row.removed))return null;
    const receipt=clean(row.receipt_no),date=clean(row.measure_date).slice(0,10);
    if(!receipt||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
    return {id:clean(row.rid)||'cloud:'+receipt,createdAt:clean(row.created),updatedAt:clean(row.updated),_dfMeterCloud:true,
      data:{selectedTeam:clean(row.team)||'2',recordType:clean(row.rtype),comboMeterLast:clean(row.combo_last),comboDustPoints:volumes(row.dust_points),points:volumes(row.points),
        fields:{meterBefore:clean(row.before),measureDate:date,receiptNo:receipt,company:clean(row.company_name),facility:clean(row.facility_name)}}};
  }
  /* 이 기기의 기록 + 서버 기록. 같은 접수번호는 더 나중에 저장된 쪽 하나만 쓴다. */
  function merge(local){
    const out=new Map(),time=r=>Date.parse(r?.updatedAt||r?.createdAt||'')||0,key=r=>clean(r?.data?.fields?.receiptNo)||'id:'+clean(r?.id);
    for(const row of Array.isArray(local)?local:[])if(row?.data)out.set(key(row),row);
    if(S.owner===user())for(const row of S.rows){const k=key(row),had=out.get(k);if(!had||time(row)>time(had))out.set(k,had?{...row,id:had.id,createdAt:had.createdAt||row.createdAt}:row);}
    return [...out.values()];
  }
  function load(force){
    const me=user(),client=db();
    if(!me||!client)return Promise.resolve(false);
    if(S.loading)return S.loading;
    if(!force&&S.owner===me&&Date.now()-S.at<FRESH_MS)return Promise.resolve(true);
    S.loading=(async()=>{
      try{
        const r=await client.from(TABLE).select(SELECT).gte('measure_date',day(-DAYS)).order('measure_date',{ascending:false}).limit(LIMIT);
        if(r.error)throw r.error;if(user()!==me)return false;
        S.rows=(r.data||[]).map(normalize).filter(Boolean);S.at=Date.now();S.owner=me;S.failed=false;return true;
      }catch(error){S.failed=true;console.warn('[적산유량] 서버 최근 기록을 읽지 못했습니다. 이 기기의 기록만 사용합니다.',error);return false;}
      finally{S.loading=null;}
    })();
    return S.loading.then(ok=>{if(ok)apply();return ok;});
  }
  /* 받아온 뒤: 자동으로 들어간 값이면 새 값으로 바꾸고, 어디서 이어받았는지 한 줄로 알려 준다. */
  function apply(){
    try{window.DF_METER_TEAM?.refreshAuto?.();}catch(_){}
    note();
  }
  function note(){
    const input=document.getElementById('meterBefore');if(!input)return;
    let el=document.getElementById('dfMeterCarryNote');
    const api=window.DF_METER_TEAM,auto=api?.isAuto?.()&&clean(input.value)!=='';
    let text='';
    if(auto){
      const source=api.source?.(),row=source?.row,f=row?.data?.fields||{};
      if(row&&source.value===clean(input.value))text='이어받음: '+clean(f.measureDate).slice(5)+' '+[clean(f.company),clean(f.facility)].filter(Boolean).join(' ')+(row._dfMeterCloud?' (서버 기록)':'');
    }
    if(!text){if(el)el.remove();return;}
    if(!el){el=document.createElement('small');el.id='dfMeterCarryNote';el.style.cssText='display:block;margin-top:3px;font-size:11px;font-weight:400;line-height:1.4;color:#5f7888;white-space:normal;overflow-wrap:anywhere';input.insertAdjacentElement('afterend',el);}
    if(el.textContent!==text)el.textContent=text;
  }
  const visible=()=>{const v=document.getElementById('dfViewSample');return !!v&&!v.hidden&&getComputedStyle(v).display!=='none';};
  function init(){
    const view=document.getElementById('dfViewSample');
    if(view)new MutationObserver(()=>{if(visible())load();}).observe(view,{attributes:true,attributeFilter:['hidden','style','class']});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible())load();});
    window.addEventListener('focus',()=>{if(visible())load();});
    // 저장하면 서버에 올라간 뒤 다시 읽는다. 새 기록을 시작할 때 바로 최신 값이 보이게 한다.
    document.addEventListener('dreampoen:record-saved',()=>{setTimeout(()=>load(true),4000);});
    document.addEventListener('change',event=>{const id=event.target?.id;if(id==='measureDate'){try{window.DF_METER_TEAM?.refreshAuto?.();}catch(_){}}if(id==='measureDate'||id==='meterBefore')setTimeout(note,0);},true);
    document.addEventListener('input',event=>{if(event.target?.id==='meterBefore')setTimeout(note,0);},true);
    document.addEventListener('click',event=>{if(event.target?.closest?.('.team-tab,#newRecordBtn,[data-action="new-record"]'))setTimeout(()=>{load();note();},60);},true);
    try{db()?.auth?.onAuthStateChange?.(()=>setTimeout(()=>{if(S.owner!==user()){S.rows=[];S.at=0;S.owner='';}if(visible())load(true);},0));}catch(_){}
    setTimeout(()=>{if(visible())load();},1500);setInterval(()=>{if(visible()&&!document.hidden)note();},3000);
  }
  window.DF_METER_CARRY={state:S,merge,load,note,_test:{normalize}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
