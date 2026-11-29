'use strict';

/* ---------- 範圍：整批或某一天（只重做一天） ---------- */
const skScope=(b,step)=>(b.scope||{})[step]||'all';
const skScopeDays=(b,step)=>{const s=skScope(b,step);return s==='all'?b.days:b.days.filter(d=>String(d.n)===String(s))};
function skScopePick(b,step,label){return '<label class="field">'+esc(label)+'<select data-skb="scope" data-step="'+step+'"><option value="all"'+(skScope(b,step)==='all'?' selected':'')+'>整批</option>'+b.days.map(d=>'<option value="'+d.n+'"'+(String(skScope(b,step))===String(d.n)?' selected':'')+'>只有第 '+d.n+' 天（'+skMD(skDate(b,d.n))+'）</option>').join('')+'</select></label>'}
const skDayEntries=(b,d)=>['morning','daylight'].filter(t=>skTierOn(b,t)).map(t=>skEntry(b,d.n,t));

/* ---------- 主軸：一個入口＋自動媒合素材＋同一個 GPT 對話定主軸與七天切角 ---------- */
const skPastThemes=b=>sankoStore.batches.filter(x=>x!==b&&x.theme).map(x=>skTitle(x)+'｜'+x.theme);
const skTierText=b=>SK_TIERS.filter(([t])=>skTierOn(b,t)).map(x=>x[1]).join('、');
/* 加入時把素材原文存進這一批，之後素材改了或暫時讀不到，這批的指令仍帶當時的原文 */
const skSrc=id=>SANKO_SOURCES.find(s=>s.id===id)||skCur()?.sourceSnap?.[id];
const skRange=b=>skMD(skFirst(b))+'–'+skMD(skLast(b));
function skSuggestHtml(b){
  const gpt=(b.gptSuggest||[]).filter(x=>!b.sources.includes(x.id)&&skSrc(x.id));
  if(!b.talk.trim()&&!gpt.length)return '<p class="statusline">寫下想談的事，這裡會自動列出相關素材。</p>';
  const auto=skMatch(b.talk,[...b.sources,...gpt.map(x=>x.id)]).slice(0,5);
  const item=(s,meta,tag)=>'<div class="sanko-suggest"><div class="txt"><small>'+esc(s.group)+' · '+esc(skMD(s.date))+tag+'</small><b>'+esc(s.title)+'</b>'+meta+'</div>'+btn('加入','sankoAddSrc',[s.id],'tiny light')+'</div>';
  return (gpt.map(x=>item(skSrc(x.id),'<small>'+esc(x.why)+'</small>','<span class="badge">GPT 建議</span>')).join('')+
    auto.map(m=>item(m.s,m.words.length?'<small>共同字詞：'+m.words.map(esc).join('、')+'</small>':'','')).join(''))||'<p class="statusline">字詞比對沒有找到相關素材，可以換個說法，或請 GPT 補找意思相近的。</p>';
}
function skSelectedHtml(b){
  if(!b.sources.length)return '<p class="statusline">還沒加入素材。素材可以不加，只用你想談的事也行。</p>';
  return b.sources.map(id=>{const s=skSrc(id);if(!s)return '<div class="sanko-picked"><div class="txt"><b>'+esc(id)+'</b><small>目前讀不到這則素材的原文。</small></div>'+btn('移除','sankoRemoveSrc',[id],'tiny link')+'</div>';return s?'<div class="sanko-picked"><div class="txt"><small>'+esc(s.group)+' · '+esc(skMD(s.date))+'</small><b>'+esc(s.title)+'</b>'+more('原文','<pre>'+esc(s.text)+'</pre>')+'</div>'+btn('移除','sankoRemoveSrc',[id],'tiny link')+'</div>':''}).join('');
}
function skFindPrompt(b){
  return ['我是全零，正在準備日上三更 '+skRange(b)+'。下面是我這批想談的事，以及我道場裡的素材清單。',
    '請從清單裡找出和我想談的事意思相關的素材，包括用詞不同但在講同一件事的。只能從清單裡挑，最多 6 則，不要自己編。','',
    '我想談的事：'+(b.talk.trim()||'（還沒寫）'),'','素材清單：',
    ...SANKO_SOURCES.map(s=>'['+s.id+'] '+s.group+'｜'+s.title+'｜'+s.text.replace(/\s+/g,' ').slice(0,80)),'',
    '請依照下列格式回覆，每行一則：','素材編號｜為什麼相關（一句話）'].join('\n');
}
function skThemePrompt(b){
  const past=skPastThemes(b);
  return ['我是全零。接下來做日上三更 '+skRange(b)+' 共 '+b.days.length+' 天的'+skTierText(b)+'。我想先和你定這一批的主軸，再排出每天的切角。','',
    '我想談的事（我的原話）：',b.talk.trim()||'（這次沒有寫，請只從素材找）','',
    '素材：',...(b.sources.length?b.sources.flatMap(id=>{const s=skSrc(id);return s?['【素材 '+id+'｜'+s.group+'】'+s.title,s.text,'']:['【素材 '+id+'】（目前讀不到原文）','']}):['（這次沒有帶素材）','']),
    '最近用過的主軸，請避開：'+(past.length?past.join('；'):'無'),'',
    '第一步：只從我的原話和素材，提出 2～3 個候選主軸。主軸可以是想和讀者一起探索的問題，也可以是一個方向，但不要寫成答案、結論，也不要替我表態。每個候選標明出自我的原話或哪則素材，並逐字引用。這一步不配光站，也不為了帶出服務設計。素材只有標題或依據不夠時，說明需要我補什麼，不要自己編。',
    '提出候選後先停下來，等我選定或改寫。','',
    '第二步：我選定後，排出 '+b.days.length+' 天的切角。每天要有不同的經驗、選擇或情境，讓晨光的直覺題和日光的深入題都能成立。若有兩天只是同義改寫，或某天缺素材，直接指出。先不要出題、配牌或寫解析。','',
    '第二步完成後，依下面格式整理一次，我會貼回網站：','=== 主軸 ===','（我選定或改寫後的版本）','=== 沒選的候選 ===','（每行一個）',
    '=== 第'+(b.days[0]?.n||1)+'天 ===','切角：','讀者可代入的情境：','依據：（素材編號或我的原話）','（依序排完：'+b.days.map(d=>'第'+d.n+'天').join('、')+'）','=== 提醒 ===','（相似的天、缺的素材；沒有就寫「無」）'].join('\n');
}
function skParseThemeReply(b,txt){
  const sec={},re=/===\s*([^=\n]+?)\s*===/g;let m,last=null,pos=0;const order=[];
  while((m=re.exec(txt))){if(last)sec[last]=txt.slice(pos,m.index).trim();last=m[1].trim();pos=re.lastIndex;order.push(last)}
  if(last)sec[last]=txt.slice(pos).trim();
  const warn=[],days=[];
  const theme=(sec['主軸']||'').split('\n').map(x=>x.trim()).filter(Boolean)[0]||'';
  if(!theme)warn.push('找不到「=== 主軸 ===」，請確認 GPT 有照格式整理。');
  for(const d of b.days){const body=sec['第'+d.n+'天'];if(!body){continue}const get=k=>((body.match(new RegExp(k+'[:：][ \\t]*(.*)'))||[])[1]||'').trim();days.push({n:d.n,angle:get('切角'),situation:get('讀者可代入的情境'),basis:get('依據')})}
  const miss=b.days.filter(d=>!days.some(x=>x.n===d.n)).map(d=>'第'+d.n+'天');if(miss.length)warn.push('回覆少了：'+miss.join('、')+'，這幾天的切角維持原樣。');
  const extra=order.filter(k=>/^第\d+天$/.test(k)&&!b.days.some(d=>'第'+d.n+'天'===k));if(extra.length)warn.push(extra.join('、')+'不在這一批，沒有套用。');
  const pool=(sec['沒選的候選']||'').split('\n').map(x=>x.replace(/^[-・•\d.、\s]+/,'').trim()).filter(x=>x&&x!=='無');
  const note=(sec['提醒']||'').trim();
  return {theme,days,pool,note:note==='無'?'':note,warn};
}
function skAngleRows(b,editable){
  return '<div class="production-list">'+b.days.map(d=>'<div class="production-unit"><div class="production-meta"><b>第 '+d.n+' 天 · '+skMD(skDate(b,d.n))+'</b></div>'+
    (editable?'<label class="field">切角<input data-skangle="angle" data-n="'+d.n+'" value="'+esc(d.angle||'')+'"></label><label class="field">讀者可代入的情境<input data-skangle="situation" data-n="'+d.n+'" value="'+esc(d.situation||'')+'"></label>'+(d.basis?'<small>依據：'+esc(d.basis)+'</small>':''):
      '<p><b>'+esc(d.angle||'（未定）')+'</b></p>'+(d.situation?'<p>'+esc(d.situation)+'</p>':'')+(d.basis?'<small>依據：'+esc(d.basis)+'</small>':''))+'</div>').join('')+'</div>';
}
function skTheme(b){
  if(b.kind==='fixture')return panel('這一批的主軸','<p><b>'+esc(b.theme)+'</b></p><p class="statusline">來源：'+esc(b.themeFrom)+'</p><p>'+esc(b.themeWhy)+'</p>'+tip('回歸週是 11/3 討論定下的歷史批次，主軸與每日切角照當時保留。'))+panel('每日切角',skAngleRows(b,true)+'<div class="actions">'+btn('保存切角','sankoSaveAngles',[],'light')+'</div>');
  let h=panel('這批想談什麼',tip('用你的原話寫下最近想和讀者聊的事，一兩句就好。下面會依這段話自動找出相關素材。')+'<label class="field">我想談的事<textarea id="skTalk" data-skb="talk">'+esc(b.talk||'')+'</textarea></label>');
  h+=panel('相關素材',skSourcesNote()+'<h3>已加入（'+b.sources.length+'）</h3>'+skSelectedHtml(b)+'<h3>建議加入</h3><div id="skSuggest">'+skSuggestHtml(b)+'</div>'+
    more('瀏覽全部素材（'+SANKO_SOURCES.length+'）',['本月能量流','織光杼','野採淬鍊','洞察卡','道藏長期問題','野採採集','發布回看'].map(g=>{const items=SANKO_SOURCES.filter(s=>s.group===g);return '<h3>'+esc(g)+'</h3>'+(items.length?items.map(s=>'<div class="sanko-suggest"><div class="txt"><small>'+esc(skMD(s.date))+'</small><b>'+esc(s.title)+'</b></div>'+(b.sources.includes(s.id)?btn('移除','sankoRemoveSrc',[s.id],'tiny link'):btn('加入','sankoAddSrc',[s.id],'tiny light'))+'</div>').join(''):'<p>'+esc(SANKO_EMPTY_GROUPS[g]||'沒有素材。')+'</p>')}).join(''))+
    more('請 GPT 補找意思相近的素材',tip('字詞比對只找得到用詞相同的。用詞不同但在講同一件事的，可以請 GPT 從素材清單裡補找。')+skPacket('補找包','skFindPrompt',skFindPrompt(b),'複製補找包')+
      field('把 GPT 的回覆貼在這裡','skFindReply','',true)+'<div class="actions">'+btn('列出建議','sankoFindParse',[],'primary')+'</div>'));
  const pv=b.themePreview;
  h+=panel('和 GPT 定主軸與七天切角',tip('在同一個 GPT 對話裡完成：先看候選、選定或改寫，再請它排出每天的切角。最後整理好的那一段貼回這裡。')+
    skPacket('主軸與切角指令','skThemePrompt',skThemePrompt(b),'複製指令')+field('把 GPT 最後整理的那一段貼在這裡','skThemeReply',b.themeReply||'',true)+
    '<div class="actions">'+btn('預覽','sankoThemePreview',[],'primary')+'</div>');
  if(pv)h+=panel('預覽（還沒寫入）',pv.warn.map(w=>'<p class="alert">'+esc(w)+'</p>').join('')+(pv.theme?'<p><b>主軸</b>　'+esc(pv.theme)+'</p>':'')+
    (pv.note?'<p class="note">GPT 的提醒：'+esc(pv.note)+'</p>':'')+'<div class="production-list">'+pv.days.map(d=>'<div class="production-unit"><div class="production-meta"><b>第 '+d.n+' 天</b>'+(d.angle?'':'<span class="is-wait">缺切角</span>')+'</div><p><b>'+esc(d.angle)+'</b></p>'+(d.situation?'<p>'+esc(d.situation)+'</p>':'')+(d.basis?'<small>依據：'+esc(d.basis)+'</small>':'')+'</div>').join('')+'</div>'+
    (pv.pool.length?'<p class="statusline">沒選的候選會存進候選池：'+pv.pool.map(esc).join('；')+'</p>':'')+
    '<div class="actions">'+(pv.theme?btn('寫入主軸與切角','sankoThemeApply',[],'primary'):'')+btn('取消預覽','sankoThemeCancel',[],'link')+'</div>');
  if(b.theme)h+=panel('這批的主軸與切角','<label class="field">主軸<textarea id="skThemeText">'+esc(b.theme)+'</textarea></label>'+(b.themeFrom?'<p class="statusline">來源：'+esc(b.themeFrom)+'</p>':'')+skAngleRows(b,true)+'<div class="actions">'+btn('保存修改','sankoSaveAngles',[],'light')+btn('去出題','go',['sanko/'+b.id+'/plan'],'primary')+'</div>');
  const pool=sankoStore.themePool||[];
  h+='<section class="panel">'+more('候選池（'+pool.length+'）',pool.length?pool.map((p,i)=>'<div class="sanko-suggest"><div class="txt"><small>來自 '+esc(p.from)+'</small><b>'+esc(p.theme)+'</b></div>'+btn('當這批的主軸','sankoPoolUse',[i],'tiny light')+'</div>').join(''):'<p>還沒有存下的候選。</p>')+
    more('最近幾批的主軸',skPastThemes(b).map(t=>'<p>'+esc(t)+'</p>').join('')||'<p>還沒有其他批次的主軸。</p>')+
    (b.theme?'':more('已經想好主軸，直接填','<label class="field">主軸<textarea id="skThemeDirect"></textarea></label><div class="actions">'+btn('定為這批的主軸','sankoSetTheme',[],'light')+'</div>'+tip('直接填的話，每天的切角可以之後在這裡補，或讓出題時由 GPT 依主軸拆。')))+'</section>';
  return h;
}

