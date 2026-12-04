/* Add dated historical measurements to a single site's trend dataset. */
(function (window, document) {
  'use strict';

  const MAX_ROWS = 100;
  const text = value => String(value ?? '').trim();
  let session = null;

  function permitted(s) {
    return session === s && s.context.isCurrent() && s.context.canEdit();
  }

  function close(force = false) {
    const s = session;
    if (!s || (!force && s.saving)) return false;
    if (!force && !s.saved && Array.from(s.list.querySelectorAll('input')).some(input => text(input.value)) &&
        !window.confirm('저장하지 않은 측정자료를 닫으시겠습니까?')) return false;
    session = null;
    if (s.dialog.open) s.dialog.close();
    s.dialog.remove();
    if (!force && s.context.trigger?.isConnected) s.context.trigger.focus({preventScroll:true});
    return true;
  }

  function notice(s, message, error = false) {
    s.message.textContent = message;
    s.message.classList.toggle('mt-error', error);
  }

  function fillList(list, values) {
    const options = [...new Set(values.map(text).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'ko', {numeric:true}));
    list.replaceChildren(...options.map(value => new Option(value, value)));
    return options;
  }

  function facilityRows(s) {
    return s.context.rows.filter(row => row.facilityId === s.facility.value);
  }

  function itemParts(item, unit = '') {
    return window.DFMeasurementTrendModel.itemParts({item, unit});
  }

  function suggestUnits(s, clear) {
    const item = itemParts(s.item.value).item;
    const matching = facilityRows(s).filter(row => row.item === item);
    const units = fillList(s.units, matching.map(row => row.unitKey));
    if (clear) s.unit.value = units.length === 1 ? units[0] : '';
  }

  function suggestItems(s, initial = false) {
    fillList(s.items, facilityRows(s).map(row => row.item));
    if (!initial) {
      s.item.value = '';
      s.unit.value = '';
    }
    s.resolvedItem = itemParts(s.item.value).item;
    suggestUnits(s, false);
  }

  function updateRows(s) {
    const rows = Array.from(s.list.children);
    s.add.disabled = rows.length >= MAX_ROWS;
    rows.forEach((row, index) => {
      const remove = row.querySelector('button');
      remove.disabled = rows.length === 1;
      remove.setAttribute('aria-label', String(index + 1) + '번째 측정일 삭제');
    });
  }

  function addRow(s, focus = false) {
    if (s.list.children.length >= MAX_ROWS) return;
    const row = document.createElement('div');
    row.className = 'mt-period-row';
    row.dataset.mtPeriodRow = window.crypto.randomUUID();
    row.innerHTML =
      '<label>측정일<input type="date" data-field="date" required></label>' +
      '<label>측정값<input type="text" data-field="displayValue" maxlength="100" required placeholder="예: 1.4 또는 불검출"></label>' +
      '<label>접수번호 (선택)<input type="text" data-field="receipt" maxlength="160"></label>' +
      '<button type="button" data-mt-period-remove>삭제</button>';
    s.list.append(row);
    updateRows(s);
    if (focus) row.querySelector('input').focus();
  }

  function readRows(s) {
    const facility = s.context.facilities.find(entry => entry.id === s.facility.value);
    if (!facility) throw Error('자료를 추가할 설비를 선택해주세요.');
    const {item,unit} = itemParts(s.item.value, s.unit.value);
    if (!item) {s.item.focus();throw Error('측정항목을 입력해주세요.');}
    if (item.length > 250 || unit.length > 100) throw Error('측정항목은 250자, 단위는 100자 이내로 입력해주세요.');
    return Array.from(s.list.children, row => {
      const dateInput = row.querySelector('[data-field=date]');
      const date = window.DFMeasurementTrendModel.date(dateInput.value);
      if (!date || dateInput.value !== date) {dateInput.focus();throw Error('측정일을 확인해주세요.');}
      const input = row.querySelector('[data-field=displayValue]');
      const displayValue = text(input.value);
      if (!displayValue) {input.focus();throw Error('측정값을 입력해주세요.');}
      return {id:row.dataset.mtPeriodRow, facilityId:facility.id, facilityName:facility.name || facility.label,
        item, unit, date, displayValue, receipt:text(row.querySelector('[data-field=receipt]').value)};
    });
  }

  async function submit(s, event) {
    event.preventDefault();
    if (session !== s || s.saving || s.saved) return;
    if (!permitted(s)) {close(true);return;}
    if (!s.form.reportValidity()) return;
    let entries;
    try {entries = readRows(s);}
    catch (error) {notice(s, error.message, true);return;}
    s.saving = true;
    s.content.disabled = true;
    s.cancel.disabled = true;
    notice(s, '측정자료를 저장하고 있습니다.');
    try {
      await s.context.save(entries);
    } catch (error) {
      if (session === s) {
        s.saving = false;
        if (!permitted(s)) {close(true);return;}
        s.content.disabled = false;
        s.cancel.disabled = false;
        notice(s, error?.message || '저장하지 못했습니다. 다시 시도해주세요.', true);
      }
      return;
    }
    if (session !== s) return;
    s.saving = false;
    s.saved = true;
    if (!permitted(s)) {close(true);return;}
    const {facilityId,item,unit} = entries[0];
    const dates = entries.map(entry => entry.date).sort();
    const selection = {facilityId,item,unit,from:dates[0],to:dates[dates.length - 1],count:entries.length};
    close();
    try {await s.context.onSaved(selection);}
    catch {if (s.context.isCurrent()) window.alert('측정자료는 저장되었습니다. 새로고침하면 조회할 수 있습니다.');}
  }

  function open(context) {
    if (session || !context.isCurrent() || !context.canEdit() || !context.facilities.length) return false;
    const dialog = document.createElement('dialog');
    dialog.id = 'mtPeriodEntry';
    dialog.setAttribute('aria-labelledby', 'mtPeriodEntryTitle');
    dialog.setAttribute('data-df-modal-root', '');
    dialog.innerHTML =
      '<header class="mt-period-head"><div><h2 id="mtPeriodEntryTitle">기간 추가</h2><p id="mtPeriodCompany"></p></div>' +
      '<button type="button" id="mtPeriodCancel">닫기</button></header>' +
      '<form id="mtPeriodEntryForm"><fieldset class="mt-period-content" aria-label="과거 측정자료">' +
      '<div class="mt-period-fields"><label>설비명<select id="mtPeriodFacility" required></select></label>' +
      '<label>측정항목<input id="mtPeriodItem" list="mtPeriodItems" required maxlength="250" placeholder="항목 입력 또는 선택"></label>' +
      '<label>단위<input id="mtPeriodUnit" list="mtPeriodUnits" maxlength="100" placeholder="예: ppm"></label></div>' +
      '<datalist id="mtPeriodItems"></datalist><datalist id="mtPeriodUnits"></datalist>' +
      '<div class="mt-period-rows" id="mtPeriodMeasurements"></div><div class="mt-period-actions">' +
      '<button type="button" id="mtPeriodAddRow">측정일 추가</button>' +
      '<button type="submit" id="mtPeriodSave" class="mt-primary">저장</button></div></fieldset></form>' +
      '<p id="mtPeriodMessage" aria-live="polite" role="status"></p>';
    const find = id => dialog.querySelector('#' + id);
    const s = {context, dialog, saving:false, saved:false, form:find('mtPeriodEntryForm'), content:dialog.querySelector('fieldset'),
      cancel:find('mtPeriodCancel'), facility:find('mtPeriodFacility'), item:find('mtPeriodItem'), unit:find('mtPeriodUnit'),
      items:find('mtPeriodItems'), units:find('mtPeriodUnits'), list:find('mtPeriodMeasurements'), add:find('mtPeriodAddRow'), message:find('mtPeriodMessage')};
    session = s;
    find('mtPeriodCompany').textContent = text(context.companyName);
    const placeholder = new Option('설비 선택', '');
    placeholder.disabled = true;
    s.facility.append(placeholder, ...context.facilities.map(entry => new Option(entry.label || entry.name, entry.id)));
    const currentFacility = context.facilities.find(entry => entry.id === context.facilityId);
    s.facility.value = currentFacility?.id || (context.facilities.length === 1 ? context.facilities[0].id : '');
    s.item.value = currentFacility ? text(context.item) : '';
    s.unit.value = currentFacility ? text(context.unit) : '';
    suggestItems(s, true);
    s.facility.addEventListener('change', () => suggestItems(s));
    s.item.addEventListener('change', () => {
      const item = itemParts(s.item.value).item;
      suggestUnits(s, item !== s.resolvedItem);
      s.resolvedItem = item;
    });
    addRow(s);
    s.add.addEventListener('click', () => addRow(s, true));
    s.list.addEventListener('click', event => {
      const button = event.target.closest('[data-mt-period-remove]');
      if (!button || s.saving || s.list.children.length <= 1) return;
      const row = button.closest('[data-mt-period-row]');
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      updateRows(s);
      next.querySelector('input').focus();
    });
    s.form.addEventListener('submit', event => void submit(s, event));
    s.cancel.addEventListener('click', () => close());
    dialog.addEventListener('cancel', event => {event.preventDefault();close();});
    dialog.addEventListener('close', () => {if (session === s) close(true);});
    document.body.append(dialog);
    dialog.showModal();
    (s.facility.value ? (s.item.value ? s.list.querySelector('input') : s.item) : s.facility).focus();
    return true;
  }

  window.DFMeasurementTrendPeriod = Object.freeze({open, close, isOpen:() => !!session, isSaving:() => !!session?.saving});
})(window, document);
