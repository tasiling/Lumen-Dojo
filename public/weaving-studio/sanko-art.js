'use strict';

/* ---------- 圖片：GPT 依版型說明產圖，成品放回這一批（存 Notion） ----------
   晨光選項圖：出題後就能做（讀者先看圖再選）。成品圖：審稿完成後，文字逐字用自己審好的話。
   版型說明存在設定裡，可在「版型說明」頁修改；沒寫的方法先用通用說明。 */
const SK_TEMPLATE_DEFAULTS={
  _general:['尺寸：每頁 1080×1350（IG 4:5 直式），整組風格一致。',
    '色調：深咖啡 #3b2f27 的字、奶油米 #f2e9db／#faf5ec 的底、琥珀 #d18b2c 作重點色；畫面安靜、留白充足。',
    '字體：標題用襯線體，內文用清楚易讀的黑體；字級要讓手機上一眼看得清楚。',
    '頁尾：每頁底部置中放「日上三更｜全零」，右下放頁碼。'].join('\n'),
  zhuse:['燭色漸行計（程度量表）。',
    '題目頁：一頁兩題，題目置中，下方是量表。量表是一支橫躺的蠟燭，由左到右分五格，顏色由淺到深（米蠟→淺蜜→琥珀→焦糖→深褐），右端是燭芯與火焰；左右兩端標「1」與「5」。',
    '結算頁：三個區間並排在同一個桌面上，一區一支蠟燭：輕盈區是高燭小火，起伏區是燒了一半、有燭淚的蠟燭，滿載區是矮燭大火加光暈。每支蠟燭下標區間名稱與分數範圍。',
    '解析頁：每個區間一頁，頁首放區間名稱與分數範圍。'].join('\n'),
};
const SK_ART_SIZE='1080×1350（IG 4:5 直式）';
const skTemplateOf=id=>(sankoStore.templates||{})[id]||SK_TEMPLATE_DEFAULTS[id]||'';
const skTemplateText=e=>{const own=skTemplateOf(e.methodId);return [own||'（這個方法還沒有專屬的版型說明，請依通用說明設計。）','',skTemplateOf('_general')].join('\n')};

/* 成品圖的頁面安排：封面、（晨光）選項、每一格一頁 */
function skArtPages(b,e){
  const rule=SANKO_RULES[e.methodId]||{},pages=[];
  pages.push({title:'封面',lines:[skMD(skDate(b,e.n))+' '+skTierName(e.kind)+(rule.name?'・'+rule.name:''),'題目：'+e.prompt.trim()]});
  if(e.kind==='morning')pages.push({title:'選項頁',lines:['放上四張選項圖（我會另外附上），依序標 '+skSlotKeys(e).join('、')+'。','這一頁不放其他文字。']});
  else if(!e.scale&&e.options.some(o=>o.text))pages.push({title:'選項頁',lines:e.options.map(o=>o.key+'. '+o.text)});
  for(const k of skSlotKeys(e)){const o=e.options.find(y=>y.key===k),sl=e.slots[k];
    pages.push({title:(e.scale?k:k+(o?.text?'. '+o.text:''))+(sl.card?'｜'+sl.card+(sl.orient?'（'+sl.orient+'）':''):''),lines:sl.segs.map(z=>z.mine.trim()).filter(Boolean)})}
  pages.push({title:'收尾',lines:['只放頁尾與帳號，不另外寫句子。']});
  return pages;
}
function skArtPrompt(b,e){
  const pages=skArtPages(b,e);
  return ['請為我的 IG 貼文「日上三更」做一組輪播圖，共 '+pages.length+' 頁，每頁一張 '+SK_ART_SIZE+' 的圖。','',
    '【版型說明】',skTemplateText(e),'',
    '【文字規則】',
    '・圖上的文字只能用下面「頁面安排」裡的原文，逐字照抄：不改寫、不刪減、不加句子、不加 emoji。',
    '・字放不下時，告訴我是哪一頁太長，不要自己縮短。',
    '・牌名照寫，不替牌卡加解釋。','',
    '【頁面安排】',...pages.flatMap((p,i)=>['第 '+(i+1)+' 頁｜'+p.title,...p.lines.map(l=>'　'+l),'']),
    '請一次做一頁：做完第 1 頁先停下來，等我說「下一頁」再做下一頁。'].join('\n');
}
function skOptionArtPrompt(b,e){
  const keys=skSlotKeys(e);
  return ['請為我的 IG 貼文「日上三更・晨光」做 '+keys.length+' 張選項圖，讓讀者憑直覺選一張。每張 1080×1080（正方形）。','',
    '題目：'+e.prompt.trim(),'',
    '【版型說明】',skTemplateText(e),'',
    '【規則】',
    '・'+keys.length+' 張風格一致、可以清楚分辨，畫面不要暗示哪一張比較好。',
    '・圖上只放大大的 '+keys.join('、')+' 字母，不放其他文字。',
    ...(e.options.some(o=>o.text)?['・各選項的描述：',...e.options.map(o=>'　'+o.key+'. '+(o.text||'（自由發揮）'))]:['・畫面內容請依題目自由設計。']),'',
    '請一次做一張，做完 '+keys[0]+' 先停下來，等我說「下一張」再做下一張。'].join('\n');
}

