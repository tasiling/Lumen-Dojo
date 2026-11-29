// 肌肉教材匯入頁的畫面測試：假素材包＋記憶體 DB14＋真正的匯入工作管理，不呼叫 Notion。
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
const { importJobs } = load("lib/dojo/muscleCards/import/jobs.ts");
const { muscleService } = load("lib/dojo/muscleCards/service.ts");
const { foundationService } = load("lib/dojo/learningFoundation/service.ts");
const { LEARNING_TRACKS, defaultLearningTrack } = load("lib/dojo/learning.ts");
const { makeFakeBundle } = load("tests/helpers/fakeMuscleBundle.ts");
const { mkdtemp, readdir, writeFile } = await import("node:fs/promises");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const clone = (v) => JSON.parse(JSON.stringify(v));

// 假的 DB14（記憶體）＋假素材包：測試不碰 Notion、不用教材內容。
const rows = new Map();
let writes = 0;
let hold = null; // 測試用的閘門：讓寫入停在半途，好按「暫停」

const repo = {
  owner: "isolated-ui",
  list: async (prefix) => [...rows.values()].filter((r) => r.title.startsWith(prefix)).map(clone),
  create: async (title, value) => { if (hold) await hold; const id = randomUUID(); rows.set(id, { id, title, value: clone(value) }); writes++; },
  update: async (id, prefix, title, value) => { rows.set(id, { id, title, value: clone(value) }); writes++; },
  archive: async (id) => { rows.delete(id); writes++; },
  createImage: async (title, value) => { const id = randomUUID(); rows.set(id, { id, title, value: clone(value) }); writes++; },
  exclusive: async (fn) => fn(),
};
const dir = join(await mkdtemp(join(tmpdir(), "muscle-import-ui-")), "job");
const jobs = importJobs({ dir, owner: "isolated-ui", repo: () => repo, wait: async () => undefined });
const muscles = muscleService({ ...repo, imageUrl: async () => "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==" });
const foundationRows = new Map();
const foundation = foundationService({
  owner: "isolated-ui", list: async () => [...foundationRows.values()].map(clone),
  create: async (title, entity) => { foundationRows.set(entity.id, { id: entity.id, title, value: clone(entity) }); },
  update: async (id, title, entity) => { foundationRows.set(id, { id, title, value: clone(entity) }); },
  exclusive: async (fn) => fn(), legacyVision: async () => null,
});
await foundation.installCurriculum();
const zipPath = join(dir, "..", "lumen-dojo-muscle-content.zip");
await writeFile(zipPath, makeFakeBundle());

