// 匯入工作：分段上傳 → 背景解析與 DB14 檢查 → 試寫上斜方肌 → 寫入全部。
// 素材包只暫存在伺服器的暫存資料夾，處理完就刪除；長時間的寫入在背景分筆進行，畫面輪詢進度。
// 伺服器重新啟動時，正在進行的寫入會停下來；重按就從還沒做的地方接續（已寫的會略過）。
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LearningError } from "../../learningFoundation/model";
import { buildImportPlan } from "./plan";
import { ImportStopped, inspectDb14, runImport, type Db14Check, type ImportProgress, type ImportRepository } from "./runner";
import { bundleReader, readZip, ZipError } from "./zip";

export const CHUNK_SIZE = 4 * 1024 * 1024; // 低於正式站代理層的 10 MB 請求上限
export const MAX_UPLOAD = 200 * 1024 * 1024;
const EXPIRE_MS = 24 * 60 * 60 * 1000;

export type JobPhase = "uploading" | "checking" | "ready" | "writing" | "stopped" | "interrupted" | "done" | "failed";
export type JobState = {
  id: string;
  phase: JobPhase;
  fileName: string;
  size: number;
  chunks: number;
  received: number[];
  createdAt: string;
  updatedAt: string;
  summary?: Record<string, number>;
  problems?: string[];
  check?: Db14Check;
  progress?: ImportProgress;
  trialDone?: boolean;
  /** 目前或最後一次寫入的範圍。 */
  scope?: "trial" | "all";
  error?: string;
  /** 素材包與報表是否已刪除。 */
  cleaned?: boolean;
};

