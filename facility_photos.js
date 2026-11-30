/* Beta449: on-demand facility photos; never changes company/facility records. */
(function(window,document){
 'use strict';
 if(window.DF_FACILITY_PHOTOS)return;
 const contexts=new Map();let sequence=0,active=null,dialog=null,pruneQueued=false;
 const str=v=>String(v??'');
 const esc=v=>str(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const client=()=>typeof dfSupabase!=='undefined'?dfSupabase:null;
 const user=()=>typeof dfCloudUser!=='undefined'?dfCloudUser:null;
 const can=action=>!!user()?.id&&typeof dfMenuCan==='function'&&dfMenuCan('company',action,true);
 const requirePermission=action=>typeof dfMenuRequire==='function'&&dfMenuRequire('company',action,true);
 const attrs=action=>' data-df-menu-module="company" data-df-menu-action="'+action+'" data-df-menu-legacy="true"';
 function controls(key){return '<span class="df-fp-card-actions"><button type="button" class="company-btn secondary" data-df-fp-action="upload" data-df-fp-key="'+key+'"'+attrs('upload')+'>사진등록</button><button type="button" class="company-btn secondary" data-df-fp-action="preview" data-df-fp-key="'+key+'"'+attrs('view')+'>미리보기</button></span>';}
 function pruneContexts(){
  if(pruneQueued)return;pruneQueued=true;
  Promise.resolve().then(()=>{pruneQueued=false;const live=new Set(Array.from(document.querySelectorAll('#companyModalBody [data-df-fp-key]'),el=>el.dataset.dfFpKey));for(const key of contexts.keys())if(!live.has(key))contexts.delete(key);});
 }
 function install(){
  const card=window.dfV75FacilityCard;
  if(typeof card==='function'&&!card.__facilityPhotos){
   const wrapped=function(f,i,c){
    const html=card.apply(this,arguments);if(!c||!f)return html;
    const key='fp'+(++sequence);contexts.set(key,{company:c,facility:f});pruneContexts();
    return html.replace(/(<button\b[^>]*\bdata-v75-fac-remove=(?:"[^"]*"|'[^']*')[^>]*>)/,controls(key)+'$1');
   };
   wrapped.__facilityPhotos=true;wrapped.__halfyearProfileHook=card.__halfyearProfileHook;window.dfV75FacilityCard=wrapped;
  }
  // Limit retained draft references to the open editor. No draft values are changed.
  const editor=window.dfV75OpenCompanyEditor;
  if(typeof editor==='function'&&!editor.__facilityPhotos){
   const wrapped=function(){if(active&&!active.busy)close();contexts.clear();return editor.apply(this,arguments);};
   wrapped.__facilityPhotos=true;wrapped.__halfyearProfileHook=editor.__halfyearProfileHook;window.dfV75OpenCompanyEditor=wrapped;
  }
 }
 function ensureDialog(){
  if(dialog)return dialog;
  dialog=document.createElement('div');dialog.id='dfFacilityPhotos';dialog.className='df-fp-backdrop';dialog.hidden=true;dialog.setAttribute('data-df-modal-root','');
  dialog.innerHTML='<section class="df-fp-dialog" role="dialog" aria-modal="true" aria-labelledby="dfFpTitle" aria-describedby="dfFpFacility"><header class="df-fp-header"><div><h2 id="dfFpTitle">시설 사진</h2><p id="dfFpFacility"></p></div><button type="button" class="df-fp-close" data-df-fp-close aria-label="사진 창 닫기">×</button></header><div class="df-fp-body"><div class="df-fp-toolbar"><span data-df-fp-count>0 / 2장</span><button type="button" class="company-btn primary" data-df-fp-pick'+attrs('upload')+'>사진 선택</button><input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple hidden data-df-fp-input></div><p class="df-fp-message" data-df-fp-message role="status" aria-live="polite"></p><div class="df-fp-gallery" data-df-fp-gallery></div><div class="df-fp-full" data-df-fp-full hidden><button type="button" class="company-btn secondary" data-df-fp-back>목록으로</button><img alt="시설 사진 확대" data-df-fp-full-image></div></div><footer class="df-fp-footer"><span>최대 2장 · JPG, PNG, WEBP</span><button type="button" class="company-btn secondary" data-df-fp-refresh>새로고침</button><button type="button" class="company-btn secondary" data-df-fp-close>닫기</button></footer></section>';
  document.body.appendChild(dialog);
  dialog.querySelectorAll('[data-df-fp-close]').forEach(el=>el.addEventListener('click',close));
  dialog.querySelector('[data-df-fp-pick]').addEventListener('click',()=>{if(!ready()||active.busy||!requirePermission('upload'))return;const input=dialog.querySelector('[data-df-fp-input]');input.value='';input.click();});
  dialog.querySelector('[data-df-fp-input]').addEventListener('change',event=>{const files=Array.from(event.target.files||[]);event.target.value='';if(files.length)void upload(files);});
  dialog.querySelector('[data-df-fp-refresh]').addEventListener('click',()=>{if(ready()&&!active.busy)void load(active);});
  dialog.querySelector('[data-df-fp-back]').addEventListener('click',showGallery);
  dialog.addEventListener('click',event=>{
   const button=event.target.closest('[data-df-fp-enlarge],[data-df-fp-remove]');if(!button||!ready()||active.busy)return;
   const row=active.rows.find(row=>str(row.id)===button.dataset.dfFpEnlarge||str(row.id)===button.dataset.dfFpRemove);if(!row)return;
   if(button.hasAttribute('data-df-fp-remove'))void remove(row);else enlarge(row);
  });
  dialog.addEventListener('keydown',event=>{
   if(event.key!=='Tab')return;
   const focusable=Array.from(dialog.querySelectorAll('button:not(:disabled),a[href],input:not([hidden]):not(:disabled)')).filter(el=>!el.hidden&&!el.closest('[hidden]'));
   const first=focusable[0],last=focusable.at(-1);if(!first)return;
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  return dialog;
 }
 function ready(session=active){
  if(!session||session!==active)return false;
  if(client()!==session.client||str(user()?.id)!==session.userId){
   if(!session.busy)close();else message('로그인이 변경되었습니다. 현재 창을 닫고 다시 열어주세요.',true);return false;
  }
  return true;
 }
 function message(text,error=false){const el=dialog.querySelector('[data-df-fp-message]');el.textContent=text;el.classList.toggle('df-fp-error',error);}
 function busy(session,value){
  session.busy=value;dialog.setAttribute('aria-busy',String(value));
  dialog.querySelectorAll('button').forEach(el=>el.disabled=value);
  if(!value){dialog.querySelector('[data-df-fp-pick]').disabled=!session.target||session.rows.length>=2||!can('upload');dialog.querySelectorAll('[data-df-fp-remove]').forEach(el=>el.disabled=!can('delete'));}
 }
 function showGallery(){
  dialog.querySelector('[data-df-fp-full]').hidden=true;dialog.querySelector('[data-df-fp-gallery]').hidden=false;
  dialog.classList.remove('df-fp-expanded');dialog.querySelector('[data-df-fp-full-image]').removeAttribute('src');
 }
 function render(session){
  if(!ready(session))return;
  showGallery();dialog.querySelector('[data-df-fp-count]').textContent=session.rows.length+' / 2장';
  dialog.querySelector('[data-df-fp-gallery]').innerHTML=session.rows.length?session.rows.map((row,index)=>'<article class="df-fp-photo"><button type="button" class="df-fp-thumbnail" data-df-fp-enlarge="'+esc(row.id)+'" aria-label="사진 '+(index+1)+' 확대"><img src="'+esc(session.urls.get(row.id)||'')+'" alt="'+esc(row.file_name||'시설 사진 '+(index+1))+'"></button><div class="df-fp-photo-caption"><span title="'+esc(row.file_name)+'">'+esc(row.file_name||'시설 사진 '+(index+1))+'</span><button type="button" data-df-fp-remove="'+esc(row.id)+'"'+attrs('delete')+'>삭제</button></div></article>').join(''):'<p class="df-fp-empty">등록된 사진이 없습니다.</p>';
  dialog.querySelectorAll('.df-fp-thumbnail img').forEach(img=>img.addEventListener('error',()=>{img.alt='사진을 불러오지 못했습니다. 새로고침해주세요.';}));
  busy(session,false);
 }
 function enlarge(row){
  if(!requirePermission('view'))return;
  const url=active.urls.get(row.id);if(!url)return;
  const img=dialog.querySelector('[data-df-fp-full-image]');img.src=url;img.alt=row.file_name||'시설 사진';
  dialog.querySelector('[data-df-fp-full]').hidden=false;dialog.querySelector('[data-df-fp-gallery]').hidden=true;dialog.classList.add('df-fp-expanded');dialog.querySelector('[data-df-fp-back]').focus();
 }
 async function load(session){
  busy(session,true);message('사진을 불러오는 중입니다.');
  try{
   if(!session.target)session.target=await session.store.resolve(session.company,session.facility);
   const rows=await session.store.list(session.target);if(!ready(session))return;
   const urls=new Map();await Promise.all(rows.map(async row=>urls.set(row.id,await session.store.signed(session.target,row))));
   if(!ready(session))return false;session.rows=rows;session.urls=urls;render(session);message(rows.length?'사진을 누르면 크게 볼 수 있습니다.':'사진 선택을 눌러 등록해주세요.');return true;
  }catch(error){if(ready(session)){message(error.message||str(error),true);busy(session,false);}return false;}
  finally{session.busy=false;if(session===active)busy(session,false);}
 }
 async function open(context,trigger,action){
  if(active?.busy||!requirePermission(action==='upload'?'upload':'view'))return;
  if(!client()||!user()?.id){window.alert('온라인 DB 로그인 후 이용해주세요.');return;}
  if(document.getElementById('v75CompanySave')?.disabled){window.alert('업체 저장이 끝난 뒤 사진을 등록해주세요.');return;}
  ensureDialog();
  const session={...context,client:client(),userId:str(user().id),trigger,target:null,rows:[],urls:new Map(),busy:false};
  active=session;
  try{session.store=window.DF_FACILITY_PHOTO_STORE.create({client:session.client,userId:session.userId,isCurrent:()=>session===active&&client()===session.client&&str(user()?.id)===session.userId,can});}
  catch(error){active=null;window.alert('사진 기능을 열지 못했습니다. 새로고침 후 다시 시도해주세요.\n'+(error.message||str(error)));return;}
  const card=trigger.closest('[data-v75-facility]');
  const name=card?.querySelector('[data-f="FacilityName"]')?.value||context.facility.FacilityName||context.facility.PreventionFacility||'시설';
  const companyName=document.querySelector('#companyModalBody [data-v75-base="Name"]')?.value||context.company.Name||'';
  dialog.querySelector('#dfFpFacility').textContent=[companyName,name].filter(Boolean).join(' · ');dialog.querySelector('[data-df-fp-gallery]').innerHTML='';showGallery();dialog.hidden=false;
  dialog.querySelector('[data-df-fp-count]').textContent='0 / 2장';await load(session);
  if(ready(session))dialog.querySelector(action==='upload'?'[data-df-fp-pick]':'[data-df-fp-close]').focus();
 }
 function close(){
  if(!active||active.busy)return;
  const trigger=active.trigger;active=null;dialog.hidden=true;dialog.querySelector('[data-df-fp-gallery]').innerHTML='';showGallery();if(trigger?.isConnected)trigger.focus();
 }
 async function optimize(file){
  await window.DF_FACILITY_PHOTO_STORE.validateImage(file);
  // Small images retain their original bytes; large camera photos are reduced
  // before transfer so opening a facility never loads full camera originals.
  let bitmap;
  if(typeof window.createImageBitmap==='function')bitmap=await window.createImageBitmap(file);
  else bitmap=await new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{URL.revokeObjectURL(url);resolve(img);};img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('이미지 파일을 읽지 못했습니다.'));};img.src=url;});
  try{
   const width=bitmap.width||bitmap.naturalWidth,height=bitmap.height||bitmap.naturalHeight;
   if(!width||!height||width*height>100000000)throw Error('사진 크기가 너무 큽니다. 크기를 줄여 다시 선택해주세요.');
   if(Math.max(width,height)<=1800&&file.size<=1024*1024)return file;
   const scale=Math.min(1,1800/Math.max(width,height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('사진 크기를 조절하지 못했습니다.');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.86));if(!blob)throw Error('사진 변환에 실패했습니다.');
   return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified});
  }finally{bitmap.close?.();}
 }
 async function upload(files){
  if(!ready()||active.busy||!active.target||!requirePermission('upload'))return;
  const session=active;
  if(files.length>2-session.rows.length){message('시설마다 사진은 최대 2장까지 등록할 수 있습니다.',true);return;}
  busy(session,true);let saved=0,failure=null;
  try{
   // Validate every selected image before uploading the first one.
   for(const file of files)await window.DF_FACILITY_PHOTO_STORE.validateImage(file);
   for(const file of files){
    message('사진 등록 중… '+(saved+1)+' / '+files.length);const optimized=await optimize(file);if(!ready(session))throw Error('로그인이 변경되었습니다.');
    await session.store.upload(session.target,optimized);saved++;
   }
  }catch(error){failure=error;}
  finally{
   session.busy=false;
   if(ready(session)){const loaded=await load(session);if(ready(session)&&(failure||loaded))message(failure?(saved?saved+'장은 등록되었습니다. ':'')+(failure.message||str(failure)):'사진 '+saved+'장을 등록했습니다.',!!failure);}
  }
 }
 async function remove(row){
  if(!ready()||active.busy||!requirePermission('delete'))return;
  if(!window.confirm('이 시설의 사진을 삭제할까요?\n'+str(row.file_name)))return;
  const session=active;busy(session,true);message('사진 삭제 중…');let failure=null;
  try{await session.store.remove(session.target,row);}catch(error){failure=error;}
  finally{session.busy=false;if(ready(session)){const loaded=await load(session);if(ready(session)&&(failure||loaded))message(failure?failure.message:'사진을 삭제했습니다.',!!failure);}}
 }
 document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('[data-df-fp-action]');if(!trigger||trigger.disabled||!document.getElementById('companyModalBody')?.contains(trigger))return;
  const context=contexts.get(trigger.dataset.dfFpKey);if(!context)return;event.preventDefault();void open(context,trigger,trigger.dataset.dfFpAction);
 });
 document.addEventListener('df:menu-permissions-changed',()=>{if(active&&!active.busy&&ready())busy(active,false);});
 window.DF_FACILITY_PHOTOS=Object.freeze({version:'449',install});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})(window,document);
