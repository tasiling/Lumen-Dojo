// 修習所肌肉學習：把教材素材包寫進 Notion（DB14）。
//
//   node scripts/import-muscle-content.mjs <素材包資料夾> [--write] [--only <卡片代號>] [--report <報表路徑>]
//
// 預設只解析、不寫入，輸出報表（報表含教材文字，預設寫在素材包旁邊，不要放進 repo）。
// --write 才寫入；可重跑：內容沒變的紀錄略過、有變的更新、圖片已上傳的不再上傳。
// 素材包與報表都必須在 repo 外（或 repo 裡被忽略的 .local/）。教材文字與截圖只存在 Notion。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createRequire, Module } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = resolve(".");
const cache = new Map();
function load(filename) {
  filename = resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename);
  cache.set(filename, compiled);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(dirname(filename));
  compiled.require = (specifier) => {
    if (specifier === "server-only") return {};
    const path = specifier.startsWith("@/") ? resolve(root, specifier.slice(2)) : specifier.startsWith(".") ? resolve(dirname(filename), specifier) : null;
    if (!path) return require(specifier);
    for (const candidate of [`${path}.ts`, `${path}.tsx`, join(path, "index.ts"), path]) if (existsSync(candidate) && !candidate.endsWith("/")) return candidate.endsWith(".ts") || candidate.endsWith(".tsx") ? load(candidate) : require(candidate);
    return require(path);
  };
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
  return compiled.exports;
}

const args = process.argv.slice(2);
const bundle = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--only" && args[args.indexOf(a) - 1] !== "--report");
const write = args.includes("--write");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
if (!bundle) {
  console.error("用法：node scripts/import-muscle-content.mjs <素材包資料夾> [--write] [--only <卡片代號>] [--report <報表路徑>]");
  process.exit(1);
}
const base = resolve(bundle);
const insideRepo = !relative(root, base).startsWith("..") && !isAbsolute(relative(root, base));
if (insideRepo) assert(relative(root, base).startsWith(".local"), "素材包放在 repo 裡時只能放在 .local/ 底下");
const reportPath = resolve(args.includes("--report") ? args[args.indexOf("--report") + 1] : join(dirname(base), "muscle-import-report.md"));
const reportRel = relative(root, reportPath);
assert(reportRel.startsWith("..") || reportRel.startsWith(".local"), "報表含教材文字，不能寫進 repo");

const parse = load("lib/dojo/muscleCards/importParse.ts");
const catalog = load("lib/dojo/muscleCards/catalog.ts");
const contentModel = load("lib/dojo/muscleCards/content.ts");
const { DATA_SOURCES } = load("lib/notion/schema.ts");
const owner = DATA_SOURCES.DB14_知識庫;

const readJson = (p) => JSON.parse(readFileSync(join(base, p), "utf8"));
const cardsManifest = readJson("manifest/cards.json").cards;
const nodesManifest = readJson("manifest/nodes.json");
const topicsManifest = readJson("manifest/topics.json").topics;
const imagesManifest = readJson("manifest/images.json").images;
const fileText = new Map();
const text = (file) => fileText.get(file) ?? fileText.set(file, readFileSync(join(base, file), "utf8")).get(file);
const hashOf = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
const withHash = (value) => ({ ...value, hash: hashOf(value) });

