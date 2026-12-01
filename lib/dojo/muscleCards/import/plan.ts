// 由素材包建立匯入計畫：要寫哪些紀錄、解析報表。純函式，不碰 Notion。
// 教材文字只會出現在計畫與報表裡（暫存、處理完刪除），不寫進程式。
import { createHash } from "node:crypto";
import type { CardRef } from "../../daoLinks/model";
import {
  MANIFEST_REGIONS, MUSCLES, TOPIC_CONTENT, cardKeyFromManifest, muscleByKey, patternIdFromManifest, tfhEntry,
} from "../catalog";
import type {
  CardContentRecord, ImageRecord, NodeRecord, NotePlacement, PatternContentRecord, SharedNoteRecord, TopicContentRecord,
} from "../content";
import {
  extractSection, mergeLinks, nameIndex, pagesFromHeading, parseCard, parseLinkSection, tidy,
  type ExtractedLink, type LinkReport, type ManifestCard, type ParsedCard,
} from "../importParse";
import type { BundleReader } from "./zip";

export const IMPORT_LINK_PREFIX = "行光道藏連結-";
export type ImportLinkRecord = {
  schema: 1; recordType: "dao-link"; owner: string; id: string; a: CardRef; b: CardRef; type: string; note: string; createdAt: string; origin: "import";
};
export type PlannedImage = { path: string; file: string; record: ImageRecord };
export type ImportPlan = {
  problems: string[];
  cards: { key: string; nameZh: string; parsed: ParsedCard; record: CardContentRecord }[];
  patterns: { id: string; tight: string[]; weak: string[]; weakLabel?: string; record: PatternContentRecord }[];
  notes: { id: string; placement: NotePlacement; record: SharedNoteRecord }[];
  topics: TopicContentRecord[];
  nodes: NodeRecord[];
  images: PlannedImage[];
  links: ImportLinkRecord[];
  report: string;
  summary: Record<string, number>;
};

/** 連結段落裡的簡稱（素材包別名沒有收的）：只用來比對端點。 */
const EXTRA_NAMES: Record<string, string[]> = {
  "deep-rotators": ["深層外旋肌"], "lumbricals-pedis": ["蚓狀肌"], "flexor-hallucis-brevis": ["屈拇短肌"], "dorsal-interossei-pedis": ["背側骨間肌"],
};
/** 共用筆記放在哪一層。 */
const NOTE_LAYERS: Record<string, NotePlacement["layer"]> = {
  "note:test-abc": "mmt", "note:posture-method": "posture", "note:neck-common": "know", "note:elbow-flexors": "mmt",
  "note:hip-abductors": "mmt", "note:calf-tests": "mmt", "note:foot-common": "know", "note:jaw": "know",
};
/** 兩行連結的人工對照（只有行號與卡片代號）。 */
export const LINK_OVERRIDES: Record<string, { pairs: [string, string][]; type?: string; skip?: boolean }> = {
  "content/muscle-cards-thigh-batch7-verified.md:500": { pairs: [["hamstrings", "gastrocnemius"], ["hamstrings", "adductors"], ["hamstrings", "sartorius"]] },
  "content/muscle-cards-neck-batch1-verified.md:244": { pairs: [["sternocleidomastoid", "scalenes"], ["sternocleidomastoid", "deep-neck-flexors"], ["scalenes", "deep-neck-flexors"]] },
};

