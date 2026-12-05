/**
 * 找出和一段文字相關的野採：新素材進來時、寫作時、寫完覺察或閱讀筆記之後，把以前收過的帶出來。
 * 不呼叫 AI，只比對文字：採集的主題標籤出現在這段文字裡，或重點句、標題和這段文字用詞相近。純函式。
 */

export type RelatableCapture = {
  id: string; title: string; status: string; capturedAt: string;
  tags: string[]; quotes: string[];
  /** Extra words to match on, such as the opening of the original or why it was kept. */
  extra?: string;
};

export type RelatedCapture = {
  id: string; title: string; status: string; capturedAt: string; tags: string[];
  /** The picked sentence to show, if any. */
  quote: string;
  /** Why it was brought up, in the owner's language. */
  why: string;
};

const FILLER = /[的了是在和與而或我你他她它很也就都這那有不個們會要說嗎呢吧啊喔把被讓給對從到去來於一]/;

/** Adjacent pairs of Chinese characters and whole Latin words, without pairs made of filler characters. */
export function relatedTerms(text: string): Set<string> {
  const out = new Set<string>();
  const clean = String(text ?? "").normalize("NFKC").toLowerCase();
  for (const run of clean.match(/[㐀-鿿]+|[a-z][a-z0-9]{1,}/g) ?? []) {
    if (/^[a-z]/.test(run)) { if (run.length > 2) out.add(run); continue; }
    for (let i = 0; i + 1 < run.length; i++) {
      const pair = run.slice(i, i + 2);
      if (!FILLER.test(pair)) out.add(pair);
    }
  }
  return out;
}

/**
 * The captures most related to `text`, best first. A capture counts when one of its topic labels appears in the
 * text, or when at least `minShared` distinct terms are shared with its sentences and title.
 */
export function relatedCaptures(text: string, captures: RelatableCapture[], options: { excludeId?: string; limit?: number; minShared?: number } = {}): RelatedCapture[] {
  const body = String(text ?? "").normalize("NFKC").toLowerCase();
  const terms = relatedTerms(body);
  if (terms.size < 3) return [];
  const minShared = options.minShared ?? 4;
  const scored: { item: RelatedCapture; score: number }[] = [];
  for (const capture of captures) {
    if (capture.id === options.excludeId) continue;
    const tagHits = capture.tags.filter((tag) => tag.length >= 2 && body.includes(tag.normalize("NFKC").toLowerCase()));
    const own = relatedTerms([capture.title, ...capture.quotes, capture.extra ?? ""].join("\n"));
    let shared = 0;
    for (const term of own) if (terms.has(term)) shared++;
    if (!tagHits.length && shared < minShared) continue;
    // Shared terms count for less in a long capture, so a short, focused one is not buried.
    const score = tagHits.length * 5 + shared / Math.sqrt(Math.max(own.size, 9));
    scored.push({ score, item: {
      id: capture.id, title: capture.title, status: capture.status, capturedAt: capture.capturedAt, tags: capture.tags,
      quote: capture.quotes[0] ?? "",
      why: tagHits.length ? "同樣談到 " + tagHits.slice(0, 3).map((tag) => "#" + tag).join("、") : "用詞相近",
    } });
  }
  return scored.sort((a, b) => b.score - a.score || b.item.capturedAt.localeCompare(a.item.capturedAt)).slice(0, options.limit ?? 3).map((row) => row.item);
}

/** One line for a LINE message: how many related captures there are and the first titles. "" when none. */
export function relatedLine(found: RelatedCapture[]): string {
  if (!found.length) return "";
  const names = found.slice(0, 2).map((item) => "〈" + (item.title.length > 18 ? item.title.slice(0, 17) + "…" : item.title) + "〉").join("、");
  return `你之前收過 ${found.length} 則相關的：${names}${found.length > 2 ? " 等" : ""}`;
}
