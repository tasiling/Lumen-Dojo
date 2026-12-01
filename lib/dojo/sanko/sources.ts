import "server-only";
import { listInsightCards, listMonthlyThemes } from "@/lib/notion/queries";
import { insightUsable } from "@/lib/reading/insightUse";
import { sourcePolicies } from "../creativeSources/store";
import { CAPTURE_TITLE_PREFIX, WEAVING_SHUTTLE_TITLE_PREFIX, normalizeCaptureEntry } from "../formal";
import { listJsonRecords } from "../notionStore";
import { normalizeWeavingShuttle } from "../weavingShuttle";
import { listDaoQuestions } from "../daoQuestionStore";
import { SANKO_GROUPS, sankoFeedbackSources, sankoSourceId, sankoText, type SankoSource } from "./sourceModel";
import { sanko } from "./store";

/** 找主軸用的素材：每次即時讀 Notion。某一類讀不到時，其他類照常列出，並告訴畫面哪一類沒讀到。 */
export async function sankoSources(today = new Date()) {
  const errors: string[] = [];
  const safe = async <T,>(group: string, read: () => Promise<T[]>): Promise<T[]> => {
    try { return await read(); } catch { errors.push(group); return []; }
  };
  const policies = await safe("來源設定", () => sourcePolicies.list());
  const hidden = new Set(policies.filter((p) => p.discovery === "private").map((p) => p.ref.sourceType + ":" + p.ref.sourceId.toLowerCase()));
  const blocked = (type: string, id: string) => hidden.has(type + ":" + id.toLowerCase());
  const month = today.toISOString().slice(0, 7), since = new Date(today.getTime() - 30 * 864e5).toISOString();

  const [themes, shuttles, insights, questions, captures, feedback] = await Promise.all([
    safe("本月能量流", async () => (await listMonthlyThemes()).filter((t) => t.月份.replace(/[/.年]/g, "-").startsWith(month)).map((t): SankoSource => ({
      id: sankoSourceId("m", t.id), group: "本月能量流", date: month + "-01", title: t.主題名 || t.月份,
      text: sankoText([t.主題名, t.深度討論題目 && "深度討論題目：" + t.深度討論題目, t.每日互動方向 && "每日互動方向：" + t.每日互動方向]),
    }))),
    safe("織光杼", async () => (await listJsonRecords(WEAVING_SHUTTLE_TITLE_PREFIX)).flatMap((row): SankoSource[] => {
      const s = normalizeWeavingShuttle(row.value, { id: row.id });
      if (!s || s.status === "archived" || s.status === "branched") return [];
      const core = s.coreVersions.find((v) => v.id === s.currentCoreVersionId)?.statement ?? "";
      return [{ id: sankoSourceId("s", s.id), group: "織光杼", date: (s.updatedAt || s.createdAt).slice(0, 10), title: s.title || core,
        text: sankoText([core, s.direction && "方向：" + s.direction, s.sourceSnapshot]) }];
    })),
    safe("洞察卡", async () => (await listInsightCards()).flatMap((c): SankoSource[] => {
      if (!c.insight || !insightUsable(c) || blocked("reading_insight", c.id)) return [];
      if (c.refine) return [{ id: sankoSourceId("r", c.id), group: "野採淬鍊", date: c.createdAt.slice(0, 10), title: c.insight,
        text: sankoText([c.refine.quote && "依據的原文：" + c.refine.quote, "我的原話：" + (c.refine.words || c.insight)]) }];
      return [{ id: sankoSourceId("c", c.id), group: "洞察卡", date: (c.extractedAt || c.createdAt).slice(0, 10), title: c.insight,
        text: sankoText([c.insight, c.action && "行動化：" + c.action, c.result && "感悟與結果：" + c.result]) }];
    })),
    safe("道藏長期問題", async () => (await listDaoQuestions()).map((q): SankoSource => {
      const last = q.versions[q.versions.length - 1];
      return { id: sankoSourceId("q", q.id), group: "道藏長期問題", date: q.updatedAt.slice(0, 10), title: q.title,
        text: sankoText([q.title, last?.text && "目前的想法：" + last.text]) };
    })),
    safe("野採採集", async () => (await listJsonRecords(CAPTURE_TITLE_PREFIX)).flatMap((row): SankoSource[] => {
      const c = normalizeCaptureEntry(row.value, { id: row.id });
      if (!c || c.status === "faded" || blocked("forage_capture", c.id) || (c.capturedAt || c.updatedAt) < since) return [];
      const text = sankoText([c.excerpt, c.forageSummary && "摘要：" + c.forageSummary, c.note && "我的筆記：" + c.note]);
      if (!text) return [];
      return [{ id: sankoSourceId("f", c.id), group: "野採採集", date: (c.capturedAt || c.updatedAt).slice(0, 10), title: c.title || text.slice(0, 40), text }];
    })),
    safe("發布回看", async () => sankoFeedbackSources((await sanko.snapshot()).batches)),
  ]);
  const sources = [...themes, ...shuttles, ...insights, ...questions, ...captures, ...feedback]
    .filter((s) => s.text || s.title)
    .sort((a, b) => b.date.localeCompare(a.date));
  return { groups: SANKO_GROUPS, sources, errors };
}
