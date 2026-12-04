'use strict';

/* ---------- 路由：sanko／sanko/批次/步驟／sanko/批次/e/篇／sanko/批次/reader/日 ---------- */
let skLoading=null,skLoadError='';
function skStartLoad(){if(skLoading)return;skLoading=skLoadServer().catch(e=>{skLoadError=e.message||'讀取失敗'}).finally(()=>{skLoading=null;render()})}
function sankoPage(args){
  if(sankoStore.loaded)skSyncReleases();
  if(!sankoStore.loaded){if(!skLoadError)skStartLoad();return page('日上三更',skLoadError?'沒有讀到 Notion 的資料：'+skLoadError:'正在從 Notion 讀取日上三更…',skLoadError?btn('再試一次','sankoReload',[],'primary'):'','liao','聊解室')}
  const [id,view,key]=args;
  if(!id)return sankoHome();
  if(id==='templates')return skTemplatesPage();
  const b=skFind(id);
  if(!b)return page('找不到這一批','可能已經刪除。',btn('回日上三更','go',['sanko'],'primary'),'sanko','日上三更');
  if(view==='e'){const e=b.entries[key];if(!e)return page('找不到這一篇','',btn('回週表','go',['sanko/'+b.id],'primary'),'sanko/'+b.id,'週表');return e.kind==='third'?skThirdPage(b,e):skEntryPage(b,e)}
  const views={theme:skTheme,plan:skPlan,draw:skDraw,read:skRead,review:skReview,publish:skPublish,reader:skReader,dates:skDates};
  const body=(views[view]||skWeek)(b,key);
  return page(skTitle(b),'主軸：'+(b.theme||'尚未定'),skStageBar(b,view)+skSubnav(b,view)+body,'sanko','日上三更');
}
function skStageBar(b,view){
  const cur=skStepOf(b),idx=SK_STEPS.findIndex(s=>s[0]===cur);
  const es=Object.values(b.entries).filter(e=>e.kind!=='third'),count=c=>es.filter(e=>skEntryState(b,e).code===c).length;
  const note={theme:b.theme?'已定':'這批想聊什麼',plan:count('plan')?count('plan')+' 篇待出題':'題目已排',draw:b.photos+' 張照片'+(b.drawConfirmed?' · 已確認':''),read:count('read')?count('read')+' 篇待解析':'解析已存',review:count('review')?count('review')+' 篇審稿中':'—',publish:es.filter(e=>e.handedWork).length+' 篇已交出'};
  return '<nav class="stage-bar sanko-stages" aria-label="日上三更步驟">'+SK_STEPS.map(([k,label],i)=>{
    const st=view===k?'now':i<idx?'done':i===idx?'now':'wait';
    return '<button type="button" class="stage is-'+st+'"'+act('go','sanko/'+b.id+'/'+k)+(view===k?' aria-current="step"':'')+'><b>'+esc(label)+'</b><small>'+esc(note[k])+'</small></button>';
  }).join('')+'</nav>';
}
function skSubnav(b,view){
  const cur=skStepOf(b),label=SK_STEPS.find(s=>s[0]===cur)[1];
  return '<div class="actions sanko-subnav">'+choiceButton('週表','go',['sanko/'+b.id],!view)+choiceButton('讀者預覽','go',['sanko/'+b.id+'/reader'],view==='reader')+choiceButton('日期與刪除','go',['sanko/'+b.id+'/dates'],view==='dates')+(!view?btn('繼續：'+label+' ›','go',['sanko/'+b.id+'/'+cur],'link'):'')+'</div><p class="statusline" id="skSaveState">'+(skPending()?'保存中…':'已存進 Notion')+'</p>';
}
function sankoHome(){
  const rows=sankoStore.batches.map(b=>row(skTitle(b),(b.theme?'主軸 · '+b.theme:'尚未定主軸')+' · 目前在「'+SK_STEPS.find(s=>s[0]===skStepOf(b))[1]+'」 · '+SK_TIERS.filter(([t])=>skTierOn(b,t)).map(x=>x[1]).join('／')+(skTierOn(b,'morning')?' · 晨光 '+b.config.morningCount+' 選':''),'sun','go',['sanko/'+b.id])).join('');
  const f=sankoStore.form||(sankoStore.form={start:skAdd(new Date(Date.now()+864e5).toISOString().slice(0,10),0),days:7,tiers:{morning:true,daylight:true,third:false},morningCount:3,methods:SK_DAYLIGHT_IDS.filter(x=>x!=='qianshi'),avoidRepeat:true});
  return page('日上三更','先定主軸，再一次出題、抽牌、解析，最後逐格用自己的話審稿。',
    skTodayPanel()+panel('批次',rows)+panel('產圖',row('版型說明','GPT 產圖時依照的各方法版型，可以自己修改','image','go',['sanko/templates']))+
    panel('建立新的一批',
      '<label class="field">起始日期<input type="date" id="skStart" value="'+esc(f.start)+'"></label>'+
      '<div class="field">天數<div class="chips">'+[3,7,14,21,30].map(n=>choiceButton(n+' 天','sankoForm',['days',n],f.days===n)).join('')+'</div></div>'+
      '<div class="field">這批要做的更別'+SK_TIERS.map(([t,l])=>'<label class="checkline"><input type="checkbox" data-sk="formTier" value="'+t+'"'+(f.tiers[t]?' checked':'')+'>'+l+(t==='third'?'（全零的文章，可訪談起稿）':'')+'</label>').join('')+'</div>'+
      '<div class="field">晨光選項數<div class="chips">'+[3,4].map(n=>choiceButton(n+' 個（'+'ABCD'.slice(0,n).split('').join('、')+'）','sankoForm',['morningCount',n],f.morningCount===n)).join('')+'</div></div>'+
      more('可用的日光方法（'+f.methods.length+' 種）',SK_DAYLIGHT_IDS.map(m=>'<label class="checkline"><input type="checkbox" data-sk="formMethod" value="'+m+'"'+(f.methods.includes(m)?' checked':'')+'>'+esc(SANKO_RULES[m].name)+'（'+esc(SANKO_RULES[m].spec)+'）</label>').join('')+
        '<label class="checkline"><input type="checkbox" data-sk="formRepeat"'+(f.avoidRepeat?' checked':'')+'>日光方法連續兩天不重複</label>')+
      tip('每天 '+(['morning','daylight','third'].filter(t=>f.tiers[t]).length)+' 篇，共 '+(f.days*['morning','daylight','third'].filter(t=>f.tiers[t]).length)+' 篇。這批的設定只影響這一批。')+
      '<div class="actions">'+btn('建立這一批','sankoCreate',[],'primary')+'</div>')+
    (sankoStore.trash.length?'<section class="panel">'+more('已刪除的批次（'+sankoStore.trash.length+'）',sankoStore.trash.map((t,i)=>'<div class="sanko-suggest"><div class="txt"><small>'+esc(t.batch.theme?'主軸 · '+t.batch.theme:'尚未定主軸')+'</small><b>'+esc(skTitle(t.batch))+'</b></div>'+btn('復原','sankoRestoreBatch',[i],'tiny light')+'</div>').join(''))+'</section>':'')+
    '<p class="statusline" id="skSaveState">'+(skPending()?'保存中…':'已存進 Notion')+'</p>',
    'liao','聊解室');
}

