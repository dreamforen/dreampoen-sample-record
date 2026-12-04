/* Read-only saved report measurements. No source values are recalculated. */
(function (global) {
  'use strict';
  const text = value => value == null ? '' : String(value).trim();
  const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const unique = values => [...new Set(values.map(text).filter(Boolean))];
  const statusLabels = new Map([['issued','발급완료'],['review','검토중'],['draft','작성중']]);
  function companyAliases(company) {
    return unique([company?.Id, company?.OnlineId, company?.id, company?.online_id, company?.legacy_id]);
  }
  function reportForm(report, includeSaved = false) {
    const data = object(report?.form_data) ? report.form_data : {};
    const snapshot = data.completion_snapshot;
    if (includeSaved) {
      // The editor may have removed a row or cleared all values since printing.
      // Use an older structured form only if there is no editable results array.
      if (Array.isArray(data.results)) return data;
      if (snapshot?.version === 1 && Array.isArray(snapshot.form?.results)) return snapshot.form;
      if (Array.isArray(report?.trend_file_form?.results)) return report.trend_file_form;
      return data;
    }
    return report?.status === 'issued' && snapshot?.version === 1 && object(snapshot.form) ? snapshot.form : data;
  }
  function date(value) {
    const match = text(value).match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:$|\s|T)/);
    if (!match) return '';
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!year || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return '';
    return `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  function number(value) {
    if (!['string', 'number'].includes(typeof value)) return null;
    const raw = text(value).normalize('NFKC').replace(/−/g, '-');
    // Only well-formed grouping commas may be removed. Text, units, detection
    // qualifiers and ranges cannot become numeric points through parseFloat.
    if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return null;
    const result = Number(raw.replace(/,/g, ''));
    return Number.isFinite(result) ? result : null;
  }
  function qualifier(value) {
    const raw = text(value);
    if (!raw) return 'empty';
    if (number(value) !== null) return 'numeric';
    if (/^(?:n\.?\s*d\.?|not\s*detected|불검출|미검출|검출안됨)$/i.test(raw)) return 'not_detected';
    if (/^[<≤＜≦]|미만|이하|검출\s*한계|정량\s*한계|\b(?:mdl|loq|lod)\b/i.test(raw)) return 'below_limit';
    return 'text';
  }
  function unit(value) {
    const raw = text(value), compact = raw.normalize('NFKC').replace(/\s/g, '').replace(/\^3/g, '3').replace(/[³㎥]/g, '3');
    if (/^ppm$/i.test(compact)) return 'ppm';
    if (/^ppb$/i.test(compact)) return 'ppb';
    if (compact === '%') return '%';
    const mass = compact.match(/^(mg|[μµu]g|ng)\/(S|N)?m3$/i);
    if (mass) {
      const amount = /^[μµu]g$/i.test(mass[1]) ? 'μg' : mass[1].toLowerCase();
      return amount + '/' + (mass[2] ? mass[2].toUpperCase() : '') + '㎥';
    }
    return raw;
  }
  function knownUnit(value) {
    return /^(?:ppm|ppb|%|(?:mg|μg|ng)\/(?:S|N)?㎥)$/.test(unit(value));
  }
  function itemParts(result) {
    let name = text(result.item) || text(result.name), embedded = '';
    const tail = name.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    if (tail && knownUnit(tail[2])) { name = text(tail[1]); embedded = text(tail[2]); }
    const key = name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const aliases = {dust:'먼지',nox:'질소산화물',sox:'황산화물',thc:'총탄화수소',co:'일산화탄소',co2:'이산화탄소',o2:'산소'};
    return {item: aliases[key] || name, itemLabel: name, unit: unit(text(result.unit) || embedded)};
  }
  function correctionBasis(result, form) {
    const standardOxygen = text(result.standard_oxygen ?? result.oxygen_standard ?? form.sampling?.standard_oxygen);
    const explicit = typeof result.oxygen_correction === 'boolean' ? result.oxygen_correction : null;
    if (explicit === false) return {basis:'oxygen:before', basisLabel:'산소보정 전', standardOxygen};
    if (explicit === true) {
      const numeric = number(standardOxygen.replace(/\s*[%％]\s*$/, ''));
      const standardKey = numeric !== null && numeric >= 0 && numeric < 21 ? String(numeric) : 'unknown';
      return {basis:'oxygen:after:' + standardKey,
        basisLabel:'산소보정 후' + (standardKey === 'unknown' ? '' : ' (표준산소 ' + standardKey + '%)'), standardOxygen};
    }
    return {basis:'reported', basisLabel:'성적서 기재값', standardOxygen};
  }
  function facilityKey(value) {
    return text(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'').replace(/[‐‑–—]/g,'-');
  }
  function facilityIndex(facilities) {
    const ids = new Map(), names = new Map();
    function add(index, keys, facility) {
      for (const key of new Set(keys.filter(Boolean))) {
        const matches = index.get(key) || [];
        matches.push(facility); index.set(key, matches);
      }
    }
    for (const facility of Array.isArray(facilities) ? facilities : []) {
      if (!object(facility)) continue;
      add(ids, companyAliases(facility), facility);
      add(names, [facility.FacilityName, facility.name, facility.PreventionFacility, facility.EmissionFacility,
        ...(Array.isArray(facility.FormerFacilityNames) ? facility.FormerFacilityNames : [])].map(facilityKey), facility);
    }
    return {ids,names};
  }
  function facilityResolver(registered) {
    const facilities = facilityIndex(registered);
    return (report, form = reportForm(report, true)) => {
      const originalId = text(report.facility_id) || text(report.trend_resolved_facility_id);
      const recordedName = text(report.facility_name) || text(form.request?.stack_name) || text(report.trend_resolved_facility_name);
      // An explicit ID takes precedence. A name alone can join only one facility
      // in the selected company, using its current or former names.
      const matches = originalId ? facilities.ids.get(originalId) || [] : facilities.names.get(facilityKey(recordedName)) || [];
      const facility = matches.length === 1 ? matches[0] : null;
      const id = facility ? text(facility.OnlineId || facility.online_id || facility.id || facility.Id || facility.legacy_id)
        : originalId && matches.length === 0 ? originalId : 'unlinked:' + text(report.id);
      const name = facility ? text(facility.FacilityName || facility.PreventionFacility || facility.EmissionFacility || facility.name) : recordedName;
      return {id, name:name || '시설명 미기재', hasIdentity:!!(originalId || recordedName)};
    };
  }
  function buildRows(reports, options) {
    options = options || {};
    const aliases = new Set(unique(Array.isArray(options.companyIdAliases) ? options.companyIdAliases : []));
    const resolveFacility = facilityResolver(options.facilities), byId = new Map();
    const excluded = {company:0, incomplete:0, archived:0, reference:0, retired:0, identity:0, date:0};
    for (const report of Array.isArray(reports) ? reports : []) {
      if (!object(report)) continue;
      const id = text(report.id);
      if (!id) { excluded.identity++; continue; }
      // A repeated page or overlapping alias request must not add points twice.
      const prior = byId.get(id);
      if (!prior || text(report.updated_at).localeCompare(text(prior.updated_at)) > 0) byId.set(id, report);
    }
    const rows = [];
    for (const report of byId.values()) {
      if (!aliases.size || !aliases.has(text(report.company_id) || text(report.trend_resolved_company_id))) { excluded.company++; continue; }
      if (report.archived_at) { excluded.archived++; continue; }
      if (!options.includeSaved && report.status !== 'issued') { excluded.incomplete++; continue; }
      const form = reportForm(report, options.includeSaved);
      const facility = resolveFacility(report, form);
      const reference = report.form_data?.report_mode === 'reference' || form.report_mode === 'reference';
      if (reference && (!options.includeSaved || !facility.hasIdentity)) { excluded.reference++; continue; }
      if (typeof options.isRetired === 'function' && options.isRetired(report)) { excluded.retired++; continue; }
      const reportDate = date(report.measurement_date), samplingDate = date(form.sampling?.date);
      const measured = reportDate || samplingDate || date(report.trend_source_date);
      if (!measured) { excluded.date++; continue; }
      const statusLabel = statusLabels.get(report.status) || text(report.status);
      const savedCopy = form === report.trend_file_form ? '생성 당시 저장본'
        : options.includeSaved && form === report.form_data?.completion_snapshot?.form ? '완료 당시 저장본' : '';
      const results = Array.isArray(form.results) ? form.results : [];
      results.forEach((result, index) => {
        if (!object(result) || !(text(result.item) || text(result.name))) return;
        const parts = itemParts(result), basis = correctionBasis(result, form);
        const raw = Object.hasOwn(result, 'result') ? result.result : result.value, displayValue = text(raw);
        if (!displayValue || !['string','number'].includes(typeof raw)) return;
        rows.push({id:text(report.id) + ':' + index, reportId:text(report.id),
          receipt:text(report.source_receipt_no || form.receipt_no || report.report_no), reportNo:text(report.report_no),
          date:measured, sourceDate:samplingDate, dateMismatch:!!(reportDate && samplingDate && reportDate !== samplingDate),
          reportStatus:report.status, statusLabel, facilityId:facility.id, facilityName:facility.name,
          item:parts.item, itemLabel:parts.itemLabel, unit:parts.unit, unitKey:parts.unit,
          basis:basis.basis, basisLabel:[basis.basisLabel,savedCopy].filter(Boolean).join(' · '), standardOxygen:basis.standardOxygen,
          value:number(raw), displayValue, qualifier:qualifier(raw),
          limit:number(result.limit), limitText:text(result.limit), method:text(result.method), resultIndex:index});
      });
    }
    rows.sort((a,b) => a.date.localeCompare(b.date) || a.receipt.localeCompare(b.receipt, 'ko', {numeric:true}) || a.id.localeCompare(b.id));
    return {rows, excluded};
  }
  const api = Object.freeze({version:'476',companyAliases,reportForm,facilityResolver,date,number,qualifier,unit,itemParts,correctionBasis,buildRows});
  global.DFMeasurementTrendModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
