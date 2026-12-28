/* v120.98 성적서를 쓰다가 업체현황의 그 업체 정보를 바로 고치고 돌아오는 연결.
   업체정보 창은 업체현황에 있는 기존 창을 그대로 연다. 저장 방식은 건드리지 않는다. */
(function(global,document){
  'use strict';
  if(global.DF_REPORT_COMPANY_JUMP)return;
  const state={active:null,timer:null,closeTimer:null,observer:null};
  const text=value=>String(value??'').trim();
  const esc=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function companies(){try{return typeof companyState!=='undefined'&&companyState&&companyState.db&&Array.isArray(companyState.db.Companies)?companyState.db.Companies:[];}catch(error){return [];}}
  function shown(id){const view=document.getElementById(id);return !!view&&!view.hidden&&getComputedStyle(view).display!=='none';}
  function modal(){return document.getElementById('companyModal');}
  function modalOpen(){const node=modal();return !!node&&!node.hidden&&getComputedStyle(node).display!=='none';}
  function navigate(view){
    if(global.DF_NAVIGATION_GUARD&&typeof global.DF_NAVIGATION_GUARD.navigate==='function')return global.DF_NAVIGATION_GUARD.navigate(view);
    document.querySelector('.df-nav-item[data-view="'+view+'"]')?.click();
  }
  function style(){
    if(document.getElementById('dfReportCompanyJumpStyle'))return;
    const node=document.createElement('style');node.id='dfReportCompanyJumpStyle';
    node.textContent=`@media screen{
#dfReportCompanyJump{position:fixed;left:16px;bottom:16px;z-index:150000;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 32px);padding:7px 8px 7px 14px;background:#1d2a24;color:#fff;border-radius:999px;box-shadow:0 8px 24px rgba(20,30,25,.28);font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR","Malgun Gothic",sans-serif}
#dfReportCompanyJump span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#dfReportCompanyJump button{flex:none;height:30px;padding:0 14px;border:0;border-radius:999px;background:#fff;color:#1d2a24;font:600 13px/1 inherit;cursor:pointer}
#dfReportCompanyJump button:focus-visible{outline:2px solid #9cc3ac;outline-offset:2px}
#companyModalBody .df-jump-focus{outline:2px solid #285d42;outline-offset:3px;border-radius:6px}
}
@media print{#dfReportCompanyJump{display:none!important}}`;
    document.head.append(node);
  }
  function pill(){
    let node=document.getElementById('dfReportCompanyJump');
    if(!state.active){if(node)node.remove();return;}
    if(!node){style();node=document.createElement('div');node.id='dfReportCompanyJump';node.setAttribute('role','status');document.body.append(node);
      node.addEventListener('click',event=>{if(event.target.closest('button'))back(true);});}
    node.innerHTML=`<span>성적서 ${esc(state.active.receipt)}${state.active.label?' · '+esc(state.active.label):''} 작성 중</span><button type="button">← 성적서로 돌아가기</button>`;
  }
  function finish(){clearInterval(state.timer);clearTimeout(state.closeTimer);state.timer=null;state.closeTimer=null;if(state.observer){state.observer.disconnect();state.observer=null;}state.active=null;pill();}
  function back(asked){
    if(!state.active)return;
    if(asked&&modalOpen()&&!global.confirm('업체정보 창이 열려 있습니다.\n저장하지 않은 내용은 사라집니다. 성적서로 돌아갈까요?'))return;
    if(modalOpen())modal().querySelector('[data-close-company-modal]')?.click();
    finish();navigate('measurement-reports');
  }
  // 업체정보 창이 닫히면(저장 후 닫기 포함) 성적서로 돌아간다. 저장하면서 잠깐 닫혔다 다시 열리는 경우는 기다린다.
  function watchClose(){
    const node=modal();if(!node||state.observer)return;
    state.observer=new MutationObserver(()=>{
      clearTimeout(state.closeTimer);
      if(!state.active||modalOpen())return;
      state.closeTimer=setTimeout(()=>{if(state.active&&!modalOpen()&&shown('dfViewCompany'))back(false);},900);
    });
    state.observer.observe(node,{attributes:true,attributeFilter:['hidden','style','class']});
  }
  function focusFacility(ids){
    const body=document.getElementById('companyModalBody');if(!body)return;
    const card=[...body.querySelectorAll('[data-v399-facility-id]')].find(node=>ids.includes(text(node.dataset.v399FacilityId)));
    if(!card)return;
    if('open' in card)card.open=true;
    const field=card.querySelector('[data-hyp-editor-field="facility_class"]')||card;
    setTimeout(()=>{field.scrollIntoView({block:'center'});field.classList.add('df-jump-focus');if(typeof field.focus==='function')field.focus({preventScroll:true});setTimeout(()=>field.classList.remove('df-jump-focus'),2400);},120);
  }
  function open(request){
    const companyIds=(request&&request.companyIds||[]).map(text).filter(Boolean),facilityIds=(request&&request.facilityIds||[]).map(text).filter(Boolean);
    if(!companyIds.length||typeof dfV75OpenCompanyEditor!=='function'){global.alert('업체현황을 열 수 없습니다. 업체현황에서 직접 확인해주세요.');return false;}
    finish();state.active={receipt:text(request.receipt),label:text(request.label)};pill();
    if(navigate('company')===false){finish();return false;}
    let tries=0;
    state.timer=setInterval(()=>{
      tries+=1;
      if(!state.active){clearInterval(state.timer);return;}
      const company=shown('dfViewCompany')?companies().find(row=>companyIds.includes(text(row.Id))||companyIds.includes(text(row.OnlineId))):null;
      if(company){
        clearInterval(state.timer);state.timer=null;
        try{dfV75OpenCompanyEditor(company,false);}catch(error){console.warn('업체정보 창을 열지 못했습니다.',error);return;}
        focusFacility(facilityIds);setTimeout(watchClose,400);
      }else if(tries>=60){clearInterval(state.timer);state.timer=null;global.alert('업체현황에서 이 업체를 찾지 못했습니다. 목록에서 직접 찾아 주세요.\n위쪽의 [성적서로 돌아가기]로 돌아올 수 있습니다.');}
    },200);
    return true;
  }
  // 다른 화면으로 직접 옮겨 가면 돌아가기 표시를 거둔다.
  document.addEventListener('click',event=>{
    if(!state.active)return;const item=event.target.closest?.('.df-nav-item[data-view]');
    if(item&&item.dataset.view!=='company')setTimeout(()=>{if(state.active&&!shown('dfViewCompany'))finish();},400);
  },true);
  global.DF_REPORT_COMPANY_JUMP={open,back,state};
})(window,document);
