import {normalizeCaptureContext,type CaptureContext} from "./captureContext";
import { IMAGE_TEXT_MAX_IMAGES, normalizeImageText, type CaptureImageText } from "./captureImageText";
import { normalizeVideoAnalysis, type VideoAnalysis } from "./videoAnalysis";
import { normalizeGlance } from "./forageGlance";
import {
  GUANGFA,
  GUANGXING,
  SPACES,
  SPACE_TO_SOURCE_TYPE,
  type DojoEntry,
  type GuangfaKey,
  type GuangxingKey,
  type Privacy,
  type SpaceKey,
  type TraceLevel,
  type TraceStatus,
} from "./constants";
import { ENGLISH_JOURNAL_TITLE_PREFIX } from "./englishJournal";
import { CONTEXT_ROOM_RESULT_TITLE_PREFIX } from "./contextRoomResult";
import { ENGLISH_IMAGE_TITLE_PREFIX } from "./englishImage";
import {
  CREATIVE_PRACTICE_TITLE_PREFIX,
  CREATIVE_ROLE_TITLE,
  MANIFESTATION_MILESTONE_TITLE_PREFIX,
} from "./manifestation";
import { KNOWLEDGE_CLAIM_TITLE_PREFIX } from "./knowledgeClaims";

export { ENGLISH_JOURNAL_TITLE_PREFIX };
export { CONTEXT_ROOM_RESULT_TITLE_PREFIX };
export { ENGLISH_IMAGE_TITLE_PREFIX };

export const DAILY_TITLE_PREFIX = "行光今日-";
export const BINGO_TITLE_PREFIX = "行光週盤-";
export const WEEKLY_TEMPLATE_LIBRARY_TITLE = "行光週盤範本庫-v2";
export const CALENDAR_TITLE_PREFIX = "行光行程-";
export const ENTRY_TITLE_PREFIX = "行光紀錄-";
export const CAPTURE_TITLE_PREFIX = "行光捕捉-";
export const LEARNING_TITLE_PREFIX = "行光修習-";
export const WEAVING_PROJECT_TITLE_PREFIX = "行光織光企劃-";
export const WEAVING_SHUTTLE_TITLE_PREFIX = "行光織光杼-";
export const WEAVING_WORK_TITLE_PREFIX = "行光作品緯線-";
export const LIAOJIE_PROJECT_TITLE_PREFIX = "行光聊解企劃-";
export const COMPLETION_TITLE_PREFIX = "行光作品成品-v1-";
export const LIAOJIE_TEXT_VARIANT_PREFIX = "行光聊解文字版本-v1-";
export const LIAOJIE_TEXT_VERSION_PREFIX = "行光聊解文字稿-v1-";
export const FORMAL_STATE_TITLE_PREFIXES = [
  '行光圖文稿-v1-', '行光圖文版本-v1-', '行光圖文成品-v1-', '行光短片稿-v1-', '行光短片版本-v1-', '行光短片成品-v1-','行光聲音稿-v1-','行光聲音版本-v1-','行光聲音成品-v1-','行光短漫稿-v1-','行光短漫版本-v1-','行光短漫成品-v1-','行光長片稿-v1-','行光長片版本-v1-','行光長片成品-v1-','行光作品發布紀錄-v1-',
  DAILY_TITLE_PREFIX,
  BINGO_TITLE_PREFIX,
  WEEKLY_TEMPLATE_LIBRARY_TITLE,
  "行光續排-",
  CALENDAR_TITLE_PREFIX,
  ENTRY_TITLE_PREFIX,
  // 心・情覺察是私人紀錄，不得出現在知識庫比對清單；前綴定義於 emotionAwareness.ts。
  "行光覺察-",
  CAPTURE_TITLE_PREFIX,
  LEARNING_TITLE_PREFIX,
  "行光修習底座-",
  WEAVING_PROJECT_TITLE_PREFIX,
  WEAVING_SHUTTLE_TITLE_PREFIX,
  WEAVING_WORK_TITLE_PREFIX,
  LIAOJIE_PROJECT_TITLE_PREFIX,
  COMPLETION_TITLE_PREFIX,
  LIAOJIE_TEXT_VARIANT_PREFIX,
  LIAOJIE_TEXT_VERSION_PREFIX,
  ENGLISH_JOURNAL_TITLE_PREFIX,
  CONTEXT_ROOM_RESULT_TITLE_PREFIX,
  ENGLISH_IMAGE_TITLE_PREFIX,
  CREATIVE_ROLE_TITLE,
  MANIFESTATION_MILESTONE_TITLE_PREFIX,
  CREATIVE_PRACTICE_TITLE_PREFIX,
  KNOWLEDGE_CLAIM_TITLE_PREFIX,
  "行光閱讀知識分類-v1-",
  "行光創作來源設定-v1-",
  "行光創作提案-v1-",
  "行光創作找題設定-v1-",
  "行光彈性選擇-",
] as const;

// Keep the dojo day anchored to Taipei time. The environment variable remains available
// for an intentional deployment-level override, while existing imports keep working.
export const DOJO_TIME_ZONE = process.env.NEXT_PUBLIC_DOJO_TIME_ZONE ?? "Asia/Taipei";
export const TAIPEI_TIME_ZONE = DOJO_TIME_ZONE;

export type DailyTaskCategory = "important" | "hobby" | "health";

export const DAILY_TASK_CATEGORIES: Record<
  DailyTaskCategory,
  { label: string; prompt: string }
> = {
  important: { label: "一件重要的事", prompt: "今天最值得完成的是什麼？" },
  hobby: { label: "一件喜歡的事", prompt: "留一點時間給真心喜歡的事。" },
  health: { label: "一件照顧自己的事", prompt: "身體今天需要什麼？" },
};

export type DailyTaskOrigin = {
  type: "bingo";
  weekStart: string;
  cellIndex: number;
};

export type DailyTask = {
  category: DailyTaskCategory;
  text: string;
  completed: boolean;
  completedAt: string | null;
  result: string;
  origin: DailyTaskOrigin | null;
};

export type DayLog = {
  context?: CaptureContext | null;
  id: string;
  time: string;
  text: string;
  createdAt: string;
};

export type EveningDepth = "light" | "medium" | "deep";
export type MorningDepth = EveningDepth;
export type ClosingDisposition = "carry" | "journal" | "pause";
export type EnglishTouchType = "input" | "output" | "vocabulary" | "transfer";

export const ENGLISH_TOUCH_TYPES: Record<
  EnglishTouchType,
  { label: string; examples: string }
> = {
  input: { label: "輸入", examples: "影片、閱讀、影集、遊戲" },
  output: { label: "輸出", examples: "自譯、口說、話題回答" },
  vocabulary: { label: "詞彙", examples: "VocabForge" },
  transfer: { label: "轉用", examples: "工作、課堂、生活" },
};