export function importJobs(deps: { dir: string; owner: string; repo: () => ImportRepository; now?: () => Date; wait?: (ms: number) => Promise<void> }) {
  const now = () => (deps.now ?? (() => new Date()))();
  const statePath = join(deps.dir, "job.json");
  const zipPath = join(deps.dir, "bundle.zip");
  const reportPath = join(deps.dir, "report.md");
  let running: { id: string; promise: Promise<void>; stop: boolean } | null = null;

  async function read(): Promise<JobState | null> {
    try {
      return JSON.parse(await readFile(statePath, "utf8")) as JobState;
    } catch {
      return null;
    }
  }
  async function save(state: JobState) {
    state.updatedAt = now().toISOString();
    await mkdir(deps.dir, { recursive: true });
    // 每次用不同的暫存檔名再改名，同時有兩次保存也不會互相踩到。
    const temp = `${statePath}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(state));
    await rename(temp, statePath);
  }
  async function cleanFiles() {
    await rm(zipPath, { force: true });
    await rm(reportPath, { force: true });
  }
  async function loadPlan() {
    const buffer = await readFile(zipPath);
    const bundle = bundleReader(readZip(buffer));
    return { bundle, plan: buildImportPlan(bundle, deps.owner) };
  }
  function launch(state: JobState, work: (isStopped: () => boolean) => Promise<void>) {
    const entry = { id: state.id, stop: false, promise: Promise.resolve() };
    entry.promise = work(() => entry.stop).catch(() => undefined).finally(() => { if (running === entry) running = null; });
    running = entry;
  }

  async function check(state: JobState) {
    state.phase = "checking";
    state.error = undefined;
    await save(state);
    launch(state, async () => {
      try {
        const { plan } = await loadPlan();
        await writeFile(reportPath, plan.report);
        state.summary = plan.summary;
        state.problems = plan.problems;
        state.check = await inspectDb14(plan, deps.repo());
        state.phase = "ready";
      } catch (error) {
        state.phase = "failed";
        state.error = error instanceof ZipError || error instanceof LearningError || error instanceof Error ? error.message : String(error);
      }
      await save(state);
    });
  }

  return {
    /** 目前的工作；過期的暫存會在這裡清掉，伺服器重啟後中斷的寫入標成「中斷」。 */
    async status(): Promise<JobState | null> {
      const state = await read();
      if (!state) return null;
      const busy = running?.id === state.id;
      if (!busy && (state.phase === "writing" || state.phase === "checking")) {
        state.phase = state.phase === "writing" ? "interrupted" : "failed";
        if (state.phase === "failed") state.error = "伺服器在檢查途中重新啟動，請按「重新檢查」。";
        await save(state);
      }
      if (!busy && now().getTime() - Date.parse(state.updatedAt) > EXPIRE_MS && !state.cleaned) {
        await cleanFiles();
        state.cleaned = true;
        if (state.phase !== "done") { state.phase = "failed"; state.error = "暫存超過一天已刪除，請重新上傳素材包。"; }
        await save(state);
      }
      return state;
    },
    async report(): Promise<string | null> {
      try { return await readFile(reportPath, "utf8"); } catch { return null; }
    },
    async start(input: { fileName: unknown; size: unknown }): Promise<JobState> {
      if (running) throw new LearningError("上一個匯入工作還在進行，請先暫停或等它完成", 409);
      const size = Number(input.size);
      if (!Number.isInteger(size) || size <= 0 || size > MAX_UPLOAD) throw new LearningError("檔案大小不正確或超過 200 MB");
      const fileName = typeof input.fileName === "string" ? input.fileName.slice(0, 200) : "";
      if (!/\.zip$/i.test(fileName)) throw new LearningError("請上傳 zip 檔");
      await rm(deps.dir, { recursive: true, force: true });
      await mkdir(deps.dir, { recursive: true });
      await writeFile(zipPath, Buffer.alloc(0));
      const t = now().toISOString();
      const state: JobState = { id: randomUUID(), phase: "uploading", fileName, size, chunks: Math.ceil(size / CHUNK_SIZE), received: [], createdAt: t, updatedAt: t };
      await save(state);
      return state;
    },
    /** 分段寫在固定位置：同一段重送只會覆蓋自己，不會重複。 */
    async putChunk(jobId: unknown, index: unknown, bytes: Buffer): Promise<JobState> {
      const state = await read();
      if (!state || state.id !== jobId || state.phase !== "uploading") throw new LearningError("沒有正在上傳的匯入工作", 409);
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0 || i >= state.chunks) throw new LearningError("上傳片段編號不正確");
      const expected = Math.min(CHUNK_SIZE, state.size - i * CHUNK_SIZE);
      if (bytes.length !== expected) throw new LearningError(`上傳片段不完整（收到 ${bytes.length}，應為 ${expected} 位元組），請重試`);
      const file = await open(zipPath, "r+");
      try { await file.write(bytes, 0, bytes.length, i * CHUNK_SIZE); } finally { await file.close(); }
      if (!state.received.includes(i)) state.received.push(i);
      await save(state);
      return state;
    },
    async finish(jobId: unknown): Promise<JobState> {
      const state = await read();
      if (!state || state.id !== jobId || state.phase !== "uploading") throw new LearningError("沒有正在上傳的匯入工作", 409);
      if (state.received.length !== state.chunks || (await stat(zipPath)).size !== state.size) throw new LearningError("檔案還沒有上傳完整");
      await check(state);
      return state;
    },
    async recheck(): Promise<JobState> {
      const state = await read();
      if (!state || state.cleaned || running) throw new LearningError("目前沒有可以重新檢查的素材包", 409);
      await check(state);
      return state;
    },
    /** 試寫上斜方肌，或寫入全部（要先試寫成功）。中斷後再按同一個按鈕就接續。 */
    async write(scope: unknown): Promise<JobState> {
      if (scope !== "trial" && scope !== "all") throw new LearningError("寫入範圍不正確");
      const state = await read();
      if (!state || state.cleaned) throw new LearningError("請先上傳素材包", 409);
      if (running) throw new LearningError("寫入正在進行", 409);
      if (!["ready", "stopped", "interrupted", "failed"].includes(state.phase) || !state.summary) throw new LearningError("請先等解析報表與現況檢查完成", 409);
      if (state.problems?.length) throw new LearningError("解析報表還有問題，先處理再寫入");
      if (scope === "all" && !state.trialDone) throw new LearningError("請先試寫上斜方肌，確認沒問題再寫入全部", 409);
      state.phase = "writing";
      state.scope = scope;
      state.error = undefined;
      await save(state);
      launch(state, async (isStopped) => {
        try {
          const { bundle, plan } = await loadPlan();
          const progress = await runImport(plan, (p) => bundle.bytes(p), deps.repo(), scope, {
            onProgress: async (p) => { state.progress = { ...p, conflicts: [...p.conflicts] }; await save(state); },
            shouldStop: isStopped,
            wait: deps.wait,
          });
          state.progress = progress;
          if (scope === "trial") {
            state.trialDone = true;
            state.phase = "ready";
          } else {
            state.phase = "done";
            await cleanFiles();
            state.cleaned = true;
          }
        } catch (error) {
          state.phase = error instanceof ImportStopped ? "stopped" : "failed";
          if (!(error instanceof ImportStopped)) state.error = error instanceof Error ? error.message : String(error);
        }
        await save(state);
      });
      return state;
    },
    async stop(): Promise<void> {
      if (running) running.stop = true;
    },
    /** 取消並刪除暫存（寫入進行中要先暫停）。已寫進 Notion 的紀錄不受影響。 */
    async cancel(): Promise<void> {
      if (running) throw new LearningError("寫入正在進行，請先暫停", 409);
      await rm(deps.dir, { recursive: true, force: true });
    },
    /** 測試用：等背景工作結束。 */
    async idle() {
      while (running) await running.promise;
    },
  };
}
export type ImportJobs = ReturnType<typeof importJobs>;
