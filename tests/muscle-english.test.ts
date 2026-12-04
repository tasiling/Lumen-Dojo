import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { parseMarkdown, splitKnow, splitLabel, hasPalpation, type MdItem } from "../lib/dojo/muscleCards/markdownTree";
import { buildEnglishPackage, cardVocab, isSingleWord, parseEnglishReturn, DEFAULT_LEVEL, type EnglishPracticeRecord } from "../lib/dojo/muscleCards/english";
import { MUSCLE_EDUCATION_TITLE, resolveTarget, type ContextDeps } from "../lib/dojo/muscleCards/contextRoom";
import { muscleService, type JsonRow } from "../lib/dojo/muscleCards/service";
import { LearningError } from "../lib/dojo/learningFoundation/model";

const item = (text: string, children: MdItem[] = []): MdItem => ({ text, children });

function labels() {
  assert.deepEqual(splitLabel(item("口內觸診：假的內容")), { label: "口內觸診", body: "假的內容" }, "不再只認固定標籤");
  assert.deepEqual(splitLabel(item("Palpation: fake")), { label: "Palpation", body: "fake" }, "半形冒號也算");
  assert.equal(splitLabel(item("這是一個超過十二個字的很長很長的標籤喔：內容")), null);
  assert.equal(splitLabel(item("有句號。不算：內容")), null);
  assert.equal(splitLabel(item("有逗號，不算：內容")), null);
  assert.equal(splitLabel(item("https://example.com/x")), null);
  assert.deepEqual(splitLabel(item("補充", [item("子項")])), { label: "補充", body: "" }, "沒有冒號、底下有子項目的短項目整項是標籤");
  assert.equal(splitLabel(item("補充")), null);
  assert.deepEqual(splitLabel(item("施力位置與方向（前束）：往下")), { label: "施力位置與方向（前束）", body: "往下" });

  const md = ["假的說明段落", "", "- 主要動作：假動作", "- 起點：假起點", "  - 子項：不搬", "- 怎麼摸到：假摸法", "- 解剖變異：假變異", "- 補充", "  - 假補充", "- 神經支配：假神經", "- 止點：假止點", "- 口內觸診：假口內"].join("\n");
  const split = splitKnow(md);
  assert.deepEqual(split.facts.map((f) => splitLabel(f)!.label), ["起點", "止點", "主要動作", "神經支配"], "速覽框依固定順序");
  assert.deepEqual(split.facts[0].children.map((c) => c.text), ["子項：不搬"], "第二層跟著原項目");
  assert.deepEqual(split.supplements.map((f) => splitLabel(f)!.label), ["解剖變異", "補充"]);
  assert.equal(split.rest[0].type, "para");
  const rest = split.rest[1];
  assert(rest.type === "list" && rest.items.map((i) => splitLabel(i)?.label).join(",") === "怎麼摸到,口內觸診");
  assert(hasPalpation(split.rest));
  // 文字一個字都不改：所有項目的文字合起來和原本相同。
  const all = (items: MdItem[]): string[] => items.flatMap((i) => [i.text, ...all(i.children)]);
  const before = parseMarkdown(md).flatMap((b) => b.type === "list" ? all(b.items) : []).sort();
  const after = [...split.facts, ...split.supplements, ...split.rest.flatMap((b) => b.type === "list" ? b.items : [])];
  assert.deepEqual(all(after).sort(), before);
}

