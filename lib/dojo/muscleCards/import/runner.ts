// 匯入的寫入與 DB14 現況檢查。透過注入的 repository 讀寫，測試用假的 repository。
// 可重跑：內容沒變的略過、有變的更新、圖片已上傳的不再上傳；中斷後重按就從還沒做的地方繼續。
// 只寫匯入專用的紀錄；同名但不是匯入建立的紀錄一律不碰，列為衝突。
import { createHash } from "node:crypto";
import { LearningError } from "../../learningFoundation/model";
import { muscleByKey } from "../catalog";
import {
  CONTENT_INDEX_TITLE, CONTENT_PREFIX, IMAGE_PREFIX, NODE_PREFIX, NOTE_PREFIX, PATTERN_CONTENT_PREFIX, TOPIC_CONTENT_PREFIX,
  type ContentIndex,
} from "../content";
import { CARD_PREFIX, PATTERN_PREFIX, SECTIONS, isSectionKey, type MuscleCardRecord } from "../model";
import { IMPORT_LINK_PREFIX, hashOf, type ImportPlan } from "./plan";

export type JsonRow = { id: string; title: string; value: unknown };
export type ImportRepository = {
  owner: string;
  list(prefix: string): Promise<JsonRow[]>;
  create(title: string, value: unknown, identity: string): Promise<void>;
  update(rowId: string, prefix: string, title: string, value: unknown): Promise<void>;
  archive(rowId: string, prefix: string): Promise<void>;
  /** 上傳圖片並建立一筆紀錄，圖片放在頁面內文。 */
  createImage(title: string, value: unknown, image: { bytes: Buffer; file: string; caption: string }, identity: string): Promise<void>;
  /** 每一筆寫入各自取得共用寫入鎖，不長時間佔住。 */
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
};
export type ImportProgress = {
  scope: "trial" | "all";
  step: string;
  total: number;
  done: number;
  created: number;
  updated: number;
  skipped: number;
  uploaded: number;
  archived: number;
  conflicts: string[];
};
export class ImportStopped extends Error {}

export const TRIAL_CARD = "upper-trapezius";
const identity = (owner: string, kind: string, title: string) =>
  createHash("sha256").update(JSON.stringify([owner, "muscle-import", kind, title])).digest("hex");
const prefixOf = (title: string) => (title === CONTENT_INDEX_TITLE ? CONTENT_INDEX_TITLE : title.slice(0, title.indexOf("-") + 1));

type Task = { step: string; title: string; recordType: string; value: { hash?: string } & Record<string, unknown>; image?: { path: string; file: string; caption: string } };

/** 試寫只處理上斜方肌：它的內容、圖片、碰到它的連結與節點、它所屬的型態、放在它上面的共用筆記。 */
export function scopedTasks(plan: ImportPlan, scope: "trial" | "all"): Task[] {
  const only = scope === "trial" ? TRIAL_CARD : null;
  const touches = (refs: { kind: string; id: string }[]) => !only || refs.some((r) => r.kind === "muscle" && r.id === only);
  const patterns = plan.patterns.filter((p) => !only || p.tight.includes(only) || p.weak.includes(only));
  const tasks: Task[] = [];
  for (const img of plan.images)
    if (touches(img.record.attachTo) || img.record.attachTo.some((a) => a.kind === "posture-pattern" && patterns.some((p) => p.id === a.id)))
      tasks.push({ step: "圖片", title: `${IMAGE_PREFIX}${img.record.id}`, recordType: "textbook-image", value: img.record, image: { path: img.path, file: img.file, caption: `${img.record.label}${img.record.page ? `・第 ${img.record.page} 頁` : ""}` } });
  for (const c of plan.cards) if (!only || c.key === only) tasks.push({ step: "卡片內容", title: `${CONTENT_PREFIX}${c.key}`, recordType: "muscle-content", value: c.record });
  for (const p of patterns) tasks.push({ step: "型態卡內容", title: `${PATTERN_CONTENT_PREFIX}${p.id}`, recordType: "posture-pattern-content", value: p.record });
  for (const n of plan.notes) if (!only || n.placement.cards === "all" || n.placement.cards.includes(only)) tasks.push({ step: "共用筆記", title: `${NOTE_PREFIX}${n.id}`, recordType: "muscle-shared-note", value: n.record });
  if (!only) for (const t of plan.topics) tasks.push({ step: "主題內容", title: `${TOPIC_CONTENT_PREFIX}${t.id}`, recordType: "practice-topic-content", value: t });
  for (const n of plan.nodes) if (touches(n.members)) tasks.push({ step: "節點", title: `${NODE_PREFIX}${n.kind}-${n.id}`, recordType: "dao-node", value: n });
  for (const l of plan.links) if (!only || l.a.id === only || l.b.id === only) tasks.push({ step: "連結", title: `${IMPORT_LINK_PREFIX}${l.id}`, recordType: "dao-link", value: { ...l, hash: hashOf({ type: l.type, note: l.note, a: l.a, b: l.b }) } });
  return tasks;
}

