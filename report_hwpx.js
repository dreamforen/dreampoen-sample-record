/* DREAMFOREN v120.37.33.0
 * 성적서 HWPX 간편작성 · 업체 폴더 자세히 보기 · 수정본 버전보관
 * 기존 일정/시료채취/LAB/자료실 원본은 조회만 합니다.
 */
(function dfMeasurementReportHwpx(){
  "use strict";

  var VERSION="Beta 425";
  var SOURCE_TABLE="dreampoen_repository";
  var SOURCE_COLUMNS="receipt_no,measure_date,company_name,facility_name,record_type,measurement_data,analysis_data,hidden,updated_at";
  // List rows carry only the identifiers and item labels used by list/search.
  // A fresh source and report are fetched by receipt when the editor opens.
  var SOURCE_LIST_COLUMNS=[
    "receipt_no,measure_date,company_name,facility_name,record_type,hidden,updated_at",
    "list_record_id:measurement_data->id","list_deleted:measurement_data->deleted","list_hidden_record:measurement_data->_deleted",
    "list_company_id:measurement_data->data->fields->companyDbId","list_facility_id:measurement_data->data->fields->facilityDbId",
    "list_company:measurement_data->data->fields->company","list_facility:measurement_data->data->fields->facility",
    "list_receipt:measurement_data->data->fields->receiptNo","list_type:measurement_data->data->recordType",
    "list_filter:measurement_data->data->fields->filterNo","list_metal:measurement_data->data->fields->metalAnalyte",
    "list_metals:measurement_data->data->metalItems","list_gases:measurement_data->data->gasRows"
  ].join(",");
  var REPORT_LIST_COLUMNS="id,source_receipt_no,report_no,company_id,company_name,facility_id,facility_name,measurement_date,report_year,status,updated_at,archived_at,list_mode:form_data->report_mode,list_stack:form_data->request->stack_name";
  var COMPANY_LIST_COLUMNS="id,legacy_id,name,address,active,list_name:halfyear_profile->company_name";
  var REPORT_TABLE="measurement_reports";
  var FILE_TABLE="measurement_report_files";
  // Lists need file metadata only; completion and branding re-read the full latest snapshot.
  var FILE_LIST_COLUMNS="id,report_id,source_receipt_no,company_id,company_name,report_year,file_name,storage_path,file_role,version_no,mime_type,file_size,created_at,updated_at,archived_at";
  var BUCKET="quality-documents";
  var TEMPLATE_URL="assets/measurement_report_template.hwpx?v=120372202";
  var SEAL_URL="assets/qualification_seal.jpg?v=120372202";
  var FILTER_KEY="dreampoen_report_hwpx_filters_v12037220";
  var MAX_FILE_SIZE=50*1024*1024;
  var MAX_ONE_PAGE_LINES=4;
  var legacy=null;
  var state={
    year:new Date().getFullYear(),query:"",sources:[],reports:[],files:[],selectedCompany:"",
    wizard:null,loaded:false,loading:false,error:"",previewUrl:"",uploadBusy:false,bulkBusy:false,previewView:null,companyBasics:null,facilityBasics:null,companyError:""
  };

  function isReference(form){return form&&form.report_mode==="reference";}
  function referenceManager(){return window.DF_REPORT_REFERENCE;}
  function templateManager(){return window.DF_REPORT_TEMPLATES||null;}
  function templateMeta(form){if(isReference(form))return referenceManager()?referenceManager().meta(form):{linked:false,error:"참고용 양식 모듈을 불러오지 못했습니다."};if(state&&state.wizard&&state.wizard.form===form&&state.wizard.templateError)return {linked:false,error:state.wizard.templateError};var manager=templateManager();return manager?manager.formMeta(form):{linked:false,error:"기준 양식 구성요소를 불러오지 못했습니다."};}
  function templateSection(group){var manager=templateManager();return manager?manager.renderSection(group):'<section class="rhx-section"><header><div><h2>시설별 기준 양식</h2><p>기준 양식 구성요소를 불러오지 못했습니다. 화면을 새로고침해주세요.</p></div></header></section>';}
  function linkedTemplateHtml(form){
    if(isReference(form))return referenceManager()?referenceManager().panel(form):"참고용 양식 모듈을 불러오지 못했습니다.";
    var meta=templateMeta(form);
    if(!meta.linked)return '<section class="rhx-template-linked rhx-template-compact missing"><div><b>기준 서식 연결 필요</b><p>'+esc(meta.error||"업체 폴더에서 시설별 기준 양식을 등록해주세요.")+'</p></div><div class="rhx-actions"><button class="rhx-btn" id="rhxGoTemplate">서식 등록</button><button class="rhx-btn" id="rhxUseReference">참고용 작성</button><button class="rhx-btn" id="rhxReconnectTemplate">다시 연결</button></div></section>';
    var name=meta.name||"등록된 HWPX";
    return '<section class="rhx-template-linked rhx-template-compact" aria-label="연결된 서식"><div class="rhx-template-file"><span>연결된 서식</span><b title="'+attr(name)+'">'+esc(name)+'</b></div><div class="rhx-actions"><span class="rhx-state done">연결됨</span><button type="button" class="rhx-btn" id="rhxFixedValues" aria-haspopup="dialog">고정값 확인</button></div></section>';
  }
  function activeSpecs(form){var meta=templateMeta(form),fields=meta.variableFields||[];return FIELD_SPECS.filter(function(spec){return (!geometryField(spec[0])||isReference(form))&&(spec[0]==="request.items"||!meta.linked||fields.indexOf(spec[0])>=0);});}
  function byId(id){return document.getElementById(id);}
  function clean(value){return String(value==null?"":value).trim();}
  function esc(value){return String(value==null?"":value).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function attr(value){return esc(value).replace(/\r?\n/g,"&#10;");}
  function clone(value){return JSON.parse(JSON.stringify(value==null?{}:value));}
  function num(value){var n=parseFloat(String(value==null?"":value).replace(/,/g,""));return Number.isFinite(n)?n:null;}
  function isoDate(value){var m=clean(value).match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);return m?m[1]+"-"+String(Number(m[2])).padStart(2,"0")+"-"+String(Number(m[3])).padStart(2,"0"):"";}
  function yearOf(value,fallback){var d=isoDate(value);return d?Number(d.slice(0,4)):(Number(fallback)||new Date().getFullYear());}
  function norm(value){return clean(value).toLowerCase().replace(/주식회사|\(주\)|㈜/g,"").replace(/[\s\-_/().,\[\]]+/g,"");}
  function safeName(value){return clean(value).replace(/[\\/:*?"<>|#%]+/g,"_").replace(/\s+/g," ").slice(0,150)||"document";}
  function storageId(){return Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,10);}
  function fileExtension(value){var match=clean(value).match(/\.([a-z0-9]{1,10})$/i);return match?"."+match[1].toLowerCase():"";}
  function reportStoragePath(report,fileName){return "report-writer/reports/"+Number(report&&report.report_year||state.year)+"/"+clean(report&&report.id)+"/"+storageId()+fileExtension(fileName);}
  function database(){try{return typeof dfSupabase!=="undefined"?dfSupabase:null;}catch(ignore){return null;}}
  function currentUser(){try{return typeof dfCloudUser!=="undefined"?dfCloudUser:null;}catch(ignore){return null;}}
  function currentProfile(){try{return typeof dfCloudProfile!=="undefined"?dfCloudProfile:null;}catch(ignore){return null;}}
  function legacyCanUse(){var p=currentProfile(),role=clean(p&&p.role).toLowerCase(),a=p&&(p.access_permissions||p.board_permissions||{});return !!p&&(role==="admin"||role==="관리자"||a.repository!==false);}
  function allowed(action){var p=window.DFMenuPermissions;return p?p.can('measurement-reports',action,legacyCanUse):legacyCanUse();}
  function canUse(){return allowed('view');}
  function needAction(action){if(!allowed(action))throw Error('성적서 '+({create:'작성',update:'수정',delete:'삭제',upload:'업로드'}[action]||'열람')+' 권한이 없습니다.');}
  function askAction(action){try{needAction(action);return true;}catch(error){window.alert(error.message);return false;}}
  function syncPermissionUI(){var root=byId('dfMeasurementReportApp');if(!root)return;if(state.wizard&&state.wizard.busy)root.querySelectorAll('button,input,textarea,select').forEach(function(el){el.disabled=true;});var write=state.wizard&&state.wizard.report&&state.wizard.report.id?'update':'create';var rules=[['#rhxSaveDraft,#rhxSaveDraft2',allowed(write)],['#rhxGenerate,#rhxGenerate2',allowed(write)&&allowed('upload')],['[data-rhx-complete]',allowed('update')],['[data-rhx-archive-file]',allowed('delete')],['[data-rhx-brand-file],#rhxBrandCompany,#rhxBrandYear',allowed('upload')],['#rhxFileInput,[data-rhx-upload-for]',allowed('upload')],['[data-rhx-field],#rhxGeometryReset,#rhxSamplingReset,[data-rhx-samplers],#rhxApplyCommonMethods,#rhxApplyAllAnalysis,[data-key],[data-result-lab-reset],[data-reference-cell],#rhxUseReference',allowed(write)],['#rhxReferenceChoose,#rhxReferenceRegister,#rhxReferenceInput',allowed(write)&&allowed('upload')]];rules.forEach(function(rule){if(!rule[1]||state.wizard&&state.wizard.busy)root.querySelectorAll(rule[0]).forEach(function(el){el.disabled=true;el.title='이 작업의 권한이 없습니다.';});});}
  function permissionPaint(){Promise.resolve().then(syncPermissionUI);}
  function diag(level,message,detail){try{if(window.DF_DIAG&&typeof window.DF_DIAG[level]==="function")window.DF_DIAG[level]("REPORT-HWPX",message,detail||"");}catch(ignore){}}
  function migrationMessage(error){var message=error&&error.message||String(error||"");if(/measurement_report_files|measurement_reports|schema cache|PGRST205|42P01|does not exist/i.test(message))return "성적서 HWPX 저장 DB 업데이트가 필요합니다. 배포본의 35_v12037210_report_writer.sql 파일을 다시 실행해주세요.";return message||"온라인 자료를 불러오지 못했습니다.";}
  function formatDateTime(value){if(!value)return "-";try{return new Date(value).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});}catch(ignore){return clean(value)||"-";}}
  function formatBytes(value){var n=Number(value)||0;if(n<1024)return n+" B";if(n<1048576)return (n/1024).toFixed(n<10240?1:0)+" KB";return (n/1048576).toFixed(n<10485760?1:0)+" MB";}

  function loadFilters(){try{var v=JSON.parse(sessionStorage.getItem(FILTER_KEY)||"null")||{};if(Number(v.year))state.year=Number(v.year);state.query=clean(v.query);}catch(ignore){}}
  function saveFilters(){try{sessionStorage.setItem(FILTER_KEY,JSON.stringify({year:state.year,query:state.query}));}catch(ignore){}}
  async function fetchPages(table,columns,decorate){
    var db=database();if(!db)throw new Error("온라인 DB에 연결되어 있지 않습니다.");var rows=[];
    for(var from=0;;from+=1000){var query=db.from(table).select(columns);if(decorate)query=decorate(query);var result=await query.range(from,from+999);if(result.error)throw result.error;var part=result.data||[];rows.push.apply(rows,part);if(part.length<1000)break;}
    return rows;
  }

  function sourceListRow(row){
    var record={id:row.list_record_id,deleted:row.list_deleted,_deleted:row.list_hidden_record,data:{
      fields:{receiptNo:row.list_receipt,companyDbId:row.list_company_id,company:row.list_company,
        facilityDbId:row.list_facility_id,facility:row.list_facility,filterNo:row.list_filter,metalAnalyte:row.list_metal},
      recordType:row.list_type,metalItems:row.list_metals,gasRows:row.list_gases
    }};
    return {receipt_no:row.receipt_no,measure_date:row.measure_date,company_name:row.company_name,facility_name:row.facility_name,
      record_type:row.record_type,hidden:row.hidden,updated_at:row.updated_at,measurement_data:record};
  }
  function reportListRow(row){
    row.form_data={report_mode:row.list_mode,request:{stack_name:row.list_stack}};
    row._listOnly=true;
    return row;
  }
  async function readReportDetail(ctx,receipt,known){
    requireReportContext(ctx);
    var query=ctx.db.from(REPORT_TABLE).select("*").is("archived_at",null);
    if(known)query=query.eq("id",known.id);
    else query=query.eq("source_receipt_no",receipt).order("updated_at",{ascending:false}).order("id",{ascending:true}).limit(1);
    var result=await query.maybeSingle();
    requireReportContext(ctx);
    if(result.error)throw result.error;
    var row=result.data;
    if((known&&!row)||(row&&(retired(row)||clean(row.source_receipt_no||row.report_no)!==receipt)))throw Error("성적서 연결이 변경되었습니다. 목록을 새로고침해주세요.");
    return row;
  }
  function sourceData(row){return row&&row.measurement_data&&row.measurement_data.data||null;}
  function sourceFields(row){var d=sourceData(row);return d&&d.fields||{};}
  function sourceReceipt(row){return clean(row&&row.receipt_no||sourceFields(row).receiptNo);}
  function sourceCompany(row){return clean(row&&row.company_name||sourceFields(row).company);}
  function sourceFacility(row){return clean(row&&row.facility_name||sourceFields(row).facility);}
  function sourceDeleted(row){return !!(row&&row.measurement_data&&(row.measurement_data.deleted===true||row.measurement_data._deleted===true));}
  function reportReadContext(){var db=database(),user=currentUser();if(!db||!user||!canUse())throw Error("성적서 열람 권한과 온라인 연결을 확인해주세요.");return {db:db,userId:user.id};}
  function requireReportContext(ctx){if(ctx.db!==database()||ctx.userId!==currentUser()?.id||!canUse())throw Error("로그인이 변경되었습니다. 성적서를 다시 열어주세요.");}
  function sourceKeyParts(row){var f=sourceFields(row);return [row?.measurement_data?.id,row?.company_id||f.companyDbId,row?.facility_id||f.facilityDbId].map(clean);}
  async function readReportSource(ctx,receipt,expected){
    requireReportContext(ctx);
    var result=await ctx.db.from(SOURCE_TABLE).select(SOURCE_COLUMNS).eq("receipt_no",receipt).maybeSingle();
    requireReportContext(ctx);
    if(result.error)throw result.error;
    var row=result.data;
    if(!row||row.hidden||sourceDeleted(row)||retired(row)||sourceReceipt(row)!==receipt)throw Error("저장된 접수자료를 찾지 못했습니다. 접수번호와 온라인 저장 여부를 확인해주세요.");
    var before=sourceKeyParts(expected),after=sourceKeyParts(row);
    if(expected&&before.some(function(key,i){return key&&key!==after[i];}))throw Error("이 접수번호에 연결된 채취기록이 바뀌었습니다. 목록을 새로고침한 뒤 다시 열어주세요.");
    return row;
  }
  // This is an advisory check at an explicit save action only. It never
  // marks old reports, changes dates, or alters reception/measurement records.
  async function readReportReception(ctx,receipt){
    requireReportContext(ctx);receipt=clean(receipt);
    var guard=window.DF_REPORT_DATE_GUARD,dates=new Set();
    if(!receipt||!guard)return {state:"unavailable",date:"",dates:[]};
    try{
      for(var from=0;;from+=500){
        var result=await ctx.db.from("qpf_17_04_entries").select("id,measurement_no,sample_receipt_date,updated_at").eq("measurement_no",receipt).is("archived_at",null).range(from,from+499);
        requireReportContext(ctx);if(result.error)throw result.error;
        var rows=result.data||[];rows.forEach(function(row){if(String(row.measurement_no)!==receipt)return;var date=guard.cleanDate(row.sample_receipt_date);if(date)dates.add(date);});
        if(rows.length<500)break;
      }
      var values=Array.from(dates).sort();return {state:values.length===1?"known":values.length?"ambiguous":"unavailable",date:values.length===1?values[0]:"",dates:values};
    }catch(error){requireReportContext(ctx);diag("warn","접수일 비교 보류",clean(error.message||error));return {state:"unavailable",date:"",dates:[]};}
  }
  async function checkReportDateWarning(w,ctx){
    if(state.wizard!==w)return false;
    // Issued records are not retrospectively reclassified by this warning.
    if(w.report&&w.report.status==="issued"||!clean(w.form.analysis_period))return true;
    var guard=window.DF_REPORT_DATE_GUARD;if(!guard)return true;
    var period=clean(w.form.analysis_period),receipt=sourceReceipt(w.source),reception=await readReportReception(ctx,receipt);
    requireReportContext(ctx);if(state.wizard!==w)return false;
    if(period!==clean(w.form.analysis_period)||receipt!==sourceReceipt(w.source))throw Error("작성 내용이 변경되었습니다. 다시 저장해주세요.");
    if(reception.state!=="known")return true;
    var checked=guard.validate(w.form,reception.date);if(checked.state!=="before_receipt")return true;
    var accepted=window.confirm("분석기간을 확인해주세요.\n\n접수번호: "+receipt+"\n시료 접수일: "+reception.date+"\n분석 시작일: "+checked.start+"\n\n분석 시작일이 시료 접수일보다 빠릅니다.\n접수일 또는 분석기간을 수정하려면 취소를 눌러주세요.\n확인을 누르면 현재 입력값으로 계속 진행합니다.");
    requireReportContext(ctx);return state.wizard===w&&accepted;
  }
  function geometryApi(){var api=window.DF_REPORT_GEOMETRY;if(!api)throw Error("굴뚝 규격 연결 기능을 불러오지 못했습니다. 화면을 새로고침해주세요.");return api;}
  function samplingApi(){var api=window.DF_REPORT_SAMPLING;if(!api)throw Error("채취기록 연동 기능을 불러오지 못했습니다. 화면을 새로고침해주세요.");return api;}
  function geometryField(path){return path==='request.height'||path==='request.diameter';}
  async function readStackGeometry(ctx,source){
    requireReportContext(ctx);
    var api=geometryApi(),facility=await api.loadFacility(ctx.db,source,findCompany(source));
    requireReportContext(ctx);
    return api.snapshot(source,facility);
  }
  function rememberReportSource(row){state.sources=state.sources.map(function(current){return sourceReceipt(current)===sourceReceipt(row)?row:current;});var h=activeFolderHistory();if(h)h.data.sources=mergeRows(h.data.sources,[row],"receipt_no");}
  var companyLoad=null,templateLoad=null;
  function catalogCompanyId(){
    var key=clean(state.selectedCompany),row=(state.companyBasics||[]).find(function(c){return key&&(clean(c.legacy_id)===key||clean(c.id)===key);});
    return row?clean(row.id):"";
  }
  function loadCompanyBasics(){
    var ctx=reportReadContext(),companyId=catalogCompanyId(),current=companyLoad;
    if(current&&current.db===ctx.db&&current.userId===ctx.userId&&current.companyId===companyId)return current.promise;
    current={db:ctx.db,userId:ctx.userId,companyId:companyId};companyLoad=current;
    current.promise=(async function(){
      try{
        var loaded=await Promise.all([
          historyPages(ctx,'companies','id,legacy_id,name,address,representative,environment_manager,phone,industry,grade,active,halfyear_profile,updated_at',function(q){return q.order('id',{ascending:true});}),
          historyPages(ctx,'facilities','*',function(q){if(companyId)q=q.eq('company_id',companyId);return q.order('id',{ascending:true});})
        ]);
        requireReportContext(ctx);if(companyLoad!==current)return false;
        state.companyBasics=loaded[0];state.facilityBasics=loaded[1];state.companyError='';return true;
      }catch(error){requireReportContext(ctx);if(companyLoad===current)state.companyError='최신 업체정보 조회 실패: '+clean(error.message||error);return false;}
      finally{if(companyLoad===current)companyLoad=null;}
    })();return current.promise;
  }
  function ensureTemplates(){
    var manager=templateManager();if(!manager||!manager.load)return Promise.resolve();
    var ctx=reportReadContext(),key=state.selectedCompany,current=templateLoad;
    if(current&&current.key===key&&current.db===ctx.db&&current.owner===ctx.userId)return current.promise;
    var company=(state.companyBasics||[]).find(function(c){return key&&(clean(c.legacy_id)===key||clean(c.id)===key);});
    current={key:key,db:ctx.db,owner:ctx.userId};templateLoad=current;
    current.promise=Promise.resolve(manager.load(company)).then(function(){
      requireReportContext(ctx);
      if(manager.status&&!manager.status().loaded&&templateLoad===current)templateLoad=null;
    },function(error){if(templateLoad===current)templateLoad=null;throw error;});
    return current.promise;
  }
  function sourceCompanies(){
    var rows=[];try{rows=((typeof companyState!=="undefined"&&companyState&&companyState.db&&companyState.db.Companies)||[]);if(!rows.length&&typeof dfV75SourceCompanies==='function')rows=dfV75SourceCompanies()||[];}catch(ignore){}
    if(!state.companyBasics)return rows.filter(function(c){return c&&c.Active!==false;});
    return connectionApi().models({companies:state.companyBasics,facilities:state.facilityBasics||[]},rows);
  }
  function connectionApi(){var api=window.DF_REPORT_CONNECTIONS;if(!api)throw Error('성적서 연결 확인 기능을 불러오지 못했습니다. 새로고침해주세요.');return api;}

  function companyDisplayName(company){return clean(company&&(company.HalfyearProfile&&company.HalfyearProfile.company_name||company.Name));}
  function findCompany(rowOrName){
    return connectionApi().company(sourceCompanies(),typeof rowOrName==='string'?{company_name:rowOrName}:rowOrName);
  }

  var COMPANY_FIELDS=['requester.company','requester.address','requester.representative','requester.environment_engineer','general.industry','general.grade'];
  function syncCompanyBasics(form,source){
    if(isReference(form)||state.companyError)return [];
    var company=findCompany(source);if(!company)return [];
    var values=[companyDisplayName(company),clean(company.Address),clean(company.Representative),clean(company.EnvironmentManager),clean(company.Industry),clean(company.Grade).replace(/종$/,'')],changed=[];
    if(values[5])values[5]+='종';
    form.company_field_origins=form.company_field_origins||{};
    COMPANY_FIELDS.forEach(function(path,index){
      var value=values[index],origin=form.company_field_origins[path];
      // A saved explicit report override and all short-term manual entries remain editable.
      if(origin&&origin.mode==='manual')return;
      if(!value)return;
      if(getPath(form,path)!==value){setPath(form,path,value);changed.push(path);}
      form.company_field_origins[path]={mode:'company',company_id:clean(company.Id),value:value};
    });return changed;
  }
  function findFacility(company,row){
    return connectionApi().facility(company,row);
  }

  function reportFacility(source){
    return state.companyError?null:findFacility(findCompany(source),source);
  }
  function sourceItems(row){return window.DFReportAnalysisItems.fromSource(row);}
  function canon(value){
    var n=clean(value).replace(/\s/g,"");
    if(/먼지/i.test(n))return "먼지";if(/매연|링겔만/i.test(n))return "매연";if(/총탄화수소|THC/i.test(n))return "총탄화수소";if(/질소산화물|NOX/i.test(n))return "질소산화물";if(/황산화물|SOX/i.test(n))return "황산화물";if(/일산화탄소|(?:^|\()CO(?:$|\(|\))/i.test(n))return "일산화탄소";
    if(/염화수소/i.test(n))return "염화수소";if(/^염소(?:$|[(:])|^Cl2$/i.test(n))return "염소";if(/플루오린|불소/i.test(n))return "플루오린화합물";if(/암모니아/i.test(n))return "암모니아";if(/황화수소/i.test(n))return "황화수소";if(/사이안화수소|시안화수소/i.test(n))return "사이안화수소";if(/브로민|브롬/i.test(n))return "브로민화합물";if(/폼알데하이드|포름알데하이드|HCHO/i.test(n))return "폼알데하이드";
    if(/구리/i.test(n))return "구리화합물";if(/크로뮴|크롬/i.test(n))return "크로뮴화합물";if(/니켈/i.test(n))return "니켈화합물";if(/아연/i.test(n))return "아연화합물";if(/납/i.test(n))return "납화합물";if(/비소/i.test(n))return "비소화합물";if(/베릴륨/i.test(n))return "베릴륨";if(/카드뮴/i.test(n))return "카드뮴화합물";return clean(value).replace(/\([^)]*\)\s*$/g,"");
  }
  function resultUnit(item){
    var raw=clean(item),m=raw.match(/\(([^)]+)\)\s*$/);if(m)return clean(m[1]);
    var key=canon(item),mass=["먼지","구리화합물","크로뮴화합물","니켈화합물","아연화합물","납화합물","비소화합물","카드뮴화합물","베릴륨"],gas=["총탄화수소","질소산화물","황산화물","일산화탄소","염화수소","염소","플루오린화합물","암모니아","황화수소","사이안화수소","브로민화합물","폼알데하이드"];
    if(mass.indexOf(key)>=0)return "mg/S㎥";
    if(gas.indexOf(key)>=0)return "ppm";
    return "";
  }
  function hasAnyUnit(value){return /(mg\s*\/\s*S|㎎|mg|ppm|ppb|%|％|℃|mmHg|m\/s|㎥|m3|Sm3|S㎥|Nm3|N㎥|kg(?:\/?h)?|g(?:\/?h)?|t(?:\/?h)?|톤(?:\/?h)?|L(?:\/?min|\/h)?|개\/?h|\bm\b)/i.test(clean(value));}
  function hasExpectedUnit(value,unit){
    var v=clean(value),u=clean(unit);if(!v||!u)return false;
    if(u==="m")return /(?:^|\s|\d)m\s*$/i.test(v)&&!/m\s*\/\s*s/i.test(v);
    if(u==="%")return /[%％]/.test(v);
    if(u==="℃")return /℃|°\s*c/i.test(v);
    if(u==="mmHg")return /mm\s*hg/i.test(v);
    if(u==="m/s")return /m\s*\/\s*s/i.test(v);
    if(/^S㎥\//.test(u))return /(?:S\s*(?:㎥|m3)|Sm3)\s*\/(?:min|분)/i.test(v);
    return v.toLowerCase().indexOf(u.toLowerCase())>=0;
  }
  function withUnit(value,unit,keepUnitWhenBlank){var v=clean(value),u=clean(unit);if(!u)return v;if(!v)return keepUnitWhenBlank?u:"";if(hasExpectedUnit(v,u)||hasAnyUnit(v))return v;return v+" "+u;}
  function itemWithUnit(item,unit){var base=canon(item)||clean(item),u=clean(unit)||resultUnit(item);if(!base)return "";if(/\([^)]*\)\s*$/.test(clean(item)))return clean(item);return u?base+"("+u+")":base;}
  function clockText(value){
    var raw=clean(value),normalized=raw.replace(/\s*시\s*/g,":").replace(/\s*분\s*/g,":").replace(/\s*초\s*$/g,""),match=normalized.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?$/),hour,minute,second=null;
    if(match){hour=Number(match[1]);minute=Number(match[2]);if(match[3]!=null)second=Number(match[3]);}
    else{match=normalized.match(/(?:^|\D)(\d{3,6})$/);if(!match)return raw;var digits=match[1];if(digits.length!==3&&digits.length!==4&&digits.length!==6)return raw;hour=Number(digits.slice(0,digits.length===3?1:2));minute=Number(digits.slice(digits.length===6?2:(digits.length===3?1:2),digits.length===6?4:digits.length));if(digits.length===6)second=Number(digits.slice(4));}
    if(hour>23||minute>59||(second!==null&&second>59))return raw;
    return String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0")+(second!==null?":"+String(second).padStart(2,"0"):"");
  }
  function compactResultTime(value,fallbackDate){
    var raw=clean(value).replace(/\r/g,"");if(!raw)return "";
    var stamps=[],stampRe=/(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?|\d{3,4})/g,match;
    while((match=stampRe.exec(raw)))stamps.push({date:match[1]+"."+String(Number(match[2])).padStart(2,"0")+"."+String(Number(match[3])).padStart(2,"0"),time:clockText(match[4])});
    if(stamps.length>=2&&stamps[0].date===stamps[1].date)return stamps[0].date+" "+stamps[0].time+" ~ "+stamps[1].time;
    if(stamps.length===1)return stamps[0].date+" "+stamps[0].time;
    var times=raw.match(/(?:^|[\s~])\d{1,2}\s*:?\s*\d{2}(?=$|[\s~])/g)||[];times=times.map(function(v){return clockText(v);}).filter(Boolean);
    if(times.length>=2){var day=isoDate(fallbackDate);return (day?day.replace(/-/g,".")+" ":"")+times[0]+" ~ "+times[1];}
    return raw.replace(/\s*~\s*/g," ~ ").replace(/[ \t]+/g," ").replace(/\n+/g," / ").trim();
  }
  function formatMethod(value,allowBreak){var text=clean(value).replace(/\s+/g," ").replace(/\s*\(\s*/g," (").replace(/\s*\)\s*/g,")");if(allowBreak&&text.length>18&&/ \(/.test(text))text=text.replace(/ \(/,"\n(");return text;}
  function samplerSignature(name){name=clean(name).replace(/\s*\(서명\)\s*$/g,"");return name?name+" (서명)":"(서명)";}
  function getPath(object,path){return clean(path.split(".").reduce(function(v,key){return v==null?"":v[key];},object));}
  function setPath(object,path,value){var keys=path.split("."),target=object;keys.slice(0,-1).forEach(function(key){if(!target[key]||typeof target[key]!=="object")target[key]={};target=target[key];});target[keys[keys.length-1]]=value;}
  function ensureArrays(form){
    form=form||{};form.requester=form.requester||{};form.general=form.general||{};form.request=form.request||{};form.sampling=form.sampling||{};form.operation=form.operation||{};form.issuer=form.issuer||{};
    form.sampling.prevention_rows=Array.isArray(form.sampling.prevention_rows)&&form.sampling.prevention_rows.length?form.sampling.prevention_rows:[{name:"",target:"",efficiency:"확인불가"}];
    form.sampling.samplers=Array.isArray(form.sampling.samplers)?form.sampling.samplers:clean(form.sampling.samplers).split(/[,\n]/).map(clean).filter(Boolean);
    ["fuel","product","incineration"].forEach(function(key){var rows=Array.isArray(form.operation[key])?form.operation[key]:[];form.operation[key]=rows.length?rows.map(function(row){return typeof row==="object"?Object.assign({amount:"",unit:""},row):{amount:clean(row),unit:""};}):[{amount:"",unit:""}];});
    var materials=Array.isArray(form.operation.material)?form.operation.material:[];form.operation.material=materials.length?materials.map(function(row){return Object.assign({amount:"",type:"",unit:""},row||{});}):[{amount:"",type:"",unit:""}];
    form.results=Array.isArray(form.results)&&form.results.length?form.results:[{item:"",unit:"",limit:"",result:"",time:"",method:"",memo:""}];
    form.results=form.results.map(function(row){row=Object.assign({item:"",unit:"",limit:"",result:"",time:"",method:"",memo:""},row||{});if(!clean(row.unit))row.unit=resultUnit(row.item);return row;});
    return form;
  }

  function commonMethods(){return window.DF_MEASUREMENT_METHODS||null;}
  async function loadCommonMethods(force){var api=commonMethods();if(!api)throw Error("시료채취·분석방법 설정 모듈을 불러오지 못했습니다.");return api.load(!!force);}
  // 그 접수의 분석자료에서 고른 시험방법(예: 염화수소 IC)이 있으면 그 방법의 글자를, 없으면 항목의 글자를 쓴다.
  function commonMethodFor(item,source){var api=commonMethods();if(!api||typeof api.get!=="function")return {};var analysis=source&&source.analysis_data;return (analysis&&typeof api.forAnalysis==="function"?api.forAnalysis(item,analysis):api.get(item))||{};}
  function applyCommonMethod(row,options){
    options=options||{};var configured=commonMethodFor(row.item,options.source||(state.wizard&&state.wizard.source)||null),value=clean(configured.effective_report_method),origin=row.method_origin;
    if(!value)return false;
    if(!options.replaceExisting&&!options.newDraft&&(clean(row.method)||origin&&origin.mode==="manual"))return false;
    row.method=value;row.method_origin={mode:"shared",item_key:clean(configured.analyte_key||configured.item_key||row.item),revision:configured.revision||0,value:value};return true;
  }
  function applyCommonMethods(form,options){var changed=0;(form.results||[]).forEach(function(row){if(applyCommonMethod(row,options))changed++;});return changed;}
  function syncAnalysisResults(form,source,resetIndex){
    if(legacy&&typeof legacy.syncAnalysisResults==='function')return legacy.syncAnalysisResults(form,source,resetIndex);
    if(source?.analysis_data?.values)throw Error('분석값 연동 모듈을 불러오지 못했습니다. 새로고침해주세요.');
    return [];
  }
  function recordResultChanges(w,changes){
    for(const change of changes)recordChange(w,'results.'+change.index+'.result',change.before,change.after,change.item+' 측정값');
  }
  function updateResultField(item,key,value){
    if(key==="item"&&value!==item.item&&item.method_origin&&item.method_origin.mode==="shared"&&item.method===item.method_origin.value){item.method="";delete item.method_origin;}
    if(key==='result'||((key==='item'||key==='unit')&&clean(item[key])!==clean(value)&&clean(item.result)))item.result_origin='manual';
    item[key]=value;
    if(key==='result'&&Object.prototype.hasOwnProperty.call(item,'value'))item.value=value;
    if(key==="method")item.method_origin={mode:"manual"};
    if(key==="item"){if(!clean(item.unit))item.unit=resultUnit(value);applyCommonMethod(item);}
  }

  function draftFromSource(row){
    var api=legacy&&legacy._test;if(api&&typeof api.draftFromSource==="function")return ensureArrays(clone(api.draftFromSource(row)));
    var company=findCompany(row)||{},facility=findFacility(company,row)||{},f=sourceFields(row),date=isoDate(row&&row.measure_date||f.measureDate),items=sourceItems(row);
    return ensureArrays({receipt_no:sourceReceipt(row),requester:{company:sourceCompany(row),address:clean(company.Address),representative:clean(company.Representative),environment_engineer:clean(company.EnvironmentManager)},general:{industry:clean(company.Industry),facility_type:"",grade:clean(company.Grade)},request:{purpose:"자가측정용",stack_name:sourceFacility(row),height:clean(facility.StackHeight),diameter:clean(facility.Diameter||facility.DimensionRaw),stack_type:"",items:items.join(", ")},sampling:{weather:clean(f.weather),temperature:clean(f.airTemp),humidity:clean(f.humidity),pressure:clean(f.locationPressure||f.pressure),wind_direction:clean(f.windDir),wind_speed:clean(f.windSpeed),standard_oxygen:clean(f.stdO2),measured_oxygen:"",flow_before:"",flow_after:"",moisture:"",gas_temperature:"",gas_velocity:"",other:"",prevention_rows:[{name:clean(facility.PreventionFacility||sourceFacility(row)),target:items.join(", "),efficiency:"확인불가"}],date:date,time:[clean(f.totalStart),clean(f.totalEnd)].filter(Boolean).join(" ~ "),samplers:[]},operation:{emission_facility:clean(facility.EmissionFacility),prevention_facility:clean(facility.PreventionFacility||sourceFacility(row))},results:items.map(function(item){return {item:item,unit:resultUnit(item),limit:"",result:"",time:"",method:"",memo:""};}),analysis_period:"",issue_date:"",issuer:{company:"드림포이엔",address:"경기 안양시 만안구 덕천로152번길 25 (안양동) 비동 2005호",phone:"031-420-2156",representative:"하준명"}});
  }


  // Folder history is separate from the annual company catalog. It is kept
  // only for the current actor and folder, and never changes business rows.
  var folderHistory=null,folderHistorySequence=0,baseCatalogOwner=null;
  function currentMonth(now){var d=now?new Date(now):new Date();return new Date(d.getTime()+9*3600000).toISOString().slice(0,7);}
  function activeFolderHistory(){var h=folderHistory;return h&&h.company===state.selectedCompany&&h.owner===(currentUser()&&currentUser().id)&&h.db===database()?h:null;}
  function mergeRows(before,after,key){var by=new Map();(before||[]).forEach(function(row){by.set(clean(row&&row[key]),row);});(after||[]).forEach(function(row){by.set(clean(row&&row[key]),row);});return Array.from(by.values());}
  function resetFolderHistory(key){
    var owner=currentUser()&&currentUser().id,old=folderHistory,month=currentMonth(),safe=(!old||old.owner===owner&&old.db===database())&&(!baseCatalogOwner||baseCatalogOwner.owner===owner&&baseCatalogOwner.db===database());
    function filter(){return {mode:'month',year:Number(month.slice(0,4)),month:Number(month.slice(5,7)),query:'',sort:'recent',page:1};}
    var shell=safe?companyGroups(state).find(function(g){return g.key===key;}):null;
    folderHistory={company:key,shell:shell?{key:key,name:shell.name,company:shell.company}:null,owner:owner,db:database(),generation:++folderHistorySequence,revision:0,filters:{sources:filter(),files:filter()},data:{sources:safe?state.sources.slice():[],reports:safe?state.reports.slice():[],files:safe?state.files.slice():[]},loaded:{},busy:{sources:false,files:false},error:{sources:'',files:''},serial:{sources:0,files:0}};
    return folderHistory;
  }
  function historyData(){var h=activeFolderHistory();return h?h.data:state;}
  function historyKey(filter){return [filter.mode,filter.year,filter.month].join(':');}
  function historyPeriod(filter){
    if(filter.mode==='all')return null;
    var year=Number(filter.year),month=filter.mode==='year'?1:Number(filter.month);
    if(!Number.isInteger(year)||year<1900||year>9998||!Number.isInteger(month)||month<1||month>12)throw Error('조회할 연도·월을 확인해주세요.');
    var start=year+'-'+String(month).padStart(2,'0')+'-01',end=new Date(Date.UTC(year+(filter.mode==='year'?1:0),filter.mode==='year'?0:month,1));
    return {start:start,end:new Date(end.getTime()-86400000).toISOString().slice(0,10),timestampStart:new Date(Date.parse(start+'T00:00:00+09:00')).toISOString(),timestampEnd:new Date(end.getTime()-9*3600000).toISOString()};
  }
  function periodContains(date,filter){var d=isoDate(date);return filter.mode==='all'||!!d&&(filter.mode==='year'?d.slice(0,4)===String(filter.year):d.slice(0,7)===filter.year+'-'+String(filter.month).padStart(2,'0'));}
  function fileStoredDate(file){var d=new Date(file&&file.created_at||file&&file.updated_at||'');return Number.isFinite(d.getTime())?new Date(d.getTime()+9*3600000).toISOString().slice(0,10):'';}
  function historyView(kind,group,lookup){
    var h=activeFolderHistory();group=group||selectedGroup();if(!h||!group)return {rows:[],total:0};
    var filter=h.filters[kind];lookup=lookup||folderLookup();var rows=(kind==='sources'?group.sources:group.files).filter(function(row){return periodContains(kind==='sources'?row.measure_date:fileStoredDate(row),filter);}),q=norm(filter.query),total=rows.length;
    rows=rows.filter(function(row){var parent=kind==='files'?lookup.parent(row.report_id):lookup.report(sourceReceipt(row));return !q||norm([kind==='sources'?sourceReceipt(row):row.source_receipt_no,parent&&parent.report_no,kind==='sources'?sourceFacility(row):parent&&parent.facility_name,row.file_name,kind==='sources'?sourceItems(row).join(' '):''].join(' ')).includes(q);});
    rows=rows.slice().sort(function(a,b){var ar=kind==='sources'?sourceReceipt(a):a.source_receipt_no,br=kind==='sources'?sourceReceipt(b):b.source_receipt_no;var order=clean(kind==='sources'?b.measure_date:b.created_at||b.updated_at).localeCompare(clean(kind==='sources'?a.measure_date:a.created_at||a.updated_at))||clean(br).localeCompare(clean(ar),'ko',{numeric:true})||Number(b.version_no||0)-Number(a.version_no||0)||clean(b.id).localeCompare(clean(a.id));return filter.sort==='oldest'?-order:order;});
    return {rows:rows,total:total};
  }
  function historyPage(kind,group,lookup){var v=historyView(kind,group,lookup),h=activeFolderHistory(),f=h&&h.filters[kind],pages=Math.max(1,Math.ceil(v.rows.length/50)),page=Math.max(1,Math.min(pages,Number(f&&f.page)||1));if(f)f.page=page;return {rows:v.rows.slice((page-1)*50,page*50),total:v.total,matching:v.rows.length,page:page,pages:pages};}
  function historyToolbar(kind){var h=activeFolderHistory(),f=h.filters[kind],basis=kind==='sources'?'측정':'저장';
    return '<div class="rhx-history-tools" data-rhx-history-kind="'+kind+'"><label>'+basis+'기간<select data-history-scope aria-label="'+basis+'기간"><option value="all"'+(f.mode==='all'?' selected':'')+'>전체</option><option value="year"'+(f.mode==='year'?' selected':'')+'>연도별</option><option value="month"'+(f.mode==='month'?' selected':'')+'>월별</option></select></label><label'+(f.mode==='all'?' hidden':'')+' data-history-year-label>연도<input type="number" min="1900" max="9998" data-history-year value="'+f.year+'" aria-label="'+basis+'연도"></label><label'+(f.mode!=='month'?' hidden':'')+' data-history-month-label>월<select data-history-month aria-label="'+basis+'월">'+Array.from({length:12},function(_,i){return '<option value="'+(i+1)+'"'+(f.month===i+1?' selected':'')+'>'+(i+1)+'월</option>';}).join('')+'</select></label><input type="search" data-history-search aria-label="'+(kind==='sources'?'접수자료 검색':'저장 성적서 검색')+'" value="'+attr(f.query)+'" placeholder="'+(kind==='sources'?'접수번호 · 시설명':'접수번호 · 시설명 · 파일명')+'"><select data-history-sort aria-label="'+(kind==='sources'?'접수자료 정렬':'저장 성적서 정렬')+'"><option value="recent"'+(f.sort==='recent'?' selected':'')+'>'+(kind==='sources'?'최근 접수순':'최근 저장순')+'</option><option value="oldest"'+(f.sort==='oldest'?' selected':'')+'>오래된 순</option></select><button type="button" class="rhx-btn" data-history-past>지난 자료 찾기</button><span data-history-count></span><div class="rhx-history-pages"><button type="button" class="rhx-btn" data-history-prev aria-label="이전 페이지">이전</button><span data-history-page></span><button type="button" class="rhx-btn" data-history-next aria-label="다음 페이지">다음</button></div><span data-history-status role="status"></span></div>';
  }
  async function historyPages(ctx,table,columns,decorate){var rows=[];for(var from=0;;from+=1000){if(ctx.assertCurrent)ctx.assertCurrent();requireReportContext(ctx);var q=ctx.db.from(table).select(columns);if(decorate)q=decorate(q);var result=await q.range(from,from+999);requireReportContext(ctx);if(ctx.assertCurrent)ctx.assertCurrent();if(result.error)throw result.error;var part=result.data||[];rows.push.apply(rows,part);if(part.length<1000)return rows;}}
  async function historyByIds(ctx,table,column,values,columns){var keys=Array.from(new Set(values.map(clean).filter(Boolean))),out=[];for(var start=0;start<keys.length;start+=100){var batch=keys.slice(start,start+100);var part=await historyPages(ctx,table,columns||'*',function(q){return q.in(column,batch).is('archived_at',null).order('id',{ascending:true});});out.push.apply(out,part);}return out;}
  async function loadFolderPeriod(kind,force){
    var h=activeFolderHistory();if(!h||state.wizard)return;var key=historyKey(h.filters[kind]);if(!force&&h.loaded[kind]===key)return;
    var serial=++h.serial[kind],revision=h.revision,period=null,filter=clone(h.filters[kind]),ctx=reportReadContext(),company=state.selectedCompany,root=byId('dfMeasurementReportApp'),view=document.getElementById('dfViewMeasurementReports');
    var current=function(){return activeFolderHistory()===h&&state.selectedCompany===company&&h.serial[kind]===serial&&h.revision===revision&&historyKey(h.filters[kind])===key&&!state.wizard&&root===byId('dfMeasurementReportApp')&&(!view||!view.hidden);};
    ctx.assertCurrent=function(){if(!current()){ctx.cancelled=true;throw Error('조회 화면이 변경되어 이전 조회를 중단했습니다.');}};
    h.busy[kind]=true;h.error[kind]='';paintHistoryStatus(kind);
    try{
      period=historyPeriod(filter);var sources=[],reports=[],files=[],removeReports=new Set(),removeFiles=new Set();
      function belongs(row){var g=selectedGroup(),c=connectionApi().company(sourceCompanies(),row);return g&&g.company?!!c&&clean(c.Id)===clean(g.company.Id):sourceKey(row)===company;}
      if(kind==='sources'){
        sources=await historyPages(ctx,SOURCE_TABLE,SOURCE_LIST_COLUMNS,function(q){if(period)q=q.gte('measure_date',period.start).lte('measure_date',period.end);return q.order('measure_date',{ascending:false}).order('receipt_no',{ascending:false});});
        sources=sources.map(sourceListRow);
        sources=sources.filter(function(row){return !row.hidden&&!sourceDeleted(row)&&!retired(row);});
        // Resolve companies by the same exact IDs/unique aliases as the annual list before fetching parents.
        var connections=connectionApi(),catalog=sourceCompanies(),resolve=connections.resolver?connections.resolver(catalog):null,selected=selectedGroup(),selectedCompany=selected&&selected.company;
        var companyMatches=function(row){var c=resolve?resolve.company(row):connections.company(catalog,row);return selectedCompany?!!c&&clean(c.Id)===clean(selectedCompany.Id):sourceKey(row)===company;};
        sources=sources.filter(companyMatches);
        var priorReceipts=new Set(h.data.sources.filter(function(row){return periodContains(row.measure_date,filter)&&companyMatches(row);}).map(sourceReceipt).concat(sources.map(sourceReceipt)));
        h.data.reports.forEach(function(row){if(priorReceipts.has(clean(row.source_receipt_no||row.report_no)))removeReports.add(clean(row.id));});
        reports=await historyByIds(ctx,REPORT_TABLE,'source_receipt_no',Array.from(priorReceipts),'*');
        reports.forEach(function(row){removeReports.add(clean(row.id));});
        files=await historyByIds(ctx,FILE_TABLE,'report_id',reports.map(function(row){return row.id;}),FILE_LIST_COLUMNS);
      }else{
        files=await historyPages(ctx,FILE_TABLE,FILE_LIST_COLUMNS,function(q){if(period)q=q.gte('created_at',period.timestampStart).lt('created_at',period.timestampEnd);return q.is('archived_at',null).order('created_at',{ascending:false}).order('id',{ascending:true});});
        var connections=connectionApi(),catalog=sourceCompanies(),resolve=connections.resolver?connections.resolver(catalog):null,selected=selectedGroup(),selectedCompany=selected&&selected.company;
        function resolvedCompany(row){return resolve?resolve.company(row):connections.company(catalog,row);}
        function parentMatches(row){var c=resolvedCompany(row);return selectedCompany?!!c&&clean(c.Id)===clean(selectedCompany.Id):sourceKey(row)===company;}
        // Resolve missing/ambiguous file associations from small parent metadata first.
        // Full forms are loaded only for exact parents of this company.
        // Immutable file associations may be older than a repaired parent report.
        // The fresh parent ID is authoritative; file company text never discards a candidate.
        h.data.files.forEach(function(row){if(periodContains(fileStoredDate(row),filter)&&parentMatches(reportForFile(row)||row))removeReports.add(clean(row.report_id));});
        var parentKeys=files.map(function(row){return row.report_id;}).concat(Array.from(removeReports));
        var parents=await historyByIds(ctx,REPORT_TABLE,'id',parentKeys,'id,source_receipt_no,report_no,company_id,company_name,facility_id,facility_name,measurement_date,report_year,status,updated_at,archived_at');
        parents=parents.filter(parentMatches);var parentIds=new Set(parents.map(function(row){return clean(row.id);}));
        parents.forEach(function(row){removeReports.add(clean(row.id));});
        reports=await historyByIds(ctx,REPORT_TABLE,'id',Array.from(parentIds),'*');
        // Fetch all versions for these parents so a historical version never becomes a false latest version.
        files=await historyByIds(ctx,FILE_TABLE,'report_id',reports.map(function(row){return row.id;}),FILE_LIST_COLUMNS);
      }
      requireReportContext(ctx);if(!current())return;
      if(kind==='sources')h.data.sources=h.data.sources.filter(function(row){return !periodContains(row.measure_date,filter)||!companyMatches(row);});
      h.data.sources=mergeRows(h.data.sources,sources,'receipt_no');h.data.reports=mergeRows(h.data.reports.filter(function(row){return !removeReports.has(clean(row.id));}),reports.filter(function(row){return !retired(row);}),'id');h.data.files=mergeRows(h.data.files.filter(function(row){return !removeReports.has(clean(row.report_id));}),files,'id').filter(function(row){return !row.archived_at&&!retiredFile(row);});h.loaded[kind]=key;
      if(!state.wizard)refreshHistoryRows();
    }catch(error){if(current())h.error[kind]=migrationMessage(error);}
    finally{if(folderHistory===h&&h.serial[kind]===serial){h.busy[kind]=false;if(ctx.cancelled||h.revision!==revision)delete h.loaded[kind];var visible=activeFolderHistory()===h&&!state.wizard&&(!view||!view.hidden);if(visible){paintHistoryStatus(kind);if((ctx.cancelled||h.revision!==revision)&&!h.error[kind]&&h.loaded[kind]!==historyKey(h.filters[kind]))Promise.resolve().then(function(){if(activeFolderHistory()===h&&!state.wizard&&!h.busy[kind]&&!h.error[kind])loadFolderPeriod(kind);});}}}
  }
  function paintHistoryStatus(kind){var h=activeFolderHistory(),bar=byId('dfMeasurementReportApp')?.querySelector('[data-rhx-history-kind="'+kind+'"]');if(!h||!bar)return;var status=bar.querySelector('[data-history-status]');status.textContent=h.busy[kind]?'불러오는 중…':h.error[kind]||'';status.classList.toggle('error',!!h.error[kind]);}
  function rememberReport(row){if(!row)return;var h=activeFolderHistory();if(h){h.revision++;h.data.reports=mergeRows(h.data.reports,[row],'id');}if(Number(row.report_year)===Number(state.year)||state.reports.some(function(r){return clean(r.id)===clean(row.id);}))state.reports=mergeRows(state.reports,[row],'id');}
  function rememberFile(row){if(!row)return;var h=activeFolderHistory();if(h){h.revision++;h.data.files=mergeRows(h.data.files,[row],'id');}if(Number(row.report_year)===Number(state.year))state.files=mergeRows(state.files,[row],'id');}
  function forgetFile(id){state.files=state.files.filter(function(row){return clean(row.id)!==clean(id);});var h=activeFolderHistory();if(h){h.revision++;h.data.files=h.data.files.filter(function(row){return clean(row.id)!==clean(id);});}}
  function bindHistoryTools(){var root=byId('dfMeasurementReportApp'),h=activeFolderHistory();if(!root||!h)return;
    root.querySelectorAll('[data-rhx-history-kind]').forEach(function(bar){var kind=bar.dataset.rhxHistoryKind,f=h.filters[kind],scope=bar.querySelector('[data-history-scope]'),year=bar.querySelector('[data-history-year]'),month=bar.querySelector('[data-history-month]'),input=bar.querySelector('[data-history-search]');
      function change(){var candidate={mode:scope.value,year:Number(year.value),month:Number(month.value)};try{historyPeriod(candidate);}catch(error){h.error[kind]=error.message;paintHistoryStatus(kind);return;}if(historyKey(candidate)===historyKey(f)&&(h.busy[kind]||h.loaded[kind]===historyKey(f))){h.error[kind]='';paintHistoryStatus(kind);return;}f.mode=candidate.mode;f.year=candidate.year;f.month=candidate.month;f.page=1;bar.querySelector('[data-history-year-label]').hidden=f.mode==='all';bar.querySelector('[data-history-month-label]').hidden=f.mode!=='month';refreshHistoryRows();loadFolderPeriod(kind,true);}
      scope.onchange=year.onchange=month.onchange=change;year.onblur=change;year.onkeydown=function(event){if(event.key==='Enter'){event.preventDefault();change();}};
      input.oninput=function(){f.query=input.value;f.page=1;refreshHistoryRows();};input.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();f.query=input.value;f.page=1;refreshHistoryRows();}};
      bar.querySelector('[data-history-sort]').onchange=function(e){f.sort=e.target.value;f.page=1;refreshHistoryRows();};
      bar.querySelector('[data-history-prev]').onclick=function(){f.page=Math.max(1,(f.page||1)-1);refreshHistoryRows();};bar.querySelector('[data-history-next]').onclick=function(){f.page=(f.page||1)+1;refreshHistoryRows();};
      bar.querySelector('[data-history-past]').onclick=function(){f.mode='all';f.page=1;scope.value='all';bar.querySelector('[data-history-year-label]').hidden=true;bar.querySelector('[data-history-month-label]').hidden=true;refreshHistoryRows();loadFolderPeriod(kind,true);input.focus();};
    });
  }
  function prepareFolderResources(h){
    if(!h||h.resources||!templateManager()||!templateManager().load)return;
    var ctx=reportReadContext();
    h.resources=Promise.all([loadCompanyBasics(),ensureTemplates()]).then(function(){
      requireReportContext(ctx);
      h.resourcesReady=true;
      if(activeFolderHistory()!==h||state.wizard)return;
      var host=byId("rhxTemplateHost"),group=selectedGroup();if(!host||!group)return;
      host.innerHTML=templateSection(group);
      templateManager().bindSection(byId("dfMeasurementReportApp"),group);
      refreshHistoryRows();
    }).catch(function(error){
      var host=byId("rhxTemplateHost");
      if(activeFolderHistory()===h&&!state.wizard&&host)host.textContent=clean(error.message||error);
    });
  }
  async function openCompanyFolder(key){state.selectedCompany=key;state.wizard=null;resetFolderHistory(key);renderCompanyFolder();await Promise.all([loadFolderPeriod('sources'),loadFolderPeriod('files')]);}

  function reportForReceipt(receipt){return historyData().reports.filter(function(row){return !row.archived_at&&clean(row.source_receipt_no||row.report_no)===clean(receipt);}).sort(function(a,b){return clean(b.updated_at).localeCompare(clean(a.updated_at));})[0]||null;}
  function filesForReport(reportId){return historyData().files.filter(function(row){return !row.archived_at&&String(row.report_id)===String(reportId);}).sort(function(a,b){return Number(b.version_no||0)-Number(a.version_no||0)||clean(b.updated_at).localeCompare(clean(a.updated_at));});}
  function latestFile(reportId){return filesForReport(reportId)[0]||null;}
  function sourceKey(row){var c=findCompany(row);return clean(c&&c.Id)||clean(sourceFields(row).companyDbId)||"name:"+norm(sourceCompany(row));}
  function reportKey(row){var c=findCompany(row);return clean(c&&c.Id)||clean(row&&row.company_id)||"name:"+norm(row&&row.company_name);}
  function companyGroups(data){
    data=data||state;
    // Search rebuilds from the current rows, but resolves each company/receipt
    // through one local index instead of repeating full-array lookups per row.
    var companies=data===state&&state.companyBasics?(state.companyBasics.filter(function(row){return row.active!==false;}).map(function(row){
      return {Id:row.legacy_id||row.id,OnlineId:row.id,Name:row.name,Address:row.address,HalfyearProfile:row.halfyear_profile};
    })):sourceCompanies(),byId=new Map(),byName=new Map(),nameCounts=new Map(),reportsById=new Map(),savedReceipts=new Set(),map=new Map(),groupsByName=new Map();
    function add(index,key,row){if(!key)return;var list=index.get(key);if(!list)index.set(key,[row]);else list.push(row);}
    companies.forEach(function(c){
      Array.from(new Set([clean(c.Id),clean(c.OnlineId)])).forEach(function(key){add(byId,key,c);});
      Array.from(new Set([norm(c.Name),norm(companyDisplayName(c))])).forEach(function(key){add(byName,key,c);});
      var key=norm(c.Name);nameCounts.set(key,(nameCounts.get(key)||0)+1);
    });
    function companyFor(row){var f=typeof row==='string'?{}:sourceFields(row),name=typeof row==='string'?row:sourceCompany(row),key=clean(row&&typeof row==='object'&&row.company_id||f.companyDbId),matches=key?byId.get(key):byName.get(norm(name));return matches&&matches.length===1?matches[0]:null;}
    data.reports.forEach(function(row){var key=String(row.id);if(!reportsById.has(key))reportsById.set(key,row);if(!row.archived_at)savedReceipts.add(clean(row.source_receipt_no||row.report_no));});
    function ensure(key,name,company){
      var normalized=norm(name),uniqueName=nameCounts.get(normalized)===1,matches=(groupsByName.get(normalized)||[]).filter(function(g){return normalized&&(g.key===key||uniqueName&&(g.key.indexOf('name:')===0||key.indexOf('name:')===0));}),same=matches.length===1?matches[0]:null;
      if(same){if(!same.company&&company)same.company=company;return same;}
      if(!map.has(key)){var created={key:key,name:clean(name)||'업체명 미입력',company:company||null,sources:[],reports:[],files:[]};map.set(key,created);add(groupsByName,norm(created.name),created);}
      var g=map.get(key);if(!g.company&&company)g.company=company;return g;
    }
    data.sources.filter(function(row){return !retired(row);}).forEach(function(row){var c=companyFor(row),key=clean(c&&c.Id)||clean(sourceFields(row).companyDbId)||'name:'+norm(sourceCompany(row));ensure(key,companyDisplayName(c)||sourceCompany(row),c).sources.push(row);});
    data.reports.filter(function(row){return !retired(row);}).forEach(function(row){var c=companyFor(row),key=clean(c&&c.Id)||clean(row&&row.company_id)||'name:'+norm(row&&row.company_name);ensure(key,companyDisplayName(c)||row.company_name,c).reports.push(row);});
    data.files.filter(function(file){return !retired(reportsById.get(String(file&&file.report_id))||file);}).forEach(function(file){var report=reportsById.get(String(file.report_id));if(report){var c=companyFor(report),key=clean(c&&c.Id)||clean(report.company_id)||'name:'+norm(report.company_name);ensure(key,companyDisplayName(c)||report.company_name,c).files.push(file);}});
    return Array.from(map.values()).map(function(g){
      g.sources.sort(function(a,b){return clean(b.measure_date).localeCompare(clean(a.measure_date))||sourceReceipt(a).localeCompare(sourceReceipt(b),'ko',{numeric:true});});
      var dates=g.files.map(function(x){return x.updated_at||x.created_at;}).concat(g.reports.map(function(x){return x.updated_at;}),g.sources.map(function(x){return x.updated_at||x.measure_date;})).filter(Boolean).sort();g.modified=dates.length?dates[dates.length-1]:'';
      g.unwritten=g.sources.filter(function(row){return !savedReceipts.has(sourceReceipt(row));}).length;
      g.searchText=norm([g.name,g.company&&g.company.Address,g.sources.map(sourceFacility).join(' ')].join(' '));return g;
    }).sort(function(a,b){return a.name.localeCompare(b.name,'ko',{numeric:true,sensitivity:'base'});});
  }
  function selectedGroup(){var h=activeFolderHistory(),g=companyGroups(historyData()).find(function(g){return g.key===state.selectedCompany;});return g||h&&h.shell&&Object.assign({},h.shell,{sources:[],reports:[],files:[]})||null;}
  function yearOptions(year){var now=new Date().getFullYear(),values=[];for(var y=Math.max(now+2,year);y>=Math.min(2022,year);y--)values.push('<option value="'+y+'"'+(y===year?' selected':'')+'>'+y+'년</option>');return values.join("");}

  var listLoad=null;
  function loadData(force){
    var root=byId("dfMeasurementReportApp");if(!root)return;
    var ctx,year=state.year,previous=listLoad;
    try{ctx=reportReadContext();}
    catch(error){root.innerHTML='<div class="rhx-error">'+esc(error.message||error)+'</div>';return;}
    if(previous&&previous.db===ctx.db&&previous.userId===ctx.userId&&previous.year===year)return previous.promise;
    if(state.loaded&&!force&&baseCatalogOwner&&baseCatalogOwner.owner===ctx.userId&&baseCatalogOwner.db===ctx.db&&baseCatalogOwner.year===year){render();return;}
    state.loading=true;state.error="";state.loaded=false;
    if(baseCatalogOwner&&(baseCatalogOwner.owner!==ctx.userId||baseCatalogOwner.db!==ctx.db)){
      state.selectedCompany="";state.wizard=null;folderHistory=null;
      state.sources=[];state.reports=[];state.files=[];state.companyBasics=null;state.facilityBasics=null;
    }
    templateLoad=null;
    root.innerHTML='<div class="rhx-loading"><span></span><b>업체별 성적서 목록을 불러오는 중입니다.</b></div>';
    var load={db:ctx.db,userId:ctx.userId,year:year};listLoad=load;
    ctx.assertCurrent=function(){if(listLoad!==load||state.year!==year)throw Error("조회 연도가 변경되었습니다.");};
    load.promise=(async function(){
      try{
        var start=year+"-01-01",end=year+"-12-31",settled=await Promise.allSettled([
          historyPages(ctx,SOURCE_TABLE,SOURCE_LIST_COLUMNS,function(q){return q.gte("measure_date",start).lte("measure_date",end).order("measure_date",{ascending:false}).order("receipt_no",{ascending:true});}),
          historyPages(ctx,REPORT_TABLE,REPORT_LIST_COLUMNS,function(q){return q.eq("report_year",year).is("archived_at",null).order("updated_at",{ascending:false}).order("id",{ascending:true});}),
          historyPages(ctx,FILE_TABLE,FILE_LIST_COLUMNS,function(q){return q.eq("report_year",year).is("archived_at",null).order("updated_at",{ascending:false}).order("id",{ascending:true});}),
          historyPages(ctx,"companies",COMPANY_LIST_COLUMNS,function(q){return q.order("id",{ascending:true});})
        ]);
        requireReportContext(ctx);ctx.assertCurrent();
        for(var i=0;i<3;i++)if(settled[i].status==="rejected")throw settled[i].reason;
        state.sources=settled[0].value.map(sourceListRow).filter(function(row){return !row.hidden&&!sourceDeleted(row)&&!retired(row);});
        if(commonMethods()&&commonMethods().registerCatalog)commonMethods().registerCatalog(state.sources.flatMap(sourceItems));
        var parents=new Map(settled[1].value.map(function(row){return [row.id,row];}));
        state.reports=settled[1].value.filter(function(row){return !retired(row);}).map(reportListRow);
        state.files=settled[2].value.filter(function(file){return !retired(parents.get(file.report_id)||file);});
        state.companyError="";
        if(settled[3].status==="fulfilled"){
          state.companyBasics=settled[3].value.map(function(row){return Object.assign(row,{halfyear_profile:{company_name:row.list_name}});});state.facilityBasics=[];
        }else{state.companyError='최신 업체정보 조회 실패: '+clean(settled[3].reason?.message||settled[3].reason);}
        baseCatalogOwner={owner:ctx.userId,db:ctx.db,year:year};state.loaded=true;
        diag("info","HWPX 성적서 목록 조회 완료","접수 "+state.sources.length+"건 / 작성본 "+state.reports.length+"건 / 파일 "+state.files.length+"건");render();
      }catch(error){
        if(listLoad!==load||ctx.db!==database()||ctx.userId!==currentUser()?.id)return;
        state.error=migrationMessage(error);root.innerHTML='<div class="rhx-error"><b>성적서 자료를 불러오지 못했습니다.</b><p>'+esc(state.error)+'</p><button class="rhx-btn" id="rhxRetry">다시 시도</button></div>';
        if(byId("rhxRetry"))byId("rhxRetry").onclick=function(){loadData(true);};
        diag("error","HWPX 성적서 조회 실패",error&&error.message||error);
      }finally{if(listLoad===load){listLoad=null;state.loading=false;}}
    })();
    return load.promise;
  }

  function render(){if(state.wizard)return renderWizard();if(state.selectedCompany)return renderCompanyFolder();renderFolderList();}
  function renderFolderList(){permissionPaint();
    var root=byId("dfMeasurementReportApp");if(!root)return;var all=companyGroups(),q=norm(state.query),groups=all.filter(function(g){return !q||g.searchText.indexOf(q)>=0;});
    var totalSources=all.reduce(function(n,g){return n+g.sources.length;},0),totalFiles=all.reduce(function(n,g){return n+g.files.length;},0);
    root.innerHTML=[
      '<div class="rhx-page"><header class="rhx-titlebar"><div><h1>성적서작성</h1><p>접수자료를 선택하고 누락값만 입력한 뒤, 원본 양식 그대로 HWPX를 생성합니다.</p></div><div class="rhx-actions"><button class="rhx-btn" id="rhxBrandYear">이 연도 표준·직인 일괄 적용</button><button class="rhx-btn" id="rhxRefresh">새로고침</button></div></header>',
      '<div class="rhx-commandbar"><label>연도<select id="rhxYear">',yearOptions(state.year),'</select></label><label class="rhx-search">업체 찾기<input id="rhxSearch" type="search" value="',attr(state.query),'" placeholder="업체명 · 주소 · 시설명"></label><button class="rhx-btn" id="rhxSearchClear">전체보기</button><div class="rhx-counts"><span>업체 <b>',all.length,'</b></span><span>접수 <b>',totalSources,'</b></span><span>저장파일 <b>',totalFiles,'</b></span></div></div>',
      '<div class="rhx-explorer"><div class="rhx-explorer-head rhx-folder-columns"><span>이름</span><span>접수자료</span><span>저장파일</span><span>작성상태</span><span>수정한 날짜</span></div><div class="rhx-explorer-body" id="rhxFolderResults">',
      folderRowsHtml(groups),
      '</div></div><footer class="rhx-helpbar">업체 폴더는 업체명 가나다순으로 정렬됩니다. 기존 일정·시료채취·LAB 자료는 변경하지 않습니다.</footer></div>'
    ].join("");
    byId("rhxYear").onchange=function(e){state.year=Number(e.target.value);state.selectedCompany="";state.loaded=false;saveFilters();loadData(true);};
    var search=byId("rhxSearch"),refreshSearch=bindFolderSearch(search);
    byId("rhxSearchClear").onclick=function(){search.value="";refreshSearch();};byId("rhxRefresh").onclick=function(){state.loaded=false;loadData(true);};byId("rhxBrandYear").onclick=function(){applyReportBranding(latestBrandingCandidates(state.reports),this);};
    bindFolderRows();
  }

  function folderRowsHtml(groups){return groups.length?groups.map(function(g){var done=g.sources.length-g.unwritten,status=g.unwritten?'<span class="rhx-state wait">미작성 '+g.unwritten+'건</span>':'<span class="rhx-state done">작성자료 있음</span>';return '<button type="button" class="rhx-folder-row rhx-folder-columns" data-rhx-company="'+attr(g.key)+'"><span class="rhx-name"><i class="rhx-folder-icon"></i><span><b>'+esc(g.name)+'</b><small>'+esc(g.company&&g.company.Address||"업체현황 주소 미등록")+'</small></span></span><span>'+g.sources.length+'건</span><span>'+g.files.length+'개</span><span>'+status+(done?'<small> 작성본 '+done+'건</small>':'')+'</span><span>'+esc(formatDateTime(g.modified))+'</span></button>';}).join(""):'<div class="rhx-empty">조건에 맞는 업체 폴더가 없습니다.</div>';}
  function bindFolderRows(){
    var body=byId("rhxFolderResults");if(!body)return;
    body.querySelectorAll("[data-rhx-company]").forEach(function(button){button.onclick=function(){openCompanyFolder(button.dataset.rhxCompany);};});
  }
  function refreshFolderResults(input){
    // Ignore work queued by a search field after the user has opened a folder/editor.
    if(input&&byId("rhxSearch")!==input)return;
    var body=byId("rhxFolderResults");if(!body||state.selectedCompany||state.wizard)return;
    var q=norm(state.query),groups=companyGroups().filter(function(g){return !q||g.searchText.indexOf(q)>=0;});
    body.innerHTML=folderRowsHtml(groups);bindFolderRows();
  }
  function bindFolderSearch(input){
    var pending=0,composing=false,useFrame=typeof window.requestAnimationFrame==='function'&&typeof window.cancelAnimationFrame==='function';
    function cancel(){if(!pending)return;if(useFrame)window.cancelAnimationFrame(pending);else clearTimeout(pending);pending=0;}
    function current(){return byId('rhxSearch')===input&&!state.selectedCompany&&!state.wizard;}
    function remember(){state.query=input.value;saveFilters();}
    function refresh(){cancel();if(!current())return;remember();refreshFolderResults(input);}
    function changed(event){
      cancel();if(!current())return;remember();
      if(composing||event&&event.isComposing)return;
      var run=function(){pending=0;if(current())refreshFolderResults(input);};
      pending=useFrame?window.requestAnimationFrame(run):setTimeout(run,0);
    }
    input.addEventListener('compositionstart',function(){composing=true;cancel();});
    input.addEventListener('compositionend',function(){composing=false;refresh();});
    input.oninput=changed;input.addEventListener('search',refresh);
    input.onkeydown=function(event){if(event.key==='Enter'&&!composing&&!event.isComposing){event.preventDefault();refresh();}};
    return refresh;
  }

  function sourceStatus(row,report,lookup){
    if(!report)return '<span class="rhx-state wait">작성 전</span>';var files=lookup?lookup.files(report.id):filesForReport(report.id),latest=files[0];if(!latest)return '<span class="rhx-state active">입력 저장</span>';if(report.status==="issued")return '<span class="rhx-state done">'+(isReference(report.form_data)?"참고용 완료":"발급완료")+'</span>';if(latest.file_role==="revised")return '<span class="rhx-state revised">수정본 보관</span>';return '<span class="rhx-state generated">HWPX 생성</span>';
  }
  function returnToParent(company){
    if(!navigation.canLeave())return;
    wizardRequest++;
    if(window.DF_NAVIGATION_GUARD?.backTo('measurement-reports',company?'company:'+company:'folders'))return;
    state.wizard=null;state.selectedCompany=company;
    if(company)renderCompanyFolder();else renderFolderList();
    window.DF_NAVIGATION_GUARD?.changed({replace:true});
  }
  function folderLookup(){
    var data=historyData(),companies=sourceCompanies(),connections=connectionApi(),resolved=connections.resolver?connections.resolver(companies):null,reportsByReceipt=new Map(),reportsById=new Map(),filesByReport=new Map();
    data.reports.forEach(function(row){
      if(!reportsById.has(String(row.id)))reportsById.set(String(row.id),row);
      if(row.archived_at)return;
      var receipt=clean(row.source_receipt_no||row.report_no),prior=reportsByReceipt.get(receipt);
      if(!prior||clean(row.updated_at).localeCompare(clean(prior.updated_at))>0)reportsByReceipt.set(receipt,row);
    });
    data.files.forEach(function(file){if(file.archived_at)return;var key=String(file.report_id),list=filesByReport.get(key);if(!list)filesByReport.set(key,[file]);else list.push(file);});
    filesByReport.forEach(function(list){list.sort(function(a,b){return Number(b.version_no||0)-Number(a.version_no||0)||clean(b.updated_at).localeCompare(clean(a.updated_at));});});
    return {report:function(receipt){return reportsByReceipt.get(clean(receipt))||null;},parent:function(id){return reportsById.get(String(id))||null;},files:function(id){return filesByReport.get(String(id))||[];},company:function(row){return resolved?resolved.company(row):connections.company(companies,row);},facility:function(row){var c=resolved?resolved.company(row):connections.company(companies,row);return resolved?resolved.facility(c,row):connections.facility(c,row);}};
  }
  function sourceRowsHtml(rows,lookup){return rows.length?rows.map(function(row){var receipt=sourceReceipt(row),report=lookup.report(receipt),latest=report&&lookup.files(report.id)[0];return '<div class="rhx-detail-row rhx-source-columns"><span>'+esc(row.measure_date||"-")+'</span><span><b>'+esc(receipt||"접수번호 없음")+'</b></span><span><button type="button" class="rhx-facility-link" data-rhx-write="'+attr(receipt)+'" title="성적서 작성·수정">'+esc(sourceFacility(row)||"시설명 미입력")+'</button></span><span>'+esc(sourceItems(row).join(", ")||"항목 미입력")+'</span><span>'+sourceStatus(row,report,lookup)+'</span><span>'+esc(formatDateTime(latest&&latest.updated_at||report&&report.updated_at||row.updated_at))+'</span><span class="rhx-actions">'+(!lookup.facility(row)||isReference(report&&report.form_data)?'<button class="rhx-btn" data-rhx-reference="'+attr(receipt)+'">참고용(단기)</button>':'')+(report?'<button class="rhx-btn" data-rhx-complete="'+attr(report.id)+'">'+(isReference(report.form_data)?(report.status==="issued"?"참고용 완료 확인":"참고용 작성완료"):(report.status==="issued"?"반기보고서 갱신":"작성완료·반기 반영"))+'</button>':'')+'</span></div>';}).join(""):'<div class="rhx-empty">이 연도의 접수자료가 없습니다.</div>';}
  function storedRowsHtml(rows,lookup){return rows.length?rows.map(function(file){var report=lookup.parent(file.report_id);return '<div class="rhx-detail-row rhx-file-columns"><span class="rhx-file-name"><i class="rhx-doc-icon">한</i><b>'+esc(file.file_name)+'</b></span><span>'+esc(file.source_receipt_no||report&&report.report_no||"-")+'</span><span>'+(file.file_role==="generated"?'<span class="rhx-state generated">자동생성</span>':file.file_role==="pdf"?'<span class="rhx-state active">PDF</span>':'<span class="rhx-state revised">한글 수정본</span>')+'</span><span>v'+Number(file.version_no||1)+'</span><span>'+formatBytes(file.file_size)+'</span><span>'+esc(formatDateTime(file.created_at||file.updated_at))+'</span><span class="rhx-actions"><button class="rhx-btn" data-rhx-preview-file="'+attr(file.id)+'">미리보기</button><button class="rhx-btn" data-rhx-print-file="'+attr(file.id)+'">인쇄</button><button class="rhx-btn" data-rhx-download-file="'+attr(file.id)+'">다운로드</button>'+(fileExtension(file.file_name)===".hwpx"&&lookup.files(file.report_id)[0]===file?'<button class="rhx-btn" data-rhx-brand-file="'+attr(file.id)+'">표준·직인 적용</button>':'')+'<button class="rhx-btn danger" data-rhx-archive-file="'+attr(file.id)+'" title="이 버전 삭제">삭제</button></span></div>';}).join(""):'<div class="rhx-empty">저장된 성적서 파일이 없습니다.</div>';}
  function renderCompanyFolder(){permissionPaint();
    var root=byId("dfMeasurementReportApp");if(!activeFolderHistory())resetFolderHistory(state.selectedCompany);var g=selectedGroup();if(!root||!g){state.selectedCompany="";renderFolderList();return;}
    var lookup=folderLookup(),sv=historyPage("sources",g,lookup),fv=historyPage("files",g,lookup);
    root.innerHTML=[
      '<div class="rhx-page"><header class="rhx-titlebar"><div class="rhx-breadcrumb"><button type="button" class="rhx-back" id="rhxFolderBack">← 업체 목록</button><h1><i class="rhx-folder-icon open"></i>',esc(g.name),'</h1><p>',esc(g.company&&g.company.Address||"업체현황 주소 미등록"),'</p></div><div class="rhx-actions"><button class="rhx-btn" id="rhxBrandCompany">업체 표준·직인 일괄 적용</button><button class="rhx-btn" id="rhxFolderRefresh">새로고침</button></div></header>',
      '<div id="rhxTemplateHost">',templateManager()&&templateManager().load&&!activeFolderHistory().resourcesReady?'<p role="status">시설별 기준 양식을 불러오는 중입니다.</p>':templateSection(g),'</div>',
      '<section class="rhx-section"><header><div><h2>접수자료</h2></div></header>',historyToolbar("sources"),'<div class="rhx-detail-table"><div class="rhx-detail-head rhx-source-columns"><span>측정일</span><span>접수번호 / 발급번호</span><span>시설명</span><span>측정항목</span><span>상태</span><span>수정한 날짜</span><span>작업</span></div>',
      '<div id="rhxSourceRows">',sourceRowsHtml(sv.rows,lookup),'</div>',
      '</div></section>',
      '<section class="rhx-section"><header><div><h2>저장된 성적서 파일</h2></div><div class="rhx-bulk-controls"><label>받을 파일<select id="rhxBulkScope"><option value="latest">기간 내 최신 HWPX</option><option value="all">기간 내 모든 HWPX 버전</option></select></label><button type="button" class="rhx-btn" id="rhxBulkDownload">한글 합본 다운로드</button><span id="rhxBulkStatus" role="status" aria-live="polite"></span></div></header>',historyToolbar("files"),'<details class="rhx-revision-upload"><summary>수정한 파일 보관</summary><label class="rhx-upload-pick">연결 접수<select id="rhxUploadReport"><option value="">선택</option>',g.reports.map(function(r){return '<option value="'+attr(r.id)+'">'+esc(r.report_no||r.source_receipt_no||"접수번호 없음")+'</option>';}).join(""),'</select></label>',
      '<div class="rhx-drop" id="rhxDropZone"><input id="rhxFileInput" type="file" accept=".hwpx,.hwp,.pdf" multiple hidden><strong>수정한 HWPX 파일을 여기에 끌어놓으세요.</strong><span>또는 클릭하여 파일 선택 · HWPX/HWP/PDF · 파일당 최대 50MB</span><span>HWPX는 표준 워터마크·직인을 적용해 저장합니다. HWP·PDF는 업로드한 파일 그대로 보관합니다.</span></div></details>',
      '<div class="rhx-detail-table"><div class="rhx-detail-head rhx-file-columns"><span>파일 이름</span><span>접수번호</span><span>구분</span><span>버전</span><span>크기</span><span>저장일</span><span>작업</span></div>',
      '<div id="rhxStoredRows">',storedRowsHtml(fv.rows,lookup),'</div>',
      '</div></section></div>'
    ].join("");
    byId("rhxFolderBack").onclick=function(){returnToParent("");};byId("rhxFolderRefresh").onclick=function(){Promise.all([loadFolderPeriod("sources",true),loadFolderPeriod("files",true)]);};byId("rhxBrandCompany").onclick=function(){applyReportBranding(latestBrandingCandidates(g.reports),this);};
    bindHistoryTools();refreshHistoryRows();var h=activeFolderHistory();if(templateManager()&&(!templateManager().load||h.resourcesReady))templateManager().bindSection(root,g);prepareFolderResources(h);Promise.resolve().then(function(){if(activeFolderHistory()!==h||state.wizard)return;['sources','files'].forEach(function(kind){if(!h.busy[kind]&&h.loaded[kind]!==historyKey(h.filters[kind]))loadFolderPeriod(kind);});});
  }

  function visibleFileGroup(group,lookup){var files=historyView('files',group,lookup).rows,ids=new Set(files.map(function(f){return String(f.report_id);}));return {name:group.name,reports:group.reports.filter(function(r){return ids.has(String(r.id));}),files:files};}
  function bindFolderRowActions(group,lookup){var root=byId('dfMeasurementReportApp'),g=group||selectedGroup();if(!root||!g)return;
    root.querySelectorAll("[data-rhx-write]").forEach(function(b){b.onclick=function(){openWizard(b.dataset.rhxWrite);};});
    root.querySelectorAll("[data-rhx-reference]").forEach(function(b){b.onclick=function(){openWizard(b.dataset.rhxReference,true);};});
    root.querySelectorAll("[data-rhx-complete]").forEach(function(b){b.onclick=function(){completeReport(b.dataset.rhxComplete,b);};});
    root.querySelectorAll("[data-rhx-upload-for]").forEach(function(b){b.onclick=function(){byId("rhxUploadReport").value=b.dataset.rhxUploadFor;byId("rhxFileInput").click();};});
    root.querySelectorAll("[data-rhx-preview-file]").forEach(function(b){b.onclick=function(){openFilePreview(findFile(b.dataset.rhxPreviewFile),false);};});
    root.querySelectorAll("[data-rhx-print-file]").forEach(function(b){b.onclick=function(){openFilePreview(findFile(b.dataset.rhxPrintFile),true);};});
    root.querySelectorAll("[data-rhx-download-file]").forEach(function(b){b.onclick=function(){downloadStoredFile(findFile(b.dataset.rhxDownloadFile));};});
    root.querySelectorAll("[data-rhx-brand-file]").forEach(function(b){b.onclick=function(){applyReportBranding([findFile(b.dataset.rhxBrandFile)],b);};});
    root.querySelectorAll("[data-rhx-archive-file]").forEach(function(b){b.onclick=function(){archiveFile(findFile(b.dataset.rhxArchiveFile));};});bindDrop();bindBulkDownloads(visibleFileGroup(g,lookup));
  }
  function refreshHistoryRows(){var root=byId('dfMeasurementReportApp'),g=selectedGroup();if(!root||!g||state.wizard)return;var lookup=folderLookup();
    ['sources','files'].forEach(function(kind){var v=historyPage(kind,g,lookup),host=byId(kind==='sources'?'rhxSourceRows':'rhxStoredRows'),bar=root.querySelector('[data-rhx-history-kind="'+kind+'"]');if(host)host.innerHTML=kind==='sources'?sourceRowsHtml(v.rows,lookup):storedRowsHtml(v.rows,lookup);if(bar){bar.querySelector('[data-history-count]').textContent=v.matching+'건';bar.querySelector('[data-history-page]').textContent=v.page+' / '+v.pages;bar.querySelector('[data-history-prev]').disabled=v.page<=1;bar.querySelector('[data-history-next]').disabled=v.page>=v.pages;}paintHistoryStatus(kind);});
    var select=byId('rhxUploadReport'),before=select&&select.value;if(select){select.innerHTML='<option value="">선택</option>'+g.reports.map(function(r){return '<option value="'+attr(r.id)+'">'+esc(r.report_no||r.source_receipt_no||'접수번호 없음')+'</option>';}).join('');if(g.reports.some(function(r){return String(r.id)===before;}))select.value=before;}
    bindFolderRowActions(g,lookup);
  }

  function findFile(id){return historyData().files.find(function(file){return String(file.id)===String(id);})||null;}
  var wizardRequest=0;
  // 성적서를 쓰다가 업체현황을 바로 고치러 간다. 업체정보 창을 닫으면 이 성적서로 돌아온다.
  function openWizardCompany(w){
    if(!w||w.busy)return;
    var jump=window.DF_REPORT_COMPANY_JUMP;if(!jump)return window.alert("업체현황 연결 기능을 불러오지 못했습니다. 새로고침해주세요.");
    var company=null,facility=null;try{company=findCompany(w.source);facility=reportFacility(w.source);}catch(error){}
    var ids=function(row){return row?[row.Id,row.OnlineId,row.id,row.legacy_id].map(clean).filter(Boolean):[];};
    if(!company)return window.alert("업체현황에서 이 성적서의 업체를 찾지 못했습니다. 업체현황에서 직접 확인해주세요.");
    jump.open({companyIds:ids(company),facilityIds:ids(facility),receipt:sourceReceipt(w.source),label:clean(w.form.requester&&w.form.requester.company||sourceCompany(w.source))});
  }
  // 업체현황을 고치고 돌아오면 성적서에 연결된 업체·시설 값(굴뚝 종별 등)을 다시 가져온다. 직접 적은 값은 그대로 둔다.
  async function refreshWizardCompany(w){
    if(!w||w.busy)return;
    try{
      var ctx=reportReadContext();if(w.userId&&w.userId!==ctx.userId)return;
      if(!await loadCompanyBasics())return;requireReportContext(ctx);
      if(state.wizard!==w||w.busy)return;
      var changes=syncCompanyBasics(w.form,w.source);
      if(connectionApi().applyFacilityClass(w.form,reportFacility(w.source)))changes.push("request.stack_type");
      if(changes.length)renderWizard();
    }catch(error){}
  }
  async function refreshOpenResults(w){
    if(!w||w.busy)return;
    var prior=w.source;
    try{
      var ctx=reportReadContext();
      if(w.userId&&w.userId!==ctx.userId)return;
      var live=await readReportSource(ctx,sourceReceipt(prior),prior);
      if(state.wizard!==w||w.busy||w.source!==prior)return;
      var changes=syncAnalysisResults(w.form,live);
      w.source=live;rememberReportSource(live);
      window.DFReportAnalysisItems.apply(w.form,live);
      if(changes.length){recordResultChanges(w,changes);renderWizard();}
      else updateAnalysisActions(w);
    }catch(error){if(state.wizard===w&&!w.busy)window.alert('분석자료를 다시 확인하지 못했습니다. '+clean(error.message||error));}
  }
  async function openWizard(receipt,referenceMode){
    if(retired(receipt))return window.alert("삭제된 접수자료입니다. 목록을 새로고침해주세요.");
    var request=++wizardRequest,year=state.year,selected=state.selectedCompany;
    var sameScreen=function(){return request===wizardRequest&&year===state.year&&selected===state.selectedCompany;};
    try{
      var ctx=reportReadContext(),cached=historyData().sources.find(function(row){return sourceReceipt(row)===clean(receipt);});
      var known=reportForReceipt(receipt);
      var data=await Promise.all([readReportSource(ctx,clean(receipt),cached),loadCompanyBasics(),loadCommonMethods(true).then(function(){return '';},function(error){return clean(error.message||error);}),readReportDetail(ctx,clean(receipt),known),ensureTemplates()]);
      if(!sameScreen())return;
      var source=data[0],methodError=data[2],report=data[3],form=report?ensureArrays(clone(report.form_data)):draftFromSource(source);
      if(referenceMode&&!isReference(form)){if(report&&!window.confirm("이 성적서를 참고용(단기)으로 전환할까요? 입력한 값과 기존 파일은 유지됩니다."))return;form.report_mode="reference";delete form.template_ref;if(!report)form.request.purpose="참고용(단기)";}
      var geometry=null,geometryError='',geometryChanges=[],samplingValues={},samplingChanges=[];
      if(!isReference(form)){
        var api=geometryApi();
        try{geometry=await readStackGeometry(ctx,source);}catch(error){geometry=api.snapshot(source,null);geometryError="업체현황의 굴뚝 높이를 다시 확인해주세요: "+clean(error.message||error);}
        if(!sameScreen())return;
        if(!report){form.request.height="";form.request.diameter="";}
        geometryChanges=api.apply(form,geometry);
        samplingValues=samplingApi().snapshot(source);
        samplingChanges=samplingApi().apply(form,samplingValues);
      }
      requireReportContext(ctx);rememberReportSource(source);state.methodError=methodError;
      var companyChanges=syncCompanyBasics(form,source);
      if(connectionApi().applyFacilityClass(form,reportFacility(source)))companyChanges.push('request.stack_type');
      if(!report)(form.results||[]).forEach(function(row){row.method="";delete row.method_origin;});
      if(!state.methodError&&(!report||report.status!=="issued"))applyCommonMethods(form,{newDraft:!report,source:source});
      window.DFReportAnalysisItems.apply(form,source);
      form.receipt_no=sourceReceipt(source);
      // Legacy defaults are not an approved analysis opinion or staff assignment.
      if(!form.template_ref&&!isReference(form)||!report){form.opinion="";form.analyst="";form.technical_manager="";}
      var manager=templateManager(),template=!isReference(form)&&manager&&manager.resolveForm(source,form);
      if(template)manager.applyToForm(form,template,source);
      // v121.17 예전 성적서의 항목 이름 HCHO → 폼알데하이드
      var nameChanges=report&&legacy&&typeof legacy.syncItemNames==='function'?legacy.syncItemNames(form):[];
      var resultChanges=syncAnalysisResults(form,source);
      // v121.06 예전 성적서의 중금속 측정시간(전체 채취시간으로 들어간 것)을 중금속 채취시간으로 바로잡는다.
      var timeChanges=report&&legacy&&typeof legacy.syncMetalTimes==='function'?legacy.syncMetalTimes(form,source):[];
      state.wizard={userId:ctx.userId,source:source,report:report,form:form,geometry:geometry,geometryError:geometryError,samplingValues:samplingValues,busy:false,applied:new Map(),reviewChanges:false,templateError:!isReference(form)&&form.template_ref&&!template?"저장된 서식과 접수자료의 업체·시설을 확인해주세요.":""};
      if(report){
        companyChanges.forEach(function(path){recordChange(state.wizard,path,getPath(report.form_data,path),getPath(form,path));});
        recordLinkedChanges(state.wizard,geometryChanges,samplingChanges);
        recordResultChanges(state.wizard,resultChanges);
        timeChanges.forEach(function(change){recordChange(state.wizard,'results.'+change.index+'.time',change.before,change.after,change.item+' 측정시간');});
        nameChanges.forEach(function(change){recordChange(state.wizard,'results.'+change.index+'.item',change.before,change.after,'항목 이름');});
      }
      renderWizard();
    }catch(error){if(sameScreen())window.alert("성적서를 열지 못했습니다.\n"+(error.message||error));}
  }

  async function reconnectTemplate(){
    var w=state.wizard,manager=templateManager();if(!w||!manager)return;
    try{await manager.load();if(state.wizard!==w)return;var row=manager.resolve(w.source);if(!row)throw Error("이 업체·시설에 현재 적용할 원본 양식이 없습니다. 업체 폴더에서 먼저 등록해주세요.");if(!window.confirm('현재 등록된 "'+row.file_name+'" 양식에 연결할까요?\n입력한 측정값은 유지됩니다. 저장하거나 새로 생성한 파일부터 적용됩니다.'))return;manager.applyToForm(w.form,row,w.source);w.templateError="";renderWizard();}catch(error){window.alert("원본 양식을 연결하지 못했습니다.\n"+(error.message||error));}
  }
  var FIELD_SPECS=[
    ["requester.company","의뢰인","상호(사업장명)","text"],["requester.address","의뢰인","사업장 소재지", "text"],["requester.representative","의뢰인","대표자(의뢰인)","text"],["requester.environment_engineer","의뢰인","환경기술인","text"],
    ["general.industry","일반현황","업종","text"],["general.facility_type","일반현황","시설 종류","text"],["general.grade","일반현황","사업장 종별","text"],
    ["request.purpose","의뢰내용","측정용도","text"],["request.stack_name","의뢰내용","굴뚝 명칭","text"],["request.height","의뢰내용","높이","text","m"],["request.diameter","의뢰내용","안지름","text","m"],["request.stack_type","의뢰내용","굴뚝 종별","text"],["request.items","의뢰내용","의뢰 항목","text"],
    ["sampling.weather","시료채취","날씨","text"],["sampling.temperature","시료채취","기온","text","℃"],["sampling.humidity","시료채취","습도","text","%"],["sampling.pressure","시료채취","기압","text","mmHg"],["sampling.wind_direction","시료채취","풍향","text"],["sampling.wind_speed","시료채취","풍속","text","m/s"],
    ["sampling.standard_oxygen","배출가스","표준산소농도","text","%"],["sampling.measured_oxygen","배출가스","실측산소농도","text","%"],["sampling.flow_before","배출가스","유량(보정 전)","text","S㎥/분"],["sampling.flow_after","배출가스","유량(보정 후)","text","S㎥/분"],["sampling.moisture","배출가스","수분량","text","%"],["sampling.gas_temperature","배출가스","배출가스온도","text","℃"],["sampling.gas_velocity","배출가스","배출가스 유속","text","m/s"],["sampling.other","배출가스","기타","text"],
    ["sampling.date","채취정보","채취일","date"],["sampling.time","채취정보","채취시간","text"],["analysis_period","발행정보","분석기간","text"],["issue_date","발행정보","성적서 작성일","date"],["analyst","발행정보","분석기술인","text"],["technical_manager","발행정보","책임기술인","text"],["opinion","발행정보","종합의견","text"]
  ];
  function missingSpecs(form){return activeSpecs(form).filter(function(spec){return spec[0]!=="request.items"&&!getPath(form,spec[0]);});}
  var geometrySpecs=[["request.height","굴뚝 규격","굴뚝 높이","text","m"],["request.diameter","굴뚝 규격","내경·단면 치수","text","m"]];
  function fieldOrigin(w,spec){
    var path=spec[0],key=path.split('.')[1];
    if(path==='request.stack_type'){
      if(w.form.stack_class_origin?.mode==='manual')return '직접 입력';
      if(w.form.stack_class_origin?.mode==='facility')return '업체현황 · 시설 종수';
    }
    if(path==='request.items')return '시료분석 항목';
    if(!isReference(w.form)&&geometryField(path))return geometryOriginText(w,key);
    if(w.form.company_field_origins?.[path]?.mode==='manual'||(path.startsWith('sampling.')&&w.form.sample_field_origins?.[key]==='manual'))return '직접 입력';
    return '';
  }
  function renderFieldGroups(w,specs,origins){
    var form=w.form,sections={};
    specs.forEach(function(spec){(sections[spec[1]]||(sections[spec[1]]=[])).push(spec);});
    return Object.keys(sections).map(function(title){return '<div class="rhx-field-group"><h3>'+esc(title)+'</h3><div class="rhx-field-grid">'+sections[title].map(function(spec){
      var value=getPath(form,spec[0]),unit=spec[4]||"";
      return '<label><span>'+esc(spec[2])+(unit?' <em>'+esc(unit)+'</em>':'')+(origins?' <small data-rhx-origin="'+attr(spec[0])+'">'+esc(fieldOrigin(w,spec))+'</small>':'')+'</span><input data-rhx-field="'+attr(spec[0])+'" type="'+(spec[3]||"text")+'" value="'+attr(value)+'" '+(spec[0]==="request.items"?'readonly placeholder="분석항목 없음"':'placeholder="미입력"')+'></label>';
    }).join("")+'</div></div>';}).join("");
  }
  function samplerField(w,origins){
    return '<div class="rhx-field-group"><div class="rhx-field-grid two"><label><span>시료채취자 <em>쉼표로 구분</em>'+(origins?'<small data-rhx-origin="sampling.samplers">'+(w.form.sample_field_origins?.samplers==='manual'?'직접 입력':'')+'</small>':'')+'</span><input data-rhx-samplers id="'+(origins?'rhxDialogSamplers':'rhxSamplers')+'" value="'+attr(w.form.sampling.samplers.join(", "))+'" placeholder="채취자 입력"></label></div></div>';
  }
  function renderPreventionRows(rows){return rows.map(function(row,index){return '<div class="rhx-repeat-row prevention" data-rhx-prevention="'+index+'"><input data-key="name" value="'+attr(row.name)+'" placeholder="방지시설 명칭"><input data-key="target" value="'+attr(row.target)+'" placeholder="대상물질"><input data-key="efficiency" value="'+attr(row.efficiency)+'" placeholder="방지효율"><button class="rhx-icon-btn danger" data-remove-prevention="'+index+'">×</button></div>';}).join("");}
  function renderOperationRows(form,key,title){var rows=form.operation[key]||[];return '<div class="rhx-operation-card" data-operation-group="'+key+'"><header><b>'+esc(title)+'</b><button class="rhx-mini-add" data-add-operation="'+key+'">+ 추가</button></header>'+rows.map(function(row,index){return '<div class="rhx-operation-line" data-operation-row="'+index+'"><input data-key="amount" value="'+attr(row.amount)+'" placeholder="사용(생산)량"><input data-key="unit" value="'+attr(row.unit)+'" placeholder="단위(선택)"><button class="rhx-icon-btn danger" data-remove-operation="'+key+':'+index+'">×</button></div>';}).join("")+'</div>';}
  function renderMaterialRows(form){return '<div class="rhx-operation-card material"><header><b>원료투입량</b><button class="rhx-mini-add" data-add-material>+ 추가</button></header>'+form.operation.material.map(function(row,index){return '<div class="rhx-material-line" data-material-row="'+index+'"><input data-key="amount" value="'+attr(row.amount)+'" placeholder="투입량"><input data-key="type" value="'+attr(row.type)+'" placeholder="종류"><input data-key="unit" value="'+attr(row.unit)+'" placeholder="단위(선택)"><button class="rhx-icon-btn danger" data-remove-material="'+index+'">×</button></div>';}).join("")+'</div>';}
  function renderResultRows(rows){return rows.map(function(row,index){return '<div class="rhx-result-row" data-result-row="'+index+'"><input data-key="item" value="'+attr(canon(row.item)||row.item)+'" placeholder="측정항목"><input data-key="unit" value="'+attr(row.unit||resultUnit(row.item))+'" placeholder="단위 필수"><input data-key="limit" value="'+attr(row.limit)+'" placeholder="허용기준"><div><input data-key="result" value="'+attr(row.result)+'" placeholder="분석값"><button type="button" class="rhx-mini-add" data-result-lab-reset="'+index+'" hidden>분석값 적용</button></div><textarea data-key="time" placeholder="측정시간">'+esc(row.time)+'</textarea><textarea data-key="method" placeholder="측정분석방법(기기명)">'+esc(row.method)+'</textarea><input data-key="memo" value="'+attr(row.memo)+'" placeholder="비고"><button class="rhx-icon-btn danger" data-remove-result="'+index+'">×</button></div>';}).join("");}
  function unitIssues(form){
    var issues=[];(form.results||[]).forEach(function(row,index){if(clean(row.item)&&!clean(row.unit)&&!resultUnit(row.item))issues.push("측정항목 "+(index+1)+"의 단위");});return issues;
  }
  function onePageIssues(form){if(templateMeta(form).linked)return [];var issues=[];if(form.sampling.prevention_rows.length>MAX_ONE_PAGE_LINES)issues.push("방지시설은 1페이지 기준 최대 "+MAX_ONE_PAGE_LINES+"개입니다.");if(form.results.length>MAX_ONE_PAGE_LINES)issues.push("측정항목은 1페이지 기준 최대 "+MAX_ONE_PAGE_LINES+"개입니다.");["fuel","product","incineration","material"].forEach(function(key){if((form.operation[key]||[]).length>MAX_ONE_PAGE_LINES)issues.push("시설가동상황의 한 항목은 1페이지 기준 최대 "+MAX_ONE_PAGE_LINES+"줄입니다.");});return issues;}
  function geometryOriginText(w,key){
    var automatic=w.geometry&&w.geometry[key],manual=w.form.stack_geometry_origins?.[key]?.mode==='manual';
    if(manual)return '직접 입력'+(automatic!=null?' · 원본 '+(withUnit(automatic,'m',false)||'미등록'):'');
    if(automatic==null)return clean(w.form.request[key])?'원본 미확인 · 기존 입력':'원본 미확인';
    return w.geometry.from[key]+(automatic?'':' · 미등록');
  }
  function recordChange(w,path,before,after,label){
    var prior=w.applied.get(path),spec=geometrySpecs.concat(FIELD_SPECS).find(function(x){return x[0]===path;}),unit=spec&&spec[4]||'';
    var display=function(value){return (Array.isArray(value)?value.map(clean).filter(Boolean).join(', '):withUnit(value,unit,false))||'미입력';};
    var from=prior?prior.from:display(before),to=display(after);
    if(from===to){w.applied.delete(path);if(!w.applied.size)w.reviewChanges=false;return;}
    w.applied.set(path,{label:label||(spec?spec[2]:'시료채취자'),from:from,to:to});
  }
  function recordLinkedChanges(w,geometry,sampling){
    geometry.forEach(function(x){recordChange(w,'request.'+x.key,x.prior,x.next);});
    sampling.forEach(function(x){recordChange(w,'sampling.'+x.key,x.before,x.after);});
  }
  function changeList(changes){
    return '<ul class="rhx-applied-list">'+changes.map(function(c){
      return '<li><b>'+esc(c.label)+'</b><span class="rhx-applied-from">'+esc(c.from)+'</span><span class="rhx-applied-arrow" aria-hidden="true">→</span><strong>'+esc(c.to)+'</strong></li>';
    }).join('')+'</ul>';
  }
  function orderedChanges(w){
    var preferred=['request.height','request.diameter','sampling.flow_before','sampling.flow_after'];
    return preferred.filter(function(path){return w.applied.has(path);}).map(function(path){return w.applied.get(path);}).concat(Array.from(w.applied).filter(function(entry){return !preferred.includes(entry[0]);}).map(function(entry){return entry[1];}));
  }
  function changeSummary(w){
    var changes=orderedChanges(w);
    return '<div class="rhx-editor-row"><h2>변경 적용 내역</h2>'+(changes.length?'<span class="rhx-editor-count">'+changes.length+'건</span>':'<span class="rhx-editor-muted">변경 없음</span>')+
      (changes.length>4?'<button type="button" class="rhx-btn" id="rhxAllChanges" aria-haspopup="dialog">전체 내역</button>':'')+'</div>'+
      (w.reviewChanges&&changes.length?'<p class="rhx-editor-review" role="status">작성 중 원본값이 바뀌었습니다. 확인 후 다시 저장하거나 생성해주세요.</p>':'')+
      (changes.length?changeList(changes.slice(0,4)):'');
  }
  function wizardWarnings(w,units,pageIssues){
    var warning=[];
    if(state.companyError)warning.push(state.companyError+' · 기존 입력 유지');
    if(state.methodError)warning.push('공통방법 조회 실패 · 기존 입력 유지');
    if(w.geometryError)warning.push(w.geometryError);
    else if(w.geometry&&!w.geometry.facility&&w.geometry.height===null)warning.push('굴뚝 높이 원본 미확인');
    return warning.concat(units,pageIssues);
  }
  var wizardPanel=null;
  function closeWizardPanel(refresh){
    var p=wizardPanel;if(!p)return false;
    wizardPanel=null;
    if(p.node.open&&typeof p.node.close==='function')p.node.close();
    p.node.remove();
    if(refresh!==false&&state.wizard===p.w){
      if(p.edited)renderWizard();
      byId(p.opener)?.focus({preventScroll:true});
    }
    return true;
  }
  function allValues(w){
    var form=w.form,specs=activeSpecs(form);
    if(!specs.some(function(spec){return spec[0]==='request.stack_type';}))specs.push(FIELD_SPECS.find(function(spec){return spec[0]==='request.stack_type';}));
    if(!isReference(form))specs=geometrySpecs.concat(specs);
    return renderFieldGroups(w,specs,true)+samplerField(w,true);
  }
  function openWizardPanel(kind,opener){
    var w=state.wizard,root=byId('dfMeasurementReportApp');if(!w||!root||w.busy||!canUse())return;
    closeWizardPanel(false);
    var config={
      fixed:{name:'서식 고정값',tag:templateMeta(w.form).name||'',content:function(){var fields=templateMeta(w.form).fixedSummary||[];
        return fields.length?'<dl class="rhx-fixed-values">'+fields.map(function(f){return '<div><dt>'+esc(f.label||'고정값')+'</dt><dd>'+esc(f.value||'—')+'</dd></div>';}).join('')+'</dl>':'<p class="rhx-editor-muted">표시할 고정값이 없습니다.</p>';}},
      changes:{name:'변경 적용 내역',content:function(){return changeList(orderedChanges(w));}},
      values:{name:'자동입력값 모두 보기',tag:sourceReceipt(w.source),content:function(){return allValues(w);}}
    }[kind];if(!config)return;
    var node=document.createElement('dialog');node.id='rhxWizardDialog';node.className='rhx-editor-dialog rhx-editor-dialog-'+kind;
    node.setAttribute('aria-labelledby','rhxPanelTitle');node.setAttribute('data-df-modal-root','');
    var canResetGeometry=!isReference(w.form)&&w.geometry&&geometryApi().keys.some(function(key){return w.geometry[key]!=null;});
    var classFacility=reportFacility(w.source),canResetClass=!!(classFacility&&w.form.stack_class_origin?.mode==='manual');
    var canResetSampling=!isReference(w.form)&&Object.keys(w.samplingValues||{}).length>0;
    node.innerHTML='<header><div><h2 id="rhxPanelTitle">'+esc(config.name)+'</h2>'+(config.tag?'<small>'+esc(config.tag)+'</small>':'')+'</div><button type="button" class="rhx-btn" id="rhxWizardDialogClose" autofocus>닫기</button></header><div class="rhx-editor-dialog-content">'+config.content()+'</div>'+
      (kind==='values'?'<footer><span>수정한 값은 작성 화면에 반영됩니다.</span>'+(canResetClass?'<button type="button" class="rhx-btn" id="rhxClassReset">시설 종수 적용</button>':'')+(canResetGeometry?'<button type="button" class="rhx-btn" id="rhxGeometryReset">규격 원본값 적용</button>':'')+(canResetSampling?'<button type="button" class="rhx-btn" id="rhxSamplingReset">채취 원본값 적용</button>':'')+'</footer>':'');
    root.append(node);var panel={node:node,w:w,opener:opener,edited:false};wizardPanel=panel;
    node.querySelector('#rhxWizardDialogClose').onclick=function(){closeWizardPanel();};
    node.addEventListener('cancel',function(event){event.preventDefault();closeWizardPanel();});
    node.addEventListener('close',function(){if(wizardPanel===panel)closeWizardPanel();});
    if(kind==='values'){
      var content=node.querySelector('.rhx-editor-dialog-content');
      var refresh=function(){var scroll=content.scrollTop;content.innerHTML=allValues(w);bindInputs(content,w,panel);content.scrollTop=scroll;permissionPaint();};
      bindInputs(content,w,panel);
      var geometryReset=node.querySelector('#rhxGeometryReset'),samplingReset=node.querySelector('#rhxSamplingReset');
      var classReset=node.querySelector('#rhxClassReset');
      if(classReset)classReset.onclick=function(){
        if(w.busy||!askAction(w.report?'update':'create'))return;
        var prior=w.form.request.stack_type;
        w.form.stack_class_origin={mode:'facility'};
        connectionApi().applyFacilityClass(w.form,classFacility);
        recordChange(w,'request.stack_type',prior,w.form.request.stack_type);
        panel.edited=true;classReset.hidden=true;refresh();
      };
      if(geometryReset)geometryReset.onclick=function(){
        if(w.busy||!askAction(w.report?'update':'create'))return;
        var api=geometryApi(),origins=w.form.stack_geometry_origins||{};
        api.keys.forEach(function(key){if(w.geometry[key]!=null)delete origins[key];});
        recordLinkedChanges(w,api.apply(w.form,w.geometry),[]);panel.edited=true;refresh();
      };
      if(samplingReset)samplingReset.onclick=function(){
        if(w.busy||!askAction(w.report?'update':'create'))return;
        recordLinkedChanges(w,[],samplingApi().apply(w.form,w.samplingValues||{},true));panel.edited=true;refresh();
      };
    }
    if(typeof node.showModal==='function')node.showModal();
    else {node.setAttribute('open','');node.setAttribute('aria-modal','true');node.addEventListener('keydown',function(e){if(e.key==='Escape')closeWizardPanel();});}
    node.querySelector('#rhxWizardDialogClose').focus();
    permissionPaint();
  }
  function updateChangeSummary(w){var panel=byId('rhxAppliedPane');if(panel)panel.innerHTML=changeSummary(w);}
  function bindInputs(scope,w,panel){
    var form=w.form;
    function edited(path,value){
      if(path==='request.items'||w.busy||!allowed(w.report?'update':'create'))return;
      setPath(form,path,value);
      if(path==='request.stack_type')form.stack_class_origin={mode:'manual'};
      if(COMPANY_FIELDS.indexOf(path)>=0){form.company_field_origins=form.company_field_origins||{};form.company_field_origins[path]={mode:'manual'};}
      if(!isReference(form)&&geometryField(path))geometryApi().markManual(form,path.split('.')[1]);
      if(!isReference(form)&&path.startsWith('sampling.'))samplingApi().markManual(form,path.split('.')[1]);
      if(w.applied.delete(path)&&!w.applied.size)w.reviewChanges=false;
      if(panel){
        panel.edited=true;var origin=scope.querySelector('[data-rhx-origin="'+path+'"]');
        if(origin)origin.textContent=path==='sampling.samplers'?(isReference(form)?'':'직접 입력'):fieldOrigin(w,[path]);
      }else updateChangeSummary(w);
    }
    scope.querySelectorAll('[data-rhx-field]').forEach(function(input){
      input.oninput=input.onchange=function(){if(getPath(form,input.dataset.rhxField)!==clean(input.value))edited(input.dataset.rhxField,input.value);};
    });
    var samplers=scope.querySelector('[data-rhx-samplers]');
    if(samplers)samplers.oninput=function(){edited('sampling.samplers',samplers.value.split(/[,\n]/).map(clean).filter(Boolean));};
  }

  function updateAnalysisActions(w){
    var matches=legacy.availableAnalysisResults(w.form,w.source);
    var rows=byId('rhxResultRows');
    if(!rows)return;
    rows.querySelectorAll('[data-result-lab-reset]').forEach(function(button){
      var index=Number(button.dataset.resultLabReset);
      button.hidden=!matches.has(index);
      button.title=button.hidden?'':'분석자료의 '+matches.get(index)+' 적용';
    });
  }
  async function applyLatestAnalysis(w,index){
    var action=w.report&&w.report.id?'update':'create';
    if(w.busy||!askAction(action))return;
    var single=index!==undefined,entry=single?w.form.results[index]:null,notice='';
    w.busy=true;
    toggleWizardBusy(true,'분석값 확인 중');
    try{
      var ctx=reportReadContext();
      if(w.userId!==ctx.userId)throw Error('로그인이 변경되었습니다. 성적서를 다시 열어주세요.');
      var live=await readReportSource(ctx,sourceReceipt(w.source),w.source);
      if(state.wizard!==w||single&&w.form.results[index]!==entry)return;
      needAction(action);
      var matches=legacy.availableAnalysisResults(w.form,live);
      var additions=single?[]:legacy.additionalAnalysisRows(w.form,live);
      var changes=legacy.applyAvailableAnalysisResults(w.form,live,single?[index]:undefined);
      var rows=w.form.results;
      if(additions.length&&rows.length===1&&Object.values(rows[0]).every(function(value){return !clean(value);}))rows.pop();
      additions.forEach(function(row){
        row.method='';
        if(!state.methodError)applyCommonMethod(row,{newDraft:true,source:live});
        var nextIndex=w.form.results.length;
        w.form.results.push(row);
        changes.push({index:nextIndex,item:row.item,before:'',after:row.result});
      });
      recordResultChanges(w,changes);
      w.source=live;
      rememberReportSource(live);
      if(single){
        notice=matches.has(index)?entry.item+' 분석값 '+matches.get(index)+' 적용':'이 항목과 단위에 적용할 분석값이 없습니다.';
      }else{
        var count=matches.size+additions.length;
        notice=count?'분석값 '+count+'건 적용'+(additions.length?' · 새 항목 '+additions.length+'건 추가':''):'이 접수 건에 적용할 분석값이 없습니다.';
      }
    }catch(error){if(state.wizard===w)window.alert(clean(error.message||error));}
    finally{
      w.busy=false;
      if(state.wizard===w){
        renderWizard();
        byId('rhxAnalysisStatus').textContent=notice;
      }
    }
  }

  function renderWizard(){permissionPaint();
    var root=byId("dfMeasurementReportApp"),w=state.wizard;if(!root||!w)return;closeWizardPanel(false);
    var form=ensureArrays(w.form),missing=missingSpecs(form),warnings=wizardWarnings(w,unitIssues(form),onePageIssues(form)),source=w.source,needsSamplers=!form.sampling.samplers.length;
    root.innerHTML=[
      '<div class="rhx-page rhx-wizard"><header class="rhx-titlebar rhx-editor-head"><div><button type="button" class="rhx-back" id="rhxWizardBack">← ',esc(selectedGroup()&&selectedGroup().name||"업체 폴더"),'</button><h1>성적서 만들기</h1><p>',esc(sourceReceipt(source)),' · ',esc(form.requester.company||sourceCompany(source)),' · ',esc(sourceFacility(source)),'</p></div><div class="rhx-wizard-actions"><button type="button" class="rhx-btn" id="rhxOpenCompany" title="이 업체의 업체정보(시설 종수 등)를 바로 고치고 돌아옵니다">업체현황 열기</button><button type="button" class="rhx-btn" id="rptEditorMeasurein" title="측정분석결과를 측정인 자동 입력용으로 보냅니다">측정인 보내기</button><button class="rhx-btn" id="rhxSaveDraft">입력값 저장</button><button class="rhx-btn primary strong" id="rhxGenerate">HWPX 생성·저장·다운로드</button></div></header>',
      linkedTemplateHtml(form),
      (!isReference(form)?'<section class="rhx-applied-pane" id="rhxAppliedPane">'+changeSummary(w)+'</section>':''),
      (warnings.length?'<div class="rhx-validation rhx-editor-warnings">'+warnings.map(function(x){return '<span>'+esc(x)+'</span>';}).join("")+'</div>':''),
      '<section class="rhx-form-section rhx-editor-section"><header><div><h2>보완 입력 <small class="rhx-editor-count">',missing.length+(needsSamplers?1:0),'건</small></h2></div><button type="button" class="rhx-btn" id="rhxShowAll" aria-haspopup="dialog">자동입력값 모두 보기</button></header><div id="rhxMissingFields">',missing.length?renderFieldGroups(w,missing,false):(!needsSamplers?'<p class="rhx-editor-muted rhx-editor-no-missing">입력할 빈 항목이 없습니다.</p>':''),needsSamplers?samplerField(w,false):'','</div></section>',
      '<section class="rhx-form-section rhx-editor-section"><header><div><h2>측정분석결과</h2><small id="rhxAnalysisStatus" role="status"></small></div><div class="rhx-actions"><button type="button" class="rhx-btn" id="rhxApplyAllAnalysis" title="같은 접수 건의 최신 분석값을 적용합니다. 직접 입력한 측정값도 바뀝니다.">분석값 일괄 적용</button><button class="rhx-btn" id="rhxApplyCommonMethods">공통방법 다시 적용</button><button class="rhx-btn" id="rhxAddResult">+ 측정항목 추가</button></div></header><div class="rhx-editor-results"><div class="rhx-result-head"><span>측정항목</span><span>단위</span><span>허용기준</span><span>측정값</span><span>측정시간</span><span>측정분석방법</span><span>비고</span><span></span></div><div id="rhxResultRows">',renderResultRows(form.results),'</div></div></section></div>'
    ].join("");bindWizard();
  }
  function bindWizard(){
    var root=byId("dfMeasurementReportApp"),w=state.wizard,form=w.form;if(!root)return;
    bindInputs(root,w);
    byId('rhxShowAll').onclick=function(){openWizardPanel('values',this.id);};
    var fixed=byId('rhxFixedValues'),applied=byId('rhxAppliedPane');
    if(fixed)fixed.onclick=function(){openWizardPanel('fixed',this.id);};
    if(applied)applied.onclick=function(event){if(event.target.closest('#rhxAllChanges'))openWizardPanel('changes','rhxAllChanges');};
    root.querySelectorAll("[data-rhx-prevention]").forEach(function(row){row.querySelectorAll("[data-key]").forEach(function(input){input.oninput=function(){form.sampling.prevention_rows[Number(row.dataset.rhxPrevention)][input.dataset.key]=input.value;};});});
    root.querySelectorAll("[data-operation-group]").forEach(function(card){var key=card.dataset.operationGroup;card.querySelectorAll("[data-operation-row]").forEach(function(row){row.querySelectorAll("[data-key]").forEach(function(input){input.oninput=function(){form.operation[key][Number(row.dataset.operationRow)][input.dataset.key]=input.value;};});});});
    root.querySelectorAll("[data-material-row]").forEach(function(row){row.querySelectorAll("[data-key]").forEach(function(input){input.oninput=function(){form.operation.material[Number(row.dataset.materialRow)][input.dataset.key]=input.value;};});});
    updateAnalysisActions(w);
    root.querySelectorAll("[data-result-row]").forEach(function(row){
      var index=Number(row.dataset.resultRow);
      row.querySelectorAll("[data-key]").forEach(function(input){
        input.oninput=function(){
          var item=form.results[index],key=input.dataset.key;
          updateResultField(item,key,input.value);
          if(key==='result'){
            w.applied.delete('results.'+index+'.result');
            updateChangeSummary(w);
          }
          if(key==='item'){
            row.querySelector('[data-key="method"]').value=item.method;
            row.querySelector('[data-key="unit"]').value=item.unit;
          }
          if(key==='item'||key==='unit')updateAnalysisActions(w);
          if(key==='result'||key==='item'||key==='unit')byId('rhxAnalysisStatus').textContent='';
        };
      });
      row.querySelector('[data-result-lab-reset]').onclick=function(){applyLatestAnalysis(w,index);};
    });
    byId('rhxApplyAllAnalysis').onclick=function(){applyLatestAnalysis(w);};
    if(byId("rhxApplyCommonMethods"))byId("rhxApplyCommonMethods").onclick=async function(){
      if(!window.confirm("설정된 항목의 측정분석방법을 현재 공통방법으로 바꿀까요?\n직접 입력한 방법도 바뀝니다. 저장 전에는 기존 성적서가 변경되지 않습니다."))return;
      var button=this;button.disabled=true;try{await loadCommonMethods(true);if(state.wizard!==w)return;state.methodError="";var changed=applyCommonMethods(form,{replaceExisting:true});renderWizard();if(!changed)window.alert("적용할 공통방법이 없습니다. 성적서작성의 시료채취·분석방법에서 먼저 설정해주세요.");}catch(error){window.alert("공통방법을 적용하지 못했습니다.\n"+(error.message||error));}finally{button.disabled=false;}
    };
    if(byId("rhxAddPrevention"))byId("rhxAddPrevention").onclick=function(){form.sampling.prevention_rows.push({name:"",target:"",efficiency:"확인불가"});renderWizard();};
    root.querySelectorAll("[data-remove-prevention]").forEach(function(b){b.onclick=function(){form.sampling.prevention_rows.splice(Number(b.dataset.removePrevention),1);if(!form.sampling.prevention_rows.length)form.sampling.prevention_rows.push({name:"",target:"",efficiency:"확인불가"});renderWizard();};});
    root.querySelectorAll("[data-add-operation]").forEach(function(b){b.onclick=function(){form.operation[b.dataset.addOperation].push({amount:"",unit:""});renderWizard();};});
    root.querySelectorAll("[data-remove-operation]").forEach(function(b){b.onclick=function(){var p=b.dataset.removeOperation.split(":"),key=p[0],index=Number(p[1]);form.operation[key].splice(index,1);if(!form.operation[key].length)form.operation[key].push({amount:"",unit:""});renderWizard();};});
    byId("rhxAddResult").onclick=function(){form.results.push({item:"",unit:"",limit:"",result:"",time:"",method:"",memo:""});renderWizard();};
    root.querySelectorAll("[data-remove-result]").forEach(function(b){b.onclick=function(){form.results.splice(Number(b.dataset.removeResult),1);if(!form.results.length)form.results.push({item:"",unit:"",limit:"",result:"",time:"",method:"",memo:""});renderWizard();};});
    byId("rhxWizardBack").onclick=function(){if(!w.busy)returnToParent(state.selectedCompany);};
    if(byId("rhxOpenCompany"))byId("rhxOpenCompany").onclick=function(){openWizardCompany(w);};
    byId("rhxSaveDraft").onclick=function(){saveWizard(false);};byId("rhxGenerate").onclick=function(){saveWizard(true);};
    var linked=templateMeta(form).linked;
    ["rhxGenerate","rhxGenerate2"].forEach(function(id){var button=byId(id);if(button){button.disabled=!linked||w.busy;if(!linked)button.title="시설별 기준 양식을 등록한 뒤 생성할 수 있습니다.";}});
    if(referenceManager())referenceManager().bind();
    if(byId("rhxUseReference"))byId("rhxUseReference").onclick=function(){if(w.busy)return;if(!window.confirm("입력한 값을 유지하고 참고용(단기)으로 작성할까요?"))return;form.report_mode="reference";delete form.template_ref;w.templateError="";renderWizard();};
    if(byId("rhxReconnectTemplate"))byId("rhxReconnectTemplate").onclick=reconnectTemplate;
    if(byId("rhxGoTemplate"))byId("rhxGoTemplate").onclick=function(){state.wizard=null;renderCompanyFolder();var panel=root.querySelector(".rhxt-section");if(panel)panel.scrollIntoView({block:"start"});};
    var addMaterial=byId("rhxAddMaterial");if(addMaterial)addMaterial.onclick=function(){form.operation.material.push({amount:"",type:"",unit:""});renderWizard();};
    root.querySelectorAll("[data-add-material]").forEach(function(b){b.onclick=function(){form.operation.material.push({amount:"",type:"",unit:""});renderWizard();};});
    root.querySelectorAll("[data-remove-material]").forEach(function(b){b.onclick=function(){form.operation.material.splice(Number(b.dataset.removeMaterial),1);if(!form.operation.material.length)form.operation.material.push({amount:"",type:"",unit:""});renderWizard();};});
  }


  async function notifyHalfYear(report,completed){
    if(isReference(report&&report.form_data))return {message:"참고용(단기)으로 보관했습니다."};
    var api=window.DF_HALFYEAR_REPORT,fn=api&&(completed?api.onReportCompleted:api.onReportChanged);
    if(typeof fn!=="function")return {message:"반기보고서 메뉴에서 자료를 새로 확인해주세요."};
    try{return await fn(report)||{message:"반기보고자료를 확인했습니다."};}
    catch(error){diag("warn","반기보고자료 갱신 필요",error&&error.message||error);return {message:"성적서는 저장되었지만 반기보고자료 갱신에 실패했습니다. 반기보고서 메뉴에서 다시 확인해주세요.\n"+(error.message||error)};}
  }
  function reportCompletionIssues(report,form){
    var issues=[],company=findCompany(report),facility=company&&findFacility(company,report),rows=(form.results||[]).filter(function(r){return clean(r.item);});
    if(!isReference(form)&&(!company||!clean(report.company_id)))issues.push("업체현황의 업체 연결을 확인해주세요.");
    if(!isReference(form)&&(!facility||!clean(report.facility_id)))issues.push("업체현황의 시설 연결을 확인해주세요.");
    if(isReference(form)&&!clean(form.requester&&form.requester.company))issues.push("상호(사업장명)를 입력해주세요.");
    if(!isoDate(report.measurement_date)||!isoDate(form.sampling&&form.sampling.date))issues.push("측정일을 확인해주세요.");
    else if(isoDate(report.measurement_date)!==isoDate(form.sampling.date))issues.push("측정일과 성적서 채취일이 다릅니다.");
    if(!rows.length)issues.push("측정항목이 없습니다.");
    rows.forEach(function(r){if(!clean(r.result))issues.push(r.item+": 측정값");if(!clean(r.unit))issues.push(r.item+": 단위");if(!clean(r.method))issues.push(r.item+": 측정방법");});
    return issues;
  }
  function assertAnalysisCurrent(checkedForm,source,printed){
    var analysisChanges=syncAnalysisResults(clone(checkedForm),source);
    var printedRows=printed?.file_role==='generated'?printed.form_snapshot?.results:null;
    if(Array.isArray(printedRows)){
      var savedRows=(checkedForm.results||[]).filter(function(r){return clean(r.item||r.name);});
      var printedValues=printedRows.filter(function(r){return clean(r.item||r.name);});
      var resultValues=function(rows){return rows.map(function(r){return [canon(r.item||r.name),clean(r.result)||clean(r.value)];});};
      if(JSON.stringify(resultValues(savedRows))!==JSON.stringify(resultValues(printedValues)))throw Error('저장된 측정값과 마지막 생성 파일이 다릅니다. 새 HWPX를 생성한 뒤 작성완료해주세요.');
    }
    if(analysisChanges.length)throw Error(analysisChanges.map(function(change){return change.item;}).join(', ')+'의 분석값이 변경되었습니다. 성적서를 다시 열고 새 HWPX를 생성해주세요.');
  }
  var completionBusy=false;
  async function completeReport(id,button){
    if(!askAction("update"))return;
    if(completionBusy)return;var db=database(),user=currentUser();if(!db||!user)return window.alert("온라인 DB에 로그인해주세요.");
    completionBusy=true;var label=button&&button.textContent;if(button){button.disabled=true;button.textContent="확인 중…";}
    try{
      var fetched=await db.from(REPORT_TABLE).select("*").eq("id",id).is("archived_at",null).maybeSingle();if(fetched.error)throw fetched.error;
      var report=fetched.data;if(!report)throw Error("성적서가 없거나 삭제되었습니다. 새로고침해주세요.");
      var fileResult=await db.from(FILE_TABLE).select("id,file_name,version_no,file_role,form_snapshot").eq("report_id",id).is("archived_at",null).order("version_no",{ascending:false}).limit(1).maybeSingle();if(fileResult.error)throw fileResult.error;if(!fileResult.data)throw Error("성적서 HWPX를 생성하거나 최종 파일을 업로드한 뒤 작성완료해주세요.");
      var form=ensureArrays(clone(report.form_data||{}));delete form.completion_snapshot;
      var ctx={db:db,userId:user.id},source=null,links=null,linkChanged=false;
      if(!isReference(form)){
        if(!await loadCompanyBasics())throw Error(state.companyError);
        source=await readReportSource(ctx,clean(report.source_receipt_no||report.report_no));
        links=connectionApi().completion(sourceCompanies(),source,report);
        linkChanged=links.company_id!==clean(report.company_id)||links.facility_id!==clean(report.facility_id);
        report=Object.assign({},report,links);
      }
      var issues=reportCompletionIssues(report,form);if(issues.length)throw Error(issues.join("\n"));
      var issued=report.status==='issued',completion=report.form_data?.completion_snapshot;
      var checkedForm=issued&&completion?.version===1&&completion.form?completion.form:form,printed=issued?null:fileResult.data;
      if(!source&&clean(report.source_receipt_no))source=await readReportSource(ctx,clean(report.source_receipt_no));
      if(source)assertAnalysisCurrent(checkedForm,source,printed);
      if(!isReference(form)){
        var latestGeometry=await readStackGeometry(ctx,source),api=geometryApi(),outdated=api.pending(checkedForm,latestGeometry,printed);
        var sampling=samplingApi(),changed=sampling.pending(checkedForm,sampling.snapshot(source),printed);
        var names=outdated.map(function(key){return api.labels[key];}).concat(changed.map(function(key){return sampling.specs[key];}));
        if(names.length)throw Error(names.join('·')+' 값이 현재 원본 또는 생성된 HWPX와 다릅니다. 성적서를 다시 열어 확인한 뒤 새 HWPX를 생성해주세요.');
      }
      if(report.status!=="issued"||linkChanged){
        if(report.status!=="issued"&&!window.confirm(isReference(form)?"현재 입력값으로 참고용(단기) 성적서 작성을 완료할까요? 한글 수정본과 웹 입력값이 일치하는지 확인해주세요.":"현재 웹에 저장된 측정값으로 성적서 작성을 완료하고 반기보고자료에 반영할까요?\n한글 수정본에서 측정값을 바꿨다면 웹 입력값도 일치하는지 먼저 확인해주세요."))return;
        requireReportContext(ctx);
        var data=clone(report.form_data||form);
        if(report.status!=="issued"){var confirmed=new Date().toISOString();data=clone(form);data.completion_snapshot={version:1,confirmed_at:confirmed,confirmed_by:user.id,file_id:fileResult.data.id,form:clone(form)};}
        var update={status:"issued",form_data:data,updated_by:user.id};if(links)Object.assign(update,links);
        var query=db.from(REPORT_TABLE).update(update).eq("id",id).is("archived_at",null);
        if(report.updated_at)query=query.eq("updated_at",report.updated_at);
        var result=await query.select("*").maybeSingle();if(result.error)throw result.error;if(!result.data)throw Error("다른 곳에서 성적서가 수정되었습니다. 새로고침한 뒤 다시 확인해주세요.");report=result.data;
      }
      rememberReport(report);
      var half=await notifyHalfYear(report,true);renderCompanyFolder();window.alert("성적서 작성완료를 반영했습니다.\n"+clean(half&&half.message));
    }catch(error){window.alert("작성완료 처리 실패\n\n"+(error.message||error));}
    finally{completionBusy=false;if(button){button.disabled=false;button.textContent=label;}}
  }
  async function invalidateCompletedReport(report){
    if(!report||report.status!=="issued")return report;needAction("update");var db=database(),form=clone(report.form_data||{});delete form.completion_snapshot;
    var query=db.from(REPORT_TABLE).update({status:"draft",form_data:form,updated_by:currentUser()&&currentUser().id}).eq("id",report.id).is("archived_at",null);if(report.updated_at)query=query.eq("updated_at",report.updated_at);
    var result=await query.select("*").maybeSingle();if(result.error)throw result.error;if(!result.data)throw Error("성적서가 다른 곳에서 변경되었습니다. 새로고침 후 작성완료 상태를 다시 확인해주세요.");
    rememberReport(result.data);await notifyHalfYear(result.data,false);return result.data;
  }

  function reportPayload(w){var form=ensureArrays(w.form),source=w.source,company=findCompany(source)||{},facility=findFacility(company,source)||{};
    if(!isReference(form)){
      if(state.companyError)throw Error(state.companyError);
      if(!clean(company.Id)||!clean(facility.Id))throw Error('원본 채취기록의 업체·시설 연결을 확인해주세요. 기존 성적서의 연결값은 변경하지 않았습니다.');
      if(w.report){if(clean(w.report.company_id)&&!connectionApi().aliases(company).includes(clean(w.report.company_id)))throw Error('기존 성적서의 업체 연결이 원본과 다릅니다.');if(clean(w.report.facility_id)&&!connectionApi().aliases(facility).includes(clean(w.report.facility_id)))throw Error('기존 성적서의 시설 연결이 원본과 다릅니다.');}
    }
    window.DFReportAnalysisItems.apply(form,source);
    form.receipt_no=sourceReceipt(source);return {source_receipt_no:sourceReceipt(source),report_no:sourceReceipt(source),company_id:clean(w.report&&w.report.company_id)||clean(company.Id)||null,company_name:clean(form.requester.company||sourceCompany(source)),facility_id:isReference(form)?null:clean(w.report&&w.report.facility_id)||clean(facility.Id)||null,facility_name:clean(form.request.stack_name||sourceFacility(source)),measurement_date:isoDate(form.sampling.date||source.measure_date)||null,report_year:yearOf(form.sampling.date||source.measure_date,state.year),status:w.report&&w.report.status||"draft",issue_date:isoDate(form.issue_date)||null,form_data:form,updated_by:currentUser()&&currentUser().id||null,updated_at:new Date().toISOString()};}
  async function persistReport(){
    var w=state.wizard,db=database(),user=currentUser();if(!w||!db||!user)throw new Error("온라인 DB에 로그인해주세요.");needAction(w.report&&w.report.id?"update":"create");var priorReport=w.report?clone(w.report):null,payload=reportPayload(w),result;var wasIssued=!!(priorReport&&priorReport.status==="issued");if(wasIssued){payload.status="draft";delete payload.form_data.completion_snapshot;}
    if(w.report&&w.report.id){var updateQuery=db.from(REPORT_TABLE).update(payload).eq("id",w.report.id).is("archived_at",null);if(w.report.updated_at)updateQuery=updateQuery.eq("updated_at",w.report.updated_at);result=await updateQuery.select("*").maybeSingle();if(!result.error&&!result.data)throw Error("다른 곳에서 성적서가 수정되었습니다. 새로고침한 뒤 다시 확인해주세요.");}else{payload.created_by=user.id;result=await db.from(REPORT_TABLE).insert(payload).select("*").single();}
    if(result.error)throw result.error;w.report=result.data;rememberReport(result.data);if(wasIssued){await notifyHalfYear(isReference(result.data.form_data)&&!isReference(priorReport.form_data)?priorReport:result.data,false);if(String(priorReport.company_id)!==String(result.data.company_id)||String(priorReport.measurement_date).slice(0,4)!==String(result.data.measurement_date).slice(0,4)||(Number(String(priorReport.measurement_date).slice(5,7))<=6)!==(Number(String(result.data.measurement_date).slice(5,7))<=6))await notifyHalfYear(priorReport,false);}return result.data;
  }
  async function saveWizard(generate){
    var w=state.wizard;if(!w||w.busy)return;if(!askAction(w.report&&w.report.id?"update":"create")||(generate&&!askAction("upload")))return;if(generate&&(!templateMeta(w.form).linked||(!isReference(w.form)&&!templateManager().validateAssociation(w.source,templateManager().getById(w.form.template_ref.id)))))return window.alert(isReference(w.form)?"이 접수번호에 사용할 참고용 양식을 먼저 업로드해주세요.":"현재 접수자료와 업체·시설이 일치하는 기준 양식을 먼저 연결해주세요.");var units=unitIssues(w.form),pageIssues=onePageIssues(w.form);if(units.length)return window.alert("다음 단위를 입력해주세요.\n\n"+units.join("\n"));if(generate&&pageIssues.length)return window.alert("1페이지 유지를 위해 항목 수를 확인해주세요.\n\n"+pageIssues.join("\n"));if(!clean(w.form.requester.company))return window.alert("상호(사업장명)를 입력해주세요.");
    w.busy=true;toggleWizardBusy(true,generate?"HWPX 생성 중":"저장 중");
    try{
      var ctx=reportReadContext(),live=await readReportSource(ctx,sourceReceipt(w.source),w.source);
      if(state.wizard!==w)return;
      w.source=live;rememberReportSource(live);
      window.DFReportAnalysisItems.apply(w.form,live);
      recordResultChanges(w,syncAnalysisResults(w.form,live));
      if(!isReference(w.form)){
        if(!await loadCompanyBasics())throw Error(state.companyError);
        var geometry=await readStackGeometry(ctx,live);
        if(state.wizard!==w)return;
        w.geometry=geometry;w.geometryError='';
        var oldClass=w.form.request.stack_type;
        if(connectionApi().applyFacilityClass(w.form,reportFacility(live)))recordChange(w,'request.stack_type',oldClass,w.form.request.stack_type);
        var changes=geometryApi().apply(w.form,geometry),sampling=samplingApi();
        w.samplingValues=sampling.snapshot(live);
        var fieldChanges=sampling.apply(w.form,w.samplingValues);
        if(changes.length||fieldChanges.length){recordLinkedChanges(w,changes,fieldChanges);w.reviewChanges=!!w.applied.size;return;}
        w.reviewChanges=false;
      }else if(w.form.stack_class_origin?.mode!=='manual'&&reportFacility(w.source)){
        // Reference reports can also have a linked facility, and otherwise remain manual.
        if(await loadCompanyBasics()){
          requireReportContext(ctx);if(state.wizard!==w)return;
          connectionApi().applyFacilityClass(w.form,reportFacility(w.source));
        }
      }
      if(!await checkReportDateWarning(w,ctx))return;
      var blob=generate?await generateHwpx(w.form):null;requireReportContext(ctx);if(state.wizard!==w)return;
      var report=await persistReport();if(!generate){w.applied.clear();window.alert("입력값을 저장했습니다. 기존 접수·LAB 원본은 변경하지 않았습니다.");renderWizard();return;}var file=await storeGeneratedFile(report,blob);downloadBlob(blob,file.file_name);state.wizard=null;var refreshWarning=await refreshStoredReportFiles(report.id,ctx);render();if(refreshWarning)window.alert(clean(refreshWarning));}
    catch(error){window.alert((generate?"HWPX 생성·저장 실패":"입력값 저장 실패")+"\n\n"+migrationMessage(error));}
    finally{w.busy=false;if(state.wizard===w)renderWizard();else toggleWizardBusy(false);}
  }
  function toggleWizardBusy(busy,text){permissionPaint();["rhxSaveDraft","rhxSaveDraft2","rhxGenerate","rhxGenerate2"].forEach(function(id){var b=byId(id);if(b)b.disabled=busy||((id==="rhxGenerate"||id==="rhxGenerate2")&&!templateMeta(state.wizard&&state.wizard.form).linked);});if(busy){var b=byId("rhxGenerate");if(b)b.textContent=text;}else{var g=byId("rhxGenerate"),g2=byId("rhxGenerate2");if(g)g.textContent="HWPX 생성·저장·다운로드";if(g2)g2.textContent="HWPX 생성·저장·다운로드";}}

  function splitBalanced(rows,slots){var out=Array.from({length:slots},function(){return [];});var count=rows.length,per=Math.ceil(count/slots);rows.forEach(function(row,index){out[Math.min(slots-1,Math.floor(index/per))].push(row);});return out;}
  function joinLines(rows,key,transform){return rows.map(function(row){var v=clean(row&&row[key]);return transform?transform(v,row):v;}).join("\n");}
  function operationLines(rows){return (rows||[]).filter(function(row){return clean(row&&row.amount);}).map(function(row){return withUnit(row.amount,row.unit,false);}).join("\n");}
  function mapTemplateValues(form){
    form=ensureArrays(form);var prevention=splitBalanced(form.sampling.prevention_rows,2),results=splitBalanced(form.results,2),materials=form.operation.material.filter(function(row){return clean(row&&row.amount)||clean(row&&row.type);}),issuer=form.issuer||{},date=isoDate(form.issue_date),dateKo=date?Number(date.slice(0,4))+" 년 "+Number(date.slice(5,7))+" 월 "+Number(date.slice(8,10))+" 일":"2026 년 00 월 00 일";
    var map={
      "상호_사업장명":form.requester.company,"업종":form.general.industry,"사업장소재지(주소)":form.requester.address,"시설 종류":form.general.facility_type,"대표자(의뢰인)":form.requester.representative,"사업장 종별":form.general.grade,"환경기술인":form.requester.environment_engineer,
      "측정용도":form.request.purpose,"굴뚝 명칭":form.request.stack_name,"높이":withUnit(form.request.height,"m",true),"안지름":withUnit(form.request.diameter,"m",true),"굴뚝 종별":form.request.stack_type,"의 뢰 항 목":form.request.items,
      "날씨":form.sampling.weather,"기온":withUnit(form.sampling.temperature,"℃",true),"습도":withUnit(form.sampling.humidity,"%",true),"기압":withUnit(form.sampling.pressure,"mmHg",true),"풍향":form.sampling.wind_direction,"풍속":withUnit(form.sampling.wind_speed,"m/s",true),
      "표준산소농도":withUnit(form.sampling.standard_oxygen,"%",true),"실측산소농도":withUnit(form.sampling.measured_oxygen,"%",true),"수분량":withUnit(form.sampling.moisture,"%",true),"배출가스온도":withUnit(form.sampling.gas_temperature,"℃",true),"배출가스 유속":withUnit(form.sampling.gas_velocity,"m/s",true),"기타":form.sampling.other,
      "방지시설 명칭1":joinLines(prevention[0],"name"),"방지시설 대상물질1":joinLines(prevention[0],"target"),"방지시설방지효율1":joinLines(prevention[0],"efficiency",function(v){return withUnit(v,"%",true);}),"방지시설 명칭2":joinLines(prevention[1],"name"),"방지시설 대상물질2":joinLines(prevention[1],"target"),"방지시설방지효율2":joinLines(prevention[1],"efficiency",function(v){return withUnit(v,"%",true);}),
      "채취일":form.sampling.date,"시료채취자1":samplerSignature(form.sampling.samplers[0]),"시료채취자2":samplerSignature(form.sampling.samplers[1]),"채취시간":compactResultTime(form.sampling.time,""),
      "배출시설 명칭":form.operation.emission_facility,"연료사용량":operationLines(form.operation.fuel),"제품생산량":operationLines(form.operation.product),"소각량":operationLines(form.operation.incineration),"원료투입량":joinLines(materials,"amount"),"종류":joinLines(materials,"type"),"단위":joinLines(materials,"unit"),"방지시설":form.operation.prevention_facility,
      "측정항목1":joinLines(results[0],"item",function(v,row){return itemWithUnit(v,row.unit);}),"허용기준1":joinLines(results[0],"limit"),"측정분석값1":joinLines(results[0],"result"),"측정시간1":joinLines(results[0],"time",function(v){return compactResultTime(v,form.sampling.date);}),"측정분석방법1":joinLines(results[0],"method",function(v){return formatMethod(v,results[0].length===1);}),"비고1":joinLines(results[0],"memo"),
      "측정항목2":joinLines(results[1],"item",function(v,row){return itemWithUnit(v,row.unit);}),"허용기준2":joinLines(results[1],"limit"),"측정분석값2":joinLines(results[1],"result"),"측정시간2":joinLines(results[1],"time",function(v){return compactResultTime(v,form.sampling.date);}),"측정분석방법2":joinLines(results[1],"method",function(v){return formatMethod(v,results[1].length===1);}),"비고2":joinLines(results[1],"memo"),
      "분석기간":form.analysis_period,"상호":issuer.company||"드림포이엔","소재지 및 연락처1":issuer.address||"경기 안양시 만안구 덕천로152번길 25 (안양동) 비동 2005호","소재지 및 연락처2":issuer.phone||"031-420-2156","대표자 성명":issuer.representative||"하준명","발급번호":form.receipt_no
    };
    map.__cell={"배출가스유량(산소보정전)":withUnit(form.sampling.flow_before,"S㎥/분",true),"배출가스유량(산소보정후)":withUnit(form.sampling.flow_after,"S㎥/분",true)};map.__dateKo=dateKo;return map;
  }
  function xmlEscape(value){return String(value==null?"":value).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c];});}
  function inlineXml(value){return String(value==null?"":value).split(/\r?\n/).map(xmlEscape).join('</hp:t><hp:lineBreak/><hp:t>');}
  function regexEscape(value){return String(value).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}
  function setNamedCell(xml,name,value){
    var re=new RegExp('(<hp:tc\\b[^>]*\\bname="'+regexEscape(name)+'"[^>]*>)([\\s\\S]*?)(</hp:tc>)');
    return xml.replace(re,function(all,start,body,end){var first=true,replaced=body.replace(/<hp:t(?:\s[^>]*)?>[\s\S]*?<\/hp:t>/g,function(){if(!first)return "";first=false;return '<hp:t>'+inlineXml(value)+'</hp:t>';});replaced=replaced.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g,"");return start+replaced+end;});
  }
  function replacePlaceholder(xml,key,value){
    var token="$"+key+"$",paragraph=/<hp:p\b[\s\S]*?<\/hp:p>/g;
    return xml.replace(paragraph,function(block){if(block.indexOf(token)<0)return block;return block.split(token).join(inlineXml(value)).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g,"");});
  }
  function replacePreviewText(text,map){Object.keys(map).forEach(function(key){if(key.indexOf("__")===0)return;text=text.split("$"+key+"$").join(clean(map[key]));});[map.__cell["배출가스유량(산소보정전)"],map.__cell["배출가스유량(산소보정후)"]].forEach(function(value){text=text.replace("$배출가스유량$",clean(value));});text=text.replace(/\$측(?=>)/g,clean(map["측정분석방법2"]));return text.replace(/2026\s*년\s*00\s*월\s*00\s*일/g,map.__dateKo);}
  async function embedCompanySeal(zip){
    var sealResponse=await fetch(SEAL_URL,{cache:"no-store"});if(!sealResponse.ok)throw new Error("회사 직인 원본을 불러오지 못했습니다. assets/qualification_seal.jpg 파일을 확인해주세요.");
    zip.file("BinData/image2.jpg",await sealResponse.arrayBuffer());var manifest=zip.file("Contents/content.hpf");if(!manifest)throw new Error("HWPX 원본양식에서 Contents/content.hpf를 찾지 못했습니다.");
    var content=await manifest.async("string"),item='<opf:item id="image2" href="BinData/image2.jpg" media-type="image/jpg" isEmbeded="1"/>';
    if(/<opf:item\b[^>]*\bid="image2"[^>]*\/>/.test(content))content=content.replace(/<opf:item\b[^>]*\bid="image2"[^>]*\/>/,item);else content=content.replace("</opf:manifest>",item+"</opf:manifest>");
    zip.file("Contents/content.hpf",content);
  }
  async function generateHwpx(form){
    var manager=isReference(form)?referenceManager():templateManager();if(!manager)throw new Error("기준 양식 구성요소를 불러오지 못했습니다.");
    var blob=isReference(form)?await manager.generate(form):await manager.generate(form,form.template_ref,state.wizard&&state.wizard.form===form?state.wizard.source:null);
    return prepareReportBlob(blob,"성적서.hwpx","application/hwp+zip");
  }

  var preparedReportBlobs=new WeakSet();
  function brandingModule(){var module=window.DF_REPORT_BRANDING;if(!module||typeof module.normalize!=="function"||typeof module.inspect!=="function")throw Error("표준 워터마크·직인 구성요소를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");return module;}
  async function prepareReportBlob(blob,name,mime){
    if(fileExtension(name)!==".hwpx"&&mime!=="application/hwp+zip")return blob;
    if(preparedReportBlobs.has(blob))return blob;
    var prepared=await brandingModule().normalize(blob);preparedReportBlobs.add(prepared);return prepared;
  }

  async function nextVersion(reportId){var db=database();if(!db)throw Error("온라인 DB에 로그인해주세요.");var result=await db.from(FILE_TABLE).select("version_no").eq("report_id",reportId).order("version_no",{ascending:false}).limit(1).maybeSingle();if(result.error)throw result.error;return (Number(result.data&&result.data.version_no)||0)+1;}
  function generatedFileName(report,version){return safeName(report.report_no||report.source_receipt_no)+"_"+safeName(report.company_name)+"_"+safeName(report.facility_name)+"_성적서_v"+version+".hwpx";}
  async function uploadFileRecord(report,blob,fileName,role,mime,formSnapshot,allocatedVersion){
    needAction("upload");
    blob=await prepareReportBlob(blob,fileName,mime);
    var db=database(),user=currentUser();if(!db||!user)throw new Error("온라인 DB에 로그인해주세요.");var version=allocatedVersion||await nextVersion(report.id),path=reportStoragePath(report,fileName),upload=await db.storage.from(BUCKET).upload(path,blob,{contentType:mime||blob.type||"application/octet-stream",upsert:false});if(upload.error)throw upload.error;
    var payload={report_id:report.id,source_receipt_no:report.source_receipt_no||report.report_no,company_id:report.company_id,company_name:report.company_name,report_year:report.report_year,file_name:fileName,storage_path:path,file_role:role,version_no:version,form_snapshot:formSnapshot||null,mime_type:mime||blob.type||"application/octet-stream",file_size:Number(blob.size)||0,created_by:user.id,updated_by:user.id},saved=await db.from(FILE_TABLE).insert(payload).select("*").single();if(saved.error)throw saved.error;if(!saved.data)throw Error("파일 저장 결과를 확인하지 못했습니다. 새로고침 후 확인해주세요.");rememberFile(saved.data);return saved.data;
  }
  async function storeGeneratedFile(report,blob){var version=await nextVersion(report.id),name=generatedFileName(report,version);return recordGeneratedFile(report,blob,name,clone(report.form_data||{}),version);}
  // v120.38 저장공간 절약: 자동 생성 성적서는 파일 저장소에 올리지 않는다.
  // 입력값(form_snapshot)과 버전 기록만 남기고, 다시 받을 때는 저장된 입력값으로 같은 양식에서 새로 만든다.
  var VIRTUAL_PREFIX="df-virtual:";
  function isVirtualFile(file){return !!file&&String(file.storage_path||"").indexOf(VIRTUAL_PREFIX)===0;}
  async function recordGeneratedFile(report,blob,fileName,formSnapshot,version){
    needAction("upload");
    blob=await prepareReportBlob(blob,fileName,"application/hwp+zip");
    var db=database(),user=currentUser();if(!db||!user)throw new Error("온라인 DB에 로그인해주세요.");
    var payload={report_id:report.id,source_receipt_no:report.source_receipt_no||report.report_no,company_id:report.company_id,company_name:report.company_name,report_year:report.report_year,file_name:fileName,storage_path:VIRTUAL_PREFIX+reportStoragePath(report,fileName),file_role:"generated",version_no:version,form_snapshot:formSnapshot||null,mime_type:"application/hwp+zip",file_size:Number(blob.size)||0,created_by:user.id,updated_by:user.id},saved=await db.from(FILE_TABLE).insert(payload).select("*").single();
    if(saved.error)throw saved.error;if(!saved.data)throw Error("성적서 기록 결과를 확인하지 못했습니다. 새로고침 후 확인해주세요.");rememberFile(saved.data);return saved.data;
  }
  async function regeneratedBlob(file){
    var snapshot=file&&file.form_snapshot;
    if(!snapshot&&file&&file.id){var db=database();if(!db)throw new Error("온라인 DB에 로그인해주세요.");var r=await db.from(FILE_TABLE).select("form_snapshot").eq("id",file.id).maybeSingle();if(r.error)throw r.error;snapshot=r.data&&r.data.form_snapshot;}
    var form=snapshot?clone(snapshot):null;
    if(!form)throw Error("이 버전의 입력값이 없어 파일을 다시 만들 수 없습니다. 성적서를 열어 다시 생성해주세요.");
    if(!isReference(form)){
      var manager=templateManager();if(!manager)throw Error("기준 양식 구성요소를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");
      var ref=form.template_ref,id=ref&&(typeof ref==="string"?ref:ref.id);
      if(id&&!manager.getById(id)&&typeof manager.load==="function")await manager.load();
    }
    var blob=await generateHwpx(form);
    return blob;
  }
  function downloadBlob(blob,name){var url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name||"성적서.hwpx";a.style.display="none";document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},30000);}

  function bindDrop(){
    var zone=byId("rhxDropZone"),input=byId("rhxFileInput"),select=byId("rhxUploadReport");if(!zone||!input)return;
    zone.onclick=function(event){if(event.target===input||event.target===select)return;if(!select.value)return window.alert("먼저 연결할 접수번호를 선택해주세요.");input.click();};input.onchange=function(){uploadRevisions(input.files,select.value);};
    ["dragenter","dragover"].forEach(function(type){zone.addEventListener(type,function(e){e.preventDefault();e.stopPropagation();zone.classList.add("dragging");});});["dragleave","drop"].forEach(function(type){zone.addEventListener(type,function(e){e.preventDefault();e.stopPropagation();zone.classList.remove("dragging");if(type==="drop"){if(!select.value)return window.alert("먼저 연결할 접수번호를 선택해주세요.");uploadRevisions(e.dataTransfer&&e.dataTransfer.files,select.value);}});});
  }
  async function uploadRevisions(fileList,reportId){
    if(state.uploadBusy||!askAction("upload"))return;var report=historyData().reports.find(function(r){return String(r.id)===String(reportId);});if(!report)return window.alert("연결할 접수번호를 선택해주세요.");if(report.status==="issued"&&!askAction("update"))return;var files=Array.prototype.slice.call(fileList||[]).filter(function(file){return file&&file.name&&/\.(hwpx|hwp|pdf)$/i.test(file.name)&&Number(file.size)<=MAX_FILE_SIZE;});if(!files.length)return window.alert("HWPX, HWP 또는 PDF 파일을 선택해주세요. 파일당 최대 50MB입니다.");var ctx=reportReadContext();state.uploadBusy=true;
    try{if(report._listOnly){report=await readReportDetail(ctx,clean(report.source_receipt_no||report.report_no),report);if(report.status==="issued")needAction("update");}
      for(var i=0;i<files.length;i++){var f=files[i],ext=(f.name.split(".").pop()||"").toLowerCase(),role=ext==="pdf"?"pdf":"revised";await uploadFileRecord(report,f,f.name,role,f.type||(ext==="hwpx"?"application/hwp+zip":"application/octet-stream"));}report=await invalidateCompletedReport(report);var refreshWarning=await refreshStoredReportFiles(report.id,ctx);render();window.alert("수정파일을 새 버전으로 저장했습니다. 이전 파일도 그대로 보관됩니다.\n최종 입력값을 확인한 뒤 작성완료·반기 반영을 눌러주세요."+refreshWarning);}catch(error){window.alert("수정파일 업로드 실패\n\n"+migrationMessage(error));}finally{state.uploadBusy=false;var input=byId("rhxFileInput");if(input)input.value="";}
  }
  async function refreshStoredReportFiles(reportId,ctx){
    try{await refreshReportFiles(reportId,ctx);return "";}
    catch(error){requireReportContext(ctx);diag("warn","파일 저장 완료 · 목록 재조회 보류",clean(error.message||error));return "\n파일 저장은 완료됐지만 목록을 다시 확인하지 못했습니다. 새로고침해주세요.";}
  }
  async function refreshReportFiles(reportId,ctx){
    ctx=ctx||reportReadContext();requireReportContext(ctx);var rootYear=state.year,h=activeFolderHistory(),report=historyData().reports.find(function(r){return clean(r.id)===clean(reportId);}),year=Number(report&&report.report_year)||rootYear;
    var rows=await fetchPages(FILE_TABLE,FILE_LIST_COLUMNS,function(query){return query.eq("report_id",reportId).eq("report_year",year).is("archived_at",null).order("updated_at",{ascending:false}).order("id",{ascending:true});});
    requireReportContext(ctx);if(state.year!==rootYear||h&&activeFolderHistory()!==h)throw Error("조회 화면이 변경되었습니다. 현재 화면에서 목록을 새로고침해주세요.");
    var valid=rows.filter(function(file){return !retiredFile(file);});if(year===Number(state.year))state.files=state.files.filter(function(file){return String(file.report_id)!==String(reportId);}).concat(valid);if(h){h.revision++;h.data.files=h.data.files.filter(function(file){return String(file.report_id)!==String(reportId);}).concat(valid);}
    return rows;
  }
  async function storedBlob(file){var db=database();if(!db||!file)throw new Error("파일 정보를 찾지 못했습니다.");if(isVirtualFile(file))return regeneratedBlob(file);var result=await db.storage.from(BUCKET).download(file.storage_path);if(result.error)throw result.error;return result.data;}
  function reportForFile(file){return historyData().reports.find(function(r){return String(r.id)===String(file&&file.report_id);})||null;}
  var downloadReadyBlobs=new WeakSet();
  async function prepareDownloadBlob(blob,file){
    if(fileExtension(file&&file.file_name)!==".hwpx"&&(!file||file.mime_type!=="application/hwp+zip"))return blob;
    if(downloadReadyBlobs.has(blob))return blob;
    var module=window.DF_REPORT_BRANDING;
    if(!module||typeof module.prepareDownload!=="function")throw Error("성적서 그림 확인 구성요소를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");
    var ready=await module.prepareDownload(blob);downloadReadyBlobs.add(ready);return ready;
  }
  async function currentDownloadBlob(file){return prepareDownloadBlob(await storedBlob(file),file);}
  function latestBrandingCandidates(reports){return (reports||[]).map(function(report){return latestFile(report.id);}).filter(function(file){return file&&fileExtension(file.file_name)===".hwpx";});}
  async function assertLatestBrandingFile(file){
    var result=await database().from(FILE_TABLE).select("*").eq("report_id",file.report_id).is("archived_at",null).order("version_no",{ascending:false}).limit(1).maybeSingle();
    if(result.error)throw result.error;
    if(!result.data||String(result.data.id)!==String(file.id))throw Error("최신 버전이 변경되었습니다. 새로고침 후 최신 HWPX에 적용해주세요.");
    return result.data;
  }
  async function createStandardizedVersion(file){
    needAction("upload");
    if(!file||fileExtension(file.file_name)!==".hwpx")throw Error("HWPX 파일에 적용할 수 있습니다.");
    var report=reportForFile(file);if(!report)throw Error("연결된 성적서를 찾지 못했습니다.");
    file=await assertLatestBrandingFile(file);
    var blob=await storedBlob(file),module=brandingModule(),info=await module.inspect(blob);
    if(info.standardized)return null;
    var prepared=await prepareReportBlob(blob,file.file_name,"application/hwp+zip");
    await assertLatestBrandingFile(file);
    var version=await nextVersion(report.id),name=safeName(file.file_name.replace(/\.hwpx$/i,"").replace(/_표준직인_v\d+$/,"").replace(/_v\d+$/,""))+"_표준직인_v"+version+".hwpx";
    // Branding changes only: preserve the measured data and the issued report's completion snapshot.
    return uploadFileRecord(report,prepared,name,file.file_role||"revised","application/hwp+zip",file.form_snapshot?clone(file.form_snapshot):null,version);
  }
  async function applyReportBranding(files,button){
    if(state.uploadBusy)return;if(!files.length)return window.alert("최신 저장본이 HWPX인 성적서가 없습니다.");
    state.uploadBusy=true;var saved=0,skipped=0,failed=[],label=button&&button.textContent;
    if(button)button.disabled=true;
    try{for(var i=0;i<files.length;i++){if(button)button.textContent="적용 중 "+(i+1)+" / "+files.length;try{if(await createStandardizedVersion(files[i]))saved++;else skipped++;}catch(error){failed.push(files[i].file_name+": "+(error.message||error));}}
      render();window.alert("표준 워터마크·직인 적용본 "+saved+"건을 새 버전으로 저장했습니다.\n이미 적용된 파일 "+skipped+"건"+(failed.length?"\n\n적용하지 못한 파일:\n"+failed.join("\n"):""));
    }finally{state.uploadBusy=false;if(button){button.disabled=false;button.textContent=label;}}
  }
  function retired(value){var api=window.DF_RECEIPT_RETIREMENT;return !!(api&&api.isRetired(value));}
  function retiredFile(file){var report=reportForFile(file);return retired(report||file);}
  function bulkCandidates(group,allVersions){
    var reports=(group&&group.reports||[]).filter(function(r){return !r.archived_at&&!retired(r);}),byId=new Map(reports.map(function(r){return [String(r.id),r];}));
    var files=(group&&group.files||[]).filter(function(f){return !f.archived_at&&fileExtension(f.file_name)===".hwpx"&&byId.has(String(f.report_id))&&!retired(byId.get(String(f.report_id)));});
    files.sort(function(a,b){var ar=byId.get(String(a.report_id)),br=byId.get(String(b.report_id));return clean(br.updated_at).localeCompare(clean(ar.updated_at))||Number(b.version_no||0)-Number(a.version_no||0)||clean(b.updated_at||b.created_at).localeCompare(clean(a.updated_at||a.created_at));});
    var seen=new Set();return files.filter(function(f){var r=byId.get(String(f.report_id)),key=clean(r.source_receipt_no||r.report_no)||String(r.id);if(!allVersions&&seen.has(key))return false;seen.add(key);return true;}).sort(function(a,b){var ar=byId.get(String(a.report_id)),br=byId.get(String(b.report_id)),af=clean(ar.facility_name||ar.form_data&&ar.form_data.request&&ar.form_data.request.stack_name),bf=clean(br.facility_name||br.form_data&&br.form_data.request&&br.form_data.request.stack_name);return af.localeCompare(bf,'ko',{numeric:true})||clean(ar.measurement_date).localeCompare(clean(br.measurement_date))||clean(ar.source_receipt_no||ar.report_no).localeCompare(clean(br.source_receipt_no||br.report_no),'ko',{numeric:true})||Number(a.version_no||0)-Number(b.version_no||0)||clean(a.id).localeCompare(clean(b.id));});
  }
  function bulkFileName(file,parent){var report=parent||reportForFile(file)||{},receipt=clean(report.source_receipt_no||report.report_no||file.source_receipt_no)||"접수번호미등록",facility=clean(report.facility_name||report.form_data&&report.form_data.request&&report.form_data.request.stack_name),parts=[receipt,facility,file.file_name];return parts.filter(Boolean).join('_');}
  function bindBulkDownloads(group){var button=byId('rhxBulkDownload'),scope=byId('rhxBulkScope'),status=byId('rhxBulkStatus');if(!button||!scope)return;function count(){var n=bulkCandidates(group,scope.value==='all').length;button.disabled=state.bulkBusy||!n;scope.disabled=state.bulkBusy;if(status){var available=new Set(bulkCandidates(group,true).map(function(f){return String(f.report_id);})),missing=(group.reports||[]).filter(function(r){return !r.archived_at&&!retired(r)&&!available.has(String(r.id));}).length;status.textContent=n+'개 HWPX'+(missing?' · HWPX 없는 접수 '+missing+'건':'');}}scope.onchange=count;button.onclick=function(){downloadCompanyHwpx(group,scope.value==='all',button,status);};count();}
  async function downloadCompanyHwpx(group,allVersions,button,status){
    if(state.bulkBusy)return;state.bulkBusy=true;var label=button&&button.textContent,scope=byId('rhxBulkScope');if(button)button.disabled=true;if(scope)scope.disabled=true;
    try{needAction('view');var downloadYear=state.year,companyName=group.name,reportSnapshot=new Map((group.reports||[]).map(function(r){return [String(r.id),clone(r)];})),files=bulkCandidates(group,allVersions).map(function(f){return Object.assign({},f);}),merger=window.DF_REPORT_MERGE;if(!merger)throw Error('한글 합본 구성요소를 불러오지 못했습니다. 새로고침해주세요.');var blob=await merger.create({files:files,title:companyName+' '+downloadYear+' 성적서 합본',load:function(file){needAction('view');if(retired(reportSnapshot.get(String(file.report_id))||file))throw Error('삭제된 접수자료입니다. 목록을 새로고침해주세요.');return currentDownloadBlob(file);},progress:function(done,total){if(button)button.textContent=done===total?'한글 합본 구성 중…':'받는 중 '+done+' / '+total;if(status)status.textContent=done+' / '+total+'개';}});downloadBlob(blob,safeName(companyName)+'_'+downloadYear+'_성적서합본_'+(allVersions?'모든버전':'접수별최신')+'.hwpx');if(status)status.textContent=files.length+'개 성적서 · HWPX 1개 다운로드 완료';}
    catch(error){if(status)status.textContent='다운로드 중단';window.alert(error.message||error);}
    finally{state.bulkBusy=false;if(button){button.disabled=false;button.textContent=label;}if(scope)scope.disabled=false;if(button!==byId('rhxBulkDownload')){var activeGroup=selectedGroup();if(activeGroup)bindBulkDownloads(activeGroup);}}
  }
  async function downloadStoredFile(file){try{var blob=await currentDownloadBlob(file);downloadBlob(blob,file.file_name);}catch(error){window.alert("파일을 받지 못했습니다.\n\n"+(error.message||error));}}
  async function openFilePreview(file,autoPrint){
    if(!file)return;try{
      // Preview the stored document itself; a generic HTML form cannot represent facility merges.
      var blob=await storedBlob(file),ext=(file.file_name.split(".").pop()||"").toLowerCase();if(ext==="hwpx")return openHwpxImagePreview(file,blob,autoPrint);if(autoPrint&&ext==="pdf"){var url=URL.createObjectURL(blob),w=window.open(url,"_blank");if(!w)window.alert("인쇄 창이 차단되었습니다.");setTimeout(function(){URL.revokeObjectURL(url);},60000);return;}
      var preview=window.DF_QUALITY_FILE_PREVIEW;if(!preview||typeof preview.open!=="function")throw new Error("파일 미리보기 모듈을 불러오지 못했습니다.");await preview.open({name:file.file_name,mime:file.mime_type,size:file.file_size,blob:blob});
    }catch(error){window.alert("미리보기를 열지 못했습니다.\n\n"+(error.message||error));}
  }
  function previewForm(raw){
    var form=ensureArrays(clone(raw||{}));
    form.request.height=withUnit(form.request.height,"m",true);form.request.diameter=withUnit(form.request.diameter,"m",true);
    [["temperature","℃"],["humidity","%"],["pressure","mmHg"],["wind_speed","m/s"],["standard_oxygen","%"],["measured_oxygen","%"],["flow_before","S㎥/분"],["flow_after","S㎥/분"],["moisture","%"],["gas_temperature","℃"],["gas_velocity","m/s"]].forEach(function(pair){form.sampling[pair[0]]=withUnit(form.sampling[pair[0]],pair[1],true);});
    form.sampling.prevention_rows.forEach(function(row){row.efficiency=withUnit(row.efficiency,"%",true);});
    ["fuel","product","incineration"].forEach(function(key){form.operation[key].forEach(function(row){row.amount=withUnit(row.amount,row.unit,false);});});
    form.results.forEach(function(row){row.item=itemWithUnit(row.item,row.unit);});return form;
  }
  function openGeneratedPreview(report,snapshot,autoPrint){var css="report_writer.css?v=120372100",base="";try{base=new URL(".",document.baseURI).href;css=new URL(css,document.baseURI).href;}catch(ignore){}var title=(report.report_no||"성적서")+" "+(report.company_name||""),html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><base href="'+attr(base)+'"><title>'+esc(title)+'</title><link rel="stylesheet" href="'+attr(css)+'"></head><body class="rpt-print-window"><div class="rpt-print-tools"><b>'+esc(title)+'</b><button onclick="window.print()">인쇄 / PDF</button></div><main class="rpt-print-document">'+legacy._test.sheetHtml(previewForm(snapshot),true)+'</main>'+(autoPrint?'<script>addEventListener("load",function(){setTimeout(function(){print()},500)})<\/script>':'')+'</body></html>';var w=window.open("","_blank");if(!w)return window.alert("미리보기 창이 차단되었습니다.");w.document.write(html);w.document.close();}
  async function openHwpxImagePreview(file,blob,autoPrint){
    var preview=window.DF_HWPX_PREVIEW;if(!preview||typeof preview.render!=="function")throw Error("HWPX 미리보기 구성요소를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");
    blob=await prepareDownloadBlob(blob,file);
    var view=await preview.render(blob,{name:file.file_name});revokePreview();state.previewView=view;
    var old=byId("rhxPreviewModal");if(old)old.remove();
    var modal=document.createElement("div");modal.id="rhxPreviewModal";modal.className="rhx-preview-modal";modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label',file.file_name);modal.setAttribute('data-df-modal-root','');
    modal.innerHTML='<div class="rhx-preview-card"><header><div><b>'+esc(file.file_name)+'</b><small>저장된 HWPX의 실제 본문과 표를 표시합니다.</small></div><nav><button class="rhx-btn" id="rhxPreviewPrint">인쇄</button><button class="rhx-btn" id="rhxPreviewDownload">HWPX 다운로드</button><button class="rhx-btn" id="rhxPreviewClose">닫기</button></nav></header><div class="rhx-preview-body"></div></div>';
    modal.querySelector('.rhx-preview-body').appendChild(view.element);document.body.appendChild(modal);
    byId("rhxPreviewClose").onclick=function(){modal.remove();revokePreview();};byId("rhxPreviewDownload").onclick=function(){downloadBlob(blob,file.file_name);};byId("rhxPreviewPrint").onclick=function(){Promise.resolve(view.print()).catch(function(e){window.alert(e.message||e);});};
    if(autoPrint)Promise.resolve(view.print()).catch(function(e){window.alert(e.message||e);});
  }
  function revokePreview(){if(state.previewView){state.previewView.destroy();state.previewView=null;}if(state.previewUrl){try{URL.revokeObjectURL(state.previewUrl);}catch(ignore){}state.previewUrl="";}}
  var archiveBusy=new Set();
  async function archiveFile(file){
    if(!askAction("delete"))return;
    if(!file||archiveBusy.has(file.id))return;
    var db=database(),user=currentUser();if(!db||!user)return window.alert("온라인 DB에 로그인해주세요.");
    if(!window.confirm('"'+file.file_name+'" (v'+Number(file.version_no||1)+')을 파일 목록에서 삭제할까요?\n원본 접수자료, 작성내용과 다른 버전은 유지됩니다.'))return;
    archiveBusy.add(file.id);
    try{var query=db.from(FILE_TABLE).update({archived_at:new Date().toISOString(),archived_by:user.id,updated_by:user.id}).eq("id",file.id).eq("report_id",file.report_id).is("archived_at",null);if(file.updated_at)query=query.eq("updated_at",file.updated_at);var result=await query.select("*").maybeSingle();if(result.error)throw result.error;if(!result.data)throw Error("파일이 이미 변경되었거나 삭제 권한이 없습니다. 새로고침 후 확인해주세요.");forgetFile(file.id);renderCompanyFolder();}
    catch(error){window.alert("파일을 삭제하지 못했습니다.\n\n"+migrationMessage(error));}
    finally{archiveBusy.delete(file.id);}
  }

  function openReports(){if(!canUse()){var root=byId("dfMeasurementReportApp");if(root)root.innerHTML='<div class="rhx-error"><b>드림포이엔 자료실 열람 권한이 필요합니다.</b></div>';return;}
    if(state.wizard&&(!state.wizard.userId||state.wizard.userId===currentUser()?.id)){render();refreshWizardCompany(state.wizard);return refreshOpenResults(state.wizard);}
    return loadData(false);
  }
  function health(){return {version:VERSION,ok:!!byId("dfMeasurementReportApp"),sources:state.sources.length,reports:state.reports.length,files:state.files.length};}
  var navigation={
    capture:function(){return {key:state.wizard?'writer:'+sourceReceipt(state.wizard.source):state.selectedCompany?'company:'+state.selectedCompany:'folders',data:{company:state.selectedCompany,receipt:state.wizard?sourceReceipt(state.wizard.source):'',year:state.year},value:{catalogOwner:currentUser()?.id,catalogDb:database(),year:state.year,query:state.query,selectedCompany:state.selectedCompany,wizard:state.wizard,folderHistory:activeFolderHistory()}};},
    dismissOverlay:function(){return closeWizardPanel();},
    canLeave:function(){return !state.loading&&!state.uploadBusy&&!state.bulkBusy&&!(state.wizard&&state.wizard.busy);},
    restore:async function(snapshot){
      var v=snapshot.value,data=snapshot.data||{};
      if(v){var ctx=reportReadContext(),cached=v.folderHistory;
        if(v.wizard?.userId&&v.wizard.userId!==ctx.userId||v.catalogOwner&&v.catalogOwner!==ctx.userId||v.catalogDb&&v.catalogDb!==ctx.db)throw Error("로그인이 변경되었습니다. 성적서를 다시 열어주세요.");
        Object.assign(state,{year:v.year,query:v.query,selectedCompany:v.selectedCompany,wizard:v.wizard});
        if(cached&&cached.owner===ctx.userId&&cached.db===ctx.db)folderHistory=cached;
        else if(state.selectedCompany)resetFolderHistory(state.selectedCompany);
        var h=activeFolderHistory();
        if(h&&(!templateLoad||templateLoad.key!==state.selectedCompany||templateLoad.db!==ctx.db||templateLoad.owner!==ctx.userId)){
          h.resources=null;h.resourcesReady=false;
          if(state.wizard){await Promise.all([loadCompanyBasics(),ensureTemplates()]);requireReportContext(ctx);}
        }
        render();if(state.wizard)await refreshOpenResults(state.wizard);return;}
      if(data.year)state.year=Number(data.year);state.wizard=null;state.selectedCompany=data.company||'';await loadData(true);
      if(data.receipt)await openWizard(data.receipt);else render();
    }
  };
  function init(){loadFilters();legacy=window.DF_REPORT_WRITER||{};
    if(referenceManager())referenceManager().configure({wizard:function(){return state.wizard;},database:database,currentUser:currentUser,needAction:needAction,persist:persistReport,render:renderWizard,download:downloadBlob,recovered:function(report){rememberReport(report);}});
    if(templateManager())templateManager().configure({database:database,currentUser:currentUser,companies:sourceCompanies,downloadBlob:downloadBlob,onChanged:function(){render();}});window.DF_REPORT_WRITER=Object.assign({},legacy,{currentForMeasurein:function(){var w=state.wizard;return w&&w.form?{form:w.form,receiptNo:sourceReceipt(w.source),company:w.form.requester&&w.form.requester.company||sourceCompany(w.source),facility:sourceFacility(w.source)}:(legacy.currentForMeasurein?legacy.currentForMeasurein():null);},version:VERSION,navigation:navigation,openReports:openReports,healthHwpx:health,_hwpxTest:{readReportReception:readReportReception,checkReportDateWarning:checkReportDateWarning,folderHistory:{currentMonth:currentMonth,reset:resetFolderHistory,load:loadFolderPeriod,view:historyView,page:historyPage,data:historyData,render:renderCompanyFolder,open:openCompanyFolder,get:function(){return activeFolderHistory();}},folderLookup:folderLookup,loadData:loadData,refreshReportFiles:refreshReportFiles,syncCompanyBasics:syncCompanyBasics,loadCompanyBasics:loadCompanyBasics,findCompany:findCompany,companyGroups:companyGroups,mapTemplateValues:mapTemplateValues,unitIssues:unitIssues,onePageIssues:onePageIssues,setNamedCell:setNamedCell,replacePlaceholder:replacePlaceholder,generateHwpx:generateHwpx,embedCompanySeal:embedCompanySeal,currentDownloadBlob:currentDownloadBlob,compactResultTime:compactResultTime,formatMethod:formatMethod,withUnit:withUnit,resultUnit:resultUnit,reportStoragePath:reportStoragePath,completeReport:completeReport,reportCompletionIssues:reportCompletionIssues,invalidateCompletedReport:invalidateCompletedReport,persistReport:persistReport,state:state,applyCommonMethod:applyCommonMethod,applyCommonMethods:applyCommonMethods,updateResultField:updateResultField,openWizard:openWizard,renderWizard:renderWizard,reconnectTemplate:reconnectTemplate,archiveFile:archiveFile,nextVersion:nextVersion,uploadFileRecord:uploadFileRecord,storeGeneratedFile:storeGeneratedFile,isVirtualFile:isVirtualFile,storedBlob:storedBlob,prepareReportBlob:prepareReportBlob,createStandardizedVersion:createStandardizedVersion,latestBrandingCandidates:latestBrandingCandidates,applyReportBranding:applyReportBranding,saveWizard:saveWizard,uploadRevisions:uploadRevisions,openHwpxImagePreview:openHwpxImagePreview,renderCompanyFolder:renderCompanyFolder,bulkCandidates:bulkCandidates,bulkFileName:bulkFileName,downloadCompanyHwpx:downloadCompanyHwpx}});diag("info","HWPX 간편 성적서 모듈 준비 완료","시설별 원본 양식 자동 연결 · 셀 병합 보존 · 저장 파일 버전 유지");}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