/* ---------- 出題 ---------- */
const skMethodByName=name=>{const n=String(name).replace(/[・‧·]/g,'·').trim();return Object.keys(SANKO_RULES).find(k=>SANKO_RULES[k].name.replace(/[・‧·]/g,'·')===n)};
const skMorningKeys=b=>'ABCD'.slice(0,b.config.morningCount).split('');
function skPlanPrompt(b){
  const days=skScopeDays(b,'plan'),only=skScope(b,'plan')!=='all',keys=skMorningKeys(b),lines=['=== 第'+days[0].n+'天 ==='];
  if(skTierOn(b,'daylight'))lines.push('日光方法：');if(skTierOn(b,'morning'))lines.push('晨光題目：',...keys.map(k=>'晨光選項'+k+'：'));if(skTierOn(b,'daylight'))lines.push('日光題目：');
  const others=only?b.days.filter(d=>!days.includes(d)).map(d=>'第'+d.n+'天｜晨光：'+(skEntry(b,d.n,'morning')?.prompt||'—')+'｜日光（'+(skEntry(b,d.n,'daylight')?.method||'—')+'）：'+(skEntry(b,d.n,'daylight')?.prompt||'—')):[];
  return ['你是全零「日上三更」的出題助手。這次只做'+SK_TIERS.filter(([t])=>t!=='third'&&skTierOn(b,t)).map(x=>x[1]).join('與')+'，先出題，不抽牌、不寫解析'+(skTierOn(b,'third')?'；第三更我另外定題':'，也不安排第三更')+'。','',
    '日期：'+days.map(d=>'第'+d.n+'天（'+skMD(skDate(b,d.n))+'）').join('、'),'這批我想聊的事或素材：'+b.theme,...(days.some(d=>d.angle)?['每日切角（已定，請照著出題）：',...days.map(d=>'第'+d.n+'天｜'+(d.angle||'（未定）')+(d.situation?'｜讀者情境：'+d.situation:''))]:[]),
    ...(only?['','這次只重做上面這一天。其他天已定，供你避免重複：',...others]:[]),'',
    '先從我給的內容找出一條能串起這幾天的主軸，再拆成各自能成立的日題。讀者只看到其中一天，也要能直接參與。出題不配對光站，也不為了帶出服務而設計題目。','',
    '同一天的晨光和日光圍繞同一個問題，但不要換句話問兩遍。題目是給讀者、粉絲和共振夥伴的。可以從我的經驗取材，但只把情境寫具體，不限定讀者一定要有和我一樣的經歷。','',
    ...(skTierOn(b,'morning')?['晨光固定用「直覺便利貼」，每天 '+keys.length+' 個選項（'+keys.join('、')+'）。題目和選項都要短，讓人可以憑第一感覺選，不暗示哪個比較好。']:[]),
    ...(skTierOn(b,'daylight')?['日光每天從'+b.config.methods.map(m=>SANKO_RULES[m].name+'（'+SANKO_RULES[m].spec+'）').join('、')+'中選一個。先看這題適合用哪種方法，'+(b.config.avoidRepeat?'連續兩天不要重複，':'')+'不用每種都輪到。題目要能一眼讀懂；選項或量表題接在「日光題目：」下方，每行以 A. B. 開頭，選項用自然口語並都回答同一個問題。']:[]),'',
    '只輸出 '+days.length+' 段，依下列格式，不新增欄位。','',...lines].join('\n');
}
function skPlanSample(b){
  const keys=skMorningKeys(b);
  return skScopeDays(b,'plan').map(d=>{const mid=b.config.methods[(d.n-1)%b.config.methods.length],m=SANKO_RULES[mid],cnt=mid==='zhuse'?6:(SK_SPEC_COUNT[mid]||4);
    return ['=== 第'+d.n+'天 ===',...(skTierOn(b,'daylight')?['日光方法：'+m.name]:[]),...(skTierOn(b,'morning')?['晨光題目：測試題目｜第'+d.n+'天晨光',...keys.map(k=>'晨光選項'+k+'：測試意象 '+k)]:[]),
      ...(skTierOn(b,'daylight')?['日光題目：測試題目｜第'+d.n+'天'+m.method,...'ABCDEF'.slice(0,cnt).split('').map(k=>k+'. 測試'+(mid==='zhuse'?'陳述 ':'選項 ')+k)]:[])].join('\n')}).join('\n\n');
}
function skParsePlan(b,txt){
  const rows=[],warn=[],parts=txt.split(/===\s*第\s*(\d+)\s*天\s*===/),scope=skScopeDays(b,'plan').map(d=>d.n),keys=skMorningKeys(b);
  if(parts[0].trim())warn.push('開頭有未辨識的文字，已保留在原回覆裡，沒有套用。');
  for(let i=1;i<parts.length;i+=2){
    const n=+parts[i],body=parts[i+1];
    if(!b.days.some(d=>d.n===n)){warn.push('第'+n+'天不在這一批，沒有套用。');continue}
    if(!scope.includes(n)){warn.push('第'+n+'天不在這次的範圍，沒有套用。');continue}
    const get=k=>((body.match(new RegExp(k+'[:：][ \\t]*(.*)'))||[])[1]||'').trim(),r={n,problems:[]};
    if(skTierOn(b,'morning')){r.morning={prompt:get('晨光題目'),options:keys.map(k=>get('晨光選項'+k))};if(!r.morning.prompt)r.problems.push('缺晨光題目');r.morning.options.forEach((o,j)=>{if(!o)r.problems.push('缺晨光選項'+keys[j])})}
    if(skTierOn(b,'daylight')){
      const mname=get('日光方法'),mid=skMethodByName(mname),tail=((body.match(/日光題目[:：][ \t]*([\s\S]*)$/)||[])[1]||'').trim().split('\n'),opts=[],stem=[];
      for(const line of tail){const m=line.match(/^\s*([A-F])[.．、:：]\s*(.+)$/);if(m)opts.push({key:m[1],text:m[2].trim()});else if(!opts.length&&line.trim())stem.push(line)}
      r.daylight={method:mname,methodId:mid&&b.config.methods.includes(mid)?mid:'',prompt:stem.join('\n').trim(),options:opts};
      if(!r.daylight.methodId)r.problems.push('日光方法「'+(mname||'空白')+'」不在這批可用的方法裡');
      if(!r.daylight.prompt)r.problems.push('缺日光題目');
      const need=r.daylight.methodId==='zhuse'?6:SK_SPEC_COUNT[r.daylight.methodId];
      if(need&&opts.length!==need)r.problems.push(SANKO_RULES[r.daylight.methodId].name+'應有 '+need+(r.daylight.methodId==='zhuse'?' 題':' 個選項')+'，回覆有 '+opts.length+' 個');
    }
    rows.push(r);
  }
  const miss=scope.filter(n=>!rows.some(r=>r.n===n));if(miss.length)warn.push('回覆沒有包含第 '+miss.join('、')+' 天，這幾天維持原樣。');
  return {rows,warn};
}
function skChecks(b){
  const out=[];
  b.days.forEach((d,i)=>{
    const m=skEntry(b,d.n,'morning'),dl=skEntry(b,d.n,'daylight'),tag='第'+d.n+'天';
    if(m){if(!m.prompt.trim())out.push(tag+'缺晨光題目');if(m.options.length!==b.config.morningCount)out.push(tag+'晨光有 '+m.options.length+' 張，這批設定是 '+b.config.morningCount+' 張')}
    if(dl){if(!dl.prompt.trim())out.push(tag+'缺日光題目');const need=dl.methodId==='zhuse'?6:SK_SPEC_COUNT[dl.methodId],have=dl.scale?dl.scale.items.length:dl.options.length;if(need&&have!==need)out.push(tag+'日光'+dl.method+'應有 '+need+'，目前 '+have);
      const prev=i&&skEntry(b,b.days[i-1].n,'daylight');if(b.config.avoidRepeat&&prev&&prev.methodId&&prev.methodId===dl.methodId)out.push(tag+'和前一天都是'+dl.method)}
  });
  return out;
}
function skPlan(b){
  if(!b.theme)return panel('還沒定主軸',tip('先在「主軸」定好這批想聊什麼，出題指令才會帶入主軸。')+btn('去定主軸','go',['sanko/'+b.id+'/theme'],'primary'));
  const pv=b.preview?.plan,issues=skChecks(b);
  let h=panel('出題',tip('指令依這批設定產生：'+skTierText(b)+(skTierOn(b,'morning')?'，晨光 '+b.config.morningCount+' 選':'')+'。可以整批出，也可以只重做一天。回貼後先預覽，確認才寫入。')+
    skScopePick(b,'plan','這次要出的範圍')+skPacket('出題指令','skPlanPrompt',skPlanPrompt(b),'複製出題指令')+
    field('把 GPT 的回覆貼在這裡','skPlanReply',(b.replies||{}).plan||'',true)+'<div class="actions">'+btn('預覽','sankoParse',['plan'],'primary')+'</div>');
  if(pv)h+=panel('預覽（還沒寫入）',pv.warn.map(w=>'<p class="alert">'+esc(w)+'</p>').join('')+'<div class="production-list">'+pv.rows.map(r=>'<div class="production-unit"><div class="production-meta"><b>第 '+r.n+' 天</b>'+(r.problems.length?'<span class="is-wait">'+esc(r.problems.join('；'))+'</span>':'<span class="is-ok">欄位齊全</span>')+'</div>'+
      (r.morning?'<p><b>晨光</b>　'+esc(r.morning.prompt)+'</p><small>'+r.morning.options.map((o,j)=>'ABCD'[j]+'. '+esc(o)).join('　')+'</small>':'')+
      (r.daylight?'<p><b>日光・'+esc(r.daylight.method)+'</b>　'+esc(r.daylight.prompt)+'</p><small>'+r.daylight.options.map(o=>o.key+'. '+esc(o.text)).join('　')+'</small>':'')+'</div>').join('')+'</div>'+
    '<div class="actions">'+btn('寫入這 '+pv.rows.length+' 天','sankoApply',['plan'],'primary')+btn('取消預覽','sankoCancel',['plan'],'link')+'</div>');
  h+=panel('設計自檢',issues.length?issues.map(t=>'<p class="checkline"><span class="badge sanko-warn">要調整</span>'+esc(t)+'</p>').join(''):'<p class="checkline"><span class="badge">✓ 通過</span>方法不連日重複、選項數符合方法規格、晨光張數符合這批設定、題目都已填</p>');
  return h+(issues.length||!pv?'':'')+'<div class="actions">'+btn('看七天配置','go',['sanko/'+b.id],'light')+btn('去抽牌','go',['sanko/'+b.id+'/draw'],'primary')+'</div>';
}
function skApplyPlan(b,pv){
  for(const r of pv.rows){
    const m=skEntry(b,r.n,'morning'),d=skEntry(b,r.n,'daylight');
    if(m&&r.morning){if(r.morning.prompt)m.prompt=r.morning.prompt;r.morning.options.forEach((t,j)=>{if(t&&m.options[j])m.options[j].text=t})}
    if(d&&r.daylight){
      if(r.daylight.methodId){d.methodId=r.daylight.methodId;d.method=SANKO_RULES[d.methodId].name}
      if(r.daylight.prompt)d.prompt=r.daylight.prompt;
      if(d.methodId==='zhuse'){if(r.daylight.options.length){const old=d.scale;d.scale={instruction:old?.instruction||'為下面每一題選 1～5 分。',values:[1,2,3,4,5],anchorLabels:old?.anchorLabels||{'1':'幾乎沒有','5':'常常如此'},items:r.daylight.options.map(o=>o.text),aggregation:'sum',bands:old?.bands||[{minInclusive:6,maxInclusive:12,label:'輕盈區',text:''},{minInclusive:13,maxInclusive:21,label:'起伏區',text:''},{minInclusive:22,maxInclusive:30,label:'滿載區',text:''}],closing:old?.closing||''};d.options=[]}}
      else if(r.daylight.options.length){d.scale=null;d.options=r.daylight.options.map(o=>({key:o.key,text:o.text,imageRef:''}))}
      skEnsureSlots(d);
    }
  }
}

