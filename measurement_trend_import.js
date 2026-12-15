/* v120.58 · 성적서 추이 → 결과보고 → 과거 자료 불러오기
   업체에 보내던 "측정 결과보고" 엑셀의 '측정 결과' 표를 읽어, 추이의 직접 입력값(measurement_trend_entries · manual)으로 넣는다.
   파일은 브라우저 안에서만 읽고, [저장]을 누르기 전에는 아무것도 바꾸지 않는다. 성적서·분석서·시료채취기록은 건드리지 않는다. */
(function (window, document) {
  'use strict';
  const text = v => String(v ?? '').trim();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const flat = v => text(v).replace(/\s+/g, ' ');
  const squash = v => text(v).normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const model = () => window.DFMeasurementTrendModel;
  const compare = new Intl.Collator('ko', { numeric: true }).compare;
  const NEAR_DAYS = 3, BATCH = 100;
  let session = null;

  // ── 1. 엑셀 읽기 (화면과 무관한 순수 계산)
  function grid(XLSX, ws) {
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1'), rows = [];
    for (let r = 0; r <= range.e.r; r++) { const row = []; for (let c = 0; c <= range.e.c; c++) row.push(ws[XLSX.utils.encode_cell({ r, c })] || null); rows.push(row); }
    return rows;
  }
  const iso = (y, m, d) => model().date(y + '-' + m + '-' + d);
  function cellDate(XLSX, cell) {
    if (!cell) return '';
    if (cell.t === 'n' && cell.v > 20000 && cell.v < 80000) { const p = XLSX.SSF.parse_date_code(cell.v); return p ? iso(p.y, p.m, p.d) : ''; }
    if (cell.t === 'd' && cell.v instanceof Date) return iso(cell.v.getFullYear(), cell.v.getMonth() + 1, cell.v.getDate());
    return cell.t === 's' ? model().date(text(cell.v).replace(/\s/g, '')) : '';
  }
  function cellValue(cell) {
    if (!cell || cell.t === 'e' || cell.t === 'z' || cell.v == null) return '';
    if (cell.t === 'n') { const w = text(cell.w); return model().number(w) !== null ? w : String(cell.v); }
    const raw = flat(cell.v); return /^(?:[-–—]|#?n\/?a)$/i.test(raw) ? '' : raw;
  }
  function layout(g) {
    for (let r = 0; r < Math.min(g.length, 15); r++) for (let c = 0; c < g[r].length; c++) {
      if (!/^항목/.test(squash(g[r][c]?.v))) continue;
      const cols = { item: c, limit: -1, facility: -1, site: -1, company: -1, emission: -1 };
      for (let k = 0; k < c; k++) {
        const label = squash(g[r][k]?.v);
        if (/배출허용기준/.test(label)) cols.limit = k; else if (/방지시설/.test(label)) cols.facility = k; else if (/지점명|사업장/.test(label)) cols.site = k;
        else if (/상호|기관명|업체/.test(label)) cols.company = k; else if (/배출시설/.test(label)) cols.emission = k;
      }
      if (cols.facility >= 0) return { row: r, cols };
    }
    return null;
  }
  function parseSheet(XLSX, name, g, found) {
    const { row: head, cols } = found, width = Math.max(...g.map(r => r.length)), data = [], months = new Map();
    let month = '';
    for (let c = cols.item + 1; c < width; c++) {
      const cell = g[head][c], label = !cell ? '' : text(cell.t === 'n' ? cell.w ?? cell.v : cell.v);
      if (squash(label) === '추이선') continue;
      if (label) month = label;
      data.push(c); months.set(c, month);
    }
    const blocks = [], issues = [], fixes = [], at = (r, c) => XLSX.utils.encode_cell({ r, c });
    let company = '', site = '', facility = '', emission = '', current = null;
    for (let r = head + 1; r < g.length; r++) {
      const row = g[r], value = c => c >= 0 ? flat(row[c]?.v) : '', label = squash(row[cols.item]?.v);
      if (value(cols.company)) company = value(cols.company);
      if (value(cols.site)) site = value(cols.site);
      if (value(cols.facility)) { facility = value(cols.facility); emission = value(cols.emission); }
      if (!label) continue;
      if (label === '측정일자') {
        current = { site, facility: facility || '시설명 없음', emission, dates: new Map(), items: [] }; blocks.push(current);
        for (const c of data) {
          let date = cellDate(XLSX, row[c]); if (!date) continue;
          const header = months.get(c).match(/(\d{4})\D*(\d{1,2})?/), year = header?.[1], hm = Number(header?.[2] || 0), dm = Number(date.slice(5, 7));
          let original = '';
          if (year && year !== date.slice(0, 4)) {
            const fixed = model().date(year + date.slice(4));
            if (fixed && (!hm || hm === dm || hm * 10 === dm)) { original = date; date = fixed; fixes.push({ facility: current.facility, from: original, to: fixed, month: months.get(c), cell: at(r, c) }); }
            else issues.push(current.facility + ' · ' + at(r, c) + ' 칸의 날짜 ' + date + '가 머리글 ' + months.get(c) + '와 다릅니다. 엑셀 날짜 그대로 읽었습니다.');
          }
          current.dates.set(c, { date, original });
        }
        continue;
      }
      if (!current || /^(?:총채취시간|기타가동조건|비고|특이사항)/.test(label)) continue;
      const parts = model().itemParts({ item: flat(row[cols.item].v) }), limit = value(cols.limit), points = [];
      if (!parts.item) continue;
      for (const c of data) {
        const shown = cellValue(row[c]); if (!shown) continue;
        const when = current.dates.get(c);
        if (!when) { issues.push(current.facility + ' · ' + parts.itemLabel + ': ' + at(r, c) + ' 칸의 값 ' + shown + '은(는) 측정 일자가 없어 제외했습니다.'); continue; }
        if (!['numeric', 'not_detected', 'below_limit'].includes(model().qualifier(shown))) { issues.push(current.facility + ' · ' + parts.itemLabel + ': ' + at(r, c) + ' 칸의 "' + shown + '"은(는) 측정값으로 읽을 수 없어 제외했습니다.'); continue; }
        if (points.some(p => p.date === when.date)) { issues.push(current.facility + ' · ' + parts.itemLabel + ': ' + when.date + ' 값이 두 번 있어 ' + at(r, c) + ' 칸은 제외했습니다.'); continue; }
        points.push({ date: when.date, original: when.original, value: shown });
      }
      if (points.length) current.items.push({ label: parts.itemLabel, key: squash(parts.itemLabel) + '|' + parts.unit, unit: parts.unit, limitText: /^[-–—]?$/.test(limit) ? '' : limit, points });
    }
    return { sheet: name, company, blocks: blocks.filter(b => b.items.length), issues, fixes };
  }
  function parse(XLSX, workbook) {
    for (const name of workbook.SheetNames) {
      const g = grid(XLSX, workbook.Sheets[name]), found = layout(g);
      if (!found || !g.some(row => row.some(cell => squash(cell?.v) === '측정일자'))) continue;
      const parsed = parseSheet(XLSX, name, g, found);
      if (parsed.blocks.length) return parsed;
    }
    throw Error('"항목 (단위)"와 "측정 일자"가 있는 측정 결과 표를 찾지 못했습니다. 업체에 보내던 결과보고 엑셀인지 확인해 주세요.');
  }

  // ── 2. 웹의 시설·항목과 잇기
  const ITEM_GROUPS = [
    ['먼지', 'dust', 'tsp'], ['염화수소', 'hcl'], ['니켈', 'ni', '니켈화합물', '니켈및그화합물'],
    ['플루오린화합물', '불소화합물', '플루오린화물', '불소화물', '플루오린', '불소', 'f', 'hf'], ['황산화물', 'sox', 'so2'], ['질소산화물', 'nox'], ['일산화탄소', 'co'],
    ['크로뮴화합물', '크롬화합물', '크로뮴', '크롬', '크로뮴및그화합물', '크롬및그화합물', 'cr'], ['아연화합물', '아연', '아연및그화합물', 'zn'],
    ['총탄화수소', 'thc'], ['암모니아', 'nh3'], ['납화합물', '납', '납및그화합물', 'pb'], ['구리화합물', '구리', '구리및그화합물', 'cu'],
    ['카드뮴화합물', '카드뮴', '카드뮴및그화합물', 'cd'], ['비소화합물', '비소', '비소및그화합물', 'as'], ['수은화합물', '수은', '수은및그화합물', 'hg'],
    ['황화수소', 'h2s'], ['폼알데하이드', '포름알데히드', 'hcho'], ['벤젠', 'benzene'], ['시안화수소', 'hcn'], ['페놀화합물', '페놀', 'phenol'], ['브로민화합물', '브롬화합물', 'br']
  ];
  function itemGroup(name) {
    const whole = squash(name), outer = whole.replace(/\(.*?\)/g, ''), inner = [...whole.matchAll(/\(([^()]*)\)/g)].map(m => m[1]);
    const keys = [whole, outer, ...inner].filter(Boolean);
    return ITEM_GROUPS.find(group => keys.some(key => group.includes(key))) || null;
  }
  function suggestItem(label, webItems) {
    const exact = webItems.find(w => squash(w.name) === squash(label)); if (exact) return exact.name;
    const group = itemGroup(label); if (!group) return label;
    const matches = webItems.filter(w => itemGroup(w.name) === group).sort((a, b) => b.count - a.count);
    return matches[0]?.name || group[0];
  }
  function facilityTokens(name) {
    const s = squash(name).replace(/㎥|m³/g, 'm3');
    return { s, number: (s.match(/#(\d+)/) || s.match(/(\d+)호기?/) || [])[1] || '', capacity: (s.match(/(\d+(?:\.\d+)?)m3\/?분/) || [])[1] || '',
      kind: s.replace(/\(\d+차\)/g, '').replace(/\(.*?\)/g, '').replace(/#\d+|\d+호기?/g, '').replace(/[^가-힣a-z]/g, '') };
  }
  function facilityScore(a, b) {
    if (a.s && a.s === b.s) return 100;
    let score = 0;
    if (a.kind && b.kind) score += a.kind === b.kind ? 4 : b.kind.includes(a.kind) || a.kind.includes(b.kind) ? 3 : 0;
    if (a.capacity && a.capacity === b.capacity) score += 2;
    if (a.number && b.number) score += a.number === b.number ? 3 : -5;
    return score;
  }
  function suggestSite(site, sites) {
    if (sites.length === 1) return 0;
    const key = squash(site).replace(/주식회사|\(주\)/g, ''); if (!key) return -1;
    const hits = sites.map((s, i) => squash(s.name).includes(key) ? i : -1).filter(i => i >= 0);
    return hits.length === 1 ? hits[0] : -1;
  }
  function suggestFacility(block, sites) {
    const from = suggestSite(block.site, sites), wanted = facilityTokens(block.facility), scored = [];
    sites.forEach((site, si) => {
      if (from >= 0 && si !== from) return;
      for (const f of site.facilities) scored.push({ si, id: f.id, score: Math.max(facilityScore(wanted, facilityTokens(f.name)), f.emission ? facilityScore(wanted, facilityTokens(f.name + f.emission)) : 0) });
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0] && scored[0].score >= 4 && (!scored[1] || scored[1].score < scored[0].score) ? scored[0].si + '|' + scored[0].id : '';
  }
  const dayNumber = date => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000;
  function plan(s) {
    const out = { add: [], web: 0, differ: 0, dup: 0, off: 0, cells: new Map(), clash: [] };
    const used = new Map();
    s.parsed.blocks.forEach((block, bi) => {
      const link = s.links.get(bi), [si, id] = link ? [Number(link.split('|')[0]), link.slice(link.indexOf('|') + 1)] : [-1, ''];
      const site = s.sites[si], facility = site?.facilities.find(f => f.id === id);
      if (facility) { if (used.has(link)) out.clash.push(block.facility); used.set(link, bi); }
      block.items.forEach((item, ii) => {
        const target = text(s.items.get(item.key)) || item.label;
        const rows = facility ? site.rows.filter(r => text(r.facilityId) === id && r.item === target) : [];
        const unit = rows.find(r => r.unit === item.unit)?.unit ?? item.unit;
        for (const p of item.points) {
          const cell = { status: 'new', info: '' }, day = dayNumber(p.date);
          const web = rows.filter(r => !r.manual && Math.abs(dayNumber(r.date) - day) <= NEAR_DAYS).sort((a, b) => Math.abs(dayNumber(a.date) - day) - Math.abs(dayNumber(b.date) - day))[0];
          if (!facility) { cell.status = 'off'; out.off++; }
          else if (web) {
            const same = model().number(web.displayValue) === model().number(p.value) && model().number(p.value) !== null || text(web.displayValue) === p.value;
            cell.status = same ? 'web' : 'differ'; out.web++; if (!same) out.differ++;
            cell.info = '웹 ' + web.date + ' 값 ' + web.displayValue + (same ? ' (같음)' : ' · 엑셀 ' + p.value) + ' → 웹 값을 씁니다';
          } else if (rows.some(r => r.manual && r.date === p.date)) { cell.status = 'dup'; out.dup++; cell.info = '이미 넣은 값입니다'; }
          else out.add.push({ si, companyId: site.companyId, facilityId: id, facilityName: facility.name, item: target, unit, date: p.date, displayValue: p.value, limitText: item.limitText });
          out.cells.set(bi + ':' + ii + ':' + p.date, cell);
        }
      });
    });
    return out;
  }
  async function entryId(row) {
    const bytes = new Uint8Array(await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(['excel', row.companyId, row.facilityId, row.item, row.unit, row.date]))));
    const hex = Array.from(bytes.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  // ── 3. 화면
  const CSS = `
#mtImport{width:min(1120px,calc(100vw - 32px));max-width:none;max-height:calc(100vh - 32px);padding:0;border:0;border-radius:14px;background:#fff;color:#111c26;font:14px/1.5 "Pretendard","Malgun Gothic","Noto Sans KR",sans-serif;overflow:hidden}
#mtImport::backdrop{background:rgba(17,28,38,.45)}
#mtImport *{box-sizing:border-box}
#mtImport .mti-wrap{display:flex;flex-direction:column;max-height:calc(100vh - 32px)}
#mtImport .mti-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:22px 26px 16px;border-bottom:1px solid #e3e8ed}
#mtImport h2{margin:0;padding:0;border:0;background:none;font-size:20px;font-weight:800;letter-spacing:-.02em;color:#111c26}
#mtImport .mti-head p{margin:4px 0 0;color:#5f6b77;font-size:13px}
#mtImport .mti-x{flex:none;height:34px;padding:0 14px;border:1px solid #cfd6de;border-radius:6px;background:#fff;color:#111c26;font:inherit;font-weight:700;cursor:pointer}
#mtImport .mti-body{overflow:auto;padding:20px 26px 8px}
#mtImport .mti-drop{display:flex;flex-direction:column;align-items:center;gap:10px;padding:44px 20px;border:1.5px dashed #b9c3cd;border-radius:12px;color:#5f6b77;text-align:center;cursor:pointer}
#mtImport .mti-drop.over{border-color:#0c6b62;background:#f1f8f6}
#mtImport .mti-drop b{font-size:16px;color:#111c26}
#mtImport .mti-pick{height:38px;padding:0 18px;border:0;border-radius:8px;background:#111c26;color:#fff;font:inherit;font-weight:700;cursor:pointer}
#mtImport .mti-file{display:flex;align-items:center;gap:10px;margin:0 0 14px;color:#5f6b77;font-size:13px}
#mtImport .mti-file b{color:#111c26;font-size:14px}#mtImport .mti-file button{border:0;background:none;padding:0;color:#0c6b62;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline}
#mtImport .mti-facts{display:flex;flex-wrap:wrap;gap:8px 34px;margin:0 0 20px;padding:14px 18px;list-style:none;border-radius:10px;background:#f5f7f9;color:#5f6b77;font-size:12.5px}
#mtImport .mti-facts b{display:block;font-size:20px;font-weight:700;color:#111c26;font-variant-numeric:tabular-nums}#mtImport .mti-facts .go b{color:#0c6b62}#mtImport .mti-facts .warn b{color:#b86a00}
#mtImport h3{display:flex;align-items:baseline;gap:10px;margin:22px 0 8px;padding:0;border:0;background:none;font-size:15px;font-weight:700;color:#111c26}
#mtImport h3 span{font-size:12.5px;font-weight:400;color:#5f6b77}
#mtImport .mti-links{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:8px 28px}
#mtImport table{width:100%!important;min-width:0!important;margin:0!important;border:0!important;border-collapse:collapse!important;table-layout:auto!important;background:#fff!important;font-size:13px}
#mtImport th,#mtImport td{padding:7px 8px!important;border:0!important;border-bottom:1px solid #e9edf1!important;background:#fff!important;color:#111c26!important;text-align:left!important;vertical-align:middle!important;height:auto!important}
#mtImport thead th{border-bottom:1px solid #111c26!important;color:#5f6b77!important;font-size:12px!important;font-weight:600!important;white-space:nowrap}
#mtImport .mti-links td:first-child{word-break:keep-all}#mtImport .mti-links td small{display:block;color:#98a2ad;font-size:11.5px}
#mtImport select{width:100%;height:32px;min-width:0;padding:0 26px 0 8px;border:1px solid #cfd6de;border-radius:6px;background-color:#fff;color:#111c26;font:inherit;font-size:13px}
#mtImport select.none{border-color:#d9a441;background-color:#fffaf0}
#mtImport .mti-scroll{overflow-x:auto;border:1px solid #e3e8ed;border-radius:10px;margin-bottom:14px}
#mtImport .mti-grid th,#mtImport .mti-grid td{text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums;padding:6px 10px!important}
#mtImport .mti-grid th:first-child,#mtImport .mti-grid td:first-child{position:sticky;left:0;text-align:left!important;min-width:150px;border-right:1px solid #e9edf1!important;font-weight:600}
#mtImport .mti-grid td:first-child span{margin-left:6px;color:#98a2ad;font-weight:400;font-size:12px}
#mtImport .mti-grid thead th.fix{color:#b86a00!important}
#mtImport .mti-grid td.web,#mtImport .mti-grid td.dup,#mtImport .mti-grid td.off{color:#aab3bd!important}#mtImport .mti-grid td.differ{color:#b86a00!important;text-decoration:line-through}
#mtImport .mti-grid td.none{color:#d5dae0!important}
#mtImport .mti-cap{display:flex;align-items:baseline;gap:10px;margin:14px 0 6px;font-weight:700}#mtImport .mti-cap span{font-weight:400;color:#5f6b77;font-size:12.5px}
#mtImport .mti-legend{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0 0 4px;color:#5f6b77;font-size:12px}
#mtImport .mti-legend i{font-style:normal;font-weight:700;color:#111c26}#mtImport .mti-legend i.g{color:#aab3bd}#mtImport .mti-legend i.o{color:#b86a00}
#mtImport .mti-notes{margin:0 0 6px;padding:10px 14px 10px 30px;border-radius:8px;background:#fff6e3;color:#6b4a00;font-size:12.5px}
#mtImport .mti-foot{display:flex;align-items:center;gap:14px;padding:14px 26px;border-top:1px solid #e3e8ed;background:#fff}
#mtImport .mti-foot p{flex:1;margin:0;color:#5f6b77;font-size:12.5px}#mtImport .mti-foot p.err{color:#c2362c;font-weight:600}
#mtImport .mti-save{height:40px;padding:0 22px;border:0;border-radius:8px;background:#0c6b62;color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer}
#mtImport .mti-save:disabled{background:#c5ccd3;cursor:default}
#mtImport button:focus-visible,#mtImport select:focus-visible{outline:2px solid #0c6b62;outline-offset:2px}
@media (max-width:820px){#mtImport .mti-links{grid-template-columns:1fr}}`;
  function style() {
    if (document.getElementById('mtImportStyle')) return;
    const el = document.createElement('style'); el.id = 'mtImportStyle'; el.textContent = CSS; document.head.append(el);
  }
  const shortDate = date => date.slice(2).replace(/-/g, '.');
  const unitLabel = unit => text(unit).replace(/Sm3/g, 'Sm³').replace(/m3/g, 'm³');
  function close() { const s = session; session = null; if (s?.dialog?.open) s.dialog.close(); s?.dialog?.remove(); }
  function facilityOptions(s, value) {
    return '<option value="">불러오지 않음</option>' + s.sites.map((site, si) => {
      const options = site.facilities.map(f => '<option value="' + esc(si + '|' + f.id) + '"' + (value === si + '|' + f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('');
      return s.sites.length > 1 ? '<optgroup label="' + esc(site.name) + '">' + options + '</optgroup>' : options;
    }).join('');
  }
  function draw(s) {
    if (session !== s) return;
    let body, foot = '';
    if (!s.parsed) {
      body = '<label class="mti-drop" data-drop><b>결과보고 엑셀 파일을 여기에 놓아 주세요</b><span>' + esc(s.title) + '에 보내던 "측정 결과" 표가 있는 파일 (.xlsx)</span><span class="mti-pick">파일 고르기</span><input type="file" accept=".xlsx,.xlsm,.xls" hidden></label>';
      foot = '<p' + (s.error ? ' class="err"' : '') + '>' + esc(s.error || '파일은 이 컴퓨터 안에서만 읽습니다. [저장]을 누르기 전에는 아무것도 바뀌지 않습니다.') + '</p>';
    } else {
      const p = s.plan = plan(s), parsed = s.parsed, webItems = s.webItems;
      const facts = '<ul class="mti-facts"><li class="go"><b>' + p.add.length + '</b>새로 넣을 값</li><li><b>' + p.web + '</b>웹에 이미 있음 · 건너뜀</li><li><b>' + p.dup + '</b>이미 넣은 값</li>' +
        (p.off ? '<li class="warn"><b>' + p.off + '</b>시설 미연결</li>' : '') + (parsed.fixes.length ? '<li class="warn"><b>' + parsed.fixes.length + '</b>날짜 바로잡음</li>' : '') + '</ul>';
      const notes = [...parsed.fixes.map(f => f.facility + ': 엑셀 날짜 ' + f.from + ' → ' + f.to + ' (머리글이 ' + f.month + '이라 연도 오타로 보고 바로잡았습니다)'), ...parsed.issues,
        ...(p.differ ? ['웹 값과 엑셀 값이 다른 칸이 ' + p.differ + '개 있습니다. 아래 표에서 주황색 줄 그은 값이며, 웹 값을 그대로 씁니다.'] : []),
        ...(p.clash.length ? ['같은 웹 시설에 엑셀 시설 두 곳이 연결되어 있습니다: ' + p.clash.join(', ')] : [])];
      const itemKeys = new Map(); for (const b of parsed.blocks) for (const item of b.items) if (!itemKeys.has(item.key)) itemKeys.set(item.key, item);
      const links = '<div class="mti-links"><div><table><thead><tr><th>엑셀의 방지시설</th><th style="width:46%">웹의 시설</th></tr></thead><tbody>' + parsed.blocks.map((b, bi) => {
        const value = s.links.get(bi) || '';
        return '<tr><td>' + esc(b.facility) + (b.site ? '<small>' + esc(b.site) + '</small>' : '') + '</td><td><select data-link="' + bi + '"' + (value ? '' : ' class="none"') + ' aria-label="' + esc(b.facility) + ' 웹 시설">' + facilityOptions(s, value) + '</select></td></tr>';
      }).join('') + '</tbody></table></div><div><table><thead><tr><th>엑셀의 항목</th><th style="width:52%">웹의 항목 이름</th></tr></thead><tbody>' + [...itemKeys.values()].map(item => {
        const value = text(s.items.get(item.key)), names = [...new Set([...webItems.map(w => w.name), suggestItem(item.label, webItems), item.label, value])].filter(Boolean).sort(compare);
        return '<tr><td>' + esc(item.label) + '<small>' + esc(unitLabel(item.unit)) + '</small></td><td><select data-item="' + esc(item.key) + '" aria-label="' + esc(item.label) + ' 웹 항목">' + names.map(n => '<option' + (n === value ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></td></tr>';
      }).join('') + '</tbody></table></div></div>';
      const grids = parsed.blocks.map((b, bi) => {
        const dates = [...new Set(b.items.flatMap(i => i.points.map(pt => pt.date)))].sort(), fixed = new Set(b.items.flatMap(i => i.points.filter(pt => pt.original).map(pt => pt.date)));
        return '<div class="mti-cap">' + esc(b.facility) + '<span>' + esc([b.site, dates.length + '회 측정'].filter(Boolean).join(' · ')) + '</span></div><div class="mti-scroll"><table class="mti-grid"><thead><tr><th>항목</th>' +
          dates.map(d => '<th' + (fixed.has(d) ? ' class="fix" title="엑셀 날짜를 바로잡았습니다"' : '') + '>' + shortDate(d) + '</th>').join('') + '</tr></thead><tbody>' + b.items.map((item, ii) => {
            const byDate = new Map(item.points.map(pt => [pt.date, pt]));
            return '<tr><td>' + esc(text(s.items.get(item.key)) || item.label) + '<span>' + esc(unitLabel(item.unit)) + '</span></td>' + dates.map(d => {
              const pt = byDate.get(d), cell = pt && p.cells.get(bi + ':' + ii + ':' + d);
              return pt ? '<td class="' + cell.status + '"' + (cell.info ? ' title="' + esc(cell.info) + '"' : '') + '>' + esc(pt.value) + '</td>' : '<td class="none">·</td>';
            }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>';
      }).join('');
      body = '<div class="mti-file"><b>' + esc(s.fileName) + '</b><span>' + esc([parsed.company, '"' + parsed.sheet + '" 시트'].filter(Boolean).join(' · ')) + '</span><button type="button" data-reset>다른 파일</button></div>' + facts +
        (notes.length ? '<ul class="mti-notes">' + notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
        '<h3>연결 확인<span>엑셀의 이름을 웹의 어느 시설·항목으로 넣을지 정합니다. 자동으로 맞춘 결과이니 한 번 봐 주세요.</span></h3>' + links +
        '<h3>미리보기<span>저장하면 아래 값이 추이에 들어갑니다.</span></h3><p class="mti-legend"><span><i>검은 글씨</i> 새로 넣는 값</span><span><i class="g">회색</i> 건너뜀 (웹에 이미 있거나 이미 넣은 값)</span><span><i class="o">주황</i> 웹 값과 달라 웹 값을 쓰는 칸 · 바로잡은 날짜</span></p>' + grids;
      const blocked = p.clash.length ? '같은 웹 시설에 엑셀 시설 두 곳이 연결되어 있어 저장할 수 없습니다.' : '';
      foot = '<p' + (s.error || blocked ? ' class="err"' : '') + '>' + esc(s.error || blocked || s.progress || '성적서·분석서 값은 바뀌지 않습니다. 추이에만 과거 값으로 들어갑니다.') + '</p>' +
        '<button type="button" class="mti-save" data-save' + (p.add.length && !blocked && !s.saving ? '' : ' disabled') + '>' + (s.saving ? '저장 중…' : p.add.length ? p.add.length + '개 값 저장' : '넣을 값 없음') + '</button>';
    }
    const top = s.dialog.querySelector('.mti-body')?.scrollTop || 0;
    s.dialog.innerHTML = '<div class="mti-wrap"><div class="mti-head"><div><h2>과거 자료 불러오기</h2><p>' + esc(s.title) + ' · 업체에 보내던 결과보고 엑셀의 값을 추이에 넣습니다.</p></div><button type="button" class="mti-x" data-close>닫기</button></div><div class="mti-body">' + body + '</div><div class="mti-foot">' + foot + '</div></div>';
    const scroller = s.dialog.querySelector('.mti-body'); if (scroller) scroller.scrollTop = top;
  }
  function accept(s, parsed, fileName) {
    const counts = new Map(); for (const site of s.sites) for (const row of site.rows) counts.set(row.item, (counts.get(row.item) || 0) + 1);
    s.webItems = [...counts].map(([name, count]) => ({ name, count }));
    s.parsed = parsed; s.fileName = fileName; s.error = ''; s.progress = ''; s.links = new Map(); s.items = new Map();
    parsed.blocks.forEach((block, bi) => {
      s.links.set(bi, suggestFacility(block, s.sites));
      for (const item of block.items) if (!s.items.has(item.key)) s.items.set(item.key, suggestItem(item.label, s.webItems));
    });
  }
  async function read(s, file) {
    if (!file || session !== s) return;
    s.error = '';
    try {
      if (!window.XLSX?.read) throw Error('엑셀 읽기 기능을 불러오지 못했습니다. 새로고침(Ctrl+F5) 후 다시 해 주세요.');
      if (file.size > 20 * 1024 * 1024) throw Error('파일이 너무 큽니다. 결과보고 엑셀 파일인지 확인해 주세요.');
      const workbook = window.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellNF: true, cellText: true });
      if (session !== s) return;
      accept(s, parse(window.XLSX, workbook), file.name);
    } catch (error) { if (session !== s) return; s.parsed = null; s.error = text(error?.message) || '파일을 읽지 못했습니다.'; }
    draw(s);
  }
  async function save(s) {
    if (session !== s || s.saving || !s.plan?.add.length || s.plan.clash.length) return;
    const Entries = window.DFMeasurementTrendEntries, wanted = s.plan.add, alive = () => session === s && s.ctx.isCurrent();
    if (!window.confirm(s.title + ' 추이에 과거 측정값 ' + wanted.length + '개를 넣습니다.\n성적서·분석서 값은 바뀌지 않습니다. 계속할까요?')) return;
    s.saving = true; s.error = ''; let saved = 0;
    try {
      for (let si = 0; si < s.sites.length; si++) {
        const mine = wanted.filter(row => row.si === si); if (!mine.length) continue;
        const site = s.sites[si], entries = Entries.create({ client: s.ctx.client, isCurrent: alive, canEdit: () => alive() && !!s.ctx.canEdit?.() });
        s.progress = site.name + ' 저장 준비 중…'; draw(s);
        // 저장 직전에 서버의 직접 입력값을 다시 읽어, 그 사이 들어간 같은 값은 빼고 넣는다.
        const existing = new Set((await entries.load({ companyId: site.companyId, rows: [], from: '', to: '' })).map(r => [r.facilityId, r.item, r.date].join('\u0000')));
        const fresh = mine.filter(row => !existing.has([row.facilityId, row.item, row.date].join('\u0000')));
        for (let at = 0; at < fresh.length; at += BATCH) {
          const batch = await Promise.all(fresh.slice(at, at + BATCH).map(async row => ({ id: await entryId(row), date: row.date, facilityId: row.facilityId, facilityName: row.facilityName,
            item: row.item, unit: row.unit, displayValue: row.displayValue, receipt: '', limitText: row.limitText, standardOxygen: '', note: '' })));
          await entries.addManual(batch); saved += batch.length;
          s.progress = site.name + ' · ' + saved + ' / ' + wanted.length + '개 저장'; if (session === s) draw(s);
        }
      }
      if (session !== s) return;
      const done = s.onSaved; close(); done?.(saved);
    } catch (error) {
      if (session !== s) return;
      s.error = (saved ? saved + '개까지 저장했고, 그 뒤에서 멈췄습니다. 다시 [저장]을 누르면 남은 값만 이어서 넣습니다. · ' : '') + (text(error?.message) || '저장하지 못했습니다.');
      s.saving = false; s.progress = ''; s.onPartial?.(); draw(s);
    }
  }
  /* open({title, sites:[{name, companyId, facilities:[{id,name,emission}], rows}], client, isCurrent, canEdit, onSaved, onPartial}) */
  function open(ctx) {
    if (!window.DFMeasurementTrendEntries || !model()) { window.alert('과거 자료 불러오기 기능을 불러오지 못했습니다. 새로고침해주세요.'); return; }
    if (!ctx.canEdit?.()) { window.alert('성적서 수정 권한이 있는 계정만 과거 자료를 넣을 수 있습니다.'); return; }
    close(); style();
    const dialog = document.createElement('dialog'); dialog.id = 'mtImport'; dialog.setAttribute('aria-label', '과거 자료 불러오기'); document.body.append(dialog);
    const s = session = { ctx, dialog, title: ctx.title, sites: ctx.sites, onSaved: ctx.onSaved, onPartial: ctx.onPartial, parsed: null, plan: null, links: new Map(), items: new Map(), webItems: [], fileName: '', error: '', progress: '', saving: false };
    dialog.addEventListener('click', event => {
      const target = event.target;
      if (target.closest('[data-close]')) { if (!s.saving) close(); return; }
      if (target.closest('[data-reset]') && !s.saving) { s.parsed = null; s.error = ''; draw(s); return; }
      if (target.closest('[data-save]')) void save(s);
    });
    dialog.addEventListener('change', event => {
      const target = event.target;
      if (target.matches('input[type=file]')) return void read(s, target.files?.[0]);
      if (s.saving) return;
      if (target.matches('[data-link]')) { s.links.set(Number(target.dataset.link), target.value); s.error = ''; draw(s); }
      else if (target.matches('[data-item]')) { s.items.set(target.dataset.item, target.value); s.error = ''; draw(s); }
    });
    dialog.addEventListener('dragover', event => { if (!s.parsed) { event.preventDefault(); dialog.querySelector('[data-drop]')?.classList.add('over'); } });
    dialog.addEventListener('dragleave', () => dialog.querySelector('[data-drop]')?.classList.remove('over'));
    dialog.addEventListener('drop', event => { if (!s.parsed) { event.preventDefault(); void read(s, event.dataTransfer?.files?.[0]); } });
    dialog.addEventListener('cancel', event => { event.preventDefault(); if (!s.saving) close(); });
    draw(s); dialog.showModal();
  }
  window.DFMeasurementTrendImport = Object.freeze({ open, close, _test: { parse, plan, suggestItem, suggestFacility, itemGroup, entryId } });
})(window, document);
