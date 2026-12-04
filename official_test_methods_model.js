/* Dedicated official test-method documents; existing quality/approval documents stay separate. */
(function (global) {
  'use strict';
  const CATEGORY='official_test_method',BUCKET='quality-documents',TABLE='quality_documents';
  const CATALOG='official_test_method_catalog',CATALOG_ID='386fbd8e-2172-4432-bbc4-c878707e3131';
  const MAX_FILE_SIZE=50*1024*1024,MAX_BODY_SIZE=1024*1024,MAX_HISTORY=100;
  const DOMAINS=Object.freeze(['대기','수질','폐기물','악취','실내공기질','소음·진동','공통','기타']);
  const TYPES=Object.freeze({pdf:'application/pdf',hwp:'application/x-hwp',hwpx:'application/hwp+zip',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'});
  const text=value=>String(value??'');
  const copy=value=>JSON.parse(JSON.stringify(value));
  const bytes=value=>new TextEncoder().encode(value).length;
  function failure(message,code){const error=new Error(message);if(code)error.code=code;return error;}
  function field(value,label,max,trim=true){const out=trim?text(value).trim():text(value);if(out.length>max)throw failure(label+'의 길이를 확인해주세요.','VALIDATION');return out;}
  function defaultCatalog(){
    return {revision:'',nodes:[
      {id:'general',parentId:'',name:'총칙'},
      {id:'inorganic',parentId:'',name:'무기물'},
      {id:'volatile-organic',parentId:'',name:'휘발성유기화합물'}
    ]};
  }
  function categoryName(value){
    const name=field(value,'분류명',80);
    if(!name)throw failure('분류명을 입력해주세요.','VALIDATION');
    return name;
  }
  const categoryKey=name=>name.normalize('NFKC').toLowerCase();
  function planCategories(snapshot,parentId,input){
    if(!Array.isArray(snapshot?.nodes))throw failure('분류 목차를 다시 열고 추가해주세요.','CONFLICT');
    const existing=new Set(snapshot.nodes.filter(node=>node.parentId===parentId).map(node=>categoryKey(node.name.trim())));
    const entered=new Set(),names=[],duplicates=[],invalid=[];
    for(const [index,raw] of text(input).split(/\r\n?|\n/).entries()){
      const name=raw.trim(),line=index+1;
      if(!name)continue;
      if(name.length>80){invalid.push(line);continue;}
      const key=categoryKey(name);
      if(existing.has(key))duplicates.push({name,line,existing:true});
      else if(entered.has(key))duplicates.push({name,line,existing:false});
      else{names.push(name);entered.add(key);}
    }
    return {names,duplicates,invalid};
  }
  function validateNodes(nodes){
    if(!Array.isArray(nodes))throw failure('분류 목차를 확인할 수 없습니다.','CATALOG');
    const parents=new Map(),siblings=new Map();
    for(const node of nodes){
      if(!node||typeof node.id!=='string'||!node.id||typeof node.parentId!=='string'||typeof node.name!=='string'||parents.has(node.id))throw failure('분류 목차를 확인할 수 없습니다.','CATALOG');
      const name=categoryKey(categoryName(node.name));
      if(!siblings.has(node.parentId))siblings.set(node.parentId,new Set());
      const names=siblings.get(node.parentId);
      if(names.has(name))throw failure('같은 위치에 동일한 분류명이 있습니다.','VALIDATION');
      names.add(name);parents.set(node.id,node.parentId);
    }
    for(const id of parents.keys()){
      let depth=0,current=id;
      while(current){
        if(!parents.has(current))throw failure('상위 분류를 찾을 수 없습니다.','CATALOG');
        if(++depth>3)throw failure('분류는 대·중·소분류까지 만들 수 있습니다.','VALIDATION');
        current=parents.get(current);
      }
    }
    return nodes;
  }
  function categorySubtree(nodes,id){
    if(typeof id!=='string'||!id||id==='all'||id==='unfiled')throw failure('삭제할 분류를 선택해주세요.','VALIDATION');
    const children=new Map(nodes.map(node=>[node.id,[]]));
    if(!children.has(id))throw failure('선택한 분류가 변경되었습니다. 목차를 새로고침해주세요.','CONFLICT');
    for(const node of nodes)if(node.parentId)children.get(node.parentId).push(node.id);
    const subtree=new Set([id]);
    // A Set visits newly added children as well, including their descendants.
    for(const parent of subtree)for(const child of children.get(parent))subtree.add(child);
    return subtree;
  }
  function nextUpdate(prior){
    const previous=Date.parse(prior);
    return new Date(Number.isFinite(previous)?Math.max(Date.now(),previous+1):Date.now()).toISOString();
  }
  function isoDate(value){
    const date=text(value).trim();if(!date)return '';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw failure('시행일을 올바른 날짜로 입력해주세요.','VALIDATION');
    return date;
  }
  function sourceUrl(value){
    const source=field(value,'출처 주소',2048);if(!source)return '';
    let url;try{url=new URL(source);}catch(_){throw failure('출처 주소는 http 또는 https 주소로 입력해주세요.','VALIDATION');}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw failure('출처 주소는 인증정보가 없는 http 또는 https 주소만 사용할 수 있습니다.','VALIDATION');
    return url.href;
  }
  function normalize(values={}){
    const title=field(values.title,'문서명',300);if(!title)throw failure('문서명을 입력해주세요.','VALIDATION');
    const domain=text(values.domain||'대기').trim(),status=text(values.status||'active').trim();
    if(!DOMAINS.includes(domain))throw failure('분야를 선택해주세요.','VALIDATION');
    if(!['active','draft','obsolete'].includes(status))throw failure('문서 상태를 확인해주세요.','VALIDATION');
    const body=text(values.body);if(bytes(body)>MAX_BODY_SIZE)throw failure('본문은 1MB 이하로 입력해주세요.','VALIDATION');
    return {title,docNo:field(values.docNo,'시험법 번호',100),version:field(values.version||'0','개정번호',80),status,domain,effectiveDate:isoDate(values.effectiveDate),sourceUrl:sourceUrl(values.sourceUrl),body,note:field(values.note,'비고',4000,false)};
  }
  function ownedPath(path){
    const value=text(path);
    return value.startsWith(CATEGORY+'/')&&value.length<=1200&&!/[\\\x00-\x1f?#]/.test(value)&&!value.split('/').some(part=>part==='..'||part==='.'||!part);
  }
  function assertRow(row){if(!row||row.category!==CATEGORY||!text(row.id))throw failure('공정시험법 문서를 확인할 수 없습니다.','CATEGORY');return row;}
  function historyItems(value){
    if(value==null)return [];
    if(!Array.isArray(value)||value.length>MAX_HISTORY)throw failure('이전 파일 이력이 올바르지 않거나 100건을 초과했습니다.','HISTORY_LIMIT');
    return value.map(item=>{
      if(!item||typeof item!=='object'||Array.isArray(item)||!ownedPath(item.storage_path))throw failure('이전 파일의 보관 경로를 확인해주세요.','FILE_PATH');
      return {...copy(item),file_name:field(item.file_name,'이전 파일명',512),storage_path:field(item.storage_path,'이전 파일 경로',1200),mime_type:field(item.mime_type,'파일 형식',150),file_size:Number(item.file_size)||0,version:field(item.version,'이전 개정번호',80),replaced_at:field(item.replaced_at,'이전 파일 보관일',80)};
    });
  }
  function documentMetadata(row){
    try{const parsed=JSON.parse(text(row?.content));return parsed&&parsed.kind===CATEGORY&&parsed.schema===1?parsed:null;}catch(_){return null;}
  }
  function decode(row){
    assertRow(row);const metadata=documentMetadata(row);
    const data=metadata||{};
    return {...row,title:text(row.title),docNo:text(row.doc_no),version:text(row.version||'0'),status:text(row.status||'active'),domain:DOMAINS.includes(data.domain)?data.domain:'대기',effectiveDate:text(data.effectiveDate),sourceUrl:text(data.sourceUrl),body:metadata?text(data.body):text(row.content),note:text(data.note),history:historyItems(data.history),categoryId:text(data.categoryId)};
  }
  function validateFile(file){
    if(!file||typeof file.name!=='string'||!file.name.trim()||file.name.length>512||/[\x00-\x1f]/.test(file.name))throw failure('업로드할 파일을 선택해주세요.','FILE_VALIDATION');
    const extension=file.name.split('.').pop().toLowerCase();
    if(!Object.hasOwn(TYPES,extension)||/^(text\/html|image\/svg\+xml|(?:text|application)\/(?:javascript|x-javascript))$/i.test(file.type||''))throw failure('PDF·HWP·HWPX·DOCX·TXT·PNG·JPG 파일을 업로드해주세요.','FILE_VALIDATION');
    if(!Number.isFinite(Number(file.size))||Number(file.size)<=0||Number(file.size)>MAX_FILE_SIZE)throw failure('파일 크기는 0바이트보다 크고 50MB 이하여야 합니다.','FILE_VALIDATION');
    return {name:file.name,extension,mimeType:TYPES[extension],size:Number(file.size)};
  }
  function validatePdf(file){
    const info=validateFile(file),type=text(file.type).toLowerCase();
    if(info.extension!=='pdf'||type&&!['application/pdf','application/octet-stream'].includes(type))throw failure('PDF 파일만 업로드해주세요.','FILE_VALIDATION');
    return info;
  }
  function pdfValues(file){
    validatePdf(file);
    return normalize({title:file.name.replace(/\.pdf$/i,'').trim().slice(0,300)||'공정시험법',docNo:'',version:'0',status:'active',domain:'공통',body:'',note:''});
  }
  async function pdfHeader(file){
    const part=file.slice(0,1024);let buffer;
    if(typeof part.arrayBuffer==='function')buffer=await part.arrayBuffer();
    else if(typeof global.FileReader==='function')buffer=await new Promise((resolve,reject)=>{const reader=new global.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(failure('PDF 파일을 읽지 못했습니다. 파일을 다시 선택해주세요.','FILE_VALIDATION'));reader.onabort=()=>reject(failure('PDF 파일 읽기가 중단되었습니다. 다시 선택해주세요.','FILE_VALIDATION'));reader.readAsArrayBuffer(part);});
    else if(typeof part.text==='function')return part.text();
    else throw failure('PDF 파일을 읽을 수 없습니다. 파일 선택으로 다시 올려주세요.','FILE_VALIDATION');
    return Array.from(new Uint8Array(buffer),byte=>String.fromCharCode(byte)).join('');
  }
  function staged(error,stage){const result=failure(stage+' 실패: '+(error?.message||String(error)),error?.code);if(error?.cleanupWarning)result.cleanupWarning=error.cleanupWarning;return result;}
  function uniquePath(file){
    const uuid=global.crypto?.randomUUID?.();if(!uuid)throw failure('안전한 파일명을 만들 수 없습니다. 브라우저를 새로고침해주세요.','UPLOAD');
    const safe=file.name.replace(/[^0-9A-Za-z._-]/g,'_').slice(-180)||('document.'+file.extension);
    return CATEGORY+'/'+uuid+'_'+safe;
  }
  function repository({getSession,can}={}){
    if(typeof getSession!=='function'||typeof can!=='function')throw failure('공정시험법 연결 설정을 확인해주세요.','CONFIG');
    function capture(){const session=getSession()||{};if(!session.client||!text(session.userId))throw failure('로그인 후 공정시험법을 확인해주세요.','SESSION');return {client:session.client,userId:text(session.userId)};}
    function same(token){const session=getSession()||{};return session.client===token.client&&text(session.userId)===token.userId;}
    function active(token){if(!same(token))throw failure('로그인이 변경되어 작업을 중단했습니다. 현재 계정에서 다시 열어주세요.','SESSION_CHANGED');return token;}
    function permit(token,action){active(token);if(can(action)!==true)throw failure('공정시험법 '+({view:'조회',create:'등록',update:'수정',delete:'삭제',upload:'파일 업로드'}[action]||action)+' 권한이 없습니다.','PERMISSION');}
    async function request(token,query){active(token);const response=await query;active(token);if(response?.error)throw response.error;if(!response||!Object.hasOwn(response,'data'))throw failure('서버 응답을 확인할 수 없습니다.','RESPONSE');return response.data;}
    function readCatalogRow(row){
      if(!row)return defaultCatalog();
      if(row.category!==CATALOG||row.id!==CATALOG_ID||!row.updated_at)throw failure('분류 목차 응답을 확인할 수 없습니다.','CATALOG');
      let parsed;try{parsed=JSON.parse(row.content);}catch(_){}
      if(parsed?.kind!==CATALOG||parsed.schema!==1)throw failure('분류 목차 형식을 확인할 수 없습니다.','CATALOG');
      return {revision:row.updated_at,nodes:validateNodes(parsed.nodes),...(parsed.hideEmptyUnfiled===true?{hideEmptyUnfiled:true}:{})};
    }
    async function loadCatalog(token){
      permit(token,'view');
      const row=await request(token,token.client.from(TABLE).select('id,category,content,updated_at').eq('id',CATALOG_ID).eq('category',CATALOG).maybeSingle());
      permit(token,'view');
      return readCatalogRow(row);
    }
    function catalog(){return loadCatalog(capture());}
    function catalogConflict(){return failure('다른 곳에서 목차가 변경되었습니다. 새로고침 후 다시 시도해주세요.','CONFLICT');}
    async function saveCatalog(token,action,latest,nodes,hideEmptyUnfiled){
      validateNodes(nodes);
      const content=JSON.stringify({kind:CATALOG,schema:1,nodes,...(hideEmptyUnfiled?{hideEmptyUnfiled:true}:{})});
      const patch={content,updated_by:token.userId,updated_at:nextUpdate(latest.revision)};
      permit(token,action);permit(token,'view');
      const table=token.client.from(TABLE);
      const query=latest.revision
        ?table.update(patch).eq('id',CATALOG_ID).eq('category',CATALOG).eq('updated_at',latest.revision)
        :table.insert({...patch,id:CATALOG_ID,category:CATALOG,title:'공정시험법 분류 목차',created_by:token.userId});
      let saved;try{saved=await request(token,query.select('id,category,content,updated_at').maybeSingle());}
      catch(error){if(error.code==='23505')throw catalogConflict();throw error;}
      permit(token,action);
      if(!saved)throw catalogConflict();
      if(saved.content!==content)throw failure('저장된 분류 목차를 확인해주세요.','RESPONSE');
      return readCatalogRow(saved);
    }
    async function changeCategories(snapshot,id,parentId,values){
      const token=capture(),action=id?'update':'create';
      permit(token,action);const names=values.map(categoryName),latest=await loadCatalog(token);
      if(!snapshot||snapshot.revision!==latest.revision)throw catalogConflict();
      const nodes=latest.nodes.slice();
      if(id){
        const newName=names[0];
        const index=nodes.findIndex(node=>node.id===id);
        if(index<0)throw catalogConflict();
        if(nodes[index].name===newName)return latest;
        nodes[index]={...nodes[index],name:newName};
      }else{
        for(const name of names)nodes.push({id:global.crypto.randomUUID(),parentId:text(parentId),name});
      }
      return saveCatalog(token,action,latest,nodes,latest.hideEmptyUnfiled);
    }
    async function removeCategory(snapshot,id){
      const token=capture();permit(token,'delete');
      const latest=await loadCatalog(token);
      if(!snapshot||snapshot.revision!==latest.revision)throw catalogConflict();
      const removed=categorySubtree(latest.nodes,id);
      const nodes=latest.nodes.filter(node=>!removed.has(node.id));
      // The document list resolves removed category IDs to 미분류, including concurrent uploads.
      return saveCatalog(token,'delete',latest,nodes,latest.hideEmptyUnfiled);
    }
    async function removeEmptyUnfiled(snapshot){
      const token=capture();permit(token,'delete');
      const latest=await loadCatalog(token);
      if(!snapshot||!latest.hideEmptyUnfiled&&snapshot.revision!==latest.revision)throw catalogConflict();
      const ids=new Set(latest.nodes.map(node=>node.id));
      const rows=await list();
      permit(token,'delete');
      if(rows.some(row=>!ids.has(text(documentMetadata(row)?.categoryId))))throw failure('미분류에 문서가 있습니다. 다른 분류로 옮긴 뒤 삭제해주세요.','NOT_EMPTY');
      if(latest.hideEmptyUnfiled)return latest;
      return saveCatalog(token,'delete',latest,latest.nodes,true);
    }
    function addCategory(snapshot,parentId,name){return changeCategories(snapshot,'',parentId,[name]);}
    async function addCategories(snapshot,parentId,input){
      const plan=planCategories(snapshot,parentId,input);
      if(plan.invalid.length)throw failure('각 분류명은 80자 이하로 입력해주세요.','VALIDATION');
      if(!plan.names.length)throw failure('새로 추가할 분류명을 입력해주세요.','VALIDATION');
      return changeCategories(snapshot,'',parentId,plan.names);
    }
    function renameCategory(snapshot,id,name){
      if(!id)throw failure('이름을 바꿀 분류를 선택해주세요.','VALIDATION');
      return changeCategories(snapshot,id,'',[name]);
    }
    function requireCategory(tree,id){
      if(id&&!tree?.nodes.some(node=>node.id===id))throw failure('저장할 분류를 찾을 수 없습니다. 목차를 새로고침해주세요.','CONFLICT');
    }
    async function current(token,row,optimistic){
      assertRow(row);let query=token.client.from(TABLE).select('*').eq('id',row.id).eq('category',CATEGORY);
      if(optimistic){if(!text(row.updated_at))throw failure('최신 문서를 다시 열고 수정해주세요.','CONFLICT');query=query.eq('updated_at',row.updated_at);}
      const value=await request(token,query.maybeSingle());
      if(!value)throw failure('문서가 변경되었거나 삭제되었습니다. 새로고침 후 다시 확인해주세요.','CONFLICT');
      assertRow(value);if(text(value.id)!==text(row.id))throw failure('조회한 문서를 확인할 수 없습니다.','RESPONSE');return value;
    }
    async function cleanup(token,paths){
      active(token);const valid=[...new Set(paths.filter(ownedPath))];if(!valid.length)return;
      const response=await token.client.storage.from(BUCKET).remove(valid);active(token);if(response?.error)throw response.error;
    }
    async function cleanupUnreferenced(token,path){
      // A transport or response-verification error can occur after a committed write.
      // Never remove an uploaded object until the server confirms no document uses it.
      // Generated paths contain no PostgREST syntax. Include history references too:
      // a second editor might already have replaced this newly committed object.
      const rows=await request(token,token.client.from(TABLE).select('id').eq('category',CATEGORY).or('storage_path.eq.'+path+',content.like.%'+path+'%').limit(1));
      if(!Array.isArray(rows))throw failure('파일 저장 상태를 확인하지 못했습니다.','RESPONSE');
      if(!rows.length)await cleanup(token,[path]);
    }
    async function list(){
      const token=capture();permit(token,'view');const rows=[];
      for(let offset=0;offset<10000;offset+=500){
        const batch=await request(token,token.client.from(TABLE).select('*').eq('category',CATEGORY).order('updated_at',{ascending:false}).order('id',{ascending:true}).range(offset,offset+499));
        permit(token,'view');
        if(!Array.isArray(batch)||batch.some(row=>row?.category!==CATEGORY))throw failure('공정시험법 목록 응답을 확인할 수 없습니다.','RESPONSE');
        rows.push(...batch);if(batch.length<500)return rows;
      }
      throw failure('등록 문서가 많아 전체 목록을 확인하지 못했습니다. 관리자에게 문의해주세요.','LIST_LIMIT');
    }
    function save(input){return persistDocument(input);}
    async function persistDocument({row=null,values,file=null}={},knownCatalog=null){
      const token=capture(),action=row?'update':'create';permit(token,action);if(file)permit(token,'upload');
      const normalized=normalize(values),info=file?validateFile(file):null;
      const prior=row?await current(token,row,true):null;
      const metadata=documentMetadata(prior)||{};
      const categoryId=text(values?.categoryId??metadata.categoryId);
      if(categoryId&&categoryId!==metadata.categoryId)requireCategory(knownCatalog||await loadCatalog(token),categoryId);
      const history=prior?decode(prior).history:[];
      if(file&&prior?.storage_path){
        if(!ownedPath(prior.storage_path))throw failure('현재 파일의 보관 경로를 확인해주세요.','FILE_PATH');
        if(history.length>=MAX_HISTORY)throw failure('이전 파일 이력이 100건에 도달했습니다. 새 문서로 등록해주세요.','HISTORY_LIMIT');
        history.push({file_name:text(prior.file_name),storage_path:prior.storage_path,mime_type:text(prior.mime_type),file_size:Number(prior.file_size)||0,version:text(prior.version),replaced_at:new Date().toISOString()});
      }
      const payload={category:CATEGORY,title:normalized.title,doc_no:normalized.docNo,version:normalized.version,status:normalized.status,content:JSON.stringify({...metadata,kind:CATEGORY,schema:1,domain:normalized.domain,effectiveDate:normalized.effectiveDate,sourceUrl:normalized.sourceUrl,body:normalized.body,note:normalized.note,history,categoryId}),updated_by:token.userId,updated_at:nextUpdate(prior?.updated_at)};
      if(bytes(payload.content)>2*MAX_BODY_SIZE)throw failure('문서 정보의 크기를 줄여주세요.','VALIDATION');
      if(!prior)Object.assign(payload,{created_by:token.userId,file_name:null,storage_path:null,mime_type:null,file_size:0});
      let uploaded='';
      try{
        if(file){
          permit(token,action);permit(token,'upload');uploaded=uniquePath(info);
          let result;try{result=await token.client.storage.from(BUCKET).upload(uploaded,file,{contentType:info.mimeType,upsert:false});}catch(error){throw staged(error,'원본 파일 업로드');}active(token);if(result?.error){uploaded='';throw staged(result.error,'원본 파일 업로드');}
          if(!result?.data)throw failure('파일 업로드 결과를 확인할 수 없습니다.','UPLOAD');
          Object.assign(payload,{file_name:info.name,storage_path:uploaded,mime_type:info.mimeType,file_size:info.size});
        }
        permit(token,action);if(file)permit(token,'upload');
        const query=prior?token.client.from(TABLE).update(payload).eq('id',prior.id).eq('category',CATEGORY).eq('updated_at',prior.updated_at).select('*').maybeSingle():token.client.from(TABLE).insert(payload).select('*').single();
        let saved;try{saved=await request(token,query);}catch(error){throw staged(error,'업로드 문서정보 저장');}
        if(!saved)throw failure('다른 곳에서 문서가 변경되었습니다. 새로고침 후 다시 저장해주세요.','CONFLICT');
        assertRow(saved);if(prior&&text(saved.id)!==text(prior.id)||saved.title!==payload.title||saved.content!==payload.content||file&&saved.storage_path!==uploaded)throw failure('저장된 문서 내용을 확인하지 못했습니다. 새로고침 후 확인해주세요.','RESPONSE');
        return saved;
      }catch(error){
        if(uploaded&&same(token)){
          try{await cleanupUnreferenced(token,uploaded);}catch(cleanupError){if(same(token)){error.cleanupWarning='업로드한 파일의 저장 상태 또는 정리를 확인하지 못했습니다. 관리자에게 문의해주세요.';}}
        }
        throw error;
      }
    }
    async function updateDocument(row,{title,categoryId}={}){
      const token=capture();permit(token,'update');
      const prior=await current(token,row,true);
      const name=field(title??prior.title,'문서명',300);
      if(!name)throw failure('문서명을 입력해주세요.','VALIDATION');
      const metadata=documentMetadata(prior),oldCategory=text(metadata?.categoryId);
      const target=text(categoryId??oldCategory);
      const patch={title:name,updated_by:token.userId,updated_at:nextUpdate(prior.updated_at)};
      if(target!==oldCategory){
        if(target)requireCategory(await loadCatalog(token),target);
        const content=metadata||{kind:CATEGORY,schema:1,body:text(prior.content)};
        patch.content=JSON.stringify({...content,categoryId:target});
      }else if(name===prior.title)return prior;
      permit(token,'update');
      const saved=await request(token,token.client.from(TABLE).update(patch).eq('id',prior.id).eq('category',CATEGORY).eq('updated_at',prior.updated_at).select('*').maybeSingle());
      if(!saved)throw failure('다른 곳에서 문서가 변경되었습니다. 새로고침 후 다시 저장해주세요.','CONFLICT');
      assertRow(saved);
      if(saved.id!==prior.id||saved.title!==name||saved.content!==(patch.content??prior.content))throw failure('저장된 문서 내용을 확인해주세요.','RESPONSE');
      return saved;
    }
    async function remove(row){
      const token=capture();permit(token,'delete');const prior=await current(token,row,true),history=decode(prior).history;
      const paths=[prior.storage_path,...history.map(item=>item.storage_path)].filter(Boolean);
      permit(token,'delete');
      const removed=await request(token,token.client.from(TABLE).delete().eq('id',prior.id).eq('category',CATEGORY).eq('updated_at',prior.updated_at).select('id,category,updated_at').maybeSingle());
      if(!removed)throw failure('다른 곳에서 문서가 변경되었습니다. 새로고침 후 다시 삭제해주세요.','CONFLICT');
      assertRow(removed);if(text(removed.id)!==text(prior.id))throw failure('삭제 결과를 확인할 수 없습니다.','RESPONSE');
      const warnings=[];if(paths.some(path=>!ownedPath(path)))warnings.push('공정시험법 외의 파일은 정리하지 않았습니다.');
      try{permit(token,'delete');await cleanup(token,paths);}catch(error){if(!same(token))throw error;warnings.push('문서는 삭제했지만 첨부파일 정리를 완료하지 못했습니다. 관리자에게 문의해주세요.');}
      return {deleted:true,...(warnings.length?{cleanupWarning:warnings.join(' ')}:{})};
    }
    async function file(row){
      const token=capture();permit(token,'view');assertRow(row);const path=text(row.storage_path);
      if(!ownedPath(path))throw failure('공정시험법 첨부파일 경로를 확인해주세요.','FILE_PATH');
      const prior=await current(token,row,false),paths=[prior.storage_path,...decode(prior).history.map(item=>item.storage_path)];
      if(!paths.includes(path))throw failure('이 문서에 연결된 첨부파일이 아닙니다. 새로고침 후 다시 확인해주세요.','FILE_PATH');
      permit(token,'view');const data=await request(token,token.client.storage.from(BUCKET).download(path));
      permit(token,'view');
      if(!data||typeof data.arrayBuffer!=='function')throw failure('파일을 읽을 수 없습니다.','RESPONSE');return data;
    }
    async function uploadPdfs(files,{onProgress,categoryId=''}={}){
      const token=capture();permit(token,'create');permit(token,'upload');
      const entries=Array.from(files||[]);
      if(!entries.length||entries.length>200)throw failure('PDF 파일을 1개부터 200개까지 선택해주세요.','FILE_VALIDATION');
      // Validate the entire selection before any storage or document mutation.
      entries.forEach(validatePdf);
      for(const entry of entries){
        if(typeof entry.slice!=='function')throw failure('PDF 파일을 읽을 수 없습니다.','FILE_VALIDATION');
        const header=await pdfHeader(entry);active(token);
        if(!header.includes('%PDF-'))throw failure('PDF 형식을 확인해주세요: '+entry.name,'FILE_VALIDATION');
      }
      const target=text(categoryId),tree=target?await loadCatalog(token):null;
      requireCategory(tree,target);
      const result={saved:[],failed:[],warnings:[],stopped:false};
      for(let i=0;i<entries.length;i++){
        const entry=entries[i];
        try{permit(token,'create');permit(token,'upload');result.saved.push(await persistDocument({values:{...pdfValues(entry),categoryId:target},file:entry},tree));}
        catch(error){result.failed.push({name:entry.name,error});if(error.cleanupWarning)result.warnings.push(error.cleanupWarning);if(['SESSION','SESSION_CHANGED','PERMISSION'].includes(error.code))result.stopped=true;}
        if(typeof onProgress==='function')onProgress({done:i+1,total:entries.length,name:entry.name});
        if(result.stopped)break;
      }
      return result;
    }
    async function removeAll(rows,{onProgress}={}){
      const token=capture();permit(token,'delete');
      const entries=Array.from(rows||[]);if(entries.length>10000)throw failure('전체 목록을 다시 불러와주세요.','LIST_LIMIT');
      // A mixed-category or stale snapshot is rejected before the first deletion.
      entries.forEach(row=>{assertRow(row);if(!text(row.updated_at))throw failure('최신 목록을 다시 불러와주세요.','CONFLICT');});
      const unique=[...new Map(entries.map(row=>[text(row.id),row])).values()],result={deleted:[],failed:[],warnings:[],stopped:false};
      for(let i=0;i<unique.length;i++){
        const row=unique[i];
        try{permit(token,'delete');const removed=await remove(row);result.deleted.push(text(row.id));if(removed.cleanupWarning)result.warnings.push(removed.cleanupWarning);}
        catch(error){result.failed.push({id:text(row.id),title:text(row.title),error});if(['SESSION','SESSION_CHANGED','PERMISSION'].includes(error.code))result.stopped=true;}
        if(typeof onProgress==='function')onProgress({done:i+1,total:unique.length,id:text(row.id)});
        if(result.stopped)break;
      }
      return result;
    }
    return Object.freeze({list,catalog,addCategory,addCategories,renameCategory,removeCategory,removeEmptyUnfiled,updateDocument,save,remove,file,uploadPdfs,removeAll});
  }
  const api=Object.freeze({CATEGORY,BUCKET,MAX_FILE_SIZE,DOMAINS,defaultCatalog,planCategories,categorySubtree,decode,normalize,validateFile,validatePdf,pdfValues,repository});
  global.DFOfficialTestMethodModel=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