/* ---------- 抽牌與辨牌 ---------- */
function skDrawSlots(b){return skScopeDays(b,'draw').flatMap(d=>skDayEntries(b,d).flatMap(e=>skSlotKeys(e).map(k=>({n:d.n,e,k}))))}
function skDrawPrompt(b){
  const slots=skDrawSlots(b);
  return ['請辨識我附上的抽牌照片。牌組：'+b.deck+'。','每一格各抽一張，依下面的順序對應：',...slots.map(s=>'第'+s.n+'天｜'+skSlotName(s.e,s.k)+(s.e.kind==='morning'?'':'（'+(s.e.scale?'分區':(s.e.options.find(o=>o.key===s.k)?.text||''))+'）')),
    '','牌名只能從下列清單選，認不出來就寫「不確定」，不要自己編名字。逆位請在牌名後加「（逆位）」。',(SANKO_DECKS[b.deck]||[]).join('、'),'',
    '請嚴格依照以下格式回覆，每行一格：',...slots.slice(0,2).map(s=>'第'+s.n+'天｜'+skSlotName(s.e,s.k)+'：牌名')].join('\n');
}
function skDrawSample(b){const list=SANKO_DECKS[b.deck];let k=5;return skDrawSlots(b).map((s,i)=>'第'+s.n+'天｜'+skSlotName(s.e,s.k)+'：'+(i===1?'不確定':list[(k+=11)%list.length]+(i===3?'（逆位）':''))).join('\n')}
function skParseDraw(b,txt){
  const slots=skDrawSlots(b),rows=[],warn=[];
  for(const line of txt.split('\n')){
    if(!line.trim())continue;
    const m=line.match(/第\s*(\d+)\s*天\s*[｜|]\s*(晨光|日光)\s*([A-F]|[^：:\s]+區)\s*[:：]\s*(.+)/);
    if(!m){warn.push('看不懂這一行，沒有套用：'+line.trim());continue}
    const s=slots.find(x=>x.n===+m[1]&&skTierName(x.e.kind)===m[2]&&x.k===m[3]);
    if(!s){warn.push('第'+m[1]+'天'+m[2]+m[3]+'不在這次的範圍或不存在，沒有套用。');continue}
    let name=m[4].trim(),orient='';const r=name.match(/^(.*?)[（(](正位|逆位)[）)]$/);if(r){name=r[1].trim();orient=r[2]}
    rows.push({n:s.n,id:s.e.id,k:s.k,label:'第'+s.n+'天'+skSlotName(s.e,s.k),name,orient,valid:skValid(b,name),old:s.e.slots[s.k].card});
  }
  const miss=slots.filter(s=>!rows.some(r=>r.id===s.e.id&&r.k===s.k)).map(s=>'第'+s.n+'天'+skSlotName(s.e,s.k));
  if(miss.length)warn.push('回覆少了：'+miss.join('、'));
  return {rows,warn};
}
function skDraw(b){
  if(skChecks(b).some(t=>t.includes('缺')))return panel('還有題目沒出完',tip('先在「出題」把題目排齊，才知道每天要抽哪幾格。')+btn('去出題','go',['sanko/'+b.id+'/plan'],'primary'));
  const pv=b.preview?.draw;
  let h=skPhotoPanel(b);
  h+=panel('辨牌','<div class="inline-fields"><label class="field">這批用的牌組<select data-skb="deck">'+options(Object.keys(SANKO_DECKS),b.deck)+'</select></label>'+skScopePick(b,'draw','這次要辨的範圍')+'</div>'+
    tip('晨光每張選圖、日光每個選項各抽一張；燭色漸行計是每個分區一張。在 GPT 附上照片，再貼上辨牌包。')+
    skPacket('辨牌包','skDrawPrompt',skDrawPrompt(b),'複製辨牌包')+field('把 GPT 的辨牌結果貼在這裡','skDrawReply',(b.replies||{}).draw||'',true)+'<div class="actions">'+btn('預覽','sankoParse',['draw'],'primary')+'</div>');
  if(pv)h+=panel('預覽（還沒寫入）',pv.warn.map(w=>'<p class="alert">'+esc(w)+'</p>').join('')+pv.rows.map(r=>'<p class="checkline"><span class="badge'+(r.valid?'':' sanko-warn')+'">'+(r.valid?'寫入':'對不上牌卡表')+'</span>'+esc(r.label)+'：'+esc(r.name)+(r.orient?'（'+esc(r.orient)+'）':'')+(r.old&&r.old!==r.name?'　原本：'+esc(r.old):'')+'</p>').join('')+
    tip('對不上牌卡表的格不會寫入，寫入後到下方手動選正確的牌。')+'<div class="actions">'+btn('寫入 '+pv.rows.filter(r=>r.valid).length+' 格','sankoApply',['draw'],'primary')+btn('取消預覽','sankoCancel',['draw'],'link')+'</div>');
  const days=b.days.filter(d=>skDayEntries(b,d).some(e=>skSlotKeys(e).some(k=>e.slots[k].card))||skScope(b,'draw')==='all'||String(skScope(b,'draw'))===String(d.n));
  const allOk=Object.values(b.entries).filter(e=>e.kind!=='third').every(e=>skSlotKeys(e).every(k=>skValid(b,e.slots[k].card)));
  h+=panel('確認牌與你得到的訊息',tip('對不上或還沒抽的格會標出來。寫下抽牌時得到的訊息，解析會以它為基礎。')+'<div class="production-list">'+days.map(d=>{
    const es=skDayEntries(b,d),bad=es.flatMap(e=>skSlotKeys(e).filter(k=>!skValid(b,e.slots[k].card)).map(k=>skSlotName(e,k)));
    return '<div class="production-unit"><div class="production-meta"><b>第 '+d.n+' 天 · '+skMD(skDate(b,d.n))+'</b>'+(bad.length?'<span class="is-wait">要確認：'+esc(bad.join('、'))+'</span>':'<span class="is-ok">牌都對上了</span>')+'</div>'+
      es.map(e=>'<div class="inline-fields">'+skSlotKeys(e).map(k=>{const sl=e.slots[k];return '<label class="field">'+esc(skSlotName(e,k))+'<select data-skc="'+esc(e.id)+'" data-k="'+esc(k)+'">'+(sl.card&&!skValid(b,sl.card)?'<option selected>'+esc(sl.card)+'（對不上，請選）</option>':'<option value=""'+(sl.card?'':' selected')+'>未填</option>')+options(SANKO_DECKS[b.deck],sl.card)+'</select></label>'}).join('')+'</div>'+
        '<label class="field">'+skTierName(e.kind)+'：我得到的訊息<textarea data-skm="'+esc(e.id)+'">'+esc(e.msg)+'</textarea></label>').join('')+'</div>'}).join('')+'</div>'+
    '<div class="actions">'+(allOk?btn(b.drawConfirmed?'已確認，去解析':'確認抽牌記錄，去解析','sankoDrawConfirm',[],'primary'):'<button type="button" class="primary" disabled>確認抽牌記錄，去解析</button><small>還有格沒抽或對不上</small>')+'</div>');
  return h;
}

