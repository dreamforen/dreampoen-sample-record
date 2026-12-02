/* Native HWP object placement and A4 page boundaries. Text nodes and source run styles are retained. */
(function(root){'use strict';
const NOTICE={"page":{"width":595.28,"height":841.88},"tables":[{"x":28.35,"y":61.8,"width":538.58,"height":175.75,"z":2,"cells":[{"x":0.0,"y":0.0,"width":538.58,"height":34.02,"valign":"middle","paragraphs":[3]},{"x":0.0,"y":34.02,"width":56.69,"height":141.73,"valign":"middle","paragraphs":[4,5,6,7,8]},{"x":56.69,"y":34.02,"width":255.12,"height":42.52,"valign":"top","paragraphs":[9]},{"x":311.81,"y":34.02,"width":226.77,"height":42.52,"valign":"top","paragraphs":[10]},{"x":56.69,"y":76.54,"width":255.12,"height":42.52,"valign":"top","paragraphs":[11]},{"x":311.81,"y":76.54,"width":226.77,"height":42.52,"valign":"top","paragraphs":[12]},{"x":56.69,"y":119.06,"width":481.89,"height":56.69,"valign":"top","paragraphs":[13]}]},{"x":28.35,"y":237.54,"width":538.6,"height":45.35,"z":10,"cells":[{"x":0.0,"y":0.0,"width":538.58,"height":2.83,"valign":"bottom","paragraphs":[21]},{"x":0.0,"y":2.83,"width":56.69,"height":42.52,"valign":"bottom","paragraphs":[22]},{"x":56.69,"y":2.83,"width":28.35,"height":42.52,"valign":"middle","paragraphs":[23]},{"x":85.04,"y":2.83,"width":70.87,"height":42.52,"valign":"middle","paragraphs":[24,25]},{"x":155.91,"y":2.83,"width":85.04,"height":42.52,"valign":"middle","paragraphs":[26,27]},{"x":240.95,"y":2.83,"width":70.87,"height":42.52,"valign":"middle","paragraphs":[28,29]},{"x":311.82,"y":2.83,"width":56.69,"height":42.52,"valign":"middle","paragraphs":[30,31,32]},{"x":368.51,"y":2.83,"width":141.73,"height":21.26,"valign":"middle","paragraphs":[33]},{"x":510.24,"y":2.83,"width":28.35,"height":42.52,"valign":"middle","paragraphs":[34]},{"x":368.51,"y":24.09,"width":70.87,"height":21.26,"valign":"middle","paragraphs":[35]},{"x":439.38,"y":24.09,"width":70.87,"height":21.26,"valign":"middle","paragraphs":[36]}]},{"x":85.04,"y":282.9,"width":481.91,"height":34.02,"z":12,"cells":[{"x":0.0,"y":0.0,"width":28.35,"height":34.02,"valign":"middle","paragraphs":[37]},{"x":28.35,"y":0.0,"width":70.87,"height":34.02,"valign":"middle","paragraphs":[38]},{"x":99.22,"y":0.0,"width":85.04,"height":34.02,"valign":"middle","paragraphs":[39]},{"x":184.26,"y":0.0,"width":127.56,"height":34.02,"valign":"middle","paragraphs":[40]},{"x":311.82,"y":0.0,"width":70.87,"height":34.02,"valign":"middle","paragraphs":[41]},{"x":382.69,"y":0.0,"width":70.87,"height":34.02,"valign":"middle","paragraphs":[42]},{"x":453.56,"y":0.0,"width":28.35,"height":34.02,"valign":"middle","paragraphs":[43]}]},{"x":28.35,"y":316.91,"width":538.58,"height":192.76,"z":13,"cells":[{"x":0.0,"y":0.0,"width":538.58,"height":155.91,"valign":"top","paragraphs":[44]},{"x":0.0,"y":155.91,"width":538.58,"height":8.5,"valign":"top","paragraphs":[45]},{"x":0.0,"y":164.41,"width":56.69,"height":28.35,"valign":"middle","paragraphs":[46]},{"x":56.69,"y":164.41,"width":481.89,"height":28.35,"valign":"middle","paragraphs":[47]}]}],"shapes":[{"x":28.35,"y":43.65,"width":311.81,"height":14.17,"z":0,"paragraphs":[1]},{"x":354.33,"y":43.65,"width":99.21,"height":14.17,"z":1,"paragraphs":[2]},{"x":439.37,"y":220.54,"width":99.21,"height":14.17,"z":3,"paragraphs":[14]},{"x":99.21,"y":118.49,"width":226.77,"height":14.17,"z":4,"paragraphs":[15]},{"x":354.33,"y":118.49,"width":198.43,"height":14.17,"z":5,"paragraphs":[16]},{"x":99.21,"y":161.01,"width":226.77,"height":14.17,"z":6,"paragraphs":[17]},{"x":99.21,"y":203.53,"width":453.54,"height":14.17,"z":7,"paragraphs":[18]},{"x":382.68,"y":220.54,"width":56.69,"height":14.17,"z":8,"paragraphs":[19]},{"x":538.58,"y":220.54,"width":14.17,"height":14.17,"z":9,"paragraphs":[20]},{"x":56.69,"y":331.09,"width":467.72,"height":28.35,"z":14,"paragraphs":[48,49]},{"x":382.68,"y":373.61,"width":170.08,"height":14.17,"z":15,"paragraphs":[50]},{"x":311.81,"y":401.95,"width":56.69,"height":14.17,"z":16,"paragraphs":[51]},{"x":382.68,"y":401.95,"width":99.21,"height":14.17,"z":17,"paragraphs":[52]},{"x":481.89,"y":401.95,"width":70.87,"height":14.17,"z":18,"paragraphs":[53]},{"x":85.04,"y":416.13,"width":70.87,"height":14.17,"z":19,"paragraphs":[54]},{"x":85.04,"y":430.3,"width":70.87,"height":14.17,"z":20,"paragraphs":[55]},{"x":170.08,"y":430.3,"width":56.69,"height":14.17,"z":21,"paragraphs":[56]},{"x":465.53,"y":372.6,"width":100.8,"height":100.84,"z":22,"paragraphs":[]}],"charshapes":{"0":{"width":1.0,"spacing":0.0},"1":{"width":1.0,"spacing":0.0},"2":{"width":1.0,"spacing":0.0},"3":{"width":0.95,"spacing":-0.05},"4":{"width":0.95,"spacing":-0.05},"5":{"width":0.85,"spacing":-0.08},"6":{"width":0.85,"spacing":-0.08},"7":{"width":0.85,"spacing":-0.08},"8":{"width":0.85,"spacing":-0.08},"9":{"width":0.85,"spacing":-0.08}}};
const PLAN={"page":{"width":595.28,"height":841.88,"left":56.69,"bodyTop":79.36,"contentWidth":481.88},"paragraphs":{"0":{"page":1,"x":56.69,"y":79.36,"width":481.88},"1":{"page":1,"x":56.69,"y":100.16,"width":481.88},"2":{"page":1,"x":56.69,"y":126.16,"width":481.88},"3":{"page":1,"x":56.69,"y":152.16,"width":481.88},"8":{"page":1,"x":56.69,"y":294.09,"width":481.88},"9":{"page":1,"x":56.69,"y":314.09,"width":481.88},"10":{"page":1,"x":56.69,"y":334.09,"width":481.88},"11":{"page":1,"x":56.69,"y":354.09,"width":481.88},"12":{"page":1,"x":56.69,"y":374.09,"width":481.88},"13":{"page":1,"x":56.69,"y":394.09,"width":481.88},"14":{"page":1,"x":56.69,"y":414.09,"width":481.88},"15":{"page":1,"x":56.69,"y":434.09,"width":481.88},"16":{"page":1,"x":56.69,"y":454.09,"width":481.88},"17":{"page":1,"x":56.69,"y":498.09,"width":481.88},"18":{"page":1,"x":56.69,"y":518.09,"width":481.88},"19":{"page":1,"x":56.69,"y":538.09,"width":481.88},"20":{"page":1,"x":56.69,"y":558.09,"width":481.88},"21":{"page":1,"x":56.69,"y":578.09,"width":481.88},"22":{"page":1,"x":56.69,"y":598.09,"width":481.88},"23":{"page":1,"x":56.69,"y":618.09,"width":481.88},"24":{"page":1,"x":56.69,"y":638.09,"width":481.88},"25":{"page":1,"x":56.69,"y":658.09,"width":481.88},"26":{"page":1,"x":56.69,"y":678.09,"width":481.88},"27":{"page":1,"x":56.69,"y":698.09,"width":481.88},"28":{"page":1,"x":56.69,"y":718.09,"width":481.88},"29":{"page":1,"x":56.69,"y":738.09,"width":481.88},"30":{"page":2,"x":56.69,"y":79.36,"width":481.88},"31":{"page":2,"x":56.69,"y":101.76,"width":481.88},"32":{"page":2,"x":56.69,"y":125.96,"width":481.88},"33":{"page":2,"x":56.69,"y":145.16,"width":481.88},"34":{"page":2,"x":56.69,"y":164.36,"width":481.88},"35":{"page":2,"x":56.69,"y":183.56,"width":481.88},"36":{"page":2,"x":56.69,"y":260.36,"width":481.88},"37":{"page":2,"x":56.69,"y":279.56,"width":481.88},"38":{"page":2,"x":56.69,"y":298.76,"width":481.88},"39":{"page":2,"x":56.69,"y":317.96,"width":481.88},"40":{"page":2,"x":56.69,"y":337.16,"width":481.88},"41":{"page":2,"x":56.69,"y":356.36,"width":481.88},"42":{"page":2,"x":56.69,"y":375.56,"width":481.88},"43":{"page":2,"x":56.69,"y":394.76,"width":481.88},"44":{"page":2,"x":56.69,"y":413.96,"width":481.88},"45":{"page":2,"x":56.69,"y":433.16,"width":481.88},"56":{"page":2,"x":56.69,"y":498.78,"width":481.88},"57":{"page":2,"x":56.69,"y":517.98,"width":481.88},"58":{"page":2,"x":56.69,"y":537.18,"width":481.88},"59":{"page":2,"x":56.69,"y":556.38,"width":481.88},"60":{"page":2,"x":56.69,"y":575.58,"width":481.88},"106":{"page":3,"x":56.69,"y":84.36,"width":481.88},"107":{"page":3,"x":56.69,"y":103.56,"width":481.88},"108":{"page":3,"x":56.69,"y":141.96,"width":481.88},"109":{"page":3,"x":56.69,"y":161.16,"width":481.88},"110":{"page":3,"x":56.69,"y":180.36,"width":481.88},"111":{"page":3,"x":56.69,"y":199.56,"width":481.88},"112":{"page":3,"x":56.69,"y":221.96,"width":481.88},"113":{"page":3,"x":56.69,"y":260.36,"width":481.88},"114":{"page":3,"x":56.69,"y":279.56,"width":481.88},"115":{"page":3,"x":56.69,"y":298.76,"width":481.88},"116":{"page":3,"x":56.69,"y":375.56,"width":481.88},"117":{"page":3,"x":56.69,"y":394.76,"width":481.88},"118":{"page":3,"x":56.69,"y":413.96,"width":481.88},"119":{"page":3,"x":56.69,"y":452.36,"width":481.88},"120":{"page":3,"x":56.69,"y":471.56,"width":481.88},"121":{"page":3,"x":56.69,"y":529.16,"width":481.88},"122":{"page":3,"x":56.69,"y":548.36,"width":481.88},"123":{"page":3,"x":56.69,"y":586.76,"width":481.88},"124":{"page":3,"x":56.69,"y":605.96,"width":481.88},"125":{"page":3,"x":56.69,"y":663.56,"width":481.88},"126":{"page":3,"x":56.69,"y":682.76,"width":481.88},"127":{"page":3,"x":56.69,"y":701.96,"width":481.88},"128":{"page":3,"x":56.69,"y":740.36,"width":481.88},"129":{"page":4,"x":56.69,"y":79.36,"width":481.88},"130":{"page":4,"x":56.69,"y":117.76,"width":481.88},"131":{"page":4,"x":56.69,"y":136.96,"width":481.88},"132":{"page":4,"x":56.69,"y":156.16,"width":481.88},"133":{"page":4,"x":56.69,"y":175.36,"width":481.88},"134":{"page":4,"x":56.69,"y":194.56,"width":481.88},"135":{"page":4,"x":56.69,"y":213.76,"width":481.88},"136":{"page":4,"x":56.69,"y":232.96,"width":481.88},"137":{"page":4,"x":56.69,"y":252.16,"width":481.88},"138":{"page":4,"x":56.69,"y":271.36,"width":481.88},"139":{"page":4,"x":56.69,"y":290.56,"width":481.88},"140":{"page":4,"x":56.69,"y":309.76,"width":481.88},"141":{"page":4,"x":56.69,"y":328.96,"width":481.88},"142":{"page":4,"x":56.69,"y":386.56,"width":481.88},"143":{"page":4,"x":56.69,"y":405.76,"width":481.88},"144":{"page":4,"x":56.69,"y":424.96,"width":481.88},"145":{"page":4,"x":56.69,"y":482.56,"width":481.88},"146":{"page":4,"x":56.69,"y":501.76,"width":481.88},"147":{"page":4,"x":56.69,"y":559.36,"width":481.88},"148":{"page":4,"x":56.69,"y":578.56,"width":481.88},"149":{"page":4,"x":56.69,"y":616.96,"width":481.88},"150":{"page":4,"x":56.69,"y":636.16,"width":481.88},"151":{"page":4,"x":56.69,"y":655.36,"width":481.88},"152":{"page":4,"x":56.69,"y":712.96,"width":481.88},"153":{"page":4,"x":56.69,"y":732.16,"width":481.88},"154":{"page":5,"x":56.69,"y":79.36,"width":481.88},"155":{"page":5,"x":56.69,"y":117.76,"width":481.88},"156":{"page":5,"x":56.69,"y":136.96,"width":481.88},"157":{"page":5,"x":56.69,"y":156.16,"width":481.88},"158":{"page":5,"x":56.69,"y":175.36,"width":481.88},"159":{"page":5,"x":56.69,"y":194.56,"width":481.88},"160":{"page":5,"x":56.69,"y":213.76,"width":481.88},"161":{"page":5,"x":56.69,"y":232.96,"width":481.88},"162":{"page":5,"x":56.69,"y":290.56,"width":481.88},"163":{"page":5,"x":56.69,"y":309.76,"width":481.88},"164":{"page":5,"x":56.69,"y":328.96,"width":481.88},"165":{"page":5,"x":56.69,"y":386.56,"width":481.88},"166":{"page":5,"x":56.69,"y":405.76,"width":481.88}},"tables":[{"owner":3,"page":1,"x":59.52,"y":180.99,"width":481.9,"height":97.27},{"owner":45,"page":2,"x":59.52,"y":438.01,"width":487.63,"height":57.94},{"owner":60,"page":2,"x":59.52,"y":578.41,"width":476.2,"height":175.21}],"charshapes":{"0":{"width":1.0,"spacing":0.0},"1":{"width":0.98,"spacing":-0.02},"2":{"width":0.95,"spacing":-0.05},"3":{"width":1.0,"spacing":0.0},"4":{"width":1.0,"spacing":0.0},"5":{"width":1.0,"spacing":0.0},"6":{"width":1.0,"spacing":-0.01},"7":{"width":1.0,"spacing":0.0},"8":{"width":1.0,"spacing":0.0},"9":{"width":1.0,"spacing":0.0},"10":{"width":1.0,"spacing":0.0},"11":{"width":1.0,"spacing":0.0},"12":{"width":1.0,"spacing":-0.01},"13":{"width":1.0,"spacing":0.0},"14":{"width":1.0,"spacing":0.0},"15":{"width":1.0,"spacing":0.0},"16":{"width":1.0,"spacing":0.0},"17":{"width":1.0,"spacing":0.0},"18":{"width":1.0,"spacing":0.0},"19":{"width":1.0,"spacing":0.0},"20":{"width":1.0,"spacing":0.0},"21":{"width":1.0,"spacing":0.0},"22":{"width":1.0,"spacing":0.0},"23":{"width":1.0,"spacing":-0.08},"24":{"width":1.0,"spacing":0.0},"25":{"width":1.0,"spacing":0.0},"26":{"width":1.0,"spacing":0.0},"27":{"width":1.0,"spacing":0.0},"28":{"width":1.0,"spacing":-0.03},"29":{"width":1.0,"spacing":0.0},"30":{"width":1.0,"spacing":0.0},"31":{"width":1.0,"spacing":0.0},"32":{"width":1.0,"spacing":-0.04},"33":{"width":1.0,"spacing":-0.06},"34":{"width":1.0,"spacing":-0.09},"35":{"width":1.0,"spacing":0.03},"36":{"width":1.0,"spacing":-0.01},"37":{"width":1.0,"spacing":-0.05},"38":{"width":1.0,"spacing":0.05},"39":{"width":1.0,"spacing":0.03},"40":{"width":1.0,"spacing":-0.04},"41":{"width":1.0,"spacing":-0.02},"42":{"width":1.0,"spacing":-0.05},"43":{"width":1.0,"spacing":-0.08},"44":{"width":1.0,"spacing":0.02},"45":{"width":1.0,"spacing":0.04},"46":{"width":1.0,"spacing":0.0},"47":{"width":1.0,"spacing":0.0},"48":{"width":1.0,"spacing":0.0},"49":{"width":1.0,"spacing":0.0},"50":{"width":1.0,"spacing":0.0}}};

const state=new WeakMap(),planStates=new WeakMap(),signatureSources=new WeakMap();
const noticeMap=[0,3,4,5,6,7,8,9,10,11,12,13,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,1,2,14,15,16,17,18,19,20,48,49,50,51,52,53,54,55,56,57];
function px(v){return Number(v).toFixed(2)+'pt';}
function prepare(doc,type){
 if(!doc?.querySelector)return {changed:false};
 if(!doc.documentElement.hasAttribute('data-contract-source-prepared')){for(const p of doc.querySelectorAll('[data-hwp-p]')){const last=p.lastChild;if(last?.nodeType===3)last.data=last.data.replace(/[\r\n]+$/,'');}doc.documentElement.setAttribute('data-contract-source-prepared','448');}
 if(type==='notice'){
  const first=doc.querySelector('[data-hwp-p="1"]');
  if(first?.textContent.includes('측정대행계약 체결사실 통보서')){
   for(const p of doc.querySelectorAll('[data-hwp-p]')){const old=Number(p.getAttribute('data-hwp-p'));if(noticeMap[old]!==undefined)p.setAttribute('data-hwp-p',noticeMap[old]);}
   doc.documentElement?.setAttribute('data-native-id-map','446');
  }
  [...doc.querySelectorAll('table')].forEach((n,i)=>{if(!n.hasAttribute('data-hwp-table'))n.setAttribute('data-hwp-table',i);});
  [...doc.querySelectorAll('.GShapeObjectControl')].forEach((n,i)=>{if(!n.hasAttribute('data-hwp-shape'))n.setAttribute('data-hwp-shape',i);});
 }
 if(type==='contract')markSignatureAnchors(doc);
 if(['plan','notice'].includes(type))nativeText(doc,type);
 return {changed:true};
}
function stylesheet(doc){
 if(doc.getElementById('dfcfl-style'))return;
 const style=doc.createElement('style');style.id='dfcfl-style';style.textContent=`
 body.dfcfl-layout{margin:0;background:#f1f3f2}
 body.dfcfl-layout .Section{width:595.28pt!important;margin:0 auto!important;border:0!important;background:transparent!important}
 body.dfcfl-layout .HeaderPageFooter{margin:0!important;padding:0!important}
 body.dfcfl-layout .Page{padding:0!important;margin:0!important;position:relative}
 body.dfcfl-layout .dfcfl-page{position:relative;width:595.28pt;height:841.88pt;box-sizing:border-box;background:#fff;margin:0 0 16px;box-shadow:0 1px 5px #132c2426;break-after:page;page-break-after:always}
 body.dfcfl-layout .dfcfl-page:last-child{margin-bottom:0;break-after:auto;page-break-after:auto}
 body.dfcfl-layout .dfcfl-positioned{position:absolute!important;box-sizing:border-box;margin:0!important}
 body.dfcfl-layout .dfcfl-block>p[data-hwp-continuation]{text-indent:0!important;margin-top:0!important}
 body.dfcfl-layout .dfcfl-block>p[data-hwp-has-next]{margin-bottom:0!important}
 body.dfcfl-layout .dfcfl-block>p[data-hwp-soft-end]{text-align-last:justify}
 body.dfcfl-layout .dfcfl-block>p{margin-top:0!important;margin-bottom:0!important}
 body.dfcfl-layout .dfcfl-notice .GShapeObjectControl{padding:0!important;overflow:visible}
 body.dfcfl-layout .dfcfl-notice .GShapeObjectControl>p{margin-top:0!important;margin-bottom:0!important}
 body.dfcfl-layout .dfcfl-notice table{table-layout:fixed;display:block}
 body.dfcfl-layout .dfcfl-notice tbody,body.dfcfl-layout .dfcfl-notice tr{display:contents}
 body.dfcfl-layout .dfcfl-notice td{position:absolute;display:flex;flex-direction:column;box-sizing:border-box;overflow:visible}
 body.dfcfl-layout .dfcfl-notice [data-hwp-p]{flex-shrink:0;line-height:1;min-height:0}
 body.dfcfl-layout .dfcfl-notice [data-hwp-p]:empty{height:0;min-height:0}
 body.dfcfl-layout .dfcfl-notice img{display:block}
 @media print{@page{size:A4;margin:0}body.dfcfl-layout{padding:0!important;background:white}body.dfcfl-layout .Section{margin:0!important}body.dfcfl-layout .dfcfl-page{margin:0!important;box-shadow:none;break-after:page;page-break-after:always}body.dfcfl-layout .dfcfl-page:last-child{break-after:auto;page-break-after:auto}}
 `;doc.head.append(style);
}
function position(node,r){
 node.classList.add('dfcfl-positioned');node.style.left=px(r.x);node.style.top=px(r.y);node.style.width=px(r.width);if(r.height!==undefined)node.style.height=px(r.height);node.style.zIndex=String((r.z||0)+1);
 node.setAttribute('data-native-x',r.x);node.setAttribute('data-native-y',r.y);
}
function page(doc,number,type){const p=doc.createElement('section');p.className='dfcfl-page dfcfl-'+type;p.setAttribute('data-form-page',number);p.setAttribute('aria-label',number+'쪽');return p;}
function nativeText(doc,type){
 // HWP paragraph delimiters are record markers, not visible extra browser lines.
 for(const p of doc.querySelectorAll('[data-hwp-p]')){
  const metrics=type==='notice'?NOTICE.charshapes:PLAN.charshapes;
  const spans=[...p.querySelectorAll('span')],shapes=spans.map(n=>Number(String(n.className).match(/charshape-(\d+)/)?.[1]??0));
  for(let i=0;i<spans.length;i++){const f=metrics[shapes[i]];if(f)spans[i].style.letterSpacing=f.spacing+'em';}
  const widths=[...new Set(shapes.map(i=>metrics[i]?.width??1))];
  if(widths.length===1&&widths[0]!==1){p.style.transform='scaleX('+widths[0]+')';p.style.transformOrigin='left top';p.style.width=(100/widths[0])+'%';}
 }
}
function notice(doc){
 const host=doc.querySelector('.Page');if(!host)return {pageCount:0};
 const sheet=page(doc,1,'notice'),tables=[...doc.querySelectorAll('table')],shapes=[...doc.querySelectorAll('.GShapeObjectControl')];
 const anchors=[...doc.querySelectorAll('[data-hwp-p="0"],[data-hwp-p="57"]')];
 tables.forEach((n,i)=>{const r=NOTICE.tables[i];if(r){position(n,r);[...n.querySelectorAll('td')].forEach((cell,j)=>{const c=r.cells[j];if(!c)return;cell.style.left=px(c.x);cell.style.top=px(c.y);cell.style.width=px(c.width);cell.style.height=px(c.height);cell.style.justifyContent=c.valign==='middle'?'center':c.valign==='bottom'?'flex-end':'flex-start';cell.dataset.nativeCell=j;});sheet.append(n);}});
 shapes.forEach((n,i)=>{const r=NOTICE.shapes[i];if(r){position(n,r);if(n.querySelector('img')){const img=n.querySelector('img');img.style.width=px(r.width);img.style.height=px(r.height);img.style.mixBlendMode='multiply';n.style.pointerEvents='none';img.style.pointerEvents='none';}else if(r.paragraphs.some(id=>[50,51,52,53].includes(id))){n.style.zIndex=String(30+i);}sheet.append(n);}});
 // Keep native control-only paragraph identities without adding visible flow.
 for(const n of anchors){n.hidden=true;sheet.append(n);}
 host.replaceChildren(sheet);return {pageCount:1};
}
function plan(doc){
 const host=doc.querySelector('.Page');if(!host)return {pageCount:0};
 const sheets=Array.from({length:5},(_,i)=>page(doc,i+1,'plan'));
 const paragraphs=[...doc.querySelectorAll('[data-hwp-p]')],byId=new Map(paragraphs.map(p=>[Number(p.getAttribute('data-hwp-p')),p])),tables=[...doc.querySelectorAll('table')];
 // Preserve live paragraph nodes, including their contenteditable state and native run spans.
 for(const [index,r]of Object.entries(PLAN.paragraphs)){
  const p=byId.get(Number(index));if(!p)continue;
  const wrap=doc.createElement('div');wrap.className='dfcfl-block';wrap.setAttribute('data-layout-paragraph',index);position(wrap,r);wrap.append(p);sheets[r.page-1].append(wrap);
 }
 tables.forEach((t,i)=>{const r=PLAN.tables[i];if(!r)return;t.setAttribute('data-hwp-table',i);position(t,r);sheets[r.page-1].append(t);});
 // Browser print settings may omit CSS backgrounds. Keep the cover bands
 // as document content so they also print with background graphics disabled.
 for(const cell of tables[0]?.querySelectorAll('td.borderfill-9')||[]){
  const band=doc.createElement('img');band.className='dfcfl-cover-band';band.alt='';band.setAttribute('aria-hidden','true');
  // Embedding the SVG as image content keeps fragment references local even
  // when the editor or print document has a different base URL.
  band.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 1" preserveAspectRatio="none"><defs><linearGradient id="band"><stop offset="0%" stop-color="#000080"/><stop offset="100%" stop-color="#99ccff"/></linearGradient></defs><rect width="100" height="1" fill="url(#band)"/></svg>');
  band.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;print-color-adjust:exact;-webkit-print-color-adjust:exact';
  cell.style.position='relative';cell.append(band);
 }
 host.replaceChildren(...sheets);
 for(let i=0;i<sheets.length;i++)sheets[i].dataset.nativeFormPage=String(i+1);
 const facility=tables[1],tail=[...sheets[1].children].filter(n=>n!==facility&&Number(n.dataset.nativeY)>=498.78);
 planStates.set(doc,{host,sheets,facility,tail,tailPositions:new Map(tail.map(n=>[n,n.style.top])),chunks:[],lastLayout:null,paragraphFlow:null,result:null});
 return {pageCount:5,keptTogetherParagraphs:[154]};
}

// Preserve source pages and live editable row nodes while facilities continue
// across A4 sheets. Native paragraph identities occur only on their first row.
function planRows(table){return table?.tBodies?.[0]?[...table.tBodies[0].rows]:[];}
function resetPlanFacilities(doc){
 const data=planStates.get(doc);if(!data||data.resetting)return false;
 data.resetting=true;
 try{return restorePlanFacilities(doc,data);}
 finally{data.resetting=false;}
}
function restorePlanFacilities(doc,data){
 resetPlanParagraphFlow(data);
 const body=data.facility?.tBodies?.[0];if(!body)return false;
 for(const chunk of data.chunks)for(const row of planRows(chunk.table).slice(1))body.append(row);
 for(const node of data.tail){data.sheets[1].append(node);node.style.top=data.tailPositions.get(node)||'';}
 for(const chunk of data.chunks)chunk.sheet.remove();
 data.chunks=[];data.lastLayout=null;data.facility.style.height=px(PLAN.tables[1].height);
 for(let i=0;i<data.sheets.length;i++){data.sheets[i].dataset.formPage=String(i+1);data.sheets[i].setAttribute('aria-label',(i+1)+'쪽');}
 if(data.result)data.result.pageCount=5;return true;
}
function ptLength(value){const m=String(value||'').match(/^([\d.]+)(pt|px|mm|cm|in)?$/);if(!m)return 0;return Number(m[1])*({pt:1,px:.75,mm:72/25.4,cm:72/2.54,in:72}[m[2]]||1);}
function rowPoints(row,fallback){
 const measured=row?.getBoundingClientRect?.().height*.75;
 if(measured>0)return measured;
 return Math.max(...[...(row?.cells||[])].map(cell=>ptLength(cell.style.height)),0)||fallback;
}
function reflowPlanFacilities(doc,result){
 const data=planStates.get(doc);if(!data?.facility)return result;
 const first=planRows(data.facility),header=first[0];if(!header)return result;
 const rows=first.slice(1).concat(...data.chunks.map(chunk=>planRows(chunk.table).slice(1)));
 const edited=rows.some(row=>[...row.querySelectorAll('p')].some(p=>p.textContent.includes('\n')));
 if(rows.length<=1&&!data.chunks.length&&!edited){data.result=result;result.pageCount=data.host.querySelectorAll(':scope>.dfcfl-page').length;return result;}
 const headerHeight=rowPoints(header,21.49),heights=rows.map(row=>rowPoints(row,36.45));
 const old=data.lastLayout;
 if(old&&old.headerHeight===headerHeight&&old.rows.length===rows.length&&old.rows.every((row,i)=>row===rows[i]&&Math.abs(old.heights[i]-heights[i])<.1))return result;
 resetPlanFacilities(doc);data.result=result;
 const body=data.facility.tBodies[0],x=PLAN.tables[1].x,width=PLAN.tables[1].width,top=PLAN.tables[1].y,start=79.36,bottom=768.18;
 const originalNext=data.sheets[2];
 const extra=()=>{const sheet=page(doc,0,'plan');sheet.dataset.facilityContinuationPage='1';data.host.insertBefore(sheet,originalNext);return sheet;};
 const cleanHeader=()=>{const copy=header.cloneNode(true);for(const node of copy.querySelectorAll('[data-hwp-p],[data-hwp-editable],[data-hwp-format],[contenteditable],[role]')){for(const key of ['data-hwp-p','data-hwp-editable','data-hwp-format','contenteditable','role','aria-label','aria-readonly'])node.removeAttribute(key);}return copy;};
 let sheet=data.sheets[1],table=data.facility,tableBody=body,y=top,height=headerHeight;
 const finish=()=>{table.style.height=px(height);};
 rows.forEach((row,i)=>{
  // A row is kept intact. Repeated headers never duplicate source indices.
  if(height>headerHeight&&y+height+heights[i]>bottom){
   finish();sheet=extra();table=data.facility.cloneNode(false);table.removeAttribute('data-hwp-table');table.dataset.facilityContinuationTable='1';tableBody=doc.createElement('tbody');tableBody.append(cleanHeader());table.replaceChildren(tableBody);position(table,{x,y:start,width});sheet.append(table);data.chunks.push({sheet,table});y=start;height=headerHeight;
  }
  tableBody.append(row);height+=heights[i];
 });finish();
 const tailStart=498.78,tailEnd=PLAN.tables[2].y+PLAN.tables[2].height,tailHeight=tailEnd-tailStart;
 let nextY=Math.max(tailStart,y+height+2.83);
 if(nextY+tailHeight>bottom){sheet=extra();data.chunks.push({sheet,table:null});nextY=start;}
 for(const node of data.tail){sheet.append(node);node.style.top=px(nextY+Number(node.dataset.nativeY)-tailStart);}
 const pages=[...data.host.querySelectorAll(':scope>.dfcfl-page')];pages.forEach((node,i)=>{node.dataset.formPage=String(i+1);node.setAttribute('aria-label',(i+1)+'쪽');});
 result.pageCount=pages.length;data.lastLayout={rows,heights,headerHeight};return result;
}
const PLAN_FLOW_TOP=79.36,PLAN_FLOW_BOTTOM=768.18;
const planSlots=(()=>{
 const result=new Map();
 for(let pageNumber=1;pageNumber<=5;pageNumber++){
  const nodes=Object.entries(PLAN.paragraphs).filter(([,r])=>r.page===pageNumber).map(([index,r])=>({index,y:r.y})).concat(PLAN.tables.filter(r=>r.page===pageNumber).map(r=>({index:null,y:r.y}))).sort((a,b)=>a.y-b.y);
  nodes.forEach((node,i)=>{if(node.index!==null)result.set(node.index,Math.max(.01,(nodes[i+1]?.y??node.y+19.2)-node.y));});
 }
 return result;
})();
// A split only changes the live view. Native paragraph IDs, text and style runs
// still describe one paragraph when saving, copying or applying a format.
function appendFragment(left,right){
 // extractContents clones the style spans bisected by the range. Join the
 // seam back recursively so repeat layout does not accumulate empty runs.
 const a=left.lastChild,b=right.firstChild;
 if(a&&b){
  if(a.nodeType===3&&b.nodeType===3){a.appendData(b.data);b.remove();}
  else if(a.nodeName==='SPAN'&&b.nodeName==='SPAN'&&a.cloneNode(false).isEqualNode(b.cloneNode(false))){
   appendFragment(a,b);b.remove();
  }
 }
 left.append(...right.childNodes);
}
function joinPlanFragments(doc){
 const data=planStates.get(doc),parts=data?.fragments;
 if(!parts?.length||data.joining)return false;
 data.fragments=[];data.fragmentLayoutDirty=true;data.joining=true;
 try{
 for(const {source,wrapper,paragraph,bottom} of parts){
  appendFragment(source,paragraph);
  if(bottom)source.style.setProperty('margin-bottom',bottom.value,bottom.priority);
  source.removeAttribute('data-hwp-fragment-start');
  source.removeAttribute('data-hwp-has-next');
  source.removeAttribute('data-hwp-soft-end');
  wrapper.remove();
 }
 return true;
 }finally{data.joining=false;}
}
function textGeometry(p){
 const doc=p.ownerDocument,walker=doc.createTreeWalker(p,4),entries=[];
 let n,total=0;
 while((n=walker.nextNode()))if(n.length){total+=n.length;entries.push({node:n,end:total});}
 const range=doc.createRange();
 function point(offset){
  let lo=0,hi=entries.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(entries[mid].end<=offset)lo=mid+1;else hi=mid;}
  const entry=entries[lo];return [entry.node,offset-entry.end+entry.node.length];
 }
 function glyph(offset){
  const [node,index]=point(offset);
  range.setStart(node,index);range.setEnd(node,index+1);return range.getBoundingClientRect();
 }
 return {total,point,glyph};
}
// Find the first character on the first physical line that does not fit.
// Looking at live glyph rectangles preserves Korean word wrapping, mixed
// font runs, whitespace, blank lines and the original UTF-16 text offsets.
function firstOverflowLine(p,available){
 const text=textGeometry(p);
 if(!text.total||!p.getBoundingClientRect().height)return null;
 const box=p.getBoundingClientRect(),style=p.ownerDocument.defaultView.getComputedStyle(p);
 const linePx=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.2;
 const limit=box.top+available/.75;
 let lo=0,hi=text.total;
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2),rect=text.glyph(mid);
  // Account for the trailing half-leading in the containing line box.
  const bottom=rect.bottom+Math.max(0,(linePx-rect.height)/2);
  if(bottom<=limit+.35)lo=mid+1;else hi=mid;
 }
 function lineStart(offset){
  const target=text.glyph(offset),middle=(target.top+target.bottom)/2;
  let start=0,end=offset;
  while(start<end){
   const mid=Math.floor((start+end)/2),r=text.glyph(mid);
   if(r.bottom<=middle&&r.top<target.top-.5)start=mid+1;else end=mid;
  }
  const value=p.textContent;
  if(start>0&&/[\uDC00-\uDFFF]/.test(value[start])&&/[\uD800-\uDBFF]/.test(value[start-1]))start--;
  return start;
 }
 const terminalCaret=lo===text.total&&p.textContent.endsWith('\n')&&p.querySelector('br[data-hwp-caret-end]');
 let offset=terminalCaret?text.total:lineStart(Math.min(lo,text.total-1));
 if(!offset)return {offset:0};
 // Inline runs can have different fonts, leading or baseline shifts. Check
 // the proposed prefix with the real page width and paragraph styles.
 const wrapper=p.parentElement.cloneNode(false),probe=p.cloneNode(false);
 wrapper.removeAttribute('id');wrapper.removeAttribute('data-layout-paragraph');wrapper.removeAttribute('data-layout-continuation');
 wrapper.style.visibility='hidden';wrapper.style.pointerEvents='none';wrapper.setAttribute('aria-hidden','true');
 probe.removeAttribute('contenteditable');probe.removeAttribute('id');probe.dataset.hwpHasNext='1';probe.style.setProperty('margin-bottom','0','important');
 wrapper.append(probe);p.parentElement.after(wrapper);
 try{
  const range=p.ownerDocument.createRange();
  while(offset){
   const point=text.point(offset);
   range.selectNodeContents(p);range.setEnd(...point);probe.replaceChildren(range.cloneContents());
   if(wrapper.getBoundingClientRect().height*.75<=available+.1)return {offset,point};
   offset=lineStart(offset-1);
  }
  return {offset:0};
 }finally{wrapper.remove();}
}
function splitPlanParagraph(data,wrapper,source,cut){
 const p=wrapper.firstElementChild,doc=p.ownerDocument;
 const offset=Number(p.dataset.hwpFragmentStart||0),index=source.dataset.hwpP;
 const bottom=p===source&&p.style.getPropertyValue('margin-bottom')?
  {value:p.style.getPropertyValue('margin-bottom'),priority:p.style.getPropertyPriority('margin-bottom')}:null;
 const tail=wrapper.cloneNode(false);tail.removeAttribute('data-layout-paragraph');
 tail.dataset.layoutContinuation=index;tail.hidden=false;
 const next=p.cloneNode(false);next.removeAttribute('data-hwp-p');next.removeAttribute('id');
 // First-line indent and paragraph-before spacing belong only to the first
 // piece, including when the user explicitly set an inline paragraph style.
 next.style.setProperty('text-indent','0','important');
 next.style.setProperty('margin-top','0','important');
 next.removeAttribute('data-hwp-has-next');next.removeAttribute('data-hwp-soft-end');
 next.dataset.hwpContinuation=index;next.dataset.hwpFragmentStart=String(offset+cut.offset);
 const range=doc.createRange();range.selectNodeContents(p);range.setStart(...cut.point);
 next.append(range.extractContents());tail.append(next);
 p.dataset.hwpFragmentStart=String(offset);p.dataset.hwpHasNext='1';if(p.style.getPropertyValue('margin-bottom'))p.style.setProperty('margin-bottom','0','important');
 if(p.ownerDocument.defaultView.getComputedStyle(p).textAlign==='justify'&&!p.textContent.includes('\n'))p.dataset.hwpSoftEnd='1';
 data.fragments.push({source,wrapper:tail,paragraph:next,bottom});
 return tail;
}
function resetPlanParagraphFlow(data){
 const old=data.paragraphFlow;if(!old)return;
 joinPlanFragments(data.host.ownerDocument);
 for(const [node,placement]of old.placements){if(node.parentElement!==placement.parent)placement.parent.append(node);node.style.top=placement.top;if(placement.hidden!==undefined)node.hidden=placement.hidden;}
 for(const sheet of old.pages)sheet.remove();data.paragraphFlow=null;
 if(old.removedSheets?.length)data.host.append(data.sheets[0],data.sheets[1],...data.chunks.map(chunk=>chunk.sheet),...data.sheets.slice(2));
 const pages=[...data.host.querySelectorAll(':scope>.dfcfl-page')];pages.forEach((sheet,i)=>{sheet.dataset.formPage=String(i+1);sheet.setAttribute('aria-label',(i+1)+'쪽');});
 if(data.result)data.result.pageCount=pages.length;
}
function paragraphHeight(node,slot){
 const paragraph=node.querySelector('p[data-hwp-p]');if(!paragraph)return slot;
 const measured=node.getBoundingClientRect?.().height*.75||paragraph.getBoundingClientRect?.().height*.75;
 if(measured>0)return measured;
 // Geometry-only fixtures have no font engine. A native body line is19.2pt;
 // explicit LFs each introduce a real line while preserving the originalslot.
 const font=ptLength(paragraph.style.fontSize)||12,rawLine=paragraph.style.lineHeight;
 const line=rawLine&&Number.isFinite(Number(rawLine))?font*Number(rawLine):Math.min(slot,19.2);
 return Math.max(slot,font*(Number(rawLine)||1.6))+((paragraph.textContent.match(/\n/g)||[]).length*line);
}
function canSetPlanPageBreak(index){
 return Number.isInteger(Number(index))&&Object.hasOwn(PLAN.paragraphs,index)&&Number(index)>=106;
}
function planFlowInfo(node,breaks){
 const index=node.dataset.layoutParagraph;
 const paragraphs=[...node.querySelectorAll('p[data-hwp-p]')];
 const edited=paragraphs.some(p=>p.textContent.includes('\n')||['font-size','font-family','line-height','letter-spacing','text-indent','margin-left','margin-right','margin-top','margin-bottom'].some(key=>p.style.getPropertyPriority(key)==='important'));
 if(index!==undefined){
  const clause=canSetPlanPageBreak(index),slot=planSlots.get(index)||19.2;
  const text=paragraphs[0]?.textContent||'';
  const blank=!text.trim()&&!text.includes('\n');
  const height=(edited||clause)&&!blank?paragraphHeight(node,slot):slot;
  const heading=/^\s*(?:제\s*\d+\s*조|[ⅠⅡⅢ]\.)/.test(text);
  const boundary=clause&&Object.hasOwn(breaks,index)?breaks[index]:null;
  return {node,height,growth:edited?Math.max(0,height-slot):0,blank,heading,
   boundary:boundary==='before'||boundary==='flow'?boundary:null};
 }
 const native=PLAN.tables[Number(node.dataset.hwpTable)],base=ptLength(node.style.height)||native?.height||0;
 const measured=node.getBoundingClientRect?.().height*.75;
 const facility=node.hasAttribute('data-facility-continuation-table')||node.dataset.hwpTable==='1';
 const height=measured>0?Math.max(base,measured):base;
 return {node,height,growth:edited&&!facility?Math.max(0,height-base):0};
}
function paginatePlan(doc,data,infos,result,startSheet){
 const sourcePages=[...data.host.querySelectorAll(':scope>.dfcfl-page')];
 const pool=sourcePages.slice(startSheet),placements=new Map(),extraPages=[],used=new Set();
 const byNode=new Map(infos.map(info=>[info.node,info]));
 const remember=node=>placements.set(node,{parent:node.parentElement,top:node.style.top,hidden:node.hidden});
 function newSheet(before){
  const sheet=page(doc,0,'plan');sheet.dataset.paragraphContinuationPage='1';
  data.host.insertBefore(sheet,before);extraPages.push(sheet);return sheet;
 }
 // Keep the original cover and, for a single facility, the fixed tables on sheet two.
 for(const sheet of sourcePages.slice(0,startSheet)){
  let target=sheet,delta=0,offset=0;
  const children=[...sheet.children].filter(n=>byNode.has(n)).sort((a,b)=>ptLength(a.style.top)-ptLength(b.style.top));
  const needsFlow=children.some(node=>byNode.get(node).growth>.1);
  for(const node of children){
   remember(node);
   if(!needsFlow)continue;
   const info=byNode.get(node);let y=ptLength(node.style.top)+delta+offset;
   if(y+info.height>PLAN_FLOW_BOTTOM&&y>PLAN_FLOW_TOP+.1){
    target=newSheet(target.nextSibling);offset+=PLAN_FLOW_TOP-y;y=PLAN_FLOW_TOP;
   }
   if(target!==sheet)target.append(node);
   node.style.top=px(y);delta+=info.growth;
  }
 }
 const facilityOrder=new Map([[data.facility,0],...data.chunks.filter(chunk=>chunk.table).map((chunk,i)=>[chunk.table,i+1])]);
 const native=node=>node.dataset.layoutParagraph!==undefined?PLAN.paragraphs[node.dataset.layoutParagraph]:PLAN.tables[Number(node.dataset.hwpTable)]||PLAN.tables[1];
 const key=node=>node.dataset.layoutParagraph!==undefined?Number(node.dataset.layoutParagraph):facilityOrder.has(node)?45.1+facilityOrder.get(node)/1000:(PLAN.tables[Number(node.dataset.hwpTable)]?.owner??999)+.1;
 const body=infos.filter(({node})=>!placements.has(node)).sort((a,b)=>key(a.node)-key(b.node));
 const capacity=PLAN_FLOW_BOTTOM-PLAN_FLOW_TOP,readOrder=new Map();
 let pageIndex=0,target=pool[0],y=PLAN_FLOW_TOP,previous=null;
 // Releasing the first clause's boundary can use space after the preceding
 // fixed native tables; it must not change their placement.
 if(startSheet===2&&body[0]?.boundary==='flow'){
  const prior=target.previousElementSibling;
  if(prior){
   const fixedNodes=[...prior.children].filter(n=>byNode.has(n));
   y=Math.max(PLAN_FLOW_TOP,...fixedNodes.map(n=>ptLength(n.style.top)+byNode.get(n).height));
   pool.unshift(prior);target=prior;used.add(prior);readOrder.set(prior,fixedNodes);
  }
 }
 function advance(){
  pageIndex++;target=pool[pageIndex];
  if(!target){target=newSheet(null);pool.push(target);}
  y=PLAN_FLOW_TOP;
 }
 function place(node,top){
  if(node.parentElement!==target)target.append(node);
  if(!readOrder.has(target))readOrder.set(target,[]);
  readOrder.get(target).push(node);node.style.top=px(top);
 }
 data.fragments=[];
 for(let i=0;i<body.length;i++){
  const info=body[i],node=info.node,record=native(node),height=info.blank?Math.min(info.height,19.2):info.height;
  remember(node);
  let gap=i===0?Math.max(0,record.y-PLAN_FLOW_TOP):0;
  if(previous&&info.boundary!=='flow'){
   const before=native(previous.node),base=previous.node.dataset.layoutParagraph!==undefined?(planSlots.get(previous.node.dataset.layoutParagraph)||19.2):(PLAN.tables[Number(previous.node.dataset.hwpTable)]||PLAN.tables[1]).height;
   gap=record.page===before.page?Math.max(0,record.y-before.y-base):Math.max(0,record.y-PLAN_FLOW_TOP);
   if(facilityOrder.has(node)&&facilityOrder.get(node)>0)gap=0;
  }
  let keep=height;
  if(node.dataset.layoutParagraph==='57'){
   for(let j=i+1;j<body.length&&key(body[j].node)<=60.1;j++)keep+=body[j].height;
  }else if(info.heading){
   for(let j=i+1;j<body.length;j++){
    const next=body[j];if(next.boundary==='before')break;
    if(next.blank){keep+=next.height;continue;}
    const p=next.node.firstElementChild;
    const firstLine=canSetPlanPageBreak(next.node.dataset.layoutParagraph)&&p
     ?parseFloat(doc.defaultView.getComputedStyle(p).lineHeight)*.75:0;
    keep+=firstLine>0?Math.min(next.height,firstLine):next.height;break;
   }
  }
  const source=node.firstElementChild;
  const splittable=canSetPlanPageBreak(node.dataset.layoutParagraph)&&!info.blank&&source;
  if(used.has(target)&&(info.boundary==='before'||((!splittable||info.heading)&&y+gap+Math.min(keep,capacity)>PLAN_FLOW_BOTTOM+.1))){
   advance();gap=0;
  }
  node.hidden=info.blank&&y===PLAN_FLOW_TOP;
  let piece=node,top=y+gap;
  place(piece,top);
  if(!node.hidden){
   let pieceHeight=height;
   while(splittable&&top+pieceHeight>PLAN_FLOW_BOTTOM+.1){
    const cut=firstOverflowLine(piece.firstElementChild,Math.max(0,PLAN_FLOW_BOTTOM-top));
    if(!cut)break;
    if(!cut.offset){
     if(!used.has(target))break; // A single line can itself exceed the usable height.
     readOrder.get(target).pop();advance();top=y;place(piece,top);continue;
    }
    const rest=splitPlanParagraph(data,piece,source,cut);
    used.add(target);advance();piece=rest;top=y;place(piece,top);
    pieceHeight=piece.getBoundingClientRect().height*.75;
   }
   y=top+pieceHeight;used.add(target);
  }
  previous=info;
 }
 // Keep keyboard navigation, assistive reading and print text in source order.
 // Nodes already in place are left attached, including the current editing target.
 for(const [sheet,nodes]of readOrder){
  let next=sheet.firstElementChild;
  for(const node of nodes){
   if(node!==next)sheet.insertBefore(node,next);
   next=node.nextElementSibling;
  }
 }
 const removedSheets=[];
 for(const sheet of pool)if(!used.has(sheet)){sheet.remove();if(!extraPages.includes(sheet))removedSheets.push(sheet);}
 const pages=[...data.host.querySelectorAll(':scope>.dfcfl-page')];
 pages.forEach((sheet,i)=>{sheet.dataset.formPage=String(i+1);sheet.setAttribute('aria-label',(i+1)+'쪽');});
 data.paragraphFlow={placements,pages:extraPages,removedSheets,infos,startSheet};
 result.pageCount=pages.length;return result;
}
function reflowPlanParagraphs(doc,result,common){
 const data=planStates.get(doc);if(!data)return result;
 joinPlanFragments(doc);
 const breaks=common?.plan_page_breaks||{};
 const old=data.paragraphFlow,blocks=old?[...old.placements.keys()]:[...data.host.querySelectorAll(':scope>.dfcfl-page')].flatMap(sheet=>[...sheet.children].filter(node=>node.classList.contains('dfcfl-positioned')));
 const infos=blocks.map(node=>planFlowInfo(node,breaks));
 const facilityCount=Math.max(0,planRows(data.facility).length-1)+data.chunks.reduce((sum,chunk)=>sum+Math.max(0,planRows(chunk.table).length-1),0);
 const startSheet=facilityCount>1||data.chunks.length?1:2;
 const previous=old?new Map(old.infos.map(info=>[info.node,info])):null;
 const same=!data.fragmentLayoutDirty&&old&&old.startSheet===startSheet&&old.infos.length===infos.length&&infos.every(info=>{
  const before=previous.get(info.node);
  return before&&info.boundary===before.boundary&&info.blank===before.blank&&info.heading===before.heading
   &&Math.abs(before.height-info.height)<.1&&Math.abs(before.growth-info.growth)<.1;
 });
 if(same)return result;
 resetPlanParagraphFlow(data);
 data.fragmentLayoutDirty=false;
 return paginatePlan(doc,data,infos,result,startSheet);
}
function isPlanReflowing(doc){
 const data=planStates.get(doc);return !!(data&&(data.reflowing||data.joining||data.resetting));
}
function reflowPlan(doc,result,common){
 const data=planStates.get(doc);if(!data||isPlanReflowing(doc))return result;
 const active=doc.hasFocus()&&doc.activeElement?.closest('[data-hwp-editable][contenteditable]');
 const selection=active&&doc.getSelection();
 const saved=selection&&active.contains(selection.anchorNode)&&active.contains(selection.focusNode)
  ?[selection.anchorNode,selection.anchorOffset,selection.focusNode,selection.focusOffset]:null;
 data.reflowing=true;
 try{
  const updated=reflowPlanParagraphs(doc,reflowPlanFacilities(doc,result),common);
  if(saved&&active.isConnected&&saved[0].isConnected&&saved[2].isConnected){
   if(doc.activeElement!==active)active.focus({preventScroll:true});
   if(selection.anchorNode!==saved[0]||selection.anchorOffset!==saved[1]||selection.focusNode!==saved[2]||selection.focusOffset!==saved[3])selection.setBaseAndExtent(...saved);
  }
  return updated;
 }finally{data.reflowing=false;}
}

