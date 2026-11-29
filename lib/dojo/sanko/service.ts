import { createHash } from "node:crypto";
import { LearningError } from "../learningFoundation/model";
import {
  SANKO_BATCH_PREFIX, SANKO_SETTINGS_TITLE, batchTitle, checkBatchData, checkBatchId, checkRevision, normalizeBatch,
  normalizeSettings, settingsInput, type SankoBatchRecord, type SankoSettings,
} from "./model";

export type JsonRow = { id: string; title: string; value: unknown };
export type SankoRepository = {
  owner: string;
  list(prefix: string): Promise<JsonRow[]>;
  read(title: string): Promise<JsonRow | null>;
  /** identity：同一筆建立只送一次的穩定識別（64 位十六進位）。 */
  create(title: string, value: unknown, identity: string): Promise<{ id: string }>;
  update(rowId: string, prefix: string, title: string, value: unknown): Promise<void>;
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
  now(): string;
};
export type SankoSnapshot = { batches: (SankoBatchRecord & { pageId: string })[]; settings: SankoSettings };
export type SaveConflict = { conflict: true; current: SankoBatchRecord | SankoSettings };

const identity = (owner: string, ...parts: string[]) =>
  createHash("sha256").update(JSON.stringify([owner, "sanko", ...parts])).digest("hex");

/** 版本不符時回傳目前的內容，讓畫面載入最新版本，不覆蓋別的視窗做的修改。 */
export class SankoConflict extends LearningError {
  constructor(public current: SankoBatchRecord | SankoSettings) {
    super("這一批已在其他視窗修改，已載入最新的版本。", 409);
  }
}

export function sankoService(repo: SankoRepository) {
  // Notion 的查詢可能還沒看到剛寫入的內容；剛寫過的版本先記在這裡，避免把自己的上一筆誤判成衝突。
  const recent = new Map<string, { row: JsonRow; batch: SankoBatchRecord }>();
  let recentSettings: { rowId: string; settings: SankoSettings } | null = null;
  const fresher = (listed: { row: JsonRow; batch: SankoBatchRecord } | undefined, id: string) => {
    const mine = recent.get(id);
    return mine && (!listed || listed.batch.revision <= mine.batch.revision) ? mine : listed;
  };

  async function batchRows() {
    const rows = await repo.list(SANKO_BATCH_PREFIX);
    const seen = new Map<string, { row: JsonRow; batch: SankoBatchRecord }>();
    for (const row of rows) {
      const batch = normalizeBatch(row.value);
      if (!batch || row.title !== batchTitle(batch.id)) continue;
      const before = seen.get(batch.id);
      if (!before || before.batch.revision < batch.revision) seen.set(batch.id, { row, batch });
    }
    for (const id of recent.keys()) { const f = fresher(seen.get(id), id); if (f) seen.set(id, f); }
    return seen;
  }
  async function oneBatch(id: string) {
    const row = await repo.read(batchTitle(id)), batch = row ? normalizeBatch(row.value) : null;
    return fresher(row && batch && batch.id === id ? { row, batch } : undefined, id);
  }
  async function readSettings() {
    const row = await repo.read(SANKO_SETTINGS_TITLE), listed = normalizeSettings(row?.value);
    if (recentSettings && (!row || listed.revision <= recentSettings.settings.revision))
      return { rowId: recentSettings.rowId, settings: recentSettings.settings };
    return row ? { rowId: row.id, settings: listed } : null;
  }

  async function snapshot(): Promise<SankoSnapshot> {
    const [rows, settings] = await Promise.all([batchRows(), readSettings()]);
    const batches = [...rows.values()].map(({ row, batch }) => ({ ...batch, pageId: row.id }))
      .sort((a, b) => String(b.data.start ?? "").localeCompare(String(a.data.start ?? "")));
    return { batches, settings: settings?.settings ?? normalizeSettings(null) };
  }

  /** 保存一整批：revision 是畫面讀到的版本，0 代表新建。 */
  async function saveBatch(rawId: unknown, rawRevision: unknown, rawData: unknown, rawDeleted: unknown) {
    const id = checkBatchId(rawId), base = checkRevision(rawRevision), data = checkBatchData(id, rawData);
    const deletedAt = typeof rawDeleted === "string" && rawDeleted ? rawDeleted : null;
    return repo.exclusive(async () => {
      const found = await oneBatch(id);
      if (found && found.batch.revision !== base) throw new SankoConflict(found.batch);
      if (!found && base !== 0) throw new LearningError("這一批已不存在，請重新整理。", 404);
      const next: SankoBatchRecord = {
        schema: 1, recordType: "sanko-batch", id, revision: base + 1, updatedAt: repo.now(), deletedAt, data,
      };
      if (found) {
        await repo.update(found.row.id, SANKO_BATCH_PREFIX, batchTitle(id), next);
        recent.set(id, { row: { ...found.row, value: next }, batch: next });
        return { ...next, pageId: found.row.id };
      }
      const created = await repo.create(batchTitle(id), next, identity(repo.owner, "batch", id));
      recent.set(id, { row: { id: created.id, title: batchTitle(id), value: next }, batch: next });
      return { ...next, pageId: created.id };
    });
  }

  async function saveSettings(rawRevision: unknown, input: unknown) {
    const base = checkRevision(rawRevision), value = settingsInput(input);
    return repo.exclusive(async () => {
      const found = await readSettings();
      if (found && found.settings.revision !== base) throw new SankoConflict(found.settings);
      if (!found && base !== 0) throw new SankoConflict(normalizeSettings(null));
      const next: SankoSettings = { schema: 1, recordType: "sanko-settings", revision: base + 1, updatedAt: repo.now(), ...value };
      const rowId = found ? found.rowId : (await repo.create(SANKO_SETTINGS_TITLE, next, identity(repo.owner, "settings"))).id;
      if (found) await repo.update(found.rowId, SANKO_SETTINGS_TITLE, SANKO_SETTINGS_TITLE, next);
      recentSettings = { rowId, settings: next };
      return next;
    });
  }

  /** 找到一批的 Notion 頁面（照片附在這一頁底下）。 */
  async function pageOf(rawId: unknown) {
    const id = checkBatchId(rawId), found = await oneBatch(id);
    if (!found || found.batch.deletedAt) throw new LearningError("找不到這一批日上三更。", 404);
    return { pageId: found.row.id, batch: found.batch };
  }

  return { snapshot, saveBatch, saveSettings, pageOf, batchRows };
}
