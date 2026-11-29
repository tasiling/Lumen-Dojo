import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  LEARNING_PATHS, MANIFEST_REGIONS, MMT_GRADING, MUSCLES, REGION_PATHS, SEED_PATTERNS, TFH_MUSCLES, TFH_PATH, cardKeyFromManifest,
  pathForMuscle, pathMuscles, patternIdFromManifest,
} from "../lib/dojo/muscleCards/catalog";
import { builtLabel, sectionBuilt, sectionView, type MuscleCardRecord } from "../lib/dojo/muscleCards/model";
import { muscleService, type JsonRow } from "../lib/dojo/muscleCards/service";
import { neighbors } from "../lib/dojo/daoLinks/model";
import { MUSCLE_KIND, PATTERN_KIND, cardLabel, patternMembership } from "../lib/dojo/muscleCards/network";
import { LearningError } from "../lib/dojo/learningFoundation/model";
import { buildDiscussionPackage, parseAnswerReturn } from "../lib/dojo/muscleCards/discussion";
import { extractSection, findCards, mergeLinks, nameIndex, parseCard, parseLinkSection } from "../lib/dojo/muscleCards/importParse";
import { CONTENT_INDEX_TITLE, CONTENT_PREFIX, NODE_PREFIX, NOTE_PREFIX } from "../lib/dojo/muscleCards/content";

function memoryRepo(owner = "isolated-owner") {
  const rows = new Map<string, JsonRow>();
  const identities = new Set<string>();
  let writes = 0;
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  return {
    rows,
    writes: () => writes,
    repo: {
      owner,
      list: async (prefix: string) => [...rows.values()].filter((r) => r.title.startsWith(prefix)).map(clone),
      create: async (title: string, value: unknown, identity: string) => {
        assert.match(identity, /^[a-f0-9]{64}$/);
        assert(!identities.has(identity), "同一筆建立送了兩次");
        identities.add(identity);
        const id = randomUUID();
        rows.set(id, { id, title, value: clone(value) });
        writes++;
      },
      update: async (id: string, prefix: string, title: string, value: unknown) => {
        assert(rows.get(id)?.title.startsWith(prefix));
        rows.set(id, { id, title, value: clone(value) });
        writes++;
      },
      archive: async (id: string, prefix: string) => {
        assert(rows.get(id)?.title.startsWith(prefix));
        rows.delete(id);
        writes++;
      },
      exclusive: <T>(fn: () => Promise<T>) => fn(),
    },
  };
}
async function rejects(promise: Promise<unknown>, status: number, pattern?: RegExp) {
  await assert.rejects(promise, (e: unknown) => e instanceof LearningError && e.status === status && (!pattern || pattern.test(e.message)));
}

async function catalog() {
  assert.equal(MUSCLES.length, 67);
  assert.equal(new Set(MUSCLES.map((m) => m.key)).size, 67);
  assert.equal(new Set(MUSCLES.map((m) => m.name)).size, 67);
  assert(!MUSCLES.some((m) => m.name === "足底筋膜"), "足底筋膜改成節點，不再是卡");
  assert.deepEqual(LEARNING_PATHS.map((p) => p.name), ["頭", "頸", "肩", "背", "上肢", "臀", "大腿", "小腿", "腳底", "觸康健十四肌"]);
  const counts = Object.fromEntries(REGION_PATHS.map((r) => [r.name, pathMuscles(r.key).length]));
  assert.deepEqual(counts, { 頭: 3, 頸: 6, 肩: 12, 背: 8, 上肢: 8, 臀: 6, 大腿: 5, 小腿: 7, 腳底: 12 });
  // 新增的卡排在原清單之後。
  assert.deepEqual(pathMuscles("neck").map((m) => m.label), ["胸鎖乳突肌", "斜角肌", "枕下肌群", "頭夾肌與頸夾肌", "肩胛提肌", "深層頸屈肌"]);
  assert.equal(cardKeyFromManifest("fibularis"), "peroneals");
  assert.equal(MANIFEST_REGIONS.hip, "gluteal");
  assert.equal(MANIFEST_REGIONS.calf, "leg");
  const tfh = pathMuscles(TFH_PATH.key);
  assert.deepEqual(
    tfh.map((t) => `${t.label}—${t.meridian}`),
    ["棘上肌—任脈", "大圓肌—督脈", "胸大肌鎖骨部—胃經", "闊背肌—脾經", "肩胛下肌—心經", "股四頭肌—小腸經", "腓骨肌—膀胱經",
      "髂腰肌（腰大肌）—腎經", "臀中肌—心包經", "小圓肌—三焦經", "三角肌（前束）—膽經", "胸大肌胸骨部—肝經", "前鋸肌—肺經", "闊筋膜張肌—大腸經"],
  );
  // 觸康健路徑上的卡就是部位卡本身，不另建。
  for (const t of tfh) assert.equal(MUSCLES.find((m) => m.key === t.muscle.key), t.muscle);
  assert.equal(TFH_MUSCLES.length, 14);
  assert.equal(pathForMuscle("deltoid", TFH_PATH.key), TFH_PATH.key);
  assert.equal(pathForMuscle("masseter", TFH_PATH.key), "head");
  assert.equal(pathForMuscle("upper-trapezius", "neck"), "shoulder");
  assert.match(MMT_GRADING, /0\/5 到 5\/5/);
  assert.deepEqual(SEED_PATTERNS.map((p) => p.name), ["上交叉症候群", "下交叉症候群", "特倫德倫堡步態", "膝反張步態", "跨閾步態（垂足）"]);
  assert.equal(patternIdFromManifest("upper-cross"), "upper-crossed-syndrome");
}

