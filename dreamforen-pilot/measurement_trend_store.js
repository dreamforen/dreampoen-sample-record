/* Beta456: bounded, read-only completed-report values; original HWPX/template data are never selected. */
(function (global) {
  'use strict';
  const PAGE_SIZE = 300;
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const text = value => value == null ? '' : String(value).trim();
  const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const unique = values => [...new Set(values.map(text).filter(Boolean))];
  const failure = (message, code) => Object.assign(new Error(message), {code});
  const META_FIELDS = ['id','source_receipt_no','report_no','company_id','company_name','facility_id','facility_name','measurement_date','report_year','status','updated_at','archived_at'];
  const RESULT_FIELDS = ['item','unit','result','value','limit','method','oxygen_correction','standard_oxygen','oxygen_standard'];
  const SELECT = META_FIELDS.concat([
    'trend_results:form_data->results',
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
  function create({client, userId, isCurrent, can} = {}) {
    const owner = text(userId);
    if (!client || typeof client.from !== 'function' || !owner || typeof isCurrent !== 'function' || typeof can !== 'function')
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
      if (result?.error) throw failure(label + ' 실패\n' + text(result.error.message || result.error), result.error.code || 'DF_TREND_QUERY');
      return result?.data;
    }
    async function resolveCompany(company) {
      guard();
      if (!object(company) || company.ContractOnly) throw failure('업체를 먼저 저장한 뒤 측정 추이를 열어주세요.', 'DF_TREND_COMPANY');
      const online = unique([company.OnlineId, company.online_id]);
      const original = unique([company.Id, company.OnlineId, company.id, company.online_id, company.legacy_id]);
      if (!original.length || online.some(id => !UUID.test(id)) || online.length > 1 && online.some(id => id.toLowerCase() !== online[0].toLowerCase()))
        throw failure('업체 연결 정보를 확인해주세요.', 'DF_TREND_COMPANY');
      const query = () => client.from('companies').select('id,legacy_id');
      let row;
      if (online.length) row = await request(query().eq('id', online[0]).maybeSingle(), '업체 연결 확인');
      else {
        const key = original[0];
        row = await request(query().eq('legacy_id', key).maybeSingle(), '업체 연결 확인');
        if (!row && UUID.test(key)) row = await request(query().eq('id', key).maybeSingle(), '업체 연결 확인');
      }
      guard();
      if (!object(row) || !UUID.test(text(row.id))) throw failure('저장된 업체 연결을 확인할 수 없습니다.', 'DF_TREND_COMPANY');
      const canonical = text(row.id), legacy = text(row.legacy_id);
      const matches = id => id === legacy || UUID.test(id) && id.toLowerCase() === canonical.toLowerCase();
      if (!original.every(matches)) throw failure('선택한 업체의 연결 정보가 일치하지 않습니다. 다시 열어주세요.', 'DF_TREND_COMPANY');
      return unique([canonical, legacy, ...original]);
    }
    function scope(query, aliases, range) {
      query = query.in('company_id', aliases).eq('status', 'issued').is('archived_at', null);
      if (range.from) query = query.gte('measurement_date', range.from);
      if (range.to) query = query.lte('measurement_date', range.to);
      return query.order('measurement_date', {ascending:true}).order('id', {ascending:true});
    }
    function inScope(row, aliases, range) {
      if (!object(row) || !text(row.id) || !aliases.has(text(row.company_id)) || row.status !== 'issued' || row.archived_at != null) return false;
      const measured = date(row.measurement_date);
      return !range.from && !range.to || !!measured && (!range.from || measured >= range.from) && (!range.to || measured <= range.to);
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
    async function listCompanies() {
      guard();
      const rows = await pages(() => client.from('companies').select('id,legacy_id,name,address,biz_no,active')
        .order('name', {ascending:true}).order('id', {ascending:true}), '업체 목록 조회');
      guard();
      const byId = new Map();
      for (const row of rows) {
        if (!object(row) || !UUID.test(text(row.id)) ||
          ['legacy_id','name','address','biz_no'].some(key => row[key] != null && typeof row[key] !== 'string')) continue;
        const id = text(row.id);
        byId.set(id, {Id:text(row.legacy_id) || id, OnlineId:id, Name:text(row.name),
          Address:text(row.address), BizNo:text(row.biz_no), Active:row.active});
      }
      guard();return [...byId.values()];
    }
    async function selectedFacilities(companyId) {
      guard();
      const rows = await pages(() => client.from('facilities').select('id,legacy_id,company_id,name')
        .eq('company_id', companyId).order('name', {ascending:true}).order('id', {ascending:true}), '업체 시설 조회');
      guard();
      const byId = new Map();
      for (const row of rows) {
        if (!object(row) || !UUID.test(text(row.id)) || text(row.company_id) !== companyId ||
          row.legacy_id != null && typeof row.legacy_id !== 'string' || row.name != null && typeof row.name !== 'string') continue;
        const id = text(row.id);
        byId.set(id, {Id:text(row.legacy_id) || id, OnlineId:id, FacilityName:text(row.name)});
      }
      guard();return [...byId.values()];
    }
    async function load({company, from, to} = {}) {
      guard();
      const range = boundaries(from, to), companyIdAliases = await resolveCompany(company);
      guard();
      const facilities = await selectedFacilities(companyIdAliases[0]);
      guard();
      const aliasSet = new Set(companyIdAliases);
      const raw = await pages(() => scope(client.from('measurement_reports').select(SELECT), companyIdAliases, range), '성적서 측정값 조회');
      guard();
      const rows = raw.filter(row => inScope(row, aliasSet, range));
      const needPresence = unique(rows.filter(row => row.trend_snapshot_version === 1 && !Array.isArray(row.trend_snapshot_results)).map(row => row.id));
      const present = new Set();
      // A valid results array proves its parent is an object. For old empty or
      // malformed snapshot results, test JSON object containment server-side and
      // return IDs only; never transfer the possibly large template/form XML.
      // PostgreSQL @> requires matching object structure, so {} includes empty
      // objects while rejecting absent, null, scalar and array forms.
      for (let offset = 0; offset < needPresence.length; offset += PAGE_SIZE) {
        const ids = needPresence.slice(offset, offset + PAGE_SIZE), expected = new Set(ids);
        const found = await pages(() => scope(client.from('measurement_reports').select('id').in('id', ids)
          .contains('form_data', {completion_snapshot:{form:{}}}), companyIdAliases, range), '완료 측정값 확인');
        guard();
        for (const row of found) if (expected.has(text(row?.id))) present.add(text(row.id));
      }
      const byId = new Map();
      for (const row of rows) {
        const report = {};
        for (const key of META_FIELDS) if (Object.prototype.hasOwnProperty.call(row, key)) report[key] = row[key];
        report.form_data = projectedForm(row, false);
        if (row.trend_snapshot_version != null) {
          report.form_data.completion_snapshot = {version:row.trend_snapshot_version};
          if (row.trend_snapshot_version === 1 && (Array.isArray(row.trend_snapshot_results) || present.has(text(row.id))))
            report.form_data.completion_snapshot.form = projectedForm(row, true);
        }
        const prior = byId.get(text(report.id));
        if (!prior || text(report.updated_at).localeCompare(text(prior.updated_at)) > 0) byId.set(text(report.id), report);
      }
      guard();
      return {reports:[...byId.values()], companyIdAliases, facilities};
    }
    return Object.freeze({load, listCompanies});
  }
  const api = Object.freeze({version:'456', create, date});
  global.DFMeasurementTrendStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
