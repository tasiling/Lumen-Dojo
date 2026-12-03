/**
 * 日上三更的進度：每一篇停在哪一步，以及今天、明天、前幾天還沒完成的篇。
 * 規則與工作室畫面（public/weaving-studio/sanko-core.js 的 skEntryState）一致。
 */
type Segment = { ai?: string; mine?: string; ok?: boolean };
type Slot = { card?: string; segs?: Segment[] };
type Entry = {
  id?: string; kind?: string; n?: number; prompt?: string; title?: string; status?: string; method?: string;
  options?: { key: string }[]; scale?: { bands?: { label: string }[] } | null; slots?: Record<string, Slot>;
  handedWork?: string; published?: unknown;
  release?: { status?: string; date?: string } | null;
};
type Day = { n?: number; date?: string };
type BatchData = { id?: string; name?: string; days?: Day[]; entries?: Record<string, Entry> };

export type SankoStep = "plan" | "draw" | "read" | "review" | "publish" | "ok" | "wait";
export type SankoDue = { batchId: string; batchName: string; entryId: string; date: string; kind: string; step: SankoStep; label: string };
const TIER: Record<string, string> = { morning: "晨光", daylight: "日光", third: "第三更" };

/** 交出後要在發布稿標記「已安排」或「已發表」才算完成。 */
function handedStep(e: Entry): { step: SankoStep; label: string } {
  const status = e.release?.status ?? "";
  if (status === "已發表" || status === "已安排") return { step: "ok", label: status };
  return { step: "publish", label: "已交出 · 待發布" };
}

export function entryStep(e: Entry): { step: SankoStep; label: string } {
  if (e.kind === "third") {
    if (e.handedWork) return handedStep(e);
    if (e.status === "final") return { step: "ok", label: "定稿" };
    return { step: "wait", label: e.title ? "第三更進行中" : "尚未定題" };
  }
  const keys = e.scale ? (e.scale.bands ?? []).map((b) => b.label) : (e.options ?? []).map((o) => o.key);
  const slot = (k: string): Slot => e.slots?.[k] ?? {};
  if (!e.prompt?.trim() || (!e.scale && !keys.length)) return { step: "plan", label: "待出題" };
  const cards = keys.filter((k) => slot(k).card).length;
  if (cards < keys.length) return { step: "draw", label: `待抽牌 ${cards}／${keys.length}` };
  const ai = keys.filter((k) => (slot(k).segs ?? []).some((s) => s.ai)).length;
  if (ai < keys.length) return { step: "read", label: `待解析 ${ai}／${keys.length}` };
  if (e.handedWork) return handedStep(e);
  const done = keys.filter((k) => { const segs = slot(k).segs ?? []; return segs.length > 0 && segs.every((s) => s.ok && s.mine?.trim()); }).length;
  return { step: "review", label: `審稿 ${done}／${keys.length} 格` };
}

const addDays = (iso: string, k: number) => {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10);
};

/** today（使用者當地日期）：列出今天、明天與前 lookBack 天內還沒完成的篇，依日期排序。 */
export function sankoDue(batches: { data: BatchData; deletedAt?: string | null }[], today: string, lookBack = 7): SankoDue[] {
  const from = addDays(today, -lookBack), to = addDays(today, 1), out: SankoDue[] = [];
  for (const { data: b, deletedAt } of batches) {
    if (deletedAt || !b.id) continue;
    for (const d of b.days ?? []) {
      if (!d.date || d.date < from || d.date > to) continue;
      for (const e of Object.values(b.entries ?? {})) {
        if (e.n !== d.n || !e.id || e.published || (e.kind === "third" && !e.title?.trim())) continue;
        const s = entryStep(e);
        if (s.step === "ok") continue;
        out.push({ batchId: b.id, batchName: b.name ?? "", entryId: e.id, date: d.date, kind: TIER[e.kind ?? ""] ?? "", step: s.step, label: s.label });
      }
    }
  }
  const order = (k: string) => ["晨光", "日光", "第三更"].indexOf(k);
  return out.sort((a, c) => a.date.localeCompare(c.date) || order(a.kind) - order(c.kind));
}

export function dueSummary(due: SankoDue[], today: string) {
  const tomorrow = addDays(today, 1);
  return {
    today: due.filter((d) => d.date === today).length,
    tomorrow: due.filter((d) => d.date === tomorrow).length,
    late: due.filter((d) => d.date < today).length,
    first: due[0] ?? null,
  };
}
