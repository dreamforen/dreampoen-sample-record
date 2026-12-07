/* Find a registered measurement site independently of the current-contract board. */
(function () {
  'use strict';
  const trigger = document.getElementById('dfRegisteredSiteFinder');
  if (!trigger) return;
  let session = null, openedEditor = null;

  function allowed() {
    return typeof dfSupabase !== 'undefined' && !!dfSupabase && !!dfCloudUser?.id &&
      !!dfCloudProfile && (!dfCloudProfile.id || dfCloudProfile.id === dfCloudUser.id) &&
      dfCloudProfile.active !== false && !dfCloudProfile.retired_at &&
      !document.body.classList.contains('df-auth-locked') &&
      dfMenuCan('company','view') && dfMenuCan('contract','view',dfV68IsAdmin());
  }
  function sameUser(s) {
    return allowed() && s.client === dfSupabase && s.owner === dfCloudUser.id;
  }
  function current(s) {
    return session === s && sameUser(s);
  }
  function close(restore = true) {
    if (!session) return;
    const {dialog} = session;
    session = null;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (restore && !trigger.hidden) trigger.focus();
  }
  function permissions() {
    trigger.hidden = !allowed();
    if (session && !current(session)) close(false);
    if (openedEditor && !sameUser(openedEditor)) {
      if (openedEditor.modal && !openedEditor.modal.hidden) companyCloseModal();
      openedEditor = null;
    }
  }
  function render(s) {
    if (!current(s)) return;
    const terms = s.input.value.trim().split(/\s+/).map(dfV95SearchNorm).filter(Boolean);
    s.list.replaceChildren();
    if (!terms.length) {s.message.textContent = '사업장명·주소·사업자번호를 검색하세요.';return;}
    const matches = s.sites.filter(site => terms.every(term => site.search.includes(term)));
    s.message.textContent = matches.length ? matches.length+'개 사업장' : '일치하는 등록 사업장이 없습니다.';
    const fragment = document.createDocumentFragment();
    for (const {row} of matches) {
      const button = document.createElement('button');
      button.type = 'button';button.dataset.companyId = row.id;
      const name = document.createElement('strong'), description = document.createElement('small');
      name.textContent = row.name;
      description.textContent = [row.address,row.biz_no].filter(Boolean).join(' · ');
      button.append(name,description);fragment.append(button);
    }
    s.list.append(fragment);
  }
  async function select(s,id) {
    if (!current(s) || s.opening || !s.sites.some(site => site.row.id === id)) return;
    s.opening = true;s.list.inert = true;s.message.textContent = '사업장과 등록 설비를 불러오는 중입니다.';
    try {
      const site = await DFContractSites.request(s.client.from('companies').select('*').eq('id',id).single(),'등록 사업장 확인');
      if (!current(s)) return;
      if (site.error) throw site.error;
      if (site.data?.id !== id || site.data.active === false) throw Error('현재 열 수 있는 사업장이 아닙니다. 다시 검색해주세요.');
      const facilities = [];
      for (let offset=0; ; offset+=200) {
        const res = await DFContractSites.request(s.client.from('facilities').select('*').eq('company_id',id)
          .order('id').range(offset,offset+199),'사업장 설비 확인');
        if (!current(s)) return;
        if (res.error) throw res.error;
        if (!Array.isArray(res.data) || res.data.some(f => f.company_id !== id)) throw Error('사업장 설비를 확인하지 못했습니다.');
        facilities.push(...res.data);
        if (res.data.length < 200) break;
      }
      const company = DFCompanySaveGuard.finish(companyEnsureFields({Id:site.data.legacy_id || id}),site.data,facilities);
      close(false);dfV75OpenCompanyEditor(company,false);
      openedEditor = {client:s.client,owner:s.owner,modal:document.getElementById('companyModal')};
    } catch (error) {
      if (current(s)) s.message.textContent = '사업장을 열지 못했습니다. '+(error.message || '다시 시도해주세요.');
    } finally {
      if (current(s)) {s.opening = false;s.list.inert = false;}
    }
  }
  async function open() {
    if (!allowed() || session) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'dfRegisteredSites';dialog.setAttribute('aria-labelledby','dfRegisteredSitesTitle');
    dialog.setAttribute('data-df-modal-root','');
    dialog.innerHTML = '<header><h2 id="dfRegisteredSitesTitle">등록 사업장 찾기</h2><button type="button" class="company-btn secondary" data-close>닫기</button></header>'+
      '<label>사업장 검색<input type="search" placeholder="사업장명 · 주소 · 사업자번호" autocomplete="off"></label>'+
      '<p role="status" aria-live="polite"></p><div class="registered-site-list"></div>';
    const s = {client:dfSupabase,owner:dfCloudUser.id,dialog,sites:[],input:dialog.querySelector('input'),
      list:dialog.querySelector('.registered-site-list'),message:dialog.querySelector('p'),ready:false,opening:false};
    session = s;
    s.input.value = document.getElementById('companySearch')?.value || '';
    s.message.textContent = '등록 사업장을 불러오는 중입니다.';
    dialog.querySelector('[data-close]').onclick = () => close();
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.addEventListener('close',()=>{if(session===s)close();});
    s.input.addEventListener('input',()=>{if(s.ready&&!s.opening)render(s);});
    s.list.addEventListener('click',e=>{
      const button=e.target.closest('button[data-company-id]');if(button)void select(s,button.dataset.companyId);
    });
    document.body.append(dialog);dialog.showModal();s.input.focus();s.input.select();
    try {
      const sites = await dfV68FetchAll('companies','id,name,address,biz_no,active','name');
      if (!current(s)) return;
      s.sites = sites.filter(row => row.id && row.active !== false).map(row=>({
        row,search:[row.name,row.address,row.biz_no].map(dfV95SearchNorm).join(' ')
      }));
      s.ready=true;render(s);
    } catch (error) {
      if(current(s))s.message.textContent='사업장 목록을 불러오지 못했습니다. '+(error.message||'다시 열어주세요.');
    }
  }
  const style=document.createElement('style');
  style.textContent=`
    #dfRegisteredSites{box-sizing:border-box;width:min(570px,94vw);max-height:85dvh;margin:auto;padding:16px 18px;border:1px solid #bdd0d7;border-radius:10px;color:#254557;background:#fff;box-shadow:0 12px 50px #19384c33}
    #dfRegisteredSites::backdrop{background:#253c4c55}
    #dfRegisteredSites header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:12px}
    #dfRegisteredSites h2{margin:0;font-size:20px}
    #dfRegisteredSites label{display:grid;gap:5px;font-size:13px}
    #dfRegisteredSites input{width:100%;height:36px;box-sizing:border-box;border:1px solid #b3c7d2;border-radius:5px;padding:4px 8px;font:inherit}
    #dfRegisteredSites p{font-size:13px;margin:9px 0;color:#496779}
    #dfRegisteredSites .registered-site-list{max-height:53dvh;overflow:auto}
    #dfRegisteredSites .registered-site-list button{display:block;box-sizing:border-box;width:100%;padding:9px 4px;border:0;border-top:1px solid #d9e4e9;background:white;color:inherit;font:inherit;text-align:left;cursor:pointer}
    #dfRegisteredSites .registered-site-list button:hover,#dfRegisteredSites .registered-site-list button:focus-visible{background:#eff6f9}
    #dfRegisteredSites small{display:block;margin-top:2px;color:#576e80;font-size:12px}
  `;
  document.head.append(style);
  trigger.addEventListener('click',()=>void open());
  document.addEventListener('df:menu-permissions-changed',permissions);
  const editorModal=document.getElementById('companyModal');
  if(editorModal)new MutationObserver(()=>{if(editorModal.hidden)openedEditor=null;}).observe(editorModal,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(permissions).observe(document.body,{attributes:true,attributeFilter:['class']});
  permissions();
})();