/* ---------- 解析 ---------- */
function skReadTargets(b,only){
  if(only){const e=b.entries[only.id];return [{n:e.n,e,keys:[only.k]}]}
  return skScopeDays(b,'read').flatMap(d=>skDayEntries(b,d).map(e=>({n:d.n,e,keys:skSlotKeys(e)})));
}
function skReadPrompt(b,only){
  const t=skReadTargets(b,only),tagsOf=e=>skSegTags(e.methodId);
  return ['請依照全零的語氣指引寫解析。這批的主軸是：'+b.theme+'。解析一定要以「我得到的訊息」為基礎，牌卡是翻譯器不是判決書。核對牌位與選項對應，缺哪一項就點名哪一項；資料充足才整理。',
    ...(only?['這次只重寫下面這一格，其他格不要重新產生。']:[]),
    ...t.map(x=>{const e=x.e,lab=skSegLabels(e);return ['','第'+x.n+'天｜'+skTierName(e.kind)+'（'+e.method+'）題目：'+e.prompt,
      ...x.keys.map(k=>{const o=e.options.find(y=>y.key===k),band=e.scale?.bands.find(y=>y.label===k),sl=e.slots[k];return '  '+skSlotName(e,k)+'：'+(o?(o.text||'選圖'):band?band.minInclusive+'–'+band.maxInclusive+' 分｜'+band.text:'')+'｜牌：'+(sl.card||'（未填）')+(sl.orient?'（'+sl.orient+'）':'')}),
      '  我得到的訊息：'+(e.msg||'（未填）'),'  每格分段：'+lab.join('／')].join('\n')}),
    '','請嚴格依照以下格式回覆，每格一段：',...(()=>{const x=t[0],e=x.e;return ['=== 第'+x.n+'天 '+skTierName(e.kind)+' '+x.keys[0]+' ===',...tagsOf(e).map(g=>'【'+g+'】')]})()].join('\n');
}
function skReadSample(b,only){return skReadTargets(b,only).flatMap(x=>x.keys.map(k=>['=== 第'+x.n+'天 '+skTierName(x.e.kind)+' '+k+' ===',...skSegTags(x.e.methodId).map(g=>'【'+g+'】測試解析｜第'+x.n+'天'+skSlotName(x.e,k)+'的'+g+'段\n第二行')].join('\n'))).join('\n\n')}
function skParseRead(b,txt,only){
  const t=skReadTargets(b,only),rows=[],warn=[],parts=txt.split(/===\s*第\s*(\d+)\s*天\s*(晨光|日光)\s*([A-F]|[^=\s]+區)\s*===/);
  if(parts[0].trim())warn.push('開頭有未辨識的文字，沒有套用。');
  for(let i=1;i<parts.length;i+=4){
    const n=+parts[i],kind=parts[i+1],k=parts[i+2],body=parts[i+3],x=t.find(y=>y.n===n&&skTierName(y.e.kind)===kind&&y.keys.includes(k));
    if(!x){warn.push('第'+n+'天'+kind+k+'不在這次的範圍，沒有套用。');continue}
    const tags=skSegTags(x.e.methodId),grab=g=>((body.match(new RegExp('【'+g+'】([\\s\\S]*?)(?=【|$)'))||[])[1]||'').trim(),ai=tags.map(grab),miss=tags.filter((g,j)=>!ai[j]);
    rows.push({n,id:x.e.id,k,label:'第'+n+'天'+skSlotName(x.e,k),ai,miss,use:!miss.length||ai.some(Boolean)});
  }
  const expect=t.flatMap(x=>x.keys.map(k=>({n:x.n,id:x.e.id,k,label:'第'+x.n+'天'+skSlotName(x.e,k)}))),lack=expect.filter(e=>!rows.some(r=>r.id===e.id&&r.k===e.k)).map(e=>e.label);
  if(lack.length)warn.push('回覆少了：'+lack.join('、')+'。這些格維持原樣。');
  return {rows,warn};
}
function skApplyRead(b,rows){
  let c=0;for(const r of rows){if(!r.use)continue;const e=b.entries[r.id],sl=e.slots[r.k],lab=skSegLabels(e);sl.segs=lab.map((label,j)=>({label,ai:r.ai[j]||'',mine:sl.segs[j]?.mine||'',ok:!!sl.segs[j]?.ok&&!!sl.segs[j]?.mine}));c++}return c;
}
function skReadPreviewHtml(pv,applyAct,cancelAct,applyArgs=[]){
  return pv.warn.map(w=>'<p class="alert">'+esc(w)+'</p>').join('')+'<div class="production-list">'+pv.rows.map((r,i)=>'<div class="production-unit"><div class="production-meta"><label class="checkline"><input type="checkbox" data-skpv="'+i+'"'+(r.use?' checked':'')+'><b>'+esc(r.label)+'</b></label>'+(r.miss.length?'<span class="is-wait">缺：'+esc(r.miss.join('、'))+'</span>':'<span class="is-ok">段落齊全</span>')+'</div>'+more('看內容','<pre>'+esc(r.ai.join('\n\n'))+'</pre>')+'</div>').join('')+'</div>'+
    tip('勾選的格才會寫入 AI 參考；你已經寫好的「自己的話」不會被覆蓋。')+'<div class="actions">'+btn('只寫入勾選的格',applyAct,applyArgs,'primary')+btn('取消預覽',cancelAct,applyArgs,'link')+'</div>';
}
function skRead(b){
  if(!b.drawConfirmed)return panel('還沒確認抽牌',tip('先在「抽牌」確認每一格的牌和你得到的訊息。')+btn('去抽牌','go',['sanko/'+b.id+'/draw'],'primary'));
  const pv=b.preview?.read;
  return panel('AI 解析',tip('在剛才辨牌的同一個 GPT 對話貼上這份指令。指令已帶入主軸、題目、每一格的牌和你寫下的訊息。可以整批，也可以只做一天；單一格可以在該篇裡重寫。')+
      skScopePick(b,'read','這次要解析的範圍')+skPacket('解析指令','skReadPrompt',skReadPrompt(b),'複製解析指令')+field('把 GPT 的解析貼在這裡','skReadReply',(b.replies||{}).read||'',true)+
      '<div class="actions">'+btn('預覽','sankoParse',['read'],'primary')+'</div>')+
    (pv?panel('預覽（還沒寫入）',skReadPreviewHtml(pv,'sankoApply','sankoCancel',['read'])):'')+
    '<div class="actions">'+btn('去審稿','go',['sanko/'+b.id+'/review'],'primary')+'</div>';
}
/* 單篇裡只重寫一格 */
function skAssistPanel(b,e){
  const a=skDraft.assist,only={id:e.id,k:a.k};
  return panel('請 GPT 只重寫 '+skSlotName(e,a.k),skPacket('這一格的協作包','skAssistPrompt',skReadPrompt(b,only),'複製這一格的協作包')+
    '<label class="field">把 GPT 的回覆貼在這裡<textarea id="skAssistReply">'+esc(a.reply)+'</textarea></label><div class="actions">'+btn('預覽','sankoAssistPreview',[],'primary')+btn('關閉','sankoAssistCancel',[],'link')+'</div>'+
    (a.preview?skReadPreviewHtml(a.preview,'sankoAssistAdopt','sankoAssistCancel'):''));
}

