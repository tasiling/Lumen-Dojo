'use strict';

/* 寫作時帶出還沒淬鍊的野採。卡片匣下方多一區「還沒淬鍊的相關野採」：依杼名、經線與正文比對，
   只列出來並提供「去淬鍊」，不能直接放進正文——採集要先淬鍊成自己的卡片才帶得進來。 */

let forageNear={key:'',items:[],timer:0};

function forageNearHtml() {
  if(!forageNear.items.length)return '';
  return '<h4>還沒淬鍊的相關野採<small>依字面相近，只是提醒；淬鍊成卡片後才能帶入</small></h4>'+forageNear.items.map(c=>
    '<div class="tray-card tray-forage">'+(c.quote?'<blockquote>'+esc(c.quote)+'</blockquote>':'')+
    '<b>'+esc(c.title)+'</b><small>'+esc(c.why)+'</small><div class="actions">'+
    '<a class="tiny" href="/forage/refine?captures='+encodeURIComponent(c.id)+'">去淬鍊</a>'+
    '<a class="tiny" href="/forage/captures?captureId='+encodeURIComponent(c.id)+'">打開素材</a></div></div>').join('');
}
function forageNearPaint() {
  const box=$('trayForage');
  if(box)box.innerHTML=forageNearHtml();
}
function forageNearLoad() {
  const w=current();
  if(!w||!$('trayForage'))return;
  const sh=findS(w.shuttle), text=[w.title,sh?.title,sh?.core,w.body].filter(Boolean).join('\n').slice(0,6000);
  if(text.length<12||text===forageNear.key){forageNearPaint();return;}
  forageNear.key=text;
  fetch('/api/dojo/forage-glance',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'related',text,limit:3})})
    .then(r=>r.ok?r.json():{related:[]})
    // Captures already taken to the studio or adopted have been dealt with; only waiting ones are suggested.
    .then(b=>{if(forageNear.key===text){forageNear.items=(b.related||[]).filter(c=>c.status!=='adopted');forageNearPaint();}})
    .catch(()=>{});
}

const trayWithoutForage=workCardTray;
workCardTray=function(w){
  setTimeout(forageNearLoad,0);
  return trayWithoutForage(w).replace(/<\/details>$/,'<div id="trayForage">'+forageNearHtml()+'</div></details>');
};
const refreshTrayWithoutForage=refreshTray;
refreshTray=function(){
  refreshTrayWithoutForage();
  clearTimeout(forageNear.timer);forageNear.timer=setTimeout(forageNearLoad,900);
};