export type DailyRecord = {
  version: 2;
  date: string;
  morning: {
    depth: MorningDepth | null;
    intention: string;
    capacity: "low" | "medium" | "high" | null;
    selfNote: string;
    roleSnapshot: {
      id: string;
      title: string;
      traits: string[];
      note: string;
    } | null;
    roleMessageId: string | null;
    roleMessage: string;
    roleReply: string;
    // Legacy fields remain readable and writable so old journals never lose content.
    state: "低" | "穩" | "亮" | null;
    creativeState: string;
    gratitude: string;
    affirmation: string;
    futureJournal: string;
    startedAt: string | null;
  };
  tasks: Record<DailyTaskCategory, DailyTask>;
  englishRhythm: {
    touches: EnglishTouchType[];
    vocabForgeRounds: number;
    manualTouches?: EnglishTouchType[];
    manualRounds?: number;
    note: string;
    updatedAt: string | null;
  };
  daytime: {
    logs: DayLog[];
    note: string;
  };
  evening: {
    depth: EveningDepth | null;
    highlight: string;
    practiceReflection: string;
    block: string;
    insight: string;
    nextAction: string;
    disposition: ClosingDisposition | null;
    carryNote: string;
    carryToDate: string | null;
    carryResolvedAt: string | null;
    closedAt: string | null;
  };
  updatedAt: string;
};

export type BingoCell = {
  checklist?: { id: string; text: string; done: boolean }[];
  disposition?: "paused" | "cancelled";
  carriedFrom?: string;
  completionSources?: import("./practiceEvents/model").CompletionLedger;
  index: number;
  taskInstanceId: string | null;
  templateId: string | null;
  text: string;
  shortLabel: string;
  category: DailyTaskCategory | null;
  sourceType: "manual" | "routine" | "learning" | "reading" | "project" | "flexible";
  sourceId: string | null;
  learning: {
    trackKey: LearningTrackKey;
    templateKey: string;
    skill: string;
    path?: "practice" | "system";
    practiceType?: string;
  } | null;
  completion: {
    mode: "single" | "count" | "specified" | "free" | "checklist";
    target: number;
    progress: number;
    unit: string;
    requiresEvidence: boolean;
    criteria?: string;
  };
  evidenceNote: string;
  note: string;
  completed: boolean;
  completedAt: string | null;
  assignedDate: string | null;
  assignedCategory: DailyTaskCategory | null;
};

export type WeeklyBoard = {
  version: 1 | 2 | 3;
  weekStart: string;
  title: string;
  cells: BingoCell[];
  rules: {
    planningDay: 0;
    crossColorLines: boolean;
    minimumLineColors: 1 | 2;
  };
  colorsConfirmedAt: string | null;
  reflection: {
    brightSpot: string;
    adjustment: string;
    nextFocus: string;
  };
  removedTaskHistory: BingoCell[];
  completedLineIds: string[];
  archivedAt: string | null;
  updatedAt: string;
};

