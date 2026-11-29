'use strict';

/* 素材自動媒合（不呼叫 AI）：把「這批想談什麼」和每則素材的原文做字詞比對。
   中文以相鄰兩字為單位，常見虛詞不計分；越少素材出現的詞分數越高。簡體先轉成繁體再比。
   意思相近但用詞不同的，交給「請 GPT 補找」。正式版在伺服器端做同樣的比對。 */
const SK_S2T=Object.fromEntries('侣侶发發现現实實际際会會况況里裡么麼这這个個们們为為说說时時间間对對关關系係问問题題学學习習显顯应應觉覺认認识識让讓样樣过過还還长長东東点點动動种種爱愛欢歡气氣话話来來头頭开開没沒进進经經总總难難独獨谁誰惯慣权權给給钱錢别別边邊离離亲親见見觉覺写寫读讀书書资資与與处處后後从從众眾业業务務产產带帶内內两兩归歸当當节節录錄视視语語调調议議论論证證质質评評诚誠该該请請转轉辑輯态態虑慮压壓惊驚喜喜乐樂伤傷难難愿願恋戀孤孤单單独獨'.match(/../g).map(p=>[p[0],p[1]]));
const SK_STOP=new Set(['我們','你們','他們','一個','這個','那個','自己','什麼','時候','沒有','可以','就是','因為','所以','如果','我的','你的','的人','不是','這樣','還是','一些','已經','現在','覺得','知道','其實','真的','一下','的時','是一','了一','我會','我在','也是','都是','有一','我想','我也','也可','可能','這是','那麼','然後','但是','不會','不要','我們的','一樣','會有','有的','中的','的事','事情','這些','怎麼','為什','什麼','下來','起來','出來','上來','過來','一直','還有','而且','或是','只是','這種','那種']);
const skNorm=t=>String(t||'').replace(/[一-鿿]/g,c=>SK_S2T[c]||c).toLowerCase();
function skGrams(t){
  const s=skNorm(t),out=new Set();
  for(const run of s.match(/[一-鿿]+/g)||[])for(let i=0;i<run.length-1;i++){const g=run.slice(i,i+2);if(!SK_STOP.has(g))out.add(g)}
  for(const w of s.match(/[a-z][a-z0-9]+/g)||[])out.add(w);
  return out;
}
let skIndexCache=null;
const skResetIndex=()=>{skIndexCache=null};
function skIndex(){
  if(skIndexCache)return skIndexCache;
  const docs=SANKO_SOURCES.map(s=>{const t=s.title+'\n'+s.text,g=skGrams(t);for(const c of skNorm(t).match(/[一-鿿]/g)||[])g.add(c);return {s,g}}),df={};
  for(const d of docs)for(const g of d.g)df[g]=(df[g]||0)+1;
  return skIndexCache={docs,df,n:docs.length};
}
/* 回傳 [{s,score,words}]，words 是共同字詞（相鄰的兩字詞合併成較長的詞） */
function skMatch(query,exclude=[]){
  const q=skNorm(query),qg=skGrams(query);
  for(const run of q.match(/[一-鿿]+/g)||[])if(run.length===1)qg.add(run);
  if(!qg.size)return [];
  const {docs,df,n}=skIndex(),res=[];
  for(const d of docs){
    if(exclude.includes(d.s.id))continue;
    let score=0;const hit=new Set();
    for(const g of qg)if(d.g.has(g)){score+=Math.log(1+n/df[g]);hit.add(g)}
    if(score<1.2)continue;
    const words=[];
    for(const run of q.match(/[一-鿿]+|[a-z][a-z0-9]+/g)||[]){
      if(/^[a-z]/.test(run)||run.length===1){if(hit.has(run))words.push(run.toUpperCase()===run?run:run.length<=3&&/^[a-z]/.test(run)?run.toUpperCase():run);continue}
      let cur='';for(let i=0;i<run.length-1;i++){const g=run.slice(i,i+2);if(hit.has(g))cur=cur?cur+g[1]:g;else{if(cur)words.push(cur);cur=''}}if(cur)words.push(cur);
    }
    res.push({s:d.s,score,words:[...new Set(words)].sort((a,b)=>b.length-a.length).slice(0,4)});
  }
  return res.sort((a,b)=>b.score-a.score);
}
