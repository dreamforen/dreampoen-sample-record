/* v120.60 · 새 버전 알림
   열어 둔 화면(특히 휴대폰)이 예전 파일 그대로 남아 있지 않게 한다.
   화면을 열 때와 다시 돌아올 때 서버의 index.html 앞부분만 읽어 배포 번호(<meta name="df-build">)를 비교한다.
   자료는 읽지도 바꾸지도 않는다. 새 번호가 있으면: 방금 연 화면은 바로 새로 열고, 쓰던 화면은 알림만 띄운다. */
(function (window, document) {
  'use strict';
  const loaded = document.querySelector('meta[name="df-build"]')?.content || '';
  if (!loaded || !/^https?:$/.test(location.protocol)) return;
  const KEY = 'dfBuildReloaded', EVERY = 5 * 60 * 1000, LATER = 30 * 60 * 1000;
  const parts = v => String(v).split('.').map(n => Number(n) || 0);
  function newer(a, b) { const x = parts(a), y = parts(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
  let last = 0, busy = false, found = '', snoozed = 0;
  const remembered = () => { try { return sessionStorage.getItem(KEY) || ''; } catch (_) { return ''; } };
  function reload() {
    try { sessionStorage.setItem(KEY, found); } catch (_) {}
    // 주소에 번호를 붙여 열면 휴대폰에 남아 있던 예전 화면 대신 서버의 새 화면을 받는다. (홈 로고의 새로고침과 같은 방식)
    location.replace(location.pathname + '?dfreset=' + Date.now() + location.hash);
  }
  function banner() {
    if (document.getElementById('dfUpdateBar') || Date.now() < snoozed) return;
    if (!document.getElementById('dfUpdateStyle')) {
      const style = document.createElement('style'); style.id = 'dfUpdateStyle';
      style.textContent = '#dfUpdateBar{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:10px;width:max-content;max-width:calc(100vw - 20px);padding:10px 12px 10px 16px;border-radius:12px;background:#111c26;color:#fff;font:14px/1.45 "Pretendard","Malgun Gothic","Noto Sans KR",sans-serif;box-shadow:0 8px 28px rgba(17,28,38,.28)}' +
        '#dfUpdateBar p{margin:0;min-width:0}#dfUpdateBar p b{display:block;font-weight:700}#dfUpdateBar p span{color:#b9c3cd;font-size:12.5px}' +
        '#dfUpdateBar button{flex:none;height:36px;padding:0 14px;border:0;border-radius:8px;font:inherit;font-weight:700;cursor:pointer}' +
        '#dfUpdateBar .go{background:#fff;color:#111c26}#dfUpdateBar .later{background:transparent;color:#b9c3cd;padding:0 8px}' +
        '#dfUpdateBar button:focus-visible{outline:2px solid #7fd4c8;outline-offset:2px}' +
        '@media (max-width:520px){#dfUpdateBar{left:10px;right:10px;top:auto;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:none;width:auto}#dfUpdateBar p{flex:1}}@media print{#dfUpdateBar{display:none}}';
      document.head.append(style);
    }
    const bar = document.createElement('div'); bar.id = 'dfUpdateBar'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<p><b>새 버전이 올라왔습니다</b><span>쓰던 내용은 저장한 뒤 눌러 주세요.</span></p><button type="button" class="go">새로고침</button><button type="button" class="later" aria-label="나중에">나중에</button>';
    bar.querySelector('.go').addEventListener('click', reload);
    bar.querySelector('.later').addEventListener('click', () => { snoozed = Date.now() + LATER; bar.remove(); });
    document.body.append(bar);
  }
  async function check(first) {
    if (busy || !first && Date.now() - last < EVERY) return;
    if (found) return banner();
    busy = true; last = Date.now();
    try {
      const response = await fetch('index.html?dfcheck=' + Date.now(), { cache: 'no-store', headers: { Range: 'bytes=0-4095' } });
      if (!response.ok) return;
      const match = (await response.text()).slice(0, 8192).match(/<meta\s+name="df-build"\s+content="([\d.]+)"/);
      if (!match || !newer(match[1], loaded)) return;
      found = match[1];
      // 방금 연 화면에는 아직 입력한 것이 없으므로 바로 새로 연다. 같은 번호로는 한 번만 한다(되풀이 방지).
      if (first && remembered() !== found) reload(); else banner();
    } catch (_) { /* 통신이 안 되면 다음에 다시 본다 */ } finally { busy = false; }
  }
  function label() {
    const nav = document.querySelector('.df-side-nav'); if (!nav || document.getElementById('dfBuildNow')) return;
    const el = document.createElement('div'); el.id = 'dfBuildNow'; el.textContent = '배포 ' + loaded;
    el.style.cssText = 'margin:6px 12px 10px;font-size:11px;color:#6d8144;text-align:center'; nav.append(el);
  }
  const begin = () => { label(); setTimeout(label, 2500); void check(true); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(false); });
  window.addEventListener('pageshow', event => { if (event.persisted) void check(false); });
  window.addEventListener('focus', () => void check(false));
  setInterval(() => { if (!document.hidden) void check(false); }, EVERY);
  window.DFAppUpdate = Object.freeze({ build: loaded, check: () => check(false), _test: { newer, banner } });
})(window, document);