async function cards() {
  const memory = memoryRepo();
  const service = muscleService(memory.repo);
  let snap = await service.snapshot();
  assert.equal(snap.cards.length, 0, "空卡不先寫入紀錄");
  assert.equal(memory.writes(), 0);
  assert.equal(snap.patterns.length, 5);
  assert.deepEqual(snap.links, []);

  // 空卡：只有經絡預填，所有層都是未建。
  assert.equal(sectionView(null, "deltoid", "tfh").fields.meridian, "膽經");
  assert.deepEqual(sectionView(null, "deltoid", "use").fields, { englishScript: "" });
  for (const s of ["know", "mmt", "posture", "tfh", "use"] as const) assert.equal(builtLabel(sectionBuilt(null, "deltoid", s)), "未建");

  const know = await service.saveSection("deltoid", "use", 0, { fields: { englishScript: "A test sentence." } });
  assert.equal(know.sections.use?.revision, 1);
  assert.equal(sectionBuilt(know, "deltoid", "use"), true);
  assert.equal(sectionBuilt(know, "deltoid", "mmt"), false);
  // 匯入的教材內容也算已建；測試三分頁各自判斷。
  assert.equal(sectionBuilt(null, "deltoid", "know", { layers: ["know"], patterns: [] }), true);
  assert.equal(sectionBuilt(null, "deltoid", "mmt", { layers: ["know"], patterns: [] }), false);
  assert.equal(sectionBuilt(null, "deltoid", "posture", { layers: [], patterns: ["upper-crossed-syndrome"] }), true);
  // 測試三分頁各自保存，互不覆蓋。
  await service.saveSection("deltoid", "mmt", 0, { fields: { testNotes: "我的筆記" } });
  const tfh = await service.saveSection("deltoid", "tfh", 0, { fields: { meridian: "膽經", position: "" } });
  assert.equal(sectionBuilt(tfh, "deltoid", "tfh"), false, "只保留預填經絡不算已建");
  const tfh2 = await service.saveSection("deltoid", "tfh", 1, { fields: { meridian: "膽經", neurolymphatic: "某處" } });
  assert.equal(sectionBuilt(tfh2, "deltoid", "tfh"), true);
  snap = await service.snapshot();
  const card = snap.cards.find((c) => c.key === "deltoid") as MuscleCardRecord;
  assert.equal(snap.cards.length, 1);
  assert.equal(card.sections.use?.fields.englishScript, "A test sentence.");
  assert.equal(card.sections.mmt?.fields.testNotes, "我的筆記");
  assert.equal(card.sections.tfh?.revision, 2);
  await rejects(service.saveSection("deltoid", "use", 0, { fields: { englishScript: "舊版本" } }), 409);
  await rejects(service.saveSection("masseter", "tfh", 0, { fields: { position: "x" } }), 400, /不在觸康健十四肌/);
  await rejects(service.saveSection("deltoid", "use", 1, { fields: { meridian: "x" } }), 400);
  await rejects(service.saveSection("not-a-muscle", "know", 0, { fields: {} }), 404);
  await rejects(service.saveSection("deltoid", "use", 1, { fields: { englishScript: "x".repeat(4001) } }), 400);
  await rejects(service.saveSection("deltoid", "use", 1, { fields: { notAField: "x" } }), 400);
  await rejects(service.saveSection("deltoid", "mmt", 1, { fields: {}, patterns: [] }), 400);

  // 型態卡：種子第一次保存才建立；可以自己新增。
  const upper = await service.editPattern("upper-crossed-syndrome", 0, { description: "說明" });
  assert.equal(upper.name, "上交叉症候群");
  await rejects(service.editPattern("upper-crossed-syndrome", 0, { description: "x" }), 409);
  const request = randomUUID();
  const added = await service.createPattern(request, { name: "自訂型態" });
  assert.equal((await service.createPattern(request, { name: "自訂型態" })).id, added.id, "重送不重複建立");
  await rejects(service.createPattern(randomUUID(), { name: "" }), 400);
  snap = await service.snapshot();
  assert.deepEqual(snap.patterns.map((p) => p.name), ["上交叉症候群", "下交叉症候群", "特倫德倫堡步態", "膝反張步態", "跨閾步態（垂足）", "自訂型態"]);

  // 一條肌肉可以屬於多個型態，各記偏緊或偏弱；同屬一個型態的肌肉自動互連，也連到型態卡。
  await service.saveSection("upper-trapezius", "posture", 0, {
    fields: {}, patterns: [{ patternId: "upper-crossed-syndrome", tendency: "tight" }, { patternId: added.id, tendency: "weak" }],
  });
  await service.saveSection("lower-trapezius", "posture", 0, { fields: {}, patterns: [{ patternId: "upper-crossed-syndrome", tendency: "weak" }] });
  await rejects(service.saveSection("rhomboids", "posture", 0, { fields: {}, patterns: [{ patternId: randomUUID(), tendency: "weak" }] }), 404);
  await rejects(
    service.saveSection("rhomboids", "posture", 0, {
      fields: {}, patterns: [{ patternId: "upper-crossed-syndrome", tendency: "weak" }, { patternId: "upper-crossed-syndrome", tendency: "tight" }],
    }),
    400,
  );
  snap = await service.snapshot();
  const trap = { kind: MUSCLE_KIND, id: "upper-trapezius" };
  const lowerTrap = neighbors(snap.links, { kind: MUSCLE_KIND, id: "lower-trapezius" });
  assert(lowerTrap.some((n) => n.other.id === "upper-trapezius" && n.link.type === "same-posture" && /上斜方肌偏緊、下斜方肌偏弱/.test(n.link.note)));
  assert(lowerTrap.some((n) => n.other.kind === PATTERN_KIND && n.other.id === "upper-crossed-syndrome" && n.link.note === "在上交叉症候群中偏弱"));
  assert.equal(neighbors(snap.links, trap).filter((n) => n.other.kind === PATTERN_KIND).length, 2);
  const lowerCard = snap.cards.find((c) => c.key === "lower-trapezius")!;
  assert.equal(sectionBuilt(lowerCard, "lower-trapezius", "posture"), true);

  // 手動連結：寫在道藏，雙方的局部視窗都看得到；說明欄保留。
  const linkRequest = randomUUID();
  const link = await service.createLink(linkRequest, { a: trap, b: { kind: MUSCLE_KIND, id: "levator-scapulae" }, type: "synergist", note: "上提肩胛" });
  assert.equal((await service.createLink(linkRequest, {})).id, link.id);
  await rejects(service.createLink(randomUUID(), { a: { kind: MUSCLE_KIND, id: "levator-scapulae" }, b: trap, type: "synergist", note: "上提肩胛" }), 409);
  await rejects(service.createLink(randomUUID(), { a: trap, b: trap, type: "synergist" }), 400);
  await rejects(service.createLink(randomUUID(), { a: trap, b: { kind: MUSCLE_KIND, id: "deltoid" }, type: "same-posture" }), 400);
  await rejects(service.createLink(randomUUID(), { a: trap, b: { kind: MUSCLE_KIND, id: "nope" }, type: "antagonist" }), 404);
  await rejects(service.createLink(randomUUID(), { a: trap, b: { kind: "book", id: "x" }, type: "antagonist" }), 404);
  snap = await service.snapshot();
  const levator = neighbors(snap.links, { kind: MUSCLE_KIND, id: "levator-scapulae" });
  assert.deepEqual(levator.map((n) => [n.other.id, n.link.type, n.link.note]), [["upper-trapezius", "synergist", "上提肩胛"]]);
  assert(neighbors(snap.links, trap).some((n) => n.other.id === "levator-scapulae"));
  await rejects(service.archiveLink("auto-upper-crossed-syndrome-upper-trapezius"), 400);
  await service.archiveLink(link.id);
  assert.equal(neighbors((await service.snapshot()).links, { kind: MUSCLE_KIND, id: "levator-scapulae" }).length, 0);

  // 答題紀錄：每筆分開存，記在那一層，不計分。
  const answerRequest = randomUUID();
  const entries = [
    { section: "know", practicedOn: "2026-11-27", question: "起點在哪？", answer: "我的答案", mismatch: "和卡片不同", raw: "原文一" },
    { section: "tfh", practicedOn: "2026-11-27", question: "經絡？", answer: "膽經", mismatch: "", raw: "原文二" },
  ];
  const saved = await service.addAnswers("deltoid", answerRequest, entries);
  assert.equal(saved.length, 2);
  assert.equal((await service.addAnswers("deltoid", answerRequest, entries)).length, 2);
  let answers = await service.listAnswers("deltoid");
  assert.equal(answers.length, 2);
  assert.deepEqual(answers.map((a) => a.section).sort(), ["know", "tfh"]);
  assert.equal("score" in answers[0], false);
  await rejects(service.addAnswers("masseter", randomUUID(), [{ ...entries[1] }]), 400);
  await rejects(service.addAnswers("deltoid", randomUUID(), [{ ...entries[0], question: "" }]), 400);
  await rejects(service.addAnswers("deltoid", randomUUID(), [{ ...entries[0], practicedOn: "2026-02-30" }]), 400);
  await rejects(service.addAnswers("deltoid", "not-a-request", entries), 400);
  await service.archiveAnswer("deltoid", saved[0].id);
  answers = await service.listAnswers("deltoid");
  assert.deepEqual(answers.map((a) => a.section), ["tfh"]);
  assert.equal((await service.listAnswers("pectoralis-major-clavicular")).length, 0);

  // 擁有者不符或重複的紀錄不靜默忽略。
  const foreign = memoryRepo();
  await foreign.repo.create("行光肌肉卡-deltoid", { ...card, owner: "someone-else" }, "f".repeat(64));
  await rejects(muscleService(foreign.repo).snapshot(), 409);
}

