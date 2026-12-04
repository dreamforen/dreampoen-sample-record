/* Shared annotations on measurement results and chart scales. */
(function (global) {
  'use strict';
  const NOTES = 'measurement_trend_notes';
  const AXES = 'measurement_trend_axes';
  const NOTE_COLUMNS = 'report_id,result_key,note,revision';
  const AXIS_COLUMNS = 'item_name,unit_key,min_value,max_value,tick_step,revision';
  const MAX_TICKS = 100;
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  function normalizeAxis(input) {
    if (input === null) return null;
    const values = {};
    for (const key of ['min','max','step']) {
      const raw = input?.[key];
      if (!(typeof raw === 'number' || typeof raw === 'string' && decimal.test(raw.trim())) || !Number.isFinite(Number(raw))) {
        throw Error('세로축의 최솟값, 최댓값, 눈금 간격을 숫자로 입력해주세요.');
      }
      values[key] = Number(raw);
    }
    const span = values.max - values.min;
    if (!(span > 0) || !Number.isFinite(span)) throw Error('세로축 최댓값은 최솟값보다 커야 합니다.');
    // Permit decimal rounding at either boundary (e.g. 0.3 - 0.1).
    const intervals = span / values.step;
    if (values.step <= 0 || intervals < 1 - 1e-12 || intervals > MAX_TICKS + 1e-9 || values.min + values.step === values.min) {
      throw Error('눈금 간격은 양수이고 축 범위 안에 있어야 합니다. 눈금 구간은 최대 100개입니다.');
    }
    return values;
  }
  const axisKey = (item, unit) => JSON.stringify([item,unit]);
  const noteKey = (report, result) => JSON.stringify([report,result]);
  const axisData = record => record ? {min:record.min_value,max:record.max_value,step:record.tick_step} : null;
  function errorText(error) {
    if (['42P01','42703','PGRST204','PGRST205'].includes(error?.code)) return '비고·세로축 저장 테이블을 찾지 못했습니다. 관리자에게 Beta459 SQL 적용을 요청해주세요.';
    if (['42501','PGRST301','PGRST302','PGRST303'].includes(error?.code) || [401,403].includes(error?.status)) return '비고·세로축 데이터 접근 권한과 로그인을 확인해주세요.';
    return '비고·세로축 데이터를 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.';
  }
  function create({client,isCurrent,canEdit}) {
    let epoch = 0, ready = false;
    let notes = new Map(), axes = new Map(), targets = new WeakMap(), allowedAxes = new Set();
    const pending = new Set();
    function guard(token, write = false) {
      if (!isCurrent() || token !== epoch) throw Error('조회 화면이 변경되었습니다. 다시 조회해주세요.');
      if (write && (!ready || !canEdit())) throw Error('성적서 수정 권한과 비고·세로축 조회 상태를 확인해주세요.');
    }
    async function request(query, token) {
      guard(token);
      let response;
      try { response = await query; } catch (error) { throw Error(errorText(error)); }
      guard(token);
      if (!response || response.error) {
        const err = Error(errorText(response?.error));
        err.code = response?.error?.code;
        throw err;
      }
      return response.data;
    }
    async function pages(table, columns, first, second, ids, token) {
      const all = [], size = 200;
      for (let i = 0; i < ids.length; i += 30) {
        const batch = ids.slice(i, i + 30);
        for (let offset = 0; ; offset += size) {
          const part = await request(client.from(table).select(columns).in(first,batch)
            .order(first).order(second).range(offset,offset+size-1), token);
          if (!Array.isArray(part)) throw Error(errorText());
          all.push(...part);
          if (part.length < size) break;
        }
      }
      return all;
    }
    // Saved forms do not assign IDs to individual result lines. A single
    // item/unit remains identifiable when unrelated rows move in the editor.
    // With repeated item/unit pairs distinguish measurement basis and occurrence.
    async function load(rows) {
      const token = ++epoch;
      ready = false;
      const localTargets = new WeakMap(), counts = new Map();
      const reports = new Set(), items = new Set(), permitted = new Set();
      for (const row of rows) {
        items.add(row.item);
        permitted.add(axisKey(row.item,row.unitKey));
      }
      // Note records reference a real report. Source-only analysis rows still share axis settings.
      const ordered = rows.filter(row => !row.sourceOnly && row.reportId).sort((a,b) => a.reportId.localeCompare(b.reportId) || a.resultIndex - b.resultIndex);
      for (const row of ordered) {
        const parts = [row.item,row.unitKey,row.basis || 'reported',String(row.standardOxygen ?? '')];
        const base = noteKey(row.reportId,parts), occurrence = counts.get(base) || 0;
        counts.set(base,occurrence+1);
        const resultKey = JSON.stringify([...parts,occurrence]);
        localTargets.set(row,{report_id:row.reportId,result_key:resultKey});
        reports.add(row.reportId);
      }
      const [noteRows,axisRows] = await Promise.all([
        pages(NOTES,NOTE_COLUMNS,'report_id','result_key',[...reports],token),
        pages(AXES,AXIS_COLUMNS,'item_name','unit_key',[...items],token)
      ]);
      guard(token);
      const seenNotes = new Map(noteRows.map(r => [noteKey(r.report_id,r.result_key),r]));
      for (const row of rows) {
        const target = localTargets.get(row);
        if (!target) continue;
        row.note = seenNotes.get(noteKey(target.report_id,target.result_key))?.note || '';
      }
      const seenAxes = new Map();
      for (const rec of axisRows) {
        const key = axisKey(rec.item_name,rec.unit_key);
        if (permitted.has(key)) { normalizeAxis(axisData(rec)); seenAxes.set(key,rec); }
      }
      targets = localTargets; allowedAxes = permitted; notes = seenNotes; axes = seenAxes; ready = true;
    }
    const match = (query, identity) => Object.entries(identity).reduce((q,[key,value])=>q.eq(key,value),query);
    async function save(table, columns, identity, before, patch, token) {
      guard(token,true);
      if (!before && patch === null) return null;
      const busyKey = JSON.stringify([table,identity]);
      if (pending.has(busyKey)) throw Error('이미 저장 중입니다. 잠시 뒤 다시 시도해주세요.');
      pending.add(busyKey);
      const same = (actual) => patch === null ? !actual : !!actual && Object.keys(patch).every(key=>actual[key]===patch[key]);
      try {
        const db = client.from(table);
        let query;
        if (!before) query = db.insert({...identity,...patch});
        else query = match(patch===null?db.delete():db.update(patch),identity).eq('revision',before.revision);
        let changed, failure;
        try { changed = await request(query.select(columns).maybeSingle(),token); }
        catch (error) { failure = error; }
        guard(token,true);
        if (changed && !failure) return patch===null ? null : changed;
        if (failure?.code && failure.code!=='23505') throw failure;
        // Covers concurrent first inserts, updates and an acknowledged write
        // whose HTTP response was lost. Accept only the desired server value.
        const latest = await request(match(client.from(table).select(columns),identity).maybeSingle(),token);
        guard(token,true);
        if (same(latest)) return latest;
        if (failure && failure.code!=='23505' && latest?.revision===before?.revision) throw failure;
        throw Error('다른 사용자가 내용을 변경했습니다. 새로고침 후 확인하고 다시 저장해주세요.');
      } finally { pending.delete(busyKey); }
    }
    async function saveNote(row, text) {
      const token = epoch;
      guard(token,true);
      const target = targets.get(row);
      if (!target) throw Error('현재 조회한 측정값을 선택해주세요.');
      const note = String(text ?? '').trim();
      if (Array.from(note).length > 2000) throw Error('비고는 2,000자까지 입력할 수 있습니다.');
      const key = noteKey(target.report_id,target.result_key);
      const saved = await save(NOTES,NOTE_COLUMNS,target,notes.get(key),note ? {note} : null,token);
      guard(token,true);
      if (saved) notes.set(key,saved); else notes.delete(key);
      row.note = saved?.note || '';
      return row.note;
    }
    function axis(item, unit) { return ready && isCurrent() ? axisData(axes.get(axisKey(item,unit))) : null; }
    async function saveAxis(item, unit, input) {
      const token = epoch;
      guard(token,true);
      const key = axisKey(item,unit);
      if (!allowedAxes.has(key)) throw Error('현재 조회한 측정항목과 단위를 선택해주세요.');
      const normalized = normalizeAxis(input);
      const patch = normalized && {min_value:normalized.min,max_value:normalized.max,tick_step:normalized.step};
      const saved = await save(AXES,AXIS_COLUMNS,{item_name:item,unit_key:unit},axes.get(key),patch,token);
      guard(token,true);
      if (saved) axes.set(key,saved); else axes.delete(key);
      return axisData(saved);
    }
    function rowKey(row) {
      const target = ready && isCurrent() && targets.get(row);
      return target ? noteKey(target.report_id,target.result_key) : null;
    }
    return {load,axis,saveNote,saveAxis,noteKey:rowKey};
  }
  const api = Object.freeze({create,normalizeAxis});
  global.DFMeasurementTrendSettings = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
