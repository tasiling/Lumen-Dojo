import "server-only";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createKnowledgeEntry } from "@/lib/notion/mutations";
import { notion, withNotionRateLimit } from "@/lib/notion/client";
import { archiveJsonRecordById, listJsonRecords, updateJsonRecordById } from "../../notionStore";
import { learningOwner } from "../../learningFoundation/store";
import { withLearningWriteLock } from "../../learningFoundation/fileLock";
import { createPracticeOnce } from "../../learningFoundation/practiceWrite";
import { importJobs, type ImportJobs } from "./jobs";
import type { ImportRepository } from "./runner";

// 正式站上的匯入：用伺服器既有的 Notion 密鑰寫 DB14；素材包只放在暫存資料夾。
const repository: ImportRepository = {
  owner: learningOwner,
  list: (prefix) => listJsonRecords(prefix),
  create: async (title, value, identity) => {
    await createPracticeOnce(identity, () => createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, { retryCreate: false }));
  },
  update: (id, prefix, title, value) => updateJsonRecordById(id, prefix, title, value),
  archive: async (id, prefix) => { await archiveJsonRecordById(id, prefix); },
  // 圖片先上傳到 Notion，再建立一筆紀錄，圖片放在頁面內文；畫面顯示時再取當下有效的網址。
  createImage: async (title, value, image, identity) => {
    await createPracticeOnce(identity, async () => {
      const client = notion();
      const upload = await withNotionRateLimit(() => client.fileUploads.create({ mode: "single_part", filename: image.file, content_type: "image/jpeg" }));
      await withNotionRateLimit(() => client.fileUploads.send({
        file_upload_id: upload.id,
        file: { filename: image.file, data: new Blob([new Uint8Array(image.bytes)], { type: "image/jpeg" }) },
      }));
      return createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, {
        retryCreate: false,
        children: [{ type: "image", image: { type: "file_upload", file_upload: { id: upload.id }, caption: [{ type: "text", text: { content: image.caption } }] } }],
      });
    });
  },
  exclusive: withLearningWriteLock,
};

// 同一個伺服器程序只有一份工作管理（開發模式重新載入模組時沿用）。
const holder = globalThis as unknown as { __muscleImportJobs?: ImportJobs };
export const muscleImport = holder.__muscleImportJobs ??= importJobs({
  dir: join(tmpdir(), "lumen-muscle-import"),
  owner: learningOwner,
  repo: () => repository,
});
