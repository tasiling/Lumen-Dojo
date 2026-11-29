import "server-only";
import { basicLineMenuQuickReply, fetchLineImage, replyLineMessage, type LineWebhookEvent } from "../lineClipping";
import { addSankoPhoto, readPhotoMode, sanko, writePhotoMode, type SankoPhotoMode } from "./store";

const MODE_MINUTES = 30;
const quick = () => ({ items: [
  { type: "action" as const, action: { type: "message" as const, label: "結束收牌", text: "結束收牌" } },
  ...basicLineMenuQuickReply().items,
].slice(0, 13) });

/** 一批的名稱與日期，例如「回歸週 11/23–11/29」。 */
function batchLabel(data: Record<string, unknown>) {
  const days = Array.isArray(data.days) ? data.days as { date?: string }[] : [];
  const md = (iso?: string) => iso ? Number(iso.slice(5, 7)) + "/" + Number(iso.slice(8, 10)) : "";
  const first = days[0]?.date, last = days[days.length - 1]?.date;
  return [String(data.name ?? "日上三更"), first ? md(first) + "–" + md(last) : ""].filter(Boolean).join(" ");
}

export const isSankoStartCommand = (text: string) => ["日上三更收牌", "收牌"].includes(text.trim());
export const isSankoEndCommand = (text: string) => text.trim() === "結束收牌";

/** 「日上三更收牌」：網頁上已指定的那一批優先；沒有指定就收進最近修改的那一批。 */
export async function startSankoPhotoMode(replyToken: string) {
  const current = await readPhotoMode();
  let target: { id: string; label: string } | null = null;
  if (current) target = { id: current.batchId, label: current.label };
  else {
    const { batches } = await sanko.snapshot();
    const latest = batches.filter((b) => !b.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (latest) target = { id: latest.id, label: batchLabel(latest.data) };
  }
  if (!target) {
    await replyLineMessage(replyToken, "目前還沒有任何一批日上三更。請先在聊解室建立一批，再開始收牌。", basicLineMenuQuickReply());
    return;
  }
  const mode: SankoPhotoMode = { batchId: target.id, label: target.label, expiresAt: Date.now() + MODE_MINUTES * 60_000, count: current?.count ?? 0 };
  await writePhotoMode(mode);
  await replyLineMessage(replyToken, `日上三更收牌已開啟 ${MODE_MINUTES} 分鐘。接下來傳的照片會存進「${target.label}」，不會進入野採。傳完請按「結束收牌」。`, quick());
}

export async function endSankoPhotoMode(replyToken: string) {
  const current = await readPhotoMode();
  await writePhotoMode(null);
  await replyLineMessage(replyToken, current
    ? `已結束收牌。這次存進「${current.label}」的照片共 ${current.count} 張；之後的圖片會恢復原本的野採流程。`
    : "目前沒有開著的收牌模式；圖片會照原本的野採流程保存。", basicLineMenuQuickReply());
}

/** 收牌模式開著時接手 LINE 圖片；沒開就回傳 false，交給原本的流程。 */
export async function handleSankoImage(event: LineWebhookEvent): Promise<boolean> {
  const mode = await readPhotoMode();
  const messageId = event.message?.id ?? "";
  if (!mode || !messageId) return false;
  try {
    const image = await fetchLineImage(messageId);
    const ext = image.mimeType.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
    await addSankoPhoto(mode.batchId, { bytes: Buffer.from(image.bytes), mimeType: image.mimeType, filename: `sanko-${messageId}.${ext}` });
  } catch (error) {
    console.error("sanko photo failed", messageId, error instanceof Error ? error.message : String(error));
    await replyLineMessage(event.replyToken ?? "", `這張照片沒有存進「${mode.label}」，請再傳一次。`, quick());
    return true;
  }
  const next = { ...mode, count: mode.count + 1, expiresAt: Date.now() + MODE_MINUTES * 60_000 };
  await writePhotoMode(next);
  await replyLineMessage(event.replyToken ?? "", `已存進「${mode.label}」，這次收了 ${next.count} 張。`, quick());
  return true;
}
