import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { muscleCards } from "@/lib/dojo/muscleCards/store";
export const dynamic = "force-dynamic";
// 英文解說練習：保存貼回的成果、讀過去的練習、把生詞送進語境修習室（按了才送）。站內不呼叫 AI。
function failure(error: unknown) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : String(error) },
    { status: error instanceof LearningError ? error.status : 500 },
  );
}
export async function GET(request: NextRequest) {
  try {
    requireLearningOwner(request);
    const q = request.nextUrl.searchParams;
    const card = q.get("card") ?? "";
    if (q.get("target") === "1") return NextResponse.json({ target: await muscleCards.englishTarget(card) });
    return NextResponse.json({ practices: await muscleCards.listEnglish(card) });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    requireLearningOwner(request);
    const body = await request.json();
    if (typeof body?.card !== "string") throw new LearningError("找不到這張肌肉卡", 404);
    if (body.action === "save")
      return NextResponse.json({ practice: await muscleCards.saveEnglish(body.card, body.createRequestId, body) }, { status: 201 });
    if (body.action === "send")
      return NextResponse.json({ practice: await muscleCards.sendVocab(body.card, body.recordId, body.unitId, body.keys) });
    throw new LearningError("操作不正確");
  } catch (error) {
    return failure(error);
  }
}
