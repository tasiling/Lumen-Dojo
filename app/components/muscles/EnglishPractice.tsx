"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { copyText, muscleFetch, type MuscleSnapshot } from "./muscleApi";
import { muscleByKey } from "@/lib/dojo/muscleCards/catalog";
import { cardContentLines } from "@/lib/dojo/muscleCards/discussion";
import {
  DEFAULT_LEVEL, buildEnglishPackage, cardVocab, isSingleWord, parseEnglishReturn,
  type EnglishPracticeRecord, type ParsedEnglish,
} from "@/lib/dojo/muscleCards/english";
import type { ContextTarget } from "@/lib/dojo/muscleCards/contextRoom";
import type { CardContentRecord } from "@/lib/dojo/muscleCards/content";
import { sectionView } from "@/lib/dojo/muscleCards/model";
import { taipeiTodayISO } from "@/lib/dojo/formal";

// 英文程度記在這個瀏覽器；瀏覽器不讓存時，這次開著的頁面仍然照用。
const LEVEL_KEY = "lumen-muscle-english-level";
const LEVEL_EVENT = "lumen-muscle-english-level";
let memoryLevel: string | null = null;
function readLevel(): string {
  try { return window.localStorage.getItem(LEVEL_KEY) ?? memoryLevel ?? DEFAULT_LEVEL; } catch { return memoryLevel ?? DEFAULT_LEVEL; }
}
function subscribeLevel(callback: () => void) {
  window.addEventListener(LEVEL_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => { window.removeEventListener(LEVEL_EVENT, callback); window.removeEventListener("storage", callback); };
}

function PracticeView({ p }: { p: EnglishPracticeRecord }) {
  return <div className="muscle-english-practice">
    <p className="muscle-user-label">我的定稿</p>
    <p className="muscle-user-value" lang="en">{p.final}</p>
    {p.revisions.length > 0 && <><p className="muscle-user-label">修改紀錄</p>
      <ol className="muscle-english-list">{p.revisions.map((r, i) => <li key={i}>
        <span lang="en">{r.original}</span><span aria-hidden="true"> → </span><b lang="en">{r.revised}</b><small>{r.reason}</small>
      </li>)}</ol></>}
    {p.roleplay.length > 0 && <><p className="muscle-user-label">角色扮演</p>
      <ol className="muscle-english-list">{p.roleplay.map((r, i) => <li key={i}>
        <span lang="en">客人：{r.question}</span><span lang="en">我：{r.answer}</span><b lang="en">修改後：{r.revised}</b>
      </li>)}</ol></>}
    {p.vocab.length > 0 && <><p className="muscle-user-label">生詞</p>
      <ul className="muscle-english-list">{p.vocab.map((v) => <li key={v.key}><b lang="en">{v.english}</b>｜{v.chinese}<small lang="en">{v.usage}</small></li>)}</ul></>}
    {p.problems.length > 0 && <details><summary>貼回時沒有收進來的部分</summary><ul>{p.problems.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
    <details><summary>貼回的原文</summary><pre>{p.raw}</pre></details>
  </div>;
}

/** 運用層的「英文解說練習」：複製英文解說包到外部 AI 練習，練完把成果貼回。站內不呼叫 AI。 */
export default function EnglishPractice({ muscle, snapshot, content, refresh }: {
  muscle: string; snapshot: MuscleSnapshot; content: CardContentRecord | null; refresh: () => Promise<void>;
}) {
  const entry = muscleByKey(muscle)!;
  const card = snapshot.cards.find((c) => c.key === muscle) ?? null;
  const level = useSyncExternalStore(subscribeLevel, readLevel, () => DEFAULT_LEVEL);
  const [practices, setPractices] = useState<EnglishPracticeRecord[] | null>(null);
  const [listError, setListError] = useState("");
  const [pasted, setPasted] = useState("");
  const [date, setDate] = useState(taipeiTodayISO());
  const [parsed, setParsed] = useState<ParsedEnglish | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [adopting, setAdopting] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState<ContextTarget | null>(null);
  const [unitId, setUnitId] = useState("");
  const [sendNotice, setSendNotice] = useState("");
  const request = useRef("");
  const load = useCallback(async () => {
    try {
      const r = await muscleFetch<{ practices: EnglishPracticeRecord[] }>(`/api/dojo/muscles/english?card=${encodeURIComponent(muscle)}`);
      setPractices(r.practices);
      setListError("");
    } catch (e) {
      setListError(e instanceof Error ? e.message : "練習紀錄暫時讀不到。");
    }
  }, [muscle]);
  useEffect(() => {
    let live = true;
    muscleFetch<{ practices: EnglishPracticeRecord[] }>(`/api/dojo/muscles/english?card=${encodeURIComponent(muscle)}`)
      .then((r) => { if (live) setPractices(r.practices); })
      .catch((e) => { if (live) setListError(e.message); });
    return () => { live = false; };
  }, [muscle]);

  const pack = buildEnglishPackage({ nameZh: entry.name, nameEn: content?.nameEn ?? "", level, content: cardContentLines(muscle, card, snapshot.patterns, { content }) });
  function changeLevel(value: string) {
    memoryLevel = value;
    try { window.localStorage.setItem(LEVEL_KEY, value); } catch { /* 不能記住時，這次仍然照用 */ }
    window.dispatchEvent(new Event(LEVEL_EVENT));
  }
  async function copy() {
    if (!pack) return;
    setNotice(await copyText(pack) ? "英文解說包已複製。貼到外部 AI 開始練習；說「結束」時，把它輸出的成果貼回下面。" : "這個瀏覽器不允許自動複製，請展開內容後手動複製。");
  }
  async function save() {
    if (!parsed || parsed.fatal) return;
    setBusy(true);
    request.current ||= crypto.randomUUID();
    try {
      await muscleFetch("/api/dojo/muscles/english", { method: "POST", body: { action: "save", card: muscle, createRequestId: request.current, raw: pasted, level, practicedOn: date } });
      request.current = "";
      setPasted("");
      setParsed(null);
      await load();
      setNotice("這次練習已保存。可以在下面的練習紀錄裡把定稿存成你的英文解說句。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未保存。");
    } finally {
      setBusy(false);
    }
  }
  /** 定稿寫進「對客人的英文解說句」：欄位有內容時，由本人選擇取代或接在後面。 */
  async function adopt(p: EnglishPracticeRecord, mode: "replace" | "append") {
    setBusy(true);
    try {
      const view = sectionView(card, muscle, "use");
      const current = view.fields.englishScript ?? "";
      const englishScript = mode === "append" && current.trim() ? `${current.trim()}\n\n${p.final}` : p.final;
      await muscleFetch("/api/dojo/muscles", { method: "PATCH", body: { key: muscle, section: "use", revision: view.revision, content: { fields: { ...view.fields, englishScript } } } });
      await refresh();
      setAdopting(null);
      setNotice(mode === "append" ? "定稿已接在你的英文解說句後面。" : "定稿已存成你的英文解說句。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未保存。");
    } finally {
      setBusy(false);
    }
  }
  const vocab = cardVocab(practices ?? []);
  async function prepareSend() {
    setSendNotice("");
    setBusy(true);
    try {
      const r = await muscleFetch<{ target: ContextTarget }>(`/api/dojo/muscles/english?card=${encodeURIComponent(muscle)}&target=1`);
      setTarget(r.target);
      setUnitId(r.target.suggestedUnitId || r.target.units[0]?.id || "");
    } catch (e) {
      setSendNotice(e instanceof Error ? e.message : "讀不到語境修習室。");
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!target || !unitId) return;
    setBusy(true);
    setSendNotice("");
    try {
      // 每一筆練習分開送（語境修習室以一次練習為一個來源）。
      const byRecord = new Map<string, string[]>();
      for (const key of selected) {
        const v = vocab.find((x) => x.key === key);
        if (v) byRecord.set(v.recordId, [...(byRecord.get(v.recordId) ?? []), key]);
      }
      const problems: string[] = [];
      for (const [recordId, keys] of byRecord) {
        const r = await muscleFetch<{ practice: EnglishPracticeRecord }>("/api/dojo/muscles/english", { method: "POST", body: { action: "send", card: muscle, recordId, unitId, keys } });
        const last = r.practice.contextRoom.find((d) => d.unitId === unitId && keys.every((k) => d.keys.includes(k)));
        if (last && last.status !== "synced") problems.push(last.error || "送出結果不明，可以再按一次。");
      }
      await load();
      setSelected([]);
      if (problems.length) setSendNotice(problems.join(" "));
      else {
        setTarget(null);
        setSendNotice("已送進語境修習室。");
      }
    } catch (e) {
      setSendNotice(e instanceof Error ? e.message : "尚未送出。");
    } finally {
      setBusy(false);
    }
  }
  const englishScript = sectionView(card, muscle, "use").fields.englishScript ?? "";
  const toggle = (key: string, on: boolean) => setSelected((list) => on ? [...list, key].slice(0, 5) : list.filter((k) => k !== key));

  return <section className="muscle-english" aria-labelledby={`muscle-english-${muscle}`}>
    <h4 id={`muscle-english-${muscle}`}>英文解說練習</h4>
    <p className="muscle-muted">把英文解說包複製到外部 AI 練習：先自己說，再逐句修改、角色扮演。練完把成果貼回這裡，每次各存一筆，不算分。</p>
    <label className="muscle-inline-label">我的英文程度 <input value={level} maxLength={80} onChange={(e) => changeLevel(e.target.value)} /></label>
    {pack
      ? <div className="muscle-form-actions">
        <button type="button" onClick={() => void copy()}>複製英文解說包</button>
        <details><summary>查看英文解說包內容</summary><pre className="muscle-pack">{pack}</pre></details>
      </div>
      : <p className="muscle-muted">這張卡還沒有內容，沒有可以練習的事實。</p>}
    <div className="muscle-field">
      <label htmlFor={`muscle-english-paste-${muscle}`}>貼回練習成果</label>
      <textarea id={`muscle-english-paste-${muscle}`} rows={5} value={pasted} onChange={(e) => { setPasted(e.target.value); setParsed(null); }} />
    </div>
    <div className="muscle-form-actions">
      <label className="muscle-inline-label">練習日期 <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <button type="button" disabled={!pasted.trim()} onClick={() => setParsed(parseEnglishReturn(pasted, entry.name))}>核對貼回內容</button>
    </div>
    {parsed && <div className="muscle-parsed">
      {parsed.problems.map((x, i) => <p role="alert" key={i}>{x}</p>)}
      {!parsed.fatal && <>
        <PracticeView p={{ schema: 1, recordType: "muscle-english-practice", owner: "", id: "preview", cardKey: muscle, practicedOn: date, level, final: parsed.final, revisions: parsed.revisions, roleplay: parsed.roleplay, vocab: parsed.vocab, raw: pasted, problems: [], contextRoom: [], createdAt: "" }} />
        <button type="button" className="primary" disabled={busy || !date} onClick={() => void save()}>{busy ? "保存中…" : "保存這次練習"}</button>
      </>}
    </div>}
    {notice && <p role="status">{notice}</p>}

    {listError && <p role="alert">練習紀錄暫時讀不到：{listError}</p>}
    {practices && practices.length > 0 && <div className="muscle-english-history">
      <p className="muscle-user-label">練習紀錄</p>
      {practices.map((p) => <details key={p.id} className="muscle-note-block">
        <summary>{p.practicedOn}・{p.level}</summary>
        <PracticeView p={p} />
        {adopting === p.id
          ? <div className="muscle-form-actions">
            <span className="muscle-muted">你的英文解說句已經有內容：</span>
            <button type="button" disabled={busy} onClick={() => void adopt(p, "replace")}>取代原本的</button>
            <button type="button" disabled={busy} onClick={() => void adopt(p, "append")}>接在後面</button>
            <button type="button" disabled={busy} onClick={() => setAdopting(null)}>取消</button>
          </div>
          : <button type="button" disabled={busy} onClick={() => englishScript.trim() ? setAdopting(p.id) : void adopt(p, "replace")}>存成我的英文解說句</button>}
      </details>)}
    </div>}

    {vocab.length > 0 && <div className="muscle-english-vocab">
      <p className="muscle-user-label">這張卡的生詞</p>
      <ul>{vocab.map((v) => {
        const single = isSingleWord(v.english);
        return <li key={v.key}>
          <label>
            <input type="checkbox" disabled={v.sent || single || (!selected.includes(v.key) && selected.length >= 5)} checked={selected.includes(v.key)} onChange={(e) => toggle(v.key, e.target.checked)} />
            <b lang="en">{v.english}</b>｜{v.chinese}
          </label>
          <small lang="en">{v.usage}</small>
          {v.sent && <small className="muscle-muted">已送進語境修習室</small>}
          {single && !v.sent && <small className="muscle-muted">單一個字，語境修習室只收片語或句子</small>}
        </li>;
      })}</ul>
      <p className="muscle-muted">一次最多選五個。按了才會送出。</p>
      {!target
        ? <button type="button" disabled={busy || !selected.length} onClick={() => void prepareSend()}>送進語境修習室</button>
        : <div className="muscle-english-target">
          <p>會送到：{target.projectTitle}</p>
          {target.fixedUnit
            ? <p>單元：{target.units[0].label}</p>
            : <label className="muscle-inline-label">單元
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                {target.units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </label>}
          <div className="muscle-form-actions">
            <button type="button" className="primary" disabled={busy || !unitId || !selected.length} onClick={() => void send()}>{busy ? "送出中…" : `確認送出 ${selected.length} 個`}</button>
            <button type="button" disabled={busy} onClick={() => setTarget(null)}>取消</button>
          </div>
        </div>}
      {sendNotice && <p role="status">{sendNotice}</p>}
    </div>}
  </section>;
}
