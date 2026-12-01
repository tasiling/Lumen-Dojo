import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { muscleCards } from "@/lib/dojo/muscleCards/store";
export const dynamic = "force-dynamic";
// 教材內容只從 Notion 讀出來顯示；需要解鎖，不對外。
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
    const card = q.get("card"), pattern = q.get("pattern"), topic = q.get("topic");
    if (card) return NextResponse.json(await muscleCards.cardContent(card));
    if (pattern) return NextResponse.json(await muscleCards.patternContent(pattern));
    if (topic) return NextResponse.json({ content: await muscleCards.topicContent(topic) });
    throw new LearningError("請指定卡片、型態卡或主題");
  } catch (error) {
    return failure(error);
  }
}
