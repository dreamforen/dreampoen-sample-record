/* Beta451: reuse schedule synthesis only inside one synchronous render.
 * The next user event, async callback or account/data replacement always reads
 * a fresh list. No persistent cache, server request or record mutation. */
(function(global){
 'use strict';
 if(global.DF_SCHEDULE_RENDER_BATCH)return;
 let depth=0,memo=null;
 const renderNames=['scheduleRenderAll','scheduleRenderCalendar','scheduleRenderDay','dfV89LiveRefreshSchedule'];
 function context(){
  let state,api,identity;
  try{state=typeof companyState!=='undefined'?companyState:null;}catch(_){}
  try{api=typeof dfSupabase!=='undefined'?dfSupabase:null;}catch(_){}
  try{identity=typeof dfCloudUser!=='undefined'?String(dfCloudUser?.id||''):'';}catch(_){}
  return {state,db:state?.db,rows:state?.db?.Schedules,companies:state?.db?.Companies,scope:state?.contractCompanies,api,identity};
 }
 function same(a,b){return a&&b&&a.state===b.state&&a.db===b.db&&a.rows===b.rows&&a.companies===b.companies&&a.scope===b.scope&&a.api===b.api&&a.identity===b.identity;}
 function carry(original,wrapped){
  for(const key of Reflect.ownKeys(original)){
   if(['length','name','prototype','arguments','caller'].includes(key))continue;
   try{Object.defineProperty(wrapped,key,Object.getOwnPropertyDescriptor(original,key));}catch(_){}
  }
  Object.defineProperty(wrapped,'__dfScheduleRenderBatch',{value:true,configurable:true});return wrapped;
 }
 function install(){
  const originalItems=global.scheduleItems;
  if(typeof originalItems==='function'&&!originalItems.__dfScheduleRenderBatch){
   global.scheduleItems=carry(originalItems,function dfV451ScheduleItems(){
    if(!depth)return originalItems.apply(this,arguments);
    const before=context();if(memo&&same(memo.context,before))return memo.rows;
    const rows=originalItems.apply(this,arguments),after=context();
    memo=Array.isArray(rows)&&same(before,after)?{context:after,rows}:null;
    return rows;
   });
  }
  for(const name of renderNames){
   const original=global[name];if(typeof original!=='function'||original.__dfScheduleRenderBatch)continue;
   global[name]=carry(original,function dfV451ScheduleRender(){
    if(!depth)memo=null;depth++;
    try{return original.apply(this,arguments);}finally{depth--;if(!depth)memo=null;}
   });
  }
 }
 global.DF_SCHEDULE_RENDER_BATCH=Object.freeze({version:'451',install});
 // Install before DOMContentLoaded: initial calendar setup is also batched.
 install();
})(typeof window!=='undefined'?window:globalThis);
