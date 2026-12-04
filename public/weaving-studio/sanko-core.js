'use strict';

/* 日上三更｜聊解室
   主幹：定主軸 → 出題 → 抽牌（LINE 收照片、GPT 辨牌、比對牌卡表、寫下得到的訊息）→ 解析 → 分段審稿（成稿只用本人的話）→ 發布。
   每一更是一筆穩定 ID 的 entry，週表、單篇、讀者預覽讀同一筆；解析與審稿以「格」為單位：
   晨光與一般日光是每個選項一格，燭色漸行計是每個分區一格。只改一篇或一格，其他不動。
   協作一律「複製協作包到 GPT、成果貼回、先預覽再採用」，網站不呼叫 AI。不配光站。
   資料存在 Notion（/api/dojo/sanko，一批一筆）；畫面每次修改後稍等一下就整批保存，版本不符時載入最新版本。 */

const SK_TIERS=[['morning','晨光'],['daylight','日光'],['third','第三更']];
const SK_DAYLIGHT_IDS=['shixiang','yinian','zhuse','touse','huanwei','wuqi','qianshi'];
/* 依 05 方法規格：一般日光每個選項的段落與選項數 */
const SK_SPEC_COUNT={shixiang:4,yinian:5,touse:6,huanwei:4,wuqi:5};
const SK_SEG_TAGS={bianli:['空雨','傘'],qianshi:['籤名','對句','解析','金句']};
const skSegTags=m=>SK_SEG_TAGS[m]||['空','雨','傘'];
const SK_THIRD_STATUS={empty:'尚未決定',candidate_not_final:'候選稿',planned_interview_topic:'訪談規劃',talk_now:'現在想談',after_practice:'實作後再談（待補訪）',final:'定稿'};
const SK_INTERVIEW_NOTES={
  '2026-11-25':{note:'可以接著既有草稿談數字與努力。',questions:[]},
  '2026-11-26':{note:'把選題拉回本人經驗；讀者看到的文章可以只留下想分享的取捨，採訪細節由全零決定是否寫入。',questions:['最近一天怎麼決定先做哪件事？','英文與接案時間怎麼影響聊解室的安排？','臨時多出重要事情時怎麼調整？','暫時沒做的事情怎麼處理？']},
  '2026-11-28':{note:'等真的備過一週，再補訪哪件事最花心力、提前準備究竟留出什麼空間。',questions:[],status:'after_practice'}
};
const SK_OPENING_WORK='work-rw-1123';
const SANKO_DECKS=(()=>{
  const ranks=['王牌','二','三','四','五','六','七','八','九','十','侍者','騎士','皇后','國王'];
  const major=['愚者','魔術師','女祭司','皇后','皇帝','教皇','戀人','戰車','力量','隱士','命運之輪','正義','吊人','死神','節制','惡魔','高塔','星星','月亮','太陽','審判','世界'];
  const len=['騎士','幸運草','船','房子','樹','雲','蛇','棺材','花束','鐮刀','鞭子','鳥','孩子','狐狸','熊','星星','鸛','狗','塔','花園','山','十字路口','老鼠','心','戒指','書','信','男人','女人','百合','太陽','月亮','鑰匙','魚','錨','十字架'];
  return {'月亮顯化神諭卡':Array.from({length:48},(_,i)=>'MP-'+String(i+1).padStart(2,'0')),'偉特塔羅':[...major,...['權杖','聖杯','寶劍','錢幣'].flatMap(s=>ranks.map(r=>s+r))],'雷諾曼':len.map((n,i)=>String(i+1).padStart(2,'0')+' '+n)};
})();

let sankoStore={batches:[],trash:[],themePool:[],loaded:false};
const skAddRaw=(iso,k)=>{const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()+k);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const skClone=x=>JSON.parse(JSON.stringify(x));

