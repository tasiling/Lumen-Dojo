import "server-only";

import { listCaptureEntries } from "./captureStore";
import { captureOriginal } from "./refineRecord";
import { relatedCaptures, relatedLine, type RelatableCapture, type RelatedCapture } from "./forageRelated";
import type { CaptureEntry } from "./formal";

function relatable(capture: CaptureEntry): RelatableCapture {
  return {
    id: capture.id, title: capture.title, status: capture.status, capturedAt: capture.capturedAt,
    tags: capture.glance?.tags ?? [], quotes: capture.glance?.quotes ?? [],
    // Without picked sentences yet, the opening of the original stands in.
    extra: [capture.forageReason, capture.glance?.quotes.length ? "" : captureOriginal(capture).text.slice(0, 400)].join("\n"),
  };
}

/** Captures related to a piece of text: the owner's writing, an awareness entry, a reading note. */
export async function findRelatedCaptures(text: string, options: { excludeId?: string; limit?: number } = {}): Promise<RelatedCapture[]> {
  if (text.trim().length < 12) return [];
  return relatedCaptures(text.slice(0, 6000), (await listCaptureEntries()).map(relatable), options);
}

/** The line added to a LINE message when a new capture arrives. Never throws; "" when nothing is related. */
export async function relatedLineForCapture(captureId: string, text: string): Promise<string> {
  // A reply must not wait long for this: after four seconds the message goes out without the line.
  try {
    return await Promise.race([
      findRelatedCaptures(text, { excludeId: captureId, limit: 5 }).then(relatedLine),
      new Promise<string>((resolve) => setTimeout(() => resolve(""), 4000)),
    ]);
  }
  catch { return ""; }
}