// ---- 對照 ----
const cardKey = (id) => catalog.cardKeyFromManifest(id);
function refOf(member) {
  const [prefix, rest] = member.includes(":") ? member.split(/:(.*)/s) : ["", member];
  if (!prefix) return { kind: "muscle", id: cardKey(member) };
  if (prefix === "posture") return { kind: "posture-pattern", id: catalog.patternIdFromManifest(rest) };
  if (prefix === "topic") return { kind: "topic", id: rest };
  if (prefix === "group" || prefix === "problem") return { kind: prefix, id: rest };
  throw new Error(`無法對照：${member}`);
}
const problems = [];
const report = [];
for (const c of cardsManifest) {
  const key = cardKey(c.id);
  const entry = catalog.muscleByKey(key);
  if (!entry) problems.push(`目錄沒有這張卡：${c.id}（${c.nameZh}）`);
  else {
    if (entry.name !== c.nameZh) problems.push(`名稱不同：${key} 目錄是「${entry.name}」，manifest 是「${c.nameZh}」`);
    if (catalog.MANIFEST_REGIONS[c.region] !== entry.region) problems.push(`部位不同：${key}`);
    if ((catalog.tfhEntry(key)?.meridian ?? null) !== c.tfhMeridian) problems.push(`觸康健經絡不同：${key}`);
  }
}
for (const m of catalog.MUSCLES) if (!cardsManifest.some((c) => cardKey(c.id) === m.key)) problems.push(`目錄有、manifest 沒有：${m.key}`);

// ---- 名稱索引（連結端點用）----
// 連結段落裡的簡稱（素材包別名沒有收的）：只用來比對端點。
const EXTRA_NAMES = {
  "deep-rotators": ["深層外旋肌"], "lumbricals-pedis": ["蚓狀肌"], "flexor-hallucis-brevis": ["屈拇短肌"], "dorsal-interossei-pedis": ["背側骨間肌"],
};
const index = parse.nameIndex(cardsManifest.map((c) => ({ key: cardKey(c.id), names: [c.nameZh, ...(c.aliases ?? []), ...(EXTRA_NAMES[c.id] ?? [])] })));

// ---- 共用筆記 ----
const NOTE_LAYERS = {
  "note:test-abc": "mmt", "note:posture-method": "posture", "note:neck-common": "know", "note:elbow-flexors": "mmt",
  "note:hip-abductors": "mmt", "note:calf-tests": "mmt", "note:foot-common": "know", "note:jaw": "know",
};
const notes = nodesManifest.sharedNotes.map((n) => {
  const section = parse.extractSection(text(n.source.file), n.source.heading);
  if (!section) problems.push(`找不到共用筆記：${n.id}`);
  const id = n.id.replace(/^note:/, "");
  const all = typeof n.showOn === "string";
  return {
    id, file: n.source.file, heading: n.source.heading,
    placement: { id, title: n.titleZh, layer: NOTE_LAYERS[n.id] ?? "know", cards: all ? "all" : n.showOn.map(cardKey), patterns: n.id === "note:posture-method" },
    record: withHash({ schema: 1, recordType: "muscle-shared-note", owner, id, title: n.titleZh, source: `Muscle Manual 第五版，第 ${parse.pagesFromHeading(n.source.heading)} 頁`, markdown: parse.tidy(section ?? []) }),
  };
});

// ---- 連結段落 ----
const overrides = existsSync(join(root, "scripts/muscle-content-link-overrides.json"))
  ? JSON.parse(readFileSync(join(root, "scripts/muscle-content-link-overrides.json"), "utf8")) : {};
const files = [...new Set(cardsManifest.map((c) => c.source.file))].sort();
const extracted = [];
const otherLines = [];
const linkReports = [];
for (const file of files) {
  const lines = text(file).replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!/^##\s+(連結|知識網連結)/.test(lines[i])) continue;
    const body = [];
    for (let j = i + 1; j < lines.length && !/^##\s/.test(lines[j]); j++) body.push({ text: lines[j], line: j + 1 });
    const r = parse.parseLinkSection(body, index);
    for (const l of r.lines) {
      const o = overrides[`${file}:${l.line}`];
      if (o) {
        l.override = o;
        l.pairs = o.skip ? [] : o.pairs;
      }
    }
    const byLine = new Map(r.lines.map((l) => [l.line, l]));
    for (const link of r.links) if (!byLine.get(link.line)?.override) extracted.push(link);
    for (const l of r.lines) if (l.override && !l.override.skip) for (const [a, b] of l.override.pairs) extracted.push({ type: l.override.type ?? l.type, a, b, note: l.text, line: l.line });
    linkReports.push({ file, lines: r.lines });
    otherLines.push(...r.other.map((o) => ({ ...o, file })));
  }
}
const mergedLinks = parse.mergeLinks(extracted);