export type PersonalCalendarItem = {
  version: 1;
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  space: SpaceKey;
  kind: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

// 擷取只保留原始材料；後續由野採加上分類、知識關聯與去向。原文永遠不會被
// 摘要覆蓋。舊版曾把捕捉直接送進織光堂，normalizeCaptureEntry 會在讀取時以
// 非破壞方式轉成新版資料，不需要批次覆寫 DB-14。
export const CAPTURE_CATEGORIES = {
  tarot: "塔羅／靈性",
  psychology: "心理學／神經科學",
  english: "英文學習",
  massage: "按摩知識",
  yijing: "易經",
  ziwei: "紫微斗數",
  qimen: "奇門遁甲",
  social: "社群素材",
  learning: "學習心得",
  business: "商業／教練",
  reading: "書籍／文章",
  other: "其他",
} as const;

export type CaptureCategoryKey = keyof typeof CAPTURE_CATEGORIES;

// LINE 剪藏的「用途」與野採的主題分類分開保存。用途回答為什麼先留下這份
// 素材；category 仍由野採在整理時判斷它屬於哪個知識領域。
export const CAPTURE_CLIP_PURPOSES = {
  contentOpinion: "內容觀點",
  visualReference: "視覺參考",
  learningMaterial: "學習資料",
  researchLater: "待研究",
  saveFirst: "先收著",
} as const;

export type CaptureClipPurpose = keyof typeof CAPTURE_CLIP_PURPOSES;
export type CaptureOrigin = "manual" | "line";
export type CaptureSourceKind = "note" | "webpage" | "screenshot";

export type CaptureAttachment = {
  id: string;
  kind: "image";
  storage: "notion";
  blockId: string;
  filename: string;
  mimeType: string;
  sourceMessageId: string;
  createdAt: string;
};

/**
 * The Mac transcription of a clip's video or audio, written back from the transcription queue when it finishes.
 * `text` keeps paragraph breaks. `truncated` marks a transcript too long for the record; the queue holds the rest.
 */
/**
 * `text` is the speech recognition as it came back and is never overwritten. `tidy` is the corrected copy (簡轉繁 and
 * recognition fixes, never a summary); removing it returns to the uncorrected transcript.
 */
export type CaptureTranscript = { text: string; finishedAt: string; truncated: boolean; tidy?: import("./douyin/tidyText").TranscriptTidy };

export type CaptureClipMeta = {
  threadsPost?: import("./threadsReader").ThreadsPost;
  transcript?: CaptureTranscript;
  /** Text the owner asked AI to read from the attached images; joins the original only once confirmed. */
  imageText?: CaptureImageText;
  /** Storyboard, rhythm and techniques read from the video's key frames, only when the owner asked. */
  videoAnalysis?: VideoAnalysis;
  origin: CaptureOrigin;
  purpose: CaptureClipPurpose;
  sourceKind: CaptureSourceKind;
  platform: string;
  externalEventId: string;
  externalMessageId: string;
  awaitingScreenshotUntil: string | null;
  awaitingReflectionUntil: string | null;
  webPreview: {
    description: string;
    imageUrl: string;
    fetchedAt: string | null;
    status: "none" | "ready" | "partial" | "unavailable";
  };
  attachments: CaptureAttachment[];
};

export const CAPTURE_CONTENT_TYPES = {
  atomic: ["概念／原理", "一個可以獨立理解的概念、原理或事實主張"],
  method: ["方法／操作", "可以照著做的步驟、技巧或工作規則"],
  observation: ["觀察／經驗", "自己在實作或生活中實際觀察到的現象"],
  case: ["案例／事件", "一件可支持、反駁或說明主張的具體事件"],
  insight: ["個人洞見／推論", "經過思考後形成的解釋、判斷或新連接"],
  question: ["待解問題", "值得追查，但目前還沒有足夠答案的問題"],
  inspiration: ["創作靈感", "尚未成形，但值得保留的創作火花"],
  material: ["引用／參考素材", "原文、圖片或日後可能使用的參考資料"],
  affirmation: ["肯定句／自我定錨", "用來支持信念與自我認同的句子"],
  invocation: ["祈請詞／儀式文本", "作為儀式、定錨或引導使用的文字"],
} as const;

export type CaptureContentType = keyof typeof CAPTURE_CONTENT_TYPES;
export const CAPTURE_KNOWLEDGE_ORIGINS = {
  unknown: ["尚未確認", "還不知道這段內容應歸屬於誰"],
  direct_teaching: ["他人親自教導", "經理、老師、前輩或同事直接教我的內容"],
  self_observation: ["個人觀察／實作", "自己親身做過、看見或記錄到的經驗"],
  published_source: ["書籍／文章／影片", "可回到作者與原始出版內容"],
  conversation_feedback: ["對話／回饋", "顧客、同事或他人在具體情境中的說法"],
  ai_candidate: ["AI 候選", "AI 提出的摘要或想法，仍需人工核對與採用"],
} as const;
export type CaptureKnowledgeOrigin = keyof typeof CAPTURE_KNOWLEDGE_ORIGINS;
export type CaptureStatus = "pending" | "adopted" | "faded";
export type CaptureProcessingDepth = "raw" | "light" | "deep";
export type CreativeMaturity = "C0" | "C1" | "C2" | "C3";
export type SourceKnowledgeMaturity = "K0" | "K1";
export type CaptureLlmMaterialUse = "disabled" | "inspiration_only";
export type CaptureDestination = "practice" | "weaving" | "dao";
export type LearningTrackKey = "english" | "massage" | "yijing" | "ziwei" | "qimen";
export type KnowledgeRelation = "supports" | "extends" | "contradicts" | "example" | "question";

export const KNOWLEDGE_RELATIONS: Record<KnowledgeRelation, string> = {
  supports: "支持",
  extends: "延伸",
  contradicts: "矛盾",
  example: "案例",
  question: "待解問題",
};

export type CaptureKnowledgeLink = {
  id: string;
  label: string;
  relation: KnowledgeRelation;
};

// inspiration 僅為舊資料相容值；新關聯統一使用下列五種語意關係。
export type CaptureClaimRelation = "source" | KnowledgeRelation | "inspiration";

export type CaptureClaimRef = {
  claimId: string;
  relation: CaptureClaimRelation;
};

export const WEAVING_OUTPUT_TYPES = {
  article: "文章",
  carousel: "IG 圖文卡",
  shortVideo: "短影音",
  longVideo: "長影片",
  script: "講稿／腳本",
  lesson: "教學內容／練習單",
} as const;

export type WeavingOutputType = keyof typeof WEAVING_OUTPUT_TYPES;
export type WeavingProductionStatus = "ready" | "outline" | "draft" | "revision" | "completed";

export type CaptureWeavingState = {
  outputType: WeavingOutputType | null;
  projectTitle: string;
  status: WeavingProductionStatus;
  productionNote: string;
  outputUrl: string;
};

export type CaptureExplorationRecord = {
  id: string;
  clientRecordId: string;
  source: "manual" | "gpt_import";
  thoughts: string;
  keyFinding: string;
  openQuestions: string;
  createdAt: string;
  updatedAt: string;
};

export type CaptureEntry = {
  version: 2;
  recordType: "capture-entry";
  id: string;
  title: string;
  category: CaptureCategoryKey | null;
  excerpt: string;
  note: string;
  sourceUrl: string;
  clip: CaptureClipMeta;
  status: CaptureStatus;
  processingDepth: CaptureProcessingDepth;
  creativeMaturity: CreativeMaturity;
  sourceKnowledgeMaturity: SourceKnowledgeMaturity;
  sourceLocator: string;
  claimRefs: CaptureClaimRef[];
  llmMaterialUse: CaptureLlmMaterialUse;
  knowledgeOrigin: CaptureKnowledgeOrigin;
  contentType: CaptureContentType | null;
  forageSummary: string;
  forageReason: string;
  /** 翻閱卡：AI 從原文逐字挑出的重點句與主題標籤。見 forageGlance.ts。 */
  glance?: import("./forageGlance").CaptureGlance;
  explorationRecords: CaptureExplorationRecord[];
  knowledgeLinks: CaptureKnowledgeLink[];
  learningTracks: LearningTrackKey[];
  learningItemIds?: string[];
  unresolvedLearningRefs?: string[];
  destinations: CaptureDestination[];
  pinned: boolean;
  capturedAt: string;
  fadedAt: string | null;
  sentToPracticeAt: string | null;
  sentToWeavingAt: string | null;
  weaving: CaptureWeavingState;
  updatedAt: string;
};

export type FormalCaptureContent = Omit<CaptureEntry, "id">;

export type FormalEntryContent = Omit<DojoEntry, "id"> & {
  version: 1;
  recordType: "dojo-entry";
  createdAt: string;
  updatedAt: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && DATE_RE.test(value);
}

export function taipeiTodayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DOJO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function dateTitleKey(dateISO: string): string {
  return dateISO.replace(/-/g, "");
}

export function dailyRecordTitle(dateISO: string): string {
  return `${DAILY_TITLE_PREFIX}${dateTitleKey(dateISO)}`;
}

export function bingoRecordTitle(weekStart: string): string {
  return `${BINGO_TITLE_PREFIX}${dateTitleKey(weekStart)}`;
}

export function calendarRecordTitle(dateISO: string, nonce: string): string {
  return `${CALENDAR_TITLE_PREFIX}${dateTitleKey(dateISO)}-${nonce}`;
}

export function entryRecordTitle(nonce: string): string {
  return `${ENTRY_TITLE_PREFIX}${nonce}`;
}

export function captureRecordTitle(nonce: string): string {
  return `${CAPTURE_TITLE_PREFIX}${nonce}`;
}

export function monthTitleKey(prefix: string, yearMonth: string): string {
  return `${prefix}${yearMonth.replace(/-/g, "")}`;
}

export function mondayOf(dateISO: string): string {
  const date = new Date(`${dateISO}T12:00:00+08:00`);
  const weekday = date.getUTCDay();
  const distance = weekday === 0 ? 6 : weekday - 1;
  date.setUTCDate(date.getUTCDate() - distance);
  return date.toISOString().slice(0, 10);
}

export function addCalendarDays(dateISO: string, days: number): string {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function emptyTask(category: DailyTaskCategory): DailyTask {
  return {
    category,
    text: "",
    completed: false,
    completedAt: null,
    result: "",
    origin: null,
  };
}

export function emptyDailyRecord(date = taipeiTodayISO()): DailyRecord {
  return {
    version: 2,
    date,
    morning: {
      depth: null,
      intention: "",
      capacity: null,
      selfNote: "",
      roleSnapshot: null,
      roleMessageId: null,
      roleMessage: "",
      roleReply: "",
      state: null,
      creativeState: "",
      gratitude: "",
      affirmation: "",
      futureJournal: "",
      startedAt: null,
    },
    tasks: {
      important: emptyTask("important"),
      hobby: emptyTask("hobby"),
      health: emptyTask("health"),
    },
    englishRhythm: { touches: [], vocabForgeRounds: 0, note: "", updatedAt: null },
    daytime: { logs: [], note: "" },
    evening: {
      depth: null,
      highlight: "",
      practiceReflection: "",
      block: "",
      insight: "",
      nextAction: "",
      disposition: null,
      carryNote: "",
      carryToDate: null,
      carryResolvedAt: null,
      closedAt: null,
    },
    updatedAt: new Date().toISOString(),
  };
}

function normalizeOrigin(value: unknown): DailyTaskOrigin | null {
  if (!value || typeof value !== "object") return null;
  const origin = value as Partial<DailyTaskOrigin>;
  if (
    origin.type !== "bingo" ||
    !isDate(origin.weekStart) ||
    typeof origin.cellIndex !== "number" ||
    origin.cellIndex < 0 ||
    origin.cellIndex > 24
  ) {
    return null;
  }
  return { type: "bingo", weekStart: origin.weekStart, cellIndex: origin.cellIndex };
}

function normalizeTask(value: unknown, category: DailyTaskCategory): DailyTask {
  const task = value && typeof value === "object" ? (value as Partial<DailyTask>) : {};
  return {
    category,
    text: stringValue(task.text).slice(0, 300),
    completed: Boolean(task.completed),
    completedAt: nullableString(task.completedAt),
    result: stringValue(task.result).slice(0, 1000),
    origin: normalizeOrigin(task.origin),
  };
}

export function normalizeDailyRecord(value: unknown, expectedDate: string): DailyRecord {
  const source = value && typeof value === "object" ? (value as Partial<DailyRecord>) : {};
  const base = emptyDailyRecord(expectedDate);
  const morning = source.morning && typeof source.morning === "object" ? source.morning : base.morning;
  const daytime = source.daytime && typeof source.daytime === "object" ? source.daytime : base.daytime;
  const evening = source.evening && typeof source.evening === "object" ? source.evening : base.evening;
  const tasks = source.tasks && typeof source.tasks === "object" ? source.tasks : base.tasks;
  const englishRhythm = source.englishRhythm && typeof source.englishRhythm === "object"
    ? source.englishRhythm
    : base.englishRhythm;
  const vocabForgeRounds = Math.max(0, Math.min(999, Math.round(Number(englishRhythm.vocabForgeRounds) || 0)));
  const englishTouches = Array.isArray(englishRhythm.touches)
    ? Array.from(new Set(englishRhythm.touches.filter(
        (item): item is EnglishTouchType =>
          item === "input" || item === "output" || item === "vocabulary" || item === "transfer"
      )))
    : [];
  if (vocabForgeRounds > 0 && !englishTouches.includes("vocabulary")) englishTouches.push("vocabulary");
  const state = morning.state === "低" || morning.state === "穩" || morning.state === "亮" ? morning.state : null;
  const capacity = morning.capacity === "low" || morning.capacity === "medium" || morning.capacity === "high"
    ? morning.capacity
    : state === "低" ? "low" : state === "穩" ? "medium" : state === "亮" ? "high" : null;
  const rawRoleSnapshot = morning.roleSnapshot && typeof morning.roleSnapshot === "object"
    ? morning.roleSnapshot as { id?: unknown; title?: unknown; traits?: unknown; note?: unknown }
    : null;
  const roleSnapshot = rawRoleSnapshot && stringValue(rawRoleSnapshot.title).trim()
    ? {
        id: stringValue(rawRoleSnapshot.id, "primary").slice(0, 120),
        title: stringValue(rawRoleSnapshot.title).slice(0, 160),
        traits: Array.isArray(rawRoleSnapshot.traits)
          ? rawRoleSnapshot.traits.map((item) => stringValue(item).trim().slice(0, 40)).filter(Boolean).slice(0, 3)
          : [],
        note: stringValue(rawRoleSnapshot.note).slice(0, 1000),
      }
    : null;
  const explicitMorningDepth = morning.depth === "light" || morning.depth === "medium" || morning.depth === "deep"
    ? morning.depth
    : null;
  const legacyMorningDepth: MorningDepth | null = stringValue(morning.futureJournal).trim()
    ? "deep"
    : stringValue(morning.gratitude).trim() || stringValue(morning.affirmation).trim()
      ? "medium"
      : nullableString(morning.startedAt)
        ? "light"
        : null;
  const depth = evening.depth === "light" || evening.depth === "medium" || evening.depth === "deep" ? evening.depth : null;
  const disposition =
    evening.disposition === "carry" || evening.disposition === "journal" || evening.disposition === "pause"
      ? evening.disposition
      : null;

  const logs = Array.isArray(daytime.logs)
    ? daytime.logs
        .map((item) => {
          const log = item && typeof item === "object" ? (item as Partial<DayLog>) : {};
          const text = stringValue(log.text).trim().slice(0, 1000);
          if (!text) return null;
          return {
            id: stringValue(log.id, crypto.randomUUID()),
            time: TIME_RE.test(stringValue(log.time)) ? stringValue(log.time) : "",
            text,
            context: normalizeCaptureContext(log.context),
            createdAt: stringValue(log.createdAt, new Date().toISOString()),
          } satisfies DayLog;
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, 100)
    : [];

  return {
    version: 2,
    date: expectedDate,
    morning: {
      depth: explicitMorningDepth ?? legacyMorningDepth,
      intention: stringValue(morning.intention).slice(0, 1000),
      capacity,
      selfNote: stringValue(morning.selfNote).slice(0, 2000),
      roleSnapshot,
      roleMessageId: nullableString(morning.roleMessageId),
      roleMessage: stringValue(morning.roleMessage).slice(0, 1000),
      roleReply: stringValue(morning.roleReply).slice(0, 1000),
      state,
      creativeState: stringValue(morning.creativeState).slice(0, 1000),
      gratitude: stringValue(morning.gratitude).slice(0, 3000),
      affirmation: stringValue(morning.affirmation).slice(0, 2000),
      futureJournal: stringValue(morning.futureJournal).slice(0, 5000),
      startedAt: nullableString(morning.startedAt),
    },
    tasks: {
      important: normalizeTask(tasks.important, "important"),
      hobby: normalizeTask(tasks.hobby, "hobby"),
      health: normalizeTask(tasks.health, "health"),
    },
    englishRhythm: {
      touches: englishTouches.slice(0, 4),
      ...(Array.isArray(englishRhythm.manualTouches)?{manualTouches:englishRhythm.manualTouches.filter(t=>["input","output","vocabulary","transfer"].includes(t))}:{}),
      ...(typeof englishRhythm.manualRounds==="number"?{manualRounds:Math.max(0,Math.min(999,englishRhythm.manualRounds))}:{}),
      vocabForgeRounds,
      note: stringValue(englishRhythm.note).slice(0, 1000),
      updatedAt: nullableString(englishRhythm.updatedAt),
    },
    daytime: { logs, note: stringValue(daytime.note).slice(0, 10000) },
    evening: {
      depth,
      highlight: stringValue(evening.highlight).slice(0, 3000),
      practiceReflection: stringValue(evening.practiceReflection).slice(0, 3000),
      block: stringValue(evening.block).slice(0, 3000),
      insight: stringValue(evening.insight).slice(0, 3000),
      nextAction: stringValue(evening.nextAction).slice(0, 1000),
      disposition,
      carryNote: stringValue(evening.carryNote).slice(0, 2000),
      carryToDate: isDate(evening.carryToDate) ? evening.carryToDate : null,
      carryResolvedAt: nullableString(evening.carryResolvedAt),
      closedAt: nullableString(evening.closedAt),
    },
    updatedAt: new Date().toISOString(),
  };
}

export function emptyBingoCell(index: number, weekStart: string): BingoCell {
  return {
    index,
    taskInstanceId: index === 12 ? `free:${weekStart}` : null,
    templateId: null,
    text: index === 12 ? "自在格" : "",
    shortLabel: "",
    category: null,
    sourceType: "manual",
    sourceId: null,
    learning: null,
    completion: { mode: "single", target: 1, progress: index === 12 ? 1 : 0, unit: "次", requiresEvidence: false, criteria: "" },
    evidenceNote: "",
    note: "",
    completed: index === 12,
    completedAt: index === 12 ? weekStart : null,
    assignedDate: null,
    assignedCategory: null,
  };
}

export function emptyWeeklyBoard(weekStart: string): WeeklyBoard {
  return {
    version: 3,
    weekStart,
    title: "本週行光盤",
    cells: Array.from({ length: 25 }, (_, index) => emptyBingoCell(index, weekStart)),
    rules: { planningDay: 0, crossColorLines: true, minimumLineColors: 1 },
    colorsConfirmedAt: null,
    reflection: { brightSpot: "", adjustment: "", nextFocus: "" },
    removedTaskHistory: [],
    completedLineIds: [],
    archivedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeWeeklyBoard(value: unknown, expectedWeekStart: string): WeeklyBoard {
  const source = value && typeof value === "object" ? (value as Partial<WeeklyBoard>) : {};
  const base = emptyWeeklyBoard(expectedWeekStart);
  const isVersionTwo = source.version === 2 || source.version === 3;
  const isVersionThree = source.version === 3;
  const incoming = Array.isArray(source.cells) ? source.cells : [];
  const byIndex = new Map<number, Partial<BingoCell>>();
  for (const cell of incoming) {
    if (cell && typeof cell === "object" && typeof cell.index === "number") byIndex.set(cell.index, cell);
  }
  const cells = base.cells.map((fallback) => {
    if (fallback.index === 12) return fallback;
    const cell = byIndex.get(fallback.index) ?? {};
    const category =
      cell.category === "important" || cell.category === "hobby" || cell.category === "health"
        ? cell.category
        : cell.assignedCategory === "important" || cell.assignedCategory === "hobby" || cell.assignedCategory === "health"
          ? cell.assignedCategory
        : null;
    const sourceType: BingoCell["sourceType"] =
      cell.sourceType === "routine" || cell.sourceType === "learning" || cell.sourceType === "reading" || cell.sourceType === "project" || cell.sourceType === "flexible"
        ? cell.sourceType
        : "manual";
    const learningSource = cell.learning && typeof cell.learning === "object" ? cell.learning : null;
    const learning = learningSource &&
      (learningSource.trackKey === "english" || learningSource.trackKey === "massage" || learningSource.trackKey === "yijing" || learningSource.trackKey === "ziwei" || learningSource.trackKey === "qimen")
      ? {
          trackKey: learningSource.trackKey,
          templateKey: stringValue(learningSource.templateKey).slice(0, 100),
          skill: stringValue(learningSource.skill).slice(0, 100),
          path: learningSource.path === "system" ? "system" as const : "practice" as const,
          practiceType: stringValue(learningSource.practiceType).slice(0, 100) || undefined,
        }
      : null;
    const completionSource = cell.completion && typeof cell.completion === "object" ? cell.completion : null;
    const mode: BingoCell["completion"]["mode"] =
      completionSource?.mode === "checklist" || completionSource?.mode === "count" || completionSource?.mode === "specified" || completionSource?.mode === "free"
        ? completionSource.mode
        : "single";
    const checklist = Array.isArray(cell.checklist) ? cell.checklist.filter(item=>item&&typeof item.text==="string"&&item.text.trim()).slice(0,24).map((item,i)=>({id:String(item.id||`item-${i}`).slice(0,100),text:item.text.trim().slice(0,300),done:Boolean(item.done)})) : [];
    const target = mode==="checklist" ? Math.max(1,checklist.length) : Math.max(1, Math.min(99, Math.round(Number(completionSource?.target) || 1)));
    const legacyProgress = cell.completed ? target : 0;
    const progress = mode==="checklist" ? checklist.filter(item=>item.done).length : Math.max(0, Math.min(target, Math.round(Number(completionSource?.progress) || legacyProgress)));
    return {
      index: fallback.index,
      completionSources: cell.completionSources,
      checklist,
      disposition: cell.disposition==="paused"||cell.disposition==="cancelled"?cell.disposition:undefined,
      carriedFrom: nullableString(cell.carriedFrom)||undefined,
      taskInstanceId: nullableString(cell.taskInstanceId) ?? (stringValue(cell.text).trim() ? `legacy:${expectedWeekStart}:${fallback.index}` : null),
      templateId: nullableString(cell.templateId),
      text: stringValue(cell.text).slice(0, 300),
      shortLabel: stringValue(cell.shortLabel).slice(0, 12),
      category,
      sourceType,
      sourceId: nullableString(cell.sourceId),
      learning,
      completion: {
        mode,
        target,
        progress,
        unit: stringValue(completionSource?.unit, "次").slice(0, 20),
        requiresEvidence: Boolean(completionSource?.requiresEvidence),
        criteria: stringValue(completionSource?.criteria).slice(0, 1000),
      },
      evidenceNote: stringValue(cell.evidenceNote).slice(0, 2000),
      note: stringValue(cell.note).slice(0, 2000),
      completed: progress >= target,
      completedAt: nullableString(cell.completedAt),
      assignedDate: isDate(cell.assignedDate) ? cell.assignedDate : null,
      assignedCategory:
        cell.assignedCategory === "important" || cell.assignedCategory === "hobby" || cell.assignedCategory === "health"
          ? cell.assignedCategory
          : null,
    };
  });
  const reflection = source.reflection && typeof source.reflection === "object" ? source.reflection : base.reflection;
  return {
    version: isVersionThree ? 3 : isVersionTwo ? 2 : 1,
    weekStart: expectedWeekStart,
    title: stringValue(source.title, base.title).slice(0, 200),
    cells,
    rules: {
      planningDay: 0,
      crossColorLines: isVersionTwo ? source.rules?.crossColorLines !== false : false,
      minimumLineColors: isVersionThree ? 1 : 2,
    },
    colorsConfirmedAt: nullableString(source.colorsConfirmedAt),
    reflection: {
      brightSpot: stringValue(reflection.brightSpot).slice(0, 3000),
      adjustment: stringValue(reflection.adjustment).slice(0, 3000),
      nextFocus: stringValue(reflection.nextFocus).slice(0, 3000),
    },
    removedTaskHistory: Array.isArray(source.removedTaskHistory)
      ? source.removedTaskHistory.filter((cell): cell is BingoCell => Boolean(cell && typeof cell === "object")).slice(-100)
      : [],
    completedLineIds: Array.isArray(source.completedLineIds)
      ? source.completedLineIds.filter((id): id is string => typeof id === "string").slice(0, 12)
      : [],
    archivedAt: nullableString(source.archivedAt),
    updatedAt: new Date().toISOString(),
  };
}

export const BINGO_LINES = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
] as const;

export function completedBingoLines(board: WeeklyBoard): number {
  return completedBingoLineIds(board).length;
}

export function completedBingoLineIds(board: WeeklyBoard): string[] {
  const done = new Set(board.cells.filter((cell) => cell.completed).map((cell) => cell.index));
  return BINGO_LINES.flatMap((line, lineIndex) => {
    if (!line.every((index) => done.has(index))) return [];
    if (!board.rules.crossColorLines) return [`line-${lineIndex}`];
    const colors = new Set(
      line.flatMap((index) => {
        if (index === 12) return [];
        const category = board.cells[index]?.category;
        return category ? [category] : [];
      })
    );
    return colors.size >= board.rules.minimumLineColors ? [`line-${lineIndex}`] : [];
  });
}

function isSpace(value: unknown): value is SpaceKey {
  return typeof value === "string" && value in SPACES;
}

export function normalizeCalendarItem(
  value: unknown,
  params: { id: string; createdAt?: string }
): PersonalCalendarItem | null {
  const source = value && typeof value === "object" ? (value as Partial<PersonalCalendarItem>) : {};
  const title = stringValue(source.title).trim().slice(0, 300);
  if (!title || !isDate(source.date)) return null;
  const space = isSpace(source.space) ? source.space : "practice";
  const now = new Date().toISOString();
  return {
    version: 1,
    id: params.id,
    title,
    date: source.date,
    startTime: TIME_RE.test(stringValue(source.startTime)) ? stringValue(source.startTime) : "",
    endTime: TIME_RE.test(stringValue(source.endTime)) ? stringValue(source.endTime) : "",
    space,
    kind: stringValue(source.kind, "行程").slice(0, 100),
    note: stringValue(source.note).slice(0, 3000),
    createdAt: params.createdAt ?? stringValue(source.createdAt, now),
    updatedAt: now,
  };
}

function validChoice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return typeof value === "string" && choices.includes(value as T) ? (value as T) : fallback;
}

function isoDateTime(value: unknown, fallback: string): string {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return fallback;
  return new Date(value).toISOString();
}

export function isValidCaptureSourceUrl(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return true;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizedCaptureSourceUrl(value: unknown): string {
  if (!isValidCaptureSourceUrl(value) || typeof value !== "string" || !value.trim()) return "";
  return new URL(value.trim()).toString().slice(0, 2000);
}

function normalizedTidy(value: unknown): NonNullable<CaptureTranscript["tidy"]> | null {
  if (!value || typeof value !== "object") return null;
  const tidy = value as Record<string, unknown>;
  const state = tidy.state === "done" || tidy.state === "failed" || tidy.state === "skipped" ? tidy.state : null;
  if (!state || typeof tidy.text !== "string" || !tidy.text.trim()) return null;
  return {
    text: tidy.text.slice(0, 100000), at: stringValue(tidy.at).slice(0, 40), model: stringValue(tidy.model).slice(0, 100),
    changes: Number.isSafeInteger(tidy.changes) && (tidy.changes as number) >= 0 ? tidy.changes as number : 0, state,
    reverted: Array.isArray(tidy.reverted) ? tidy.reverted.filter((n): n is number => Number.isSafeInteger(n) && n > 0).slice(0, 5000) : [],
  };
}

export function normalizeCaptureEntry(
  value: unknown,
  params: { id: string; capturedAt?: string; touch?: boolean }
): CaptureEntry | null {
  const source = value && typeof value === "object" ? (value as Partial<CaptureEntry>) : {};
  const title = stringValue(source.title).trim().slice(0, 300);
  if (!title) return null;

  const now = new Date().toISOString();
  const category =
    typeof source.category === "string" && source.category in CAPTURE_CATEGORIES
      ? (source.category as CaptureCategoryKey)
      : null;
  const contentType =
    typeof source.contentType === "string" && source.contentType in CAPTURE_CONTENT_TYPES
      ? (source.contentType as CaptureContentType)
      : null;
  const sourceClip = source.clip && typeof source.clip === "object"
    ? source.clip as Partial<CaptureClipMeta>
    : {};
  const clipPurpose: CaptureClipPurpose =
    typeof sourceClip.purpose === "string" && sourceClip.purpose in CAPTURE_CLIP_PURPOSES
      ? sourceClip.purpose as CaptureClipPurpose
      : "saveFirst";
  const clipOrigin: CaptureOrigin = sourceClip.origin === "line" ? "line" : "manual";
  const sourceKind: CaptureSourceKind =
    sourceClip.sourceKind === "webpage" || sourceClip.sourceKind === "screenshot"
      ? sourceClip.sourceKind
      : "note";
  const sourceWebPreview = sourceClip.webPreview && typeof sourceClip.webPreview === "object"
    ? sourceClip.webPreview as Partial<CaptureClipMeta["webPreview"]>
    : {};
  const webPreviewStatus: CaptureClipMeta["webPreview"]["status"] =
    sourceWebPreview.status === "ready" || sourceWebPreview.status === "partial" || sourceWebPreview.status === "unavailable"
      ? sourceWebPreview.status
      : "none";
  const attachments: CaptureAttachment[] = Array.isArray(sourceClip.attachments)
    ? sourceClip.attachments.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const attachment = item as Partial<CaptureAttachment>;
        const blockId = stringValue(attachment.blockId).trim().slice(0, 100);
        if (!blockId) return [];
        return [{
          id: stringValue(attachment.id, blockId).trim().slice(0, 100),
          kind: "image" as const,
          storage: "notion" as const,
          blockId,
          filename: stringValue(attachment.filename, "line-screenshot.jpg").trim().slice(0, 240),
          mimeType: stringValue(attachment.mimeType, "image/jpeg").trim().slice(0, 100),
          sourceMessageId: stringValue(attachment.sourceMessageId).trim().slice(0, 200),
          createdAt: isoDateTime(attachment.createdAt, now),
        }];
      }).slice(0, IMAGE_TEXT_MAX_IMAGES)
    : [];
  const explorationRecords: CaptureExplorationRecord[] = Array.isArray(source.explorationRecords)
    ? source.explorationRecords.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const record = item as Partial<CaptureExplorationRecord>;
        const thoughts = stringValue(record.thoughts).trim().slice(0, 6000);
        const keyFinding = stringValue(record.keyFinding).trim().slice(0, 3000);
        const openQuestions = stringValue(record.openQuestions).trim().slice(0, 3000);
        if (!thoughts && !keyFinding && !openQuestions) return [];
        const createdAt = isoDateTime(record.createdAt, now);
        return [{
          id: stringValue(record.id, crypto.randomUUID()).trim().slice(0, 100),
          clientRecordId: stringValue(record.clientRecordId, record.id).trim().slice(0, 100),
          source: record.source === "gpt_import" ? "gpt_import" as const : "manual" as const,
          thoughts,
          keyFinding,
          openQuestions,
          createdAt,
          updatedAt: isoDateTime(record.updatedAt, createdAt),
        }];
      }).filter((record, index, records) => records.findIndex((other) =>
        (record.clientRecordId && other.clientRecordId === record.clientRecordId) || other.id === record.id
      ) === index).slice(0, 100)
    : [];
  const legacyStatus = (source as { status?: string }).status;
  const isLegacy = (source as { version?: number }).version !== 2;
  const legacyWeavingNote = stringValue((source as { weavingNote?: unknown }).weavingNote).trim();
  const legacyPrepared = isLegacy && (legacyStatus === "woven" || Boolean(contentType) || Boolean(legacyWeavingNote));
  const capturedAt = params.capturedAt ?? isoDateTime(source.capturedAt, now);
  const legacyWovenAt = (source as { wovenAt?: unknown }).wovenAt;
  const sentToWeavingAt = source.sentToWeavingAt
    ? isoDateTime(source.sentToWeavingAt, now)
    : legacyWovenAt
      ? isoDateTime(legacyWovenAt, now)
      : legacyPrepared
        ? isoDateTime(source.updatedAt, capturedAt)
      : null;
  const processingDepth: CaptureProcessingDepth =
    source.processingDepth === "light" || source.processingDepth === "deep"
      ? source.processingDepth
      : legacyPrepared
        ? (contentType || legacyWeavingNote ? "deep" : "light")
        : "raw";
  const creativeMaturity: CreativeMaturity =
    source.creativeMaturity === "C1" || source.creativeMaturity === "C2" || source.creativeMaturity === "C3"
      ? source.creativeMaturity
      : processingDepth === "raw" ? "C0" : "C1";
  const sourceKnowledgeMaturity: SourceKnowledgeMaturity = source.sourceKnowledgeMaturity === "K1" ? "K1" : "K0";
  const knowledgeOrigin: CaptureKnowledgeOrigin =
    typeof source.knowledgeOrigin === "string" && source.knowledgeOrigin in CAPTURE_KNOWLEDGE_ORIGINS
      ? source.knowledgeOrigin as CaptureKnowledgeOrigin
      : "unknown";
  const destinations = Array.isArray(source.destinations)
    ? source.destinations.filter((item): item is CaptureDestination =>
        item === "practice" || item === "weaving" || item === "dao")
    : [];
  if (legacyPrepared && !destinations.includes("weaving")) destinations.push("weaving");
  const learningTracks = Array.isArray(source.learningTracks)
    ? source.learningTracks.filter((item): item is LearningTrackKey =>
        item === "english" || item === "massage" || item === "yijing" || item === "ziwei" || item === "qimen")
    : [];
  const knowledgeLinks = Array.isArray(source.knowledgeLinks)
    ? source.knowledgeLinks.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const link = item as Partial<CaptureKnowledgeLink>;
        const label = stringValue(link.label).trim().slice(0, 120);
        const relation: KnowledgeRelation =
          link.relation === "supports" || link.relation === "contradicts" || link.relation === "example" || link.relation === "question"
            ? link.relation
            : "extends";
        return label ? [{ id: stringValue(link.id, crypto.randomUUID()), label, relation }] : [];
      }).slice(0, 30)
    : [];
  const claimRefs = Array.isArray(source.claimRefs)
    ? source.claimRefs.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const ref = item as Partial<CaptureClaimRef>;
        const claimId = stringValue(ref.claimId).trim().slice(0, 300);
        const rawRelation = typeof ref.relation === "string" ? ref.relation : "source";
        const relation: CaptureClaimRelation = rawRelation === "inspiration"
          ? "extends"
          : rawRelation === "supports" || rawRelation === "extends" || rawRelation === "contradicts" || rawRelation === "example" || rawRelation === "question"
            ? rawRelation
            : "source";
        return claimId ? [{ claimId, relation }] : [];
      }).filter((ref, index, refs) => refs.findIndex((other) => other.claimId === ref.claimId && other.relation === ref.relation) === index).slice(0, 30)
    : [];
  const sourceWeaving: Partial<CaptureWeavingState> = source.weaving && typeof source.weaving === "object" ? source.weaving : {};
  const outputType = typeof sourceWeaving.outputType === "string" && sourceWeaving.outputType in WEAVING_OUTPUT_TYPES
    ? sourceWeaving.outputType as WeavingOutputType
    : null;
  const productionStatus: WeavingProductionStatus =
    sourceWeaving.status === "outline" || sourceWeaving.status === "draft" || sourceWeaving.status === "revision" || sourceWeaving.status === "completed"
      ? sourceWeaving.status
      : "ready";
  const sourceStatus: CaptureStatus = legacyPrepared
    ? "adopted"
    : source.status === "adopted" || source.status === "faded" ? source.status : "pending";
  const lastActivityAt = isoDateTime(source.updatedAt, capturedAt);
  const inactiveDays = Math.floor((new Date(now).getTime() - new Date(lastActivityAt).getTime()) / 86_400_000);
  const shouldFade = sourceStatus === "pending" && processingDepth === "raw" && destinations.length === 0 && !source.pinned && inactiveDays >= 30;
  const status: CaptureStatus = shouldFade ? "faded" : sourceStatus;
  const fadedAt = status === "faded"
    ? (source.fadedAt ? isoDateTime(source.fadedAt, now) : new Date(new Date(lastActivityAt).getTime() + 30 * 86_400_000).toISOString())
    : null;

  return {
    version: 2,
    recordType: "capture-entry",
    id: params.id,
    title,
    category,
    excerpt: stringValue(source.excerpt).trim().slice(0, 12000),
    note: stringValue(source.note).trim().slice(0, 3000),
    sourceUrl: normalizedCaptureSourceUrl(source.sourceUrl),
    clip: {
      origin: clipOrigin,
      purpose: clipPurpose,
      sourceKind,
      ...(sourceClip.threadsPost && typeof sourceClip.threadsPost.text === "string" && sourceClip.threadsPost.text.trim()
        ? { threadsPost: { text: sourceClip.threadsPost.text.slice(0, 12000), canonicalUrl: normalizedCaptureSourceUrl(sourceClip.threadsPost.canonicalUrl), partial: sourceClip.threadsPost.partial === true } } : {}),
      ...(sourceClip.transcript && typeof sourceClip.transcript.text === "string" && sourceClip.transcript.text.trim()
        ? { transcript: {
            text: sourceClip.transcript.text.slice(0, 100000),
            finishedAt: stringValue(sourceClip.transcript.finishedAt).slice(0, 40),
            truncated: sourceClip.transcript.truncated === true || sourceClip.transcript.text.length > 100000,
            ...((tidy) => tidy ? { tidy } : {})(normalizedTidy(sourceClip.transcript.tidy)),
          } } : {}),
      ...((imageText) => imageText ? { imageText } : {})(normalizeImageText(sourceClip.imageText, attachments.map((attachment) => attachment.id))),
      ...((videoAnalysis) => videoAnalysis ? { videoAnalysis } : {})(normalizeVideoAnalysis(sourceClip.videoAnalysis)),
      platform: stringValue(sourceClip.platform).trim().slice(0, 100),
      externalEventId: stringValue(sourceClip.externalEventId).trim().slice(0, 200),
      externalMessageId: stringValue(sourceClip.externalMessageId).trim().slice(0, 200),
      awaitingScreenshotUntil: sourceClip.awaitingScreenshotUntil
        ? isoDateTime(sourceClip.awaitingScreenshotUntil, now)
        : null,
      awaitingReflectionUntil: sourceClip.awaitingReflectionUntil
        ? isoDateTime(sourceClip.awaitingReflectionUntil, now)
        : null,
      webPreview: {
        description: stringValue(sourceWebPreview.description).trim().slice(0, 3000),
        imageUrl: normalizedCaptureSourceUrl(sourceWebPreview.imageUrl),
        fetchedAt: sourceWebPreview.fetchedAt ? isoDateTime(sourceWebPreview.fetchedAt, now) : null,
        status: webPreviewStatus,
      },
      attachments,
    },
    status,
    processingDepth,
    creativeMaturity,
    sourceKnowledgeMaturity,
    sourceLocator: stringValue(source.sourceLocator).trim().slice(0, 1000),
    claimRefs,
    llmMaterialUse: source.llmMaterialUse === "inspiration_only" ? "inspiration_only" : "disabled",
    knowledgeOrigin,
    contentType,
    forageSummary: stringValue(source.forageSummary, legacyWeavingNote).trim().slice(0, 5000),
    forageReason: (stringValue(source.forageReason).trim() || stringValue(source.note).trim()).slice(0, 3000),
    ...(normalizeGlance(source.glance) ? { glance: normalizeGlance(source.glance) } : {}),
    explorationRecords,
    knowledgeLinks,
    learningTracks,
    unresolvedLearningRefs: [...new Set([
      ...(Array.isArray(source.unresolvedLearningRefs) ? source.unresolvedLearningRefs.filter((ref): ref is string => typeof ref === "string" && ref.length <= 160) : []),
      ...(Array.isArray(source.learningTracks) ? (source.learningTracks as unknown[]).filter((ref): ref is string => typeof ref === "string" && ref.length <= 160 && !["english","massage","yijing","ziwei","qimen"].includes(ref)) : []),
    ])],
    learningItemIds: Array.isArray(source.learningItemIds) ? [...new Set(source.learningItemIds.filter((id): id is string => typeof id === "string" && id.length <= 160))] : [],
    destinations,
    pinned: Boolean(source.pinned),
    capturedAt,
    fadedAt,
    sentToPracticeAt: source.sentToPracticeAt ? isoDateTime(source.sentToPracticeAt, now) : null,
    sentToWeavingAt,
    weaving: {
      outputType,
      projectTitle: stringValue(sourceWeaving.projectTitle).trim().slice(0, 300),
      status: productionStatus,
      productionNote: stringValue(sourceWeaving.productionNote).trim().slice(0, 8000),
      outputUrl: normalizedCaptureSourceUrl(sourceWeaving.outputUrl),
    },
    updatedAt: params.touch ? now : isoDateTime(source.updatedAt, now),
  };
}

