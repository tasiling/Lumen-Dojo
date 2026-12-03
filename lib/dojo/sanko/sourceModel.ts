/** 找主軸的素材分組，順序就是畫面上「瀏覽全部素材」的順序。 */
export const SANKO_GROUPS = ["本月能量流", "織光杼", "野採淬鍊", "洞察卡", "道藏長期問題", "野採採集", "發布回看"] as const;
export type SankoSource = { id: string; group: string; date: string; title: string; text: string };

/** 給 GPT 看的素材編號要短：類別字首加 Notion 編號的前八碼。 */
export function sankoSourceId(kind: string, notionId: string) {
  return kind + "-" + notionId.replace(/-/g, "").slice(0, 8).toLowerCase();
}

/** 素材原文：去掉空段落，太長的只留前面（GPT 指令會整段帶入）。 */
export function sankoText(parts: (string | false | null | undefined)[], limit = 1500) {
  const text = parts.filter((p): p is string => typeof p === "string" && !!p.trim()).map((p) => p.trim()).join("\n\n");
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}

type FeedbackEntry = {
  id?: string; kind?: string; n?: number; prompt?: string; title?: string; method?: string;
  feedback?: { note?: string; at?: string } | null;
  release?: { date?: string; responses?: { channel?: string; text?: string }[] } | null;
};
type FeedbackBatch = { data: { id?: string; days?: { n?: number; date?: string }[]; entries?: Record<string, FeedbackEntry> }; deletedAt?: string | null };
const TIER: Record<string, string> = { morning: "晨光", daylight: "日光", third: "第三更" };
const shortHash = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0; return h.toString(16).padStart(8, "0"); };

/** 「發布回看」：發布稿裡記下的交流回看（以及先前在製作台記的回看），下一批找主軸時當素材。 */
export function sankoFeedbackSources(batches: FeedbackBatch[]): SankoSource[] {
  const out: SankoSource[] = [];
  for (const { data: b, deletedAt } of batches) {
    if (deletedAt) continue;
    for (const e of Object.values(b.entries ?? {})) {
      const notes = [
        ...(e.release?.responses ?? []).filter((r) => r.text?.trim()).map((r) => (r.channel ? r.channel + "：" : "") + r.text!.trim()),
        ...(e.feedback?.note?.trim() ? [e.feedback.note.trim()] : []),
      ];
      if (!notes.length || !e.id) continue;
      const note = notes.join("\n");
      const date = (b.days ?? []).find((d) => d.n === e.n)?.date ?? "";
      const topic = (e.kind === "third" ? e.title : e.prompt)?.split("\n")[0]?.trim() ?? "";
      const md = date ? Number(date.slice(5, 7)) + "/" + Number(date.slice(8, 10)) + " " : "";
      out.push({ id: "p-" + shortHash(e.id), group: "發布回看", date: (e.release?.date || e.feedback?.at || date).slice(0, 10),
        title: md + (TIER[e.kind ?? ""] ?? "") + "：" + (topic || "（沒有題目）"),
        text: sankoText([topic && "題目：" + topic, "讀者的回應：" + note]) });
    }
  }
  return out;
}
