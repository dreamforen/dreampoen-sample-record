/* Receipt identity first. Read LAB inputs only for receipts that still need a result. */
(function (global) {
  'use strict';
  const REPO='dreampoen_repository', FIELDS='measurement_data->data->fields', DATA='measurement_data->data';
  const companyColumn=FIELDS+'->>companyDbId', facilityColumn=FIELDS+'->>facilityDbId';
  const base=['receipt_no','measure_date','company_name','facility_name','record_type','hidden','updated_at'];
  const identity={
    src_id:'measurement_data->id',src_original_id:'measurement_data->_dfOriginalRecordId',
    src_deleted:'measurement_data->deleted',src_removed:'measurement_data->_deleted',
    src_summary:'measurement_data->_dfSummary',src_data_summary:DATA+'->_dfSummary',
    src_receipt:FIELDS+'->receiptNo',src_company_id:FIELDS+'->companyDbId',src_facility_id:FIELDS+'->facilityDbId',
    src_company:FIELDS+'->company',src_facility:FIELDS+'->facility',src_date:FIELDS+'->measureDate'
  };
  const fieldKeys=['stdO2','standardO2','standardOxygen','oxygenStandard','stdOxygen','filterNo','metalAnalyte','locationPressure','pressure','pitot','nozzleCm'];
  const dataKeys=['recordType','metalItems','gasRows','points','comboDustPoints','o2vals','co2vals','moist','selectedTeam'];
  const valueKeys=['dust_inputs','dust_precision','dustWeightBefore','dustWeightAfter','dustCorrection','lab'];
  const detail={src_lab_id:'analysis_data->recordId'};
  function addFields(keys,prefix,from){keys.forEach(key=>{detail[prefix+key]=from+'->'+key;});}
  addFields(fieldKeys,'f_',FIELDS);addFields(dataKeys,'d_',DATA);addFields(valueKeys,'v_','analysis_data->values');
  const projection=map=>Object.entries(map).map(([key,path])=>key+':'+path);
  const headers=[...base,...projection(identity)].join(','), full=headers+','+projection(detail).join(',');
  const text=v=>v==null?'':String(v).trim();
  const unique=values=>[...new Set(values.map(text).filter(Boolean))];
  const normalized=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,'').replace(/[‐‑–—]/g,'-');
  const firm=v=>normalized(v).replace(/주식회사|\(주\)/g,'');
  const valueDate=v=>global.DFMeasurementTrendModel.date(v);
  const proof=new WeakMap();
  const companyNameColumn=FIELDS+'->>company';

  function put(index,key,value){
    if(!key)return;
    const values=index.get(key)||new Set();values.add(value);index.set(key,values);
  }
  function only(values){return values?.size===1?[...values][0]:null;}
  function companyPattern(value){
    const letters=firm(value).match(/[\p{L}\p{N}]/gu)||[];
    return letters.length?'%'+letters.slice(0,40).join('%')+'%':null;
  }
  async function pages(ctx,table,columns,scope,key){
    const rows=[],seen=new Set(),size=250;
    for(let offset=0;;offset+=size){
      ctx.guard();
      const result=await scope(ctx.client.from(table).select(columns)).order(key,{ascending:true}).range(offset,offset+size-1);
      ctx.guard();
      if(result?.error)throw Object.assign(Error('접수자료 연결 조회 실패 · '+text(result.error.message)),{code:result.error.code,status:result.status});
      if(!Array.isArray(result?.data))throw Error('접수자료 조회 결과를 확인해주세요.');
      const previous=seen.size;
      for(const row of result.data){if(row?.[key]){rows.push(row);seen.add(row[key]);}}
      if(result.data.length<size)return rows;
      if(seen.size===previous)throw Error('접수자료가 반복되었습니다. 다시 조회해주세요.');
    }
  }
  function chunks(values,size=50){
    const parts=[];for(let i=0;i<values.length;i+=size)parts.push(values.slice(i,i+size));return parts;
  }
  function context(input){
    const {verified,facilities}=input, aliases=new Set(unique(verified.aliases));
    const names=new Set(unique([verified.name,...(verified.names||[])]).map(firm));
    const facilityIds=new Map(), facilityNames=new Map(), history=new Map(), facilityUuids=[];
    function rememberHistory(records,facility){
      for(const h of Array.isArray(records)?records:[]){
        const receipt=text(h?.MeasurementNo||h?.measurement_no);if(!receipt)continue;
        const record=history.get(receipt)||{ids:new Set(),names:new Set(),dates:new Set()};
        if(facility)record.ids.add(facility);
        if(h.FacilityName)record.names.add(normalized(h.FacilityName));
        if(valueDate(h.Date))record.dates.add(valueDate(h.Date));
        history.set(receipt,record);
      }
    }
    rememberHistory(verified.history,null);
    for(const f of facilities||[]){
      const id=text(f.OnlineId||f.id||f.Id);
      if(!id)continue;
      if(f.OnlineId)facilityUuids.push(text(f.OnlineId));
      unique([id,f.Id,f.legacy_id]).forEach(k=>put(facilityIds,k,f));
      unique([f.FacilityName,f.PreventionFacility,f.EmissionFacility,...(f.FormerFacilityNames||[])]).forEach(k=>put(facilityNames,normalized(k),f));
      rememberHistory(f.MeasurementHistory,f);
    }
    return {...input,aliases,names,facilityIds,facilityNames,facilityUuids,history,owners:new Map()};
  }
  function inflate(raw,withDetails){
    const fields={receiptNo:raw.src_receipt,companyDbId:raw.src_company_id,facilityDbId:raw.src_facility_id,
      company:raw.src_company,facility:raw.src_facility,measureDate:raw.src_date};
    const data={fields,_dfSummary:raw.src_data_summary};
    const measurement_data={id:raw.src_id,_dfOriginalRecordId:raw.src_original_id,deleted:raw.src_deleted,_deleted:raw.src_removed,_dfSummary:raw.src_summary,data};
    const row={};for(const col of base)row[col]=raw[col];
    row.measurement_data=measurement_data;
    if(withDetails){
      const values={};
      for(const [keys,prefix,target] of [[fieldKeys,'f_',fields],[dataKeys,'d_',data],[valueKeys,'v_',values]]){
        for(const key of keys)if(raw[prefix+key]!=null)target[key]=raw[prefix+key];
      }
      data.recordType=data.recordType||raw.record_type;
      row.analysis_data={recordId:raw.src_lab_id,values};
    }
    return row;
  }
  async function owners(ctx,name){
    if(ctx.owners.has(name))return ctx.owners.get(name);
    const pattern=companyPattern(name),ids=new Set();
    if(pattern){
      const read=column=>pages(ctx,'companies','id,name,alias_name:halfyear_profile->company_name',q=>q.ilike(column,pattern),'id');
      const results=await Promise.all([read('name'),read('halfyear_profile->>company_name')]);
      for(const row of results.flat()){
        if([row.name,row.alias_name,row.halfyear_profile?.company_name].some(v=>firm(v)===name))ids.add(text(row.id));
      }
    }
    ctx.owners.set(name,ids);return ids;
  }
  function historyClaims(ctx){
    const claims=new Map();
    for(const [receipt,h] of ctx.history){
      if(receipt.length>128||/[\u0000-\u001f]/.test(receipt)||h.dates.size!==1||h.ids.size>1||global.DF_RECEIPT_RETIREMENT?.isRetired({receipt_no:receipt}))continue;
      const date=only(h.dates);
      if(ctx.from&&date<ctx.from||ctx.to&&date>ctx.to)continue;
      const candidates=new Set(h.ids);let ambiguous=false;
      for(const name of h.names){
        const matches=ctx.facilityNames.get(name);
        if(matches?.size>1){ambiguous=true;break;}
        if(matches?.size)candidates.add(only(matches));
      }
      const facility=only(candidates);
      if(facility&&!ambiguous)claims.set(receipt,{date,facility});
    }
    return claims;
  }
  async function uncontested(ctx,receipts){
    const accepted=new Set();
    // A negative result validates the entire batch. If a foreign site claims any
    // receipt, split the batch to isolate contested receipts without downloading its history.
    async function check(keys){
      const rules=[];
      for(const receipt of keys)for(const field of ['MeasurementNo','measurement_no']){
        const json=JSON.stringify([{[field]:receipt}]);rules.push('measurement_history.cs.'+JSON.stringify(json));
      }
      const lookup=async(table,owner)=>{
        ctx.guard();
        const res=await ctx.client.from(table).select('id').neq(owner,ctx.verified.aliases[0]).or(rules.join(',')).limit(1);
        ctx.guard();
        if(res?.error)throw Object.assign(Error('과거 접수번호의 소속을 확인하지 못했습니다.'),{code:res.error.code,status:res.status});
        if(!Array.isArray(res?.data))throw Error('과거 접수번호 확인 응답이 올바르지 않습니다.');
        return res.data.length>0;
      };
      if(!(await Promise.all([lookup('companies','id'),lookup('facilities','company_id')])).some(Boolean)){
        keys.forEach(receipt=>accepted.add(receipt));return;
      }
      if(keys.length>1){
        const at=Math.ceil(keys.length/2);await check(keys.slice(0,at));await check(keys.slice(at));
      }
    }
    for(const batch of chunks(receipts,15))await check(batch);
    return accepted;
  }
  function resolve(row,ctx){
    const rec=row.measurement_data,f=rec.data.fields,receipt=text(row.receipt_no);
    if(!receipt||row.hidden||rec.deleted||rec._deleted||global.DF_RECEIPT_RETIREMENT?.isRetired(row))return null;
    if(text(f.receiptNo)&&text(f.receiptNo)!==receipt)return null;
    const rawId=text(f.companyDbId),rawName=text(row.company_name)||text(f.company);
    const companyId=ctx.verified.aliases[0],facilityId=text(f.facilityDbId);
    let matchedColumn,matchedValue;
    if(rawId){
      if(!ctx.aliases.has(rawId))return null;
      matchedColumn=companyColumn;matchedValue=f.companyDbId;
    }else if(rawName){
      if(text(row.company_name)&&text(f.company)&&firm(row.company_name)!==firm(f.company)&&!ctx.names.has(firm(f.company)))return null;
      const name=firm(rawName);
      if(!ctx.names.has(name)||only(ctx.owners.get(name))!==companyId)return null;
      matchedColumn=text(row.company_name)?'company_name':companyNameColumn;
      matchedValue=text(row.company_name)?row.company_name:f.company;
    }else if(facilityId&&ctx.facilityUuids.includes(facilityId)){
      matchedColumn=facilityColumn;matchedValue=f.facilityDbId;
    }else return null;

    const history=ctx.history.get(receipt);
    const recorded=text(row.facility_name)||text(f.facility),name=normalized(recorded);
    const fromId=only(ctx.facilityIds.get(facilityId)), byName=ctx.facilityNames.get(name);
    let facility=facilityId?fromId:only(byName);
    const sourceDay=valueDate(row.measure_date)||valueDate(f.measureDate);
    if(!facility&&!facilityId&&!name&&history&&history.ids.size<=1&&history.dates.size===1&&(!sourceDay||sourceDay===only(history.dates))){
      facility=only(history?.ids);
      if(!facility&&history?.names.size===1)facility=only(ctx.facilityNames.get(only(history.names)));
    }
    let resolvedId=facility?text(facility.OnlineId||facility.id||facility.Id):'';
    if(!resolvedId&&!facilityId&&recorded&&!byName)resolvedId='unlinked:source:'+receipt;
    const date=sourceDay||only(history?.dates)||'';
    if(date&&(ctx.from&&date<ctx.from||ctx.to&&date>ctx.to))return null;
    Object.assign(row,{trend_resolved_company_id:companyId,trend_resolved_facility_id:resolvedId,
      trend_resolved_facility_name:facility?text(facility.FacilityName||facility.name)||recorded:recorded,trend_source_date:date});
    proof.set(row,{ctx,matchedColumn,matchedValue,rawId:f.companyDbId});
    return row;
  }
  async function discover(input){
    const ctx=context(input), batches=[];
    const dates=[];
    if(ctx.from)dates.push('measure_date.gte.'+ctx.from);
    if(ctx.to)dates.push('measure_date.lte.'+ctx.to);
    const read=scope=>pages(ctx,REPO,headers,q=>{
      q=scope(q);
      return dates.length?q.or('measure_date.is.null,'+(dates.length===1?dates[0]:'and('+dates.join(',')+')')):q;
    },'receipt_no');
    for(const keys of chunks([...ctx.aliases]))batches.push(read(q=>q.in(companyColumn,keys)));
    for(const name of ctx.names){
      const pattern=companyPattern(name);
      if(pattern)for(const col of ['company_name',companyNameColumn])batches.push(read(q=>q.ilike(col,pattern)));
    }
    for(const keys of chunks(ctx.facilityUuids))batches.push(read(q=>q.in(facilityColumn,keys)));
    const candidates=new Map();
    const rows=(await Promise.all(batches)).flat();
    for(const raw of rows)candidates.set(text(raw.receipt_no),inflate(raw,false));
    const needed=new Set();
    for(const row of candidates.values()){
      const f=row.measurement_data.data.fields,name=firm(text(row.company_name)||f.company);
      if(!text(f.companyDbId)&&ctx.names.has(name))needed.add(name);
    }
    await Promise.all([...needed].map(name=>owners(ctx,name)));
    const result=new Map();
    for(const row of candidates.values())if(resolve(row,ctx))result.set(text(row.receipt_no),row);
    const claims=historyClaims(ctx);
    const missing=[...claims.keys()].filter(receipt=>!result.has(receipt));
    if(!missing.length){ctx.guard();return result;}
    // Inspect all same-receipt source headers (also hidden records and dates outside
    // the requested period) before treating a receipt as history-only.
    const stored=new Map();
    for(const keys of chunks(missing)){
      for(const raw of await pages(ctx,REPO,headers,q=>q.in('receipt_no',keys),'receipt_no')){
        if(keys.includes(text(raw.receipt_no)))stored.set(text(raw.receipt_no),inflate(raw,false));
      }
    }
    const accepted=await uncontested(ctx,missing);
    for(const receipt of accepted){
      const claim=claims.get(receipt),f=claim.facility;
      let row=stored.get(receipt);
      if(row){
        if(!matchesHistory(ctx,row,claim))continue;
        proof.set(row,{ctx,matchedColumn:'receipt_no',matchedValue:receipt,rawId:row.measurement_data.data.fields.companyDbId,claim});
      }else row={receipt_no:receipt,trend_history_only:true};
      Object.assign(row,{trend_history_link:true,trend_source_date:claim.date,trend_resolved_company_id:ctx.verified.aliases[0],
        trend_resolved_facility_id:text(f.OnlineId||f.id||f.Id),trend_resolved_facility_name:text(f.FacilityName||f.name)});
      result.set(receipt,row);
    }
    ctx.guard();return result;
  }
  function matchesHistory(ctx,row,claim){
    const rec=row.measurement_data,f=rec.data.fields;
    if(row.hidden||rec.deleted||rec._deleted||global.DF_RECEIPT_RETIREMENT?.isRetired(row))return false;
    if(text(f.receiptNo)&&text(f.receiptNo)!==text(row.receipt_no))return false;
    if(text(f.companyDbId)&&!ctx.aliases.has(text(f.companyDbId)))return false;
    if([row.company_name,f.company].some(n=>text(n)&&!ctx.names.has(firm(n))))return false;
    if(valueDate(row.measure_date||f.measureDate)!==claim.date)return false;
    if(text(f.facilityDbId)&&only(ctx.facilityIds.get(text(f.facilityDbId)))!==claim.facility)return false;
    return [row.facility_name,f.facility].every(n=>!text(n)||only(ctx.facilityNames.get(normalized(n)))===claim.facility);
  }
  async function read({client,guard,byReceipt}){
    const groups=new Map(),output=[],rechecked=new Map();
    for(const [receipt,source] of byReceipt){
      const check=proof.get(source);if(!check||text(source.receipt_no)!==receipt)continue;
      const key=JSON.stringify([check.matchedColumn,check.matchedValue,check.rawId??null]);
      let group=groups.get(key);if(!group){group={...check,ids:[]};groups.set(key,group);}
      group.ids.push(receipt);
    }
    for(const group of groups.values()){
      let ctx=group.ctx;
      if(group.claim){
        if(!(await uncontested(ctx,group.ids)).has(group.matchedValue))continue;
      }else if(group.matchedColumn!==companyColumn&&group.matchedColumn!==facilityColumn){
        if(!rechecked.has(ctx))rechecked.set(ctx,{...ctx,owners:new Map()});
        ctx=rechecked.get(ctx);
        if(only(await owners(ctx,firm(group.matchedValue)))!==ctx.verified.aliases[0])continue;
      }
      for(const ids of chunks(group.ids)){
        const rows=await pages({client,guard},REPO,full,q=>{
          let s=q.in('receipt_no',ids).eq(group.matchedColumn,group.matchedValue);
          if(group.matchedColumn!==companyColumn)s=group.rawId==null?s.is(companyColumn,null):s.eq(companyColumn,group.rawId);
          return s;
        },'receipt_no');
        for(const raw of rows){
          const receipt=text(raw.receipt_no),before=byReceipt.get(receipt);if(!before||!ids.includes(receipt))continue;
          const fresh=inflate(raw,true);
          const row=group.claim?(matchesHistory(ctx,fresh,group.claim)?Object.assign(fresh,{
            trend_history_link:true,trend_source_date:group.claim.date,trend_resolved_company_id:ctx.verified.aliases[0],
            trend_resolved_facility_id:before.trend_resolved_facility_id,trend_resolved_facility_name:before.trend_resolved_facility_name}):null):resolve(fresh,ctx);
          if(row&&row.trend_resolved_facility_id===before.trend_resolved_facility_id&&row.trend_source_date===before.trend_source_date&&
             text(row.measurement_data.id)===text(before.measurement_data.id))output.push(row);
        }
      }
    }
    guard();return output;
  }
  const api=Object.freeze({discover,read});
  global.DFMeasurementTrendSources=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
