/* v120.94 자료실에서 연 시료채취기록을 기록지 화면에서 바로 넘겨 보는 이동 막대.
   기록을 여는 일은 자료실 [열기]와 같은 함수를 그대로 부른다. 저장·연동 방식은 건드리지 않는다. */
(function(global,document){
  'use strict';
  if(global.DF_REPOSITORY_HOP)return;
  const state={list:[],current:'',pending:'',busy:false,watch:null,picker:null};
  const text=value=>String(value??'').trim();
  const esc=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function rows(){try{return typeof dfRepositoryRows!=='undefined'&&Array.isArray(dfRepositoryRows)?dfRepositoryRows:[];}catch(error){return [];}}
  function usable(row){return !!row&&row.hidden!==true&&!!row.measurement_data&&!row.measurement_data.deleted&&!row.measurement_data._deleted;}
  function info(receipt){
    const row=rows().find(item=>text(item.receipt_no)===receipt)||{};
    return {receipt,company:text(row.company_name),facility:text(row.facility_name),date:text(row.measure_date),id:text(row.measurement_data&&row.measurement_data.id)};
  }
  function visibleList(){return [...document.querySelectorAll('#dfRepositoryList [data-repo-open-measure]')].map(button=>text(button.dataset.repoOpenMeasure)).filter(Boolean);}
  function sampleView(){return document.getElementById('dfViewSample');}
  function sampleShown(){const view=sampleView();return !!view&&!view.hidden&&getComputedStyle(view).display!=='none';}
  // 지금 기록지에 열려 있는 기록이 이 접수번호인지
  function isActive(receipt){
    if(!receipt||!sampleShown())return false;
    if(text(document.getElementById('receiptNo')?.value)===receipt)return true;
    let id='';try{id=typeof currentRecordId!=='undefined'?text(currentRecordId):'';}catch(error){}
    return !!id&&id===info(receipt).id;
  }
  function style(){
    if(document.getElementById('dfRepositoryHopStyle'))return;
    const node=document.createElement('style');node.id='dfRepositoryHopStyle';
    node.textContent=`@media screen{
#dfRepositoryHop{box-sizing:border-box;max-width:980px;margin:10px auto 0;display:flex;align-items:center;gap:10px;padding:8px 10px;background:#fff;border:1px solid #475a74;color:#1c2b3a;font-size:13px;line-height:1.4}
#dfRepositoryHop button{box-sizing:border-box;height:34px;padding:0 12px;border:1px solid #475a74;border-radius:0;background:#fff;color:#111;font:700 13px/1 inherit;cursor:pointer;white-space:nowrap}
#dfRepositoryHop button:disabled{opacity:.45;cursor:default}
#dfRepositoryHop button:focus-visible,.df-hop-pop input:focus-visible{outline:2px solid #7fa7cf;outline-offset:1px}
#dfRepositoryHop .df-hop-back{background:#194f80;color:#fff}
#dfRepositoryHop .df-hop-now{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#dfRepositoryHop .df-hop-now small{color:#5b6b7d;margin-right:8px;font-size:12px}
#dfRepositoryHop .df-hop-now b{font-weight:700}
#dfRepositoryHop .df-hop-step{display:flex;align-items:center;gap:8px;color:#5b6b7d;white-space:nowrap}
#dfRepositoryHop .df-hop-pick{position:relative;padding-right:30px}
#dfRepositoryHop .df-hop-pick::after{content:"";position:absolute;right:12px;top:11px;width:6px;height:6px;border-right:1.5px solid #475a74;border-bottom:1.5px solid #475a74;transform:rotate(45deg)}
.df-hop-pop{position:fixed;z-index:5000;box-sizing:border-box;width:440px;max-width:calc(100vw - 16px);padding:8px;background:#fff;border:1px solid #475a74;box-shadow:0 12px 30px rgba(20,40,70,.18);color:#1c2b3a;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR","Malgun Gothic",sans-serif}
.df-hop-pop input{box-sizing:border-box;display:block;width:100%;height:36px;margin-bottom:6px;padding:0 10px;border:1px solid #b8c4d2;border-radius:0;background:#fff;color:inherit;font:inherit}
.df-hop-pop .df-hop-list{max-height:300px;overflow-y:auto}
.df-hop-pop .df-hop-opt{display:grid;grid-template-columns:104px 1fr auto;gap:10px;align-items:center;padding:7px 10px;cursor:pointer}
.df-hop-pop .df-hop-opt span:first-child{color:#5b6b7d;font-variant-numeric:tabular-nums}
.df-hop-pop .df-hop-opt div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.df-hop-pop .df-hop-opt em{font-style:normal;color:#8492a3;font-size:12px}
.df-hop-pop .df-hop-opt-active{background:#eef3f9}
.df-hop-pop .df-hop-opt-current{font-weight:700}
.df-hop-pop .df-hop-none,.df-hop-pop .df-hop-more{padding:10px;color:#8492a3}
#dfRepositoryList .df-hop-flash{outline:2px solid #194f80;outline-offset:2px}
}
@media screen and (max-width:760px){#dfRepositoryHop{flex-wrap:wrap}#dfRepositoryHop .df-hop-now{flex-basis:100%;order:3;white-space:normal}}
@media print{#dfRepositoryHop,.df-hop-pop{display:none!important}}`;
    document.head.append(node);
  }
  function bar(){
    let node=document.getElementById('dfRepositoryHop');const view=sampleView();if(!view)return null;
    if(!node){
      style();node=document.createElement('nav');node.id='dfRepositoryHop';node.setAttribute('aria-label','자료실에서 연 기록');
      node.addEventListener('click',event=>{
        const button=event.target.closest('button');if(!button||button.disabled)return;
        if(button.hasAttribute('data-hop-back'))back();
        else if(button.hasAttribute('data-hop-prev'))step(-1);
        else if(button.hasAttribute('data-hop-next'))step(1);
        else if(button.hasAttribute('data-hop-pick'))togglePicker(button);
      });
    }
    if(node.parentNode!==view||view.firstElementChild!==node)view.prepend(node);
    return node;
  }
  function paint(){
    const active=!!state.current&&isActive(state.current);
    const node=active?bar():document.getElementById('dfRepositoryHop');
    if(!active){if(node)node.hidden=true;if(!state.pending&&!state.busy)closePicker();return;}
    const now=info(state.current),index=state.list.indexOf(state.current),total=state.list.length;
    node.hidden=false;
    node.innerHTML=`<button type="button" class="df-hop-back" data-hop-back>← 자료실</button><div class="df-hop-now"><small>자료실에서 연 기록</small><b>${esc(now.receipt)}</b>${[now.company,now.facility].filter(Boolean).map(value=>' · '+esc(value)).join('')}</div><div class="df-hop-step"><button type="button" data-hop-prev aria-label="이전 기록" ${state.busy||index<=0?'disabled':''}>‹ 이전</button><span>${index>=0?index+1:'-'} / ${total}</span><button type="button" data-hop-next aria-label="다음 기록" ${state.busy||index<0||index>=total-1?'disabled':''}>다음 ›</button></div><button type="button" class="df-hop-pick" data-hop-pick aria-haspopup="listbox" aria-expanded="${state.picker?'true':'false'}" ${state.busy?'disabled':''}>${state.busy?'여는 중…':'다른 기록 고르기'}</button>`;
  }
  // 기록지에 그 기록이 실제로 열릴 때까지 잠깐만 지켜본다. 계속 도는 타이머는 두지 않는다.
  function expect(receipt){
    state.pending=receipt;clearInterval(state.watch);let tries=0;
    state.watch=setInterval(()=>{
      tries+=1;
      if(isActive(receipt)){clearInterval(state.watch);state.watch=null;state.pending='';state.current=receipt;if(!state.list.includes(receipt))state.list=[receipt];paint();}
      else if(tries>=80){clearInterval(state.watch);state.watch=null;state.pending='';paint();}
    },250);
  }
  async function go(receipt){
    if(state.busy||!receipt||receipt===state.current)return;
    closePicker();state.busy=true;paint();
    try{
      const archive=global.DF_COMPANY_ARCHIVE;
      const opened=archive&&typeof archive.openMeasurement==='function'?await archive.openMeasurement(receipt):typeof dfRepositoryOpenMeasurement==='function'?dfRepositoryOpenMeasurement(receipt):false;
      if(opened!==false)expect(receipt);
    }catch(error){console.warn('자료실 기록을 열지 못했습니다.',error);}
    finally{state.busy=false;paint();}
  }
  function step(delta){const index=state.list.indexOf(state.current);if(index<0)return;const next=state.list[index+delta];if(next)go(next);}
  function back(){
    const receipt=state.current;closePicker();
    if(global.DF_NAVIGATION_GUARD&&typeof global.DF_NAVIGATION_GUARD.navigate==='function')global.DF_NAVIGATION_GUARD.navigate('repository');
    else document.querySelector('.df-nav-item[data-view="repository"]')?.click();
    let tries=0;const timer=setInterval(()=>{
      tries+=1;const folder=[...document.querySelectorAll('#dfRepositoryList [data-repo-receipt]')].find(node=>text(node.dataset.repoReceipt)===receipt);
      if(folder&&folder.offsetParent!==null){clearInterval(timer);folder.scrollIntoView({block:'center'});folder.classList.add('df-hop-flash');setTimeout(()=>folder.classList.remove('df-hop-flash'),1800);}
      else if(tries>=20)clearInterval(timer);
    },150);
  }
  function closePicker(focusButton){
    const current=state.picker;if(!current)return;state.picker=null;current.node.remove();
    document.removeEventListener('mousedown',current.outside,true);global.removeEventListener('resize',current.dismiss);global.removeEventListener('scroll',current.scrolled,true);
    const button=document.querySelector('#dfRepositoryHop [data-hop-pick]');if(button){button.setAttribute('aria-expanded','false');if(focusButton)button.focus();}
  }
  function search(query){
    const lower=query.toLowerCase();
    return rows().filter(usable).filter(row=>[row.receipt_no,row.company_name,row.facility_name].join(' ').toLowerCase().includes(lower))
      .sort((a,b)=>text(b.measure_date).localeCompare(text(a.measure_date))||text(b.receipt_no).localeCompare(text(a.receipt_no))).map(row=>text(row.receipt_no));
  }
  function togglePicker(button){
    if(state.picker){closePicker(true);return;}
    const node=document.createElement('div');node.className='df-hop-pop';node.setAttribute('role','dialog');node.setAttribute('aria-label','다른 기록 고르기');
    node.innerHTML='<input type="text" autocomplete="off" aria-label="접수번호, 업체, 시설로 찾기" placeholder="접수번호, 업체, 시설로 찾기"><div class="df-hop-list" role="listbox"></div>';
    document.body.append(node);
    const find=node.querySelector('input'),listNode=node.querySelector('.df-hop-list');let shown=[],active=0,found=[];
    const draw=()=>{
      const query=text(find.value);found=query?search(query):state.list.slice();shown=found.slice(0,60);
      active=Math.max(0,Math.min(active,shown.length-1));
      listNode.innerHTML=shown.length?shown.map((receipt,index)=>{const item=info(receipt),current=receipt===state.current;return `<div class="df-hop-opt${index===active?' df-hop-opt-active':''}${current?' df-hop-opt-current':''}" role="option" aria-selected="${current}" data-hop-option="${index}"><span>${esc(receipt)}</span><div>${esc([item.company,item.facility].filter(Boolean).join(' · '))}</div><em>${current?'지금 보는 기록':esc(item.date.slice(5))}</em></div>`;}).join('')+(found.length>shown.length?`<div class="df-hop-more">${found.length-shown.length}건이 더 있습니다. 검색어를 더 적어 주세요.</div>`:''):'<div class="df-hop-none">찾는 기록이 없습니다.</div>';
      listNode.querySelector('.df-hop-opt-active')?.scrollIntoView?.({block:'nearest'});
    };
    const choose=receipt=>{if(!receipt)return;if(text(find.value))state.list=found.slice();go(receipt);};
    find.oninput=()=>{active=0;draw();};
    find.onkeydown=event=>{
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(shown.length){active=(active+(event.key==='ArrowDown'?1:shown.length-1))%shown.length;draw();}}
      else if(event.key==='Enter'){event.preventDefault();choose(shown[active]);}
      else if(event.key==='Escape'){event.preventDefault();closePicker(true);}
    };
    listNode.onclick=event=>{const option=event.target.closest('[data-hop-option]');if(option)choose(shown[Number(option.dataset.hopOption)]);};
    const place=()=>{
      const rect=button.getBoundingClientRect(),width=node.offsetWidth;
      node.style.left=Math.max(8,Math.min(rect.right-width,global.innerWidth-width-8))+'px';node.style.top=(rect.bottom+6)+'px';
      listNode.style.maxHeight=Math.max(140,Math.min(300,global.innerHeight-rect.bottom-70))+'px';
    };
    state.picker={node,dismiss:()=>closePicker(),outside:event=>{if(!node.contains(event.target)&&!button.contains(event.target))closePicker();},scrolled:event=>{if(node.contains(event.target))return;const rect=button.getBoundingClientRect();if(rect.bottom<0||rect.top>global.innerHeight)closePicker();else place();}};
    document.addEventListener('mousedown',state.picker.outside,true);global.addEventListener('resize',state.picker.dismiss);global.addEventListener('scroll',state.picker.scrolled,true);
    button.setAttribute('aria-expanded','true');active=Math.max(0,state.list.indexOf(state.current));place();draw();find.focus({preventScroll:true});
  }
  // 자료실에서 (측정) [열기]를 누른 순간의 목록 순서를 기억한다.
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('#dfRepositoryList [data-repo-open-measure]');
    if(button){const receipt=text(button.dataset.repoOpenMeasure);if(receipt){state.list=visibleList();if(!state.list.includes(receipt))state.list.unshift(receipt);expect(receipt);}return;}
    // 다른 조작으로 기록지 내용이 바뀌면 막대를 다시 맞춘다.
    if(state.current&&!event.target.closest?.('#dfRepositoryHop,.df-hop-pop')){setTimeout(paint,300);setTimeout(paint,1500);}
  },true);
  document.addEventListener('change',()=>{if(state.current)setTimeout(paint,300);},true);
  global.addEventListener('dreampoen:record-saved',()=>{if(state.current)setTimeout(paint,300);});
  global.DF_REPOSITORY_HOP={state,paint,go};
})(window,document);
