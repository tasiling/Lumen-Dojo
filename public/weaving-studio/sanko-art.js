'use strict';

/* ---------- 圖片：GPT 依版型說明產圖，成品放回這一批（存 Notion） ----------
   依 Canva 的實際成品：晨光與日光的圖只放題目和選項（解析在內文），出題後就能做；
   命運籤詩是每支籤一張圖，放審好的籤名、對句、解析、金句，審稿後才做。
   版型說明存在設定裡，可在「版型說明」頁修改；預設依 Canva 模板與 11/23–11/29 回歸週成品整理。 */
const SK_TEMPLATE_DEFAULTS={
  _general:['尺寸：1080×1350（IG 4:5 直式）；命運籤詩是 1080×1920（9:16 直式）。',
    '背景用有質感的攝影照片，文字放在半透明的框或面板上，確保手機上一眼看得清楚。',
    '標題用優雅的襯線體或明體，內文用清楚的黑體；選項換行時第二行要和第一行的文字對齊。',
    '頁尾置中小字：「日期｜晨光」或「日期｜日光」，下一行「@change_ring213149」。題目圖不放解析。'].join('\n'),
  bianli:['直覺便利貼（晨光）。背景是溫暖、帶光影的攝影照片（例如陽光灑進的小巷、攤開的書本與毛毯），整體偏暖褐色調。',
    '上方置中：標題「直覺便利貼」、小字副標「深呼吸三次，跟著直覺，選擇當下的指引」、一條細橫線，再放兩行題目。',
    '中間：四張拍立得照片隨意交疊擺放，照片內容彼此呼應題目的意境但各有不同（例如四種夕陽、四種落葉）；每張拍立得白邊下方手寫 A、B、C、D，旁邊一個小愛心。',
    '四周點綴少量手帳貼紙（星星、圖釘、紙飛機、小相機、乾燥花之類），不要蓋住照片和字。',
    '頁尾三行置中小字：「日期｜晨光」「解析在內文」「@change_ring213149」。'].join('\n'),
  xincheng:['心乘光．指引（晨光，每週一次）。背景是淺草綠色的紙質紋理，帶一點植物葉影。',
    '上方置中：標題「心乘光・指引」、日期區間（例如 2026/05/04–05/10）加一條深綠底線、小字「深呼吸三次，跟著直覺選擇，當下訊息」。',
    '中間：三個並排的拱門窗，深綠色窗框，窗內各放一張花卉或自然的攝影照片，窗框底部寫 A、B、C。',
    '底部：小字「讓心乘著光，走向最真實的自己」與「@change_ring213149」。'].join('\n'),
  shixiang:['實相觀測站（情境選擇）。背景是粉橘與藍紫的夕陽雲海照片。',
    '畫面中央一個細白線的拱門框，框內是半透明的白色面板；面板上方置中標題「實相觀測站」，接著置中的情境題目。',
    '題目下方是 A–D 四個選項，靠左對齊，選項換行時第二行縮排對齊；字是白色。',
    '頁尾置中小字：「日期｜日光」「@change_ring213149」。'].join('\n'),
  huanwei:['換位傾聽・真心話（角色代入）。版型與實相觀測站相同：夕陽雲海照片（偏粉紫）＋細白線拱門框＋半透明白色面板。',
    '面板上方置中標題「換位傾聽・真心話」，接著題目，下方 A–D 四個選項（多半是一句話，可用「」）靠左對齊。',
    '頁尾置中小字：「日期｜日光」「@change_ring213149」。'].join('\n'),
  wuqi:['霧氣抹除。背景是灰藍色、布滿雨滴的玻璃窗照片。',
    '上方置中：深灰色圓角標籤裡放標題「霧氣抹除」，下方一條細白線。',
    '接著幾行置中的深灰半透明文字條：「深呼吸三次，讓心裡的話浮出來」與題目。',
    '選項 A–E 各放在一個深灰半透明的文字條裡，左右交錯排列，句子用「」括起來；字是白色。',
    '頁尾置中小字：「日期｜日光」「@change_ring213149」。'].join('\n'),
  touse:['投射語句填空。背景是黑白調的地磚與樹影照片。',
    '上方置中：標題「投射語句填空」、小字副標「深呼吸三次，跟著直覺，選擇你的內心聲音」、一條細白線。',
    '接著是要填空的句子，空格用底線「＿＿」表示，字稍大。',
    '下方六個選項 A–F 分成左右兩欄交錯擺放，每個選項置中、可換成兩行；字是白色。',
    '頁尾置中小字：「日期｜日光」「@change_ring213149」。'].join('\n'),
  yinian:['一念拾物（直覺選圖）。背景是攤開的書本與毛毯的溫暖照片，稍微暗化。',
    '上方置中：標題「一念拾物」、小字副標「深呼吸三次，跟著直覺，選擇當下的指引」、一條細白線，接著題目。',
    '中間：五個水彩風格的物件插畫（同一類物件的不同樣子，例如五個藥水瓶、五扇門；或依選項內容各畫一樣），上排三個、下排兩個。',
    '物件下方或旁邊標上選項字母；若選項有名稱，在畫面下方用一行小字列出（例如「A 陶杯　B 筆記本　C 風鈴　D 小盆栽　E 蠟燭」）。',
    '頁尾置中小字：「日期｜日光」「解析在內文」「@change_ring213149」。'].join('\n'),
  zhuse:['燭色漸行計（程度量表），共五頁，背景都是紫粉色夕陽映在水面的照片。',
    '第 1 頁封面：細白線拱門框，框內上方標題「燭色漸行計」，接著題目與作答說明，最後一行「往左滑，開始選分數」；框內下方一支點燃的白色圓柱蠟燭。',
    '第 2–4 頁題目頁：細金線長方形外框，裡面是半透明白色面板；每頁兩題，各寫「第 N 題」與題目，題目下方是五支由左到右的小蠟燭，顏色從米白漸變到深綠、火焰由小到大，下方標 1 到 5，左下寫「幾乎沒有」、右下寫「常常如此」。',
    '第 5 頁結算頁：上方標題「燭色漸行計」與「六題分數相加，總分6～30分」；三支蠟燭並排：輕盈區是高高完整的米白蠟燭配小火，起伏區是燒到中段的綠色蠟燭，滿載區是燒得很矮、燭淚堆積、冒著輕煙的深綠蠟燭；每支蠟燭下方寫區間名稱、分數範圍與說明，最下方一行收尾句。',
    '頁尾置中小字：「日期｜日光」「@change_ring213149」。'].join('\n'),
  qianshi:['命運籤詩，每支籤一張，尺寸 1080×1920（9:16 直式）。',
    '米白紙質底，四周是復古的裝飾邊框（深酒紅或深藍配金色的繩結、藤蔓或浪花紋樣，每支籤可換一種）。',
    '上方一條彩帶，寫籤名的英文；彩帶下方「【第 N 週】」。',
    '中間兩行對句（大字，直式對聯感），兩側或後方配一個與籤意相符的插畫（例如麥穗、鋼筆與書、路燈）。',
    '中下方一個裝飾框，裡面是四字籤名（最大字）；框下是幾行解析。',
    '底部一條細線下方是金句，用「」括起來並畫底線；最底小字「【聊解時間 ※ 命運籤詩】」。'].join('\n'),
};
/* 選項圖：放進 Canva 版型裡的那幾張圖（直覺便利貼的拍立得照片、一念拾物的物件、心乘光的拱門窗照片） */
const SK_PICK_METHODS=['bianli','yinian','xincheng'];
Object.assign(SK_TEMPLATE_DEFAULTS,{
  pick_bianli:['這些照片會放進拍立得相框裡，相框和白邊我會在 Canva 加。',
    '每張 1:1 正方形、寫實的攝影照片，同一個主題的不同樣貌（例如四種夕陽、四種落葉、四種窗景），色調溫暖、有光影。',
    '畫面裡不要有文字、字母、邊框或相框。'].join('\n'),
  pick_yinian:['每張是一個物件的水彩插畫，會擺進 Canva 版型（上排三個、下排兩個）。',
    '背景透明（PNG）；做不到透明就用純白背景。物件置中、四周留白，不要陰影以外的背景元素。',
    '所有物件同一類、同一種水彩畫風，但外型和顏色各不相同（例如五個藥水瓶、五扇門）。',
    '畫面裡不要有文字或字母。'].join('\n'),
  pick_xincheng:['這些照片會放進三扇拱門窗裡。',
    '每張直式 3:4，花卉或自然的攝影照片，色調柔和、彼此有明顯差異。',
    '畫面裡不要有文字、字母或邊框。'].join('\n'),
});
const skTemplateOf=id=>(sankoStore.templates||{})[id]||SK_TEMPLATE_DEFAULTS[id]||'';
const skTemplateText=e=>[skTemplateOf(e.methodId)||'（這個方法還沒有專屬的版型說明，請依通用說明設計。）','',skTemplateOf('_general')].join('\n');
const skTierWord=e=>e.kind==='morning'?'晨光':'日光';

