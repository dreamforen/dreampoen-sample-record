/* Select the registered sites and facilities shown in the measurement trend board. */
(function (window, document) {
  'use strict';

  let session = null;
  const key = value => String(value || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const compare = new Intl.Collator('ko', {numeric:true}).compare;

  function close(force = false) {
    const s = session;
    if (!s) return false;
    if (s.saving && !force) return true;
    session = null;
    if (s.dialog.open) s.dialog.close();
    s.dialog.remove();
    if (!force && s.trigger?.isConnected) s.trigger.focus({preventScroll:true});
    return true;
  }

  function current(s) {
    if (session !== s) return false;
    if (!s.context.isCurrent()) {
      close(true);
      return false;
    }
    return true;
  }

  function notice(s, message, error = false) {
    s.status.textContent = message;
    s.status.classList.toggle('mt-manage-error', error);
  }

  function empty(message) {
    const p = document.createElement('p');
    p.className = 'mt-manage-empty';
    p.textContent = message;
    return p;
  }

  function showSites(s) {
    const query = key(s.companyQuery.value);
    const selected = [], others = [];
    for (const site of s.context.sites) {
      if (!key([site.company.Name,site.group,site.label].join(' ')).includes(query)) continue;
      const included = s.context.targets.includedCompany(site.company);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mt-manage-site';
      button.dataset.mtManageSite = site.company.OnlineId;
      button.setAttribute('aria-pressed', String(site.company.OnlineId === s.site?.company.OnlineId));
      button.tabIndex = -1;
      button.disabled = s.saving;
      const label = document.createElement('span');
      label.textContent = site.label;
      button.append(label);
      if (included) {
        const tag = document.createElement('small');
        tag.className = 'mt-manage-included';
        tag.textContent = '추이 대상';
        button.append(tag);
      }
      (included ? selected : others).push(button);
    }
    s.companyList.replaceChildren(...selected, ...others);
    const entry = s.companyList.querySelector('[aria-pressed="true"]') || s.companyList.firstElementChild;
    if (entry) entry.tabIndex = 0;
    else s.companyList.append(empty('검색 결과가 없습니다.'));
  }

  function showFacilities(s) {
    const site = s.site, included = !!site && s.context.targets.includedCompany(site.company);
    s.siteName.textContent = site?.label || '업체를 선택해주세요.';
    s.action.hidden = !site;
    s.action.textContent = included ? '업체 제외' : '업체 추가';
    s.action.disabled = s.saving || !s.context.canEdit();
    s.action.dataset.included = String(included);
    s.facilityQuery.disabled = !site || s.loading;
    const total = s.facilities.length;
    const chosen = site ? s.facilities.filter(f => s.context.targets.includedFacility(site.company.OnlineId, f.id)).length : 0;
    s.bulk.hidden = !site || !included;
    s.facilityCount.textContent = s.loading || s.facilityError ? '' : '전체 '+total+'개 중 '+chosen+'개 선택';
    const bulkDisabled = !included || !total || s.loading || s.saving || !!s.facilityError || !s.context.canEdit();
    s.selectAll.disabled = bulkDisabled;
    s.clearAll.disabled = bulkDisabled;
    s.facilityList.replaceChildren();
    if (!site) return;
    if (s.loading) {s.facilityList.append(empty('설비를 불러오는 중입니다.'));return;}
    if (!included) s.facilityList.append(empty('업체를 추가하면 표시할 설비를 선택할 수 있습니다.'));
    if (s.facilityError) {
      const message = empty(s.facilityError);
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '다시 시도';
      retry.dataset.mtFacilityRetry = '';
      message.append(' ', retry);
      s.facilityList.append(message);
    }
    const query = key(s.facilityQuery.value);
    const fragment = document.createDocumentFragment();
    for (const facility of s.facilities) {
      if (!key(facility.label).includes(query)) continue;
      const label = document.createElement('label');
      label.className = 'mt-manage-facility';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.mtManageFacility = facility.id;
      checkbox.checked = s.context.targets.includedFacility(site.company.OnlineId, facility.id);
      checkbox.disabled = !included || s.saving || !s.context.canEdit();
      const name = document.createElement('span');
      name.textContent = facility.label;
      label.append(checkbox, name);
      fragment.append(label);
    }
    if (!fragment.childElementCount && !s.facilityError) {
      fragment.append(empty(query ? '검색 결과가 없습니다.' : '등록된 설비가 없습니다.'));
    }
    s.facilityList.append(fragment);
  }

  function facilityList(records, extras) {
    const names = new Map();
    for (const row of extras) {
      if (row.id) names.set(String(row.id), String(row.name || row.label || '시설명 미기재'));
    }
    for (const row of records) {
      const id = row.OnlineId || row.id || row.Id;
      if (id) names.set(String(id), String(row.FacilityName || row.name || '시설명 미기재'));
    }
    const counts = new Map(), ordinals = new Map();
    for (const name of names.values()) counts.set(name,(counts.get(name) || 0) + 1);
    return [...names].sort((a,b) => compare(a[1],b[1]) || compare(a[0],b[0])).map(([id,name]) => {
      const n = (ordinals.get(name) || 0) + 1;
      ordinals.set(name,n);
      return {id, label:counts.get(name)>1 ? name+' ('+n+')' : name};
    });
  }

  async function loadFacilities(s, site) {
    const token = ++s.request;
    s.loading = true;
    s.facilityError = '';
    s.facilities = [];
    showFacilities(s);
    let records = [], failure = '';
    try {
      if (s.context.targets.includedCompany(site.company)) {
        const result = await s.context.store.listManageFacilities(site.company);
        records = result.facilities;
        failure = result.warning || '';
      } else {
        records = await s.context.store.listFacilities(site.company);
      }
    } catch (error) {
      failure = error.message || '설비 목록을 불러오지 못했습니다.';
    }
    if (!current(s) || s.request !== token) return;
    s.loading = false;
    s.facilityError = failure;
    s.facilities = facilityList(records, s.context.extraFacilities?.(site.company.OnlineId) || []);
    showFacilities(s);
  }

  async function chooseSite(s, site) {
    if (!current(s) || s.saving || !site) return;
    s.site = site;
    s.facilityQuery.value = '';
    showSites(s);
    notice(s,'');
    await loadFacilities(s,site);
  }

  async function change(s, target, include) {
    if (!current(s) || s.saving || !s.site) return;
    if (!s.context.canEdit()) {
      notice(s,'추이 목록을 변경할 권한이 없습니다.',true);
      showFacilities(s);
      return;
    }
    const company = s.site.company, id = company.OnlineId;
    const bulk = Array.isArray(target);
    if (target && !s.context.targets.includedCompany(company)) return;
    if (bulk && (s.loading || s.facilityError || !target.length)) return;
    const guarded = bulk ? target : [target];
    if (s.context.canChange && !guarded.every(facility => s.context.canChange(id,facility,include))) {
      showFacilities(s);
      return;
    }
    s.saving = true;
    s.closeButton.disabled = true;
    showSites(s);
    showFacilities(s);
    notice(s,'저장 중입니다.');
    let saved = false;
    try {
      if (bulk) await s.context.targets.setFacilities(id, target, include);
      else if (target) await s.context.targets.setFacility(id, target, include);
      else await s.context.targets.setCompany(company, include);
      saved = true;
      if (!current(s)) return;
      await s.context.onChange(id);
      // Adding an excluded company allows its historical facility names to be read.
      if (!target && include && current(s)) await loadFacilities(s,s.site);
      if (current(s)) {
        if (bulk) notice(s,'이 사업장의 설비 '+target.length+'개를 모두 '+(include ? '선택했습니다.' : '해제했습니다.'));
        else notice(s,include ? '추이 목록에 추가했습니다.' : '추이 목록에서 제외했습니다.');
      }
    } catch (error) {
      if (current(s)) notice(s, saved ? '저장했습니다. 화면을 새로고침해주세요.' : error.message || '저장하지 못했습니다. 다시 시도해주세요.', true);
    } finally {
      s.saving = false;
      if (current(s)) {
        s.closeButton.disabled = false;
        showSites(s);
        showFacilities(s);
        let restored = s.action;
        if (bulk) {
          restored = include ? s.selectAll : s.clearAll;
        } else if (target) {
          restored = Array.from(s.facilityList.querySelectorAll('input')).find(el=>el.dataset.mtManageFacility===target);
        }
        restored?.focus({preventScroll:true});
      }
    }
  }

  function open(context) {
    if (!context.isCurrent() || !context.canEdit()) return;
    if (session) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'mtTargetManager';
    dialog.setAttribute('aria-labelledby','mtManageTitle');
    dialog.setAttribute('data-df-modal-root','');
    dialog.innerHTML =
      '<header class="mt-manage-head"><h2 id="mtManageTitle">추이 대상 관리</h2><button id="mtManageClose" type="button">닫기</button></header>'+
      '<div class="mt-manage-body"><section class="mt-manage-companies" aria-labelledby="mtManageCompanyTitle"><h3 id="mtManageCompanyTitle">업체</h3>'+
      '<label for="mtManageCompanyQuery">업체 검색</label><input type="search" id="mtManageCompanyQuery" autocomplete="off" placeholder="업체명 또는 공장명">'+
      '<div id="mtManageCompanies" role="group" aria-label="사업장 목록"></div></section>'+
      '<section class="mt-manage-facilities" aria-labelledby="mtManageSiteName"><div class="mt-manage-site-head"><h3 id="mtManageSiteName"></h3>'+
      '<button type="button" id="mtManageCompanyAction" hidden></button></div>'+
      '<label for="mtManageFacilityQuery">추이에 표시할 설비</label><input type="search" id="mtManageFacilityQuery" autocomplete="off" placeholder="설비명 검색">'+
      '<div class="mt-manage-bulk" role="group" aria-label="사업장 전체 설비 선택"><span id="mtManageFacilityCount"></span>'+
      '<button type="button" id="mtManageSelectAll" title="이 사업장의 모든 설비 선택">전체 선택</button> '+
      '<button type="button" id="mtManageClearAll" title="이 사업장의 모든 설비 해제">전체 해제</button></div>'+
      '<div id="mtManageFacilities"></div></section></div><p id="mtManageStatus" aria-live="polite" role="status"></p>';
    const find = id => dialog.querySelector('#'+id);
    const s = {context,dialog,trigger:document.activeElement,request:0,loading:false,saving:false,site:null,facilities:[],facilityError:'',
      companyQuery:find('mtManageCompanyQuery'),companyList:find('mtManageCompanies'),facilityQuery:find('mtManageFacilityQuery'),
      facilityList:find('mtManageFacilities'),status:find('mtManageStatus'),action:find('mtManageCompanyAction'),
      bulk:dialog.querySelector('.mt-manage-bulk'),facilityCount:find('mtManageFacilityCount'),
      selectAll:find('mtManageSelectAll'),clearAll:find('mtManageClearAll'),
      siteName:find('mtManageSiteName'),closeButton:find('mtManageClose')};
    session = s;
    s.closeButton.addEventListener('click',()=>close());
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('close',()=>{if(session===s)close(true);});
    s.companyQuery.addEventListener('input',()=>{if(current(s))showSites(s);});
    s.facilityQuery.addEventListener('input',()=>{if(current(s))showFacilities(s);});
    s.companyQuery.addEventListener('keydown',event=>{
      if (event.isComposing || event.keyCode===229 || event.key!=='ArrowDown') return;
      const button = s.companyList.querySelector('button[tabindex="0"]:enabled');
      if (button) {event.preventDefault();button.focus();}
    });
    s.companyList.addEventListener('keydown',event=>{
      if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
      const buttons = Array.from(s.companyList.querySelectorAll('button:enabled'));
      const at = buttons.indexOf(event.target);
      if (at<0) return;
      const index = {ArrowDown:Math.min(at+1,buttons.length-1), ArrowUp:Math.max(at-1,0), Home:0, End:buttons.length-1}[event.key];
      event.preventDefault();
      buttons[at].tabIndex = -1;
      buttons[index].tabIndex = 0;
      buttons[index].focus();
    });
    s.companyList.addEventListener('click',event=>{
      const button = event.target.closest('[data-mt-manage-site]');
      if (!button || !current(s)) return;
      const site = context.sites.find(x=>x.company.OnlineId===button.dataset.mtManageSite);
      if (!site) return;
      void chooseSite(s,site);
      s.companyList.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    });
    s.selectAll.addEventListener('click',()=>void change(s,s.facilities.map(f=>f.id),true));
    s.clearAll.addEventListener('click',()=>void change(s,s.facilities.map(f=>f.id),false));
    s.action.addEventListener('click',()=>{if(s.site)void change(s,null,!context.targets.includedCompany(s.site.company));});
    s.facilityList.addEventListener('click',event=>{
      if (event.target.closest('[data-mt-facility-retry]')) void chooseSite(s,s.site);
    });
    s.facilityList.addEventListener('change',event=>{
      if (!event.target.matches('input[data-mt-manage-facility]')) return;
      const id = event.target.dataset.mtManageFacility, include = event.target.checked;
      event.target.checked = !include;
      void change(s,id,include);
    });
    document.body.append(dialog);
    dialog.showModal();
    s.companyQuery.focus();
    const initial = context.sites.find(site=>site.company.OnlineId===context.selectedId)
      || context.sites.find(site=>context.targets.includedCompany(site.company)) || context.sites[0];
    if (initial) void chooseSite(s,initial);
    else {showSites(s);showFacilities(s);}
  }

  window.DFMeasurementTrendManage = Object.freeze({open,close,isOpen:()=>!!session});
})(window, document);
