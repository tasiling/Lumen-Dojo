'use strict';

/* ---------- 正式站才有的部分：找主軸的素材即時讀 Notion、抽牌照片與 LINE 收牌模式 ---------- */
let SANKO_SOURCES=[];
const SANKO_EMPTY_GROUPS={'本月能量流':'這個月還沒有能量流紀錄。','道藏長期問題':'目前還沒有長期問題。','發布回看':'還沒有發布後的交流紀錄。'};
const skSources={loaded:false,loading:false,errors:[],error:''};
function skLoadSources(force){
  if(skSources.loading||(skSources.loaded&&!force))return;
  skSources.loading=true;skSources.error='';
  skApi('GET',null,'?list=sources').then(v=>{SANKO_SOURCES=v.sources||[];skSources.errors=v.errors||[];skSources.loaded=true;skResetIndex()})
    .catch(e=>{skSources.error=e.message})
    .finally(()=>{skSources.loading=false;if(args?.[1]==='theme')render()});
}
/* 素材讀取的狀態列：放在「相關素材」最上方 */
function skSourcesNote(){
  if(!skSources.loaded&&!skSources.error){skLoadSources();return '<p class="statusline">正在從 Notion 讀取素材…</p>'}
  return (skSources.error?'<p class="alert">素材沒有讀到：'+esc(skSources.error)+'</p>':'')+
    (skSources.errors.length?'<p class="statusline">這幾類暫時沒讀到：'+skSources.errors.map(esc).join('、')+'</p>':'')+
    '<div class="actions">'+btn('重新讀取素材','sankoSourcesReload',[],'tiny link')+'</div>';
}

const skPhotoState={};
function skLoadPhotos(b){
  const st=skPhotoState[b.id]||(skPhotoState[b.id]={list:[],loaded:false,loading:false,error:''});
  if(st.loading)return;st.loading=true;st.error='';
  skApi('GET',null,'?photos='+encodeURIComponent(b.id)).then(v=>{st.list=v.photos||[];st.loaded=true;st.files=null;if(b.photos!==st.list.length){b.photos=st.list.length;skPersist()}if(skCanShareFiles())skPrepareShare(b)})
    .catch(e=>{st.error=e.message}).finally(()=>{st.loading=false;if(args?.[0]===b.id)render()});
}
function skPhotoPanel(b){
  const st=skPhotoState[b.id];if(!st)skLoadPhotos(b);
  const mode=skSync.photoMode&&skSync.photoMode.expiresAt>Date.now()?skSync.photoMode:null,mine=mode&&mode.batchId===b.id;
  const until=mode?new Date(mode.expiresAt).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}):'';
  const list=st?.list||[];
  return panel('抽牌照片',tip('在 LINE 輸入「日上三更收牌」後傳照片，照片會存進這一批的 Notion 頁面，不做任何分析。辨牌時把照片附給 GPT，再貼上下面的辨牌包。')+
    (mine?'<p class="note">收牌模式開著：LINE 傳來的照片會存進這一批，到 '+esc(until)+'。</p>':mode?'<p class="statusline">收牌模式目前收進「'+esc(mode.label)+'」。</p>':'')+
    (st?.error?'<p class="alert">照片沒有讀到：'+esc(st.error)+'</p>':'')+
    (list.length?'<div class="sanko-photos">'+list.map((p,i)=>p.url?'<a href="'+esc(p.url)+'" target="_blank" rel="noopener" aria-label="照片 '+(i+1)+'"><img src="'+esc(p.url)+'" alt="抽牌照片 '+(i+1)+'" loading="lazy"></a>':'<figure><span aria-hidden="true">'+icon('image')+'</span><figcaption>照片 '+(i+1)+'</figcaption></figure>').join('')+'</div>':
      '<p>'+(!st||st.loading?'正在讀取照片…':'這一批還沒有照片。')+'</p>')+
    (list.length&&skCanShareFiles()?'<div class="actions">'+(st.files?btn('把照片和辨牌指令分享給 GPT','sankoSharePhotos',[],'primary'):'<p class="statusline">'+(st.shareError?'照片沒有準備好：'+esc(st.shareError):'正在準備分享用的照片…')+'</p>')+'</div>'+tip('會先複製下面的辨牌指令，再開啟分享選單；選 ChatGPT 後，在對話框貼上指令就好。'):list.length?tip('這台裝置不支援直接分享照片：請點開照片長按儲存，再和辨牌指令一起給 GPT。'):'')+
    '<div class="actions">'+(mine?btn('結束收牌','sankoPhotoMode',[''],'light'):btn('讓 LINE 收進這一批（30 分鐘）','sankoPhotoMode',[b.id],'light'))+btn('重新整理照片','sankoPhotosReload',[],'link')+'</div>');
}

