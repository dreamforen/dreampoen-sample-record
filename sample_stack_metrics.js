/* The sampling screen and report calculate from the same saved inputs. */
(function(global){
  'use strict';
  const finite=value=>{const n=parseFloat(value);return Number.isFinite(n)?n:null;};
  const zero=value=>finite(value)??0;
  const numbers=values=>Array.isArray(values)?values.map(finite).filter(Number.isFinite):[];
  const average=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
  function absorption(fields){
    const flow=zero(fields.absFlow),pm=zero(fields.absPm),tmIn=zero(fields.absTmIn),tmOut=zero(fields.absTmOut),vm=zero(fields.absVolume);
    const before=zero(fields.absWeightBefore),after=zero(fields.absWeightAfter),ma=(after||before)?after-before:0;
    const thetaM=average([tmIn,tmOut].filter(v=>Number.isFinite(v)&&v!==0));
    const pa=zero(fields.locationPressure)||zero(fields.pressure);
    const waterStd=(22.4/18)*ma,dryStd=vm>0?vm*(273/(273+thetaM))*((pa+pm)/760):0;
    const xw=(vm>0&&ma>=0&&(dryStd+waterStd)>0)?waterStd/(dryStd+waterStd)*100:0;
    return {flow,pm,tmIn,tmOut,thetaM,vm,before,after,ma,pa,xw};
  }
  function calculate({moist,o2,co2,pa,pitot,avgs,sums,shape,diameter,width,height,std}){
    const n2=100-o2-co2,md=.32*o2+.44*co2+.28*n2,ms=md*(1-moist/100)+(moist/100)*18.01,ps=avgs.static/13.6,pStack=pa+ps;
    const r0=(1/(22.4*100))*((28*n2+44*co2+32*o2)*(100-moist)/100+18*moist);
    const density=r0*273/(273+avgs.temp)*pStack/760;
    const velocity=(density>0&&avgs.dynamic>=0)?pitot*Math.sqrt(2*9.81*avgs.dynamic/density):0;
    const area=shape==='round'?Math.PI*Math.pow(diameter,2)/4:shape==='rect'?width*height:0;
    const flow=area*velocity*273/(273+avgs.temp)*pStack/760*(1-moist/100)*60;
    const oxygenCorrection=Number.isFinite(std)&&std>=0&&std<21&&Number.isFinite(o2)&&o2<=21;
    const correctedFlow=oxygenCorrection?flow*(21-o2)/(21-std):NaN;
    return {moist,o2,co2,pa,pitot,avgs,sums,n2,md,ms,ps,pStack,r0,density,velocity,area,flow,std,oxygenCorrection,correctedFlow};
  }
  function savedPoints(record){
    const points=record.recordType==='combo'?(record.comboParticleMode==='metal'?record.comboMetalPoints||record.comboDustPoints||record.points:record.comboDustPoints||record.points):record.points;
    return Array.isArray(points)?points:null;
  }
  function fromSaved(record){
    if(!record||!record.fields)return null;
    const f=record.fields,pts=savedPoints(record),read=key=>numbers((pts||[]).map(p=>p?.[key]));
    const temp=read('temp'),dynamic=read('dynamic'),pressure=read('static');
    const moist=record.moistureMethod==='absorption'?absorption(f).xw:average(numbers(record.moist));
    const o2=global.DFAnalysisNumbers.average(Array.isArray(record.o2vals)?record.o2vals:[]),co2=global.DFAnalysisNumbers.average(Array.isArray(record.co2vals)?record.co2vals:[]);
    const pitot=String(f.pitot??'').trim()?zero(f.pitot):0.83;
    const metrics=calculate({moist,o2,co2,pa:zero(f.locationPressure)||zero(f.pressure),pitot,
      avgs:{temp:average(temp),static:average(pressure),dynamic:average(dynamic)},sums:{},
      shape:f.stackShape,diameter:zero(f.diameter),width:zero(f.stackW),height:zero(f.stackH),std:parseFloat(f.stdO2)});
    const velocityKnown=!!(temp.length&&dynamic.length&&metrics.pa>0&&metrics.pitot>0&&metrics.density>0&&metrics.avgs.dynamic>=0);
    const dimensionsKnown=f.stackShape==='round'?zero(f.diameter)>0:f.stackShape==='rect'&&zero(f.stackW)>0&&zero(f.stackH)>0;
    return {metrics,hasPoints:pts!==null,hasTemperature:temp.length>0,velocityKnown,flowKnown:velocityKnown&&dimensionsKnown,
      moistureKnown:record.moistureMethod==='absorption'?zero(f.absVolume)>0:numbers(record.moist).length>0};
  }
  /* 먼지 등속흡입 계산 기준.
     - legacy: 개정 전 기록(저장값에 calcStd 없음). 숫자가 바뀌지 않도록 기존 식을 그대로 쓴다.
     - 2026  : ES 01301.1f (2026). Kf 상수 7.45e-5 + 0 ℃ 기준 ΔH@, Pm = P'a + ΔH/13.6,
               Vlc 는 실측값 또는 (273/Tm × Pm/760) 보정식. */
  const LEGACY_COEFF={'1':51,'2':47.6},STD_COEFF={'1':54.7,'2':51.1},COEFF_KEY='dfOrificeCoeffDefaults2026';
  const teamKey=team=>String(team)==='1'?'1':'2';
  // 회사 적용일: 측정일이 2026-12-15 이후인 기록부터 개정식. 그 전 측정일은 기존 식 그대로.
  const EFFECTIVE_DATE='2026-12-15';
  const localToday=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;};
  function stdOf(value){
    const fields=value&&typeof value==='object'?(value.fields||value):{measureDate:value};
    const m=String(fields?.measureDate||'').trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
    const date=m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:localToday();
    return date>=EFFECTIVE_DATE?'2026':'legacy';
  }
  function savedDefaults(){try{const raw=JSON.parse(global.localStorage.getItem(COEFF_KEY)||'{}');return raw&&typeof raw==='object'?raw:{};}catch(error){return {};}}
  function defaultCoeff(team,std){
    const key=teamKey(team);if(std!=='2026')return LEGACY_COEFF[key];
    const own=finite(savedDefaults()[key]);return own>0?own:STD_COEFF[key];
  }
  function saveDefaultCoeff(team,value){
    const n=finite(value);if(!(n>0))return false;
    const next=savedDefaults();next[teamKey(team)]=n;
    try{global.localStorage.setItem(COEFF_KEY,JSON.stringify(next));}catch(error){return false;}
    return true;
  }
  function orificeCoeff({std,team,used}){
    if(std!=='2026')return LEGACY_COEFF[teamKey(team)];
    const own=finite(used);return own>0?own:defaultCoeff(team,'2026');
  }
  // 측정공 기압 Pa / 건식가스미터 기압 P'a. 한쪽만 적혀 있으면 서로의 값을 쓴다.
  function pressures(fields,std){
    const port=zero(fields?.locationPressure)||zero(fields?.pressure);
    const meter=std==='2026'?(zero(fields?.pressure)||zero(fields?.locationPressure)):port;
    return {port,meter};
  }
  // ΔH = kf × Pv,  kf = k × Cp² × ΔH@ × Dn⁴ × (1−Xw/100)² × (Md×Tm×Pg)/(Mw×Tg×P)
  function kFactor({std,coeff,pitot,md,ms,pStack,pa,paMeter,moist,nozzleCm,Tm,Ts}){
    const base=std==='2026'?paMeter:pa;
    if(!Ts||!Tm||!base||!ms||!nozzleCm)return NaN;
    return (std==='2026'?7.45:8.009)/100000*Math.pow(pitot,2)*coeff*(Tm*pStack*md)/(Ts*base*ms)*Math.pow(1-moist/100,2)*Math.pow(nozzleCm*10,4);
  }
  const filled=value=>String(value??'').trim()!==''&&finite(value)!==null;
  function water(fields){
    const pair=(before,after)=>filled(fields?.[before])&&filled(fields?.[after])?finite(fields[after])-finite(fields[before]):null;
    const impinger=pair('waterImpBefore','waterImpAfter'),silica=pair('waterSilBefore','waterSilAfter');
    const total=(impinger??0)+(silica??0),measured=(impinger!==null||silica!==null)&&total>=0;
    return {impinger,silica,total:measured?total:null,measured};
  }
  // 임핀저와 실리카겔에 채취된 물의 총량 (mL). 물 1 g = 1 mL.
  function waterVolume({std,volumeL,moist,Tm,pm,fields,method}){
    if(std==='2026'&&method==='absorption'){const w=water(fields);if(w.measured)return {value:w.total,source:'measured',water:w};}
    let value=(volumeL>0&&moist<100)?volumeL*moist*18/((100-moist)*22.4):0;
    if(std==='2026')value=(Tm>0&&pm>0)?value*273/Tm*pm/760:0;
    return {value,source:'calc',water:null};
  }
  function isokinetic({Ts,Tm,vlc,volumeL,pm,pStack,time,velocity,nozzleCm}){
    const An=Math.PI*Math.pow(nozzleCm,2)/4,Vm=volumeL/1000;
    return (pStack>0&&time>0&&velocity>0&&An>0&&Tm>0)?Ts*(0.00346*vlc+Vm/Tm*pm)/(pStack*time*velocity*An)*16670:0;
  }
  // 저장 기록에 적힌 계수(팀이 같을 때만)를 우선 쓴다.
  function recordCoeff(record){
    const std=stdOf(record),team=teamKey(record?.selectedTeam||'2'),pin=record?.orificeCoeff;
    return orificeCoeff({std,team,used:pin&&teamKey(pin.team)===team?pin.value:''});
  }
  const dust=Object.freeze({EFFECTIVE_DATE,recordCoeff,stdOf,defaultCoeff,saveDefaultCoeff,orificeCoeff,pressures,kFactor,water,waterVolume,isokinetic,STD_COEFF,LEGACY_COEFF});
  global.DF_SAMPLE_STACK_METRICS=Object.freeze({calculate,absorption,fromSaved,dust});
})(window);
