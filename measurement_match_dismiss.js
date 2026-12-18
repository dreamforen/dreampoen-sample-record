/* v120.76 측정자료 매칭확인 — 폐쇄·계약종료 업체 자료를 "확인 안 함"으로 둔다.
 * 매칭 계산(어느 업체에 어느 측정일이 붙는지)은 건드리지 않는다.
 * 하는 일은 "매칭확인" 목록에서 다음 두 가지를 빼는 것뿐이다.
 *   1) 자동: 등록은 되어 있지만 지금 계약이 없는 업체와 정확히 같은 자료
 *   2) 직접: 직원이 [확인 안 함]을 누른 자료 (서버 표 measurement_match_dismissals 에 저장)
 */
(function(){
  'use strict';
  if(typeof dfV120633BuildMatchSnapshot!=='function'||typeof dfV120633OpenMatchManager!=='function')return;
  const TABLE='measurement_match_dismissals';
  const REASON='폐쇄·계약종료';
  const state={rows:new Map(),loaded:false,missing:false,loading:null,version:0,user:'',retryAt:0};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const client=()=>{try{return typeof dfSupabase!=='undefined'?dfSupabase:null}catch(_){return null}};
  const userId=()=>{try{return typeof dfCloudUser!=='undefined'&&dfCloudUser?String(dfCloudUser.id||''):''}catch(_){return ''}};
  const allCompanies=()=>{try{return companyState?.db?.Companies||null}catch(_){return null}};
  const isMissing=e=>!!e&&(['42P01','PGRST205'].includes(String(e.code||''))||/does not exist|schema cache|Could not find the table/i.test(String(e.message||'')));

  // ---- 서버에 저장된 "확인 안 함" 목록 ----
  function load(force){
    const api=client(),uid=userId();
    if(!api||!uid)return Promise.resolve(false);
    if(state.loading)return state.loading;
    if(!force){
      if(state.loaded&&state.user===uid)return Promise.resolve(true);
      if(Date.now()<state.retryAt)return Promise.resolve(false);
    }
    state.loading=(async()=>{
      try{
        const {data,error}=await api.from(TABLE).select('source_key,source_name,reason,dismissed_at').limit(2000);
        if(error){
          if(isMissing(error)){state.missing=true;state.loaded=true;state.user=uid;state.rows=new Map();state.version++;return false}
          state.retryAt=Date.now()+30000;return false;
        }
        state.missing=false;state.loaded=true;state.user=uid;
        state.rows=new Map((data||[]).map(r=>[String(r.source_key),r]));
        state.version++;return true;
      }catch(_){state.retryAt=Date.now()+30000;return false}
      finally{state.loading=null;refreshCount()}
    })();
    return state.loading;
  }
  function refreshCount(){
    try{const el=document.getElementById('companyUnmatchedCount');if(el)el.textContent=String(dfV120633BuildMatchSnapshot().unresolved.length)}catch(_){}
  }

  // ---- 자동: 지금 계약이 없는 등록 업체와 정확히 같은 자료인가 ----
  function endedCompany(src,current,all){
    const [sn,sb,sa]=dfV120633MatchKeys(src.name,src.biz,src.address);
    // 진행 업체 목록을 아직 못 읽은 상태에서는 아무것도 자동으로 빼지 않는다.
    if((!sn&&!sb)||!current.length)return null;
    const currentIds=new Set();
    for(const c of current){
      currentIds.add(String(c.Id));
      const [cn,cb]=dfV120633MatchKeys(c.Name,c.BizNo,c.Address);
      // 진행 중인 업체와 번호나 이름이 같으면 사람이 직접 봐야 하는 자료다.
      if((sb&&cb&&sb===cb)||(sn&&cn&&sn===cn))return null;
    }
    let byName=null;
    for(const c of all){
      if(!c||c.ContractOnly||currentIds.has(String(c.Id)))continue;
      const [cn,cb,ca]=dfV120633MatchKeys(c.Name,c.BizNo,c.Address);
      if(sb&&cb&&sb===cb)return c;
      if(!byName&&sn&&cn===sn&&sa&&ca&&sa===ca&&!(sb&&cb&&sb!==cb))byName=c;
    }
    return byName;
  }

  // ---- 매칭확인 목록만 걸러낸다 (assigned·details 는 그대로) ----
  const baseSnapshot=dfV120633BuildMatchSnapshot;
  dfV120633BuildMatchSnapshot=function(force){
    const snap=baseSnapshot(force);
    if(!snap||!Array.isArray(snap.unresolved))return snap;
    load(false);
    const all=allCompanies();
    if(!snap.__dfmdRaw)snap.__dfmdRaw=snap.unresolved;
    if(snap.__dfmdVersion!==state.version||snap.__dfmdAll!==all||snap.__dfmdLen!==(all?all.length:0)){
      const open=[],dismissed=[],ended=[];
      for(const x of snap.__dfmdRaw){
        if(state.rows.has(String(x.src.key))){dismissed.push(x);continue}
        let c=null;try{c=all?endedCompany(x.src,snap.companies||[],all):null}catch(_){c=null}
        if(c)ended.push({src:x.src,match:x.match,company:c});else open.push(x);
      }
      snap.unresolved=open;snap.dismissed=dismissed;snap.ended=ended;
      snap.__dfmdVersion=state.version;snap.__dfmdAll=all;snap.__dfmdLen=all?all.length:0;
    }
    return snap;
  };

  // ---- 저장 / 되살리기 ----
  async function dismiss(key){
    const api=client(),uid=userId();
    if(!api||!uid)throw Error('로그인 후 다시 눌러주세요.');
    if(state.missing)throw Error('저장할 자리가 아직 없습니다.\n관리자가 SQL(v120.76)을 한 번 실행하면 사용할 수 있습니다.');
    const src=dfV120633SourceGroups().find(x=>String(x.key)===String(key))||{};
    const row={source_key:String(key),source_name:String(src.name||''),reason:REASON,dismissed_by:uid};
    const {error}=await api.from(TABLE).insert(row);
    if(error&&String(error.code)!=='23505'){
      if(isMissing(error)){state.missing=true;throw Error('저장할 자리가 아직 없습니다.\n관리자가 SQL(v120.76)을 한 번 실행하면 사용할 수 있습니다.')}
      throw Error(error.message||'저장하지 못했습니다.');
    }
    await load(true);
  }
  async function restore(key){
    const api=client();
    if(!api||!userId())throw Error('로그인 후 다시 눌러주세요.');
    const {error}=await api.from(TABLE).delete().eq('source_key',String(key));
    if(error)throw Error(error.message||'되살리지 못했습니다.');
    await load(true);
  }

  // ---- 매칭확인 창에 버튼과 접힌 목록을 붙인다 ----
  function style(){
    if(document.getElementById('dfmdStyle'))return;
    const s=document.createElement('style');s.id='dfmdStyle';
    s.textContent=`
#v120633MatchModal .dfmd-dismiss{margin-right:auto}
#v120633MatchModal .dfmd-box{border:1px solid #e4e7ec;border-radius:10px;background:#fff}
#v120633MatchModal .dfmd-box>summary{cursor:pointer;padding:11px 14px;font-size:13px;font-weight:700;color:#475467;list-style-position:inside}
#v120633MatchModal .dfmd-box>summary small{font-weight:500;color:#7a8794;margin-left:6px}
#v120633MatchModal .dfmd-item{display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:1px solid #eef1f4;font-size:13px;text-align:left}
#v120633MatchModal .dfmd-item .dfmd-grow{flex:1;min-width:0}
#v120633MatchModal .dfmd-item b{display:block;font-weight:700;color:#1d2939}
#v120633MatchModal .dfmd-item span{display:block;color:#667085;font-size:12px;margin-top:2px;overflow-wrap:anywhere}
#v120633MatchModal .dfmd-note{padding:10px 14px;border-top:1px solid #eef1f4;font-size:12px;color:#667085}
@media(max-width:768px){#v120633MatchModal .dfmd-item{flex-direction:column;align-items:stretch}#v120633MatchModal .dfmd-dismiss{margin-right:0}}`;
    document.head.appendChild(s);
  }
  const srcLine=src=>[src.biz||'사업자번호 없음',(src.dates||[]).join(', '),`${src.records||0}건`].filter(Boolean).join(' · ');
  function decorate(){
    const modal=document.getElementById('v120633MatchModal');if(!modal||modal.hidden)return;
    const body=modal.querySelector('.v120633-match-body');if(!body)return;
    style();
    const snap=dfV120633BuildMatchSnapshot(),dismissed=snap.dismissed||[],ended=snap.ended||[];
    const summary=modal.querySelector('.v120633-match-summary');
    if(summary&&(dismissed.length||ended.length))summary.textContent+=` · 확인 안 함 ${dismissed.length+ended.length}개`;
    body.querySelectorAll('.v120634-edit-row').forEach(row=>{
      const actions=row.querySelector('.v120634-editor-actions');if(!actions||actions.querySelector('.dfmd-dismiss'))return;
      const b=document.createElement('button');b.type='button';b.className='company-btn secondary dfmd-dismiss';b.textContent='확인 안 함 (폐쇄·계약종료)';
      b.onclick=async()=>{
        const name=row.querySelector('.v120633-match-source strong')?.textContent||'이 자료';
        if(!confirm(`${name}\n\n이 측정자료를 "확인 안 함"으로 둘까요?\n폐쇄했거나 계약이 끝난 업체일 때만 누르세요. 아래 목록에서 다시 되살릴 수 있습니다.`))return;
        b.disabled=true;b.textContent='저장 중...';
        try{await dismiss(row.dataset.sourceKey);await dfV120633OpenMatchManager()}
        catch(e){alert('저장 실패\n'+(e.message||e));b.disabled=false;b.textContent='확인 안 함 (폐쇄·계약종료)'}
      };
      actions.prepend(b);
    });
    if(dismissed.length){
      const box=document.createElement('details');box.className='dfmd-box';
      box.innerHTML=`<summary>확인 안 함으로 둔 자료 ${dismissed.length}건<small>폐쇄·계약종료</small></summary>`+dismissed.map(x=>`<div class="dfmd-item" data-dfmd-key="${esc(x.src.key)}"><div class="dfmd-grow"><b>${esc(x.src.name)}</b><span>${esc(srcLine(x.src))}</span></div><button type="button" class="company-btn secondary" data-dfmd-restore>되살리기</button></div>`).join('');
      box.querySelectorAll('[data-dfmd-restore]').forEach(b=>b.onclick=async()=>{
        const key=b.closest('[data-dfmd-key]').dataset.dfmdKey;b.disabled=true;b.textContent='처리 중...';
        try{await restore(key);await dfV120633OpenMatchManager();const again=document.querySelector('#v120633MatchModal .dfmd-box');if(again)again.open=true}
        catch(e){alert('되살리기 실패\n'+(e.message||e));b.disabled=false;b.textContent='되살리기'}
      });
      body.appendChild(box);
    }
    if(ended.length){
      const box=document.createElement('details');box.className='dfmd-box';
      box.innerHTML=`<summary>계약이 끝난 업체의 자료 ${ended.length}건<small>자동으로 뺌</small></summary>`+ended.map(x=>`<div class="dfmd-item"><div class="dfmd-grow"><b>${esc(x.src.name)}</b><span>${esc(srcLine(x.src))}</span></div></div>`).join('')+`<div class="dfmd-note">등록은 되어 있지만 지금 진행 중인 계약이 없는 업체의 지난 측정자료입니다. 계약을 다시 맺으면 자동으로 그 업체에 연결됩니다.</div>`;
      body.appendChild(box);
    }
  }
  const baseOpen=dfV120633OpenMatchManager;
  dfV120633OpenMatchManager=async function(){
    try{await load(true)}catch(_){}
    const result=await baseOpen.apply(this,arguments);
    try{decorate()}catch(e){console.warn('매칭확인 보조 표시 실패',e)}
    refreshCount();
    return result;
  };
  window.DFMatchDismiss=Object.freeze({load,state:()=>({loaded:state.loaded,missing:state.missing,count:state.rows.size}),_test:{endedCompany}});
})();
