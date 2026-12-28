/* 시료채취·분석방법 공통 설정. 방법 명칭은 현재 앱에 이미 등록된 값만 기본 제공한다. */
(function(global){
  'use strict';
  const VERSION='120.97.0',TABLE='measurement_method_settings';
  const FIELDS=['sampling_method','analysis_method','report_method'];
  const GAS=['총탄화수소','질소산화물','황산화물','일산화탄소','염화수소','염소','플루오린화합물','암모니아','사이안화수소','페놀화합물','이황화탄소','폼알데하이드','황화수소','브로민화합물','벤젠','염화비닐','디클로로메탄','클로로포름','1,2-디클로로에탄','사염화탄소','트리클로로에틸렌','테트라클로로에틸렌','에틸벤젠','스타이렌','1,3-부타디엔','아크릴로니트릴','아닐린','비소화합물'];
  const METALS=['구리화합물','크로뮴화합물','니켈화합물','아연화합물','납화합물','베릴륨','카드뮴화합물'];
  const VOC=['벤젠','염화비닐','디클로로메탄','클로로포름','1,2-디클로로에탄','사염화탄소','트리클로로에틸렌','테트라클로로에틸렌','에틸벤젠','스타이렌','1,3-부타디엔','아크릴로니트릴','아닐린'];
  const VARIANTS={'염화수소:ic':'염화수소 · IC','염화수소:uv':'염화수소 · 흡광광도법','염소:otd':'염소 · 오르토톨리딘법','염소:pcp':'염소 · 피라졸론법','플루오린화합물:ic':'플루오린화합물 · IC','플루오린화합물:lanthanum':'플루오린화합물 · 란타넘법'};
  // app.js dfV100*Card / 기존 LAB 방법 제목. 시험법 적합성이나 계산식을 새로 판단하지 않는다.
  const ANALYSIS={
    '총탄화수소':'불꽃이온화검출기법','질소산화물':'자동측정기기법','황산화물':'자동측정기기법','일산화탄소':'자동측정기기법',
    '암모니아':'인도페놀법','황화수소':'메틸렌블루법','사이안화수소':'4-피리딘카복실산-피라졸론법','브로민화합물':'이온크로마토그래피법',
    '폼알데하이드':'고성능 액체크로마토그래피법','염화수소:ic':'이온크로마토그래피법','염화수소:uv':'싸이오사이안산제이수은법','염소:otd':'오르토톨리딘법','염소:pcp':'4-피리딘카복실산-피라졸론법',
    '플루오린화합물:ic':'이온크로마토그래피법','플루오린화합물:lanthanum':'란타넘-알리자린콤플렉손법'
  };
  METALS.concat('비소화합물').forEach(key=>ANALYSIS[key]='유도결합플라스마원자발광분광법');
  VOC.forEach(key=>ANALYSIS[key]='기체크로마토그래피 · 고체흡착 열탈착법');
  const ALIASES={thc:'총탄화수소',hcho:'폼알데하이드','포름알데하이드':'폼알데하이드','페놀':'페놀화합물','불소':'플루오린화합물','불소화합물':'플루오린화합물','플루오르화합물':'플루오린화합물',nox:'질소산화물',sox:'황산화물',co:'일산화탄소','크롬':'크로뮴화합물','크롬화합물':'크로뮴화합물','크로뮴':'크로뮴화합물','구리':'구리화합물','납':'납화합물','니켈':'니켈화합물','아연':'아연화합물','비소':'비소화합물','카드뮴':'카드뮴화합물','링겔만':'매연'};
  const state={options:{},rows:new Map(),legacy:new Map(),catalog:new Set(),loaded:false,pending:null,error:'',root:null,drafts:new Map(),query:'',filter:'all'};
  const clean=v=>String(v??'').trim(),copy=v=>JSON.parse(JSON.stringify(v)),has=v=>clean(v)!=='';
  // 방법 글자는 항상 한 줄. 줄 나눔은 성적서 양식 칸이 정한다.
  const oneLine=v=>String(v??'').replace(/\s*[\r\n]+\s*/g,' ').trim();
  const LABEL={sampling_method:'분석 화면 시료채취방법',analysis_method:'분석 화면 분석방법',report_method:'성적서·반기별에 찍히는 글자'};
  const esc=v=>clean(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function canonical(value,options={}){
    let raw=clean(value).replace(/^(중금속|VOC)\s*[:：]\s*/i,'').replace(/\((?:ppm|ppb|mg\/(?:S?m[3³]|S㎥)|㎎\/S?㎥|mg\/Sm³)\)\s*$/i,'').trim();
    let variant=clean(options.variant).toLowerCase();
    const tail=raw.match(/:(ic|uv|lanthanum|otd|pcp)$/i);if(tail){variant=variant||tail[1].toLowerCase();raw=raw.slice(0,-tail[0].length);}
    // 일반 성적서 항목의 (IC) 표기는 동일 항목명으로 취급. 분석 카드의 방법구분은 variant 인자로 명시한다.
    raw=raw.replace(/\s*\((?:IC|UV)\)\s*$/i,'').trim();
    const compact=raw.replace(/\s+/g,'').toLowerCase();
    const name=ALIASES[compact]||GAS.concat(METALS,['먼지','매연','아세트알데하이드']).find(x=>x.replace(/\s+/g,'').toLowerCase()===compact)||raw;
    return variant?name+':'+variant:name;
  }
  function db(){return state.options.database||(typeof dfSupabase!=='undefined'?dfSupabase:null);}
  function profile(){const p=state.options.profile;return (typeof p==='function'?p():p)||(typeof dfCloudProfile!=='undefined'?dfCloudProfile:null)||{};}
  function user(){const u=state.options.currentUser;return (typeof u==='function'?u():u)||(typeof dfCloudUser!=='undefined'?dfCloudUser:null);}
  function legacyCanEdit(){const configured=state.options.canEdit;if(configured!==undefined)return typeof configured==='function'?!!configured():!!configured;const p=profile();return p.active!==false&&['admin','관리자'].includes(clean(p.role).toLowerCase());}
  function canAction(action){return global.DFMenuPermissions?global.DFMenuPermissions.can('measurement-methods',action,legacyCanEdit):legacyCanEdit();}
  function canEdit(){return canAction('create')||canAction('update');}
  function configure(options={}){
    if(options.database&&state.options.database&&options.database!==state.options.database){state.loaded=false;state.rows.clear();state.legacy.clear();state.drafts.clear();}
    state.options={...state.options,...options};refreshCatalog();return api;
  }
  function registerCatalog(values){
    for(const value of values||[]){const raw=typeof value==='string'?value:value?.analyte_key||value?.item_key||value?.item||value?.name||value?.Item;const key=canonical(raw);if(key&&key!=='*'&&key.length<=100)state.catalog.add(key);}
    return api;
  }
  function refreshCatalog(){
    registerCatalog(['먼지',...GAS,...METALS,'아세트알데하이드','매연',...Object.keys(VARIANTS)]);
    const configured=state.options.catalog;registerCatalog(typeof configured==='function'?configured():configured||[]);
    try{if(typeof GAS_ITEMS!=='undefined')registerCatalog(GAS_ITEMS);if(typeof V60_ANALYSIS_EXTRA_ITEMS!=='undefined')registerCatalog(V60_ANALYSIS_EXTRA_ITEMS);}catch(error){}
    if(global.document)registerCatalog([...document.querySelectorAll('#gasItemSelect option, [name="metalParticleItem"]')].map(el=>el.value));
    registerCatalog([...state.rows.keys(),...state.legacy.keys()]);
  }
  async function readAll(table){
    const database=db();if(!database)throw Error('온라인 DB에 로그인해 주세요.');const out=[];
    for(let start=0;;start+=1000){const {data,error}=await database.from(table).select('*').order(table===TABLE?'analyte_key':'sort_order',{ascending:true}).range(start,start+999);if(error)throw error;out.push(...(data||[]));if(!data||data.length<1000)break;}
    return out;
  }
  async function load(force=false){
    if(state.pending){if(!force)return state.pending;try{await state.pending;}catch(error){}return load(true);}
    if(state.loaded&&!force){refreshCatalog();return list();}
    state.pending=(async()=>{
      try{
        const [settings,legacy]=await Promise.all([readAll(TABLE),readAll('measurement_report_methods').catch(()=>[])]);
        state.rows=new Map(settings.map(row=>[canonical(row.analyte_key),copy(row)]));state.legacy=new Map();
        for(const row of legacy){if(row.active===false||clean(row.item_key)==='*')continue;const key=canonical(row.item_key),text=clean(row.display_text||[row.method_name,row.instrument_name&&'('+row.instrument_name+')'].filter(Boolean).join(' '));if(!key||!text)continue;if(!state.legacy.has(key))state.legacy.set(key,new Set());state.legacy.get(key).add(text);}
        state.loaded=true;state.error='';refreshCatalog();return list();
      }catch(error){state.error='공통 방법 설정을 불러오지 못했습니다. 38_measurement_methods.sql 적용 및 읽기 권한을 확인해 주세요. '+clean(error.message||error);state.loaded=false;throw Error(state.error);}
      finally{state.pending=null;}
    })();return state.pending;
  }
  function fallback(key){
    const legacy=state.legacy.get(key),ambiguous=!!legacy&&legacy.size>1;
    return {analyte_key:key,sampling_method:key==='먼지'?'반자동식측정법(입자상 굴뚝시료채취장치)':'',analysis_method:ANALYSIS[key]||'',
      report_method:ambiguous?'':legacy?.size===1?[...legacy][0]:key==='먼지'?'반자동식측정법(입자상 굴뚝시료채취장치)':'',revision:null,
      source:legacy?.size?'existing-report':state.catalog.has(key)?'builtin':'unregistered',ambiguous};
  }
  function complete(row){
    const out=copy(row);if(out.has_line_break===undefined)out.has_line_break=FIELDS.some(field=>/[\r\n]/.test(clean(out[field])));FIELDS.forEach(field=>out[field]=oneLine(out[field]));
    const combined=[...new Set([out.sampling_method,out.analysis_method].filter(Boolean))].join(' / ');
    out.effective_report_method=out.ambiguous?'':out.report_method||combined;out.display_text=out.effective_report_method;
    out.title=VARIANTS[out.analyte_key]||out.analyte_key;out.variant=out.analyte_key.match(/:(ic|uv|lanthanum|otd|pcp)$/)?.[1]||'';return out;
  }
  function get(analyte,options={}){
    const key=canonical(analyte,options),row=state.rows.get(key);return complete(row?{...row,source:'shared',ambiguous:false}:fallback(key));
  }
  function list(){refreshCatalog();return [...state.catalog].map(key=>get(key)).sort((a,b)=>a.analyte_key==='먼지'?-1:b.analyte_key==='먼지'?1:a.analyte_key.localeCompare(b.analyte_key,'ko'));}
  function defaultsFor(items){registerCatalog(items);return (items||[]).map(item=>get(item));}
  function normalizeChange(value){
    const key=canonical(value.analyte_key);if(!key||key==='*'||key.length>100)throw Error('측정항목은 1~100자로 입력해 주세요.');
    const out={analyte_key:key,expected_revision:value.expected_revision??null};
    if(out.expected_revision!==null&&(!Number.isInteger(out.expected_revision)||out.expected_revision<1))throw Error('설정 버전이 올바르지 않습니다. 새로 불러와 주세요.');
    for(const field of FIELDS){out[field]=oneLine(value[field]);if(out[field].length>1000)throw Error('방법 설명은 각 1,000자까지 입력할 수 있습니다.');}
    return out;
  }
  async function save(changes){
    if(!canEdit())throw Error('공통 방법 설정의 작성 또는 수정 권한이 없습니다.');if(!db()||!user())throw Error('온라인 DB에 로그인해 주세요.');
    const normalized=(changes||[]).map(normalizeChange),keys=normalized.map(row=>row.analyte_key);
    for(const row of normalized)if(!canAction(row.expected_revision===null?'create':'update'))throw Error('공통 방법 설정의 '+(row.expected_revision===null?'작성':'수정')+' 권한이 없습니다.');
    if(!normalized.length)throw Error('변경한 방법이 없습니다.');if(normalized.length>500||new Set(keys).size!==keys.length)throw Error('측정항목이 중복되었거나 한 번에 저장할 수 있는 수를 넘었습니다.');
    const {data,error}=await db().rpc('save_measurement_method_settings',{p_changes:normalized});
    if(error)throw Error('방법 설정 저장 실패: '+clean(error.message||error));
    if(!Array.isArray(data)||data.length!==normalized.length)throw Error('서버 저장 결과를 확인하지 못했습니다. 새로 불러와 확인해 주세요.');
    // 성공한 응답을 확인한 뒤에만 캐시 갱신. 실패한 편집 내용은 화면에 남겨 둔다.
    for(const row of data){const key=canonical(row.analyte_key);state.rows.set(key,copy(row));state.catalog.add(key);state.drafts.delete(key);}
    state.loaded=true;const detail={changedKeys:keys,rows:data.map(row=>get(row.analyte_key))};
    if(global.document&&typeof global.CustomEvent==='function')document.dispatchEvent(new CustomEvent('df-measurement-methods-changed',{detail:copy(detail)}));
    try{await state.options.onChanged?.(copy(detail));}catch(error){console.warn('공통 방법은 저장되었으나 연결 화면 갱신에 실패했습니다.',error);}
    return data.map(row=>get(row.analyte_key));
  }
  function fillMissing(results,options={}){
    const rows=copy(results||[]);if(options.completed||options.preserveSnapshot)return rows;
    for(const row of rows){if(has(row.method))continue;const item=row.item||row.analyte||row.name;if(!item)continue;const setting=get(item);if(setting.effective_report_method){row.method=setting.effective_report_method;row.method_setting_key=setting.analyte_key;row.method_setting_revision=setting.revision;}}
    return rows;
  }
  async function open(container){
    state.root=typeof container==='string'?document.getElementById(container):container||document.getElementById('dfMeasurementMethodsApp');
    if(!state.root)return false;state.root.classList.add('mm-settings');render('설정을 불러오는 중입니다.');
    // 불러오는 동안 만들어진 임시 값은 버린다. 사용자가 고친 항목(_changed)만 남긴다.
    try{await load(true);for(const [key,row] of state.drafts)if(!row._changed)state.drafts.delete(key);render();}catch(error){render(error.message);}return true;
  }
  // ── 시료분석에서 고른 시험방법을 따라가기 ─────────────────────────────
  const VARIANT_TAIL=/:(ic|uv|lanthanum|otd|pcp)$/;
  const METHOD_NAME={ic:'이온크로마토그래피 (IC)',uv:'흡광광도법',lanthanum:'란타넘법',otd:'오르토톨리딘법',pcp:'피라졸론법'};
  function baseOf(key){return clean(key).replace(VARIANT_TAIL,'');}
  // 분석자료에서 그 항목을 어떤 시험방법으로 분석했는지 찾는다. 하나로 정해질 때만 돌려준다.
  function variantFromAnalysis(analyte,analysis){
    const base=baseOf(canonical(analyte)),lab=analysis&&analysis.values&&analysis.values.lab;if(!base||!lab||typeof lab!=='object')return '';
    const used=new Set();
    for(const key of Object.keys(lab)){const card=lab[key];if(!card||typeof card!=='object'||card.enabled===false)continue;const match=key.match(/^(.*):(ic|uv|lanthanum|otd|pcp)$/);if(match&&canonical(match[1])===base)used.add(match[2]);}
    return used.size===1?[...used][0]:'';
  }
  // 성적서에 넣을 방법: 분석한 시험방법의 글자가 있으면 그것을, 없으면 항목의 글자를 쓴다.
  function forAnalysis(analyte,analysis){
    const variant=variantFromAnalysis(analyte,analysis);
    if(variant){const row=get(baseOf(canonical(analyte)),{variant});if(row.effective_report_method)return row;}
    return get(analyte);
  }
  // ── 설정 화면 ────────────────────────────────────────────────────────
  function draftFor(key){if(!state.drafts.has(key)){const row=get(key);state.drafts.set(key,{...row,expected_revision:row.revision??null,_changed:false});}return state.drafts.get(key);}
  function draftRows(){return list().map(row=>draftFor(row.analyte_key));}
  function printed(row){return complete({...row,ambiguous:row._changed?false:row.ambiguous}).effective_report_method;}
  function editable(row){return canAction(row.revision?'update':'create');}
  // 항목별로 묶는다. 시험방법이 여러 개인 항목은 방법별 줄을 먼저, "분석자료가 없을 때" 줄을 마지막에 둔다.
  function groupsOf(rows){
    const map=new Map();for(const row of rows){const base=baseOf(row.analyte_key);if(!map.has(base))map.set(base,[]);map.get(base).push(row);}
    return [...map.entries()].map(([base,items])=>{const variants=items.filter(row=>row.variant),plain=items.filter(row=>!row.variant);return {base,multi:variants.length>0,rows:variants.concat(plain)};});
  }
  function hasVariants(base){return Object.keys(VARIANTS).some(key=>baseOf(key)===base);}
  function methodLabel(row){
    if(row.variant)return {text:METHOD_NAME[row.variant]||row.variant,note:''};
    return hasVariants(row.analyte_key)?{text:'분석자료가 없을 때',note:'방법을 알 수 없는 성적서에 쓰는 글자',quiet:true}:{text:'방법이 하나인 항목',note:'',quiet:true};
  }
  // 고를 수 있는 글자: 같은 항목에서 쓰던 것을 먼저 보여 주고, 다른 항목의 것은 찾을 때만 보여 준다.
  function optionsFor(field,key){
    const base=baseOf(key),own=[],rest=new Set(),add=value=>{value=oneLine(value);if(value&&!own.includes(value))own.push(value);};
    if(field==='report_method')for(const text of state.legacy.get(base)||[])add(text);
    for(const row of draftRows()){const value=oneLine(field==='report_method'?printed(row):row[field]);if(!value)continue;if(baseOf(row.analyte_key)===base)add(value);else rest.add(value);}
    if(field==='analysis_method'){if(ANALYSIS[key])add(ANALYSIS[key]);Object.values(ANALYSIS).forEach(value=>rest.add(value));}
    own.forEach(value=>rest.delete(value));
    return {own,others:[...rest].sort((a,b)=>a.localeCompare(b,'ko'))};
  }
  function render(message=''){
    const root=state.root;if(!root)return;closePicker();
    root.innerHTML=`<header class="mm-head"><div><h1>시료채취·분석방법</h1><p>시료분석에서 고른 시험방법마다, 성적서와 반기별 보고서에 찍힐 글자를 정합니다.</p></div><div class="mm-actions"><button type="button" data-mm-refresh>새로 불러오기</button><button type="button" data-mm-reset>입력 취소</button><button type="button" class="mm-primary" data-mm-save ${!canEdit()||!state.loaded?'disabled':''}>변경내용 저장</button></div></header><div class="mm-flow" aria-label="글자가 들어가는 순서"><div><b>시료분석</b><span>어떤 시험방법으로 분석했는지 고릅니다. 지금과 같습니다.</span></div><i aria-hidden="true">→</i><div class="mm-flow-here"><b>이 화면</b><span>그 시험방법에 찍힐 글자를 한 번 정해 둡니다.</span></div><i aria-hidden="true">→</i><div><b>성적서 · 반기별</b><span>그 글자가 자동으로 들어갑니다.</span></div></div><div class="mm-toolbar"><input type="search" class="mm-search" data-mm-query aria-label="측정항목이나 방법 이름으로 찾기" placeholder="측정항목이나 방법 이름으로 찾기" value="${esc(state.query)}"><div class="mm-chips" data-mm-chips role="group" aria-label="표시할 항목"></div><button type="button" data-mm-add ${!canAction('create')?'disabled':''}>+ 항목 추가</button></div><p class="mm-message" data-mm-message role="status">${esc(message||(!canEdit()?'등록된 방법을 확인할 수 있습니다. 관리자에게 작성·수정 권한을 요청해 주세요.':''))}</p><div class="mm-table-wrap"><table class="mm-table" data-mm-table></table></div><p class="mm-footnote">줄 나눔은 성적서 양식 칸에 맞춰 자동으로 합니다. 성적서에서 직접 고친 방법과 완료된 문서는 바뀌지 않습니다.<br>분석 화면에 표시되는 시료채취방법·분석방법 이름은 지금 값 그대로 둡니다. <button type="button" class="mm-link" data-mm-lab aria-expanded="false"></button></p>`;
    renderRows();
    root.querySelector('[data-mm-query]').oninput=e=>{state.query=e.target.value;renderRows();};
    root.querySelector('[data-mm-chips]').onclick=e=>{const chip=e.target.closest('[data-mm-filter]');if(!chip)return;state.filter=chip.dataset.mmFilter;renderRows();};
    root.querySelector('[data-mm-lab]').onclick=()=>{state.showLab=!state.showLab;closePicker();renderRows();};
    root.querySelector('[data-mm-table]').onclick=e=>{
      const pick=e.target.closest('[data-mm-pick]');if(pick&&!pick.disabled){openPicker(pick);return;}
      const tidy=e.target.closest('[data-mm-tidy]');if(tidy){const row=draftFor(tidy.closest('[data-mm-row]').dataset.mmRow);row.has_line_break=false;row._changed=true;renderRows();root.querySelector('[data-mm-message]').textContent='한 줄로 정리했습니다. 변경내용 저장을 눌러야 반영됩니다.';}
    };
    root.querySelector('[data-mm-refresh]').onclick=async()=>{if([...state.drafts.values()].some(row=>row._changed)){root.querySelector('[data-mm-message]').textContent='작성 중인 변경내용을 먼저 저장해 주세요. 입력값을 유지했습니다.';return;}state.drafts.clear();await open(root);};
    root.querySelector('[data-mm-reset]').onclick=async()=>{state.drafts.clear();await open(root);};
    root.querySelector('[data-mm-add]').onclick=addRow;
    root.querySelector('[data-mm-save]').onclick=async()=>{
      const button=root.querySelector('[data-mm-save]'),messageNode=root.querySelector('[data-mm-message]');button.disabled=true;
      try{const changed=[...state.drafts.values()].filter(row=>row._changed);await save(changed);render(`${changed.length}개 줄의 글자를 저장했습니다.`);}
      catch(error){messageNode.textContent=error.message;button.disabled=!canEdit()||!state.loaded;}
    };
  }
  function pickHTML(row,field){
    const report=field==='report_method',shown=report?printed(row):oneLine(row[field]);
    return `<button type="button" class="mm-pick${shown?'':' mm-pick-empty'}" data-mm-pick="${field}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(row.title||row.analyte_key)} ${LABEL[field]}" title="${esc(shown)}" ${editable(row)?'':'disabled'}><span>${esc(shown)||(report?'찍히는 글자 없음':'선택 안 함')}</span></button>`;
  }
  function renderRows(){
    const root=state.root;if(!root)return;const query=clean(state.query).toLowerCase(),all=draftRows(),lab=!!state.showLab;
    const sets={all,missing:all.filter(row=>!printed(row)),breaks:all.filter(row=>row.has_line_break),changed:all.filter(row=>row._changed)};
    if(!sets[state.filter])state.filter='all';
    const chips=[['all','전체',groupsOf(all).length],['missing','글자 없음',sets.missing.length]];if(sets.breaks.length)chips.push(['breaks','줄바꿈 있음',sets.breaks.length]);chips.push(['changed','변경됨',sets.changed.length]);
    root.querySelector('[data-mm-chips]').innerHTML=chips.map(([id,label,count])=>`<button type="button" class="mm-chip${state.filter===id?' mm-chip-on':''}${id==='breaks'?' mm-chip-warn':''}" data-mm-filter="${id}" aria-pressed="${state.filter===id}">${label} <b>${count}</b></button>`).join('');
    const toggle=root.querySelector('[data-mm-lab]');toggle.textContent=lab?'분석 화면용 이름 접기':'분석 화면용 이름도 보기';toggle.setAttribute('aria-expanded',String(lab));
    const rows=sets[state.filter].filter(row=>!query||[baseOf(row.analyte_key),row.title,methodLabel(row).text,...FIELDS.map(field=>row[field]),printed(row)].join(' ').toLowerCase().includes(query));
    const head=`<colgroup><col class="mm-col-item"><col class="mm-col-method">${lab?'<col class="mm-col-lab"><col class="mm-col-lab">':''}<col></colgroup><thead><tr><th>측정항목</th><th>시험방법 (시료분석에서 고른 것)</th>${lab?'<th>분석 화면 · 시료채취방법</th><th>분석 화면 · 분석방법</th>':''}<th>성적서·반기별에 찍히는 글자</th></tr></thead>`;
    const body=rows.length?groupsOf(rows).map(group=>group.rows.map((row,index)=>{
      const label=methodLabel(row),last=index===group.rows.length-1;
      return `<tr data-mm-row="${esc(row.analyte_key)}" class="${last?'':'mm-sub'}">${index===0?`<th scope="rowgroup" rowspan="${group.rows.length}"><strong>${esc(group.base)}</strong></th>`:''}<td class="mm-method${label.quiet?' mm-quiet':''}">${esc(label.text)}${label.note?`<small>${esc(label.note)}</small>`:''}${row.ambiguous&&!row._changed?'<span class="mm-warning">기존 방법이 여러 개입니다. 하나를 골라 주세요.</span>':''}${row._changed?'<span class="mm-changed">변경됨</span>':''}</td>${lab?`<td>${pickHTML(row,'sampling_method')}</td><td>${pickHTML(row,'analysis_method')}</td>`:''}<td>${pickHTML(row,'report_method')}${row.has_line_break?`<span class="mm-break"><span class="mm-badge">줄바꿈 있음</span><button type="button" class="mm-mini" data-mm-tidy ${editable(row)?'':'disabled'}>한 줄로 정리</button></span>`:''}</td></tr>`;
    }).join('')).join(''):`<tr><td colspan="${lab?5:3}" class="mm-empty">조건에 맞는 측정항목이 없습니다.</td></tr>`;
    root.querySelector('[data-mm-table]').innerHTML=head+`<tbody data-mm-rows>${body}</tbody>`;
    root.querySelector('[data-mm-table]').classList.toggle('mm-table-lab',lab);
  }
  // 글자 고르기 창. 목록에서 고르거나, 찾기 칸에 한 줄로 적어 새 글자로 쓴다.
  let picker=null;
  function closePicker(focusButton){
    if(!picker)return;const current=picker;picker=null;current.node.remove();
    document.removeEventListener('mousedown',current.outside,true);window.removeEventListener('resize',current.dismiss);window.removeEventListener('scroll',current.scrolled,true);
    if(current.button.isConnected){current.button.classList.remove('mm-pick-open');current.button.setAttribute('aria-expanded','false');if(focusButton)current.button.focus();}
  }
  function openPicker(button){
    if(picker&&picker.button===button){closePicker(true);return;}closePicker();
    const key=button.closest('[data-mm-row]').dataset.mmRow,field=button.dataset.mmPick,row=draftFor(key),current=oneLine(row[field]),report=field==='report_method';
    const node=document.createElement('div');node.className='mm-pop';node.setAttribute('role','dialog');node.setAttribute('aria-label',LABEL[field]+' 고르기');
    node.innerHTML='<input type="text" class="mm-pop-find" data-mm-find maxlength="1000" autocomplete="off" aria-label="글자 찾기 또는 새로 입력" placeholder="글자 찾기 또는 새로 입력"><div class="mm-pop-list" data-mm-options role="listbox"></div><p class="mm-pop-hint" data-mm-hint hidden></p><button type="button" class="mm-pop-new" data-mm-new></button>';
    document.body.append(node);
    const find=node.querySelector('[data-mm-find]'),listNode=node.querySelector('[data-mm-options]'),hint=node.querySelector('[data-mm-hint]'),newButton=node.querySelector('[data-mm-new]');
    let items=[],active=0;
    const choose=value=>{
      row[field]=oneLine(value);row._changed=true;row.has_line_break=false;closePicker();renderRows();
      const next=[...state.root.querySelectorAll('[data-mm-row]')].find(tr=>tr.dataset.mmRow===key)?.querySelector('[data-mm-pick="'+field+'"]');if(next)next.focus();
    };
    const draw=()=>{
      const typed=oneLine(find.value),lower=typed.toLowerCase(),options=optionsFor(field,key),every=options.own.concat(options.others);
      // 글자를 적기 전에는 이 항목에서 쓰던 것만 보여 준다. 쓰던 것이 없으면 전체를 보여 준다.
      const pool=typed?every.filter(value=>value.toLowerCase().includes(lower)):options.own.length?options.own:every;
      items=typed?[]:[{label:report?'직접 정하지 않음 (분석 화면 이름을 그대로 씀)':'선택 안 함',value:'',quiet:true}];
      pool.forEach(value=>items.push({label:value,value}));
      const fresh=!!typed&&!every.includes(typed),shownValue=report?printed(row):current;
      active=Math.max(0,Math.min(active,items.length-1));
      listNode.innerHTML=items.length?items.map((item,index)=>`<div class="mm-opt${index===active?' mm-opt-active':''}${item.value&&item.value===shownValue?' mm-opt-current':''}${item.quiet?' mm-opt-quiet':''}" role="option" aria-selected="${!!item.value&&item.value===shownValue}" data-mm-option="${index}">${esc(item.label)}</div>`).join(''):'<div class="mm-opt-none">목록에 없는 글자입니다.</div>';
      const hidden=!typed&&options.own.length?options.others.length:0;hint.hidden=!hidden;hint.textContent=hidden?`다른 항목의 글자 ${hidden}개는 위 칸에 적으면 찾아 줍니다.`:'';
      newButton.textContent=fresh?'+ "'+typed+'" 새 글자로 쓰기':'+ 새 글자 직접 입력 (한 줄)';newButton.dataset.mmNew=fresh?typed:'';
      listNode.querySelector('.mm-opt-active')?.scrollIntoView?.({block:'nearest'});
    };
    find.oninput=()=>{active=0;draw();};
    // 여러 줄을 붙여 넣으면 줄바꿈 자리를 띄어쓰기로 바꿔 한 줄로 넣는다.
    find.onpaste=event=>{const text=event.clipboardData?.getData('text');if(!text||!/[\r\n]/.test(text))return;event.preventDefault();const start=find.selectionStart??find.value.length,end=find.selectionEnd??start;find.value=find.value.slice(0,start)+oneLine(text)+find.value.slice(end);active=0;draw();};
    find.onkeydown=event=>{
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(items.length){active=(active+(event.key==='ArrowDown'?1:items.length-1))%items.length;draw();}}
      else if(event.key==='Enter'){event.preventDefault();const typed=oneLine(find.value),exact=items.find(item=>item.value===typed);if(typed&&exact)choose(exact.value);else if(typed&&newButton.dataset.mmNew&&!items.length)choose(typed);else if(items[active])choose(items[active].value);else if(typed)choose(typed);}
      else if(event.key==='Escape'){event.preventDefault();closePicker(true);}
    };
    listNode.onclick=event=>{const option=event.target.closest('[data-mm-option]');if(option)choose(items[Number(option.dataset.mmOption)].value);};
    newButton.onclick=()=>{if(newButton.dataset.mmNew)choose(newButton.dataset.mmNew);else find.focus();};
    const place=()=>{
      const rect=button.getBoundingClientRect(),width=Math.max(Math.min(rect.width,560),300),below=global.innerHeight-rect.bottom-12,above=rect.top-12,up=below<260&&above>below;
      node.style.width=width+'px';node.style.left=Math.max(8,Math.min(rect.left,global.innerWidth-width-8))+'px';
      listNode.style.maxHeight=Math.max(120,Math.min(264,(up?above:below)-132))+'px';
      if(up){node.style.top='';node.style.bottom=(global.innerHeight-rect.top+6)+'px';}else{node.style.bottom='';node.style.top=(rect.bottom+6)+'px';}
    };
    picker={node,button,dismiss:()=>closePicker(),outside:event=>{if(!node.contains(event.target)&&!button.contains(event.target))closePicker();},scrolled:event=>{if(node.contains(event.target))return;const rect=button.getBoundingClientRect();if(rect.bottom<0||rect.top>global.innerHeight)closePicker();else place();}};
    document.addEventListener('mousedown',picker.outside,true);global.addEventListener('resize',picker.dismiss);global.addEventListener('scroll',picker.scrolled,true);
    button.classList.add('mm-pick-open');button.setAttribute('aria-expanded','true');
    place();draw();const shown=report?printed(row):current,at=items.findIndex(item=>item.value&&item.value===shown);if(at>0){active=at;draw();}find.focus({preventScroll:true});
  }
  function addRow(){if(!canAction("create"))return;
    const root=state.root;if(!root||root.querySelector('[data-mm-new-form]'))return;
    const form=document.createElement('form');form.className='mm-new-form';form.dataset.mmNewForm='';form.innerHTML='<label>새 측정항목 이름 <input data-mm-new-name maxlength="100" required></label><button type="submit">항목 추가</button><button type="button" data-mm-new-cancel>닫기</button>';
    root.querySelector('.mm-toolbar').after(form);form.querySelector('input').focus();form.querySelector('[data-mm-new-cancel]').onclick=()=>form.remove();
    form.onsubmit=event=>{event.preventDefault();const key=canonical(form.querySelector('input').value);if(!key||key==='*')return;registerCatalog([key]);draftFor(key);state.filter='all';state.query=baseOf(key);root.querySelector('[data-mm-query]').value=baseOf(key);renderRows();form.remove();};
  }
  const api={version:VERSION,configure,registerCatalog,canonical,load,get,list,defaultsFor,save,fillMissing,open,variantFromAnalysis,forAnalysis};
  global.DF_MEASUREMENT_METHODS=api;
  refreshCatalog();
})(typeof window!=='undefined'?window:globalThis);