// ---- 卡片內容 ----
const otherByCard = new Map();
for (const o of otherLines) for (const key of o.cards) (otherByCard.get(key) ?? otherByCard.set(key, []).get(key)).push(`- （其他相連）${o.text}`);
const cardRecords = cardsManifest.map((c) => {
  const key = cardKey(c.id);
  const section = parse.extractSection(text(c.source.file), c.source.heading);
  if (!section) problems.push(`找不到內容：${c.id}（${c.source.heading}）`);
  const exclude = notes.filter((n) => n.file === c.source.file && n.heading.startsWith("###")).map((n) => n.heading);
  const parsed = parse.parseCard(c, section ?? [], exclude);
  const layers = { ...parsed.layers };
  if (otherByCard.has(key)) layers.know = [...(layers.know ?? []), { markdown: otherByCard.get(key).join("\n") }];
  const record = withHash({
    schema: 1, recordType: "muscle-content", owner, key, nameEn: c.nameEn,
    source: `Dr. Nikita A. Vizniak《Muscle Manual》第五版（ProHealthSys），第 ${parsed.pages} 頁`,
    intro: parsed.intro, overview: parsed.overview, layers, annotations: parsed.annotations,
  });
  return { key, manifest: c, parsed, record };
});

// ---- 姿勢型態 ----
const patternRecords = nodesManifest.postureTypes.map((p) => {
  const id = catalog.patternIdFromManifest(p.id);
  const section = parse.extractSection(text(p.source.file), p.source.heading, p.source.subHeading);
  if (!section) problems.push(`找不到型態內容：${p.id}`);
  const markdown = parse.tidy(section ?? []);
  const page = parse.pagesFromHeading(p.source.heading);
  return {
    id, tight: p.tight.map(cardKey), weak: p.weak.map(cardKey), weakLabel: p.weakLabel,
    record: withHash({ schema: 1, recordType: "posture-pattern-content", owner, id, nameEn: p.nameEn, source: `Muscle Manual 第五版，第 ${page} 頁`, markdown }),
  };
});

// ---- 主題 ----
const topicRecords = topicsManifest.map((t) => {
  const id = t.id.replace(/^topic:/, "");
  const section = parse.extractSection(text(t.source.file), t.source.heading);
  if (!section) problems.push(`找不到主題內容：${t.id}`);
  if (!Object.values(catalog.TOPIC_CONTENT).includes(id)) problems.push(`程式裡沒有這個主題：${id}`);
  return withHash({ schema: 1, recordType: "practice-topic-content", owner, id, name: t.nameZh, source: `Muscle Manual 第五版，第 ${t.pages} 頁`, markdown: parse.tidy(section ?? []) });
});

// ---- 節點 ----
const nodeRecords = nodesManifest.nodes.map((n) => {
  const [kind, id] = n.id.split(/:(.*)/s);
  return withHash({ schema: 1, recordType: "dao-node", owner, kind, id, name: n.nameZh, members: n.members.map(refOf), note: n.note ?? "", sourceNote: n.sourceNote ?? "" });
});

// ---- 圖片 ----
const imageRecords = imagesManifest.map((i) => {
  const id = basename(i.file).replace(/\.jpe?g$/i, "");
  if (!existsSync(join(base, i.file))) problems.push(`缺圖片檔：${i.file}`);
  return { path: join(base, i.file), file: basename(i.file), record: withHash({ schema: 1, recordType: "textbook-image", owner, id, file: basename(i.file), page: i.page ?? null, label: i.label, layer: i.layer, attachTo: i.attachTo.map(refOf) }) };
});