export function captureContent(entry: CaptureEntry): FormalCaptureContent {
  return {
    version: 2,
    recordType: "capture-entry",
    title: entry.title,
    category: entry.category,
    excerpt: entry.excerpt,
    note: entry.note,
    sourceUrl: entry.sourceUrl,
    clip: entry.clip,
    status: entry.status,
    processingDepth: entry.processingDepth,
    creativeMaturity: entry.creativeMaturity,
    sourceKnowledgeMaturity: entry.sourceKnowledgeMaturity,
    sourceLocator: entry.sourceLocator,
    claimRefs: entry.claimRefs,
    llmMaterialUse: entry.llmMaterialUse,
    knowledgeOrigin: entry.knowledgeOrigin,
    contentType: entry.contentType,
    forageSummary: entry.forageSummary,
    forageReason: entry.forageReason,
    ...(entry.glance ? { glance: entry.glance } : {}),
    explorationRecords: entry.explorationRecords,
    knowledgeLinks: entry.knowledgeLinks,
    learningTracks: entry.learningTracks,
    learningItemIds: entry.learningItemIds ?? [],
    unresolvedLearningRefs: entry.unresolvedLearningRefs ?? [],
    destinations: entry.destinations,
    pinned: entry.pinned,
    capturedAt: entry.capturedAt,
    fadedAt: entry.fadedAt,
    sentToPracticeAt: entry.sentToPracticeAt,
    sentToWeavingAt: entry.sentToWeavingAt,
    weaving: entry.weaving,
    updatedAt: entry.updatedAt,
  };
}

