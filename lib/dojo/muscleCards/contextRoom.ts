// 英文解說練習的生詞送進語境修習室：沿用行光剪藏的 source handoff v2 寫法（dispatchId、指紋、可安全重試）。
// 只送進既有的「Muscle Education｜肌肉解說與顧客衛教」與它底下既有的單元；找不到就回報，不新建任何專案或單元。
import { LearningError } from "../learningFoundation/model";
import { SOURCE_HANDOFF_V2, calculateRequestFingerprint, sha256, stableJson } from "../sourceHandoffV2";
import { isSingleWord, type ContextDispatch, type EnglishPracticeRecord } from "./english";

export const MUSCLE_EDUCATION_TITLE = "Muscle Education｜肌肉解說與顧客衛教";
export const MUSCLE_SOURCE_TYPE = "muscle_english_practice";
export type ContextDeps = { base: string; secret: string; fetch: typeof fetch };
export type ContextUnit = { id: string; label: string };
export type ContextTarget = { projectId: string; projectTitle: string; projectType: string; units: ContextUnit[]; suggestedUnitId: string; fixedUnit: boolean };

export const comparable = (value: string) => value.normalize("NFKC").toLocaleLowerCase("en").replace(/[\s_:：／/|｜–—-]+/g, "");

type CatalogProject = { id: string; title: string; type: string; units: (ContextUnit & { status: string })[] };
async function readCatalog(deps: ContextDeps): Promise<{ projects: CatalogProject[]; supportsExistingUnit: boolean }> {
  if (!deps.base || !deps.secret) throw new LearningError("語境修習室串接尚未完成正式站設定", 503);
  const endpoint = new URL("/api/integrations/lumen/import", deps.base);
  endpoint.searchParams.set("contractVersion", SOURCE_HANDOFF_V2);
  const response = await deps.fetch(endpoint, { headers: { Authorization: `Bearer ${deps.secret}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const result = await response.json().catch(() => ({})) as { error?: string; materials?: unknown[]; capabilities?: Record<string, unknown> };
  if (!response.ok) throw new LearningError(result.error ?? `讀不到語境修習室的學習專案（${response.status}）`, 502);
  const accepted = Array.isArray(result.capabilities?.acceptedContractVersions) && (result.capabilities.acceptedContractVersions as unknown[]).includes(SOURCE_HANDOFF_V2);
  if (!accepted) throw new LearningError("語境修習室目前不接受 v2 派送，沒有送出", 502);
  const projects = (result.materials ?? []).flatMap((raw): CatalogProject[] => {
    const v = raw as { id?: unknown; title?: unknown; type?: unknown; units?: unknown };
    if (typeof v?.id !== "string" || typeof v.title !== "string") return [];
    const units = Array.isArray(v.units) ? v.units.flatMap((u) => {
      const x = u as { id?: unknown; label?: unknown; status?: unknown };
      return typeof x?.id === "string" && typeof x.label === "string" ? [{ id: x.id, label: x.label, status: x.status === "active" ? "active" : "archived" }] : [];
    }) : [];
    return [{ id: v.id, title: v.title, type: typeof v.type === "string" ? v.type : "", units }];
  });
  return { projects, supportsExistingUnit: result.capabilities?.supportsExistingUnit === true };
}

/** 找送去的地方：先找名稱就是 Muscle Education 的單元；再找這個名稱的專案、用它底下既有的單元。 */
export async function resolveTarget(deps: ContextDeps, card: { nameZh: string; nameEn: string }): Promise<ContextTarget> {
  const { projects, supportsExistingUnit } = await readCatalog(deps);
  if (!supportsExistingUnit) throw new LearningError("語境修習室目前不支援送進既有單元，沒有送出", 502);
  const target = comparable(MUSCLE_EDUCATION_TITLE);
  for (const p of projects) {
    const unit = p.units.find((u) => u.status === "active" && comparable(u.label) === target);
    if (unit) return { projectId: p.id, projectTitle: p.title, projectType: p.type, units: [{ id: unit.id, label: unit.label }], suggestedUnitId: unit.id, fixedUnit: true };
  }
  const project = projects.find((p) => comparable(p.title) === target);
  if (!project) throw new LearningError(`語境修習室裡找不到「${MUSCLE_EDUCATION_TITLE}」。沒有新建，也沒有送出。`, 404);
  const units = project.units.filter((u) => u.status === "active").map(({ id, label }) => ({ id, label }));
  if (!units.length) throw new LearningError(`「${project.title}」裡還沒有可以放的單元。沒有新建，也沒有送出。`, 404);
  const names = [card.nameZh, card.nameEn].filter(Boolean).map(comparable);
  const suggested = units.find((u) => names.some((n) => n && comparable(u.label).includes(n)));
  return { projectId: project.id, projectTitle: project.title, projectType: project.type, units, suggestedUnitId: suggested?.id ?? "", fixedUnit: false };
}

/** 組出派送內容。同一筆練習、同一組詞、同一個單元，重送時沿用同一個 dispatchId，不會重複。 */
export function buildDispatch(record: EnglishPracticeRecord, card: { nameZh: string; nameEn: string }, target: ContextTarget, unit: ContextUnit, keys: string[], dispatchId: string) {
  const vocab = keys.map((k) => record.vocab.find((v) => v.key === k)).filter((v): v is NonNullable<typeof v> => Boolean(v));
  const source = {
    system: "lumen-dojo", recordId: record.id, type: MUSCLE_SOURCE_TYPE,
    title: `${card.nameZh} 英文解說練習 ${record.practicedOn}`.slice(0, 300), sourceLabel: "修習所肌肉卡", groupId: record.cardKey, attachments: [],
  };
  const content = {
    englishOriginal: record.final, englishRecord: record.final, chineseUnderstanding: "",
    contextNote: `肌肉卡：${card.nameZh}${card.nameEn ? `（${card.nameEn}）` : ""}的英文解說練習`, uncertaintyNote: "",
  };
  const contentFingerprint = sha256(stableJson({ source, content }));
  const body = {
    contractVersion: SOURCE_HANDOFF_V2,
    dispatchId,
    source: { ...source, revision: 1, contentFingerprint },
    target: {
      projectMode: "existing", projectId: target.projectId, projectTitle: target.projectTitle, projectType: target.projectType || "custom",
      unitMode: "existing", unitId: unit.id, unitTitle: unit.label, learningPathId: "", crossTypeConfirmed: false,
    },
    content,
    expressions: vocab.map((v) => ({ text: v.english, meaning: v.chinese, usage: v.usage, kind: "chunk" as const })),
  };
  return { ...body, requestFingerprint: calculateRequestFingerprint(body) };
}

export function checkKeys(record: EnglishPracticeRecord, keys: unknown): string[] {
  if (!Array.isArray(keys) || !keys.length) throw new LearningError("請選擇要送出的生詞");
  const unique = [...new Set(keys.filter((k): k is string => typeof k === "string"))];
  if (unique.length > 5) throw new LearningError("一次最多送五個");
  for (const k of unique) {
    const v = record.vocab.find((x) => x.key === k);
    if (!v) throw new LearningError("這筆練習沒有這個生詞", 404);
    if (isSingleWord(v.english)) throw new LearningError(`「${v.english}」是單一個字，語境修習室只收片語或句子`);
  }
  return unique;
}

/** 送出並回報結果；網路中斷時狀態記為「結果不明」，可安全重試。 */
export async function postDispatch(deps: ContextDeps, body: ReturnType<typeof buildDispatch>): Promise<{ status: ContextDispatch["status"]; error: string }> {
  let response: Response;
  try {
    response = await deps.fetch(new URL("/api/integrations/lumen/import", deps.base), {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${deps.secret}` },
      body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    return { status: "unknown", error: `接收結果未知：${error instanceof Error ? error.message : String(error)}（可以安全重試）` };
  }
  const result = await response.json().catch(() => ({})) as { error?: string; code?: string; sourceItemId?: string };
  if (!response.ok) return { status: "failed", error: [result.code, result.error].filter(Boolean).join("：") || `HTTP ${response.status}` };
  return { status: "synced", error: "" };
}
