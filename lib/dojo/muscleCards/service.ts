import { createHash } from "node:crypto";
import { LearningError, uuidPattern } from "../learningFoundation/model";
import { LINK_PREFIX, linkInput, linkTitle, normalizeLink, type DaoLink, type NetworkLink } from "../daoLinks/model";
import { SEED_PATTERNS, muscleByKey } from "./catalog";
import {
  validDate,
  ANSWER_PREFIX, CARD_PREFIX, PATTERN_FIELDS, PATTERN_PREFIX, answerInput, answerTitle, cardTitle, isPatternId, isSectionKey,
  patternCards, patternInput, patternTitle, sectionInput,
  type AnswerRecord, type MuscleCardRecord, type PatternCard, type PatternRecord, type SectionKey, type StoredSection,
} from "./model";
import { cardExists, networkLinks, type NetworkContext } from "./network";
import {
  CONTENT_INDEX_TITLE, CONTENT_PREFIX, NODE_PREFIX, NOTE_PREFIX, PATTERN_CONTENT_PREFIX, TOPIC_CONTENT_PREFIX, imagesFor, notesFor,
  type CardContentRecord, type ContentIndex, type NodeRecord, type PatternContentRecord, type SharedNoteRecord, type TopicContentRecord,
} from "./content";
import { allowedFields } from "./model";
import type { CardRef } from "../daoLinks/model";
import { ENGLISH_PREFIX, englishTitle, parseEnglishReturn, validLevel, type EnglishPracticeRecord } from "./english";
import { buildDispatch, checkKeys, postDispatch, resolveTarget, type ContextDeps } from "./contextRoom";

export type JsonRow = { id: string; title: string; value: unknown };
export type MuscleRepository = {
  owner: string;
  list(prefix: string): Promise<JsonRow[]>;
  /** identity：同一筆建立只送一次的穩定識別（64 位十六進位）。 */
  create(title: string, value: unknown, identity: string): Promise<void>;
  update(rowId: string, prefix: string, title: string, value: unknown): Promise<void>;
  archive(rowId: string, prefix: string): Promise<void>;
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
  /** 教材圖片：每次從 Notion 取得當下有效的檔案網址，不存網址。 */
  imageUrl?(pageId: string): Promise<string | null>;
  /** 語境修習室的連線設定（生詞送出用）。 */
  contextRoom?: ContextDeps;
};
export type NodeView = Pick<NodeRecord, "kind" | "id" | "name" | "members" | "note" | "sourceNote">;
export type MuscleSnapshot = {
  cards: MuscleCardRecord[]; patterns: PatternCard[]; links: NetworkLink[]; index: ContentIndex | null; nodes: NodeView[];
};
export type CardContentView = { content: CardContentRecord | null; notes: Pick<SharedNoteRecord, "id" | "title" | "markdown">[] };
export type ImageView = { id: string; url: string; page: number | null; label: string; layer: string };

