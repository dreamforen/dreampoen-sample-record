/* 성적서 의뢰항목은 LAB 화면과 같은 접수자료에서 가져온다. */
(function (global) {
  'use strict';

  function fromSource(row) {
    const record = row && row.measurement_data;
    const data = record && record.data;
    if (!data) return [];
    return global.analysisRecordItems({data, fields: data.fields || {}});
  }

  function manualItems(form) {
    const items = new Set();
    for (const row of form.results || []) {
      if (!row || !String(row.result ?? '').trim()) continue;
      const name = String(row.item || row.name || '').trim()
        .replace(/\s*\(\s*(?:pp[mb](?:C)?|[%％]|(?:[mμµu]?g|㎎)\s*\/\s*[NS]?(?:m[³3]|㎥)|도)\s*\)\s*$/i, '').trim();
      if (name) items.add(name);
    }
    return Array.from(items);
  }

  function apply(form, source) {
    const names = source ? fromSource(source) : manualItems(form);
    const text = names.join(', ');
    if ((form.request.items ?? '') !== text) form.request.items = text;
    return text;
  }

  global.DFReportAnalysisItems = {fromSource, apply};
})(window);
