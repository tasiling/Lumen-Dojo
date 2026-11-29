'use strict';

/* ---------- 日期與刪除：延後、對調、刪某一天、刪整批（都可以復原或先預覽） ---------- */
const skToday=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const skDiff=(a,b)=>Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/864e5);
const skDayAll=(b,n)=>Object.values(b.entries).filter(e=>e.n===n);
/* 已發布或已交給發布作品的那天鎖住，不跟著移動 */
const skDayLocked=(b,d)=>skDayAll(b,d.n).some(e=>e.published||e.handedWork);
const skDayLabel=(b,d)=>'第 '+d.n+' 天 · '+skMD(d.date);
const skSortDays=b=>{b.days.sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:x.n-y.n);if(b.days[0])b.start=b.days[0].date};
/* 其他批次佔用的日期 */
function skOtherDates(b){const m={};for(const o of sankoStore.batches)if(o!==b)for(const d of o.days)(m[d.date]=m[d.date]||[]).push(o.name+'（'+skMD(skFirst(o))+'–'+skMD(skLast(o))+'）');return m}
/* 從某一天起移到新日期：之後沒鎖的天跟著移；遇到鎖住的日期就跳過，原本空著的天數照樣保留 */
function skShiftPlan(b,fromN,newDate){
  const from=b.days.find(d=>d.n===fromN);if(!from)return {moves:[],locked:[],warn:['找不到這一天。'],block:true};
  const delta=skDiff(from.date,newDate);
  const moving=b.days.filter(d=>d.date>=from.date&&!skDayLocked(b,d));
  const staying=b.days.filter(d=>!moving.includes(d)),occupied=new Set(staying.map(d=>d.date));
  const warn=[];let block=false;
  if(!delta)return {moves:[],locked:[],warn:['新日期和原本一樣，沒有要移動的天。'],block:true,delta};
  const prev=staying.filter(d=>d.date<from.date).map(d=>d.date).sort().pop();
  if(prev&&newDate<=prev){warn.push('新日期不能早於或等於前一天（'+skMD(prev)+'），不然順序會亂掉。');block=true}
  let cursor=newDate;const moves=[];
  for(const d of moving){let t=cursor>skAdd(d.date,delta)?cursor:skAdd(d.date,delta);while(occupied.has(t))t=skAdd(t,1);moves.push({n:d.n,from:d.date,to:t});cursor=skAdd(t,1)}
  const locked=b.days.filter(d=>d.date>=from.date&&skDayLocked(b,d)).map(d=>({n:d.n,date:d.date}));
  const other=skOtherDates(b),hit=moves.filter(m=>other[m.to]);
  if(hit.length)warn.push('和其他批次撞期：'+hit.map(m=>skMD(m.to)+' 已有 '+other[m.to].join('、')).join('；')+'。仍可以移，同一天會有兩批的內容。');
  const past=moves.filter(m=>m.to<skToday());if(past.length)warn.push(past.map(m=>skMD(m.to)).join('、')+' 已經過了，確定要排在這些日期嗎？');
  return {moves,locked,warn,block,delta};
}
function skApplyShift(b,plan){for(const m of plan.moves)b.days.find(d=>d.n===m.n).date=m.to;skSortDays(b)}
/* 兩天對調內容（日期不動，題目、牌、審稿、切角、第三更都換過去） */
function skSwap(b,na,nb){
  for(const t of ['m','d','t']){const ia=b.id+'-d'+na+'-'+t,ib=b.id+'-d'+nb+'-'+t,A=b.entries[ia],B=b.entries[ib];if(!A||!B)continue;
    b.entries[ia]=B;B.id=ia;B.n=na;b.entries[ib]=A;A.id=ib;A.n=nb}
  const da=b.days.find(d=>d.n===na),db=b.days.find(d=>d.n===nb);
  for(const k of ['angle','situation','basis']){const x=da[k];da[k]=db[k];db[k]=x}
  b.preview={};
}