async function discussion() {
  const memory = memoryRepo();
  const service = muscleService(memory.repo);
  // 非十四肌的空卡：沒有可以出題的欄位。
  assert.equal(buildDiscussionPackage("masseter", null, []), null);
  // 十四肌的空卡只有預填經絡。
  const deltoidPack = buildDiscussionPackage("deltoid", null, [])!;
  assert.match(deltoidPack, /對應經絡：膽經/);
  assert.doesNotMatch(deltoidPack, /【認識】|【徒手肌力測試】|採用的分級/);
  await service.saveSection("masseter", "use", 0, { fields: { englishScript: "甲" } });
  await service.saveSection("masseter", "mmt", 0, { fields: { testNotes: "乙" } });
  const snap = await service.snapshot();
  // 假的教材內容（測試不用真的教材文字）。
  const fake = {
    schema: 1 as const, recordType: "muscle-content" as const, owner: "isolated-owner", key: "masseter", nameEn: "Fake", source: "假教材第 1 頁",
    intro: "假說明", overview: "",
    layers: { know: [{ markdown: "- 起點：假起點" }], mmt: [{ subtitle: "（假副標）", markdown: "- 測試姿勢：假姿勢" }] },
    annotations: [{ section: "know" as const, text: "假標注" }], hash: "x",
  };
  const pack = buildDiscussionPackage("masseter", snap.cards[0], snap.patterns, { content: fake })!;
  assert.match(pack, /假說明/);
  assert.match(pack, /- 起點：假起點/);
  assert.match(pack, /（（假副標））\n- 測試姿勢：假姿勢/);
  assert.match(pack, /標注：假標注/);
  assert.match(pack, /我的測試筆記：乙/);
  assert.match(pack, /對客人的英文解說句：甲/);
  assert.match(pack, /採用的分級：本書的 0\/5 到 5\/5/);
  assert.match(pack, /一次只出一題/);
  assert.match(pack, /不得自己補充任何解剖事實/);
  assert.match(pack, /留空的，不要針對它們出題/);
  for (const empty of ["【姿勢評估】", "觸康健", "經絡", "（由你寫）"]) assert(!pack.includes(empty), empty);
  const parsed = parseAnswerReturn([
    "===肌肉卡答題/v1===", "卡片：咬肌", "層：認識", "題目：起點？", "我的答案：甲", "第二行", "不一致：無", "===題目結束===",
    "===肌肉卡答題/v1===", "卡片：顳肌", "層：認識", "題目：x", "===題目結束===",
    "===肌肉卡答題/v1===", "卡片：咬肌", "層：觸康健檢測", "題目：y", "===題目結束===",
  ].join("\n"), "masseter");
  assert.equal(parsed.entries.length, 1);
  assert.deepEqual({ ...parsed.entries[0], raw: undefined }, { section: "know", question: "起點？", answer: "甲\n第二行", mismatch: "無", raw: undefined });
  assert.equal(parsed.problems.length, 2);
  assert.equal(parseAnswerReturn("隨便一段文字", "masseter").problems.length, 1);
}