/* 題目圖的頁面：只放題目、選項與作答說明，文字逐字照用 */
function skQuestionPages(b,e){
  const date=skMD(skDate(b,e.n)),foot=date+'｜'+skTierWord(e),opts=e.options.filter(o=>o.text).map(o=>o.key+'．'+o.text);
  if(e.methodId==='zhuse'&&e.scale){const sc=e.scale,items=sc.items||[];
    const pages=[{title:'封面',lines:['題目：'+e.prompt.trim(),...(sc.instruction?['作答說明：'+sc.instruction]:[]),'1＝'+(sc.anchorLabels?.['1']||'幾乎沒有')+'；5＝'+(sc.anchorLabels?.['5']||'常常如此'),'往左滑，開始選分數']}];
    for(let i=0;i<items.length;i+=2)pages.push({title:'題目頁',lines:items.slice(i,i+2).map((t,j)=>'第'+(i+j+1)+'題　'+t)});
    pages.push({title:'結算頁',lines:['六題分數相加，總分'+(items.length||6)+'～'+((items.length||6)*5)+'分',...sc.bands.map(x=>x.label+'（'+x.minInclusive+'～'+x.maxInclusive+'分）'+(x.text?'　'+x.text:'')),...(sc.closing?[sc.closing]:[])]});
    return pages.map(p=>({...p,lines:[...p.lines,'頁尾：'+foot]}));
  }
  if(e.methodId==='xincheng')return [{title:'題目圖',lines:['日期區間：'+skMD(skDate(b,e.n))+'–'+skMD(skAdd(skDate(b,e.n),6)),'選項：'+skSlotKeys(e).join('、')+'（三張拱門窗照片）']}];
  const lines=['題目：'+e.prompt.trim()];
  if(e.kind==='morning')lines.push('選項：'+skSlotKeys(e).join('、')+'（四張拍立得照片，照片內容由你依題目設計）');
  else if(opts.length)lines.push('選項：',...opts.map(o=>'　'+o));
  else lines.push('選項：'+skSlotKeys(e).join('、')+'（依題目設計）');
  lines.push('頁尾：'+foot);
  return [{title:'題目圖',lines}];
}
function skQuestionArtPrompt(b,e){
  const pages=skQuestionPages(b,e),rule=SANKO_RULES[e.methodId]||{};
  return ['請為我的 IG 貼文「日上三更・'+skTierWord(e)+'」做'+(pages.length>1?'一組 '+pages.length+' 頁的輪播圖':'一張題目圖')+'（'+(rule.name||'')+'）。解析我會寫在貼文內文，圖上不放解析。','',
    '【版型說明】',skTemplateText(e),'',
    '【文字規則】',
    '・圖上的文字只用下面提供的原文與版型說明裡的固定文字，逐字照抄：不改寫、不刪減、不加句子、不加 emoji。',
    '・字放不下時，告訴我哪一段太長，不要自己縮短。','',
    '【內容】',...pages.flatMap((p,i)=>[(pages.length>1?'第 '+(i+1)+' 頁｜':'')+p.title,...p.lines.map(l=>'　'+l),'']),
    pages.length>1?'請一次做一頁：做完第 1 頁先停下來，等我說「下一頁」再做下一頁。':'做完後先給我看，我確認或提出修改後再定稿。'].join('\n');
}
/* 命運籤詩：每支籤一張，放審好的籤名、對句、解析、金句 */
function skLotArtPrompt(b,e,k){
  const sl=e.slots[k],seg=l=>(sl.segs.find(z=>z.label===l)?.mine||'').trim();
  return ['請為我的「命運籤詩」做一張籤詩圖（籤 '+k+'），尺寸 1080×1920（9:16 直式）。','',
    '【版型說明】',skTemplateOf('qianshi'),'',
    '【文字規則】',
    '・圖上的文字只用下面的原文，逐字照抄：不改寫、不刪減、不加句子、不加 emoji。',
    '・籤名的英文由你依四字籤名翻譯一句簡短英文放在彩帶上，其他文字都不要自己加。','',
    '【內容】',
    '　週次：【第'+['一','二','三','四','五'][Math.min(4,Math.ceil(+skDate(b,e.n).slice(8,10)/7)-1)]+'週】',
    '　籤名：'+seg('籤名'),'　對句：'+seg('對句'),'　解析：'+seg('解析'),'　金句：'+seg('金句'),'',
    '做完後先給我看，我確認或提出修改後再定稿。'].join('\n');
}

