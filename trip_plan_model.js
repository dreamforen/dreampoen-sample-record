/* 출장일정표 (v120.75) — 계산·변환만 맡는 부분. 화면과 저장은 trip_plan.js 가 한다.
   한 달 자료 모양: {v:1, staff:[이름…], cells:{"14:0":{t:"글",c:"#92D050"}, "18:m":{t:"비고"}}, labels:{"25":"25(성탄절)"}, notes, cycle, team}
   칸 이름은 "일:열" 이고, 열은 담당자 순번(0부터) 또는 비고("m") 이다. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.DFTripPlanModel=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const COLORS=Object.freeze({measure:'#92D050',sales:'#8FAADC',pending:'#FFFF00'});
  const PALETTE=Object.freeze([{key:'measure',name:'측정 출장',color:COLORS.measure},{key:'sales',name:'영업 출장',color:COLORS.sales},{key:'pending',name:'미정',color:COLORS.pending}]);
  const DAY_NAMES=Object.freeze(['월','화','수','목','금']);
  const DEFAULT_STAFF=Object.freeze(['담당자 1','담당자 2','담당자 3','담당자 4']);
  /* 2027년 평일 공휴일 (우주항공청 2027년 월력요항 기준). 날짜 칸에 미리 적어 두기만 하고, 화면에서 고칠 수 있다. */
  const HOLIDAYS=Object.freeze({2027:Object.freeze({'1-1':'신정','2-8':'설날 연휴','2-9':'대체공휴일','3-1':'삼일절','5-3':'대체공휴일','5-5':'어린이날','5-13':'부처님오신날','7-19':'대체공휴일','8-16':'대체공휴일','9-14':'추석 연휴','9-15':'추석','9-16':'추석 연휴','10-4':'대체공휴일','10-11':'대체공휴일','12-27':'대체공휴일'})});
  const text=v=>String(v??'').replace(/\r\n?/g,'\n');
  const clean=v=>text(v).trim();
  const isYear=y=>Number.isInteger(y)&&y>=2000&&y<=2100,isMonth=m=>Number.isInteger(m)&&m>=1&&m<=12;
  const lastDay=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
  const weekday=(y,m,d)=>new Date(Date.UTC(y,m-1,d)).getUTCDay();
  const key=(day,col)=>day+':'+col;
  const normColor=v=>{const m=/^#?([0-9a-f]{6})$/i.exec(clean(v).replace(/^#?ff([0-9a-f]{6})$/i,'$1'));if(!m)return '';const hex='#'+m[1].toUpperCase();return hex==='#FFFFFF'?'':hex;};

  /* 그 달의 월~금 칸. 그 달에 없는 날은 null. */
  function weeks(year,month){
    if(!isYear(year)||!isMonth(month))return [];
    const out=[];let row=null;
    for(let d=1,end=lastDay(year,month);d<=end;d++){
      const w=weekday(year,month,d);if(w===0||w===6)continue;
      if(!row||w===1){row=[null,null,null,null,null];out.push(row);}
      row[w-1]=d;
    }
    return out;
  }
  function normalize(raw){
    const src=raw&&typeof raw==='object'?raw:{};
    const staff=(Array.isArray(src.staff)?src.staff:[]).map(clean).filter(Boolean).slice(0,12);
    const data={v:1,staff:staff.length?staff:[...DEFAULT_STAFF],cells:{},labels:{},notes:text(src.notes),cycle:text(src.cycle),team:text(src.team)};
    for(const [k,v] of Object.entries(src.cells&&typeof src.cells==='object'?src.cells:{})){
      if(!/^([1-9]|[12]\d|3[01]):(\d{1,2}|m)$/.test(k)||!v||typeof v!=='object')continue;
      const t=text(v.t).slice(0,2000),c=normColor(v.c);
      if(t||c)data.cells[k]=c?{t,c}:{t};
    }
    for(const [k,v] of Object.entries(src.labels&&typeof src.labels==='object'?src.labels:{}))if(/^([1-9]|[12]\d|3[01])$/.test(k)&&clean(v))data.labels[k]=clean(v).slice(0,60);
    return data;
  }
  function blank(year,month,staff){
    const data=normalize({staff}),holidays=HOLIDAYS[year]||{};
    for(const [md,name] of Object.entries(holidays)){const [m,d]=md.split('-').map(Number);if(m===month)data.labels[String(d)]=d+'('+name+')';}
    return data;
  }
  const isEmpty=data=>!data||(!Object.keys(data.cells||{}).length&&!clean(data.notes)&&!clean(data.cycle)&&!clean(data.team));
  const label=(data,day)=>day?clean(data?.labels?.[String(day)])||String(day):'';
  /* 휴일이면 그 이름, 아니면 ''. 날짜 칸에 글을 적은 날(예: 25(성탄절))과 공휴일 표에 있는 날을 휴일로 본다. */
  function holiday(data,year,month,day){
    if(!day)return '';
    const lab=clean(data?.labels?.[String(day)]);if(lab&&lab!==String(day))return lab;
    const name=(HOLIDAYS[year]||{})[month+'-'+day];return name?day+'('+name+')':'';
  }
  /* 달 넘기기: 12월 다음은 이듬해 1월. 범위를 벗어나면 null. */
  function shiftMonth(year,month,delta){
    if(!isYear(year)||!isMonth(month)||!Number.isInteger(delta))return null;
    const i=year*12+(month-1)+delta,y=Math.floor(i/12),m=i%12+1;return isYear(y)?{year:y,month:m}:null;
  }
  /* 화면의 가로 칸 순번(0…) → 요일·열 */
  function column(index,staffCount){const block=staffCount+1,d=Math.floor(index/block),c=index%block;return {day:d,col:c===staffCount?'m':c,memo:c===staffCount};}
  const columnCount=staffCount=>(staffCount+1)*5;

  /* ── 복사·붙여넣기 (엑셀과 같은 탭 구분 글) ── */
  function toTsv(rows){return rows.map(row=>row.map(v=>{const s=text(v);return /[\t\n"]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join('\t')).join('\r\n');}
  function fromTsv(raw){
    const s=text(raw),rows=[];let row=[],cell='',quoted=false,i=0,started=false;
    const push=()=>{row.push(cell);cell='';started=false;};
    for(;i<s.length;i++){
      const ch=s[i];
      if(quoted){if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;continue;}
      if(ch==='"'&&!started&&cell===''){quoted=true;started=true;continue;}
      if(ch==='\t'){push();continue;}
      if(ch==='\n'){push();rows.push(row);row=[];continue;}
      cell+=ch;started=true;
    }
    if(cell!==''||row.length){push();rows.push(row);}
    while(rows.length>1&&rows[rows.length-1].every(v=>v===''))rows.pop();
    return rows;
  }

  /* ── 엑셀 파일 읽기 (SheetJS 로 연 통합문서) ── */
  function tint(hex,t){const n=parseInt(hex,16),ch=[n>>16&255,n>>8&255,n&255].map(v=>Math.round(t<0?v*(1+t):v+(255-v)*t));return ch.map(v=>Math.max(0,Math.min(255,v)).toString(16).padStart(2,'0')).join('');}
  function fillColor(cell,wb){
    const s=cell&&cell.s;if(!s||s.patternType!=='solid'||!s.fgColor)return '';
    let rgb=s.fgColor.rgb;
    if(!rgb&&Number.isInteger(s.fgColor.theme)){const base=wb?.Themes?.themeElements?.clrScheme?.[s.fgColor.theme]?.rgb;if(base)rgb=s.fgColor.tint?tint(base,s.fgColor.tint):base;}
    return normColor(rgb||'');
  }
  function parseSheet(ws,wb,XLSX,year,month){
    const range=XLSX.utils.decode_range(ws['!ref']||'A1'),at=(r,c)=>ws[XLSX.utils.encode_cell({r,c})],val=(r,c)=>{const x=at(r,c);return x?clean(x.w!==undefined&&x.t!=='s'?x.w:x.v):'';};
    const nameRows=[];
    for(let r=range.s.r;r<=range.e.r;r++){let memo=0,first=-1;for(let c=range.s.c;c<=Math.min(range.e.c,80);c++)if(val(r,c)==='비고'){memo++;if(first<0)first=c;}if(memo>=2&&first>0)nameRows.push({r,first});}
    if(!nameRows.length)return {ok:false,reason:'담당자 이름 줄(…, 비고)을 찾지 못했습니다.'};
    const staffCount=nameRows[0].first,block=staffCount+1,staff=[];
    for(let c=0;c<staffCount;c++)staff.push(val(nameRows[0].r,c)||'담당자 '+(c+1));
    const data=normalize({staff}),end=lastDay(year,month);let days=0,mismatch=0;
    for(const row of nameRows){
      for(let d=0;d<5;d++){
        const raw=val(row.r-1,d*block),m=/^(\d{1,2})/.exec(raw);if(!m)continue;
        const day=Number(m[1]);if(day<1||day>end)continue;
        days++;if(weekday(year,month,day)!==d+1){mismatch++;continue;}
        if(raw!==String(day))data.labels[String(day)]=raw.slice(0,60);
        for(let c=0;c<=staffCount;c++){
          const cell=at(row.r+1,d*block+c),t=cell?text(cell.v).trim():'',color=fillColor(cell,wb);
          if(t||color){const k=key(day,c===staffCount?'m':c);data.cells[k]=color?{t,c:color}:{t};}
        }
      }
    }
    if(!days)return {ok:false,reason:'날짜 줄을 찾지 못했습니다.'};
    if(mismatch>days/2)return {ok:false,reason:year+'년 달력과 요일이 맞지 않습니다. 연도를 확인해주세요.',mismatch:true};
    // 표 아래쪽: 비고(A열) · 측정주기(H·I열) · 측정팀
    const bottom=nameRows[nameRows.length-1].r+2,notes=[],cycle=[];let team='';
    for(let r=bottom;r<=range.e.r;r++){
      const a=at(r,0)?text(at(r,0).v).trim():'';if(a)notes.push(a);
      let labelCol=-1;for(let c=1;c<=Math.min(range.e.c,12);c++){const v=val(r,c);if(v==='측정팀'){labelCol=c;break;}}
      const rest=[];for(let c=1;c<=Math.min(range.e.c,30);c++){const v=val(r,c);if(v&&v!=='측정주기'&&v!=='측정팀')rest.push(v);}
      if(labelCol>=0){team=rest.join(' ');continue;}
      if(!rest.length)continue;
      const head=/^(월|분기|반기|년|연|주)\s*\d*\s*회|수시/.test(rest[0]);
      if(head||!cycle.length)cycle.push(rest.join(' : '));else cycle[cycle.length-1]+=' '+rest.join(' ');
    }
    data.notes=notes.join('\n');data.cycle=cycle.join('\n');data.team=team;
    return {ok:true,data,days,mismatch,filled:Object.keys(data.cells).length};
  }
  function parseWorkbook(wb,XLSX,year){
    const hidden=new Set((wb.Workbook?.Sheets||[]).filter(s=>s.Hidden).map(s=>s.name)),months={},skipped=[];
    for(const name of wb.SheetNames){
      const m=/^\s*(\d{1,2})\s*월\s*$/.exec(name);if(!m)continue;
      const month=Number(m[1]);if(!isMonth(month)||hidden.has(name)||months[month])continue;
      const result=parseSheet(wb.Sheets[name],wb,XLSX,year,month);
      if(result.ok)months[month]={...result,sheet:name};else skipped.push({sheet:name,month,reason:result.reason,mismatch:!!result.mismatch});
    }
    return {months,skipped};
  }
  /* 요일이 맞는 연도를 찾아 준다(파일에 연도가 적혀 있지 않기 때문). */
  function guessYear(wb,XLSX,candidates){
    let best=null;
    for(const year of candidates){const r=parseWorkbook(wb,XLSX,year),n=Object.keys(r.months).length;if(!best||n>best.count)best={year,count:n};}
    return best&&best.count?best.year:null;
  }

  /* 같은 달을 다른 사람이 먼저 저장했을 때: 최신 자료 위에 내가 고친 칸만 다시 얹는다. */
  function merge(latest,mine,dirty){
    const out=normalize(latest),own=normalize(mine);
    for(const k of dirty||[]){
      if(k.startsWith('cell:')){const id=k.slice(5);if(own.cells[id])out.cells[id]=own.cells[id];else delete out.cells[id];}
      else if(k.startsWith('label:')){const id=k.slice(6);if(own.labels[id])out.labels[id]=own.labels[id];else delete out.labels[id];}
      else if(k==='staff')out.staff=own.staff;
      else if(k==='notes'||k==='cycle'||k==='team')out[k]=own[k];
    }
    return out;
  }
  return Object.freeze({COLORS,PALETTE,DAY_NAMES,DEFAULT_STAFF,HOLIDAYS,weeks,normalize,blank,isEmpty,label,holiday,shiftMonth,key,column,columnCount,normColor,toTsv,fromTsv,fillColor,parseSheet,parseWorkbook,guessYear,merge,lastDay,weekday});
});
