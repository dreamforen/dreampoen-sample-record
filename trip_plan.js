/* 출장일정표 (v120.75, v120.83: 달 넘기기 화살표·휴일 빨간색) — 일정관리에서 새 창으로 여는 화면.
   엑셀 월별 시트와 같은 모양으로 보여 주고, 칸을 바로 고쳐 Supabase(trip_plan_sheets)에 저장한다.
   일정관리(달력·일정등록)와 업체현황 자료는 읽지도 쓰지도 않는다. */
(function(){
  'use strict';
  const M=window.DFTripPlanModel,$=sel=>document.querySelector(sel),$$=sel=>[...document.querySelectorAll(sel)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const TABLE='trip_plan_sheets',now=new Date(),clone=v=>JSON.parse(JSON.stringify(v));
  const S={year:now.getFullYear(),month:now.getMonth()+1,data:M.normalize({}),rev:0,months:{},dirty:new Set(),undo:[],redo:[],sel:{r1:0,c1:0,r2:0,c2:0},editing:false,dragging:false,clip:null,
    saving:null,saveTimer:0,client:null,uid:'',ready:false,offline:false,noTable:false,lastStaff:null,loadTicket:0,savedAt:''};

  /* ── 연결: 통합관리 창(연 창)의 로그인을 그대로 쓴다. 그 창이 없으면 이 창에서 직접 연결한다. ── */
  function bridge(){try{const o=window.opener;if(o&&!o.closed&&o.DFTripPlanBridge)return o.DFTripPlanBridge;}catch(_){}return null;}
  let own=null;
  async function connect(){
    const b=bridge();
    if(b){const c=b.client(),u=b.user();if(c&&u?.id){S.client=c;S.uid=String(u.id);return true;}}
    try{
      const cfg=window.DREAMFOREN_CONFIG||{},url=String(cfg.supabaseUrl||'').replace(/\/$/,''),key=String(cfg.supabasePublishableKey||'');
      if(!own&&window.supabase?.createClient&&url&&key){
        const session=window.DF_AUTH_STORAGE?.create(url),auth={persistSession:true,autoRefreshToken:true,detectSessionInUrl:false};
        if(session){auth.storageKey=session.storageKey;auth.storage=session.storage;}
        own=window.supabase.createClient(url,key,{auth});
      }
      if(own){const r=await own.auth.getSession(),user=r.data?.session?.user;if(user?.id){S.client=own;S.uid=String(user.id);return true;}}
    }catch(_){}
    S.client=null;S.uid='';return false;
  }
  const missingTable=e=>!!e&&(e.code==='42P01'||e.code==='PGRST205'||/could not find the table|relation .* does not exist|schema cache/i.test(String(e.message||'')));
  function status(text,tone){const el=$('#tpStatus');if(!el)return;el.textContent=text||'';el.dataset.tone=tone||'';}
  function banner(html){const el=$('#tpBanner');if(!el)return;el.innerHTML=html||'';el.hidden=!html;}

  /* ── 불러오기 ── */
  async function latestStaff(){
    if(S.lastStaff)return S.lastStaff;
    try{const r=await S.client.from(TABLE).select('year,month,data').order('year',{ascending:false}).order('month',{ascending:false}).limit(1);const staff=r.data?.[0]?.data?.staff;if(Array.isArray(staff)&&staff.length)S.lastStaff=M.normalize({staff}).staff;}catch(_){}
    return S.lastStaff;
  }
  async function loadIndex(){
    S.months={};if(!S.client||S.noTable)return;
    const r=await S.client.from(TABLE).select('month,revision,updated_at').eq('year',S.year);
    if(r.error){if(missingTable(r.error))S.noTable=true;return;}
    for(const row of r.data||[])S.months[row.month]={rev:row.revision,at:row.updated_at};
  }
  async function load(){
    const ticket=++S.loadTicket;clearTimeout(S.saveTimer);
    S.dirty.clear();S.undo=[];S.redo=[];S.clip=null;S.rev=0;S.savedAt='';stopEdit(false);
    status('불러오는 중…');
    if(!S.client&&!(await connect())){S.offline=true;S.data=M.blank(S.year,S.month,S.lastStaff);S.ready=true;render();banner('<b>로그인이 필요합니다.</b> 통합관리 창에서 로그인한 뒤 [출장일정표]를 다시 열어주세요. 지금 고친 내용은 저장되지 않습니다.');status('저장 안 됨','bad');return;}
    S.offline=false;await loadIndex();if(ticket!==S.loadTicket)return;
    let row=null;
    if(!S.noTable){
      const r=await S.client.from(TABLE).select('data,revision,updated_at').eq('year',S.year).eq('month',S.month).maybeSingle();
      if(ticket!==S.loadTicket)return;
      if(r.error){if(missingTable(r.error))S.noTable=true;else{S.data=M.blank(S.year,S.month,S.lastStaff);S.ready=true;render();status('불러오지 못했습니다 · '+(r.error.message||''),'bad');return;}}
      row=r.data||null;
    }
    if(row){S.data=M.normalize(row.data);S.rev=Number(row.revision)||1;S.savedAt=row.updated_at||'';S.lastStaff=S.data.staff;}
    else S.data=M.blank(S.year,S.month,S.noTable?S.lastStaff:await latestStaff());
    if(ticket!==S.loadTicket)return;
    S.ready=true;S.sel={r1:0,c1:0,r2:0,c2:0};firstActive();render();
    if(S.noTable){banner('<b>저장할 자리가 아직 없습니다.</b> Supabase에서 <code>SQL_v120_75_trip_plan.sql</code>을 한 번 실행하면 저장됩니다. 그 전에는 고친 내용이 이 창에만 남습니다.');status('저장 안 됨','bad');}
    else{banner('');status(row?savedText():'아직 저장된 내용이 없는 달입니다');}
  }
  const savedText=()=>{if(!S.savedAt)return '저장됨';const d=new Date(S.savedAt);return '저장됨 · '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};

  /* ── 저장: 고치면 잠깐 뒤 자동 저장. 다른 사람이 먼저 저장했으면 최신 자료 위에 내가 고친 칸만 얹어 다시 저장한다. ── */
  function touch(keys){for(const k of keys)S.dirty.add(k);if(S.noTable||!S.client){status('저장 안 됨','bad');return;}status('고친 내용이 있습니다');clearTimeout(S.saveTimer);S.saveTimer=setTimeout(()=>save(),1200);}
  async function save(){
    clearTimeout(S.saveTimer);
    if(S.saving)return S.saving.then(()=>S.dirty.size?save():true);
    if(!S.dirty.size)return true;
    if(S.noTable||!S.client){status('저장 안 됨','bad');return false;}
    const year=S.year,month=S.month;
    S.saving=(async()=>{
      status('저장 중…');
      for(let attempt=0;attempt<4;attempt++){
        const sending=[...S.dirty],payload=clone(S.data),at=new Date().toISOString();
        let r;
        if(!S.rev)r=await S.client.from(TABLE).insert({year,month,data:payload,revision:1,updated_by:S.uid,updated_at:at}).select('revision,updated_at');
        else r=await S.client.from(TABLE).update({data:payload,revision:S.rev+1,updated_by:S.uid,updated_at:at}).eq('year',year).eq('month',month).eq('revision',S.rev).select('revision,updated_at');
        if(year!==S.year||month!==S.month)return true;
        if(r.error&&missingTable(r.error)){S.noTable=true;status('저장 안 됨','bad');return false;}
        const conflict=r.error?String(r.error.code)==='23505':!(r.data||[]).length;
        if(r.error&&!conflict){status('저장하지 못했습니다 · '+(r.error.message||'')+' (다시 시도하려면 [저장])','bad');return false;}
        if(!conflict){
          S.rev=Number(r.data[0].revision)||S.rev+1;S.savedAt=r.data[0].updated_at||at;S.months[month]={rev:S.rev,at:S.savedAt};S.lastStaff=S.data.staff;
          for(const k of sending)S.dirty.delete(k);
          if(S.dirty.size)continue;
          status(savedText(),'ok');markTabs();return true;
        }
        const fresh=await S.client.from(TABLE).select('data,revision,updated_at').eq('year',year).eq('month',month).maybeSingle();
        if(year!==S.year||month!==S.month)return true;
        if(fresh.error||!fresh.data){status('저장하지 못했습니다. 잠시 뒤 [저장]을 눌러주세요.','bad');return false;}
        S.data=M.merge(fresh.data.data,S.data,S.dirty);S.rev=Number(fresh.data.revision)||1;render();
      }
      status('다른 사람과 저장이 겹쳤습니다. [저장]을 다시 눌러주세요.','bad');return false;
    })();
    try{return await S.saving;}catch(error){status('저장하지 못했습니다 · '+(error?.message||error),'bad');return false;}finally{S.saving=null;}
  }
  /* 다른 사람이 고친 내용을 가끔 확인해 가져온다(내가 고치는 중이 아닐 때만). */
  async function refresh(){
    if(!S.ready||!S.client||S.noTable||S.dirty.size||S.saving||S.editing||document.visibilityState!=='visible')return;
    const year=S.year,month=S.month,r=await S.client.from(TABLE).select('data,revision,updated_at').eq('year',year).eq('month',month).maybeSingle();
    if(r.error||!r.data||year!==S.year||month!==S.month||S.dirty.size||S.saving||S.editing)return;
    if(Number(r.data.revision)!==S.rev){S.data=M.normalize(r.data.data);S.rev=Number(r.data.revision);S.savedAt=r.data.updated_at||'';S.undo=[];S.redo=[];render();status(savedText()+' · 다른 사람이 고친 내용을 가져왔습니다','ok');}
  }

  /* ── 그리기 ── */
  const weeks=()=>M.weeks(S.year,S.month),staffN=()=>S.data.staff.length,cols=()=>M.columnCount(staffN());
  function slot(r,c){const w=weeks()[r];if(!w)return null;const info=M.column(c,staffN()),day=w[info.day];return day?{day,key:M.key(day,info.col),memo:info.memo}:null;}
  function firstActive(){const w=weeks();for(let r=0;r<w.length;r++)for(let c=0;c<cols();c++)if(slot(r,c)){S.sel={r1:r,c1:c,r2:r,c2:c};return;}}
  function render(){
    const n=staffN(),block=n+1,ws=weeks();
    $('#tpMonth').textContent=S.year+'년 '+S.month+'월';$('#tpPrev').disabled=!M.shiftMonth(S.year,S.month,-1);$('#tpNext').disabled=!M.shiftMonth(S.year,S.month,1);document.title='출장일정표 '+S.year+'년 '+S.month+'월';
    let html='<colgroup>'+Array.from({length:5},()=>'<col span="'+n+'"><col class="tp-col-memo">').join('')+'</colgroup>';
    ws.forEach((w,r)=>{
      html+='<tr class="tp-date">'+w.map((day,d)=>'<th colspan="'+block+'"'+(day?' data-day="'+day+'"'+(M.holiday(S.data,S.year,S.month,day)?' class="hol"':'')+' title="'+esc(M.holiday(S.data,S.year,S.month,day)?M.holiday(S.data,S.year,S.month,day)+' · 휴일':'두 번 누르면 날짜 옆에 글(공휴일 등)을 적을 수 있습니다. 글을 적은 날은 빨간색으로 나옵니다')+'"':' class="off"')+'><b>'+esc(M.label(S.data,day))+'</b><span>'+M.DAY_NAMES[d]+'</span></th>').join('')+'</tr>';
      html+='<tr class="tp-names">'+w.map(day=>S.data.staff.map(name=>'<td'+(day?'':' class="off"')+'>'+esc(name)+'</td>').join('')+'<td class="memo'+(day?'':' off')+'">비고</td>').join('')+'</tr>';
      html+='<tr class="tp-cells">';
      for(let c=0;c<cols();c++){const s=slot(r,c),cell=s?S.data.cells[s.key]:null;html+='<td data-r="'+r+'" data-c="'+c+'" class="tp-cell'+(s?'':' off')+(s?.memo?' memo':'')+'"'+(cell?.c?' style="background:'+cell.c+'"':'')+'><div>'+esc(cell?.t||'')+'</div></td>';}
      html+='</tr>';
    });
    $('#tpGrid').innerHTML=html;
    for(const k of ['notes','cycle','team']){const el=$('#tp-'+k);if(el&&document.activeElement!==el)el.value=S.data[k];}
    paint();palette();markTabs();
  }
  function step(delta){const t=M.shiftMonth(S.year,S.month,delta);if(t)go(t.year,t.month);}
  function markTabs(){$$('#tpTabs [data-month]').forEach(b=>{const m=Number(b.dataset.month);b.classList.toggle('on',m===S.month);b.classList.toggle('has',!!S.months[m]);b.setAttribute('aria-selected',String(m===S.month));});}
  const rect=()=>({r1:Math.min(S.sel.r1,S.sel.r2),r2:Math.max(S.sel.r1,S.sel.r2),c1:Math.min(S.sel.c1,S.sel.c2),c2:Math.max(S.sel.c1,S.sel.c2)});
  function paint(){
    const a=rect(),clip=S.clip?.rect;
    $$('#tpGrid .tp-cell').forEach(td=>{
      const r=Number(td.dataset.r),c=Number(td.dataset.c),inSel=r>=a.r1&&r<=a.r2&&c>=a.c1&&c<=a.c2;
      td.classList.toggle('sel',inSel);td.classList.toggle('act',r===S.sel.r1&&c===S.sel.c1);
      td.classList.toggle('copied',!!clip&&clip.year===S.year&&clip.month===S.month&&r>=clip.r1&&r<=clip.r2&&c>=clip.c1&&c<=clip.c2);
    });
    place();
    const count=(a.r2-a.r1+1)*(a.c2-a.c1+1),s=slot(S.sel.r1,S.sel.c1);
    $('#tpWhere').textContent=s?(S.month+'월 '+s.day+'일 · '+(s.memo?'비고':S.data.staff[M.column(S.sel.c1,staffN()).col])+(count>1?' 외 '+(count-1)+'칸':'')):'';
  }
  function palette(){
    const used=new Set(Object.values(S.data.cells).map(c=>c.c).filter(Boolean)),known=new Set(M.PALETTE.map(p=>p.color));
    const extra=[...used].filter(c=>!known.has(c)).slice(0,6);
    $('#tpPaint').innerHTML=M.PALETTE.map(p=>'<button type="button" data-color="'+p.color+'" style="background:'+p.color+'">'+p.name+'</button>').join('')+extra.map(c=>'<button type="button" class="swatch" data-color="'+c+'" style="background:'+c+'" title="이 달에 쓰인 색 '+c+'" aria-label="색 '+c+'"></button>').join('')+'<button type="button" data-color="">색 없음</button>';
  }
  const tdAt=(r,c)=>$('#tpGrid .tp-cell[data-r="'+r+'"][data-c="'+c+'"]');
  /* 입력 상자는 늘 고른 칸 위에 놓여 있다(한글 입력이 첫 글자부터 들어오게). 고치는 중에만 보인다. */
  function place(){
    const ed=$('#tpEdit'),td=tdAt(S.sel.r1,S.sel.c1),wrap=$('#tpWrap');if(!ed||!td||!wrap)return;
    const a=td.getBoundingClientRect(),b=wrap.getBoundingClientRect();
    ed.style.left=(a.left-b.left+wrap.scrollLeft)+'px';ed.style.top=(a.top-b.top+wrap.scrollTop)+'px';ed.style.width=Math.max(a.width,S.editing?120:0)+'px';ed.style.minHeight=a.height+'px';
    if(S.editing){ed.style.height='auto';ed.style.height=Math.max(a.height,ed.scrollHeight+2)+'px';}else ed.style.height=a.height+'px';
  }
  function focusGrid(){const ed=$('#tpEdit');if(ed&&document.activeElement!==ed)ed.focus({preventScroll:true});}

  /* ── 고치기 (되돌리기 가능한 한 묶음) ── */
  function apply(patch,record=true){
    const keys=[];
    for(const p of patch.cells||[]){if(p.after&&(p.after.t||p.after.c))S.data.cells[p.k]=p.after.c?{t:p.after.t||'',c:p.after.c}:{t:p.after.t||''};else delete S.data.cells[p.k];keys.push('cell:'+p.k);}
    for(const p of patch.labels||[]){if(p.after)S.data.labels[p.k]=p.after;else delete S.data.labels[p.k];keys.push('label:'+p.k);}
    for(const p of patch.meta||[]){S.data[p.name]=clone(p.after);keys.push(p.name);}
    if(!keys.length)return;
    if(record){S.undo.push(patch);if(S.undo.length>200)S.undo.shift();S.redo=[];}
    touch(keys);render();
  }
  const invert=p=>({cells:(p.cells||[]).map(x=>({k:x.k,before:x.after,after:x.before})),labels:(p.labels||[]).map(x=>({k:x.k,before:x.after,after:x.before})),meta:(p.meta||[]).map(x=>({name:x.name,before:x.after,after:x.before}))});
  function undo(){const p=S.undo.pop();if(!p)return;S.redo.push(p);apply(invert(p),false);}
  function redo(){const p=S.redo.pop();if(!p)return;S.undo.push(p);apply(p,false);}
  const same=(a,b)=>(a?.t||'')===(b?.t||'')&&(a?.c||'')===(b?.c||'');
  function cellPatch(list){const cells=[];for(const [k,after] of list){const before=S.data.cells[k]||null,next=after&&(after.t||after.c)?after:null;if(!same(before,next))cells.push({k,before:before?clone(before):null,after:next});}return {cells};}
  function eachSelected(fn){const a=rect();for(let r=a.r1;r<=a.r2;r++)for(let c=a.c1;c<=a.c2;c++){const s=slot(r,c);if(s)fn(s,r,c);}}
  function setColor(color){const list=[];eachSelected(s=>{const cur=S.data.cells[s.key];list.push([s.key,{t:cur?.t||'',c:color}]);});apply(cellPatch(list));focusGrid();}
  function clearText(){const list=[];eachSelected(s=>{const cur=S.data.cells[s.key];if(cur)list.push([s.key,{t:'',c:cur.c||''}]);});apply(cellPatch(list));}

  /* ── 입력 ── */
  function startEdit(keep){
    const s=slot(S.sel.r1,S.sel.c1),ed=$('#tpEdit');if(!s||!ed)return false;
    if(!S.editing){S.editing=true;ed.classList.add('on');if(keep){ed.value=S.data.cells[s.key]?.t||'';ed.setSelectionRange(ed.value.length,ed.value.length);}}
    place();return true;
  }
  function stopEdit(commit){
    const ed=$('#tpEdit');if(!ed)return;
    if(S.editing&&commit){const s=slot(S.sel.r1,S.sel.c1);if(s){const cur=S.data.cells[s.key],t=ed.value.replace(/\r\n?/g,'\n').replace(/\s+$/,'');S.editing=false;ed.classList.remove('on');ed.value='';apply(cellPatch([[s.key,{t,c:cur?.c||''}]]));place();return;}}
    S.editing=false;ed.classList.remove('on');ed.value='';place();
  }
  function move(dr,dc,extend){
    const w=weeks().length,n=cols();let r=extend?S.sel.r2:S.sel.r1,c=extend?S.sel.c2:S.sel.c1;
    for(let i=0;i<w*n;i++){r+=dr;c+=dc;if(c>=n){c=0;r++;}else if(c<0){c=n-1;r--;}if(r<0||r>=w||c<0||c>=n)return;if(slot(r,c))break;}
    if(!slot(r,c))return;
    if(extend){S.sel.r2=r;S.sel.c2=c;}else S.sel={r1:r,c1:c,r2:r,c2:c};
    paint();tdAt(r,c)?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function copyRange(cut){
    const a=rect(),rows=[],cells=[];
    for(let r=a.r1;r<=a.r2;r++){const row=[],keep=[];for(let c=a.c1;c<=a.c2;c++){const s=slot(r,c),cell=s?S.data.cells[s.key]:null;row.push(cell?.t||'');keep.push(cell?clone(cell):null);}rows.push(row);cells.push(keep);}
    const textValue=M.toTsv(rows);S.clip={text:textValue,cells,rect:{...a,year:S.year,month:S.month}};
    if(cut){const list=[];eachSelected(s=>list.push([s.key,null]));apply(cellPatch(list));}else paint();
    return textValue;
  }
  function pasteText(raw){
    const textValue=String(raw??'');if(!textValue)return;
    const internal=S.clip&&S.clip.text.replace(/\r\n/g,'\n')===textValue.replace(/\r\n/g,'\n').replace(/\n$/,'');
    const block=internal?S.clip.cells:M.fromTsv(textValue).map(row=>row.map(t=>({t})));
    if(!block.length)return;
    const a=rect(),single=block.length===1&&block[0].length===1,list=[];
    const h=single?a.r2-a.r1+1:block.length,wd=single?a.c2-a.c1+1:Math.max(...block.map(r=>r.length));
    for(let i=0;i<h;i++)for(let j=0;j<wd;j++){
      const s=slot(a.r1+i,a.c1+j),src=single?block[0][0]:block[i]?.[j];if(!s||src===undefined)continue;
      const cur=S.data.cells[s.key];
      list.push([s.key,internal?(src?{t:src.t||'',c:src.c||''}:null):{t:String(src?.t??'').replace(/\s+$/,''),c:cur?.c||''}]);
    }
    apply(cellPatch(list));
    S.sel={r1:a.r1,c1:a.c1,r2:Math.min(weeks().length-1,a.r1+h-1),c2:Math.min(cols()-1,a.c1+wd-1)};paint();
  }

  /* ── 날짜 옆 글 · 담당자 ── */
  async function ask(title,value,opts={}){
    return new Promise(resolve=>{
      const d=$('#tpDialog');
      d.innerHTML='<form method="dialog" class="tp-ask"><h2>'+esc(title)+'</h2>'+(opts.help?'<p>'+opts.help+'</p>':'')+(opts.area?'<textarea rows="7" aria-label="'+esc(title)+'">'+esc(value)+'</textarea>':'<input type="text" maxlength="60" aria-label="'+esc(title)+'" value="'+esc(value)+'">')+'<div class="tp-actions"><button type="button" value="cancel">취소</button><button type="submit" class="dark" value="ok">확인</button></div></form>';
      const field=d.querySelector('input,textarea');let done=false;
      const finish=v=>{if(done)return;done=true;if(d.open)d.close();resolve(v);focusGrid();};
      d.querySelector('[value=cancel]').onclick=()=>finish(null);d.querySelector('form').onsubmit=e=>{e.preventDefault();finish(field.value);};d.oncancel=()=>finish(null);
      d.showModal();field.focus();field.select?.();
    });
  }
  async function editLabel(day){
    const v=await ask(S.month+'월 '+day+'일 칸에 적을 글',M.label(S.data,day),{help:'예: 25(성탄절). 비우면 날짜만 나옵니다.'});if(v===null)return;
    const next=v.trim()&&v.trim()!==String(day)?v.trim().slice(0,60):'',before=S.data.labels[String(day)]||'';
    if(next!==before)apply({labels:[{k:String(day),before,after:next}]});
  }
  async function editStaff(){
    const v=await ask('담당자 이름',S.data.staff.join('\n'),{area:true,help:'한 줄에 한 명씩 적습니다. 이 달의 표에만 적용되고, 다음에 새로 만드는 달은 가장 최근 달의 이름을 따라갑니다.'});if(v===null)return;
    const staff=v.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,12);if(!staff.length)return;
    const lost=Object.keys(S.data.cells).filter(k=>{const col=k.split(':')[1];return col!=='m'&&Number(col)>=staff.length;}).length;
    if(lost&&!window.confirm('담당자 수를 줄이면 뒤쪽 담당자 칸 '+lost+'개가 화면에서 보이지 않게 됩니다(내용은 지워지지 않고, 담당자를 다시 늘리면 보입니다). 계속할까요?'))return;
    if(staff.join('\n')!==S.data.staff.join('\n'))apply({meta:[{name:'staff',before:clone(S.data.staff),after:staff}]});
  }

  /* ── 엑셀 올리기 ── */
  async function importFile(file){
    if(!file)return;
    if(!window.XLSX){window.alert('엑셀 기능을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해주세요.');return;}
    if(S.noTable||!S.client){window.alert('저장할 자리가 준비된 뒤에 올릴 수 있습니다.');return;}
    if(!(await save())&&S.dirty.size){window.alert('지금 고친 내용을 먼저 저장한 뒤 다시 올려주세요.');return;}
    let wb;try{wb=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellStyles:true});}catch(_){window.alert('엑셀 파일을 읽지 못했습니다. .xlsx 파일인지 확인해주세요.');return;}
    const base=S.year,year=M.guessYear(wb,window.XLSX,[base,base-1,base+1,base-2,base+2]);
    if(!year){window.alert('이 파일에서 월별 일정 시트(예: "12월")를 찾지 못했습니다.');return;}
    const parsed=M.parseWorkbook(wb,window.XLSX,year),found=Object.keys(parsed.months).map(Number).sort((a,b)=>a-b);
    const saved=await S.client.from(TABLE).select('month,revision').eq('year',year);if(saved.error){window.alert('저장된 달을 확인하지 못했습니다. 잠시 뒤 다시 해주세요.');return;}
    const have=new Map((saved.data||[]).map(r=>[r.month,r.revision]));
    const d=$('#tpDialog');
    d.innerHTML='<form method="dialog" class="tp-ask tp-import"><h2>'+year+'년 일정 올리기</h2><p>파일의 요일을 달력과 맞춰 보니 <b>'+year+'년</b> 자료입니다. 올릴 달을 골라주세요. 이미 저장된 달은 <b>파일 내용으로 바뀝니다.</b></p><ul>'+
      found.map(m=>'<li><label><input type="checkbox" name="m" value="'+m+'" '+(have.has(m)?'':'checked')+'> <b>'+m+'월</b> <span>'+parsed.months[m].filled+'칸'+(have.has(m)?' · <em>이미 저장된 내용 있음</em>':'')+'</span></label></li>').join('')+'</ul>'+
      (parsed.skipped.length?'<p class="warn">읽지 못한 시트: '+parsed.skipped.map(s=>esc(s.sheet)+' ('+esc(s.reason)+')').join(', ')+'</p>':'')+
      '<div class="tp-actions"><button type="button" data-all>전체 선택</button><button type="button" value="cancel">취소</button><button type="submit" class="dark">고른 달 올리기</button></div></form>';
    const go=await new Promise(resolve=>{let done=false;const finish=v=>{if(done)return;done=true;if(d.open)d.close();resolve(v);};
      d.querySelector('[data-all]').onclick=()=>d.querySelectorAll('[name=m]').forEach(c=>c.checked=true);
      d.querySelector('[value=cancel]').onclick=()=>finish(null);d.oncancel=()=>finish(null);
      d.querySelector('form').onsubmit=e=>{e.preventDefault();finish([...d.querySelectorAll('[name=m]:checked')].map(c=>Number(c.value)));};d.showModal();});
    if(!go||!go.length){focusGrid();return;}
    status('올리는 중…');let ok=0;const failed=[];
    for(const month of go){
      const data=parsed.months[month].data,at=new Date().toISOString(),rev=have.get(month);
      const r=rev?await S.client.from(TABLE).update({data,revision:rev+1,updated_by:S.uid,updated_at:at}).eq('year',year).eq('month',month).eq('revision',rev).select('revision')
        :await S.client.from(TABLE).insert({year,month,data,revision:1,updated_by:S.uid,updated_at:at}).select('revision');
      if(r.error||!(r.data||[]).length)failed.push(month+'월');else ok++;
    }
    S.year=year;if(!go.includes(S.month))S.month=go[0];
    await load();
    status(ok+'개 달을 올렸습니다'+(failed.length?' · 올리지 못함: '+failed.join(', '):''),failed.length?'bad':'ok');
  }

  /* ── 엑셀로 받기 (지금 쓰는 시트와 같은 배치) ── */
  let excelPending=null;
  function loadExcelJS(){
    if(window.ExcelJS?.Workbook)return Promise.resolve(window.ExcelJS);
    if(excelPending)return excelPending;
    excelPending=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';const t=setTimeout(()=>fail(),18000);
      function fail(){clearTimeout(t);s.remove();reject(Error('엑셀 기능을 불러오지 못했습니다. 인터넷 연결을 확인해주세요.'));}
      s.onload=()=>{clearTimeout(t);window.ExcelJS?.Workbook?resolve(window.ExcelJS):fail();};s.onerror=fail;document.head.append(s);}).finally(()=>{excelPending=null;});
    return excelPending;
  }
  function buildWorkbook(ExcelJS,year,byMonth,staffFallback){
    const wb=new ExcelJS.Workbook(),thin={style:'thin',color:{argb:'FF808080'}},border={top:thin,left:thin,bottom:thin,right:thin};
    const fill=hex=>({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+hex.replace('#','')}});
    for(let month=1;month<=12;month++){
      const data=byMonth[month]?M.normalize(byMonth[month]):M.blank(year,month,staffFallback),n=data.staff.length,block=n+1,total=block*5,ws=wb.addWorksheet(month+'월');
      for(let c=1;c<=total;c++)ws.getColumn(c).width=c%block===0?10:15.6;
      const put=(r1,c1,r2,c2,value,style={})=>{if(r1!==r2||c1!==c2)ws.mergeCells(r1,c1,r2,c2);const cell=ws.getCell(r1,c1);cell.value=value;cell.alignment={horizontal:'center',vertical:'middle',wrapText:true,...(style.alignment||{})};cell.font={name:'맑은 고딕',size:style.size||10,bold:style.bold!==false,...(style.color?{color:{argb:'FF'+style.color.replace('#','')}}:{})};if(style.fill)cell.fill=fill(style.fill);if(style.border!==false)for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)ws.getCell(r,c).border=border;return cell;};
      put(1,1,2,n,month+'월',{size:16,border:false});
      put(1,block+1,1,block+2,'참고 사항',{border:false});put(1,block+3,1,block+3,'측정 출장',{fill:M.COLORS.measure});put(1,block+4,1,block+4,'영업 출장',{fill:M.COLORS.sales});put(1,block+5,1,block+5,'미정',{fill:M.COLORS.pending});
      M.DAY_NAMES.forEach((name,d)=>put(3,d*block+1,4,d*block+block,name,{size:12,fill:'#D9D9D9'}));
      let row=5;
      for(const w of M.weeks(year,month)){
        w.forEach((day,d)=>{const lab=day?M.label(data,day):'';put(row,d*block+1,row,d*block+block,lab&&/^\d+$/.test(lab)?Number(lab):lab,{size:11,fill:'#A6A6A6',color:day&&M.holiday(data,year,month,day)?'#C00000':''});});
        w.forEach((day,d)=>{data.staff.forEach((name,i)=>put(row+1,d*block+1+i,row+1,d*block+1+i,name,{size:9,fill:'#F4B183'}));put(row+1,d*block+block,row+1,d*block+block,'비고',{size:9,fill:'#F4B183'});});
        w.forEach((day,d)=>{for(let i=0;i<block;i++){const cell=day?data.cells[M.key(day,i===n?'m':i)]:null;put(row+2,d*block+1+i,row+4,d*block+1+i,cell?.t||null,{size:9,fill:cell?.c||undefined});}});
        for(let r=row+2;r<=row+4;r++)ws.getRow(r).height=18;
        row+=5;
      }
      row+=1;
      const notes=data.notes.split('\n'),cycle=data.cycle.split('\n').filter(Boolean),left={alignment:{horizontal:'left',vertical:'top'},bold:false,border:false};
      put(row,1,row+Math.max(3,notes.length,cycle.length+1),block+1,data.notes||null,left);
      put(row,block+2,row,block+2,'측정주기',{border:false});
      cycle.forEach((line,i)=>{const at=line.indexOf(' : ');put(row+i,block+3,row+i,block+3,at>0?line.slice(0,at):'',{border:false});put(row+i,block+4,row+i,total,at>0?line.slice(at+3):line,left);});
      const teamRow=row+Math.max(4,notes.length,cycle.length+1)+1;put(teamRow,block+2,teamRow,block+2,'측정팀',{border:false});put(teamRow,block+4,teamRow,total,data.team||null,left);
      ws.pageSetup={orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:1};
    }
    return wb;
  }
  async function exportYear(){
    try{
      status('엑셀 파일을 만드는 중…');await save();
      const ExcelJS=await loadExcelJS(),byMonth={};
      if(S.client&&!S.noTable){const r=await S.client.from(TABLE).select('month,data').eq('year',S.year);if(r.error)throw Error(r.error.message||'불러오기 실패');for(const row of r.data||[])byMonth[row.month]=row.data;}
      byMonth[S.month]=S.data;
      const wb=buildWorkbook(ExcelJS,S.year,byMonth,S.data.staff),buf=await wb.xlsx.writeBuffer();
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));a.download='출장일정표_'+S.year+'년.xlsx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
      status(S.dirty.size?'고친 내용이 있습니다':savedText()||'엑셀 파일을 받았습니다','ok');
    }catch(error){status('엑셀 파일을 만들지 못했습니다 · '+(error?.message||error),'bad');}
  }

  async function go(year,month){if(year===S.year&&month===S.month)return;stopEdit(true);if(S.dirty.size&&!(await save())&&!window.confirm('저장하지 못한 내용이 있습니다. 그래도 다른 달로 옮길까요? (옮기면 그 내용은 사라집니다)'))return;S.year=year;S.month=month;await load();focusGrid();}

  function bind(){
    const grid=$('#tpGrid'),ed=$('#tpEdit');
    grid.addEventListener('mousedown',e=>{
      const td=e.target.closest('.tp-cell');if(!td||e.button!==0)return;const r=Number(td.dataset.r),c=Number(td.dataset.c);if(!slot(r,c))return;
      e.preventDefault();if(S.editing)stopEdit(true);
      if(e.shiftKey){S.sel.r2=r;S.sel.c2=c;}else S.sel={r1:r,c1:c,r2:r,c2:c};
      S.dragging=true;paint();focusGrid();
    });
    grid.addEventListener('mouseover',e=>{if(!S.dragging)return;const td=e.target.closest('.tp-cell');if(!td)return;const r=Number(td.dataset.r),c=Number(td.dataset.c);if(!slot(r,c)||(r===S.sel.r2&&c===S.sel.c2))return;S.sel.r2=r;S.sel.c2=c;paint();});
    document.addEventListener('mouseup',()=>{S.dragging=false;});
    grid.addEventListener('dblclick',e=>{
      const th=e.target.closest('th[data-day]');if(th){editLabel(Number(th.dataset.day));return;}
      if(e.target.closest('.tp-names td')){editStaff();return;}
      const td=e.target.closest('.tp-cell');if(td&&slot(Number(td.dataset.r),Number(td.dataset.c))){startEdit(true);focusGrid();}
    });
    ed.addEventListener('compositionstart',()=>{if(!S.editing)startEdit(false);});
    ed.addEventListener('input',()=>{if(!S.editing){if(!ed.value)return;startEdit(false);}place();});
    ed.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229)return;
      const ctrl=e.ctrlKey||e.metaKey,k=e.key;
      if(S.editing){
        if(k==='Enter'&&e.altKey){e.preventDefault();const a=ed.selectionStart,b=ed.selectionEnd;ed.value=ed.value.slice(0,a)+'\n'+ed.value.slice(b);ed.setSelectionRange(a+1,a+1);place();return;}
        if(k==='Enter'){e.preventDefault();stopEdit(true);move(e.shiftKey?-1:1,0,false);return;}
        if(k==='Tab'){e.preventDefault();stopEdit(true);move(0,e.shiftKey?-1:1,false);return;}
        if(k==='Escape'){e.preventDefault();stopEdit(false);return;}
        if(ctrl&&k.toLowerCase()==='s'){e.preventDefault();stopEdit(true);save();}
        return;
      }
      if(ctrl){const key=k.toLowerCase();
        if(key==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
        if(key==='y'){e.preventDefault();redo();return;}
        if(key==='s'){e.preventDefault();save();return;}
        if(key==='a'){e.preventDefault();S.sel={r1:0,c1:0,r2:weeks().length-1,c2:cols()-1};paint();return;}
        return;
      }
      const arrows={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
      if(arrows[k]){e.preventDefault();move(arrows[k][0],arrows[k][1],e.shiftKey);return;}
      if(k==='Tab'){e.preventDefault();move(0,e.shiftKey?-1:1,false);return;}
      if(k==='Enter'){e.preventDefault();move(e.shiftKey?-1:1,0,false);return;}
      if(k==='F2'){e.preventDefault();startEdit(true);return;}
      if(k==='Delete'||k==='Backspace'){e.preventDefault();clearText();return;}
      if(k==='Escape'&&S.clip){S.clip=null;paint();}
    });
    ed.addEventListener('copy',e=>{if(S.editing)return;e.preventDefault();e.clipboardData.setData('text/plain',copyRange(false));});
    ed.addEventListener('cut',e=>{if(S.editing)return;e.preventDefault();e.clipboardData.setData('text/plain',copyRange(true));});
    ed.addEventListener('paste',e=>{if(S.editing)return;e.preventDefault();pasteText(e.clipboardData.getData('text/plain'));});
    ed.addEventListener('blur',()=>{if(S.editing)stopEdit(true);});
    $('#tpPaint').addEventListener('mousedown',e=>e.preventDefault());
    $('#tpPaint').addEventListener('click',e=>{const b=e.target.closest('[data-color]');if(b){if(S.editing)stopEdit(true);setColor(b.dataset.color);}});
    $('#tpTabs').addEventListener('click',e=>{const b=e.target.closest('[data-month]');if(b)go(S.year,Number(b.dataset.month));});
    $('#tpPrev').onclick=()=>step(-1);$('#tpNext').onclick=()=>step(1);$('#tpToday').onclick=()=>{const now=new Date();go(now.getFullYear(),now.getMonth()+1);};
    $('#tpUndo').onclick=()=>{undo();focusGrid();};$('#tpSave').onclick=()=>{stopEdit(true);save();focusGrid();};$('#tpStaff').onclick=editStaff;$('#tpExport').onclick=exportYear;
    $('#tpImport').onclick=()=>$('#tpFile').click();$('#tpFile').onchange=e=>{const f=e.target.files[0];e.target.value='';importFile(f);};
    for(const name of ['notes','cycle','team']){const el=$('#tp-'+name);el.addEventListener('change',()=>{const after=el.value.replace(/\r\n?/g,'\n'),before=S.data[name];if(after!==before)apply({meta:[{name,before,after}]});});}
    window.addEventListener('resize',place);$('#tpWrap').addEventListener('scroll',place);
    window.addEventListener('beforeunload',e=>{if(S.dirty.size&&!S.noTable&&S.client){e.preventDefault();e.returnValue='';}});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();else if(S.dirty.size)save();});
    window.addEventListener('focus',()=>{if(S.offline)connect().then(ok=>{if(ok&&!S.dirty.size)load();});else refresh();});
    setInterval(refresh,30000);
  }
  function start(){
    if(!M){document.body.textContent='화면을 불러오지 못했습니다. 새로고침해주세요.';return;}
    const q=new URLSearchParams(location.search),y=Number(q.get('year')),m=Number(q.get('month'));
    if(y>=2000&&y<=2100)S.year=y;if(m>=1&&m<=12)S.month=m;
    $('#tpTabs').innerHTML=Array.from({length:12},(_,i)=>'<button type="button" role="tab" data-month="'+(i+1)+'">'+(i+1)+'월</button>').join('');
    bind();load().then(focusGrid);
  }
  window.DFTripPlan={state:S,save,load,go,pasteText,copyRange,buildWorkbook,importFile};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
