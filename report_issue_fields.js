/* v120.82 성적서 만들기 — 발행정보 입력 편의
 * 분석기간은 달력 두 칸, 분석기술인·책임기술인은 직원 선택, 종합의견은 세 가지 버튼으로 고른다.
 * 저장값과 한글(HWPX)에 들어가는 글자는 바꾸지 않는다:
 *   분석기간 = "2026-12-04 ~ 2026-12-07", 기술인 = 이름, 종합의견 = 고른 문구 그대로.
 * 원래 입력칸([data-rhx-field])은 그대로 두고 숨기기만 하며, 값이 바뀌면 그 칸의 값을 바꾸고
 * 원래 연결(oninput)을 그대로 부른다. 그래서 저장·검증·한글 생성 쪽 연동은 손대지 않는다.
 */
(function(){
  'use strict';
  if(typeof window==='undefined'||!window.document)return;
  const OPINIONS=['배출허용기준 이내','배출허용기준 초과','배출허용기준 없음'];
  const PERSON_FIELDS={analyst:'분석기술인',technical_manager:'책임기술인'};
  const DATE=/^(\d{4}-\d{2}-\d{2})(?:\s*~\s*(\d{4}-\d{2}-\d{2}))?$/;
  const clean=v=>String(v??'').trim();
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const people={names:null,loading:null,failed:false,user:''};

  function style(){
    if(document.getElementById('rifStyle'))return;
    const s=document.createElement('style');s.id='rifStyle';
    s.textContent=`
.rif-src{display:none!important}
label.rif-wide{grid-column:span 2}
label.rif-full{grid-column:1/-1}
.rif-box{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.rif-box input[type=date],.rif-box select{flex:1 1 130px;min-width:0;height:42px;padding:10px 12px;border:1px solid #d5ddd8;border-radius:8px;background:#fff;color:#1d2a22;font:inherit;font-size:14px;box-sizing:border-box}
.rif-box input[type=date]:focus,.rif-box select:focus{outline:2px solid #b9d8c4;border-color:#5f9b76}
.rif-box>i{font-style:normal;color:#7b8b80;flex:none}
.rif-link{flex:none;border:0;background:none;padding:4px 2px;color:#41624d;font:inherit;font-size:12px;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.rif-link:disabled{color:#a3ada7;cursor:default}
.rif-seg{display:flex;flex-wrap:wrap;gap:8px}
.rif-seg button{height:42px;padding:0 16px;border:1px solid #d5ddd8;border-radius:8px;background:#fff;color:#41524a;font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}
.rif-seg button:hover:not(:disabled){border-color:#8fb39d}
.rif-seg button[aria-checked=true]{font-weight:700;border-width:2px;padding:0 15px}
.rif-seg button[data-tone=ok][aria-checked=true]{border-color:#2f7d4f;background:#eaf5ee;color:#1f5c38}
.rif-seg button[data-tone=over][aria-checked=true]{border-color:#c0392b;background:#fdf0ee;color:#9c2a1e}
.rif-seg button[data-tone=none][aria-checked=true],.rif-seg button[data-tone=etc][aria-checked=true]{border-color:#5c6b78;background:#f1f4f6;color:#33414d}
.rif-seg button:disabled{opacity:.6;cursor:default}
.rif-seg button:focus-visible,.rif-link:focus-visible{outline:2px solid #5f9b76;outline-offset:2px}
@media(max-width:700px){label.rif-wide{grid-column:1/-1}.rif-seg button{flex:1 1 auto}}`;
    document.head.appendChild(s);
  }

  // 원래 칸에 값을 넣고, 원래 연결된 처리(oninput)를 그대로 실행한다.
  function commit(src,value){
    if(src.value===value)return;
    src.value=value;
    if(typeof src.oninput==='function')src.oninput(new Event('input'));
    else src.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const locked=src=>src.disabled||src.readOnly;
  // 새로 넣는 칸의 높이·글자 크기를 화면의 다른 입력칸과 맞춘다(숨기기 전에 원래 칸에서 읽는다).
  function metrics(src){try{const cs=getComputedStyle(src);return {height:cs.height,fontSize:cs.fontSize,borderRadius:cs.borderRadius};}catch(_){return null}}
  function fit(el,m){if(!m||!/px$/.test(m.height)||parseFloat(m.height)<24)return;el.style.height=m.height;el.style.fontSize=m.fontSize;el.style.borderRadius=m.borderRadius;}
  function textMode(src,box,on){
    src.classList.toggle('rif-src',!on);box.hidden=on;
    if(on){src.dataset.rifText='1';try{src.focus()}catch(_){}}else delete src.dataset.rifText;
  }
  function backLink(src,box,label){
    // 글자로 직접 넣는 상태에서 다시 고르는 화면으로 돌아오는 작은 링크
    let link=src.parentElement.querySelector('.rif-back');
    if(!link){link=document.createElement('button');link.type='button';link.className='rif-link rif-back';link.textContent=label;src.insertAdjacentElement('afterend',link);
      link.onclick=()=>{textMode(src,box,false);link.hidden=true;box.__rifSync&&box.__rifSync();};}
    link.hidden=false;return link;
  }

  /* ---------- 분석기간: 달력 두 칸 ---------- */
  function period(src){
    const label=src.closest('label');label?.classList.add('rif-wide');
    const box=document.createElement('span');box.className='rif-box';
    box.innerHTML='<input type="date" aria-label="분석 시작일"><i>~</i><input type="date" aria-label="분석 종료일"><button type="button" class="rif-link">글자로 입력</button>';
    const [start,end]=box.querySelectorAll('input'),free=box.querySelector('button');
    src.insertAdjacentElement('afterend',box);
    const sync=()=>{
      const m=DATE.exec(clean(src.value));
      if(clean(src.value)&&!m){textMode(src,box,true);backLink(src,box,'달력으로 입력');return;}
      start.value=m?m[1]:'';end.value=m&&m[2]?m[2]:'';
      start.disabled=end.disabled=free.disabled=locked(src);
    };
    const change=()=>{
      let s=start.value,e=end.value;
      if(s&&e&&e<s){const t=s;s=e;e=t;start.value=s;end.value=e;}
      commit(src,s&&e?s+' ~ '+e:(s||e));
    };
    start.onchange=start.oninput=change;end.onchange=end.oninput=change;
    free.onclick=()=>{textMode(src,box,true);backLink(src,box,'달력으로 입력');};
    box.__rifSync=sync;src.classList.add('rif-src');sync();
  }

  /* ---------- 분석기술인·책임기술인: 직원 선택 ---------- */
  function loadPeople(){
    let api=null,uid='';
    try{api=typeof dfSupabase!=='undefined'?dfSupabase:null;uid=typeof dfCloudUser!=='undefined'&&dfCloudUser?String(dfCloudUser.id||''):'';}catch(_){}
    if(!api||!uid)return Promise.resolve(null);
    if(people.user!==uid){people.names=null;people.failed=false;people.loading=null;people.user=uid;}
    if(people.names)return Promise.resolve(people.names);
    if(people.failed)return Promise.resolve(null);
    if(people.loading)return people.loading;
    people.loading=(async()=>{
      try{
        const r=await api.rpc('df_approval_people');
        if(r.error||!Array.isArray(r.data))throw r.error||Error('직원 명단 응답 오류');
        const seen=new Set(),names=[];
        for(const p of r.data){const name=clean(p&&p.name);if(name&&!seen.has(name)){seen.add(name);names.push(name);}}
        names.sort((a,b)=>a.localeCompare(b,'ko'));
        if(!names.length)throw Error('직원 명단이 비어 있습니다.');
        people.names=names;return names;
      }catch(e){people.failed=true;console.warn('성적서 직원 명단을 불러오지 못해 글자 입력으로 둡니다.',e);return null;}
      finally{people.loading=null;}
    })();
    return people.loading;
  }
  function person(src,title){
    const m=metrics(src),box=document.createElement('span');box.className='rif-box';
    box.innerHTML='<select aria-label="'+esc(title)+'"></select>';
    const select=box.querySelector('select');fit(select,m);select.style.paddingTop=select.style.paddingBottom='0';
    src.insertAdjacentElement('afterend',box);
    const paint=names=>{
      const cur=clean(src.value),list=(names||[]).slice();
      select.innerHTML='<option value="">'+(names?'선택':'직원 명단 불러오는 중…')+'</option>'
        +(cur&&!list.includes(cur)?'<option value="'+esc(cur)+'">'+esc(cur)+'</option>':'')
        +list.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('')
        +(names?'<option value="\u0001">직접 입력…</option>':'');
      select.value=cur;select.disabled=locked(src);
    };
    const sync=()=>paint(people.names);
    select.onchange=()=>{
      if(select.value==='\u0001'){select.value=clean(src.value);textMode(src,box,true);backLink(src,box,'직원에서 고르기');return;}
      commit(src,select.value);
    };
    box.__rifSync=sync;src.classList.add('rif-src');sync();
    loadPeople().then(names=>{
      if(!src.isConnected)return;
      if(!names){textMode(src,box,true);return;}   // 명단을 못 받으면 예전처럼 글자로 입력
      if(!src.dataset.rifText)paint(names);
    });
  }

  /* ---------- 종합의견: 세 가지 버튼 ---------- */
  function opinion(src){
    src.closest('label')?.classList.add('rif-full');
    const m=metrics(src),box=document.createElement('span');box.className='rif-seg';box.setAttribute('role','radiogroup');box.setAttribute('aria-label','종합의견');
    src.insertAdjacentElement('afterend',box);
    const tones=['ok','over','none'];
    const sync=()=>{
      const cur=clean(src.value),extra=cur&&!OPINIONS.includes(cur);
      box.innerHTML=OPINIONS.map((v,i)=>'<button type="button" role="radio" data-tone="'+tones[i]+'" data-v="'+esc(v)+'" aria-checked="'+(cur===v)+'">'+esc(v)+'</button>').join('')
        +(extra?'<button type="button" role="radio" data-tone="etc" data-v="'+esc(cur)+'" aria-checked="true" title="전에 직접 적은 내용입니다. 다른 버튼을 누르면 바뀝니다.">'+esc(cur)+'</button>':'');
      box.querySelectorAll('button').forEach(b=>{fit(b,m);b.disabled=locked(src);b.onclick=()=>{commit(src,b.dataset.v);sync();};});
    };
    box.__rifSync=sync;src.classList.add('rif-src');sync();
  }

  function enhance(src){
    if(src.__rif||src.tagName!=='INPUT')return;src.__rif=true;
    const path=src.dataset.rhxField;
    try{
      if(path==='analysis_period')period(src);
      else if(PERSON_FIELDS[path])person(src,PERSON_FIELDS[path]);
      else if(path==='opinion')opinion(src);
    }catch(e){src.classList.remove('rif-src');console.warn('발행정보 입력 보조 표시 실패 - 원래 입력칸 사용',e);}
  }
  const SELECTOR='input[data-rhx-field="analysis_period"],input[data-rhx-field="analyst"],input[data-rhx-field="technical_manager"],input[data-rhx-field="opinion"]';
  function scan(){document.querySelectorAll(SELECTOR).forEach(enhance);}
  function resync(){document.querySelectorAll('.rif-box,.rif-seg').forEach(box=>{if(!box.hidden&&box.__rifSync&&!box.contains(document.activeElement))try{box.__rifSync()}catch(_){}});}
  function start(){
    style();scan();
    let queued=false;
    new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;scan();});}).observe(document.body,{childList:true,subtree:true});
    // 다른 기능이 원래 칸의 값을 바꿨을 때(자동입력 적용 등) 화면 표시를 맞춘다.
    document.addEventListener('focusin',resync,true);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
  window.DFReportIssueFields=Object.freeze({scan,resync,OPINIONS,_test:{DATE,people}});
})();
