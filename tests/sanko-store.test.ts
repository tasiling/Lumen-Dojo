import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sankoService, SankoConflict, type JsonRow } from "../lib/dojo/sanko/service";
import { SANKO_BATCH_PREFIX, SANKO_MAX_CHARS, SANKO_SETTINGS_TITLE, checkImageTarget, imageCaption, readCaption } from "../lib/dojo/sanko/model";
import { sankoFeedbackSources, sankoSourceId, sankoText } from "../lib/dojo/sanko/sourceModel";
import { dueSummary, entryStep, sankoDue } from "../lib/dojo/sanko/progress";
import { LearningError } from "../lib/dojo/learningFoundation/model";

/** stale：模擬 Notion 查詢還沒看到最新寫入（讀到的永遠是上一版）。 */
function memoryRepo(options: { stale?: boolean } = {}) {
  const rows = new Map<string, JsonRow>(), previous = new Map<string, JsonRow>();
  const identities = new Set<string>();
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  const view = (r: JsonRow) => clone(options.stale && previous.has(r.id) ? previous.get(r.id)! : r);
  return {
    rows,
    repo: {
      owner: "owner",
      list: async (prefix: string) => [...rows.values()].filter((r) => r.title.startsWith(prefix)).map(view),
      read: async (title: string) => { const r = [...rows.values()].find((x) => x.title === title); return r ? view(r) : null; },
      create: async (title: string, value: unknown, identity: string) => {
        assert.match(identity, /^[a-f0-9]{64}$/);
        assert(!identities.has(identity), "同一筆建立送了兩次");
        identities.add(identity);
        const id = randomUUID();
        rows.set(id, { id, title, value: clone(value) });
        return { id };
      },
      update: async (id: string, prefix: string, title: string, value: unknown) => {
        assert(rows.get(id)?.title.startsWith(prefix));
        previous.set(id, clone(rows.get(id)!));
        rows.set(id, { id, title, value: clone(value) });
      },
      exclusive: <T>(fn: () => Promise<T>) => fn(),
      now: () => "2026-11-29T00:00:00.000Z",
    },
  };
}
const batch = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: "回歸週", start: "2026-11-23", days: [{ n: 1, date: "2026-11-23" }], entries: {}, ...extra });