function english() {
  const content = [{ section: "know" as const, lines: ["- 起點：假起點"] }, { section: "use" as const, lines: ["對客人的英文解說句：My draft."] }];
  const pack = buildEnglishPackage({ nameZh: "假肌", nameEn: "Fake muscle", level: "", content })!;
  for (const expected of [/卡片：假肌（Fake muscle）/, /我的英文程度：B1，目標 B2/, /在澳洲做按摩/, /專業說法」和「客人聽得懂的說法/, /先請我自己用英文說或寫一次/,
    /逐句修改/, /給我範例」時才可以給範例，而且要標明是 AI 範例/, /扮演客人，問兩到三個問題/, /只能使用下面卡片裡的事實/, /may、often/, /不做診斷，也不保證療效/,
    /【認識】\n- 起點：假起點/, /===肌肉卡英文解說\/v1===/, /===練習結束===/]) assert.match(pack, expected);
  assert.doesNotMatch(pack, /【徒手肌力測試】/, "只放有內容的層");
  assert.match(buildEnglishPackage({ nameZh: "假肌", nameEn: "", level: "A2", content })!, /我的英文程度：A2/);
  assert.equal(buildEnglishPackage({ nameZh: "假肌", nameEn: "", level: DEFAULT_LEVEL, content: [] }), null);

  const good = [
    "```", "===肌肉卡英文解說/v1===", "卡片：假肌", "我的定稿：This muscle may help lift your shoulder.", "It often gets tight.",
    "修改紀錄：", "- This muscle lift shoulder → This muscle may help lift your shoulder → 加上 may 與所有格",
    "- 這行格式不對", "角色扮演：", "1. Why is it so tight here?／Because you sit long.／It often gets tight when you sit for a long time.",
    "生詞：", "- lift your shoulder｜抬起肩膀｜This muscle may help lift your shoulder.", "- trapezius｜斜方肌｜The trapezius ...",
    "- lift your shoulder｜重複｜x", "- 壞掉的生詞", "===練習結束===", "```",
  ].join("\n");
  const p = parseEnglishReturn(good, "假肌");
  assert.equal(p.fatal, false);
  assert.equal(p.final, "This muscle may help lift your shoulder.\nIt often gets tight.");
  assert.deepEqual(p.revisions, [{ original: "This muscle lift shoulder", revised: "This muscle may help lift your shoulder", reason: "加上 may 與所有格" }]);
  assert.equal(p.roleplay[0].question, "Why is it so tight here?");
  assert.deepEqual(p.vocab.map((v) => v.english), ["lift your shoulder", "trapezius"], "重複的只收一次");
  assert.equal(p.problems.length, 2, "看不懂的行列出原因，不猜");
  assert.match(p.problems.join(), /這行格式不對/);
  assert.equal(parseEnglishReturn(good, "別的肌").fatal, true, "卡片不符不收");
  assert.equal(parseEnglishReturn("隨便一段", "假肌").fatal, true);
  assert.equal(parseEnglishReturn("===肌肉卡英文解說/v1===\n卡片：假肌\n生詞：\n===練習結束===", "假肌").fatal, true, "沒有定稿不收");
  assert.equal(isSingleWord("trapezius"), true);
  assert.equal(isSingleWord("lift your shoulder"), false);
}

function memoryRepo(contextRoom?: ContextDeps) {
  const rows = new Map<string, JsonRow>();
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  return {
    rows,
    repo: {
      owner: "isolated-owner",
      list: async (prefix: string) => [...rows.values()].filter((r) => r.title.startsWith(prefix)).map(clone),
      create: async (title: string, value: unknown) => { const id = randomUUID(); rows.set(id, { id, title, value: clone(value) }); },
      update: async (id: string, prefix: string, title: string, value: unknown) => { assert(rows.get(id)?.title.startsWith(prefix)); rows.set(id, { id, title, value: clone(value) }); },
      archive: async (id: string) => { rows.delete(id); },
      exclusive: <T>(fn: () => Promise<T>) => fn(),
      contextRoom,
    },
  };
}

/** 假的語境修習室：記下收到的派送，可以設定下一次失敗或斷線。 */
function fakeContextRoom(materials: unknown[]) {
  const received: { dispatchId: string; expressions: { text: string }[]; target: { unitId: string; projectId: string; unitMode: string; projectMode: string }; source: { type: string } }[] = [];
  let next: "ok" | "fail" | "throw" = "ok";
  const deps: ContextDeps = {
    base: "https://context.example", secret: "fake-secret",
    fetch: (async (url: URL | string, init?: RequestInit) => {
      if (!init?.method) return new Response(JSON.stringify({ materials, capabilities: { acceptedContractVersions: ["context-room-source-handoff/v2"], supportsExistingUnit: true } }), { status: 200 });
      const mode = next;
      next = "ok";
      if (mode === "throw") throw new Error("socket hang up");
      const body = JSON.parse(String(init.body));
      received.push(body);
      if (mode === "fail") return new Response(JSON.stringify({ code: "BAD", error: "假錯誤" }), { status: 500 });
      return new Response(JSON.stringify({ projectId: body.target.projectId, unitId: body.target.unitId, sourceItemId: "s", sourceItemUnitId: "su" }), { status: 200 });
    }) as typeof fetch,
  };
  return { deps, received, failNext: (m: "fail" | "throw") => { next = m; } };
}
const project = (units: { id: string; label: string; status?: string }[]) => [{ id: "p1", title: "Muscle Education | 肌肉解說與顧客衛教", type: "custom", units: units.map((u) => ({ status: "active", ...u })) }];

