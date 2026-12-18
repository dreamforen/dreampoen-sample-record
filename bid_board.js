/* 입찰관리 화면 (v120.68 · 추천 3안 v120.69 · 나라장터 지난 결과 v120.70 · 상세 배치 v120.71)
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
  /* 투찰금액 추천 (v120.69)
     금액 = 기초금액 × 사정률 × 낙찰하한율. 사정률은 아래 순서로 찾은 지난 결과에서 가져온다.
     ① 이 입찰에 넣은 지난 결과(묶은 입찰 포함) ② 같은 발주기관의 지난 결과 ③ 다른 입찰의 지난 결과 ④ 없으면 100%
     낙찰을 보장하는 값이 아니라 참고용이다. */
  const BASIS={own:'이 입찰의 지난 결과',agency:'같은 발주기관의 지난 결과',all:'다른 입찰의 지난 결과',none:''};
  function pastResults(target,all,sameAgency){
    const A=window.DFBidAnalysisModel,now=Date.now(),end=A.dateValue(target.deadline),cutoff=Math.min(now,Number.isFinite(end)?end:now);
    const range=A.number(target.range_percent),wide=Math.max(range===null?3:range,3)+.01,agency=A.agencyKey(target.agency),seen=new Set(),out=[];
    const pool=[...(Array.isArray(all)?all:[]).map(r=>({...r,origin:'saved'})),...(Array.isArray(window.DFBidPublicHistory)?window.DFBidPublicHistory:[]).map(r=>({...r,origin:'public'}))];
    for(const row of pool){
      if(row.origin==='saved'&&(!['won','lost'].includes(row.status)||target.id&&String(row.id)===String(target.id)))continue;
      if(row.origin==='saved'&&(A.readMemo(row.memo).meta.pricing_method||'floor')!=='floor')continue;
      const date=A.dateValue(row.deadline),base=A.baseAmount(row),win=A.number(row.winning_amount),rate=A.number(row.lower_rate);
      if(!Number.isFinite(date)||date>=cutoff||!(base>0)||!(win>0)||!(rate>0&&rate<=100))continue;
      if(sameAgency&&(!agency||A.agencyKey(row.agency)!==agency))continue;
      const a=win/(base*rate/100)*100;if(!(a>=100-wide&&a<=100+wide))continue;
      const day=new Date(date+KST),key=A.agencyKey(row.agency)+'|'+A.titleKey(row.title)+'|'+day.getUTCFullYear();if(seen.has(key))continue;seen.add(key);
      out.push({label:sameAgency?day.getUTCFullYear()+'년':String(row.agency||'').trim()||day.getUTCFullYear()+'년',title:String(row.title||''),base,win,a,date});
    }
    return out.sort((x,y)=>y.date-x.date);
  }
  function suggest(target,all){
    try{
      const A=window.DFBidAnalysisModel;if(!A)return {valid:false,message:''};
      const memo=A.readMemo(target.memo),base=A.baseAmount(target),rate=A.number(target.lower_rate),inputBase=A.number(target.base_amount);
      if((target.pricing_method||memo.meta.pricing_method||'floor')!=='floor')return {valid:false,message:'이 낙찰방식은 따로 검토해 주세요.'};
      if(!(base>0)||!Number.isSafeInteger(inputBase)||!(rate>0&&rate<=100))return {valid:false,message:'기초금액과 낙찰하한율을 넣으면 바로 계산합니다.'};
      const annual=Array.isArray(memo.meta.annual_history)?memo.meta.annual_history:[],own=A.effectiveGroupKey(target),group=A.groupOptions(all,target).find(g=>g.key===own);
      const key=memo.meta.bid_group_id||(group?.members.length>1?own:'')||own||String(target.id||'');
      const manual=A.analyzeAnnual(target,annual);
      if(manual.errors.length)return {valid:false,message:manual.errors[0].message};
      const combined=A.combineAnnual(target,all,annual,key),exact=A.analyzeAnnual(target,combined.annualRows);
      let tier='none',samples=[];
      if(exact.valid&&exact.count>0&&exact.recommended>0){tier='own';samples=exact.rows.filter(r=>!r.error).map(r=>({label:r.year+'년',title:'',base:r.base_amount*(r.vat_mode==='excluded'?1.1:1),win:r.winning_amount,a:r.assessment,date:r.year})).sort((x,y)=>y.date-x.date);}
      else{samples=pastResults(target,all,true);if(samples.length)tier='agency';else{samples=pastResults(target,all,false);if(samples.length)tier='all';}}
      const range=A.number(target.range_percent),hasRange=range!==null&&range>0&&range<100,n=samples.length,sorted=samples.map(x=>x.a).sort((x,y)=>x-y);
      const quant=q=>{const pos=(n-1)*q,lo=Math.floor(pos),hi=Math.ceil(pos);return sorted[lo]+(sorted[hi]-sorted[lo])*(pos-lo);};
      let mid=n?sorted.reduce((t,v)=>t+v,0)/n:100,low,high;
      if(n>=5){low=quant(.25);high=quant(.75);}else if(n>=2){low=sorted[0];high=sorted[n-1];}else{const d=hasRange?range*.145:.3;low=mid-d;high=mid+d;}
      const clamp=v=>hasRange?Math.max(100-range,Math.min(100+range,v)):v;mid=clamp(mid);low=Math.min(clamp(low),mid);high=Math.max(clamp(high),mid);
      const amount=a=>Math.ceil(base*a/100*rate/100-1e-7);
      const options=[{key:'low',name:'낮게',a:low,amount:amount(low)},{key:'mid',name:'추천',a:mid,amount:tier==='own'?exact.recommended:amount(mid)},{key:'high',name:'높게',a:high,amount:amount(high)}];
      return {valid:true,tier,basis:BASIS[tier],samples,count:n,base,rate,range:hasRange?range:null,options,recommended:options[1].amount,
        floorLow:hasRange?amount(100-range):null,floorHigh:hasRange?amount(100+range):null};
    }catch(_){return {valid:false,message:''};}
  }
  function recommend(x,all){const r=suggest(x,all);return r.valid?r.recommended:null;}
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
    const w=when(x.deadline),st=stage(x),base=num(x.base_amount),sg=suggest(x,all),rec=sg.valid?sg.recommended:null,ours=num(x.our_bid_amount),no=noticeNo(x),n=files(x);
    const cell=(label,value,cls)=>'<div class="'+(cls||'')+'"><span>'+label+'</span><strong>'+value+'</strong></div>';
    const nums=base
      ?cell('기초금액',won(base))+(rec?cell('추천 투찰금액',won(rec),sg.tier==='none'?'':'rec'):cell('추천 투찰금액','계산할 수 없음','none'))+(ours?cell('우리 투찰금액',won(ours)):cell('우리 투찰금액','입력 안 됨','none'))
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
        const w=when(x.deadline),st=stage(x),sg=suggest(x,all),rec=sg.valid?sg.recommended:null,n=files(x);
        return '<tr data-bid="'+esc(x.id)+'"><td data-bid-edit><span class="dfx-chip '+st.key+'">'+st.label+'</span></td>'+
          '<td data-bid-edit class="dfx-when '+(w.past||w.none?'past':w.soon?'soon':'')+'"><b>'+esc(w.dday)+'</b><span>'+esc(w.none?'':w.short)+'</span></td>'+
          '<td data-bid-edit class="dfx-name"><button type="button" class="dfx-title" data-bid-edit>'+esc(x.title||'입찰명 없음')+'</button><span>'+esc([x.agency||'발주기관 미입력',n?'첨부 '+n+'개':''].filter(Boolean).join(' · '))+'</span></td>'+
          '<td data-bid-edit class="r" data-label="기초금액">'+amount(x.base_amount,w.past?'—':'발표 전')+'</td>'+
          '<td data-bid-edit class="r'+(rec&&sg.tier!=='none'?' rec':'')+'" data-label="추천 투찰금액"'+(rec?' title="'+esc(sg.basis||'지난 결과 없음 · 사정률 100% 기준')+'"':'')+'>'+(rec?won(rec):'<span class="dfx-mute">—</span>')+'</td>'+
          '<td data-bid-edit class="r" data-label="우리 투찰금액">'+amount(x.our_bid_amount)+'</td><td data-bid-edit class="r" data-label="낙찰금액">'+amount(x.winning_amount)+'</td>'+
          '<td class="dfx-act"><button type="button" data-bid-delete aria-label="'+esc(x.title||'입찰')+' 삭제">삭제</button></td></tr>';
      }).join('')||'<tr><td colspan="8" class="dfx-empty">조회 조건에 맞는 입찰이 없습니다.</td></tr>')+'</tbody></table></div>';
  }

  /* 상세 창: 기존 입력칸을 그대로 두고 자리만 다시 잡는다. */
  function modal(m){
    const box=m?.querySelector('.df-bid-modal'),form=m?.querySelector('.df-bid-form');
    if(!box||!form||form.querySelector(':scope > .dfx-hero'))return;
    const $=id=>m.querySelector('#'+id);if(!$('bidTitle')||!$('bidStatus')||!$('bidDeadline'))return;
    box.classList.add('dfx','dfx2');
    const hero=document.createElement('div');hero.className='dfx-hero';
    hero.innerHTML='<div class="dfx-hero-top"><div class="dfx-hero-title"></div><span class="dfx-chip" data-dfx-chip></span></div><p class="dfx-hero-sub" data-dfx-sub></p><div class="dfx-flow" data-dfx-flow></div>';
    const title=$('bidTitle').closest('label');
    if(title){title.classList.add('dfx-title-field');$('bidTitle').placeholder='입찰명을 적어 주세요';$('bidTitle').setAttribute('aria-label','입찰명');hero.querySelector('.dfx-hero-title').append(title);}
    /* v120.71 배치: 단계 아래에 [투찰금액 추천 | 나라장터 지난 결과], 그 아래에 작게 줄인 입력칸 */
    const urlInput=$('bidShortcutUrl'),urlLabel=urlInput?.closest('label');
    const top=document.createElement('div'),main=document.createElement('div'),fields=document.createElement('div'),extra=document.createElement('div');
    top.className='dfx-top';main.className='dfx-main';fields.className='dfx-fields';extra.className='dfx-extra';
    top.innerHTML='<section class="dfx-panel dfx-panel-rec" aria-label="투찰금액 추천"><h3 class="dfx-side-title">투찰금액 추천</h3><div class="dfx-rec" data-dfx-rec aria-live="polite"></div></section>'+
      '<section class="dfx-panel dfx-fetch" data-dfx-fetch aria-label="나라장터 지난 결과"><div class="dfx-fetch-head"><h3 class="dfx-side-title">나라장터 지난 결과</h3><button type="button" data-dfx-fetch-run>가져오기</button></div><div class="dfx-fetch-body" data-dfx-fetch-body aria-live="polite"><p class="dfx-fetch-hint">같은 발주기관의 지난 3년 개찰 결과를 나라장터에서 찾아 옵니다.</p></div></section>';
    form.querySelectorAll(':scope > fieldset').forEach(f=>(f.matches('[data-bid-field-group]')?fields:extra).append(f));
    ['.df-bid-annual','.df-bid-group','.df-bid-overview'].forEach(sel=>{const node=form.querySelector(':scope > '+sel);if(node)extra.append(node);});
    if(urlLabel){const more=document.createElement('details');more.className='dfx-more';more.innerHTML='<summary>바로가기 주소 <span>공고 열기 버튼에 쓰는 주소</span></summary>';urlLabel.classList.add('dfx-url-field');more.append(urlLabel);extra.append(more);}
    main.append(fields,extra);
    const annual=extra.querySelector('.df-bid-annual'),head=annual?.querySelector('summary');
    if(head?.firstChild?.nodeType===3)head.firstChild.textContent='지난 결과 직접 넣기 ';
    /* 창 맨 위 오른쪽: 공고 열기 */
    const bar=box.querySelector('.company-modal-head'),close=bar?.querySelector('.company-modal-close');
    let openLink=null;
    if(bar&&close&&!bar.querySelector('.dfx-open')){openLink=document.createElement('a');openLink.className='dfx-open';openLink.target='_blank';openLink.rel='noopener noreferrer';openLink.textContent='공고 열기';openLink.hidden=true;close.before(openLink);}
    const rec=top.querySelector('[data-dfx-rec]');
    let basisOpen=false;
    const drawRec=()=>{
      const target=window.DFBidAnalysis?.current?.(m);if(!target){rec.innerHTML='';return null;}
      const r=suggest(target,last.bids),locked=$('bidOurs')?.disabled!==false,ours=num($('bidOurs')?.value);
      const was=rec.querySelector('.dfx-basis-box');if(was)basisOpen=was.open;
      if(!r.valid){rec.innerHTML='<p class="dfx-rec-wait">'+esc(r.message||'기초금액과 낙찰하한율을 넣으면 바로 계산합니다.')+'</p>';return r;}
      const pct=a=>a.toFixed(2)+'%',pos=a=>r.range?Math.max(0,Math.min(100,(a-(100-r.range))/(2*r.range)*100)):50;
      const why={low:'예정가격이 기초금액의 '+pct(r.options[0].a)+'보다 높게 나오면 탈락',
        mid:r.count?'지난 결과 '+r.count+'건의 평균 사정률':'예정가격이 기초금액과 같다고 본 금액',
        high:'안전하지만 더 낮게 쓴 업체에 밀릴 수 있음'};
      const oursA=ours>0?ours/(r.base*r.rate/100)*100:null;
      rec.innerHTML='<p class="dfx-rec-basis">'+(r.count?esc(r.basis)+' <b>'+r.count+'건</b>으로 계산':'지난 결과가 없어 <b>사정률 100%</b>로 계산')+' · 참고용이며 낙찰을 보장하지 않습니다.</p>'+
        '<div class="dfx-opts">'+r.options.map(o=>'<div class="dfx-opt '+o.key+'"><div class="dfx-opt-top"><span>'+o.name+'<em>사정률 '+pct(o.a)+'</em></span><button type="button" data-dfx-apply="'+o.amount+'"'+(locked?' disabled':'')+' aria-label="'+o.name+' 금액을 우리 투찰금액에 넣기">넣기</button></div><strong>'+won(o.amount)+'</strong><p>'+why[o.key]+'</p></div>').join('')+'</div>'+
        (r.range?'<div class="dfx-range"><span>'+won(r.floorLow)+'<small>예정가격 '+(100-r.range)+'%</small></span><div class="dfx-range-bar"><i style="left:'+pos(r.options[0].a)+'%;width:'+Math.max(1.5,pos(r.options[2].a)-pos(r.options[0].a))+'%"></i><b style="left:'+pos(r.options[1].a)+'%"></b>'+(oursA!==null?'<u style="left:'+pos(oursA)+'%" title="우리 투찰금액"></u>':'')+'</div><span>'+won(r.floorHigh)+'<small>예정가격 '+(100+r.range)+'%</small></span></div>':'')+
        (oursA!==null?'<p class="dfx-ours">우리 투찰금액 <b>'+won(ours)+'</b> · 예정가격이 기초금액의 <b>'+pct(oursA)+'</b> 이하로 나오면 하한가를 넘깁니다.</p>':'')+
        (r.count?'<details class="dfx-basis-box"'+(basisOpen?' open':'')+'><summary>계산에 쓴 지난 결과 보기 <span>'+r.count+'건</span></summary><table class="dfx-basis"><thead><tr><th>구분</th><th>기초금액</th><th>낙찰금액</th><th>사정률</th></tr></thead><tbody>'+r.samples.slice(0,12).map(x=>'<tr><td title="'+esc(x.title)+'">'+esc(x.label)+'</td><td>'+Math.round(x.base).toLocaleString('ko-KR')+'</td><td>'+Math.round(x.win).toLocaleString('ko-KR')+'</td><td>'+pct(x.a)+'</td></tr>').join('')+'</tbody></table>'+(r.count>12?'<p class="dfx-basis-more">외 '+(r.count-12)+'건</p>':'')+'</details>':'');
      return r;
    };
    rec.addEventListener('click',e=>{const b=e.target.closest('[data-dfx-apply]'),own=$('bidOurs');if(!b||b.disabled||!own||own.disabled)return;const v=Number(b.dataset.dfxApply);if(!(v>0))return;own.value=own.type==='number'?String(v):v.toLocaleString('ko-KR');own.dispatchEvent(new Event('input',{bubbles:true}));});
    form.prepend(hero,top,main);
    history(m,top.querySelector('[data-dfx-fetch]'),annual);
    drawRec();
    const chip=hero.querySelector('[data-dfx-chip]'),sub=hero.querySelector('[data-dfx-sub]'),line=hero.querySelector('[data-dfx-flow]');
    const sync=()=>{
      const cur={status:$('bidStatus').value,deadline:window.DFBidModel.isoKst($('bidDeadline').value)},st=stage(cur),w=when(cur.deadline);
      chip.className='dfx-chip '+st.key;chip.textContent=st.label;
      sub.innerHTML=esc($('bidAgency')?.value.trim()||'발주기관 미입력')+' · 마감 '+esc(w.long)+(w.none?'':' · <b class="'+(w.past?'past':'')+'">'+esc(w.dday)+'</b>')+(st.todo?'<em class="dfx-todo">'+st.todo+'</em>':'');
      line.innerHTML=flow(st,5);drawRec();
      if(openLink){const url=window.DFBidAnalysisModel?.safeUrl(urlInput?.value||'')||'';openLink.hidden=!url;if(url)openLink.href=url;else openLink.removeAttribute('href');}
    };
    form.addEventListener('input',sync);form.addEventListener('change',sync);sync();
  }

  /* 나라장터 지난 개찰결과 가져오기 (v120.70). 서버 프로그램 bid-history 를 부른다. 읽기만 하고, 고른 결과만 '지난 결과'에 넣는다. */
  function history(m,box,annual){
    if(!box)return;
    const $=id=>m.querySelector('#'+id),run=box.querySelector('[data-dfx-fetch-run]'),body=box.querySelector('[data-dfx-fetch-body]');
    let rows=[],detail='',busy=false;
    const n=v=>v>0?Math.round(v).toLocaleString('ko-KR'):'—';
    const locked=()=>$('bidOurs')?.disabled!==false;
    const tail=()=>detail?'<button type="button" class="dfx-fetch-copy" data-dfx-fetch-copy>자세한 내용 복사</button>':'';
    const again=word=>'<div class="dfx-fetch-again"><input type="text" data-dfx-fetch-word maxlength="60" placeholder="검색어를 바꿔 다시 찾기 (예: 자가측정)" value="'+esc(word||'')+'" aria-label="검색어"><button type="button" data-dfx-fetch-retry>찾기</button></div>';
    const say=(text,cls)=>'<p class="dfx-fetch-msg '+(cls||'')+'">'+esc(text)+'</p>';
    function list(word){
      body.innerHTML='<ul class="dfx-fetch-list">'+rows.map((r,i)=>{
        const usable=r.base_amount>0&&r.winning_amount>0&&r.year>0,actual=r.base_amount>0&&r.estimated_price>0?(r.estimated_price/r.base_amount*100).toFixed(2)+'%':'';
        return '<li><label><input type="checkbox" data-dfx-fetch-pick="'+i+'"'+(usable?' checked':' disabled')+'><span><b>'+esc(r.year||'')+'년</b> '+esc(r.title||'')+'<small>'+esc(r.agency||'')+(r.participants?' · '+r.participants+'곳 참가':'')+'</small>'+
          '<em>기초 '+n(r.base_amount)+' · 낙찰 '+n(r.winning_amount)+(r.lower_rate?' · 하한율 '+r.lower_rate+'%':'')+'</em>'+
          (r.estimated_price>0?'<small>예정가격 '+n(r.estimated_price)+(r.estimated_calc?'(계산값)':'')+(actual?' · 실제 사정률 '+actual:'')+'</small>':'')+
          (usable?'':'<small class="warn">기초금액을 찾지 못해 넣을 수 없습니다. 아래에 직접 넣어 주세요.</small>')+'</span></label></li>';
      }).join('')+'</ul><div class="dfx-fetch-foot"><button type="button" class="dfx-fetch-apply" data-dfx-fetch-apply'+(locked()||!rows.some(r=>r.base_amount>0&&r.winning_amount>0)?' disabled':'')+'>고른 결과 넣기</button>'+tail()+'</div>'+again(word);
    }
    async function load(word){
      if(busy)return;const target=window.DFBidAnalysis?.current?.(m),A=window.DFBidAnalysisModel;
      const client=typeof dfSupabase!=='undefined'?dfSupabase:null;
      if(!target||!A||!client?.functions){body.innerHTML=say('온라인에 연결된 뒤 다시 눌러 주세요.','warn');return;}
      if(!String(target.title||'').trim()&&!word){body.innerHTML=say('입찰명을 먼저 적어 주세요.','warn');return;}
      busy=true;run.disabled=true;detail='';body.innerHTML=say('나라장터에서 찾는 중입니다. 길면 1분쯤 걸립니다.');
      try{
        const r=await client.functions.invoke('bid-history',{body:{title:target.title,agency:target.agency,deadline:window.DFBidModel.isoKst(target.deadline)||'',notice_no:A.noticeNo(target.notice_no||''),years:3,keyword:word||''}});
        if(r.error){
          let status='';try{status=r.error.context?.status||'';}catch(_){}
          detail=JSON.stringify({step:'invoke',name:r.error.name,message:r.error.message,status},null,1);
          body.innerHTML=say(status===404?'서버 프로그램(bid-history)을 찾지 못했습니다. Supabase에 배포되어 있는지 확인해 주세요.':'서버 프로그램에 연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요.','warn')+'<div class="dfx-fetch-foot">'+tail()+'</div>';return;
        }
        const data=r.data&&typeof r.data==='object'?r.data:{};
        detail=JSON.stringify({ok:data.ok,code:data.code,message:data.message,searched:data.searched,rows:(data.rows||[]).length,debug:data.debug},null,1);
        if(!data.ok){body.innerHTML=say(data.message||'지난 결과를 가져오지 못했습니다.','warn')+'<div class="dfx-fetch-foot">'+tail()+'</div>'+again(word);return;}
        rows=Array.isArray(data.rows)?data.rows:[];
        if(!rows.length){body.innerHTML=say('같은 발주기관의 지난 결과를 찾지 못했습니다. 입찰명이 해마다 다르면 검색어를 바꿔 보세요.')+'<div class="dfx-fetch-foot">'+tail()+'</div>'+again(word);return;}
        list(word);
      }catch(error){detail=JSON.stringify({step:'client',message:String(error?.message||error)},null,1);body.innerHTML=say('가져오는 중에 문제가 생겼습니다. 잠시 뒤 다시 눌러 주세요.','warn')+'<div class="dfx-fetch-foot">'+tail()+'</div>';}
      finally{busy=false;run.disabled=false;}
    }
    box.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-dfx-fetch-word]')){e.preventDefault();e.stopPropagation();load(e.target.value.trim());}});
    box.addEventListener('click',async e=>{
      if(e.target.closest('[data-dfx-fetch-run]')){load('');return;}
      if(e.target.closest('[data-dfx-fetch-retry]')){load(box.querySelector('[data-dfx-fetch-word]')?.value.trim()||'');return;}
      if(e.target.closest('[data-dfx-fetch-copy]')){
        const b=e.target.closest('[data-dfx-fetch-copy]');
        try{await navigator.clipboard.writeText(detail);b.textContent='복사했습니다';}
        catch(_){const t=document.createElement('textarea');t.className='dfx-fetch-raw';t.readOnly=true;t.value=detail;b.replaceWith(t);t.select();}
        return;
      }
      if(e.target.closest('[data-dfx-fetch-apply]')){
        if(locked())return;
        const picked=[...box.querySelectorAll('[data-dfx-fetch-pick]:checked')].map(c=>rows[Number(c.dataset.dfxFetchPick)]).filter(Boolean);
        if(!picked.length){box.querySelector('.dfx-fetch-foot')?.insertAdjacentHTML('beforebegin',say('넣을 결과를 하나 이상 골라 주세요.','warn'));return;}
        const count=window.DFBidAnalysis?.importAnnual?.(m,picked)||0;
        if(count){if(annual)annual.open=true;body.innerHTML=say('지난 결과 '+count+'건을 넣었습니다. 추천 금액을 다시 계산했습니다. [저장]을 눌러야 남습니다.','ok');}
        else body.innerHTML=say('넣지 못했습니다. 아래 "지난 결과 직접 넣기"에 직접 적어 주세요.','warn');
      }
    });
  }

  document.addEventListener('click',e=>{
    const seg=e.target.closest('#dfBidSeg [data-bid-seg]');
    if(seg){const select=document.getElementById('dfBidState');if(select){select.value=seg.dataset.bidSeg;select.dispatchEvent(new Event('change',{bubbles:true}));}return;}
    const open=e.target.closest('#dfBidDue [data-dfx-bid]');
    if(open){const x=last.bids.find(b=>String(b.id)===open.dataset.dfxBid);if(x)window.dfBidOpen?.(x);}
  });
  window.DFBidBoard={render,modal,stage,when,recommend,suggest};
})();
