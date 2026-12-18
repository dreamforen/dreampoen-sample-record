/* 출장일정표 (v120.75) — 일정관리 화면에 [출장일정표] 버튼 하나를 넣고, 새 창이 이 창의 로그인을 쓸 수 있게 이어 준다.
   일정관리의 달력·일정등록 기능은 건드리지 않는다. */
(function(){
  'use strict';
  window.DFTripPlanBridge=Object.freeze({
    client:()=>{try{return typeof dfSupabase!=='undefined'?dfSupabase:null;}catch(_){return null;}},
    user:()=>{try{return typeof dfCloudUser!=='undefined'?dfCloudUser:null;}catch(_){return null;}}
  });
  let popup=null;
  function openPlan(){
    try{if(popup&&!popup.closed){popup.focus();return;}}catch(_){}
    popup=window.open('trip_plan.html?v=1','dfTripPlan','width=1720,height=960,resizable=yes,scrollbars=yes');
    if(!popup)window.alert('새 창이 차단되었습니다. 주소창 오른쪽의 팝업 차단을 풀고 다시 눌러주세요.');
  }
  function mount(){
    const tabs=document.querySelector('#dfViewSchedule .schedule-inner-tabs');
    if(!tabs||document.getElementById('scheduleTabTripPlan'))return;
    const button=document.createElement('button');
    button.type='button';button.id='scheduleTabTripPlan';button.className='company-btn secondary';button.style.marginLeft='auto';
    button.textContent='출장일정표 (새 창)';button.title='엑셀처럼 칸에 바로 적는 월별 출장일정표를 새 창으로 엽니다';
    button.addEventListener('click',openPlan);
    tabs.append(button);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
