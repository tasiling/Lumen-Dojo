// 肌肉卡畫面測試：隔離的記憶體儲存＋真正的網域服務，不呼叫 Notion。
// 會自行啟動本機 Next（ACCESS_KEY=muscle-cards-isolated-test）。
import { isolatedServer } from "./isolated-practice-server.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { createRequire, Module } from "node:module";
import { randomUUID } from "node:crypto";
import ts from "typescript";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = resolve(".");
const cache = new Map();
function load(filename) {
  filename = resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = new Module(filename);
  cache.set(filename, compiled);
  compiled.filename = filename;
  compiled.require = (specifier) => {
    const path = specifier.startsWith("@/") ? resolve(root, specifier.slice(2)) : specifier.startsWith(".") ? resolve(dirname(filename), specifier) : null;
    return path ? load(`${path}.ts`) : require(specifier);
  };
  compiled._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
  return compiled.exports;
}
const { foundationService } = load("lib/dojo/learningFoundation/service.ts");
const { muscleService } = load("lib/dojo/muscleCards/service.ts");
const { LEARNING_TRACKS, defaultLearningTrack } = load("lib/dojo/learning.ts");
const clone = (v) => JSON.parse(JSON.stringify(v));

const foundationRows = new Map();
const foundation = foundationService({
  owner: "isolated-ui",
  list: async () => [...foundationRows.values()].map(clone),
  create: async (title, entity) => { foundationRows.set(entity.id, { id: entity.id, title, value: clone(entity) }); },
  update: async (id, title, entity) => { foundationRows.set(id, { id, title, value: clone(entity) }); },
  exclusive: async (fn) => fn(),
  legacyVision: async () => null,
});
const muscleRows = new Map();
let muscleWrites = 0;
const muscles = muscleService({
  owner: "isolated-ui",
  list: async (prefix) => [...muscleRows.values()].filter((r) => r.title.startsWith(prefix)).map(clone),
  create: async (title, value) => { const id = randomUUID(); muscleRows.set(id, { id, title, value: clone(value) }); muscleWrites++; },
  update: async (id, prefix, title, value) => { assert(muscleRows.get(id).title.startsWith(prefix)); muscleRows.set(id, { id, title, value: clone(value) }); muscleWrites++; },
  archive: async (id) => { muscleRows.delete(id); muscleWrites++; },
  exclusive: async (fn) => fn(),
  imageUrl: async () => PIXEL,
  contextRoom: {
    base: "https://context.example", secret: "fake",
    fetch: async (url, init) => {
      if (!init?.method) return new Response(JSON.stringify({ materials: [{ id: "p1", title: "Muscle Education｜肌肉解說與顧客衛教", type: "custom", units: [{ id: "u1", label: "上斜方肌 Upper trapezius", status: "active" }] }], capabilities: { acceptedContractVersions: ["context-room-source-handoff/v2"], supportsExistingUnit: true } }));
      const body = JSON.parse(String(init.body));
      contextReceived.push(body);
      return new Response(JSON.stringify({ projectId: "p1", unitId: "u1", sourceItemId: "s", sourceItemUnitId: "su" }));
    },
  },
});
const contextReceived = [];
// 假的匯入資料：結構和真正的匯入相同，文字全部是編的（測試不用教材內容）。
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
const seed = (title, value) => { const id = randomUUID(); muscleRows.set(id, { id, title, value: { schema: 1, owner: "isolated-ui", hash: "", ...value } }); };
seed("行光肌肉教材索引-v1", {
  recordType: "muscle-content-index",
  cards: {
    "upper-trapezius": { layers: ["know", "mmt", "posture", "use"], overview: false, annotations: [] },
    quadriceps: { layers: ["know", "mmt", "posture", "use"], overview: true, annotations: [] },
  },
  patterns: {
    "upper-crossed-syndrome": { tight: ["upper-trapezius", "suboccipitals", "pectoralis-major-clavicular", "pectoralis-major-sternal"], weak: ["deep-neck-flexors", "rhomboids", "middle-trapezius"], content: true },
    "genu-recurvatum-gait": { tight: [], weak: ["quadriceps", "gluteus-maximus"], content: true },
  },
  notes: [{ id: "test-abc", title: "假共用筆記", layer: "mmt", cards: "all", patterns: false }],
  images: [
    { id: "ut1", pageId: "p1", page: 90, label: "假位置圖", layer: "認識／位置", attachTo: [{ kind: "muscle", id: "upper-trapezius" }] },
    { id: "ut2", pageId: "p2", page: 91, label: "假測試圖", layer: "測試／徒手肌力測試", attachTo: [{ kind: "muscle", id: "upper-trapezius" }] },
    { id: "ut3", pageId: "p6", page: 92, label: "假摸法圖", layer: "認識／怎麼摸到", attachTo: [{ kind: "muscle", id: "upper-trapezius" }] },
    { id: "q1", pageId: "p3", page: 324, label: "假股四頭肌圖", layer: "認識／位置", attachTo: [{ kind: "muscle", id: "quadriceps" }] },
    { id: "uc1", pageId: "p4", page: 448, label: "假型態圖", layer: "姿勢型態卡", attachTo: [{ kind: "posture-pattern", id: "upper-crossed-syndrome" }] },
    { id: "t1", pageId: "p5", page: 553, label: "假主題圖", layer: "主題內容", attachTo: [{ kind: "topic", id: "massage-evidence" }] },
  ],
  topics: ["massage-evidence"], updatedAt: "",
});
seed("行光肌肉教材-upper-trapezius", {
  recordType: "muscle-content", key: "upper-trapezius", nameEn: "Fake trapezius", source: "假教材，第 90–91 頁", intro: "", overview: "",
  layers: {
    know: [{ markdown: "- 起點：假起點（第 90 頁）\n- 止點：假止點\n- 主要動作：假動作\n- 神經支配：假神經\n- 怎麼摸到：假摸法\n- 口內觸診：假口內\n- 解剖變異：假變異\n- 補充\n  - 假補充（我加的，書上沒有）" }],
    mmt: [{ markdown: "- 測試姿勢：假測試姿勢" }], posture: [{ markdown: "- 假姿勢線索" }], use: [{ markdown: "- 伸展與強化：假伸展" }],
  },
  annotations: [],
});
seed("行光肌肉教材-quadriceps", {
  recordType: "muscle-content", key: "quadriceps", nameEn: "Fake quadriceps", source: "假教材", intro: "假群組卡說明", overview: "### 四條的共通點\n\n- 假共通點",
  layers: { know: [{ label: "假子肌一 Fakeus", markdown: "- 起點：子肌一" }, { label: "假子肌二 Fakeus", markdown: "- 起點：子肌二" }], mmt: [{ label: "假子肌一 Fakeus", markdown: "- 測試姿勢：一" }], posture: [{ markdown: "- 共用" }], use: [{ markdown: "- 共用運用" }] },
  annotations: [{ section: "know", text: "假標注" }],
});
seed("行光肌肉共用筆記-test-abc", { recordType: "muscle-shared-note", id: "test-abc", title: "假共用筆記", source: "", markdown: "- 只存一份的假筆記" });
seed("行光姿勢型態教材-upper-crossed-syndrome", { recordType: "posture-pattern-content", id: "upper-crossed-syndrome", nameEn: "Fake cross", source: "假教材", markdown: "- 假型態說明" });
seed("行光修習主題內容-massage-evidence", { recordType: "practice-topic-content", id: "massage-evidence", name: "按摩的證據", source: "假教材", markdown: "- 假主題內容" });
seed("行光道藏節點-group-antigravity", { recordType: "dao-node", kind: "group", id: "antigravity", name: "抗重力肌", members: [{ kind: "muscle", id: "quadriceps" }, { kind: "muscle", id: "gluteus-maximus" }], note: "", sourceNote: "" });
seed("行光道藏節點-problem-itb", { recordType: "dao-node", kind: "problem", id: "itb", name: "髂脛束", members: [{ kind: "muscle", id: "gluteus-maximus" }, { kind: "muscle", id: "quadriceps" }], note: "假分支說明", sourceNote: "" });
seed("行光道藏節點-problem-patellar-tracking", { recordType: "dao-node", kind: "problem", id: "patellar-tracking", name: "髕骨軌跡", members: [{ kind: "muscle", id: "quadriceps" }], note: "", sourceNote: "" });
{
  const id = randomUUID();
  seed(`行光道藏連結-${id}`, { recordType: "dao-link", id, a: { kind: "muscle", id: "quadriceps" }, b: { kind: "muscle", id: "hamstrings" }, type: "antagonist", note: "假的匯入連結", createdAt: "", origin: "import" });
}
const seededRows = muscleRows.size;
await foundation.installCurriculum();
const entities = (await foundation.snapshot()).entities;
const massage = entities.find((e) => e.kind === "item" && e.legacyKey === "massage");
const trapTopic = entities.find((e) => e.kind === "topic" && e.itemId === massage.id && e.name === "回看上斜方肌");
assert(trapTopic, "原有主題已建立");
const legacyRecord = {
  id: randomUUID(), owner: "isolated-ui", recordType: "learning-record/v1", status: "completed", title: "上斜方肌舊紀錄",
  practicedOn: "2026-10-01", recordedOn: "2026-10-01", createdAt: "", updatedAt: "", revision: 1,
  learningItemIds: [massage.id], primaryLearningItemId: massage.id, learningStageId: trapTopic.stageId, learningTopicId: trapTopic.id,
  practiceKind: "", whatIDid: "對照無標示的圖", myUnderstanding: "", questions: "", difficulties: "", discoveries: "", worthKeeping: "",
  sourceRefs: [], selectedExcerpt: "", sourceSnapshot: "", tags: [],
};

