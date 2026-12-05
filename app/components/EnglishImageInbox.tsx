"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { autoUnitStatusLabel } from "@/lib/dojo/englishImageAutoUnitPlan";
import {
  englishImageRouteLabel,
  type EnglishImageEntry,
  type EnglishImageLearningRoute,
  type EnglishImageRoute,
  type EnglishImageStatus,
  type GameLearningMode,
  type GameLearningScreen,
} from "@/lib/dojo/englishImage";
import {
  englishImageStageLabel,
  filterAndSortEnglishImages,
  type EnglishImageSort,
  type EnglishImageStage,
} from "@/lib/dojo/englishImageInboxView";
import { PERMANENT_FOCUS_DECKS, type RoutingResults } from "@/lib/dojo/englishImageRouting";
import UnitArrangementDialog from "./UnitArrangementDialog";
import ForageTabs from "./ForageTabs";
import {ENGLISH_DETAIL_TABS, forageLaunch, wordSlots} from "@/lib/dojo/forageUi";

async function fetchResult<T>(url: string, options: RequestInit): Promise<T> {
  return json<T>(await fetch(url, options));
}

async function json<T>(response: Response): Promise<T> {
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((result as { error?: string }).error ?? `操作失敗（${response.status}）`);
  return result as T;
}

const PAGE_SIZE = 20;
const ROUTES: { key: "all" | EnglishImageLearningRoute; label: string }[] = [
  { key: "all", label: "全部類別" }, { key: "game", label: "遊戲英文" }, { key: "daily", label: "英文日常" }, { key: "field", label: "現場經歷" }, { key: "video", label: "影音／逐字稿" },
  { key: "classroom", label: "課堂／工作回收" }, { key: "reading", label: "閱讀內容" },
];
const STATUS_TABS: { key: "inbox" | "organized" | "all"; label: string }[] = [
  { key: "inbox", label: "待處理" }, { key: "organized", label: "已完成" }, { key: "all", label: "全部" },
];
const STAGES: { key: EnglishImageStage; label: string }[] = [
  { key: "all", label: "全部階段" }, { key: "classification", label: "待分類" }, { key: "analysis", label: "待分析" },
  { key: "dispatch", label: "待挑選／派送" }, { key: "error", label: "處理異常" },
];

function completionWarnings(entry: EnglishImageEntry): string[] {
  const failed = entry.vocabForgeSyncStates.filter((item) => item.status === "failed").length;
  const pending = entry.vocabForgeSyncStates.filter((item) => item.status === "pending_sync").length;
  return [failed ? `${failed} 個 VocabForge 單字同步失敗` : "", pending ? `${pending} 個 VocabForge 單字尚待確認` : "", entry.analysisStatus === "failed" ? "AI 分析仍為失敗狀態" : ""].filter(Boolean);
}

function englishRecordLabel(entry: EnglishImageEntry): string {
  const route = entry.route;
  if (route === "game") return entry.gameLearning?.kind === "story" ? "遊戲劇情／對白" : "遊戲英文筆記";
  if (route === "classroom") return "課堂回答整理";
  if (route === "reading") return "英文閱讀摘要";
  return "英文事件紀錄";
}

function GameScreenLesson({ screen }: { screen: GameLearningScreen }) {
  return <section className="english-image-section-body" aria-label={`第 ${screen.index} 張圖解`}>
    <h4>圖 {screen.index}｜{screen.title}</h4>
    {screen.labels.length > 0 && <ul>{screen.labels.map((label, i) =>
      <li key={i}><strong lang="en">{label.text}</strong>{label.meaning && ` — ${label.meaning}`}</li>
    )}</ul>}
    {screen.kind === "interface" && <>
      {screen.operation && <p><b>操作</b>　{screen.operation}</p>}
      {screen.restriction && <p><b>限制</b>　{screen.restriction}</p>}
      {screen.consequence && <p><b>可能結果</b>　{screen.consequence}</p>}
    </>}
    {screen.evidence && <p><b>畫面原文</b>　<q lang="en">{screen.evidence}</q></p>}
    {screen.unit && <p><b>學習主題</b>　{screen.unit}</p>}
  </section>;
}

function analysisLabel(entry: EnglishImageEntry): string {
  if (entry.analysisStatus === "completed") return "AI 已完成";
  if (entry.analysisStatus === "needs-review") return "需要確認";
  if (entry.analysisStatus === "processing") return "分析中";
  if (entry.analysisStatus === "failed") return "分析失敗";
  return "尚未分析";
}

function contextRoomCopy(entry: EnglishImageEntry) {
  const route = entry.route;
  if (route === "game" && (entry.gameLearning?.kind === "interface" || entry.gameLearning?.kind === "mixed")) {
    return { heading: "建立遊戲學習單元", materialLabel: "遊戲名稱", materialPlaceholder: "作品名稱", eventLabel: "這次學習主題", eventPlaceholder: "例如：讀懂職位的任職資格" };
  }
  if (route === "classroom") return { heading: "建立課堂練習", materialLabel: "課堂／主題", materialPlaceholder: "例如：英文課堂・工作描述", eventLabel: "這次課堂任務", eventPlaceholder: "例如：使用三種時態介紹工作" };
  if (route === "video") return { heading: "加入影音素材", materialLabel: "影片／節目", materialPlaceholder: "作品名稱", eventLabel: "片段", eventPlaceholder: "集數或時間碼" };
  if (route === "game") return { heading: "建立遊戲事件", materialLabel: "素材專案／遊戲名稱", materialPlaceholder: "例如：Animal Crossing", eventLabel: "這次事件名稱", eventPlaceholder: "例如：評論角色的穿搭" };
  if (route === "reading") return { heading: "加入閱讀批次", materialLabel: "素材專案／書名或文章", materialPlaceholder: "例如：Magic Tree House #1", eventLabel: "本次章節／閱讀範圍", eventPlaceholder: "例如：Chapter 1–2" };
  return { heading: "建立生活情境", materialLabel: "生活情境／主題", materialPlaceholder: "例如：按摩工作英文", eventLabel: "這次事件名稱", eventPlaceholder: "例如：提醒客人注意腳部水泡" };
}

type ContextCandidate = { key: string; text: string; meaning: string; usage: string; kind: "chunk" | "pattern" | "repair" | "usage" };
type ContextUnit = { id: string; label: string; learningGoal: string; status: string; position: number };
type ContextProject = { id: string; type: string; title: string; batchCount: number; latestBatchLabel: string; units: ContextUnit[] };
type ContextCapability = { mode: "v2" | "v1"; supportsExistingUnit: boolean; imageProxyReady: boolean };
type ContextDispatchDraft = { entryId: string; contractMode: "v2" | "v1"; projectMode: "create" | "existing"; materialId: string; materialTitle: string; projectType: string; unitMode: "create" | "existing"; unitId: string; eventTitle: string; crossTypeConfirmed: boolean; candidateKeys: string[]; candidates: ContextCandidate[]; projects: ContextProject[]; capability: ContextCapability };
type VocabCandidate = { key: string; expression: string; meaning: string; origin: "source" | "extension"; recommendationReason: string; sourceSentence: string; usage: { sentence: string; translation: string; provenance: string }; usageIssues: string[] };
type VocabBook = { name: string; count: number; source: "postgres" | "notion"; updatedAt: string; countDefinition: "focus_deck_membership" };
type VocabDispatchDraft = { entryId: string; sourceName: string; focusDecks: string[]; candidateKeys: string[]; candidates: VocabCandidate[]; exportedKeys: string[]; syncStates: { key: string; status: "pending_sync" | "synced" | "already_exists" | "failed"; lastError: string }[]; books: VocabBook[] };

const CONTEXT_KIND_LABEL: Record<ContextCandidate["kind"], string> = { chunk: "片語／語塊", pattern: "句型", repair: "修復策略", usage: "用法／語氣" };

