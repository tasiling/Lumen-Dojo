import "server-only";
import { createKnowledgeEntry } from "@/lib/notion/mutations";
import { notion, withNotionRateLimit } from "@/lib/notion/client";
import { archiveJsonRecordById, listJsonRecords, updateJsonRecordById } from "../notionStore";
import { learningOwner } from "../learningFoundation/store";
import { withLearningWriteLock } from "../learningFoundation/fileLock";
import { createPracticeOnce } from "../learningFoundation/practiceWrite";
import { muscleService } from "./service";

// 肌肉卡、型態卡、答題紀錄與道藏連結都存在 DB14，與學習底座共用擁有者與寫入鎖。
export const muscleCards = muscleService({
  owner: learningOwner,
  list: (prefix) => listJsonRecords(prefix),
  create: async (title, value, identity) => {
    await createPracticeOnce(identity, () =>
      createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, { retryCreate: false }),
    );
  },
  update: (id, prefix, title, value) => updateJsonRecordById(id, prefix, title, value),
  archive: async (id, prefix) => {
    await archiveJsonRecordById(id, prefix);
  },
  exclusive: withLearningWriteLock,
  // 圖片紀錄的頁面內文第一個圖片區塊；Notion 給的檔案網址有時效，所以每次現取、不存。
  imageUrl: async (pageId) => {
    const children = await withNotionRateLimit(() => notion().blocks.children.list({ block_id: pageId, page_size: 10 }));
    for (const block of children.results) {
      if (!("type" in block) || block.type !== "image") continue;
      const image = block.image;
      return image.type === "file" ? image.file.url : image.type === "external" ? image.external.url : null;
    }
    return null;
  },
});
