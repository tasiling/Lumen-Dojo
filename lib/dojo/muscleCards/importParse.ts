// 教材素材包的解析：只認結構（標題、粗體小標、清單），不含任何教材文字。
// 匯入腳本用它把內容檔轉成 Notion 紀錄；測試一律用假資料。
import type { LinkType } from "../daoLinks/model";
import type { Annotation, ContentBlock, ContentLayer } from "./content";

export const LAYER_WORDS: Record<string, ContentLayer | "tfh"> = {
  認識: "know", 徒手肌力測試: "mmt", 姿勢評估: "posture", 觸康健檢測: "tfh", 運用: "use",
};
const LAYER_LINE = /^\*\*(認識|徒手肌力測試|姿勢評估|觸康健檢測|運用)([^*]*)\*\*(.*)$/;
const BOLD_LINE = /^\*\*[^*]+\*\*/;
/** 當時的工作筆記，不是卡片內容。 */
const SKIP_LINE = [/^建議理由[:：]/, /^建議[:：]/, /^全零已確認/, /^-\s*對客人的英文解說句[:：]\s*（由你寫）\s*$/];

function headingLevel(line: string): number {
  const m = line.match(/^(#{1,6})\s/);
  return m ? m[1].length : 0;
}

/** 取出某個標題底下的整節（到下一個同級或更高的標題為止）；有 subHeading 時只取那個粗體小標底下的一段。 */
export function extractSection(markdown: string, heading: string, subHeading?: string): string[] | null {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim() === heading.trim());
  if (start < 0) return null;
  const level = headingLevel(lines[start]);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = headingLevel(lines[i]);
    if (h && h <= level) { end = i; break; }
  }
  let body = lines.slice(start + 1, end);
  if (subHeading) {
    const s = body.findIndex((l) => l.trim() === subHeading.trim());
    if (s < 0) return null;
    const rest = body.slice(s + 1);
    const next = rest.findIndex((l) => /^\*\*[^*]+\*\*\s*$/.test(l.trim()));
    body = next < 0 ? rest : rest.slice(0, next);
  }
  return body;
}

/** 去掉分隔線與頭尾空行；中間的內容原樣保留。 */
export function tidy(lines: string[]): string {
  const kept = lines.filter((l) => l.trim() !== "---" && !SKIP_LINE.some((r) => r.test(l.trim())));
  while (kept.length && !kept[0].trim()) kept.shift();
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  return kept.join("\n").replace(/\n{3,}/g, "\n\n");
}

export type ParsedLayers = {
  intro: string;
  layers: Partial<Record<ContentLayer, ContentBlock[]>>;
  /** 觸康健檢測的原文：只列在報表裡核對，不寫進卡片（十四肌的經絡來自目錄）。 */
  tfh: string[];
  /** 不是層名稱的粗體小標，以及它歸到哪一層（給報表看）。 */
  innerLabels: { label: string; layer: ContentLayer | "tfh" }[];
};

/** 依粗體層小標把一段內容分到各層；整塊原樣保存，不拆成固定欄位。 */
export function parseLayers(lines: string[], label?: string): ParsedLayers {
  const intro: string[] = [];
  const blocks: { layer: ContentLayer | "tfh"; subtitle: string; lines: string[] }[] = [];
  const innerLabels: ParsedLayers["innerLabels"] = [];
  let current: (typeof blocks)[number] | null = null;
  for (const line of lines) {
    const t = line.trim();
    const m = t.match(LAYER_LINE);
    if (m) {
      current = { layer: LAYER_WORDS[m[1]], subtitle: `${m[2]}${m[3]}`.trim(), lines: [] };
      blocks.push(current);
      continue;
    }
    if (!current && BOLD_LINE.test(t)) {
      current = { layer: "know", subtitle: "", lines: [] };
      blocks.push(current);
    }
    if (current && BOLD_LINE.test(t)) innerLabels.push({ label: t.replace(/\*\*/g, "").slice(0, 40), layer: current.layer });
    (current ? current.lines : intro).push(line);
  }
  const layers: ParsedLayers["layers"] = {};
  const tfh: string[] = [];
  for (const b of blocks) {
    const markdown = tidy(b.lines);
    if (b.layer === "tfh") {
      if (markdown) tfh.push(markdown);
      continue;
    }
    if (!markdown && !b.subtitle) continue;
    (layers[b.layer] ??= []).push({ ...(label ? { label } : {}), ...(b.subtitle ? { subtitle: b.subtitle } : {}), markdown });
  }
  return { intro: tidy(intro), layers, tfh, innerLabels };
}