async function main() {
  {
    const { repo, rows } = memoryRepo(), s = sankoService(repo);
    const first = await s.saveBatch("rw1123", 0, batch("rw1123"), null);
    assert.equal(first.revision, 1);
    assert.equal([...rows.values()][0].title, SANKO_BATCH_PREFIX + "rw1123");
    const second = await s.saveBatch("rw1123", 1, batch("rw1123", { theme: "全零回歸、穩定更新" }), null);
    assert.equal(second.revision, 2);
    assert.equal(rows.size, 1, "同一批只會有一筆紀錄");
    await assert.rejects(s.saveBatch("rw1123", 1, batch("rw1123"), null), (e: unknown) => e instanceof SankoConflict && (e.current as { revision: number }).revision === 2);
    const snap = await s.snapshot();
    assert.equal(snap.batches.length, 1);
    assert.equal(snap.batches[0].data.theme, "全零回歸、穩定更新");
    assert.equal(snap.settings.seeded, false);
    console.log("PASS 一批一筆，版本不符時回傳目前內容");
  }
  {
    const { repo } = memoryRepo({ stale: true }), s = sankoService(repo);
    await s.saveBatch("bt1", 0, batch("bt1"), null);
    await s.saveBatch("bt1", 1, batch("bt1", { theme: "一" }), null);
    await s.saveBatch("bt1", 2, batch("bt1", { theme: "二" }), null);
    const snap = await s.snapshot();
    assert.equal(snap.batches[0].revision, 3);
    assert.equal(snap.batches[0].data.theme, "二");
    console.log("PASS Notion 還沒讀到剛寫入的版本時，不會誤判成衝突");
  }
  {
    const { repo } = memoryRepo(), s = sankoService(repo);
    await s.saveBatch("bt2", 0, batch("bt2"), null);
    await s.saveBatch("bt2", 1, batch("bt2"), "2026-11-29T01:00:00.000Z");
    const snap = await s.snapshot();
    assert.equal(snap.batches[0].deletedAt, "2026-11-29T01:00:00.000Z", "刪除的批次留著，可以復原");
    await assert.rejects(s.pageOf("bt2"), (e: unknown) => e instanceof LearningError && e.status === 404);
    await s.saveBatch("bt2", 2, batch("bt2"), null);
    assert.ok((await s.pageOf("bt2")).pageId);
    console.log("PASS 刪除與復原整批");
  }
  {
    const { repo } = memoryRepo(), s = sankoService(repo);
    await assert.rejects(s.saveBatch("bad id!", 0, batch("bad id!"), null), LearningError);
    await assert.rejects(s.saveBatch("bt3", 0, { id: "other", days: [], entries: {} }, null), LearningError);
    await assert.rejects(s.saveBatch("bt3", 5, batch("bt3"), null), (e: unknown) => e instanceof LearningError && e.status === 404);
    await assert.rejects(s.saveBatch("bt3", 0, batch("bt3", { note: "字".repeat(SANKO_MAX_CHARS) }), null), (e: unknown) => e instanceof LearningError && e.status === 413);
    console.log("PASS 編號、內容與大小檢查");
  }
  {
    const { repo, rows } = memoryRepo(), s = sankoService(repo);
    const a = await s.saveSettings(0, { seeded: true, themePool: [{ theme: "測試候選", from: "回歸週" }, { theme: " " }, "x"] });
    assert.equal(a.revision, 1);
    assert.deepEqual(a.themePool, [{ theme: "測試候選", from: "回歸週" }]);
    assert.equal([...rows.values()][0].title, SANKO_SETTINGS_TITLE);
    await assert.rejects(s.saveSettings(0, { seeded: true, themePool: [] }), SankoConflict);
    const t = await s.saveSettings(1, { seeded: true, themePool: [], templates: { zhuse: "燭色漸行計：一支橫躺的蠟燭", "Bad Key": "x", bianli: "  " } });
    assert.deepEqual(t.templates, { zhuse: "燭色漸行計：一支橫躺的蠟燭" }, "只收方法編號與非空白的版型說明");
    const b = await s.saveSettings(2, { seeded: true, themePool: [], templates: t.templates });
    assert.equal(b.revision, 3);
    assert.equal((await s.snapshot()).settings.seeded, true);
    assert.equal((await s.snapshot()).settings.templates.zhuse, "燭色漸行計：一支橫躺的蠟燭");
    console.log("PASS 候選池與設定");
  }
  {
    assert.deepEqual(readCaption(imageCaption("option", "rw1123-d1-m", "A")), { kind: "option", entryId: "rw1123-d1-m", slot: "A" });
    assert.deepEqual(readCaption(imageCaption("art", "rw1123-d3-d", "2")), { kind: "art", entryId: "rw1123-d3-d", slot: "2" });
    assert.deepEqual(readCaption(imageCaption("pick", "rw1123-d1-m", "B")), { kind: "pick", entryId: "rw1123-d1-m", slot: "B" });
    assert.equal(readCaption("日上三更抽牌照片").kind, "card");
    assert.equal(readCaption("").kind, "card", "沒有說明的舊照片當作抽牌照片");
    assert.deepEqual(checkImageTarget("art", "rw1123-d3-d", "輕盈區"), { kind: "art", entryId: "rw1123-d3-d", slot: "輕盈區" });
    assert.throws(() => checkImageTarget("card", "rw1123-d3-d", "1"), LearningError);
    assert.throws(() => checkImageTarget("art", "../x", "1"), LearningError);
    assert.throws(() => checkImageTarget("art", "rw1123-d3-d", "a b"), LearningError);
    console.log("PASS 圖片說明區分抽牌照片、選項圖、題目圖與籤詩圖");
  }
  {
    assert.equal(sankoSourceId("f", "8507f8dc-1234-5678-9abc-def012345678"), "f-8507f8dc");
    assert.equal(sankoText(["  第一段 ", "", null, false, "第二段"]), "第一段\n\n第二段");
    assert.equal(sankoText(["一二三四五"], 3), "一二三…");
    console.log("PASS 素材編號與原文整理");
  }
  {
    const seg = (ok: boolean) => ({ ai: "參考", mine: ok ? "我的話" : "", ok });
    const morning = (n: number, extra: Record<string, unknown> = {}) => ({ id: `bt-d${n}-m`, kind: "morning", n, prompt: "題目" + n,
      options: [{ key: "A" }, { key: "B" }], slots: { A: { card: "MP-01", segs: [seg(true)] }, B: { card: "MP-02", segs: [seg(false)] } }, ...extra });
    assert.deepEqual(entryStep({ kind: "morning", prompt: "", options: [{ key: "A" }] }), { step: "plan", label: "待出題" });
    assert.equal(entryStep({ kind: "morning", prompt: "題", options: [{ key: "A" }, { key: "B" }], slots: { A: { card: "x" } } }).label, "待抽牌 1／2");
    assert.equal(entryStep({ kind: "morning", prompt: "題", options: [{ key: "A" }], slots: { A: { card: "x", segs: [] } } }).step, "read");
    assert.equal(entryStep(morning(1)).label, "審稿 1／2 格");
    assert.deepEqual(entryStep(morning(1, { handedWork: "w" })), { step: "publish", label: "已交出 · 待發布" }, "只交出、還沒安排的仍算待完成");
    assert.equal(entryStep(morning(1, { handedWork: "w", release: { status: "準備中" } })).step, "publish");
    assert.deepEqual(entryStep(morning(1, { handedWork: "w", release: { status: "已安排", date: "2026-12-04" } })), { step: "ok", label: "已安排" });
    assert.equal(entryStep({ kind: "third", title: "題", status: "final", handedWork: "w", release: { status: "已發表" } }).step, "ok");
    assert.equal(entryStep({ kind: "third", title: "題", status: "final", handedWork: "w" }).step, "publish");
    assert.equal(entryStep({ kind: "daylight", prompt: "量表", scale: { bands: [{ label: "輕盈區" }] }, slots: { 輕盈區: { card: "x", segs: [seg(true)] } } }).label, "審稿 1／1 格");
    const data = { id: "bt", name: "測試批", days: [1, 2, 3, 4].map((n) => ({ n, date: ["2026-11-20", "2026-11-30", "2026-12-01", "2026-12-02"][n - 1] })),
      entries: { a: morning(1), b: morning(2), c: morning(3, { published: { at: 1 } }), d: morning(4),
        t: { id: "bt-d4-t", kind: "third", n: 4, title: "" } } };
    const due = sankoDue([{ data }, { data: { ...data, id: "gone" }, deletedAt: "2026-11-30" }], "2026-12-01");
    assert.deepEqual(due.map((d) => d.date), ["2026-11-30", "2026-12-02"], "超過七天前、已發布、已刪除的批次、沒題目的第三更都不列");
    const handed = sankoDue([{ data: { ...data, entries: { b: morning(2, { handedWork: "w" }), d: morning(4, { handedWork: "w", release: { status: "已發表", date: "2026-12-02" } }) } } }], "2026-12-01");
    assert.deepEqual(handed.map((d) => d.label), ["已交出 · 待發布"], "已交出但還沒發布的列出，已發表的不列");
    assert.deepEqual(dueSummary(due, "2026-12-01"), { today: 0, tomorrow: 1, late: 1, first: due[0] });
    console.log("PASS 每篇停在哪一步、今天與明天待完成");
  }
  {
    const fb = sankoFeedbackSources([{ data: { id: "bt", days: [{ n: 2, date: "2026-11-24" }], entries: {
      x: { id: "bt-d2-m", kind: "morning", n: 2, prompt: "哪一份期待，你可以放鬆一點？\n補充", feedback: { note: "  很多人選 B  ", at: "2026-11-25T01:00:00Z" } },
      y: { id: "bt-d2-d", kind: "daylight", n: 2, prompt: "沒回看", feedback: null } } } },
      { data: { id: "old", entries: { z: { id: "old-d1-m", kind: "morning", n: 1, feedback: { note: "刪掉的批次" } } } }, deletedAt: "2026-11-30" }]);
    assert.equal(fb.length, 1);
    assert.equal(fb[0].group, "發布回看");
    assert.equal(fb[0].title, "11/24 晨光：哪一份期待，你可以放鬆一點？");
    assert.equal(fb[0].date, "2026-11-25");
    assert.match(fb[0].text, /讀者的回應：很多人選 B$/);
    assert.match(fb[0].id, /^p-[0-9a-f]{8}$/);
    assert.equal(sankoFeedbackSources([{ data: { id: "bt", entries: { x: { id: "bt-d2-m", feedback: { note: "a" } } } } }])[0].id, fb[0].id, "同一篇的編號固定");
    const rel = sankoFeedbackSources([{ data: { id: "bt", days: [{ n: 3, date: "2026-11-25" }], entries: {
      x: { id: "bt-d3-d", kind: "daylight", n: 3, prompt: "日光題", release: { date: "2026-11-26", responses: [{ channel: "Threads", text: "有三則留言說很準" }, { channel: "IG", text: "  " }] } } } } }]);
    assert.equal(rel.length, 1);
    assert.equal(rel[0].date, "2026-11-26");
    assert.match(rel[0].text, /讀者的回應：Threads：有三則留言說很準$/);
    console.log("PASS 發布回看變成找主軸的素材（發布稿的交流回看與先前的回看）");
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