/* ---------- 審稿、發布 ---------- */
function skReview(b){
  return panel('逐篇審稿',tip('每一格的 AI 版本只當參考；你用自己的話寫一次，成稿只用你寫的。')+b.days.map(d=>skDayEntries(b,d).map(e=>{const s=skEntryState(b,e);return row('第 '+d.n+' 天 · '+skTierName(e.kind)+(e.kind==='daylight'?'・'+e.method:''),s.label+' · '+e.prompt.split('\n')[0],e.kind==='daylight'?'image':'sun','go',['sanko/'+b.id+'/e/'+e.id])}).join('')).join(''));
}
function skPublish(b){
  const handed=Object.values(b.entries).filter(e=>e.handedWork).sort((a,c)=>a.n-c.n).map(e=>{const w=findW(e.handedWork);return w?row(nameW(w),'已交給聊解室 · 到「發布作品」選平台','send','go',['publish']):''}).join('');
  return panel('已交給發布作品',tip('交出的稿會出現在聊解室「發布作品」的待安排交接，在那裡選噗浪、Threads 或 IG，整理平台稿並記錄發布。')+(handed||'<p>還沒有審完交出的篇。</p>')+'<div class="actions">'+btn('前往發布作品','go',['publish'],'primary')+btn('看讀者預覽','go',['sanko/'+b.id+'/reader'],'link')+'</div>');
}
function skHandText(b,e){
  if(e.kind==='third'){const w=findW(e.workId);return w?w.body:''}
  const lines=[e.prompt,''];
  for(const k of skSlotKeys(e)){const o=e.options.find(y=>y.key===k),band=e.scale?.bands.find(y=>y.label===k),sl=e.slots[k];
    lines.push((e.scale?k+'（'+band.minInclusive+'–'+band.maxInclusive+' 分）':k+'. '+(o.text||'選圖 '+k))+(sl.card?'｜'+sl.card+(sl.orient?'（'+sl.orient+'）':''):''),sl.segs.map(z=>z.mine.trim()).join('\n\n'),'')}
  return lines.join('\n').trim();
}