// ---- 匯入的連結 ----
function linkId(type, a, b) {
  const h = createHash("sha256").update(JSON.stringify([owner, "muscle-import-link", type, a, b])).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const linkRecords = mergedLinks.map((l) => {
  const id = linkId(l.type, l.a, l.b);
  return { id, value: { schema: 1, recordType: "dao-link", owner, id, a: { kind: "muscle", id: l.a }, b: { kind: "muscle", id: l.b }, type: l.type, note: l.note, createdAt: "", origin: "import" } };
});

// ---- 報表 ----
const unknownWords = new Map();
for (const r of linkReports) for (const l of r.lines) for (const w of l.unknown) (unknownWords.get(w) ?? unknownWords.set(w, []).get(w)).push(`${r.file}:${l.line}`);
for (const o of otherLines) for (const w of o.unknown) (unknownWords.get(w) ?? unknownWords.set(w, []).get(w)).push(`${o.file}:${o.line}`);
const layerNames = { know: "認識", mmt: "徒手肌力測試", posture: "姿勢評估", use: "運用" };
report.push("# 肌肉教材匯入報表", "", `素材包：${base}`, `模式：${write ? "寫入" : "只解析"}${only ? `（只處理 ${only}）` : ""}`, "");
report.push("## 問題", "", ...(problems.length ? problems.map((p) => `- ${p}`) : ["- 沒有"]), "");
report.push("## 數量", "",
  `- 卡片：${cardRecords.length}`, `- 型態卡：${patternRecords.length}`,
  `- 節點：${nodeRecords.length}（群組 ${nodeRecords.filter((n) => n.kind === "group").length}、問題 ${nodeRecords.filter((n) => n.kind === "problem").length}）`,
  `- 共用筆記：${notes.length}`, `- 主題：${topicRecords.length}`, `- 圖片：${imageRecords.length}`,
  `- 匯入的連結：${linkRecords.length}（${Object.entries(mergedLinks.reduce((m, l) => ({ ...m, [l.type]: (m[l.type] ?? 0) + 1 }), {})).map(([t, n]) => `${t} ${n}`).join("、")}）`,
  `- 節點成員連結：${nodeRecords.reduce((n, r) => n + r.members.length, 0)}`,
  `- 姿勢型態成員：${patternRecords.reduce((n, p) => n + p.tight.length + p.weak.length, 0)}`, "");
report.push("## 每張卡", "", "| 卡 | 版面 | 認識 | 徒手肌力測試 | 姿勢評估 | 運用 | 整組 | 成員 | 標注 | 圖片 | 不是層名的粗體小標 |", "|---|---|---|---|---|---|---|---|---|---|---|");
for (const c of cardRecords) {
  const l = c.record.layers;
  const imgs = imageRecords.filter((i) => i.record.attachTo.some((a) => a.kind === "muscle" && a.id === c.key)).length;
  const labels = [...new Set(c.parsed.innerLabels.map((x) => `${x.label}→${layerNames[x.layer] ?? x.layer}`))].join("；");
  report.push(`| ${c.manifest.nameZh}（${c.key}） | ${c.manifest.layout} | ${l.know?.length ?? 0} | ${l.mmt?.length ?? 0} | ${l.posture?.length ?? 0} | ${l.use?.length ?? 0} | ${c.record.overview ? "有" : ""} | ${c.parsed.members.length || ""} | ${c.record.annotations.length || ""} | ${imgs} | ${labels} |`);
}
report.push("", "## 觸康健檢測原文（不寫進卡片，核對只有經絡與待填說明）", "");
for (const c of cardRecords) for (const t of c.parsed.tfh) report.push(`- ${c.manifest.nameZh}：${t.replace(/\n/g, " ⏎ ")}`);
report.push("", "## 卡片最上方的說明", "");
for (const c of cardRecords) if (c.record.intro) report.push(`- ${c.manifest.nameZh}：${c.record.intro.replace(/\n/g, " ⏎ ").slice(0, 200)}`);
report.push("", "## 對不到卡的肌肉名稱（不建卡、不建連結）", "");
for (const [w, at] of unknownWords) report.push(`- ${w}：${at.join("、")}`);
report.push("", "## 其他相連（附加在兩端卡片的認識層）", "");
for (const o of otherLines) report.push(`- ${o.file}:${o.line} → ${o.cards.join("、") || "（對不到卡）"}：${o.text}`);
report.push("", "## 逐行抽到的連結", "");
for (const r of linkReports) {
  report.push(`### ${r.file}`, "");
  for (const l of r.lines)
    report.push(`- 第 ${l.line} 行［${l.type}］${l.skipped ? `（${l.skipped}）` : ""}${l.override ? "（人工對照）" : ""} ${l.text}`, ...(l.pairs.length ? [`  - ${l.pairs.map((p) => p.join("—")).join("，")}`] : l.skipped ? [] : ["  - （沒有抽到配對）"]));
  report.push("");
}
report.push("## 姿勢型態", "");
for (const p of patternRecords) report.push(`- ${p.id}：偏緊 ${p.tight.join("、") || "無"}；${p.weakLabel ?? "偏弱"} ${p.weak.join("、") || "無"}；內容 ${p.record.markdown.length} 字`);
await mkdir(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, report.join("\n"));
console.log(`報表：${reportPath}`);
console.log(`卡片 ${cardRecords.length}、型態 ${patternRecords.length}、節點 ${nodeRecords.length}、筆記 ${notes.length}、主題 ${topicRecords.length}、圖片 ${imageRecords.length}、連結 ${linkRecords.length}；問題 ${problems.length}`);
if (problems.length) {
  console.error("有問題，先處理再寫入：");
  for (const p of problems) console.error(`- ${p}`);
  process.exit(write ? 1 : 0);
}
if (!write) process.exit(0);

// =====================================================================
// 寫入
// =====================================================================
process.env.LEARNING_WRITE_LOCK_DIR ??= join(dirname(base), "muscle-import-lock");
const { listJsonRecords, updateJsonRecordById, archiveJsonRecordById } = load("lib/dojo/notionStore.ts");
const { createKnowledgeEntry } = load("lib/notion/mutations.ts");
const { notion, withNotionRateLimit } = load("lib/notion/client.ts");
const { withLearningWriteLock } = load("lib/dojo/learningFoundation/fileLock.ts");
const { createPracticeOnce } = load("lib/dojo/learningFoundation/practiceWrite.ts");
const { sourceIdentity } = load("lib/dojo/practiceEvents/service.ts");
const P = contentModel;
const counts = { created: 0, updated: 0, skipped: 0, archived: 0, uploaded: 0 };

const touches = (refs) => !only || refs.some((r) => r.kind === "muscle" && r.id === only);
const plan = {
  cards: cardRecords.filter((c) => !only || c.key === only),
  patterns: patternRecords.filter((p) => !only || p.tight.includes(only) || p.weak.includes(only)),
  notes: notes.filter((n) => !only || n.placement.cards === "all" || n.placement.cards.includes(only)),
  topics: only ? [] : topicRecords,
  nodes: nodeRecords.filter((n) => touches(n.members)),
  images: imageRecords.filter((i) => !only || touches(i.record.attachTo) || i.record.attachTo.some((a) => a.kind === "posture-pattern" && patternRecords.some((p) => p.id === a.id && (p.tight.includes(only) || p.weak.includes(only))))),
  links: linkRecords.filter((l) => !only || l.value.a.id === only || l.value.b.id === only),
};
if (only) assert(plan.cards.length === 1, `找不到卡片代號 ${only}`);

async function existing(prefix) {
  const rows = await listJsonRecords(prefix);
  return new Map(rows.filter((r) => r.title.startsWith(prefix)).map((r) => [r.title, r]));
}
async function upsert(have, title, value) {
  const row = have.get(title);
  if (row && row.value?.hash === value.hash) return void counts.skipped++;
  if (row) {
    await updateJsonRecordById(row.id, title.slice(0, title.indexOf("-") + 1), title, value);
    counts.updated++;
    return;
  }
  await createPracticeOnce(sourceIdentity(owner, "muscle-import", "record", title), () =>
    createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, { retryCreate: false }));
  counts.created++;
}
async function uploadImage(path, file) {
  const client = notion();
  const upload = await withNotionRateLimit(() => client.fileUploads.create({ mode: "single_part", filename: file, content_type: "image/jpeg" }));
  const data = new Blob([readFileSync(path)], { type: "image/jpeg" });
  await withNotionRateLimit(() => client.fileUploads.send({ file_upload_id: upload.id, file: { filename: file, data } }));
  counts.uploaded++;
  return upload.id;
}

