/* v120.61 · 성적서 추이 (결과보고를 페이지에 바로 표시)
   한 업체(여러 사업장 포함)의 방지시설·항목별 측정값을 회차 순서로 한 장에 모아 보여 준다.
   값은 기존 추이 화면과 같은 경로(저장된 성적서 → 분석서 → 직접 입력·과거 자료)로 읽기만 한다.
   한 달에 여러 번 측정한 시설은 회차를 나눠서 보여 준다(같은 달 3일 이내 날짜는 한 회차). */
(function (window, document) {
  'use strict';
  const text = v => String(v ?? '').trim();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const compare = new Intl.Collator('ko', { numeric: true }).compare;
  const NEAR = 0.7, TABLE_COLUMNS = 8, ROUND_GAP = 3;
  let session = null;

  // ── 자료 정리 (화면과 무관한 순수 계산)
  const monthOf = date => text(date).slice(0, 7);
  const level = (value, limit) => value == null || !(limit > 0) ? '' : value > limit ? 'over' : value >= limit * NEAR ? 'near' : 'ok';
  function inPeriod(date, period) {
    if (period.mode === 'year') return text(date).slice(0, 4) === period.year;
    if (period.mode === 'month') return monthOf(date) === period.month;
    if (period.mode === 'range') return (!period.from || monthOf(date) >= period.from) && (!period.to || monthOf(date) <= period.to);
    return true;
  }
  // 같은 설비·항목·날짜에 값이 여러 개면: 추이에서 고친 값 > 산소보정 후 값 > 성적서 값 > 분석서 값 > 직접 입력(엑셀·수기)
  function rank(row) { return row.overrides ? 32 : (text(row.basis).startsWith('oxygen:after') ? 8 : 0) + (row.manual ? 0 : row.sourceOnly ? 2 : 4); }
  const dayNumber = date => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000;
  function build(sites, period) {
    const months = new Set(), out = [];
    for (const site of sites) {
      const facilities = new Map();
      for (const row of site.rows) {
        if (!row.date || !inPeriod(row.date, period)) continue;
        const id = text(row.facilityId) || text(row.facilityName);
        if (!facilities.has(id)) facilities.set(id, { id, name: text(row.facilityName) || '시설명 미기재', detail: site.facilityDetails.get(id) || '', items: new Map(), dates: new Map(), rows: [] });
        facilities.get(id).rows.push(row);
      }
      for (const facility of facilities.values()) {
        // 열 = "연-월#회차". 같은 달에 날짜가 3일 넘게 떨어져 있으면 다음 회차로 본다.
        const round = new Map(); let month = '', n = 0, prev = '';
        for (const date of [...new Set(facility.rows.map(r => r.date))].sort()) {
          if (monthOf(date) !== month) { month = monthOf(date); n = 1; } else if (dayNumber(date) - dayNumber(prev) > ROUND_GAP) n++;
          prev = date; round.set(date, month + '#' + n);
        }
        for (const row of facility.rows) {
          const column = round.get(row.date), key = text(row.item) + '|' + text(row.unit);
          if (!facility.items.has(key)) facility.items.set(key, { key, name: text(row.itemLabel || row.item), unit: text(row.unit), cells: new Map() });
          const item = facility.items.get(key), old = item.cells.get(column);
          if (!old || row.date > old.date || row.date === old.date && rank(row) > rank(old)) item.cells.set(column, row);
          months.add(column);
          if (!facility.dates.has(column) || row.date > facility.dates.get(column)) facility.dates.set(column, row.date);
        }
        delete facility.rows;
      }
      const list = [...facilities.values()].sort((a, b) => compare(a.name, b.name));
      for (const facility of list) {
        facility.items = [...facility.items.values()].sort((a, b) => compare(a.name, b.name));
        for (const item of facility.items) {
          const latest = [...item.cells.values()].sort((a, b) => b.date.localeCompare(a.date)).find(r => text(r.limitText));
          item.limit = latest && latest.limit > 0 ? latest.limit : null; item.limitText = latest ? text(latest.limitText) : '';
        }
      }
      if (list.length) out.push({ name: site.name, index: sites.indexOf(site), facilities: list });
    }
    const columns = [...months].sort();
    let latest = '', over = 0, near = 0; const items = new Set();
    for (const site of out) for (const facility of site.facilities) {
      for (const date of facility.dates.values()) if (date > latest) latest = date;
      for (const item of facility.items) {
        items.add(item.name);
        for (const row of item.cells.values()) { const l = level(row.value, item.limit); if (l === 'over') over++; else if (l === 'near') near++; }
      }
    }
    return { sites: out, columns, latest, over, near, itemNames: [...items].sort(compare), facilityCount: out.reduce((n, s) => n + s.facilities.length, 0) };
  }

  // ── 그림
  const shortMonth = month => month.slice(2, 7).replace('-', '.');
  const roundLabel = (column, columns) => shortMonth(column) + (columns.some(c => c !== column && c.slice(0, 7) === column.slice(0, 7)) ? ' ' + column.slice(8) + '차' : '');
  const koMonth = month => month.slice(0, 4) + '년 ' + Number(month.slice(5, 7)) + '월';
  const shortDate = date => text(date).slice(2).replace(/-/g, '.');
  const unitLabel = unit => text(unit).replace(/Sm3/g, 'Sm³').replace(/m3/g, 'm³');
  function spark(values, limit) {
    const w = 132, h = 34, points = values.map((v, i) => v == null ? null : [i, v]).filter(Boolean);
    if (!points.length) return '';
    const max = Math.max(limit > 0 ? limit : 0, ...points.map(p => p[1]), 1e-9) * 1.08, n = Math.max(1, values.length - 1);
    const x = i => values.length === 1 ? w / 2 : 6 + i * (w - 12) / n, y = v => h - 4 - (v / max) * (h - 8), last = points[points.length - 1];
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' +
      (limit > 0 ? '<line x1="4" x2="' + (w - 4) + '" y1="' + y(limit).toFixed(1) + '" y2="' + y(limit).toFixed(1) + '" class="lim"/>' : '') +
      '<path d="' + points.map((p, k) => (k ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('') + '" class="ln"/>' +
      points.filter(p => p === last || points.length <= 14 || ['near', 'over'].includes(level(p[1], limit))).map(p => '<circle cx="' + x(p[0]).toFixed(1) + '" cy="' + y(p[1]).toFixed(1) + '" r="' + (p === last ? 3 : 1.8) + '" class="dot ' + (p === last ? 'last ' : '') + level(p[1], limit) + '"/>').join('') + '</svg>';
  }
  function chart(site, facility, item, columns, big) {
    const w = big ? 470 : 300, h = big ? 214 : 164, L = 34, R = 24, T = 24, B = 26;
    const points = columns.map((m, i) => { const row = item.cells.get(m); return row && row.value != null ? [i, row.value, row] : null; }).filter(Boolean);
    if (!points.length) return '';
    const limit = item.limit, max = Math.max(limit > 0 ? limit : 0, ...points.map(p => p[1]), 1e-9) * 1.16, n = Math.max(1, columns.length - 1);
    const x = i => columns.length === 1 ? (L + w - R) / 2 : L + i * (w - L - R) / n, y = v => h - B - (v / max) * (h - T - B);
    const ticks = [0, max / 2.32, max / 1.16].map(t => Number(t.toPrecision(2))), last = points[points.length - 1];
    // 글자가 서로 겹치지 않는 점에만 적는다. 마지막 점과 가장 높은 점(값), 마지막 점과 첫 점(날짜)을 먼저 잡는다.
    const anchor = (p, edge) => x(p[0]) > w - R - edge ? 'end' : x(p[0]) < L + edge ? 'start' : 'middle';
    const span = (p, width, edge) => { const a = anchor(p, edge), at = x(p[0]); return a === 'end' ? [at - width, at] : a === 'start' ? [at, at + width] : [at - width / 2, at + width / 2]; };
    const place = (candidates, width, edge) => { const kept = [], taken = []; for (const p of candidates) { const [from, to] = span(p, width(p), edge); if (!kept.includes(p) && taken.every(([a, b]) => to + 4 < a || from - 4 > b)) { kept.push(p); taken.push([from, to]); } } return kept; };
    const top = points.reduce((a, p) => p[1] > a[1] ? p : a, points[0]);
    const valued = new Set(place([last, top, ...points], p => text(p[2].displayValue).length * 5.6, 12));
    const dated = place([last, points[0], ...points], () => 42, 16);
    const label = (p, k) => {
      const before = points[k - 1], after = points[k + 1], dip = (before || after) && (!before || before[1] > p[1]) && (!after || after[1] > p[1]);
      const below = dip && y(p[1]) + 13 < h - B - 1 || y(p[1]) - 7 < 9;
      return '<text x="' + x(p[0]).toFixed(1) + '" y="' + (y(p[1]) + (below ? 13 : -7)).toFixed(1) + '" class="val' + (p === last ? ' last' : '') + '" text-anchor="' + anchor(p, 12) + '">' + esc(p[2].displayValue) + '</text>';
    };
    return '<figure class="mtr-chart' + (big ? ' big' : '') + '"><figcaption><div><b>' + esc(site) + '</b><span>' + esc(facility.name) + '</span></div><em class="' + level(last[1], limit) + '"><i>최근 측정 ' + esc(shortDate(last[2].date)) + '</i>' + esc(last[2].displayValue || last[1]) + '<small>' + esc(unitLabel(item.unit)) + '</small></em></figcaption>' +
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(site + ' ' + facility.name + ' ' + item.name + ' 추이') + '">' +
      ticks.map(t => '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" class="grid"/><text x="' + (L - 6) + '" y="' + (y(t) + 3.5).toFixed(1) + '" class="ax" text-anchor="end">' + t + '</text>').join('') +
      (limit > 0 ? '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + y(limit).toFixed(1) + '" y2="' + y(limit).toFixed(1) + '" class="lim"/><text x="' + (w - 2) + '" y="' + (y(limit) - 5).toFixed(1) + '" class="limt" text-anchor="end">기준 ' + esc(item.limitText || limit) + '</text>' : '') +
      dated.map(p => '<text x="' + x(p[0]).toFixed(1) + '" y="' + (h - 8) + '" class="ax" text-anchor="' + anchor(p, 16) + '">' + esc(shortDate(p[2].date)) + '</text>').join('') +
      '<path d="' + points.map((p, k) => (k ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('') + '" class="ln"/>' +
      points.map(p => '<circle cx="' + x(p[0]).toFixed(1) + '" cy="' + y(p[1]).toFixed(1) + '" r="' + (p === last ? 4 : 2.6) + '" class="dot ' + (p === last ? 'last ' : '') + level(p[1], limit) + '"><title>' + esc(p[2].date + ' · ' + p[2].displayValue + ' ' + unitLabel(item.unit)) + '</title></circle>').join('') +
      points.map((p, k) => valued.has(p) ? label(p, k) : '').join('') + '</svg></figure>';
  }
  function tableHtml(site, columns, firstRound, all, edit) {
    const now = columns[columns.length - 1];
    return '<section class="mtr-site"><h2>' + esc(site.name) + '<span>방지시설 ' + site.facilities.length + '곳</span></h2><div class="mtr-scroll"><table><thead><tr><th class="fac">방지시설</th><th class="item">측정항목</th><th class="lim">허용기준</th>' +
      columns.map((m, i) => '<th class="r' + (m === now ? ' now' : '') + '">' + (firstRound + i) + '회차<span>' + roundLabel(m, all) + '</span></th>').join('') + '<th class="tr">추이</th></tr></thead><tbody>' +
      site.facilities.map(f => '<tr class="when"><th class="fac" rowspan="' + (f.items.length + 1) + '"><b>' + esc(f.name) + '</b>' + (f.detail ? '<span>' + esc(f.detail) + '</span>' : '') + '</th><td class="item">측정일</td><td></td>' +
        columns.map(m => '<td class="r' + (m === now ? ' now' : '') + '">' + (f.dates.has(m) ? '<b>' + shortDate(f.dates.get(m)) + '</b>' : '<i>–</i>') + '</td>').join('') + '<td></td></tr>' +
        f.items.map(item => '<tr><td class="item">' + esc(item.name) + '<span>' + esc(unitLabel(item.unit)) + '</span></td><td class="lim' + (edit ? ' e' : '') + '"' + (edit ? ' data-c="' + (edit.push({ kind: 'limit', si: site.index, facility: f, item }) - 1) + '" tabindex="0" role="button" title="눌러서 허용기준을 넣거나 고칩니다"' : '') + '>' + esc(item.limitText || '–') + '</td>' +
          columns.map(m => {
            const row = item.cells.get(m), l = row ? level(row.value, item.limit) : '', ratio = row && item.limit > 0 && row.value != null ? Math.min(100, Math.max(3, row.value / item.limit * 100)) : 0;
            const pick = edit ? ' data-c="' + (edit.push({ si: site.index, facility: f, item, column: m, row }) - 1) + '" tabindex="0" role="button"' : '';
            return '<td class="r v ' + l + (m === now ? ' now' : '') + (edit ? ' e' : '') + (edit && row?.manual ? ' m' : '') + '"' + pick + (row ? ' title="' + esc(row.overrides ? row.date + ' · 추이에서 고친 값 (원래 ' + row.overrides.displayValue + ')' : [row.date, row.receipt, row.basisLabel].filter(Boolean).join(' · ')) + '"' : '') + '>' + (row ? '<b>' + esc(row.displayValue || '–') + '</b>' + (ratio ? '<u><s style="width:' + ratio.toFixed(0) + '%"></s></u>' : '') : '<i>–</i>') + '</td>';
          }).join('') + '<td class="tr">' + spark(all.map(m => item.cells.get(m)?.value ?? null), item.limit) + '</td></tr>').join('')).join('') +
      '</tbody></table></div></section>';
  }
  function periodLabel(period, report) {
    if (period.mode === 'year') return period.year + '년';
    if (period.mode === 'month') return koMonth(period.month);
    if (period.mode === 'range' && period.from && period.to) return period.from === period.to ? koMonth(period.from) : koMonth(period.from) + ' ~ ' + koMonth(period.to);
    const c = report.columns; return c.length ? koMonth(c[0]) + ' ~ ' + koMonth(c[c.length - 1]) : '전체 기간';
  }
  /* opts.edit: 화면에서 칸을 누를 수 있게 칸 목록을 채울 배열 · opts.pick: 그래프로 볼 항목 이름('' = 전체) · opts.chips: 항목 선택 버튼 표시(화면 전용) */
  function reportHtml(title, period, report, issued, opts = {}) {
    if (!report.sites.length) return '<p class="mtr-empty">선택한 기간에 측정값이 없습니다.</p>';
    const all = report.columns, shown = all.slice(-TABLE_COLUMNS), firstRound = all.length - shown.length + 1;
    const pick = report.itemNames.includes(opts.pick) ? opts.pick : '';
    const sections = all.length > 1 ? report.itemNames.filter(name => !pick || name === pick).map(name => {
      const figures = report.sites.flatMap(site => site.facilities.flatMap(f => f.items.filter(i => i.name === name).map(item => chart(site.name, f, item, all, !!pick)))).filter(Boolean);
      const unit = report.sites.flatMap(s => s.facilities).flatMap(f => f.items).find(i => i.name === name)?.unit;
      return figures.length ? '<section class="mtr-charts"><h2>' + esc(name) + ' 추이<span>' + esc(unitLabel(unit)) + ' · 점선은 배출허용기준</span></h2><div class="mtr-grid' + (pick ? ' big' : '') + '">' + figures.join('') + '</div></section>' : '';
    }).join('') : '';
    const chips = opts.chips && all.length > 1 && report.itemNames.length > 1 ? '<div class="mtr-pick" role="group" aria-label="그래프로 볼 항목"><span>항목별 추이</span><button type="button" data-pick="" aria-pressed="' + !pick + '">전체 보기</button>' +
      report.itemNames.map(name => '<button type="button" data-pick="' + esc(name) + '" aria-pressed="' + (name === pick) + '">' + esc(name) + '</button>').join('') + '</div>' : '';
    return '<header class="mtr-head"><div><h1>' + esc(title) + '</h1><p>대기 측정 결과 · ' + esc(periodLabel(period, report)) + ' · ' + all.length + '회차</p></div><div class="mtr-by"><b>주식회사 드림포이엔</b>발행 ' + esc(issued) + '</div></header>' +
      '<ul class="mtr-facts"><li><b>' + report.sites.length + '</b>사업장</li><li><b>' + report.facilityCount + '</b>방지시설</li><li><b>' + report.itemNames.length + '</b>측정항목</li><li><b>' + esc(shortDate(report.latest) || '–') + '</b>최근 측정</li><li class="' + (report.over ? 'bad' : 'good') + '"><b>' + report.over + '건</b>기준 초과</li><li><b>' + report.near + '건</b>기준의 70% 이상</li></ul>' +
      '<div class="mtr-legend"><span><i class="ok"></i>기준 이내</span><span><i class="near"></i>기준의 70% 이상</span><span><i class="over"></i>기준 초과</span><span>값 아래 막대는 허용기준 대비 비율입니다. "–"는 측정하지 않은 회차입니다.' + (shown.length < all.length ? ' 표에는 최근 ' + shown.length + '회차만 표시하고, 그래프에는 전체 회차를 표시합니다.' : '') + '</span></div>' +
      (opts.edit ? '<p class="mtr-hint">값이나 허용기준 칸을 누르면 넣거나 고칠 수 있습니다. 점선 밑줄은 직접 넣거나 고친 값이고, 나머지는 성적서·분석서 값입니다.</p>' : '') +
      report.sites.map(site => tableHtml(site, shown, firstRound, all, opts.edit)).join('') + chips + sections +
      '<footer class="mtr-foot"><span>측정값은 성적서 기재값입니다.</span><span>주식회사 드림포이엔</span></footer>';
  }
  const CSS = `
.mtr-page{--ink:#111c26;--sub:#5f6b77;--faint:#98a2ad;--line:#e3e8ed;--data:#0c6b62;--near:#b86a00;--over:#c2362c;--now:#f1f8f6;background:#fff;color:var(--ink);font:14px/1.5 "Pretendard","Malgun Gothic","Noto Sans KR",sans-serif;padding:36px 40px 40px;-webkit-font-smoothing:antialiased}
.mtr-page *{box-sizing:border-box}
.mtr-head{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding-bottom:20px;border-bottom:2px solid var(--ink)}
.mtr-head h1{margin:0;font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:800;color:var(--ink)}
.mtr-head p{margin:6px 0 0;color:var(--sub);font-size:15px}
.mtr-by{text-align:right;color:var(--sub);font-size:13px;line-height:1.6;white-space:nowrap}.mtr-by b{display:block;color:var(--ink);font-size:14px}
.mtr-facts{display:flex;flex-wrap:wrap;gap:8px 36px;margin:18px 0 6px;padding:0;list-style:none;font-size:13px;color:var(--sub)}
.mtr-facts b{display:block;font-size:20px;color:var(--ink);font-weight:700;font-variant-numeric:tabular-nums}
.mtr-facts .good b{color:var(--data)}.mtr-facts .bad b{color:var(--over)}
.mtr-legend{display:flex;flex-wrap:wrap;gap:6px 18px;margin:12px 0 0;font-size:12px;color:var(--sub);align-items:center}
.mtr-legend i{display:inline-block;width:22px;height:4px;border-radius:2px;margin-right:6px;vertical-align:middle;background:var(--data)}.mtr-legend i.near{background:var(--near)}.mtr-legend i.over{background:var(--over)}
.mtr-site{margin-top:32px}.mtr-page h2{display:flex;align-items:baseline;gap:10px;margin:0 0 10px;font-size:18px;font-weight:700;letter-spacing:-.01em;color:var(--ink);background:none;border:0;padding:0}
.mtr-page h2 span{font-size:12.5px;color:var(--sub);font-weight:400}
.mtr-scroll{overflow-x:auto}
.mtr-page table{width:100%;min-width:0;margin:0;border:0;border-collapse:collapse;font-size:13px;table-layout:fixed;background:#fff}
.mtr-page thead th{padding:8px 10px;border:0;border-bottom:1px solid var(--ink);background:#fff;font-size:12px;font-weight:600;color:var(--sub);text-align:right;line-height:1.35}
.mtr-page thead th span{display:block;font-weight:400;color:var(--faint);font-size:11px}
.mtr-page thead th.r{padding-left:2px;white-space:nowrap}
.mtr-page thead th.fac,.mtr-page thead th.item{text-align:left}.mtr-page thead th.tr{text-align:center}
.mtr-page th.fac{width:210px}.mtr-page th.item,.mtr-page td.item{width:150px}.mtr-page th.lim,.mtr-page td.lim{width:72px}.mtr-page th.tr,.mtr-page td.tr{width:150px}
.mtr-page tbody th.fac{padding:12px 14px 12px 0;border:0;border-bottom:1px solid var(--line);background:#fff;text-align:left;vertical-align:top;font-weight:400}
.mtr-page tbody th.fac b{display:block;font-size:13.5px;font-weight:700;line-height:1.4;word-break:keep-all;color:var(--ink)}.mtr-page tbody th.fac span{display:block;margin-top:4px;color:var(--sub);font-size:12px}
.mtr-page td{padding:7px 10px;border:0;border-bottom:1px solid var(--line);background:#fff;text-align:right;vertical-align:middle;font-variant-numeric:tabular-nums;color:var(--ink)}
.mtr-page td.item{text-align:left;font-weight:600}.mtr-page td.item span{margin-left:6px;color:var(--faint);font-weight:400;font-size:12px}
.mtr-page td.lim{color:var(--sub)}.mtr-page td.tr{text-align:center;padding:2px 8px}
.mtr-page tr.when td{padding-top:11px;color:var(--sub);font-size:12px;border-bottom-color:#eef1f4}.mtr-page tr.when td.item{font-weight:400;color:var(--faint)}
.mtr-page tr.when td b{color:var(--ink);font-weight:600;font-size:12.5px}
.mtr-page td.now,.mtr-page thead th.now{background:var(--now)}.mtr-page thead th.now{color:var(--data)}
.mtr-page td i{color:#c3cad2;font-style:normal}
.mtr-page td.v b{font-weight:600;font-size:14px}
.mtr-page td.v u{display:block;height:3px;margin-top:4px;background:#edf0f3;border-radius:2px;text-decoration:none;overflow:hidden}.mtr-page td.v s{display:block;height:100%;background:var(--data);border-radius:2px;text-decoration:none}
.mtr-page td.v.near b{color:var(--near)}.mtr-page td.v.near s{background:var(--near)}.mtr-page td.v.over b{color:var(--over)}.mtr-page td.v.over s{background:var(--over)}
.mtr-page svg .ln{fill:none;stroke:var(--data);stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}.mtr-page svg .lim{stroke:#9aa5b0;stroke-width:1;stroke-dasharray:3 3}
.mtr-page svg .dot{fill:#fff;stroke:var(--data);stroke-width:1.6}.mtr-page svg .dot.last{fill:var(--data)}.mtr-page svg .dot.near{stroke:var(--near)}.mtr-page svg .dot.near.last{fill:var(--near)}.mtr-page svg .dot.over{stroke:var(--over)}.mtr-page svg .dot.over.last{fill:var(--over)}
.mtr-charts{margin-top:38px}.mtr-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 22px}
.mtr-chart{margin:0;padding:14px 14px 6px;border:1px solid var(--line);border-radius:10px;break-inside:avoid}
.mtr-chart figcaption{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.mtr-chart figcaption div{min-width:0}
.mtr-chart figcaption b{display:block;font-size:13px}.mtr-chart figcaption span{display:block;color:var(--sub);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mtr-chart figcaption em{font-style:normal;font-weight:700;font-size:18px;line-height:1.2;white-space:nowrap;font-variant-numeric:tabular-nums}.mtr-chart figcaption em small{margin-left:3px;font-size:11px;font-weight:400;color:var(--sub)}
.mtr-chart figcaption em{text-align:right}.mtr-chart figcaption em i{display:block;margin-bottom:1px;font-style:normal;font-weight:400;font-size:11px;color:var(--sub)}
.mtr-page svg .val{font-size:9.5px;font-weight:600;fill:var(--ink);paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}.mtr-page svg .val.last{font-weight:800}
.mtr-chart figcaption em.near{color:var(--near)}.mtr-chart figcaption em.over{color:var(--over)}
.mtr-chart svg{display:block;width:100%;height:auto;margin-top:4px}.mtr-page svg .grid{stroke:#eef1f4}.mtr-page svg .ax{font-size:9.5px;fill:#98a2ad}.mtr-page svg .limt{font-size:9.5px;fill:#7d8792}
.mtr-foot{margin-top:32px;padding-top:14px;border-top:1px solid var(--line);color:var(--faint);font-size:12px;display:flex;justify-content:space-between}
.mtr-empty{margin:0;padding:60px 0;text-align:center;color:var(--sub)}
.mtr-grid.big{grid-template-columns:repeat(2,minmax(0,1fr))}
.mtr-pick{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:40px 0 -18px;padding-top:22px;border-top:2px solid var(--ink)}
.mtr-pick span{margin-right:10px;font-size:18px;font-weight:700;color:var(--ink)}
.mtr-pick button{height:32px;padding:0 14px;border:1px solid #cfd6de;border-radius:16px;background:#fff;color:var(--sub);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.mtr-pick button[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:#fff}
.mtr-pick button:focus-visible{outline:2px solid var(--data);outline-offset:2px}
.mtr-hint{margin:10px 0 0;color:var(--faint);font-size:12px}
.mtr-page td.lim.e:hover{color:var(--ink)}
.mtr-page td.e{cursor:pointer}.mtr-page td.e:hover,.mtr-page td.e:focus-visible{outline:1.5px solid var(--data);outline-offset:-2px;border-radius:4px}
.mtr-page td.v.m b{border-bottom:1px dotted #98a2ad;padding-bottom:1px}
@media (max-width:900px){.mtr-page{padding:22px 16px}.mtr-grid,.mtr-grid.big{grid-template-columns:1fr}.mtr-page table{min-width:860px}}
@media print{.mtr-page{padding:0}.mtr-site,.mtr-charts{break-inside:auto}.mtr-page tr{break-inside:avoid}}`;
  const SHELL = `
#mtReport{width:min(1240px,calc(100vw - 24px));max-width:none;height:calc(100vh - 24px);max-height:none;padding:0;border:0;border-radius:12px;background:#eceff2;overflow:hidden}
#mtReport::backdrop{background:rgba(17,28,38,.5)}
#mtReport .mtr-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px;background:#fff;border-bottom:1px solid #e3e8ed;font:13px/1.4 "Malgun Gothic","Noto Sans KR",sans-serif;color:#111c26}
#mtReport .mtr-bar label{display:flex;align-items:center;gap:6px;color:#5f6b77;font-size:12.5px}
#mtReport .mtr-bar select{height:34px;min-width:0;padding:0 28px 0 10px;border:1px solid #cfd6de;border-radius:6px;background-color:#fff;font:inherit;color:#111c26}
#mtReport .mtr-bar select[data-from],#mtReport .mtr-bar select[data-to]{width:126px}
#mtReport .mtr-seg{display:inline-flex;border:1px solid #cfd6de;border-radius:6px;overflow:hidden}
#mtReport .mtr-seg button{height:32px;padding:0 14px;border:0;border-right:1px solid #cfd6de;border-radius:0;background:#fff;color:#5f6b77;font:inherit;font-weight:600;cursor:pointer}
#mtReport .mtr-seg button:last-child{border-right:0}#mtReport .mtr-seg button[aria-pressed="true"]{background:#111c26;color:#fff}
#mtReport .mtr-bar .sp{flex:1}
#mtReport .mtr-bar .act{height:34px;padding:0 14px;border:1px solid #cfd6de;border-radius:6px;background:#fff;color:#111c26;font:inherit;font-weight:700;cursor:pointer}
#mtReport .mtr-bar .act.primary{background:#0c6b62;border-color:#0c6b62;color:#fff}#mtReport .mtr-bar .act:disabled{opacity:.5;cursor:default}
#mtReport .mtr-bar button:focus-visible,#mtReport .mtr-bar select:focus-visible{outline:2px solid #0c6b62;outline-offset:2px}
#mtReport .mtr-body{height:calc(100% - 59px);overflow:auto;padding:16px}
#mtReport .mtr-sheet{max-width:1180px;margin:0 auto;border-radius:12px;overflow:hidden;background:#fff}
#mtReport .mtr-note{margin:0 auto 12px;max-width:1180px;padding:10px 14px;border-radius:8px;background:#fff6e3;color:#6b4a00;font:13px/1.5 "Malgun Gothic",sans-serif}
#mtReport .mtr-note.ok{background:#e9f5f2;color:#0a5a52}
#mtReport .mtr-retry{margin-left:8px;border:0;background:none;padding:0;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
#mtReport.inline{width:auto;height:auto;border-radius:0;background:transparent;overflow:visible}
#mtReport.inline .mtr-bar{border:1px solid #e3e8ed;border-radius:12px;padding:12px 18px}
#mtReport.inline .mtr-name{margin-right:8px;font-size:18px;font-weight:800;letter-spacing:-.02em;color:#111c26}
#mtReport.inline .mtr-body{height:auto;overflow:visible;padding:14px 0 0}
#mtReport.inline .mtr-sheet,#mtReport.inline .mtr-note{max-width:none}
#mtReport.inline .mtr-sheet{border:1px solid #e3e8ed}
#mtCell{width:min(440px,calc(100vw - 32px));padding:0;border:0;border-radius:14px;background:#fff;color:#111c26;font:14px/1.5 "Pretendard","Malgun Gothic","Noto Sans KR",sans-serif}
#mtCell::backdrop{background:rgba(17,28,38,.4)}
#mtCell *{box-sizing:border-box}
#mtCell form{margin:0;padding:22px 24px 18px}
#mtCell h3{margin:0 0 16px;padding:0;border:0;background:none;font-size:17px;font-weight:800;letter-spacing:-.01em;color:#111c26;word-break:keep-all}
#mtCell h3 small{display:block;margin-top:3px;font-size:13px;font-weight:400;color:#5f6b77}
#mtCell label{display:block;margin:0 0 12px;font-size:12.5px;font-weight:600;color:#5f6b77}
#mtCell label span{display:block;margin-bottom:5px}#mtCell label em{margin-left:6px;font-style:normal;font-weight:400;color:#98a2ad}
#mtCell input,#mtCell select{width:100%;height:38px;min-width:0;margin:0;padding:0 10px;border:1px solid #cfd6de;border-radius:8px;background-color:#fff;color:#111c26;font:inherit;font-size:14px}
#mtCell input:disabled{background:#f5f7f9;color:#5f6b77}
#mtCell .two{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}
#mtCell dl{display:grid;grid-template-columns:auto 1fr;gap:6px 18px;margin:0 0 14px;font-size:14px}#mtCell dt{color:#5f6b77}#mtCell dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
#mtCell .info{margin:0 0 4px;padding:10px 12px;border-radius:8px;background:#f5f7f9;color:#5f6b77;font-size:13px}
#mtCell .err{margin:0 0 4px;padding:10px 12px;border-radius:8px;background:#fdeceb;color:#a52a22;font-size:13px}
#mtCell .btns{display:flex;align-items:center;gap:8px;margin-top:14px}#mtCell .btns span{flex:1}
#mtCell button{height:38px;padding:0 16px;border:1px solid #cfd6de;border-radius:8px;background:#fff;color:#111c26;font:inherit;font-weight:700;cursor:pointer}
#mtCell button.ok{background:#0c6b62;border-color:#0c6b62;color:#fff}#mtCell button.del{border-color:#e6b8b4;color:#c2362c}
#mtCell button:disabled{opacity:.5;cursor:default}
#mtCell button:focus-visible,#mtCell input:focus-visible,#mtCell select:focus-visible{outline:2px solid #0c6b62;outline-offset:2px}
#mtReportOpen{margin-left:0}`;
  function style() {
    if (document.getElementById('mtReportStyle')) return;
    const s = document.createElement('style'); s.id = 'mtReportStyle'; s.textContent = CSS + SHELL; document.head.append(s);
  }

  // ── 자료 읽기: 사업장 하나씩, 기존 추이 화면과 같은 순서로
  async function loadSite(s, site) {
    const Store = window.DFMeasurementTrendStore, Model = window.DFMeasurementTrendModel, alive = () => session === s && s.ctx.isCurrent();
    const store = Store.create({ client: s.ctx.client, userId: s.ctx.owner, isCurrent: alive, can: s.ctx.can, isIncluded: row => s.ctx.targets.includedCompany(row) });
    const loaded = await store.load({ company: site.company, from: '', to: '', includeSaved: true });
    const companyId = loaded.companyIdAliases[0], facilities = loaded.facilities || site.company.Facilities || [];
    const scope = { companyIdAliases: loaded.companyIdAliases, facilities, includeSaved: true, isRetired: row => !!window.DF_RECEIPT_RETIREMENT?.isRetired(row) };
    const warnings = [loaded.warning];
    let rows = Model.buildRows(loaded.reports, scope).rows, entries = null;
    try { rows = rows.concat(window.DFMeasurementTrendAnalysis.buildRows(loaded.sources || [], { ...scope, model: Model, reports: loaded.reports, reportRows: rows, onWarning: m => warnings.push(m) })); } catch (e) { warnings.push(text(e.message)); }
    try {
      // 직접 넣은 값(엑셀·수기)을 읽는다. 고치기·지우기에 같은 연결을 다시 쓴다.
      entries = window.DFMeasurementTrendEntries.create({ client: s.ctx.client, isCurrent: alive, canEdit: () => alive() && !!s.ctx.canEdit?.() });
      rows = rows.concat(await entries.load({ companyId, rows, from: '', to: '' }));
    } catch (e) { entries = null; warnings.push('직접 입력한 과거 측정값은 불러오지 못했습니다.'); }
    // 성적서·분석서 값을 추이에서 고친 값: 같은 시설·항목·단위·날짜의 직접 입력값 가운데 접수번호가 적힌 것. 이 값이 우선한다.
    const origin = new Map(), spot = r => [r.facilityId, r.item, r.unit, r.date].join('\u0000');
    for (const r of rows) if (!r.manual && (!origin.has(spot(r)) || rank(r) > rank(origin.get(spot(r))))) origin.set(spot(r), r);
    for (const r of rows) if (r.manual && text(r.receipt) && origin.has(spot(r))) r.overrides = origin.get(spot(r));
    const details = new Map(), list = [];
    for (const f of facilities) {
      const id = text(f.OnlineId || f.id || f.Id || f.legacy_id); if (!id) continue;
      const emission = text(f.EmissionFacility), name = text(f.FacilityName || f.PreventionFacility);
      details.set(id, emission && emission !== name ? emission : '');
      if (name && s.ctx.targets.includedFacility(companyId, id)) list.push({ id, name, emission: emission !== name ? emission : '' });
    }
    return { name: site.name, companyId, facilities: list, entries, rows: rows.filter(r => s.ctx.targets.includedFacility(companyId, r.facilityId)), facilityDetails: details, warning: warnings.filter(Boolean).join(' ') };
  }
  function groups(ctx) {
    const Store = window.DFMeasurementTrendStore, map = new Map();
    for (const site of ctx.sites || []) {
      if (!site?.company || site.company.ContractOnly || !ctx.targets.includedCompany(site.company)) continue;
      const group = text(site.group || Store.companyGroup(site.company)), key = group ? 'g:' + group : 's:' + text(site.company.OnlineId);
      if (!map.has(key)) map.set(key, { key, label: group || site.label || site.name, sites: [] });
      map.get(key).sites.push(site);
    }
    return [...map.values()].sort((a, b) => compare(a.label, b.label));
  }

  // ── 화면
  function close() {
    const s = session; session = null; closeCell(); window.DFMeasurementTrendImport?.close();
    if (!s) return; clearTimeout(s.resync);
    if (s.inline) s.dialog.remove(); else { if (s.dialog.open) s.dialog.close(); s.dialog.remove(); }
  }
  function period(s) { return { mode: s.mode, year: s.year, month: s.month, from: s.from, to: s.to }; }
  function title(s) { const g = s.groups.find(x => x.key === s.key); return g ? (g.sites.length > 1 || /^g:/.test(g.key) ? g.label : g.sites[0].name) : ''; }
  function issued() { const d = new Date(); return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; }
  const editable = s => !!s.ctx.canEdit?.() && !!window.DFMeasurementTrendEntries;
  function draw(s) {
    if (session !== s) return;
    const data = s.data.get(s.key), years = new Set(), months = new Set(), edit = editable(s);
    for (const site of data?.sites || []) for (const row of site.rows) if (row.date) { years.add(row.date.slice(0, 4)); months.add(monthOf(row.date)); }
    const yearList = [...years].sort().reverse(), monthList = [...months].sort().reverse();
    if (!yearList.includes(s.year)) s.year = yearList[0] || ''; if (!monthList.includes(s.month)) s.month = monthList[0] || '';
    if (!monthList.includes(s.from)) s.from = monthList[monthList.length - 1] || ''; if (!monthList.includes(s.to)) s.to = monthList[0] || '';
    if (s.from > s.to) [s.from, s.to] = [s.to, s.from];
    const monthOptions = chosen => [...monthList].reverse().map(m => '<option value="' + m + '"' + (m === chosen ? ' selected' : '') + '>' + koMonth(m) + '</option>').join('');
    const seg = (mode, label) => '<button type="button" data-mode="' + mode + '" aria-pressed="' + (s.mode === mode) + '">' + label + '</button>';
    let body; s.cells = [];
    if (!s.groups.length) body = '<p class="mtr-note">추이 대상에 등록된 업체가 없습니다.' + (s.ctx.onManage && edit ? ' [추이 대상 관리]에서 업체를 추가해 주세요.' : '') + '</p>';
    else if (s.error) body = '<p class="mtr-note">' + esc(s.error) + ' <button type="button" class="mtr-retry" data-retry>다시 불러오기</button></p>';
    else if (!data) body = '<p class="mtr-note">' + esc(s.progress || '자료를 불러오는 중입니다.') + '</p>';
    else {
      s.report = build(data.sites, period(s));
      body = (s.flash ? '<p class="mtr-note ok">' + esc(s.flash) + '</p>' : '') + (data.warning ? '<p class="mtr-note">' + esc(data.warning) + '</p>' : '') +
        '<div class="mtr-sheet"><div class="mtr-page">' + reportHtml(title(s), period(s), s.report, issued(), { edit: edit ? s.cells : null, pick: s.pick, chips: true }) + '</div></div>';
    }
    const ready = !!data && !s.error, act = (name, label, on) => '<button type="button" class="act" data-' + name + (on ? '' : ' disabled') + '>' + label + '</button>';
    const top = s.dialog.querySelector('.mtr-body')?.scrollTop || 0;
    s.dialog.innerHTML = '<div class="mtr-bar">' + (s.inline ? '<strong class="mtr-name">성적서 추이</strong>' : '') +
      '<label>업체<select data-key>' + s.groups.map(g => '<option value="' + esc(g.key) + '"' + (g.key === s.key ? ' selected' : '') + '>' + esc(g.label + (g.sites.length > 1 ? ' (사업장 ' + g.sites.length + '곳)' : '')) + '</option>').join('') + '</select></label>' +
      '<span class="mtr-seg" role="group" aria-label="조회 기간">' + seg('all', '전체') + seg('year', '연도별') + seg('month', '월별') + seg('range', '기간 지정') + '</span>' +
      (s.mode === 'range' ? '<label>기간<select data-from aria-label="시작 월">' + monthOptions(s.from) + '</select></label><label>~<select data-to aria-label="끝 월">' + monthOptions(s.to) + '</select></label>' : '') +
      (s.mode === 'year' ? '<label>연도<select data-year>' + yearList.map(y => '<option' + (y === s.year ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></label>' : '') +
      (s.mode === 'month' ? '<label>월<select data-month>' + monthList.map(m => '<option value="' + m + '"' + (m === s.month ? ' selected' : '') + '>' + koMonth(m) + '</option>').join('') + '</select></label>' : '') +
      '<span class="sp"></span>' + (edit ? act('add', '값 추가', ready) + (window.DFMeasurementTrendImport ? act('import', '과거 자료 불러오기', ready) : '') + (s.ctx.onManage ? act('manage', '추이 대상 관리', true) : '') : '') +
      '<button type="button" class="act primary" data-print' + (ready && s.report?.sites.length ? '' : ' disabled') + '>인쇄 · PDF 저장</button>' + (s.inline ? '' : '<button type="button" class="act" data-close>닫기</button>') + '</div><div class="mtr-body">' + body + '</div>';
    const scroller = s.dialog.querySelector('.mtr-body'); if (scroller && top) scroller.scrollTop = top;
  }
  async function ensure(s) {
    if (s.data.has(s.key) || s.loading === s.key) return;
    const group = s.groups.find(g => g.key === s.key); if (!group) return;
    s.loading = s.key; s.error = ''; const sites = [], warnings = [];
    try {
      for (let i = 0; i < group.sites.length; i++) {
        s.progress = group.label + ' 자료를 불러오는 중입니다. (' + (i + 1) + ' / ' + group.sites.length + ')'; draw(s);
        const one = await loadSite(s, group.sites[i]); if (session !== s) return;
        sites.push(one); if (one.warning) warnings.push(one.name + ': ' + one.warning);
      }
      s.data.set(group.key, { sites, warning: warnings.join(' ') });
    } catch (error) { if (session !== s) return; if (s.key === group.key) s.error = text(error?.message) || '자료를 불러오지 못했습니다.'; }
    finally { if (s.loading === group.key) s.loading = ''; }
    draw(s);
  }
  // 값을 넣거나 고친 뒤에는 그 사업장만 다시 읽는다.
  async function reloadSite(s, key, index, message) {
    const group = s.groups.find(g => g.key === key), data = s.data.get(key);
    if (!group?.sites[index] || !data) return;
    try { const one = await loadSite(s, group.sites[index]); if (session !== s || s.data.get(key) !== data) return; data.sites[index] = one; s.flash = message; draw(s); }
    catch (error) { if (session !== s) return; s.data.delete(key); s.flash = message; if (s.key === key) void ensure(s); }
  }
  function print(s) {
    if (!s.report?.sites.length) return;
    const name = title(s) + '_대기측정결과_' + periodLabel(period(s), s.report).replace(/\s+/g, '');
    const page = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc(name) + '</title><style>@page{size:A4 landscape;margin:10mm}html,body{margin:0;background:#fff}' + CSS + '</style></head><body><div class="mtr-page">' + reportHtml(title(s), period(s), s.report, issued(), { pick: s.pick }) + '</div><script>addEventListener("load",function(){setTimeout(function(){print()},300)})<\/script></body></html>';
    const url = URL.createObjectURL(new Blob([page], { type: 'text/html' })), opened = window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (!opened) window.alert('인쇄 창을 열지 못했습니다. 브라우저의 팝업 차단을 풀고 다시 눌러 주세요.');
  }
  function importPast(s) {
    const data = s.data.get(s.key), key = s.key; if (!data || !window.DFMeasurementTrendImport) return;
    const reload = message => { if (session !== s) return; s.data.delete(key); s.flash = message; draw(s); void ensure(s); };
    window.DFMeasurementTrendImport.open({ title: title(s), sites: data.sites, client: s.ctx.client, isCurrent: () => session === s && s.ctx.isCurrent(), canEdit: s.ctx.canEdit,
      onSaved: count => reload('과거 측정값 ' + count + '개를 넣었습니다.'), onPartial: () => reload('') });
  }

  // ── 값 넣기 · 고치기 · 지우기 (직접 넣은 값만. 성적서·분석서 값은 원본에서 고친다)
  let cell = null;
  function closeCell() { const c = cell; cell = null; if (c?.dialog?.open) c.dialog.close(); c?.dialog?.remove(); }
  const PERMISSION = '값 고치기·지우기 권한이 서버에 아직 없습니다. 안내받은 SQL을 한 번 실행한 뒤 다시 해 주세요.';
  /* spec: {si, facilityId, facilityName, item, itemLabel, unit, limitText, date, row}
     · si가 없으면 [값 추가](시설·항목을 직접 고름) · spec.limit이면 허용기준 고치기
     · row가 성적서·분석서 값이면 "추이에서만 고친 값"을 따로 저장한다(원본은 그대로). */
  function openCell(s, spec) {
    const data = s.data.get(s.key), key = s.key; if (!data || !editable(s)) return;
    closeCell();
    const dialog = document.createElement('dialog'); dialog.id = 'mtCell'; dialog.setAttribute('aria-label', spec.limit ? '허용기준' : '측정값'); document.body.append(dialog);
    const c = cell = { dialog, busy: false }, row = spec.row, free = spec.si == null, source = !!row && !row.manual, fixed = row?.overrides || null, limit = !!spec.limit;
    const field = (label, inner) => '<label><span>' + label + '</span>' + inner + '</label>';
    const itemNames = [...new Set(data.sites.flatMap(site => site.rows.map(r => text(r.itemLabel || r.item))))].sort(compare);
    const units = [...new Set(['mg/S㎥', 'ppm', '%', ...data.sites.flatMap(site => site.rows.map(r => text(r.unit)))])].filter(Boolean);
    const heading = free ? '측정값 추가' : esc(spec.facilityName) + '<small>' + esc(spec.itemLabel) + (spec.unit ? ' · ' + esc(unitLabel(spec.unit)) : '') + '</small>';
    const origin = source ? row : fixed, kind = origin ? (origin.sourceOnly ? '분석서' : '성적서') : '';
    let form;
    if (limit) form = field('허용기준 <em>없으면 비워 두세요</em>', '<input name="limit" maxlength="80" inputmode="decimal" autocomplete="off" value="' + esc(spec.limitText || '') + '">') +
      '<p class="info">이 시설·항목의 표와 그래프(점선)에 쓰입니다. 성적서 원본은 바뀌지 않습니다.</p>';
    else form = (origin ? '<dl><dt>측정일</dt><dd>' + esc(origin.date) + '</dd><dt>' + kind + ' 값</dt><dd>' + esc(origin.displayValue) + '</dd>' + (origin.receipt ? '<dt>접수번호</dt><dd>' + esc(origin.receipt) + '</dd>' : '') + '</dl>' : '') +
      (free ? field('시설', '<select name="facility">' + data.sites.map((site, si) => { const options = site.facilities.map(f => '<option value="' + esc(si + '|' + f.id) + '">' + esc(f.name) + '</option>').join(''); return data.sites.length > 1 ? '<optgroup label="' + esc(site.name) + '">' + options + '</optgroup>' : options; }).join('') + '</select>') +
        '<div class="two">' + field('항목', '<input name="item" list="mtCellItems" maxlength="120" autocomplete="off"><datalist id="mtCellItems">' + itemNames.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>') +
        field('단위', '<input name="unit" list="mtCellUnits" maxlength="40" autocomplete="off"><datalist id="mtCellUnits">' + units.map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>') + '</div>' +
        field('허용기준 <em>없으면 비워 두세요</em>', '<input name="limit" maxlength="80" inputmode="decimal" autocomplete="off">') : '') +
      (origin ? field('추이에 쓸 값', '<input name="value" maxlength="100" inputmode="decimal" autocomplete="off" value="' + esc(row.displayValue || '') + '">') +
          '<p class="info">여기서 고치면 추이에만 반영됩니다. ' + kind + ' 원본은 그대로입니다.</p>'
        : '<div class="two">' + field('측정일', row ? '<input name="date" value="' + esc(row.date) + '" disabled>' : '<input name="date" type="date" value="' + esc(spec.date || '') + '" min="2000-01-01" max="2100-12-31">') +
          field('값', '<input name="value" maxlength="100" inputmode="decimal" autocomplete="off" value="' + esc(row?.displayValue || '') + '">') + '</div>');
    dialog.innerHTML = '<form method="dialog"><h3>' + heading + '</h3>' + form + '<p class="err" role="alert" hidden></p><div class="btns">' +
      (!limit && row?.manual ? '<button type="button" class="del" data-del>' + (fixed ? '원래 값으로' : '지우기') + '</button>' : '') + '<span></span><button type="button" data-cancel>취소</button><button type="submit" class="ok">저장</button></div></form>';
    const q = name => dialog.querySelector('[name="' + name + '"]'), err = dialog.querySelector('.err');
    const fail = error => { c.busy = false; dialog.querySelectorAll('button').forEach(b => { b.disabled = false; }); err.textContent = error?.code === '42501' ? PERMISSION : text(error?.message) || '저장하지 못했습니다.'; err.hidden = false; };
    const start = () => { c.busy = true; err.hidden = true; dialog.querySelectorAll('button').forEach(b => { b.disabled = true; }); };
    const done = (si, message) => { if (cell === c) closeCell(); if (session === s) void reloadSite(s, key, si, message); };
    if (free) q('item').addEventListener('change', () => { // 이미 있는 항목을 고르면 단위·허용기준을 따라 채운다
      const name = text(q('item').value), known = data.sites.flatMap(site => site.rows).filter(r => text(r.itemLabel || r.item) === name).sort((a, b) => b.date.localeCompare(a.date));
      if (known[0] && !text(q('unit').value)) q('unit').value = text(known[0].unit);
      if (!text(q('limit').value)) q('limit').value = text(known.find(r => text(r.limitText))?.limitText);
    });
    dialog.addEventListener('click', event => {
      if (event.target.closest('[data-cancel]') && !c.busy) return closeCell();
      if (!event.target.closest('[data-del]') || c.busy || cell !== c) return;
      if (!window.confirm(spec.facilityName + ' · ' + spec.itemLabel + ' ' + row.date + (fixed ? ' 값을 ' + kind + ' 값 ' + fixed.displayValue + '(으)로 되돌릴까요?' : ' 값 ' + row.displayValue + '을(를) 지울까요?'))) return;
      start();
      data.sites[spec.si].entries.removeManual(row).then(() => done(spec.si, row.date + ' ' + spec.itemLabel + (fixed ? ' 값을 ' + kind + ' 값으로 되돌렸습니다.' : ' 값을 지웠습니다.')), fail);
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); if (!c.busy) closeCell(); });
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault(); if (c.busy || cell !== c) return;
      const Model = window.DFMeasurementTrendModel;
      try {
        if (limit) { // 허용기준: 그 항목의 가장 최근 값에 적어 둔다(표·그래프는 가장 최근에 적힌 기준을 쓴다)
          const value = text(q('limit').value), site = data.sites[spec.si];
          if (value === text(spec.limitText)) return closeCell();
          if (!site?.entries) throw Error('직접 입력 자료를 불러오지 못한 상태입니다. 화면을 새로고침한 뒤 다시 해 주세요.');
          start(); site.entries.saveRow(value ? row : spec.holder || row, { limitText: value }).then(() => done(spec.si, spec.itemLabel + ' 허용기준을 ' + (value || '빈 칸') + '(으)로 저장했습니다.'), fail); return;
        }
        const value = text(q('value').value);
        if (!value) throw Error('값을 입력해 주세요.');
        if (row?.manual) { // 직접 넣은 값·추이에서 고친 값 고치기
          if (value === row.displayValue) return closeCell();
          start(); data.sites[spec.si].entries.updateManual(row, { displayValue: value }).then(() => done(spec.si, row.date + ' ' + spec.itemLabel + ' 값을 ' + value + '(으)로 고쳤습니다.'), fail); return;
        }
        let si = spec.si, facilityId = spec.facilityId, facilityName = spec.facilityName, item = spec.item, unit = spec.unit, limitText = text(spec.limitText), label = spec.itemLabel, receipt = '';
        if (free) {
          const chosen = text(q('facility').value), at = chosen.indexOf('|'); si = Number(chosen.slice(0, at)); facilityId = chosen.slice(at + 1);
          facilityName = data.sites[si]?.facilities.find(f => f.id === facilityId)?.name;
          if (!facilityName) throw Error('시설을 골라 주세요.');
          const parts = Model.itemParts({ item: text(q('item').value), unit: text(q('unit').value) });
          if (!parts.item) throw Error('항목을 입력해 주세요.');
          item = parts.item; unit = parts.unit; label = parts.itemLabel; limitText = text(q('limit').value);
        }
        const date = source ? row.date : Model.date(text(q('date').value)), site = data.sites[si];
        if (!date) throw Error('측정일을 골라 주세요.');
        if (!site?.entries) throw Error('직접 입력 자료를 불러오지 못한 상태입니다. 화면을 새로고침한 뒤 다시 해 주세요.');
        if (source) { // 성적서·분석서 값을 추이에서만 고친다: 접수번호를 적어 둔 직접 입력값이 그 값을 대신한다
          if (value === row.displayValue) return closeCell();
          item = row.item; unit = row.unit; receipt = text(row.receipt) || kind; limitText = text(row.limitText) || limitText;
        } else {
          const same = site.rows.filter(r => text(r.facilityId) === facilityId && r.item === item && r.date === date);
          if (same.length) throw Error(date + '에 값(' + same[0].displayValue + ')이 이미 있습니다. 표에서 그 칸을 눌러 고쳐 주세요.');
        }
        start();
        site.entries.addManual([{ id: window.crypto.randomUUID(), date, facilityId, facilityName, item, unit, displayValue: value, receipt, limitText, standardOxygen: '', note: '' }])
          .then(() => done(si, date + ' ' + label + (source ? ' 값을 추이에서 ' + value + '(으)로 고쳤습니다. ' + kind + ' 원본은 그대로입니다.' : ' 값 ' + value + '을(를) 넣었습니다.')), fail);
      } catch (error) { fail(error); }
    });
    dialog.showModal(); const first = q(limit ? 'limit' : free ? 'facility' : row || spec.date ? 'value' : 'date'); first?.focus(); if ((row || limit) && first?.select) first.select();
  }
  function pickCell(s, td) {
    const found = s.cells[Number(td.dataset.c)]; if (!found) return;
    const base = { si: found.si, facilityId: found.facility.id, facilityName: found.facility.name, itemLabel: found.item.name, unit: found.item.unit, limitText: found.item.limitText };
    if (found.kind === 'limit') { // 가장 최근 측정값에 허용기준을 적는다
      const latest = [...found.item.cells.values()].sort((a, b) => b.date.localeCompare(a.date))[0]; if (!latest) return;
      const rows = [...found.item.cells.values()].sort((a, b) => b.date.localeCompare(a.date));
      return openCell(s, { ...base, limit: true, row: latest, holder: rows.find(r => text(r.limitText)) });
    }
    const sample = found.row || [...found.item.cells.values()][0];
    openCell(s, { ...base, item: sample.item, date: found.facility.dates.get(found.column) || '', row: found.row || null });
  }
  function start(ctx, dialog, inline) {
    const list = groups(ctx), wanted = text(ctx.selectedKey);
    const selected = list.find(g => g.key === wanted) || list.find(g => g.sites.some(site => text(site.company.OnlineId) === text(ctx.selectedId))) || list[0];
    const s = session = { ctx, dialog, inline, groups: list, key: selected?.key || '', data: new Map(), cells: [], pick: '', mode: /^\d{4}$/.test(text(ctx.year)) ? 'year' : 'all', year: text(ctx.year), month: '', from: '', to: '', loading: '', error: '', progress: '', flash: '', report: null, resync: 0 };
    dialog.addEventListener('click', event => {
      const target = event.target;
      if (target.closest('[data-close]')) return close();
      if (target.closest('[data-print]')) return print(s);
      if (target.closest('[data-import]')) return importPast(s);
      if (target.closest('[data-add]')) return openCell(s, {});
      if (target.closest('[data-manage]')) return void s.ctx.onManage?.();
      if (target.closest('[data-retry]')) { s.error = ''; draw(s); return void ensure(s); }
      const chosen = target.closest('[data-pick]'); if (chosen) { s.pick = chosen.dataset.pick; s.flash = ''; draw(s); s.dialog.querySelector('.mtr-pick')?.scrollIntoView({ block: 'nearest' }); return; }
      const td = target.closest('td[data-c]'); if (td) return pickCell(s, td);
      const mode = target.closest('[data-mode]'); if (mode) { s.mode = mode.dataset.mode; s.flash = ''; draw(s); }
    });
    dialog.addEventListener('keydown', event => { const td = event.target.closest?.('td[data-c]'); if (td && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); pickCell(s, td); } });
    dialog.addEventListener('change', event => {
      const target = event.target;
      if (target.matches('[data-key]')) { s.key = target.value; s.error = ''; s.flash = ''; s.pick = ''; s.ctx.onKey?.(s.key); draw(s); void ensure(s); }
      else if (target.matches('[data-year]')) { s.year = target.value; draw(s); }
      else if (target.matches('[data-month]')) { s.month = target.value; draw(s); }
      else if (target.matches('[data-from]')) { s.from = target.value; draw(s); }
      else if (target.matches('[data-to]')) { s.to = target.value; draw(s); }
    });
    draw(s); return s;
  }
  const ready = ctx => !!(ctx?.targets && window.DFMeasurementTrendStore && window.DFMeasurementTrendModel && window.DFMeasurementTrendEntries && window.DFMeasurementTrendAnalysis);
  /* 창으로 열기 (예전 방식) */
  function open(ctx) {
    if (!ready(ctx)) { window.alert('결과보고 기능을 불러오지 못했습니다. 새로고침해주세요.'); return; }
    close(); style();
    if (!groups(ctx).length) { window.alert('추이 대상에 등록된 업체가 없습니다. "추이 대상 관리"에서 업체를 추가해 주세요.'); return; }
    const dialog = document.createElement('dialog'); dialog.id = 'mtReport'; dialog.setAttribute('aria-label', '결과보고'); document.body.append(dialog);
    const s = start(ctx, dialog, false);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.showModal(); void ensure(s);
  }
  /* 성적서 추이 페이지 안에 바로 표시 */
  function mount(host, ctx) {
    if (!host || !ready(ctx)) return false;
    close(); style();
    const box = document.createElement('div'); box.id = 'mtReport'; box.className = 'inline'; host.replaceChildren(box);
    void ensure(start(ctx, box, true)); return true;
  }
  /* 추이 대상(업체·시설)이 바뀌면 목록을 다시 만들고 자료를 새로 읽는다. */
  function setSites(sites) {
    const s = session; if (!s) return;
    s.ctx = { ...s.ctx, sites }; s.groups = groups(s.ctx);
    if (!s.groups.some(g => g.key === s.key)) { s.key = s.groups[0]?.key || ''; s.ctx.onKey?.(s.key); }
    s.data.clear(); s.error = ''; s.flash = ''; s.loading = ''; draw(s);
    clearTimeout(s.resync); s.resync = setTimeout(() => { if (session === s) void ensure(s); }, 900);
  }
  window.DFMeasurementTrendReport = Object.freeze({ open, mount, setSites, close, _test: { build, reportHtml, level, CSS } });
})(window, document);
