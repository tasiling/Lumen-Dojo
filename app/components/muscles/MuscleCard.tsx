"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "../PracticeRouteLink";
import LocalWindow from "./LocalWindow";
import MarkdownBlock, { Blocks, FactsBox, TopItems } from "./MarkdownBlock";
import EnglishPractice from "./EnglishPractice";
import { PALPATION_LABEL, hasPalpation, splitKnow, splitLabel, type MdItem } from "@/lib/dojo/muscleCards/markdownTree";
import type { ImageView } from "@/lib/dojo/muscleCards/service";
import TextbookImages, { useTextbookImages } from "./TextbookImages";
import { copyText, muscleFetch, practiceCardHref, type MuscleSnapshot } from "./muscleApi";
import { LEGACY_TOPIC_CARDS, MMT_GRADING, muscleByKey, tfhEntry } from "@/lib/dojo/muscleCards/catalog";
import {
  LEGACY_FIELDS, SECTIONS, TENDENCY_LABELS, TEST_TABS, TFH_NOT_LISTED, builtLabel, sectionApplies, sectionBuilt, sectionView,
  type AnswerRecord, type PatternMembership, type SectionKey, type Tendency,
} from "@/lib/dojo/muscleCards/model";
import { buildDiscussionPackage, parseAnswerReturn, type PackExtras, type ParsedAnswer } from "@/lib/dojo/muscleCards/discussion";
import { MUSCLE_KIND, PATTERN_KIND, musclePatterns, tendencyLabel } from "@/lib/dojo/muscleCards/network";
import type { CardContentRecord, ContentLayer } from "@/lib/dojo/muscleCards/content";
import type { CardContentView } from "@/lib/dojo/muscleCards/service";
import type { LearningEntity } from "@/lib/dojo/learningFoundation/model";
import type { LearningRecord } from "@/lib/dojo/learningRecords/model";
import { taipeiTodayISO } from "@/lib/dojo/formal";

type Refresh = () => Promise<void>;

/** 保存本人填的欄位（一層或一個分頁），其他層與分頁不動。 */
async function saveSection(muscle: string, section: SectionKey, revision: number, fields: Record<string, string>, patterns?: PatternMembership[]) {
  await muscleFetch("/api/dojo/muscles", {
    method: "PATCH",
    body: { key: muscle, section, revision, content: { fields, ...(section === "posture" ? { patterns: patterns ?? [] } : {}) } },
  });
}

