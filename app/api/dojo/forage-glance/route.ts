import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { listCaptureEntries } from "@/lib/dojo/captureStore";
import { pickDailyCapture } from "@/lib/dojo/forageGlance";
import { runForageGlance, setGlanceTags } from "@/lib/dojo/forageGlanceRun";
import { captureOriginal } from "@/lib/dojo/refineRecord";
import { taipeiTodayISO } from "@/lib/dojo/formal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const failure = (error: unknown) => json(
  { error: error instanceof LearningError ? error.message : "操作沒有完成，請稍後再試。" },
  error instanceof LearningError ? error.status : 500,
);

/**
 * 野採的翻閱卡。GET ?daily=1：今天的「每天一則」（沉睡的採集，同一天固定同一則；?skip= 可略過看過的）。
 * POST action=run：替還沒有翻閱卡的採集挑重點句與主題標籤，一次最多三則；action=tags：本人修改主題標籤。
 */
export async function GET(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const skipped = (req.nextUrl.searchParams.get("skip") ?? "").split(",").filter(Boolean).slice(0, 30);
    const capture = pickDailyCapture(await listCaptureEntries(), taipeiTodayISO(), skipped);
    if (!capture) return json({ daily: null });
    const original = captureOriginal(capture).text.replace(/\s+/g, " ").trim();
    return json({ daily: {
      id: capture.id, title: capture.title, capturedAt: capture.capturedAt, platform: capture.clip.platform || "",
      quotes: capture.glance?.quotes ?? [], tags: capture.glance?.tags ?? [],
      lede: original.length > 110 ? original.slice(0, 108) + "…" : original, reason: capture.forageReason,
    } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new LearningError("請提供 JSON 物件。", 400);
    if (body.action === "run") return json(await runForageGlance(3));
    if (body.action === "tags") {
      if (typeof body.captureId !== "string" || !body.captureId) throw new LearningError("請選擇一筆野採素材。", 400);
      const capture = await setGlanceTags(body.captureId, body.tags);
      return json({ glance: capture.glance });
    }
    throw new LearningError("不支援的操作。", 400);
  } catch (error) {
    return failure(error);
  }
}
