import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanGlanceTags, glanceHash, glanceSpentThisMonth, glanceTagCounts, needsGlance, normalizeGlance, pickDailyCapture, verbatimQuotes,
} from "../lib/dojo/forageGlance.ts";

const original = "我只能說，生在這個有 AI 的時代，真的是所有搞顯化的小朋友最大的福音。\n\n看見並命名怪物，是擊敗怪物的第一步。\n\n你直接把你想要的場景、想要的東西，扔給 AI，它幫你生成一張圖。";

test("重點句只留逐字出現在原文裡的；改寫、太短、重複的都不採用", () => {
  assert.deepEqual(verbatimQuotes(original, [
    "「看見並命名怪物，是擊敗怪物的第一步。」",       // 引號會去掉
    "看見並命名內在的怪物，是打敗它的第一步。",         // 改寫
    "是擊敗怪物的第一步",                               // 已被第一句包含
    "福音",                                             // 太短
    "你直接把你想要的場景、想要的東西，\n扔給 AI",      // 只差空白
    42,
  ]), ["看見並命名怪物，是擊敗怪物的第一步。", "你直接把你想要的場景、想要的東西，\n扔給 AI"]);
  assert.deepEqual(verbatimQuotes(original, "不是陣列"), []);
});

test("主題標籤去掉井號與標點、不重複、最多四個", () => {
  assert.deepEqual(cleanGlanceTags(["#顯化", "顯化", " 限制性 信念 ", "這個標籤實在是太長了不能用", "視覺化", "AI協作", "第五個"]), ["顯化", "限制性信念", "視覺化", "AI協作"]);
});

test("原文沒變就不重做；原文變了或從沒做過才需要", () => {
  const done = normalizeGlance({ quotes: [], tags: ["顯化"], state: "done", at: new Date().toISOString(), model: "m", hash: glanceHash(original), costUsd: 0.001 });
  assert.equal(needsGlance(original, undefined), true);
  assert.equal(needsGlance(original, done), false);
  assert.equal(needsGlance(original + "多了一段新的內容。", done), true);
  assert.equal(needsGlance("太短的一句話", undefined), false);
  assert.equal(needsGlance(original, { ...done, state: "failed" }), false);
  assert.equal(needsGlance(original, { ...done, state: "failed", at: "2020-01-01T00:00:00.000Z" }), true);
  assert.equal(normalizeGlance({ state: "weird" }), undefined);
});

test("本月花費與已有標籤的統計", () => {
  const g = (at, costUsd, tags) => ({ quotes: [], tags, tagsBy: "ai", state: "done", at, model: "", hash: "", costUsd });
  const all = [g("2026-12-02T00:00:00Z", 0.002, ["顯化", "AI"]), g("2026-11-30T00:00:00Z", 0.5, ["顯化"]), undefined];
  assert.equal(glanceSpentThisMonth(all, new Date("2026-12-05T00:00:00Z")), 0.002);
  assert.deepEqual(glanceTagCounts(all), [["顯化", 2], ["AI", 1]]);
});

test("每天一則：同一天固定同一則，只挑收下超過兩週且還沒採用的，可以略過", () => {
  const c = (id, status, capturedAt, quotes = []) => ({ id, status, capturedAt, glance: quotes.length ? { quotes } : undefined });
  const list = [c("a", "pending", "2026-11-01T00:00:00Z", ["q"]), c("b", "faded", "2026-10-01T00:00:00Z", ["q"]), c("c", "adopted", "2026-10-01T00:00:00Z", ["q"]),
    c("d", "pending", "2026-12-01T00:00:00Z", ["q"]), c("e", "pending", "2026-11-02T00:00:00Z")];
  const first = pickDailyCapture(list, "2026-12-05");
  assert.ok(["a", "b"].includes(first.id));
  assert.equal(pickDailyCapture(list, "2026-12-05").id, first.id);
  const second = pickDailyCapture(list, "2026-12-05", [first.id]);
  assert.ok(["a", "b"].includes(second.id) && second.id !== first.id);
  assert.equal(pickDailyCapture(list, "2026-12-05", ["a", "b"]).id, "e");
  assert.equal(pickDailyCapture(list, "2026-12-05", ["a", "b", "e"]), null);
});
