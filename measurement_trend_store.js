/* Read-only saved report values for the companies in the trend board. */
(function (global) {
  'use strict';
  const PAGE_SIZE = 300;
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const text = value => value == null ? '' : String(value).trim();
  const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const unique = values => [...new Set(values.map(text).filter(Boolean))];
  const failure = (message, code) => Object.assign(new Error(message), {code});
  // A site is a separate company record. These labels group the directory only.
  const siteLocations = {
    '미코':['동탄','안성','파주'],
    '디에스알':['광양'],
    '일진글로벌':['제천','영월']
  };
  const companyGroups = Object.freeze(Object.keys(siteLocations));
  const directoryFilter = companyGroups.map(group => 'name.ilike.*' + [...group].join('*') + '*').join(',');
  const companyMark = '(?:주\\s*식\\s*회\\s*사|\\(\\s*주\\s*\\))';
  const trailingMark = new RegExp(companyMark + '$');
  const groupPrefixes = new Map(companyGroups.map(group => [
    group, new RegExp('^(?:' + companyMark + '\\s*)?' + [...group].join('\\s*') + '(?:\\s*' + companyMark + ')?')
  ]));
  function companyGroup(company) {
    const raw = typeof company === 'string' ? company : company?.Name || company?.name;
    if (typeof raw !== 'string') return '';
    const name = raw.normalize('NFKC').trim().replace(trailingMark, '').trimEnd();
    const group = companyGroups.find(value => groupPrefixes.get(value).test(name));
    if (!group) return '';
    const suffix = name.replace(groupPrefixes.get(group), '');
    if (!suffix) return group;
    const site = suffix.trim().replace(/^[-·:/]\s*/, '').replace(/^\(([^()]+)\)$/, '$1').replace(/^\[([^\[\]]+)\]$/, '$1').trim();
    const compactSite = site.replace(/\s+/g, '');
    const place = siteLocations[group].find(value => compactSite.startsWith(value));
    const kind = place ? compactSite.slice(place.length) : compactSite;
    if (place && !kind || /^(?:본사|본점|지점|연수원|(?:제?\d+)?(?:공장|사업장|사업소))$/.test(kind)) return group;
    // A new site may follow a distinct corporate name, e.g. 미코 오산 제2공장.
    // Keep the location as a single token so 미코 세라믹스 수원공장 stays separate.
    const separated = /^[\s(\[·:/-]/.test(suffix);
    return separated && /^[가-힣]+\s*(?:제?\s*\d+\s*)?(?:공장|사업장|연수원|지점|사업소|본점|본사)$/.test(site) ? group : '';
  }
  const META_FIELDS = ['id','source_receipt_no','report_no','company_id','company_name','facility_id','facility_name','measurement_date','report_year','status','updated_at','archived_at'];
  const RESULT_FIELDS = ['item','name','unit','result','value','limit','method','oxygen_correction','standard_oxygen','oxygen_standard'];
  const HEADER = META_FIELDS.concat(['trend_receipt_no:form_data->receipt_no','trend_company_name:form_data->requester->company','trend_sampling_date:form_data->sampling->date','trend_stack_name:form_data->request->stack_name']).join(',');
  const SELECT = META_FIELDS.concat([
    'trend_results:form_data->results',
    'trend_company_name:form_data->requester->company',
    'trend_report_mode:form_data->report_mode',
    'trend_sampling_date:form_data->sampling->date',
    'trend_standard_oxygen:form_data->sampling->standard_oxygen',
    'trend_receipt_no:form_data->receipt_no',
    'trend_stack_name:form_data->request->stack_name',
    'trend_snapshot_version:form_data->completion_snapshot->version',
    'trend_snapshot_results:form_data->completion_snapshot->form->results',
    'trend_snapshot_report_mode:form_data->completion_snapshot->form->report_mode',
    'trend_snapshot_sampling_date:form_data->completion_snapshot->form->sampling->date',
    'trend_snapshot_standard_oxygen:form_data->completion_snapshot->form->sampling->standard_oxygen',
    'trend_snapshot_receipt_no:form_data->completion_snapshot->form->receipt_no',
    'trend_snapshot_stack_name:form_data->completion_snapshot->form->request->stack_name'
  ]).join(',');
  function date(value) {
    const raw = text(value), match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return '';
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1] ? raw : '';
  }
  function boundaries(from, to) {
    from = text(from); to = text(to);
    if (from && !date(from) || to && !date(to) || from && to && from > to)
      throw failure('조회 시작일과 종료일을 확인해주세요.', 'DF_TREND_DATE');
    return {from, to};
  }
  function projectedForm(row, snapshot) {
    const prefix = snapshot ? 'trend_snapshot_' : 'trend_';
    const form = {sampling:{}, request:{}};
    for (const key of ['report_mode','receipt_no']) if (row[prefix + key] != null) form[key] = row[prefix + key];
    if (row[prefix + 'sampling_date'] != null) form.sampling.date = row[prefix + 'sampling_date'];
    if (row[prefix + 'standard_oxygen'] != null) form.sampling.standard_oxygen = row[prefix + 'standard_oxygen'];
    if (row[prefix + 'stack_name'] != null) form.request.stack_name = row[prefix + 'stack_name'];
    if (Array.isArray(row[prefix + 'results'])) form.results = row[prefix + 'results'].map(result => {
      if (!object(result)) return result;
      const clean = {};
      for (const key of RESULT_FIELDS) if (Object.prototype.hasOwnProperty.call(result, key)) clean[key] = result[key];
      return clean;
    });
    return form;
  }
  function create({client, userId, isCurrent, can, isIncluded = company => !!companyGroup(company)} = {}) {
    const owner = text(userId);
    if (!client || typeof client.from !== 'function' || !owner || typeof isCurrent !== 'function' || typeof can !== 'function' || typeof isIncluded !== 'function')
      throw failure('온라인 로그인과 조회 권한을 확인해주세요.', 'DF_TREND_CONTEXT');
    function guard() {
      if (isCurrent() === false) throw failure('로그인이 변경되었습니다. 측정 추이를 다시 열어주세요.', 'DF_TREND_SESSION');
      if (!can('company', 'view') || !can('measurement-reports', 'view'))
        throw failure('업체현황과 성적서 조회 권한을 확인해주세요.', 'DF_TREND_PERMISSION');
    }
    async function request(query, label) {
      guard();
      const result = await query;
      guard();
      if (result?.error) throw Object.assign(failure(label + ' 실패\n' + text(result.error.message || result.error),
        result.error.code || 'DF_TREND_QUERY'), {status:result.status});
      return result?.data;
    }
    async function resolveCompany(company, withHistory=false) {
      guard();
      if (!object(company) || company.ContractOnly) throw failure('업체를 먼저 저장한 뒤 측정 추이를 열어주세요.', 'DF_TREND_COMPANY');
      const expectedGroup = companyGroup(company);
      const online = unique([company.OnlineId, company.online_id]);
      const original = unique([company.Id, company.OnlineId, company.id, company.online_id, company.legacy_id]);
      if (!original.length || online.some(id => !UUID.test(id)) || online.length > 1 && online.some(id => id.toLowerCase() !== online[0].toLowerCase()))
        throw failure('업체 연결 정보를 확인해주세요.', 'DF_TREND_COMPANY');
      const query = () => client.from('companies').select(withHistory ? 'id,legacy_id,name,measurement_history,history_name:halfyear_profile->company_name' : 'id,legacy_id,name');
      let row;
      if (online.length) row = await request(query().eq('id', online[0]).maybeSingle(), '업체 연결 확인');
      else {
        const key = original[0];
        row = await request(query().eq('legacy_id', key).maybeSingle(), '업체 연결 확인');
        if (!row && UUID.test(key)) row = await request(query().eq('id', key).maybeSingle(), '업체 연결 확인');
      }
      guard();
      if (!object(row) || !UUID.test(text(row.id)) || !text(row.name)) throw failure('저장된 업체 연결을 확인할 수 없습니다.', 'DF_TREND_COMPANY');
      const actualGroup = companyGroup(row);
      const inputName = text(company.Name || company.name);
      if (inputName && (expectedGroup !== actualGroup || !actualGroup && normalizedName(inputName) !== normalizedName(row.name)))
        throw failure('현재 업체명이 선택한 사업장과 일치하지 않습니다. 목록을 새로고침해주세요.', 'DF_TREND_COMPANY');
      const canonical = text(row.id), legacy = text(row.legacy_id);
      const matches = id => id === legacy || UUID.test(id) && id.toLowerCase() === canonical.toLowerCase();
      if (!original.every(matches)) throw failure('선택한 업체의 연결 정보가 일치하지 않습니다. 다시 열어주세요.', 'DF_TREND_COMPANY');
      return {aliases:unique([canonical, legacy, ...original]), name:text(row.name),names:unique([row.name,row.history_name]),
        history:Array.isArray(row.measurement_history)?row.measurement_history:[],
        company:{Id:legacy || canonical, OnlineId:canonical, Name:text(row.name)}};
    }
    function requireIncluded(company) {
      guard();
      if (isIncluded(company) !== true) throw failure('추이 조회 대상에서 제외된 업체입니다. 대상 관리를 확인해주세요.', 'DF_TREND_COMPANY');
    }
    function allowed(row, includeSaved) {
      return object(row) && text(row.id) && row.archived_at == null &&
        (includeSaved || row.status === 'issued');
    }
    function scope(query, range, includeSaved) {
      query = (includeSaved ? query : query.eq('status', 'issued')).is('archived_at', null);
      // Older reports can have only the date inside their form. Apply the same
      // effective-date check locally after those rows have been projected.
      const conditions = [];
      if (range.from) conditions.push('measurement_date.gte.' + range.from);
      if (range.to) conditions.push('measurement_date.lte.' + range.to);
      if (conditions.length) query = query.or('measurement_date.is.null,' +
        (conditions.length === 1 ? conditions[0] : 'and(' + conditions.join(',') + ')'));
      return query.order('measurement_date', {ascending:true}).order('id', {ascending:true});
    }
    function normalizedName(value) {
      return text(value).normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/주식회사|\(주\)/g, '');
    }
    function withoutCompany(query) { return query.or('company_id.is.null,company_id.eq.""'); }
    function candidateName(query, column, rawName) {
      // Match this company's letters with legacy spacing and corporate prefixes
      // or suffixes. Literal punctuation from the name never enters LIKE syntax.
      const letters = normalizedName(rawName).match(/[\p{L}\p{N}]/gu) || [];
      return letters.length ? query.ilike(column, '%' + letters.slice(0, 40).join('%') + '%') : query.eq(column, rawName);
    }
    async function pages(makeQuery, label) {
      const rows = [], seen = new Set();
      for (let from = 0;;from += PAGE_SIZE) {
        guard();
        const part = await request(makeQuery().range(from, from + PAGE_SIZE - 1), label);
        if (!Array.isArray(part)) throw failure(label + ' 결과를 확인할 수 없습니다.', 'DF_TREND_RESPONSE');
        let added = 0;
        for (const row of part) { const id = text(row?.id); if (id && !seen.has(id)) { seen.add(id); added++; } rows.push(row); }
        if (part.length < PAGE_SIZE) break;
        if (!added) throw failure('조회 자료가 반복되어 불러오기를 중단했습니다. 다시 조회해주세요.', 'DF_TREND_PAGINATION');
      }
      guard();return rows;
    }
    async function listCompanies({all = false, includeIds = []} = {}) {
      guard();
      const added = new Set((Array.isArray(includeIds) ? includeIds : []).map(id=>text(id).toLowerCase()).filter(id=>UUID.test(id)));
      const basic = 'id,legacy_id,name,address,biz_no,active';
      async function readDirectory(fields) {
        const read = scope => pages(() => scope(client.from('companies').select(fields))
          .order('name', {ascending:true}).order('id', {ascending:true}), '업체 목록 조회');
        const rows = await read(query=>all ? query : query.or(directoryFilter));
        if (all) return rows;
        const ids = [...added];
        for (let offset = 0; offset < ids.length; offset += 50) {
          const batch = ids.slice(offset, offset+50);
          rows.push(...await read(query=>query.in('id',batch)));
        }
        return rows;
      }
      let optional = ['environment_manager','representative'], rows;
      for (;;) {
        try {
          rows = await readDirectory([basic,...optional].join(','));
          break;
        } catch (error) {
          if (!optional.length || !['42703','PGRST204'].includes(error?.code) || [401,403].includes(error?.status)) throw error;
          const remaining = optional.filter(key => !error.message.includes(key));
          optional = remaining.length < optional.length ? remaining : [];
        }
      }
      guard();
      const byId = new Map();
      for (const row of rows) {
        if (!object(row) || !UUID.test(text(row.id)) || !text(row.name) || !all && !companyGroup(row) && !added.has(text(row.id).toLowerCase()) ||
          ['legacy_id','name','address','biz_no'].some(key => row[key] != null && typeof row[key] !== 'string')) continue;
        const id = text(row.id);
        byId.set(id, {Id:text(row.legacy_id) || id, OnlineId:id, Name:text(row.name),
          Address:text(row.address), BizNo:text(row.biz_no), Active:row.active,
          EnvironmentManager:typeof row.environment_manager === 'string' ? text(row.environment_manager) : '',
          Representative:typeof row.representative === 'string' ? text(row.representative) : ''});
      }
      guard();return [...byId.values()];
    }
    async function listFacilities(company) {
      const verified = await resolveCompany(company);
      return selectedFacilities(verified.company.OnlineId);
    }
    async function selectedFacilities(companyId,withHistory=false) {
      guard();
      const basic = 'id,legacy_id,company_id,name'+(withHistory?',measurement_history':'');
      const fetchFields = fields => pages(() => client.from('facilities').select(fields)
        .eq('company_id', companyId).order('name', {ascending:true}).order('id', {ascending:true}), '업체 시설 조회');
      let rows;
      try {
        rows = await fetchFields(basic + ',prevention_facility,emission_facility,former_names:extra_data->FormerFacilityNames');
      } catch (error) {
        if (!['42703','PGRST204'].includes(error?.code) || [401,403].includes(error?.status)) throw error;
        rows = await fetchFields(basic);
      }
      guard();
      const byId = new Map();
      for (const row of rows) {
        if (!object(row) || !UUID.test(text(row.id)) || text(row.company_id) !== companyId ||
          row.legacy_id != null && typeof row.legacy_id !== 'string' || row.name != null && typeof row.name !== 'string') continue;
        const id = text(row.id);
        byId.set(id, {Id:text(row.legacy_id) || id, OnlineId:id, FacilityName:text(row.name || row.prevention_facility || row.emission_facility) || '시설명 미기재',
          PreventionFacility:text(row.prevention_facility), EmissionFacility:text(row.emission_facility),
          MeasurementHistory:Array.isArray(row.measurement_history)?row.measurement_history:[],
          FormerFacilityNames:Array.isArray(row.former_names) ? row.former_names.filter(name => typeof name === 'string') : []});
      }
      guard();return [...byId.values()];
    }
    async function batches(values, makeQuery, label) {
      const rows=[];
      values=unique(values);
      for(let i=0;i<values.length;i+=40){
        const keys=values.slice(i,i+40);
        rows.push(...await pages(()=>makeQuery(keys).order('id',{ascending:true}),label));
      }
      return rows;
    }
    const receipt = row => text(row.source_receipt_no || row.trend_receipt_no || row.report_no);
    const ownerless = row => !text(row.company_id);
    function compatibleOwner(row,verified,source){
      const name=normalizedName(row.company_name||row.trend_company_name);
      return !name||[...verified.names,source?.company_name].some(label=>normalizedName(label)===name);
    }
    function compatibleFacility(row,src,resolve){
      const target=src?.trend_resolved_facility_id;
      if(!target)return !row.facility_id;
      if(text(row.facility_id))return resolve({id:row.id,facility_id:row.facility_id}).id===target;
      const key=name=>text(name).normalize('NFKC').replace(/\s+/g,'').toLowerCase();
      for(const name of unique([row.facility_name,row.trend_stack_name])){
        if(key(name)!==key(src.trend_resolved_facility_name)&&resolve({id:row.id,facility_name:name}).id!==target)return false;
      }
      return true;
    }
    function compatibleHistory(row,verified,source,resolveFacility){
      if(!source?.trend_history_link&&!source?.trend_history_only)return true;
      if(!source.trend_resolved_facility_id||!compatibleOwner(row,verified,source))return false;
      const dates=unique([row.measurement_date,row.trend_sampling_date]);
      if(!dates.length||dates.some(value=>global.DFMeasurementTrendModel.date(value)!==source.trend_source_date))return false;
      const names=unique([row.facility_name,row.trend_stack_name]);
      const intended=source.trend_resolved_facility_id;
      if(row.facility_id&&resolveFacility({id:row.id,facility_id:row.facility_id}).id!==intended)return false;
      return names.every(name=>resolveFacility({id:row.id,facility_name:name}).id===intended);
    }
    function optionalFailure(error) {
      if ([401,403].includes(error?.status) || /^(DF_TREND_(SESSION|PERMISSION|COMPANY)|42501|PGRST30[0-3])$/.test(error?.code)) throw error;
    }
    async function legacyHeaders(verified, facilities, range, includeSaved) {
      const reports=()=>withoutCompany(client.from('measurement_reports').select(HEADER));
      const matches=new Map();
      // Stable registered facility IDs can identify an old parent whose company link is empty.
      const ids=unique(facilities.flatMap(f=>[f.OnlineId,f.Id]));
      if(ids.length){
        const candidates=await batches(ids,keys=>scope(reports().in('facility_id',keys),range,includeSaved),'이전 성적서 설비 연결 조회');
        for(const row of candidates){
          if(ownerless(row)&&allowed(row,includeSaved)&&compatibleOwner(row,verified)&&ids.includes(text(row.facility_id)))matches.set(row.id,row);
        }
      }
      for(const label of verified.names){
        const key=normalizedName(label);if(!key)continue;
        const byName=column=>pages(()=>scope(candidateName(reports(),column,label),range,includeSaved),'이전 성적서 업체 연결 조회');
        const candidates=(await Promise.all([byName('company_name'),byName('form_data->requester->>company')])).flat().filter(row=>
          ownerless(row)&&allowed(row,includeSaved)&&normalizedName(row.company_name||row.trend_company_name)===key&&!matches.has(row.id));
        if(!candidates.length)continue;
        const byCompany=column=>pages(()=>candidateName(client.from('companies').select('id,name,history_name:halfyear_profile->company_name'),column,label).order('id'), '이전 성적서 업체명 확인');
        const directory=(await Promise.all([byCompany('name'),byCompany('halfyear_profile->>company_name')])).flat();
        const owners=new Set(directory.filter(c=>[c.name,c.history_name].some(n=>normalizedName(n)===key)).map(c=>text(c.id)));
        if(owners.size===1&&owners.has(verified.aliases[0]))for(const row of candidates)matches.set(row.id,row);
      }
      return [...matches.values()];
    }
    async function bySourceReceipts(byReceipt) {
      const keys=[...byReceipt.keys()];
      if(!keys.length)return [];
      // Include archived and foreign parents here to prevent old raw entries from
      // reappearing when their report has been retired, reassigned or archived.
      const query=()=>client.from('measurement_reports').select(HEADER);
      const by=column=>batches(keys,k=>query().in(column,k),'접수번호별 성적서 연결 조회');
      const all=await Promise.all([by('source_receipt_no'),by('report_no'),by('form_data->>receipt_no')]);
      return all.flat().filter(row=>byReceipt.has(receipt(row)));
    }
    const hasResults=r=>Array.isArray(r.trend_results)||r.trend_snapshot_version===1&&Array.isArray(r.trend_snapshot_results);
    async function fileForms(rows,verified,warnings) {
      const ids=rows.filter(row=>!hasResults(row)).map(row=>row.id);
      if(!ids.length)return {forms:new Map(),withoutFile:new Set()};
      const table='measurement_report_files', latest=new Map(),parents=new Map(rows.map(r=>[r.id,r]));
      const fileAgrees=(f,parent)=>!!parent&&(!f.company_id||verified.aliases.includes(text(f.company_id)))&&(!f.source_receipt_no||!receipt(parent)||text(f.source_receipt_no)===receipt(parent));
      const headers=await batches(ids,keys=>client.from(table).select('id,report_id,version_no,file_role,created_at,company_id,source_receipt_no').in('report_id',keys).is('archived_at',null),'성적서 파일 버전 확인');
      for(const file of headers){
        if(!parents.has(file.report_id))continue;
        const old=latest.get(file.report_id);
        if(!old||Number(file.version_no)>Number(old.version_no)||
          Number(file.version_no)===Number(old.version_no)&&text(file.created_at)>text(old.created_at))latest.set(file.report_id,file);
      }
      const newest=[...latest.values()];
      const selected=newest.filter(f=>f.file_role==='generated'&&fileAgrees(f,parents.get(f.report_id)));
      if(newest.some(f=>f.file_role!=='generated'))warnings.push('일부 수정 첨부파일에는 확인할 수 있는 성적서 입력값이 없습니다.');
      if(newest.some(f=>!fileAgrees(f,parents.get(f.report_id))))warnings.push('접수번호 또는 업체 연결이 다른 생성 파일은 제외했습니다.');
      const columns=['id','report_id','file_role','company_id','source_receipt_no','trend_results:form_snapshot->results','trend_report_mode:form_snapshot->report_mode',
        'trend_sampling_date:form_snapshot->sampling->date','trend_receipt_no:form_snapshot->receipt_no','trend_standard_oxygen:form_snapshot->sampling->standard_oxygen','trend_stack_name:form_snapshot->request->stack_name'].join(',');
      const files=await batches(selected.map(f=>f.id),keys=>client.from(table).select(columns).in('id',keys).is('archived_at',null),'생성 파일 저장값 조회');
      const forms=new Map(files.filter(f=>latest.get(f.report_id)?.id===f.id&&f.file_role==='generated'&&fileAgrees(f,parents.get(f.report_id))&&(!f.trend_receipt_no||!receipt(parents.get(f.report_id))||text(f.trend_receipt_no)===receipt(parents.get(f.report_id)))&&Array.isArray(f.trend_results)).map(f=>[f.report_id,projectedForm(f,false)]));
      return {forms,withoutFile:new Set(ids.filter(id=>!latest.has(id)))};
    }
    async function catalog(verified,facilities,range,includeSaved,headersOnly=false) {
      const aliases=new Set(verified.aliases),warnings=[],columns=headersOnly?HEADER:SELECT;
      const resolveFacility=global.DFMeasurementTrendModel.facilityResolver(facilities);
      const direct=pages(()=>scope(client.from('measurement_reports').select(columns).in('company_id',verified.aliases),range,includeSaved),'성적서 측정값 조회');
      const links=includeSaved?Promise.resolve().then(()=>global.DFMeasurementTrendSources.discover({
        client,guard:()=>requireIncluded(verified.company),verified,facilities,...range
      })):Promise.resolve(new Map());
      const [normal,old,found]=await Promise.allSettled([direct,legacyHeaders(verified,facilities,range,includeSaved),links]);
      requireIncluded(verified.company);
      if(normal.status==='rejected')throw normal.reason;
      const rows=normal.value.filter(r=>aliases.has(text(r.company_id))&&allowed(r,includeSaved));
      let byReceipt=new Map(),unreported=new Map();
      const legacy=new Map(),singleParent=new Map();
      if(old.status==='fulfilled')for(const row of old.value)legacy.set(row.id,row);
      else{optionalFailure(old.reason);warnings.push('일부 이전 성적서 연결을 확인하지 못했습니다.');}
      if(found.status==='fulfilled'){
        byReceipt=found.value;
        try{
          const parents=await bySourceReceipts(byReceipt);
          for(const row of parents){
            const key=receipt(row),previous=singleParent.get(key);
            if(!singleParent.has(key))singleParent.set(key,row.id);
            else if(previous!==row.id)singleParent.set(key,null);
          }
          const used=new Set(parents.map(receipt).concat(rows.map(receipt),[...legacy.values()].map(receipt)));
          unreported=new Map([...byReceipt].filter(([key,source])=>!used.has(key)&&!source.trend_history_only&&source.trend_resolved_facility_id));
          const ownFacilities=new Set(facilities.flatMap(f=>[f.Id,f.OnlineId]));
          for(const row of parents){
            if(!ownerless(row)||!allowed(row,includeSaved))continue;
            // A receipt links an old report to its source, but an explicit different
            // facility must never be silently assigned to this registry site.
            const src=byReceipt.get(receipt(row));
            if(!compatibleOwner(row,verified,src)||!compatibleHistory(row,verified,src,resolveFacility)||!compatibleFacility(row,src,resolveFacility))continue;
            if(row.facility_id&&!ownFacilities.has(text(row.facility_id))&&text(row.facility_id)!==src.trend_resolved_facility_id)continue;
            legacy.set(row.id,row);
          }
        }catch(error){optionalFailure(error);warnings.push('이전 접수번호와 성적서 연결을 확인하지 못했습니다.');}
      }else{optionalFailure(found.reason);warnings.push('원본 접수·분석자료를 불러오지 못했습니다.');}
      // A matching typed name or receipt cannot overrule a registered foreign facility.
      const facilityKeys=unique([...legacy.values()].map(r=>r.facility_id));
      if(facilityKeys.length){
        const read=(column,values)=>batches(values,keys=>client.from('facilities').select('id,legacy_id,company_id').in(column,keys),'이전 시설 소속 확인');
        const owners=(await Promise.all([read('legacy_id',facilityKeys),read('id',facilityKeys.filter(k=>UUID.test(k)))])).flat();
        const foreign=new Set(owners.filter(f=>text(f.company_id)!==verified.aliases[0]).flatMap(f=>[text(f.id),text(f.legacy_id)]).filter(Boolean));
        for(const [key,row] of legacy)if(foreign.has(text(row.facility_id)))legacy.delete(key);
      }
      const ids=[...legacy.keys()];
      if(headersOnly)rows.push(...legacy.values());
      else if(ids.length){
        const values=await batches(ids,k=>withoutCompany(client.from('measurement_reports').select(SELECT)).in('id',k).is('archived_at',null),'이전 성적서 입력값 조회');
        for(const row of values){
          const before=legacy.get(row.id);
          if(before&&ownerless(row)&&allowed(row,includeSaved)&&receipt(row)===receipt(before)&&text(row.facility_id)===text(before.facility_id)&&
              text(row.company_name||row.trend_company_name)===text(before.company_name||before.trend_company_name))rows.push(row);
        }
      }
      const byId=new Map();
      for(const row of rows){
        const prior=byId.get(row.id);
        if(!prior||text(row.updated_at)>=text(prior.updated_at))byId.set(row.id,row);
      }
      requireIncluded(verified.company);
      return {rows:[...byId.values()],byReceipt,unreported,warnings,resolveFacility,singleParent};
    }
    function reportHeader(row,verified,sources,resolveFacility){
      const report={};
      for(const key of META_FIELDS)if(Object.prototype.hasOwnProperty.call(row,key))report[key]=row[key];
      if(ownerless(row))report.trend_resolved_company_id=verified.aliases[0];
      const source=sources.get(receipt(row));
      if(source&&compatibleHistory(row,verified,source,resolveFacility)&&compatibleFacility(row,source,resolveFacility)){
        report.trend_resolved_facility_id=source.trend_resolved_facility_id;
        report.trend_resolved_facility_name=source.trend_resolved_facility_name;
        report.trend_source_date=source.trend_source_date;
      }
      report.form_data=projectedForm(row,false);
      return report;
    }
    async function listManageFacilities(company){
      const verified=await resolveCompany(company,true);requireIncluded(verified.company);
      const facilities=await selectedFacilities(verified.aliases[0],true);
      const found=new Map(facilities.map(f=>[f.OnlineId,{id:f.OnlineId,name:f.FacilityName}]));
      const catalogued=await catalog(verified,facilities,{from:'',to:''},true,true);
      const resolve=catalogued.resolveFacility;
      for(const row of catalogued.rows){
        if(global.DF_RECEIPT_RETIREMENT?.isRetired(row))continue;
        const f=resolve(reportHeader(row,verified,catalogued.byReceipt,resolve));
        if(f.hasIdentity&&!found.has(f.id))found.set(f.id,{id:f.id,name:f.name});
      }
      for(const source of catalogued.unreported.values()){
        const id=source.trend_resolved_facility_id;
        if(id&&!found.has(id))found.set(id,{id,name:source.trend_resolved_facility_name});
      }
      requireIncluded(verified.company);
      return {facilities:[...found.values()],warning:catalogued.warnings.join(' ')};
    }
    async function load({company,from,to,includeSaved=false,onFacilities}={}){
      guard();
      const range=boundaries(from,to),verified=await resolveCompany(company,includeSaved);
      requireIncluded(verified.company);
      const facilities=await selectedFacilities(verified.aliases[0],includeSaved);
      requireIncluded(verified.company);
      if(typeof onFacilities==='function'){onFacilities(facilities);requireIncluded(verified.company);}
      const {rows,byReceipt,unreported,warnings,resolveFacility,singleParent}=await catalog(verified,facilities,range,includeSaved);
      let fileValues=new Map(),sources=[];
      if(includeSaved){
        const detailSources=new Map(unreported),shells=new Map();
        try{
          const files=await fileForms(rows,verified,warnings);
          fileValues=files.forms;
          for(const row of rows){
            const key=receipt(row),src=byReceipt.get(key);
            if(!files.withoutFile.has(row.id)||singleParent.get(key)!==row.id||!src?.trend_resolved_facility_id||src.trend_history_only)continue;
            if(!compatibleHistory(row,verified,src,resolveFacility))continue;
            const dates=unique([row.measurement_date,row.trend_sampling_date]);
            if(dates.some(day=>global.DFMeasurementTrendModel.date(day)!==src.trend_source_date))continue;
            const header=reportHeader(row,verified,byReceipt,resolveFacility);
            if(!compatibleFacility(row,src,resolveFacility)||resolveFacility(header).id!==src.trend_resolved_facility_id)continue;
            // No editable/completed row array and no binary or generated attachment
            // is present. The single verified parent may use its own saved LAB source.
            detailSources.set(key,src);shells.set(key,row.id);
          }
        }catch(error){optionalFailure(error);warnings.push('생성 파일에 저장된 입력값을 확인하지 못했습니다.');}
        // v120.58: 성적서 완료 여부와 관계없이, 접수 건에 분석 입력값이 있으면 함께 읽는다.
        // 성적서에 값이 적힌 항목은 성적서 값이 그대로 쓰이고, 값이 없는 항목만 분석값으로 채운다.
        const fills=new Set();
        for(const [key,src] of byReceipt){
          if(detailSources.has(key)||!src?.trend_resolved_facility_id||src.trend_history_only)continue;
          detailSources.set(key,src);fills.add(key);
        }
        try{
          if(detailSources.size){
            sources=await global.DFMeasurementTrendSources.read({client,guard:()=>requireIncluded(verified.company),byReceipt:detailSources});
            for(const source of sources){const key=text(source.receipt_no),id=shells.get(key);if(id)source.trend_empty_report_id=id;if(fills.has(key))source.trend_fill_only=true;}
          }
        }catch(error){optionalFailure(error);warnings.push('원본 분석 입력값을 불러오지 못했습니다.');}
      }
      const strictSnapshotForms=new Set();
      if(!includeSaved){
        const ids=rows.filter(row=>row.trend_snapshot_version===1&&!Array.isArray(row.trend_snapshot_results)).map(row=>row.id);
        const present=await batches(ids,keys=>client.from('measurement_reports').select('id').in('id',keys)
          .eq('status','issued').is('archived_at',null).contains('form_data',{completion_snapshot:{form:{}}}),'완료 성적서 입력본 확인');
        for(const row of present)strictSnapshotForms.add(row.id);
      }
      const reports=[];
      for(const row of rows){
        const report=reportHeader(row,verified,byReceipt,resolveFacility);
        if(row.trend_snapshot_version===1&&(Array.isArray(row.trend_snapshot_results)||strictSnapshotForms.has(row.id)))
          report.form_data.completion_snapshot={version:1,form:projectedForm(row,true)};
        if(fileValues.has(row.id))report.trend_file_form=fileValues.get(row.id);
        const form=global.DFMeasurementTrendModel.reportForm(report,includeSaved);
        const measured=date(row.measurement_date)||global.DFMeasurementTrendModel.date(form?.sampling?.date)||report.trend_source_date;
        if(range.from&&(!measured||measured<range.from)||range.to&&(!measured||measured>range.to))continue;
        reports.push(report);
      }
      requireIncluded(verified.company);
      return {reports,sources,companyIdAliases:verified.aliases,facilities,warning:warnings.join(' ')};
    }
    return Object.freeze({load, listCompanies, listFacilities, listManageFacilities});
  }
  const api = Object.freeze({version:'476', create, date, companyGroups, companyGroup});
  global.DFMeasurementTrendStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