async function contextRoom() {
  const target = await resolveTarget(fakeContextRoom(project([{ id: "u1", label: "Shoulder" }, { id: "u2", label: "上斜方肌 Upper trapezius" }])).deps, { nameZh: "上斜方肌", nameEn: "Upper trapezius" });
  assert.equal(target.projectId, "p1");
  assert.equal(target.suggestedUnitId, "u2", "建議名稱相符的單元");
  assert.equal(target.fixedUnit, false);
  const unit = await resolveTarget(fakeContextRoom([{ id: "p9", title: "Other", type: "custom", units: [{ id: "u9", label: MUSCLE_EDUCATION_TITLE, status: "active" }] }]).deps, { nameZh: "x", nameEn: "" });
  assert.equal(unit.fixedUnit, true, "名稱就是 Muscle Education 的單元也算");
  await assert.rejects(resolveTarget(fakeContextRoom([{ id: "p2", title: "Something else", type: "custom", units: [] }]).deps, { nameZh: "x", nameEn: "" }), /找不到「Muscle Education｜肌肉解說與顧客衛教」。沒有新建/);
  await assert.rejects(resolveTarget(fakeContextRoom(project([{ id: "u1", label: "old", status: "archived" }])).deps, { nameZh: "x", nameEn: "" }), /還沒有可以放的單元/);

  // 保存練習、送生詞：只送選的、單一字不收、斷線可安全重試、送過的不重送。
  const room = fakeContextRoom(project([{ id: "u2", label: "上斜方肌" }]));
  const memory = memoryRepo(room.deps);
  const service = muscleService(memory.repo);
  const raw = ["===肌肉卡英文解說/v1===", "卡片：上斜方肌", "我的定稿：It may lift your shoulder.", "修改紀錄：", "角色扮演：",
    "生詞：", "- lift your shoulder｜抬起肩膀｜It may lift your shoulder.", "- feel tight｜覺得緊｜It may feel tight.", "- trapezius｜斜方肌｜x", "===練習結束==="].join("\n");
  const request = randomUUID();
  await assert.rejects(service.saveEnglish("upper-trapezius", request, { raw: raw.replace("卡片：上斜方肌", "卡片：別的"), practicedOn: "2026-12-04" }), LearningError);
  const saved = await service.saveEnglish("upper-trapezius", request, { raw, level: "", practicedOn: "2026-12-04" });
  assert.equal(saved.level, DEFAULT_LEVEL);
  assert.equal((await service.saveEnglish("upper-trapezius", request, { raw, practicedOn: "2026-12-04" })).id, saved.id, "重送不重複");
  const title = [...memory.rows.values()][0].title;
  assert.match(title, /^行光肌肉英文練習-upper-trapezius-\d{14}-[0-9a-f]{8}$/);
  const second = await service.saveEnglish("upper-trapezius", randomUUID(), { raw, practicedOn: "2026-12-05" });
  assert.deepEqual((await service.listEnglish("upper-trapezius")).map((r) => r.id), [second.id, saved.id], "逐筆保存，新的在前");
  assert.equal(room.received.length, 0, "保存練習不會送出任何東西");

  await assert.rejects(service.sendVocab("upper-trapezius", saved.id, "u2", ["trapezius"]), /單一個字/);
  await assert.rejects(service.sendVocab("upper-trapezius", saved.id, "u-not-there", ["feel tight"]), /不在 Muscle Education 底下/);
  room.failNext("throw");
  let after = await service.sendVocab("upper-trapezius", saved.id, "u2", ["feel tight", "lift your shoulder"]);
  assert.equal(after.contextRoom[0].status, "unknown");
  const firstId = after.contextRoom[0].dispatchId;
  after = await service.sendVocab("upper-trapezius", saved.id, "u2", ["lift your shoulder", "feel tight"]);
  assert.equal(after.contextRoom.length, 1);
  assert.equal(after.contextRoom[0].dispatchId, firstId, "重試沿用同一個 dispatchId");
  assert.equal(after.contextRoom[0].status, "synced");
  const sent = room.received[0];
  assert.equal(sent.target.projectMode, "existing");
  assert.equal(sent.target.unitMode, "existing", "不新建專案或單元");
  assert.equal(sent.source.type, "muscle_english_practice");
  assert.deepEqual(sent.expressions.map((e) => e.text).sort(), ["feel tight", "lift your shoulder"]);
  await service.sendVocab("upper-trapezius", saved.id, "u2", ["feel tight", "lift your shoulder"]);
  assert.equal(room.received.length, 1, "送過的不重送");
  room.failNext("fail");
  after = await service.sendVocab("upper-trapezius", second.id, "u2", ["feel tight"]);
  assert.equal(after.contextRoom[0].status, "failed");
  assert.match(after.contextRoom[0].error, /假錯誤/);
  const vocab = cardVocab(await service.listEnglish("upper-trapezius"));
  assert.deepEqual(vocab.map((v) => [v.english, v.sent]), [["lift your shoulder", true], ["feel tight", true], ["trapezius", false]]);
  const noRoom = muscleService(memoryRepo().repo);
  await assert.rejects(noRoom.englishTarget("upper-trapezius"), /尚未完成正式站設定/);
}

async function main() {
  labels();
  english();
  await contextRoom();
  console.log("muscle-english tests passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
export type { EnglishPracticeRecord };