function skPickArtPrompt(b,e){
  const keys=skSlotKeys(e),rule=SANKO_RULES[e.methodId]||{},named=e.options.some(o=>o.text);
  return ['請為我的 IG 貼文「日上三更・'+skTierWord(e)+'」（'+(rule.name||'')+'）做 '+keys.length+' 張選項圖，讀者會憑直覺選一張。','',
    '題目：'+e.prompt.trim(),'',
    '【選項圖說明】',skTemplateOf('pick_'+e.methodId),'',
    '【規則】',
    '・'+keys.length+' 張風格一致、可以清楚分辨，畫面不要暗示哪一張比較好或比較正確。',
    ...(named?['・各張的內容：',...e.options.map(o=>'　'+o.key+'：'+(o.text||'依題目自由設計'))]:['・畫面內容請依題目的意境設計，'+keys.length+' 張各有不同。']),'',
    '請一次做一張，依 '+keys.join('、')+' 的順序：做完 '+keys[0]+' 先停下來，等我說「下一張」再做下一張。'].join('\n');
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
const skUploadInput=(kind,entry,slot,multiple,label)=>'<label class="sanko-upload"><input type="file" accept="image/*"'+(multiple?' multiple':'')+' data-skup="'+kind+'" data-entry="'+esc(entry)+'" data-slot="'+esc(slot)+'"><span>'+esc(label)+'</span></label>';

/* 選項圖：直覺便利貼、一念拾物、心乘光指引，出題後就做，放回後自己在 Canva 排版 */
function skPickArtPanel(b,e){
  if(!SK_PICK_METHODS.includes(e.methodId)||!e.prompt.trim())return '';
  const st=skLoadImages(b),imgs=skImagesOf(b,e,'pick');
  return panel('選項圖',tip('請 GPT 做選項的圖（例如拍立得裡的照片、一念拾物的物件），做好依選項上傳，再到 Canva 排進版型。圖會存進這一批的 Notion 頁面。')+
    skPacket('選項圖指令','skPickArtPrompt',skPickArtPrompt(b,e),'複製選項圖指令')+
    (st.error?'<p class="alert">圖片沒有讀到：'+esc(st.error)+'</p>':'')+
    '<div class="sanko-thumbs">'+skSlotKeys(e).map(k=>{const i=imgs.filter(x=>x.slot===k).pop();return i?skThumb(b,i,'選項 '+k):'<div class="sanko-thumb is-empty"><b>'+esc(k)+'</b>'+skUploadInput('pick',e.id,k,false,'上傳')+'</div>'}).join('')+'</div>'+
    (st.busy?'<p class="statusline">'+esc(st.busy)+'</p>':''));
}

/* 題目圖：晨光與日光（命運籤詩除外），出題後就能做 */
function skQuestionArtPanel(b,e){
  if(e.kind==='third'||e.methodId==='qianshi'||!e.prompt.trim())return '';
  const st=skLoadImages(b),imgs=skImagesOf(b,e,'art'),pages=skQuestionPages(b,e).length;
  return panel('題目圖',tip('想讓 GPT 直接做整張貼文圖時用；也可以照舊在 Canva 排版。圖上只放題目和選項，解析寫在內文，所以出題後就可以做。做好後上傳'+(pages>1?'（依頁碼順序，可一次選多張）':'')+'，會存進這一批的 Notion 頁面；發布時從這裡下載。')+
    skPacket('題目圖指令','skQuestionArtPrompt',skQuestionArtPrompt(b,e),'複製題目圖指令')+
    '<p class="statusline">'+(pages>1?'共 '+pages+' 頁，':'')+'已上傳 '+imgs.length+' 張。</p>'+
    (st.error?'<p class="alert">圖片沒有讀到：'+esc(st.error)+'</p>':'')+
    (imgs.length?'<div class="sanko-thumbs">'+imgs.map(i=>skThumb(b,i,pages>1?'第 '+i.slot+' 頁':'題目圖')).join('')+'</div>':'')+
    '<div class="actions">'+skUploadInput('art',e.id,'',pages>1,pages>1?'上傳 GPT 做好的圖（可一次選多張）':'上傳 GPT 做好的圖')+'</div>'+(st.busy?'<p class="statusline">'+esc(st.busy)+'</p>':''));
}
/* 籤詩圖：命運籤詩每支籤一張，審完那一支才做 */
function skLotArtPanel(b,e){
  if(e.methodId!=='qianshi')return '';
  const st=skLoadImages(b),imgs=skImagesOf(b,e,'option');
  const done=k=>{const sl=e.slots[k];return sl.segs.length&&sl.segs.every(z=>z.ok&&z.mine.trim())};
  return panel('籤詩圖',tip('每支籤一張，圖上放你審好的籤名、對句、解析、金句。那一支審完後才會出現指令。')+
    (st.error?'<p class="alert">圖片沒有讀到：'+esc(st.error)+'</p>':'')+
    skSlotKeys(e).map(k=>{const i=imgs.filter(x=>x.slot===k).pop();
      return '<div class="sanko-lot"><h3>籤 '+esc(k)+'</h3>'+(!done(k)?'<p class="statusline">這一支還沒審完。</p>':
        skPacket('籤 '+k+' 的籤詩圖指令','skLotArtPrompt-'+k,skLotArtPrompt(b,e,k),'複製籤 '+k+' 的指令')+
        (i?'<div class="sanko-thumbs">'+skThumb(b,i,'籤 '+k)+'</div>':'<div class="actions">'+skUploadInput('option',e.id,k,false,'上傳籤 '+k+' 的圖')+'</div>'))+'</div>'}).join('')+
    (st.busy?'<p class="statusline">'+esc(st.busy)+'</p>':''));
}

/* 版型說明頁：每個方法一段，產圖指令會整段帶給 GPT */
function skTemplatesPage(){
  const ids=['_general','bianli','xincheng',...Object.keys(SANKO_RULES).filter(k=>k!=='bianli'&&k!=='xincheng')];
  const name=id=>id==='_general'?'通用（每個方法都會附上）':id.startsWith('pick_')?(SANKO_RULES[id.slice(5)]?.name||id)+'｜選項圖':(SANKO_RULES[id]?.name||id)+'｜'+(SANKO_RULES[id]?.method||'');
  ids.splice(1,0,...SK_PICK_METHODS.map(m=>'pick_'+m));
  return page('版型說明','產圖指令會把這裡的說明整段帶給 GPT。預設依 Canva 的日上三更模板與回歸週成品整理；改完按保存，之後複製的指令就會用新的說明。',
    ids.map(id=>panel(name(id),'<label class="field">版型說明<textarea data-sktpl="'+id+'" rows="7">'+esc(skTemplateOf(id))+'</textarea></label>'+
      ((sankoStore.templates||{})[id]?'<p class="statusline">已改成你自己的說明。</p>':''))).join('')+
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
  sankoImageDelete:id=>modal('刪除這張圖？','<p>圖片會從這一批移除（Notion 會放進垃圾桶，還能從 Notion 還原）。</p>'+btn('確認刪除','sankoImageDeleteGo',[id],'primary')),
  sankoImageDeleteGo:async id=>{const b=skCur(),st=skLoadImages(b);document.getElementById('dialog')?.close?.();
    try{const v=await skApi('POST',{action:'delete-image',batchId:b.id,blockId:id});st.list=v.images||[];render();toast('已刪除')}catch(e){toast('沒有刪除：'+e.message)}},
  sankoTemplatesSave:()=>{const t={...(sankoStore.templates||{})};
    for(const el of document.querySelectorAll('[data-sktpl]')){const id=el.dataset.sktpl,v=el.value.trim();if(v&&v!==SK_TEMPLATE_DEFAULTS[id])t[id]=v;else delete t[id]}
    sankoStore.templates=t;skPersist();render();toast('版型說明已保存')},
});