/* ---------- 週表 ---------- */
function skWeek(b){
  const days='<div class="production-list">'+b.days.map((d,i)=>{
    const rows=SK_TIERS.filter(([t])=>skTierOn(b,t)).map(([t,l])=>{
      const e=skEntry(b,d.n,t),s=skEntryState(b,e);
      const main=t==='third'?(e.title||'尚未定題'):(e.prompt||'待出題');
      const meta=t==='morning'?e.options.length+' 張選圖':t==='daylight'?(e.method||'未選方法')+(e.scale?' · '+e.scale.items.length+' 題量表':' · '+e.options.length+' 個選項'):(e.workId&&findW(e.workId)?'正文：'+nameW(findW(e.workId)):'尚未連正文');
      return '<button type="button" class="row sanko-entry-row"'+act('go','sanko/'+b.id+'/e/'+e.id)+'><span class="sig">'+icon(t==='third'?'pen':t==='morning'?'sun':'image')+'</span><span class="txt"><small>'+l+' · '+esc(meta)+'</small><b>'+esc(main)+'</b><small class="sanko-state is-'+(s.code==='ok'?'ok':'wait')+'">'+esc(s.label)+'</small></span><span class="go" aria-hidden="true">›</span></button>';
    }).join('');
    return skGapHtml(b,d,i)+'<div class="production-unit sanko-day"><div class="production-meta"><b>第 '+d.n+' 天 · '+skMD(skDate(b,d.n))+'</b>'+(d.angle?'<span>'+esc(d.angle)+'</span>':'')+'</div>'+rows+'</div>';
  }).join('')+'</div>';
  return panel(b.days.length+' 天配置',tip('點任何一篇，打開的就是同一份稿；只改那一篇，其他篇不會動。要延後、對調或刪除，到「日期與刪除」。')+days);
}