/** 這筆既有紀錄是不是匯入自己建立的（只有這種可以更新）。 */
function ownedByImport(row: JsonRow, task: Pick<Task, "recordType">, owner: string): boolean {
  const v = row.value as { owner?: string; recordType?: string; origin?: string } | null;
  if (!v || v.owner !== owner || v.recordType !== task.recordType) return false;
  return task.recordType !== "dao-link" || v.origin === "import";
}

async function withLockRetry<T>(repo: ImportRepository, fn: () => Promise<T>, wait: (ms: number) => Promise<void>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await repo.exclusive(fn);
    } catch (error) {
      // 別的寫入正在進行：稍等再試，不搶鎖。
      if (error instanceof LearningError && error.status === 409 && /另一筆學習寫入進行中/.test(error.message) && attempt < 60) {
        await wait(2000);
        continue;
      }
      throw error;
    }
  }
}

export async function runImport(
  plan: ImportPlan,
  readBytes: (path: string) => Buffer | null,
  repo: ImportRepository,
  scope: "trial" | "all",
  hooks: { onProgress(p: ImportProgress): void | Promise<void>; shouldStop(): boolean; wait?: (ms: number) => Promise<void> },
): Promise<ImportProgress> {
  if (plan.problems.length) throw new LearningError("解析報表還有問題，先處理再寫入");
  const wait = hooks.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const tasks = scopedTasks(plan, scope);
  const progress: ImportProgress = { scope, step: "讀取現況", total: tasks.length + 1, done: 0, created: 0, updated: 0, skipped: 0, uploaded: 0, archived: 0, conflicts: [] };
  await hooks.onProgress(progress);
  const prefixes = [...new Set(tasks.map((t) => prefixOf(t.title)))];
  const existing = new Map<string, JsonRow>();
  for (const prefix of prefixes) for (const row of await repo.list(prefix)) if (row.title.startsWith(prefix)) existing.set(row.title, row);

  for (const task of tasks) {
    if (hooks.shouldStop()) throw new ImportStopped("已暫停");
    progress.step = task.step;
    const row = existing.get(task.title);
    if (row && !ownedByImport(row, task, repo.owner)) {
      progress.conflicts.push(`${task.title}：已有同名但不是匯入建立的紀錄，沒有覆蓋`);
    } else if (row && (row.value as { hash?: string } | null)?.hash === task.value.hash) {
      progress.skipped++;
    } else if (row) {
      // 已有紀錄、內容變了：更新紀錄（圖片已上傳的不重傳，只更新說明）。
      const value = task.recordType === "dao-link" ? { ...task.value, createdAt: (row.value as { createdAt?: string }).createdAt || new Date().toISOString() } : task.value;
      await withLockRetry(repo, () => repo.update(row.id, prefixOf(task.title), task.title, value), wait);
      progress.updated++;
    } else if (task.image) {
      const bytes = readBytes(task.image.path);
      if (!bytes) throw new LearningError(`素材包缺圖片：${task.image.path}`);
      await withLockRetry(repo, () => repo.createImage(task.title, task.value, { bytes, file: task.image!.file, caption: task.image!.caption }, identity(repo.owner, "image", task.title)), wait);
      progress.created++;
      progress.uploaded++;
    } else {
      const value = task.recordType === "dao-link" ? { ...task.value, createdAt: new Date().toISOString() } : task.value;
      await withLockRetry(repo, () => repo.create(task.title, value, identity(repo.owner, "record", task.title)), wait);
      progress.created++;
    }
    progress.done++;
    await hooks.onProgress(progress);
  }

  if (scope === "all") {
    // 只收拾匯入建立、這次不再產生的連結；手動建立的連結不碰。
    progress.step = "收拾舊的匯入連結";
    const planned = new Set(tasks.filter((t) => t.recordType === "dao-link").map((t) => t.title));
    for (const row of await repo.list(IMPORT_LINK_PREFIX)) {
      const v = row.value as { origin?: string; owner?: string } | null;
      if (v?.origin === "import" && v.owner === repo.owner && !planned.has(row.title)) {
        if (hooks.shouldStop()) throw new ImportStopped("已暫停");
        await withLockRetry(repo, () => repo.archive(row.id, IMPORT_LINK_PREFIX), wait);
        progress.archived++;
      }
    }
  }

  progress.step = "索引";
  await hooks.onProgress(progress);
  // 索引只列匯入自己建立的紀錄；同名的其他紀錄不算。
  const listed = async (prefix: string, recordType: string) => new Map((await repo.list(prefix))
    .filter((r) => r.title.startsWith(prefix) && ownedByImport(r, { recordType }, repo.owner)).map((r) => [r.title, r]));
  const [cardsNow, imagesNow, patternsNow, notesNow, topicsNow] = [
    await listed(CONTENT_PREFIX, "muscle-content"), await listed(IMAGE_PREFIX, "textbook-image"), await listed(PATTERN_CONTENT_PREFIX, "posture-pattern-content"),
    await listed(NOTE_PREFIX, "muscle-shared-note"), await listed(TOPIC_CONTENT_PREFIX, "practice-topic-content"),
  ];
  const indexValue: Omit<ContentIndex, "updatedAt"> = {
    schema: 1, recordType: "muscle-content-index", owner: repo.owner,
    cards: Object.fromEntries(plan.cards.filter((c) => cardsNow.has(`${CONTENT_PREFIX}${c.key}`)).map((c) => [c.key, {
      layers: (Object.entries(c.record.layers) as [string, unknown[]][]).filter(([, v]) => v?.length).map(([k]) => k) as ContentIndex["cards"][string]["layers"],
      overview: Boolean(c.record.overview),
      annotations: [...new Set(c.record.annotations.map((a) => a.section))],
    }])),
    patterns: Object.fromEntries(plan.patterns.map((p) => [p.id, { tight: p.tight, weak: p.weak, ...(p.weakLabel ? { weakLabel: p.weakLabel } : {}), content: patternsNow.has(`${PATTERN_CONTENT_PREFIX}${p.id}`) }])),
    notes: plan.notes.filter((n) => notesNow.has(`${NOTE_PREFIX}${n.id}`)).map((n) => n.placement),
    images: plan.images.flatMap((i) => {
      const r = imagesNow.get(`${IMAGE_PREFIX}${i.record.id}`);
      return r ? [{ id: i.record.id, pageId: r.id, page: i.record.page, label: i.record.label, layer: i.record.layer, attachTo: i.record.attachTo }] : [];
    }),
    topics: plan.topics.filter((t) => topicsNow.has(`${TOPIC_CONTENT_PREFIX}${t.id}`)).map((t) => t.id),
  };
  const indexRecord = { ...indexValue, hash: hashOf(indexValue), updatedAt: new Date().toISOString() };
  const indexRow = (await repo.list(CONTENT_INDEX_TITLE)).find((r) => r.title === CONTENT_INDEX_TITLE);
  if (indexRow && !ownedByImport(indexRow, { recordType: "muscle-content-index" }, repo.owner)) progress.conflicts.push(`${CONTENT_INDEX_TITLE}：已有同名但不是匯入建立的紀錄，沒有覆蓋`);
  else if ((indexRow?.value as { hash?: string } | undefined)?.hash === indexRecord.hash) progress.skipped++;
  else if (indexRow) { await withLockRetry(repo, () => repo.update(indexRow.id, CONTENT_INDEX_TITLE, CONTENT_INDEX_TITLE, indexRecord), wait); progress.updated++; }
  else { await withLockRetry(repo, () => repo.create(CONTENT_INDEX_TITLE, indexRecord, identity(repo.owner, "index", CONTENT_INDEX_TITLE)), wait); progress.created++; }
  progress.done++;
  progress.step = "完成";
  await hooks.onProgress(progress);
  return progress;
}

