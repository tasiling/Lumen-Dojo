import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sankoService, SankoConflict, type JsonRow } from "../lib/dojo/sanko/service";
import { SANKO_BATCH_PREFIX, SANKO_MAX_CHARS, SANKO_SETTINGS_TITLE } from "../lib/dojo/sanko/model";
import { sankoSourceId, sankoText } from "../lib/dojo/sanko/sourceModel";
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
    const b = await s.saveSettings(1, { seeded: true, themePool: [] });
    assert.equal(b.revision, 2);
    assert.equal((await s.snapshot()).settings.seeded, true);
    console.log("PASS 候選池與設定");
  }
  {
    assert.equal(sankoSourceId("f", "8507f8dc-1234-5678-9abc-def012345678"), "f-8507f8dc");
    assert.equal(sankoText(["  第一段 ", "", null, false, "第二段"]), "第一段\n\n第二段");
    assert.equal(sankoText(["一二三四五"], 3), "一二三…");
    console.log("PASS 素材編號與原文整理");
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
