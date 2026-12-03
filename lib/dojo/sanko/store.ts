import "server-only";
import { createKnowledgeEntry } from "@/lib/notion/mutations";
import { notion, withNotionRateLimit } from "@/lib/notion/client";
import { listJsonRecords, readJsonRecord, updateJsonRecordById, upsertJsonRecord } from "../notionStore";
import { learningOwner } from "../learningFoundation/store";
import { withLearningWriteLock } from "../learningFoundation/fileLock";
import { createPracticeOnce } from "../learningFoundation/practiceWrite";
import { LearningError } from "../learningFoundation/model";
import { sankoService } from "./service";
import { SANKO_PHOTO_MODE_TITLE } from "./model";

// 日上三更的每一批與設定都存在 DB-14，與學習底座共用擁有者與寫入鎖。
export const sanko = sankoService({
  owner: learningOwner,
  list: (prefix) => listJsonRecords(prefix),
  read: (title) => readJsonRecord(title),
  create: (title, value, identity) =>
    createPracticeOnce(identity, () => createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, { retryCreate: false })),
  update: (id, prefix, title, value) => updateJsonRecordById(id, prefix, title, value),
  exclusive: withLearningWriteLock,
  now: () => new Date().toISOString(),
});

export const SANKO_PHOTO_CAPTION = "日上三更抽牌照片";
export type SankoPhoto = { id: string; url: string; createdAt: string };

/** 一批的抽牌照片：附在那一批 Notion 頁面底下的圖片。網址是 Notion 的暫時連結，約一小時後失效。 */
export async function sankoPhotos(batchId: unknown): Promise<SankoPhoto[]> {
  const { pageId } = await sanko.pageOf(batchId);
  const photos: SankoPhoto[] = [];
  let cursor: string | undefined;
  do {
    const page = await withNotionRateLimit(() => notion().blocks.children.list({ block_id: pageId, start_cursor: cursor, page_size: 100 }));
    for (const block of page.results) {
      if (!("type" in block) || block.type !== "image") continue;
      const image = block.image as { type: string; file?: { url: string }; file_upload?: unknown; external?: { url: string } };
      const url = image.type === "file" ? image.file?.url ?? "" : image.type === "external" ? image.external?.url ?? "" : "";
      photos.push({ id: block.id, url, createdAt: block.created_time });
    }
    cursor = page.has_more ? page.next_cursor ?? undefined : undefined;
  } while (cursor);
  return photos;
}

/** 取回一批裡的一張照片（給手機分享選單用；Notion 的暫時網址不能跨站讀取）。只接受這一批頁面底下的圖片。 */
export async function sankoPhotoBytes(batchId: unknown, blockId: string) {
  const photo = (await sankoPhotos(batchId)).find((p) => p.id === blockId);
  if (!photo?.url) throw new LearningError("找不到這張照片。", 404);
  const res = await fetch(photo.url);
  if (!res.ok) throw new LearningError("照片暫時讀不到，請重新整理後再試。", 502);
  const type = res.headers.get("content-type") ?? "image/jpeg";
  if (!type.startsWith("image/")) throw new LearningError("這不是圖片。", 415);
  return { bytes: await res.arrayBuffer(), type };
}

/** 把一張 LINE 收到的照片附到那一批的 Notion 頁面。 */
export async function addSankoPhoto(batchId: string, file: { bytes: Buffer; mimeType: string; filename: string }) {
  if (!file.mimeType.startsWith("image/")) throw new LearningError("LINE 傳入的檔案不是圖片");
  if (file.bytes.byteLength > 20 * 1024 * 1024) throw new LearningError("照片超過 20 MB，暫時無法保存");
  const { pageId } = await sanko.pageOf(batchId);
  const upload = await withNotionRateLimit(() => notion().fileUploads.create({ mode: "single_part", filename: file.filename, content_type: file.mimeType }));
  await withNotionRateLimit(() => notion().fileUploads.send({
    file_upload_id: upload.id,
    file: { filename: file.filename, data: new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }) },
  }));
  await withNotionRateLimit(() => notion().blocks.children.append({
    block_id: pageId,
    children: [{ object: "block", type: "image", image: { type: "file_upload", file_upload: { id: upload.id }, caption: [{ type: "text", text: { content: SANKO_PHOTO_CAPTION } }] } }],
  }));
}

/** 收牌模式：開著的時候，LINE 傳來的照片都存進指定的那一批。 */
export type SankoPhotoMode = { batchId: string; label: string; expiresAt: number; count: number };
export async function readPhotoMode(now = Date.now()): Promise<SankoPhotoMode | null> {
  const row = await readJsonRecord(SANKO_PHOTO_MODE_TITLE);
  const v = row?.value as Partial<SankoPhotoMode> | null;
  if (!v || typeof v.batchId !== "string" || !v.batchId || typeof v.expiresAt !== "number" || v.expiresAt <= now) return null;
  return { batchId: v.batchId, label: typeof v.label === "string" ? v.label : "", expiresAt: v.expiresAt, count: Number(v.count) || 0 };
}
export async function writePhotoMode(mode: SankoPhotoMode | null) {
  await withLearningWriteLock(() => upsertJsonRecord(SANKO_PHOTO_MODE_TITLE, mode ?? { batchId: "", label: "", expiresAt: 0, count: 0 }));
}