function EnglishImageAsset({ entry, index, variant }: { entry: EnglishImageEntry; index: number; variant: "thumbnail" | "full" }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = `/api/dojo/english-images/image?id=${encodeURIComponent(entry.id)}&index=${index}&retry=${attempt}`;
  const retry = () => { setLoaded(false); setFailed(false); setAttempt((value) => value + 1); };
  return <div className={`english-image-asset ${variant}`}>
    {!loaded && !failed && <span className="english-image-loading">圖片載入中…</span>}
    {failed ? <div className="english-image-load-error"><span>圖片載入失敗</span>{variant === "thumbnail" ? <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); retry(); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); retry(); } }}>重試</span> : <button onClick={retry}>重試</button>}</div> : <Image key={`${entry.id}-${index}-${attempt}`} src={src} alt={`${entry.title} ${index + 1}`} width={variant === "thumbnail" ? 320 : 1200} height={variant === "thumbnail" ? 220 : 900} sizes={variant === "thumbnail" ? "(max-width: 520px) 104px, 140px" : "(max-width: 720px) 100vw, 720px"} loading="lazy" unoptimized={variant === "full"} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
  </div>;
}

/** Says in one place whether this source already has a learning unit, and offers the next step. */
function AutoUnitStatus({ entry, busy, onBuild }: { entry: EnglishImageEntry; busy: boolean; onBuild: (projectTitle?: string) => void }) {
  const [projectTitle, setProjectTitle] = useState("");
  const auto = entry.contextRoomAuto;
  const notReady = entry.route === "pending" || (entry.analysisStatus !== "completed" && entry.analysisStatus !== "needs-review");
  const built = auto?.status === "built" || (!auto && entry.contextRoomStatus === "synced" && Boolean(entry.contextRoomExport));
  return <div className={`english-image-auto-unit ${built ? "is-built" : auto ? "is-waiting" : ""}`} role="status">
    <small>語境修習室・學習單元</small>
    <b>{built ? "✓ " : ""}{autoUnitStatusLabel(entry)}</b>
    {auto?.status === "built" && <p>學習專案：{auto.projectTitle}（{auto.projectReused ? "既有專案" : "新建立"}）・{auto.unitReused ? "併入既有單元" : "新建立的單元"}・收進 {auto.expressionCount} 個表達</p>}
    {auto?.status === "built" && auto.reason && <p>安排理由：{auto.reason}</p>}
    {auto?.status === "failed" && <p>原因：{auto.error}</p>}
    {auto?.status === "needs-source" && <label>這組素材屬於哪個學習專案？<input className="field" value={projectTitle} placeholder="例如：Dragon Quest V、按摩工作英文" onChange={(event) => setProjectTitle(event.target.value)}/></label>}
    <div className="english-image-actions">
      {built && entry.contextRoomUrl && <a className="button-link" href={entry.contextRoomUrl} target="_blank" rel="noreferrer">開啟學習單元 ↗</a>}
      {!built && <button className="primary" disabled={busy || notReady || (auto?.status === "needs-source" && !projectTitle.trim())} onClick={() => onBuild(projectTitle)}>{busy ? "建立中…" : auto?.status === "failed" ? "再試一次建立單元" : "自動建立學習單元"}</button>}
    </div>
    {notReady && <p>完成素材分類與 AI 分析後才能建立學習單元。</p>}
  </div>;
}

function DispatchBadges({ entry }: { entry: EnglishImageEntry }) {
  const failures = entry.vocabForgeSyncStates.filter((item) => item.status === "failed").length;
  const destinations = entry.contextRoomLinks.filter((link) => link.status === "synced").length || (entry.contextRoomExport ? 1 : 0);
  return <div className="english-image-destinations"><span>{entry.attachments.length} 張圖片</span>{entry.status === "organized" && <span className="is-organized">✓ 已完成整理</span>}<span>{entry.vocabForgeExports.length ? `VF 已同步 ${entry.vocabForgeExports.length} 字` : "VF 尚未派送"}</span>{entry.contextRoomAuto?.status === "failed" || entry.contextRoomAuto?.status === "needs-source" ? <span className="is-error">{autoUnitStatusLabel(entry)}</span> : entry.contextRoomStatus !== "synced" || !entry.contextRoomUrl ? <span>尚未建立學習單元</span> : <a className="is-built" href={entry.contextRoomUrl} target="_blank" rel="noreferrer">✓ {autoUnitStatusLabel(entry)}{destinations > 1 ? `（共 ${destinations} 個目的地）` : ""} ↗</a>}{failures > 0 && <span className="is-error">同步失敗 {failures} 字</span>}</div>;
}