export const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
function withHash<T extends object>(value: T): T & { hash: string } {
  return { ...value, hash: hashOf(value) };
}
export function importLinkId(owner: string, type: string, a: string, b: string) {
  const h = createHash("sha256").update(JSON.stringify([owner, "muscle-import-link", type, a, b])).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function refOf(member: string): CardRef {
  const i = member.indexOf(":");
  if (i < 0) return { kind: "muscle", id: cardKeyFromManifest(member) };
  const prefix = member.slice(0, i), rest = member.slice(i + 1);
  if (prefix === "posture") return { kind: "posture-pattern", id: patternIdFromManifest(rest) };
  if (prefix === "topic") return { kind: "topic", id: rest };
  if (prefix === "group" || prefix === "problem") return { kind: prefix, id: rest };
  throw new Error(`無法對照：${member}`);
}

type Manifest = {
  cards: (ManifestCard & { region: string; tfhMeridian: string | null; aliases?: string[] })[];
  postureTypes: { id: string; nameEn: string; source: { file: string; heading: string; subHeading?: string }; tight: string[]; weak: string[]; weakLabel?: string }[];
  nodes: { id: string; nameZh: string; members: string[]; note?: string; sourceNote?: string }[];
  sharedNotes: { id: string; titleZh: string; showOn: string | string[]; source: { file: string; heading: string } }[];
  topics: { id: string; nameZh: string; pages: string; source: { file: string; heading: string } }[];
  images: { file: string; page?: number; label: string; layer: string; attachTo: string[] }[];
};

export function buildImportPlan(bundle: BundleReader, owner: string): ImportPlan {
  const problems: string[] = [];
  const json = <T>(path: string): T => {
    const t = bundle.text(path);
    if (!t) throw new Error(`素材包缺少 ${path}`);
    return JSON.parse(t) as T;
  };
  const nodesManifest = json<Pick<Manifest, "postureTypes" | "nodes" | "sharedNotes">>("manifest/nodes.json");
  const m: Manifest = {
    cards: json<{ cards: Manifest["cards"] }>("manifest/cards.json").cards,
    ...nodesManifest,
    topics: json<{ topics: Manifest["topics"] }>("manifest/topics.json").topics,
    images: json<{ images: Manifest["images"] }>("manifest/images.json").images,
  };
  const text = (file: string) => {
    const t = bundle.text(file);
    if (t === null) problems.push(`素材包缺少內容檔：${file}`);
    return t ?? "";
  };

  // ---- 目錄核對 ----
  for (const c of m.cards) {
    const key = cardKeyFromManifest(c.id);
    const entry = muscleByKey(key);
    if (!entry) problems.push(`目錄沒有這張卡：${c.id}（${c.nameZh}）`);
    else {
      if (entry.name !== c.nameZh) problems.push(`名稱不同：${key} 目錄是「${entry.name}」，manifest 是「${c.nameZh}」`);
      if (MANIFEST_REGIONS[c.region] !== entry.region) problems.push(`部位不同：${key}`);
      if ((tfhEntry(key)?.meridian ?? null) !== c.tfhMeridian) problems.push(`觸康健經絡不同：${key}`);
    }
  }
  for (const mu of MUSCLES) if (!m.cards.some((c) => cardKeyFromManifest(c.id) === mu.key)) problems.push(`目錄有、manifest 沒有：${mu.key}`);
  const index = nameIndex(m.cards.map((c) => ({ key: cardKeyFromManifest(c.id), names: [c.nameZh, ...(c.aliases ?? []), ...(EXTRA_NAMES[c.id] ?? [])] })));

  // ---- 共用筆記 ----
  const notes = m.sharedNotes.map((n) => {
    const section = extractSection(text(n.source.file), n.source.heading);
    if (!section) problems.push(`找不到共用筆記：${n.id}`);
    const id = n.id.replace(/^note:/, "");
    const placement: NotePlacement = {
      id, title: n.titleZh, layer: NOTE_LAYERS[n.id] ?? "know",
      cards: typeof n.showOn === "string" ? "all" : n.showOn.map(cardKeyFromManifest), patterns: n.id === "note:posture-method",
    };
    const record = withHash({
      schema: 1 as const, recordType: "muscle-shared-note" as const, owner, id, title: n.titleZh,
      source: `Muscle Manual 第五版，第 ${pagesFromHeading(n.source.heading)} 頁`, markdown: tidy(section ?? []),
    });
    return { id, file: n.source.file, heading: n.source.heading, placement, record };
  });

  // ---- 連結段落 ----
  const files = [...new Set(m.cards.map((c) => c.source.file))].sort();
  const extracted: ExtractedLink[] = [];
  const otherLines: (LinkReport["other"][number] & { file: string })[] = [];
  const linkReports: { file: string; lines: (LinkReport["lines"][number] & { override?: boolean })[] }[] = [];
  for (const file of files) {
    const lines = text(file).replace(/\r\n?/g, "\n").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!/^##\s+(連結|知識網連結)/.test(lines[i])) continue;
      const body: { text: string; line: number }[] = [];
      for (let j = i + 1; j < lines.length && !/^##\s/.test(lines[j]); j++) body.push({ text: lines[j], line: j + 1 });
      const r = parseLinkSection(body, index);
      const overridden = new Set<number>();
      const reportLines = r.lines.map((l) => {
        const o = LINK_OVERRIDES[`${file}:${l.line}`];
        if (!o) return l;
        overridden.add(l.line);
        if (!o.skip) for (const [a, b] of o.pairs) extracted.push({ type: (o.type ?? l.type) as ExtractedLink["type"], a, b, note: l.text, line: l.line });
        return { ...l, pairs: o.skip ? [] : o.pairs, override: true };
      });
      for (const link of r.links) if (!overridden.has(link.line)) extracted.push(link);
      linkReports.push({ file, lines: reportLines });
      otherLines.push(...r.other.map((o) => ({ ...o, file })));
    }
  }
  const merged = mergeLinks(extracted);

  // ---- 卡片內容 ----
  const otherByCard = new Map<string, string[]>();
  for (const o of otherLines) for (const key of o.cards) (otherByCard.get(key) ?? otherByCard.set(key, []).get(key)!).push(`- （其他相連）${o.text}`);
  const cards = m.cards.map((c) => {
    const key = cardKeyFromManifest(c.id);
    const section = extractSection(text(c.source.file), c.source.heading);
    if (!section) problems.push(`找不到內容：${c.id}（${c.source.heading}）`);
    const exclude = notes.filter((n) => n.file === c.source.file && n.heading.startsWith("###")).map((n) => n.heading);
    const parsed = parseCard(c, section ?? [], exclude);
    const layers = { ...parsed.layers };
    if (otherByCard.has(key)) layers.know = [...(layers.know ?? []), { markdown: otherByCard.get(key)!.join("\n") }];
    const record = withHash({
      schema: 1 as const, recordType: "muscle-content" as const, owner, key, nameEn: c.nameEn,
      source: `Dr. Nikita A. Vizniak《Muscle Manual》第五版（ProHealthSys），第 ${parsed.pages} 頁`,
      intro: parsed.intro, overview: parsed.overview, layers, annotations: parsed.annotations,
    });
    return { key, nameZh: c.nameZh, layout: c.layout, parsed, record };
  });

  // ---- 姿勢型態、主題、節點、圖片 ----
  const patterns = m.postureTypes.map((p) => {
    const id = patternIdFromManifest(p.id);
    const section = extractSection(text(p.source.file), p.source.heading, p.source.subHeading);
    if (!section) problems.push(`找不到型態內容：${p.id}`);
    const record = withHash({
      schema: 1 as const, recordType: "posture-pattern-content" as const, owner, id, nameEn: p.nameEn,
      source: `Muscle Manual 第五版，第 ${pagesFromHeading(p.source.heading)} 頁`, markdown: tidy(section ?? []),
    });
    return { id, tight: p.tight.map(cardKeyFromManifest), weak: p.weak.map(cardKeyFromManifest), ...(p.weakLabel ? { weakLabel: p.weakLabel } : {}), record };
  });
  const topics = m.topics.map((t) => {
    const id = t.id.replace(/^topic:/, "");
    const section = extractSection(text(t.source.file), t.source.heading);
    if (!section) problems.push(`找不到主題內容：${t.id}`);
    if (!Object.values(TOPIC_CONTENT).includes(id)) problems.push(`程式裡沒有這個主題：${id}`);
    return withHash({
      schema: 1 as const, recordType: "practice-topic-content" as const, owner, id, name: t.nameZh,
      source: `Muscle Manual 第五版，第 ${t.pages} 頁`, markdown: tidy(section ?? []),
    });
  });
  const nodes = m.nodes.map((n) => {
    const i = n.id.indexOf(":");
    const kind = n.id.slice(0, i) as NodeRecord["kind"];
    return withHash({
      schema: 1 as const, recordType: "dao-node" as const, owner, kind, id: n.id.slice(i + 1), name: n.nameZh,
      members: n.members.map(refOf), note: n.note ?? "", sourceNote: n.sourceNote ?? "",
    });
  });
  const images = m.images.map((img) => {
    const file = img.file.split("/").pop()!;
    if (!bundle.has(img.file)) problems.push(`缺圖片檔：${img.file}`);
    if (bundle.size(img.file) > 5 * 1024 * 1024) problems.push(`圖片超過 5 MB：${img.file}`);
    return {
      path: img.file, file,
      record: withHash({
        schema: 1 as const, recordType: "textbook-image" as const, owner, id: file.replace(/\.jpe?g$/i, ""), file,
        page: img.page ?? null, label: img.label, layer: img.layer, attachTo: img.attachTo.map(refOf),
      }),
    };
  });
  const links: ImportLinkRecord[] = merged.map((l) => {
    const id = importLinkId(owner, l.type, l.a, l.b);
    return { schema: 1, recordType: "dao-link", owner, id, a: { kind: "muscle", id: l.a }, b: { kind: "muscle", id: l.b }, type: l.type, note: l.note, createdAt: "", origin: "import" };
  });

  // ---- 報表 ----
  const byType = merged.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.type]: (acc[l.type] ?? 0) + 1 }), {});
  const summary = {
    卡片: cards.length, 型態卡: patterns.length, 節點: nodes.length, 共用筆記: notes.length, 主題: topics.length, 圖片: images.length,
    連結: links.length, 節點成員連結: nodes.reduce((n, r) => n + r.members.length, 0),
    姿勢型態成員: patterns.reduce((n, p) => n + p.tight.length + p.weak.length, 0),
  };
  const typeNames: Record<string, string> = { synergist: "協同", antagonist: "拮抗", "same-action": "同一個動作", "same-test": "同一個測試" };
  const layerNames: Record<string, string> = { know: "認識", mmt: "徒手肌力測試", posture: "姿勢評估", use: "運用", tfh: "觸康健檢測" };
  const unknown = new Map<string, string[]>();
  for (const r of linkReports) for (const l of r.lines) for (const w of l.unknown) (unknown.get(w) ?? unknown.set(w, []).get(w)!).push(`${r.file}:${l.line}`);
  for (const o of otherLines) for (const w of o.unknown) (unknown.get(w) ?? unknown.set(w, []).get(w)!).push(`${o.file}:${o.line}`);
  const out: string[] = [];
  out.push("## 問題", ...(problems.length ? problems.map((p) => `- ${p}`) : ["- 沒有"]), "");
  out.push("## 數量", ...Object.entries(summary).map(([k, v]) => `- ${k}：${v}`),
    `- 連結類型：${Object.entries(byType).map(([t, n]) => `${typeNames[t] ?? t} ${n}`).join("、")}`, "");
  out.push("## 每張卡（各層的區塊數、整組、成員、標注、圖片）");
  for (const c of cards) {
    const l = c.record.layers;
    const imgs = images.filter((i) => i.record.attachTo.some((a) => a.kind === "muscle" && a.id === c.key)).length;
    const inner = [...new Set(c.parsed.innerLabels.map((x) => `${x.label}→${layerNames[x.layer] ?? x.layer}`))].join("；");
    out.push(`- ${c.nameZh}（${c.key}，${c.layout}）：認識 ${l.know?.length ?? 0}、徒手肌力測試 ${l.mmt?.length ?? 0}、姿勢評估 ${l.posture?.length ?? 0}、運用 ${l.use?.length ?? 0}`
      + `${c.record.overview ? "、有整組" : ""}${c.parsed.members.length ? `、成員 ${c.parsed.members.length}` : ""}${c.record.annotations.length ? `、標注 ${c.record.annotations.length}` : ""}、圖片 ${imgs}`
      + `${inner ? `；不是層名的粗體小標：${inner}` : ""}`);
  }
  out.push("", "## 觸康健檢測原文（不寫進卡片，十四肌的經絡來自目錄）", ...cards.flatMap((c) => c.parsed.tfh.map((t) => `- ${c.nameZh}：${t.replace(/\n/g, " ⏎ ")}`)), "");
  out.push("## 對不到卡的肌肉名稱（不建卡、不建連結）", ...[...unknown].map(([w, at]) => `- ${w}：${at.join("、")}`), "");
  out.push("## 其他相連（附加在兩端卡片的認識層）", ...otherLines.map((o) => `- ${o.file}:${o.line} → ${o.cards.join("、") || "（對不到卡）"}：${o.text}`), "");
  out.push("## 逐行抽到的連結");
  for (const r of linkReports) {
    out.push(`### ${r.file}`);
    for (const l of r.lines)
      out.push(`- 第 ${l.line} 行［${typeNames[l.type] ?? l.type}］${l.skipped ? `（${l.skipped}）` : ""}${l.override ? "（人工對照）" : ""} ${l.text}`,
        ...(l.pairs.length ? [`  - ${l.pairs.map((p) => p.join("—")).join("，")}`] : l.skipped ? [] : ["  - （沒有抽到配對）"]));
  }
  out.push("", "## 姿勢型態", ...patterns.map((p) => `- ${p.id}：偏緊 ${p.tight.join("、") || "無"}；${p.weakLabel ?? "偏弱"} ${p.weak.join("、") || "無"}`));

  return {
    problems,
    cards: cards.map(({ key, nameZh, parsed, record }) => ({ key, nameZh, parsed, record })),
    patterns, notes: notes.map(({ id, placement, record }) => ({ id, placement, record })), topics, nodes, images, links,
    report: out.join("\n"), summary,
  };
}