const skImgState={};
function skLoadImages(b,force){
  const st=skImgState[b.id]||(skImgState[b.id]={list:[],loaded:false,loading:false,error:'',busy:''});
  if(st.loading||(st.loaded&&!force))return st;st.loading=true;st.error='';
  skApi('GET',null,'?images='+encodeURIComponent(b.id)).then(v=>{st.list=v.images||[];st.loaded=true})
    .catch(e=>{st.error=e.message}).finally(()=>{st.loading=false;if(args?.[0]===b.id)render()});
  return st;
}
const skImagesOf=(b,e,kind)=>(skImgState[b.id]?.list||[]).filter(i=>i.entryId===e.id&&i.kind===kind)
  .sort((x,y)=>kind==='art'?(+x.slot)-(+y.slot):x.slot.localeCompare(y.slot));
const skThumb=(b,i,label)=>'<figure class="sanko-thumb">'+(i.url?'<a href="'+esc(i.url)+'" target="_blank" rel="noopener"><img src="'+esc(i.url)+'" alt="'+esc(label)+'" loading="lazy"></a>':'')+
  '<figcaption>'+esc(label)+' '+btn('刪除','sankoImageDelete',[i.id],'tiny link')+'</figcaption></figure>';
const skUploadInput=(kind,entry,slot,multiple)=>'<label class="sanko-upload"><input type="file" accept="image/*"'+(multiple?' multiple':'')+' data-skup="'+kind+'" data-entry="'+esc(entry)+'" data-slot="'+esc(slot)+'"><span>'+(multiple?'上傳 GPT 做好的圖（可一次選多張）':'上傳')+'</span></label>';

function skOptionArtPanel(b,e){
  if(e.kind!=='morning'||!e.prompt.trim())return '';
  const st=skLoadImages(b),imgs=skImagesOf(b,e,'option');
  return panel('晨光選項圖',tip('讀者先看圖再選，所以出題後就可以請 GPT 做。做好後依選項上傳，會存進這一批的 Notion 頁面。')+
    skPacket('選項圖指令','skOptionArtPrompt',skOptionArtPrompt(b,e),'複製選項圖指令')+
    (st.error?'<p class="alert">圖片沒有讀到：'+esc(st.error)+'</p>':'')+
    '<div class="sanko-thumbs">'+skSlotKeys(e).map(k=>{const i=imgs.filter(x=>x.slot===k).pop();return i?skThumb(b,i,'選項 '+k):'<div class="sanko-thumb is-empty"><b>'+esc(k)+'</b>'+skUploadInput('option',e.id,k,false)+'</div>'}).join('')+'</div>'+
    (st.busy?'<p class="statusline">'+esc(st.busy)+'</p>':''));
}
function skArtPanel(b,e,allDone){
  if(e.kind==='third')return '';
  if(!allDone)return panel('成品圖',tip('每一格都用自己的話審完後，這裡會提供產圖指令；圖上的文字會逐字使用你審好的話。'));
  const st=skLoadImages(b),imgs=skImagesOf(b,e,'art'),pages=skArtPages(b,e).length;
  return panel('成品圖',tip('把指令貼給 GPT，一頁一頁做。做好後依頁碼順序上傳（一次選多張也可以），會存進這一批的 Notion 頁面；發布時從這裡下載。')+
    skPacket('產圖指令','skArtPrompt',skArtPrompt(b,e),'複製產圖指令')+
    '<p class="statusline">共 '+pages+' 頁，已上傳 '+imgs.length+' 張。</p>'+
    (st.error?'<p class="alert">圖片沒有讀到：'+esc(st.error)+'</p>':'')+
    (imgs.length?'<div class="sanko-thumbs">'+imgs.map(i=>skThumb(b,i,'第 '+i.slot+' 頁')).join('')+'</div>':'')+
    '<div class="actions">'+skUploadInput('art',e.id,'',true)+'</div>'+(st.busy?'<p class="statusline">'+esc(st.busy)+'</p>':''));
}