const server = await isolatedServer(3027, "muscle-cards-isolated-test");
const base = server.base;
const output = process.env.MUSCLE_UI_OUTPUT_DIR ?? "/tmp/muscle-cards-ui";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}), args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await context.addCookies([{ name: "dsc_access_key", value: "muscle-cards-isolated-test", url: base }]);
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message + "\n" + (e.stack ?? "").slice(0, 1500)));
page.on("dialog", (d) => d.accept());
await page.route("**/api/**", async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  const body = method === "GET" ? null : request.postDataJSON();
  let data;
  try {
    if (url.pathname === "/api/dojo/reading/discussions") return void await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    if (url.pathname === "/api/dojo/learning/foundation") data = await foundation.snapshot();
    else if (url.pathname === "/api/dojo/learning") data = { tracks: Object.keys(LEARNING_TRACKS).map(defaultLearningTrack) };
    else if (url.pathname === "/api/dojo/learning/records")
      data = { records: url.searchParams.get("topicId") === trapTopic.id ? [legacyRecord] : [], cursor: null };
    else if (url.pathname === "/api/dojo/muscles") {
      if (method === "GET") data = await muscles.snapshot();
      else if (method === "PATCH") data = { card: await muscles.saveSection(body.key, body.section, body.revision, body.content) };
      else if (body.action === "create-pattern") data = { pattern: await muscles.createPattern(body.createRequestId, body.input) };
      else data = { pattern: await muscles.editPattern(body.id, body.revision, body.input) };
    } else if (url.pathname === "/api/dojo/muscles/content") {
      const q = url.searchParams;
      data = q.get("card") ? await muscles.cardContent(q.get("card")) : q.get("pattern") ? await muscles.patternContent(q.get("pattern")) : { content: await muscles.topicContent(q.get("topic")) };
    } else if (url.pathname === "/api/dojo/muscles/images") {
      data = { images: await muscles.images({ kind: url.searchParams.get("kind"), id: url.searchParams.get("id") }) };
    } else if (url.pathname === "/api/dojo/muscles/english") {
      const card = url.searchParams.get("card") ?? body?.card;
      if (method === "GET") data = url.searchParams.get("target") === "1" ? { target: await muscles.englishTarget(card) } : { practices: await muscles.listEnglish(card) };
      else if (body.action === "save") data = { practice: await muscles.saveEnglish(card, body.createRequestId, body) };
      else data = { practice: await muscles.sendVocab(card, body.recordId, body.unitId, body.keys) };
    } else if (url.pathname === "/api/dojo/muscles/answers") {
      if (method === "GET") data = { answers: await muscles.listAnswers(url.searchParams.get("card")) };
      else if (method === "POST") data = { answers: await muscles.addAnswers(body.card, body.createRequestId, body.entries) };
      else { await muscles.archiveAnswer(body.card, body.id); data = { ok: true }; }
    } else if (url.pathname === "/api/dojo/dao/links") {
      if (method === "GET") data = { links: (await muscles.snapshot()).links };
      else if (method === "POST") data = { link: await muscles.createLink(body.createRequestId, body.input) };
      else { await muscles.archiveLink(body.id); data = { ok: true }; }
    } else data = { entries: [], claims: [], practices: [], sources: [], seeds: [], daily: [], items: [], activities: [], recent: [], inbox: null, questions: [] };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  } catch (error) {
    await route.fulfill({ status: error.status ?? 500, contentType: "application/json", body: JSON.stringify({ error: error.message }) });
  }
});

