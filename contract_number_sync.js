/* Contract numbers are editable labels; contract IDs remain the stable link. */
(function(root){
 'use strict';
 const clean=value=>String(value??'').trim();
 function acceptSaved(row){
  if(!row?.id)return;
  const saved=JSON.parse(JSON.stringify(row));
  try{if(typeof dfV68ContractState!=='undefined'){
   const rows=dfV68ContractState.rows||[],at=rows.findIndex(item=>String(item.id)===String(saved.id));
   if(at>=0)rows[at]={...rows[at],...saved};else if(dfV68ContractState.loaded)rows.push(saved);
  }}catch(_){}
  root.DFContractSites?.invalidateReads?.();
  try{root.dfV68RenderContracts?.();}catch(_){}
  root.dispatchEvent(new CustomEvent('df:contract-number-changed',{detail:{contract:saved}}));
 }
 async function rename({client,id,previous,next,assert}){
  next=clean(next);previous=clean(previous);id=clean(id);
  if(!id||!next||next.length>200||/[\u0000-\u001f\u007f]/.test(next))throw Error('계약번호를 1~200자의 일반 문자로 입력해주세요.');
  assert();
  const result=await client.from('contracts').select('*').eq('id',id).maybeSingle();assert();
  if(result.error)throw result.error;
  const row=result.data;if(!row?.id)throw Error('연결된 계약을 찾지 못했습니다. 계약현황을 다시 확인해주세요.');
  if(clean(row.contract_no)===next){acceptSaved(row);return row;}
  if(clean(row.contract_no)!==previous)throw Error('다른 곳에서 계약번호가 변경되었습니다. 입력 내용은 유지했으니 계약현황을 새로고침해 확인해주세요.');
  const duplicate=await client.from('contracts').select('id').eq('contract_no',next).neq('id',id).limit(1);assert();
  if(duplicate.error)throw duplicate.error;if(duplicate.data?.length)throw Error('이미 사용 중인 계약번호입니다. 다른 번호를 입력해주세요.');
  let query=client.from('contracts').update({contract_no:next,updated_at:new Date().toISOString()}).eq('id',id).eq('contract_no',row.contract_no);
  query=row.updated_at?query.eq('updated_at',row.updated_at):query.is('updated_at',null);
  let saved;try{saved=await query.select('*').maybeSingle();}catch(error){saved={error};}assert();
  if(saved.error){
   // Recover an acknowledged network failure only when the exact contract now has this number.
   const check=await client.from('contracts').select('*').eq('id',id).maybeSingle();assert();
   if(check.error||clean(check.data?.contract_no)!==next)throw saved.error;saved=check;
  }
  if(String(saved.data?.id)!==id||clean(saved.data?.contract_no)!==next)throw Error('계약이 다른 곳에서 수정되어 저장하지 못했습니다. 입력 내용은 유지했습니다.');
  acceptSaved(saved.data);return saved.data;
 }
 root.DF_CONTRACT_NUMBER_SYNC=Object.freeze({rename,acceptSaved});
})(window);
