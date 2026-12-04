// 英文解說練習：複製到外部 AI 練習，成果貼回。站內不呼叫 AI。
// 每次練習存成一筆紀錄，不算分、不合併。純函式，伺服器與畫面共用。
import { LearningError } from "../learningFoundation/model";
import { SECTIONS, type SectionKey } from "./model";

export const ENGLISH_PREFIX = "行光肌肉英文練習-";
export const ENGLISH_FORMAT = "肌肉卡英文解說/v1";
export const DEFAULT_LEVEL = "B1，目標 B2";
const BLOCK_START = `===${ENGLISH_FORMAT}===`;
const BLOCK_END = "===練習結束===";

export type EnglishRevision = { original: string; revised: string; reason: string };
export type EnglishRoleplay = { question: string; answer: string; revised: string };
export type EnglishVocab = { key: string; english: string; chinese: string; usage: string };
export type ContextDispatch = {
  dispatchId: string;
  requestFingerprint: string;
  projectId: string;
  projectTitle: string;
  unitId: string;
  unitTitle: string;
  keys: string[];
  status: "pending" | "synced" | "failed" | "unknown";
  error: string;
  sentAt: string;
  syncedAt: string | null;
};
export type EnglishPracticeRecord = {
  schema: 1;
  recordType: "muscle-english-practice";
  owner: string;
  id: string;
  cardKey: string;
  practicedOn: string;
  level: string;
  final: string;
  revisions: EnglishRevision[];
  roleplay: EnglishRoleplay[];
  vocab: EnglishVocab[];
  raw: string;
  problems: string[];
  contextRoom: ContextDispatch[];
  createdAt: string;
};
/** 英文程度：複製前可以修改；空白就用預設值。 */
export function validLevel(value: unknown): string {
  if (value === undefined || value === null || value === "") return DEFAULT_LEVEL;
  if (typeof value !== "string" || value.length > 80) throw new LearningError("英文程度格式不正確");
  return value.trim() || DEFAULT_LEVEL;
}
export const englishTitle = (cardKey: string, createdAt: string, id: string) =>
  `${ENGLISH_PREFIX}${cardKey}-${createdAt.replace(/[-:.TZ]/g, "").slice(0, 14)}-${id.slice(0, 8)}`;

