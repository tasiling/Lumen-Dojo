import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { SankoConflict } from "@/lib/dojo/sanko/service";
import { addSankoPhoto, readPhotoMode, removeSankoImage, sanko, sankoImages, sankoPhotoBytes, sankoPhotos, writePhotoMode } from "@/lib/dojo/sanko/store";
import { checkImageTarget, imageCaption } from "@/lib/dojo/sanko/model";
import { sankoSources } from "@/lib/dojo/sanko/sources";
import { dueSummary, sankoDue } from "@/lib/dojo/sanko/progress";
import { resolveToneGuide } from "@/lib/generate/sections";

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
 * GET：全部批次與設定；?list=sources 找主軸的素材；?list=voice 語氣指引；?list=today&date= 今天待完成的篇；
 *      ?photos=批次 那一批的抽牌照片；?photo=批次&block=照片 取回一張照片（給分享選單）。
 * PUT：保存一批（kind=batch）或設定（kind=settings），帶畫面讀到的版本號。
 * POST：action=photo-mode 開關 LINE 收牌模式；action=delete-image 刪一張選項圖或成品圖；
 *       multipart 上傳 GPT 做好的選項圖或成品圖（kind、batchId、entryId、slot、file）。
 */
export async function GET(req: NextRequest) {
  try {
    requireLearningOwner(req);
    const params = req.nextUrl.searchParams;
    if (params.get("list") === "sources") return json(await sankoSources());
    if (params.get("list") === "voice") {
      // 已核可的最新語氣指引，解析包會整份帶給 GPT。
      const tone = await resolveToneGuide();
      return json(tone.ok ? { title: tone.value.guide.標題, content: tone.value.content } : { title: "", content: "", missing: tone.missing });
    }
    if (params.get("list") === "today") {
      // 首頁提醒：今天、明天與前七天還沒完成的篇。date 是使用者當地的今天。
      const date = params.get("date") ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new LearningError("日期格式不正確。");
      const due = sankoDue((await sanko.snapshot()).batches, date);
      return json({ ...dueSummary(due, date), due });
    }
    const photo = params.get("photo"), block = params.get("block");
    if (photo && block) {
      const file = await sankoPhotoBytes(photo, block);
      return new NextResponse(file.bytes, { headers: { "Content-Type": file.type, "Cache-Control": "private, no-store" } });
    }
    const photos = params.get("photos");
    if (photos) return json({ photos: await sankoPhotos(photos) });
    const images = params.get("images");
    if (images) return json({ images: (await sankoImages(images)).filter((i) => i.kind !== "card") });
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

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export async function POST(req: NextRequest) {
  try {
    requireLearningOwner(req);
    if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      // 上傳 GPT 做好的晨光選項圖或成品圖，存進那一批的 Notion 頁面。
      const form = await req.formData();
      const file = form.get("file"), batchId = form.get("batchId");
      const target = checkImageTarget(form.get("kind"), form.get("entryId"), form.get("slot"));
      if (!(file instanceof File) || !IMAGE_TYPES.has(file.type)) throw new LearningError("請選擇 JPEG、PNG、WebP 或 HEIC 圖片。");
      if (typeof batchId !== "string") throw new LearningError("找不到這一批日上三更。", 404);
      const { batch } = await sanko.pageOf(batchId);
      const entries = (batch.data.entries ?? {}) as Record<string, unknown>;
      if (!entries[target.entryId]) throw new LearningError("找不到這一篇。", 404);
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      await addSankoPhoto(batch.id, { bytes: Buffer.from(await file.arrayBuffer()), mimeType: file.type, filename: `sanko-${target.entryId}-${target.slot}.${ext}` },
        imageCaption(target.kind, target.entryId, target.slot));
      return json({ images: (await sankoImages(batch.id)).filter((i) => i.kind !== "card") });
    }
    const body = await req.json().catch(() => null);
    if (body?.action === "delete-image") {
      if (typeof body.blockId !== "string") throw new LearningError("找不到這張圖。", 404);
      await removeSankoImage(body.batchId, body.blockId);
      return json({ images: (await sankoImages(body.batchId)).filter((i) => i.kind !== "card") });
    }
    if (body?.action !== "photo-mode") throw new LearningError("不明的操作。");
    if (!body.batchId) { await writePhotoMode(null); return json({ photoMode: null }); }
    const { batch } = await sanko.pageOf(body.batchId);
    const label = typeof body.label === "string" ? body.label.slice(0, 80) : String(batch.data.name ?? "");
    const photoMode = { batchId: batch.id, label, expiresAt: Date.now() + 30 * 60_000, count: 0 };
    await writePhotoMode(photoMode);
    return json({ photoMode });
  } catch (error) { return failure(error); }
}
