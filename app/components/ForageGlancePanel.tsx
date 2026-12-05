"use client";

import { useState } from "react";
import type { CaptureEntry } from "@/lib/dojo/formal";

/** 素材頁的翻閱卡：AI 從原文逐字挑出的重點句，以及可以由本人修改的主題標籤。 */
export default function ForageGlancePanel({ capture }: { capture: CaptureEntry }) {
  const [glance, setGlance] = useState(capture.glance);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!glance || (!glance.quotes.length && !glance.tags.length && !editing)) return null;

  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/dojo/forage-glance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "tags", captureId: capture.id, tags: draft.split(/[\s,，、#＃]+/).filter(Boolean) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "標籤沒有保存。");
      setGlance(body.glance); setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "標籤沒有保存。");
    } finally { setBusy(false); }
  }

  return <section className="forage-glance" aria-label="翻閱卡">
    <b>重點句</b>
    {glance.quotes.map(quote => <blockquote key={quote}>{quote}</blockquote>)}
    {glance.quotes.length > 0 && <small>由 AI 從原文逐字挑出，沒有改寫；系統已核對每一句都在原文裡。</small>}
    {!editing ? <div className="forage-glance-row">
      {glance.tags.map(tag => <span key={tag}>#{tag}</span>)}
      <small>{glance.tags.length ? (glance.tagsBy === "me" ? "你設定的主題" : "AI 貼的主題") : "還沒有主題"}</small>
      <button type="button" onClick={() => { setDraft(glance.tags.join(" ")); setEditing(true); }}>修改主題</button>
    </div> : <div className="forage-glance-row">
      <input className="field" aria-label="主題標籤" value={draft} onChange={event => setDraft(event.target.value)} placeholder="用空白分開，最多四個" />
      <button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? "保存中…" : "保存"}</button>
      <button type="button" disabled={busy} onClick={() => setEditing(false)}>取消</button>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
