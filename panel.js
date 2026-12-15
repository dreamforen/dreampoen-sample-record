/* 측정인 화면 구석의 작은 창. 드림포이엔 웹에서 보낸 기록을 보여 주고 [채우기]를 누르면 fill.js 에 넘긴다. */
(function () {
  'use strict';
  if (window.top !== window || document.getElementById('dfMiPanel')) return;
  var KEY = 'dfMeasureinItems', state = { items: [], tab: 'sample', open: true, info: null, result: null, busy: false, confirm: '' };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };

  function ask(type, payload, wait) {
    return new Promise(function (resolve) {
      var nonce = Date.now() + ':' + Math.random().toString(36).slice(2);
      var done = function (event) {
        var data; try { data = JSON.parse(event.detail); } catch (e) { return; }
        if (data.nonce !== nonce) return;
        clearTimeout(timer); document.removeEventListener('df-measurein-answer', done); resolve(data.answer);
      };
      var timer = setTimeout(function () { document.removeEventListener('df-measurein-answer', done); resolve(null); }, wait || 2000);
      document.addEventListener('df-measurein-answer', done);
      document.dispatchEvent(new CustomEvent('df-measurein-request', { detail: JSON.stringify({ type: type, nonce: nonce, payload: payload }) }));
    });
  }
  function load() { return chrome.storage.local.get(KEY).then(function (saved) { state.items = Array.isArray(saved[KEY]) ? saved[KEY] : []; }); }
  function save() { var next = {}; next[KEY] = state.items; return chrome.storage.local.set(next); }

  var root = document.createElement('section'); root.id = 'dfMiPanel'; root.setAttribute('aria-label', '드림포이엔 기록');
  function draw() {
    var info = state.info || {}, list = state.items.filter(function (x) { return x.kind === state.tab; });
    var count = function (kind) { return state.items.filter(function (x) { return x.kind === kind; }).length; };
    if (!state.open) { root.className = 'closed'; root.innerHTML = '<button type="button" data-act="open">드림포이엔 기록 ' + state.items.length + '</button>'; return; }
    root.className = '';
    var here = function (x) { return info.measNo && x.receiptNo === info.measNo; };
    list.sort(function (a, b) { return (here(b) ? 1 : 0) - (here(a) ? 1 : 0) || String(b.sentAt).localeCompare(String(a.sentAt)); });
    var body = list.length ? '<ul>' + list.map(function (x) {
      return '<li><div><b>' + esc(x.receiptNo) + (here(x) ? ' <i>이 화면</i>' : '') + '</b><span>' + esc([x.company, x.facility].filter(Boolean).join(' · ')) + '</span></div>' +
        '<span class="acts"><button type="button" class="fill" data-act="fill" data-id="' + esc(x.id) + '"' + (state.busy ? ' disabled' : '') + '>채우기</button><button type="button" class="drop" data-act="drop" data-id="' + esc(x.id) + '" title="목록에서 지우기" aria-label="목록에서 지우기">×</button></span></li>';
    }).join('') + '</ul>' : '<p class="empty">보낸 기록이 없습니다. 드림포이엔 웹에서 [측정인 보내기]를 눌러 주세요.</p>';
    var note = '';
    if (state.confirm) note = '<p class="warn">' + esc(state.confirm) + '</p>';
    else if (state.busy) note = '<p>채우는 중입니다.</p>';
    else if (state.result) {
      var r = state.result;
      note = r.error ? '<p class="warn">채우지 못했습니다: ' + esc(r.error) + '</p>' :
        '<p><b>' + r.filled.length + '칸을 채웠습니다.</b> 노란 칸을 확인한 뒤 측정인의 저장 버튼을 직접 눌러 주세요.</p>' +
        (r.skipped.length ? '<details open><summary>직접 확인할 것 ' + r.skipped.length + '</summary><ol>' + r.skipped.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></details>' : '');
    }
    root.innerHTML = '<header><span>드림포이엔 기록</span><button type="button" data-act="close" aria-label="접기">–</button></header>' +
      '<nav><button type="button" data-act="tab" data-tab="sample" class="' + (state.tab === 'sample' ? 'on' : '') + '">시료채취 ' + count('sample') + '</button>' +
      '<button type="button" data-act="tab" data-tab="report" class="' + (state.tab === 'report' ? 'on' : '') + '">분석결과 ' + count('report') + '</button></nav>' + body + note;
  }
  async function fill(id, force) {
    var item = state.items.find(function (x) { return x.id === id; }); if (!item || state.busy) return;
    state.info = await ask('info') || {}; state.result = null;
    if (!state.info.hasSample && !state.info.hasReport) { state.confirm = ''; state.result = { error: '이 화면에는 채울 칸이 없습니다. 측정인의 현장측정분석(대기) 입력 화면에서 눌러 주세요.' }; return draw(); }
    if (!force) {
      var warn = [];
      if (state.info.measNo && state.info.measNo !== item.receiptNo) warn.push('측정번호가 다릅니다 (측정인 ' + state.info.measNo + ' / 기록 ' + item.receiptNo + ')');
      if (item.kind === 'sample' && state.info.measDate && item.measureDate && state.info.measDate !== item.measureDate) warn.push('측정일이 다릅니다 (측정인 ' + state.info.measDate + ' / 기록 ' + item.measureDate + ')');
      if (warn.length) { state.confirm = warn.join(' · ') + '. 맞는 기록이면 [채우기]를 한 번 더 눌러 주세요.'; state.pending = id; return draw(); }
    }
    state.confirm = ''; state.pending = ''; state.busy = true; draw();
    state.result = await ask('fill', item, 40000) || { error: '측정인 화면이 응답하지 않습니다. 화면을 새로고침한 뒤 다시 눌러 주세요.' };
    state.busy = false; draw();
  }
  root.addEventListener('click', function (event) {
    var button = event.target.closest('[data-act]'); if (!button) return;
    var act = button.dataset.act;
    if (act === 'open' || act === 'close') { state.open = act === 'open'; draw(); }
    else if (act === 'tab') { state.tab = button.dataset.tab; state.result = null; state.confirm = ''; draw(); }
    else if (act === 'fill') fill(button.dataset.id, state.pending === button.dataset.id);
    else if (act === 'drop') { state.items = state.items.filter(function (x) { return x.id !== button.dataset.id; }); save().then(draw); }
  });
  chrome.storage.onChanged.addListener(function (changes, area) { if (area === 'local' && changes[KEY]) { state.items = changes[KEY].newValue || []; draw(); } });

  load().then(function () { return ask('info'); }).then(function (info) {
    state.info = info || {};
    // 입력 화면이 아니면 접어 둔다. 보낸 기록이 하나도 없고 입력 화면도 아니면 아예 띄우지 않는다.
    var onForm = !!(state.info.hasSample || state.info.hasReport);
    if (!onForm && !state.items.length) return;
    state.open = false;   // 화면을 가리지 않도록 처음에는 접어 둔다. 버튼을 누르면 펼쳐진다.
    if (onForm && state.info.hasReport && !state.info.hasSample) state.tab = 'report';
    document.body.appendChild(root); draw();
  });
})();
