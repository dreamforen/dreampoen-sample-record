/* 입찰관리 화면 (v120.68)
   첫 화면(지금 챙길 입찰 · 한 줄 요약 · 목록)과 상세 창의 배치만 맡는다.
   저장 · 금액 계산 · 첨부 · 맞춤공고는 기존 코드를 그대로 쓴다. */
(function(){
  'use strict';
  const DAY=86400000,KST=32400000,WEEK=['일','월','화','수','목','금','토'];
  const STEPS=['검토','투찰 준비','투찰','개찰','결과'];
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const num=v=>Number(String(v??'').replace(/[^0-9.-]/g,''))||0;
  const won=v=>Math.round(v).toLocaleString('ko-KR')+'원';
  const pad=n=>String(n).padStart(2,'0');
  let last={bids:[]};

  /* 마감까지 남은 날 (한국시간 달력 기준) */
  function when(deadline){
    const ms=Date.parse(deadline);
    if(!Number.isFinite(ms))return {none:true,past:false,dday:'미정',short:'마감일 없음',long:'마감일 없음',day:''};
    const now=Date.now(),d=new Date(ms+KST),days=Math.floor((ms+KST)/DAY)-Math.floor((now+KST)/DAY),past=ms<=now;
    const md=pad(d.getUTCMonth()+1)+'.'+pad(d.getUTCDate()),hm=pad(d.getUTCHours())+':'+pad(d.getUTCMinutes()),wd=WEEK[d.getUTCDay()];
    const ymd=d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());
    return {ms,past,days,dday:past?'마감':days===0?'오늘':'D-'+days,soon:!past&&days<=3,short:md+' ('+wd+') '+hm,long:ymd+' ('+wd+') '+hm,day:ymd};
  }
  /* 저장된 상태(open·submitted·abandoned·won·lost)와 마감일로 화면에 보일 단계를 정한다. 저장값은 바꾸지 않는다. */
  function stage(x){
    const s=x.status,w=when(x.deadline);
    if(s==='won')return {key:'won',label:'낙찰',now:5};
    if(s==='lost')return {key:'lost',label:'미낙찰',now:5};
    if(s==='abandoned')return {key:'drop',label:'포기',now:1,stopped:true};
    if(w.past)return {key:'wait',label:'결과 대기',now:s==='submitted'?3:2,todo:'결과를 넣어 주세요'};
    if(s==='submitted')return {key:'sub',label:'투찰 완료',now:3};
    return {key:'open',label:'투찰 준비',now:1};
  }
  function flow(st,count){
    return STEPS.slice(0,count).map((name,i)=>{
      const cls=st.stopped?(i===0?'done':'off'):i<st.now?'done':i===st.now?'now':'';
      return (i?'<u class="'+(!st.stopped&&i<=st.now?'done':'')+'"></u>':'')+'<b class="'+cls+'"><i></i>'+name+'</b>';
    }).join('');
  }
  /* 상세 창과 같은 계산(기존 분석 코드)을 그대로 불러 목록에 보여 준다. */
  function recommend(x,all){
    try{
      const A=window.DFBidAnalysisModel;if(!A)return null;
      const memo=A.readMemo(x.memo),annual=Array.isArray(memo.meta.annual_history)?memo.meta.annual_history:[];
      const own=A.effectiveGroupKey(x),group=A.groupOptions(all,x).find(g=>g.key===own);
      const key=memo.meta.bid_group_id||(group?.members.length>1?own:'')||own||String(x.id||'');
      const manual=A.analyzeAnnual(x,annual);
      const result=manual.errors.length?manual:A.analyzeAnnual(x,A.combineAnnual(x,all,annual,key).annualRows);
      return result.valid&&result.recommended>0?result.recommended:null;
    }catch(_){return null;}
  }
  function noticeNo(x){try{const A=window.DFBidAnalysisModel;return A?(A.readMemo(x.memo).meta.notice_no||''):'';}catch(_){return '';}}
  function files(x){try{return window.DFBidFiles?.count(x.attachments)||0;}catch(_){return 0;}}

  function shell(){
    const bar=document.querySelector('#dfViewBid .df-bid-toolbar');if(!bar)return null;
    let due=document.getElementById('dfBidDue'),year=document.getElementById('dfBidYearLine');
    if(!due){due=document.createElement('section');due.id='dfBidDue';due.className='dfx-due';bar.before(due);}
    if(!year){year=document.createElement('div');year.id='dfBidYearLine';year.className='dfx-year';bar.before(year);}
    return {due,year};
  }
  function card(x,all){
    const w=when(x.deadline),st=stage(x),base=num(x.base_amount),rec=recommend(x,all),ours=num(x.our_bid_amount),no=noticeNo(x),n=files(x);
    const cell=(label,value,cls)=>'<div class="'+(cls||'')+'"><span>'+label+'</span><strong>'+value+'</strong></div>';
    const nums=base
      ?cell('기초금액',won(base))+(rec?cell('추천 투찰금액',won(rec),'rec'):cell('추천 투찰금액','지난 결과를 넣으면 계산','none'))+(ours?cell('우리 투찰금액',won(ours)):cell('우리 투찰금액','입력 안 됨','none'))
      :(num(x.estimated_price)?cell('추정가격',won(num(x.estimated_price))):cell('추정가격','미정','none'))+cell('기초금액','아직 발표 전','none')+cell('추천 투찰금액','기초금액이 나오면 계산','none');
    return '<article class="dfx-card '+(w.past?'late':w.soon?'soon':'')+'"><div class="dfx-dday"><b>'+esc(w.dday)+'</b><span>'+esc(w.short)+'</span></div><div class="dfx-card-body">'+
      '<h3><button type="button" data-dfx-bid="'+esc(x.id)+'">'+esc(x.title||'입찰명 없음')+'</button></h3>'+
      '<p class="dfx-who">'+esc([x.agency||'발주기관 미입력',no?'공고번호 '+no:'',n?'첨부 '+n+'개':''].filter(Boolean).join(' · '))+'</p>'+
      '<div class="dfx-nums">'+nums+'</div>'+
      '<div class="dfx-steps">'+flow(st,4)+(st.todo?'<em class="dfx-todo">'+st.todo+'</em>':'')+'</div></div></article>';
  }
  function render(ctx){
    const all=ctx.bids||[],list=ctx.list||[],box=document.getElementById('dfBidList'),parts=shell();if(!box)return;
    last={bids:all};
    if(parts){
      const active=all.filter(x=>['open','submitted'].includes(x.status)).map(x=>({x,w:when(x.deadline)}));
      const ahead=active.filter(a=>!a.w.past).sort((a,b)=>(a.w.ms||Infinity)-(b.w.ms||Infinity)),late=active.filter(a=>a.w.past).sort((a,b)=>b.w.ms-a.w.ms);
      const show=[...ahead,...late],cap=6;
      parts.due.innerHTML='<h2>지금 챙길 입찰<small>마감 전 입찰과 결과를 아직 안 넣은 입찰</small></h2>'+(show.length
        ?'<div class="dfx-cards'+(show.length===1?' one':'')+'">'+show.slice(0,cap).map(a=>card(a.x,all)).join('')+'</div>'+(show.length>cap?'<p class="dfx-more">외 '+(show.length-cap)+'건은 아래 목록의 진행중에서 볼 수 있습니다.</p>':'')
        :'<p class="dfx-none">지금 챙길 입찰이 없습니다. 맞춤공고에서 새 공고를 확인해 보세요.</p>');
      const y=ctx.year&&ctx.year!=='all'?ctx.year:'',inYear=all.filter(x=>!y||window.DFBidModel.inputKst(x.deadline).slice(0,4)===y);
      const wonN=inYear.filter(x=>x.status==='won').length,lostN=inYear.filter(x=>x.status==='lost').length,rate=wonN+lostN?wonN/(wonN+lostN)*100:null;
      parts.year.innerHTML='<span>진행<b>'+active.length+'</b></span><span>'+(y?y+'년 입찰':'전체 입찰')+'<b>'+inYear.length+'</b></span><span>낙찰<b>'+wonN+'</b></span><span>미낙찰<b>'+lostN+'</b></span>'+
        '<div class="dfx-rate">성공률<b>'+(rate===null?'—':rate.toFixed(1)+'%')+'</b><i><s style="width:'+(rate===null?0:Math.max(0,Math.min(100,rate)))+'%"></s></i></div>';
    }
    document.querySelectorAll('#dfBidSeg [data-bid-seg]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bidSeg===ctx.state)));
    const amount=(v,empty)=>num(v)?won(num(v)):'<span class="dfx-mute">'+(empty||'—')+'</span>';
    box.innerHTML='<div class="dfx-table-wrap"><table class="dfx-table"><caption>조회 '+list.length+'건</caption><thead><tr><th>상태</th><th>마감</th><th>입찰명</th><th class="r">기초금액</th><th class="r">추천 투찰금액</th><th class="r">우리 투찰금액</th><th class="r">낙찰금액</th><th><span class="dfx-sr">관리</span></th></tr></thead><tbody>'+
      (list.map(x=>{
        const w=when(x.deadline),st=stage(x),rec=recommend(x,all),n=files(x);
        return '<tr data-bid="'+esc(x.id)+'"><td data-bid-edit><span class="dfx-chip '+st.key+'">'+st.label+'</span></td>'+
          '<td data-bid-edit class="dfx-when '+(w.past||w.none?'past':w.soon?'soon':'')+'"><b>'+esc(w.dday)+'</b><span>'+esc(w.none?'':w.short)+'</span></td>'+
          '<td data-bid-edit class="dfx-name"><button type="button" class="dfx-title" data-bid-edit>'+esc(x.title||'입찰명 없음')+'</button><span>'+esc([x.agency||'발주기관 미입력',n?'첨부 '+n+'개':''].filter(Boolean).join(' · '))+'</span></td>'+
          '<td data-bid-edit class="r" data-label="기초금액">'+amount(x.base_amount,w.past?'—':'발표 전')+'</td>'+
          '<td data-bid-edit class="r'+(rec?' rec':'')+'" data-label="추천 투찰금액">'+(rec?won(rec):'<span class="dfx-mute">—</span>')+'</td>'+
          '<td data-bid-edit class="r" data-label="우리 투찰금액">'+amount(x.our_bid_amount)+'</td><td data-bid-edit class="r" data-label="낙찰금액">'+amount(x.winning_amount)+'</td>'+
          '<td class="dfx-act"><button type="button" data-bid-delete aria-label="'+esc(x.title||'입찰')+' 삭제">삭제</button></td></tr>';
      }).join('')||'<tr><td colspan="8" class="dfx-empty">조회 조건에 맞는 입찰이 없습니다.</td></tr>')+'</tbody></table></div>';
  }

  /* 상세 창: 기존 입력칸을 그대로 두고 자리만 다시 잡는다. */
  function modal(m){
    const box=m?.querySelector('.df-bid-modal'),form=m?.querySelector('.df-bid-form');
    if(!box||!form||form.querySelector(':scope > .dfx-hero'))return;
    const $=id=>m.querySelector('#'+id);if(!$('bidTitle')||!$('bidStatus')||!$('bidDeadline'))return;
    box.classList.add('dfx');
    const hero=document.createElement('div');hero.className='dfx-hero';
    hero.innerHTML='<div class="dfx-hero-top"><div class="dfx-hero-title"></div><span class="dfx-chip" data-dfx-chip></span></div><p class="dfx-hero-sub" data-dfx-sub></p><div class="dfx-flow" data-dfx-flow></div>';
    const title=$('bidTitle').closest('label');
    if(title){title.classList.add('dfx-title-field');$('bidTitle').placeholder='입찰명을 적어 주세요';$('bidTitle').setAttribute('aria-label','입찰명');hero.querySelector('.dfx-hero-title').append(title);}
    const cols=document.createElement('div'),main=document.createElement('div'),side=document.createElement('aside');
    cols.className='dfx-cols';main.className='dfx-main';side.className='dfx-side';side.setAttribute('aria-label','투찰금액 추천');
    const note=$('bidMemo'),memo=note?.closest('label');
    form.querySelectorAll(':scope > fieldset').forEach(f=>main.append(f));
    if(memo){const f=document.createElement('fieldset');f.className='dfx-memo';f.innerHTML='<legend>메모</legend>';memo.hidden=false;memo.classList.add('dfx-memo-field');note.setAttribute('aria-label','메모');note.placeholder='메모를 적어 두는 칸';f.append(memo);main.append(f);}
    side.innerHTML='<h3 class="dfx-side-title">투찰금액 추천</h3>';
    ['.df-bid-overview','.df-bid-annual','.df-bid-group'].forEach(sel=>{const node=form.querySelector(':scope > '+sel);if(node)side.append(node);});
    const annual=side.querySelector('.df-bid-annual');if(annual)annual.open=true;
    cols.append(main,side);form.prepend(hero,cols);
    const chip=hero.querySelector('[data-dfx-chip]'),sub=hero.querySelector('[data-dfx-sub]'),line=hero.querySelector('[data-dfx-flow]');
    const sync=()=>{
      const cur={status:$('bidStatus').value,deadline:window.DFBidModel.isoKst($('bidDeadline').value)},st=stage(cur),w=when(cur.deadline);
      chip.className='dfx-chip '+st.key;chip.textContent=st.label;
      sub.innerHTML=esc($('bidAgency')?.value.trim()||'발주기관 미입력')+' · 마감 '+esc(w.long)+(w.none?'':' · <b class="'+(w.past?'past':'')+'">'+esc(w.dday)+'</b>')+(st.todo?'<em class="dfx-todo">'+st.todo+'</em>':'');
      line.innerHTML=flow(st,5);
    };
    form.addEventListener('input',sync);form.addEventListener('change',sync);sync();
  }

  document.addEventListener('click',e=>{
    const seg=e.target.closest('#dfBidSeg [data-bid-seg]');
    if(seg){const select=document.getElementById('dfBidState');if(select){select.value=seg.dataset.bidSeg;select.dispatchEvent(new Event('change',{bubbles:true}));}return;}
    const open=e.target.closest('#dfBidDue [data-dfx-bid]');
    if(open){const x=last.bids.find(b=>String(b.id)===open.dataset.dfxBid);if(x)window.dfBidOpen?.(x);}
  });
  window.DFBidBoard={render,modal,stage,when,recommend};
})();
