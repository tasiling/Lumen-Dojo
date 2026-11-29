"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "../PracticeRouteLink";
import MarkdownBlock from "./MarkdownBlock";
import type { JobState } from "@/lib/dojo/muscleCards/import/jobs";

type Status = { job: JobState | null; chunkSize: number; report?: string | null };
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || "暫時無法處理，請稍後再試。");
  return data as T;
}
const post = (body: unknown) => call<{ job?: JobState }>("/api/dojo/muscles/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
const PHASE: Record<JobState["phase"], string> = {
  uploading: "上傳中", checking: "正在解析素材包並檢查 DB14", ready: "可以寫入", writing: "寫入中",
  stopped: "已暫停", interrupted: "寫入中斷（伺服器重新啟動）", done: "全部寫入完成", failed: "需要處理",
};

/** 肌肉教材匯入：只有解鎖本站的人能用。上傳素材包 → 看報表與 DB14 現況 → 試寫上斜方肌 → 寫入全部。 */
export default function MuscleImport() {
  const [status, setStatus] = useState<Status | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{ sent: number; total: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    try {
      setStatus(await call<Status>("/api/dojo/muscles/import"));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "讀取失敗");
    }
  }, []);
  useEffect(() => {
    let live = true;
    call<Status>("/api/dojo/muscles/import").then((s) => { if (live) setStatus(s); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []);
  const job = status?.job ?? null;
  const polling = job?.phase === "checking" || job?.phase === "writing";
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [polling, refresh]);

  async function act(body: unknown) {
    setBusy(true);
    setError("");
    try {
      await post(body);
      setReport(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失敗");
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const file = fileRef.current?.files?.[0];
    if (!file || !status) return;
    setBusy(true);
    setError("");
    try {
      const { job: started } = await post({ action: "start", fileName: file.name, size: file.size });
      const size = status.chunkSize;
      for (let i = 0; i * size < file.size; i++) {
        const piece = file.slice(i * size, Math.min(file.size, (i + 1) * size));
        for (let attempt = 0; ; attempt++) {
          try {
            await call(`/api/dojo/muscles/import?${new URLSearchParams({ jobId: started!.id, index: String(i) })}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: piece });
            break;
          } catch (e) {
            if (attempt >= 2) throw e;
          }
        }
        setUpload({ sent: Math.min(file.size, (i + 1) * size), total: file.size });
      }
      await post({ action: "finish", jobId: started!.id });
      setUpload(null);
      setReport(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "上傳失敗");
    } finally {
      setBusy(false);
    }
  }
  async function loadReport() {
    try {
      const s = await call<Status>("/api/dojo/muscles/import?report=1");
      setReport(s.report ?? "（報表已刪除）");
    } catch (e) {
      setError(e instanceof Error ? e.message : "報表讀取失敗");
    }
  }

  const canUpload = !job || job.phase === "done" || (job.phase === "failed" && job.cleaned) || job.phase === "uploading";
  const p = job?.progress;
  const resumable = job && ["stopped", "interrupted"].includes(job.phase) || (job?.phase === "failed" && !job.cleaned && job.summary);
  return <section className="screen practice-workspace muscle-import">
    <Link className="muscle-back" href="/practice/learning?learningItem=massage&tab=path">‹ 回按摩知識</Link>
    <div className="practice-record-heading">
      <span className="practice-kicker">修習所・按摩知識</span>
      <h1>肌肉教材匯入</h1>
      <p>只有解鎖本站的人能使用。素材包只在處理時暫存在伺服器，寫入全部完成或取消後就刪除；教材內容寫進 Notion，不進程式。</p>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {!status && !error && <p>讀取中…</p>}

    {status && canUpload && <section className="card muscle-import-step" aria-labelledby="import-upload">
      <h2 id="import-upload">上傳素材包</h2>
      <p className="muscle-muted">選 lumen-dojo-muscle-content.zip。上傳後先不寫入，只顯示解析報表和 DB14 現況。</p>
      <div className="muscle-form-actions">
        <input ref={fileRef} type="file" accept=".zip,application/zip" aria-label="素材包 zip 檔" disabled={busy} />
        <button type="button" className="primary" disabled={busy} onClick={() => void send()}>{busy && upload ? "上傳中…" : "上傳並檢查"}</button>
      </div>
      {upload && <p role="status">已上傳 {mb(upload.sent)} / {mb(upload.total)} MB</p>}
    </section>}

    {job && job.phase !== "uploading" && <section className="card muscle-import-step" aria-labelledby="import-status">
      <h2 id="import-status">{job.fileName}</h2>
      <p role="status"><b>{PHASE[job.phase]}</b>{job.phase === "writing" && job.scope && `（${job.scope === "trial" ? "試寫上斜方肌" : "寫入全部"}）`}</p>
      {job.error && <p role="alert">{job.error}</p>}
      {job.phase === "checking" && <p className="muscle-muted">這一步在背景進行，可以離開這頁，回來再看。</p>}

      {p && <div className="muscle-import-progress">
        <p>{p.scope === "trial" ? "試寫上斜方肌" : "寫入全部"}：已處理 {p.done} / {p.total} 筆，目前：{p.step}</p>
        <p className="muscle-muted">新建 {p.created}、更新 {p.updated}、略過（已寫過且沒變）{p.skipped}、上傳圖片 {p.uploaded}{p.archived ? `、收拾舊的匯入連結 ${p.archived}` : ""}</p>
        {p.conflicts.length > 0 && <details open><summary>沒有覆蓋的同名紀錄（{p.conflicts.length}）</summary><ul>{p.conflicts.map((c) => <li key={c}>{c}</li>)}</ul></details>}
      </div>}

      {job.summary && <div className="muscle-import-summary">
        <h3>解析報表</h3>
        <ul className="muscle-import-counts">{Object.entries(job.summary).map(([k, v]) => <li key={k}>{k} {v}</li>)}</ul>
        {job.problems?.length ? <><p role="alert">報表裡有問題，處理之前不能寫入：</p><ul>{job.problems.map((x) => <li key={x}>{x}</li>)}</ul></> : <p className="muscle-muted">解析沒有問題。</p>}
        {!job.cleaned && <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open && report === null) void loadReport(); }}>
          <summary>完整報表（逐行連結、每張卡的層、對不到卡的名稱）</summary>
          {report === null ? <p className="muscle-muted">讀取中…</p> : <MarkdownBlock className="muscle-import-report" markdown={report} />}
        </details>}
      </div>}

      {job.check && <div className="muscle-import-check">
        <h3>DB14 現況檢查</h3>
        <p><b>不會覆蓋你手填的內容。</b>匯入只寫教材專用的紀錄；你在卡上填的欄位、型態卡筆記、手動建立的連結都不會碰。同名但不是匯入建立的紀錄也不會覆蓋，會列出來。</p>
        <ul>
          <li>你填過內容的肌肉卡：{job.check.userCards.length ? job.check.userCards.map((c) => `${c.name}（${c.sections.join("、")}）`).join("；") : "沒有"}</li>
          {job.check.orphanUserCards.length > 0 && <li>目錄已移除、但 DB14 還有紀錄的卡（保留不刪）：{job.check.orphanUserCards.join("、")}</li>}
          <li>你建立的型態卡紀錄：{job.check.userPatternCount}；手動建立的連結：{job.check.manualLinkCount}</li>
          {job.check.staleImportLinks > 0 && <li>上次匯入建立、這次不再產生的連結：{job.check.staleImportLinks}（寫入全部時會收起來）</li>}
        </ul>
        <table className="muscle-import-table">
          <thead><tr><th scope="col">種類</th><th scope="col">這次</th><th scope="col">已有</th><th scope="col">沒變</th><th scope="col">會更新</th><th scope="col">會新建</th><th scope="col">不覆蓋</th></tr></thead>
          <tbody>{job.check.kinds.map((k) => <tr key={k.label}><th scope="row">{k.label}</th><td>{k.planned}</td><td>{k.existing}</td><td>{k.same}</td><td>{k.willUpdate}</td><td>{k.willCreate}</td><td>{k.conflicts.length}</td></tr>)}</tbody>
        </table>
        {job.check.kinds.some((k) => k.willUpdate) && <p className="muscle-muted">「會更新」是匯入先前寫的教材紀錄、內容和這次素材包不同；如果你曾直接在 Notion 改過這些紀錄，那些修改會被素材包的內容取代。</p>}
        {job.check.kinds.some((k) => k.conflicts.length) && <details><summary>不覆蓋的同名紀錄</summary><ul>{job.check.kinds.flatMap((k) => k.conflicts).map((c) => <li key={c}>{c}</li>)}</ul></details>}
      </div>}

      <div className="muscle-form-actions muscle-import-actions">
        {(job.phase === "ready" || resumable) && !job.problems?.length && <>
          <button type="button" className={job.trialDone ? "" : "primary"} disabled={busy} onClick={() => void act({ action: "write", scope: "trial" })}>
            {job.phase !== "ready" && job.scope === "trial" ? "繼續試寫上斜方肌" : job.trialDone ? "再試寫一次上斜方肌" : "試寫上斜方肌"}
          </button>
          <button type="button" className={job.trialDone ? "primary" : ""} disabled={busy || !job.trialDone} onClick={() => void act({ action: "write", scope: "all" })}>
            {job.phase !== "ready" && job.scope === "all" ? "繼續寫入全部" : "寫入全部"}
          </button>
        </>}
        {job.phase === "writing" && <button type="button" disabled={busy} onClick={() => void act({ action: "stop" })}>暫停</button>}
        {job.phase === "failed" && !job.cleaned && !job.summary && <button type="button" disabled={busy} onClick={() => void act({ action: "recheck" })}>重新檢查</button>}
        {job.phase !== "writing" && job.phase !== "checking" && !job.cleaned && <button type="button" disabled={busy} onClick={() => { if (window.confirm("取消並刪除伺服器上的暫存？已寫進 Notion 的紀錄不受影響。")) void act({ action: "cancel" }); }}>取消並刪除暫存</button>}
      </div>
      {job.trialDone && job.phase === "ready" && <p className="muscle-muted">試寫完成。請先<Link href="/practice/learning?learningItem=massage&tab=path&path=shoulder&muscle=upper-trapezius">打開上斜方肌卡片</Link>確認三層、三分頁、圖片、局部視窗都正確，再按「寫入全部」。</p>}
      {(job.phase === "stopped" || job.phase === "interrupted") && <p className="muscle-muted">重按按鈕會從還沒寫的地方接續，已寫過的會略過，不會重複。</p>}
      {job.phase === "done" && <p>素材包與報表已從伺服器刪除。可以到<Link href="/dao/muscles">肌肉知識網絡</Link>或<Link href="/practice/learning?learningItem=massage&tab=path">按摩知識的學習路徑</Link>看結果。</p>}
    </section>}
  </section>;
}