/* ---------- 動作 ---------- */
const skCur=()=>skFind(args[0]);
const skCurEntry=()=>{const b=skCur();return b&&args[1]==='e'?b.entries[args[2]]:null};
function skNewEntries(b,f){
  const id=b.id;
  for(let n=1;n<=f.days;n++){
    b.days.push({n,plannedDate:skAdd(f.start,n-1),date:skAdd(f.start,n-1),angle:''});
    if(f.tiers.morning){const e={id:id+'-d'+n+'-m',kind:'morning',n,methodId:'bianli',method:'直覺便利貼',prompt:'',options:skMorningKeys(b).map(key=>({key,text:'',imageRef:''})),msg:'',published:null,handedWork:''};skEnsureSlots(e);b.entries[e.id]=e}
    if(f.tiers.daylight){const e={id:id+'-d'+n+'-d',kind:'daylight',n,methodId:'',method:'',prompt:'',options:[],scale:null,msg:'',published:null,handedWork:''};skEnsureSlots(e);b.entries[e.id]=e}
    if(f.tiers.third)b.entries[id+'-d'+n+'-t']={id:id+'-d'+n+'-t',kind:'third',n,title:'',titleHistory:[],status:'empty',workId:'',interview:{note:'',questions:[],cursor:0,turns:[]},published:null,handedWork:''};
  }
}
function skHandWork(b,e,title,body,project){
  const w=work('text');w.mode=e.kind==='third'?'文章':'短文';w.title=title;w.body=body;w.project=project;state.works.unshift(w);const v=snapshot(w);w.versions.push(v);
  if(!state.inbox.some(x=>x.id===w.id&&x.n===v.n))state.inbox.push({id:w.id,n:v.n});save();return w.id;
}
Object.assign(handlers,{
  sankoForm:(k,v)=>{sankoStore.form.start=val('skStart')||sankoStore.form.start;sankoStore.form[k]=v;skPersist();render()},
  sankoCreate:()=>{
    const f=sankoStore.form;f.start=val('skStart')||f.start;
    if(!f.tiers.morning&&!f.tiers.daylight&&!f.tiers.third){toast('至少選一種更別');return}
    if(f.tiers.daylight&&!f.methods.length){toast('至少選一種日光方法');return}
    const b={id:'b'+Date.now().toString(36),kind:'new',name:'新批次',theme:'',themeFrom:'',themeWhy:'',authorNote:'',plannedStart:f.start,start:f.start,deck:'月亮顯化神諭卡',photos:0,
      config:{tiers:{...f.tiers},morningCount:f.morningCount,methods:[...f.methods],avoidRepeat:f.avoidRepeat},sources:[],talk:'',gptSuggest:[],themeNote:'',themeReply:'',themePreview:null,days:[],entries:{},drawConfirmed:false,replies:{},preview:{},scope:{},trashDays:[]};
    skNewEntries(b,f);sankoStore.batches.unshift(b);skPersist();go('sanko/'+b.id+'/theme');toast('已建立 '+f.days+' 天的新批次');
  },
  sankoReload:()=>{skLoadError='';render()},
  sankoCopy:async id=>{const box=$(id);if(!box)return;if(await copyText(box.value))toast('已複製，貼到 GPT 吧');else{selectForCopy(id);toast('請長按選取後複製')}},
  sankoSetTheme:()=>{const b=skCur(),t=val('skThemeDirect');if(!t){toast('先寫下一句主軸');return}b.theme=t;b.themeFrom='本人自訂';skPersist();render();toast('主軸已定')},
  sankoAddSrc:id=>{const b=skCur(),s=SANKO_SOURCES.find(x=>x.id===id);if(!b.sources.includes(id))b.sources.push(id);if(s)(b.sourceSnap=b.sourceSnap||{})[id]={...s};skPersist();render();toast('已加入素材')},
  sankoRemoveSrc:id=>{const b=skCur();b.sources=b.sources.filter(x=>x!==id);if(b.sourceSnap)delete b.sourceSnap[id];skPersist();render()},
  sankoFindSample:()=>{$('skFindReply').value='c2｜和「焦慮時先停下來」講的是同一件事\nf-8507f8dc｜一個人經營多平台、撐不到第三週\nzz-999｜這則不存在'},
  sankoFindParse:()=>{const b=skCur(),txt=$('skFindReply').value,got=[],bad=[];for(const line of txt.split('\n')){const m=line.match(/^\s*\[?([A-Za-z0-9-]+)\]?\s*[｜|]\s*(.+)$/);if(!m)continue;if(skSrc(m[1]))got.push({id:m[1],why:m[2].trim()});else bad.push(m[1])}b.gptSuggest=got;skPersist();render();toast('GPT 建議 '+got.length+' 則'+(bad.length?'；'+bad.join('、')+' 不在素材清單，已略過':''))},
  sankoThemePreview:()=>{const b=skCur();b.themeReply=$('skThemeReply').value;b.themePreview=skParseThemeReply(b,b.themeReply);skPersist();render()},
  sankoThemeCancel:()=>{const b=skCur();b.themePreview=null;skPersist();render();toast('已取消，原稿沒有改動')},
  sankoThemeApply:()=>{const b=skCur(),pv=b.themePreview;if(!pv?.theme)return;b.theme=pv.theme;b.themeFrom='和 GPT 對話定下'+(b.sources.length?'（素材 '+b.sources.join('、')+'）':'（只用我的原話）');
    for(const d of pv.days){const day=b.days.find(x=>x.n===d.n);Object.assign(day,{angle:d.angle,situation:d.situation,basis:d.basis})}
    sankoStore.themePool=[...(sankoStore.themePool||[]),...pv.pool.map(t=>({theme:t,from:skTitle(b)}))];b.themeNote=pv.note;b.themePreview=null;skPersist();render();toast('主軸與 '+pv.days.length+' 天的切角已寫入')},
  sankoSaveAngles:()=>{const b=skCur(),t=$('skThemeText');if(t&&t.value.trim())b.theme=t.value.trim();skPersist();render();toast('已保存')},
  sankoPoolUse:i=>{const b=skCur(),p=sankoStore.themePool[i];b.theme=p.theme;b.themeFrom='候選池（'+p.from+'）';sankoStore.themePool.splice(i,1);skPersist();render();toast('已從候選池取用')},
  sankoSample:step=>{const b=skCur(),id={theme:'skThemeReply',plan:'skPlanReply',draw:'skDrawReply',read:'skReadReply'}[step];$(id).value=({theme:b=>['=== 主軸 ===','測試主軸｜焦慮出現時，我可以先停下來嗎？','=== 沒選的候選 ===','測試候選｜一個人經營，怎麼撐過第三週？',...b.days.map(d=>'=== 第'+d.n+'天 ===\n切角：測試切角 '+d.n+'\n讀者可代入的情境：測試情境 '+d.n+'\n依據：素材 c2'),'=== 提醒 ===','測試提醒｜第3天和第6天有點相近'].join('\n'),plan:skPlanSample,draw:skDrawSample,read:skReadSample})[step](b)},
  sankoParse:step=>{
    const b=skCur();b.replies=b.replies||{};b.preview=b.preview||{};
    const txt=$({plan:'skPlanReply',draw:'skDrawReply',read:'skReadReply'}[step]).value;b.replies[step]=txt;
    const pv=({plan:skParsePlan,draw:skParseDraw,read:skParseRead})[step](b,txt);
    if(!pv.rows.length){b.preview[step]=null;skPersist();render();toast('沒有可以套用的內容，原稿沒有改動');return}
    b.preview[step]=pv;skPersist();render();
  },
  sankoCancel:step=>{const b=skCur();b.preview[step]=null;skPersist();render();toast('已取消，原稿沒有改動')},
  sankoApply:step=>{
    const b=skCur(),pv=b.preview[step];if(!pv)return;let msg='';
    if(step==='plan'){skApplyPlan(b,pv);msg='已寫入 '+pv.rows.length+' 天'}
    if(step==='draw'){let c=0;for(const r of pv.rows){if(!r.valid)continue;const sl=b.entries[r.id].slots[r.k];sl.card=r.name;sl.orient=r.orient;c++}msg='已寫入 '+c+' 格'}
    if(step==='read')msg='已寫入 '+skApplyRead(b,pv.rows)+' 格的 AI 參考';
    b.preview[step]=null;skPersist();render();toast(msg);
  },
  sankoDrawConfirm:()=>{const b=skCur();b.drawConfirmed=true;skPersist();go('sanko/'+b.id+'/read');toast('抽牌記錄已存')},
  sankoSaveEntry:()=>{const b=skCur(),e=skCurEntry();if(!e||!skDraft)return;e.prompt=skDraft.prompt;
    if(e.scale)e.scale.items=[...skDraft.scale.items];else skDraft.options.forEach((o,i)=>{if(e.kind==='morning')e.options[i].text=o.text;else e.options[i].text=o.text});
    skPersist();skDraft=null;render();toast('只保存了這一篇')},
  sankoDiscard:()=>{skDraft=null;render();toast('已回到上次保存的內容')},
  sankoSeg:(k,j)=>{const e=skCurEntry(),z=e.slots[k].segs[j];if(!z.mine.trim()){toast('先用自己的話寫下這一段');return}z.ok=!z.ok;skPersist();render()},
  sankoSlotAssist:k=>{skDraft.assist={k,reply:'',preview:null};render();$('skAssistReply')?.scrollIntoView({block:'center'})},
  sankoAssistSample:()=>{const b=skCur(),e=skCurEntry();$('skAssistReply').value=skReadSample(b,{id:e.id,k:skDraft.assist.k})},
  sankoAssistPreview:()=>{const b=skCur(),e=skCurEntry(),a=skDraft.assist;a.reply=$('skAssistReply').value;const pv=skParseRead(b,a.reply,{id:e.id,k:a.k});a.preview=pv.rows.length?pv:{rows:[],warn:pv.warn.length?pv.warn:['回覆裡沒有這一格。']};render()},
  sankoAssistAdopt:()=>{const b=skCur(),a=skDraft.assist;const c=skApplyRead(b,a.preview.rows);skDraft.assist=null;skPersist();render();toast(c?'只寫入了這一格':'沒有勾選任何格')},
  sankoAssistCancel:()=>{skDraft.assist=null;render()},
  sankoHand:id=>{const b=skCur(),e=b.entries[id];e.handedWork=skHandWork(b,e,'日上三更｜'+skMD(skDate(b,e.n))+' '+skTierName(e.kind)+(e.kind==='daylight'?'・'+e.method:''),skHandText(b,e),'日上三更｜'+b.theme);skPersist();render();toast('已交給發布作品')},
  sankoHandThird:id=>{const b=skCur(),e=b.entries[id],w=findW(e.workId);if(!w)return;const v=snapshot(w);w.versions.push(v);if(!state.inbox.some(x=>x.id===w.id&&x.n===v.n))state.inbox.push({id:w.id,n:v.n});save();e.handedWork=w.id;skPersist();render();toast('正文已交給發布作品')},
  sankoPublish:id=>{const b=skCur(),e=b.entries[id];e.published={at:Date.now(),data:skPublicSnapshot(b,e)};skPersist();render();toast('已更新讀者預覽，這一天的日期會鎖住')},
  sankoUnpublish:id=>{const b=skCur();b.entries[id].published=null;skPersist();render();toast('已撤下')},
  sankoSaveThird:()=>{const e=skCurEntry(),t=val('skThirdTitle'),s=$('skThirdStatus').value;if(t!==e.title)e.titleHistory.push({from:e.title,at:Date.now()});e.title=t;e.status=s;skPersist();render();toast('只保存了這一篇')},
  sankoPickWork:()=>{const texts=state.works.filter(w=>w.type==='text');modal('連到哪一份正文？',texts.length?texts.map(w=>row(nameW(w),(w.project||'文字作品')+' · '+w.id,'pen','sankoLinkWork',[w.id])).join(''):'<p>還沒有文字作品。</p>')},
  sankoLinkWork:id=>{skCurEntry().workId=id;skPersist();$('dialog').close();render();toast('已連到這份正文')},
  sankoNewWork:()=>{const e=skCurEntry(),w=work('text');w.mode='文章';w.title=e.title||'第三更';w.project='日上三更';state.works.unshift(w);save();e.workId=w.id;skPersist();render();toast('已新建正文並連上')},
  sankoAnswer:()=>{const e=skCurEntry(),iv=e.interview,t=val('skAnswer');if(!t){toast('先寫下你的原話，或按「跳過這題」');return}iv.turns.push({who:'全零',kind:'逐字原話',q:iv.questions[iv.cursor],text:t,at:Date.now()});iv.cursor++;skPersist();render()},
  sankoSkip:()=>{const iv=skCurEntry().interview;iv.turns.push({who:'系統',kind:'跳題',text:iv.questions[iv.cursor],at:Date.now()});iv.cursor++;skPersist();render()},
  sankoWrap:()=>{const iv=skCurEntry().interview;iv.cursor=iv.questions.length;iv.turns.push({who:'系統',kind:'收尾',text:'本次訪談先收尾',at:Date.now()});skPersist();render()},
  sankoAddQ:()=>{const q=val('skNewQ');if(!q)return;skCurEntry().interview.questions.push(q);skPersist();render()},
  sankoScale:(pid,i,v)=>{(skReaderAnswers[pid]||(skReaderAnswers[pid]={}))[i]=v;render()},
  sankoReaderPick:(pid,k)=>{skReaderAnswers[pid]=k;render()},
});
function skInput(ev){
  if(route!=='sanko')return;
  const t=ev.target,b=skCur(),d=t.dataset;
  if(d.sk){const f=sankoStore.form;if(d.sk==='formTier')f.tiers[t.value]=t.checked;if(d.sk==='formMethod')f.methods=t.checked?[...new Set([...f.methods,t.value])]:f.methods.filter(x=>x!==t.value);if(d.sk==='formRepeat')f.avoidRepeat=t.checked;skPersist();if(ev.type==='change')render();return}
  if(!b)return;
  if(d.skb){const k=d.skb;
    if(k==='source'){if(ev.type!=='change')return;b.sources=t.checked?[...new Set([...b.sources,t.value])]:b.sources.filter(x=>x!==t.value);skPersist();render();return}
    if(k==='scope'){if(ev.type!=='change')return;b.scope=b.scope||{};b.scope[d.step]=t.value;b.preview=b.preview||{};b.preview[d.step]=null;skPersist();render();return}
    if(k==='deck'){if(ev.type!=='change')return;b.deck=t.value;skPersist();render();return}
    b[k]=t.value;if(k==='talk'){clearTimeout(skInput.t);skInput.t=setTimeout(()=>{const g=$('skSuggest');if(g)g.innerHTML=skSuggestHtml(b);for(const [id,fn] of [['skThemePrompt',skThemePrompt],['skFindPrompt',skFindPrompt]]){const p=$(id);if(p)p.value=fn(b)}},250)}skPersist();return}
  if(d.skangle){const day=b.days.find(x=>x.n===+d.n);day[d.skangle]=t.value;skPersist();return}
  if(d.skc!==undefined){if(ev.type!=='change')return;const sl=b.entries[d.skc].slots[d.k];sl.card=t.value;skPersist();render();return}
  if(d.skm!==undefined){b.entries[d.skm].msg=t.value;skPersist();return}
  if(d.skpv!==undefined){const pv=args[1]==='e'?skDraft?.assist?.preview:b.preview?.read;if(pv)pv.rows[+d.skpv].use=t.checked;return}
  if(d.skw){const e=skCurEntry(),w=e&&findW(e.workId);if(w){w[d.skw]=t.value;keep(w)}return}
  const e=skCurEntry();if(!e)return;
  if(d.sks){const sl=e.slots[d.k];if(d.sks==='mine'){const z=sl.segs[+d.j];z.mine=t.value;if(!t.value.trim())z.ok=false}else{if(ev.type!=='change')return;sl[d.sks]=t.value;render()}skPersist();return}
  if(d.skd&&skDraft){if(d.skd==='prompt')skDraft.prompt=t.value;else if(d.skd==='opt')skDraft.options[+d.i].text=t.value;else if(d.skd==='scaleItem')skDraft.scale.items[+d.i]=t.value;const s=$('skDirty');if(s)s.textContent='有未保存的修改'}
}
document.addEventListener('input',skInput);
document.addEventListener('change',skInput);