/* 分享：照片經網站取回後交給手機的分享選單（iPhone 要在點按當下呼叫，所以先準備好檔案） */
const skCanShareFiles=()=>{try{return !!navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.jpg',{type:'image/jpeg'})]})}catch{return false}};
async function skPrepareShare(b){
  const st=skPhotoState[b.id];if(!st||st.preparing)return;st.preparing=true;st.shareError='';
  try{st.files=await Promise.all(st.list.map(async(p,i)=>{const r=await fetch(SK_API+'?photo='+encodeURIComponent(b.id)+'&block='+encodeURIComponent(p.id),{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw new Error('第 '+(i+1)+' 張讀取失敗');const blob=await r.blob();return new File([blob],'抽牌-'+(i+1)+'.'+((blob.type.split('/')[1]||'jpg').replace('jpeg','jpg')),{type:blob.type||'image/jpeg'})}))}
  catch(e){st.files=null;st.shareError=e.message}
  finally{st.preparing=false;if(args?.[0]===b.id)render()}
}
Object.assign(handlers,{
  sankoSharePhotos:()=>{const b=skCur(),st=skPhotoState[b.id];if(!st?.files)return;const text=skDrawPrompt(b);
    copyText(text);
    navigator.share({files:st.files,text}).catch(e=>{if(e?.name!=='AbortError')toast('沒有開啟分享：'+e.message)})},
  sankoSourcesReload:()=>{skLoadSources(true);render()},
  sankoPhotosReload:()=>{const b=skCur();skLoadPhotos(b);render()},
  sankoPhotoMode:async id=>{const b=skCur();
    try{const v=await skApi('POST',{action:'photo-mode',batchId:id||null,label:id?skTitle(b):''});skSync.photoMode=v.photoMode;render();
      toast(id?'已設定：在 LINE 輸入「日上三更收牌」後傳照片，會存進這一批':'已結束收牌')}
    catch(e){toast('沒有完成：'+e.message)}},
});

/* ---------- 語氣指引：解析包整份附上 Notion 已核可的最新版本 ---------- */
const skVoice={loaded:false,loading:false,title:'',content:'',error:''};
function skLoadVoice(){
  if(skVoice.loaded||skVoice.loading)return;skVoice.loading=true;
  skApi('GET',null,'?list=voice').then(v=>{skVoice.title=v.title||'';skVoice.content=v.content||'';skVoice.error=v.content?'':(v.missing||[]).join('；')||'找不到已核可的語氣指引';skVoice.loaded=true})
    .catch(e=>{skVoice.error=e.message}).finally(()=>{skVoice.loading=false;if(['read','e'].includes(args?.[1]))render()});
}
function skVoiceNote(){
  skLoadVoice();
  if(skVoice.content)return '<p class="statusline">解析指令已附上「'+esc(skVoice.title)+'」全文。</p>';
  if(skVoice.error)return '<p class="alert">語氣指引沒有讀到：'+esc(skVoice.error)+'。指令仍可使用，只是不含語氣指引全文。</p>';
  return '<p class="statusline">正在讀取語氣指引…</p>';
}
const skVoiceLines=()=>skVoice.content?['【全零的語氣指引：'+skVoice.title+'】',skVoice.content,'────────────────','']:[];

/* ---------- 交出：IG 內文約 500 字會被截斷，拆成主文與解析包 ---------- */
const SK_IG_LIMIT=500;
function skHandParts(b,e){
  const main=[e.prompt.trim(),'',...skSlotKeys(e).map(k=>{const o=e.options.find(y=>y.key===k),band=e.scale?.bands.find(y=>y.label===k);
    return e.scale?k+'（'+band.minInclusive+'–'+band.maxInclusive+' 分）':k+'. '+(o?.text||'選圖 '+k)})].join('\n').trim();
  const analysis=skSlotKeys(e).map(k=>{const o=e.options.find(y=>y.key===k),sl=e.slots[k];
    return [(e.scale?k:k+'. '+(o?.text||'選圖 '+k))+(sl.card?'｜'+sl.card+(sl.orient?'（'+sl.orient+'）':''):''),sl.segs.map(z=>z.mine.trim()).filter(Boolean).join('\n\n')].join('\n')}).join('\n\n').trim();
  return {main,analysis};
}
function skHandCount(b,e){
  const {main,analysis}=skHandParts(b,e),n=[...main].length,over=n>SK_IG_LIMIT;
  return '<p class="'+(over?'alert':'statusline')+'">交出時會拆成兩份：主文 '+n+' 字'+(over?'，超過 IG 約 '+SK_IG_LIMIT+' 字的上限，請精簡題目或選項':'（IG 約 '+SK_IG_LIMIT+' 字內）')+'；解析包 '+[...analysis].length+' 字。</p>';
}

/* ---------- 今天與明天：哪幾篇還沒完成、各自停在哪一步 ---------- */
const skLocalToday=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function skDueItems(){
  const today=skLocalToday(),from=skAdd(today,-7),to=skAdd(today,1),out=[];
  for(const b of sankoStore.batches)for(const d of b.days){
    if(d.date<from||d.date>to)continue;
    for(const e of Object.values(b.entries)){
      if(e.n!==d.n||e.published||(e.kind==='third'&&!(e.title||'').trim()))continue;
      const s=skEntryState(b,e);if(s.code==='ok'&&!s.pending)continue;
      out.push({b,e,date:d.date,label:s.label});
    }
  }
  const order=k=>['morning','daylight','third'].indexOf(k);
  return out.sort((x,y)=>x.date.localeCompare(y.date)||order(x.e.kind)-order(y.e.kind));
}
function skTodayPanel(){
  const items=skDueItems(),today=skLocalToday(),tomorrow=skAdd(today,1);
  if(!items.length)return panel('今天與明天',tip('今天、明天和前七天的篇章都完成了，或還沒排進任何一批。'));
  const cut=t=>{const a=[...(t||'').split('\n')[0]];return a.length>36?a.slice(0,36).join('')+'…':a.join('')};
  const line=x=>row(skMD(x.date)+' · '+skTierName(x.e.kind)+(x.e.kind==='daylight'&&x.e.method?'・'+x.e.method:''),x.label+' · '+cut(x.e.kind==='third'?x.e.title:x.e.prompt||'待出題')+' · '+x.b.name,
    x.e.kind==='third'?'pen':x.e.kind==='morning'?'sun':'image','go',['sanko/'+x.b.id+'/e/'+x.e.id]);
  const group=(label,list)=>list.length?'<h3>'+label+'（'+list.length+'）</h3>'+list.map(line).join(''):'';
  const late=items.filter(x=>x.date<today);
  return panel('今天與明天',tip('今天、明天要發的篇，以及前七天還沒完成的篇。交出後要在發布稿標記「已安排」或「已發表」才算完成。')+
    group('今天 '+skMD(today),items.filter(x=>x.date===today))+group('明天 '+skMD(tomorrow),items.filter(x=>x.date===tomorrow))+
    (late.length?more('前幾天還沒完成（'+late.length+'）',late.map(line).join('')):''));
}

/* ---------- 發布狀態：發布作品裡的日期、連結與交流回看接回日上三更 ---------- */
/* 把每篇的發布狀態摘要寫進這一批（存 Notion），首頁提醒與「發布回看」素材才讀得到 */
function skSyncReleases(){
  if(!sankoStore.loaded)return false;let changed=false;
  for(const b of sankoStore.batches)for(const e of Object.values(b.entries)){
    if(!e.handedWork)continue;const r=skReleaseOf(e);
    if(JSON.stringify(r)!==JSON.stringify(e.release||null)){e.release=r;changed=true}
  }
  if(changed)skPersist();return changed;
}
let skReleaseTimer=0;
function skQueueReleaseSync(){clearTimeout(skReleaseTimer);skReleaseTimer=setTimeout(()=>{if(sankoStore.loaded)skSyncReleases();else if(typeof skStartLoad==='function')skStartLoad()},600)}
/* 發布稿的操作或欄位修改後同步；日上三更還沒讀進來時先讀，讀完會自動同步 */
for(const k of ['saveRelease','scheduled','published']){const orig=handlers[k];if(orig)handlers[k]=(...a)=>{const r=orig(...a);skQueueReleaseSync();return r}}
document.addEventListener('change',ev=>{if(ev.target?.dataset?.r)skQueueReleaseSync()});

function skReleasePanel(b,e){
  const legacy=e.feedback?.note?'<p class="statusline">先前記下的回看：'+esc(e.feedback.note)+'</p>':'';
  if(!e.handedWork)return legacy?panel('發布回看',legacy):'';
  const list=(state.pubs||[]).filter(r=>r.work===e.handedWork);
  return panel('發布與回看',tip('實際發布的日期、連結和交流回看都記在發布稿裡。標記「已安排」或「已發表」後，這一篇就算完成；交流回看會成為下一批找主軸時的「發布回看」素材。')+
    (list.length?list.map(r=>row(r.channel+'｜'+r.status,[r.status==='已發表'&&r.released?'發布於 '+skMD(r.released):r.schedule?'安排在 '+skMD(r.schedule):'還沒安排日期',r.response?.trim()?'已記交流回看':'還沒記交流回看'].join(' · '),'send','go',['release/'+r.id])).join(''):
      '<p>還沒選擇發布的平台。</p><div class="actions">'+btn('到發布作品選擇平台','go',['publish'],'light')+'</div>')+legacy);
}

