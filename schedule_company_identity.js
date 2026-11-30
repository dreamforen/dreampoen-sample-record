/* Beta450: schedules identify business sites by exact IDs, never by a name
 * fallback after a different explicit ID has already been saved. Read only. */
(function(global){
 'use strict';
 const text=value=>typeof value==='string'?value.trim():typeof value==='number'?String(value):'';
 const unique=values=>[...new Set(values.map(text).filter(Boolean))];
 const name=value=>text(value).normalize('NFKC').toLowerCase().replace(/주식회사|유한회사|\(주\)|\(유\)|㈜/g,'').replace(/[^0-9a-z가-힣]/g,'');
 const address=value=>text(value).normalize('NFKC').toLowerCase().replace(/경기도/g,'경기').replace(/[^0-9a-z가-힣]/g,'');
 const aliases=company=>unique([company?.Id,company?.OnlineId,company?.id,company?.legacy_id,company?.online_id]);
 const online=company=>text(company?.OnlineId||company?.online_id||company?.id);
 const companyName=company=>text(company?.Name||company?.name);
 const companyAddress=company=>text(company?.Address||company?.address);
 function compatible(a,b){
  const ao=online(a),bo=online(b);if(ao&&bo&&ao!==bo)return false;
  const keys=new Set(aliases(a));return aliases(b).some(key=>keys.has(key));
 }
 function identified(companies){
  const out=[],index=new Map();
  for(const company of Array.isArray(companies)?companies:[]){
   if(!company||typeof company!=='object'||company.ContractOnly)continue;
   const keys=aliases(company);if(!keys.length)continue;
   const candidates=new Set();keys.forEach(key=>(index.get(key)||[]).forEach(known=>candidates.add(known)));
   if([...candidates].some(known=>compatible(known,company)))continue;
   out.push(company);for(const key of keys){if(!index.has(key))index.set(key,[]);index.get(key).push(company);}
  }
  return out;
 }
 function catalog(){
  let state,source=[];
  try{state=typeof companyState!=='undefined'?companyState:null;}catch(_){}
  try{if(typeof global.dfV75SourceCompanies==='function')source=global.dfV75SourceCompanies()||[];}catch(_){}
  // Full company rows come first. Inactive sites remain here so a historical
  // same-name branch can never make a name-only schedule look unambiguous.
  return identified([...(state?.db?.Companies||[]),...source,...(state?.contractCompanies||[])]);
 }
 function explicitIds(schedule){
  const local=Array.isArray(schedule?.CompanyIds)?unique(schedule.CompanyIds):[];
  if(local.length)return local;
  return Array.isArray(schedule?.extra_data?.company_ids)?unique(schedule.extra_data.company_ids):[];
 }
 function primaryIds(schedule){return unique([schedule?.CompanyOnlineId,schedule?.company_id]);}
 function ids(schedule){const explicit=explicitIds(schedule);return explicit.length?explicit:primaryIds(schedule);}
 function legacyEntries(schedule){
  const extra=schedule?.extra_data||{},primary=schedule?.Company??extra.company;
  const primaryName=typeof primary==='object'?text(primary?.Name||primary?.name):text(primary);
  const primaryAddress=text(schedule?.CompanyAddress||extra.company_address)||(typeof primary==='object'?text(primary?.Address||primary?.address):'');
  const rows=Array.isArray(schedule?.Companies)&&schedule.Companies.length?schedule.Companies:Array.isArray(extra.companies)?extra.companies:[];
  const addresses=Array.isArray(schedule?.CompanyAddresses)?schedule.CompanyAddresses:Array.isArray(extra.company_addresses)?extra.company_addresses:[];
  const out=rows.map((row,index)=>({
   name:typeof row==='object'?text(row?.Name||row?.name||row?.Company):text(row),
   address:typeof row==='object'?text(row?.Address||row?.address||row?.CompanyAddress)||text(addresses[index]):text(addresses[index])
  })).filter(row=>row.name);
  if(primaryName){
   const existing=out.find(row=>name(row.name)===name(primaryName));
   if(existing){if(!existing.address&&primaryAddress)existing.address=primaryAddress;}
   else out.unshift({name:primaryName,address:primaryAddress});
  }
  return out;
 }
 function prepare(companies=catalog()){
  const roster=identified(companies),byId=new Map(),byName=new Map();
  const put=(map,key,company)=>{if(!key)return;if(!map.has(key))map.set(key,[]);map.get(key).push(company);};
  for(const company of roster){for(const key of aliases(company))put(byId,key,company);put(byName,name(companyName(company)),company);}
  function resolve(schedule){
  const references=ids(schedule),explicit=explicitIds(schedule),found=[],unresolvedIds=[],ambiguousIds=[],unresolvedNames=[];
  const add=company=>{if(!found.some(known=>compatible(known,company)))found.push(company);};
  if(references.length){
   for(const reference of references){
    const hits=byId.get(reference)||[];
    if(hits.length===1)add(hits[0]);else{unresolvedIds.push(reference);if(hits.length>1)ambiguousIds.push(reference);}
   }
   // A previously inferred primary company_id is only corroborating evidence.
   // It must not add a second site outside the explicitly selected ID list.
   const ignoredPrimaryIds=explicit.length?primaryIds(schedule).filter(reference=>!found.some(company=>aliases(company).includes(reference))):[];
   return {companies:found,state:unresolvedIds.length?(found.length?'partial':ambiguousIds.length?'ambiguous':'unmatched'):'exact',ids:references,unresolvedIds,ambiguousIds,unresolvedNames,ignoredPrimaryIds};
  }
  for(const entry of legacyEntries(schedule)){
   const wantedName=name(entry.name),wantedAddress=address(entry.address);
   let hits=wantedName?byName.get(wantedName)||[]:[];
   if(entry.address)hits=wantedAddress?hits.filter(company=>address(companyAddress(company))===wantedAddress):[];
   if(hits.length===1)add(hits[0]);else unresolvedNames.push({name:entry.name,address:entry.address,candidates:hits.length});
  }
  const ambiguous=unresolvedNames.some(entry=>entry.candidates>1);
  return {companies:found,state:unresolvedNames.length?(found.length?'partial':ambiguous?'ambiguous':'unmatched'):found.length?'legacy':'unmatched',ids:[],unresolvedIds,ambiguousIds,unresolvedNames,ignoredPrimaryIds:[]};
  }
  return Object.freeze({companies:roster,resolve});
 }
 function resolve(schedule,companies=catalog()){return prepare(companies).resolve(schedule);}
 function linked(schedule,company,companies){
  const keys=aliases(company);if(!keys.length)return false;
  const references=ids(schedule);
  if(references.length){if(!references.some(reference=>keys.includes(reference)))return false;}
  else if(!legacyEntries(schedule).some(entry=>name(entry.name)===name(companyName(company))))return false;
  return resolve(schedule,companies===undefined?catalog():companies).companies.some(candidate=>compatible(candidate,company));
 }
 function same(a,b,companies){
  const matcher=prepare(companies===undefined?catalog():companies),left=matcher.resolve(a).companies,right=matcher.resolve(b).companies;
  return left.some(company=>right.some(other=>compatible(company,other)));
 }
 function signature(companies=catalog()){
  return JSON.stringify(identified(companies).map(company=>JSON.stringify([
   aliases(company).slice().sort(),companyName(company),companyAddress(company),text(company?.BizNo||company?.biz_no)
  ])).sort());
 }
 global.DFScheduleCompanyIdentity=Object.freeze({version:'450',ids,catalog,prepare,resolve,linked,same,name,signature});
})(typeof window!=='undefined'?window:globalThis);
