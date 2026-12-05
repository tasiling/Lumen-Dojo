import assert from "node:assert/strict";
import test from "node:test";
import { relatedCaptures, relatedLine, relatedTerms } from "../lib/dojo/forageRelated.ts";

const c = (id, title, tags, quotes, extra = "") => ({ id, title, status: "pending", capturedAt: "2026-11-0" + id.length + "T00:00:00Z", tags, quotes, extra });
const captures = [
  c("a", "怎麼用 AI 幫助你顯化", ["顯化", "限制性信念"], ["看見並命名怪物，是擊敗怪物的第一步。"]),
  c("bb", "焦慮能不能幫助一個人努力", ["焦慮"], ["很多人把焦慮當成燃料，覺得不緊張就不會動。"]),
  c("ccc", "週末的咖啡店清單", ["咖啡"], ["這家店的手沖很穩定。"]),
  c("dddd", "還沒整理的一則", [], [], "釋放限制性信念之後，生活出現了不同的體驗，我想把這個過程記錄下來。"),
];

test("主題標籤出現在文字裡就算相關，並說明原因；無關的不帶出來", () => {
  const found = relatedCaptures("今天想寫一篇關於顯化的文章，談我怎麼看待限制性信念。", captures);
  assert.equal(found[0].id, "a");
  assert.equal(found[0].why, "同樣談到 #顯化、#限制性信念");
  assert.equal(found[0].quote, "看見並命名怪物，是擊敗怪物的第一步。");
  assert.ok(!found.some((item) => item.id === "ccc"));
});

test("沒有標籤時，用詞相近也能帶出；可以排除自己", () => {
  const text = "我釋放限制性信念之後，生活真的出現不同的體驗，想記錄這個過程。";
  const found = relatedCaptures(text, captures);
  assert.ok(found.some((item) => item.id === "dddd" && item.why === "用詞相近"));
  assert.ok(!relatedCaptures(text, captures, { excludeId: "dddd" }).some((item) => item.id === "dddd"));
});

test("文字太短或完全無關時沒有結果", () => {
  assert.deepEqual(relatedCaptures("嗯", captures), []);
  assert.deepEqual(relatedCaptures("明天要去市場買菜，順便繳電話費和水費。", captures), []);
  assert.ok(!relatedTerms("我的你的他的").size);
});

test("LINE 的那一行：寫出則數與前兩則標題", () => {
  assert.equal(relatedLine([]), "");
  const found = relatedCaptures("顯化、焦慮和限制性信念", captures, { limit: 5 });
  assert.match(relatedLine(found), /^你之前收過 \d 則相關的：〈/);
});
