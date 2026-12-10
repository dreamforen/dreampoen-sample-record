/* 견적서·거래명세서 목록: 상태 탭 (기존 상태 선택칸을 그대로 조작 — 조회 로직은 건드리지 않음) */
(function(){
  'use strict';
  function build(prefix){
    var select=document.getElementById('dfSales'+prefix+'Status');
    if(!select||select.dataset.tabsReady)return;
    select.dataset.tabsReady='1';
    var bar=document.createElement('div');
    bar.className='df-sales-tabs';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','상태별 보기');
    Array.prototype.forEach.call(select.options,function(opt){
      var b=document.createElement('button');
      b.type='button';b.setAttribute('role','tab');b.dataset.value=opt.value;
      b.textContent=opt.value==='all'?'전체':opt.textContent;
      b.addEventListener('click',function(){
        if(select.value===opt.value)return;
        select.value=opt.value;
        select.dispatchEvent(new Event('input',{bubbles:true}));
        select.dispatchEvent(new Event('change',{bubbles:true}));
        paint();
      });
      bar.appendChild(b);
    });
    function paint(){
      Array.prototype.forEach.call(bar.children,function(b){
        var on=b.dataset.value===select.value;
        b.classList.toggle('on',on);b.setAttribute('aria-selected',on?'true':'false');
      });
    }
    select.addEventListener('change',paint);
    select.classList.add('df-sales-status-select');
    select.parentNode.parentNode.insertBefore(bar,select.parentNode.nextSibling);
    paint();
  }
  function init(){build('Quote');build('Statement');}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
