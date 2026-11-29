import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundleReader, readZip, ZipError } from "../lib/dojo/muscleCards/import/zip";
import { buildImportPlan } from "../lib/dojo/muscleCards/import/plan";
import { ImportStopped, inspectDb14, runImport, scopedTasks, type ImportRepository, type JsonRow } from "../lib/dojo/muscleCards/import/runner";
import { CHUNK_SIZE, importJobs } from "../lib/dojo/muscleCards/import/jobs";
import { CONTENT_INDEX_TITLE, type ContentIndex } from "../lib/dojo/muscleCards/content";
import { muscleService } from "../lib/dojo/muscleCards/service";
import { neighbors } from "../lib/dojo/daoLinks/model";
import { LearningError } from "../lib/dojo/learningFoundation/model";
import { makeFakeBundle, makeZip } from "./helpers/fakeMuscleBundle";

const owner = "isolated-owner";
function memoryRepo(opts: { failAfter?: number } = {}) {
  const rows = new Map<string, JsonRow>();
  const used = new Set<string>();
  let writes = 0;
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const guard = () => {
    if (opts.failAfter !== undefined && writes >= opts.failAfter) throw new Error("模擬中斷");
  };
  const repo: ImportRepository = {
    owner,
    list: async (prefix) => [...rows.values()].filter((r) => r.title.startsWith(prefix)).map(clone),
    create: async (title, value, identity) => {
      guard();
      assert(!used.has(identity), `重複建立：${title}`);
      used.add(identity);
      const id = randomUUID();
      rows.set(id, { id, title, value: clone(value) });
      writes++;
    },
    update: async (id, prefix, title, value) => {
      guard();
      assert(rows.get(id)?.title.startsWith(prefix));
      rows.set(id, { id, title, value: clone(value) });
      writes++;
    },
    archive: async (id) => { guard(); rows.delete(id); writes++; },
    createImage: async (title, value, image, identity) => {
      guard();
      assert(image.bytes.length > 0 && image.caption.includes("頁"));
      assert(!used.has(identity), `重複上傳：${title}`);
      used.add(identity);
      const id = randomUUID();
      rows.set(id, { id, title, value: clone(value) });
      writes++;
    },
    exclusive: (fn) => fn(),
  };
  return { rows, repo, writes: () => writes, setFailAfter: (n?: number) => { opts.failAfter = n; } };
}
const titles = (rows: Map<string, JsonRow>) => [...rows.values()].map((r) => r.title);
const noop = { onProgress: () => undefined, shouldStop: () => false };

async function zip() {
  const entries = readZip(makeFakeBundle());
  const bundle = bundleReader(entries);
  assert(bundle.has("manifest/cards.json"), "多包一層資料夾時以 manifest 位置為根");
  assert.match(bundle.text("content/fake.md")!, /假起點/);
  assert.equal(bundle.bytes("images/fake-trap.jpg")!.length, 22);
  assert.throws(() => readZip(makeZip([{ name: "../evil.txt", data: Buffer.from("x") }])), ZipError);
  assert.throws(() => readZip(Buffer.from("not a zip")), ZipError);
  assert.throws(() => bundleReader(readZip(makeZip([{ name: "a.txt", data: Buffer.from("x") }]))), /manifest/);
}

