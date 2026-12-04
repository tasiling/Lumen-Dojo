/**
 * 野採的「翻閱卡」：AI 從一則採集的原文逐字挑出重點句、貼上主題標籤，讓回看時能快速翻過去。
 * AI 只挑選與分類，不寫摘要、不寫觀點。重點句必須逐字出現在原文裡，沒通過的不採用。純函式，前後端共用。
 */

export type GlanceState = "done" | "skipped" | "failed";

export type CaptureGlance = {
  /** Sentences copied word for word from the original, at most three. */
  quotes: string[];
  /** Topic labels. `tagsBy` says whether the owner has edited them. */
  tags: string[];
  tagsBy: "ai" | "me";
  state: GlanceState;
  at: string;
  model: string;
  /** Fingerprint of the original the quotes were picked from; a changed original is processed again. */
  hash: string;
  costUsd: number;
};

export const GLANCE_MIN_CHARS = 40;
export const GLANCE_MAX_QUOTES = 3;
export const GLANCE_MAX_TAGS = 4;
const QUOTE_MAX = 90, TAG_MAX = 10;

const squash = (text: string) => text.replace(/\s+/g, "");

/** A short, stable fingerprint of the original (FNV-1a over the text without whitespace). */
export function glanceHash(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of squash(text)) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0") + ":" + [...squash(text)].length;
}

/** Keeps only the quotes that appear word for word in the original (whitespace aside), shortest reasonable first three. */
export function verbatimQuotes(original: string, quotes: unknown): string[] {
  const body = squash(original), out: string[] = [];
  for (const item of Array.isArray(quotes) ? quotes : []) {
    const text = typeof item === "string" ? item.trim().replace(/^[「『"“]+|[」』"”]+$/g, "").trim() : "";
    const key = squash(text);
    if ([...key].length < 6 || [...text].length > QUOTE_MAX || !body.includes(key)) continue;
    if (out.some((kept) => squash(kept).includes(key) || key.includes(squash(kept)))) continue;
    out.push(text);
    if (out.length === GLANCE_MAX_QUOTES) break;
  }
  return out;
}

/** Topic labels: short words without punctuation or a leading #, no repeats, at most four. */
export function cleanGlanceTags(tags: unknown): string[] {
  const out: string[] = [];
  for (const item of Array.isArray(tags) ? tags : []) {
    const text = typeof item === "string" ? item.replace(/^[#＃\s]+/, "").replace(/[\s，,。.、；;：:！!？?「」『』"“”]/g, "").trim() : "";
    if (!text || [...text].length > TAG_MAX || out.includes(text)) continue;
    out.push(text);
    if (out.length === GLANCE_MAX_TAGS) break;
  }
  return out;
}

export function normalizeGlance(value: unknown): CaptureGlance | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  const state = v.state === "done" || v.state === "skipped" || v.state === "failed" ? v.state : null;
  if (!state || typeof v.hash !== "string" || typeof v.at !== "string") return undefined;
  return {
    quotes: (Array.isArray(v.quotes) ? v.quotes : []).filter((q): q is string => typeof q === "string" && q.length <= QUOTE_MAX * 2).slice(0, GLANCE_MAX_QUOTES),
    tags: cleanGlanceTags(v.tags), tagsBy: v.tagsBy === "me" ? "me" : "ai", state,
    at: v.at.slice(0, 40), model: typeof v.model === "string" ? v.model.slice(0, 80) : "", hash: v.hash.slice(0, 40),
    costUsd: typeof v.costUsd === "number" && Number.isFinite(v.costUsd) && v.costUsd >= 0 ? v.costUsd : 0,
  };
}

/** True when this original still needs its card made: never processed, or the original changed since. */
export function needsGlance(original: string, glance: CaptureGlance | undefined): boolean {
  if ([...squash(original)].length < GLANCE_MIN_CHARS) return false;
  if (!glance) return true;
  // A failed attempt is tried again after a day; a finished or skipped one only when the original changed.
  if (glance.hash !== glanceHash(original)) return true;
  return glance.state === "failed" && Date.now() - Date.parse(glance.at) > 86_400_000;
}

/** What the model's month has cost so far, from the cards made this calendar month (UTC). */
export function glanceSpentThisMonth(glances: (CaptureGlance | undefined)[], now = new Date()): number {
  const month = now.toISOString().slice(0, 7);
  return glances.reduce((sum, g) => sum + (g && g.at.startsWith(month) ? g.costUsd : 0), 0);
}

/** The labels already in use, most used first, offered to the model so the same topic keeps one name. */
export function glanceTagCounts(glances: (CaptureGlance | undefined)[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const g of glances) for (const tag of g?.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * 每天一則：從沉睡的採集裡固定挑一則（同一天不變）。挑收下超過兩週、還沒採用的，已經淡出的也算；
 * 有重點句的優先。沒有符合的就回傳 null。
 */
export function pickDailyCapture<T extends { id: string; status: string; capturedAt: string; glance?: CaptureGlance }>(
  captures: T[], day: string, skipped: string[] = [],
): T | null {
  const before = new Date(Date.parse(day + "T00:00:00Z") - 14 * 86_400_000).toISOString();
  const asleep = captures.filter((c) => c.status !== "adopted" && c.capturedAt < before && !skipped.includes(c.id));
  const pool = asleep.some((c) => c.glance?.quotes.length) ? asleep.filter((c) => c.glance?.quotes.length) : asleep;
  if (!pool.length) return null;
  let h = 0;
  for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [...pool].sort((a, b) => a.id.localeCompare(b.id))[h % pool.length];
}
