/* Shared contract copy, export names and explicit ledger projection. */
(function(root){
 'use strict';
 const copy=value=>JSON.parse(JSON.stringify(value)),clean=value=>String(value??'').trim();
 const TITLES={contract:'표준계약서',plan:'과업수행계획서',notice:'체결사실통보서',set:'계약문서3종'};
 const BASE=['contract_name','field','grade','amount','authority','requester_name','requester_address','requester_biz_no','target_name','target_address','target_biz_no','start_date','end_date'];
 const DETAILS=['amount_basis','contact_name','contact_phone','client_representative','requester_representative','memo','custom_fields'];
 const SITE=['site_company_id','manual_company_legacy_id','site_link_version','site_group_version','additional_site_company_ids','contract_facilities_v397'];
 const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>Object.prototype.hasOwnProperty.call(value||{},key)).map(key=>[key,copy(value[key])]));
 function filename(type,company,ext){
  const title=TITLES[type];if(!title||!/^[a-z0-9]+$/i.test(ext))throw Error('문서 파일명을 확인해주세요.');
  const name=(clean(company)||'업체명 미입력').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/[. ]+$/g,'').slice(0,100)||'업체명 미입력';
  return title+'_'+name+'.'+ext;
 }
 function copyPackage(data,{today,primary={}}={}){
  const result=copy(data),sourceContract=clean(result.linked_contract_id||result.common?.contract_id||result.copied_from_contract_id);
  result.copied_from_contract_id=sourceContract;result.linked_contract_id='';result.linked_contract_no='';result.deleted=false;
  delete result.reflection_contract_id;delete result.reflection;delete result.saved_by;
  result.common||={};Object.assign(result.common,{contract_id:'',contract_no:'',contract_date:today,signing_date:today,plan_year_month:today.slice(0,7)});
  const reset=new Set(['contract_no','contract_date','signing_date','plan_year_month']);
  for(const type of ['contract','plan','notice'])for(const [index,key]of Object.entries(primary[type]||{}))if(reset.has(key)&&result.documents?.[type])delete result.documents[type][index];
  return result;
 }
 function copyContract(row,today){
  if(!row?.id)throw Error('새 계약으로 가져올 기존 계약을 확인해주세요.');
  const seed=pick(row,BASE),extra=pick(row.extra_data,[...DETAILS,...SITE]);
  Object.assign(seed,{contract_no:'',source_status:'계약진행',contract_date:today,registered_date:today,source_year:Number(today.slice(0,4)),source_half:Number(today.slice(5,7))<=6?'상반기':'하반기',source_file:'웹 새 계약 추가',extra_data:{...extra,copied_from_contract_id:clean(row.id)}});
  return seed;
 }
 function date(value,label){
  const text=clean(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(text)||!Number.isFinite(Date.parse(text+'T00:00:00Z'))||new Date(text+'T00:00:00Z').toISOString().slice(0,10)!==text)throw Error(label+'을 확인해주세요.');return text;
 }
 function sameSite(row,payload){
  const norm=value=>clean(value).normalize('NFKC').replace(/[\s()-]/g,'');
  return ['target_name','target_address','target_biz_no'].every(key=>norm(row?.[key])===norm(payload[key]));
 }
 function project(common,{existing=null,source=null,packageId,contractNo,today}={}){
  const c=common||{},name=clean(c.client_name);if(!name)throw Error('계약업체명을 입력해주세요.');
  const contractDate=date(c.contract_date,'계약일'),start=date(c.start_date,'과업 시작일'),end=date(c.end_date,'과업 종료일');if(start>end)throw Error('과업 종료일은 시작일 이후로 입력해주세요.');
  const amount=clean(c.contract_amount).replace(/,/g,'');if(!/^\d+$/.test(amount)||!Number.isSafeInteger(Number(amount)))throw Error('계약금액을 0 이상의 정수로 입력해주세요.');
  const baseline=existing||source;
  const payload={contract_no:clean(c.contract_no)||clean(contractNo),contract_name:clean(c.service_name)||'대기자가측정 위탁용역',field:clean(baseline?.field)||'대기',grade:clean(baseline?.grade),requester_name:name,requester_address:clean(c.client_address),requester_biz_no:clean(c.client_biz_no),target_name:clean(c.site_name)||clean(baseline?.target_name)||name,target_address:clean(c.site_address)||clean(c.client_address),target_biz_no:clean(c.site_biz_no)||clean(baseline?.target_biz_no)||clean(c.client_biz_no),contract_date:contractDate,start_date:start,end_date:end,amount:Number(amount),source_status:existing?.source_status||'계약진행',authority:clean(c.notice_authority??baseline?.authority),source_year:Number(contractDate.slice(0,4)),source_half:Number(contractDate.slice(5,7))<=6?'상반기':'하반기',source_file:existing?.source_file||'계약작성 반영',registered_date:existing?.registered_date||today};
  if(!payload.contract_no)throw Error('계약번호를 확인해주세요.');
  const extra=existing?copy(existing.extra_data||{}):{...pick(source?.extra_data,DETAILS),...(source&&sameSite(source,payload)?pick(source.extra_data,SITE):{})};
  const basis=clean(c.fee_basis);if(basis)extra.amount_basis=/반기/.test(basis)?'반기':/분기/.test(basis)?'분기':/월/.test(basis)?'월':/연|년/.test(basis)?'1년':/건/.test(basis)?'건별':'기타';
  if(c.client_phone!==undefined)extra.contact_phone=clean(c.client_phone);
  if(c.client_representative!==undefined)extra.client_representative=clean(c.client_representative);
  extra.contract_document_package_id=clean(packageId);payload.extra_data=extra;return payload;
 }
 root.DF_CONTRACT_WORKFLOW=Object.freeze({filename,copyPackage,copyContract,project,sameSite});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.DF_CONTRACT_WORKFLOW;
})(typeof window!=='undefined'?window:globalThis);
