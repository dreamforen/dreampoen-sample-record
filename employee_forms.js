/* 직원관리 > 양식 (v120.84) — 재직증명서·경력증명서를 게시판처럼 쌓아 두고, 작성·수정·PDF·인쇄를 한다.
   왼쪽 메뉴의 [직원관리]를 [직원 / 양식] 두 칸으로 펼친다. 기존 직원관리 화면(프로필·권한·연차)과
   프로필 안의 옛 재직증명서 버튼은 읽기만 하고 바꾸지 않는다. 관리자만 쓸 수 있다. */
(function(){
  'use strict';
  const VERSION='1',DOCS='employee_form_docs',ASSETS='employee_form_assets',PAGE=20,MAX_ROWS=6;
  const base=new URL('.',document.currentScript?.src||location.href).href;
  const LOGO=base+'employee_forms_logo.png',CSS=base+'employee_forms.css?v='+VERSION;
  const COMPANY=Object.freeze({name:'주식회사 드림포이엔',en:'DREAMFOREN',ceo:'하준명',address:'경기도 안양시 만안구 덕천로 152번길 25, B동 2005호',phone:'031-420-2156',fax:'031-420-2155',biz:'529-88-02491'});
  const TYPES=Object.freeze({employment:{name:'재직증명서',tag:'재직'},career:{name:'경력증명서',tag:'경력'}});
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const clean=v=>String(v??'').trim();
  const db=()=>{try{return dfSupabase;}catch(_){return null;}};
  const user=()=>{try{return dfCloudUser?.id||'';}catch(_){return '';}};
  const admin=()=>{try{return dfCloudProfile?.role==='admin'&&dfCloudProfile?.active===true&&!!user();}catch(_){return false;}};
  const S={mode:'staff',want:'',wasVisible:false,owner:'',rows:[],loaded:false,loading:false,noTable:false,error:'',filter:'all',query:'',page:1,seal:'',staff:[],edit:null,busy:false,ticket:0};

  /* ── 날짜·기간 ── */
  const isDate=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(clean(v)))return false;const d=new Date(v+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;};
  const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
  const koDate=v=>isDate(v)?Number(v.slice(0,4))+'년 '+Number(v.slice(5,7))+'월 '+Number(v.slice(8))+'일':'';
  const dotDate=v=>isDate(v)?v.slice(0,4)+'. '+v.slice(5,7)+'. '+v.slice(8):'';
  /* from~to(양 끝 날짜 포함)의 길이. 2021-03-02 ~ 2026-12-22 → 69개월 21일 */
  function span(from,to){
    if(!isDate(from)||!isDate(to)||from>to)return null;
    const a=new Date(from+'T00:00:00Z'),b=new Date(to+'T00:00:00Z');b.setUTCDate(b.getUTCDate()+1);
    let months=(b.getUTCFullYear()-a.getUTCFullYear())*12+(b.getUTCMonth()-a.getUTCMonth());
    const mark=new Date(Date.UTC(a.getUTCFullYear(),a.getUTCMonth()+months,1)),last=new Date(Date.UTC(mark.getUTCFullYear(),mark.getUTCMonth()+1,0)).getUTCDate();
    mark.setUTCDate(Math.min(a.getUTCDate(),last));
    if(mark>b){months-=1;const m2=new Date(Date.UTC(a.getUTCFullYear(),a.getUTCMonth()+months,1)),l2=new Date(Date.UTC(m2.getUTCFullYear(),m2.getUTCMonth()+1,0)).getUTCDate();m2.setUTCDate(Math.min(a.getUTCDate(),l2));return {months,days:Math.round((b-m2)/86400000)};}
    return {months,days:Math.round((b-mark)/86400000)};
  }
  function spanText(s){
    if(!s)return '';
    const y=Math.floor(s.months/12),m=s.months%12;
    if(!y&&!m)return s.days+'일';
    return (y?y+'년':'')+(y&&m?' ':'')+(m?m+'개월':'');
  }
  function sumSpans(list){let months=0,days=0;for(const s of list){if(!s)continue;months+=s.months;days+=s.days;}months+=Math.floor(days/30);days%=30;return {months,days};}
  /* 프로필의 주민등록번호(뒷자리 가림) 앞 6자리 → 생년월일 */
  function birthFromIdentity(v){
    const m=/^(\d{2})(\d{2})(\d{2})-?([0-9])/.exec(clean(v));if(!m)return '';
    const century='1256'.includes(m[4])?'19':'3478'.includes(m[4])?'20':'90'.includes(m[4])?'18':'';if(!century)return '';
    const out=century+m[1]+'-'+m[2]+'-'+m[3];return isDate(out)?out:'';
  }

  /* ── 문서 자료 ── */
  function blank(type){
    const doc={type,id:'',rev:0,doc_no:nextNo(type,today()),issued_date:today(),employee_id:'',name:'',birth:'',address:'',purpose:'',recipient:''};
    if(type==='employment')Object.assign(doc,{department:'',position:'',hire_date:'',duty:''});
    else Object.assign(doc,{rows:[{from:'',to:'',department:'',position:'',duty:''}],status:'재직 중',leave_date:''});
    return doc;
  }
  function fromRow(row){
    const d=row.data&&typeof row.data==='object'?row.data:{},type=row.doc_type==='career'?'career':'employment';
    const doc={type,id:row.id,rev:Number(row.revision)||1,doc_no:clean(row.doc_no),issued_date:clean(row.issued_date).slice(0,10),employee_id:row.employee_id||'',name:clean(d.name||row.employee_name),birth:clean(d.birth),address:clean(d.address),purpose:clean(d.purpose),recipient:clean(d.recipient)};
    if(type==='employment')Object.assign(doc,{department:clean(d.department),position:clean(d.position),hire_date:clean(d.hire_date),duty:clean(d.duty)});
    else Object.assign(doc,{rows:(Array.isArray(d.rows)?d.rows:[]).slice(0,MAX_ROWS).map(r=>({from:clean(r?.from),to:clean(r?.to),department:clean(r?.department),position:clean(r?.position),duty:clean(r?.duty)})),status:d.status==='퇴직'?'퇴직':'재직 중',leave_date:clean(d.leave_date)});
    if(type==='career'&&!doc.rows.length)doc.rows.push({from:'',to:'',department:'',position:'',duty:''});
    return doc;
  }
  function toData(doc){
    const d={name:clean(doc.name),birth:doc.birth,address:clean(doc.address),purpose:clean(doc.purpose),recipient:clean(doc.recipient)};
    if(doc.type==='employment')Object.assign(d,{department:clean(doc.department),position:clean(doc.position),hire_date:doc.hire_date,duty:clean(doc.duty)});
    else Object.assign(d,{rows:doc.rows.map(r=>({from:r.from,to:r.to,department:clean(r.department),position:clean(r.position),duty:clean(r.duty)})),status:doc.status,leave_date:doc.status==='퇴직'?doc.leave_date:''});
    return d;
  }
  const snapshot=doc=>JSON.stringify([doc.doc_no,doc.issued_date,doc.employee_id,toData(doc)]);
  const numberOf=no=>{const m=/^제\s*(\d{4})\s*-\s*(재직|경력)\s*-\s*(\d+)\s*호$/.exec(clean(no));return m?{year:Number(m[1]),tag:m[2],seq:Number(m[3])}:null;};
  function nextNo(type,date){
    const year=isDate(date)?Number(date.slice(0,4)):Number(today().slice(0,4)),tag=TYPES[type].tag;let max=0;
    for(const row of S.rows){const n=numberOf(row.doc_no);if(n&&n.year===year&&n.tag===tag&&n.seq>max)max=n.seq;}
    return '제 '+year+'-'+tag+'-'+String(max+1).padStart(3,'0')+' 호';
  }
  function problems(doc){
    const out=[];
    if(!clean(doc.name))out.push('성명을 적어주세요.');
    if(!isDate(doc.issued_date))out.push('발급일을 확인해주세요.');
    if(!clean(doc.doc_no))out.push('발급번호를 적어주세요.');
    if(doc.birth&&!isDate(doc.birth))out.push('생년월일을 확인해주세요.');
    if(doc.type==='employment'){
      if(!isDate(doc.hire_date))out.push('입사일을 확인해주세요.');
      else if(isDate(doc.issued_date)&&doc.hire_date>doc.issued_date)out.push('입사일이 발급일보다 늦습니다.');
    }else{
      if(!doc.rows.length)out.push('경력을 한 줄 이상 적어주세요.');
      doc.rows.forEach((r,i)=>{if(!isDate(r.from)||!isDate(r.to))out.push('경력 '+(i+1)+'번째 줄의 근무기간을 확인해주세요.');else if(r.from>r.to)out.push('경력 '+(i+1)+'번째 줄은 시작일이 종료일보다 늦습니다.');});
      if(doc.status==='퇴직'&&!isDate(doc.leave_date))out.push('퇴사일을 확인해주세요.');
    }
    return out;
  }

  /* ── 문서(A4) 그리기 ── */
  const spaced=label=>'<span class="sp">'+esc(label)+'</span>';
  function paper(doc,seal){
    const career=doc.type==='career',dash='—',val=v=>esc(clean(v))||'&nbsp;';
    const person='<section><h2>인적사항</h2><table><tr><th>'+spaced('성명')+'</th><td>'+val(doc.name)+'</td><th>생년월일</th><td>'+(koDate(doc.birth)||'&nbsp;')+'</td></tr><tr><th>'+spaced('주소')+'</th><td colspan="3">'+val(doc.address)+'</td></tr></table></section>';
    let body;
    if(!career){
      const period=spanText(span(doc.hire_date,doc.issued_date));
      body='<section><h2>재직사항</h2><table><tr><th>'+spaced('소속')+'</th><td>'+val(doc.department)+'</td><th>'+spaced('직위')+'</th><td>'+val(doc.position)+'</td></tr>'+
        '<tr><th>입사일</th><td>'+(koDate(doc.hire_date)||'&nbsp;')+'</td><th>재직기간</th><td>'+(period?esc(period)+'<small>발급일 기준</small>':'&nbsp;')+'</td></tr>'+
        '<tr><th>담당업무</th><td colspan="3">'+val(doc.duty)+'</td></tr></table></section>'+
        '<section><h2>발급사항</h2><table><tr><th>'+spaced('용도')+'</th><td>'+val(doc.purpose)+'</td><th>제출처</th><td>'+val(doc.recipient)+'</td></tr></table></section>';
    }else{
      const spans=doc.rows.map(r=>span(r.from,r.to)),total=spanText(sumSpans(spans)),ok=doc.rows.filter(r=>isDate(r.from)&&isDate(r.to)&&r.from<=r.to);
      const first=ok.map(r=>r.from).sort()[0],last=ok.map(r=>r.to).sort().pop();
      body='<section><h2>경력사항</h2><table class="career"><colgroup><col style="width:53mm"><col style="width:26mm"><col style="width:18mm"><col></colgroup>'+
        '<tr><th>근무기간</th><th>'+spaced('소속')+'</th><th>'+spaced('직위')+'</th><th>담당업무</th></tr>'+
        doc.rows.map(r=>'<tr><td>'+(dotDate(r.from)||'&nbsp;')+' ~ '+(dotDate(r.to)||'&nbsp;')+'</td><td>'+val(r.department)+'</td><td>'+val(r.position)+'</td><td class="l">'+val(r.duty)+'</td></tr>').join('')+
        '<tr class="sum"><td>총 경력기간</td><td colspan="3" class="l">'+(ok.length&&total?esc(total)+'<small>'+dotDate(first)+' ~ '+dotDate(last)+'</small>':'&nbsp;')+'</td></tr></table></section>'+
        '<section><h2>발급사항</h2><table><tr><th>재직구분</th><td>'+esc(doc.status)+'</td><th>퇴사일</th><td>'+(doc.status==='퇴직'?(koDate(doc.leave_date)||'&nbsp;'):dash)+'</td></tr>'+
        '<tr><th>'+spaced('용도')+'</th><td>'+val(doc.purpose)+'</td><th>제출처</th><td>'+val(doc.recipient)+'</td></tr></table></section>';
    }
    const tight=career?(doc.rows.length>=5?' t3':doc.rows.length>=4?' t2':doc.rows.length>=3?' t1':''):'';
    return '<article class="efp'+tight+'"><div class="head"><div class="brand"><img src="'+esc(LOGO)+'" alt=""><div><b>'+COMPANY.name+'</b><span>'+COMPANY.en+'</span></div></div><div class="no">발급번호 <b>'+val(doc.doc_no)+'</b></div></div><div class="rule"><i></i><i></i></div>'+
      '<h1>'+TYPES[doc.type].name+'</h1>'+person+body+
      '<p class="say">'+(career?'위 사람의 경력사항이 위와 같음을 증명합니다.':'위 사람은 당사에 위와 같이 재직하고 있음을 증명합니다.')+'</p>'+
      '<p class="date">'+(koDate(doc.issued_date)||'&nbsp;')+'</p>'+
      '<div class="issuer"><div class="co">'+COMPANY.name+'</div><div class="ceo">대표이사<b>'+COMPANY.ceo+'</b><em>(인)'+(seal?'<img src="'+esc(seal)+'" alt="">':'')+'</em></div></div>'+
      '<div class="foot"><span>'+COMPANY.address+'</span><span>전화 '+COMPANY.phone+' · 팩스 '+COMPANY.fax+'</span><span>사업자등록번호 '+COMPANY.biz+'</span></div></article>';
  }

  /* ── 불러오기 ── */
  const missingTable=e=>!!e&&(e.code==='PGRST205'||e.code==='42P01'||/schema cache|does not exist/i.test(e.message||''));
  function assertOwner(actor){if(!admin()||user()!==actor)throw Error('관리자 로그인 상태를 확인해주세요.');}
  async function load(force){
    if(!admin()){S.rows=[];S.loaded=false;renderBoard();return;}
    if(S.loading||(S.loaded&&!force))return;
    const actor=user(),ticket=++S.ticket;S.loading=true;S.error='';S.owner=actor;renderBoard();
    try{
      const client=db();if(!client)throw Error('온라인 DB에 연결되지 않았습니다.');
      const [docs,seal,staff]=await Promise.all([
        client.from(DOCS).select('id,doc_type,doc_no,employee_id,employee_name,issued_date,data,revision,created_by,created_at,updated_at,archived_at').order('issued_date',{ascending:false}).order('created_at',{ascending:false}).limit(2000),
        client.from(ASSETS).select('key,data').eq('key','seal').maybeSingle(),
        client.from('profiles').select('id,name,team,job_title,active,hire_date,retired_at').order('name').limit(2000)
      ]);
      assertOwner(actor);if(ticket!==S.ticket)return;
      if(docs.error){if(missingTable(docs.error)){S.noTable=true;S.rows=[];}else throw docs.error;}
      else{S.noTable=false;S.rows=docs.data||[];}
      S.seal=!seal.error&&seal.data?.data&&/^data:image\/png;base64,/.test(seal.data.data)?seal.data.data:'';
      S.staff=staff.error?[]:(staff.data||[]);
      S.loaded=true;
    }catch(e){if(user()!==actor)return;S.error=e?.message||String(e);}
    finally{if(ticket===S.ticket){S.loading=false;if(S.edit)refreshPaper();else renderBoard();}}
  }
  const staffName=id=>clean(S.staff.find(p=>p.id===id)?.name);

  /* ── 게시판 ── */
  function root(){
    let el=$('efRoot');
    if(!el){const page=document.querySelector('#dfViewEmployees .df-employees-page');if(!page)return null;el=document.createElement('div');el.id='efRoot';el.className='ef-root';page.append(el);bindRoot(el);}
    return el;
  }
  function visibleRows(){
    const q=S.query.trim().toLowerCase();
    return S.rows.filter(r=>!r.archived_at&&(S.filter==='all'||r.doc_type===S.filter)&&(!q||[r.doc_no,r.employee_name,r.data?.purpose,r.data?.recipient,r.data?.department,r.data?.position].join(' ').toLowerCase().includes(q)));
  }
  function rowTeam(r){const d=r.data||{};if(r.doc_type==='career'){const last=(Array.isArray(d.rows)?d.rows:[]).slice(-1)[0]||{};return [last.department,last.position].map(clean).filter(Boolean).join(' · ');}return [d.department,d.position].map(clean).filter(Boolean).join(' · ');}
  function renderBoard(){
    const el=root();if(!el||S.edit)return;
    const head='<div class="ef-head"><div><h1>양식</h1><p>재직증명서·경력증명서를 작성하고 PDF로 받습니다.</p></div></div>';
    if(!admin()){el.innerHTML=head+'<div class="ef-empty">관리자만 사용할 수 있습니다.</div>';return;}
    if(S.noTable){el.innerHTML=head+'<div class="ef-notice"><b>저장할 자리가 아직 없습니다.</b> Supabase에서 <code>SQL_v120_84_직원양식.txt</code>의 내용을 한 번 실행한 뒤 <button type="button" class="company-btn secondary" data-ef-act="reload">다시 불러오기</button></div>';return;}
    if(S.error){el.innerHTML=head+'<div class="ef-notice bad">불러오지 못했습니다 · '+esc(S.error)+' <button type="button" class="company-btn secondary" data-ef-act="reload">다시 불러오기</button></div>';return;}
    if(!S.loaded){el.innerHTML=head+'<div class="ef-empty">불러오는 중입니다.</div>';return;}
    const rows=visibleRows(),pages=Math.max(1,Math.ceil(rows.length/PAGE));S.page=Math.max(1,Math.min(S.page,pages));
    const keep=document.activeElement?.id==='efSearch',caret=keep?document.activeElement.selectionStart:0;
    el.innerHTML=head+
      '<div class="ef-bar"><div class="ef-seg" role="group" aria-label="종류">'+[['all','전체'],['employment','재직증명서'],['career','경력증명서']].map(([k,l])=>'<button type="button" data-ef-filter="'+k+'"'+(S.filter===k?' class="on" aria-pressed="true"':' aria-pressed="false"')+'>'+l+'</button>').join('')+'</div>'+
      '<input type="search" id="efSearch" placeholder="이름 · 발급번호 · 용도 검색" aria-label="검색" value="'+esc(S.query)+'"><span class="grow"></span>'+
      '<button type="button" class="company-btn secondary" data-ef-act="seal">'+(S.seal?'직인 바꾸기':'직인 등록')+'</button>'+
      '<button type="button" class="company-btn primary" data-ef-new="employment">재직증명서 작성</button><button type="button" class="company-btn primary" data-ef-new="career">경력증명서 작성</button></div>'+
      (S.seal?'':'<div class="ef-notice">직인이 아직 등록되지 않았습니다. [직인 등록]으로 한 번 올리면 문서에 자동으로 찍힙니다. 직인 그림은 관리자만 볼 수 있게 보관됩니다.</div>')+
      '<p class="ef-count">'+(S.filter==='all'&&!S.query.trim()?'전체 ':'조회 ')+rows.length+'건 · 줄을 누르면 열어서 고치거나 PDF로 받을 수 있습니다.</p>'+
      '<div class="df-staff-table-wrap"><table class="df-staff-table ef-board"><thead><tr><th>발급번호</th><th>종류</th><th>성명</th><th>소속 · 직위</th><th>용도</th><th>제출처</th><th>발급일</th><th>작성자</th><th>문서</th></tr></thead><tbody>'+
      (rows.slice((S.page-1)*PAGE,S.page*PAGE).map(r=>'<tr data-ef-open="'+esc(r.id)+'"><td class="no">'+esc(r.doc_no)+'</td><td><span class="ef-kind'+(r.doc_type==='career'?' career':'')+'">'+TYPES[r.doc_type==='career'?'career':'employment'].name+'</span></td><td class="staff-name"><button type="button" data-ef-open="'+esc(r.id)+'">'+esc(r.employee_name||'이름 없음')+'</button></td><td>'+(esc(rowTeam(r))||'-')+'</td><td class="l">'+(esc(clean(r.data?.purpose))||'-')+'</td><td>'+(esc(clean(r.data?.recipient))||'-')+'</td><td>'+esc(clean(r.issued_date).slice(0,10))+'</td><td>'+(esc(staffName(r.created_by))||'-')+'</td><td><button type="button" data-ef-open="'+esc(r.id)+'">열기</button> <button type="button" data-ef-pdf="'+esc(r.id)+'">PDF</button></td></tr>').join('')||
        '<tr><td colspan="9" class="staff-empty">'+(S.rows.some(r=>!r.archived_at)?'조건에 맞는 문서가 없습니다.':'아직 작성한 문서가 없습니다. 오른쪽 위 버튼으로 첫 문서를 만들어 보세요.')+'</td></tr>')+
      '</tbody></table></div><div class="df-staff-pages"><span>'+S.page+' / '+pages+' 페이지</span><button type="button" data-ef-page="'+(S.page-1)+'"'+(S.page===1?' disabled':'')+'>이전</button><button type="button" data-ef-page="'+(S.page+1)+'"'+(S.page===pages?' disabled':'')+'>다음</button></div><p class="ef-status" id="efBoardStatus" role="status"></p>';
    if(keep){const input=$('efSearch');input.focus();try{input.setSelectionRange(caret,caret);}catch(_){}}
  }
  const boardStatus=(text,bad)=>{const el=$('efBoardStatus');if(el){el.textContent=text||'';el.classList.toggle('bad',!!bad);}};

  /* ── 작성 화면 ── */
  const field=(label,key,value,opts={})=>'<label'+(opts.wide?' class="wide"':'')+'>'+esc(label)+'<input data-ef="'+key+'" type="'+(opts.type||'text')+'" maxlength="'+(opts.max||120)+'" value="'+esc(value)+'"'+(opts.list?' list="'+opts.list+'"':'')+(opts.placeholder?' placeholder="'+esc(opts.placeholder)+'"':'')+'></label>';
  function staffOptions(doc){
    const list=S.staff.filter(p=>clean(p.name)&&(doc.type==='career'||(!p.retired_at&&p.active!==false))).sort((a,b)=>Number(!!a.retired_at)-Number(!!b.retired_at)||clean(a.name).localeCompare(clean(b.name),'ko'));
    return '<option value="">직접 입력</option>'+list.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===doc.employee_id?' selected':'')+'>'+esc([p.name,p.team,p.job_title].map(clean).filter(Boolean).join(' · '))+(p.retired_at?' (퇴직)':'')+'</option>').join('');
  }
  function careerRowsHtml(doc){
    return doc.rows.map((r,i)=>'<div class="ef-career-row" data-ef-row="'+i+'"><label>시작일<input type="date" data-ef-rowkey="from" value="'+esc(r.from)+'"></label><label>종료일<input type="date" data-ef-rowkey="to" value="'+esc(r.to)+'"></label>'+
      '<button type="button" data-ef-rowdel="'+i+'" aria-label="'+(i+1)+'번째 경력 지우기" title="이 줄 지우기"'+(doc.rows.length<2?' disabled':'')+'>×</button>'+
      '<label>소속<input data-ef-rowkey="department" maxlength="60" value="'+esc(r.department)+'"></label><label>직위<input data-ef-rowkey="position" maxlength="40" value="'+esc(r.position)+'"></label>'+
      '<label class="wide">담당업무<input data-ef-rowkey="duty" maxlength="120" value="'+esc(r.duty)+'"></label></div>').join('')+
      '<button type="button" class="ef-add" data-ef-act="rowadd"'+(doc.rows.length>=MAX_ROWS?' disabled':'')+'>+ 경력 추가'+(doc.rows.length>=MAX_ROWS?' (최대 '+MAX_ROWS+'줄)':'')+'</button>';
  }
  function renderEditor(){
    const el=root(),e=S.edit;if(!el||!e)return;const doc=e.doc,career=doc.type==='career';
    el.innerHTML='<div class="ef-edit-head"><button type="button" class="company-btn secondary" data-ef-act="back">← 목록</button><h2>'+TYPES[doc.type].name+' '+(doc.id?'수정':'작성')+'</h2><span class="state" id="efState" role="status" aria-live="polite"></span><span class="grow"></span>'+
      (doc.id?'<button type="button" class="company-btn secondary danger" data-ef-act="delete">삭제</button>':'')+
      '<button type="button" class="company-btn secondary" data-ef-act="print">인쇄</button><button type="button" class="company-btn secondary" data-ef-act="pdf">PDF 받기</button><button type="button" class="company-btn primary" data-ef-act="save">저장</button></div>'+
      '<div class="ef-edit"><div class="ef-form" id="efForm">'+
        '<h3>직원</h3><div class="row"><label class="wide">직원 선택<select id="efStaff">'+staffOptions(doc)+'</select></label></div><small>직원을 고르면 저장된 프로필에서 아래 칸이 채워집니다. 칸은 직접 고칠 수 있습니다.</small>'+
        '<h3>인적사항</h3><div class="row">'+field('성명','name',doc.name,{max:40})+field('생년월일','birth',doc.birth,{type:'date'})+field('주소','address',doc.address,{wide:true,max:200})+'</div>'+
        (career?'<h3>경력사항</h3><div id="efRows">'+careerRowsHtml(doc)+'</div>'
          :'<h3>재직사항</h3><div class="row">'+field('소속','department',doc.department,{max:60})+field('직위','position',doc.position,{max:40})+field('입사일','hire_date',doc.hire_date,{type:'date'})+'<label>재직기간<input id="efPeriod" disabled value=""></label>'+field('담당업무','duty',doc.duty,{wide:true,max:120})+'</div>')+
        '<h3>발급사항</h3><div class="row">'+
          (career?'<label>재직구분<select data-ef="status"><option'+(doc.status==='재직 중'?' selected':'')+'>재직 중</option><option'+(doc.status==='퇴직'?' selected':'')+'>퇴직</option></select></label>'+field('퇴사일','leave_date',doc.leave_date,{type:'date'}):'')+
          field('용도','purpose',doc.purpose,{max:60,placeholder:'예: 금융기관 제출용'})+field('제출처','recipient',doc.recipient,{max:60})+field('발급일','issued_date',doc.issued_date,{type:'date'})+field('발급번호','doc_no',doc.doc_no,{max:60})+'</div>'+
      '</div><div class="ef-stage"><div class="ef-zoom" id="efPaper"></div></div></div>';
    refreshPaper();
  }
  const dirty=()=>!!S.edit&&snapshot(S.edit.doc)!==S.edit.saved;
  function state(text,tone){const el=$('efState');if(el){el.textContent=text||'';el.dataset.tone=tone||'';}}
  function refreshPaper(){
    const e=S.edit,host=$('efPaper');if(!e||!host)return;
    host.innerHTML=paper(e.doc,S.seal);
    const period=$('efPeriod');if(period)period.value=spanText(span(e.doc.hire_date,e.doc.issued_date));
    const leave=document.querySelector('#efForm [data-ef="leave_date"]');if(leave)leave.disabled=e.doc.status!=='퇴직';
    const sheet=host.querySelector('.efp'),over=sheet&&sheet.scrollHeight>sheet.clientHeight+2;e.overflow=!!over;
    if(e.message)return;
    if(over)state('내용이 한 장을 넘습니다. 줄 수나 글을 줄여주세요.','bad');
    else state(dirty()?'고친 내용이 있습니다':(e.doc.id?'저장됨':'아직 저장하지 않았습니다'),dirty()?'warn':'');
  }
  function flash(text,tone){const e=S.edit;if(!e)return;e.message=text;state(text,tone);clearTimeout(e.timer);e.timer=setTimeout(()=>{if(S.edit===e){e.message='';refreshPaper();}},tone==='bad'?6000:2500);}
  function openEditor(type,row){
    if(!admin()||S.noTable)return;
    const doc=row?fromRow(row):blank(type);S.edit={doc,saved:'',overflow:false,message:'',timer:0};S.edit.saved=snapshot(doc);
    renderEditor();window.scrollTo(0,0);
  }
  function leaveEditor(){
    if(!S.edit)return true;
    if(S.busy)return false;
    if(dirty()&&!window.confirm('저장하지 않은 내용이 있습니다. 그래도 나갈까요?'))return false;
    clearTimeout(S.edit.timer);S.edit=null;return true;
  }
  async function pickStaff(id){
    const e=S.edit;if(!e)return;const doc=e.doc;doc.employee_id=id||'';
    if(!id){refreshPaper();return;}
    const basic=S.staff.find(p=>p.id===id)||{},actor=user();let profile=basic,personal={};
    state('직원 프로필을 불러오는 중…');
    try{const r=await db().rpc('df_employee_profile_get',{p_employee:id});assertOwner(actor);if(S.edit!==e)return;if(r.error)throw r.error;const payload=Array.isArray(r.data)?r.data[0]:r.data;if(payload?.profile)profile=payload.profile;personal=payload?.personal||{};}
    catch(error){if(S.edit!==e)return;flash('상세 프로필을 불러오지 못해 기본 정보만 채웠습니다.','warn');}
    const hired=clean(profile.hire_date).slice(0,10),retired=clean(profile.retired_at).slice(0,10),department=clean(personal.employment_department||profile.team),position=clean(profile.job_title);
    doc.name=clean(profile.name)||doc.name;doc.birth=birthFromIdentity(personal.identity_display)||doc.birth;doc.address=clean(personal.address)||doc.address;
    if(doc.type==='employment'){doc.department=department;doc.position=position;doc.hire_date=isDate(hired)?hired:'';}
    else{doc.status=isDate(retired)?'퇴직':'재직 중';doc.leave_date=isDate(retired)?retired:'';doc.rows=[{from:isDate(hired)?hired:'',to:isDate(retired)?retired:(isDate(doc.issued_date)?doc.issued_date:today()),department,position,duty:''}];}
    renderEditor();
  }
  function rowPayload(doc){
    return {doc_type:doc.type,doc_no:clean(doc.doc_no),employee_id:doc.employee_id||null,employee_name:clean(doc.name),issued_date:doc.issued_date,data:toData(doc)};
  }
  async function save(){
    const e=S.edit;if(!e||S.busy)return false;const doc=e.doc,issues=problems(doc);
    if(issues.length){flash(issues[0],'bad');return false;}
    const actor=user(),at=new Date().toISOString(),payload=rowPayload(doc);S.busy=true;lock(true);state('저장하는 중…');
    try{
      assertOwner(actor);let r;
      if(doc.id)r=await db().from(DOCS).update({...payload,revision:doc.rev+1,updated_at:at,updated_by:actor}).eq('id',doc.id).eq('revision',doc.rev).is('archived_at',null).select('id,revision');
      else r=await db().from(DOCS).insert({...payload,revision:1,created_by:actor,updated_by:actor,created_at:at,updated_at:at}).select('id,revision');
      assertOwner(actor);if(S.edit!==e)return false;
      if(r.error){if(r.error.code==='23505')throw Error('같은 발급번호가 이미 있습니다. 발급번호를 바꿔주세요.');throw r.error;}
      const saved=(r.data||[])[0];if(!saved)throw Error(doc.id?'다른 곳에서 먼저 고쳤거나 지운 문서입니다. 목록에서 다시 열어주세요.':'저장 결과를 확인하지 못했습니다.');
      const fresh=!doc.id;doc.id=saved.id;doc.rev=Number(saved.revision)||doc.rev+1;e.saved=snapshot(doc);
      const full={id:doc.id,doc_type:doc.type,doc_no:payload.doc_no,employee_id:payload.employee_id,employee_name:payload.employee_name,issued_date:payload.issued_date,data:payload.data,revision:doc.rev,created_by:fresh?actor:(S.rows.find(x=>x.id===doc.id)?.created_by||actor),created_at:fresh?at:(S.rows.find(x=>x.id===doc.id)?.created_at||at),updated_at:at,archived_at:null};
      S.rows=[full,...S.rows.filter(x=>x.id!==doc.id)].sort((a,b)=>clean(b.issued_date).localeCompare(clean(a.issued_date))||clean(b.created_at).localeCompare(clean(a.created_at)));
      S.busy=false;lock(false);if(fresh)renderEditor();flash('저장했습니다','ok');return true;
    }catch(error){if(S.edit===e)flash('저장 실패 · '+(error?.message||error),'bad');return false;}
    finally{S.busy=false;if(S.edit===e)lock(false);}
  }
  async function remove(){
    const e=S.edit;if(!e||!e.doc.id||S.busy)return;
    if(!window.confirm(e.doc.doc_no+' '+TYPES[e.doc.type].name+'를 목록에서 지울까요?'))return;
    const actor=user();S.busy=true;lock(true);
    try{
      const r=await db().from(DOCS).update({archived_at:new Date().toISOString(),updated_at:new Date().toISOString(),updated_by:actor,revision:e.doc.rev+1}).eq('id',e.doc.id).eq('revision',e.doc.rev).select('id');
      assertOwner(actor);if(r.error)throw r.error;if(!(r.data||[]).length)throw Error('다른 곳에서 먼저 고친 문서입니다. 목록에서 다시 열어주세요.');
      const row=S.rows.find(x=>x.id===e.doc.id);if(row)row.archived_at=new Date().toISOString();
      S.busy=false;clearTimeout(e.timer);S.edit=null;renderBoard();boardStatus('문서를 지웠습니다.');
    }catch(error){if(S.edit===e)flash('삭제 실패 · '+(error?.message||error),'bad');}
    finally{S.busy=false;if(S.edit===e)lock(false);}
  }
  function lock(on){document.querySelectorAll('#efRoot .ef-edit-head button').forEach(b=>{b.disabled=on;});}

  /* ── PDF · 인쇄 ── */
  let deps=null;
  function scriptOnce(name,ready){
    if(ready())return Promise.resolve();
    return new Promise((resolve,reject)=>{const el=document.createElement('script'),fail=()=>{clearTimeout(timer);el.remove();reject(Error('PDF 기능을 불러오지 못했습니다. 연결을 확인해주세요.'));},timer=setTimeout(fail,15000);
      el.src=base+'vendor/'+name;el.onload=()=>{if(ready()){clearTimeout(timer);resolve();}else fail();};el.onerror=fail;document.head.append(el);});
  }
  function tools(){
    if(!deps)deps=Promise.all([scriptOnce('pdf-lib-1.17.1.min.js',()=>!!window.PDFLib?.PDFDocument),scriptOnce('html2canvas-1.4.1.min.js',()=>typeof window.html2canvas==='function')]).catch(e=>{deps=null;throw e;});
    return deps;
  }
  const fileName=doc=>(TYPES[doc.type].name+'_'+(clean(doc.name)||'이름없음')+'_'+doc.issued_date).replace(/[\\/:*?"<>|#%\s]+/g,'_');
  async function imagesReady(scope){await Promise.all([...scope.querySelectorAll('img')].map(img=>img.complete?(img.naturalWidth?null:Promise.reject(Error('그림을 불러오지 못했습니다. 새로고침 후 다시 해주세요.'))):new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(Error('그림을 불러오지 못했습니다. 새로고침 후 다시 해주세요.'));})));}
  async function buildPdf(doc){
    const issues=problems(doc);if(issues.length)throw Error(issues[0]);
    await tools();
    const holder=document.createElement('div');holder.className='ef-render';holder.innerHTML=paper(doc,S.seal);document.body.append(holder);
    try{
      const sheet=holder.querySelector('.efp');await document.fonts?.ready;await imagesReady(holder);
      if(sheet.scrollHeight>sheet.clientHeight+2)throw Error('내용이 한 장을 넘습니다. 줄 수나 글을 줄여주세요.');
      const canvas=await window.html2canvas(sheet,{scale:3,backgroundColor:'#ffffff',useCORS:true,logging:false,imageTimeout:12000,windowWidth:1200});
      const png=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('PDF를 만들지 못했습니다.')),'image/png'));canvas.width=canvas.height=0;
      const pdf=await window.PDFLib.PDFDocument.create(),image=await pdf.embedPng(await png.arrayBuffer()),size=[210*72/25.4,297*72/25.4],page=pdf.addPage(size);
      page.drawImage(image,{x:0,y:0,width:size[0],height:size[1]});
      pdf.setTitle(TYPES[doc.type].name+' '+clean(doc.name));pdf.setAuthor(COMPANY.name);pdf.setCreationDate(new Date());
      return new Blob([await pdf.save()],{type:'application/pdf'});
    }finally{holder.remove();}
  }
  function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
  async function pdfFromEditor(){
    const e=S.edit;if(!e||S.busy)return;
    if(dirty()||!e.doc.id){if(!(await save()))return;}
    S.busy=true;lock(true);state('PDF를 만드는 중…');
    try{download(await buildPdf(e.doc),fileName(e.doc)+'.pdf');if(S.edit===e)flash('PDF를 받았습니다','ok');}
    catch(error){if(S.edit===e)flash('PDF 실패 · '+(error?.message||error),'bad');}
    finally{S.busy=false;if(S.edit===e)lock(false);}
  }
  async function pdfFromBoard(id,button){
    const row=S.rows.find(r=>r.id===id);if(!row||S.busy)return;
    S.busy=true;if(button)button.disabled=true;boardStatus('PDF를 만드는 중…');
    try{const doc=fromRow(row);download(await buildPdf(doc),fileName(doc)+'.pdf');boardStatus('PDF를 받았습니다.');}
    catch(error){boardStatus('PDF 실패 · '+(error?.message||error),true);}
    finally{S.busy=false;if(button?.isConnected)button.disabled=false;}
  }
  /* 인쇄 창에는 문서(.efp) 모양만 그대로 넣는다. 그래야 창이 뜨자마자 같은 모양으로 보인다. */
  function paperCss(){
    let out='';
    for(const sheet of document.styleSheets){if(!/employee_forms\.css/.test(sheet.href||''))continue;try{for(const rule of sheet.cssRules)if(rule.cssText.includes('.efp'))out+=rule.cssText+'\n';}catch(_){}}
    return out;
  }
  function print(){
    const e=S.edit;if(!e)return;const issues=problems(e.doc);if(issues.length){flash(issues[0],'bad');return;}
    if(e.overflow){flash('내용이 한 장을 넘습니다. 줄 수나 글을 줄여주세요.','bad');return;}
    const w=window.open('about:blank','_blank');if(!w){flash('새 창이 차단되었습니다. 팝업 차단을 풀어주세요.','bad');return;}
    const css=paperCss();
    w.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(fileName(e.doc))+'</title>'+(css?'<style>'+css+'</style>':'<link rel="stylesheet" href="'+esc(CSS)+'">')+'<style>@page{size:A4 portrait;margin:0}html,body{margin:0;background:#fff}.efp{box-shadow:none!important;margin:0}</style></head><body>'+paper(e.doc,S.seal)+'</body></html>');
    w.document.close();
    const run=async()=>{try{await w.document.fonts?.ready;await imagesReady(w.document);}catch(_){}w.focus();w.print();};
    const link=w.document.querySelector('link');if(link&&!link.sheet)link.addEventListener('load',()=>setTimeout(run,60),{once:true});else setTimeout(run,120);
  }

  /* ── 직인 등록 (흰 바탕을 투명하게 바꿔 비공개 표에 보관) ── */
  function processSeal(image){
    const max=720,scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight)),w=Math.max(1,Math.round(image.naturalWidth*scale)),h=Math.max(1,Math.round(image.naturalHeight*scale));
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
    const img=ctx.getImageData(0,0,w,h),p=img.data;let darkest=255,r=0,g=0,b=0,n=0;
    for(let i=0;i<p.length;i+=4){const low=Math.min(p[i],p[i+1],p[i+2]);if(low<darkest)darkest=low;if(low<150){r+=p[i];g+=p[i+1];b+=p[i+2];n++;}}
    if(!n||n<w*h*0.01)throw Error('직인이 잘 보이지 않는 그림입니다. 흰 바탕에 또렷하게 찍힌 그림을 골라주세요.');
    r=Math.round(r/n);g=Math.round(g/n);b=Math.round(b/n);const range=Math.max(1,250-darkest);
    for(let i=0;i<p.length;i+=4){const low=Math.min(p[i],p[i+1],p[i+2]),alpha=Math.max(0,Math.min(1,(250-low)/range*1.15));p[i]=r;p[i+1]=g;p[i+2]=b;p[i+3]=Math.round(alpha*255);}
    ctx.putImageData(img,0,0);return canvas.toDataURL('image/png');
  }
  function dialog(){let d=$('efDialog');if(!d){d=document.createElement('dialog');d.id='efDialog';d.className='ef-dialog';document.body.append(d);}return d;}
  async function registerSeal(file){
    if(!file||!admin())return;
    try{
      if(!/^image\//.test(file.type))throw Error('그림 파일(JPG, PNG)을 골라주세요.');
      if(file.size>10*1024*1024)throw Error('10MB 이하 그림을 골라주세요.');
      const url=URL.createObjectURL(file);let data;
      try{const image=new Image();await new Promise((res,rej)=>{image.onload=res;image.onerror=()=>rej(Error('그림을 읽지 못했습니다.'));image.src=url;});data=processSeal(image);}finally{URL.revokeObjectURL(url);}
      if(data.length>1900000)throw Error('그림이 너무 큽니다. 더 작은 그림을 골라주세요.');
      const d=dialog();
      d.innerHTML='<form method="dialog" class="ef-ask"><h2>직인 등록</h2><p>바탕을 투명하게 바꿨습니다. 아래처럼 문서에 찍힙니다.</p><div class="ef-seal-preview"><span>대표이사 '+COMPANY.ceo+' (인)</span><img src="'+data+'" alt="직인 미리보기"></div><p class="hint">직인 그림은 관리자만 볼 수 있는 곳에 보관됩니다.</p><div class="ef-actions"><button type="button" value="cancel">취소</button><button type="submit" class="dark">이 직인으로 등록</button></div></form>';
      const ok=await new Promise(resolve=>{let done=false;const finish=v=>{if(done)return;done=true;if(d.open)d.close();resolve(v);};d.querySelector('[value=cancel]').onclick=()=>finish(false);d.oncancel=e=>{e.preventDefault();finish(false);};d.querySelector('form').onsubmit=e=>{e.preventDefault();finish(true);};d.showModal();});
      if(!ok)return;
      const actor=user();assertOwner(actor);boardStatus('직인을 등록하는 중…');
      const r=await db().from(ASSETS).upsert({key:'seal',data,updated_at:new Date().toISOString(),updated_by:actor},{onConflict:'key'}).select('key');
      assertOwner(actor);if(r.error)throw r.error;
      S.seal=data;renderBoard();boardStatus('직인을 등록했습니다.');
    }catch(error){boardStatus('직인 등록 실패 · '+(error?.message||error),true);}
  }

  /* ── 화면 이벤트 ── */
  function bindRoot(el){
    const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg';file.hidden=true;file.id='efSealFile';document.body.append(file);
    file.addEventListener('change',()=>{const f=file.files[0];file.value='';registerSeal(f);});
    el.addEventListener('click',event=>{
      const t=event.target;
      const filter=t.closest('[data-ef-filter]');if(filter){S.filter=filter.dataset.efFilter;S.page=1;renderBoard();return;}
      const page=t.closest('[data-ef-page]');if(page){S.page=Number(page.dataset.efPage)||1;renderBoard();return;}
      const fresh=t.closest('[data-ef-new]');if(fresh){openEditor(fresh.dataset.efNew);return;}
      const pdf=t.closest('[data-ef-pdf]');if(pdf){pdfFromBoard(pdf.dataset.efPdf,pdf);return;}
      const del=t.closest('[data-ef-rowdel]');if(del&&S.edit){const doc=S.edit.doc,i=Number(del.dataset.efRowdel);if(doc.rows.length>1){doc.rows.splice(i,1);$('efRows').innerHTML=careerRowsHtml(doc);refreshPaper();}return;}
      const act=t.closest('[data-ef-act]')?.dataset.efAct;
      if(act==='reload'){S.loaded=false;S.error='';S.noTable=false;load(true);return;}
      if(act==='seal'){file.click();return;}
      if(act==='back'){if(leaveEditor())renderBoard();return;}
      if(act==='save'){save();return;}
      if(act==='pdf'){pdfFromEditor();return;}
      if(act==='print'){print();return;}
      if(act==='delete'){remove();return;}
      if(act==='rowadd'&&S.edit){const doc=S.edit.doc;if(doc.rows.length<MAX_ROWS){const last=doc.rows[doc.rows.length-1]||{};doc.rows.push({from:'',to:'',department:last.department||'',position:'',duty:''});$('efRows').innerHTML=careerRowsHtml(doc);refreshPaper();$('efRows').querySelector('[data-ef-row="'+(doc.rows.length-1)+'"] input')?.focus();}return;}
      const open=t.closest('[data-ef-open]');if(open&&!S.edit){const row=S.rows.find(r=>r.id===open.dataset.efOpen);if(row)openEditor(row.doc_type,row);}
    });
    const changed=event=>{
      const t=event.target;
      if(t.id==='efSearch'){S.query=t.value;S.page=1;renderBoard();return;}
      const e=S.edit;if(!e)return;
      if(t.id==='efStaff'){if(event.type==='change')pickStaff(t.value);return;}
      const key=t.dataset?.ef;
      if(key){
        e.doc[key]=t.value;
        /* 새 문서에서 발급일의 연도가 바뀌면, 손대지 않은 발급번호를 그 해 번호로 맞춘다. */
        if(key==='issued_date'&&!e.doc.id&&isDate(t.value)){const n=numberOf(e.doc.doc_no);if(n&&n.year!==Number(t.value.slice(0,4))){e.doc.doc_no=nextNo(e.doc.type,t.value);const input=document.querySelector('#efForm [data-ef="doc_no"]');if(input)input.value=e.doc.doc_no;}}
        refreshPaper();return;
      }
      const rowKey=t.dataset?.efRowkey,rowEl=t.closest?.('[data-ef-row]');
      if(rowKey&&rowEl){const row=e.doc.rows[Number(rowEl.dataset.efRow)];if(row){row[rowKey]=t.value;refreshPaper();}}
    };
    el.addEventListener('input',changed);el.addEventListener('change',changed);
  }

  /* ── 왼쪽 메뉴: 직원관리 > 직원 / 양식 ── */
  const view=()=>$('dfViewEmployees');
  const visible=()=>{const v=view();return !!v&&!v.hidden&&getComputedStyle(v).display!=='none';};
  let staffButton=null,formsButton=null,group=null;
  function mountNav(){
    const old=$('dfEmployeesNav');if(!old||old.classList.contains('df-nav-group'))return;
    const badge=$('dfEmployeePendingBadge');
    group=document.createElement('div');group.className='df-nav-group df-admin-only';group.hidden=old.hidden;
    group.innerHTML='<button type="button" class="df-nav-item df-nav-parent" data-menu-toggle="employees" aria-expanded="false"><span>직원관리 </span><i>›</i></button><div class="df-nav-sub" data-menu-panel="employees"><button type="button" class="df-nav-item" data-ef-nav="staff">직원</button><button type="button" class="df-nav-item" data-ef-nav="forms">양식</button></div>';
    if(badge)group.querySelector('.df-nav-parent span').append(badge);
    old.replaceWith(group);group.id='dfEmployeesNav';
    staffButton=group.querySelector('[data-ef-nav="staff"]');formsButton=group.querySelector('[data-ef-nav="forms"]');
    group.addEventListener('click',event=>{const b=event.target.closest('[data-ef-nav]');if(b)go(b.dataset.efNav);});
  }
  function navigate(){
    const guard=window.DF_NAVIGATION_GUARD;
    if(guard?.navigate)return guard.navigate('employees');
    if(typeof window.v62ShowOnly==='function')return window.v62ShowOnly('employees');
  }
  function go(mode){
    try{window.dfCloseMobileMenu?.();}catch(_){}
    if(visible()){
      if(mode===S.mode){if(mode==='forms'&&S.edit){if(leaveEditor())renderBoard();}return;}
      if(S.mode==='forms'&&!leaveEditor())return;
      S.mode=mode;sync();
      if(mode==='staff')try{window.dfEmployeesLoad?.();}catch(_){}
      window.scrollTo(0,0);return;
    }
    S.want=mode;navigate();sync();setTimeout(()=>{if(!visible())S.want='';},600);
  }
  function sync(){
    const v=view();if(!v)return;const shown=visible();
    if(shown&&!S.wasVisible){S.mode=S.want||'staff';S.want='';}
    S.wasVisible=shown;
    if(user()!==S.owner&&S.loaded){S.rows=[];S.loaded=false;S.seal='';S.staff=[];S.edit=null;S.owner='';const el=$('efRoot');if(el)el.innerHTML='';}
    const forms=S.mode==='forms'&&admin();
    if(v.classList.contains('ef-forms')!==forms)v.classList.toggle('ef-forms',forms);
    if(staffButton){const on=shown&&!forms;if(staffButton.classList.contains('active')!==on)staffButton.classList.toggle('active',on);}
    if(formsButton){const on=shown&&forms;if(formsButton.classList.contains('active')!==on)formsButton.classList.toggle('active',on);}
    if(shown&&group&&!group.dataset.efOpened){group.dataset.efOpened='1';group.classList.add('open');group.querySelector('[data-menu-toggle]')?.setAttribute('aria-expanded','true');}
    if(!shown&&group)delete group.dataset.efOpened;
    if(shown&&forms){if(!root())return;if(!S.loaded&&!S.loading)load();else if(!S.edit&&!$('efRoot').childElementCount)renderBoard();}
  }
  function init(){
    mountNav();
    const v=view();if(!v)return;
    new MutationObserver(sync).observe(v,{attributes:true,attributeFilter:['hidden','style','class']});
    document.addEventListener('df:menu-permissions-changed',sync);
    window.addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
    try{db()?.auth?.onAuthStateChange?.(()=>setTimeout(sync,0));}catch(_){}
    sync();
  }
  window.DFEmployeeForms={state:S,open:mode=>go(mode||'forms'),paper,span,spanText,sumSpans,birthFromIdentity,nextNo,problems,buildPdf,_test:{fromRow,toData,blank,processSeal}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