/* ---------- 存 Notion：一批一筆，帶版本號；設定（候選池）另一筆 ---------- */
const SK_API='/api/dojo/sanko';
const skSync={rev:{},saved:{},settingsRev:0,settingsSaved:'',seeded:false,timer:0,busy:false,again:false,failed:false,photoMode:null};
async function skApi(method,body,query=''){
  const r=await fetch(SK_API+query,{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const v=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(v.error||'沒有完成，請稍後再試。');e.status=r.status;e.current=v.current;throw e}
  return v;
}
/* 舊資料補上每一天的日期與已刪除的天 */
function skUpgrade(b){b.trashDays=b.trashDays||[];b.preview=b.preview||{};b.scope=b.scope||{};for(const d of b.days)if(!d.date)d.date=d.plannedDate&&b.kind==='fixture'?d.plannedDate:skAddRaw(b.start,d.n-1);return b}
const skBatchJson=b=>JSON.stringify(b);
const skSettingsJson=()=>JSON.stringify({seeded:skSync.seeded,themePool:sankoStore.themePool||[],templates:sankoStore.templates||{}});
async function skLoadServer(){
  const v=await skApi('GET');
  sankoStore.batches=[];sankoStore.trash=[];
  for(const r of v.batches||[]){const b=skUpgrade(r.data);skSync.rev[b.id]=r.revision;
    if(r.deletedAt){sankoStore.trash.push({batch:b,at:Date.parse(r.deletedAt)||Date.now()});skSync.saved[b.id]='D'+skBatchJson(b)}
    else{sankoStore.batches.push(b);skSync.saved[b.id]=skBatchJson(b)}}
  sankoStore.themePool=v.settings?.themePool||[];sankoStore.templates=v.settings?.templates||{};skSync.settingsRev=v.settings?.revision||0;skSync.seeded=!!v.settings?.seeded;skSync.settingsSaved=skSettingsJson();
  skSync.photoMode=v.photoMode||null;
  /* 第一次使用：建立交接包的回歸週（11/23–11/29 真實題目），之後不再自動建立 */
  if(!skSync.seeded&&!sankoStore.batches.length&&!sankoStore.trash.length){sankoStore.batches.push(skUpgrade(skFromReturnWeek(SANKO_RETURN_WEEK)));skEnsureOpeningWork()}
  skSync.seeded=true;sankoStore.loaded=true;
  if(typeof skSyncReleases==='function')skSyncReleases();
  if(sankoStore.batches.some(b=>skSync.saved[b.id]!==skBatchJson(b))||skSettingsJson()!==skSync.settingsSaved)skPersist();
}
/* 每次修改都呼叫：稍等一下再把有變動的批次存進 Notion */
function skPersist(){if(!sankoStore.loaded)return;clearTimeout(skSync.timer);skSync.timer=setTimeout(skFlush,skSync.failed?8000:1200);skStatus()}
function skDirty(){
  const out=[];
  for(const b of sankoStore.batches)if(skSync.saved[b.id]!==skBatchJson(b))out.push({b,deletedAt:null,key:skBatchJson(b)});
  for(const t of sankoStore.trash)if(skSync.saved[t.batch.id]!=='D'+skBatchJson(t.batch))out.push({b:t.batch,deletedAt:new Date(t.at).toISOString(),key:'D'+skBatchJson(t.batch)});
  return out;
}
async function skFlush(){
  if(skSync.busy){skSync.again=true;return}
  skSync.busy=true;skSync.again=false;let conflict=false;
  try{
    for(const {b,deletedAt,key} of skDirty()){
      try{const r=await skApi('PUT',{kind:'batch',id:b.id,revision:skSync.rev[b.id]||0,data:b,deletedAt});skSync.rev[b.id]=r.batch.revision;skSync.saved[b.id]=key}
      catch(e){if(e.status===413){if(skSync.tooBig!==key){skSync.tooBig=key;toast(e.message)}continue}
        if(e.status!==409||!e.current)throw e;
        /* 別的視窗改過：載入最新的那一版，取代這裡尚未保存的修改 */
        const cur=e.current,nb=skUpgrade(cur.data);skSync.rev[nb.id]=cur.revision;
        sankoStore.batches=sankoStore.batches.filter(x=>x.id!==nb.id);sankoStore.trash=sankoStore.trash.filter(x=>x.batch.id!==nb.id);
        if(cur.deletedAt){sankoStore.trash.unshift({batch:nb,at:Date.parse(cur.deletedAt)||Date.now()});skSync.saved[nb.id]='D'+skBatchJson(nb)}else{sankoStore.batches.push(nb);skSync.saved[nb.id]=skBatchJson(nb)}
        conflict=true;toast(e.message)}
    }
    if(skSettingsJson()!==skSync.settingsSaved){const key=skSettingsJson();
      try{const r=await skApi('PUT',{kind:'settings',revision:skSync.settingsRev,settings:JSON.parse(key)});skSync.settingsRev=r.settings.revision;skSync.settingsSaved=key}
      catch(e){if(e.status!==409||!e.current)throw e;const cur=e.current;skSync.settingsRev=cur.revision;
        const mine=sankoStore.themePool||[],seen=new Set((cur.themePool||[]).map(p=>p.theme));
        sankoStore.themePool=[...(cur.themePool||[]),...mine.filter(p=>!seen.has(p.theme))];sankoStore.templates={...(cur.templates||{}),...(sankoStore.templates||{})};skSync.again=true}}
    skSync.failed=false;
  }catch(e){if(!skSync.failed)toast('沒有存進 Notion：'+e.message+'。稍後會自動再試。');skSync.failed=true;skSync.again=true}
  finally{skSync.busy=false}
  if(conflict)render();
  if(skSync.again)skPersist();else skStatus();
}
const skPending=()=>sankoStore.loaded&&(skSync.busy||skDirty().some(x=>x.key!==skSync.tooBig)||skSettingsJson()!==skSync.settingsSaved);
function skStatus(){const el=document.getElementById('skSaveState');if(el)el.textContent=skPending()?(skSync.failed?'尚未存進 Notion，稍後再試':'保存中…'):'已存進 Notion'}
window.addEventListener('beforeunload',e=>{if(skPending()){e.preventDefault();e.returnValue=''}});

/* ---------- 一格 ---------- */
const skBlankSlot=()=>({card:'',orient:'',segs:[],handed:false});
function skSlotKeys(e){return e.scale?e.scale.bands.map(b=>b.label):e.options.map(o=>o.key)}
function skSegLabels(e){const r=SANKO_RULES[e.methodId]||SANKO_RULES.bianli,tags=skSegTags(e.methodId);return tags.map((t,i)=>t+'・'+(r.segs[i]||''))}
function skEnsureSlots(e){
  if(e.kind==='third')return;
  e.slots=e.slots||{};
  for(const k of skSlotKeys(e))e.slots[k]=e.slots[k]||skBlankSlot();
  for(const k of Object.keys(e.slots))if(!skSlotKeys(e).includes(k))delete e.slots[k];
}

/* ---------- 交接包 04 → 歷史批次（讀取轉接，不當正式備份匯入） ---------- */
function skFromReturnWeek(fx){
  const id='rw1123',b={id,kind:'fixture',name:'回歸週',theme:fx.editorialWindow.theme,themeFrom:'11/3 討論',themeWhy:'把心力放回作品，先試七天、每天三則，保留工作和學英文的時間。',
    plannedStart:fx.editorialWindow.startDate,start:fx.editorialWindow.startDate,deck:'月亮顯化神諭卡',photos:0,
    config:{tiers:{morning:true,daylight:true,third:true},morningCount:4,methods:SK_DAYLIGHT_IDS.filter(x=>x!=='qianshi'),avoidRepeat:true},
    sources:fx.sources,days:[],entries:{},drawConfirmed:false,replies:{},preview:{},scope:{}};
  fx.days.forEach((d,i)=>{
    const n=i+1;b.days.push({n,plannedDate:d.plannedDate,date:d.plannedDate,angle:d.angle?.text||''});
    const opt=o=>({key:o.key,text:o.text||'',imageRef:o.imageRef||''});
    const m={id:id+'-d'+n+'-m',kind:'morning',n,methodId:'bianli',method:d.morning.method,prompt:d.morning.prompt,options:d.morning.options.map(opt),msg:'',sourceId:'morning',published:null,handedWork:''};
    const dl=d.daylight,dd={id:id+'-d'+n+'-d',kind:'daylight',n,methodId:dl.methodId,method:dl.method,prompt:dl.prompt,options:(dl.options||[]).map(opt),scale:dl.scale?skClone(dl.scale):null,msg:'',sourceId:'daylight',published:null,handedWork:''};
    skEnsureSlots(m);skEnsureSlots(dd);b.entries[m.id]=m;b.entries[dd.id]=dd;
    const plan=SK_INTERVIEW_NOTES[d.plannedDate]||{note:'',questions:[]};
    b.entries[id+'-d'+n+'-t']={id:id+'-d'+n+'-t',kind:'third',n,title:d.third.title,titleHistory:[],status:plan.status||d.third.status,workId:d.plannedDate==='2026-11-23'?SK_OPENING_WORK:'',
      interview:{note:plan.note,questions:[...plan.questions],cursor:0,turns:[]},published:null,handedWork:''};
  });
  return b;
}
function skEnsureOpeningWork(){
  if(typeof state==='undefined'||!state||findW(SK_OPENING_WORK))return;
  const w=work('text',SK_OPENING_WORK);w.mode='文章';w.title='全零回歸：這次，我想把心力放在作品上';
  w.body='這次回來，我想先嘗試用「創作」的心態經營聊解室。';w.project='日上三更｜回歸週（11/8 訪談後的候選稿節錄）';
  state.works.unshift(w);save();
}
/* ---------- 共用 ---------- */
const skFind=id=>sankoStore.batches.find(b=>b.id===id);
const skMD=iso=>{const d=new Date(iso+'T00:00:00');return (d.getMonth()+1)+'/'+d.getDate()};
const skAdd=skAddRaw;
const skDate=(b,n)=>{const d=b.days.find(x=>x.n===n);return d&&d.date||skAdd(b.start,n-1)};
const skFirst=b=>b.days.length?b.days[0].date:b.start,skLast=b=>b.days.length?b.days[b.days.length-1].date:b.start;
const skEntry=(b,n,t)=>b.entries[b.id+'-d'+n+'-'+t[0]];
const skTierOn=(b,t)=>!!b.config.tiers[t];
const skTitle=b=>b.name+' · '+skMD(skFirst(b))+'–'+skMD(skLast(b));
const skTierName=t=>({morning:'晨光',daylight:'日光',third:'第三更'}[t]);
const skReaderEntries=b=>Object.values(b.entries).filter(e=>e.kind!=='third').sort((a,c)=>a.n-c.n||(a.kind==='morning'?-1:1));
const skPacket=(label,id,value,copyLabel)=>packetControls(label,id,value,copyLabel,'sankoCopy',[id]);
const skSlotName=(e,k)=>(e.kind==='morning'?'晨光':'日光')+(e.scale?' '+k:k);
function skValid(b,n){return (SANKO_DECKS[b.deck]||[]).includes(n)}

/* 每一篇目前到哪一步 */
/* 交給發布作品之後，照發布稿的狀態顯示：已發表或已安排才算完成；只交出、還沒安排的是「待發布」 */
const SK_PUB_RANK={'已發表':3,'已安排':2,'準備中':1};
function skReleaseOf(e){
  if(!e.handedWork)return null;
  const list=(state.pubs||[]).filter(r=>r.work===e.handedWork);
  if(!list.length)return {status:'',date:'',channels:[],links:[],responses:[]};
  const best=list.reduce((a,r)=>(SK_PUB_RANK[r.status]||0)>(SK_PUB_RANK[a.status]||0)?r:a,list[0]);
  return {status:best.status,date:best.status==='已發表'?best.released:best.schedule||'',channels:list.map(r=>r.channel),
    links:list.filter(r=>r.link).map(r=>({channel:r.channel,url:r.link})),responses:list.filter(r=>(r.response||'').trim()).map(r=>({channel:r.channel,text:r.response.trim()}))};
}
function skHandedState(e){
  const r=e.release||skReleaseOf(e);
  if(r&&(r.status==='已發表'||r.status==='已安排'))return {code:'ok',label:r.status+(r.date?' '+skMD(r.date):'')+(r.channels.length?' · '+r.channels.join('、'):'')};
  return {code:'ok',pending:true,label:'已交出 · 待發布'+(r&&r.channels.length?'（'+r.channels.join('、')+' 準備中）':'')};
}
function skEntryState(b,e){
  if(e.kind==='third'){const w=e.workId&&findW(e.workId);if(e.handedWork)return skHandedState(e);return {code:e.status==='final'?'ok':'wait',label:(SK_THIRD_STATUS[e.status]||e.status)+(w?' · 已連正文':'')}}
  const keys=skSlotKeys(e);
  if(!e.prompt.trim()||(!e.scale&&!keys.length))return {code:'plan',label:'待出題'};
  const cards=keys.filter(k=>e.slots[k].card).length;
  if(cards<keys.length)return {code:'draw',label:'待抽牌 '+cards+'／'+keys.length};
  const ai=keys.filter(k=>e.slots[k].segs.some(s=>s.ai)).length;
  if(ai<keys.length)return {code:'read',label:'待解析 '+ai+'／'+keys.length};
  const done=keys.filter(k=>e.slots[k].segs.length&&e.slots[k].segs.every(s=>s.ok&&s.mine.trim())).length;
  if(e.handedWork)return skHandedState(e);
  return {code:'review',label:'審稿 '+done+'／'+keys.length+' 格'};
}
const SK_STEPS=[['theme','主軸'],['plan','出題'],['draw','抽牌'],['read','解析'],['review','審稿'],['publish','發布']];
function skStepOf(b){
  if(!b.theme)return'theme';
  const es=Object.values(b.entries).filter(e=>e.kind!=='third'),codes=es.map(e=>skEntryState(b,e).code);
  if(codes.includes('plan'))return'plan';
  if(codes.includes('draw')||!b.drawConfirmed)return'draw';
  if(codes.includes('read'))return'read';
  if(codes.includes('review'))return'review';
  return'publish';
}