/* ---------- 單篇（晨光／日光）：題目、牌、逐格審稿 ---------- */
let skDraft=null;
function skDraftOf(e){if(!skDraft||skDraft.id!==e.id)skDraft={id:e.id,prompt:e.prompt,options:skClone(e.options),scale:e.scale?skClone(e.scale):null};return skDraft}
function skDraftDirty(e){return !!(skDraft&&skDraft.id===e.id&&JSON.stringify([skDraft.prompt,skDraft.options,skDraft.scale])!==JSON.stringify([e.prompt,e.options,e.scale]))}
function skTierSwitch(b,e){return '<div class="actions">'+SK_TIERS.filter(([t])=>skTierOn(b,t)).map(([t,l])=>{const o=skEntry(b,e.n,t);return choiceButton(l,'go',['sanko/'+b.id+'/e/'+o.id],o.id===e.id)}).join('')+'</div>'}
function skEntryPage(b,e){
  const d=b.days.find(x=>x.n===e.n),x=skDraftOf(e),s=skEntryState(b,e),rule=SANKO_RULES[e.methodId];
  const head='<p class="statusline">第 '+e.n+' 天 · '+skMD(skDate(b,e.n))+(d.angle?' · 切角：'+esc(d.angle):'')+' · '+esc(s.label)+'</p>'+skTierSwitch(b,e);
  let q=panel('題目','<label class="field">'+skTierName(e.kind)+'題目<textarea data-skd="prompt">'+esc(x.prompt)+'</textarea></label>'+
    (rule?'<p class="statusline">方法：'+esc(e.method||rule.name)+'（'+esc(rule.spec)+'）</p>':'<p class="alert">還沒選方法，請回「出題」。</p>')+
    (x.scale?'<ol class="sanko-scale-items">'+x.scale.items.map((it,i)=>'<li><input data-skd="scaleItem" data-i="'+i+'" value="'+esc(it)+'"></li>').join('')+'</ol>':
      x.options.map((o,i)=>'<label class="field">'+(e.kind==='morning'?'選圖 '+o.key+'（意象或照片位置）':'選項 '+o.key)+'<input data-skd="opt" data-i="'+i+'" value="'+esc(e.kind==='morning'?(o.text||o.imageRef):o.text)+'"></label>').join(''))+
    '<div class="actions">'+btn('只保存這一篇的題目','sankoSaveEntry',[],'primary')+btn('放棄修改','sankoDiscard',[],'link')+'<span class="statusline" id="skDirty">'+(skDraftDirty(e)?'有未保存的修改':'已保存')+'</span></div>');
  const keys=skSlotKeys(e),labels=skSegLabels(e);
  const slots=keys.map(k=>{
    const sl=e.slots[k],o=e.options.find(y=>y.key===k),band=e.scale?.bands.find(y=>y.label===k);
    const done=sl.segs.length&&sl.segs.every(z=>z.ok&&z.mine.trim());
    return '<div class="production-unit'+(done?' is-made':'')+'" id="slot-'+esc(k)+'"><div class="production-meta"><b>'+esc(e.scale?k+'（'+band.minInclusive+'–'+band.maxInclusive+' 分）':(e.kind==='morning'?'選圖 ':'選項 ')+k)+'</b>'+
      (sl.card?'<span class="is-ok">'+esc(sl.card)+(sl.orient?'（'+esc(sl.orient)+'）':'')+'</span>':'<span class="is-wait">還沒抽</span>')+
      (done?'<span class="is-ok">審完</span>':sl.segs.some(z=>z.ai)?'<span class="is-wait">審稿中</span>':'')+'</div>'+
      (o&&o.text&&e.kind!=='morning'?'<p>'+esc(o.text)+'</p>':'')+(band?'<p>'+esc(band.text)+'</p>':'')+
      more('牌（辨牌有誤時在這裡修正）','<div class="inline-fields"><label class="field">牌名<select data-sks="card" data-k="'+esc(k)+'">'+(sl.card&&!skValid(b,sl.card)?'<option selected>'+esc(sl.card)+'（不在牌卡表）</option>':'<option value="">未填</option>')+options(SANKO_DECKS[b.deck],sl.card)+'</select></label><label class="field">正逆位<select data-sks="orient" data-k="'+esc(k)+'">'+options(['','正位','逆位'],sl.orient)+'</select></label></div>')+
      (sl.segs.length?sl.segs.map((z,j)=>'<div class="sanko-seg'+(z.ok?' done':'')+'"><div class="production-meta"><b>'+esc(z.label)+'</b><span class="is-'+(z.ok?'ok':'wait')+'">'+(z.ok?'完成':'待寫')+'</span></div>'+
        more('AI 參考','<pre>'+esc(z.ai||'GPT 沒有給這一段')+'</pre>')+
        '<label class="field">用我自己的話<textarea data-sks="mine" data-k="'+esc(k)+'" data-j="'+j+'"'+(e.handedWork?' disabled':'')+'>'+esc(z.mine)+'</textarea></label>'+
        (e.handedWork?'':'<div class="actions">'+btn(z.ok?'再改一次':'這段完成','sankoSeg',[k,j],'light')+'</div>')+'</div>').join(''):'<p class="statusline">還沒有解析，段落會是：'+labels.map(esc).join('／')+'</p>')+
      (e.handedWork?'':'<div class="actions">'+btn('請 GPT 只重寫這一格','sankoSlotAssist',[k],'link')+'</div>')+'</div>';
  }).join('');
  const assist=skDraft.assist?skAssistPanel(b,e):'';
  const allDone=keys.length&&keys.every(k=>{const sl=e.slots[k];return sl.segs.length&&sl.segs.every(z=>z.ok&&z.mine.trim())});
  const hand=panel('交出',(e.handedWork?'<p>已交給聊解室「發布作品」。</p><div class="actions">'+btn('前往發布作品','go',['publish'],'light')+'</div>':
      allDone?tip('每一格都用自己的話審完了，可以交給發布作品，也可以先發布到讀者預覽。')+skHandCount(b,e)+'<div class="actions">'+btn('交給發布作品','sankoHand',[e.id],'primary')+'</div>':'<p class="statusline">每一格都審完後才能交出。</p>')+
    '<div class="actions">'+btn(e.published?'用目前的審稿更新讀者預覽':'放進讀者預覽','sankoPublish',[e.id],'light')+(e.published?btn('撤下','sankoUnpublish',[e.id],'link'):'')+btn('看讀者會看到的樣子','go',['sanko/'+b.id+'/reader/'+e.n],'link')+'</div>');
  return page(skTierName(e.kind)+'｜'+(e.prompt||'待出題'),'',head+q+skPickArtPanel(b,e)+skQuestionArtPanel(b,e)+panel(e.scale?'三個分區的解析與審稿':'每一格的牌、解析與審稿',tip('成稿只用「用我自己的話」；AI 參考不會出現在讀者那邊。')+'<div class="production-list">'+slots+'</div>')+assist+skLotArtPanel(b,e)+hand+skReleasePanel(b,e),'sanko/'+b.id,'週表');
}