async function plan() {
  const p = buildImportPlan(bundleReader(readZip(makeFakeBundle())), owner);
  assert.deepEqual(p.problems, []);
  assert.equal(p.cards.length, 67);
  assert.equal(p.summary.圖片, 3);
  assert.equal(p.links.length, 2, "協同與同一個測試各一條");
  const trap = p.cards.find((c) => c.key === "upper-trapezius")!.record;
  assert.match(trap.layers.know![0].markdown, /上斜方肌的假起點/);
  assert.equal(trap.layers.use![0].markdown, "- 伸展與強化：假伸展", "（由你寫）那一行不搬");
  assert.equal(p.cards.find((c) => c.key === "peroneals")!.record.nameEn, "Fake peroneals", "素材包代號對到現有代號");
  assert.equal(p.patterns[0].id, "upper-crossed-syndrome");
  assert.deepEqual(p.nodes[1].members, [{ kind: "muscle", id: "upper-trapezius" }, { kind: "topic", id: "massage-evidence" }]);
  assert.match(p.report, /## 逐行抽到的連結/);
  const trial = scopedTasks(p, "trial");
  assert(trial.every((t) => !t.title.includes("levator") || t.recordType === "dao-link"));
  assert.deepEqual(trial.filter((t) => t.recordType === "muscle-content").map((t) => t.title), ["行光肌肉教材-upper-trapezius"]);
  assert(trial.some((t) => t.title === "行光教材圖片-fake-cross"), "試寫包含它所屬型態的圖片");
  assert(!trial.some((t) => t.title === "行光教材圖片-fake-levator"));
  const broken = buildImportPlan(bundleReader(readZip(makeZip([
    { name: "manifest/cards.json", data: Buffer.from(JSON.stringify({ cards: [] })) },
    { name: "manifest/nodes.json", data: Buffer.from(JSON.stringify({ postureTypes: [], nodes: [], sharedNotes: [] })) },
    { name: "manifest/topics.json", data: Buffer.from(JSON.stringify({ topics: [] })) },
    { name: "manifest/images.json", data: Buffer.from(JSON.stringify({ images: [] })) },
  ]))), owner);
  assert(broken.problems.some((x) => /目錄有、manifest 沒有/.test(x)));
}

async function runner() {
  const bundle = bundleReader(readZip(makeFakeBundle()));
  const p = buildImportPlan(bundle, owner);
  const memory = memoryRepo();
  // 你手填的卡、手動連結、同名但不是匯入建立的紀錄：都不能被覆蓋。
  const userCard = { schema: 1, recordType: "muscle-card", owner, key: "upper-trapezius", sections: { use: { fields: { englishScript: "my own sentence" }, revision: 1, updatedAt: "" } }, createdAt: "", updatedAt: "" };
  memory.rows.set("u1", { id: "u1", title: "行光肌肉卡-upper-trapezius", value: userCard });
  memory.rows.set("u2", { id: "u2", title: "行光肌肉卡-plantar-fascia", value: { ...userCard, key: "plantar-fascia" } });
  const manualId = randomUUID();
  memory.rows.set("u3", { id: "u3", title: `行光道藏連結-${manualId}`, value: { schema: 1, recordType: "dao-link", owner, id: manualId, a: { kind: "muscle", id: "deltoid" }, b: { kind: "muscle", id: "masseter" }, type: "synergist", note: "手動", createdAt: "" } });
  memory.rows.set("u4", { id: "u4", title: "行光肌肉教材-masseter", value: { recordType: "something-else", owner } });
  const staleId = randomUUID();
  memory.rows.set("u5", { id: "u5", title: `行光道藏連結-${staleId}`, value: { schema: 1, recordType: "dao-link", owner, id: staleId, a: { kind: "muscle", id: "soleus" }, b: { kind: "muscle", id: "masseter" }, type: "synergist", note: "舊的匯入", createdAt: "", origin: "import" } });

  const check = await inspectDb14(p, memory.repo);
  assert.deepEqual(check.userCards, [{ key: "upper-trapezius", name: "上斜方肌", sections: ["運用"] }]);
  assert.deepEqual(check.orphanUserCards, ["plantar-fascia"]);
  assert.equal(check.manualLinkCount, 1);
  assert.equal(check.staleImportLinks, 1);
  assert.equal(check.overwritesUserContent, false);
  assert.deepEqual(check.kinds.find((k) => k.label === "卡片內容")!.conflicts, ["行光肌肉教材-masseter"]);
  assert.equal(check.kinds.find((k) => k.label === "卡片內容")!.willCreate, 66);
  assert.equal(memory.writes(), 0, "檢查不寫入");

  // 試寫上斜方肌。
  const progress: number[] = [];
  const trial = await runImport(p, (x) => bundle.bytes(x), memory.repo, "trial", { onProgress: (x) => void progress.push(x.done), shouldStop: () => false });
  assert.equal(trial.done, trial.total);
  assert(progress.length > 3, "有進度回報");
  assert(titles(memory.rows).includes("行光肌肉教材-upper-trapezius"));
  assert(!titles(memory.rows).includes("行光肌肉教材-levator-scapulae"));
  assert(titles(memory.rows).includes("行光教材圖片-fake-trap"));
  let index = [...memory.rows.values()].find((r) => r.title === CONTENT_INDEX_TITLE)!.value as ContentIndex;
  assert.deepEqual(Object.keys(index.cards), ["upper-trapezius"]);

  // 中途中斷，再按一次就接續，不重複。
  memory.setFailAfter(memory.writes() + 20);
  await assert.rejects(runImport(p, (x) => bundle.bytes(x), memory.repo, "all", noop), /模擬中斷/);
  memory.setFailAfter(undefined);
  let stops = 0;
  await assert.rejects(runImport(p, (x) => bundle.bytes(x), memory.repo, "all", { onProgress: () => undefined, shouldStop: () => ++stops > 10 }), ImportStopped);
  const all = await runImport(p, (x) => bundle.bytes(x), memory.repo, "all", noop);
  assert.equal(titles(memory.rows).filter((t) => t.startsWith("行光教材圖片-")).length, 3, "三張圖各一筆，已上傳的不重傳");
  const contentTitles = titles(memory.rows).filter((t) => t.startsWith("行光肌肉教材-"));
  assert.equal(new Set(contentTitles).size, contentTitles.length, "沒有重複紀錄");
  assert.deepEqual(all.conflicts, ["行光肌肉教材-masseter：已有同名但不是匯入建立的紀錄，沒有覆蓋"]);
  assert.deepEqual(memory.rows.get("u1")!.value, userCard, "手填的卡沒有被碰");
  assert(memory.rows.has("u2") && memory.rows.has("u3"), "目錄外的卡與手動連結保留");
  assert(!memory.rows.has("u5"), "這次不再產生的匯入連結收起來");
  index = [...memory.rows.values()].find((r) => r.title === CONTENT_INDEX_TITLE)!.value as ContentIndex;
  assert.equal(Object.keys(index.cards).length, 66, "衝突那張沒有寫入");
  assert.equal(index.images.length, 3);
  const before = memory.writes();
  const again = await runImport(p, (x) => bundle.bytes(x), memory.repo, "all", noop);
  assert.equal(again.created + again.updated, 0, "重跑不重複");
  assert.equal(memory.writes(), before);

  // 寫進去的資料畫面讀得到：局部視窗看得到匯入的連結與節點。
  const service = muscleService({ ...memory.repo, imageUrl: async () => "data:," });
  const snap = await service.snapshot();
  const trap = neighbors(snap.links, { kind: "muscle", id: "upper-trapezius" });
  assert(trap.some((n) => n.link.type === "synergist" && n.other.id === "levator-scapulae"));
  assert(trap.some((n) => n.link.type === "same-problem" && n.other.id === "itb"));
  assert.equal((await service.images({ kind: "muscle", id: "upper-trapezius" })).length, 1);
  assert.equal((await service.cardContent("upper-trapezius")).notes.length, 1);

  // 解析報表有問題就不寫。
  await assert.rejects(runImport({ ...p, problems: ["x"] }, () => null, memory.repo, "all", noop), LearningError);
}

async function jobs() {
  const dir = join(await mkdtemp(join(tmpdir(), "muscle-import-")), "job");
  const memory = memoryRepo();
  const make = () => importJobs({ dir, owner, repo: () => memory.repo, wait: async () => undefined });
  const j = make();
  const zipBytes = makeFakeBundle();
  assert.equal(await j.status(), null);
  await assert.rejects(j.start({ fileName: "x.txt", size: 10 }), LearningError);
  const job = await j.start({ fileName: "lumen-dojo-muscle-content.zip", size: zipBytes.length });
  assert.equal(job.chunks, Math.ceil(zipBytes.length / CHUNK_SIZE));
  await assert.rejects(j.putChunk(job.id, 0, zipBytes.subarray(0, 10)), /不完整/);
  await assert.rejects(j.finish(job.id), /還沒有上傳完整/);
  for (let i = 0; i < job.chunks; i++) {
    const piece = zipBytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    await j.putChunk(job.id, i, piece);
    await j.putChunk(job.id, i, piece); // 重送同一段不會重複
  }
  await j.finish(job.id);
  await j.idle();
  let state = (await j.status())!;
  assert.equal(state.phase, "ready");
  assert.equal(state.summary!.卡片, 67);
  assert.match((await j.report())!, /逐行抽到的連結/);
  assert.equal(memory.writes(), 0, "上傳與檢查都不寫入");
  await assert.rejects(j.write("all"), /先試寫上斜方肌/);
  await j.write("trial");
  await j.idle();
  state = (await j.status())!;
  assert.equal(state.phase, "ready");
  assert.equal(state.trialDone, true);
  // 伺服器重新啟動：寫入中的工作變成「中斷」，重按就接續。
  await j.write("all");
  const restarted = make();
  const interrupted = await restarted.status();
  assert(interrupted && ["interrupted", "writing"].includes(interrupted.phase));
  await j.idle();
  state = (await j.status())!;
  assert.equal(state.phase, "done");
  assert.equal(state.cleaned, true);
  assert.deepEqual((await readdir(dir)).sort(), ["job.json"], "素材包與報表已刪除");
  assert.equal(await j.report(), null);
  await j.cancel();
  assert.equal(existsSync(dir), false);
  await rm(join(dir, ".."), { recursive: true, force: true });
}

async function main() {
  await zip();
  await plan();
  await runner();
  await jobs();
  console.log("muscle-import tests passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
