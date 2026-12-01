/* A4 preview, local PDF download and print from one snapshot of the trend filters. */
(function (window, document) {
  'use strict';
  const base = document.currentScript?.src || document.baseURI;
  let openJob = null, pdfTools = null;
  const paperCss = `
    @page{size:A4 portrait;margin:0}
    *{box-sizing:border-box}html,body{margin:0}body{background:#e7ecf0;color:#173448;font:13px/1.45 'Malgun Gothic','Apple SD Gothic Neo','Noto Sans CJK KR',sans-serif}
    .paper{width:210mm;height:296.8mm;margin:12px auto;padding:13mm 13mm 10mm;background:white;display:flex;flex-direction:column;box-shadow:0 2px 9px #26445a28;overflow:hidden}
    .flow{flex:1;min-height:0}.footer{display:flex;justify-content:space-between;padding-top:6px;margin-top:6px;border-top:1px solid #abc1ce;font-size:10px;color:#4a6678}
    h1,h2,p{margin:0}h1{font-size:25px;letter-spacing:-.04em;color:#173f57;line-height:1.3}h2{margin:16px 0 6px;font-size:15px;color:#204d68}
    .identity{margin:5px 0 12px;overflow-wrap:anywhere}.identity b{font-size:16px}.identity small{display:block;margin-top:2px;color:#486777;font-size:11px}
    .summary{border-top:2px solid #286487;border-bottom:1px solid #92adb9;padding:7px 0;font-size:12px;overflow-wrap:anywhere}.summary div+div{margin-top:3px}.summary strong{margin-right:7px}
    .running{padding:0 0 6px;border-bottom:1px solid #94afbd;font-size:12px;color:#3d5e72;overflow-wrap:anywhere}
    .chart{display:block;width:100%;height:auto}.chart-empty,.note{font-size:11px;color:#506a7b;margin:5px 0}.legend{line-height:1.4}.key{display:inline-block;font-size:10px;margin:0 10px 3px 0;overflow-wrap:anywhere;max-width:100%}.key i{display:inline-block;border-left:7px solid;min-height:7px;margin-right:4px}
    table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;line-height:1.38}th,td{text-align:left;padding:5px 4px;vertical-align:top;overflow-wrap:anywhere;word-break:break-word;white-space:pre-line}
    th{border-top:1.5px solid #527991;border-bottom:1px solid #86a4b5;font-size:10px;color:#355b71}td{border-bottom:1px solid #d5e0e6}td:nth-child(4){font-weight:bold;color:#153f58}
    @media print{html,body{width:210mm;background:white}.paper{margin:0;box-shadow:none;break-after:page;page-break-after:always}.paper:last-child{break-after:auto;page-break-after:auto}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  `;
  const title = '성적서 측정 추이';
  function node(doc, tag, className, value) {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  function close() {
    if (!openJob) return false;
    const job = openJob;
    openJob = null;
    if (job.dialog.open) job.dialog.close();
    job.dialog.remove();
    return true;
  }
  function valid(job) { return openJob === job && job.options.isCurrent(); }
  function assertCurrent(job) {
    if (valid(job)) return;
    if (openJob === job) close();
    throw Error('조회 화면을 다시 열어주세요.');
  }
  function nameFor(options) {
    const clean = value => String(value || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0,52);
    return ['성적서추이',options.company,options.item,options.period].map(clean).filter(Boolean).join('_');
  }
  function makePage(doc, pages, options) {
    const paper = node(doc,'article','paper'), flow = node(doc,'div','flow');
    const footer = node(doc,'footer','footer');
    footer.append(node(doc,'span','','주식회사 드림포이엔'),node(doc,'span','page-number'));
    paper.append(flow,footer); doc.body.append(paper); pages.push(paper);
    if (pages.length > 1) flow.append(node(doc,'p','running',[title,options.company,options.period,options.item].filter(Boolean).join(' · ')));
    return flow;
  }
  function prepareChart(doc, source) {
    const svg = source.querySelector('svg');
    if (!svg) return node(doc,'p','chart-empty',source.textContent || '숫자로 표시할 측정값이 없습니다.');
    const copy = svg.cloneNode(true);
    copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const box = copy.viewBox.baseVal;
    copy.setAttribute('width',String(box.width)); copy.setAttribute('height',String(box.height));
    copy.querySelectorAll('.mt-grid').forEach(line=>{line.setAttribute('stroke','#d2dfe7');line.setAttribute('stroke-width','1');});
    copy.querySelectorAll('.mt-axis').forEach(label=>{label.setAttribute('fill','#385366');label.setAttribute('font-size','14');label.setAttribute('font-family','sans-serif');});
    const img = node(doc,'img','chart'); img.alt = '측정일별 기재값 그래프';
    img.width = box.width; img.height = box.height;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    return img;
  }
  function tableFor(doc, flow) {
    const heading = node(doc,'h2','','측정 결과'), table = node(doc,'table');
    const widths = [14,16,19,13,10,17,11], group = node(doc,'colgroup');
    widths.forEach(width=>{const col=node(doc,'col');col.style.width=width+'%';group.append(col);});
    table.append(group);
    const head = table.createTHead().insertRow();
    for (const label of ['측정일','접수번호 /\n성적서 번호','시설','측정값','허용기준','표시기준 /\n표준산소','성적서 상태']) head.append(node(doc,'th','',label));
    table.createTBody(); flow.append(heading,table);
    return {heading,table};
  }
  function rowCells(row) {
    const oxygen = String(row.standardOxygen ?? '').trim();
    const oxygenText = oxygen && ('표준산소 '+(/^[-+]?\d+(\.\d+)?$/.test(oxygen)?oxygen+'%':oxygen));
    const basis = row.basisLabel || '';
    const reference = [row.receipt || '—', row.reportNo || '—'].join('\n');
    return [row.date, reference, row.facilityName, [row.displayValue === ''?'—':row.displayValue, row.unit].filter(v=>v!==undefined&&v!==null&&v!=='').join(' '), row.limitText, [basis,oxygenText&&!basis.includes(oxygenText)?oxygenText:''].filter(Boolean).join('\n'), row.statusLabel].map(v=>String(v ?? '').trim() || '—');
  }
  function insert(table, cells) {
    const tr = table.tBodies[0].insertRow();
    for (const value of cells) tr.insertCell().textContent = value;
    return tr;
  }
  async function layout(job) {
    const {frame,options} = job, doc = frame.contentDocument;
    doc.open(); doc.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>'+paperCss+'</style></head><body></body></html>'); doc.close();
    doc.title = nameFor(options);
    await doc.fonts?.ready; assertCurrent(job);
    const pages = [], next = ()=>makePage(doc,pages,options);
    let flow = next();
    const fits = ()=>flow.scrollHeight <= flow.clientHeight + 1;
    flow.append(node(doc,'h1','',title));
    const identity=node(doc,'div','identity');identity.append(node(doc,'b','',options.company));
    if(options.address)identity.append(node(doc,'small','',options.address));flow.append(identity);
    const summary = node(doc,'div','summary');
    for(const [label,value] of [['조회기간',options.period],['성적서 상태',options.scope],['시설',options.facility],['측정항목',[options.item,options.unit || '단위 미기재',options.rows.length+'건'].join(' · ')]]){
      const line=node(doc,'div');line.append(node(doc,'strong','',label),doc.createTextNode(value));summary.append(line);
    }
    flow.append(summary,node(doc,'h2','','측정값 추이'));
    const chart=prepareChart(doc,options.chart);flow.append(chart);
    if(chart.tagName==='IMG')await chart.decode();assertCurrent(job);
    let legend=node(doc,'div','legend');flow.append(legend);
    for(const original of options.legend.children){
      const key=node(doc,'span','key'),marker=node(doc,'i');marker.style.borderColor=original.querySelector('i')?.style.backgroundColor || '#38637e';
      key.append(marker,doc.createTextNode(original.textContent));legend.append(key);
      if(!fits()){key.remove();flow=next();legend=node(doc,'div','legend');flow.append(legend);legend.append(key);}
    }
    flow.append(node(doc,'p','note','미만·불검출 등은 성적서 기재값으로 표에 표시합니다.'));
    if(!fits()){const note=flow.lastChild;flow=next();flow.append(note);}
    let grid=tableFor(doc,flow), compact=false;
    function continueTable(){flow=next();grid=tableFor(doc,flow);compact=true;}
    const ordered=options.rows.slice().reverse();
    for(let index=0;index<ordered.length;index++){
      if(index && index%250===0){await new Promise(resolve=>setTimeout(resolve,0));assertCurrent(job);}
      let cells=rowCells(ordered[index]);
      let tr=insert(grid.table,cells);
      if(fits())continue;
      tr.remove();
      if(grid.table.tBodies[0].rows.length || !compact){
        if(!grid.table.tBodies[0].rows.length){grid.table.remove();grid.heading.remove();}
        continueTable();tr=insert(grid.table,cells);if(fits())continue;tr.remove();
      }
      // Preserve exceptionally long free-text fields across continuation pages.
      let parts=cells.map(value=>Array.from(value));
      while(parts.some(value=>value.length)){
        const max=Math.max(...parts.map(value=>value.length));let left=1,right=max,best=0;
        while(left<=right){const n=Math.floor((left+right)/2);tr=insert(grid.table,parts.map(value=>value.slice(0,n).join('')));
          if(fits()){best=n;left=n+1;}else right=n-1;tr.remove();}
        if(!best)throw Error('한 페이지에 출력할 수 없는 내용이 있습니다.');
        insert(grid.table,parts.map(value=>value.slice(0,best).join('')));
        parts=parts.map(value=>value.slice(best));if(parts.some(value=>value.length))continueTable();
      }
    }
    pages.forEach((page,index)=>{page.querySelector('.page-number').textContent=(index+1)+' / '+pages.length;});
    return pages;
  }
  function loadScript(file, ready) {
    if(ready())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const script=node(document,'script');
      const fail=()=>{clearTimeout(timer);script.remove();reject(Error('PDF 도구를 불러오지 못했습니다. 다시 시도해주세요.'));};
      const timer=setTimeout(fail,20000);script.src=new URL('vendor/'+file,base).href;
      script.onerror=fail;script.onload=()=>{clearTimeout(timer);if(ready())resolve();else fail();};document.head.append(script);
    });
  }
  async function download(job) {
    if(job.saving||!job.pages)return;
    job.saving=true;job.pdf.disabled=true;job.status.textContent='PDF를 준비하고 있습니다.';
    try{
      assertCurrent(job);
      if(!pdfTools)pdfTools=Promise.all([loadScript('html2canvas-1.4.1.min.js',()=>!!window.html2canvas),loadScript('pdf-lib-1.17.1.min.js',()=>!!window.PDFLib?.PDFDocument)]).catch(error=>{pdfTools=null;throw error;});
      await pdfTools;assertCurrent(job);
      const pdf=await window.PDFLib.PDFDocument.create();pdf.setTitle(nameFor(job.options));pdf.setAuthor('주식회사 드림포이엔');
      for(const [index,paper] of job.pages.entries()){
        assertCurrent(job);job.status.textContent='PDF 생성 중 · '+(index+1)+' / '+job.pages.length+'쪽';
        const canvas=await window.html2canvas(paper,{scale:2,backgroundColor:'#fff',logging:false,windowWidth:1000,scrollX:0,scrollY:0,ignoreElements:el=>el.classList?.contains('paper')&&el!==paper,onclone:(_,copy)=>{copy.style.boxShadow='none';}});
        try{assertCurrent(job);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('페이지 이미지를 만들지 못했습니다.');
          const img=await pdf.embedPng(await blob.arrayBuffer()),page=pdf.addPage([595.2756,841.8898]);page.drawImage(img,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});
        }finally{canvas.width=canvas.height=0;}
      }
      const bytes=await pdf.save();assertCurrent(job);
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})), link=node(document,'a');
      link.href=url;link.download=nameFor(job.options)+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      job.status.textContent=job.pages.length+'쪽 PDF를 내려받았습니다.';
    }catch(error){if(valid(job))job.status.textContent=error.message||'PDF 저장에 실패했습니다. 다시 시도해주세요.';}
    finally{job.saving=false;if(valid(job))job.pdf.disabled=false;}
  }
  function print(job){if(!valid(job)||!job.pages)return;try{job.frame.contentWindow.focus();job.frame.contentWindow.print();}catch(_){job.status.textContent='인쇄 창을 열지 못했습니다. 다시 시도해주세요.';}}
  async function open(options,action='preview'){
    if(!options.isCurrent()||!options.rows.length)return;
    close();const dialog=node(document,'dialog');dialog.id='dfMeasurementTrendOutput';dialog.setAttribute('aria-label','성적서 추이 미리보기');dialog.setAttribute('data-df-modal-root','');
    dialog.innerHTML='<header><h2>성적서 추이 미리보기</h2><div><button type="button" id="mtOutputPdf" disabled>PDF 저장</button><button type="button" id="mtOutputPrint" disabled>인쇄</button><button type="button" id="mtOutputClose">닫기</button></div></header><p role="status" aria-live="polite"></p><iframe id="mtOutputFrame" title="성적서 측정 추이 A4 미리보기"></iframe>';
    document.body.append(dialog);
    const job={dialog,options,frame:dialog.querySelector('iframe'),pdf:dialog.querySelector('#mtOutputPdf'),print:dialog.querySelector('#mtOutputPrint'),status:dialog.querySelector('[role=status]'),pages:null,saving:false};openJob=job;
    dialog.querySelector('#mtOutputClose').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    job.pdf.onclick=()=>void download(job);job.print.onclick=()=>print(job);
    dialog.showModal();job.status.textContent='미리보기를 준비하고 있습니다.';
    try{const pages=await layout(job);assertCurrent(job);job.pages=pages;
      job.status.textContent=options.rows.length+'건 · '+pages.length+'쪽';job.pdf.disabled=false;job.print.disabled=false;
      if(action==='pdf')await download(job);else if(action==='print')print(job);
    }catch(error){if(valid(job))job.status.textContent=error.message||'미리보기를 만들지 못했습니다.';}
  }
  window.DFMeasurementTrendOutput=Object.freeze({open,close});
})(window,document);