export default function EnglishImageInbox() {
  const [entries, setEntries] = useState<EnglishImageEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]["key"]>("inbox");
  const [routeFilter, setRouteFilter] = useState<(typeof ROUTES)[number]["key"]>("all");
  const [stageFilter, setStageFilter] = useState<EnglishImageStage>("all");
  const [sort, setSort] = useState<EnglishImageSort>("captured-desc");
  const [query, setQuery] = useState("");
  const [visibleWindow, setVisibleWindow] = useState({ key: "", count: PAGE_SIZE });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [arrangementOpen, setArrangementOpen] = useState(false);
  const [detailTab,setDetailTab]=useState("images");
  const [dispatchStep,setDispatchStep]=useState("words");
  const [manualUsage,setManualUsage]=useState<{key:string;usage:string;translation:string}|null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<EnglishImageEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [contextDraft, setContextDraft] = useState<ContextDispatchDraft | null>(null);
  const [vocabDraft, setVocabDraft] = useState<VocabDispatchDraft | null>(null);
  const [routingSourceName, setRoutingSourceName] = useState("");
  const [routingTargets, setRoutingTargets] = useState({ context: true, vocab: true });
  const [routingResults, setRoutingResults] = useState<RoutingResults | null>(null);
  const deepLinkOpened = useRef(false);
  const [completionPromptId, setCompletionPromptId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [deepLinkMessage, setDeepLinkMessage] = useState("");
  const [targetEntryId, setTargetEntryId] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await json<{ entries: EnglishImageEntry[] }>(await fetch("/api/dojo/english-images", { cache: "no-store" }));
      setEntries(result.entries);
      const launch=forageLaunch(window.location.search);
      setStageFilter(launch.stage as EnglishImageStage);
      const requestedId = launch.id;
      setTargetEntryId(requestedId);
      if (requestedId) {
        const target = result.entries.find((entry) => entry.id === requestedId);
        if (target) { setSelectedEntryId(target.id); setCurrentImageIndex(0); setDeepLinkMessage("已開啟指定素材；不受目前篩選與分頁影響。"); }
        else setDeepLinkMessage("找不到 LINE 指定的英文素材；它可能已被移除，或連結已失效。");
      }
    }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); }
    finally { setLoaded(true); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  const counts = useMemo(() => ({ inbox: entries.filter((entry) => entry.status === "inbox").length, organized: entries.filter((entry) => entry.status === "organized").length, all: entries.length }), [entries]);
  const filtered = useMemo(() => filterAndSortEnglishImages(entries, { status: statusFilter, route: routeFilter, stage: stageFilter, query, sort }), [entries, query, routeFilter, sort, stageFilter, statusFilter]);
  const listFilterKey = `${statusFilter}|${routeFilter}|${stageFilter}|${sort}|${query.normalize("NFKC").trim().toLocaleLowerCase()}`;
  const visibleCount = visibleWindow.key === listFilterKey ? visibleWindow.count : PAGE_SIZE;
  const shown = filtered.slice(0, visibleCount);
  const selectedEntry = selectedEntryId ? entries.find((entry) => entry.id === selectedEntryId) ?? null : null;

  function replaceEntries(updated: EnglishImageEntry[]) { const byId = new Map(updated.map((entry) => [entry.id, entry])); setEntries((old) => old.map((entry) => byId.get(entry.id) ?? entry)); }
  function setVisibleCount(update: (current: number) => number) { setVisibleWindow({ key: listFilterKey, count: update(visibleCount) }); }
  function openEntry(entry: EnglishImageEntry) { setManualUsage(null);setDetailTab("images"); setDispatchStep("words"); setSelectedEntryId(entry.id); setCurrentImageIndex(0); setEditing(null); setDraft(null); setContextDraft(null); setVocabDraft(null); setError(""); setNotice(""); window.requestAnimationFrame(() => document.getElementById("english-image-detail")?.scrollIntoView({ behavior: "smooth", block: "start" })); }
  function closeEntry() { setSelectedEntryId(null); setEditing(null); setDraft(null); setContextDraft(null); setVocabDraft(null); setCompletionPromptId(null); }

  async function buildUnit(entry: EnglishImageEntry, projectTitle = "") {
    setBusy(entry.id); setError(""); setNotice("");
    try {
      const result = await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: "autoUnit", projectTitle }) }));
      replaceEntries([result.entry]);
      const auto = result.entry.contextRoomAuto;
      if (auto?.status === "built") setNotice(`已${auto.unitReused ? "併入既有" : "建立新的"}學習單元「${auto.unitTitle}」，位於學習專案「${auto.projectTitle}」。`);
      else setError(auto?.status === "needs-source" ? "還無法判斷這組素材屬於哪個學習專案，請在下方輸入專案名稱。" : auto?.error || "學習單元尚未建立");
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  async function setEntryStatus(entry: EnglishImageEntry, status: EnglishImageStatus) {
    if (status === "organized") { const warnings = completionWarnings(entry); if (warnings.length && !window.confirm(`這筆素材仍有以下狀態：\n• ${warnings.join("\n• ")}\n\n仍要完成本次整理嗎？錯誤紀錄會完整保留，也不會自動重試。`)) return; }
    setBusy(entry.id); setError(""); setNotice("");
    try { const result = await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: "setStatus", status }) })); replaceEntries([result.entry]); setSelectedIds((old) => old.filter((id) => id !== entry.id)); setCompletionPromptId(null); setNotice(status === "organized" ? "已完成本次整理；原圖、分析與派送紀錄均已保留。" : "已重新開啟整理；既有資料均已保留。"); }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  async function markReviewed(entry: EnglishImageEntry) {
    setBusy(entry.id); setError("");
    try {
      const result = await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: "markReviewed" }) }));
      setEntries(current => current.map(item => item.id === result.entry.id ? result.entry : item));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "沒有標示成功。"); }
    finally { setBusy(null); }
  }

  async function batchComplete() {
    const selected = entries.filter((entry) => selectedIds.includes(entry.id) && entry.status === "inbox"); if (!selected.length) return;
    const warningCount = selected.filter((entry) => completionWarnings(entry).length > 0).length; const warningCopy = warningCount ? `\n其中 ${warningCount} 筆仍有同步待確認或錯誤；紀錄會保留且不會自動重試。` : "";
    if (!window.confirm(`確定將選取的 ${selected.length} 筆素材標記為完成整理嗎？${warningCopy}\n此操作只更新整理狀態。`)) return;
    setBusy("batch"); setError(""); setNotice("");
    try { const result = await json<{ entries: EnglishImageEntry[]; failures: { id: string; error: string }[]; succeeded: number; failed: number }>(await fetch("/api/dojo/english-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "batchSetStatus", ids: selected.map((entry) => entry.id), status: "organized" }) })); replaceEntries(result.entries); const succeededIds = new Set(result.entries.map((entry) => entry.id)); setSelectedIds((old) => old.filter((id) => !succeededIds.has(id))); setNotice(`批次完成：成功 ${result.succeeded} 筆，失敗 ${result.failed} 筆。`); if (result.failures.length) setError(result.failures.map((item) => `${item.id}：${item.error}`).join("；")); }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  async function save(analyzeAfterSave = false) {
    if (!draft) return; setBusy(draft.id); setError("");
    try { const result = await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: draft.id, entry: draft }) })); let saved = result.entry; if (analyzeAfterSave && saved.route !== "pending") saved = (await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: saved.id, action: "analyze" }) }))).entry; replaceEntries([saved]); setEditing(null); setDraft(null); }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  async function action(entry: EnglishImageEntry, name: "analyze" | "moveToCapture") {
    if (name === "analyze" && entry.analysisAttempts > 0 && !window.confirm("重新分析會再次使用 API 額度，確定要繼續嗎？")) return;
    if (name === "moveToCapture" && !window.confirm("確定將這張英文影像轉成一般野採素材？原圖與已產生的文字仍會保留。")) return;
    setBusy(entry.id); setError("");
    try { const result = await json<{ entry?: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: name }) })); if (name === "moveToCapture") { setEntries((old) => old.filter((item) => item.id !== entry.id)); closeEntry(); } else if (result.entry) replaceEntries([result.entry]); }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  async function routeAndAnalyze(entry: EnglishImageEntry, route: EnglishImageLearningRoute, gameLearningMode?: GameLearningMode) {
    if (entry.analysisAttempts > 0 && !window.confirm("這張圖片曾經分析過；再次執行會使用 API 額度，確定要繼續嗎？")) return;
    setBusy(entry.id); setError("");
    try { const result = await json<{ entry: EnglishImageEntry }>(await fetch("/api/dojo/english-images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: "routeAndAnalyze", route, gameLearningMode }) })); replaceEntries([result.entry]); }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); } finally { setBusy(null); }
  }

  const openUnifiedDispatch = useCallback(async (entry: EnglishImageEntry, target: "context" | "vocab" | "both" = "both") => {
    setDetailTab("dispatch");setDispatchStep(target==="context"?"context":"words");
    setBusy(entry.id); setError(""); setRoutingResults(null); setRoutingSourceName(entry.vocabForgeDraft.sourceName || entry.sourceLabel || entry.title);
    setRoutingTargets({ context: target !== "vocab", vocab: target !== "context" });
    // A disconnected receiver must not prevent configuring the other destination.
    const [contextResult, vocabResult] = await Promise.allSettled([
      fetchResult<{ candidates: ContextCandidate[]; projects: ContextProject[]; capability: ContextCapability; defaults: { materialId: string; materialTitle: string; eventTitle: string; unitId: string } }>(`/api/dojo/english-images/context-room?id=${encodeURIComponent(entry.id)}`, { cache: "no-store" }),
      fetchResult<{ candidates: VocabCandidate[]; books: VocabBook[]; exports: { key: string }[]; syncStates: VocabDispatchDraft["syncStates"]; defaults: { sourceName: string; focusDecks: string[]; selectedKeys: string[] } }>(`/api/dojo/english-images/vocabforge?id=${encodeURIComponent(entry.id)}`, { cache: "no-store" }),
    ]);
    if (contextResult.status === "fulfilled") {
      const result = contextResult.value;
      const project = result.projects.find(item => item.id === result.defaults.materialId);
      const unit = project?.units.find(item => item.id === result.defaults.unitId && item.status === "active");
      setContextDraft({ entryId: entry.id, projectMode: project ? "existing" : "create", materialId: project?.id || "", materialTitle: project?.title || result.defaults.materialTitle, projectType: project?.type || "", unitMode: unit ? "existing" : "create", unitId: unit?.id || "", eventTitle: unit?.label || result.defaults.eventTitle, crossTypeConfirmed: false, candidateKeys: result.candidates.map(item => item.key).slice(0, 3), ...(entry.contextRoomDispatchDraft || {}), contractMode: result.capability.mode, candidates: result.candidates, projects: result.projects, capability: result.capability });
    } else setContextDraft(null);
    if (vocabResult.status === "fulfilled") {
      const result = vocabResult.value;
      const exportedKeys = result.exports.map(item => item.key);
      setVocabDraft({ entryId: entry.id, sourceName: result.defaults.sourceName, focusDecks: result.defaults.focusDecks, candidateKeys: result.defaults.selectedKeys.filter(key => !exportedKeys.includes(key) && result.candidates.some(item => item.key === key)), candidates: result.candidates, exportedKeys, syncStates: result.syncStates, books: result.books });
    } else setVocabDraft(null);
    setRoutingTargets({ context: target !== "vocab" && contextResult.status === "fulfilled" && contextResult.value.capability.mode === "v2", vocab: target !== "context" && vocabResult.status === "fulfilled" });
    const errors = [contextResult.status === "rejected" ? `語境修習室：${String(contextResult.reason)}` : "", vocabResult.status === "rejected" ? `VF：${String(vocabResult.reason)}` : ""].filter(Boolean);
    if (errors.length) setError(errors.join("；"));
    setBusy(null);
  }, []);

  useEffect(() => {
    if (!loaded || deepLinkOpened.current) return;
    const params = new URLSearchParams(window.location.search);
    const target = params.get("dispatch");
    const entry = entries.find(item => item.id === params.get("englishImageId"));
    if (!entry || (target !== "both" && target !== "context" && target !== "vocab")) return;
    deepLinkOpened.current = true;
    const timer = window.setTimeout(() => void openUnifiedDispatch(entry, target), 0);
    return () => window.clearTimeout(timer);
  }, [loaded, entries, openUnifiedDispatch]);

  async function sendUnifiedDispatch(entry: EnglishImageEntry) {
    setBusy(entry.id); setError("");
    const sourceName = routingSourceName;
    try {
      const result = await json<{ entry: EnglishImageEntry; results: RoutingResults }>(await fetch("/api/dojo/english-images/dispatch", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          id: entry.id, sourceName,
          context: routingTargets.context ? contextDraft : undefined,
          vocab: routingTargets.vocab && vocabDraft ? { focusDecks: vocabDraft.focusDecks, selectedKeys: vocabDraft.candidateKeys } : undefined,
        }),
      }));
      replaceEntries([result.entry]);
      setRoutingResults(previous => previous ? {
        context: result.results.context.status === "not-selected" ? previous.context : result.results.context,
        vocab: result.results.vocab.status === "not-selected" ? previous.vocab : result.results.vocab,
      } : result.results);
      setRoutingTargets({ context: ["failed", "partial"].includes(result.results.context.status), vocab: ["failed", "partial"].includes(result.results.vocab.status) });
      setVocabDraft(old => old ? { ...old, exportedKeys: result.entry.vocabForgeExports.map(item => item.key), syncStates: result.entry.vocabForgeSyncStates, candidateKeys: old.candidateKeys.filter(key => !result.entry.vocabForgeExports.some(item => item.key === key)) } : old);
      const failures = [result.results.context, result.results.vocab].filter(item => item.status === "failed" || item.status === "partial");
      if (!failures.length) setCompletionPromptId(entry.id);
      else setError(failures.map(item => item.error).join("；"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      // Refresh durable receipts after an unknown HTTP outcome; do not auto-retry.
      try {
        const fresh = await fetchResult<{ entries: EnglishImageEntry[] }>("/api/dojo/english-images", { cache: "no-store" });
        setEntries(fresh.entries);
        const updated = fresh.entries.find(item => item.id === entry.id);
        if (updated) {
          const contextReceived = routingTargets.context && updated.contextRoomLinks.some(link => link.status === "synced" && !entry.contextRoomLinks.some(previous => previous.dispatchId === link.dispatchId && previous.status === "synced" && previous.dispatchedAt === link.dispatchedAt));
          const remainingKeys = vocabDraft?.candidateKeys.filter(key => !updated.vocabForgeExports.some(item => item.key === key)) || [];
          const vocabReceived = routingTargets.vocab && remainingKeys.length === 0;
          setRoutingTargets({ context: routingTargets.context && !contextReceived, vocab: routingTargets.vocab && !vocabReceived });
          setRoutingResults(previous => ({
            context: contextReceived ? { status: "received", error: "" } : previous?.context || { status: routingTargets.context ? "failed" : "not-selected", error: "結果待確認，請重試" },
            vocab: vocabReceived ? { status: "received", error: "" } : previous?.vocab || { status: routingTargets.vocab ? "failed" : "not-selected", error: "結果待確認，請重試" },
          }));
          setVocabDraft(old => old ? { ...old, exportedKeys: updated.vocabForgeExports.map(item => item.key), syncStates: updated.vocabForgeSyncStates, candidateKeys: remainingKeys } : old);
        }
      } catch { /* Keep the original error and exact draft for a manual retry. */ }
    } finally { setBusy(null); }
  }

  async function rewriteLearningUsages(entry: EnglishImageEntry) {
    if (!vocabDraft?.candidateKeys.length || !window.confirm("重製所選單字的短例句會使用 AI 額度。原始截圖與 OCR 保留，確認繼續嗎？")) return;
    setBusy(entry.id); setError("");
    try {
      const result = await fetchResult<{ entry: EnglishImageEntry; candidates: VocabCandidate[] }>("/api/dojo/english-images/vocabforge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id, action: "rewriteUsages", candidateKeys: vocabDraft.candidateKeys }) });
      replaceEntries([result.entry]);
      setVocabDraft(old => old ? { ...old, candidates: result.candidates } : old);
      setNotice("短例句與中文翻譯已重製，請預覽後確認送出。");
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); }
    finally { setBusy(null); }
  }

  async function saveManualUsage(entry:EnglishImageEntry){if(!manualUsage)return;setBusy(entry.id);setError("");try{const result=await json<{entry:EnglishImageEntry;candidates:VocabCandidate[]}>(await fetch("/api/dojo/english-images/vocabforge",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:entry.id,action:"saveUsage",...manualUsage})}));replaceEntries([result.entry]);setVocabDraft(old=>old?{...old,candidates:result.candidates}:old);setManualUsage(null);setNotice("已保存手動整理的例句與翻譯，原文與接收紀錄保留。");}catch(caught){setError(caught instanceof Error?caught.message:String(caught));}finally{setBusy(null);}}

  function renderVocabDispatch(entry: EnglishImageEntry) {
    if (vocabDraft?.entryId !== entry.id) return null;
    return <div className="english-image-vocab-dispatch"><div className="english-image-context-head"><div><small>VocabForge</small><h5>挑選要記住的單字</h5></div></div><fieldset><legend>常駐豆倉（最多兩個）</legend>{vocabDraft.books.filter(book => PERMANENT_FOCUS_DECKS.includes(book.name as typeof PERMANENT_FOCUS_DECKS[number])).map(book => { const checked = vocabDraft.focusDecks.includes(book.name); return <label className="english-image-context-choice" key={book.name}><input type="checkbox" checked={checked} disabled={!checked && vocabDraft.focusDecks.length >= 2} onChange={event => setVocabDraft({ ...vocabDraft, focusDecks: event.target.checked ? [...vocabDraft.focusDecks, book.name] : vocabDraft.focusDecks.filter(name => name !== book.name) })} /><span>{book.name}（{book.count}）</span></label>; })}</fieldset><p className="muted-note">作品名稱保留為來源，不會建立新豆倉。</p><p className="muted-note">{vocabDraft.books[0]?.source === "postgres" ? "數量是 VocabForge PostgreSQL 正式詞庫的豆倉歸屬；同一個字可同時計入多個豆倉。" : "目前由 Notion 備援計算豆倉歸屬；正式存在仍以 VocabForge 接收結果為準。"}</p><fieldset><legend>選擇真正想複習的單字（每筆素材最多 5 字）</legend>{vocabDraft.candidates.length === 0 ? <p className="muted-note">目前沒有可派送的單一英文單字。</p> : vocabDraft.candidates.map((candidate) => { const exported = vocabDraft.exportedKeys.includes(candidate.key); const syncState = vocabDraft.syncStates.find((item) => item.key === candidate.key); const checked = vocabDraft.candidateKeys.includes(candidate.key); const remaining = wordSlots(vocabDraft.exportedKeys); return <div key={candidate.key}><label className={`english-image-context-choice ${exported ? "is-exported" : ""}`} key={candidate.key}><input type="checkbox" checked={checked || exported} disabled={exported || (!checked && vocabDraft.candidateKeys.length >= remaining)} onChange={(event) => setVocabDraft({ ...vocabDraft, candidateKeys: event.target.checked ? [...vocabDraft.candidateKeys, candidate.key] : vocabDraft.candidateKeys.filter((key) => key !== candidate.key) })} /><span><small>{exported ? "已同步" : syncState?.status === "failed" ? "同步失敗・可重試" : syncState?.status === "pending_sync" ? "等待確認" : candidate.origin === "extension" ? "延伸推薦・非原文" : "原素材候選"}</small><b>{candidate.expression}</b>{candidate.meaning && <em>{candidate.meaning}</em>}{candidate.recommendationReason && <i>{candidate.recommendationReason}</i>}{candidate.sourceSentence && <details><summary>原始遇見句</summary><p>{candidate.sourceSentence}</p></details>}<p><b>學習例句</b> {candidate.usage.sentence || "尚未製作"}</p><p>{candidate.usage.translation || "尚無中文翻譯"}</p><small>{candidate.usage.provenance === "source" ? "取自原文" : candidate.usage.provenance === "generated" ? "另製學習句" : "來源待確認"}</small>{!exported && candidate.usageIssues.length > 0 && <em>待修正：{candidate.usageIssues.join("、")}</em>}{syncState?.status === "failed" && syncState.lastError && <i>{syncState.lastError}</i>}</span></label>{!exported&&<button type="button" onClick={()=>setManualUsage({key:candidate.key,usage:candidate.usage.sentence,translation:candidate.usage.translation})}>補上／修改例句</button>}</div>; })}</fieldset>{manualUsage&&<section className="forage-manual-usage"><h4>手動整理學習例句</h4><label>英文例句<textarea aria-label="英文例句" className="field" value={manualUsage.usage} onChange={event=>setManualUsage({...manualUsage,usage:event.target.value})}/></label><label>對應中文翻譯<textarea aria-label="對應中文翻譯" className="field" value={manualUsage.translation} onChange={event=>setManualUsage({...manualUsage,translation:event.target.value})}/></label><p className="muted-note">自行補充的例句標為來源待確認，不會當作原文或 AI 生成。</p><button disabled={busy===entry.id} onClick={()=>void saveManualUsage(entry)}>保存例句與翻譯</button><button onClick={()=>setManualUsage(null)}>稍後再補</button></section>}<p className="muted-note">先預覽短例句與中文翻譯；待修正的例句不能派送。原始內容另行保留。</p><button className="secondary" disabled={busy === entry.id || !vocabDraft.candidateKeys.length} onClick={() => void rewriteLearningUsages(entry)}>重製所選單字的短例句</button></div>;
  }

  function renderContextDispatch(entry: EnglishImageEntry) {
    if (contextDraft?.entryId !== entry.id) return null;
    const form = contextRoomCopy(entry);
    const project = contextDraft.projects.find((item) => item.id === contextDraft.materialId);
    const activeUnits = project?.units.filter((unit) => unit.status === "active") ?? [];
    const expectedType = entry.route === "field" ? "field_experience" : entry.route === "video" ? "video" : entry.route === "game" ? "game_journey" : entry.route === "classroom" ? "class_topic" : entry.route === "reading" ? "reading" : "custom";
    const crossType = contextDraft.projectMode === "existing" && Boolean(project?.type) && project?.type !== expectedType;
    return <div className="english-image-context-dispatch">
      <div className="english-image-context-head"><div><small>語境修習室・{contextDraft.contractMode === "v2" ? "Source Handoff v2" : "相容模式 v1"}</small><h5>{form.heading}</h5></div></div>
      {contextDraft.contractMode === "v1" && <p className="english-image-capability-warning">接收端尚未確認 v2 capability。本次只提供舊版「新 Project／既有 Project＋新學習單元」，不會假裝可加入既有單元。</p>}
      <label>學習專案<select className="field" value={contextDraft.projectMode === "create" ? "__new__" : contextDraft.materialId} onChange={(event) => { const materialId = event.target.value === "__new__" ? "" : event.target.value; const selected = contextDraft.projects.find((item) => item.id === materialId); setContextDraft({ ...contextDraft, projectMode: selected ? "existing" : "create", materialId, materialTitle: selected?.title || contextDraft.materialTitle, projectType: selected?.type || "", unitMode: "create", unitId: "", crossTypeConfirmed: false }); }}><option value="__new__">建立新的學習專案</option>{contextDraft.projects.map((item) => <option key={item.id} value={item.id}>加入「{item.title}」（{item.batchCount} 單元）</option>)}</select></label>
      <label>{form.materialLabel}<input className="field" value={contextDraft.materialTitle} disabled={contextDraft.projectMode === "existing"} onChange={(event) => setContextDraft({ ...contextDraft, materialTitle: event.target.value })} placeholder={form.materialPlaceholder} /></label>
      {contextDraft.projectMode === "existing" && contextDraft.contractMode === "v2" && <label>學習單元<select className="field" value={contextDraft.unitMode === "existing" ? contextDraft.unitId : "__new__"} onChange={(event) => { const unitId = event.target.value === "__new__" ? "" : event.target.value; const unit = activeUnits.find((item) => item.id === unitId); setContextDraft({ ...contextDraft, unitMode: unit ? "existing" : "create", unitId, eventTitle: unit?.label || contextDraft.eventTitle }); }}><option value="__new__">建立新的學習單元</option>{project?.units.map((unit) => <option key={unit.id} value={unit.id} disabled={unit.status !== "active"}>{unit.label}{unit.status !== "active" ? "（已封存）" : unit.learningGoal ? `｜${unit.learningGoal.slice(0, 42)}` : ""}</option>)}</select></label>}
      <label>{contextDraft.unitMode === "existing" ? "選定的學習單元" : form.eventLabel}<input className="field" value={contextDraft.eventTitle} disabled={contextDraft.unitMode === "existing"} onChange={(event) => setContextDraft({ ...contextDraft, eventTitle: event.target.value })} placeholder={form.eventPlaceholder} /></label>
      {crossType && <label className="english-image-cross-type"><input type="checkbox" checked={contextDraft.crossTypeConfirmed} onChange={(event) => setContextDraft({ ...contextDraft, crossTypeConfirmed: event.target.checked })}/><span>來源分類與「{project?.title}」的專案類型不同。我確認仍要派送，且不會改變 Project type。</span></label>}
      {entry.contextRoomLinks.length > 0 && <div className="english-image-context-history"><b>既有派送目的地</b>{entry.contextRoomLinks.map((link) => <div key={link.dispatchId}><span>{link.projectTitle || link.projectId} → {link.unitTitle || link.unitId}</span><small className={`status-${link.status}`}>{link.status === "synced" ? "已接收" : link.status === "unknown" ? "結果未知・再次送出會安全重試" : link.status === "failed" ? "失敗・可重試" : "派送中"}</small>{link.lastError && <em>{link.lastError}</em>}</div>)}</div>}
      <fieldset><legend>選擇真正想留下的表達（最多 5 項）</legend>{contextDraft.candidates.length === 0 ? <p className="muted-note">目前沒有可派送的片語、句型或用法。</p> : contextDraft.candidates.map((candidate) => { const checked = contextDraft.candidateKeys.includes(candidate.key); return <label className="english-image-context-choice" key={candidate.key}><input type="checkbox" checked={checked} disabled={!checked && contextDraft.candidateKeys.length >= 5} onChange={(event) => setContextDraft({ ...contextDraft, candidateKeys: event.target.checked ? [...contextDraft.candidateKeys, candidate.key] : contextDraft.candidateKeys.filter((key) => key !== candidate.key) })}/><span><small>{CONTEXT_KIND_LABEL[candidate.kind]}</small><b>{candidate.text}</b>{candidate.meaning && <em>{candidate.meaning}</em>}{candidate.usage && <i>{candidate.usage}</i>}</span></label>; })}</fieldset>
      <p className="muted-note">一組 {entry.attachments.length} 張圖片會成為一份 Source Item；未勾選的 AI 建議仍留在野採。</p>

    </div>;
  }

  function renderDetail(entry: EnglishImageEntry) {
    const openEditor = editing === entry.id && draft;
    const attachment = entry.attachments[currentImageIndex] ?? entry.attachments[0];
    const game = entry.route === "game" ? entry.gameLearning : null;
    const screen = game?.screens.find(item => item.index === currentImageIndex + 1);
    return <section id="english-image-detail" className="english-image-detail"><div className="english-image-detail-nav"><button onClick={closeEntry}>← 返回精簡清單</button><span>{entry.status === "organized" ? "已完成素材" : "待處理素材"}</span></div><header className="english-image-detail-head"><div><small>{englishImageRouteLabel(entry.route)}・{entry.capturedAt.slice(0, 10)}</small><h5>{entry.title}</h5><p>{englishImageStageLabel(entry)}</p></div><span className={`analysis-${entry.analysisStatus}`}>{analysisLabel(entry)}</span></header><DispatchBadges entry={entry} /><ForageTabs items={ENGLISH_DETAIL_TABS} value={detailTab} onChange={setDetailTab} label="英文素材分區" />{deepLinkMessage && <p className="english-image-deep-link-note">{deepLinkMessage}</p>}{notice && <p className="form-success">{notice}</p>}{error && <p className="form-error">{error}</p>}{entry.analysisError && <p className="form-error">{entry.analysisError}</p>}
      <details className="english-image-detail-section" hidden={detailTab!=="images"} open><summary>原始圖片 <span>{entry.attachments.length} 張</span></summary><div className="english-image-viewer">{entry.attachments.length ? <EnglishImageAsset key={`${entry.id}-${currentImageIndex}`} entry={entry} index={currentImageIndex} variant="full" /> : <p className="muted-note">這份素材沒有原始附件；文字與派送紀錄仍保留。</p>}<div className="english-image-viewer-meta"><span>第 {entry.attachments.length ? currentImageIndex + 1 : 0}／{entry.attachments.length} 張{attachment?.batchIndex ? `・批次序號 ${attachment.batchIndex}` : ""}</span><a href={`/api/dojo/english-images/image?id=${encodeURIComponent(entry.id)}&index=${currentImageIndex}`} target="_blank" rel="noreferrer">開啟原圖 ↗</a></div>{entry.attachments.length > 1 && <div className="english-image-viewer-controls"><button disabled={currentImageIndex === 0} onClick={() => setCurrentImageIndex((value) => Math.max(0, value - 1))}>上一張</button><div aria-label="圖片順序">{entry.attachments.map((item, index) => <button className={index === currentImageIndex ? "on" : ""} key={`${item.blockId}-${index}`} onClick={() => setCurrentImageIndex(index)} aria-label={`查看第 ${index + 1} 張`}>{item.batchIndex ?? index + 1}</button>)}</div><button disabled={currentImageIndex === entry.attachments.length - 1} onClick={() => setCurrentImageIndex((value) => Math.min(entry.attachments.length - 1, value + 1))}>下一張</button></div>}</div>{screen && <GameScreenLesson screen={screen} />}</details>
      {game && game.kind !== "story" ? <details className="english-image-detail-section" hidden={detailTab!=="content"} open>
        <summary>{game.kind === "mixed" ? "遊戲介面與劇情" : "遊戲介面學習"} <span>{game.screens.length} 張圖解</span></summary>
        <ol>{game.screens.map(item => <li key={item.index}><button className="text-link" onClick={() => {
          setCurrentImageIndex(item.index - 1); setDetailTab("images");
        }}>{item.title || `圖 ${item.index}`}</button>{item.unit && ` · ${item.unit}`}</li>)}</ol>
      </details> : <details className="english-image-detail-section" hidden={detailTab!=="content"} open><summary>{englishRecordLabel(entry)} <span>{entry.englishRecord ? "已有內容" : "尚未建立"}</span></summary><p>{entry.englishRecord || "尚無英文紀錄。"}</p></details>}
      <details className="english-image-detail-section" hidden={detailTab!=="content"} open><summary>中文理解 <span>{entry.chineseExplanation ? "已有內容" : "尚未建立"}</span></summary><p>{entry.chineseExplanation || "尚無中文理解。"}</p></details>
      <details className="english-image-detail-section" hidden={detailTab!=="phrases"} open><summary>可學詞句 <span>{entry.learningPhrases ? "可查看" : "尚無內容"}</span></summary><p>{entry.learningPhrases || "尚無可學詞句。"}</p></details>
      <details className="english-image-detail-section" hidden={detailTab!=="phrases"} open><summary>單字候選 <span>{entry.vocabularyCandidates.length || 0} 項結構化候選</span></summary><p>{entry.vocabularyWords || "尚無單字候選。"}</p></details>
      <details className="english-image-detail-section english-image-dispatch-section" hidden={detailTab!=="dispatch"} open>
        <summary>整理與派送 <span>確認一次，分別接收</span></summary>
        <div className="english-image-section-body">
          <AutoUnitStatus entry={entry} busy={busy === entry.id} onBuild={(projectTitle) => void buildUnit(entry, projectTitle)}/>
          <button disabled={busy === entry.id || entry.route === "pending" || entry.analysisStatus === "idle"} onClick={() => void openUnifiedDispatch(entry)}>手動選擇目的地與單字</button>
          <button disabled={busy === entry.id || entry.route === "pending" || entry.analysisStatus === "idle"} onClick={() => { setSelectedIds([entry.id]); setArrangementOpen(true); }}>請 GPT 協助安排多份素材</button>
          {(vocabDraft?.entryId === entry.id || contextDraft?.entryId === entry.id) && <>
            <ForageTabs items={[{key:"words",label:"挑選單字",short:"單字"},{key:"context",label:"語境與學習單元",short:"語境"},{key:"review",label:"來源與派送確認",short:"確認"}]} value={dispatchStep} onChange={setDispatchStep} label="派送步驟" /><div hidden={dispatchStep!=="review"}><p className="muted-note">設定與 LINE 共用同一筆素材；勾選目的地後確認送出，才會建立學習內容。</p>
            <label><input type="checkbox" checked={routingTargets.context} disabled={!contextDraft || contextDraft.contractMode !== "v2" || busy === entry.id || routingResults?.context.status === "received"} onChange={event => setRoutingTargets({ ...routingTargets, context: event.target.checked })} />語境修習室：圖片、事件、片語與句型</label>
            <label><input type="checkbox" checked={routingTargets.vocab} disabled={!vocabDraft || busy === entry.id || routingResults?.vocab.status === "received"} onChange={event => setRoutingTargets({ ...routingTargets, vocab: event.target.checked })} />VocabForge：所選單字</label>
            </div><div hidden={dispatchStep!=="words"}>{vocabDraft?.entryId === entry.id ? renderVocabDispatch(entry) : <p>單字接收端尚未就緒，可保留素材後再試，或繼續設定語境。</p>}</div>
            <div hidden={dispatchStep!=="review"}><label>作品／生活情境來源<input className="field" value={routingSourceName} onChange={event => setRoutingSourceName(event.target.value)} placeholder="例如：Dave the Diver／按摩工作情境" /></label>
            </div><div hidden={dispatchStep!=="context"}>{contextDraft?.entryId === entry.id ? renderContextDispatch(entry) : <p>語境接收端尚未就緒，可先處理單字。</p>}</div><div hidden={dispatchStep!=="review"}>
            {routingResults && <div role="status"><p>語境修習室：{routingResults.context.status === "received" ? "已接收" : routingResults.context.status === "not-selected" ? "未選擇" : routingResults.context.error}</p><p>VocabForge：{routingResults.vocab.status === "received" ? "已接收" : routingResults.vocab.status === "not-selected" ? "未選擇" : routingResults.vocab.error}</p>{routingResults.context.status === "received" && entry.contextRoomStatus === "synced" && entry.contextRoomUrl && <a href={entry.contextRoomUrl} target="_blank" rel="noreferrer">開啟這個練習單元 ↗</a>}</div>}
            <button className="primary" disabled={busy === entry.id || !routingSourceName.trim() || (!routingTargets.context && !routingTargets.vocab) || (routingTargets.vocab && (!vocabDraft || !vocabDraft.focusDecks.length || !vocabDraft.candidateKeys.length || vocabDraft.candidates.some(candidate => vocabDraft.candidateKeys.includes(candidate.key) && candidate.usageIssues.length > 0))) || (routingTargets.context && (!contextDraft?.materialTitle.trim() || !contextDraft.eventTitle.trim() || contextDraft.contractMode !== "v2" || (contextDraft.unitMode === "existing" && !contextDraft.unitId) || (contextDraft.projectMode === "existing" && !contextDraft.materialId) || (contextDraft.projectMode === "existing" && contextDraft.projects.find(project => project.id === contextDraft.materialId)?.type !== (entry.route === "field" ? "field_experience" : entry.route === "video" ? "video" : entry.route === "game" ? "game_journey" : entry.route === "reading" ? "reading" : entry.route === "classroom" ? "class_topic" : "custom") && !contextDraft.crossTypeConfirmed)))} onClick={() => void sendUnifiedDispatch(entry)}>{busy === entry.id ? "派送中…" : routingResults ? "重試尚未接收的部分" : "確認送出"}</button>
            <button disabled={busy === entry.id} onClick={() => { setContextDraft(null); setVocabDraft(null); setRoutingResults(null); }}>關閉</button></div><div className="english-image-actions">{dispatchStep!=="words" && <button onClick={()=>setDispatchStep(dispatchStep==="review"?"context":"words")}>上一步</button>}{dispatchStep!=="review" && <button className="primary" onClick={()=>setDispatchStep(dispatchStep==="words"?"context":"review")}>繼續核對</button>}</div>
          </>}
        </div>
      </details>
      <details className="english-image-detail-section" hidden={detailTab!=="content"} open><summary>素材整理 <span>分類與文字修訂</span></summary>{!openEditor ? <div className="english-image-section-body"><button onClick={() => { setEditing(entry.id); setDraft(structuredClone(entry)); }}>編輯素材內容</button></div> : <div className="english-image-editor"><label htmlFor="english-field-1">類型</label><select id="english-field-1" className="field" value={draft.route} onChange={(event) => setDraft({ ...draft, route: event.target.value as EnglishImageRoute })}><option value="pending">待分類</option><option value="game">遊戲英文</option><option value="daily">英文日常</option><option value="field">現場經歷</option><option value="video">影音／逐字稿</option><option value="classroom">課堂／工作回收</option><option value="reading">閱讀內容</option></select><label htmlFor="english-field-2">標題／作品或場景</label><input id="english-field-2" className="field" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /><label htmlFor="english-field-3">情境補充</label><textarea id="english-field-3" className="field" rows={2} value={draft.contextNote} onChange={(event) => setDraft({ ...draft, contextNote: event.target.value })} /><label htmlFor="english-field-4">圖片英文原文</label><textarea id="english-field-4" className="field" rows={5} value={draft.ocrText} onChange={(event) => setDraft({ ...draft, ocrText: event.target.value })} /><label htmlFor="english-field-5">{englishRecordLabel(draft)}</label><textarea id="english-field-5" className="field" rows={4} value={draft.englishRecord} onChange={(event) => setDraft({ ...draft, englishRecord: event.target.value })} /><label htmlFor="english-field-6">中文解釋</label><textarea id="english-field-6" className="field" rows={4} value={draft.chineseExplanation} onChange={(event) => setDraft({ ...draft, chineseExplanation: event.target.value })} /><label htmlFor="english-field-7">可學詞句</label><textarea id="english-field-7" className="field" rows={5} value={draft.learningPhrases} onChange={(event) => setDraft({ ...draft, learningPhrases: event.target.value })} /><label htmlFor="english-field-8">單字候選</label><textarea id="english-field-8" className="field" rows={5} value={draft.vocabularyWords} onChange={(event) => setDraft({ ...draft, vocabularyWords: event.target.value })} /><div className="english-image-actions"><button onClick={() => { setEditing(null); setDraft(null); }}>取消</button><button className="primary" disabled={busy === entry.id} onClick={() => void save(entry.route === "pending" && draft.route !== "pending")}>{busy === entry.id ? "儲存中…" : entry.route === "pending" && draft.route !== "pending" ? "儲存並分析" : "儲存"}</button></div></div>}</details>
      {(entry.route === "pending" || entry.route === "game") && <div hidden={detailTab !== "images" && detailTab !== "content"}
        className="english-image-route-actions" role="group" aria-label="遊戲畫面分析方式">
        <button className="primary" disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "game", "auto")}>遊戲英文（自動判讀）</button>
        <button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "game", "interface")}>遊戲介面學習</button>
        <button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "game", "story")}>遊戲劇情／對白</button>
      </div>}
      {entry.route === "pending" && <div hidden={detailTab!=="images"} className="english-image-route-actions"><button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "field")}>現場經歷並分析</button><button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "video")}>影音／逐字稿並分析</button><button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "classroom")}>課堂／工作回收並分析</button><button disabled={busy === entry.id} onClick={() => void routeAndAnalyze(entry, "reading")}>閱讀內容並分析</button></div>}
      {completionPromptId === entry.id && entry.status === "inbox" && <div className="english-image-completion-prompt"><div><small>{completionWarnings(entry).length ? "派送請求已結束・仍有狀態需確認" : "派送已完成"}</small><b>這筆素材還需要其他處理嗎？</b></div><div className="english-image-actions"><button className="primary" disabled={busy === entry.id} onClick={() => void setEntryStatus(entry, "organized")}>✓ 完成整理</button><button onClick={() => setCompletionPromptId(null)}>稍後繼續</button></div></div>}
      <section className="english-image-detail-section" hidden={detailTab!=="content"}><h3>圖片英文原文</h3><p>{entry.ocrText||"尚無辨識原文。"}</p><h3>情境補充</h3><p>{entry.contextNote||"尚未補充。"}</p></section>
      <div hidden={detailTab!=="phrases"} className="english-image-actions"><button onClick={()=>void openUnifiedDispatch(entry,"vocab")}>挑選單字</button><button onClick={()=>void openUnifiedDispatch(entry,"context")}>挑選表達與學習單元</button></div>
      <section className="english-image-detail-section" hidden={detailTab!=="history"}><h3>接收與處理歷程</h3><p>整理狀態與外站接收分別保存；成功項目不會因重試而移除。</p><h4>VocabForge</h4>{!entry.vocabForgeExports.length&&!entry.vocabForgeSyncStates.length&&<p>尚無派送紀錄。</p>}{entry.vocabForgeExports.map(x=><p key={x.key}>{x.expression} · {x.result==="existing"?"接收端已有":"已建立"} · {x.focusDecks.join("、")} · {x.syncedAt}</p>)}{entry.vocabForgeSyncStates.map(x=><p key={x.key}>{x.expression} · {({failed:"同步失敗",pending_sync:"等待同步",synced:"已接收",already_exists:"接收端已有"})[x.status]} · 嘗試 {x.attempts} 次{x.lastError&&<small>{x.lastError}</small>}</p>)}<h4>語境修習室</h4>{entry.contextRoomLinks.length?entry.contextRoomLinks.map(x=><p key={x.dispatchId}>{x.projectTitle||x.projectId} ／ {x.unitTitle||x.unitId} · {({synced:"已接收",failed:"失敗，可安全重試",unknown:"結果未知，先查收據",pending:"等待接收"})[x.status]}{x.lastError&&<small>{x.lastError}</small>}</p>):<p>尚無目的地紀錄。</p>}<h4>分析與用量</h4><p>{entry.analysisModel||"尚無模型紀錄"} · {entry.analyzedAt||"尚未分析"}</p><p>輸入 {entry.inputTokens} ／輸出 {entry.outputTokens} tokens · 估計 US${entry.estimatedCostUsd.toFixed(4)}</p><p>例句重製費用 US${(entry.learningUsageRewriteCosts||[]).reduce((sum,x)=>sum+x.estimatedCostUsd,0).toFixed(4)}</p></section>
      {entry.analysisStatus === "failed" && entry.analysisError && <p className="form-error" role="alert">上次分析沒有完成：{/Unterminated|JSON/.test(entry.analysisError) ? "AI 的回覆太長被截斷。這個問題已經修正，請按「重新分析」。" : entry.analysisError}</p>}
      {entry.analysisReviewReason && <div className="english-image-review-note"><b>{entry.analysisStatus === "needs-review" ? "AI 的提醒（待核對）" : "AI 的提醒（已看過）"}</b><p>{entry.analysisReviewReason}</p>
        {entry.analysisStatus === "needs-review" && <button disabled={busy === entry.id} onClick={() => void markReviewed(entry)}>我看過了</button>}</div>}
      <div className="english-image-detail-actions"><button disabled={busy === entry.id || entry.route === "pending"} onClick={() => void action(entry, "analyze")}>{busy === entry.id ? "處理中…" : entry.analysisAttempts ? "重新分析" : "AI 分析"}</button><button className="text-link" disabled={busy === entry.id} onClick={() => void action(entry, "moveToCapture")}>轉為一般素材</button>{entry.status === "inbox" ? <button className="primary" disabled={busy === entry.id} onClick={() => void setEntryStatus(entry, "organized")}>✓ 完成本次整理</button> : <button disabled={busy === entry.id} onClick={() => void setEntryStatus(entry, "inbox")}>重新開啟整理</button>}</div>{entry.analyzedAt && <small className="english-image-usage">{entry.analysisModel}・{entry.inputTokens + entry.outputTokens} tokens・約 US${(entry.estimatedCostUsd + (entry.learningUsageRewriteCosts || []).reduce((sum, charge) => sum + charge.estimatedCostUsd, 0)).toFixed(4)}</small>}
    </section>;
  }

  if(arrangementOpen)return <UnitArrangementDialog entries={entries} selectedIds={selectedIds} onClose={()=>setArrangementOpen(false)} onUpdated={replaceEntries} />;
  return <div className="english-image-inbox learning-resources"><div className="subsection-title"><div><span className="eyebrow">野採・LINE 專屬入口</span><h4>英文影像匣</h4></div><span>{counts.inbox} 待處理</span></div><p className="muted-note">先從精簡清單選擇素材，再進入詳情查看圖片、內容與學習派送。</p>{deepLinkMessage && !selectedEntry && <p className={`english-image-deep-link-note ${targetEntryId && !entries.some((entry) => entry.id === targetEntryId) ? "is-error" : ""}`}>{deepLinkMessage}</p>}{selectedEntry ? renderDetail(selectedEntry) : <><div className="english-image-status-tabs" role="tablist" aria-label="英文影像整理狀態">{STATUS_TABS.map((item) => <button role="tab" aria-selected={statusFilter === item.key} key={item.key} className={statusFilter === item.key ? "on" : ""} onClick={() => setStatusFilter(item.key)}>{item.label}<span>{counts[item.key]}</span></button>)}</div><div className="english-image-filter-panel"><label className="english-image-search"><span>搜尋素材</span><input className="field" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="標題、來源、情境或英文紀錄" /></label><label><span>處理階段</span><select className="field" value={stageFilter} onChange={(event) => setStageFilter(event.target.value as EnglishImageStage)}>{STAGES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><label><span>排序</span><select className="field" value={sort} onChange={(event) => setSort(event.target.value as EnglishImageSort)}><option value="captured-desc">最新擷取優先</option><option value="captured-asc">最舊擷取優先</option><option value="updated-desc">最近更新優先</option></select></label></div><div className="english-image-tabs" aria-label="英文類別">{ROUTES.map((item) => <button key={item.key} className={routeFilter === item.key ? "on" : ""} onClick={() => setRouteFilter(item.key)}>{item.label}</button>)}</div><div className="english-image-list-summary"><span>符合 {filtered.length} 筆・目前顯示 {shown.length} 筆</span>{(query || routeFilter !== "all" || stageFilter !== "all") && <button className="text-link" onClick={() => { setQuery(""); setRouteFilter("all"); setStageFilter("all"); }}>清除篩選</button>}</div><div className="english-image-batch-bar"><span>已選取 {selectedIds.length} 筆</span><button className="primary" disabled={!selectedIds.length || selectedIds.some((id) => entries.find((entry) => entry.id === id)?.route === "pending")} onClick={() => setArrangementOpen(true)}>請 GPT 協助安排學習單元</button>{statusFilter === "inbox" && <button disabled={!selectedIds.length || busy === "batch"} onClick={() => void batchComplete()}>{busy === "batch" ? "批次處理中…" : `批次完成整理（${selectedIds.length}）`}</button>}</div>{notice && <p className="form-success">{notice}</p>}{error && <p className="form-error">{error}</p>}{!loaded ? <p className="muted-note">正在讀取英文素材…</p> : shown.length === 0 ? <p className="muted-note">目前沒有符合條件的圖片。</p> : <div className="english-image-compact-list">{shown.map((entry) => <article className="english-image-compact-card" key={entry.id}><label className="english-image-select"><input type="checkbox" checked={selectedIds.includes(entry.id)} onChange={(event) => setSelectedIds((old) => event.target.checked ? [...old, entry.id] : old.filter((id) => id !== entry.id))} /><span className="sr-only">選取 {entry.title}</span></label><div className="english-image-compact-main"><div className="english-image-compact-title"><div><small>{englishImageRouteLabel(entry.route)}・{entry.capturedAt.slice(0, 10)}</small><h5>{entry.title}</h5></div><span className={`stage-${entry.analysisStatus}`}>{englishImageStageLabel(entry)}</span></div><div className="english-image-compact-status"><span>{entry.attachments.length} 張圖片</span><span>{analysisLabel(entry)}</span><span>{entry.vocabForgeExports.length ? `VF ${entry.vocabForgeExports.length} 字` : "VF 未派送"}</span><span>{entry.contextRoomStatus === "synced" ? "已歸位" : "尚未歸位"}</span></div><p>下一步：{entry.route === "pending" ? "選擇英文類別並分析" : entry.analysisStatus === "idle" || entry.analysisStatus === "processing" ? "完成 AI 分析" : "查看內容並選擇學習派送"}</p><div className="english-image-compact-actions"><button className="primary" onClick={() => openEntry(entry)}>{entry.status === "organized" ? "查看詳情" : "繼續處理"}</button>{entry.status === "inbox" ? <button disabled={busy === entry.id} onClick={() => void setEntryStatus(entry, "organized")}>完成整理</button> : <button disabled={busy === entry.id} onClick={() => void setEntryStatus(entry, "inbox")}>重新開啟整理</button>}</div></div></article>)}</div>}{shown.length < filtered.length && <button className="english-image-load-more" onClick={() => setVisibleCount((value) => value + PAGE_SIZE)}>載入更多（尚有 {filtered.length - shown.length} 筆）</button>}<p className="english-image-performance-note">清單每次最多新增 {PAGE_SIZE} 筆卡片，且每筆只載入一張代表縮圖；搜尋與篩選目前仍使用本次取得的完整資料清單。</p></>}{arrangementOpen && <UnitArrangementDialog entries={entries} selectedIds={selectedIds} onClose={() => setArrangementOpen(false)} onUpdated={(updated) => { setEntries(updated); setSelectedIds([]); }} />}</div>;
}
