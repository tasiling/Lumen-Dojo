import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { SankoConflict } from "@/lib/dojo/sanko/service";
import { readPhotoMode, sanko, sankoPhotos, writePhotoMode } from "@/lib/dojo/sanko/store";
import { sankoSources } from "@/lib/dojo/sanko/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
function failure(error: unknown) {
  if (error instanceof SankoConflict) return json({ error: error.message, current: error.current }, 409);
  if (error instanceof LearningError) return json({ error: error.message }, error.status);
  console.error("sanko route failed", error instanceof Error ? error.message : String(error));
  return json({ error: "沒有完成，請稍後再試。" }, 500);
}

/**
 * 日上三更（聊解室工作室）。
 * GET：全部批次與設定；?list=sources 找主軸的素材；?photos=批次 那一批的抽牌照片。
 * PUT：保存一批（kind=batch）或設定（kind=settings），帶畫面讀到的版本號。
 * POST：action=photo-mode 開關 LINE 收牌模式。
 */
export async function GET(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const params = req.nextUrl.searchParams;
    if (params.get("list") === "sources") return json(await sankoSources());
    const photos = params.get("photos");
    if (photos) return json({ photos: await sankoPhotos(photos) });
    const [snapshot, photoMode] = await Promise.all([sanko.snapshot(), readPhotoMode()]);
    return json({ ...snapshot, photoMode });
  } catch (error) { return failure(error); }
}

export async function PUT(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const body = await req.json().catch(() => null);
    if (body?.kind === "batch") return json({ batch: await sanko.saveBatch(body.id, body.revision, body.data, body.deletedAt) });
    if (body?.kind === "settings") return json({ settings: await sanko.saveSettings(body.revision, body.settings) });
    throw new LearningError("不明的保存內容。");
  } catch (error) { return failure(error); }
}

export async function POST(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const body = await req.json().catch(() => null);
    if (body?.action !== "photo-mode") throw new LearningError("不明的操作。");
    if (!body.batchId) { await writePhotoMode(null); return json({ photoMode: null }); }
    const { batch } = await sanko.pageOf(body.batchId);
    const label = typeof body.label === "string" ? body.label.slice(0, 80) : String(batch.data.name ?? "");
    const photoMode = { batchId: batch.id, label, expiresAt: Date.now() + 30 * 60_000, count: 0 };
    await writePhotoMode(photoMode);
    return json({ photoMode });
  } catch (error) { return failure(error); }
}