export function normalizeFormalEntry(
  value: unknown,
  params: { id: string; createdAt?: string }
): DojoEntry | null {
  const source = value && typeof value === "object" ? (value as Partial<FormalEntryContent>) : {};
  const title = stringValue(source.title).trim().slice(0, 300);
  if (!title) return null;
  const space = isSpace(source.space) ? source.space : "practice";
  const privacy = validChoice<Privacy>(source.privacy, ["私人", "限閱", "公開"], "私人");
  const guangxing =
    typeof source.guangxing === "string" && source.guangxing in GUANGXING
      ? (source.guangxing as GuangxingKey)
      : null;
  const guangfa =
    typeof source.guangfa === "string" && source.guangfa in GUANGFA ? (source.guangfa as GuangfaKey) : null;
  const traceLevel = validChoice<TraceLevel>(source.traceLevel, ["daily", "accumulated", "permanent"], "daily");
  const traceStatus = validChoice<TraceStatus>(source.traceStatus, ["一般", "收納", "隱藏"], "一般");
  const createdAt = params.createdAt ?? stringValue(source.createdAt, new Date().toISOString());
  return {
    id: params.id,
    title,
    space,
    kind: stringValue(source.kind, "紀錄").slice(0, 100),
    learningItemId: typeof source.learningItemId === "string" ? source.learningItemId : undefined,
    privacy,
    note: stringValue(source.note).trim().slice(0, 5000) || undefined,
    date: isDate(source.date) ? source.date : createdAt.slice(0, 10),
    guangxing,
    guangfa,
    freq: typeof source.freq === "number" ? Math.max(0, Math.min(1000, source.freq)) : undefined,
    intensity: typeof source.intensity === "number" ? Math.max(1, Math.min(10, source.intensity)) : undefined,
    sourceType: SPACE_TO_SOURCE_TYPE[space],
    traceLevel,
    traceStatus,
    viewCount: typeof source.viewCount === "number" ? Math.max(0, Math.floor(source.viewCount)) : 0,
    traceId: stringValue(source.traceId) || undefined,
    createdAt,
    updatedAt: new Date().toISOString(),
  };
}

export function entryContent(entry: DojoEntry): FormalEntryContent {
  const now = new Date().toISOString();
  return {
    version: 1,
    recordType: "dojo-entry",
    title: entry.title,
    space: entry.space,
    kind: entry.kind,
    learningItemId: entry.learningItemId,
    privacy: entry.privacy,
    note: entry.note,
    date: entry.date,
    guangxing: entry.guangxing,
    guangfa: entry.guangfa,
    freq: entry.freq,
    intensity: entry.intensity,
    sourceType: entry.sourceType,
    traceLevel: entry.traceLevel,
    traceStatus: entry.traceStatus,
    viewCount: entry.viewCount,
    traceId: entry.traceId,
    createdAt: entry.createdAt ?? now,
    updatedAt: now,
  };
}

export function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