await withLearningWriteLock(async () => {
  const step = (name) => console.log(`— ${name}`);
  step(`圖片 ${plan.images.length}`);
  const haveImages = await existing(P.IMAGE_PREFIX);
  for (const [n, img] of plan.images.entries()) {
    const title = `${P.IMAGE_PREFIX}${img.record.id}`;
    const row = haveImages.get(title);
    if (row) {
      if (row.value?.hash !== img.record.hash) { await updateJsonRecordById(row.id, P.IMAGE_PREFIX, title, img.record); counts.updated++; }
      else counts.skipped++;
      continue;
    }
    const caption = `${img.record.label}${img.record.page ? `・第 ${img.record.page} 頁` : ""}`;
    await createPracticeOnce(sourceIdentity(owner, "muscle-import", "image", title), async () => {
      const uploadId = await uploadImage(img.path, img.file);
      return createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(img.record) }, {
        retryCreate: false,
        children: [{ type: "image", image: { type: "file_upload", file_upload: { id: uploadId }, caption: [{ type: "text", text: { content: caption } }] } }],
      });
    });
    counts.created++;
    if ((n + 1) % 20 === 0) console.log(`  ${n + 1}/${plan.images.length}`);
  }
  step(`卡片內容 ${plan.cards.length}`);
  const haveCards = await existing(P.CONTENT_PREFIX);
  for (const c of plan.cards) await upsert(haveCards, `${P.CONTENT_PREFIX}${c.key}`, c.record);
  step(`型態卡內容 ${plan.patterns.length}`);
  const havePatterns = await existing(P.PATTERN_CONTENT_PREFIX);
  for (const p of plan.patterns) await upsert(havePatterns, `${P.PATTERN_CONTENT_PREFIX}${p.id}`, p.record);
  step(`共用筆記 ${plan.notes.length}`);
  const haveNotes = await existing(P.NOTE_PREFIX);
  for (const n of plan.notes) await upsert(haveNotes, `${P.NOTE_PREFIX}${n.id}`, n.record);
  step(`主題內容 ${plan.topics.length}`);
  const haveTopics = await existing(P.TOPIC_CONTENT_PREFIX);
  for (const t of plan.topics) await upsert(haveTopics, `${P.TOPIC_CONTENT_PREFIX}${t.id}`, t);
  step(`節點 ${plan.nodes.length}`);
  const haveNodes = await existing(P.NODE_PREFIX);
  for (const n of plan.nodes) await upsert(haveNodes, `${P.NODE_PREFIX}${n.kind}-${n.id}`, n);
  step(`連結 ${plan.links.length}`);
  const LINK_PREFIX = "行光道藏連結-";
  const haveLinks = await existing(LINK_PREFIX);
  for (const l of plan.links) {
    const title = `${LINK_PREFIX}${l.id}`;
    const row = haveLinks.get(title);
    const value = { ...l.value, createdAt: row?.value?.createdAt || new Date().toISOString() };
    if (row && row.value?.note === value.note && row.value?.type === value.type) { counts.skipped++; continue; }
    if (row) { await updateJsonRecordById(row.id, LINK_PREFIX, title, value); counts.updated++; continue; }
    await createPracticeOnce(sourceIdentity(owner, "muscle-import", "link", title), () =>
      createKnowledgeEntry({ 標題: title, 內容: JSON.stringify(value) }, { retryCreate: false }));
    counts.created++;
  }
  if (!only) {
    // 只收拾匯入建立、這次不再產生的連結；手動建立的連結不碰。
    const planned = new Set(plan.links.map((l) => `${LINK_PREFIX}${l.id}`));
    for (const [title, row] of haveLinks)
      if (row.value?.origin === "import" && row.value?.owner === owner && !planned.has(title)) { await archiveJsonRecordById(row.id, LINK_PREFIX); counts.archived++; }
  }

  step("索引");
  const [cardsNow, imagesNow, patternsNow, notesNow, topicsNow] = await Promise.all([
    existing(P.CONTENT_PREFIX), existing(P.IMAGE_PREFIX), existing(P.PATTERN_CONTENT_PREFIX), existing(P.NOTE_PREFIX), existing(P.TOPIC_CONTENT_PREFIX),
  ]);
  const indexValue = {
    schema: 1, recordType: "muscle-content-index", owner,
    cards: Object.fromEntries(cardRecords.filter((c) => cardsNow.has(`${P.CONTENT_PREFIX}${c.key}`)).map((c) => [c.key, {
      layers: Object.entries(c.record.layers).filter(([, v]) => v?.length).map(([k]) => k),
      overview: Boolean(c.record.overview),
      annotations: [...new Set(c.record.annotations.map((a) => a.section))],
    }])),
    patterns: Object.fromEntries(patternRecords.map((p) => [p.id, { tight: p.tight, weak: p.weak, ...(p.weakLabel ? { weakLabel: p.weakLabel } : {}), content: patternsNow.has(`${P.PATTERN_CONTENT_PREFIX}${p.id}`) }])),
    notes: notes.filter((n) => notesNow.has(`${P.NOTE_PREFIX}${n.id}`)).map((n) => n.placement),
    images: imageRecords.flatMap((i) => {
      const row = imagesNow.get(`${P.IMAGE_PREFIX}${i.record.id}`);
      return row ? [{ id: i.record.id, pageId: row.id, page: i.record.page, label: i.record.label, layer: i.record.layer, attachTo: i.record.attachTo }] : [];
    }),
    topics: topicRecords.filter((t) => topicsNow.has(`${P.TOPIC_CONTENT_PREFIX}${t.id}`)).map((t) => t.id),
  };
  const indexRecord = { ...indexValue, hash: hashOf(indexValue), updatedAt: new Date().toISOString() };
  const haveIndex = await existing(P.CONTENT_INDEX_TITLE);
  const row = haveIndex.get(P.CONTENT_INDEX_TITLE);
  if (row?.value?.hash === indexRecord.hash) counts.skipped++;
  else if (row) { await updateJsonRecordById(row.id, P.CONTENT_INDEX_TITLE, P.CONTENT_INDEX_TITLE, indexRecord); counts.updated++; }
  else {
    await createPracticeOnce(sourceIdentity(owner, "muscle-import", "index", P.CONTENT_INDEX_TITLE), () =>
      createKnowledgeEntry({ 標題: P.CONTENT_INDEX_TITLE, 內容: JSON.stringify(indexRecord) }, { retryCreate: false }));
    counts.created++;
  }
  console.log(`索引：卡片 ${Object.keys(indexValue.cards).length}、圖片 ${indexValue.images.length}、筆記 ${indexValue.notes.length}、主題 ${indexValue.topics.length}`);
});
console.log(`完成：新建 ${counts.created}、更新 ${counts.updated}、略過 ${counts.skipped}、收拾 ${counts.archived}、上傳圖片 ${counts.uploaded}`);