/* 版型說明頁：每個方法一段，產圖指令會整段帶給 GPT */
function skTemplatesPage(){
  const ids=['_general','bianli',...Object.keys(SANKO_RULES).filter(k=>k!=='bianli'&&k!=='xincheng')];
  const name=id=>id==='_general'?'通用（每個方法都會附上）':(SANKO_RULES[id]?.name||id)+'｜'+(SANKO_RULES[id]?.method||'');
  return page('版型說明','產圖指令會把這裡的說明整段帶給 GPT。改完按保存，之後複製的指令就會用新的說明。',
    ids.map(id=>panel(name(id),'<label class="field">版型說明<textarea data-sktpl="'+id+'" rows="6">'+esc(skTemplateOf(id))+'</textarea></label>'+
      ((sankoStore.templates||{})[id]?'':'<p class="statusline">'+(SK_TEMPLATE_DEFAULTS[id]?'目前是預設說明。':'還沒有說明，會只用通用說明。')+'</p>'))).join('')+
    '<div class="actions">'+btn('保存版型說明','sankoTemplatesSave',[],'primary')+'</div>','sanko','日上三更');
}

async function skUploadFiles(b,kind,entry,slot,files){
  const st=skLoadImages(b);if(!files.length)return;
  let next=kind==='art'?Math.max(0,...skImagesOf(b,b.entries[entry],'art').map(i=>+i.slot||0))+1:0;
  try{
    for(const [n,f] of [...files].entries()){
      st.busy='正在上傳第 '+(n+1)+'／'+files.length+' 張…';render();
      const fd=new FormData();fd.append('file',f);fd.append('batchId',b.id);fd.append('entryId',entry);fd.append('kind',kind);fd.append('slot',kind==='art'?String(next++):slot);
      const r=await fetch(SK_API,{method:'POST',body:fd,credentials:'same-origin'});const v=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(v.error||'上傳失敗');st.list=v.images||st.list;
    }
    toast('已存進 Notion');
  }catch(e){toast('沒有上傳完成：'+e.message)}
  finally{st.busy='';render()}
}
document.addEventListener('change',ev=>{const t=ev.target;if(!t?.dataset?.skup)return;const b=skCur();if(b)skUploadFiles(b,t.dataset.skup,t.dataset.entry,t.dataset.slot,t.files||[])});

Object.assign(handlers,{
  sankoImageDelete:id=>{const b=skCur();modal('刪除這張圖？','<p>圖片會從這一批移除（Notion 會放進垃圾桶，還能從 Notion 還原）。</p>'+btn('確認刪除','sankoImageDeleteGo',[id],'primary'))},
  sankoImageDeleteGo:async id=>{const b=skCur(),st=skLoadImages(b);document.getElementById('dialog')?.close?.();
    try{const v=await skApi('POST',{action:'delete-image',batchId:b.id,blockId:id});st.list=v.images||[];render();toast('已刪除')}catch(e){toast('沒有刪除：'+e.message)}},
  sankoTemplatesSave:()=>{const t={...(sankoStore.templates||{})};
    for(const el of document.querySelectorAll('[data-sktpl]')){const id=el.dataset.sktpl,v=el.value.trim();if(v&&v!==SK_TEMPLATE_DEFAULTS[id])t[id]=v;else delete t[id]}
    sankoStore.templates=t;skPersist();render();toast('版型說明已保存')},
});
