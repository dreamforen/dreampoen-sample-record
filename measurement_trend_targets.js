/* Shared inclusion overrides for the measurement trend board. */
(function (global) {
  'use strict';

  const TABLE = 'measurement_trend_targets';
  const COLUMNS = 'company_id,facility_key,included';
  const MIGRATION = '추이 대상 설정을 공유하려면 Supabase에서 Beta475_trend_targets.sql을 한 번 실행해주세요.';
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const keyOf = (company, facility) => company + ':' + facility;
  function onlineId(company) {
    const value = typeof company === 'string' ? company :
      company?.OnlineId || company?.online_id || company?.id || company?.Id;
    return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : '';
  }

  function create({client, isCurrent, canEdit}) {
    let records = new Map(), ready = false, warning = '', loading;
    const writes = new Map();

    function guard() {
      if (!isCurrent()) throw Error('로그인이 변경되었습니다. 성적서 추이를 다시 열어주세요.');
    }

    function includedCompany(company) {
      const id = onlineId(company);
      if (!isCurrent() || !id) return false;
      return records.get(keyOf(id, ''))?.included ?? !!global.DFMeasurementTrendStore.companyGroup(company);
    }

    function includedFacility(company, facility) {
      const id = onlineId(company);
      return !!(isCurrent() && id && facility && (records.get(keyOf(id, facility))?.included ?? true));
    }

    function addedCompanyIds() {
      if (!isCurrent()) return [];
      return [...records.values()].filter(row => !row.facility_key && row.included).map(row => row.company_id);
    }

    async function readAll() {
      const snapshot = new Map(), size = 250;
      for (let offset = 0; ; offset += size) {
        guard();
        const result = await client.from(TABLE).select(COLUMNS).order('company_id').order('facility_key')
          .range(offset, offset + size - 1);
        guard();
        if (result?.error) throw result.error;
        if (!Array.isArray(result?.data)) throw Error('추이 대상 목록 응답을 확인해주세요.');
        for (const row of result.data) {
          const id = onlineId(row?.company_id);
          if (!id || typeof row.facility_key !== 'string' || typeof row.included !== 'boolean') {
            throw Error('저장된 추이 대상 설정을 확인해주세요.');
          }
          snapshot.set(keyOf(id, row.facility_key), {...row, company_id:id});
        }
        if (result.data.length < size) break;
      }
      records = snapshot; ready = true; warning = '';
      return {available:true, warning};
    }

    function load() {
      guard();
      if (loading) return loading;
      const pending = [...new Set(writes.values())];
      loading = (async () => {
        await Promise.allSettled(pending);
        ready = false;
        try {
          return await readAll();
        } catch (error) {
          guard();
          if (['42P01','PGRST205'].includes(error?.code)) {
            records = new Map(); warning = MIGRATION;
            return {available:false, warning};
          }
          warning = '추이 대상 설정을 불러오지 못했습니다. 연결과 조회 권한을 확인한 뒤 다시 시도해주세요.';
          throw Error(warning);
        }
      })().finally(() => { loading = null; });
      return loading;
    }

    async function save(company, target, included) {
      guard();
      if (!canEdit()) throw Error('추이 대상을 변경하려면 성적서 수정 권한이 필요합니다.');
      if (!ready || loading) throw Error(warning || '추이 대상 목록을 불러온 뒤 다시 시도해주세요.');

      const id = onlineId(company), bulk = Array.isArray(target);
      const facilities = bulk ? [...new Set(target)] : [target];
      if (!id || typeof included !== 'boolean' || facilities.some(facility => typeof facility !== 'string'
          || facility.length > 1024 || facility === '*' || (bulk && !facility))) {
        throw Error('저장할 업체와 설비를 확인해주세요.');
      }
      if (facilities.some(facility => writes.has(keyOf(id, facility)))) {
        throw Error('이 항목을 저장하고 있습니다. 잠시 뒤 다시 시도해주세요.');
      }
      // Other employees may have changed records after this directory was loaded.
      // A whole-site command sets every supplied ID to the requested value.
      const rows = facilities.map(facility => ({company_id:id, facility_key:facility, included}));
      if (!rows.length) return included;

      const operation = (async () => {
        // Bulk upsert is one SQL statement. A minimal response avoids a return-row
        // cap making a successful update on a large site look incomplete.
        const query = client.from(TABLE).upsert(bulk ? rows : rows[0], {onConflict:'company_id,facility_key'});
        const result = await (bulk ? query : query.select(COLUMNS).single());
        guard();
        if (result?.error) {
          const code = result.error.code;
          if (['42P01','PGRST205'].includes(code)) throw Error(MIGRATION);
          if (code === '42501') throw Error('추이 대상 설정을 저장할 권한이 없습니다.');
          throw Error('추이 대상 설정을 저장하지 못했습니다. 다시 시도해주세요.');
        }
        if (!result || (typeof result.status==='number' && (result.status<200 || result.status>=300))) {
          throw Error('추이 대상 설정의 저장 결과를 확인하지 못했습니다. 다시 시도해주세요.');
        }
        if (!bulk) {
          const row = result.data;
          if (onlineId(row?.company_id) !== id || row.facility_key !== target || row.included !== included) {
            throw Error('추이 대상 설정의 저장 결과를 확인하지 못했습니다. 다시 시도해주세요.');
          }
        }
        for (const row of rows) records.set(keyOf(id,row.facility_key),row);
        return included;
      })();
      const keys = facilities.map(facility => keyOf(id,facility));
      keys.forEach(key => writes.set(key,operation));
      try { return await operation; } finally { keys.forEach(key => writes.delete(key)); }
    }

    return Object.freeze({
      load, includedCompany, includedFacility, addedCompanyIds,
      setCompany: (company, value) => save(company, '', value),
      setFacility: (company, facility, value) => {
        if (!facility) return Promise.reject(Error('저장할 설비를 선택해주세요.'));
        return save(company, facility, value);
      },
      setFacilities: (company, facilities, value) => {
        if (!Array.isArray(facilities)) return Promise.reject(Error('저장할 설비 목록을 확인해주세요.'));
        return save(company, facilities, value);
      },
      get ready() { return ready && isCurrent(); }
    });
  }

  const api = Object.freeze({create});
  global.DFMeasurementTrendTargets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
