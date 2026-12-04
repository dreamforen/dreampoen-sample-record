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
  const RESULT_FIELDS = ['item','unit','result','value','limit','method','oxygen_correction','standard_oxygen','oxygen_standard'];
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
    async function resolveCompany(company) {
      guard();
      if (!object(company) || company.ContractOnly) throw failure('업체를 먼저 저장한 뒤 측정 추이를 열어주세요.', 'DF_TREND_COMPANY');
      const expectedGroup = companyGroup(company);
      const online = unique([company.OnlineId, company.online_id]);
      const original = unique([company.Id, company.OnlineId, company.id, company.online_id, company.legacy_id]);
      if (!original.length || online.some(id => !UUID.test(id)) || online.length > 1 && online.some(id => id.toLowerCase() !== online[0].toLowerCase()))
        throw failure('업체 연결 정보를 확인해주세요.', 'DF_TREND_COMPANY');
      const query = () => client.from('companies').select('id,legacy_id,name');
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
      return {aliases:unique([canonical, legacy, ...original]), name:text(row.name),
        company:{Id:legacy || canonical, OnlineId:canonical, Name:text(row.name)}};
    }
    function requireIncluded(company) {
      guard();
      if (isIncluded(company) !== true) throw failure('추이 조회 대상에서 제외된 업체입니다. 대상 관리를 확인해주세요.', 'DF_TREND_COMPANY');
    }
    function allowed(row, includeSaved) {
      return object(row) && text(row.id) && row.archived_at == null &&
        (row.status === 'issued' || includeSaved && (row.status === 'draft' || row.status === 'review'));
    }
    function scope(query, range, includeSaved) {
      query = (includeSaved ? query.in('status', ['issued','review','draft']) : query.eq('status', 'issued')).is('archived_at', null);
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
    async function selectedFacilities(companyId) {
      guard();
      const basic = 'id,legacy_id,company_id,name';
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
          FormerFacilityNames:Array.isArray(row.former_names) ? row.former_names.filter(name => typeof name === 'string') : []});
      }
      guard();return [...byId.values()];
    }
    async function legacyRows(verified, range, includeSaved) {
      // Inspect identity fields first. Only a unique owner gets result columns.
      const name = normalizedName(verified.name);
      if (!name) return [];
      const reports = fields => withoutCompany(client.from('measurement_reports').select(fields));
      const identity = 'id,company_id,company_name,trend_company_name:form_data->requester->company';
      const byName = column => pages(() => scope(candidateName(reports(identity), column, verified.name), range, includeSaved), '이전 성적서 연결 조회');
      const [headers, forms] = await Promise.all([byName('company_name'), byName('form_data->requester->>company')]);
      const matchesName = row => !text(row?.company_id) && normalizedName(row?.company_name || row?.trend_company_name) === name;
      const ids = unique(headers.concat(forms).filter(matchesName).map(row => row.id));
      if (!ids.length) return [];
      const directory = await pages(() => candidateName(client.from('companies').select('id,name'), 'name', verified.name)
        .order('id', {ascending:true}), '이전 성적서 업체명 확인');
      const owners = directory.filter(row => normalizedName(row.name) === name);
      if (owners.length !== 1 || text(owners[0].id) !== verified.aliases[0]) return [];
      const rows = [];
      for (let offset = 0; offset < ids.length; offset += 40) {
        const batch = ids.slice(offset, offset + 40);
        const found = await pages(() => scope(reports(SELECT).in('id', batch), range, includeSaved), '이전 성적서 측정값 조회');
        for (const row of found) {
          if (batch.includes(text(row.id)) && allowed(row, includeSaved) && matchesName(row)) rows.push(row);
        }
      }
      return rows;
    }
    async function load({company, from, to, includeSaved = false, onFacilities} = {}) {
      guard();
      const range = boundaries(from, to), verified = await resolveCompany(company);
      requireIncluded(verified.company);
      const companyIdAliases = verified.aliases, aliasSet = new Set(companyIdAliases);
      const facilities = await selectedFacilities(companyIdAliases[0]);
      requireIncluded(verified.company);
      if (typeof onFacilities === 'function') {
        onFacilities(facilities);
        requireIncluded(verified.company);
      }
      const direct = pages(() => scope(client.from('measurement_reports').select(SELECT).in('company_id', companyIdAliases), range, includeSaved), '성적서 측정값 조회');
      const [normal, older] = await Promise.allSettled([direct, legacyRows(verified, range, includeSaved)]);
      requireIncluded(verified.company);
      if (normal.status === 'rejected') throw normal.reason;
      const rows = normal.value.filter(row => allowed(row, includeSaved) && aliasSet.has(text(row.company_id)));
      const verifiedLegacy = new Set();
      let warning = '';
      if (older.status === 'fulfilled') {
        for (const row of older.value) { verifiedLegacy.add(text(row.id)); rows.push(row); }
      } else {
        const error = older.reason;
        if (!rows.length || [401,403].includes(error?.status) || /^(DF_TREND_(SESSION|PERMISSION)|42501|PGRST30[0-3])$/.test(error?.code)) throw error;
        warning = '업체 ID가 연결된 성적서를 표시했습니다. 업체명으로 저장된 이전 성적서는 조회하지 못했습니다. 새로고침해 주세요.';
      }
      const needPresence = unique(rows.filter(row => row.status === 'issued' && row.trend_snapshot_version === 1 && !Array.isArray(row.trend_snapshot_results)).map(row => row.id));
      const present = new Set();
      // A valid results array proves its parent is an object. For old empty or
      // malformed snapshot results, test JSON object containment server-side and
      // return IDs only; never transfer the possibly large template/form XML.
      // PostgreSQL @> requires matching object structure, so {} includes empty
      // objects while rejecting absent, null, scalar and array forms.
      for (let offset = 0; offset < needPresence.length; offset += 40) {
        const ids = needPresence.slice(offset, offset + 40), expected = new Set(ids);
        const found = await pages(() => scope(client.from('measurement_reports').select('id').in('id', ids)
          .contains('form_data', {completion_snapshot:{form:{}}}), range, false), '완료 측정값 확인');
        guard();
        for (const row of found) if (expected.has(text(row?.id))) present.add(text(row.id));
      }
      const byId = new Map();
      for (const row of rows) {
        const report = {};
        for (const key of META_FIELDS) if (Object.prototype.hasOwnProperty.call(row, key)) report[key] = row[key];
        if (verifiedLegacy.has(text(row.id))) report.trend_resolved_company_id = companyIdAliases[0];
        report.form_data = projectedForm(row, false);
        if (row.status === 'issued' && row.trend_snapshot_version != null) {
          report.form_data.completion_snapshot = {version:row.trend_snapshot_version};
          if (row.trend_snapshot_version === 1 && (Array.isArray(row.trend_snapshot_results) || present.has(text(row.id))))
            report.form_data.completion_snapshot.form = projectedForm(row, true);
        }
        const prior = byId.get(text(report.id));
        if (!prior || text(report.updated_at).localeCompare(text(prior.updated_at)) > 0) byId.set(text(report.id), report);
      }
      guard();
      const values = [...byId.values()].filter(row => {
        const measured = date(row.measurement_date) || global.DFMeasurementTrendModel?.date(
          (row.form_data.completion_snapshot?.form || row.form_data).sampling?.date);
        return (!range.from && !range.to) || !!measured && (!range.from || measured >= range.from) && (!range.to || measured <= range.to);
      });
      requireIncluded(verified.company);
      return {reports:values, companyIdAliases, facilities, warning};
    }
    return Object.freeze({load, listCompanies, listFacilities});
  }
  const api = Object.freeze({version:'475', create, date, companyGroups, companyGroup});
  global.DFMeasurementTrendStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