function markSignatureAnchors(doc){
 const p=doc.querySelector('[data-hwp-p="46"]');if(!p||p.querySelector('[data-signature-segment]'))return;
 const spans=[...p.children].filter(n=>n.tagName==='SPAN');
 const label=spans.findIndex(n=>/사업장\s*주소/.test(n.textContent));
 const provider=spans.findIndex((n,i)=>i>label&&/사업장\s*주소/.test(n.textContent));
 if(label<0||provider<0||spans.length<provider+3)return;
 signatureSources.set(p,{first:spans[provider].textContent.trim(),continuation:spans.slice(provider+2).map(n=>n.textContent).join('').trim()});
 spans[label].dataset.signatureSegment='client-first';spans[provider].dataset.signatureSegment='provider-first';
 spans[provider+1].dataset.signatureSegment='client-continuation';
 for(const node of spans.slice(provider+2))node.dataset.signatureSegment='provider-continuation';
}
function segmentStarts(p){
 const out={};let at=0;
 for(const node of textNodes(p)){const role=node.parentElement?.closest('[data-signature-segment]')?.dataset.signatureSegment;if(role&&node.data.length&&out[role]===undefined)out[role]=at;at+=node.data.length;}
 return out;
}
function signatureAnchor(text,anchor,from){
 if(!anchor)return null;
 const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const pattern=anchor.split(/([ \t\r\n\u00a0\u2002\u2003]+)/).map(part=>/^[ \t\r\n\u00a0\u2002\u2003]+$/.test(part)?'[ \t\r\n\u00a0\u2002\u2003]*':escape(part)).join('');
 const match=new RegExp(pattern).exec(text.slice(from));return match?{start:from+match.index,end:from+match.index+match[0].length}:null;
}