function skDates(b){
  const today=skToday(),open=b.days.filter(d=>!skDayLocked(b,d)),locked=b.days.filter(d=>skDayLocked(b,d));
  const dr=b.dateDraft&&open.some(d=>d.n===b.dateDraft.from)?b.dateDraft:(()=>{const d=open.find(x=>x.date>=today)||open[0];return d?{from:d.n,to:skAdd(d.date,1)}:null})();
  b.dateDraft=dr;
  const opt=(list,sel)=>list.map(d=>'<option value="'+d.n+'"'+(d.n===sel?' selected':'')+'>'+esc(skDayLabel(b,d))+'</option>').join('');
  let h='';
  h+=panel('延後或改日期',tip('斷更時，選「從哪一天起」，再選延後幾天：那天和之後還沒發布的天都會往後移。已發布或已交出的那天鎖住不動，移動時會自動跳過。要整批換起始日，就選第一天。')+
    (locked.length?'<p class="statusline">鎖住的日期：'+locked.map(d=>esc(skMD(d.date))).join('、')+'</p>':'')+
    (dr?'<label class="field">從哪一天起<select data-skdt="from">'+opt(open,dr.from)+'</select></label>'+
      '<div class="field">延後<div class="chips">'+[1,2,3,7].map(k=>choiceButton(k+' 天','sankoDateQuick',[k],skDiff(b.days.find(d=>d.n===dr.from).date,dr.to)===k)).join('')+choiceButton('提前 1 天','sankoDateQuick',[-1],skDiff(b.days.find(d=>d.n===dr.from).date,dr.to)===-1)+'</div></div>'+
      '<label class="field">或直接選這一天的新日期<input type="date" data-skdt="to" value="'+esc(dr.to)+'"></label>'+
      '<div class="actions">'+btn('預覽移動結果','sankoDatePreview',[],'primary')+'</div>':'<p>這一批的每一天都已經發布或交出，沒有可以移動的天。</p>'));
  const pv=b.datePreview;
  if(pv)h+=panel('預覽（還沒移動）',pv.warn.map(w=>'<p class="alert">'+esc(w)+'</p>').join('')+
    (pv.moves.length?'<div class="production-list">'+pv.moves.map(m=>'<div class="production-unit"><div class="production-meta"><b>第 '+m.n+' 天</b><span>'+esc(skMD(m.from))+' → '+esc(skMD(m.to))+'</span></div></div>').join('')+'</div>':'')+
    (pv.locked.length?'<p class="statusline">不動：'+pv.locked.map(l=>'第 '+l.n+' 天 '+skMD(l.date)).join('、')+'（已發布或已交出）</p>':'')+
    '<div class="actions">'+(pv.block||!pv.moves.length?'':btn('確認移動','sankoDateApply',[],'primary'))+btn('取消','sankoDateCancel',[],'link')+'</div>');
  if(open.length>1){const sw=b.swapDraft&&open.some(d=>d.n===b.swapDraft[0])&&open.some(d=>d.n===b.swapDraft[1])?b.swapDraft:[open[0].n,open[1].n];b.swapDraft=sw;
    h+=panel('兩天對調',tip('日期不動，把兩天的內容整個換過去：題目、抽到的牌、解析、審稿、切角和第三更都會一起換。')+
      '<label class="field">這一天<select data-skdt="swapA">'+opt(open,sw[0])+'</select></label><label class="field">和這一天<select data-skdt="swapB">'+opt(open,sw[1])+'</select></label>'+
      '<div class="actions">'+btn('對調','sankoSwap',[],'light')+'</div>')}
  if(open.length){const del=b.delDraft&&open.some(d=>d.n===b.delDraft.n)?b.delDraft:{n:open[open.length-1].n,fill:true};b.delDraft=del;
    h+=panel('刪除某一天','<label class="field">要刪的那天<select data-skdt="delN">'+opt(open,del.n)+'</select></label>'+
      '<div class="field">刪掉後<label class="checkline"><input type="radio" name="skFill" data-skdt="fill" value="1"'+(del.fill?' checked':'')+'>後面還沒發布的天往前補上</label><label class="checkline"><input type="radio" name="skFill" data-skdt="fill" value="0"'+(del.fill?'':' checked')+'>那天留空，其他天日期不變</label></div>'+
      tip('刪掉的天會放進下面的「已刪除的天」，之後可以復原。')+'<div class="actions">'+btn('刪除這一天','sankoDelDay',[],'light')+'</div>')}
  if(b.trashDays.length)h+=panel('已刪除的天（'+b.trashDays.length+'）',b.trashDays.map((t,i)=>'<div class="sanko-suggest"><div class="txt"><small>原本 '+esc(skMD(t.day.date))+'</small><b>第 '+t.day.n+' 天'+(t.day.angle?' · '+esc(t.day.angle):'')+'</b></div>'+btn('復原','sankoRestoreDay',[i],'tiny light')+'</div>').join(''));
  const handed=Object.values(b.entries).filter(e=>e.handedWork||e.published).length;
  h+='<section class="panel">'+more('刪除整批',tip('刪掉的批次會放進日上三更首頁的「已刪除的批次」，之後可以復原。'+(handed?'這一批有 '+handed+' 篇已發布或已交給發布作品，那些內容會留在發布作品裡，不會被刪。':''))+'<div class="actions">'+btn('刪除「'+skTitle(b)+'」','sankoDelBatch',[],'light')+'</div>')+'</section>';
  return h;
}
/* 週表：日期中間空著的天也標出來 */
function skGapHtml(b,d,i){if(!i)return '';const prev=b.days[i-1].date,gap=skDiff(prev,d.date)-1;if(gap<1)return '';
  const list=Array.from({length:gap},(_,k)=>skMD(skAdd(prev,k+1)));
  return '<div class="production-unit sanko-gap"><div class="production-meta"><b>'+esc(list.join('、'))+'</b><span class="is-wait">這'+(gap>1?' '+gap+' ':'')+'天空著</span></div></div>'}