/** 語境修習室只收片語或句子：單一個英文字會被略過。 */
export const isSingleWord = (text: string) => /^[A-Za-z]+(?:['’-][A-Za-z]+)*$/.test(text.trim());
export const vocabKey = (english: string) => english.normalize("NFKC").trim().toLocaleLowerCase("en").replace(/\s+/g, " ");

/** 英文解說包：卡片名稱、卡片內容（只放有內容的層）、情境、程度、規則與回傳格式。 */
export function buildEnglishPackage(input: {
  nameZh: string; nameEn: string; level: string; content: { section: SectionKey; lines: string[] }[];
}): string | null {
  if (!input.content.length) return null;
  const level = input.level.trim() || DEFAULT_LEVEL;
  return [
    `【肌肉卡英文解說包｜${ENGLISH_FORMAT}】`,
    `卡片：${input.nameZh}${input.nameEn ? `（${input.nameEn}）` : ""}`,
    "",
    "情境：我在澳洲做按摩，要用英文向客人說明三件事：",
    "1. 這條肌肉在哪裡、做什麼。",
    "2. 它和客人不舒服的地方可能有什麼關係。",
    "3. 按摩時我會怎麼處理。",
    `我的英文程度：${level}`,
    "",
    "請照下面的規則陪我練習：",
    "1. 先列出這張卡的關鍵英文。每個詞分成「專業說法」和「客人聽得懂的說法」，並附中文。",
    "2. 我開口之前，不要先給完整的解說；先請我自己用英文說或寫一次。",
    "3. 我寫完後，逐句修改，每句說明改了什麼、為什麼這樣改。",
    "4. 我說「給我範例」時才可以給範例，而且要標明是 AI 範例。定稿一定要是我自己改過的版本。",
    "5. 角色扮演：你扮演客人，問兩到三個問題（例如為什麼這裡這麼緊）。我回答後，再幫我修改。",
    "6. 只能使用下面卡片裡的事實，不要補充卡片以外的解剖知識。",
    "7. 用按摩工作的說法：多用 may、often 這類字眼，不做診斷，也不保證療效。",
    "8. 我說「結束」時，照最後的回傳格式輸出，放在同一個程式碼區塊裡，標記行原樣照抄。",
    "",
    "===卡片內容===",
    ...input.content.flatMap((c) => [`【${SECTIONS[c.section].label}】`, ...c.lines, ""]),
    "===回傳格式===",
    BLOCK_START,
    `卡片：${input.nameZh}`,
    "我的定稿：（我最後版本的英文解說，原樣照抄）",
    "修改紀錄：（每一句寫成：我原本寫的 → 修改後 → 原因）",
    "角色扮演：（每一題寫成：客人的問題／我的回答／修改後）",
    "生詞：（每一行寫成：英文｜中文｜在我的句子裡怎麼用）",
    BLOCK_END,
  ].join("\n");
}

export type ParsedEnglish = {
  final: string;
  revisions: EnglishRevision[];
  roleplay: EnglishRoleplay[];
  vocab: EnglishVocab[];
  problems: string[];
  /** 卡片不符或沒有定稿：這種貼回不能保存。 */
  fatal: boolean;
};
const strip = (line: string) => line.trim().replace(/^(?:[-*•]|\d+[.)、])\s*/, "").trim();
/** 解析貼回的成果。看不懂的行列出原因，不猜。 */
export function parseEnglishReturn(raw: string, nameZh: string): ParsedEnglish {
  const out: ParsedEnglish = { final: "", revisions: [], roleplay: [], vocab: [], problems: [], fatal: false };
  const text = raw.replace(/\r\n?/g, "\n");
  const start = text.indexOf(BLOCK_START);
  if (start < 0) {
    out.problems.push(`沒有找到「${BLOCK_START}」標記行，請要 AI 依英文解說包最後的回傳格式重新輸出。`);
    out.fatal = true;
    return out;
  }
  let body = text.slice(start + BLOCK_START.length);
  const end = body.indexOf(BLOCK_END);
  if (end < 0) out.problems.push(`沒有找到結尾的「${BLOCK_END}」，只讀到貼上內容的最後。`);
  else body = body.slice(0, end);
  body = body.replace(/\n?```\s*$/, "");
  const fields: Record<string, string[]> = {};
  let current = "";
  for (const line of body.split("\n")) {
    const m = line.match(/^\s*(卡片|我的定稿|修改紀錄|角色扮演|生詞)\s*[:：]\s*(.*)$/);
    if (m) {
      current = m[1];
      fields[current] = m[2].trim() ? [m[2]] : [];
    } else if (current) fields[current].push(line);
  }
  const card = (fields.卡片 ?? []).join(" ").trim();
  if (card && card !== nameZh) {
    out.problems.push(`貼回的卡片是「${card}」，不是「${nameZh}」，沒有收進來。`);
    out.fatal = true;
  }
  out.final = (fields.我的定稿 ?? []).join("\n").trim();
  if (!out.final) {
    out.problems.push("沒有「我的定稿」，這次練習不能保存。");
    out.fatal = true;
  }
  const lines = (key: string) => (fields[key] ?? []).map(strip).filter(Boolean);
  if (!fields.修改紀錄) out.problems.push("沒有「修改紀錄」段落。");
  for (const line of lines("修改紀錄")) {
    const parts = line.split(/\s*(?:→|->|⇒)\s*/);
    if (parts.length === 3 && parts.every((p) => p.trim())) out.revisions.push({ original: parts[0], revised: parts[1], reason: parts[2] });
    else out.problems.push(`修改紀錄這一行不是「原本 → 修改後 → 原因」三段，沒有收進來：${line.slice(0, 120)}`);
  }
  if (!fields.角色扮演) out.problems.push("沒有「角色扮演」段落。");
  for (const line of lines("角色扮演")) {
    const parts = line.split(/\s*[／]\s*/);
    if (parts.length === 3 && parts.every((p) => p.trim())) out.roleplay.push({ question: parts[0], answer: parts[1], revised: parts[2] });
    else out.problems.push(`角色扮演這一行不是「客人的問題／我的回答／修改後」三段，沒有收進來：${line.slice(0, 120)}`);
  }
  if (!fields.生詞) out.problems.push("沒有「生詞」段落。");
  const seen = new Set<string>();
  for (const line of lines("生詞")) {
    const parts = line.split(/\s*[｜|]\s*/);
    if (parts.length === 3 && parts[0].trim() && parts[1].trim()) {
      const key = vocabKey(parts[0]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.vocab.push({ key, english: parts[0].trim(), chinese: parts[1].trim(), usage: parts[2].trim() });
    } else out.problems.push(`生詞這一行不是「英文｜中文｜用法」三段，沒有收進來：${line.slice(0, 120)}`);
  }
  return out;
}

/** 這張卡所有練習的生詞，同一個詞只列一次（以最新一次為準），並註明送過語境修習室沒有。 */
export function cardVocab(records: EnglishPracticeRecord[]) {
  const map = new Map<string, EnglishVocab & { recordId: string; practicedOn: string; sent: boolean }>();
  const sorted = [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const sentKeys = new Set(sorted.flatMap((r) => r.contextRoom.filter((d) => d.status === "synced").flatMap((d) => d.keys)));
  for (const r of sorted) for (const v of r.vocab) map.set(v.key, { ...v, recordId: r.id, practicedOn: r.practicedOn, sent: sentKeys.has(v.key) });
  return [...map.values()];
}