/* ---------- 第三更 ---------- */
function skThirdPage(b,e){
  const d=b.days.find(x=>x.n===e.n),w=e.workId&&findW(e.workId),iv=e.interview,q=iv.questions[iv.cursor];
  const head='<p class="statusline">第 '+e.n+' 天 · '+skMD(skDate(b,e.n))+(d.angle?' · 切角：'+esc(d.angle):'')+'</p>'+skTierSwitch(b,e);
  let h=panel('題目與起稿方式','<label class="field">第三更題目<textarea id="skThirdTitle">'+esc(e.title)+'</textarea></label>'+
    (e.titleHistory.length?more('改題紀錄（'+e.titleHistory.length+'）',e.titleHistory.map(t=>'<p>'+esc(new Date(t.at).toLocaleString('zh-TW'))+'　原題：'+esc(t.from)+'</p>').join('')):'')+
    '<label class="field">起稿方式<select id="skThirdStatus">'+Object.entries(SK_THIRD_STATUS).map(([k,v])=>'<option value="'+k+'"'+(e.status===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'+
    tip('改題只改這一篇；同一天的晨光、日光不會跟著變，正文也還是同一份。')+'<div class="actions">'+btn('只保存這一篇','sankoSaveThird',[],'primary')+'</div>');
  h+=panel('正文（織光堂同一份）',w?'<p><b>'+esc(nameW(w))+'</b></p><p class="statusline">作品識別 '+esc(w.id)+(w.project?' · '+esc(w.project):'')+'</p><label class="field">正文<textarea data-skw="body">'+esc(w.body)+'</textarea></label>'+tip('這裡改的是織光堂裡同一份正文；正式版在織光堂保留修訂歷史。')+'<div class="actions">'+btn('改連到其他作品','sankoPickWork',[],'link')+'</div>':
    '<p>還沒連到正文。</p><div class="actions">'+btn('連到既有作品','sankoPickWork',[],'light')+btn('新建一份正文','sankoNewWork',[],'link')+'</div>');
  h+=panel('訪談起稿',(iv.note?tip(iv.note):'')+(iv.questions.length?'<p class="statusline">第 '+Math.min(iv.cursor+1,iv.questions.length)+'／'+iv.questions.length+' 題'+(iv.cursor>=iv.questions.length?' · 已收尾':'')+'</p>':'<p>這一篇還沒有訪談題。</p>')+
    (q?'<div class="production-unit"><div class="production-meta"><b>'+esc(q)+'</b></div><label class="field">我的原話<textarea id="skAnswer"></textarea></label><div class="actions">'+btn('存下原話，下一題','sankoAnswer',[],'primary')+btn('跳過這題','sankoSkip',[],'link')+btn('先收尾','sankoWrap',[],'link')+'</div></div>':'')+
    '<label class="field">加一道訪談題<input id="skNewQ"></label><div class="actions">'+btn('加入','sankoAddQ',[],'light')+'</div>'+
    (iv.turns.length?more('訪談紀錄（'+iv.turns.length+'）',iv.turns.map(t=>'<div class="entry"><small>'+esc(t.who)+' · '+esc(t.kind)+'</small><pre>'+esc(t.text)+'</pre></div>').join('')):'')+
    skPacket('訪談協作包','skInterviewPrompt',skInterviewPrompt(b,e),'複製訪談協作包'));
  h+=panel('交出與預覽',(e.handedWork?'<p>已交給聊解室「發布作品」。</p>':'')+'<div class="actions">'+(w&&!e.handedWork?btn('把正文交給發布作品','sankoHandThird',[e.id],'light'):'')+(w?btn(e.published?'更新讀者預覽':'放進讀者預覽','sankoPublish',[e.id],'light'):'')+(e.published?btn('撤下','sankoUnpublish',[e.id],'link'):'')+'</div>');
  h+=skReleasePanel(b,e);
  return page('第三更｜'+(e.title||'尚未定題'),'',head+h,'sanko/'+b.id,'週表');
}
function skInterviewPrompt(b,e){
  const d=b.days.find(y=>y.n===e.n),m=skEntry(b,e.n,'morning'),dl=skEntry(b,e.n,'daylight'),w=e.workId&&findW(e.workId);
  return ['今天是 '+skMD(skDate(b,e.n))+'，日切角是 '+(d.angle||'（未定）')+'。','晨光／日光：'+(m?.prompt||'—')+'／'+(dl?.prompt||'—')+'（供理解讀者角度）',
    '我指定的文章方向：'+e.title,'已有原話：'+(e.interview.turns.filter(t=>t.who==='全零').map(t=>'「'+t.text+'」').join(' ')||'無'),'已有草稿：'+(w?w.body:'無'),'幕後可備的問題：'+(e.interview.questions.join('；')||'無'),'',
    '請先讀已經有的原話與草稿。實際每次只問一題，依我的回答追問。已經說清楚的事不再問。若內容需要實作後才能知道，記為待補訪。',
    '我說可以收尾時，交回訪談紀錄、骨架或候選稿。保留說話者，標出逐字原話、整理文字、待補項目。不可替我補經歷、感受、成效或立場。保留候選狀態，由我決定採用的版本。'].join('\n');
}

/* ---------- 讀者預覽：只讀發布快照 ---------- */
let skReaderAnswers={};
function skPublicSnapshot(b,e){
  const base={id:e.id,kind:e.kind,n:e.n,date:skDate(b,e.n)};
  if(e.kind==='third'){const w=e.workId&&findW(e.workId);return {...base,title:e.title,body:w?w.body:''}}
  const text=k=>{const sl=e.slots[k];return sl.segs.filter(z=>z.ok&&z.mine.trim()).map(z=>z.mine.trim()).join('\n\n')};
  const card=k=>text(k)?e.slots[k].card+(e.slots[k].orient?'（'+e.slots[k].orient+'）':''):'';
  return {...base,method:e.method,prompt:e.prompt,options:e.options.map(o=>({key:o.key,text:o.text,imageRef:o.imageRef,card:card(o.key),read:text(o.key)})),
    scale:e.scale?{instruction:e.scale.instruction,items:[...e.scale.items],anchorLabels:e.scale.anchorLabels,closing:e.scale.closing,bands:e.scale.bands.map(x=>({...x,card:card(x.label),read:text(x.label)}))}:null};
}
function skBand(scale,total){return scale.bands.find(x=>total>=x.minInclusive&&total<=x.maxInclusive)||null}
function skReader(b,nRaw){
  const pubs=Object.values(b.entries).filter(e=>e.published).map(e=>e.published.data),days=[...new Set(pubs.map(p=>p.n))].sort((a,c)=>a-c),n=Number(nRaw)||days[0];
  const list='<div class="chips">'+days.map(k=>choiceButton(skMD(skDate(b,k)),'go',['sanko/'+b.id+'/reader/'+k],k===n)).join('')+'</div>';
  if(!days.length||!days.includes(n))return panel('讀者預覽',tip('這裡只出現已發布到讀者預覽的篇。未發布的日期、AI 參考、訪談紀錄與作者標記都不會出現。')+list+'<p>'+(days.length?'這一天沒有已發布的篇。':'這一批還沒有發布任何一篇。')+'</p>');
  const order=['morning','daylight','third'];
  return panel('讀者預覽',tip('以下是讀者看到的公開版本，只讀發布當下的快照。')+list)+pubs.filter(p=>p.n===n).sort((a,c)=>order.indexOf(a.kind)-order.indexOf(c.kind)).map(skReaderItem).join('');
}
function skReaderItem(p){
  const label=skTierName(p.kind);
  if(p.kind==='third')return '<section class="panel sanko-reader"><small>'+label+' · '+skMD(p.date)+'</small><h2>'+esc(p.title)+'</h2><div class="sanko-article">'+esc(p.body||'（正文尚未寫入）')+'</div></section>';
  let body='';
  if(p.scale){
    const ans=skReaderAnswers[p.id]||(skReaderAnswers[p.id]={}),done=p.scale.items.every((_,i)=>ans[i]),total=p.scale.items.reduce((s,_,i)=>s+(ans[i]||0),0),band=done?skBand(p.scale,total):null;
    body='<p class="note">'+esc(p.scale.instruction)+'（1＝'+esc(p.scale.anchorLabels['1'])+'，5＝'+esc(p.scale.anchorLabels['5'])+'）</p>'+
      p.scale.items.map((it,i)=>'<fieldset class="sanko-scale"><legend>'+(i+1)+'. '+esc(it)+'</legend><div class="chips">'+[1,2,3,4,5].map(v=>choiceButton(String(v),'sankoScale',[p.id,i,v],ans[i]===v)).join('')+'</div></fieldset>').join('')+
      (done?'<div class="production-unit is-made" id="skScaleResult"><div class="production-meta"><b>'+esc(band.label)+'</b><span>總分 '+total+'</span>'+(band.card?'<span>'+esc(band.card)+'</span>':'')+'</div><p>'+esc(band.text)+'</p>'+(band.read?'<div class="sanko-article">'+esc(band.read)+'</div>':'<p>這一區的解析尚未發布。</p>')+'<small>'+esc(p.scale.closing)+'</small></div>':'<p class="statusline" id="skScaleResult">還有 '+p.scale.items.filter((_,i)=>!ans[i]).length+' 題沒選，選完六題才會顯示結果。</p>');
  }else{
    const pick=skReaderAnswers[p.id];
    body='<div class="'+(p.kind==='morning'?'sanko-pick-grid':'sanko-pick-list')+'" role="group" aria-label="選一個">'+p.options.map(o=>'<button type="button" class="'+(pick===o.key?'selected':'')+'" aria-pressed="'+(pick===o.key)+'"'+act('sankoReaderPick',p.id,o.key)+'>'+(p.kind==='morning'?'<span class="sanko-photo" aria-hidden="true">'+icon('image')+'</span><b>'+esc(o.key)+'</b><small>'+esc(o.text||o.imageRef||'照片 '+o.key)+'</small>':'<b>'+esc(o.key)+'.</b> '+esc(o.text))+'</button>').join('')+'</div>';
    const o=p.options.find(x=>x.key===pick);
    if(o)body+='<div class="production-unit is-made"><div class="production-meta"><b>你選了 '+esc(o.key)+'</b>'+(o.card?'<span>'+esc(o.card)+'</span>':'')+'</div>'+(o.read?'<div class="sanko-article">'+esc(o.read)+'</div>':'<p>這個選項的解析尚未發布。</p>')+'</div>';
  }
  return '<section class="panel sanko-reader"><small>'+label+' · '+skMD(p.date)+(p.kind==='daylight'?' · '+esc(p.method):'')+'</small><h2>'+esc(p.prompt)+'</h2>'+body+'</section>';
}