const pathNav = page.getByRole("navigation", { name: "學習路徑" });
const card = page.locator(".muscle-card");
const status = (layer) => card.locator(".muscle-status li").filter({ hasText: layer }).locator("b");
async function openPath(name) {
  await pathNav.getByRole("link", { name, exact: true }).click();
  await page.locator("#muscle-path-title").filter({ hasText: name }).waitFor();
}
async function openMuscle(pathName, label) {
  await openPath(pathName);
  await page.locator(".muscle-path-list").first().getByRole("link", { name: label }).click();
  await card.getByRole("heading", { level: 2 }).waitFor();
}
async function noOverflow(label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `horizontal overflow: ${label}`);
}
const layerTab = (name) => card.locator(".muscle-layer-tabs").getByRole("tab", { name, exact: true });
const subTab = (name) => card.getByRole("tab", { name: new RegExp(`^${name}`) });
const testTab = (name) => ({
  click: async () => {
    if (await layerTab("測試").getAttribute("aria-selected") !== "true") await layerTab("測試").click();
    await subTab(name).click();
  },
  locator: (sel) => subTab(name).locator(sel),
});
const field = (label) => card.getByRole("tabpanel").filter({ visible: true }).getByLabel(label, { exact: true });

try {
  await page.goto(`${base}/practice/learning?learningItem=massage&tab=path`);
  await pathNav.waitFor();
  // 九個部位加觸康健路徑；六十七張卡各在自己的部位；足底筋膜不再是卡。
  assert.deepEqual(await pathNav.getByRole("link").allTextContents(), ["頭", "頸", "肩", "背", "上肢", "臀", "大腿", "小腿", "腳底", "觸康健十四肌"]);
  const expected = { 頭: 3, 頸: 6, 肩: 12, 背: 8, 上肢: 8, 臀: 6, 大腿: 5, 小腿: 7, 腳底: 12 };
  let total = 0;
  for (const [name, count] of Object.entries(expected)) {
    await openPath(name);
    assert.equal(await page.locator(".muscle-path .muscle-path-list li").count(), count, name);
    total += count;
  }
  assert.equal(total, 67);
  assert.equal(await page.locator(".muscle-path").getByText("足底筋膜").count(), 0);
  await openPath("觸康健十四肌");
  const tfhNames = await page.locator(".muscle-path .muscle-path-list li b").allTextContents();
  assert.equal(tfhNames.length, 14);
  assert.equal(tfhNames[0], "棘上肌");
  assert.equal(tfhNames[10], "三角肌（前束）");
  assert.equal(tfhNames[7], "髂腰肌（腰大肌）");
  await noOverflow("tfh path");
  // 原有五個主題仍在；新增第三個階段與三個主題。
  const legacySection = page.locator(".muscle-legacy-topics");
  for (const name of ["回看上斜方肌", "辨認肩胛提肌", "延伸到其他部位", "向客人解說", "評估與禁忌專題", "按摩的證據", "按摩的作用機制", "受傷之後的冷熱處理"])
    await legacySection.locator(".practice-topic-card summary b", { hasText: name }).waitFor({ state: "attached" });
  await legacySection.getByRole("heading", { name: "按摩的原理與應用" }).waitFor();
  assert.equal(muscleWrites, 0, "只看不寫");

  // 上斜方肌：教材內容、圖片、共用筆記、匯入的型態歸屬；本人欄位留空時不顯示空框。
  await openMuscle("肩", "上斜方肌");
  assert.equal(await card.getByRole("heading", { level: 2 }).textContent(), "上斜方肌");
  assert.deepEqual(await card.locator(".muscle-status li").allTextContents(), ["認識 已建", "徒手肌力測試 已建", "姿勢評估 已建", "運用 已建"]);
  // 三層切換：預設停在認識；速覽框、位置圖在速覽框下方、摸法圖在「怎麼摸到」上方、補充收合在最下方。
  assert.equal(await layerTab("認識").getAttribute("aria-selected"), "true");
  const facts = card.locator(".md-facts");
  assert.deepEqual(await facts.locator(".md-item-label").allTextContents(), ["起點", "止點", "主要動作", "神經支配"]);
  await facts.getByText("假起點（第 90 頁）").waitFor();
  await card.locator(".md-facts + .muscle-images").getByText("假位置圖・第 90 頁").waitFor();
  const palpation = card.locator(".md-images-slot + li.md-labeled");
  assert.equal(await palpation.locator(".md-item-label").textContent(), "怎麼摸到");
  await card.locator(".md-images-slot").getByText("假摸法圖・第 92 頁").waitFor();
  assert.equal(await card.locator("li.md-labeled .md-item-label", { hasText: "口內觸診" }).count(), 1, "沒有在固定清單裡的標籤也認得出來");
  const supplements = card.locator(".muscle-supplements");
  assert.equal(await supplements.locator("summary").textContent(), "補充與提醒（2）");
  assert.equal(await supplements.evaluate((d) => d.open), false, "預設收合");
  assert.equal(await supplements.getByText("假補充（我加的，書上沒有）").isVisible(), false);
  await supplements.locator("summary").click();
  await supplements.getByText("假補充（我加的，書上沒有）").waitFor();
  await page.screenshot({ path: `${output}/know-layer.png`, fullPage: true });
  await card.getByText("教材截圖僅供自學，版權屬於出版社").first().waitFor();
  assert.equal(await card.locator(".muscle-image img").first().getAttribute("src"), PIXEL);
  await card.getByRole("link", { name: "上斜方肌舊紀錄" }).waitFor();
  assert.equal(await card.locator("textarea:visible").count(), 1, "只有貼回成果的輸入框，本人欄位留空不顯示空框");
  assert.equal(await card.getByText("（由你寫）").count(), 0);
  await testTab("徒手肌力測試").click();
  await card.locator(".muscle-fixed-field").getByText("本書的 0/5 到 5/5").waitFor();
  await card.getByRole("tabpanel").filter({ visible: true }).getByText("假測試姿勢").waitFor();
  await card.getByRole("tabpanel").filter({ visible: true }).getByText("假測試圖・第 91 頁").waitFor();
  await card.getByRole("tabpanel").filter({ visible: true }).getByText("共用筆記：假共用筆記").waitFor();
  await card.getByRole("button", { name: "填寫我的測試筆記" }).click();
  await field("我的測試筆記").fill("我自己的測試筆記");
  await card.getByRole("button", { name: "保存我的測試筆記" }).click();
  await card.locator(".muscle-user-fields").getByText("我自己的測試筆記").waitFor();
  await testTab("姿勢評估").click();
  const posturePanel = card.getByRole("tabpanel").filter({ visible: true });
  await posturePanel.getByRole("link", { name: "上交叉症候群" }).waitFor();
  await posturePanel.getByText("：在其中偏緊").waitFor();
  await testTab("觸康健檢測").click();
  await card.getByText("這條肌肉不在觸康健十四肌之內").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("layer"), "test", "切換狀態寫進網址");
  await page.reload();
  await card.getByRole("heading", { level: 2 }).waitFor();
  assert.equal(await layerTab("測試").getAttribute("aria-selected"), "true", "重新整理後停在原本那一層");
  await layerTab("運用").click();
  await card.getByRole("button", { name: "填寫對客人的英文解說句" }).click();
  await card.getByLabel("對客人的英文解說句", { exact: true }).fill("This muscle lifts your shoulder.");
  await card.getByRole("button", { name: "保存對客人的英文解說句" }).click();
  await card.locator(".muscle-user-fields").getByText("This muscle lifts your shoulder.").waitFor();
  // 重新整理後仍在。
  await page.reload();
  await card.getByRole("heading", { level: 2 }).waitFor();
  await card.locator(".muscle-user-fields").getByText("This muscle lifts your shoulder.").waitFor();
  await testTab("徒手肌力測試").click();
  await card.locator(".muscle-user-fields").getByText("我自己的測試筆記").waitFor();
  await layerTab("認識").click();
  await card.getByText("假位置圖・第 90 頁").waitFor();
  // 局部視窗和討論在三層下方，切到哪一層都看得到。
  for (const name of ["認識", "測試", "運用"]) {
    await layerTab(name).click();
    assert(await card.locator(".muscle-local-window").isVisible() && await card.locator(".muscle-discussion").isVisible());
  }
  await layerTab("認識").click();
  await noOverflow("muscle card");

  // 討論包：整張卡（教材內容與本人欄位）＋規則；留空欄位不出題。
  await card.locator(".muscle-discussion").getByText("查看討論包內容").click();
  const pack = await card.locator(".muscle-discussion .muscle-pack").textContent();
  assert.match(pack, /假起點（第 90 頁）/);
  assert.match(pack, /我的測試筆記：我自己的測試筆記/);
  assert.match(pack, /相關的姿勢型態：上交叉症候群（在其中偏緊）/);
  assert.match(pack, /一次只出一題/);
  assert.match(pack, /不得自己補充任何解剖事實/);
  assert.doesNotMatch(pack, /觸康健|由你寫/);
  await card.getByLabel("貼回成果", { exact: true }).fill([
    "```", "===肌肉卡答題/v1===", "卡片：上斜方肌", "層：認識", "題目：起點在哪裡？", "我的答案：我記得的起點", "不一致：和卡片的起點描述不同", "===題目結束===",
    "===肌肉卡答題/v1===", "卡片：上斜方肌", "層：徒手肌力測試", "題目：測試姿勢？", "我的答案：坐姿", "不一致：無", "===題目結束===", "```",
  ].join("\n"));
  await card.getByRole("button", { name: "核對貼回內容" }).click();
  await card.getByRole("button", { name: "保存 2 筆答題紀錄" }).click();
  await card.getByText("已保存 2 筆答題紀錄").waitFor();
  const knowAnswers = card.locator(".muscle-layer").first().locator(".muscle-answers");
  await knowAnswers.locator(":scope > summary").click();
  await knowAnswers.getByText("起點在哪裡？", { exact: true }).waitFor();
  assert.equal(await knowAnswers.locator(".muscle-answer").count(), 1);

  // 英文解說練習：程度可改並記住；包只放有內容的層；貼回後先預覽、按了才保存；定稿取代或接在後面；生詞按了才送。
  await layerTab("運用").click();
  const english = card.locator(".muscle-english");
  await english.getByRole("heading", { name: "英文解說練習" }).waitFor();
  assert.equal(await english.getByLabel("我的英文程度").inputValue(), "B1，目標 B2");
  await english.getByLabel("我的英文程度").fill("B1+，目標 B2");
  await page.reload();
  await card.getByRole("heading", { level: 2 }).waitFor();
  await layerTab("運用").click();
  assert.equal(await english.getByLabel("我的英文程度").inputValue(), "B1+，目標 B2", "改過的程度要記住");
  await english.getByText("查看英文解說包內容").click();
  const englishPack = await english.locator(".muscle-pack").textContent();
  assert.match(englishPack, /卡片：上斜方肌（Fake trapezius）/);
  assert.match(englishPack, /我的英文程度：B1\+，目標 B2/);
  assert.match(englishPack, /假起點（第 90 頁）/);
  assert.match(englishPack, /先請我自己用英文說或寫一次/);
  assert.doesNotMatch(englishPack, /【觸康健檢測】/);
  await english.getByLabel("貼回練習成果").fill([
    "```", "===肌肉卡英文解說/v1===", "卡片：上斜方肌", "我的定稿：This muscle may help lift your shoulder.",
    "修改紀錄：", "- It lift shoulder → It may help lift your shoulder → 加上 may", "- 壞掉的一行",
    "角色扮演：", "- Why is it tight?／You sit long.／It often gets tight when you sit for a long time.",
    "生詞：", "- lift your shoulder｜抬起肩膀｜It may help lift your shoulder.", "- trapezius｜斜方肌｜The trapezius ...", "===練習結束===", "```",
  ].join("\n"));
  await english.getByRole("button", { name: "核對貼回內容" }).click();
  await english.getByText("修改紀錄這一行不是「原本 → 修改後 → 原因」三段，沒有收進來：壞掉的一行").waitFor();
  assert.equal(await card.locator(".muscle-user-fields").getByText("This muscle may help lift your shoulder.").count(), 0, "預覽不會寫進欄位");
  await english.getByRole("button", { name: "保存這次練習" }).click();
  await english.getByText("這次練習已保存。").waitFor();
  const practice = english.locator(".muscle-english-history > details").first();
  await practice.locator(":scope > summary").click();
  await practice.getByRole("button", { name: "存成我的英文解說句" }).click();
  await practice.getByRole("button", { name: "接在後面" }).click();
  await english.getByText("定稿已接在你的英文解說句後面。").waitFor();
  const script = await card.locator('[role=tabpanel][id$="-use"] .muscle-user-fields .muscle-user-value').first().textContent();
  assert.equal(script, "This muscle lifts your shoulder.\n\nThis muscle may help lift your shoulder.");
  const vocabList = english.locator(".muscle-english-vocab");
  assert.equal(await vocabList.getByRole("checkbox").nth(1).isDisabled(), true, "單一個字不能送");
  await vocabList.getByText("單一個字，語境修習室只收片語或句子").waitFor();
  await vocabList.getByRole("checkbox").first().check();
  assert.equal(contextReceived.length, 0);
  await vocabList.getByRole("button", { name: "送進語境修習室" }).click();
  await vocabList.getByText("會送到：Muscle Education｜肌肉解說與顧客衛教").waitFor();
  assert.equal(await vocabList.getByLabel("單元").inputValue(), "u1");
  assert.equal(contextReceived.length, 0, "看到目標之後還要再按確認");
  await vocabList.getByRole("button", { name: "確認送出 1 個" }).click();
  await vocabList.getByText("已送進語境修習室。").waitFor();
  await vocabList.getByText("已送進語境修習室", { exact: true }).waitFor();
  assert.equal(contextReceived.length, 1);
  assert.deepEqual(contextReceived[0].expressions.map((e) => e.text), ["lift your shoulder"]);
  assert.equal(contextReceived[0].target.unitMode, "existing");
  await noOverflow("english practice");
  await page.screenshot({ path: `${output}/english-practice.png`, fullPage: true });
  await layerTab("認識").click();

  // 手動連結：雙方的局部視窗都看得到，點擊跳轉，跨部位時路徑跟著切換。
  await card.locator(".muscle-add-link summary").click();
  await card.getByLabel("連結類型").selectOption("synergist");
  await card.getByLabel("連到哪一張卡").selectOption("levator-scapulae");
  await card.getByLabel("說明").fill("一起上提肩胛");
  await card.getByRole("button", { name: "存進道藏" }).click();
  await card.getByText("連結已存進道藏。").waitFor();
  const local = card.locator(".muscle-local-window");
  await local.getByRole("link", { name: "肩胛提肌" }).click();
  await card.getByRole("heading", { level: 2, name: "肩胛提肌" }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("path"), "neck");
  await local.getByText("一起上提肩胛").waitFor();

  // 股四頭肌：群組卡（整組與每條肌肉可展開），局部視窗看得到拮抗、群組、問題、型態。
  await openMuscle("大腿", "股四頭肌");
  await card.locator(".muscle-intro").getByText("假群組卡說明").waitFor();
  assert.equal(await card.locator(".muscle-overview").evaluate((d) => d.open), false, "整組預設收合，切換列留在卡片上方");
  await card.locator(".muscle-overview summary").click();
  await card.locator(".muscle-overview").getByText("假共通點").waitFor();
  await card.locator(".muscle-member-block summary", { hasText: "假子肌一 Fakeus" }).first().click();
  await card.locator(".muscle-member-block[open] li", { hasText: "子肌一" }).first().waitFor();
  // 群組卡：每條肌肉的區塊各自有速覽框；標注收進「補充與提醒」。
  await card.locator(".muscle-member-block[open] .md-facts").getByText("子肌一").waitFor();
  await card.locator(".muscle-supplements summary", { hasText: "補充與提醒（1）" }).click();
  await card.locator(".muscle-supplements .muscle-annotations").getByText("標注：假標注").waitFor();
  const group = (name) => local.locator(".muscle-link-group").filter({ hasText: name });
  await group("拮抗").getByRole("link", { name: "膕旁肌" }).waitFor();
  await group("同一個群組").getByRole("link", { name: "抗重力肌" }).waitFor();
  await group("同一個問題").getByRole("link", { name: "髂脛束" }).waitFor();
  await group("同一個問題").getByRole("link", { name: "髕骨軌跡" }).waitFor();
  await group("同一個姿勢型態").getByRole("link", { name: "膝反張步態" }).waitFor();
  await group("拮抗").getByRole("link", { name: "膕旁肌" }).click();
  await card.getByRole("heading", { level: 2, name: "膕旁肌" }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("path"), "thigh");

  // 型態卡：教材內容、圖片，自動列出偏緊四張、偏弱三張。
  await page.goto(`${base}/practice/learning?learningItem=massage&tab=path&pattern=upper-crossed-syndrome`);
  await page.getByRole("heading", { level: 2, name: "上交叉症候群" }).waitFor();
  await page.getByText("假型態說明").waitFor();
  await page.getByText("假型態圖・第 448 頁").waitFor();
  const members = page.locator(".muscle-card .muscle-layer").last();
  assert.equal(await members.locator(".muscle-link-group").filter({ hasText: "偏緊" }).first().locator("li").count(), 4);
  assert.equal(await members.locator(".muscle-link-group").filter({ hasText: "偏弱" }).first().locator("li").count(), 3);

  // 觸康健路徑與部位路徑是同一張卡；經絡預填，十四肌的觸康健欄位由本人填。
  await page.goto(`${base}/practice/learning?learningItem=massage&tab=path`);
  await openMuscle("觸康健十四肌", "三角肌（前束）");
  assert.equal(new URL(page.url()).searchParams.get("path"), "touch-for-health");
  assert.equal(await status("觸康健檢測").textContent(), "未建");
  await testTab("觸康健檢測").click();
  await card.getByRole("tabpanel").filter({ visible: true }).getByText("膽經").waitFor();
  await card.getByRole("button", { name: "填寫神經淋巴點" }).click();
  await field("神經淋巴點").fill("我寫的神經淋巴點");
  await card.getByRole("button", { name: "保存神經淋巴點" }).click();
  await card.locator(".muscle-user-fields").getByText("我寫的神經淋巴點").waitFor();
  await status("觸康健檢測").filter({ hasText: "已建" }).waitFor();
  await openMuscle("肩", "三角肌");
  await testTab("觸康健檢測").click();
  await card.locator(".muscle-user-fields").getByText("我寫的神經淋巴點").waitFor();

  // 按摩主題：主題頁面看得到教材內容與圖片。
  await page.goto(`${base}/practice/learning?learningItem=massage&tab=path&topic=massage-evidence`);
  await page.locator(".muscle-topic-textbook").getByText("假主題內容").waitFor();
  await page.locator(".muscle-topic-textbook").getByText("假主題圖・第 553 頁").waitFor();

  // 自己新增型態卡。
  await page.goto(`${base}/practice/learning?learningItem=massage&tab=path&path=head`);
  await page.getByLabel("新的型態名稱").fill("圓肩");
  await page.getByRole("button", { name: "新增型態卡" }).click();
  await page.locator(".muscle-patterns").getByRole("link", { name: "圓肩" }).waitFor();
  await noOverflow("path list");

  // 道藏肌肉知識網絡：全部卡片、型態卡、節點與連結。
  await page.goto(`${base}/dao/muscles`);
  await page.getByRole("heading", { level: 1, name: "肌肉知識網絡" }).waitFor();
  await page.getByRole("heading", { level: 2, name: "群組與問題" }).waitFor();
  await page.getByRole("button", { name: "問題・髂脛束" }).first().click();
  await page.getByText("問題「髂脛束」：假分支說明").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("focus"), "problem:itb");
  assert.equal(await page.locator(".muscle-network-links li").count(), 2);
  await noOverflow("dao network");
  await page.getByLabel("只看和這張卡直接相連的").selectOption("muscle:levator-scapulae");
  await page.locator(".muscle-network-links").filter({ hasText: "協同" }).getByText("一起上提肩胛").waitFor();
  await page.locator(".muscle-network-links").filter({ hasText: "協同" }).getByRole("link", { name: "上斜方肌" }).click();
  await page.locator(".muscle-card").getByRole("heading", { level: 2, name: "上斜方肌" }).waitFor();
  await page.screenshot({ path: `${output}/muscle-card.png`, fullPage: true });

  // 紅線：沒有進度條、百分比或完成率。
  for (const url of [`${base}/practice/learning?learningItem=massage&tab=path&path=thigh&muscle=quadriceps`, `${base}/dao/muscles`]) {
    await page.goto(url);
    await page.locator(".muscle-learning, .muscle-network").first().waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.locator("progress, [role=progressbar]").count(), 0);
    assert.doesNotMatch(await page.locator("main, body").first().innerText(), /\d+\s*%|完成率/);
  }
  assert(muscleRows.size > seededRows);
  assert.deepEqual(pageErrors, []);
  console.log("muscle-cards UI tests passed");
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => null);
  console.error("URL:", page.url());
  console.error((await page.locator("body").innerText().catch(() => "")).slice(0, 3000));
  console.error("page errors:", pageErrors);
  throw error;
} finally {
  await browser.close();
  server.stop();
}
