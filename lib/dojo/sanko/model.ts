import { LearningError } from "../learningFoundation/model";

/**
 * 日上三更（聊解室）。一批一筆 DB-14 紀錄，內容是工作室畫面使用的整批資料；
 * 另有一筆設定紀錄放候選池與「回歸週是否已建立」。資料一律存在 Notion。
 */
export const SANKO_BATCH_PREFIX = "行光日上三更批次-";
export const SANKO_SETTINGS_TITLE = "行光日上三更設定";
export const SANKO_PHOTO_MODE_TITLE = "行光日上三更收牌模式";

/** Notion 文字欄最多 100 段 × 2000 字，留一點餘裕。 */
export const SANKO_MAX_CHARS = 190_000;
const idPattern = /^[A-Za-z0-9-]{3,40}$/;

export type SankoBatchRecord = {
  schema: 1;
  recordType: "sanko-batch";
  id: string;
  revision: number;
  updatedAt: string;
  deletedAt: string | null;
  data: Record<string, unknown>;
};
export type SankoPoolItem = { theme: string; from: string };
export type SankoSettings = {
  schema: 1;
  recordType: "sanko-settings";
  revision: number;
  updatedAt: string;
  seeded: boolean;
  themePool: SankoPoolItem[];
  /** 各方法的版型說明（產圖指令會整段帶給 GPT），鍵是方法編號，例如 bianli、zhuse。 */
  templates: Record<string, string>;
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function batchTitle(id: string) {
  return SANKO_BATCH_PREFIX + id;
}

export function checkBatchId(value: unknown): string {
  if (typeof value !== "string" || !idPattern.test(value)) throw new LearningError("找不到這一批日上三更。", 404);
  return value;
}

export function checkRevision(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new LearningError("版本號不正確，請重新整理後再試。");
  return value as number;
}

/** 整批資料由工作室畫面組成；這裡只確認是一批、編號一致、大小放得進 Notion。 */
export function checkBatchData(id: string, value: unknown): Record<string, unknown> {
  if (!isObject(value) || value.id !== id || !Array.isArray(value.days) || !isObject(value.entries))
    throw new LearningError("這一批的資料不完整，沒有保存。");
  if (JSON.stringify(value).length > SANKO_MAX_CHARS)
    throw new LearningError("這一批的內容太多，放不進 Notion 的一筆紀錄。請把天數拆成兩批。", 413);
  return value;
}

export function normalizeBatch(value: unknown): SankoBatchRecord | null {
  if (!isObject(value) || value.recordType !== "sanko-batch" || typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  if (!Number.isSafeInteger(value.revision) || !isObject(value.data)) return null;
  return {
    schema: 1,
    recordType: "sanko-batch",
    id: value.id,
    revision: value.revision as number,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    deletedAt: typeof value.deletedAt === "string" ? value.deletedAt : null,
    data: value.data,
  };
}

function poolItems(value: unknown): SankoPoolItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((x) => isObject(x) && typeof x.theme === "string" && x.theme.trim()
    ? [{ theme: x.theme.trim().slice(0, 400), from: typeof x.from === "string" ? x.from.slice(0, 120) : "" }]
    : []).slice(0, 200);
}

function templateMap(value: unknown): Record<string, string> {
  if (!isObject(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) if (/^[a-z_]{2,20}$/.test(k) && typeof v === "string" && v.trim()) out[k] = v.slice(0, 6000);
  return out;
}

export function normalizeSettings(value: unknown): SankoSettings {
  const v = isObject(value) ? value : {};
  return {
    schema: 1,
    recordType: "sanko-settings",
    revision: Number.isSafeInteger(v.revision) ? (v.revision as number) : 0,
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : "",
    seeded: v.seeded === true,
    themePool: poolItems(v.themePool),
    templates: templateMap(v.templates),
  };
}

export function settingsInput(value: unknown): Pick<SankoSettings, "seeded" | "themePool" | "templates"> {
  const v = isObject(value) ? value : {};
  return { seeded: v.seeded === true, themePool: poolItems(v.themePool), templates: templateMap(v.templates) };
}

/** 一批頁面底下的圖片用說明文字區分：抽牌照片、選項圖（pick，依選項）、題目圖（art，依頁碼）、籤詩圖（option，依籤）。 */
export type SankoImageKind = "card" | "pick" | "option" | "art";
const CAPTION_NAMES = { pick: "選項圖", art: "題目圖", option: "籤詩圖" } as const;
export const SANKO_CARD_CAPTION = "日上三更抽牌照片";
export function imageCaption(kind: Exclude<SankoImageKind, "card">, entryId: string, slot: string) {
  return "日上三更" + CAPTION_NAMES[kind] + "｜" + entryId + "｜" + slot;
}
export function readCaption(caption: string): { kind: SankoImageKind; entryId: string; slot: string } {
  const m = caption.match(/^日上三更(選項圖|籤詩圖|題目圖)｜([A-Za-z0-9-]{3,60})｜(.{1,20})$/);
  if (!m) return { kind: "card", entryId: "", slot: "" };
  return { kind: m[1] === "選項圖" ? "pick" : m[1] === "籤詩圖" ? "option" : "art", entryId: m[2], slot: m[3] };
}
export function checkImageTarget(kind: unknown, entryId: unknown, slot: unknown) {
  if (kind !== "pick" && kind !== "option" && kind !== "art") throw new LearningError("不明的圖片種類。");
  if (typeof entryId !== "string" || !/^[A-Za-z0-9-]{3,60}$/.test(entryId)) throw new LearningError("找不到這一篇。", 404);
  if (typeof slot !== "string" || !/^[A-Za-z0-9\u4e00-\u9fff]{1,20}$/.test(slot)) throw new LearningError("圖片位置不正確。");
  return { kind, entryId, slot } as { kind: Exclude<SankoImageKind, "card">; entryId: string; slot: string };
}
