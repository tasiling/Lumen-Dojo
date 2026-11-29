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
  skApi('GET',null,'?photos='+encodeURIComponent(b.id)).then(v=>{st.list=v.photos||[];st.loaded=true;if(b.photos!==st.list.length){b.photos=st.list.length;skPersist()}})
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
    '<div class="actions">'+(mine?btn('結束收牌','sankoPhotoMode',[''],'light'):btn('讓 LINE 收進這一批（30 分鐘）','sankoPhotoMode',[b.id],'light'))+btn('重新整理照片','sankoPhotosReload',[],'link')+'</div>');
}

Object.assign(handlers,{
  sankoSourcesReload:()=>{skLoadSources(true);render()},
  sankoPhotosReload:()=>{const b=skCur();skLoadPhotos(b);render()},
  sankoPhotoMode:async id=>{const b=skCur();
    try{const v=await skApi('POST',{action:'photo-mode',batchId:id||null,label:id?skTitle(b):''});skSync.photoMode=v.photoMode;render();
      toast(id?'已設定：在 LINE 輸入「日上三更收牌」後傳照片，會存進這一批':'已結束收牌')}
    catch(e){toast('沒有完成：'+e.message)}},
});