Object.assign(handlers,{
  sankoDateQuick:k=>{const b=skCur(),d=b.days.find(x=>x.n===b.dateDraft.from);b.dateDraft.to=skAdd(d.date,k);b.datePreview=null;skPersist();render()},
  sankoDatePreview:()=>{const b=skCur();b.datePreview=skShiftPlan(b,b.dateDraft.from,b.dateDraft.to);skPersist();render()},
  sankoDateCancel:()=>{const b=skCur();b.datePreview=null;skPersist();render();toast('已取消，日期沒有改動')},
  sankoDateApply:()=>{const b=skCur(),p=b.datePreview;if(!p||p.block)return;skApplyShift(b,p);b.datePreview=null;b.dateDraft=null;skPersist();render();toast('已移動 '+p.moves.length+' 天')},
  sankoSwap:()=>{const b=skCur(),[na,nb]=b.swapDraft;if(na===nb){toast('請選兩個不同的日期');return}skSwap(b,na,nb);skPersist();render();toast(skMD(skDate(b,na))+' 和 '+skMD(skDate(b,nb))+' 的內容已對調')},
  sankoDelDay:()=>{const b=skCur(),d=b.days.find(x=>x.n===b.delDraft.n);modal('刪除 '+skMD(d.date)+'？','<p>第 '+d.n+' 天的題目、牌、解析、審稿和第三更會一起移到「已刪除的天」，之後可以復原。'+(b.delDraft.fill?'後面還沒發布的天會往前補上。':'這天會留空，其他天日期不變。')+'</p>'+btn('確認刪除','sankoDelDayGo',[],'primary'))},
  sankoDelDayGo:()=>{const b=skCur(),{n,fill}=b.delDraft,d=b.days.find(x=>x.n===n),date=d.date;
    const ents={};for(const e of skDayAll(b,n)){ents[e.id]=e;delete b.entries[e.id]}
    b.days=b.days.filter(x=>x!==d);b.trashDays.push({day:d,entries:ents,at:Date.now()});
    let moved=0;if(fill){const next=b.days.find(x=>x.date>date&&!skDayLocked(b,x));if(next){const p=skShiftPlan(b,next.n,date);if(!p.block){skApplyShift(b,p);moved=p.moves.length}}}
    b.delDraft=null;b.datePreview=null;skSortDays(b);skPersist();document.getElementById('dialog')?.close?.();render();toast('已刪除 '+skMD(date)+(moved?'，後面 '+moved+' 天往前補上':''))},
  sankoRestoreDay:i=>{const b=skCur(),t=b.trashDays[i],used=new Set(b.days.map(d=>d.date));let date=t.day.date,moved=false;
    if(used.has(date)){date=skAdd(skLast(b),1);moved=true}t.day.date=date;b.days.push(t.day);Object.assign(b.entries,t.entries);b.trashDays.splice(i,1);skSortDays(b);skPersist();render();
    toast(moved?'原本的日期已經有內容，第 '+t.day.n+' 天復原到 '+skMD(date):'第 '+t.day.n+' 天已復原到 '+skMD(date))},
  sankoDelBatch:()=>{const b=skCur();modal('刪除這一批？','<p>「'+esc(skTitle(b))+'」會移到「已刪除的批次」，之後可以復原。已交給發布作品的內容不受影響。</p>'+btn('確認刪除','sankoDelBatchGo',[],'primary'))},
  sankoDelBatchGo:()=>{const b=skCur();sankoStore.batches=sankoStore.batches.filter(x=>x!==b);sankoStore.trash.unshift({batch:b,at:Date.now()});skPersist();document.getElementById('dialog')?.close?.();go('sanko');toast('已刪除，可以在「已刪除的批次」復原')},
  sankoRestoreBatch:i=>{const t=sankoStore.trash[i];sankoStore.batches.push(t.batch);sankoStore.batches.sort((x,y)=>skFirst(x)<skFirst(y)?1:-1);sankoStore.trash.splice(i,1);skPersist();render();toast('「'+t.batch.name+'」已復原')},
});
function skDateInput(ev){
  const t=ev.target,k=t.dataset?.skdt;if(!k)return;const b=skCur();if(!b)return;
  if(k==='from'){const d=b.days.find(x=>x.n===+t.value),old=b.days.find(x=>x.n===b.dateDraft.from);const delta=skDiff(old.date,b.dateDraft.to);b.dateDraft={from:+t.value,to:skAdd(d.date,delta)};b.datePreview=null;skPersist();render();return}
  if(k==='to'){if(t.value)b.dateDraft.to=t.value;b.datePreview=null;skPersist();if(ev.type==='change')render();return}
  if(k==='swapA')b.swapDraft[0]=+t.value;if(k==='swapB')b.swapDraft[1]=+t.value;
  if(k==='delN')b.delDraft.n=+t.value;if(k==='fill')b.delDraft.fill=t.value==='1';
  skPersist();
}
document.addEventListener('change',skDateInput);
