/* Report analysis dates are compared as calendar dates, never local/UTC instants. */
(function(root){
  'use strict';
  function text(value){return String(value==null?'':value).trim();}
  function calendarDate(year,month,day){
    year=Number(year);month=Number(month);day=Number(day);
    if(!Number.isInteger(year)||year<1||year>9999||!Number.isInteger(month)||month<1||month>12||!Number.isInteger(day)||day<1)return '';
    var leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
    if(day>days[month-1])return '';
    return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  }
  function cleanDate(value){
    var match=text(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match?calendarDate(match[1],match[2],match[3]):'';
  }
  function shortYear(value,reference){
    var year=(reference?Math.floor(Number(reference.slice(0,4))/100):20)*100+Number(value);
    if(reference){var basis=Number(reference.slice(0,4));if(year-basis>50)year-=100;else if(basis-year>49)year+=100;}
    return year;
  }
  function parseAnalysisStart(value,options){
    options=options||{};
    var raw=text(value),base={state:'empty',date:'',yearInferred:false,precision:'',reason:''};
    if(!raw)return base;
    var input=raw.normalize('NFKC').replace(/^분석\s*기간\s*[:：]?\s*/,''),reference=cleanDate(options.receiptDate)||cleanDate(options.measurementDate),match,year,month,day,precision,consumed;
    // The first date must be at the beginning; unrelated numbers in notes are
    // never searched for or silently interpreted as an analysis date.
    match=input.match(/^(\d{4}|\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if(match){month=Number(match[2]);day=Number(match[3]);}
    else{match=input.match(/^(\d{4}|\d{2})\s*([-./])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?!\d)\s*\.?/);if(match){month=Number(match[3]);day=Number(match[4]);}}
    if(match){
      year=match[1].length===4?Number(match[1]):shortYear(match[1],reference);precision=match[1].length===4?'full':'short-year';consumed=match[0].length;
    }else{
      match=input.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/);
      if(match){year=Number(match[1]);month=Number(match[2]);day=Number(match[3]);precision='full';consumed=match[0].length;}
      else{
        match=input.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
        if(!match)match=input.match(/^(\d{1,2})\s*[./-]\s*(\d{1,2})(?!\d)\s*\.?/);
        if(match){
          month=Number(match[1]);day=Number(match[2]);precision='month-day';consumed=match[0].length;
          if(!reference)return {state:'ambiguous',date:'',yearInferred:true,precision:precision,reason:'분석 시작일의 연도를 확인할 수 없습니다. 연도를 포함해 입력해주세요.'};
          year=Number(reference.slice(0,4));
          var referenceMonth=Number(reference.slice(5,7));
          if((referenceMonth>=11&&month<=2)||(referenceMonth<=2&&month>=11))return {state:'ambiguous',date:'',yearInferred:true,precision:precision,reason:'연말·연초의 분석 시작일은 연도를 포함해 입력해주세요.'};
        }
      }
    }
    if(!precision)return {state:'invalid',date:'',yearInferred:false,precision:'',reason:'분석 시작일을 YYYY-MM-DD 형식처럼 연도를 포함해 입력해주세요.'};
    var date=calendarDate(year,month,day);
    if(!date)return {state:'invalid',date:'',yearInferred:precision!=='full',precision:precision,reason:'분석 시작일에 실제 존재하는 날짜를 입력해주세요.'};
    var suffix=input.slice(consumed).trim();
    // End dates are not validated here. This guard concerns only whether the
    // analysis starts before reception; an unfinished range can remain a draft.
    if(suffix&&!/^(?:[~∼～〜–—-]|부터|to(?:\s|$))/i.test(suffix))return {state:'invalid',date:'',yearInferred:precision!=='full',precision:precision,reason:'분석 시작일과 기간 구분을 확인해주세요. 예: 2026-11-29 ~ 2026-12-01'};
    return {state:'valid',date:date,yearInferred:precision!=='full',precision:precision,reason:''};
  }
  function validate(form,receiptDate){
    form=form||{};
    var receipt=cleanDate(receiptDate),parsed=parseAnalysisStart(form.analysis_period,{receiptDate:receipt,measurementDate:form.sampling&&form.sampling.date}),result={state:'valid',issues:[],start:parsed.date,receiptDate:receipt,message:'',parsed:parsed};
    if(!receipt){result.state='unavailable';result.message='시료 접수일을 확인할 수 없어 분석기간을 비교하지 못했습니다.';return result;}
    if(parsed.state==='empty'){result.state='empty';return result;}
    if(parsed.state!=='valid'){
      result.state=parsed.state;result.message=parsed.reason;result.issues=[{code:parsed.state==='ambiguous'?'analysis_date_ambiguous':'analysis_date_invalid',message:result.message}];return result;
    }
    if(Number(parsed.date.replace(/-/g,''))<Number(receipt.replace(/-/g,''))){
      result.state='before_receipt';result.message='분석 시작일('+parsed.date+')이 시료 접수일('+receipt+')보다 빠릅니다. 분석기간을 확인해주세요.';result.issues=[{code:'analysis_before_receipt',message:result.message}];
    }
    return result;
  }
  var api=Object.freeze({version:'455',cleanDate:cleanDate,parseAnalysisStart:parseAnalysisStart,validate:validate});
  root.DF_REPORT_DATE_GUARD=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
