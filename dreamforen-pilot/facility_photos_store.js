/* Beta 449: exact-ID facility photos in the existing private company attachment store. */
(function(global){'use strict';
 const BUCKET='company-documents',TABLE='company_documents',MAX_SIZE=25*1024*1024;
 const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
 const PHOTO_KEY=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:png|jpg|webp)$/i;
 const clean=value=>typeof value==='string'?value.trim():value==null?'':String(value).trim();
 const error=(message,code)=>Object.assign(new Error(message),code?{code}:{});
 function fail(result,label){
  const source=result?.error;if(!source)return;
  const failure=error(label+' 실패\n'+(source.message||source.error_description||String(source)),source.code||source.error);
  failure.statusCode=source.statusCode||source.status;failure.cause=source;throw failure;
 }
 async function validateImage(file){
  if(!file||typeof file.slice!=='function'||!Number.isFinite(file.size)||file.size<=0)throw error('사진 파일을 선택해주세요.','DF_PHOTO_FILE');
  if(file.size>MAX_SIZE)throw error('사진은 한 장당 25MB 이하로 선택해주세요.','DF_PHOTO_SIZE');
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  let mime='';
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))mime='image/png';
  else if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';
  else if(bytes.length>=12&&[82,73,70,70].every((n,i)=>bytes[i]===n)&&[87,69,66,80].every((n,i)=>bytes[i+8]===n))mime='image/webp';
  const supplied=clean(file.type).toLowerCase().split(';',1)[0].trim();
  if(!mime||supplied&&supplied!==mime)throw error('PNG, JPG 또는 WEBP 사진만 등록할 수 있습니다. 파일 형식도 확인해주세요.','DF_PHOTO_TYPE');
  return {mime,size:file.size,name:clean(file.name)||'시설사진'+({'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'}[mime])};
 }
 function create({client,userId,isCurrent,can}={}){
  const identity=clean(userId),targets=new WeakSet(),busy=new Set();
  if(!client||typeof client.from!=='function'||typeof client.storage?.from!=='function')throw error('온라인 DB 연결을 확인해주세요.','DF_PHOTO_OFFLINE');
  if(!identity)throw error('로그인 후 사진을 사용할 수 있습니다.','DF_PHOTO_LOGIN');
  if(typeof isCurrent!=='function'||typeof can!=='function')throw error('사진 권한을 확인하지 못했습니다.','DF_PHOTO_PERMISSION');
  function guard(action='view'){
   if(isCurrent()===false)throw error('로그인이 변경되었습니다. 다시 열어주세요.','DF_PHOTO_SESSION');
   if(!can(action))throw error('업체 '+({view:'조회',upload:'사진등록',delete:'사진삭제'}[action]||action)+' 권한이 없습니다.','DF_PHOTO_PERMISSION');
  }
  function targetCheck(target,action='view'){
   guard(action);if(!target||!targets.has(target))throw error('사진을 연결할 시설을 다시 선택해주세요.','DF_PHOTO_TARGET');
  }
  async function request(query,label,action='view'){
   guard(action);const result=await query;guard(action);fail(result,label);return result?.data;
  }
  async function findExact(table,model,companyId){
   const id=clean(model?.Id),online=clean(model?.OnlineId);
   if(!id&&!online)throw error('업체와 시설을 먼저 저장한 뒤 다시 열어주세요.','DF_PHOTO_UNSAVED');
   const query=()=>{let q=client.from(table).select('id,legacy_id'+(table==='facilities'?',company_id':''));return companyId?q.eq('company_id',companyId):q;};
   let row;
   if(online){
    if(!UUID.test(online))throw error('저장된 업체·시설 ID를 확인해주세요.','DF_PHOTO_ID');
    row=await request(query().eq('id',online).maybeSingle(),'사진 연결 확인');
    if(row&&(clean(row.id).toLowerCase()!==online.toLowerCase()||id&&id!==clean(row.legacy_id)&&!(UUID.test(id)&&id.toLowerCase()===clean(row.id).toLowerCase())))throw error('업체·시설 연결 정보가 일치하지 않습니다. 다시 열어주세요.','DF_PHOTO_ID');
   }else{
    row=await request(query().eq('legacy_id',id).maybeSingle(),'사진 연결 확인');
    if(!row&&UUID.test(id))row=await request(query().eq('id',id).maybeSingle(),'사진 연결 확인');
    if(row&&clean(row.legacy_id)!==id&&!(UUID.test(id)&&id.toLowerCase()===clean(row.id).toLowerCase()))throw error('업체·시설 연결 정보가 일치하지 않습니다. 다시 열어주세요.','DF_PHOTO_ID');
   }
   if(!row||!UUID.test(clean(row.id))||companyId&&clean(row.company_id)!==companyId)throw error('업체와 시설을 먼저 저장한 뒤 다시 열어주세요. 삭제된 시설에는 사진을 등록할 수 없습니다.','DF_PHOTO_UNSAVED');
   return row;
  }
  async function resolve(company,facility){
   guard();if(company?.ContractOnly)throw error('업체와 시설을 먼저 저장한 뒤 다시 열어주세요.','DF_PHOTO_UNSAVED');
   const companyRow=await findExact('companies',company),facilityRow=await findExact('facilities',facility,clean(companyRow.id));
   guard();const companyId=clean(companyRow.id),facilityId=clean(facilityRow.id),prefix=companyId+'/facility-photos/'+facilityId+'/';
   const target=Object.freeze({companyId,facilityId,prefix});targets.add(target);return target;
  }
  const belongs=(target,path)=>path.startsWith(target.prefix)&&PHOTO_KEY.test(path.slice(target.prefix.length));
  function rowCheck(target,row,action='view'){
   targetCheck(target,action);
   if(!row||!clean(row.id)||clean(row.company_id)!==target.companyId||!belongs(target,clean(row.storage_path)))throw error('이 시설에 등록된 사진이 아닙니다.','DF_PHOTO_ROW');
   return clean(row.storage_path);
  }
  async function list(target){
   targetCheck(target);
   const data=await request(client.from(TABLE).select('*').eq('company_id',target.companyId).like('storage_path',target.prefix+'%'),'시설사진 조회');
   targetCheck(target);
   return (Array.isArray(data)?data:[]).filter(row=>clean(row.company_id)===target.companyId&&belongs(target,clean(row.storage_path))&&clean(row.id)).sort((a,b)=>clean(a.created_at).localeCompare(clean(b.created_at))||clean(a.id).localeCompare(clean(b.id)));
  }
  async function exclusive(target,action,work){
   targetCheck(target,action);if(busy.has(target.prefix))throw error('사진을 처리 중입니다. 완료 후 다시 시도해주세요.','DF_PHOTO_BUSY');
   busy.add(target.prefix);try{return await work();}finally{busy.delete(target.prefix);}
  }
  function uniqueKey(){
   if(typeof global.crypto?.randomUUID==='function')return global.crypto.randomUUID();
   if(typeof global.crypto?.getRandomValues!=='function')throw error('안전한 사진 번호를 만들지 못했습니다. 보안 연결을 확인해주세요.','DF_PHOTO_RANDOM');
   const bytes=global.crypto.getRandomValues(new Uint8Array(16));bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128;
   const value=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');return value.slice(0,8)+'-'+value.slice(8,12)+'-'+value.slice(12,16)+'-'+value.slice(16,20)+'-'+value.slice(20);
  }
  async function upload(target,file){
   return exclusive(target,'upload',async()=>{
    const image=await validateImage(file);targetCheck(target,'upload');
    const existing=await list(target);targetCheck(target,'upload');
    if(existing.length>=2)throw error('시설사진은 2장까지 등록할 수 있습니다. 기존 사진을 삭제한 뒤 등록해주세요.','DF_PHOTO_LIMIT');
    let uploadedPath='';
    try{
     // Never reuse an object path, even after deletion. A stale dialog must
     // never be able to delete or replace another browser's newer photograph.
     const path=target.prefix+uniqueKey()+({'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'}[image.mime]);
     targetCheck(target,'upload');
     const result=await client.storage.from(BUCKET).upload(path,file,{contentType:image.mime,upsert:false});
     if(!result?.error)uploadedPath=path;
     try{targetCheck(target,'upload');}catch(e){
      if(uploadedPath){const failure=error('사진 파일이 업로드된 뒤 로그인이 변경되어 연결정보 저장을 중단했습니다. 원래 계정으로 다시 로그인한 뒤 같은 시설의 사진을 확인해주세요. 업로드 파일이 남아 있을 수 있습니다.','DF_PHOTO_UPLOAD_PARTIAL');failure.cause=e;throw failure;}
      throw e;
     }
     fail(result,'시설사진 업로드');
     const metadata={company_id:target.companyId,doc_type:'기타',file_name:image.name,storage_path:uploadedPath,mime_type:image.mime,file_size:image.size,uploaded_by:identity};
     try{
      const row=await request(client.from(TABLE).insert(metadata).select('*').single(),'시설사진 정보 저장','upload');
      rowCheck(target,row,'upload');return row;
     }catch(saveError){
      // An insert may have committed even when its response was lost. Do not
      // remove the file until the exact metadata path is confirmed absent.
      targetCheck(target,'upload');
      let confirmed;
      try{confirmed=await list(target);}catch(checkError){
       const failure=error('사진 저장 결과를 확인하지 못했습니다. 사진을 다시 올리기 전에 미리보기를 다시 열어 확인해주세요.\n'+saveError.message,'DF_PHOTO_UNCONFIRMED');failure.cause=checkError;throw failure;
      }
      const stored=confirmed.find(row=>clean(row.storage_path)===uploadedPath&&clean(row.uploaded_by)===identity&&clean(row.file_name)===image.name&&Number(row.file_size)===image.size&&clean(row.mime_type)===image.mime);
      if(stored){rowCheck(target,stored,'upload');return stored;}
      if(confirmed.some(row=>clean(row.storage_path)===uploadedPath))throw error('사진 연결 정보가 다른 곳에서 변경되었습니다. 미리보기를 다시 열어주세요.','DF_PHOTO_CONFLICT');
      targetCheck(target,'upload');
      const cleanup=await client.storage.from(BUCKET).remove([uploadedPath]);targetCheck(target,'upload');
      if(cleanup?.error)throw error('사진 정보 저장에 실패했으며 업로드 파일 정리도 완료하지 못했습니다. 같은 시설의 사진을 확인해주세요.\n'+saveError.message+'\n'+(cleanup.error.message||cleanup.error),'DF_PHOTO_CLEANUP');
      throw saveError;
     }
    }catch(e){
     if(uploadedPath&&e.code!=='DF_PHOTO_UPLOAD_PARTIAL'){
      try{targetCheck(target,'upload');}catch(contextError){
       const failure=error('사진 파일 업로드 후 로그인 또는 권한이 변경되어 저장 결과를 확인하지 못했습니다. 원래 계정으로 같은 시설의 사진을 다시 확인해주세요. 업로드 파일이 남아 있을 수 있습니다.','DF_PHOTO_UPLOAD_PARTIAL');failure.cause=contextError;throw failure;
      }
     }
     throw e;
    }
   });
  }
  async function remove(target,row){
   return exclusive(target,'delete',async()=>{
    const path=rowCheck(target,row,'delete');
    const current=await request(client.from(TABLE).select('*').eq('id',row.id).eq('company_id',target.companyId).eq('storage_path',path).maybeSingle(),'삭제할 시설사진 확인','delete');
    targetCheck(target,'delete');if(!current||clean(current.id)!==clean(row.id))throw error('이 사진은 이미 삭제되었거나 연결정보가 변경되었습니다. 미리보기를 새로고침해주세요.','DF_PHOTO_REMOVED');rowCheck(target,current,'delete');
    // Keep the metadata until object deletion succeeds. If metadata cleanup
    // then fails, the visible record remains available for a safe delete retry.
    const result=await client.storage.from(BUCKET).remove([path]);targetCheck(target,'delete');fail(result,'시설사진 파일 삭제');
    try{
     const removed=await request(client.from(TABLE).delete().eq('id',row.id).eq('company_id',target.companyId).eq('storage_path',path).select('id'),'시설사진 정보 삭제','delete');targetCheck(target,'delete');
     if(!Array.isArray(removed)||!removed.some(value=>clean(value.id)===clean(row.id)))throw error('삭제할 사진 정보가 변경되었거나 삭제 권한을 확인하지 못했습니다.','DF_PHOTO_DELETE_UNCONFIRMED');
     return true;
    }catch(e){const failure=error('사진 파일은 삭제했지만 목록 정리를 완료하지 못했습니다. 미리보기를 다시 열어 같은 사진의 삭제를 다시 눌러주세요.\n'+e.message,'DF_PHOTO_DELETE_PARTIAL');failure.cause=e;throw failure;}
   });
  }
  async function signed(target,row){
   const path=rowCheck(target,row);
   const data=await request(client.storage.from(BUCKET).createSignedUrl(path,600),'시설사진 미리보기');targetCheck(target);
   let url;try{url=new URL(data?.signedUrl||'');}catch(_){throw error('사진 미리보기 주소를 확인하지 못했습니다.','DF_PHOTO_URL');}
   const source=client.supabaseUrl||client.storageUrl;let origin='';try{if(source)origin=new URL(String(source)).origin;}catch(_){}
   const localPreview=url.protocol==='http:'&&origin===url.origin&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
   if(url.protocol!=='https:'&&!localPreview||url.username||url.password||origin&&url.origin!==origin)throw error('안전한 사진 미리보기 주소를 확인하지 못했습니다.','DF_PHOTO_URL');
   return url.href;
  }
  return Object.freeze({resolve,list,upload,remove,signed});
 }
 global.DF_FACILITY_PHOTO_STORE=Object.freeze({create,validateImage});
})(typeof window!=='undefined'?window:globalThis);