/** 本人填寫的欄位：有內容才顯示文字；留空不顯示空框，只有「填寫」按鈕。 */
function UserFields({ muscle, section, snapshot, refresh }: { muscle: string; section: SectionKey; snapshot: MuscleSnapshot; refresh: Refresh }) {
  const card = snapshot.cards.find((c) => c.key === muscle) ?? null;
  const view = sectionView(card, muscle, section);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save(key: string) {
    setBusy(true);
    setNotice("");
    try {
      const fields = Object.fromEntries(SECTIONS[section].fields.map((f) => [f.key, f.key === key ? draft : view.fields[f.key] ?? ""]));
      await saveSection(muscle, section, view.revision, fields, view.patterns);
      await refresh();
      setEditing(null);
      setNotice("已保存。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未保存。");
    } finally {
      setBusy(false);
    }
  }
  const legacy = (LEGACY_FIELDS[section] ?? []).filter((f) => view.fields[f.key]?.trim());
  if (!SECTIONS[section].fields.length && !legacy.length) return null;
  const id = (f: string) => `muscle-${muscle}-${section}-${f}`;
  return <div className="muscle-user-fields">
    {SECTIONS[section].fields.map((f) => {
      const value = view.fields[f.key] ?? "";
      if (editing === f.key)
        return <form key={f.key} className="muscle-field" onSubmit={(e) => { e.preventDefault(); void save(f.key); }}>
          <label htmlFor={id(f.key)}>{f.label}</label>
          <textarea id={id(f.key)} value={draft} maxLength={4000} rows={3} lang={f.key === "englishScript" ? "en" : undefined} onChange={(e) => setDraft(e.target.value)} autoFocus />
          <div className="muscle-form-actions">
            <button type="submit" className="primary" disabled={busy || draft === value}>{busy ? "保存中…" : `保存${f.label}`}</button>
            <button type="button" disabled={busy} onClick={() => setEditing(null)}>取消</button>
          </div>
        </form>;
      return <div key={f.key} className="muscle-user-field">
        {value.trim()
          ? <><p className="muscle-user-label">{f.label}</p><p className="muscle-user-value" lang={f.key === "englishScript" ? "en" : undefined}>{value}</p>
            <button type="button" className="muscle-text-button" onClick={() => { setDraft(value); setEditing(f.key); setNotice(""); }}>編輯{f.label}</button></>
          : <button type="button" className="muscle-fill-button" onClick={() => { setDraft(value); setEditing(f.key); setNotice(""); }}>填寫{f.label}</button>}
      </div>;
    })}
    {legacy.length > 0 && <dl className="muscle-legacy-fields"><dt className="muscle-muted">先前填寫的欄位</dt>
      {legacy.map((f) => <dd key={f.key}><b>{f.label}</b>：{view.fields[f.key]}</dd>)}</dl>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

/** 姿勢評估分頁：教材列出的型態自動顯示；本人可以再加入其他型態、各記偏緊或偏弱。 */
function PostureMembership({ muscle, snapshot, refresh }: { muscle: string; snapshot: MuscleSnapshot; refresh: Refresh }) {
  const params = useSearchParams();
  const card = snapshot.cards.find((c) => c.key === muscle) ?? null;
  const view = sectionView(card, muscle, "posture");
  const all = musclePatterns(snapshot.cards, snapshot.index, snapshot.patterns, muscle);
  const imported = (id: string) => Boolean(snapshot.index?.patterns[id]?.tight.includes(muscle) || snapshot.index?.patterns[id]?.weak.includes(muscle));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PatternMembership[]>(view.patterns ?? []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function save() {
    setBusy(true);
    try {
      await saveSection(muscle, "posture", view.revision, view.fields, draft);
      await refresh();
      setEditing(false);
      setNotice("姿勢評估已保存。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未保存。");
    } finally {
      setBusy(false);
    }
  }
  return <div className="muscle-membership">
    <p className="muscle-user-label">相關的姿勢型態</p>
    {all.length
      ? <ul>{all.map(({ pattern, tendency }) => <li key={pattern.id}>
        <Link href={practiceCardHref({ kind: PATTERN_KIND, id: pattern.id }, params)}>{pattern.name}</Link>
        {tendency && <span>：在其中{tendencyLabel(snapshot.index, pattern.id, tendency)}</span>}
      </li>)}</ul>
      : <p className="muscle-muted">沒有列入任何姿勢型態。</p>}
    {!editing
      ? <button type="button" className="muscle-text-button" onClick={() => { setDraft(view.patterns ?? []); setEditing(true); }}>調整我選的型態</button>
      : <fieldset className="muscle-pattern-picker">
        <legend>我選的型態（教材已列的不用再選）</legend>
        {snapshot.patterns.filter((p) => !imported(p.id)).map((p) => {
          const member = draft.find((m) => m.patternId === p.id);
          return <div className="muscle-pattern-row" key={p.id}>
            <label><input type="checkbox" checked={Boolean(member)} onChange={(e) => setDraft((list) => e.target.checked ? [...list, { patternId: p.id, tendency: "" }] : list.filter((m) => m.patternId !== p.id))} />{p.name}</label>
            {member && <select aria-label={`在${p.name}中偏緊還是偏弱`} value={member.tendency} onChange={(e) => setDraft((list) => list.map((m) => m.patternId === p.id ? { ...m, tendency: e.target.value as Tendency } : m))}>
              <option value="">尚未填</option><option value="tight">{TENDENCY_LABELS.tight}</option><option value="weak">{TENDENCY_LABELS.weak}</option>
            </select>}
          </div>;
        })}
        <div className="muscle-form-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? "保存中…" : "保存姿勢評估"}</button>
          <button type="button" disabled={busy} onClick={() => setEditing(false)}>取消</button>
        </div>
      </fieldset>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

/** 一層的教材內容：整塊原文；群組卡每條肌肉一個可展開的區塊。 */
function TextbookLayer({ content, layer }: { content: CardContentRecord | null; layer: ContentLayer }) {
  const blocks = content?.layers[layer] ?? [];
  if (!blocks.length) return null;
  return <div className="muscle-textbook">
    {blocks.map((b, i) => b.label
      ? <details key={i} className="muscle-member-block"><summary>{b.label}{b.subtitle && <small>{b.subtitle}</small>}</summary><MarkdownBlock markdown={b.markdown} /></details>
      : <div key={i}>{b.subtitle && <p className="muscle-subtitle">{b.subtitle}</p>}<MarkdownBlock markdown={b.markdown} /></div>)}
  </div>;
}

/**
 * 認識層：速覽框在最上方（群組卡每條肌肉各一個）；位置圖放在速覽框下方；摸法圖放在「怎麼摸到」那一項上方；
 * 「補充」「解剖變異」與標注收進最下方的「補充與提醒」。找不到對應段落的圖，維持原本的位置（內容之後）。
 */
function KnowLayer({ content, images, imageError, imageLoading }: { content: CardContentRecord | null; images: ImageView[] | null; imageError: string; imageLoading: boolean }) {
  const blocks = content?.layers.know ?? [];
  const cardBlocks = blocks.filter((b) => !b.label).map((b) => ({ block: b, split: splitKnow(b.markdown) }));
  const memberBlocks = blocks.filter((b) => b.label).map((b) => ({ block: b, split: splitKnow(b.markdown) }));
  const facts = cardBlocks.flatMap((c) => c.split.facts);
  const palpationInCard = cardBlocks.some((c) => hasPalpation(c.split.rest));
  // 第一個「怎麼摸到」項目：摸法圖放在它上方。
  const palpationItem = cardBlocks.flatMap((c) => c.split.rest).flatMap((b) => b.type === "list" ? b.items : [])
    .find((item) => splitLabel(item)?.label === PALPATION_LABEL);
  const beforeItem = (item: MdItem) => item === palpationItem
    ? <li className="md-images-slot"><TextbookImages images={images} layers={["認識／怎麼摸到"]} /></li>
    : null;
  const supplements: { label?: string; items: MdItem[] }[] = [
    ...cardBlocks.filter((c) => c.split.supplements.length).map((c) => ({ items: c.split.supplements })),
    ...memberBlocks.filter((m) => m.split.supplements.length).map((m) => ({ label: m.block.label, items: m.split.supplements })),
  ];
  const notes = (content?.annotations ?? []).filter((a) => a.section === "know");
  const supplementCount = supplements.reduce((n, s) => n + s.items.length, 0) + notes.length;
  return <div className="muscle-textbook">
    <FactsBox items={facts} k="facts" />
    {facts.length > 0 && <TextbookImages images={images} layers={["認識／位置"]} error={imageError} loading={imageLoading} />}
    {cardBlocks.map(({ block, split }, i) => <div key={i}>
      {block.subtitle && <p className="muscle-subtitle">{block.subtitle}</p>}
      <div className="md-block"><Blocks blocks={split.rest} beforeItem={beforeItem} k={`c${i}`} /></div>
    </div>)}
    {memberBlocks.map(({ block, split }, i) => <details key={i} className="muscle-member-block">
      <summary>{block.label}{block.subtitle && <small>{block.subtitle}</small>}</summary>
      <FactsBox items={split.facts} k={`m${i}f`} />
      <div className="md-block"><Blocks blocks={split.rest} k={`m${i}`} /></div>
    </details>)}
    {facts.length === 0 && <TextbookImages images={images} layers={["認識／位置"]} error={imageError} loading={imageLoading} />}
    {!palpationInCard && <TextbookImages images={images} layers={["認識／怎麼摸到"]} />}
    <TextbookImages images={images} layers={["認識／補充圖"]} />
    {supplementCount > 0 && <details className="muscle-supplements">
      <summary>補充與提醒（{supplementCount}）</summary>
      {supplements.map((s, i) => <div key={i} className="md-block">
        {s.label && <p className="md-heading">{s.label}</p>}
        <TopItems items={s.items} k={`s${i}`} />
      </div>)}
      {notes.length > 0 && <ul className="muscle-annotations">{notes.map((a, i) => <li key={i}>標注：{a.text}</li>)}</ul>}
    </details>}
  </div>;
}

function Annotations({ content, section }: { content: CardContentRecord | null; section: SectionKey }) {
  const list = (content?.annotations ?? []).filter((a) => a.section === section);
  if (!list.length) return null;
  return <ul className="muscle-annotations">{list.map((a, i) => <li key={i}>標注：{a.text}</li>)}</ul>;
}

/** 共用筆記存一份、多處顯示：依索引放在對應的層。 */
function SharedNotes({ notes, layer, snapshot }: { notes: CardContentView["notes"]; layer: ContentLayer; snapshot: MuscleSnapshot }) {
  const placed = notes.filter((n) => snapshot.index?.notes.find((p) => p.id === n.id)?.layer === layer);
  if (!placed.length) return null;
  return <div className="muscle-notes">{placed.map((n) => <details key={n.id} className="muscle-note-block">
    <summary>共用筆記：{n.title}</summary><MarkdownBlock markdown={n.markdown} />
  </details>)}</div>;
}

function AnswerList({ muscle, section, answers, onChanged }: { muscle: string; section: SectionKey; answers: AnswerRecord[]; onChanged: Refresh }) {
  const mine = answers.filter((a) => a.section === section);
  const [notice, setNotice] = useState("");
  async function remove(answer: AnswerRecord) {
    if (!window.confirm("刪除這筆答題紀錄？")) return;
    try {
      await muscleFetch("/api/dojo/muscles/answers", { method: "DELETE", body: { card: muscle, id: answer.id } });
      await onChanged();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未刪除。");
    }
  }
  return <details className="muscle-answers">
    <summary>這一層的答題紀錄</summary>
    {!mine.length && <p className="muscle-muted">還沒有答題紀錄。</p>}
    {mine.map((a) => <article key={a.id} className="muscle-answer">
      <p className="muscle-muted">{a.practicedOn}</p>
      <dl>
        <dt>題目</dt><dd>{a.question}</dd>
        <dt>我的答案</dt><dd>{a.answer || "（空白）"}</dd>
        <dt>和卡片不一致的地方</dt><dd>{a.mismatch || "（空白）"}</dd>
      </dl>
      <details><summary>貼回的原文</summary><pre>{a.raw}</pre></details>
      <button type="button" className="muscle-text-button" onClick={() => void remove(a)}>刪除這筆</button>
    </article>)}
    {notice && <p role="alert">{notice}</p>}
  </details>;
}

function DiscussionPanel({ muscle, snapshot, onSaved, extras }: { muscle: string; snapshot: MuscleSnapshot; onSaved: Refresh; extras: PackExtras }) {
  const card = snapshot.cards.find((c) => c.key === muscle) ?? null;
  const pack = buildDiscussionPackage(muscle, card, snapshot.patterns, extras);
  const [pasted, setPasted] = useState("");
  const [date, setDate] = useState(taipeiTodayISO());
  const [parsed, setParsed] = useState<{ entries: ParsedAnswer[]; problems: string[] } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef("");
  async function copy() {
    if (!pack) return;
    setNotice(await copyText(pack) ? "討論包已複製。貼到外部 AI 開始；說「結束」時，把它輸出的成果貼回下面。" : "這個瀏覽器不允許自動複製，請展開討論包內容後手動複製。");
  }
  async function save() {
    if (!parsed?.entries.length) return;
    setBusy(true);
    request.current ||= crypto.randomUUID();
    try {
      await muscleFetch("/api/dojo/muscles/answers", {
        method: "POST",
        body: { card: muscle, createRequestId: request.current, entries: parsed.entries.map((e) => ({ ...e, practicedOn: date })) },
      });
      request.current = "";
      setPasted("");
      setParsed(null);
      await onSaved();
      setNotice(`已保存 ${parsed.entries.length} 筆答題紀錄，各記在所屬的層。`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "尚未保存。");
    } finally {
      setBusy(false);
    }
  }
  return <section className="muscle-discussion" aria-labelledby={`muscle-discussion-${muscle}`}>
    <h3 id={`muscle-discussion-${muscle}`}>和外部 AI 討論</h3>
    <p className="muscle-muted">討論包包含整張卡與規則：一次只出一題、只用卡片內容、指出和卡片不一致之處；留空的欄位不出題。</p>
    {pack
      ? <>
        <button type="button" onClick={() => void copy()}>複製討論包</button>
        <details><summary>查看討論包內容</summary><pre className="muscle-pack">{pack}</pre></details>
      </>
      : <p className="muscle-muted">這張卡還沒有內容，沒有可以出題的欄位。</p>}
    <div className="muscle-field">
      <label htmlFor={`muscle-paste-${muscle}`}>貼回成果</label>
      <textarea id={`muscle-paste-${muscle}`} rows={5} value={pasted} onChange={(e) => { setPasted(e.target.value); setParsed(null); }} />
    </div>
    <div className="muscle-form-actions">
      <label className="muscle-inline-label">答題日期 <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <button type="button" disabled={!pasted.trim()} onClick={() => setParsed(parseAnswerReturn(pasted, muscle))}>核對貼回內容</button>
    </div>
    {parsed && <div className="muscle-parsed">
      {parsed.problems.map((p) => <p role="alert" key={p}>{p}</p>)}
      {parsed.entries.map((e, i) => <article className="muscle-answer" key={i}>
        <p className="muscle-muted">{SECTIONS[e.section].label}</p>
        <dl><dt>題目</dt><dd>{e.question}</dd><dt>我的答案</dt><dd>{e.answer || "（空白）"}</dd><dt>和卡片不一致的地方</dt><dd>{e.mismatch || "（空白）"}</dd></dl>
      </article>)}
      {parsed.entries.length > 0 && <button type="button" className="primary" disabled={busy || !date} onClick={() => void save()}>{busy ? "保存中…" : `保存 ${parsed.entries.length} 筆答題紀錄`}</button>}
    </div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

/** 原有按摩主題的舊紀錄：只讀列出，不搬動、不改寫。 */
function LegacyRecords({ muscle, massageItemId, topics }: { muscle: string; massageItemId: string; topics: LearningEntity[] }) {
  const legacy = LEGACY_TOPIC_CARDS.find((l) => l.muscle === muscle);
  const topic = legacy ? topics.find((t) => t.curriculumKey === legacy.curriculumKey) ?? topics.find((t) => t.name === legacy.topicName) : undefined;
  const [records, setRecords] = useState<LearningRecord[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!topic) return;
    let live = true;
    const q = new URLSearchParams({ learningItemId: massageItemId, topicId: topic.id, limit: "100" });
    muscleFetch<{ records: LearningRecord[] }>(`/api/dojo/learning/records?${q}`)
      .then((r) => { if (live) setRecords(r.records); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [topic, massageItemId]);
  if (!legacy || !topic) return null;
  return <section className="muscle-legacy" aria-label={`既有主題「${topic.name}」的紀錄`}>
    <h3>既有主題「{topic.name}」的紀錄</h3>
    <p className="muscle-muted">這些是原有主題留下的紀錄，在這裡只讀顯示。</p>
    {error && <p role="alert">{error}</p>}
    {!records && !error && <p className="muscle-muted">讀取中…</p>}
    {records?.length === 0 && <p className="muscle-muted">這個主題還沒有紀錄。</p>}
    <ul>{records?.map((r) => <li key={r.id}>
      <Link href={`/practice/records?record=${r.id}`}>{r.title || r.whatIDid.slice(0, 40)}</Link>
      <small className="muscle-muted">{r.practicedOn}</small>
    </li>)}</ul>
  </section>;
}

const LAYERS = [{ key: "know", label: "認識" }, { key: "test", label: "測試" }, { key: "use", label: "運用" }] as const;
type LayerKey = typeof LAYERS[number]["key"];

export default function MuscleCard({ muscle, snapshot, refresh, massageItemId, topics }: {
  muscle: string; snapshot: MuscleSnapshot; refresh: Refresh; massageItemId: string; topics: LearningEntity[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const entry = muscleByKey(muscle)!;
  const tfh = tfhEntry(muscle);
  const card = snapshot.cards.find((c) => c.key === muscle) ?? null;
  const indexed = snapshot.index?.cards[muscle];
  const imageCount = (snapshot.index?.images ?? []).filter((i) => i.attachTo.some((a) => a.kind === MUSCLE_KIND && a.id === muscle)).length;
  // 三層切換與測試分頁寫進網址：重新整理或按返回時停在原本的位置。
  const requestedLayer = params.get("layer");
  const layerKey: LayerKey = requestedLayer === "test" || requestedLayer === "use" ? requestedLayer : "know";
  const requestedTab = params.get("test");
  const tab: SectionKey = requestedTab === "posture" || requestedTab === "tfh" ? requestedTab : "mmt";
  const go = (changes: Record<string, string>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) q.set(k, v);
    router.replace(`?${q}`, { scroll: false });
  };
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [answerError, setAnswerError] = useState("");
  const [view, setView] = useState<CardContentView | null>(null);
  const [contentError, setContentError] = useState("");
  const { images, error: imageError } = useTextbookImages({ kind: MUSCLE_KIND, id: muscle }, imageCount);
  const loadAnswers = useCallback(async () => {
    try {
      const r = await muscleFetch<{ answers: AnswerRecord[] }>(`/api/dojo/muscles/answers?card=${encodeURIComponent(muscle)}`);
      setAnswers(r.answers);
      setAnswerError("");
    } catch (e) {
      setAnswerError(e instanceof Error ? e.message : "答題紀錄暫時讀不到。");
    }
  }, [muscle]);
  useEffect(() => {
    let live = true;
    muscleFetch<{ answers: AnswerRecord[] }>(`/api/dojo/muscles/answers?card=${encodeURIComponent(muscle)}`)
      .then((r) => { if (live) setAnswers(r.answers); })
      .catch((e) => { if (live) setAnswerError(e.message); });
    muscleFetch<CardContentView>(`/api/dojo/muscles/content?card=${encodeURIComponent(muscle)}`)
      .then((r) => { if (live) setView(r); })
      .catch((e) => { if (live) setContentError(e.message); });
    return () => { live = false; };
  }, [muscle]);
  const content = view?.content ?? null;
  const presence = {
    layers: indexed?.layers ?? [],
    patterns: Object.entries(snapshot.index?.patterns ?? {}).filter(([, p]) => p.tight.includes(muscle) || p.weak.includes(muscle)).map(([id]) => id),
  };
  const status = (s: SectionKey) => builtLabel(sectionBuilt(card, muscle, s, presence));
  const membership = musclePatterns(snapshot.cards, snapshot.index, snapshot.patterns, muscle)
    .map((m) => ({ ...m, label: tendencyLabel(snapshot.index, m.pattern.id, m.tendency) }));
  const loading = !view && !contentError;
  const layer = (s: SectionKey) => <>
    {s !== "tfh" && <>
      {loading && indexed?.layers.includes(s as ContentLayer) && <p className="muscle-muted">讀取教材內容中…</p>}
      {s === "mmt" && <TextbookImages images={images} layers={["測試／徒手肌力測試"]} error={imageError} loading={imageCount > 0} />}
      {s === "know"
        ? <KnowLayer content={content} images={images} imageError={imageError} imageLoading={imageCount > 0} />
        : <TextbookLayer content={content} layer={s as ContentLayer} />}
      <SharedNotes notes={view?.notes ?? []} layer={s as ContentLayer} snapshot={snapshot} />
    </>}
    {s === "mmt" && <p className="muscle-fixed-field"><span>採用的分級</span>{MMT_GRADING}</p>}
    {s === "posture" && <PostureMembership muscle={muscle} snapshot={snapshot} refresh={refresh} />}
    {s !== "know" && <Annotations content={content} section={s} />}
    <UserFields key={`${muscle}-${s}`} muscle={muscle} section={s} snapshot={snapshot} refresh={refresh} />
    {s === "use" && <EnglishPractice key={muscle} muscle={muscle} snapshot={snapshot} content={content} refresh={refresh} />}
    <AnswerList muscle={muscle} section={s} answers={answers} onChanged={loadAnswers} />
  </>;
  const layerId = (k: LayerKey) => `muscle-layer-${muscle}-${k}`;
  return <article className="card muscle-card" aria-labelledby={`muscle-title-${muscle}`}>
    <header className="muscle-card-header">
      <h2 id={`muscle-title-${muscle}`}>{entry.name}</h2>
      {content?.nameEn && <p className="muscle-name-en" lang="en">{content.nameEn}</p>}
      {tfh && <p className="muscle-muted">觸康健：{tfh.label ?? entry.name}・{tfh.meridian}</p>}
      <ul className="muscle-status" aria-label="各層狀態">
        <li>認識 <b>{status("know")}</b></li>
        <li>徒手肌力測試 <b>{status("mmt")}</b></li>
        <li>姿勢評估 <b>{status("posture")}</b></li>
        {tfh && <li>觸康健檢測 <b>{status("tfh")}</b></li>}
        <li>運用 <b>{status("use")}</b></li>
      </ul>
    </header>
    {contentError && <p role="alert">教材內容暫時讀不到：{contentError}</p>}
    {answerError && <p role="alert">答題紀錄暫時讀不到：{answerError}</p>}
    {content?.intro && <MarkdownBlock className="muscle-intro" markdown={content.intro} />}
    {content?.overview && <details className="muscle-overview"><summary>整組</summary><MarkdownBlock markdown={content.overview} /></details>}
    <div className="muscle-layer-tabs" role="tablist" aria-label="卡片的層">
      {LAYERS.map((l) => <button key={l.key} type="button" role="tab" id={`${layerId(l.key)}-tab`} aria-controls={layerId(l.key)}
        aria-selected={layerKey === l.key} onClick={() => go({ layer: l.key })}>{l.label}</button>)}
    </div>
    <section className="muscle-layer" role="tabpanel" id={layerId("know")} aria-labelledby={`${layerId("know")}-tab`} hidden={layerKey !== "know"}>
      {layer("know")}
      {content?.source && <p className="muscle-source">出處：{content.source}</p>}
    </section>
    <section className="muscle-layer" role="tabpanel" id={layerId("test")} aria-labelledby={`${layerId("test")}-tab`} hidden={layerKey !== "test"}>
      <div className="muscle-test-tabs" role="tablist" aria-label="測試方式">
        {TEST_TABS.map((s) => <button key={s} type="button" role="tab" id={`muscle-tab-${muscle}-${s}`} aria-selected={tab === s}
          aria-controls={`muscle-panel-${muscle}-${s}`} onClick={() => go({ layer: "test", test: s })}>
          {SECTIONS[s].label}<small>{sectionApplies(muscle, s) ? status(s) : "不在十四肌內"}</small>
        </button>)}
      </div>
      {TEST_TABS.map((s) => <div key={s} role="tabpanel" id={`muscle-panel-${muscle}-${s}`} aria-labelledby={`muscle-tab-${muscle}-${s}`} hidden={tab !== s}>
        {sectionApplies(muscle, s) ? layer(s) : <p className="muscle-note">{TFH_NOT_LISTED}</p>}
      </div>)}
    </section>
    <section className="muscle-layer" role="tabpanel" id={layerId("use")} aria-labelledby={`${layerId("use")}-tab`} hidden={layerKey !== "use"}>
      {layer("use")}
    </section>
    <LocalWindow self={{ kind: MUSCLE_KIND, id: muscle }} snapshot={snapshot} onChanged={refresh} allowAdd />
    <DiscussionPanel muscle={muscle} snapshot={snapshot} onSaved={loadAnswers} extras={{ content, membership }} />
    <LegacyRecords muscle={muscle} massageItemId={massageItemId} topics={topics} />
  </article>;
}
