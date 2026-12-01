import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { CHUNK_SIZE } from "@/lib/dojo/muscleCards/import/jobs";
import { muscleImport } from "@/lib/dojo/muscleCards/import/store";
export const dynamic = "force-dynamic";
// 肌肉教材匯入：需要本站的存取金鑰（與同源檢查）。素材包只在處理時暫存，處理完就刪除。
function failure(error: unknown) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : String(error) },
    { status: error instanceof LearningError ? error.status : 500 },
  );
}
export async function GET(request: NextRequest) {
  try {
    requireLearningOwner(request);
    const job = await muscleImport.status();
    const report = request.nextUrl.searchParams.get("report") === "1" ? await muscleImport.report() : undefined;
    return NextResponse.json({ job, chunkSize: CHUNK_SIZE, ...(report !== undefined ? { report } : {}) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    requireLearningOwner(request);
    const body = await request.json();
    switch (body?.action) {
      case "start": return NextResponse.json({ job: await muscleImport.start(body) });
      case "finish": return NextResponse.json({ job: await muscleImport.finish(body.jobId) });
      case "recheck": return NextResponse.json({ job: await muscleImport.recheck() });
      case "write": return NextResponse.json({ job: await muscleImport.write(body.scope) });
      case "stop": await muscleImport.stop(); return NextResponse.json({ ok: true });
      case "cancel": await muscleImport.cancel(); return NextResponse.json({ ok: true });
      default: throw new LearningError("操作不正確");
    }
  } catch (error) {
    return failure(error);
  }
}
/** 上傳一段素材包（每段 4 MB，低於代理層的請求上限）。 */
export async function PUT(request: NextRequest) {
  try {
    requireLearningOwner(request);
    const q = request.nextUrl.searchParams;
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > CHUNK_SIZE) throw new LearningError("上傳片段太大");
    return NextResponse.json({ job: await muscleImport.putChunk(q.get("jobId"), q.get("index"), bytes) });
  } catch (error) {
    return failure(error);
  }
}
