/* Apply the report writer's LAB values when no saved report result grid exists. */
(function (global) {
  'use strict';
  const text = value => value == null ? '' : String(value).trim();
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  function canUseSource(source, parents, isRetired) {
    const receipt = text(source.receipt_no), shellId = text(source.trend_empty_report_id);
    if (!parents.has(receipt)) return !shellId;
    const report = parents.get(receipt);
    return !!shellId && !!report && text(report.id) === shellId && !report.archived_at && !isRetired?.(report) &&
      !Array.isArray(report.form_data?.results) &&
      !Array.isArray(report.form_data?.completion_snapshot?.form?.results) &&
      !Array.isArray(report.trend_file_form?.results);
  }

  function oxygenBasis(model, source, item) {
    const values = source.analysis_data.values;
    const fields = source.measurement_data.data.fields || {};
    let correction;
    if (item === '먼지') correction = values.dustCorrection;
    else if (['질소산화물','황산화물','일산화탄소'].includes(item)) {
      const cards = Object.entries(values.lab || {}).filter(([name,card]) =>
        object(card) && card.enabled !== false && model.itemParts({item:name.split(':').pop()}).item === item);
      if (cards.length === 1) correction = cards[0][1].correction;
    }
    const standard = Object.hasOwn(fields, 'stdO2') ? fields.stdO2 :
      [fields.standardO2,fields.standardOxygen,fields.oxygenStandard,fields.stdOxygen].find(value => model.number(value) !== null);
    const basis = model.correctionBasis({oxygen_correction:correction,standard_oxygen:standard}, {});
    return {basis:basis.basis, basisLabel:typeof correction === 'boolean' ? '분석서 · ' + basis.basisLabel : '분석서 기재값', standardOxygen:basis.standardOxygen};
  }

  function buildRows(sources, {model = global.DFMeasurementTrendModel, companyIdAliases = [], facilities = [], reports = [], reportRows = [], isRetired, onWarning} = {}) {
    const writer = global.DF_REPORT_WRITER;
    if (!sources?.length) return [];
    if (!writer?.additionalAnalysisRows || !model) {
      onWarning?.('분석값 연동 기능을 불러오지 못했습니다. 화면을 새로고침해주세요.');
      return [];
    }
    const aliases = new Set(companyIdAliases.map(text).filter(Boolean));
    const facilityNames = new Map(facilities.map(f => [text(f.OnlineId || f.id || f.Id),text(f.FacilityName || f.name)]));
    const parents = new Map(), usedReceipts = new Set();
    // A linked receipt is eligible only when the store verified a single empty
    // header and checked its files. A saved results array, even [], wins.
    for (const report of reports) {
      const receipt = text(report.source_receipt_no || report.form_data?.receipt_no || report.report_no);
      if (receipt) parents.set(receipt,parents.has(receipt) ? null : report);
    }
    // v120.58: 성적서가 있는 접수 건도 분석 입력값을 읽되, 성적서에 이미 값이 있는 항목은 건너뛴다.
    const reported = new Set(reportRows.map(row => text(row.receipt) + '\u0000' + text(row.item)));
    const rows = [];
    let invalid = 0;
    for (const source of sources) {
      const rec = source?.measurement_data, lab = source?.analysis_data;
      if (!object(rec?.data) || !object(lab?.values) || source.hidden || rec.deleted || rec._deleted ||
          rec._dfSummary || rec.data._dfSummary || isRetired?.(source)) continue;
      const receipt = text(source.receipt_no), fields = rec.data.fields || {};
      const companyId = text(source.trend_resolved_company_id), facilityId = text(source.trend_resolved_facility_id);
      const measured = model.date(source.trend_source_date);
      if (!aliases.has(companyId) || !facilityId || !measured || !receipt || usedReceipts.has(receipt)) continue;
      const fill = source.trend_fill_only === true;
      if (!fill && !canUseSource(source,parents,isRetired)) continue;
      if (text(fields.receiptNo) && text(fields.receiptNo) !== receipt) {invalid++;continue;}
      const labId = text(lab.recordId), ids = [rec.id,rec._dfOriginalRecordId].map(text).filter(Boolean);
      if (labId && ids.length && !ids.some(id => labId === id || labId.startsWith(id + '__'))) {invalid++;continue;}
      usedReceipts.add(receipt);
      const facilityName = facilityNames.get(facilityId) || text(source.trend_resolved_facility_name) || '시설명 미기재';
      // This is the same public operation used by 성적서작성 → 분석값 적용.
      // It checks requested items, method ambiguity, units, saved digits and zero.
      let values;
      try { values = writer.additionalAnalysisRows({receipt_no:receipt, results:[]}, source); }
      catch { invalid++;continue; }
      values.forEach((result,index) => {
        const displayValue = text(result.result);
        if (!displayValue) return;
        const parts = model.itemParts(result);
        if (!parts.item) return;
        if (fill && reported.has(receipt + '\u0000' + parts.item)) return;
        rows.push({
          id:'analysis:' + JSON.stringify([companyId,receipt,facilityId,parts.item,parts.unit]),
          sourceOnly:true, reportId:null, reportNo:'', receipt, date:measured, sourceDate:measured, dateMismatch:false,
          reportStatus:'', statusLabel:'', facilityId, facilityName, item:parts.item, itemLabel:parts.itemLabel,
          unit:parts.unit, unitKey:parts.unit, ...oxygenBasis(model,source,parts.item),
          value:model.number(displayValue), displayValue, qualifier:model.qualifier(displayValue),
          limit:null, limitText:'', method:'', resultIndex:index, note:''
        });
      });
    }
    if (invalid) onWarning?.('접수 연결이나 저장 형식을 확인할 수 없는 분석자료 '+invalid+'건을 제외했습니다.');
    return rows.sort((a,b) => a.date.localeCompare(b.date) || a.receipt.localeCompare(b.receipt,'ko',{numeric:true}) || a.id.localeCompare(b.id));
  }
  global.DFMeasurementTrendAnalysis = Object.freeze({buildRows});
})(typeof window === 'undefined' ? globalThis : window);