const conflict = (what: string) => new LearningError(`${what}有重複或無法解析的紀錄，請人工確認`, 409);
const requestIdPattern = /^[0-9a-f-]{36}$/i;
function hashed(owner: string, ...parts: string[]) {
  return createHash("sha256").update(JSON.stringify([owner, "muscle-cards", ...parts])).digest("hex");
}
function derivedUuid(hash: string) {
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
function requestId(value: unknown): string {
  if (typeof value !== "string" || !requestIdPattern.test(value)) throw new LearningError("需要穩定建立請求 ID");
  return value.toLowerCase();
}

function validSection(value: unknown, section: SectionKey): value is StoredSection {
  const s = value as StoredSection | null;
  return Boolean(
    s && typeof s === "object" && Number.isInteger(s.revision) && s.revision >= 1 && typeof s.updatedAt === "string" &&
    s.fields && typeof s.fields === "object" &&
    Object.entries(s.fields).every(([k, v]) => typeof v === "string" && allowedFields(section).some((f) => f.key === k)) &&
    (s.patterns === undefined || (section === "posture" && Array.isArray(s.patterns) && s.patterns.every((p) => isPatternId(p?.patternId)))),
  );
}

export function muscleService(repo: MuscleRepository) {
  async function cardRows() {
    // 目錄已經移除的卡（例如改成節點的足底筋膜）：紀錄保留不刪，只是不顯示。
    const rows = (await repo.list(CARD_PREFIX)).filter((row) => {
      const v = row.value as MuscleCardRecord | null;
      return !(v && v.recordType === "muscle-card" && v.owner === repo.owner && typeof v.key === "string" && !muscleByKey(v.key) && row.title === cardTitle(v.key));
    });
    const seen = new Set<string>();
    return rows.map((row) => {
      const v = row.value as MuscleCardRecord | null;
      if (
        !v || v.schema !== 1 || v.recordType !== "muscle-card" || v.owner !== repo.owner ||
        row.title !== cardTitle(v.key) || seen.has(v.key) || !v.sections || typeof v.sections !== "object" ||
        Object.entries(v.sections).some(([k, s]) => !isSectionKey(k) || !validSection(s, k))
      )
        throw conflict("肌肉卡");
      seen.add(v.key);
      return { row, card: v };
    });
  }
  async function patternRows() {
    const rows = await repo.list(PATTERN_PREFIX);
    const seen = new Set<string>();
    return rows.map((row) => {
      const v = row.value as PatternRecord | null;
      if (
        !v || v.schema !== 1 || v.recordType !== "posture-pattern" || v.owner !== repo.owner || !isPatternId(v.id) ||
        row.title !== patternTitle(v.id) || seen.has(v.id) || !v.name?.trim() || !Number.isInteger(v.revision) || v.revision < 1 ||
        PATTERN_FIELDS.some((f) => typeof v[f.key] !== "string")
      )
        throw conflict("姿勢型態卡");
      seen.add(v.id);
      return { row, pattern: v };
    });
  }
  async function linkRows() {
    const rows = await repo.list(LINK_PREFIX);
    return rows.map((row) => {
      const link = normalizeLink(row.value, repo.owner);
      if (!link || row.title !== linkTitle(link.id)) throw conflict("道藏連結");
      return { row, link };
    });
  }
  /** 只讀匯入腳本寫的紀錄；擁有者或類型不符的略過，不讓教材資料擋住本人的卡。 */
  async function owned<T extends { owner: string; recordType: string }>(prefix: string, recordType: string, exact?: string): Promise<T[]> {
    const rows = await repo.list(exact ?? prefix);
    return rows
      .filter((row) => !exact || row.title === exact)
      .map((row) => row.value as T)
      .filter((v) => v && v.owner === repo.owner && v.recordType === recordType);
  }
  async function readIndex(): Promise<ContentIndex | null> {
    return (await owned<ContentIndex>(CONTENT_INDEX_TITLE, "muscle-content-index", CONTENT_INDEX_TITLE))[0] ?? null;
  }
  async function readNodes(): Promise<NodeView[]> {
    return (await owned<NodeRecord>(NODE_PREFIX, "dao-node"))
      .map(({ kind, id, name, members, note, sourceNote }) => ({ kind, id, name, members, note, sourceNote }))
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "zh-Hant"));
  }
  async function context(): Promise<NetworkContext & { cards: MuscleCardRecord[]; stored: DaoLink[] }> {
    const [cards, patterns, links, index, nodes] = await Promise.all([cardRows(), patternRows(), linkRows(), readIndex(), readNodes()]);
    return { cards: cards.map((c) => c.card), patterns: patternCards(patterns.map((p) => p.pattern)), stored: links.map((l) => l.link), index, nodes };
  }
  async function snapshot(): Promise<MuscleSnapshot> {
    const ctx = await context();
    return { cards: ctx.cards, patterns: ctx.patterns, links: networkLinks(ctx.stored, ctx.cards, ctx), index: ctx.index ?? null, nodes: ctx.nodes ?? [] };
  }

  async function englishRows(cardKey: string) {
    const rows = await repo.list(`${ENGLISH_PREFIX}${cardKey}-`);
    return rows.filter((row) => {
      const v = row.value as EnglishPracticeRecord | null;
      return v && v.recordType === "muscle-english-practice" && v.owner === repo.owner && v.cardKey === cardKey;
    });
  }
  async function cardNames(cardKey: string) {
    const entry = muscleByKey(cardKey);
    if (!entry) throw new LearningError("找不到這張肌肉卡", 404);
    const content = await owned<CardContentRecord>(CONTENT_PREFIX, "muscle-content", `${CONTENT_PREFIX}${cardKey}`);
    return { nameZh: entry.name, nameEn: content[0]?.nameEn ?? "" };
  }

  return {
    snapshot,

    /** 這張卡過去每一次的英文解說練習，新的在前。 */
    async listEnglish(cardKey: string): Promise<EnglishPracticeRecord[]> {
      if (!muscleByKey(cardKey)) throw new LearningError("找不到這張肌肉卡", 404);
      return (await englishRows(cardKey)).map((r) => r.value as EnglishPracticeRecord).sort((a, b) => b.practicedOn.localeCompare(a.practicedOn) || b.createdAt.localeCompare(a.createdAt));
    },

    /** 保存一次練習：伺服器重新解析貼回的原文；看不懂的部分記在 problems，卡片不符或沒有定稿就不保存。 */
    saveEnglish: (cardKey: string, createRequestId: unknown, input: unknown) =>
      repo.exclusive(async () => {
        const entry = muscleByKey(cardKey);
        if (!entry) throw new LearningError("找不到這張肌肉卡", 404);
        const raw = input as { raw?: unknown; level?: unknown; practicedOn?: unknown } | null;
        if (typeof raw?.raw !== "string" || !raw.raw.trim() || raw.raw.length > 60000) throw new LearningError("請貼上練習成果");
        if (!validDate(raw.practicedOn)) throw new LearningError("練習日期不正確");
        const level = validLevel(raw.level);
        const parsed = parseEnglishReturn(raw.raw, entry.name);
        if (parsed.fatal) throw new LearningError(parsed.problems.join(" "));
        const id = derivedUuid(hashed(repo.owner, "english", requestId(createRequestId)));
        const existing = (await englishRows(cardKey)).find((r) => (r.value as EnglishPracticeRecord).id === id);
        if (existing) return existing.value as EnglishPracticeRecord;
        const createdAt = new Date().toISOString();
        const record: EnglishPracticeRecord = {
          schema: 1, recordType: "muscle-english-practice", owner: repo.owner, id, cardKey, practicedOn: raw.practicedOn, level,
          final: parsed.final, revisions: parsed.revisions, roleplay: parsed.roleplay, vocab: parsed.vocab,
          raw: raw.raw, problems: parsed.problems, contextRoom: [], createdAt,
        };
        await repo.create(englishTitle(cardKey, createdAt, id), record, hashed(repo.owner, "english-record", id));
        return record;
      }),

    /** 生詞要送去的語境修習室專案與單元（只讀，不新建）。 */
    async englishTarget(cardKey: string) {
      if (!repo.contextRoom) throw new LearningError("語境修習室串接尚未完成正式站設定", 503);
      return resolveTarget(repo.contextRoom, await cardNames(cardKey));
    },

    /** 送出選好的生詞。送出前先記下「送出中」，結果回來再更新；同一組重送沿用同一個 dispatchId。 */
    async sendVocab(cardKey: string, recordId: unknown, unitId: unknown, keys: unknown): Promise<EnglishPracticeRecord> {
      const deps = repo.contextRoom;
      if (!deps) throw new LearningError("語境修習室串接尚未完成正式站設定", 503);
      if (typeof recordId !== "string" || typeof unitId !== "string") throw new LearningError("送出的內容不正確");
      const names = await cardNames(cardKey);
      const target = await resolveTarget(deps, names);
      const unit = target.units.find((u) => u.id === unitId);
      if (!unit) throw new LearningError("這個單元不在 Muscle Education 底下", 404);
      const prepared = await repo.exclusive(async () => {
        const row = (await englishRows(cardKey)).find((r) => (r.value as EnglishPracticeRecord).id === recordId);
        if (!row) throw new LearningError("找不到這筆練習", 404);
        const record = row.value as EnglishPracticeRecord;
        const chosen = checkKeys(record, keys).sort();
        const same = record.contextRoom.find((d) => d.unitId === unit.id && d.keys.join("|") === chosen.join("|"));
        if (same?.status === "synced") return { record, body: null };
        const body = buildDispatch(record, names, target, unit, chosen, same?.dispatchId ?? crypto.randomUUID());
        const pending = {
          dispatchId: body.dispatchId, requestFingerprint: body.requestFingerprint, projectId: target.projectId, projectTitle: target.projectTitle,
          unitId: unit.id, unitTitle: unit.label, keys: chosen, status: "pending" as const, error: "", sentAt: same?.sentAt ?? new Date().toISOString(), syncedAt: null,
        };
        const next = { ...record, contextRoom: same ? record.contextRoom.map((d) => d.dispatchId === same.dispatchId ? pending : d) : [...record.contextRoom, pending] };
        await repo.update(row.id, ENGLISH_PREFIX, row.title, next);
        return { record: next, body };
      });
      if (!prepared.body) return prepared.record;
      const result = await postDispatch(deps, prepared.body);
      return repo.exclusive(async () => {
        const row = (await englishRows(cardKey)).find((r) => (r.value as EnglishPracticeRecord).id === recordId)!;
        const record = row.value as EnglishPracticeRecord;
        const next = {
          ...record,
          contextRoom: record.contextRoom.map((d) => d.dispatchId === prepared.body!.dispatchId
            ? { ...d, status: result.status, error: result.error, syncedAt: result.status === "synced" ? new Date().toISOString() : null } : d),
        };
        await repo.update(row.id, ENGLISH_PREFIX, row.title, next);
        return next;
      });
    },

    async cardContent(key: string): Promise<CardContentView> {
      if (!muscleByKey(key)) throw new LearningError("找不到這張肌肉卡", 404);
      const [content, index] = await Promise.all([
        owned<CardContentRecord>(CONTENT_PREFIX, "muscle-content", `${CONTENT_PREFIX}${key}`),
        readIndex(),
      ]);
      const placed = notesFor(index, key);
      const notes = placed.length ? await owned<SharedNoteRecord>(NOTE_PREFIX, "muscle-shared-note") : [];
      return {
        content: content[0] ?? null,
        notes: placed.flatMap((p) => notes.filter((n) => n.id === p.id).map(({ id, title, markdown }) => ({ id, title, markdown }))),
      };
    },
    async patternContent(id: string) {
      if (!isPatternId(id)) throw new LearningError("找不到這張型態卡", 404);
      const [content, index] = await Promise.all([
        owned<PatternContentRecord>(PATTERN_CONTENT_PREFIX, "posture-pattern-content", `${PATTERN_CONTENT_PREFIX}${id}`),
        readIndex(),
      ]);
      const placed = (index?.notes ?? []).filter((n) => n.patterns);
      const notes = placed.length ? await owned<SharedNoteRecord>(NOTE_PREFIX, "muscle-shared-note") : [];
      return {
        content: content[0] ?? null,
        notes: placed.flatMap((p) => notes.filter((n) => n.id === p.id).map(({ id: noteId, title, markdown }) => ({ id: noteId, title, markdown }))),
      };
    },
    async topicContent(id: string): Promise<TopicContentRecord | null> {
      if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new LearningError("找不到這個主題", 404);
      return (await owned<TopicContentRecord>(TOPIC_CONTENT_PREFIX, "practice-topic-content", `${TOPIC_CONTENT_PREFIX}${id}`))[0] ?? null;
    },
    /** 掛在這張卡上的教材圖片，網址每次現取。 */
    async images(ref: CardRef): Promise<ImageView[]> {
      const index = await readIndex();
      const list = imagesFor(index, ref);
      if (!repo.imageUrl) return [];
      const out: ImageView[] = [];
      for (const image of list) {
        const url = await repo.imageUrl(image.pageId);
        if (url) out.push({ id: image.id, url, page: image.page, label: image.label, layer: image.layer });
      }
      return out;
    },

    /** 只保存一層（測試層是一個分頁）；其他層與其他分頁原樣保留。第一次保存才建立紀錄。 */
    saveSection: (key: string, section: unknown, revision: unknown, content: unknown) =>
      repo.exclusive(async () => {
        if (!muscleByKey(key)) throw new LearningError("找不到這張肌肉卡", 404);
        if (!isSectionKey(section)) throw new LearningError("卡片的層不正確");
        const [cards, patterns] = await Promise.all([cardRows(), patternRows()]);
        const known = patternCards(patterns.map((p) => p.pattern));
        const found = cards.find((c) => c.card.key === key);
        const previous = found?.card.sections[section];
        if (!Number.isInteger(revision) || revision !== (previous?.revision ?? 0))
          throw new LearningError("這一層已在別處更新，請重新整理後再編輯", 409);
        const next = sectionInput(key, section, content, (id) => known.some((p) => p.id === id), previous);
        const now = new Date().toISOString();
        const stored: StoredSection = { ...next, revision: (previous?.revision ?? 0) + 1, updatedAt: now };
        if (found) {
          const card: MuscleCardRecord = { ...found.card, sections: { ...found.card.sections, [section]: stored }, updatedAt: now };
          await repo.update(found.row.id, CARD_PREFIX, cardTitle(key), card);
          return card;
        }
        const card: MuscleCardRecord = {
          schema: 1, recordType: "muscle-card", owner: repo.owner, key, sections: { [section]: stored }, createdAt: now, updatedAt: now,
        };
        await repo.create(cardTitle(key), card, hashed(repo.owner, "card", key));
        return card;
      }),

    createPattern: (createRequestId: unknown, input: unknown) =>
      repo.exclusive(async () => {
        const id = derivedUuid(hashed(repo.owner, "pattern", requestId(createRequestId)));
        const rows = await patternRows();
        const existing = rows.find((r) => r.pattern.id === id);
        if (existing) return existing.pattern;
        const fields = patternInput(input, true);
        const now = new Date().toISOString();
        const pattern: PatternRecord = {
          schema: 1, recordType: "posture-pattern", owner: repo.owner, id, name: fields.name!,
          description: fields.description ?? "", observation: fields.observation ?? "", source: fields.source ?? "",
          revision: 1, createdAt: now, updatedAt: now,
        };
        await repo.create(patternTitle(id), pattern, hashed(repo.owner, "pattern", id));
        return pattern;
      }),

    /** 第一批種子型態卡在第一次保存時才建立紀錄（revision 0）。 */
    editPattern: (id: unknown, revision: unknown, input: unknown) =>
      repo.exclusive(async () => {
        if (!isPatternId(id)) throw new LearningError("找不到這張型態卡", 404);
        const rows = await patternRows();
        const found = rows.find((r) => r.pattern.id === id);
        const seed = SEED_PATTERNS.find((s) => s.id === id);
        if (!found && !seed) throw new LearningError("找不到這張型態卡", 404);
        if (!Number.isInteger(revision) || revision !== (found?.pattern.revision ?? 0))
          throw new LearningError("型態卡已在別處更新，請重新整理後再編輯", 409);
        const fields = patternInput(input, false);
        const now = new Date().toISOString();
        if (found) {
          const pattern: PatternRecord = { ...found.pattern, ...fields, revision: found.pattern.revision + 1, updatedAt: now };
          await repo.update(found.row.id, PATTERN_PREFIX, patternTitle(id), pattern);
          return pattern;
        }
        const pattern: PatternRecord = {
          schema: 1, recordType: "posture-pattern", owner: repo.owner, id, name: fields.name ?? seed!.name,
          description: fields.description ?? "", observation: fields.observation ?? "", source: fields.source ?? "",
          revision: 1, createdAt: now, updatedAt: now,
        };
        await repo.create(patternTitle(id), pattern, hashed(repo.owner, "pattern", id));
        return pattern;
      }),

    async listAnswers(cardKey: string): Promise<AnswerRecord[]> {
      if (!muscleByKey(cardKey)) throw new LearningError("找不到這張肌肉卡", 404);
      const rows = await repo.list(`${ANSWER_PREFIX}${cardKey}-`);
      return rows
        .map((row) => row.value as AnswerRecord)
        .filter((v) => v && v.schema === 1 && v.recordType === "muscle-answer" && v.owner === repo.owner && v.cardKey === cardKey && isSectionKey(v.section))
        .sort((a, b) => b.practicedOn.localeCompare(a.practicedOn) || b.createdAt.localeCompare(a.createdAt));
    },

    /** 每筆答題各存一筆紀錄，不合併、不計分。同一個請求重送不會重複建立。 */
    addAnswers: (cardKey: string, createRequestId: unknown, entries: unknown) =>
      repo.exclusive(async () => {
        const request = requestId(createRequestId);
        if (!Array.isArray(entries) || !entries.length || entries.length > 30) throw new LearningError("答題紀錄需要 1 到 30 筆");
        const inputs = entries.map((e) => answerInput(cardKey, e));
        const existing = await repo.list(`${ANSWER_PREFIX}${cardKey}-`);
        const now = new Date().toISOString();
        const saved: AnswerRecord[] = [];
        for (const [index, input] of inputs.entries()) {
          const id = derivedUuid(hashed(repo.owner, "answer", request, String(index)));
          const found = existing.find((row) => row.title === answerTitle(cardKey, id));
          if (found) {
            saved.push(found.value as AnswerRecord);
            continue;
          }
          const record: AnswerRecord = { schema: 1, recordType: "muscle-answer", owner: repo.owner, id, cardKey, ...input, createdAt: now };
          await repo.create(answerTitle(cardKey, id), record, hashed(repo.owner, "answer", id));
          saved.push(record);
        }
        return saved;
      }),

    archiveAnswer: (cardKey: string, id: unknown) =>
      repo.exclusive(async () => {
        if (!muscleByKey(cardKey) || typeof id !== "string" || !uuidPattern.test(id)) throw new LearningError("找不到這筆答題紀錄", 404);
        const rows = await repo.list(answerTitle(cardKey, id));
        const found = rows.find((row) => row.title === answerTitle(cardKey, id));
        if (!found) throw new LearningError("找不到這筆答題紀錄", 404);
        await repo.archive(found.id, ANSWER_PREFIX);
      }),

    createLink: (createRequestId: unknown, input: unknown) =>
      repo.exclusive(async () => {
        const id = derivedUuid(hashed(repo.owner, "link", requestId(createRequestId)));
        const ctx = await context();
        const links = ctx.stored.map((link) => ({ link }));
        const existing = links.find((l) => l.link.id === id);
        if (existing) return existing.link;
        const fields = linkInput(input, (ref) => cardExists(ref, ctx));
        const same = (x: DaoLink) =>
          x.type === fields.type && x.note === fields.note &&
          ((x.a.kind === fields.a.kind && x.a.id === fields.a.id && x.b.kind === fields.b.kind && x.b.id === fields.b.id) ||
            (x.a.kind === fields.b.kind && x.a.id === fields.b.id && x.b.kind === fields.a.kind && x.b.id === fields.a.id));
        if (links.some((l) => same(l.link))) throw new LearningError("已經有一條相同的連結", 409);
        const link: DaoLink = { schema: 1, recordType: "dao-link", owner: repo.owner, id, ...fields, createdAt: new Date().toISOString() };
        await repo.create(linkTitle(id), link, hashed(repo.owner, "link", id));
        return link;
      }),

    archiveLink: (id: unknown) =>
      repo.exclusive(async () => {
        if (typeof id !== "string" || !uuidPattern.test(id)) throw new LearningError("自動連結由姿勢評估產生，不能在這裡刪除", 400);
        const found = (await linkRows()).find((l) => l.link.id === id);
        if (!found) throw new LearningError("找不到這條連結", 404);
        await repo.archive(found.row.id, LINK_PREFIX);
      }),
  };
}
