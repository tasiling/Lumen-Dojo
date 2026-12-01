import { NextRequest, NextResponse } from "next/server";
import { requireLearningOwner } from "@/lib/dojo/learningFoundation/access";
import { LearningError } from "@/lib/dojo/learningFoundation/model";
import { parseRef } from "@/lib/dojo/daoLinks/model";
import { muscleCards } from "@/lib/dojo/muscleCards/store";
export const dynamic = "force-dynamic";
// 教材截圖：每次向 Notion 取當下有效的檔案網址，不快取、不存網址。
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
    const ref = parseRef({ kind: q.get("kind"), id: q.get("id") });
    return NextResponse.json({ images: await muscleCards.images(ref) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
