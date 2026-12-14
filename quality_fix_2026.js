/* v120.47 · 품질문서 번호·개정번호 정정 (총괄관리 > 한눈에 보기 > 확인 필요)
   - 절차서 번호가 QP-01~17로 바뀌기 전 번호로 남아 있는 본문 인용을, 옆에 적힌 절차서 이름을 보고 바로잡는다.
   - 매뉴얼·절차서의 개정번호와 머리글 날짜를 개정이력표(Rev.03 / 2025.10.10)에 맞춘다.
   - 먼저 미리보기만 보여 주고, [적용]을 눌러야 서버에 기록한다. 기준자료는 그대로 두고 "번호 유지 정정"으로 남긴다. */
(function(root){'use strict';
 const loose=word=>word.split('').join('\\s*');
 const PROCEDURES=[
  [1,'비밀정보 및 재산권 보호',['비밀정보','재산권']],
  [2,'문서관리',['문서관리']],
  [3,'시험의뢰 및 계약',['계약','의뢰']],
  [4,'서비스 및 물품구매',['구매']],
  [5,'고객에 대한 서비스 및 불만사항',['불만','고객']],
  [6,'부적합 업무관리 및 보완조치',['부적합','보완조치']],
  [7,'기록관리',['기록관리']],
  [8,'내부정도관리 평가',['내부정도관리','내부심사']],
  [9,'직원',['직원']],
  [10,'시설 및 환경조건',['환경조건','시설']],
  [11,'시험방법 및 유효성확인',['시험방법','유효성']],
  [12,'시험장비 및 표준물질',['시험장비','표준물질']],
  [13,'시료채취',['시료채취']],
  [14,'시료관리',['시료관리']],
  [15,'시험결과의 보증',['보증']],
  [16,'결과보고',['결과보고']],
  [17,'시험검사 성적서 리스크 관리',['리스크']]
 ];
 const TITLE=Object.fromEntries(PROCEDURES.map(p=>[p[0],p[1]]));
 const WORDS=PROCEDURES.flatMap(([n,,words])=>words.map(w=>({n,re:new RegExp(loose(w),'g')})));
 // 번호 개편 전 → 후. 이 표에 있는 바뀜만 자동으로 고친다.
 const MOVED={8:7,12:8,13:12,14:13,15:14,16:15,17:16,19:17};
 const OLD_ACTION=new RegExp(loose('시정')+'\\s*(?:'+loose('및')+'\\s*'+loose('예방')+'\\s*)?'+loose('조치')+'\\s*'+loose('절차서'),'g');
 const NEW_ACTION='부적합 업무관리 및 보완조치 절차서';
 const CODE=/(?<![A-Za-z])(?:DFEN\s*-\s*)?QP\s*-\s*(\d{2})(?!\d)(?!\s*-\s*\d)/g;
 const pad=n=>String(n).padStart(2,'0');

 function nearest(segment,last){
  let best=null;
  for(const w of WORDS){w.re.lastIndex=0;let m;while((m=w.re.exec(segment))){if(!best||(last?m.index>best.index:m.index<best.index))best={n:w.n,index:m.index};}}
  return best?best.n:null;
 }
 // 한 문단(또는 표의 한 칸) 글자에서 고칠 곳을 찾는다. 글자 위치만 돌려주고 직접 바꾸지는 않는다.
 function scan(text,side){
  const edits=[],skipped=[],codes=[...text.matchAll(CODE)];
  codes.forEach((m,i)=>{
   const digits=m.index+m[0].length-2,cited=Number(m[1]);
   const from=Math.max(i?codes[i-1].index+codes[i-1][0].length:0,m.index-70);
   const before=text.slice(from,m.index).replace(/[\s(\[「『<]+$/,'');
   const cut=Math.max(...[',','.',';',':',')',']','」','』'].map(c=>before.lastIndexOf(c)));
   const named=before.length&&cut!==before.length-1;
   let segment=named?before.slice(cut+1):'',start=from+cut+1,target=null,rename=null;
   if(named){
    OLD_ACTION.lastIndex=0;let a,found=null;while((a=OLD_ACTION.exec(segment)))found=a;
    if(found){target=6;rename={start:start+found.index,end:start+found.index+found[0].length,from:found[0],to:NEW_ACTION};}
    else target=nearest(segment,true);
   }else{
    const to=Math.min(i+1<codes.length?codes[i+1].index:text.length,m.index+m[0].length+40);
    const after=text.slice(m.index+m[0].length,to).replace(/^[\s)\]」』:\-–]+/,'');
    target=nearest(after.split(/[,.;(\[]/)[0],false);
   }
   if(target===null&&side){target=nearest(side.before||'',true);if(target===null)target=nearest(side.after||'',false);}
   const where={index:m.index,code:m[0],cited};
   if(target===null){if(MOVED[cited]||cited>17)skipped.push({...where,why:'옆에 절차서 이름이 없어 자동으로 바꾸지 않았습니다.'});return;}
   if(target===cited&&!rename)return;
   if(!rename&&MOVED[cited]!==target){skipped.push({...where,why:'이름은 '+TITLE[target]+'(QP-'+pad(target)+')인데 번호가 예상과 달라 자동으로 바꾸지 않았습니다.'});return;}
   if(rename)edits.push({...rename,kind:'name'});
   if(target!==cited)edits.push({start:digits,end:digits+2,from:pad(cited),to:pad(target),kind:'number',code:m[0],title:TITLE[target]});
  });
  return {edits,skipped};
 }
 function applyEdits(text,edits,mark){
  let out=text;for(const e of [...edits].sort((a,b)=>b.start-a.start))out=out.slice(0,e.start)+(mark?'\u0001'+e.to+'\u0002':e.to)+out.slice(e.end);return out;
 }
 const squeeze=s=>String(s).replace(/\s+/g,' ').trim();
 function snippet(text,edits,lead){
  const lo=Math.max(0,Math.min(...edits.map(e=>e.start))-34),hi=Math.min(text.length,Math.max(...edits.map(e=>e.end))+16);
  const local=edits.map(e=>({...e,start:e.start-lo,end:e.end-lo})),part=text.slice(lo,hi),head=(lead?squeeze(lead)+' · ':'')+(lo?'…':''),tail=hi<text.length?'…':'';
  return {before:head+squeeze(part)+tail,after:head+squeeze(applyEdits(part,local,true))+tail};
 }

 // ── 본문 HTML: 문단·표 칸 단위로 글자를 이어 붙여 찾고, 글자 조각(text node)만 바꾼다. 태그·서식은 그대로 둔다.
 const BLOCK='p,li,td,th,h1,h2,h3,h4,div';
 function fixBody(html,doc){
  const box=doc.createElement('template');box.innerHTML=html;
  const groups=new Map(),walker=doc.createTreeWalker(box.content,5);let node;
  while((node=walker.nextNode())){
   if(node.nodeType===1&&node.tagName!=='BR')continue;
   const block=node.parentElement?.closest(BLOCK)||box.content;
   if(!groups.has(block))groups.set(block,[]);
   groups.get(block).push(node.nodeType===1?{nodeValue:' ',fixed:true}:node); // <br>은 글자 위치만 차지하고 고치지 않는다
  }
  const changes=[],skipped=[];
  for(const [block,nodes] of groups){
   const text=nodes.map(n=>n.nodeValue).join('');if(!/QP/.test(text))continue;
   const cell=block.closest?.('td,th'),side=cell&&squeeze(text).length<24?{before:cell.previousElementSibling?.textContent||'',after:cell.nextElementSibling?.textContent||''}:null;
   const found=scan(text,side);
   for(const s of found.skipped)skipped.push({text:squeeze(text.slice(Math.max(0,s.index-34),s.index+s.code.length+16)),why:s.why});
   if(!found.edits.length)continue;
   // 문단 안에서 서로 떨어진 인용은 따로 보여 준다.
   const sorted=[...found.edits].sort((a,b)=>a.start-b.start),sets=[];
   for(const e of sorted){const last=sets[sets.length-1];if(last&&e.start-last[last.length-1].end<60)last.push(e);else sets.push([e]);}
   for(const set of sets)changes.push(snippet(text,set,side?.before));
   let offset=0;const spans=nodes.map(n=>{const s={node:n,start:offset,end:offset+n.nodeValue.length};offset=s.end;return s;});
   for(const e of sorted.reverse()){
    let written=false;
    for(const s of spans){
     if(s.node.fixed||s.end<=e.start||s.start>=e.end)continue;
     const a=Math.max(e.start,s.start)-s.start,b=Math.min(e.end,s.end)-s.start,value=s.node.nodeValue;
     s.node.nodeValue=value.slice(0,a)+(written?'':e.to)+value.slice(b);written=true;
    }
   }
  }
  return {html:changes.length?box.innerHTML:html,changes,skipped};
 }
 // ── 머리글·바닥글: 개정번호 숫자와 제정일 날짜만 바꾼다.
 function fixEdge(html,revision,date,doc){
  if(!html)return html;
  const box=doc.createElement('template');box.innerHTML=html;let changed=false;
  const walker=doc.createTreeWalker(box.content,4);let node;
  while((node=walker.nextNode())){
   let value=node.nodeValue.replace(/(Rev\.?\s*)(\d{1,2})(?!\d)/gi,(m,a)=>a+pad(revision));
   if(date)value=value.replace(/2022([.\-])\s?10\1\s?07/g,date);
   if(value!==node.nodeValue){node.nodeValue=value;changed=true;}
  }
  return changed?box.innerHTML:html;
 }
 const TARGET_DATE='2025.10.10';
 function targetRevision(key,current){
  if(!/^DFEN-Q[MP]-\d{2}$/.test(key))return current;
  const want=key==='DFEN-QM-02'?4:3;return Number(current)>=want?Number(current):want;
 }
 function plan(record,doc){
  const key=record.doc_key,book=/^DFEN-Q[MP]-\d{2}$/.test(key),revision=targetRevision(key,record.revision);
  const payload=JSON.parse(JSON.stringify(record.payload)),changes=[],skipped=[];let edges=false;
  for(const section of payload.sections||[]){
   if(!/-00$/.test(key)){const body=fixBody(String(section.html||''),doc);section.html=body.html;changes.push(...body.changes);skipped.push(...body.skipped);}
   if(book){
    const date=key==='DFEN-QM-02'&&record.effective_date?String(record.effective_date).slice(0,10).replace(/-/g,'.'):TARGET_DATE;
    const header=fixEdge(section.header||'',revision,date,doc),footer=fixEdge(section.footer||'',revision,'',doc);
    if(header!==(section.header||'')||footer!==(section.footer||''))edges=true;
    section.header=header;section.footer=footer;
   }
  }
  const revised=Number(record.revision)!==revision;
  return {key,title:record.title||'',from:Number(record.revision),to:revision,revised,edges,changes,skipped,payload,record,needed:revised||edges||changes.length>0};
 }
 const core={scan,applyEdits,fixBody,fixEdge,plan,TITLE};
 if(typeof module!=='undefined'&&module.exports){module.exports=core;return;}

 // ── 화면
 const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
 const bridge=()=>root.DFQualityBridge;
 const kindOf=key=>/-QM-/.test(key)?'manual':/-QP-/.test(key)?'procedure':'instruction';
 const REASON='절차서 번호 인용·개정번호 정리 (Rev.03 최종본 기준)';
 const S={busy:false,plans:[],blocked:[],cancel:[],skipped:[],error:'',done:null,progress:''};
 const bodyText=payload=>(payload?.sections||[]).map(x=>String(x?.html||'')).join(' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,'');
 async function call(promise){const r=await promise;if(r?.error)throw Error(r.error.message||'서버 요청에 실패했습니다.');return Array.isArray(r?.data)&&r.data.length===1?r.data[0]:r?.data;}
 function allowed(){const b=bridge(),ctx=b?.context?.()||{};return !!ctx.api&&String(ctx.profile?.role||'').toLowerCase()==='admin';}

 async function build(){
  const api=bridge().context().api;
  const index=await call(api.rpc('df_qw_current_index'));
  const keys=(Array.isArray(index)?index:[index]).map(x=>x?.doc_key).filter(k=>/^DFEN-Q[MPI]-\d{2}$/.test(k||'')).sort();
  const records=[];
  for(let i=0;i<keys.length;i+=6){
   S.progress='문서 읽는 중 '+Math.min(i+6,keys.length)+' / '+keys.length;draw();
   records.push(...await Promise.all(keys.slice(i,i+6).map(k=>call(api.rpc('df_qw_current',{p_key:k})))));
  }
  const working=await call(api.from('quality_workspace_revisions').select('id,doc_key,revision,status,approval_id,lock_version,payload,created_at,updated_at').in('status',['draft','submitted']));
  const open=new Map();for(const w of Array.isArray(working)?working:working?[working]:[]){if(!open.has(w.doc_key))open.set(w.doc_key,[]);open.get(w.doc_key).push(w);}
  S.plans=[];S.blocked=[];S.cancel=[];S.skipped=[];
  for(const record of records){
   if(!record?.payload)continue;
   const p=plan(record,document);
   for(const s of p.skipped)S.skipped.push({key:p.key,...s});
   if(!p.needed)continue;
   const drafts=open.get(p.key)||[];
   const busy=drafts.find(w=>w.status==='submitted'||w.approval_id),edited=drafts.find(w=>w.status==='draft'&&!w.approval_id&&w.updated_at!==w.created_at&&bodyText(w.payload)!==bodyText(record.payload));
   if(busy){S.blocked.push({key:p.key,title:p.title,why:'결재 중인 개정안이 있어 건너뜁니다.'});continue;}
   if(edited){S.blocked.push({key:p.key,title:p.title,why:'작성 중인 개정안에 고친 내용이 있어 건너뜁니다.'});continue;}
   for(const w of drafts)S.cancel.push({id:w.id,key:p.key,revision:w.revision,lock:w.lock_version});
   S.plans.push(p);
  }
 }
 function download(name,data){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
 }
 async function apply(){
  if(S.busy||!S.plans.length||!allowed())return;
  const api=bridge().context().api;S.busy=true;S.error='';
  let finished=0;
  try{
   const stamp=new Date().toISOString().slice(0,10).replace(/-/g,'');
   download('품질문서_정정전_백업_'+stamp+'.json',{format:'dreamforen.quality.fix-backup.v1',saved_at:new Date().toISOString(),records:S.plans.map(p=>p.record)});
   for(const c of S.cancel){
    S.progress='빈 개정안 취소 중 · '+c.key.replace('DFEN-','');draw();
    await call(api.rpc('df_qw_cancel',{p_id:c.id,p_expected:c.lock,p_reason:'내용 변경 없이 만들어진 개정안 정리'}));
   }
   S.cancel=[];
   for(const p of S.plans){
    S.progress='적용 중 '+(finished+1)+' / '+S.plans.length+' · '+p.key.replace('DFEN-','');draw();
    const now=await call(api.rpc('df_qw_current',{p_key:p.key}));
    if(now.lock_version!==p.record.lock_version||now.basis_id!==p.record.basis_id||now.basis_version!==p.record.basis_version)throw Error(p.key+': 미리보기 이후 문서가 바뀌었습니다. 창을 닫고 다시 열어 주세요.');
    await call(api.rpc('df_qw_correct',{p_key:p.key,p_basis:now.basis_id,p_basis_version:now.basis_version,p_expected:now.lock_version,p_reason:REASON,p_payload:p.payload,p_title:now.title,p_revision:p.to}));
    const saved=await call(api.rpc('df_qw_current',{p_key:p.key}));
    if(Number(saved.revision)!==p.to||bodyText(saved.payload)!==bodyText(p.payload))throw Error(p.key+': 저장된 내용이 예상과 다릅니다. 여기서 멈췄습니다.');
    finished++;
   }
   S.done={count:finished};S.plans=[];
   try{localStorage.removeItem('dfQualityOverviewText:v2');}catch(_){}
   root.DFQualityOverview?.load?.(true);
  }catch(e){
   S.error=(e.message||'적용하지 못했습니다.')+(finished?' 앞의 '+finished+'건은 적용되었고, 아래에는 남은 문서만 보입니다.':'');
   if(finished){try{localStorage.removeItem('dfQualityOverviewText:v2');}catch(_){}root.DFQualityOverview?.load?.(true);}
   try{await build();}catch(_){S.plans=[];} // 남은 것만 다시 계산
  }
  finally{S.busy=false;S.progress='';draw();}
 }

 function dialog(){
  let d=document.getElementById('dfQfixPopup');
  if(!d){d=document.createElement('dialog');d.id='dfQfixPopup';d.className='df-qov-popup df-qfix';d.setAttribute('aria-labelledby','dfQfixTitle');document.body.append(d);
   d.addEventListener('click',e=>{
    if(e.target.closest('[data-qfix-close]')){if(!S.busy)d.close();return;}
    if(e.target.closest('[data-qfix-apply]')){if(confirm('미리보기 내용대로 '+S.plans.length+'개 문서를 정정합니다.\n현재 문서는 백업 파일로 내려받고, 수정 전후가 서버 수정 이력에 남습니다.\n적용할까요?'))apply();}
   });
   d.addEventListener('cancel',e=>{if(S.busy)e.preventDefault();});
   d.addEventListener('close',()=>d.remove());
  }
  return d;
 }
 const short=key=>key.replace('DFEN-','');
 function draw(){
  const d=document.getElementById('dfQfixPopup');if(!d)return;
  const cites=S.plans.reduce((n,p)=>n+p.changes.length,0),revised=S.plans.filter(p=>p.revised).length;
  let body;
  if(S.progress&&!S.plans.length&&!S.done)body='<p class="df-qov-message">'+esc(S.progress)+'</p>';
  else if(S.done)body='<p class="df-qov-message"><b>'+S.done.count+'개 문서를 정정했습니다.</b><br>한눈에 보기를 새로 읽었습니다. 문서를 열어 머리글과 관련 문서 항목을 확인해 주세요.</p>';
  else if(!S.plans.length&&!S.blocked.length&&!S.error)body='<p class="df-qov-message">고칠 곳이 없습니다. 번호와 개정번호가 이미 맞습니다.</p>';
  else{
   const groups=[['매뉴얼',/-QM-/],['절차서',/-QP-/],['지침서',/-QI-/]];
   body='<div class="df-qfix-list">'+groups.map(([label,re])=>{
    const list=S.plans.filter(p=>re.test(p.key));if(!list.length)return '';
    const plain=list.filter(p=>!p.changes.length),cited=list.filter(p=>p.changes.length);
    const revLine=list.filter(p=>p.revised),same=revLine.length&&revLine.every(p=>p.from===revLine[0].from&&p.to===revLine[0].to);
    return '<section><h4>'+label+' <span>'+list.length+'건</span></h4>'+
     (plain.length?'<p class="df-qfix-rev">개정번호·머리글만 바뀌는 문서 '+plain.length+'건'+(same?' · Rev.'+pad(revLine[0].from)+' → '+pad(revLine[0].to):'')+'<br><span>'+plain.map(p=>esc(short(p.key))+(p.revised&&!same?' ('+pad(p.from)+'→'+pad(p.to)+')':'')).join(', ')+'</span></p>':'')+
     cited.map(p=>'<article><h5><b>'+esc(short(p.key))+'</b> '+esc(p.title)+(p.revised?'<em>Rev.'+pad(p.from)+' → '+pad(p.to)+'</em>':'')+'</h5><ul>'+
      p.changes.map(c=>'<li><del>'+esc(c.before)+'</del><ins>'+esc(c.after).replace(/\u0001/g,'<b>').replace(/\u0002/g,'</b>')+'</ins></li>').join('')+'</ul></article>').join('')+'</section>';
   }).join('')+
   (S.cancel.length?'<section><h4>함께 정리 <span>'+S.cancel.length+'건</span></h4><p class="df-qfix-rev">내용을 고치지 않고 만들어만 둔 개정안을 취소합니다.<br><span>'+S.cancel.map(c=>esc(short(c.key))+' Rev.'+pad(c.revision)+' 개정안').join(', ')+'</span></p></section>':'')+
   (S.blocked.length?'<section><h4>건너뛰는 문서 <span>'+S.blocked.length+'건</span></h4><ul class="df-qfix-plain">'+S.blocked.map(b=>'<li><b>'+esc(short(b.key))+'</b> '+esc(b.title)+' — '+esc(b.why)+'</li>').join('')+'</ul></section>':'')+
   (S.skipped.length?'<section><h4>직접 확인할 곳 <span>'+S.skipped.length+'건</span></h4><ul class="df-qfix-plain">'+S.skipped.map(s=>'<li><b>'+esc(short(s.key))+'</b> '+esc(s.text)+'<br><span>'+esc(s.why)+'</span></li>').join('')+'</ul></section>':'')+'</div>';
  }
  d.innerHTML='<header><div><h3 id="dfQfixTitle">번호 · 개정번호 정정</h3><p>'+(S.plans.length?'문서 '+S.plans.length+'건 · 인용 번호 '+cites+'곳 · 개정번호 '+revised+'건. 아직 아무것도 바뀌지 않았습니다.':'절차서 번호 인용과 개정번호를 최종본에 맞춥니다.')+'</p></div><button type="button" data-qfix-close'+(S.busy?' disabled':'')+'>닫기</button></header>'+
   '<div class="df-qov-table">'+body+'</div>'+
   (S.error?'<p class="df-qfix-error" role="alert">'+esc(S.error)+'</p>':'')+
   '<footer>'+(S.busy?'<span class="df-qfix-progress">'+esc(S.progress)+'</span>':'<span class="df-qfix-progress">'+(S.plans.length?'적용 전에 현재 문서를 백업 파일로 내려받습니다.':'')+'</span>')+
   (S.plans.length?'<button type="button" data-qfix-apply'+(S.busy?' disabled':'')+'>'+S.plans.length+'개 문서에 적용</button>':'')+'</footer>';
 }
 async function open(){
  if(!allowed()){alert('관리자만 사용할 수 있습니다.');return;}
  if(S.busy)return;
  const d=dialog();S.plans=[];S.blocked=[];S.cancel=[];S.skipped=[];S.error='';S.done=null;S.progress='문서 읽는 중';
  draw();if(!d.open)d.showModal();
  S.busy=true;
  try{await build();}catch(e){S.error=e.message||'문서를 읽지 못했습니다.';}
  finally{S.busy=false;S.progress='';draw();}
 }
 root.DFQualityFix2026={open,allowed,core};
})(typeof window!=='undefined'?window:globalThis);
