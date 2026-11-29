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
