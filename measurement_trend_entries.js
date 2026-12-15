/* Shared edits for trend rows and manually entered historical measurements. */
(function (global) {
  'use strict';
  const TABLE = 'measurement_trend_entries';
  const COLUMNS = 'company_id,entry_key,entry_kind,facility_key,facility_name,measured_on,item_name,unit_key,value_text,receipt_no,limit_text,standard_oxygen,note,revision';
  const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const text = value => String(value ?? '').trim();
  const model = () => global.DFMeasurementTrendModel;
  const fieldNames = {limitText:'limit_text', standardOxygen:'standard_oxygen', note:'note'};
  const migration = '추이표 편집·기간 추가를 사용하려면 Beta477 SQL을 적용해주세요.';

  function bounded(value, length, label, required=false) {
    const result = text(value);
    if (required && !result) throw Error(label+'을(를) 입력해주세요.');
    if ([...result].length > length) throw Error(label+'은(는) '+length+'자까지 입력할 수 있습니다.');
    return result;
  }
  function oxygen(value) {
    const raw = text(value).replace(/\s*[%％]$/, '');
    if (!text(value)) return '';
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) || raw.length>28 || Number(raw)>21) {
      throw Error('표준산소는 0~21% 범위의 숫자로 입력해주세요.');
    }
    // Keep decimal precision without converting a small valid percentage to exponential notation.
    const [whole, fraction=''] = raw.split('.');
    const decimals = fraction.replace(/0+$/, '');
    return (whole.replace(/^0+(?=\d)/,'')||'0') + (decimals ? '.'+decimals : '');
  }
  function normalize(field, value) {
    if (field === 'standardOxygen') return oxygen(value);
    return field === 'note' ? bounded(value,2000,'비고') : bounded(value,80,'허용기준');
  }
  function failure(error) {
    const code = error?.code;
    let message = '추이표 편집자료를 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.';
    if (['42P01','42703','PGRST204','PGRST205'].includes(code)) message = migration;
    if (code === '42501' || [401,403].includes(error?.status)) message = '추이표 편집자료 접근 권한과 로그인을 확인해주세요.';
    return Object.assign(Error(message),{code});
  }
  function baseValues(row) {
    return {limitText:text(row.limitText), standardOxygen:text(row.standardOxygen), note:text(row.note)};
  }
  function decorate(row, target, stored) {
    for (const [field,column] of Object.entries(fieldNames)) row[field] = stored?.[column] ?? target.original[field];
    row.limit = model().number(row.limitText);
    // Display the trend annotation without ever recalculating a measured concentration.
    if (target.basis?.startsWith('oxygen:after:')) {
      const corrected = model().correctionBasis({oxygen_correction:true,standard_oxygen:row.standardOxygen},{});
      row.basis = corrected.basis;
      row.basisLabel = target.basisLabel.replace(/산소보정 후(?: \(표준산소 [^)]*\))?/,corrected.basisLabel);
    }
  }
  async function digest(identity) {
    const bytes = new TextEncoder().encode(JSON.stringify(identity));
    const result = await global.crypto.subtle.digest('SHA-256',bytes);
    return 'override:'+Array.from(new Uint8Array(result),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  async function identities(rows) {
    const counts = new Map(), occurrences = new Map(), keys = new Map();
    function sourceGroup(row) { return JSON.stringify([row.receipt,row.date,row.facilityId,row.item,row.unitKey]); }
    for (const row of rows) {
      const group=sourceGroup(row);
      counts.set(group,(counts.get(group)||0)+1);
    }
    const ordered=[...rows].sort((a,b)=>text(a.reportId).localeCompare(text(b.reportId)) || a.resultIndex-b.resultIndex);
    await Promise.all(ordered.map(async row=>{
      const group=sourceGroup(row);
      if (!row.reportId) {
        keys.set(row,{key:await digest(['analysis',group])});
        return;
      }
      // A report line always has its own key, even when no other line is visible.
      // The writer has no immutable line ID. Count repeated item/unit pairs in their
      // original order so value, method or oxygen corrections preserve the annotation.
      const parts=[row.reportId,row.item,row.unitKey];
      const signature=JSON.stringify(parts), occurrence=occurrences.get(signature)||0;
      occurrences.set(signature,occurrence+1);
      const [key, inherited]=await Promise.all([digest(['report',parts,occurrence]),
        row.receipt && counts.get(group)===1 ? digest(['analysis',group]) : null]);
      keys.set(row,{key,inherited});
    }));
    return keys;
  }
  function manualRow(record) {
    const m = model(), parts = m.itemParts({item:record.item_name,unit:record.unit_key});
    return {id:record.entry_key,manual:true,sourceOnly:false,reportId:null,reportNo:'',
      receipt:record.receipt_no||'',date:record.measured_on,sourceDate:record.measured_on,dateMismatch:false,
      reportStatus:'',statusLabel:'',facilityId:record.facility_key,facilityName:record.facility_name,
      item:parts.item,itemLabel:parts.itemLabel,unit:parts.unit,unitKey:parts.unit,
      displayValue:record.value_text,value:m.number(record.value_text),qualifier:m.qualifier(record.value_text),
      limit:m.number(record.limit_text),limitText:record.limit_text||'',standardOxygen:record.standard_oxygen||'',
      note:record.note||'',basis:'reported',basisLabel:'직접 입력',method:'',resultIndex:0};
  }

  function create({client,isCurrent,canEdit}) {
    let epoch = 0, ready = false, company = '', targets = new WeakMap(), records = new Map();
    const pending = new Set();
    function guard(token, write=false) {
      if (token!==epoch || !isCurrent()) throw Error('조회 화면이 변경되었습니다. 다시 조회해주세요.');
      if (write && (!ready || !canEdit())) throw Error('조회 상태와 성적서 수정 권한을 확인해주세요.');
    }
    async function request(query, token) {
      guard(token);
      let response;
      try { response = await query; } catch (error) { throw failure(error); }
      guard(token);
      if (!response || response.error || response.status>=400) throw failure(response?.error || response);
      return response.data;
    }
    async function keyed(site, keys, token) {
      const found = new Map();
      for (let i=0; i<keys.length; i+=35) {
        const batch = keys.slice(i,i+35);
        const data = await request(client.from(TABLE).select(COLUMNS).eq('company_id',site).in('entry_key',batch),token);
        if (!Array.isArray(data)) throw failure();
        for (const rec of data) if (rec.company_id===site && batch.includes(rec.entry_key)) found.set(rec.entry_key,rec);
      }
      return found;
    }
    async function manualRecords(site, from, to, token) {
      const found = [], size=200;
      for (let at=0; ; at+=size) {
        let query = client.from(TABLE).select(COLUMNS).eq('company_id',site).eq('entry_kind','manual');
        if (from) query=query.gte('measured_on',from);
        if (to) query=query.lte('measured_on',to);
        const page=await request(query.order('measured_on').order('entry_key').range(at,at+size-1), token);
        if (!Array.isArray(page)) throw failure();
        found.push(...page.filter(rec=>rec.company_id===site && rec.entry_kind==='manual' &&
          (!from||rec.measured_on>=from) && (!to||rec.measured_on<=to)));
        if (page.length<size) return found;
      }
    }
    async function load({companyId,rows,from='',to='',loadDefaults}) {
      const token=++epoch, site=text(companyId).toLowerCase();
      ready=false; guard(token);
      if (!UUID.test(site)) throw Error('업체 연결을 확인해주세요.');
      const readOverrides = async () => {
        const keys = await identities(rows);
        guard(token);
        const lookup=new Set();
        for (const {key,inherited} of keys.values()) {lookup.add(key);if(inherited)lookup.add(inherited);}
        return {keys,saved:await keyed(site,[...lookup],token)};
      };
      const [{keys,saved},historical] = await Promise.all([readOverrides(),manualRecords(site,from,to,token)]);
      guard(token);
      const manual = historical.map(manualRow);
      // The existing settings loader supplies old notes, and needs the union of item/unit axes.
      if (loadDefaults) await loadDefaults(manual);
      guard(token);
      const nextTargets=new WeakMap();
      function attach(row,key,stored,original) {
        const target={key, original, basis:row.basis,basisLabel:row.basisLabel||''};
        nextTargets.set(row,target);
        decorate(row,target,stored);
      }
      for (const row of rows) {
        const {key,inherited}=keys.get(row), previous=saved.get(inherited), original=baseValues(row);
        if (previous) for (const [field,column] of Object.entries(fieldNames)) {
          if (previous[column]!=null) original[field]=previous[column];
        }
        attach(row,key,saved.get(key),original);
      }
      manual.forEach((row,index)=>{
        const record=historical[index];
        saved.set(record.entry_key,record);
        attach(row,record.entry_key,record,{limitText:'',standardOxygen:'',note:''});
      });
      company=site; targets=nextTargets; records=saved; ready=true;
      return manual;
    }
    function rowKey(row) { return ready && isCurrent() ? targets.get(row)?.key || null : null; }
    async function saveRow(row, input) {
      const token=epoch, site=company;
      guard(token,true);
      const target=targets.get(row);
      if (!target) throw Error('현재 조회한 측정값을 선택해주세요.');
      const key=target.key, before=records.get(key), patch={};
      for (const [field,column] of Object.entries(fieldNames)) {
        if (!Object.hasOwn(input,field) || text(input[field])===text(row[field])) continue;
        const value=normalize(field,input[field]);
        // Changed-to-original falls back to the live source on future refresh.
        patch[column] = value===target.original[field] ? null : value;
      }
      if (!Object.keys(patch).length) return;
      if (pending.has(key)) throw Error('이 항목을 저장 중입니다.');
      pending.add(key);
      const table=()=>client.from(TABLE);
      const same=record=>record && Object.entries(patch).every(([column,value])=>(record[column]??null)===value);
      try {
        const change=before ? table().update(patch).eq('company_id',site).eq('entry_key',key).eq('revision',before.revision)
          : table().insert({company_id:site,entry_key:key,entry_kind:'override',...patch});
        let record,error;
        try { record=await request(change.select(COLUMNS).maybeSingle(),token); }
        catch (err) { error=err; }
        guard(token,true);
        if (error?.code && error.code!=='23505') throw error;
        if (!record) {
          record=await request(table().select(COLUMNS).eq('company_id',site).eq('entry_key',key).maybeSingle(),token);
          if (!same(record)) {
            if (error && error.code!=='23505' && record?.revision===before?.revision) throw error;
            if (before && record && record.revision===before.revision) throw failure({code:'42501'});
            throw Error('다른 사용자가 내용을 변경했습니다. 새로고침 후 확인하고 다시 저장해주세요.');
          }
        }
        if (record.company_id!==site || record.entry_key!==key || !same(record)) throw failure();
        guard(token,true);
        records.set(key,record); decorate(row,target,record);
      } finally {pending.delete(key);}
    }
    function manualInput(input,site) {
      const id=text(input.id).toLowerCase(), date=model().date(input.date);
      if (!UUID.test(id) || !date || date!==input.date) throw Error('추가할 측정일을 확인해주세요.');
      const facility=bounded(input.facilityId,1024,'설비',true);
      if (facility==='*') throw Error('측정한 설비 한 곳을 선택해주세요.');
      return {entry_kind:'manual',entry_key:'manual:'+id, company_id:site, facility_key:facility,
        facility_name:bounded(input.facilityName,1024,'설비명',true), measured_on:date,
        item_name:bounded(input.item,250,'측정항목',true), unit_key:bounded(input.unit,100,'단위'),
        value_text:bounded(input.displayValue,100,'측정값',true), receipt_no:bounded(input.receipt,160,'접수번호'),
        limit_text:normalize('limitText',input.limitText)||null, standard_oxygen:oxygen(input.standardOxygen)||null,
        note:normalize('note',input.note)||null};
    }
    async function addManual(rows) {
      const token=epoch,site=company;
      guard(token,true);
      if (!Array.isArray(rows) || !rows.length || rows.length>100) throw Error('한 번에 1~100개의 측정값을 추가할 수 있습니다.');
      const batch=rows.map(row=>manualInput(row,site)), keys=batch.map(row=>row.entry_key);
      if (new Set(keys).size!==keys.length) throw Error('추가할 행의 식별자가 겹칩니다. 다시 열어주세요.');
      if (keys.some(key=>pending.has(key))) throw Error('이미 저장 중입니다.');
      keys.forEach(key=>pending.add(key));
      try {
        try {
          await request(client.from(TABLE).insert(batch),token);
        } catch (error) {
          guard(token,true);
          if (error.code && error.code!=='23505') throw error;
          // One INSERT is atomic. If its response was lost, a repeat succeeds only
          // when the server contains all requested rows with the same payload.
          const saved=await keyed(site,keys,token);
          const same=batch.every(row=>{const record=saved.get(row.entry_key);
            return record && Object.entries(row).every(([key,value])=>(record[key]??null)===value);});
          if (!same) throw error.code==='23505' ? Error('같은 등록 건의 내용이 달라졌습니다. 새로고침 후 확인해주세요.') : error;
        }
        guard(token,true);
      } finally {keys.forEach(key=>pending.delete(key));}
    }
    // v120.59: 직접 넣은 측정값(manual)의 값만 고치거나, 그 줄을 지운다. 성적서·분석서 값과 override 줄은 대상이 아니다.
    function manualTarget(row) {
      const key=targets.get(row)?.key, before=records.get(key);
      if (!key || before?.entry_kind!=='manual') throw Error('직접 넣은 측정값만 고치거나 지울 수 있습니다.');
      if (pending.has(key)) throw Error('이 값을 저장 중입니다.');
      return {key,before};
    }
    const current=(site,key,token)=>request(client.from(TABLE).select(COLUMNS).eq('company_id',site).eq('entry_key',key).maybeSingle(),token);
    async function updateManual(row, input) {
      const token=epoch, site=company;
      guard(token,true);
      const {key,before}=manualTarget(row), value=bounded(input?.displayValue,100,'측정값',true);
      if (value===before.value_text) return;
      pending.add(key);
      try {
        let record,error;
        try {
          record=await request(client.from(TABLE).update({value_text:value}).eq('company_id',site).eq('entry_key',key)
            .eq('entry_kind','manual').eq('revision',before.revision).select(COLUMNS).maybeSingle(),token);
        } catch (err) { error=err; }
        guard(token,true);
        if (error?.code) throw error;
        if (!record) {
          // 응답을 못 받았거나 한 줄도 바뀌지 않았다. 서버의 현재 값을 보고 판단한다.
          record=await current(site,key,token);
          if (!record) throw Error('이미 지워진 값입니다. 화면을 다시 불러와 주세요.');
          if (record.value_text!==value) {
            if (error) throw error;
            if (record.revision===before.revision) throw failure({code:'42501'});
            throw Error('다른 사용자가 이 값을 바꿨습니다. 화면을 다시 불러와 확인해주세요.');
          }
        }
        if (record.company_id!==site || record.entry_key!==key) throw failure();
        records.set(key,record);
      } finally {pending.delete(key);}
    }
    async function removeManual(row) {
      const token=epoch, site=company;
      guard(token,true);
      const {key,before}=manualTarget(row);
      pending.add(key);
      try {
        let removed,error;
        try {
          removed=await request(client.from(TABLE).delete().eq('company_id',site).eq('entry_key',key)
            .eq('entry_kind','manual').eq('revision',before.revision).select('entry_key'),token);
        } catch (err) { error=err; }
        guard(token,true);
        if (error?.code) throw error;
        if (!Array.isArray(removed) || !removed.length) {
          const still=await current(site,key,token);
          if (still) {
            if (error) throw error;
            // 삭제 권한(정책)이 없으면 오류 없이 0줄이 지워진다.
            if (still.revision===before.revision) throw failure({code:'42501'});
            throw Error('다른 사용자가 이 값을 바꿨습니다. 화면을 다시 불러와 확인해주세요.');
          }
        }
        records.delete(key);
      } finally {pending.delete(key);}
    }
    return Object.freeze({load,rowKey,saveRow,addManual,updateManual,removeManual});
  }
  global.DFMeasurementTrendEntries=Object.freeze({create});
})(typeof window==='undefined' ? globalThis : window);