async function importParsing() {
  // 假的內容檔：結構和素材包相同，文字是編的。
  const md = [
    "# 檔案說明", "狀態：工作筆記", "", "## 假肌甲（第 10–11 頁）——清單外", "", "建議理由：工作筆記", "相連的卡：假肌乙（同一個測試）", "",
    "**認識**", "- 起點：甲起點", "- 補充", "  - 子項", "", "**徒手肌力測試**（假副標）", "- 測試姿勢：甲姿勢", "",
    "**觸康健檢測**", "- 對應經絡：無；其餘欄位依觸康健教材填", "", "**運用**", "- 伸展與強化：甲", "- 對客人的英文解說句：（由你寫）", "", "---", "",
    "## 假群組（第 20–25 頁）", "", "群組卡說明。", "", "### 兩條的共通點", "- 共通一", "", "### 共用筆記小節", "- 只存一份",
    "", "### 子肌一 Fakeus primus（第 20 頁）", "", "**認識**", "- 起點：一", "", "**徒手肌力測試**", "- 測試姿勢：一",
    "", "### 子肌二 Fakeus secundus（第 21 頁）", "", "**大寫小標**", "- 屬於認識", "", "**運用**", "- 二",
    "", "### 假群組的姿勢評估與運用（整張卡共用）", "", "**姿勢評估**", "- 共用姿勢", "", "## 連結（依書中內容建立）", "",
    "- 協同（書上直接列出）", "  - 假肌甲—假肌乙、—假肌丙（屈曲）", "  - 假肌甲、假肌乙：屈髖", "- 同一個動作", "  - 伸展：假肌甲、假肌乙、未建肌",
    "- 拮抗（推得，書中沒有直接標示）", "  - 假肌甲（屈）對假肌乙、假肌丙（伸）", "- 同一個測試：假肌乙與假肌丙（差在角度）",
    "- 同一個群組", "  - 假群組：子肌一、子肌二", "- 其他相連", "  - 假肌甲和假肌丙的起點相鄰", "", "## 和昨天草稿不一樣的地方", "- 不收",
  ].join("\n");
  const single = extractSection(md, "## 假肌甲（第 10–11 頁）——清單外")!;
  const a = parseCard({ id: "a", nameZh: "假肌甲", nameEn: "A", layout: "single", source: { file: "x", heading: "## 假肌甲（第 10–11 頁）——清單外" } }, single);
  assert.equal(a.pages, "10–11");
  assert.equal(a.intro, "相連的卡：假肌乙（同一個測試）");
  assert.equal(a.layers.know?.[0].markdown, "- 起點：甲起點\n- 補充\n  - 子項");
  assert.equal(a.layers.mmt?.[0].subtitle, "（假副標）");
  assert.equal(a.layers.use?.[0].markdown, "- 伸展與強化：甲", "（由你寫）那一行不搬");
  assert.equal(a.tfh.length, 1, "觸康健原文只進報表");
  assert.equal(a.layers.know?.[0].markdown.includes("---"), false);
  const groupSection = extractSection(md, "## 假群組（第 20–25 頁）")!;
  const g = parseCard({ id: "g", nameZh: "假群組", nameEn: "G", layout: "group", source: { file: "x", heading: "## 假群組（第 20–25 頁）" } }, groupSection, ["### 共用筆記小節"]);
  assert.equal(g.intro, "群組卡說明。");
  assert.match(g.overview, /### 兩條的共通點/);
  assert.doesNotMatch(g.overview, /只存一份/, "共用筆記不複製進卡片");
  assert.deepEqual(g.members, ["子肌一 Fakeus primus（第 20 頁）", "子肌二 Fakeus secundus（第 21 頁）"]);
  assert.deepEqual(g.layers.know?.map((b) => b.label), ["子肌一 Fakeus primus（第 20 頁）", "子肌二 Fakeus secundus（第 21 頁）"]);
  assert.match(g.layers.know?.[1].markdown ?? "", /\*\*大寫小標\*\*\n- 屬於認識/, "不是層名的小標歸到認識並原樣保留");
  assert.equal(g.layers.posture?.[0].label, undefined, "整張卡共用的內容放進整張卡的層");
  const split = parseCard({ id: "s", nameZh: "假肌甲", nameEn: "A", layout: "split-from-shared", splitNote: "兩張卡都原樣存整節；卡片最上方加一句說明：「這是拆分說明」。", source: { file: "x", heading: "## 假肌甲（第 10–11 頁）——清單外" } }, single);
  assert.match(split.intro, /^這是拆分說明/);
  const overview = parseCard({ id: "o", nameZh: "假群組", nameEn: "O", layout: "group-overview", source: { file: "x", heading: "## 假群組（第 20–25 頁）" } }, groupSection);
  assert.deepEqual(overview.layers, {});
  assert.match(overview.overview, /共通一/);
  const annotated = parseCard({ id: "n", nameZh: "假肌甲", nameEn: "A", layout: "single", annotations: ["觸康健：待核對", "書中前後不一致：x"], source: { file: "x", heading: "## 假肌甲（第 10–11 頁）——清單外" } }, single);
  assert.deepEqual(annotated.annotations.map((x) => x.section), ["tfh", "know"]);

  const names = nameIndex([{ key: "a", names: ["假肌甲"] }, { key: "b", names: ["假肌乙"] }, { key: "c", names: ["假肌丙"] }, { key: "g", names: ["假群組", "子肌一", "子肌二"] }]);
  const lines = md.split("\n").map((text, i) => ({ text, line: i + 1 }));
  const start = lines.findIndex((l) => l.text.startsWith("## 連結"));
  const end = lines.findIndex((l, i) => i > start && l.text.startsWith("## "));
  const r = parseLinkSection(lines.slice(start + 1, end), names);
  const pairs = (type: string) => r.links.filter((l) => l.type === type).map((l) => `${l.a}-${l.b}`).sort();
  assert.deepEqual(pairs("synergist"), ["a-b", "a-b", "a-c"]);
  assert.deepEqual(pairs("same-action"), ["a-b"]);
  assert.deepEqual(pairs("antagonist"), ["a-b", "a-c"]);
  assert.deepEqual(pairs("same-test"), ["b-c"]);
  assert(r.links.find((l) => l.type === "antagonist")!.note.includes("（推得，書中沒有直接標示）"), "出處記號寫進說明");
  assert.deepEqual(r.other.map((o) => o.cards), [["a", "c"]]);
  assert.deepEqual(r.lines.find((l) => l.type === "same-action")!.unknown, ["未建肌"]);
  const merged = mergeLinks(r.links);
  assert.equal(merged.filter((l) => l.type === "synergist" && l.a === "a" && l.b === "b").length, 1, "重複的只建一條");
  assert.match(merged.find((l) => l.type === "synergist" && l.b === "b")!.note, /；/);
  assert.deepEqual(findCards("上、下斜方肌", nameIndex([{ key: "u", names: ["上斜方肌"] }, { key: "l", names: ["下斜方肌"] }])).keys, ["u", "l"]);
}

async function importedNetwork() {
  const memory = memoryRepo();
  const service = muscleService({ ...memory.repo, imageUrl: async (pageId: string) => `data:image/gif;base64,${pageId}` });
  const owner = "isolated-owner";
  const put = (title: string, value: unknown) => memory.rows.set(randomUUID(), { id: randomUUID(), title, value });
  put(CONTENT_INDEX_TITLE, {
    schema: 1, recordType: "muscle-content-index", owner,
    cards: { quadriceps: { layers: ["know", "mmt"], overview: true, annotations: [] } },
    patterns: { "upper-crossed-syndrome": { tight: ["upper-trapezius"], weak: ["rhomboids"], content: true }, "steppage-gait": { tight: [], weak: ["tibialis-anterior"], weakLabel: "無力或麻痺", content: true } },
    notes: [{ id: "fake-note", title: "假筆記", layer: "mmt", cards: "all", patterns: false }],
    images: [{ id: "img1", pageId: "page1", page: 9, label: "假圖", layer: "認識／位置", attachTo: [{ kind: "muscle", id: "quadriceps" }] }],
    topics: [], updatedAt: "",
  });
  put(`${NODE_PREFIX}group-antigravity`, { schema: 1, recordType: "dao-node", owner, kind: "group", id: "antigravity", name: "假群組", members: [{ kind: "muscle", id: "quadriceps" }, { kind: "muscle", id: "gluteus-maximus" }], note: "", sourceNote: "", hash: "" });
  put(`${NODE_PREFIX}problem-itb`, { schema: 1, recordType: "dao-node", owner, kind: "problem", id: "itb", name: "假問題", members: [{ kind: "muscle", id: "quadriceps" }, { kind: "topic", id: "massage-evidence" }], note: "這一端是某分支", sourceNote: "", hash: "" });
  put(`${CONTENT_PREFIX}quadriceps`, { schema: 1, recordType: "muscle-content", owner, key: "quadriceps", nameEn: "Fake", source: "", intro: "", overview: "整組", layers: { know: [{ markdown: "- 假" }] }, annotations: [], hash: "" });
  put(`${NOTE_PREFIX}fake-note`, { schema: 1, recordType: "muscle-shared-note", owner, id: "fake-note", title: "假筆記", source: "", markdown: "- 只存一份", hash: "" });
  put(`${CONTENT_PREFIX}deltoid`, { schema: 1, recordType: "muscle-content", owner: "someone-else", key: "deltoid", hash: "" });
  const snap = await service.snapshot();
  const quad = neighbors(snap.links, { kind: MUSCLE_KIND, id: "quadriceps" });
  assert(quad.some((n) => n.link.type === "same-group" && n.other.kind === "group" && n.other.id === "antigravity"));
  assert(quad.some((n) => n.link.type === "same-problem" && n.other.id === "itb" && n.link.note === "這一端是某分支"));
  const tib = neighbors(snap.links, { kind: MUSCLE_KIND, id: "tibialis-anterior" });
  assert(tib.some((n) => n.other.id === "steppage-gait" && n.link.note === "在跨閾步態（垂足）中無力或麻痺"));
  assert.deepEqual(patternMembership(snap.cards, snap.index, "upper-crossed-syndrome").map((m) => `${m.muscle}:${m.tendency}`), ["upper-trapezius:tight", "rhomboids:weak"]);
  assert.equal(cardLabel({ kind: "topic", id: "massage-evidence" }, snap), "按摩的證據");
  assert.equal(cardLabel({ kind: "problem", id: "itb" }, snap), "假問題");
  const view = await service.cardContent("quadriceps");
  assert.equal(view.content?.overview, "整組");
  assert.deepEqual(view.notes.map((n) => n.id), ["fake-note"], "共用筆記存一份、在相關的卡上看得到");
  assert.equal((await service.cardContent("biceps-brachii")).notes.length, 1);
  assert.equal((await service.cardContent("deltoid")).content, null, "擁有者不符的教材紀錄不顯示");
  const images = await service.images({ kind: MUSCLE_KIND, id: "quadriceps" });
  assert.deepEqual(images.map((i) => [i.url, i.page, i.label]), [["data:image/gif;base64,page1", 9, "假圖"]]);
  assert.deepEqual(await service.images({ kind: MUSCLE_KIND, id: "deltoid" }), []);
  // 匯入的姿勢歸屬與本人選的合在一起；本人填的偏緊偏弱優先。
  await service.saveSection("rhomboids", "posture", 0, { fields: {}, patterns: [{ patternId: "upper-crossed-syndrome", tendency: "tight" }] });
  const after = await service.snapshot();
  assert.deepEqual(patternMembership(after.cards, after.index, "upper-crossed-syndrome").map((m) => `${m.muscle}:${m.tendency}`), ["upper-trapezius:tight", "rhomboids:tight"]);
}

async function main() {
  await catalog();
  await cards();
  await discussion();
  await importParsing();
  await importedNetwork();
  console.log("muscle-cards tests passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
