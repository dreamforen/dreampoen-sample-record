/* 통합(먼지+중금속) 기록지의 Excel 다운로드 (v121.14)
   - 먼지 탭과 중금속 탭을 한 파일에 시트 두 개로 담는다: '기록지(먼지)' · '기록지(중금속)'.
   - 각 시트는 지금까지의 다운로드와 똑같은 방법으로 만든다(양식·계산·셀 위치는 건드리지 않는다).
     여기서는 그렇게 만든 두 장을 한 파일로 묶기만 한다.
   - 먼지만, 중금속만인 기록지는 예전 그대로 한 장이다.
   - 묶다가 예상과 다른 것이 하나라도 있으면 예전처럼 지금 탭 한 장만 내려받는다. */
(function(){
 'use strict';
 const MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PKG='http://schemas.openxmlformats.org/package/2006/relationships',TYPES='http://schemas.openxmlformats.org/package/2006/content-types';
 const SHEETS={dust:'기록지(먼지)',metal:'기록지(중금속)'},SHIFT=1024;
 const CONTENT={drawing:'application/vnd.openxmlformats-officedocument.drawing+xml',comments:'application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml',ctrlProp:'application/vnd.ms-excel.controlproperties+xml',worksheet:'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'};
 const parse=text=>{const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Excel 구조를 읽지 못했습니다.');return doc;};
 const xml=doc=>new XMLSerializer().serializeToString(doc);
 const dir=path=>path.slice(0,path.lastIndexOf('/')),base=path=>path.slice(path.lastIndexOf('/')+1);
 const relsOf=path=>dir(path)+'/_rels/'+base(path)+'.rels';
 // 관계 파일의 상대 경로를 묶음 안의 실제 경로로 바꾼다.
 function resolve(from,target){if(target.startsWith('/'))return target.slice(1);const parts=dir(from).split('/');target.split('/').forEach(seg=>{if(seg==='..')parts.pop();else if(seg!=='.')parts.push(seg);});return parts.join('/');}
 function relative(from,to){const a=dir(from).split('/'),b=to.split('/');let i=0;while(i<a.length&&i<b.length-1&&a[i]===b[i])i++;return '../'.repeat(a.length-i)+b.slice(i).join('/');}
 // 같은 종류의 파일 가운데 아직 쓰지 않은 번호의 이름을 만든다(sheet2.xml, drawing3.xml …).
 function fresh(zip,path,taken){const m=/^(.*?)(\d*)(\.[^./]+)$/.exec(path);let n=(Number(m[2])||1)+1,next;do{next=m[1]+(n++)+m[3];}while(zip.file(next)||taken.has(next));taken.add(next);return next;}
 const kind=type=>type.slice(type.lastIndexOf('/')+1);
 const shiftIds=text=>text.replace(/_x0000_s(\d+)/g,(_,n)=>'_x0000_s'+(Number(n)+SHIFT));

 async function sheetPathOf(zip){
  const wb=parse(await zip.file('xl/workbook.xml').async('text')),rels=parse(await zip.file('xl/_rels/workbook.xml.rels').async('text'));
  const sheets=[...wb.getElementsByTagNameNS(MAIN,'sheet')];if(sheets.length!==1)throw Error('기록지 시트가 하나가 아닙니다.');
  const rid=sheets[0].getAttributeNS(REL,'id'),rel=[...rels.getElementsByTagNameNS(PKG,'Relationship')].find(r=>r.getAttribute('Id')===rid);if(!rel)throw Error('기록지 시트를 찾지 못했습니다.');
  return {wb,rels,sheet:sheets[0],path:resolve('xl/workbook.xml',rel.getAttribute('Target'))};
 }
 // 먼지 파일(A)에 중금속 파일(B)의 기록지 시트를 둘째 시트로 붙인다.
 async function merge(dustBytes,metalBytes){
  if(typeof JSZip==='undefined')throw Error('템플릿 처리 라이브러리를 불러오지 못했습니다.');
  const A=await JSZip.loadAsync(dustBytes),B=await JSZip.loadAsync(metalBytes);
  for(const shared of ['xl/styles.xml','xl/sharedStrings.xml']){const a=A.file(shared),b=B.file(shared);if(!a||!b||await a.async('text')!==await b.async('text'))throw Error('두 기록지의 서식 정보가 서로 달라 한 파일로 묶지 못했습니다.');}
  const a=await sheetPathOf(A),b=await sheetPathOf(B),taken=new Set();
  if(a.sheet.getAttribute('name')!==SHEETS.dust)throw Error('기록지 시트 이름이 예상과 다릅니다.');
  const types=parse(await A.file('[Content_Types].xml').async('text'));
  const override=(path,type)=>{const node=types.createElementNS(TYPES,'Override');node.setAttribute('PartName','/'+path);node.setAttribute('ContentType',type);types.documentElement.appendChild(node);};
  const originalType=path=>[...parse(typesTextB).getElementsByTagNameNS(TYPES,'Override')].find(n=>n.getAttribute('PartName')==='/'+path)?.getAttribute('ContentType')||'';
  const typesTextB=await B.file('[Content_Types].xml').async('text');

  const newSheet=fresh(A,a.path,taken);let sheetText=await B.file(b.path).async('text');
  const relFile=B.file(relsOf(b.path));
  if(relFile){
   const rels=parse(await relFile.async('text'));
   for(const rel of [...rels.getElementsByTagNameNS(PKG,'Relationship')]){
    if(rel.getAttribute('TargetMode')==='External')continue;
    const type=kind(rel.getAttribute('Type')),source=resolve(b.path,rel.getAttribute('Target')),file=B.file(source);if(!file)throw Error('기록지에 딸린 파일을 찾지 못했습니다: '+base(source));
    const target=fresh(A,source,taken);
    if(type==='vmlDrawing'){
     // 체크상자·메모 도형 번호는 통합 문서 안에서 겹치면 안 되므로 둘째 시트 것은 한 묶음(1024) 뒤로 옮긴다.
     let vml=await file.async('text');if(!/<o:idmap[^>]*data="1"/.test(vml))throw Error('도형 번호 구성이 예상과 다릅니다.');
     A.file(target,shiftIds(vml).replace(/(<o:idmap[^>]*data=")1(")/,'$12$2'));
    }else if(type==='drawing'){
     let drawing=await file.async('text');const ids=new Set([...drawing.matchAll(/spid="_x0000_s(\d+)"/g)].map(m=>m[1]));
     drawing=shiftIds(drawing).replace(/(<xdr:cNvPr\b[^>]*?\bid=")(\d+)(")/g,(all,p,id,q)=>ids.has(id)?p+(Number(id)+SHIFT)+q:all);
     A.file(target,drawing);override(target,CONTENT.drawing);
     const inner=B.file(relsOf(source));
     if(inner){const innerRels=parse(await inner.async('text'));
      for(const r of [...innerRels.getElementsByTagNameNS(PKG,'Relationship')]){if(r.getAttribute('TargetMode')==='External')continue;const media=resolve(source,r.getAttribute('Target')),mediaFile=B.file(media);if(!mediaFile)throw Error('그림 파일을 찾지 못했습니다.');const copy=fresh(A,media,taken);A.file(copy,await mediaFile.async('uint8array'));r.setAttribute('Target',relative(target,copy));}
      A.file(relsOf(target),xml(innerRels));}
    }else if(type==='comments'||type==='ctrlProp'){
     A.file(target,await file.async('uint8array'));override(target,originalType(source)||CONTENT[type]);
    }else if(type==='printerSettings'){
     A.file(target,await file.async('uint8array'));
    }else throw Error('기록지에 예상하지 못한 부속 파일이 있습니다: '+type);
    rel.setAttribute('Target',relative(newSheet,target));
   }
   A.file(relsOf(newSheet),xml(rels));
  }
  // 둘째 시트: 체크상자 번호를 옮긴 번호에 맞추고, 시트 코드이름·선택 표시가 첫 시트와 겹치지 않게 한다.
  sheetText=sheetText.replace(/(<control\b[^>]*?\bshapeId=")(\d+)(")/g,(_,p,id,q)=>p+(Number(id)+SHIFT)+q)
   .replace(/(<sheetPr\b[^>]*?)\scodeName="[^"]*"/,'$1').replace(/(<sheetView\b[^>]*?)\stabSelected="1"/,'$1');
  A.file(newSheet,sheetText);override(newSheet,CONTENT.worksheet);
  A.file('[Content_Types].xml',xml(types));

  const relNodes=[...a.rels.getElementsByTagNameNS(PKG,'Relationship')];let n=relNodes.length+1;while(relNodes.some(r=>r.getAttribute('Id')==='rId'+n))n++;
  const sheetRel=a.rels.createElementNS(PKG,'Relationship');sheetRel.setAttribute('Id','rId'+n);sheetRel.setAttribute('Type',REL+'/worksheet');sheetRel.setAttribute('Target',newSheet.replace(/^xl\//,''));a.rels.documentElement.appendChild(sheetRel);
  const sheetNode=a.wb.createElementNS(MAIN,'sheet');sheetNode.setAttribute('name',SHEETS.metal);sheetNode.setAttribute('sheetId',String(Number(a.sheet.getAttribute('sheetId')||1)+1));sheetNode.setAttributeNS(REL,'r:id','rId'+n);sheetNode.setAttribute('state','visible');a.sheet.parentNode.appendChild(sheetNode);
  // 인쇄 영역도 둘째 시트에 똑같이 둔다.
  const names=a.wb.getElementsByTagNameNS(MAIN,'definedNames')[0],area=names&&[...names.children].find(x=>x.getAttribute('name')==='_xlnm.Print_Area'&&x.getAttribute('localSheetId')==='0');
  if(area){const copy=area.cloneNode(true);copy.setAttribute('localSheetId','1');copy.textContent=area.textContent.split("'"+SHEETS.dust+"'").join("'"+SHEETS.metal+"'");area.parentNode.insertBefore(copy,area.nextSibling);}
  A.file('xl/workbook.xml',xml(a.wb));A.file('xl/_rels/workbook.xml.rels',xml(a.rels));
  return A.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}});
 }
 function download(result){
  const blob=new Blob([result.bytes],{type:'application/vnd.ms-excel.sheet.macroEnabled.12'}),href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download=result.fileName||'시료채취기록지.xlsm';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1500);
 }
 // 그 탭에 적은 것이 있는지: 시료채취 시작시간이나 측정값이 하나라도 있으면 쓴 것으로 본다.
 function used(data,mode){
  const points=mode==='dust'?data.comboDustPoints:data.comboMetalPoints,start=mode==='dust'?data.comboDustStart:data.comboMetalStart;
  return !!String(start||'').trim()||(Array.isArray(points)?points:[]).some(p=>['time','volume','temp','static','total','vacuum'].some(k=>String(p?.[k]??'').trim()!==''));
 }
 let running=false;
 function patch(){
  const original=window.exactTemplateExcelExport;
  if(typeof original!=='function'||original._dfComboSheets)return typeof original==='function';
  const patched=async function dfComboSheetsExcelExport(options={}){
   let combo=false,active='dust';
   try{combo=recordType==='combo';active=comboParticleMode==='metal'?'metal':'dust';}catch(_){combo=false;}
   if(!combo||running||options.singleSheet||typeof dfV107SwitchComboParticle!=='function')return original.call(this,options);
   const other=active==='dust'?'metal':'dust';let data=null;try{data=collect();}catch(_){}
   if(!data||!used(data,other))return original.call(this,options); // 한쪽만 쓴 통합 기록지는 예전처럼 한 장
   running=true;const out={};
   try{
    out[active]=await original.call(this,{...options,returnBytes:true});
    try{dfV107SwitchComboParticle(other);out[other]=await original.call(this,{...options,returnBytes:true});}
    finally{try{dfV107SwitchComboParticle(active);}catch(error){console.warn('[COMBO-EXCEL] 탭 복귀',error);}}
   }finally{running=false;}
   let result=out[active];
   try{if(out.dust?.bytes&&out.metal?.bytes)result={bytes:await merge(out.dust.bytes,out.metal.bytes),fileName:out[active].fileName,sheetName:SHEETS[active],sheets:[SHEETS.dust,SHEETS.metal]};}
   catch(error){console.warn('[COMBO-EXCEL]',error);window.DF_DIAG?.warn('COMBO-EXCEL','먼지·중금속 한 파일 묶기 보류 · 지금 탭만 내려받음',error?.message||String(error));}
   if(options.returnBytes)return result;
   download(result);return undefined;
  };
  patched._dfComboSheets=true;patched._dfComboSheetsBase=original;
  // 앞선 보정 모듈이 같은 함수를 다시 감싸지 않도록 그 표식을 이어 둔다.
  Object.keys(original).forEach(key=>{if(!(key in patched))patched[key]=original[key];});
  window.exactTemplateExcelExport=patched;return true;
 }
 // 측정점 거리 보정(v12037194)이 먼저 감싼 뒤에 이 모듈이 감싼다.
 function start(){let tries=0;const attempt=()=>{const base=window.exactTemplateExcelExport;if(typeof base==='function'&&(base._dfV12037194||tries>40)){patch();return;}tries++;setTimeout(attempt,150);};attempt();}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
 window.DF_SAMPLE_EXCEL_COMBO={merge,used,sheets:SHEETS};
})();