function alignSignatureContinuations(p){
 const parts=[...p.querySelectorAll(':scope>.dfcfl-sign-piece')],first=parts.filter(n=>n.style.gridRow==='1'),continuations=parts.filter(n=>n.style.gridRow==='2');
 if(!continuations.length){p.style.removeProperty('grid-template-rows');return;}
 const measured=new Map(first.map(n=>[n.dataset.signatureSide,n.getBoundingClientRect().height]));
 const max=Math.max(...measured.values(),0);if(!max)return;
 let total=max;
 for(const node of continuations){const own=measured.get(node.dataset.signatureSide)||max;node.style.position='relative';node.style.top=(own-max)+'px';total=Math.max(total,own+node.getBoundingClientRect().height);}
 // Each side follows its own first line rather than the other side's wrapping.
 p.style.gridTemplateRows=max+'px '+Math.max(0,total-max)+'px';
}

const signatures=new WeakMap();
function textNodes(node){const walker=node.ownerDocument.createTreeWalker(node,4),out=[];let next;while((next=walker.nextNode()))out.push(next);return out;}
function signatureSlice(p,start,end){
 const copy=p.cloneNode(true);
 for(const column of [...copy.querySelectorAll('.dfcw-sign-column,.dfcfl-sign-piece')].reverse())column.replaceWith(...column.childNodes);
 let at=0;for(const n of textNodes(copy)){const a=at,b=at+n.data.length;at=b;n.data=b<=start||a>=end?'':n.data.slice(Math.max(0,start-a),Math.min(n.data.length,end-a));}
 const out=p.ownerDocument.createElement('span');out.className='dfcfl-sign-piece';out.append(...copy.childNodes);return out;
}
function signatureRanges(index,text,p){
 const flat=text.replace(/\n/g,''),positions=[];for(let i=0;i<text.length;i++)if(text[i]!=='\n')positions.push(i);
 const labels=[...flat.matchAll(index===45?/측정대행업자/g:index===46?/사업장\s*주소/g:/대표자\s*성명/g)];
 const key=index===45?labels[0]?.index:labels[1]?.index;let split=positions[key];if(!Number.isInteger(split)||split<=0)return null;
 const padding=text.slice(0,split).match(/[ \t\u001e\u001f\u00a0\u2002\u2003\n]*$/)?.[0]||'';if(padding.includes('\n'))split=split-padding.length+padding.indexOf('\n');
 if(index!==46)return [{from:0,to:split,col:1,row:1},{from:split,to:text.length,col:2,row:1}];
 // The native HWP stores each address's first line, then its continuation,
 // interleaved left/right in one paragraph. Keep that original text order.
 const source=p?segmentStarts(p):{},anchors=p?signatureSources.get(p):null,firstAnchor=anchors?signatureAnchor(text,anchors.first,split):null,continuationAnchor=anchors?signatureAnchor(text,anchors.continuation,firstAnchor?.end||split):null;
 const sourceA=source['client-continuation']??firstAnchor?.end,sourceB=source['provider-continuation']??continuationAnchor?.start;
 if(Number.isInteger(sourceA)&&sourceA>split&&Number.isInteger(sourceB)&&sourceB>sourceA)return [{from:0,to:split,col:1,row:1},{from:split,to:sourceA,col:2,row:1},{from:sourceA,to:sourceB,col:1,row:2},{from:sourceB,to:text.length,col:2,row:2}];
 const gaps=[...text.slice(split).matchAll(/[ \t\u001e\u001f\u00a0\u2002\u2003\n]{8,}/g)];
 const first=gaps[0];if(!first)return [{from:0,to:split,col:1,row:1},{from:split,to:text.length,col:2,row:1}];
 const a=split+first.index,b=gaps[1]?split+gaps[1].index:null;
 const out=[{from:0,to:split,col:1,row:1},{from:split,to:a,col:2,row:1}];
 if(b!==null){out.push({from:a,to:b,col:1,row:2},{from:b,to:text.length,col:2,row:2});}
 else out.push({from:a,to:text.length,col:2,row:2});
 return out;
}
function signatureColumns(doc,type){
 if(type!=='contract')return {paragraphs:0};
 const bodyNote=doc.querySelector('[data-hwp-p="42"]');if(bodyNote)bodyNote.style.setProperty('white-space','pre-line','important');
 if(!doc.getElementById('dfcfl-signature-style')){const st=doc.createElement('style');st.id='dfcfl-signature-style';st.textContent=`
 .Page p[data-hwp-p="42"]{white-space:pre-line!important}
 .Page p.dfcfl-signature{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;column-gap:12pt;align-items:start;text-align:left;white-space:normal!important}
 .Page p.dfcfl-signature>.dfcfl-sign-piece{display:block;min-width:0;max-width:100%;box-sizing:border-box;white-space:pre-line!important;overflow-wrap:anywhere;word-break:normal}
 .Page p.dfcfl-signature>.dfcfl-sign-continuation{padding-inline-start:5em}
 .Page p.dfcfl-signature .dfcfl-sign-annotation{display:inline-block;max-width:100%;box-sizing:border-box;white-space:pre-line!important;overflow-wrap:anywhere}
 `;doc.head.append(st);}
 let count=0;
 for(const index of [45,46,47]){
  const p=doc.querySelector('[data-hwp-p="'+index+'"]');if(!p)continue;const text=p.textContent,known=signatures.get(p);
  if(known===text&&p.querySelector(':scope>.dfcfl-sign-piece')){alignSignatureContinuations(p);count++;continue;}
  const ranges=signatureRanges(index,text,p);if(!ranges)continue;
  const parts=ranges.map(r=>{const node=signatureSlice(p,r.from,r.to);node.style.gridColumn=String(r.col);node.style.gridRow=String(r.row);node.dataset.signatureSide=r.col===1?'client':'provider';node.dataset.signaturePart=node.dataset.signatureSide+(r.row===2?'Continuation':'');node.dataset.signatureFrom=String(r.from);node.dataset.signatureTo=String(r.to);node.tabIndex=0;node.setAttribute('aria-label',(r.col===1?'의뢰기관':'드림포이엔')+(index===45?' 업체명':index===46?(r.row===2?' 주소 다음 줄':' 주소 첫 줄'):' 대표자'));if(r.row===2)node.classList.add('dfcfl-sign-continuation');
   if(index===47)for(const span of node.querySelectorAll('span'))if(/\(\s*서명\s*또는\s*인\s*\)/.test(span.textContent)&&!span.querySelector('span'))span.classList.add('dfcfl-sign-annotation');
   return node;});
  p.replaceChildren(...parts);p.classList.add('dfcw-sign-columns','dfcfl-signature');signatures.set(p,text);alignSignatureContinuations(p);count++;
 }
 return {paragraphs:count};
}
function apply(doc,type,context={}){
 prepare(doc,type);if(type==='contract'){signatureColumns(doc,type);return {pageCount:1};}if(!['plan','notice'].includes(type))return {pageCount:1};
 nativeText(doc,type);const old=state.get(doc);if(old?.type===type)return type==='plan'?reflowPlan(doc,old.result,context.common):old.result;
 stylesheet(doc);doc.body.classList.add('dfcfl-layout');const result=type==='notice'?notice(doc):plan(doc);state.set(doc,{type,result});return type==='plan'?reflowPlan(doc,result,context.common):result;
}
root.DF_CONTRACT_FORM_LAYOUT=Object.freeze({version:'463',joinPlanFragments,isPlanReflowing,canSetPlanPageBreak,signatureRanges,resetPlanFacilities,signatureColumns,legacyNoticeIds:Object.freeze(Object.fromEntries(noticeMap.map((n,i)=>[i,n]))),prepare,apply,geometry:type=>type==='notice'?NOTICE:type==='plan'?PLAN:null});
if(typeof module!=='undefined'&&module.exports)module.exports=root.DF_CONTRACT_FORM_LAYOUT;
})(typeof window!=='undefined'?window:globalThis);

