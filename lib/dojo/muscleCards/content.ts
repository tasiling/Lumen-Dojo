// 教材內容的格式：內容本身只存在 Notion（DB14），程式裡只有格式與讀取方式。
// 這些紀錄只由匯入腳本寫入，和本人在卡上填寫的紀錄分開存，互不覆蓋。
import type { CardRef } from "../daoLinks/model";
import type { SectionKey } from "./model";

export const CONTENT_PREFIX = "行光肌肉教材-";
export const CONTENT_INDEX_TITLE = "行光肌肉教材索引-v1";
export const PATTERN_CONTENT_PREFIX = "行光姿勢型態教材-";
export const NOTE_PREFIX = "行光肌肉共用筆記-";
export const TOPIC_CONTENT_PREFIX = "行光修習主題內容-";
export const IMAGE_PREFIX = "行光教材圖片-";
export const NODE_PREFIX = "行光道藏節點-";
export const COPYRIGHT_NOTE = "教材截圖僅供自學，版權屬於出版社";

/** 教材內容的層：觸康健分頁只有本人填寫的欄位，不收教材內容。 */
export const CONTENT_LAYERS = ["know", "mmt", "posture", "use"] as const;
export type ContentLayer = typeof CONTENT_LAYERS[number];

/** 一段原樣保存的 Markdown。label 是群組卡裡那條肌肉的小節名稱；subtitle 是層小標括號裡的補充。 */
export type ContentBlock = { label?: string; subtitle?: string; markdown: string };
export type Annotation = { section: SectionKey; text: string };

export type CardContentRecord = {
  schema: 1;
  recordType: "muscle-content";
  owner: string;
  key: string;
  nameEn: string;
  source: string;
  /** 卡片最上方的說明（第一個層小標之前的文字、「相連的卡」、拆分說明）。 */
  intro: string;
  /** 群組卡的「整組」區塊。 */
  overview: string;
  layers: Partial<Record<ContentLayer, ContentBlock[]>>;
  annotations: Annotation[];
  hash: string;
};
export type PatternContentRecord = {
  schema: 1; recordType: "posture-pattern-content"; owner: string; id: string; nameEn: string; source: string; markdown: string; hash: string;
};
export type SharedNoteRecord = {
  schema: 1; recordType: "muscle-shared-note"; owner: string; id: string; title: string; source: string; markdown: string; hash: string;
};
export type TopicContentRecord = {
  schema: 1; recordType: "practice-topic-content"; owner: string; id: string; name: string; source: string; markdown: string; hash: string;
};
export type ImageRecord = {
  schema: 1; recordType: "textbook-image"; owner: string; id: string; file: string; page: number | null; label: string;
  layer: string; attachTo: CardRef[]; hash: string;
};
/** 道藏的群組與問題節點。成員連到節點，連結由成員清單推導。 */
export type NodeRecord = {
  schema: 1; recordType: "dao-node"; owner: string; kind: "group" | "problem"; id: string; name: string;
  members: CardRef[]; note: string; sourceNote: string; hash: string;
};

/** 共用筆記放在哪一層：「all」代表所有肌肉卡（以及型態卡，若 patterns 為真）。 */
export type NotePlacement = { id: string; title: string; layer: ContentLayer; cards: string[] | "all"; patterns: boolean };
export type IndexImage = { id: string; pageId: string; page: number | null; label: string; layer: string; attachTo: CardRef[] };

/** 匯入完成後寫入的索引：畫面用來判斷哪一層有內容、圖片掛在哪裡，不含教材文字。 */
export type ContentIndex = {
  schema: 1;
  recordType: "muscle-content-index";
  owner: string;
  cards: Record<string, { layers: ContentLayer[]; overview: boolean; annotations: SectionKey[] }>;
  patterns: Record<string, { tight: string[]; weak: string[]; weakLabel?: string; content: boolean }>;
  notes: NotePlacement[];
  images: IndexImage[];
  topics: string[];
  updatedAt: string;
};

export const IMAGE_LAYER_TO_SECTION: Record<string, ContentLayer | "pattern" | "topic"> = {
  "認識／位置": "know",
  "認識／怎麼摸到": "know",
  "認識／補充圖": "know",
  "測試／徒手肌力測試": "mmt",
  "姿勢型態卡": "pattern",
  "主題內容": "topic",
};

export function notesFor(index: ContentIndex | null, card: string): NotePlacement[] {
  return (index?.notes ?? []).filter((n) => n.cards === "all" || n.cards.includes(card));
}
export function imagesFor(index: ContentIndex | null, ref: CardRef): IndexImage[] {
  return (index?.images ?? []).filter((i) => i.attachTo.some((a) => a.kind === ref.kind && a.id === ref.id));
}