// ---- DB14 現況檢查 ----

export type Db14Check = {
  /** 本人在卡上填過的內容：匯入不會碰。 */
  userCards: { key: string; name: string; sections: string[] }[];
  orphanUserCards: string[];
  userPatternCount: number;
  manualLinkCount: number;
  kinds: { label: string; planned: number; existing: number; same: number; willUpdate: number; willCreate: number; conflicts: string[] }[];
  staleImportLinks: number;
  overwritesUserContent: boolean;
};

export async function inspectDb14(plan: ImportPlan, repo: Pick<ImportRepository, "owner" | "list">): Promise<Db14Check> {
  const tasks = scopedTasks(plan, "all");
  const userCards: Db14Check["userCards"] = [];
  const orphanUserCards: string[] = [];
  for (const row of await repo.list(CARD_PREFIX)) {
    const v = row.value as MuscleCardRecord | null;
    if (!row.title.startsWith(CARD_PREFIX) || !v) continue;
    const key = row.title.slice(CARD_PREFIX.length);
    if (!muscleByKey(key)) { orphanUserCards.push(key); continue; }
    const sections = Object.entries(v.sections ?? {}).filter(([s, sec]) => isSectionKey(s) && (Object.values(sec?.fields ?? {}).some((f) => String(f).trim()) || sec?.patterns?.length)).map(([s]) => SECTIONS[s as keyof typeof SECTIONS].label);
    if (sections.length) userCards.push({ key, name: muscleByKey(key)!.name, sections });
  }
  const userPatternCount = (await repo.list(PATTERN_PREFIX)).filter((r) => r.title.startsWith(PATTERN_PREFIX)).length;
  const links = (await repo.list(IMPORT_LINK_PREFIX)).filter((r) => r.title.startsWith(IMPORT_LINK_PREFIX));
  const manualLinkCount = links.filter((r) => (r.value as { origin?: string } | null)?.origin !== "import").length;
  const plannedLinks = new Set(tasks.filter((t) => t.recordType === "dao-link").map((t) => t.title));
  const staleImportLinks = links.filter((r) => (r.value as { origin?: string; owner?: string } | null)?.origin === "import" && !plannedLinks.has(r.title)).length;
  const kinds: Db14Check["kinds"] = [];
  const steps = [...new Set(tasks.map((t) => t.step))];
  for (const step of steps) {
    const group = tasks.filter((t) => t.step === step);
    const rows = new Map<string, JsonRow>();
    for (const prefix of new Set(group.map((t) => prefixOf(t.title)))) for (const r of await repo.list(prefix)) rows.set(r.title, r);
    const k = { label: step, planned: group.length, existing: 0, same: 0, willUpdate: 0, willCreate: 0, conflicts: [] as string[] };
    for (const t of group) {
      const row = rows.get(t.title);
      if (!row) { k.willCreate++; continue; }
      k.existing++;
      if (!ownedByImport(row, t, repo.owner)) k.conflicts.push(t.title);
      else if ((row.value as { hash?: string } | null)?.hash === t.value.hash) k.same++;
      else k.willUpdate++;
    }
    kinds.push(k);
  }
  return { userCards, orphanUserCards, userPatternCount, manualLinkCount, kinds, staleImportLinks, overwritesUserContent: false };
}