function mergeLayers(into: ParsedLayers["layers"], from: ParsedLayers["layers"]) {
  for (const [k, v] of Object.entries(from) as [ContentLayer, ContentBlock[]][]) (into[k] ??= []).push(...v);
}

export type ManifestCard = {
  id: string; nameZh: string; nameEn: string; layout: "single" | "group" | "split-from-shared" | "group-overview";
  source: { file: string; heading: string }; splitNote?: string; annotations?: string[];
};
export type ParsedCard = {
  intro: string; overview: string; layers: Partial<Record<ContentLayer, ContentBlock[]>>; annotations: Annotation[];
  tfh: string[]; innerLabels: ParsedLayers["innerLabels"]; members: string[]; pages: string;
};

/** 標題裡的頁碼，例如「（第 202–203 頁）」→「202–203」。 */
export function pagesFromHeading(heading: string): string {
  const m = heading.match(/第\s*([0-9０-９–\-、，, ]+?)\s*頁/);
  return m ? m[1].trim() : "";
}

/**
 * 依版面把一節轉成卡片內容。
 * excludeHeadings：群組卡裡另外存成共用筆記的 ### 小節（存一份、多處顯示，不再複製進卡片）。
 */
export function parseCard(card: ManifestCard, section: string[], excludeHeadings: string[] = []): ParsedCard {
  const pages = pagesFromHeading(card.source.heading);
  const annotations: Annotation[] = (card.annotations ?? []).map((text) => ({ section: /觸康健/.test(text) ? "tfh" : "know", text }));
  const splitQuote = card.splitNote?.match(/「([^」]+)」/)?.[1] ?? "";
  if (card.layout === "group-overview")
    return { intro: "", overview: tidy(section), layers: {}, annotations, tfh: [], innerLabels: [], members: [], pages };
  if (card.layout !== "group") {
    const parsed = parseLayers(section);
    const intro = [splitQuote, parsed.intro].filter(Boolean).join("\n\n");
    return { intro, overview: "", layers: parsed.layers, annotations, tfh: parsed.tfh, innerLabels: parsed.innerLabels, members: [], pages };
  }
  // group：開頭的共用小節 →「整組」；每條肌肉一個小節；「（整張卡共用）」→ 整張卡的層。
  const subs: { heading: string; lines: string[] }[] = [];
  const pre: string[] = [];
  for (const line of section) {
    if (/^###\s/.test(line)) subs.push({ heading: line.replace(/^###\s+/, "").trim(), lines: [] });
    else (subs.length ? subs[subs.length - 1].lines : pre).push(line);
  }
  const overview: string[] = [];
  const layers: ParsedCard["layers"] = {};
  const tfh: string[] = [];
  const innerLabels: ParsedLayers["innerLabels"] = [];
  const members: string[] = [];
  for (const sub of subs) {
    if (excludeHeadings.some((h) => h.replace(/^#+\s*/, "").trim() === sub.heading)) continue;
    const isShared = /（整張卡共用）/.test(sub.heading);
    const isMember = !isShared && /[A-Za-z]/.test(sub.heading);
    if (!isShared && !isMember) {
      overview.push(`### ${sub.heading}`, "", tidy(sub.lines), "");
      continue;
    }
    const parsed = parseLayers(sub.lines, isMember ? sub.heading : undefined);
    if (isMember) members.push(sub.heading);
    mergeLayers(layers, parsed.layers);
    tfh.push(...parsed.tfh);
    innerLabels.push(...parsed.innerLabels);
    if (parsed.intro) (layers.know ??= []).push({ ...(isMember ? { label: sub.heading } : {}), markdown: parsed.intro });
  }
  return { intro: tidy(pre), overview: tidy(overview), layers, annotations, tfh, innerLabels, members, pages };
}

// ---- 連結 ----

export type NameIndex = { names: [string, string[]][] };
/** 名稱與別名 → 卡片代號（一個名稱可能對到兩張卡，例如胸大肌）。依長度由長到短比對。 */
export function nameIndex(entries: { key: string; names: string[] }[]): NameIndex {
  const map = new Map<string, Set<string>>();
  for (const e of entries) for (const n of e.names) if (n) (map.get(n) ?? map.set(n, new Set()).get(n)!).add(e.key);
  return { names: [...map.entries()].map(([n, s]) => [n, [...s]] as [string, string[]]).sort((a, b) => b[0].length - a[0].length) };
}
/** 「上、下斜方肌」這類省略寫法展開成完整名稱。 */
const EXPANSIONS: [RegExp, string][] = [
  [/上、下斜方肌/g, "上斜方肌、下斜方肌"],
  [/中、下斜方肌/g, "中斜方肌、下斜方肌"],
  [/腓骨長肌與短肌/g, "腓骨長肌、腓骨短肌"],
];
export function findCards(text: string, index: NameIndex): { keys: string[]; hits: string[] } {
  let s = text;
  for (const [r, v] of EXPANSIONS) s = s.replace(r, v);
  const keys: string[] = [];
  const hits: string[] = [];
  for (let i = 0; i < s.length;) {
    const hit = index.names.find(([n]) => s.startsWith(n, i));
    if (hit) {
      hits.push(hit[0]);
      for (const k of hit[1]) if (!keys.includes(k)) keys.push(k);
      i += hit[0].length;
    } else i++;
  }
  return { keys, hits };
}
/** 像肌肉名稱、但不在任何卡上的詞（例如屈拇長肌）：列進報表，不建卡也不建連結。 */
const GENERIC = /^(協同肌|拮抗肌|屈肌|伸肌|外旋肌|內旋肌|頸部屈肌|頸部伸肌|軀幹屈肌|肌|內在肌|長肌|短肌|三頭肌|小腿三頭肌|抗重力肌|深層外旋肌六條|核心肌)$/;
export function unknownMuscleWords(text: string, index: NameIndex): string[] {
  let s = text;
  for (const [r, v] of EXPANSIONS) s = s.replace(r, v);
  for (const [n] of index.names) s = s.split(n).join("　");
  const words = s.match(/[一-鿿]{1,6}肌/g) ?? [];
  return [...new Set(words.filter((w) => !GENERIC.test(w) && !/^(的|和|與|對|及|是|在|把|為|讓|頁|列|兩條|互相)/.test(w) && !/(協同肌|屈肌|伸肌)$/.test(w)))];
}

const TYPE_WORDS: [RegExp, LinkType | "posture" | "group" | "problem" | "other"][] = [
  [/^協同/, "synergist"], [/^拮抗/, "antagonist"], [/^同一個動作/, "same-action"], [/^同一個測試/, "same-test"],
  [/^同一個姿勢型態/, "posture"], [/^同一個群組/, "group"], [/^同一個問題/, "problem"], [/^其他相連/, "other"],
];
export type ExtractedLink = { type: LinkType; a: string; b: string; note: string; line: number };
export type LinkReport = {
  links: ExtractedLink[];
  /** 每一行抽到什麼，給報表逐行核對。 */
  lines: { line: number; type: string; text: string; pairs: [string, string][]; unknown: string[]; skipped?: string }[];
  other: { line: number; text: string; cards: string[]; unknown: string[] }[];
};

/** 在最外層（不在括號裡）依分隔字切開。 */
function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of text) {
    if ("（(".includes(ch)) depth++;
    if ("）)".includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === sep) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}
function topColon(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ("（(".includes(ch)) depth++;
    if ("）)".includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "：" || ch === ":")) return i;
  }
  return -1;
}
const pairsOf = (xs: string[], ys: string[]) => xs.flatMap((x) => ys.filter((y) => y !== x).map((y) => [x, y] as [string, string]));
const clique = (xs: string[]) => xs.flatMap((x, i) => xs.slice(i + 1).filter((y) => y !== x).map((y) => [x, y] as [string, string]));

/** 一段連結文字 → 端點配對。規則：「A—B、—C」以 A 為中心；拮抗用最外層的「對」分兩邊；冒號前是卡就以它為中心，否則冒號前是說明、後面彼此相連。 */
export function pairsForSegment(type: LinkType, segment: string, index: NameIndex): [string, string][] {
  if (type === "antagonist") {
    const sides = splitTop(segment, "對").filter((s) => !/^側|^應/.test(s));
    if (sides.length >= 2) {
      const left = findCards(sides[0], index).keys;
      const right = findCards(sides.slice(1).join("對"), index).keys;
      return pairsOf(left, right);
    }
  }
  const dash = segment.indexOf("—");
  if (dash >= 0) {
    const hub = findCards(segment.slice(0, dash), index).keys;
    const spokes = findCards(segment.slice(dash + 1), index).keys;
    return pairsOf(hub, spokes);
  }
  const colon = topColon(segment);
  if (colon >= 0) {
    const head = findCards(segment.slice(0, colon), index).keys;
    const rest = findCards(segment.slice(colon + 1), index).keys;
    if (head.length && rest.length) return pairsOf(head, rest);
    // 「A、B、C：屈髖」：冒號後只是說明，前面的卡彼此相連。
    if (head.length) return clique(head);
    return clique(rest);
  }
  return clique(findCards(segment, index).keys);
}

/** 從「連結」「知識網連結」段落抽出四種手動類型的連結，以及「其他相連」的句子。 */
export function parseLinkSection(lines: { text: string; line: number }[], index: NameIndex): LinkReport {
  const report: LinkReport = { links: [], lines: [], other: [] };
  let parentType: (typeof TYPE_WORDS)[number][1] | null = null;
  let parentNote = "";
  for (const { text, line } of lines) {
    const m = text.match(/^(\s*)-\s+(.*)$/);
    if (!m) continue;
    const indent = m[1].length;
    let body = m[2].trim();
    let type: (typeof TYPE_WORDS)[number][1] | null = parentType;
    let headerNote = parentNote;
    if (indent === 0) {
      const t = TYPE_WORDS.find(([r]) => r.test(body));
      type = t ? t[1] : null;
      const rest = body.replace(/^(協同|拮抗|同一個動作|同一個測試|同一個姿勢型態|同一個群組|同一個問題|其他相連)/, "");
      const paren = rest.match(/^（([^）]*)）/)?.[1] ?? "";
      headerNote = paren;
      const inline = rest.replace(/^（[^）]*）/, "");
      if (/^[：:，,]/.test(inline)) {
        parentType = type;
        parentNote = headerNote;
        body = inline.replace(/^[：:，,]\s*/, "");
        // 「同一個動作，頭頸伸展（…）：…」：逗號後到冒號前是說明，留在 body 裡由冒號規則處理。
      } else {
        parentType = type;
        parentNote = headerNote;
        continue;
      }
    }
    if (!type) continue;
    if (type === "other") {
      const found = findCards(body, index);
      report.other.push({ line, text: body, cards: found.keys, unknown: unknownMuscleWords(body, index) });
      continue;
    }
    if (type === "posture" || type === "group" || type === "problem") {
      report.lines.push({ line, type, text: body, pairs: [], unknown: unknownMuscleWords(body, index), skipped: "由 manifest 建立" });
      continue;
    }
    const pairs: [string, string][] = [];
    for (const seg of splitTop(body, "；")) pairs.push(...pairsForSegment(type, seg, index));
    const unique = [...new Map(pairs.map(([a, b]) => [[a, b].sort().join("|"), [a, b] as [string, string]])).values()];
    const note = [body, headerNote ? `（${headerNote}）` : ""].join("");
    report.lines.push({ line, type, text: body, pairs: unique, unknown: unknownMuscleWords(body, index) });
    for (const [a, b] of unique) report.links.push({ type, a, b, note, line });
  }
  return report;
}

/** 同一組肌肉、同一種類型只建一條；說明合併。 */
export function mergeLinks(links: ExtractedLink[]): { type: LinkType; a: string; b: string; note: string }[] {
  const map = new Map<string, { type: LinkType; a: string; b: string; notes: string[] }>();
  for (const l of links) {
    const [a, b] = [l.a, l.b].sort();
    const k = `${l.type}|${a}|${b}`;
    const cur = map.get(k) ?? map.set(k, { type: l.type, a, b, notes: [] }).get(k)!;
    if (!cur.notes.includes(l.note)) cur.notes.push(l.note);
  }
  return [...map.values()].map((v) => ({ type: v.type, a: v.a, b: v.b, note: v.notes.join("；") }));
}