const server = await isolatedServer(3037, "muscle-import-isolated-test");
const base = server.base;
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}), args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
await context.addCookies([{ name: "dsc_access_key", value: "muscle-import-isolated-test", url: base }]);
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("dialog", (d) => d.accept());
const chunkSizes = [];
await page.route("**/api/**", async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method();
  let data;
  try {
    if (url.pathname === "/api/dojo/reading/discussions") return void await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    if (url.pathname === "/api/dojo/muscles/import") {
      if (method === "GET") data = { job: await jobs.status(), chunkSize: 4 * 1024 * 1024, ...(url.searchParams.get("report") === "1" ? { report: await jobs.report() } : {}) };
      else if (method === "PUT") {
        const bytes = request.postDataBuffer();
        chunkSizes.push(bytes.length);
        data = { job: await jobs.putChunk(url.searchParams.get("jobId"), url.searchParams.get("index"), bytes) };
      } else {
        const body = request.postDataJSON();
        if (body.action === "start") data = { job: await jobs.start(body) };
        else if (body.action === "finish") data = { job: await jobs.finish(body.jobId) };
        else if (body.action === "write") data = { job: await jobs.write(body.scope) };
        else if (body.action === "stop") { await jobs.stop(); data = { ok: true }; }
        else if (body.action === "cancel") { await jobs.cancel(); data = { ok: true }; }
        else data = { job: await jobs.recheck() };
      }
    } else if (url.pathname === "/api/dojo/learning/foundation") data = await foundation.snapshot();
    else if (url.pathname === "/api/dojo/learning") data = { tracks: Object.keys(LEARNING_TRACKS).map(defaultLearningTrack) };
    else if (url.pathname === "/api/dojo/learning/records") data = { records: [], cursor: null };
    else if (url.pathname === "/api/dojo/muscles") data = await muscles.snapshot();
    else if (url.pathname === "/api/dojo/muscles/content") data = await muscles.cardContent(url.searchParams.get("card"));
    else if (url.pathname === "/api/dojo/muscles/images") data = { images: await muscles.images({ kind: url.searchParams.get("kind"), id: url.searchParams.get("id") }) };
    else if (url.pathname === "/api/dojo/muscles/answers") data = { answers: [] };
    else data = { entries: [], claims: [], practices: [], sources: [], seeds: [], daily: [], items: [], activities: [], recent: [], inbox: null, questions: [] };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  } catch (error) {
    await route.fulfill({ status: error.status ?? 500, contentType: "application/json", body: JSON.stringify({ error: error.message }) });
  }
});
const status = page.locator("#import-status").locator("..");
try {
  await page.goto(`${base}/practice/muscle-import`);
  await page.getByRole("heading", { level: 1, name: "肌肉教材匯入" }).waitFor();
  await page.getByLabel("素材包 zip 檔").setInputFiles(zipPath);
  await page.getByRole("button", { name: "上傳並檢查" }).click();
  // 上傳後先不寫入：只顯示解析報表與 DB14 現況。
  await status.getByText("可以寫入").waitFor({ timeout: 60000 });
  assert.equal(writes, 0, "上傳與檢查都不寫入");
  assert(chunkSizes.every((n) => n <= 4 * 1024 * 1024));
  await status.getByText("卡片 67").waitFor();
  await status.getByText("解析沒有問題。").waitFor();
  await status.getByText("不會覆蓋你手填的內容。").waitFor();
  await status.getByRole("row", { name: /卡片內容/ }).waitFor();
  await status.getByText("完整報表（逐行連結、每張卡的層、對不到卡的名稱）").click();
  await status.getByText("逐行抽到的連結").waitFor();
  assert.equal(await status.getByRole("button", { name: "寫入全部" }).isDisabled(), true, "要先試寫");
  await page.screenshot({ path: "/tmp/muscle-import-ui-ready.png", fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "no horizontal overflow (ready)");
  // 試寫上斜方肌，再打開卡片看。
  await status.getByRole("button", { name: "試寫上斜方肌" }).click();
  await status.getByText("試寫完成。").waitFor({ timeout: 60000 });
  await status.getByText(/試寫上斜方肌：已處理 (\d+) \/ \1 筆/).waitFor();
  assert(rows.size > 0 && [...rows.values()].some((r) => r.title === "行光肌肉教材-upper-trapezius"));
  assert(![...rows.values()].some((r) => r.title === "行光肌肉教材-levator-scapulae"));
  await status.getByRole("link", { name: "打開上斜方肌卡片" }).dispatchEvent("click");
  await page.locator(".muscle-textbook").getByText("上斜方肌的假起點").waitFor();
  await page.getByText("假位置圖・第 1 頁").waitFor();
  await page.goto(`${base}/practice/muscle-import`);
  // 寫入全部：中途暫停，再按就接續。
  let release;
  hold = new Promise((r) => { release = r; });
  await status.getByRole("button", { name: "寫入全部" }).click();
  await status.getByText(/寫入全部：已處理 \d+ \/ \d+ 筆/).waitFor();
  await status.getByRole("button", { name: "暫停" }).dispatchEvent("click");
  await new Promise((r) => setTimeout(r, 300));
  hold = null;
  release();
  await status.getByText("已暫停").waitFor({ timeout: 60000 });
  await status.getByRole("button", { name: "繼續寫入全部" }).click();
  await status.getByText("全部寫入完成").waitFor({ timeout: 120000 });
  await status.getByText("素材包與報表已從伺服器刪除。").waitFor();
  assert.deepEqual(await readdir(dir), ["job.json"], "暫存的素材包與報表已刪除");
  const contents = [...rows.values()].filter((r) => r.title.startsWith("行光肌肉教材-")).map((r) => r.title);
  assert.equal(contents.length, 67);
  assert.equal(new Set(contents).size, 67, "沒有重複");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "no horizontal overflow");
  assert.equal(await page.locator("progress, [role=progressbar]").count(), 0);
  assert.deepEqual(pageErrors, []);
  console.log("muscle-import UI tests passed");
} catch (error) {
  await page.screenshot({ path: "/tmp/muscle-import-ui-failure.png", fullPage: true }).catch(() => null);
  console.error("URL:", page.url());
  console.error((await page.locator("body").innerText().catch(() => "")).slice(0, 2500));
  console.error("page errors:", pageErrors);
  throw error;
} finally {
  await browser.close();
  server.stop();
}
